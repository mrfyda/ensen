// LEVEL CROSSINGS — what stands where a road or a path crosses the track: panels between the rails, barriers, lights
// and bells, boards, St Andrew's crosses, the cabinet and the hut of its equipment.
//
// Where they are and what each has is the map's (tools/roads.ts). Their forms are Portugal's, after photographs on
// Wikimedia Commons (Rio Seco, Vale das Éguas, Borgal, Meia Légua, Soalheira, Alcáçovas). ASSUMED: where exactly each
// thing stands beside the road, a cabinet and a hut wherever there are barriers, and of what the panels are.
//
// For a worker: geometry only. The arms and the lamps move and flash, and are gates.ts's.

import { clipTo } from "./roads.ts";

import type { Corner, RoadMesh, RoadNet } from "./roads.ts";

type Crossing = RoadNet["crossings"][number];
type Colour = readonly [number, number, number];

/** Arms that go down and lamps that flash at one crossing. */
export interface Gates {
  /** In the middle of the road between the outermost tracks. */
  x: number; y: number;
  /** Where each turns, which way it lies when down (radians) and its length (m). */
  arms: { x: number; y: number; z: number; turn: number; long: number }[];
  /** Red lamps, two by two, and which way they shine. */
  lamps: { x: number; y: number; z: number; turn: number }[];
}

const ZINC: Colour = [0.42, 0.44, 0.45], WHITE: Colour = [0.72, 0.71, 0.67], LIMED: Colour = [0.62, 0.6, 0.55], RED: Colour = [0.42, 0.035, 0.03], YELLOW: Colour = [0.66, 0.4, 0.035], BLACK: Colour = [0.022, 0.022, 0.025], DARK: Colour = [0.05, 0.05, 0.05], GREY: Colour = [0.34, 0.35, 0.35];
const RUBBER: Colour = [0.05, 0.05, 0.052], TIMBER: Colour = [0.17, 0.145, 0.12], CONCRETE: Colour = [0.38, 0.365, 0.34], MARKED: Colour = [0.58, 0.58, 0.55];
/** From the middle of a track to a barrier, and to a cross where there is none (m). */
const BARRED_M = 4, WARNED_M = 4.6;
/** ... and to anything that stands there, at least (m). */
const CLEAR_M = 2.7;
/** Tracks this near each other are crossed at once (m). */
const TOGETHER_M = 16;
/** Letters as strokes on a field two wide and four high. */
const LETTERS: Record<string, number[][]> = {
  P: [[0, 0, 0, 4], [0, 4, 2, 4], [2, 4, 2, 2], [2, 2, 0, 2]], A: [[0, 0, 0, 4], [0, 4, 2, 4], [2, 4, 2, 0], [0, 2, 2, 2]], R: [[0, 0, 0, 4], [0, 4, 2, 4], [2, 4, 2, 2], [2, 2, 0, 2], [0.7, 2, 2, 0]], E: [[0, 0, 0, 4], [0, 4, 2, 4], [0, 2, 1.6, 2], [0, 0, 2, 0]],
  S: [[2, 4, 0, 4], [0, 4, 0, 2], [0, 2, 2, 2], [2, 2, 2, 0], [2, 0, 0, 0]], T: [[0, 4, 2, 4], [1, 4, 1, 0]], O: [[0, 0, 0, 4], [0, 4, 2, 4], [2, 4, 2, 0], [2, 0, 0, 0]], C: [[2, 4, 0, 4], [0, 4, 0, 0], [0, 0, 2, 0]], U: [[0, 4, 0, 0], [0, 0, 2, 0], [2, 0, 2, 4]], L: [[0, 4, 0, 0], [0, 0, 2, 0]], H: [[0, 0, 0, 4], [2, 0, 2, 4], [0, 2, 2, 2]],
};

/** The crossings of a square, tracks that are crossed at once together. */
export function together(all: Crossing[]): Crossing[][] {
  const out: Crossing[][] = [];
  for (const c of all) {
    const on = out.filter((g) => g.some((o) => !!o.foot === !!c.foot && Math.hypot(o.x - c.x, o.y - c.y) < TOGETHER_M && Math.abs(Math.sin(o.turn - c.turn)) < 0.5));
    for (const g of on) out.splice(out.indexOf(g), 1);
    out.push([...on.flat(), c]);
  }
  return out;
}

