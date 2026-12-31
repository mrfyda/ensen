// DOORS — the leaves of a car's doors, as meshes named `door-<side>-<way>…` in a group that
// says in `leafM` how far one goes: each moves out of its opening and then along the side.
// While all of a car's are shut they are drawn as one.

import * as THREE from "three";

import { joinCar } from "./joining.ts";

/** How far a leaf comes out (m), by how much of its way, and how long all of it takes (s). ASSUMED. */
const OUT_M = 0.075, OUT_BY = 0.25, TAKES_S = 2.4;
/** Where a platform is looked for: metres right and left of the middle of the track, and how high above the rail it can be. */
const BESIDE_M = 2.1, HIGH_M = [0.3, 1.5];
/** So much of a frame may go into looking (ms). */
const LOOK_MS = 1.5;

type Side = "right" | "left";
interface Leaves { group: THREE.Object3D; /** All of them shut, and each by itself. */ shut: THREE.Object3D; ajar: THREE.Object3D; leaves: { mesh: THREE.Object3D; side: Side; way: number }[]; open: Record<Side, number>; platform: Record<Side, boolean> }
interface Search { spots: { at: THREE.Vector3; found(): void }[]; left: THREE.Mesh[] }

const LEAF = /^door-(right|left)-(ahead|behind)/;
/** Whether something is part of a door that opens. */
export const isLeaf = (it: THREE.Object3D): boolean => LEAF.test(it.name);

/** Whether something level enough to stand on is at these places, tried on every triangle of a mesh that is no higher or lower than it could be. */
function under(mesh: THREE.Mesh, spots: Search["spots"]): void {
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

export class TrainDoors {
  private readonly cars: Leaves[] = [];
  private readonly ground: THREE.Object3D;
  private isOpen = false;
  private search: Search | null = null;

  /** `ground` is what platforms are found in. */
  constructor(cars: readonly { object: THREE.Object3D }[], ground: THREE.Object3D) {
    this.ground = ground;
    for (const { object } of cars) object.traverse((group) => {
      if (!group.userData.leafM) return;
      const leaves = group.children.flatMap((mesh) => {
        const [, side, way] = LEAF.exec(mesh.name) ?? [];
        return side ? [{ mesh, side: side as Side, way: way === "ahead" ? 1 : -1 }] : [];
      });
      const shut = new THREE.Group().add(...leaves.map(({ mesh }) => mesh.clone())), ajar = new THREE.Group().add(...leaves.map(({ mesh }) => mesh));
      joinCar(shut, () => false);
      group.add(shut, ajar);
      ajar.visible = false;
      this.cars.push({ group, shut, ajar, leaves, open: { right: 0, left: 0 }, platform: { right: false, left: false } });
    });
  }

  /** Opens those there is a platform for, once that is found, or closes all. */
  set(open: boolean): void {
    if (open === this.isOpen || !this.cars.length) return;
    this.isOpen = open;
    this.search = null;
    if (!open) return;
    const left: THREE.Mesh[] = [], spots = this.cars.flatMap(({ group, platform }) => (["right", "left"] as const).map((side) => {
      group.updateWorldMatrix(true, false);
      platform[side] = false;
      return { at: group.localToWorld(new THREE.Vector3(group.userData.middleM, 0, side === "right" ? BESIDE_M : -BESIDE_M)), found: () => { platform[side] = true; } };
    }));
    this.ground.traverse((it) => { if (it instanceof THREE.Mesh && !(it instanceof THREE.InstancedMesh)) left.push(it); });
    this.search = { spots, left };
  }

  pass(seconds: number): void {
    if (this.search) {
      const { left, spots } = this.search;
      for (const from = performance.now(); left.length && performance.now() - from < LOOK_MS;) under(left.pop()!, spots);
      if (!left.length) this.search = null;
    }
    for (const { group, shut, ajar, leaves, open, platform } of this.cars) for (const side of ["right", "left"] as const) {
      const to = this.isOpen && !this.search && platform[side] ? 1 : 0;
      if (open[side] === to) continue;
      open[side] = THREE.MathUtils.clamp(open[side] + (Math.sign(to - open[side]) * seconds) / TAKES_S, 0, 1);
      const eased = THREE.MathUtils.smoothstep(open[side], 0, 1), out = Math.min(1, eased / OUT_BY), along = Math.max(0, (eased - OUT_BY) / (1 - OUT_BY));
      ajar.visible = open.right + open.left > 0;
      shut.visible = !ajar.visible;
      for (const leaf of leaves) if (leaf.side === side) leaf.mesh.position.set(leaf.way * along * group.userData.leafM, 0, (side === "right" ? 1 : -1) * OUT_M * out);
    }
  }
}
