// ─────────────────────────────────────────────────────────────────────────
//  node tests/menu.ts [http://localhost:5173/] [--firefox] [--ratio 2]
//
//  Walks through the menu by its keys, from the first moment on, while everything is still
//  being loaded, and counts what a Player feels of it: how long each key waited for its
//  picture, and how long the page was busy with something else. Then chooses a stretch by pointer,
//  starts a drive to there, goes on from another stop out of its pause, and starts one in Japan. By a server of `pnpm dev` it is an hour when trains are out in both countries.
//  Fails if a key or a click waited longer than 50 ms, if something else came of one than should, or if the page complained.
// ─────────────────────────────────────────────────────────────────────────

import { parseArgs } from "node:util";

import { browse } from "./game-page.ts";
import { alone } from "./pictures.ts";

const { values: o, positionals: [url = "http://localhost:5173/"] } = parseArgs({ allowPositionals: true, options: { firefox: { type: "boolean", default: false }, ratio: { type: "string", default: "1" } } });
const AT = "?at=2027-01-12T10:00:00Z", MOST_MS = 50, GAP_MS = 230, DRIVE_MS = 60_000;

/** Put in the page before its own scripts. A key's time ends when the picture after it has been handed over; the page is busy as long as a message to itself does not come. */
const COUNT = `{
  const C = window.__count = { keys: [], busy: [], where: "home, loading" }, line = new MessageChannel(), shown = new MessageChannel();
  let last = performance.now(), due = [];
  line.port1.onmessage = () => { const now = performance.now(); if (now - last > ${MOST_MS}) C.busy.push([C.where, Math.round(now - last)]); last = now; setTimeout(() => line.port2.postMessage(0), 4); };
  line.port2.postMessage(0);
  shown.port1.onmessage = () => { for (const [at, key, where] of due.splice(0)) C.keys.push([where, key, Math.round((performance.now() - at) * 10) / 10]); };
  for (const what of ["keydown", "click"]) addEventListener(what, (e) => { due.push([e.timeStamp, e.key ?? "a click", C.where]); if (due.length === 1) requestAnimationFrame(() => shown.port2.postMessage(0)); }, true);
}`;

const WALK: [where: string, keys: string, restMs: number][] = [
  ["home, loading", "ArrowDown ArrowDown ArrowUp ArrowUp ArrowDown ArrowDown ArrowDown ArrowDown", 500],
  ["drive, loading", "Enter ArrowDown ArrowDown ArrowRight ArrowDown ArrowUp", 0],
  ["drive", "ArrowDown ArrowDown ArrowRight ArrowRight ArrowLeft ArrowLeft ArrowUp", 2500],
  ["where to get off", "- ArrowUp ArrowUp ArrowUp ArrowDown Escape ArrowDown - ArrowUp Escape", 1500],
  ["a station by typing", "e n t r e ArrowDown ArrowUp Enter ArrowDown ArrowDown ArrowRight", 1500],
  ["a station in Japan by typing", "n e c h i Enter ArrowDown ArrowDown ArrowRight ArrowLeft", 3500],
  ["back to Portugal by typing", "e n t r e Enter ArrowDown", 2500],
  ["home", "Escape ArrowDown ArrowUp", 4000],
  ["the depot", "ArrowDown ArrowDown ArrowDown Enter ArrowDown ArrowDown ArrowRight ArrowLeft ArrowDown ArrowDown", 0],
  ["a train in the depot, coming", "Enter ArrowRight ArrowRight", 5000],
  ["a train in the depot", "ArrowRight ArrowRight ArrowRight ArrowUp + + - c", 3000],
  ["its cab", "ArrowRight ArrowLeft ArrowLeft n", 2500],
  ["home again", "c Escape Escape ArrowUp ArrowUp ArrowUp", 1500],
  ["home, there", "ArrowDown ArrowDown ArrowDown ArrowDown", 3000],
  ["the settings", "s ArrowDown ArrowRight ArrowLeft ArrowUp s", 500],
  ["watch, the earth", "ArrowDown Enter ArrowDown ArrowDown ArrowUp ArrowUp", 1500],
  ["watch, a country", "Enter ArrowDown ArrowDown ArrowUp ArrowRight ArrowRight ArrowLeft ArrowLeft", 1500],
  ["watch, a train", "Enter ArrowDown ArrowDown + -", 1500],
  ["watch, going beside it", "Enter c c", 9000],
  ["watch, beside it", "c c c c c", 3000],
  ["watch, Japan", "Escape Escape Escape ArrowDown Enter ArrowDown ArrowUp ArrowRight ArrowLeft", 3500],
  ["watch, a train in Japan", "Enter ArrowDown + -", 1500],
  ["watch, going beside it in Japan", "Enter c c", 8000],
  ["watch, and out", "Escape Escape Escape Escape", 1500],
  ["cab rides", "ArrowDown Enter ArrowDown ArrowDown Enter", 2500],
  ["a ride", "ArrowDown ArrowDown ArrowUp ArrowUp ArrowUp", 2500],
  ["a stretch of a ride", "- ArrowDown ArrowDown ArrowRight ArrowUp ArrowUp ArrowLeft ArrowUp Escape", 2500],
];

