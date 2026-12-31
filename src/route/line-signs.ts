// LINE SIGNS — what stands beside the track in Japan for a Driver, besides the signals: where
// a speed limit begins, where to stand at a platform, and posts of kilometres and of slopes.
//
// Which there are, their looks and where from: docs/signalling-japan.md.
// ASSUMED: every size but the gradient post's, and that they throw the headlights' light back.

import * as THREE from "three";

import { fillText } from "../unit-models/lettering.ts";
import { createSigns, sheet } from "./limit-boards.ts";
import { painted } from "./world-surfaces.ts";

import type { ServiceRun } from "../content/timetabled-service.ts";
import type { LimitBoard, Making, Signs } from "./limit-boards.ts";
import type { SectionTrack } from "./section-track.ts";
import type { NetworkSignals } from "../../schemas/types.js";

export interface LineSign extends Pick<LimitBoard, "spot" | "signals" | "about"> {
  kind: "limit" | "stop" | NonNullable<NetworkSignals["signs"]>[number]["kind"];
  /** The speed; the cars of the train that stands there; the full kilometres; or the slope to come, and the one that a train the other way comes to. */
  says: number[];
  /** Metres along the run; null for what is there whoever comes. */
  posM: number | null;
}

/** How far along the track signals are looked for, which a sign has to stand clear of (m). */
const NEAR_M = 70;

/** The signs that a run comes to, for a train of so many cars. A limit that no source has gets none. */
export function signsOn({ limits, sections, calls }: Pick<ServiceRun, "limits" | "sections" | "calls">, cars: number, plan: NetworkSignals): LineSign[] {
  const known = new Map(plan.sections.map((s) => [s.id, s])), ours = new Set(sections.map((s) => Math.abs(s.id)));
  const sign = (kind: LineSign["kind"], says: number[], spot: LineSign["spot"], posM: number | null): LineSign => {
    const { ends: [ax, ay, bx, by], lengthM } = known.get(spot.section)!, f = spot.at / lengthM;
    return { kind, says, posM, spot, signals: plan.signals.filter((g) => g.section === spot.section && Math.abs(g.at - spot.at) < NEAR_M), about: [ax + f * (bx - ax), ay + f * (by - ay)] };
  };
  const along = (kind: "limit" | "stop", says: number, posM: number): LineSign[] => {
    const s = sections.find((v) => posM >= v.fromM && posM < v.toM);
    return s ? [sign(kind, [says], { section: Math.abs(s.id), at: s.id > 0 ? posM - s.fromM : s.toM - posM, facing: s.id > 0 ? 1 : -1 }, posM)] : [];
  };
  return [
    ...limits.filter((l) => !l.assumed).flatMap((l, i, all) => (i && l.kmh !== all[i - 1].kmh ? along("limit", l.kmh, l.fromM) : [])),
    ...calls.flatMap((c) => along("stop", cars, c.posM)),
    ...(plan.signs ?? []).filter((g) => ours.has(g.section)).map(({ kind, says, section, at, facing }) => sign(kind, says, { section, at, facing }, null)),
  ];
}

const FONT = "Helvetica, Arial, sans-serif", INK = "#111", WHITE = "#f4f4f0";
/** Plates, wide and high, and how high their lower edge is above the rail (m). */
const PLATES = { limit: [0.55, 0.45, 1.9], stop: [0.42, 0.42, 1.7] } as const;
/** Posts, thick and high (m). */
const POSTS = { km: [0.15, 1.2], half: [0.15, 0.9], slope: [0.12, 1.05] } as const;
/** An arm of a gradient post, long and high, how far it leans (rad), and how high the foot of a post is black (m). */
const ARM = [0.6, 0.14] as const, LEAN = Math.PI / 6, FOOT_M = 0.15;

type Paint = (c: CanvasRenderingContext2D) => void;
const say = (c: CanvasRenderingContext2D, size: number, text: string, x: number, y: number, most?: number) => { c.fillStyle = INK; c.textAlign = "center"; c.textBaseline = "middle"; fillText(c, `600 ${size}px ${FONT}`, text, x, y, most); };

const PICTURES: Record<keyof typeof PLATES, (says: number[]) => Paint> = {
  limit: ([kmh]) => (c) => {
    c.fillStyle = INK; c.fillRect(0, 0, 256, 256); c.fillStyle = WHITE; c.fillRect(4, 5, 248, 246);
    say(c, 178, String(kmh), 128, 140, 226);
  },
  stop: ([cars]) => (c) => {
    c.fillStyle = INK; c.fillRect(0, 0, 256, 256); c.fillStyle = WHITE;
    c.beginPath(); for (const [x, y] of [[128, 14], [242, 128], [128, 242], [14, 128]]) c.lineTo(x, y); c.fill();
    say(c, 118, String(cars), 128, 136);
  },
};

