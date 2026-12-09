# Phân công phụ trách mã nguồn & Trọng tâm vấn đáp cá nhân — NomNom

Tài liệu này xác định rõ **thành viên chịu trách nhiệm chính cho từng thư mục và tệp mã nguồn** của đồ án NomNom (Nhóm 11 — IE104), đối chiếu theo bảng phân công trong [`README.md`](README.md) và lịch sử đóng góp thực tế trên GitHub, đồng thời hệ thống hóa **4 nhóm trọng tâm vấn đáp cá nhân**:

1. Giải thích đoạn mã nguồn trong chức năng đã thực hiện.
2. Giải thích nguyên lý hoạt động của chức năng.
3. Giải thích lý do lựa chọn phương pháp hoặc kỹ thuật triển khai.
4. Thực hành chỉnh sửa hoặc tái hiện nhanh chức năng theo yêu cầu.

---

## 1. Bảng tổng hợp nhanh: Ai làm những thư mục / tệp nào?

| STT | Thành viên | MSSV | Phân hệ phụ trách | Thư mục & tệp chính chịu trách nhiệm |
| --- | --- | --- | --- | --- |
| 1 | **Võ Thị Thanh Thư** | `23521547` | Công thức theo nguyên liệu tủ lạnh & trang kết quả | `pages/fridge.html`, `pages/fridge-results.html`, `styles/pages/fridge.css`, `scripts/pages/fridge.js` |
| 2 | **Đặng Lê Thanh Minh** | `24521051` | Về chúng tôi, Liên hệ, Chính sách, 404, Góc của tôi, kiến trúc & kho dữ liệu chung | `about.html`, `contact.html`, `404.html`, `pages/policy.html`, `pages/account/*`, `styles/pages/{about,account,policy,not-found}.css`, `styles/tokens.css`, `scripts/pages/{account,contact}.js`, `services/*`, `utils/*`, `components/back-to-top/`, `data/db.json`, `vercel.json` |
| 3 | **Trương Tấn Phát** | `24521322` | Danh mục món ăn & Kết quả tìm kiếm | `pages/category.html`, `pages/search.html`, `styles/pages/{category,search,listing}.css`, `scripts/pages/{category,search}.js`, `components/filter/`, `components/pager/` |
| 4 | **Lê Hải Thạch** | `24521590` | Trang chủ, Chi tiết công thức, Đăng tải công thức, So sánh giá nguyên liệu | `index.html`, `pages/{recipe,upload,ingredients}.html`, `styles/pages/{home,recipe,upload,ingredients}.css`, `scripts/pages/{home,recipe,upload,ingredients}.js`, `components/ingredient-picker/`, `components/fridge-filter/`, `data/nutrition.json` |
| 5 | **Nguyễn Quốc Thịnh** | `24521695` | Header, Footer, Đăng nhập, Đăng ký, Đăng nhập Google, máy chủ local & kiểm thử | `components/header/`, `components/footer/`, `components/auth/`, `api/auth/google.js`, `scripts/dev.cjs`, `tests/google-auth.test.cjs`, `package.json`, `.env.example` |

---

## 2. Chi tiết phụ trách & Chuẩn bị vấn đáp từng thành viên

### 2.1. Võ Thị Thanh Thư (`23521547`) — Nấu theo nguyên liệu tủ lạnh

- **Tệp phụ trách chính:**
  - HTML: [`pages/fridge.html`](pages/fridge.html), [`pages/fridge-results.html`](pages/fridge-results.html)
  - CSS: [`styles/pages/fridge.css`](styles/pages/fridge.css)
  - JS: [`scripts/pages/fridge.js`](scripts/pages/fridge.js)
