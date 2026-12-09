/**
 * Hộp thoại bộ lọc nhanh "Tủ lạnh" (`#fridge-dialog`) trên trang chủ.
 *
 * Luồng hoạt động:
 * - Mở hộp thoại khi bấm liên kết `.fridge-filter-link` (vẫn giữ link tới `/pages/fridge.html` khi tắt JS).
 * - Cho phép chọn nguyên liệu đang có cùng các nhóm bộ lọc nhãn (`data-tag-filter`), hiển thị bộ đếm
 *   theo từng nhóm và điều hướng sang `/pages/fridge-results.html?ingredients=nhom:id,...` cùng định dạng
 *   với `/scripts/pages/fridge.js`.
 *
 * Phụ thuộc: markup `#fridge-dialog`, `.fridge-filter-link`, `#fridge-form`, `#fridge-error`, `#fridge-close`.
 * Xuất toàn cục: không có (IIFE tự khởi chạy).
 */
(function () {
  "use strict";

  /* ===== Tham chiếu DOM ===== */

  const dialog = document.getElementById("fridge-dialog");
  const openLink = document.querySelector(".fridge-filter-link");
  if (!dialog || !openLink) return;

  const form = document.getElementById("fridge-form");
  const error = document.getElementById("fridge-error");
  const selects = dialog.querySelectorAll(".fridge-dialog__select");

  /* ===== Mở/đóng hộp thoại & nhóm lựa chọn ===== */

  // Chặn điều hướng mặc định sang /pages/fridge.html để mở nhanh hộp thoại ngay trên trang chủ.
  openLink.addEventListener("click", function (e) {
    e.preventDefault();
    error.hidden = true;
    dialog.showModal();
  });

  document.getElementById("fridge-close").addEventListener("click", function () {
    dialog.close();
  });

  // Chỉ đóng khi click trực tiếp lên phần nền tối (backdrop) của thẻ <dialog>, không đóng khi bấm nội dung bên trong.
  dialog.addEventListener("click", function (e) {
    if (e.target === dialog) dialog.close();
  });

  // Giới hạn tại mỗi thời điểm chỉ mở một ô danh sách xổ xuống để tránh che khuất các nút phía dưới.
  selects.forEach(function (select) {
    select.addEventListener("toggle", function () {
      if (!select.open) return;
      selects.forEach(function (other) {
        if (other !== select) other.open = false;
      });
    });
  });

  /* ===== Đếm lựa chọn & chuyển trang kết quả ===== */

  // Cập nhật huy hiệu số lượng mục đã chọn cạnh tên từng nhóm mỗi khi người dùng tick/bỏ tick.
  form.addEventListener("change", function () {
    error.hidden = true;
    selects.forEach(function (select) {
      const count = select.querySelectorAll("input:checked").length;
      select.querySelector(".fridge-dialog__count").textContent = count > 0 ? count : "";
    });
  });

  // Gom các checkbox đã chọn thành tham số URL dạng ingredients=dam:thit-bo,rau-cu:ca-chua&... rồi chuyển trang.
  form.addEventListener("submit", function (e) {
    e.preventDefault();
    const tokens = [], tags = {};
    form.querySelectorAll("input[type=checkbox]:checked").forEach(function (box) {
      // Nhóm có data-tag-filter (Chế độ ăn / Vùng miền / Ngân sách) được gửi thành tham số truy vấn riêng như fridge.js.
      if (box.hasAttribute("data-tag-filter")) (tags[box.name] = tags[box.name] || []).push(box.value);
      else tokens.push(box.name + ":" + box.value);
    });
    const tagNames = Object.keys(tags);
    // Không cho chuyển trang nếu người dùng chưa chọn bất kỳ nguyên liệu hay bộ lọc nào.
    if (tokens.length === 0 && tagNames.length === 0) {
      error.hidden = false;
      return;
    }
    const parts = [];
    // Mã hoá URL nhưng giữ nguyên ký tự ":" và "," để đường dẫn trên thanh địa chỉ gọn và dễ đọc.
    if (tokens.length) parts.push("ingredients=" + encodeURIComponent(tokens.join(",")).replace(/%3A/gi, ":").replace(/%2C/gi, ","));
    tagNames.forEach(function (tagName) { parts.push(tagName + "=" + encodeURIComponent(tags[tagName].join(","))); });
    window.location.href = "/pages/fridge-results.html?" + parts.join("&");
  });
})();
