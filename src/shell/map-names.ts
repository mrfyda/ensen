// MAP NAMES — the stations on the map, a ring each, and names where there is room for them;
// and the trains. They are drawn over the land and in one picture with it: two canvases do
// not always come to the screen together.

import * as THREE from "three";

export interface Mark {
  id: string;
  name: string;
  /** Its name as it is written there. */
  local?: string;
  /** Of two that are in each other's way the higher one is named. */
  rank: number;
  /** How large its ring is (px), and its name; 0 leaves the name out. */
  ring: number;
  type: number;
  bold?: boolean;
  /** Named whatever is in its way. */
  sure?: boolean;
  /** PROTOTYPE: an end of the way that can be dragged, and whether it is pointed at. */
  grip?: "still" | "over";
}
/** `eases`: how much nearer than it is a pointer has it (px). */
export interface Placed { mark: Mark; x: number; y: number; eases: number }
/** A train, and the way it has just come, from the nearest on (px). `on`: the one that is chosen. */
export interface Dot { key: string; says: string; colour: string; x: number; y: number; trail: [number, number][]; on: boolean }

/** Where a name begins, from the middle of its ring, and its middle (px). */
export const BESIDE = { x: 9, y: -3 };
const INK = "#ecf2f7", DARK = "#05080c", ROOM = 4, TRAIL = { wide: 2.4, dense: 0.75 };
/** The sheet that names are written on, each of them once (pixels of the screen). */
const SHEET_PX = 2048, EDGE_PX = 5;
/** What a piece is told by, all in pixels of the screen: from where to where it goes; its colour, or where on the sheet it is written; and how thick it is about that, or for a name how much it lacks of being all there, 0 to -1. */
const FADES_MS = 180;
const TOLD = { ends: 4, ink: 4, about: 1 }, PIECE = 9;

type Four = [number, number, number, number];
interface Written { x: number; y: number; w: number; h: number }

export class Names {
  /** Goes into the scene, but the camera is nothing to it. */
  readonly mesh = new THREE.Mesh(new THREE.InstancedBufferGeometry(), new THREE.ShaderMaterial({
    transparent: true, premultipliedAlpha: true, depthTest: false, depthWrite: false,
    uniforms: { screen: { value: new THREE.Vector2(1, 1) }, sheet: { value: null as THREE.Texture | null } },
    vertexShader: `attribute vec4 ends, ink; attribute float about; uniform vec2 screen; varying vec2 vAt; varying vec4 vInk; flat varying vec4 vEnds; flat varying float vAbout;
      void main() {
        float more = about > 0.0 ? about + 1.0 : 0.0;
        vAt = mix(min(ends.xy, ends.zw) - more, max(ends.xy, ends.zw) + more, position.xy);
        vInk = about > 0.0 ? ink : vec4(mix(ink.xy, ink.zw, position.xy), 0.0, 0.0);
        vEnds = ends;
        vAbout = about;
        gl_Position = vec4(vAt / screen * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0);
      }`,
    fragmentShader: `uniform sampler2D sheet; varying vec2 vAt; varying vec4 vInk; flat varying vec4 vEnds; flat varying float vAbout;
      void main() {
        vec4 name = texture2D(sheet, vInk.xy);
        vec2 way = vEnds.zw - vEnds.xy, to = vAt - vEnds.xy;
        float off = length(to - way * clamp(dot(to, way) / max(dot(way, way), 1e-6), 0.0, 1.0));
        gl_FragColor = vAbout > 0.0 ? vec4(vInk.rgb, 1.0) * vInk.a * clamp(vAbout + 0.5 - off, 0.0, 1.0) : name * (1.0 + vAbout);
      }`,
  }));
  private readonly renderer: THREE.WebGLRenderer;
  private readonly sheet = new THREE.DataTexture(null, SHEET_PX, SHEET_PX);
  private readonly type = new OffscreenCanvas(1, 1).getContext("2d")!;
  private readonly wide = new Map<string, number>();
  /** Where on the sheet each name is, and where there is room for more. */
  private readonly written = new Map<string, Written>();
  private readonly room = { x: 0, y: 0, high: 0 };
  private readonly inks = new Map<string, number[]>();
  private pieces = new Float32Array(0);
  private count = 0;
  /** The names that are there, or were until now, and how much of each. */
  private there = new Map<string, { mark: Mark; much: number }>();
  private last = 0;
  private ratio = 1;

