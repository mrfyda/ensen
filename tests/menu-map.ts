// ─────────────────────────────────────────────────────────────────────────
//  node tests/menu-map.ts [http://localhost:5173/] [--firefox] [--busy N] [--pictures DIR]
//
//  Does the menu's map hold together while it moves? Chooses one train after the other in
//  Drive, takes pictures of the way there, and measures in them how far the ring of each
//  station is from the line it stands on. --busy keeps N cores at work meanwhile.
//  Fails if a ring is further from its line in any picture than MOST_PX.
// ─────────────────────────────────────────────────────────────────────────

import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";

import { browse } from "./game-page.ts";
import { alone } from "./pictures.ts";

const { values: o, positionals: [url = "http://localhost:5173/"] } = parseArgs({ allowPositionals: true, options: { firefox: { type: "boolean", default: false }, busy: { type: "string", default: "0" }, pictures: { type: "string" } } });
/** By night, for the land is dark then and the line is not. A bend of the line at a ring is measured as up to 3 px. */
const AT = "2026-12-30T21:16:00Z", TRAINS = 5, FLIGHT_MS = 1500, MOST_PX = 4;

/** Put in the page before its own scripts: the stations have no names, for their letters look like rings. */
const NAMELESS = `{
  const post = Worker.prototype.postMessage;
  Worker.prototype.postMessage = function (message, ...rest) {
    if (message?.stations) message = { ...message, stations: message.stations.map((s) => ({ ...s, name: " " })) };
    return post.call(this, message, ...rest);
  };
}`;
const BARE = "body * { visibility: hidden } .earth, .earth * { visibility: visible }";

/** In a picture: how far each ring on the lit way is from it (px). A ring that has another close by is left out, and one with no line about it is as far as one looks. */
async function apart(picture: string): Promise<number[]> {
  const FAR = 24, STRAIGHT_PX = 1.1, image = await createImageBitmap(await (await fetch(picture)).blob()), { width: w, height: h } = image, ctx = new OffscreenCanvas(w, h).getContext("2d")!;
  ctx.drawImage(image, 0, 0);
  const { data } = ctx.getImageData(0, 0, w, h), light = Uint8Array.from({ length: w * h }, (_, i) => Math.min(data[4 * i], data[4 * i + 1], data[4 * i + 2]));
  const rings: { x: number; y: number }[] = [], ROUND = Array.from({ length: 16 }, (_, k) => [3, 4, 5, 6].map((r) => Math.round(r * Math.sin((k * Math.PI) / 8)) * w + Math.round(r * Math.cos((k * Math.PI) / 8))));
  for (let y = FAR; y < h - FAR; y++) for (let x = FAR; x < w - FAR; x++) {
    const i = y * w + x;
    if ([0, 1, -1, w, -w].some((d) => light[i + d] > 60) || ROUND.some((ray) => ray.every((d) => light[i + d] < 180)) || rings.some((p) => Math.hypot(p.x - x, p.y - y) < 8)) continue;
    let n = 0, sx = 0, sy = 0;
    for (let v = -4; v <= 4; v++) for (let u = -4; u <= 4; u++) if (Math.hypot(u, v) < 4.5 && light[i + v * w + u] < 70) { n++; sx += u; sy += v; }
    rings.push({ x: x + sx / n, y: y + sy / n });
  }
  return rings.filter((p) => rings.every((q) => p === q || Math.hypot(p.x - q.x, p.y - q.y) > FAR)).flatMap(({ x, y }) => {
    const line: { u: number; v: number; off: number }[] = [];
    for (let v = -FAR; v <= FAR; v++) for (let u = -FAR; u <= FAR; u++) {
      const [px, py] = [Math.round(x) + u, Math.round(y) + v], off = Math.hypot(px - x, py - y);
      if (off > 7 && off < FAR && light[py * w + px] > 205) line.push({ u: px - x, v: py - y, off });
    }
    const near = Math.min(FAR, ...line.map(({ off }) => off));
    if (near > 9) return [near];
    // A straight line through what is about the ring; where that is bent, or ends, it says nothing.
    const close = line.filter(({ off }) => off < 14), mean = (of: (p: typeof close[0]) => number) => close.reduce((t, p) => t + of(p), 0) / close.length, u = mean((p) => p.u), v = mean((p) => p.v);
    const turn = 0.5 * Math.atan2(2 * mean((p) => (p.u - u) * (p.v - v)), mean((p) => (p.u - u) ** 2 - (p.v - v) ** 2)), across = (a: number, b: number) => b * Math.cos(turn) - a * Math.sin(turn);
    const sides = [1, -1].map((side) => close.filter((p) => side * (p.u * Math.cos(turn) + p.v * Math.sin(turn)) > 0).length), bent = Math.sqrt(mean((p) => across(p.u - u, p.v - v) ** 2));
    return Math.min(...sides) < 9 || bent > STRAIGHT_PX ? [] : [Math.abs(across(u, v))];
  });
}

await alone();
const browser = await browse({ firefox: o.firefox }), page = await browser.newPage({ viewport: { width: 1280, height: 800 } }), pictures: string[] = [];
let worst = 0;
try {
  await page.addInitScript(NAMELESS);
  await page.goto(`${url}?at=${AT}#drive`);
  await page.waitForSelector(".earth.there", { timeout: 60_000 });
  await page.addStyleTag({ content: BARE });
  await page.waitForTimeout(3000);
  const keep = (png: string) => pictures.push(`data:image/png;base64,${png}`), taken = async () => { keep((await page.screenshot()).toString("base64")); };
  await taken();
  await page.evaluate(`for (let i = 0; i < ${o.busy}; i++) new Worker(URL.createObjectURL(new Blob(["for (;;);"])))`);
  // Chrome waits for all of a page before it is taken, but tells of every picture that it brings to the screen.
  const screen = o.firefox ? null : await page.context().newCDPSession(page);
  screen?.on("Page.screencastFrame", ({ data, sessionId }) => { keep(data); void screen.send("Page.screencastFrameAck", { sessionId }).catch(() => {}); });
  await screen?.send("Page.startScreencast", { format: "png" });
  for (let i = 0; i < TRAINS; i++) {
    await page.keyboard.press("ArrowDown");
    for (const began = Date.now(); Date.now() - began < FLIGHT_MS;) await (screen ? page.waitForTimeout(FLIGHT_MS) : taken());
  }
  await screen?.send("Page.stopScreencast");
  const other = await browser.newPage(), found: number[][] = [];
  for (const picture of pictures) found.push(await other.evaluate(apart, picture));
  const all = found.flat().sort((a, b) => a - b), far = found.map((v) => Math.max(0, ...v));
  worst = all.at(-1) ?? Infinity;
  if (o.pictures) { mkdirSync(o.pictures, { recursive: true }); pictures.forEach((p, i) => writeFileSync(path.join(o.pictures!, `${String(i).padStart(3, "0")}-${far[i].toFixed(1)}.png`), Buffer.from(p.split(",")[1], "base64"))); }
  console.log(`${pictures.length} pictures, ${all.length} rings: from the line middle ${all[all.length >> 1]?.toFixed(1)} px, 9 in 10 under ${all[Math.floor(all.length * 0.9)]?.toFixed(1)}, furthest ${worst.toFixed(1)}; at rest ${far[0].toFixed(1)}; pictures with a ring over ${MOST_PX} px: ${far.filter((v) => v > MOST_PX).length}`);
} finally { await browser.close(); }
process.exitCode = worst > MOST_PX ? 1 : 0;
