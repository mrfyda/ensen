// PROTOTYPE - wipe me. Question: is a cab ride with no footage worth driving?
//
// Three variants of what is outside the cab's windscreen, on the existing route
// page, switchable via ?variant= (or keys 1 2 3, or the bar):
//   footage  the Recording, as today
//   land     the real track and ground, nothing on it
//   built    that, plus what OpenStreetMap has beside the line
// In the last two, gradients also act on the train. Buildings without a mapped
// height copy their neighbours: those heights are guesses.

import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

import { Ribbon } from "./ribbon.ts";
import type { CabView } from "./cab-view.ts";
import type { Chunk, Eye, OutsideView } from "./outside-view.ts";
import type { Section } from "./ribbon.ts";

interface Around {
  buildings: { p: number[]; s: number; h: number; over: number; area: number }[];
  trees: [x: number, y: number, s: number, h: number][];
  signals: [x: number, y: number, s: number, heading: number][];
  walls: { p: number[]; h: number }[];
  roads: { p: number[]; w: number; bridge: boolean; z?: [number, number] }[];
  water: { p: number[]; s: number }[];
}
type Variant = "footage" | "land" | "built";
const VARIANTS: [Variant, string][] = [["footage", "Footage"], ["land", "Bare land"], ["built", "Built-up"]];
const CHUNK_M = 200;
// ESTIMATE, for a Unit with no cab modelled: between the two that are, 2.54 and 2.83 m above the rail.
const EYE: Eye = { position: new THREE.Vector3(), yaw: 0, pitch: -0.09, fov: 58, seat: { behind: 1.3, up: 2.7, right: 0 } };

export interface WindscreenPrototype {
  show(inCab: boolean): void;
  /** Whether the modelled world is outside the windscreen, rather than the Recording. */
  world(): boolean;
  /** Rise per metre under the train; 0 while the Recording is shown. */
  gradient(posM: number): number;
  render(posM: number, velMs: number): void;
}

export async function createWindscreenPrototype(o: { dir: string; recording: boolean; cab: CabView | null; outside: OutsideView }): Promise<WindscreenPrototype> {
  const around: Around = await (await fetch(`${o.dir}/prototype-surroundings.json`)).json();
  const { line, trainM } = o.outside.proto;
  const params = new URLSearchParams(location.search);
  let variant = VARIANTS.find(([v]) => v === params.get("variant"))?.[0] ?? "built", inCab = true;
  if (!o.recording && variant === "footage") variant = "built";
  const dressed = new Set<THREE.Group>();
  const build = surroundings(around, o.outside);
  o.outside.proto.dress((key, chunk) => {
    const group = build(key, chunk);
    group.visible = variant === "built";
    dressed.add(group);
    chunk.group.add(group);
  }, pavedNear(around));
  o.outside.canvas.parentElement!.prepend(o.outside.canvas);      // behind the cab

  const bar = document.createElement("div");
  bar.style.cssText = "position:fixed;left:50%;bottom:14px;transform:translateX(-50%);z-index:9;display:flex;gap:6px;align-items:center;padding:7px 10px;border-radius:99px;background:#ffd400;color:#111;font:600 13px ui-monospace,Menlo,monospace;box-shadow:0 4px 18px #0009";
  const note = document.createElement("span"), buttons = VARIANTS.map(([v, name], i) => {
    const b = document.createElement("button");
    b.textContent = `${i + 1} ${name}`;
    b.style.cssText = "border:0;border-radius:99px;padding:6px 12px;font:inherit;cursor:pointer";
    b.onclick = () => { choose(v); b.blur(); };
    b.disabled = v === "footage" && !o.recording;
    b.hidden = b.disabled;
    bar.append(b);
    return b;
  });
  note.style.cssText = "min-width:23ch;padding:0 6px;white-space:pre";
  bar.append(note);
  document.body.append(bar);
  addEventListener("keydown", (e) => { const v = VARIANTS[Number(e.key) - 1]; if (v && (v[0] !== "footage" || o.recording)) choose(v[0]); });

  const world = () => variant !== "footage";
  function choose(v: Variant) {
    variant = v;
    params.set("variant", v);
    history.replaceState(null, "", `?${params}`);
    apply();
  }
  function apply() {
    buttons.forEach((b, i) => { const on = VARIANTS[i][0] === variant; b.style.background = on ? "#111" : "#0001"; b.style.color = on ? "#ffd400" : "#111"; });
    for (const g of dressed) g.visible = variant === "built";
    o.cab?.proto.open(inCab && world());
    o.outside.proto.inCab(inCab);
    if (inCab) o.outside.canvas.style.display = world() ? "block" : "none";
  }
  apply();

  /** Rise per metre under the middle of the train, whose weight is spread along its length. */
  const grade = (posM: number) => {
    const s = line.fromEngine(posM);
    return (line.at(s).z - line.at(s - trainM).z) / trainM;
  };
  let noted = 0;
  return {
    show(on) { inCab = on; apply(); },
    world,
    gradient: (posM) => (world() ? grade(posM) : 0),
    render(posM, velMs) {
      if (o.cab) o.cab.proto.dark = world() ? o.outside.proto.dark(posM) : 0;
      if (world()) o.outside.proto.renderFrom(posM, velMs, o.cab?.proto.eye ?? EYE);
      if (performance.now() - noted > 200) {
        noted = performance.now();
        const g = grade(posM) * 1000;
        note.textContent = `${Math.abs(g).toFixed(0).padStart(2)}‰ ${g > 0.5 ? "up  " : g < -0.5 ? "down" : "flat"} ${line.at(line.fromEngine(posM)).z.toFixed(0).padStart(3)} m${world() ? "" : "  (not felt)"}`;
      }
    },
  };
}

