/**
 * Bộ điều khiển trang Chi tiết công thức (`/pages/recipe.html?id=...`).
 *
 * Phụ thuộc:
 * - `/services/store.js` & `/services/data.js` (`NomNom.data`, `NomNom.esc`, `NomNom.money`, `NomNom.minutes`, `NomNom.recipeUrl`)
 * - `/components/auth/auth.js` (`NomNomAuth`: `user`, `requireLogin`, sự kiện `nomnom:auth-change`)
 * - `/styles/pages/recipe.css` (bao gồm quy tắc `@media print` cho tính năng in công thức)
 *
 * Luồng chính:
 * 1. Đọc `?id=` trên URL, tải công thức từ `/recipes/:id`, danh mục nguyên liệu `/ingredients` và `/categories`.
 * 2. Chuẩn hóa dữ liệu giữa hai nguồn (công thức mẫu trong `/data/db.json` và công thức người dùng đăng tải).
 * 3. Kết xuất liên kết dữ liệu `data-bind`, thư viện ảnh, nguyên liệu, các bước, dinh dưỡng, món tương tự,
 *    nhãn xác thực và nguồn cải tiến (fork).
 * 4. Khởi tạo bộ đổi khẩu phần, mục lục Scrollspy, nút Lưu (optimistic UI), In/Chia sẻ và khu vực Bình luận/Đánh giá.
 */

/* ===== Hằng số cấu hình ===== */

const SCROLLSPY_OFFSET = 140;
const FALLBACK_AVATAR = "/images/avatar.jpg";

const NUTRITION_LABELS = {
    servings: "Khẩu phần",
    calories: "Calories",
    carbs: "Carbohydrates",
    protein: "Protein",
    fat: "Fat",
    sodium: "Sodium",
    fiber: "Fiber"
};

/* ===== Hàm tiện ích chung ===== */

/** Thoát ký tự đặc biệt HTML qua `NomNom.esc` để chống XSS trước khi ghép chuỗi HTML. */
const escapeHtml = value => window.NomNom.esc(value);

/**
 * Truy cập thuộc tính lồng nhau theo đường dẫn phân cách bởi dấu chấm (vd. `"author.name"`).
 * @param {Object} obj Đối tượng nguồn.
 * @param {string} path Đường dẫn khóa dạng `"a.b.c"`.
 * @returns {*} Giá trị tại đường dẫn hoặc `undefined` nếu thiếu nhánh trung gian.
 */
function getValue(obj, path) {
    let current = obj;
    const keys = path.split(".");
    for (let i = 0; i < keys.length; i++) {
        if (current == null) return undefined;
        current = current[keys[i]];
    }
    return current;
}

/** Chuyển chữ cái đầu tiên của chuỗi sang chữ thường để hiển thị tự nhiên sau định lượng (vd. `"300g thịt bò"`). */
function lowercaseFirst(text) {
    return text.charAt(0).toLowerCase() + text.slice(1);
}

/**
 * Chuẩn hóa đường dẫn ảnh của công thức: giữ nguyên URL tuyệt đối (`http(s):`, `data:`, `/`),
 * còn đường dẫn tương đối kiểu cũ (`"images/x.jpg"`) được quy về `/images/recipes/<recipeId>/...`.
 * @param {string} recipeId Mã công thức.
 * @param {string} path Đường dẫn ảnh gốc trong dữ liệu.
 * @returns {string} Đường dẫn ảnh sẵn sàng gắn vào `src`.
 */
function imageUrl(recipeId, path) {
    if (!path) return "";
    path = String(path);
    if (/^(https?:|data:|\/)/i.test(path)) return path;
    return `/images/recipes/${encodeURIComponent(recipeId)}/${path.replace(/^images\//, "")}`;
}

/**
 * Hiển thị thông báo nổi ngắn (toast) ở góc màn hình trong 2,6 giây (lưu công thức, sao chép link, xóa đánh giá...).
 * @param {string} message Nội dung thông báo.
 */
function toast(message) {
    let toastElement = document.getElementById("recipe-toast");
    if (!toastElement) {
        toastElement = document.createElement("div");
        toastElement.id = "recipe-toast";
        toastElement.className = "recipe-toast";
        toastElement.setAttribute("role", "status");
        document.body.appendChild(toastElement);
    }
    toastElement.textContent = message;
    toastElement.classList.add("is-visible");
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => toastElement.classList.remove("is-visible"), 2600);
}

/** Trả về người dùng đang đăng nhập từ `/components/auth/auth.js`, hoặc `null` nếu là khách. */
function currentUser() {
    return (window.NomNomAuth && window.NomNomAuth.user) || null;
}

/**
 * Yêu cầu đăng nhập qua `NomNomAuth.requireLogin()` trước khi thực hiện thao tác thành viên (lưu, đánh giá, thích).
 * Nếu người dùng là khách, popup đăng nhập sẽ mở ra và Promise chỉ giải quyết khi đăng nhập thành công.
 * @returns {Promise<Object>} Promise trả về đối tượng người dùng sau khi đăng nhập.
 */
function requireLogin() {
    if (window.NomNomAuth && typeof window.NomNomAuth.requireLogin === "function") {
        return window.NomNomAuth.requireLogin();
    }
    return Promise.reject(new Error("Chức năng đăng nhập chưa sẵn sàng."));
}

/* ===== Định dạng số lượng, đơn vị và giá tiền ===== */

/**
 * Làm tròn định lượng nguyên liệu sau khi nhân theo tỉ lệ khẩu phần:
 * đơn vị đếm (`count`: quả, củ...) làm tròn nguyên ≥ 1; giá trị ≥ 10 làm tròn nguyên; nhỏ hơn 10 giữ 1 chữ số thập phân.
 * @param {number} qty Số lượng sau quy đổi.
 * @param {string} unit Tên đơn vị đo.
 * @param {Object} units Bảng thông tin đơn vị từ `/ingredients`.
 * @returns {number} Số lượng đã làm tròn đẹp để hiển thị.
 */
function roundQty(qty, unit, units) {
    if (units[unit]?.dimension === "count") return Math.max(1, Math.round(qty));
    if (qty >= 10) return Math.round(qty);
    return Math.round(qty * 10) / 10;
}

/**
 * Ghép số lượng đã làm tròn với đơn vị: đơn vị viết gọn (`compact`: `g`, `ml`, `kg`) nối liền (`"300g"`),
 * các đơn vị khác chèn dấu cách (`"2 quả"`).
 * @param {number} qty Số lượng gốc hoặc sau quy đổi.
 * @param {string} unit Tên đơn vị.
 * @param {Object} units Bảng thông tin đơn vị.
 * @returns {string} Chuỗi định lượng đã định dạng.
 */
