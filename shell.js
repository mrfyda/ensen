// ─────────────────────────────────────────────────────────────────────────
//  沿線 ENSEN — shell logic. Splash → menu → line selection → service
//  selection → hands off to the route pages. Keyboard-first; esc backs out.
//  IA: a LINE (corridor) groups the recorded SERVICES that run on it — each
//  service is one Route package (Recording + its run). Authentic pairing:
//  the service card carries its real unit (ADR-0008).
// ─────────────────────────────────────────────────────────────────────────

const LINES = [{
  id: "lisboa-norte",
  name: "Lisboa — Cintura · Norte",
  region: "Lisbon metropolitan area, Portugal",
  services: ["campolide-alverca", "alcantara-castanheira"],
  mapFrom: "alcantara-castanheira",     // superset service carries the full station set
}];
const UNIT_ID = { "campolide-alverca": "cp-uqe-2300", "alcantara-castanheira": "cp-uqe-3500" };

// Small side-profile silhouettes — unit identifiers on service cards.
const UNIT_SVG = {
  "cp-uqe-2300": `<svg viewBox="0 0 300 46" aria-hidden="true">
    <path d="M8 40 L8 16 Q8 10 16 10 L292 10 Q296 10 296 14 L296 40 Z" fill="var(--t-body)"/>
    <rect x="30" y="6" width="30" height="4" rx="2" fill="var(--t-body)"/>
    <rect x="120" y="6" width="30" height="4" rx="2" fill="var(--t-body)"/>
    <path d="M8 22 L296 22 L296 26 L8 26 Z" fill="var(--t-cp)"/>
    ${[16,44,76,108,140,172,204,236,268].map((x,i)=>`<rect x="${x}" y="14" width="${i?20:16}" height="7" rx="1" fill="var(--t-glass)"/>`).join("")}
    <circle cx="40" cy="40" r="5" fill="var(--t-wheel)"/><circle cx="60" cy="40" r="5" fill="var(--t-wheel)"/>
    <circle cx="240" cy="40" r="5" fill="var(--t-wheel)"/><circle cx="260" cy="40" r="5" fill="var(--t-wheel)"/></svg>`,
  "cp-uqe-3500": `<svg viewBox="0 0 300 46" aria-hidden="true">
    <path d="M8 40 L8 12 Q8 5 16 5 L288 5 Q296 5 296 12 L296 40 Z" fill="var(--t-body)"/>
    ${[18,52,86,120,154,188,222,256].map((x)=>`<rect x="${x}" y="9" width="22" height="6" rx="1" fill="var(--t-glass)"/>`).join("")}
    ${[18,52,86,120,154,188,222,256].map((x)=>`<rect x="${x}" y="20" width="22" height="6" rx="1" fill="var(--t-glass)"/>`).join("")}
    <path d="M8 30 L296 30 L296 33 L8 33 Z" fill="var(--t-cp)"/>
    <circle cx="40" cy="40" r="5" fill="var(--t-wheel)"/><circle cx="60" cy="40" r="5" fill="var(--t-wheel)"/>
    <circle cx="240" cy="40" r="5" fill="var(--t-wheel)"/><circle cx="260" cy="40" r="5" fill="var(--t-wheel)"/></svg>`,
};

const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
const metas = new Map();
const fmt = (s) => s == null ? "—" :
  `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(Math.round(s % 60)).padStart(2, "0")}`;

// ── View router ────────────────────────────────────────────────────────
const VIEWS = { splash: "#view-splash", menu: "#view-menu", routes: "#view-routes", service: "#view-service" };
let current = null;
let lineSel = 0, menuSel = 0, svcSel = 0, modeSel = 0;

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
  if (view !== "splash") EnsenMusic.start();
  if (view === "menu") paintMenu();
  if (view === "routes") { await loadMetas(); paintLineList(); paintLineDetail(); }
  if (view === "service") { await loadMetas(); svcSel = 0; paintService(id); }
  focusFirst(el);
}

function focusFirst(el) {
  const t = $("[data-active='true'], [aria-selected='true'], button, a", el);
  if (t) t.focus({ preventScroll: true });
}