  constructor(renderer: THREE.WebGLRenderer) {
    this.renderer = renderer;
    Object.assign(this.sheet, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, premultiplyAlpha: true, needsUpdate: true });
    // Its room is made, and nothing is put there yet.
    this.sheet.source.dataReady = false;
    // Firefox clears all of a sheet when the first of it is written, and that takes long: now, and not under way.
    renderer.copyTextureToTexture(new THREE.CanvasTexture(this.type.canvas), this.sheet);
    this.mesh.material.uniforms.sheet.value = this.sheet;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 10;
  }

  /** The picture has another size, of so many pixels of the screen to one of the page. */
  fit(ratio: number): void {
    this.renderer.getDrawingBufferSize(this.mesh.material.uniforms.screen.value);
    if (ratio !== this.ratio) this.forget();
    this.ratio = ratio;
  }
  /** They are to be written anew: the type has come. */
  forget(): void { this.wide.clear(); this.clear(); }
  private clear() { this.written.clear(); Object.assign(this.room, { x: 0, y: 0, high: 0 }); }

  /** `placed`: those in the picture, the highest rank first. `moving`: all of it moves. Says whether a name is still coming or going. */
  draw(placed: Placed[], dots: Dot[], moving: boolean, now: number): boolean {
    const { ratio, there } = this, taken: Four[] = [], step = Math.min(50, now - this.last) / FADES_MS;
    this.last = now;
    this.there = new Map();
    this.begin(8 + 3 * placed.length + dots.reduce((n, { trail }) => n + trail.length + 4, 0));
    for (const { mark, x, y } of [...placed].reverse()) if (mark.ring) this.ring(x, y, mark.ring);
    for (const { mark, x, y } of placed) if (mark.grip) for (const [size, style, dense] of [[mark.grip === "over" ? 42 : 34, INK, 0.26], [22, DARK, 1], [18, INK, 1]] as const) this.stroke([x, y, x, y], size, style, dense);
    for (const dot of dots) this.trail(dot);
    for (const dot of dots) this.dot(dot);
    let fades = false;
    const named = placed.flatMap(({ mark, x, y }) => {
      const was = there.get(mark.id), as = mark.type ? mark : was?.mark;
      if (!as) return [];
      const [w, h] = this.sizeOf(as).map((v) => v / ratio), left = x + BESIDE.x, top = y + BESIDE.y - h / 2;
      const fits = mark.type > 0 && (mark.sure || !taken.some(([a, b, c, d]) => a < left + w - ROOM && c > left + ROOM && b < top + h - ROOM && d > top + ROOM)), much = Math.max(0, Math.min(1, (was?.much ?? 0) + (fits ? step : -step)));
      if (fits) taken.push([left, top, left + w, top + h]);
      if (much !== (fits ? 1 : 0)) fades = true;
      if (!much) return [];
      this.there.set(mark.id, { mark: as, much });
      return [{ mark: as, left, top, much }];
    }), write = () => named.map(({ mark }) => this.write(mark));
    let all = write();
    if (all.includes(null)) { this.clear(); all = write(); }
    named.forEach(({ left, top, much }, i) => {
      const it = all[i];
      if (!it) return;
      // On whole pixels of the screen, or the type would be blurred; but under way it would tremble beside its ring.
      const [x, y] = [left, top].map((v) => (moving ? v * ratio : Math.round(v * ratio)));
      this.piece([x, y, x + it.w, y + it.h], [it.x, it.y, it.x + it.w, it.y + it.h].map((v) => v / SHEET_PX) as Four, much - 1);
    });
    this.end();
    return fades;
  }

  /** Room for so many pieces. */
  private begin(most: number) {
    this.count = 0;
    if (this.pieces.length >= most * PIECE) return;
    this.pieces = new Float32Array(2 * most * PIECE);
    const all = new THREE.InstancedInterleavedBuffer(this.pieces, PIECE).setUsage(THREE.DynamicDrawUsage), it = new THREE.InstancedBufferGeometry().setIndex([0, 2, 1, 1, 2, 3]);
    it.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0], 3));
    let at = 0;
    for (const [name, size] of Object.entries(TOLD)) { it.setAttribute(name, new THREE.InterleavedBufferAttribute(all, size, at)); at += size; }
    this.mesh.geometry.dispose();
    this.mesh.geometry = it;
  }
  private piece(ends: Four, ink: Four, about: number) { this.pieces.set([...ends, ...ink, about], PIECE * this.count++); }
  private end() {
    const { geometry } = this.mesh, all = (geometry.getAttribute("ends") as THREE.InterleavedBufferAttribute | undefined)?.data;
    geometry.instanceCount = this.count;
    if (!all) return;
    all.clearUpdateRanges();
    all.addUpdateRange(0, this.count * PIECE);
    all.needsUpdate = true;
  }

  private inkOf(style: string, dense: number): Four {
    let ink = this.inks.get(style);
    if (!ink) this.inks.set(style, ink = Object.values(new THREE.Color(style).getRGB({ r: 0, g: 0, b: 0 }, THREE.SRGBColorSpace)));
    return [...ink, dense] as Four;
  }
  private stroke(ends: Four, thick: number, style: string, dense = 1) {
    this.piece(ends.map((v) => v * this.ratio) as Four, this.inkOf(style, dense), (thick / 2) * this.ratio);
  }

  private ring(x: number, y: number, size: number) {
    const line = Math.max(1, size * 0.17);
    this.stroke([x, y, x, y], size + line, INK);
    this.stroke([x, y, x, y], size - line, DARK);
  }

  private trail({ x, y, trail, colour }: Dot) {
    trail.forEach(([tx, ty], i) => {
      const [fx, fy] = i ? trail[i - 1] : [x, y];
      this.stroke([fx, fy, tx, ty], TRAIL.wide, colour, TRAIL.dense * (1 - i / trail.length));
    });
  }

  private dot({ x, y, colour, on }: Dot) {
    for (const [size, style] of on ? [[19, DARK], [16, INK], [12, DARK], [10, colour]] as const : [[9.2, DARK], [6.8, colour]] as const) this.stroke([x, y, x, y], size, style);
  }

  private fontOf = ({ type, bold }: Mark) => `${bold ? 700 : 500} ${type * this.ratio}px Zen, sans-serif`;
  /** How much room a name takes on the sheet, with the dark about it that lets it be read on any land. */
  private sizeOf(mark: Mark): [number, number] {
    const font = this.fontOf(mark), key = font + mark.name, edge = EDGE_PX * this.ratio;
    let wide = this.wide.get(key);
    if (wide === undefined) {
      this.type.font = font;
      this.wide.set(key, wide = this.type.measureText(mark.name).width);
    }
    return [Math.ceil(wide + 2 * edge), Math.ceil(mark.type * this.ratio * 1.3 + 2 * edge)];
  }
  /** Where a name is on the sheet, or null if there is no more room. */
  private write(mark: Mark): Written | null {
    const { room } = this, font = this.fontOf(mark), key = font + mark.name;
    let it = this.written.get(key);
    if (it) return it;
    const [w, h] = this.sizeOf(mark);
    if (room.x + w > SHEET_PX) Object.assign(room, { x: 0, y: room.y + room.high, high: 0 });
    if (room.y + h > SHEET_PX || w > SHEET_PX) return null;
    const canvas = new OffscreenCanvas(w, h), ctx = canvas.getContext("2d")!;
    Object.assign(ctx, { font, textBaseline: "middle", fillStyle: INK, shadowColor: DARK });
    for (const blur of [6, 3, 3]) { ctx.shadowBlur = blur * this.ratio; ctx.fillText(mark.name, EDGE_PX * this.ratio, h / 2); }
    it = { x: room.x, y: room.y, w, h };
    this.renderer.copyTextureToTexture(new THREE.CanvasTexture(canvas), this.sheet, null, new THREE.Vector2(it.x, it.y));
    Object.assign(room, { x: room.x + w, high: Math.max(room.high, h) });
    this.written.set(key, it);
    return it;
  }
}
