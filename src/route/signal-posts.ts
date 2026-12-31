// SIGNAL POSTS — the signals of the network beside the track, and what each shows.
//
// Which stands where is signal-forms.ts's. Their looks are RGS II's, 11 and 16 to 22, and
// from dated photographs on Wikimedia Commons, all named in docs/signalling.md: a black
// board with round ends and a white edge, its lowest lamp 4.20 m above the rail; the name
// on a black plate; on the left of the track, or on the right with an arrow to it.
// Japan's have no edge and no arrow, a white back, and a square board for a distant
// (docs/signalling-japan.md). ASSUMED: every other height and distance.

import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

import { isCascais } from "../engine/interlocking.ts";
import { fillText } from "../unit-models/lettering.ts";
import { formsOf, litOf } from "./signal-forms.ts";
import { painted } from "./world-surfaces.ts";

import type { Traffic } from "../engine/traffic.ts";
import type { Lamp } from "./glow.ts";
import type { Place } from "./ribbon.ts";
import type { SectionTrack } from "./section-track.ts";
import type { Form, Head, Lens } from "./signal-forms.ts";
import type { NetworkSignals } from "../../schemas/types.js";

type Aspect = ReturnType<Traffic["aspect"]>;

/** Posts are put up this far around the train, and worked out again each time it has gone so far (m). */
const REACH_M = 2800, AGAIN_M = 250;
/** How soon one is looked for again whose track had not come, and what they show is looked at (ms). */
const ASK_MS = 400, LOOK_MS = 200;
/** From the middle of the track to the post, left and then right, and how far on from its place it can stand (m), by which is tried first; and the least from there to any track. */
const BESIDE_M = [2.35, 2.05, -2.35, -2.05], ALONG_M = [0, -4, -8, 5, 10, 15, 25, 40, 60], CLEAR_M = 1.95;
/** How much lower they stand in a tunnel. */
const LOW_M = 2.1;
const PITCH_M = 0.35, FOOT_M = 3.84, LENS_M = 0.21, HOOD_M = 0.2, FACE_X = -0.13;
const BLACK = 0x0b0c0d, WHITE = 0xe9e9e4, GREY = 0x8d9396, LENS = 0x191c1e, RED = 0x9a1a20, BLUE = 0x1d4fa0;
const LIGHT: Record<Lens | "white" | "orange", number> = { green: 0x19f59b, yellow: 0xffb21f, red: 0xff2413, white: 0xfff4e0, orange: 0xff8a12 };
/** Where the chevron is, above any speed board in front of it; and the board of squares where a train waits for its order with the box above it (m above the rail). */
const CHEVRON_M = 3.5, ORDER_M = 2.2, BOX_M = 3.1;

const tint = (g: THREE.BufferGeometry, color: number): THREE.BufferGeometry => {
  const flat = g.index ? g.toNonIndexed() : g, c = new THREE.Color(color), n = flat.getAttribute("position").count, colors = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) c.toArray(colors, 3 * i);
  flat.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  flat.deleteAttribute("uv");
  return flat;
};
const box = (x: number, y: number, z: number, at: THREE.Vector3Tuple, color: number) => tint(new THREE.BoxGeometry(x, y, z).translate(...at), color);
/** A flat shape set up to face a train that comes. */
const facing = (shape: THREE.Shape, x: number, y: number, color: number) => tint(new THREE.ShapeGeometry(shape, 14).rotateY(-Math.PI / 2).translate(x, y, 0), color);

/** Bands from the foot up. */
function post(toM: number, bandM: number): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  for (let y = -0.75, i = 0; y < toM; y += bandM, i++) {
    const h = Math.min(bandM, toM - y);
    out.push(tint(new THREE.CylinderGeometry(0.07, 0.07, h, 10, 1, true).translate(0, y + h / 2, 0), i % 2 ? WHITE : BLACK));
  }
  return out;
}

const rounded = (halfWide: number, tall: number) => {
  const s = new THREE.Shape(), k = tall / 2 - halfWide;
  s.absarc(0, k, halfWide, 0, Math.PI); s.absarc(0, -k, halfWide, Math.PI, 2 * Math.PI);
  return s;
};

const hooded = (at: number): THREE.BufferGeometry[] => [
  tint(new THREE.CircleGeometry(LENS_M / 2, 16).rotateY(-Math.PI / 2).translate(FACE_X - 0.008, at, 0), LENS),
  tint(new THREE.CylinderGeometry(LENS_M / 2 + 0.015, LENS_M / 2 + 0.02, HOOD_M, 14, 1, true, 0, Math.PI * 1.25).rotateX(-Math.PI * 0.625).rotateZ(Math.PI / 2).translate(FACE_X - HOOD_M / 2, at, 0), BLACK),
];

