// SALOON — the inside of a car as it is seen through its windows, in the light of its own
// lamps: bright under them and dull at the floor, and no two windows quite the same.
//
// The lamps burn day and night. What changes is the eye, which opens in the dark: `saloonNight`
// says how far, and in a tunnel each car goes by where it is itself (`shutOut`).
//
// ASSUMED: how bright each type is, and the colour of its lamps where its model has no photo for it.

import * as THREE from "three";

/** How far the eye is open for the dark, 0 to 1. */
export const saloonNight = { value: 0 };
/** How much brighter a saloon looks at night than by day, and its lamps; how much of its colours is left; and of the tint of its windows. By eye. */
const NIGHT = 1.5, LAMPS_NIGHT = 3, COLOURS = 0.58, TINT = 0.1;
/** How far the eye is open where a car is, in a shader that `shutOut` tells how dark it is there. */
export const EYES = "max(saloonNight, gone)";

/** Lengthwise rows of lamps, metres from the middle; and the length of one lamp with the gap to the next. */
const ROW_M = 0.46, LAMP_M = 1.6;

const FROM_LAMPS = `
  vec2 across = vInside.yz, lampAt = vec2(vLampY, ${ROW_M});
  vec2 a = lampAt - across, b = vec2(lampAt.x, -lampAt.y) - across;
  vec3 facing = normalize(vFacing);
  float da = max(length(a), 0.14), db = max(length(b), 0.14);
  float lit = (abs(dot(facing.yz, a / da)) + 0.5 * abs(facing.x)) / da + (abs(dot(facing.yz, b / db)) + 0.5 * abs(facing.x)) / db;
  float high = clamp(1.0 - (vLampY - vInside.y) / 2.1, 0.0, 1.0);
  float one = vInside.x / ${LAMP_M}, which = floor(one), gap = abs(fract(one) - 0.5) * 2.0;
  float uneven = (0.74 + 0.42 * fract(sin(which * 12.9898 + floor(vInside.z + 4.0) * 4.1) * 43758.5453)) * (1.0 - 0.3 * high * smoothstep(0.7, 1.0, gap));
  outgoingLight *= tint * (0.42 * lit + mix(0.08, 0.5, high * high)) * mix(0.55, 1.0, smoothstep(0.1, 0.55, high)) * uneven;`;

/** Coated glass is toughened, which leaves it a little wavy, unless it is said to be flat: how far it leans, along the car and up. By eye. */
const WAVY = `
  #if defined( COATED ) && ! defined( FLAT )
    normal = normalize(normal + normalMatrix * vec3(0.006 * sin(vInside.x * 3.1 + 2.0 * sin(vInside.y * 2.3 + vInside.x * 0.7)), 0.007 * sin(vInside.x * 5.3 + vInside.y * 3.0 + vInside.z) + 0.004 * sin(vInside.x * 11.9), 0.0));
  #endif`;
/** Seen from inside, across the car, a window is a dim mirror of the saloon at night, and by day nothing. */
const MIRRORED = `
  float eyes = ${EYES};
  diffuseColor.a *= mix(1.0, ${TINT.toFixed(1)}, eyes);
  if (!gl_FrontFacing) {
    float slant = 1.0 - abs(dot(normalize(vViewPosition), normal)), high = smoothstep(1.9, 3.1, vInside.y);
    float lamp = smoothstep(0.06, 0.02, abs(fract(vInside.y * 2.3 + 0.3) - 0.5)) * high;
    outgoingLight = tint * eyes * (0.06 + 0.4 * slant * slant * slant) * (0.35 + 0.75 * high + 1.5 * lamp) * (0.8 + 0.4 * fract(sin(floor(vInside.x / ${LAMP_M}) * 78.233) * 43758.5453));
    diffuseColor.a = 0.0;
  }
  #include <opaque_fragment>`;

/** Nothing on it: with this for whatever has no picture, and both sides drawn of all, one shader does for everything inside. */
export const plain = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
plain.needsUpdate = true;

type Inside = { nightly: { value: number } } & Record<"burns" | "twoSided", { value: boolean }>;
const insides = new WeakMap<THREE.Material, Inside>();
/** What sets something inside a car apart from the rest there. */
export const insideOf = (m: THREE.Material): Inside | undefined => insides.get(m);

