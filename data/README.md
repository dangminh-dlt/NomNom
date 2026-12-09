# Thư mục `data/` — Dữ liệu tĩnh của ứng dụng

Thư mục `data/` lưu các tệp JSON tĩnh mà trình duyệt tải về bằng `fetch`. Mọi thay đổi của người dùng (tài khoản mới, công thức đăng tải, món đã lưu, đánh giá, lịch sử xem) **không** ghi đè vào thư mục này mà lưu cục bộ tại `localStorage` qua `services/store.js`.

## Bản đồ tệp

| Tệp | Nơi sử dụng | Nội dung |
| --- | --- | --- |
| `db.json` | `services/store.js` | Kho dữ liệu gốc gồm **131 công thức** (14 danh mục), **8 tài khoản mẫu** (trong đó có tài khoản dùng thử `demo` / `demo123`), **29 đánh giá**, **9 lượt lưu** và **4 bản ghi lịch sử** mẫu. |
| `nutrition.json` | `scripts/pages/upload.js` | Bảng thành phần dinh dưỡng tham khảo theo 100g (`per100g`: 52 nguyên liệu phổ biến) và khối lượng quy đổi theo đơn vị đếm (`gramsPerUnit`: 18 nguyên liệu) dùng cho nút **TÍNH TỰ ĐỘNG** ở trang Đăng tải công thức. |
