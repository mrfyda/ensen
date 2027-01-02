// PROTOTYPE (variant.ts), variant C. A line like the one above a carriage door: a dot for each stop, all as far apart; the
// stretch lit, its ends named with their times. One strip for Drive, Cab rides and the pause.

import { attr, need } from "../dom.ts";
import { made } from "../screen.ts";
import { wayBetween } from "../stretch.ts";

import type { Booked, End } from "../stretch.ts";

interface Opts {
  calls: readonly Booked[];
  at: number;
  to: number;
  ends: readonly End[];
  /** Before the time and the distance. */
  says?: string;
  /** How far the train has come (m). */
  train?: number;
  changed(at: number, to: number): void;
}

export function strip(o: Opts) {
  const { calls, ends } = o, n = calls.length, x = (i: number) => (100 * i) / (n - 1);
  const root = made(`<div class="proto-strip${n > 25 ? " many" : ""}"><p class="off"></p><div class="rail"><i class="all"></i><i class="lit"></i>${calls.map((_, i) => `<u style="left:${x(i)}%"></u>`).join("")}${o.train === undefined ? "" : '<em title="The train"></em>'}</div><p class="on"></p><p class="facts">${o.says ? `${o.says}. ` : ""}<span class="way"></span></p></div>`);
  const rail = need(".rail", root), dots = [...root.querySelectorAll<HTMLElement>("u")], off = need(".off", root), on = need(".on", root);
  let { at, to } = o, held: End | null = null, over: number | null = null;
  const reads = (end: End, i: number) => `<b>${attr(calls[i].name)}</b> ${(end === "on" ? calls[i].dep : calls[i].arr) ?? calls[i].dep ?? calls[i].arr}`;
  function put(label: HTMLElement, i: number) { const wide = root.clientWidth, own = label.offsetWidth; label.style.left = `${Math.max(0, Math.min(wide - own, (x(i) / 100) * wide - own / 2))}px`; }
  function draw() {
    dots.forEach((dot, i) => { dot.className = [i >= at && i <= to ? "in" : "", i === at || i === to ? "end" : "", (i === to && ends.includes("off")) || (i === at && ends.includes("on")) ? "grip" : "", i === over ? "over" : ""].join(" "); });
    Object.assign(need(".lit", root).style, { left: `${x(at)}%`, width: `${x(to) - x(at)}%` });
    // What is pointed at stands in place of the end that it would move.
    const moves = over === null ? null : nearer(over), at_ = moves === "on" ? over! : at, to_ = moves === "off" ? over! : to;
    on.innerHTML = reads("on", at_); off.innerHTML = reads("off", to_);
    on.classList.toggle("would", at_ !== at); off.classList.toggle("would", to_ !== to);
    put(on, at_); put(off, to_);
    need(".way", root).textContent = `${wayBetween(calls, at, to)}.`;
  }
  /** The end that a dot would move. */
  const nearer = (i: number): End => (ends.length === 1 ? ends[0] : Math.abs(i - at) < Math.abs(i - to) ? "on" : "off");
  function move(end: End, i: number) {
    const was = [at, to];
    if (end === "on") at = Math.max(0, Math.min(to - 1, i)); else to = Math.max(at + 1, Math.min(n - 1, i));
    draw();
    if (was[0] !== at || was[1] !== to) o.changed(at, to);
  }
  const dotAt = (e: PointerEvent) => { const { left, width } = rail.getBoundingClientRect(); return Math.max(0, Math.min(n - 1, Math.round(((e.clientX - left) / width) * (n - 1)))); };
  rail.onpointerdown = (e) => { rail.setPointerCapture(e.pointerId); const i = dotAt(e); held = nearer(i); over = null; move(held, i); e.preventDefault(); };
  rail.onpointermove = (e) => { const i = dotAt(e); if (held) move(held, i); else if (i !== over) { over = i; draw(); } };
  rail.onpointerup = rail.onpointercancel = () => { held = null; };
  rail.onpointerleave = () => { over = null; draw(); };
  if (o.train !== undefined) {
    const m = o.train, next = Math.max(1, calls.findIndex((c, i) => i > 0 && c.m >= m)), a = calls[next - 1].m, f = (m - a) / (calls[next].m - a || 1);
    need("em", root).style.left = `${x(next - 1 + Math.max(0, Math.min(1, f)))}%`;
  }
  const sized = new ResizeObserver(draw);
  sized.observe(root);
  void document.fonts.ready.then(draw);
  return {
    root,
    by(end: End, by: number) { over = null; move(end, (end === "on" ? at : to) + by); },
    ends: () => ({ at, to }),
  };
}
