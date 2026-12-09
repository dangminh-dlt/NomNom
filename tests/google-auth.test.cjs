/**
 * Bộ kiểm thử đơn vị và tích hợp cho luồng đăng nhập Google, chạy bằng `npm test` (`node --test`, Node 22.9+).
 *
 * Đối tượng kiểm thử:
 * - `/api/auth/google.js` (`createHandler`): phát hành cookie nonce, bảo vệ nguồn gốc/Content-Type,
 *   và xác minh chữ ký Google ID Token (kể cả kiểm thử thật với `google-auth-library` dùng cặp khóa RSA cục bộ).
 * - `/services/store.js`: chạy trong sandbox `node:vm` tách biệt kèm `localStorage`/`fetch` giả và dữ liệu mẫu
 *   `/data/db.json` để kiểm chứng tạo phiên, tái sử dụng tài khoản, chặn tự động gộp email và thao tác hồ sơ.
 *
 * Lưu ý bảo mật: không bao giờ gọi máy chủ Google thật trong bộ kiểm thử; mọi khóa ký và token đều là fixture cục bộ.
 */

/* ===== Nhập mô-đun và hằng số fixture ===== */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { generateKeyPairSync, sign, webcrypto } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { OAuth2Client } = require("google-auth-library");
const { createHandler } = require("../api/auth/google");

const CLIENT_ID = "123-test.apps.googleusercontent.com";
const NONCE = "a".repeat(43);
const profile = { sub: "google-test-user", email: "google-test@example.com", name: "Google Test", email_verified: true, nonce: NONCE };
const headers = { host: "localhost:3000", origin: "http://localhost:3000", "content-type": "application/json", cookie: "nomnom_google_nonce=" + NONCE };
const root = path.resolve(__dirname, "..");

/* ===== Hàm trợ giúp gọi handler HTTP giả lập ===== */

/**
 * Gọi handler serverless với đối tượng `req`/`res` giả lập tối giản và trả về kết quả `res` đã phân tích JSON.
 * @param {Function} handler Hàm xử lý tạo bởi `createHandler`.
 * @param {Object} [options={}] Ghi đè phương thức, tiêu đề hoặc thân yêu cầu.
 * @returns {Promise<{ statusCode?: number, headers: Object, body?: Object }>} Đối tượng phản hồi giả lập.
 */
async function invoke(handler, options = {}) {
  const req = { method: "POST", headers: { ...headers, ...options.headers }, body: { credential: "signed-test-token" }, ...options };
  req.headers = { ...headers, ...options.headers };
  const res = { headers: {}, setHeader(key, value) { this.headers[key.toLowerCase()] = value; }, end(value) { this.body = JSON.parse(value); } };
  await handler(req, res);
  return res;
}

/**
 * Tạo handler `/api/auth/google` với bộ xác minh giả trả về `payload` chỉ định
 * sau khi khẳng định handler truyền đúng `audience` và `idToken`.
 * @param {Object} [payload=profile] Dữ liệu claim giả lập trả về từ `ticket.getPayload()`.
 * @returns {Function} Handler đã gắn verifier fixture.
 */
function handlerFor(payload = profile) {
  return createHandler({ getClientId: () => CLIENT_ID, verifier: { async verifyIdToken(args) {
    assert.equal(args.audience, CLIENT_ID);
    assert.equal(args.idToken, "signed-test-token");
    return { getPayload: () => payload };
  } } });
}

/* ===== Kiểm thử endpoint /api/auth/google ===== */

// Thiếu cấu hình phải đóng an toàn (503 fail-closed); GET hợp lệ phải cấp cookie nonce HttpOnly/SameSite=Strict/Secure và tắt cache
test("missing configuration fails closed and GET issues an HTTP-only challenge", async () => {
  assert.equal((await invoke(createHandler({ getClientId: () => "" }), { method: "GET" })).statusCode, 503);
  const res = await invoke(handlerFor(), { method: "GET", headers: { "x-forwarded-proto": "https" } });
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.clientId, CLIENT_ID);
  assert.match(res.body.nonce, /^[\w-]{43}$/);
  assert.match(res.headers["set-cookie"], /HttpOnly; SameSite=Strict; Max-Age=600; Secure/);
  assert.equal(res.headers["cache-control"], "no-store");
});

// Xác minh thành công chỉ trả về đúng các trường hồ sơ tối thiểu, xóa cookie nonce một lần dùng và không rò rỉ token gốc
test("verified credential returns only profile fields and clears the challenge", async () => {
  const res = await invoke(handlerFor());
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body, { profile: { sub: profile.sub, email: profile.email, name: profile.name } });
  assert.match(res.headers["set-cookie"], /Max-Age=0/);
  assert.ok(!JSON.stringify(res).includes("signed-test-token"));
});

