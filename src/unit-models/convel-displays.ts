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

/** Where each is on the sheet: from the left, and wide, in points. */
const HIGH = 128, ON_SHEET = { main: [0, 232], next: [240, 196], over: [444, 68] } as const, WIDE = 512;
const GREEN = { lit: "#a8ffb4", glow: "#16a838", glass: "#05200c" }, AMBER = { lit: "#ffd690", glow: "#b06a14", glass: "#1c1106" };
/** How high a figure is by its glass, how wide and how thick its strokes by that, and how far it leans. */
const TALL = 0.56, BROAD = 0.56, THICK = 0.105, LEANS = 0.09;
/** The strokes of a small d, as in `FIGURES`. */
const D = "0111101";
/** Seconds that the main display is lit and out as it flashes: as the Swedish system's, ASSUMED. */
const FAST_S = 0.3, SLOW_S = 0.5;
const BRIGHT = 1.5;

function figures(c: CanvasRenderingContext2D, [left, wide]: readonly [number, number], text: string, { lit, glow, glass }: typeof GREEN): void {
  const h = HIGH * TALL, w = h * BROAD, t = h * THICK, cell = wide / 3, ends = { l: -w / 2, r: w / 2, t: -h / 2, m: 0, b: h / 2 };
  const strokes = [["l", "t", "r", "t"], ["r", "t", "r", "m"], ["r", "m", "r", "b"], ["l", "b", "r", "b"], ["l", "m", "l", "b"], ["l", "t", "l", "m"], ["l", "m", "r", "m"]] as const;
  const write = () => [...text].forEach((f, i) => {
    c.save();
    c.translate(left + wide - (text.length - i - 0.5) * cell, HIGH / 2); c.transform(1, 0, -LEANS, 1, 0, 0);
    strokes.forEach(([x0, y0, x1, y1], k) => {
      if ((f === "d" ? D : FIGURES[Number(f)])[k] !== "1") return;
      const [dx, dy] = y0 === y1 ? [t * 0.65, 0] : [0, t * 0.65];
      c.beginPath(); c.moveTo(ends[x0] + dx, ends[y0] + dy); c.lineTo(ends[x1] - dx, ends[y1] - dy); c.stroke();
    });
    c.restore();
  });
  c.save();
  c.beginPath(); c.rect(left, 0, wide, HIGH); c.clip();
  c.fillStyle = glass; c.fillRect(left, 0, wide, HIGH);
  c.lineCap = "round"; c.strokeStyle = glow;
  for (const [k, alpha] of [[7, 0.07], [4.5, 0.09], [2.6, 0.2]]) { c.lineWidth = t * k; c.globalAlpha = alpha; write(); }
  c.globalAlpha = 1; c.lineWidth = t; c.strokeStyle = lit; write();
  c.restore();
}

function paint(c: CanvasRenderingContext2D, main: string | null, next: string | null, over: boolean): void {
  c.fillStyle = "#000"; c.fillRect(0, 0, WIDE, HIGH);
  if (main) figures(c, ON_SHEET.main, main, GREEN);
  if (next) figures(c, ON_SHEET.next, next, AMBER);
  if (!over) return;
  const [left, wide] = ON_SHEET.over, x = left + wide / 2, y = HIGH / 2, g = c.createRadialGradient(x, y, 0, x, y, wide / 2);
  for (const [at, colour] of [[0, "#e4ffe0"], [0.3, "#5cff70"], [0.5, "#129a2c"], [1, "#000"]] as const) g.addColorStop(at, colour);
  c.fillStyle = g; c.fillRect(left, y - wide / 2, wide, wide);
}

/** One mesh for all three. It is not drawn while they are dark. */
export function convelDisplays(place: ConvelPlace): { mesh: THREE.Mesh; show(panel: ConvelPanel | undefined, dt: number): void } {
  const position: number[] = [], uv: number[] = [], p = new THREE.Vector3();
  for (const name of ["main", "next", "over"] as const) {
    const { at, x, y } = place[name], [left, wide] = ON_SHEET[name], high = name === "over" ? wide / HIGH : 1;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
      position.push(...p.fromArray(at).addScaledVector(new THREE.Vector3(...x), a).addScaledVector(new THREE.Vector3(...y), b).toArray());
      uv.push((left + (0.5 + a / 2) * wide) / WIDE, 0.5 + (b / 2) * high);
    }
  }
  const geometry = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(position, 3)).setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  const sheet = painted(WIDE, HIGH, (c) => paint(c, null, null, false)), ctx = (sheet.image as HTMLCanvasElement).getContext("2d")!;
  // Their light is added to what the glass mirrors.
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ map: sheet, color: new THREE.Color().setScalar(BRIGHT), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }));
  mesh.name = "convel"; mesh.renderOrder = 1; mesh.visible = false;
  let shown = "", forS = 0;
  return {
    mesh,
    show(panel, dt) {
      forS = panel?.brakesTo ? forS + dt : 0;
      const half = panel?.fast ? FAST_S : SLOW_S, main = forS % (2 * half) < half ? panel?.main ?? null : null, next = panel?.next ?? null, over = !!panel?.over, now = `${main} ${next} ${over}`;
      if (now === shown) return;
      shown = now;
      mesh.visible = !!(main || next || over);
      paint(ctx, main, next, over);
      sheet.needsUpdate = true;
    },
  };
}
