// TRAIN FORMS — how the other trains look: from near by the Unit's own model, shared by
// every train that looks the same; from further off a box a car, on which that model was
// drawn once from each side.
//
// What takes the page or the graphics card long in one go, to build them and to compile
// their shaders, is done before the drive, for all trains that will come near. The rest, to
// send them to the card and to draw them on the boxes, is done before it for those that are
// in sight then, and for the others after it, a little a frame. Until then there is no form
// to be had.

import * as THREE from "three";

import { addGlare } from "../unit-models/lamps.ts";
import { EYES, ofSaloon, saloonNight } from "../unit-models/saloon.ts";
import { haze } from "./haze.ts";
import { told } from "./start-steps.ts";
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

/** What a look is made of, on the page only. */
interface Built { key: string; kind: Kind; type: Type; cars: UnitCar[]; parts: THREE.Mesh[]; bench: THREE.Group; uses: Made["uses"] }

interface Type { model: UnitModel; afar: Afar | null; target: THREE.WebGLRenderTarget | null; glow: THREE.WebGLRenderTarget | null }
/** `usedMs`: when a train last had it; never too long ago for what was made before the drive. */
interface Made { look: Look; uses: (THREE.BufferGeometry | THREE.Material | THREE.Texture)[]; usedMs: number }

/** Pixels a metre on the boxes: as many as a page has for a car 100 m away. */
const PX = 24;
/** What a picture of a car takes in: up to a raised pantograph, and as wide as any. */
const TALL_M = 5.7, WIDE_M = 3.4, GAP_PX = 4;
/** Where the boxes' faces are: a little inside the car, whose ends are rounded and roof is lower than its pantographs. */
const SIDE_M = 1.42, END_IN_M = 0.7, ROOF_M = 3.8;
/** Bytes sent to the graphics card in one frame, looks kept that no train has, and for how long (ms). */
const BYTES = 1_000_000, SPARE = 8, KEEP_MS = 60_000;

/** What the boxes are covered with: their pictures by daylight, and by their own lamps alone. */
function boxed(map: THREE.Texture, emissiveMap: THREE.Texture): THREE.Material {
  const plain = new THREE.MeshStandardMaterial({ map, emissiveMap, emissive: 0xffffff, roughness: 0.55, alphaTest: 0.5 });
  plain.onBeforeCompile = (shader) => {
    shader.uniforms.saloonNight = saloonNight;
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nuniform float saloonNight;")
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>\ntotalEmissiveRadiance *= ${EYES};`);
  };
  return shutOut(plain, "other");
}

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
  private built: { near: Built[]; others: Built[] } = { near: [], others: [] };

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

  /**
   * Builds trains of these kinds, those that are near and then the others: one of each type, and every one that is put together in another
   * order. A new sign takes little. `between` is called before each, for what the graphics card can do meanwhile.
   */
  async build(near: Kind[], others: Kind[], camera: THREE.Camera, between: () => void): Promise<void> {
    this.camera = camera;
    this.hurry = true;
    const types = new Set<string>(), most = new Set([...near, ...others].map((k) => k.train)).size;
    for (const kind of [...near, ...others]) {
      if (types.has(kind.train) && !this.known.get(kind.train)?.model.variant) continue;
      told("trains", types.size, most + 1);
      types.add(kind.train);
      between();
      await this.turn();
      if (!this.types.has(kind.train)) this.types.set(kind.train, this.open(kind.train));
      const type = await this.types.get(kind.train), key = type && this.key(kind, type);
      if (this.gone) return;
      if (!type || !key || this.looks.has(key)) continue;
      this.looks.set(key, null);
      const built = await this.assemble(key, kind, type);
      this.built[near.includes(kind) ? "near" : "others"].push(built);
      this.renderer.compile(built.bench, camera, this.scene);
      this.renderer.setRenderTarget(this.daylight);
      this.renderer.compile(built.bench, this.eye, this.studio);
      this.renderer.setRenderTarget(null);
    }
    if (types.size) this.renderer.compile(new THREE.Mesh(new THREE.PlaneGeometry(), boxed(this.daylight.texture, this.daylight.texture)), camera, this.scene);
  }

  /** Makes what was built ready to be seen: at once those that are near, and the others while the train is driven. */
  async prepare(): Promise<void> {
    const { near, others } = this.built;
    for (const it of near) this.then(() => this.finish(it));
    await this.queue;
    told("trains");
    this.hurry = false;
    for (const it of others) this.then(() => this.finish(it));
    this.built = { near: [], others: [] };
  }

  /** Does one thing of what there is to do. */
  work(): void { this.waiting.shift()?.(); }

  /** The next frame, or before the drive as soon as the page has had a moment. */
  private turn(): Promise<void> {
    if (!this.hurry) return new Promise((next) => this.waiting.push(next));
    // A timer would wait for 4 ms each time.
    return new Promise((next) => { const { port1, port2 } = new MessageChannel(); port1.onmessage = () => { port1.close(); next(); }; port2.postMessage(0); });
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
    if (made === undefined) { this.looks.set(key, null); this.then(async () => this.finish(await this.assemble(key, kind, type))); }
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

  private async assemble(key: string, kind: Kind, type: Type): Promise<Built> {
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
    return { key, kind, type, cars, parts: [...parts.values()], bench, uses: [...uses] };
  }

  private async finish({ key, kind, type, cars, parts, bench, uses }: Built): Promise<void> {
    await this.renderer.compileAsync(bench, this.camera, this.scene);
    await this.send(parts);
    if (!type.afar) await this.draw(type, cars.slice(0, cars.length / kind.coupledUnits));
    this.looks.set(key, { look: { cars, tilt: type.model.tilt }, uses, usedMs: this.hurry ? Infinity : performance.now() });
    this.tidy();
  }

  /** To the graphics card, some of it each frame. */
  private async send(meshes: THREE.Mesh[]): Promise<void> {
    const sent = new Set<THREE.Texture>();
    while (meshes.length && !this.gone) {
      for (let bytes = 0; meshes.length && bytes < (this.hurry ? Infinity : BYTES);) {
        const { geometry, material } = meshes.pop()!, it = new THREE.Mesh(geometry, material);
        it.frustumCulled = false;
        for (const { array } of [...Object.values(geometry.attributes), ...(geometry.index ? [geometry.index] : [])]) bytes += array.byteLength;
        for (const v of [material].flat().flatMap((m) => Object.values(m))) if (v instanceof THREE.Texture && !sent.has(v)) { sent.add(v); bytes += 4 * (v.image?.width ?? 0) * (v.image?.height ?? 0); }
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
    const target = () => new THREE.WebGLRenderTarget(width, height, { colorSpace: THREE.SRGBColorSpace, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 16 });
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
          if (!this.hurry) await this.turn();
          if (this.gone) return;
          to.texture.generateMipmaps = k === cars.length - 1 && f === faces.length - 1;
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
    const material = boxed(seen.texture, glow.texture), trial = new THREE.Mesh(shapes[0], material);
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