function formatAmount(qty, unit, units) {
    const value = roundQty(qty, unit, units);
    return units[unit]?.compact ? `${value}${unit}` : `${value} ${unit}`;
}

/** Định dạng số tiền sang chuẩn Việt Nam kèm hậu tố `đ` (vd. `"55.000đ"`). */
function formatPrice(value) {
    return `${new Intl.NumberFormat("vi-VN").format(Math.round(value))}đ`;
}

/* ===== Hiển thị trạng thái lỗi ===== */

/**
 * Thay toàn bộ bố cục `.recipe-layout` bằng khối thông báo lỗi (404 hoặc lỗi tải) kèm nút điều hướng về Danh mục/Trang chủ.
 * @param {string} title Tiêu đề lỗi.
 * @param {string} message Mô tả chi tiết cho người dùng.
 */
function showRecipeError(title, message) {
    document.querySelector(".recipe-layout").innerHTML = `
        <article class="recipe-article recipe-state">
            <h1 id="recipe-title">${escapeHtml(title)}</h1>
            <p class="recipe-description">${escapeHtml(message)}</p>
            <p class="recipe-state__links">
                <a href="/pages/category.html" class="view-more-button">XEM DANH MỤC</a>
                <a href="/" class="view-more-button">VỀ TRANG CHỦ</a>
            </p>
        </article>`;
}

/* ===== Chuẩn hóa dữ liệu công thức ===== */

/** Ép một giá trị đơn hoặc mảng về dạng mảng thống nhất (`null`/rỗng trả về `[]`). */
function asArray(value) {
    if (Array.isArray(value)) return value;
    if (value == null || value === "") return [];
    return [value];
}

/** Định dạng chuỗi ngày ISO thành `"dd/mm/yyyy"`. */
function formatDate(iso) {
    const date = new Date(iso);
    if (isNaN(date)) return "";
    return `${String(date.getDate()).padStart(2, "0")}/${String(date.getMonth() + 1).padStart(2, "0")}/${date.getFullYear()}`;
}

/** Ghép chuỗi chi phí dạng `"<tổng> | <giá/phần> / phần"`. */
function costTextOf(total, perServing) {
    return `${formatPrice(total)} | ${formatPrice(perServing)} / phần`;
}

/**
 * Chuẩn hóa đối tượng công thức từ cả 2 cấu trúc dữ liệu (công thức mẫu trong `/data/db.json`
 * và công thức người dùng đăng tải qua `/pages/upload.html`) về một lược đồ duy nhất cho tầng giao diện.
 * @param {Object} raw Dữ liệu công thức thô trả về từ `/recipes/:id`.
 * @param {string} recipeId Mã công thức từ query string.
 * @returns {Object} Công thức đã chuẩn hóa đầy đủ trường hiển thị.
 */
function normalizeRecipe(raw, recipeId) {
    const num = rawValue => { const parsed = Number(rawValue); return Number.isFinite(parsed) ? parsed : 0; };
    const title = raw.title || raw.name || "Công thức";
    const baseServings = Math.max(1, num(raw.baseServings || raw.servings) || 1);
    const prepTime = num(raw.prepTime);
    let cookTime = num(raw.cookTime);
    if (!prepTime && !cookTime && raw.time) cookTime = num(raw.time);
    // Lấy `price` (giá/phần) làm chuẩn khớp với thẻ món ở trang danh sách; chỉ chia từ `costTotal` khi thiếu `price`
    const pricePerServing = num(raw.price) || (num(raw.costTotal) ? num(raw.costTotal) / baseServings : 0);
    const costTotal = pricePerServing * baseServings;

    let gallery = asArray(raw.gallery).filter(Boolean);
    if (!gallery.length) gallery = asArray(raw.image || raw.mainImage).filter(Boolean);
    gallery = gallery.map(img => imageUrl(recipeId, typeof img === "object" ? img.src : img));

    const ingredients = asArray(raw.ingredients).map(item => {
        if (typeof item === "string") return { name: item, qty: null, unit: "" };
        const qtyRaw = item.qty ?? item.quantity;
        const qty = qtyRaw === "" || qtyRaw == null ? null : Number(qtyRaw);
        return { ...item, qty: Number.isFinite(qty) ? qty : null, unit: item.unit || "" };
    });

    const steps = asArray(raw.steps).map(step => {
        if (typeof step === "string") return { text: [step], images: [] };
        const text = asArray(step.text).map(String).filter(line => line.trim());
        const images = asArray(step.images ?? step.image).filter(Boolean);
        return { text, images };
    });

    let quickSteps = asArray(raw.quickSteps).map(String).filter(line => line.trim());
    if (!quickSteps.length) quickSteps = steps.map(step => step.text[0]).filter(Boolean);

    const author = raw.author;
    const authorName = author && typeof author === "object" ? author.username : (author || "");

    const rating = num(raw.rating ?? raw.ratingScore);
    const ratingCount = num(raw.ratingCount ?? raw.reviewCount);

    return {
        ...raw,
        id: raw.id || recipeId,
        title,
        category: raw.category || "",
        subcategory: raw.subcategory || "",
        author: authorName || "NomNom",
        uploaded: raw.createdAt ? formatDate(raw.createdAt) : (raw.uploaded || ""),
        description: raw.description || raw.summary || "",
        prepTime,
        cookTime,
        totalTime: prepTime + cookTime,
        baseServings,
        costTotal,
        pricePerServing,
        costText: costTotal ? costTextOf(costTotal, pricePerServing) : "",
        gallery,
        ingredients,
        steps,
        quickSteps,
        nutrition: raw.nutrition && typeof raw.nutrition === "object" ? raw.nutrition : {},
        ratingScore: rating,
        reviewCount: ratingCount,
        ratingText: `${rating.toFixed(1)} | ${ratingCount} Reviews`,
        featuredReview: raw.featuredReview || { rating: 0, text: "", author: "" },
        saved: !!raw.saved
    };
}

/* ===== Gắn dữ liệu tự động (data-bind) ===== */

/**
 * Tạo chuỗi HTML hiển thị 5 ngôi sao (sao sáng `.star-on` và sao tối `.star-off`) theo điểm làm tròn.
 * @param {number} score Điểm đánh giá từ 0 đến 5.
 * @returns {string} Chuỗi HTML của dãy sao.
 */
function starsHtml(score) {
    const filled = Math.max(0, Math.min(5, Math.round(score)));
    return `<span class="star-on">${"★".repeat(filled)}</span><span class="star-off">${"★".repeat(5 - filled)}</span>`;
}

