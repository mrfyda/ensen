// THE SERVICE DEBRIEF — how a drive went, as one of the menu's screens, with the menu's own frame, column and list
// (src/shell/): the result, what is left of each axis over its own column of the stations, and what to say of the chosen one.
// Behind it the train stands at its last platform, from where Home would look at it; or if it cannot be seen there, nothing.

import { reckon } from "../engine/losses.ts";
import { countryOf } from "../content/countries.ts";
import { attr, need } from "../shell/dom.ts";
import { List } from "../shell/list.ts";
import { poseOf } from "../shell/looks.ts";
import { loadRailway } from "../shell/railway.ts";
import { made } from "../shell/screen.ts";
import { Vantage } from "../shell/vantage.ts";
import { inShort, linked } from "./credit-links.ts";
import { AXIS_LABEL, DEAR, heard, linesOf, span, tellStation, TOLD } from "./debrief-words.ts";
import { whatNow } from "./what-now.ts";

import "../shell/shell.css";
import "./debrief.css";

import type { Scorecard } from "../engine/service-runner.ts";
import type { Frame, Look } from "../shell/looks.ts";
import type { Drive } from "./drive.ts";
import type { OutsideView } from "./outside-view.ts";
import type { Way } from "./what-now.ts";

export interface Debrief {
  /** The train behind the words; false if there is no picture of it. */
  draw(): boolean;
  close(): void;
}
interface Opts {
  card: Scorecard;
  drive: Drive;
  /** The address of the drive. */
  params: URLSearchParams;
  /** The built world with the train in it, if there is one, and where that stands. */
  outside: OutsideView | null;
  posM: number;
  again(): void;
}

/** So long the screen waits to know what leaves next, so that nothing on it moves (ms). */
const WAITS_MS = 700;
/** More of the train than this behind something is no picture of it. */
const LOST = 0.4;
/** What the header and the edges take, in shares of the window. */
const HEADER = 0.07, MARGIN = 0.03;
/** As markup, with no figure parted from its unit. */
const text = (s: string) => attr(s).replace(/(\d) (?=(s|min|m|cm|km|km\/h)\b)/g, "$1\u00a0");

export async function openDebrief(o: Opts): Promise<Debrief> {
  const next = Promise.race([whereNext(o).catch((err: unknown) => { console.error("what leaves here next:", err); return null; }), new Promise<null>((done) => setTimeout(done, WAITS_MS, null))]);
  return show(o, await next);
}

async function whereNext({ card, params }: Opts) {
  if (!params.has("service")) return null;
  const end = card.stations.at(-1)!;
  return whatNow(await loadRailway(countryOf(params.get("country"))), Number(params.get("service")), params.get("date")!, end.name, end.arr?.deltaS ?? 0);
}

