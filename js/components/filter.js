/* Bộ lọc dùng chung (Danh mục món ăn + Công thức theo nguyên liệu tủ lạnh):
   bấm tên nhóm để mở/đóng danh sách ô chọn. Việc gửi bộ lọc do script của từng trang xử lý. */
(function () {
  "use strict";
  // Mỗi nút tên nhóm (Đạm, Rau củ...) bật/tắt lớp is-open trên khối cha; CSS dựa vào lớp này để hiện danh sách ô chọn.
  document.querySelectorAll(".filter-group__trigger").forEach(function (btn) {
    btn.addEventListener("click", function () {
      const group = btn.parentElement;
      const open = !group.classList.contains("is-open");
      group.classList.toggle("is-open", open);
      // Báo cho trình đọc màn hình biết nhóm đang mở hay đóng.
      btn.setAttribute("aria-expanded", open ? "true" : "false");
    });
  });
})();
