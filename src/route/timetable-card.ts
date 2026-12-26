// ─────────────────────────────────────────────────────────────────────────
//  TIMETABLE CARD — the paper card, on a key   (ensen#1 story 30)
//
//  What the Driver actually works from: the card in the cab, with the booked
//  times for the whole working. Toggled with T, and it is deliberately the one
//  piece of chrome that does NOT try to look like the HUD — the HUD is the
//  synthesized cab, this is paper. Warm stock, hairline rules, the operator's
//  own column order.
//
//  It renders the runner's OWN scorecard rows, live, which is why there is no
//  new runner API here: `scorecard()` is pure and already holds every station's
//  booked time, actual time and signed delta. The debrief and the card are the
//  same table read at two different moments — so they can never disagree about
//  what the Player did, and a schedule fix lands in both at once.
//
//  DOM rather than canvas, for the reason service-results.ts gives: it is a
//  table of numbers, and a table of numbers belongs in markup a screen reader
//  can read. It never takes focus — the driving keys must keep working with the
//  card open, so the card is a panel, not a dialog.
// ─────────────────────────────────────────────────────────────────────────

import type { Scorecard, ServiceView } from "../engine/service-runner.ts";

const ENTITIES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
const esc = (s: unknown) => String(s).replace(/[&<>"]/g, (c: string) => ENTITIES[c] ?? c);

const signed = (n: number | null) => (n == null ? "" : n > 0 ? `+${n}` : `${n}`);

// Booked times only need the minute — that is how a card is printed, and the
// seconds are on the clock in the corner. The debrief keeps the full precision.
const hhmm = (clock: string | null) => (clock ? clock.slice(0, 5) : "·");

/** `notes` is what there is to know of the drive besides its times. */
function render(card: Scorecard, v: ServiceView, notes: string[] = []): string {
  // "Where am I on this card" — by name, against whatever the runner says it is
  // holding at or driving to.
  const here = v.nextStop ? v.nextStop.name : v.station;
  const rows = card.stations.map((s) => {
    // The actual column shows the LATEST thing that happened at this station,
    // so a station already departed reads its departure rather than freezing on
    // the arrival — which is what a driver pencils onto a card.
    const done = s.dep?.actualClock ?? s.arr?.actualClock ?? null;
    const delta = s.dep?.deltaS ?? s.arr?.deltaS ?? null;
    const cls = [s.name === here ? "here" : "", delta != null ? "done" : ""].filter(Boolean).join(" ");
    return `<tr class="${cls}">
      <th scope="row">${esc(s.name)}</th>
      <td class="num">${s.km.toFixed(1)}</td>
      <td class="t">${hhmm(s.arr?.scheduledClock ?? null)}</td>
      <td class="t">${hhmm(s.dep?.scheduledClock ?? null)}</td>
      <td class="t act">${hhmm(done)}</td>
      <td class="num d${delta != null && Math.abs(delta) > 15 ? " off" : ""}">${signed(delta)}</td>
    </tr>`;
  }).join("");

  // The header carries what a real card's header carries: whose working this is
  // and between where. No score anywhere on it — a card shows times.
  return `
    <div class="tc-card">
      <header class="tc-head">
        <p class="tc-op">${esc(card.service.name || "Service")}</p>
        <h2>${esc(card.service.from)} → ${esc(card.service.to)}</h2>
        ${card.syntheticAnchor ? `<p class="tc-note">Times reconstructed — no public path published</p>` : ""}
      </header>
      <table class="tc-table">
        <thead>
          <tr>
            <th scope="col">Station</th><th scope="col" class="num">km</th>
            <th scope="col" class="t">arr</th><th scope="col" class="t">dep</th>
            <th scope="col" class="t">actual</th><th scope="col" class="num">Δ</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
      ${notes.map((text) => `<p class="tc-foot">${esc(text)}</p>`).join("")}
      <p class="tc-foot">T to put the card away</p>
    </div>`;
}

let host: HTMLElement | null = null;

function el(): HTMLElement {
  if (!host) {
    host = document.createElement("div");
    host.id = "timetable-card";
    // Not a dialog and never focused: the Player is still driving, and the
    // handle must answer while the card is up.
    host.setAttribute("aria-label", "Timetable card");
    host.hidden = true;
    document.body.appendChild(host);
  }
  return host;
}

/** Redraw the card if it is up. Cheap enough to call from the rAF loop. */
function update(card: Scorecard, v: ServiceView, notes?: string[]) {
  const h = el();
  if (h.hidden) return;
  h.innerHTML = render(card, v, notes);
}

function toggle(card: Scorecard, v: ServiceView, notes?: string[]): boolean {
  const h = el();
  h.hidden = !h.hidden;
  if (!h.hidden) h.innerHTML = render(card, v, notes);
  return !h.hidden;
}

function hide() {
  const h = el();
  h.hidden = true;
  h.innerHTML = "";
}

const shown = () => !el().hidden;

export { toggle, update, hide, shown, render };
