export const HOME_INTRO_END = "hsulab:intro-end";

/** The head script that runs before React (a static file: pages forbid inline scripts). */
export const HOME_INTRO_SCRIPT_PATH = "/home-intro.js";

export function homeInteractive() {
  document.documentElement.classList.remove("home-booting", "home-boot-slow");
}

/** Hides the served HSULAB. until the title motion has spelled the words out (or failed). */
export function holdHeroTitle(hold: boolean) {
  document.documentElement.classList.toggle("hero-fold", hold);
}

export function endHomeIntro() {
  document.documentElement.classList.remove("intro", "loading");
  document.dispatchEvent(new Event(HOME_INTRO_END));
}