/** The face of a distance post: the kilometres one figure under the other, or a half with them small under it. */
const milestone = (kind: "km" | "half", [km]: number[]): Paint => (c) => {
  const foot = (512 * FOOT_M) / POSTS[kind][1];
  c.fillStyle = WHITE; c.fillRect(0, 0, 64, 512); c.fillStyle = INK; c.fillRect(0, 512 - foot, 64, foot);
  if (kind === "km") { [...String(km)].forEach((n, i) => say(c, 84, n, 32, 120 + 100 * i, 58)); return; }
  say(c, 78, "1", 32, 96); c.fillRect(8, 142, 48, 7); say(c, 78, "2", 32, 196);
  say(c, 46, String(km), 32, 330, 56);
};
/** L is for level. */
const figure = (slope: number): Paint => (c) => { c.fillStyle = WHITE; c.fillRect(0, 0, 256, 60); say(c, 54, slope ? String(Math.abs(slope)) : "L", 140, 34); };

export function createLineSigns(signs: LineSign[], track: SectionTrack): Signs {
  const pole = new THREE.CylinderGeometry(0.03, 0.03, 1, 8).translate(0, 0.5, 0), block = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), cap = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4).rotateY(Math.PI / 4).translate(0, 0.5, 0);
  const plate = sheet([[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 1]]), toRight = sheet([[0, -0.5], [1, -0.5], [1, 0.5], [0, 0.5]]), toLeft = sheet([[-1, -0.5], [0, -0.5], [0, 0.5], [-1, 0.5]]);
  const plain = (colour: string) => () => painted(4, 4, (c) => { c.fillStyle = colour; c.fillRect(0, 0, 4, 4); });

  function hang({ it, grey, face }: Making, kind: keyof typeof PLATES, says: number[]): void {
    const [w, h, low] = PLATES[kind], post = new THREE.Mesh(pole, grey);
    post.position.y = -0.75; post.scale.y = 0.75 + low + h - 0.05;
    it.add(post);
    for (const [look, x] of [[face(`${kind} ${says}`, () => painted(256, 256, PICTURES[kind](says))), -0.055], [grey, -0.045]] as const) {
      const part = new THREE.Mesh(plate, look);
      part.scale.set(1, h, w); part.position.set(x, low, 0);
      it.add(part);
    }
  }

  function stand({ it, left, face }: Making, kind: keyof typeof POSTS, says: number[]): void {
    const [thick, high] = POSTS[kind], side = left ? 1 : -1, body = new THREE.Group();
    for (const [shape, colour, y, h] of [[block, WHITE, FOOT_M, high - FOOT_M], [block, INK, -0.75, 0.75 + FOOT_M], [cap, WHITE, high, kind === "slope" ? 0.05 : 0.12]] as const) {
      const part = new THREE.Mesh(shape, face(colour, plain(colour)));
      part.scale.set(thick, h, thick); part.position.y = y;
      body.add(part);
    }
    it.add(body);
    if (kind === "slope") return says.forEach((slope, i) => {
      // Each arm is white for the train that comes to its slope and black behind. Both point away from the track.
      const right = (i === 0) !== left, shape = right ? toRight : toLeft, arm = new THREE.Group(), turned = new THREE.Group(), back = face(INK, plain(INK));
      back.side = THREE.BackSide;
      for (const look of [face(`slope ${slope}`, () => painted(256, 60, figure(slope))), back]) {
        const part = new THREE.Mesh(shape, look);
        part.scale.set(1, ARM[1], ARM[0]);
        arm.add(part);
      }
      arm.position.set(-thick / 2 - 0.01, high - 0.12, 0); arm.rotation.x = (right ? -1 : 1) * Math.sign(slope) * LEAN;
      turned.rotation.y = i * Math.PI; turned.add(arm); it.add(turned);
    });
    // A corner is to the track, so that a train from either side reads one of two faces.
    body.rotation.y = (side * Math.PI) / 4;
    for (const turn of [0, (side * Math.PI) / 2]) {
      const read = new THREE.Mesh(plate, face(`${kind} ${says}`, () => painted(64, 512, milestone(kind, says)))), about = new THREE.Group();
      read.scale.set(1, high, thick); read.position.x = -thick / 2 - 0.003;
      about.rotation.y = turn; about.add(read); body.add(about);
    }
  }

  return createSigns(signs, track, [pole, block, cap, plate, toRight, toLeft], ({ kind, says }, on) => (kind === "limit" || kind === "stop" ? hang(on, kind, says) : stand(on, kind, says)));
}