// Từ chối yêu cầu sai phương thức, khác nguồn gốc (chống CSRF), sai Content-Type, thiếu cookie nonce hoặc body bất thường
test("reject cross-site requests, missing nonce, invalid JSON, methods and content types", async () => {
  for (const [options, status] of [
    [{ method: "PUT" }, 405],
    [{ headers: { origin: "https://attacker.example" } }, 403],
    [{ headers: { origin: undefined } }, 403],
    [{ headers: { "content-type": "text/plain" } }, 415],
    [{ headers: { cookie: "" } }, 401],
    [{ body: "{" }, 400],
    [{ body: { credential: "" } }, 400],
    [{ body: { credential: "x".repeat(12001) } }, 400]
  ]) assert.equal((await invoke(handlerFor(), options)).statusCode, status);
});

// Từ chối khi lệch nonce, email chưa xác minh, thiếu mã định danh `sub` hoặc chữ ký xác minh thất bại
test("reject nonce mismatch, unverified email, invalid subject and verification failure", async () => {
  for (const payload of [{ ...profile, nonce: "b".repeat(43) }, { ...profile, email_verified: false }, { ...profile, sub: "" }]) {
    assert.equal((await invoke(handlerFor(payload))).statusCode, 401);
  }
  const handler = createHandler({ getClientId: () => CLIENT_ID, verifier: { async verifyIdToken() { throw new Error("bad signature"); } } });
  assert.equal((await invoke(handler)).statusCode, 401);
});

/* ===== Kiểm thử xác minh chữ ký RS256 với google-auth-library ===== */

test("Google library rejects wrong audience, expired token and invalid signature", async () => {
  // Tạo cặp khóa RSA tạm ngay trong kiểm thử để kiểm chứng đường chạy thật của `OAuth2Client`, không thay thế chứng chỉ Google ở môi trường chạy thật
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const verifier = new OAuth2Client();
  verifier.getFederatedSignonCertsAsync = async () => ({ certs: { fixture: publicKey.export({ type: "spki", format: "pem" }) } });
  const now = Math.floor(Date.now() / 1000);

  /**
   * Ký một chuỗi JWT RS256 giả lập với các claim mặc định hợp lệ và cho phép ghi đè từng trường để tạo ca lỗi.
   * @param {Object} [claims={}] Các trường claim cần ghi đè (vd. `aud`, `exp`).
   * @returns {string} Chuỗi JWT gồm header.payload.signature mã hóa base64url.
   */
  function token(claims = {}) {
    const head = Buffer.from(JSON.stringify({ alg: "RS256", kid: "fixture" })).toString("base64url");
    const body = Buffer.from(JSON.stringify({ ...profile, iss: "https://accounts.google.com", aud: CLIENT_ID, iat: now, exp: now + 300, ...claims })).toString("base64url");
    return head + "." + body + "." + sign("RSA-SHA256", Buffer.from(head + "." + body), privateKey).toString("base64url");
  }

  const handler = createHandler({ getClientId: () => CLIENT_ID, verifier });
  assert.equal((await invoke(handler, { body: { credential: token() } })).statusCode, 200);
  for (const credential of [token({ aud: "different-client" }), token({ iat: now - 3600, exp: now - 1000 }), token().replace(/\.[^.]+$/, ".invalid")]) {
    assert.equal((await invoke(handler, { body: { credential } })).statusCode, 401);
  }
});

/* ===== Môi trường sandbox cho /services/store.js ===== */

/**
 * Nạp `/services/store.js` vào một ngữ cảnh `vm` cô lập kèm `localStorage` trong bộ nhớ
 * và `window.fetch` giả lập `/data/db.json` cùng `/api/auth/google` để kiểm thử luồng phía trình duyệt.
 * @param {Object} [options={}] Tùy chọn phản hồi xác minh giả lập.
 * @param {Object} [options.verified=profile] Hồ sơ đã xác minh trả về khi trạng thái là 200.
 * @param {number} [options.verificationStatus=200] Mã HTTP giả lập của `/api/auth/google`.
 * @returns {{ run: Function, local: Map<string, string>, requests: Object[], seed: Object }} Bộ điều khiển kho dữ liệu cô lập.
 */
