// SIGNAL POSTS — the signals of the network beside the track, and what each shows.
//
// Their looks are from dated photographs on Wikimedia Commons, named in docs/signalling.md:
// a black board with round ends and a white edge; green over red over yellow; a post in
// black and white bands, 75 cm for a main signal and 30 cm for a distant one; the name on
// a black plate; on the left of the track, or on the right with an arrow to it.
// ASSUMED: every height and distance, and the lamp above the green for the second yellow.

import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

import { painted } from "./world-surfaces.ts";

import type { Traffic } from "../engine/traffic.ts";
import type { Lamp } from "./glow.ts";
import type { Place } from "./ribbon.ts";
import type { SectionTrack } from "./section-track.ts";
import type { NetworkSignals } from "../../schemas/types.js";

type Form = "main" | "station" | "distant" | "order" | "vouga";
type Aspect = ReturnType<Traffic["aspect"]>;

/** Posts are put up this far around the train, and worked out again each time it has gone so far (m). */
const REACH_M = 2800, AGAIN_M = 250;
/** How soon one is looked for again whose track had not come, and what they show is looked at (ms). */
const ASK_MS = 400, LOOK_MS = 200;
/** From the middle of the track to the post, left and then right, and how far on from its place it can stand (m), by which is tried first; and the least from there to any track. */
const BESIDE_M = [2.35, 2.05, -2.35, -2.05], ALONG_M = [0, -4, -8, 5, 10, 15, 25, 40, 60], CLEAR_M = 1.95;
/** How much lower they stand in a tunnel. */
const LOW_M = 2.1;
const PITCH_M = 0.35, FOOT_M = 4.05, LENS_M = 0.21, HOOD_M = 0.2, FACE_X = -0.13;
const BLACK = 0x0b0c0d, WHITE = 0xe9e9e4, GREY = 0x8d9396, LENS = 0x191c1e, RED = 0x9a1a20;
const LIGHT = { green: 0x19f59b, yellow: 0xffb21f, red: 0xff2413, white: 0xfff4e0 };
/** Which of a board's places is lit, from the lowest. */
const LIT: Record<Aspect, [place: number, color: number][]> = { yellow: [[0, LIGHT.yellow]], red: [[1, LIGHT.red]], green: [[2, LIGHT.green]], "double-yellow": [[0, LIGHT.yellow], [3, LIGHT.yellow]] };
const PLACES = { main: 4, station: 4, distant: 3 } as const;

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

/** A board for lamps with its middle at `y`: the edge, the face, and a hooded lens in each of the places from the lowest. */
function board(halfWide: number, tall: number, y: number, lenses: number[]): THREE.BufferGeometry[] {
  const back = tint(new THREE.ExtrudeGeometry(rounded(halfWide, tall), { depth: 0.09, bevelEnabled: false, curveSegments: 14 }).rotateY(-Math.PI / 2).translate(-0.03, y, 0), BLACK);
  return [
    back, facing(rounded(halfWide, tall), FACE_X, y, WHITE), facing(rounded(halfWide - 0.04, tall - 0.08), FACE_X - 0.004, y, BLACK),
    ...lenses.flatMap((at) => [
      tint(new THREE.CircleGeometry(LENS_M / 2, 16).rotateY(-Math.PI / 2).translate(FACE_X - 0.008, at, 0), LENS),
      tint(new THREE.CylinderGeometry(LENS_M / 2 + 0.015, LENS_M / 2 + 0.02, HOOD_M, 14, 1, true, 0, Math.PI * 1.25).rotateX(-Math.PI * 0.625).rotateZ(Math.PI / 2).translate(FACE_X - HOOD_M / 2, at, 0), BLACK),
    ]),
  ];
}

/** Where a place on a board of lamps is, above the rail. */
const lampY = (place: number) => FOOT_M + 0.36 + place * PITCH_M;

