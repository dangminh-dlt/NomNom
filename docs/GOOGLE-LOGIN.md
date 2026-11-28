# Đăng nhập Google — NomNom

Người thực hiện: **[CODEX]**, ngày 28/11/2026.

## Phạm vi

- Hai nút **Đăng nhập bằng Google** và **Đăng ký bằng Google** xuất hiện ở cửa sổ tương ứng trên các trang đã dùng `auth.js`; cả hai dùng chung luồng xác thực.
- Dùng nút và cửa sổ chọn tài khoản chính thức của Google. NomNom không yêu cầu mật khẩu Google.
- Máy chủ xác minh chữ ký, ứng dụng nhận kết quả, hạn dùng và mã xác nhận của lượt đăng nhập.
- Người dùng mới được tạo hồ sơ; người quay lại được nhận diện bằng mã tài khoản Google ổn định `sub`.
- Sau thành công, dùng luồng `NomNomAuth.submitted()` hiện có để cập nhật header, đóng cửa sổ và tiếp tục hành động hoặc địa chỉ `next`.
- Không tự ghép vào tài khoản mật khẩu khi trùng email. Hiện chưa có chức năng liên kết hai cách đăng nhập.

**Giới hạn dữ liệu:** Google xác minh danh tính thật, nhưng hồ sơ NomNom, phiên đăng nhập, món lưu và bài đăng vẫn nằm trong `localStorage` của trình duyệt theo kiến trúc hiện có. Dữ liệu chưa đồng bộ giữa các thiết bị. Phần bổ sung này chưa chuyển toàn bộ ứng dụng thành hệ thống có cơ sở dữ liệu và phân quyền ở máy chủ.

## 1. Tạo Client ID

