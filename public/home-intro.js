// The first load of the day plays the intro, and keeps its screen until the homepage's
// interaction handlers are attached; a slow download then shows a reload link. Other loads
// show the served page at once. Served as a static file so the page's CSP can forbid inline
// scripts. Keep the names below in step with src/features/home/lib/intro-lifecycle.ts
// (test/home-intro.test.mjs checks them).
(function () {
  if (!/^\/(zh|en)\/?$/.test(location.pathname)) return;
  const html = document.documentElement;
  const end = () => {
    html.classList.remove("intro", "loading");
    document.dispatchEvent(new Event("hsulab:intro-end"));
  };
  html.classList.add("home-booting");
  // The intro plays on the first load of the day; later loads go straight to the page,
  // where only the title folds (hidden until home-motion has spelled it out).
  const d = new Date();
  const today = d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate();
  let seen = false;
  try {
    seen = localStorage.getItem("hsulab:intro-seen") === today;
    localStorage.setItem("hsulab:intro-seen", today);
  } catch (e) {}
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
    html.classList.add("hero-fold");
    if (!seen) html.classList.add("intro");
  }
  document.addEventListener("click", function (event) {
    if (event.target instanceof Element && event.target.closest(".loader__skip")) end();
  });
  setTimeout(() => {
    if (html.classList.contains("home-booting")) html.classList.add("home-boot-slow");
    html.classList.remove("hero-fold");
  }, 8000);
  setTimeout(() => {
    if (!html.classList.contains("home-booting")) end();
  }, 15000);
})();
