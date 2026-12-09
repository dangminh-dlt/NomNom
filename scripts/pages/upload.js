/**
 * Bộ điều khiển trang Đăng tải và Cải tiến công thức (`/pages/upload.html`, `/pages/upload.html?fork=<id>`).
 *
 * Phụ thuộc:
 * - `/components/ingredient-picker/ingredient-picker.js` (`createIngredientPicker`)
 * - `/services/store.js` & `/services/data.js` (`NomNom.data`, `NomNom.esc`, `NomNom.recipeUrl`)
 * - `/components/auth/auth.js` (`NomNomAuth`: `ready`, `user`, `requireLogin`, `onChange`, `open`)
 * - `/data/nutrition.json` (bảng dinh dưỡng theo 100 g và quy đổi `gramsPerUnit`)
 *
 * Luồng chính:
 * 1. Yêu cầu đăng nhập qua `NomNomAuth.ready`; nếu chưa đăng nhập sẽ chuyển về `/?login=1&next=...`.
 * 2. Tải danh mục, bảng đơn vị nguyên liệu và dữ liệu dinh dưỡng; khôi phục công thức gốc (nếu `?fork=`)
 *    và bản nháp riêng của từng tài khoản trong `localStorage` (tự lưu debounce 600 ms, không lưu ảnh).
 * 3. Đồng bộ 2 danh sách bước (ngắn gọn & cụ thể), gợi ý món trùng tên, điều chỉnh theo vùng miền,
 *    tự tính dinh dưỡng, nén ảnh bằng `<canvas>` rồi tải lên `/uploads` và tạo công thức mới qua `POST /recipes`.
 */
import { createIngredientPicker } from "/components/ingredient-picker/ingredient-picker.js";

/* ===== Hằng số cấu hình và quản lý khóa bản nháp ===== */

const SCROLLSPY_OFFSET = 140;
const MAX_IMAGE_SIDE = 1600;
const MAX_UPLOAD_BYTES = 2.8 * 1024 * 1024; // Trần dung lượng an toàn dưới ngưỡng 3 MB tính trên dữ liệu gốc
const MAX_GALLERY = 5;
const DRAFT_KEY_PREFIX = "nomnom:upload-draft:v2:";
// Bản nháp phân tách theo mã người dùng và chế độ (`new` hoặc `fork:<id>`) để tránh lẫn nháp khi dùng chung máy;
// chỉ cho phép ghi nháp sau khi cờ `draftReady` bật (đã nạp xong nháp cũ)
let draftOwnerId = null;
let draftKey = null;
let draftReady = false;
const api = window.NomNom.data;
const esc = window.NomNom.esc;

/* ===== Tham chiếu DOM, công thức mẫu và quy tắc vùng miền ===== */

const form = document.getElementById("upload-form");
const nameInput = document.getElementById("name-input");
const categoryInput = document.getElementById("category-input");
const priceInput = document.getElementById("price-input");
const servingsInput = document.getElementById("servings-input");
const prepTimeInput = document.getElementById("prep-time-input");
const cookTimeInput = document.getElementById("cook-time-input");
const descriptionInput = document.getElementById("description-input");
const galleryInput = document.getElementById("gallery-images");
const galleryPreviews = document.getElementById("gallery-previews");
const quickContainer = document.getElementById("quick-step-list");
const addQuickBtn = document.getElementById("add-step-btn");
const stepsContainer = document.getElementById("detailed-steps-container");
const addStepBtn = document.getElementById("add-detailed-btn");
const statusBox = document.getElementById("upload-status");
const statusText = document.getElementById("upload-status-text");
const progressWrap = document.getElementById("upload-progress-wrap");
const progressBar = document.getElementById("upload-progress");
const submitBtn = document.getElementById("upload-submit");
const draftBtn = document.getElementById("draft-save");
const draftClearBtn = document.getElementById("draft-clear");
const NUTRIENTS = ["calories", "carbs", "protein", "fat", "sodium", "fiber"];
const stepCountInputs = document.querySelectorAll(".step-count__input");
const templateSelect = document.getElementById("template-select");
const templateApplyBtn = document.getElementById("template-apply-btn");
const startFromCurrent = document.getElementById("start-from-current");
const nameSuggestions = document.getElementById("name-suggestions");
const regionInput = document.getElementById("region-input");
const regionHint = document.getElementById("region-hint");
const regionApplyBtn = document.getElementById("region-apply-btn");
const nutritionAutoBtn = document.getElementById("nutrition-auto-btn");
const nutritionAutoNote = document.getElementById("nutrition-auto-note");
const testedInput = document.getElementById("tested-input");

const MAX_STEPS = 30;

// Danh sách công thức mẫu có sẵn (mã `id` khớp `/data/db.json`) để người dùng điền nhanh khung biểu mẫu
const TEMPLATES = [
    { id: "pho-bo-tai-lan-truyen-thong", label: "Phở bò tái lăn (Hà Nội)" },
    { id: "bun-bo-gio-heo-cay-nong", label: "Bún bò giò heo (Huế)" },
    { id: "banh-mi-thit-nuong", label: "Bánh mì thịt nướng" },
    { id: "com-tam-suon-bi-cha-trung", label: "Cơm tấm sườn bì chả" }
];

// Quy tắc gợi ý điều chỉnh định lượng gia vị theo vùng miền (hệ số nhân, vd. `1.3` = tăng 30%)
const REGION_RULES = {
    "Miền Bắc": {
        hint: "Món miền Bắc thường nêm vị thanh, ít ngọt. Gợi ý: giảm đường 30%.",
        change: { "duong-cat": 0.7 }
    },
    "Miền Trung": {
        hint: "Món miền Trung thường cay và đậm vị. Gợi ý: tăng ớt 50%, tăng nước mắm 20%.",
        change: { "ot": 1.5, "nuoc-mam": 1.2 }
    },
    "Miền Nam": {
        hint: "Món miền Nam thường nêm ngọt hơn. Gợi ý: tăng đường 30%, tăng nước dừa 20%.",
        change: { "duong-cat": 1.3, "nuoc-dua": 1.2 }
    }
};

/* ===== Trạng thái biểu mẫu ===== */

const gallery = [];       // Mảng ảnh món ăn đã chọn: `[{ file, url }]` (ảnh đầu tiên là ảnh bìa)
// Nguồn dữ liệu duy nhất cho cả "Hướng dẫn ngắn gọn" và "Hướng dẫn cụ thể" để số lượng bước luôn đồng bộ tuyệt đối
let steps = [];         // Mảng bước thực hiện: `[{ quick, text, file, preview }]`
let picker = null;
let pickerItems = [];
let submitting = false;
let draftIngredients = [];
let baseRecipe = null;  // Lưu dấu vết công thức gốc khi dùng mẫu/cải tiến: `{ mode, id, name, ingredientKey, stepTexts }`
let catalogUnits = {};  // Bảng đơn vị đo từ `/ingredients` dùng để quy đổi sang gram khi tính dinh dưỡng
let nutritionData = null; // Dữ liệu dinh dưỡng tải từ `/data/nutrition.json`
let regionApplied = "";

/* ===== Hàm tiện ích ===== */

/**
 * Cập nhật thanh trạng thái và thanh tiến độ tải ảnh ở cuối biểu mẫu.
 * @param {string} text Nội dung trạng thái (truyền chuỗi rỗng để ẩn khung).
 * @param {"info"|"ok"|"error"} [kind="info"] Kiểu hiển thị màu trạng thái.
 * @param {number|null} [progress] Tỉ lệ tiến độ từ `0` đến `1`; bỏ trống để ẩn thanh tiến độ.
 */
function setStatus(text, kind, progress) {
    statusBox.hidden = !text;
    statusBox.dataset.kind = kind || "info";
    statusText.textContent = text || "";
    progressWrap.hidden = progress == null;
    if (progress != null) progressBar.style.width = Math.round(progress * 100) + "%";
}

