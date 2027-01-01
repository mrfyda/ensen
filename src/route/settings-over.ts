import { need } from "../shell/dom.ts";
import { deedOf, SAID } from "../shell/keys.ts";
import { made } from "../shell/screen.ts";
import { settingsSheet } from "../shell/settings-sheet.ts";
import { toggleSound } from "../shell/settings.ts";

import "../shell/shell.css";

/** The settings over a drive that waits. `system`: what its train protection is called, if it has one. */
export function openSettings(system: string | undefined, closed: () => void): void {
  const sheet = settingsSheet(system), root = made(`<div id="menu" class="driving" role="dialog" aria-modal="true" aria-label="Settings">
    <div id="shade"></div><header><h1><b lang="ja">沿線</b> <span>ENSEN</span></h1></header><main id="words"></main>
    <footer><button id="back">Back</button><p id="keys" aria-hidden="true">${SAID.settings}</p></footer></div>`);
  function pressed(e: KeyboardEvent) {
    if (e.metaKey || e.ctrlKey || e.altKey || (["Enter", " "].includes(e.key) && e.target === need("#back", root))) return;
    const deed = deedOf("settings", e.key);
    if (!deed) return;
    e.preventDefault();
    if (deed === "leave") close(); else if (deed === "music") toggleSound(); else sheet.does(deed);
  }
  function close() {
    removeEventListener("keydown", pressed);
    document.documentElement.classList.remove("setting");
    sheet.leave();
    root.remove();
    closed();
  }
  need("#words", root).append(sheet.root);
  need("#back", root).onclick = close;
  addEventListener("keydown", pressed);
  document.documentElement.classList.add("setting");
  document.body.append(root);
  need("[role=listbox]", root).focus({ preventScroll: true });
}
