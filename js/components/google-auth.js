/* Hai popup dung chung Google Identity Services; khong luu token Google. */
(function () {
    "use strict";
    const auth = window.NomNomAuth;
    if (!auth || window.NomNomGoogle) return;
    window.NomNomGoogle = true;
    const forms = Array.from(document.querySelectorAll(".site-login__form, .site-signup__form"));
    if (!forms.length) return;

    // sdkPromise: lời hứa tải thư viện Google (chỉ tải một lần).
    // setupPromise, setupExpires: kết quả lấy clientId + nonce từ máy chủ, dùng lại trong 8 phút.
    // activeForm: popup (đăng nhập hay đăng ký) mà người dùng vừa bấm nút Google.
    // busy: đang gửi mã Google lên máy chủ, chặn bấm lần hai. entries: thông tin nút Google của từng form.
    let sdkPromise = null;
    let setupPromise = null;
    let setupExpires = 0;
    let activeForm = null;
    let busy = false;
    const entries = new Map();

    // Đổi giao diện nút Google theo trạng thái: idle (chưa tải), loading (đang kết nối), ready (nút thật của Google đã hiện),
    // busy (đang đăng nhập), error (lỗi, hiện câu báo). Khi chưa ready thì hiện nút dự phòng do NomNom tự vẽ.
    function showState(entry, state, message = "") {
        const processing = state === "loading" || state === "busy";
        entry.group.dataset.state = state;
        entry.group.setAttribute("aria-busy", String(processing));
        entry.mount.hidden = state !== "ready";
        entry.fallback.hidden = state === "ready";
        entry.fallback.disabled = processing;
        entry.label.textContent = state === "loading" ? "Đang kết nối Google…" : state === "busy" ? "Đang đăng nhập…" : entry.defaultLabel;
        entry.spinner.hidden = !processing;
        entry.status.dataset.tone = processing ? "progress" : "error";
        entry.status.textContent = message;
        entry.status.hidden = !message;
    }

    // Chèn thẻ script của Google Identity Services vào trang khi cần (không tải sẵn ở mọi trang).
    // Quá 15 giây chưa tải xong thì báo lỗi để người dùng chuyển sang đăng nhập bằng email.
    function loadSdk() {
        if (window.google?.accounts?.id) return Promise.resolve(window.google.accounts.id);
        if (sdkPromise) return sdkPromise;
        sdkPromise = new Promise((resolve, reject) => {
            const script = document.createElement("script");
            script.src = "https://accounts.google.com/gsi/client?hl=vi";
            script.async = true;
            script.referrerPolicy = "strict-origin-when-cross-origin";
            const timeout = setTimeout(() => { script.remove(); reject(new Error("Google đang tải chậm. Bạn có thể thử lại hoặc dùng email.")); }, 15000);
            script.onload = () => {
                clearTimeout(timeout);
                if (window.google?.accounts?.id) resolve(window.google.accounts.id);
                else reject(new Error("Không tải được đăng nhập Google. Bạn có thể dùng email."));
            };
            script.onerror = () => {
                clearTimeout(timeout);
                script.remove();
                reject(new Error("Không kết nối được Google. Hãy kiểm tra mạng hoặc dùng email."));
            };
            document.head.appendChild(script);
        }).catch(error => { sdkPromise = null; throw error; });
        return sdkPromise;
    }

    // Xoá nút Google đã vẽ và bắt buộc lấy nonce mới ở lần sau (mỗi nonce chỉ dùng được một lần).
    function resetSetup() {
        setupPromise = null;
        setupExpires = 0;
        entries.forEach(entry => {
            entry.mount.replaceChildren();
            if (!entry.loading) showState(entry, "idle");
        });
    }

    // Google gọi hàm này sau khi người dùng chọn tài khoản. response.credential là ID Token (một chuỗi JWT đã ký).
    // Gửi token tới /auth/google: store.js chuyển tiếp lên hàm máy chủ api/auth/google.js để kiểm tra chữ ký,
    // rồi tạo hoặc gộp tài khoản NomNom theo email Google.
    async function receiveCredential(response) {
        const form = activeForm || forms.find(item => item.closest("dialog")?.open);
        if (!form || !form.closest("dialog")?.open || busy || auth.user) return;
        if (forms.some(item => item.querySelector(".site-auth__submit")?.disabled)) return;
        const entry = entries.get(form);
        if (!response?.credential) {
            showState(entry, "error", "Bạn chưa hoàn tất đăng nhập Google. Hãy thử lại.");
            return;
        }
        busy = true;
        let failure = "";
        showState(entry, "busy", "Đang xác thực tài khoản Google.");
        // Khoá cả hai form trong lúc chờ để không gửi đăng nhập hai lần.
        forms.forEach(item => { item.querySelector(".site-auth__submit").disabled = true; entries.get(item).mount.inert = true; });
        try {
            const data = await auth.http("POST", "/auth/google", { credential: response.credential });
            auth.submitted(data.user);
            entry.status.textContent = "";
        } catch (error) {
            failure = error.message || "Không đăng nhập được bằng Google. Hãy thử lại.";
        } finally {
            busy = false;
            forms.forEach(item => { item.querySelector(".site-auth__submit").disabled = false; entries.get(item).mount.inert = false; });
            // Ma xac nhan chi dung mot luot. Lay luot moi truoc lan bam tiep theo.
            resetSetup();
            if (failure) showState(entry, "error", failure);
        }
    }

    // Bước 1 của luồng Google: GET /api/auth/google lấy clientId và nonce (máy chủ cũng đặt nonce vào cookie HttpOnly).
    // Bước 2: tải thư viện Google và khởi tạo với clientId, nonce và hàm nhận kết quả receiveCredential.
    function setup() {
        if (setupPromise && Date.now() < setupExpires) return setupPromise;
        resetSetup();
        setupExpires = Date.now() + 8 * 60 * 1000;
        setupPromise = fetch("/api/auth/google", { credentials: "same-origin", cache: "no-store" })
            .then(async response => {
                let data;
                try { data = await response.json(); } catch (_) { /* May chu tinh khong co API. */ }
                if (!response.ok || !data?.clientId || !data?.nonce) {
                    throw new Error(data?.error || "Đăng nhập Google chưa sẵn sàng. Bạn có thể dùng email.");
                }
                const googleId = await loadSdk();
                googleId.initialize({ client_id: data.clientId, nonce: data.nonce, callback: receiveCredential, auto_select: false, ux_mode: "popup" });
                return googleId;
            }).catch(error => { setupPromise = null; throw error; });
        return setupPromise;
    }

    // Vẽ nút "Đăng nhập bằng Google" thật của Google vào form, rộng bằng form (tối đa 400 px).
    async function prepare(form) {
        const entry = entries.get(form);
        if (busy || entry.loading || !form.closest("dialog")?.open) return;
        entry.loading = true;
        showState(entry, "loading", "Đang kết nối Google.");
        try {
            const googleId = await setup();
            if (!form.closest("dialog")?.open) { showState(entry, "idle"); return; }
            const width = Math.min(400, Math.floor(form.getBoundingClientRect().width));
            entry.mount.replaceChildren();
            // Google can do kich thuoc khung: khong render vao phan tu display:none.
            entry.mount.hidden = false;
            googleId.renderButton(entry.mount, {
                type: "standard", theme: "outline", size: "large", shape: "rectangular",
                logo_alignment: "center", text: form.classList.contains("site-signup__form") ? "signup_with" : "signin_with", locale: "vi", width,
                click_listener: () => { activeForm = form; entry.status.textContent = ""; }
            });
            showState(entry, "ready");
        } catch (error) {
            showState(entry, "error", error.message);
        } finally {
            entry.loading = false;
            entry.fallback.disabled = false;
        }
    }

    // Với mỗi form (đăng nhập, đăng ký): chèn khối nút Google lên đầu form, rồi theo dõi:
    // - MutationObserver: popup vừa mở (thuộc tính open) thì chuẩn bị nút Google.
    // - ResizeObserver: form đổi chiều rộng (xoay màn hình...) thì vẽ lại nút cho vừa.
    forms.forEach(form => {
        const defaultLabel = form.classList.contains("site-signup__form") ? "Đăng ký bằng Google" : "Đăng nhập bằng Google";
        const group = document.createElement("div");
        group.className = "site-auth__google";
        // Bieu tuong Google chinh thuc (Google Inc.), giu mau va ty le goc.
        const googleLogo = '<svg class="site-auth__google-logo" viewBox="0 0 118 120" aria-hidden="true" focusable="false">' +
            '<path fill="#4285F4" d="M117.6 61.3636364c0-4.2545455-.381818-8.3454546-1.090909-12.2727273H60V72.3h32.2909091c-1.3909091 7.5-5.6181818 13.8545455-11.9727273 18.1090909v15.0545451h19.3909091C111.054545 95.0181818 117.6 79.6363636 117.6 61.3636364Z"/>' +
            '<path fill="#34A853" d="M60 120c16.2 0 29.7818182-5.372727 39.7090909-14.536364L80.3181818 90.4090909C74.9454545 94.0090909 68.0727273 96.1363636 60 96.1363636c-15.6272727 0-28.8545455-10.5545454-33.5727273-24.7363636H6.38181818v15.5454545C16.2545455 106.554545 36.5454545 120 60 120Z"/>' +
            '<path fill="#FBBC05" d="M26.4272727 71.4c-1.2-3.6-1.8818182-7.4454545-1.8818182-11.4s.6818182-7.8 1.8818182-11.4V33.0545455H6.38181818C2.31818182 41.1545455 0 50.3181818 0 60s2.31818182 18.8454545 6.38181818 26.9454545L26.4272727 71.4Z"/>' +
            '<path fill="#EA4335" d="M60 23.8636364c8.8090909 0 16.7181818 3.0272727 22.9363636 8.9727272l17.2090914-17.2090909C89.7545455 5.94545455 76.1727273 0 60 0 36.5454545 0 16.2545455 13.4454545 6.38181818 33.0545455L26.4272727 48.6C31.1454545 34.4181818 44.3727273 23.8636364 60 23.8636364Z"/></svg>';
        group.innerHTML = '<div class="site-auth__google-control">' +
            '<div class="site-auth__google-mount" hidden></div>' +
            '<button class="site-auth__google-fallback" type="button">' + googleLogo +
            '<span class="site-auth__google-label">' + defaultLabel + '</span>' +
            '<span class="site-auth__google-spinner" aria-hidden="true" hidden></span></button></div>' +
            '<p class="site-auth__google-status" role="status" aria-live="polite" hidden></p>' +
            '<div class="site-auth__divider"><span>Hoặc dùng email</span></div>';
        form.prepend(group);
        const entry = {
            group, defaultLabel, mount: group.querySelector(".site-auth__google-mount"), fallback: group.querySelector("button"),
            label: group.querySelector(".site-auth__google-label"), spinner: group.querySelector(".site-auth__google-spinner"),
            status: group.querySelector("p"), loading: false
        };
        entries.set(form, entry);
        entry.fallback.addEventListener("click", () => prepare(form));
        const dialog = form.closest("dialog");
        new MutationObserver(() => { if (dialog.open) prepare(form); }).observe(dialog, { attributes: true, attributeFilter: ["open"] });
        let previousWidth = 0;
        new ResizeObserver(() => {
            const width = Math.floor(form.getBoundingClientRect().width);
            if (dialog.open && width && previousWidth && width !== previousWidth && entry.mount.childElementCount) prepare(form);
            if (width) previousWidth = width;
        }).observe(form);
        if (dialog.open) prepare(form);
    });

    // Đăng xuất thì tắt tự chọn tài khoản Google và xoá nút cũ.
    auth.onChange(user => {
        if (!user) { window.google?.accounts?.id?.disableAutoSelect(); resetSetup(); }
    });
})();
