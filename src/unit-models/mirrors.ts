// MIRRORS — those that are out only at stations: meshes named `mirror-<side>`, made as they are
// folded in, whose geometry says in `userData.hinge` about which upright pin they turn. Only the
// cab in use has them out, in every photograph.
//
// Most come out before the train stops, on both sides. Measured on films: 5609 has them out as it
// runs in to Entroncamento, at about 55 km/h and 190 m before it stands; 3579 has them in as it
// leaves Santa Apolónia, at less than 18 km/h. On the 3150 and the 2240 they are still in as a
// train comes to its platform, and then out on that side only: 19723 at Cruz Quebrada, 2279 at Ermesinde.

import * as THREE from "three";

import { PlatformSearch } from "./doors.ts";
import { join, joinCar } from "./joining.ts";

import type { BySide } from "./doors.ts";
import type { Hinge } from "./gltf.ts";
import type { Piece } from "./joining.ts";

/** How near a stop they come out (m), above what speed they go in again (m/s), and how long that takes (s). ASSUMED, by those films. */
const NEAR_M = 250, IN_ABOVE = 10 / 3.6, TAKES_S = 1.2;
/** So far behind the mirror is its platform looked for (m): a train may stand with its nose past the end of it. */
const BACK_M = 6;

/** What a train does about stations. `stopM`: how far it is to the next it stops at, and nought while it stands at one. */
export interface Calling { velMs: number; stopM: number; doorsOpen: boolean }

/** `withDoors`: it is out only while the doors are open, and only where the platform is. */
type MirrorHinge = Hinge & { withDoors?: boolean };
/** Where something turns, if it is a mirror that folds. */
const hingeOf = (it: THREE.Object3D): MirrorHinge | undefined => (it instanceof THREE.Mesh && it.name.startsWith("mirror-") ? it.geometry.userData.hinge : undefined);
export const isMirror = (it: THREE.Object3D): boolean => !!hingeOf(it);

/** One that folds, from pieces that can be drawn as one. */
export function foldingMirror(side: keyof BySide, hinge: MirrorHinge, pieces: Piece[]): THREE.Mesh {
  const [{ geometry, material }] = join(pieces);
  geometry.userData.hinge = hinge;
  return Object.assign(new THREE.Mesh(geometry, material), { name: `mirror-${side}`, castShadow: true, receiveShadow: true });
}

const FOLDED = "mirrors-folded", OUT = "mirrors-out";
/** Has the mirrors of a car that fold drawn as one while all are in. */
export function foldMirrors(car: THREE.Object3D): void {
  const all: THREE.Object3D[] = [];
  car.traverse((it) => { if (isMirror(it)) all.push(it); });
  if (!all.length) return;
  const on = all[0].parent!, folded = Object.assign(new THREE.Group().add(...all.map((it) => Object.assign(it.clone(), { name: "" }))), { name: FOLDED });
  joinCar(folded, () => false);
  on.add(folded, Object.assign(new THREE.Group().add(...all), { name: OUT, visible: false }));
}

export class TrainMirrors {
  private readonly ground: THREE.Object3D;
  private folded: THREE.Object3D | undefined;
  private out: THREE.Object3D | undefined;
  private all: { mesh: THREE.Object3D; hinge: MirrorHinge; side: keyof BySide; /** How far, 0 to 1. Not a number until it is first known. */ out: number }[] = [];
  private calls = false;
  private isOpen = false;
  private readonly platform: BySide = { right: false, left: false };
  private search: PlatformSearch | null = null;

  /** `ground` is what platforms are found in. */
  constructor(ground: THREE.Object3D) { this.ground = ground; }

  /** Those of the car with the cab in use, whenever that is made anew. */
  on(car: THREE.Object3D): void {
    this.all = [];
    this.isOpen = false;
    this.folded = car.getObjectByName(FOLDED);
    this.out = car.getObjectByName(OUT);
    car.traverse((mesh) => {
      const hinge = hingeOf(mesh);
      if (hinge) this.all.push({ mesh, hinge, side: mesh.name.endsWith("right") ? "right" : "left", out: NaN });
    });
  }

  pass(seconds: number, { velMs, stopM, doorsOpen }: Calling): void {
    this.calls = stopM < NEAR_M || (this.calls && velMs < IN_ABOVE);
    if (doorsOpen !== this.isOpen) {
      this.isOpen = doorsOpen;
      const one = this.all.find(({ hinge }) => hinge.withDoors);
      this.search = doorsOpen && one ? new PlatformSearch([{ on: one.mesh.parent!, x: one.hinge.x - BACK_M, platform: this.platform }], this.ground) : null;
    }
    if (this.search?.pass()) this.search = null;
    for (const it of this.all) {
      const to = Number(it.hinge.withDoors ? doorsOpen && this.platform[it.side] : this.calls);
      if (it.out === to) continue;
      it.out = Number.isNaN(it.out) ? to : THREE.MathUtils.clamp(it.out + (Math.sign(to - it.out) * seconds) / TAKES_S, 0, 1);
      const { x, z, inDeg, outDeg } = it.hinge, turn = THREE.MathUtils.degToRad(THREE.MathUtils.lerp(inDeg, outDeg, THREE.MathUtils.smoothstep(it.out, 0, 1))), sin = Math.sin(turn), cos = Math.cos(turn);
      it.mesh.rotation.y = turn;
      it.mesh.position.set(x - x * cos - z * sin, 0, z + x * sin - z * cos);
    }
    if (this.folded && this.out) this.folded.visible = !(this.out.visible = this.all.some(({ out }) => out > 0));
  }
}