export function crossing(group: Crossing[], into: RoadMesh, net: Pick<RoadNet, "on" | "back" | "top">, ground: (x: number, y: number) => number, free: (x: number, y: number) => boolean, apart: (x: number, y: number) => number): Gates | null {
  const first = group[0], has = (what: "light" | "bell" | "guard") => group.some((c) => c[what]), barrier = Math.max(0, ...group.map((c) => c.barrier ?? 0)), n = group.length;
  const cx = group.reduce((sum, c) => sum + c.x, 0) / n, cy = group.reduce((sum, c) => sum + c.y, 0) / n, half = Math.max(...group.map((c) => c.wideM)) / 2, [tx, ty] = [Math.cos(first.turn), Math.sin(first.turn)];
  for (const c of group) panels(c, into, has("light") || barrier > 0);
  if (group.every((c) => c.plain)) return null;
  const gates: Gates = { x: cx, y: cy, arms: [], lamps: [] }, across = Math.max(0.35, Math.abs(Math.sin(first.turn - first.rail))), skew = Math.min(5, half * Math.sqrt(1 / across ** 2 - 1)), equipped = barrier > 0 || has("light");
  /** Just over what one stands on there. */
  const level = (x: number, y: number) => (net.top(x, y) ?? ground(x, y) + 0.03) + 0.02;
  for (const side of [1, -1]) {
    // The way someone comes to it, and to their right.
    const [ux, uy] = [-side * tx, -side * ty], near = Math.max(...group.map((c) => ((c.x - cx) * tx + (c.y - cy) * ty) * side)) + (equipped ? BARRED_M : WARNED_M) / across + skew;
    /** A place before the crossing: so far from its middle, and to the right of the road's. */
    const spot = (far: number, right: number) => { const p = first.foot ? { x: cx - ux * far, y: cy - uy * far, ux, uy } : net.back(cx, cy, ux, uy, far), x = p.x + p.uy * right, y = p.y - p.ux * right; return { x, y, z: level(x, y), ux: p.ux, uy: p.uy }; };
    // Another track can lie there that has no crossing on the map.
    let back = near;
    while (back < near + 12 && [...(barrier === 3 ? [-half - 1] : []), half + 1].some((right) => { const p = spot(back, right); return apart(p.x, p.y) < CLEAR_M; })) back++;
    /** The nearest one off the road. */
    const beside = (far: number, right: number) => { let p = spot(far, right); for (let m = 0; m < 6 && net.on(p.x, p.y, -1, -0.25); m++) p = spot(far, right + Math.sign(right) * (m + 1) * 0.5); return p; };
    const things = (at: { x: number; y: number; z: number; ux: number; uy: number }) => new Things(into, at, at.ux, at.uy);
    if (first.foot) {
      const it = things(spot(back, half + 0.5));
      it.pole(0.035, 2.5, ZINC); it.board(0, 2.15, 0.62, 0.72, YELLOW);
      ["PARE", "ESCUTE", "E OLHE"].forEach((text, i) => it.text(text, 0, 2.38 - 0.22 * i, 0.12, BLACK));
      if (has("light")) lamps(it, 1.55, gates);
      continue;
    }
    if (!equipped) {
      const it = things(beside(back, half + 0.9));
      it.pole(0.07, 2.3, LIMED); it.cross(0, 2.45, 1.2); if (n > 1) it.cross(0, 2.05, 1.2, true);
      it.sign(0, 1.55);
      continue;
    }
    const stop = spot(back + 0.9, 0.1);
    into.face(line(stop, spot(back + 0.9, half - 0.15), 0.4, stop.ux, stop.uy), "plain", MARKED);
    const post = beside(back + 0.5, half + 1.15), it = things(post);
    it.box(-0.2, 0.2, -0.2, 0.2, -0.3, 0.12, CONCRETE);
    it.pole(0.045, 3.3, ZINC);
    if (has("light")) {
      it.board(0, 2.8, 0.85, 0.66, YELLOW); it.text("PARE", 0, 2.88, 0.2, RED); it.strip(0, 2.62, 0.6, 0.045, RED);
      lamps(it, 2.2, gates);
      it.board(0, 1.65, 0.36, 0.46, YELLOW); it.strip(0, 1.75, 0.24, 0.05, RED); it.strip(0, 1.62, 0.24, 0.03, RED); it.strip(0, 1.55, 0.24, 0.03, RED);
    } else { it.cross(0, 2.75, 1.1); it.sign(0, 2); }
    if (has("bell")) { it.box(-0.09, 0.09, -0.09, 0.09, 3.3, 3.46, GREY); it.box(-0.12, 0.12, -0.03, 0.03, 3.28, 3.5, WHITE); }
    if (!barrier) continue;
    for (const hand of barrier === 3 ? [1, -1] : [1]) {
      const at = beside(back, hand * (half + 0.85)), foot = things(at), reach = Math.hypot(at.x - spot(back, 0).x, at.y - spot(back, 0).y);
      foot.box(-0.3, 0.3, -0.3, 0.3, -0.3, 0.18, CONCRETE); foot.box(-0.17, 0.17, -0.2, 0.2, 0.18, 1.02, GREY); foot.box(-0.21, 0.21, -0.24, 0.24, 1.02, 1.07, ZINC);
      gates.arms.push({ x: at.x - at.ux * 0.27, y: at.y - at.uy * 0.27, z: at.z + 0.92, turn: Math.atan2(at.ux * hand, -at.uy * hand), long: barrier === 2 ? reach + half + 0.2 : reach - 0.15 });
    }
  }
  // White posts keep wheels off the track at the edges of the road.
  if (equipped && !first.foot) for (const side of [1, -1]) for (const hand of [1, -1]) {
    const far = Math.max(...group.map((c) => ((c.x - cx) * tx + (c.y - cy) * ty) * side)) + 2.9 / across + skew, x = cx + tx * side * far + ty * hand * (half + 0.5), y = cy + ty * side * far - tx * hand * (half + 0.5);
    if (!net.on(x, y, -1, 0)) new Things(into, { x, y, z: level(x, y) }, tx, ty).box(-0.08, 0.08, -0.08, 0.08, -0.4, 0.95, WHITE);
  }
  if (equipped) into.standing("solid", () => equipment(group, cx, cy, half, into, ground, free, barrier > 0));
  return gates.arms.length || gates.lamps.length ? gates : null;
}

