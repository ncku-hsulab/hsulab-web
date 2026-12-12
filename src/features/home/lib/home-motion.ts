import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import "@/features/home/styles/home.css";
import { createResearchScene } from "./hero-scene";

gsap.registerPlugin(ScrollTrigger, SplitText);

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
  };
  // A persisted page keeps its React tree and listeners. The browser suspends it until pageshow.
  window.addEventListener(
    "pagehide",
    (event) => {
      if (!event.persisted) dispose();
    },
    { signal },
  );
  try {
    context.add(() => {
      function must<T extends Element>(selector: string): T {
        const element = root.querySelector<T>(selector);
        if (!element) throw new Error(`Missing element: ${selector}`);
        return element;
      }

      const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

      const siteHeader = must<HTMLElement>("#site-header");
      const shapeButtons = [...root.querySelectorAll<HTMLButtonElement>("[data-shape]")];
      const shapeLabels = shapeButtons.map((button) => button.dataset.label ?? "");
      let selectShape: (index: number) => void = () => {};
      const accordion = must<HTMLElement>("#research-accordion");
      accordion.addEventListener("toggle", () => ScrollTrigger.refresh(), {
        capture: true,
        signal,
      });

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
      window.addEventListener(
        "pageshow",
        (event) => {
          if (event.persisted) {
            ScrollTrigger.refresh();
            queueHeaderTheme();
          }
        },
        { signal },
      );
      // Leave normal hashes and restored positions to the browser and the router.
      if (location.hash === "#manifesto" || location.hash === "#explore") {
        must<HTMLElement>(location.hash === "#manifesto" ? "#about" : "#research").scrollIntoView({
          behavior: "instant",
        });
      }
      document.fonts.ready.then(() => {
        if (signal.aborted) return;
        ScrollTrigger.refresh();
        queueHeaderTheme();
      });

      async function startParticles() {
        if (reduceMotion.matches) return;
        const canvas = must<HTMLCanvasElement>("#hero-canvas");
        const THREE = await import("three");
        if (signal.aborted || reduceMotion.matches) return;
        const renderer = new THREE.WebGLRenderer({
          canvas,
          alpha: true,
          antialias: true,
          powerPreference: "low-power",
        });
        const visual = must<HTMLElement>(".hero-panel__visual");
        visual.classList.add("has-webgl");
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
        const nextShape = () => {
          if (visible && !document.hidden && !reduceMotion.matches)
            setShape((activeShape + 1) % research.themeCount);
        };
        selectShape = (index) => {
          if (index === activeShape) return;
          research.setTheme(index, drawTo);
          activeShape = index;
          clearInterval(timer);
          timer = window.setInterval(nextShape, 6800);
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
        timer = window.setInterval(nextShape, 6800);
        const disposeParticles = () => {
          visual.classList.remove("has-webgl");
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

      void startParticles().catch(() => {
        if (!signal.aborted) must<HTMLElement>(".hero-panel__visual").classList.remove("has-webgl");
      });
    });
  } catch (error) {
    dispose();
    throw error;
  }
  return dispose;
}