/** Ground within a few metres of a building or street, as towns pave it. A guess: the map says little about it. */
function pavedNear(around: Around): (x: number, y: number) => boolean {
  const CELL = 9, cells = new Set<number>(), key = (i: number, j: number) => (i + 40000) * 100000 + j + 40000;
  const mark = (p: number[], closed: boolean, reach: number) => {
    const n = p.length / 2;
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const j = (i + 1) % n, l = Math.hypot(p[2 * j] - p[2 * i], p[2 * j + 1] - p[2 * i + 1]);
      for (let t = 0; t <= l; t += CELL) {
        const x = Math.round((p[2 * i] + ((p[2 * j] - p[2 * i]) * t) / (l || 1)) / CELL), y = Math.round((p[2 * i + 1] + ((p[2 * j + 1] - p[2 * i + 1]) * t) / (l || 1)) / CELL);
        for (let a = -reach; a <= reach; a++) for (let b = -reach; b <= reach; b++) cells.add(key(x + a, y + b));
      }
    }
  };
  for (const b of around.buildings) mark(b.p, true, 1);
  for (const r of around.roads) if (!r.bridge) mark(r.p, false, 1);
  return (x, y) => cells.has(key(Math.round(x / CELL), Math.round(y / CELL)));
}

function canvasTexture(w: number, h: number, paint: (c: CanvasRenderingContext2D) => void) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  paint(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 16;
  return t;
}

