// What the filmed Services' screen and a timetabled train's have in common: the
// Unit, and the stretch of the Service to drive.

import { $, attr } from "./dom.ts";

import type { Train } from "../content/trains.ts";

/** The Unit's photo, name and figures. `more` goes under the figures every Unit has. */
export function unitBlock(uid: string, train: Train | undefined, name: string, pairing: string, more: [string, string][] = []): string {
  const spec = train?.spec;
  const figures: [string, string][] = [
    ["Builder", String(spec?.builder ?? "—")],
    ["In service", String(spec?.introduced ?? "—")],
    ["Power", spec?.powerKW ? `${spec.powerKW} kW` : "—"],
    ["Max speed", spec?.maxSpeedKmh ? `${spec.maxSpeedKmh} km/h` : "—"],
    ...more,
  ];
  return `<div class="unit-block">
    ${train?.photo ? `<img class="u-photo" src="assets/units/${uid}.jpg" alt="${train.name}">` : ""}
    <div class="unit-info">
      <div class="u-name">${train?.name ?? name}</div>
      <div class="u-class">${train?.unitClass ?? ""}${train ? ` · ${pairing}` : ""}</div>
      <dl class="u-specs">${figures.map(([dt, dd]) => `<dt>${dt}</dt><dd>${dd}</dd>`).join("")}</dl>
    </div>
  </div>`;
}

export function photoCredit(train: Train | undefined): string {
  const photo = train?.photo;
  return photo ? ` Unit photo — ${photo.credit}, <a href="${photo.licenseUrl}" rel="external noopener" target="_blank">${photo.license}</a>, via <a href="${photo.source}" rel="external noopener" target="_blank">Wikimedia Commons</a>.` : "";
}

// ── The Segment ───────────────────────────────────────────────────────────
export interface Segment { from: string | null; to: string | null }

// A long Service fits a shorter session by driving a chosen stretch of it. Hidden
// where there is nothing to choose: a non-stop working calls only at its termini.
export function segmentControls(stops: string[], start = 0): string {
  if (stops.length < 3) return "";          // origin + terminus alone offers nothing
  const startOpts = stops.slice(0, -1)
    .map((name, i) => `<option value="${attr(name)}"${i === start ? " selected" : ""}>${name}${i === 0 ? " (from the top)" : ""}</option>`)
    .join("");
  return `<p class="book-on">
    <label for="book-on">Take up at</label>
    <select id="book-on">${startOpts}</select>
  </p>
  <p class="book-on">
    <label for="finish-at">Finish at</label>
    <select id="finish-at">${endOptions(stops, start)}</select>
  </p>`;
}

// Everything the Service still calls at beyond `fromIdx`, in ROUTE order, with
// the terminus preselected — the whole published run is what most Players want,
// and a dropdown of stations that is not in station order is a puzzle.
function endOptions(stops: string[], fromIdx: number): string {
  const beyond = stops.slice(Math.max(0, fromIdx) + 1);
  return beyond.map((name, i) => {
    const last = i === beyond.length - 1;
    return `<option value="${attr(name)}"${last ? " selected" : ""}>`
      + `${name}${last ? " (to the end)" : ""}</option>`;
  }).join("");
}

const bookOn = (host: ParentNode) => $<HTMLSelectElement>("#book-on", host);
const finishAt = (host: ParentNode) => $<HTMLSelectElement>("#finish-at", host);

/** The first and last stations are the runner's own defaults, so choosing one gives null. */
export function chosenSegment(host: ParentNode): Segment {
  const start = bookOn(host), end = finishAt(host);
  return {
    from: start && start.selectedIndex > 0 ? start.value : null,
    to: end && end.selectedIndex < end.options.length - 1 ? end.value : null,
  };
}

// The end options depend on the start: you cannot finish where you began or
// before it. Repainted on every start change, which also resets the end to the
// terminus — the safe default, and never a stale pairing the runner refuses.
export function wireSegment(host: ParentNode, stops: string[], changed: () => void): void {
  const start = bookOn(host), end = finishAt(host);
  start?.addEventListener("change", () => {
    if (end) end.innerHTML = endOptions(stops, start.selectedIndex);
    changed();
  });
  end?.addEventListener("change", changed);
}

export function segmentLabel({ from: a, to: b }: Segment): string {
  return a && b ? `Drive ${a} → ${b}`
    : a ? `Start driving from ${a}`
    : b ? `Drive as far as ${b}`
    : "Start driving";
}
