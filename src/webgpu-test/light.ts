// PROTOTYPE — the light that everything in the world reads through `shutOut` (tunnels.ts), in WGSL: the sun's four maps (sun-shadows.ts),
// the open sky (sky-shade.ts), the haze (haze.ts), the windows of trains (window-light.ts) and platform lamps; and the sky itself (daylight.ts, skies.ts).

import * as THREE from "three/webgpu";

import { haze } from "../route/haze.ts";
import { skyLook } from "../route/skies.ts";
import { skyMaps } from "../route/sky-shade.ts";
import { sunMaps } from "../route/sun-shadows.ts";
import { lampLight, openAirM } from "../route/tunnels.ts";
import { windowMaps } from "../route/window-light.ts";
import { held } from "./held.ts";
import { darkness } from "./shut-out.ts";
import { depthOfFog, uniformsOf } from "./values.ts";
import { T } from "./tsl.ts";

import type { N } from "./tsl.ts";
import type { Kind } from "./values.ts";

const { skyMap: _skyMap, ...sky } = skyMaps, { windowMap: _windowMap, ...windows } = windowMaps, { cloudMap: _cloudMap, ...clouds } = skyLook;
const air = held("air", { ...haze, ...sky, ...sunMaps, ...windows, ...clouds, openAirM, lampOutside: lampLight.outside, lampInside: lampLight.inside });
const names = T.wgsl(air.names, [air.node]);
/** What the game's renderer has drawn of the sun's shadows, the open sky and the windows: bench.ts puts copies of them here. */
export const pictures = { sun: null as THREE.DepthTexture | null, sky: null as THREE.Texture | null, windows: null as THREE.Texture | null };