/** Xóa toàn bộ thông báo lỗi `.field-error` và viền đánh dấu `.has-error` trước mỗi lần kiểm tra mới. */
function clearErrors() {
    form.querySelectorAll(".field-error").forEach(element => element.remove());
    form.querySelectorAll(".has-error").forEach(element => element.classList.remove("has-error"));
}

/**
 * Gắn thông báo lỗi `role="alert"` ngay cạnh trường dữ liệu không hợp lệ và trả về phần tử đích để cuộn/focus.
 * @param {HTMLElement|null} target Phần tử nhập liệu hoặc vùng chứa bị lỗi.
 * @param {string} message Nội dung cảnh báo lỗi.
 * @returns {HTMLElement|null} Chính `target` để hàm `validate()` lấy phần tử lỗi đầu tiên.
 */
function showError(target, message) {
    if (!target) return null;
    target.classList.add("has-error");
    const paragraph = document.createElement("p");
    paragraph.className = "field-error";
    paragraph.setAttribute("role", "alert");
    paragraph.textContent = message;
    const anchor = target.closest(".input-field") || target;
    anchor.insertAdjacentElement(target.closest(".input-field") ? "beforeend" : "afterend", paragraph);
    return target;
}

/** Trích xuất toàn bộ chữ số và chuyển thành số nguyên không âm (dùng cho giá đã định dạng dấu chấm, phút, khẩu phần). */
function toInt(value) {
    const parsed = parseInt(String(value).replace(/\D/g, ""), 10);
    return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Chuẩn hóa chuỗi để so sánh tương đương (bỏ dấu tiếng Việt, chữ thường, gộp khoảng trắng),
 * dùng khi kiểm tra tên và nội dung các bước có thực sự khác công thức gốc hay không.
 * @param {string} text Chuỗi đầu vào.
 * @returns {string} Chuỗi chuẩn hóa.
 */
function normalizeText(text) {
    return String(text ?? "")
        .normalize("NFD")
        .replace(/[̀-ͯ]/g, "")
        .replace(/đ/g, "d")
        .replace(/Đ/g, "D")
        .toLowerCase()
        .replace(/\s+/g, " ")
        .trim();
}

/** Lấy con số đầu tiên trong chuỗi dinh dưỡng có kèm đơn vị (vd. `"1,200 - 1,600 mg"` → `1200`, `"520 kcal"` → `520`). */
function firstNumber(value) {
    const parsed = parseFloat(String(value ?? "").replace(/,/g, ""));
    return Number.isFinite(parsed) ? parsed : "";
}

/** Lấy tên hiển thị của danh mục đang chọn trong `<select id="category-input">`. */
function categoryName() {
    return categoryInput.selectedOptions && categoryInput.selectedOptions[0] && categoryInput.value
        ? categoryInput.selectedOptions[0].textContent.trim()
        : categoryInput.value;
}

/* ===== Ô nhập số và định dạng giá ===== */

// Tự động định dạng số tiền phân tách hàng nghìn theo chuẩn Việt Nam ngay khi gõ
priceInput.addEventListener("input", event => {
    const digits = event.target.value.replace(/\D/g, "");
    event.target.value = digits ? new Intl.NumberFormat("vi-VN").format(digits) : "";
});

/**
 * Gắn sự kiện nút tăng/giảm (`+`/`-`) cho ô số (khẩu phần, thời gian chuẩn bị, thời gian nấu) và kích hoạt lưu nháp.
 * @param {HTMLInputElement} inputField Ô nhập số nằm trong `.small-input__wrapper`.
 */
function bindStepper(inputField) {
    const wrapper = inputField.closest(".small-input__wrapper");
    if (!wrapper) return;
    const min = Number(inputField.min) || 0;
    wrapper.querySelector(".stepper-button--up")?.addEventListener("click", () => {
        inputField.value = Number(inputField.value) + 1;
        scheduleDraft();
    });
    wrapper.querySelector(".stepper-button--down")?.addEventListener("click", () => {
        inputField.value = Math.max(min, Number(inputField.value) - 1);
        scheduleDraft();
    });
}

/* ===== Thư viện ảnh món ăn và nén ảnh qua Canvas ===== */

/** Kết xuất dải xem trước ảnh món ăn; ảnh vị trí đầu tiên (`i === 0`) được gắn nhãn "Ảnh bìa". */
function renderGallery() {
    galleryPreviews.innerHTML = gallery.map((image, i) => `
        <li class="preview-item${i === 0 ? " is-cover" : ""}">
            <img src="${esc(image.url)}" alt="Ảnh ${i + 1}">
            ${i === 0 ? '<span class="preview-badge">Ảnh bìa</span>' : ""}
            <button type="button" class="preview-remove" data-index="${i}" aria-label="Xóa ảnh ${i + 1}">×</button>
        </li>`).join("");
}

/** Kiểm tra kiểu MIME hợp lệ: chỉ nhận ảnh PNG, JPG/JPEG và WebP. */
function validImageFile(file) {
    return /^image\/(png|jpe?g|webp)$/i.test(file.type);
}

// Chọn tối đa `MAX_GALLERY` ảnh món ăn; dùng `URL.createObjectURL` để xem trước ngay mà chưa cần đọc nội dung tệp
galleryInput.addEventListener("change", () => {
    const errors = [];
    [...galleryInput.files].forEach(file => {
        if (!validImageFile(file)) { errors.push(`"${file.name}" không phải ảnh PNG/JPG/WebP.`); return; }
        if (gallery.length >= MAX_GALLERY) { errors.push(`Chỉ được thêm tối đa ${MAX_GALLERY} ảnh.`); return; }
        gallery.push({ file, url: URL.createObjectURL(file) });
    });
    galleryInput.value = "";
    form.querySelectorAll('.field-error[data-for="gallery"]').forEach(e => e.remove());
    if (errors.length) {
        const paragraph = document.createElement("p");
        paragraph.className = "field-error";
        paragraph.dataset.for = "gallery";
        paragraph.textContent = [...new Set(errors)].join(" ");
        galleryPreviews.insertAdjacentElement("beforebegin", paragraph);
    }
    renderGallery();
});

galleryPreviews.addEventListener("click", event => {
    const btn = event.target.closest(".preview-remove");
    if (!btn) return;
    const [removed] = gallery.splice(Number(btn.dataset.index), 1);
    // Giải phóng object URL của ảnh đã xóa để tránh rò rỉ bộ nhớ trình duyệt
    if (removed) URL.revokeObjectURL(removed.url);
    renderGallery();
});

/**
 * Nạp tệp ảnh thành đối tượng `HTMLImageElement` để đọc kích thước tự nhiên trước khi vẽ thu nhỏ lên `<canvas>`.
 * @param {File} file Tệp ảnh người dùng chọn.
 * @returns {Promise<HTMLImageElement>} Ảnh đã giải mã xong.
 */
function loadImage(file) {
    return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
        img.onerror = () => { URL.revokeObjectURL(url); reject(new Error(`Không đọc được ảnh "${file.name}".`)); };
        img.src = url;
    });
}

/**
 * Thu nhỏ ảnh về cạnh tối đa `MAX_IMAGE_SIDE` (1600 px) và xuất JPEG chất lượng 0.85;
 * nếu dung lượng ước lượng (nhân 0,75 từ độ dài base64) vẫn vượt `MAX_UPLOAD_BYTES`, lặp tối đa 5 lần
 * giảm thêm 20% kích thước và hạ chất lượng JPEG để đảm bảo lưu gọn trong kho dữ liệu.
 * @param {File} file Tệp ảnh gốc.
 * @returns {Promise<string>} Chuỗi Data URL (`image/jpeg`) đạt ngưỡng dung lượng.
 */
