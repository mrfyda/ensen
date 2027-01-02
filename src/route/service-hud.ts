// SERVICE HUD: the display while driving. One column of six rows that never move, one place for messages, one sheet at a time.
// hud-layout.ts says where, hud-words.ts what. Only what has changed is written to the page.

import { AHEAD_M } from "../engine/slopes.ts";
import { inShort, linked } from "./credit-links.ts";
import { layOut } from "./hud-layout.ts";
import { bar, filmKey, first, limitNote, limitRow, message, notchName, signalRow, slopeRow, stopRow, timeLeft, whileHidden } from "./hud-words.ts";
import { headOf, litOf } from "./signal-forms.ts";
import { render } from "./timetable-card.ts";

import type { SlopeTold } from "../engine/slopes.ts";
import type { SignalAhead } from "../engine/traffic.ts";
import type { Held, Part, Rect } from "./hud-layout.ts";
import type { Coming, Look, Sheet } from "./hud-words.ts";
import type { Card } from "./timetable-card.ts";

/** What is known of the drive as a whole. */
export interface About { title: string; assumed(): string[]; credits(): string[]; /** Whether there is another stop to go on from. */ goesOn: boolean }

export interface Around extends Held {
  /** The views there are of the train, and which of them is on. */
  views: { names: readonly string[]; now: number };
  /** Whether the built world is seen from outside, whose credits then stay. */
  outside: boolean;
  /** Whether it says only what cannot wait. */
  hidden: boolean;
  sound: "none yet" | "off" | "on";
  /** How far the picture has gone dark while a wait is cut short, 0 to 1. */
  dip: number;
  debug(): string[];
}

export interface Hud {
  /** The one that is open, if any. */
  readonly sheet: Sheet | null;
  toggle(sheet: Sheet): void;
  close(): void;
  /** Tells what is on the timetable card now. */
  card(card: Card): void;
  show(look: Look, around: Around): void;
  hide(): void;
}

const KEYS: [string, string][] = [
  ["↑ ↓", "power and brake, one notch at a time"], ["Space", "coast"], ["Enter", "answer what is asked"], ["H", "horn"], ["C", "next view, with Shift the one before"], ["← →", "look around"], ["+ −", "zoom"],
  ["F", "film or built world, where there are both"], ["T", "timetable, on the desk where it has a place"], ["I", "about this drive, and whose data it is"], ["V", "hide the display, and show it"], ["S", "settings"], ["K", "these keys"], ["P", "pause"], ["R", "restart"], ["M", "sound off and on"], ["Esc", "close what is open, or end the drive: it asks first"],
];
/** How long the buttons stay after the pointer has moved, and all of them with the credit as the drive begins; and the views once one has changed (ms). */
const POINTED_MS = 3500, START_MS = 12_000, CHANGED_MS = 2500;
/** How dark the picture is behind the sheet of a pause. */
const PAUSED = 0.45;

