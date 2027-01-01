// SUN SHADOWS — what keeps the sun off, near and far: four maps of it, one inside the
// other, from a few metres round the eye to the hills.
//
// Each map stays where it was drawn in the world and goes by with it, and is only drawn
// again when the eye nears its edge, the sun has moved or something in it has: at most
// one a frame, and always on the same grid, so that no edge of a shadow crawls.
//
// While trains move in it a map has to be right in every picture. What stands in it is
// then kept in a second picture. Where the trains were it is laid back from there, and
// they are drawn where they are now: what is not touched costs the card nothing.
//
// All four lie in one picture, a quarter each: every picture that a material reads
// costs time for each thing drawn with it.

import * as THREE from "three";

import { KEPT_LAYER, mirrored, sees } from "./layers.ts";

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
/** So many maps have other trains in them, and follow them while they move near. */
export const OFTEN = 2;
/** How far a map's middle may be from where it is wanted before it is drawn again, as a share of its reach. */
const STRAY = 0.24;
/** Radians the sun moves before a map is drawn again. */
const TURN = 0.0006;
/** Puts every place outside a map that has not been drawn yet. */
const NOWHERE = new THREE.Matrix4().makeScale(0, 0, 0).setPosition(9, 9, 9);

interface Map { reachM: number; drawn: THREE.Matrix4; nose: Place; middle: THREE.Vector3; way: THREE.Vector3; due: boolean; stale: boolean; /** What stands in it is in the second picture as well. */ kept: boolean; /** A box for each car that is drawn in it, in the map's own measure. */ cars: THREE.InstancedMesh }

/** From the scene into each map, whose sides are 0 and 1; how far off its face a surface looks for the sun in it (m), and how far from the eye the first two can reach (m). */
export const sunMaps = { sunAt: { value: MAPS.map(() => NOWHERE.clone()) }, sunOff: { value: MAPS.map(() => 0) }, sunFar: { value: [0, 0] } };

/** So many cars there is room for in a map, more than ever are in one. */
const MOST_CARS = 128;
/** How far beyond its sides a car can lean or open something (m). */
const LEANS_M = 0.8;
const boxes = new WeakMap<THREE.Object3D, THREE.Matrix4>();
/** What makes of a cube of 1 the box that a car throws its shadow from. */
function boxOf(car: THREE.Object3D): THREE.Matrix4 {
  let own = boxes.get(car);
  if (own) return own;
  const all = new THREE.Box3(), box = new THREE.Box3(), back = new THREE.Matrix4(), at = new THREE.Matrix4();
  car.updateWorldMatrix(true, true);
  back.copy(car.matrixWorld).invert();
  car.traverse((it) => { if (it instanceof THREE.Mesh && it.castShadow) { if (!it.geometry.boundingBox) it.geometry.computeBoundingBox(); all.union(box.copy(it.geometry.boundingBox!).applyMatrix4(at.multiplyMatrices(back, it.matrixWorld))); } });
  const size = all.isEmpty() ? new THREE.Vector3() : all.expandByScalar(LEANS_M).getSize(new THREE.Vector3());
  boxes.set(car, own = new THREE.Matrix4().makeScale(size.x, size.y, size.z).setPosition(all.getCenter(new THREE.Vector3())));
  return own;
}

export class SunShadows {
  private readonly cube = new THREE.BoxGeometry();
  /** Lays what is kept over whatever is there. */
  private readonly laid = new THREE.ShaderMaterial({
    uniforms: { still: { value: null as THREE.Texture | null } }, side: THREE.DoubleSide, depthFunc: THREE.AlwaysDepth, colorWrite: false, vertexShader: "void main() { gl_Position = vec4((instanceMatrix * vec4(position, 1.0)).xy * 2.0 - 1.0, 0.0, 1.0); }",
    fragmentShader: "uniform highp sampler2D still; void main() { gl_FragDepth = texelFetch(still, ivec2(gl_FragCoord.xy), 0).r; }",
  });
  private readonly maps: Map[] = MAPS.map(({ reachM }) => ({ reachM, drawn: new THREE.Matrix4(), nose: { x: 0, y: 0, z: 0 }, middle: new THREE.Vector3(), way: new THREE.Vector3(), due: true, stale: true, kept: false, cars: new THREE.InstancedMesh(this.cube, this.laid, MOST_CARS) }));
  private readonly right = new THREE.Vector3();
  private readonly up = new THREE.Vector3();
  private readonly want = new THREE.Vector3();
  private readonly shift = new THREE.Matrix4();
  /** Has nothing in sight: three.js draws a light's map with the picture of some camera. It is far from all trains, which so throw the shadow of their lighter form. */
  private readonly blind = new THREE.OrthographicCamera();
  /** What stands, by itself, each map in its own quarter. Made when it is needed first. */
  private still: THREE.WebGLRenderTarget | null = null;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly sun: THREE.DirectionalLight;
  private readonly cast: (map: number) => void;
  private readonly trains: (others: boolean) => THREE.Object3D[];

