// SHAPES — what every Unit's exterior model is built from: swept and wrapped
// surfaces, painted textures, running gear and roof gear that differ between Units
// only in their dimensions. Metres; car-local axes as each model describes.

import * as THREE from "three";

import { ofSaloon, underLamps } from "./saloon.ts";

export type Side = 1 | -1;
export type Pair = [number, number];
export type Vec = THREE.Vector3Tuple;
/** Adds geometry to a car under a material. */
export type Put = (m: THREE.Material, ...g: THREE.BufferGeometry[]) => void;

export function lerpTable(table: Pair[], at: number): number {
  let low = 0, high = table.length - 1;
  if (at <= table[0][0]) return table[0][1];
  if (at > table[high][0]) return table[high][1];
  while (high - low > 1) { const mid = (low + high) >> 1; if (at <= table[mid][0]) high = mid; else low = mid; }
  const [a, va] = table[low], [b, vb] = table[high];
  return va + (vb - va) * (at - a) / (b - a);
}

/** A grid surface: `at(row, col)` gives [x, y, z, u, v]. Faces +z unless flipped. */
export function surface(rows: number, cols: number, at: (r: number, c: number) => number[], flip = false) {
  const pos: number[] = [], uv: number[] = [], index: number[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const [x, y, z, u, v] = at(r, c);
      pos.push(x, y, z);
      uv.push(u, v);
      if (r === 0 || c === 0) continue;
      const d = r * cols + c, b = d - cols, a = b - 1, e = d - 1;
      if (flip) index.push(a, e, b, b, e, d);
      else index.push(a, b, e, b, d, e);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

export function box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) {
  return new THREE.BoxGeometry(x1 - x0, y1 - y0, Math.abs(z1 - z0))
    .translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
}

export function rod(a: Vec, b: Vec, r: number, sides = 10, r2 = r) {
  const from = new THREE.Vector3(...a), to = new THREE.Vector3(...b);
  const dir = to.clone().sub(from);
  return new THREE.CylinderGeometry(r2, r, dir.length(), sides)
    .applyQuaternion(new THREE.Quaternion()
      .setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()))
    .translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
}

export function roundRect(x0: number, y0: number, x1: number, y1: number, r: number): THREE.Shape {
  return new THREE.Shape()
    .moveTo(x0 + r, y0).lineTo(x1 - r, y0).absarc(x1 - r, y0 + r, r, -Math.PI / 2, 0, false)
    .lineTo(x1, y1 - r).absarc(x1 - r, y1 - r, r, 0, Math.PI / 2, false)
    .lineTo(x0 + r, y1).absarc(x0 + r, y1 - r, r, Math.PI / 2, Math.PI, false)
    .lineTo(x0, y0 + r).absarc(x0 + r, y0 + r, r, Math.PI, Math.PI * 1.5, false);
}

/** The two ways a flat outline is put on a car side whose half-width at each height is `halfWidth`. */
export function flank(halfWidth: (y: number) => number) {
  /** A flat outline wrapped onto the car side, `off` metres proud of it. */
  function onSide(shape: THREE.Shape, side: Side, off: number) {
    const g = new THREE.ShapeGeometry(shape, 6);
    const p = g.getAttribute("position"), uv = g.getAttribute("uv");
    for (let i = 0; i < p.count; i++) {
      p.setZ(i, side * (halfWidth(p.getY(i)) + off));
      uv.setXY(i, p.getX(i), p.getY(i));
    }
    if (side < 0) {
      const ix = g.getIndex()!;
      for (let i = 0; i < ix.count; i += 3) {
        const b = ix.getX(i + 1);
        ix.setX(i + 1, ix.getX(i + 2));
        ix.setX(i + 2, b);
      }
    }
    g.computeVertexNormals();
    return g;
  }

  /** The edge between two depths of the same outline: a window reveal, a frame's rim. */
  function rim(shape: THREE.Shape, side: Side, from: number, to: number) {
    const pts = shape.getPoints(6);
    return surface(2, pts.length, (r, c) => {
      const { x, y } = pts[c];
      return [x, y, side * (halfWidth(y) + (r ? to : from)), c * 0.05, r * 0.05];
    });
  }
  return { onSide, rim };
}