const HAZE = T.wgsl(`
fn airRim(way: vec3f, up: f32) -> vec3f {
  let toSun = max(dot(normalize(way.xz + 1e-5), normalize(air.value[air_hazeSun].xz + 1e-5)) * 0.5 + 0.5, 0.0);
  return mix(air.value[air_hazeLow].xyz, air.value[air_hazeGlow].xyz, toSun * toSun * toSun * toSun * toSun * exp(-up * 3.2));
}`, [names]);
const SKY = T.wgsl(`
fn skySeen(k: i32, at: vec2f, m: texture_2d<f32>, s: sampler) -> vec4f {
  let on = clamp(fract(at / air.value[air_skySizeM + k].x + air.value[air_skyAt + k].xy), vec2f(0.000488), vec2f(0.999512));
  return textureSampleLevel(m, s, vec2f((on.x + f32(k)) * 0.5, on.y), 0.0);
}
fn skyOpen(seen: vec4f, y: f32) -> f32 {
  let over = y - air.value[air_skyLevel].x - seen.r; let under = mix(seen.b, seen.a, clamp((-over - 2.0) / 3.0, 0.0, 1.0));
  return mix(1.0 - (1.0 - seen.g) * exp(-max(over, 0.0) / 1.7), under, smoothstep(0.25, 0.8, -over));
}
fn skyWithin(here: vec2f, k: i32) -> f32 { let off = abs(here - air.value[air_skyMid + k].xy) / air.value[air_skySizeM + k].x; return 1.0 - smoothstep(0.29, 0.37, max(off.x, off.y)); }
fn skylight(here: vec3f, faces: vec3f, m: texture_2d<f32>, s: sampler) -> f32 {
  let at = here.xz + faces.xz * 0.6; let near = skyWithin(here.xz, 0); let far = skyWithin(here.xz, 1); var open = 1.0;
  if (far > 0.0 && near < 1.0) { open = mix(1.0, skyOpen(skySeen(1, at, m, s), here.y), far); }
  if (near > 0.0) { open = mix(open, skyOpen(skySeen(0, at, m, s), here.y), near); }
  return open;
}
fn skyOver(here: vec3f, m: texture_2d<f32>, s: sampler) -> f32 { return here.y - air.value[air_skyLevel].x - skySeen(0, here.xz, m, s).r; }
fn skyBarred(here: vec3f, way: vec3f, m: texture_2d<f32>, s: sampler) -> f32 {
  var barred = 0.0; var far = 3.0;
  for (var i = 0; i < 6; i++) {
    let at = here + way * far;
    if (skyWithin(at.xz, 1) <= 0.0) { break; }
    barred = max(barred, smoothstep(-0.05, 0.05, (air.value[air_skyLevel].x + skySeen(1, at.xz, m, s).r - at.y) / far));
    far *= 2.1;
  }
  return barred;
}`, [names]);
const PX = (0.83 / 4096).toFixed(8);
export const sunlight = T.wgslFn(`fn sunlight(here: vec3f, faces: vec3f, eye: vec3f, m: texture_depth_2d, s: sampler_comparison) -> f32 {
  var lit = 0.0; var left = 1.0; let far = distance(here, eye);
  for (var i = select(select(2, 1, far < air.value[air_sunFar + 1].x), 0, far < air.value[air_sunFar].x); i < 3; i++) {
    let at = sunPlace(i, here + faces * air.value[air_sunOff + i].x); let w = left * sunIn(at);
    if (w > 0.0) { lit += w * sunSoft(at - vec3f(0.0, 0.0, 0.00012), vec2f(f32(i & 1), f32(i >> 1)), m, s); left -= w; }
    if (left <= 0.0) { break; }
  }
  lit += left;
  if (lit > 0.0) {
    let at = sunPlace(3, here + faces * air.value[air_sunOff + 3].x); let w = sunIn(at);
    if (w > 0.0) { lit *= mix(1.0, textureSampleCompareLevel(m, s, (at.xy + 1.0) * 0.5, at.z - 0.0006), w); }
  }
  return lit;
}`, [T.wgsl(`
fn sunPlace(i: i32, p: vec3f) -> vec3f { let k = air_sunAt + 4 * i; return air.value[k].xyz * p.x + air.value[k + 1].xyz * p.y + air.value[k + 2].xyz * p.z + air.value[k + 3].xyz; }
fn sunIn(at: vec3f) -> f32 { let o = abs(at.xy - 0.5) * 2.0; return select(0.0, 1.0 - smoothstep(0.84, 0.97, max(o.x, o.y)), at.z < 1.0); }
fn sunSoft(at: vec3f, quarter: vec2f, m: texture_depth_2d, s: sampler_comparison) -> f32 {
  let p = (at.xy + quarter) * 0.5;
  return 0.25 * (textureSampleCompareLevel(m, s, p + ${PX}, at.z) + textureSampleCompareLevel(m, s, p - ${PX}, at.z) + textureSampleCompareLevel(m, s, p + vec2f(${PX}, -${PX}), at.z) + textureSampleCompareLevel(m, s, p + vec2f(-${PX}, ${PX}), at.z));
}`, [names])]);

