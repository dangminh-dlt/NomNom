/**
 * Bộ điều khiển trang Danh mục món ăn (`/pages/category.html`).
 *
 * Phụ thuộc:
 * - `/services/store.js` & `/services/data.js` (`NomNom.data`, `NomNom.esc`)
 * - `/utils/listing.js` (`NomNom.skeletonHtml`, `NomNom.cardHtml`, `NomNom.pagerHtml`, `NomNom.errorText`)
 * - `/components/filter/filter.js` (điều khiển đóng/mở nhóm lọc dạng accordion ở thanh bên)
 *
 * Luồng chính:
 * 1. Tải danh sách danh mục từ `/categories` để dựng tên tiêu đề và lưới chọn danh mục.
 * 2. Khi URL không có query string (`!location.search`), hiển thị màn hình chọn danh mục (`#category-picker`).
 * 3. Khi URL có tham số, đồng bộ toàn bộ trạng thái (`category`, `q`, `sort`, `page` và 7 nhóm lọc)
 *    với thanh bên, gọi `/recipes`, đánh dấu trạng thái đủ nguyên liệu và kết xuất lưới kết quả cùng phân trang.
 */
(function () {
  "use strict";

  /* ===== Hằng số, trạng thái và tham chiếu DOM ===== */

  const LIMIT = 12;
  const grid = document.getElementById("recipe-grid");
  const msg = document.getElementById("grid-message");
  const count = document.getElementById("result-count");
  const pager = document.getElementById("pagination");
  const title = document.getElementById("category-title");
  const sortSel = document.getElementById("sort-select");
  const filterForm = document.getElementById("filter-form");
  // 7 nhóm bộ lọc ở thanh bên; mỗi nhóm ánh xạ trực tiếp thành 1 tham số URL (vd. `?dam=Thịt bò,Thịt gà`)
  const GROUPS = ["dam", "tinh-bot", "rau-cu", "trai-cay", "che-do-an", "vung-mien", "ngan-sach"];
  // 4 nhóm đầu là nguyên liệu: món đạt "Đủ nguyên liệu" khi mọi thẻ nguyên liệu đã biết của món đều nằm trong ô đã tick
  const INGREDIENT_GROUPS = ["dam", "tinh-bot", "rau-cu", "trai-cay"];
  let categories = [];
  // Bộ đếm tăng dần giúp bỏ qua kết quả trả về muộn của truy vấn trước
  let reqId = 0;

  /* ===== Đồng bộ trạng thái URL ===== */

  /**
   * Đọc trạng thái danh mục, từ khóa, sắp xếp, số trang và 7 nhóm bộ lọc từ `location.search`.
   * @returns {Object} Đối tượng trạng thái đầy đủ của trang danh mục.
   */
  function readState() {
    const searchParams = new URLSearchParams(location.search);
    const state = {
      category: searchParams.get("category") || "",
      q: searchParams.get("q") || "",
      sort: searchParams.get("sort") || "rating",
      page: Math.max(1, parseInt(searchParams.get("page"), 10) || 1)
    };
    GROUPS.forEach(function (group) {
      state[group] = (searchParams.get(group) || "").split(",").map(function (x) { return x.trim(); }).filter(Boolean);
    });
    return state;
  }

  /**
   * Dựng đường dẫn `/pages/category.html?...` từ đối tượng trạng thái.
   * Bỏ qua `sort=rating` (mặc định) và `page=1`, nhưng vẫn giữ `sort=rating` nếu không có tham số nào khác
   * để phân biệt chế độ "Tất cả món" với URL rỗng (màn hình chọn danh mục).
   * @param {Object} state Trạng thái cần mã hóa.
   * @returns {string} Đường dẫn tương đối đã mã hóa tham số.
   */
  function urlFor(state) {
    const out = [];
    ["category", "q"].forEach(function (k) { if (state[k]) out.push(k + "=" + encodeURIComponent(state[k])); });
    // Giữ nguyên dấu phẩy phân tách giữa các giá trị trong cùng nhóm lọc để URL gọn và dễ đọc
    GROUPS.forEach(function (group) {
      if (state[group] && state[group].length) out.push(group + "=" + state[group].map(encodeURIComponent).join(","));
    });
    if (state.sort && state.sort !== "rating") out.push("sort=" + encodeURIComponent(state.sort));
    if (state.page > 1) out.push("page=" + state.page);
    // Tránh sinh URL rỗng vì `!location.search` được dùng để mở màn hình chọn danh mục
    if (!out.length) out.push("sort=rating");
    return "/pages/category.html?" + out.join("&");
  }

  /**
   * Điều hướng tới trạng thái mới bằng History API không tải lại trang rồi kết xuất lại giao diện.
   * @param {Object} state Trạng thái đích.
   * @param {boolean} [replace=false] Dùng `replaceState` thay vì `pushState` khi tự điều chỉnh số trang hợp lệ.
   */
  function navigateTo(state, replace) {
    const url = urlFor(state);
    if (replace) history.replaceState(null, "", url); else history.pushState(null, "", url);
    render();
  }

  /* ===== Đồng bộ bộ điều khiển và hàm tiện ích ===== */

  /**
   * Tick đúng các ô checkbox theo trạng thái URL và tự mở sẵn nhóm lọc đang có lựa chọn.
   * @param {Object} state Trạng thái đọc từ URL.
   */
  function syncChecks(state) {
    GROUPS.forEach(function (group) {
      const acc = document.querySelector('.filter-group[data-group="' + group + '"]');
      if (!acc) return;
      let any = false;
      acc.querySelectorAll('input[type="checkbox"]').forEach(function (box) {
        box.checked = state[group].indexOf(box.value) !== -1;
        if (box.checked) any = true;
      });
      if (any) setOpen(acc, true);
    });
  }

  /**
   * Bật/tắt trạng thái mở của một nhóm bộ lọc và cập nhật `aria-expanded` cho nút kích hoạt.
   * @param {HTMLElement} acc Phần tử `.filter-group`.
   * @param {boolean} open `true` để mở nhóm lọc, `false` để đóng.
   */
  function setOpen(acc, open) {
    acc.classList.toggle("is-open", open);
    const btn = acc.querySelector(".filter-group__trigger");
    if (btn) btn.setAttribute("aria-expanded", open ? "true" : "false");
  }

  /**
   * Đồng bộ ô chọn sắp xếp, các ô checkbox lọc, tiêu đề mục và `document.title` theo URL hiện tại.
   * @param {Object} state Trạng thái đọc từ URL.
   */
  function syncControls(state) {
    sortSel.value = state.sort;
    if (sortSel.value !== state.sort) sortSel.value = "rating";
    syncChecks(state);
    const cat = categories.filter(function (category) { return category.id === state.category; })[0];
    title.textContent = (cat ? cat.name : state.q ? 'Kết quả cho "' + state.q + '"' : state.sort === "new" ? "Công thức mới nhất" : "Tất cả món ăn").toUpperCase();
    document.title = (cat ? cat.name : "Danh mục món ăn") + " | NomNom";
  }

  /**
   * Hiển thị thông báo trạng thái dưới lưới công thức (không có kết quả hoặc lỗi tải), tùy chọn kèm nút "Thử lại".
   * @param {string} text Nội dung thông báo.
   * @param {boolean} [retry] Có gắn nút gọi lại `render()` hay không.
   */
  function showMessage(text, retry) {
    msg.hidden = false;
    msg.textContent = text;
    if (retry) {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = "Thử lại";
      b.addEventListener("click", render);
      msg.appendChild(b);
    }
  }

  /**
   * Gắn cờ `enoughIngredients` cho từng công thức dựa trên các ô nguyên liệu đang được chọn.
   * Chỉ xét các nhãn thuộc tập nguyên liệu có mặt trên thanh lọc (`known`); nếu món không có nhãn nguyên liệu nào thì coi là chưa đủ.
   * @param {Array<Object>} items Danh sách công thức nhận từ `/recipes`.
   * @param {Object} state Trạng thái lọc hiện tại.
   */
  function markEnough(items, state) {
    const chosen = {};
    const known = {};
    INGREDIENT_GROUPS.forEach(function (group) {
      state[group].forEach(function (value) { chosen[value] = true; });
      document.querySelectorAll('input[type="checkbox"][name="' + group + '"]').forEach(function (b) { known[b.value] = true; });
    });
    items.forEach(function (recipe) {
      const need = (recipe.tags || []).filter(function (tag) { return known[tag]; });
      recipe.enoughIngredients = need.length > 0 && need.every(function (tag) { return chosen[tag]; });
    });
  }

  /* ===== Màn hình chọn danh mục (khi URL không có tham số) ===== */

  const pickerBox = document.getElementById("category-picker");
  const layoutBox = document.querySelector(".category-page-layout");
  let pickerLoaded = false;

  /**
   * Hiển thị lưới chọn danh mục khi người dùng mở `/pages/category.html` không kèm tham số.
   * Ảnh món tiêu biểu của từng danh mục chỉ tải một lần và giữ lại qua cờ `pickerLoaded`.
   */
  function showPicker() {
    layoutBox.hidden = true;
    pickerBox.hidden = false;
    document.title = "Danh mục món ăn | NomNom";
    if (pickerLoaded) return;
    const box = document.getElementById("cat-picker");
    const items = categories.slice();
    Promise.all(items.map(function (category) {
      return NomNom.data.get("/recipes", { category: category.id, limit: 1, sort: "rating" }).then(function (response) {
        return response.items && response.items[0] ? response.items[0].image : null;
      }, function () { return null; });
    })).then(function (imgs) {
      pickerLoaded = true;
      box.innerHTML = items.map(function (category, i) {
        return '<a href="/pages/category.html?category=' + encodeURIComponent(category.id) + '" class="cat-picker__card">' +
          '<img loading="lazy" decoding="async" src="' + NomNom.esc(imgs[i] || "/images/food.png") + '" alt="" />' +
          '<span>' + NomNom.esc(category.name) + '</span></a>';
      }).join("") + '<a href="/pages/category.html?sort=rating" class="cat-picker__card cat-picker__card--all"><span class="cat-picker__all">Tất cả món</span></a>';
    });
  }

  /* ===== Kết xuất danh sách công thức ===== */

  /**
   * Kết xuất trang theo URL hiện tại: nếu không có query string thì mở màn hình chọn danh mục,
   * ngược lại tải danh sách công thức theo bộ lọc và vẽ thẻ món cùng thanh phân trang.
   */
  function render() {
    if (!location.search) { showPicker(); return; }
    pickerBox.hidden = true;
    layoutBox.hidden = false;
    const state = readState();
    syncControls(state);
    // Đánh số yêu cầu để bỏ qua kết quả về muộn nếu người dùng đổi lọc liên tiếp
    const requestId = ++reqId;
    msg.hidden = true;
    grid.setAttribute("aria-busy", "true");
    grid.innerHTML = NomNom.skeletonHtml(6);
    pager.innerHTML = "";
    count.textContent = "Đang tải...";
    const params = { category: state.category, q: state.q, sort: state.sort, page: state.page, limit: LIMIT };
    GROUPS.forEach(function (group) { if (state[group].length) params[group] = state[group].join(","); });
    NomNom.data.get("/recipes", params).then(function (response) {
      if (requestId !== reqId) return;
      grid.setAttribute("aria-busy", "false");
      if (response.pages && state.page > response.pages) { state.page = response.pages; navigateTo(state, true); return; }
      count.textContent = response.total ? "Có " + response.total + " món ăn" : "Không có món ăn";
      markEnough(response.items || [], state);
      // Chỉ hiển thị nhãn "Đủ / Chưa đủ nguyên liệu" khi người dùng đã chọn ít nhất một bộ lọc nguyên liệu
      const filtered = INGREDIENT_GROUPS.some(function (group) { return state[group].length > 0; });
      grid.innerHTML = (response.items || []).map(function (recipe) { return NomNom.cardHtml(recipe, null, null, filtered); }).join("");
      if (!response.items || !response.items.length) showMessage("Không tìm thấy món ăn phù hợp. Hãy thử bỏ bớt bộ lọc.");
      pager.innerHTML = NomNom.pagerHtml(response.page || state.page, response.pages || 1, function (pageNumber) {
        return urlFor(Object.assign({}, state, { page: pageNumber }));
      });
    }).catch(function (e) {
      if (requestId !== reqId) return;
      grid.setAttribute("aria-busy", "false");
      grid.innerHTML = "";
      count.textContent = "";
      showMessage(NomNom.errorText(e), true);
    });
  }

  /**
   * Cập nhật một phần trạng thái lọc/sắp xếp và đưa về trang 1 trước khi điều hướng.
   * @param {Object} patch Các trường trạng thái cần ghi đè.
   */
  function update(patch) {
    const state = Object.assign(readState(), { page: 1 }, patch);
    navigateTo(state);
  }

  /* ===== Gắn sự kiện người dùng và khởi tạo ===== */

  // Áp dụng toàn bộ các ô lọc đã tick trong một lần khi bấm nút gửi biểu mẫu lọc
  filterForm.addEventListener("submit", function (e) {
    e.preventDefault();
    const filterParams = {};
    GROUPS.forEach(function (group) {
      filterParams[group] = [];
      document.querySelectorAll('input[type="checkbox"][name="' + group + '"]:checked').forEach(function (b) { filterParams[group].push(b.value); });
    });
    update(filterParams);
  });
  sortSel.addEventListener("change", function () { update({ sort: sortSel.value }); });
  // Nút "Bỏ chọn tất cả": xóa sạch mọi bộ lọc và từ khóa nhưng giữ nguyên danh mục đang xem
  document.getElementById("filter-reset").addEventListener("click", function (e) {
    e.preventDefault();
    const cleared = { category: readState().category, q: "", sort: "rating", page: 1 };
    GROUPS.forEach(function (group) { cleared[group] = []; });
    navigateTo(cleared);
  });
  pager.addEventListener("click", function (e) {
    const a = e.target.closest("a[data-page]");
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    update({ page: parseInt(a.dataset.page, 10) });
    window.scrollTo({ top: 0, behavior: "smooth" });
  });
  window.addEventListener("popstate", render);

  // Tải danh sách danh mục trước để có tên hiển thị cho tiêu đề và màn hình chọn danh mục, sau đó mới kết xuất lần đầu
  NomNom.data.get("/categories").then(function (response) { categories = response.items || []; }, function () { categories = []; })
    .then(render);
})();
