import gsap from "gsap";
import { INTRO_VIEWS, type MarkIntroState } from "./mark-intro";

type Column = { x: number; z: number };
export const INTRO_MOMENTS = [0.35, 1.2, 1.65, 2.7, 3.35, 4.05] as const;

/** The homepage loader and logo studies use the same camera, lift and top reveal tweens. */
export function addMarkIntroMotion(
  timeline: gsap.core.Timeline,
  state: MarkIntroState,
  columns: Column[],
) {
  const { start, overhead, logo } = INTRO_VIEWS;
  columns.forEach(({ x, z }, index) =>
    timeline.to(
      state.rise[index]!,
      { y: 1, duration: x === 0 ? 0.6 : 0.5, ease: x === 0 ? "expo.out" : "back.out(1.7)" },
      0.05 + x * 0.2 + z * 0.05,
    ),
  );
  timeline
    .fromTo(state.view, { ...start }, { az: 0.85, el: 0.5, duration: 1.05, ease: "power2.out" }, 0)
    .to(state.view, { ...overhead, duration: 0.8, ease: "power3.inOut" }, 1.0)
    .to(state.tops, { reveal: 1, duration: 0.35, ease: "power1.inOut" }, 1.45)
    .to(state.view, { ...logo, duration: 0.85, ease: "power3.inOut" }, 2.25)
    .to(state.tops, { reveal: 0, duration: 0.4, ease: "power1.inOut" }, 2.3);
  return timeline;
}

const columns: Column[] = [0, 1, 2].flatMap((x) =>
  [0, 1, 2].filter((z) => x !== 1 || z === 1).map((z) => ({ x, z })),
);
const sampleState: MarkIntroState = {
  view: { ...INTRO_VIEWS.start },
  rise: columns.map(() => ({ y: 0 })),
  tops: { reveal: 0 },
};
const samples = addMarkIntroMotion(gsap.timeline({ paused: true }), sampleState, columns);

export function sampleMarkIntro(time: number) {
  samples.time(Math.max(0, Math.min(3.2, time)), false);
  const { az, el, fov, frame, tx, ty, tz } = sampleState.view;
  return {
    view: { az, el, fov, frame, tx, ty, tz },
    rise: (x: number, z: number) =>
      sampleState.rise[columns.findIndex((column) => column.x === x && column.z === z)]?.y ?? 0,
    reveal: sampleState.tops.reveal,
  };
}
