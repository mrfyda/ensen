// PLANT LOOK — how trees and shrubs are drawn. Near the eye every one is its cards
// (plant-shapes.ts), and one draw shows all of them. Further off each is one card turned
// to the eye, with a picture of itself: the page takes those from all round when a drive
// begins, of the same cards, so that the one passes into the other.
//
// Leaves are those of the season (assets/plants/, made by blender/plants/sprays.py).

import * as THREE from "three";

import { mirrored, onlyCoversSky } from "./layers.ts";
import { matte } from "./masonry-look.ts";
import { SKYLIGHT } from "./sky-shade.ts";
import { SUNLIGHT } from "./sun-shadows.ts";
import { SWARD_M } from "./growth.ts";
import { FIRST, ROW, ROW_OF, ROWS_FROM_M, SHAPES } from "./plant-kinds.ts";
import { CARDS, FINE_CARDS, GRASS_CARDS, LOW_CARDS, PER_CORNER, shapeTable, VINE_CARDS } from "./plant-shapes.ts";
import { shutOut } from "./tunnels.ts";
import { fromUnder } from "./water.ts";

import type { Grown } from "./growth.ts";
import type { Place } from "./ribbon.ts";
import type { Season } from "./season.ts";

const FILES = import.meta.glob<string>("../../assets/plants/*.webp", { query: "?url", import: "default", eager: true });
/** Up to where plants are drawn card by card (m): trees, shrubs, and vines; and over how much of that one look passes into the other. */
const NEAR_M = 84, LOW_NEAR_M = 42, VINE_NEAR_M = 34, PASSING_M = 15;
/** Nearer than this (m) trees have finer leaves as well, which grow in over so far. */
const FINE_M = 48, GROWING_M = 22;
/** What is drawn card by card, each in one draw: the first card and how many, the kinds from one to before another, up to where, and how many there can be: more never stand so near. */
const DRAWN = [
  { first: 0, cards: CARDS, from: 0, to: FIRST.cane, upTo: NEAR_M, most: 1300 },
  { first: CARDS, cards: FINE_CARDS, from: 0, to: FIRST.cane, upTo: FINE_M, most: 500 },
  { first: 0, cards: LOW_CARDS, from: FIRST.cane, to: FIRST.vine, upTo: LOW_NEAR_M, most: 1800 },
  { first: 0, cards: VINE_CARDS, from: FIRST.vine, to: FIRST.grass, upTo: VINE_NEAR_M, most: 1600 },
];
/** Grass, which is never seen but card by card, so many tufts of it at most. */
const SWARD = { first: 0, cards: GRASS_CARDS, most: 16_000 };
/** They are chosen again once the eye has moved so far (m). */
const STEP_M = 4;
/** After all that is solid: where that hides a plant nothing is worked out of it, and few that lie over each other are ever all seen. */
const PLANTS_AFTER = 30;
/** The sheet of pictures: cells along each side, and pixels. */
const CELLS = 16, SHEET_PX = 2048;
/** Clear space round each picture in its cell, and the smallest it can be taken from without its neighbours. */
const RIM = 0.03, COARSEST = 3.5;
/** Shorter waits for the leaves than this (s) keep a drive from beginning without them. */
const PATIENCE_S = 6;

/** A tile's plants with their group in the scene, and where that is in the world. */
export interface Planted extends Place { grown: Grown }

/** How much of a card's light is that of leaves facing the eye. */
const TO_EYE = "0.6";

const TURNED = `
  vec3 turned(vec3 v, float heading) { float a = heading * 0.02454369, c = cos(a), s = sin(a); return vec3(c * v.x + s * v.z, v.y, c * v.z - s * v.x); }
  float widened(float w) { return 0.84 + 0.0013 * w; }`;
