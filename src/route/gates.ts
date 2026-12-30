// GATES — the arms and red lamps of the level crossings in a tile (level-crossings.ts), as one mesh. Arms are down and
// lamps flash while our train comes and until it has passed. ASSUMED: from how far off, how fast an arm turns and how lamps flash.

import * as THREE from "three";

import { shutOut } from "./tunnels.ts";

import type { Gates } from "./level-crossings.ts";

/** Metres before the train that a crossing warns and closes, and how long an arm takes and a lamp stays lit (s). */
const WARNS_M = 1300, CLOSES_M = 1150, TURNS_S = 7, FLASH_S = 0.5;
/** Who comes from further off at once than this (m) finds them as they are then. */
const JUMPED_M = 100;
/** Half the train may still be on it (m). */
const PASSED_M = 220;
const PIECES = 8, UP = 1.45, ARM_M = [0.045, 0.1], LAMP_M = 0.2;
const RED = new THREE.Color(0.5, 0.03, 0.03), WHITE = new THREE.Color(0.75, 0.75, 0.73), UNLIT = new THREE.Color(0.09, 0.012, 0.01), LIT = new THREE.Color(5, 0.35, 0.2);

let look: THREE.MeshStandardMaterial | null = null;
/** What is brighter than 1 in its own colour shines, as red by night, when the eye is wide open, as by day. */
export function gateLook(): THREE.MeshStandardMaterial {
  if (look) return look;
  const m = look = shutOut(new THREE.MeshStandardMaterial({ roughness: 0.7 })), before = m.onBeforeCompile, key = m.customProgramCacheKey();
  m.onBeforeCompile = (shader, renderer) => {
    before.call(m, shader, renderer);
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vFace;").replace("#include <uv_vertex>", "#include <uv_vertex>\nvFace = uv - 0.5;");
    // Lamps are told by their colour, lit or not, from the red and white of arms.
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 vFace;").replace("#include <color_fragment>", "if ((vColor.r > 1.0 || vColor.r < 0.2) && length(vFace) > 0.5) discard;\ndiffuseColor.rgb *= min(vColor.rgb, vec3(1.0));").replace("#include <emissivemap_fragment>", "totalEmissiveRadiance += max(vColor.r - 1.0, 0.0) * vec3(0.3, 0.01, 0.006) / toneMappingExposure;");
  };
  m.customProgramCacheKey = () => `${key} gates`;
  return m;
}

const shape = new THREE.BoxGeometry(1, 1, 1);

/** Everything that moves at the crossings of one tile, about the tile's own place. `s` is how far along our path each is, or null if we do not cross it. */
export class GatesMesh {
  readonly mesh: THREE.InstancedMesh;
  private was = NaN;
  private readonly all: (Gates & { s: number | null; down: number; first: number; flash: number })[];
  private readonly at: { x: number; y: number; z: number };

  constructor(all: (Gates & { s: number | null })[], at: { x: number; y: number; z: number }) {
    let n = 0;
    this.at = at;
    this.all = all.map((g) => { const first = n; n += g.arms.length * PIECES + g.lamps.length; return { ...g, down: NaN, first, flash: -1 }; });
    this.mesh = new THREE.InstancedMesh(shape, gateLook(), n);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(3 * n), 3);
    this.mesh.receiveShadow = true;
  }

  /** For our train's nose `s` along the path, `now` in seconds and `dt` since the last time. */
  follow(s: number, now: number, dt: number): void {
    const jumped = !(Math.abs(s - this.was) < JUMPED_M);
    let moved = false, flashed = false;
    this.was = s;
    for (const g of this.all) {
      const ahead = g.s === null ? Infinity : g.s - s, warned = ahead < WARNS_M && ahead > -PASSED_M, goal = ahead < CLOSES_M && ahead > -PASSED_M ? 1 : 0;
      const down = jumped ? goal : Math.max(0, Math.min(1, g.down + Math.sign(goal - g.down) * Math.min(Math.abs(goal - g.down), dt / TURNS_S)));
      if (down !== g.down) { g.down = down; this.lay(g); moved = true; }
      const flash = warned ? 1 + (Math.floor(now / FLASH_S) % 2) : 0;
      if (flash !== g.flash) { g.flash = flash; g.lamps.forEach((_, i) => this.mesh.setColorAt(g.first + g.arms.length * PIECES + i, flash && i % 2 === flash - 1 ? LIT : UNLIT)); flashed = true; }
    }
    if (moved) { this.mesh.instanceMatrix.needsUpdate = true; this.mesh.computeBoundingSphere(); }
    if (moved || flashed) this.mesh.instanceColor!.needsUpdate = true;
  }

  private lay(g: GatesMesh["all"][number]): void {
    const m = new THREE.Matrix4(), turn = new THREE.Quaternion(), size = new THREE.Vector3(), place = new THREE.Vector3(), e = new THREE.Euler(), ease = g.down * g.down * (3 - 2 * g.down), up = UP * (1 - ease);
    g.arms.forEach((a, k) => {
      const long = a.long / PIECES;
      turn.setFromEuler(e.set(0, a.turn, up, "YXZ"));
      for (let i = 0; i < PIECES; i++) {
        const far = (i + 0.5) * long - 0.25;
        place.set(far * Math.cos(up) * Math.cos(a.turn) + a.x - this.at.x, far * Math.sin(up) + a.z - this.at.z, -far * Math.cos(up) * Math.sin(a.turn) + this.at.y - a.y);
        this.mesh.setMatrixAt(g.first + k * PIECES + i, m.compose(place, turn, size.set(long, ARM_M[1], ARM_M[0])));
        this.mesh.setColorAt(g.first + k * PIECES + i, i % 2 ? WHITE : RED);
      }
    });
    g.lamps.forEach((l, i) => { turn.setFromEuler(e.set(0, l.turn, 0)); this.mesh.setMatrixAt(g.first + g.arms.length * PIECES + i, m.compose(place.set(l.x - this.at.x, l.z - this.at.z, this.at.y - l.y), turn, size.set(0.02, LAMP_M, LAMP_M))); });
  }

  dispose(): void { this.mesh.dispose(); }
}
