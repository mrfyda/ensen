// The places that pictures of the game are taken from (pictures.ts, compare.ts), by name, and the lists that a comparison goes through.

import { addressOf } from "./game-page.ts";

export interface Place {
  name: string;
  /** What is opened, as it stands after the server's address. */
  page: string;
  /** Metres from the start, or a station of the train's own. */
  at?: number | string;
  /** One of the game's own views, or a camera held still. The Driver's by itself. */
  view?: "behind" | "ahead" | "curb" | "above" | "driver" | Camera;
  /** How the head is turned in the cab: to the left and up (radians), and how wide it sees (degrees). */
  head?: [yaw: number, pitch: number, fov: number];
  /** The hour outside, for what is seen and not for the trains. That of the drive by itself. */
  moment?: string;
  /** With what the display says over it. Without it only what is drawn in 3D is seen, or the film. */
  display?: boolean;
  doors?: "open" | "shut";
  /** The autopilot drives so many metres first, or all the way to the debrief. */
  drive?: number | "home";
  /** Pressed one after the other, and then what is run in the page; `__ensen` is the drive. */
  keys?: string[];
  run?: string;
  /** In place of one picture so many from the seat, each so many metres on, at a speed (m/s): to look for flicker. */
  passing?: [n: number, stepM: number, velMs: number];
}

/** Metres [ahead, right, up] of the nose and of the rail there. */
export type Spot = [number, number, number];
/** `tail`: from there, not from the nose. */
interface Camera { from: Spot; to: Spot; fov: number; tail?: boolean }
interface Look extends Partial<Camera> { drive: string; at: number }

/** Where the Driver's eyes are, with no cab round them. */
const EYES: Camera = { from: [1, -0.4, 2.5], to: [26, -0.4, -2.4], fov: 58 };

/** The train from beside its cab, as the outside view shows it first, and from the other side. */
const BESIDE: Camera = { from: [9.5, 7.8, 2.3], to: [-4.5, 0, 2], fov: 36 }, ACROSS: Camera = { ...BESIDE, from: [9.5, -7.8, 2.3] };

/** From any place on any drive. */
const VIEWS: Record<string, Camera> = {
  ahead: EYES, right: BESIDE, left: ACROSS, above: { from: [-25, 0, 16], to: [25, 0, 0], fov: 60 },
  onright: { from: [-2, 4.4, 2.7], to: [30, 3.2, 1.6], fov: 60 }, onleft: { from: [-2, -4.4, 2.7], to: [30, -3.2, 1.6], fov: 60 },
  back: { from: [6, 3.6, 3.2], to: [-60, 2, 2], fov: 60 }, backleft: { from: [6, -5, 4], to: [-60, -3, 2], fov: 60 }, high: { from: [-70, 26, 14], to: [-20, 0, 1], fov: 50 },
  closeright: { from: [2, 0, 2.8], to: [16, 12, 4], fov: 26 }, closeleft: { from: [2, 0, 2.8], to: [16, -12, 4], fov: 26 },
  // From beside and below, as one sees a bridge from its valley.
  below: { from: [-34, 30, -9], to: [4, 0, -2.5], fov: 58 }, belowleft: { from: [-34, -30, -9], to: [4, 0, -2.5], fov: 58 }, under: { from: [-14, 6, -7], to: [12, 0, -1.5], fov: 62 },
  toright: { from: [2, 0, 2.6], to: [16, 12, 1], fov: 60 }, toleft: { from: [2, 0, 2.6], to: [16, -12, 1], fov: 60 },
};

/** One train of every type out in the open, by the number of its Service. Where it can be it is one that other places are on too: what is open need not be opened. */
const TYPES: Record<string, string> = {
  "0350": "481/2026-12-28", 450: "583/2026-12-28", 592: "877/2027-03-25", 1400: "993/2026-12-30", 2240: "893/2026-12-28", 2300: "18839/2026-12-30", 2600: "853/2026-12-28", 3150: "19221/2026-12-30",
  3400: "15161/2026-12-28", 3500: "16420/2026-12-28", 4000: "124/2026-12-28", 5600: "513/2026-12-28", 9630: "5107/2026-12-28", kiha: "country=japan&service=427&date=2027-01-12",
};

/** Where each stands for it. At 6 km the line in Japan is in a tunnel. */
const standsAt = (type: string) => (type === "kiha" ? 4000 : 6000);

