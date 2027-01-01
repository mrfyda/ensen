// PROTOTYPE — unit-models/baked-cab.ts and cab-rays.ts: the paint, wear and light of a cab whose light was worked out beforehand. The
// long part, which asks every window, ledge and rod, is WGSL; TSL only hands it what it needs and puts the answer where three.js lights things.

import * as THREE from "three/webgpu";

import { ALONG, LAMPS, OPENINGS } from "../route/cab-light.ts";
import { WINDOW_LIGHTS } from "../route/window-lights.ts";
import { GLOW } from "../unit-models/gltf.ts";
import { held } from "./held.ts";
import { uniformsOf } from "./translate.ts";
import { T } from "./tsl.ts";

import type { Held } from "./held.ts";
import type { N } from "./tsl.ts";

const EMITTERS = 3, SUN_ON_VARNISH = 0.45, VARNISH_SHINES = 8, SUN_ON_PRINTS = 0.5, STAINED = 0.8, CLOSER = 0.02;
const ROWS = ["winAt", "winX", "winY", "winIn", "rodA", "rodB", "shutAt", "shutX", "shutY", "ledgeY", "ledgeX", "mirrorTop", "mirrorLow", "mirrorLand", "sunOn", "lightCount", "lightAt", "lightColor", "emitAt", "emitOut", "emitLight", "cabSky", "cabRest", "parts"];

const BLUR = `
fn cabStep(e: f32, v: f32) -> f32 { return smoothstep(-e, e, v); }
fn cabPow5(x: f32) -> f32 { let y = x * x; return y * y * x; }`;

const rays = (d: Record<string, number | string>) => `
${BLUR}
/** xyz where the way goes out (across, up, which), w how much is seen. */
fn cabWayOut(p: vec3f, w: vec3f, soft: f32, upTo: f32, fine: f32, lines: texture_2d<f32>, linesSampler: sampler) -> vec4f {
  var far = upTo; var by = -1; var beside = 0.0;
  for (var i = 0; i < ${d.WINDOWS}; i++) {
    let inward = cab.value[cab_winIn + i];
    let down = dot(w, inward.xyz); let t = (inward.w - dot(p, inward.xyz)) / down;
    if (down >= -0.004 || t <= 0.0 || t > far + 0.001) { continue; }
    let x = cab.value[cab_winX + i]; let y = cab.value[cab_winY + i];
    let at = p + w * t - cab.value[cab_winAt + i].xyz;
    let past = max(abs(dot(at, x.xyz)) - x.w, abs(dot(at, y.xyz)) - y.w);
    if (t < far - 0.001 || past < beside) { far = t; by = i; beside = past; }
  }
  if (by < 0) { return vec4f(0.0); }
  let middle = cab.value[cab_winAt + by]; let along = cab.value[cab_winX + by]; let up = cab.value[cab_winY + by];
  let out_ = p + w * far - middle.xyz;
  let on = vec2f(dot(out_, along.xyz), dot(out_, up.xyz)); let size = vec2f(along.w, up.w); let e = abs(on) - size + middle.w;
  let edge = far * soft + fine;
  var open = 1.0 - smoothstep(-edge, edge, length(max(e, vec2f(0.0))) + min(max(e.x, e.y), 0.0) - middle.w);
  if (open <= 0.0) { return vec4f(0.0); }
  let ledgeY = cab.value[cab_ledgeY]; let ledgeX = cab.value[cab_ledgeX];
  for (var k = 0; k < 2; k++) {
    let t = (ledgeY[k] - p.y) / w.y;
    if (abs(w.y) < 1e-3 || t < 0.004 || t > far) { continue; }
    let q = p.xz + w.xz * t;
    open *= cabStep(t * soft + fine, q.y - textureSampleLevel(lines, linesSampler, vec2f((q.x - ledgeX.x) / (ledgeX.y - ledgeX.x), (f32(k) + 0.5) * 0.5), 0.0).r);
  }
  for (var i = 0; i < ${d.SCREENS}; i++) {
    let x = cab.value[cab_shutX + i]; let y = cab.value[cab_shutY + i];
    let n = cross(x.xyz, y.xyz); let off = cab.value[cab_shutAt + i].xyz - p; let t = dot(off, n) / dot(w, n);
    if (t < 0.075 || t > far) { continue; }
    let q = w * t - off; let s = abs(vec2f(dot(q, x.xyz), dot(q, y.xyz))) - vec2f(x.w, y.w);
    open *= cabStep(t * soft + fine, max(s.x, s.y));
  }
  return vec4f(on / size * 0.5 + 0.5, f32(by), open);
}
fn cabPastRods(p: vec3f, w: vec3f, soft: f32, fine: f32) -> f32 {
  var open = 1.0;
  for (var i = 0; i < ${d.RODS}; i++) {
    let a = cab.value[cab_rodA + i]; let ab = cab.value[cab_rodB + i].xyz - a.xyz; let off = p - a.xyz; let r = a.w;
    let b = dot(w, ab); let d = dot(w, off); let s = clamp((dot(ab, off) - b * d) / max(dot(ab, ab) - b * b, 1e-7), 0.0, 1.0); let t = b * s - d;
    if (t < 2.2 * r + 0.003) { continue; }
    open *= cabStep(t * soft + fine, length(off + w * t - ab * s) - r);
  }
  return open;
}
fn cabSunAtWindow(place: vec3f, seen: texture_2d<f32>, seenSampler: sampler) -> f32 {
  let s = textureSampleLevel(seen, seenSampler, vec2f(clamp(place.x, ${(0.5 / ALONG).toFixed(4)}, ${(1 - 0.5 / ALONG).toFixed(4)}), (place.z + 0.5) / ${OPENINGS}.0), 0.0);
  let v = clamp(place.y * 4.0 - 0.5, 0.0, 3.0);
  if (v < 1.0) { return mix(s.x, s.y, v); }
  if (v < 2.0) { return mix(s.y, s.z, v - 1.0); }
  return mix(s.z, s.w, v - 2.0);
}
fn cabSpot(face: vec3f, spot: vec3f) -> vec2f { let n = abs(face); return select(select(spot.xy, spot.zy, n.x > n.z), spot.xz, n.y > max(n.x, n.z)); }`;

