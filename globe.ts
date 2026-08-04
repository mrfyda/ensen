// ─────────────────────────────────────────────────────────────────────────
//  沿線 ENSEN — line-selection GLOBE (DESIGN.md → Built state → Shell).
//  A stylized DARK globe (not photoreal earth — keeps the
//  nationality-neutral, near-black, signal-green palette while staying lush
//  3D: atmospheric rim, faint coastlines + graticule). Each configured LINE is
//  traced on the surface with a glowing accent tube; scrolling the line list
//  flies the camera to the selected line and lights its trace.
//
//  Loaded by a dynamic import from shell.ts, which keeps three.js out of the
//  initial load (Vite emits it as its own chunk). Graceful: `supported` is false
//  when WebGL is unavailable, so the shell falls back to the 2D SVG map.
// ─────────────────────────────────────────────────────────────────────────
import * as THREE from "three";

/** One traced corridor, as the shell hands it over (lines-catalogue + meta). */
export interface GlobeLine {
  id: string;
  label: string;
  country: string;
  /** [lat, lon] per station, in route order. */
  coords: [number, number][];
}

// The same line once built into the scene. Filled by buildLines /
// addCountryHighlights, which is why everything past `coords` is optional.
interface BuiltLine extends GlobeLine {
  centroid?: { lat: number; lon: number };
  group?: THREE.Group;
  tube?: THREE.Mesh;
  mat?: THREE.MeshBasicMaterial;
  glow?: THREE.Sprite;
  highlight?: THREE.Group;
}

interface CamTween {
  fromDir: THREE.Vector3;
  toDir: THREE.Vector3;
  fromDist: number;
  toDist: number;
  /** Set on the first frame that sees it — rAF owns the clock. */
  t0: number | null;
  dur: number;
}

/** Minimal GeoJSON, as the two committed files carry it. */
interface GeoGeometry {
  type: string;
  coordinates: number[][][] | number[][][][];
}
interface GeoFeature {
  geometry: GeoGeometry;
  properties: { ADMIN?: string };
}
interface GeoCollection {
  features: GeoFeature[];
}

/** Every polygon ring of a Polygon or MultiPolygon, as [lon, lat] pairs. */
function rings(g: GeoGeometry): number[][][] {
  const polys = (g.type === "MultiPolygon" ? g.coordinates : [g.coordinates]) as number[][][][];
  return polys.flat();
}

const R = 1;                              // globe radius (scene units)
const COASTLINE = "assets/geo/ne_110m_land.geojson";
// Per-country polygons for the SELECTED line's country highlight (subset —
// Portugal + Japan today; regenerate from Natural Earth 110m when a line adds a
// new country). Base coastlines stay on the merged land file above.
const COUNTRIES = "assets/geo/highlight-countries.geojson";
// Matched to the shell tokens: neutral charcoal surfaces (--bg/--surface/--line
// are near-zero-chroma, NOT blue) + the muted Tokiwa green --accent, which the
// design system reserves for selection/action — so green lives on the rail only,
// and the sphere/coasts/atmosphere stay neutral.
const COL = {
  ocean:      0x14171a,                   // neutral charcoal sphere (~--surface family)
  coast:      0x3a3f45,                   // dim neutral-gray coastlines (~--line, lifted)
  graticule:  0x24282c,                   // fainter neutral grid
  atmosphere: 0x7f8890,                   // soft neutral haze rim — no colour cast
  rail:       0x24ac6a,                   // Tokiwa green — exact UI --accent
  railDim:    0x1c7a4d,                   // dimmer accent for unselected lines
};

// lat/lon (degrees) → point on a sphere of radius r. +Y is the north pole;
// convention chosen so the whole trace stays internally consistent (flyTo
// aims the camera down the point's own outward normal, so absolute handedness
// doesn't matter — only that coastlines and traces share this mapping).
function llToVec3(lat: number, lon: number, r = R, out = new THREE.Vector3()): THREE.Vector3 {
  const phi = (90 - lat) * Math.PI / 180;
  const theta = (lon + 180) * Math.PI / 180;
  return out.set(
    -r * Math.sin(phi) * Math.cos(theta),
     r * Math.cos(phi),
     r * Math.sin(phi) * Math.sin(theta),
  );
}

// The scene is built once, by mount(), and every function below is reachable
// only after it (setActive/flyTo both check `ready`). Same convention as the
// audio engines: definite assignment says "not yet", not "optional".
let renderer!: THREE.WebGLRenderer;
let scene!: THREE.Scene;
let camera!: THREE.PerspectiveCamera;
let globeGroup!: THREE.Group;
let atmosphere!: THREE.Mesh;
let labelEl!: HTMLDivElement;
let container!: HTMLElement;
let lines: BuiltLine[] = [];
let raf = 0, active = false, ready = false;
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
let selectedId: string | null = null;
let autoSpin = true;            // gentle idle spin until the first flyTo