function shapeOf(form: Form): THREE.BufferGeometry {
  if (form === "order") {
    // The fixed board at which a train waits for its order.
    const y = 2.2, half = 0.3, square = (u: number, v: number, color: number) => box(0.012, half, half, [-0.09, y + v * half / 2, u * half / 2], color);
    return mergeGeometries([box(0.08, 2.95, 0.08, [0, 0.72, 0], GREY), box(0.02, 0.68, 0.68, [-0.075, y, 0], WHITE),
      square(-1, 1, WHITE), square(1, 1, RED), square(-1, -1, RED), square(1, -1, WHITE)]);
  }
  if (form === "vouga") {
    return mergeGeometries([tint(new THREE.CylinderGeometry(0.07, 0.07, 3.6, 10, 1, true).translate(0, 1.05, 0), GREY),
      box(0.3, 0.62, 0.62, [-0.02, 3.1, 0], BLACK), box(0.22, 0.03, 0.66, [-0.27, 3.42, 0], BLACK)]);
  }
  const places = PLACES[form], tall = places * PITCH_M + 0.36, y = FOOT_M + tall / 2;
  const lenses = Array.from({ length: places }, (_, i) => i).filter((i) => form !== "distant" || i !== 1).map(lampY);
  return mergeGeometries([
    ...post(FOOT_M + 0.1, form === "distant" ? 0.3 : 0.75), ...board(0.31, tall, y, lenses),
    ...(form === "station" ? board(0.2, 0.4001, FOOT_M - 0.24, [FOOT_M - 0.24]) : []),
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
  const root = new THREE.Group(), shapes = new Map<Form, THREE.BufferGeometry>(), meshes = new Map<Form, THREE.InstancedMesh>(), plates = new Map<string, THREE.Mesh>();
  const sections = new Map(plan.sections.map((s) => [s.id, s]));
  /** About where each stands, to look for those near. */
  const about = Float64Array.from(plan.signals.flatMap((g) => {
    const { ends: [ax, ay, bx, by], lengthM } = sections.get(g.section)!, f = g.at / lengthM;
    return [ax + f * (bx - ax), ay + f * (by - ay)];
  }));
  const known = new Map<number, Post>(), plateShape = new THREE.PlaneGeometry(0.62, 0.2).rotateY(-Math.PI / 2), arrow = arrowShape();
  let up: Post[] = [], anchor: Place = { x: 0, y: 0, z: 0 }, wanting = true, againMs = 0, lookMs = 0;

  const formOf = ({ kind, system }: NetworkSignals["signals"][number]): Form => {
    const { block } = plan.systems[system];
    if (kind === "distant") return "distant";
    if (kind === "starting" && block === "telephone") return "order";
    if (kind === "starting" && block === "simplified") return "vouga";
    return kind === "block" ? "main" : "station";
  };

  function find(id: number): Post | null {
    const g = plan.signals[id], foot = footOf(track, g), dark = track.dark(g);
    return foot && { id, form: formOf(g), ...foot, z: foot.z - (dark ? LOW_M : 0), dark, right: foot.left < 0, name: g.name, aspect: null };
  }

  function putUp(nose: Place): void {
    anchor = { ...nose };
    wanting = false;
    up = [];
    for (let id = 0; id < plan.signals.length; id++) {
      if (Math.hypot(about[2 * id] - nose.x, about[2 * id + 1] - nose.y) > REACH_M) { known.delete(id); continue; }
      const post = known.get(id) ?? find(id);
      if (!post) { wanting = true; continue; }
      known.set(id, post);
      up.push(post);
    }
    const all = Map.groupBy(up, (p) => p.form), matrix = new THREE.Matrix4(), turn = new THREE.Quaternion(), axis = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
    for (const mesh of meshes.values()) mesh.count = 0;
    for (const [form, posts] of all) {
      const mesh = meshFor(form, posts.length), dark = mesh.geometry.getAttribute("dark") as THREE.InstancedBufferAttribute;
      posts.forEach((p, i) => {
        mesh.setMatrixAt(i, matrix.compose(new THREE.Vector3(...from(p, anchor)), turn.setFromAxisAngle(axis, p.heading), one));
        dark.setX(i, p.dark);
      });
      mesh.count = posts.length;
      mesh.instanceMatrix.needsUpdate = dark.needsUpdate = true;
    }
    const signs = new Set<string>();
    for (const p of up) for (const text of [p.name, p.right && p.form !== "order" ? "←" : undefined]) if (text) { signs.add(`${p.id} ${text}`); sign(p, text); }
    for (const [key, it] of plates) if (!signs.has(key)) { root.remove(it); drop(it); plates.delete(key); }
  }

  function meshFor(form: Form, count: number): THREE.InstancedMesh {
    const had = meshes.get(form);
    if (had && had.instanceMatrix.count >= count) return had;
    if (had) { root.remove(had); had.dispose(); had.geometry.dispose(); }
    let shape = shapes.get(form);
    if (!shape) shapes.set(form, shape = shapeOf(form));
    const room = Math.max(16, count * 2), geometry = shape.clone();
    for (const name of ["dark", "lamp"]) geometry.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(room), 1));
    const mesh = new THREE.InstancedMesh(geometry, material, room);
    mesh.frustumCulled = false;
    mesh.name = `signals ${form}`;
    meshes.set(form, mesh);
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
        ctx.fillStyle = "#f0f0ec"; ctx.font = "600 60px Helvetica, Arial, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.fillText(text, 128, 44, 240);
      });
      it = new THREE.Mesh(map ? plateShape : arrow, new THREE.MeshStandardMaterial(map ? { map, roughness: 0.6 } : { color: WHITE, roughness: 0.6, side: THREE.DoubleSide }));
      plates.set(key, it);
      root.add(it);
    }
    const [x, y, z] = from(p, anchor), high = text === "←" ? (p.form === "vouga" ? 2.55 : 3.2) : 2.2, out = 0.12;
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
        if (p.form === "order") continue;                        // a board: the order itself comes on the screen
        if (p.form === "vouga") shine(3.1, aspect === "red" ? LIGHT.red : LIGHT.white, 0.5, aspect === "red" ? "level" : "upright", 0.2);
        else for (const [place, color] of LIT[aspect]) shine(lampY(place), color, LENS_M);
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
