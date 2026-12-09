/**
 * Tiện ích dựng giao diện danh sách công thức dùng chung cho các trang chủ, danh mục,
 * tìm kiếm và tài khoản: thẻ món ăn, nhãn nguyên liệu, khung giữ chỗ (skeleton), phân trang
 * và xử lý ảnh/lỗi hiển thị.
 *
 * Phụ thuộc: `/services/data.js` (`NomNom.esc`, `NomNom.money`, `NomNom.minutes`, `NomNom.recipeUrl`).
 * Xuất toàn cục trên `window.NomNom`: `fallbackImg`, `statusTagHtml`, `cardHtml`, `skeletonHtml`, `pagerHtml`, `errorText`.
 */
(function () {
  "use strict";
  const NomNom = (window.NomNom = window.NomNom || {});

  /** Phím tắt gọi `NomNom.esc` để tránh lặp tiền tố khi dựng chuỗi HTML. */
  const esc = function (text) { return NomNom.esc(text); };

  /* ===== Tiện ích ảnh & nhãn trạng thái ===== */

  /**
   * Xử lý sự kiện `onerror` của thẻ `<img>`: thay bằng ảnh món ăn mặc định khi ảnh gốc hỏng.
   * Xoá `onerror` trước khi gán ảnh dự phòng để tránh vòng lặp vô hạn nếu ảnh dự phòng cũng lỗi.
   * @param {HTMLImageElement} img Phần tử ảnh bị lỗi tải.
   */
  NomNom.fallbackImg = function (img) {
    img.onerror = null;
    img.src = "/images/food.png";
  };

  /**
   * Tạo HTML nhãn trạng thái nguyên liệu ("Đủ nguyên liệu" / "Chưa đủ nguyên liệu") cho thẻ món.
   * Mặc định xem là đủ nếu `recipe.enoughIngredients` không bị gán `false`.
   * @param {{ enoughIngredients?: boolean }} recipe Dữ liệu công thức.
   * @returns {string} Chuỗi HTML thẻ `<span>` trạng thái.
   */
  NomNom.statusTagHtml = function (recipe) {
    return recipe.enoughIngredients === false
      ? '<span class="recipe-status recipe-status--missing">Chưa đủ nguyên liệu</span>'
      : '<span class="recipe-status">Đủ nguyên liệu</span>';
  };

  /* ===== Tạo HTML thẻ món ăn & khung giữ chỗ ===== */

  /**
   * Dựng HTML cho một thẻ công thức (`RecipeCard`).
   * @param {{ id: string, name: string, image?: string, price: number, time: number, enoughIngredients?: boolean }} recipe Dữ liệu tóm tắt của công thức.
   * @param {string} [cls="similar-card"] Lớp CSS của thẻ (`similar-card`, `recipe-card`, `compact-recipe-card`).
   * @param {string} [imgCls="similar-image"] Lớp CSS cho thẻ ảnh bên trong.
   * @param {boolean} [showStatus=false] Bật `true` để hiện nhãn "Đủ / Chưa đủ nguyên liệu" (dùng trên trang Danh mục).
   * @returns {string} Chuỗi HTML thẻ `<a>` hoàn chỉnh.
   */
  NomNom.cardHtml = function (recipe, cls, imgCls, showStatus) {
    cls = cls || "similar-card";
    imgCls = imgCls || "similar-image";
    const plain = cls === "similar-card";
    const img = recipe.image || "/images/food.png";
    return '<a href="' + esc(NomNom.recipeUrl(recipe.id)) + '" class="' + cls + '">' +
      '<img loading="lazy" decoding="async" src="' + esc(img) + '" alt="' + esc(recipe.name) + '" class="' + imgCls + '" onerror="NomNom.fallbackImg(this)">' +
      (plain ? "" : '<div class="recipe-info">') +
      '<span class="recipe-name">' + esc(recipe.name) + '</span>' +
      '<span class="recipe-price">' + esc(NomNom.money(recipe.price)) + ' / phần</span>' +
      (plain && showStatus ? NomNom.statusTagHtml(recipe) : "") +
      '<span class="recipe-time">Thời gian: ' + esc(NomNom.minutes(recipe.time)) + '</span>' +
      (plain ? "" : '</div>') +
      '</a>';
  };

  /**
   * Tạo các thẻ giữ chỗ (skeleton) hiển thị trong lúc chờ tải dữ liệu để bố cục không bị giật.
   * @param {number} count Số lượng khung giữ chỗ cần tạo.
   * @param {string} [cls="similar-card"] Lớp CSS khớp với loại thẻ thật sẽ thế chỗ.
   * @returns {string} Chuỗi HTML gồm `count` khung skeleton.
   */
  NomNom.skeletonHtml = function (count, cls) {
    let out = "";
    for (let i = 0; i < count; i++) {
      out += '<div class="' + (cls || "similar-card") + ' is-skeleton" aria-hidden="true"><div class="skeleton__img"></div><span class="skeleton__line"></span><span class="skeleton__line skeleton__line--short"></span></div>';
    }
    return out;
  };

  /* ===== Phân trang & thông báo lỗi ===== */

  /**
   * Tạo thanh phân trang với liên kết URL thật (không dùng `#`) và rút gọn các trang ở giữa bằng dấu `...`.
   * Hiển thị trang 1, 2, các trang lân cận trang hiện tại và hai trang cuối.
   * @param {number} page Số trang hiện tại (bắt đầu từ 1).
   * @param {number} pages Tổng số trang.
   * @param {(pageNumber: number) => string} hrefFor Hàm sinh URL đích cho từng số trang.
   * @returns {string} Chuỗi HTML thanh phân trang, hoặc chuỗi rỗng nếu chỉ có <= 1 trang.
   */
  NomNom.pagerHtml = function (page, pages, hrefFor) {
    if (!pages || pages <= 1) return "";
    const out = [];

    /** Tạo một nút liên kết số trang có đầy đủ thuộc tính trợ năng `aria-label` và `aria-current`. */
    function link(pageNumber, label, active, aria) {
      return '<a href="' + esc(hrefFor(pageNumber)) + '" class="pagination__link' + (active ? " is-active" : "") + '" data-page="' + pageNumber + '" aria-label="' + aria + '"' +
        (active ? ' aria-current="page"' : "") + '>' + label + '</a>';
    }

    /** Tạo nút điều hướng ở trạng thái vô hiệu hoá (dùng cho nút Trước ở trang đầu và Sau ở trang cuối). */
    function disabled(label) {
      return '<span class="pagination__link is-disabled" aria-disabled="true">' + label + '</span>';
    }

    // Luôn hiển thị cặp nút Trước/Sau theo thiết kế; vô hiệu hoá khi ở biên đầu hoặc cuối.
    out.push(page > 1 ? link(page - 1, "◀ Trang trước", false, "Trang trước") : disabled("◀ Trang trước"));
    const show = {};
    [1, 2, page - 1, page, page + 1, pages - 1, pages].forEach(function (pageNumber) { if (pageNumber >= 1 && pageNumber <= pages) show[pageNumber] = true; });
    let last = 0;
    Object.keys(show).map(Number).sort(function (a, b) { return a - b; }).forEach(function (pageNumber) {
      // Chèn dấu "..." khi có khoảng trống bị lược bớt giữa hai số trang liên tiếp.
      if (last && pageNumber - last > 1) out.push('<span class="pagination__link pagination__link--dots">...</span>');
      out.push(link(pageNumber, pageNumber, pageNumber === page, "Trang " + pageNumber));
      last = pageNumber;
    });
    out.push(page < pages ? link(page + 1, "Trang sau ▶", false, "Trang sau") : disabled("Trang sau ▶"));
    return out.join("");
  };

  /**
   * Trích thông báo lỗi thân thiện từ đối tượng lỗi, rơi về câu mặc định nếu không có `message`.
   * @param {unknown} e Đối tượng lỗi bắt được từ Promise/try-catch.
   * @returns {string} Chuỗi thông báo lỗi tiếng Việt.
   */
  NomNom.errorText = function (e) {
    return (e && e.message) || "Không tải được dữ liệu. Vui lòng thử lại.";
  };
})();
