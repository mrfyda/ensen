// PROTOTYPE — plant-look.ts in WGSL: plants card by card, and further off as one picture of each.

import * as THREE from "three/webgpu";

import { SWARD_M } from "../route/growth.ts";
import { FIRST, ROW, ROW_OF, ROWS_FROM_M } from "../route/plant-kinds.ts";
import { PER_CORNER } from "../route/plant-shapes.ts";
import { held } from "./held.ts";
import { leavesLight, pictures, skyOnly, sunlight } from "./light.ts";
import { uniformsOf } from "./translate.ts";
import { T } from "./tsl.ts";

import type { N } from "./tsl.ts";

/** As in plant-look.ts, where they are not exported. */
const PASSING_M = 15, FINE_M = 48, GROWING_M = 22, CELLS = 16, SHEET_PX = 2048, RIM = 0.03, COARSEST = 3.5, TO_EYE = 0.6, f = (v: number) => v.toFixed(4);

const COMMON = `
fn turned(v: vec3f, heading: f32) -> vec3f { let a = heading * 0.02454369; let c = cos(a); let s = sin(a); return vec3f(c * v.x + s * v.z, v.y, c * v.z - s * v.x); }
fn widened(w: f32) -> f32 { return 0.84 + 0.0013 * w; }`;
const LOOKS = T.wgsl(`
fn tinted(c: vec3f, t: f32) -> vec3f { return c * 1.35 * mix(vec3f(0.86, 0.84, 0.88), vec3f(1.2, 1.14, 1.02), fract(t * 0.00390625)) * mix(vec3f(1.05, 0.98, 0.92), vec3f(0.95, 1.03, 1.03), fract(t * 0.0664)); }
fn grained(a: f32, at: vec2f) -> f32 { return select(a + min(0.22, a) * (fract(52.9829189 * fract(dot(at, vec2f(0.06711056, 0.00583715)))) - 0.5), 1.0, a >= 0.98); }`);

/** Columns: where it stands and how far it reaches; its leaf on the sheet, how light it is and how much of it is left; its normal and its tint; what it is. */
const card = (names: N) => T.wgslFn(`fn plantCard(id: u32, place: vec4f, looks: vec4f, away: f32, shapes: texture_2d<f32>) -> mat4x4<f32> {
  let corner = vec2i(i32(id) * ${PER_CORNER}, i32(looks.x + 0.5));
  var at = textureLoad(shapes, corner, 0); let more = textureLoad(shapes, corner + vec2i(1, 0), 0); let root = textureLoad(shapes, corner + vec2i(2, 0), 0); let cell = plant.value[plant_cells + corner.y];
  var upTo = cell.w; let close = 1.0 - smoothstep(${f(FINE_M - GROWING_M)}, ${f(FINE_M)}, away);
  if (root.w > 0.5) { at = vec4f(mix(root.xyz, at.xyz, select(select(1.0, 1.0 - 0.24 * close, corner.y < ${FIRST.cane}), close, root.w > 1.5)), at.w); }
  let grass = corner.y >= ${FIRST.grass};
  if (grass) { upTo = 1e4; at = vec4f(at.xyz * (1.0 - smoothstep(0.7, 1.0, away / (looks.w * ${(SWARD_M / 255).toFixed(5)}))), at.w); }
  let normal = turned(vec3f(more.x, sqrt(max(0.0, 1.0 - dot(more.xy, more.xy))), more.y), looks.y); let wide = select(widened(looks.w), 1.0, grass);
  let stands = place.xyz + turned(at.xyz * vec3f(wide, 1.0, wide), looks.y) * place.w;
  return mat4x4<f32>(vec4f(stands, cell.z * place.w), vec4f(more.zw, at.w, 1.0 - smoothstep(upTo - ${f(PASSING_M * 0.5)}, upTo, away)), vec4f(normal, looks.z), vec4f(select(min(root.w, 1.0), 2.0, grass), 0.0, 0.0, 0.0));
}`, [T.wgsl(COMMON, [names])]);

