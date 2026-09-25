import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import "./experience.css";

gsap.registerPlugin(ScrollTrigger);

const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const loader = document.getElementById("loader");
const menu = document.getElementById("floating-nav");
const menuButton = document.getElementById("menu-toggle");
const menuPanel = document.getElementById("floating-menu");
const backdrop = document.getElementById("menu-backdrop");
const curtain = document.getElementById("curtain");
let loaderTimeline;
let navigating = false;

function finishLoader() {
  loaderTimeline?.kill();
  loader.hidden = true;
  document.documentElement.classList.remove("loading");
  gsap.from(".hero-panel__copy > *", {
    y: reduceMotion.matches ? 0 : 24,
    autoAlpha: 0,
    duration: reduceMotion.matches ? 0 : 0.75,
    stagger: reduceMotion.matches ? 0 : 0.09,
    ease: "power3.out",
  });
}

if (reduceMotion.matches || sessionStorage.getItem("hsulab-intro-seen")) {
  finishLoader();
} else {
  document.documentElement.classList.add("loading");
  loaderTimeline = gsap
    .timeline({ onComplete: finishLoader })
    .to(".loader__line path", { strokeDashoffset: 0, duration: 0.75, ease: "power2.inOut" })
    .from(".loader strong", { y: 20, autoAlpha: 0, duration: 0.45, ease: "power3.out" }, "<0.22")
    .to(loader, { yPercent: -100, duration: 0.55, ease: "power3.inOut" }, "+=0.12");
  sessionStorage.setItem("hsulab-intro-seen", "1");
}
document.getElementById("skip-loader").addEventListener("click", finishLoader);

function closeMenu(restoreFocus = false) {
  if (menuButton.getAttribute("aria-expanded") === "false") return;
  menu.classList.remove("is-open");
  menuButton.setAttribute("aria-expanded", "false");
  menuButton.setAttribute("aria-label", "開啟導覽選單");
  menuButton.querySelector(".floating-nav__toggle-label").textContent = "MENU";
  backdrop.hidden = true;
  gsap.killTweensOf(menuPanel);
  if (reduceMotion.matches) {
    menuPanel.hidden = true;
  } else {
    gsap.to(menuPanel, {
      y: -8,
      autoAlpha: 0,
      duration: 0.18,
      ease: "power2.in",
      onComplete: () => (menuPanel.hidden = true),
    });
  }
  if (restoreFocus) menuButton.focus();
}

function openMenu() {
  gsap.killTweensOf(menuPanel);
  menuPanel.hidden = false;
  backdrop.hidden = false;
  menu.classList.add("is-open");
  menuButton.setAttribute("aria-expanded", "true");
  menuButton.setAttribute("aria-label", "關閉導覽選單");
  menuButton.querySelector(".floating-nav__toggle-label").textContent = "CLOSE";
  if (!reduceMotion.matches) {
    gsap.fromTo(
      menuPanel,
      { y: -8, autoAlpha: 0, scale: 0.96 },
      { y: 0, autoAlpha: 1, scale: 1, duration: 0.3, ease: "power3.out" },
    );
    gsap.from(menuPanel.querySelectorAll("a"), {
      y: 11,
      autoAlpha: 0,
      duration: 0.33,
      stagger: 0.035,
      ease: "power2.out",
    });
  }
  menuPanel.querySelector("a").focus();
}

menuButton.addEventListener("click", () => {
  if (menuButton.getAttribute("aria-expanded") === "true") closeMenu(true);
  else openMenu();
});
backdrop.addEventListener("click", () => closeMenu(true));
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeMenu(true);
  if (event.key !== "Tab" || menuButton.getAttribute("aria-expanded") !== "true") return;
  const focusable = [menuButton, ...menuPanel.querySelectorAll("a")];
  const index = focusable.indexOf(document.activeElement);
  if (event.shiftKey && index === 0) {
    event.preventDefault();
    focusable.at(-1).focus();
  } else if (!event.shiftKey && index === focusable.length - 1) {
    event.preventDefault();
    focusable[0].focus();
  }
});

