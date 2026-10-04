/**
 * The HsuLab mark: the seven equal squares of a capital H on a 3×3 grid, each raised to its
 * own level (MARK_CELLS): the left post 2, the right post 1, the lime bar 1.
 * H015-01: tops are dark, front faces are sage, side faces are transparent. The final
 * angle aligns the highest and lowest dark corners vertically. From above it is an H.
 *
 * The 3D intro draws the same faces in the same colours, so its last frame is this SVG.
 */

export type MarkTone = "light" | "dark" | "lime";

/**
 * Heights of the seven cells of a capital H, rows from the back to the front, in levels
 * 1 or 2 (null: not part of the H). Every cell is a full, equal square.
 */
export type MarkCells = readonly (readonly (number | null)[])[];
export const MARK_CELLS: MarkCells = [
  [2, null, 1],
  [2, 1, 1],
  [2, null, 1],
];
/** The lime cell, the raised bar between the two posts. */
export const MARK_LIME_CELL = { x: 1, z: 1 } as const;

/** The camera angle of the logo: azimuth from the front, elevation above the ground. */
export const MARK_VIEW = { az: Math.PI / 4, el: 0.72 } as const;

export const MARK_LIME = "#d1fa55";

/**
 * Colours per background: the tops, lit front faces, accent, wordmark and overhead reveal.
 * Side faces remain transparent on every background.
 */
export const MARK_TONES: Record<
  MarkTone,
  { top: string; lit: string; accent: string; ink: string; reveal: string }
> = {
  light: { top: "#171915", lit: "#929e8d", accent: MARK_LIME, ink: "#171915", reveal: "#929e8d" },
  dark: { top: "#f4f5ec", lit: "#929e8d", accent: MARK_LIME, ink: "#f4f5ec", reveal: "#929e8d" },
  lime: { top: "#171915", lit: "#4f6b3c", accent: "#171915", ink: "#171915", reveal: "#4f6b3c" },
};

export type FaceKind = "top" | "lit" | "shade" | "accent";
type Vec3 = [number, number, number];
type Box = { x: number; y: number; z: number; h: number; lime: boolean };

/** The cells as unit voxels; a ground cell is a flat square (height 0). */
export function markBoxes(
  cells: MarkCells = MARK_CELLS,
  limeCell: { x: number; z: number } = MARK_LIME_CELL,
): Box[] {
  const boxes: Box[] = [];
  cells.forEach((row, z) =>
    row.forEach((height, x) => {
      if (height === null) return;
      const lime = x === limeCell.x && z === limeCell.z;
      if (height === 0) boxes.push({ x, y: 0, z, h: 0, lime });
      for (let y = 0; y < height; y++) boxes.push({ x, y, z, h: 1, lime });
    }),
  );
  return boxes;
}

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Camera axes for a view: toward the viewer, screen right, screen up. */
export function viewAxes({ az, el }: { az: number; el: number }) {
  const toViewer: Vec3 = [Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)];
  const right: Vec3 = [Math.cos(az), 0, -Math.sin(az)];
  const up: Vec3 = [-Math.sin(az) * Math.sin(el), Math.cos(el), -Math.cos(az) * Math.sin(el)];
  return { toViewer, right, up };
}

export type MarkProjection = {
  /** Frame around the solid with a small margin, in projected units: [x, y, width, height]. */
  frame: [number, number, number, number];
  /** Visible faces, far to near. */
  faces: {
    kind: FaceKind;
    points: [number, number][];
    cell: { x: number; y: number; z: number };
  }[];
};

/**
 * The mark projected orthographically for a view. Faces between two voxels are skipped.
 * The frame is square with a small margin.
 */
