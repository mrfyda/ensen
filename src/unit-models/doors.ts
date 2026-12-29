// DOORS — the leaves of a car's doors, as meshes named `door-<side>-<way>…` in a group that
// says in `leafM` how far one goes: each moves out of its opening and then along the side.

import * as THREE from "three";

/** How far a leaf comes out (m), by how much of its way, and how long all of it takes (s). ASSUMED. */
const OUT_M = 0.075, OUT_BY = 0.25, TAKES_S = 2.4;
/** Where a platform is looked for: metres right and left of the middle of the track, and at least so high above the rail. */
const BESIDE_M = 2.1, PLATFORM_M = 0.3;

type Side = "right" | "left";
interface Leaves { group: THREE.Object3D; leaves: { mesh: THREE.Object3D; side: Side; way: number }[]; open: Record<Side, number>; wanted: Record<Side, boolean> }

export class TrainDoors {
  private readonly cars: Leaves[] = [];
  private readonly ground: THREE.Object3D;
  private readonly ray = new THREE.Raycaster();
  private isOpen = false;

  /** `ground` is what platforms are found in. */
  constructor(cars: readonly { object: THREE.Object3D }[], ground: THREE.Object3D) {
    this.ground = ground;
    for (const { object } of cars) object.traverse((group) => {
      if (!group.userData.leafM) return;
      const leaves = group.children.flatMap((mesh) => {
        const [, side, way] = /^door-(right|left)-(ahead|behind)/.exec(mesh.name) ?? [];
        return side ? [{ mesh, side: side as Side, way: way === "ahead" ? 1 : -1 }] : [];
      });
      this.cars.push({ group, leaves, open: { right: 0, left: 0 }, wanted: { right: false, left: false } });
    });
  }

  /** Opens those there is a platform for, or closes all. */
  set(open: boolean): void {
    if (open === this.isOpen) return;
    this.isOpen = open;
    for (const { group, wanted } of this.cars) for (const side of ["right", "left"] as const) wanted[side] = open && this.platformAt(group, side === "right" ? BESIDE_M : -BESIDE_M);
  }

  private platformAt(group: THREE.Object3D, right: number): boolean {
    group.updateWorldMatrix(true, false);
    const middle = group.userData.middleM ?? 0;
    this.ray.set(group.localToWorld(new THREE.Vector3(middle, 2.4, right)), new THREE.Vector3(0, -1, 0));
    this.ray.far = 2.4 - PLATFORM_M;
    return this.ray.intersectObject(this.ground, true).length > 0;
  }

  pass(seconds: number): void {
    for (const { group, leaves, open, wanted } of this.cars) for (const side of ["right", "left"] as const) {
      const to = wanted[side] ? 1 : 0;
      if (open[side] === to) continue;
      open[side] = THREE.MathUtils.clamp(open[side] + (Math.sign(to - open[side]) * seconds) / TAKES_S, 0, 1);
      const eased = THREE.MathUtils.smoothstep(open[side], 0, 1), out = Math.min(1, eased / OUT_BY), along = Math.max(0, (eased - OUT_BY) / (1 - OUT_BY));
      for (const leaf of leaves) if (leaf.side === side) leaf.mesh.position.set(leaf.way * along * group.userData.leafM, 0, (side === "right" ? 1 : -1) * OUT_M * out);
    }
  }
}