async function fileToDataUrl(file) {
    const img = await loadImage(file);
    let scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    let quality = 0.85;
    for (let attempt = 0; attempt < 5; attempt++) {
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#ffffff"; // Tô nền trắng cho ảnh PNG trong suốt trước khi chuyển sang JPEG
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL("image/jpeg", quality);
        const approxBytes = (dataUrl.length - dataUrl.indexOf(",") - 1) * 0.75;
        if (approxBytes <= MAX_UPLOAD_BYTES) return dataUrl;
        scale *= 0.8;
        quality = Math.max(0.6, quality - 0.08);
    }
    throw new Error(`Ảnh "${file.name}" quá lớn, hãy chọn ảnh nhỏ hơn.`);
}

/**
 * Nén ảnh thành Data URL rồi gửi `POST /uploads` để `/services/store.js` lưu và trả về đường dẫn sử dụng trong công thức.
 * @param {File} file Tệp ảnh cần tải lên.
 * @returns {Promise<string>} Đường dẫn ảnh đã lưu.
 */
async function uploadFile(file) {
    const dataUrl = await fileToDataUrl(file);
    const res = await api.post("/uploads", { dataUrl });
    if (!res || !res.url) throw new Error("Không xử lý được ảnh này. Hãy thử ảnh khác.");
    return res.url;
}

/* ===== Đồng bộ các bước thực hiện (Hướng dẫn ngắn gọn & Hướng dẫn cụ thể) ===== */

/** Khởi tạo đối tượng một bước nấu rỗng mới. */
function newStep() {
    return { quick: "", text: "", file: null, preview: "" };
}

/** Kiểm tra một bước đã có nội dung chữ hoặc ảnh đính kèm hay chưa (để hỏi xác nhận trước khi xóa). */
function stepHasContent(step) {
    return !!(step.quick.trim() || step.text.trim() || step.file);
}

/** Kết xuất danh sách ô nhập của phần "Hướng dẫn ngắn gọn" từ mảng `steps`. */
function renderQuickSteps() {
    quickContainer.innerHTML = steps.map((step, index) => `
        <li>
            <span class="quick-step-number">${index + 1}</span>
            <textarea class="textarea-input" data-quick="${index}" placeholder="Thêm bước ${index + 1}" aria-label="Hướng dẫn ngắn gọn bước ${index + 1}">${esc(step.quick)}</textarea>
            <button type="button" class="remove-step-btn" data-quick-remove="${index}">XÓA</button>
        </li>`).join("");
}

/** Kết xuất danh sách ô nhập và bộ tải ảnh từng bước của phần "Hướng dẫn cụ thể" từ mảng `steps`. */
function renderSteps() {
    stepsContainer.innerHTML = steps.map((step, index) => `
        <li data-step-row="${index}">
            <span class="step__label">BƯỚC ${index + 1}</span>
            <textarea class="textarea-input" data-step-text="${index}" placeholder="Thêm bước ${index + 1}" aria-label="Hướng dẫn cụ thể bước ${index + 1}">${esc(step.text)}</textarea>
            ${step.preview ? `<div class="step__preview"><img src="${esc(step.preview)}" alt="Ảnh bước ${index + 1}"><button type="button" class="preview-remove" data-step-image-remove="${index}" aria-label="Xóa ảnh bước ${index + 1}">×</button></div>` : ""}
            <label for="step-image-${index}" class="image-upload step__image-upload">
                <img src="/images/icons/image-file.svg" alt="" class="image-upload__icon">
                <span class="image-upload__text">${step.preview ? "Đổi hình ảnh" : "Nhấn vào đây để đăng tải hình ảnh"}</span>
            </label>
            <input type="file" id="step-image-${index}" data-step-image="${index}" accept="image/png,image/jpeg,image/webp">
            <button type="button" class="remove-step-btn remove-step-btn--detailed" data-step-remove="${index}">XÓA</button>
        </li>`).join("");
}

/** Kết xuất đồng bộ cả hai danh sách bước và cập nhật giá trị cho cả hai ô "Số bước". */
function renderAllSteps() {
    renderQuickSteps();
    renderSteps();
    stepCountInputs.forEach(input => { input.value = steps.length; });
}

/**
 * Thay đổi tổng số bước thành `count` (giới hạn `0..MAX_STEPS`) đồng bộ cho cả hai phần hướng dẫn.
 * Khi cắt giảm các bước đã có nội dung, hỏi xác nhận trước và giải phóng object URL ảnh bước bị xóa.
 * @param {number|string} count Số bước mục tiêu.
 */
function setStepCount(count) {
    count = Math.max(0, Math.min(MAX_STEPS, toInt(count)));
    if (count === steps.length) { renderAllSteps(); return; }

    if (count > steps.length) {
        while (steps.length < count) steps.push(newStep());
    } else {
        // Bớt bước: chỉ hỏi xác nhận khi có ít nhất một bước sắp bị cắt đã nhập chữ hoặc chọn ảnh
        const removed = steps.slice(count);
        if (removed.some(stepHasContent)) {
            const ok = window.confirm(`Các bước từ ${count + 1} đến ${steps.length} đã có nội dung. Xóa các bước này ở cả hai phần hướng dẫn?`);
            if (!ok) { renderAllSteps(); return; }
        }
        removed.forEach(step => { if (step.preview) URL.revokeObjectURL(step.preview); });
        steps = steps.slice(0, count);
    }
    renderAllSteps();
    scheduleDraft();
}

/**
 * Thêm 1 bước mới vào cuối danh sách và chuyển focus vào ô nhập mới tạo ở đúng phần người dùng vừa bấm.
 * @param {string} focusSelector Thuộc tính dữ liệu của ô cần focus (`"data-quick"` hoặc `"data-step-text"`).
 */
function addStep(focusSelector) {
    if (steps.length >= MAX_STEPS) { setStatus(`Tối đa ${MAX_STEPS} bước.`, "error"); return; }
    steps.push(newStep());
    renderAllSteps();
    document.querySelector(`[${focusSelector}="${steps.length - 1}"]`)?.focus();
    scheduleDraft();
}

/**
 * Xóa bước tại vị trí `index` ở cả hai phần hướng dẫn (có hộp thoại xác nhận nếu bước đã có nội dung).
 * @param {number} index Chỉ số bước cần xóa.
 */
function removeStep(index) {
    const step = steps[index];
    if (!step) return;
    if (stepHasContent(step) && !window.confirm(`Xóa bước ${index + 1} ở cả Hướng dẫn ngắn gọn và Hướng dẫn cụ thể?`)) return;
    if (step.preview) URL.revokeObjectURL(step.preview);
    steps.splice(index, 1);
    renderAllSteps();
    scheduleDraft();
}

// Gắn đồng bộ cho hai ô "Số bước" (nhập trực tiếp, nhấn Enter hoặc bấm nút tăng/giảm)
stepCountInputs.forEach(input => {
    input.addEventListener("change", () => setStepCount(input.value));
    input.addEventListener("keydown", event => {
        if (event.key === "Enter") { event.preventDefault(); setStepCount(input.value); }
    });
    const wrapper = input.closest(".small-input__wrapper");
    wrapper.querySelector(".step-count__up").addEventListener("click", () => setStepCount(steps.length + 1));
    wrapper.querySelector(".step-count__down").addEventListener("click", () => setStepCount(steps.length - 1));
});

addQuickBtn.addEventListener("click", () => addStep("data-quick"));
addStepBtn.addEventListener("click", () => addStep("data-step-text"));

quickContainer.addEventListener("input", event => {
    const textarea = event.target.closest("textarea");
    if (!textarea) return;
    steps[Number(textarea.dataset.quick)].quick = textarea.value;
    scheduleDraft();
});

quickContainer.addEventListener("click", event => {
    const btn = event.target.closest("[data-quick-remove]");
    if (btn) removeStep(Number(btn.dataset.quickRemove));
});

