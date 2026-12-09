# Thư mục `api/` — Hàm máy chủ Serverless (Vercel)

Thư mục `api/` chứa các Vercel Node.js Serverless Function (được cấu hình trong `vercel.json` và dùng chung bởi `scripts/dev.cjs` khi chạy trên máy).

## Điểm cuối hiện có

### `api/auth/google.js` — `/api/auth/google`

Xác minh danh tính Google ID Token phía máy chủ bằng thư viện chính thức `google-auth-library` (không yêu cầu Client Secret).

| Phương thức | Mục đích | Cơ chế bảo mật chính |
| --- | --- | --- |
| `GET /api/auth/google` | Trả về `{ clientId, nonce }` cho `components/auth/google-auth.js` khởi tạo nút Google Identity Services. | Sinh `nonce` ngẫu nhiên 32 byte (`base64url`), lưu cookie `nomnom_google_nonce` gắn cờ `HttpOnly; SameSite=Strict; Max-Age=600` (và `Secure` trên HTTPS), `Cache-Control: no-store`. |
| `POST /api/auth/google` | Nhận `{ credential }` (Google ID Token), xác minh chữ ký/hạn dùng/`audience`/`nonce`, trả `{ profile: { sub, email, name } }`. | Kiểm tra cùng nguồn (`Origin.host === Host`), bắt buộc `application/json`, giới hạn kích thước body 16 KB, so sánh `nonce` theo thời gian hằng (`timingSafeEqual`), yêu cầu `email_verified === true`, hủy cookie `nonce` ngay sau 1 lượt dùng. |

## Biến môi trường yêu cầu

- `GOOGLE_CLIENT_ID`: mã OAuth Web Client ID có đuôi `.apps.googleusercontent.com` (xem `.env.example`). Nếu thiếu hoặc sai định dạng, endpoint trả HTTP `503` (fail-closed) và người dùng vẫn đăng nhập bình thường bằng email/mật khẩu.
