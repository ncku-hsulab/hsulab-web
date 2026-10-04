import type * as ThreeModule from "three";
import {
  MARK,
  MARK_CELLS,
  MARK_LIME_CELL,
  MARK_TONES,
  MARK_VIEW,
  viewAxes,
  type MarkTone,
} from "./mark";

type Three = typeof ThreeModule;

/** The canvas is square, centred on the mark, 4/3 of the mark's longer side. */
export const CANVAS_MARGIN = 4 / 3;
/** The canvas's side in units of the mark's height (for CSS: the Logo is 1em high). */
export const CANVAS_SPAN = (Math.max(MARK.frame[2], MARK.frame[3]) / MARK.frame[3]) * CANVAS_MARGIN;

const srgb = (hex: string) =>
  [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16) / 255) as [
    number,
    number,
    number,
  ];

/** Camera: where it looks, from which angle, how wide (world units across the canvas). */
export type IntroView = {
  az: number;
  el: number;
  fov: number;
  frame: number;
  tx: number;
  ty: number;
  tz: number;
};

/** The logo's view: exactly the SVG's angle and frame; render() uses orthographic at rest. */
function logoView(): IntroView {
  const { right, up } = viewAxes(MARK_VIEW);
  const [fx, fy, width, height] = MARK.frame;
  const cx = fx + width / 2;
  const cy = fy + height / 2;
  return {
    ...MARK_VIEW,
    fov: 0.5,
    frame: Math.max(width, height) * CANVAS_MARGIN,
    // The point that projects to the frame's centre (screen y runs down, `up` runs up).
    tx: cx * right[0] - cy * up[0],
    ty: cx * right[1] - cy * up[1],
    tz: cx * right[2] - cy * up[2],
  };
}

export const INTRO_VIEWS = {
  /** Low and close, off to the side: the columns rise here. */
  start: { az: 1.15, el: 0.36, fov: 30, frame: 7, tx: 1.5, ty: 0.9, tz: 1.5 },
  /** Straight above: the plan, a capital H. */
  overhead: {
    az: 0,
    el: Math.PI / 2 - 0.0005,
    fov: 6,
    frame: 3.4 * CANVAS_MARGIN,
    tx: 1.5,
    ty: 0,
    tz: 1.5,
  },
  logo: logoView(),
} satisfies Record<string, IntroView>;

/** What the timeline animates. */
export type MarkIntroState = {
  view: IntroView;
  /** How far each column has risen (0…1), in the order of `columns`. */
  rise: { y: number }[];
  /** 0: approved top colour; 1: lighter overhead reveal. */
  tops: { reveal: number };
};

const VERTEX = `
  varying vec3 vNormal;
  void main() {
    vNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
  }`;
// One colour per face direction, as in the SVG: tops and exposed front faces only.
// Written to screen as is, so the colours are the sRGB values themselves.
const FRAGMENT = `
  uniform vec3 uTop;
  uniform vec3 uLit;
  varying vec3 vNormal;
  void main() {
    vec3 n = normalize(vNormal);
    gl_FragColor = vec4(n.y > 0.5 ? uTop : uLit, 1.0);
  }`;