const LOOKS: Record<string, Look> = {
  ...Object.fromEntries(Object.entries(TYPES).flatMap(([type, drive]): [string, Look][] => [
    [`type-${type}`, { drive, at: standsAt(type), ...BESIDE }],
    [`seat-${type}`, { drive, at: standsAt(type) }],
    [`tail-${type}`, { drive, at: standsAt(type), from: [-11, -6.5, 2.3], to: [2, 0, 2], fov: 36, tail: true }],
    [`flank-${type}`, { drive, at: standsAt(type), from: [type === "0350" ? -2 : -22, 8.5, 2.4], to: [type === "0350" ? -11 : -31, 0, 2.1], fov: 40 }],
  ])),
  "campanha-outside": { drive: "15703/2026-12-14", at: 2653, ...BESIDE },
  "campanha-canopy": { drive: "15703/2026-12-14", at: 2690, from: [-30, 4.4, 2.6], to: [0, 3.4, 2.2], fov: 58 },
  "douro-outside": { drive: "995/2026-12-28", at: 30_000, ...BESIDE },
  "douro-across": { drive: "995/2026-12-28", at: 30_000, ...ACROSS },
  "lisbon-outside": { drive: "16420/2026-12-28", at: 5380, ...BESIDE },
  "cascais-outside": { drive: "19221/2026-12-30", at: 13_000, ...BESIDE },
  "cascais-across": { drive: "19221/2026-12-30", at: 13_000, ...ACROSS },
  "country-outside": { drive: "6400/2026-12-28", at: 26_760, ...BESIDE },
  "campanha-seat": { drive: "15703/2026-12-14", at: 2560 },
  "campanha-platform": { drive: "15703/2026-12-14", at: 2653, from: [14, 4.2, 2.6], to: [34, -1, 0.2], fov: 50 },
  "douro-seat": { drive: "995/2026-12-28", at: 30_000 },
  "douro-ahead": { drive: "995/2026-12-28", at: 30_000, ...EYES },
  "douro-track": { drive: "995/2026-12-28", at: 30_000, from: [5, 2.6, 1.7], to: [9.5, -0.3, -0.2], fov: 46 },
  "douro-stones": { drive: "995/2026-12-28", at: 30_000, from: [3, 3.3, 0.25], to: [7, 1, -0.25], fov: 46 },
  "douro-outline": { drive: "995/2026-12-28", at: 30_000, from: [5, 6.5, 0.1], to: [14, -0.5, -0.2], fov: 40 },
  "pinhao-ahead": { drive: "995/2026-12-28", at: 23_330, ...EYES },
  "river-side": { drive: "993/2026-12-30", at: 30_000, from: [1, 1, 2.6], to: [20, 26, -6], fov: 58 },
  "river-train": { drive: "993/2026-12-30", at: 30_000, from: [9.5, -7.8, 2.3], to: [-14, 40, -4], fov: 36 },
  "sea-side": { drive: "19221/2026-12-30", at: 9000, from: [1, -1, 2.6], to: [24, -26, -1], fov: 58 },
  "river-bridge": { drive: "993/2026-12-30", at: 46_640, from: [8, 14, 4], to: [30, 40, -9], fov: 50 },
  "river-seat": { drive: "993/2026-12-30", at: 11_700 },
  "river-ahead": { drive: "993/2026-12-30", at: 11_700, ...EYES },
  "sea-seat": { drive: "19221/2026-12-30", at: 9000 },
  "shore-river": { drive: "993/2026-12-30", at: 32_000, from: [0, 5, 3], to: [30, 40, -8], fov: 50 },
  "shore-reeds": { drive: "993/2026-12-30", at: 11_780, from: [0, 7, 3], to: [40, 16, -5], fov: 58 },
  "shore-bridge": { drive: "993/2026-12-30", at: 27_780, from: [0, 6, 3], to: [26, 20, -6], fov: 58 },
  "shore-town": { drive: "993/2026-12-30", at: 23_130, from: [0, 6, 3], to: [36, 30, -5], fov: 58 },
  "shore-sea": { drive: "19221/2026-12-30", at: 9000, from: [14, -20, 1], to: [34, -34, -5], fov: 50 },
  "shore-beach": { drive: "19221/2026-12-30", at: 12_000, from: [30, -14, 3], to: [60, -40, -5], fov: 50 },
  "shore-quay": { drive: "19221/2026-12-30", at: 5200, from: [0, -20, 12], to: [60, -90, -6], fov: 50 },
  "shore-stream": { drive: "19221/2026-12-30", at: 15_620, from: [0, -6, 4], to: [24, -16, -5], fov: 58 },
  "lisbon-seat": { drive: "16420/2026-12-28", at: 5380 },
  "lisbon-platform": { drive: "16420/2026-12-28", at: 5502, from: [10, 4.4, 2.6], to: [26, 0.5, 0], fov: 50 },
  "alcantara-seat": { drive: "16420/2026-12-29", at: 0 },
  "alcantara-ahead": { drive: "16420/2026-12-29", at: 0, from: [1, -0.4, 3.6], to: [26, -3, -1], fov: 58 },
  "rossio-ahead": { drive: "18839/2026-12-30", at: 11_013, ...EYES },
  "cascais-seat": { drive: "19221/2026-12-30", at: 23_330 },
  "cascais-ahead": { drive: "19221/2026-12-30", at: 13_000, ...EYES },
  "cascais-platform": { drive: "19221/2026-12-30", at: 23_468, from: [12, 4.2, 2.6], to: [30, 0.6, 0], fov: 50 },
  "cascais-edge": { drive: "19221/2026-12-30", at: 23_468, from: [6, 0.2, 1.7], to: [10, 3, 0.4], fov: 50 },
  "cascais-track": { drive: "19221/2026-12-30", at: 13_000, from: [4, 2.2, 1.5], to: [6.6, 0, -0.2], fov: 46 },
  "country-seat": { drive: "6400/2026-12-28", at: 26_760 },
  "country-platform": { drive: "6400/2026-12-28", at: 26_895, from: [10, 4, 2.4], to: [24, 0, 0], fov: 50 },
  "throat-ahead": { drive: "15703/2026-12-14", at: 2290, ...EYES },
  "tunnel-ahead": { drive: "18839/2026-12-30", at: 2560, ...EYES },
  "mouth-out": { drive: "18839/2026-12-30", at: 2630, ...EYES },
  "mouth-back": { drive: "18839/2026-12-30", at: 2700, from: [10, 2.5, 3], to: [-33, 0, 2], fov: 50 },
  "halt-ahead": { drive: "995/2026-12-28", at: 15_800, ...EYES },
  "halt-platform": { drive: "995/2026-12-28", at: 15_870, from: [6, 4.2, 2.6], to: [22, 0.4, 0], fov: 50 },
  "bridge-ahead": { drive: "995/2026-12-28", at: 46_570, ...EYES },
  "bridge-side": { drive: "995/2026-12-28", at: 46_640, from: [8, 8, 3.2], to: [24, 1, -0.6], fov: 50 },
  "meet-ahead": { drive: "16420/2026-12-28", at: 11_880, ...EYES },
  "meet-coaches": { drive: "16420/2026-12-28", at: 11_960, from: [-66, 13, 2.8], to: [-92, 5, 1.6], fov: 50 },
  "meet-beside": { drive: "16420/2026-12-28", at: 15_300, from: [4, 5, 2.8], to: [-10, 14, 1.4], fov: 50 },
  "meet-far": { drive: "16420/2026-12-28", at: 15_120, from: [1, -3, 4], to: [180, 13, 1], fov: 16 },
  "meet-change": { drive: "16420/2026-12-28", at: 12_000, from: [-20, 17, 3], to: [-125, 4, 1.8], fov: 12 },
  "own-platform": { drive: "6400/2026-12-28", at: 26_895, from: [-12, 6.5, 2.7], to: [-26, 1.4, 1.2], fov: 50 },
  "own-tunnel": { drive: "18839/2026-12-30", at: 2660, from: [12, 6, 2.4], to: [-40, 0, 2], fov: 40 },
  "tunnel-beside": { drive: "18839/2026-12-30", at: 2000, from: [-20, 3.6, 2.4], to: [-34, 0, 1.6], fov: 50 },
  "norte-ahead": { drive: "853/2026-12-28", at: 60_000, ...EYES },
  "norte-mast": { drive: "853/2026-12-28", at: 60_000, from: [3, 0, 2], to: [24, -4.4, 4.2], fov: 34 },
  "cut-norte": { drive: "853/2026-12-28", at: 22_860, ...EYES },
  "cut-porto": { drive: "853/2026-12-28", at: 3420, ...EYES },
  "cut-douro": { drive: "993/2026-12-30", at: 43_650, ...EYES },
  "slope-douro": { drive: "993/2026-12-30", at: 43_690, from: [0, 1, 2.6], to: [18, -9, 1.5], fov: 50 },
  "ferrao-ahead": { drive: "993/2026-12-30", at: 15_800, ...EYES },
  "ferrao-canopy": { drive: "993/2026-12-30", at: 15_860, from: [4, 0, 2.6], to: [40, -5, 3], fov: 50 },
  "mast-cascais": { drive: "19221/2026-12-30", at: 13_000, from: [2, 0, 2.4], to: [30, 3, 4.4], fov: 40 },
  "canopy-cascais": { drive: "19221/2026-12-30", at: 25_181, from: [-60, 4.6, 2.7], to: [-20, 3.6, 2.6], fov: 58 },
  "houses-near": { drive: "16420/2026-12-28", at: 1500, ...EYES },
  "bridge-over": { drive: "16420/2026-12-28", at: 1790, ...EYES },
  "viana-ahead": { drive: "853/2026-12-28", at: 82_300, ...EYES },
  "durraes-high": { drive: "853/2026-12-28", at: 66_340, ...VIEWS.high },
  "murca-below": { drive: "995/2026-12-28", at: 58_650, ...VIEWS.below },
  "abril-ahead": { drive: "570/2026-12-28", at: 14_200, ...EYES },
  "footbridge-ahead": { drive: "19221/2026-12-30", at: 11_540, ...EYES },
  "roadbridge-beside": { drive: "853/2026-12-28", at: 27_020, ...VIEWS.toright },
  "vouga-ahead": { drive: "5200/2026-12-26", at: 13_300, ...EYES },
  "japan-ahead": { drive: TYPES.kiha, at: 1500, ...EYES },
  "japan-station": { drive: TYPES.kiha, at: 0, from: [-30, 5, 3], to: [0, 0.5, 1.4], fov: 58 },
};
/** The head in the cab. */
const HEADS: Record<string, NonNullable<Place["head"]>> = {
  desk: [0, -0.36, 40], close: [-0.02, -0.3, 27], levers: [-0.15, -0.5, 30], down: [0, -0.75, 58], up: [0, 0.45, 58], headleft: [1.25, -0.05, 58], headright: [-1.25, -0.05, 58], halfleft: [0.65, -0.15, 58], halfright: [-0.65, -0.15, 58],
};