/** Columns: where it stands and how far it reaches; its right, and how often it stands side by side; where on the card, how far between two pictures, the tint; those two; and what is left of it. */
const picture = (names: N) => T.wgslFn(`fn plantPicture(id: u32, place: vec4f, looks: vec4f, stand: vec3f, eye: vec3f) -> mat4x4<f32> {
  let corner = i32(id & 3u); let own = plant.value[plant_cells + i32(looks.x + 0.5)]; let row = own.y < 1.5;
  let times = select(1.0, ${f(ROW_OF)}, row && looks.w > ${f(ROW - 0.5)});
  let side = select(-1.0, 1.0, corner == 1 || corner == 2); let high = select(0.0, 1.0, corner > 1); let wide = own.z * select(widened(looks.w), times, times > 1.0);
  let to = eye - stand; let away = max(length(to.xz), 0.001); let way = to.xz / away;
  var right = vec3f(way.y, 0.0, -way.x); let inner = turned(vec3f(way.x, 0.0, way.y), -looks.y); var view = fract(atan2(inner.z, inner.x) / 6.2831853 + 1.0) * own.y;
  if (row) { right = turned(vec3f(1.0, 0.0, 0.0), looks.y); view = 0.0; }
  var left = smoothstep(own.w - ${f(PASSING_M)}, own.w - ${f(PASSING_M * 0.5)}, away);
  if (row) { left *= select(1.0 - smoothstep(${f(ROWS_FROM_M - PASSING_M * 0.5)}, ${f(ROWS_FROM_M)}, away), smoothstep(${f(ROWS_FROM_M - PASSING_M)}, ${f(ROWS_FROM_M - PASSING_M * 0.5)}, away), times > 1.0); }
  var stands = place.xyz + (right * side * wide + vec3f(0.0, high, 0.0)) * place.w;
  if (left <= 0.0) { stands = place.xyz; }
  return mat4x4<f32>(vec4f(stands, own.z * place.w), vec4f(right, times), vec4f((side * 0.5 + 0.5) * times, high, fract(view), looks.z), vec4f(own.x + floor(view), own.x + select(floor(view) + 1.0 - own.y * floor((floor(view) + 1.0) / own.y), 0.0, row), left, select(0.0, 1.0, row)));
}`, [T.wgsl(COMMON, [names])]);

const onSheet = `
fn onSheet(cell: f32, place: vec2f, times: f32) -> vec2f {
  let on = clamp(vec2f(place.x - floor(clamp(place.x, 0.0, times - 0.001)), place.y), vec2f(0.0), vec2f(1.0));
  return (vec2f(cell - ${CELLS}.0 * floor(cell / ${CELLS}.0), floor(cell / ${CELLS}.0)) + on * ${f(1 - 2 * RIM)} + ${f(RIM)}) / ${CELLS}.0;
}`;
/** A plant's colour and which way it leans there, from the two pictures that it lies between. */
const seen = T.wgslFn(`fn plantSeen(on: vec4f, cells: vec4f, times: f32, lod: f32, at: vec2f, colours: texture_2d<f32>, cs: sampler, faces: texture_2d<f32>, fs: sampler) -> mat4x4<f32> {
  let a = onSheet(cells.x, on.xy, times); let b = onSheet(cells.y, on.xy, times);
  var one = textureSampleLevel(colours, cs, a, lod); var two = textureSampleLevel(faces, fs, a, lod);
  if (on.z > 0.0) { one = mix(one, textureSampleLevel(colours, cs, b, lod), on.z); two = mix(two, textureSampleLevel(faces, fs, b, lod), on.z); }
  let root = one.rgb / max(one.a, 0.004); let pass_ = select(vec2f(0.02, 0.68), vec2f(0.0, 0.42), cells.w > 0.5);
  return mat4x4<f32>(vec4f(1.06 * tinted(root * root, on.w), grained(smoothstep(pass_.x, pass_.y, one.a) * cells.z, at)), vec4f(two.xyz / max(one.a, 0.004) * 2.0 - 1.0, 0.0), vec4f(0.0), vec4f(0.0));
}`, [T.wgsl(onSheet), LOOKS]);
const leafed = T.wgslFn(`fn plantLeaf(leaf: vec4f, on: vec4f, tint: f32, is: f32, edgeOn: f32, at: vec2f) -> vec4f {
  return vec4f(tinted(leaf.rgb, tint) * on.z * select(1.0, 0.8, is > 1.5), grained(smoothstep(0.08, 0.62, leaf.a) * on.w * mix(1.0, smoothstep(0.06, 0.34, edgeOn), min(is, 1.0)), at));
}`, [LOOKS]);