/** Where on its card a place is, how far between its two pictures, which those are, and how often they are side by side. */
const ON_CARD = "varying vec3 vOn; flat varying vec2 vCells; flat varying float vTimes;";
const ON_SHEET = `vec2 onSheet(float cell) {
    vec2 on = clamp(vec2(vOn.x - floor(clamp(vOn.x, 0.0, vTimes - 0.001)), vOn.y), 0.0, 1.0);
    return (vec2(mod(cell, ${CELLS}.0), floor(cell / ${CELLS}.0)) + on * ${(1 - 2 * RIM).toFixed(3)} + ${RIM.toFixed(3)}) / ${CELLS}.0;
  }`;
/** No two plants have quite the same green. */
/**
 * The sun on leaves. It comes round a crown and through it, so that no side is black; and no crown is in a shadow of its own, which
 * a card throws and would end along a line: the sun is looked for from beside it.
 */
const LEAVES_LIT = `
    vec3 sunward = inverseTransformDirection(directLight.direction, viewMatrix);
    float seen = receiveShadow && directLight.color.r > 0.0 ? sunlight(vHere + sunward * vOut / max(length(sunward.xz), 0.35), vec3(0.0)) : 1.0;
    float faced = dot(geometryNormal, directLight.direction), behind = max(0.0, -dot(geometryViewDir, directLight.direction));
    reflectedLight.directDiffuse += directLight.color * BRDF_Lambert(material.diffuseContribution) * mix(inShade.x, 1.0, seen) * (max(0.26 + 0.12 * faced, 0.38 + 0.62 * faced) + 0.35 * behind * behind * vec3(1.0, 1.05, 0.6));`;
/** How much sun and sky gets to a picture, looked up at its corners alone: pictures lie over each other in many layers, and nothing finer than a plant would be seen of it. */
const LIT_AT_CORNERS = {
  asked: `
  uniform vec3 hazeSun;
  varying vec2 vLit;
  #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
    uniform sampler2DShadow directionalShadowMap[ NUM_DIR_LIGHT_SHADOWS ];
  #endif
  ${SKYLIGHT}
  ${SUNLIGHT}`,
  found: "vLit = vPass.x > 0.0 ? vec2(sunlight(vHere + hazeSun * vOut / max(length(hazeSun.xz), 0.35), vec3(0.0)), skylight(vHere, vec3(0.0))) : vec2(1.0);",
};
/** As measured for every kind, in the sun and under a grey sky: a picture's colours are the mean of roots, which is less than the root of a mean. */
const AS_CARDS = "1.06";
/** Leaves out what is as good as clear; and in the picture that water mirrors, which has one sample to a pixel, all that is thin. */
const WHOLE = "if (diffuseColor.a < mix(0.1, 0.3, fromUnder)) discard;\n        if (fromUnder > 0.5) diffuseColor.a = 1.0;";
/** Four samples to a pixel show four strengths of what is thin; some grain hides the steps between them. */
const GRAINED = "float grained(float a) { return a >= 0.98 ? 1.0 : a + min(0.22, a) * (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5); }";
const TINTED = "vec3 tinted(vec3 c, float t) { return c * 1.35 * mix(vec3(0.86, 0.84, 0.88), vec3(1.2, 1.14, 1.02), fract(t * 0.00390625)) * mix(vec3(1.05, 0.98, 0.92), vec3(0.95, 1.03, 1.03), fract(t * 0.0664)); }";

export class PlantLook {
  /** What is near the eye, to be put in the scene. */
  readonly near = new THREE.Group();
  private readonly shapes: THREE.DataTexture;
  private readonly sprays = new THREE.Texture();
  private readonly sheet = new THREE.WebGLRenderTarget(SHEET_PX, SHEET_PX, { count: 2, samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, stencilBuffer: false });
  /** Of each shape: its first cell, how many it has, how far it reaches to its sides, and up to where it is drawn card by card. */
  private readonly cells: THREE.Vector4[] = [];
  private readonly far: THREE.MeshStandardMaterial;
  private readonly shadow: THREE.ShaderMaterial;
  private readonly drawn: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.MeshStandardMaterial>[];
  private readonly crown = new THREE.CircleGeometry(1, 9).rotateX(-Math.PI / 2);
  private readonly come: Promise<void>;
  private chosen = { x: NaN, y: NaN, of: 0 };
  private anchor: Place = { x: 0, y: 0, z: 0 };
  private gone = false;

