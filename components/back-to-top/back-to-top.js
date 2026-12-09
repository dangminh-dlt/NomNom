/**
 * Nút nổi "Về đầu trang" dùng chung trên các trang NomNom.
 *
 * Tự động tạo nút bằng JavaScript và gắn vào cuối `document.body` để không phải lặp markup HTML
 * trên từng trang. Nút chỉ hiện khi người dùng cuộn vượt ngưỡng `SHOW_AFTER` (400px) và tôn trọng
 * tuỳ chọn giảm chuyển động (`prefers-reduced-motion`) của hệ điều hành.
 *
 * Phụ thuộc: giao diện từ `/components/back-to-top/back-to-top.css`.
 * Xuất toàn cục: không có (IIFE tự khởi chạy).
 */
(function () {
    "use strict";

    /* ===== Cấu hình & khởi tạo nút DOM ===== */

    /** Ngưỡng cuộn dọc (px) để bắt đầu hiển thị nút quay về đầu trang. */
    const SHOW_AFTER = 400;

    // Tạo nút động và gắn cuối body để các trang HTML không cần khai báo thủ công.
    const button = document.createElement("button");
    button.type = "button";
    button.className = "back-to-top";
    button.setAttribute("aria-label", "Về đầu trang");
    button.hidden = true;
    button.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">' +
        '<path d="M5 15l7-7 7 7" stroke="#292929" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    document.body.appendChild(button);

    /* ===== Cập nhật hiển thị & sự kiện cuộn ===== */

    /** Ẩn nút khi vị trí cuộn vẫn ở gần đầu trang (nhỏ hơn `SHOW_AFTER`), ngược lại hiển thị. */
    function update() {
        button.hidden = window.scrollY < SHOW_AFTER;
    }

    button.addEventListener("click", function () {
        // Nếu người dùng bật "Giảm chuyển động" trong hệ điều hành thì cuộn tức thì thay vì cuộn mượt.
        const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
    });

    // Dùng { passive: true } để trình duyệt biết listener không gọi preventDefault(), giữ cuộn mượt.
    window.addEventListener("scroll", update, { passive: true });
    update();
})();