- **Tệp phối hợp cần nắm:**
  - [`components/filter/filter.js`](components/filter/filter.js) & [`filter.css`](components/filter/filter.css) (đóng/mở nhóm accordion)
  - [`components/fridge-filter/fridge-filter.js`](components/fridge-filter/fridge-filter.js) (overlay Tủ lạnh trên trang chủ tạo cùng định dạng query URL)
  - [`components/pager/pager.css`](components/pager/pager.css) & [`utils/listing.js`](utils/listing.js) (`NomNom.pagerHtml`, `NomNom.fallbackImg`)
  - Route `GET /api/fridge` và hàm `canonId()` trong [`services/store.js`](services/store.js)
- **Trọng tâm ôn vấn đáp cá nhân:**
  1. **Đoạn mã cần giải thích được:** `selectedTokens()`, `addOther()` + tự động gợi ý bàn phím (`ArrowDown`/`ArrowUp`/`Enter`/`Escape`), `loadResults()`, `renderPage()` và khối khôi phục checkbox + thẻ *Khác* từ `URLSearchParams` ở cuối `scripts/pages/fridge.js`.
  2. **Nguyên lý hoạt động:** Trang `fridge.html` gom các ô tick và thẻ tự nhập thành token dạng `nhom:id` (riêng 3 nhóm nhãn `che-do-an`, `vung-mien`, `ngan-sach` tách tham số riêng) rồi chuyển sang `fridge-results.html?ingredients=...`. Trang kết quả đọc URL, khôi phục trạng thái sidebar, gọi `NomNom.data.get("/fridge", { ..., limit: 100 })`, nhận danh sách đã chấm điểm khớp (`score`, `matched`, `missing`, `status: "du" | "thieu"`), rồi phân trang ngay phía trình duyệt (`PAGE_SIZE = 9`) kết hợp `history.pushState` / `popstate`.
  3. **Lý do chọn kỹ thuật:**
     - Lưu trạng thái lọc trên URL để chia sẻ được link và bấm Back/Forward trình duyệt không mất kết quả.
     - Chuẩn hóa không dấu (`plain()`) + ánh xạ đồng nghĩa (`canonId`) giúp người dùng gõ `"thit heo"`, `"trứng"` hay `"thit-heo"` đều khớp đúng nguyên liệu.
     - Tạo thẻ món bằng `document.createElement` + `textContent` (`foodCard()`) thay vì ghép chuỗi HTML để an toàn trước XSS.
  4. **Yêu cầu thực hành có thể gặp:**
     - Đổi số món mỗi trang từ 9 sang 6 hoặc 12 (`PAGE_SIZE` trong `scripts/pages/fridge.js`).
     - Thêm một nguyên liệu chọn sẵn mới vào một nhóm trong `pages/fridge.html` và `pages/fridge-results.html`.
     - Sửa điều kiện hiển thị nhãn *Đủ / Chưa đủ nguyên liệu* hoặc đổi màu badge `.food-tag--enough` / `.food-tag--lacking` trong `styles/pages/fridge.css`.

---

### 2.2. Đặng Lê Thanh Minh (`24521051`) — Về chúng tôi, Góc của tôi & Kiến trúc hệ thống

- **Tệp phụ trách chính:**
  - HTML: [`about.html`](about.html), [`contact.html`](contact.html), [`404.html`](404.html), [`pages/policy.html`](pages/policy.html), và toàn bộ [`pages/account/`](pages/README.md) (`index.html`, `overview.html`, `saved.html`, `uploaded.html`, `reviewed.html`, `history.html`)
  - CSS: [`styles/pages/about.css`](styles/pages/about.css), [`styles/pages/account.css`](styles/pages/account.css), [`styles/pages/policy.css`](styles/pages/policy.css), [`styles/pages/not-found.css`](styles/pages/not-found.css), [`styles/tokens.css`](styles/tokens.css)
  - JS trang: [`scripts/pages/account.js`](scripts/pages/account.js), [`scripts/pages/contact.js`](scripts/pages/contact.js)
  - Tầng dịch vụ, tiện ích & hạ tầng: [`services/store.js`](services/store.js), [`services/data.js`](services/data.js), [`utils/routes.js`](utils/routes.js), [`utils/listing.js`](utils/listing.js), [`utils/fit-names.js`](utils/fit-names.js), [`components/back-to-top/back-to-top.js`](components/back-to-top/back-to-top.js), [`data/db.json`](data/db.json), [`vercel.json`](vercel.json), [`robots.txt`](robots.txt), [`sitemap.xml`](sitemap.xml)