// The split-curtain rhythm is adapted from Great UI's Curtain Page Transition.
function goToSection(hash) {
  const target = document.querySelector(hash);
  if (!target || navigating) return;
  closeMenu();
  if (reduceMotion.matches) {
    history.pushState(null, "", hash);
    target.scrollIntoView({ behavior: "instant" });
    target.focus({ preventScroll: true });
    return;
  }
  navigating = true;
  curtain.classList.add("is-active");
  const left = curtain.querySelector(".curtain__left");
  const right = curtain.querySelector(".curtain__right");
  const label = curtain.querySelector("span");
  gsap.set(left, { xPercent: -100 });
  gsap.set(right, { xPercent: 100 });
  gsap.set(label, { autoAlpha: 0 });
  gsap
    .timeline({
      onComplete: () => {
        curtain.classList.remove("is-active");
        navigating = false;
      },
    })
    .to([left, right], { xPercent: 0, duration: 0.39, ease: "power3.inOut" })
    .to(label, { autoAlpha: 1, duration: 0.15 }, "<0.16")
    .call(() => {
      history.pushState(null, "", hash);
      window.scrollTo({ top: target.offsetTop, behavior: "instant" });
      target.focus({ preventScroll: true });
    })
    .to(label, { autoAlpha: 0, duration: 0.16 })
    .to(left, { xPercent: -100, duration: 0.45, ease: "power3.inOut" }, "<")
    .to(right, { xPercent: 100, duration: 0.45, ease: "power3.inOut" }, "<");
}

menuPanel.addEventListener("click", (event) => {
  const anchor = event.target.closest("a[href^='#']");
  if (!anchor) return;
  event.preventDefault();
  goToSection(anchor.getAttribute("href"));
});

const accordion = document.getElementById("research-accordion");
accordion.addEventListener("click", (event) => {
  const button = event.target.closest("button[aria-controls]");
  if (!button) return;
  const active = accordion.querySelector('button[aria-expanded="true"]');
  const nextBody = document.getElementById(button.getAttribute("aria-controls"));
  const nextOpen = active !== button;
  if (active) {
    const oldBody = document.getElementById(active.getAttribute("aria-controls"));
    gsap.killTweensOf(oldBody);
    active.setAttribute("aria-expanded", "false");
    active.querySelector("i").textContent = "+";
    active.closest(".accordion__item").classList.remove("is-open");
    if (reduceMotion.matches) oldBody.hidden = true;
    else
      gsap.to(oldBody, {
        height: 0,
        duration: 0.26,
        ease: "power2.inOut",
        onComplete: () => {
          oldBody.hidden = true;
          gsap.set(oldBody, { clearProps: "height" });
        },
      });
  }
  if (nextOpen) {
    gsap.killTweensOf(nextBody);
    nextBody.hidden = false;
    button.setAttribute("aria-expanded", "true");
    button.querySelector("i").textContent = "−";
    button.closest(".accordion__item").classList.add("is-open");
    if (!reduceMotion.matches)
      gsap.fromTo(
        nextBody,
        { height: 0 },
        {
          height: "auto",
          duration: 0.33,
          ease: "power2.inOut",
          onComplete: () => gsap.set(nextBody, { clearProps: "height" }),
        },
      );
    gsap.to("#field-word", {
      autoAlpha: 0,
      y: -8,
      duration: 0.15,
      onComplete: () => {
        document.getElementById("field-word").textContent = button.dataset.word;
        gsap.fromTo(
          "#field-word",
          { autoAlpha: 0, y: 8 },
          { autoAlpha: 1, y: 0, duration: reduceMotion.matches ? 0 : 0.25 },
        );
      },
    });
  } else {
    document.getElementById("field-word").textContent = "EXPLORE";
  }
  ScrollTrigger.refresh();
});

const motion = gsap.matchMedia();
motion.add("(prefers-reduced-motion: no-preference)", () => {
  gsap.to(".hero-panel", {
    scaleX: 0.958,
    scaleY: 0.936,
    borderBottomLeftRadius: 42,
    borderBottomRightRadius: 42,
    ease: "none",
    scrollTrigger: { trigger: ".hero-stage", start: "top top", end: "bottom bottom", scrub: 0.55 },
  });
  gsap.to(".hero-panel__copy", {
    y: -52,
    autoAlpha: 0.28,
    ease: "none",
    scrollTrigger: { trigger: ".hero-stage", start: "top top", end: "bottom bottom", scrub: 0.65 },
  });
  gsap.to(".hero-panel__orbit", {
    scale: 1.24,
    y: -35,
    ease: "none",
    scrollTrigger: { trigger: ".hero-stage", start: "top top", end: "bottom bottom", scrub: 0.65 },
  });
  gsap.from(".manifesto h2", {
    xPercent: 14,
    ease: "none",
    scrollTrigger: { trigger: ".manifesto", start: "top bottom", end: "top 25%", scrub: 0.65 },
  });
  gsap.from(".explore__visual", {
    scale: 0.72,
    rotation: -30,
    ease: "none",
    scrollTrigger: { trigger: ".explore", start: "top bottom", end: "top 15%", scrub: 0.7 },
  });
  gsap.from(".collaborate h2", {
    xPercent: 13,
    ease: "none",
    scrollTrigger: { trigger: ".collaborate", start: "top bottom", end: "top 20%", scrub: 0.8 },
  });
  gsap.to(".collaborate__mesh", {
    yPercent: -12,
    ease: "none",
    scrollTrigger: { trigger: ".collaborate", start: "top bottom", end: "bottom top", scrub: 0.8 },
  });
});
document.fonts.ready.then(() => ScrollTrigger.refresh());

