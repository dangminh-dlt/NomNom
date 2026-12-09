# Thư mục `components/` — Các thành phần giao diện tái sử dụng

Thư mục này gom toàn bộ các thành phần giao diện (UI component) dùng chung trên nhiều trang của NomNom theo nguyên tắc **co-location** học từ kiến trúc Etsubi: mỗi component nằm trong một thư mục riêng chứa trọn bộ mã CSS và JavaScript đi kèm.

## Bản đồ thư mục

```text
components/
├── auth/               # Popup đăng nhập, đăng ký, xác nhận đăng xuất và Google Identity Services
│   ├── auth.js         # Điều phối mở/đóng dialog, trạng thái phiên và sự kiện nomnom:auth-change
│   ├── google-auth.js  # Nút Google chính thức, tải SDK động và gửi ID token qua /api/auth/google
│   ├── login.js        # Kiểm tra và gửi biểu mẫu đăng nhập bằng email hoặc tên đăng nhập
│   ├── signup.js       # Kiểm tra và gửi biểu mẫu đăng ký tài khoản mới
│   ├── login.css       # Kiểu khung popup đăng nhập, nút Google và hộp thoại xác nhận đăng xuất
│   └── signup.css      # Kiểu khung popup đăng ký
├── header/             # Thanh đầu trang cố định, menu responsive, ô tìm kiếm và gắn liên kết footer
│   ├── header.js
│   └── header.css
├── footer/             # Kiểu chân trang 4 cột, liên kết mạng xã hội và chính sách
│   └── footer.css
├── filter/             # Hành vi và giao diện bộ lọc dạng accordion (Danh mục & Tủ lạnh)
│   ├── filter.js
│   └── filter.css
├── fridge-filter/      # Hộp thoại overlay "TỦ LẠNH" mở nhanh từ trang chủ
│   ├── fridge-filter.js
│   └── fridge-filter.css
├── pager/              # Kiểu thanh phân trang dùng chung cho danh sách công thức
│   └── pager.css
├── back-to-top/        # Nút tròn cuộn về đầu trang khi cuộn quá 400px
│   └── back-to-top.js
└── ingredient-picker/  # Bộ chọn nguyên liệu có gợi ý tìm kiếm và nhập định lượng (ES module)
    ├── ingredient-picker.js
    └── ingredient-picker.css
```

## Quy ước giao tiếp giữa các component

- **Sự kiện tùy chỉnh (`CustomEvent`)**: `header.js` phát `nomnom:auth-request` và `nomnom:navigation-request`; `auth.js` lắng nghe để mở popup hoặc xác nhận đăng xuất rồi phát `nomnom:auth-change` khi trạng thái đăng nhập thay đổi.
- **Tách CSS và hành vi**: mỗi component ưu tiên gắn JavaScript qua thuộc tính `data-*` (như `[data-nomnom-header]`, `[data-nomnom-login]`, `[data-auth-action]`) để dễ bảo trì giao diện mà không làm gãy hành vi.
- **Nạp động phần phụ trợ**: `components/auth/auth.js` tự nạp `/components/auth/google-auth.js` khi trang có popup tài khoản, giúp các trang HTML không phải lặp thẻ `<script>` Google.