/** Of a clear day at the end of December in Portugal, and of one in January in Japan. */
const TIMES: Record<string, string> = { day: "2026-12-28T13:10:00Z", late: "2026-12-28T16:20:00Z", dusk: "2026-12-28T17:22:00Z", night: "2026-12-28T21:00:00Z" };
const IN_JAPAN: typeof TIMES = { day: "2027-01-12T03:10:00Z", late: "2027-01-12T07:20:00Z", dusk: "2027-01-12T08:15:00Z", night: "2027-01-12T12:00:00Z" };

const momentOf = (page: string, time: string) => (page.includes("country=japan") ? IN_JAPAN : TIMES)[time] ?? time;

const MENU = "index.html?at=2027-01-12T10:00:00Z";
/** The Units as the Depot has them, by what they are called here. */
export const UNITS: Record<string, string> = {
  "0350": "cp-0350", 450: "cp-udd-450", 592: "cp-utd-592", 1400: "cp-ld-1400", 2240: "cp-ute-2240", 2300: "cp-uqe-2300", 2600: "cp-le-2600", 3150: "cp-ute-3150", 3400: "cp-ume-3400", 3500: "cp-uqe-3500",
  4000: "cp-cpa-4000", 5600: "cp-le-5600", 9630: "cp-9630", kiha: "jrw-kiha120",
};
const SHORT = "service=19221&date=2026-12-30";
/** What is no view of a world by some light. */
const OTHERS: Record<string, Omit<Place, "name">> = {
  home: { page: MENU }, "home-night": { page: "index.html?at=2027-01-12T21:30:00Z" }, "menu-drive": { page: `${MENU}#drive` }, "menu-drive-japan": { page: `${MENU}#drive/japan/nechi` }, "menu-watch": { page: `${MENU}#watch` },
  "menu-watch-portugal": { page: `${MENU}#watch/portugal` }, "menu-watch-japan": { page: `${MENU}#watch/japan` }, "menu-depot": { page: `${MENU}#depot` }, "menu-rides": { page: `${MENU}#cab-rides` },
  ...Object.fromEntries(Object.entries(UNITS).map(([type, id]) => [`depot-${type}`, { page: `${MENU}#depot/${id}` }])),
  "film-town": { page: "route.html?route=campolide-alverca", at: 4000 }, "film-display": { page: "route.html?route=campolide-alverca", at: 12_000, display: true }, "film-bernina": { page: "route.html?route=st-moritz-tirano", at: 4000 },
  display: { page: addressOf("16420/2026-12-28"), drive: 900, display: true }, "display-outside": { page: addressOf("16420/2026-12-28"), view: "behind", display: true }, "display-timetable": { page: addressOf("16420/2026-12-28"), display: true, keys: ["t"] },
  debrief: { page: `route.html?${SHORT}&from=S%C3%A3o+Jo%C3%A3o+do+Estoril&to=Estoril`, drive: "home", display: true },
};
const ALL = [...Object.keys(LOOKS), ...Object.keys(OTHERS)];

