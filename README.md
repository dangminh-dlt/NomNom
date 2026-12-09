<p align="center">
  <img src="images/logo.png" alt="NomNom" width="240" />
</p>

<h1 align="center">NomNom: Website công thức nấu ăn</h1>

<p align="center">
  <em>Tìm công thức, nấu theo nguyên liệu đang có trong tủ lạnh, so sánh giá nguyên liệu và chia sẻ món của chính bạn.</em>
</p>

---

## 📖 Giới thiệu

NomNom là website công thức nấu ăn giúp bạn trả lời câu hỏi quen thuộc: **"Tủ lạnh của mình đang có gì, hôm nay nấu món gì?"**. Bạn có thể tra cứu hơn 130 công thức, chọn nguyên liệu đang có để được gợi ý món phù hợp, so sánh giá nguyên liệu giữa các cửa hàng, rồi lưu, đánh giá hoặc đăng công thức của riêng mình.

Đây là đồ án môn **IE104 - Internet và Công nghệ Web** (GV: ThS. Võ Tấn Khoa), làm theo nhóm 5 người. Điểm nhấn của sản phẩm:

- **Nấu theo tủ lạnh:** chọn nguyên liệu đang có (hoặc tự nhập) và nhận gợi ý kèm nhãn *Đủ / Chưa đủ nguyên liệu*, phần trăm khớp, nguyên liệu còn thiếu.
- **So sánh giá nguyên liệu:** xem giá một nguyên liệu ở 6 cửa hàng, sắp từ rẻ đến đắt, có ảnh minh họa cho 154 nguyên liệu.
- **Cộng đồng:** đăng tải công thức kèm ảnh, lưu món yêu thích, đánh giá sao và bình luận.
- **Giao diện HTML, CSS và JavaScript thuần:** dữ liệu đồ án được xử lý và lưu trong trình duyệt; đăng nhập Google dùng thư viện chính thức của Google và một hàm máy chủ để xác minh danh tính.
- **Bố cục theo Figma và co giãn:** hiển thị tốt trên máy tính, máy tính bảng và điện thoại.

## Cài đặt và sử dụng (Local)

Mở terminal ở thư mục chứa `index.html` và `package.json`. Cần Node.js từ 22.9.

```sh
npm ci
npm run dev
```

Mở [NomNom trên máy](http://localhost:3000/). Website cần chạy qua máy chủ cục bộ vì các trang và dữ liệu dùng đường dẫn tính từ thư mục gốc. Để bật đăng nhập Google trên máy, sao chép `.env.example` thành `.env.local` và điền `GOOGLE_CLIENT_ID`.

- Vào trang chủ để tìm công thức, lọc theo nguyên liệu hoặc so sánh giá.
- Đăng ký hoặc đăng nhập để lưu, đánh giá và đăng công thức.
- Mở [trang Liên hệ](https://nomnom-smoky.vercel.app/contact.html) để góp ý. Góp ý của bản đồ án được lưu trong trình duyệt hiện tại.

Chạy `npm test` để kiểm tra phần xác thực.

## Tổ chức thư mục

Mã nguồn NomNom được tổ chức theo **kiến trúc phân lớp kết hợp thành phần đồng vị trí (co-located components)** giúp dễ đọc, dễ bảo trì và triển khai trực tiếp trên Vercel mà không cần bước build:

| Thư mục | Trách nhiệm | Tài liệu chi tiết |
| --- | --- | --- |
| `pages/` | Các trang HTML con (`category`, `search`, `recipe`, `upload`, `fridge`, `ingredients`, `account/`) | [pages/README.md](pages/README.md) |
| `components/` | Component tái sử dụng gom chung `.css` + `.js` (`auth`, `header`, `footer`, `filter`, `fridge-filter`, `pager`, `back-to-top`, `ingredient-picker`) | [components/README.md](components/README.md) |
| `services/` | Tầng dữ liệu cục bộ (`store.js`) và lớp truy cập API thống nhất (`data.js`) | [services/README.md](services/README.md) |
| `utils/` | Tiện ích dùng chung: bảng đường dẫn tập trung (`routes.js`), thẻ món/phân trang (`listing.js`), co chữ (`fit-names.js`) | [utils/README.md](utils/README.md) |
| `styles/` | Design tokens (`tokens.css`) và bảng kiểu riêng theo trang (`styles/pages/*.css`) | [styles/README.md](styles/README.md) |
| `scripts/` | Bộ điều khiển JS theo từng trang (`scripts/pages/*.js`) và máy chủ chạy local (`dev.cjs`) | [scripts/README.md](scripts/README.md) |
| `api/` | Hàm Serverless trên Vercel xác minh đăng nhập Google (`api/auth/google.js`) | [api/README.md](api/README.md) |
| `data/`, `images/`, `fonts/`, `tests/` | Dữ liệu mẫu JSON, hình ảnh, phông chữ Inter và bộ kiểm thử tự động | [STRUCTURE.md](STRUCTURE.md) |

Xem sơ đồ kiến trúc đầy đủ và bảng **Tìm code theo thao tác** tại [STRUCTURE.md](STRUCTURE.md); xem phân công phụ trách tệp và trọng tâm vấn đáp cá nhân tại [OWNERSHIP.md](OWNERSHIP.md).

## 👥 Thành viên nhóm

Nhóm: **11**

| STT | Họ tên | MSSV | Phần phụ trách |
|---|---|---|---|
| 1 | Võ Thị Thanh Thư | 23521547 | Viết mô tả chức năng chính; thiết kế Figma và code trang công thức theo nguyên liệu tủ lạnh và trang kết quả; bảng phân công, file text; slide; thuyết trình |
| 2 | Đặng Lê Thanh Minh | 24521051 | Thiết kế Figma và code trang Về chúng tôi (About Us), trang cá nhân (lịch sử, đã lưu, đã đánh giá, đã đăng); tạo và thiết lập repository GitHub; kiểm tra và sửa lỗi website |
| 3 | Trương Tấn Phát | 24521322 | Thiết kế Figma và code trang danh mục, trang kết quả tìm kiếm; slide; thuyết trình |
| 4 | Lê Hải Thạch | 24521590 | Thiết kế Figma và code trang chủ, chi tiết công thức, đăng công thức, so sánh giá nguyên liệu |
| 5 | Nguyễn Quốc Thịnh | 24521695 | Thiết kế Figma và code header, footer, đăng nhập, đăng ký; quay video demo; viết báo cáo |

---

## 🔗 Các thông tin liên quan

- 🌐 **Demo trực tuyến:** https://nomnom-smoky.vercel.app
- 💻 **Mã nguồn (GitHub, lịch sử đóng góp theo từng thành viên):** https://github.com/hcmuit-minhdang/NomNom
- 🎨 **Thiết kế Figma:** https://www.figma.com/design/1XVDA0jnedoKuCL9rYodr7/IE104
- 🗂️ **Quản lý công việc:** https://app.notion.com/p/IE104-NomNom-41c2218b6ea98086b85be6ce87b3a267
- 🎬 **Video báo cáo và demo (YouTube, unlisted):** https://www.youtube.com/watch?v=xgjWWmRne1M

