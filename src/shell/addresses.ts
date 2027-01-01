// ADDRESSES — the menu's screens by what stands after the # in the address. Those of the
// menu before this one lead to where the same is found now.

export const SCREENS = ["home", "drive", "watch", "depot", "cab-rides"] as const;
export type ScreenName = (typeof SCREENS)[number];
export interface Address {
  screen: ScreenName;
  /** drive: a station, and with it a train as number and date, and where one gets off it, or a moment as 2026-12-30T10:20. watch, depot, cab-rides: what is looked at there; of a ride also the names of the stations that a stretch of it goes from and to. */
  parts: string[];
}

export function addressOf(hash: string): Address {
  const [name, ...parts] = hash.replace(/^#/, "").split("/").map(readable);
  switch (name) {
    case "departures": return { screen: "drive", parts };
    case "train": return { screen: "drive", parts: [parts[2] ?? "", ...parts.slice(0, 2)] };
    case "routes": return { screen: "cab-rides", parts: [] };
    case "service": return { screen: "cab-rides", parts: parts.slice(1, 2) };
    default: return SCREENS.includes(name as ScreenName) ? { screen: name as ScreenName, parts } : { screen: "home", parts: [] };
  }
}

/** An address of a hand's making can be anything. */
function readable(part: string): string {
  try { return decodeURIComponent(part); } catch { return part; }
}

export const hashOf = (screen: ScreenName, ...parts: (string | number)[]) => (screen === "home" ? "" : [screen, ...parts.map(encodeURIComponent)].join("/"));
