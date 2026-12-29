// DOORS — the leaves of a car's doors, as meshes named `door-<side>-<way>…`: each moves out
// of its opening and then along the side.

import type { Object3D } from "three";

/** How far a leaf comes out, by how much of its way, and how far it goes along in all (m). */
const OUT_M = 0.075, OUT_BY = 0.25;

/** Opens the doors on each side of a car so far, 0 to 1. `along` is how far a leaf goes. */
export function openDoors(car: Object3D, right: number, left: number, along: number): void {
  car.traverse((it) => {
    const [, side, way] = /^door-(right|left)-(ahead|behind)/.exec(it.name) ?? [];
    if (!side) return;
    const open = side === "right" ? right : left, eased = open * open * (3 - 2 * open);
    it.position.x = (way === "ahead" ? 1 : -1) * along * Math.max(0, (eased - OUT_BY) / (1 - OUT_BY));
    it.position.z = (side === "right" ? 1 : -1) * OUT_M * Math.min(1, eased / OUT_BY);
  });
}
