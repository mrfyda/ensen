// ─────────────────────────────────────────────────────────────────────────
//  沿線 ENSEN — shell logic. Splash → menu → line selection → service
//  selection → hands off to the route pages. Keyboard-first; esc backs out.
//  IA: a LINE (corridor) groups the recorded SERVICES that run on it — each
//  service is one Route package (Recording + its run). Authentic pairing:
//  the service card carries its real unit (ADR-0008).
// ─────────────────────────────────────────────────────────────────────────

import EnsenMusic from "./shell-music.js";
import { TRAINS } from "./trains/registry.js";
import { loadRouteCard, routeHref } from "./route-package.js";

const LINES = [{
  id: "lisboa-norte",
  name: "Lisboa — Cintura · Norte",
  country: "Portugal",
  region: "Lisbon metropolitan area, Portugal",
  services: ["campolide-alverca", "alcantara-castanheira"],
  mapFrom: "alcantara-castanheira",     // superset service carries the full station set
}, {
  id: "bernina",
  name: "Bernina line — UNESCO Rhaetian Railway",
  country: "Switzerland → Italy",
  region: "Graubünden (CH) → Valtellina (IT); Bernina Pass 2,253 m",
  services: ["st-moritz-tirano"],
  mapFrom: "st-moritz-tirano",          // its station table + STATION_GEO carry the corridor
}, {
  id: "japan-oito",
  name: "Ōito Line (大糸線) — JR West",
  country: "Japan",
  region: "Nagano/Niigata — Himekawa gorge to the Sea of Japan",
  services: ["minami-otari-itoigawa"],
  mapFrom: "minami-otari-itoigawa",     // station table + STATION_GEO carry the corridor
}];

// Unit photos in assets/units/<id>.jpg — from Wikimedia Commons; credited in-UI
// with links to the source file page and the license deed (CC BY-SA attribution).
const UNIT_PHOTO = {
  "cp-uqe-2300": {
    credit: "Joaoalves0217", license: "CC BY-SA 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
    source: "https://commons.wikimedia.org/wiki/File:Automotora_da_S%C3%A9rie_2300,_a_2302_na_esta%C3%A7%C3%A3o_de_Bra%C3%A7o_de_Prata,_em_2021.jpg",
  },
  "cp-uqe-3500": {
    credit: "Mathieu Marquer", license: "CC BY-SA 2.0",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/2.0/",
    source: "https://commons.wikimedia.org/wiki/File:CP_3575_-_Gare_do_Oriente.jpg",
  },
};

const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
const metas = new Map();
const configs = new Map();   // routes/<id>/route.yaml, for the authentic unit

// Which Unit a service is driven as. Read from the Route's own package rather
// than a table here: ADR-0008 makes the Route the single source of that pairing,
// and the duplicate this replaces could disagree with it silently.
const unitIdFor = (id) => configs.get(id)?.unit;

// The globe is loaded lazily — it pulls in three.js, which no other view needs.
// A dynamic import keeps that split (Vite emits it as its own chunk) and replaces
// the old window.EnsenGlobe + "ensen-globe-ready" event handshake, which existed
// only so a classic script could wait for a deferred module.
let globeMounted = false;
let globePromise = null;
let Globe = null;
function whenGlobe(cb) {
  if (Globe) return cb(Globe);
  globePromise ??= import("./globe.js").then((m) => { Globe = m.default; return Globe; });
  globePromise.then(cb);
}
const fmt = (s) => s == null ? "—" :
  `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(Math.round(s % 60)).padStart(2, "0")}`;

// ── View router ────────────────────────────────────────────────────────
const VIEWS = { splash: "#view-splash", menu: "#view-menu", routes: "#view-routes", service: "#view-service" };
let current = null;
let lineSel = 0, menuSel = 0, svcSel = 0;

function parseHash() {
  const h = location.hash || "#splash";
  if (h.startsWith("#service/")) return { view: "service", id: h.slice(9) };
  const name = h.slice(1);
  return { view: VIEWS[name] ? name : "splash", id: null };
}

