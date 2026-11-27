import gsap from "gsap";
import { ScrollToPlugin } from "gsap/ScrollToPlugin";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import "@/features/home/styles/home.css";
import { createResearchScene } from "./hero-scene";
import { createMarkIntro } from "@/features/brand/lib/mark-intro";
import { addMarkIntroMotion } from "@/features/brand/lib/intro-timeline";
import { HOME_INTRO_END, holdHeroTitle } from "./intro-lifecycle";
import { prepareHeroTitle } from "./hero-title";

gsap.registerPlugin(ScrollToPlugin, ScrollTrigger, SplitText);

let introPlayedInDocument = false;

// Each SPA visit owns its listeners, timelines, observers and WebGL resources.
export function mountHomeExperience(root: HTMLElement): () => void {
  const events = new AbortController();
  const { signal } = events;
  const cleanups: Array<() => void> = [];
  const context = gsap.context(() => {}, root);
  const dispose = () => {
    if (signal.aborted) return;
    events.abort();
    for (const cleanup of cleanups) cleanup();
    context.revert();
    gsap.killTweensOf(root.querySelectorAll("*"));
    document.documentElement.classList.remove("loading", "intro");
    const overlay = root.querySelector<HTMLElement>("#loader");
    if (overlay) overlay.hidden = true;
  };
  window.addEventListener("pagehide", dispose, { once: true, signal });
  try {
    context.add(() => {
      function must<T extends Element>(selector: string): T {
        const element = root.querySelector<T>(selector);
        if (!element) throw new Error(`Missing element: ${selector}`);
        return element;
      }

      const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

      // In-page links (EXPLORE RESEARCH, the logo, 回到頁首) glide instead of jumping; the
      // browser's own smooth scroll is too quick to follow. Scrolling by hand cancels it,
      // and with reduced motion the jump stays instant.
      root.addEventListener(
        "click",
        (event) => {
          const link = (event.target as Element | null)?.closest<HTMLAnchorElement>('a[href^="#"]');
          const target = link && document.getElementById(link.hash.slice(1));
          if (!link || !target || event.defaultPrevented || event.button !== 0) return;
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          const land = () => {
            target.focus({ preventScroll: true });
            // Keep a shareable address (#about, #research…); the hero needs none. The router's
            // state object is kept, so its own navigation is unaffected.
            const hash = target.id === "top" ? "" : `#${target.id}`;
            history.replaceState(
              history.state,
              "",
              `${location.pathname}${location.search}${hash}`,
            );
          };
          if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
          if (reduceMotion.matches) {
            target.scrollIntoView();
            land();
            return;
          }
          const distance = Math.abs(target.getBoundingClientRect().top);
          gsap.to(window, {
            duration: gsap.utils.clamp(0.8, 1.6, 0.6 + distance / 2400),
            ease: "power3.inOut",
            scrollTo: { y: target, autoKill: true },
            overwrite: true,
            onComplete: land,
          });
        },
        { signal },
      );
      const loader = must<HTMLElement>("#loader");
      const siteHeader = must<HTMLElement>("#site-header");
      // The head script marks a full load of the homepage (.intro); in-site navigation to the
      // homepage never shows the overlay, so it cannot flash.
      const playIntro =
        document.documentElement.classList.contains("intro") &&
        !reduceMotion.matches &&
        !introPlayedInDocument;
      const heroCopy = [...root.querySelectorAll<HTMLElement>(".hero-panel__copy > *")];
      const shapeButtons = [...root.querySelectorAll<HTMLButtonElement>("[data-shape]")];
      const shapeLabels = shapeButtons.map((button) => button.dataset.label ?? "");
      if (playIntro) gsap.set(heroCopy, { y: 22, opacity: 0 });
      // Every visit: the title is spelled out while hidden, so it appears as the three words
      // and folds into HSULAB. (after the intro, on the first load of the day).
      const heroTitle = reduceMotion.matches
        ? undefined
        : prepareHeroTitle(must<HTMLElement>("#hero-title"));
      holdHeroTitle(false);
      let loaderTimeline: gsap.core.Timeline | undefined;
      let stopMarkIntro: (() => void) | undefined;
      let startHero: (() => void) | undefined;
      let selectShape: (index: number) => void = () => {};
      let loaderFinished = false;
      cleanups.push(() => {
        loaderTimeline?.kill();
        stopMarkIntro?.();
        heroTitle?.revert();
      });
      document.addEventListener(HOME_INTRO_END, finishLoader, { signal });

      function finishLoader() {
        if (loaderFinished || signal.aborted) return;
        loaderFinished = true;
        loaderTimeline?.kill();
        document.documentElement.classList.remove("loading", "intro");
        loader.hidden = true;
        stopMarkIntro?.();
        stopMarkIntro = undefined;
        gsap.set(heroCopy, { clearProps: "transform,opacity,visibility" });
        // Without the intro the words hold for a moment; skipped, they fold at once.
        heroTitle?.play(playIntro ? 0.15 : 0.6);
        startHero?.();
      }

      if (!playIntro) {
        finishLoader();
      } else {
        introPlayedInDocument = true;
        document.documentElement.classList.add("loading");
        void playLogoIntro().catch(finishLoader);
      }

      /**
       * The columns of the mark rise in 3D, a stair; the camera turns to straight above, where
       * the tops lighten into a capital H; then it turns back to the logo's angle as the tops
       * darken again, and the solid lands as the SVG logo. The wordmark follows letter by
       * letter and the pair settles into the header logo. Without WebGL, or if three.js is
       * slow to arrive, the SVG mark stands in for the 3D part.
       */
      async function playLogoIntro() {
        const lockup = must<HTMLElement>(".loader__lockup");
        const mark = must<SVGSVGElement>(".loader .logo__mark");
        const canvas = must<HTMLCanvasElement>(".loader__canvas");
        const word = must<HTMLElement>(".loader .logo__word");
        const letters = [...word.querySelectorAll<HTMLElement>("span")];
        const headerMark = siteHeader.querySelector<SVGSVGElement>(".logo__mark");
        // The mark starts alone and large in the middle of the screen (the lockup scales about
        // its top-left corner, where the mark is); it settles to its own size as the camera
        // turns back to the logo's angle, then the wordmark's room opens as its letters rise.
        const base = lockup.getBoundingClientRect();
        const { width: markWidth, height: markHeight } = mark.getBoundingClientRect();
        const centred = (scale: number) => ({
          x: window.innerWidth / 2 - base.left - (scale * markWidth) / 2,
          y: window.innerHeight / 2 - base.top - (scale * markHeight) / 2,
          scale,
        });
        const large = Math.max(
          1,
          (Math.min(window.innerWidth, window.innerHeight) * 0.34) /
            Math.max(markWidth, markHeight),
        );
        // Before the renderer is created, so the canvas is sized (and sharp) at the large scale.
        gsap.set(lockup, centred(large));
        gsap.set(letters, { yPercent: 110, visibility: "visible" });
        // The inline SVG is already painted while the optional WebGL code downloads.
        gsap.set(mark, { opacity: 1 });
        gsap.set(canvas, { opacity: 0 });

        let intro: ReturnType<typeof createMarkIntro> | undefined;
        let threeDeadline = 0;
        try {
          const THREE = await Promise.race([
            import("three"),
            new Promise<never>((_, reject) => {
              threeDeadline = window.setTimeout(reject, 600);
            }),
          ]);
          if (loaderFinished) return;
          intro = createMarkIntro(THREE, canvas, "dark");
        } catch {
          intro = undefined;
        } finally {
          clearTimeout(threeDeadline);
        }
        if (loaderFinished || signal.aborted) {
          intro?.dispose();
          return;
        }
        if (intro) {
          const scene = intro;
          const tick = () => scene.render();
          gsap.ticker.add(tick);
          window.addEventListener("resize", scene.resize, { signal });
          stopMarkIntro = () => {
            gsap.ticker.remove(tick);
            scene.dispose();
          };
        }

        // Where the pair lands: the mark exactly over the header's mark (the wordmark keeps the
        // header's proportions, so one uniform scale lines up both).
        const landing = () => {
          const from = mark.getBoundingClientRect();
          const origin = lockup.getBoundingClientRect();
          const to = headerMark?.getBoundingClientRect();
          if (!to?.width) return { x: 0, y: -24, scale: 0.6 };
          const scale = to.width / from.width;
          return {
            x: to.left - origin.left - scale * (from.left - origin.left),
            y: to.top - origin.top - scale * (from.top - origin.top),
            scale,
          };
        };

        const timeline = gsap.timeline({ onComplete: finishLoader });
        timeline.timeScale(1.25);
        loaderTimeline = timeline;
        let settled = 0.5;
        if (intro) {
          const { state, columns } = intro;
          addMarkIntroMotion(timeline, state, columns);
          timeline
            .set(canvas, { opacity: 1 }, 0)
            .to(mark, { opacity: 0, duration: 0.12 }, 0)
            .to(lockup, { ...centred(1), duration: 0.85, ease: "power3.inOut" }, 2.25)
            // Identical frames: the switch to the vector mark is invisible.
            .set(mark, { opacity: 1 }, 3.12)
            .to(canvas, { opacity: 0, duration: 0.15 }, 3.12);
          settled = 3.16;
        } else {
          gsap.set(lockup, centred(1));
          timeline.fromTo(
            mark,
            { opacity: 1, scale: 0.92 },
            { opacity: 1, scale: 1, duration: 0.45, ease: "power3.out" },
            0,
          );
        }
        timeline
          .to(lockup, { x: 0, y: 0, duration: 0.6, ease: "power3.inOut" }, settled)
          .to(
            letters,
            { yPercent: 0, duration: 0.55, stagger: 0.045, ease: "power3.out" },
            settled + 0.12,
          )
          // Measured when this step starts, after the lockup has slid into place.
          .to(
            lockup,
            {
              x: () => landing().x,
              y: () => landing().y,
              scale: () => landing().scale,
              duration: 0.7,
              ease: "power3.inOut",
            },
            "+=0.2",
          )
          .to(
            loader,
            { backgroundColor: "rgba(11, 13, 11, 0)", duration: 0.5, ease: "power2.out" },
            "<0.15",
          )
          .to(".loader__skip", { autoAlpha: 0, duration: 0.2 }, "<")
          .fromTo(
            heroCopy,
            { y: 22, opacity: 0 },
            {
              y: 0,
              opacity: 1,
              duration: 0.7,
              stagger: 0.08,
              ease: "power3.out",
              clearProps: "transform,opacity,visibility",
            },
            "<",
          )
          .add(() => heroTitle?.play(0.55), "<")
          // Paint the header SVG underneath before removing the last overlay frame.
          .to(loader, {
            opacity: 0,
            duration: 0.15,
            onStart: () => document.documentElement.classList.remove("loading"),
          });
      }
      reduceMotion.addEventListener(
        "change",
        () => {
          if (reduceMotion.matches) finishLoader();
        },
        { signal },
      );

      // Great UI Accordion interaction, with semantic buttons and one open panel.
      const accordion = must<HTMLElement>("#research-accordion");
      accordion.addEventListener(
        "click",
        (event) => {
          const button =
            event.target instanceof Element
              ? event.target.closest<HTMLButtonElement>("button[aria-controls]")
              : null;
          if (!button) return;
          const active = accordion.querySelector<HTMLButtonElement>('button[aria-expanded="true"]');
          const nextBody = must<HTMLElement>(`#${button.getAttribute("aria-controls")}`);
          const nextOpen = active !== button;
          if (active) {
            const oldBody = must<HTMLElement>(`#${active.getAttribute("aria-controls")}`);
            active.setAttribute("aria-expanded", "false");
            active.querySelector("i")!.textContent = "+";
            active.closest(".accordion__item")!.classList.remove("is-open");
            oldBody.setAttribute("aria-hidden", "true");
            oldBody.inert = true;
          }
          if (nextOpen) {
            button.setAttribute("aria-expanded", "true");
            button.querySelector("i")!.textContent = "−";
            button.closest(".accordion__item")!.classList.add("is-open");
            nextBody.setAttribute("aria-hidden", "false");
            nextBody.inert = false;
          }
          if (reduceMotion.matches) ScrollTrigger.refresh();
        },
        { signal },
      );
      accordion.addEventListener(
        "transitionend",
        (event) => {
          if (
            event.target instanceof HTMLElement &&
            event.target.classList.contains("accordion__body")
          )
            ScrollTrigger.refresh();
        },
        { signal },
      );

      function setShape(index: number) {
        shapeButtons.forEach((button, i) => {
          button.classList.toggle("is-active", i === index);
          button.setAttribute("aria-pressed", String(i === index));
        });
        must<HTMLElement>("#visual-caption-label").textContent = shapeLabels[index];
        must<HTMLElement>("#visual-caption-index").textContent =
          `FIG. ${String(index + 1).padStart(2, "0")} / ${String(shapeLabels.length).padStart(2, "0")}`;
        selectShape(index);
      }
      shapeButtons.forEach((button) => {
        button.addEventListener("click", () => setShape(Number(button.dataset.shape)), { signal });
      });

      const motion = gsap.matchMedia();
      cleanups.push(() => motion.revert());
      motion.add("(prefers-reduced-motion: no-preference)", () => {
        // The hero contracts as a whole; sections below keep natural scrolling.
        gsap.to(".hero-panel", {
          scaleX: 0.955,
          scaleY: 0.935,
          borderBottomLeftRadius: 34,
          borderBottomRightRadius: 34,
          ease: "none",
          scrollTrigger: {
            trigger: ".hero-stage",
            start: "top top",
            end: "bottom bottom",
            scrub: 0.6,
          },
        });
        gsap.to(".hero-panel__copy", {
          yPercent: -16,
          autoAlpha: 0.56,
          ease: "none",
          scrollTrigger: {
            trigger: ".hero-stage",
            start: "top top",
            end: "bottom bottom",
            scrub: 0.6,
          },
        });
        gsap.to(".hero-panel__bottom, .visual-caption", {
          autoAlpha: 0,
          ease: "none",
          scrollTrigger: { trigger: ".hero-stage", start: "top top", end: "+=320", scrub: 0.5 },
        });
        // Line reveal adapted from Great UI Typography/TextReveal. The mask reaches past the
        // line box on every side, so wide glyphs and descenders (g, y, 。) are never cut.
        const hiddenMask = "inset(-25% -8% 102% -8%)";
        const shownMask = "inset(-25% -8% -30% -8%)";
        root.querySelectorAll(".reveal-heading").forEach((heading) => {
          const lines = [...heading.querySelectorAll<HTMLElement>(":scope > span")];
          gsap.set(lines, { yPercent: 38, clipPath: hiddenMask });
          ScrollTrigger.create({
            trigger: heading,
            start: "top 85%",
            once: true,
            onEnter: () =>
              gsap.to(lines, {
                yPercent: 0,
                clipPath: shownMask,
                duration: 0.9,
                stagger: 0.14,
                ease: "power3.out",
                clearProps: "clipPath,transform",
              }),
          });
        });

        // The overview sentence lights up line by line with the scroll, like reading along.
        root.querySelectorAll<HTMLElement>(".reveal-scrub").forEach((paragraph) => {
          SplitText.create(paragraph, {
            type: "lines",
            linesClass: "reveal-line",
            autoSplit: true,
            onSplit: (self) =>
              gsap.fromTo(
                self.lines,
                { opacity: 0.16, y: 14 },
                {
                  opacity: 1,
                  y: 0,
                  stagger: 0.35,
                  ease: "none",
                  scrollTrigger: {
                    trigger: paragraph,
                    start: "top 88%",
                    end: "bottom 55%",
                    scrub: 0.6,
                  },
                },
              ),
          });
        });

        // Supporting text rises in as it arrives, in small groups.
        const risers = gsap.utils.toArray<HTMLElement>(
          [
            ".section-meta",
            ".section-next",
            ".accordion__item",
            ".home-news-list li",
            ".empty-news",
            ".section-archive-link",
            ".site-footer__brand",
            ".site-footer nav a",
            // Not the copyright row: it is the page's last line and can never scroll to 92%.
          ]
            .map((selector) => `#main-content ${selector}`)
            .join(","),
        );
        gsap.set(risers, { y: 26, opacity: 0 });
        ScrollTrigger.batch(risers, {
          start: "top 92%",
          once: true,
          interval: 0.08,
          onEnter: (batch) =>
            gsap.to(batch, {
              y: 0,
              opacity: 1,
              duration: 0.7,
              stagger: 0.07,
              ease: "power3.out",
              overwrite: true,
              clearProps: "transform,opacity",
            }),
        });
        const publications = [
          ...root.querySelectorAll<HTMLElement>(".publication-list .publication"),
        ];
        gsap.set(publications, { y: 25, opacity: 0 });
        ScrollTrigger.create({
          trigger: ".publication-list",
          start: "top 82%",
          once: true,
          onEnter: () =>
            gsap.fromTo(
              publications,
              { y: 25, opacity: 0 },
              {
                y: 0,
                opacity: 1,
                duration: 0.55,
                stagger: 0.12,
                ease: "power2.out",
              },
            ),
        });
      });

      const headerThemes = [
        [".home-about", "is-paper"],
        [".home-research", "is-sage"],
        [".news", "is-dark"],
        [".publications", "is-paper"],
        [".site-footer", "is-lime"],
      ] as const;
      const headerSections = headerThemes.map(
        ([selector, theme]) => [must<HTMLElement>(selector), theme] as const,
      );
      let activeTheme = "";
      let headerUpdateQueued = false;
      let headerFrame = 0;
      cleanups.push(() => cancelAnimationFrame(headerFrame));
      function syncHeaderTheme() {
        headerUpdateQueued = false;
        const threshold = 55;
        let theme: string = "";
        for (const [section, name] of headerSections)
          if (section.getBoundingClientRect().top <= threshold) theme = name;
        if (theme === activeTheme) return;
        siteHeader.classList.remove(...headerThemes.map(([, name]) => name));
        if (theme) siteHeader.classList.add(theme);
        activeTheme = theme;
      }
      function queueHeaderTheme() {
        if (headerUpdateQueued) return;
        headerUpdateQueued = true;
        headerFrame = requestAnimationFrame(syncHeaderTheme);
      }
      window.addEventListener("scroll", queueHeaderTheme, { passive: true, signal });
      window.addEventListener("resize", queueHeaderTheme, { signal });
      queueHeaderTheme();
      document.fonts.ready.then(() => {
        if (signal.aborted) return;
        // Older links used #manifesto and #explore for these sections.
        const renamed: Record<string, string> = { manifesto: "about", explore: "research" };
        const hash = location.hash.slice(1);
        const deepLink = document.getElementById(renamed[hash] ?? hash);
        deepLink?.scrollIntoView({ behavior: "instant" });
        ScrollTrigger.refresh();
        queueHeaderTheme();
      });

      async function startParticles() {
        if (reduceMotion.matches) return;
        const canvas = must<HTMLCanvasElement>("#hero-canvas");
        const THREE = await import("three");
        if (signal.aborted || reduceMotion.matches) return;
        let renderer: InstanceType<typeof THREE.WebGLRenderer>;
        try {
          renderer = new THREE.WebGLRenderer({
            canvas,
            alpha: true,
            antialias: true,
            powerPreference: "low-power",
          });
        } catch {
          canvas.closest(".hero-panel__visual")?.classList.add("no-webgl");
          return;
        }
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
        renderer.autoClear = false;
        const backgroundScene = new THREE.Scene();
        const backgroundCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
        const backgroundGeometry = new THREE.PlaneGeometry(2, 2);
        const backgroundMaterial = new THREE.ShaderMaterial({
          depthTest: false,
          depthWrite: false,
          uniforms: {
            uTime: { value: 0 },
            uAspect: { value: 1 },
          },
          vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
          fragmentShader: `
      precision highp float;
      varying vec2 vUv;
      uniform float uTime;
      uniform float uAspect;
      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
                   mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y);
      }
      void main() {
        vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0);
        float t = uTime * 0.13;
        float field = noise(p * 2.5 + vec2(t, -t * 0.6));
        float detail = noise(p * 5.0 - vec2(t * 0.7, t * 0.35));
        float warp = (field - 0.5) * 0.65 + (detail - 0.5) * 0.16;
        float stream = p.x - 0.28 * sin(p.y * 4.0 + t * 2.0) + warp;
        float veil = exp(-abs(stream) * 2.7);
        float contour = pow(0.5 + 0.5 * sin((p.y + warp) * 11.0 - t * 4.0), 4.0);
        float glow = exp(-length((p - vec2(uAspect * 0.23, 0.02)) * vec2(1.0, 1.5)) * 2.6);
        vec3 color = vec3(0.034, 0.046, 0.035);
        color += vec3(0.038, 0.074, 0.03) * veil * (0.45 + 0.55 * contour);
        color += vec3(0.035, 0.054, 0.021) * glow;
        gl_FragColor = vec4(color, 1.0);
      }
    `,
        });
        backgroundScene.add(new THREE.Mesh(backgroundGeometry, backgroundMaterial));
        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
        camera.position.z = 9;
        const research = createResearchScene(THREE);
        const figure = research.root;
        scene.add(figure);
        // A theme picked while three.js was still loading is shown straight away.
        let activeShape = Math.max(
          0,
          shapeButtons.findIndex((button) => button.classList.contains("is-active")),
        );
        research.showTheme(activeShape);
        let visible = true;
        let frame = 0;
        let timer = 0;
        const drawTo = (target: { value: number }, to: number, delay: number) => {
          gsap.killTweensOf(target);
          gsap.to(target, {
            value: to,
            delay,
            duration: to ? 2.2 : 1.1,
            ease: to ? "power2.inOut" : "power2.in",
          });
        };
        selectShape = (index) => {
          if (index === activeShape) return;
          research.setTheme(index, drawTo);
          activeShape = index;
          clearInterval(timer);
          timer = window.setInterval(() => {
            if (visible && !document.hidden) setShape((activeShape + 1) % research.themeCount);
          }, 6800);
        };
        const resize = () => {
          const { width, height } = canvas.getBoundingClientRect();
          if (!width || !height) return;
          renderer.setSize(width, height, false);
          backgroundMaterial.uniforms.uAspect!.value = width / height;
          camera.aspect = width / height;
          const mobile = window.innerWidth <= 640;
          camera.position.z = mobile ? 11 : 9;
          figure.scale.setScalar(mobile ? 0.66 : 1);
          figure.position.x = mobile ? 0 : 2.35;
          camera.updateProjectionMatrix();
        };
        const resizeObserver = new ResizeObserver(resize);
        resizeObserver.observe(canvas);
        resize();
        const visibilityObserver = new IntersectionObserver(([entry]) => {
          visible = entry.isIntersecting;
        });
        visibilityObserver.observe(canvas);
        const started = performance.now();
        const render = () => {
          frame = requestAnimationFrame(render);
          if (!visible || document.hidden || reduceMotion.matches) return;
          const t = (performance.now() - started) * 0.001;
          backgroundMaterial.uniforms.uTime!.value = t;
          // A slow, measured sway instead of a spin: the figure stays readable.
          figure.rotation.y = Math.sin(t * 0.11) * 0.22;
          figure.rotation.x = Math.sin(t * 0.17) * 0.05;
          figure.position.y = (window.innerWidth <= 640 ? 1.3 : 0) + Math.sin(t * 0.4) * 0.06;
          research.update(t);
          renderer.clear();
          renderer.render(backgroundScene, backgroundCamera);
          renderer.clearDepth();
          renderer.render(scene, camera);
        };
        render();
        timer = window.setInterval(() => {
          if (visible && !document.hidden) setShape((activeShape + 1) % research.themeCount);
        }, 6800);
        const disposeParticles = () => {
          cancelAnimationFrame(frame);
          clearInterval(timer);
          resizeObserver.disconnect();
          visibilityObserver.disconnect();
          gsap.killTweensOf(research.reveals);
          research.dispose();
          backgroundGeometry.dispose();
          backgroundMaterial.dispose();
          renderer.dispose();
        };
        signal.addEventListener("abort", disposeParticles, { once: true });
      }

      // A phone should not compile and draw two WebGL scenes during the logo intro.
      startHero = () => {
        startParticles().catch(() => {
          if (signal.aborted) return;
          must<HTMLElement>(".hero-panel__visual").classList.add("no-webgl");
        });
      };
      if (loaderFinished) startHero();
    });
  } catch (error) {
    dispose();
    throw error;
  }
  return dispose;
}
