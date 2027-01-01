// WORLD SURFACES — what the railway and the ground beside it are made of, and the
// meshes made of them from the parts world-parts.ts lays out.
//
// All of it generic: photographed and painted beforehand (surface-pictures.ts), or painted here.

import * as THREE from "three";

import { make } from "./renderers.ts";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

import { PLATFORM } from "../unit-models/doors.ts";
import { fillText } from "../unit-models/lettering.ts";
import { FLAT, surfacePicture } from "./surface-pictures.ts";
import { coversSky, mirrored, throwsShadow } from "./layers.ts";
import { liningLook } from "./lining-look.ts";
import { MasonryLooks } from "./masonry-look.ts";
import { sleeperShape } from "./track-bed.ts";
import { STONE_SHAPES, stoneShape } from "./track-stones.ts";
import { LININGS, TUNNEL_LAMPS } from "./tunnel-lining.ts";
import { shutOut } from "./tunnels.ts";
import { tuftShape } from "./world-parts.ts";

import type { Lining } from "./tunnel-lining.ts";
import type { Board, Inner, Part, Surface } from "./world-parts.ts";

/** What passes is as sharp as in a picture taken in so long (s), and never blurred by more than the second (m), or sleepers would run into one. */
const SHUTTER_S = 1 / 120, MOST_M = 0.42;

/**
 * How far things run while they are seen once, at a speed and with so long between two pictures. Where sleepers come near moving on by
 * half their spacing in that time they begin to look like running backwards, and then like standing still: there they are softer.
 */
export function blurAt(velMs: number, frameS: number, spacingM: number): number {
  const v = Math.abs(velMs);
  return Math.min(MOST_M, v * SHUTTER_S + 0.2 * THREE.MathUtils.smoothstep((v * frameS) / spacingM, 0.4, 0.8));
}

export function painted(w: number, h: number, paint: (ctx: CanvasRenderingContext2D) => void, srgb = true): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("outside view: no 2D context to paint the surroundings with");
  paint(ctx);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 16;
  return t;
}

export const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/** Draw at (x, y) and at every wrapped copy that also touches the tile. */
function tiled(size: number, x: number, y: number, r: number, draw: (x: number, y: number) => void) {
  for (const dx of [-size, 0, size]) {
    for (const dy of [-size, 0, size]) {
      if (x + dx > -r && x + dx < size + r && y + dy > -r && y + dy < size + r) draw(x + dx, y + dy);
    }
  }
}

export function groundTexture() {
  const S = 1024;
  return painted(S, S, (ctx) => {
    ctx.fillStyle = "#565c45";
    ctx.fillRect(0, 0, S, S);
    // Broad patches under fine blades: the patches are what still reads at speed.
    for (let i = 0; i < 240; i++) {
      const r = rnd(30, 130), dry = Math.random();
      tiled(S, rnd(0, S), rnd(0, S), r, (x, y) => {
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        const c = dry > 0.6 ? "112,108,84" : "58,70,46";
        g.addColorStop(0, `rgba(${c},0.32)`);
        g.addColorStop(1, `rgba(${c},0)`);
        ctx.fillStyle = g;
        ctx.fillRect(x - r, y - r, r * 2, r * 2);
      });
    }
    for (let i = 0; i < 42000; i++) {
      const x = rnd(0, S), y = rnd(0, S), v = rnd(-28, 34);
      ctx.strokeStyle = `rgba(${88 + v},${97 + v},${68 + v * 0.7},0.55)`;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + rnd(-4, 4), y + rnd(-5, 5));
      ctx.stroke();
    }
  });
}

/** Light, for each tuft has a colour of its own. */
function tuftTexture() {
  return painted(256, 256, (ctx) => {
    for (let i = 0; i < 150; i++) {
      const x = rnd(70, 186), lean = (x - 128) * rnd(0.3, 1.3), h = rnd(80, 235), v = rnd(-40, 40);
      ctx.strokeStyle = `rgb(${212 + v},${216 + v},${204 + v})`;
      ctx.lineWidth = rnd(1.5, 4);
      ctx.beginPath();
      ctx.moveTo(x, 256);
      ctx.quadraticCurveTo(x + lean * 0.2, 256 - h * 0.6, x + lean, 256 - h);
      ctx.stroke();
    }
  });
}

