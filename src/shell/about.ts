// ABOUT — what the game is, the keys of the cab, what is assumed, and whose data and
// pictures are seen. Opened from the first screen.

import FONTS from "../../assets/fonts/credits.json";
import MAP from "../../assets/map/credits.json";
import { COUNTRIES } from "../content/countries.ts";
import { fetchJson } from "../content/fetch-json.ts";
import { networkTrack } from "../content/network-files.ts";
import { builtCredits } from "../route/built-world.ts";
import { SURFACE_CREDIT } from "../route/surface-credits.ts";
import { need } from "./dom.ts";
import { loadRailway } from "./railway.ts";
import { made } from "./screen.ts";
import { BUILT, versionLine } from "./version.ts";

import type { Scenery } from "../../schemas/types.js";

const KEYS: [key: string, does: string][] = [
  ["↑ ↓", "power and brake"], ["space", "coast"], ["enter", "answers what the service or the train asks"], ["H", "horn"], ["C", "the next view of the train"], ["T", "timetable"],
  ["V", "the display off and on"], ["S", "settings"], ["P", "pause"], ["M", "sound off and on"], ["R", "from the start again"], ["I", "about the drive: what is assumed, and whose data it is"], ["K", "all keys"], ["esc", "closes what is open, or ends the drive: it asks first"],
];
/** Whose the world is that stands behind the words: what the network and the land themselves say, or the least there is to say where they do not come. */
async function worldCredits(): Promise<string[]> {
  const land = fetchJson<Scenery>("scenery/index.json").then(({ source }) => source, () => null);
  try { return builtCredits((await networkTrack()).index, await land); }
  catch { return ["Track, houses and roads: © OpenStreetMap contributors (ODbL 1.0)", SURFACE_CREDIT]; }
}
/** Whose the timetables are that can be read. */
const timetables = () => Promise.all(COUNTRIES.map((c) => loadRailway(c).then(({ timetable }) => [timetable.credits], () => []))).then((all) => all.flat());
const said = (credits: typeof MAP) => credits.map((c) => `${c.used}: <a href="${c.link}" rel="external noopener" target="_blank">${c.title}</a>, ${c.by.join(", ")} (${c.licence})`);

export function about(): void {
  const box = made(`<dialog class="about" aria-labelledby="about-title">
    <h2 id="about-title"><span lang="ja">沿線</span> Along the line</h2>
    <p>Any passenger train of the published timetable, over the real track, in the train that runs it and against the railway's own times. The land is built from open maps and surveys; what stands beside the line is where it is, and looks as it is likely to. Where trains are goes by the timetable: the game has no live positions.</p>
    <p>The cab rides are films of real ones, and go as fast as you drive.</p>
    <h3>In the cab</h3>
    <dl>${KEYS.map(([key, does]) => `<div><dt><kbd>${key}</kbd></dt><dd>${does}</dd></div>`).join("")}</dl>
    <h3>Whose work it is</h3>
    <ul></ul>
    <p>Every drive names the sources of its own land and film.</p>
    <p class="version">${versionLine(BUILT)}</p>
    <button class="start" autofocus>Close</button>
  </dialog>`) as HTMLDialogElement;
  void Promise.all([timetables(), worldCredits()]).then(([times, world]) => { need("ul", box).innerHTML = [...times, ...world, ...said(MAP), ...said(FONTS)].map((line) => `<li>${line.charAt(0).toUpperCase()}${line.slice(1)}</li>`).join(""); });
  need("#menu").append(box);
  need<HTMLButtonElement>("button", box).onclick = () => box.close();
  box.onclick = (e) => { if (e.target === box) box.close(); };
  box.onclose = () => box.remove();
  box.showModal();
  box.scrollTop = 0;      // Close has the keys, and is at the foot
}