async function show() {
  const prev = current;
  const { view, id } = parseHash();
  Object.values(VIEWS).forEach((sel) => { $(sel).hidden = true; });
  const el = $(VIEWS[view]);
  el.hidden = false;
  el.classList.remove("fade-in");
  requestAnimationFrame(() => el.classList.add("fade-in"));
  current = view;
  if (prev === "routes" && view !== "routes") whenGlobe((g) => g.setActive(false));
  EnsenMusic.start();   // arm early; ctx stays suspended until the first gesture resumes it
  if (view === "menu") paintMenu();
  if (view === "routes") {
    await loadMetas(); paintLineList(); paintLineDetail();
    whenGlobe((g) => g.setActive(true));   // resume the render loop while visible
  }
  if (view === "service") { await loadMetas(); svcSel = 0; paintService(id); }
  if (view !== "splash") focusFirst(el);   // splash advances on space/enter/click — no focus ring on load
}

function focusFirst(el) {
  const t = $("[data-active='true'], [aria-selected='true'], button, a", el);
  if (t) t.focus({ preventScroll: true });
}

async function loadMetas() {
  const ids = LINES.flatMap((l) => l.services);
  await Promise.all(ids.map(async (id) => {
    if (metas.has(id)) return;
    const card = await loadRouteCard(id);
    metas.set(id, card.meta);
    configs.set(id, card.route);
  }));
}

// ── Splash ─────────────────────────────────────────────────────────────
// Enter is the first user gesture: start the menu music here so it's reliably
// tied to activation (browser autoplay policy blocks it before any interaction).
function enterFromSplash() {
  EnsenMusic.start();
  location.hash = "#menu";
}
$("#view-splash").addEventListener("click", enterFromSplash);

// ── Menu ───────────────────────────────────────────────────────────────
function paintMenu() {
  $$(".menu-item").forEach((b, i) => b.dataset.active = String(i === menuSel));
}
$$(".menu-item").forEach((b, i) => {
  b.addEventListener("mouseenter", () => { menuSel = i; paintMenu(); });
  b.addEventListener("click", () => activateMenu(i));
});
function activateMenu(i) {
  const b = $$(".menu-item")[i];
  if (b.dataset.go) location.hash = b.dataset.go;
  else if (b.dataset.overlay) $("#overlay-" + b.dataset.overlay).showModal();
}

// ── Line selection ─────────────────────────────────────────────────────
function paintLineList() {
  const ul = $("#route-list");
  ul.innerHTML = "";
  LINES.forEach((L, i) => {
    const li = document.createElement("li");
    const btn = document.createElement("button");
    btn.className = "route-option";
    btn.setAttribute("role", "option");
    btn.setAttribute("aria-selected", String(i === lineSel));
    if (L.soon) btn.classList.add("soon");
    const sub = L.soon
      ? `~${L.approxKm} km · not yet ingested`
      : `${Math.max(...L.services.map((id) => metas.get(id).play.distanceKm))} km corridor · ${L.services.length} recorded services`;
    btn.innerHTML = `<span class="r-country">${L.country}${L.soon ? `<span class="r-soon">coming soon</span>` : ""}</span>
      <span class="r-title">${L.name}</span>
      <span class="r-sub">${sub}</span>`;
    btn.addEventListener("click", () => {
      if (lineSel === i) { if (!L.soon) location.hash = "#service/" + L.id; return; }
      lineSel = i; paintLineList(); paintLineDetail();
    });
    li.appendChild(btn);
    ul.appendChild(li);
  });
}

