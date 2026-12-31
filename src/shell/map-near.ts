// MAP NEAR — the land along the railway as it is from close by: finer pictures of squares of a
// piece of country (assets/map/near/), fetched when the map comes near, faded in over the coarse
// one and given away again when it is far. Nothing waits for them.

import * as THREE from "three";

import LANDS from "../../assets/map/lands.json";
import { RAD } from "../route/camera-views.ts";

import type { Aim } from "./earth.ts";

/** So many squares across and up, each of so many cells and pixels a side with a margin that they share, and which of its cells have something to show, row by row from the south-west. */
interface Squares { of: string; across: number; up: number; cells: number; px: number; margin: number; squares: Record<string, string> }
const ALL = Object.values(import.meta.glob<Squares>("../../assets/map/near*.json", { import: "default", eager: true })), HOME = "portugal", KM = { lon: 85, lat: 111 };
/** From so near on they are wanted (km), so many at most, and so many are fetched at once. */
const FROM_KM = 110, MOST = 12, AT_ONCE = 2, FADES_MS = 500, MOST_MS = 50;
/** So far about what is looked at, and so far ahead of it, one sees, in shares of how far off it is. */
const ABOUT = 0.75, AHEAD = 0.2;

const placed = (id: string) => id.split("-").map(Number) as [east: number, north: number];

/** `nearer`: the colour of the land at a share of the country from the west and the south. */
const nearer = ({ across, up, cells, px, margin }: Squares) => `
  uniform highp sampler2DArray near; uniform sampler2D which, cover;
  vec3 nearer(vec3 coarse, vec2 at) {
    const vec2 SQUARES = vec2(${across}.0, ${up}.0);
    const float CELLS = ${cells}.0, WITHIN = ${1 - (2 * margin) / px};
    vec2 square = at * SQUARES, dx = dFdx(square) * WITHIN, dy = dFdy(square) * WITHIN;
    float there = texture2D(cover, (square * CELLS + 0.5) / (SQUARES * CELLS + 1.0)).r;
    if (there == 0.0) return coarse;
    float layer = texelFetch(which, ivec2(square), 0).r * 255.0;
    return mix(coarse, textureGrad(near, vec3(0.5 + (fract(square) - 0.5) * WITHIN, layer), dx, dy).rgb, there);
  }`;

function sheet(w: number, h: number, filter: THREE.MagnificationTextureFilter): THREE.DataTexture {
  const t = new THREE.DataTexture(new Uint8Array(w * h), w, h, THREE.RedFormat);
  t.minFilter = t.magFilter = filter;
  t.needsUpdate = true;
  return t;
}
function pictures(size: number, layers: number): THREE.DataArrayTexture {
  const t = new THREE.DataArrayTexture(null, size, size, layers);
  Object.assign(t, { colorSpace: THREE.SRGBColorSpace, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, anisotropy: 4, needsUpdate: true });
  // Its room is made, and nothing is put there yet.
  t.source.dataReady = false;
  return t;
}

export class Near {
  /** Those of the pieces of country that have any. */
  static readonly all = ALL.map(({ of }) => of);
  readonly shader: string;
  readonly uniforms: Record<"near" | "which" | "cover", { value: THREE.DataTexture | THREE.DataArrayTexture }>;
  private readonly lie: Squares;
  private readonly box: number[];
  private readonly kept: Map<string, number[]>;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly still: () => Promise<void>;
  private readonly changed: () => void;
  private readonly none = pictures(1, 1);
  /** Those that are here, each on its layer and as far as it has come in; and those on their way. */
  private readonly here = new Map<string, { layer: number; there: number }>();
  private readonly coming = new Map<string, AbortController>();
  /** Those that did not come: they are not asked for again. */
  private readonly missing = new Set<string>();
  private wanted: string[] = [];
  private last = 0;

  /** `still`: nothing moves on the map. `changed`: a picture has come. */
  constructor(of: string, renderer: THREE.WebGLRenderer, still: () => Promise<void>, changed: () => void) {
    const lie = this.lie = ALL.find((it) => it.of === of)!, { across, up, cells } = lie;
    this.box = LANDS[of as keyof typeof LANDS].box;
    this.kept = new Map(Object.entries(lie.squares).map(([id, rows]) => [id, rows.match(/../g)!.map((row) => parseInt(row, 16))]));
    this.shader = nearer(lie);
    this.uniforms = { near: { value: this.none }, which: { value: sheet(across, up, THREE.NearestFilter) }, cover: { value: sheet(across * cells + 1, up * cells + 1, THREE.LinearFilter) } };
    this.renderer = renderer;
    this.still = still;
    this.changed = changed;
  }

