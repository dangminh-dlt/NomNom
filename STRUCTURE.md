# NomNom: Kiến trúc và Cấu trúc thư mục

Giao diện NomNom dùng **HTML5, CSS3 và JavaScript thuần**, được tổ chức theo **kiến trúc phân lớp kết hợp thành phần đồng vị trí (co-located components)** học theo phong cách mã nguồn mở Etsubi:

- Tách biệt rõ **Tầng thành phần tái sử dụng (`components/`)**, **Tầng dữ liệu & dịch vụ (`services/`)**, **Tầng tiện ích (`utils/`)**, **Tầng kiểu dáng (`styles/`)**, **Bộ điều khiển trang (`scripts/pages/`)** và **Hàm xác minh máy chủ (`api/`)**.
- Mỗi thư mục chính đều có tệp `README.md` riêng giải thích trách nhiệm và quy ước sử dụng.
- Mọi đường dẫn trong HTML, CSS, JS đều tính **tuyệt đối từ gốc website** (`/components/...`, `/services/...`, `/utils/...`, `/styles/...`, `/scripts/pages/...`, `/images/...`, `/pages/...`), do đó cần chạy qua máy chủ web cục bộ (`npm run dev`), không mở trực tiếp bằng `file://`.

## Sơ đồ luồng dữ liệu

```mermaid
flowchart LR
    HTML["Trang HTML (index.html, pages/*)"] --> PageJS["scripts/pages/*.js"]
    HTML --> Comp["components/<tên>/ (.css + .js)"]
    PageJS --> Utils["utils/ (routes, listing, fit-names)"]
    PageJS --> Data["services/data.js (NomNom.data)"]
    Comp --> Data
    Data --> Store["services/store.js (NomNomStore)"]
    Store --> Seed["data/db.json (131 công thức)"]
    Store --> LS["localStorage (Phiên & dữ liệu người dùng)"]
    Comp -- "GET /api/auth/google" --> API["api/auth/google.js (Vercel Function)"]
    Store -- "POST /api/auth/google" --> API
```

## Cây thư mục tổng thể

```text
NomNom/
├── index.html, about.html, contact.html, 404.html     # Các trang gốc và trang lỗi
├── README.md, STRUCTURE.md, OWNERSHIP.md              # Tài liệu dự án, kiến trúc và phân công phụ trách tệp
├── robots.txt, sitemap.xml                            # Cấu hình SEO cho công cụ tìm kiếm
├── package.json, package-lock.json, vercel.json       # Phụ thuộc Node.js và cấu hình Vercel
├── .env.example, .gitignore                           # Mẫu biến môi trường và quy tắc Git
├── pages/                                             # Các trang HTML con (giữ nguyên URL /pages/*.html)
│   ├── README.md
│   └── account/                                       # 6 tệp HTML cho Góc của tôi
├── components/                                        # Component tái sử dụng (mỗi thư mục gom chung .css + .js)
│   ├── README.md
│   ├── auth/                                          # auth.js, google-auth.js, login.js, signup.js, login.css, signup.css
│   ├── header/                                        # header.js, header.css
│   ├── footer/                                        # footer.css
│   ├── filter/                                        # filter.js, filter.css
│   ├── fridge-filter/                                 # fridge-filter.js, fridge-filter.css
│   ├── pager/                                         # pager.css
│   ├── back-to-top/                                   # back-to-top.js
│   └── ingredient-picker/                             # ingredient-picker.js, ingredient-picker.css
├── services/                                          # Tầng truy xuất dữ liệu & kho cục bộ
│   ├── README.md
│   ├── store.js                                       # Router nội bộ + đọc data/db.json + lưu localStorage
│   └── data.js                                        # Lớp NomNom.data, ApiError và tiện ích định dạng
├── utils/                                             # Tiện ích dùng chung giữa nhiều trang
│   ├── README.md
│   ├── routes.js                                      # Bảng đường dẫn tập trung NomNomRoutes
│   ├── listing.js                                     # Dựng thẻ món, skeleton, phân trang, ảnh dự phòng
│   └── fit-names.js                                   # Tự động co chữ tên món vừa 1–2 dòng
├── styles/                                            # Design tokens và CSS riêng từng trang
│   ├── README.md
│   ├── tokens.css                                     # Biến màu, phông chữ, bo góc, bóng đổ, z-index
│   └── pages/                                         # 12 tệp CSS riêng cho từng trang
├── scripts/                                           # Bộ điều khiển JS theo trang + máy chủ local
│   ├── README.md
│   ├── dev.cjs                                        # Máy chủ local chạy file tĩnh + /api/auth/google
│   └── pages/                                         # 9 bộ điều khiển JS riêng cho từng trang
├── api/                                               # Vercel Serverless Functions
│   ├── README.md
│   └── auth/google.js                                 # Cấp nonce và xác minh Google ID Token
├── data/                                              # Dữ liệu JSON tĩnh
│   ├── README.md
│   ├── db.json                                        # 131 công thức, tài khoản demo, đánh giá, lượt lưu
│   └── nutrition.json                                 # Dữ liệu dinh dưỡng tham khảo cho nút Tính tự động
├── images/                                            # Toàn bộ ảnh giao diện, công thức và 154 nguyên liệu
├── fonts/                                             # Phông Inter biến thể (inter-variable.woff2) và giấy phép OFL
└── tests/                                             # Kiểm thử tự động bằng node:test
    ├── README.md
    └── google-auth.test.cjs                           # 10 ca kiểm thử xác thực Google & kho cục bộ
```

