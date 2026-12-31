// SKY SHADE — how much of the sky each place near the train sees: less at the foot of a
// wall or a tree, beside a platform and in a cutting, and little under a roof.
//
// Worked out once for each place, by the graphics card: what stands there is drawn from
// above as heights, and from every point of that it is found how high the things around it
// rise. Two maps, a fine one near the eye and a coarse one round it, in blocks that stay
// where they are in the world; as the train goes on, blocks behind it are used for what is ahead.
// Both maps lie in one picture, side by side.

import * as THREE from "three";

import { SKY_LAYER } from "./layers.ts";

import type { Place } from "./ribbon.ts";

/** Metres to a pixel of each map, and how far ahead of the eye its middle is, as a share of its size. */
const MAPS = [{ texelM: 0.2, ahead: 0.22 }, { texelM: 0.8, ahead: 0.12 }] as const;
const BLOCK_PX = 128, BLOCKS = 8, MARGIN_PX = 64, WHOLE_PX = BLOCK_PX + 2 * MARGIN_PX;
/** Heights are kept above a level near the train's, which is moved on once it is this far off (m). */
const LEVEL_M = 40;
/** Below what covers a place, how much sky is seen from there is known at these depths (m). */
const DEPTHS_M = [2, 5];
const WAYS = 16, STEPS = 11;

