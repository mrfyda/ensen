// CAB VIEW — the Recording seen through a modelled windscreen.
//
// The footage hangs far ahead of the Driver's eye, square to where they look by
// default and exactly filling the view, so looking straight ahead shows it at the
// scale and values it was filmed at. The cab is lit by the footage in turn: its
// average colour is the light coming in through the glass.

import * as THREE from "three";

import { CabOutliner } from "./cab-mask.ts";
import { CANVAS } from "./hud-layout.ts";

import type { CabCard, CabModel, CabState, CardForm } from "../content/trains.ts";
import type { CabLight } from "./cab-light.ts";
import type { Rect } from "./hud-layout.ts";
import type { Strip } from "./timetable-card.ts";
import type { Eye, View3D } from "./view-3d.ts";

export interface CabView extends View3D {
  /** `frame` is null while a seek is still decoding; the last one stays up. */
  /** `rests`: it need not be drawn again. Returns whether it was, which takes about as long as the world does. */
  render(frame: VideoFrame | null, state: CabState, dt: number, rests?: boolean): boolean;
  /** Clears the glass, so that whatever is behind this canvas shows through it instead of the Recording. */
  clearGlass(on: boolean): void;
  /** Where the Driver is looking, and from where. */
  eye: Eye;
  /** Turns the Driver's head: radians beside straight ahead, and degrees from the foot of the view to its top. */
  face(yaw: number, pitch: number, fov: number): void;
  /** The card that lies in the cab, if it has a place for one. */
  card: {
    form: CardForm;
    /** Where it is in the picture while it is read, in points of the canvas. */
    place: Rect;
    /** Writes what is new on it. */
    write(strips: Strip[]): void;
    /** Bends the Driver over it, or lets them look up again to where they looked before. */
    read(on: boolean): void;
  } | null;
  /** With the glass clear: the light outside, and what of it gets to the windows. */
  outside: THREE.Color;
  into: CabLight | null;
}

const FOV = 58, PITCH = THREE.MathUtils.degToRad(-13);
/** The most that the card fills of the picture while it is read, in points of the canvas; how little light outside there is when it takes a lamp, and how many strips of it are sent one by one rather than the whole. */
const CARD_FILLS = { w: 1070, h: 930 }, DARK = 0.05, FEW = 4;
/** What light is left in a cab in the dark, which is driven with its lamp out, and how much brighter its dials and labels then look, which have light of their own. By eye. */
const NIGHT_LEFT = 0.1, DIALS = 2.1;
const SCREEN_M = 60;              // far enough that head movement does not shift it
const SPREAD = 5;                 // the backdrop is this many frames across
// Straight ahead, then down at the desk.
const LOOKS = [{ yaw: 0, pitch: 0, fov: FOV }, { yaw: 0.02, pitch: -0.42, fov: 52 }];

const BACKDROP = {
  vertexShader: "varying vec2 vAt; uniform float spread; void main() { vAt = (uv - 0.5) * spread + 0.5; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
  // Past the edge of the frame there is no footage, only a blurred mirror of it
  // for the corner of the eye. Values pass through untouched: no tone mapping.
  fragmentShader: `
    varying vec2 vAt;
    uniform sampler2D map;
    void main() {
      vec2 past = max(-vAt, vAt - 1.0);
      float out_ = max(past.x, past.y);
      if (out_ <= 0.0) { gl_FragColor = vec4(texture2D(map, vAt).rgb, 1.0); return; }
      vec2 at = abs(mod(vAt + 1.0, 2.0) - 1.0);
      float r = min(0.05, out_ * 0.4);
      vec3 sum = vec3(0.0);
      for (int i = -4; i <= 4; i++) for (int j = -1; j <= 1; j++)
        sum += textureLod(map, clamp(at + vec2(float(i) * 0.25, float(j) * 0.4) * r, 0.0, 1.0), r * 100.0).rgb;
      gl_FragColor = vec4(sum / 27.0, 1.0);
    }`,
};

