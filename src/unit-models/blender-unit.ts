// BLENDER UNIT — what the models of trains made in Blender (blender/) have in common: how
// their meshes are put on, and where on a painted sheet each piece of lettering finds its own.

import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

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

/**
 * Meshes of one paint as one, any of which can be left out: every form has all their corners, sent to the graphics card once,
 * and differs from the others only in which it draws.
 */
function formsOf(parts: Map<string, THREE.BufferGeometry[]>): (without: (name: string) => boolean) => THREE.BufferGeometry {
  const all = [...parts].flatMap(([name, some]) => some.map((g) => ({ name, g }))), whole = mergeGeometries(all.map(({ g }) => g)), index = whole.index!.array, forms = new Map<string, THREE.BufferGeometry>();
  return (without) => {
    const kept: number[][] = [];
    let from = 0;
    for (const { name, g } of all) { const n = g.index!.count; if (!without(name)) kept.push([from, from + n]); from += n; }
    const key = kept.join();
    if (!forms.has(key)) {
      const form = new THREE.BufferGeometry();
      for (const [name, a] of Object.entries(whole.attributes)) form.setAttribute(name, a);
      const own = new (whole.getAttribute("position").count > 65_535 ? Uint32Array : Uint16Array)(kept.reduce((n, [a, b]) => n + b - a, 0));
      let at = 0;
      for (const [a, b] of kept) { own.set(index.subarray(a, b), at); at += b - a; }
      form.setIndex(new THREE.BufferAttribute(own, 1));
      forms.set(key, form);
    }
    return forms.get(key)!;
  };
}

/**
 * A car's painted shapes, near by and from further off, with what else is of its paint: `more` finds that by its name, and any of it can be left out.
 * What has no lighter form is the same in both. `as` is for cars of the same shapes in other colours.
 */
export const bodyForms = (shapes: Shapes, car: string, more: RegExp, as = (g: THREE.BufferGeometry) => g) => ["", "-afar"].map((form) => formsOf(new Map([...shapes].flatMap(([full, all]) => {
  const [of, name] = full.split(".");
  return of === car && (name === "body" || more.test(name)) ? [[name, (shapes.get(`${full}${form}`) ?? all).map(as)] as const] : [];
}))));

/** Such a body, whose lighter form will do from so many metres off. */
export function bodyOf(forms: ReturnType<typeof bodyForms>, without: (name: string) => boolean, material: THREE.Material, afarM: number): THREE.LOD {
  const body = new THREE.LOD();
  // three.js shows whatever is a level itself again, also where all meshes of a train are hidden from who sits in it.
  forms.forEach((form, i) => body.addLevel(new THREE.Group().add(meshOf("body", form(without), material)), i * afarM, 0.06));
  return body;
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