// Camera state: the camera always looks at the origin; we store its position as
// a direction (unit vec3) + distance, and tween those.
const camDir = new THREE.Vector3(0, 0, 1);
let camDist = 3.2;
let tween: CamTween | null = null;

// ── WebGL support probe ──────────────────────────────────────────────────
function webglOK() {
  try {
    const c = document.createElement("canvas");
    return !!(window.WebGLRenderingContext &&
      (c.getContext("webgl2") || c.getContext("webgl")));
  } catch { return false; }
}

// ── Build ──────────────────────────────────────────────────────────────
async function build() {
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(38, 1, 0.01, 100);

  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setClearColor(0x000000, 0);       // transparent → the hero shows through
  container.appendChild(renderer.domElement);
  renderer.domElement.className = "globe-canvas";

  globeGroup = new THREE.Group();
  scene.add(globeGroup);

  // Ocean sphere — soft terminator from one key light + ambient fill.
  const ocean = new THREE.Mesh(
    new THREE.SphereGeometry(R * 0.999, 96, 96),
    new THREE.MeshPhongMaterial({ color: COL.ocean, shininess: 10, specular: 0x1a1d20 }),
  );
  globeGroup.add(ocean);

  const key = new THREE.DirectionalLight(0xd2d6da, 1.15);   // neutral, no blue cast
  key.position.set(-1.2, 0.8, 1.4);
  scene.add(key, new THREE.AmbientLight(0x2c2f33, 0.9));

  addGraticule();
  atmosphere = addAtmosphere();
  scene.add(atmosphere);

  await addCoastlines();
  buildLines();
  await addCountryHighlights();

  // Label overlay (HTML, positioned each frame by projecting the centroid).
  labelEl = document.createElement("div");
  labelEl.className = "globe-label";
  labelEl.hidden = true;
  container.appendChild(labelEl);

  resize();
  ro.observe(container);
}

function addGraticule() {
  const g = new THREE.Group();
  const mat = new THREE.LineBasicMaterial({ color: COL.graticule, transparent: true, opacity: 0.5 });
  for (let lat = -60; lat <= 60; lat += 30) {          // parallels
    const pts = [];
    for (let lon = -180; lon <= 180; lon += 4) pts.push(llToVec3(lat, lon, R * 1.001));
    g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat));
  }
  for (let lon = -180; lon < 180; lon += 30) {          // meridians
    const pts = [];
    for (let lat = -80; lat <= 80; lat += 4) pts.push(llToVec3(lat, lon, R * 1.001));
    g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat));
  }
  globeGroup.add(g);
}

