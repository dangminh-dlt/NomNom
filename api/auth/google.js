/**
 * Endpoint serverless xác minh danh tính Google (`/api/auth/google`) cho Vercel
 * và máy chủ cục bộ (`scripts/dev.cjs`).
 *
 * Luồng hoạt động:
 * - `GET`: cấp `clientId` kèm `nonce` ngẫu nhiên 32 byte lưu trong cookie `HttpOnly` (hạn 10 phút).
 * - `POST`: xác thực ID Token của Google Identity Services, đối chiếu `nonce` chống tấn công phát lại
 *   (replay) và chỉ trả về hồ sơ tối thiểu (`sub`, `email`, `name`). Toàn bộ dữ liệu ứng dụng NomNom
 *   vẫn được lưu cục bộ trong trình duyệt qua `/services/store.js`.
 *
 * Phụ thuộc: `node:crypto`, `google-auth-library`, biến môi trường `GOOGLE_CLIENT_ID`.
 * Xuất: hàm handler mặc định `module.exports` và hàm khởi tạo `module.exports.createHandler` (phục vụ kiểm thử).
 */

/* ===== Cấu hình & hằng số ===== */

const { randomBytes, timingSafeEqual } = require("node:crypto");
const { OAuth2Client } = require("google-auth-library");

const NONCE_COOKIE = "nomnom_google_nonce";
const MAX_BODY = 16384;
const client = new OAuth2Client();

/* ===== Tiện ích đọc cookie & thân yêu cầu ===== */

/**
 * Tạo chuỗi header `Set-Cookie` lưu nonce xác thực Google.
 * Dùng `HttpOnly` (JS không đọc được), `SameSite=Strict` (chống gửi kèm liên trang),
 * `Path=/api/auth/google` (giới hạn phạm vi) và bật `Secure` khi chạy qua HTTPS.
 * @param {string} value Giá trị nonce cần ghi (chuỗi rỗng khi xoá cookie).
 * @param {import("node:http").IncomingMessage} req Yêu cầu HTTP đến.
 * @param {number} maxAge Thời gian sống tính bằng giây (`0` để huỷ cookie).
 * @returns {string} Chuỗi header `Set-Cookie` hoàn chỉnh.
 */
function nonceCookie(value, req, maxAge) {
  const secure = req.headers["x-forwarded-proto"] === "https" || Boolean(req.socket?.encrypted);
  return `${NONCE_COOKIE}=${value}; Path=/api/auth/google; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure ? "; Secure" : ""}`;
}

/**
 * Trích xuất giá trị nonce từ header `Cookie` của yêu cầu.
 * @param {import("node:http").IncomingMessage} req Yêu cầu HTTP đến.
 * @returns {string} Giá trị nonce tìm được, hoặc chuỗi rỗng nếu không có.
 */
function readNonce(req) {
  const cookies = String(req.headers.cookie || "").split(";");
  const value = cookies.map(part => part.trim()).find(part => part.startsWith(NONCE_COOKIE + "="));
  return value ? value.slice(NONCE_COOKIE.length + 1) : "";
}

/**
 * Đọc và phân tích thân yêu cầu JSON với giới hạn tối đa `MAX_BODY` (16 KB)
 * để tránh bị gửi tải trọng quá lớn làm tốn tài nguyên.
 * @param {import("node:http").IncomingMessage & { body?: unknown }} req Yêu cầu HTTP đến.
 * @returns {Promise<Record<string, unknown>>} Đối tượng JSON đã phân tích.
 */
async function readBody(req) {
  let value = req.body;
  if (value === undefined) {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += Buffer.byteLength(chunk);
      if (size > MAX_BODY) throw new Error("body");
      chunks.push(Buffer.from(chunk));
    }
    value = Buffer.concat(chunks).toString("utf8");
  }
  if (typeof value === "string") {
    if (Buffer.byteLength(value) > MAX_BODY) throw new Error("body");
    value = JSON.parse(value);
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("body");
  return value;
}

/* ===== Bộ xử lý endpoint /api/auth/google ===== */

/**
 * Tạo hàm xử lý HTTP cho endpoint `/api/auth/google`.
 * Cho phép tiêm `getClientId` và `verifier` giả trong `tests/google-auth.test.cjs`
 * để kiểm thử mà không cần gọi mạng tới máy chủ Google thật.
 * @param {{ getClientId?: () => string | undefined, verifier?: OAuth2Client }} [options] Tuỳ chọn tiêm phụ thuộc.
 * @returns {(req: import("node:http").IncomingMessage, res: import("node:http").ServerResponse) => Promise<void>} Hàm xử lý yêu cầu HTTP.
 */