/** Columns: what is left of the sky's light; of what is mirrored; what the land puts in its place; light from lamps and windows. */
const indirect = (kind: Kind, mirrors: boolean) => { const train = kind === "train" || kind === "other"; return T.wgslFn(`fn worldLit(here: vec3f, faces: vec3f, eye: vec3f, gone: f32, dark: f32, lamp: f32, rough: f32, m: texture_2d<f32>, s: sampler, w: texture_2d<f32>, ws: sampler) -> mat4x4<f32> {
  var open = (1.0 - gone) * skylight(here, faces, m, s);
  ${train ? "open *= mix(mix(0.25, 0.65, length(faces.xz)), 1.0, smoothstep(0.2, 1.3, skyOver(here, m, s)));" : ""}
  let dim = open + (1.0 - gone - open) * vec3f(0.36, 0.31, 0.25);
  var kept = dim; var land = vec3f(0.0);
  ${mirrors ? `let polish = 1.0 - smoothstep(0.2, 0.65, rough);
  if (polish > 0.0 && gone < 1.0) {
    let barred = skyBarred(here, normalize(reflect(normalize(here - eye), faces) + vec3f(0.0, 0.02, 0.0)), m, s);
    kept = mix(dim, vec3f((1.0 - barred) * (1.0 - gone)), polish);
    land = air.value[air_landLight].xyz * (mix(0.35, 1.0, open) * barred * (1.0 - gone) * polish);
  }` : ""}
  var more = abs(lamp) * select(mix(air.value[air_lampOutside].xyz, air.value[air_lampInside].xyz, dark), vec3f(2.2, 0.98, 0.17), lamp < 0.0) * mix(0.5 + 0.5 * faces.y + 0.28 * length(faces.xz) + 0.16 * max(-faces.y, 0.0), 1.0, 0.6 * dark);
  if (air.value[air_windowOn].x > 0.0) {
    let at = (here.xz - air.value[air_windowMid].xy) / 192.0 + 0.5; let lit = textureSampleLevel(w, ws, at, 0.0);
    ${train ? "more += vec3f(1.0, 0.85, 0.71) * (1.0 * lit.g * length(faces.xz) * (1.0 - smoothstep(2.6, 5.0, here.y - lit.a / (lit.r + lit.g + 1e-4))));" : `
    let all = lit.r + lit.g + 1e-4; let up = here.y - lit.a / all; let side = length(faces.xz);
    let rise = vec2f(textureSampleLevel(w, ws, at + vec2f(0.00293, 0.0), 0.0).g, textureSampleLevel(w, ws, at + vec2f(0.0, 0.00293), 0.0).g) - lit.g;
    let away = vec3f(rise / (length(rise) + 0.02 * all), 0.88).xzy;
    let level = mix(lit.r, lit.g, clamp((up + 0.25) / 1.15, 0.0, 1.0)) * exp(0.45 * min(up, 0.0)) * (1.0 - smoothstep(1.1 + 1.5 * side, 2.4 + 2.6 * side, up));
    more += vec3f(1.0, 0.85, 0.71) * (2.27 * level * max(0.0, dot(faces, away)));`}
  }
  return mat4x4<f32>(vec4f(dim, 0.0), vec4f(kept, 0.0), vec4f(land, 0.0), vec4f(more, 0.0));
}`, [SKY]); };
const throughAir = T.wgslFn(`fn throughAir(light: vec3f, to: vec3f, metres: f32, gone: f32) -> vec3f {
  return mix(airRim(normalize(to), 0.02), light, exp(-mix(metres, min(metres, air.value[air_openAirM].x), gone) / air.value[air_hazeM].x));
}`, [HAZE]);

const toWorld = (v: N): N => T.cameraWorldMatrix.mul(T.vec4(v, 0)).xyz;

class WorldLighting extends THREE.PhysicalLightingModel {
  kind: Kind = "inside"; mirrors = false; matte = false;
  override isRequired(): boolean { return true; }
  override direct(light: N, builder: N): void {
    const sun = light.lightNode?.light?.isDirectionalLight;
    if (!sun) { super.direct(light, builder); return; }
    const gone = darkness(this.kind).fragment.oneMinus(), shaded = builder.object.receiveShadow && pictures.sun ? T.Fn(() => {
      const map = T.texture(pictures.sun!), lit = T.float(1).toVar();
      T.If(gone.greaterThan(0).and(T.normalView.dot(light.lightDirection).greaterThan(0)), () => { lit.assign(sunlight(T.positionWorld, toWorld(T.normalViewGeometry), T.cameraPosition, map, T.samplerComparison(map))); });
      return lit;
    })() : T.float(1);
    super.direct({ ...light, lightColor: light.lightColor.mul(gone).mul(shaded).toVar() } as never, builder as never);
  }
  override indirect(builder: N): void {
    const { irradiance, radiance, reflectedLight } = builder.context, { dark, lamp, fragment } = darkness(this.kind), map = T.texture(pictures.sky!), lit = T.texture(pictures.windows!);
    const got = indirect(this.kind, this.mirrors)(T.positionWorld, toWorld(T.normalView), T.cameraPosition, fragment, dark, lamp, T.roughness, map, T.sampler(map), lit, T.sampler(lit)).toVar();
    irradiance.assign(irradiance.mul(got.element(0).xyz).add(got.element(3).xyz));
    radiance.assign(radiance.mul(got.element(1).xyz).add(got.element(2).xyz));
    (this.clearcoatRadiance as N)?.assign((this.clearcoatRadiance as N).mul(got.element(1).xyz).add(got.element(2).xyz));
    super.indirect(builder);
    if (this.matte) { reflectedLight.indirectSpecular.assign(T.vec3(0)); reflectedLight.directSpecular.mulAssign(0.2); }
  }
}