- **Trọng tâm ôn vấn đáp cá nhân:**
  1. **Đoạn mã cần giải thích được:**
     - Trong `scripts/pages/account.js`: `start()` (chặn khách chưa đăng nhập và chuyển hướng `/?login=1&next=...`), `initList()`, `initOverview()`, `pickImage()` (cắt/thu nhỏ avatar 256×256 và ảnh bìa qua Canvas), `openEditor()`, `initAccountBox()` (phân nhánh tài khoản Google vs mật khẩu).
     - Trong `services/store.js` & `services/data.js`: trình nạp module CommonJS nội bộ (`def`/`load`), `loadState()` + `persist()` (hợp nhất `db.json` với `localStorage` và bắt lỗi đầy bộ nhớ HTTP `507`), `hashPassword`/`verifyPassword` (PBKDF2-SHA256 100.000 vòng), `NomNom.esc()` chống XSS.
  2. **Nguyên lý hoạt động:** Mọi thao tác CRUD của toàn website đi qua `NomNom.data` → `NomNomStore.run()` → `Router.match()` → handler cập nhật bộ nhớ và ghi `localStorage` (`nomnom:state:v2`, `nomnom:sid`). Riêng 5 trang `pages/account/*.html` dùng chung một bộ điều khiển `account.js`, xác định trang hiện tại bằng `location.pathname` để nạp đúng dữ liệu từ `/me/*`.
  3. **Lý do chọn kỹ thuật:**
     - Kiến trúc *tĩnh + kho cục bộ trong trình duyệt* giúp website triển khai miễn phí, ổn định 100% trên Vercel mà không cần thuê server DB riêng, nhưng vẫn giữ hợp đồng API chuẩn REST trong `services/data.js` để dễ nâng cấp sang backend thật.
     - Tách thư mục theo mô hình phân lớp + component đồng vị trí (`components/`, `services/`, `utils/`, `styles/`, `scripts/pages/`) giúp tránh lẫn lộn và tra cứu nhanh theo chức năng.
     - Thu nhỏ ảnh đại diện/ảnh bìa bằng Canvas xuống JPEG 0.82 để tiết kiệm dung lượng `localStorage`.
  4. **Yêu cầu thực hành có thể gặp:**
     - Thêm một trường chỉnh sửa mới (hoặc quy tắc kiểm tra mới) trong hộp thoại sửa công thức ở `scripts/pages/account.js` (`initList` → `act === "edit"`) và `PATCH /api/recipes/:id` trong `services/store.js`.
     - Thêm một mục FAQ mới trong `about.html` hoặc sửa quy tắc kiểm tra biểu mẫu ở `scripts/pages/contact.js`.
     - Bổ sung một biến màu trong `styles/tokens.css` hoặc thêm đường dẫn mới vào `utils/routes.js`.

---

### 2.3. Trương Tấn Phát (`24521322`) — Danh mục món ăn & Kết quả tìm kiếm

- **Tệp phụ trách chính:**
  - HTML: [`pages/category.html`](pages/category.html), [`pages/search.html`](pages/search.html)
  - CSS: [`styles/pages/category.css`](styles/pages/category.css), [`styles/pages/search.css`](styles/pages/search.css), [`styles/pages/listing.css`](styles/pages/listing.css)
  - JS: [`scripts/pages/category.js`](scripts/pages/category.js), [`scripts/pages/search.js`](scripts/pages/search.js)
  - Component phối hợp chính: [`components/filter/filter.js`](components/filter/filter.js), [`components/filter/filter.css`](components/filter/filter.css), [`components/pager/pager.css`](components/pager/pager.css)
