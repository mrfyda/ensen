// PROTOTYPE — the game's three shaders that patch nothing, in TSL: the sky, the film behind the windscreen, the lamps.

import * as THREE from "three/webgpu";

import { T } from "./tsl.ts";
import { everywhere, uniformsOf } from "./translate.ts";

import type { N } from "./tsl.ts";
import type { Page } from "./translate.ts";

type Held = Record<string, { value: unknown }>;
const PLAIN = ["side", "transparent", "depthWrite", "depthTest", "blending", "alphaToCoverage"] as const;
function node(m: THREE.Material): THREE.NodeMaterial {
  const it = new THREE.NodeMaterial();
  for (const k of PLAIN) (it as N)[k] = m[k];
  it.fog = false;
  return it;
}

/** daylight.ts's DOME. */
export function dome(m: THREE.Material, onPage: (builder: N) => boolean, asSeen: (light: N) => N): THREE.NodeMaterial {
  const it = node(m), u = uniformsOf(m) as Held, v = (key: string) => everywhere(u[key]);
  it.vertexNode = (T.modelViewProjection).xyww;
  it.fragmentNode = T.Fn((builder: N) => {
    const way = T.normalize(T.varying(T.positionGeometry)), sunWay = v("sunWay"), up = way.y.max(0);
    const level = (d: N) => T.normalize(T.vec3(d.x, 0, d.z).add(1e-5)), toSun = (T.dot(level(way), level(sunWay))).mul(0.5).add(0.5).max(0);
    const rim = T.mix(v("low"), v("glow"), toSun.pow(5).mul(T.exp(up.mul(-3.2)))), near = (T.dot(way, sunWay)).max(0);
    let sky: N = T.mix(rim, v("top"), (T.exp(up.mul(-3.6))).oneMinus());
    sky = sky.add(v("disc").mul((T.smoothstep(0.99994, 0.99998, near)).mul(30).add(near.pow(700).mul(0.8)).add(near.pow(60).mul(0.1))));
    sky = T.mix(sky, T.vec3(T.dot(sky, T.vec3(0.2126, 0.7152, 0.0722))), v("calm")).mul(v("dim"));
    if (!onPage(builder)) return T.vec4(sky, 1);
    // three.js's dithering_pars_fragment.
    const grid = T.rand(T.screenCoordinate.xy), shift = T.mix(T.vec3(0.5 / 255, -0.5 / 255, 0.5 / 255).mul(2), T.vec3(0.5 / 255, -0.5 / 255, 0.5 / 255).mul(-2), grid);
    return T.vec4(asSeen(sky).add(shift), 1);
  })();
  return it;
}

/** The film by way of a canvas, where the browser does not copy a VideoFrame to the graphics card. */
function painted(film: THREE.VideoFrameTexture): THREE.Texture {
  const canvas = document.createElement("canvas"), ctx = canvas.getContext("2d", { alpha: false })!, picture = new THREE.CanvasTexture(canvas), { setFrame } = film;
  Object.assign(picture, { minFilter: film.minFilter, generateMipmaps: film.generateMipmaps });
  const paint = (frame: VideoFrame | undefined) => {
    if (!frame?.displayWidth) return;
    if (canvas.width !== frame.displayWidth) { [canvas.width, canvas.height] = [frame.displayWidth, frame.displayHeight]; picture.dispose(); }
    ctx.drawImage(frame, 0, 0);
    picture.needsUpdate = true;
  };
  film.setFrame = (frame) => { setFrame.call(film, frame); paint(frame as unknown as VideoFrame); };
  paint(film.image as VideoFrame | undefined);
  return picture;
}

/** cab-view.ts's BACKDROP. */
export function backdrop(m: THREE.Material, inline: boolean, page: Page): THREE.NodeMaterial {
  const it = node(m), u = uniformsOf(m) as Held, film = T.texture(page.takesFrames ? u.map.value as THREE.Texture : painted(u.map.value as THREE.VideoFrameTexture));
  it.toneMapped = false;
  it.fragmentNode = T.Fn(() => {
    const at = (T.uv()).sub(0.5).mul(everywhere(u.spread)).add(0.5).toVar(), out = T.max(at.x.negate(), at.x.sub(1), at.y.negate(), at.y.sub(1)).toVar();
    const r = T.min(0.05, out.max(0).mul(0.4)), mirror = T.mod(at.add(1), 2).sub(1).abs();
    let sum: N = T.vec3(0);
    for (let i = -4; i <= 4; i++) for (let j = -1; j <= 1; j++) sum = sum.add(film.sample(mirror.add(T.vec2(i * 0.25, j * 0.4).mul(r)).clamp(0, 1)).level(r.mul(100)).rgb);
    const seen = T.select(out.lessThanEqual(0), film.sample(at).level(0).rgb, sum.div(27));
    return T.vec4(inline ? seen : T.sRGBTransferEOTF(seen), 1);
  })();
  return it;
}

/** glow.ts's SHADER, a quad a lamp. */
export function lamp(m: THREE.Material, inline: boolean): THREE.NodeMaterial {
  const it = node(m), u = uniformsOf(m) as Held, v = (key: string) => everywhere(u[key]), kind = T.attribute("kind", "vec2");
  const place = T.vec4(T.attribute("position", "vec3"), 1), eye = (T.modelViewMatrix).mul(place), away = eye.z.negate().max(0.1), own = kind.x.mul(v("pixels")).div(away);
  const to = T.normalize((T.cameraPosition).sub((T.modelWorldMatrix).mul(place).xyz));
  const seen = T.varying((T.smoothstep(0.05, 0.6, T.dot(to.xz, T.attribute("way", "vec2")))).mul((T.smoothstep(v("fades").mul(0.6), v("fades"), away)).oneMinus()));
  const core = T.max(own, v("least")), share = T.float(1).div(T.mix(1.6, 3, (T.smoothstep(1, 2, own.div(v("least")))).oneMinus())), size = core.div(share);
  const corner = T.attribute("corner", "vec2"), middle = (T.cameraProjectionMatrix).mul(eye).toVar();
  it.vertexNode = T.vec4(middle.xy.add(corner.mul(size).div(T.viewportSize).mul(middle.w)), middle.zw);
  const shape = T.varying(kind.y), flat = T.varying(share), tint = T.varying(T.attribute("tint", "vec3")), night = v("night");
  const look = T.Fn(() => {
    const p = T.varying(corner).div(flat).toVar();
    const q = T.select(shape.greaterThan(1.5), p.mul(T.vec2(3.2, 1)), T.select(shape.greaterThan(0.5), p.mul(T.vec2(1, 3.2)), p));
    const r = T.select(shape.greaterThan(0.5), T.max(q.x.abs(), q.y.abs()), T.length(q)).toVar(), disc = (T.smoothstep(0.85, 1.05, r)).oneMinus();
    const halo = T.exp(r.sub(0.8).max(0).mul(-1.7)).mul(T.mix(0.22, 0.6, night)).mul((T.smoothstep(1.2, T.float(1).div(flat), r)).oneMinus());
    const a = T.max(disc, halo).mul(seen).toVar();
    a.lessThan(0.01).discard();
    const colour = T.mix(tint, T.vec3(1), disc.mul(0.35).mul((T.smoothstep(0, 0.7, r)).oneMinus()));
    return T.vec4(inline ? colour : T.sRGBTransferEOTF(colour), a);
  });
  it.fragmentNode = look();
  return it;
}