function makeStore({ verified = profile, verificationStatus = 200 } = {}) {
  const local = new Map();
  const seed = fs.readFileSync(path.join(root, "data/db.json"), "utf8");
  const requests = [];
  const sandbox = { console, URL, URLSearchParams, TextEncoder, TextDecoder, crypto: webcrypto, setTimeout, clearTimeout,
    location: { origin: "http://localhost:3000" },
    localStorage: { getItem: key => local.get(key) ?? null, setItem: (key, value) => local.set(key, value), removeItem: key => local.delete(key) },
    window: { fetch: async (url, options) => {
      if (url === "/data/db.json") return new Response(seed);
      assert.equal(url, "/api/auth/google");
      requests.push(options);
      return new Response(JSON.stringify(verificationStatus === 200 ? { profile: verified } : { error: "Rejected credential" }), { status: verificationStatus });
    } }
  };
  vm.runInNewContext(fs.readFileSync(path.join(root, "services/store.js"), "utf8"), sandbox);
  return { run: sandbox.window.NomNomStore.run, local, requests, seed: JSON.parse(seed) };
}

/* ===== Kiểm thử luồng tài khoản Google trong store ===== */

// Đăng nhập lần đầu tạo tài khoản (201), lần sau tái sử dụng đúng `user.id` (200), xoay vòng `nomnom:sid` và không lưu ID Token vào localStorage
test("new and returning Google login reuse the same account without saving the token", async () => {
  const app = makeStore();
  const first = await app.run("POST", "/auth/google", { credential: "secret-google-id-token" });
  assert.equal(first.status, 201);
  assert.equal(first.data.user.authProvider, "google");
  assert.equal((await app.run("GET", "/me")).data.user.id, first.data.user.id);
  assert.equal(app.requests[0].credentials, "same-origin");
  assert.deepEqual(JSON.parse(app.requests[0].body), { credential: "secret-google-id-token" });
  assert.ok(!Array.from(app.local.values()).join("").includes("secret-google-id-token"));
  const firstSid = app.local.get("nomnom:sid");
  await app.run("POST", "/auth/logout");
  assert.equal((await app.run("GET", "/me")).data.user, null);
  const again = await app.run("POST", "/auth/google", { credential: "another-token" });
  assert.equal(again.status, 200);
  assert.equal(again.data.user.id, first.data.user.id);
  assert.notEqual(app.local.get("nomnom:sid"), firstSid);
});

// Khi `/api/auth/google` từ chối (401), store không được phép tạo phiên cục bộ hay ghi `nomnom:sid`
test("rejected credentials do not create a local session", async () => {
  const app = makeStore({ verificationStatus: 401 });
  assert.equal((await app.run("POST", "/auth/google", { credential: "invalid" })).status, 401);
  assert.equal((await app.run("GET", "/me")).data.user, null);
  assert.equal(app.local.get("nomnom:sid"), undefined);
});

// Trùng email với tài khoản mật khẩu sẵn có phải trả về 409, không tự động gộp tài khoản để tránh chiếm quyền
test("matching email does not silently link a password account", async () => {
  const base = makeStore();
  const app = makeStore({ verified: { ...profile, email: base.seed.users[0].email } });
  assert.equal((await app.run("POST", "/auth/google", { credential: "valid-but-email-exists" })).status, 409);
  assert.equal((await app.run("GET", "/me")).data.user, null);
});

// Tài khoản Google được đổi tên đăng nhập và xóa dữ liệu cục bộ bằng chuỗi xác nhận username, nhưng bị chặn đổi email/mật khẩu
test("Google profile can rename and delete local data without asking for Google password", async () => {
  const app = makeStore();
  await app.run("POST", "/auth/google", { credential: "valid" });
  assert.equal((await app.run("PATCH", "/me", { username: "google_renamed" })).status, 200);
  assert.equal((await app.run("PATCH", "/me", { email: "changed@example.com" })).status, 400);
  assert.equal((await app.run("PATCH", "/me", { newPassword: "test123" })).status, 400);
  assert.equal((await app.run("DELETE", "/me", { confirmation: "wrong" })).status, 400);
  assert.equal((await app.run("DELETE", "/me", { confirmation: "google_renamed" })).status, 200);
  assert.equal((await app.run("GET", "/me")).data.user, null);
});

// Bảo đảm luồng đăng nhập demo và đăng ký bằng mật khẩu truyền thống không bị ảnh hưởng (regression test)
test("existing demo password login and signup still work", async () => {
  const app = makeStore();
  const login = await app.run("POST", "/auth/login", { identifier: "demo", password: "demo123" });
  assert.equal(login.status, 200);
  assert.equal(login.data.user.authProvider, "password");
  await app.run("POST", "/auth/logout");
  const signup = await app.run("POST", "/auth/register", { username: "normal_test", email: "normal-test@example.com", password: "test123" });
  assert.equal(signup.status, 201);
});