const HEIGHT = ([x, y, z]: readonly number[]) => y / Math.hypot(x, y, z), BEAMS = WINDOW_LIGHTS.filter(([, , z]) => z < 0.5).sort((a, b) => HEIGHT(b) - HEIGHT(a)), BEHIND = WINDOW_LIGHTS.filter(([, , z]) => z >= 0.5), WHOLE = BEAMS.reduce((sum, [, , , share]) => sum + share, 0);
const glint = ([x, y, z, share]: (typeof WINDOW_LIGHTS)[number], highest: boolean) => { const l = Math.hypot(x, y, z); return `
    way = vec3f(${[x, y, z].map((v) => (v / l).toFixed(4)).join(", ")}); square = ${share.toFixed(2)} * max(dot(faces, way), 0.0); half_ = normalize(way + eyes);
    nh = max(dot(faces, half_), 0.0); lh = max(dot(way, half_), 0.0); d = nh * nh * (wide - 1.0) + 1.0;
    on += square; d = square * wide / (d * d * (0.4 + 4.0 * lh * lh * (rough + 0.5)));${z < 0.5 && highest ? `
    d *= clamp(rest / max(square, 1e-4), 0.0, 1.0); rest = max(0.0, rest - square);` : ""}
    gleam += d * vec2f(1.0, cabPow5(1.0 - lh));`; };

