// route.html?service=<number>&date=<date>: a train of the timetable. Its track and
// times are put together as they will be driven; there is no world to see around it
// yet, so the page says that instead.

import { MissingFile, fetchJson } from "../content/fetch-json.ts";
import { networkSources } from "../content/network-files.ts";
import { loadTimetable } from "../content/timetable.ts";
import { timetabledService } from "../content/timetabled-service.ts";
import { dayName, isDate } from "../shell/board.ts";

import type { TimetabledService } from "../content/timetabled-service.ts";
import type { Train } from "../content/trains.ts";

const NOT_YET = "This train cannot be driven yet.";

/** Takes the page over. */
export async function showTimetabled(params: URLSearchParams, status: HTMLElement): Promise<void> {
  const number = Number(params.get("service")), date = params.get("date") ?? "", from = params.get("from"), to = params.get("to");
  const back = `index.html#train/${number}/${date}`;
  addEventListener("keydown", (e) => { if (e.key === "Escape") document.querySelector<HTMLElement>("#way-back")?.click(); });
  document.title = `Train ${number} · 沿線 ENSEN`;
  status.classList.add("not-yet");
  status.textContent = "Looking up the train…";
  try {
    if (!Number.isInteger(number) || !isDate(date)) {
      throw new Error("The address needs a train and a date, as in route.html?service=19229&date=2026-12-28.");
    }
    const service = await timetabledService(await networkSources(await loadTimetable()), number, date);
    if (!service) throw new Error(`The timetable has no train ${number} on ${dayName(date, true)}.`);
    const calls = service.runs.flatMap((r, i) => r.calls.slice(i && 1));
    const train = `${service.category} ${number}`, stretch = `${from ?? calls[0].station.name} → ${to ?? calls.at(-1)!.station.name}`;
    document.title = `${train} — ${stretch} · 沿線 ENSEN`;
    say(status, NOT_YET, [
      `${train}, ${stretch}, ${dayName(date, true)}, with ${service.coupledUnits === 1 ? "a" : `${service.coupledUnits}`} ${service.unit.name}.`,
      "Its track, stops, times and speed limits are ready. What you would see from the cab is still being built.",
    ], back, await previewOf(service));
  } catch (err) {
    const missing = err instanceof MissingFile;
    if (!missing) console.error(err);
    say(status, NOT_YET, [missing ? `${err.message}, and this train needs it.` : err instanceof Error ? err.message : String(err)], back, null);
  }
}

/** Lines exported from the network, with times of their own, for as long as they are the only way to see one. */
async function previewOf(service: TimetabledService<Train>): Promise<string | null> {
  if (!import.meta.env.DEV) return null;
  const line = `line-net-${service.path.replace(/-\d+$/, "")}`;         // -2 and on are other ways of calling along the same line
  try {
    await fetchJson(`prototype-lines/${line}/meta.json`);
  } catch {
    return null;
  }
  return `route.html?route=${line}&variant=built&train=${service.train}`;
}

function say(status: HTMLElement, title: string, lines: string[], back: string, preview: string | null): void {
  const box = document.createElement("div"), h1 = document.createElement("h1");
  h1.textContent = title;
  box.append(h1, ...lines.map((text) => Object.assign(document.createElement("p"), { textContent: text })));
  const link = (href: string, text: string) => Object.assign(document.createElement("a"), { href, textContent: text });
  const home = Object.assign(link(back, "Back to the train"), { id: "way-back" });
  // The page the Player came from still knows the board and the stretch they chose.
  if (document.referrer.startsWith(location.origin)) home.addEventListener("click", (e) => { e.preventDefault(); history.back(); });
  if (preview) {
    const p = document.createElement("p");
    p.append(link(preview, "Drive a preview of this line"), ". It is an early build. Its stops and times are simulated, not CP’s.");
    box.append(p);
  }
  const p = document.createElement("p");
  p.append(home, " (esc)");
  box.append(p);
  status.replaceChildren(box);
  home.focus();
}