  /** `cast` is told which map is about to be drawn, to choose what throws shadows in it, and `trains` gives the cars of the Player's train if it is shown, and those of `others` as well. */
  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, sun: THREE.DirectionalLight, cast: (map: number) => void, trains: (others: boolean) => THREE.Object3D[]) {
    this.renderer = renderer; this.scene = scene; this.sun = sun; this.cast = cast; this.trains = trains;
    this.blind.position.y = -1e5;
    sees(this.blind, true, true, true);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2 * MAP_PX, 2 * MAP_PX);
    sun.shadow.autoUpdate = false;
    // Made with the first picture, or materials would read a map that is not there.
    sun.shadow.needsUpdate = true;
    scene.add(mirrored(sun), sun.target);
    // They are the first that is drawn in a map, as what was added first to the scene.
    for (const { cars } of this.maps) { cars.layers.set(KEPT_LAYER); scene.add(Object.assign(cars, { count: 0, castShadow: true, frustumCulled: false, customDepthMaterial: this.laid })); }
  }

  /** Something was built, so many metres round a place in the world; or, without one, all may have changed. */
  touch(x = 0, y = 0, radiusM = Infinity): void { for (const m of this.maps) if (Math.hypot(x - m.middle.x, y + m.middle.z) < radiusM * 1.5 + m.reachM) m.stale = true; }

  /**
   * Suits the maps to a picture: `nose` is where the scene's origin is in the world, `focus` the place in the scene that shadows
   * should be finest at, `closeM` how far round it, `eyeM` how far that is from the eye, and `way` is towards the sun, if it shines. The first so many maps have trains in
   * them that `move`, and those are drawn every time; `all` draws every map whole. Returns whether what stands was drawn anew in any, which in a `busy` picture waits a little.
   */
  follow(nose: Place, focus: THREE.Vector3, closeM: number, eyeM: number, way: THREE.Vector3, shines: boolean, move: number, all = false, busy = false): boolean {
    let next = -1, most = busy ? 1.2 : 1;
    // One in which trains move cannot wait until it is its turn.
    const apart = (i: number) => i < move && !all, now = (i: number) => apart(i) && (this.maps[i].due || !this.maps[i].kept);
    const reach = (i: number) => (i ? MAPS[i].reachM : Math.max(MAPS[0].reachM, Math.min(MAPS[1].reachM, closeM)));
    for (const [i, m] of this.maps.entries()) {
      // In the world, less where it was drawn.
      const reachM = reach(i), off = this.want.set(focus.x + nose.x - m.middle.x, focus.y + nose.z - m.middle.y, focus.z - nose.y - m.middle.z).length() / (STRAY * reachM);
      if (off > 1 / STRAY) m.due = true;
      const need = m.due ? 1e6 - i : Math.max(off, m.way.angleTo(way) / TURN, Math.abs(m.reachM - reachM) / reachM > 0.12 ? 2 : 0, m.stale ? 1 : 0);
      if (!now(i) && need >= most) { most = need; next = i; }
    }
    let anew = false;
    if (shines) for (let i = 0; i < this.maps.length; i++) {
      if (all || i === next || now(i)) { this.lay(i, reach(i), nose, focus, way); this.draw(i, nose, apart(i) ? "stands" : "all"); anew = true; }
      if (apart(i)) this.move(i, nose);
    }
    this.renderer.shadowMap.autoUpdate = false;
    // What has no light of its own from here (tunnels.ts) finds no shadow.
    this.sun.shadow.matrix.copy(NOWHERE);
    this.sun.target.position.set(0, 0, 0);
    this.sun.position.copy(way);
    // To a corner of it, from an eye as far from its middle as it may be.
    for (const i of [0, 1]) sunMaps.sunFar.value[i] = this.maps[i].reachM * (Math.SQRT2 * 0.97 + STRAY) + eyeM;
    for (const [i, m] of this.maps.entries()) {
      if (m.due) sunMaps.sunAt.value[i].copy(NOWHERE);
      else this.into(m, nose, sunMaps.sunAt.value[i]);
    }
    return anew;
  }

  /** From the scene, with its origin there, into a map. */
  private into(m: Map, nose: Place, at: THREE.Matrix4): THREE.Matrix4 { return at.copy(m.drawn).multiply(this.shift.makeTranslation(nose.x - m.nose.x, nose.z - m.nose.z, m.nose.y - nose.y)); }

  /** Draws the trains in a map in which what stands is kept: first that where they were, and then them. */
  private move(i: number, nose: Place): void {
    const m = this.maps[i], { cars } = m, at = this.into(m, nose, new THREE.Matrix4()), now: THREE.Matrix4[] = [];
    for (const car of this.trains(i < OFTEN)) {
      if (!car.visible) continue;
      car.updateWorldMatrix(true, false);
      const box = new THREE.Matrix4().multiplyMatrices(at, car.matrixWorld).multiply(boxOf(car)), e = box.elements;
      if ([0, 1].every((k) => Math.abs(e[12 + k] - 0.5) < 0.5 + (Math.abs(e[k]) + Math.abs(e[4 + k]) + Math.abs(e[8 + k])) / 2)) now.push(box);
    }
    if (!cars.count && !now.length) return;
    this.draw(i, nose, "moves");
    cars.count = Math.min(now.length, MOST_CARS);
    for (let k = 0; k < cars.count; k++) cars.setMatrixAt(k, now[k]);
    cars.instanceMatrix.needsUpdate = true;
  }

  /** Lays a map about a place, its grid where it always is in the world. */
  private lay(i: number, reachM: number, nose: Place, focus: THREE.Vector3, way: THREE.Vector3): void {
    const m = this.maps[i], texel = (2 * reachM) / MAP_PX;
    this.right.set(way.z, 0, -way.x).normalize();
    this.up.crossVectors(way, this.right);
    m.middle.set(focus.x + nose.x, focus.y + nose.z, focus.z - nose.y);
    for (const axis of [this.right, this.up]) { const along = m.middle.dot(axis); m.middle.addScaledVector(axis, Math.round(along / texel) * texel - along); }
    sunMaps.sunOff.value[i] = texel * MAPS[i].off;
    Object.assign(m, { way: m.way.copy(way), reachM, due: false, stale: false });
  }

  /** Draws a map where it lies: all that is in it, or what stands, which is kept, or the trains. */
  private draw(i: number, nose: Place, what: "all" | "stands" | "moves"): void {
    const m = this.maps[i], { sun, renderer } = this, { shadow } = sun, { camera, map } = shadow, { reachM } = m, { backM } = MAPS[i];
    sun.target.position.set(m.middle.x - nose.x, m.middle.y - nose.z, m.middle.z + nose.y);
    sun.position.copy(sun.target.position).addScaledVector(m.way, backM);
    Object.assign(camera, { left: -reachM, right: reachM, top: reachM, bottom: -reachM, near: 0.5, far: backM * 2 });
    camera.updateProjectionMatrix();
    const quarter = new THREE.Vector4((i % 2) / 2, Math.floor(i / 2) / 2, 0.5, 0.5);
    const within = (share: number) => { if (map) { map.scissorTest = true; map.scissor.copy(quarter).multiplyScalar(2 * MAP_PX * share); } };
    // Only its own quarter is wiped, and nothing when the trains are drawn on what is there. three.js asks for the quarter between wiping and drawing.
    within(what === "moves" ? 0 : 1);
    shadow.getViewport = () => { if (what === "moves") { within(1); renderer.setRenderTarget(map as THREE.WebGLRenderTarget); } return quarter; };
    shadow.needsUpdate = true;
    if (what !== "moves") { this.cast(i); m.cars.count = 0; }
    for (const { cars } of this.maps) cars.visible = cars === m.cars;
    sees(camera, what !== "moves", what !== "stands" && i < OFTEN, what !== "stands");
    camera.layers.enable(KEPT_LAYER);
    const { autoClear } = renderer;
    renderer.autoClear = false;                     // the canvas is wiped for what is seen on it
    renderer.shadowMap.autoUpdate = true;
    renderer.render(this.scene, this.blind);
    renderer.autoClear = autoClear;
    if (what === "stands") this.keep(quarter);
    if (what !== "moves") m.kept = what === "stands";
    m.drawn.copy(shadow.matrix);
    Object.assign(m.nose, { x: nose.x, y: nose.y, z: nose.z });
  }

  /** Copies a quarter of the maps to what is kept of them. */
  private keep({ x, y, z, w }: THREE.Vector4): void {
    const { renderer, sun } = this, size = 2 * MAP_PX, from = new THREE.Vector2(x, y).multiplyScalar(size);
    if (!this.still) {
      // Only its depth is used; three.js gives it colours too, so as few as there can be.
      this.still = new THREE.WebGLRenderTarget(size, size, { format: THREE.RedFormat, depthTexture: new THREE.DepthTexture(size, size, THREE.UnsignedIntType) });
      renderer.initRenderTarget(this.still);
      this.laid.uniforms.still.value = this.still.depthTexture;
    }
    renderer.copyTextureToTexture(sun.shadow.map!.depthTexture!, this.still.depthTexture!, new THREE.Box2(from, new THREE.Vector2(z, w).multiplyScalar(size).add(from)), from);
  }

  dispose(): void { this.sun.shadow.dispose(); this.still?.depthTexture?.dispose(); this.still?.dispose(); for (const it of [this.cube, this.laid, ...this.maps.map(({ cars }) => cars)]) it.dispose(); for (const m of sunMaps.sunAt.value) m.copy(NOWHERE); }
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