/** A cabinet, and beside barriers a hut, along the track where nothing else is. */
function equipment(group: Crossing[], cx: number, cy: number, half: number, into: RoadMesh, ground: (x: number, y: number) => number, free: (x: number, y: number) => boolean, hut: boolean): void {
  const [{ rail }] = group, [rx, ry] = [Math.cos(rail), Math.sin(rail)], offs = group.map((c) => (c.x - cx) * ry - (c.y - cy) * rx);
  let cabinet = false;
  for (const along of [half + 4.5, half + 7, half + 10, half + 14]) for (const way of [1, -1]) for (const side of [1, -1]) {
    if (cabinet && !hut) return;
    const off = side > 0 ? Math.max(...offs) + 6 : Math.min(...offs) - 6, x = cx + rx * way * along + ry * off, y = cy + ry * way * along - rx * off, wide = cabinet ? 2.3 : 0.9;
    if (![[0, 0], [-wide, -wide], [wide, -wide], [wide, wide], [-wide, wide]].every(([a, b]) => free(x + a, y + b)) || Math.abs(ground(x + wide, y) - ground(x - wide, y)) + Math.abs(ground(x, y + wide) - ground(x, y - wide)) > 0.9) continue;
    const it = new Things(into, { x, y, z: ground(x, y) }, rx, ry);
    if (!cabinet) {
      it.box(-0.52, 0.52, -0.3, 0.3, -0.4, 0.22, CONCRETE); it.box(-0.48, 0.48, -0.26, 0.26, 0.22, 1.55, WHITE); it.box(-0.53, 0.53, -0.32, 0.32, 1.55, 1.62, GREY);
      cabinet = true;
    } else {
      it.box(-1.7, 1.7, -1.15, 1.15, -0.8, 2.25, WHITE); it.box(-1.85, 1.85, -1.3, 1.3, 2.25, 2.4, CONCRETE);
      for (const s of [-1, 1]) { it.box(-1.3, -0.45, s * 1.155, s * 1.175, 0.02, 1.95, GREY); for (const b of [0.35, 0.75, 1.15]) it.box(b, b + 0.24, s * 1.155, s * 1.165, 1.85, 1.98, DARK); }
      return;
    }
  }
}

