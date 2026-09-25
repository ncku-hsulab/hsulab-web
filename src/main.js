import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import "./styles.css";

gsap.registerPlugin(ScrollTrigger);

const concepts = [
  { id: "editorial", number: "01", name: "Editorial", subtitle: "研究編輯誌" },
  { id: "signal", number: "02", name: "Signal", subtitle: "感知實驗場" },
  { id: "human", number: "03", name: "Human", subtitle: "以人為中心" },
  { id: "atlas", number: "04", name: "Atlas", subtitle: "知識圖譜" },
  { id: "kinetic", number: "05", name: "Kinetic", subtitle: "動態敘事" },
];

const arrow = `<svg aria-hidden="true" viewBox="0 0 22 22" fill="none"><path d="M3 11h15m-6-6 6 6-6 6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const northEast = `<svg aria-hidden="true" viewBox="0 0 22 22" fill="none"><path d="M4 18 18 4M7 4h11v11" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

function link(href, label, kind = "text-link", icon = arrow) {
  return `<a class="${kind}" href="${href}"><span>${label}</span>${icon}</a>`;
}

function header(theme, action = "探索研究") {
  return `<header class="site-header site-header--${theme}">
    <a class="wordmark" href="#top" aria-label="HsuLab，回到首頁頂部"><span class="wordmark__icon" aria-hidden="true">H<span>·</span></span><span class="wordmark__name">HsuLab</span></a>
    <nav aria-label="本頁導覽"><a href="#research">研究視角</a><a href="#approach">我們如何探索</a><a href="#contact">關於 HsuLab</a></nav>
    <details class="mobile-menu"><summary aria-label="本頁選單"><span></span><span></span></summary><nav aria-label="手機本頁導覽"><a href="#research">研究視角</a><a href="#approach">我們如何探索</a><a href="#contact">關於 HsuLab</a></nav></details>
    <a class="header-action" href="#research">${action}<span aria-hidden="true">↗</span></a>
  </header>`;
}

function footer(theme) {
  return `<footer class="site-footer site-footer--${theme}" id="contact">
    <div class="footer-top"><span class="foot-overline">HSULAB / RESEARCH IN PROGRESS</span><a href="#top" class="back-top">回到頂端 ↑</a></div>
    <div class="footer-main"><h2>下一個問題，<br>一起尋找答案。</h2><p>HsuLab 網站視覺提案。此頁文字與圖形均為設計示意，正式內容將由實驗室確認。</p></div>
    <div class="footer-bottom"><span>HsuLab</span><span>Human questions. Machine intelligence.</span><span>CONCEPT STUDY / 2026</span></div>
  </footer>`;
}

function editorial() {
  return `<div class="page page--editorial" id="top">
    ${header("editorial")}
    <section class="hero ed-hero" aria-labelledby="ed-title">
      <div class="ed-hero__top"><span class="eyebrow reveal">RESEARCH / PERCEPTION / POSSIBILITY</span><span class="ed-issue reveal">A NEW PERSPECTIVE<br>ON INTELLIGENCE</span></div>
      <div class="ed-hero__body"><div class="ed-hero__copy"><p class="ed-edition reveal">HSULAB — EXPLORATION NO. 01</p><h1 id="ed-title" class="reveal">理解複雜，<br><em>發現可能。</em></h1><p class="ed-lede reveal">在影像、語言與人的經驗之間，我們探索模型能帶來什麼新的理解。</p>${link("#research", "開始探索", "pill-link reveal")}</div>
      <div class="ed-figure" role="img" aria-label="抽象研究視角：重疊的圓與路徑，象徵觀察與發現">
        <div class="ed-figure__paper"><span class="ed-figure__index">FIG. 01<br>WAYS OF SEEING</span><svg viewBox="0 0 600 600" fill="none" aria-hidden="true"><circle cx="298" cy="298" r="229" stroke="currentColor" stroke-width="1" opacity=".26"/><circle cx="298" cy="298" r="157" stroke="currentColor" stroke-width="1" opacity=".35"/><circle cx="298" cy="298" r="78" stroke="currentColor" stroke-width="1" opacity=".55"/><path class="draw-path" d="M62 365C134 158 370 54 546 203C629 274 530 453 380 455C244 457 166 357 240 257C307 166 460 212 436 322C421 390 310 394 295 313" stroke="currentColor" stroke-width="5" stroke-linecap="round"/><circle cx="298" cy="298" r="12" fill="currentColor"/></svg><span class="ed-figure__caption">OBSERVE · INTERPRET · CONNECT</span></div>
      </div></div><div class="ed-hero__bottom"><span>AN OPEN QUESTION BEGINS HERE</span><span>SCROLL TO EXPLORE ↓</span></div>
    </section>
    <section class="ed-statement section-pad" id="research"><div class="section-label scroll-reveal"><span>01 / THE QUESTION</span><span>從現象到洞察</span></div><div class="ed-statement__grid"><h2 class="scroll-reveal">當世界有了新的<br><em>觀看方式，</em><br>我們看見什麼？</h2><div class="ed-statement__aside scroll-reveal"><p>在資料、感知與人的經驗之間，我們尋找值得追問的問題。研究不是為了讓技術更喧鬧，而是讓理解更清楚。</p>${link("#approach", "理解我們的方式")}</div></div></section>
    <section class="ed-cards section-pad" id="approach"><div class="section-label scroll-reveal"><span>02 / OUR PRACTICE</span><span>研究的三個動詞</span></div><div class="ed-cards__grid"><article class="ed-card scroll-reveal"><span>01</span><div class="ed-card__symbol">◌</div><h3>觀察</h3><p>從影像、語言與行為中，辨認值得研究的訊號。</p></article><article class="ed-card scroll-reveal"><span>02</span><div class="ed-card__symbol">∴</div><h3>理解</h3><p>把模式化為可以討論、檢驗與修正的洞察。</p></article><article class="ed-card scroll-reveal"><span>03</span><div class="ed-card__symbol">↗</div><h3>連結</h3><p>讓不同專業的問題與方法，在對話中向前。</p></article></div></section>
    ${footer("editorial")}
  </div>`;
}

