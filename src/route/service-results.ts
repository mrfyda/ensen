// ─────────────────────────────────────────────────────────────────────────
//  SERVICE DEBRIEF — the results screen   (ensen#1)
//
//  Every run ends here: the per-station table (scheduled against actual, the
//  signed delta, the stop error in centimetres), the four-axis breakdown, the
//  penalties line, and a letter grade. Presentation structure follows Running
//  Train's scenario card; its HP/EXP/unlock juice is explicitly rejected.
//
//  Nothing persists — a run ends at its debrief (ADR-0009). The buttons are
//  "drive it again" and "back to services", both keyboard-reachable.
//
//  DOM rather than canvas: it is a table of numbers, and a table of numbers
//  belongs in markup a screen reader can read (PRODUCT.md, WCAG AA).
// ─────────────────────────────────────────────────────────────────────────

import { PENALTY_LABELS } from "../engine/service-runner.ts";

import type { Scorecard, StationRow, TimingCell } from "../engine/service-runner.ts";

const AXIS_LABEL: Record<string, string> = {
  driving: "Driving quality",
  stopping: "Stopping accuracy",
  punctuality: "Punctuality",
  safety: "Safety",
};

// The reason → label map lives with the vocabulary that emits it, in
// service-runner.ts, so an in-cab toast and this table always agree.
const PENALTY_LABEL: Record<string, string> = PENALTY_LABELS;

