/* Bộ chọn nguyên liệu cho trang Đăng tải công thức. Đây là ES module: upload.js nạp bằng
// import { createIngredientPicker } from "/js/pages/ingredient-picker.js".
// Người dùng gõ để tìm nguyên liệu, chọn từ danh sách gợi ý, rồi nhập số lượng và đơn vị cho từng dòng. */
// MAX_SUGGESTIONS: số gợi ý tối đa. instanceCount: đếm số bộ chọn trên trang để tạo id không trùng.
const MAX_SUGGESTIONS = 12;
let instanceCount = 0;

// Bỏ dấu tiếng Việt và chữ hoa để tìm "thit bo" vẫn ra "Thịt bò".
// Dùng hàm escape chung của data.js để không có nhiều bản riêng.
const escapeHTML = window.NomNom.esc;

function normalize(text) {
  return String(text ?? "")
  .normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "")
  .replace(/đ/g, "d")
  .replace(/Đ/g, "D")
  .toLowerCase()
  .trim();
}

// Lấy nguyên liệu + đơn vị từ kho dữ liệu: GET /ingredients -> { items, units }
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

// Đổi chữ trong ô số lượng thành số; ô trống hoặc không phải số thì trả về null.
function toQty(value) {
  if (value === "" || value == null) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

// Tạo bộ chọn trong phần tử root. options.onChange được gọi mỗi khi danh sách nguyên liệu thay đổi.
// Trả về object có getItems, setItems, clear, destroy để upload.js đọc và ghi dữ liệu.
export async function createIngredientPicker(root, options = {}) {
  if (!root) throw new Error("createIngredientPicker: thiếu element gốc");

  const onChange = typeof options.onChange === "function" ? options.onChange : function() {};

  let ingredients;
  let units;

  try {
    ({ ingredients, units } = await loadCatalog());
  } catch (error) {
    // Không tải được danh mục (thường do mở file trực tiếp bằng file://): hiện lỗi trong khung và dừng.
    root.innerHTML = `<p class="ingredient-picker__error">Không tải được dữ liệu nguyên liệu. Hãy mở trang qua một web server (không mở trực tiếp bằng file://).</p>`;
    throw error;
  }

  // Ghép tên và các tên gọi khác (aliases) rồi bỏ dấu một lần, để lúc gõ chỉ cần so chuỗi.
  ingredients.forEach((ingredient) => {
    ingredient.searchText = normalize(
      [ingredient.name].concat(ingredient.aliases || []).join(" ")
    );
  });

  let items = [];
  let matches = [];

  const instanceId = "ip-" + (++instanceCount);

  root.classList.add("ingredient-picker");
  // Khung bộ chọn: ô tìm kiểu combobox (role, aria-expanded, aria-controls cho trình đọc màn hình),
  // danh sách gợi ý (listbox) và bảng các nguyên liệu đã chọn (sheet).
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

  function findIngredient(ingredientId) {
    return ingredients.find((ingredient) => {
      return ingredient.id === ingredientId;
    });
  }

  // Đơn vị được phép của một nguyên liệu: lấy danh sách riêng nếu có, không thì lấy mọi đơn vị cùng loại
  // (khối lượng: g, kg; thể tích: ml, lít; đếm: quả, củ...).
  function allowedUnits(ingredient) {
    if (!ingredient) return [];
    if (Array.isArray(ingredient.units) && ingredient.units.length > 0) {
      return ingredient.units.filter((unitId) => {return units[unitId]; });
    }

    return Object.keys(units).filter((unitId) => {
      return units[unitId].dimension === ingredient.dimension;
    });
  }

  function unitLabel(unitId) {
    return (units[unitId] && units[unitId].label) || unitId;
  }

  function nameOf(item) {
    const ingredient = findIngredient(item.ingredientId);
    return ingredient ? ingredient.name : item.ingredientId;
  }

  // Vẽ lại các viên tên đã chọn và bảng số lượng, rồi đóng danh sách gợi ý.
  function render() {
    renderPills();
    renderRows();
    closeList();
  }

  function renderPills() {
    els.pills.innerHTML = items.map((item, index) => {
      const name = escapeHTML(nameOf(item));
      return `<span class="ingredient-picker__pill">${name}<button type="button" class="ingredient-picker__pill-remove" data-remove-index="${index}" aria-label="Xóa ${name}">x</button></span>`;
    }).join("");
  }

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

  // Lọc nguyên liệu chưa chọn và có chứa chữ đang gõ, tối đa MAX_SUGGESTIONS mục.
  function renderSuggestions() {
    const query = normalize(els.input.value); //value entered into the search box
    const chosenIds = items.map((item) => { return item.ingredientId; });

    matches = ingredients
      .filter((ingredient) => { return !chosenIds.includes(ingredient.id); })
      .filter((ingredient) => { return !query || ingredient.searchText.includes(query); })
      .slice(0, MAX_SUGGESTIONS);

    if (matches.length === 0) {
      const hadQuery = query !== "";//hadQuery true if query is not null -> there're input value but no match, false if query is null -> no input
      closeList();
      els.noMatch.hidden = !hadQuery;//noMatch is hidden if there're no query, not hidden if there's query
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

  function closeList() {
    matches = [];
    els.list.hidden = true;
    els.list.innerHTML = "";
    els.noMatch.hidden = true;
    els.input.setAttribute("aria-expanded", "false");
  }

  //changing data
  function getItems() {
    return items.map((item) => {
      return { ingredientId: item.ingredientId, name: nameOf(item), qty: item.qty, unit: item.unit };
    });
  }

  // Nạp danh sách có sẵn (ví dụ từ bản nháp hoặc công thức mẫu). Bỏ nguyên liệu không có trong danh mục;
  // đơn vị không hợp lệ thì dùng đơn vị mặc định.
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

  function clear() {
    setItems([]);
  }

  // Báo cho trang đăng tải biết danh sách đã đổi.
  function emit() {
    onChange(getItems());
  }

  function addItem(ingredient) {
    if(!ingredient) return;

    items.push({ ingredientId: ingredient.id, qty: null, unit: ingredient.defaultUnit });
    els.input.value = "";
    render();
    emit();
    els.input.focus();
  }

  function removeItem(index) {
    if (index < 0 || index >= items.length) return;
    items.splice(index, 1);
    render();
    emit();
  }

  els.input.addEventListener("input", renderSuggestions);
  els.input.addEventListener("focus", renderSuggestions);

  // isComposing: bỏ qua lúc đang gõ dấu bằng bộ gõ (Unikey...). Enter chỉ thêm khi còn đúng một gợi ý;
  // Backspace trong ô trống xoá nguyên liệu cuối cùng.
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
  
  // Dùng pointerdown thay cho click để chọn được trước khi ô nhập mất focus làm đóng danh sách.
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
  
  // Ủy quyền sự kiện (event delegation): một listener trên cả bảng xử lý ô số lượng của mọi dòng.
  els.sheet.addEventListener("input", (event) => {
    const input = event.target.closest('[data-field="qty"]');
    if (!input) return;
    const row = input.closest("[data-row]");
    items[Number(row.dataset.row)].qty = toQty(input.value);
    emit(); //no render() so the input keeps focus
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

  // Bấm ra ngoài bộ chọn thì đóng danh sách gợi ý.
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