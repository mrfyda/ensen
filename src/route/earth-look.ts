// EARTH LOOK — bare earth and rock on the ground that marks describe (world-builder.ts):
// trodden and gravelly beside the track, bare in patches further out, and rock where a cutting is steep.
//
// Which rock a region has is that of the geological map (network/rock.json). GENERIC: what
// it looks like, how steep earth holds, and that every railway keeps its verge clear.

import * as THREE from "three";

import { BY_TRACK_M } from "./land-things.ts";
import { FLAT, surfacePicture } from "./surface-pictures.ts";

export type Rock = "schist" | "granite" | "limestone" | "basalt" | "earth";

/** Seen in cuttings of the Douro, the Beira Alta, the Oeste and the Algarve: how light and warm rock and earth are, as so many times their pictures, and how much rock there is to be seen. */
const LOOKS: Record<Rock, { picture: "schist" | "boulder"; rock: number[]; earth: number[]; rocky: number }> = {
  schist: { picture: "schist", rock: [0.64, 0.63, 0.6], earth: [0.76, 0.73, 0.69], rocky: 1 },
  granite: { picture: "boulder", rock: [1.02, 0.98, 0.9], earth: [0.98, 0.93, 0.84], rocky: 0.9 },
  limestone: { picture: "boulder", rock: [1.55, 1.45, 1.22], earth: [1.08, 0.95, 0.8], rocky: 0.8 },
  basalt: { picture: "boulder", rock: [0.42, 0.4, 0.38], earth: [0.72, 0.56, 0.44], rocky: 0.8 },
  earth: { picture: "boulder", rock: [1.5, 1.15, 0.78], earth: [0.92, 0.84, 0.73], rocky: 0 },
};

/** The pictures cover so many metres, a whole number of times in a tile, or tiles would not join. */
export const EARTH_M = 625 / 208;
const ROCK_M = 625 / 125;

const picture = (name: string, plain: number) => ({ map: { value: surfacePicture(name, plain) }, normal: { value: surfacePicture(`${name}-normal`, FLAT, true) } });

/** The uniforms of ground on a rock, or where no map tells which. */
export function earthLooks(): (rock: Rock | null) => Record<string, { value: unknown }> {
  const earth = picture("earth", 0x8a7a66), rocks = { schist: picture("schist", 0x8c8780), boulder: picture("boulder", 0x8c8780) };
  return (rock) => {
    const look = LOOKS[rock ?? "earth"], { map, normal } = rocks[look.picture];
    return {
      earthMap: earth.map, earthNormal: earth.normal, rockMap: map, rockNormal: normal, rocky: { value: look.rocky },
      rockTint: { value: new THREE.Vector3(...look.rock) }, earthTint: { value: new THREE.Vector3(...look.earth) },
    };
  };
}

