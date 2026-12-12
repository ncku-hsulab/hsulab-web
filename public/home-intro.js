// Set the first-visit state before paint. A failed boot must reveal the served page.
(function () {
  if (location.hash || !/^\/(zh|en)\/?$/.test(location.pathname)) return;
  const html = document.documentElement;
  const end = () => {
    html.classList.remove("intro", "loading", "hero-fold");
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
    if (
      !seen ||
      (["localhost", "127.0.0.1"].includes(location.hostname) &&
        new URLSearchParams(location.search).get("intro") === "1")
    )
      html.classList.add("intro");
  }
  document.addEventListener("click", function (event) {
    if (event.target instanceof Element && event.target.closest(".loader__skip")) end();
  });
  setTimeout(() => {
    if (html.classList.contains("home-booting")) end();
    html.classList.remove("hero-fold");
  }, 8000);
  setTimeout(() => {
    if (html.classList.contains("intro")) end();
  }, 15000);
})();