- **Tệp phối hợp cần nắm:**
  - [`utils/listing.js`](utils/listing.js) (`NomNom.cardHtml`, `NomNom.skeletonHtml`, `NomNom.pagerHtml`, `NomNom.statusTagHtml`) và [`utils/fit-names.js`](utils/fit-names.js)
  - Route `GET /api/recipes` và `GET /api/categories` trong [`services/store.js`](services/store.js)
- **Trọng tâm ôn vấn đáp cá nhân:**
  1. **Đoạn mã cần giải thích được:**
     - Trong `scripts/pages/category.js`: `readState()`, `urlFor()`, `navigateTo()`, `syncChecks()`, `markEnough()` (tính nhãn *Đủ / Chưa đủ nguyên liệu* theo 4 nhóm nguyên liệu), `showPicker()` vs `render()`, bộ đếm chống đua request `reqId`.
     - Trong `scripts/pages/search.js`: `readState()`, `urlFor()`, `render()`, sự kiện lọc `sort`/`maxTime`/`maxPrice` và phân trang không tải lại trang (`history.pushState` + `popstate`).
  2. **Nguyên lý hoạt động:**
     - Trang Danh mục không có query (`!location.search`) thì hiện màn hình chọn danh mục (`showPicker()`); khi có tham số thì hiện bố cục 2 cột (thanh lọc 7 nhóm bên trái + lưới món bên phải). Trong cùng 1 nhóm lọc dùng phép **OR** (khớp 1 nhãn), giữa các nhóm khác nhau dùng phép **AND** (khớp tất cả nhóm đã chọn).
     - Trang Tìm kiếm gửi `{ q, sort, maxTime, maxPrice, page, limit: 12 }` lên `GET /recipes`; `store.js` phân biệt từ khóa có dấu và không dấu rồi xếp hạng theo độ liên quan (tên món ưu tiên trước mô tả/nguyên liệu).
  3. **Lý do chọn kỹ thuật:**
     - Dùng biến `reqId` để bỏ qua phản hồi của request cũ nếu người dùng bấm lọc/chuyển trang liên tiếp (tránh race condition).
     - Hiển thị khung xương (`skeletonHtml`) trong khi nạp để tránh giật bố cục (CLS).
     - Gộp toàn bộ trạng thái lọc/tìm kiếm/sắp xếp/trang vào URL giúp reload trang hoặc gửi link vẫn giữ nguyên kết quả.
  4. **Yêu cầu thực hành có thể gặp:**
     - Thêm một tùy chọn sắp xếp hoặc mức giá/thời gian mới ở `pages/search.html` và kiểm tra xử lý tương ứng trong `scripts/pages/search.js`.
     - Đổi số món mỗi trang (`LIMIT = 12`) hoặc sửa logic hiển thị nhãn *Đủ nguyên liệu* trong `markEnough()` (`scripts/pages/category.js`).
     - Thay đổi số cột lưới thẻ món trên desktop/tablet/mobile trong `styles/pages/listing.css` / `category.css`.

---

### 2.4. Lê Hải Thạch (`24521590`) — Trang chủ, Chi tiết công thức, Đăng tải & So sánh giá

- **Tệp phụ trách chính:**
  - HTML: [`index.html`](index.html), [`pages/recipe.html`](pages/recipe.html), [`pages/upload.html`](pages/upload.html), [`pages/ingredients.html`](pages/ingredients.html)
  - CSS: [`styles/pages/home.css`](styles/pages/home.css), [`styles/pages/recipe.css`](styles/pages/recipe.css), [`styles/pages/upload.css`](styles/pages/upload.css), [`styles/pages/ingredients.css`](styles/pages/ingredients.css)
  - JS trang: [`scripts/pages/home.js`](scripts/pages/home.js), [`scripts/pages/recipe.js`](scripts/pages/recipe.js), [`scripts/pages/upload.js`](scripts/pages/upload.js), [`scripts/pages/ingredients.js`](scripts/pages/ingredients.js)
  - Component & dữ liệu chuyên biệt: [`components/ingredient-picker/`](components/ingredient-picker/ingredient-picker.js) (`ingredient-picker.js`, `ingredient-picker.css`), [`components/fridge-filter/`](components/fridge-filter/fridge-filter.js) (`fridge-filter.js`, `fridge-filter.css`), [`data/nutrition.json`](data/nutrition.json)
