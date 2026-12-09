/**
 * Bộ điều khiển luồng tìm công thức theo nguyên liệu tủ lạnh cho 2 trang:
 * - `/pages/fridge.html` (`body[data-page="fridge"]`): chọn nguyên liệu ở thanh bên và xem 6 công thức mới nhất.
 * - `/pages/fridge-results.html` (`body[data-page="fridge-results"]`): khôi phục lựa chọn từ URL,
 *   gọi `/fridge` để `/services/store.js` chấm điểm khớp nguyên liệu và phân trang kết quả ngay trên trình duyệt.
 *
 * Phụ thuộc:
 * - `/services/store.js` & `/services/data.js` (`NomNom.data`, `NomNom.money`, `NomNom.minutes`, `NomNom.recipeUrl`)
 * - `/utils/listing.js` (`NomNom.fallbackImg`, `NomNom.pagerHtml`, `NomNom.errorText`)
 * - `/components/filter/filter.js` (điều khiển accordion nhóm bộ lọc ở thanh bên)
 */
(function () {
  "use strict";

  /* ===== Hằng số, trạng thái và tham chiếu DOM ===== */

  // Phân biệt đang chạy trên trang chọn nguyên liệu (`fridge`) hay trang kết quả (`fridge-results`)
  const page = document.body.dataset.page;
  const RESULTS_URL = "/pages/fridge-results.html";
  const form = document.querySelector(".filter-sidebar form");

  /* ===== Hàm tiện ích và thu thập bộ lọc ===== */

  /**
   * Tạo phần tử DOM kèm lớp CSS và văn bản (`textContent` giúp tránh chèn HTML ngoài ý muốn).
   * @param {string} tag Tên thẻ HTML.
   * @param {string} [className] Lớp CSS.
   * @param {string|number} [text] Nội dung văn bản.
   * @returns {HTMLElement} Phần tử vừa tạo.
   */
  function createElement(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  /**
   * Gom tất cả nguyên liệu đã chọn ở thanh bên thành mảng mã dạng `"nhom:id"` (vd. `"dam:thit-bo"`),
   * kết hợp cả checkbox chuẩn lẫn các chip nguyên liệu nhập tay ở mục "Khác".
   * @returns {string[]} Danh sách token nguyên liệu.
   */
  function selectedTokens() {
    const out = [];
    document.querySelectorAll(".filter-sidebar input[type=checkbox]:checked:not([data-tag-filter])").forEach(function (box) {
      out.push(box.name + ":" + box.value);
    });
    // Ghép thêm các token nhập tay ở mục "Khác" (`nhom:ten nguyen lieu`)
    document.querySelectorAll(".filter-other__list button").forEach(function (chip) {
      out.push(chip.dataset.token);
    });
    return out;
  }

  // Nhóm bộ lọc nhãn phụ (Chế độ ăn, Vùng miền, Ngân sách): truyền mỗi nhóm thành 1 tham số riêng trên URL giống trang Danh mục
  const TAG_GROUPS = ["che-do-an", "vung-mien", "ngan-sach"];

  /**
   * Thu thập các bộ lọc nhãn phụ (`[data-tag-filter]`) đã được tick, gom theo tên nhóm.
   * @returns {Object<string, string[]>} Bản đồ `{ [tenNhom]: string[] }`.
   */
  function selectedTags() {
    const out = {};
    document.querySelectorAll(".filter-sidebar input[data-tag-filter]:checked").forEach(function (box) {
      (out[box.name] = out[box.name] || []).push(box.value);
    });
    return out;
  }

  // Bảng tra nhãn tiếng Việt từ các checkbox có sẵn để hiển thị lại ở dòng "Bạn có / Còn thiếu"
  const labels = {};
  document.querySelectorAll(".filter-sidebar input[type=checkbox]").forEach(function (box) {
    labels[box.name + ":" + box.value] = box.parentNode.textContent.trim();
    if (!labels[box.value]) labels[box.value] = box.parentNode.textContent.trim();
  });

  /**
   * Đổi mã token hoặc đối tượng nguyên liệu thành tên hiển thị thân thiện (vd. `"dam:thit-bo"` → `"Thịt bò"`).
   * @param {string|Object} item Chuỗi token/id hoặc đối tượng nguyên liệu trả về từ `/fridge`.
   * @returns {string} Tên hiển thị của nguyên liệu.
   */
  function labelOf(item) {
    if (item && typeof item === "object") return item.name || item.label || labels[item.id] || String(item.id || "");
    return labels[item] || String(item);
  }

  /* ===== Ô nhập nguyên liệu tùy chọn (mục "Khác") và gợi ý tự hoàn thành ===== */

  const knownNames = {};
  const catalogNames = [];
  const MAX_SUGGEST = 6; // Giới hạn tối đa 6 gợi ý để danh sách xổ xuống không che khuất thanh lọc

  /** Bỏ dấu tiếng Việt và đưa về chữ thường để so khớp gợi ý không phân biệt dấu/hoa thường. */
  function plain(text) {
    return String(text).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase().trim();
  }

  // Nạp sẵn danh mục nguyên liệu từ `/ingredients` phục vụ danh sách gợi ý khi gõ vào mục "Khác"
  if (window.NomNom && NomNom.data) {
    NomNom.data.get("/ingredients").then(function (data) {
      (data.items || []).forEach(function (i) {
        knownNames[i.name.toLowerCase()] = i.name;
        catalogNames.push({ name: i.name, key: plain(i.name) });
      });
    }, function () { /* Lỗi tải gợi ý không chặn người dùng nhập tay */ });
  }

  /**
   * Thêm một chip nguyên liệu tự nhập vào danh sách mục "Khác" của nhóm lọc.
   * Loại bỏ ký tự `,` và `:` vì đây là hai ký tự phân tách token trên query string URL;
   * chuẩn hóa về tên gốc trong danh mục nếu trùng khớp không phân biệt hoa/thường.
   * @param {HTMLElement} block Khối `.filter-other` của nhóm lọc.
   * @param {string} rawName Tên nguyên liệu người dùng nhập hoặc chọn từ gợi ý.
   * @returns {boolean} `true` nếu thêm mới thành công, `false` nếu rỗng hoặc đã tồn tại.
   */
  function addOther(block, rawName) {
    let name = String(rawName || "").replace(/[,:]/g, " ").replace(/\s+/g, " ").trim();
    if (!name) return false;
    name = knownNames[name.toLowerCase()] || name;
    const token = block.dataset.otherGroup + ":" + name;
    let exists = false;
    block.querySelectorAll(".filter-other__list button").forEach(function (b) {
      if (b.dataset.token === token) exists = true;
    });
    if (exists) return false;
    const listItem = document.createElement("li");
    const chip = document.createElement("button");
    chip.type = "button";
    chip.dataset.token = token;
    chip.textContent = name;
    chip.title = "Bấm để xóa";
    chip.addEventListener("click", function () { listItem.remove(); });
    listItem.appendChild(chip);
    block.querySelector(".filter-other__list").appendChild(listItem);
    labels[token] = name;
    return true;
  }

  // Khởi tạo ô nhập + danh sách gợi ý bàn phím cho từng khối `.filter-other`
  document.querySelectorAll(".filter-other").forEach(function (block) {
    const input = block.querySelector(".filter-other__input");
    const menu = document.createElement("ul");
    menu.className = "filter-other__suggest";
    menu.hidden = true;
    block.insertBefore(menu, block.querySelector(".filter-other__list"));
    let active = -1;

    /** Đóng danh sách gợi ý và đặt lại chỉ số mục đang được chọn bằng bàn phím. */
    function closeMenu() {
      menu.hidden = true;
      active = -1;
    }

    /**
     * Tô sáng mục gợi ý tại vị trí `i` và cuộn mục đó vào khung nhìn.
     * @param {number} i Chỉ số phần tử `<li>` trong danh sách gợi ý.
     */
    function highlight(i) {
      const items = menu.querySelectorAll("li");
      items.forEach(function (listItem, k) { listItem.classList.toggle("is-active", k === i); });
      active = i;
      if (items[i]) items[i].scrollIntoView({ block: "nearest" });
    }

    /**
     * Chốt chọn một tên nguyên liệu thành chip, xóa chữ trong ô nhập và giữ focus để nhập tiếp.
     * @param {string} name Tên nguyên liệu được chọn.
     */
    function pick(name) {
      if (addOther(block, name)) input.value = "";
      closeMenu();
      input.focus();
    }

    /**
     * Lọc danh mục theo chữ đang gõ (không dấu), ưu tiên tên bắt đầu bằng từ khóa rồi hiển thị tối đa `MAX_SUGGEST` mục.
     */
    function openMenu() {
      const query = plain(input.value);
      menu.textContent = "";
      if (!query) { closeMenu(); return; }
      const hits = catalogNames.filter(function (catalogEntry) { return catalogEntry.key.indexOf(query) !== -1; })
        .sort(function (x, other) { return (x.key.indexOf(query) === 0 ? 0 : 1) - (other.key.indexOf(query) === 0 ? 0 : 1); })
        .slice(0, MAX_SUGGEST);
      if (!hits.length) { closeMenu(); return; }
      hits.forEach(function (catalogEntry) {
        const listItem = document.createElement("li");
        listItem.textContent = catalogEntry.name;
        // Dùng `mousedown` thay vì `click` để chọn kịp trước khi sự kiện `blur` của ô input đóng danh sách
        listItem.addEventListener("mousedown", function (e) { e.preventDefault(); pick(catalogEntry.name); });
        menu.appendChild(listItem);
      });
      menu.hidden = false;
      active = -1;
    }

    input.addEventListener("input", openMenu);
    input.addEventListener("focus", openMenu);
    input.addEventListener("blur", closeMenu);
    // Điều hướng danh sách gợi ý bằng bàn phím (mũi tên lên/xuống quay vòng bằng phép chia lấy dư, Esc đóng, Enter chọn)
    input.addEventListener("keydown", function (e) {
      const count = menu.hidden ? 0 : menu.querySelectorAll("li").length;
      if (e.key === "ArrowDown" && count) { e.preventDefault(); highlight((active + 1) % count); }
      else if (e.key === "ArrowUp" && count) { e.preventDefault(); highlight((active - 1 + count) % count); }
      else if (e.key === "Escape") { closeMenu(); }
      else if (e.key === "Enter") {
        // Chặn Enter gửi luôn cả biểu mẫu lọc; chỉ thêm chip cho gợi ý đang chọn hoặc chữ đang gõ
        e.preventDefault();
        if (active >= 0 && count) pick(menu.querySelectorAll("li")[active].textContent);
        else pick(input.value);
      }
    });
    // Gắn đồng bộ giữa checkbox "Khác" và khối ô nhập của nhóm tương ứng
    const box = block.parentNode.querySelector('input[value="khac"]');

    /** Ẩn/hiện khối nhập "Khác" theo trạng thái checkbox; khi bỏ tick thì xóa luôn các chip đã thêm. */
    function sync() {
      block.hidden = !box.checked;
      if (!box.checked) {
        input.value = "";
        closeMenu();
        block.querySelector(".filter-other__list").textContent = "";
      }
    }
    box.addEventListener("change", sync);
    block.syncOther = sync;
  });

  /* ===== Gửi biểu mẫu chọn nguyên liệu sang trang kết quả ===== */

  if (form) {
    // Không gọi dữ liệu tại chỗ mà mã hóa toàn bộ lựa chọn lên URL để chuyển tới `/pages/fridge-results.html`
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      // Tự động chốt luôn chữ người dùng đang gõ dở trong ô "Khác" trước khi gom token
      document.querySelectorAll(".filter-other").forEach(function (block) {
        const inp = block.querySelector(".filter-other__input");
        if (!block.hidden && inp.value && addOther(block, inp.value)) inp.value = "";
      });
      const tokens = selectedTokens();
      const kwInput = form.querySelector("input[name=keyword]");
      const keyword = kwInput ? kwInput.value.trim() : "";
      const parts = [];
      // Giữ nguyên dấu `:` và `,` không mã hóa phần trăm để URL ngắn gọn, dễ đọc
      if (tokens.length) parts.push("ingredients=" + encodeURIComponent(tokens.join(",")).replace(/%3A/gi, ":").replace(/%2C/gi, ","));
      const tags = selectedTags();
      TAG_GROUPS.forEach(function (groupName) { if (tags[groupName]) parts.push(groupName + "=" + encodeURIComponent(tags[groupName].join(","))); });
      if (keyword) parts.push("keyword=" + encodeURIComponent(keyword));
      window.location.href = RESULTS_URL + (parts.length ? "?" + parts.join("&") : "");
    });
  }

  /* ===== Kết xuất thẻ món ăn và thông báo lỗi ===== */

  /**
   * Tạo phần tử thẻ món ăn `.food-card` hoàn toàn bằng DOM API (`createElement`) để đảm bảo an toàn XSS.
   * @param {Object} recipe Dữ liệu công thức cần hiển thị.
   * @param {HTMLElement[]} [extra] Các phần tử bổ sung chèn giữa giá và thời gian (nhãn khớp, Bạn có, Còn thiếu).
   * @returns {HTMLElement} Thẻ `<article class="food-card">`.
   */
  function foodCard(recipe, extra) {
    const href = NomNom.recipeUrl(recipe.id);
    const card = createElement("article", "food-card");
    const imageLink = createElement("a");
    imageLink.href = href;
    const img = createElement("img", "food-image");
    img.src = recipe.image || "/images/food.png";
    img.alt = recipe.name || "";
    img.loading = "lazy";
    img.onerror = function () { NomNom.fallbackImg(img); };
    imageLink.appendChild(img);
    const name = createElement("a", "food-name", recipe.name);
    name.href = href;
    const price = createElement("p", "food-price");
    price.append("$ Giá: " + NomNom.money(recipe.price) + " / phần");
    const time = createElement("p", "food-time");
    const clock = createElement("img");
    clock.src = "/images/icons/clock.png";
    clock.alt = "";
    time.append(clock, " Thời gian nấu: " + NomNom.minutes(recipe.time));
    card.append(imageLink, name, price);
    if (extra) extra.forEach(function (extraNode) { card.append(extraNode); });
    card.append(time);
    return card;
  }

  /**
   * Hiển thị thông báo lỗi kèm nút "Thử lại" vào vùng danh sách.
   * @param {HTMLElement} box Phần tử chứa danh sách cần báo lỗi.
   * @param {string} message Nội dung lỗi.
   * @param {Function} retry Hàm gọi lại khi người dùng bấm "Thử lại".
   */
  function showError(box, message, retry) {
    box.textContent = "";
    const paragraph = createElement("p", "result-summary", message + " ");
    const b = createElement("button", "filter-sidebar__reset", "Thử lại");
    b.type = "button";
    b.addEventListener("click", retry);
    paragraph.appendChild(b);
    box.appendChild(paragraph);
  }

  /* ===== Trang chọn nguyên liệu (/pages/fridge.html) ===== */

  /** Tải và kết xuất 6 công thức mới nhất làm gợi ý khởi đầu trên trang `/pages/fridge.html`. */
  function loadLatest() {
    const list = document.getElementById("latest-list");
    if (!list) return;
    list.textContent = "Đang tải...";
    NomNom.data.get("/recipes", { sort: "new", limit: 6 }).then(function (data) {
      list.textContent = "";
      (data.items || []).forEach(function (recipe) { list.appendChild(foodCard(recipe)); });
      if (!(data.items || []).length) list.textContent = "Chưa có công thức nào.";
    }, function (e) { showError(list, NomNom.errorText(e), loadLatest); });
  }

  /* ===== Trang kết quả tủ lạnh (/pages/fridge-results.html) ===== */

  const PAGE_SIZE = 9;
  let allItems = [];

  /** Đọc số trang hiện tại từ tham số `?page=` trên URL (mặc định là 1). */
  function currentPage() {
    return Math.max(1, parseInt(new URLSearchParams(window.location.search).get("page"), 10) || 1);
  }

  /**
   * Tạo đường dẫn sang trang `pageNumber` mà vẫn giữ nguyên các tham số nguyên liệu, nhãn và từ khóa trên URL.
   * @param {number} pageNumber Số trang đích (bỏ tham số `page` nếu là trang 1).
   * @returns {string} Đường dẫn tương đối tới trang kết quả.
   */
  function pageUrl(pageNumber) {
    const params = new URLSearchParams(window.location.search);
    if (pageNumber > 1) params.set("page", pageNumber); else params.delete("page");
    const queryString = params.toString().replace(/%3A/gi, ":").replace(/%2C/gi, ",");
    return RESULTS_URL + (queryString ? "?" + queryString : "");
  }

  /**
   * Cắt mảng `allItems` theo `PAGE_SIZE` (9 món/trang) để kết xuất thẻ món kèm nhãn
   * "Đủ / Chưa đủ nguyên liệu", phần trăm khớp, danh sách "Bạn có" / "Còn thiếu" và thanh phân trang.
   */
  function renderPage() {
    const list = document.getElementById("result-list");
    const pager = document.getElementById("pagination");
    const pages = Math.max(1, Math.ceil(allItems.length / PAGE_SIZE));
    const pageNumber = Math.min(currentPage(), pages);
    list.textContent = "";
    allItems.slice((pageNumber - 1) * PAGE_SIZE, pageNumber * PAGE_SIZE).forEach(function (item) {
      const full = item.status === "du";
      const hasPick = !!(item.matched && item.matched.length);
      const extra = [];
      if (hasPick) extra.push(createElement("p", "food-tag " + (full ? "food-tag--enough" : "food-tag--lacking"), (full ? "Đủ nguyên liệu" : "Chưa đủ nguyên liệu") + " · " + Math.round((item.score || 0) * 100) + "%"));
      if (hasPick) extra.push(createElement("p", "food-match", "Bạn có: " + item.matched.map(labelOf).join(", ")));
      if (hasPick && item.missing && item.missing.length) extra.push(createElement("p", "food-match food-missing", "Còn thiếu: " + item.missing.map(labelOf).join(", ")));
      list.appendChild(foodCard(item.recipe, extra));
    });
    if (pager) pager.innerHTML = NomNom.pagerHtml(pageNumber, pages, pageUrl);
  }

  /**
   * Gọi `/fridge` một lần (tối đa 100 món) để `/services/store.js` chấm điểm độ khớp nguyên liệu,
   * cập nhật dòng tóm tắt kết quả và lưu mảng vào `allItems` để phân trang tại trình duyệt.
   * @param {string[]} tokens Danh sách mã nguyên liệu `"nhom:id"` hoặc `"nhom:ten"`.
   * @param {string} keyword Từ khóa lọc bổ sung theo tên món.
   * @param {Object<string, string[]>} tags Các nhóm lọc nhãn phụ (chế độ ăn, vùng miền, ngân sách).
   */
  function loadResults(tokens, keyword, tags) {
    const list = document.getElementById("result-list");
    const summary = document.getElementById("result-summary");
    const pager = document.getElementById("pagination");
    if (!list || !summary) return;
    list.textContent = "";
    if (pager) pager.textContent = "";
    tags = tags || {};
    const hasTags = TAG_GROUPS.some(function (groupName) { return tags[groupName] && tags[groupName].length; });
    if (!tokens.length && !hasTags) {
      summary.textContent = "Bạn chưa chọn nguyên liệu nào. Hãy quay lại trang chọn nguyên liệu.";
      return;
    }
    // Bỏ qua token đánh dấu checkbox "Khác" (`nhom:khac`) khi đếm số nguyên liệu thực tế
    const ingCount = tokens.filter(function (token) { return !/:khac$/.test(token); }).length;
    summary.textContent = "Đang tìm công thức phù hợp...";
    // Lấy một lần tối đa 100 kết quả rồi phân trang phía client để chuyển trang tức thì không phải chấm điểm lại
    const query = { ingredients: tokens.join(","), q: keyword, limit: 100 };
    TAG_GROUPS.forEach(function (groupName) { if (tags[groupName] && tags[groupName].length) query[groupName] = tags[groupName].join(","); });
    NomNom.data.get("/fridge", query).then(function (data) {
      allItems = data.items || [];
      summary.textContent = "";
      if (!allItems.length) {
        summary.textContent = "Chưa có công thức phù hợp. Hãy thử chọn thêm nguyên liệu hoặc đổi từ khóa.";
        return;
      }
      summary.append("Tìm thấy ", createElement("strong", "", String(allItems.length)), " công thức" +
        (ingCount ? " cho " + ingCount + " nguyên liệu đã chọn" : "") +
        (hasTags ? (ingCount ? ", " : " ") + "theo bộ lọc đã chọn" : "") +
        (keyword ? ", từ khóa “" + keyword + "”" : "") + ".");
      renderPage();
    }, function (e) {
      summary.textContent = "";
      showError(list, NomNom.errorText(e), function () { loadResults(tokens, keyword, tags); });
    });
  }

  /* ===== Gắn sự kiện phân trang và khởi tạo theo trang ===== */

  // Phân trang mượt không tải lại trang trên trang kết quả; hỗ trợ nút Quay lại/Tiến qua `popstate`
  if (page === "fridge-results") {
    const pagerBox = document.getElementById("pagination");
    if (pagerBox) pagerBox.addEventListener("click", function (e) {
      const a = e.target.closest("a[data-page]");
      if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      history.pushState(null, "", pageUrl(parseInt(a.dataset.page, 10)));
      renderPage();
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
    window.addEventListener("popstate", renderPage);
  }

  if (page === "fridge") loadLatest();

  if (page === "fridge-results") {
    const params = new URLSearchParams(window.location.search);
    // Đọc nguyên liệu, từ khóa và nhãn phụ từ URL để khôi phục đúng trạng thái thanh lọc bên trái
    const tokens = (params.get("ingredients") || "").split(",").map(function (part) { return part.trim(); }).filter(Boolean);
    const keyword = (params.get("keyword") || "").trim();
    const tagSel = {};
    TAG_GROUPS.forEach(function (groupName) {
      const values = (params.get(groupName) || "").split(",").map(function (part) { return part.trim(); }).filter(Boolean);
      if (values.length) tagSel[groupName] = values;
    });
    // Khôi phục checkbox đã chọn từ query string và mở sẵn accordion chứa ô đang được tick
    document.querySelectorAll(".filter-sidebar input[type=checkbox]").forEach(function (box) {
      const isChecked = box.hasAttribute("data-tag-filter")
        ? (tagSel[box.name] || []).indexOf(box.value) !== -1
        : tokens.indexOf(box.name + ":" + box.value) !== -1;
      if (isChecked) {
        box.checked = true;
        const group = box.closest(".filter-group");
        if (group) {
          group.classList.add("is-open");
          const trigger = group.querySelector(".filter-group__trigger");
          if (trigger) trigger.setAttribute("aria-expanded", "true");
        }
      }
    });
    // Các token không khớp checkbox có sẵn là nguyên liệu tự nhập -> khôi phục thành chip trong mục "Khác" tương ứng
    const known = {};
    document.querySelectorAll(".filter-sidebar input[type=checkbox]").forEach(function (box) { known[box.name + ":" + box.value] = true; });
    tokens.forEach(function (token) {
      if (known[token] || token.indexOf(":") < 1) return;
      const group = token.split(":")[0];
      const block = document.querySelector('.filter-other[data-other-group="' + group + '"]');
      if (!block) return;
      const khac = block.parentNode.querySelector('input[value="khac"]');
      khac.checked = true;
      block.syncOther();
      addOther(block, token.slice(token.indexOf(":") + 1));
      const acc = block.closest(".filter-group");
      if (acc) {
        acc.classList.add("is-open");
        const trig = acc.querySelector(".filter-group__trigger");
        if (trig) trig.setAttribute("aria-expanded", "true");
      }
    });
    // Đồng bộ hiển thị ô nhập "Khác" nếu checkbox `value="khac"` đã được tick từ URL
    document.querySelectorAll(".filter-other").forEach(function (block) { block.syncOther(); });
    const keywordInput = document.querySelector(".filter-sidebar input[name=keyword]");
    if (keywordInput) keywordInput.value = keyword;
    loadResults(tokens, keyword, tagSel);
  }
})();