export function plants(node: N, m: THREE.Material, near: boolean): void {
  const u = uniformsOf(m), names = T.wgsl(...(({ names: text, node: buffer }) => [text, [buffer]] as const)(held("plant", { cells: u.cells as { value: unknown } }))), place = T.attribute("place", "vec4"), looks = T.vec4(T.attribute("looks", "uvec4")), stand = T.modelWorldMatrix.mul(T.vec4(place.xyz, 1)).xyz, eye = T.cameraPosition;
  const shape = (near ? card(names)(T.vertexIndex, place, looks, T.distance(eye.xz, stand.xz), T.texture(u.shapes.value as THREE.Texture)) : picture(names)(T.vertexIndex, place, looks, stand, eye)).toVar(), pass = (i: number): N => T.varying(shape.element(i));
  node.positionNode = shape.element(0).xyz;
  node.alphaToCoverage = true;
  const [a, b, c, d] = [0, 1, 2, 3].map(pass), here = T.positionWorld, out = a.w;
  let shade: N = T.vec2(0.16, 0.55), lit: { sun: N; sky: N } | null = null;
  if (near) {
    const spray = T.texture(u.sprays.value as THREE.Texture), edgeOn = T.dot(T.normalize(T.cross(T.dFdx(here), T.dFdy(here))), T.normalize(here.sub(eye))).abs();
    node.colorNode = T.Fn(() => { const colour = leafed(spray.sample(b.xy).bias(-0.9), b, c.w, d.x, edgeOn, T.screenCoordinate.xy).toVar(); colour.a.lessThan(0.1).discard(); return colour; })();
    shade = T.select(d.x.greaterThan(1.5), T.vec2(0.03, 0), T.vec2(0.16, 0.55));
    node.normalNode = T.normalize(T.normalize(T.cameraViewMatrix.mul(T.modelWorldMatrix.mul(T.vec4(c.xyz, 0))).xyz).add(T.positionViewDirection.mul(TO_EYE)));
  } else {
    const fine = T.max(T.dFdx(c.xy).abs(), T.dFdy(c.xy).abs()).mul(SHEET_PX / CELLS), lod = T.log2(T.max(fine.x, fine.y)).clamp(0, COARSEST), colours = T.texture(u.pictures.value as THREE.Texture), faces = T.texture(u.faces_.value as THREE.Texture);
    // The cells are whole numbers, and the same at all corners but for rounding.
    const cells = T.vec4(T.floor(d.x.add(0.5)), T.floor(d.y.add(0.5)), d.z, d.w), got = seen(c, cells, T.floor(b.w.add(0.5)), lod, T.screenCoordinate.xy, colours, T.sampler(colours), faces, T.sampler(faces)).toVar();
    node.colorNode = T.Fn(() => { got.element(0).w.lessThan(0.1).discard(); return got.element(0); })();
    const to0 = T.vec3(b.z.negate(), 0, b.x), to = T.select(d.w.greaterThan(0.5), to0.mul(T.sign(T.dot(to0, eye.sub(here)))), to0), leans = got.element(1);
    node.normalNode = T.normalize(T.cameraViewMatrix.mul(T.vec4(b.xyz.mul(leans.x).add(T.vec3(0, leans.y, 0)).add(to.mul(leans.z)), 0)).xyz);
    // How much sun and sky gets to it is asked at its corners alone.
    const at = T.modelWorldMatrix.mul(T.vec4(shape.element(0).xyz, 1)).xyz, sunny = T.uniform(new THREE.Vector3()).setGroup(T.renderGroup).onRenderUpdate(() => (u.hazeSun as { value: THREE.Vector3 }).value), map = pictures.sun && T.texture(pictures.sun);
    const corner = T.Fn(() => { const v = T.vec2(1).toVar(); T.If(shape.element(3).z.greaterThan(0), () => { v.assign(T.vec2(map ? sunlight(at.add(sunny.mul(shape.element(0).w).div(T.max(T.length(sunny.xz), 0.35))), T.vec3(0), eye, map, T.samplerComparison(map)) : 1, skyOnly(at))); }); return v; });
    const v = T.varying(corner());
    lit = { sun: v.x, sky: v.y };
  }
  leavesLight(node, m, out, shade, lit);
}
