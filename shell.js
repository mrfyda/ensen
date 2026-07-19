// ─────────────────────────────────────────────────────────────────────────
//  沿線 ENSEN — shell logic. Hash-routed views: splash → menu → routes →
//  service → hands off to the route pages (route.html / route-alcantara.html).
//  Data: routes/<id>/meta.json (+ window.TRAINS for the unit datasheet).
//  Keyboard-first: ↑↓/enter everywhere, esc backs out one level.
// ─────────────────────────────────────────────────────────────────────────

const ROUTE_IDS = ["campolide-alverca", "alcantara-castanheira"];
// meta.railway.unit is display prose; map route → TRAINS id for the datasheet
const UNIT_ID = { "campolide-alverca": "cp-uqe-2300", "alcantara-castanheira": "cp-uqe-3500" };

const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
const metas = new Map();

const fmt = (s) => s == null ? "—" :
  `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(Math.round(s % 60)).padStart(2, "0")}`;

// ── View router ────────────────────────────────────────────────────────
const VIEWS = { splash: "#view-splash", menu: "#view-menu", routes: "#view-routes", service: "#view-service" };
let current = null;
let routeSel = 0, menuSel = 0, modeSel = 0;

function parseHash() {
  const h = location.hash || "#splash";
  if (h.startsWith("#service/")) return { view: "service", id: h.slice(9) };
  const name = h.slice(1);
  return { view: VIEWS[name] ? name : "splash", id: null };
}

async function show() {
  const { view, id } = parseHash();
  Object.values(VIEWS).forEach((sel) => { $(sel).hidden = true; });
  const el = $(VIEWS[view]);
  el.hidden = false;
  el.classList.remove("fade-in");
  requestAnimationFrame(() => el.classList.add("fade-in"));
  current = view;
  if (view === "menu") paintMenu();
  if (view === "routes") { await loadMetas(); paintRouteList(); paintRouteDetail(); }
  if (view === "service") { await loadMetas(); paintService(id); }
  focusFirst(el);
}

function focusFirst(el) {
  const t = $("[data-active='true'], [aria-selected='true'], button, a", el);
  if (t) t.focus({ preventScroll: true });
}

async function loadMetas() {
  await Promise.all(ROUTE_IDS.map(async (id) => {
    if (!metas.has(id)) metas.set(id, await (await fetch(`routes/${id}/meta.json`)).json());
  }));
}

// ── Splash ─────────────────────────────────────────────────────────────
$("#splash-enter").addEventListener("click", () => { location.hash = "#menu"; });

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

// ── Route selection ────────────────────────────────────────────────────
function paintRouteList() {
  const ul = $("#route-list");
  ul.innerHTML = "";
  ROUTE_IDS.forEach((id, i) => {
    const m = metas.get(id);
    const li = document.createElement("li");
    const btn = document.createElement("button");
    btn.className = "route-option";
    btn.setAttribute("role", "option");
    btn.setAttribute("aria-selected", String(i === routeSel));
    btn.innerHTML = `<span class="r-title">${m.title}</span>
      <span class="r-sub">${m.play.distanceKm} km · ${Math.round(m.play.durationS / 60)} min ·
      ${m.play.stops ? m.play.stops + " stops" : "non-stop"}</span>`;
    btn.addEventListener("click", () => {
      if (routeSel === i) { location.hash = "#service/" + id; return; }
      routeSel = i; paintRouteList(); paintRouteDetail();
    });
    li.appendChild(btn);
    ul.appendChild(li);
  });
}

function lineMapSVG(m) {
  const st = m.stations || [];
  if (!st.length) return "";
  const W = 1000, H = 128, x0 = 24, x1 = W - 24, y = 40;
  const kmMax = st[st.length - 1].km || 1;
  const X = (km) => x0 + (km / kmMax) * (x1 - x0);
  let out = `<svg class="line-map" viewBox="0 0 ${W} ${H}" role="img" aria-label="Line map: ${st.length} stations over ${kmMax} km">`;
  out += `<line class="rail" x1="${x0}" y1="${y}" x2="${x1}" y2="${y}"/>`;
  st.forEach((s, i) => {
    const x = X(s.km), end = i === 0 || i === st.length - 1;
    const isStop = s.stop || s.kind === "dep" || s.kind === "arr";
    out += isStop
      ? `<circle class="stop${end ? " end" : ""}" cx="${x}" cy="${y}" r="${end ? 6 : 4.5}"/>`
      : `<line class="pass" x1="${x}" y1="${y - 5}" x2="${x}" y2="${y + 5}"/>`;
    out += `<text class="${end ? "major" : ""}" x="${x}" y="${y + 18}"
      transform="rotate(38 ${x} ${y + 18})" text-anchor="start">${s.name}</text>`;
  });
  out += "</svg>";
  return out;
}

function paintRouteDetail() {
  const id = ROUTE_IDS[routeSel];
  const m = metas.get(id);
  $("#route-detail").innerHTML = `
    <img class="detail-still" src="routes/${id}/thumb.jpg" alt="Cab view still from ${m.title}">
    <div class="detail-titles">
      <h3>${m.title}</h3>
      <p>${m.railway.lines.join(" · ")} — ${m.railway.region}, ${m.railway.country}</p>
    </div>
    <div class="facts">
      <span class="unit-badge">${(window.TRAINS?.[UNIT_ID[id]]?.name) || m.railway.unit}</span>
      <span><b>${m.play.distanceKm}</b> km</span>
      <span><b>${Math.round(m.play.durationS / 60)}</b> min</span>
      <span><b>${m.play.stops || "non-stop"}</b>${m.play.stops ? " stops" : ""}</span>
    </div>
    ${lineMapSVG(m)}`;
}

