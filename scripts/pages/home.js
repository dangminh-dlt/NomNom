/**
 * Bộ điều khiển trang chủ (`/` — `index.html`).
 *
 * Phụ thuộc:
 * - `/services/store.js` & `/services/data.js` (`NomNom.data`, `NomNom.esc`, `NomNom.recipeUrl`)
 * - `/utils/listing.js` (`NomNom.skeletonHtml`, `NomNom.cardHtml`)
 * - `/components/auth/auth.js` (`NomNomAuth`, sự kiện `nomnom:auth-change`, thuộc tính `[data-auth-open]`)
 *
 * Luồng chính:
 * 1. Điều khiển banner trượt dọc bằng CSS `translateY` và nút mũi tên lên/xuống có vòng lặp.
 * 2. Tải công thức thịnh hành, công thức mới từ cộng đồng, bảng vinh danh và 7 danh mục phổ biến
 *    kèm ảnh đại diện món điểm cao nhất qua `NomNom.data`.
 * 3. Đồng bộ khối kêu gọi đăng ký/đăng tải (`.cta__sign-up`) theo trạng thái đăng nhập hiện tại.
 */

/* ===== Banner trượt dọc ===== */

const track = document.getElementById('track');
const upBtn = document.getElementById('up-button');
const downBtn = document.getElementById('down-button');

let currentIndex = 0;
const totalSlides = document.querySelectorAll('.slide').length;

/**
 * Dịch chuyển dải ảnh banner theo chỉ số slide hiện tại (`-currentIndex * 100%`).
 * Hiệu ứng trượt mượt do CSS transition trên `#track` đảm nhận.
 */
function updateSlidePosition() {
  // Kéo toàn bộ dải slide lên dọc theo trục Y tương ứng với ảnh đang chọn
  track.style.transform = `translateY(-${currentIndex * 100}%)`;
}

downBtn.addEventListener('click', () => {
  // Nếu chưa tới slide cuối thì chuyển sang slide kế tiếp; ngược lại quay vòng về slide đầu tiên
  if (currentIndex < totalSlides - 1) {
    currentIndex++;
  } else {
    currentIndex = 0;
  }
  updateSlidePosition();
});

upBtn.addEventListener('click', () => {
  // Nếu chưa ở slide đầu thì lùi lên một slide; ngược lại nhảy vòng xuống slide cuối cùng
  if (currentIndex > 0) {
    currentIndex--;
  } else {
    currentIndex = totalSlides - 1;
  }
  updateSlidePosition();
});

/* ===== Tải dữ liệu trang chủ từ NomNom.data ===== */