/** What lies between the rails of a track and beside them, as wide as the road. */
function panels(c: Crossing, into: RoadMesh, equipped: boolean): void {
  const half = c.wideM / 2 + 0.25, [rx, ry] = [Math.cos(c.rail), Math.sin(c.rail)], [tx, ty] = [Math.cos(c.turn), Math.sin(c.turn)], inner = c.gaugeMm / 2000 - 0.09, outer = c.gaugeMm / 2000 + 0.05, end = 1.68;
  const tint = c.foot || !(equipped || c.surface === "asphalt") || (!equipped && c.wideM < 5) ? TIMBER : RUBBER, wide = tint === TIMBER ? 0.24 : 0.6;
  const at = (along: number, off: number, up: number): Corner => ({ x: c.x + rx * along + ry * off, y: c.y + ry * along - rx * off, z: c.z + c.climb * along + up, a: 0, s: 0 });
  /** Cut off along the edges of the road. */
  const laid = (shape: Corner[]) => [1, -1].reduce((v, s) => clipTo(v, (k) => half - s * ((k.x - c.x) * ty - (k.y - c.y) * tx)), shape);
  const long = half / Math.max(0.35, Math.abs(Math.sin(c.turn - c.rail))) + 3;
  for (const [from, to] of [[-end, -outer], [-inner, inner], [outer, end]]) {
    const rows = Math.max(1, Math.round((to - from) / wide));
    for (let i = 0; i < rows; i++) {
      const a = from + ((to - from) * i) / rows + 0.008, b = from + ((to - from) * (i + 1)) / rows - 0.008, light = 0.92 + 0.04 * ((i * 7 + Math.round((from + 9) * 10)) % 5), own = tint.map((v) => v * light) as unknown as Colour;
      into.face(laid([at(-long, b, 0.004), at(long, b, 0.004), at(long, a, 0.004), at(-long, a, 0.004)]), "plain", own);
    }
    into.face(laid([at(-long, to, -0.03), at(long, to, -0.03), at(long, from, -0.03), at(-long, from, -0.03)]), "plain", DARK);
  }
  // Their ends, down to the ballast.
  for (const s of [-1, 1]) for (const [from, to] of [[-end, -outer], [-inner, inner], [outer, end]]) {
    /** Where the edge of the road is, so far across the track. */
    const edge = (off: number) => { const p = at(0, off, 0), q = (p.x - c.x) * ty - (p.y - c.y) * tx, m = (s * half - q) / (rx * ty - ry * tx || 1e-6); return at(m, off, 0.004); }, [p, q] = [edge(from), edge(to)], low = (v: Corner) => ({ ...v, z: v.z - 0.24 });
    const face = [low(p), low(q), q, p], out = s * ((q.y - p.y) * ty + (q.x - p.x) * tx) > 0;
    into.face(out ? face : face.reverse(), "plain", tint);
  }
}

/** A stripe across the road from one place to another. */
function line(a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }, wide: number, ux: number, uy: number): Corner[] {
  const up = 0.05, c = (p: typeof a, m: number): Corner => ({ x: p.x - ux * m, y: p.y - uy * m, z: p.z + up, a: 0, s: 0 });
  return [c(a, wide), c(b, wide), c(b, 0), c(a, 0)];
}

/** Two red lamps under their hoods, side by side. */
function lamps(it: Things, high: number, gates: Gates): void {
  it.box(-0.4, 0.4, -0.02, 0.02, high - 0.03, high + 0.03, ZINC);
  for (const b of [-0.24, 0.24]) {
    it.box(b - 0.15, b + 0.15, -0.14, 0, high - 0.15, high + 0.15, BLACK);
    it.box(b - 0.13, b + 0.13, -0.36, -0.14, high + 0.09, high + 0.12, BLACK); for (const s of [-1, 1]) it.box(b + s * 0.13 - 0.015, b + s * 0.13 + 0.015, -0.3, -0.14, high - 0.04, high + 0.1, BLACK);
    const { x, y, z } = it.at(b, -0.15, high);
    gates.lamps.push({ x, y, z, turn: it.turn });
  }
}

/** Small things about one place: `right` of it, `ahead` the way someone comes, and up. What faces that someone faces back. */
class Things {
  private readonly into: RoadMesh;
  private readonly o: { x: number; y: number; z: number };
  private readonly ux: number;
  private readonly uy: number;
  constructor(into: RoadMesh, o: { x: number; y: number; z: number }, ux: number, uy: number) { this.into = into; this.o = o; this.ux = ux; this.uy = uy; }
  /** The way it faces. */
  get turn(): number { return Math.atan2(-this.uy, -this.ux); }

  at(right: number, ahead: number, up: number): Corner { return { x: this.o.x + this.uy * right + this.ux * ahead, y: this.o.y - this.ux * right + this.uy * ahead, z: this.o.z + up, a: 0, s: 0 }; }