## Tìm code theo thao tác

| Thao tác của người dùng | Bắt đầu từ đâu |
| --- | --- |
| Mở popup Đăng nhập / Đăng ký hoặc xác nhận Đăng xuất | [components/auth/auth.js](components/auth/auth.js), [login.js](components/auth/login.js), [signup.js](components/auth/signup.js) |
| Đăng nhập bằng nút Google | [components/auth/google-auth.js](components/auth/google-auth.js) → [api/auth/google.js](api/auth/google.js) → route `/api/auth/google` trong [services/store.js](services/store.js) |
| Thanh điều hướng, menu mobile, tìm kiếm nhanh & liên kết footer | [components/header/header.js](components/header/header.js), [header.css](components/header/header.css), [utils/routes.js](utils/routes.js) |
| Lọc món theo nguyên liệu tủ lạnh (overlay trang chủ hoặc trang Tủ lạnh) | [components/fridge-filter/fridge-filter.js](components/fridge-filter/fridge-filter.js), [scripts/pages/fridge.js](scripts/pages/fridge.js) → `GET /fridge` trong [services/store.js](services/store.js) |
| Duyệt danh mục, lọc 7 nhóm thẻ và tìm kiếm món | [scripts/pages/category.js](scripts/pages/category.js), [scripts/pages/search.js](scripts/pages/search.js), [components/filter/filter.js](components/filter/filter.js), [utils/listing.js](utils/listing.js) |
| Xem chi tiết công thức, đổi khẩu phần, lưu món, đánh giá | [scripts/pages/recipe.js](scripts/pages/recipe.js) và [styles/pages/recipe.css](styles/pages/recipe.css) |
| Đăng tải hoặc cải tiến (fork) công thức, tự tính dinh dưỡng | [scripts/pages/upload.js](scripts/pages/upload.js), [components/ingredient-picker/ingredient-picker.js](components/ingredient-picker/ingredient-picker.js), [data/nutrition.json](data/nutrition.json) |
| So sánh giá nguyên liệu ở 6 cửa hàng | [scripts/pages/ingredients.js](scripts/pages/ingredients.js) → `GET /ingredients/compare` trong [services/store.js](services/store.js) |
| Quản lý Góc của tôi (Tổng quan, Đã lưu, Đã đăng, Đánh giá, Lịch sử) | [scripts/pages/account.js](scripts/pages/account.js) và [styles/pages/account.css](styles/pages/account.css) |

## Chi tiết các lớp thư mục

### 1. Các tệp ở thư mục gốc

