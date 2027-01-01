// DOORS — the leaves of a car's doors, as meshes named `door-<side>-<way>…` in a group that
// says in `leafM` how far one goes: each moves out of its opening, by `outM` where that is not as usual, and then along the side.
// One that folds instead has a pin in its geometry's `userData.hinge`, as mirrors do, and turns about that.
// While all of a car's are shut they are drawn as one, or with its body (`opensAs`). A group `door-<side>-lamps` is shown while those there are open.

import * as THREE from "three";

import { joinCar } from "./joining.ts";
import { addGlare } from "./lamps.ts";

import type { Hinge } from "./gltf.ts";

/** How far a leaf comes out (m), by how much of its way, and how long all of it takes (s). ASSUMED. */
const OUT_M = 0.075, OUT_BY = 0.25, TAKES_S = 2.4;
/** Where a platform is looked for: metres right and left of the middle of the track, and how high above the rail it can be. */
const BESIDE_M = 2.1, HIGH_M = [0.3, 1.5];
/** What platforms are built of has this name: ballast beside a higher track can be as high and as level. */
export const PLATFORM = "platform";
/** So much of a frame may go into looking (ms). */
const LOOK_MS = 1.5;

/** Of what folds: the pin it turns about, and, if that is on another part, the pin of that one, which turns as far the other way or by `onDeg`. */
export type FoldHinge = Hinge & { onX?: number; onZ?: number; onDeg?: number };

/** Turns something so far (radians) about an upright pin at a place, which has gone `to` another. */
function turnAbout(it: THREE.Object3D, { x, z }: { x: number; z: number }, turn: number, to = { x, z }): void {
  const sin = Math.sin(turn), cos = Math.cos(turn);
  it.rotation.y = turn;
  it.position.set(to.x - x * cos - z * sin, 0, to.z + x * sin - z * cos);
}

/** Folds it out `by` so much of its way. */
export function fold(it: THREE.Object3D, pin: FoldHinge, by: number): void {
  const { x, z, inDeg, outDeg, onX, onZ = z, onDeg } = pin, turn = THREE.MathUtils.degToRad(THREE.MathUtils.lerp(inDeg, outDeg, by));
  const on = onDeg === undefined ? -turn : THREE.MathUtils.degToRad(onDeg * by), sin = Math.sin(on), cos = Math.cos(on);
  turnAbout(it, pin, turn, onX === undefined ? undefined : { x: onX + (x - onX) * cos + (z - onZ) * sin, z: onZ - (x - onX) * sin + (z - onZ) * cos });
}

type Side = "right" | "left";
const SIDES = ["right", "left"] as const;
export type BySide = Record<Side, boolean>;
interface Leaves { group: THREE.Object3D; /** All of them shut, and each by itself. */ shut: THREE.Object3D; ajar: THREE.Object3D; leaves: { mesh: THREE.Object3D; side: Side; way: number }[]; lamps: (THREE.Object3D | undefined)[]; open: Record<Side, number>; platform: BySide }
interface Spot { at: THREE.Vector3; found(): void }

const LEAF = /^door-(right|left)-(ahead|behind)/;
/** What takes the place of a car's body with its doors shut. Not in `userData`: three.js writes that out as text for every copy of a car. */
const ajarOf = new WeakMap<THREE.Object3D, THREE.Object3D>();
/** Of a car whose shut doors are drawn with its body: `shut` goes in the group with `leafM`, and while a door is open `ajar`, its leaves among it, is there instead. */
export function opensAs(shut: THREE.Object3D, ajar: THREE.Object3D): THREE.Object3D { ajarOf.set(shut, ajar); return shut; }
/** Whether something is part of a door that opens. */
export const isLeaf = (it: THREE.Object3D): boolean => LEAF.test(it.name) || ajarOf.has(it);

/** The lamps beside a car's doors on one side, which burn while those are open. */
export function doorLamps(side: Side, lenses: THREE.Mesh[]): THREE.Group {
  const lamps = Object.assign(new THREE.Group().add(...lenses), { name: `door-${side}-lamps` });
  addGlare(lamps);
  joinCar(lamps, () => false);
  lamps.visible = false;
  return lamps;
}

/** Whether something level enough to stand on is at these places, tried on every triangle of a mesh that is no higher or lower than it could be. */
function under(mesh: THREE.Mesh, spots: Spot[]): void {
  const { geometry } = mesh, p = geometry.getAttribute("position");
  if (!(p instanceof THREE.BufferAttribute) || p.normalized) return;
  mesh.updateWorldMatrix(true, false);
  const back = mesh.matrixWorld.clone().invert(), here = spots.map(({ at, found }) => ({ at: at.clone().applyMatrix4(back), found }));
  geometry.boundingBox ?? geometry.computeBoundingBox();
  const box = geometry.boundingBox!.clone(), near = here.filter(({ at }) => at.x > box.min.x && at.x < box.max.x && at.z > box.min.z && at.z < box.max.z && at.y + HIGH_M[1] > box.min.y && at.y + HIGH_M[0] < box.max.y);
  if (!near.length) return;
  const v = p.array, w = p.itemSize, index = geometry.index?.array, n = index ? index.length : p.count;
  const low = Math.min(...near.map(({ at }) => at.y)) + HIGH_M[0], high = Math.max(...near.map(({ at }) => at.y)) + HIGH_M[1];
  for (let i = 0; i < n; i += 3) {
    const a = (index ? index[i] : i) * w, y = v[a + 1];
    if (y < low || y > high) continue;
    const b = (index ? index[i + 1] : i + 1) * w, c = (index ? index[i + 2] : i + 2) * w;
    if (Math.abs(v[b + 1] - y) > 0.2 || Math.abs(v[c + 1] - y) > 0.2) continue;
    for (const { at: { x, z }, found } of near) {
      const u = (v[b] - v[a]) * (z - v[a + 2]) - (v[b + 2] - v[a + 2]) * (x - v[a]), s = (v[c] - v[b]) * (z - v[b + 2]) - (v[c + 2] - v[b + 2]) * (x - v[b]), t = (v[a] - v[c]) * (z - v[c + 2]) - (v[a + 2] - v[c + 2]) * (x - v[c]);
      if ((u >= 0 && s >= 0 && t >= 0) || (u <= 0 && s <= 0 && t <= 0)) found();
    }
  }
}