export function projectMark(
  view: {
    az: number;
    el: number;
    fov?: number;
    frame?: number;
    tx?: number;
    ty?: number;
    tz?: number;
    orthographic?: boolean;
  } = MARK_VIEW,
  cells: MarkCells = MARK_CELLS,
  limeCell: { x: number; z: number } = MARK_LIME_CELL,
  rise: number | ((x: number, z: number) => number) = 1,
): MarkProjection {
  const { toViewer, right, up } = viewAxes(view);
  const framed = view.frame !== undefined;
  const perspective = !view.orthographic && view.fov !== undefined && framed;
  const distance = perspective ? view.frame! / 2 / Math.tan((view.fov! * Math.PI) / 360) : 0;
  const boxes = markBoxes(cells, limeCell);
  const filled = new Set(boxes.filter((b) => b.h).map((b) => `${b.x},${b.y},${b.z}`));
  const faces: (MarkProjection["faces"][number] & { depth: number })[] = [];
  for (const b of boxes) {
    const { x, y, z, h } = b;
    const lift = typeof rise === "number" ? rise : rise(x, z);
    const project = (p: Vec3): [number, number] => {
      const lifted: Vec3 = [p[0], p[1] * lift, p[2]];
      if (!framed) return [dot(lifted, right), -dot(lifted, up)];
      const relative: Vec3 = [
        lifted[0] - (view.tx ?? 0),
        lifted[1] - (view.ty ?? 0),
        lifted[2] - (view.tz ?? 0),
      ];
      const scale = perspective
        ? distance / Math.max(0.001, distance - dot(relative, toViewer))
        : 1;
      return [dot(relative, right) * scale, -dot(relative, up) * scale];
    };
    const [w, d] = [1, 1];
    const quads: [Vec3, Vec3, Vec3, Vec3, Vec3][] = [
      // normal, then the four corners
      [
        [0, 1, 0],
        [x, y + h, z],
        [x + w, y + h, z],
        [x + w, y + h, z + d],
        [x, y + h, z + d],
      ],
      [
        [1, 0, 0],
        [x + w, y, z],
        [x + w, y + h, z],
        [x + w, y + h, z + d],
        [x + w, y, z + d],
      ],
      [
        [0, 0, 1],
        [x, y, z + d],
        [x + w, y, z + d],
        [x + w, y + h, z + d],
        [x, y + h, z + d],
      ],
      [
        [-1, 0, 0],
        [x, y, z],
        [x, y + h, z],
        [x, y + h, z + d],
        [x, y, z + d],
      ],
      [
        [0, 0, -1],
        [x, y, z],
        [x + w, y, z],
        [x + w, y + h, z],
        [x, y + h, z],
      ],
    ];
    for (const [normal, ...corners] of quads) {
      if (dot(normal, toViewer) <= 1e-6) continue;
      if (!h && normal[1] !== 1) continue; // a ground square has only its top
      // A face against another voxel is inside the solid.
      if (filled.has(`${x + normal[0]},${y + normal[1]},${z + normal[2]}`)) continue;
      const kind: FaceKind = b.lime
        ? "accent"
        : normal[1] === 1
          ? "top"
          : normal[2] === 1
            ? "lit"
            : "shade";
      const centre: Vec3 = [
        x + w / 2 + normal[0] * 0.001,
        (y + h / 2 + normal[1] * 0.001) * lift,
        z + d / 2 + normal[2] * 0.001,
      ];
      faces.push({
        kind,
        points: corners.map(project),
        cell: { x, y, z },
        depth: dot(centre, toViewer),
      });
    }
  }
  faces.sort((a, b) => a.depth - b.depth);
  if (framed) {
    const span = view.frame!;
    return {
      frame: [-span / 2, -span / 2, span, span],
      faces: faces.map(({ kind, points, cell }) => ({ kind, points, cell })),
    };
  }
  const all = faces.flatMap((face) => face.points);
  const xs = all.map((p) => p[0]);
  const ys = all.map((p) => p[1]);
  const [minX, maxX, minY, maxY] = [
    Math.min(...xs),
    Math.max(...xs),
    Math.min(...ys),
    Math.max(...ys),
  ];
  const pad = Math.max(maxX - minX, maxY - minY) * 0.03;
  return {
    frame: [minX - pad, minY - pad, maxX - minX + 2 * pad, maxY - minY + 2 * pad],
    faces: faces.map(({ kind, points, cell }) => ({ kind, points, cell })),
  };
}

/** The approved H015-01 projection, computed once. */
export const MARK = projectMark();
/** The logo's width over its height: the Logo is 1em high and this many em wide. */
export const MARK_ASPECT = MARK.frame[2] / MARK.frame[3];

const points = (pts: [number, number][]) =>
  pts.map((p) => p.map((n) => n.toFixed(3)).join(",")).join(" ");

/**
 * SVG markup for the approved projection. Side faces are absent; each visible top and
 * front face is one colour. `tops` overlays the top colour during the overhead reveal.
 */
export function markMarkup(
  _id: string,
  {
    projection = MARK,
    tone,
    tops,
    topsOpacity = 1,
  }: { projection?: MarkProjection; tone?: MarkTone; tops?: string; topsOpacity?: number } = {},
) {
  const [, , width, height] = projection.frame;
  const stroke = (Math.max(width, height) / 220).toFixed(4);
  return projection.faces
    .map(({ kind, points: pts }) => {
      if (kind === "shade") return "";
      const shape = points(pts);
      const fill = tone ? MARK_TONES[tone][kind] : undefined;
      const base = `<polygon ${fill ? `fill="${fill}" stroke="${fill}"` : `class="logo__${kind}"`} points="${shape}" stroke-width="${stroke}" stroke-linejoin="round"/>`;
      return kind === "top" && tops
        ? `${base}<polygon points="${shape}" fill="${tops}" stroke="${tops}" stroke-width="${stroke}" stroke-linejoin="round" opacity="${topsOpacity}"/>`
        : base;
    })
    .join("");
}

