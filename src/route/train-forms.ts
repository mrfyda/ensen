// TRAIN FORMS — how the other trains look: from near by the Unit's own model, shared by
// every train that looks the same; from further off a box a car, on which that model was
// drawn once from each side.
//
// All of it is made a little a frame, ahead of when it is wanted: built, compiled, sent
// to the graphics card, drawn on the boxes. Until then there is no form to be had.

import * as THREE from "three";

import { addGlare } from "../unit-models/lamps.ts";
import { EYES, ofSaloon, saloonNight } from "../unit-models/saloon.ts";
import { haze } from "./haze.ts";
import { lampsHere, shutOut } from "./tunnels.ts";
import { printOf, windowMaps } from "./window-light.ts";

import type { Train, Trip, UnitCar, UnitModel } from "../content/trains.ts";
import type { Print } from "./window-light.ts";

/** A train as its looks go: what differs only in number is the same. */
export interface Kind { train: string; coupledUnits: number; trip: Trip }

/** The cars of a whole train, front to back, to be copied. */
export interface Look { cars: Pick<UnitCar, "object" | "behind" | "pivot" | "lengthM" | "centreM">[]; tilt: UnitModel["tilt"] }
/** The cars of one Unit, from afar. */
export interface Afar {
  lengthM: number;
  cars: { geometry: THREE.BufferGeometry; behind: number; pivot: number; print: Print | null }[];
  material: THREE.Material;
  /** Its headlamps: metres ahead of the first car's middle, above the rail, and right. */
  heads: THREE.Vector3Tuple[];
  /** Its tail lamps, from the last car's middle. */
  tails: THREE.Vector3Tuple[];
}
/** What a car that leans is called in a look. */
export const LEANS = "leans";

interface Type { model: UnitModel; afar: Afar | null; target: THREE.WebGLRenderTarget | null; glow: THREE.WebGLRenderTarget | null }
/** `usedMs`: when a train last had it; never too long ago for what was made before the drive. */
interface Made { look: Look; uses: (THREE.BufferGeometry | THREE.Material | THREE.Texture)[]; usedMs: number }

/** Pixels a metre on the boxes: as many as a page has for a car 100 m away. */
const PX = 24;
/** What a picture of a car takes in: up to a raised pantograph, and as wide as any. */
const TALL_M = 5.7, WIDE_M = 3.4, GAP_PX = 4;
/** Where the boxes' faces are: a little inside the car, whose ends are rounded and roof is lower than its pantographs. */
const SIDE_M = 1.42, END_IN_M = 0.7, ROOF_M = 3.8;
/** Corners sent to the graphics card in one frame, looks kept that no train has, and for how long (ms). */
const CORNERS = 60_000, SPARE = 8, KEEP_MS = 60_000;