// Approximate station coordinates (lat, lon), hand-placed to ~100 m from the real
// stations. The map is stylized (not survey-grade), but the geographic shape —
// the Cintura arc through north Lisbon, then the Norte line NE up the Tagus — is real.
const STATION_GEO = {
  "Alcântara-Terra":        [38.7065, -9.1775],
  "Campolide":              [38.7285, -9.1665],
  "Sete Rios":              [38.7390, -9.1690],
  "Entrecampos":            [38.7480, -9.1475],
  "Roma-Areeiro":           [38.7530, -9.1345],
  "Marvila":                [38.7475, -9.1035],
  "Braço de Prata":         [38.7530, -9.1015],
  "Oriente":                [38.7680, -9.0990],
  "Moscavide":              [38.7790, -9.0985],
  "Sacavém":                [38.7935, -9.0980],
  "Bobadela":               [38.8140, -9.0865],
  "Santa Iria":             [38.8385, -9.0790],
  "Póvoa":                  [38.8600, -9.0670],
  "Alverca":                [38.8970, -9.0375],
  "Alhandra":               [38.9280, -9.0010],
  "Vila Franca de Xira":    [38.9555, -8.9895],
  "Castanheira do Ribatejo":[38.9930, -8.9730],
  // Bernina line (RhB), St. Moritz → Tirano — from the stations' Wikipedia infoboxes,
  // except the five brief halts recovered from the OCR dwell analysis (Surovas,
  // Morteratsch, Miralago, Brusio, Campocologno), which are OSM railway=station|halt
  // nodes. Listed in route order. Pontresina is not a stop in this run (kept: the
  // corridor is drawn from the Route's own station table, so it simply goes unused).
  "St. Moritz":             [46.49797, 9.84639],
  "Celerina Staz":          [46.50965, 9.86512],
  "Pontresina":             [46.49065, 9.89607],
  "Surovas":                [46.48553, 9.90607],
  "Morteratsch":            [46.45074, 9.94043],
  "Bernina Diavolezza":     [46.44179, 9.98229],
  "Ospizio Bernina":        [46.40876, 10.01970],
  "Alp Grüm":               [46.37475, 10.03114],
  "Cavaglia":               [46.36419, 10.04393],
  "Poschiavo":              [46.32480, 10.05432],
  "Le Prese":               [46.29107, 10.07818],
  "Miralago":               [46.27323, 10.09979],
  "Brusio":                 [46.25917, 10.12506],
  "Campocologno":           [46.23371, 10.14167],
  "Tirano":                 [46.21516, 10.16675],
  // Ōito Line (JR West), Minami-Otari → Itoigawa — from the stations' Wikipedia infoboxes.
  "Minami-Otari":           [36.77463, 137.90834],
  "Nakatsuchi":             [36.80559, 137.90784],
  "Kita-Otari":             [36.84259, 137.90638],
  "Hiraiwa":                [36.88695, 137.86548],
  "Kotaki":                 [36.93811, 137.85959],
  "Nechi":                  [36.96667, 137.86711],
  "Kubiki-Ono":             [37.00607, 137.87247],
  "Himekawa":               [37.02036, 137.86081],
  "Itoigawa":               [37.04361, 137.86134],
};

function geoMapSVG(m) {
  const raw = (m.stations || []).filter((s) => STATION_GEO[s.name]);
  if (raw.length < 2) return "";
  const lat0 = raw.reduce((a, s) => a + STATION_GEO[s.name][0], 0) / raw.length;
  const kx = Math.cos(lat0 * Math.PI / 180);                 // aspect-correct longitude
  const pts = raw.map((s) => ({ name: s.name, rx: STATION_GEO[s.name][1] * kx, ry: STATION_GEO[s.name][0] }));
  const xs = pts.map((p) => p.rx), ys = pts.map((p) => p.ry);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const W = 1040, H = 780, pad = 120;
  const spanX = (maxX - minX) || 1e-6, spanY = (maxY - minY) || 1e-6;
  const scale = Math.min((W - 2 * pad) / spanX, (H - 2 * pad) / spanY);
  const offX = (W - scale * spanX) / 2, offY = (H - scale * spanY) / 2;
  pts.forEach((p) => { p.x = offX + (p.rx - minX) * scale; p.y = H - (offY + (p.ry - minY) * scale); });
  const first = pts[0], last = pts[pts.length - 1];
  const line = pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");

  // Stylized Tagus filling the SE (lower-right) of the corridor the line follows.
  const water = `M ${W},${H} L ${W},${(H * 0.24).toFixed(0)}
    C ${(last.x + 90).toFixed(0)},${(last.y + 20).toFixed(0)} ${(last.x + 46).toFixed(0)},${(last.y + 44).toFixed(0)} ${(last.x + 30).toFixed(0)},${(last.y + 78).toFixed(0)}
    L ${(pts[7].x + 66).toFixed(0)},${(pts[7].y + 90).toFixed(0)}
    C ${(first.x + 150).toFixed(0)},${(H * 0.82).toFixed(0)} ${(first.x + 120).toFixed(0)},${H} ${(W * 0.62).toFixed(0)},${H} Z`;

  const dots = pts.map((p, i) => {
    const end = i === 0 || i === pts.length - 1;
    return `<circle class="stop${end ? " end" : ""}" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${end ? 7 : 4.5}"/>`;
  }).join("");
  // Label placement with simple anti-collision: prefer left, else flip right / nudge.
  const placed = [];
  const approxW = (s) => s.length * 6.7 + 16;
  const labels = pts.map((p, i) => {
    const end = i === 0 || i === pts.length - 1;
    const w = approxW(p.name);
    const cands = [
      { x: p.x - 12, y: p.y + 4,  a: "end",   x0: p.x - 12 - w, x1: p.x - 12 },
      { x: p.x + 12, y: p.y + 4,  a: "start", x0: p.x + 12,     x1: p.x + 12 + w },
      { x: p.x - 12, y: p.y - 13, a: "end",   x0: p.x - 12 - w, x1: p.x - 12 },
      { x: p.x + 12, y: p.y + 20, a: "start", x0: p.x + 12,     x1: p.x + 12 + w },
      { x: p.x - 12, y: p.y + 21, a: "end",   x0: p.x - 12 - w, x1: p.x - 12 },
    ];
    let c = cands.find((cd) => !placed.some((q) => Math.abs(q.y - cd.y) < 15 && cd.x0 < q.x1 && q.x0 < cd.x1)) || cands[0];
    placed.push({ x0: c.x0, x1: c.x1, y: c.y });
    // leader line when the label is nudged off its dot's row
    const leader = Math.abs(c.y - (p.y + 4)) > 8
      ? `<line class="leader" x1="${p.x.toFixed(1)}" y1="${p.y.toFixed(1)}" x2="${(c.a === "end" ? c.x1 : c.x0).toFixed(1)}" y2="${(c.y - 4).toFixed(1)}"/>`
      : "";
    return `${leader}<text class="${end ? "major" : ""}" x="${c.x.toFixed(1)}" y="${c.y.toFixed(1)}" text-anchor="${c.a}">${p.name}</text>`;
  }).join("");

  // Locator inset — simplified Portugal mainland, dot on Lisbon.
  const inset = `<g class="locator" transform="translate(28,28)">
    <rect class="loc-bg" x="0" y="0" width="118" height="170" rx="6"/>
    <path class="loc-land" d="M 34,20 L 70,16 L 74,38 L 62,58 L 72,84 L 62,110 L 52,134 L 24,136 L 28,108 L 20,76 L 26,44 Z"/>
    <circle class="loc-dot" cx="33" cy="102" r="4.5"/>
    <text class="loc-label" x="43" y="106">Lisboa</text>
    <text class="loc-country" x="59" y="160" text-anchor="middle">PORTUGAL</text>
  </g>`;

  return `<svg class="geo-map" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet"
      role="img" aria-label="Route map: ${raw.length} stations from ${first.name} to ${last.name}, tracing the Tagus valley">
    <path class="water" d="${water}"/>
    <text class="water-label" x="${W - 34}" y="${(H * 0.62).toFixed(0)}" text-anchor="end">Rio Tejo</text>
    <polyline class="line-path" points="${line}"/>
    ${dots}${labels}${inset}
  </svg>`;
}