function signal() {
  return `<div class="page page--signal" id="top">
    ${header("signal", "ENTER THE FIELD")}
    <section class="hero sg-hero" aria-labelledby="sg-title"><div class="sg-grid" aria-hidden="true"></div><div class="sg-hero__meta reveal"><span>HSULAB / INTELLIGENCE RESEARCH</span><span>EST. IN CURIOSITY · BUILT FOR QUESTIONS</span></div>
      <div class="sg-hero__main"><div class="sg-hero__copy"><span class="sg-coordinate reveal">[ 01 — SIGNAL DETECTED ]</span><h1 id="sg-title"><span class="reveal">SEE THE</span><span class="sg-outline reveal">UNSEEN<span class="sg-period">.</span></span></h1><p class="reveal">在影像與語言的龐雜訊號中，找到能改變理解的線索。</p>${link("#research", "探索研究訊號", "sg-button reveal", northEast)}</div>
      <div class="sg-panel" role="img" aria-label="抽象訊號與感知圖：線條交錯、擴散成清晰結構"><div class="sg-panel__top"><span>LIVE / PATTERN SPACE</span><span>H·01</span></div><svg viewBox="0 0 600 570" fill="none" aria-hidden="true"><g opacity=".4" stroke="currentColor" stroke-width="1"><circle cx="300" cy="285" r="80"/><circle cx="300" cy="285" r="155"/><circle cx="300" cy="285" r="232"/><path d="M300 30v510M45 285h510"/></g><path class="draw-path" d="M54 379 98 364 123 389 160 308 183 335 221 232 258 326 304 121 338 244 368 205 405 325 452 171 500 274 555 229" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><circle cx="304" cy="121" r="8" fill="currentColor"/><circle cx="452" cy="171" r="7" fill="currentColor"/></svg><div class="sg-scan"></div><div class="sg-panel__bottom"><span>INPUT → INTERPRETATION</span><span>◉ OBSERVING</span></div></div></div>
      <div class="sg-hero__foot"><span>01 / 05 — A POSSIBLE FUTURE FOR HSULAB</span><a href="#research">SCROLL TO DECODE ↓</a></div>
    </section>
    <section class="sg-research section-pad" id="research"><div class="sg-section-head scroll-reveal"><span>FIELD NOTES / 001</span><span>RESEARCH, IN CONTEXT</span></div><div class="sg-research__grid"><h2 class="scroll-reveal">The next insight<br>is <em>already there.</em></h2><div class="sg-research__side scroll-reveal"><p>我們研究如何從複雜資訊中辨識模式，並問：這些模式如何真正幫助人理解世界？</p>${link("#approach", "OUR APPROACH", "sg-inline", northEast)}</div></div><div class="sg-spectrum scroll-reveal" aria-hidden="true"><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span></div></section>
    <section class="sg-process section-pad" id="approach"><div class="sg-section-head scroll-reveal"><span>FIELD NOTES / 002</span><span>A WAY OF WORKING</span></div><div class="sg-process__row scroll-reveal"><span>01 / QUESTION</span><h3>先問值得問的問題</h3><b>↗</b></div><div class="sg-process__row scroll-reveal"><span>02 / MODEL</span><h3>再建立可以檢驗的理解</h3><b>↗</b></div><div class="sg-process__row scroll-reveal"><span>03 / WORLD</span><h3>最後回到真實情境</h3><b>↗</b></div></section>
    ${footer("signal")}
  </div>`;
}