/** Lists of names, each with the light it is seen by. */
const LISTS: Record<string, string[]> = {
  all: [
    ...Object.keys(TYPES).flatMap((t) => [`seat-${t},day`, `seat-${t},night`, `type-${t},day`, `tail-${t},dusk`]),
    "river-ahead,day", "river-side,day", "river-bridge,late", "sea-side,late", "norte-ahead,day", "country-seat,dusk", "vouga-ahead,day", "houses-near,night", "meet-beside,day", "cascais-platform,day", "lisbon-platform,night", "campanha-canopy,day", "ferrao-canopy,day",
    "tunnel-ahead,day", "mouth-out,day", "japan-ahead,day", "japan-station,night", "home", "menu-drive", "menu-watch", "menu-depot", "menu-rides", "depot-3500", "display", "display-timetable", "debrief", "film-town",
  ],
  ...Object.fromEntries(Object.keys(TYPES).map((t) => [`train-${t}`, [
    `seat-${t},day`, `seat-${t},dusk`, `seat-${t},night`, ...["desk", "headleft", "headright", "up"].map((h) => `seat-${t},day,${h}`), `seat-${t},night,desk`, `type-${t},day`, `type-${t},night`, `tail-${t},day`, `tail-${t},night`, `flank-${t},day`, `depot-${t}`,
  ]])),
};