/** Japan's: black to the edge, white behind, with a grating to stand on under it. */
function japanese({ lenses, japan }: Head, tall: number, y: number): THREE.BufferGeometry[] {
  const [w, h] = [0.31, tall / 2], outline = japan === "main" ? rounded(w, tall) : new THREE.Shape([[-w, -h], [w, -h], [w, h], [-w, h]].map(([u, v]) => new THREE.Vector2(u, v)));
  return [
    pole(y + h + 0.3), box(0.8, 0.04, 0.7, [0.1, FOOT_M - 0.45, 0], GREY), facing(outline, FACE_X, y, BLACK), tint(new THREE.ShapeGeometry(outline, 14).rotateY(Math.PI / 2).translate(FACE_X + 0.01, y, 0), WHITE),
    ...lenses.flatMap((lens, i) => (lens ? hooded(lampY(lenses, i)) : [])),
  ];
}

/** A board for lamps with its middle at `y`: the edge, the face, and a hooded lens in each of the places from the lowest. */
function board(halfWide: number, tall: number, y: number, lenses: number[]): THREE.BufferGeometry[] {
  const back = tint(new THREE.ExtrudeGeometry(rounded(halfWide, tall), { depth: 0.09, bevelEnabled: false, curveSegments: 14 }).rotateY(-Math.PI / 2).translate(-0.03, y, 0), BLACK);
  return [
    back, facing(rounded(halfWide, tall), FACE_X, y, WHITE), facing(rounded(halfWide - 0.04, tall - 0.08), FACE_X - 0.004, y, BLACK),
    ...lenses.flatMap(hooded),
  ];
}

/** Where a lens of a head is above the rail, by its place from the top. */
const lampY = ({ length }: Head["lenses"], place: number) => FOOT_M + 0.36 + (length - 1 - place) * PITCH_M;

const pole = (toM: number) => tint(new THREE.CylinderGeometry(0.07, 0.07, toM + 0.75, 10, 1, true).translate(0, (toM - 0.75) / 2, 0), GREY);

function shapeOf({ head, board: figure, bandM, shunts, plate }: Form): THREE.BufferGeometry {
  if (figure === "chevron") {
    const arm = (side: number) => { const g = new THREE.BoxGeometry(0.012, 0.1, 0.3); g.rotateX(-side * 0.5).translate(-0.09, CHEVRON_M, side * 0.12); return tint(g, RED); };
    return mergeGeometries([pole(CHEVRON_M + 0.3), box(0.02, 0.7, 0.7, [-0.075, CHEVRON_M, 0], WHITE), arm(-1), arm(1)]);
  }
  if (!head) {
    const half = 0.3, square = (u: number, v: number, color: number) => box(0.012, half, half, [-0.09, ORDER_M + v * half / 2, u * half / 2], color);
    return mergeGeometries([pole(BOX_M), box(0.02, 0.68, 0.68, [-0.075, ORDER_M, 0], WHITE), square(-1, 1, RED), square(1, 1, WHITE), square(-1, -1, WHITE), square(1, -1, RED),
      box(0.3, 0.62, 0.62, [-0.02, BOX_M, 0], BLACK), box(0.22, 0.03, 0.66, [-0.27, BOX_M + 0.32, 0], BLACK)]);
  }
  const { lenses, round } = head, tall = lenses.length * PITCH_M + 0.36, y = FOOT_M + tall / 2, belowM = FOOT_M - (shunts ? 0.75 : 0.32);
  if (head.japan) return mergeGeometries(japanese(head, tall, y));
  return mergeGeometries([
    ...(bandM ? post(FOOT_M + 0.1, bandM) : [pole(FOOT_M + 0.1)]), ...board(round ? tall / 2 - 0.0001 : 0.31, tall, y, lenses.map((_, i) => lampY(lenses, i))),
    ...(shunts ? board(0.2, 0.4001, FOOT_M - 0.24, [FOOT_M - 0.24]) : []),
    ...(plate ? [box(0.02, 0.46, 0.34, [-0.09, belowM, 0], BLUE)] : []),
    ...(plate === "P" ? ([[0.32, 0.05, 0, -0.07], [0.05, 0.17, 0.135, 0], [0.05, 0.17, -0.02, 0], [0.2, 0.05, 0.06, 0.08]] as const).map(([h, w, up, right]) => box(0.012, h, w, [-0.103, belowM + up, right], WHITE)) : []),
  ]);
}

