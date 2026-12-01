/* Xac minh danh tinh Google. Du lieu NomNom van duoc luu cuc bo trong trinh duyet. */
const { randomBytes, timingSafeEqual } = require("node:crypto");
const { OAuth2Client } = require("google-auth-library");

const NONCE_COOKIE = "nomnom_google_nonce";
const MAX_BODY = 16384;
const client = new OAuth2Client();

// Tạo chuỗi Set-Cookie chứa nonce. HttpOnly: JS trên trang không đọc được; SameSite=Strict: không gửi kèm từ trang khác;
// Secure: chỉ gửi qua HTTPS. Path giới hạn cookie chỉ đi kèm đường dẫn /api/auth/google.
function nonceCookie(value, req, maxAge) {
  const secure = req.headers["x-forwarded-proto"] === "https" || Boolean(req.socket?.encrypted);
  return `${NONCE_COOKIE}=${value}; Path=/api/auth/google; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure ? "; Secure" : ""}`;
}

// Lấy giá trị nonce từ header Cookie của yêu cầu.
function readNonce(req) {
  const cookies = String(req.headers.cookie || "").split(";");
  const value = cookies.map(part => part.trim()).find(part => part.startsWith(NONCE_COOKIE + "="));
  return value ? value.slice(NONCE_COOKIE.length + 1) : "";
}

// Đọc thân yêu cầu JSON, tối đa 16 KB để tránh bị gửi dữ liệu quá lớn.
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

// Tạo hàm xử lý cho Vercel (serverless function). Tham số getClientId và verifier cho phép
// bộ kiểm thử (tests/google-auth.test.cjs) thay bằng bản giả mà không cần gọi Google thật.
function createHandler({ getClientId = () => process.env.GOOGLE_CLIENT_ID, verifier = client } = {}) {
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

    // Chi nhan yeu cau JSON tu chinh website; khong cho phep dang nhap cheo website.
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
    // POST: nonce trong cookie phải khớp nonce nằm trong ID Token, để chống dùng lại token cũ (replay).
    const nonce = readNonce(req);
    if (!/^[\w-]{43}$/.test(nonce)) {
      return send(401, { error: "Lượt đăng nhập đã hết hạn. Hãy thử lại." });
    }
    try {
      // Thu vien chinh thuc kiem tra chu ky, noi cap, han dung va dung Client ID.
      const ticket = await verifier.verifyIdToken({ idToken: body.credential, audience: clientId });
      const profile = ticket.getPayload();
      const tokenNonce = Buffer.from(String(profile?.nonce || ""));
      const expectedNonce = Buffer.from(nonce);
      if (tokenNonce.length !== expectedNonce.length || !timingSafeEqual(tokenNonce, expectedNonce)) throw new Error("nonce");
      // Chỉ nhận tài khoản Google đã xác minh email (email_verified) và có email đúng dạng.
      if (!/^[\w-]{1,255}$/.test(profile.sub || "") || profile.email_verified !== true ||
          typeof profile.email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profile.email)) throw new Error("profile");
      // Đăng nhập thành công: xoá cookie nonce (Max-Age=0) và chỉ trả về sub, email, tên. Không trả lại token.
      res.setHeader("Set-Cookie", nonceCookie("", req, 0));
      return send(200, { profile: { sub: profile.sub, email: profile.email.toLowerCase(), name: String(profile.name || "").slice(0, 100) } });
    } catch (_) {
      // Khong ghi token hoac thong tin tai khoan vao log.
      return send(401, { error: "Không xác thực được tài khoản Google. Hãy thử lại." });
    }
  };
}

module.exports = createHandler();
module.exports.createHandler = createHandler;
