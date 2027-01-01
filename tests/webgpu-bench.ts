// PROTOTYPE — times places of the game with either renderer, by turns, each in a browser of its own: node tests/webgpu-bench.ts <port> <place> … [options]
//   a place: drive[@metres][,keys=v][,part=cab][,look=plain], as 19221/2026-12-30@9000
//   --kinds webgl,webgpu   --runs N   --seconds N   --ratio 2   --chrome | --webkit   --out FILE (JSON, a line a run)   --shoot DIR
// Firefox has no WebGPU when Playwright starts it, so it is started by itself here, without a window.

import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";

import { chromium, firefox, webkit } from "playwright-core";

import { addressOf } from "./game-page.ts";

const { values: o, positionals: [port, ...places] } = parseArgs({ allowPositionals: true, options: {
  kinds: { type: "string", default: "webgl,webgpu" }, runs: { type: "string", default: "1" }, seconds: { type: "string", default: "4" }, ratio: { type: "string", default: "2" }, chrome: { type: "boolean", default: false }, webkit: { type: "boolean", default: false },
  out: { type: "string" }, shoot: { type: "string" }, more: { type: "string", default: "" }, patience: { type: "string", default: "90" },
} });
const PREFS = { "layers.gpu-process.allow-headless": true, "layout.css.devPixelsPerPx": o.ratio, "layout.frame_rate": 0, "browser.shell.checkDefaultBrowser": false, "browser.aboutwelcome.enabled": false, "datareporting.policy.dataSubmissionEnabled": false, "app.update.enabled": false, "privacy.reduceTimerPrecision": false, "toolkit.startup.max_resumed_crashes": -1 };
/** On a Mac it does not start beside a Firefox that is open, unless it has a home of its own. The profile in it is new every time. */
const HOME = path.join(process.env.WEBGPU_TMP ?? os.tmpdir(), "ffhome");
fs.mkdirSync(HOME, { recursive: true });
const r = (v: unknown) => (typeof v === "number" ? Math.round(v * 100) / 100 : v);

/** Opens a page and waits for what it tells. */
async function visit(address: string): Promise<Record<string, any>> {
  let heard: (what: Record<string, any>) => void;
  const answer = new Promise<Record<string, any>>((done) => { heard = done; });
  const server = http.createServer((q, s) => { let body = ""; q.on("data", (d) => { body += d; }).on("end", () => { s.end(); if (body) heard(JSON.parse(body)); }); }).listen(0);
  await new Promise((done) => server.once("listening", done));
  const url = `${address}&told=${encodeURIComponent(`http://localhost:${(server.address() as { port: number }).port}/`)}`, timer = setTimeout(() => heard({ failed: `nothing told after ${o.patience} s` }), Number(o.patience) * 1000);
  let end: () => Promise<void> | void;
  if (o.chrome || o.webkit) {
    const browser = await (o.chrome ? chromium.launch({ executablePath: chromium.executablePath(), args: ["--enable-gpu", "--use-angle=metal", "--enable-webgpu-developer-features"] }) : webkit.launch()), page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: Number(o.ratio) });
    end = () => browser.close();
    await page.goto(url);
  } else {
    const home = fs.mkdtempSync(path.join(process.env.WEBGPU_TMP ?? os.tmpdir(), "ff-"));
    fs.writeFileSync(path.join(home, "user.js"), Object.entries(PREFS).map(([k, v]) => `user_pref(${JSON.stringify(k)}, ${JSON.stringify(v)});`).join("\n"));
    const it = spawn(firefox.executablePath(), ["--headless", "--no-remote", "--profile", home, "--window-size=1300,860", url], { env: { ...process.env, CFFIXED_USER_HOME: HOME }, stdio: "ignore" }), over = new Promise((done) => it.once("exit", done));
    end = async () => { it.kill(); await over; await new Promise((done) => setTimeout(done, 1500)); try { fs.rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch { /* still being written to */ } };
  }
  const told = await answer;
  clearTimeout(timer); server.close();
  await end();
  return told;
}

for (const place of places) for (let run = 0; run < Number(o.runs); run++) for (const kind of run % 2 ? o.kinds.split(",").reverse() : o.kinds.split(",")) {
  const [where, ...words] = place.split(","), [drive, at] = where.split("@"), began = performance.now();
  const told = await visit(`http://localhost:${port}/${/^(triangles|faults)$/.test(place) ? `webgpu-${place}.html?` : addressOf(drive)}&bench=${kind}&seconds=${o.seconds}&ratio=${o.ratio}${at ? `&at=${at}` : ""}${words.map((w) => `&${w}`).join("")}${o.more}${o.shoot ? "&shoot" : ""}`);
  if (o.shoot && told.picture) { fs.mkdirSync(o.shoot, { recursive: true }); fs.writeFileSync(path.join(o.shoot, `${place.replace(/[/@,=]/g, "-")}-${kind}.png`), Buffer.from(told.picture.split(",")[1], "base64")); }
  delete told.picture;
  const row = { place, run, browser: o.chrome ? "chrome" : o.webkit ? "webkit" : "firefox", ...told, tookS: (performance.now() - began) / 1000 };
  if (o.out) fs.appendFileSync(o.out, `${JSON.stringify(row)}\n`);
  console.log(place, kind, told.failed ?? Object.entries(told).filter(([k]) => !["kind", "look", "part"].includes(k)).map(([k, v]) => `${k} ${typeof v === "object" ? JSON.stringify(v) : r(v)}`).join("  "));
}
