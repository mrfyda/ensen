// ─────────────────────────────────────────────────────────────────────────
//  node tools/menu-pictures.ts [http://localhost:5173/]
//
//  The menu's first pictures, assets/menu/*.webp: the train at its platform by six
//  heights of the sun, as the world behind the menu (src/shell/backdrop.ts) draws it, so
//  that nobody sees the one give way to the other. Needs a server of `pnpm dev`, and the
//  timetable, the network and the scenery.
// ─────────────────────────────────────────────────────────────────────────

import { statSync, writeFileSync } from "node:fs";

import { browse } from "../tests/game-page.ts";

/** Which hour of a winter's day each is taken at: index.html chooses among them. */
const LIGHTS = { dawn: "07:50", morning: "09:50", noon: "12:35", afternoon: "15:45", dusk: "17:22", night: "19:30" };
const DAY = "2026-12-30", SIZE = { width: 1920, height: 1080 }, SETTLES_MS = 2500, QUALITY = 0.72;

const url = process.argv[2] ?? "http://localhost:5173/", browser = await browse();
try {
  for (const [name, hour] of Object.entries(LIGHTS)) {
    const page = await browser.newPage({ viewport: SIZE });
    // Any address will do that runs no code of its own.
    await page.goto(`${url}assets/fonts/OFL.txt?at=${DAY}T${hour}:00Z`);
    await page.setContent(`<base href="${url}"><style>body { margin: 0; } .backdrop { display: grid; } canvas { grid-area: 1 / 1; width: 100vw; height: 100vh; }</style>`);
    await page.evaluate(async () => {
      const own = <T>(file: string) => import(file) as Promise<T>;
      const { Backdrop } = await own<typeof import("../src/shell/backdrop.ts")>("/src/shell/backdrop.ts"), { HOME } = await own<typeof import("../src/shell/looks.ts")>("/src/shell/looks.ts");
      const { homeTrain, loadRailway, shownOf } = await own<typeof import("../src/shell/railway.ts")>("/src/shell/railway.ts"), { now } = await own<typeof import("../src/shell/clock.ts")>("/src/shell/clock.ts");
      const it = new Backdrop(shownOf(homeTrain(await loadRailway(), new Date(now()))!), HOME.drive);
      document.body.append(it.root);
      await it.ready;
    });
    await page.waitForTimeout(SETTLES_MS);
    const shot = (await page.screenshot()).toString("base64"), webp = await page.evaluate(async ({ shot, quality }) => {
      const picture = await createImageBitmap(await (await fetch(`data:image/png;base64,${shot}`)).blob()), canvas = Object.assign(document.createElement("canvas"), { width: picture.width, height: picture.height });
      canvas.getContext("2d")!.drawImage(picture, 0, 0);
      return canvas.toDataURL("image/webp", quality).split(",")[1];
    }, { shot, quality: QUALITY });
    const file = new URL(`../assets/menu/${name}.webp`, import.meta.url);
    writeFileSync(file, Buffer.from(webp, "base64"));
    console.log(`${name}.webp ${Math.round(statSync(file).size / 1000)} kB`);
    await page.close();
  }
} finally { await browser.close(); }
