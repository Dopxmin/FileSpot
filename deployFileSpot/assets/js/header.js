/* ════════════════════════════════════
   HEADER — Mobile menu + scroll effect
   Solo se usa en index.html (admin.html tiene su propio header sin menú móvil)
════════════════════════════════════ */
const mobileMenuBtn = document.getElementById("mobileMenuBtn");
const mobileNav = document.getElementById("mobileNav");
const header = document.getElementById("header");

if (mobileMenuBtn && mobileNav) {
    mobileMenuBtn.addEventListener("click", () => {
        mobileMenuBtn.classList.toggle("active");
        mobileNav.classList.toggle("active");
    });

    mobileNav.querySelectorAll("a").forEach((link) => {
        link.addEventListener("click", () => {
            mobileMenuBtn.classList.remove("active");
            mobileNav.classList.remove("active");
        });
    });
}

if (header) {
    window.addEventListener("scroll", () => {
        if (window.scrollY > 50) {
            header.classList.add("scrolled");
        } else {
            header.classList.remove("scrolled");
        }
    });
}
