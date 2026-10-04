export const HOME_INTRO_END = "hsulab:intro-end";

// Start before hydration, but never make a slow animation download block the homepage.
// Both deadlines reveal the header and the page together; CSS must not hide the overlay alone.
export const HOME_INTRO_SCRIPT = `(function(){
  if(!/^\\/(zh|en)\\/?$/.test(location.pathname)||matchMedia("(prefers-reduced-motion: reduce)").matches)return;
  const html=document.documentElement;
  const end=()=>{html.classList.remove("intro","loading");document.dispatchEvent(new Event("${HOME_INTRO_END}"));};
  html.classList.add("intro");
  setTimeout(()=>{if(!html.classList.contains("loading"))end();},1500);
  setTimeout(end,6000);
})()`;

export function endHomeIntro() {
  document.documentElement.classList.remove("intro", "loading");
  document.dispatchEvent(new Event(HOME_INTRO_END));
}