// One globe entry per configured LINE: its traced corridor + label. Coords come
// from inline `geo` (coming-soon lines) or the superset service's station table
// via STATION_GEO. Scales to N lines — the fly-between lights up as routes land.
function globeLineData() {
  return LINES.map((L) => {
    const coords = L.geo
      || (metas.get(L.mapFrom)?.stations || []).filter((s) => STATION_GEO[s.name]).map((s) => STATION_GEO[s.name]);
    return { id: L.id, label: L.name, country: L.country, coords };
  }).filter((l) => l.coords && l.coords.length >= 2);
}

// Subtitle + heading for the detail pane. Ingested lines read their railway data
// from the superset meta; coming-soon lines use inline fields (no meta yet).
function lineTitles(L) {
  if (L.soon) {
    return `<h3>${L.name} <span class="soon-tag">coming soon</span></h3>
      <p>${(L.lineNames || []).join(" · ")} — ${L.region} · ${L.from} → ${L.to}</p>`;
  }
  const m = metas.get(L.mapFrom);
  return `<h3>${L.name}</h3><p>${m.railway.lines.join(" · ")} — ${L.region}</p>`;
}

function paintLineDetail() {
  const L = LINES[lineSel];
  const mMap = L.soon ? null : metas.get(L.mapFrom);
  const host = $("#route-detail");
  const titles = lineTitles(L);
  const G = Globe;

  if (!G) {
    // Deferred module not attached yet — show the SVG map now, upgrade to the
    // globe as soon as it's ready (only matters for a direct #routes deep-load).
    renderSvgDetail(host, titles, mMap);
    whenGlobe(() => { if (current === "routes") paintLineDetail(); });
    return;
  }
  if (!G.supported) { renderSvgDetail(host, titles, mMap); return; }

  if (host.dataset.mode !== "globe") {
    host.dataset.mode = "globe";
    // Globe is decorative wayfinding; the route-list buttons carry the a11y info.
    host.innerHTML = `<div class="detail-titles">${titles}</div><div class="globe-holder" aria-hidden="true"></div>`;
    if (!globeMounted) {
      globeMounted = true;
      // mount() is async (fetches coastlines, builds the scene); place the
      // camera only once it resolves, else flyTo runs before the traces exist.
      G.mount($(".globe-holder", host), globeLineData())
        .then(() => { G.setActive(true); G.flyTo(LINES[lineSel].id, true); });
    } else {
      G.setActive(true);
      G.flyTo(L.id, true);   // instant on first entry — no fly-in from the default pose
    }
  } else {
    $(".detail-titles", host).innerHTML = titles;
    G.flyTo(L.id);         // cinematic tween on selection change
  }
}

