/**
 * Bộ điều khiển trang So sánh giá nguyên liệu (`/pages/ingredients.html`).
 *
 * Phụ thuộc:
 * - `/services/store.js` & `/services/data.js` (`NomNom.data`, `NomNom.money`)
 * - `/utils/listing.js` (nếu nạp thêm `NomNom.errorText` cho thông báo lỗi)
 *
 * Luồng chính:
 * 1. Tải danh mục nguyên liệu từ `/ingredients` và đọc sẵn lựa chọn từ `?names=...` (mặc định `thit-heo`).
 * 2. Hiển thị bộ chip chọn nguyên liệu có lọc không dấu và nút thu gọn/mở rộng (mỗi lần chỉ chọn 1 nguyên liệu).
 * 3. Khi bấm "SO SÁNH GIÁ", đồng bộ URL qua `replaceState`, gọi `/ingredients/compare` và kết xuất các thẻ
 *    cửa hàng sắp xếp từ rẻ đến đắt kèm giá cũ, % giảm và nút mua ngoài an toàn.
 */
(function () {
  "use strict";

  /* ===== Trạng thái và tham chiếu DOM ===== */

  const chipsBox = document.getElementById("picker-chips");
  const results = document.getElementById("comparison-results");
  const form = document.getElementById("search-form");
  const input = document.getElementById("ingredient-search");
  const hint = document.getElementById("picker-hint");
  let all = [];
  let selected = [];
  // Bộ đếm yêu cầu để bỏ qua kết quả so sánh của lần bấm cũ về muộn
  let reqId = 0;

  /* ===== Hàm tiện ích ===== */

  /**
   * Tạo phần tử DOM kèm lớp CSS và nội dung văn bản (`textContent` giúp tránh XSS so với `innerHTML`).
   * @param {string} tag Tên thẻ HTML.
   * @param {string} [cls] Chuỗi lớp CSS.
   * @param {string|number} [text] Văn bản bên trong thẻ.
   * @returns {HTMLElement} Phần tử vừa tạo.
   */
  function createElement(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  /**
   * Chuẩn hóa chuỗi để tìm kiếm không phân biệt dấu tiếng Việt và chữ hoa/thường (vd. `"Thịt Bò"` → `"thit bo"`).
   * @param {string} text Chuỗi đầu vào.
   * @returns {string} Chuỗi đã bỏ dấu, viết thường và cắt khoảng trắng hai đầu.
   */
  function norm(text) {
    return String(text == null ? "" : text).normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase().trim();
  }
  /** Tra cứu đối tượng nguyên liệu theo mã `id` trong danh sách `all`. */
  function byId(ingredientId) {
    return all.filter(function (i) { return i.id === ingredientId; })[0];
  }

  /**
   * Ánh xạ tên cửa hàng (đã bỏ dấu) sang lớp CSS màu thương hiệu tương ứng.
   * @param {string} name Tên chuỗi siêu thị/cửa hàng.
   * @returns {string} Tên lớp CSS hoặc chuỗi rỗng nếu chưa có màu riêng.
   */
  function storeClass(name) {
    const normalizedName = norm(name);
    if (normalizedName.indexOf("bach hoa") !== -1) return "store-bach-hoa-xanh";
    if (normalizedName.indexOf("coop") !== -1) return "store-coop-food";
    if (normalizedName.indexOf("win") !== -1) return "store-winmart";
    if (normalizedName.indexOf("sun") !== -1) return "store-sunmart";
    if (normalizedName.indexOf("gs25") !== -1) return "store-gs25";
    if (normalizedName.indexOf("circle") !== -1) return "store-circle-k";
    return "";
  }

  /** Chỉ chấp nhận đường dẫn `http://` hoặc `https://` để chặn URL độc hại dạng `javascript:`. */
  function safeUrl(url) {
    return /^https?:\/\//i.test(String(url || "")) ? url : "";
  }

  /**
   * Trả về giá trị đầu tiên khác `null`/rỗng trong danh sách khóa dự phòng
   * (do dữ liệu giá từ nhiều nguồn có thể dùng tên trường khác nhau như `url`/`link`/`href`).
   * @param {Object} record Bản ghi dữ liệu cửa hàng.
   * @param {string[]} keys Danh sách tên khóa ưu tiên.
   * @returns {*} Giá trị tìm thấy đầu tiên hoặc `null`.
   */
  function pick(record, keys) {
    for (let i = 0; i < keys.length; i++) if (record[keys[i]] != null && record[keys[i]] !== "") return record[keys[i]];
    return null;
  }

  /** Ghi nguyên liệu đang chọn lên query string `?names=...` bằng `replaceState` để không làm rác lịch sử trình duyệt. */
  function writeUrl() {
    const pageUrl = "/pages/ingredients.html" + (selected.length ? "?names=" + selected.map(encodeURIComponent).join(",") : "");
    history.replaceState(null, "", pageUrl);
  }

  /* ===== Bộ chọn chip nguyên liệu ===== */

  // Giới hạn số chip hiển thị mặc định trước khi bấm "Xem thêm"; chip đang chọn luôn được giữ hiển thị
  const CHIP_LIMIT = 14;
  let chipsExpanded = false;

  /** Cập nhật nhãn đếm số lượng và trạng thái khóa/mở của nút "SO SÁNH GIÁ" (chưa gọi API). */
  function syncSubmit() {
    const btn = document.getElementById("picker-submit");
    if (!btn) return;
    btn.textContent = selected.length ? "SO SÁNH GIÁ (" + selected.length + ")" : "SO SÁNH GIÁ";
    btn.disabled = !selected.length;
  }

  /**
   * Kết xuất danh sách chip nguyên liệu theo từ khóa lọc hiện tại (khớp cả tên chính và `aliases`).
   * Nguyên liệu đang chọn luôn xuất hiện ngay cả khi danh sách đang thu gọn.
   */
  function renderChips() {
    const query = norm(input.value);
    chipsBox.textContent = "";
    const matched = all.filter(function (i) {
      if (selected.indexOf(i.id) !== -1) return true;
      if (!query) return true;
      return norm(i.name).indexOf(query) !== -1 || (i.aliases || []).some(function (a) { return norm(a).indexOf(query) !== -1; });
    });
    syncSubmit();
    if (!matched.length) {
      chipsBox.appendChild(createElement("span", "ing-loading", "Không tìm thấy nguyên liệu phù hợp."));
      return;
    }
    // Khi đang tìm kiếm hoặc đã mở rộng thì hiển thị toàn bộ; mặc định chỉ lấy `CHIP_LIMIT` mục đầu + mục đã chọn
    const collapsed = !query && !chipsExpanded && matched.length > CHIP_LIMIT;
    const shown = collapsed
      ? matched.filter(function (i, idx) { return idx < CHIP_LIMIT || selected.indexOf(i.id) !== -1; })
      : matched;
    shown.forEach(function (i) {
      const b = createElement("button", "ing-chip" + (selected.indexOf(i.id) !== -1 ? " is-selected" : ""), i.name);
      b.type = "button";
      b.setAttribute("aria-pressed", selected.indexOf(i.id) !== -1 ? "true" : "false");
      // Chỉ cập nhật lựa chọn tại chỗ; việc gọi so sánh dồn vào nút "SO SÁNH GIÁ" để tránh gửi yêu cầu thừa
      b.addEventListener("click", function () {
        const k = selected.indexOf(i.id);
        // Mỗi lần chỉ so sánh 1 nguyên liệu: bấm chip mới sẽ thay thế chip cũ, bấm lại sẽ bỏ chọn
        selected = k === -1 ? [i.id] : [];
        renderChips();
      });
      chipsBox.appendChild(b);
    });
    // Chỉ hiển thị nút bật/tắt danh sách đầy đủ khi không đang lọc bằng ô tìm kiếm
    if (!query && matched.length > CHIP_LIMIT) {
      const more = createElement("button", "ing-more", chipsExpanded ? "Thu gọn ▲" : "Xem thêm " + (matched.length - shown.length) + " nguyên liệu ▼");
      more.type = "button";
      more.setAttribute("aria-expanded", chipsExpanded ? "true" : "false");
      more.addEventListener("click", function () {
        chipsExpanded = !chipsExpanded;
        renderChips();
      });
      chipsBox.appendChild(more);
    }
  }

  /* ===== Kết xuất bảng so sánh giá theo cửa hàng ===== */

  /**
   * Tạo thẻ hiển thị giá của một cửa hàng gồm tên thương hiệu, ảnh sản phẩm (hoặc ô trống "Chưa có ảnh"),
   * giá hiện tại, giá gốc kèm phần trăm giảm tự tính nếu thiếu, và nút "MUA NGAY".
   * @param {Object} store Dữ liệu giá bán từ một cửa hàng.
   * @param {string} [unitFallback] Đơn vị dự phòng từ nguyên liệu gốc nếu cửa hàng không ghi rõ đơn vị.
   * @returns {HTMLDivElement} Phần tử `.store-card`.
   */
  function storeCard(store, unitFallback) {
    const storeName = pick(store, ["store", "storeName", "shop"]) || "Cửa hàng";
    const title = pick(store, ["product", "productName", "title", "label", "item"]) || "";
    const url = safeUrl(pick(store, ["url", "link", "href"]));
    const price = Number(store.price);
    const unit = pick(store, ["unit", "per", "perUnit"]) || unitFallback || "";
    const old = Number(pick(store, ["oldPrice", "originalPrice", "listPrice"]));
    let discount = pick(store, ["discount", "discountPercent"]);
    // Tự tính phần trăm giảm từ giá gốc và giá mới nếu dữ liệu chưa khai báo sẵn
    if (!discount && old && price && old > price) discount = "-" + Math.round((1 - price / old) * 100) + "%";
    if (discount && String(discount).charAt(0) !== "-") discount = "-" + String(discount).replace(/%?$/, "%");

    const card = createElement("div", "store-card");
    card.appendChild(createElement("p", "store-name " + storeClass(storeName), String(storeName).toUpperCase()));
    // Chỉ dùng ảnh thật khi URL hợp lệ; thiếu hoặc lỗi tải sẽ hiện khung "Chưa có ảnh" thay vì ảnh món ăn
    const rawImg = pick(store, ["image", "img", "imageUrl"]);
    let image;
    if (rawImg && (safeUrl(rawImg) || String(rawImg).charAt(0) === "/")) {
      image = createElement("img", "ingredient-image");
      image.src = rawImg;
      image.alt = title || storeName;
      image.loading = "lazy";
      image.onerror = function () { const placeholder = createElement("div", "ingredient-image ingredient-image--empty", "Chưa có ảnh"); image.replaceWith(placeholder); };
    } else {
      image = createElement("div", "ingredient-image ingredient-image--empty", "Chưa có ảnh");
    }
    card.appendChild(image);
    const info = createElement("div", "ingredient-info");
    if (title) info.appendChild(createElement("span", "ingredient-name", title));
    const priceBox = createElement("div", "ingredient-price");
    priceBox.appendChild(createElement("p", "", isFinite(price) && store.price != null ? NomNom.money(price) : "Liên hệ"));
    if (unit) priceBox.appendChild(createElement("span", "", "/" + unit));
    info.appendChild(priceBox);
    if (old && old > price) {
      const oldPriceBox = createElement("div", "ingredient-old-price");
      oldPriceBox.appendChild(createElement("p", "", NomNom.money(old)));
      if (discount) oldPriceBox.appendChild(createElement("span", "discount", discount));
      info.appendChild(oldPriceBox);
    }
    card.appendChild(info);
    if (url) {
      const a = createElement("a", "buy-button", "MUA NGAY");
      a.href = url;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      card.appendChild(a);
    }
    return card;
  }

  /**
   * Dựng một khối so sánh cho một nguyên liệu với các thẻ cửa hàng sắp xếp tăng dần theo giá
   * (cửa hàng chưa có giá hợp lệ được đẩy xuống cuối).
   * @param {Object} item Đối tượng kết quả trả về từ `/ingredients/compare`.
   * @returns {HTMLElement} Phần tử `<section class="comparison-section">`.
   */
  function section(item) {
    const sec = createElement("section", "comparison-section");
    const titleBox = createElement("div", "title comparison-title");
    titleBox.appendChild(createElement("p", "", String(item.name || "").toUpperCase())).id = "";
    titleBox.firstChild.className = "comparison-label";
    titleBox.appendChild(createElement("div", "line comparison-line"));
    sec.appendChild(titleBox);
    const wrap = createElement("div", "store-card__container");
    const stores = (item.stores || item.offers || []).slice();
    stores.sort(function (a, b) { return (Number(a.price) || 1e12) - (Number(b.price) || 1e12); });
    if (!stores.length) wrap.appendChild(createElement("p", "ing-loading", "Chưa có dữ liệu giá cho nguyên liệu này."));
    stores.forEach(function (store) { wrap.appendChild(storeCard(store, item.unit)); });
    sec.appendChild(wrap);
    return sec;
  }

  /**
   * Đồng bộ URL và gọi `/ingredients/compare` cho nguyên liệu đang chọn, sau đó kết xuất bảng giá.
   * Sử dụng `reqId` để loại bỏ kết quả cũ về muộn khi người dùng bấm so sánh liên tiếp.
   */
  function compare() {
    writeUrl();
    const requestId = ++reqId;
    results.textContent = "";
    if (!selected.length) {
      results.appendChild(createElement("p", "ing-empty", "Hãy chọn ít nhất một nguyên liệu ở phía trên để xem giá."));
      return;
    }
    results.appendChild(createElement("p", "ing-empty", "Đang tải giá..."));
    const names = selected.map(function (sid) { const i = byId(sid); return i ? i.name : sid; });
    NomNom.data.get("/ingredients/compare", { names: names }).then(function (data) {
      if (requestId !== reqId) return;
      results.textContent = "";
      const items = data.items || [];
      if (!items.length) results.appendChild(createElement("p", "ing-empty", "Chưa có dữ liệu giá cho các nguyên liệu đã chọn."));
      items.forEach(function (item) { results.appendChild(section(item)); });
    }, function (e) {
      if (requestId !== reqId) return;
      results.textContent = "";
      const paragraph = createElement("p", "ing-empty", NomNom.errorText(e) + " ");
      const b = createElement("button", "ing-retry", "Thử lại");
      b.type = "button";
      b.addEventListener("click", compare);
      paragraph.appendChild(b);
      results.appendChild(paragraph);
    });
  }

  /* ===== Gắn sự kiện người dùng và khởi tạo ===== */

  input.addEventListener("input", renderChips);
  form.addEventListener("submit", function (e) {
    e.preventDefault();
    const query = norm(input.value);
    renderChips();
    if (!query) return;
    const first = all.filter(function (i) { return norm(i.name).indexOf(query) !== -1 || (i.aliases || []).some(function (a) { return norm(a).indexOf(query) !== -1; }); })[0];
    // Nhấn Enter trong ô tìm chỉ chọn nhanh kết quả khớp đầu tiên; người dùng bấm "SO SÁNH GIÁ" để gọi truy vấn
    if (first && selected.indexOf(first.id) === -1) { selected = [first.id]; renderChips(); }
  });

  // Nút gửi: chạy so sánh đúng một lần cho nguyên liệu đang chọn
  document.getElementById("picker-submit").addEventListener("click", compare);
  // Nút đặt lại: bỏ chọn chip hiện tại mà chưa gửi yêu cầu so sánh
  document.getElementById("picker-reset").addEventListener("click", function () {
    selected = [];
    renderChips();
  });

  // Khởi động: tải danh mục nguyên liệu, khôi phục lựa chọn từ `?names=` (mặc định `thit-heo`) rồi so sánh ngay
  NomNom.data.get("/ingredients").then(function (data) {
    all = data.items || [];
    const want = (new URLSearchParams(location.search).get("names") || "").split(",").map(function (part) { return part.trim(); }).filter(Boolean);
    selected = want.map(function (wantedId) {
      const hit = byId(wantedId) || all.filter(function (i) { return norm(i.name) === norm(wantedId); })[0];
      return hit && hit.id;
    }).filter(Boolean).slice(0, 1);
    if (!selected.length && all.length) selected = [(byId("thit-heo") || all[0]).id];
    renderChips();
    compare();
  }, function (e) {
    chipsBox.textContent = "";
    const paragraph = createElement("p", "ing-empty", NomNom.errorText(e) + " ");
    const b = createElement("button", "ing-retry", "Tải lại trang");
    b.type = "button";
    b.addEventListener("click", function () { location.reload(); });
    paragraph.appendChild(b);
    chipsBox.appendChild(paragraph);
    hint.hidden = true;
  });
})();