stepsContainer.addEventListener("input", event => {
    const textarea = event.target.closest("textarea");
    if (!textarea) return;
    steps[Number(textarea.dataset.stepText)].text = textarea.value;
    scheduleDraft();
});

stepsContainer.addEventListener("change", event => {
    const input = event.target.closest("[data-step-image]");
    if (!input || !input.files[0]) return;
    const step = steps[Number(input.dataset.stepImage)];
    const file = input.files[0];
    if (!validImageFile(file)) { setStatus(`"${file.name}" không phải ảnh PNG/JPG/WebP.`, "error"); return; }
    if (step.preview) URL.revokeObjectURL(step.preview);
    step.file = file;
    step.preview = URL.createObjectURL(file);
    renderSteps();
});

stepsContainer.addEventListener("click", event => {
    const removeButton = event.target.closest("[data-step-remove]");
    if (removeButton) {
        removeStep(Number(removeButton.dataset.stepRemove));
        return;
    }
    const rmImg = event.target.closest("[data-step-image-remove]");
    if (rmImg) {
        const step = steps[Number(rmImg.dataset.stepImageRemove)];
        if (step.preview) URL.revokeObjectURL(step.preview);
        step.file = null;
        step.preview = "";
        renderSteps();
    }
});

/* ===== Lưu và khôi phục bản nháp cục bộ (localStorage, không lưu ảnh) ===== */

/**
 * Thu thập toàn bộ dữ liệu dạng chữ và số của biểu mẫu thành đối tượng JSON để lưu nháp.
 * Không lưu tệp ảnh vì dung lượng ảnh quá lớn so với hạn mức `localStorage`.
 * @returns {Object} Bản chụp nội dung biểu mẫu kèm mốc thời gian `savedAt`.
 */
function collectDraft() {
    const nutrition = {};
    NUTRIENTS.forEach(nutrientId => { nutrition[nutrientId] = document.getElementById(nutrientId)?.value || ""; });
    return {
        title: nameInput.value, category: categoryName(), cost: priceInput.value,
        servings: servingsInput.value, prep: prepTimeInput.value, cook: cookTimeInput.value,
        region: regionInput.value, tested: testedInput.checked,
        description: descriptionInput.value, quickSteps: steps.map(step => step.quick),
        steps: steps.map(step => step.text), nutrition, ingredients: pickerItems, savedAt: Date.now()
    };
}

/**
 * Kiểm tra bản nháp có hoàn toàn trống hay không để tránh ghi bản nháp rỗng vào `localStorage`.
 * @param {Object} draft Đối tượng nháp từ `collectDraft()`.
 * @returns {boolean} `true` nếu người dùng chưa nhập nội dung nào khác mặc định.
 */
function isDraftEmpty(draft) {
    return !draft.title && !draft.description && !draft.prep && !draft.cook && !draft.cost
        && !draft.category && !draft.region && !draft.tested && (!draft.servings || draft.servings === servingsInput.defaultValue)
        && !Object.values(draft.nutrition || {}).some(Boolean)
        && !draft.quickSteps.some(Boolean) && !draft.steps.some(Boolean) && !(draft.ingredients || []).length;
}

/**
 * Ghi bản nháp hiện tại vào `localStorage` dưới khóa `draftKey` (hoặc xóa khóa cũ nếu biểu mẫu đang trống).
 * @param {boolean} [manual=false] `true` khi người dùng chủ động bấm nút "Lưu bản nháp" để hiển thị thông báo xác nhận.
 */
function saveDraft(manual) {
    if (!draftKey || !draftReady) return;
    clearTimeout(draftTimer);
    draftTimer = null;
    try {
        const draft = collectDraft();
        if (isDraftEmpty(draft)) { localStorage.removeItem(draftKey); draftClearBtn.hidden = true; }
        else { localStorage.setItem(draftKey, JSON.stringify(draft)); draftClearBtn.hidden = false; }
        if (manual) setStatus("Đã lưu bản nháp trên trình duyệt này (ảnh cần chọn lại khi quay lại).", "ok");
    } catch (e) {
        if (manual) setStatus("Không thể lưu bản nháp trên trình duyệt này.", "error");
    }
}

let draftTimer = null;

/** Hẹn tự động lưu nháp sau 600 ms kể từ lần nhập cuối (debounce) để không ghi `localStorage` liên tục từng phím. */
function scheduleDraft() {
    if (!draftReady || submitting) return;
    clearTimeout(draftTimer);
    draftTimer = setTimeout(() => saveDraft(false), 600);
}

/** Đọc và phân tích bản nháp từ `localStorage`; trả về `null` nếu không có hoặc JSON lỗi. */
function loadDraft() {
    try {
        const raw = localStorage.getItem(draftKey);
        return raw ? JSON.parse(raw) : null;
    } catch (e) {
        return null;
    }
}

/** Hủy lịch tự lưu đang chờ, xóa bản nháp khỏi `localStorage` và ẩn nút xóa nháp. */
function clearDraft() {
    clearTimeout(draftTimer);
    draftTimer = null;
    try { localStorage.removeItem(draftKey); } catch (e) { /* Bỏ qua lỗi quyền truy cập storage */ }
    draftClearBtn.hidden = true;
}

/**
 * Đổ dữ liệu bản nháp đã lưu trở lại toàn bộ các trường của biểu mẫu (ngoại trừ ảnh).
 * Đánh dấu `dataset.manual = "1"` cho các ô dinh dưỡng đã có số để tự tính dinh dưỡng không ghi đè mất.
 * @param {Object|null} draft Đối tượng nháp đọc từ `loadDraft()`.
 */
function applyDraft(draft) {
    if (!draft) return;
    nameInput.value = draft.title || "";
    if (draft.category) {
        // Bản nháp lưu tên hiển thị danh mục còn `<option value>` là mã slug -> đối chiếu cả hai
        const opt = Array.from(categoryInput.options).find(option => option.value === draft.category || option.textContent.trim() === draft.category);
        if (opt) categoryInput.value = opt.value;
    } else {
        categoryInput.value = "";
    }
    priceInput.value = draft.cost || "";
    if (draft.servings) servingsInput.value = draft.servings;
    prepTimeInput.value = draft.prep || "";
    cookTimeInput.value = draft.cook || "";
    descriptionInput.value = draft.description || "";
    regionInput.value = draft.region || "";
    testedInput.checked = !!draft.tested;
    // Bản nháp tách riêng 2 mảng chữ -> ghép lại theo chỉ số, bù chuỗi rỗng nếu độ dài lệch nhau
    const quickList = draft.quickSteps || [];
    const textList = draft.steps || [];
    const count = Math.min(MAX_STEPS, Math.max(quickList.length, textList.length));
    steps = [];
    for (let i = 0; i < count; i++) {
        steps.push({ quick: quickList[i] || "", text: textList[i] || "", file: null, preview: "" });
    }
    NUTRIENTS.forEach(nutrientId => {
        const element = document.getElementById(nutrientId);
        if (!element || !draft.nutrition) return;
        element.value = draft.nutrition[nutrientId] || "";
        element.dataset.manual = element.value !== "" ? "1" : ""; // Giữ giá trị cũ cho tới khi bấm "TÍNH TỰ ĐỘNG"
    });
    renderAllSteps();
    showRegionHint();
    draftIngredients = draft.ingredients || [];
}

form.addEventListener("input", scheduleDraft);
draftBtn.addEventListener("click", () => saveDraft(true));
draftClearBtn.addEventListener("click", () => {
    if (!window.confirm("Xóa bản nháp và làm mới biểu mẫu?")) return;
    clearDraft();
    window.location.reload();
});

/* ===== Điền biểu mẫu từ công thức mẫu / cải tiến (fork) ===== */

