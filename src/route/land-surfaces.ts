// LAND SURFACES — what the land and what stands on it are made of: ground that
// wears a painted map of its own fields and roads, houses, plants and water.

import * as THREE from "three";

import { shutOut } from "./tunnels.ts";
import { groundTexture, painted, rnd } from "./world-surfaces.ts";

import type { Species } from "./land-things.ts";

/** Metres the grass's texture repeats over: a whole number of them in a tile. */
const GRAIN_M = 625 / 39;
/** What the grass's texture shows on average, as linear light. */
const GRAIN_MEAN = 0.094;
const ATLAS = 4;

export interface LandSurfaces {
  /** Ground wearing `map`, which covers `sizeM` from its south-west corner. With `gone`, squares of it marked there are left out. */
  ground(map: THREE.Texture | null, sizeM: number, gone: THREE.Texture | null): THREE.MeshStandardMaterial;
  walls(gone: THREE.Texture | null): THREE.MeshStandardMaterial;
  roofs(gone: THREE.Texture | null): THREE.MeshStandardMaterial;
  plants: THREE.MeshStandardMaterial;
  deck: THREE.MeshStandardMaterial;
  water: THREE.MeshStandardMaterial;
  shapes: Record<Species, THREE.BufferGeometry>;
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

export function createLandSurfaces(cellM: number): LandSurfaces {
  const grain = groundTexture(), facade = facadeTexture(false), lit = facadeTexture(true), windows = { value: 0 };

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

  return {
    ground(map, sizeM, gone) {
      const m = shutOut(new THREE.MeshStandardMaterial({ map: map ?? BLANK, roughness: 1, side: THREE.DoubleSide }), "ground"), before = m.onBeforeCompile, key = m.customProgramCacheKey();
      m.onBeforeCompile = (shader, renderer) => {
        before.call(m, shader, renderer);
        Object.assign(shader.uniforms, { grain: { value: grain }, sizeM: { value: sizeM } });
        shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nuniform float sizeM;\nvarying vec2 vGrain;\nvarying float vSteep;")
          .replace("#include <uv_vertex>", `#include <uv_vertex>\nvMapUv = vec2(position.x / sizeM, 1.0 + position.z / sizeM);\nvSteep = 1.0 - smoothstep(0.35, 0.72, normal.y);
            vGrain = (normal.y < 0.2 ? vec2(position.x + position.z, position.y) : position.xz) / ${GRAIN_M.toFixed(5)};`);
        // Its colour from the map, its light and dark from the grass; and that twice, at two sizes, so that no pattern shows.
        shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nuniform sampler2D grain;\nvarying vec2 vGrain;\nvarying float vSteep;")
          .replace("#include <map_fragment>", `diffuseColor.rgb *= mix(texture2D(map, vMapUv).rgb, vec3(0.19, 0.165, 0.13), vSteep);          // nothing much grows on a face that steep
            float blades = dot(texture2D(grain, vGrain).rgb, vec3(0.3333)) / ${GRAIN_MEAN};
            float patches = dot(texture2D(grain, vGrain * 0.173 + 0.31).rgb, vec3(0.3333)) / ${GRAIN_MEAN};
            diffuseColor.rgb *= clamp(blades, 0.35, 1.9) * mix(1.0, clamp(patches, 0.5, 1.6), 0.55);`);
      };
      m.customProgramCacheKey = () => `${key} land`;
      return leaveOut(matte(m), gone);
    },
    walls(gone) {
      const m = new THREE.MeshStandardMaterial({ map: facade, emissiveMap: lit, emissive: 0xffffff, vertexColors: true, roughness: 0.92, side: gone ? THREE.DoubleSide : THREE.FrontSide }), key = m.customProgramCacheKey();
      m.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, { windows });
        shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nuniform float windows;").replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance *= windows;");
      };
      m.customProgramCacheKey = () => `${key} house`;
      return leaveOut(matte(m), gone);
    },
    roofs: (gone) => leaveOut(matte(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide })), gone),
    plants: matte(new THREE.MeshStandardMaterial({ map: plantAtlas(), alphaTest: 0.4, alphaToCoverage: true, roughness: 1, side: THREE.DoubleSide })),
    deck: new THREE.MeshStandardMaterial({ color: 0x9a958c, roughness: 0.9, side: THREE.DoubleSide }),
    water: new THREE.MeshStandardMaterial({ color: 0x3d5560, roughness: 0.16, metalness: 0.15 }),
    shapes: { leafy: crossed(0, 0.86), needles: crossed(1, 0.62), palm: crossed(2, 0.62), bush: crossed(3, 1.5), vine: crossed(4, 1.25) },
    windows,
  };
}

const BLANK = (() => {
  const t = new THREE.DataTexture(new Uint8Array([117, 118, 80, 255]), 1, 1);
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
})();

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
    cell(4, () => { trunk(S * 0.55, 14); crown(S * 0.5, S * 0.45, S * 0.42, S * 0.3, 1100, 12, [72, 26, 31]); });
  });
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

/** Four windows by four floors: one to every 3 m of wall, and as many again lit after dark. */
function facadeTexture(lit: boolean): THREE.CanvasTexture {
  return painted(512, 512, (c) => {
    c.fillStyle = lit ? "#000" : "#fff"; c.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 16; i++) {
      const x = (i % 4) * 128, y = (i >> 2) * 128, on = [1, 6, 8, 13, 15].includes(i);
      if (lit) { if (on) { c.fillStyle = i % 2 ? "#d99a4a" : "#e8c48c"; c.fillRect(x + 38, y + 30, 52, 66); } continue; }
      c.fillStyle = "#d9d5cd"; c.fillRect(x, y + 118, 128, 10);
      c.fillStyle = "#c9c4ba"; c.fillRect(x + 32, y + 24, 64, 78);
      const g = c.createLinearGradient(0, y + 28, 0, y + 98); g.addColorStop(0, "#59636d"); g.addColorStop(1, "#2a2f35");
      c.fillStyle = g; c.fillRect(x + 37, y + 29, 54, 68);
      c.fillStyle = "#c9c4ba"; c.fillRect(x + 62, y + 29, 4, 68);
    }
  });
}
