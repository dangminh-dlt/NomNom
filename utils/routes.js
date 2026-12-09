/**
 * Tập trung toàn bộ đường dẫn (routes) của website NomNom tại một nơi duy nhất.
 * Giúp header, footer, popup xác thực và các trang con dùng chung URL nhất quán,
 * tránh lặp chuỗi đường dẫn cứng rải rác nhiều tệp (theo kiến trúc utils/routes.js của Etsubi).
 *
 * Xuất toàn cục: `window.NomNomRoutes` (đồng thời gắn vào `window.NomNom.routes`).
 */
(function () {
  "use strict";

  const NomNom = (window.NomNom = window.NomNom || {});

  /**
   * Bảng đường dẫn cố định tính từ thư mục gốc site (`/`).
   * Dùng đường dẫn tuyệt đối từ gốc để mọi trang ở `/pages/...` và `/pages/account/...` đều điều hướng đúng.
   */
  const routes = Object.freeze({
    home: "/",
    about: "/about.html",
    guide: "/about.html#huong-dan",
    faq: "/about.html#faq",
    contact: "/contact.html",
    policy: "/pages/policy.html",
    search: "/pages/search.html",
    categories: "/pages/category.html",
    ingredients: "/pages/fridge.html",
    fridgeResults: "/pages/fridge-results.html",
    compare: "/pages/ingredients.html",
    upload: "/pages/upload.html",
    recipeDetail: "/pages/recipe.html",
    overview: "/pages/account/overview.html",
    uploaded: "/pages/account/uploaded.html",
    saved: "/pages/account/saved.html",
    history: "/pages/account/history.html",
    reviewed: "/pages/account/reviewed.html",
    account: "/pages/account/overview.html#thong-tin-tai-khoan",

    /**
     * Tạo đường dẫn tới trang chi tiết một công thức.
     * @param {string} recipeId Mã định danh công thức trong kho dữ liệu.
     * @returns {string} Đường dẫn dạng `/pages/recipe.html?id=...`.
     */
    recipe(recipeId) {
      return "/pages/recipe.html?id=" + encodeURIComponent(recipeId);
    },

    /**
     * Tạo đường dẫn tới trang danh mục cho một danh mục cụ thể.
     * @param {string} [categoryId] Mã slug danh mục; bỏ trống để mở màn hình chọn danh mục.
     * @returns {string} Đường dẫn tới trang danh mục tương ứng.
     */
    category(categoryId) {
      return categoryId
        ? "/pages/category.html?category=" + encodeURIComponent(categoryId)
        : "/pages/category.html";
    },

    /**
     * Tạo đường dẫn tới trang đăng tải ở chế độ cải tiến (fork) từ công thức có sẵn.
     * @param {string} recipeId Mã công thức gốc cần cải tiến.
     * @returns {string} Đường dẫn dạng `/pages/upload.html?fork=...`.
     */
    forkRecipe(recipeId) {
      return "/pages/upload.html?fork=" + encodeURIComponent(recipeId);
    },

    /**
     * Tạo đường dẫn quay về trang chủ mở sẵn popup đăng nhập kèm trang đích `next`.
     * @param {string} [nextPath] Đường dẫn nội bộ muốn quay lại sau khi đăng nhập thành công.
     * @returns {string} Đường dẫn dạng `/?login=1&next=...`.
     */
    loginRedirect(nextPath) {
      return nextPath
        ? "/?login=1&next=" + encodeURIComponent(nextPath)
        : "/?login=1";
    }
  });

  window.NomNomRoutes = routes;
  NomNom.routes = routes;
})();