  constructor(season: Season) {
    const { data, width, height, extents } = shapeTable(season);
    this.shapes = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.FloatType);
    this.shapes.needsUpdate = true;
    let cell = 0;
    extents.forEach(({ reach, views }, k) => { this.cells.push(new THREE.Vector4(cell, views, reach, k >= FIRST.vine ? VINE_NEAR_M : k >= FIRST.cane ? LOW_NEAR_M : NEAR_M)); cell += views; });
    for (const t of this.sheet.textures) t.anisotropy = 1;
    this.sprays.colorSpace = THREE.SRGBColorSpace;
    this.sprays.anisotropy = 4;
    this.come = fetch(FILES[`../../assets/plants/sprays-${season}.webp`]).then(async (answer) => {
      if (!answer.ok) throw new Error(`status of ${answer.status}`);
      const bitmap = await createImageBitmap(await answer.blob(), { imageOrientation: "flipY", premultiplyAlpha: "none", colorSpaceConversion: "none" });
      Object.assign(this.sprays, { image: bitmap, flipY: false, needsUpdate: true, onUpdate: () => bitmap.close() });
    });
    const near = this.cards();
    this.drawn = [...DRAWN, SWARD].map(({ first, cards, most }) => {
      const g = instances(Array.from({ length: cards }, (_, i) => [0, 1, 2, 0, 2, 3].map((k) => 4 * (first + i) + k)).flat(), new Float32Array(4 * most), new Uint8Array(4 * most)), it = new THREE.Mesh(g, near);
      g.instanceCount = 0;
      it.frustumCulled = false;
      it.receiveShadow = true;
      it.renderOrder = PLANTS_AFTER;
      this.near.add(mirrored(it));
      return it;
    });
    this.far = this.card();
    this.shadow = this.cast();
    this.near.visible = false;
  }

  /** The cards themselves. */
  private cards(): THREE.MeshStandardMaterial {
    return this.dressed("plant cards", {}, `
        ivec2 corner = ivec2(gl_VertexID * ${PER_CORNER}, int(looks.x + 0.5));
        vec4 at = texelFetch(shapes, corner, 0), more = texelFetch(shapes, corner + ivec2(1, 0), 0), root = texelFetch(shapes, corner + ivec2(2, 0), 0);
        float away = distance(cameraPosition.xz, (modelMatrix * vec4(place.xyz, 1.0)).xz), upTo = cells[corner.y].w, close = 1.0 - smoothstep(${(FINE_M - GROWING_M).toFixed(1)}, ${FINE_M.toFixed(1)}, away);
        // Where finer leaves come in the others make room for them.
        if (root.w > 0.5) at.xyz = mix(root.xyz, at.xyz, root.w > 1.5 ? close : corner.y < ${FIRST.cane} ? 1.0 - 0.24 * close : 1.0);
        // Grass is there for an eye within its own reach.
        bool grass = corner.y >= ${FIRST.grass};
        if (grass) { upTo = 1e4; at.xyz *= 1.0 - smoothstep(0.7, 1.0, away / (looks.w * ${(SWARD_M / 255).toFixed(5)})); }
        vec3 objectNormal = turned(vec3(more.x, sqrt(max(0.0, 1.0 - dot(more.xy, more.xy))), more.y), looks.y);
        vec3 stands = place.xyz + turned(at.xyz * (grass ? vec3(1.0) : vec3(widened(looks.w), 1.0, widened(looks.w))), looks.y) * place.w;
        vOut = cells[corner.y].z * place.w; vFlat = corner.y >= ${FIRST.grass} ? 2.0 : min(root.w, 1.0);
        vLeaf = vec4(more.zw, at.w, 1.0 - smoothstep(upTo - ${(PASSING_M * 0.5).toFixed(1)}, upTo, away));
        vTint = looks.z; vFaced = normalMatrix * objectNormal;`, `
        varying vec4 vLeaf;
        varying vec3 vFaced;
        varying float vTint, vOut, vFlat;`, `
        vec4 leaf = texture2D(sprays, vLeaf.xy, -0.9);
        // Leaves seen along their card would be a spike.
        float edgeOn = abs(dot(normalize(cross(dFdx(vHere), dFdy(vHere))), normalize(vHere - cameraPosition)));
        diffuseColor = vec4(tinted(leaf.rgb, vTint) * vLeaf.z, grained(smoothstep(0.08, 0.62, leaf.a) * vLeaf.w * mix(1.0, smoothstep(0.06, 0.34, edgeOn), min(vFlat, 1.0))));
        // Grass is as dark in the shade as the ground it stands on.
        if (vFlat > 1.5) { diffuseColor.rgb *= 0.8; inShade = vec2(0.03, 0.0); }
        ${WHOLE}`, `
        // three.js would light a geometry with no normals of its own by the faces of its cards. Of all the leaves on one some face whoever looks at it.
        normal = normalize(normalize(vFaced) + ${TO_EYE} * normalize(vViewPosition)) * faceDirection;`);
  }

  /** One card for a whole plant. */
  private card(): THREE.MeshStandardMaterial {
    return this.dressed("plant pictures", {}, `${this.facing("isOrthographic ? vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]) : cameraPosition - stand")}
        vec3 objectNormal = vec3(0.0, 1.0, 0.0), stands = place.xyz + (right * side * wide + vec3(0.0, high, 0.0)) * place.w;
        vRight = right; vTo = vec3(-right.z, 0.0, right.x);
        // A row is lit on the side that is seen.
        if (own.y < 1.5) vTo *= sign(dot(vTo, to));
        // Bare vines are thin, and would be nothing at all from here.
        vPass = own.y < 1.5 ? vec3(0.0, 0.0, 0.42) : vec3(0.0, 0.02, 0.68);
        vPass.x = smoothstep(own.w - ${PASSING_M.toFixed(1)}, own.w - ${(PASSING_M * 0.5).toFixed(1)}, away);
        // Vines go over from single lengths to rows.
        if (own.y < 1.5) vPass.x *= vTimes > 1.0 ? smoothstep(${(ROWS_FROM_M - PASSING_M).toFixed(1)}, ${(ROWS_FROM_M - PASSING_M * 0.5).toFixed(1)}, away) : 1.0 - smoothstep(${(ROWS_FROM_M - PASSING_M * 0.5).toFixed(1)}, ${ROWS_FROM_M.toFixed(1)}, away);
        // Drawn card by card, all of it is in one place and nothing is left to fill.
        if (vPass.x <= 0.0) stands = place.xyz;
        vTint = looks.z; vOut = own.z * place.w;`, `
        ${ON_CARD}
        varying vec3 vRight, vTo;
        varying vec3 vPass; varying float vTint, vOut;`, `
        vec2 fine = max(abs(dFdx(vOn.xy)), abs(dFdy(vOn.xy))) * ${(SHEET_PX / CELLS).toFixed(1)};
        float lod = clamp(log2(max(fine.x, fine.y)), 0.0, ${COARSEST});
        vec4 one = textureLod(pictures, onSheet(vCells.x), lod);
        if (vOn.z > 0.0) one = mix(one, textureLod(pictures, onSheet(vCells.y), lod), vOn.z);
        vec3 root = one.rgb / max(one.a, 0.004);
        diffuseColor = vec4(${AS_CARDS} * tinted(root * root, vTint), grained(smoothstep(vPass.y, vPass.z, one.a) * vPass.x));
        ${WHOLE}
        vec4 two = textureLod(faces_, onSheet(vCells.x), lod);
        if (vOn.z > 0.0) two = mix(two, textureLod(faces_, onSheet(vCells.y), lod), vOn.z);
        vec3 leans = two.xyz / max(one.a, 0.004) * 2.0 - 1.0;`, `
        normal = normalize((viewMatrix * vec4(vRight * leans.x + vec3(0.0, leans.y, 0.0) + vTo * leans.z, 0.0)).xyz) * faceDirection;`);
  }

  /** Turns a card to who looks at it, and finds the two pictures from either side of there. */
  private facing(to: string): string {
    return `
        int corner = gl_VertexID & 3, shape = int(looks.x + 0.5);
        vec4 own = cells[shape];
        vTimes = own.y < 1.5 && looks.w > ${(ROW - 0.5).toFixed(1)} ? ${ROW_OF.toFixed(1)} : 1.0;
        float side = corner == 1 || corner == 2 ? 1.0 : -1.0, high = corner > 1 ? 1.0 : 0.0, wide = own.z * (vTimes > 1.0 ? vTimes : widened(looks.w));
        vec3 stand = (modelMatrix * vec4(place.xyz, 1.0)).xyz, to = ${to};
        float away = max(length(to.xz), 0.001);
        vec2 way = to.xz / away;
        vec3 right = vec3(way.y, 0.0, -way.x), inner = turned(vec3(way.x, 0.0, way.y), -looks.y);
        float view = fract(atan(inner.z, inner.x) / 6.2831853 + 1.0) * own.y;
        // A row of vines goes its own way.
        if (own.y < 1.5) { right = turned(vec3(1.0, 0.0, 0.0), looks.y); view = 0.0; }
        vOn = vec3((side * 0.5 + 0.5) * vTimes, high, fract(view));
        vCells = own.x + vec2(floor(view), own.y < 1.5 ? 0.0 : mod(floor(view) + 1.0, own.y));`;
  }

  private dressed(name: string, more: THREE.MeshStandardMaterialParameters, place: string, passed: string, colour: string, normal: string): THREE.MeshStandardMaterial {
    const m = shutOut(new THREE.MeshStandardMaterial({ alphaToCoverage: true, roughness: 1, side: THREE.DoubleSide, ...more }), "leaves"), before = m.onBeforeCompile, key = m.customProgramCacheKey(), card = name === "plant pictures";
    m.onBeforeCompile = (shader, renderer) => {
      before.call(m, shader, renderer);
      Object.assign(shader.uniforms, { fromUnder, shapes: { value: this.shapes }, sprays: { value: this.sprays }, pictures: { value: this.sheet.textures[0] }, faces_: { value: this.sheet.textures[1] }, cells: { value: this.cells } });
      shader.vertexShader = shader.vertexShader.replace("#include <common>", `#include <common>\nuniform highp sampler2D shapes;\nuniform vec4 cells[${SHAPES}];\nattribute vec4 place, looks;${passed}${TURNED}${card ? LIT_AT_CORNERS.asked : ""}`)
        .replace("#include <beginnormal_vertex>", place).replace("#include <begin_vertex>", "vec3 transformed = stands;").replace("#include <fog_vertex>", `#include <fog_vertex>${card ? `\n${LIT_AT_CORNERS.found}` : ""}`);
      shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `#include <common>\nuniform float fromUnder;\nuniform sampler2D sprays, pictures, faces_;${passed}${card ? "\nvarying vec2 vLit;" : ""}\n${TINTED}\n${GRAINED}${card ? `\n${ON_SHEET}` : ""}`)
        .replace("#include <map_fragment>", colour).replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>${normal}`);
      const own = /if \( receiveShadow && directLight[^]*?RE_Direct\([^;]*;/;
      if (!own.test(shader.fragmentShader)) console.warn("leaves are lit like anything else");
      shader.fragmentShader = shader.fragmentShader.replace(own, card ? LEAVES_LIT.replace(/sunlight\(.*?, vec3\(0\.0\)\)/, "vLit.x") : LEAVES_LIT).replace(/mix\(0\.55, 1\.0, (skylight\(vHere, faces\))/, (_, asked: string) => `mix(inShade.y, 1.0, ${card ? "vLit.y" : asked}`).replace("void main() {", "/** Of the sun, and of the sky, how much gets to leaves in the shade. */\nvec2 inShade = vec2(0.16, 0.55);\nvoid main() {");
    };
    m.customProgramCacheKey = () => `${key} ${name}`;
    return matte(m);
  }

  /** What throws their shadows: the same card turned to the sun, and leaning a little to it. */
  private cast(): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      uniforms: { pictures: { value: this.sheet.textures[0] }, cells: { value: this.cells } }, side: THREE.DoubleSide,
      vertexShader: `uniform vec4 cells[${SHAPES}];\nattribute vec4 place, looks;\n${ON_CARD}${TURNED}
        void main() {
          vec3 back = vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);${this.facing("back")}
          // The finer maps of shadows have the single lengths, and the wider one rows.
          if (own.y < 1.5 && (vTimes > 1.0) != (projectionMatrix[0][0] < 0.01)) stand = vec3(0.0, -1e5, 0.0);
          vec3 up = own.y < 1.5 ? vec3(0.0, 1.0, 0.0) : normalize(vec3(0.0, 1.0, 0.0) - 0.7 * back * back.y);
          gl_Position = projectionMatrix * viewMatrix * vec4(stand + (right * side * wide + up * high) * place.w, 1.0);
        }`,
      fragmentShader: `uniform sampler2D pictures;\n${ON_CARD}\n${ON_SHEET}
        void main() { if (textureLod(pictures, onSheet(vCells.x), clamp(log2(${(SHEET_PX / CELLS).toFixed(1)} * max(fwidth(vOn.x), fwidth(vOn.y))), 0.0, ${COARSEST})).a < 0.3) discard; gl_FragColor = vec4(1.0); }`,
    });
  }

  /** A tile's plants as seen from further off, and what each shuts out of the sky. */
  tile({ places, looks, crowns }: Grown): { plants: THREE.Mesh; crowns: THREE.InstancedMesh | null } {
    const g = instances([0, 1, 2, 0, 2, 3], places, looks), plants = new THREE.Mesh(g, this.far), box = new THREE.Box3(), at = new THREE.Vector3();
    for (let i = 0; i < places.length; i += 4) box.expandByPoint(at.set(places[i], places[i + 1], places[i + 2]));
    g.boundingSphere = box.expandByScalar(16).getBoundingSphere(new THREE.Sphere());
    plants.customDepthMaterial = this.shadow;
    plants.receiveShadow = plants.castShadow = true;
    plants.renderOrder = PLANTS_AFTER;
    const n = crowns.length / 16, discs = n ? new THREE.InstancedMesh(this.crown, this.far, 0) : null;
    if (discs) { Object.assign(discs, { instanceMatrix: new THREE.InstancedBufferAttribute(crowns, 16), count: n, boundingSphere: g.boundingSphere }); onlyCoversSky(discs); }
    return { plants: mirrored(plants), crowns: discs };
  }
  /** What tiles share, and keep when one is dropped. */
  get shared(): THREE.BufferGeometry { return this.crown; }

  /** Chooses what is drawn card by card, about an eye in the world; `changed` counts the tiles that came and went. */
  gather(eye: Place, tiles: Iterable<Planted>, swards: Planted[], changed: number): void {
    if (changed === this.chosen.of && Math.hypot(eye.x - this.chosen.x, eye.y - this.chosen.y) < STEP_M) return;
    this.chosen = { x: eye.x, y: eye.y, of: changed };
    const { anchor } = this, into = this.drawn.map(({ geometry: g }, k) => ({ ...(DRAWN[k] ?? { from: 0, to: 0, upTo: 0, most: 0 }), g, n: 0, place: g.getAttribute("place") as THREE.InstancedBufferAttribute, looks: g.getAttribute("looks") as THREE.InstancedBufferAttribute }));
    Object.assign(anchor, { x: Math.round(eye.x), y: Math.round(eye.y), z: Math.round(eye.z) });
    for (const { x, y, z, grown: { places: p, looks } } of tiles) {
      const u = eye.x - x, v = y - eye.y, reach = NEAR_M + STEP_M;
      if (u < -reach || u > 700 + reach || v > reach || v < -700 - reach) continue;
      for (let i = 0; i < p.length; i += 4) {
        if (Math.abs(p[i] - u) > reach || Math.abs(p[i + 2] - v) > reach) continue;
        const away = Math.hypot(p[i] - u, p[i + 2] - v) - STEP_M, shape = looks[i];
        if (shape >= FIRST.vine && looks[i + 3] === ROW) continue;
        for (const it of into) {
          if (away > it.upTo || shape < it.from || shape >= it.to || it.n >= it.most) continue;
          it.place.array.set([p[i] + x - anchor.x, p[i + 1] + z - anchor.z, p[i + 2] - y + anchor.y, p[i + 3]], 4 * it.n);
          for (let k = 0; k < 4; k++) it.looks.array[4 * it.n + k] = looks[i + k];
          it.n++;
        }
      }
    }
    // The nearest first, should there be too much; and of each length only what is seen from so far.
    const grass = into[DRAWN.length], away = ({ x, y }: Place) => Math.max(0, Math.hypot(x - eye.x, y - eye.y) - 36);
    for (const it of swards.sort((a, b) => away(a) - away(b))) {
      const { places: p, looks } = it.grown, least = (away(it) / SWARD_M) * 255, { place } = grass, offs = [it.x - anchor.x, it.z - anchor.z, anchor.y - it.y, 0];
      for (let i = 0; i < p.length && looks[i + 3] > least && grass.n < SWARD.most; i += 4) {
        for (let k = 0; k < 4; k++) { place.array[4 * grass.n + k] = p[i + k] + offs[k]; grass.looks.array[4 * grass.n + k] = looks[i + k]; }
        grass.n++;
      }
    }
    for (const { g, n, place, looks } of into) {
      g.instanceCount = n;
      for (const a of [place, looks]) { a.clearUpdateRanges(); a.addUpdateRange(0, 4 * n); a.needsUpdate = true; }
    }
  }

  /** Goes with the scene, whose origin is at `nose`. */
  place(nose: Place): void { this.near.position.set(this.anchor.x - nose.x, this.anchor.z - nose.z, nose.y - this.anchor.y); }

  /** Waits for the leaves, not for ever, and takes the pictures; `all` is given one of each to make shaders for. */
  async prepare(renderer: THREE.WebGLRenderer, all: THREE.Object3D): Promise<void> {
    const ready = this.come.then(() => { if (!this.gone) this.take(renderer); }, (err: unknown) => console.warn(`no leaves on the trees: ${err instanceof Error ? err.message : String(err)}`));
    await Promise.race([ready, new Promise((done) => setTimeout(done, PATIENCE_S * 1000))]);
    const one = this.tile({ places: new Float32Array([0, 0, 0, 0.01]), looks: new Uint8Array(4), crowns: new Float32Array(0) }).plants, two = new THREE.Mesh(instances([0, 1, 2], new Float32Array([0, 0, 0, 0.01]), new Uint8Array(4)), this.drawn[0].material);
    for (const it of [one, two]) { it.receiveShadow = true; all.add(it); }
  }

  /** Takes a picture of every shape from all round, its colours and which way it faces. */
  private take(renderer: THREE.WebGLRenderer): void {
    const views = this.cells.flatMap(({ x: first, y: n, z: reach }, shape) => Array.from({ length: n }, (_, k) => [shape, n === 1 ? Math.PI / 2 : (k / n) * 2 * Math.PI, first + k, reach])), g = this.drawn[0].geometry.clone();
    g.setAttribute("view", new THREE.InstancedBufferAttribute(new Float32Array(views.flat()), 4));
    g.deleteAttribute("place"); g.deleteAttribute("looks");
    g.instanceCount = views.length;
    const m = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, uniforms: { shapes: { value: this.shapes }, sprays: { value: this.sprays } }, side: THREE.DoubleSide, alphaToCoverage: true,
      vertexShader: `uniform highp sampler2D shapes;\nin vec4 view;\nout vec4 vLeaf; out vec4 vFaces;
        void main() {
          ivec2 corner = ivec2(gl_VertexID * ${PER_CORNER}, int(view.x + 0.5));
          vec4 at = texelFetch(shapes, corner, 0), more = texelFetch(shapes, corner + ivec2(1, 0), 0);
          vec3 to = vec3(cos(view.y), 0.0, sin(view.y)), right = vec3(to.z, 0.0, -to.x), n = vec3(more.x, sqrt(max(0.0, 1.0 - dot(more.xy, more.xy))), more.y);
          vec3 seen = vec3(dot(at.xyz, right) / view.w * 0.5 + 0.5, at.y, dot(at.xyz, to) / view.w);
          vLeaf = vec4(more.zw, at.w, 0.0); vFaces = vec4(dot(n, right), n.y, dot(n, to) + ${TO_EYE}, seen.z);
          vec2 cell = vec2(mod(view.z, ${CELLS}.0), floor(view.z / ${CELLS}.0));
          gl_Position = vec4((cell + clamp(seen.xy, 0.0, 1.0) * ${(1 - 2 * RIM).toFixed(3)} + ${RIM.toFixed(3)}) / ${CELLS / 2}.0 - 1.0, -0.9 * seen.z, 1.0);
        }`,
      fragmentShader: `precision highp float;\nuniform sampler2D sprays;\nin vec4 vLeaf; in vec4 vFaces;\nlayout(location = 0) out vec4 colour; layout(location = 1) out vec4 faces;
        void main() {
          vec4 leaf = texture(sprays, vLeaf.xy);
          float there = smoothstep(0.08, 0.62, leaf.a);
          if (there < 0.06) discard;
          colour = vec4(sqrt(leaf.rgb * vLeaf.z), 1.0) * there;
          faces = vec4(normalize(vFaces.xyz) * 0.5 + 0.5, vFaces.w * 0.5 + 0.5) * there;
        }`,
    });
    const scene = new THREE.Scene(), it = new THREE.Mesh(g, m), eye = new THREE.OrthographicCamera(), target = renderer.getRenderTarget(), clear = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha(), { autoUpdate } = renderer.shadowMap;
    it.frustumCulled = false;
    scene.add(it);
    renderer.shadowMap.autoUpdate = false;
    renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(this.sheet);
    renderer.render(scene, eye);
    renderer.setRenderTarget(target);
    renderer.setClearColor(clear, alpha);
    renderer.shadowMap.autoUpdate = autoUpdate;
    g.dispose(); m.dispose();
    this.near.visible = true;
  }

  dispose(): void {
    this.gone = true;
    for (const it of [this.shapes, this.sprays, this.sheet, this.far, this.shadow, ...this.drawn.map((it) => it.geometry), this.drawn[0].material, this.crown]) (it as { dispose(): void }).dispose();
  }
}

/** Many of one set of corners, which the shaders put in place. */
function instances(index: number[], places: Float32Array<ArrayBuffer>, looks: Uint8Array<ArrayBuffer>): THREE.InstancedBufferGeometry {
  const g = new THREE.InstancedBufferGeometry();
  g.setIndex(index);
  g.setAttribute("place", new THREE.InstancedBufferAttribute(places, 4));
  g.setAttribute("looks", new THREE.InstancedBufferAttribute(looks, 4));
  g.instanceCount = places.length / 4;
  return g;
}
