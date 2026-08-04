// ─────────────────────────────────────────────────────────────────────────
//  沿線 ENSEN — shell logic. Splash → menu → line selection → service
//  selection → hands off to the route pages. Keyboard-first; esc backs out.
//  IA: a LINE (corridor) groups the recorded SERVICES that run on it — each
//  service is one Route package (Recording + its run). Authentic pairing:
//  the service card carries its real unit (ADR-0008).
// ─────────────────────────────────────────────────────────────────────────

import EnsenMusic from "./shell-music.ts";
import { loadTrains } from "../content/trains.ts";
import { loadRouteCard, routeHref } from "../content/route-package.ts";
import { loadLines, lineFacets, lineCoords } from "../content/lines-catalogue.ts";

import type { Line } from "../content/lines-catalogue.ts";
import type { RouteConfig, RouteMeta } from "../../schemas/types.js";
import type { Train } from "../content/trains.ts";
import type GlobeModule from "./globe.ts";

const $ = <T extends HTMLElement = HTMLElement>(sel: string, el: ParentNode = document) =>
  el.querySelector<T>(sel);
// index.html is first-party markup shipped with this file, so a mount point that
// is not there is a broken build. Failing loudly beats painting into nothing.
const need = <T extends HTMLElement = HTMLElement>(sel: string, el: ParentNode = document): T => {
  const found = el.querySelector<T>(sel);
  if (!found) throw new Error(`shell: index.html has no ${sel}`);
  return found;
};
const $$ = <T extends HTMLElement = HTMLElement>(sel: string, el: ParentNode = document) =>
  [...el.querySelectorAll<T>(sel)];

// Everything the shell paints is CONTENT, fetched at run time (ensen#9 D8):
// lines.yaml, then each line's Route packages, then each Route's Unit profile.
// The three tables that used to sit here — the LINES catalogue, STATION_GEO and
// UNIT_PHOTO — are gone; a line's country/region and a station's coordinates now
// come from the Route's own meta.json, and a unit's photo credit from its
// profile. None of them can drift from the Route any more, because none of them
// is written down twice.
let LINES: Line[] = [];
const metas = new Map<string, RouteMeta>();
const configs = new Map<string, RouteConfig>();   // for the authentic unit
let trains = new Map<string, Train>();            // unit id → profile + its HUD skin

// Content is first-party and the shell interpolates it as text throughout — but
// a station NAME is the one piece that lands inside a quoted attribute (the
// book-on select's option values), where a stray quote would end the attribute
// rather than merely look wrong.
const attr = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

// Which Unit a service is driven as. Read from the Route's own package rather
// than a table here: ADR-0008 makes the Route the single source of that pairing,
// and the duplicate this replaces could disagree with it silently.
const unitIdFor = (id: string) => configs.get(id)?.unit ?? "";
const trainFor = (id: string) => trains.get(unitIdFor(id));
// Every line's mapFrom Route is loaded before anything paints (fetchCatalogue),
// and the schema requires mapFrom to be one of the line's own services.
const metaOf = (id: string): RouteMeta => {
  const m = metas.get(id);
  if (!m) throw new Error(`shell: no meta loaded for "${id}"`);
  return m;
};
const facetsOf = (L: Line) => lineFacets(metaOf(L.mapFrom));

// The globe is loaded lazily — it pulls in three.js, which no other view needs.
// A dynamic import keeps that split (Vite emits it as its own chunk) and replaces
// the old window.EnsenGlobe + "ensen-globe-ready" event handshake, which existed
// only so a classic script could wait for a deferred module.
type Globe = typeof GlobeModule;
let globeMounted = false;
let globePromise: Promise<Globe> | null = null;
let Globe: Globe | null = null;
function whenGlobe(cb: (g: Globe) => void) {
  if (Globe) return cb(Globe);
  globePromise ??= import("./globe.ts").then((m) => { Globe = m.default; return Globe; });
  globePromise.then(cb);
}
const fmt = (s: number | null | undefined) => s == null ? "—" :
  `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(Math.round(s % 60)).padStart(2, "0")}`;

