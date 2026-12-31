// LIMIT BOARDS — the boards that warn of a lower speed limit, and those where a limit
// begins, beside the track of the train that is driven.
//
// Their looks, side and height are RGS II's, chapters 1 and 4 (docs/signalling.md): a white
// triangle with a black edge, point down, warns; a white square on its point begins a
// limit; on the left, or on the right with an arrow, 2 m or more above the rail. From
// a CNV board on, limits of 100 km/h and more are shown in the cab alone.
// ASSUMED: their size, how far before a limit the warning stands, and that their white
// throws the headlights' light back.

import * as THREE from "three";

import { fillText } from "../unit-models/lettering.ts";
import { footOf } from "./signal-posts.ts";
import { painted } from "./world-surfaces.ts";

import type { ServiceRun } from "../content/timetabled-service.ts";
import type { Place } from "./ribbon.ts";
import type { SectionTrack } from "./section-track.ts";
import type { NetworkSignals } from "../../schemas/types.js";

type Spot = Pick<NetworkSignals["signals"][number], "section" | "at" | "facing">;
export interface LimitBoard {
  kind: "warning" | "start";
  /** What is written on it: the speed, or CNV. */
  says: string;
  /** Metres along the run. */
  posM: number;
  /** Metres to the limit, on a plate above a warning that stands further than 800 m from it. */
  distance: string | null;
  spot: Spot;
  /** Signals near it, which it has to stand clear of. */
  signals: Spot[];
  /** Where that is, straight from end to end of its track. */
  about: [x: number, y: number];
}

const KMH = 3.6;
/** Braking that a warning leaves room for, as distant signals do (m/s²), and the least it stands off (m). */
const BRAKING = 0.5, LEAST_M = 200;
/** How far past the board before it a warning stands at least, and the room it needs before its limit (m). */
const AFTER_M = 20, ROOM_M = 40;
/** RGS II 35.1, and 34.2. */
const FAR_M = 800, CNV_KMH = 100;
/** How far along the track signals are looked for, and what is left between one and a board (m). */
const NEAR_M = 70, APART_M = 3;

/** The boards of one run, in order. A limit that no source has gets none. */
export function boardsOn({ limits, sections }: Pick<ServiceRun, "limits" | "sections">, plan: NetworkSignals): LimitBoard[] {
  const on = new Map(sections.map((s) => [Math.abs(s.id), s])), ends = new Map(plan.sections.map((s) => [s.id, s]));
  const signals = plan.signals.flatMap((g) => { const s = on.get(g.section); return s ? [{ ...g, posM: s.id > 0 ? s.fromM + g.at : s.toM - g.at }] : []; }).sort((a, b) => a.posM - b.posM);
  const convel = (posM: number) => { const g = signals.find((v) => v.posM >= posM) ?? signals.at(-1); return !!g && plan.systems[g.system].protection === "convel"; };

  const out: LimitBoard[] = [];
  function put(kind: LimitBoard["kind"], says: string, posM: number, distance: string | null = null): void {
    const s = sections.find((v) => posM >= v.fromM && posM < v.toM), known = s && ends.get(Math.abs(s.id));
    if (!s || !known) return;
    const spot = { section: known.id, at: s.id > 0 ? posM - s.fromM : s.toM - posM, facing: s.id > 0 ? 1 as const : -1 as const }, [ax, ay, bx, by] = known.ends, f = spot.at / known.lengthM;
    out.push({ kind, says, posM, distance, spot, signals: signals.filter((g) => Math.abs(g.posM - posM) < NEAR_M), about: [ax + f * (bx - ax), ay + f * (by - ay)] });
  }
  let was: number | null = null, last = -Infinity;
  for (const { fromM, kmh, assumed } of limits) {
    if (assumed || kmh === was) continue;
    const inCab = kmh >= CNV_KMH && convel(fromM);
    if (was != null && kmh < was && !inCab) {
      const warnM = Math.max(fromM - Math.max(LEAST_M, ((was / KMH) ** 2 - (kmh / KMH) ** 2) / (2 * BRAKING)), last + AFTER_M), offM = fromM - warnM;
      if (offM >= ROOM_M) put("warning", String(kmh), warnM, offM > FAR_M ? String(Math.round(offM / 10) * 10) : null);
    }
    if (was != null && !(inCab && was >= CNV_KMH)) { put("start", inCab ? "CNV" : String(kmh), fromM); last = fromM; }
    was = kmh;
  }
  return out;
}

