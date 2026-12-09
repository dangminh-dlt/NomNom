# Thư mục `tests/` — Kiểm thử tự động

Thư mục `tests/` chứa bộ kiểm thử tự động chạy bằng `node:test` tích hợp sẵn của Node.js (`>=22.9`), không cần framework kiểm thử bên ngoài.

## Cách chạy

Từ thư mục gốc dự án (sau khi chạy `npm ci` để cài `google-auth-library`):

```sh
npm test
```

## Phạm vi kiểm thử (`google-auth.test.cjs`)

Gồm **10 ca kiểm thử** chia làm hai lớp:

1. **Xác minh phía máy chủ (`api/auth/google.js`):**
   - Từ chối an toàn (HTTP 503) khi thiếu `GOOGLE_CLIENT_ID`; `GET` cấp `nonce` và cookie `HttpOnly; SameSite=Strict; Secure`.
   - Trả đúng 3 trường `sub`, `email`, `name`, xóa cookie `nonce` ngay sau 1 lượt và không rò rỉ token.
   - Chặn sai phương thức HTTP (405), yêu cầu khác origin (403), sai `Content-Type` (415), thiếu cookie `nonce` (401), JSON/body sai hoặc vượt giới hạn (400).
   - Từ chối sai `nonce`, email chưa xác minh (`email_verified: false`), `sub` rỗng và lỗi xác minh chữ ký.
   - Kiểm chứng với cặp khóa RSA giả lập thông qua `OAuth2Client` thật: từ chối sai `aud`, token hết hạn và chữ ký bị sửa.
2. **Tích hợp kho cục bộ (`services/store.js`):**
   - Đăng nhập Google lần đầu tạo hồ sơ mới (`201`), lần sau tái sử dụng đúng hồ sơ theo `sub` (`200`), đổi mã phiên mới và không lưu ID token vào `localStorage`.
   - Không tạo phiên khi máy chủ từ chối xác thực (`401`).
   - Không tự ghép vào tài khoản mật khẩu trùng email (`409`).
   - Tài khoản Google đổi tên đăng nhập và xóa dữ liệu cục bộ bằng tên tài khoản (không hỏi mật khẩu Google), đồng thời chặn đổi email/mật khẩu tại NomNom (`400`).
   - Giữ nguyên hoạt động đăng nhập (`demo` / `demo123`) và đăng ký bằng mật khẩu truyền thống.
