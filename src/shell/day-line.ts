// DAY LINE — the day as a line, by how many trains are on their way over it, to be at another
// hour of it.

import { lisbonDate, lisbonTime } from "../content/timetable.ts";
import { lisbonClock } from "./board.ts";
import { need } from "./dom.ts";
import { countOver } from "./out.ts";
import { made } from "./screen.ts";

import type { TrainWithCalls } from "./board.ts";

const MINUTE = 60_000, STEP_MIN = 10, MINUTES = 1440, HOURS = [6, 12, 18];

export interface DayLine { root: HTMLElement; tick(): void }

/** `real`: now. `at`: the moment that is looked at. `goes`: to another. */
export function dayLine(trains: TrainWithCalls[], { real, at, goes }: { real(): number; at(): number; goes(ms: number): void }): DayLine {
  const begins = lisbonTime(lisbonDate(new Date(real())), "00:00").getTime(), counts = countOver(trains, begins, STEP_MIN * MINUTE, MINUTES / STEP_MIN), most = Math.max(1, ...counts);
  const root = made(`<div class="day-line">
    <p><label for="hour">Another hour of the day</label> <button hidden>Back to now</button></p>
    <div class="over">
      <svg viewBox="0 0 ${counts.length - 1} 1" preserveAspectRatio="none" aria-hidden="true"><path d="M0 1${counts.map((n, i) => `L${i} ${(1 - n / most).toFixed(3)}`).join("")}L${counts.length - 1} 1z"/></svg>
      <i></i><input id="hour" type="range" min="0" max="${MINUTES - 1}">
    </div>
    <p class="hours" aria-hidden="true">${HOURS.map((h) => `<span style="left:${(h / 24) * 100}%">${String(h).padStart(2, "0")}:00</span>`).join("")}</p>
  </div>`), input = need<HTMLInputElement>("input", root), now = need("button", root), mark = need("i", root), minute = (ms: number) => Math.max(0, Math.min(MINUTES - 1, Math.round((ms - begins) / MINUTE)));
  input.oninput = () => goes(begins + input.valueAsNumber * MINUTE);
  // The keys are the screen's again.
  input.onpointerup = () => input.blur();
  now.onclick = () => goes(real());
  function tick() {
    input.value = String(minute(at()));
    input.setAttribute("aria-valuetext", lisbonClock(new Date(at())).hm);
    mark.style.left = `${(minute(real()) / (MINUTES - 1)) * 100}%`;
    now.hidden = Math.abs(at() - real()) < MINUTE;
  }
  return { root, tick };
}
