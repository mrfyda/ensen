// PROTOTYPE — for bench.ts: what the game's renderer has drawn for the light outside (the sun's shadows, the open sky, the windows of
// trains) is on its own card. Here it is read back, and put on that of the renderer that is timed.

import * as THREE from "three/webgpu";
import * as WEBGL from "three";

import { skyMaps } from "../route/sky-shade.ts";
import { windowMaps } from "../route/window-light.ts";
import { pictures } from "./light.ts";
import { T } from "./tsl.ts";

const QUAD = "void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }", eye = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
function across(renderer: WEBGL.WebGLRenderer, m: THREE.Material, to: THREE.RenderTarget): void {
  const scene = new THREE.Scene(), it = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m);
  it.frustumCulled = false;
  scene.add(it);
  renderer.setRenderTarget(to as never); renderer.render(scene, eye); renderer.setRenderTarget(null);
}

/** Any picture as plain numbers. */
function read(renderer: WEBGL.WebGLRenderer, picture: THREE.Texture, wide: number, high: number, depth = false): THREE.DataTexture {
  const to = new WEBGL.WebGLRenderTarget(wide, high, { type: THREE.FloatType, format: depth ? THREE.RedFormat : THREE.RGBAFormat, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  across(renderer, new THREE.ShaderMaterial({ vertexShader: QUAD, fragmentShader: "uniform highp sampler2D from; void main() { gl_FragColor = texelFetch(from, ivec2(gl_FragCoord.xy), 0); }", uniforms: { from: { value: picture } }, depthTest: false, depthWrite: false }), to as never);
  const data = new Float32Array(wide * high * (depth ? 1 : 4));
  renderer.readRenderTargetPixels(to, 0, 0, wide, high, data);
  to.dispose();
  const t = depth ? new THREE.DataTexture(data, wide, high, THREE.RedFormat, THREE.FloatType) : new THREE.DataTexture(Uint16Array.from(data, (v) => THREE.DataUtils.toHalfFloat(Math.max(-65504, Math.min(65504, v)))), wide, high, THREE.RGBAFormat, THREE.HalfFloatType);
  t.minFilter = t.magFilter = depth ? THREE.NearestFilter : THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

export interface Copies { shadow: THREE.DataTexture | null; compare: THREE.TextureComparisonFunction | null }
/** Reads them off the game's renderer, and has the materials of both renderers use the copies. */
export function readBack(like: WEBGL.WebGLRenderer, sun: THREE.DirectionalLight, plants: THREE.Texture[]): Copies {
  const size = (t: THREE.Texture) => { const { width, height } = t.image as { width: number; height: number }; return [width, height] as [number, number]; }, sky = skyMaps.skyMap.value, lit = windowMaps.windowMap.value;
  pictures.sky = skyMaps.skyMap.value = read(like, sky, ...size(sky));
  pictures.windows = windowMaps.windowMap.value = read(like, lit, ...size(lit));
  for (const t of plants) {
    const [w, h] = size(t), copy = read(like, t, w, h), bytes = Uint8Array.from(copy.image.data as Uint16Array, (v) => Math.round(255 * Math.max(0, Math.min(1, THREE.DataUtils.fromHalfFloat(v)))));
    // The materials hold this very texture, so it becomes a plain one itself.
    Object.assign(t, { isRenderTargetTexture: false, isDataTexture: true, renderTarget: null, image: { data: bytes, width: w, height: h }, generateMipmaps: true, unpackAlignment: 1, needsUpdate: true });
    copy.dispose();
  }
  const map = sun.shadow.map?.depthTexture;
  if (!map) return { shadow: null, compare: null };
  const [w, h] = size(map), plain = new WEBGL.WebGLRenderTarget(w, h, { format: THREE.RedFormat, depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType) });
  like.initRenderTarget(plain);
  like.copyTextureToTexture(map, plain.depthTexture!);
  const shadow = read(like, plain.depthTexture!, w, h, true);
  plain.dispose();
  return { shadow, compare: map.compareFunction as THREE.TextureComparisonFunction };
}

/** Lays the sun's shadows in a picture of depth on the new card. */
export function putBack(renderer: WEBGL.WebGLRenderer | THREE.WebGPURenderer, sun: THREE.DirectionalLight, { shadow, compare }: Copies): void {
  if (!shadow) return;
  const { width: w, height: h } = shadow.image as { width: number; height: number }, depth = new THREE.DepthTexture(w, h, THREE.UnsignedIntType), on = { depthTexture: depth, format: THREE.RedFormat as THREE.PixelFormat };
  Object.assign(depth, { compareFunction: compare, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  if ((renderer as THREE.WebGPURenderer).isRenderer) {
    const m = new THREE.NodeMaterial() as any, to = new THREE.RenderTarget(w, h, on);
    m.vertexNode = T.vec4(T.positionGeometry.xy, 0.5, 1); m.fragmentNode = T.vec4(0);
    m.depthNode = T.textureLoad(shadow, T.ivec2(T.screenCoordinate.xy)).r; m.depthFunc = THREE.AlwaysDepth;
    across(renderer as never, m, to);
    sun.castShadow = false;                    // light.ts looks itself up in it
    pictures.sun = depth;
  } else {
    const to = new WEBGL.WebGLRenderTarget(w, h, on);
    across(renderer as WEBGL.WebGLRenderer, new THREE.ShaderMaterial({ vertexShader: QUAD, fragmentShader: "uniform highp sampler2D from; void main() { gl_FragColor = vec4(0.0); gl_FragDepth = texelFetch(from, ivec2(gl_FragCoord.xy), 0).r; }", uniforms: { from: { value: shadow } }, depthFunc: THREE.AlwaysDepth }), to as never);
    sun.shadow.map = to as never;
    Object.assign(sun.shadow, { autoUpdate: false, needsUpdate: false });
    Object.assign((renderer as WEBGL.WebGLRenderer).shadowMap, { enabled: true, type: THREE.PCFShadowMap });
  }
}
