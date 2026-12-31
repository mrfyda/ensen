// MAP LAND — the globe and the pieces of country on it, from the pictures of assets/map/
// (tools/menu_map.py), lit by the hour: by day by the sun, at night by the towns.

import * as THREE from "three";

import LANDS from "../../assets/map/lands.json";
import { eastAt, inBox, laid, northAt, onGround, R, upAt } from "./earth.ts";

import type { Heights, Line, Place, Vec } from "./earth.ts";
import type { Near } from "./map-near.ts";

const FILES = import.meta.glob<string>(["../../assets/map/*.webp", "../../assets/map/track*.json", "../../assets/map/films.json"], { query: "?url&no-inline", import: "default", eager: true });
export type LandName = keyof typeof LANDS;

/** Shared by all that is lit. */
export const sun = { value: new THREE.Vector3(1, 0, 0) };

const NAMES = Object.keys(LANDS) as LandName[], wide = (name: LandName) => LANDS[name].box[2] - LANDS[name].box[0];
/** The pieces of country that have all these places, the smallest first. */
export const landsOf = (places: Place[]): LandName[] => NAMES.filter((name) => places.every((p) => inBox(LANDS[name].box, p))).sort((a, b) => wide(a) - wide(b));
/** Whether it lies on a larger one. */
const finer = (name: LandName) => { const [west, south, east, north] = LANDS[name].box; return landsOf([{ lat: south, lon: west }, { lat: north, lon: east }]).length > 1; };

const vec = (v: Vec) => new THREE.Vector3(...v);
export const fileOf = (name: string) => fetch(FILES[`../../assets/map/${name}`]);
async function bitmap(name: string, turned: boolean): Promise<ImageBitmap> {
  return createImageBitmap(await (await fileOf(`${name}.webp`)).blob(), { imageOrientation: turned ? "flipY" : "none", premultiplyAlpha: "none", colorSpaceConversion: "none" });
}
async function picture(name: string, colours = false): Promise<THREE.Texture> {
  const t = new THREE.Texture(await bitmap(name, true));
  if (colours) t.colorSpace = THREE.SRGBColorSpace;
  t.flipY = false;                           // a bitmap has to be turned over when it is read
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

/** `c`: the colour from above. `n`: which way the ground faces, and `l`: where the sun is, both east, north and up. `flat_`: 0 on the level. `town`: its lights. */
const LIT = `
  uniform vec3 sun;
  const vec3 MOON = vec3(-0.546, 0.491, 0.677);
  vec3 lit(vec3 c, vec3 n, vec3 l, float flat_, float town) {
    float day_ = smoothstep(-0.10, 0.10, l.z), low = 1.0 - smoothstep(0.05, 0.5, l.z);
    vec3 s = normalize(vec3(l.xy, max(l.z, 0.30)));
    float shade = max(0.0, dot(n, s)) / max(0.3, s.z), grey = dot(c, vec3(0.3, 0.5, 0.2));
    float sea = smoothstep(0.075, 0.03, c.r) * smoothstep(0.02, 0.0, flat_) * smoothstep(-0.004, 0.012, c.b - c.r);
    c = mix(vec3(grey), c, 0.74);
    vec3 byDay = c * (mix(vec3(1.0), vec3(1.12, 0.80, 0.56), low) * shade * mix(1.30, 1.0, low) + vec3(0.17, 0.21, 0.28));
    vec3 byNight = (grey * vec3(0.20, 0.27, 0.40) + vec3(0.004, 0.007, 0.013)) * (0.35 + 0.9 * max(0.0, dot(n, MOON)));
    vec3 water = mix(vec3(0.0035, 0.0065, 0.0135), mix(vec3(0.022, 0.030, 0.042), vec3(0.012, 0.032, 0.056), smoothstep(0.05, 0.4, l.z)), day_);
    float glow = max(0.0, town - 0.15);
    return mix(mix(byNight, byDay, day_), water, sea) + vec3(1.0, 0.58, 0.24) * (glow * glow * 0.62 + glow * 0.05) * (1.0 - smoothstep(-0.11, 0.06, l.z));
  }`, OUT = "\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n";

/** A sheet of squares, `wide` by `high`, whose points `at` gives by their share from the west and from the north. */
function sheet(wide: number, high: number, at: (x: number, y: number) => Vec): THREE.BufferGeometry {
  const position = new Float32Array(3 * (wide + 1) * (high + 1)), uv = new Float32Array(2 * (wide + 1) * (high + 1)), index = new Uint32Array(6 * wide * high);
  for (let j = 0, k = 0, q = 0; j <= high; j++) for (let i = 0; i <= wide; i++, k++) {
    position.set(at(i / wide, j / high), 3 * k);
    uv.set([i / wide, 1 - j / high], 2 * k);
    if (i < wide && j < high) { index.set([k, k + wide + 1, k + 1, k + 1, k + wide + 1, k + wide + 2], q); q += 6; }
  }
  return new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(position, 3)).setAttribute("uv", new THREE.BufferAttribute(uv, 2)).setIndex(new THREE.BufferAttribute(index, 1));
}

