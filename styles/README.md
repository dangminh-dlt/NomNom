# Thư mục `styles/` — Design tokens và CSS theo trang

Thư mục `styles/` quản lý các biến thiết kế dùng chung (design tokens) và bảng kiểu riêng của từng trang. Kiểu của các thành phần tái sử dụng (header, footer, auth, filter, pager, ingredient-picker) được đặt chung với mã JavaScript trong `components/<tên>/`.

## Bản đồ thư mục

```text
styles/
├── tokens.css           # Biến CSS dùng chung (:root): bảng màu, phông chữ, bo góc, bóng đổ, z-index
└── pages/
    ├── home.css         # Trang chủ (index.html)
    ├── about.css        # Trang Về chúng tôi (about.html) và Liên hệ (contact.html)
    ├── category.css     # Trang Danh mục món ăn (pages/category.html)
    ├── listing.css      # Kiểu chung cho lưới thẻ món, thanh kết quả, skeleton (category + search)
    ├── search.css       # Trang Kết quả tìm kiếm (pages/search.html)
    ├── recipe.css       # Trang Chi tiết công thức (pages/recipe.html) gồm cả @media print
    ├── upload.css       # Trang Đăng tải công thức (pages/upload.html)
    ├── ingredients.css  # Trang So sánh giá nguyên liệu (pages/ingredients.html)
    ├── fridge.css       # Trang Chọn nguyên liệu tủ lạnh & Kết quả tủ lạnh
    ├── account.css      # 5 trang trong Góc của tôi (pages/account/*)
    ├── policy.css       # Trang Chính sách & Điều khoản (pages/policy.html)
    └── not-found.css    # Trang báo lỗi 404 (404.html)
```

## Thứ tự nạp CSS chuẩn trên mỗi trang

1. `/styles/tokens.css` — nạp đầu tiên để các tệp sau sử dụng cùng hệ biến thiết kế.
2. `/styles/pages/<trang>.css` (và `/styles/pages/listing.css` nếu là trang danh sách).
3. `/components/<tên>/<tên>.css` — các component dùng trên trang (`header`, `footer`, `auth/login`, `auth/signup`, `filter`, `pager`, ...).

## Quy ước đặt tên

- Áp dụng **BEM kebab-case** (`block__element--modifier`, trạng thái `is-*`).
- Chia phân vùng trong từng tệp CSS bằng tiêu đề `/* ===== Tên phân vùng ===== */` và chú thích 1 dòng giải thích ý đồ bố cục trước các khối rule chính.