| Tệp | Chức năng |
| --- | --- |
| `index.html` | Trang chủ: banner slider, tìm kiếm, danh mục phổ biến, công thức nổi bật, công thức mới cộng đồng, bảng vinh danh, overlay Tủ lạnh và lối vào so sánh giá. |
| `about.html` | Trang Về chúng tôi: câu chuyện, hướng dẫn sử dụng (`#huong-dan`), câu hỏi thường gặp (`#faq`) và liên kết tới trang Liên hệ. |
| `contact.html` | Trang Liên hệ (dùng `styles/pages/about.css` và `scripts/pages/contact.js`). |
| `404.html` | Trang báo lỗi khi địa chỉ không tồn tại (Vercel tự dùng tệp này). |
| `README.md`, `STRUCTURE.md`, `OWNERSHIP.md` | Tổng quan dự án, tài liệu kiến trúc thư mục và bảng phân công phụ trách tệp phục vụ bảo trì & vấn đáp cá nhân. |
| `package.json`, `package-lock.json` | Phụ thuộc `google-auth-library` và các lệnh `npm run dev`, `npm test`. |
| `.env.example`, `vercel.json` | Mẫu cấu hình `GOOGLE_CLIENT_ID` và cấu hình triển khai tĩnh + Node.js Function trên Vercel. |
| `robots.txt`, `sitemap.xml` | Chỉ dẫn thu thập dữ liệu SEO (chặn `pages/account/`). |
| `.gitignore` | Danh sách tệp và thư mục không đưa lên Git (`node_modules/`, `.vercel/`, `.env.local`, `docs/`, tệp hệ thống). |

### 2. Các thư mục chuyên biệt (xem thêm `README.md` bên trong mỗi thư mục)

- [`pages/README.md`](pages/README.md) — 14 tệp HTML con (`category`, `search`, `recipe`, `upload`, `ingredients`, `fridge`, `fridge-results`, `policy` và 6 tệp trong `pages/account/`).
- [`components/README.md`](components/README.md) — 8 thư mục component đồng vị trí (`auth`, `header`, `footer`, `filter`, `fridge-filter`, `pager`, `back-to-top`, `ingredient-picker`).
- [`services/README.md`](services/README.md) — Tầng kho dữ liệu `store.js` và lớp gọi dữ liệu `data.js`.
- [`utils/README.md`](utils/README.md) — Đường dẫn tập trung `routes.js`, dựng thẻ/phân trang `listing.js` và co chữ `fit-names.js`.
- [`styles/README.md`](styles/README.md) — Design tokens `tokens.css` và 12 tệp CSS trang trong `styles/pages/`.
- [`scripts/README.md`](scripts/README.md) — 9 bộ điều khiển trang trong `scripts/pages/` và máy chủ chạy local `scripts/dev.cjs`.
- [`api/README.md`](api/README.md) — Hàm xác minh đăng nhập Google `api/auth/google.js`.
- [`data/README.md`](data/README.md) — Dữ liệu mẫu `db.json` (131 công thức) và bảng dinh dưỡng `nutrition.json`.
- [`tests/README.md`](tests/README.md) — Bộ kiểm thử tự động `google-auth.test.cjs` (10 ca kiểm thử).

### 3. Tài nguyên tĩnh (`images/` và `fonts/`)

- `images/`: gồm `logo.png`, `favicon.png`, ảnh banner trang chủ (`banner1.avif`, `banner2.jpg`, `banner3.jpg`), `icons/`, `backgrounds/`, `about/`, `account/`, `dishes/`, `recipes/` (ảnh từng bước theo món và `community/`), `ingredients/` (154 ảnh nguyên liệu kèm `CREDITS.md`).
- `fonts/`: `inter-variable.woff2` (phông chữ Inter biến thể đã cắt gọn) và giấy phép `OFL.txt`.

## Phân công phụ trách thư mục và tệp (Vấn đáp cá nhân)

Bảng dưới đây ánh xạ trực tiếp **thành viên chịu trách nhiệm chính** cho từng thư mục và tệp trong dự án (đối chiếu từ bảng phân công nhóm và lịch sử Git), giúp giảng viên và các thành viên tra cứu nhanh phạm vi chịu trách nhiệm khi bảo trì và vấn đáp cá nhân. Xem hướng dẫn ôn tập chi tiết theo 4 dạng câu hỏi vấn đáp (giải thích mã, nguyên lý hoạt động, lý do kỹ thuật, bài thực hành chỉnh sửa) tại [`OWNERSHIP.md`](OWNERSHIP.md).

### Phân chia theo thành viên