- **Trọng tâm ôn vấn đáp cá nhân:**
  1. **Đoạn mã cần giải thích được:**
     - `home.js`: điều khiển banner trượt dọc (`updateSlidePosition`), nạp công thức phổ biến/mới nhất/bảng vinh danh/danh mục và đổi nút CTA theo `nomnom:auth-change`.
     - `recipe.js`: `normalizeRecipe()`, `initServingsScaler()` (tính lại định lượng & tổng chi phí từ `data-qty`/`data-min`), `initScrollSpy()` (`requestAnimationFrame` + `passive: true`), `initSave()` (optimistic UI có hoàn tác khi lỗi), `initReviews()`, `verifyStatusOf()` & `renderForkInfo()`.
     - `upload.js` + `ingredient-picker.js`: ES module `createIngredientPicker()`, đồng bộ mảng `steps` cho cả *Hướng dẫn ngắn gọn* và *Hướng dẫn cụ thể*, nén ảnh Canvas (`fileToDataUrl`), tự tính dinh dưỡng (`gramsOf` + `calcNutrition`), lưu nháp tách theo `user.id`, kiểm tra ràng buộc `fork` (`validate()`).
     - `ingredients.js`: `renderChips()` (tìm kiếm không dấu + thu gọn `CHIP_LIMIT = 14`), `compare()`, `storeCard()` (sắp xếp giá tăng dần tại 6 cửa hàng, kiểm tra `safeUrl`).
  2. **Nguyên lý hoạt động:**
     - **Trang chi tiết:** Đọc `?id=...` → tải công thức + danh mục nguyên liệu → đổ dữ liệu qua `data-bind` → gắn các mô-đun tương tác độc lập (khẩu phần, mục lục, lưu, in/chia sẻ, đánh giá, cải tiến).
     - **Trang đăng tải:** Chặn khách chưa đăng nhập ngay trong `init()` (chuyển sang `/?login=1&next=...`), khôi phục bản nháp riêng của tài khoản, khi bấm Đăng sẽ kiểm tra hợp lệ → nén & tải từng ảnh qua `POST /uploads` kèm thanh tiến độ → gửi `POST /recipes` → chuyển thẳng sang trang công thức vừa tạo.
  3. **Lý do chọn kỹ thuật:**
     - Tính lại khẩu phần từ thuộc tính gốc `data-qty` / `data-min` để tránh sai số cộng dồn khi người dùng tăng/giảm nhiều lần.
     - Tách `ingredient-picker` thành ES module độc lập có API `{ getItems, setItems, clear, destroy }` giúp tái sử dụng sạch sẽ mà không làm bẩn phạm vi toàn cục.
     - Dùng `requestAnimationFrame` + `{ passive: true }` cho Scrollspy giúp cuộn trang mượt, và có `@media print` trong `styles/pages/recipe.css` để in công thức gọn gàng.
  4. **Yêu cầu thực hành có thể gặp:**
     - Đổi giới hạn số ảnh tải lên (`MAX_GALLERY = 5`) hoặc thêm một công thức mẫu vào mảng `TEMPLATES` trong `scripts/pages/upload.js`.
     - Sửa công thức tính quy đổi khẩu phần hoặc ngưỡng nâng nhãn `CỘNG ĐỒNG ĐÃ THỬ` (`reviewCount >= 3 && ratingScore >= 4`) trong `scripts/pages/recipe.js`.
     - Đổi số chip nguyên liệu hiển thị mặc định (`CHIP_LIMIT = 14`) trong `scripts/pages/ingredients.js` hoặc thêm rule điều chỉnh vùng miền trong `REGION_RULES` (`scripts/pages/upload.js`).