export function worldLight(node: N, m: THREE.Material, key: string): void {
  const [, kind, mirrors] = /shutOut (\w+) (\w+)/.exec(key)!;
  node.setupLightingModel = () => Object.assign(new WorldLighting(node.useClearcoat), { kind, mirrors: mirrors === "true", matte: key.includes(" matte") });
  node.setupOutput = (_: N, out: N): N => {
    const seen = (m as THREE.MeshStandardMaterial).fog ? T.vec4(throughAir(out.rgb, T.positionWorld.sub(T.cameraPosition), depthOfFog(), darkness(kind as Kind).fragment), out.a) : out;
    return m.premultipliedAlpha ? T.premultiplyAlpha(seen) : seen;
  };
}

const SKIES = T.wgsl(`
fn cloudsAt(way: vec3f, c: texture_2d<f32>, s: sampler) -> vec2f {
  let sun = air.value[air_hazeSun].xyz; let turn = atan2(way.z, way.x) - atan2(sun.z, sun.x); let up = asin(min(way.y, 1.0)) * 0.636620;
  let at = vec2f(turn * 0.159155 + 0.5, clamp(up, 0.0005, 0.9995) * 0.5);
  var hides = textureSampleLevel(c, s, at + vec2f(0.0, 0.5), 0.0).r; let bright = textureSampleLevel(c, s, at, 0.0).r;
  hides *= 1.0 - air.value[air_sunBare].x * 0.9 * exp(-pow(acos(clamp(dot(way, sun), -1.0, 1.0)) / 0.11, 2.0));
  return vec2f(hides * air.value[air_cloudy].x, pow(bright, 1.5) * ${(1.8 ** 0.75).toFixed(3)});
}
fn skyWith(way: vec3f, cloud: vec2f) -> vec3f {
  let up = max(way.y, 0.0); let toSun = max(dot(way, air.value[air_hazeSun].xyz), 0.0); let rim = airRim(way, up);
  let clear = mix(rim, air.value[air_skyTop].xyz, 1.0 - exp(-up * 3.6));
  let lit = cloud.y * (air.value[air_cloudSun].xyz + 0.62 * mix(air.value[air_hazeLow].xyz, air.value[air_hazeGlow].xyz, pow(toSun, 3.0)));
  return mix(clear, mix(rim, lit, 1.0 - exp(-up * 16.0)), cloud.x);
}`, [HAZE]);
const skyThatWay = T.wgslFn(`fn skyThatWay(to: vec3f, disc: vec3f, calm: f32, c: texture_2d<f32>, s: sampler) -> vec3f {
  let way = normalize(to); var cloud = vec2f(0.0);
  if (air.value[air_cloudy].x > 0.0 && way.y >= 0.0) { cloud = cloudsAt(way, c, s); }
  var sky = skyWith(way, cloud); let near = max(dot(way, air.value[air_hazeSun].xyz), 0.0);
  sky += disc * (1.0 - 0.9 * cloud.x) * (smoothstep(0.99994, 0.99998, near) * 30.0 * air.value[air_sunBare].x + pow(near, 700.0) * 0.8 + pow(near, 60.0) * 0.10);
  if (calm > 0.0) { sky = mix(mix(sky, vec3f(dot(sky, vec3f(0.2126, 0.7152, 0.0722))), calm), air.value[air_landLight].xyz, smoothstep(0.0, 0.1, -way.y)); }
  return sky;
}`, [SKIES]);