function createHandler({ getClientId = () => process.env.GOOGLE_CLIENT_ID, verifier = client } = {}) {
  /**
   * Xử lý yêu cầu `GET` (cấp nonce + clientId) và `POST` (xác minh ID Token Google).
   * @param {import("node:http").IncomingMessage} req Yêu cầu HTTP đến.
   * @param {import("node:http").ServerResponse} res Phản hồi HTTP trả về.
   * @returns {Promise<void>}
   */
  return async function googleAuth(req, res) {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("X-Content-Type-Options", "nosniff");
    const send = (status, data) => { res.statusCode = status; res.end(JSON.stringify(data)); };
    if (req.method !== "GET" && req.method !== "POST") {
      res.setHeader("Allow", "GET, POST");
      return send(405, { error: "Phương thức không được hỗ trợ." });
    }
    const clientId = String(getClientId() || "").trim();
    if (!/^[\w-]+\.apps\.googleusercontent\.com$/.test(clientId)) {
      return send(503, { error: "Đăng nhập Google chưa sẵn sàng. Bạn có thể đăng nhập bằng email." });
    }
    // GET: cấp nonce ngẫu nhiên 32 byte, lưu vào cookie 10 phút và trả về cùng clientId cho trình duyệt.
    if (req.method === "GET") {
      const nonce = randomBytes(32).toString("base64url");
      res.setHeader("Set-Cookie", nonceCookie(nonce, req, 600));
      return send(200, { clientId, nonce });
    }

    // Chỉ nhận yêu cầu JSON cùng nguồn (same-origin) để chặn đăng nhập chéo website (CSRF).
    try {
      const origin = new URL(req.headers.origin);
      if (!["https:", "http:"].includes(origin.protocol) || origin.host !== req.headers.host) throw new Error("origin");
    } catch (_) {
      return send(403, { error: "Yêu cầu đăng nhập không hợp lệ. Hãy mở lại cửa sổ đăng nhập." });
    }
    if (!/^application\/json(?:\s*;|$)/i.test(req.headers["content-type"] || "")) {
      return send(415, { error: "Định dạng yêu cầu không hợp lệ." });
    }
    let body;
    try { body = await readBody(req); } catch (_) {
      return send(400, { error: "Dữ liệu đăng nhập không hợp lệ." });
    }
    if (typeof body.credential !== "string" || !body.credential || body.credential.length > 12000) {
      return send(400, { error: "Thiếu thông tin xác thực Google." });
    }
    // POST: nonce trong cookie phải khớp nonce nhúng trong ID Token để chống dùng lại token cũ (replay).
    const nonce = readNonce(req);
    if (!/^[\w-]{43}$/.test(nonce)) {
      return send(401, { error: "Lượt đăng nhập đã hết hạn. Hãy thử lại." });
    }
    try {
      // Thư viện chính thức của Google tự xác minh chữ ký số, nơi cấp (iss), hạn dùng (exp) và đúng Client ID.
      const ticket = await verifier.verifyIdToken({ idToken: body.credential, audience: clientId });
      const profile = ticket.getPayload();
      const tokenNonce = Buffer.from(String(profile?.nonce || ""));
      const expectedNonce = Buffer.from(nonce);
      // So sánh hằng thời gian (timingSafeEqual) để tránh lộ thông tin qua độ trễ phản hồi.
      if (tokenNonce.length !== expectedNonce.length || !timingSafeEqual(tokenNonce, expectedNonce)) throw new Error("nonce");
      // Chỉ nhận tài khoản Google đã xác minh email (email_verified) và có định dạng email hợp lệ.
      if (!/^[\w-]{1,255}$/.test(profile.sub || "") || profile.email_verified !== true ||
          typeof profile.email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profile.email)) throw new Error("profile");
      // Đăng nhập thành công: xoá cookie nonce (Max-Age=0) và chỉ trả về sub, email, tên (không gửi lại token).
      res.setHeader("Set-Cookie", nonceCookie("", req, 0));
      return send(200, { profile: { sub: profile.sub, email: profile.email.toLowerCase(), name: String(profile.name || "").slice(0, 100) } });
    } catch (_) {
      // Không ghi token hoặc thông tin tài khoản vào log để tránh rò rỉ dữ liệu nhạy cảm.
      return send(401, { error: "Không xác thực được tài khoản Google. Hãy thử lại." });
    }
  };
}

/* ===== Xuất module ===== */

module.exports = createHandler();
module.exports.createHandler = createHandler;
