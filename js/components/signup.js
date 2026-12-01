/* Form Signup: kiểm tra phía client rồi đăng ký qua NomNom.data. */
(function () {
    "use strict";
    const form = document.querySelector(".site-signup__form");
    if (!form || !window.NomNomAuth || form.dataset.initialized) return;
    form.dataset.initialized = "true";
    const auth = window.NomNomAuth;
    const password = form.elements.password;
    const confirmation = form.elements.confirmPassword;
    const username = form.elements.username;
    const submit = form.querySelector(".site-auth__submit");

    // Đặt lỗi cho ô "Xác nhận mật khẩu" nếu khác ô mật khẩu. setCustomValidity làm ô bị coi là không hợp lệ.
    function checkConfirmation() {
        const mismatch = confirmation.value && confirmation.value !== password.value;
        confirmation.setCustomValidity(mismatch ? "Mật khẩu xác nhận chưa trùng khớp." : "");
        // Khi sửa mật khẩu gốc, lỗi xác nhận đang hiện cũng được kiểm tra lại.
        if (confirmation.hasAttribute("aria-invalid")) {
            confirmation.dispatchEvent(new Event("change", { bubbles: true }));
        }
    }
    // Luật đặt tên tài khoản (3 đến 24 ký tự: a-z, 0-9, _ và .) và độ dài mật khẩu tối thiểu 6 ký tự.
    // store.js cũng kiểm tra lại các luật này, vì kiểm tra phía trình duyệt có thể bị bỏ qua.
    function checkRules() {
        const usernameValue = username.value.trim().toLowerCase();
        username.setCustomValidity(usernameValue && !/^[a-z0-9_.]{3,24}$/.test(usernameValue)
            ? "Tên tài khoản gồm 3–24 ký tự: chữ thường không dấu, số, dấu _ hoặc ." : "");
        password.setCustomValidity(password.value && password.value.length < 6
            ? "Mật khẩu cần ít nhất 6 ký tự." : "");
    }
    // Khi người dùng gõ lại thì xoá lỗi cũ; lỗi được tính lại lúc bấm Đăng ký.
    username.addEventListener("input", () => username.setCustomValidity(""));
    password.addEventListener("input", () => password.setCustomValidity(""));
    password.addEventListener("input", checkConfirmation);
    confirmation.addEventListener("input", checkConfirmation);

    form.addEventListener("submit", event => {
        event.preventDefault();
        if (submit.disabled) return;
        checkRules();
        checkConfirmation(); // Kiểm tra lại cả trường hợp trình duyệt tự điền.
        if (!auth.validateForm(form)) return;
        const label0 = submit.textContent;
        submit.disabled = true;
        submit.textContent = "Đang đăng ký...";
        // Tạo tài khoản: store.js băm mật khẩu, lưu người dùng mới vào localStorage và mở phiên đăng nhập.
        auth.http("POST", "/auth/register", {
            username: username.value.trim().toLowerCase(),
            email: form.elements.email.value.trim(),
            password: password.value
        }).then(data => {
            auth.submitted(data.user);
        }).catch(err => {
            const input = err.field && form.elements[err.field];
            if (input && input.matches && input.matches("input")) {
                auth.setFieldError(input, err.message);
                input.focus();
            } else {
                auth.showMessage(form, err.message);
            }
        }).then(() => {
            submit.disabled = false;
            submit.textContent = label0;
        });
    });
})();