function concreteTexture() {
  const t = painted(512, 512, (ctx) => {
    ctx.fillStyle = "#8f8b81";
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 9000; i++) {
      const v = rnd(-22, 22);
      ctx.fillStyle = `rgba(${143 + v},${139 + v},${129 + v},0.5)`;
      ctx.fillRect(rnd(0, 512), rnd(0, 512), rnd(1, 4), rnd(1, 4));
    }
    ctx.strokeStyle = "rgba(60,56,50,0.5)";
    ctx.lineWidth = 2;
    for (let i = 0; i <= 512; i += 128) { ctx.strokeRect(i, -2, 0, 520); ctx.strokeRect(-2, i, 520, 0); }
  });
  t.repeat.set(0.4, 0.4);
  return t;
}

/**
 * Zinc gone dull, with rust and dirt where a piece begins, which for a mast is its foot. What a corner's colour says is no metal
 * has the grain of concrete instead. Texture by metres round a piece and along it.
 */
function steelwork(m: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const before = m.onBeforeCompile, key = m.customProgramCacheKey(), steelMap = { value: surfacePicture("steel", 0x808080, true) };
  m.onBeforeCompile = (shader, renderer) => {
    before.call(m, shader, renderer);
    shader.uniforms.steelMap = steelMap;
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vAlong;").replace("#include <uv_vertex>", "#include <uv_vertex>\nvAlong = uv;");
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nuniform sampler2D steelMap;\nvarying vec2 vAlong;")
      .replace("#include <color_fragment>", `vec3 worn = texture2D(steelMap, vAlong * 0.5).rgb;
        float metal = vColor.a, rusty = metal * smoothstep(0.52, 0.72, worn.g + 0.34 * (1.0 - smoothstep(0.0, 0.55, vAlong.y)) - 0.1);
        diffuseColor.rgb *= vColor.rgb * mix(0.45 + 1.1 * worn.b, 0.62 + 0.76 * worn.r, metal);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.15, 0.068, 0.032) * (0.5 + worn.r), 0.85 * rusty);`)
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = metalness * metal * (1.0 - rusty);")
      // Concrete, asphalt and gratings do not shine.
      .replace("#include <lights_fragment_end>", "#include <lights_fragment_end>\nreflectedLight.directSpecular *= smoothstep(0.0, 0.3, metal);\nreflectedLight.indirectSpecular *= smoothstep(0.0, 0.3, metal);");
  };
  m.customProgramCacheKey = () => `${key} steelwork`;
  return m;
}

export type Surfaces = Record<Exclude<Surface, "wire">, THREE.MeshStandardMaterial> & { wire: THREE.MeshBasicMaterial };