/**
 * The places that words stand for. A word is the name of a list or of a place, or the start of several with a * after it, or any place on any drive: 19221/2026-12-30@9000, in
 * metres from the start, or @Algés; for another country country=japan&service=427&date=2027-01-12@9000. After a comma: the hour (`day`, `late`, `dusk`, `night`, or a moment as
 * 2027-01-12T03:10:00Z), a view (VIEWS, or `see:` and one of the game's), how the head is turned (HEADS, or `head:0.2:-0.3:40`), `display`, `doors:open`, `drive:900`, `key:t`, `passing:12:0.4:25`.
 */
export function placesOf(words: string[], times = ["day"]): Place[] {
  const all = words.flatMap((word): Place[] => {
    if (LISTS[word]) return placesOf(LISTS[word], times);
    const [what, ...more] = word.split(","), [drive, at] = what.split("@");
    if (at) return told({ name: "", page: addressOf(drive), at: Number.isNaN(Number(at)) ? at : Number(at) }, what, more, times);
    const named = ALL.filter((n) => n === what || (what.endsWith("*") && n.startsWith(what.slice(0, -1))));
    if (!named.length) throw new Error(`no place is called ${what}. There are: ${ALL.join(" ")}. Lists: ${Object.keys(LISTS).join(" ")}`);
    return named.flatMap((name) => {
      if (OTHERS[name]) return told({ ...OTHERS[name], name }, name, more, OTHERS[name].page.startsWith("route") && !OTHERS[name].page.includes("route=") ? times : [""]);
      const { drive, at, from, to, fov = 58, tail } = LOOKS[name];
      return told({ name, page: addressOf(drive), at, ...(from && to ? { view: { from, to, fov, tail } } : {}) }, name, more, times);
    });
  });
  return [...new Map(all.map((p) => [p.name, p])).values()];
}

function told(place: Place, name: string, more: string[], times: string[]): Place[] {
  const own = { ...place }, hours: string[] = [], rest: string[] = [];
  for (const word of more) {
    const [key, ...v] = word.split(":");
    if (TIMES[word] || /^\d{4}-.*Z$/.test(word)) { hours.push(word); continue; }
    rest.push(word);
    if (VIEWS[word]) own.view = VIEWS[word];
    else if (HEADS[word]) own.head = HEADS[word];
    else if (word === "display") own.display = true;
    else if (key === "see") own.view = v[0] as Place["view"];
    else if (key === "head") own.head = v.map(Number) as Place["head"];
    else if (key === "doors") own.doors = v[0] as Place["doors"];
    else if (key === "drive") own.drive = v[0] === "home" ? "home" : Number(v[0]);
    else if (key === "key") own.keys = [...(own.keys ?? []), v.join(":")];
    else if (key === "passing") own.passing = [Number(v[0]), Number(v[1] ?? 0.4), Number(v[2] ?? 25)];
    else throw new Error(`what is "${word}" in ${name},${more.join(",")}?`);
  }
  return (hours.length ? hours : times).map((time) => ({ ...own, ...(time ? { moment: momentOf(own.page, time) } : {}), name: [name, ...rest, time].filter(Boolean).join("-").replace(/[^\p{L}\p{N}.=-]+/gu, "-") }));
}
