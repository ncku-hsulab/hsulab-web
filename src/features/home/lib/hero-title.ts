import gsap from "gsap";
import { LAB_WORD_TAILS } from "@/features/brand/components/lab-name";

/**
 * The homepage title's first-visit motion: "Health Sports Uplift LAB." is spelled out from
 * the initials of HSULAB., held for a beat, then the rest of each word folds away and the
 * initials close up into the title. The tails exist only while it plays, so the served
 * heading (and what crawlers and screen readers get) is always "HSULAB.".
 */
export function prepareHeroTitle(title: HTMLElement) {
  const word = title.querySelector<HTMLElement>(".hero-title__word");
  const initials = [...title.querySelectorAll<HTMLElement>(".hero-title__initial")];
  const box = title.parentElement;
  if (!word || !box || initials.length !== LAB_WORD_TAILS.length) return undefined;

  const tails = initials.map((initial, index) => {
    const tail = document.createElement("span");
    tail.className = "hero-title__tail";
    tail.setAttribute("aria-hidden", "true");
    tail.textContent = LAB_WORD_TAILS[index]!;
    initial.after(tail);
    return tail;
  });
  // Spelled out, the name is about four times as wide; it starts scaled to fit the column.
  const fit = () => Math.min(1, (box.clientWidth * 0.96) / word.offsetWidth);
  gsap.set(word, { scale: fit() });

  let timeline: gsap.core.Timeline | undefined;
  const revert = () => {
    timeline?.kill();
    timeline = undefined;
    for (const tail of tails) tail.remove();
    gsap.set(word, { clearProps: "transform" });
  };

  return {
    /** Folds the words into HSU after `delay` seconds. */
    play(delay = 0) {
      if (timeline) return;
      gsap.set(word, { scale: fit() });
      timeline = gsap
        .timeline({ delay, onComplete: revert })
        .to(tails, {
          width: 0,
          marginRight: 0,
          opacity: 0,
          duration: 0.85,
          stagger: 0.07,
          ease: "power3.inOut",
        })
        .to(word, { scale: 1, duration: 0.99, ease: "power3.inOut" }, 0);
    },
    revert,
  };
}
