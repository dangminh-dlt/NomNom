/**
 * Bộ xử lý form Đăng ký (`.site-signup__form`) trong popup xác thực.
 *
 * Chức năng:
 * - Kiểm tra quy tắc tên đăng nhập (3–24 ký tự `[a-z0-9_.]`), độ dài mật khẩu (>= 6 ký tự)
 *   và khớp mật khẩu xác nhận ngay ở phía client.
 * - Gửi `POST /auth/register` tới `/services/store.js` để tạo tài khoản mới và mở phiên đăng nhập.
 *
 * Phụ thuộc: `window.NomNomAuth` (`/components/auth/auth.js`), phần tử `.site-signup__form`.
 * Xuất toàn cục: không có (IIFE tự khởi chạy, chống gắn trùng bằng `form.dataset.initialized`).
 */
(function () {
    "use strict";

    /* ===== Tham chiếu DOM ===== */

    const form = document.querySelector(".site-signup__form");
    if (!form || !window.NomNomAuth || form.dataset.initialized) return;
    form.dataset.initialized = "true";
    const auth = window.NomNomAuth;
    const password = form.elements.password;
    const confirmation = form.elements.confirmPassword;
    const username = form.elements.username;
    const submit = form.querySelector(".site-auth__submit");

    /* ===== Kiểm tra hợp lệ phía client ===== */

    /**
     * Đối chiếu ô xác nhận mật khẩu với ô mật khẩu chính bằng `setCustomValidity`.
     * Đồng thời phát sự kiện `change` khi ô xác nhận đang báo lỗi để giao diện tự xoá lỗi ngay lúc sửa khớp.
     */
    function checkConfirmation() {
        const mismatch = confirmation.value && confirmation.value !== password.value;
        confirmation.setCustomValidity(mismatch ? "Mật khẩu xác nhận chưa trùng khớp." : "");
        // Khi sửa mật khẩu gốc, kích hoạt kiểm tra lại nếu ô xác nhận đang hiển thị lỗi.
        if (confirmation.hasAttribute("aria-invalid")) {
            confirmation.dispatchEvent(new Event("change", { bubbles: true }));
        }
    }

    /**
     * Kiểm tra định dạng tên tài khoản (3–24 ký tự thường không dấu, số, `_`, `.`)
     * và độ dài mật khẩu tối thiểu 6 ký tự. `/services/store.js` vẫn xác thực lại các quy tắc này.
     */
    function checkRules() {
        const usernameValue = username.value.trim().toLowerCase();
        username.setCustomValidity(usernameValue && !/^[a-z0-9_.]{3,24}$/.test(usernameValue)
            ? "Tên tài khoản gồm 3–24 ký tự: chữ thường không dấu, số, dấu _ hoặc ." : "");
        password.setCustomValidity(password.value && password.value.length < 6
            ? "Mật khẩu cần ít nhất 6 ký tự." : "");
    }

    // Xoá thông báo customValidity ngay khi người dùng chỉnh sửa; luật chi tiết sẽ đánh giá lại lúc submit.
    username.addEventListener("input", () => username.setCustomValidity(""));
    password.addEventListener("input", () => password.setCustomValidity(""));
    password.addEventListener("input", checkConfirmation);
    confirmation.addEventListener("input", checkConfirmation);

    /* ===== Xử lý gửi form đăng ký ===== */

    form.addEventListener("submit", event => {
        event.preventDefault();
        if (submit.disabled) return;
        checkRules();
        checkConfirmation(); // Kiểm tra lại cả trường hợp trình duyệt tự điền (autofill).
        if (!auth.validateForm(form)) return;
        const label0 = submit.textContent;
        submit.disabled = true;
        submit.textContent = "Đang đăng ký...";
        // Tạo tài khoản mới trong /services/store.js (băm mật khẩu PBKDF2 và tạo phiên đăng nhập).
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
