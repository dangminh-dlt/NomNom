/**
 * Bộ chọn nguyên liệu tương tác dạng ES module dùng cho trang Đăng tải công thức (`/pages/upload.html`).
 *
 * Cách nạp từ `/scripts/pages/upload.js`:
 * `import { createIngredientPicker } from "/components/ingredient-picker/ingredient-picker.js";`
 *
 * Cho phép người dùng gõ tìm nguyên liệu không phân biệt dấu tiếng Việt, chọn từ danh sách gợi ý
 * chuẩn trong kho dữ liệu, rồi nhập số lượng và đơn vị đo hợp lệ cho từng dòng.
 *
 * Phụ thuộc: `window.NomNom.esc` (`/services/data.js`), `window.NomNomStore` (`/services/store.js`).
 * Xuất ES module: `createIngredientPicker`.
 */

/* ===== Cấu hình & tiện ích xử lý chuỗi/số liệu ===== */

/** Số gợi ý nguyên liệu tối đa hiển thị cùng lúc trong danh sách thả xuống. */
const MAX_SUGGESTIONS = 12;
/** Bộ đếm số thực thể bộ chọn đã tạo trên trang để sinh thuộc tính `id` không trùng nhau. */
let instanceCount = 0;

// Tái sử dụng hàm thoát ký tự HTML dùng chung của /services/data.js để chống XSS nhất quán.
const escapeHTML = window.NomNom.esc;

/**
 * Chuẩn hoá chuỗi tiếng Việt (bỏ dấu, đổi `đ`/`Đ` -> `d`, hạ chữ thường) để tìm "thit bo" vẫn khớp "Thịt bò".
 * @param {unknown} text Văn bản đầu vào.
 * @returns {string} Chuỗi chuẩn hoá không dấu.
 */
function normalize(text) {
  return String(text ?? "")
  .normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "")
  .replace(/đ/g, "d")
  .replace(/Đ/g, "D")
  .toLowerCase()
  .trim();
}

/**
 * Tải danh mục nguyên liệu chuẩn và bảng đơn vị đo từ `/services/store.js` (`GET /ingredients`).
 * @returns {Promise<{ ingredients: Array<object>, units: Record<string, object> }>} Danh sách nguyên liệu và bản đồ đơn vị.
 */
async function loadCatalog() {
  const response = await window.NomNomStore.run("GET", "/ingredients");
  if (response.status >= 400) throw new Error(`Không tải được nguyên liệu (${response.status})`);
  const data = response.data;
  let units = data.units || {};
  if (Array.isArray(units)) {
    const map = {};
    units.forEach((unit) => { map[unit.id || unit.label] = unit; });
    units = map;
  }
  return { ingredients: data.items || [], units };
}

/**
 * Chuyển giá trị từ ô nhập số lượng sang kiểu `number` hữu hạn; trả `null` nếu ô trống hoặc không hợp lệ.
 * @param {unknown} value Giá trị thô từ ô nhập.
 * @returns {number | null} Số lượng hợp lệ hoặc `null`.
 */
