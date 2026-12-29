// SUN SHADOWS — what keeps the sun off, near and far: four maps of it, one inside the
// other, from a few metres round the eye to the hills.
//
// Each map stays where it was drawn in the world and goes by with it, and is only drawn
// again when the eye nears its edge, the sun has moved or something in it has: at most
// one a frame, and always on the same grid, so that no edge of a shadow crawls.
//
// All four lie in one picture, a quarter each: every picture that a material reads
// costs time for each thing drawn with it.

import * as THREE from "three";

import { mirrored, seesTrains } from "./layers.ts";

import type { Place } from "./ribbon.ts";

/** Metres from the middle of each map to its edge, from how far off something can throw a shadow into it, and how far off its face a surface looks for the sun (pixels). */
const MAPS = [
  { reachM: 16, backM: 220, off: 1.6 },
  { reachM: 62, backM: 320, off: 1.6 },
  { reachM: 300, backM: 900, off: 1.6 },
  { reachM: 3200, backM: 6000, off: 4.5 },
] as const;
/** The map that only hills throw shadows in, and houses and trees do not. */
export const HILLS = 3;
const MAP_PX = 2048;
/** So many maps are drawn every time while other trains move near. */
export const OFTEN = 2;
/** How far a map's middle may be from where it is wanted before it is drawn again, as a share of its reach. */
const STRAY = 0.24;
/** Radians the sun moves before a map is drawn again. */
const TURN = 0.0006;
/** Puts every place outside a map that has not been drawn yet. */
const NOWHERE = new THREE.Matrix4().makeScale(0, 0, 0).setPosition(9, 9, 9);

interface Map { reachM: number; drawn: THREE.Matrix4; nose: Place; middle: THREE.Vector3; way: THREE.Vector3; due: boolean; stale: boolean }

/** From the scene into each map, whose sides are 0 and 1; how far off its face a surface looks for the sun in it (m), and how far from the eye the first two can reach (m). */
export const sunMaps = { sunAt: { value: MAPS.map(() => NOWHERE.clone()) }, sunOff: { value: MAPS.map(() => 0) }, sunFar: { value: [0, 0] } };

export class SunShadows {
  private readonly maps: Map[] = MAPS.map(({ reachM }) => ({ reachM, drawn: new THREE.Matrix4(), nose: { x: 0, y: 0, z: 0 }, middle: new THREE.Vector3(), way: new THREE.Vector3(), due: true, stale: true }));
  private readonly right = new THREE.Vector3();
  private readonly up = new THREE.Vector3();
  private readonly want = new THREE.Vector3();
  private readonly shift = new THREE.Matrix4();
  /** Sees nothing itself: three.js draws a light's map with the picture of some camera. */
  private readonly blind = new THREE.OrthographicCamera();
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly sun: THREE.DirectionalLight;
  private readonly cast: (map: number) => void;

