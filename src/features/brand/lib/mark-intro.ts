import type * as ThreeModule from "three";
import type { SVGLoader as SVGLoaderClass } from "three/addons/loaders/SVGLoader.js";
import {
  FLAT_TONES,
  MARK_LIGHT,
  MARK_LIGHT_ON_DARK,
  MARK_LIME,
  MARK_PATHS,
  MARK_PIECES,
  type MarkTone,
} from "./mark";

type Three = typeof ThreeModule;
type Light = typeof MARK_LIGHT;

const CELL = 92;
const srgb = (hex: string) =>
  [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16) / 255) as [
    number,
    number,
    number,
  ];
const v3 = (a: readonly number[]) => `vec3(${a.map((n) => n.toFixed(4)).join(", ")})`;

/**
 * The mark's solid lit by MARK_LIGHT: tops lit in green gradient light, walls of dark smoked
 * glass with refracted green light, cool reflections and a bright rim. Seen from straight
 * above (settle = 1), the tops are exactly the lit SVG mark's gradients; with flatten = 1
 * they are the flat logo's two tones.
 */
function glassShader(light: Light) {
  return {
    vertexShader: `
      attribute float aTop; // height of the piece this vertex belongs to
      varying vec3 vPos;
      varying vec3 vNormal;
      varying float vTopGap;
      void main() {
        vTopGap = aTop - position.y; // distance below the piece's top edge
        vec4 world = modelMatrix * vec4(position, 1.0);
        vPos = world.xyz;
        vNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: `
      uniform float uCollapse; // heights are squashed at the very end; shading ignores it
      uniform float uStemTop;  // current height of the stem, which casts the shadow
      uniform float uSettle;   // 0 → 1: view direction settles to straight down
      uniform float uSheen;    // azimuth of the studio softbox
      uniform float uFlatten;  // 0 → 1: the tops settle into the flat logo's two tones
      uniform vec3 uFlatUpper;
      uniform vec3 uFlatLower;
      varying vec3 vPos;
      varying vec3 vNormal;
      varying float vTopGap;
      void main() {
        vec3 P = vec3(vPos.x, vPos.y / uCollapse, vPos.z);
        vec3 N = normalize(vNormal);
        vec3 V = normalize(mix(normalize(cameraPosition - vPos), vec3(0.0, 1.0, 0.0), uSettle));
        vec3 L = normalize(${v3(light.key)});
        float diffuse = max(dot(N, L), 0.0);
        float sky = 0.5 + 0.5 * N.y;
        vec3 toLamp = ${v3(light.lamp)} - P;
        float dist2 = dot(toLamp, toLamp);
        float lamp = max(dot(N, toLamp * inversesqrt(dist2)), 0.0) / (1.0 + dist2 / ${(light.lampRange ** 2).toFixed(4)});
        vec3 R = reflect(-V, N);
        vec3 env = mix(${v3(light.envLow)}, ${v3(light.envHigh)}, smoothstep(-0.3, 1.0, R.y))
          + ${v3(light.horizon)} * exp(-R.y * R.y / 0.12);
        // Two softboxes, each a gradient from lime to cool blue-grey, on opposite sides.
        float azimuth = atan(R.x, R.z);
        float band = (azimuth - uSheen) / ${light.sheenWidth.toFixed(4)};
        float back = (mod(azimuth - uSheen - ${light.backOffset.toFixed(4)} + 3.14159, 6.28318) - 3.14159) / ${light.sheenWidth.toFixed(4)};
        vec3 softbox = mix(${v3(light.softboxLow)}, ${v3(light.softboxHigh)}, smoothstep(-0.5, 0.6, R.y));
        env += softbox * (exp(-band * band) + ${light.backStrength.toFixed(4)} * exp(-back * back))
          * (1.0 - smoothstep(0.55, 0.9, R.y));
        float spec = ${light.spec.toFixed(4)} * pow(max(dot(N, normalize(L + V)), 0.0), 48.0);
        vec3 direct = ${v3(light.metal)} * (${light.ambient.toFixed(4)} + ${light.sky.toFixed(4)} * sky
          + ${light.keyStrength.toFixed(4)} * diffuse) + ${v3(light.lampColor)} * lamp;
        // Lower surfaces sit deeper in the light.
        float depth = 1.0 - ${light.depth.toFixed(4)} * (2.0 - clamp(P.y, 0.0, 2.0)) / 2.0;
        direct *= depth;
        vec3 reflected = (env + spec) * depth;
        // Walls: dark smoked glass, green light refracted under the top edge, a bright rim.
        float wall = 1.0 - smoothstep(0.3, 0.7, N.y);
        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.0);
        vec3 T = refract(-V, N, 0.67);
        float lift = clamp(1.0 - vTopGap / 1.2, 0.0, 1.0);
        float flow = dot(T.xz, ${v3(light.glassFlow)}.xz) * 0.5 + 0.5;
        vec3 inner = mix(${v3(light.glassDeep)}, ${v3(light.glassGreen)}, smoothstep(0.0, 1.0, lift * 0.75 + flow * 0.45));
        inner = mix(inner, ${v3(light.glassCool)}, smoothstep(0.55, 1.0, flow) * lift * 0.6);
        vec3 glass = ${v3(light.glassBase)} + inner * (0.06 + 0.7 * lift * lift * lift)
          + ${v3(light.glassReflect)} * (exp(-band * band) + ${light.backStrength.toFixed(4)} * exp(-back * back)) * (0.12 + 0.88 * fresnel)
          + ${v3(light.rim)} * (1.0 - smoothstep(0.0, 0.035, vTopGap));
        direct = mix(direct, glass, wall);
        // The tops' glassy sheen is gone straight overhead.
        reflected = mix(reflected + ${v3(light.glassReflect)} * fresnel * 0.5, vec3(0.0), wall);
        // The stem's shadow on the step's top: follow the ray to the key light up to the
        // stem's top (x −1.5…−0.5, z −1.5…1.5) and see whether it lands on it.
        float rise = uStemTop - P.y;
        if (rise > 0.02) {
          vec2 hit = P.xz + ${v3(light.key)}.xz / ${light.key[1].toFixed(4)} * rise;
          float w = ${light.penumbra.toFixed(4)};
          vec2 inside = smoothstep(0.0, 1.0, (hit - vec2(-1.5, -1.5) + w) / (2.0 * w))
            * smoothstep(0.0, 1.0, (vec2(-0.5, 1.5) + w - hit) / (2.0 * w));
          float shade = 1.0 - ${light.shadow.toFixed(4)} * inside.x * inside.y * (1.0 - wall);
          direct *= shade;
          reflected *= shade;
        }
        vec3 color = direct + reflected;
        color = mix(color, P.y > 1.5 ? uFlatUpper : uFlatLower, uFlatten * (1.0 - wall));
        gl_FragColor = vec4(color, 1.0);
      }`,
  };
}

/** Where the camera is and how far each piece has risen; a GSAP timeline animates these. */
export type MarkIntroState = {
  view: {
    azimuth: number;
    elevation: number;
    fov: number;
    frame: number;
    target: number;
    sheen: number;
  };
  rise: [{ y: number }, { y: number }, { y: number }];
  /** Squashes the heights at the very end, once seen from straight above. */
  collapse: { value: number };
  settle: { value: number };
  /** The tops' light settling into the flat logo's tones. */
  flatten: { value: number };
  tile: { scale: number };
};

/** The last camera pose: straight above, lens narrowed until the perspective is gone. */
export const OVERHEAD = {
  azimuth: 0,
  elevation: Math.PI / 2 - 0.0004,
  fov: 4,
  frame: 4,
  target: 1.5,
};

/**
 * The 3D build-up of the mark on `canvas`, which must be square and frame the mark like
 * `<BrandMark padded>` (the mark fills its middle 75%). Throws if WebGL is unavailable.
 */
export function createMarkIntro(
  THREE: Three,
  SVGLoader: typeof SVGLoaderClass,
  canvas: HTMLCanvasElement,
  tone: MarkTone,
) {
  const light = tone === "dark" ? MARK_LIGHT_ON_DARK : MARK_LIGHT;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 200);
  const flat = FLAT_TONES[tone];
  const uniforms = {
    uCollapse: { value: 1 },
    uStemTop: { value: 0 },
    uSettle: { value: 0 },
    uSheen: { value: light.sheenFrom },
    uFlatten: { value: 0 },
    // Shader output is written to screen as is, so these are the sRGB values themselves.
    uFlatUpper: { value: new THREE.Vector3(...srgb(flat.ink)) },
    uFlatLower: { value: new THREE.Vector3(...srgb(flat.step)) },
  };
  const glass = new THREE.ShaderMaterial({ uniforms, ...glassShader(light) });

  // Outline (SVG units, y down) → solid of the given height; x/z centred on the grid.
  const loader = new SVGLoader();
  function solid(d: string, height: number) {
    const shapes = SVGLoader.createShapes(
      loader.parse(`<svg xmlns="http://www.w3.org/2000/svg"><path d="${d}"/></svg>`).paths[0]!,
    );
    const geometry = new THREE.ExtrudeGeometry(shapes, {
      depth: height * CELL,
      bevelEnabled: false,
      curveSegments: 36,
    });
    geometry.translate(0, 0, -height * CELL);
    geometry.rotateX(Math.PI / 2); // extrusion now points up
    geometry.scale(1 / CELL, 1 / CELL, 1 / CELL);
    geometry.translate(-1.5, 0, -1.5);
    const count = geometry.getAttribute("position").count;
    geometry.setAttribute(
      "aTop",
      new THREE.Float32BufferAttribute(new Float32Array(count).fill(height), 1),
    );
    return geometry;
  }
  const meshes = MARK_PIECES.map(({ d, height }) => {
    const mesh = new THREE.Mesh(solid(d, height), glass);
    scene.add(mesh);
    return mesh;
  });
  // The lime accent: a thin tile that scales from its own centre.
  const accentGeometry = solid(MARK_PATHS.accent, 0.04);
  accentGeometry.computeBoundingBox();
  const accentCenter = accentGeometry.boundingBox!.getCenter(new THREE.Vector3()).setY(0);
  accentGeometry.translate(-accentCenter.x, 0, -accentCenter.z);
  const accentMaterial = new THREE.MeshBasicMaterial({ color: MARK_LIME });
  const tile = new THREE.Mesh(accentGeometry, accentMaterial);
  tile.position.copy(accentCenter);
  scene.add(tile);

  const state: MarkIntroState = {
    view: {
      azimuth: 1.1,
      elevation: 0.34,
      fov: 30,
      frame: 5.4,
      target: 0.75,
      sheen: light.sheenFrom,
    },
    rise: [{ y: 0 }, { y: 0 }, { y: 0 }],
    collapse: { value: 1 },
    settle: { value: 0 },
    flatten: { value: 0 },
    tile: { scale: 0 },
  };
  const target = new THREE.Vector3();

  function render() {
    const { view } = state;
    const d = view.frame / 2 / Math.tan(THREE.MathUtils.degToRad(view.fov) / 2);
    target.set(0, view.target, 0);
    camera.fov = view.fov;
    camera.position.set(
      d * Math.cos(view.elevation) * Math.sin(view.azimuth),
      view.target + d * Math.sin(view.elevation),
      d * Math.cos(view.elevation) * Math.cos(view.azimuth),
    );
    camera.near = Math.max(0.1, d - 6);
    camera.far = d + 10;
    camera.lookAt(target);
    camera.updateProjectionMatrix();
    meshes.forEach((mesh, index) =>
      mesh.scale.set(1, Math.max(state.rise[index]!.y, 0.001) * state.collapse.value, 1),
    );
    tile.scale.setScalar(Math.max(state.tile.scale, 0.001));
    uniforms.uCollapse.value = state.collapse.value;
    uniforms.uStemTop.value = MARK_PIECES[0].height * state.rise[0].y;
    uniforms.uSettle.value = state.settle.value;
    uniforms.uFlatten.value = state.flatten.value;
    uniforms.uSheen.value = view.sheen;
    renderer.render(scene, camera);
  }

  function resize() {
    const { width } = canvas.getBoundingClientRect();
    renderer.setSize(width, width, false);
  }
  resize();

  return {
    state,
    light,
    render,
    resize,
    dispose() {
      meshes.forEach((mesh) => mesh.geometry.dispose());
      accentGeometry.dispose();
      accentMaterial.dispose();
      glass.dispose();
      renderer.dispose();
    },
  };
}