/** How a card is read: where the Driver looks, with their head bent over it, and what it then fills of the picture. */
export function reading({ at, right, up, lean }: Pick<CabCard, "at" | "right" | "up" | "lean">): { yaw: number; pitch: number; fov: number; place: Rect } {
  const middle = new THREE.Vector3(...at).sub(new THREE.Vector3(...lean)), [x, y] = [right, up].map((v) => new THREE.Vector3(...v)), rise = (p: THREE.Vector3) => Math.atan2(p.y, Math.hypot(p.x, p.z));
  const yaw = Math.atan2(-middle.x, -middle.z), pitch = (rise(middle.clone().add(y)) + rise(middle.clone().sub(y))) / 2, turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, 0, "YXZ")).invert();
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => middle.clone().addScaledVector(x, a).addScaledVector(y, b).applyQuaternion(turn));
  const [xs, ys] = [corners.map((p) => -p.x / p.z), corners.map((p) => p.y / p.z)], [left, top] = [Math.min(...xs), Math.min(...ys)], [w, h] = [Math.max(...xs) - left, Math.max(...ys) - top];
  const scale = Math.min(CARD_FILLS.h / h, CARD_FILLS.w / w);
  return { yaw, pitch, fov: THREE.MathUtils.radToDeg(2 * Math.atan(CANVAS.h / 2 / scale)), place: { x: CANVAS.w / 2 + left * scale, y: CANVAS.h / 2 + top * scale, w: w * scale, h: h * scale } };
}