1. Mở [Google Cloud Console](https://console.cloud.google.com/), chọn hoặc tạo dự án NomNom.
2. Mở **Google Auth Platform → Branding**, điền tên ứng dụng và email hỗ trợ.
3. Trong **Audience**, chọn đối tượng phù hợp. Với nhóm dùng Gmail cá nhân, chọn **External**; nếu ứng dụng đang ở chế độ Testing, thêm tài khoản cần thử vào **Test users**.
4. Mở **Clients → Create client → Web application**.
5. Thêm vào **Authorized JavaScript origins**:
   - `https://nomnom-smoky.vercel.app`
   - `http://localhost`
   - `http://localhost:3000`
6. Tạo và sao chép **Client ID** có đuôi `.apps.googleusercontent.com`.

Không cần Client Secret trong luồng này. Không cần Authorized redirect URI vì đang dùng chế độ popup và callback JavaScript. Nếu dùng tên miền hoặc cổng khác, bổ sung đúng origin tương ứng.

Tên miền hiện tại trong README là `nomnom-smoky.vercel.app`. Nếu Client ID trước đây chỉ cho phép `nomnom-taupe.vercel.app`, người quản lý dự án Google phải thêm tên miền mới ở bước 5; sửa code không tự cập nhật danh sách này trên Google.

Nguồn: [Google — thiết lập ứng dụng web](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid).

## 2. Chạy trên máy

Cần Node.js từ **22.9** trở lên. Mở terminal tại thư mục gốc NomNom:

```powershell
npm install
Copy-Item .env.example .env.local
```

Mở `.env.local` và điền:

```dotenv
GOOGLE_CLIENT_ID=CLIENT_ID_CUA_DU_AN.apps.googleusercontent.com
```

Sau đó:

```powershell
npm run dev
```

Mở `http://localhost:3000`. Khởi động lại lệnh sau khi sửa `.env.local`. Live Server chỉ phục vụ tệp tĩnh, không chạy phần máy chủ xác minh Google; đăng nhập email vẫn hoạt động như trước.

## 3. Cấu hình Vercel

Khi chuẩn bị triển khai phần code này, vào dự án NomNom trên Vercel:

1. Thêm biến môi trường `GOOGLE_CLIENT_ID` với cùng giá trị trên, chọn môi trường cần dùng.
2. Dùng `vercel.json` đi kèm: website tĩnh từ thư mục gốc, cài phụ thuộc bằng `npm ci`, không chạy bước build giao diện; phần xác minh nằm tại `api/auth/google.js`.
3. Triển khai lại để nhận code và biến môi trường mới.
4. Nếu thử trên địa chỉ Preview khác, thêm origin đó vào Google Auth Platform hoặc dùng địa chỉ local đã cấu hình.

Không đưa `.env.local` vào Git. Client ID là mã công khai để nhận diện ứng dụng; nó được cung cấp cho trình duyệt qua API cấu hình. Luồng này không lưu ID token Google vào bộ nhớ trình duyệt.

Người phụ trách đẩy code xem [bàn giao Google Login](BAN-GIAO-GOOGLE-LOGIN.md), gồm các tệp cần lấy, cấu hình Vercel và bước kiểm tra bản trực tuyến.

### Giao diện nút Google

- Nút chính thức dùng nền trắng, viền mảnh, dạng chữ nhật theo kiểu góc của ô nhập, cụm chữ G và nội dung căn giữa, độ rộng theo biểu mẫu.
- Nhãn dùng `signin_with` / `signup_with` do Google dịch sẵn. Bản dịch tiếng Việt của `continue_with` dài hơn và làm nút bị tràn trên màn hình nhỏ.
- Trạng thái tải và chờ xác thực có chữ G màu gốc, vòng chờ và nhãn trong cùng khung cao 44px để tránh nhảy bố cục. Không yêu cầu mật khẩu Google tại NomNom.
- Chỉ thông báo lỗi dùng màu đỏ; trạng thái đang tải được trình đọc màn hình thông báo và không hiện thành một dòng lỗi.
- Giữ nguyên nút chính màu vàng và các ô nhập hiện có. Chuyển động của vòng chờ tuân theo thiết lập giảm chuyển động của thiết bị.
- Nút khi sẵn sàng do Google dựng; không phủ nút vô hình hoặc can thiệp CSS vào nội dung iframe Google.

Biểu tượng cho trạng thái tải lấy từ [tài nguyên Google chính thức](https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg); cách hiển thị theo [hướng dẫn nhận diện Google](https://developers.google.com/identity/branding-guidelines).

## 4. Các tệp chính

| Tệp | Trách nhiệm |
| --- | --- |
| `js/components/auth.js` | Nạp phần Google dùng chung cho các trang có cửa sổ tài khoản |
| `js/components/google-auth.js` | Dựng nút chính thức, tải khi mở cửa sổ, hiển thị trạng thái và xử lý kết quả |
| `api/auth/google.js` | Cấp mã cho lượt đăng nhập và xác minh ID token bằng thư viện Google |
| `js/store.js` | Nối danh tính đã xác minh vào hồ sơ và phiên NomNom đang lưu cục bộ |
| `js/pages/account.js` | Hiển thị tài khoản Google, sửa tên và xóa dữ liệu NomNom mà không hỏi mật khẩu Google |
| `css/components/login.css` | Bố trí nút Google và dòng phân cách cho cả hai cửa sổ |
| `scripts/dev.cjs` | Chạy website và cùng hàm xác minh Google trên máy |
| `vercel.json` | Cấu hình website tĩnh và hàm xác minh Google khi đưa lên Vercel |

## 5. Kiểm tra

Chạy `npm test` để kiểm tra chữ ký giả, sai Client ID, token hết hạn, mã xác nhận sai, yêu cầu khác website, tài khoản mới/cũ, trùng email và luồng mật khẩu cũ. Bộ kiểm thử dùng khóa và tài khoản mẫu riêng; không thay thế lần thử bằng tài khoản Google thật.

Sau khi có Client ID, cần thử bằng trình duyệt:

1. Đăng nhập lần đầu từ cả hai cửa sổ, kiểm tra header chuyển sang thành viên.
2. Đăng xuất rồi đăng nhập lại, kiểm tra giữ đúng hồ sơ và món đã lưu.
3. Hủy cửa sổ Google, kiểm tra vẫn dùng được email.
4. Thử hành động yêu cầu đăng nhập và URL có `next` để kiểm tra quay lại đúng nơi.
5. Thử Google có email trùng tài khoản mật khẩu: cần nhận thông báo, không tự liên kết.

Nguồn triển khai: [Google — nút đăng nhập](https://developers.google.com/identity/gsi/web/guides/display-button), [Google — xác minh ở máy chủ](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token), [Vercel — Node.js Functions](https://vercel.com/docs/functions/runtimes/node-js).

## Kết quả hiện tại

Kết quả ngày 28/11/2026: 10 ca tự động đạt; đã bấm thử hai cửa sổ ở 360px, đăng nhập mật khẩu, header thành viên và quay về trang tài khoản. Các ca Google qua giao diện dùng dữ liệu kiểm thử cô lập. Đã cấu hình Client ID người dùng cung cấp: nút Google chính thức hiển thị và mở trang Google có tên NomNom; máy chủ tải được khóa xác minh của Google. Người dùng đã xác nhận đăng nhập Google thật thành công trên trình duyệt của mình tại `http://localhost:3000` ngày 28/11/2026. Chưa triển khai thay đổi lên bản trực tuyến.

Lượt chỉnh giao diện: đã đo nút chính thức ở 320px, 375px và 1280px, không tràn ngang; khung cao 44px ở trạng thái tải, chờ và lỗi. Đã kiểm tra nhãn đăng ký chính thức, thử lại sau lỗi bằng dữ liệu kiểm thử và xem ảnh các trạng thái. Probe ui-ux có các cảnh báo ở trang chủ/footer có sẵn, ngoài phạm vi nút Google; không kết luận toàn bộ website đạt.

Điểm chỉnh nhận diện: `css/components/login.css` dùng các biến `--auth-yellow`, `--auth-ink`, `--auth-error`; font phần bao ngoài kế thừa Inter của `.site-auth`, còn nút sẵn sàng do Google quản lý font và logo. Giữ giao diện sáng hiện có; không thêm chế độ tối hoặc dữ liệu mẫu vào sản phẩm.

## Giải thích thuật ngữ

- **Client ID:** mã công khai để Google biết yêu cầu đăng nhập thuộc ứng dụng nào.
- **Origin:** phần giao thức, tên miền và cổng của địa chỉ, không gồm đường dẫn trang.
- **ID token:** kết quả có chữ ký Google để máy chủ kiểm tra danh tính người dùng.
- **Nonce:** mã ngẫu nhiên gắn kết kết quả Google với đúng lượt đăng nhập đang diễn ra.
- **localStorage:** vùng lưu dữ liệu của website trong từng trình duyệt.