/**
 * Tạo chuỗi "chữ ký" đại diện cho tập nguyên liệu (`id|qty|unit` đã sắp xếp)
 * nhằm phát hiện người dùng đã thay đổi nguyên liệu so với công thức gốc khi cải tiến hay chưa.
 * @param {Array<Object>} list Danh sách nguyên liệu.
 * @returns {string} Chuỗi khóa chuẩn hóa để so sánh bằng nhau.
 */
function ingredientKey(list) {
    return (list || [])
        .map(item => item.ingredientId + "|" + Number(item.qty) + "|" + item.unit)
        .sort()
        .join(",");
}

/** Kiểm tra biểu mẫu hiện tại đã có dữ liệu nhập hay chưa (dùng trước khi ghi đè bằng công thức mẫu). */
function formHasContent() {
    return !isDraftEmpty(collectDraft());
}

/**
 * Điền sẵn nội dung biểu mẫu từ một công thức có sẵn và lưu dấu vết vào `baseRecipe` để kiểm tra khác biệt lúc đăng.
 * Ảnh món ăn và ảnh từng bước không sao chép để người dùng tự tải ảnh thật của mình.
 * @param {Object} recipe Dữ liệu công thức gốc tải từ `/recipes/:id`.
 * @param {"template"|"fork"} mode `"template"` dùng làm khung mẫu; `"fork"` tạo bản cải tiến liên kết `forkOf` và bắt buộc sửa nội dung.
 */
function fillFormFromRecipe(recipe, mode) {
    nameInput.value = recipe.name || recipe.title || "";

    const opt = Array.from(categoryInput.options).find(option => option.value === recipe.category || option.textContent.trim() === recipe.category);
    categoryInput.value = opt ? opt.value : "";

    priceInput.value = recipe.costTotal ? new Intl.NumberFormat("vi-VN").format(recipe.costTotal) : "";
    servingsInput.value = recipe.baseServings || 1;
    prepTimeInput.value = recipe.prepTime || "";
    cookTimeInput.value = recipe.cookTime || "";
    descriptionInput.value = recipe.description || "";

    // Khôi phục vùng miền từ mảng `tags` của công thức gốc (nếu khớp quy tắc)
    const regionTag = (recipe.tags || []).find(tag => REGION_RULES[tag]);
    regionInput.value = regionTag || "";
    regionApplied = "";
    showRegionHint();

    // Ghép hướng dẫn ngắn gọn và cụ thể theo số thứ tự; không sao chép ảnh của công thức gốc
    const quickList = recipe.quickSteps || [];
    const detailList = recipe.steps || [];
    const count = Math.min(MAX_STEPS, Math.max(quickList.length, detailList.length));
    steps.forEach(step => { if (step.preview) URL.revokeObjectURL(step.preview); });
    steps = [];
    for (let i = 0; i < count; i++) {
        const detail = detailList[i];
        let text = detail ? (Array.isArray(detail.text) ? detail.text.join("\n") : (detail.text || "")) : "";
        // Công thức gốc thiếu mô tả cụ thể ở bước i -> tạm lấy nội dung bước ngắn gọn để hai danh sách khớp nhau
        if (!text.trim()) text = quickList[i] || "";
        steps.push({ quick: quickList[i] || "", text, file: null, preview: "" });
    }
    renderAllSteps();

    // Tách phần số từ chuỗi dinh dưỡng (vd. `"520 kcal"` → `520`) và đánh dấu đã có giá trị thủ công
    const nutrition = recipe.nutrition || {};
    NUTRIENTS.forEach(nutrientId => {
        const element = document.getElementById(nutrientId);
        if (!element) return;
        element.value = firstNumber(nutrition[nutrientId]);
        element.dataset.manual = element.value !== "" ? "1" : "";
    });

    // Chuyển nguyên liệu sang định dạng của `createIngredientPicker` (nếu picker chưa khởi tạo xong thì lưu tạm vào `draftIngredients`)
    const items = (recipe.ingredients || []).map(item => ({ ingredientId: item.ingredientId, qty: item.qty, unit: item.unit }));
    if (picker) picker.setItems(items);
    else draftIngredients = items;

    // Lưu mốc so sánh cho hàm `validate()` lúc đăng tải
    baseRecipe = {
        mode,
        id: recipe.id,
        name: recipe.name || recipe.title || "",
        ingredientKey: ingredientKey(items),
        stepTexts: steps.map(step => normalizeText(step.text)) // Nội dung từng bước đúng tại thời điểm điền từ bản gốc
    };

    startFromCurrent.hidden = false;
    if (mode === "fork") {
        startFromCurrent.innerHTML = `Đang <b>cải tiến</b> từ: <a href="${esc(window.NomNom.recipeUrl(recipe.id))}">${esc(baseRecipe.name)}</a>. Bạn cần <b>đổi tên</b>, <b>đổi nguyên liệu</b> và <b>sửa ít nhất 1 bước</b> mới đăng được.`;
    } else {
        startFromCurrent.innerHTML = `Đang dùng mẫu: <b>${esc(baseRecipe.name)}</b>. Hãy đặt tên mới và sửa lại cho đúng cách nấu của bạn.`;
    }
    setStatus("Đã điền sẵn nội dung. Hình ảnh món và ảnh từng bước bạn cần tự thêm.", "info");
    scheduleDraft();
}

/**
 * Tải công thức theo `recipeId` (kèm `history: 0` để không tính vào Lịch sử xem) và đổ vào biểu mẫu.
 * Hỏi xác nhận nếu biểu mẫu hiện tại đang có nội dung.
 * @param {string} recipeId Mã công thức nguồn.
 * @param {"template"|"fork"} mode Chế độ áp dụng.
 */
async function useRecipe(recipeId, mode) {
    if (formHasContent() && !window.confirm("Thay nội dung đang nhập bằng công thức này?")) return;
    try {
        const recipe = await api.get("/recipes/" + encodeURIComponent(recipeId), { history: 0 });
        fillFormFromRecipe(recipe, mode);
        nameSuggestions.hidden = true;
        nameInput.focus();
    } catch (error) {
        setStatus("Không tải được công thức: " + (error.message || ""), "error");
    }
}

/** Điền các tùy chọn công thức mẫu từ hằng số `TEMPLATES` vào thẻ `<select id="template-select">`. */
function renderTemplates() {
    TEMPLATES.forEach(template => {
        const opt = document.createElement("option");
        opt.value = template.id;
        opt.textContent = template.label;
        templateSelect.appendChild(opt);
    });
}

templateApplyBtn.addEventListener("click", () => {
    if (!templateSelect.value) { setStatus("Hãy chọn một món mẫu trước.", "error"); return; }
    useRecipe(templateSelect.value, "template");
});

/* ===== Gợi ý công thức trùng tên khi gõ ===== */

let nameTimer = null;

/**
 * Khi người dùng nhập tên món từ 3 ký tự trở lên, tìm tối đa 4 món tương tự trên NomNom
 * để gợi ý dùng làm mẫu nhằm hạn chế đăng trùng lặp.
 */
async function suggestByName() {
    const query = nameInput.value.trim();
    if (query.length < 3) { nameSuggestions.hidden = true; return; }
    try {
        const data = await api.get("/recipes", { q: query, limit: 4 });
        // Loại trừ chính công thức gốc đang dùng làm mẫu/cải tiến (nếu có)
        const items = (data.items || []).filter(item => !baseRecipe || item.id !== baseRecipe.id);
        if (!items.length) { nameSuggestions.hidden = true; return; }
        nameSuggestions.innerHTML =
            `<li class="name-suggestions__title">Món này đã có trên NomNom, bạn có muốn dùng làm mẫu?</li>` +
            items.map(item => `
                <li class="name-suggestions__item">
                    <a href="${esc(window.NomNom.recipeUrl(item.id))}" target="_blank" rel="noopener">${esc(item.name || item.title)}</a>
                    <button type="button" data-use-recipe="${esc(item.id)}">DÙNG LÀM MẪU</button>
                </li>`).join("");
        nameSuggestions.hidden = false;
    } catch (error) {
        nameSuggestions.hidden = true;
    }
}