/** The nose and skirt: rounded-box plan sections stacked by height. */
export function noseLoft(o: {
  low: number; high: number; rows: number; cols: number; roundness: number;
  back: (y: number) => number; front: (y: number) => number; half: (y: number) => number;
  inset?: (y: number, z: number) => number;
  /** Texture coordinate up the front; across it, a metre is always a third. */
  v: (y: number) => number;
}) {
  const e = 2 / o.roundness;
  // Even spacing along the outline; the superellipse's own angle bunches at the corners.
  const outline = Array.from({ length: 801 }, (_, i) => {
    const a = (i / 800 - 0.5) * Math.PI;
    return { a, z: 1.4 * Math.sign(a) * Math.abs(Math.sin(a)) ** e, x: 1.1 * Math.abs(Math.cos(a)) ** e };
  });
  const run = [0];
  for (let i = 1; i < outline.length; i++) {
    run.push(run[i - 1] + Math.hypot(outline[i].z - outline[i - 1].z, outline[i].x - outline[i - 1].x));
  }
  const angles = Array.from({ length: o.cols }, (_, c) => {
    const want = (c / (o.cols - 1)) * run[run.length - 1];
    return outline[Math.max(0, run.findIndex((d) => d >= want - 1e-9))].a;
  });
  const across = angles.map((a) => Math.sign(a) * Math.abs(Math.sin(a)) ** e), forward = angles.map((a) => Math.abs(Math.cos(a)) ** e);
  const levels = Array.from({ length: o.rows }, (_, r) => {
    const y = o.low + (o.high - o.low) * (r / (o.rows - 1)), back = o.back(y);
    return { y, half: o.half(y), back, deep: o.front(y) - back, v: o.v(y) };
  });
  return surface(o.rows, o.cols, (r, c) => {
    const { y, half, back, deep, v } = levels[r], z = half * across[c];
    return [back + deep * forward[c] - (o.inset?.(y, z) ?? 0), y, z, 0.5 - z / 3, v];
  }, true);
}

export function canvasTexture(w: number, h: number, paint: (ctx: CanvasRenderingContext2D) => void, srgb: boolean) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("unit model: no 2D context to paint the livery with");
  paint(ctx);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 16;
  return t;
}

/** The operator's mark, `w` wide, centred on (x, y) in a y-down context. */
export function cpMark(ctx: CanvasRenderingContext2D, x: number, y: number, w: number) {
  ctx.save();
  ctx.translate(x - w / 2, y - w * 0.27);
  ctx.scale(w, w);
  ctx.strokeStyle = "#f4f4f2";
  ctx.lineWidth = 0.105;
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(0.4, 0.35);
  ctx.lineTo(0.2, 0.35);
  ctx.bezierCurveTo(0.02, 0.35, 0.04, 0.07, 0.24, 0.07);
  ctx.lineTo(0.53, 0.07);
  ctx.moveTo(0.4, 0.53);
  ctx.lineTo(0.54, 0.35);
  ctx.lineTo(0.76, 0.35);
  ctx.bezierCurveTo(0.96, 0.35, 0.99, 0.07, 0.8, 0.07);
  ctx.lineTo(0.66, 0.07);
  ctx.lineTo(0.5, 0.25);
  ctx.stroke();
  ctx.restore();
}

/** Fine horizontal brushing, tiled every two metres. */
export function brushedTexture() {
  return canvasTexture(1024, 1024, (ctx) => {
    ctx.fillStyle = "#dcdcdc";
    ctx.fillRect(0, 0, 1024, 1024);
    for (let i = 0; i < 9000; i++) {
      const v = 190 + Math.random() * 65;
      ctx.fillStyle = `rgba(${v},${v},${v},0.35)`;
      ctx.fillRect(Math.random() * 1024 - 200, Math.random() * 1024, 80 + Math.random() * 500, 1);
    }
  }, false);
}

