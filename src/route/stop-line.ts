// STOP LINE — the stops of a train as above a carriage door: a dot for each, all as far apart, with one of them to choose. From
// there to the end it is lit. What chooses is `step`, whoever asks for it; a pointer or a finger takes the nearest dot.

import { stepped } from "../shell/choice.ts";
import { attr, need } from "../shell/dom.ts";
import { made } from "../shell/screen.ts";
import { endFrom } from "./booked.ts";

import type { Booked } from "./booked.ts";

/** With more stops than this the dots are smaller. */
const MANY = 25;

interface Opts {
  label: string;
  calls: readonly Booked[];
  /** The one that is chosen at first, and the one that the drive goes to. */
  at: number;
  end: number;
  /** Where the train is, counted in calls. */
  train: number;
  chosen(at: number): void;
}

export function stopLine({ label, calls, at, end, train, chosen }: Opts): { root: HTMLElement; step(by: number): void } {
  const last = calls.length - 1, x = (i: number) => `${(100 * i) / last}%`;
  const root = made(`<div class="stop-line${calls.length > MANY ? " many" : ""}" role="slider" tabindex="0" aria-label="${attr(label)}" aria-valuemin="0" aria-valuemax="${last - 1}">
    <p class="to"></p><div class="rail"><i class="lit"></i>${calls.map((_, i) => `<u style="left: ${x(i)}"></u>`).join("")}<i class="train" style="left: ${x(train)}"></i></div><p class="from-here"></p></div>`);
  const rail = need(".rail", root), lit = need(".lit", root), dots = [...rail.querySelectorAll("u")];
  /** A label stands as far along its line as its dot, so that it never leaves it. */
  function name(where: HTMLElement, i: number, time: string) {
    where.innerHTML = `<b>${attr(calls[i].name)}</b> ${time}`;
    where.style.setProperty("--x", x(i));
  }
  function choose(i: number) {
    at = i;
    const to = endFrom(at, end, last);
    dots.forEach((dot, k) => { dot.className = k === at ? "on" : k === to ? "end" : k > at && k < to ? "in" : ""; });
    Object.assign(lit.style, { left: x(at), width: x(to - at) });
    name(need(".from-here", root), at, calls[at].dep!);
    name(need(".to", root), to, calls[to].arr!);
    root.setAttribute("aria-valuenow", String(at));
    root.setAttribute("aria-valuetext", `${calls[at].name} ${calls[at].dep}, to ${calls[to].name} ${calls[to].arr}`);
    chosen(at);
  }
  const step = (by: number) => { const to = stepped(last, at, by); if (to !== at) choose(to); };
  function nearest(e: PointerEvent) {
    const { left, width } = rail.getBoundingClientRect();
    step(Math.round(((e.clientX - left) / width) * last) - at);
  }
  rail.onpointerdown = (e) => {
    if (!e.isPrimary || e.button) return;
    rail.setPointerCapture(e.pointerId);
    e.preventDefault();
    root.focus({ preventScroll: true });
    nearest(e);
  };
  rail.onpointermove = (e) => { if (rail.hasPointerCapture(e.pointerId)) nearest(e); };
  choose(at);
  return { root, step };
}