  /** `cast` is told which map is about to be drawn, to choose what throws shadows in it. */
  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, sun: THREE.DirectionalLight, cast: (map: number) => void) {
    this.renderer = renderer; this.scene = scene; this.sun = sun; this.cast = cast;
    this.blind.position.y = -1e5;
    sun.castShadow = true;
    sun.shadow.mapSize.set(2 * MAP_PX, 2 * MAP_PX);
    sun.shadow.autoUpdate = false;
    // Made with the first picture, or materials would read a map that is not there.
    sun.shadow.needsUpdate = true;
    scene.add(mirrored(sun), sun.target);
  }

  /** Something was built, so many metres round a place in the world; or, without one, all may have changed. */
  touch(x = 0, y = 0, radiusM = Infinity): void { for (const m of this.maps) if (Math.hypot(x - m.middle.x, y + m.middle.z) < radiusM * 1.5 + m.reachM) m.stale = true; }

  /**
   * Suits the maps to a picture: `nose` is where the scene's origin is in the world, `focus` the place in the scene that shadows
   * should be finest at, `closeM` how far round it, `eyeM` how far that is from the eye, and `way` is towards the sun, if it shines. The first so many maps have something in
   * them that `moves`, and are drawn every time. Returns whether one of the others was, which in a `busy` picture waits a little.
   */
  follow(nose: Place, focus: THREE.Vector3, closeM: number, eyeM: number, way: THREE.Vector3, shines: boolean, moves: number, busy = false): boolean {
    let next = -1, most = busy ? 1.2 : 1;
    const reach = (i: number) => (i ? MAPS[i].reachM : Math.max(MAPS[0].reachM, Math.min(MAPS[1].reachM, closeM)));
    for (const [i, m] of this.maps.entries()) {
      // In the world, less where it was drawn.
      const reachM = reach(i), off = this.want.set(focus.x + nose.x - m.middle.x, focus.y + nose.z - m.middle.y, focus.z - nose.y - m.middle.z).length() / (STRAY * reachM);
      if (off > 1 / STRAY) m.due = true;
      const need = m.due ? 1e6 - i : Math.max(off, m.way.angleTo(way) / TURN, Math.abs(m.reachM - reachM) / reachM > 0.12 ? 2 : 0, m.stale ? 1 : 0);
      if (i >= moves && need >= most) { most = need; next = i; }
    }
    if (shines) for (let i = 0; i < this.maps.length; i++) if (i < moves || i === next) this.draw(i, reach(i), nose, focus, way);
    this.renderer.shadowMap.autoUpdate = false;
    // What has no light of its own from here (tunnels.ts) finds no shadow.
    this.sun.shadow.matrix.copy(NOWHERE);
    this.sun.target.position.set(0, 0, 0);
    this.sun.position.copy(way);
    // To a corner of it, from an eye as far from its middle as it may be.
    for (const i of [0, 1]) sunMaps.sunFar.value[i] = this.maps[i].reachM * (Math.SQRT2 * 0.97 + STRAY) + eyeM;
    for (const [i, m] of this.maps.entries()) {
      if (m.due) sunMaps.sunAt.value[i].copy(NOWHERE);
      else sunMaps.sunAt.value[i].copy(m.drawn).multiply(this.shift.makeTranslation(nose.x - m.nose.x, nose.z - m.nose.z, m.nose.y - nose.y));
    }
    return shines && next >= 0;
  }

  /** Draws a map about a place, its grid where it always is in the world. */
  private draw(i: number, reachM: number, nose: Place, focus: THREE.Vector3, way: THREE.Vector3): void {
    const m = this.maps[i], { sun, renderer } = this, { camera, map } = sun.shadow, { backM, off } = MAPS[i], texel = (2 * reachM) / MAP_PX;
    this.right.set(way.z, 0, -way.x).normalize();
    this.up.crossVectors(way, this.right);
    m.middle.set(focus.x + nose.x, focus.y + nose.z, focus.z - nose.y);
    for (const axis of [this.right, this.up]) { const along = m.middle.dot(axis); m.middle.addScaledVector(axis, Math.round(along / texel) * texel - along); }
    sun.target.position.set(m.middle.x - nose.x, m.middle.y - nose.z, m.middle.z + nose.y);
    sun.position.copy(sun.target.position).addScaledVector(way, backM);
    Object.assign(camera, { left: -reachM, right: reachM, top: reachM, bottom: -reachM, near: 0.5, far: backM * 2 });
    camera.updateProjectionMatrix();
    const quarter = [(i % 2) / 2, Math.floor(i / 2) / 2, 0.5, 0.5] as const;
    sun.shadow.getViewport = () => new THREE.Vector4(...quarter);
    // Only its own quarter is wiped.
    if (map) { map.scissorTest = true; map.scissor.set(...quarter).multiplyScalar(2 * MAP_PX); }
    sun.shadow.needsUpdate = true;
    this.cast(i);
    seesTrains(this.blind, i < OFTEN);
    renderer.shadowMap.autoUpdate = true;
    renderer.render(this.scene, this.blind);
    m.drawn.copy(sun.shadow.matrix);
    sunMaps.sunOff.value[i] = texel * off;
    Object.assign(m, { way: m.way.copy(way), nose: { x: nose.x, y: nose.y, z: nose.z }, reachM, due: false, stale: false });
  }

  dispose(): void { this.sun.shadow.dispose(); for (const m of sunMaps.sunAt.value) m.copy(NOWHERE); }
}

/** How much of the sun reaches a place in the scene, on a surface that faces a way: 1 is all of it. Each map gives way to the next near its edge. */
export const SUNLIGHT = `
  uniform mat4 sunAt[${MAPS.length}]; uniform float sunOff[${MAPS.length}]; uniform float sunFar[2];
  #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
    float sunTap(vec2 at, float z) { return texture(directionalShadowMap[0], vec3(at, z)); }
    /** Four taps, each between four of the map's pixels, a pixel and a half apart: a smooth slope three pixels wide. */
    float sunSoft(vec3 at, vec2 quarter) {
      at.xy = (at.xy + quarter) * 0.5;
      const float px = ${(0.83 / (2 * MAP_PX)).toFixed(8)};
      return 0.25 * (sunTap(at.xy + px, at.z) + sunTap(at.xy - px, at.z) + sunTap(at.xy + vec2(px, -px), at.z) + sunTap(at.xy + vec2(-px, px), at.z));
    }
    float sunIn(vec3 at) { vec2 out_ = abs(at.xy - 0.5) * 2.0; return at.z < 1.0 ? 1.0 - smoothstep(0.84, 0.97, max(out_.x, out_.y)) : 0.0; }
    float sunlight(vec3 here, vec3 faces) {
      float lit = 0.0, left = 1.0, w;
      vec3 at;
      // The nearer maps do not reach so far from the eye, wherever they lie.
      float far = distance(here, cameraPosition);
      for (int i = far < sunFar[0] ? 0 : far < sunFar[1] ? 1 : 2; i < ${HILLS}; i++) {
        at = (sunAt[i] * vec4(here + faces * sunOff[i], 1.0)).xyz; w = left * sunIn(at);
        if (w > 0.0) { lit += w * sunSoft(at - vec3(0.0, 0.0, 0.00012), vec2(i & 1, i >> 1)); left -= w; }
        if (left <= 0.0) break;
      }
      lit += left;
      if (lit > 0.0) {
        at = (sunAt[${HILLS}] * vec4(here + faces * sunOff[${HILLS}], 1.0)).xyz; w = sunIn(at);
        if (w > 0.0) lit *= mix(1.0, sunTap((at.xy + 1.0) * 0.5, at.z - 0.0006), w);
      }
      return lit;
    }
  #else
    float sunlight(vec3 here, vec3 faces) { return 1.0; }
  #endif`;