// Debounce 400 ms để tránh gửi truy vấn tìm kiếm sau mỗi lần nhấn phím
nameInput.addEventListener("input", () => {
    clearTimeout(nameTimer);
    nameTimer = setTimeout(suggestByName, 400);
});

nameSuggestions.addEventListener("click", event => {
    const btn = event.target.closest("[data-use-recipe]");
    if (btn) useRecipe(btn.dataset.useRecipe, "template");
});

/* ===== Gợi ý điều chỉnh nguyên liệu theo vùng miền ===== */

/** Hiển thị dòng gợi ý nêm nếm và nút áp dụng nhanh tương ứng với vùng miền đang chọn. */
function showRegionHint() {
    const rule = REGION_RULES[regionInput.value];
    regionHint.hidden = !rule;
    regionApplyBtn.hidden = !rule;
    regionHint.textContent = rule ? rule.hint : "";
}

regionInput.addEventListener("change", () => {
    regionApplied = "";
    showRegionHint();
});

// Áp dụng quy tắc vùng miền bằng cách nhân định lượng nguyên liệu tương ứng với hệ số; chặn bấm lặp (`regionApplied`) để không nhân dồn
regionApplyBtn.addEventListener("click", () => {
    const region = regionInput.value;
    const rule = REGION_RULES[region];
    if (!rule || !picker) return;
    if (regionApplied === region) { setStatus(`Đã áp dụng gợi ý ${region} rồi.`, "info"); return; }

    const changed = [];
    const items = picker.getItems().map(item => {
        const factor = rule.change[item.ingredientId];
        if (!factor || !(Number(item.qty) > 0)) return item;
        const newQty = Math.round(Number(item.qty) * factor * 10) / 10; // Làm tròn 1 chữ số thập phân
        changed.push(`${item.name}: ${item.qty} → ${newQty} ${item.unit}`);
        return { ...item, qty: newQty };
    });

    if (!changed.length) { setStatus("Công thức chưa có nguyên liệu nào cần chỉnh theo gợi ý này.", "info"); return; }
    picker.setItems(items);
    regionApplied = region;
    setStatus("Đã chỉnh theo " + region + ": " + changed.join("; "), "ok");
});

/* ===== Tự động tính giá trị dinh dưỡng từ nguyên liệu ===== */

/** Tải bảng hàm lượng dinh dưỡng theo 100 g và trọng lượng đơn vị đếm từ `/data/nutrition.json`. */
async function loadNutritionData() {
    try {
        const response = await fetch("/data/nutrition.json");
        if (!response.ok) throw new Error(response.status);
        nutritionData = await response.json();
    } catch (error) {
        nutritionData = null;
        nutritionAutoBtn.disabled = true;
        nutritionAutoNote.textContent = "Không tải được dữ liệu dinh dưỡng, bạn hãy tự nhập.";
    }
}

/** Tải bảng quy đổi đơn vị đo (`catalogUnits`) từ `/ingredients` phục vụ tính toán khối lượng ra gram. */
async function loadUnits() {
    try {
        const data = await api.get("/ingredients");
        catalogUnits = data.units || {};
    } catch (error) {
        catalogUnits = {};
    }
}

/**
 * Quy đổi số lượng của một nguyên liệu sang gram:
 * khối lượng và thể tích nhân với `unit.toBase` (tạm xấp xỉ 1 ml ≈ 1 g),
 * đơn vị đếm (quả, củ, ổ...) tra bảng `nutritionData.gramsPerUnit`.
 * @param {Object} item Mục nguyên liệu từ `ingredient-picker`.
 * @returns {number|null} Khối lượng quy đổi tính bằng gram, hoặc `null` nếu không đủ dữ liệu quy đổi.
 */
function gramsOf(item) {
    const qty = Number(item.qty);
    if (!(qty > 0)) return null;
    const unit = catalogUnits[item.unit];
    if (!unit) return null;
    if (unit.dimension === "mass") return qty * unit.toBase;     // g, kg
    if (unit.dimension === "volume") return qty * unit.toBase;   // ml, lít, muỗng: tạm xấp xỉ 1 ml ≈ 1 g
    const perUnit = nutritionData.gramsPerUnit[item.ingredientId]; // quả, củ, ổ...
    return perUnit ? qty * perUnit : null;
}

/**
 * Cộng dồn giá trị dinh dưỡng của mọi nguyên liệu có dữ liệu (`per100g × gram / 100`) rồi chia cho số khẩu phần
 * để ước tính dinh dưỡng trên 1 khẩu phần. Không ghi đè các ô người dùng đã tự sửa (`dataset.manual === "1"`).
 */
function calcNutrition() {
    if (!nutritionData) return;
    const items = pickerItems;
    const servings = toInt(servingsInput.value) || 1;
    const total = { calories: 0, carbs: 0, protein: 0, fat: 0, sodium: 0, fiber: 0 };
    const missing = [];
    let counted = 0;

    items.forEach(item => {
        const per100 = nutritionData.per100g[item.ingredientId];
        const grams = per100 ? gramsOf(item) : null;
        if (!per100 || grams == null) { if (Number(item.qty) > 0) missing.push(item.name); return; }
        NUTRIENTS.forEach(nutrientId => { total[nutrientId] += (per100[nutrientId] || 0) * grams / 100; });
        counted++;
    });

    if (!counted) {
        if (items.length) nutritionAutoNote.textContent = "Chưa tính được: hãy nhập số lượng cho nguyên liệu.";
        return;
    }

    // Bảo toàn các ô người dùng đã nhập thủ công; chỉ điền tự động các ô còn lại
    NUTRIENTS.forEach(nutrientId => {
        const element = document.getElementById(nutrientId);
        if (!element || element.dataset.manual === "1") return;
        const perServing = total[nutrientId] / servings;
        element.value = nutrientId === "calories" || nutrientId === "sodium" ? Math.round(perServing) : Math.round(perServing * 10) / 10;
    });

    let note = `Đã tự tính cho 1 khẩu phần (công thức ${servings} khẩu phần) từ ${counted} nguyên liệu. Bạn vẫn có thể sửa lại.`;
    if (missing.length) note += " Chưa có dữ liệu: " + missing.join(", ") + ".";
    nutritionAutoNote.textContent = note;
}

// Đánh dấu ô dinh dưỡng đã được sửa tay để lần tự tính kế tiếp không ghi đè
NUTRIENTS.forEach(nutrientId => {
    document.getElementById(nutrientId)?.addEventListener("input", event => {
        event.target.dataset.manual = event.target.value !== "" ? "1" : "";
    });
});

// Nút "TÍNH TỰ ĐỘNG": xóa toàn bộ cờ thủ công và tính lại tất cả chỉ số dinh dưỡng
nutritionAutoBtn.addEventListener("click", () => {
    NUTRIENTS.forEach(nutrientId => {
        const element = document.getElementById(nutrientId);
        if (element) element.dataset.manual = "";
    });
    calcNutrition();
    scheduleDraft();
});

servingsInput.addEventListener("change", calcNutrition);
servingsInput.closest(".small-input__wrapper")?.addEventListener("click", calcNutrition);

/* ===== Kiểm tra hợp lệ dữ liệu biểu mẫu ===== */

/**
 * Kiểm tra toàn bộ quy tắc hợp lệ trước khi tải ảnh và đăng công thức:
 * tên (≥ 3 ký tự), danh mục, khẩu phần (≥ 1), tổng thời gian (≥ 1 phút), mô tả (≥ 10 ký tự),
 * ít nhất 1 ảnh món ăn, nguyên liệu có định lượng > 0, bước hướng dẫn cụ thể không bỏ trống,
 * ràng buộc khác biệt khi dùng mẫu/cải tiến (fork), và giá trị dinh dưỡng không âm.
 * Cuộn mượt và focus vào trường lỗi đầu tiên nếu có.
 * @returns {boolean} `true` nếu toàn bộ dữ liệu hợp lệ.
 */
