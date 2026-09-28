import type * as ThreeModule from "three";

type Three = typeof ThreeModule;
type Vec3 = [number, number, number];
type TextSprite = {
  sprite: ThreeModule.Sprite;
  material: ThreeModule.SpriteMaterial;
  draw(text: string, force?: boolean): void;
  redraw(): void;
};

/**
 * Research-figure style hero: thin vector lines and small typographic labels, one motif
 * per theme. Everything is decorative; no figure encodes real results.
 *  0 電腦視覺 — a tracked volleyball rally over the court, with detection boxes
 *  1 自然語言 — the homepage line in English, generated token by token, with attention arcs
 *  2 跨域研究 — stacked scan slices, a sweeping scan plane and a segmented cross-section
 */
export function createResearchScene(THREE: Three) {
  const root = new THREE.Group();
  const disposables: { dispose(): void }[] = [];
  const pale = new THREE.Color("#dcebd4");
  const lime = new THREE.Color("#d1fa55");
  const texts: TextSprite[] = [];

  const hash = (n: number) => {
    const value = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return value - Math.floor(value);
  };
  const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
  const smooth = (edge0: number, edge1: number, value: number) => {
    const x = clamp01((value - edge0) / (edge1 - edge0));
    return x * x * (3 - 2 * x);
  };
  const track = <T extends { dispose(): void }>(item: T) => {
    disposables.push(item);
    return item;
  };

  /** Shared shader for lines and points. Modes: 0 static, 1 trace, 2 pulse, 3 scan. */
  function material(options: {
    mode: number;
    opacity: number;
    points?: boolean;
    /** Points render as hollow detection boxes. */
    box?: boolean;
    speed?: number;
    size?: number;
  }) {
    return track(
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uReveal: { value: 0 },
          uTime: { value: 0 },
          uScanY: { value: 0 },
          uOpacity: { value: options.opacity },
          uSpeed: { value: options.speed ?? 0.18 },
          uSize: { value: options.size ?? 3 },
          uPale: { value: pale },
          uLime: { value: lime },
        },
        vertexShader: `
          attribute float aDist;
          attribute float aPhase;
          attribute float aWeight;
          uniform float uSize;
          varying float vDist;
          varying float vPhase;
          varying float vWeight;
          varying float vFade;
          varying float vY;
          void main() {
            vDist = aDist;
            vPhase = aPhase;
            vWeight = aWeight;
            vY = position.y;
            vec4 view = modelViewMatrix * vec4(position, 1.0);
            vFade = clamp(1.25 - (-view.z - 6.0) / 7.0, 0.15, 1.0);
            gl_Position = projectionMatrix * view;
            ${options.points ? "gl_PointSize = uSize * (9.0 / -view.z) * (0.6 + aWeight);" : ""}
          }
        `,
        fragmentShader: `
          precision highp float;
          varying float vDist;
          varying float vPhase;
          varying float vWeight;
          varying float vFade;
          varying float vY;
          uniform float uReveal;
          uniform float uTime;
          uniform float uScanY;
          uniform float uOpacity;
          uniform float uSpeed;
          uniform vec3 uPale;
          uniform vec3 uLime;
          void main() {
            ${
              options.box
                ? "vec2 c = abs(gl_PointCoord - 0.5); float edge = max(c.x, c.y); if (edge > 0.5 || edge < 0.41) discard;"
                : options.points
                  ? "if (length(gl_PointCoord - 0.5) > 0.5) discard;"
                  : ""
            }
            // Draw-in / draw-out along each stroke.
            float drawn = 1.0 - smoothstep(uReveal - 0.02, uReveal, vDist);
            if (drawn <= 0.0) discard;
            float alpha = uOpacity * vWeight;
            vec3 color = uPale;
            ${
              options.mode === 1
                ? `// A single tracked object runs the path, then pauses before the next rally.
                   float head = fract(uTime * uSpeed + vPhase) * 1.3 - 0.05;
                   float behind = head - vDist;
                   float trail = step(0.0, behind) * (1.0 - smoothstep(0.0, 0.22, behind));
                   alpha *= 0.1 + trail * 0.95;
                   color = mix(uPale, uLime, trail);`
                : ""
            }
            ${
              options.mode === 2
                ? `float p = fract(uTime * uSpeed + vPhase);
                   float pulse = exp(-abs(vDist - p) * 14.0);
                   alpha *= 0.4 + pulse * 1.2;
                   color = mix(uPale, uLime, pulse);`
                : ""
            }
            ${
              options.mode === 3
                ? `float near = exp(-abs(vY - uScanY) * 10.0);
                   alpha *= 0.3 + near * 1.5;
                   color = mix(uPale, uLime, near);`
                : ""
            }
            gl_FragColor = vec4(color, alpha * drawn * vFade);
          }
        `,
      }),
    );
  }

  /** Polylines -> one LineSegments geometry with per-stroke normalised distance. */
  function strokes(lines: { points: Vec3[]; phase?: number; weight?: number }[]) {
    const position: number[] = [];
    const dist: number[] = [];
    const phase: number[] = [];
    const weight: number[] = [];
    for (const line of lines) {
      const lengths = [0];
      for (let i = 1; i < line.points.length; i++) {
        const [ax, ay, az] = line.points[i - 1]!;
        const [bx, by, bz] = line.points[i]!;
        lengths.push(lengths[i - 1]! + Math.hypot(bx - ax, by - ay, bz - az));
      }
      const total = lengths.at(-1) || 1;
      for (let i = 1; i < line.points.length; i++) {
        for (const j of [i - 1, i]) {
          position.push(...line.points[j]!);
          dist.push(lengths[j]! / total);
          phase.push(line.phase ?? 0);
          weight.push(line.weight ?? 1);
        }
      }
    }
    return attributes(position, dist, phase, weight);
  }

  function dots(items: { at: Vec3; dist: number; phase?: number; weight?: number }[]) {
    return attributes(
      items.flatMap((item) => item.at),
      items.map((item) => item.dist),
      items.map((item) => item.phase ?? 0),
      items.map((item) => item.weight ?? 1),
    );
  }

  function attributes(position: number[], dist: number[], phase: number[], weight: number[]) {
    const geometry = track(new THREE.BufferGeometry());
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute("aDist", new THREE.Float32BufferAttribute(dist, 1));
    geometry.setAttribute("aPhase", new THREE.Float32BufferAttribute(phase, 1));
    geometry.setAttribute("aWeight", new THREE.Float32BufferAttribute(weight, 1));
    return geometry;
  }

  const toVec = (p: ThreeModule.Vector3): Vec3 => [p.x, p.y, p.z];

  /** Canvas-backed label that always faces the camera; redraws only when its text changes. */
  function textSprite(options: {
    font: string;
    height: number;
    align?: "left" | "center";
  }): TextSprite {
    const align = options.align ?? "center";
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 128;
    const context = canvas.getContext("2d")!;
    const texture = track(new THREE.CanvasTexture(canvas));
    texture.colorSpace = THREE.SRGBColorSpace;
    const spriteMaterial = track(
      new THREE.SpriteMaterial({
        map: texture,
        transparent: true,
        depthWrite: false,
        depthTest: false,
        opacity: 0,
      }),
    );
    const sprite = new THREE.Sprite(spriteMaterial);
    sprite.renderOrder = 10;
    sprite.scale.set(options.height * 4, options.height, 1);
    sprite.center.set(align === "left" ? 0 : 0.5, 0.5);
    let current = "";
    const draw = (text: string, force = false) => {
      if (text === current && !force) return;
      current = text;
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.font = options.font;
      context.fillStyle = "#ffffff";
      context.textBaseline = "middle";
      context.textAlign = align;
      context.fillText(text, align === "left" ? 6 : canvas.width / 2, canvas.height / 2 + 4);
      texture.needsUpdate = true;
    };
    const label = { sprite, material: spriteMaterial, draw, redraw: () => draw(current, true) };
    texts.push(label);
    return label;
  }
  const monoFont = '500 40px "IBM Plex Mono", monospace';

  // ── 0 電腦視覺: a tracked rally over a volleyball court ───────────────────────────
  function court() {
    const group = new THREE.Group();
    const L = 3.2; // half length (court is 18 m × 9 m)
    const W = 1.6; // half width
    const y = -1.1;
    const lines: { points: Vec3[]; weight?: number }[] = [
      {
        points: [
          [-L, y, -W],
          [L, y, -W],
          [L, y, W],
          [-L, y, W],
          [-L, y, -W],
        ],
        weight: 0.9,
      },
      {
        points: [
          [0, y, -W - 0.25],
          [0, y, W + 0.25],
        ],
        weight: 0.9,
      },
      {
        points: [
          [-L / 3, y, -W],
          [-L / 3, y, W],
        ],
        weight: 0.5,
      },
      {
        points: [
          [L / 3, y, -W],
          [L / 3, y, W],
        ],
        weight: 0.5,
      },
    ];
    // Net: posts, top and bottom tapes, and a sparse mesh.
    const netTop = y + 1.35;
    const netBottom = y + 0.75;
    lines.push(
      {
        points: [
          [0, y, -W - 0.25],
          [0, netTop, -W - 0.25],
        ],
        weight: 0.8,
      },
      {
        points: [
          [0, y, W + 0.25],
          [0, netTop, W + 0.25],
        ],
        weight: 0.8,
      },
      {
        points: [
          [0, netTop, -W - 0.25],
          [0, netTop, W + 0.25],
        ],
        weight: 0.9,
      },
      {
        points: [
          [0, netBottom, -W - 0.25],
          [0, netBottom, W + 0.25],
        ],
        weight: 0.45,
      },
    );
    for (let i = 1; i < 12; i++) {
      const z = -W - 0.25 + ((2 * W + 0.5) * i) / 12;
      lines.push({
        points: [
          [0, netBottom, z],
          [0, netTop, z],
        ],
        weight: 0.18,
      });
    }
    // Faint ground grid for a measured, instrument-like floor.
    for (let i = -6; i <= 6; i++) {
      lines.push({
        points: [
          [-L - 1.2, y, i * 0.42],
          [L + 1.2, y, i * 0.42],
        ],
        weight: 0.07,
      });
    }
    for (let i = -10; i <= 10; i++) {
      lines.push({
        points: [
          [i * 0.42, y, -W - 1],
          [i * 0.42, y, W + 1],
        ],
        weight: 0.07,
      });
    }
    const courtMaterial = material({ mode: 0, opacity: 0.38 });
    group.add(new THREE.LineSegments(strokes(lines), courtMaterial));

    // One rally as a continuous path: serve, pass, set, spike.
    const v = (x: number, h: number, z: number) => new THREE.Vector3(x, y + h, z);
    const rally = new THREE.CurvePath<ThreeModule.Vector3>();
    rally.add(
      new THREE.QuadraticBezierCurve3(v(-L - 0.3, 1.0, -0.6), v(0, 3.1, 0), v(L * 0.7, 0.3, 0.5)),
    );
    rally.add(
      new THREE.QuadraticBezierCurve3(
        v(L * 0.7, 0.3, 0.5),
        v(L * 0.45, 2.5, 0.2),
        v(L * 0.2, 1.4, -0.2),
      ),
    );
    rally.add(
      new THREE.QuadraticBezierCurve3(
        v(L * 0.2, 1.4, -0.2),
        v(L * 0.16, 2.6, 0.4),
        v(L * 0.1, 1.75, 1.0),
      ),
    );
    rally.add(
      new THREE.QuadraticBezierCurve3(
        v(L * 0.1, 1.75, 1.0),
        v(-L * 0.2, 1.7, 0.5),
        v(-L * 0.6, 0, -0.3),
      ),
    );
    const speed = 0.16;
    const traceMaterial = material({ mode: 1, opacity: 0.95, speed });
    group.add(
      new THREE.LineSegments(
        strokes([{ points: rally.getSpacedPoints(260).map(toVec) }]),
        traceMaterial,
      ),
    );
    // Per-frame detections along the path, visible only inside the trail.
    const boxes = Array.from({ length: 46 }, (_, i) => {
      const at = i / 45;
      return { at: toVec(rally.getPointAt(at)), dist: at, weight: 0.55 };
    });
    const boxMaterial = material({
      mode: 1,
      opacity: 0.85,
      points: true,
      box: true,
      speed,
      size: 8,
    });
    group.add(new THREE.Points(dots(boxes), boxMaterial));

    // The current detection: a larger box, a drop line to its ground position and a label.
    const headGeometry = attributes([0, 0, 0], [0], [0], [1]);
    const headMaterial = material({ mode: 0, opacity: 1, points: true, box: true, size: 15 });
    headMaterial.uniforms.uPale!.value = lime;
    const head = new THREE.Points(headGeometry, headMaterial);
    const dropGeometry = attributes([0, 0, 0, 0, 0, 0], [0, 1], [0, 0], [1, 1]);
    const dropMaterial = material({ mode: 0, opacity: 0.35 });
    const drop = new THREE.LineSegments(dropGeometry, dropMaterial);
    const footGeometry = attributes([0, 0, 0], [0], [0], [1]);
    const footMaterial = material({ mode: 0, opacity: 0.6, points: true, size: 3 });
    const foot = new THREE.Points(footGeometry, footMaterial);
    const label = textSprite({ font: monoFont, height: 0.2, align: "left" });
    label.draw("BALL · TRACK 01");
    group.add(head, drop, foot, label.sprite);
    const statics = [
      courtMaterial,
      traceMaterial,
      boxMaterial,
      headMaterial,
      dropMaterial,
      footMaterial,
    ];

    group.rotation.set(0.5, -0.42, 0.02);
    group.scale.setScalar(0.66);
    group.position.y = 0.15;
    return {
      group,
      statics,
      update(time: number, reveal: number) {
        const h = (((time * speed) % 1) + 1) % 1;
        const at = h * 1.3 - 0.05;
        const visible = at >= 0 && at <= 1;
        head.visible = drop.visible = foot.visible = label.sprite.visible = visible;
        if (!visible) return;
        const p = rally.getPointAt(at);
        headGeometry.attributes.position!.setXYZ(0, p.x, p.y, p.z);
        headGeometry.attributes.position!.needsUpdate = true;
        dropGeometry.attributes.position!.setXYZ(0, p.x, p.y, p.z);
        dropGeometry.attributes.position!.setXYZ(1, p.x, y, p.z);
        dropGeometry.attributes.position!.needsUpdate = true;
        footGeometry.attributes.position!.setXYZ(0, p.x, y, p.z);
        footGeometry.attributes.position!.needsUpdate = true;
        label.sprite.position.set(p.x + 0.22, p.y + 0.3, p.z);
        const edge = smooth(0, 0.04, at) * (1 - smooth(0.96, 1, at));
        label.material.opacity = 0.85 * reveal * edge;
      },
    };
  }

  /**
   * Text lying in its figure's plane (not facing the camera), anchored exactly at its left,
   * centre or right edge so labels line up with the geometry they describe.
   */
  function textPlane(options: {
    text: string;
    font: string;
    height: number;
    align: "left" | "center" | "right";
    /** Canvas width in pixels; the canvas is 96px tall. */
    width?: number;
  }) {
    const canvas = document.createElement("canvas");
    canvas.width = options.width ?? 512;
    canvas.height = 96;
    const context = canvas.getContext("2d")!;
    const texture = track(new THREE.CanvasTexture(canvas));
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    const planeMaterial = track(
      new THREE.MeshBasicMaterial({
        map: texture,
        transparent: true,
        depthWrite: false,
        opacity: 0,
        side: THREE.DoubleSide,
      }),
    );
    const geometry = track(new THREE.PlaneGeometry(1, 1));
    geometry.translate(options.align === "left" ? 0.5 : options.align === "right" ? -0.5 : 0, 0, 0);
    const mesh = new THREE.Mesh(geometry, planeMaterial);
    mesh.scale.set((options.height * canvas.width) / canvas.height, options.height, 1);
    mesh.renderOrder = 10;
    const x =
      options.align === "left"
        ? 2
        : options.align === "right"
          ? canvas.width - 2
          : canvas.width / 2;
    const draw = () => {
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.font = options.font;
      context.fillStyle = "#ffffff";
      context.textBaseline = "middle";
      context.textAlign = options.align;
      context.fillText(options.text, x, canvas.height / 2 + 3);
      texture.needsUpdate = true;
    };
    draw();
    texts.push({
      sprite: mesh as unknown as ThreeModule.Sprite,
      material: planeMaterial as unknown as ThreeModule.SpriteMaterial,
      draw: () => draw(),
      redraw: draw,
    });
    return { mesh, material: planeMaterial };
  }

  // ── 1 自然語言: causal self-attention over a short sentence, row by row ──────────
  function language() {
    const group = new THREE.Group();
    const tokens = ["<s>", "vision", "and", "language", "across", "domains"];
    const n = tokens.length;
    const cell = 0.42;
    const half = (n * cell) / 2;
    const rowY = (i: number) => half - (i + 0.5) * cell;
    const colX = (j: number) => -half + (j + 0.5) * cell;

    // Illustrative weights with the usual shape of a causal head: a strong diagonal, some
    // attention to the previous token and a sink on the first token. Not a trained model.
    const weights = tokens.map((_, i) => {
      const logits = tokens.map((__, j) =>
        j > i
          ? -Infinity
          : (j === i ? 1.3 : 0) +
            (j === i - 1 ? 0.9 : 0) +
            (j === 0 ? 0.7 : 0) +
            hash(i * 11 + j * 3) * 1.1,
      );
      const max = Math.max(...logits.filter(Number.isFinite));
      const exp = logits.map((value) => (Number.isFinite(value) ? Math.exp(value - max) : 0));
      const sum = exp.reduce((total, value) => total + value, 0);
      return exp.map((value) => value / sum);
    });
    const focus = weights.map((row, i) =>
      row.reduce((best, value, j) => (j !== i && value > row[best]! ? j : best), i === 0 ? 0 : 0),
    );

    // Frame, cell grid and the causal-mask staircase.
    const lines: { points: Vec3[]; weight: number }[] = [
      {
        points: [
          [-half, half, 0],
          [half, half, 0],
          [half, -half, 0],
          [-half, -half, 0],
          [-half, half, 0],
        ],
        weight: 0.8,
      },
    ];
    for (let k = 1; k < n; k++) {
      const offset = -half + k * cell;
      lines.push({
        points: [
          [offset, half, 0],
          [offset, -half, 0],
        ],
        weight: 0.16,
      });
      lines.push({
        points: [
          [-half, offset, 0],
          [half, offset, 0],
        ],
        weight: 0.16,
      });
    }
    const stair: Vec3[] = [[-half, half, 0]];
    for (let i = 0; i < n; i++) {
      stair.push([-half + (i + 1) * cell, half - i * cell, 0]);
      stair.push([-half + (i + 1) * cell, half - (i + 1) * cell, 0]);
    }
    lines.push({ points: stair, weight: 0.7 });
    // Axis ticks under the columns and beside the rows.
    for (let k = 0; k < n; k++) {
      lines.push({
        points: [
          [colX(k), -half, 0],
          [colX(k), -half - 0.06, 0],
        ],
        weight: 0.6,
      });
      lines.push({
        points: [
          [-half, rowY(k), 0],
          [-half - 0.06, rowY(k), 0],
        ],
        weight: 0.6,
      });
    }
    const gridMaterial = material({ mode: 0, opacity: 0.42 });
    group.add(new THREE.LineSegments(strokes(lines), gridMaterial));

    // Masked cells (future tokens) are marked by a faint centre dot.
    const masked = [];
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++) masked.push({ at: [colX(j), rowY(i), 0] as Vec3, dist: 0 });
    const maskMaterial = material({ mode: 0, opacity: 0.35, points: true, size: 1.6 });
    group.add(new THREE.Points(dots(masked), maskMaterial));

    // Attention cells: brightness and lift follow the weight.
    const cellGeometry = track(new THREE.PlaneGeometry(cell * 0.84, cell * 0.84));
    const cells = weights.map((row, i) =>
      row.map((w, j) => {
        if (j > i) return null;
        const cellMaterial = track(
          new THREE.MeshBasicMaterial({
            color: pale,
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            side: THREE.DoubleSide,
            opacity: 0,
          }),
        );
        const mesh = new THREE.Mesh(cellGeometry, cellMaterial);
        mesh.position.set(colX(j), rowY(i), 0);
        group.add(mesh);
        return { mesh, material: cellMaterial, w };
      }),
    );

    // Axis labels: queries on the left (right-aligned), keys under the matrix (centred).
    const labelFont = '500 44px "IBM Plex Mono", monospace';
    const rowLabels = tokens.map((token, i) => {
      const label = textPlane({ text: token, font: labelFont, height: 0.17, align: "right" });
      label.mesh.position.set(-half - 0.14, rowY(i), 0);
      group.add(label.mesh);
      return label;
    });
    const colLabels = tokens.map((token, j) => {
      const label = textPlane({ text: token, font: labelFont, height: 0.17, align: "right" });
      // Rotated keys, reading upwards from the tick like a paper's heatmap axis.
      label.mesh.rotation.z = Math.PI / 4;
      label.mesh.position.set(colX(j) + 0.03, -half - 0.12, 0);
      group.add(label.mesh);
      return label;
    });
    const axisFont = '500 36px "IBM Plex Mono", monospace';
    const queryAxis = textPlane({ text: "QUERY", font: axisFont, height: 0.13, align: "center" });
    queryAxis.mesh.rotation.z = Math.PI / 2;
    queryAxis.mesh.position.set(-half - 0.92, 0, 0);
    const keyAxis = textPlane({ text: "KEY", font: axisFont, height: 0.13, align: "center" });
    keyAxis.mesh.position.set(0, -half - 0.78, 0);
    const title = textPlane({
      text: "softmax(QKᵀ/√d + M)   layer 4 · head 2",
      font: '500 40px "IBM Plex Mono", monospace',
      height: 0.15,
      align: "left",
      width: 1024,
    });
    title.mesh.position.set(-half, half + 0.26, 0);
    group.add(queryAxis.mesh, keyAxis.mesh, title.mesh);

    // The current query row is bracketed in lime.
    const bracketMaterial = track(
      new THREE.MeshBasicMaterial({
        color: lime,
        transparent: true,
        depthWrite: false,
        opacity: 0,
      }),
    );
    const bracket = new THREE.Mesh(track(new THREE.PlaneGeometry(1, 1)), bracketMaterial);
    bracket.scale.set(0.035, cell * 0.84, 1);
    group.add(bracket);

    const step = 0.9;
    const hold = 2.6;
    const loop = n * step + hold;
    let start: number | null = null;
    const color = new THREE.Color();

    group.rotation.set(0.14, -0.4, 0.02);
    group.scale.setScalar(0.92);
    group.position.set(0.15, -0.05, 0);
    return {
      group,
      statics: [gridMaterial, maskMaterial],
      reset() {
        start = null;
      },
      update(time: number, reveal: number) {
        if (start === null) {
          if (reveal < 0.35) {
            for (const row of cells) for (const item of row) if (item) item.material.opacity = 0;
            return;
          }
          start = time;
        }
        const local = (time - start) % loop;
        const presence = reveal * (1 - smooth(loop - 0.6, loop, local));
        const current = Math.min(n - 1, Math.floor(local / step));
        const generating = local < n * step;
        cells.forEach((row, i) =>
          row.forEach((item) => {
            if (!item) return;
            const age = local - i * step;
            const rise = age < 0 ? 0 : smooth(0, 0.45, age);
            const live = generating && i === current;
            color.copy(pale).lerp(lime, live ? 0.85 : 0);
            item.material.color.copy(color);
            item.material.opacity = presence * rise * (0.05 + 0.7 * item.w);
            item.mesh.position.z = rise * item.w * 0.55;
          }),
        );
        rowLabels.forEach((label, i) => {
          const live = generating && i === current;
          label.material.color.copy(live ? lime : pale);
          label.material.opacity = presence * (live ? 1 : i <= current ? 0.8 : 0.4);
        });
        colLabels.forEach((label, j) => {
          const target = generating && j === focus[current];
          label.material.color.copy(target ? lime : pale);
          label.material.opacity = presence * (target ? 1 : 0.6);
        });
        for (const label of [queryAxis, keyAxis, title]) label.material.opacity = 0.7 * presence;
        bracket.position.set(-half - 0.05, rowY(current), 0.01);
        bracketMaterial.opacity = generating ? 0.95 * presence : 0;
      },
    };
  }

  // ── 2 跨域研究: scan slices through a volume, with a segmented cross-section ─────
  function scan() {
    const group = new THREE.Group();
    const levels = 16;
    const bottom = -1.35;
    const heightSpan = 2.7;
    const profileAt = (t: number) => Math.sin(Math.PI * (0.08 + t * 0.84)) ** 0.8;
    const radiusAt = (angle: number, t: number) =>
      1.55 *
      profileAt(t) *
      (1 +
        0.16 * Math.sin(3 * angle + t * 2.4) +
        0.09 * Math.cos(5 * angle - t * 3.1) +
        0.05 * Math.sin(9 * angle + t * 15));
    const pointOn = (angle: number, t: number, scale = 1): Vec3 => {
      const r = radiusAt(angle, t) * scale;
      return [Math.cos(angle) * r * 1.15, bottom + t * heightSpan, Math.sin(angle) * r * 0.8];
    };

    const slices: { points: Vec3[]; weight: number }[] = [];
    for (let s = 0; s < levels; s++) {
      const t = s / (levels - 1);
      slices.push({
        points: Array.from({ length: 97 }, (_, k) => pointOn((k / 96) * Math.PI * 2, t)),
        weight: 0.45 + 0.45 * profileAt(t),
      });
      // An inner structure in the middle slices.
      if (t > 0.3 && t < 0.72) {
        const size = Math.sin(Math.PI * ((t - 0.3) / 0.42));
        const y = bottom + t * heightSpan;
        slices.push({
          points: Array.from({ length: 49 }, (_, k) => {
            const angle = (k / 48) * Math.PI * 2;
            const r = 0.34 * (1 + 0.2 * Math.sin(2 * angle + s)) * size;
            return [0.35 + Math.cos(angle) * r, y, -0.1 + Math.sin(angle) * r * 0.8] as Vec3;
          }),
          weight: 0.8,
        });
      }
    }
    const sliceMaterial = material({ mode: 3, opacity: 0.42 });
    group.add(new THREE.LineSegments(strokes(slices), sliceMaterial));

    // Sparse surface sampling between slices gives the volume a tactile, measured texture.
    const samples = Array.from({ length: 1800 }, (_, i) => ({
      at: pointOn(
        hash(i * 3 + 1) * Math.PI * 2,
        0.02 + hash(i * 3 + 2) * 0.96,
        0.98 + hash(i) * 0.04,
      ),
      dist: hash(i * 7),
      weight: 0.2 + hash(i * 5) * 0.5,
    }));
    const sampleMaterial = material({ mode: 3, opacity: 0.35, points: true, size: 1.2 });
    group.add(new THREE.Points(dots(samples), sampleMaterial));

    // The scan plane: a fine translucent grid with corner brackets and a ruler.
    const plane = new THREE.Group();
    const halfX = 2;
    const halfZ = 1.3;
    const gridMaterial = track(
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: { uOpacity: { value: 0 }, uColor: { value: lime } },
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          precision highp float;
          varying vec2 vUv;
          uniform float uOpacity;
          uniform vec3 uColor;
          void main() {
            vec2 cell = abs(fract(vUv * vec2(40.0, 26.0)) - 0.5);
            float grid = 1.0 - smoothstep(0.0, 0.06, min(cell.x, cell.y) - 0.44);
            vec2 edge = min(vUv, 1.0 - vUv);
            float vignette = smoothstep(0.0, 0.18, min(edge.x, edge.y));
            float alpha = (0.035 + grid * 0.07) * vignette;
            gl_FragColor = vec4(uColor, alpha * uOpacity);
          }
        `,
      }),
    );
    const gridMesh = new THREE.Mesh(
      track(new THREE.PlaneGeometry(halfX * 2, halfZ * 2)),
      gridMaterial,
    );
    gridMesh.rotation.x = -Math.PI / 2;
    plane.add(gridMesh);
    const bracket = 0.32;
    const frameLines: { points: Vec3[]; weight: number }[] = [];
    for (const [sx, sz] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ] as const) {
      const cx = sx * halfX;
      const cz = sz * halfZ;
      frameLines.push({
        points: [
          [cx - sx * bracket, 0, cz],
          [cx, 0, cz],
          [cx, 0, cz - sz * bracket],
        ],
        weight: 1,
      });
    }
    for (let i = 0; i <= 20; i++) {
      const x = -halfX + (i / 20) * halfX * 2;
      const long = i % 5 === 0 ? 0.12 : 0.06;
      frameLines.push({
        points: [
          [x, 0, halfZ + 0.08],
          [x, 0, halfZ + 0.08 + long],
        ],
        weight: i % 5 === 0 ? 0.9 : 0.5,
      });
    }
    const frameMaterial = material({ mode: 0, opacity: 0.55 });
    plane.add(new THREE.LineSegments(strokes(frameLines), frameMaterial));
    group.add(plane);

    // Segmented cross-section at the plane: a soft fill, a bright outline and a leader line.
    const ring = 96;
    const fillGeometry = track(new THREE.BufferGeometry());
    fillGeometry.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(new Float32Array((ring + 2) * 3), 3),
    );
    fillGeometry.setIndex(Array.from({ length: ring }, (_, k) => [0, k + 1, k + 2]).flat());
    const fillMaterial = track(
      new THREE.MeshBasicMaterial({
        color: lime,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        opacity: 0,
      }),
    );
    const fill = new THREE.Mesh(fillGeometry, fillMaterial);
    const outlineGeometry = track(new THREE.BufferGeometry());
    outlineGeometry.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(new Float32Array(ring * 3), 3),
    );
    const outlineMaterial = track(
      new THREE.LineBasicMaterial({
        color: lime,
        transparent: true,
        depthWrite: false,
        opacity: 0,
      }),
    );
    const outline = new THREE.LineLoop(outlineGeometry, outlineMaterial);
    const leaderGeometry = track(new THREE.BufferGeometry());
    leaderGeometry.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(new Float32Array(9), 3),
    );
    const leaderMaterial = track(
      new THREE.LineBasicMaterial({
        color: pale,
        transparent: true,
        depthWrite: false,
        opacity: 0,
      }),
    );
    const leader = new THREE.Line(leaderGeometry, leaderMaterial);
    const readout = textSprite({ font: monoFont, height: 0.24, align: "left" });
    group.add(fill, outline, leader, readout.sprite);

    group.rotation.set(0.38, 0.5, 0);
    group.scale.setScalar(0.85);
    return {
      group,
      statics: [sliceMaterial, sampleMaterial, frameMaterial],
      update(time: number, reveal: number) {
        const scanY = Math.sin(time * 0.42) * 1.2;
        const t = (scanY - bottom) / heightSpan;
        plane.position.y = scanY;
        sliceMaterial.uniforms.uScanY!.value = scanY;
        sampleMaterial.uniforms.uScanY!.value = scanY;
        gridMaterial.uniforms.uOpacity!.value = reveal;

        const fillPositions = fillGeometry.attributes.position!;
        const outlinePositions = outlineGeometry.attributes.position!;
        fillPositions.setXYZ(0, 0, scanY, 0);
        for (let k = 0; k <= ring; k++) {
          const [x, , z] = pointOn((k / ring) * Math.PI * 2, t);
          fillPositions.setXYZ(k + 1, x, scanY, z);
          if (k < ring) outlinePositions.setXYZ(k, x, scanY, z);
        }
        fillPositions.needsUpdate = true;
        outlinePositions.needsUpdate = true;
        fillGeometry.computeBoundingSphere();
        const presence = reveal * smooth(0.02, 0.2, profileAt(t));
        fillMaterial.opacity = 0.05 * presence;
        outlineMaterial.opacity = 0.75 * presence;

        // Leader from the outline to the readout at the plane's corner.
        const [ax, , az] = pointOn(0.35, t);
        const leaderPositions = leaderGeometry.attributes.position!;
        leaderPositions.setXYZ(0, ax, scanY, az);
        leaderPositions.setXYZ(1, 0.9, scanY + 0.62, -halfZ * 0.7);
        leaderPositions.setXYZ(2, 1.1, scanY + 0.62, -halfZ * 0.7);
        leaderPositions.needsUpdate = true;
        leaderMaterial.opacity = 0.5 * presence;
        const slice = Math.min(levels, Math.max(1, Math.round(t * (levels - 1)) + 1));
        const z = (scanY >= 0 ? "+" : "−") + Math.abs(scanY / 1.2).toFixed(2);
        readout.draw(`SLICE ${String(slice).padStart(2, "0")}/${levels}  z ${z}`);
        readout.sprite.position.set(1.14, scanY + 0.62, -halfZ * 0.7);
        readout.material.opacity = 0.85 * reveal;
      },
    };
  }

  const themes: {
    group: ThreeModule.Group;
    statics: ThreeModule.ShaderMaterial[];
    update(time: number, reveal: number): void;
    reset?(): void;
  }[] = [court(), language(), scan()];
  themes.forEach((theme) => root.add(theme.group));
  const reveal = themes.map(() => ({ value: 0 }));
  let active = 0;
  reveal[0]!.value = 1;

  // Labels are drawn with the site's web fonts once they are available.
  void document.fonts?.ready.then(() => {
    for (const label of texts) label.redraw();
  });

  return {
    root,
    reveals: reveal,
    themeCount: themes.length,
    /** Shows a motif immediately, e.g. one picked before the scene finished loading. */
    showTheme(index: number) {
      reveal.forEach((item, i) => (item.value = i === index ? 1 : 0));
      themes[index]!.reset?.();
      active = index;
    },
    /** Draws the next motif in while the previous one draws itself out. */
    setTheme(
      index: number,
      animate: (target: { value: number }, to: number, delay: number) => void,
    ) {
      if (index === active) return;
      animate(reveal[active]!, 0, 0);
      themes[index]!.reset?.();
      animate(reveal[index]!, 1, 0.45);
      active = index;
    },
    update(time: number) {
      themes.forEach((theme, i) => {
        const value = reveal[i]!.value;
        theme.group.visible = value > 0.001;
        if (!theme.group.visible) return;
        for (const m of theme.statics) {
          m.uniforms.uReveal!.value = value;
          m.uniforms.uTime!.value = time;
        }
        theme.update(time, value);
      });
    },
    dispose() {
      for (const item of disposables) item.dispose();
    },
  };
}