export function createCabView(surface: HTMLCanvasElement, cab: CabModel): CabView {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.25;
  renderer.shadowMap.enabled = !cab.light;     // one that knows how light falls in it needs none
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;     // redrawn when a lever moves
  renderer.shadowMap.needsUpdate = true;

  const scene = new THREE.Scene();
  scene.add(cab.group);
  // All of them, or there would be twice as many shaders to make.
  const dials = { value: 1 }, finishes = new Set<THREE.MeshStandardMaterial>();
  cab.group.traverse((it) => { if (it instanceof THREE.Mesh) for (const m of [it.material].flat()) if (m instanceof THREE.MeshStandardMaterial) finishes.add(m); });
  for (const m of finishes) {
    const before = m.onBeforeCompile, key = m.customProgramCacheKey();
    m.onBeforeCompile = (shader, by) => {
      before.call(m, shader, by);
      shader.uniforms.dials = dials;
      shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nuniform float dials;").replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance *= dials;");
    };
    m.customProgramCacheKey = () => `${key} dials`;
  }

  // What the plastics and dial glasses mirror: bright windows in a dark box.
  const room = new THREE.Scene();
  room.background = new THREE.Color(0x24262a);
  const pane = (w: number, h: number, power: number, at: THREE.Vector3Tuple) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color().setScalar(power), side: THREE.DoubleSide }));
    m.position.set(...at);
    m.lookAt(0, -0.5, -0.6);
    room.add(m);
  };
  pane(1.0, 0.8, 7, [-0.03, -0.05, -1.25]);
  pane(1.0, 0.8, 6, [1.25, -0.05, -1.2]);
  pane(0.9, 0.8, 4, [-1.1, -0.1, 0]);
  pane(2.4, 1.4, 0.7, [0.4, 0.1, 1.2]);     // the pale bulkhead behind the Driver
  if (!cab.light) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(room, 0.015).texture;
    pmrem.dispose();
  }

  // The windows are large soft lights. Several shadowed directions across them
  // stand in for that: what sees less window, under the hood or behind a lever,
  // is darker, with no hard edge to say where it starts.
  const fill = new THREE.HemisphereLight(0xffffff, 0x5a5c5e, 1);
  if (!cab.light) scene.add(fill);
  const windows = cab.light ? [] : ([
    // x, y, z and share of the daylight; the last comes in off the bulkhead behind.
    [-0.5, 0.5, -1, 1.1], [-0.1, 0.9, -1, 1.5], [0.3, 0.45, -1, 1.1], [1.1, 0.6, -0.9, 0.9], [-1, 0.45, -0.15, 0.8], [0.5, 0.25, 1, 0.45],
  ] as const).map(([x, y, z, share]) => {
    const light = new THREE.DirectionalLight(0xffffff, 1);
    light.target.position.set(0, -0.6, -0.62);
    light.position.set(x, y, z).setLength(2.4).add(light.target.position);
    light.castShadow = z < 0.5;
    light.shadow.mapSize.set(1536, 1536);
    light.shadow.radius = 9;
    light.shadow.bias = -0.0006;
    light.shadow.normalBias = 0.014;
    Object.assign(light.shadow.camera, { left: -1.15, right: 1.15, top: 1.05, bottom: -1.05, near: 0.05, far: 4.5 });
    scene.add(light, light.target);
    return { light, share };
  });

  const film = new THREE.VideoFrameTexture();
  film.minFilter = THREE.LinearMipmapLinearFilter;
  film.generateMipmaps = true;               // the edge blur samples them
  const h = 2 * SCREEN_M * Math.tan(THREE.MathUtils.degToRad(FOV / 2));
  const backdrop = new THREE.Mesh(
    new THREE.PlaneGeometry((h * 16) / 9 * SPREAD, h * SPREAD),
    new THREE.ShaderMaterial({ ...BACKDROP, uniforms: { map: { value: film }, spread: { value: SPREAD } } }),
  );
  backdrop.position.set(0, Math.sin(PITCH) * SCREEN_M, -Math.cos(PITCH) * SCREEN_M);
  backdrop.rotation.x = PITCH;
  scene.add(backdrop);

  // ── Light from the footage ─────────────────────────────────────────────
  const swatch = document.createElement("canvas");
  swatch.width = 16; swatch.height = 9;
  const swatchCtx = swatch.getContext("2d", { willReadFrequently: true });
  const daylight = new THREE.Color(0.4, 0.4, 0.4), seen = new THREE.Color(), entering = new THREE.Color(), white = new THREE.Color(1, 1, 1);
  scene.background = daylight;               // past the end of the backdrop
  let sampleDue = 0;
  function readLight(frame: VideoFrame | null, dt: number) {
    sampleDue -= dt;
    if (sampleDue <= 0 && frame && swatchCtx) {
      sampleDue = 0.2;
      swatchCtx.drawImage(frame, 0, 0, 16, 9);
      const { data } = swatchCtx.getImageData(0, 0, 16, 6);
      let r = 0, g = 0, b = 0;
      for (let i = 0; i < data.length; i += 4) { r += data[i]; g += data[i + 1]; b += data[i + 2]; }
      const n = (data.length / 4) * 255;
      seen.setRGB(r / n, g / n, b / n, THREE.SRGBColorSpace);
    }
    daylight.lerp(seen, 1 - Math.exp(-dt * 3));
    const level = Math.max(daylight.r, daylight.g, daylight.b, 0.004);
    // The built world (`open`) is as much brighter than a cab as the real one is, and the film less so.
    // Half-way to white: the footage tints the cab, it does not dye it.
    fill.color.copy(daylight).multiplyScalar(1 / level).lerp(white, 0.5);
    const lit = THREE.MathUtils.smoothstep(level, 0, 0.3);
    dials.value = open ? THREE.MathUtils.lerp(DIALS, 1, lit) : 1;
    fill.intensity = open ? THREE.MathUtils.lerp(NIGHT_LEFT, 0.6, lit) + level * 1.5 : 0.35 + level * 2.6;
    for (const { light, share } of windows) {
      light.color.copy(fill.color);
      light.intensity = level * (open ? 1.9 : 2.3) * share;
    }
    if (lamplit !== (bent && level < DARK)) cab.card?.lamp(lamplit = !lamplit);
    cab.light?.(entering.copy(fill.color).multiplyScalar(level * (open ? 6.6 : 11)), 0.16 + level * 0.12, view.into);
    scene.environmentIntensity = open ? THREE.MathUtils.lerp(0.03, 0.2, lit) + level * 1.3 : 0.12 + level * 1.6;
  }

  // ── The Driver's head ──────────────────────────────────────────────────
  const camera = new THREE.PerspectiveCamera(FOV, 16 / 9, 0.05, 400);
  camera.rotation.order = "YXZ";
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const read = cab.card ? reading(cab.card) : null, over = new THREE.Vector3(...cab.card?.lean ?? [0, 0, 0]);
  let look = 0, yaw = 0, pitch = 0, fov = FOV, turning = 0, active = false, bent = false, lamplit = false, before = LOOKS[0];
  let atYaw = 0, atPitch = 0, atFov = FOV, lean = 0, bend = 0, lastKmh = 0, clock = 0;
  const clampLook = () => {
    yaw = THREE.MathUtils.clamp(yaw, -1.25, 1.25);
    pitch = THREE.MathUtils.clamp(pitch, bent ? -1.2 : -0.75, 0.45);
    fov = THREE.MathUtils.clamp(fov, bent ? 12 : 24, 66);
  };
  surface.addEventListener("pointerdown", (e) => { if (active) surface.setPointerCapture(e.pointerId); });
  surface.addEventListener("pointermove", (e) => {
    if (!active || !surface.hasPointerCapture(e.pointerId)) return;
    const perPixel = THREE.MathUtils.degToRad(fov) / surface.clientHeight;
    yaw += e.movementX * perPixel;
    pitch += e.movementY * perPixel;
    clampLook();
  });
  surface.addEventListener("wheel", (e) => {
    if (!active) return;
    e.preventDefault();
    fov *= Math.exp(e.deltaY * 0.0008);
    clampLook();
  }, { passive: false });

  let written: string[] = [];
  const piece = document.createElement("canvas"), sent = new THREE.CanvasTexture(piece);
  function write(strips: Strip[]) {
    const { sheet } = cab.card!, image = sheet.image as HTMLCanvasElement, c = image.getContext("2d")!, fresh = strips.filter((s, i) => s.key !== written[i]), whole = strips.length !== written.length || fresh.length > FEW;
    if (!fresh.length && !whole) return;
    written = strips.map((s) => s.key);
    for (const { at: { x, y, w, h }, paint } of whole ? strips : fresh) {
      c.save();
      c.beginPath(); c.rect(x, y, w, h); c.clip(); c.translate(x, y);
      paint(c);
      c.restore();
      if (whole) continue;
      piece.width = w; piece.height = h;
      piece.getContext("2d")!.drawImage(image, x, y, w, h, 0, 0, w, h);
      renderer.copyTextureToTexture(sent, sheet, null, new THREE.Vector2(x, image.height - y - h));
    }
    if (whole) { sheet.needsUpdate = true; renderer.initTexture(sheet); }
    stale = true;
  }
  function bow(on: boolean) {
    if (!read || on === bent) return;
    if (on) before = { yaw, pitch, fov };
    bent = on;
    ({ yaw, pitch, fov } = on ? { ...read, pitch: read.pitch - PITCH } : before);
  }

  let width = 0, height = 0, ratio = 0;
  function fit() {
    const w = surface.clientWidth, ht = surface.clientHeight, r = Math.min(2, devicePixelRatio);
    if (w === width && ht === height && r === ratio) return;
    [width, height, ratio] = [w, ht, r];
    renderer.setPixelRatio(r);
    renderer.setSize(w, ht);
    camera.aspect = w / ht;
    stale = true;
  }

  let shown: VideoFrame | null = null, open = false, stale = true, owed = 0;
  const outliner = new CabOutliner();
  const eye: Eye = { position: camera.position, yaw: 0, pitch: 0, fov: FOV, seat: cab.seat, outline: () => outliner.outline, openings: cab.openings };
  const outside = new THREE.Color();
  const view: CabView = {
    eye, outside, into: null,
    card: read && { form: cab.card!.form, place: read.place, write, read: bow },
    clearGlass(on) {
      open = on;
      stale = true;
      backdrop.visible = !on;
      scene.background = on ? null : daylight;
    },
    canvas: renderer.domElement,
    setActive(on) {
      active = on;
      stale = true;
      turning = 0;
      renderer.domElement.style.display = on ? "block" : "none";
    },
    nextShot() {
      look = (look + 1) % LOOKS.length;
      ({ yaw, pitch, fov } = LOOKS[look]);
    },
    turn(direction) { turning = direction; },
    zoom(factor) { fov *= factor; clampLook(); },
    face(...to) { [yaw, pitch, fov] = to; clampLook(); },
    render(frame, state, passed, rests = false) {
      fit();
      owed += passed;
      const looksOneWay = !turning && Math.abs(yaw - atYaw) + Math.abs(pitch - atPitch) + Math.abs(fov - atFov) < 1e-3;
      // With the built world outside nothing in a cab moves so fast that a picture less of it could be told, and the head sways with it.
      if (open && looksOneWay && rests && !stale) return false;
      const dt = owed;
      owed = 0; stale = false;
      if (frame && frame !== shown && !open) {
        shown = frame;
        film.setFrame(frame);
      }
      if (open) seen.copy(outside);
      if (frame || open) readLight(open ? null : frame, dt);
      if (cab.update(state, dt)) renderer.shadowMap.needsUpdate = true;

      yaw -= turning * 1.1 * dt;
      clampLook();
      const k = still ? 1 : 1 - Math.exp(-dt * 14);
      atYaw += (yaw - atYaw) * k;
      atPitch += (pitch - atPitch) * k;
      atFov += (fov - atFov) * k;
      clock += dt;
      if (!still && dt > 0) {
        // Thrown gently forward under braking, back under power, and never quite still.
        const accel = THREE.MathUtils.clamp((state.kmh - lastKmh) / 3.6 / dt, -1.5, 1.5);
        lean += (accel - lean) * (1 - Math.exp(-dt * 2));
        const shake = Math.min(1, state.kmh / 90) * 0.0011;
        camera.position.set(
          (Math.sin(clock * 7.3) + Math.sin(clock * 11.9)) * shake,
          (Math.sin(clock * 15.1) + Math.sin(clock * 9.7)) * shake,
          lean * 0.012,
        );
      } else camera.position.setScalar(0);
      bend += (Number(bent) - bend) * k;
      camera.position.addScaledVector(over, bend);
      lastKmh = state.kmh;
      camera.rotation.set(PITCH + atPitch, atYaw, 0);
      camera.fov = atFov;
      camera.updateProjectionMatrix();
      Object.assign(eye, { yaw: atYaw, pitch: PITCH + atPitch, fov: atFov });
      renderer.render(scene, camera);
      if (open) outliner.look(renderer.domElement, eye);
      return true;
    },
  };
  return view;
}
