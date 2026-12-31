// ─────────────────────────────────────────────────────────────────────────
//  node tests/looks.ts <out dir> [place …] [options]
//
//  Pictures of the built world from the same places, moments and cameras every time, so
//  that two versions of the game can be laid side by side.
//
//  A place can also be any other one, looking ahead from the seat: 19221/2026-12-30@9000, in metres from the start,
//  or from another place there: 19221/2026-12-30@9000,left (VIEWS). In another country: "country=japan&service=427&date=2027-01-12@9000".
//
//    --url URL     where the game is served                          (http://localhost:5173/)
//    --times a,b   of day, late, dusk, night, or any moment as 2027-01-12T03:10:00Z      (day)
//    --ratio N     pixels of the screen to one of the page           (1)
//    --firefox F   in this browser instead of Chrome
//    --run N       instead: N pictures from the seat, each --step metres on (0.4), at --speed m/s (25), to look for flicker, as on a screen of 120 a second
// ─────────────────────────────────────────────────────────────────────────

import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";

import { browse, open } from "./game-page.ts";

import type { Page } from "playwright-core";

/** Metres [ahead, right, up] of the nose and of the rail there. */
type Spot = [number, number, number];
/** `tail`: from there, not from the nose. */
interface Look { drive: string; at: number; from?: Spot; to?: Spot; fov?: number; tail?: boolean }

/** Where the Driver's eyes are, with no cab round them. */
const EYES: Pick<Look, "from" | "to" | "fov"> = { from: [1, -0.4, 2.5], to: [26, -0.4, -2.4], fov: 58 };

/** The train from beside its cab, as the outside view shows it first, and from the other side. */
const BESIDE: Pick<Look, "from" | "to" | "fov"> = { from: [9.5, 7.8, 2.3], to: [-4.5, 0, 2], fov: 36 }, ACROSS: typeof BESIDE = { ...BESIDE, from: [9.5, -7.8, 2.3] };

/** From any place on any drive. */
const VIEWS: Record<string, Pick<Look, "from" | "to" | "fov">> = {
  ahead: EYES, seat: {}, right: BESIDE, left: ACROSS, above: { from: [-25, 0, 16], to: [25, 0, 0], fov: 60 },
  onright: { from: [-2, 4.4, 2.7], to: [30, 3.2, 1.6], fov: 60 }, onleft: { from: [-2, -4.4, 2.7], to: [30, -3.2, 1.6], fov: 60 },
  back: { from: [6, 3.6, 3.2], to: [-60, 2, 2], fov: 60 }, backleft: { from: [6, -5, 4], to: [-60, -3, 2], fov: 60 }, high: { from: [-70, 26, 14], to: [-20, 0, 1], fov: 50 },
  closeright: { from: [2, 0, 2.8], to: [16, 12, 4], fov: 26 }, closeleft: { from: [2, 0, 2.8], to: [16, -12, 4], fov: 26 },
  // From beside and below, as one sees a bridge from its valley.
  below: { from: [-34, 30, -9], to: [4, 0, -2.5], fov: 58 }, belowleft: { from: [-34, -30, -9], to: [4, 0, -2.5], fov: 58 }, under: { from: [-14, 6, -7], to: [12, 0, -1.5], fov: 62 },
  toright: { from: [2, 0, 2.6], to: [16, 12, 1], fov: 60 }, toleft: { from: [2, 0, 2.6], to: [16, -12, 1], fov: 60 },
};

/** One train of every type out in the open, by the number of its Service. */
const TYPES: Record<string, string> = {
  "0350": "481/2026-12-28", 450: "583/2026-12-28", 592: "877/2027-03-25", 1400: "993/2026-12-28", 2240: "893/2026-12-28", 2300: "17213/2026-12-28", 2600: "853/2026-12-28", 3150: "19031/2026-12-28",
  3400: "15161/2026-12-28", 3500: "16013/2026-12-28", 4000: "124/2026-12-28", 5600: "513/2026-12-28", 9630: "5107/2026-12-28",
};

