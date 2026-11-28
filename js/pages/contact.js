(function () {
  const form = document.getElementById("contact-form");
  if (!form) return;
  const statusEl = form.querySelector(".contact__status");
  const submitButton = form.querySelector("button[type=submit]");
  function say(text, ok) { statusEl.textContent = text; statusEl.hidden = false; statusEl.className = "contact__status " + (ok ? "is-ok" : "is-err"); }
  form.addEventListener("submit", function (e) {
    e.preventDefault();
    const fields = form.elements;
    const data = {
      name: fields.name.value.trim(),
      email: fields.email.value.trim(),
      message: fields.message.value.trim()
    };
    if (!data.name || !data.email || !data.message) return say("Bạn hãy điền đủ họ tên, email và nội dung.", false);
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(data.email)) return say("Bạn hãy nhập địa chỉ email hợp lệ.", false);
    submitButton.disabled = true;
    NomNom.data.post("/contact", data).then(function () {
      form.reset(); say("Cảm ơn bạn! Góp ý đã được lưu trên trình duyệt này.", true);
    }).catch(function (err) { say(err.message, false); }).then(function () { submitButton.disabled = false; });
  });
})();