/** Columns: direct diffuse without the paint's own share, and whether it mirrors the made-up room; direct specular; light on all sides; what is mirrored. */
const lit = (d: Record<string, number | string>, printed: boolean) => {
  const has = (k: string) => k in d;
  return `fn cabLit(vAt: vec3f, faces: vec3f, eyes: vec3f, fell: vec3f, beams: f32, paint: vec3f, rough: f32, metal: f32, finish: vec4f, distance_: f32, face: vec3f, spotAt: vec3f, lines: texture_2d<f32>, linesSampler: sampler, seenMap: texture_2d<f32>, seenSampler: sampler, wear: texture_2d<f32>, wearSampler: sampler) -> mat4x4<f32> {
  let cabSky = cab.value[cab_cabSky].xyz; let cabRest = cab.value[cab_cabRest].x; let sunOn = cab.value[cab_sunOn].x;
  let fine = 0.0008 + 0.0006 * distance_; let a = rough * rough; let dullSoft = 0.012 + 0.9 * a;
  let mirrored = reflect(-eyes, faces); let glint = mix(vec3f(0.04), paint, metal);
  var shone = vec3f(0.0); var sparkled = vec3f(0.0); var radiance = vec3f(0.0); var diffuse = vec3f(0.0); var specular = vec3f(0.0);
  ${has("VARNISH") ? `let varnished = abs(finish.y - ${d.VARNISH}) < 0.01; let brushed = finish.y > 0.3 && finish.y < 0.5;` : ""}
  let seen = dot(fell, vec3f(0.333)); var barred = seen;
  var irradiance = ${has("AS_CODE") ? "3.14159265 * (cabSky * 0.72 * pow(fell, vec3f(0.55)) + cabRest * sqrt(fell))" : "3.14159265 * (cabSky * pow(fell, vec3f(0.72)) + cabRest * sqrt(fell))"};
  let asked = select(i32(cab.value[cab_lightCount].x), 0, seen < 0.0015);
  for (var i = 0; i < ${LAMPS + 1}; i++) {
    if (i >= asked) { break; }
    let lamp = cab.value[cab_lightAt + i]; let to = lamp.xyz - vAt; let far = length(to); let soft = lamp.w / far; let way = to / far; let square = dot(faces, way);
    if (square <= 0.0) { continue; }
    let out_ = cabWayOut(vAt, way, soft, far, fine, lines, linesSampler); var open = out_.w;
    if (open <= 0.0) { continue; }
    if (i == 0 && sunOn > 0.0) { open *= cabSunAtWindow(out_.xyz, seenMap, seenSampler); }
    if (vAt.y < ${d.RODS_TOP}) { open *= cabPastRods(vAt, way, soft, fine); }
    let half_ = normalize(way + eyes); var light = cab.value[cab_lightColor + i].xyz * (open * square / (far * far));
    ${has("VARNISH") ? `if ((varnished || brushed) && i == 0 && sunOn > 0.0) { light *= ${SUN_ON_VARNISH}; }` : ""}
    ${printed ? `if (i == 0 && sunOn > 0.0) { light *= ${SUN_ON_PRINTS}; }` : ""}
    let nh = max(dot(faces, half_), 0.0); let lh = max(dot(way, half_), 0.0); let wide = a * a + 1e-4; let d = nh * nh * (wide - 1.0) + 1.0;
    shone += light;
    sparkled += light * (wide / (d * d * (0.4 + 4.0 * lh * lh * (rough + 0.5))));
  }
  var shines = ${has("AS_CODE") ? "1.0" : has("ROOM") ? "step(0.05, finish.y)" : "0.0"};
  ${has("VARNISH") ? `if (varnished || brushed) {
    let spot = cabSpot(face, spotAt) * 2.3;
    let rubbed = textureSampleLevel(wear, wearSampler, spot, 4.0).b; let scratched = clamp(6.0 * (textureSampleLevel(wear, wearSampler, spot, 0.0).b - rubbed), 0.0, 1.0);
    let spread = cabWayOut(vAt, mirrored, 0.4, 60.0, fine, lines, linesSampler).w; var clear = spread;
    if (!brushed) { clear = cabWayOut(vAt, mirrored, 0.07, 60.0, fine, lines, linesSampler).w; }
    barred = mix(mix(0.85, 0.2, smoothstep(0.32, 0.56, rubbed)) * (clear - 0.5 * spread) + 0.5 * spread, 0.75 * spread, 0.5 * scratched);
    barred *= ${VARNISH_SHINES.toFixed(1)} * mix(0.3, 1.0, smoothstep(0.1, 0.9, mirrored.y));
  } else ` : ""}${has("AS_CODE") ? (has("VARNISH") ? "{ }" : "") : "if (shines < 0.5 && finish.x < 0.43 && seen > 0.0015) { barred = cabWayOut(vAt, mirrored, dullSoft, 60.0, fine, lines, linesSampler).w; }"}
  diffuse += shone;
  specular += sparkled * glint * ${(1 / Math.PI).toFixed(4)};
  for (var i = 0; i < ${EMITTERS}; i++) {
    var way = cab.value[cab_emitAt + i].xyz - vAt; let far = dot(way, way) + 0.004; way *= inverseSqrt(far);
    irradiance += cab.value[cab_emitLight + i].xyz * (max(dot(faces, way), 0.0) * max(-dot(way, cab.value[cab_emitOut + i].xyz), 0.0) / far);
  }
  ${has("BEAM") ? `{
    let reach = ${has("AS_CODE") ? "beams" : "0.55 * max(0.0, seen - 0.05)"} * ${WHOLE.toFixed(3)};
    let wide = a * a + 1e-4; var square = 0.0; var nh = 0.0; var lh = 0.0; var d = 0.0; var on = 1e-4; var rest = reach;
    var way = vec3f(0.0); var half_ = vec3f(0.0); var gleam = vec2f(0.0);${BEAMS.map((b) => glint(b, has("HIGHEST"))).join("")}
    ${has("HIGHEST") ? "" : "gleam *= reach / on;"}
    on = 0.0;${BEHIND.map((b) => glint(b, false)).join("")}
    let daylight = cabSky * (shines * ${(1.9 / 6.6).toFixed(4)});
    specular += daylight * (glint * gleam.x + (1.0 - glint) * gleam.y) * ${(1 / Math.PI).toFixed(4)};
    ${has("AS_CODE") ? "diffuse += daylight * (reach + on);" : ""}
  }` : ""}
  ${has("AS_CODE") ? "if (abs(finish.z - 0.2) < 0.05) { shines = 0.0; specular = vec3f(0.0); }" : `
  let rim = 0.03 + dullSoft;
  var beyond = mix(cab.value[cab_mirrorLand].xyz, mix(cab.value[cab_mirrorLow].xyz, cab.value[cab_mirrorTop].xyz, smoothstep(0.05, 0.9, mirrored.y)), smoothstep(-rim, rim, mirrored.y));
  let dusky = (cabSky * 0.05 + cabRest * 0.35) * (0.25 + 0.75 * smoothstep(0.0, 0.16, seen));
  ${has("VARNISH") ? `beyond = mix(vec3f(dot(beyond, vec3f(0.2126, 0.7152, 0.0722))), beyond, 0.4);
  if (brushed) { radiance += 0.35 * barred * beyond; }
  if (varnished) { specular += (0.04 + 0.96 * cabPow5(1.0 - max(dot(faces, eyes), 0.0))) * (beyond * barred + dusky); } else ` : ""}if (shines < 0.5) { radiance += mix(dusky, beyond, barred); }`}
  return mat4x4<f32>(vec4f(diffuse, shines), vec4f(specular, 0.0), vec4f(irradiance, 0.0), vec4f(radiance, 0.0));
}`; };