await alone();
const browser = await browse({ firefox: o.firefox }), page = await browser.newPage({ viewport: { width: 1440, height: 860 }, deviceScaleFactor: Number(o.ratio) }), said: string[] = [];
page.on("pageerror", (e) => said.push(`page error: ${e.message.slice(0, 300)}`));
page.on("console", (m) => { if (m.type() === "error" && !/status of 404/.test(m.text())) said.push(m.text().slice(0, 300)); });
/** The films are not on every computer. The menu is told that they are here, for a stretch of one is chosen only where there is a film to drive. */
const FILM = /\/recording\.mp4$/, filmed = (await page.request.head(new URL("routes/alcantara-castanheira/recording.mp4", url).href)).headers()["content-type"]?.startsWith("video") ?? false;
if (!filmed) await page.route(FILM, (route) => (route.request().method() === "HEAD" ? route.fulfill({ status: 200, contentType: "video/mp4" }) : route.continue()));
type Count = { keys: [where: string, key: string, ms: number][]; busy: [where: string, ms: number][] };
const counted: Count["keys"] = [];
/** Takes down what was counted in this page, before another comes. */
async function takeDown(): Promise<Count> { const all = await page.evaluate("__count") as Count; counted.push(...all.keys); await page.evaluate("__count.keys = []"); return all; }
const seen = () => page.waitForFunction("window.__ensen && !__ensen.waiting && !document.getElementById('menu') && !document.getElementById('way-in')", null, { timeout: DRIVE_MS });
/** Goes on from the stop after the next, out of a pause. */
async function goesOn() {
  await page.evaluate("__count.where = 'the pause of a drive'");
  for (const key of ["p", "g", "Escape", "g", "ArrowUp", "ArrowDown", "ArrowDown"]) { await page.keyboard.press(key); await page.waitForTimeout(3 * GAP_MS); }
  const to = await page.$eval(".elsewhere li.on", (li) => li.textContent!.trim().slice(5).trim());
  await takeDown();
  await page.keyboard.press("Enter");
  await page.waitForURL((at) => at.searchParams.get("from") === to);
  await seen();
  const at = await page.evaluate("__ensen.service.view().station");
  console.log(`out of the pause it goes on from ${at}`);
  if (at !== to) said.push(`it went on from ${at}, not ${to}`);
}
/** Starts what is chosen, and comes back. */
async function drives(key: string, what: string, back: string, meanwhile = async () => {}) {
  const began = Date.now();
  await page.keyboard.press(key);
  await page.waitForFunction("window.__ensen && !__ensen.waiting && (!document.getElementById('way-in') || document.querySelector('#way-in.gone'))", null, { timeout: DRIVE_MS });
  console.log(`${what} from the menu can be seen after ${((Date.now() - began) / 1000).toFixed(1)} s, at ${page.url().split("/").at(-1)}`);
  await seen();
  await meanwhile();
  await page.keyboard.press("Escape");
  await page.waitForSelector("#hud .say kbd:text-is('Esc')");
  await page.keyboard.press("Escape");
  await page.waitForSelector(back, { timeout: DRIVE_MS });
  console.log(`and Escape leads back to ${page.url().split("/").at(-1)}`);
}
let late = 0;
try {
  await page.addInitScript(COUNT);
  await page.goto(url.includes("?") ? url : url + AT);
  await page.waitForSelector("#words nav button");
  for (const [where, keys, rest] of WALK) {
    await page.evaluate(`__count.where = ${JSON.stringify(where)}`);
    for (const key of keys.split(" ")) { await page.keyboard.press(key); await page.waitForTimeout(GAP_MS); }
    await page.waitForTimeout(rest);
  }
  const { busy } = await takeDown();
  console.log(`the page was busy for more than ${MOST_MS} ms ${busy.length} times${busy.length ? `: ${busy.map(([where, ms]) => `${ms} (${where})`).join(", ")}` : ""}`);

  // A film is not everywhere: where there is none, the ride says so.
  if (filmed) await drives("Enter", "a filmed ride", "#words .start");
  // A stretch by pointer: of the ride, and of a train that stops often.
  await page.evaluate("location.hash = '#cab-rides/alcantara-castanheira'; __count.where = 'a stretch, by pointer'");
  for (const at of [".less", ".trains li:nth-child(4)", ".views button:last-child", ".trains li:nth-child(3)"]) { await page.click(`#words ${at}`); await page.waitForTimeout(3 * GAP_MS); }
  const part = decodeURIComponent(new URL(page.url()).hash);
  if (part !== "#cab-rides/alcantara-castanheira/Entrecampos/Braço de Prata") said.push(`the ride chosen by pointer is ${part}`);
  await page.evaluate("location.hash = '#drive/94_69005'");
  await page.click("#words .less:not([hidden])");
  await page.waitForTimeout(3 * GAP_MS);
  await page.click("#words .trains li:nth-child(6)");
  await page.waitForTimeout(3 * GAP_MS);
  const end = await page.$eval("#words li.on", (li) => li.textContent!.trim().slice(5).trim());
  await takeDown();
  await drives("Enter", `a drive to ${end}`, "#words .trains", goesOn);
  const again = await page.$eval("#words li.on", (li) => li.textContent!.trim().slice(5).trim());
  if (again !== end) said.push(`back from a drive to ${end}, ${again} is chosen`);
  await page.evaluate("location.hash = ''");
  await page.waitForFunction("document.querySelector('.next')?.textContent");
  await drives(" ", "a drive", "#words nav button");
  await page.evaluate("location.hash = '#drive/japan/nechi'");
  await page.waitForFunction("document.querySelector('.drive .trains li') && document.querySelector('#where').textContent.includes('Nechi')");
  await drives("Enter", "a drive in Japan", ".drive .start");
  if (!page.url().includes("#drive/japan/nechi/")) said.push(`it came back to ${page.url()}`);
  await takeDown();
  const times = counted.map(([, , ms]) => ms).sort((a, b) => a - b);
  late = times.filter((ms) => ms > MOST_MS).length;
  console.log(`${times.length} keys and clicks: middle ${times[times.length >> 1]} ms, 9 in 10 under ${times[Math.floor(times.length * 0.9)]}, longest ${times.at(-1)}; over ${MOST_MS} ms: ${late}`);
  for (const [where, key, ms] of counted.filter(([, , ms]) => ms > MOST_MS)) console.log(`  ${key} in ${where}: ${ms} ms`);
} finally { await browser.close(); }
if (said.length) console.log([...new Set(said)].join("\n"));
process.exitCode = late || said.length ? 1 : 0;