function renderSvgDetail(host, titles, mMap) {
  host.dataset.mode = "svg";   // no WebGL (or globe not yet loaded) → interim 2D geo-map
  const map = mMap ? geoMapSVG(mMap) : `<p class="tt-cap">Route map available once this line is ingested.</p>`;
  host.innerHTML = `<div class="detail-titles">${titles}</div>${map}`;
}

// ── Service selection ──────────────────────────────────────────────────
function lineById(id) { return LINES.find((l) => l.id === id); }

function paintService(lineId) {
  const L = lineById(lineId);
  if (!L || L.soon || !L.services.length) { location.hash = "#routes"; return; }
  const cards = L.services.map((id, i) => {
    const m = metas.get(id);
    const train = TRAINS[unitIdFor(id)];
    return `<button class="svc-card" role="option" aria-selected="${i === svcSel}" data-id="${id}">
      <span class="svc-name">${m.service.name}</span>
      <span class="svc-route">${m.service.from} → ${m.service.to}</span>
      <span class="svc-unit">${train?.name ?? m.railway.unit}</span>
      <span class="svc-meta">
        <span>${m.play.distanceKm} km</span><span>${Math.round(m.play.durationS / 60)} min</span>
        <span>${m.play.stops ? m.play.stops + " stops" : "non-stop"}</span>
      </span>
    </button>`;
  }).join("");
  $("#service-body").innerHTML = `
    <div class="svc-pane">
      <p class="svc-line">${L.name}</p>
      <div class="svc-list" role="listbox" aria-label="Services">${cards}</div>
    </div>
    <div id="svc-detail" class="svc-detail"></div>`;
  $$(".svc-card").forEach((b, i) => {
    b.addEventListener("click", () => { svcSel = i; paintSvcCards(); paintSvcDetail(lineId); });
  });
  paintSvcDetail(lineId);
}

function paintSvcCards() {
  $$(".svc-card").forEach((b, i) => b.setAttribute("aria-selected", String(i === svcSel)));
}

