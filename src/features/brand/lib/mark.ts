/**
 * The HsuLab mark: a 3×3 grid (cell 92) of heights
 *   2 0 0
 *   2 1 0
 *   2 0 1
 * seen from straight above: the tall stem, the lower step (connector and block) and the lime
 * dot. One rule shapes every module: its free top-left and bottom-right corners are round
 * (46, half a cell), the others nearly square (6), so the whole mark flows from top left to
 * bottom right; the dot sits half outside the grid, a mark beside the letter rather than a
 * stroke of it. Two renderings: flat (two tones, the default everywhere) and lit (the 3D intro's
 * lighting seen from above: MARK_LIGHT's overhead frame is exactly what the gradients below
 * paint; the two are frozen together, so changing the light means re-deriving them).
 */

export const MARK_PATHS = {
  stem: "M46 0H86A6 6 0 0 1 92 6V230A46 46 0 0 1 46 276H6A6 6 0 0 1 0 270V46A46 46 0 0 1 46 0Z",
  /**
   * The lower step: connector and block as one piece, joined by concave fillets (23) where
   * they meet. It reaches 4 units under the stem so the stem's edge blends into it.
   */
  lower:
    "M88 92H178A6 6 0 0 1 184 98V161A23 23 0 0 0 207 184H270A6 6 0 0 1 276 190V230A46 46 0 0 1 230 276H190A6 6 0 0 1 184 270V207A23 23 0 0 0 161 184H88Z",
  /** The lime dot, half outside the grid's top-right corner (the mark's frame allows for it). */
  accent: "M240 14A22 22 0 1 1 284 14A22 22 0 1 1 240 14Z",
  /** The lower step as a 3D piece, from the stem's edge. */
  step: "M92 92H178A6 6 0 0 1 184 98V161A23 23 0 0 0 207 184H270A6 6 0 0 1 276 190V230A46 46 0 0 1 230 276H190A6 6 0 0 1 184 270V207A23 23 0 0 0 161 184H92Z",
} as const;

/** The 3D pieces: each piece's outline and its height in cells. */
export const MARK_PIECES = [
  { d: MARK_PATHS.stem, height: 2 },
  { d: MARK_PATHS.step, height: 1 },
] as const;

export const MARK_LIME = "#d1fa55";

/**
 * Light for the 3D solid (world units are cells, x/z in −1.5…1.5, y up; colours are the
 * sRGB values written to screen). The tones differ only where the top faces are concerned.
 */
export const MARK_LIGHT = {
  metal: [0.215, 0.235, 0.228],
  ambient: 0.14,
  sky: 0.3,
  key: [-0.6, 1.0, 0.45],
  keyStrength: 0.6,
  lamp: [-1.0, 3.6, -1.1],
  lampRange: 2.6,
  lampColor: [0.27, 0.47, 0.12],
  depth: 0.3,
  envLow: [0.015, 0.03, 0.022],
  envHigh: [0.06, 0.075, 0.08],
  horizon: [0.07, 0.16, 0.06],
  softboxLow: [0.42, 0.68, 0.24],
  softboxHigh: [0.44, 0.55, 0.68],
  sheenWidth: 0.5,
  backOffset: 3.3,
  backStrength: 0.8,
  sheenFrom: -0.95,
  sheenTo: -0.2,
  spec: 0.12,
  glassBase: [0.015, 0.02, 0.02],
  glassDeep: [0.02, 0.07, 0.05],
  glassGreen: [0.36, 0.62, 0.22],
  glassCool: [0.5, 0.64, 0.78],
  glassFlow: [0.8, 0.0, -0.6],
  glassReflect: [0.62, 0.68, 0.74],
  rim: [0.78, 0.92, 0.7],
  shadow: 0.36,
  penumbra: 0.12,
};
export const MARK_LIGHT_ON_DARK = {
  ...MARK_LIGHT,
  metal: [0.4, 0.425, 0.418],
  envHigh: [0.1, 0.112, 0.116],
  lampColor: [0.3, 0.52, 0.14],
  shadow: 0.3,
};

/** Which background the mark sits on: the lighting is tuned for each. */
export type MarkTone = "light" | "dark";

type Radial = {
  cx: number;
  cy: number;
  r: number;
  stops: ReadonlyArray<readonly [number, string]>;
};
type Shadow = { x1: number; x2: number; stops: ReadonlyArray<readonly [number, number]> };