/**
 * Tự động đổ dữ liệu công thức vào các phần tử HTML khai báo `[data-bind]`, `[data-bind-value]` và `[data-stars]`,
 * đồng thời ẩn các khối phụ không có dữ liệu (danh mục con, chi phí, nhận xét nổi bật, ngày đăng).
 * @param {Object} recipe Công thức đã chuẩn hóa.
 */
function renderBindings(recipe) {
    document.querySelectorAll("[data-bind]").forEach(element => {
        const value = getValue(recipe, element.dataset.bind);
        if (value !== undefined) element.textContent = value;
    });

    document.querySelectorAll("[data-bind-value]").forEach(element => {
        const value = getValue(recipe, element.dataset.bindValue);
        if (value !== undefined) element.value = value;
    });

    document.querySelectorAll("[data-stars]").forEach(element => {
        const value = getValue(recipe, element.dataset.stars);
        if (value !== undefined) element.innerHTML = starsHtml(value);
    });

    // Ẩn các vùng siêu dữ liệu không có nội dung để tránh dòng trống trên giao diện
    const sub = document.querySelector('.breadcrumb [data-bind="subcategory"]');
    if (sub && !recipe.subcategory) {
        sub.previousElementSibling?.remove();
        sub.remove();
    }
    if (!recipe.costText) document.querySelectorAll(".recipe-meta .meta-line:nth-child(2), .card__cost").forEach(element => { element.hidden = true; });
    if (!recipe.featuredReview.text) document.querySelector(".featured-review")?.setAttribute("hidden", "");
    if (!recipe.uploaded) document.querySelector(".upload-date")?.setAttribute("hidden", "");
}

/**
 * Cập nhật đồng bộ điểm sao trung bình và tổng số đánh giá trên đầu trang sau khi đăng/cập nhật/xóa đánh giá.
 * @param {Object} recipe Đối tượng công thức đang xem.
 * @param {number} average Điểm trung bình mới.
 * @param {number} count Tổng số lượt đánh giá mới.
 */
function updateRatingDisplay(recipe, average, count) {
    recipe.ratingScore = average;
    recipe.reviewCount = count;
    recipe.ratingText = `${Number(average).toFixed(1)} | ${count} Reviews`;
    document.querySelectorAll("[data-stars='ratingScore']").forEach(element => { element.innerHTML = starsHtml(average); });
    document.querySelectorAll("[data-bind='ratingText']").forEach(element => { element.textContent = recipe.ratingText; });
    // Lưu ý: bộ đếm "BÌNH LUẬN" (`#review-count`) do `initReviews().render()` cập nhật theo số bình luận hiển thị thực tế
}

/* ===== Kết xuất thư viện ảnh, nguyên liệu, các bước, dinh dưỡng và món tương tự ===== */

/**
 * Kết xuất thư viện ảnh món ăn gồm ảnh chính, dải ảnh thu nhỏ (ẩn nếu chỉ có 1 ảnh) và ảnh thẻ tóm tắt,
 * đồng thời gắn sự kiện bấm ảnh thu nhỏ để đổi ảnh chính.
 * @param {Object} recipe Công thức đã chuẩn hóa.
 */
function renderGallery(recipe) {
    const container = document.getElementById("gallery-thumbs");
    const mainImage = document.querySelector(".gallery-main");
    const cardImage = document.querySelector(".card__image");
    if (!container || !mainImage || !cardImage) return;

    if (!recipe.gallery.length) {
        document.querySelector(".recipe-gallery")?.setAttribute("hidden", "");
        cardImage.hidden = true;
        return;
    }

    container.innerHTML = recipe.gallery
        .map((image, i) => `<img loading="lazy" decoding="async" src="${escapeHtml(image)}" alt="Ảnh ${i + 1}" class="gallery-thumb" />`)
        .join("");
    if (recipe.gallery.length < 2) container.hidden = true;

    const showImage = thumb => {
        mainImage.src = thumb.src;
        mainImage.alt = `${recipe.title} - ${thumb.alt}`;
    };

    container.addEventListener("click", event => {
        const thumb = event.target.closest(".gallery-thumb");
        if (thumb) showImage(thumb);
    });

    const firstThumb = container.querySelector(".gallery-thumb");
    if (firstThumb) {
        showImage(firstThumb);
        cardImage.src = firstThumb.src;
        cardImage.alt = recipe.title;
    }
}

/**
 * Tạo thẻ `<span>` cho một dòng nguyên liệu, lưu định lượng gốc vào `data-qty` (hoặc `data-min`/`data-max` cho khoảng)
 * để `initServingsScaler()` luôn tính lại từ số gốc mà không bị sai số làm tròn tích lũy.
 * @param {Object} item Mục nguyên liệu đã chuẩn hóa.
 * @param {string} name Tên nguyên liệu hiển thị.
 * @param {Object} units Bảng đơn vị đo.
 * @returns {string} Chuỗi HTML thẻ `<span>`.
 */
function ingredientSpan(item, name, units) {
    const displayName = item.note ? `${name} (${item.note})` : name;
    const ingredientAttr = ` data-ingredient-id="${escapeHtml(item.ingredientId || name)}"`;

    if (item.qty == null) {
        return `<span${ingredientAttr}>${escapeHtml(displayName)}</span>`;
    }

    const unit = item.unit;
    if (item.qtyMax != null) {
        return `<span${ingredientAttr}
            data-min="${item.qty}"
            data-max="${item.qtyMax}"
            data-unit="${escapeHtml(unit)}"
            data-name="${escapeHtml(displayName)}">${escapeHtml(`${item.qty} - ${item.qtyMax} ${unit} ${displayName}`)}
        </span>`;
    }

    return `<span${ingredientAttr}
        data-qty="${item.qty}"
        data-unit="${escapeHtml(unit)}"
        data-name="${escapeHtml(displayName)}">${escapeHtml(`${formatAmount(item.qty, unit, units)} ${displayName}`)}
    </span>`;
}

/**
 * Kết xuất danh sách nguyên liệu kèm ô checkbox kiểm tra; các mục liên tiếp có cùng nhãn `group`
 * (vd. gia vị nêm) được gộp chung vào một dòng cho gọn.
 * @param {Object} recipe Công thức đã chuẩn hóa.
 * @param {Array<Object>} catalog Danh mục nguyên liệu từ `/ingredients` dùng để tra tên dự phòng theo `ingredientId`.
 * @param {Object} units Bảng đơn vị đo.
 */
