/* Trang Liên hệ (/contact.html): kiểm tra form góp ý rồi lưu qua NomNom.data.post("/contact").
// Không có máy chủ nhận thư: góp ý được store.js lưu vào localStorage của trình duyệt. */
(function () {
  const form = document.getElementById("contact-form");
  if (!form) return;
  const statusEl = form.querySelector(".contact__status");
  const submitButton = form.querySelector("button[type=submit]");
  // Hiện dòng thông báo dưới form; ok = true là thông báo thành công (xanh), false là lỗi (đỏ).
  function say(text, ok) { statusEl.textContent = text; statusEl.hidden = false; statusEl.className = "contact__status " + (ok ? "is-ok" : "is-err"); }
  form.addEventListener("submit", function (e) {
    // Chặn trình duyệt gửi form và tải lại trang; JS tự xử lý.
    e.preventDefault();
    const fields = form.elements;
    const data = {
      name: fields.name.value.trim(),
      email: fields.email.value.trim(),
      message: fields.message.value.trim()
    };
    // Kiểm tra phía trình duyệt trước khi lưu: đủ 3 ô và email đúng dạng a@b.c.
    if (!data.name || !data.email || !data.message) return say("Bạn hãy điền đủ họ tên, email và nội dung.", false);
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(data.email)) return say("Bạn hãy nhập địa chỉ email hợp lệ.", false);
    // Khóa nút trong lúc lưu để không gửi trùng; mở lại ở .then() cuối dù thành công hay lỗi.
    submitButton.disabled = true;
    NomNom.data.post("/contact", data).then(function () {
      form.reset(); say("Cảm ơn bạn! Góp ý đã được lưu trên trình duyệt này.", true);
    }).catch(function (err) { say(err.message, false); }).then(function () { submitButton.disabled = false; });
  });
})();
