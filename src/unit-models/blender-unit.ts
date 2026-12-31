// BLENDER UNIT — what the models of trains made in Blender (blender/) have in common: how
// their meshes are put on, and where on a painted sheet each piece of lettering finds its own.

import * as THREE from "three";

import type { Shapes } from "./gltf.ts";

/** What stands inside has, for its dirt, how high the lamps over it are: metres in this many. */
const LAMP_SCALE = 5;

/** The place of a piece of lettering on its sheet: left, top, width and height in pixels. */
export type At = [x: number, y: number, w: number, h: number];

export function meshOf(name: string, geometry: THREE.BufferGeometry, material: THREE.Material): THREE.Mesh {
  const it = new THREE.Mesh(geometry, material);
  it.name = name;
  it.castShadow = it.receiveShadow = material instanceof THREE.MeshStandardMaterial && !material.transparent;
  return it;
}

/** Whoever works out what the windows light goes through their corners three by three. */
export function looseOf(shapes: Shapes): Map<string, THREE.BufferGeometry[]> {
  const loose = (g: THREE.BufferGeometry) => {
    const flat = g.toNonIndexed(), finish = flat.getAttribute("finish");
    if (finish) flat.setAttribute("lampY", new THREE.BufferAttribute(Float32Array.from({ length: finish.count }, (_, i) => finish.getZ(i) * LAMP_SCALE), 1));
    return flat;
  };
  return new Map([...shapes].filter(([name]) => /\.(lit|lamp)$|glass$|screen$/.test(name)).map(([name, all]) => [name, all.map(loose)]));
}

/** Paints on a sheet in metres within one place, which is so many metres wide. */
export function within(ctx: CanvasRenderingContext2D, [x, y, w, h]: At, metres: number, draw: () => void): void {
  ctx.save();
  ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  ctx.translate(x, y); ctx.scale(w / metres, w / metres);
  draw();
  ctx.restore();
}

/** How far along something bent a place is. */
type Bent = (x: number, y: number, z: number) => number;
/** Spreads a place on a sheet of so many pixels over a patch, from the left and the foot as it is read; on a side one reads along x or against it, on a front against z. */
export function onSheet(g: THREE.BufferGeometry, along: "x" | "-x" | "-z" | Bent, [x, y, w, h]: At, wide: number, high: number, up: Bent = (_, y) => y): THREE.BufferGeometry {
  const p = g.getAttribute("position"), uv = new Float32Array(p.count * 2), right: Bent = typeof along === "function" ? along : (x, _, z) => (along === "-z" ? -z : along === "x" ? x : -x);
  const all = Array.from({ length: p.count }, (_, i) => [right(p.getX(i), p.getY(i), p.getZ(i)), up(p.getX(i), p.getY(i), p.getZ(i))]);
  const [u0, u1, v0, v1] = [Math.min(...all.map((a) => a[0])), Math.max(...all.map((a) => a[0])), Math.min(...all.map((a) => a[1])), Math.max(...all.map((a) => a[1]))];
  all.forEach(([a, b], i) => { uv[2 * i] = (x + ((a - u0) / (u1 - u0)) * w) / wide; uv[2 * i + 1] = 1 - (y + (1 - (b - v0) / (v1 - v0)) * h) / high; });
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  return g;
}

/** The last digit of a number on the UIC's list, by Luhn's rule. */
export function checkDigit(digits: string): number {
  const sum = [...digits].reverse().reduce((all, d, i) => all + [...String(Number(d) * (i % 2 ? 1 : 2))].reduce((a, c) => a + Number(c), 0), 0);
  return (10 - (sum % 10)) % 10;
}
