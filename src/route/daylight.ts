// DAYLIGHT — the sun and the sky of a date and time over Portugal, from day through
// dusk to night.
//
// Where the sun is, is worked out (after the Astronomical Almanac's low-precision
// formulae: right to a hundredth of a degree or so). ASSUMED: a clear sky, as nothing
// here knows the weather, and no moon; and the colours of twilight, which are by eye.

import * as THREE from "three";

import { HAZE, haze } from "./haze.ts";
import { lampLight } from "./tunnels.ts";

import type { Light, Stage } from "./light.ts";
import type { World } from "./world.ts";

const RAD = Math.PI / 180;

/** Where the sun stands, in degrees: its height above the horizon, with the air's bending of light, and its bearing from north by east. */
export function sunAt(moment: Date, lat: number, lon: number): { height: number; bearing: number } {
  const days = moment.getTime() / 86_400_000 - 10_957.5, wrap = (d: number) => ((d % 360) + 360) % 360;       // since noon of 1 January 2000
  const mean = wrap(280.46 + 0.9856474 * days), g = wrap(357.528 + 0.9856003 * days) * RAD;
  const along = (mean + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD, tilt = (23.439 - 0.0000004 * days) * RAD;
  const right = Math.atan2(Math.cos(tilt) * Math.sin(along), Math.cos(along)), up = Math.asin(Math.sin(tilt) * Math.sin(along));
  const hour = (wrap((18.697374558 + 24.06570982441908 * days) * 15 + lon) * RAD) - right, phi = lat * RAD;
  const true_ = Math.asin(Math.sin(phi) * Math.sin(up) + Math.cos(phi) * Math.cos(up) * Math.cos(hour)) / RAD;
  const bearing = wrap(Math.atan2(-Math.sin(hour), Math.tan(up) * Math.cos(phi) - Math.sin(phi) * Math.cos(hour)) / RAD);
  return { height: true_ + (true_ > -1 ? 0.0167 / Math.tan((true_ + 10.3 / (true_ + 5.11)) * RAD) : 0), bearing };
}

/** What the sky is like with the sun at a height: linear light, brightest about 1 by day. */
interface Sky { height: number; top: number[]; low: number[]; glow: number[]; sun: number[]; power: number }
const SKIES: Sky[] = [
  { height: -18, top: [0.0022, 0.0030, 0.0066], low: [0.0090, 0.0100, 0.0140], glow: [0.0090, 0.0100, 0.0140], sun: [1, 0.5, 0.3], power: 0 },
  { height: -12, top: [0.0032, 0.0050, 0.0125], low: [0.0125, 0.0150, 0.0240], glow: [0.0240, 0.0190, 0.0230], sun: [1, 0.5, 0.3], power: 0 },
  { height: -6, top: [0.010, 0.019, 0.052], low: [0.034, 0.043, 0.075], glow: [0.190, 0.092, 0.050], sun: [1, 0.45, 0.25], power: 0 },
  { height: -1.5, top: [0.045, 0.085, 0.190], low: [0.155, 0.165, 0.230], glow: [0.760, 0.370, 0.160], sun: [1, 0.42, 0.2], power: 0 },
  { height: 1, top: [0.070, 0.135, 0.290], low: [0.250, 0.270, 0.345], glow: [1.000, 0.560, 0.260], sun: [1, 0.48, 0.23], power: 0.6 },
  { height: 6, top: [0.092, 0.190, 0.420], low: [0.400, 0.460, 0.570], glow: [0.940, 0.740, 0.520], sun: [1, 0.74, 0.5], power: 2.6 },
  { height: 16, top: [0.088, 0.200, 0.460], low: [0.470, 0.570, 0.720], glow: [0.820, 0.800, 0.760], sun: [1, 0.89, 0.74], power: 4.6 },
  { height: 45, top: [0.070, 0.180, 0.450], low: [0.480, 0.600, 0.760], glow: [0.660, 0.730, 0.800], sun: [1, 0.96, 0.89], power: 6.4 },
];

function skyAt(height: number): Sky {
  const i = Math.max(1, SKIES.findIndex((s) => s.height >= height)), last = height >= SKIES[SKIES.length - 1].height, a = SKIES[last ? SKIES.length - 2 : i - 1], b = SKIES[last ? SKIES.length - 1 : i];
  const f = Math.max(0, Math.min(1, (height - a.height) / (b.height - a.height)));
  // Between two of them light falls away evenly to the eye, not to a meter.
  const mix = (p: number[], q: number[]) => p.map((v, k) => Math.exp(Math.log(v) + f * (Math.log(q[k]) - Math.log(v))));
  return { height, top: mix(a.top, b.top), low: mix(a.low, b.low), glow: mix(a.glow, b.glow), sun: mix(a.sun, b.sun), power: a.power + f * (b.power - a.power) };
}

const DOME = {
  // At the very back, whatever its radius, so that it can be drawn last and only where nothing else is.
  vertexShader: "varying vec3 vWay; void main() { vWay = position; gl_Position = (projectionMatrix * modelViewMatrix * vec4(position, 1.0)).xyww; }",
  fragmentShader: `
    varying vec3 vWay;
    uniform vec3 top, disc, ground;
    uniform float dim, calm;
    ${HAZE}
    #include <common>
    #include <dithering_pars_fragment>
    void main() {
      vec3 way = normalize(vWay);
      float up = max(way.y, 0.0);
      vec3 sky = mix(skyRim(way, up), top, 1.0 - exp(-up * 3.6));
      float near = max(dot(way, hazeSun), 0.0);
      sky += disc * (smoothstep(0.99994, 0.99998, near) * 30.0 + pow(near, 700.0) * 0.8 + pow(near, 60.0) * 0.10);
      sky = mix(sky, vec3(dot(sky, vec3(0.2126, 0.7152, 0.0722))), calm) * dim;
      sky = mix(sky, ground, smoothstep(0.0, 0.1, -way.y) * step(0.001, calm));
      gl_FragColor = vec4(sky, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      #include <dithering_fragment>
    }`,
};

/** Degrees the sun moves before the light is worked out again. */
const STEP = 0.4;
/** How much of its colour the sky's light loses to an eye that is out in it. By eye. */
const CALM = 0.45;
/** By eye: sunlit walls stay short of white, and what is under a roof can still be told. */
const EXPOSURE = 1.25;
/** What land throws back of the light that falls on it, on average. */
const LAND = [0.17, 0.155, 0.12];

export function createDaylight({ renderer, scene, sun, surfaces: M }: Stage, world: World): Light {
  const fog = scene.fog = new THREE.Fog(0xffffff, 150, 1250), way = haze.hazeSun.value, daylight = new THREE.Color();
  const uniforms = { ...haze, top: { value: new THREE.Color() }, ground: { value: new THREE.Color() }, disc: { value: new THREE.Color() }, dim: { value: 1 }, calm: { value: 0 } };
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1300, 32, 24), new THREE.ShaderMaterial({ ...DOME, uniforms, side: THREE.BackSide, fog: false, dithering: true, depthWrite: false }));
  dome.renderOrder = 1000;
  dome.frustumCulled = false;
  const alone = new THREE.Scene(), pmrem = new THREE.PMREMGenerator(renderer);
  let mirrored: THREE.WebGLRenderTarget | null = null, shown = { height: NaN, bearing: NaN }, inCab = true;
  M.concrete.color.set(0xc4bdb2);
  renderer.toneMappingExposure = EXPOSURE;
  const wire = M.wire.color.clone();

  const light: Light = {
    sun: way, night: 0, headlight: 0.25, daylight, pixelRatio: 1.5,
    at(moment, lat, lon) {
      const { height, bearing } = sunAt(moment, lat, lon);
      if (Math.abs(height - shown.height) < STEP && Math.abs(bearing - shown.bearing) < STEP * 4) return;
      shown = { height, bearing };
      const s = skyAt(height), h = Math.max(height, -8) * RAD;
      way.set(Math.sin(bearing * RAD) * Math.cos(h), Math.sin(h), -Math.cos(bearing * RAD) * Math.cos(h));
      uniforms.top.value.fromArray(s.top);
      uniforms.disc.value.fromArray(s.sun).multiplyScalar(height > -1 ? 1 : 0);
      sun.color.fromArray(s.sun);
      sun.intensity = s.power;

      // The sky lights everything, and steel mirrors it; from below comes what the land throws back.
      const falls = (k: number) => (s.power * s.sun[k] * Math.max(0, Math.sin(height * RAD))) / Math.PI + 0.45 * s.top[k] + 0.55 * s.low[k];
      uniforms.ground.value.setRGB(...LAND.map((v, k) => v * falls(k)) as [number, number, number]);
      haze.hazeLow.value.fromArray(s.low); haze.hazeGlow.value.fromArray(s.glow);
      uniforms.dim.value = 1; uniforms.calm.value = CALM;
      scene.remove(dome); alone.add(dome);
      const before = mirrored;
      mirrored = pmrem.fromScene(alone, 0, 1, 2000);
      before?.dispose();
      scene.environment = mirrored.texture;
      scene.add(dome);
      uniforms.calm.value = 0;

      const bright = Math.max(...s.low), night = 1 - THREE.MathUtils.smoothstep(height, -7, 1);
      (light as { night: number }).night = night;
      daylight.setRGB((s.top[0] + 2 * s.low[0]) / 3, (s.top[1] + 2 * s.low[1]) / 3, (s.top[2] + 2 * s.low[2]) / 3).lerp(new THREE.Color(bright, bright, bright), 0.4);
      M.wire.color.copy(wire).multiplyScalar(Math.min(1, bright * 2));
      lampLight.outside.value.setRGB(2.5, 2.1, 1.5).multiplyScalar(night);
      lampLight.inside.value.setRGB(2.2, 2.0, 1.7);
      M.lampglass.emissiveIntensity = 5 * night;
      world.setNight?.(night);
      light.show(inCab);
    },
    show(cab) {
      inCab = cab;
      const s = skyAt(shown.height), dim = cab ? 1 : 0.8;       // the HUD's bare text has to read against it
      uniforms.dim.value = dim;
      // Haze is the colour of the sky just above the horizon, all round.
      haze.hazeLow.value.fromArray(s.low).multiplyScalar(dim); haze.hazeGlow.value.fromArray(s.glow).multiplyScalar(dim);
      fog.color.setRGB(...[0, 1, 2].map((k) => (0.72 * s.low[k] + 0.28 * s.glow[k]) * dim) as [number, number, number]);
      Object.assign(fog, world.horizon ? { near: 250, far: cab ? 11000 : 9000 } : { near: 150, far: 1250 });
      scene.environmentIntensity = 1;
    },
  };
  return light;
}