function surroundings(around: Around, outside: OutsideView) {
  const { line } = outside.proto;
  const near = (x: number, y: number, s: number) => line.locate(x, y, line.indexAt(Math.max(0, Math.min(line.length - 1, s))), 90);
  const groundAt = (x: number, y: number, s: number) => { const at = near(x, y, s); return line.groundAt(at.s, at.off); };

  // ── Sort everything into lengths of the line once ──
  const bucket = <T>(items: T[], s: (t: T) => number) => {
    const m = new Map<number, T[]>();
    for (const it of items) { const k = Math.floor(s(it) / CHUNK_M); (m.get(k) ?? m.set(k, []).get(k)!).push(it); }
    return m;
  };
  interface Strip { p: number[]; z: number[]; w: number; bridge: boolean; s: number }
  const resample = (p: number[], step: number) => {
    const out = [p[0], p[1]];
    for (let i = 0; i + 3 < p.length; i += 2) {
      const n = Math.max(1, Math.ceil(Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]) / step));
      for (let k = 1; k <= n; k++) out.push(p[i] + ((p[i + 2] - p[i]) * k) / n, p[i + 1] + ((p[i + 3] - p[i + 1]) * k) / n);
    }
    return out;
  };
  const roads: Strip[] = [], walls: Strip[] = [];
  /** Lay a line on the ground, in pieces that each belong to one length of the railway. */
  function lay(into: Strip[], q: number[], w: number, bridge: boolean, ends?: [number, number]) {
    const p = resample(q, 8), n = p.length / 2;
    let at = line.locate(p[0], p[1]);
    const spots = Array.from({ length: n }, (_, i) => (at = line.locate(p[2 * i], p[2 * i + 1], at.index, 60)));
    let z = spots.map((a) => line.groundAt(a.s, a.off));
    if (bridge) {
      const run = z.map((_, i) => (i ? Math.hypot(p[2 * i] - p[2 * i - 2], p[2 * i + 1] - p[2 * i - 1]) : 0)), total = run.reduce((a, b) => a + b, 0);
      let gone = 0;
      // An end over water is not an abutment, just where the map we fetched stops.
      const [a, b] = ends ?? [z[0], z[n - 1]], [from, to] = a < 0.2 ? [b, b] : b < 0.2 ? [a, a] : [a, b];
      const straight = z.map((_, i) => from + (to - from) * ((gone += run[i]) / total));
      const short = Math.max(0, ...straight.map((h, i) => (Math.abs(spots[i].off) < 12 ? line.at(spots[i].s).z + 7.2 - h : 0)));
      z = straight.map((h) => h + short);
    }
    let piece: Strip | null = null;
    for (let i = 0; i < n; i++) {
      if (Math.abs(spots[i].off) > 470) { piece = null; continue; }
      piece?.p.push(p[2 * i], p[2 * i + 1]); piece?.z.push(z[i]);
      if (!piece || (!bridge && Math.floor(piece.s / CHUNK_M) !== Math.floor(spots[i].s / CHUNK_M))) {
        into.push(piece = { p: [p[2 * i], p[2 * i + 1]], z: [z[i]], w, bridge, s: spots[i].s });
      }
    }
  }
  for (const r of around.roads) lay(roads, r.p, r.w, r.bridge, r.z);
  for (const w of around.walls) lay(walls, w.p, w.h, false);
  const by = {
    buildings: bucket(around.buildings, (b) => b.s), trees: bucket(around.trees, (t) => t[2]), signals: bucket(around.signals, (t) => t[2]),
    roads: bucket(roads, (r) => r.s), walls: bucket(walls, (r) => r.s), water: bucket(around.water, (w) => w.s),
  };

  // ── Materials ──
  const windows = (lit: boolean) => canvasTexture(512, 512, (c) => {
    c.fillStyle = lit ? "#000" : "#fff"; c.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 16; i++) {
      const x = (i % 4) * 128, y = (i >> 2) * 128, on = [6, 13].includes(i);
      if (lit) { if (on) { c.fillStyle = "#c98a3c"; c.fillRect(x + 38, y + 30, 52, 66); } continue; }
      c.fillStyle = "#d9d5cd"; c.fillRect(x, y + 118, 128, 10);
      c.fillStyle = "#c9c4ba"; c.fillRect(x + 32, y + 24, 64, 78);
      const g = c.createLinearGradient(0, y + 28, 0, y + 98); g.addColorStop(0, "#59636d"); g.addColorStop(1, "#2a2f35");
      c.fillStyle = g; c.fillRect(x + 37, y + 29, 54, 68);
      c.fillStyle = "#c9c4ba"; c.fillRect(x + 62, y + 29, 4, 68);
    }
  });
  const M = {
    wall: new THREE.MeshStandardMaterial({ map: windows(false), emissiveMap: windows(true), emissive: 0xffffff, emissiveIntensity: 0.3, vertexColors: true, roughness: 0.92 }),
    roof: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide }),
    road: new THREE.MeshStandardMaterial({ color: 0x7d7a76, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }),
    deck: new THREE.MeshStandardMaterial({ color: 0x8e8a83, roughness: 0.9, side: THREE.DoubleSide }),
    leaf: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true }),
    post: new THREE.MeshStandardMaterial({ color: 0x6d7174, roughness: 0.6, metalness: 0.4 }),
    head: new THREE.MeshStandardMaterial({ color: 0x0c0c0d, roughness: 0.6 }),
    lens: new THREE.MeshStandardMaterial({ color: 0x24282b, roughness: 0.2, metalness: 0.3 }),
    water: new THREE.MeshStandardMaterial({ color: 0x37474f, roughness: 0.12, metalness: 0.2, side: THREE.DoubleSide }),
  };
  const PLASTER = [0xd8cfbf, 0xe3ded3, 0xd9bfa0, 0xcfa98f, 0xc9ccc9, 0xe0d3ae, 0xb9b4ab, 0xd3c4c0].map((c) => new THREE.Color(c));
  const TILE = new THREE.Color(0x9a5b41), FLAT = new THREE.Color(0x77736d);

  const tree = (() => {
    const tint = (g: THREE.BufferGeometry, c: number) => {
      const k = new THREE.Color(c), n = g.getAttribute("position").count, a = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) a.set([k.r, k.g, k.b], i * 3);
      g.setAttribute("color", new THREE.BufferAttribute(a, 3));
      g.deleteAttribute("uv");
      return g.index ? g.toNonIndexed() : g;
    };
    const ball = (r: number, x: number, y: number, z: number, c: number) => {
      const g = new THREE.IcosahedronGeometry(r, 1), p = g.getAttribute("position");
      for (let i = 0; i < p.count; i++) { const k = 0.86 + 0.28 * Math.abs(Math.sin(p.getX(i) * 31 + p.getY(i) * 17 + p.getZ(i) * 23)); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k); }
      return tint(g.translate(x, y, z), c);
    };
    // One metre tall, scaled to each tree's height.
    return mergeGeometries([tint(new THREE.CylinderGeometry(0.02, 0.035, 0.45, 6).translate(0, 0.22, 0), 0x4a4035),
      ball(0.27, 0, 0.7, 0, 0x4d5b3b), ball(0.2, 0.17, 0.55, 0.06, 0x43512f), ball(0.19, -0.13, 0.58, -0.12, 0x586643)]);
  })();

  return (key: number, chunk: Chunk): THREE.Group => {
    const group = new THREE.Group();
    const mesh = (g: THREE.BufferGeometry, m: THREE.Material) => { const it = new THREE.Mesh(g, m); it.receiveShadow = true; group.add(it); };

    const wall = { pos: [] as number[], nor: [] as number[], uv: [] as number[], col: [] as number[] }, roof = { pos: [] as number[], nor: [] as number[], col: [] as number[] };
    for (const [i, b] of (by.buildings.get(key) ?? []).entries()) {
      const pts: THREE.Vector2[] = [];
      for (let k = 0; k < b.p.length; k += 2) pts.push(new THREE.Vector2(b.p[k], b.p[k + 1]));
      if (THREE.ShapeUtils.isClockWise(pts)) pts.reverse();
      const ground = pts.map((v) => groundAt(v.x, v.y, b.s)), low = Math.min(...ground), high = Math.max(...ground);
      // Something the railway runs under starts above the wires; a mapped roof has no walls to the ground.
      const rail = line.at(Math.max(5, Math.min(line.length - 5, b.s))).z;
      const base = (b.over === 2 ? rail + 6.8 : b.over === 1 ? Math.max(high, rail) + 4.4 : low - 0.5) - chunk.z;
      const top = b.over ? base + (b.over === 2 ? Math.max(1.5, b.h - 6.8) : 0.5) : high + b.h - chunk.z;
      const paint = PLASTER[(i * 7 + key * 3) % PLASTER.length], cap = !b.over && b.area < 260 ? TILE : FLAT;
      let along = 0;
      pts.forEach((v, k) => {
        const w = pts[(k + 1) % pts.length], l = v.distanceTo(w), nx = (w.y - v.y) / l, ny = -(w.x - v.x) / l;
        if (l < 0.05) return;
        const [ax, az, bx, bz] = [v.x - chunk.x, -(v.y - chunk.y), w.x - chunk.x, -(w.y - chunk.y)];
        wall.pos.push(ax, base, az, bx, base, bz, bx, top, bz, ax, base, az, bx, top, bz, ax, top, az);
        // Whole windows only: a wall too short for one, or a mere roof, shows plain plaster.
        const n = b.over === 1 || l < 2.5 ? 0 : Math.max(1, Math.round(l / 3)) / 4, floors = Math.max(1, Math.round((top - base) / 3.1)) / 4;
        for (const [u, t] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) { wall.uv.push(n ? u * n : 0.02, n ? t * floors : 0.3); wall.nor.push(nx, 0, -ny); wall.col.push(paint.r, paint.g, paint.b); }
        along += l;
      });
      for (const f of THREE.ShapeUtils.triangulateShape(pts, [])) {
        for (const k of f) { roof.pos.push(pts[k].x - chunk.x, top, -(pts[k].y - chunk.y)); roof.nor.push(0, 1, 0); roof.col.push(cap.r, cap.g, cap.b); }
      }
    }
    const buffer = (d: { pos: number[]; nor: number[]; col: number[]; uv?: number[] }) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(d.pos, 3));
      g.setAttribute("normal", new THREE.Float32BufferAttribute(d.nor, 3));
      g.setAttribute("color", new THREE.Float32BufferAttribute(d.col, 3));
      if (d.uv) g.setAttribute("uv", new THREE.Float32BufferAttribute(d.uv, 2));
      return g;
    };
    if (wall.pos.length) { mesh(buffer(wall), M.wall); mesh(buffer(roof), M.roof); }

    const tar = new Ribbon(chunk), decks = new Ribbon(chunk);
    for (const { p, z, w, bridge } of by.roads.get(key) ?? []) {
      const h = w / 2;
      if (bridge) {
        const box: Section = [[-h - 0.4, -1.1], [-h - 0.4, 1], [-h - 0.15, 1], [-h - 0.15, 0], [h + 0.15, 0], [h + 0.15, 1], [h + 0.4, 1], [h + 0.4, -1.1], [-h - 0.4, -1.1]];
        decks.lay(p, z, box);
      } else tar.lay(p, z, [[-h, 0.12], [h, 0.12]]);
    }
    for (const { p, z, w } of by.walls.get(key) ?? []) decks.lay(p, z, [[-0.12, -1.5], [-0.12, w], [0.12, w], [0.12, -1.5]]);
    mesh(tar.geometry(4), M.road);
    mesh(decks.geometry(4), M.deck);

    const trees = by.trees.get(key) ?? [];
    if (trees.length) {
      const it = new THREE.InstancedMesh(tree, M.leaf, trees.length), d = new THREE.Object3D(), c = new THREE.Color();
      trees.forEach(([x, y, s, h], i) => {
        d.position.set(x - chunk.x, groundAt(x, y, s) - chunk.z - 0.1, -(y - chunk.y));
        d.rotation.y = i * 2.4; d.scale.set(h, h, h); d.updateMatrix();
        it.setMatrixAt(i, d.matrix);
        it.setColorAt(i, c.setHSL(0.24, 0.1, 0.62 + 0.3 * ((i * 0.618) % 1)));
      });
      it.computeBoundingSphere();
      group.add(it);
    }
    for (const { p, s } of by.water.get(key) ?? []) {
      const pts: THREE.Vector2[] = []; let level = Infinity;
      for (let k = 0; k < p.length; k += 2) { pts.push(new THREE.Vector2(p[k] - chunk.x, p[k + 1] - chunk.y)); level = Math.min(level, groundAt(p[k], p[k + 1], s)); }
      mesh(new THREE.ShapeGeometry(new THREE.Shape(pts)).rotateX(-Math.PI / 2).translate(0, level + 0.15 - chunk.z, 0), M.water);
    }
    for (const [x, y, s, heading] of by.signals.get(key) ?? []) {
      // Mapped on the track itself; its post stands to the left, as they do on this line.
      const sx = x - Math.sin(heading) * 2.2, sy = y + Math.cos(heading) * 2.2, rail = line.at(s).z, mast = new THREE.Group();
      const part = (g: THREE.BufferGeometry, m: THREE.Material, px: number, py: number) => { const it = new THREE.Mesh(g, m); it.position.set(px, py, 0); mast.add(it); };
      part(new THREE.CylinderGeometry(0.07, 0.07, 5.2, 10), M.post, 0, 1.75);
      part(new THREE.BoxGeometry(0.12, 1.25, 0.5), M.head, -0.12, 3.9);
      for (const py of [4.25, 3.9, 3.55]) part(new THREE.CylinderGeometry(0.1, 0.1, 0.03, 18).rotateZ(Math.PI / 2), M.lens, -0.19, py);
      mast.position.set(sx - chunk.x, rail - chunk.z, -(sy - chunk.y));
      mast.rotation.y = heading;
      group.add(mast);
    }
    return group;
  };
}