const LOOKS: Record<string, Look> = {
  ...Object.fromEntries(Object.entries(TYPES).flatMap(([type, drive]): [string, Look][] => [
    [`type-${type}`, { drive, at: 6000, ...BESIDE }],
    [`seat-${type}`, { drive, at: 6000 }],
    [`tail-${type}`, { drive, at: 6000, from: [-11, -6.5, 2.3], to: [2, 0, 2], fov: 36, tail: true }],
    [`flank-${type}`, { drive, at: 6000, from: [type === "0350" ? -2 : -22, 8.5, 2.4], to: [type === "0350" ? -11 : -31, 0, 2.1], fov: 40 }],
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
};
/** Of a clear day at the end of December. */
const TIMES: Record<string, string> = { day: "2026-12-28T13:10:00Z", late: "2026-12-28T16:20:00Z", dusk: "2026-12-28T17:22:00Z", night: "2026-12-28T21:00:00Z" };

const { values: o, positionals: [out, ...names] } = parseArgs({ allowPositionals: true, options: {
  url: { type: "string", default: "http://localhost:5173/" }, times: { type: "string", default: "day" }, ratio: { type: "string", default: "1" }, firefox: { type: "string" },
  run: { type: "string" }, step: { type: "string", default: "0.4" }, speed: { type: "string", default: "25" },
} });

async function stand(page: Page, { at, from, to, fov, tail }: Look, moment: string): Promise<void> {
  await page.evaluate(async ({ at, from, to, fov, tail, moment }) => {
    const e = (window as any).__ensen, view = e.outside, tell = view.at;
    view.at = (_: Date, lat: number, lon: number) => tell.call(view, new Date(moment), lat, lon);
    e.seekTo(at);
    if (!from || !to) return;
    dispatchEvent(new KeyboardEvent("keydown", { key: "c" }));
    const { camera, world } = view.stands, { line } = world, s = line.fromEngine(at), nose = line.at(s), own = camera.updateMatrixWorld;
    const place = ([ahead, right, up]: number[]) => { const p = line.at(s + ahead - (tail ? view.trainM : 0)); return [p.x + Math.sin(p.heading) * right - nose.x, p.z - nose.z + up, -(p.y - Math.cos(p.heading) * right - nose.y)]; };
    // The view moves its camera before each picture: this has the last word.
    camera.updateMatrixWorld = function (force: boolean) {
      this.position.set(...place(from)); this.near = 0.1; this.fov = fov; this.updateProjectionMatrix();
      this.up.set(0, 1, 0); this.lookAt(...place(to));
      own.call(this, force);
    };
  }, { at, from, to, fov: fov ?? 58, tail, moment });
  await page.waitForFunction("__ensen.outside.readyAt(__ensen.pos)", null, { timeout: 30_000 });
  await page.waitForTimeout(2500);
}

fs.mkdirSync(out, { recursive: true });
const browser = await browse({ firefox: o.firefox }), anywhere = names.flatMap((v): [string, Look][] => { const [, drive, at, view = "ahead"] = /^([^@]+)@(\d+)(?:,(\w+))?$/.exec(v) ?? []; return drive ? [[v.replaceAll("/", "-"), { drive, at: Number(at), ...VIEWS[view] }]] : []; });
const wanted = [...Object.entries(LOOKS).filter(([n]) => !names.length || names.some((v) => n.startsWith(v))), ...anywhere];
await Promise.all([0, 1, 2].map(async () => {
  for (let next = wanted.shift(); next; next = wanted.shift()) {
    const [name, look] = next;
    for (const time of o.times.split(",")) {
      const { page, said } = await open(browser, o.url, look.drive, { ratio: Number(o.ratio) });
      await page.addStyleTag({ content: "body *:not(:has(canvas)):not(canvas), #view { visibility: hidden !important }" });
      await stand(page, look, TIMES[time] ?? time).catch((e) => said.push(String(e).slice(0, 200)));
      if (o.run) {
        const shots = await page.evaluate(({ n, step, speed }) => {
          const e = (window as any).__ensen, view = e.outside, eye = { seat: { behind: 1.6, up: 2.6, right: 0 }, position: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: -0.2, fov: 58 };
          view.inCab(true);
          let ms = performance.now();
          performance.now = () => (ms += 1000 / 120);
          for (let i = 0; i < 100; i++) view.follow(e.pos, speed);
          return Array.from({ length: n }, (_, i) => { view.renderFrom(e.pos + i * step, speed, eye); return view.canvas.toDataURL("image/png").split(",")[1]; });
        }, { n: Number(o.run), step: Number(o.step), speed: Number(o.speed) });
        shots.forEach((s, i) => fs.writeFileSync(path.join(out, `${name}-${time}-run${String(i).padStart(2, "0")}.png`), Buffer.from(s, "base64")));
      } else await page.screenshot({ path: path.join(out, `${name}-${time.replaceAll(":", "")}.png`) });
      if (said.length) console.log(name, time, [...new Set(said)].slice(0, 2).join(" | ").slice(0, 400));
      await page.close();
    }
  }
}));
await browser.close();