async function loadMetas() {
  const ids = LINES.flatMap((l) => l.services);
  await Promise.all(ids.map(async (id) => {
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
    const kms = Math.max(...L.services.map((id) => metas.get(id).play.distanceKm));
    btn.innerHTML = `<span class="r-title">${L.name}</span>
      <span class="r-sub">${kms} km corridor · ${L.services.length} recorded services</span>`;
    btn.addEventListener("click", () => {
      if (lineSel === i) { location.hash = "#service/" + L.id; return; }
      lineSel = i; paintLineList(); paintLineDetail();
    });
    li.appendChild(btn);
    ul.appendChild(li);
  });
}

function lineMapSVG(m) {
  const st = m.stations || [];
  if (!st.length) return "";
  const W = 1000, H = 130, x0 = 24, x1 = W - 24, y = 40;
  const kmMax = st[st.length - 1].km || 1;
  const X = (km) => x0 + (km / kmMax) * (x1 - x0);
  let out = `<svg class="line-map" viewBox="0 0 ${W} ${H}" role="img" aria-label="Line map: ${st.length} stations over ${kmMax} km">`;
  out += `<line class="rail" x1="${x0}" y1="${y}" x2="${x1}" y2="${y}"/>`;
  st.forEach((s, i) => {
    const x = X(s.km), end = i === 0 || i === st.length - 1;
    out += `<circle class="stop${end ? " end" : ""}" cx="${x}" cy="${y}" r="${end ? 6 : 4.5}"/>`;
    out += `<text class="${end ? "major" : ""}" x="${x}" y="${y + 18}"
      transform="rotate(38 ${x} ${y + 18})" text-anchor="start">${s.name}</text>`;
  });
  out += "</svg>";
  return out;
}

function paintLineDetail() {
  const L = LINES[lineSel];
  const mMap = metas.get(L.mapFrom);
  const thumbs = L.services.map((id) => `routes/${id}/thumb.jpg`);
  $("#route-detail").innerHTML = `
    <img class="detail-still" src="${thumbs[1] || thumbs[0]}" alt="Cab view still on ${L.name}">
    <div class="detail-titles">
      <h3>${L.name}</h3>
      <p>${mMap.railway.lines.join(" · ")} — ${L.region}</p>
    </div>
    <div class="facts">
      ${L.services.map((id) => `<span class="unit-badge">${window.TRAINS?.[UNIT_ID[id]]?.name ?? metas.get(id).railway.unit}</span>`).join("")}
      <span><b>${mMap.stations.length}</b> stations</span>
      <span><b>${Math.max(...L.services.map((id) => metas.get(id).play.distanceKm))}</b> km</span>
    </div>
    ${lineMapSVG(mMap)}`;
}

// ── Service selection ──────────────────────────────────────────────────
function lineById(id) { return LINES.find((l) => l.id === id); }

function serviceModes(id, m) {
  const modes = [{ name: "Full service", sub: `${m.service.from} → ${m.service.to} · ${Math.round(m.play.durationS / 60)} min`, page: m.play.page }];
  if (id === "campolide-alverca")
    modes.push({ name: "Segment — Campolide departure", sub: "80 s · platform to open line", page: "segment.html" });
  return modes;
}

function paintService(lineId) {
  const L = lineById(lineId);
  if (!L) { location.hash = "#routes"; return; }
  $("#service-title").textContent = L.name;
  const cards = L.services.map((id, i) => {
    const m = metas.get(id);
    const train = window.TRAINS?.[UNIT_ID[id]];
    return `<button class="svc-card" role="option" aria-selected="${i === svcSel}" data-id="${id}">
      <span class="svc-name">${m.service.name}</span>
      <span class="svc-route">${m.service.from} → ${m.service.to}</span>
      <span class="svc-loco">${UNIT_SVG[UNIT_ID[id]] ?? ""}</span>
      <span class="svc-unit">${train?.name ?? m.railway.unit}</span>
      <span class="svc-meta">
        <span>${m.play.distanceKm} km</span><span>${Math.round(m.play.durationS / 60)} min</span>
        <span>${m.play.stops ? m.play.stops + " stops" : "non-stop"}</span>
      </span>
      <span class="svc-cond">
        <span class="chip"><svg viewBox="0 0 16 16" class="ico"><circle cx="8" cy="11" r="4" fill="currentColor"/><path d="M1 13 L15 13" stroke="currentColor" stroke-width="1.4"/><path d="M8 4 L8 1 M3.4 6 L1.5 4.4 M12.6 6 L14.5 4.4" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>${m.conditions.timeOfDay}</span>
        <span class="chip">${m.conditions.weather}</span>
      </span>
    </button>`;
  }).join("");
  $("#service-body").innerHTML = `
    <div class="svc-pane">
      <h4>Recorded services</h4>
      <div class="svc-list" role="listbox" aria-label="Services">${cards}</div>
    </div>
    <div id="svc-detail" class="svc-detail"></div>`;
  $$(".svc-card").forEach((b, i) => {
    b.addEventListener("click", () => { svcSel = i; modeSel = 0; paintSvcCards(); paintSvcDetail(lineId); });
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
  $("#svc-detail").innerHTML = `
    <div class="tt-pane">
      <h4>Timetable — as recorded (elapsed)</h4>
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
            <button class="mode" role="option" aria-selected="${i === modeSel}" data-page="${mo.page}">
              <span class="m-name">${mo.name}</span><span class="m-sub">${mo.sub}</span>
            </button>`).join("")}
        </div>
        <button class="start-btn">Start driving</button>
      </div>
    </div>`;
  $$(".mode").forEach((b, i) => {
    b.addEventListener("click", () => {
      if (modeSel === i) { location.href = b.dataset.page; return; }
      modeSel = i;
      $$(".mode").forEach((x, j) => x.setAttribute("aria-selected", String(j === modeSel)));
    });
  });
  $(".start-btn").addEventListener("click", () => { location.href = $$(".mode")[modeSel].dataset.page; });
}

// ── Keyboard ───────────────────────────────────────────────────────────
addEventListener("keydown", (e) => {
  if ($$("dialog[open]").length > 0) return;
  if (e.key.toLowerCase() === "m" && current !== "splash") { EnsenMusic.toggle(); paintMusicHint(); return; }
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
      lineSel = (lineSel + nav[e.key] + LINES.length) % LINES.length;
      paintLineList(); paintLineDetail(); e.preventDefault();
    }
    if (e.key === "Enter") location.hash = "#service/" + LINES[lineSel].id;
    if (e.key === "Escape") location.hash = "#menu";
  } else if (current === "service") {
    const { id } = parseHash();
    const L = lineById(id);
    if (e.key in nav && L) {
      svcSel = (svcSel + nav[e.key] + L.services.length) % L.services.length;
      modeSel = 0; paintSvcCards(); paintSvcDetail(id); e.preventDefault();
    }
    if (e.key === "Tab") return;                       // natural tab order for modes
    if (e.key === "Enter" && document.activeElement?.dataset?.page == null) {
      location.href = $$(".mode")[modeSel].dataset.page;
    }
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
