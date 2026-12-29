// LAND SURFACES — what the land and what stands on it are made of: ground that
// wears a painted map of its own fields and roads, houses, plants and water.

import * as THREE from "three";

import { EARTH, earthLooks } from "./earth-look.ts";
import { facingsTexture } from "./facings.ts";
import { shutOut } from "./tunnels.ts";
import { FLAT, surfacePicture } from "./surface-pictures.ts";
import { BANK, SHORE, shoreLook } from "./shore-look.ts";
import { EDGE_M, RISES, VINES_APART_M, WIDEST_M } from "./land-things.ts";
import { waterSurface } from "./water.ts";
import { groundTexture, painted, rnd } from "./world-surfaces.ts";

import type { Rock } from "./earth-look.ts";
import type { Species } from "./land-things.ts";

/** Metres the grass's texture repeats over: a whole number of them in a tile. */
const GRAIN_M = 625 / 39;
/** What the grass's texture shows on average, as linear light. */
const GRAIN_MEAN = 0.094;
const ATLAS = 4;

interface LandSurfaces {
  /**
   * Ground wearing `map`, which covers `sizeM` from its south-west corner. With `gone`, squares of it marked there are left out.
   * With `marks` (land-things.ts) it has roads, rows of vines, and earth and `rock` by the track; `baseM` is the height above the sea that it is measured from.
   */
  ground(map: THREE.Texture | null, sizeM: number, gone: THREE.Texture | null, marks?: THREE.Texture | null, baseM?: number, rock?: Rock | null): THREE.MeshStandardMaterial;
  houses(gone: THREE.Texture | null): THREE.MeshStandardMaterial;
  plants: THREE.MeshStandardMaterial;
  deck: THREE.MeshStandardMaterial;
  /** Walls of thin stones, of cut ones, and plastered or of concrete. */
  walls: Record<"rubble" | "ashlar" | "plaster", THREE.MeshStandardMaterial>;
  water: THREE.MeshStandardMaterial;
  shapes: Record<Species, THREE.BufferGeometry>;
  /** What each shuts out of the sky, as a disc: cards on their edge shut out nothing. */
  crowns: Record<Species, THREE.BufferGeometry>;
  /** How many windows are lit: 0 by day. */
  windows: { value: number };
}