interface Post { id: number; form: Form; x: number; y: number; z: number; heading: number; dark: number; right: boolean; name?: string; aspect: Aspect | null }

export interface SignalPosts {
  readonly root: THREE.Group;
  /** Puts up what is near, and hangs all of it where it is as seen from the train's nose. */
  place(nose: Place): void;
  /** Adds the lamps that are lit, about the nose. */
  lamps(traffic: Traffic, nose: Place, into: Lamp[]): void;
  dispose(): void;
}

/** Where the post of a signal stands: beside its place, on the left if it is clear of every track there, and else wherever near by it is, or nearly. Null until its track is known. `clearance` tells the metres from a place to what it must stand clear of. */
export function footOf(track: SectionTrack, { section, at, facing }: Pick<NetworkSignals["signals"][number], "section" | "at" | "facing">, clearance = (x: number, y: number) => track.clearance(x, y, 4)): (Place & { heading: number; left: number; clearM: number }) | null {
  let best: ReturnType<typeof footOf> = null;
  for (const along of ALONG_M) {
    const here = track.at({ section, at: at + facing * along }), on = track.at({ section, at: at + facing * (along + 0.5) });
    if (!here || !on) return null;
    const heading = Math.atan2(on.y - here.y, on.x - here.x);
    for (const left of BESIDE_M) {
      const x = here.x - Math.sin(heading) * left, y = here.y + Math.cos(heading) * left, clearM = clearance(x, y);
      if (clearM > (best?.clearM ?? 0)) best = { x, y, z: here.z, heading, left, clearM };
      if (clearM >= CLEAR_M) return best;
    }
  }
  return best;
}