---

### 2.5. Nguyễn Quốc Thịnh (`24521695`) — Header, Footer, Xác thực & Đăng nhập Google

- **Tệp phụ trách chính:**
  - Header & Footer: [`components/header/header.js`](components/header/header.js), [`components/header/header.css`](components/header/header.css), [`components/footer/footer.css`](components/footer/footer.css)
  - Popup Xác thực & Google Login: [`components/auth/auth.js`](components/auth/auth.js), [`components/auth/google-auth.js`](components/auth/google-auth.js), [`components/auth/login.js`](components/auth/login.js), [`components/auth/signup.js`](components/auth/signup.js), [`components/auth/login.css`](components/auth/login.css), [`components/auth/signup.css`](components/auth/signup.css)
  - Máy chủ xác minh, dev server & kiểm thử: [`api/auth/google.js`](api/auth/google.js), [`scripts/dev.cjs`](scripts/dev.cjs), [`tests/google-auth.test.cjs`](tests/google-auth.test.cjs), [`package.json`](package.json), [`.env.example`](.env.example)
- **Tệp phối hợp cần nắm:**
  - `routes/auth` (gồm `POST /api/auth/google`), `lib/hash`, `lib/session` trong [`services/store.js`](services/store.js)
  - [`utils/routes.js`](utils/routes.js) (nguồn đường dẫn mặc định của `header.js`)
- **Trọng tâm ôn vấn đáp cá nhân:**
  1. **Đoạn mã cần giải thích được:**
     - `header.js`: `setMobileMenu()` (quản lý `inert`, `aria-expanded`, trả focus), chặn click *Đăng tải công thức* khi chưa đăng nhập (`requireLogin()`), cơ chế sự kiện tùy chỉnh `nomnom:auth-request` / `nomnom:navigation-request` / `nomnom:auth-change`.
     - `auth.js`: `openPopup()` (`showModal()`, khóa cuộn nền kèm bù độ rộng thanh cuộn `scrollbarWidth`, bẫy phím `Tab`, đóng khi bấm backdrop), `requireLogin()` (trả về Promise đợi đăng nhập xong mới chạy tiếp hành động), `confirmLogout()`, và tự nạp động `google-auth.js`.
     - `google-auth.js` + `api/auth/google.js`: luồng 2 bước (`GET /api/auth/google` lấy `clientId` + `nonce` kèm cookie `HttpOnly; SameSite=Strict` → Google Identity Services trả `credential` → `POST /api/auth/google` xác minh bằng `OAuth2Client.verifyIdToken()`, kiểm tra `Origin`/`Host`, so sánh `nonce` bằng `timingSafeEqual` và hủy cookie sau 1 lượt).
     - `tests/google-auth.test.cjs`: giải thích 10 ca kiểm thử bảo mật (giả mạo chữ ký bằng cặp khóa RSA cục bộ, sai `aud`, hết hạn, sai `nonce`, trùng email mật khẩu).
  2. **Nguyên lý hoạt động:** Header không trực tiếp chứa logic đăng nhập mà phát `CustomEvent("nomnom:auth-request")`; `auth.js` tiếp nhận, mở `<dialog>`, xác thực qua `NomNomStore` (hoặc qua `api/auth/google.js` nếu dùng Google), sau đó phát `nomnom:auth-change` để Header tự chuyển trạng thái Khách ↔ Thành viên và các trang khác cập nhật đồng bộ.
  3. **Lý do chọn kỹ thuật:**
     - Dùng thẻ HTML5 `<dialog>` kết hợp `showModal()` để có sẵn lớp phủ `::backdrop`, quản lý top-layer và phím `Escape` chuẩn truy cập (accessibility).
     - Dùng `nonce` trong cookie `HttpOnly; SameSite=Strict` + kiểm tra `Origin === Host` ở `api/auth/google.js` để chống CSRF và tấn công phát lại (replay attack); không cần Client Secret và không lưu Google ID Token vào `localStorage`.
     - Dùng `scripts/dev.cjs` gọi trực tiếp `api/auth/google.js` giúp môi trường chạy local hành xử giống hệt môi trường Serverless trên Vercel, đồng thời chặn truy cập trái phép vào `.git`, `api/`, `tests/`, `scripts/dev.cjs`.
  4. **Yêu cầu thực hành có thể gặp:**
     - Thêm một mục menu mới trên Header và ánh xạ đường dẫn trong `utils/routes.js` + `components/header/header.js`.
     - Thay đổi điều kiện kiểm tra độ dài mật khẩu / định dạng tên đăng nhập trong `components/auth/signup.js`.
     - Sửa nội dung hoặc hành vi hộp thoại xác nhận đăng xuất trong `confirmLogout()` (`components/auth/auth.js`).
     - Chạy `npm test` và giải thích vì sao một ca kiểm thử thất bại nếu thay đổi mã kiểm tra trong `api/auth/google.js`.

