// CONVEL DISPLAYS: the two displays and the lamp of the train protection panel, lit, over the dark glass that a cab has for them.
//
// By a photograph of a CPA 4000's desk ("4003", MisterMistr, Wikimedia Commons): strokes as of LEDs that lean a little,
// three to a display, from the right, and a glass that glows round them. ASSUMED: the green of the lamp, and how bright all is.

import * as THREE from "three";

import { FIGURES, painted } from "./cab-kit.ts";

import type { ConvelPanel } from "../engine/convel.ts";
import type { Vec } from "./cab-kit.ts";

/** A flat rectangle: its middle, and from there to its right-hand and its upper edge, in metres from the Driver's eye. */
interface Pane { at: Vec; x: Vec; y: Vec }
export interface ConvelPlace { main: Pane; next: Pane; over: Pane }

/** Where they are on the panel that blender/lib/cab.py makes, in its metres: the middle, half the size, and how far before it. */
const ON_PANEL = { main: [0.17315, 0.23915, 0.01795, 0.00985, 0.0071], next: [0.0644, 0.23915, 0.0150, 0.00985, 0.0071], over: [0.1353, 0.2393, 0.0080, 0.0080, 0.0098] } as const;
/** The print over that panel tells where it is. */
const STRIP = { at: [0.2985, 0.2578, 0.0093], x: 0.2975 } as const;

/** On that panel, by where its print `strip` is. */
export function onPanel(strip: Pane): ConvelPlace {
  const at = new THREE.Vector3(...strip.at), x = new THREE.Vector3(...strip.x).divideScalar(STRIP.x), y = new THREE.Vector3(...strip.y).normalize(), out = x.clone().cross(y);
  const pane = ([a, b, w, h, lift]: readonly number[]): Pane => ({
    at: at.clone().addScaledVector(x, a - STRIP.at[0]).addScaledVector(y, b - STRIP.at[1]).addScaledVector(out, lift - STRIP.at[2]).toArray(),
    x: x.clone().multiplyScalar(w).toArray(), y: y.clone().multiplyScalar(h).toArray(),
  });
  return { main: pane(ON_PANEL.main), next: pane(ON_PANEL.next), over: pane(ON_PANEL.over) };
}

/** All that they can show is painted once, a row for each display, its figures side by side; then only what each place shows of it changes. In points. */
const SHEET = { wide: 1024, high: 256 }, ROW = 128, FIGURE = { main: 77, next: 64 } as const, LAMP = [930, 0, 68, 68] as const, OUT = [930, 160, 64, 64] as const;
/** The last is the lit glass with nothing on it. */
const SHOWN = "0123456789d ", PLACES = 3;
const GREEN = { lit: "#a8ffb4", glow: "#16a838", glass: "#05200c" }, AMBER = { lit: "#ffd690", glow: "#b06a14", glass: "#1c1106" };
/** How high a figure is by its glass, how wide and how thick its strokes by that, and how far it leans. */
const TALL = 0.56, BROAD = 0.56, THICK = 0.105, LEANS = 0.09;
/** The strokes of a small d, as in `FIGURES`. */
const D = "0111101";
/** Seconds that the main display is lit and out as it flashes: as the Swedish system's, ASSUMED. */
const FAST_S = 0.3, SLOW_S = 0.5;
const BRIGHT = 1.5;