| Thành viên (MSSV) | Chức năng phụ trách | Thư mục & tệp chịu trách nhiệm chính | Tệp phối hợp / API liên quan |
| --- | --- | --- | --- |
| **Võ Thị Thanh Thư** (`23521547`) | Nấu theo nguyên liệu tủ lạnh & trang kết quả | `pages/fridge.html`, `pages/fridge-results.html`, `styles/pages/fridge.css`, `scripts/pages/fridge.js` | `components/filter/`, `components/pager/`, `components/fridge-filter/`, `GET /api/fridge` trong `services/store.js` |
| **Đặng Lê Thanh Minh** (`24521051`) | Về chúng tôi, Liên hệ, Chính sách, 404, Góc của tôi & hạ tầng dùng chung | `about.html`, `contact.html`, `404.html`, `pages/policy.html`, `pages/account/*`, `styles/pages/{about,account,policy,not-found}.css`, `styles/tokens.css`, `scripts/pages/{account,contact}.js`, `components/back-to-top/`, `services/*`, `utils/*`, `data/db.json`, `vercel.json` | Toàn bộ 16 trang HTML (tích hợp dữ liệu, sửa lỗi, triển khai Vercel & tái cấu trúc) |
| **Trương Tấn Phát** (`24521322`) | Danh mục món ăn & Kết quả tìm kiếm | `pages/category.html`, `pages/search.html`, `styles/pages/{category,search,listing}.css`, `scripts/pages/{category,search}.js`, `components/filter/`, `components/pager/` | `utils/listing.js`, `utils/fit-names.js`, `GET /api/recipes` & `GET /api/categories` trong `services/store.js` |
| **Lê Hải Thạch** (`24521590`) | Trang chủ, Chi tiết công thức, Đăng tải công thức, So sánh giá nguyên liệu | `index.html`, `pages/{recipe,upload,ingredients}.html`, `styles/pages/{home,recipe,upload,ingredients}.css`, `scripts/pages/{home,recipe,upload,ingredients}.js`, `components/ingredient-picker/`, `components/fridge-filter/`, `data/nutrition.json` | `utils/listing.js`, `POST/GET/PATCH/DELETE /api/recipes`, `POST /api/uploads`, `GET /api/ingredients/compare`, `GET /api/leaderboard` trong `services/store.js` |
| **Nguyễn Quốc Thịnh** (`24521695`) | Header, Footer, Đăng nhập, Đăng ký, Đăng nhập Google & kiểm thử xác thực | `components/header/`, `components/footer/`, `components/auth/`, `api/auth/google.js`, `scripts/dev.cjs`, `tests/google-auth.test.cjs`, `package.json`, `.env.example` | `utils/routes.js`, `routes/auth`, `lib/hash`, `lib/session` trong `services/store.js` |

### Tra cứu nhanh theo thư mục gốc

| Thư mục | Người phụ trách chính |
| --- | --- |
| `components/header/`, `components/footer/`, `components/auth/` | Nguyễn Quốc Thịnh |
| `components/ingredient-picker/`, `components/fridge-filter/` | Lê Hải Thạch *(phối hợp Đặng Lê Thanh Minh)* |
| `components/filter/`, `components/pager/` | Trương Tấn Phát *(phối hợp Võ Thị Thanh Thư)* |
| `components/back-to-top/` | Đặng Lê Thanh Minh |
| `services/`, `utils/`, `styles/tokens.css`, `pages/account/` | Đặng Lê Thanh Minh |
| `api/`, `tests/`, `scripts/dev.cjs` | Nguyễn Quốc Thịnh *(phối hợp Đặng Lê Thanh Minh)* |
| `pages/`, `styles/pages/`, `scripts/pages/` | Chia theo từng trang như bảng **Phân chia theo thành viên** ở trên |

## Quy ước viết mã, chú thích và làm việc nhóm

- **CSS:** BEM kebab-case (`block__element--modifier`, trạng thái `is-*`); mỗi tệp có chú thích mục đích đầu tệp, dải phân vùng `/* ===== ... ===== */` và chú thích 1 dòng giải thích ý đồ bố cục.
- **JavaScript:** `camelCase`, hằng `UPPER_SNAKE`, chỉ dùng `const`/`let`; đầu mỗi tệp có khối JSDoc `/** ... */`, các hàm chính có JSDoc `@param`/`@returns`, chú thích nội dòng `//` giải thích lý do nghiệp vụ/bảo mật.
- **HTML:** Chú thích ngữ nghĩa `<!-- ... -->` phân rõ thứ tự nạp tài nguyên trong `<head>` và các khối chức năng chính trong `<body>`.
- **Tệp và thư mục:** Chữ thường nối bằng `-`; component dùng chung đặt cùng `.css` và `.js` trong `components/<tên>/`.
- **Git:** Commit dạng `loại: nội dung`; nhánh theo thành viên gộp vào `main` bằng Pull Request.
