/**
 * Tích hợp Google Identity Services (GIS) dùng chung cho cả hai popup Đăng nhập và Đăng ký.
 *
 * Luồng hoạt động:
 * - Tự chèn nút dự phòng vào đầu `.site-login__form` và `.site-signup__form`; khi popup mở mới
 *   lấy `clientId` + `nonce` từ `/api/auth/google`, tải SDK Google và vẽ nút chính thức.
 * - Khi người dùng chọn tài khoản Google, chuyển ID Token tới `/services/store.js` (`POST /auth/google`)
 *   để máy chủ (`api/auth/google.js`) xác minh chữ ký; tuyệt đối không lưu token Google ở client.
 *
 * Phụ thuộc: `window.NomNomAuth` (`/components/auth/auth.js`), endpoint `/api/auth/google`.
 * Xuất toàn cục: cờ chống nạp trùng `window.NomNomGoogle = true`.
 */
(function () {
    "use strict";
    const auth = window.NomNomAuth;
    if (!auth || window.NomNomGoogle) return;
    window.NomNomGoogle = true;
    const forms = Array.from(document.querySelectorAll(".site-login__form, .site-signup__form"));
    if (!forms.length) return;

    /* ===== Trạng thái dùng chung cho hai form ===== */

    // sdkPromise: Promise tải thư viện Google (chỉ tải một lần);
    // setupPromise & setupExpires: bộ nhớ đệm clientId + nonce từ máy chủ (dùng lại tối đa 8 phút);
    // activeForm: form mà người dùng vừa bấm nút Google; busy: đang gửi token lên máy chủ;
    // entries: ánh xạ mỗi form sang tập phần tử nút Google tương ứng.
    let sdkPromise = null;
    let setupPromise = null;
    let setupExpires = 0;
    let activeForm = null;
    let busy = false;
    const entries = new Map();

    /* ===== Điều khiển giao diện & tải Google SDK ===== */

    /**
     * Cập nhật giao diện khối nút Google theo trạng thái:
     * `"idle"` (chưa tải), `"loading"` (đang kết nối), `"ready"` (hiện nút thật của Google),
     * `"busy"` (đang xác thực), `"error"` (hiện thông báo lỗi trên nút dự phòng).
     * @param {object} entry Tập tham chiếu DOM của khối nút Google thuộc một form.
     * @param {"idle" | "loading" | "ready" | "busy" | "error"} state Trạng thái hiển thị mới.
     * @param {string} [message=""] Nội dung thông báo đi kèm.
     */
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

    /**
     * Nạp lười thẻ `<script>` của Google Identity Services khi cần (có giới hạn chờ 15 giây
     * để người dùng không bị kẹt khi mạng yếu hoặc bị chặn).
     * @returns {Promise<any>} Đối tượng `window.google.accounts.id`.
     */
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

    /** Xoá nút Google đã vẽ và huỷ cache `setupPromise` để bắt buộc xin nonce mới ở lượt kế tiếp. */
    function resetSetup() {
        setupPromise = null;
        setupExpires = 0;
        entries.forEach(entry => {
            entry.mount.replaceChildren();
            if (!entry.loading) showState(entry, "idle");
        });
    }

    /* ===== Luồng xác thực & khởi tạo nút Google ===== */

    /**
     * Callback do Google Identity Services gọi sau khi người dùng chọn tài khoản.
     * Gửi ID Token tới `/services/store.js` (`POST /auth/google`) để chuyển tiếp lên `api/auth/google.js`
     * xác minh chữ ký rồi tạo hoặc đăng nhập tài khoản NomNom tương ứng.
     * @param {{ credential?: string }} response Phản hồi chứa ID Token JWT từ Google.
     * @returns {Promise<void>}
     */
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
        // Khoá cả hai form trong lúc chờ xác thực để ngăn người dùng gửi đăng nhập song song.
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
            // Mã xác nhận (nonce) chỉ dùng một lượt: luôn đặt lại để lấy lượt mới trước lần bấm tiếp theo.
            resetSetup();
            if (failure) showState(entry, "error", failure);
        }
    }

    /**
     * Chuẩn bị phiên Google Identity Services:
     * 1. Gọi `GET /api/auth/google` lấy `clientId` và `nonce` (máy chủ đồng thời đặt cookie `HttpOnly`).
     * 2. Nạp SDK Google và gọi `google.accounts.id.initialize(...)`.
     * @returns {Promise<any>} Đối tượng `google.accounts.id` đã được khởi tạo.
     */
    function setup() {
        if (setupPromise && Date.now() < setupExpires) return setupPromise;
        resetSetup();
        setupExpires = Date.now() + 8 * 60 * 1000;
        setupPromise = fetch("/api/auth/google", { credentials: "same-origin", cache: "no-store" })
            .then(async response => {
                let data;
                try { data = await response.json(); } catch (_) { /* Máy chủ tĩnh thuần không có endpoint API. */ }
                if (!response.ok || !data?.clientId || !data?.nonce) {
                    throw new Error(data?.error || "Đăng nhập Google chưa sẵn sàng. Bạn có thể dùng email.");
                }
                const googleId = await loadSdk();
                googleId.initialize({ client_id: data.clientId, nonce: data.nonce, callback: receiveCredential, auto_select: false, ux_mode: "popup" });
                return googleId;
            }).catch(error => { setupPromise = null; throw error; });
        return setupPromise;
    }

    /**
     * Vẽ nút "Đăng nhập / Đăng ký bằng Google" chính thức vừa theo chiều rộng form (tối đa 400px).
     * @param {HTMLFormElement} form Form đăng nhập hoặc đăng ký đang mở.
     * @returns {Promise<void>}
     */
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
            // Google SDK cần đo kích thước vùng chứa thật nên phải bỏ hidden trước khi gọi renderButton.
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

    /* ===== Gắn nút Google vào các form & theo dõi thay đổi ===== */

    // Chèn khối nút Google lên đầu mỗi form và theo dõi mở hộp thoại (MutationObserver) lẫn đổi kích thước (ResizeObserver).
    forms.forEach(form => {
        const defaultLabel = form.classList.contains("site-signup__form") ? "Đăng ký bằng Google" : "Đăng nhập bằng Google";
        const group = document.createElement("div");
        group.className = "site-auth__google";
        // Biểu tượng Google chính thức (Google Inc.), giữ nguyên mã màu và tỷ lệ gốc.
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

    // Khi đăng xuất: tắt chế độ tự động chọn tài khoản của Google và xoá nút cũ để buộc lấy nonce mới.
    auth.onChange(user => {
        if (!user) { window.google?.accounts?.id?.disableAutoSelect(); resetSetup(); }
    });
})();