/** Where a board stands: as a signal does, and clear of those. Null until its track is known. `room` is false where a train would hit it: it is left out there. */
export function standOf(track: SectionTrack, { spot, signals }: Pick<LimitBoard, "spot" | "signals">): (NonNullable<ReturnType<typeof footOf>> & { room: boolean }) | null {
  const posts = signals.map((g) => footOf(track, g));
  if (posts.includes(null)) return null;
  const foot = footOf(track, spot, (x, y) => (posts.some((p) => Math.hypot(p!.x - x, p!.y - y) < APART_M) ? 0 : track.clearance(x, y, 4)));
  return foot && { ...foot, room: foot.clearM >= TRAIN_M + HALF_M };
}

/** Boards are put up this far around the train, and looked at again each time it has gone so far (m), or so long after one whose track had not come (ms). */
const REACH_M = 1500, AGAIN_M = 200, ASK_MS = 400;
/** Half the widest train there is (m). */
const TRAIN_M = 1.45;
/** The lowest point of a board above the rail, half its width, and how high a triangle of that width is (m). */
const LOW_M = 2, HALF_M = 0.42, TALL_M = 0.74;
/** How much of the headlights' light they throw back at night, from how near in full, and from where not at all (m). */
const SHINE = 0.6, FULL_M = 150, NONE_M = 450;
/** Plates of metres and of the arrow, wide and high (m). */
const PLATE = [0.5, 0.2] as const;
const ARROW = "←", EDGE = "#000", WHITE = "#f4f4f0", FONT = "Helvetica, Arial, sans-serif";

const paper = (text: string) => painted(200, 80, (ctx) => {
  ctx.fillStyle = EDGE; ctx.fillRect(0, 0, 200, 80);
  ctx.fillStyle = WHITE; ctx.fillRect(5, 5, 190, 70);
  ctx.fillStyle = EDGE; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  if (text !== ARROW) { fillText(ctx, `600 60px ${FONT}`, text, 100, 44, 180); return; }
  ctx.beginPath();
  for (const [x, y] of [[30, 40], [80, 14], [80, 31], [170, 31], [170, 49], [80, 49], [80, 66]]) ctx.lineTo(x, y);
  ctx.fill();
});

/** The face of a board, filling a square: its shape cuts out the rest. */
const face = (kind: LimitBoard["kind"], says: string) => painted(256, 256, (ctx) => {
  ctx.fillStyle = EDGE; ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = WHITE;
  ctx.beginPath();
  for (const [x, y] of kind === "warning" ? [[30, 18], [226, 18], [128, 212]] : [[128, 22], [234, 128], [128, 234], [22, 128]]) ctx.lineTo(x, y);
  ctx.fill();
  ctx.fillStyle = EDGE; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  fillText(ctx, `700 ${says.length > 2 ? 76 : 104}px ${FONT}`, says, 128, kind === "warning" ? 78 : 133);
});

/** A flat shape set up to face a train that comes, its picture over the whole of it. */
export function sheet(points: [z: number, y: number][]): THREE.BufferGeometry {
  const g = new THREE.ShapeGeometry(new THREE.Shape(points.map(([z, y]) => new THREE.Vector2(z, y)))), p = g.getAttribute("position"), uv = g.getAttribute("uv");
  g.computeBoundingBox();
  const { min, max } = g.boundingBox!;
  for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) - min.x) / (max.x - min.x), (p.getY(i) - min.y) / (max.y - min.y));
  return g.rotateY(-Math.PI / 2);
}

export interface Signs {
  readonly root: THREE.Group;
  /** Puts up what is near, and hangs all of it where it is as seen from the train's nose. `night` is 0 by day and 1 when it is dark. */
  place(nose: Place, night: number): void;
  dispose(): void;
}

/** What one sign is made with. */
export interface Making {
  it: THREE.Group;
  /** On the left of its track. */
  left: boolean;
  grey: THREE.Material;
  /** A material with a picture that throws the headlights' light back, `key` telling it from every other. */
  face(key: string, paint: () => THREE.Texture): THREE.MeshLambertMaterial;
}

