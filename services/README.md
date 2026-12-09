# Thư mục `services/` — Tầng dữ liệu và kho lưu trữ cục bộ

Thư mục `services/` đóng vai trò tầng truy xuất dữ liệu (Data & Business Logic Layer) cho toàn bộ ứng dụng NomNom, tách biệt hoàn toàn khỏi giao diện HTML/CSS và bộ điều khiển trang trong `scripts/pages/`.

## Bản đồ thư mục

| Tệp | Trách nhiệm |
| --- | --- |
| `store.js` | Kho dữ liệu chạy ngay trong trình duyệt (`window.NomNomStore`): tải dữ liệu mẫu `/data/db.json`, hợp nhất với dữ liệu người dùng lưu trong `localStorage` (`nomnom:state:v2`, `nomnom:sid`), cung cấp router nội bộ xử lý toàn bộ API nghiệp vụ và chuyển tiếp bước xác minh Google tới máy chủ `/api/auth/google`. |
| `data.js` | Lớp khách hàng API dùng chung (`window.NomNom.data`): gói `NomNomStore.run()` thành các hàm `.get()`, `.post()`, `.put()`, `.patch()`, `.del()`, chuẩn hóa lỗi `NomNom.ApiError` kèm thông điệp tiếng Việt và cung cấp các hàm định dạng hiển thị (`esc`, `money`, `minutes`, `stars`, `qs`, `recipeUrl`). |

## Vòng đời dữ liệu

```mermaid
flowchart LR
    Page["scripts/pages/*.js & components/*"] --> Data["services/data.js (NomNom.data)"]
    Data --> Store["services/store.js (NomNomStore.run)"]
    Store --> Seed["data/db.json (131 công thức gốc)"]
    Store --> LS["localStorage (Tài khoản, phiên, lưu, đánh giá, đăng tải)"]
    Store -- "POST /api/auth/google" --> API["api/auth/google.js (Xác minh ID Token)"]
```

## Các nhóm endpoint nội bộ trong `store.js`

- **Xác thực & Tài khoản (`routes/auth`)**: `POST /auth/register`, `POST /auth/login`, `POST /auth/google`, `POST /auth/logout`, `GET /me`, `PATCH /me`, `DELETE /me`.
- **Công thức & Tải ảnh (`routes/recipes`)**: `GET /recipes`, `GET /categories`, `GET /recipes/:id`, `POST /recipes`, `PATCH /recipes/:id`, `DELETE /recipes/:id`, `POST /uploads`.
- **Góc của tôi (`routes/me`)**: `GET /me/overview`, `GET /me/saved`, `GET /me/uploaded`, `GET /me/history`, `DELETE /me/history`, `GET /me/reviews`, `PUT/DELETE /recipes/:id/save`.
- **Đánh giá (`routes/reviews`)**: `GET/POST /recipes/:id/reviews`, `POST /reviews/:id/like`, `DELETE /reviews/:id`.
- **Nguyên liệu & Tủ lạnh (`routes/ingredients`)**: `GET /ingredients`, `GET /ingredients/compare`, `GET /fridge`.
- **Khác (`routes/misc`)**: `POST /contact`, `GET /leaderboard`, `GET /health`.

> **Lưu ý thứ tự nạp:** Mọi trang HTML phải nạp `/services/store.js` **trước** `/services/data.js`, và cả hai đều nạp trước script điều khiển trang. Khi cần nâng cấp sang backend thật, chỉ cần thay hàm `request()` trong `services/data.js`.