  box(b0: number, b1: number, f0: number, f1: number, h0: number, h1: number, tint: Colour): void {
    if (f0 > f1) [f0, f1] = [f1, f0];
    const p = (b: number, f: number, h: number) => this.at(b, f, h), face = (...v: Corner[]) => this.into.face(v, "plain", tint);
    face(p(b0, f0, h1), p(b1, f0, h1), p(b1, f1, h1), p(b0, f1, h1));
    face(p(b0, f0, h0), p(b1, f0, h0), p(b1, f0, h1), p(b0, f0, h1)); face(p(b1, f1, h0), p(b0, f1, h0), p(b0, f1, h1), p(b1, f1, h1));
    face(p(b1, f0, h0), p(b1, f1, h0), p(b1, f1, h1), p(b1, f0, h1)); face(p(b0, f1, h0), p(b0, f0, h0), p(b0, f0, h1), p(b0, f1, h1));
  }

  pole(r: number, high: number, tint: Colour): void {
    const n = 6, ring = Array.from({ length: n }, (_, i) => [Math.cos((i / n) * 2 * Math.PI) * r, Math.sin((i / n) * 2 * Math.PI) * r]);
    ring.forEach(([b, f], i) => { const [c, g] = ring[(i + 1) % n]; this.into.face([this.at(b, f, -0.4), this.at(c, g, -0.4), this.at(c, g, high), this.at(b, f, high)], "plain", tint); });
  }

  /** A flat shape that faces whoever comes, a little before the post. Its points go against the clock as they see it. */
  private flat(p: [number, number][], before: number, tint: Colour): void { this.into.face(p.map(([b, h]) => this.at(b, -before, h)), "plain", tint); }

  board(b: number, h: number, wide: number, high: number, tint: Colour): void { this.box(b - wide / 2, b + wide / 2, -0.07, -0.05, h - high / 2, h + high / 2, GREY); this.flat([[b - wide / 2, h - high / 2], [b + wide / 2, h - high / 2], [b + wide / 2, h + high / 2], [b - wide / 2, h + high / 2]], 0.076, tint); }

  strip(b: number, h: number, wide: number, high: number, tint: Colour): void { this.flat([[b - wide / 2, h - high / 2], [b + wide / 2, h - high / 2], [b + wide / 2, h + high / 2], [b - wide / 2, h + high / 2]], 0.088, tint); }

  text(text: string, b: number, h: number, high: number, tint: Colour, before = 0.088): void {
    const k = high / 4, step = 3.1 * k, start = b - (text.length * step - 1.1 * k) / 2, thick = 0.42 * k;
    [...text].forEach((letter, i) => { for (const [x0, y0, x1, y1] of LETTERS[letter] ?? []) {
      const [ax, ay, bx, by] = [start + i * step + x0 * k, h - high / 2 + y0 * k, start + i * step + x1 * k, h - high / 2 + y1 * k], l = Math.hypot(bx - ax, by - ay), dx = ((bx - ax) / l) * thick, dy = ((by - ay) / l) * thick;
      this.flat([[ax - dx + dy, ay - dy - dx], [bx + dx + dy, by + dy - dx], [bx + dx - dy, by + dy + dx], [ax - dx - dy, ay - dy + dx]], before, tint);
    } });
  }

  /** A St Andrew's cross; or, for more than one track, the second under it, which is only its lower half. */
  cross(b: number, h: number, long: number, half = false): void {
    for (const [m, tint, wide, before] of [[long, RED, 0.2, 0.08], [long - 0.1, WHITE, 0.1, 0.094]] as const) for (const s of [-1, 1]) {
      const [dx, dy] = [Math.cos(0.62) * s, Math.sin(0.62)], from = -m / 2, to = half ? 0 : m / 2, w = (wide / 2) * s, p = (u: number, v: number): [number, number] => [b + dx * u - dy * v, h + dy * u + dx * v];
      this.flat([p(from, -w), p(to, -w), p(to, w), p(from, w)].slice() as [number, number][], before + (s > 0 ? 0.004 : 0), tint);
      if (wide === 0.2) this.into.face([p(from, w), p(to, w), p(to, -w), p(from, -w)].map(([u, v]) => this.at(u, -0.07, v)), "plain", GREY);
    }
  }

  /** The red octagon. */
  sign(b: number, h: number): void {
    const ring = (r: number): [number, number][] => Array.from({ length: 8 }, (_, i) => { const a = ((i + 0.5) * Math.PI) / 4; return [b + r * Math.cos(a), h + r * Math.sin(a)]; });
    this.flat(ring(0.36), 0.078, WHITE); this.flat(ring(0.33), 0.086, RED); this.into.face(ring(0.36).reverse().map(([u, v]) => this.at(u, -0.07, v)), "plain", GREY);
    this.text("STOP", b, h, 0.19, WHITE, 0.096);
  }
}