export const viewBoxOf = ({ frame: [x, y, width, height] }: MarkProjection) =>
  `${x.toFixed(4)} ${y.toFixed(4)} ${width.toFixed(4)} ${height.toFixed(4)}`;

/** A standalone SVG file of the mark: for downloads and the favicon. */
export function markSvg(tone: MarkTone) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBoxOf(MARK)}" role="img" aria-label="HsuLab">${markMarkup("hsulab", { tone })}</svg>`;
}

export const markDataUri = (tone: MarkTone) =>
  `data:image/svg+xml,${encodeURIComponent(markSvg(tone))}`;

// Outlined from the site's Barlow Condensed 800 wordmark at the same size and tracking
// as logo.css. The downloaded lockup stays intact without an installed web font.
export const WORDMARK_WIDTH = 4.3065;
export const WORDMARK_PATH =
  "M0.3997 0.0282Q0.3997 0.0212 0.4047 0.0162Q0.4096 0.0113 0.4167 0.0113L0.6172 0.0113Q0.6243 0.0113 0.6292 0.0162Q0.6342 0.0212 0.6342 0.0282L0.6342 0.9831Q0.6342 0.9901 0.6292 0.9951Q0.6243 1.0000 0.6172 1.0000L0.4167 1.0000Q0.4096 1.0000 0.4047 0.9951Q0.3997 0.9901 0.3997 0.9831L0.3997 0.6130Q0.3997 0.6059 0.3927 0.6059L0.2910 0.6059Q0.2839 0.6059 0.2839 0.6130L0.2839 0.9831Q0.2839 0.9901 0.2790 0.9951Q0.2740 1.0000 0.2669 1.0000L0.0664 1.0000Q0.0593 1.0000 0.0544 0.9951Q0.0494 0.9901 0.0494 0.9831L0.0494 0.0282Q0.0494 0.0212 0.0544 0.0162Q0.0593 0.0113 0.0664 0.0113L0.2669 0.0113Q0.2740 0.0113 0.2790 0.0162Q0.2839 0.0212 0.2839 0.0282L0.2839 0.3969Q0.2839 0.4040 0.2910 0.4040L0.3927 0.4040Q0.3997 0.4040 0.3997 0.3969L0.3997 0.0282ZM1.0565 1.0113Q0.9703 1.0113 0.9054 0.9781Q0.8404 0.9449 0.8044 0.8849Q0.7684 0.8249 0.7684 0.7486L0.7684 0.7048Q0.7684 0.6977 0.7733 0.6928Q0.7782 0.6879 0.7853 0.6879L0.9831 0.6879Q0.9901 0.6879 0.9951 0.6928Q1.0000 0.6977 1.0000 0.7048L1.0000 0.7373Q1.0000 0.7712 1.0162 0.7910Q1.0325 0.8107 1.0579 0.8107Q1.0833 0.8107 1.0996 0.7917Q1.1158 0.7726 1.1158 0.7429Q1.1158 0.7105 1.0904 0.6843Q1.0650 0.6582 0.9887 0.6031Q0.9181 0.5523 0.8729 0.5120Q0.8277 0.4718 0.7952 0.4117Q0.7627 0.3517 0.7627 0.2726Q0.7627 0.1921 0.7987 0.1299Q0.8347 0.0678 0.9004 0.0339Q0.9661 -0.0000 1.0508 -0.0000Q1.1370 -0.0000 1.2027 0.0346Q1.2684 0.0692 1.3044 0.1321Q1.3404 0.1949 1.3404 0.2768L1.3404 0.3107Q1.3404 0.3178 1.3355 0.3227Q1.3305 0.3277 1.3234 0.3277L1.1271 0.3277Q1.1201 0.3277 1.1151 0.3227Q1.1102 0.3178 1.1102 0.3107L1.1102 0.2712Q1.1102 0.2401 1.0932 0.2203Q1.0763 0.2006 1.0508 0.2006Q1.0254 0.2006 1.0099 0.2203Q0.9944 0.2401 0.9944 0.2726Q0.9944 0.3079 1.0184 0.3362Q1.0424 0.3644 1.1158 0.4181Q1.2048 0.4845 1.2500 0.5254Q1.2952 0.5664 1.3206 0.6165Q1.3460 0.6667 1.3460 0.7345Q1.3460 0.8616 1.2662 0.9364Q1.1864 1.0113 1.0565 1.0113ZM1.7613 1.0113Q1.6737 1.0113 1.6073 0.9739Q1.5410 0.9364 1.5042 0.8686Q1.4675 0.8008 1.4675 0.7119L1.4675 0.0282Q1.4675 0.0212 1.4725 0.0162Q1.4774 0.0113 1.4845 0.0113L1.6850 0.0113Q1.6921 0.0113 1.6970 0.0162Q1.7020 0.0212 1.7020 0.0282L1.7020 0.7345Q1.7020 0.7684 1.7182 0.7895Q1.7345 0.8107 1.7613 0.8107Q1.7881 0.8107 1.8044 0.7895Q1.8206 0.7684 1.8206 0.7345L1.8206 0.0282Q1.8206 0.0212 1.8256 0.0162Q1.8305 0.0113 1.8376 0.0113L2.0381 0.0113Q2.0452 0.0113 2.0501 0.0162Q2.0551 0.0212 2.0551 0.0282L2.0551 0.7119Q2.0551 0.8008 2.0184 0.8686Q1.9816 0.9364 1.9153 0.9739Q1.8489 1.0113 1.7613 1.0113ZM2.2161 1.0000Q2.2090 1.0000 2.2041 0.9951Q2.1992 0.9901 2.1992 0.9831L2.1992 0.0282Q2.1992 0.0212 2.2041 0.0162Q2.2090 0.0113 2.2161 0.0113L2.4167 0.0113Q2.4237 0.0113 2.4287 0.0162Q2.4336 0.0212 2.4336 0.0282L2.4336 0.7924Q2.4336 0.7994 2.4407 0.7994L2.7288 0.7994Q2.7359 0.7994 2.7408 0.8044Q2.7458 0.8093 2.7458 0.8164L2.7458 0.9831Q2.7458 0.9901 2.7408 0.9951Q2.7359 1.0000 2.7288 1.0000L2.2161 1.0000ZM3.2938 1.0000Q3.2768 1.0000 3.2754 0.9845L3.2571 0.8616Q3.2571 0.8545 3.2486 0.8545L3.0960 0.8545Q3.0876 0.8545 3.0876 0.8616L3.0706 0.9845Q3.0692 1.0000 3.0523 1.0000L2.8517 1.0000Q2.8333 1.0000 2.8376 0.9816L3.0424 0.0268Q3.0452 0.0113 3.0607 0.0113L3.2910 0.0113Q3.3065 0.0113 3.3093 0.0268L3.5127 0.9816L3.5141 0.9873Q3.5141 1.0000 3.4986 1.0000L3.2938 1.0000ZM3.1186 0.6667Q3.1186 0.6737 3.1243 0.6737L3.2189 0.6737Q3.2246 0.6737 3.2246 0.6667L3.1737 0.3446Q3.1723 0.3390 3.1695 0.3390Q3.1667 0.3390 3.1653 0.3446L3.1186 0.6667ZM4.2302 0.7246Q4.2302 0.8573 4.1469 0.9287Q4.0636 1.0000 3.9350 1.0000L3.6497 1.0000Q3.6427 1.0000 3.6377 0.9951Q3.6328 0.9901 3.6328 0.9831L3.6328 0.0282Q3.6328 0.0212 3.6377 0.0162Q3.6427 0.0113 3.6497 0.0113L3.8983 0.0113Q4.0452 0.0113 4.1292 0.0798Q4.2133 0.1483 4.2133 0.2853Q4.2133 0.4209 4.1243 0.4845Q4.1172 0.4887 4.1229 0.4929Q4.2302 0.5720 4.2302 0.7246ZM3.8743 0.2119Q3.8672 0.2119 3.8672 0.2189L3.8672 0.3997Q3.8672 0.4068 3.8743 0.4068L3.9011 0.4068Q3.9407 0.4068 3.9619 0.3821Q3.9831 0.3573 3.9831 0.3107Q3.9831 0.2627 3.9619 0.2373Q3.9407 0.2119 3.9011 0.2119L3.8743 0.2119ZM3.9167 0.7980Q3.9534 0.7980 3.9746 0.7698Q3.9958 0.7415 3.9958 0.6893Q3.9958 0.6370 3.9746 0.6059Q3.9534 0.5749 3.9181 0.5749L3.8743 0.5749Q3.8672 0.5749 3.8672 0.5819L3.8672 0.7910Q3.8672 0.7980 3.8743 0.7980L3.9167 0.7980Z";

/** A standalone mark + wordmark SVG; the mark-only SVG remains the favicon. */
export function lockupSvg(tone: MarkTone) {
  const wordX = MARK_ASPECT + 0.3;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${(wordX + WORDMARK_WIDTH).toFixed(4)} 1" role="img" aria-label="HsuLab"><svg x="0" y="0" width="${MARK_ASPECT.toFixed(4)}" height="1" viewBox="${viewBoxOf(MARK)}">${markMarkup("hsulab", { tone })}</svg><path d="${WORDMARK_PATH}" transform="translate(${wordX.toFixed(4)})" fill="${MARK_TONES[tone].ink}"/></svg>`;
}

export const lockupDataUri = (tone: MarkTone) =>
  `data:image/svg+xml,${encodeURIComponent(lockupSvg(tone))}`;