/** Looks for platforms on either side of places along a train, in a little of the ground each frame. */
export class PlatformSearch {
  private readonly spots: Spot[];
  private readonly left: THREE.Mesh[] = [];

  /** Each place is so many metres along what stands on the rails there, and is told on which sides there is one. */
  constructor(places: { on: THREE.Object3D; x: number; platform: BySide }[], ground: THREE.Object3D) {
    this.spots = places.flatMap(({ on, x, platform }) => SIDES.map((side) => {
      on.updateWorldMatrix(true, false);
      platform[side] = false;
      return { at: on.localToWorld(new THREE.Vector3(x, 0, side === "right" ? BESIDE_M : -BESIDE_M)), found: () => { platform[side] = true; } };
    }));
    ground.traverse((it) => { if (it.name === PLATFORM) this.left.push(it as THREE.Mesh); });
  }

  /** Goes on with it, and says whether that was all. */
  pass(): boolean {
    for (const from = performance.now(); this.left.length && performance.now() - from < LOOK_MS;) under(this.left.pop()!, this.spots);
    return !this.left.length;
  }
}

/** On which side a train stands at a platform: the one where more of its cars do, or both. Each place is so many metres along a car. */
export function platformsBeside(places: { on: THREE.Object3D; x: number }[], ground: THREE.Object3D): BySide {
  const all = places.map((it) => ({ ...it, platform: { right: false, left: false } })), search = new PlatformSearch(all, ground);
  while (!search.pass());
  const [right, left] = SIDES.map((side) => all.filter(({ platform }) => platform[side]).length);
  return { right: right > 0 && right >= left, left: left > 0 && left >= right };
}

export class TrainDoors {
  private readonly cars: Leaves[] = [];
  private readonly ground: THREE.Object3D;
  private isOpen = false;
  private search: PlatformSearch | null = null;

  /** `ground` is what platforms are found in. */
  constructor(cars: readonly { object: THREE.Object3D }[], ground: THREE.Object3D) {
    this.ground = ground;
    for (const { object } of cars) object.traverse((group) => {
      if (!group.userData.leafM) return;
      const own = group.children.find((it) => ajarOf.has(it)), open = own && ajarOf.get(own), leaves = (open ?? group).children.flatMap((mesh) => {
        const [, side, way] = LEAF.exec(mesh.name) ?? [];
        return side ? [{ mesh, side: side as Side, way: way === "ahead" ? 1 : -1 }] : [];
      });
      const shut = own ?? new THREE.Group().add(...leaves.map(({ mesh }) => mesh.clone())), ajar = open ?? new THREE.Group().add(...leaves.map(({ mesh }) => mesh));
      if (open) joinCar(open, isLeaf); else joinCar(shut, () => false);
      group.add(shut, ajar);
      ajar.visible = false;
      const lamps = SIDES.map((side) => group.children.find(({ name }) => name === `door-${side}-lamps`));
      this.cars.push({ group, shut, ajar, leaves, lamps, open: { right: 0, left: 0 }, platform: { right: false, left: false } });
    });
  }

  /** Opens those there is a platform for, once that is found, or closes all. */
  set(open: boolean): void {
    if (open === this.isOpen || !this.cars.length) return;
    this.isOpen = open;
    this.search = open ? new PlatformSearch(this.cars.map(({ group, platform }) => ({ on: group, x: group.userData.middleM, platform })), this.ground) : null;
  }

  pass(seconds: number): void {
    if (this.search?.pass()) this.search = null;
    for (const { group, shut, ajar, leaves, lamps, open, platform } of this.cars) for (const [i, side] of SIDES.entries()) {
      const to = this.isOpen && !this.search && platform[side] ? 1 : 0;
      if (open[side] === to) continue;
      open[side] = THREE.MathUtils.clamp(open[side] + (Math.sign(to - open[side]) * seconds) / TAKES_S, 0, 1);
      const eased = THREE.MathUtils.smoothstep(open[side], 0, 1), out = Math.min(1, eased / OUT_BY), along = Math.max(0, (eased - OUT_BY) / (1 - OUT_BY));
      ajar.visible = open.right + open.left > 0;
      shut.visible = !ajar.visible;
      if (lamps[i]) lamps[i].visible = open[side] > 0;
      for (const { mesh, side: its, way } of leaves) if (its === side) {
        const pin: FoldHinge | undefined = (mesh as THREE.Mesh).geometry?.userData.hinge;
        if (pin) fold(mesh, pin, eased); else mesh.position.set(way * along * group.userData.leafM, 0, (side === "right" ? 1 : -1) * (group.userData.outM ?? OUT_M) * out);
      }
    }
  }
}
