# Thư mục `scripts/` — Bộ điều khiển trang và máy chủ cục bộ

Thư mục `scripts/` gồm hai phần tách biệt rõ vai trò:
- `scripts/pages/`: mã JavaScript điều phối từng trang chạy trên trình duyệt.
- `scripts/dev.cjs`: máy chủ Node.js chạy thử cục bộ (`npm run dev`), **không** được phục vụ công khai qua HTTP.

## Bản đồ thư mục

| Tệp | Trang HTML sử dụng | Trách nhiệm chính |
| --- | --- | --- |
| `pages/home.js` | `index.html` | Slider banner, tải món phổ biến, món mới cộng đồng, bảng vinh danh, danh mục phổ biến và đồng bộ nút CTA theo trạng thái đăng nhập. |
| `pages/contact.js` | `contact.html` | Kiểm tra hợp lệ biểu mẫu liên hệ và lưu góp ý qua `POST /contact`. |
| `pages/category.js` | `pages/category.html` | Chuyển đổi màn hình chọn danh mục / danh sách món, lọc 7 nhóm thẻ, đánh dấu nhãn *Đủ / Chưa đủ nguyên liệu*, sắp xếp và phân trang theo URL. |
| `pages/search.js` | `pages/search.html` | Tìm kiếm theo từ khóa, lọc thời gian nấu/giá tối đa, sắp xếp và đồng bộ trạng thái trên URL. |
| `pages/recipe.js` | `pages/recipe.html` | Hiển thị chi tiết công thức, đổi khẩu phần tự tính lại định lượng & chi phí, mục lục scrollspy, lưu món, in/chia sẻ, đánh giá/bình luận và thông tin cải tiến (fork). |
| `pages/upload.js` | `pages/upload.html` | Đăng tải & cải tiến công thức (ES module), tích hợp `ingredient-picker`, tự tính dinh dưỡng từ `data/nutrition.json`, lưu nháp theo từng tài khoản, nén & tải ảnh. |
| `pages/ingredients.js` | `pages/ingredients.html` | Tìm kiếm/chọn nguyên liệu và so sánh giá tại 6 cửa hàng sắp xếp từ rẻ đến đắt. |
| `pages/fridge.js` | `pages/fridge.html`, `pages/fridge-results.html` | Chọn nguyên liệu trong tủ lạnh (kèm mục *Khác* tự nhập có gợi ý) và hiển thị công thức khớp theo phần trăm nguyên liệu sẵn có. |
| `pages/account.js` | `pages/account/*.html` | Bảo vệ vùng *Góc của tôi*, quản lý 5 trang cá nhân, sửa/xóa công thức đã đăng, đổi ảnh đại diện/bìa và chỉnh sửa/xóa tài khoản (hỗ trợ riêng tài khoản Google). |
| `dev.cjs` | Chạy qua CLI (`npm run dev`) | Phục vụ tệp tĩnh của website trên `http://localhost:3000` và gọi cùng hàm xác minh `api/auth/google.js` như trên Vercel; chặn truy cập `.git`, `api/`, `tests/`, `scripts/dev.cjs`. |
