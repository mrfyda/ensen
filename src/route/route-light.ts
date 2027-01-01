// ROUTE LIGHT — a summer sunrise, always the same one: the light the Recordings were
// filmed in, for the views of the filmed Routes.

import * as THREE from "three";

import { make } from "./renderers.ts";

import { haze } from "./haze.ts";
import { painted, rnd } from "./world-surfaces.ts";

import type { Light, Stage } from "./light.ts";

const HAZE = "#9d9490";
const SKY_DIM = 0.62;              // the HUD's bare text has to read against it
// Lisbon's summer sunrise, east-north-east, a little way up.
const SUN_AZIMUTH = THREE.MathUtils.degToRad(68), SUN_HEIGHT = THREE.MathUtils.degToRad(19);
const SUN = new THREE.Vector3(
  Math.sin(SUN_AZIMUTH) * Math.cos(SUN_HEIGHT), Math.sin(SUN_HEIGHT), -Math.cos(SUN_AZIMUTH) * Math.cos(SUN_HEIGHT));

function skyTexture(glow = false) {
  const W = 4096, H = 2048;
  // SphereGeometry's own mapping: u runs from -x round through +z.
  const sunU = Math.atan2(SUN.z, -SUN.x) / (Math.PI * 2);
  const sx = sunU * W, sy = (0.5 - Math.asin(SUN.y) / Math.PI) * H;
  return painted(W, H, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    for (const [at, c] of glow ? [
      [0, "#4d6f9c"], [0.3, "#7d9cc0"], [0.4, "#b3bccb"], [0.455, "#e6cdb8"], [0.49, "#f7bd8c"], [0.51, "#f0b283"], [0.54, "#706f69"], [1, "#5a5a55"],
    ] as const : [
      [0, "#233750"], [0.25, "#3f587a"], [0.38, "#6b8099"], [0.45, "#93969d"], [0.485, HAZE], [0.51, HAZE],
      [0.54, "#706f69"], [1, "#5a5a55"],
    ] as const) g.addColorStop(at, c);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W, H * 0.502);
    ctx.clip();
    for (const [r, c] of [[1240, "255,190,134,0.36"], [480, "255,214,164,0.5"], [90, "255,240,214,0.95"]] as const) {
      const s = ctx.createRadialGradient(sx, sy, 0, sx, sy, r);
      s.addColorStop(0, `rgba(${c})`);
      s.addColorStop(1, `rgba(${c.slice(0, c.lastIndexOf(","))},0)`);
      ctx.fillStyle = s;
      ctx.fillRect(sx - r, sy - r, r * 2, r * 2);
    }
    ctx.filter = "blur(12px)";
    for (let i = 0; i < 90; i++) {
      const x = rnd(0, W), y = rnd(H * 0.24, H * 0.46), near = Math.max(0, 1 - Math.abs(x - sx) / 1400);
      ctx.fillStyle = `rgba(${196 + near * 59},${178 + near * 34},${170 + near * 4},${rnd(0.05, 0.16)})`;
      ctx.beginPath();
      ctx.ellipse(x, y, rnd(120, 520), rnd(5, 22), rnd(-0.04, 0.04), 0, 7);
      ctx.fill();
    }
    ctx.restore();
    // Distant trees: a horizon for the eye, and a dark line for the steel to mirror.
    for (const [base, lift, c] of [[0.5025, 17, "#77756f"], [0.504, 11, "#555a4d"]] as const) {
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.moveTo(0, H * 0.512);
      for (let x = 0; x <= W; x += 3) {
        const a = (x / W) * Math.PI * 2;
        const crown = 0.55 + 0.25 * Math.sin(a * 9 + lift) + 0.2 * Math.sin(a * 23 + 1) + 0.35 * Math.random() ** 2;
        ctx.lineTo(x, H * base - lift * crown);
      }
      ctx.lineTo(W, H * 0.512);
      ctx.fill();
    }
  });
}

/** `horizon` is whether the land is known as far as that. */
export function createRouteLight({ renderer, scene, sun, surfaces: M }: Stage, horizon: boolean): Light {
  const fog = scene.fog = new THREE.Fog(new THREE.Color(HAZE).multiplyScalar(SKY_DIM), 110, 460);
  const skyMaterial = new THREE.MeshBasicMaterial({
    map: skyTexture(), side: THREE.BackSide, fog: false, dithering: true, depthTest: false, depthWrite: false,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1300, 48, 32), skyMaterial);
  // The brushed steel is mostly reflection, so it needs a sky to reflect.
  const pmrem = make.reflections(renderer);
  const skyOnly = new THREE.Scene().add(sky);
  scene.environment = pmrem.fromScene(skyOnly, 0, 1, 2000).texture;
  scene.environmentIntensity = 0.85;
  pmrem.dispose();
  skyMaterial.color.setScalar(SKY_DIM);
  sky.renderOrder = -1;                      // behind land further off than its own radius
  scene.add(sky);
  sun.color.set(0xffeada);
  sun.intensity = 3.7;

  haze.hazeSun.value.copy(SUN);
  haze.landLight.value.setRGB(0.09, 0.08, 0.06);

  let dawn: THREE.Texture | null = null;
  const plain = skyMaterial.map;
  return {
    sun: SUN, night: 0, headlight: 1, daylight: new THREE.Color().setRGB(0.6, 0.55, 0.52, THREE.SRGBColorSpace), pixelRatio: 2,
    at() {},
    tick() {},
    show(inCab) {
      this.pixelRatio = inCab ? 1.5 : 2;
      Object.assign(fog, inCab ? { near: 150, far: horizon ? 5200 : 1250 } : { near: 110, far: 460 });
      // From the cab nothing has to be legible over the sky, and the Recording's dawn is brighter than its track.
      skyMaterial.map = inCab ? (dawn ??= skyTexture(true)) : plain;
      skyMaterial.color.setScalar(inCab ? 1 : SKY_DIM);
      fog.color.set(inCab ? 0xd9b293 : HAZE).multiplyScalar(inCab ? 0.85 : SKY_DIM);
      haze.hazeLow.value.copy(fog.color); haze.hazeGlow.value.copy(fog.color);
      haze.hazeM.value = inCab ? (horizon ? 2600 : 700) : 420;
      M.polished.envMapIntensity = inCab ? 2.6 : 1;
      M.polished.color.set(inCab ? 0xffffff : 0xc9c6c0);
      scene.environmentIntensity = inCab ? 0.95 : 0.85;
      sun.intensity = inCab ? 2.6 : 3.7;
      sun.color.set(inCab ? 0xffdcb4 : 0xffeada);
      M.ground.color.set(inCab ? 0xb4b09c : 0xffffff);
      M.concrete.color.set(inCab ? 0xa39c92 : 0xffffff);
    },
  };
}
