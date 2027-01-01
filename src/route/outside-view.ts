// OUTSIDE VIEW — the Unit seen from the lineside, or the way ahead seen from its cab,
// in the world around the track.
//
// The train takes its place on the real track from the engine's own position. The
// world is world.ts's: this module owns the train, the cameras and the headlight.
//
// Everything is drawn relative to the nose of the train, which stays at the scene
// origin: a run can be 600 km long, and at that distance single-precision vertices
// would visibly shake. World axes: x east, y up, z south.
//
// Reached by dynamic import only, to keep three.js out of drives with no 3D.

import * as THREE from "three";

import { make } from "./renderers.ts";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

import { TrainDoors } from "../unit-models/doors.ts";
import { TrainMirrors } from "../unit-models/mirrors.ts";
import { eyeInDark } from "../unit-models/lamps.ts";
import { readyCar } from "../unit-models/ready-car.ts";
import { ofSaloon, saloonNight } from "../unit-models/saloon.ts";
import { canvasTexture } from "../unit-models/shapes.ts";
import { CabLightWatch } from "./cab-light.ts";
import { CameraRig } from "./camera-rig.ts";
import { CabMask } from "./cab-mask.ts";
import { mirrored, ofOwnTrain, sees } from "./layers.ts";
import { leanAt, leanOver } from "./tilting.ts";
import { SkyShade } from "./sky-shade.ts";
import { told } from "./start-steps.ts";
import { OFTEN, SunShadows } from "./sun-shadows.ts";
import { trackShade } from "./track-shade.ts";
import { TrainSight } from "./train-sight.ts";
import { runWater, WaterMirror } from "./water.ts";
import { lampsHere, openAirM, shutOut, trainInDark } from "./tunnels.ts";
import { printOf, WindowLight } from "./window-light.ts";

import type { Trip, UnitCar, UnitModel } from "../content/trains.ts";
import type { Calling } from "../unit-models/mirrors.ts";
import type { CabLight } from "./cab-light.ts";
import type { Pose, Sighting, ViewName } from "./camera-views.ts";
import type { Light, Stage } from "./light.ts";
import type { Place } from "./ribbon.ts";
import type { Living } from "./living.ts";
import type { Eye, View3D } from "./view-3d.ts";
import type { World } from "./world.ts";

export interface OutsideView extends View3D {
  /** The train from the view that was gone to. `eye` is where the Driver looks out from, as it may have come from there or be on its way there. */
  render(posM: number, velMs: number, eye: Eye, dt: number): void;
  /** The train from wherever the caller holds a camera. `busy`: as below. `dark`: how much of the light is gone, 0 to 1. */
  renderPosed(posM: number, velMs: number, pose: Pose, busy?: boolean, dark?: number): void;
  /** What a camera at each of some places would see of the train, without anything of it being shown. */
  sightings(posM: number, velMs: number, poses: readonly Pose[]): Sighting[];
  /** Goes to another view, by a flight or, with `cut`, at once. */
  go(view: ViewName, posM: number, velMs: number, eye: Eye, cut?: boolean): void;
  /** Whether a view shows the train where it is. */
  works(view: ViewName, posM: number): boolean;
  /** The view that is shown, whether the camera is on its way to it, and what is to be seen of the cab from inside it, 0 to 1. */
  readonly shown: { view: ViewName; flying: boolean; aboard: boolean; cab: number };
  readonly trainM: number;
  /** Whether what is shown is the way ahead from the cab, with no train to be seen. */
  inCab(on: boolean): void;
  /** The world from the Driver's seat. `busy` is a picture with other work in it: what can wait for the next one does. */
  renderFrom(posM: number, velMs: number, eye: Eye, busy?: boolean): void;
  /** Goes along with the train unseen, so that the world is there when it is looked at. */
  follow(posM: number, velMs: number): void;
  /** What comes in through the windows of the cab: the sky's light, less what a tunnel shuts out. */
  daylightAt(posM: number, into: THREE.Color): THREE.Color;
  /** What of the sun, of lamps and of what is mirrored gets to the windows of a cab that has said where they are: as of the last picture from it. */
  readonly intoCab: CabLight;
  /** Told what of the world could not be had. */
  onTrouble: ((message: string) => void) | null;
  /** Whether the world is there where the train is. */
  readyAt(posM: number): boolean;
  /** So many seconds have gone by out there since the last picture: none while the game is paused. */
  pass(seconds: number): void;
  /** What the train does about stations: its doors open on whatever side has a platform, and its mirrors come out. */
  calls(at: Calling): void;
  /** The date and time it is out there, and where on earth: told now and then, so nothing may move by it that is seen to move. */
  at(moment: Date, lat: number, lon: number): void;
  /** The signals and other trains in it. */
  readonly living: Living | null;
  /** The camera beside the train, the cars as they stand, and what they stand in: a sound is heard from there. */
  readonly stands: { camera: THREE.Camera; cars: readonly UnitCar[]; world: World };
  dispose(): void;
}