(function () {
  const popular = document.querySelector(".popular-recipes-container");
  const community = document.querySelector(".new-community-recipe__container");
  const catBox = document.querySelector(".category-container");
  if (!window.NomNom || !NomNom.data) return;

  /* ===== Hàm tiện ích tải và hiển thị khối công thức ===== */

  /**
   * Hiển thị thông báo lỗi kèm nút "Thử lại" vào vùng chứa khi gọi dữ liệu thất bại.
   * @param {HTMLElement} box Phần tử chứa nội dung cần thay thế.
   * @param {Function} retry Hàm tải lại sẽ được gọi khi người dùng bấm nút.
   */
  function errorBlock(box, retry) {
    box.innerHTML = '<p class="home-error">Không tải được dữ liệu. <button type="button">Thử lại</button></p>';
    box.querySelector("button").addEventListener("click", retry);
  }

  /**
   * Tải danh sách công thức vào một khối: hiển thị skeleton trước, kết xuất thẻ món khi có dữ liệu,
   * hoặc hiển thị nút thử lại nếu lỗi.
   * @param {HTMLElement} box Phần tử chứa danh sách thẻ công thức.
   * @param {Object} params Tham số truy vấn gửi tới `/recipes` (vd. `{ sort, limit }`).
   * @param {string} cls Lớp CSS cho từng thẻ món.
   * @param {string} imgCls Lớp CSS cho ảnh đại diện trong thẻ.
   * @param {number} count Số lượng thẻ skeleton hiển thị lúc chờ.
   * @param {Function} [after] Hàm callback tùy chọn chạy sau khi kết xuất xong.
   */
  function loadRecipes(box, params, cls, imgCls, count, after) {
    box.innerHTML = NomNom.skeletonHtml(count, cls);
    NomNom.data.get("/recipes", params).then(function (result) {
      const items = result.items || [];
      box.innerHTML = items.length
        ? items.map(function (recipe) { return NomNom.cardHtml(recipe, cls, imgCls); }).join("")
        : '<p class="home-loading">Chưa có công thức nào.</p>';
      if (after) after(items);
    }, function () { errorBlock(box, function () { loadRecipes(box, params, cls, imgCls, count, after); }); });
  }

  /** Tạo HTML khung chờ (skeleton) theo dạng thẻ thu gọn cho khu vực món thịnh hành. */
  function skeletonCompressed(count) {
    return NomNom.skeletonHtml(count, "compact-recipe-card");
  }

  /* ===== Công thức thịnh hành & cộng đồng mới ===== */

  if (popular) {
    popular.innerHTML = skeletonCompressed(4);
    loadRecipes(popular, { sort: "rating", limit: 4 }, "compact-recipe-card", "recipe-image-medium", 4, function (items) {
    });
  }
  // Thịnh hành lấy 4 món đánh giá cao nhất; cộng đồng mới lấy 4 món mới đăng gần nhất
  if (community) loadRecipes(community, { sort: "new", limit: 4 }, "recipe-card", "recipe-image", 4);

  /* ===== Bảng vinh danh ===== */

  /**
   * Tải dữ liệu bảng vinh danh từ `/leaderboard` và điền vào 3 thẻ thành tích.
   * Trước khi tải xong các thẻ mang lớp `is-loading`; thẻ thiếu dữ liệu bị ẩn riêng,
   * và nếu không có thẻ nào hợp lệ (hoặc lỗi tải) thì ẩn toàn bộ mục để tránh khung trống.
   */
  (function loadLeaderboard() {
    const box = document.querySelector(".leaderboard-container");
    const section = document.querySelector(".leaderboard-section");
    if (!box) return;

    /** Ẩn một thẻ vinh danh khi không có dữ liệu tương ứng. */
    function hideCard(card) { if (card) card.style.display = "none"; }

    NomNom.data.get("/leaderboard").then(function (leaderboard) {
      /**
       * Điền tên, ảnh đại diện và dòng mô tả thành tích vào một thẻ vinh danh theo người dùng.
       * @param {HTMLElement|null} card Phần tử thẻ vinh danh.
       * @param {Object|null} user Thông tin người dùng nổi bật (gồm `username`, `avatar`).
       * @param {string} descSel Bộ chọn CSS của khối mô tả chứa thẻ `<a>`.
       * @param {string} text Chuỗi mô tả thành tích cần hiển thị.
       * @returns {boolean} `true` nếu thẻ hợp lệ và được hiển thị.
       */
      function fill(card, user, descSel, text) {
        if (!card) return false;
        if (!user) { hideCard(card); return false; }
        const name = card.querySelector(".user-name");
        if (name) name.textContent = user.username;
        const img = card.querySelector(".user-image-leaderboard");
        if (img) { img.alt = user.username; if (user.avatar) img.src = user.avatar; }
        const link = card.querySelector(descSel + " a");
        // Không gắn href tới hồ sơ người khác vì khu vực tài khoản chỉ hiển thị dữ liệu của người đang đăng nhập
        if (link) link.textContent = text;
        return true;
      }

      let shown = 0;
      if (fill(document.querySelector(".most-recipes"), leaderboard.mostRecipes, ".most-recipes-description", leaderboard.mostRecipes && leaderboard.mostRecipes.count + " công thức")) shown++;
      if (fill(document.querySelector(".most-reviews"), leaderboard.mostReviews, ".most-reviews-description", leaderboard.mostReviews && leaderboard.mostReviews.count + " đánh giá")) shown++;
      const mostSavedRecipe = leaderboard.mostSaved, mostLikedCard = document.querySelector(".most-liked-recipe");
      if (mostSavedRecipe && mostLikedCard) {
        const nameElement = mostLikedCard.querySelector(".user-name");
        if (nameElement) nameElement.textContent = mostSavedRecipe.author ? mostSavedRecipe.author.username : "NomNom";
        const im3 = mostLikedCard.querySelector(".user-image-leaderboard");
        if (im3) im3.alt = nameElement ? nameElement.textContent : "";
        const linkElement = mostLikedCard.querySelector(".most-liked-recipe-description a");
        if (linkElement) { linkElement.textContent = mostSavedRecipe.name; linkElement.href = NomNom.recipeUrl(mostSavedRecipe.id); }
        shown++;
      } else hideCard(mostLikedCard);
      box.classList.remove("is-loading");
      if (!shown && section) section.style.display = "none";
    }, function () { if (section) section.style.display = "none"; });
  })();

  /* ===== Danh mục phổ biến ===== */

  /**
   * Tải 7 danh mục đầu tiên từ `/categories`, đồng thời lấy ảnh của công thức điểm cao nhất
   * trong từng danh mục bằng `Promise.all` rồi kết xuất cùng thẻ "Xem Thêm" ở cuối lưới.
   */
  function loadCategories() {
    if (!catBox) return;
    NomNom.data.get("/categories").then(function (result) {
      const items = (result.items || []).slice(0, 7);
      // Tải song song ảnh món tiêu biểu cho từng danh mục; lỗi riêng lẻ sẽ rơi về ảnh mặc định
      return Promise.all(items.map(function (category) {
        return NomNom.data.get("/recipes", { category: category.id, limit: 1, sort: "rating" }).then(function (topRecipe) {
          return topRecipe.items && topRecipe.items[0] ? topRecipe.items[0].image : null;
        }, function () { return null; });
      })).then(function (imgs) {
        let html = items.map(function (category, i) {
          return '<a href="/pages/category.html?category=' + encodeURIComponent(category.id) + '" class="category-card">' +
            '<img loading="lazy" decoding="async" src="' + NomNom.esc(imgs[i] || "/images/food.png") + '" alt="' + NomNom.esc(category.name) + '" class="category-image" />' +
            '<span class="category-name">' + NomNom.esc(category.name) + '</span></a>';
        }).join("");
        html += '<a href="/pages/category.html" class="category-card category-more">' +
          '<img loading="lazy" decoding="async" src="/images/icons/right-arrow-black.svg" alt="Xem Thêm" class="category-image-more" />' +
          '<span class="category-name">Xem Thêm</span></a>';
        catBox.innerHTML = html;
      });
    }).catch(function () { errorBlock(catBox, loadCategories); });
  }
  loadCategories();
})();

