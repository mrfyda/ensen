// SUN SHADOWS — what keeps the sun off, near and far: four maps of it, one inside the
// other, from a few metres round the eye to the hills.
//
// Each map stays where it was drawn in the world and goes by with it, and is only drawn
// again when the eye nears its edge, the sun has moved or something in it has: at most
// one a frame, and always on the same grid, so that no edge of a shadow crawls.

import * as THREE from "three";

import { mirrored } from "./layers.ts";

import type { Place } from "./ribbon.ts";

/** Metres from the middle of each map to its edge, its size, and how soft its shadows' edges are (its own pixels). */
const MAPS = [
  { reachM: 13, px: 2048, soft: 1.3 },
  { reachM: 62, px: 2048, soft: 1.1 },
  { reachM: 300, px: 2048, soft: 1 },
  { reachM: 3200, px: 2048, soft: 1 },
] as const;
/** The map that only hills throw shadows in, and houses and trees do not. */
export const HILLS = 3;
/** How far a map's middle may be from where it is wanted before it is drawn again, as a share of its reach. */
const STRAY = 0.16;
/** Radians the sun moves before a map is drawn again. */
const TURN = 0.0006;
/** From how far off something can throw a shadow into each map (m). */
const BACK_M = [220, 320, 900, 6000];

/** Puts every place outside a map that has not been drawn yet. */
const NOWHERE = new THREE.Matrix4().makeScale(0, 0, 0).setPosition(9, 9, 9);

interface Map { light: THREE.DirectionalLight; reachM: number; drawn: THREE.Matrix4; at: Place; middle: THREE.Vector3; way: THREE.Vector3; due: boolean; fresh: boolean; stale: boolean }

export class SunShadows {
  private readonly maps: Map[];
  private readonly right = new THREE.Vector3();
  private readonly up = new THREE.Vector3();
  private readonly want = new THREE.Vector3();
  private readonly shift = new THREE.Matrix4();
  private readonly renderer: THREE.WebGLRenderer;
  private readonly cast: (map: number) => void;

  /** `sun` is the light itself; `cast` is told which map is about to be drawn, to choose what throws shadows in it. */
  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, sun: THREE.DirectionalLight, cast: (map: number) => void) {
    this.renderer = renderer;
    this.cast = cast;
    this.maps = MAPS.map(({ reachM, px, soft }, i) => {
      // The others only carry a map: all the light is the first one's.
      const light = i ? new THREE.DirectionalLight(0x000000, 0) : sun, texel = (2 * reachM) / px;
      light.castShadow = true;
      light.shadow.mapSize.set(px, px);
      light.shadow.autoUpdate = false;
      light.shadow.needsUpdate = true;          // each is made now, or materials would sample a map that is not there
      light.shadow.radius = soft;
      light.shadow.bias = i === HILLS ? -0.0006 : -0.00012;
      light.shadow.normalBias = i === HILLS ? 14 : texel * 1.6;
      scene.add(mirrored(light), light.target);
      return { light, reachM, drawn: new THREE.Matrix4(), at: { x: 0, y: 0, z: 0 }, middle: new THREE.Vector3(), way: new THREE.Vector3(), due: true, fresh: false, stale: true };
    });
  }

  /** Something in the first so many maps has changed, or moves. */
  touch(maps = MAPS.length): void { for (const m of this.maps.slice(0, maps)) m.stale = true; }

  /**
   * Suits the maps to a picture: `nose` is where the scene's origin is in the world, `focus` the place in the scene that shadows
   * should be finest at, `closeM` how far round it, and `way` is towards the sun, if it shines. The first so many maps have something in them that `moves`, and are drawn every time.
   */
  follow(nose: Place, focus: THREE.Vector3, closeM: number, way: THREE.Vector3, shines: boolean, moves: number): void {
    let next = -1, most = 1;
    const reach = (i: number) => (i ? MAPS[i].reachM : Math.max(MAPS[0].reachM, Math.min(MAPS[1].reachM, closeM)));
    for (const [i, m] of this.maps.entries()) {
      if (m.fresh) { m.drawn.copy(m.light.shadow.matrix); m.fresh = false; }
      // In the world, less where it was drawn.
      const reachM = reach(i), off = this.want.set(focus.x + nose.x - m.middle.x, focus.y + nose.z - m.middle.y, focus.z - nose.y - m.middle.z).length() / (STRAY * reachM);
      if (off > 1 / STRAY) m.due = true;
      const need = m.due ? 1e6 - i : Math.max(off, m.way.angleTo(way) / TURN, Math.abs(m.reachM - reachM) / reachM > 0.12 ? 2 : 0, m.stale ? 1 : 0);
      if (i >= moves && need >= most) { most = need; next = i; }
    }
    if (shines) for (let i = 0; i < this.maps.length; i++) if (i < moves || i === next) this.aim(i, reach(i), nose, focus, way);
    const drawn = this.maps.flatMap((m, i) => (m.fresh ? [i] : []));
    this.renderer.shadowMap.autoUpdate = drawn.length > 0;
    if (drawn.length) this.cast(drawn.at(-1)!);
    for (const m of this.maps) {
      if (m.due) m.light.shadow.matrix.copy(NOWHERE);
      else if (!m.fresh) m.light.shadow.matrix.copy(m.drawn).multiply(this.shift.makeTranslation(nose.x - m.at.x, nose.z - m.at.z, m.at.y - nose.y));
    }
  }

  /** Points a map at a place, its grid where it always is in the world. */
  private aim(i: number, reachM: number, nose: Place, focus: THREE.Vector3, way: THREE.Vector3): void {
    const m = this.maps[i], { light } = m, { camera } = light.shadow, texel = (2 * reachM) / MAPS[i].px;
    this.right.set(way.z, 0, -way.x).normalize();
    this.up.crossVectors(way, this.right);
    m.middle.set(focus.x + nose.x, focus.y + nose.z, focus.z - nose.y);
    for (const axis of [this.right, this.up]) { const along = m.middle.dot(axis); m.middle.addScaledVector(axis, Math.round(along / texel) * texel - along); }
    light.target.position.set(m.middle.x - nose.x, m.middle.y - nose.z, m.middle.z + nose.y);
    light.position.copy(light.target.position).addScaledVector(way, BACK_M[i]);
    Object.assign(camera, { left: -reachM, right: reachM, top: reachM, bottom: -reachM, near: 0.5, far: BACK_M[i] * 2 });
    camera.updateProjectionMatrix();
    light.shadow.normalBias = i === HILLS ? 14 : texel * 1.6;
    light.shadow.needsUpdate = true;
    m.way.copy(way); m.at = { x: nose.x, y: nose.y, z: nose.z };
    m.reachM = reachM; m.due = m.stale = false; m.fresh = true;
  }

  dispose(): void { for (const { light } of this.maps) light.shadow.dispose(); }
}

