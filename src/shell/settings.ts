import type { Procedure } from "../engine/service-runner.ts";

interface Kept { volume: number; display: boolean; automatic: Set<Procedure> }

const KEPT = "ensen-settings", PROCEDURES: readonly Procedure[] = ["protection", "vigilance"];
export const LOUDEST = 10;

const kept = read(), heard = new Set<() => void>();
let silent = false, before = kept.volume || LOUDEST;

export const settings = {
  /** 0 to LOUDEST. */
  get volume() { return silent ? 0 : kept.volume; },
  /** What every sound is multiplied by. */
  get gain() { return (this.volume / LOUDEST) ** 2; },
  get display() { return kept.display; },
  /** What the game does in the Player's place. */
  automatic: kept.automatic as ReadonlySet<Procedure>,
};

function read(): Kept {
  let entry: Partial<Record<keyof Kept, unknown>> = {};
  try { entry = Object(JSON.parse(localStorage.getItem(KEPT) ?? "{}")); } catch { /* as if there were none */ }
  const { volume, display, automatic } = entry;
  return {
    volume: typeof volume === "number" && Number.isInteger(volume) && volume >= 0 && volume <= LOUDEST ? volume : LOUDEST,
    display: display !== false,
    automatic: new Set(PROCEDURES.filter((p) => Array.isArray(automatic) && automatic.includes(p))),
  };
}
function changed() {
  localStorage.setItem(KEPT, JSON.stringify({ ...kept, automatic: [...kept.automatic] }));
  for (const hear of heard) hear();
}

export function setVolume(to: number): void {
  silent = false;
  kept.volume = Math.max(0, Math.min(LOUDEST, to));
  before = kept.volume || before;
  changed();
}
/** Off and on, for this visit. */
export function toggleSound(): void {
  if (!settings.volume) { setVolume(before); return; }
  silent = true;
  changed();
}
export function setDisplay(to: boolean): void { kept.display = to; changed(); }
export function setAutomatic(procedure: Procedure, to: boolean): void { if (to) kept.automatic.add(procedure); else kept.automatic.delete(procedure); changed(); }

/** Hears of every change, until what this returns is called. */
export function onSet(hear: () => void): () => void { heard.add(hear); return () => { heard.delete(hear); }; }