export interface OutsideViewOpts {
  /** The canvas on top, which is the one the pointer reaches. */
  surface: HTMLCanvasElement;
  /** What to draw on, where it is not to be a canvas of its own. */
  canvas?: HTMLCanvasElement | OffscreenCanvas;
  /** Null leaves the track empty: the world is still there to be seen from the cab. */
  model: UnitModel | null;
  coupledUnits: number;
  /** Made for a train this long, whose pantographs reach this high. */
  world(trainM: number, contactWireM: number): World | Promise<World>;
  light(stage: Stage, world: World): Light;
  /** Signals and other trains, where the line has them. */
  living?(stage: Stage, light: Light): Living;
  /** What the train's signs say, where that is known. */
  trip?: Trip;
  /** Where the train will be first. */
  startM: number;
  /** The Unit's length, for one with no model (m). */
  lengthM?: number;
  /** When and where that is, if it is known already: what the light needs for it is fetched meanwhile. */
  moment?: Parameters<Light["at"]>;
}

// Something to carry the Driver's eye where no exterior is modelled.
const unseen = (lengthM: number): UnitModel => ({
  lengthM, contactWireM: 5.5,
  build: () => [{ object: new THREE.Group(), behind: 12, pivot: 8 }],
});

/** So many shaders at a time, where the browser would make the page wait while they are made: with other work in between it need not. */
const A_FEW = 6;
/** Has the shaders made for all that is in a scene, some each time it is called, and says whether there are more. */
function shadersOf(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): () => boolean {
  const one = new Map<string, THREE.Object3D>(), part = new THREE.Group(), most = renderer.extensions.has("KHR_parallel_shader_compile") ? Infinity : A_FEW;
  scene.traverse((it) => {
    if (!("material" in it)) return;
    const { material, geometry, instanceColor } = it as THREE.InstancedMesh;
    one.set(`${[material].flat().map((m) => m.uuid)} ${Object.keys(geometry?.attributes ?? {})} ${it instanceof THREE.InstancedMesh} ${!!instanceColor} ${it.receiveShadow}`, it);
  });
  const all = [...one.values()];
  return () => {
    part.children = all.splice(0, most);
    if (part.children.length) renderer.compile(part, camera, scene);
    return all.length > 0;
  };
}