function createSurfaces(masonry: MasonryLooks): Surfaces {
  const seep = surfacePicture("seep", 0x800080, true), linings = new Map<Lining, THREE.MeshStandardMaterial>();
  /** One material for all that is lined with the same. */
  const lining = (of: Lining) => linings.get(of) ?? linings.set(of, liningLook(of, masonry, seep)).get(of)!;
  const concrete = concreteTexture(), rail = surfacePicture("rail", 0x6b5142), ofRail = surfacePicture("rail-metal", 0xff8080, true);
  /** What has a picture of its colour and one of its relief. */
  const pictured = (name: string, plain: number, more: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ map: surfacePicture(name, plain), normalMap: surfacePicture(`${name}-normal`, FLAT, true), roughness: 0.95, ...more });
  /** The same, with stains over it that repeat after so many times its own length. */
  const stained = (it: THREE.MeshStandardMaterial, times: number) => { it.aoMap = surfacePicture("stains", 0xe0e0e0, true); it.aoMap.repeat.set(1 / times, 1 / times / 1.3); return it; };
  const streaks = surfacePicture("smear", 0xcccccc);
  streaks.channel = 1;
  const ballast = pictured("ballast", 0x9b9085, { vertexColors: true });
  const scatter = ballast.clone();
  Object.assign(scatter, { alphaMap: surfacePicture("ballast-height", 0xc0c0c0, true), alphaTest: 0.49, alphaToCoverage: true });
  const all = {
    ballast: shutOut(ballast), scatter: shutOut(scatter),
    stones: shutOut(new THREE.MeshStandardMaterial({ map: surfacePicture("stone", 0xf0f0f0), vertexColors: true, roughness: 0.95 })),
    // Drawn at 0 too, or its shader would be made as the train moves off.
    smear: shutOut(new THREE.MeshStandardMaterial({ map: streaks, color: 0xbaae9f, vertexColors: true, transparent: true, depthWrite: false, opacity: 0, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })),
    rust: shutOut(new THREE.MeshStandardMaterial({ map: rail, roughness: 0.85 })),
    polished: shutOut(new THREE.MeshStandardMaterial({ map: rail, roughnessMap: ofRail, metalnessMap: ofRail, roughness: 1, metalness: 1 })),
    sleeper: shutOut(pictured("sleepers", 0x7d7064, { vertexColors: true, transparent: true })),
    concrete: shutOut(new THREE.MeshStandardMaterial({ map: concrete, roughness: 0.9 })),
    paving: shutOut(stained(pictured("paving", 0x8f8a82, { roughness: 0.88 }), 2.7)), cement: shutOut(stained(pictured("cement", 0xa1978a, { roughness: 0.92 }), 3.7)), edge: shutOut(pictured("edge", 0xa49b8d, { roughness: 0.88 })),
    steel: shutOut(new THREE.MeshStandardMaterial({ color: 0xa3a39d, roughness: 0.6, metalness: 0.3 })),
    mast: steelwork(shutOut(new THREE.MeshStandardMaterial({ roughness: 0.62, metalness: 0.4, vertexColors: true }))),
    wire: new THREE.MeshBasicMaterial({ color: 0x1d1a18, side: THREE.DoubleSide }),
    deck: shutOut(new THREE.MeshStandardMaterial({ map: concrete, color: 0xb5b0a6, roughness: 0.9, side: THREE.DoubleSide })),
    ground: shutOut(new THREE.MeshStandardMaterial({ map: groundTexture(), roughness: 1, side: THREE.DoubleSide, vertexColors: true }), "ground"),
    ashlar: masonry.of("ashlar"), formwork: masonry.of("formwork"), dressed: masonry.of("dressed"),
    grass: shutOut(new THREE.MeshStandardMaterial({ map: tuftTexture(), color: 0xe6dec2, alphaTest: 0.35, alphaToCoverage: true, roughness: 1 })),
    painted: shutOut(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.1 })),
    lampglass: alwaysLit(shutOut(new THREE.MeshStandardMaterial({ color: 0xd8dad8, roughness: 0.4, emissive: 0xffe2b0, emissiveIntensity: 0 }))), "concrete lining": lining("concrete"),
  };
  // Of one kind they are all one program: the others and their pictures are made when a tunnel is.
  for (const of of LININGS) if (of !== "concrete") Object.defineProperty(all, `${of} lining`, { enumerable: false, get: () => lining(of) });
  return all as typeof all & Record<Inner, THREE.MeshStandardMaterial>;
}

