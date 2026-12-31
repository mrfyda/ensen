// TIMETABLE CARD: the booked times of the whole working, with the times it really was. The same rows go on the paper in a cab
// that has a place for it, and on the screen. They are the runner's own, so card and debrief cannot disagree.

import { fillText } from "../unit-models/lettering.ts";

import type { CardForm } from "../content/trains.ts";
import type { Scorecard, ServiceView } from "../engine/service-runner.ts";
import type { Rect } from "./hud-layout.ts";

export interface CardRow { name: string; km: string; arr: string; dep: string; actual: string; delta: string; here: boolean }
export interface Card { name: string; from: string; to: string; reconstructed: boolean; rows: CardRow[] }

const hhmm = (clock: string | null | undefined) => clock?.slice(0, 5) ?? "";
const signed = (s: number | null | undefined) => (s ? `${s > 0 ? "+" : "−"}${Math.abs(s)}` : s === 0 ? "0" : "");

export function cardOf({ service, syntheticAnchor, stations }: Scorecard, view: ServiceView): Card {
  const here = view.nextStop?.name ?? view.station;
  return {
    name: service.name ?? "", from: service.from ?? "", to: service.to ?? "", reconstructed: syntheticAnchor,
    rows: stations.map(({ name, km, arr, dep }) => ({
      name, km: km.toFixed(1), arr: hhmm(arr?.scheduledClock), dep: hhmm(dep?.scheduledClock),
      actual: hhmm(dep?.actualClock ?? arr?.actualClock), delta: signed(dep?.deltaS ?? arr?.deltaS), here: name === here,
    })),
  };
}

// ── On the screen ──────────────────────────────────────────────────────────
const ENTITIES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ENTITIES[c]);
const RECONSTRUCTED = "Times reconstructed: no public path is published";

export function render({ name, from, to, reconstructed, rows }: Card): string {
  return `
    <header><p>${esc(name)}</p><h2>${esc(from)} → ${esc(to)}</h2>${reconstructed ? `<p>${RECONSTRUCTED}</p>` : ""}</header>
    <table>
      <thead><tr><th scope="col">Station</th><th scope="col">km</th><th scope="col">arr</th><th scope="col">dep</th><th scope="col" class="actual">actual</th><th scope="col"><abbr title="seconds late, or early">±s</abbr></th></tr></thead>
      <tbody>${rows.map((r) => `<tr${r.here ? ` class="here" aria-current="step"` : ""}><th scope="row">${esc(r.name)}</th><td>${r.km}</td><td>${r.arr}</td><td>${r.dep}</td><td class="actual">${r.actual}</td><td class="actual">${r.delta}</td></tr>`).join("")}</tbody>
    </table>`;
}

// ── On paper ───────────────────────────────────────────────────────────────
/** A part of the sheet that is written anew when its `key` is another. */
export interface Strip { at: Rect; key: string; paint(c: CanvasRenderingContext2D): void }

const SANS = "-apple-system, 'Helvetica Neue', Arial, sans-serif", NUMERALS = "ui-monospace, 'SF Mono', Menlo, monospace", HAND = "'Bradley Hand', 'Segoe Print', 'Comic Sans MS', cursive";
const PAPER = "#efeadd", INK = "#12100d", FAINT = "#4d473f", RULE = "rgba(60, 50, 40, 0.4)", PEN = "#0d2a86";
const HEAD = 208, ROW = 74, FOOT = 20;

/** Print this much smaller is still read well, and saves a page; where a sheet is wide it is this much larger at most. */
const SMALLEST = 0.85, LARGEST = 1.3;

/** The page with the next stop on it, as strips that cover the whole sheet. */
export function onPaper({ name, from, to, reconstructed, rows }: Card, { wide, high, clear }: CardForm): Strip[] {
  const whole = (high - clear - FOOT) / (HEAD + ROW * rows.length), k = whole < SMALLEST ? 1 : Math.min(whole, LARGEST, wide / 1280);
  const head = Math.floor(clear + HEAD * k), row = Math.floor(ROW * k), page = Math.floor((high - head - FOOT) / row), now = Math.floor(Math.max(0, rows.findIndex((r) => r.here)) / page), pages = Math.ceil(rows.length / page);
  const left = 74, right = wide - left, dep = right - 258 * k, arr = dep - 137 * k, km = arr - 145 * k, names = km - 92 * k - left;

  const say = (c: CanvasRenderingContext2D, text: string, x: number, y: number, font: string, colour: string, align: CanvasTextAlign = "left", most?: number) => { c.fillStyle = colour; c.textAlign = align; fillText(c, font, text, x, y, most); };
  const px = (size: number) => `${Math.round(size * k)}px`;
  const title = (c: CanvasRenderingContext2D) => {
    const y = (v: number) => clear + v * k, small = `600 ${px(40)} ${SANS}`;
    say(c, reconstructed ? `${name} · ${RECONSTRUCTED}` : name, left, y(42), small, FAINT, "left", right - left - 130);
    if (pages > 1) say(c, `${now + 1} / ${pages}`, right, y(42), small, FAINT, "right");
    say(c, `${from} → ${to}`, left, y(106), `700 ${px(50)} ${SANS}`, INK, "left", right - left);
    c.fillRect(left, y(130), right - left, 5 * k);
    for (const [word, x, align] of [["Station", left, "left"], ["km", km, "right"], ["arr", arr, "right"], ["dep", dep, "right"], ["actual, ±s", dep + 24 * k, "left"]] as const) say(c, word, x, y(190), `600 ${px(34)} ${SANS}`, FAINT, align);
  };
  const line = (r: CardRow, i: number) => (c: CanvasRenderingContext2D) => {
    const base = 51 * k, weight = r.here ? 700 : 500;
    if (r.here) {
      c.fillStyle = "rgba(60, 50, 40, 0.13)"; c.fillRect(left - 18, 2, right - left + 36, row - 4);
      c.fillStyle = INK; c.beginPath(); c.moveTo(left - 50, row * 0.25); c.lineTo(left - 26, row / 2); c.lineTo(left - 50, row * 0.75); c.fill();
    }
    c.fillStyle = RULE; c.fillRect(left, row - 2, right - left, 2);
    say(c, r.name, left, base, `${weight} ${px(44)} ${SANS}`, INK, "left", names);
    say(c, r.km, km, base, `500 ${px(38)} ${NUMERALS}`, FAINT, "right");
    say(c, r.arr, arr, base, `${weight} ${px(42)} ${NUMERALS}`, INK, "right");
    say(c, r.dep, dep, base, `${weight} ${px(42)} ${NUMERALS}`, INK, "right");
    if (!r.actual) return;
    c.save();
    c.translate(dep + 24 * k, base + 2); c.rotate(-0.035 + ((i * 7) % 5) * 0.012);      // by hand: never quite level
    say(c, r.actual, 0, 0, `700 ${px(48)} ${HAND}`, PEN);
    say(c, r.delta, 234 * k, 0, `700 ${px(38)} ${HAND}`, PEN, "right");
    c.restore();
  };

  const strip = (y: number, h: number, key: string, paint: Strip["paint"]): Strip => ({
    at: { x: 0, y, w: wide, h }, key,
    paint(c) { c.fillStyle = PAPER; c.fillRect(0, 0, wide, h); c.textBaseline = "alphabetic"; paint(c); },
  });
  const own = rows.slice(now * page, (now + 1) * page), foot = head + own.length * row;
  return [strip(0, head, JSON.stringify([name, from, to, now, pages]), title), ...own.map((r, i) => strip(head + i * row, row, JSON.stringify(r), line(r, i))), strip(foot, high - foot, "", () => {})];
}