// ── Service selection ──────────────────────────────────────────────────
function serviceModes(id, m) {
  const modes = [{ name: "Full route", sub: `${m.title} · ${Math.round(m.play.durationS / 60)} min`, page: m.play.page }];
  if (id === "campolide-alverca")
    modes.push({ name: "Segment — Campolide departure", sub: "80 s · platform to open line", page: "segment.html" });
  return modes;
}

function paintService(id) {
  const m = metas.get(id);
  if (!m) { location.hash = "#routes"; return; }
  $("#service-title").textContent = m.title;
  const train = window.TRAINS?.[UNIT_ID[id]];
  const spec = train?.spec || {};
  const st = m.stations || [];
  const isStopSvc = st.some((s) => s.stop);
  const rows = st.map((s, i) => {
    const last = i === st.length - 1, first = i === 0;
    const t1 = isStopSvc ? fmt(s.arr) : fmt(s.t);
    const t2 = isStopSvc ? fmt(s.dep) : (first ? "dep" : last ? "arr" : "pass");
    return `<tr${first || last ? ' class="terminus"' : ""}>
      <td>${s.name}</td><td class="num">${s.km.toFixed(1)}</td>
      <td class="t">${t1}</td><td class="t">${t2}</td></tr>`;
  }).join("");
  const modes = serviceModes(id, m);
  modeSel = 0;
  $("#service-body").innerHTML = `
    <div class="tt-pane">
      <h4>Timetable — recorded service (elapsed)</h4>
      <div class="tt-scroll"><table class="timetable">
        <thead><tr><th>Station</th><th>km</th><th>${isStopSvc ? "arr" : "time"}</th><th>${isStopSvc ? "dep" : ""}</th></tr></thead>
        <tbody>${rows}</tbody>
      </table></div>
    </div>
    <div class="side-pane">
      <div>
        <h4>Traction — authentic unit</h4>
        <div class="unit-card">
          <div class="u-name">${train?.name ?? m.railway.unit}</div>
          <div class="u-class">${train?.unitClass ?? ""}</div>
          <dl class="spec-grid">
            <dt>Builder</dt><dd>${spec.builder ?? "—"}</dd>
            <dt>In service</dt><dd>${spec.introduced ?? "—"}</dd>
            <dt>Power</dt><dd>${spec.powerKW ? spec.powerKW + " kW" : "—"}</dd>
            <dt>Tractive effort</dt><dd>${spec.startingTE_kN ? spec.startingTE_kN + " kN" : "—"}</dd>
            <dt>Mass</dt><dd>${spec.massT ? spec.massT + " t" : "—"}</dd>
            <dt>Max speed</dt><dd>${spec.maxSpeedKmh ? spec.maxSpeedKmh + " km/h" : "—"}</dd>
          </dl>
        </div>
      </div>
      <div class="modes-wrap">
        <h4>Drive</h4>
        <div class="modes" role="listbox" aria-label="Drive mode">
          ${modes.map((mo, i) => `
            <button class="mode" role="option" aria-selected="${i === 0}" data-page="${mo.page}">
              <span class="m-name">${mo.name}</span><span class="m-sub">${mo.sub}</span>
            </button>`).join("")}
        </div>
        <button class="start-btn">Start driving</button>
      </div>
    </div>`;
  $$(".mode").forEach((b, i) => {
    b.addEventListener("click", () => {
      if (modeSel === i) { location.href = b.dataset.page; return; }
      modeSel = i; paintModes();
    });
  });
  $(".start-btn").addEventListener("click", () => { location.href = $$(".mode")[modeSel].dataset.page; });
}
function paintModes() {
  $$(".mode").forEach((b, i) => b.setAttribute("aria-selected", String(i === modeSel)));
}

// ── Keyboard ───────────────────────────────────────────────────────────
addEventListener("keydown", (e) => {
  const overlayOpen = $$("dialog[open]").length > 0;
  if (overlayOpen) return;                       // dialog handles esc natively
  if (current === "splash") {
    if (e.key !== "Escape") { e.preventDefault(); location.hash = "#menu"; }
    return;
  }
  const nav = { ArrowUp: -1, ArrowDown: 1 };
  if (current === "menu") {
    if (e.key in nav) { menuSel = (menuSel + nav[e.key] + 3) % 3; paintMenu(); e.preventDefault(); }
    if (e.key === "Enter") activateMenu(menuSel);
    if (e.key === "Escape") location.hash = "#splash";
  } else if (current === "routes") {
    if (e.key in nav) {
      routeSel = (routeSel + nav[e.key] + ROUTE_IDS.length) % ROUTE_IDS.length;
      paintRouteList(); paintRouteDetail(); e.preventDefault();
    }
    if (e.key === "Enter") location.hash = "#service/" + ROUTE_IDS[routeSel];
    if (e.key === "Escape") location.hash = "#menu";
  } else if (current === "service") {
    const modes = $$(".mode");
    if (e.key in nav && modes.length) {
      modeSel = (modeSel + nav[e.key] + modes.length) % modes.length;
      paintModes(); e.preventDefault();
    }
    if (e.key === "Enter") location.href = modes[modeSel].dataset.page;
    if (e.key === "Escape") location.hash = "#routes";
  }
});

$$("[data-close]").forEach((b) => b.addEventListener("click", () => b.closest("dialog").close()));

addEventListener("hashchange", show);
show();