function human() {
  return `<div class="page page--human" id="top">
    ${header("human", "認識我們")}
    <section class="hero hm-hero" aria-labelledby="hm-title"><div class="hm-hero__copy"><div class="hm-overline reveal"><span class="hm-overline__line"></span>HsuLab / Intelligence for life</div><h1 id="hm-title" class="reveal">讓研究，<br><span>更靠近人。</span></h1><p class="reveal">從感知到理解，從實驗室到真實世界。我們相信好的問題，值得讓不同視角一起回答。</p><div class="hm-actions reveal">${link("#research", "探索我們的研究", "hm-primary")}${link("#approach", "我們如何思考", "hm-secondary", northEast)}</div><div class="hm-hero__note reveal"><span>HUMAN QUESTIONS<br>MEET MACHINE INTELLIGENCE</span><span>↓ SCROLL TO DISCOVER</span></div></div>
      <div class="hm-composition" role="img" aria-label="抽象的連結與合作：暖色形狀由流動曲線串接"><div class="hm-shape hm-shape--one"></div><div class="hm-shape hm-shape--two"></div><div class="hm-shape hm-shape--three"></div><svg viewBox="0 0 700 750" fill="none" aria-hidden="true"><path class="draw-path" d="M-20 570C104 539 93 291 245 303C374 312 324 587 482 575C580 567 581 288 735 246" stroke="currentColor" stroke-width="11" stroke-linecap="round"/><circle cx="244" cy="303" r="14" fill="currentColor"/><circle cx="484" cy="575" r="14" fill="currentColor"/></svg><div class="hm-sticker">WHERE IDEAS<br>MEET PEOPLE <span>↗</span></div><div class="hm-composition__caption">AN OPEN SPACE FOR QUESTIONS</div></div>
    </section>
    <section class="hm-intro section-pad" id="research"><div class="hm-intro__label scroll-reveal">01 / 我們正在思考</div><div class="hm-intro__body"><h2 class="scroll-reveal">技術的下一步，<br>從人的問題開始。</h2><p class="scroll-reveal">我們將計算方法與跨領域視角放在同一張桌上。不是為了替世界下定論，而是找到可以一起驗證的新可能。</p></div></section>
    <section class="hm-approach section-pad" id="approach"><div class="hm-approach__head scroll-reveal"><span>02 / THE WAY WE THINK</span><h2>好奇心，讓方法相遇。</h2></div><div class="hm-approach__grid"><article class="scroll-reveal"><span class="hm-approach__icon">✳</span><span>LOOK CLOSER</span><h3>重新觀察</h3><p>放慢一步，看見問題原本被忽略的細節。</p></article><article class="scroll-reveal"><span class="hm-approach__icon">↗</span><span>THINK TOGETHER</span><h3>一起理解</h3><p>讓不同背景的人，帶著各自的提問進來。</p></article><article class="scroll-reveal"><span class="hm-approach__icon">◎</span><span>MAKE IT MATTER</span><h3>回到現場</h3><p>讓方法接受真實情境與人的檢驗。</p></article></div></section>
    ${footer("human")}
  </div>`;
}

