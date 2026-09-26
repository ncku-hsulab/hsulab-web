import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import "./experience.css";

gsap.registerPlugin(ScrollTrigger);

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
    document.documentElement.classList.remove("loading");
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
      const loader = must<HTMLElement>("#loader");
      const siteHeader = must<HTMLElement>("#site-header");
      const shapeButtons = [...root.querySelectorAll<HTMLButtonElement>("[data-shape]")];
      const shapeLabels = ["電腦視覺", "自然語言", "跨域研究"];
      let loaderTimeline: gsap.core.Timeline | undefined;
      let selectShape: (index: number) => void = () => {};
      let loaderFinished = false;
      const loaderDeadline = window.setTimeout(finishLoader, 2400);
      cleanups.push(() => {
        clearTimeout(loaderDeadline);
        loaderTimeline?.kill();
      });

      function finishLoader() {
        if (loaderFinished || signal.aborted) return;
        loaderFinished = true;
        clearTimeout(loaderDeadline);
        loaderTimeline?.kill();
        loader.hidden = true;
        document.documentElement.classList.remove("loading");
        if (!reduceMotion.matches) {
          gsap.from(".hero-panel__copy > *", {
            y: 22,
            autoAlpha: 0,
            duration: 0.7,
            stagger: 0.08,
            ease: "power3.out",
            clearProps: "transform,opacity,visibility",
          });
        }
      }

      let introSeen = true;
      try {
        introSeen = sessionStorage.getItem("hsulab-intro-seen") !== null;
        sessionStorage.setItem("hsulab-intro-seen", "1");
      } catch {
        /* Storage unavailable: show content immediately. */
      }
      if (reduceMotion.matches || introSeen) {
        finishLoader();
      } else {
        document.documentElement.classList.add("loading");
        loaderTimeline = gsap
          .timeline({ onComplete: finishLoader })
          .to(".loader__line path", { strokeDashoffset: 0, duration: 0.8, ease: "power2.inOut" })
          .from(
            ".loader strong",
            { y: 16, autoAlpha: 0, duration: 0.45, ease: "power3.out" },
            "<0.24",
          )
          .to(loader, { yPercent: -100, duration: 0.55, ease: "power3.inOut" }, "+=0.16");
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
        root.querySelectorAll(".reveal-heading").forEach((heading) => {
          // A restrained line reveal adapted from Great UI Typography/TextReveal.
          ScrollTrigger.create({
            trigger: heading,
            start: "top 82%",
            once: true,
            onEnter: () =>
              gsap.from(heading.querySelectorAll("span"), {
                y: 34,
                clipPath: "inset(0 0 100% 0)",
                duration: 0.8,
                stagger: 0.16,
                ease: "power3.out",
              }),
          });
        });
        ScrollTrigger.create({
          trigger: ".publication-list",
          start: "top 82%",
          once: true,
          onEnter: () =>
            gsap.from(".publication", {
              y: 25,
              duration: 0.55,
              stagger: 0.12,
              ease: "power2.out",
            }),
        });
      });

      const headerThemes = [
        [".manifesto", "is-paper"],
        [".explore", "is-sage"],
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
        const deepLink = document.getElementById(location.hash.slice(1));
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
            antialias: false,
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
        const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
        camera.position.z = 9;
        const side = 80;
        const count = side * side;
        const shapes = Array.from({ length: 3 }, () => new Float32Array(count * 3));
        const random = (n: number) => {
          const value = Math.sin(n * 127.1 + 78.233) * 43758.5453;
          return value - Math.floor(value);
        };
        const centers = [
          [-1.6, 0.3, 0],
          [1.55, 0.8, -0.4],
          [0.4, -1.45, 0.4],
        ];
        for (let i = 0; i < count; i++) {
          const u = ((i % side) / side) * Math.PI * 2;
          const v = ((Math.floor(i / side) + 0.5) / side) * Math.PI;
          // A folded 3D surface: denser than the earlier flat torus.
          const fold = 1.68 + 0.18 * Math.sin(7 * u + 5 * v) + 0.11 * Math.cos(11 * u - 3 * v);
          shapes[0][3 * i] = fold * Math.sin(v) * Math.cos(u);
          shapes[0][3 * i + 1] = 1.42 * Math.cos(v);
          shapes[0][3 * i + 2] = fold * Math.sin(v) * Math.sin(u);
          // Stacked, rippling sheets represent language/text signals.
          const row = Math.floor(i / side);
          shapes[1][3 * i] = (u / Math.PI - 1) * 2.55;
          shapes[1][3 * i + 1] = (row / side - 0.5) * 3.1;
          shapes[1][3 * i + 2] =
            0.7 * Math.sin(u * 2.7 + row * 0.095) + 0.42 * Math.cos(u * 5 - row * 0.11);
          const center = centers[i % 3]!;
          const azimuth = random(i * 3 + 1) * Math.PI * 2;
          const elevation = Math.acos(2 * random(i * 3 + 2) - 1);
          const radius = 0.25 + random(i * 3 + 3) * 1.12;
          shapes[2][3 * i] = center[0] + radius * Math.sin(elevation) * Math.cos(azimuth);
          shapes[2][3 * i + 1] = center[1] + radius * Math.sin(elevation) * Math.sin(azimuth);
          shapes[2][3 * i + 2] = center[2] + radius * Math.cos(elevation);
        }
        const positions = shapes[0].slice();
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
        const seeds = Float32Array.from({ length: count }, (_, i) => random(i * 17 + 9));
        geometry.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 1));
        const material = new THREE.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          uniforms: {
            uTime: { value: 0 },
            uLime: { value: new THREE.Color("#d1fa55") },
            uPale: { value: new THREE.Color("#dcebd4") },
          },
          vertexShader: `
      attribute float aSeed;
      uniform float uTime;
      varying float vSeed;
      varying float vDepth;
      void main() {
        vSeed = aSeed;
        vec4 p = modelViewMatrix * vec4(position, 1.0);
        vDepth = clamp((-p.z - 5.0) / 5.0, 0.0, 1.0);
        gl_Position = projectionMatrix * p;
        float shimmer = 1.0 + 0.12 * sin(uTime * 0.85 + aSeed * 24.0);
        gl_PointSize = (2.1 + aSeed * 3.2) * shimmer * (9.0 / -p.z);
      }
    `,
          fragmentShader: `
      uniform vec3 uLime;
      uniform vec3 uPale;
      varying float vSeed;
      varying float vDepth;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float core = 1.0 - smoothstep(0.05, 0.35, d);
        float halo = 1.0 - smoothstep(0.25, 0.5, d);
        float alpha = (core * 0.8 + halo * 0.25) * (1.0 - vDepth * 0.55);
        vec3 color = mix(uPale, uLime, vSeed * 0.78);
        gl_FragColor = vec4(color, alpha);
      }
    `,
        });
        const cloud = new THREE.Points(geometry, material);
        scene.add(cloud);
        let from = positions.slice();
        let target = shapes[0];
        const morph = { t: 1 };
        let lastMorphT = morph.t;
        let activeShape = 0;
        let visible = true;
        let frame = 0;
        let timer = 0;
        selectShape = (index) => {
          if (index === activeShape) return;
          from = positions.slice();
          target = shapes[index];
          activeShape = index;
          gsap.killTweensOf(morph);
          morph.t = 0;
          gsap.to(morph, { t: 1, duration: 1.7, ease: "power2.inOut" });
          clearInterval(timer);
          timer = window.setInterval(() => {
            if (visible && !document.hidden) setShape((activeShape + 1) % 3);
          }, 6800);
        };
        const resize = () => {
          const { width, height } = canvas.getBoundingClientRect();
          if (!width || !height) return;
          renderer.setSize(width, height, false);
          backgroundMaterial.uniforms.uAspect!.value = width / height;
          camera.aspect = width / height;
          const mobile = window.innerWidth <= 640;
          camera.position.z = mobile ? 10.5 : 9;
          cloud.scale.setScalar(mobile ? 0.74 : 1);
          cloud.position.x = mobile ? 0 : 2.25;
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
          if (morph.t !== lastMorphT) {
            for (let i = 0; i < positions.length; i++)
              positions[i] = from[i] + (target[i] - from[i]) * morph.t;
            geometry.attributes.position!.needsUpdate = true;
            lastMorphT = morph.t;
          }
          const t = (performance.now() - started) * 0.001;
          material.uniforms.uTime!.value = t;
          backgroundMaterial.uniforms.uTime!.value = t;
          cloud.rotation.y = t * 0.065;
          cloud.rotation.x = Math.sin(t * 0.21) * 0.12;
          cloud.position.y = (window.innerWidth <= 640 ? 1.1 : 0) + Math.sin(t * 0.4) * 0.08;
          renderer.clear();
          renderer.render(backgroundScene, backgroundCamera);
          renderer.clearDepth();
          renderer.render(scene, camera);
        };
        render();
        timer = window.setInterval(() => {
          if (visible && !document.hidden) setShape((activeShape + 1) % 3);
        }, 6800);
        const disposeParticles = () => {
          cancelAnimationFrame(frame);
          clearInterval(timer);
          gsap.killTweensOf(morph);
          resizeObserver.disconnect();
          visibilityObserver.disconnect();
          geometry.dispose();
          material.dispose();
          backgroundGeometry.dispose();
          backgroundMaterial.dispose();
          renderer.dispose();
        };
        signal.addEventListener("abort", disposeParticles, { once: true });
      }

      startParticles().catch(() => {
        if (signal.aborted) return;
        must<HTMLElement>(".hero-panel__visual").classList.add("no-webgl");
      });
    });
  } catch (error) {
    dispose();
    throw error;
  }
  return dispose;
}