/* ===== Đồng bộ trạng thái đăng nhập và nút kêu gọi (CTA) ===== */

// Chặn hành vi nhảy lên đầu trang của thẻ `a[href="#"]`; `/components/auth/auth.js` sẽ bắt sự kiện mở popup qua `[data-auth-open]`
document.querySelectorAll("a[data-auth-open]").forEach(link => {
  link.addEventListener("click", event => event.preventDefault());
});


// Khối kêu gọi dưới bảng vinh danh: ẩn dòng "Đã có tài khoản?" và đổi nút sang "ĐĂNG TẢI CÔNG THỨC" khi đã đăng nhập
(function () {
  const cta = document.querySelector(".cta__sign-up");
  if (!cta) return;
  const btn = cta.querySelector(".cta__sign-up-button");
  const note = cta.querySelector(".support-log-in-text");
  const origText = btn.textContent, origAction = btn.getAttribute("data-auth-open");

  /**
   * Cập nhật văn bản và hành động của khối CTA theo phiên đăng nhập hiện tại.
   * @param {Object|null} user Thông tin người dùng đã đăng nhập, hoặc `null` nếu là khách.
   */
  function sync(user) {
    if (user) {
      if (note) note.hidden = true;
      btn.removeAttribute("data-auth-open");
      btn.textContent = "ĐĂNG TẢI CÔNG THỨC";
      btn.onclick = function () { location.href = "/pages/upload.html"; };
    } else {
      if (note) note.hidden = false;
      btn.setAttribute("data-auth-open", origAction);
      btn.textContent = origText;
      btn.onclick = null;
    }
  }

  // `/components/auth/auth.js` phát `nomnom:auth-change` mỗi khi trạng thái đăng nhập/đăng xuất thay đổi
  document.addEventListener("nomnom:auth-change", function (e) { sync(e.detail && e.detail.user); });
  window.addEventListener("load", function () { if (window.NomNomAuth && NomNomAuth.user) sync(NomNomAuth.user); });
})();
