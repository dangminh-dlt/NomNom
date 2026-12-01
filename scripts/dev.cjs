/* May chu local: cung cap file tinh va dung cung ham Google voi Vercel. */
// Chạy bằng "npm run dev". Đường dẫn /api/auth/google gọi cùng hàm với Vercel, còn lại phục vụ file tĩnh.
// Chặn thư mục ẩn (.git...), node_modules, api, scripts, tests và mọi đường dẫn thoát ra ngoài thư mục dự án (../).
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const googleAuth = require("../api/auth/google");
const root = path.resolve(__dirname, "..");
const types = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".avif": "image/avif", ".ico": "image/x-icon", ".woff": "font/woff", ".woff2": "font/woff2", ".ttf": "font/ttf" };
http.createServer(async (req, res) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  try {
    const url = new URL(req.url, "http://localhost");
    // Yêu cầu đăng nhập Google: chuyển cho hàm xác minh trong api/auth/google.js.
    if (url.pathname === "/api/auth/google") return await googleAuth(req, res);
    if (!["GET", "HEAD"].includes(req.method)) { res.writeHead(405); return res.end(); }
    let pathname = decodeURIComponent(url.pathname);
    // Đường dẫn kết thúc bằng "/" thì trả file index.html trong thư mục đó.
    if (pathname.endsWith("/")) pathname += "index.html";
    if (pathname.split("/").some(part => part.startsWith(".") || ["node_modules", "api", "scripts", "tests"].includes(part))) {
      res.writeHead(404); return res.end();
    }
    const file = path.resolve(root, "." + pathname);
    // relative bắt đầu bằng ".." nghĩa là file nằm ngoài thư mục dự án: trả 404 để không lộ file khác trên máy.
    const relative = path.relative(root, file);
    const type = types[path.extname(file).toLowerCase()];
    if (!type || relative.startsWith("..") || path.isAbsolute(relative)) { res.writeHead(404); return res.end(); }
    const stat = await fs.promises.stat(file).catch(() => null);
    if (!stat?.isFile()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "Content-Type": type + (/text|json/.test(type) ? "; charset=utf-8" : "") });
    if (req.method === "HEAD") return res.end();
    fs.createReadStream(file).on("error", () => res.destroy()).pipe(res);
  } catch (_) { res.writeHead(400); res.end(); }
}).listen(Number(process.env.PORT) || 3000, "127.0.0.1", () => console.log("NomNom: http://localhost:" + (Number(process.env.PORT) || 3000)));