function toQty(value) {
  if (value === "" || value == null) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

/* ===== Hàm khởi tạo bộ chọn nguyên liệu ===== */

/**
 * Gắn bộ chọn nguyên liệu vào phần tử `root` và trả về bộ phương thức điều khiển dữ liệu.
 * @param {HTMLElement} root Phần tử DOM chứa toàn bộ giao diện bộ chọn.
 * @param {{ onChange?: (items: Array<{ ingredientId: string, name: string, qty: number | null, unit: string }>) => void }} [options] Tuỳ chọn cấu hình.
 * @returns {Promise<{ getItems: Function, setItems: Function, clear: Function, destroy: Function }>} Giao diện đọc/ghi và huỷ bộ chọn.
 */
export async function createIngredientPicker(root, options = {}) {
  if (!root) throw new Error("createIngredientPicker: thiếu element gốc");

  const onChange = typeof options.onChange === "function" ? options.onChange : function() {};

  let ingredients;
  let units;

  try {
    ({ ingredients, units } = await loadCatalog());
  } catch (error) {
    // Thường xảy ra khi mở trực tiếp bằng file:// nên fetch db.json bị chặn; hiện hướng dẫn trong khung và dừng.
    root.innerHTML = `<p class="ingredient-picker__error">Không tải được dữ liệu nguyên liệu. Hãy mở trang qua một web server (không mở trực tiếp bằng file://).</p>`;
    throw error;
  }

  // Tiền xử lý sẵn chuỗi tìm kiếm (tên chính + tên gọi khác bỏ dấu) để lúc gõ chỉ cần so chuỗi nhanh.
  ingredients.forEach((ingredient) => {
    ingredient.searchText = normalize(
      [ingredient.name].concat(ingredient.aliases || []).join(" ")
    );
  });

  /* ----- Khởi tạo khung DOM & tra cứu danh mục ----- */

  let items = [];
  let matches = [];

  const instanceId = "ip-" + (++instanceCount);

  root.classList.add("ingredient-picker");
  // Dựng khung combobox có đầy đủ thuộc tính ARIA (combobox/listbox), danh sách gợi ý và bảng dòng số lượng (sheet).
  root.innerHTML =
    `<div class="ingredient-picker__combobox">
      <div class="ingredient-picker__search">
        <span class="ingredient-picker__pills" data-part="pills"></span>
        <input class="ingredient-picker__input" data-part="input" type="text"
          autocomplete="off" spellcheck="false" placeholder="Tìm nguyên liệu"
          role="combobox" aria-autocomplete="list" aria-expanded="false"
          aria-controls="${instanceId}-list" />
      </div>
      <ul class="ingredient-picker__suggestions" data-part="list" id="${instanceId}-list" role="listbox" hidden></ul>
      <p class="ingredient-picker__no-match" data-part="no-match" role="status" hidden>Không tìm thấy nguyên liệu</p>
    </div>
    <div class="ingredient-picker__sheet" data-part="sheet"></div>`;

  const els = {
    pills: root.querySelector('[data-part="pills"]'),
    input: root.querySelector('[data-part="input"]'),
    list: root.querySelector('[data-part="list"]'),
    noMatch: root.querySelector('[data-part="no-match"]'),
    sheet: root.querySelector('[data-part="sheet"]')
  };

  /** Tìm đối tượng nguyên liệu chuẩn trong danh mục theo `ingredientId`. */
  function findIngredient(ingredientId) {
    return ingredients.find((ingredient) => {
      return ingredient.id === ingredientId;
    });
  }

  /**
   * Trả về danh sách mã đơn vị hợp lệ cho một nguyên liệu: ưu tiên danh sách `units` khai báo riêng,
   * nếu không có thì lấy tất cả đơn vị cùng đại lượng đo (`mass`, `volume`, `count`).
   * @param {object | undefined} ingredient Đối tượng nguyên liệu chuẩn.
   * @returns {string[]} Mảng mã đơn vị được phép chọn.
   */
  function allowedUnits(ingredient) {
    if (!ingredient) return [];
    if (Array.isArray(ingredient.units) && ingredient.units.length > 0) {
      return ingredient.units.filter((unitId) => {return units[unitId]; });
    }

    return Object.keys(units).filter((unitId) => {
      return units[unitId].dimension === ingredient.dimension;
    });
  }

  /** Lấy nhãn hiển thị của một đơn vị đo theo mã `unitId`. */
  function unitLabel(unitId) {
    return (units[unitId] && units[unitId].label) || unitId;
  }

  /** Lấy tên hiển thị tiếng Việt của một mục đã chọn từ danh mục chuẩn. */
  function nameOf(item) {
    const ingredient = findIngredient(item.ingredientId);
    return ingredient ? ingredient.name : item.ingredientId;
  }

  /* ----- Hàm hiển thị giao diện ----- */

  /** Vẽ lại toàn bộ thẻ viên (pills), bảng nhập số lượng và đóng danh sách gợi ý. */
  function render() {
    renderPills();
    renderRows();
    closeList();
  }

  /** Vẽ các thẻ viên nguyên liệu đã chọn nằm ngay trước ô tìm kiếm. */
  function renderPills() {
    els.pills.innerHTML = items.map((item, index) => {
      const name = escapeHTML(nameOf(item));
      return `<span class="ingredient-picker__pill">${name}<button type="button" class="ingredient-picker__pill-remove" data-remove-index="${index}" aria-label="Xóa ${name}">x</button></span>`;
    }).join("");
  }

  /** Vẽ bảng chi tiết từng nguyên liệu kèm ô nhập số lượng, danh sách đơn vị và nút xoá dòng. */
  function renderRows() {
    if (items.length === 0) {
      els.sheet.innerHTML = `<p class="ingredient-picker__sheet-empty">Chưa có nguyên liệu nào</p>`;
      return;
    }

    els.sheet.innerHTML = items.map((item, index) => {
      const name = escapeHTML(nameOf(item));

      const optionsHtml = allowedUnits(findIngredient(item.ingredientId)).map((unitId) => {
        const selected = unitId === item.unit ? " selected" : "";
        return `<option value="${escapeHTML(unitId)}"${selected}>${escapeHTML(unitLabel(unitId))}</option>`;
      }).join("");

      return `<div class="ingredient-picker__row" data-row="${index}">
          <span class="ingredient-picker__name">${name}</span>
          <input class="ingredient-picker__qty" data-field="qty" type="number" inputmode="decimal" min="0" step="any" placeholder="SL" value="${item.qty ?? ""}" aria-label="Số lượng ${name}" />
          <select class="ingredient-picker__unit" data-field="unit" aria-label="Đơn vị của ${name}">${optionsHtml}</select>
          <button type="button" class="ingredient-picker__remove" data-action="remove" aria-label="Xóa ${name}">x</button>
        </div>`;
    }).join("");
  }

  /** Lọc các nguyên liệu chưa chọn khớp với từ khoá đang gõ (tối đa `MAX_SUGGESTIONS`) và cập nhật danh sách gợi ý. */
  function renderSuggestions() {
    const query = normalize(els.input.value); // Chuỗi người dùng vừa gõ đã chuẩn hoá không dấu.
    const chosenIds = items.map((item) => { return item.ingredientId; });

    matches = ingredients
      .filter((ingredient) => { return !chosenIds.includes(ingredient.id); })
      .filter((ingredient) => { return !query || ingredient.searchText.includes(query); })
      .slice(0, MAX_SUGGESTIONS);

    if (matches.length === 0) {
      const hadQuery = query !== ""; // Chỉ hiện dòng "Không tìm thấy" khi người dùng thực sự đã nhập từ khoá.
      closeList();
      els.noMatch.hidden = !hadQuery;
      return;
    }

    els.list.innerHTML = matches.map((ingredient, index) => {
      return `<li class="ingredient-picker__option" role="option" data-option="${index}">
        <span class="ingredient-picker__option-name">${escapeHTML(ingredient.name)}</span>
        <span class="ingredient-picker__option-unit">${escapeHTML(unitLabel(ingredient.defaultUnit))}</span>
      </li>`;
    }).join("");

    els.list.hidden = false;
    els.noMatch.hidden = true;
    els.input.setAttribute("aria-expanded", "true");
  }

  /** Đóng và xoá nội dung danh sách gợi ý, đồng bộ `aria-expanded="false"`. */
  function closeList() {
    matches = [];
    els.list.hidden = true;
    els.list.innerHTML = "";
    els.noMatch.hidden = true;
    els.input.setAttribute("aria-expanded", "false");
  }

  /* ----- Đọc/ghi dữ liệu & thao tác danh sách ----- */

  /** Trả về bản sao mảng nguyên liệu hiện tại kèm tên hiển thị cho caller (`/scripts/pages/upload.js`). */
  function getItems() {
    return items.map((item) => {
      return { ingredientId: item.ingredientId, name: nameOf(item), qty: item.qty, unit: item.unit };
    });
  }

  /**
   * Nạp sẵn danh sách nguyên liệu (ví dụ khi khôi phục bản nháp hoặc cải tiến từ công thức có sẵn).
   * Bỏ qua mục không có trong danh mục chuẩn và tự chuyển về đơn vị mặc định nếu đơn vị không hợp lệ.
   * @param {Array<{ ingredientId?: string, qty?: number | string | null, unit?: string }>} nextItems Danh sách cần nạp.
   */
  function setItems(nextItems) {
    items = [];

    (nextItems || []).forEach((candidate) => {
      const ingredient = candidate && findIngredient(candidate.ingredientId);
      if (!ingredient) return;

      const unitOptions = allowedUnits(ingredient);
      const unit = unitOptions.includes(candidate.unit) ? candidate.unit : ingredient.defaultUnit;

      items.push({ ingredientId: ingredient.id, qty: toQty(candidate.qty), unit: unit});
    });

    render();
    emit();
  }

  /** Xoá toàn bộ nguyên liệu đã chọn. */
  function clear() {
    setItems([]);
  }

  /** Phát dữ liệu danh sách mới nhất tới callback `options.onChange`. */
  function emit() {
    onChange(getItems());
  }

  /**
   * Thêm một nguyên liệu từ danh mục vào cuối danh sách, xoá trắng ô tìm kiếm và giữ focus để nhập tiếp.
   * @param {object} ingredient Đối tượng nguyên liệu chuẩn cần thêm.
   */
  function addItem(ingredient) {
    if(!ingredient) return;

    items.push({ ingredientId: ingredient.id, qty: null, unit: ingredient.defaultUnit });
    els.input.value = "";
    render();
    emit();
    els.input.focus();
  }

  /**
   * Xoá nguyên liệu tại vị trí `index`, vẽ lại giao diện và thông báo thay đổi.
   * @param {number} index Chỉ số dòng cần xoá trong `items`.
   */
  function removeItem(index) {
    if (index < 0 || index >= items.length) return;
    items.splice(index, 1);
    render();
    emit();
  }

  /* ----- Gắn sự kiện người dùng & xuất API điều khiển ----- */

  els.input.addEventListener("input", renderSuggestions);
  els.input.addEventListener("focus", renderSuggestions);

  // Bỏ qua khi bộ gõ tiếng Việt (IME/Unikey) đang ghép dấu; Enter chọn nhanh khi chỉ còn 1 gợi ý;
  // Backspace lúc ô tìm rỗng sẽ xoá nhanh nguyên liệu cuối cùng.
  els.input.addEventListener("keydown", (event) => {
    if (event.isComposing) return;

    if (event.key === "Enter") {
      event.preventDefault();
      if(matches.length === 1) addItem(matches[0]);
      return;
    }

    if(event.key === "Escape") {
      closeList();
      return;
    }

    if (event.key === "Backspace" && els.input.value === "" && items.length > 0) {
      removeItem(items.length - 1);
    }
  });

  // Dùng pointerdown (kèm preventDefault) thay cho click để chọn mục trước khi ô input bị blur làm đóng danh sách.
  els.list.addEventListener("pointerdown", (event) => {
    const option = event.target.closest("[data-option]");
    if(!option) return;
    event.preventDefault();
    addItem(matches[Number(option.dataset.option)]);
  });

  els.pills.addEventListener("click", (event) => {
    const button = event.target.closest("[data-remove-index]");
    if (!button) return;
    removeItem(Number(button.dataset.removeIndex));
    els.input.focus();
  });

  // Uỷ quyền sự kiện trên toàn bảng sheet: cập nhật số lượng trực tiếp không gọi render() để giữ nguyên focus ô đang gõ.
  els.sheet.addEventListener("input", (event) => {
    const input = event.target.closest('[data-field="qty"]');
    if (!input) return;
    const row = input.closest("[data-row]");
    items[Number(row.dataset.row)].qty = toQty(input.value);
    emit(); // Không gọi render() để ô nhập số lượng không bị mất focus và vị trí con trỏ.
  });

  els.sheet.addEventListener("change", (event) => {
    const select = event.target.closest('[data-field="unit"]');
    if(!select) return;
    const row = select.closest("[data-row]");
    items[Number(row.dataset.row)].unit = select.value;
    emit();
  });

  els.sheet.addEventListener("click", (event) => {
    const button = event.target.closest('[data-action="remove"]');
    if (!button) return;
    removeItem(Number(button.closest("[data-row]").dataset.row));
    els.input.focus();
  });

  /** Đóng danh sách gợi ý khi người dùng bấm ra ngoài phạm vi phần tử `root`. */
  function handleOutsidePointerDown(event) {
    if (!root.contains(event.target)) closeList();
  }

  document.addEventListener("pointerdown", handleOutsidePointerDown);

  render();
  emit();

  return {
    getItems: getItems,
    setItems: setItems,
    clear: clear,
    destroy: () => {
      document.removeEventListener("pointerdown", handleOutsidePointerDown);
      root.classList.remove("ingredient-picker");
      root.innerHTML = "";
    }
  };
}