/** One for all materials of a cab, whose values are the same. */
const of = new WeakMap<object, Held>();

class CabLighting extends THREE.PhysicalLightingModel {
  ask: (() => { lit: N; room: N | null }) | null = null;
  override isRequired(): boolean { return true; }
  override indirect(builder: N): void {
    const { irradiance, radiance, reflectedLight } = builder.context, { lit: got, room } = this.ask!();
    irradiance.assign(got.element(2).xyz); radiance.assign(got.element(3).xyz);
    if (room) T.If(got.element(0).w.greaterThan(0.5), () => { radiance.addAssign(room); });
    reflectedLight.directDiffuse.addAssign(got.element(0).xyz.mul(T.diffuseColor.rgb.mul(T.metalness.oneMinus()).mul(1 / Math.PI)));
    reflectedLight.directSpecular.addAssign(got.element(1).xyz);
    super.indirect(builder);
  }
}

export function cab(node: N, m: THREE.MeshStandardMaterial, dials: { value: number } | undefined, scene: () => THREE.Scene): void {
  const d = m.defines as Record<string, number | string>, u = uniformsOf(m), key = m.customProgramCacheKey(), [, kind, count] = /cab (\w+) (\d+)/.exec(key)!, parts = Number(count), wears = kind !== "prints" && kind !== "glass", code = "AS_CODE" in d, lightMap = "LIGHT_MAP" in d;
  if (!of.has(u.winAt)) of.set(u.winAt, held("cab", Object.fromEntries(ROWS.map((k) => [k, u[k]]))));
  const values = of.get(u.winAt)!, W = d as Record<string, number | string>;
  const names = T.wgsl(values.names, [values.node]), helpers = T.wgsl(rays(W), [names]);
  const picture = (k: string): N => T.texture(u[k].value as THREE.Texture), all = T.vec3;

  // In the vertex shader.
  const partAt = T.wgslFn("fn cabPart(part: f32) -> mat4x4<f32> { let i = cab_parts + 4 * i32(part + 0.5); return mat4x4<f32>(cab.value[i], cab.value[i + 1], cab.value[i + 2], cab.value[i + 3]); }", [names]);
  const stand = parts ? partAt(T.attribute("part", "float")) : null, { setupPosition } = node;
  node.setupPosition = function (builder: N) {
    if (stand) { T.normalLocal.assign(T.mat3(stand).mul(T.normalGeometry)); }
    return setupPosition.call(this, builder);
  };
  if (stand) node.positionNode = stand.mul(T.vec4(T.positionGeometry, 1)).xyz;
  const vAt = T.varying(stand ? stand.mul(T.vec4(T.positionGeometry, 1)).xyz : T.positionGeometry), vSpot = T.varying(T.positionGeometry), vFace = T.varying(T.normalGeometry), finish = T.varying(T.attribute("finish", "vec4"));

  // In the fragment shader: how the sky falls on it, its paint and what has worn it.
  let fell: N, beams: N = T.float(0);
  if (lightMap) {
    const at = T.varying(T.attribute("lit", "vec2")), map = picture("lightPicture"), root = (off: number) => { const f = map.sample(T.vec2(at.x.mul(0.5).add(off), at.y)).r; return f.mul(f); };
    if (code) { fell = all(root(0)); beams = root(0.5); } else fell = map.sample(at).rgb;
  } else {
    const f = T.varying(T.attribute("falls", "float"));
    fell = all(f.mul(f));
    if (code) { const b = T.varying(T.attribute("beam", "float")); beams = b.mul(b); }
  }
  const spotOn = T.wgslFn("fn cabSpotOn(face: vec3f, spot: vec3f) -> vec2f { return cabSpot(face, spot); }", [helpers]), wearMap = picture("wearMap"), chipMap = picture("chipMap");
  const bare = T.smoothstep(0.3, 0.8, finish.y);
  const paintOf = T.Fn(() => {
    const spot = spotOn(vFace, vSpot).toVar(), worn = wearMap.sample(spot.mul(code ? 1.7 : 3.1)).b.toVar();
    if (!code) return T.vec2(worn, T.smoothstep(finish.z.mul(-0.62).add(1.06), finish.z.mul(-0.62).add(1.09), chipMap.sample(spot.mul(5.3)).r).mul(T.step(0.05, finish.z)));
    return T.vec2(T.mix(0.5, worn, T.min(1, finish.z.mul(2)).mul(0.75).mul(bare.mul(-0.8).add(1))), 0);
  });
  const wornChip = wears ? paintOf().toVar() : T.vec2(0), worn = wornChip.x, chip = wornChip.y;
  node.colorNode = T.Fn(() => {
    const base = T.materialColor.toVar(), colour = base.rgb.toVar();
    if (kind === "cloth") {
      const p = spotOn(vFace, vSpot).div(0.0105).toVar(), c = T.fract(p).mul(4).toVar(), up = T.step(2, c.y), over = T.step(2, c.x), twill = T.step(2, T.mod(T.floor(c.x).add(T.floor(c.y)), 4));
      colour.mulAssign(T.mix(0.1, 1, T.mix(T.mix(over, up, twill), 0.45, T.smoothstep(0.25, 0.9, T.fwidth(p.x).add(T.fwidth(p.y))))));
    }
    if (wears) {
      if ("STAINS" in d) {
        const spot = spotOn(vFace, vSpot), at = spot.mul(Number(d.STAINS)).mul(T.exp2(finish.z.sub(STAINED).mul(1 / CLOSER)));
        colour.mulAssign(T.mix(T.vec3(1), picture("stainMap").sample(at).rgb, T.step(finish.z.sub(STAINED).abs(), 0.05)));
      }
      colour.mulAssign(T.mix(worn.mul(0.12).add(0.93), worn.mul(0.48).add(0.66), bare));
      colour.assign(T.mix(colour, colour.mul(0.5).add(0.2), chip.mul(0.85)));
    }
    return T.vec4(colour, base.a);
  })();
  node.roughnessNode = kind === "glass" ? T.float(0.05) : wears ? finish.x.mul(T.mix(worn.mul(0.42).add(0.8), worn.mul(1.15).add(0.55), bare)) : finish.x;
  const metal = kind === "glass" ? T.float(0) : finish.y;
  node.metalnessNode = "VARNISH" in d ? T.select(finish.y.sub(Number(d.VARNISH)).abs().lessThan(0.01), 0, metal) : metal;
  const own = T.materialEmissive.add(T.diffuseColor.rgb.mul(finish.w).mul(kind === "prints" ? 1 : GLOW));
  node.emissiveNode = dials ? own.mul(T.uniform(dials.value).setGroup(T.renderGroup).onRenderUpdate(() => dials.value)) : own;
  if (wears) {
    const straight = T.uniform(u.normalMatrix_.value).setGroup(T.renderGroup).onRenderUpdate(() => u.normalMatrix_.value);
    node.normalNode = T.Fn(() => {
      const spot = spotOn(vFace, vSpot), g = (code ? wearMap.sample(spot.mul(7)).rg.sub(0.498).mul(0.05).mul(T.step(0.7, finish.z)) : wearMap.sample(spot.mul(5)).rg.sub(0.498).mul(0.03)).toVar(), n = vFace.abs().toVar();
      const t = T.select(n.y.greaterThan(T.max(n.x, n.z)), T.vec3(g.x, 0, g.y), T.select(n.x.greaterThan(n.z), T.vec3(0, g.y, g.x), T.vec3(g, 0)));
      return T.normalize(T.normalView.sub(straight.mul(t)));
    })();
  }

  const ask = T.wgslFn(lit(W, "PRINTED" in d), [helpers]), ledges = picture("ledgeLines"), sun = picture("sunSeen");
  const faces = () => T.cameraWorldMatrix.mul(T.vec4(T.normalView, 0)).xyz, eyes = () => T.cameraWorldMatrix.mul(T.vec4(T.positionViewDirection, 0)).xyz;
  node.setupMaterialLightings = () => [];
  node.setupLightingModel = () => Object.assign(new CabLighting(), {
    ask: () => {
      const n = faces().toVar(), e = eyes().toVar(), got = ask(vAt, n, e, fell, beams, T.diffuseColor.rgb, T.roughness, T.metalness, finish, T.length(T.positionView), vFace, vSpot, ledges, T.sampler(ledges), sun, T.sampler(sun), wearMap, T.sampler(wearMap)).toVar();
      const env = scene().environment;
      const room = "ROOM" in d && env ? T.pmremTexture(env, T.normalize(T.mix(T.reflect(e.negate(), n), n, T.pow4(T.roughness))), T.roughness).rgb.mul(T.uniform(1).setGroup(T.renderGroup).onRenderUpdate(() => scene().environmentIntensity)) : null;
      return { lit: got, room };
    },
  });
}
