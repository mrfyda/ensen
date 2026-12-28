// Where a drive is heard from, and what else is near: read off the picture, so that the sound is
// always the one of what is seen.

import * as THREE from "three";

import type { Ear, Other, Room } from "../media/sound/scene.ts";
import type { TrainSound } from "../media/sound/train-sound.ts";
import type { OutsideView } from "./outside-view.ts";
import type { Eye } from "./view-3d.ts";

/** How near another train is heard, and how many parts of all of them (m). */
const HEARD_M = 500, PARTS = 8;
/** Of one train. */
const PARTS_EACH = 4;
/** How far ahead the land is looked at, how finely, and how much higher than the rails it stands beside a cutting (m). */
const LOOK_M = 250, STEP_M = 10, WALL_M = 2.2;

const look = new THREE.Vector3();
/** The camera beside the train, from the car it is nearest to, so that a bend does not matter. */
function besideTrain({ camera, cars }: OutsideView["stands"]): Ear {
  let best = Infinity, ear!: Ear;
  camera.getWorldDirection(look);
  for (const { object, behind } of cars) {
    const x = camera.position.x - object.position.x, z = camera.position.z - object.position.z, cos = Math.cos(object.rotation.y), sin = Math.sin(object.rotation.y), along = x * cos - z * sin;
    if (Math.abs(along) >= best) continue;
    best = Math.abs(along);
    ear = { inCab: false, aheadM: along - behind, rightM: x * sin + z * cos, upM: camera.position.y - object.position.y, yaw: Math.atan2(look.x * sin + look.z * cos, look.x * cos - look.z * sin) };
  }
  return ear;
}
const inSeat = ({ seat, yaw }: Eye): Ear => ({ inCab: true, aheadM: -seat.behind, rightM: seat.right, upM: seat.up, yaw: -yaw });

/** A few cars of each train that is near, the first of them with its motors. */
function trainsNear(outside: OutsideView, ear: Ear, audio: TrainSound): Other[] {
  const { camera, cars: [first] } = outside.stands, cos = Math.cos(first.object.rotation.y), sin = Math.sin(first.object.rotation.y), out: Other[] = [];
  // In the cab the scene's origin is the nose; outside, the camera is where the ear is.
  const at = ear.inCab ? { x: 0, y: 0, z: 0 } : camera.position, base = ear.inCab ? { a: 0, r: 0, u: 0 } : { a: ear.aheadM, r: ear.rightM, u: ear.upM };
  for (const { train, unit, awayM, kmh, at: cars } of outside.living?.seen ?? []) {
    audio.expect(unit);
    if (awayM > HEARD_M || out.length >= PARTS) continue;
    const step = Math.max(1, Math.ceil(cars.length / PARTS_EACH)), id = Number(train.replace(/\D/g, "")) * 32;
    for (let i = 0; i < cars.length && out.length < PARTS; i += step) {
      const x = cars[i][0] - at.x, z = cars[i][2] - at.z;
      out.push({ id: id + i, aheadM: base.a + x * cos - z * sin, rightM: base.r + x * sin + z * cos, upM: base.u + cars[i][1] + 0.6 - at.y, velMs: kmh / 3.6, unit, drives: i === 0 });
    }
  }
  return out;
}

export interface Listener {
  /** Told with every picture. */
  tell(audio: TrainSound, now: { posM: number; velMs: number; notch: number; live: boolean }, view: { outside: OutsideView | null; outsideOn: boolean; eye: Eye }): void;
}

/** `rooms`: what is known of the track from the start. Cuttings are found as the land comes into view. */
export function createListener(rooms: Room[]): Listener {
  const known = [...rooms];
  let seenM = -Infinity, open: Room | null = null;
  /** Looks ahead for land that stands over the line on both sides. True if there is more of it. */
  function cuttings(outside: OutsideView, posM: number): boolean {
    const { world } = outside.stands;
    let more = false;
    if (Math.abs(posM + LOOK_M - seenM) > 2 * LOOK_M) { seenM = posM - LOOK_M / 2; open = null; }
    for (; seenM < posM + LOOK_M && outside.readyAt(seenM); seenM += STEP_M) {
      const s = world.line.fromEngine(seenM), { z } = world.line.at(s);
      if (Math.min(world.groundAt(s, -9), world.groundAt(s, 9)) - z <= WALL_M) { open = null; continue; }
      if (open) open.toM = seenM + STEP_M; else known.push(open = { fromM: seenM, toM: seenM + STEP_M, kind: "cutting" });
      more = true;
    }
    return more;
  }
  return {
    tell(audio, now, { outside, outsideOn, eye }) {
      const ear = outside && outsideOn ? besideTrain(outside.stands) : inSeat(eye);
      audio.update({ ...now, ear, others: outside ? trainsNear(outside, ear, audio) : [] });
      if (now.live && outside && cuttings(outside, now.posM)) audio.rooms(known);
    },
  };
}