/** daylight.ts's dome. */
export function dome(m: THREE.Material): N {
  // three.js binds no sampler for a picture that is read without a filter, which the one that stands for no clouds is.
  const none = skyLook.cloudMap.value; none.minFilter = none.magFilter = THREE.LinearFilter;
  const it = new THREE.MeshBasicNodeMaterial() as N, u = uniformsOf(m), at = (k: string) => T.uniform(u[k].value).setGroup(T.renderGroup).onRenderUpdate(() => u[k].value), map = T.texture(skyLook.cloudMap.value);
  map.onRenderUpdate?.(() => { map.value = skyLook.cloudMap.value; });
  Object.assign(it, { side: m.side, depthWrite: false, fog: false });
  it.vertexNode = T.modelViewProjection.xyww;
  // Not `fragmentNode`: DirectRenderPipeline does no tone mapping of that.
  it.colorNode = T.vec4(skyThatWay(T.varying(T.positionGeometry), at("disc"), at("calm"), map, T.sampler(map)), 1);
  return it;
}

/** How much of the sky a place sees that faces no way. */
export function skyOnly(here: N): N { const map = T.texture(pictures.sky!); return skyAsked(here, T.vec3(0), map, T.sampler(map)); }
const skyAsked = T.wgslFn("fn skyAsked(here: vec3f, faces: vec3f, m: texture_2d<f32>, s: sampler) -> f32 { return skylight(here, faces, m, s); }", [SKY]);

/** Leaves, which the sun comes round and through (plant-look.ts's LEAVES_LIT). `lit`: what was asked at their corners already. */
class LeavesLighting extends THREE.PhysicalLightingModel {
  out: N; shade: N; lit: { sun: N; sky: N } | null = null;
  override isRequired(): boolean { return true; }
  override direct(light: N, builder: N): void {
    if (!light.lightNode?.light?.isDirectionalLight) { super.direct(light, builder); light.reflectedLight.directSpecular.mulAssign(1); return; }
    const sunward = toWorld(light.lightDirection).toVar(), map = pictures.sun && T.texture(pictures.sun);
    const seen = this.lit?.sun ?? (builder.object.receiveShadow && map ? sunlight(T.positionWorld.add(sunward.mul(this.out).div(T.max(T.length(sunward.xz), 0.35))), T.vec3(0), T.cameraPosition, map, T.samplerComparison(map)) : T.float(1));
    const faced = T.normalView.dot(light.lightDirection).toVar(), behind = T.positionViewDirection.dot(light.lightDirection).negate().max(0).toVar();
    light.reflectedLight.directDiffuse.addAssign(light.lightColor.mul(T.diffuseColor.rgb.div(Math.PI)).mul(T.mix(this.shade.x, 1, seen)).mul(T.max(faced.mul(0.12).add(0.26), faced.mul(0.62).add(0.38)).add(T.vec3(1, 1.05, 0.6).mul(behind.mul(behind).mul(0.35)))));
  }
  override indirect(builder: N): void {
    const { irradiance, radiance, reflectedLight } = builder.context, open = T.mix(this.shade.y, 1, this.lit?.sky ?? skyOnly(T.positionWorld)), dim = open.add(open.oneMinus().mul(T.vec3(0.36, 0.31, 0.25)));
    irradiance.mulAssign(dim); radiance.mulAssign(dim);
    super.indirect(builder);
    reflectedLight.indirectSpecular.assign(T.vec3(0)); reflectedLight.directSpecular.mulAssign(0.2);
  }
}
export function leavesLight(node: N, m: THREE.Material, out: N, shade: N, lit: { sun: N; sky: N } | null): void {
  node.setupLightingModel = () => Object.assign(new LeavesLighting(), { out, shade, lit });
  node.setupOutput = (_: N, colour: N): N => ((m as THREE.MeshStandardMaterial).fog ? T.vec4(throughAir(colour.rgb, T.positionWorld.sub(T.cameraPosition), depthOfFog(), T.float(0)), colour.a) : colour);
}