function inside(color: THREE.ColorRepresentation, more: THREE.MeshBasicMaterialParameters, tint: THREE.Color, is: "lit" | "lamp", night: number): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ color, map: plain, ...more, side: THREE.DoubleSide });
  Object.assign(m.userData, { saloon: is, tint: tint.getHex() });
  const own = { nightly: { value: night }, burns: { value: is === "lamp" }, twoSided: { value: more.side === THREE.DoubleSide } };
  insides.set(m, own);
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { tint: { value: tint }, ...own, saloonNight });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float lampY;\nvarying vec3 vInside;\nvarying vec3 vFacing;\nvarying float vLampY;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvInside = position;\nvFacing = normal;\nvLampY = lampY;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vInside;\nvarying vec3 vFacing;\nvarying float vLampY;\nuniform vec3 tint;\nuniform float saloonNight;\nuniform float nightly;\nuniform bool burns;\nuniform bool twoSided;")
      .replace("#include <opaque_fragment>", `if (!gl_FrontFacing && !twoSided) discard;
        if (!burns) {${FROM_LAMPS}
        }
        float eyes = ${EYES};
        outgoingLight = mix(vec3(dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722))), outgoingLight, mix(1.0, ${COLOURS}, eyes)) * mix(1.0, nightly, eyes);
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => "saloon";
  return m;
}

export interface Interior {
  /** Of whatever stands inside. */
  lit(color: THREE.ColorRepresentation, more?: THREE.MeshBasicMaterialParameters): THREE.MeshBasicMaterial;
  /** Of the lamps themselves. */
  lamps: THREE.MeshBasicMaterial;
  /** Of windows, tinted, through which so much of all that is not seen. */
  glass(color: THREE.ColorRepresentation, opacity: number, more?: THREE.MeshPhysicalMaterialParameters & { coat?: Coat; flat?: boolean }): THREE.MeshPhysicalMaterial;
}

/** The share of red, green and blue that a window mirrors to who stands square before it; `specularIntensity` lessens it for panes that are drawn with others. */
export type Coat = readonly [red: number, green: number, blue: number];
/** Of windows coated against the sun, which mirror what stands beside the line as well as the sky. By eye. */
export const COATED: Coat = [0.2, 0.31, 0.3];

/** What one type of car has inside, whose lamps are of a colour and so bright by day. `night` is for one with dark walls. */
export function litSaloon(lampColor: THREE.ColorRepresentation, power = 2, night = NIGHT): Interior {
  const color = new THREE.Color(lampColor), tint = color.clone().multiplyScalar(1 / Math.max(color.r, color.g, color.b));
  return {
    lit: (c, more = {}) => inside(c, more, tint, "lit", night),
    lamps: inside(color.clone().multiplyScalar(power), {}, tint, "lamp", LAMPS_NIGHT),
    glass(c, opacity, { coat, flat, ...more } = {}) {
      const m = new THREE.MeshPhysicalMaterial({
        color: c, roughness: 0.05, ior: 1.9, transparent: true, opacity, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
        side: THREE.DoubleSide, forceSinglePass: true, ...more,
      });
      Object.assign(m.userData, { saloon: "glass", tint: tint.getHex() });
      if (coat) { m.specularColor.setRGB(...coat).multiplyScalar(((m.ior + 1) / (m.ior - 1)) ** 2); m.defines!.COATED = ""; if (flat) m.defines!.FLAT = ""; }
      // What is behind it has lost its brightest by then: the glass is made clearer, not the lamps brighter.
      m.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, { tint: { value: tint }, saloonNight });
        shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vInside;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvInside = position;");
        shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vInside;\nuniform vec3 tint;\nuniform float saloonNight;\nuniform mat3 normalMatrix;")
          .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>${WAVY}`)
          .replace("#include <opaque_fragment>", MIRRORED);
      };
      m.customProgramCacheKey = () => "saloon glass";
      return m;
    },
  };
}

export const ofSaloon = (m: THREE.Material): "lit" | "lamp" | "glass" | undefined => m.userData.saloon;

/** Under how high a row of lamps each corner of what is inside a car stands, for `lit`: the lowest one over it. */
export function underLamps(inside: THREE.BufferGeometry, lamps: THREE.BufferGeometry[]): void {
  const rows = lamps.map((g) => { g.computeBoundingBox(); return g.boundingBox!; }), p = inside.getAttribute("position"), out = new Float32Array(p.count);
  for (let i = 0; i < p.count; i += 3) {
    const [x, y] = [0, 1].map((k) => (p.getComponent(i, k) + p.getComponent(i + 1, k) + p.getComponent(i + 2, k)) / 3), here = rows.filter(({ min, max }) => x > min.x - 0.1 && x < max.x + 0.1);
    const over = (here.length ? here : rows).map(({ min }) => min.y).sort((a, b) => a - b);
    out.fill(over.find((v) => v > y - 0.12) ?? over.at(-1) ?? 3.2, i, i + 3);
  }
  inside.setAttribute("lampY", new THREE.BufferAttribute(out, 1));
}