function addAtmosphere() {
  const mat = new THREE.ShaderMaterial({
    uniforms: { glowColor: { value: new THREE.Color(COL.atmosphere) } },
    vertexShader: `varying vec3 vN;
      void main(){ vN = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `varying vec3 vN; uniform vec3 glowColor;
      void main(){ float i = pow(0.62 - dot(vN, vec3(0.0,0.0,1.0)), 3.8);
        gl_FragColor = vec4(glowColor, 1.0) * clamp(i, 0.0, 1.0) * 0.75; }`,
    side: THREE.BackSide, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
  });
  return new THREE.Mesh(new THREE.SphereGeometry(R * 1.18, 64, 64), mat);
}

async function addCoastlines() {
  let gj: GeoCollection;
  try { gj = await (await fetch(COASTLINE)).json(); }
  catch { return; }                                    // globe still works without land
  const mat = new THREE.LineBasicMaterial({ color: COL.coast, transparent: true, opacity: 0.85 });
  const grp = new THREE.Group();
  for (const f of gj.features) {
    for (const ring of rings(f.geometry)) {
      const pts = ring.map(([lon, lat]) => llToVec3(lat, lon, R * 1.0015));
      grp.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), mat));
    }
  }
  globeGroup.add(grp);
}

// The SELECTED line's country, highlighted: a subtle accent fill + a crisp accent
// outline. One group per configured line's country, hidden until flyTo shows it.
async function addCountryHighlights() {
  let gj: GeoCollection;
  try { gj = await (await fetch(COUNTRIES)).json(); }
  catch { return; }                                    // highlight is optional
  const byName = new Map(gj.features.map((f) => [f.properties.ADMIN, f]));
  for (const L of lines) {
    const f = byName.get(L.country);
    if (!f) continue;
    const grp = new THREE.Group();
    grp.visible = false;
    const fill = countryFill(f.geometry);
    if (fill) grp.add(new THREE.Mesh(fill, new THREE.MeshBasicMaterial({
      color: COL.rail, transparent: true, opacity: 0.11, side: THREE.DoubleSide, depthWrite: false })));
    const omat = new THREE.LineBasicMaterial({ color: COL.rail, transparent: true, opacity: 0.8 });
    for (const ring of rings(f.geometry)) {
      const pts = ring.map(([lon, lat]) => llToVec3(lat, lon, R * 1.0035));
      grp.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), omat));
    }
    globeGroup.add(grp);
    L.highlight = grp;
  }
}

// Triangulate a country polygon (lat/lon) and project onto the sphere. Flat
// triangles, lifted just above the surface — fine at country scale.
function countryFill(g: GeoGeometry): THREE.BufferGeometry | null {
  const polys = (g.type === "MultiPolygon" ? g.coordinates : [g.coordinates]) as number[][][][];
  const pos: number[] = [];
  for (const poly of polys) {
    const contour = poly[0].map(([lon, lat]: number[]) => new THREE.Vector2(lon, lat));
    const holes = poly.slice(1).map((r) => r.map(([lon, lat]: number[]) => new THREE.Vector2(lon, lat)));
    const verts = holes.reduce((a, h) => a.concat(h), contour.slice());
    for (const face of THREE.ShapeUtils.triangulateShape(contour, holes)) {
      for (const idx of face) {
        const v = verts[idx];
        const p = llToVec3(v.y, v.x, R * 1.0016);
        pos.push(p.x, p.y, p.z);
      }
    }
  }
  if (!pos.length) return null;
  const geom = new THREE.BufferGeometry();
  geom.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  return geom;
}

// A configured LINE is tiny at globe scale (a ~38 km corridor spans ~0.3°). To
// make it legible wayfinding we upscale the trace about its own centroid to a
// modest minimum angular span — shape/position preserved, just enlarged enough
// to read as a small line (not a blob). Stylization, logged. Sizes are in globe
// radii (R = Earth radius): TUBE_R ≈ 14 km, DOT_R ≈ 25 km.
const MIN_SPAN_DEG = 3.2, MAX_FACTOR = 60;
const TUBE_R = 0.003, DOT_R = 0.005, LIFT = R * 1.003;

// Soft radial-gradient sprite (built once, no asset) — a glow that marks each
// line's location so it still reads at whole-globe zoom.
let glowTex: THREE.CanvasTexture | null = null;
function glowTexture() {
  if (glowTex) return glowTex;
  const c = document.createElement("canvas"); c.width = c.height = 64;
  const g = c.getContext("2d");
  if (!g) throw new Error("globe: no 2D context for the glow sprite");
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, "rgba(255,255,255,1)");
  grd.addColorStop(0.35, "rgba(255,255,255,0.45)");
  grd.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
  return (glowTex = new THREE.CanvasTexture(c));
}

function buildLines() {
  for (const L of lines) {
    const lat = L.coords.reduce((a, c) => a + c[0], 0) / L.coords.length;
    const lon = L.coords.reduce((a, c) => a + c[1], 0) / L.coords.length;
    L.centroid = { lat, lon };
    const latSpan = Math.max(...L.coords.map((c) => Math.abs(c[0] - lat))) * 2 || 1e-4;
    const lonSpan = Math.max(...L.coords.map((c) => Math.abs(c[1] - lon))) * 2 * Math.cos(lat * Math.PI / 180) || 1e-4;
    const factor = Math.min(MAX_FACTOR, Math.max(1, MIN_SPAN_DEG / Math.max(latSpan, lonSpan)));

    const pts = L.coords.map(([la, lo]) =>
      llToVec3(lat + (la - lat) * factor, lon + (lo - lon) * factor, LIFT));
    const curve = new THREE.CatmullRomCurve3(pts);
    const mat = new THREE.MeshBasicMaterial({ color: COL.railDim, transparent: true, opacity: 0.95 });
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 140, TUBE_R, 8, false), mat);

    const grp = new THREE.Group();

    // Soft glow marker at the corridor centroid — camera-facing sprite.
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTexture(), color: COL.rail, transparent: true, opacity: 0.55,
      blending: THREE.AdditiveBlending, depthWrite: false }));
    glow.scale.setScalar(0.13);
    glow.position.copy(llToVec3(lat, lon, LIFT));
    grp.add(glow);

    grp.add(tube);
    for (const p of [pts[0], pts[pts.length - 1]]) {   // termini beacons
      const dot = new THREE.Mesh(
        new THREE.SphereGeometry(DOT_R, 16, 16),
        new THREE.MeshBasicMaterial({ color: COL.rail }));
      dot.position.copy(p);
      grp.add(dot);
    }
    globeGroup.add(grp);
    L.group = grp; L.tube = tube; L.mat = mat; L.glow = glow;
  }
}

// ── Camera tween ─────────────────────────────────────────────────────────
function easeInOut(t: number) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }

// Camera distance that frames the whole globe with margin. Wide panes are
// height-limited, tall panes width-limited; fill = fraction of the limiting
// half-FOV the globe silhouette occupies (so it always reads clearly as a ball).
function fitDistance(fill = 0.78) {
  const halfY = (camera.fov * Math.PI / 180) / 2;
  const halfX = Math.atan(Math.tan(halfY) * (camera.aspect || 1.6));
  return 1 / Math.sin(fill * Math.min(halfX, halfY));
}

function flyTo(id: string, instant = false) {
  const L = lines.find((l) => l.id === id);
  if (!L || !L.centroid) return;   // not built yet — mount() resolves before any flyTo
  selectedId = id;
  autoSpin = false;
  // highlight selected, dim the rest
  for (const other of lines) {
    if (!other.mat) continue;
    const on = other.id === id;
    other.mat.color.set(on ? COL.rail : COL.railDim);
    other.mat.opacity = on ? 1 : 0.5;
    if (other.glow) other.glow.material.opacity = on ? 0.75 : 0.3;
    if (other.highlight) other.highlight.visible = on;   // country fill+outline
  }
  const toDir = llToVec3(L.centroid.lat, L.centroid.lon, 1).normalize();
  const toDist = fitDistance();                         // frame the whole globe
  if (labelEl) { labelEl.textContent = L.label || ""; labelEl.hidden = !L.label; }
  if (instant || reduceMotion) { camDir.copy(toDir); camDist = toDist; tween = null; return; }
  tween = { fromDir: camDir.clone(), toDir, fromDist: camDist, toDist, t0: null, dur: 1500 };
}

// ── Render loop ────────────────────────────────────────────────────────
const _c = new THREE.Vector3(), _p = new THREE.Vector3();
function frame(ts: number) {
  if (!active) return;
  raf = requestAnimationFrame(frame);

  if (tween) {
    const tw = tween;
    if (tw.t0 == null) tw.t0 = ts;
    const k = easeInOut(Math.min(1, (ts - tw.t0) / tw.dur));
    camDir.copy(tw.fromDir).lerp(tw.toDir, k).normalize();
    camDist = tw.fromDist + (tw.toDist - tw.fromDist) * k;
    if (k >= 1) tween = null;
  } else if (autoSpin && !reduceMotion) {
    globeGroup.rotation.y += 0.0009;                    // gentle idle
  }

  camera.position.copy(camDir).multiplyScalar(camDist);
  camera.lookAt(0, 0, 0);
  atmosphere.position.set(0, 0, 0);
  renderer.render(scene, camera);
  positionLabel();
}

function positionLabel() {
  if (!labelEl || labelEl.hidden || !selectedId) return;
  const L = lines.find((l) => l.id === selectedId);
  if (!L || !L.centroid) return;
  llToVec3(L.centroid.lat, L.centroid.lon, R * 1.05, _c);
  _p.copy(_c).applyMatrix4(globeGroup.matrixWorld).project(camera);
  const behind = _p.z > 1;
  labelEl.style.opacity = behind ? "0" : "1";
  const w = container.clientWidth, h = container.clientHeight;
  labelEl.style.transform =
    `translate(-50%,-140%) translate(${(_p.x * 0.5 + 0.5) * w}px, ${(-_p.y * 0.5 + 0.5) * h}px)`;
}

// ── Resize ───────────────────────────────────────────────────────────────
function resize() {
  if (!renderer || !container.clientWidth) return;
  const w = container.clientWidth, h = container.clientHeight;
  renderer.setSize(w, h);                 // three manages the canvas style box
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  if (!tween) camDist = fitDistance();    // keep the globe framed as the pane resizes
}
const ro = new ResizeObserver(resize);

// ── Public API ───────────────────────────────────────────────────────────
const EnsenGlobe = {
  supported: webglOK(),
  async mount(el: HTMLElement, lineData: GlobeLine[]) {
    if (!this.supported || ready) return;
    container = el; lines = lineData.map((l) => ({ ...l }));
    await build();
    ready = true;
  },
  flyTo,
  setActive(on: boolean) {
    active = on && ready;
    if (active && !raf) raf = requestAnimationFrame(frame);
    if (!active && raf) { cancelAnimationFrame(raf); raf = 0; }
    if (active) resize();
  },
};

export default EnsenGlobe;