/** Takes the sky's glare off leaves and earth, which mirror nothing: seen along their face they would shine. */
export function matte<M extends THREE.Material>(m: M): M {
  const before = m.onBeforeCompile, key = m.customProgramCacheKey();
  m.onBeforeCompile = (shader, renderer) => {
    before.call(m, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace("#include <lights_fragment_end>", "#include <lights_fragment_end>\nreflectedLight.indirectSpecular = vec3(0.0);\nreflectedLight.directSpecular *= 0.2;");
  };
  m.customProgramCacheKey = () => `${key} matte`;
  return m;
}

const stoneReach = { value: 1 };
/** Leaves less of its reach to each stone where all of them pass too fast to be seen singly: `blurM` is how far they run while seen once. Returns how much. */
export const thinAtSpeed = (blurM: number) => (stoneReach.value = 1 - 0.75 * THREE.MathUtils.smoothstep(blurM, 0.1, 0.36));

/** Lets each of many copies shrink away as it comes out of its own `reach` from the eye (m). */
export function thinOut<M extends THREE.Material>(m: M): M {
  const before = m.onBeforeCompile, key = m.customProgramCacheKey();
  m.onBeforeCompile = (shader, renderer) => {
    before.call(m, shader, renderer);
    shader.uniforms.stoneReach = stoneReach;
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nattribute float reach;\nuniform float stoneReach;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\n#ifdef USE_INSTANCING\ntransformed *= 1.0 - smoothstep(0.7, 1.0, length((modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz) / (reach * stoneReach));\n#endif");
  };
  m.customProgramCacheKey = () => `${key} thinOut`;
  return m;
}

export function createLandSurfaces(cellM: number): LandSurfaces {
  const grain = groundTexture(), earth = earthLooks(), facings = facingsTexture(), windows = { value: 0 };

  /** Leaves out what lies in tiles that are there in full. */
  function leaveOut<M extends THREE.Material>(m: M, gone: THREE.Texture | null): M {
    if (!gone) return m;
    const before = m.onBeforeCompile, key = m.customProgramCacheKey();
    m.onBeforeCompile = (shader, renderer) => {
      before.call(m, shader, renderer);
      Object.assign(shader.uniforms, { inFull: { value: gone }, cellM: { value: cellM } });
      shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nuniform float cellM;\nvarying vec2 vCell;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvCell = vec2(position.x, -position.z) / cellM;");
      shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nuniform sampler2D inFull;\nvarying vec2 vCell;")
        .replace("#include <clipping_planes_fragment>", "#include <clipping_planes_fragment>\nif (texture2D(inFull, vCell).r > 0.5) discard;");
    };
    m.customProgramCacheKey = () => `${key} leaveOut`;
    return m;
  }

  /** A wall in a picture that covers so many metres. */
  function built(name: string, metres: number): THREE.MeshStandardMaterial {
    const map = surfacePicture(name, 0x8f877b), normalMap = surfacePicture(`${name}-normal`, FLAT, true);
    for (const t of [map, normalMap]) t.repeat.set(1 / metres, 1 / metres);
    return matte(shutOut(new THREE.MeshStandardMaterial({ map, normalMap, vertexColors: true, color: new THREE.Color(1.5, 1.5, 1.5), roughness: 0.95 })));
  }

  return {
    ground(map, sizeM, gone, marks = null, baseM = 0, rock = null) {
      const bare = new THREE.MeshStandardMaterial({ map: map ?? BLANK, roughness: 1, side: THREE.DoubleSide }), m = shutOut(bare, gone ? "inside" : "ground"), before = m.onBeforeCompile, key = m.customProgramCacheKey();
      m.onBeforeCompile = (shader, renderer) => {
        before.call(m, shader, renderer);
        Object.assign(shader.uniforms, { grain: { value: grain }, sizeM: { value: sizeM }, ...(marks && { marks: { value: marks }, baseM: { value: baseM }, ...earth(rock), ...shoreLook }) });
        shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nuniform float sizeM;\nvarying vec2 vGrain;\nvarying float vSteep;\nvarying vec3 vPlace;\nvarying float vClimb;\nvarying vec3 vUp;")
          .replace("#include <uv_vertex>", `#include <uv_vertex>\nvPlace = position; vUp = normal; vClimb = length(normal.xz) / max(normal.y, 0.05);\nvMapUv = vec2(position.x / sizeM, 1.0 + position.z / sizeM);\nvSteep = 1.0 - smoothstep(0.35, 0.72, normal.y);
            vGrain = (normal.y < 0.2 ? vec2(position.x + position.z, position.y) : position.xz) / ${GRAIN_M.toFixed(5)};`);
        // Its colour from the map, its light and dark from the grass; and that twice, at two sizes, so that no pattern shows.
        shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `#include <common>\nuniform sampler2D grain;\nvarying vec2 vGrain;\nvarying float vSteep;\nvarying vec3 vPlace;\nvarying float vClimb;\nvarying vec3 vUp;${marks ? MARKED + SHORE + EARTH + BANK : ""}`)
          .replace("#include <map_fragment>", `diffuseColor.rgb *= mix(texture2D(map, vMapUv).rgb, vec3(0.19, 0.165, 0.13), vSteep);          // nothing much grows on a face that steep
            float blades = dot(texture2D(grain, vGrain).rgb, vec3(0.3333)) / ${GRAIN_MEAN};
            float patches = dot(texture2D(grain, vGrain * 0.173 + 0.31).rgb, vec3(0.3333)) / ${GRAIN_MEAN};
            float rough = clamp(blades, 0.35, 1.9) * mix(1.0, clamp(patches, 0.5, 1.6), 0.55);
            ${marks ? "vec4 mark = texture2D(marks, vMapUv);\nvec3 lies = normalize(vUp);\ndiffuseColor.rgb = bank(onMarks(diffuseColor.rgb, rough, blades, mark, lies), vHere, blades, max(length(dFdx(vHere.xz)), length(dFdy(vHere.xz))));" : "diffuseColor.rgb *= rough;"}`)
          .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>${marks ? "\nnormal = normalize(normal + (viewMatrix * vec4(leaning, 0.0)).xyz);" : ""}`);
      };
      m.customProgramCacheKey = () => `${key} land${marks ? " marked" : ""}`;
      return leaveOut(matte(m), gone);
    },
    houses(gone) {
      const m = shutOut(new THREE.MeshStandardMaterial({ vertexColors: true, emissive: 0xffffff, roughness: 0.92 })), before = m.onBeforeCompile, key = m.customProgramCacheKey();
      m.onBeforeCompile = (shader, renderer) => {
        before.call(m, shader, renderer);
        Object.assign(shader.uniforms, { facings: { value: facings }, windows });
        shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vFacing;").replace("#include <uv_vertex>", "#include <uv_vertex>\nvFacing = uv;");
        shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nuniform mediump sampler2DArray facings;\nuniform float windows;\nvarying vec2 vFacing;")
          .replace("#include <color_fragment>", "vec4 facing = texture(facings, vec3(vFacing, floor(vColor.a * 255.0 + 0.5)));\ndiffuseColor.rgb *= vColor.rgb * facing.rgb;")
          .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance = vec3(0.82, 0.5, 0.22) * vColor.rgb * facing.a * windows;");
      };
      m.customProgramCacheKey = () => `${key} house`;
      return leaveOut(matte(m), gone);
    },
    plants: matte(shutOut(new THREE.MeshStandardMaterial({ map: plantAtlas(), alphaTest: 0.4, alphaToCoverage: true, roughness: 1, side: THREE.DoubleSide }), "leaves")),
    deck: shutOut(new THREE.MeshStandardMaterial({ color: 0x9a958c, vertexColors: true, roughness: 0.9, side: THREE.DoubleSide })),
    walls: { rubble: built("rubble", 1.9), ashlar: built("ashlar", 2.1), plaster: built("formwork", 5) },
    water: waterSurface(),
    shapes: { leafy: crossed(0, 0.86), needles: crossed(1, 0.62), palm: crossed(2, 0.62), bush: crossed(3, 1.5), vine: hedge(4), reed: crossed(5, 1.1) },
    crowns: { leafy: crown(0.37, 0.55), needles: crown(0.26, 0.75), palm: crown(0.24, 0.8), bush: crown(0.6, 0.6), reed: crown(0.45, 0.5), vine: new THREE.PlaneGeometry(2.3, 0.5).rotateX(-Math.PI / 2).translate(0, 0.7, 0) },
    windows,
  };
}

/** What the marks of land-things.ts make of the ground: roads with a sharp edge at any distance, and terraces of vines. */
const MARKED = `
  uniform sampler2D marks;
  uniform float baseM;
  /** A band from \`lo\` to \`hi\` of something that repeats once for every 1 of \`at\`; where that is finer than the screen, how much of it the band is. */
  float band(float at, float lo, float hi, float fine) {
    float f = fract(at), s = max(fine, 0.02);
    return mix(smoothstep(lo - s, lo + s, f) * (1.0 - smoothstep(hi - s, hi + s, f)), hi - lo, smoothstep(0.3, 0.7, fine));
  }
  vec3 earthed(vec3 green, float byTrack, float blades, vec3 up);
  vec3 onMarks(vec3 ground, float rough, float blades, vec4 mark, vec3 up) {
    vec3 colour = earthed(ground * rough, mark.a, blades, up);
    if (mark.b > 0.12) {
      float rise = floor((mark.b * 255.0 - 40.0) / 30.0 + 0.5);
      float climb = ${RISES.slice(1).map((h, i) => `rise < ${(i + 1.5).toFixed(1)} ? ${h.toFixed(2)} : `).join("")}1.0;
      climb /= exp2(clamp(floor(log2(climb / max(vClimb, 0.001) / ${WIDEST_M.toFixed(1)}) + 1.0), 0.0, 4.0));
      float rows = rise < 0.5 ? vPlace.x / ${VINES_APART_M.toFixed(2)} : (vPlace.y + baseM) / climb, fine = fwidth(rows);
      // A row of vines, the bare path beside it, and the bank down to the next. Together they are as light as the field.
      float vines = band(rows, 0.3, 0.72, fine), bank = band(rows, 0.76, 0.98, fine), wall = rise < 0.5 ? 0.0 : band(rows / 6.0 + 0.04, 0.0, 0.09, fine / 6.0);
      colour = ground * mix(1.0, rough, 0.6) * mix(mix(vec3(1.28, 1.2, 1.14), vec3(0.66, 0.9, 0.5), vines), vec3(0.95, 0.8, 0.66), bank);
      colour = mix(colour, vec3(0.2, 0.18, 0.145) * mix(1.0, blades, 0.5), wall);
    }
    float inside = (mark.r - 0.5) * ${(2 * EDGE_M).toFixed(1)}, soft = clamp(fwidth(inside), 0.03, 1.2);
    // On a bank the map's road has slid down from beside it.
    float carries = 1.0 - smoothstep(0.42, 0.62, vClimb);
    if (mark.r > 0.02 && carries > 0.0) {
      float path = 1.0 - step(0.25, mark.g), main = step(0.75, mark.g);
      vec3 verge = mix(vec3(0.27, 0.25, 0.215), vec3(0.2, 0.175, 0.13), main), tar = mix(vec3(0.115, 0.112, 0.108), vec3(0.24, 0.2, 0.145), path);
      colour = mix(colour, verge * mix(1.0, blades, 0.35), smoothstep(-1.1 - soft, -1.1 + soft, inside) * (1.0 - path) * carries);
      colour = mix(colour, tar * mix(1.0, blades, 0.22 + 0.3 * path), smoothstep(-soft, soft, inside) * carries);
      colour = mix(colour, vec3(0.42), carries * main * (1.0 - smoothstep(0.05, 0.05 + soft, abs(inside - 0.4))) * min(1.0, 0.06 / soft));
    }
    return colour;
  }`;

const BLANK = (() => {
  const t = new THREE.DataTexture(new Uint8Array([117, 118, 80, 255]), 1, 1);
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
})();

const crown = (radius: number, high: number) => new THREE.CircleGeometry(radius, 9).rotateX(-Math.PI / 2).translate(0, high, 0);

/** A plant one metre tall: three upright cards across each other, showing one picture of the atlas. */
function crossed(cell: number, wide: number): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], index: number[] = [], [u0, v0] = [(cell % ATLAS) / ATLAS, 1 - (Math.floor(cell / ATLAS) + 1) / ATLAS];
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI) / 3, c = (Math.cos(a) * wide) / 2, s = (Math.sin(a) * wide) / 2, k = 4 * i;
    pos.push(-c, 0, -s, c, 0, s, c, 1, s, -c, 1, -s);
    // Lit like a round crown, not like the cards.
    nor.push(-c * 0.9, 0.35, -s * 0.9, c * 0.9, 0.35, s * 0.9, c * 0.6, 0.9, s * 0.6, -c * 0.6, 0.9, -s * 0.6);
    uv.push(u0, v0, u0 + 1 / ATLAS, v0, u0 + 1 / ATLAS, v0 + 1 / ATLAS, u0, v0 + 1 / ATLAS);
    index.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  return g;
}

/** A length of a row of vines, one metre tall and along x: two cards nearly on each other. */
function hedge(cell: number): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], index: number[] = [], [u0, v0] = [(cell % ATLAS) / ATLAS, 1 - (Math.floor(cell / ATLAS) + 1) / ATLAS], HALF = 1.15;
  for (const [i, lean] of [0.13, -0.13].entries()) {
    const k = 4 * i;
    pos.push(-HALF, 0, -lean, HALF, 0, lean, HALF, 1, lean, -HALF, 1, -lean);
    for (const up of [0.5, 0.5, 0.95, 0.95]) nor.push(0, up, i ? 0.3 : -0.3);
    uv.push(u0, v0, u0 + 1 / ATLAS, v0, u0 + 1 / ATLAS, v0 + 1 / ATLAS, u0, v0 + 1 / ATLAS);
    index.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  return g;
}

function plantAtlas(): THREE.CanvasTexture {
  const S = 512, t = painted(S * ATLAS, S * ATLAS, (ctx) => {
    const cell = (i: number, draw: () => void) => {
      ctx.save();
      ctx.translate((i % ATLAS) * S, Math.floor(i / ATLAS) * S);
      ctx.beginPath(); ctx.rect(2, 2, S - 4, S - 4); ctx.clip();
      draw();
      ctx.restore();
    };
    const trunk = (from: number, wide: number) => { ctx.fillStyle = "#4b4136"; ctx.fillRect(S / 2 - wide / 2, from, wide, S - from); };
    /** Leaves thrown over an ellipse, the lower ones darker. */
    const crown = (cx: number, cy: number, rx: number, ry: number, n: number, size: number, [h, s, l]: number[]) => {
      for (let i = 0; i < n; i++) {
        const a = rnd(0, 7), r = Math.sqrt(Math.random()), x = cx + Math.cos(a) * r * rx, y = cy + Math.sin(a) * r * ry, up = (cy - y) / ry;
        ctx.fillStyle = `hsl(${h + rnd(-9, 9)} ${s + rnd(-6, 6)}% ${l + up * 9 + rnd(-6, 6)}%)`;
        ctx.beginPath(); ctx.ellipse(x, y, size * rnd(0.6, 1.3), size * rnd(0.4, 0.8), rnd(0, 3), 0, 7); ctx.fill();
      }
    };
    const LEAF = [82, 24, 27], PINE = [96, 24, 21];
    cell(0, () => {
      trunk(S * 0.6, 26);
      for (const [x, y, r] of [[0.5, 0.3, 0.3], [0.28, 0.46, 0.22], [0.72, 0.45, 0.23], [0.45, 0.58, 0.24], [0.6, 0.6, 0.2]]) crown(x * S, y * S, r * S, r * S * 0.85, 900, 9, LEAF);
    });
    // The pines of this coast: a bare trunk under a flat crown.
    cell(1, () => {
      trunk(S * 0.3, 20);
      for (const [x, y, r] of [[0.5, 0.2, 0.42], [0.35, 0.3, 0.28], [0.66, 0.32, 0.28], [0.5, 0.42, 0.24]]) crown(x * S, y * S, r * S, r * S * 0.45, 950, 7, PINE);
    });
    cell(2, () => {
      trunk(S * 0.22, 22);
      ctx.lineCap = "round";
      for (let i = 0; i < 34; i++) {
        const a = rnd(-0.6, Math.PI + 0.6), r = rnd(150, 235);
        ctx.strokeStyle = `hsl(${88 + rnd(-8, 8)} 26% ${rnd(20, 36)}%)`; ctx.lineWidth = rnd(8, 16);
        ctx.beginPath(); ctx.moveTo(S / 2, S * 0.22);
        ctx.quadraticCurveTo(S / 2 + Math.cos(a) * r * 0.6, S * 0.22 - Math.sin(a) * r * 0.8 - 40, S / 2 + Math.cos(a) * r, S * 0.24 - Math.sin(a) * r * 0.5 + 70);
        ctx.stroke();
      }
    });
    cell(3, () => { for (const [x, y, r] of [[0.5, 0.62, 0.34], [0.25, 0.74, 0.22], [0.76, 0.72, 0.22], [0.5, 0.86, 0.3]]) crown(x * S, y * S, r * S, r * S * 0.75, 800, 10, [78, 20, 29]); });
    // Reeds, dry at the tips in winter.
    cell(5, () => {
      ctx.lineCap = "round";
      for (let i = 0; i < 90; i++) {
        const x = S * (0.5 + rnd(-0.34, 0.34)), lean = rnd(-60, 60), high = S * rnd(0.45, 0.94), dry = rnd(0, 1), g = ctx.createLinearGradient(0, S, 0, S - high);
        g.addColorStop(0, "hsl(66 20% 17%)"); g.addColorStop(1, `hsl(${62 - 16 * dry + rnd(-6, 6)} ${24 - 2 * dry}% ${28 + 16 * dry}%)`);
        ctx.strokeStyle = g; ctx.lineWidth = rnd(5, 9);
        ctx.beginPath(); ctx.moveTo(x, S); ctx.quadraticCurveTo(x + lean * 0.2, S - high * 0.6, x + lean, S - high); ctx.stroke();
        if (i % 3 === 0) { ctx.fillStyle = `hsl(38 18% ${38 + 10 * dry}%)`; ctx.beginPath(); ctx.ellipse(x + lean, S - high, 7, 24, lean / 300, 0, 7); ctx.fill(); }
      }
    });
    // Vines along a wire, from edge to edge.
    cell(4, () => {
      for (const x of [0.12, 0.37, 0.62, 0.87]) { ctx.fillStyle = "#4b4136"; ctx.fillRect(x * S, S * 0.5, 9, S * 0.5); crown(x * S + 4, S * 0.42, S * 0.17, S * 0.3, 420, 13, [70, 22, 31]); }
      ctx.fillStyle = "#7d7a70"; ctx.fillRect(0, S * 0.36, S, 3);
    });
  });
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}