/** How much of the sun reaches a place: 1 is all of it. Each map gives way to the next near its edge. */
export const SUNLIGHT = `
  #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 3
    float sunTap(sampler2DShadow map, vec2 at, float z) { return texture(map, vec3(at, z)); }
    /** Nine taps between the map's pixels, weighed so that they make one smooth slope. */
    float sunSoft(sampler2DShadow map, vec3 at, vec2 size, float soft) {
      vec2 px = soft / size;
      float sum = 4.0 * sunTap(map, at.xy, at.z);
      sum += 2.0 * (sunTap(map, at.xy + vec2(px.x, 0.0), at.z) + sunTap(map, at.xy - vec2(px.x, 0.0), at.z) + sunTap(map, at.xy + vec2(0.0, px.y), at.z) + sunTap(map, at.xy - vec2(0.0, px.y), at.z));
      sum += sunTap(map, at.xy + px, at.z) + sunTap(map, at.xy - px, at.z) + sunTap(map, at.xy + vec2(px.x, -px.y), at.z) + sunTap(map, at.xy + vec2(-px.x, px.y), at.z);
      return sum / 16.0;
    }
    float sunIn(vec3 at) { vec2 out_ = abs(at.xy - 0.5) * 2.0; return at.z < 1.0 ? 1.0 - smoothstep(0.84, 0.97, max(out_.x, out_.y)) : 0.0; }
    float sunlight() {
      float lit = 0.0, left = 1.0, w;
      ${[0, 1, 2].map((i) => `
      vec3 at${i} = vDirectionalShadowCoord[${i}].xyz;
      w = left * sunIn(at${i});
      if (w > 0.0) { at${i}.z += directionalLightShadows[${i}].shadowBias; lit += w * sunSoft(directionalShadowMap[${i}], at${i}, directionalLightShadows[${i}].shadowMapSize, directionalLightShadows[${i}].shadowRadius); left -= w; }`).join("")}
      lit += left;
      vec3 hills = vDirectionalShadowCoord[${HILLS}].xyz;
      w = sunIn(hills);
      if (w > 0.0 && lit > 0.0) { hills.z += directionalLightShadows[${HILLS}].shadowBias; lit *= mix(1.0, sunSoft(directionalShadowMap[${HILLS}], hills, directionalLightShadows[${HILLS}].shadowMapSize, 1.0), w); }
      return lit;
    }
  #else
    float sunlight() { return 1.0; }
  #endif`;
