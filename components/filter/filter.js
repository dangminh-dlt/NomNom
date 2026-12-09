/**
 * Hành vi đóng/mở nhóm bộ lọc (accordion) dùng chung cho trang Danh mục (`/pages/category.html`)
 * và trang Kết quả theo tủ lạnh (`/pages/fridge-results.html`).
 *
 * Chỉ đảm nhiệm bật/tắt lớp `is-open` và `aria-expanded` trên từng nhóm bộ lọc;
 * việc thu thập lựa chọn và lọc công thức do script riêng của mỗi trang xử lý.
 *
 * Phụ thuộc: không có (chạy độc lập với markup `.filter-group__trigger`).
 * Xuất toàn cục: không có (IIFE tự khởi chạy).
 */
(function () {
  "use strict";

  /* ===== Khởi tạo nút đóng/mở nhóm bộ lọc ===== */

  // Mỗi nút tiêu đề nhóm (Đạm, Rau củ...) bật/tắt lớp is-open trên phần tử cha để CSS ẩn/hiện danh sách ô chọn.
  document.querySelectorAll(".filter-group__trigger").forEach(function (btn) {
    btn.addEventListener("click", function () {
      const group = btn.parentElement;
      const open = !group.classList.contains("is-open");
      group.classList.toggle("is-open", open);
      // Đồng bộ trạng thái mở/đóng cho trình đọc màn hình.
      btn.setAttribute("aria-expanded", open ? "true" : "false");
    });
  });
})();