const ENTITIES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
const esc = (s: unknown) => String(s).replace(/[&<>"]/g, (c: string) => ENTITIES[c] ?? c);

const signed = (n: number | null) => (n == null ? "—" : n > 0 ? `+${n}` : `${n}`);

// Punctuality is two-sided: 245 s early is as far off the timetable as 245 s
// late. The signed number carries the meaning; the class only tints it.
const deltaClass = (d: number | null) => {
  if (d == null) return "";
  const a = Math.abs(d);
  return a >= 120 ? "gone" : a > 15 ? "off" : "";
};
const cm = (m: number | null) => (m == null ? "—" : `${m >= 0 ? "+" : "−"}${Math.abs(Math.round(m * 100))} cm`);

function stationRow(s: StationRow) {
  const cell = (e: TimingCell | null) => (e ? `<td class="t">${esc(e.scheduledClock)}</td>
    <td class="t">${e ? esc(e.actualClock || "—") : "—"}</td>
    <td class="num d ${deltaClass(e.deltaS)}">${signed(e.deltaS)}</td>`
    : `<td class="t">—</td><td class="t">—</td><td class="num d">—</td>`);
  const stop = s.overrun
    ? `<td class="num bad">overrun</td><td class="num bad">0</td>`
    : s.stopErrorM == null
      ? `<td class="num">—</td><td class="num">—</td>`
      // A terminus the Recording ends on is measured but not scored: the
      // end-of-line clamp, not the Player, decided where it came to rest.
      : `<td class="num">${cm(s.stopErrorM)}</td>
         <td class="num${s.stopScore == null ? " muted" : ""}">${s.stopScore == null ? "n/s" : s.stopScore}</td>`;
  return `<tr><th scope="row">${esc(s.name)}</th>${cell(s.arr)}${cell(s.dep)}${stop}</tr>`;
}

/** What the debrief says besides the score: where it goes back to, and what there is to know of the drive. */
export interface Around {
  back?: { href: string; label: string };
  notes?: string[];
  credits?: string[];
}

function render(card: Scorecard, { back, notes = [], credits = [] }: Around = {}) {
  const axes = Object.entries(card.axes)
    .filter(([, a]) => a.score != null)
    .map(([k, a]) => `
      <div class="axis">
        <div class="axis-head"><span>${AXIS_LABEL[k] || k}</span><b>${a.score}</b></div>
        <div class="axis-bar"><i style="width:${a.score}%"></i></div>
        <div class="axis-w">${Math.round(a.weight * 100)}% of the grade</div>
      </div>`).join("");

  const penalties = card.penalties.length
    ? card.penalties.map((p) =>
        `<li><span>${PENALTY_LABEL[p.reason] || p.reason}${p.count > 1 ? ` ×${p.count}` : ""}</span>
         <b>−${p.points}</b></li>`).join("")
    : `<li class="clean"><span>No penalties</span><b>—</b></li>`;

  return `
    <div class="rs-card" role="document">
      <header class="rs-head">
        <p class="rs-kicker">Service debrief</p>
        <h1>${esc(card.service.name || "Service")}</h1>
        <p class="rs-route">${esc(card.service.from)} → ${esc(card.service.to)}</p>
        ${card.syntheticAnchor
          ? `<p class="rs-note">Schedule anchored to a plausible time — no public path is published for this working.</p>`
          : ""}
      </header>

      <div class="rs-grade">
        <div class="rs-letter" data-grade="${card.grade}">${card.grade}</div>
        <div class="rs-total"><b>${card.total}</b><span>/ 100</span></div>
      </div>

      <section class="rs-axes" aria-label="Score breakdown">${axes}</section>

      <section class="rs-pen" aria-label="Penalties">
        <h2>Penalties</h2>
        <ul>${penalties}</ul>
        ${card.penaltyTotal
          ? `<p class="rs-pen-total">Total deducted from safety <b>−${card.penaltyTotal}</b></p>`
          : `<p class="rs-pen-total">Nothing deducted from safety</p>`}
        ${card.signals ? `<h2>Signals</h2>
        <ul>
          <li${card.signals.passed ? "" : ` class="clean"`}><span>Passed at danger</span><b>${card.signals.passed || "none"}</b></li>
          <li class="clean"><span>Kept waiting at signals</span><b>${card.signals.heldS >= 60 ? `${Math.floor(card.signals.heldS / 60)} min ` : ""}${card.signals.heldS % 60} s</b></li>
        </ul>` : ""}
      </section>

      <section class="rs-table" aria-label="Per-station results">
        <div class="rs-scroll">
          <table>
            <thead>
              <tr>
                <th scope="col" rowspan="2">Station</th>
                <th scope="colgroup" colspan="3">Arrival</th>
                <th scope="colgroup" colspan="3">Departure</th>
                <th scope="col" rowspan="2">Stop</th>
                <th scope="col" rowspan="2">Pts</th>
              </tr>
              <tr>
                <th scope="col">sched</th><th scope="col">actual</th><th scope="col">Δs</th>
                <th scope="col">sched</th><th scope="col">actual</th><th scope="col">Δs</th>
              </tr>
            </thead>
            <tbody>${card.stations.map(stationRow).join("")}</tbody>
          </table>
        </div>
        <p class="rs-cap">Times are wall-clock against the ${notes.length ? "published" : "measured"} timetable · stop error to the centimetre${
          card.stations.some((s) => s.stopErrorM != null && s.stopScore == null)
            ? ` · <b>n/s</b> — the ${notes.length ? "track" : "Recording"} ends on that marker, so the stop is measured but not scored`
            : ""}</p>
        ${[...notes, credits.join(" · ")].filter(Boolean).map((text) => `<p class="rs-cap">${esc(text)}</p>`).join("")}
      </section>

      <footer class="rs-actions">
        <button class="rs-btn" data-action="again">Drive it again</button>
        <button class="rs-btn ghost" data-action="services">${esc(back?.label ?? "Back to services")}</button>
      </footer>
    </div>`;
}

// Mount the debrief over the cab. `onAgain` restarts the run; leaving goes
// back to the service list. Focus lands on the primary action so the whole
// screen is operable from the keyboard alone.
function show(card: Scorecard, { onAgain, ...around }: Around & { onAgain?: () => void } = {}) {
  let host = document.getElementById("service-results");
  if (!host) {
    host = document.createElement("div");
    host.id = "service-results";
    document.body.appendChild(host);
  }
  host.innerHTML = render(card, around);
  host.hidden = false;
  host.setAttribute("role", "dialog");
  host.setAttribute("aria-modal", "true");
  host.setAttribute("aria-label", "Service debrief");

  const go = (action: string) => {
    if (action === "again" && onAgain) { hide(); onAgain(); }
    else if (action === "services") location.href = around.back?.href ?? "index.html#routes";
  };
  host.querySelectorAll<HTMLElement>("[data-action]").forEach((b) =>
    b.addEventListener("click", () => go(b.dataset.action ?? "")));
  host.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { e.stopPropagation(); go("services"); }
  });
  const first = host.querySelector<HTMLElement>(".rs-btn");
  if (first) first.focus();
  return host;
}

function hide() {
  const host = document.getElementById("service-results");
  if (host) { host.hidden = true; host.innerHTML = ""; }
}

export { show, hide, render };