export function createSignalPosts(plan: NetworkSignals, track: SectionTrack, material: THREE.Material): SignalPosts {
  const root = new THREE.Group(), formAt = formsOf(plan), shapes = new Map<string, THREE.BufferGeometry>(), meshes = new Map<string, THREE.InstancedMesh>(), plates = new Map<string, THREE.Mesh>();
  const sections = new Map(plan.sections.map((s) => [s.id, s]));
  /** About where each stands, to look for those near. */
  const about = Float64Array.from(plan.signals.flatMap((g) => {
    const { ends: [ax, ay, bx, by], lengthM } = sections.get(g.section)!, f = g.at / lengthM;
    return [ax + f * (bx - ax), ay + f * (by - ay)];
  }));
  const known = new Map<number, Post>(), plateShape = new THREE.PlaneGeometry(0.62, 0.2).rotateY(-Math.PI / 2), arrow = arrowShape();
  let up: Post[] = [], anchor: Place = { x: 0, y: 0, z: 0 }, wanting = true, againMs = 0, lookMs = 0;

  const forms = plan.signals.map((_, id) => formAt(id)), cascais = plan.signals.map((g) => isCascais(plan, g));

  function find(id: number, form: Form): Post | null {
    const g = plan.signals[id], foot = footOf(track, g), dark = track.dark(g);
    return foot && { id, form, ...foot, z: foot.z - (dark ? LOW_M : 0), dark, right: foot.left < 0, name: g.name, aspect: null };
  }

  function putUp(nose: Place): void {
    anchor = { ...nose };
    wanting = false;
    up = [];
    for (let id = 0; id < plan.signals.length; id++) {
      const form = forms[id];
      if (!form || Math.hypot(about[2 * id] - nose.x, about[2 * id + 1] - nose.y) > REACH_M) { known.delete(id); continue; }
      const post = known.get(id) ?? find(id, form);
      if (!post) { wanting = true; continue; }
      known.set(id, post);
      up.push(post);
    }
    const all = Map.groupBy(up, (p) => JSON.stringify(p.form)), matrix = new THREE.Matrix4(), turn = new THREE.Quaternion(), axis = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
    for (const mesh of meshes.values()) mesh.count = 0;
    for (const [form, posts] of all) {
      const mesh = meshFor(form, posts[0].form, posts.length), dark = mesh.geometry.getAttribute("dark") as THREE.InstancedBufferAttribute;
      posts.forEach((p, i) => {
        mesh.setMatrixAt(i, matrix.compose(new THREE.Vector3(...from(p, anchor)), turn.setFromAxisAngle(axis, p.heading), one));
        dark.setX(i, p.dark);
      });
      mesh.count = posts.length;
      mesh.instanceMatrix.needsUpdate = dark.needsUpdate = true;
    }
    const signs = new Set<string>();
    for (const p of up) for (const text of [p.name, p.right && !p.form.head?.japan ? "←" : undefined]) if (text) { signs.add(`${p.id} ${text}`); sign(p, text); }
    for (const [key, it] of plates) if (!signs.has(key)) { root.remove(it); drop(it); plates.delete(key); }
  }

  function meshFor(key: string, form: Form, count: number): THREE.InstancedMesh {
    const had = meshes.get(key);
    if (had && had.instanceMatrix.count >= count) return had;
    if (had) { root.remove(had); had.dispose(); had.geometry.dispose(); }
    let shape = shapes.get(key);
    if (!shape) shapes.set(key, shape = shapeOf(form));
    const room = Math.max(16, count * 2), geometry = shape.clone();
    for (const name of ["dark", "lamp"]) geometry.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(room), 1));
    const mesh = new THREE.InstancedMesh(geometry, material, room);
    mesh.frustumCulled = false;
    mesh.name = "signals";
    meshes.set(key, mesh);
    root.add(mesh);
    return mesh;
  }

  const from = (p: Place, o: Place): THREE.Vector3Tuple => [p.x - o.x, p.z - o.z, -(p.y - o.y)];

  /** Its name on a plate, or the arrow to the track it is for where it stands on the right of it. */
  function sign(p: Post, text: string): void {
    const key = `${p.id} ${text}`;
    let it = plates.get(key);
    if (!it) {
      const map = text === "←" ? null : painted(256, 80, (ctx) => {
        ctx.fillStyle = "#0c0d0e"; ctx.fillRect(0, 0, 256, 80);
        ctx.fillStyle = "#f0f0ec"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
        fillText(ctx, "600 60px Helvetica, Arial, sans-serif", text, 128, 44, 240);
      });
      it = new THREE.Mesh(map ? plateShape : arrow, new THREE.MeshStandardMaterial(map ? { map, roughness: 0.6 } : { color: WHITE, roughness: 0.6, side: THREE.DoubleSide }));
      plates.set(key, it);
      root.add(it);
    }
    const [x, y, z] = from(p, anchor), high = text === "←" ? (p.form.head ? 2.75 : 1.7) : 2.2, out = 0.12;
    it.position.set(x - Math.cos(p.heading) * out, y + high, z + Math.sin(p.heading) * out);
    it.rotation.y = p.heading;
  }
  const drop = (it: THREE.Mesh) => { const m = it.material as THREE.MeshStandardMaterial; m.map?.dispose(); m.dispose(); };

  return {
    root,
    place(nose) {
      if (Math.hypot(nose.x - anchor.x, nose.y - anchor.y) > AGAIN_M || (wanting && performance.now() > againMs)) { againMs = performance.now() + ASK_MS; putUp(nose); }
      root.position.set(...from(anchor, nose));
    },
    lamps(traffic, nose, into) {
      const look = performance.now() > lookMs;
      if (look) lookMs = performance.now() + LOOK_MS;
      for (const p of up) {
        if (look || !p.aspect) p.aspect = traffic.aspect(p.id);
        const { aspect } = p, [x, y, z] = from(p, nose), dx = -Math.cos(p.heading), dz = Math.sin(p.heading);
        const shine = (high: number, color: number, sizeM: number, shape?: Lamp["shape"], out = 0.36) => into.push({ x: x + dx * out, y: y + high, z: z + dz * out, dx, dz, color, sizeM, shape });
        const { head, board: figure, plate } = p.form;
        if (figure === "order") shine(BOX_M, aspect === "red" ? LIGHT.red : LIGHT.white, 0.5, aspect === "red" ? "level" : "upright", 0.2);
        if (head) for (const place of litOf(head, aspect, { cascais: cascais[p.id], passable: plate === "blue" }, performance.now())) shine(lampY(head.lenses, place), LIGHT[cascais[p.id] && head.lenses[place] === "yellow" ? "orange" : head.lenses[place]!], LENS_M);
      }
    },
    dispose() {
      for (const it of plates.values()) drop(it);
      for (const mesh of meshes.values()) { mesh.dispose(); mesh.geometry.dispose(); }
      for (const shape of shapes.values()) shape.dispose();
      plateShape.dispose(); arrow.dispose();
    },
  };
}

/** An arrow to the left of whoever comes. */
function arrowShape(): THREE.BufferGeometry {
  const s = new THREE.Shape([[-0.22, 0], [-0.08, 0.1], [-0.08, 0.035], [0.2, 0.035], [0.2, -0.035], [-0.08, -0.035], [-0.08, -0.1]].map(([x, y]) => new THREE.Vector2(x, y)));
  return new THREE.ShapeGeometry(s).rotateY(-Math.PI / 2);
}
