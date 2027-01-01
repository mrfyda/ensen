// ─────────────────────────────────────────────────────────────────────────
//  node tests/hud-browser.ts [train/date | route=ID&train=ID] [options]
//
//  Puts every state of the display (hud-states.ts) over a drive that stands still, at three
//  sizes, and tells what is cut off by the edge of its place, what touches, and what is
//  printed smaller than 12 px. hud-layout.test.ts has that no place lies over another.
//
//    --url URL     where the game is served   (http://localhost:5173/)
//    --shots DIR   keep a picture of each
//    --outside     over the train from outside
//    --only TEXT   of the states with this in their name
//    --firefox     in this browser instead
// ─────────────────────────────────────────────────────────────────────────

import { parseArgs } from "node:util";

import { browse, open } from "./game-page.ts";
import { alone } from "./pictures.ts";

const { values: o, positionals: [drive = "16420/2026-12-29"] } = parseArgs({ allowPositionals: true, options: {
  url: { type: "string", default: "http://localhost:5173/" }, shots: { type: "string" }, outside: { type: "boolean", default: false }, only: { type: "string", default: "" }, firefox: { type: "boolean", default: false },
} });
const SIZES = [[1280, 720], [1440, 900], [1920, 1080]];

await alone();
const browser = await browse({ firefox: o.firefox }), { page, said } = await open(browser, o.url, drive), faults = new Map<string, string[]>();
if (o.outside) { await page.keyboard.press("c"); await page.waitForTimeout(2500); }

const names = await page.evaluate(async (outside) => {
  const load = (path: string) => import(path), [{ createHud }, { STATES }, { cardOf, onPaper }] = await Promise.all([load("/src/route/service-hud.ts"), load("/tests/hud-states.ts"), load("/src/route/timetable-card.ts")]);
  const { DRIVE, TRAIN, cab, service } = (window as any).__ensen, flat = !outside && !cab && TRAIN.hud?.draw ? TRAIN.hud.panel : null, paper = outside ? null : cab?.card;
  document.querySelector<HTMLElement>("#hud")!.style.display = "none";
  // As many stops as a card can have, with the longest names.
  const card = cardOf(service.scorecard(), service.view());
  card.rows.forEach((r: any, i: number) => { r.here = i === 2; if (i < 2) Object.assign(r, { actual: r.dep || r.arr, delta: i ? "+131" : "−4" }); });
  let now = 0;
  (window as any).__state = (i: number) => {
    document.querySelectorAll<HTMLElement>("#hud").forEach((el, n) => { if (n) el.remove(); });
    const hud = createHud(document.body, { title: DRIVE.about, assumed: DRIVE.assumed, credits: DRIVE.credits, goesOn: true }, () => {}, () => {}), { look, sheet, buttons, hidden = false } = STATES[i], reads = sheet === "timetable" && paper;
    hud.card(card);
    if (sheet) hud.toggle(sheet);
    paper?.write(onPaper(card, paper.form));
    const around = { panel: flat, paper: reads ? paper.place : null, views: { names: ["Behind", "Ahead", "Curb", "Above", "Driver"], now: outside ? 0 : 4 }, outside, hidden, sound: buttons ? "off" : "on", dip: 0, debug: () => ["train  CP UQE 3500", "pos    0.0 / 40600.0 m"] };
    // The page's own display has the card up again otherwise.
    clearInterval(now);
    now = window.setInterval(() => paper?.read(!!reads), 4);
    hud.show(look, around);
    if (!buttons) hud.show({ ...look, nowMs: 60_000 }, around);
  };
  return STATES.map((s: { name: string }) => s.name) as string[];
}, o.outside);

/** Runs in the page. */
function wrong(): string[] {
  const out: string[] = [], hud = [...document.querySelectorAll("#hud")].at(-1)!, words = (el: Element) => (el as HTMLElement).innerText.replace(/\s+/g, " ").slice(0, 40);
  for (const place of hud.querySelectorAll<HTMLElement>("[data-part]")) {
    if (place.hidden || place.classList.contains("unseen")) continue;
    const p = place.getBoundingClientRect(), scrolls = place.dataset.part === "sheet";
    for (const el of place.querySelectorAll<HTMLElement>("*")) {
      const q = el.getBoundingClientRect(), own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim());
      if (!q.width || el.closest(".unseen, svg")) continue;
      if (q.left < p.left - 1 || q.right > p.right + 1 || (!scrolls && !el.closest(".scale") && (q.top < p.top - 1 || q.bottom > p.bottom + 1))) out.push(`${place.dataset.part}: "${words(el)}" is cut off`);
      if (own && parseFloat(getComputedStyle(el).fontSize) < 11.9) out.push(`${place.dataset.part}: "${words(el)}" is small, ${getComputedStyle(el).fontSize}`);
      if (own && el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== "inline") out.push(`${place.dataset.part}: "${words(el)}" is wider than its box`);
    }
  }
  for (const row of hud.querySelectorAll<HTMLElement>("li")) {
    const parts = [...row.children].filter((el) => el.tagName !== "I" && !el.classList.contains("unseen") && el.getBoundingClientRect().width).map((el) => el.getBoundingClientRect());
    if (parts.some((r, i) => i && parts[i - 1].right > r.left + 0.5)) out.push(`touches: "${words(row)}"`);
  }
  return out;
}

for (const [width, height] of SIZES) {
  await page.setViewportSize({ width, height });
  for (const [i, name] of names.entries()) {
    if (!name.includes(o.only)) continue;
    await page.evaluate((n) => (window as any).__state(n), i);
    await page.waitForTimeout(name === "timetable" || names[i - 1] === "timetable" || name === "all at once" ? 1500 : 60);
    for (const f of await page.evaluate(wrong)) faults.set(f, [...faults.get(f) ?? [], `${name} ${width}`]);
    if (o.shots) await page.screenshot({ path: `${o.shots}/${width}-${String(i + 1).padStart(2, "0")}.jpg`, type: "jpeg", quality: 85 });
  }
}
await browser.close();
for (const [what, where] of faults) console.log(`${what}  [${where.slice(0, 4).join(" | ")}${where.length > 4 ? ` and ${where.length - 4} more` : ""}]`);
for (const line of new Set(said)) console.log(line);
console.log(`${names.length} states at ${SIZES.length} sizes: ${faults.size} faults`);
process.exitCode = faults.size || said.length ? 1 : 0;