function renderIngredients(recipe, catalog, units) {
    const list = document.getElementById("ingredient-list");
    if (!list) return;

    const byId = new Map(catalog.map(ingredient => [ingredient.id, ingredient]));
    const rows = [];
    let group = null;

    recipe.ingredients.forEach(item => {
        const ingredient = item.ingredientId ? byId.get(item.ingredientId) : null;
        const name = lowercaseFirst(String(item.name || (ingredient ? ingredient.name : item.ingredientId) || ""));

        if (item.group) {
            if (!group) {
                group = { label: item.group, names: [] };
                rows.push(group);
            }
            group.names.push(name);
            return;
        }

        group = null;
        rows.push({ item, name });
    });

    list.innerHTML = rows.map(row => {
        if (row.label) {
            return `<li><label><input type="checkbox" /><span>${escapeHtml(row.label)}: ${escapeHtml(row.names.join(", "))}</span></label></li>`;
        }
        return `<li><label><input type="checkbox" />${ingredientSpan(row.item, row.name, units)}</label></li>`;
    }).join("");
}

/** Kết xuất danh sách Hướng dẫn ngắn gọn đánh số thứ tự; ẩn cả mục nếu không có bước nào. */
function renderQuickSteps(recipe) {
    const container = document.getElementById("quick-step-list");
    if (!container) return;
    if (!recipe.quickSteps.length) { document.getElementById("huong-dan-ngan-gon")?.setAttribute("hidden", ""); return; }

    container.innerHTML = recipe.quickSteps
        .map((text, i) => `
            <li>
                <span class="quick-step-number">${i + 1}</span>
                <p>${escapeHtml(text)}</p>
            </li>`)
        .join("");
}

/** Kết xuất danh sách Hướng dẫn cụ thể kèm đoạn văn và ảnh minh họa từng bước (đã lọc ảnh placeholder). */
function renderDetailedSteps(recipe) {
    const container = document.getElementById("steps-container");
    if (!container) return;
    if (!recipe.steps.length) { document.getElementById("huong-dan-cu-the")?.setAttribute("hidden", ""); return; }

    container.innerHTML = recipe.steps
        .map((step, i) => `
            <div class="step" id="buoc-${i + 1}">
                <span class="step__label">BƯỚC ${i + 1}</span>
                ${step.text.map(paragraph => `<p>${escapeHtml(paragraph)}</p>`).join("")}
                ${realImages(step.images).length ? `<div class="step__images">
                    ${realImages(step.images).map(image => {
                        const src = typeof image === "string" ? image : image.src;
                        const tall = typeof image === "object" && image.tall ? ' class="tall"' : "";
                        return `<img loading="lazy" decoding="async" src="${escapeHtml(imageUrl(recipe.id, src))}" alt="Bước ${i + 1}"${tall} />`;
                    }).join("")}
                </div>` : ""}
            </div>`)
        .join("");
}

/** Lọc bỏ ảnh giữ chỗ (`placeholder`) để giao diện không hiển thị khung ảnh tạm. */
function realImages(images) {
    return (images || []).filter(image => !String(typeof image === "string" ? image : image.src).includes("placeholder"));
}

/** Kết xuất các liên kết neo `#buoc-1`, `#buoc-2`... trong mục lục bên phải tương ứng với số bước chi tiết. */
function renderTocSteps(recipe) {
    const container = document.getElementById("toc-steps");
    if (!container) return;
    if (!recipe.steps.length) { container.closest(".toc__group")?.setAttribute("hidden", ""); return; }

    container.innerHTML = recipe.steps
        .map((item, i) => `<li><a href="#buoc-${i + 1}">Bước ${i + 1}</a></li>`)
        .join("");
}

/**
 * Tải tối đa 4 công thức tương tự cùng danh mục (loại trừ món đang xem);
 * nếu cùng danh mục không còn món nào khác thì dự phòng bằng nhóm món điểm đánh giá cao nhất.
 * @param {Object} recipe Công thức đang xem.
 */
async function renderSimilar(recipe) {
    const container = document.getElementById("similar-recipes-container");
    const section = container && container.closest(".similar-recipes");
    if (!container) return;

    let items = [];
    try {
        const categoryParam = recipe.categoryId || recipe.category;
        const data = await NomNom.data.get("/recipes", { category: categoryParam || undefined, limit: 5 });
        items = (data.items || []).filter(candidate => candidate.id !== recipe.id);
        if (!items.length) {
            const any = await NomNom.data.get("/recipes", { limit: 5, sort: "rating" });
            items = (any.items || []).filter(candidate => candidate.id !== recipe.id);
        }
    } catch (e) {
        console.warn("Không tải được công thức tương tự", e);
    }
    items = items.slice(0, 4);
    if (!items.length) { section?.setAttribute("hidden", ""); return; }

    container.innerHTML = items.map(item => `
        <a href="${escapeHtml(NomNom.recipeUrl(item.id))}" class="similar-card">
            <img loading="lazy" decoding="async" src="${escapeHtml(imageUrl(item.id, item.image))}" alt="${escapeHtml(item.name)}" class="similar-image" />
            <span class="recipe-name">${escapeHtml(item.name)}</span>
            ${item.price ? `<span class="recipe-price">${escapeHtml(NomNom.money(item.price))} / phần</span>` : ""}
            <span class="recipe-time">Thời gian: ${escapeHtml(NomNom.minutes(item.time))}</span>
        </a>`).join("");
}

/**
 * Kết xuất bảng thông tin dinh dưỡng chia đều thành 2 cột; ẩn cả mục nếu chỉ có 0–1 trường (chỉ có khẩu phần).
 * @param {Object} recipe Công thức đã chuẩn hóa.
 */
function renderNutrition(recipe) {
    const container = document.getElementById("nutrition-container");
    if (!container) return;

    const entries = Object.entries(recipe.nutrition)
        .filter(([key, value]) => value !== "" && value != null)
        .map(([key, value]) => [NUTRITION_LABELS[key] || key, value]);
    if (entries.length <= 1) {
        document.getElementById("dinh-duong")?.setAttribute("hidden", "");
        return;
    }
    const half = Math.ceil(entries.length / 2);

    container.innerHTML = [entries.slice(0, half), entries.slice(half)]
        .map(column => `
            <ul class="nutrition-column">
                ${column.map(([label, value]) => `<li><strong>${escapeHtml(label)}</strong>: ${escapeHtml(value)}</li>`).join("")}
            </ul>`)
        .join("");
}

/* ===== Điều chỉnh khẩu phần và quy đổi định lượng ===== */