/** Signs that never change, each put up when the train comes near and there is room for it. `shapes` go with them. */
export function createSigns<T extends Pick<LimitBoard, "spot" | "signals" | "about">>(signs: T[], track: SectionTrack, shapes: THREE.BufferGeometry[], make: (sign: T, on: Making) => void): Signs {
  const root = new THREE.Group(), up = new Map<T, { it: THREE.Group; foot: Place; faces: THREE.MeshLambertMaterial[] }>(), pictures = new Map<string, THREE.Texture>();
  const grey = new THREE.MeshStandardMaterial({ color: 0x8d9396, roughness: 0.6, side: THREE.DoubleSide });
  let anchor: Place = { x: Infinity, y: 0, z: 0 }, wanting = false, againMs = 0;

  function build(b: T): { it: THREE.Group; foot: Place; faces: THREE.MeshLambertMaterial[] } | null {
    const foot = standOf(track, b);
    if (!foot) return null;
    const it = new THREE.Group(), faces: THREE.MeshLambertMaterial[] = [];
    if (!foot.room) return { it, foot, faces };
    make(b, {
      it, grey, left: foot.left > 0,
      face(key, paint) {
        if (!pictures.has(key)) pictures.set(key, paint());
        const map = pictures.get(key)!, front = new THREE.MeshLambertMaterial({ map, emissive: 0xffffff, emissiveMap: map });
        faces.push(front);
        return front;
      },
    });
    it.rotation.y = foot.heading;
    return { it, foot, faces };
  }

  function putUp(nose: Place): void {
    anchor = { ...nose };
    wanting = false;
    for (const b of signs) {
      const near = Math.hypot(b.about[0] - nose.x, b.about[1] - nose.y) < REACH_M, one = up.get(b) ?? (near ? build(b) : null);
      if (near && !one) { wanting = true; continue; }
      if (!one) continue;
      if (!near) { takeDown(b); continue; }
      one.it.position.set(one.foot.x - anchor.x, one.foot.z - anchor.z, -(one.foot.y - anchor.y));
      if (!up.has(b)) { up.set(b, one); root.add(one.it); }
    }
  }
  function takeDown(b: T): void {
    const { it, faces } = up.get(b)!;
    root.remove(it);
    for (const m of faces) m.dispose();
    up.delete(b);
  }

  return {
    root,
    place(nose, night) {
      if (!(Math.hypot(nose.x - anchor.x, nose.y - anchor.y) < AGAIN_M) || (wanting && performance.now() > againMs)) { againMs = performance.now() + ASK_MS; putUp(nose); }
      root.position.set(anchor.x - nose.x, anchor.z - nose.z, -(anchor.y - nose.y));
      for (const { foot, faces } of up.values()) for (const m of faces) {
        m.color.setScalar(1 - 0.9 * night);
        m.emissiveIntensity = night * SHINE * (1 - THREE.MathUtils.smoothstep(Math.hypot(foot.x - nose.x, foot.y - nose.y), FULL_M, NONE_M));
      }
    },
    dispose() {
      for (const b of [...up.keys()]) takeDown(b);
      for (const map of pictures.values()) map.dispose();
      for (const shape of shapes) shape.dispose();
      grey.dispose();
    },
  };
}

export function createLimitBoards(boards: LimitBoard[], track: SectionTrack): Signs {
  const [wide, high] = PLATE.map((v) => v / 2), shapes = {
    post: new THREE.CylinderGeometry(0.035, 0.035, 1, 8).translate(0, 0.5, 0),
    warning: sheet([[0, 0], [HALF_M, TALL_M], [-HALF_M, TALL_M]]), start: sheet([[0, 0], [HALF_M, HALF_M], [0, 2 * HALF_M], [-HALF_M, HALF_M]]),
    plate: sheet([[-wide, -high], [wide, -high], [wide, high], [-wide, high]]),
  };
  return createSigns(boards, track, Object.values(shapes), (b, { it, left, grey, face: painted }) => {
    const top = LOW_M + (b.kind === "warning" ? TALL_M : 2 * HALF_M);
    /** A sheet with its picture, and its grey back just behind it. */
    const hang = (shape: THREE.BufferGeometry, y: number, key: string, paint: () => THREE.Texture) => {
      const front = new THREE.Mesh(shape, painted(key, paint)), back = new THREE.Mesh(shape, grey);
      front.position.set(-0.06, y, 0); back.position.set(-0.05, y, 0);
      it.add(front, back);
    };
    const post = new THREE.Mesh(shapes.post, grey);
    post.position.y = -0.75; post.scale.y = 0.75 + top + (b.distance ? 0.2 : -0.1);
    it.add(post);
    hang(shapes[b.kind], LOW_M, `${b.kind} ${b.says}`, () => face(b.kind, b.says));
    if (b.distance) hang(shapes.plate, top + 0.12, b.distance, () => paper(b.distance!));
    if (!left) hang(shapes.plate, LOW_M - 0.14, ARROW, () => paper(ARROW));
  });
}