---

## 3. Bảng tra cứu ngược theo thư mục (Mở thư mục nào → hỏi ai?)

| Thư mục / Tệp | Người chịu trách nhiệm chính | Người phối hợp |
| --- | --- | --- |
| `index.html`, `pages/{recipe,upload,ingredients}.html` | Lê Hải Thạch | Đặng Lê Thanh Minh, Nguyễn Quốc Thịnh *(header/footer/auth)* |
| `about.html`, `contact.html`, `404.html`, `pages/policy.html`, `pages/account/*` | Đặng Lê Thanh Minh | Nguyễn Quốc Thịnh *(header/footer/auth)* |
| `pages/category.html`, `pages/search.html` | Trương Tấn Phát | Đặng Lê Thanh Minh *(tích hợp dữ liệu)* |
| `pages/fridge.html`, `pages/fridge-results.html` | Võ Thị Thanh Thư | Đặng Lê Thanh Minh *(tích hợp `GET /fridge`)* |
| `components/header/`, `components/footer/`, `components/auth/` | Nguyễn Quốc Thịnh | Đặng Lê Thanh Minh *(tích hợp vào 16 trang)* |
| `components/ingredient-picker/`, `components/fridge-filter/` | Lê Hải Thạch | Đặng Lê Thanh Minh *(overlay tủ lạnh)* |
| `components/filter/`, `components/pager/` | Trương Tấn Phát | Võ Thị Thanh Thư *(dùng chung ở Tủ lạnh)* |
| `components/back-to-top/` | Đặng Lê Thanh Minh | — |
| `services/` (`store.js`, `data.js`) & `utils/` (`routes.js`, `listing.js`, `fit-names.js`) | Đặng Lê Thanh Minh | Toàn nhóm *(mỗi thành viên nắm phần API của trang mình)* |
| `styles/tokens.css` & `styles/pages/{about,account,policy,not-found}.css` | Đặng Lê Thanh Minh | — |
| `styles/pages/{home,recipe,upload,ingredients}.css` | Lê Hải Thạch | — |
| `styles/pages/{category,search,listing}.css` | Trương Tấn Phát | — |
| `styles/pages/fridge.css` | Võ Thị Thanh Thư | — |
| `scripts/pages/{home,recipe,upload,ingredients}.js` | Lê Hải Thạch | — |
| `scripts/pages/{category,search}.js` | Trương Tấn Phát | — |
| `scripts/pages/fridge.js` | Võ Thị Thanh Thư | — |
| `scripts/pages/{account,contact}.js` | Đặng Lê Thanh Minh | — |
| `api/auth/google.js`, `scripts/dev.cjs`, `tests/google-auth.test.cjs` | Nguyễn Quốc Thịnh | Đặng Lê Thanh Minh *(cấu hình Vercel)* |
| `data/db.json` | Đặng Lê Thanh Minh | Võ Thị Thanh Thư, Lê Hải Thạch *(dữ liệu công thức ban đầu)* |
| `data/nutrition.json` | Lê Hải Thạch | — |