const blank = () => { const t = new THREE.DataTexture(new Float32Array([-1e4, 1, 1, 1]), 1, 1, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t; };
/** The picture; and of each map in it, where the scene's origin is, its middle in the scene, and its size (m); and the level that heights are above, as seen from the scene. */
export const skyMaps = {
  skyMap: { value: blank() as THREE.Texture }, skyAt: { value: MAPS.map(() => new THREE.Vector2()) }, skyMid: { value: MAPS.map(() => new THREE.Vector2()) },
  skySizeM: { value: MAPS.map(({ texelM }) => texelM * BLOCK_PX * BLOCKS) }, skyLevel: { value: 0 },
};

const HEIGHTS = {
  vertexShader: `uniform float level; varying float vHigh;
    void main() {
      vec4 at = vec4(position, 1.0);
      #ifdef USE_INSTANCING
        at = instanceMatrix * at;
      #endif
      at = modelMatrix * at;
      vHigh = at.y - level;
      gl_Position = projectionMatrix * viewMatrix * at;
    }`,
  fragmentShader: "varying float vHigh; void main() { gl_FragColor = vec4(vHigh + 1000.0, 0.0, 0.0, 1.0); }",           // where there is nothing it is 0
};

const OPEN = {
  vertexShader: "void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }",
  fragmentShader: `
    uniform sampler2D heights; uniform float texelM; uniform ivec2 corner;
    float high(ivec2 at) { float h = texelFetch(heights, clamp(at, ivec2(0), ivec2(${WHOLE_PX - 1})), 0).r; return h > 0.0 ? h - 1000.0 : -1e4; }
    void main() {
      ivec2 here = ivec2(gl_FragCoord.xy) - corner + ${MARGIN_PX};
      float top = high(here), open = 0.0;
      vec2 under = vec2(0.0), depth = vec2(${DEPTHS_M.map((v) => v.toFixed(1)).join(", ")});
      for (int w = 0; w < ${WAYS}; w++) {
        float a = (float(w) + 0.5) * ${((2 * Math.PI) / WAYS).toFixed(6)};
        vec2 way = vec2(cos(a), sin(a)), edge = vec2(-1.0), beyond = vec2(0.0);
        float rise = 0.0, r = 1.0;
        for (int i = 0; i < ${STEPS}; i++) {
          float h = high(here + ivec2(round(way * r))), m = r * texelM;
          rise = max(rise, (h - top) / m);
          // From under a roof: out to its edge the sky is shut out, and past it whatever stands there does.
          for (int k = 0; k < 2; k++) {
            float up = h - (top - depth[k]);
            if (edge[k] < 0.0) { if (up < 0.4) edge[k] = depth[k] / m; }
            else beyond[k] = max(beyond[k], up / m);
          }
          r = max(r + 1.0, r * 1.46);
        }
        open += 1.0 / (1.0 + rise * rise);
        for (int k = 0; k < 2; k++) if (edge[k] > 0.0) under[k] += max(0.0, edge[k] * edge[k] / (1.0 + edge[k] * edge[k]) - beyond[k] * beyond[k] / (1.0 + beyond[k] * beyond[k]));
      }
      // Between a place in the open and an edge over it the two are mixed: there is nothing over the one, so it says what it sees itself.
      float beside = top;
      for (int k = 0; k < 9; k++) beside = max(beside, high(here + ivec2(k % 3 - 1, k / 3 - 1)));
      if (beside > top + 0.5) under = max(under, vec2(open));
      gl_FragColor = vec4(top, open / ${WAYS}.0, under / ${WAYS}.0);
    }`,
};

interface Block { i: number; j: number; due: boolean }
interface Level { texelM: number; blockM: number; ahead: number; leftPx: number; blocks: Block[] }

export class SkyShade {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly levels: Level[];
  private readonly heights = new THREE.WebGLRenderTarget(WHOLE_PX, WHOLE_PX, { format: THREE.RedFormat, type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  private readonly target = new THREE.WebGLRenderTarget(MAPS.length * BLOCK_PX * BLOCKS, BLOCK_PX * BLOCKS, { type: THREE.HalfFloatType, depthBuffer: false });
  private readonly tall = new THREE.ShaderMaterial({ ...HEIGHTS, uniforms: { level: { value: 0 } }, side: THREE.DoubleSide });
  private readonly open = new THREE.ShaderMaterial({ ...OPEN, uniforms: { heights: { value: this.heights.texture }, texelM: { value: 1 }, corner: { value: new THREE.Vector2() } }, depthTest: false, depthWrite: false });
  private readonly from = new THREE.OrthographicCamera();
  private readonly flat = new THREE.Scene();
  private readonly plain = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private level = NaN;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene) {
    this.renderer = renderer; this.scene = scene;
    this.levels = MAPS.map(({ texelM, ahead }, n) => ({
      texelM, ahead, leftPx: n * BLOCK_PX * BLOCKS, blockM: texelM * BLOCK_PX, blocks: Array.from({ length: BLOCKS * BLOCKS }, () => ({ i: NaN, j: NaN, due: true })),
    }));
    skyMaps.skyMap.value = this.target.texture;
    this.open.uniforms.corner.value = [0, 0];
    this.flat.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.open));
    this.from.layers.set(SKY_LAYER);
  }

  /** Something was built in the world, so many metres round a place. */
  touch(x: number, y: number, radiusM: number): void {
    for (const { blocks, blockM } of this.levels) for (const b of blocks) {
      if (Math.abs((b.i + 0.5) * blockM - x) < radiusM + blockM && Math.abs((b.j + 0.5) * blockM + y) < radiusM + blockM) b.due = true;
    }
  }

  /** Brings the maps up to date for an eye that looks a way, drawing at most so many blocks. `nose` is where the scene's origin is in the world. */
  follow(nose: Place, eye: THREE.Vector3, way: THREE.Vector3, most: number): void {
    if (!(Math.abs(nose.z - this.level) < LEVEL_M)) {
      this.level = Math.round(nose.z);
      for (const { blocks } of this.levels) for (const b of blocks) b.due = true;
    }
    skyMaps.skyLevel.value = this.level - nose.z;
    const far = Math.hypot(way.x, way.z) || 1, due: { level: Level; i: number; j: number; block: Block; near: number }[] = [];
    for (const [n, level] of this.levels.entries()) {
      const { blockM, ahead, blocks } = level, sizeM = blockM * BLOCKS, x = eye.x + (way.x / far) * ahead * sizeM, z = eye.z + (way.z / far) * ahead * sizeM;
      skyMaps.skyAt.value[n].set(rest(nose.x, sizeM) / sizeM, rest(-nose.y, sizeM) / sizeM);
      skyMaps.skyMid.value[n].set(x, z);
      const [i0, j0] = [x + nose.x, z - nose.y].map((v) => Math.round(v / blockM) - BLOCKS / 2);
      for (let i = i0; i < i0 + BLOCKS; i++) for (let j = j0; j < j0 + BLOCKS; j++) {
        const block = blocks[rest(j, BLOCKS) * BLOCKS + rest(i, BLOCKS)];
        if (block.i === i && block.j === j && !block.due) continue;
        due.push({ level, i, j, block, near: Math.hypot((i + 0.5) * blockM - nose.x - eye.x, (j + 0.5) * blockM + nose.y - eye.z) + 60 * n });
      }
    }
    if (!due.length) return;
    due.sort((a, b) => a.near - b.near);
    this.draw(due.slice(0, most), nose);
  }

  private draw(due: { level: Level; i: number; j: number; block: Block }[], nose: Place): void {
    const { renderer, scene, from } = this, target = renderer.getRenderTarget(), { environment, fog } = scene, clear = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha();
    renderer.setClearColor(0x000000, 1);
    scene.environment = null; scene.fog = null;
    this.tall.uniforms.level.value = skyMaps.skyLevel.value;
    for (const { level: { texelM, blockM, leftPx }, i, j, block } of due) {
      const half = (WHOLE_PX * texelM) / 2, x = (i + 0.5) * blockM - nose.x, z = (j + 0.5) * blockM + nose.y;
      // Seen from above with south up, so that rows of the picture go the scene's way.
      Object.assign(from, { left: -half, right: half, top: -half, bottom: half, near: 0, far: 900 });
      from.position.set(x, 500, z); from.up.set(0, 0, -1); from.lookAt(x, 0, z);
      from.updateProjectionMatrix();
      renderer.setRenderTarget(this.heights);
      scene.overrideMaterial = this.tall;
      renderer.render(scene, from);
      scene.overrideMaterial = null;
      const into = this.target, px = leftPx + rest(i, BLOCKS) * BLOCK_PX, py = rest(j, BLOCKS) * BLOCK_PX;
      this.open.uniforms.texelM.value = texelM;
      this.open.uniforms.corner.value = [px, py];
      into.viewport.set(px, py, BLOCK_PX, BLOCK_PX); into.scissor.set(px, py, BLOCK_PX, BLOCK_PX); into.scissorTest = true;
      renderer.setRenderTarget(into);
      renderer.autoClear = false;
      renderer.render(this.flat, this.plain);
      renderer.autoClear = true;
      Object.assign(block, { i, j, due: false });
    }
    Object.assign(scene, { environment, fog });
    renderer.setClearColor(clear, alpha);
    renderer.setRenderTarget(target);
  }

  dispose(): void { this.target.dispose(); this.heights.dispose(); this.tall.dispose(); this.open.dispose(); skyMaps.skyMap.value = blank(); }
}

