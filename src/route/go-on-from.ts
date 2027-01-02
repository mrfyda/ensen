// GO ON FROM — another stop of the same train, chosen while the drive is paused. The drive that goes on from there is a new
// one, at an address of its own: what was driven before cannot be joined to it, for the way between was not driven.

import { attr, need } from "../shell/dom.ts";
import { SAID_IN } from "../shell/keys.ts";
import { made } from "../shell/screen.ts";
import { endFrom, Stretch, wayBetween } from "../shell/stretch.ts";
import { variant } from "../shell/prototype-stops/variant.ts";
import { pausedBy } from "./prototype-pause.ts";
import { openOver } from "./over-drive.ts";

import type { Drive } from "./drive.ts";

/** `next`: the station that the train stands at or comes to. */
export function openGoOnFrom({ calls, end, onFrom }: Pick<Drive, "calls" | "end" | "onFrom">, next: string, closed: () => void, distanceM = 0): void {
  if (variant() !== "0") { pausedBy({ calls, end, onFrom }, next, distanceM, closed); return; }
  const last = calls.length - 1, here = calls.findIndex((c) => c.name === next), go = () => { location.href = onFrom(stretch.at); };
  const sheet = made(`<section class="column settings elsewhere"><p class="facts" aria-live="polite"></p><p class="small"></p><p class="go"><button class="start">Go on from here</button></p></section>`);
  const stretch = new Stretch({ calls, at: Math.min(last - 1, Math.max(0, here)), to: last, ends: ["on"], changed: say, open: go });
  sheet.prepend(...stretch.parts);
  function say() {
    const { at } = stretch, to = endFrom(at, end, last);
    need(".facts", sheet).innerHTML = `To ${attr(calls[to].name)}: ${wayBetween(calls, at, to)}.`;
    need(".small", sheet).textContent = `The train stands at ${calls[at].name}, shortly before ${calls[at].dep}. The score begins anew.`;
  }
  say();
  need(".start", sheet).onclick = go;
  openOver({ label: "Go on from another stop", keys: SAID_IN.goOn, sheet, does: (deed) => stretch.does(deed), closed });
}