export async function makeGlobe(): Promise<THREE.Object3D[]> {
  const [day, night] = await Promise.all([picture("globe", true), picture("globe-night")]);
  const globe = new THREE.Mesh(sheet(160, 80, (x, y) => upAt(90 - 180 * y, 360 * x - 180).map((v) => v * R) as Vec), new THREE.ShaderMaterial({
    depthWrite: false, uniforms: { day: { value: day }, night: { value: night }, sun },
    vertexShader: "varying vec2 vUv; varying vec3 vN, vE; void main() { vUv = uv; vN = normalize(position); vec4 w = modelMatrix * vec4(position, 1.0); vE = cameraPosition - w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }",
    fragmentShader: `varying vec2 vUv; varying vec3 vN, vE; uniform sampler2D day, night; ${LIT}
      void main() {
        vec3 n = normalize(vN), east = normalize(vec3(n.z, 0.0, -n.x)), north = cross(n, east), l = vec3(dot(sun, east), dot(sun, north), dot(sun, n)), c = texture2D(day, vUv).rgb;
        c = mix(c, vec3(0.0, 0.01, 0.04), smoothstep(0.02, 0.0, c.r + c.g));
        vec3 col = lit(c, vec3(0.0, 0.0, 1.0), l, 0.0, texture2D(night, vUv).r);
        float rim = pow(1.0 - max(0.0, dot(n, normalize(vE))), 3.6);
        gl_FragColor = vec4(mix(col, mix(vec3(0.012, 0.022, 0.05), vec3(0.24, 0.42, 0.74), smoothstep(-0.15, 0.25, l.z)), rim * 0.7), 1.0); ${OUT}
      }`,
  }));
  // It begins a little inside the globe, whose edge is made of straight pieces.
  const HIGH = 1.022, RIM_KM = 14, air = new THREE.Mesh(new THREE.SphereGeometry(R * HIGH, 96, 48), new THREE.ShaderMaterial({
    uniforms: { sun }, side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: "varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }",
    fragmentShader: `varying vec3 vW; uniform vec3 sun;
      void main() {
        vec3 d = normalize(vW - cameraPosition);
        float b = dot(cameraPosition, d), by = sqrt(max(0.0, dot(cameraPosition, cameraPosition) - b * b)), h = clamp((by - ${R}.0) / (${R}.0 * ${HIGH - 1}), 0.0, 1.0);
        float a = by < ${R - RIM_KM}.0 ? 0.0 : pow(1.0 - h, 3.0), s = smoothstep(-0.25, 0.3, dot(normalize(cameraPosition - b * d), sun));
        gl_FragColor = vec4(mix(vec3(0.05, 0.08, 0.2), mix(vec3(0.9, 0.45, 0.25), vec3(0.35, 0.6, 1.0), smoothstep(0.2, 0.7, s)), s) * a * (0.12 + s) * 0.8, 1.0); ${OUT}
      }`,
  }));
  air.renderOrder = 1;
  return [globe, air];
}

/** So many squares of a piece of country from west to east. */
const SQUARES = 300;

export interface Land { mesh: THREE.Mesh; heights: Heights; about: Vec; /** Whether much of it is white. */ snow: boolean; uniforms: Record<"dim" | "sky" | "far" | "close" | "there" | "white", { value: number }> }