/**
 * Khởi tạo bộ tăng/giảm khẩu phần: nhân toàn bộ định lượng gốc (`data-qty`, `data-min`/`data-max`)
 * với hệ số `servings / recipe.baseServings`, làm tròn theo đơn vị và cập nhật lại tổng chi phí ước tính
 * (giữ nguyên giá mỗi phần).
 * @param {Object} recipe Công thức đã chuẩn hóa.
 * @param {Object} units Bảng đơn vị đo.
 */
function initServingsScaler(recipe, units) {
    const servingsInput = document.getElementById("servings-input");
    const metaServings = document.getElementById("meta-servings");
    const upButton = document.querySelector(".servings-up");
    const downButton = document.querySelector(".servings-down");
    if (!servingsInput) return;

    const defaultServings = recipe.baseServings;
    const scalableItems = document.querySelectorAll("#ingredient-list span[data-qty], #ingredient-list span[data-min]");

    /** Tính lại định lượng mọi nguyên liệu và chuỗi chi phí theo số khẩu phần đang nhập. */
    function update() {
        const servings = Math.max(1, parseInt(servingsInput.value, 10) || defaultServings);
        const factor = servings / defaultServings;

        servingsInput.value = servings;
        if (metaServings) metaServings.textContent = servings;

        // Tổng chi phí thay đổi tuyến tính theo khẩu phần, còn đơn giá trên từng phần giữ nguyên
        if (recipe.costTotal) {
            recipe.costText = costTextOf(recipe.pricePerServing * servings, recipe.pricePerServing);
            document.querySelectorAll("[data-bind='costText']").forEach(element => { element.textContent = recipe.costText; });
        }

        scalableItems.forEach(span => {
            const unit = span.dataset.unit;
            const name = span.dataset.name;
            if (span.dataset.min) {
                const min = roundQty(parseFloat(span.dataset.min) * factor, unit, units);
                const max = roundQty(parseFloat(span.dataset.max) * factor, unit, units);
                span.textContent = `${min} - ${max} ${unit} ${name}`;
            } else {
                span.textContent = `${formatAmount(parseFloat(span.dataset.qty) * factor, unit, units)} ${name}`;
            }
        });
    }

    servingsInput.value = defaultServings;

    upButton?.addEventListener("click", () => {
        servingsInput.value = (parseInt(servingsInput.value, 10) || defaultServings) + 1;
        update();
    });

    downButton?.addEventListener("click", () => {
        servingsInput.value = Math.max(1, (parseInt(servingsInput.value, 10) || defaultServings) - 1);
        update();
    });

    servingsInput.addEventListener("input", update);
    update();
}

/* ===== Mục lục cuộn theo trang (Scrollspy) ===== */

/**
 * Tự động tô sáng mục đang đọc trong thanh mục lục bên phải (`.toc`).
 * Chọn section có mép trên lớn nhất nhưng vẫn nằm trên vạch `SCROLLSPY_OFFSET` (140 px),
 * và tiết lưu tính toán theo từng khung hình bằng `requestAnimationFrame`.
 */
function initScrollSpy() {
    const items = [...document.querySelectorAll('.toc a[href^="#"]')]
        .map(link => ({
            link,
            section: document.getElementById(link.getAttribute("href").slice(1))
        }))
        .filter(item => item.section);

    if (items.length === 0) return;

    let activeLink = null;
    let ticking = false;

    /**
     * Chuyển trạng thái `.is-current`, `.is-active` và `aria-current="location"` sang liên kết mục lục mới.
     * @param {HTMLAnchorElement} link Liên kết mục lục cần kích hoạt.
     */
    function setActive(link) {
        if (link === activeLink) return;
        activeLink = link;

        document.querySelectorAll(".toc .is-current").forEach(element => element.classList.remove("is-current"));
        document.querySelectorAll(".toc .is-active").forEach(element => element.classList.remove("is-active"));
        document.querySelectorAll(".toc a[aria-current]").forEach(element => element.removeAttribute("aria-current"));

        // Mục con trong danh sách đánh dấu thẻ `<li>` bao ngoài; mục đơn lẻ (như Bình luận) đánh dấu trực tiếp lên `<a>`
        const marker = link.closest("li") || link;
        marker.classList.add("is-current");
        link.setAttribute("aria-current", "location");

        const group = link.closest(".toc__group");
        if (group) group.classList.add("is-active");
    }

    /** Xác định mục đang nằm trong vùng đọc dựa trên vị trí cuộn hiện tại. */
    function update() {
        ticking = false;

        let current = items[0];
        let bestTop = -Infinity;
        items.forEach(item => {
            const top = item.section.getBoundingClientRect().top;
            if (top <= SCROLLSPY_OFFSET && top > bestTop) {
                bestTop = top;
                current = item;
            }
        });

        // Khi đã chạm đáy trang thì luôn sáng mục cuối cùng, kể cả khi chiều cao mục đó nhỏ hơn khung nhìn
        const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
        if (atBottom) current = items[items.length - 1];

        setActive(current.link);
    }

    /** Gom nhiều sự kiện cuộn liên tiếp về tối đa 1 lần tính mỗi khung hình để tránh giật khung. */
    function requestUpdate() {
        if (ticking) return;
        ticking = true;
        window.requestAnimationFrame(update);
    }

    window.addEventListener("scroll", requestUpdate, { passive: true });
    window.addEventListener("resize", requestUpdate);
    window.addEventListener("load", requestUpdate); // Ảnh tải chậm hoàn tất có thể làm thay đổi chiều cao tài liệu
    update();
}

/* ===== Lưu công thức (cập nhật lạc quan) ===== */

/**
 * Khởi tạo các nút Lưu công thức (`.save-button`, `.save-recipe-button`): yêu cầu đăng nhập trước,
 * áp dụng cập nhật lạc quan (optimistic UI) rồi đồng bộ với `/recipes/:id/save` và hoàn tác nếu lỗi.
 * @param {Object} recipe Công thức đang xem.
 */
