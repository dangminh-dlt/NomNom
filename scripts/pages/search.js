/**
 * Bộ điều khiển trang Kết quả tìm kiếm (`/pages/search.html`).
 *
 * Phụ thuộc:
 * - `/services/store.js` & `/services/data.js` (`NomNom.data.get("/recipes", ...)`)
 * - `/utils/listing.js` (`NomNom.skeletonHtml`, `NomNom.cardHtml`, `NomNom.pagerHtml`, `NomNom.errorText`)
 *
 * Luồng chính:
 * Đồng bộ toàn bộ trạng thái tìm kiếm (`q`, `maxTime`, `maxPrice`, `sort`, `page`) với query string trên URL
 * qua History API, tải kết quả phân trang từ `/recipes`, chặn kết quả trả về trễ bằng bộ đếm `reqId`,
 * và kết xuất lưới thẻ món ăn cùng thanh phân trang.
 */
(function () {
  "use strict";

  /* ===== Hằng số, trạng thái và tham chiếu DOM ===== */

  const LIMIT = 12;
  const grid = document.getElementById("search-results-grid");
  const msg = document.getElementById("grid-message");
  const count = document.getElementById("result-count");
  const pager = document.getElementById("pagination");
  const keywordElement = document.getElementById("search-keyword-text");
  const form = document.getElementById("search-page-form");
  const input = document.getElementById("search-page-input");
  const sortSel = document.getElementById("sort-select");
  const timeSel = document.getElementById("max-time-select");
  const priceSel = document.getElementById("max-price-select");
  // Bộ đếm yêu cầu tăng dần để loại bỏ phản hồi cũ về muộn khi người dùng đổi bộ lọc liên tiếp
  let reqId = 0;

  /* ===== Đồng bộ trạng thái URL ===== */

  /**
   * Đọc trạng thái tìm kiếm hiện tại từ query string của URL để hỗ trợ chia sẻ link và nút Quay lại.
   * @returns {{ q: string, sort: string, maxTime: string, maxPrice: string, page: number }} Trạng thái tìm kiếm.
   */
  function readState() {
    const searchParams = new URLSearchParams(location.search);
    return {
      q: (searchParams.get("q") || "").trim(),
      sort: searchParams.get("sort") || "", // Rỗng = mặc định theo độ liên quan (khi có từ khóa) hoặc điểm đánh giá
      maxTime: searchParams.get("maxTime") || "",
      maxPrice: searchParams.get("maxPrice") || "",
      page: Math.max(1, parseInt(searchParams.get("page"), 10) || 1)
    };
  }

  /**
   * Dựng đường dẫn `/pages/search.html?...` từ đối tượng trạng thái, lược bỏ giá trị rỗng và `page=1`.
   * @param {{ q: string, sort: string, maxTime: string, maxPrice: string, page: number }} state Trạng thái cần mã hóa.
   * @returns {string} Đường dẫn tương đối đã mã hóa tham số.
   */
  function urlFor(state) {
    const out = [];
    ["q", "maxTime", "maxPrice"].forEach(function (k) { if (state[k]) out.push(k + "=" + encodeURIComponent(state[k])); });
    if (state.sort) out.push("sort=" + encodeURIComponent(state.sort));
    if (state.page > 1) out.push("page=" + state.page);
    return "/pages/search.html" + (out.length ? "?" + out.join("&") : "");
  }

  /**
   * Cập nhật URL bằng History API mà không tải lại trang, sau đó kết xuất lại kết quả.
   * @param {Object} state Trạng thái tìm kiếm đích.
   * @param {boolean} [replace=false] Dùng `replaceState` thay cho `pushState` khi tự sửa số trang vượt giới hạn.
   */
  function navigateTo(state, replace) {
    const url = urlFor(state);
    if (replace) history.replaceState(null, "", url); else history.pushState(null, "", url);
    render();
  }

  /* ===== Hàm tiện ích giao diện ===== */

  /**
   * Đặt giá trị cho thẻ `<select>`; nếu giá trị trên URL không nằm trong danh sách chọn thì đưa về mục đầu tiên.
   * @param {HTMLSelectElement} sel Thẻ select cần đồng bộ.
   * @param {string} value Giá trị mong muốn.
   */
  function setSelect(sel, value) {
    sel.value = value;
    if (sel.value !== value) sel.selectedIndex = 0;
  }

  /**
   * Hiển thị thông báo trạng thái dưới lưới kết quả (trống hoặc lỗi), có thể kèm liên kết gợi ý và nút "Thử lại".
   * Tạo nút DOM bằng `textContent`/`createElement` thay cho `innerHTML` để tránh XSS từ từ khóa người dùng nhập.
   * @param {string} text Nội dung thông báo chính.
   * @param {boolean} [retry] Có hiển thị nút "Thử lại" hay không.
   * @param {string} [linkHref] Đường dẫn gợi ý đi kèm (nếu có).
   * @param {string} [linkText] Nhãn hiển thị của liên kết gợi ý.
   */
  function showMessage(text, retry, linkHref, linkText) {
    msg.hidden = false;
    msg.textContent = text;
    if (linkHref) {
      msg.appendChild(document.createTextNode(" "));
      const a = document.createElement("a");
      a.href = linkHref;
      a.textContent = linkText;
      msg.appendChild(a);
    }
    if (retry) {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = "Thử lại";
      b.addEventListener("click", render);
      msg.appendChild(b);
    }
  }

  /* ===== Kết xuất kết quả tìm kiếm ===== */

  /**
   * Đồng bộ bộ điều khiển theo URL hiện tại, hiển thị khung chờ skeleton,
   * tải công thức từ `/recipes` và kết xuất lưới thẻ món ăn cùng thanh phân trang.
   */
  function render() {
    const state = readState();
    input.value = state.q;
    keywordElement.textContent = state.q ? state.q : "tất cả công thức";
    // Tránh dấu ngoặc kép trong `document.title` vì một số trình duyệt/khung xem tự lọc dấu `"` gây dư khoảng trắng
    document.title = (state.q ? "Tìm kiếm: " + state.q : "Kết quả tìm kiếm") + " | NomNom";
    setSelect(sortSel, state.sort);
    setSelect(timeSel, state.maxTime);
    setSelect(priceSel, state.maxPrice);
    const requestId = ++reqId;
    msg.hidden = true;
    grid.setAttribute("aria-busy", "true");
    grid.innerHTML = NomNom.skeletonHtml(6);
    pager.innerHTML = "";
    count.textContent = "Đang tìm...";
    NomNom.data.get("/recipes", { q: state.q, sort: state.sort, maxTime: state.maxTime, maxPrice: state.maxPrice, page: state.page, limit: LIMIT })
      .then(function (response) {
        // Bỏ qua nếu đã có yêu cầu tìm kiếm mới hơn được gửi đi trong lúc chờ
        if (requestId !== reqId) return;
        grid.setAttribute("aria-busy", "false");
        // Số trang trên URL vượt quá tổng trang sau khi đổi bộ lọc -> thay thế URL về trang cuối hợp lệ
        if (response.pages && state.page > response.pages) { state.page = response.pages; navigateTo(state, true); return; }
        grid.innerHTML = (response.items || []).map(function (recipe) { return NomNom.cardHtml(recipe); }).join("");
        if (!response.total) {
          count.textContent = "Không có kết quả";
          showMessage('Không tìm thấy công thức nào' + (state.q ? ' cho "' + state.q + '"' : "") + ". Hãy thử từ khóa khác hoặc", false, "/pages/category.html", "xem danh mục món ăn.");
          return;
        }
        count.textContent = "Tìm thấy " + response.total + " công thức";
        pager.innerHTML = NomNom.pagerHtml(response.page || state.page, response.pages || 1, function (pageNumber) {
          return urlFor(Object.assign({}, state, { page: pageNumber }));
        });
      })
      .catch(function (e) {
        if (requestId !== reqId) return;
        grid.setAttribute("aria-busy", "false");
        grid.innerHTML = "";
        count.textContent = "";
        showMessage(NomNom.errorText(e), true);
      });
  }

  /**
   * Áp dụng thay đổi từng phần vào trạng thái hiện tại và luôn đặt lại `page = 1` vì tập kết quả thay đổi.
   * @param {Object} patch Các trường trạng thái cần cập nhật.
   */
  function update(patch) { navigateTo(Object.assign(readState(), { page: 1 }, patch)); }

  /* ===== Gắn sự kiện người dùng và khởi tạo ===== */

  form.addEventListener("submit", function (e) { e.preventDefault(); update({ q: input.value.trim() }); });
  sortSel.addEventListener("change", function () { update({ sort: sortSel.value }); });
  timeSel.addEventListener("change", function () { update({ maxTime: timeSel.value }); });
  priceSel.addEventListener("change", function () { update({ maxPrice: priceSel.value }); });
  // Chuyển trang mượt không tải lại trang; giữ nguyên hành vi mặc định khi người dùng nhấn Ctrl/Shift/Cmd để mở tab mới
  pager.addEventListener("click", function (e) {
    const a = e.target.closest("a[data-page]");
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    update({ page: parseInt(a.dataset.page, 10) });
    window.scrollTo({ top: 0, behavior: "smooth" });
  });
  // Phản hồi nút Quay lại / Tiến của trình duyệt bằng cách đọc lại query string mới
  window.addEventListener("popstate", render);
  render();
})();
