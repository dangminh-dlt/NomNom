/* Kiểm thử đơn vị cho đăng nhập Google, chạy bằng "npm test" (node --test, Node 22.9 trở lên).
// Không gọi Google thật: tự tạo cặp khoá RSA để ký ID Token giả, và thay verifier hoặc getClientId
// của createHandler bằng bản giả. Phần cuối chạy store.js trong sandbox vm để thử luồng tạo tài khoản. */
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

// Gọi hàm xử lý với req, res giả lập và trả về status, header, body để kiểm tra.
async function invoke(handler, options = {}) {
  const req = { method: "POST", headers: { ...headers, ...options.headers }, body: { credential: "signed-test-token" }, ...options };
  req.headers = { ...headers, ...options.headers };
  const res = { headers: {}, setHeader(key, value) { this.headers[key.toLowerCase()] = value; }, end(value) { this.body = JSON.parse(value); } };
  await handler(req, res);
  return res;
}
function handlerFor(payload = profile) {
  return createHandler({ getClientId: () => CLIENT_ID, verifier: { async verifyIdToken(args) {
    assert.equal(args.audience, CLIENT_ID);
    assert.equal(args.idToken, "signed-test-token");
    return { getPayload: () => payload };
  } } });
}

test("missing configuration fails closed and GET issues an HTTP-only challenge", async () => {
  assert.equal((await invoke(createHandler({ getClientId: () => "" }), { method: "GET" })).statusCode, 503);
  const res = await invoke(handlerFor(), { method: "GET", headers: { "x-forwarded-proto": "https" } });
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.clientId, CLIENT_ID);
  assert.match(res.body.nonce, /^[\w-]{43}$/);
  assert.match(res.headers["set-cookie"], /HttpOnly; SameSite=Strict; Max-Age=600; Secure/);
  assert.equal(res.headers["cache-control"], "no-store");
});

test("verified credential returns only profile fields and clears the challenge", async () => {
  const res = await invoke(handlerFor());
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body, { profile: { sub: profile.sub, email: profile.email, name: profile.name } });
  assert.match(res.headers["set-cookie"], /Max-Age=0/);
  assert.ok(!JSON.stringify(res).includes("signed-test-token"));
});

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

test("reject nonce mismatch, unverified email, invalid subject and verification failure", async () => {
  for (const payload of [{ ...profile, nonce: "b".repeat(43) }, { ...profile, email_verified: false }, { ...profile, sub: "" }]) {
    assert.equal((await invoke(handlerFor(payload))).statusCode, 401);
  }
  const handler = createHandler({ getClientId: () => CLIENT_ID, verifier: { async verifyIdToken() { throw new Error("bad signature"); } } });
  assert.equal((await invoke(handler)).statusCode, 401);
});

test("Google library rejects wrong audience, expired token and invalid signature", async () => {
  // Local signing keys are test fixtures, never a replacement for Google's keys in production.
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const verifier = new OAuth2Client();
  verifier.getFederatedSignonCertsAsync = async () => ({ certs: { fixture: publicKey.export({ type: "spki", format: "pem" }) } });
  const now = Math.floor(Date.now() / 1000);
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

// Nạp store.js trong môi trường giả (localStorage, fetch giả) để thử luồng đăng nhập Google phía trình duyệt.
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
  vm.runInNewContext(fs.readFileSync(path.join(root, "js/store.js"), "utf8"), sandbox);
  return { run: sandbox.window.NomNomStore.run, local, requests, seed: JSON.parse(seed) };
}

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

test("rejected credentials do not create a local session", async () => {
  const app = makeStore({ verificationStatus: 401 });
  assert.equal((await app.run("POST", "/auth/google", { credential: "invalid" })).status, 401);
  assert.equal((await app.run("GET", "/me")).data.user, null);
  assert.equal(app.local.get("nomnom:sid"), undefined);
});

test("matching email does not silently link a password account", async () => {
  const base = makeStore();
  const app = makeStore({ verified: { ...profile, email: base.seed.users[0].email } });
  assert.equal((await app.run("POST", "/auth/google", { credential: "valid-but-email-exists" })).status, 409);
  assert.equal((await app.run("GET", "/me")).data.user, null);
});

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

test("existing demo password login and signup still work", async () => {
  const app = makeStore();
  const login = await app.run("POST", "/auth/login", { identifier: "demo", password: "demo123" });
  assert.equal(login.status, 200);
  assert.equal(login.data.user.authProvider, "password");
  await app.run("POST", "/auth/logout");
  const signup = await app.run("POST", "/auth/register", { username: "normal_test", email: "normal-test@example.com", password: "test123" });
  assert.equal(signup.status, 201);
});
