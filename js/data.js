/* NomNom: lớp truy cập dữ liệu dùng chung. Nạp bằng <script src="/js/data.js"></script> (sau /js/store.js) (TRƯỚC script của trang).
   Dùng: const data = await NomNom.data.get('/recipes', { q: 'bò', page: 2 });
         await NomNom.data.post('/auth/login', { identifier, password });
   Lỗi: ném NomNom.ApiError { status, message, field } (message tiếng Việt).
   Cũng có tiện ích hiển thị: NomNom.esc, NomNom.money, NomNom.minutes, NomNom.stars, NomNom.qs. */
(function () {
  "use strict";
  const NomNom = (window.NomNom = window.NomNom || {});

  // Lỗi trả về từ kho dữ liệu: status giống mã HTTP (400, 401, 404...), field là tên ô gây lỗi (nếu có)
  // để form hiện lỗi đúng chỗ. Viết theo kiểu hàm khởi tạo + prototype (cách trước ES6).
  function ApiError(status, message, field) {
    this.name = "ApiError";
    this.status = status;
    this.message = message;
    this.field = field || null;
  }
  ApiError.prototype = Object.create(Error.prototype);
  NomNom.ApiError = ApiError;

  // Biến object { q: "bò", page: 2 } thành chuỗi "?q=b%C3%B2&page=2". Bỏ qua giá trị rỗng; mảng nối bằng dấu phẩy.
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

  /* Gọi kho dữ liệu store.js; riêng Google được chuyển tới máy chủ xác minh. Lỗi (status >= 400) ném ApiError. */
  // Hàm gọi dữ liệu duy nhất mà các trang dùng. Trả về Promise: thành công thì ra dữ liệu, lỗi thì ném ApiError.
  function request(method, path, body, params) {
    return window.NomNomStore.run(method, path + buildQueryString(params), body).then(function (res) {
      const data = res.data;
      if (res.status >= 400) throw new ApiError(res.status, (data && data.error) || "Có lỗi xảy ra (" + res.status + ")", data && data.field);
      return data;
    });
  }

  // API giống fetch tới máy chủ, nhưng thực ra chạy trong store.js. Sau này có backend thật chỉ cần sửa request().
  NomNom.data = {
    get: function (path, params) { return request("GET", path, undefined, params); },
    post: function (path, body) { return request("POST", path, body === undefined ? {} : body); },
    put: function (path, body) { return request("PUT", path, body === undefined ? {} : body); },
    patch: function (path, body) { return request("PATCH", path, body); },
    del: function (path, body) { return request("DELETE", path, body); }
  };

  /* ---- tiện ích hiển thị ---- */
  // Đổi ký tự đặc biệt HTML thành thực thể (&lt; &gt; ...). Luôn dùng trước khi chèn chữ của người dùng vào innerHTML
  // để chống chèn mã độc (XSS).
  NomNom.esc = function (text) {
    return String(text == null ? "" : text).replace(/[&<>"']/g, function (char) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char];
    });
  };
  // 55000 -> "55.000đ" theo định dạng số tiếng Việt.
  NomNom.money = function (amount) {
    amount = Number(amount) || 0;
    return amount.toLocaleString("vi-VN") + "đ";
  };
  // 90 -> "1 giờ 30 phút"; dưới 60 thì chỉ ghi phút.
  NomNom.minutes = function (totalMinutes) {
    totalMinutes = Number(totalMinutes) || 0;
    if (totalMinutes < 60) return totalMinutes + " phút";
    const hours = Math.floor(totalMinutes / 60), remainingMinutes = totalMinutes % 60;
    return hours + " giờ" + (remainingMinutes ? " " + remainingMinutes + " phút" : "");
  };
  // 4 -> "★★★★☆" (cắt chuỗi sao đặc và sao rỗng).
  NomNom.stars = function (starCount) {
    starCount = Math.round(Number(starCount) || 0);
    return "★★★★★".slice(0, starCount) + "☆☆☆☆☆".slice(0, 5 - starCount);
  };
  NomNom.recipeUrl = function (recipeId) { return "/pages/recipe.html?id=" + encodeURIComponent(recipeId); };
})();