/** The overhead frame of MARK_LIGHT (light) and MARK_LIGHT_ON_DARK (dark), as gradients. */
const LEVELS: Record<MarkTone, { upper: Radial; lower: Radial; shadow: Shadow }> = {
  light: {
    upper: {
      cx: 46.0,
      cy: 36.8,
      r: 335.84,
      stops: [
        [0.0, "#76a463"],
        [0.0417, "#76a362"],
        [0.0833, "#75a162"],
        [0.125, "#739e61"],
        [0.1667, "#719b60"],
        [0.2083, "#6f975f"],
        [0.25, "#6c925e"],
        [0.2917, "#698d5d"],
        [0.3333, "#66885c"],
        [0.375, "#64845a"],
        [0.4167, "#617f59"],
        [0.4583, "#5f7b58"],
        [0.5, "#5c7757"],
        [0.5417, "#5a7356"],
        [0.5833, "#587055"],
        [0.625, "#576d55"],
        [0.6667, "#556a54"],
        [0.7083, "#536753"],
        [0.75, "#526553"],
        [0.7917, "#516352"],
        [0.8333, "#506152"],
        [0.875, "#4f5f51"],
        [0.9167, "#4e5e51"],
        [0.9583, "#4d5c50"],
        [1.0, "#4c5b50"],
      ],
    },
    lower: {
      cx: 46.0,
      cy: 36.8,
      r: 335.84,
      stops: [
        [0.0, "#57744e"],
        [0.0417, "#57744e"],
        [0.0833, "#57734e"],
        [0.125, "#56734d"],
        [0.1667, "#56714d"],
        [0.2083, "#55704d"],
        [0.25, "#546e4c"],
        [0.2917, "#536d4c"],
        [0.3333, "#526b4b"],
        [0.375, "#51694b"],
        [0.4167, "#50674a"],
        [0.4583, "#4e654a"],
        [0.5, "#4d6349"],
        [0.5417, "#4c6149"],
        [0.5833, "#4b5f48"],
        [0.625, "#4a5d48"],
        [0.6667, "#495b47"],
        [0.7083, "#485947"],
        [0.75, "#475847"],
        [0.7917, "#465646"],
        [0.8333, "#455546"],
        [0.875, "#445446"],
        [0.9167, "#445245"],
        [0.9583, "#435145"],
        [1.0, "#435045"],
      ],
    },
    shadow: {
      x1: 136.16,
      x2: 158.24,
      stops: [
        [0.0, 0.36],
        [0.0833, 0.3529],
        [0.1667, 0.3333],
        [0.25, 0.3037],
        [0.3333, 0.2667],
        [0.4167, 0.2246],
        [0.5, 0.18],
        [0.5833, 0.1354],
        [0.6667, 0.0933],
        [0.75, 0.0562],
        [0.8333, 0.0267],
        [0.9167, 0.0071],
        [1.0, 0.0],
      ],
    },
  },
  dark: {
    upper: {
      cx: 46.0,
      cy: 36.8,
      r: 335.84,
      stops: [
        [0.0, "#b1e39c"],
        [0.0417, "#b1e29c"],
        [0.0833, "#b0e09b"],
        [0.125, "#aedd9a"],
        [0.1667, "#acd999"],
        [0.2083, "#a9d598"],
        [0.25, "#a6cf97"],
        [0.2917, "#a3ca95"],
        [0.3333, "#a0c594"],
        [0.375, "#9dc092"],
        [0.4167, "#9abb91"],
        [0.4583, "#97b690"],
        [0.5, "#95b18f"],
        [0.5417, "#92ad8e"],
        [0.5833, "#90aa8d"],
        [0.625, "#8ea68c"],
        [0.6667, "#8ca38b"],
        [0.7083, "#8ba08a"],
        [0.75, "#899e89"],
        [0.7917, "#889b89"],
        [0.8333, "#879988"],
        [0.875, "#869788"],
        [0.9167, "#859687"],
        [0.9583, "#849487"],
        [1.0, "#839386"],
      ],
    },
    lower: {
      cx: 46.0,
      cy: 36.8,
      r: 335.84,
      stops: [
        [0.0, "#88a77e"],
        [0.0417, "#88a77e"],
        [0.0833, "#88a77e"],
        [0.125, "#87a67d"],
        [0.1667, "#86a57d"],
        [0.2083, "#85a37d"],
        [0.25, "#84a17c"],
        [0.2917, "#839f7c"],
        [0.3333, "#829d7b"],
        [0.375, "#819b7a"],
        [0.4167, "#7f997a"],
        [0.4583, "#7e9679"],
        [0.5, "#7d9479"],
        [0.5417, "#7c9278"],
        [0.5833, "#7a9077"],
        [0.625, "#798e77"],
        [0.6667, "#788c76"],
        [0.7083, "#778a76"],
        [0.75, "#768875"],
        [0.7917, "#758675"],
        [0.8333, "#748574"],
        [0.875, "#738374"],
        [0.9167, "#728274"],
        [0.9583, "#728173"],
        [1.0, "#718073"],
      ],
    },
    shadow: {
      x1: 136.16,
      x2: 158.24,
      stops: [
        [0.0, 0.3],
        [0.0833, 0.2941],
        [0.1667, 0.2778],
        [0.25, 0.2531],
        [0.3333, 0.2222],
        [0.4167, 0.1872],
        [0.5, 0.15],
        [0.5833, 0.1128],
        [0.6667, 0.0778],
        [0.75, 0.0469],
        [0.8333, 0.0222],
        [0.9167, 0.0059],
        [1.0, 0.0],
      ],
    },
  },
};

