/**
 * Máy chủ phát triển cục bộ cho NomNom (chạy qua `npm run dev`).
 *
 * Chức năng:
 * - Chuyển tiếp đường dẫn `/api/auth/google` sang cùng hàm xác minh Google dùng trên Vercel
 *   (`api/auth/google.js`), đảm bảo luồng đăng nhập giống môi trường triển khai thật.
 * - Phục vụ các tệp tĩnh của website từ thư mục gốc dự án với bảng MIME chuẩn.
 * - Chặn truy cập thư mục ẩn (`.git`, `.env`...), thư mục máy chủ/kiểm thử/nhật ký cục bộ
 *   và mọi nỗ lực thoát thư mục gốc (`../`).
 *
 * Phụ thuộc: `node:http`, `node:fs`, `node:path`, `../api/auth/google`.
 * Điểm chạy trực tiếp: lắng nghe trên `127.0.0.1:${PORT || 3000}` (không xuất module).
 */

/* ===== Cấu hình máy chủ & bảng MIME ===== */

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const googleAuth = require("../api/auth/google");
const root = path.resolve(__dirname, "..");

/** Bảng ánh xạ phần mở rộng tệp tĩnh sang Content-Type hợp lệ (chỉ phục vụ các định dạng có trong danh sách). */
const types = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".avif": "image/avif", ".ico": "image/x-icon", ".woff": "font/woff", ".woff2": "font/woff2", ".ttf": "font/ttf" };

/* ===== Khởi tạo máy chủ HTTP cục bộ ===== */

http.createServer(async (req, res) => {
  // Thêm header bảo mật cơ bản: tránh trình duyệt tự đoán MIME và kiểm soát Referrer khi rời trang.
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  try {
    const url = new URL(req.url, "http://localhost");
    // Yêu cầu đăng nhập Google: chuyển cho hàm xác minh dùng chung trong api/auth/google.js.
    if (url.pathname === "/api/auth/google") return await googleAuth(req, res);
    if (!["GET", "HEAD"].includes(req.method)) { res.writeHead(405); return res.end(); }
    let pathname = decodeURIComponent(url.pathname);
    // Đường dẫn kết thúc bằng "/" thì mặc định trả tệp index.html trong thư mục đó.
    if (pathname.endsWith("/")) pathname += "index.html";
    const parts = pathname.split("/").filter(Boolean);
    // Chặn thư mục ẩn (.git, .env...), thư mục máy chủ/kiểm thử/nhật ký cục bộ;
    // riêng thư mục scripts/ chỉ cho phép truy cập scripts/pages/ chứa mã chạy trên trình duyệt.
    const blockedTop = new Set(["node_modules", "api", "tests", "docs", "task", "nhat-ky", "report"]);
    const isBlockedScript = parts[0] === "scripts" && parts[1] !== "pages";
    if (parts.some(part => part.startsWith(".")) || blockedTop.has(parts[0]) || isBlockedScript) {
      res.writeHead(404); return res.end();
    }
    const file = path.resolve(root, "." + pathname);
    // Nếu đường dẫn tương đối bắt đầu bằng ".." hoặc là đường dẫn tuyệt đối (lệch ổ đĩa trên Windows)
    // nghĩa là thoát ra ngoài thư mục dự án: trả 404 để không làm lộ tệp khác trên máy.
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
