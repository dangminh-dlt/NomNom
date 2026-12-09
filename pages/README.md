# Thư mục `pages/` — Các trang HTML chức năng

Thư mục `pages/` chứa các tệp HTML đầu vào của các trang con (giữ nguyên đường dẫn `/pages/*.html` và `/pages/account/*.html` để không làm gãy liên kết cũ và sitemap). Ba trang cốt lõi ở thư mục gốc là `index.html`, `about.html`, `contact.html` (cùng trang lỗi `404.html`).

## Bản đồ trang & Tài nguyên chính

| Trang HTML | Kiểu dáng riêng (`styles/pages/`) | Bộ điều khiển (`scripts/pages/`) | Component bổ sung |
| --- | --- | --- | --- |
| `category.html` | `category.css`, `listing.css` | `category.js` | `filter`, `pager`, `utils/listing`, `utils/fit-names` |
| `search.html` | `search.css`, `listing.css` | `search.js` | `utils/listing`, `utils/fit-names` |
| `recipe.html` | `recipe.css` | `recipe.js` | `utils/fit-names` |
| `upload.html` | `upload.css` | `upload.js` *(ES module)* | `ingredient-picker` |
| `ingredients.html` | `ingredients.css` | `ingredients.js` | `utils/listing` |
| `fridge.html` | `fridge.css` | `fridge.js` | `filter`, `utils/listing`, `utils/fit-names` |
| `fridge-results.html` | `fridge.css` | `fridge.js` | `filter`, `pager`, `utils/listing`, `utils/fit-names` |
| `policy.html` | `policy.css` | *(tĩnh)* | `header`, `footer`, `auth`, `back-to-top` |
| `account/overview.html` | `account.css` | `account.js` | `header`, `footer`, `auth`, `back-to-top` |
| `account/saved.html` | `account.css` | `account.js` | `header`, `footer`, `auth`, `back-to-top` |
| `account/uploaded.html` | `account.css` | `account.js` | `header`, `footer`, `auth`, `back-to-top` |
| `account/reviewed.html` | `account.css` | `account.js` | `header`, `footer`, `auth`, `back-to-top` |
| `account/history.html` | `account.css` | `account.js` | `header`, `footer`, `auth`, `back-to-top` |
| `account/index.html` | *(chuyển hướng)* | *(chuyển hướng)* | Chuyển sang `overview.html#thong-tin-tai-khoan` |

> Mọi trang chính (trừ `404.html` và `account/index.html`) đều nạp đồng bộ bộ lõi: `/styles/tokens.css`, `components/header`, `components/footer`, `components/auth`, `components/back-to-top`, `/utils/routes.js`, `/services/store.js` và `/services/data.js`.
