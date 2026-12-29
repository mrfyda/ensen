// HAZE — the air between the eye and what is far off. It is the colour of the sky behind
// it, all round, so that the land goes over into the sky without a line; and it takes the
// light away evenly, so that nothing near is greyed.

import * as THREE from "three";

/** What the land throws back of the light that falls on it, all of it together. */
export const landLight = { landLight: { value: new THREE.Color() } };
/** The sky just above the horizon, away from the sun and towards it, which way that is, and how far off a third of a thing's own light is left (m). */
export const haze = { hazeLow: { value: new THREE.Color() }, hazeGlow: { value: new THREE.Color() }, hazeSun: { value: new THREE.Vector3(0, 1, 0) }, hazeM: { value: 12_000 } };

/** `skyRim` is how the sky's own shader has it too, `up` being the sine of the height over the horizon. */
export const HAZE = `
  uniform vec3 hazeLow, hazeGlow, hazeSun; uniform float hazeM;
  vec3 skyRim(vec3 way, float up) {
    float toSun = max(dot(normalize(way.xz + 1e-5), normalize(hazeSun.xz + 1e-5)) * 0.5 + 0.5, 0.0);
    return mix(hazeLow, hazeGlow, toSun * toSun * toSun * toSun * toSun * exp(-up * 3.2));
  }
  vec3 throughAir(vec3 light, vec3 way, float metres) { return mix(skyRim(way, 0.02), light, exp(-metres / hazeM)); }`;