function validate() {
    clearErrors();
    const errors = [];
    const add = (element, msg) => errors.push(showError(element, msg));

    if (nameInput.value.trim().length < 3) add(nameInput, "Vui lòng nhập tên công thức (ít nhất 3 ký tự).");
    if (!categoryInput.value) add(categoryInput, "Vui lòng chọn danh mục.");
    if (!(toInt(servingsInput.value) >= 1)) add(servingsInput.closest(".input-field"), "Khẩu phần phải từ 1 trở lên.");
    if (toInt(prepTimeInput.value) + toInt(cookTimeInput.value) < 1) add(prepTimeInput.closest(".input-field"), "Nhập thời gian chuẩn bị hoặc thời gian nấu (phút).");
    if (descriptionInput.value.trim().length < 10) add(descriptionInput, "Vui lòng mô tả món ăn (ít nhất 10 ký tự).");
    if (!gallery.length) add(galleryPreviews, "Vui lòng thêm ít nhất 1 hình ảnh món ăn.");

    const ingredients = pickerItems;
    if (!ingredients.length) add(document.getElementById("ingredient-picker"), "Vui lòng thêm ít nhất 1 nguyên liệu.");
    else if (ingredients.some(i => !(Number(i.qty) > 0))) {
        const noQty = ingredients.filter(i => !(Number(i.qty) > 0)).map(i => i.name).join(", ");
        add(document.getElementById("ingredient-picker"), "Nhập số lượng (lớn hơn 0) cho tất cả nguyên liệu. Còn thiếu: " + noQty + ".");
    }

    const filled = steps.filter(step => step.text.trim());
    if (!filled.length) add(addStepBtn, "Vui lòng thêm ít nhất 1 bước trong hướng dẫn cụ thể.");
    else steps.forEach((step, i) => {
        if (!step.text.trim()) add(stepsContainer.querySelector(`[data-step-text="${i}"]`), `Bước ${i + 1} ở Hướng dẫn cụ thể đang để trống: hãy nhập nội dung hoặc xóa bước.`);
    });

    // Dùng mẫu hoặc cải tiến đều bắt buộc đổi tên khác công thức gốc để tránh trùng lặp nội dung
    if (baseRecipe && normalizeText(nameInput.value) === normalizeText(baseRecipe.name)) {
        add(nameInput, "Hãy đặt tên mới, khác với tên công thức gốc.");
    }
    // Chế độ cải tiến (`fork`) yêu cầu thêm: phải sửa cả danh sách nguyên liệu lẫn ít nhất 1 bước làm
    if (baseRecipe && baseRecipe.mode === "fork") {
        if (ingredients.length && ingredientKey(ingredients) === baseRecipe.ingredientKey) {
            add(document.getElementById("ingredient-picker"), "Bạn cần thay đổi nguyên liệu (thêm, bớt hoặc đổi số lượng) so với công thức gốc.");
        }
        const nowTexts = steps.map(step => normalizeText(step.text));
        const sameSteps = nowTexts.length === baseRecipe.stepTexts.length && nowTexts.every((text, i) => text === baseRecipe.stepTexts[i]);
        if (filled.length && sameSteps) add(addStepBtn, "Bạn cần sửa nội dung ít nhất 1 bước so với công thức gốc.");
    }

    NUTRIENTS.forEach(nutrientId => {
        const element = document.getElementById(nutrientId);
        if (element && element.value !== "" && !(Number(element.value) >= 0)) add(element, "Giá trị dinh dưỡng phải là số không âm.");
    });

    const first = errors.find(Boolean);
    if (first) {
        first.scrollIntoView({ behavior: "smooth", block: "center" });
        if (typeof first.focus === "function") first.focus({ preventScroll: true });
    }
    return errors.length === 0;
}

/* ===== Đóng gói dữ liệu và gửi đăng tải ===== */

/**
 * Đóng gói các ô dinh dưỡng kèm đơn vị chuẩn (`kcal`, `g`, `mg`) theo quy ước 1 khẩu phần giống `/data/db.json`.
 * @returns {Object} Đối tượng `nutrition` gửi trong payload công thức.
 */
function nutritionPayload() {
    const get = elementId => document.getElementById(elementId)?.value.trim() || "";
    const unitOf = { calories: " kcal", carbs: "g", protein: "g", fat: "g", sodium: " mg", fiber: "g" };
    // Giá trị dinh dưỡng luôn biểu diễn cho 1 khẩu phần (`servings: 1`) để thống nhất với công thức mẫu
    const out = { servings: 1 };
    NUTRIENTS.forEach(nutrientId => { out[nutrientId] = get(nutrientId) ? get(nutrientId) + unitOf[nutrientId] : ""; });
    return out;
}

/** Khóa/mở nút gửi và nút lưu nháp trong quá trình tải ảnh và gửi công thức để chống bấm đúp. */
function setBusy(busy) {
    submitting = busy;
    submitBtn.disabled = busy;
    draftBtn.disabled = busy;
    submitBtn.value = busy ? "ĐANG ĐĂNG..." : "ĐĂNG TẢI CÔNG THỨC";
}

/**
 * Xử lý sự kiện gửi biểu mẫu theo 4 bước tuần tự:
 * 1. Xác nhận phiên đăng nhập (nếu đã đổi sang tài khoản khác với chủ bản nháp thì tải lại trang).
 * 2. Kiểm tra hợp lệ toàn bộ biểu mẫu (`validate()`).
 * 3. Nén và tải tuần tự từng ảnh bìa/thư viện và ảnh bước lên `/uploads` kèm thanh tiến độ.
 * 4. Gửi `POST /recipes`, xóa bản nháp và chuyển sang trang chi tiết công thức vừa tạo.
 * @param {SubmitEvent} event Sự kiện gửi biểu mẫu.
 */
