// CAB KIT — what every modelled cab is built from: moulded slabs and panels,
// printed plates, round dials, displays. Metres; x right, y up, -z ahead.

import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";

import { fillText } from "./lettering.ts";

import type { CabCard, CardForm } from "../content/trains.ts";

export type Vec = THREE.Vector3Tuple;
export type Plan = [x: number, z: number][];
export type Paint = (ctx: CanvasRenderingContext2D) => void;

export const DIN = '"DIN Condensed", "Bahnschrift Condensed", "Arial Narrow", Helvetica, sans-serif';
export const SANS = "Helvetica, Arial, sans-serif";
/** The strokes of each figure: top, two at the right, foot, two at the left, middle. */
export const FIGURES = ["1111110", "0110000", "1101101", "1111001", "0110011", "1011011", "1011111", "1110000", "1111111", "1111011"];
const deg = THREE.MathUtils.degToRad;

export function painted(w: number, h: number, paint: Paint, srgb = true): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("cab model: no 2D context to paint the instruments with");
  paint(ctx);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 16;
  return t;
}

/** A piece of a picture, in points from its upper left corner. */
export interface PieceOf { x: number; y: number; w: number; h: number }
/** What sends a piece of a painted picture to the graphics card: Firefox takes long over a whole one. */
export function pieceSender(): (renderer: Pick<THREE.WebGLRenderer, "copyTextureToTexture">, sheet: THREE.Texture, piece: PieceOf) => void {
  const own = document.createElement("canvas"), sent = new THREE.CanvasTexture(own);
  return (renderer, sheet, { x, y, w, h }) => {
    const image = sheet.image as HTMLCanvasElement;
    own.width = w; own.height = h;
    own.getContext("2d")!.drawImage(image, x, y, w, h, 0, 0, w, h);
    renderer.copyTextureToTexture(sent, sheet, null, new THREE.Vector2(x, image.height - y - h));
  };
}

let drawn = true;
/** Nothing, in place of a shape that takes long to make. */
const UNSEEN = new THREE.BufferGeometry();
/** Makes a cab that is only to move and to write, and is not drawn itself. */
export async function undrawn<T>(make: () => Promise<T>): Promise<T> {
  drawn = false;
  try { return await make(); } finally { drawn = true; }
}

export const tile = (t: THREE.Texture, perMetre: number) => {
  const own = t.clone();
  own.wrapS = own.wrapT = THREE.RepeatWrapping;
  own.repeat.set(perMetre, perMetre);
  return own;
};

/** The fine moulded grain of the console plastic. */
export const grainMap = () => (drawn ? grained() : painted(1, 1, () => {}, false));
const grained = () => painted(512, 512, (ctx) => {
  const d = ctx.createImageData(512, 512);
  for (let i = 0; i < d.data.length; i += 4) {
    const v = 90 + Math.random() * 110;
    d.data.set([v, v, v, 255], i);
  }
  ctx.putImageData(d, 0, 0);
  ctx.globalAlpha = 0.7;
  ctx.filter = "blur(1.1px)";
  ctx.drawImage(ctx.canvas, 0, 0);
}, false);

