/* Điều phối popup + xác thực (đăng ký, đăng nhập, phiên) qua NomNom.data. Xuất window.NomNomAuth. */
(function () {
    "use strict";
    if (window.NomNomAuth) return;

    const dialogs = {
        login: document.querySelector("[data-nomnom-login]"),
        signup: document.querySelector("[data-nomnom-signup]")
    };
    const availableDialogs = Object.values(dialogs).filter(Boolean);

    // activeDialog: popup đang mở. returnFocus: phần tử đã mở popup, để trả focus khi đóng.
    // savedBodyStyle: style cũ của body, để mở lại cuộn trang sau khi đóng popup.
    let activeDialog = null;
    let returnFocus = null;
    let savedBodyStyle = null;

    // Khoá cuộn trang phía sau popup. Bù thêm padding bằng bề rộng thanh cuộn để nội dung không bị giật sang phải.
    function lockBackground() {
        const body = document.body;
        savedBodyStyle = { overflow: body.style.overflow, paddingRight: body.style.paddingRight };
        const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
        if (scrollbarWidth > 0) {
            body.style.paddingRight = `${parseFloat(getComputedStyle(body).paddingRight) + scrollbarWidth}px`;
        }
        body.style.overflow = "hidden";
    }

    function unlockBackground() {
        if (!savedBodyStyle) return;
        document.body.style.overflow = savedBodyStyle.overflow;
        document.body.style.paddingRight = savedBodyStyle.paddingRight;
        savedBodyStyle = null;
    }

    function showMessage(form, message) {
        const status = form.querySelector(".site-auth__status");
        status.textContent = message;
        status.hidden = false;
    }

    // Hiện lỗi dưới một ô nhập. Dòng lỗi được nối với ô qua aria-describedby để trình đọc màn hình đọc kèm;
    // aria-invalid đánh dấu ô đang sai.
    function setFieldError(input, message) {
        const error = document.getElementById(input.getAttribute("aria-describedby"));
        if (message) input.setAttribute("aria-invalid", "true");
        else input.removeAttribute("aria-invalid");
        if (error) {
            error.textContent = message;
            error.hidden = !message;
        }
    }

    // Đọc kết quả kiểm tra có sẵn của trình duyệt (Constraint Validation API: validity) và đổi thành câu báo tiếng Việt.
    function getFieldError(input) {
        if (input.validity.valueMissing) return input.dataset.requiredMessage;
        if (input.validity.typeMismatch) return "Bạn hãy nhập địa chỉ email hợp lệ.";
        if (input.validity.customError) return input.validationMessage;
        return input.validity.valid ? "" : "Bạn hãy kiểm tra lại thông tin này.";
    }

    // Kiểm tra mọi ô bắt buộc của form, hiện lỗi từng ô và đưa focus tới ô sai đầu tiên. Trả về true nếu hợp lệ.
    function validateForm(form) {
        form.querySelector(".site-auth__status").hidden = true;
        let firstInvalid = null;
        form.querySelectorAll("input[required]").forEach(input => {
            // Tên/email có thể trim; tuyệt đối không thay đổi giá trị mật khẩu.
            if ((input.type === "text" && !input.hasAttribute("data-auth-password")) || input.type === "email") {
                input.value = input.value.trim();
            }
            const message = getFieldError(input);
            setFieldError(input, message);
            if (message && !firstInvalid) firstInvalid = input;
        });
        if (firstInvalid) firstInvalid.focus();
        return !firstInvalid;
    }

    // Đưa popup về trạng thái ban đầu khi đóng: xoá mật khẩu, ẩn lại mật khẩu, bỏ tick, xoá lỗi.
    function resetDialog(dialog) {
        dialog.querySelectorAll("input").forEach(input => {
            if (input.hasAttribute("data-auth-password")) {
                input.value = "";
                input.type = "password";
            }
            if (input.type === "checkbox") input.checked = false;
            input.setCustomValidity("");
            setFieldError(input, "");
        });
        dialog.querySelectorAll("[data-auth-password-toggle]").forEach(button => {
            button.setAttribute("aria-pressed", "false");
            button.setAttribute("aria-label", button.dataset.showLabel);
        });
        dialog.querySelector(".site-auth__status").hidden = true;
    }

    // Mở popup đăng nhập hoặc đăng ký. Đang mở popup này mà chuyển sang popup kia thì chỉ đổi popup,
    // không mở khoá cuộn và không trả focus ở giữa. showModal() làm phần nền không bấm được và cho đóng bằng Esc.
    function openPopup(action, trigger = document.activeElement) {
        const nextDialog = dialogs[action];
        if (!nextDialog) return false;
        if (activeDialog === nextDialog && nextDialog.open) return true;

        if (activeDialog) {
            const previousDialog = activeDialog;
            previousDialog.close();
            resetDialog(previousDialog);
        } else {
            returnFocus = trigger;
            lockBackground();
        }
        activeDialog = nextDialog;
        nextDialog.showModal();
        nextDialog.scrollTop = 0;
        // Cho trình duyệt cuộn bên trong dialog nếu màn hình/bàn phím làm vùng nhìn thấp.
        nextDialog.querySelector("input").focus();
        return true;
    }

    function closePopup(dialog) {
        if (dialog.open) dialog.close();
    }

    availableDialogs.forEach(dialog => {
        let backdropPressed = false;
        function outsideDialog(event) {
            const rect = dialog.getBoundingClientRect();
            return event.clientX < rect.left || event.clientX > rect.right ||
                event.clientY < rect.top || event.clientY > rect.bottom;
        }
        // Bấm ra vùng tối ngoài popup thì đóng. Phải nhấn xuống và thả ra đều ở ngoài,
        // để người dùng kéo chọn chữ trong ô nhập rồi thả chuột ra ngoài không làm đóng popup.
        dialog.addEventListener("pointerdown", event => {
            backdropPressed = event.target === dialog && outsideDialog(event);
        });
        dialog.addEventListener("click", event => {
            if (backdropPressed && event.target === dialog && outsideDialog(event)) closePopup(dialog);
            backdropPressed = false;

            const button = event.target.closest("button");
            if (!button) return;
            if (button.hasAttribute("data-auth-close")) closePopup(dialog);
            // Nút con mắt: đổi ô mật khẩu qua lại giữa type="password" (ẩn) và type="text" (hiện).
            if (button.hasAttribute("data-auth-password-toggle")) {
                const input = document.getElementById(button.getAttribute("aria-controls"));
                const visible = input.type === "password";
                input.type = visible ? "text" : "password";
                button.setAttribute("aria-pressed", String(visible));
                button.setAttribute("aria-label", visible ? button.dataset.hideLabel : button.dataset.showLabel);
            }
            if (button.hasAttribute("data-auth-pending")) {
                showMessage(button.closest("form"), button.dataset.authPending);
            }
        });
        dialog.addEventListener("cancel", event => {
            event.preventDefault();
            closePopup(dialog);
        });
        // Bẫy focus: Tab ở phần tử cuối quay về phần tử đầu (Shift+Tab thì ngược lại), focus không ra khỏi popup.
        dialog.addEventListener("keydown", event => {
            // Escape thuộc popup đang mở, không chuyển cho menu header phía sau.
            if (event.key === "Escape") {
                event.stopPropagation();
                return;
            }
            if (event.key !== "Tab") return;
            const focusable = [...dialog.querySelectorAll("a[href], button, input, select, textarea, [tabindex]")]
                .filter(element => !element.disabled && element.tabIndex >= 0 &&
                    element.getClientRects().length && getComputedStyle(element).visibility !== "hidden");
            const first = focusable[0];
            const last = focusable[focusable.length - 1];
            // Nối cuối về đầu (và ngược lại), tránh Tab đi ra thanh địa chỉ trình duyệt.
            if (event.shiftKey && document.activeElement === first) {
                event.preventDefault();
                last.focus();
            } else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault();
                first.focus();
            }
        });
        // Popup đóng hẳn: dọn form, mở cuộn trang, báo cho ai đang chờ đăng nhập (settlePending) và trả focus về nút đã mở popup.
        dialog.addEventListener("close", () => {
            // Khi chuyển Login → Signup, không trả focus hay mở cuộn nền giữa chừng.
            if (activeDialog !== dialog || dialog.open) return;
            resetDialog(dialog);
            activeDialog = null;
            unlockBackground();
            settlePending();
            const visible = element => element?.isConnected && element.getClientRects().length &&
                !element.closest("[inert]") && getComputedStyle(element).visibility !== "hidden";
            const fallback = [...document.querySelectorAll("[data-header-menu-toggle], [data-auth-action], [data-auth-open]")]
                .find(visible);
            const target = visible(returnFocus) ? returnFocus : fallback;
            target?.focus({ preventScroll: true });
            returnFocus = null;
        });

        const form = dialog.querySelector("form");
        if (!form) return;
        // Dù thiếu file xử lý form riêng khi ghép, không để trình duyệt gửi GET mặc định.
        form.addEventListener("submit", event => event.preventDefault());
        function onEdit(event) {
            form.querySelector(".site-auth__status").hidden = true;
            const input = event.target;
            if (input.matches("input") && input.hasAttribute("aria-invalid")) {
                setFieldError(input, getFieldError(input));
            }
        }
        form.addEventListener("input", onEdit);
        form.addEventListener("change", onEdit);
    });

    // Nhận yêu cầu từ header (sự kiện tuỳ biến): login, signup thì mở popup; logout thì hỏi xác nhận trước.
    document.addEventListener("nomnom:auth-request", event => {
        const action = event.detail?.action;
        if (action === "logout") { event.preventDefault(); confirmLogout(); return; }
        if (!Object.hasOwn(dialogs, action)) return;
        // Nhận sự kiện đồng bộ để header không hiển thị thông báo chờ tích hợp.
        if (openPopup(action)) event.preventDefault();
    });
    document.addEventListener("click", event => {
        const button = event.target.closest("[data-auth-open], [data-auth-switch]");
        if (!button) return;
        openPopup(button.dataset.authOpen || button.dataset.authSwitch, button);
    });

    /* ---------- Trạng thái đăng nhập thật ---------- */
    // currentUser: người đang đăng nhập (null là khách). listeners: các hàm đăng ký qua onChange.
    // pending: các lời hứa đang chờ requireLogin() (ví dụ bấm Lưu món khi chưa đăng nhập).
    let currentUser = null;
    const listeners = [];
    let pending = [];

    // Gọi kho dữ liệu store.js; status từ 400 trở lên thì ném lỗi kèm status và field (tên ô gây lỗi).
    function http(method, path, body) {
        return window.NomNomStore.run(method, path, body).then(res => {
            const data = res.data;
            if (res.status >= 400) {
                const err = new Error((data && data.error) || "Có lỗi xảy ra (" + res.status + ")");
                err.status = res.status;
                err.field = data && data.field || null;
                throw err;
            }
            return data;
        });
    }

    // Trả kết quả cho các lời hứa đang chờ: đã đăng nhập thì resolve, đóng popup mà chưa đăng nhập thì reject.
    function settlePending() {
        const list = pending;
        pending = [];
        list.forEach(pendingRequest => (currentUser ? pendingRequest.resolve(currentUser) : pendingRequest.reject(new Error("Đã đóng cửa sổ đăng nhập."))));
    }

    function addUserLine(user) {
        const list = document.querySelector("[data-header-member] ul");
        if (!list) return;
        // Không hiện dòng "Xin chào" nữa: chỉ dọn dòng cũ nếu còn
        const listItem = list.querySelector(".site-header__user");
        if (listItem) listItem.remove();
    }

    // Đổi người dùng hiện tại. Chỉ khi thật sự thay đổi mới phát sự kiện nomnom:auth-change và gọi các listener,
    // để header, trang chủ, trang công thức... cập nhật theo.
    function setUser(user) {
        const changed = (currentUser && currentUser.id) !== (user && user.id) ||
            (currentUser && user && (currentUser.username !== user.username || currentUser.email !== user.email));
        currentUser = user || null;
        api.user = currentUser;
        addUserLine(currentUser);
        if (changed || !setUser.once) {
            setUser.once = true;
            document.dispatchEvent(new CustomEvent("nomnom:auth-change", { detail: { user: currentUser } }));
            listeners.slice().forEach(callback => { try { callback(currentUser); } catch (e) { console.error(e); } });
        }
        if (currentUser) settlePending();
    }

    // Sau khi đăng nhập: đóng popup, nếu URL có ?next= thì mở lại trang đích. Chỉ nhận đích cùng nguồn (origin)
    // để không bị lợi dụng chuyển hướng sang website lạ.
    function afterLogin() {
        const dlg = activeDialog;
        if (dlg && dlg.open) closePopup(dlg);
        const next = new URLSearchParams(location.search).get("next");
        if (next) {
            try {
                const nextUrl = new URL(next, location.origin);
                if (nextUrl.origin === location.origin) location.assign(nextUrl.href);
            } catch (e) { /* next không hợp lệ -> bỏ qua */ }
        }
    }

    function open(mode) {
        return openPopup(mode === "signup" ? "signup" : "login");
    }

    // Dùng trước thao tác cần tài khoản: đã đăng nhập thì chạy tiếp ngay; chưa thì mở popup và chờ
    // (Promise resolve khi đăng nhập xong, reject khi người dùng đóng popup).
    function requireLogin() {
        if (currentUser) return Promise.resolve(currentUser);
        return new Promise((resolve, reject) => {
            if (open("login")) pending.push({ resolve, reject });
            else reject(new Error("Không mở được cửa sổ đăng nhập."));
        });
    }

    /* Popup hỏi lại trước khi đăng xuất; tạo khi cần, dùng lại các lần sau. */
    let logoutDialog = null;
    let logoutTrigger = null;
    // Tạo popup lần đầu bằng JS (không cần viết HTML ở 15 trang), các lần sau dùng lại.
    // "Ở lại" chỉ đóng popup; "Đăng xuất" gọi logout(), lỗi thì báo ngay trong popup.
    function confirmLogout() {
        if (!currentUser || logoutDialog?.open) return;
        logoutTrigger = document.activeElement;
        if (!logoutDialog) {
            logoutDialog = document.createElement("dialog");
            logoutDialog.className = "site-auth site-auth--confirm";
            logoutDialog.setAttribute("aria-labelledby", "logoutConfirmTitle");
            logoutDialog.setAttribute("aria-describedby", "logoutConfirmDescription");
            logoutDialog.innerHTML =
                '<div class="site-auth__content">' +
                '<h2 class="site-auth__title" id="logoutConfirmTitle">Đăng xuất?</h2>' +
                '<p class="site-auth__confirm-text" id="logoutConfirmDescription">Bạn sẽ cần đăng nhập lại để dùng các tính năng dành cho thành viên.</p>' +
                '<p class="site-auth__confirm-error" role="alert" hidden></p>' +
                '<div class="site-auth__confirm-actions">' +
                '<button type="button" class="site-auth__cancel" data-logout-cancel>Ở lại</button>' +
                '<button type="button" class="site-auth__confirm-submit" data-logout-confirm>Đăng xuất</button>' +
                '</div></div>';
            document.body.appendChild(logoutDialog);
            const stay = logoutDialog.querySelector("[data-logout-cancel]");
            const confirm = logoutDialog.querySelector("[data-logout-confirm]");
            const errorMessage = logoutDialog.querySelector("[role=alert]");
            stay.addEventListener("click", () => logoutDialog.close());
            logoutDialog.addEventListener("keydown", event => {
                if (event.key === "Escape") event.stopPropagation();
            });
            // Đang gửi yêu cầu đăng xuất thì không cho Esc đóng popup giữa chừng.
            logoutDialog.addEventListener("cancel", event => {
                if (confirm.disabled) event.preventDefault();
            });
            confirm.addEventListener("click", async () => {
                stay.disabled = confirm.disabled = true;
                confirm.textContent = "Đang đăng xuất…";
                errorMessage.hidden = true;
                try {
                    await logout();
                    logoutDialog.close();
                } catch {
                    errorMessage.textContent = "Chưa đăng xuất được. Hãy thử lại.";
                    errorMessage.hidden = false;
                } finally {
                    stay.disabled = confirm.disabled = false;
                    confirm.textContent = "Đăng xuất";
                    if (logoutDialog.open) confirm.focus();
                }
            });
            logoutDialog.addEventListener("close", () => {
                unlockBackground();
                errorMessage.hidden = true;
                if (logoutTrigger?.getClientRects().length) logoutTrigger.focus({ preventScroll: true });
                else document.querySelector('[data-auth-action="login"]')?.focus({ preventScroll: true });
            });
        }
        lockBackground();
        logoutDialog.showModal();
        logoutDialog.querySelector("[data-logout-cancel]").focus();
    }

    // Xoá phiên trong store.js rồi đặt người dùng về null. Đang ở trang đăng tải hoặc Góc của tôi
    // (trang chỉ dành cho thành viên) thì chuyển về trang chủ.
    function logout() {
        return http("POST", "/auth/logout", {}).then(() => {
            setUser(null);
            if (location.pathname === "/pages/upload.html" || /^\/pages\/account\//.test(location.pathname)) {
                location.replace("/");
            }
        });
    }

    // Đăng ký hàm chạy mỗi khi trạng thái đăng nhập đổi. Trả về hàm huỷ đăng ký.
    function onChange(callback) {
        if (typeof callback === "function") listeners.push(callback);
        return () => { const i = listeners.indexOf(callback); if (i >= 0) listeners.splice(i, 1); };
    }

    // Khi tải trang: hỏi store.js ai đang đăng nhập (đọc phiên trong localStorage).
    // URL có ?login=1 hoặc ?signup=1 thì tự mở popup tương ứng (dùng khi trang tài khoản chuyển khách về trang chủ).
    const ready = http("GET", "/me").then(data => data && data.user || null, () => null).then(user => {
        setUser(user);
        const queryParams = new URLSearchParams(location.search);
        if (!user && (queryParams.get("login") === "1" || queryParams.get("signup") === "1")) {
            open(queryParams.get("signup") === "1" ? "signup" : "login");
        }
        return user;
    });

    // Các hàm xuất ra cho file khác dùng qua window.NomNomAuth.
    const api = {
        ready, user: null, refresh(updatedUser) { setUser(updatedUser); }, open, requireLogin, logout, onChange,
        // dùng nội bộ bởi login.js / signup.js
        validateForm, showMessage, setFieldError, http,
        submitted(user) { setUser(user); afterLogin(); }
    };
    window.NomNomAuth = api;
    // Mọi trang đã nạp auth.js đều dùng cùng nút Google; không phải sửa từng bản HTML.
    // Tải google-auth.js sau (async) để nút Google không làm chậm lần hiển thị đầu của trang.
    if (availableDialogs.length) {
        const googleScript = document.createElement("script");
        googleScript.src = "/js/components/google-auth.js";
        googleScript.async = true;
        document.head.appendChild(googleScript);
    }
})();
