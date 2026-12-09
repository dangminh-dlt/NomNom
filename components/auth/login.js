/**
 * Bộ xử lý form Đăng nhập (`.site-login__form`) trong popup xác thực.
 *
 * Chức năng:
 * - Chuyển ô `email` sang nhận cả email lẫn tên đăng nhập (`type="text"`).
 * - Kiểm tra bắt buộc phía client qua `NomNomAuth.validateForm` rồi gửi `POST /auth/login`
 *   tới `/services/store.js` để đối chiếu mật khẩu băm PBKDF2.
 *
 * Phụ thuộc: `window.NomNomAuth` (`/components/auth/auth.js`), phần tử `.site-login__form`.
 * Xuất toàn cục: không có (IIFE tự khởi chạy, chống gắn trùng bằng `form.dataset.initialized`).
 */
(function () {
    "use strict";

    /* ===== Tham chiếu DOM & cấu hình ô định danh ===== */

    const form = document.querySelector(".site-login__form");
    // Dừng nếu trang không có form, chưa nạp auth.js hoặc form này đã được khởi tạo trước đó.
    if (!form || !window.NomNomAuth || form.dataset.initialized) return;
    form.dataset.initialized = "true";
    const auth = window.NomNomAuth;
    const idInput = form.elements.email;
    const submit = form.querySelector(".site-auth__submit");

    // Chuyển ô email thành ô định danh đa năng để người dùng nhập email hoặc tên đăng nhập đều hợp lệ.
    idInput.type = "text";
    idInput.setAttribute("autocomplete", "username");
    idInput.dataset.requiredMessage = "Bạn hãy nhập email hoặc tên đăng nhập.";
    const label = form.querySelector('label[for="' + idInput.id + '"]');
    if (label) label.textContent = "Email hoặc tên đăng nhập";

    /* ===== Xử lý gửi form đăng nhập ===== */

    form.addEventListener("submit", event => {
        event.preventDefault(); // Chặn gửi form GET mặc định làm lộ mật khẩu lên URL.
        if (submit.disabled || !auth.validateForm(form)) return;
        const label0 = submit.textContent;
        submit.disabled = true;
        submit.textContent = "Đang đăng nhập...";
        // Gửi yêu cầu đăng nhập qua /services/store.js (so mật khẩu với bản băm PBKDF2 đã lưu).
        auth.http("POST", "/auth/login", { identifier: idInput.value.trim(), password: form.elements.password.value })
            .then(data => {
                // Thành công: cập nhật phiên, đóng popup và chuyển tới trang đích ?next= nếu có.
                auth.submitted(data.user);
            })
            .catch(err => {
                // Ánh xạ lỗi có tên trường (field) về đúng ô nhập; lỗi chung thì hiện ở khung trạng thái form.
                const name = err.field === "identifier" ? "email" : err.field;
                const input = name && form.elements[name];
                if (input && input.matches && input.matches("input")) {
                    auth.setFieldError(input, err.message);
                    input.focus();
                } else {
                    auth.showMessage(form, err.message);
                }
            })
            // Luôn khôi phục trạng thái nút gửi sau khi hoàn tất dù thành công hay thất bại.
            .then(() => {
                submit.disabled = false;
                submit.textContent = label0;
            });
    });
})();
