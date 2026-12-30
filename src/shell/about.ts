// ABOUT — what the game is, the keys of the cab, what is assumed, and whose data and
// pictures are seen. Opened from the first screen.

import FONTS from "../../assets/fonts/credits.json";
import MAP from "../../assets/map/credits.json";
import { SURFACE_CREDIT } from "../route/surface-credits.ts";
import { need } from "./dom.ts";
import { made } from "./screen.ts";

const KEYS: [key: string, does: string][] = [
  ["↑ ↓", "power and brake"], ["space", "coast"], ["enter", "answers what the service or the train asks"], ["H", "horn"], ["C", "the next view of the train"], ["T", "timetable"],
  ["P", "pause"], ["M", "sound off and on"], ["R", "from the start again"], ["I", "about the drive: what is assumed, and whose data it is"], ["K", "all keys"], ["esc", "back to the menu"],
];
const said = (credits: typeof MAP) => credits.map((c) => `${c.used}: <a href="${c.link}" rel="external noopener" target="_blank">${c.title}</a>, ${c.by.join(", ")} (${c.licence})`);

export function about(timetable: string | null): void {
  const box = made(`<dialog class="about" aria-labelledby="about-title">
    <h2 id="about-title"><span lang="ja">沿線</span> Along the line</h2>
    <p>Any passenger train of the published timetable, over the real track, in the train that runs it and against the railway's own times. The land is built from open maps and surveys; what stands beside the line is where it is, and looks as it is likely to. Where trains are is told by the timetable: nobody publishes where they really are.</p>
    <p>The cab rides are films of real ones, and go as fast as you drive.</p>
    <h3>In the cab</h3>
    <dl>${KEYS.map(([key, does]) => `<div><dt><kbd>${key}</kbd></dt><dd>${does}</dd></div>`).join("")}</dl>
    <h3>Whose work it is</h3>
    <ul>${[...(timetable ? [timetable] : []), "Track, houses and roads: © OpenStreetMap contributors (ODbL 1.0)", ...said(MAP), SURFACE_CREDIT, ...said(FONTS)].map((line) => `<li>${line.charAt(0).toUpperCase()}${line.slice(1)}</li>`).join("")}</ul>
    <p>Every drive names the sources of its own land and film.</p>
    <button class="start">Close</button>
  </dialog>`) as HTMLDialogElement;
  need("#menu").append(box);
  need<HTMLButtonElement>("button", box).onclick = () => box.close();
  box.onclick = (e) => { if (e.target === box) box.close(); };
  box.onclose = () => box.remove();
  box.showModal();
}
