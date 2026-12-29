// FACINGS — what houses.ts faces its walls and roofs with, painted here: one texture
// with a layer for each. All of it is generic: no building is drawn as it is.
//
// A layer's fourth part is not how solid it is but how brightly it is lit from inside
// after dark.

import * as THREE from "three";

import { BAYS, FACINGS } from "./houses.ts";
import { rnd } from "./world-surfaces.ts";

import type { Facing } from "./houses.ts";

const S = 512, CELL = S / BAYS;
type Ctx = CanvasRenderingContext2D;

/** Paints a layer: what it looks like, and on a black sheet the windows that are lit. */
type Painter = (c: Ctx, lit: Ctx) => void;

function speckled(c: Ctx, base: string, n: number, by: number, size = 5): void {
  c.fillStyle = base; c.fillRect(0, 0, S, S);
  for (let i = 0; i < n; i++) { const dark = Math.random() < 0.5; c.fillStyle = `rgba(${dark ? "40,36,30" : "255,255,255"},${rnd(0, by)})`; c.fillRect(rnd(0, S), rnd(0, S), rnd(1, size), rnd(1, size)); }
}
const plaster = (c: Ctx) => speckled(c, "#f3f1ec", 5200, 0.05, 4);

/** Each bay of each floor, from the top left. */
function cells(draw: (x: number, y: number, col: number, row: number) => void): void {
  for (let row = 0; row < BAYS; row++) for (let col = 0; col < BAYS; col++) draw(col * CELL, row * CELL, col, row);
}

const LIT = (i: number, j: number) => (i * 7 + j * 5) % 11 < 3;

/** A window in its stone frame, with its blind some way down, in pixels from the top left of its bay. */
function pane(c: Ctx, lit: Ctx, x: number, y: number, w: number, h: number, on: boolean, o: { frame?: number; blind?: number; leaves?: number } = {}): void {
  const { frame = 5, blind = Math.random() < 0.4 ? rnd(0.3, 1) : 0, leaves = 2 } = o;
  if (frame) { c.fillStyle = "#cdc6b8"; c.fillRect(x - frame, y - frame, w + 2 * frame, h + 2 * frame); c.fillStyle = "rgba(60,54,46,0.35)"; c.fillRect(x - frame, y + h + frame, w + 2 * frame, 2); }
  const g = c.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, "#6a7680"); g.addColorStop(0.5, "#39424a"); g.addColorStop(1, "#2a3036");
  c.fillStyle = g; c.fillRect(x, y, w, h);
  c.fillStyle = "#e4e2dc";
  for (let i = 0; i <= leaves; i++) c.fillRect(Math.min(x + w - 3, x + (i * w) / leaves - (i ? 1.5 : 0)), y, 3, h);
  c.fillRect(x, y, w, 3); c.fillRect(x, y + h - 3, w, 3);
  const down = blind > 0.85 ? h : blind * h;
  if (down > 0) { c.fillStyle = "#d6d3ca"; c.fillRect(x, y, w, down); c.fillStyle = "rgba(90,86,78,0.35)"; for (let v = 3; v < down; v += 4) c.fillRect(x, y + v, w, 1); }
  c.fillStyle = "rgba(20,18,16,0.35)"; c.fillRect(x, y, w, 3);
  if (on && down < h * 0.8) { lit.fillStyle = `rgb(${rnd(120, 255)},0,0)`; lit.fillRect(x + 2, y + down, w - 4, h - down); }
}

function door(c: Ctx, x: number, w: number, bottom: number, h: number, colour: string, frame = 5): void {
  c.fillStyle = "#cdc6b8"; c.fillRect(x - frame, bottom - h - frame, w + 2 * frame, h + frame);
  c.fillStyle = colour; c.fillRect(x, bottom - h, w, h);
  c.fillStyle = "rgba(0,0,0,0.3)"; c.fillRect(x + w / 2 - 1, bottom - h, 2, h); c.fillRect(x, bottom - h, w, 3);
  c.strokeStyle = "rgba(0,0,0,0.22)"; for (const a of [0.12, 0.56]) for (const b of [0.08, 0.5]) c.strokeRect(x + w * a, bottom - h * (1 - b), w * 0.32, h * 0.36);
}
const DOORS = ["#5d4632", "#3f5342", "#6b2f2a", "#40464c"];