export type Parts = Map<THREE.Material, THREE.BufferGeometry[]>;
export type Built = { geometry: THREE.BufferGeometry; material: THREE.Material }[];

/** All of them in one with no index, as three.js's toNonIndexed and mergeGeometries make it, but written only once. */
function joined(all: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const out = new THREE.BufferGeometry(), corners = all.reduce((n, g) => n + (g.index ?? g.getAttribute("position")).count, 0);
  for (const [name, { array: like, itemSize, normalized }] of Object.entries(all[0].attributes)) {
    const into = new (like.constructor as Float32ArrayConstructor)(corners * itemSize);
    let k = 0;
    for (const g of all) {
      const { array } = g.getAttribute(name), index = g.index?.array;
      if (!index) { into.set(array, k); k += array.length; continue; }
      for (let i = 0; i < index.length; i++) for (let from = index[i] * itemSize, to = from + itemSize; from < to; from++) into[k++] = array[from];
    }
    out.setAttribute(name, new THREE.BufferAttribute(into, itemSize, normalized));
  }
  return out;
}

/** One mesh per material; `occlusion` darkens what the sky cannot see, on materials that take vertex colours. */
export function merge(parts: Parts, occlusion: (y: number, z: number, ny: number) => number): Built {
  const lamps = [...parts].flatMap(([m, all]) => (ofSaloon(m) === "lamp" ? all : []));
  return [...parts].map(([material, geometries]) => {
    const geometry = joined(geometries);
    if (ofSaloon(material) === "lit") underLamps(geometry, lamps);
    if (material.vertexColors) {
      const p = geometry.getAttribute("position"), n = geometry.getAttribute("normal");
      const shade = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) shade.fill(occlusion(p.getY(i), p.getZ(i), n.getY(i)), i * 3, i * 3 + 3);
      geometry.setAttribute("color", new THREE.BufferAttribute(shade, 3));
    }
    return { geometry, material };
  });
}

export function toGroup(built: Built): THREE.Group {
  const group = new THREE.Group();
  for (const { geometry, material } of built) {
    const mesh = new THREE.Mesh(geometry, material);
    const solid = !material.transparent && !(material instanceof THREE.MeshBasicMaterial);
    mesh.castShadow = mesh.receiveShadow = solid;
    group.add(mesh);
  }
  return group;
}

const wheelProfile = [
  [0.09, -0.02], [0.4, 0], [0.45, 0.01], [0.455, 0.1], [0.485, 0.115], [0.485, 0.14], [0.43, 0.145],
  [0.4, 0.1], [0.16, 0.08], [0.09, 0.12],
].map(([r, y]) => new THREE.Vector2(r, y));
const spring = (x: number, y0: number, y1: number, z: number, r: number) => {
  const pts = Array.from({ length: 49 }, (_, i) => {
    const a = (i / 48) * Math.PI * 2 * 5;
    return new THREE.Vector3(x + Math.cos(a) * r, y0 + (y1 - y0) * (i / 48), z + Math.sin(a) * r);
  });
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 96, 0.02, 5);
};

