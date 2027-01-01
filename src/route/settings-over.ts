import { SAID } from "../shell/keys.ts";
import { settingsSheet } from "../shell/settings-sheet.ts";
import { openOver } from "./over-drive.ts";

import type { Drive } from "../shell/settings-sheet.ts";

/** The settings over a drive that waits. */
export function openSettings(drive: Drive, closed: () => void): void {
  const sheet = settingsSheet(drive);
  openOver({ label: "Settings", keys: SAID.settings, sheet: sheet.root, does: sheet.does, closed() { sheet.leave(); drive.hears(false); closed(); } });
}