export async function createOutsideView(o: OutsideViewOpts): Promise<OutsideView> {
  const model = o.model ?? unseen(o.lengthM ?? 100);
  const trainM = model.lengthM * o.coupledUnits, world = await o.world(trainM, model.contactWireM), { line } = world;
  const renderer = make.renderer({ canvas: o.canvas, antialias: true, powerPreference: "high-performance" });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.92;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  const sun = new THREE.DirectionalLight();
  const stage: Stage = { renderer, scene, sun, surfaces: world.mesher.surfaces, ground: world.root }, light = o.light(stage, world);
  if (o.moment) light.at(...o.moment);
  const living = o.living?.(stage, light) ?? null;
  const shadows = new SunShadows(renderer, scene, sun, (map) => world.casts?.(map), (others) => [...(trainShown ? cars.map(({ object }) => object) : []), ...(others ? living?.trains.children ?? [] : [])]), skyShade = new SkyShade(renderer, scene), mirror = new WaterMirror(renderer, scene), windowLight = new WindowLight(renderer), cabMask = new CabMask();
  world.onBuilt = (x, y, radiusM) => { shadows.touch(x, y, radiusM); skyShade.touch(x, y, radiusM); };
  scene.add(world.root, cabMask.mesh);
  if (living) scene.add(living.root);

  // ── The train, each car on its own two bogies ──────────────────────────
  const cars: UnitCar[] = [];
  for (let i = 0; i < o.coupledUnits; i++) {
    for (const car of model.build(i, o.coupledUnits, o.trip)) cars.push({ ...car, behind: car.behind + i * model.lengthM });
  }
  const shade = trackShade();
  for (const car of cars) {
    const { object, lengthM = 0, centreM = 0 } = car;
    readyCar(car, car === cars[0], true);
    scene.add(object);
    if (!lengthM) continue;
    object.add(shade(lengthM, centreM));
  }
  const skins = new Set<THREE.Material>();
  for (const { object } of cars) object.traverse((it) => { if (it instanceof THREE.Mesh) for (const m of [it.material].flat()) if (m instanceof THREE.MeshStandardMaterial || ofSaloon(m)) skins.add(m); });
  for (const m of skins) shutOut(m, "train");
  trainInDark.lengthM.value = trainM;
  const litCars = cars.flatMap(({ object, behind }) => { const print = printOf(object); return print ? [{ car: object, print, behind }] : []; });
  // By day, in a tunnel, where its faint edges are seen too, and at night, when it is all there is to see by.
  const BEAM = { power: 260, angle: 0.34, reach: 90, aim: 24 }, IN_DARK = { power: 210, angle: 0.8, reach: 120, aim: 30 }, AT_NIGHT = { power: 1000, angle: 0.4, reach: 500, aim: 70 };
  /** An eye that sees by nothing else takes a lamp for nearly white. */
  const LAMPLIGHT = [new THREE.Color(0xffe9c4), new THREE.Color(0xfff0dc)] as const;
  const beam = new THREE.SpotLight(LAMPLIGHT[0], BEAM.power, BEAM.reach, BEAM.angle, 0.9, 1.4);
  beam.position.set(cars[0].behind + 0.3, 1.7, 0);
  beam.target.position.set(cars[0].behind + 24, -0.6, 0);
  const doors = new TrainDoors(cars, world.root), mirrors = new TrainMirrors(world.root);
  mirrors.on(cars[0].object);
  let calling: Calling | null = null;
  for (const { object } of cars) object.traverse(ofOwnTrain);
  // Every camera sees it: with another number of lights three.js looks up the shader of each material again.
  cars[0].object.add(mirrored(beam), beam.target);

  // ── Camera ─────────────────────────────────────────────────────────────
  const camera = new THREE.PerspectiveCamera(36, 16 / 9, 0.2, world.horizon ? 14_000 : 1700);
  camera.rotation.order = "YXZ";
  const rig = new CameraRig(world, trainM, matchMedia("(prefers-reduced-motion: reduce)").matches);
  // What the Player does to a view with the pointer is done to a camera of its own, whose place says how far that goes.
  const HELD_M = 10, hand = new THREE.PerspectiveCamera(), controls = new OrbitControls(hand, o.surface);
  controls.enablePan = false;
  controls.enableDamping = true;
  controls.enabled = false;
  let turning = 0, nose: Place = { x: 0, y: 0, z: 0 }, taken = 0;
  const up = new THREE.Vector3(0, 1, 0), arm = new THREE.Vector3();
  function letGo() {
    hand.position.set(0, 0, HELD_M);
    controls.enableDamping = false;                   // or it would drift on
    controls.update();
    controls.enableDamping = true;
  }
  letGo();

  /** How near another view may be brought (m), and how far off. */
  const NEAREST_M = 5, FURTHEST_M = 140;
  function placeCamera(s: number, velMs: number, eye: Eye, dt: number): Pose {
    if (rig.taken !== taken) { taken = rig.taken; letGo(); }
    hand.position.applyAxisAngle(up, turning * 1.1 * dt);
    controls.update();
    const { x, y, z } = hand.position, scale = hand.position.length() / HELD_M, lift = Math.asin(y / hand.position.length());
    const pose = rig.step({ s, velMs }, dt, { spin: Math.atan2(x, z), lift, scale }, seated(eye), () => (living?.seen ?? []).flatMap((t) => (t.awayM < 600 ? t.at.map(([x, , z]) => ({ x: x + nose.x, y: nose.y - z })) : [])));
    controls.minDistance = HELD_M * Math.min(1, (NEAREST_M * scale) / pose.far);
    controls.maxDistance = HELD_M * Math.max(2, (FURTHEST_M * scale) / pose.far);
    const high = Math.PI / 2 + lift + pose.pitch;         // with nothing done to it, from straight above
    controls.minPolarAngle = Math.max(0, Math.PI - high - 1.5);
    controls.maxPolarAngle = Math.min(Math.PI, Math.PI - high + 0.07);
    hold(pose);
    return pose;
  }
  function hold(pose: Pose) {
    camera.position.set(pose.x - nose.x, pose.z - nose.z, -(pose.y - nose.y));
    camera.rotation.set(pose.pitch, pose.yaw - Math.PI / 2, -(pose.roll ?? 0));
    camera.fov = pose.fov;
    camera.updateProjectionMatrix();
  }

  let width = 0, height = 0, ratio = 0;
  function fit() {
    const w = o.surface.clientWidth, h = o.surface.clientHeight, r = Math.min(light.pixelRatio, devicePixelRatio);
    if (w === width && h === height && r === ratio) return;
    [width, height, ratio] = [w, h, r];
    renderer.setPixelRatio(r);
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  /** What an eye at `s` makes of the headlight, and of haze, from out in the open (`dark` is 0) to deep in a tunnel (1). */
  function eyeAt(s: number, dark: number) {
    openAirM.value = (1 - dark) * world.tunnels.mouths.reduce((least, m) => (m.day[0] < m.day[1] ? Math.min(least, Math.abs(m.s - s)) : least), 1e4);
    const mix = (k: keyof typeof BEAM) => THREE.MathUtils.lerp(THREE.MathUtils.lerp(BEAM[k], AT_NIGHT[k], light.night), IN_DARK[k], dark);
    beam.intensity = mix("power") * THREE.MathUtils.lerp(light.headlight, 1, Math.max(dark, light.night));
    beam.color.lerpColors(...LAMPLIGHT, dark);
    beam.angle = mix("angle");
    beam.distance = mix("reach");
    beam.penumbra = light.night > 0.5 || dark > 0.5 ? 1 : 0.9;
    beam.target.position.x = cars[0].behind + mix("aim");
    eyeInDark.value = Math.max(light.night, dark);
  }

  // A world that rolls is not for a Player who asked for less motion.
  const tilt = matchMedia("(prefers-reduced-motion: reduce)").matches ? undefined : model.tilt;
  let lastS = NaN, cab = false, begun = false;
  const darkAt = (s: number) => world.tunnels.dark(s, 0, line.at(s).z);
  function placeWorld(posM: number, velMs: number): number {
    const s = line.fromEngine(posM);
    nose = line.at(s);
    const near = Math.abs(s - lastS) < 100;
    world.keep(s, cab ? 1300 : 700, !near);
    // Where the train has not moved the game is paused, and it stays as it leans.
    if (tilt && s !== lastS) for (const { leans, behind } of cars) if (leans) leans.rotation.x = leanOver(leans.rotation.x, leanAt(line, s - behind, velMs, tilt), near && velMs ? Math.abs(s - lastS) / velMs : Infinity);
    lastS = s;
    for (const { object, behind, pivot } of cars) {
      const p = line.at(s - behind, pivot);
      object.position.set(p.x - nose.x, p.z - nose.z, -(p.y - nose.y));
      object.rotation.set(0, p.heading, p.pitch, "YZX");
    }
    world.place(nose, velMs);
    lampsHere.value = world.lampsAt(s);
    saloonNight.value = light.night;
    if (world.shades && !cab) trainInDark.along.value.forEach((_, i, along) => { const at = s - (i / (along.length - 1)) * trainM; along[i] = darkAt(at); trainInDark.lamp.value[i] = world.lampsAt(at); });
    return s;
  }

  const ahead = new THREE.Vector3(), focus = new THREE.Vector3();
  let passedS = 0;
  /** Works out what light falls where for a picture that a camera is about to take, `metres` from what it looks at. */
  function shine(from: THREE.PerspectiveCamera, metres: number, velMs: number, busy = false): void {
    from.updateMatrixWorld();
    from.getWorldDirection(ahead);
    focus.copy(from.position).addScaledVector(ahead.setY(0).normalize(), metres * 0.8);
    focus.y = Math.min(focus.y, 0.5);
    // The world goes by, but what is seen of trains goes with the picture.
    const trains = !cab && velMs ? OFTEN + 1 : living?.seen.some((t) => t.kmh > 0 && t.awayM < 260) ? OFTEN : 0;
    // One kind of map a picture, or some would take longer than the rest; but all of them before the world is looked at first.
    const there = world.readyAt(lastS), first = there && !begun;
    const drawn = shadows.follow(nose, focus, metres, focus.distanceTo(from.position), light.sun, sun.intensity > 0, trains, first, busy);
    begun ||= first;
    skyShade.follow(nose, from.position, ahead, first ? Infinity : !there ? 8 : drawn || busy ? 0 : 1);
    windowLight.show([...litCars.map(({ behind, ...it }) => ({ ...it, eyes: Math.max(light.night, darkAt(lastS - behind)) })), ...(living?.lit ?? [])], from.position, ahead);
    runWater(passedS, nose);
    passedS = 0;
    mirror.take(from, world.waterSeen?.(from) ?? null, nose, busy);
  }

  let trainShown = true;
  function showTrain(on: boolean) {
    if (on === trainShown) return;
    trainShown = on;
    shadows.touch();
    for (const { object } of cars) object.traverse((it) => { if (it instanceof THREE.Mesh || it instanceof THREE.Sprite) it.visible = on; });
  }

  const eyeCamera = new THREE.PerspectiveCamera(58, 16 / 9, world.horizon ? 1 : 0.4, world.horizon ? 16_000 : 9000);
  eyeCamera.rotation.order = "YXZ";
  for (const c of [camera, eyeCamera]) sees(c, true, true, true);
  /** Puts the eye where the Driver's is. */
  function sit(eye: Eye): void {
    const { object: car, leans, behind } = cars[0];
    car.updateMatrixWorld();
    eyeCamera.position.set(behind - eye.seat.behind - eye.position.z, eye.seat.up + eye.position.y - (leans?.position.y ?? 0), eye.seat.right + eye.position.x).applyMatrix4((leans ?? car).matrixWorld);
    eyeCamera.rotation.set(car.rotation.z + eye.pitch, car.rotation.y - Math.PI / 2 + eye.yaw, 0);
    if (leans) eyeCamera.quaternion.premultiply(roll.setFromAxisAngle(arm.set(1, 0, 0).applyQuaternion(car.quaternion), leans.rotation.x));
    eyeCamera.fov = eye.fov;
    eyeCamera.aspect = camera.aspect;
    eyeCamera.updateProjectionMatrix();
  }
  function seated(eye: Eye): Pose {
    const { object: car, leans } = cars[0], { x, y, z } = (sit(eye), eyeCamera.position);
    return { x: x + nose.x, y: nose.y - z, z: y + nose.z, yaw: car.rotation.y + eye.yaw, pitch: car.rotation.z + eye.pitch, roll: leans?.rotation.x, fov: eye.fov, far: 20 };
  }

  function take(posM: number, velMs: number, pose: Pose, busy = false) {
    const { s, off } = line.locate(pose.x, pose.y, line.indexAt(line.fromEngine(posM)), 80), rail = line.at(s).z;
    eyeAt(s, pose.z < rail + 7 ? world.tunnels.dark(s, off, rail) : 0);
    world.stand?.(s, camera.position);
    living?.show(nose, camera, busy);
    shine(camera, pose.far, velMs, busy);
    renderer.render(scene, camera);
  }

  const roll = new THREE.Quaternion(), fromEye = new THREE.Matrix4(), intoCab = new CabLightWatch(renderer, sun, world.root, world.mesher.surfaces.lampglass);
  world.keep(line.fromEngine(o.startM), 1300, true);        // it can be made while the rest is made ready
  // Name boards and plates are put up on the way; the shaders they take are made now.
  const boards = new THREE.Group(), picture = canvasTexture(1, 1, () => {}, true), sheet = new THREE.PlaneGeometry();
  for (const more of [{ map: picture }, {}, { side: THREE.DoubleSide }]) for (const receiveShadow of [true, false])
    boards.add(Object.assign(new THREE.Mesh(sheet, new THREE.MeshStandardMaterial(more)), { receiveShadow }));
  scene.add(boards);
  /** Asked at its first use, a shader makes the frame wait for all that the graphics card still has to do. */
  const ask = () => { for (const program of renderer.info.programs ?? []) program.getUniforms(); };
  await world.prepare?.(scene, async () => {
    const compile = shadersOf(renderer, scene, eyeCamera);
    await living?.build(line.at(line.fromEngine(o.startM)), eyeCamera, compile);
    while (compile());
    await renderer.compileAsync(scene, eyeCamera);
    ask();
    renderer.render(scene, eyeCamera);                       // and their pictures go to the card
  }, renderer);
  scene.remove(boards);
  await living?.prepare();
  ask();
  told("card");
  let sight: TrainSight | null = null;
  /** Lies over all of a picture. */
  const night = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false, uniforms: { dark: { value: 0 } },
    vertexShader: "void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }", fragmentShader: "uniform float dark; void main() { gl_FragColor = vec4(vec3(0.0), dark); }",
  }));
  night.frustumCulled = false;
  const view: OutsideView = {
    trainM, living, onTrouble: null, stands: { camera, cars, world },
    daylightAt: (posM, into) => into.copy(light.daylight).multiplyScalar((1 - 0.95 * darkAt(line.fromEngine(posM))) * (1 - 0.75 * world.roofedAt(line.fromEngine(posM)))),
    readyAt: (posM) => world.readyAt(line.fromEngine(posM)) && begun,
    pass(seconds) {
      passedS += seconds;
      doors.pass(seconds);
      if (calling) mirrors.pass(seconds, calling);
      light.tick();
    },
    calls(at) {
      calling = { ...at, doorsOpen: at.doorsOpen && world.readyAt(lastS) };
      doors.set(calling.doorsOpen);
    },
    at(moment, lat, lon) { light.at(moment, lat, lon); },
    inCab(on) {
      cab = on;
      light.show(on);
      shadows.touch();
      showTrain(!on);
      controls.enabled = !on;
    },
    follow: placeWorld,
    renderFrom(posM, velMs, eye, busy = false) {
      fit();
      const s = placeWorld(posM, velMs), { object: car, leans, behind } = cars[0];
      sit(eye);
      eyeAt(s, darkAt(s));
      world.stand?.(s, eyeCamera.position);
      living?.show(nose, eyeCamera, busy);
      cabMask.mesh.visible = false;
      shine(eyeCamera, 13, velMs, busy);
      cabMask.show(eye);
      renderer.render(scene, eyeCamera);
      cabMask.mesh.visible = false;
      if (eye.openings) {
        // From the Driver's eye to the car: x right, y up and z back are its right, its up and its behind.
        fromEye.set(0, 0, -1, behind - eye.seat.behind, 0, 1, 0, eye.seat.up - (leans?.position.y ?? 0), 1, 0, 0, eye.seat.right, 0, 0, 0, 1).premultiply((leans ?? car).matrixWorld);
        intoCab.follow(fromEye, eye.openings, light, (back) => darkAt(s - eye.seat.behind - back), living?.lit ?? []);
      }
    },
    intoCab: intoCab.light,
    canvas: renderer.domElement,
    setActive(on) {
      renderer.domElement.style.display = on ? "block" : "none";
      controls.enabled = on;
      turning = 0;
    },
    turn(direction) { turning = direction; },
    zoom(factor) { hand.position.multiplyScalar(factor); },
    go(to, posM, velMs, eye, cut) {
      letGo();
      const s = placeWorld(posM, velMs);
      rig.go(to, { s, velMs }, seated(eye), cut);
    },
    works: (which, posM) => rig.works(which, { s: line.fromEngine(posM), velMs: 0 }),
    get shown() { return { view: rig.shown, flying: rig.flying, aboard: rig.aboard, cab: rig.cab }; },
    render(posM, velMs, eye, dt) {
      fit();
      const pose = placeCamera(placeWorld(posM, velMs), velMs, eye, dt);
      showTrain(!rig.aboard);
      take(posM, velMs, pose);
    },
    renderPosed(posM, velMs, pose, busy, dark) {
      fit();
      placeWorld(posM, velMs);
      hold(pose);
      showTrain(true);
      take(posM, velMs, pose, busy);
      if (dark === undefined) return;
      night.material.uniforms.dark.value = dark;
      renderer.autoClear = false;
      renderer.render(night, eyeCamera);
      renderer.autoClear = true;
    },
    sightings(posM, velMs, poses) {
      fit();
      placeWorld(posM, velMs);
      showTrain(true);
      hold(poses[0]);
      living?.show(nose, camera);
      return (sight ??= new TrainSight(renderer, scene, cars)).take(camera, poses.length, (i) => hold(poses[i]));
    },
    dispose() {
      controls.dispose();
      living?.dispose();
      shadows.dispose();
      skyShade.dispose();
      windowLight.dispose();
      mirror.dispose();
      cabMask.dispose();
      intoCab.dispose();
      world.dispose();
      renderer.domElement.remove();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
  world.onTrouble = (message) => view.onTrouble?.(message);
  return view;
}