/** `near`: the finer pictures there are of it. */
export async function makeLand(name: LandName, near: Near | null = null): Promise<Land> {
  const { box, night, snow } = { snow: false, ...LANDS[name] }, [west, south, east, north] = box, lat = (south + north) / 2, lon = (west + east) / 2, about = onGround(null, lat, lon);
  const [high, day, slope, town] = await Promise.all([bitmap(`${name}-height`, false), picture(name, true), picture(`${name}-slope`), night ? picture(`${name}-night`) : null]);
  const read = new OffscreenCanvas(high.width, high.height).getContext("2d")!;
  read.drawImage(high, 0, 0);
  const { data } = read.getImageData(0, 0, high.width, high.height), heights: Heights = { box, w: high.width, h: high.height, z: Float32Array.from({ length: high.width * high.height }, (_, i) => (data[4 * i] * 256 + data[4 * i + 1]) / 1000) };
  const uniforms = { dim: { value: 0 }, sky: { value: 0 }, far: { value: 1 }, close: { value: 0 }, there: { value: 1 }, white: { value: 1 } };
  const mesh = new THREE.Mesh(
    sheet(SQUARES, Math.round((SQUARES * heights.h) / heights.w), (x, y) => { const p = onGround(heights, north + (south - north) * y, west + (east - west) * x); return p.map((v, i) => v - about[i]) as Vec; }),
    new THREE.ShaderMaterial({
      transparent: true, depthWrite: finer(name),
      uniforms: { ...uniforms, ...near?.uniforms, sun, day: { value: day }, slope: { value: slope }, town: { value: town }, towns: { value: town ? 1 : 0 }, east: { value: vec(eastAt(lon)) }, north: { value: vec(northAt(lat, lon)) }, up: { value: vec(upAt(lat, lon)) } },
      vertexShader: "varying vec2 vUv; varying float vFar; void main() { vUv = uv; vec4 v = modelViewMatrix * vec4(position, 1.0); vFar = length(v.xyz); gl_Position = projectionMatrix * v; }",
      fragmentShader: `varying vec2 vUv; varying float vFar; uniform sampler2D day, slope, town; uniform float towns, dim, sky, far, close, there, white; uniform vec3 east, north, up; ${LIT} ${near?.shader ?? ""}
        void main() {
          // The rise to the east is in the upper half of its picture, and the rise to the north in the lower.
          vec2 rise = vec2(texture2D(slope, vec2(vUv.x, 0.5 + 0.5 * vUv.y)).r, texture2D(slope, vec2(vUv.x, 0.5 * vUv.y)).r) * 2.0 - 1.0;
          rise *= abs(rise) * 3.0;
          vec3 l = vec3(dot(sun, east), dot(sun, north), dot(sun, up)), c = ${near ? "nearer(texture2D(day, vUv).rgb, vUv)" : "texture2D(day, vUv).rgb"};
          // Snow is grey behind words and names, or they could not be read.
          float bright = dot(c, vec3(0.3, 0.5, 0.2));
          c *= mix(min(1.0, (0.13 + 0.09 * bright) / max(bright, 0.01)), 1.0, white);
          vec3 col = lit(c, normalize(vec3(-rise, 1.0)), l, abs(rise.x) + abs(rise.y), towns * texture2D(town, vUv).r * (1.0 - 0.43 * close));
          // From close by at night one goes by the land too, for the lights are only a blur.
          col += c * vec3(0.10, 0.13, 0.19) * close * (1.0 - smoothstep(-0.10, 0.10, l.z)) * (0.5 + 0.8 * max(0.0, dot(normalize(vec3(-rise, 1.0)), MOON)));
          col = mix(col, dot(col, vec3(0.3, 0.5, 0.2)) * vec3(0.42, 0.47, 0.55), dim);
          float haze = 1.0 - exp(-max(0.0, vFar - far * 1.1) / (far * 3.2 + 60.0));
          vec3 air = mix(vec3(0.010, 0.016, 0.030), mix(vec3(0.34, 0.25, 0.20), vec3(0.32, 0.43, 0.58), smoothstep(0.02, 0.35, l.z)), smoothstep(-0.10, 0.10, l.z));
          vec2 edge = min(vUv, 1.0 - vUv);
          gl_FragColor = vec4(mix(col, air, haze * sky), there * smoothstep(0.0, 0.09, min(edge.x, edge.y))); ${OUT}
        }`,
    }));
  mesh.position.set(...about);
  mesh.renderOrder = finer(name) ? 3 : 2;
  mesh.frustumCulled = false;
  high.close();
  return { mesh, heights, about, snow, uniforms };
}

/** Lines laid on a piece of country, about where it is about. */
export const linesOn = ({ heights, about }: Land, lines: Line[]) => laid(lines, heights, about, 0.9, 0.06);