function initSave(recipe) {
    const buttons = [...document.querySelectorAll(".save-button, .save-recipe-button")];
    if (!buttons.length) return;
    let saved = recipe.saved;
    let busy = false;

    /** Đồng bộ lớp `.is-saved`, `aria-pressed` và nhãn chữ của tất cả nút Lưu trên trang. */
    function paint() {
        buttons.forEach(btn => {
            btn.classList.toggle("is-saved", saved);
            btn.setAttribute("aria-pressed", String(saved));
            if (btn.classList.contains("save-recipe-button")) btn.textContent = saved ? "ĐÃ LƯU CÔNG THỨC" : "LƯU CÔNG THỨC";
            else btn.textContent = saved ? "ĐÃ LƯU" : "LƯU";
        });
    }

    /** Đảo trạng thái lưu công thức kèm khóa chống bấm đúp (`busy`) và cơ chế hoàn tác khi lỗi. */
    async function toggle() {
        if (busy) return;
        try {
            await requireLogin();
        } catch (e) {
            return; // Người dùng hủy đóng popup đăng nhập
        }
        busy = true;
        const previous = saved;
        // Cập nhật lạc quan (optimistic UI): đổi giao diện ngay để phản hồi tức thì; nếu gọi lưu thất bại sẽ khôi phục `previous`
        saved = !saved;
        paint();
        try {
            const res = saved
                ? await NomNom.data.put(`/recipes/${encodeURIComponent(recipe.id)}/save`)
                : await NomNom.data.del(`/recipes/${encodeURIComponent(recipe.id)}/save`);
            if (res && typeof res.saved === "boolean") saved = res.saved;
            paint();
            toast(saved ? "Đã lưu công thức vào Góc của tôi." : "Đã bỏ lưu công thức.");
        } catch (error) {
            saved = previous; // Hoàn tác về trạng thái trước đó khi thao tác lưu lỗi
            paint();
            toast(error.message || "Không thể lưu công thức.");
        } finally {
            busy = false;
        }
    }

    buttons.forEach(btn => btn.addEventListener("click", toggle));
    paint();

    // Khi trạng thái đăng nhập thay đổi từ header/popup -> nạp lại trạng thái `saved` của tài khoản hiện tại
    document.addEventListener("nomnom:auth-change", async () => {
        try {
            const fresh = await NomNom.data.get(`/recipes/${encodeURIComponent(recipe.id)}`);
            saved = !!fresh.saved;
        } catch (e) {
            saved = false;
        }
        paint();
    });
}

/* ===== In và chia sẻ công thức ===== */

/**
 * Gắn nút In công thức (dùng `window.print()` kết hợp `@media print` trong `/styles/pages/recipe.css`)
 * và chia sẻ Facebook / sao chép liên kết (ưu tiên Web Share API `navigator.share`, dự phòng Clipboard rồi `window.prompt`).
 * @param {Object} recipe Công thức đang xem.
 */
