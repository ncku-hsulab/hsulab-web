export const HOME_INTRO_END = "hsulab:intro-end";

// Keep the first-load screen until the homepage's interaction handlers are attached.
// A slow download shows a reload link instead of revealing controls that do not work yet.
export const HOME_INTRO_SCRIPT = `(function(){
  if(!/^\\/(zh|en)\\/?$/.test(location.pathname))return;
  const html=document.documentElement;
  const end=()=>{html.classList.remove("intro","loading");document.dispatchEvent(new Event("${HOME_INTRO_END}"));};
  html.classList.add("home-booting");
  if(!matchMedia("(prefers-reduced-motion: reduce)").matches)html.classList.add("intro");
  document.addEventListener("click",function(event){
    if(event.target instanceof Element&&event.target.closest(".loader__skip"))end();
  });
  setTimeout(()=>{if(html.classList.contains("home-booting"))html.classList.add("home-boot-slow");},8000);
  setTimeout(()=>{if(!html.classList.contains("home-booting"))end();},15000);
})()`;

export function homeInteractive() {
  document.documentElement.classList.remove("home-booting", "home-boot-slow");
}

export function endHomeIntro() {
  document.documentElement.classList.remove("intro", "loading");
  document.dispatchEvent(new Event(HOME_INTRO_END));
}