/**
 * The flat mark's colours: the stem in the wordmark's ink, the lower step a deep green-ink
 * (the same family, one level down), the lime dot. The Logo component reads them from CSS variables (see logo.css),
 * so a context can retheme it; these are the defaults and what standalone files use.
 */
export const FLAT_TONES: Record<MarkTone, { ink: string; step: string; accent: string }> = {
  light: { ink: "#171915", step: "#3f5a37", accent: MARK_LIME },
  dark: { ink: "#f4f5ec", step: "#9dbb86", accent: MARK_LIME },
};

function radial(id: string, { cx, cy, r, stops }: Radial) {
  return `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${cx}" cy="${cy}" r="${r}">${stops
    .map(([offset, color]) => `<stop offset="${offset}" stop-color="${color}"/>`)
    .join("")}</radialGradient>`;
}

/**
 * The lit mark's inner SVG markup (the gradients of the 3D intro seen from above), in the
 * 0 0 276 276 frame. `id` prefixes the gradient ids so several marks can share a page.
 * Static markup built from constants only. Pieces carry the Logo's classes for animation.
 */
export function litMarkup(id: string, tone: MarkTone) {
  const { upper, lower, shadow } = LEVELS[tone];
  return [
    "<defs>",
    radial(`${id}-lower`, lower),
    radial(`${id}-upper`, upper),
    `<linearGradient id="${id}-shadow" gradientUnits="userSpaceOnUse" x1="${shadow.x1}" y1="0" x2="${shadow.x2}" y2="0">${shadow.stops
      .map(
        ([offset, opacity]) =>
          `<stop offset="${offset}" stop-color="#000" stop-opacity="${opacity}"/>`,
      )
      .join("")}</linearGradient>`,
    "</defs>",
    `<g class="logo__step"><path fill="url(#${id}-lower)" d="${MARK_PATHS.lower}"/><path fill="url(#${id}-shadow)" d="${MARK_PATHS.lower}"/></g>`,
    `<path class="logo__stem" fill="url(#${id}-upper)" d="${MARK_PATHS.stem}"/>`,
    `<path class="logo__accent" fill="${MARK_LIME}" d="${MARK_PATHS.accent}"/>`,
  ].join("");
}

export type MarkVariant = "flat" | "lit";

function flatMarkup(tone: MarkTone) {
  const { ink, step, accent } = FLAT_TONES[tone];
  return [
    `<path fill="${step}" d="${MARK_PATHS.lower}"/>`,
    `<path fill="${ink}" d="${MARK_PATHS.stem}"/>`,
    `<path fill="${accent}" d="${MARK_PATHS.accent}"/>`,
  ].join("");
}

/** A standalone SVG file of the mark: for downloads and the favicon. */
export function markSvg(tone: MarkTone, variant: MarkVariant = "flat") {
  const inner = variant === "lit" ? litMarkup("hsulab", tone) : flatMarkup(tone);
  // The frame reaches past the grid's top-right corner, where the dot sits half outside.
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -8 284 284" role="img" aria-label="HsuLab">${inner}</svg>`;
}

export const markDataUri = (tone: MarkTone, variant: MarkVariant = "flat") =>
  `data:image/svg+xml,${encodeURIComponent(markSvg(tone, variant))}`;
