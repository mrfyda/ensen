// SKIES — a few kinds of sky, one of which a drive has from beginning to end. GENERIC, as
// nothing here knows the weather: the date and the place choose it, so that the same
// drive always has the same one, and clouds are commoner in winter.
//
// The clouds are photographed (assets/skies/, made by tools/skies.py). Everything else
// about a sky is worked out in daylight.ts.

import * as THREE from "three";

const FILES = import.meta.glob<string>("../../assets/skies/*.webp", { query: "?url", import: "default", eager: true });

export interface SkyKind {
  /** The picture of its clouds, if it has any. */
  clouds: string | null;
  /** How much of the sun comes through, whether the sun itself is seen, and how much brighter a picture of it is taken. */
  sun: number; bare: boolean; exposure: number;
  /** How much of the glow round the sun is seen. */
  glow: number;
  /** How far off the air leaves a third of a thing's own light (m). */
  hazeM: number;
  /** How often it is chosen, in winter and in summer. */
  often: readonly [winter: number, summer: number];
}

export const SKY_KINDS: Record<string, SkyKind> = {
  clear: { clouds: null, sun: 1, bare: true, exposure: 1, glow: 1, hazeM: 13_000, often: [22, 46] },
  few: { clouds: "few", sun: 1, bare: true, exposure: 1, glow: 1, hazeM: 15_000, often: [22, 24] },
  fleece: { clouds: "fleece", sun: 0.96, bare: true, exposure: 1, glow: 1, hazeM: 13_000, often: [16, 14] },
  heaps: { clouds: "heaps", sun: 0.92, bare: true, exposure: 1, glow: 1, hazeM: 15_000, often: [16, 9] },
  veil: { clouds: "veil", sun: 0.62, bare: false, exposure: 1.12, glow: 0.6, hazeM: 10_000, often: [12, 5] },
  grey: { clouds: "grey", sun: 0.07, bare: false, exposure: 1.55, glow: 0.12, hazeM: 7000, often: [12, 2] },
};

/** The kind of sky of a day somewhere: the same over about a hundred kilometres. */
export function skyOf(day: Date, lat: number, lon: number): string {
  let h = 2166136261;
  for (const c of `${day.toISOString().slice(0, 10)} ${Math.floor(lat)} ${Math.floor(lon)}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h ^= h >>> 12;
  const summer = 0.5 - 0.5 * Math.cos((2 * Math.PI * (day.getUTCMonth() + 0.5)) / 12), kinds = Object.entries(SKY_KINDS), often = kinds.map(([, { often: [w, s] }]) => w + summer * (s - w));
  let left = ((h >>> 0) / 2 ** 32) * often.reduce((a, b) => a + b);
  return kinds[often.findIndex((v) => (left -= v) < 0)]?.[0] ?? "clear";
}

/** Its clouds, or null for a sky without: a half sphere from the horizon up, twice over, with the sun's bearing in the middle. */
export async function cloudPicture({ clouds }: SkyKind): Promise<THREE.Texture | null> {
  if (!clouds) return null;
  const answer = await fetch(FILES[`../../assets/skies/${clouds}.webp`]);
  if (!answer.ok) throw new Error(`status of ${answer.status}`);
  const bitmap = await createImageBitmap(await answer.blob(), { imageOrientation: "flipY", premultiplyAlpha: "none", colorSpaceConversion: "none" }), t = new THREE.Texture(bitmap);
  t.flipY = false; t.wrapS = THREE.RepeatWrapping; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  t.onUpdate = () => bitmap.close();
  return t;
}

export const noClouds = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
noClouds.needsUpdate = true;
/** What every shader that shows or mirrors the sky reads, with haze.ts: the colour overhead, the clouds, how much of them has come, and their light by day. */
export const skyLook = { skyTop: { value: new THREE.Color() }, cloudMap: { value: noClouds as THREE.Texture }, cloudy: { value: 0 }, cloudSun: { value: new THREE.Color() }, sunBare: { value: 1 } };

/** The brightest a cloud is written as in its picture. */
const MOST = 1.8;
/** The light that comes from a way, but for the sun's own. Needs haze.ts's HAZE before it. */
export const SKY = `
  uniform vec3 skyTop, cloudSun; uniform sampler2D cloudMap; uniform float cloudy, sunBare;
  /** The clouds that way: how much they hide, and how bright they are. */
  vec2 cloudsAt(vec3 way) {
    if (cloudy <= 0.0 || way.y < 0.0) return vec2(0.0);
    float turn = atan(way.z, way.x) - atan(hazeSun.z, hazeSun.x), up = asin(min(way.y, 1.0)) * ${(2 / Math.PI).toFixed(6)};
    vec2 at = vec2(turn * ${(0.5 / Math.PI).toFixed(6)} + 0.5, clamp(up, 0.0005, 0.9995) * 0.5);
    float hides = textureLod(cloudMap, at + vec2(0.0, 0.5), 0.0).r, bright = textureLod(cloudMap, at, 0.0).r;
    // None before the sun where it shines, or it would not.
    hides *= 1.0 - sunBare * 0.9 * exp(-pow(acos(clamp(dot(way, hazeSun), -1.0, 1.0)) / 0.11, 2.0));
    return vec2(hides * cloudy, pow(bright, 1.5) * ${(MOST ** 0.75).toFixed(3)});
  }
  vec3 skyWith(vec3 way, vec2 cloud) {
    float up = max(way.y, 0.0), toSun = max(dot(way, hazeSun), 0.0);
    vec3 rim = skyRim(way, up), clear = mix(rim, skyTop, 1.0 - exp(-up * 3.6));
    // Lit by the sun by day, and after it has gone by what glows where it went. Those low down are far off, behind the haze.
    vec3 lit = cloud.y * (cloudSun + 0.62 * mix(hazeLow, hazeGlow, pow(toSun, 3.0)));
    return mix(clear, mix(rim, lit, 1.0 - exp(-up * 16.0)), cloud.x);
  }
  vec3 skyLight(vec3 way) { return skyWith(way, cloudsAt(way)); }`;