// ── View router ────────────────────────────────────────────────────────
const VIEWS: Record<string, string> = {
  splash: "#view-splash", menu: "#view-menu", routes: "#view-routes", service: "#view-service",
};
let current: string | null = null;
let lineSel = 0, menuSel = 0, svcSel = 0;

function parseHash(): { view: string; id: string | null } {
  const h = location.hash || "#splash";
  if (h.startsWith("#service/")) return { view: "service", id: h.slice(9) };
  const name = h.slice(1);
  return { view: VIEWS[name] ? name : "splash", id: null };
}

async function show() {
  const prev = current;
  const { view, id } = parseHash();
  Object.values(VIEWS).forEach((sel) => { const v = $(sel); if (v) v.hidden = true; });
  const el = $(VIEWS[view]);
  if (!el) throw new Error(`shell: no element for the "${view}" view`);
  el.hidden = false;
  el.classList.remove("fade-in");
  requestAnimationFrame(() => el.classList.add("fade-in"));
  current = view;
  if (prev === "routes" && view !== "routes") whenGlobe((g) => g.setActive(false));
  EnsenMusic.start();   // arm early; ctx stays suspended until the first gesture resumes it
  if (view === "menu") paintMenu();
  if (view === "routes") {
    await loadCatalogue(); paintLineList(); paintLineDetail();
    whenGlobe((g) => g.setActive(true));   // resume the render loop while visible
  }
  if (view === "service") { await loadCatalogue(); svcSel = 0; paintService(id); }
  if (view !== "splash") focusFirst(el);   // splash advances on space/enter/click — no focus ring on load
}

function focusFirst(el: HTMLElement) {
  const t = $("[data-active='true'], [aria-selected='true'], button, a", el);
  if (t) t.focus({ preventScroll: true });
}

// The catalogue, in three fetch rounds, because each one names the next: the
// lines name their services, a service's route.yaml names its unit. Once, then
// cached — the shell repaints from these maps.
let cataloguePromise: Promise<void> | null = null;
function loadCatalogue(): Promise<void> {
  cataloguePromise ??= fetchCatalogue();
  return cataloguePromise;
}

async function fetchCatalogue() {
  LINES = await loadLines();
  const ids = LINES.flatMap((l) => l.services);
  const cards = await Promise.all(ids.map((id) => loadRouteCard(id)));
  cards.forEach((card) => {
    metas.set(card.id, card.meta);
    configs.set(card.id, card.route);
  });
  trains = await loadTrains(ids.map(unitIdFor));
}

// ── Splash ─────────────────────────────────────────────────────────────
// Enter is the first user gesture: start the menu music here so it's reliably
// tied to activation (browser autoplay policy blocks it before any interaction).
function enterFromSplash() {
  EnsenMusic.start();
  location.hash = "#menu";
}
need("#view-splash").addEventListener("click", enterFromSplash);

// ── Menu ───────────────────────────────────────────────────────────────
function paintMenu() {
  $$(".menu-item").forEach((b, i) => b.dataset.active = String(i === menuSel));
}
$$(".menu-item").forEach((b, i) => {
  b.addEventListener("mouseenter", () => { menuSel = i; paintMenu(); });
  b.addEventListener("click", () => activateMenu(i));
});
function activateMenu(i: number) {
  const b = $$(".menu-item")[i];
  if (b.dataset.go) location.hash = b.dataset.go;
  else if (b.dataset.overlay) $<HTMLDialogElement>("#overlay-" + b.dataset.overlay)?.showModal();
}