/** A two-axle bogie with its wheels, `wheelR` in radius. */
export function bogie(put: Put, M: { under: THREE.Material; wheel: THREE.Material }, o: { centre: number; axleGapM: number; gaugeM: number; wheelR?: number }) {
  const { centre, axleGapM, gaugeM, wheelR = 0.455 } = o, k = wheelR / 0.455;
  const half = axleGapM / 2;
  for (const s of [-1, 1] as const) {
    const beam = new THREE.Shape([
      [-1.72, 0.62], [-1.72, 0.76], [-0.85, 0.8], [-0.5, 0.62], [0.5, 0.62], [0.85, 0.8], [1.72, 0.76],
      [1.72, 0.62], [0.95, 0.62], [0.6, 0.4], [-0.6, 0.4], [-0.95, 0.62],
    ].map(([x, y]) => new THREE.Vector2(x, y)));
    const z = s * 1.06;
    put(M.under,
      new THREE.ExtrudeGeometry(beam, { depth: 0.12, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 1 })
        .translate(centre, 0, z - 0.06),
      spring(centre - 0.3, 0.62, 0.95, z, 0.11), spring(centre + 0.3, 0.62, 0.95, z, 0.11),
      rod([centre, 0.5, z + s * 0.12], [centre, 0.94, z + s * 0.12], 0.035),
      rod([centre - 0.9, 0.55, z + s * 0.1], [centre - 0.62, 0.92, z + s * 0.1], 0.03));
    for (const a of [-half, half]) {
      const x = centre + a;
      const wheel = new THREE.LatheGeometry(wheelProfile, 48).scale(k, 1, k).rotateX(s > 0 ? -Math.PI / 2 : Math.PI / 2);
      put(M.wheel, wheel.translate(x, wheelR, s * (gaugeM / 2 + 0.1)));
      put(M.under,
        rod([x, wheelR, z - s * 0.06], [x, wheelR, z + s * 0.14], 0.13, 20),
        rod([x, wheelR, z + s * 0.14], [x, wheelR, z + s * 0.17], 0.09, 20),
        box(x - 0.2, x + 0.2, wheelR - 0.035, wheelR + 0.065, z - 0.07, z + 0.07),
        spring(x - 0.24, 0.5, 0.72, z, 0.075), spring(x + 0.24, 0.5, 0.72, z, 0.075),
        rod([x + 0.4, 0.42, z + s * 0.08], [x + 0.4, 0.8, z + s * 0.08], 0.03));
    }
  }
  for (const a of [-half, half]) {
    put(M.wheel, rod([centre + a, wheelR, -gaugeM / 2], [centre + a, wheelR, gaugeM / 2], 0.08, 16));
  }
  put(M.under, box(centre - 0.45, centre + 0.45, 0.45, 0.93, -0.95, 0.95));
}

/** An equipment case with the pressed ribs these carry on their faces. */
export function equipment(put: Put, M: { under: THREE.Material }, x0: number, x1: number, y0: number, halfZ: number) {
  put(M.under, box(x0, x1, y0, 0.9, -halfZ, halfZ));
  for (let x = x0 + 0.1; x < x1 - 0.05; x += 0.17) {
    for (const s of [-1, 1]) put(M.under, box(x, x + 0.03, y0 + 0.05, 0.86, s * halfZ, s * (halfZ + 0.025)));
  }
}

/** A sloped roof casing with louvred ends, standing on the roof at `base`. */
export function acUnit(put: Put, M: { pod: THREE.Material; dark: THREE.Material }, x0: number, x1: number, top: number, halfW: number, inset: number, base = 3.8) {
  const g = box(x0, x1, base, top, -halfW, halfW).toNonIndexed();
  const p = g.getAttribute("position"), mid = (x0 + x1) / 2;
  for (let i = 0; i < p.count; i++) {
    if (p.getY(i) < top - 0.01) continue;
    p.setX(i, p.getX(i) - Math.sign(p.getX(i) - mid) * inset);
    p.setZ(i, p.getZ(i) * (1 - inset * 0.55 / halfW));
  }
  g.computeVertexNormals();
  put(M.pod, g);
  put(M.dark, box(x0 - 0.04, x1 + 0.04, base + 0.06, base + 0.13, -halfW - 0.04, halfW + 0.04));
  // Louvred ends, leaning with the casing.
  const lean = Math.atan2(inset, top - base);
  for (const s of [-1, 1]) {
    const x = s < 0 ? x0 : x1, h = (top - base - 0.13) * 0.75;
    for (let i = 0; i < 5; i++) {
      const y = base + 0.18 + h * (i / 5);
      const at = x - s * (inset * (y - base) / (top - base));
      put(M.dark, box(-0.01, 0.012, -h / 14, h / 14, -halfW * 0.6, halfW * 0.6)
        .rotateZ(s * lean).translate(at, y + h / 10, 0));
    }
  }
  for (const x of [x0 + (x1 - x0) * 0.33, x0 + (x1 - x0) * 0.66]) {
    put(M.dark, box(x - 0.006, x + 0.006, top - 0.002, top + 0.004, -halfW * 0.8, halfW * 0.8));
  }
}