const PAINT: Record<Facing, Painter> = {
  plain: plaster,
  windows(c, lit) { plaster(c); cells((x, y, i, j) => pane(c, lit, x + 42, y + 30, 44, 58, LIT(i, j))); },
  door(c, lit) {
    plaster(c);
    c.fillStyle = "rgba(120,112,100,0.35)"; for (let j = 0; j < BAYS; j++) c.fillRect(0, (j + 1) * CELL - 16, S, 16);
    cells((x, y, i, j) => { if (i === j || (i + 2) % BAYS === (j + 1) % BAYS && j % 2) door(c, x + 42, 42, y + CELL - 2, 90, DOORS[j]); else pane(c, lit, x + 42, y + 32, 44, 56, LIT(i, j + 1)); });
  },
  balconies(c, lit) {
    plaster(c);
    cells((x, y, i, j) => {
      if (i % 2) { pane(c, lit, x + 32, y + 32, 64, 52, LIT(i, j), { frame: 3, leaves: 2 }); return; }
      c.fillStyle = "rgba(50,46,40,0.45)"; c.fillRect(x + 8, y + 10, 112, 110);
      pane(c, lit, x + 24, y + 20, 80, 92, LIT(i, j), { frame: 0, leaves: 3 });
      c.fillStyle = "#dedad0"; c.fillRect(x + 4, y + 112, 120, 9); c.fillRect(x + 4, y + 76, 120, 4);
      c.fillStyle = "rgba(222,218,208,0.75)"; for (let k = 0; k < 24; k++) c.fillRect(x + 5 + k * 5, y + 78, 2, 36);
      c.fillStyle = "rgba(40,36,30,0.3)"; c.fillRect(x + 4, y + 121, 120, 3);
    });
  },
  shopfront(c, lit) {
    plaster(c);
    cells((x, y, i, j) => {
      c.fillStyle = "#c2bcb0"; c.fillRect(x, y, CELL, CELL);
      if ((i + j) % 3 === 2) { c.fillStyle = "#b4b3ad"; c.fillRect(x + 10, y + 34, 108, 94); c.fillStyle = "rgba(60,58,54,0.4)"; for (let v = 0; v < 94; v += 9) c.fillRect(x + 10, y + 34 + v, 108, 1.5); return; }
      c.fillStyle = ["#4d5a66", "#75675a", "#59635a", "#6b5a5a"][(i + 2 * j) % 4]; c.fillRect(x + 6, y + 14, 116, 18);
      pane(c, lit, x + 10, y + 36, 108, 88, (i + j) % 3 === 0, { frame: 0, blind: 0, leaves: 3 });
    });
  },
  sheeting(c, lit) {
    speckled(c, "#eeeeea", 900, 0.05, 12);
    for (let x = 0; x < S; x += 8) { c.fillStyle = "rgba(60,64,66,0.16)"; c.fillRect(x, 0, 3, S); }
    c.fillStyle = "rgba(60,58,54,0.25)"; c.fillRect(0, S - 26, S, 26); c.fillRect(0, 0, S, 7);
    for (let i = 0; i < BAYS; i++) { c.fillStyle = "#8b9aa3"; c.fillRect(i * CELL + 8, 60, CELL - 16, 50); c.fillStyle = "rgba(240,240,236,0.7)"; for (let k = 1; k < 4; k++) c.fillRect(i * CELL + 8 + (k * (CELL - 16)) / 4, 60, 2, 50); if (i === 1) { lit.fillStyle = "rgb(110,0,0)"; lit.fillRect(i * CELL + 8, 60, CELL - 16, 50); } }
    c.fillStyle = "#7d8587"; c.fillRect(2 * CELL + 18, S - 270, 92, 270); c.fillStyle = "rgba(30,32,34,0.3)"; for (let y = S - 270; y < S; y += 18) c.fillRect(2 * CELL + 18, y, 92, 2);
  },
  offices(c, lit) {
    plaster(c);
    cells((x, y, i, j) => { pane(c, lit, x, y + 34, CELL, 62, LIT(i, j) || LIT(j, i), { frame: 0, leaves: 3, blind: Math.random() < 0.25 ? rnd(0.2, 0.7) : 0 }); });
    c.fillStyle = "rgba(70,66,58,0.3)"; for (let j = 0; j < BAYS; j++) c.fillRect(0, j * CELL + 97, S, 3);
  },
  tall(c, lit) { plaster(c); cells((x, y, i, j) => pane(c, lit, x + 30, y + 22, 68, 78, LIT(i, j), { blind: 0, leaves: 2 })); c.fillStyle = "rgba(120,112,100,0.3)"; for (let j = 0; j < BAYS; j++) c.fillRect(0, j * CELL + 120, S, 8); },
  // The ground floor of a station: every bay a door, or a window like one, in cut stone.
  arches(c, lit) {
    plaster(c);
    c.fillStyle = "#b9b1a2"; for (let j = 0; j < BAYS; j++) c.fillRect(0, (j + 1) * CELL - 14, S, 14);
    cells((x, y, i, j) => {
      door(c, x + 40, 48, y + CELL - 1, 100, ["#3f5342", "#5d4632"][j % 2], 7);
      const g = c.createLinearGradient(0, y + 28, 0, y + 90); g.addColorStop(0, "#66727b"); g.addColorStop(1, "#2f363c");
      c.fillStyle = g; c.fillRect(x + 45, y + 32, 17, 52); c.fillRect(x + 66, y + 32, 17, 52);
      if (i !== 2) { lit.fillStyle = "rgb(230,0,0)"; lit.fillRect(x + 45, y + 32, 17, 52); lit.fillRect(x + 66, y + 32, 17, 52); }
    });
  },
  // The whole height of a wall at once.
  church(c, lit) {
    plaster(c);
    c.fillStyle = "#c3bbab"; c.fillRect(0, S - 34, S, 34); c.fillRect(0, 0, S, 12);
    for (const i of [0, 2]) {
      const x = i * CELL + CELL / 2, w = 17;
      for (const [grow, colour] of [[6, "#c3bbab"], [0, "#3d444b"]] as const) { c.fillStyle = colour; c.beginPath(); c.arc(x, 150, w + grow, Math.PI, 0); c.rect(x - w - grow, 150, 2 * (w + grow), 130 + grow); c.fill(); }
      if (i) { lit.fillStyle = "rgb(90,0,0)"; lit.fillRect(x - w, 150, 2 * w, 130); }
    }
  },
  glass(c) { speckled(c, "#c7d2ce", 700, 0.12, 40); c.fillStyle = "#eef0ec"; for (let i = 0; i < S; i += 64) { c.fillRect(i, 0, 4, S); c.fillRect(0, i, S, 4); } },
  concrete(c) { speckled(c, "#dcd9d2", 5200, 0.1, 7); c.fillStyle = "rgba(70,66,60,0.2)"; for (let i = 0; i < S; i += 128) { c.fillRect(0, i, S, 2); c.fillRect(i, 0, 1.5, S); } },
  // Roman tiles, 20 cm across and 32 cm a course.
  tiles(c) {
    c.fillStyle = "#875440"; c.fillRect(0, 0, S, S);
    const across = 20, up = 12, w = S / across, h = S / up;
    for (let j = 0; j < up; j++) for (let i = 0; i < across; i++) {
      const v = rnd(-14, 16), g = c.createLinearGradient(i * w, 0, (i + 1) * w, 0), tone = (k: number) => `rgb(${(170 + v) * k},${(113 + v * 0.8) * k},${(86 + v * 0.6) * k})`;
      g.addColorStop(0, tone(0.55)); g.addColorStop(0.35, tone(1.08)); g.addColorStop(0.7, tone(0.9)); g.addColorStop(1, tone(0.5));
      c.fillStyle = g; c.fillRect(i * w, j * h, w, h - 3);
    }
    for (let i = 0; i < 160; i++) { c.fillStyle = `rgba(${Math.random() < 0.6 ? "70,66,58" : "214,190,160"},${rnd(0.03, 0.14)})`; c.beginPath(); c.ellipse(rnd(0, S), rnd(0, S), rnd(6, 40), rnd(4, 18), 0, 0, 7); c.fill(); }
  },
  metal(c) { speckled(c, "#e9eae8", 1200, 0.05, 16); for (let i = 0; i < S; i += 32) { c.fillStyle = "rgba(50,54,56,0.28)"; c.fillRect(i, 0, 3, S); c.fillStyle = "rgba(255,255,255,0.4)"; c.fillRect(i + 3, 0, 3, S); } },
  soffit(c, lit) {
    PAINT.metal(c, lit);
    // By lamps under it, which it is lightest beside.
    const g = lit.createRadialGradient(S / 2, S / 2, S * 0.05, S / 2, S / 2, S * 0.62);
    g.addColorStop(0, "rgb(78,0,0)"); g.addColorStop(0.35, "rgb(46,0,0)"); g.addColorStop(1, "rgb(22,0,0)");
    lit.fillStyle = g; lit.fillRect(0, 0, S, S);
  },
  gravel(c) { speckled(c, "#a39d92", 9000, 0.22, 6); for (let i = 0; i < 26; i++) { c.fillStyle = `rgba(60,58,52,${rnd(0.03, 0.1)})`; c.beginPath(); c.ellipse(rnd(0, S), rnd(0, S), rnd(20, 90), rnd(12, 50), rnd(0, 3), 0, 7); c.fill(); } },
};

export function facingsTexture(): THREE.DataArrayTexture {
  const data = new Uint8Array(S * S * 4 * FACINGS.length);
  const sheet = () => { const c = document.createElement("canvas"); c.width = c.height = S; return c.getContext("2d", { willReadFrequently: true })!; }, look = sheet(), lit = sheet();
  FACINGS.forEach((name, layer) => {
    lit.fillStyle = "#000"; lit.fillRect(0, 0, S, S);
    PAINT[name](look, lit);
    const a = look.getImageData(0, 0, S, S).data, b = lit.getImageData(0, 0, S, S).data;
    // Its first row is the lowest.
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const from = 4 * ((S - 1 - y) * S + x), to = 4 * ((layer * S + y) * S + x);
      data[to] = a[from]; data[to + 1] = a[from + 1]; data[to + 2] = a[from + 2]; data[to + 3] = b[from];
    }
  });
  const t = new THREE.DataArrayTexture(data, S, S, FACINGS.length);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}
