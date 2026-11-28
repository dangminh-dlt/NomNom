# Bàn giao đăng nhập Google — NomNom

Người chuẩn bị: **[CODEX]**, ngày 28/11/2026.

## Bản đang chạy và phần cập nhật

- Website hiện tại: `https://nomnom-smoky.vercel.app`.
- Phần Google đã chạy trên máy và người dùng đã xác nhận đăng nhập bằng tài khoản thật thành công.
- Lượt bàn giao này chuẩn bị code và cấu hình; chưa đẩy Git và chưa thay đổi bản trực tuyến.
- Phần giao diện giữ hai cửa sổ tài khoản hiện có. Nút Google nền trắng, viền mảnh, chữ G màu gốc; trạng thái tải/xác thực dùng vòng chờ trong nút.

## 1. Lấy đủ phần code

Bộ ZIP bàn giao chỉ gồm 18 tệp của tính năng Google. Đối chiếu với repo đích rồi chép các tệp tương ứng; nếu repo đích đã có thay đổi khác trong cùng tệp, ghép phần thay đổi trước khi ghi đè.

| Nhóm | Tệp cần có |
| --- | --- |
| Phụ thuộc và cấu hình | `package.json`, `package-lock.json`, `.env.example`, `.gitignore`, `vercel.json` |
| Máy chủ | `api/auth/google.js`, `scripts/dev.cjs` |
| Dữ liệu và tài khoản | `js/store.js`, `js/data.js`, `js/components/auth.js`, `js/components/google-auth.js`, `js/pages/account.js` |
| Kiểu dáng | `css/components/login.css` |
| Kiểm thử | `tests/google-auth.test.cjs` |
| Hướng dẫn | `README.md`, `STRUCTURE.md`, `docs/GOOGLE-LOGIN.md`, `docs/BAN-GIAO-GOOGLE-LOGIN.md` |

Bộ này không có `.env.local`, `node_modules`, tệp `AGENTS.md` riêng trên máy hoặc sửa đổi riêng ở `pages/account/index.html`.

**Thư mục ảnh:** cấu trúc chuẩn là `images/`, khớp với các đường dẫn `/images/...` trong HTML, CSS và dữ liệu. Lỗi đổi tên thành `assets/` ở nhánh `Thinh` đã được sửa bằng cách khôi phục `images/`, giữ nguyên 345 tệp. Bộ 18 tệp Google không kèm lại toàn bộ ảnh; repo đích cần có sẵn thư mục `images/` gốc. Nếu nhận bản nguồn cũ còn `assets/`, kiểm tra và đồng bộ tên thư mục trước khi đẩy code.

Chạy ở thư mục gốc repo đích:

```powershell
npm ci
npm test
```

## 2. Cho phép tên miền trên Google

Người quản lý Google Cloud mở Client ID đã tạo:

**Google Auth Platform → Clients → Web application → Authorized JavaScript origins**

Thêm và lưu:

```text
https://nomnom-smoky.vercel.app
```

Giữ các địa chỉ localhost nếu tiếp tục thử trên máy. Nếu chỉ mới có tên miền cũ `nomnom-taupe.vercel.app`, cần bổ sung tên miền hiện tại. Không thêm đường dẫn `/pages/...` vào mục origin.

Client ID được nhận riêng từ người cung cấp. Không cần Client Secret trong luồng này.

## 3. Cấu hình Vercel rồi đẩy code

Trong đúng dự án đang phục vụ `nomnom-smoky.vercel.app`:

1. Kiểm tra **Root Directory** là thư mục chứa `index.html`, `package.json`, `vercel.json` và thư mục `api/`.
2. Trong **Settings → Environment Variables**, thêm `GOOGLE_CLIENT_ID` bằng mã `.apps.googleusercontent.com` được cung cấp. Chọn **Production**; thêm Preview nếu cần thử và đã cho phép tên miền Preview trên Google.
3. `vercel.json` đã đặt website tĩnh từ thư mục gốc, `npm ci` cho bước cài đặt và bỏ bước build giao diện. Giữ nguyên phần hàm Node.js tại `api/auth/google.js`.
4. Ghi nhận phần code đã kiểm tra rồi đẩy lên đúng nhánh mà dự án Vercel đang theo dõi. Chờ bản triển khai hoàn thành.
5. Nếu thêm biến môi trường sau khi đã triển khai code, chạy **Redeploy** để bản mới nhận cấu hình.

Tệp `.env.local` trên máy không tự được đưa lên Vercel. Chỉ đẩy code mà chưa thêm `GOOGLE_CLIENT_ID` sẽ khiến nút Google báo chưa sẵn sàng.

## 4. Kiểm tra bản trực tuyến

1. Mở `https://nomnom-smoky.vercel.app/api/auth/google`: phải trả dữ liệu có `clientId` và `nonce`, không phải 404 hoặc 503. Không chia sẻ mã `nonce` hay token đăng nhập.
2. Mở Đăng nhập và Đăng ký, kiểm tra đều có nút Google, không tràn ngang trên điện thoại.
3. Chọn tài khoản Google, kiểm tra thanh đầu trang chuyển sang thành viên.
4. Đăng xuất rồi đăng nhập lại, kiểm tra nhận đúng hồ sơ trên cùng trình duyệt.
5. Hủy cửa sổ Google và kiểm tra biểu mẫu email vẫn dùng được.
6. Thử lưu một món khi chưa đăng nhập và kiểm tra có thể tiếp tục sau khi đăng nhập.

## Phạm vi dữ liệu

Google xác minh danh tính thật. Hồ sơ, phiên, món lưu và bài đăng NomNom vẫn được lưu trong trình duyệt theo kiến trúc đồ án, chưa đồng bộ dữ liệu giữa các máy. Khi trùng email với tài khoản mật khẩu có sẵn, ứng dụng báo dùng cách đăng nhập cũ; chưa có chức năng liên kết tài khoản.

## Giải thích thuật ngữ

- **Origin:** giao thức, tên miền và cổng của địa chỉ, không gồm đường dẫn trang.
- **Client ID:** mã công khai để Google nhận diện ứng dụng NomNom.
- **Biến môi trường:** cấu hình cung cấp cho ứng dụng khi chạy, như `GOOGLE_CLIENT_ID`.
- **Redeploy:** tạo lại bản chạy trực tuyến để nhận code hoặc cấu hình mới.