  /** The land that is looked at, or will be as soon as the camera is there. */
  want({ lat, lon, range, tilt, turn }: Aim): void {
    const { lie: { across, up }, box: [WEST, SOUTH, EAST, NORTH] } = this, ahead = AHEAD * range * Math.sin(tilt * RAD), x = lon + (ahead * Math.sin(turn * RAD)) / KM.lon, y = lat + (ahead * Math.cos(turn * RAD)) / KM.lat, w = (EAST - WEST) / across, h = (NORTH - SOUTH) / up;
    this.wanted = range > FROM_KM ? [] : [...this.kept.keys()].map((id) => {
      const [i, j] = placed(id), [dx, dy] = [Math.abs(WEST + w * (i + 0.5) - x) - w / 2, Math.abs(SOUTH + h * (j + 0.5) - y) - h / 2];
      return { id, km: Math.hypot(Math.max(0, dx) * KM.lon, Math.max(0, dy) * KM.lat) };
    }).filter(({ km }) => km < ABOUT * range).sort((a, b) => a.km - b.km).slice(0, MOST).map(({ id }) => id);
    for (const [id, way] of this.coming) if (!this.wanted.includes(id)) way.abort();
    this.fetch();
  }
  /** Nothing more is fetched. */
  stop(): void {
    this.wanted = [...this.here.keys()];
    for (const way of this.coming.values()) way.abort();
  }

  private fetch() {
    for (const id of this.wanted) {
      if (this.coming.size >= AT_ONCE) return;
      if (![this.here, this.coming, this.missing].some((all) => all.has(id))) void this.bring(id);
    }
  }
  private async bring(id: string) {
    const way = new AbortController();
    this.coming.set(id, way);
    try {
      const { FILES } = await import("./near-files.ts"), file = await fetch(FILES[`../../assets/map/near/${this.lie.of === HOME ? "" : `${this.lie.of}/`}${id}.webp`], { signal: way.signal });
      if (!file.ok) throw new Error(`${file.status}`);
      const blob = await file.blob();
      await this.still();
      const picture = await createImageBitmap(blob, { imageOrientation: "flipY", premultiplyAlpha: "none", colorSpaceConversion: "none" });
      await this.still();
      if (!way.signal.aborted) this.put(id, picture);
      picture.close();
    } catch (err) {
      if (!way.signal.aborted) { this.missing.add(id); console.warn(`no land from close by at ${id}:`, err); }
    }
    this.coming.delete(id);
    this.changed();
  }
  private put(id: string, picture: ImageBitmap) {
    const { near, which } = this.uniforms, { px, across } = this.lie, taken = new Set([...this.here.values()].map(({ layer }) => layer)), layer = Array.from({ length: MOST }, (_, i) => i).find((i) => !taken.has(i));
    if (layer === undefined) return;
    if (near.value === this.none) near.value = pictures(px, MOST);
    this.renderer.copyTextureToTexture(new THREE.Texture(picture), near.value, null, new THREE.Vector3(0, 0, layer));
    const [i, j] = placed(id);
    (which.value.image.data as Uint8Array)[j * across + i] = layer;
    which.value.needsUpdate = true;
    this.here.set(id, { layer, there: 0 });
  }

  /** Lets them come in, and go if they may, and says whether any of them still does. */
  tick(now: number, mayGo: boolean): boolean {
    const step = Math.min(MOST_MS, now - this.last) / FADES_MS;
    let moving = false;
    this.last = now;
    for (const [id, it] of this.here) {
      const to = this.wanted.includes(id) ? 1 : 0;
      if (it.there === to || (!to && !mayGo)) continue;
      it.there = to ? Math.min(1, it.there + step) : Math.max(0, it.there - step);
      if (!it.there) this.here.delete(id);
      moving = true;
    }
    if (moving) this.lay();
    if (!this.here.size && this.uniforms.near.value !== this.none) {
      this.uniforms.near.value.dispose();
      this.uniforms.near.value = this.none;
    }
    return moving;
  }
  /** A corner of a cell is there as far as all the cells about it are, and so no edge of theirs is seen. */
  private lay() {
    const { across, up, cells } = this.lie, [w, h] = [across * cells, up * cells], there = new Uint8Array(w * h), { cover } = this.uniforms, corners = (cover.value.image.data as Uint8Array).fill(0);
    for (const [id, it] of this.here) {
      const [i, j] = placed(id);
      this.kept.get(id)!.forEach((row, y) => { for (let x = 0; x < cells; x++) if (row & (1 << x)) there[(j * cells + y) * w + i * cells + x] = Math.round(255 * it.there); });
    }
    for (let y = 1; y < h; y++) for (let x = 1; x < w; x++) {
      const at = y * w + x;
      corners[y * (w + 1) + x] = Math.min(there[at], there[at - 1], there[at - w], there[at - w - 1]);
    }
    cover.value.needsUpdate = true;
  }
}