// ── Line selection ─────────────────────────────────────────────────────
function paintLineList() {
  const ul = need("#route-list");
  ul.innerHTML = "";
  LINES.forEach((L, i) => {
    const li = document.createElement("li");
    const btn = document.createElement("button");
    btn.className = "route-option";
    btn.setAttribute("role", "option");
    btn.setAttribute("aria-selected", String(i === lineSel));
    const sub = `${Math.max(...L.services.map((id) => metaOf(id).play.distanceKm))} km corridor`
      + ` · ${L.services.length} recorded services`;
    btn.innerHTML = `<span class="r-country">${facetsOf(L).country}</span>
      <span class="r-title">${L.name}</span>
      <span class="r-sub">${sub}</span>`;
    btn.addEventListener("click", () => {
      if (lineSel === i) { location.hash = "#service/" + L.id; return; }
      lineSel = i; paintLineList(); paintLineDetail();
    });
    li.appendChild(btn);
    ul.appendChild(li);
  });
}

// The stop table carries its own coordinates now (ensen#9 D8): each station in
// meta.json has lat/lon, and meta.stationsGeo says how they were placed. The
// table that used to sit here was keyed by DISPLAY NAME, so the map silently
// dropped any station spelled differently in the two places.
function geoMapSVG(m: RouteMeta): string {
  const raw = (m.stations || [])
    .filter((s): s is typeof s & { lat: number; lon: number } => s.lat != null && s.lon != null);
  if (raw.length < 2) return "";
  const lat0 = raw.reduce((a, s) => a + s.lat, 0) / raw.length;
  const kx = Math.cos(lat0 * Math.PI / 180);                 // aspect-correct longitude
  const pts = raw.map((s) => ({ name: s.name, rx: s.lon * kx, ry: s.lat, x: 0, y: 0 }));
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
  const placed: { x0: number; x1: number; y: number }[] = [];
  const approxW = (s: string) => s.length * 6.7 + 16;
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

// One globe entry per LINE: its traced corridor + label, from the superset
// service's stop table. Scales to N lines — the fly-between lights up as Routes
// land.
function globeLineData() {
  return LINES.map((L) => ({
    id: L.id,
    label: L.name,
    country: facetsOf(L).country,
    coords: lineCoords(metaOf(L.mapFrom)),
  })).filter((l) => l.coords.length >= 2);
}

// Subtitle + heading for the detail pane. The corridor's NAME is the line's own;
// the railway data under it is the superset Route's (ensen#9 D8).
function lineTitles(L: Line): string {
  const { region, lineNames } = facetsOf(L);
  return `<h3>${L.name}</h3><p>${lineNames.join(" · ")} — ${region}</p>`;
}

function paintLineDetail() {
  const L = LINES[lineSel];
  const mMap = metaOf(L.mapFrom);
  const host = need("#route-detail");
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
      G.mount(need(".globe-holder", host), globeLineData())
        .then(() => { G.setActive(true); G.flyTo(LINES[lineSel].id, true); });
    } else {
      G.setActive(true);
      G.flyTo(L.id, true);   // instant on first entry — no fly-in from the default pose
    }
  } else {
    need(".detail-titles", host).innerHTML = titles;
    G.flyTo(L.id);         // cinematic tween on selection change
  }
}

function renderSvgDetail(host: HTMLElement, titles: string, mMap: RouteMeta) {
  host.dataset.mode = "svg";   // no WebGL (or globe not yet loaded) → interim 2D geo-map
  host.innerHTML = `<div class="detail-titles">${titles}</div>${geoMapSVG(mMap)}`;
}

// ── Service selection ──────────────────────────────────────────────────
function lineById(id: string | null) { return LINES.find((l) => l.id === id); }