/** What is left of a number after all whole times another, never below 0. */
const rest = (v: number, of: number) => ((v % of) + of) % of;

/** How much of the sky a place sees that faces a way: 1 is all of it. */
export const SKYLIGHT = `
  uniform sampler2D skyMap; uniform vec2 skyAt[2]; uniform vec2 skyMid[2]; uniform float skySizeM[2]; uniform float skyLevel;
  /** What is known of a place in one of the maps: how high it is, and how much it sees there and under a roof. */
  vec4 skySeen(int map, vec2 at) {
    vec2 on = clamp(fract(at / skySizeM[map] + skyAt[map]), ${(0.5 / (BLOCK_PX * BLOCKS)).toFixed(6)}, ${(1 - 0.5 / (BLOCK_PX * BLOCKS)).toFixed(6)});
    return textureLod(skyMap, vec2((on.x + float(map)) * 0.5, on.y), 0.0);
  }
  float skyOpen(vec4 seen, float y) {
    float over = y - skyLevel - seen.r, under = mix(seen.b, seen.a, clamp((-over - ${DEPTHS_M[0].toFixed(1)}) / ${(DEPTHS_M[1] - DEPTHS_M[0]).toFixed(1)}, 0.0, 1.0));
    return mix(1.0 - (1.0 - seen.g) * exp(-max(over, 0.0) / 1.7), under, smoothstep(0.25, 0.8, -over));
  }
  float skyWithin(vec2 here, vec2 middle, float sizeM) { vec2 off = abs(here - middle) / sizeM; return 1.0 - smoothstep(0.29, 0.37, max(off.x, off.y)); }
  float skylight(vec3 here, vec3 faces) {
    vec2 at = here.xz + faces.xz * 0.6;
    float near = skyWithin(here.xz, skyMid[0], skySizeM[0]), far = skyWithin(here.xz, skyMid[1], skySizeM[1]), open = 1.0;
    if (far > 0.0 && near < 1.0) open = mix(1.0, skyOpen(skySeen(1, at), here.y), far);
    if (near > 0.0) open = mix(open, skyOpen(skySeen(0, at), here.y), near);
    return open;
  }
  /** Height over what is under a place (m), which for a train is its track. */
  float skyOver(vec3 here) { return here.y - skyLevel - skySeen(0, here.xz).r; }
  /** How much of what a glossy surface mirrors that way is houses, trees and hills instead of the sky. */
  float skyBarred(vec3 here, vec3 way) {
    float barred = 0.0, far = 3.0;
    for (int i = 0; i < 6; i++) {
      vec3 at = here + way * far;
      if (skyWithin(at.xz, skyMid[1], skySizeM[1]) <= 0.0) break;
      barred = max(barred, smoothstep(-0.05, 0.05, (skyLevel + skySeen(1, at.xz).r - at.y) / far));
      far *= 2.1;
    }
    return barred;
  }
  /** Patches so large (m), 0 to 1, that stay where they are in the world. */
  float skyPatches(vec3 here, float metres) {
    vec2 at = (fract(here.xz / skySizeM[1] + skyAt[1]) * skySizeM[1] + (here.y - skyLevel) * vec2(0.6, 1.1)) / metres, cell = floor(at), f = smoothstep(0.0, 1.0, at - cell);
    vec4 all = fract(sin((cell.x + vec4(0.0, 1.0, 0.0, 1.0)) * 12.9898 + (cell.y + vec4(0.0, 0.0, 1.0, 1.0)) * 78.233) * 43758.5453);
    vec2 row = mix(all.xz, all.yw, f.x);
    return mix(row.x, row.y, f.y);
  }
  /** How far a place is under what stands there (m), by the better of the maps that has it. */
  float skyUnder(vec3 at) { return skyLevel + skySeen(skyWithin(at.xz, skyMid[0], skySizeM[0]) > 0.5 ? 0 : 1, at.xz).r - at.y; }
  /** What a mirror shows that way: the place it meets, and how surely that is not the sky. */
  vec4 skyMet(vec3 here, vec3 way) {
    float rise = -1.0, far = 0.8, was = 0.0, over = 1.0;
    vec3 met = here;
    for (int i = 0; i < 24; i++, far *= 1.24) {
      vec3 at = here + way * far;
      if (skyWithin(at.xz, skyMid[1], skySizeM[1]) <= 0.0) break;
      float under = skyUnder(at);
      if (under < -500.0) continue;                          // a crack between two pieces of ground
      if (under > 0.0) {
        for (int k = 0; k < 5; k++) { float mid = 0.5 * (was + far), then = skyUnder(here + way * mid); if (then > 0.0) { far = mid; under = then; } else { was = mid; over = -then; } }
        met = here + way * mix(was, far, over / (over + under));
        rise = 0.0;
        break;
      }
      if (under / far > rise) { rise = under / far; met = at; }
      was = far; over = -under;
    }
    return vec4(met, smoothstep(-0.006, 0.0, rise));
  }`;