/** Thirty years of hands and sleeves: polished patches, dust, fine scratches. */
export const wearMap = () => (drawn ? worn() : painted(1, 1, () => {}, false));
const worn = () => painted(1024, 1024, (ctx) => {
  ctx.fillStyle = "rgb(205,205,205)";
  ctx.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 90; i++) {
    const x = Math.random() * 1024, y = Math.random() * 1024, r = 40 + Math.random() * 190;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r), v = Math.random() < 0.5 ? 130 : 250;
    g.addColorStop(0, `rgba(${v},${v},${v},0.28)`);
    g.addColorStop(1, `rgba(${v},${v},${v},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  ctx.lineWidth = 1;
  for (let i = 0; i < 260; i++) {
    const x = Math.random() * 1024, y = Math.random() * 1024, a = Math.random() * 7, l = 10 + Math.random() * 90;
    ctx.strokeStyle = `rgba(255,255,255,${0.06 + Math.random() * 0.2})`;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
    ctx.stroke();
  }
}, false);

// ── Dials ────────────────────────────────────────────────────────────────

export interface DialFace {
  from: number; to: number;
  start: number; sweep: number;       // degrees clockwise from three o'clock
  major: number; minor: number; numeral: number;
  text: (v: number) => string;
  size: number; at: number;           // numeral height and radius, as fractions
  extra: Paint;                       // drawn in a unit circle, y down
}

export const angleOf = (f: DialFace, v: number) =>
  deg(f.start + ((Math.max(f.from, Math.min(f.to, v)) - f.from) / (f.to - f.from)) * f.sweep);

const multiple = (v: number, of: number) => Math.abs(v / of - Math.round(v / of)) < 1e-6;

export const say = (c: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, weight = 400, font = DIN) => {
  fillText(c, `${weight} ${size}px ${font}`, text, x, y);
};

/** Lettering bent round the dial centre; `mid` is where its middle sits, clockwise from twelve. */
export function arcText(c: CanvasRenderingContext2D, text: string, radius: number, mid: number, size: number, spread: number) {
  [...text].forEach((ch, i) => {
    const a = deg(mid + (i - (text.length - 1) / 2) * spread);
    c.save();
    c.rotate(a);
    say(c, ch, 0, -radius, size);
    c.restore();
  });
}

export function hourglass(c: CanvasRenderingContext2D, r: number) {
  c.lineWidth = r * 0.09;
  c.beginPath(); c.arc(0, 0, r, 0, 7); c.stroke();
  c.beginPath();
  c.moveTo(-r * 0.5, -r * 0.72); c.lineTo(r * 0.5, -r * 0.72); c.lineTo(r * 0.14, 0); c.lineTo(r * 0.5, r * 0.72);
  c.lineTo(-r * 0.5, r * 0.72); c.lineTo(-r * 0.14, 0); c.closePath(); c.stroke();
}

export function paintDial(f: DialFace): Paint {
  return (ctx) => {
    const S = ctx.canvas.width;
    ctx.fillStyle = "#0f0f10";
    ctx.fillRect(0, 0, S, S);
    ctx.setTransform(S / 2, 0, 0, S / 2, S / 2, S / 2);
    ctx.strokeStyle = ctx.fillStyle = "#e9e7df";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const steps = Math.round((f.to - f.from) / f.minor);
    for (let i = 0; i <= steps; i++) {
      const v = f.from + i * f.minor, a = angleOf(f, v), big = multiple(v, f.major);
      ctx.lineWidth = big ? 0.026 : 0.013;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * (big ? 0.74 : 0.81), Math.sin(a) * (big ? 0.74 : 0.81));
      ctx.lineTo(Math.cos(a) * 0.92, Math.sin(a) * 0.92);
      ctx.stroke();
      if (multiple(v, f.numeral)) say(ctx, f.text(v), Math.cos(a) * f.at, Math.sin(a) * f.at + 0.015, f.size);
    }
    f.extra(ctx);
    // Screws, and a breath of dust on the glass.
    ctx.fillStyle = "#4a4a4a";
    for (const [x, y] of [[-0.36, 0.5], [0.36, 0.5]]) { ctx.beginPath(); ctx.arc(x, y, 0.03, 0, 7); ctx.fill(); }
  };
}

/** Printed or back-lit surfaces keep a little light of their own, so they read in tunnels. */
export const printed = (map: THREE.Texture, glow: number, transparent = false) => new THREE.MeshStandardMaterial({
  color: 0xffffff, roughness: 0.55, map, transparent, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: glow,
});

/** What light paper gives itself: hardly any, or as much as a lamp over it. By eye. */
export const PAPER_GLOW = 0.02, LAMPLIT_GLOW = 0.17;

/** The building blocks, all adding to `root`. `M` gives the few finishes they use themselves. */
export function cabKit(root: THREE.Object3D, M: Record<"steel" | "rubber" | "gloss" | "glass", THREE.Material>, o: { deskY: number }) {
  // ── Building blocks ────────────────────────────────────────────────────
  const v = (p: Vec) => new THREE.Vector3(...p);
  const mesh = (g: THREE.BufferGeometry, m: THREE.Material, at: Vec = [0, 0, 0], parent: THREE.Object3D = root) => {
    const it = new THREE.Mesh(g, m);
    it.position.set(...at);
    it.castShadow = it.receiveShadow = !m.transparent;
    parent.add(it);
    return it;
  };
  const block = (w: number, h: number, d: number, r = 0.003) =>
    (drawn ? new RoundedBoxGeometry(w, h, d, r > 0.01 ? 8 : 3, Math.min(r, w / 2.1, h / 2.1, d / 2.1)) : UNSEEN);
  const plate = (w: number, h: number) => new THREE.PlaneGeometry(w, h);
  const disc = (r: number, d: number, r2 = r) => new THREE.CylinderGeometry(r2, r, d, 40).rotateX(Math.PI / 2);

  /** A bar with rounded edges running from one point to another. */
  function bar(a: Vec, b: Vec, w: number, d: number, m: THREE.Material, r = 0.004) {
    const from = v(a), to = v(b);
    const it = mesh(block(w, from.distanceTo(to), d, r), m);
    it.position.copy(from).lerp(to, 0.5);
    it.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.sub(from).normalize());
    return it;
  }
  const rod = (a: Vec, b: Vec, r: number, m: THREE.Material) => {
    const from = v(a), to = v(b);
    const it = mesh(new THREE.CylinderGeometry(r, r, from.distanceTo(to), 12), m);
    it.position.copy(from).lerp(to, 0.5);
    it.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.sub(from).normalize());
  };

  /** A four-cornered panel. Its frame has x to the right, y up the slope and z towards the Driver. */
  function panel(tl: Vec, tr: Vec, bl: Vec, br: Vec, m: THREE.Material) {
    const N = 12, pos: number[] = [], uv: number[] = [], index: number[] = [];
    const A = v(tl), B = v(tr), C = v(bl), D = v(br), p = new THREE.Vector3(), q = new THREE.Vector3();
    const wide = A.distanceTo(B), tall = A.distanceTo(C);
    for (let r = 0; r <= N; r++) for (let c = 0; c <= N; c++) {
      p.copy(C).lerp(D, c / N).lerp(q.copy(A).lerp(B, c / N), r / N);
      pos.push(p.x, p.y, p.z);
      uv.push((c / N) * wide, (r / N) * tall);
      if (r && c) {
        const d = r * (N + 1) + c, b = d - N - 1;
        index.push(b - 1, b, d - 1, b, d, d - 1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(index);
    g.computeVertexNormals();
    mesh(g, m);
    const x = B.clone().add(D).sub(A).sub(C).normalize();
    const z = x.clone().cross(A.clone().add(B).sub(C).sub(D).normalize()).normalize();
    const y = z.clone().cross(x);
    const frame = new THREE.Group();
    frame.applyMatrix4(new THREE.Matrix4().makeBasis(x, y, z));
    frame.position.copy(A).add(B).add(C).add(D).multiplyScalar(0.25).addScaledVector(z, 0.0015);
    root.add(frame);
    /** Where a measured point falls on the panel, in its own frame. */
    const at = (point: Vec): [number, number] => {
      const d = v(point).sub(frame.position);
      return [d.dot(x), d.dot(y)];
    };
    return { frame, at };
  }
  /** A plan outline with its corners turned on a radius, as a moulding's are. */
  function turned(outline: Plan, radius: number): THREE.Shape {
    const pts = outline.map(([x, z]) => new THREE.Vector2(x, -z));
    const shape = new THREE.Shape();
    pts.forEach((p, i) => {
      const before = pts[(i + pts.length - 1) % pts.length], after = pts[(i + 1) % pts.length];
      const r1 = Math.min(radius, p.distanceTo(before) * 0.45), r2 = Math.min(radius, p.distanceTo(after) * 0.45);
      const a = before.clone().sub(p).setLength(r1).add(p), b = after.clone().sub(p).setLength(r2).add(p);
      if (i === 0) shape.moveTo(a.x, a.y); else shape.lineTo(a.x, a.y);
      shape.quadraticCurveTo(p.x, p.y, b.x, b.y);
    });
    shape.closePath();
    return shape;
  }
  /** A moulded slab cut to a plan outline, its top at `top` and every edge rounded over. */
  function slab(outline: Plan, top: number, thick: number, round: number, m: THREE.Material, height?: (z: number) => number, corner = round) {
    if (!drawn) return mesh(UNSEEN, m);
    const raw = new THREE.ExtrudeGeometry(turned(outline, corner), {
      depth: thick - round * 2, bevelEnabled: true, bevelSize: round, bevelThickness: round, bevelOffset: -round, bevelSegments: 9, curveSegments: 8,
    }).rotateX(-Math.PI / 2).translate(0, top - thick + round, 0);
    if (height) {
      const p = raw.getAttribute("position");
      for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + height(p.getZ(i)));
    }
    const g = toCreasedNormals(raw, 0.6);
    // The faces stay flat: only the rounding between them is smoothed, or its
    // shading smears across the big triangles of the top.
    const { start, count } = raw.groups[0], p = g.getAttribute("position"), n = g.getAttribute("normal");
    const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    for (let i = start; i < start + count; i += 3) {
      a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1).sub(a); c.fromBufferAttribute(p, i + 2).sub(a);
      b.cross(c).normalize();
      for (let k = 0; k < 3; k++) n.setXYZ(i + k, b.x, b.y, b.z);
    }
    return mesh(g, m);
  }
  /** A frame lying on the desk: x right, y away from the Driver, z up. */
  const flat = (x: number, z: number, y = o.deskY, turn = 0) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.set(-Math.PI / 2, 0, turn, "YXZ");
    g.rotation.order = "XYZ";
    root.add(g);
    return g;
  };

  const label = (parent: THREE.Object3D, text: string, x: number, y: number, h = 0.0075, turn = 0) => {
    const w = h * (text.length * 0.52 + 0.6);
    const it = mesh(plate(w, h * 1.4), printed(painted(Math.round((w / h) * 64), 90, (c) => {
      c.fillStyle = "#dddcd5";
      c.textAlign = "center"; c.textBaseline = "middle";
      fillText(c, `500 62px ${SANS}`, text, c.canvas.width / 2, 47, c.canvas.width * 0.98);
    }), 0.22, true), [x, y, 0.0012], parent);
    it.rotation.z = turn;
  };
  const screw = (parent: THREE.Object3D, x: number, y: number, z = 0) => {
    mesh(disc(0.0032, 0.0016, 0.0028), M.steel, [x, y, z + 0.0008], parent);
    mesh(block(0.0048, 0.0007, 0.0004, 0.0001), M.rubber, [x, y, z + 0.0017], parent).rotation.z = x * 40 + y * 17;
  };

  function dial(parent: THREE.Object3D, face: DialFace, [x, y]: [number, number], r: number, needles: { m: THREE.Material; from: number; to: number; w: number }[]) {
    const g = new THREE.Group();
    g.position.set(x, y, 0);
    parent.add(g);
    // From the rim inwards: three.js turns a profile inside out otherwise.
    const ring = [[1, 0], [1, 0.002], [0.985, 0.0075], [0.94, 0.0095], [0.89, 0.0088], [0.86, 0.0065], [0.845, 0.001]]
      .map(([a, b]) => new THREE.Vector2(a * r, b));
    mesh(new THREE.LatheGeometry(ring, 96).rotateX(Math.PI / 2), M.gloss, [0, 0, 0], g);
    mesh(new THREE.CircleGeometry(r * 0.87, 72), printed(painted(1024, 1024, paintDial(face)), 0.24), [0, 0, 0.001], g);
    const hands = needles.map(({ m, from, to, w }, i) => {
      const hand = new THREE.Group();
      hand.position.z = 0.0036 + i * 0.0007;
      const R = r * 0.87, half = w * R;
      mesh(new THREE.ShapeGeometry(new THREE.Shape([
        [from * R, -half], [(to - 0.17) * R, -half], [to * R, -half * 0.12], [to * R, half * 0.12], [(to - 0.17) * R, half], [from * R, half],
      ].map(([a, b]) => new THREE.Vector2(a, b)))), m, [0, 0, 0], hand);
      g.add(hand);
      return hand;
    });
    mesh(new THREE.CircleGeometry(r * 0.86, 72), M.glass, [0, 0, 0.0066], g);
    return { group: g, set: (value: number, hand = 0) => { hands[hand].rotation.z = -angleOf(face, value); } };
  }

  /** A small display whose text is repainted only when it changes. */
  function display(parent: THREE.Object3D, at: Vec, w: number, h: number, px: number, power: number, paint: (ctx: CanvasRenderingContext2D, text: string) => void) {
    const map = painted(px, Math.round((px * h) / w), () => {});
    const ctx = (map.image as HTMLCanvasElement).getContext("2d")!;
    mesh(plate(w, h), new THREE.MeshBasicMaterial({ map, color: new THREE.Color().setScalar(power) }), at, parent);
    let shown: string | null = null;
    return (text: string) => {
      if (text === shown) return;
      shown = text;
      paint(ctx, text);
      map.needsUpdate = true;
    };
  }

  /** Paper for the timetable, its face towards the z of `parent`: so many metres wide and high, about `at`. */
  function card([w, h]: [number, number], form: CardForm, at: Vec, lean: Vec, parent: THREE.Object3D): CabCard {
    const sheet = painted(form.wide, form.high, () => {}), paper = printed(sheet, PAPER_GLOW), it = mesh(plate(w, h), paper, at, parent);
    paper.roughness = 0.85;
    it.castShadow = false;
    it.updateWorldMatrix(true, false);
    const [x, y, , p] = [0, 1, 2, 3].map((i) => new THREE.Vector3().setFromMatrixColumn(it.matrixWorld, i));
    return {
      form, sheet, lean, at: p.toArray(), right: x.multiplyScalar(w / 2).toArray(), up: y.multiplyScalar(h / 2).toArray(),
      lamp(on) { paper.emissiveIntensity = on ? LAMPLIT_GLOW : PAPER_GLOW; },
    };
  }

  return { v, mesh, block, plate, disc, bar, rod, panel, turned, slab, flat, label, screw, dial, display, card };
}