function paintService(lineId: string | null) {
  const L = lineById(lineId);
  if (!L) { location.hash = "#routes"; return; }
  const cards = L.services.map((id, i) => {
    const m = metaOf(id);
    const train = trainFor(id);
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
  need("#service-body").innerHTML = `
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

function paintSvcDetail(lineId: string | null) {
  const L = lineById(lineId);
  if (!L) return;
  const id = L.services[svcSel];
  const m = metaOf(id);
  const uid = unitIdFor(id);
  const train = trainFor(id);
  const spec = train?.spec;
  const photo = train?.photo;   // credit lives on the unit's own profile (D8)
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
  need("#svc-detail").innerHTML = `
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
              <dt>Builder</dt><dd>${spec?.builder ?? "—"}</dd>
              <dt>In service</dt><dd>${spec?.introduced ?? "—"}</dd>
              <dt>Power</dt><dd>${spec?.powerKW ? spec.powerKW + " kW" : "—"}</dd>
              <dt>Max speed</dt><dd>${spec?.maxSpeedKmh ? spec.maxSpeedKmh + " km/h" : "—"}</dd>
            </dl>
          </div>
        </div>
        ${bookOnControl(st, isStopSvc)}
        <button class="start-btn">Start driving</button>
        <p class="svc-credit">Cab-ride footage — <a href="${m.source.url}" rel="external noopener" target="_blank">${m.source.channel}</a> · ${m.source.platform}.${photo ? ` Unit photo — ${photo.credit}, <a href="${photo.licenseUrl}" rel="external noopener" target="_blank">${photo.license}</a>, via <a href="${photo.source}" rel="external noopener" target="_blank">Wikimedia Commons</a>.` : ""} Unit data compiled from public technical sources.</p>
      </aside>`;
  // The Segment controls (story 31): where to book on and where to finish. The
  // default is the whole published Service, and only stations it actually calls
  // at are offered — there is nothing to take up or finish on at one it runs
  // through.
  const bookOn = document.querySelector<HTMLSelectElement>("#book-on");
  const finishAt = document.querySelector<HTMLSelectElement>("#finish-at");
  const startFrom = () => (bookOn && bookOn.selectedIndex > 0 ? bookOn.value : null);
  // The LAST option is the terminus, which is the runner's own default — so
  // choosing it sends no `to` at all rather than a redundant one.
  const endAt = () => (finishAt && finishAt.selectedIndex < finishAt.options.length - 1
    ? finishAt.value : null);

  // The end options depend on the start: you cannot finish where you began or
  // before it. Repainted on every start change, which also resets the end to the
  // terminus — the safe default, and never a stale pairing the runner refuses.
  const paintFinish = () => {
    if (!finishAt) return;
    const from = startFrom();
    const fromIdx = from ? callsAt(st).findIndex((s) => s.name === from) : 0;
    finishAt.innerHTML = endOptions(st, fromIdx);
    label();
  };
  const label = () => {
    const a = startFrom(), b = endAt();
    need(".start-btn").textContent = a && b ? `Drive ${a} → ${b}`
      : a ? `Start driving from ${a}`
      : b ? `Drive as far as ${b}`
      : "Start driving";
  };
  bookOn?.addEventListener("change", paintFinish);
  finishAt?.addEventListener("change", label);
  need(".start-btn").addEventListener("click", () => {
    location.href = routeHref(id, startFrom(), endAt());
  });
}

// The stations a Service calls at, minus its terminus — the ones a run can be
// taken up at. The same test the runner applies: a call the Service makes, that
// carries a measured time. A row with no time is dropped before anything is
// scheduled, so offering one would offer a station the runner then refuses.
const callsAt = (st: RouteMeta["stations"]) =>
  st.filter((s, i) => (i === 0 || s.stop === true) && (s.dep != null || s.arr != null || s.t != null));

// A long Route fits a shorter session by driving a chosen stretch of it. Hidden
// where there is nothing to choose: a non-stop working calls only at its termini.
function bookOnControl(st: RouteMeta["stations"], isStopSvc: boolean): string {
  if (!isStopSvc) return "";
  const stops = callsAt(st);
  if (stops.length < 3) return "";          // origin + terminus alone offers nothing
  const startOpts = stops.slice(0, -1)
    .map((s, i) => `<option value="${attr(s.name)}">${s.name}${i === 0 ? " (from the top)" : ""}</option>`)
    .join("");
  return `<p class="book-on">
    <label for="book-on">Take up at</label>
    <select id="book-on">${startOpts}</select>
  </p>
  <p class="book-on">
    <label for="finish-at">Finish at</label>
    <select id="finish-at">${endOptions(st, 0)}</select>
  </p>`;
}

// Everything the Service still calls at beyond `fromIdx`, in ROUTE order, with
// the terminus preselected — the whole published run is what most Players want,
// and a dropdown of stations that is not in station order is a puzzle.
function endOptions(st: RouteMeta["stations"], fromIdx: number): string {
  const beyond = callsAt(st).slice(Math.max(0, fromIdx) + 1);
  return beyond.map((s, i) => {
    const last = i === beyond.length - 1;
    return `<option value="${attr(s.name)}"${last ? " selected" : ""}>`
      + `${s.name}${last ? " (to the end)" : ""}</option>`;
  }).join("");
}

// ── Keyboard ───────────────────────────────────────────────────────────
addEventListener("keydown", (e) => {
  if ($$("dialog[open]").length > 0) return;
  // The arrow keys move the shell's own selection, but they also open and walk a
  // focused <select> — and repainting the detail underneath one destroys the
  // element mid-interaction. So while a form control has the keys, it keeps
  // them. Enter still falls through, because Enter on the book-on select means
  // the same thing it means on the button: drive this.
  const onControl = (e.target as HTMLElement | null)?.tagName === "SELECT";
  if (onControl && e.key !== "Enter" && e.key !== "Escape") return;
  if (e.key.toLowerCase() === "m" && current !== "splash") { EnsenMusic.toggle(); paintMusicHint(); return; }
  if (current === "splash") {
    if (e.key === "Enter" || e.key === " " || e.key === "Spacebar") {
      e.preventDefault(); enterFromSplash();
    }
    return;
  }
  const nav: Record<string, number> = { ArrowUp: -1, ArrowDown: 1 };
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
    // The catalogue is fetched, so a keypress can land before it arrives — Escape
    // must still work while it does.
    if (e.key in nav && LINES.length) {
      lineSel = (lineSel + nav[e.key] + LINES.length) % LINES.length;
      paintLineList(); paintLineDetail(); e.preventDefault();
    }
    if (e.key === "Enter" && LINES.length) location.hash = "#service/" + LINES[lineSel].id;
    if (e.key === "Escape") location.hash = "#menu";
  } else if (current === "service") {
    const { id } = parseHash();
    const L = lineById(id);
    if (e.key in nav && L) {
      svcSel = (svcSel + nav[e.key] + L.services.length) % L.services.length;
      paintSvcCards(); paintSvcDetail(id); e.preventDefault();
    }
    // Enter drives the selected service — honouring the book-on point, so the
    // keyboard path and the button cannot start different runs. The arrow keys
    // move between services and repaint the detail, which resets the select, so
    // this can only ever read the choice made for the service on screen.
    if (e.key === "Enter" && L) {
      e.preventDefault();
      const bookOn = document.querySelector<HTMLSelectElement>("#book-on");
      const finishAt = document.querySelector<HTMLSelectElement>("#finish-at");
      const from = bookOn && bookOn.selectedIndex > 0 ? bookOn.value : null;
      const to = finishAt && finishAt.selectedIndex < finishAt.options.length - 1
        ? finishAt.value : null;
      location.href = routeHref(L.services[svcSel], from, to);
    }
    if (e.key === "Escape") location.hash = "#routes";
  }
});

function paintMusicHint() {
  const el = $("#music-hint");
  if (el) el.textContent = EnsenMusic.muted ? "M music off" : "M music on";
}

$$("[data-close]").forEach((b) => b.addEventListener("click", () => b.closest("dialog")?.close()));

addEventListener("hashchange", show);
show();
paintMusicHint();

// First interaction anywhere resumes audio (autoplay policy). On the splash this
// means any key starts the music even though only space/enter advance.
["pointerdown", "keydown"].forEach((ev) =>
  addEventListener(ev, () => EnsenMusic.start(), { once: true }));
