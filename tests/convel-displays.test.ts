// The displays of the train protection panel in the nine cabs that have one: in the glass the cab has for them, and seen from the seat.

import assert from "node:assert/strict";
import fs from "node:fs";
import * as THREE from "three";
import { describe, it } from "vitest";

import { DARK } from "../src/engine/convel.ts";
import { convelDisplays, displaysUnder } from "../src/unit-models/convel-displays.ts";
import { inBlenderTray } from "../src/unit-models/cp-uqe-3500-cab.ts";
import { readCab } from "./cab-sight.ts";
import { loadProfile, paintNothing } from "./helpers.ts";

import type { ConvelPlace } from "../src/unit-models/convel-displays.ts";

paintNothing();
const v = (p: readonly number[]) => new THREE.Vector3(...p as THREE.Vector3Tuple);

/** What the Driver sees at each of them is what lies right behind it. */
function seen(place: ConvelPlace, cab: THREE.Object3D): void {
  cab.updateMatrixWorld(true);
  for (const name of ["main", "next", "over"] as const) {
    const { at, x, y } = place[name], middle = v(at), out = v(x).cross(v(y)).normalize(), ray = new THREE.Raycaster(new THREE.Vector3(), middle.clone().normalize());
    assert.ok(out.dot(middle) < 0, `${name} faces away`);
    const [first] = ray.intersectObject(cab);
    const behindM = (first.distance - middle.length()) * -out.dot(ray.ray.direction);
    assert.ok(behindM > 1e-4 && behindM < 3e-3, `${name}: what is seen there is ${(behindM * 1000).toFixed(1)} mm behind it`);
  }
  const wide = (pane: ConvelPlace["main"]) => 2 * v(pane.x).length(), apart = v(place.main.at).distanceTo(v(place.next.at));
  assert.ok(wide(place.main) > 0.032 && wide(place.main) < 0.039 && wide(place.next) > 0.026 && wide(place.next) < wide(place.main), `${wide(place.main)}, ${wide(place.next)}`);
  // 0.109 m on the unit itself; the 2300's cab made in code has them further apart.
  assert.ok(apart > 0.1 && apart < 0.14, `${apart} m apart`);
}

describe("the displays of the train protection panel", () => {
  it.each(["cp-cpa-4000", "cp-ld-1400", "cp-le-2600", "cp-le-5600", "cp-ume-3400", "cp-uqe-2300", "cp-uqe-3500", "cp-utd-592", "cp-ute-2240"])("are in the glass of the %s's cab made in code", async (id) => {
    const cab = await (await import(`../src/hud-skins/${id}.ts`)).default(loadProfile(id)).cab();
    seen(cab.convel, cab.group);
  });

  it.each(["cp-ute-2240-cab", "cp-uqe-2300-blender-cab", "cp-uqe-3500-cab"])("are in the glass of %s, made in Blender", async (file) => {
    const { shapes, more } = await readCab(fs.readFileSync(`assets/models/${file}.glbz`)), cab = new THREE.Group(), from = (p: readonly number[]) => v(p).sub(v(more.eye)).toArray();
    for (const name of ["room", "parts"]) for (const g of shapes.get(name)!) cab.add(new THREE.Mesh(g));
    cab.position.copy(v(more.eye).negate());
    const { strip } = more.prints;
    seen(strip ? displaysUnder({ at: from(strip.at), x: strip.x, y: strip.y }) : inBlenderTray(), cab);
  });

  it("are not drawn while they are dark, and flash in time", () => {
    const pane = { at: [0, 0, -1] as THREE.Vector3Tuple, x: [0.018, 0, 0] as THREE.Vector3Tuple, y: [0, 0.01, 0] as THREE.Vector3Tuple }, { mesh, show } = convelDisplays({ main: pane, next: pane, over: pane });
    const lit = (panel: Parameters<typeof show>[0], dt = 0) => { show(panel, dt); return mesh.visible; }, flashing = { ...DARK, main: "60", brakesTo: { kmh: 60, distanceM: 500 }, fast: true };
    assert.deepEqual([lit(undefined), lit({ ...DARK, main: "120" }), lit(DARK), lit({ ...DARK, over: true })], [false, true, false, true]);
    assert.deepEqual([0, 0.29, 0.02, 0.28, 0.02].map((dt) => lit(flashing, dt)), [true, true, false, false, true]);
  });
});
