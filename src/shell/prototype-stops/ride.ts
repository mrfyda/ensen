// PROTOTYPE (variant.ts). One filmed ride, and a stretch of it, by three designs.

import { routeHref } from "../../content/hrefs.ts";
import { hashOf } from "../addresses.ts";
import { wayOf } from "../board.ts";
import { attr, need } from "../dom.ts";
import { made } from "../screen.ts";
import { wayBetween } from "../stretch.ts";
import { means, stationField } from "./field.ts";
import { strip } from "./strip.ts";
import { variant } from "./variant.ts";

import type { Ride } from "../rides.ts";
import type { Menu, Screen } from "../screen.ts";

export function rideBy(menu: Menu, r: Ride, part: { at: number; to: number }, step: (by: 1 | -1) => void): Screen {
  const v = variant(), last = r.calls.length - 1, whole = `${r.from} – ${r.to}`;
  let { at, to } = part;
  const root = made(`<section class="column proto-keys" tabindex="-1" aria-label="Cab rides"><p class="from">${attr(r.country)}</p>${v === "A" ? "" : `<h2>${attr(whole)}</h2>`}
    <p class="facts"></p><p class="small">${attr(r.line)}. ${attr(r.unit)}. ${attr(r.light)}. Filmed by <a href="${attr(r.url)}" rel="external noopener" target="_blank">${attr(r.by)}</a>.</p>
    <p class="go"><button class="start">Start driving</button></p></section>`), facts = need(".facts", root), ends = () => [r.calls[at].name, r.calls[to].name] as const, isPart = () => at > 0 || to < last, address = (): ["cab-rides", ...string[]] => ["cab-rides", r.id, ...(isPart() ? ends() : [])];
  const line = v === "C" ? strip({ calls: r.calls, at, to, ends: ["on", "off"], changed(a, b) { [at, to] = [a, b]; light(); } }) : null;
  if (line) facts.replaceWith(line.root);
  const fields = v === "A" ? [
    stationField({ label: "From", value: ends()[0], options: (typed) => r.calls.slice(0, to).map((c) => ({ name: c.name, note: c.dep! })).filter((c) => means(typed, c.name)), picked: (c) => set(r.calls.findIndex((d) => d.name === c.name), to), asking }),
    stationField({ label: "To", value: ends()[1], options: (typed) => r.calls.slice(at + 1).map((c) => ({ name: c.name, note: c.arr! })).filter((c) => means(typed, c.name)), picked: (c) => set(at, r.calls.findIndex((d) => d.name === c.name)), asking }),
  ] : [];
  let aiming = 0, aims = 1;
  if (fields.length) { root.classList.add("proto-two"); facts.before(...fields.flatMap((f) => [f.root, f.list])); fields.forEach((f, i) => { f.input.addEventListener("focus", () => { aims = i; }); f.input.addEventListener("keydown", (e) => { if (e.key === "Escape") root.focus(); }); }); }
  function asking(on: boolean) { root.classList.toggle("asking", on); aiming = on ? Infinity : performance.now() + 400; if (!on) setTimeout(() => { if (document.activeElement === document.body) root.focus(); }); }
  function set(a: number, b: number) {
    if (a < 0 || b > last || a >= b) return;
    [at, to] = [a, b];
    say(); light();
  }
  function say() {
    fields.forEach((f, i) => f.set(ends()[i]));
    if (!line) facts.innerHTML = `${v === "B" && isPart() ? `<b>${attr(ends().join(" – "))}</b>: ` : ""}${isPart() ? wayBetween(r.calls, at, to) : wayOf(r.minutes * 60, r.km * 1000, r.stops)}.`;
  }
  const station = (call: number) => r.stations.findIndex((s) => s.name === r.calls[call].name), call = (i: number) => r.calls.findIndex((c) => c.name === r.stations[i]?.name);
  function light() {
    const names = ends();
    menu.map?.show({ film: r.id, stops: r.stations.map((s) => ({ ...s, end: names.includes(s.name) })), part: [station(at), station(to)], ...(v === "B" && { grips: r.calls.map((_, i) => station(i)) }) });
    menu.stay(...address());
  }
  function begin() {
    light();
    const back = hashOf(...address()), [from, end] = ends();
    menu.ride({ href: routeHref(r.id, { from: at ? from : null, to: to < last ? end : null, back }), back: `index.html#${back}`, coming: { ...r.coming, title: `${from} – ${end}` }, film: true });
  }
  const move = (end: "on" | "off", by: number) => { if (line) line.by(end, by); else if (end === "on") set(at + by, to); else set(at, to + by); };
  need(".start", root).onclick = begin;
  say();
  return {
    root, mapped: true, where: "", up: ["cab-rides"],
    keys: v === "A" ? "↑ ↓ ride   space where to   enter drive   esc back" : "↑ ↓ ride   ← → where to get on   − + where to get off   enter drive   esc back",
    does(deed) {
      if (deed === "next") step(1);
      if (deed === "before") step(-1);
      if (deed === "open") begin();
      if (deed === "to") fields[1]?.input.focus();
      if (v === "A") return;
      if (deed === "later") move("on", 1);
      if (deed === "earlier") move("on", -1);
      if (deed === "more") move("off", 1);
      if (deed === "part") move("off", -1);
    },
    behindReady() {
      if (!menu.map) return;
      menu.map.onGrip = (end, i) => { if (end === "at") set(call(i), to); else set(at, call(i)); };
      menu.map.onPick = (id) => {
        const i = call(Number(id));
        if (i < 0 || (v === "A" && performance.now() > aiming)) return;
        const on = v === "A" ? aims === 0 : Math.abs(i - at) < Math.abs(i - to);
        if (on) set(i, to); else set(at, i);
      };
      light();
    },
  };
}