function figures(c: CanvasRenderingContext2D, top: number, wide: number, { lit, glow, glass }: typeof GREEN): void {
  const h = ROW * TALL, w = h * BROAD, t = h * THICK, ends = { l: -w / 2, r: w / 2, t: -h / 2, m: 0, b: h / 2 };
  const strokes = [["l", "t", "r", "t"], ["r", "t", "r", "m"], ["r", "m", "r", "b"], ["l", "b", "r", "b"], ["l", "m", "l", "b"], ["l", "t", "l", "m"], ["l", "m", "r", "m"]] as const;
  c.fillStyle = glass; c.fillRect(0, top, SHOWN.length * wide, ROW);
  c.lineCap = "round";
  [...SHOWN].forEach((f, i) => {
    const on = f === "d" ? D : FIGURES[Number(f)];
    if (f === " ") return;
    c.save();
    c.translate((i + 0.5) * wide, top + ROW / 2); c.transform(1, 0, -LEANS, 1, 0, 0);
    for (const [colour, k, alpha] of [[glow, 4.5, 0.12], [glow, 2.6, 0.2], [lit, 1, 1]] as const) {
      c.strokeStyle = colour; c.lineWidth = t * k; c.globalAlpha = alpha;
      strokes.forEach(([x0, y0, x1, y1], n) => {
        if (on[n] !== "1") return;
        const [dx, dy] = y0 === y1 ? [t * 0.65, 0] : [0, t * 0.65];
        c.beginPath(); c.moveTo(ends[x0] + dx, ends[y0] + dy); c.lineTo(ends[x1] - dx, ends[y1] - dy); c.stroke();
      });
    }
    c.restore();
  });
}

const sheet = () => painted(SHEET.wide, SHEET.high, (c) => {
  c.fillStyle = "#000"; c.fillRect(0, 0, SHEET.wide, SHEET.high);
  figures(c, 0, FIGURE.main, GREEN); figures(c, ROW, FIGURE.next, AMBER);
  const [left, top, wide] = LAMP, x = left + wide / 2, y = top + wide / 2, g = c.createRadialGradient(x, y, 0, x, y, wide / 2);
  for (const [at, colour] of [[0, "#e4ffe0"], [0.3, "#5cff70"], [0.5, "#129a2c"], [1, "#000"]] as const) g.addColorStop(at, colour);
  c.fillStyle = g; c.fillRect(left, top, wide, wide);
});

/** One mesh for all three. It is not drawn while they are dark. */
export function convelDisplays(place: ConvelPlace): { mesh: THREE.Mesh; show(panel: ConvelPanel | undefined, dt: number): void } {
  const CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]], position: number[] = [], p = new THREE.Vector3();
  const lay = ({ at, x, y }: Pane, from: number, to: number) => { for (const [a, b] of CORNERS) position.push(...p.fromArray(at).addScaledVector(new THREE.Vector3(...x), a < 0 ? from : to).addScaledVector(new THREE.Vector3(...y), b).toArray()); };
  for (const pane of [place.main, place.next]) for (let i = 0; i < PLACES; i++) lay(pane, (2 * i) / PLACES - 1, (2 * (i + 1)) / PLACES - 1);
  lay(place.over, -1, 1);
  const uv = new THREE.Float32BufferAttribute(new Float32Array((position.length / 3) * 2), 2);
  const geometry = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(position, 3)).setAttribute("uv", uv);
  // Their light is added to what the glass mirrors.
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ map: sheet(), color: new THREE.Color().setScalar(BRIGHT), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }));
  mesh.name = "convel"; mesh.renderOrder = 1; mesh.visible = false;
  const put = (i: number, [x, y, w, h]: readonly [number, number, number, number]) => CORNERS.forEach(([a, b], k) => uv.setXY(i * CORNERS.length + k, (x + (0.5 + a / 2) * w) / SHEET.wide, 1 - (y + (0.5 - b / 2) * h) / SHEET.high));
  const write = (first: number, text: string | null, top: number, wide: number) => { for (let i = 0; i < PLACES; i++) put(first + i, text ? [SHOWN.indexOf(text.padStart(PLACES)[i]) * wide, top, wide, ROW] : OUT); };
  let shown = "", forS = 0;
  return {
    mesh,
    show(panel, dt) {
      forS = panel?.brakesTo ? forS + dt : 0;
      const half = panel?.fast ? FAST_S : SLOW_S, main = forS % (2 * half) < half ? panel?.main ?? null : null, next = panel?.next ?? null, over = !!panel?.over, now = `${main} ${next} ${over}`;
      if (now === shown) return;
      shown = now;
      mesh.visible = !!(main || next || over);
      write(0, main, 0, FIGURE.main); write(PLACES, next, ROW, FIGURE.next); put(2 * PLACES, over ? LAMP : OUT);
      uv.needsUpdate = true;
    },
  };
}