function paintSvcDetail(lineId) {
  const L = lineById(lineId);
  const id = L.services[svcSel];
  const m = metas.get(id);
  const uid = unitIdFor(id);
  const train = TRAINS[uid];
  const spec = train?.spec || {};
  const photo = UNIT_PHOTO[uid];
  const st = m.stations || [];
  const isStopSvc = st.some((s) => s.stop);
  const cond = m.conditions || {};
  // One timetable layout for every service: Station · km · elapsed time.
  // Stops read in ink, passed stations muted, termini bold.
  const rows = st.map((s, i) => {
    const first = i === 0, last = i === st.length - 1;
    const t = isStopSvc ? (s.arr ?? s.dep) : s.t;
    const kind = first || last ? "terminus" : (isStopSvc ? "stop" : "pass");
    return `<tr class="${kind}"><td>${s.name}</td><td class="num">${s.km.toFixed(1)}</td><td class="t">${fmt(t)}</td></tr>`;
  }).join("");
  $("#svc-detail").innerHTML = `
    <div class="svc-main">
    <header class="svc-head">
      <h2>${m.service.name}</h2>
      <p class="svc-route-lg">${m.service.from} → ${m.service.to}</p>
      <div class="svc-stats">
        <span><b>${m.play.distanceKm}</b> km</span>
        <span><b>${Math.round(m.play.durationS / 60)}</b> min</span>
        <span>${m.play.stops ? "<b>" + m.play.stops + "</b> stops" : "non-stop"}</span>
        ${cond.timeOfDay ? `<span class="chip">${cond.timeOfDay}</span>` : ""}
        ${cond.weather ? `<span class="chip">${cond.weather}</span>` : ""}
      </div>
    </header>
      <section class="tt-pane">
        <div class="tt-scroll"><table class="timetable">
          <thead><tr><th>Station</th><th class="num">km</th><th class="t">time</th></tr></thead>
          <tbody>${rows}</tbody>
        </table></div>
        <p class="tt-cap">Elapsed from departure, as recorded${isStopSvc ? " · arrival times" : " · passing times"}</p>
      </section>
    </div>
    <aside class="unit-aside">
        <div class="unit-block">
          ${photo ? `<img class="u-photo" src="assets/units/${uid}.jpg" alt="${train?.name ?? m.railway.unit}">` : ""}
          <div class="unit-info">
            <div class="u-name">${train?.name ?? m.railway.unit}</div>
            <div class="u-class">${train?.unitClass ?? ""}${train ? " · authentic pairing" : ""}</div>
            <dl class="u-specs">
              <dt>Builder</dt><dd>${spec.builder ?? "—"}</dd>
              <dt>In service</dt><dd>${spec.introduced ?? "—"}</dd>
              <dt>Power</dt><dd>${spec.powerKW ? spec.powerKW + " kW" : "—"}</dd>
              <dt>Max speed</dt><dd>${spec.maxSpeedKmh ? spec.maxSpeedKmh + " km/h" : "—"}</dd>
            </dl>
          </div>
        </div>
        <button class="start-btn">Start driving</button>
        <p class="svc-credit">Cab-ride footage — <a href="${m.source.url}" rel="external noopener" target="_blank">${m.source.channel}</a> · ${m.source.platform}.${photo ? ` Unit photo — ${photo.credit}, <a href="${photo.licenseUrl}" rel="external noopener" target="_blank">${photo.license}</a>, via <a href="${photo.source}" rel="external noopener" target="_blank">Wikimedia Commons</a>.` : ""} Unit data compiled from public technical sources.</p>
      </aside>`;
  $(".start-btn").addEventListener("click", () => { location.href = routeHref(id); });
}

// ── Keyboard ───────────────────────────────────────────────────────────
addEventListener("keydown", (e) => {
  if ($$("dialog[open]").length > 0) return;
  if (e.key.toLowerCase() === "m" && current !== "splash") { EnsenMusic.toggle(); paintMusicHint(); return; }
  if (current === "splash") {
    if (e.key === "Enter" || e.key === " " || e.key === "Spacebar") {
      e.preventDefault(); enterFromSplash();
    }
    return;
  }
  const nav = { ArrowUp: -1, ArrowDown: 1 };
  if (current === "menu") {
    if (e.key in nav) {
      menuSel = (menuSel + nav[e.key] + 3) % 3; paintMenu();
      $$(".menu-item")[menuSel].focus({ preventScroll: true }); e.preventDefault();
    }
    if (e.key === "Enter") {
      // Prevent the native button-activation click: it would fire after the
      // overlay opens, land on the dialog's auto-focused Close button, and
      // immediately close it again.
      e.preventDefault(); activateMenu(menuSel);
    }
    if (e.key === "Escape") location.hash = "#splash";
  } else if (current === "routes") {
    if (e.key in nav) {
      lineSel = (lineSel + nav[e.key] + LINES.length) % LINES.length;
      paintLineList(); paintLineDetail(); e.preventDefault();
    }
    if (e.key === "Enter" && !LINES[lineSel].soon) location.hash = "#service/" + LINES[lineSel].id;
    if (e.key === "Escape") location.hash = "#menu";
  } else if (current === "service") {
    const { id } = parseHash();
    const L = lineById(id);
    if (e.key in nav && L) {
      svcSel = (svcSel + nav[e.key] + L.services.length) % L.services.length;
      paintSvcCards(); paintSvcDetail(id); e.preventDefault();
    }
    if (e.key === "Enter" && L) { e.preventDefault(); location.href = routeHref(L.services[svcSel]); }
    if (e.key === "Escape") location.hash = "#routes";
  }
});

function paintMusicHint() {
  const el = $("#music-hint");
  if (el) el.textContent = EnsenMusic.muted ? "M music off" : "M music on";
}

$$("[data-close]").forEach((b) => b.addEventListener("click", () => b.closest("dialog").close()));

addEventListener("hashchange", show);
show();
paintMusicHint();

// First interaction anywhere resumes audio (autoplay policy). On the splash this
// means any key starts the music even though only space/enter advance.
["pointerdown", "keydown"].forEach((ev) =>
  addEventListener(ev, () => EnsenMusic.start(), { once: true }));