export class TrainForms {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly unit: (id: string) => Promise<Train>;
  private readonly types = new Map<string, Promise<Type | null>>();
  private readonly known = new Map<string, Type>();
  private readonly looks = new Map<string, Made | null>();
  private readonly users = new Map<{ dispose(): void }, number>();
  private readonly dark = new WeakSet<THREE.Material>();
  /** Drawn once where nobody looks, so that what they are made of is on the card. */
  private readonly warm = new THREE.Group();
  private readonly studio = new THREE.Scene();
  private readonly daylight: THREE.WebGLRenderTarget;
  private readonly eye = new THREE.OrthographicCamera();
  private camera: THREE.Camera = new THREE.PerspectiveCamera();
  private waiting: (() => void)[] = [];
  private hurry = false;
  private gone = false;
  private queue: Promise<void> = Promise.resolve();

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, unit: (id: string) => Promise<Train>) {
    this.renderer = renderer; this.scene = scene; this.unit = unit;
    this.warm.position.y = -4000;
    scene.add(this.warm);
    const white = new THREE.Scene(), pmrem = new THREE.PMREMGenerator(renderer);
    white.background = new THREE.Color(1, 1, 1);
    this.daylight = pmrem.fromScene(white);
    this.studio.environment = this.daylight.texture;
    pmrem.dispose();
  }

  /** What takes too long to make while driving, for trains of these kinds: one of each type, and every one that is built in another order. A new sign takes little. */
  async prepare(kinds: Kind[], camera: THREE.Camera): Promise<void> {
    this.camera = camera;
    this.hurry = true;
    const types = new Set<string>();
    for (const kind of kinds) {
      if (types.has(kind.train) && !this.known.get(kind.train)?.model.variant) continue;
      types.add(kind.train);
      if (!this.types.has(kind.train)) this.types.set(kind.train, this.open(kind.train));
      if (await this.types.get(kind.train)) this.look(kind);
    }
    for (let last = null; last !== this.queue;) await (last = this.queue);      // what one job asks for goes to the end
    this.hurry = false;
  }

  /** Does one thing of what there is to do. */
  work(): void { this.waiting.shift()?.(); }

  /** The next frame, or before the drive as soon as the page has had a moment. */
  private turn(): Promise<void> {
    return new Promise((next) => { if (this.hurry) setTimeout(next); else this.waiting.push(next); });
  }

  private key({ train, coupledUnits, trip }: Kind, { model }: Type): string {
    const told = model.variant ? model.variant(trip) : model.build.length < 3 ? "" : `${trip.destination} ${trip.everyStation}`;
    return `${train} ${coupledUnits} ${told}`;
  }

  /** How a kind of train looks from afar, once that is made. */
  afar({ train }: Kind): Afar | null { return this.known.get(train)?.afar ?? null; }

  /** How it looks from near by, once that is made; asks for it if nobody has. */
  look(kind: Kind): Look | null {
    const type = this.known.get(kind.train);
    if (!type) {
      if (!this.types.has(kind.train)) {
        this.types.set(kind.train, this.open(kind.train));
        this.then(async () => { if (await this.types.get(kind.train)) this.look(kind); });
      }
      return null;
    }
    const key = this.key(kind, type), made = this.looks.get(key);
    if (made) { made.usedMs = Math.max(made.usedMs, performance.now()); return made.look; }
    if (made === undefined) { this.looks.set(key, null); this.then(() => this.make(key, kind, type)); }
    return null;
  }

  private then(job: () => Promise<void>): void {
    this.queue = this.queue.then(() => (this.gone ? undefined : job())).catch((err: unknown) => { if (!this.gone) console.error(err); });
  }

  private async open(id: string): Promise<Type | null> {
    const model = await (await this.unit(id)).model?.();
    if (!model) return null;
    const type: Type = { model, afar: null, target: null, glow: null };
    this.known.set(id, type);
    return type;
  }

  private async make(key: string, kind: Kind, type: Type): Promise<void> {
    const { model } = type, bench = new THREE.Group(), cars: UnitCar[] = [];
    for (let i = 0; i < kind.coupledUnits; i++) {
      await this.turn();
      for (const car of model.build(i, kind.coupledUnits, kind.trip)) cars.push({ ...car, behind: car.behind + i * model.lengthM });
    }
    const parts = new Map<THREE.BufferGeometry, THREE.Mesh>(), uses = new Set<Made["uses"][number]>();
    for (const { object, leans } of cars) {
      if (leans) leans.name = LEANS;
      addGlare(object);
      bench.add(object);
      object.traverse((it) => {
        if (!(it instanceof THREE.Mesh)) return;
        it.receiveShadow = true;
        if (!parts.has(it.geometry)) parts.set(it.geometry, it);
        uses.add(it.geometry);
        for (const m of [it.material].flat() as THREE.Material[]) {
          uses.add(m);
          for (const v of Object.values(m)) if (v instanceof THREE.Texture) uses.add(v);
          if ((m instanceof THREE.MeshStandardMaterial || ofSaloon(m)) && !this.dark.has(m)) { this.dark.add(m); shutOut(m, "other"); }
        }
      });
    }
    for (const it of uses) this.users.set(it, (this.users.get(it) ?? 0) + 1);
    await this.renderer.compileAsync(bench, this.camera, this.scene);
    await this.send([...parts.values()]);
    if (!type.afar) await this.draw(type, cars.slice(0, cars.length / kind.coupledUnits));
    this.looks.set(key, { look: { cars, tilt: model.tilt }, uses: [...uses], usedMs: this.hurry ? Infinity : performance.now() });
    this.tidy();
  }

  /** To the graphics card, some of it each frame. */
  private async send(meshes: THREE.Mesh[]): Promise<void> {
    while (meshes.length && !this.gone) {
      for (let corners = 0; meshes.length && corners < (this.hurry ? Infinity : CORNERS);) {
        const { geometry, material } = meshes.pop()!, it = new THREE.Mesh(geometry, material);
        it.frustumCulled = false;
        corners += geometry.getAttribute("position").count;
        this.warm.add(it);
      }
      if (this.hurry) this.renderer.render(this.scene, this.camera);
      await this.turn();
      await this.turn();                                        // the frame in between has drawn it
      this.warm.clear();
    }
  }

  // ── The boxes ───────────────────────────────────────────────────────────
  private async draw(type: Type, cars: UnitCar[]): Promise<void> {
    const { renderer, studio, eye } = this, boxes = cars.map(({ object }) => new THREE.Box3().setFromObject(object));
    const long = Math.max(...boxes.map((b) => b.max.x - b.min.x)), side = Math.ceil(long * PX), tall = Math.ceil(TALL_M * PX), wide = Math.ceil(WIDE_M * PX);
    const width = side + wide + 2 * GAP_PX, row = 2 * tall + wide + 3 * GAP_PX, height = row * cars.length;
    const target = () => new THREE.WebGLRenderTarget(width, height, { colorSpace: THREE.SRGBColorSpace, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 16 });
    const seen = type.target = target(), glow = type.glow = target(), hidden: THREE.Object3D[] = [];
    const heads: THREE.Vector3Tuple[] = [], tails: THREE.Vector3Tuple[] = [], at = new THREE.Vector3();
    cars.forEach(({ object }, k) => object.traverse((it) => {
      if (!(it instanceof THREE.Sprite)) return;
      it.getWorldPosition(at);
      if (!k && at.x > 0 && it.name === "white") heads.push([at.x, at.y, at.z]);
      if (k === cars.length - 1 && it.name === "red") tails.push([at.x, at.y, at.z]);
      it.visible = false;
      hidden.push(it);
    }));

    const shapes: THREE.BufferGeometry[] = [];
    for (const [k, { object }] of cars.entries()) {
      const { min: { x: x0 }, max: { x: x1 } } = boxes[k], mid = (x0 + x1) / 2, w = x1 - x0, foot = k * row;
      const parent = object.parent;
      studio.add(object);
      // Each face: from where it is looked at and which way is up, its size, its place on the picture, and its corners from the lower left as it is seen.
      const faces: { from: THREE.Vector3Tuple; up: THREE.Vector3Tuple; look: THREE.Vector3Tuple; size: [number, number]; on: [number, number]; corners: THREE.Vector3Tuple[] }[] = [
        { from: [mid, TALL_M / 2, 12], look: [mid, TALL_M / 2, 0], up: [0, 1, 0], size: [w, TALL_M], on: [0, foot], corners: [[x0, 0, SIDE_M], [x1, 0, SIDE_M], [x0, TALL_M, SIDE_M], [x1, TALL_M, SIDE_M]] },
        { from: [mid, TALL_M / 2, -12], look: [mid, TALL_M / 2, 0], up: [0, 1, 0], size: [w, TALL_M], on: [0, foot + tall + GAP_PX], corners: [[x1, 0, -SIDE_M], [x0, 0, -SIDE_M], [x1, TALL_M, -SIDE_M], [x0, TALL_M, -SIDE_M]] },
        { from: [mid, 12, 0], look: [mid, 0, 0], up: [0, 0, -1], size: [w, WIDE_M], on: [0, foot + 2 * (tall + GAP_PX)], corners: [[x0 + END_IN_M, ROOF_M, SIDE_M], [x1 - END_IN_M, ROOF_M, SIDE_M], [x0 + END_IN_M, ROOF_M, -SIDE_M], [x1 - END_IN_M, ROOF_M, -SIDE_M]] },
        { from: [x1 + 12, TALL_M / 2, 0], look: [mid, TALL_M / 2, 0], up: [0, 1, 0], size: [WIDE_M, TALL_M], on: [side + GAP_PX, foot], corners: [[x1 - END_IN_M, 0, WIDE_M / 2], [x1 - END_IN_M, 0, -WIDE_M / 2], [x1 - END_IN_M, TALL_M, WIDE_M / 2], [x1 - END_IN_M, TALL_M, -WIDE_M / 2]] },
        { from: [x0 - 12, TALL_M / 2, 0], look: [mid, TALL_M / 2, 0], up: [0, 1, 0], size: [WIDE_M, TALL_M], on: [side + GAP_PX, foot + tall + GAP_PX], corners: [[x0 + END_IN_M, 0, -WIDE_M / 2], [x0 + END_IN_M, 0, WIDE_M / 2], [x0 + END_IN_M, TALL_M, -WIDE_M / 2], [x0 + END_IN_M, TALL_M, WIDE_M / 2]] },
      ];
      const position: number[] = [], normal: number[] = [], uv: number[] = [], index: number[] = [];
      for (const [f, { from, look, up, size: [across, high], on: [px, py], corners }] of faces.entries()) {
        Object.assign(eye, { left: -across / 2, right: across / 2, top: high / 2, bottom: -high / 2, near: 0.1, far: 60 });
        eye.up.set(...up); eye.position.set(...from); eye.lookAt(...look);
        eye.updateProjectionMatrix();
        const wide_ = Math.round(across * PX), high_ = Math.round(high * PX);
        for (const [to, light] of [[seen, 1], [glow, 0]] as const) {
          await this.turn();
          if (this.gone) return;
          this.shoot(to, light, [px, py, wide_, high_], !k && !f);
        }
        const out = new THREE.Vector3(...from).sub(new THREE.Vector3(...look)).normalize();
        corners.forEach((c, i) => { position.push(...c); normal.push(...out.toArray()); uv.push((px + (i % 2) * wide_) / width, (py + (i > 1 ? 1 : 0) * high_) / height); });
        index.push(4 * f, 4 * f + 1, 4 * f + 2, 4 * f + 2, 4 * f + 1, 4 * f + 3);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
      g.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(index);
      shapes.push(g);
      if (parent) parent.add(object); else studio.remove(object);
    }
    for (const it of hidden) it.visible = true;
    const plain = new THREE.MeshStandardMaterial({ map: seen.texture, emissiveMap: glow.texture, emissive: 0xffffff, roughness: 0.55, alphaTest: 0.5 });
    plain.onBeforeCompile = (shader) => {
      shader.uniforms.saloonNight = saloonNight;
      shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nuniform float saloonNight;")
        .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>\ntotalEmissiveRadiance *= ${EYES};`);
    };
    const material = shutOut(plain, "other");
    const trial = new THREE.Mesh(shapes[0], material);
    await renderer.compileAsync(trial, this.camera, this.scene);
    type.afar = { lengthM: type.model.lengthM, material, heads, tails, cars: shapes.map((geometry, k) => ({ geometry, behind: cars[k].behind, pivot: cars[k].pivot, print: printOf(cars[k].object) })) };
  }

  /** Takes one picture of what is in the studio. */
  private shoot(to: THREE.WebGLRenderTarget, light: number, [x, y, w, h]: number[], first: boolean): void {
    const { renderer, studio } = this, dark = [saloonNight, lampsHere, windowMaps.windowOn], were = dark.map(({ value }) => value), land = haze.landLight.value, { autoClear, shadowMap: { needsUpdate } } = renderer, color = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha();
    studio.environmentIntensity = light;
    [1 - light, 0, 0].forEach((v, i) => { dark[i].value = v; });
    if (!light) haze.landLight.value = new THREE.Color(0);        // by its own lamps alone
    to.viewport.set(x, y, w, h);
    renderer.setRenderTarget(to);
    renderer.autoClear = false;
    renderer.setClearColor(0, 0);
    if (first) renderer.clear();
    renderer.shadowMap.needsUpdate = false;
    renderer.render(studio, this.eye);
    renderer.setRenderTarget(null);
    were.forEach((v, i) => { dark[i].value = v; });
    haze.landLight.value = land;
    renderer.setClearColor(color, alpha);
    Object.assign(renderer, { autoClear });
    renderer.shadowMap.needsUpdate = needsUpdate;
  }

  /** Lets go of looks that no train has had for a while. */
  private tidy(): void {
    const idle = [...this.looks].filter((v): v is [string, Made] => !!v[1] && performance.now() - v[1].usedMs > KEEP_MS).sort((a, b) => a[1].usedMs - b[1].usedMs);
    for (const [key, made] of idle.slice(0, Math.max(0, this.looks.size - SPARE))) { this.looks.delete(key); this.letGo(made); }
  }
  private letGo({ uses }: Made): void {
    for (const it of uses) {
      const left = this.users.get(it)! - 1;
      if (left) this.users.set(it, left); else { this.users.delete(it); it.dispose(); }
    }
  }

  dispose(): void {
    this.gone = true;
    for (const next of this.waiting.splice(0)) next();
    for (const made of this.looks.values()) if (made) this.letGo(made);
    for (const { afar, target, glow } of this.known.values()) { target?.dispose(); glow?.dispose(); afar?.material.dispose(); for (const c of afar?.cars ?? []) c.geometry.dispose(); }
    this.daylight.dispose();
    this.scene.remove(this.warm);
  }
}
