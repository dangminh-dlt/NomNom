/**
 * Lớp truy cập dữ liệu và tiện ích hiển thị dùng chung cho toàn bộ website NomNom.
 *
 * Thứ tự nạp: nạp bằng `<script src="/services/data.js"></script>` SAU `/services/store.js`
 * (và tuỳ chọn `/utils/routes.js`), TRƯỚC các script trang trong `/scripts/pages/`.
 *
 * Cách dùng tiêu biểu:
 * - `const data = await NomNom.data.get('/recipes', { q: 'bò', page: 2 });`
 * - `await NomNom.data.post('/auth/login', { identifier, password });`
 * Khi trạng thái >= 400, Promise bị từ chối bằng `NomNom.ApiError { status, message, field }`.
 *
 * Phụ thuộc: `window.NomNomStore` (`/services/store.js`), tuỳ chọn `window.NomNomRoutes` (`/utils/routes.js`).
 * Xuất toàn cục trên `window.NomNom`: `ApiError`, `qs`, `data`, `esc`, `money`, `minutes`, `stars`, `recipeUrl`.
 */
(function () {
  "use strict";
  const NomNom = (window.NomNom = window.NomNom || {});

  /* ===== Lớp lỗi API ===== */

  /**
   * Đối tượng lỗi chuẩn trả về từ kho dữ liệu khi phản hồi có mã lỗi HTTP (>= 400).
   * Kèm `field` (tên trường form gây lỗi) để giao diện đặt thông báo đúng ô nhập.
   * @constructor
   * @param {number} status Mã trạng thái kiểu HTTP (400, 401, 404, 409, 507...).
   * @param {string} message Thông báo lỗi tiếng Việt hiển thị cho người dùng.
   * @param {string | null} [field] Tên trường dữ liệu gây lỗi (nếu có).
   */
  function ApiError(status, message, field) {
    this.name = "ApiError";
    this.status = status;
    this.message = message;
    this.field = field || null;
  }
  ApiError.prototype = Object.create(Error.prototype);
  NomNom.ApiError = ApiError;

  /* ===== Truy vấn & giao tiếp kho dữ liệu ===== */

  /**
   * Ghép đối tượng tham số thành chuỗi truy vấn URL (ví dụ `{ q: "bò", page: 2 }` -> `"?q=b%C3%B2&page=2"`).
   * Bỏ qua giá trị `undefined`, `null` hoặc chuỗi rỗng; mảng được nối bằng dấu phẩy.
   * @param {Record<string, unknown>} [params] Tập cặp khoá–giá trị truy vấn.
   * @returns {string} Chuỗi truy vấn bắt đầu bằng `?`, hoặc chuỗi rỗng nếu không có tham số hợp lệ.
   */
  function buildQueryString(params) {
    const out = [];
    Object.keys(params || {}).forEach(function (k) {
      const value = params[k];
      if (value === undefined || value === null || value === "") return;
      out.push(encodeURIComponent(k) + "=" + encodeURIComponent(Array.isArray(value) ? value.join(",") : value));
    });
    return out.length ? "?" + out.join("&") : "";
  }
  NomNom.qs = buildQueryString;

  /**
   * Gửi yêu cầu tới kho dữ liệu cục bộ `/services/store.js` (riêng Google được chuyển tiếp lên máy chủ xác minh).
   * Khi chuyển sang backend thật, chỉ cần thay phần thực thi bên trong hàm này.
   * @param {string} method Phương thức HTTP (`GET`, `POST`, `PUT`, `PATCH`, `DELETE`).
   * @param {string} path Đường dẫn API nội bộ (bắt đầu bằng `/`, ví dụ `"/recipes"`).
   * @param {unknown} [body] Thân dữ liệu gửi kèm.
   * @param {Record<string, unknown>} [params] Tham số truy vấn nối vào cuối đường dẫn.
   * @returns {Promise<any>} Dữ liệu phản hồi khi thành công; ném `ApiError` khi `status >= 400`.
   */
  function request(method, path, body, params) {
    return window.NomNomStore.run(method, path + buildQueryString(params), body).then(function (res) {
      const data = res.data;
      if (res.status >= 400) throw new ApiError(res.status, (data && data.error) || "Có lỗi xảy ra (" + res.status + ")", data && data.field);
      return data;
    });
  }

  /** Bộ phương thức REST gọn tương tự client HTTP, chạy qua `NomNomStore`. */
  NomNom.data = {
    get: function (path, params) { return request("GET", path, undefined, params); },
    post: function (path, body) { return request("POST", path, body === undefined ? {} : body); },
    put: function (path, body) { return request("PUT", path, body === undefined ? {} : body); },
    patch: function (path, body) { return request("PATCH", path, body); },
    del: function (path, body) { return request("DELETE", path, body); }
  };

  /* ===== Tiện ích định dạng & hiển thị ===== */

  /**
   * Mã hoá ký tự đặc biệt HTML thành thực thể (`&lt;`, `&gt;`, `&quot;`...) để chống XSS khi chèn vào `innerHTML`.
   * @param {unknown} text Nội dung văn bản bất kỳ.
   * @returns {string} Chuỗi an toàn để chèn vào HTML.
   */
  NomNom.esc = function (text) {
    return String(text == null ? "" : text).replace(/[&<>"']/g, function (char) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char];
    });
  };

  /**
   * Định dạng số tiền VND theo chuẩn Việt Nam (ví dụ `55000` -> `"55.000đ"`).
   * @param {number | string} amount Số tiền cần hiển thị.
   * @returns {string} Chuỗi tiền tệ kèm hậu tố `đ`.
   */
  NomNom.money = function (amount) {
    amount = Number(amount) || 0;
    return amount.toLocaleString("vi-VN") + "đ";
  };

  /**
   * Đổi tổng số phút thành chuỗi thời lượng dễ đọc (ví dụ `90` -> `"1 giờ 30 phút"`, `45` -> `"45 phút"`).
   * @param {number | string} totalMinutes Tổng số phút.
   * @returns {string} Chuỗi thời gian bằng tiếng Việt.
   */
  NomNom.minutes = function (totalMinutes) {
    totalMinutes = Number(totalMinutes) || 0;
    if (totalMinutes < 60) return totalMinutes + " phút";
    const hours = Math.floor(totalMinutes / 60), remainingMinutes = totalMinutes % 60;
    return hours + " giờ" + (remainingMinutes ? " " + remainingMinutes + " phút" : "");
  };

  /**
   * Tạo chuỗi 5 ký tự sao đánh giá (ví dụ `4` -> `"★★★★☆"`).
   * @param {number | string} starCount Số sao từ 0 đến 5 (tự làm tròn).
   * @returns {string} Chuỗi gồm đúng 5 ký tự sao đặc và sao rỗng.
   */
  NomNom.stars = function (starCount) {
    starCount = Math.round(Number(starCount) || 0);
    return "★★★★★".slice(0, starCount) + "☆☆☆☆☆".slice(0, 5 - starCount);
  };

  /**
   * Tạo URL tới trang chi tiết công thức, ưu tiên dùng `/utils/routes.js` nếu đã nạp.
   * @param {string} recipeId Mã định danh công thức.
   * @returns {string} Đường dẫn `/pages/recipe.html?id=...`.
   */
  NomNom.recipeUrl = function (recipeId) {
    return window.NomNomRoutes
      ? window.NomNomRoutes.recipe(recipeId)
      : "/pages/recipe.html?id=" + encodeURIComponent(recipeId);
  };
})();
