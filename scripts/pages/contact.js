/**
 * Bộ điều khiển trang Liên hệ (`/contact.html`).
 *
 * Phụ thuộc:
 * - `/services/store.js` & `/services/data.js` (`NomNom.data.post("/contact", data)`)
 *
 * Luồng chính:
 * Kiểm tra hợp lệ các trường họ tên, email và nội dung góp ý ngay trên trình duyệt,
 * sau đó lưu góp ý qua `NomNom.data.post("/contact")` (do `/services/store.js` lưu vào `localStorage`
 * vì ứng dụng không dùng máy chủ gửi thư) và hiển thị thông báo trạng thái dưới biểu mẫu.
 */
(function () {
  /* ===== Tham chiếu DOM ===== */

  const form = document.getElementById("contact-form");
  if (!form) return;
  const statusEl = form.querySelector(".contact__status");
  const submitButton = form.querySelector("button[type=submit]");

  /* ===== Hàm tiện ích ===== */

  /**
   * Hiển thị dòng trạng thái phản hồi ngay dưới biểu mẫu liên hệ.
   * @param {string} text Nội dung thông báo cần hiển thị.
   * @param {boolean} ok `true` để gắn kiểu thành công (`is-ok`), `false` cho kiểu lỗi (`is-err`).
   */
  function say(text, ok) { statusEl.textContent = text; statusEl.hidden = false; statusEl.className = "contact__status " + (ok ? "is-ok" : "is-err"); }

  /* ===== Gắn sự kiện gửi biểu mẫu ===== */

  form.addEventListener("submit", function (e) {
    // Chặn hành vi tải lại trang mặc định của form để kiểm tra và lưu bằng JavaScript
    e.preventDefault();
    const fields = form.elements;
    const data = {
      name: fields.name.value.trim(),
      email: fields.email.value.trim(),
      message: fields.message.value.trim()
    };
    // Kiểm tra phía trình duyệt: bắt buộc đủ 3 trường và email đúng cấu trúc tối thiểu `a@b.c`
    if (!data.name || !data.email || !data.message) return say("Bạn hãy điền đủ họ tên, email và nội dung.", false);
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(data.email)) return say("Bạn hãy nhập địa chỉ email hợp lệ.", false);
    // Khóa nút gửi trong lúc lưu để tránh gửi trùng; mở lại trong `.then()` cuối ở cả nhánh thành công lẫn lỗi
    submitButton.disabled = true;
    NomNom.data.post("/contact", data).then(function () {
      form.reset(); say("Cảm ơn bạn! Góp ý đã được lưu trên trình duyệt này.", true);
    }).catch(function (err) { say(err.message, false); }).then(function () { submitButton.disabled = false; });
  });
})();
