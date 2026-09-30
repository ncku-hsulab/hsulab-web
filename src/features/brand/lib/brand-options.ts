import { sampleMarkIntro } from "./intro-timeline";
import { MARK_VIEW, projectMark, type FaceKind, type MarkCells, type MarkProjection } from "./mark";

type FaceRole = "transparent" | "light" | "dark" | "highlight";
const cells: MarkCells = [
  [2, null, 1],
  [2, 1, 1],
  [2, null, 1],
];
const palette = {
  background: "#f4f4ef",
  light: "#929e8d",
  dark: "#171915",
  highlight: "#d1fa55",
  ink: "#171915",
};
type Camera = {
  az: number;
  el: number;
  crop: number;
  lens: number;
  projection: "perspective" | "orthographic";
};
// At the final perspective view, the uppermost and lowermost black corners share one screen x.
const alignedAz = 0.7853983267948965;
const loaderCamera: Camera = {
  az: alignedAz - MARK_VIEW.az,
  el: 0,
  crop: 1,
  lens: 1,
  projection: "perspective",
};
export type BrandOption = {
  id: string;
  baseId: string;
  score?: number;
  seed?: number;
  cells: MarkCells;
  palette: typeof palette;
  accentCell: { x: number; z: number };
  faces: Record<FaceKind, FaceRole>;
  camera: Camera;
};

/** Whole coplanar sides keep a single colour; no tops or accent faces are cut out. */
const placements: { score: number; faces: Record<FaceKind, FaceRole> }[] = [
  { score: 88, faces: { top: "dark", lit: "light", shade: "transparent", accent: "highlight" } },
  { score: 85, faces: { top: "dark", lit: "transparent", shade: "light", accent: "highlight" } },
];

export const BRAND_OPTIONS: BrandOption[] = placements.map((placement, index) => ({
  id: `H015-${String(index + 1).padStart(2, "0")}`,
  baseId: `H015-${String(index + 1).padStart(2, "0")}`,
  ...placement,
  cells,
  palette,
  accentCell: { x: 1, z: 1 },
  camera: loaderCamera,
}));

/** One repeatable, bounded study; the face colours are copied from either selected base. */
export function randomBrandOption(baseId: string, seed: number): BrandOption {
  const base = BRAND_OPTIONS.find((option) => option.id === baseId) ?? BRAND_OPTIONS[0]!;
  let value = seed >>> 0;
  const random = () => (value = (Math.imul(value, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  const left = random() < 0.5 ? 2 : 1;
  const right = left === 2 ? 1 : 2;
  const camera: Camera = {
    az: loaderCamera.az + (random() - 0.5) * 0.08,
    el: (random() - 0.5) * 0.16,
    crop: 0.94 + random() * 0.12,
    lens: 0.82 + random() * 0.42,
    projection: random() < 0.35 ? "orthographic" : "perspective",
  };
  return {
    baseId: base.id,
    id: `${base.id}-${(seed >>> 0).toString(36).toUpperCase()}`,
    seed: seed >>> 0,
    cells: [
      [left, null, right],
      [left, 1, right],
      [left, null, right],
    ],
    palette: base.palette,
    accentCell: base.accentCell,
    faces: base.faces,
    camera,
  };
}

/** Sample the actual loader timeline for the selected H015 face placement. */
export function optionFrame(option: BrandOption, progress: number): MarkProjection {
  const state = sampleMarkIntro(progress * 5.4);
  const { camera } = option;
  const turn = Math.max(0, Math.min(1, (progress * 5.4 - 2.25) / 0.85));
  const tilt = turn * turn * (3 - 2 * turn);
  const view = {
    ...state.view,
    az: state.view.az + camera.az * tilt,
    el: state.view.el + camera.el * tilt,
    frame: state.view.frame * camera.crop,
    fov: state.view.fov * camera.lens,
    orthographic: camera.projection === "orthographic",
  };
  return projectMark(view, option.cells, option.accentCell, state.rise);
}