/** The glass of a tunnel's lamps shines whatever the hour. Which light it has is told by its `lamp`. */
function alwaysLit(m: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const before = m.onBeforeCompile, key = m.customProgramCacheKey(), light = (of: keyof typeof TUNNEL_LAMPS) => `vec3(${TUNNEL_LAMPS[of].light.map((v) => v.toFixed(2)).join(", ")})`;
  m.onBeforeCompile = (shader, renderer) => {
    before.call(m, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>\nif (vLamp > 0.5 && vDark > 0.5) totalEmissiveRadiance = 4.0 * (vLamp < 1.5 ? ${light("white")} : ${light("sodium")});`);
  };
  m.customProgramCacheKey = () => `${key} always lit`;
  return m;
}

/** A station's name board, and the height of the band with its name on a wall (m). */
const PLATE_M = [3.2, 0.6] as const;
/** One with a name in two scripts. ASSUMED. */
const TWO_M = [1.3, 0.95] as const;
const BAND_M = 0.5;
const BAND_FONT = "600 76px Helvetica, Arial, sans-serif";

/** How many of the numbers, the largest first, are above one. */
function within(all: ArrayLike<number>, least: number): number {
  let lo = 0, hi = all.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (all[mid] > least) lo = mid + 1; else hi = mid; }
  return lo;
}

/** From its middle, how far the largest of the shapes goes that there are many of: half a sleeper (m). */
const LARGEST_M = 1.6;
/** With fewer points of the picture to a metre than this a sleeper is drawn in its far form, and streaks are not. By eye: with twice as many of both a line shows where the forms meet. */
const FINE_PX = { sleepers: 8, streaks: 3 };
/** How many points of the picture there are to a metre where a thing is nearest to a camera. */
function finest(renderer: THREE.WebGLRenderer, camera: THREE.Camera, { matrixWorld }: THREE.Mesh, { center, radius }: THREE.Sphere): number {
  const awayM = MIDDLE.copy(center).applyMatrix4(matrixWorld).distanceTo(EYE.setFromMatrixPosition(camera.matrixWorld)) - radius;
  return awayM > 0 ? (camera.projectionMatrix.elements[5] * renderer.getDrawingBufferSize(SIZE).y) / 2 / awayM : Infinity;
}
const MIDDLE = new THREE.Vector3(), EYE = new THREE.Vector3(), SIZE = new THREE.Vector2();
/** A sleeper, and after it the form that it has far off. */
function bothForms(gaugeM: number, top: number, blurM: number): THREE.BufferGeometry {
  const near = sleeperShape(gaugeM, top, blurM), both = mergeGeometries([near, sleeperShape(gaugeM, top, blurM, true)]);
  both.setDrawRange(0, both.userData.near = near.getAttribute("position").count);
  return both;
}
/** What throws a shadow that can be told from its own colours, and what is large enough to shut out the sky. */
const CASTS = new Set<Surface>(["ground", "ballast", "stones", "rust", "concrete", "paving", "cement", "edge", "steel", "mast", "deck", "ashlar", "formwork", "dressed", ...LININGS.map((of): Inner => `${of} lining`), "painted"]);
const COVERS = new Set<Surface>(["ground", "ballast", "concrete", "paving", "cement", "edge", "deck", "ashlar", "formwork", ...LININGS.map((of): Inner => `${of} lining`)]);

/** What platforms are built of, and nothing else of the railway is. */
const PLATFORMS = new Set<Surface>(["paving", "cement", "edge"]);

/** What is large enough to be told in water. */
const MIRRORED = new Set<Surface>(["ground", "concrete", "cement", "mast", "deck", "ashlar", "formwork"]);

/** Makes meshes of parts, and unmakes them. */
export class Mesher {
  readonly masonry = new MasonryLooks();
  readonly surfaces = createSurfaces(this.masonry);
  private readonly tuft = tuftShape();
  private readonly stones = Array.from({ length: STONE_SHAPES }, (_, k) => stoneShape(k));
  private readonly sleepers = new Map<string, THREE.BufferGeometry>();
  private readonly shared = new Set<THREE.BufferGeometry>([this.tuft]);
  /** Station names in use, on boards and on walls: how many show each. */
  private readonly names = new Map<string, { face: THREE.MeshStandardMaterial; used: number }>();
  private readonly plate = new THREE.PlaneGeometry(...PLATE_M);
  private readonly post = new THREE.BoxGeometry(0.07, 2.8, 0.05);

  constructor() {
    for (const it of [this.plate, this.post, ...this.stones]) this.shared.add(it);
  }

  /** Keeps a shape when what was made of it is dropped. */
  share(shape: THREE.BufferGeometry): void { this.shared.add(shape); }

  private sleeper(gaugeM: number, top: number): THREE.BufferGeometry {
    const key = `${gaugeM} ${top}`;
    let shape = this.sleepers.get(key);
    if (!shape) { this.sleepers.set(key, shape = bothForms(gaugeM, top, this.blurM)); this.shared.add(shape); this.softened.set(shape, [gaugeM, top]); }
    return shape;
  }

  /** Shapes of sleepers in use, whose edges are softened together, and by how much they are. */
  private readonly softened = new Map<THREE.BufferGeometry, [gaugeM: number, top: number]>();
  private blurM = 0;
  private seenAt = 0;
  private frameS = SHUTTER_S;
  /** What passes under the train blurs as it would to an eye: sleepers grow softer the faster it goes, and stones run into streaks. Returns by how much (m). */
  blur(velMs: number, spacingM: number): number {
    const now = performance.now();
    this.frameS += 0.03 * (THREE.MathUtils.clamp((now - this.seenAt) / 1000, 0.004, 0.034) - this.frameS);
    this.seenAt = now;
    const { smear } = this.surfaces, blurM = Math.round(blurAt(velMs, this.frameS, spacingM) * 200) / 200;
    smear.visible = smear.opacity > 0;
    if (blurM === this.blurM) return blurM;
    this.blurM = blurM;
    smear.opacity = 0.6 * THREE.MathUtils.smoothstep(blurM, 0.06, 0.4);
    const made = new Map<string, THREE.BufferGeometry>();
    for (const [shape, [gaugeM, top]] of this.softened) {
      const key = `${gaugeM} ${top}`, now = made.get(key) ?? bothForms(gaugeM, top, blurM);
      made.set(key, now);
      for (const name of ["position", "normal", "color", "uv"]) { shape.getAttribute(name).array.set(now.getAttribute(name).array); shape.getAttribute(name).needsUpdate = true; }
    }
    return blurM;
  }

  /** Draws of the stones in a group only those that an eye in the scene can see, or few more, when only `seen` of the reach of each is left. */
  thin(group: THREE.Object3D, eye: THREE.Vector3, seen: number): void {
    for (const it of group.children) {
      const { order, from } = it.userData as Pick<Part, "order" | "from">;
      if (!order || !from || !(it instanceof THREE.InstancedMesh)) continue;
      // How far on the eye is. No stone is nearer to it than the two are apart along the way: r is seen at a if r * seen > |a - on|.
      const on = (eye.x - group.position.x - from.x) * from.dx + (eye.z - group.position.z - from.z) * from.dz;
      it.count = within(order, Math.max(-on / seen, on / seen - from.longM * (1 / seen + 1)));
    }
  }

  /** Many of one shape, by their matrices. */
  placed(shape: THREE.BufferGeometry, material: THREE.Material, matrices: Float32Array): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(shape, material, 0);
    mesh.instanceMatrix = new THREE.InstancedBufferAttribute(matrices, 16);
    mesh.count = matrices.length / 16;
    mesh.receiveShadow = true;
    // Around all of them, and what little they reach out from their places.
    const box = new THREE.Box3(), at = new THREE.Vector3();
    for (let i = 0; i < matrices.length; i += 16) box.expandByPoint(at.set(matrices[i + 12], matrices[i + 13], matrices[i + 14]));
    mesh.boundingSphere = box.expandByScalar(LARGEST_M).getBoundingSphere(new THREE.Sphere());
    return mesh;
  }

  /** Null for a part with nothing in it. */
  mesh({ surface, geometry, places, placed, dark, lamp, tint, gaugeM, top = 0, shape: which, reach, order, from }: Part): THREE.Mesh | null {
    const material = this.surfaces[surface];
    if (geometry) {
      if (!geometry.getAttribute("position").count) return null;
      const it = new THREE.Mesh(geometry, material);
      it.receiveShadow = true;
      if (CASTS.has(surface)) throwsShadow(it);
      if (COVERS.has(surface)) coversSky(it);
      if (MIRRORED.has(surface)) mirrored(it);
      if (PLATFORMS.has(surface)) it.name = PLATFORM;
      if (geometry.hasAttribute("uv1")) {
        const streaks = new THREE.Mesh(geometry, this.surfaces.smear);
        streaks.renderOrder = -1;                                   // under the sleepers
        streaks.onBeforeRender = (renderer, _scene, camera) => geometry.setDrawRange(0, finest(renderer, camera, streaks, geometry.boundingSphere!) > FINE_PX.streaks ? Infinity : 0);
        streaks.onAfterRender = () => geometry.setDrawRange(0, Infinity);
        it.add(streaks);
      }
      return it;
    }
    if (!places?.length) return null;
    let shape = surface === "sleeper" ? this.sleeper(gaugeM!, top) : surface === "stones" ? this.stones[which!] : this.tuft;
    if (dark || lamp || reach) {
      shape = shape.clone();
      if (dark) shape.setAttribute("dark", new THREE.InstancedBufferAttribute(dark, 1));
      if (lamp) shape.setAttribute("lamp", new THREE.InstancedBufferAttribute(lamp, 1));
      if (reach) shape.setAttribute("reach", new THREE.InstancedBufferAttribute(reach, 1));
      if (surface === "sleeper") this.softened.set(shape, [gaugeM!, top]);
    }
    const tinted = (mesh: THREE.InstancedMesh) => {
      if (CASTS.has(surface)) throwsShadow(mesh);
      if (tint) mesh.instanceColor = make.tints(tint);
      const { near } = shape.userData;
      if (near) mesh.onBeforeRender = (renderer, _scene, camera) => { if (finest(renderer, camera, mesh, mesh.boundingSphere!) > FINE_PX.sleepers) shape.setDrawRange(0, near); else shape.setDrawRange(near, Infinity); };
      return mesh;
    };
    if (placed) return Object.assign(tinted(this.placed(shape, material, places)), { userData: { order, from } });
    const mesh = new THREE.InstancedMesh(shape, material, places.length / 5), wide = surface === "grass" ? 1.7 : 1;
    for (let i = 0; i < mesh.count; i++) {
      const [x, y, z, heading, size] = places.subarray(5 * i, 5 * i + 5);
      DUMMY.position.set(x, y, z);
      DUMMY.rotation.set(0, heading, 0);
      DUMMY.scale.set(size * wide, size, size * wide);
      DUMMY.updateMatrix();
      mesh.setMatrixAt(i, DUMMY.matrix);
    }
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    return tinted(mesh);
  }

  /**
   * White with dark letters, on platforms as on photos of Loulé, Tunes, Entroncamento, Agualva-Cacém and Campanhã
   * (2009 to 2022); in capitals and a frame on a building, as at Covelinhas, Mosteirô, Penafiel and Caminha.
   * A name in two scripts, on two lines, is on a board of JR West's (docs/signalling-japan.md).
   */
  board({ text, x, y, z, turn, lamp, bandM }: Board, centre: { x: number; y: number; z: number }): THREE.Group {
    const key = bandM ? `${text}, ${bandM.toFixed(1)} m` : text, scripts = bandM ? [] : text.split("\n"), two = scripts.length > 1;
    let name = this.names.get(key);
    if (!name) {
      const [w, h] = bandM ? [Math.round((128 * bandM) / BAND_M), 128] : two ? [512, 384] : [1024, 192];
      this.names.set(key, name = { used: 0, face: new THREE.MeshStandardMaterial({
        map: painted(w, h, (ctx) => {
          ctx.fillStyle = "#f1f0ec"; ctx.fillRect(0, 0, w, h);
          ctx.strokeStyle = ctx.fillStyle = "#1d2126"; ctx.lineWidth = 6;
          if (bandM) ctx.strokeRect(9, 9, w - 18, h - 18);
          ctx.textAlign = "center"; ctx.textBaseline = "middle";
          if (two) {
            fillText(ctx, "700 100px Zen, sans-serif", scripts[0], w / 2, 110, w - 60);
            fillText(ctx, "500 50px Helvetica, Arial, sans-serif", scripts[1], w / 2, 220, w - 60);
            ctx.fillStyle = "#0072ba"; ctx.fillRect(0, 290, w, h - 290);
            return;
          }
          fillText(ctx, bandM ? BAND_FONT : "500 112px Helvetica, Arial, sans-serif", bandM ? text.toUpperCase() : text, w / 2, h / 2 + 6, w - 60);
        }), roughness: 0.5,
      }) });
      if (lamp) { name.face.emissiveMap = name.face.map; name.face.emissive.set(0xffffff); }
      name.face.emissiveIntensity = this.boardGlow;
    }
    name.used++;
    const board = new THREE.Group();
    board.name = key;
    board.position.set(x - centre.x, z - centre.z, -(y - centre.y));
    board.rotation.y = turn;
    if (bandM) {
      const it = new THREE.Mesh(this.plate, name.face);
      it.scale.set(bandM / PLATE_M[0], BAND_M / PLATE_M[1], 1);
      board.add(it);
      return board;
    }
    for (const way of [0, Math.PI]) {
      const it = new THREE.Mesh(this.plate, name.face);
      it.rotation.y = way;
      it.position.set(0, two ? 2.2 : 2.5, way ? -0.03 : 0.03);
      if (two) it.scale.set(TWO_M[0] / PLATE_M[0], TWO_M[1] / PLATE_M[1], 1);
      board.add(it);
    }
    for (const px of two ? [-0.6, 0.6] : [-1.4, 1.4]) {
      const post = new THREE.Mesh(this.post, this.surfaces.steel);
      post.position.set(px, 1.4, 0);
      board.add(post);
    }
    return board;
  }

  private boardGlow = 0;
  /** How brightly boards on lit platforms shine by themselves. */
  set glow(v: number) {
    this.boardGlow = v;
    for (const { face } of this.names.values()) face.emissiveIntensity = v;
  }

  /** Gives back what a group holds of the graphics card's memory. */
  drop(group: THREE.Object3D): void {
    group.traverse((it) => {
      const name = it.name && this.names.get(it.name);
      if (name && !--name.used) {
        name.face.map?.dispose(); name.face.dispose();
        this.names.delete(it.name);
      }
      if (it instanceof THREE.InstancedMesh) it.dispose();
      if (it instanceof THREE.Mesh && !this.shared.has(it.geometry)) { it.geometry.dispose(); this.softened.delete(it.geometry); }
    });
  }
}

const DUMMY = new THREE.Object3D();