function show({ card, drive, params, outside, posM, again }: Opts, next: { on: Way | null; others: Way } | null): Debrief {
  const it = reckon(card), lines = linesOf(card, it), end = card.stations.at(-1)!, [category, number] = (card.service.name ?? "").split(" "), called = countryOf(params.get("country")).categories[category]?.name;
  const others = next?.others ?? (drive.film ? { word: "Another ride", href: "index.html#cab-rides" } : { word: "Another train", href: "index.html#drive" }), credits = drive.credits();
  const root = made(`<div id="menu" class="debrief" role="dialog" aria-modal="true" aria-label="Service debrief">
    <div id="behind"></div><div id="shade"></div>
    <header><h1><b lang="ja">沿線</b> <span>ENSEN</span></h1><p id="where"><b>${end.arr?.actualClock ?? ""}</b> ${attr(end.name)}</p></header>
    <main id="words"><section class="column">
      <div class="top">
        <div class="result"><h2 aria-label="Grade ${card.grade}, ${card.total.toFixed(1)} points of 100"><b>${card.grade}</b> ${card.total.toFixed(1)}</h2>
          <p class="facts"><b>${attr(called ? `${called} ${number}` : card.service.name ?? "")}</b> ${attr(card.service.from ?? "")} to ${attr(card.service.to ?? "")}</p></div>
        <dl>${it.axes.map(({ axis, won, most }) => `<div style="--won:${((100 * won) / most).toFixed(1)}%"><dt>${AXIS_LABEL[axis]}</dt><dd>${won.toFixed(1)} <small>of ${Number(most.toFixed(1))}</small></dd></div>`).join("")}</dl>
      </div>
      <div class="said" aria-live="polite"></div>
      <p class="go">${next?.on ? `<button class="start">${attr(next.on.word)}</button><button class="second again">The same again</button>` : `<button class="start again">The same again</button>`}<button class="second others">${others.word}</button></p>
    </section></main>
    <footer><button id="back" title="${attr(drive.back.label)}">Back</button><button id="about">${attr(inShort(credits))}</button>
      <p id="keys" aria-hidden="true">${attr(["↑ ↓ station", ...(next?.on ? [`enter ${next.on.word.replace(/^D/, "d")}`, "R the same again"] : ["enter the same again"]), `A ${others.word.toLowerCase()}`, "esc back"].join("   "))}</p></footer>
    <dialog class="about" aria-labelledby="about-title"><h2 id="about-title">About this drive</h2>
      ${[...(card.syntheticAnchor ? ["The times are reconstructed: no public path is published."] : []), ...(card.signals?.heldS ? [`Signals kept the train for ${span(card.signals.heldS)}.`] : []), ...drive.notes].map((note) => `<p>${text(note)}</p>`).join("")}
      <h3>Whose work it is</h3><ul></ul><button class="start">Close</button></dialog>
  </div>`);
  const column = need(".column", root), said = need(".said", root), about = need<HTMLDialogElement>("dialog", root);
  need("ul", about).append(...credits.map((credit) => { const li = document.createElement("li"); li.append(...linked(credit)); return li; }));

  // ── The stations ──
  const tell = (i: number) => { const { what, why, clocks } = tellStation(lines[i].station, card, it, drive.train.physics.maxBrake); return `<p class="facts"><b>${text(what)}</b> ${text(why)}</p><p class="small">${text(clocks)}</p>`; };
  const list = new List("Stations", () => { said.innerHTML = tell(list.on); }, () => {}), told = (points: number) => (points >= DEAR ? ` class="dear"` : points >= TOLD ? ` class="told"` : "");
  said.before(list.root);
  list.fill(lines.map((line) => ({ says: heard(line), row: `<time>${line.clock}</time><span class="name">${attr(line.name)}</span>${line.cells.map((cell) => `<span${told(cell.points)}>${text(cell.text)}</span>`).join("")}` })), lines.reduce((most, { lost }, i) => (lost > lines[most].lost ? i : most), 0));

  /** Gives the names as wide a column as the longest of them needs, what is said the room for the longest of that, and the list what is left. */
  function fit() {
    const own = list.root, range = new Range(), em = parseFloat(getComputedStyle(own).fontSize);
    own.style.fontWeight = "700";
    const widest = Math.max(...[...own.querySelectorAll(".name")].map((name) => { range.selectNodeContents(name); return range.getBoundingClientRect().width; }));
    own.style.fontWeight = "";
    root.style.setProperty("--name", `${Math.max(NAME_EM, widest / em + 0.9)}em`);
    said.style.height = "";
    said.style.height = `${Math.max(...lines.map((_, i) => { said.innerHTML = tell(i); return said.scrollHeight; }))}px`;
    said.innerHTML = tell(list.on);
    own.style.maxHeight = "none";
    const row = own.querySelector("li")!.offsetHeight, over = need("header", root).getBoundingClientRect().bottom + 0.35 * row - column.getBoundingClientRect().top;
    const rows = Math.min(lines.length, Math.max(1, Math.floor((own.offsetHeight - over) / row)), innerHeight > innerWidth ? SHORT : Infinity);
    own.style.maxHeight = `${rows * row}px`;
    own.classList.toggle("short", rows === lines.length);
    own.scrollTop = Math.max(0, list.on - Math.floor(rows / 2)) * row;
    const { right, top } = column.getBoundingClientRect();
    root.style.setProperty("--across", `${right}px`);
    root.style.setProperty("--up", `${innerHeight - top}px`);
    look = undefined;
  }

  // ── The train ──
  const vantage = outside && new Vantage(outside);
  /** From where it is looked at; null if it cannot be seen, undefined until that is looked for. */
  let look: Look | null | undefined;
  const frame = (): Frame => {
    const { right, top } = column.getBoundingClientRect(), high = innerHeight > innerWidth;
    return { aspect: innerWidth / innerHeight, free: [high ? MARGIN : right / innerWidth, HEADER, 1 - MARGIN, high ? top / innerHeight : 1 - MARGIN] };
  };
  function find(): Look | null {
    try {
      const found = vantage!.find("drive", { m: posM, about: posM }, frame());
      return found.seen.hidden > LOST ? null : found.look;
    } catch (err) {
      console.error("no picture of the train:", err);
      return null;
    }
  }
  function draw() {
    if (!vantage) return false;
    if (look === undefined) { vantage.forget(); look = find(); root.classList.toggle("seen", look !== null); }
    if (!look) return false;
    const { line } = outside!.stands.world;
    outside!.renderPosed(posM, 0, poseOf({ line, s: line.fromEngine(posM), trainM: outside!.trainM }, look, frame()));
    return true;
  }

  // ── What now ──
  const go = (href: string) => () => { location.href = href; }, leave = go(drive.back.href), repeat = () => { close(); again(); }, tellAbout = () => { if (about.open) about.close(); else about.showModal(); };
  const deeds: Record<string, () => void> = { enter: next?.on ? go(next.on.href) : repeat, r: repeat, a: go(others.href), i: tellAbout, escape: leave, arrowdown: () => list.step(1), arrowup: () => list.step(-1) };
  if (next?.on) need(".start", column).onclick = deeds.enter;
  need(".again", column).onclick = repeat;
  need(".others", column).onclick = deeds.a;
  need("#back", root).onclick = leave;
  need("#about", root).onclick = need(".start", about).onclick = tellAbout;
  function pressed(e: KeyboardEvent) {
    const key = e.key.toLowerCase(), at = e.target as HTMLElement;
    if (e.metaKey || e.ctrlKey || e.altKey || (about.open && key !== "i") || (key === "enter" && at.matches("a, button")) || !Object.hasOwn(deeds, key)) return;
    e.preventDefault();
    deeds[key]();
  }
  function close() {
    removeEventListener("keydown", pressed);
    removeEventListener("resize", fit);
    document.documentElement.classList.remove("debriefed");
    root.remove();
  }
  addEventListener("keydown", pressed);
  addEventListener("resize", fit);
  document.documentElement.classList.add("debriefed");
  document.body.append(root);
  fit();
  // The names are measured in the game's own type.
  void document.fonts.ready.then(() => { if (root.isConnected) fit(); });
  list.root.focus({ preventScroll: true });
  return { draw, close };
}
/** No narrower is the column of names, for the result to stand over it; and no more rows are shown where the train stands over the words. */
const NAME_EM = 9.1, SHORT = 6;