async function handleSubmit(event) {
    event.preventDefault();
    if (submitting) return;

    // Bước 1: Kiểm tra phiên đăng nhập (mở popup nếu hết phiên) và bảo vệ chống gửi nhầm sang tài khoản khác
    try {
        if (!window.NomNomAuth || typeof window.NomNomAuth.requireLogin !== "function") {
            throw new Error("Chức năng đăng nhập chưa sẵn sàng, vui lòng tải lại trang.");
        }
        const user = await window.NomNomAuth.requireLogin();
        if (user.id !== draftOwnerId) {
            location.reload();
            return;
        }
    } catch (error) {
        if (error && error.message) setStatus(error.message, "error");
        else setStatus("Bạn cần đăng nhập để đăng tải công thức.", "error");
        return;
    }

    // Bước 2: Kiểm tra hợp lệ dữ liệu biểu mẫu
    if (!validate()) { setStatus("Vui lòng kiểm tra lại các mục được đánh dấu đỏ.", "error"); return; }

    setBusy(true);
    try {
        // Bước 3: Nén và tải từng ảnh lên `/uploads`, cập nhật tiến độ theo tỉ lệ `done / (totalImages + 1)`
        const stepFiles = steps.filter(step => step.text.trim());
        const totalImages = gallery.length + stepFiles.filter(step => step.file).length;
        let done = 0;
        const bump = () => { done++; setStatus(`Đang tải ảnh ${done}/${totalImages}...`, "info", totalImages ? done / (totalImages + 1) : 0); };
        setStatus(totalImages ? `Đang tải ảnh 0/${totalImages}...` : "Đang đăng công thức...", "info", 0);

        const galleryUrls = [];
        for (const image of gallery) { galleryUrls.push(await uploadFile(image.file)); bump(); }
        const stepPayload = [];
        for (const step of stepFiles) {
            let image = "";
            if (step.file) { image = await uploadFile(step.file); bump(); }
            stepPayload.push({ text: step.text.trim(), image });
        }

        // Bước 4: Đóng gói và gửi công thức tới `/recipes`
        setStatus("Đang đăng công thức...", "info", totalImages / (totalImages + 1));
        const prepTime = toInt(prepTimeInput.value);
        const cookTime = toInt(cookTimeInput.value);
        const servings = toInt(servingsInput.value) || 1;
        const description = descriptionInput.value.trim();
        const payload = {
            name: nameInput.value.trim(),
            title: nameInput.value.trim(),
            description,
            summary: description,
            image: galleryUrls[0],
            gallery: galleryUrls,
            category: categoryName(),
            time: prepTime + cookTime,
            prepTime,
            cookTime,
            servings,
            baseServings: servings,
            costTotal: toInt(priceInput.value),
            ingredients: pickerItems.map(i => ({
                ingredientId: i.ingredientId, name: i.name, quantity: Number(i.qty), qty: Number(i.qty), unit: i.unit
            })),
            quickSteps: steps.map(step => step.quick.trim()).filter(Boolean),
            steps: stepPayload,
            nutrition: nutritionPayload(),
            // Dùng đúng nhãn vùng miền (`"Miền Bắc"`, ...) khớp với bộ lọc ở `/pages/category.html`
            tags: regionInput.value ? [regionInput.value] : [],
            tested: testedInput.checked,
            forkOf: baseRecipe && baseRecipe.mode === "fork" ? baseRecipe.id : null
        };
        const res = await api.post("/recipes", payload);
        if (!res || !res.id) throw new Error("Không lưu được công thức. Hãy thử lại.");

        clearDraft();
        setStatus("Đăng tải thành công! Đang chuyển tới công thức của bạn...", "ok", 1);
        window.location.href = window.NomNom.recipeUrl(res.id);
    } catch (error) {
        setBusy(false);
        const fieldMap = { name: nameInput, title: nameInput, category: categoryInput, description: descriptionInput };
        if (error && error.field && fieldMap[error.field]) showError(fieldMap[error.field], error.message);
        setStatus((error && error.message) || "Đăng tải thất bại, vui lòng thử lại.", "error");
        if (error && error.status === 401) window.NomNomAuth?.open?.("login");
    }
}

form.addEventListener("submit", handleSubmit);

/* ===== Mục lục cuộn theo trang (Scrollspy) ===== */

/**
 * Tô sáng mục đang điền trên thanh mục lục bên phải (`.toc`), tiết lưu theo khung hình với `requestAnimationFrame`.
 */
function initScrollSpy() {
    const items = [...document.querySelectorAll('.toc a[href^="#"]')]
        .map(link => ({ link, section: document.getElementById(link.getAttribute("href").slice(1)) }))
        .filter(item => item.section);
    if (items.length === 0) return;

    let activeLink = null;
    let ticking = false;

    /** Gắn trạng thái `.is-current`/`.is-active` cho mục lục đang hiển thị. */
    function setActive(link) {
        if (link === activeLink) return;
        activeLink = link;
        document.querySelectorAll(".toc .is-current").forEach(element => element.classList.remove("is-current"));
        document.querySelectorAll(".toc .is-active").forEach(element => element.classList.remove("is-active"));
        (link.closest("li") || link).classList.add("is-current");
        link.closest(".toc__group")?.classList.add("is-active");
    }

    /** Tính toán section gần vạch `SCROLLSPY_OFFSET` nhất ở lần cuộn hiện tại. */
    function update() {
        ticking = false;
        let current = items[0];
        let bestTop = -Infinity;
        items.forEach(item => {
            const top = item.section.getBoundingClientRect().top;
            if (top <= SCROLLSPY_OFFSET && top > bestTop) { bestTop = top; current = item; }
        });
        if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) current = items[items.length - 1];
        setActive(current.link);
    }

    /** Gom sự kiện cuộn vào tối đa 1 lượt tính trên mỗi khung hình. */
    function requestUpdate() {
        if (ticking) return;
        ticking = true;
        window.requestAnimationFrame(update);
    }

    window.addEventListener("scroll", requestUpdate, { passive: true });
    window.addEventListener("resize", requestUpdate);
    window.addEventListener("load", requestUpdate);
    update();
}

/* ===== Khởi tạo trang ===== */

/** Tải danh sách danh mục từ `/categories` và điền các thẻ `<option>` vào ô chọn danh mục. */
async function loadCategories() {
    try {
        const data = await api.get("/categories");
        (data.items || []).forEach(category => {
            const opt = document.createElement("option");
            opt.value = category.id;
            opt.textContent = category.name;
            categoryInput.appendChild(opt);
        });
    } catch (e) {
        setStatus("Không tải được danh mục: " + (e.message || ""), "error");
    }
}

/**
 * Điểm khởi chạy trang đăng tải công thức:
 * kiểm tra đăng nhập, thiết lập khóa bản nháp theo tài khoản và chế độ (`new`/`fork`), bảo vệ bfcache,
 * tải song song danh mục/đơn vị/dinh dưỡng, khôi phục công thức cải tiến và bản nháp, rồi gắn `ingredient-picker`.
 */
async function init() {
    const auth = window.NomNomAuth;
    await auth?.ready;
    if (!auth?.user) {
        const next = location.pathname + location.search + location.hash;
        location.replace("/?login=1&next=" + encodeURIComponent(next));
        return;
    }

    const page = form.closest("main");
    draftOwnerId = auth.user.id;
    const forkId = new URLSearchParams(location.search).get("fork");
    const draftType = forkId ? "fork:" + encodeURIComponent(forkId) : "new";
    draftKey = DRAFT_KEY_PREFIX + encodeURIComponent(draftOwnerId) + ":" + draftType;
    // Chốt ngay bộ hẹn lưu nháp còn dang dở khi rời trang và ẩn `main` để ảnh chụp bfcache không lộ dữ liệu người dùng cũ
    window.addEventListener("pagehide", () => {
        if (draftTimer !== null) saveDraft(false);
        page.hidden = true;
    });
    // Nếu quay lại trang từ bộ nhớ đệm lịch sử (bfcache), tải lại trang để kiểm tra lại phiên đăng nhập hiện tại
    window.addEventListener("pageshow", event => {
        if (event.persisted) location.reload();
    });
    auth.onChange(user => {
        if (user?.id !== draftOwnerId) page.hidden = true;
    });

    [servingsInput, prepTimeInput, cookTimeInput].forEach(bindStepper);
    renderTemplates();
    await Promise.all([loadCategories(), loadUnits(), loadNutritionData()]);

    if (forkId) {
        try {
            const recipe = await api.get("/recipes/" + encodeURIComponent(forkId), { history: 0 });
            fillFormFromRecipe(recipe, "fork");
        } catch (error) {
            setStatus("Không tìm thấy công thức để cải tiến.", "error");
        }
    }

    const draft = loadDraft();
    applyDraft(draft);
    if (draft && !isDraftEmpty(draft)) {
        draftClearBtn.hidden = false;
        setStatus("Đã khôi phục bản nháp gần nhất. Hãy chọn lại ảnh trước khi đăng.", "info");
    }

    try {
        picker = await createIngredientPicker(document.getElementById("ingredient-picker"), {
            onChange(items) {
                pickerItems = items;
                calcNutrition();
                scheduleDraft();
            }
        });
        if (draftIngredients.length) picker.setItems(draftIngredients);
    } catch (error) {
        console.error(error);
    }

    // Dừng hiển thị nếu tài khoản đã đăng xuất/chuyển người trong lúc đang tải dữ liệu bất đồng bộ
    if (auth.user?.id !== draftOwnerId) return;
    draftReady = true;
    page.hidden = false;
    renderAllSteps();
    initScrollSpy();
}

init().catch(error => console.error(error));
