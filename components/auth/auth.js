/**
 * Điều phối popup xác thực (đăng nhập, đăng ký, xác nhận đăng xuất) và quản lý phiên người dùng
 * cho toàn bộ website NomNom.
 *
 * Cơ chế hoạt động:
 * - Điều khiển các thẻ `<dialog>` đăng nhập/đăng ký (khoá cuộn nền, bẫy focus, kiểm tra form).
 * - Khôi phục phiên đăng nhập từ `/services/store.js` (`GET /me`) và đồng bộ giao diện qua sự kiện
 *   `nomnom:auth-change` cùng callback `onChange`.
 * - Tự động nạp bất đồng bộ `/components/auth/google-auth.js` khi trang có popup xác thực.
 *
 * Phụ thuộc: `window.NomNomStore` (`/services/store.js`), phần tử `[data-nomnom-login]` / `[data-nomnom-signup]`.
 * Xuất toàn cục: `window.NomNomAuth` (`ready`, `user`, `refresh`, `open`, `requireLogin`, `logout`, `onChange`,
 * cùng các hàm dùng nội bộ bởi `/components/auth/login.js`, `/components/auth/signup.js`, `/components/auth/google-auth.js`).
 */
(function () {
    "use strict";
    if (window.NomNomAuth) return;

    /* ===== Tham chiếu DOM & trạng thái popup ===== */

    const dialogs = {
        login: document.querySelector("[data-nomnom-login]"),
        signup: document.querySelector("[data-nomnom-signup]")
    };
    const availableDialogs = Object.values(dialogs).filter(Boolean);

    // activeDialog: popup đang mở; returnFocus: phần tử kích hoạt mở popup để trả focus khi đóng;
    // savedBodyStyle: lưu style gốc của body để khôi phục cuộn trang sau khi đóng popup.
    let activeDialog = null;
    let returnFocus = null;
    let savedBodyStyle = null;

    /* ===== Tiện ích khoá cuộn, hiển thị lỗi & xác thực form ===== */

    /**
     * Khoá cuộn trang phía sau popup và bù `padding-right` bằng bề rộng thanh cuộn
     * để bố cục trang không bị giật ngang khi thanh cuộn ẩn đi.
     */
    function lockBackground() {
        const body = document.body;
        savedBodyStyle = { overflow: body.style.overflow, paddingRight: body.style.paddingRight };
        const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
        if (scrollbarWidth > 0) {
            body.style.paddingRight = `${parseFloat(getComputedStyle(body).paddingRight) + scrollbarWidth}px`;
        }
        body.style.overflow = "hidden";
    }

    /** Mở lại cuộn trang và khôi phục `padding-right` ban đầu của `document.body`. */
    function unlockBackground() {
        if (!savedBodyStyle) return;
        document.body.style.overflow = savedBodyStyle.overflow;
        document.body.style.paddingRight = savedBodyStyle.paddingRight;
        savedBodyStyle = null;
    }

    /**
     * Hiển thị thông báo trạng thái/lỗi chung ở đầu form xác thực.
     * @param {HTMLFormElement} form Form đăng nhập hoặc đăng ký.
     * @param {string} message Nội dung thông báo tiếng Việt.
     */
    function showMessage(form, message) {
        const status = form.querySelector(".site-auth__status");
        status.textContent = message;
        status.hidden = false;
    }

    /**
     * Gắn hoặc xoá thông báo lỗi cho một ô nhập cụ thể, đồng bộ `aria-invalid`
     * và phần tử mô tả lỗi được liên kết qua `aria-describedby` cho trình đọc màn hình.
     * @param {HTMLInputElement} input Ô nhập cần cập nhật trạng thái lỗi.
     * @param {string} message Thông báo lỗi; chuỗi rỗng để xoá lỗi.
     */
    function setFieldError(input, message) {
        const error = document.getElementById(input.getAttribute("aria-describedby"));
        if (message) input.setAttribute("aria-invalid", "true");
        else input.removeAttribute("aria-invalid");
        if (error) {
            error.textContent = message;
            error.hidden = !message;
        }
    }

    /**
     * Đọc trạng thái `ValidityState` (Constraint Validation API) của ô nhập và quy đổi sang câu tiếng Việt.
     * @param {HTMLInputElement} input Ô nhập cần kiểm tra.
     * @returns {string} Câu thông báo lỗi, hoặc chuỗi rỗng nếu hợp lệ.
     */
    function getFieldError(input) {
        if (input.validity.valueMissing) return input.dataset.requiredMessage;
        if (input.validity.typeMismatch) return "Bạn hãy nhập địa chỉ email hợp lệ.";
        if (input.validity.customError) return input.validationMessage;
        return input.validity.valid ? "" : "Bạn hãy kiểm tra lại thông tin này.";
    }

    /**
     * Kiểm tra toàn bộ ô bắt buộc trong form, hiện lỗi dưới từng ô sai và đưa focus tới ô sai đầu tiên.
     * @param {HTMLFormElement} form Form cần kiểm tra.
     * @returns {boolean} `true` nếu mọi ô đều hợp lệ.
     */
    function validateForm(form) {
        form.querySelector(".site-auth__status").hidden = true;
        let firstInvalid = null;
        form.querySelectorAll("input[required]").forEach(input => {
            // Tên/email có thể cắt khoảng trắng thừa; tuyệt đối không trim giá trị mật khẩu.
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

    /**
     * Đưa hộp thoại về trạng thái sạch khi đóng: xoá mật khẩu, ẩn lại mật khẩu, bỏ tick và xoá lỗi cũ.
     * @param {HTMLDialogElement} dialog Phần tử `<dialog>` cần đặt lại.
     */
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

    /* ===== Điều khiển mở/đóng & sự kiện hộp thoại ===== */

    /**
     * Mở popup đăng nhập (`"login"`) hoặc đăng ký (`"signup"`).
     * Nếu đang chuyển giữa hai popup thì giữ nguyên khoá cuộn và `returnFocus` ban đầu.
     * @param {"login" | "signup"} action Loại popup cần mở.
     * @param {Element | null} [trigger=document.activeElement] Phần tử đã kích hoạt để trả focus khi đóng.
     * @returns {boolean} `true` nếu trang có popup tương ứng và đã mở thành công.
     */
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
        // Đưa focus vào ô đầu tiên và cho phép trình duyệt cuộn trong dialog khi bàn phím ảo làm hẹp khung nhìn.
        nextDialog.querySelector("input").focus();
        return true;
    }

    /** Đóng hộp thoại nếu đang ở trạng thái mở. */
    function closePopup(dialog) {
        if (dialog.open) dialog.close();
    }

    availableDialogs.forEach(dialog => {
        let backdropPressed = false;

        /** Kiểm tra toạ độ con trỏ có nằm ngoài khung hình chữ nhật của hộp thoại (tức vùng nền tối) hay không. */
        function outsideDialog(event) {
            const rect = dialog.getBoundingClientRect();
            return event.clientX < rect.left || event.clientX > rect.right ||
                event.clientY < rect.top || event.clientY > rect.bottom;
        }
        // Bấm ra vùng tối ngoài popup thì đóng; yêu cầu cả nhấn xuống lẫn thả ra đều ở ngoài
        // để người dùng bôi đen chữ trong ô nhập rồi kéo trượt ra ngoài không làm đóng popup ngoài ý muốn.
        dialog.addEventListener("pointerdown", event => {
            backdropPressed = event.target === dialog && outsideDialog(event);
        });
        dialog.addEventListener("click", event => {
            if (backdropPressed && event.target === dialog && outsideDialog(event)) closePopup(dialog);
            backdropPressed = false;

            const button = event.target.closest("button");
            if (!button) return;
            if (button.hasAttribute("data-auth-close")) closePopup(dialog);
            // Nút con mắt: chuyển đổi ô mật khẩu qua lại giữa type="password" (ẩn) và type="text" (hiện).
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
        // Bẫy focus trong hộp thoại: Tab ở phần tử cuối quay về đầu (Shift+Tab thì ngược lại).
        dialog.addEventListener("keydown", event => {
            // Phím Escape thuộc về popup đang mở, chặn lan lên để không đóng nhầm menu header phía sau.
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
            // Khép vòng Tab bên trong dialog, tránh để focus thoát ra thanh địa chỉ trình duyệt.
            if (event.shiftKey && document.activeElement === first) {
                event.preventDefault();
                last.focus();
            } else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault();
                first.focus();
            }
        });
        // Khi popup đóng hẳn: dọn form, mở khoá cuộn, giải quyết các yêu cầu requireLogin() đang chờ và trả focus.
        dialog.addEventListener("close", () => {
            // Bỏ qua nếu đang chuyển trực tiếp Login <-> Signup để không mở khoá cuộn hay trả focus giữa chừng.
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
        // Chặn gửi form GET mặc định ngay cả khi tệp login.js / signup.js chưa được nạp.
        form.addEventListener("submit", event => event.preventDefault());

        /** Ẩn thông báo chung và cập nhật lại lỗi theo thời gian thực cho ô đang bị đánh dấu `aria-invalid`. */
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

    // Lắng nghe yêu cầu xác thực do header phát qua CustomEvent: mở popup login/signup hoặc hỏi xác nhận đăng xuất.
    document.addEventListener("nomnom:auth-request", event => {
        const action = event.detail?.action;
        if (action === "logout") { event.preventDefault(); confirmLogout(); return; }
        if (!Object.hasOwn(dialogs, action)) return;
        // Gọi preventDefault() đồng bộ để header biết sự kiện đã được tiếp nhận, không hiện thông báo chờ tích hợp.
        if (openPopup(action)) event.preventDefault();
    });
    document.addEventListener("click", event => {
        const button = event.target.closest("[data-auth-open], [data-auth-switch]");
        if (!button) return;
        openPopup(button.dataset.authOpen || button.dataset.authSwitch, button);
    });

    /* ===== Trạng thái phiên & giao tiếp xác thực ===== */

    // currentUser: tài khoản hiện tại (null là khách); listeners: danh sách hàm đăng ký qua onChange;
    // pending: hàng đợi các Promise chờ hoàn tất requireLogin() (ví dụ bấm Lưu món khi chưa đăng nhập).
    let currentUser = null;
    const listeners = [];
    let pending = [];

    /**
     * Gọi kho dữ liệu `/services/store.js` cho các tác vụ xác thực.
     * Khi mã phản hồi >= 400 sẽ ném `Error` kèm thuộc tính `status` và `field`.
     * @param {string} method Phương thức HTTP (`GET`, `POST`...).
     * @param {string} path Đường dẫn API nội bộ (ví dụ `"/auth/login"`, `"/me"`).
     * @param {unknown} [body] Dữ liệu gửi lên.
     * @returns {Promise<any>} Dữ liệu phản hồi khi thành công.
     */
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

    /** Kết thúc toàn bộ Promise đang chờ `requireLogin()`: resolve nếu đã có phiên, reject nếu người dùng đóng popup. */
    function settlePending() {
        const list = pending;
        pending = [];
        list.forEach(pendingRequest => (currentUser ? pendingRequest.resolve(currentUser) : pendingRequest.reject(new Error("Đã đóng cửa sổ đăng nhập."))));
    }

    /** Dọn dòng chào cũ `.site-header__user` trong menu thành viên nếu còn sót lại từ bố cục trước. */
    function addUserLine(user) {
        const list = document.querySelector("[data-header-member] ul");
        if (!list) return;
        // Không hiện dòng "Xin chào" nữa: chỉ dọn dòng cũ nếu còn.
        const listItem = list.querySelector(".site-header__user");
        if (listItem) listItem.remove();
    }

    /**
     * Cập nhật trạng thái người dùng hiện tại. Chỉ phát sự kiện `nomnom:auth-change` và gọi các listener
     * ở lần đầu khởi tạo hoặc khi thông tin định danh thực sự thay đổi.
     * @param {{ id: string, username: string, email: string } | null} user Thông tin người dùng mới, hoặc `null` khi là khách.
     */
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

    /**
     * Xử lý sau khi đăng nhập/đăng ký thành công: đóng popup và điều hướng tới tham số `?next=` nếu hợp lệ.
     * Chỉ cho phép chuyển hướng cùng nguồn (`origin`) để phòng lỗ hổng Open Redirect.
     */
    function afterLogin() {
        const dlg = activeDialog;
        if (dlg && dlg.open) closePopup(dlg);
        const next = new URLSearchParams(location.search).get("next");
        if (next) {
            try {
                const nextUrl = new URL(next, location.origin);
                if (nextUrl.origin === location.origin) location.assign(nextUrl.href);
            } catch (e) { /* Bỏ qua nếu giá trị next không phân tích được thành URL hợp lệ. */ }
        }
    }

    /**
     * Mở popup xác thực theo chế độ `"login"` (mặc định) hoặc `"signup"`.
     * @param {"login" | "signup"} [mode] Chế độ popup cần mở.
     * @returns {boolean} `true` nếu mở thành công.
     */
    function open(mode) {
        return openPopup(mode === "signup" ? "signup" : "login");
    }

    /**
     * Đảm bảo người dùng đã đăng nhập trước khi thực hiện hành động cần tài khoản.
     * Nếu đã đăng nhập sẽ trả về ngay; nếu chưa sẽ mở popup đăng nhập và đợi kết quả.
     * @returns {Promise<object>} Promise hoàn tất với đối tượng `user`, hoặc bị từ chối khi người dùng đóng popup.
     */
    function requireLogin() {
        if (currentUser) return Promise.resolve(currentUser);
        return new Promise((resolve, reject) => {
            if (open("login")) pending.push({ resolve, reject });
            else reject(new Error("Không mở được cửa sổ đăng nhập."));
        });
    }

    /* ===== Hộp thoại xác nhận đăng xuất ===== */

    let logoutDialog = null;
    let logoutTrigger = null;

    /**
     * Hiển thị hộp thoại xác nhận đăng xuất (tạo phần tử `<dialog>` một lần bằng JS và tái sử dụng
     * để không phải lặp markup trên mọi trang HTML).
     */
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
            // Chặn đóng bằng phím Esc trong lúc yêu cầu đăng xuất đang xử lý.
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

    /**
     * Huỷ phiên hiện tại trong `/services/store.js`, đặt `user` về `null` và chuyển về trang chủ
     * nếu người dùng đang ở các trang riêng của thành viên (`/pages/upload.html`, `/pages/account/*`).
     * @returns {Promise<void>}
     */
    function logout() {
        return http("POST", "/auth/logout", {}).then(() => {
            setUser(null);
            if (location.pathname === "/pages/upload.html" || /^\/pages\/account\//.test(location.pathname)) {
                location.replace("/");
            }
        });
    }

    /**
     * Đăng ký hàm lắng nghe mỗi khi trạng thái đăng nhập thay đổi.
     * @param {(user: object | null) => void} callback Hàm nhận thông tin `user` mới.
     * @returns {() => void} Hàm huỷ đăng ký listener.
     */
    function onChange(callback) {
        if (typeof callback === "function") listeners.push(callback);
        return () => { const i = listeners.indexOf(callback); if (i >= 0) listeners.splice(i, 1); };
    }

    /* ===== Khởi tạo phiên & xuất API toàn cục ===== */

    // Khi tải trang: hỏi /services/store.js xem phiên hiện tại là ai; nếu là khách và URL có ?login=1 hoặc ?signup=1
    // (ví dụ bị chuyển hướng từ trang thành viên) thì tự mở sẵn popup tương ứng.
    const ready = http("GET", "/me").then(data => data && data.user || null, () => null).then(user => {
        setUser(user);
        const queryParams = new URLSearchParams(location.search);
        if (!user && (queryParams.get("login") === "1" || queryParams.get("signup") === "1")) {
            open(queryParams.get("signup") === "1" ? "signup" : "login");
        }
        return user;
    });

    /** Giao diện lập trình xuất toàn cục qua `window.NomNomAuth`. */
    const api = {
        ready, user: null, refresh(updatedUser) { setUser(updatedUser); }, open, requireLogin, logout, onChange,
        // Các hàm hỗ trợ nội bộ cho login.js, signup.js và google-auth.js.
        validateForm, showMessage, setFieldError, http,
        submitted(user) { setUser(user); afterLogin(); }
    };
    window.NomNomAuth = api;

    // Nạp bất đồng bộ /components/auth/google-auth.js để mọi trang có popup đều có nút Google
    // mà không phải chèn thẻ script thủ công vào từng tệp HTML hay làm chậm lần hiển thị đầu tiên.
    if (availableDialogs.length) {
        const googleScript = document.createElement("script");
        googleScript.src = "/components/auth/google-auth.js";
        googleScript.async = true;
        document.head.appendChild(googleScript);
    }
})();