function atlas() {
  return `<div class="page page--atlas" id="top">
    ${header("atlas", "EXPLORE THE MAP")}
    <section class="hero at-hero" aria-labelledby="at-title"><div class="at-hero__top reveal"><span>HSULAB / A FIELD OF QUESTIONS</span><span>RESEARCH INDEX — 001</span></div><div class="at-hero__layout"><div class="at-hero__copy"><span class="at-kicker reveal">在不同知識之間，找到新的連線。</span><h1 id="at-title" class="reveal">Ideas become<br><em>connections.</em></h1><p class="reveal">我們把資料、方法與真實提問放進同一個視野，探索智能可以打開的更多可能。</p>${link("#research", "VIEW OUR PERSPECTIVE", "at-button reveal", northEast)}</div><div class="at-map" role="img" aria-label="抽象知識地圖：觀察、模型、情境三個節點互相連結"><div class="at-map__grid"></div><svg viewBox="0 0 720 640" fill="none" aria-hidden="true"><path class="at-map__path draw-path" d="M99 472C179 399 193 284 321 288S487 353 548 183" stroke="currentColor" stroke-width="2"/><path class="at-map__path draw-path" d="M99 472C285 560 516 518 548 183" stroke="currentColor" stroke-width="1.5" opacity=".55"/><circle cx="99" cy="472" r="26" fill="currentColor"/><circle cx="321" cy="288" r="32" fill="currentColor"/><circle cx="548" cy="183" r="44" fill="currentColor"/><circle cx="99" cy="472" r="51" stroke="currentColor" opacity=".3"/><circle cx="321" cy="288" r="63" stroke="currentColor" opacity=".3"/><circle cx="548" cy="183" r="77" stroke="currentColor" opacity=".3"/></svg><span class="at-node at-node--one">01 / 觀察</span><span class="at-node at-node--two">02 / 理解</span><span class="at-node at-node--three">03 / 應用</span><span class="at-map__foot">A MAP IS A WAY TO KEEP ASKING.</span></div></div><div class="at-hero__bottom"><span>01 — 03 / FROM QUESTION TO CONTEXT</span><a href="#research">SCROLL ↓</a></div></section>
    <section class="at-ideas section-pad" id="research"><div class="at-rule scroll-reveal"><span>01 / WHAT WE FOLLOW</span><span>提問，先於答案</span></div><div class="at-ideas__grid"><h2 class="scroll-reveal">研究是一張<br><em>持續延伸的地圖。</em></h2><div class="at-ideas__aside scroll-reveal"><p>每個資料點都指向更大的背景。每種方法都可能通往另一個領域。重要的是，持續把新的連結畫出來。</p>${link("#approach", "EXPLORE OUR APPROACH", "at-inline", northEast)}</div></div></section>
    <section class="at-principles section-pad" id="approach"><div class="at-rule scroll-reveal"><span>02 / HOW WE NAVIGATE</span><span>一種開放的方法</span></div><div class="at-principles__grid"><article class="scroll-reveal"><span>01 /</span><h3>保持好奇</h3><p>先理解問題如何形成。</p></article><article class="scroll-reveal"><span>02 /</span><h3>找到結構</h3><p>讓複雜變得可被討論。</p></article><article class="scroll-reveal"><span>03 /</span><h3>跨出邊界</h3><p>讓洞察在不同情境中接受檢驗。</p></article></div></section>
    ${footer("atlas")}
  </div>`;
}

function kinetic() {
  return `<div class="page page--kinetic" id="top">
    ${header("kinetic", "LET’S EXPLORE")}
    <section class="hero kn-hero" aria-labelledby="kn-title"><div class="kn-hero__stripe reveal"><span>HSULAB / RESEARCH IN MOTION</span><span>EST. TO QUESTION THE OBVIOUS</span></div><div class="kn-hero__display"><div class="kn-hero__headline"><span class="kn-pretitle reveal">INTELLIGENCE IS NOT STATIC</span><h1 id="kn-title"><span class="reveal">KEEP</span><span class="kn-title-alt reveal">ASKING<span class="kn-star">✳</span></span></h1><p class="reveal">當新的問題出現，研究就開始移動。</p>${link("#research", "向下探索", "kn-button reveal", northEast)}</div><div class="kn-graphic" role="img" aria-label="動態的研究軌跡：曲線穿越圓形與座標格"><div class="kn-graphic__grid"></div><div class="kn-graphic__disc"><span>H</span></div><svg viewBox="0 0 700 700" fill="none" aria-hidden="true"><path class="draw-path" d="M-28 515C99 641 136 223 281 335C407 430 486 572 721 94" stroke="currentColor" stroke-width="17" stroke-linecap="round"/><circle cx="281" cy="335" r="12" fill="currentColor"/></svg><div class="kn-graphic__tag">IDEAS / IN MOTION ↗</div></div></div><div class="kn-hero__bottom"><span>01 / 05 — CONCEPT STUDY</span><a href="#research">SCROLL FOR MORE <span aria-hidden="true">↓</span></a></div></section>
    <section class="kn-question section-pad" id="research"><div class="kn-question__head scroll-reveal"><span>01 / RESEARCH STARTS HERE</span><span>H· / 2026</span></div><h2 class="scroll-reveal">BIG QUESTIONS.<br><span>BETTER WAYS TO SEE.</span></h2><div class="kn-question__foot scroll-reveal"><p>我們從真實世界提出問題，讓研究方法持續進化。感知、理解與跨界對話，都是向前的力量。</p>${link("#approach", "我們的方式", "kn-inline", arrow)}</div></section>
    <section class="kn-steps section-pad" id="approach"><div class="kn-steps__label scroll-reveal">02 / FORWARD MOTION</div><div class="kn-step scroll-reveal"><span>01</span><h3>看見新角度</h3><b>↗</b></div><div class="kn-step scroll-reveal"><span>02</span><h3>提出更好的問題</h3><b>↗</b></div><div class="kn-step scroll-reveal"><span>03</span><h3>一起推進答案</h3><b>↗</b></div></section>
    ${footer("kinetic")}
  </div>`;
}

