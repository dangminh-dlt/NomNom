# Thư mục `utils/` — Tiện ích dùng chung

Thư mục `utils/` chứa các mô-đun tiện ích độc lập được tái sử dụng giữa nhiều trang và component, giúp tránh trùng lặp đường dẫn cứng và mã dựng giao diện lặp lại.

## Bản đồ thư mục

| Tệp | Đối tượng xuất ra | Trách nhiệm |
| --- | --- | --- |
| `routes.js` | `window.NomNomRoutes` (`NomNom.routes`) | Bảng đường dẫn cố định và các hàm dựng URL an toàn (`recipe()`, `category()`, `forkRecipe()`, `loginRedirect()`) cho toàn website. |
| `listing.js` | `NomNom.cardHtml`, `NomNom.skeletonHtml`, `NomNom.pagerHtml`, `NomNom.statusTagHtml`, `NomNom.fallbackImg`, `NomNom.errorText` | Tạo HTML chuẩn cho thẻ món ăn, khung xương đang tải (skeleton), thanh phân trang và ảnh dự phòng cho Trang chủ, Danh mục, Tìm kiếm và Tủ lạnh. |
| `fit-names.js` | Tự khởi chạy (`MutationObserver` + `resize`) | Tự động co nhỏ cỡ chữ tên món ăn để vừa 1 dòng (tối thiểu 11px), nếu vẫn dài sẽ tự ngắt tối đa 2 dòng để không vỡ bố cục thẻ. |

## Nguyên tắc sử dụng

- Các tiện ích hiển thị HTML trong `listing.js` luôn đi qua `NomNom.esc()` (từ `services/data.js`) để chống chèn mã độc (XSS).
- Khi bổ sung trang mới, khai báo đường dẫn tập trung tại `utils/routes.js` để header, footer và các trang con cùng tham chiếu một nguồn duy nhất.