// ── Writing only what is new ───────────────────────────────────────────────
function make<K extends keyof HTMLElementTagNameMap>(tag: K, name = "", ...inside: (Node | string)[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  el.className = name;
  el.append(...inside);
  return el;
}
function changes<T>(write: (value: T) => void): (value: T) => void {
  let was: T | undefined;
  return (value) => { if (value !== was) write(was = value); };
}
const text = (el: Element) => changes<string>((v) => { el.textContent = v; });
const named = (el: Element) => changes<string>((v) => { el.className = v; });
const there = (el: HTMLElement) => changes<boolean>((v) => { el.hidden = !v; });
const drawn = (el: Element) => changes<string>((v) => { el.innerHTML = v; });

// ── Boards and signals ─────────────────────────────────────────────────────
const DARK = "#0b0d0f", INK = "#ecf2f7", UNLIT = "#2a3034", LAMP = { red: "#ff5b4d", yellow: "#ffc83d", green: "#46e08a" }, ORANGE = "#ff9a2e";
/** What is assumed has a broken edge and nothing solid about it. */
const board = (assumed: boolean, shape: string, edge: string, wide: number, dash: string) => `${shape} fill="${assumed ? DARK : "#fafafa"}" stroke="${assumed ? INK : edge}" stroke-width="${assumed ? 3 : wide}" stroke-linejoin="round"${assumed ? ` stroke-dasharray="${dash}"` : ""}/><text text-anchor="middle" fill="${assumed ? INK : "#111"}"`;
const roundel = (kmh: number, assumed: boolean) => `<svg viewBox="0 0 64 64">${board(assumed, `<circle cx="32" cy="32" r="28"`, "#c4303a", 7, "8 6")} x="32" y="41" font-size="26">${kmh}</text></svg>`;
const triangle = (kmh: number, assumed: boolean) => `<svg viewBox="0 0 72 60">${board(assumed, `<path d="M4 4h64L36 56z"`, "#111", 4, "7 5")} x="36" y="30" font-size="22">${kmh}</text></svg>`;

/** An arrow that climbs or falls, steeper than the track does. */
const incline = (perMille: number) => `<svg viewBox="0 0 40 34" role="img" aria-label="${perMille > 0 ? "up" : perMille ? "down" : "level"}"><path transform="rotate(${perMille && -Math.sign(perMille) * Math.min(35, 9 + Math.abs(perMille))} 20 17)" d="${perMille ? "M3 17h33M27 9l9 8-9 8" : "M5 17h30"}" fill="none" stroke="currentColor" stroke-width="3.5"/></svg>`;

/** The way ahead in the units of its row, whose half is so many metres of climb; what is higher or lower is cut off by the row. The train is a dot that stands still at the left. */
const LINE = { w: 160, h: 36, dot: 5 }, HALF_M = 24;
const lineAhead = ({ line }: SlopeTold) => `M${line.map(([m, climb]) => `${(LINE.dot + (m / AHEAD_M) * (LINE.w - LINE.dot)).toFixed(2)} ${((LINE.h / 2) * (1 - climb / HALF_M)).toFixed(2)}`).join("L")}`;

/** The signal as it stands beside the track. Which lamp is lit shows by its place too. */
function head(g: SignalAhead, nowMs: number): string {
  if (g.aspect === "sight") return `<svg viewBox="0 0 34 34"><rect width="34" height="34" fill="#e8e8e4"/><path d="M6 11l11 11 11-11" fill="none" stroke="#a8202a" stroke-width="6"/></svg>`;
  const given = g.aspect !== "red";
  if (g.order && g.block === "simplified") return `<svg viewBox="0 0 34 34"><rect x="1" y="1" width="32" height="32" fill="${DARK}" stroke="${INK}" stroke-width="2"/><rect fill="${given ? "#fff4e0" : LAMP.red}" ${given ? `x="14" y="5" width="6" height="24"` : `x="5" y="14" width="24" height="6"`}/></svg>`;
  if (g.order) return `<svg viewBox="0 0 34 50"><path d="M8 20a9 9 0 0118 0" fill="none" stroke="${INK}" stroke-width="3"/><rect x="4" y="20" width="26" height="28" rx="5" fill="${DARK}" stroke="${INK}" stroke-width="2"/><circle cx="17" cy="34" r="8" fill="${given ? LAMP.green : UNLIT}"/></svg>`;
  const passable = g.standS !== null, form = headOf(g.kind, g.block, g.cascais, g.bay), n = form.lenses.length, lit = litOf(form, g.aspect, { cascais: g.cascais, passable: g.cascais && passable }, nowMs), tall = 10 + 16 * n, wide = form.round ? tall : 28;
  const lamps = form.lenses.map((lens, i) => lens && `<circle cx="${wide / 2}" cy="${13 + 16 * i}" r="6.5" fill="${!lit.includes(i) ? UNLIT : g.cascais && lens === "yellow" ? ORANGE : LAMP[lens]}"/>`).filter(Boolean).join("");
  const plate = passable ? `<rect x="${wide + 3}" y="${tall - 21}" width="20" height="20" fill="#2a62c4"/>${g.cascais ? "" : `<text x="${wide + 13}" y="${tall - 5}" text-anchor="middle" font-size="17" fill="#fff">P</text>`}` : "";
  return `<svg viewBox="0 0 ${wide + (passable ? 24 : 0)} ${tall}"><rect x="1" y="1" width="${wide - 2}" height="${tall - 2}" rx="${form.japan === "distant" ? 1 : wide / 2 - 1}" fill="${DARK}" stroke="${INK}" stroke-width="2"/>${lamps}${plate}</svg>`;
}

// ── The parts ──────────────────────────────────────────────────────────────
/** A row for something that comes, with a bar as long as it is far. Words of more letters than there is `roomFor` go on two lines. */
function comingRow(label: string, roomFor: number) {
  const icon = make("span", "icon"), word = make("span"), note = make("small"), figure = make("b", "figure"), length = make("i"), row = make("li", "", make("span", "unseen", label), icon, make("span", "word", word, note), figure, length);
  const [name, picture, says, adds, reads] = [named(row), drawn(icon), text(word), text(note), text(figure)], reaches = changes<number>((v) => { length.style.transform = `scaleX(${v})`; });
  return {
    row,
    show(r: Coming, isFirst: boolean, drawing = "") {
      name([r.tone, isFirst ? "first" : "", r.word.length > roomFor ? "long" : ""].join(" "));
      picture(drawing); says(r.word); adds(r.note); reads(r.figure);
      reaches(r.farM === null ? 0 : Math.round(bar(r.farM) * 500) / 500);
    },
  };
}

function column() {
  const clock = make("b"), left = make("span", "left"), stop = comingRow("Next stop", 15), limit = comingRow("Next lower limit", 15), signal = comingRow("Next signal", 11);
  const sign = make("span", "icon"), speed = make("b", "speed"), note = make("small"), notch = make("b", "notch"), now = make("li", "now", make("span", "unseen", "Limit"), sign, make("span", "unseen", "Speed"), speed, make("span", "word", make("span", "", "km/h"), note), make("span", "unseen", "Notch"), notch);
  const lies = make("span", "icon"), steep = make("b"), ahead = make("span", "ahead"), slope = make("li", "slope", make("span", "unseen", "Slope"), lies, steep, ahead);
  ahead.setAttribute("aria-hidden", "true");
  ahead.innerHTML = `<svg viewBox="0 0 ${LINE.w} ${LINE.h}"><path/><circle cx="${LINE.dot}" cy="${LINE.h / 2}" r="4"/></svg>`;
  const list = make("ul", "", make("li", "time", make("span", "unseen", "Time"), clock, left), stop.row, limit.row, signal.row, now, slope);
  const [tells, remains, late, posted, runs, adds, stands, handle, state] = [text(clock), text(left), named(left), drawn(sign), text(speed), text(note), text(notch), named(notch), named(now)], [tilts, reads, known] = [drawn(lies), text(steep), there(ahead)], leads = changes<string>((d) => ahead.querySelector("path")!.setAttribute("d", d));
  return {
    list,
    show({ view, signal: g, slope: s, kmh, notch: n, nowMs }: Look) {
      const due = timeLeft(view), rows = [stopRow(view), limitRow(view), signalRow(g)], nearest = first(rows), { limit: l, limitAhead: a } = view;
      tells(view.clock); remains(due?.text ?? ""); late(due?.late ? "left late" : "left");
      stop.show(rows[0], rows[0] === nearest);
      limit.show(rows[1], rows[1] === nearest, a ? triangle(a.kmh, a.assumed) : "");
      signal.show(rows[2], rows[2] === nearest, g ? head(g, nowMs) : "");
      posted(l ? roundel(l.kmh, l.assumed) : ""); runs(String(Math.round(kmh))); adds(limitNote(l));
      stands(notchName(n)); handle(`notch ${n > 0 ? "power" : n < 0 ? "brake" : "coast"}`); state(`now ${l?.over ? "stop" : l?.warn ? "warn" : ""}`);
      tilts(s ? incline(s.perMille) : ""); reads(slopeRow(s)); known(s !== null);
      if (s) leads(lineAhead(s));
    },
  };
}

/** How far to either side of the stop the guide reaches (m), and the rings that a stop is scored by. */
const REACH_M = 6, RINGS_M = [0.5, 1.5];
function guide() {
  const at = (m: number) => `${50 - (Math.max(-REACH_M, Math.min(REACH_M, m)) / REACH_M) * 47}%`, train = make("span", "train"), band = make("span", "band"), it = make("div", "scale", band, ...RINGS_M.flatMap((m) => [-m, m].map((v) => { const ring = make("span", "ring"); ring.style.top = at(v); return ring; })), make("span", "mark"), train);
  const spans = changes<number>((m) => { band.style.top = at(m); band.style.bottom = at(m); }), stands = changes<string>((v) => { train.style.top = v; }), state = named(it);
  return {
    it,
    show(metres: number, bandM: number, inBand: boolean) { spans(bandM); stands(at(Math.round(metres * 50) / 50)); state(inBand ? "scale in" : "scale"); },
  };
}

function button(key: string, press: () => void) {
  // Reached by its key, not by Tab: Space and Enter are the train's.
  const label = make("span"), el = Object.assign(make("button", "plate", label, make("kbd", "", key.toUpperCase())), { type: "button", tabIndex: -1 });
  el.setAttribute("aria-keyshortcuts", key.toUpperCase());
  el.addEventListener("click", () => { press(); el.blur(); });
  return { el, says: text(label), there: there(el) };
}

export function createHud(host: HTMLElement, about: About, press: (key: string) => void, look: (view: number) => void): Hud {
  const root = make("section"), veil = make("div", "veil"), live = make("p", "unseen"), { list, show: showColumn } = column(), stopAt = guide();
  root.id = "hud";
  root.setAttribute("aria-label", "Driving display");
  root.hidden = true;
  const place = (name: Part) => { const el = make("div", name); el.dataset.part = name; return el; };
  const places: Record<Part, HTMLElement> = { say: place("say"), sheet: place("sheet"), column: place("column"), score: place("score"), guide: place("guide"), corner: place("corner") };
  root.append(veil, live, ...Object.values(places));
  host.append(root);

  // The live region has what is said without the seconds that run in it.
  const saying = make("p"), key = make("kbd"), drains = make("i"), plate = make("div", "", saying, key, drains);
  plate.setAttribute("aria-hidden", "true");
  places.say.append(plate);
  places.column.append(list);
  places.guide.append(stopAt.it);
  const [says, asks, tone, asked, sayThere] = [text(saying), text(key), named(plate), there(key), there(places.say)], left = changes<number>((v) => { drains.style.transform = `scaleX(${v})`; }), drained = there(drains);
  const heard = changes<string>((v) => { live.textContent = v; }), urgent = changes<string>((v) => { live.setAttribute("aria-live", v); });
  const why = make("p"), counts = make("p"), whys = text(why), count = drawn(counts), counted = there(counts), scoreThere = there(places.score), guideThere = there(places.guide), columnThere = there(places.column);
  places.score.append(make("div", "plate", why, counts));

  const pause = button("p", () => press("p")), credit = button("i", () => press("i")), sound = button("m", () => press("m")), silent = make("p", "plate", "Press any key for sound"), film = button("f", () => press("f")), card = button("t", () => press("t")), keys = button("k", () => press("k")), settings = button("s", () => press("s")), display = button("v", () => press("v"));
  const views = make("div", "views plate"), viewsThere = there(views), silentThere = there(silent);
  views.setAttribute("role", "group");
  views.setAttribute("aria-label", "View");
  card.says("Timetable"); keys.says("Keys"); sound.says("Sound is off"); settings.says("Settings"); display.says("Show the display");
  places.corner.append(pause.el, credit.el, silent, sound.el, film.el, card.el, keys.el, settings.el, display.el, views);
  const offer = changes<readonly string[]>((names) => views.replaceChildren(...names.map((name, i) => { const b = Object.assign(make("button", "", name), { type: "button", tabIndex: -1 }); b.addEventListener("click", () => { look(i); b.blur(); }); return b; }), make("kbd", "", "C")));
  const choose = changes<number>((now) => views.querySelectorAll("button").forEach((b, i) => b.setAttribute("aria-pressed", String(i === now))));

  let sheet: Sheet | null = null, shown: Sheet | null = null, stops: Card | null = null, fitted: Held | null = null;
  let pointedMs = 0, changedMs = 0, beganMs: number | null = null, nowMs = 0, lastView: number | null = null, over = false, wasHidden = false;
  addEventListener("resize", () => { fitted = null; });
  // A tap moves nothing. On one of the buttons it brings up no others: they would push it away from under the finger.
  const pointsAt = (e: PointerEvent) => { if (e.pointerType === "mouse" || !places.corner.contains(e.target as Node)) pointedMs = nowMs + POINTED_MS; };
  addEventListener("pointermove", pointsAt);
  addEventListener("pointerdown", pointsAt);
  places.corner.addEventListener("pointerenter", (e) => { over = e.pointerType === "mouse"; });
  places.corner.addEventListener("pointerleave", () => { over = false; });

  function fit({ panel, paper }: Held) {
    if (fitted?.panel === panel && fitted.paper === paper) return;
    fitted = { panel, paper };
    const { picture, parts, rows, unit } = layOut(innerWidth, innerHeight, fitted), put = (el: HTMLElement, r: Rect) => Object.assign(el.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
    put(root, picture);
    root.style.setProperty("--u", `${unit}px`);
    for (const [name, r] of Object.entries(parts)) if (r) put(places[name as Part], r);
    places.sheet.classList.toggle("unseen", !parts.sheet);          // the card is read off the desk, and by a screen reader off this
    ([...list.children] as HTMLElement[]).forEach((row, i) => put(row, rows[i]));
  }

  const elsewhere = button("g", () => press("g"));
  elsewhere.says("Go on from another stop");
  const written = make("div", "inside"), title = (words: string) => make("h2", "", words);
  places.sheet.append(written);
  function fill(what: Sheet, { view }: Look) {
    const keyList = () => make("dl", "", ...KEYS.map(([k, does]) => make("div", "", make("dt", "", make("kbd", "", k)), make("dd", "", does))));
    if (what === "timetable") written.innerHTML = stops ? render(stops) : "";
    else if (what === "about") written.replaceChildren(title(about.title), ...about.assumed().map((line) => make("p", "", line)), make("footer", "", ...about.credits().map((line) => make("p", "", ...linked(line)))));
    else if (what === "keys") written.replaceChildren(title("Keys"), keyList());
    else if (what === "paused") written.replaceChildren(title("Paused"), ...(about.goesOn ? [elsewhere.el] : []), make("p", "", about.title), make("p", "", `Score so far ${Math.round(view.score)}`), keyList());
    written.className = `inside ${what}`;
    const here = written.querySelector<HTMLElement>(".here");
    places.sheet.scrollTop = here ? here.offsetTop - places.sheet.clientHeight / 2 : 0;
  }
  function showSheet(now: Look, around: Around) {
    const what = sheet ?? (now.paused ? "paused" : null);
    if (what !== shown) {
      shown = what;
      places.sheet.hidden = !what;
      places.sheet.setAttribute("aria-label", what ?? "");
      if (what) fill(what, now);
    }
    if (what === "debug") written.textContent = around.debug().join("\n");
    return what;
  }
  places.sheet.setAttribute("role", "region");
  places.sheet.hidden = true;

  // What is seen from outside can owe more than the drive did at its start.
  const owed = changes<string>((when) => { const whose = when ? about.credits() : []; credit.there(whose.length > 0); if (whose.length) credit.says(inShort(whose)); });
  const dark = changes<number>((v) => { veil.style.opacity = String(v); }), rootThere = there(root);
  return {
    get sheet() { return sheet; },
    toggle(what) { sheet = sheet === what ? null : what; },
    close() { sheet = null; },
    card(now) { stops = now; if (shown === "timetable") shown = null; },
    hide() { rootThere(false); },
    show(now, around) {
      nowMs = now.nowMs;
      beganMs ??= nowMs;
      rootThere(true);
      fit(around);
      const { hidden } = around;
      columnThere(!hidden);
      if (!hidden) showColumn(now);
      if (hidden && !wasHidden) pointedMs = nowMs + POINTED_MS;
      wasHidden = hidden;

      const m = hidden ? whileHidden(now) : message(now);
      sayThere(m !== null);
      if (m) {
        says(m.text); tone(`plate ${m.tone}`); asks(m.key ?? ""); asked(m.key !== undefined);
        drained(m.left !== undefined); left(Math.round((m.left ?? 0) * 200) / 200);
      }
      urgent(m && ["act", "stop"].includes(m.tone) ? "assertive" : "polite");
      heard(m ? `${m.text}${m.key ? `, ${m.key}` : ""}`.replace(/\d+ s\b/, "some seconds") : "");

      const { scored, view: { nextStop: s, bandM } } = now;
      scoreThere(scored !== null && !hidden);
      if (scored) {
        const [from, to] = [scored.from, scored.to].map(Math.round);
        whys(scored.why.join("\n")); count(`Score ${from} → <b>${to}</b>`); counted(from !== to);
      }
      guideThere(!!s?.fine && !hidden);
      if (s?.fine) stopAt.show(s.distanceM, bandM, s.inBand);

      const open = showSheet(now, around);
      if (lastView !== null && lastView !== around.views.now) changedMs = nowMs + CHANGED_MS;
      lastView = around.views.now;
      const starts = nowMs - beganMs < START_MS, pointed = starts || nowMs < pointedMs || over || now.paused, buttons = pointed && !hidden;
      owed(around.outside ? "outside" : starts ? "start" : "");
      silentThere(around.sound === "none yet" && !hidden); sound.there(around.sound === "off" && !hidden);
      film.there(now.other !== null && !hidden);
      if (now.other) film.says(filmKey(now.other));
      pause.there(pointed); pause.says(now.paused ? "Go on" : "Pause");
      card.there(buttons); keys.there(buttons); settings.there(buttons); display.there(pointed && hidden);
      viewsThere(around.views.names.length > 1 && (buttons || (nowMs < changedMs && !hidden)));
      offer(around.views.names); choose(around.views.now);
      dark(Math.max(open === "paused" ? PAUSED : 0, Math.round(around.dip * 50) / 50));
    },
  };
}