/** Only the SVG's exterior faces: internal front planes create seams through transparent sides. */
export function columnGeometry(THREE: Three, height: number, front: boolean) {
  const vertices = [
    0,
    height,
    0,
    0,
    height,
    1,
    1,
    height,
    1,
    0,
    height,
    0,
    1,
    height,
    1,
    1,
    height,
    0,
  ];
  const normals = Array(6).fill([0, 1, 0]).flat();
  if (front && height) {
    vertices.push(0, 0, 1, 1, 0, 1, 1, height, 1, 0, 0, 1, 1, height, 1, 0, height, 1);
    normals.push(...Array(6).fill([0, 0, 1]).flat());
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  return geometry;
}

/**
 * The mark in 3D on `canvas` (square, centred on the mark, CANVAS_SPAN of its height).
 * Throws if WebGL is unavailable.
 */
export function createMarkIntro(
  THREE: Three,
  canvas: HTMLCanvasElement,
  tone: MarkTone,
  { preserveDrawingBuffer = false } = {},
) {
  const colours = MARK_TONES[tone];
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    preserveDrawingBuffer,
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 200);
  const finalCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 80);
  const vec = (hex: string) => new THREE.Vector3(...srgb(hex));
  const top = { value: vec(colours.top) };
  const material = (uniforms: Record<"uTop" | "uLit", { value: ThreeModule.Vector3 }>) =>
    new THREE.ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT });
  const solid = material({ uTop: top, uLit: { value: vec(colours.lit) } });
  const lime = material({
    uTop: { value: vec(colours.accent) },
    uLit: { value: vec(colours.accent) },
  });
  const geometries: ThreeModule.BufferGeometry[] = [];
  // One visible-face column per cell, rising from y = 0; left to right and back to front.
  // A ground cell is a flat square that grows.
  const columns: { mesh: ThreeModule.Mesh; x: number; z: number; ground: boolean }[] = [];
  for (let x = 0; x < 3; x++) {
    MARK_CELLS.forEach((row, z) => {
      const height = row[x];
      if (height === null || height === undefined) return;
      const isLime = x === MARK_LIME_CELL.x && z === MARK_LIME_CELL.z;
      const front = MARK_CELLS[z + 1]?.[x] == null;
      const geometry = columnGeometry(THREE, height, front);
      geometries.push(geometry);
      const mesh = new THREE.Mesh(geometry, isLime ? lime : solid);
      mesh.position.set(x, height === 0 ? 0.001 : 0, z);
      scene.add(mesh);
      columns.push({ mesh, x, z, ground: height === 0 });
    });
  }

  const state: MarkIntroState = {
    view: { ...INTRO_VIEWS.start },
    rise: columns.map(() => ({ y: 0 })),
    tops: { reveal: 0 },
  };
  let base = srgb(colours.top);
  let revealed = srgb(colours.reveal);
  const target = new THREE.Vector3();

  function render() {
    const { view } = state;
    const distance = view.frame / 2 / Math.tan(THREE.MathUtils.degToRad(view.fov) / 2);
    target.set(view.tx, view.ty, view.tz);
    camera.fov = view.fov;
    camera.position.set(
      view.tx + distance * Math.cos(view.el) * Math.sin(view.az),
      view.ty + distance * Math.sin(view.el),
      view.tz + distance * Math.cos(view.el) * Math.cos(view.az),
    );
    camera.near = Math.max(0.1, distance - 8);
    camera.far = distance + 8;
    camera.lookAt(target);
    camera.updateProjectionMatrix();
    columns.forEach(({ mesh, ground }, index) => {
      const rise = Math.max(state.rise[index]!.y, 0.001);
      if (ground) mesh.scale.set(rise, 1, rise);
      else mesh.scale.y = rise;
    });
    const t = state.tops.reveal;
    top.value.set(
      ...(base.map((from, i) => from + (revealed[i]! - from) * t) as [number, number, number]),
    );
    // The last frame uses the same orthographic projection as the static SVG. A nearly
    // flat perspective lens still shifts individual edges when the canvas becomes the SVG.
    if (view.fov <= INTRO_VIEWS.logo.fov + 1e-6) {
      const half = view.frame / 2;
      finalCamera.left = -half;
      finalCamera.right = half;
      finalCamera.top = half;
      finalCamera.bottom = -half;
      finalCamera.position.set(
        view.tx + 20 * Math.cos(view.el) * Math.sin(view.az),
        view.ty + 20 * Math.sin(view.el),
        view.tz + 20 * Math.cos(view.el) * Math.cos(view.az),
      );
      finalCamera.lookAt(target);
      finalCamera.updateProjectionMatrix();
      renderer.render(scene, finalCamera);
    } else renderer.render(scene, camera);
  }

  function resize() {
    const { width } = canvas.getBoundingClientRect();
    renderer.setSize(width, width, false);
  }
  resize();

  return {
    state,
    /** Each column's cell, in the order of `state.rise`. */
    columns: columns.map(({ x, z }) => ({ x, z })),
    render,
    resize,
    setTone(nextTone: MarkTone) {
      const next = MARK_TONES[nextTone];
      base = srgb(next.top);
      revealed = srgb(next.reveal);
      solid.uniforms.uLit!.value.set(...srgb(next.lit));
      lime.uniforms.uTop!.value.set(...srgb(next.accent));
      lime.uniforms.uLit!.value.set(...srgb(next.accent));
    },
    dispose() {
      geometries.forEach((geometry) => geometry.dispose());
      solid.dispose();
      lime.dispose();
      renderer.dispose();
    },
  };
}