const insulator = (x: number, z: number, y0: number, y1: number) => {
  const n = 6, pts = [new THREE.Vector2(0.035, 0)];
  for (let i = 0; i < n; i++) {
    const y = ((y1 - y0) * (i + 0.5)) / n;
    pts.push(new THREE.Vector2(0.045, y - 0.02), new THREE.Vector2(0.09, y), new THREE.Vector2(0.045, y + 0.015));
  }
  pts.push(new THREE.Vector2(0.035, y1 - y0));
  return new THREE.LatheGeometry(pts, 16).translate(x, y0, z);
};

/** A single-arm pantograph reaching up to the wire from a roof at `base`. */
export function pantograph(put: Put, M: { insulator: THREE.Material; pan: THREE.Material }, x: number, contactM: number, base = 3.84) {
  const up = base - 3.84;
  for (const dx of [-1.05, 1.05]) for (const z of [-0.6, 0.6]) put(M.insulator, insulator(x + dx, z, 3.84 + up, 4.18 + up));
  const knee: Vec = [x - 1.2, 4.86 + up * 0.5, 0], head = contactM - 0.03;
  put(M.pan,
    box(x - 1.15, x + 1.15, 4.18 + up, 4.25 + up, -0.66, -0.58), box(x - 1.15, x + 1.15, 4.18 + up, 4.25 + up, 0.58, 0.66),
    box(x + 0.5, x + 0.64, 4.18 + up, 4.28 + up, -0.62, 0.62), box(x - 1.12, x - 1.0, 4.18 + up, 4.26 + up, -0.62, 0.62),
    rod([x + 0.57, 4.27 + up, 0], knee, 0.055, 14, 0.04),
    rod([x + 0.2, 4.24 + up, 0.12], [knee[0] + 0.15, knee[1] - 0.12, 0.05], 0.016),
    rod([knee[0], knee[1], -0.02], [x + 0.35, head - 0.14, -0.26], 0.022),
    rod([knee[0], knee[1], 0.02], [x + 0.35, head - 0.14, 0.26], 0.022),
    rod([x + 0.35, head - 0.14, -0.5], [x + 0.35, head - 0.14, 0.5], 0.02));
  for (const dx of [0.2, 0.5]) {
    put(M.pan, box(x + dx - 0.02, x + dx + 0.02, head - 0.03, head, -0.55, 0.55));
    for (const s of [-1, 1]) {
      put(M.pan, rod([x + dx, head - 0.015, s * 0.55], [x + dx, head - 0.08, s * 0.78], 0.016),
        rod([x + dx, head - 0.08, s * 0.78], [x + dx, head - 0.22, s * 0.88], 0.014),
        rod([x + 0.35, head - 0.14, s * 0.4], [x + dx, head - 0.03, s * 0.4], 0.012));
    }
  }
  for (const z of [-0.45, 0, 0.45]) put(M.insulator, insulator(x + 1.75, z, 3.84 + up, 4.35 + up));
  put(M.pan, rod([x + 1.75, 4.37 + up, -0.45], [x + 1.75, 4.37 + up, 0.45], 0.018),
    rod([x + 1.05, 4.25 + up, 0], [x + 1.75, 4.37 + up, 0], 0.014));
}