const templates = { editorial, signal, human, atlas, kinetic };
const root = document.getElementById("main-content");
const options = document.getElementById("concept-options");
const count = document.getElementById("concept-count");
let activeId = null;
let motion = null;

options.innerHTML = concepts
  .map(
    ({ id, number, name, subtitle }) =>
      `<button type="button" class="concept-option concept-option--${id}" data-concept="${id}" aria-pressed="false" title="${subtitle}"><span class="concept-option__swatch"></span><span class="concept-option__number">${number}</span><span class="concept-option__name">${name}</span></button>`,
  )
  .join("");

function animatePage(id) {
  const mm = gsap.matchMedia();
  mm.add("(prefers-reduced-motion: no-preference)", () => {
    const scope = root.querySelector(".page");
    const context = gsap.context(() => {
      gsap
        .timeline({ defaults: { ease: "power3.out" } })
        .from(scope.querySelectorAll(".hero .reveal"), {
          y: 30,
          autoAlpha: 0,
          duration: 0.85,
          stagger: 0.095,
        })
        .from(
          scope.querySelector(".hero .draw-path"),
          { strokeDasharray: 1100, strokeDashoffset: 1100, duration: 1.65, ease: "power2.inOut" },
          "<0.28",
        );

      scope.querySelectorAll(".scroll-reveal").forEach((element) => {
        gsap.from(element, {
          y: 38,
          autoAlpha: 0,
          duration: 0.8,
          ease: "power2.out",
          scrollTrigger: { trigger: element, start: "top 90%", once: true },
        });
      });

      if (id === "signal") {
        gsap.to(".sg-scan", {
          yPercent: 145,
          duration: 3.5,
          ease: "none",
          repeat: -1,
          repeatDelay: 0.6,
        });
      }
      if (id === "human") {
        gsap.to(".hm-shape--two", {
          y: -58,
          ease: "none",
          scrollTrigger: { trigger: ".hm-hero", start: "top top", end: "bottom top", scrub: 0.7 },
        });
      }
      if (id === "kinetic") {
        gsap.to(".kn-graphic__disc", {
          rotation: 24,
          scale: 1.09,
          ease: "none",
          scrollTrigger: { trigger: ".kn-hero", start: "top top", end: "bottom top", scrub: 0.7 },
        });
      }
    }, scope);
    return () => context.revert();
  });
  return mm;
}

function showConcept(id, push = false) {
  if (!(id in templates)) id = "editorial";
  if (activeId === id) return;
  motion?.revert();
  activeId = id;
  root.innerHTML = templates[id]();
  document.title = `HsuLab — ${concepts.find((item) => item.id === id).name} homepage`;
  document.querySelector('meta[name="theme-color"]').content = getComputedStyle(
    root.querySelector(".page"),
  ).backgroundColor;
  options.querySelectorAll("[data-concept]").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.concept === id));
  });
  count.textContent = `${concepts.findIndex((item) => item.id === id) + 1} / 5`;
  if (push) {
    const url = new URL(location.href);
    url.searchParams.set("concept", id);
    history.pushState({ concept: id }, "", url);
    window.scrollTo({ top: 0, behavior: "instant" });
    root.focus({ preventScroll: true });
  }
  motion = animatePage(id);
}

options.addEventListener("click", (event) => {
  const button = event.target.closest("[data-concept]");
  if (button) showConcept(button.dataset.concept, true);
});
root.addEventListener("click", (event) => {
  const menuLink = event.target.closest(".mobile-menu a");
  if (menuLink) menuLink.closest("details").open = false;
});
window.addEventListener("popstate", () =>
  showConcept(new URL(location.href).searchParams.get("concept")),
);
showConcept(new URL(location.href).searchParams.get("concept"));
