/**
 * Bộ điều khiển thanh đầu trang (`[data-nomnom-header]`) và liên kết chân trang dùng chung toàn site.
 *
 * Chức năng:
 * - Gắn đích URL cho các nút `[data-header-route]` từ `/utils/routes.js` (có bảng dự phòng cục bộ).
 * - Quản lý menu di động (mốc 1120px khớp `/components/header/header.css`), menu xổ xuống `<details>`
 *   và ô tìm kiếm nhanh.
 * - Đồng bộ trạng thái thành viên/khách qua sự kiện `nomnom:auth-change`; phát `nomnom:auth-request`
 *   (cho `/components/auth/auth.js`) và `nomnom:navigation-request` (gợi ý ngẫu nhiên, hướng dẫn, FAQ, liên hệ).
 * - Tự gắn đích thật cho các liên kết tạm `href="#"` trong `.site-footer`.
 *
 * Phụ thuộc: tuỳ chọn `window.NomNomRoutes` (`/utils/routes.js`), `window.NomNomAuth` (`/components/auth/auth.js`),
 * `window.NomNomStore` (`/services/store.js`), tuỳ chọn `window.NomNomHeaderConfig`.
 * Xuất toàn cục: `window.NomNomHeader = { updateHeaderAuth }`.
 */
(function () {
    "use strict";

    /* ===== Cấu hình đường dẫn & tham chiếu DOM ===== */

    const header = document.querySelector("[data-nomnom-header]");
    if (!header || header.dataset.initialized) return;
    header.dataset.initialized = "true";

    // Ưu tiên lấy URL từ /utils/routes.js để đồng bộ toàn site, giữ bảng dự phòng khi header chạy độc lập.
    const sharedRoutes = window.NomNomRoutes || {};
    const routes = {
        home: sharedRoutes.home || "/",
        search: sharedRoutes.search || "/pages/search.html",
        categories: sharedRoutes.categories || "/pages/category.html",
        about: sharedRoutes.about || "/about.html",
        overview: sharedRoutes.overview || "/pages/account/overview.html",
        uploaded: sharedRoutes.uploaded || "/pages/account/uploaded.html",
        saved: sharedRoutes.saved || "/pages/account/saved.html",
        history: sharedRoutes.history || "/pages/account/history.html",
        reviewed: sharedRoutes.reviewed || "/pages/account/reviewed.html",
        ingredients: sharedRoutes.ingredients || "/pages/fridge.html",
        compare: sharedRoutes.compare || "/pages/ingredients.html",
        upload: sharedRoutes.upload || "/pages/upload.html",
        account: sharedRoutes.account || "/pages/account/overview.html#thong-tin-tai-khoan",
        ...window.NomNomHeaderConfig?.routes
    };

    const panels = [...header.querySelectorAll("details")];
    const search = header.querySelector(".site-header__search");
    const form = search.querySelector("form");
    const input = form.elements.q;
    const status = header.querySelector(".site-header__status");
    const menuButton = header.querySelector("[data-header-menu-toggle]");
    const controls = header.querySelector(".site-header__controls");
    // Giữ mốc media query này khớp chính xác với @media (max-width: 1120px) trong /components/header/header.css.
    const mobileScreen = window.matchMedia("(max-width: 1120px)");

    // Điền href thực tế cho các liên kết header khai báo theo khoá data-header-route.
    header.querySelectorAll("[data-header-route]").forEach(link => {
        link.href = routes[link.dataset.headerRoute];
    });
    form.action = routes.search;

    /* ===== Điều khiển menu thu gọn (mobile) ===== */

    /**
     * Đóng toàn bộ panel xổ xuống (`<details>`) ngoại trừ panel chỉ định để mỗi lúc chỉ mở một menu.
     * @param {HTMLDetailsElement} [except] Panel muốn giữ nguyên trạng thái mở.
     */
    function closePanels(except) {
        panels.forEach(panel => {
            if (panel !== except) panel.open = false;
        });
    }

    /** Kiểm tra menu di động hiện có đang mở hay không. */
    function isMobileMenuOpen() {
        return header.classList.contains("is-open");
    }

    /**
     * Bật/tắt menu thu gọn trên màn hình hẹp (<= 1120px), đồng bộ lớp `is-open`, `aria-expanded`
     * và thuộc tính `inert` để phần tử đang ẩn không nhận click hay phím Tab.
     * @param {boolean} open `true` để mở, `false` để đóng.
     * @param {boolean} [restoreFocus=false] Trả focus về nút Menu sau khi đóng.
     */
    function setMobileMenu(open, restoreFocus = false) {
        if (!menuButton) return;
        const expanded = mobileScreen.matches && open;
        if (expanded) status.hidden = true;
        header.classList.toggle("is-open", expanded);
        menuButton.setAttribute("aria-expanded", String(expanded));
        menuButton.setAttribute("aria-label", expanded ? "Đóng menu" : "Mở menu");
        // Đặt inert khi menu đã đóng để ngăn người dùng bàn phím Tab vào nút ẩn trong lúc transition.
        controls.inert = mobileScreen.matches && !expanded;
        if (!expanded) closePanels();
        if (restoreFocus) menuButton.focus({ preventScroll: true });
    }

    /** Khởi tạo nút bật/tắt menu di động và tự động đóng menu khi cửa sổ vượt qua mốc 1120px. */
    function initResponsiveMenu() {
        if (!menuButton) return;
        menuButton.addEventListener("click", () => {
            setMobileMenu(!isMobileMenuOpen());
        });

        mobileScreen.addEventListener("change", () => {
            const focused = document.activeElement;
            const focusInControls = controls.contains(focused);
            setMobileMenu(false, mobileScreen.matches && focusInControls);
            if (!mobileScreen.matches && focused === menuButton) {
                header.querySelector(".site-header__logo-box a").focus({ preventScroll: true });
            }
        });
        setMobileMenu(false);
    }

    /** Hiển thị thông báo trạng thái ngắn gọn trên thanh thông báo của header. */
    function showStatus(message) {
        status.textContent = message;
        status.hidden = false;
    }

    /* ===== Điều khiển menu xổ xuống & tìm kiếm nhanh ===== */

    /**
     * Đồng bộ thuộc tính `aria-expanded` (và `aria-label` riêng cho khung tìm kiếm) của `<summary>`
     * theo trạng thái mở của thẻ `<details>`.
     * @param {HTMLDetailsElement} panel Thẻ `<details>` cần đồng bộ.
     */
    function syncPanel(panel) {
        const summary = panel.querySelector("summary");
        summary.setAttribute("aria-expanded", String(panel.open));
        if (panel === search) {
            summary.setAttribute("aria-label", panel.open ? "Đóng tìm kiếm" : "Mở tìm kiếm");
        }
    }

    /**
     * Gắn hành vi cho các menu xổ xuống: mở một mục sẽ đóng các mục khác, bấm ngoài header để đóng hết
     * và phím Escape đóng menu hiện tại kèm trả focus về `<summary>` tương ứng.
     */
    function initHeaderDropdowns() {
        panels.forEach(panel => {
            syncPanel(panel);
            panel.addEventListener("toggle", () => {
                syncPanel(panel);
                if (!panel.open) return;
                closePanels(panel);
                status.hidden = true;
                if (panel === search) input.focus();
            });
        });

        header.addEventListener("click", event => {
            const summary = event.target.closest("summary");
            if (summary && !summary.parentElement.open) {
                closePanels(summary.parentElement);
            }
            const control = event.target.closest("a, button");
            if (control?.closest(".site-header__navigation")) {
                const owner = control.closest("details");
                if (isMobileMenuOpen()) {
                    setMobileMenu(false, true);
                } else {
                    closePanels();
                    // Trả focus về summary trước khi module phụ trách mở popup xác thực.
                    if (owner) owner.querySelector("summary").focus();
                }
            }
        });

        document.addEventListener("click", event => {
            if (header.contains(event.target)) return;
            closePanels();
            if (isMobileMenuOpen()) setMobileMenu(false);
            status.hidden = true;
        });

        document.addEventListener("keydown", event => {
            if (event.key !== "Escape") return;
            const opened = panels.find(panel => panel.open);
            if (!opened) {
                if (isMobileMenuOpen()) {
                    event.preventDefault();
                    setMobileMenu(false, true);
                }
                status.hidden = true;
                return;
            }
            event.preventDefault();
            closePanels();
            opened.querySelector("summary").focus();
        });
    }

    /** Khởi tạo ô tìm kiếm nhanh trên header: chặn gửi chuỗi rỗng và hiện cảnh báo tiếng Việt. */
    function initHeaderSearch() {
        input.addEventListener("input", () => input.setCustomValidity(""));
        form.addEventListener("submit", event => {
            input.value = input.value.trim();
            if (!input.value) {
                event.preventDefault();
                input.setCustomValidity("Bạn hãy nhập từ khóa tìm kiếm.");
                input.reportValidity();
            }
            // Form GET tự mã hoá tiếng Việt và ký tự đặc biệt vào tham số ?q=.
        });
    }

    /* ===== Đồng bộ trạng thái đăng nhập trên header ===== */

    /**
     * Chuyển đổi cụm nút thành viên ("Góc của tôi") và cụm khách (Đăng nhập / Đăng ký).
     * Nếu phần tử đang giữ focus nằm trong khối vừa bị ẩn, chuyển focus tới nút thay thế hợp lệ.
     * @param {object | null} user Thông tin người dùng hiện tại, hoặc `null` nếu là khách.
     */
    function updateHeaderAuth(user) {
        const isMember = Boolean(user);
        const focused = document.activeElement;
        closePanels();
        header.querySelector("[data-header-member]").hidden = !isMember;
        header.querySelector("[data-header-guest]").hidden = isMember;
        status.hidden = true;

        if (header.contains(focused) && focused.closest("[hidden]")) {
            const target = mobileScreen.matches && !isMobileMenuOpen() && menuButton
                ? menuButton
                : isMember
                ? header.querySelector("[data-header-member] summary")
                : header.querySelector('[data-auth-action="login"]');
            target.focus();
        }
    }

    // Đăng ký các listener đóng menu trước listener điều hướng/xác thực để thứ tự quản lý focus nhất quán.
    initResponsiveMenu();
    initHeaderDropdowns();
    initHeaderSearch();

    /* ===== Sự kiện điều hướng, yêu cầu đăng nhập & liên kết chân trang ===== */

    // Nút "Đăng tải công thức": yêu cầu đăng nhập qua requireLogin() trước khi rời trang hiện tại.
    let uploadNavigationPending = false;
    header.addEventListener("click", async event => {
        const uploadLink = event.target.closest('a[data-header-route="upload"]');
        if (!uploadLink || event.defaultPrevented || event.button !== 0 ||
            event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;

        const auth = window.NomNomAuth;
        if (!auth) return; // Trang đăng tải sẽ tự kiểm tra phiên khi được mở trực tiếp.
        event.preventDefault();
        if (uploadNavigationPending) return;
        uploadNavigationPending = true;
        try {
            await auth.ready;
            if (isMobileMenuOpen()) setMobileMenu(false, true);
            await auth.requireLogin();
            location.assign(uploadLink.href);
        } catch {
            // Người dùng đóng popup đăng nhập mà chưa hoàn tất -> giữ nguyên trang hiện tại.
        } finally {
            uploadNavigationPending = false;
        }
    });

    header.addEventListener("click", event => {
        // Header tách rời nghiệp vụ bằng CustomEvent: nomnom:auth-request cho auth.js,
        // nomnom:navigation-request cho các nút điều hướng đặc biệt.
        const control = event.target.closest("[data-auth-action], [data-header-action]");
        if (!control) return;
        if (isMobileMenuOpen()) setMobileMenu(false, true);
        const authAction = control.dataset.authAction;
        const request = new CustomEvent(authAction ? "nomnom:auth-request" : "nomnom:navigation-request", {
            cancelable: true,
            detail: authAction ? { action: authAction } : { target: control.dataset.headerAction }
        });
        status.hidden = true;
        // dispatchEvent trả về false nếu có listener gọi preventDefault() (đã tiếp nhận xử lý);
        // trả về true nghĩa là chưa có module nào xử lý -> hiện thông báo chờ tích hợp.
        if (document.dispatchEvent(request)) {
            showStatus(`Chức năng “${control.textContent.trim()}” đang chờ tích hợp.`);
        }
    });

    // Đồng bộ giao diện header mỗi khi /components/auth/auth.js thông báo thay đổi phiên đăng nhập.
    document.addEventListener("nomnom:auth-change", event => {
        if (event.detail && Object.hasOwn(event.detail, "user")) {
            updateHeaderAuth(event.detail.user);
        }
    });

    const navTargets = {
        guide: "/about.html#huong-dan",
        faq: "/about.html#faq",
        contact: "/contact.html"
    };
    document.addEventListener("nomnom:navigation-request", event => {
        const target = event.detail && event.detail.target;
        if (navTargets[target]) {
            event.preventDefault();
            location.href = navTargets[target];
        // "Gợi ý bất ngờ": tải tối đa 50 công thức từ /services/store.js rồi mở ngẫu nhiên một món.
        } else if (target === "random") {
            event.preventDefault();
            window.NomNomStore.run("GET", "/recipes?limit=50")
                .then(res => {
                    const data = res.data;
                    const items = (data && data.items) || [];
                    if (!items.length) throw new Error("empty");
                    const pick = items[Math.floor(Math.random() * items.length)];
                    location.href = "/pages/recipe.html?id=" + encodeURIComponent(pick.id);
                })
                .catch(() => showStatus("Chưa lấy được gợi ý, bạn thử lại sau nhé."));
        }
    });

    const footerLinks = {
        "tất cả công thức": "/pages/category.html",
        "danh mục": "/pages/category.html",
        "so sánh giá": "/pages/ingredients.html",
        "đánh giá của tôi": "/pages/account/reviewed.html",
        "về nomnom": "/about.html",
        "hướng dẫn sử dụng": "/about.html#huong-dan",
        "câu hỏi thường gặp": "/about.html#faq",
        "liên hệ": "/contact.html"
    };
    const socials = { facebook: "https://www.facebook.com/", instagram: "https://www.instagram.com/",
        youtube: "https://www.youtube.com/", tiktok: "https://www.tiktok.com/" };
    // Gắn đích thực tế cho các liên kết chân trang đang để href="#" theo văn bản hiển thị; mạng xã hội mở tab mới.
    document.querySelectorAll('.site-footer a[href="#"]').forEach(a => {
        const text = a.textContent.trim().toLowerCase();
        if (footerLinks[text]) a.href = footerLinks[text];
        else if (socials[text]) {
            a.href = socials[text];
            a.target = "_blank";
            a.rel = "noopener noreferrer";
        }
    });

    /* ===== Xuất API & khởi tạo trạng thái ban đầu ===== */

    window.NomNomHeader = { updateHeaderAuth };

    // Chỉ áp dụng cấu hình tĩnh khi NomNomHeaderConfig khai báo rõ khoá user; ngược lại giữ trạng thái mặc định của HTML.
    if (Object.hasOwn(window.NomNomHeaderConfig || {}, "user")) {
        updateHeaderAuth(window.NomNomHeaderConfig.user);
    }
})();