function initPrintShare(recipe) {
    document.querySelector(".print-recipe-button")?.addEventListener("click", () => window.print());

    const url = window.location.href;
    const facebookLink = document.getElementById("share-facebook");
    if (facebookLink) facebookLink.href = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`;

    const copy = document.getElementById("share-copy");
    copy?.addEventListener("click", async event => {
        event.preventDefault();
        try {
            if (navigator.share) {
                await navigator.share({ title: recipe.title, url });
                return;
            }
            await navigator.clipboard.writeText(url);
            toast("Đã sao chép liên kết công thức.");
        } catch (e) {
            if (e && e.name === "AbortError") return;
            window.prompt("Sao chép liên kết:", url);
        }
    });
}

/* ===== Bình luận và đánh giá sao ===== */

/** Định dạng chuỗi ngày giờ ISO thành `"dd.mm.yy hh:mm"` cho thẻ bình luận. */
function formatDateTime(iso) {
    const date = new Date(iso);
    if (isNaN(date)) return "";
    const pad = number => String(number).padStart(2, "0");
    return `${pad(date.getDate())}.${pad(date.getMonth() + 1)}.${String(date.getFullYear()).slice(2)} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/**
 * Khởi tạo khu vực bình luận và chấm điểm sao: chọn sao tương tác, đăng hoặc cập nhật đánh giá của chính mình
 * (mỗi tài khoản có 1 đánh giá/món), sắp xếp danh sách, thích bình luận (optimistic UI) và xóa đánh giá.
 * @param {Object} recipe Công thức đang xem.
 * @returns {Promise<void>} Promise hoàn tất lần tải bình luận đầu tiên.
 */
function initReviews(recipe) {
    const form = document.getElementById("review-form");
    const list = document.getElementById("comment-list");
    const empty = document.getElementById("comment-empty");
    const sortSel = document.getElementById("comment-sort");
    const textarea = document.getElementById("review-text");
    const message = document.getElementById("review-message");
    const picker = document.getElementById("star-picker");
    const submit = document.getElementById("review-submit");
    const formAvatar = document.getElementById("review-avatar");
    if (!form || !list) return;

    const base = `/recipes/${encodeURIComponent(recipe.id)}/reviews`;
    let reviews = [];
    let rating = 0;

    /** Hiển thị hoặc ẩn thông báo phản hồi ngay trên biểu mẫu đánh giá. */
    function showMessage(text, isError) {
        message.textContent = text || "";
        message.hidden = !text;
        message.classList.toggle("is-error", !!isError);
    }

    /**
     * Tô sáng bộ chọn 5 sao theo mức đang rê chuột (`hover`) hoặc mức đã chọn (`rating`), đồng thời cập nhật `aria-checked`.
     * @param {number} [hover] Số sao đang di chuột qua (bỏ trống để hiển thị mức đã chọn).
     */
    function paintPicker(hover) {
        const shown = hover || rating;
        picker.querySelectorAll(".star-pick").forEach(btn => {
            const selectedRating = Number(btn.dataset.value);
            btn.classList.toggle("is-on", selectedRating <= shown);
            btn.setAttribute("aria-checked", String(selectedRating === rating));
        });
    }

    picker.addEventListener("click", event => {
        const btn = event.target.closest(".star-pick");
        if (!btn) return;
        rating = Number(btn.dataset.value);
        paintPicker();
        showMessage("");
    });
    picker.addEventListener("mouseover", event => {
        const btn = event.target.closest(".star-pick");
        if (btn) paintPicker(Number(btn.dataset.value));
    });
    picker.addEventListener("mouseleave", () => paintPicker());

    /** Tìm đánh giá hiện có của người dùng đang đăng nhập trong danh sách `reviews`. */
    function ownReview() {
        const viewer = currentUser();
        return viewer ? reviews.find(review => review.user && review.user.id === viewer.id) : null;
    }

    /**
     * Đồng bộ ảnh đại diện, nội dung ô nhập và nhãn nút gửi theo việc người dùng đã từng đánh giá món này hay chưa.
     * Chỉ điền sẵn nội dung cũ nếu người dùng chưa tự gõ sửa (`!textarea.dataset.touched`).
     */
    function syncForm() {
        const viewer = currentUser();
        const own = ownReview();
        if (formAvatar) formAvatar.src = (viewer && viewer.avatar) || FALLBACK_AVATAR;
        if (own) {
            if (!textarea.dataset.touched) textarea.value = own.text || "";
            if (!rating) rating = own.rating;
            submit.textContent = "CẬP NHẬT ĐÁNH GIÁ";
        } else {
            submit.textContent = "ĐĂNG BÌNH LUẬN";
        }
        paintPicker();
    }
    textarea.addEventListener("input", () => { textarea.dataset.touched = "1"; });

    /**
     * Trả về bản sao mảng `reviews` đã sắp xếp theo lựa chọn hiện tại (`new`, `old`, hoặc `likes`)
     * mà không làm thay đổi thứ tự mảng gốc.
     * @returns {Array<Object>} Mảng đánh giá đã sắp xếp.
     */
    function sorted() {
        const copy = reviews.slice();
        const mode = sortSel ? sortSel.value : "new";
        if (mode === "old") copy.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
        else if (mode === "likes") copy.sort((a, b) => (b.likes || 0) - (a.likes || 0) || new Date(b.createdAt) - new Date(a.createdAt));
        else copy.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
        return copy;
    }

    /** Kết xuất danh sách bình luận và bộ đếm `#review-count` ra DOM. */
    function render() {
        const viewer = currentUser();
        document.getElementById("review-count").textContent = reviews.length;
        empty.hidden = reviews.length > 0;
        list.innerHTML = sorted().map(review => {
            const user = review.user || {};
            const mine = viewer && user.id === viewer.id;
            return `
            <li class="comment" data-review-id="${escapeHtml(review.id)}">
                <div class="comment__avatar-column">
                    <img loading="lazy" decoding="async" src="${escapeHtml(user.avatar || FALLBACK_AVATAR)}" alt="${escapeHtml(user.username || "Người dùng")}" class="comment__avatar" />
                </div>
                <div class="comment__body">
                    <div class="comment__top">
                        <span class="comment__author">${escapeHtml(user.username || "Người dùng ẩn danh")}</span>
                        <span class="comment__time">${escapeHtml(formatDateTime(review.createdAt))}</span>
                    </div>
                    <div class="comment__stars" aria-label="${Number(review.rating) || 0} trên 5 sao"><span class="stars">${starsHtml(review.rating)}</span></div>
                    <p class="comment__text">${escapeHtml(review.text)}</p>
                    <div class="comment__actions">
                        <button type="button" class="like-button${review.liked ? " is-liked" : ""}" data-action="like" aria-pressed="${review.liked ? "true" : "false"}">${Number(review.likes) || 0}</button>
                        ${mine ? '<button type="button" class="reply__button delete-review-button" data-action="delete">Xóa</button>' : ""}
                    </div>
                </div>
            </li>`;
        }).join("");
    }

    /** Tải danh sách bình luận từ `/recipes/:id/reviews`, cập nhật điểm sao trung bình rồi vẽ lại biểu mẫu và danh sách. */
    async function load() {
        try {
            const data = await NomNom.data.get(base);
            reviews = data.items || [];
            updateRatingDisplay(recipe, Number(data.average) || 0, Number(data.count ?? reviews.length) || 0);
        } catch (error) {
            list.innerHTML = "";
            empty.hidden = false;
            empty.textContent = error.message || "Không tải được bình luận.";
            return;
        }
        syncForm();
        render();
    }

    sortSel?.addEventListener("change", render);

    form.addEventListener("submit", async event => {
        event.preventDefault();
        showMessage("");
        try {
            await requireLogin();
        } catch (e) {
            return;
        }
        const text = textarea.value.trim();
        if (!rating) { showMessage("Vui lòng chọn số sao đánh giá.", true); return; }
        if (!text) { showMessage("Vui lòng viết vài dòng nhận xét.", true); textarea.focus(); return; }

        submit.disabled = true;
        try {
            await NomNom.data.post(base, { rating, text });
            textarea.dataset.touched = "";
            await load();
            showMessage("Cảm ơn bạn! Đánh giá đã được lưu.");
        } catch (error) {
            showMessage(error.message || "Không gửi được đánh giá.", true);
        } finally {
            submit.disabled = false;
        }
    });

    list.addEventListener("click", async event => {
        const btn = event.target.closest("[data-action]");
        if (!btn) return;
        const listItem = btn.closest("[data-review-id]");
        const reviewId = listItem.dataset.reviewId;
        const review = reviews.find(item => String(item.id) === reviewId);
        if (!review) return;

        if (btn.dataset.action === "like") {
            try {
                await requireLogin();
            } catch (e) {
                return;
            }
            // Cập nhật lạc quan số lượt thích; nếu API lỗi thì hoàn tác về `before`
            const before = { liked: review.liked, likes: review.likes };
            review.liked = !review.liked;
            review.likes = (Number(review.likes) || 0) + (review.liked ? 1 : -1);
            render();
            try {
                const res = await NomNom.data.post(`/reviews/${encodeURIComponent(reviewId)}/like`);
                if (res) { review.liked = !!res.liked; review.likes = Number(res.likes) || 0; }
            } catch (error) {
                review.liked = before.liked;
                review.likes = before.likes;
                toast(error.message || "Không thể thích bình luận.");
            }
            render();
        } else if (btn.dataset.action === "delete") {
            if (!window.confirm("Xóa đánh giá của bạn?")) return;
            try {
                await NomNom.data.del(`/reviews/${encodeURIComponent(reviewId)}`);
                rating = 0;
                textarea.value = "";
                textarea.dataset.touched = "";
                await load();
                toast("Đã xóa đánh giá.");
            } catch (error) {
                toast(error.message || "Không thể xóa đánh giá.");
            }
        }
    });

    // Đổi tài khoản -> xóa trạng thái nhập dở của tài khoản trước và tải lại bình luận theo phiên mới
    document.addEventListener("nomnom:auth-change", () => {
        rating = 0;
        textarea.value = "";
        textarea.dataset.touched = "";
        load();
    });

    return load();
}

/* ===== Khởi tạo trang ===== */

/**
 * Chuẩn hóa danh sách đơn vị từ `/ingredients` (dạng mảng hoặc object) thành bảng tra cứu theo khóa đơn vị.
 * @param {Array<Object>|Object} units Dữ liệu đơn vị thô.
 * @returns {Object<string, Object>} Bản đồ `{ [unitId]: unitMeta }`.
 */
function normalizeUnits(units) {
    if (Array.isArray(units)) {
        const map = {};
        units.forEach(unit => { map[unit.id || unit.label] = unit; });
        return map;
    }
    return units || {};
}

/**
 * Điểm khởi chạy trang chi tiết công thức: đọc `?id=` trên URL (thiếu thì điều hướng sang Danh mục),
 * tải dữ liệu công thức, danh mục nguyên liệu và tên danh mục, rồi kết xuất và khởi tạo mọi thành phần tương tác.
 */
async function init() {
    const recipeId = new URLSearchParams(window.location.search).get("id");
    if (!recipeId) {
        window.location.replace("/pages/category.html");
        return;
    }

    let raw;
    try {
        raw = await NomNom.data.get(`/recipes/${encodeURIComponent(recipeId)}`);
    } catch (error) {
        if (error.status === 404) {
            document.title = "Không tìm thấy công thức | NomNom";
            showRecipeError("KHÔNG TÌM THẤY CÔNG THỨC", "Công thức bạn tìm không tồn tại hoặc đã bị xóa.");
        } else {
            showRecipeError("KHÔNG TẢI ĐƯỢC CÔNG THỨC", error.message || "Đã có lỗi xảy ra, vui lòng thử lại sau.");
        }
        return;
    }

    let catalog = [];
    let units = {};
    try {
        const data = await NomNom.data.get("/ingredients");
        catalog = data.items || [];
        units = normalizeUnits(data.units);
    } catch (e) {
        console.warn("Không tải được danh mục nguyên liệu", e);
    }

    const recipe = normalizeRecipe(raw, recipeId);
    try {
        // Trường `category` có thể đang lưu slug id (từ trang upload) -> ánh xạ sang tên hiển thị, giữ `categoryId` cho bộ lọc tương tự
        const cats = await NomNom.data.get("/categories");
        const hit = (cats.items || []).find(category => category.id === recipe.category || category.name === recipe.category);
        if (hit) { recipe.categoryId = hit.id; recipe.category = hit.name; }
    } catch (e) { /* Giữ nguyên tên danh mục thô nếu không tải được bảng danh mục */ }

    document.title = `${recipe.title} | NomNom`;
    const desc = document.querySelector('meta[name="description"]');
    if (desc) desc.content = (recipe.description || recipe.title).slice(0, 160);

    renderBindings(recipe);
    // Trỏ liên kết danh mục trên breadcrumb và nút "Xem thêm" ở khối món tương tự về đúng danh mục hiện tại
    const catHref = recipe.categoryId ? "/pages/category.html?category=" + encodeURIComponent(recipe.categoryId) : "/pages/category.html";
    document.querySelector('.breadcrumb [data-bind="category"]')?.setAttribute("href", catHref);
    document.querySelector('.breadcrumb [data-bind="subcategory"]')?.setAttribute("href", catHref);
    document.querySelector(".similar-more-button")?.setAttribute("href", catHref);
    const authorAvatar = document.getElementById("author-avatar");
    if (authorAvatar && raw.author && raw.author.avatar) authorAvatar.src = raw.author.avatar;
    renderGallery(recipe);
    renderIngredients(recipe, catalog, units);
    renderQuickSteps(recipe);
    renderDetailedSteps(recipe);
    renderTocSteps(recipe);
    renderNutrition(recipe);
    initServingsScaler(recipe, units);
    initScrollSpy();
    initSave(recipe);
    initPrintShare(recipe);
    renderSimilar(recipe);
    initReviews(recipe);
    renderVerifyBadge(recipe);
    renderForkInfo(recipe);
}

/* ===== Nhãn xác thực và nguồn cải tiến (fork) ===== */

/**
 * Xác định cấp độ xác thực của công thức:
 * - `"verified"`: công thức mẫu biên soạn sẵn trong `/data/db.json` (không có trường `status`).
 * - `"community"`: công thức cộng đồng đạt từ 3 đánh giá trở lên và điểm trung bình ≥ 4 sao.
 * - `"unverified"`: công thức cộng đồng mới đăng, chưa đủ ngưỡng đánh giá.
 * @param {Object} recipe Công thức đã chuẩn hóa.
 * @returns {"verified"|"community"|"unverified"} Mã trạng thái xác thực.
 */
function verifyStatusOf(recipe) {
    if (!recipe.status) return "verified";
    if (recipe.reviewCount >= 3 && recipe.ratingScore >= 4) return "community";
    return "unverified";
}

/**
 * Hiển thị huy hiệu xác thực `#verify-badge` kèm chú thích phụ `"TÁC GIẢ ĐÃ NẤU THỬ"` khi công thức chưa xác thực có cờ `tested`.
 * @param {Object} recipe Công thức đã chuẩn hóa.
 */
function renderVerifyBadge(recipe) {
    const badge = document.getElementById("verify-badge");
    if (!badge) return;
    const labels = {
        verified: { text: "ĐÃ KIỂM DUYỆT", title: "Công thức do đội ngũ NomNom biên soạn" },
        community: { text: "CỘNG ĐỒNG ĐÃ THỬ", title: "Đã có ít nhất 3 người đánh giá, trung bình từ 4 sao" },
        unverified: { text: "CHƯA XÁC THỰC", title: "Công thức do người dùng đăng, chưa được kiểm chứng" }
    };
    const status = verifyStatusOf(recipe);
    badge.textContent = labels[status].text + (status === "unverified" && recipe.tested ? " · TÁC GIẢ ĐÃ NẤU THỬ" : "");
    badge.title = labels[status].title;
    badge.dataset.status = status;
    badge.hidden = false;
}

/**
 * Gắn liên kết cho nút "Cải tiến công thức" (`/pages/upload.html?fork=...`) và hiển thị dòng dẫn nguồn
 * `"Cải tiến từ: ..."` nếu công thức này được tạo từ một công thức gốc (`recipe.forkOf`).
 * @param {Object} recipe Công thức đã chuẩn hóa.
 */
async function renderForkInfo(recipe) {
    const improveButton = document.getElementById("improve-button");
    if (improveButton) improveButton.href = "/pages/upload.html?fork=" + encodeURIComponent(recipe.id);

    const forkFrom = document.getElementById("fork-from");
    if (!forkFrom || !recipe.forkOf) return;
    try {
        // Truyền `history: 0` để việc tra tên công thức gốc không ghi nhầm vào Lịch sử xem của người dùng
        const original = await NomNom.data.get("/recipes/" + encodeURIComponent(recipe.forkOf), { history: 0 });
        forkFrom.innerHTML = `Cải tiến từ: <a href="${escapeHtml(NomNom.recipeUrl(original.id))}">${escapeHtml(original.name || original.title)}</a>`;
        forkFrom.hidden = false;
    } catch (e) { /* Bỏ qua nếu công thức gốc không còn tồn tại */ }
}

init();
