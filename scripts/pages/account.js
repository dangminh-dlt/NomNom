/**
 * Bộ điều khiển khu vực "Góc của tôi" cho 5 trang tài khoản (`/pages/account/`):
 * `overview.html` (và `index.html`), `saved.html`, `uploaded.html`, `history.html`, `reviewed.html`.
 *
 * Phụ thuộc:
 * - `/services/store.js` & `/services/data.js` (`NomNom.data`, `NomNom.esc`, `NomNom.stars`, `NomNom.recipeUrl`)
 * - `/components/auth/auth.js` (`NomNomAuth`: `ready`, `user`, `refresh`, `logout`)
 *
 * Luồng chính:
 * 1. Đánh dấu tab đang hoạt động dựa theo tên tệp hiện tại.
 * 2. Chờ `NomNomAuth.ready`; nếu chưa đăng nhập thì chuyển hướng về `/?login=1&next=...`.
 * 3. Kết xuất hồ sơ (ảnh đại diện, ảnh bìa, thông tin tài khoản), gắn bộ đổi ảnh qua Canvas và hộp thoại chỉnh sửa,
 *    rồi kích hoạt hàm khởi tạo tương ứng với từng trang con (`initOverview`, `initList`, `initReviewed`).
 */
(function () {
  "use strict";

  /* ===== Hằng số, tiện ích truy vấn DOM và trạng thái tab ===== */

  const FALLBACK_IMG = "/images/account/recipe.png";
  const PAGE_SIZE = 12;
  const nomNom = window.NomNom;
  const esc = nomNom.esc;

  /** Tìm phần tử đầu tiên khớp bộ chọn CSS trong `root` (mặc định `document`). */
  function $(sel, root) { return (root || document).querySelector(sel); }

  /** Tìm tất cả phần tử khớp bộ chọn CSS và trả về mảng thuần để dễ dùng `.forEach`/`.map`. */
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  // Xác định tên tệp trang hiện tại để tô sáng đúng tab điều hướng và chọn bộ khởi tạo ở cuối tệp
  let file = (location.pathname.split("/").pop() || "overview.html").toLowerCase();
  if (file === "index.html" || file === "") file = "overview.html";
  $$(".user-tabs__tab").forEach(function (tab) {
    const isActive = tab.getAttribute("href").split("/").pop().toLowerCase() === file;
    tab.classList.toggle("is-active", isActive);
    if (isActive) tab.setAttribute("aria-current", "page");
    else tab.removeAttribute("aria-current");
  });

  /* ===== Hàm tiện ích và mẫu HTML thẻ ===== */

  /**
   * Định dạng chuỗi thời gian ISO sang dạng ngắn `"dd.mm.yy hh.mm"`.
   * @param {string} iso Chuỗi ngày giờ ISO.
   * @returns {string} Chuỗi ngày giờ đã định dạng hoặc chuỗi rỗng nếu không hợp lệ.
   */
  function fmtDate(iso) {
    const date = new Date(iso);
    if (isNaN(date)) return "";
    const pad = function (number) { return (number < 10 ? "0" : "") + number; };
    return pad(date.getDate()) + "." + pad(date.getMonth() + 1) + "." + String(date.getFullYear()).slice(2) +
      " " + pad(date.getHours()) + "." + pad(date.getMinutes());
  }

  /** Hiển thị một mục thông báo trạng thái trống hoặc lỗi vào danh sách `<ul>`/`<ol>`. */
  function emptyMsg(list, text) {
    list.innerHTML = '<li class="u-empty">' + esc(text) + "</li>";
  }

  /**
   * Gắn xử lý lỗi ảnh cho các thẻ `img[data-fb]` để chuyển sang ảnh mặc định `FALLBACK_IMG`
   * (kiểm tra `src` hiện tại để tránh vòng lặp vô hạn nếu ảnh dự phòng cũng lỗi).
   * @param {HTMLElement} root Vùng DOM chứa danh sách thẻ vừa kết xuất.
   */
  function fixImgs(root) {
    $$("img[data-fb]", root).forEach(function (img) {
      img.addEventListener("error", function () {
        if (img.getAttribute("src") !== FALLBACK_IMG) img.src = FALLBACK_IMG;
      });
    });
  }

  /**
   * Dựng HTML cho một thẻ công thức trong Góc của tôi; mọi dữ liệu văn bản đều qua `esc()` chống XSS.
   * @param {Object} recipe Dữ liệu công thức (`id`, `name`, `image`).
   * @param {"unsave"|"delete"|null} action Loại nút hành động gắn trên góc thẻ (`"unsave"` cho Đã lưu, `"delete"` gồm sửa + xóa cho Đã đăng tải).
   * @returns {string} Chuỗi HTML của thẻ `<li>`.
   */
  function cardHtml(recipe, action) {
    let btn = "";
    if (action === "unsave") {
      btn = '<button type="button" class="recipe-card__act" data-act="unsave" data-id="' + esc(recipe.id) +
        '" aria-label="Bỏ lưu công thức ' + esc(recipe.name) + '" title="Bỏ lưu">&#9829;</button>';
    } else if (action === "delete") {
      btn = '<button type="button" class="recipe-card__act recipe-card__act--edit" data-act="edit" data-id="' + esc(recipe.id) +
        '" aria-label="Cập nhật công thức ' + esc(recipe.name) + '" title="Cập nhật công thức">&#9998;</button>' +
        '<button type="button" class="recipe-card__act recipe-card__act--del" data-act="delete" data-id="' + esc(recipe.id) +
        '" aria-label="Xóa công thức ' + esc(recipe.name) + '" title="Xóa công thức">&#10005;</button>';
    }
    return '<li class="recipe-card"><a href="' + esc(nomNom.recipeUrl(recipe.id)) + '"><img loading="lazy" decoding="async" class="recipe-card__img" data-fb src="' +
      esc(recipe.image || FALLBACK_IMG) + '" alt="" width="248" height="185"><span class="recipe-card__name">' +
      esc(recipe.name) + "</span></a>" + btn + "</li>";
  }

  /**
   * Dựng HTML cho một thẻ đánh giá gồm tên công thức, người viết, số sao, thời gian, nội dung và nút thích.
   * @param {Object} review Dữ liệu đánh giá từ `/me/reviews` hoặc `/me/overview`.
   * @param {"brief"|"full"} mode `"full"` bổ sung nút Xóa đánh giá (dùng ở trang Đánh giá).
   * @returns {string} Chuỗi HTML của thẻ `<li>`.
   */
  function reviewHtml(review, mode) {
    const delBtn = '<button class="cmt__reply" type="button" data-act="del-review" data-id="' + esc(review.id) + '">Xóa</button>';
    return '<li class="cmt__card" data-review="' + esc(review.id) + '"><article class="cmt">' +
      '<a class="cmt__recipe" href="' + esc(nomNom.recipeUrl(review.recipeId)) + '">' + esc(review.recipeName) + "</a>" +
      '<div class="cmt__meta"><p class="cmt__who"><span>' + esc(review.user && review.user.username) + "</span> " +
      '<span class="cmt__stars" aria-label="' + esc(review.rating) + ' trên 5 sao">' + esc(nomNom.stars(review.rating)) + "</span></p>" +
      '<span class="cmt__time"><img loading="lazy" decoding="async" src="/images/account/clock.png" alt=""><time datetime="' + esc(review.createdAt) + '">' +
      esc(fmtDate(review.createdAt)) + "</time></span></div>" +
      '<p class="cmt__text">' + esc(review.text) + "</p>" +
      '<div class="cmt__actions"><button class="cmt__like" type="button" data-act="like" data-id="' + esc(review.id) +
      '" aria-pressed="' + (review.liked ? "true" : "false") + '" aria-label="Thích đánh giá"><img loading="lazy" decoding="async" src="/images/account/like.png" alt="">' +
      '<span class="cmt__like-count">' + esc(review.likes || 0) + "</span></button>" +
      (mode === "full" ? delBtn : "") + "</div></article></li>";
  }

  /* ===== Phân trang dùng riêng cho Góc của tôi ===== */

  /**
   * Kết xuất thanh phân trang (hiển thị trang 1–3, trang cuối và hai trang kề trang hiện tại).
   * Gán `list.onclick` trực tiếp để mỗi lần vẽ lại tự thay thế listener cũ, không bị gắn chồng.
   * @param {HTMLElement} pager Vùng chứa `.pager`.
   * @param {number} total Tổng số trang.
   * @param {number} current Số trang hiện tại.
   * @param {Function} onGo Callback nhận số trang đích khi người dùng bấm chuyển trang.
   */
  function renderPager(pager, total, current, onGo) {
    const list = $(".pager__list", pager);
    pager.hidden = total <= 1;
    list.innerHTML = "";
    if (total <= 1) return;

    /** Tạo nút số trang `pageNumber` (gắn `is-current` và `aria-current="page"` nếu là trang hiện tại). */
    function btn(pageNumber) {
      const listItem = document.createElement("li"), b = document.createElement("button");
      b.type = "button"; b.className = "pager__btn" + (pageNumber === current ? " is-current" : "");
      b.textContent = pageNumber; b.dataset.page = pageNumber;
      if (pageNumber === current) b.setAttribute("aria-current", "page");
      listItem.appendChild(b); return listItem;
    }

    /** Tạo dấu ba chấm phân cách giữa các khoảng trang bị rút gọn. */
    function dots() {
      const listItem = document.createElement("li");
      listItem.className = "pager__dots"; listItem.setAttribute("aria-hidden", "true");
      listItem.innerHTML = "<i></i><i></i><i></i>"; return listItem;
    }

    /** Tạo nút điều hướng "Trang trước" hoặc "Trang sau". */
    function arrow(dir) {
      const listItem = document.createElement("li"), b = document.createElement("button");
      b.type = "button"; b.className = "pager__next"; b.dataset.dir = dir;
      const img = '<img src="/images/account/page-next.svg" alt="">';
      b.innerHTML = dir === "next" ? "Trang sau" + img : img.replace("<img", '<img style="transform:rotate(90deg)"') + "Trang trước";
      listItem.appendChild(b); return listItem;
    }

    const set = {};
    [1, 2, 3, total, current - 1, current, current + 1].forEach(function (pageNumber) {
      if (pageNumber >= 1 && pageNumber <= total) set[pageNumber] = true;
    });
    const pages = Object.keys(set).map(Number).sort(function (a, b) { return a - b; });
    if (current > 1) list.appendChild(arrow("prev"));
    pages.forEach(function (pageNumber, i) {
      if (i > 0 && pageNumber - pages[i - 1] > 1) list.appendChild(dots());
      list.appendChild(btn(pageNumber));
    });
    if (current < total) list.appendChild(arrow("next"));
    list.onclick = function (e) {
      const target = e.target.closest("button");
      if (!target) return;
      if (target.dataset.page) onGo(parseInt(target.dataset.page, 10));
      else if (target.dataset.dir === "next") onGo(current + 1);
      else if (target.dataset.dir === "prev") onGo(current - 1);
    };
  }

  /* ===== Trang danh sách: Đã lưu / Đã đăng tải / Lịch sử ===== */

  /**
   * Khởi tạo bộ điều khiển dùng chung cho 3 trang danh sách: `saved`, `uploaded`, `history`.
   * Tự thêm thanh công cụ phù hợp (nút xóa lịch sử / nút đăng công thức mới) và ủy quyền sự kiện hành động trên thẻ.
   * @param {"saved"|"uploaded"|"history"} kind Loại danh sách tương ứng endpoint `/me/<kind>`.
   */
  function initList(kind) {
    const list = $("[data-list]");
    const pager = $(".pager");
    const heading = $(".u-heading");
    let page = 1;
    let clearBtn = null;
    const action = kind === "saved" ? "unsave" : kind === "uploaded" ? "delete" : null;
    const emptyText = {
      saved: "Bạn chưa lưu công thức nào. Hãy khám phá và nhấn lưu món bạn thích!",
      uploaded: "Bạn chưa đăng tải công thức nào.",
      history: "Lịch sử xem còn trống."
    }[kind];

    if (kind === "history") {
      const bar = document.createElement("div");
      bar.className = "u-toolbar";
      bar.innerHTML = '<button type="button" class="u-btn u-btn--danger" data-act="clear-history">Xóa lịch sử</button>';
      heading.insertAdjacentElement("afterend", bar);
      clearBtn = $("button", bar);
    }
    if (kind === "uploaded") {
      const bar2 = document.createElement("div");
      bar2.className = "u-toolbar";
      bar2.innerHTML = '<a class="u-btn" href="/pages/upload.html">+ Đăng công thức mới</a>';
      heading.insertAdjacentElement("afterend", bar2);
    }

    /**
     * Tải một trang dữ liệu từ `/me/<kind>`.
     * Nếu vừa xóa mục cuối cùng của trang cuối khiến `page > response.pages`, tự lùi về trang cuối hợp lệ.
     * @param {number} pageNumber Số trang cần tải.
     */
    function load(pageNumber) {
      page = Math.max(1, pageNumber || 1);
      list.setAttribute("aria-busy", "true");
      nomNom.data.get("/me/" + kind, { page: page, limit: PAGE_SIZE }).then(function (response) {
        if (response.pages && page > response.pages) { return load(response.pages); }
        const items = response.items || [];
        if (!items.length) {
          emptyMsg(list, emptyText);
          pager.hidden = true;
          if (clearBtn) clearBtn.hidden = true;
        } else {
          list.innerHTML = items.map(function (recipe) { return cardHtml(recipe, action); }).join("");
          fixImgs(list);
          if (clearBtn) clearBtn.hidden = false;
          renderPager(pager, response.pages || 1, response.page || page, function (pageNumber) {
            load(pageNumber);
            window.scrollTo({ top: 0, behavior: "smooth" });
          });
        }
      }).catch(function (err) {
        emptyMsg(list, err.message);
      }).then(function () { list.removeAttribute("aria-busy"); });
    }

    // Ủy quyền sự kiện trên `document` để xử lý mọi nút `[data-act]` (bỏ lưu, xóa, sửa nhanh, xóa lịch sử) dù thẻ được vẽ lại
    document.addEventListener("click", function (e) {
      const b = e.target.closest("[data-act]");
      if (!b) return;
      const act = b.dataset.act, recipeId = b.dataset.id;
      if (act === "unsave") {
        b.disabled = true;
        nomNom.data.del("/recipes/" + encodeURIComponent(recipeId) + "/save").then(function () { load(page); })
          .catch(function (err) { b.disabled = false; alert(err.message); });
      } else if (act === "delete") {
        if (!confirm("Xóa công thức này? Thao tác không thể hoàn tác.")) return;
        b.disabled = true;
        nomNom.data.del("/recipes/" + encodeURIComponent(recipeId)).then(function () { load(page); })
          .catch(function (err) { b.disabled = false; alert(err.message); });
      } else if (act === "edit") {
        // Truyền `history: 0` để việc mở hộp thoại chỉnh sửa không tự ghi nhận vào Lịch sử xem
        nomNom.data.get("/recipes/" + encodeURIComponent(recipeId), { history: 0 }).then(function (recipe) {
          openEditor({ title: "Cập nhật công thức", fields: [
            { name: "name", label: "Tên món", value: recipe.name || recipe.title },
            { name: "description", label: "Mô tả", type: "textarea", value: recipe.description || "" },
            { name: "time", label: "Tổng thời gian (phút)", type: "number", value: recipe.time || "" },
            { name: "servings", label: "Khẩu phần (người)", type: "number", value: recipe.baseServings || recipe.servings || "" }],
            onSubmit: function (formValues) {
              const body = { name: formValues.name.trim(), description: formValues.description.trim() };
              if (String(formValues.time).trim() !== "") body.time = Number(formValues.time);
              if (String(formValues.servings).trim() !== "") body.servings = Number(formValues.servings);
              return nomNom.data.patch("/recipes/" + encodeURIComponent(recipeId), body).then(function () { load(page); });
            } });
        }).catch(function (err) { alert(err.message); });
      } else if (act === "clear-history") {
        if (!confirm("Xóa toàn bộ lịch sử xem?")) return;
        nomNom.data.del("/me/history").then(function () { load(1); }).catch(function (err) { alert(err.message); });
      }
    });
    load(1);
  }

  /* ===== Trang Đánh giá ===== */

  /**
   * Ủy quyền sự kiện cho nút Thích và Xóa trên danh sách thẻ đánh giá.
   * @param {HTMLElement} list Phần tử danh sách chứa các thẻ đánh giá.
   * @param {Function} reload Hàm tải lại danh sách sau khi xóa đánh giá.
   */
  function bindReviewActions(list, reload) {
    list.addEventListener("click", function (e) {
      const b = e.target.closest("[data-act]");
      if (!b) return;
      const reviewId = b.dataset.id;
      if (b.dataset.act === "like") {
        nomNom.data.post("/reviews/" + encodeURIComponent(reviewId) + "/like").then(function (response) {
          b.setAttribute("aria-pressed", response.liked ? "true" : "false");
          $(".cmt__like-count", b).textContent = response.likes;
        }).catch(function (err) { alert(err.message); });
      } else if (b.dataset.act === "del-review") {
        if (!confirm("Xóa đánh giá này?")) return;
        nomNom.data.del("/reviews/" + encodeURIComponent(reviewId)).then(reload).catch(function (err) { alert(err.message); });
      }
    });
  }

  /** Khởi tạo trang Đánh giá (`/pages/account/reviewed.html`): tải `/me/reviews` và gắn thao tác thích/xóa. */
  function initReviewed() {
    const list = $("[data-list]");

    /** Tải và kết xuất toàn bộ đánh giá do người dùng hiện tại đã viết. */
    function load() {
      nomNom.data.get("/me/reviews").then(function (response) {
        const items = response.items || [];
        if (!items.length) emptyMsg(list, "Bạn chưa đánh giá công thức nào.");
        else list.innerHTML = items.map(function (review) { return reviewHtml(review, "full"); }).join("");
      }).catch(function (err) { emptyMsg(list, err.message); });
    }
    bindReviewActions(list, load);
    load();
  }

  /* ===== Trang Tổng quan và hồ sơ người dùng ===== */

  /**
   * Khởi tạo trang Tổng quan (`/pages/account/overview.html`): ánh xạ 4 khối `[data-list]` theo `aria-labelledby`,
   * gọi `/me/overview` và `/me/history?limit=4` để điền tóm tắt số lượng cùng các mục gần đây, rồi gắn khối cài đặt tài khoản.
   */
  function initOverview() {
    const lists = {};
    $$("[data-list]").forEach(function (listElement) {
      const sec = listElement.closest("section");
      const sectionId = (sec && sec.getAttribute("aria-labelledby")) || "";
      lists[sectionId.replace("h-", "")] = listElement;
    });

    /**
     * Kết xuất danh sách thẻ công thức cho một khối tóm tắt trên trang Tổng quan.
     * @param {string} key Khóa khối (`"saved"`, `"uploaded"`, `"history"`).
     * @param {Array<Object>} items Danh sách công thức gần đây.
     * @param {string} text Thông báo hiển thị nếu danh sách rỗng.
     */
    function cards(key, items, text) {
      const listElement = lists[key];
      if (!listElement) return;
      if (!items || !items.length) return emptyMsg(listElement, text);
      listElement.innerHTML = items.map(function (recipe) { return cardHtml(recipe, null); }).join("");
      fixImgs(listElement);
    }

    /** Tải dữ liệu tổng quan, lịch sử xem gần đây và gắn bộ đếm `(N)` cạnh tiêu đề từng mục (chỉ gắn 1 lần). */
    function load() {
      nomNom.data.get("/me/overview").then(function (overview) {
        cards("saved", overview.recentSaved, "Bạn chưa lưu công thức nào.");
        cards("uploaded", overview.recentUploaded, "Bạn chưa đăng tải công thức nào.");
        nomNom.data.get("/me/history", { limit: 4 }).then(function (historyResponse) {
          cards("history", historyResponse.items, "Lịch sử xem còn trống.");
        }).catch(function () { emptyMsg(lists.history, "Lịch sử xem còn trống."); });
        if (lists.reviews) {
          if (!overview.recentReviews || !overview.recentReviews.length) emptyMsg(lists.reviews, "Bạn chưa đánh giá công thức nào.");
          else lists.reviews.innerHTML = overview.recentReviews.map(function (review) { return reviewHtml(review, "brief"); }).join("");
        }
        const counts = overview.counts || {};
        ["saved", "uploaded", "reviews", "history"].forEach(function (k) {
          const heading = $("#h-" + k);
          if (heading && counts[k] != null && !heading.dataset.counted) {
            heading.dataset.counted = "1";
            heading.insertAdjacentHTML("beforeend", ' <small class="u-count">(' + esc(counts[k]) + ")</small>");
          }
        });
      }).catch(function (err) {
        Object.keys(lists).forEach(function (k) { emptyMsg(lists[k], err.message); });
      });
    }
    if (lists.reviews) bindReviewActions(lists.reviews, load);
    load();
    initAccountBox();
  }

  /**
   * Điền tên hiển thị, ảnh đại diện, ảnh bìa và bảng thông tin tài khoản.
   * Với tài khoản Google (`authProvider === "google"`), vô hiệu hóa dòng Email và Mật khẩu vì Google quản lý trực tiếp.
   * @param {Object} user Đối tượng người dùng hiện tại từ `NomNomAuth`.
   */
  function renderProfile(user) {
    const name = $(".profile-banner__name");
    if (name) name.textContent = user.username;
    const avatarImage = $(".avatar__img");
    if (avatarImage && user.avatar) avatarImage.src = user.avatar;
    const coverImage = $(".profile-banner__bg img");
    if (coverImage && user.cover) coverImage.src = user.cover;
    const googleUser = user.authProvider === "google";
    const vals = [user.email, user.username, googleUser ? "Đăng nhập bằng Google" : "••••••••"];
    $$(".acc-row__value").forEach(function (a, i) {
      const valueSpan = $("span", a);
      if (valueSpan && vals[i] != null) valueSpan.textContent = vals[i];
      if (googleUser && (i === 0 || i === 2)) {
        a.setAttribute("aria-disabled", "true");
        a.setAttribute("tabindex", "-1");
        a.title = "Email và mật khẩu được quản lý tại Google.";
      } else {
        a.removeAttribute("aria-disabled");
        a.removeAttribute("tabindex");
        a.removeAttribute("title");
      }
    });
  }

  /* ===== Đổi ảnh đại diện và ảnh bìa ===== */

  /**
   * Mở hộp chọn tệp ảnh, kiểm tra dung lượng (tối đa 8 MB), cắt/thu nhỏ trên `<canvas>`
   * (ảnh đại diện cắt vuông giữa 256×256 px; ảnh bìa thu nhỏ giữ tỉ lệ vừa khung 1400×600 px),
   * xuất JPEG chất lượng 0.82 và lưu qua `PATCH /me`.
   * @param {"avatar"|"cover"} kind Trường ảnh cần cập nhật trong hồ sơ.
   */
  function pickImage(kind) {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/png,image/jpeg,image/webp";
    input.onchange = function () {
      const file = input.files && input.files[0];
      if (!file) return;
      if (file.size > 8 * 1024 * 1024) { alert("Ảnh quá lớn (tối đa 8 MB)."); return; }
      const reader = new FileReader();
      reader.onload = function () {
        const img = new Image();
        img.onload = function () {
          const canvas = document.createElement("canvas"), context = canvas.getContext("2d");
          // Avatar: cắt hình vuông chính giữa ảnh rồi thu về 256×256; Cover: giữ nguyên tỉ lệ, không phóng to ảnh nhỏ (`k <= 1`)
          if (kind === "avatar") {
            const side = Math.min(img.width, img.height);
            canvas.width = canvas.height = 256;
            context.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 256, 256);
          } else {
            const k = Math.min(1, 1400 / img.width, 600 / img.height);
            canvas.width = Math.round(img.width * k); canvas.height = Math.round(img.height * k);
            context.drawImage(img, 0, 0, canvas.width, canvas.height);
          }
          const body = {};
          body[kind] = canvas.toDataURL("image/jpeg", 0.82);
          nomNom.data.patch("/me", body).then(function (response) {
            if (response && response.user) { window.NomNomAuth && NomNomAuth.refresh(response.user); renderProfile(response.user); }
          }).catch(function (err) { alert((err && err.message) || "Không đổi được ảnh. Hãy thử ảnh khác."); });
        };
        img.onerror = function () { alert("Không đọc được ảnh này."); };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    };
    input.click();
  }

  /** Gắn nút kích hoạt đổi ảnh đại diện (hỗ trợ cả bàn phím Enter/Space) và thêm nút "Đổi ảnh bìa" trên banner hồ sơ. */
  (function initImagePickers() {
    const badge = $(".avatar__badge");
    if (badge) {
      badge.setAttribute("role", "button"); badge.setAttribute("tabindex", "0"); badge.setAttribute("title", "Đổi ảnh đại diện");
      badge.addEventListener("click", function () { pickImage("avatar"); });
      badge.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pickImage("avatar"); } });
    }
    const banner = $(".profile-banner");
    if (banner) {
      const b = document.createElement("button");
      b.type = "button"; b.className = "profile-banner__cover-btn"; b.textContent = "Đổi ảnh bìa";
      b.addEventListener("click", function () { pickImage("cover"); });
      banner.appendChild(b);
    }
  })();

  /* ===== Hộp thoại chỉnh sửa và xóa tài khoản ===== */

  let dlg;

  /**
   * Tạo lười (lazy-init) một phần tử `<dialog>` dùng chung cho mọi thao tác chỉnh sửa
   * (đổi email, tên đăng nhập, mật khẩu, sửa nhanh công thức, xóa tài khoản).
   * @returns {HTMLDialogElement} Phần tử hộp thoại dùng chung.
   */
  function ensureDialog() {
    if (dlg) return dlg;
    dlg = document.createElement("dialog");
    dlg.className = "acc-dialog";
    dlg.innerHTML = '<form class="acc-dialog__form" novalidate>' +
      '<h3 class="acc-dialog__title"></h3><div class="acc-dialog__fields"></div>' +
      '<p class="acc-dialog__error" role="alert" hidden></p>' +
      '<div class="acc-dialog__btns"><button type="button" class="u-btn" data-cancel>Hủy</button>' +
      '<button type="submit" class="u-btn u-btn--primary">Lưu</button></div></form>';
    document.body.appendChild(dlg);
    $("[data-cancel]", dlg).addEventListener("click", function () { dlg.close(); });
    return dlg;
  }

  /**
   * Mở hộp thoại chỉnh sửa theo cấu hình trường đầu vào và hàm gửi `opts.onSubmit`.
   * Khi `onSubmit` trả về lỗi có thuộc tính `field`, tự động đưa focus về đúng ô bị lỗi.
   * @param {Object} opts Cấu hình hộp thoại (`title`, `fields`, `submit`, `danger`, `onSubmit`).
   */
  function openEditor(opts) {
    const dialog = ensureDialog();
    const form = $("form", dialog), errEl = $(".acc-dialog__error", dialog), submit = $("[type=submit]", dialog);
    $(".acc-dialog__title", dialog).textContent = opts.title;
    $(".acc-dialog__fields", dialog).innerHTML = opts.fields.map(function (field) {
      // Hỗ trợ ô nhập nhiều dòng (`textarea`) cho trường Mô tả công thức
      if (field.type === "textarea") return '<label class="acc-dialog__label">' + esc(field.label) + '<textarea class="acc-dialog__input acc-dialog__textarea" name="' +
        esc(field.name) + '" rows="5" maxlength="5000">' + esc(field.value || "") + '</textarea></label>';
      return '<label class="acc-dialog__label">' + esc(field.label) + '<input class="acc-dialog__input" name="' + esc(field.name) +
        '" type="' + (field.type || "text") + '" value="' + esc(field.value || "") + '" autocomplete="' + (field.ac || "off") + '"></label>';
    }).join("");
    submit.textContent = opts.submit || "Lưu";
    submit.classList.toggle("u-btn--danger", !!opts.danger);
    errEl.hidden = true;
    form.onsubmit = function (e) {
      e.preventDefault();
      const data = {};
      opts.fields.forEach(function (field) { data[field.name] = form.elements[field.name].value; });
      errEl.hidden = true;
      submit.disabled = true;
      Promise.resolve().then(function () { return opts.onSubmit(data); }).then(function () { dialog.close(); }).catch(function (err) {
        errEl.textContent = (err && err.message) || "Có lỗi xảy ra.";
        errEl.hidden = false;
        const inp = err && err.field && form.elements[err.field];
        if (inp) inp.focus();
      }).then(function () { submit.disabled = false; });
    };
    dialog.showModal();
    form.elements[opts.fields[0].name].focus();
  }

  /**
   * Gắn sự kiện mở hộp thoại đổi Email, Tên đăng nhập, Mật khẩu và Xóa tài khoản trên trang Tổng quan.
   * Tài khoản mật khẩu bắt buộc xác nhận `currentPassword`; tài khoản Google chỉ đổi tên đăng nhập
   * và xác nhận xóa dữ liệu cục bộ bằng cách nhập lại đúng `username`.
   */
  function initAccountBox() {
    const auth = window.NomNomAuth;

    /** Gửi `PATCH /me` rồi đồng bộ lại phiên `NomNomAuth` và giao diện hồ sơ. */
    function patch(body) {
      return nomNom.data.patch("/me", body).then(function (response) {
        if (response && response.user) { auth.refresh(response.user); renderProfile(response.user); }
      });
    }

    const defs = [
      function () {
        openEditor({ title: "Đổi email", fields: [
          { name: "email", label: "Email mới", type: "email", value: auth.user.email, ac: "email" },
          { name: "currentPassword", label: "Mật khẩu hiện tại", type: "password", ac: "current-password" }],
          onSubmit: function (formValues) { return patch({ email: formValues.email.trim(), currentPassword: formValues.currentPassword }); } });
      },
      function () {
        if (auth.user.authProvider === "google") {
          openEditor({ title: "Đổi tên đăng nhập", fields: [
            { name: "username", label: "Tên đăng nhập mới (3–24 ký tự a-z, 0-9, _ .)", value: auth.user.username, ac: "username" }],
            onSubmit: function (formValues) { return patch({ username: formValues.username.trim().toLowerCase() }); } });
          return;
        }
        openEditor({ title: "Đổi tên đăng nhập", fields: [
          { name: "username", label: "Tên đăng nhập mới (3–24 ký tự a-z, 0-9, _ .)", value: auth.user.username, ac: "username" },
          { name: "currentPassword", label: "Mật khẩu hiện tại", type: "password", ac: "current-password" }],
          onSubmit: function (formValues) { return patch({ username: formValues.username.trim().toLowerCase(), currentPassword: formValues.currentPassword }); } });
      },
      function () {
        openEditor({ title: "Đổi mật khẩu", fields: [
          { name: "currentPassword", label: "Mật khẩu hiện tại", type: "password", ac: "current-password" },
          { name: "newPassword", label: "Mật khẩu mới (tối thiểu 6 ký tự)", type: "password", ac: "new-password" },
          { name: "confirm", label: "Nhập lại mật khẩu mới", type: "password", ac: "new-password" }],
          onSubmit: function (formValues) {
            if (formValues.newPassword.length < 6) return Promise.reject({ message: "Mật khẩu mới cần ít nhất 6 ký tự.", field: "newPassword" });
            if (formValues.newPassword !== formValues.confirm) return Promise.reject({ message: "Mật khẩu xác nhận chưa trùng khớp.", field: "confirm" });
            return patch({ newPassword: formValues.newPassword, currentPassword: formValues.currentPassword });
          } });
      }
    ];
    $$(".acc-row__value").forEach(function (a, i) {
      if (!defs[i]) return;
      a.addEventListener("click", function (e) {
        e.preventDefault();
        if (auth.user.authProvider === "google" && (i === 0 || i === 2)) return;
        defs[i]();
      });
    });
    const del = $('[data-action="delete-account"]');
    if (del) del.addEventListener("click", function (e) {
      e.preventDefault();
      if (auth.user.authProvider === "google") {
        openEditor({ title: "Xóa dữ liệu NomNom", submit: "Xóa vĩnh viễn", danger: true, fields: [
          { name: "confirmation", label: 'Nhập "' + auth.user.username + '" để xóa dữ liệu NomNom trên trình duyệt này. Tài khoản Google vẫn được giữ nguyên.' }],
          onSubmit: function (formValues) {
            return nomNom.data.del("/me", { confirmation: formValues.confirmation }).then(function () { return auth.logout(); });
          } });
        return;
      }
      openEditor({ title: "Xóa tài khoản", submit: "Xóa vĩnh viễn", danger: true, fields: [
        { name: "password", label: "Nhập mật khẩu để xác nhận. Thao tác không thể hoàn tác.", type: "password", ac: "current-password" }],
        onSubmit: function (formValues) {
          return nomNom.data.del("/me", { password: formValues.password }).then(function () { return auth.logout(); });
        } });
    });
  }

  /* ===== Khởi tạo trang (yêu cầu đăng nhập) ===== */

  /**
   * Chờ `/components/auth/auth.js` xác định phiên đăng nhập; chuyển khách về trang chủ kèm `?login=1&next=...`
   * để quay lại đúng trang sau khi đăng nhập, còn thành viên sẽ được tải dữ liệu theo trang hiện tại.
   */
  function start() {
    const auth = window.NomNomAuth;
    if (!auth) return;
    auth.ready.then(function (user) {
      if (!user) {
        location.replace("/?login=1&next=" + encodeURIComponent(location.pathname + location.search));
        return;
      }
      renderProfile(user);
      if (file === "saved.html") initList("saved");
      else if (file === "uploaded.html") initList("uploaded");
      else if (file === "history.html") initList("history");
      else if (file === "reviewed.html") initReviewed();
      else initOverview();
    });
  }
  if (document.readyState !== "complete") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