async function startSculpture() {
  if (reduceMotion.matches) return;
  const canvas = document.getElementById("hero-canvas");
  const THREE = await import("three");
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      powerPreference: "low-power",
    });
  } catch {
    canvas.closest(".hero-panel__orbit").classList.add("no-webgl");
    return;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.6));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
  camera.position.z = 8.4;
  const sculpture = new THREE.Group();
  scene.add(sculpture);
  const body = new THREE.Mesh(
    new THREE.TorusKnotGeometry(1.62, 0.38, 280, 24, 3, 5),
    new THREE.MeshPhysicalMaterial({
      color: 0xa8bd9f,
      metalness: 0.5,
      roughness: 0.21,
      clearcoat: 0.75,
      clearcoatRoughness: 0.14,
    }),
  );
  sculpture.add(body);
  const inner = new THREE.Mesh(
    new THREE.TorusKnotGeometry(1.15, 0.12, 220, 12, 2, 5),
    new THREE.MeshPhysicalMaterial({
      color: 0xd1fa55,
      metalness: 0.22,
      roughness: 0.34,
      emissive: 0x527317,
      emissiveIntensity: 0.28,
    }),
  );
  inner.rotation.set(0.8, 0.2, 1.1);
  sculpture.add(inner);
  const orbitMaterial = new THREE.MeshBasicMaterial({
    color: 0xa8b7a3,
    transparent: true,
    opacity: 0.56,
  });
  for (const [rx, ry, rz, radius] of [
    [0.55, 0.1, 0.8, 2.55],
    [1.2, 0.4, -0.5, 2.82],
    [-0.4, 1.1, 0.2, 2.37],
  ]) {
    const orbit = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.009, 5, 180), orbitMaterial);
    orbit.rotation.set(rx, ry, rz);
    sculpture.add(orbit);
  }
  const positions = new Float32Array(360 * 3);
  for (let i = 0; i < 360; i++) {
    const angle = Math.random() * Math.PI * 2;
    const elevation = Math.acos(2 * Math.random() - 1);
    const radius = 2.8 + Math.random() * 1.3;
    positions[i * 3] = radius * Math.sin(elevation) * Math.cos(angle);
    positions[i * 3 + 1] = radius * Math.sin(elevation) * Math.sin(angle);
    positions[i * 3 + 2] = radius * Math.cos(elevation);
  }
  const stars = new THREE.BufferGeometry();
  stars.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  sculpture.add(
    new THREE.Points(
      stars,
      new THREE.PointsMaterial({
        color: 0xc2e19b,
        size: 0.025,
        transparent: true,
        opacity: 0.82,
        sizeAttenuation: true,
      }),
    ),
  );
  scene.add(new THREE.AmbientLight(0xffffff, 1.15));
  const key = new THREE.DirectionalLight(0xe9ffcf, 5.2);
  key.position.set(-4, 5, 5);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x9ecf8d, 3.5);
  rim.position.set(4, -2, -4);
  scene.add(rim);
  const fill = new THREE.PointLight(0xffffff, 25);
  fill.position.set(2, -3, 3);
  scene.add(fill);

  const resize = () => {
    const { width, height } = canvas.getBoundingClientRect();
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.position.z = window.innerWidth <= 640 ? 11.3 : 8.4;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  };
  resize();
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(canvas);
  let visible = true;
  const visibilityObserver = new IntersectionObserver(
    ([entry]) => {
      visible = entry.isIntersecting;
    },
    { threshold: 0 },
  );
  visibilityObserver.observe(canvas);
  let frame;
  const started = performance.now();
  const render = () => {
    frame = requestAnimationFrame(render);
    if (!visible || document.hidden || reduceMotion.matches) return;
    const t = (performance.now() - started) * 0.001;
    sculpture.rotation.y = t * 0.075;
    sculpture.rotation.x = Math.sin(t * 0.22) * 0.11;
    inner.rotation.z = 1.1 - t * 0.04;
    sculpture.position.y = Math.sin(t * 0.43) * 0.09;
    renderer.render(scene, camera);
  };
  render();
  window.addEventListener(
    "pagehide",
    () => {
      cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      visibilityObserver.disconnect();
      sculpture.traverse((object) => object.geometry?.dispose());
      body.material.dispose();
      inner.material.dispose();
      orbitMaterial.dispose();
      renderer.dispose();
    },
    { once: true },
  );
}

startSculpture().catch(() => {
  document.querySelector(".hero-panel__orbit").classList.add("no-webgl");
});