/** Goes after SHORE, whose noise it uses. `vPlace` is the place in a tile, `vClimb` how far ground rises for every metre along. */
export const EARTH = `
  uniform sampler2D earthMap, earthNormal, rockMap, rockNormal;
  uniform vec3 rockTint, earthTint;
  uniform float rocky;
  /** Which way small things on the ground turn its face, in the scene. */
  vec3 leaning = vec3(0.0);
  vec3 earthed(vec3 green, float byTrack, float blades, vec3 up) {
    float bedM = (1.0 - byTrack) * ${BY_TRACK_M.toFixed(1)}, loose = still(vPlace.xz / 3.125, 200.0), broad = still(vPlace.xz / 12.5, 50.0), fine = still(vPlace.xz / 0.78125, 800.0);
    float ragged = 0.9 * (loose - 0.5) + 0.5 * (fine - 0.5) + 0.35 * (clamp(blades, 0.4, 1.6) - 1.0);
    // Kept clear beside the track, and trodden.
    float trodden = 1.0 - smoothstep(-0.5, 0.5, (bedM - mix(3.4, 6.4, broad)) / 2.4 + ragged);
    float climb = vClimb + 0.55 * (broad - 0.5) + 0.4 * ragged, dug = 1.0 - smoothstep(9.0, 15.0, bedM);
    float slid = smoothstep(0.62, 1.0, climb + 0.12 * dug + 0.5 * (fine - 0.5)), face = rocky * smoothstep(0.8, 1.0, climb + 0.16 * dug);
    float worn = 0.7 * smoothstep(0.6, 0.85, broad * 0.5 + loose * 0.3 + fine * 0.2 + 0.1 * dug);
    float bare = max(max(trodden, slid), worn);
    // From above, or from the side it faces most. At the foot of a bank a flat piece can be shaded as steep: a picture from the side would be drawn out on it.
    vec3 cx = dFdx(vPlace), cy = dFdy(vPlace), lies = cross(cx, cy);
    bool east = abs(up.x) > abs(up.z), foot = lies.y * lies.y > 0.6 * dot(lies, lies), level = up.y > 0.62 || foot;
    vec2 at = (level ? vPlace.xz : east ? vPlace.zy : vPlace.xy) / ${EARTH_M.toFixed(5)}, dx = (level ? cx.xz : east ? cx.zy : cx.xy) / ${EARTH_M.toFixed(5)}, dy = (level ? cy.xz : east ? cy.zy : cy.xy) / ${EARTH_M.toFixed(5)};
    // Grass is thin and dry before it ends.
    float dry = smoothstep(0.0, 0.55, max(max(bare, 0.8 * smoothstep(0.3, 0.75, climb)), 1.0 - smoothstep(4.0, 13.0, bedM + 5.0 * ragged)));
    vec3 soil = textureGrad(earthMap, at, dx, dy).rgb;
    green *= mix(1.0, dot(soil, vec3(1.72)), 0.5 * (1.0 - smoothstep(10.0, 15.0, bedM)));
    vec3 colour = mix(green, dot(green, vec3(0.333)) * vec3(1.42, 1.14, 0.62), dry * (0.35 + 0.5 * fine));
    if (bare > 0.003) {
      vec3 coarse = textureGrad(earthMap, at * 0.3125 + 0.37, dx * 0.3125, dy * 0.3125).rgb;
      soil *= earthTint * (0.55 + 0.45 * coarse / vec3(0.254, 0.195, 0.133)) * mix(0.82, 1.12, broad);
      // By the ballast lies what falls off it, and dust of brakes.
      soil = mix(soil, vec3(dot(soil, vec3(0.333))) * vec3(0.86, 0.8, 0.74), 0.55 * (1.0 - smoothstep(2.4, 4.6, bedM + 2.0 * ragged)));
      vec2 n = textureGrad(earthNormal, at, dx, dy).xy * 2.0 - 1.0;
      leaning += (level ? vec3(n.x, 0.0, -n.y) : east ? vec3(0.0, n.y, n.x) : vec3(n.x, n.y, 0.0)) * bare * 1.4;
      colour = mix(colour, soil, bare);
    }
    if (face > 0.003) {
      vec2 on = (foot ? vPlace.xz : east ? vPlace.zy : vPlace.xy) / ${ROCK_M.toFixed(2)}, ox = (foot ? cx.xz : east ? cx.zy : cx.xy) / ${ROCK_M.toFixed(2)}, oy = (foot ? cy.xz : east ? cy.zy : cy.xy) / ${ROCK_M.toFixed(2)};
      vec3 stone = textureGrad(rockMap, on, ox, oy).rgb, large = textureGrad(rockMap, on * 0.36 + 0.21, ox * 0.36, oy * 0.36).rgb;
      stone = mix(vec3(dot(stone, vec3(0.3333))), stone, 0.7) * rockTint * (0.5 + 0.5 * large / 0.24) * mix(0.8, 1.1, broad);
      vec2 n = textureGrad(rockNormal, on, ox, oy).xy * 2.0 - 1.0;
      // Earth and moss keep to its ledges.
      float ledge = smoothstep(0.25, 0.6, n.y + 0.5 * (loose - 0.4));
      face *= 1.0 - 0.6 * ledge;
      leaning = mix(leaning, (foot ? vec3(n.x, 0.0, -n.y) : east ? vec3(0.0, n.y, n.x) : vec3(n.x, n.y, 0.0)) * 1.3, face);
      colour = mix(colour, stone, face);
    }
    return colour;
  }`;
