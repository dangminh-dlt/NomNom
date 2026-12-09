/**
 * Tự động co cỡ chữ tên công thức để luôn hiển thị trọn vẹn và dễ đọc trong thẻ món.
 *
 * Quy tắc 2 bước:
 * 1. Thu nhỏ cỡ chữ cho vừa 1 dòng (không nhỏ hơn 70% cỡ gốc và tối thiểu `11px`).
 * 2. Nếu vẫn tràn ngang, chuyển sang tối đa 2 dòng (`-webkit-line-clamp: 2`) và tiếp tục
 *    thu nhỏ nếu cần (tối thiểu `11px`), đồng thời gắn `title` để xem tên đầy đủ khi di chuột.
 *
 * Tự chạy lại khi có thẻ món mới được chèn vào DOM (`MutationObserver`) hoặc khi đổi kích thước cửa sổ.
 * Phụ thuộc: không có (chạy độc lập).
 * Xuất toàn cục: không có (IIFE tự khởi chạy).
 */
(function () {
  "use strict";

  /* ===== Cấu hình bộ chọn & thuộc tính đặt lại ===== */

  const SELECTOR = ".recipe-name, .food-name, #recipe-title, .card__title-tag:not(.similar-title-tag)";
  const MIN_SIZE = 11;

  /** Danh sách thuộc tính inline cần xoá sạch trước khi đo lại cỡ chữ gốc từ CSS. */
  const RESET = ["font-size", "white-space", "overflow", "text-overflow", "display", "line-height", "-webkit-line-clamp", "-webkit-box-orient"];

  /* ===== Thuật toán co chữ vừa khung ===== */

  /**
   * Điều chỉnh cỡ chữ và số dòng cho một phần tử tên công thức sao cho vừa khung chứa.
   * @param {HTMLElement} element Phần tử hiển thị tên món cần căn chỉnh.
   */
  function fit(element) {
    RESET.forEach(function (propertyName) { element.style.removeProperty(propertyName); });
    const orig = parseFloat(getComputedStyle(element).fontSize);
    let size = orig;
    let guard = 0;
    // Bước 1: thu nhỏ cho vừa MỘT dòng, không nhỏ quá 70% cỡ gốc (và tối thiểu 11px) để tránh bé hơn chữ thân bài.
    const floor1 = Math.max(MIN_SIZE, orig * 0.7);
    while (element.scrollWidth > element.clientWidth && size - 0.5 >= floor1 && guard++ < 60) {
      size -= 0.5;
      element.style.setProperty("font-size", size + "px");
    }
    if (element.scrollWidth <= element.clientWidth + 1) return;
    // Bước 2: vẫn tràn ngang -> cho xuống tối đa 2 dòng ở cỡ 85% gốc, chỉ thu thêm nếu 2 dòng vẫn tràn chiều cao.
    element.style.setProperty("white-space", "normal");
    element.style.setProperty("display", "-webkit-box");
    element.style.setProperty("-webkit-box-orient", "vertical");
    element.style.setProperty("-webkit-line-clamp", "2");
    element.style.setProperty("line-height", "1.2");
    element.style.setProperty("overflow", "hidden");
    size = Math.max(MIN_SIZE, orig * 0.85);
    element.style.setProperty("font-size", size + "px");
    guard = 0;
    while (element.scrollHeight > element.clientHeight + 1 && size - 0.5 >= MIN_SIZE && guard++ < 60) {
      size -= 0.5;
      element.style.setProperty("font-size", size + "px");
    }
    if (!element.title) element.title = element.textContent.trim();
  }

  /** Quét và căn chỉnh toàn bộ phần tử tên công thức hiện có trên trang. */
  function fitAll() {
    document.querySelectorAll(SELECTOR).forEach(fit);
  }

  /* ===== Lập lịch & theo dõi thay đổi DOM ===== */

  let timer = 0;

  /** Gộp nhiều đợt thay đổi DOM/resize liên tiếp trong 60ms thành một lần đo lại duy nhất (debounce). */
  function schedule() {
    window.clearTimeout(timer);
    timer = window.setTimeout(fitAll, 60);
  }

  // Chỉ theo dõi childList (không theo dõi attributes/style) để việc chỉnh font-size không tự kích hoạt vòng lặp.
  new MutationObserver(schedule).observe(document.documentElement, { childList: true, subtree: true });
  window.addEventListener("resize", schedule);
  window.addEventListener("load", schedule);
  schedule();
})();
