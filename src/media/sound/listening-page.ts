// sound.html: every train over the same run, from any place, or driven by hand. Dev server only.

import { loadTrain } from "../../content/trains.ts";
import { DRIVER, NOWHERE } from "./scene.ts";
import { CAMERAS, postAt, standardRun } from "./standard-run.ts";
import { soundTrain } from "./train.ts";
import { createNode, RATE } from "./train-sound.ts";

import type { Ear, Shot } from "./scene.ts";
import type { StandardRun } from "./standard-run.ts";
import type { ToCore } from "./worklet.ts";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const TRAINS = Object.keys(import.meta.glob("/trains/*/profile.yaml", { query: "?url" })).map((p) => p.split("/")[2]);
const PLACES = [["cab", "In the cab"], ["riding", "Outside, riding along"], ["side", "Outside, from the side"], ["lineside", "Beside the track, as it passes"]] as const;
type Place = (typeof PLACES)[number][0];
const SHOTS: [Shot | "tunnel", string][] = [["horn", "Horn (hold)"], ["air", "Brake air on"], ["release", "Brake air off"], ["dump", "Emergency brake"], ["squeal", "Squeal"], ["stop", "The last jerk"], ["switch", "Over a switch"], ["joint", "Over a joint"], ["doorsOpen", "Doors open"], ["doorsClose", "Doors close"], ["compressor", "Compressor"], ["tunnel", "Tunnel all the way"],
  ["warn", "Game: near the limit"], ["over", "Game: over the limit"], ["brake", "Game: brake for a limit"], ["emergency", "Game: emergency"], ["buzzer", "Game: the device that watches the Driver"], ["ats", "Game: ATS-SW, before a red signal"], ["chime", "Game: departure chime"]];

let train = new URLSearchParams(location.search).get("train") ?? TRAINS[0], place: Place = "cab", playing = false, byHand = false, atS = 0, tunnel = false, turn = 0;
let ctx: AudioContext | null = null, out: GainNode;
interface Loaded { run: StandardRun; lengthM: number; node: AudioWorkletNode; gate: GainNode; stats: Record<string, unknown> }
let loaded: Loaded | null = null;
const hand = { posM: 0, velMs: 0, speed: 0, power: 0, brake: 0 }, tell = (m: ToCore) => loaded?.node.port.postMessage(m);

function earAt(run: StandardRun, posM: number, lengthM: number): Ear {
  if (place === "cab") return DRIVER;
  if (place !== "lineside") return CAMERAS[place];
  const post = byHand ? { atM: Math.round((posM + 60) / 400) * 400, rightM: 8 } : postAt(run, posM, lengthM);
  return { inCab: false, aheadM: 0, upM: 1.7, yaw: -Math.PI / 2, ...post };
}

/** Makes the sounds of the chosen train, unless another has been chosen meanwhile. */
async function load(): Promise<void> {
  const mine = ++turn, old = loaded;
  loaded = null;
  if (old) { old.gate.gain.setTargetAtTime(0, ctx!.currentTime, 0.02); setTimeout(() => old.node.disconnect(), 200); }
  $("what").textContent = "Making the sounds…";
  try {
    const profile = await loadTrain(train), { lengthM } = soundTrain(profile), run = standardRun(profile.physics, lengthM), posM = byHand ? 0 : run.at(atS).posM;
    const node = await createNode(ctx!, profile, 1, byHand ? NOWHERE : run.world, earAt(run, posM, lengthM), posM);
    if (mine !== turn) return;
    const gate = ctx!.createGain(), it: Loaded = { run, lengthM, node, gate, stats: {} };
    node.port.onmessage = ({ data }) => { it.stats = data; };
    node.connect(gate).connect(out);
    loaded = it;
    $("what").textContent = "";
    $<HTMLInputElement>("time").max = String(run.lengthS);
    $("marks").replaceChildren(...run.marks.map(({ atS: at, what }) => button(what, () => seek(at + 0.01))));
  } catch (err) {
    console.error(err);
    $("trouble").textContent = `The sounds could not be made: ${err instanceof Error ? err.message : err}`;
  }
}
function seek(s: number): void { atS = s; if (loaded) tell({ put: loaded.run.at(s).posM }); }

async function play(on: boolean): Promise<void> {
  if (!ctx) {
    ctx = new AudioContext({ sampleRate: RATE });
    out = ctx.createGain();
    out.gain.value = Number($<HTMLInputElement>("volume").value);
    out.connect(ctx.destination);
  }
  void ctx.resume();
  playing = on;
  show();
  if (!loaded) await load();
}

// ── The buttons ───────────────────────────────────────────────────────────
function button(text: string, on: () => void): HTMLButtonElement { const b = document.createElement("button"); b.textContent = text; b.onclick = on; return b; }
function choice(box: string, all: readonly (readonly [string, string])[], set: (v: string) => void): void {
  $(box).replaceChildren(...all.map(([id, name]) => { const b = button(name, () => { set(id); show(); }); b.dataset.id = id; return b; }));
}
choice("trains", TRAINS.map((id) => [id, id.replace(/^cp-(u\w+-|c\w+-|l\w-)?/, "")] as const), (id) => { if (id !== train) { train = id; atS = 0; if (ctx) void load(); } });
choice("places", PLACES, (v) => { place = v as Place; });
function shot(kind: Shot | "tunnel"): void {
  if (kind === "tunnel") { tunnel = !tunnel; show(); } else tell({ shot: kind });
}
$("shots").replaceChildren(...SHOTS.map(([kind, name]) => {
  const b = button(name, () => { if (kind !== "horn") void play(true).then(() => shot(kind)); });
  b.dataset.id = kind;
  if (kind === "horn") { b.onpointerdown = () => { void play(true).then(() => shot("horn")); }; b.onpointerup = b.onpointerleave = () => shot("hornOff"); }
  return b;
}));

function show(): void {
  const press = (box: string, id: string) => { for (const b of $(box).querySelectorAll("button")) b.setAttribute("aria-pressed", String(b.dataset.id === id)); };
  press("trains", train); press("places", place);
  $("shots").querySelector('[data-id="tunnel"]')!.setAttribute("aria-pressed", String(tunnel));
  $("go").textContent = playing ? "Pause" : "Play";
  $("mode").setAttribute("aria-pressed", String(byHand));
  $("run").hidden = byHand; $("hand").hidden = !byHand;
  void loadTrain(train).then((t) => { if (t.id === train) $("held").textContent = `${t.name}. Measured against ${t.sound.heldAgainst}.`; }, () => {});
}
$("go").onclick = () => void play(!playing);
$("mode").onclick = () => { byHand = !byHand; hand.posM = 0; show(); if (ctx) void load(); };
$<HTMLInputElement>("time").oninput = (e) => seek(Number((e.target as HTMLInputElement).value));
$<HTMLInputElement>("volume").oninput = (e) => out?.gain.setTargetAtTime(Number((e.target as HTMLInputElement).value), ctx!.currentTime, 0.02);
for (const k of ["speed", "power", "brake"] as const) $<HTMLInputElement>(k).oninput = (e) => {
  hand[k] = Number((e.target as HTMLInputElement).value);
  if (k === "power" && hand.power) { hand.brake = 0; $<HTMLInputElement>("brake").value = "0"; }
  if (k === "brake" && hand.brake) { hand.power = 0; $<HTMLInputElement>("power").value = "0"; }
};
addEventListener("keydown", (e) => {
  if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
  const k = e.key.toLowerCase();
  if (k === "v") { place = PLACES[(PLACES.findIndex(([id]) => id === place) + 1) % PLACES.length][0]; show(); }
  else if (k === "h") void play(true).then(() => shot("horn"));
  else if (k === " " && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); void play(!playing); }
});
addEventListener("keyup", (e) => { if (e.key.toLowerCase() === "h") shot("hornOff"); });

// ── The run goes on ───────────────────────────────────────────────────────
let last = 0, blown = false;
function frame(now: number): void {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (loaded) {
    const { run, lengthM, stats } = loaded;
    if (playing && byHand) { hand.velMs += Math.max(-6 * dt, Math.min(6 * dt, hand.speed / 3.6 - hand.velMs)); hand.posM += hand.velMs * dt; }
    else if (playing) { if (atS + dt < run.lengthS) atS += dt; else { playing = false; seek(0); show(); } }
    const m = byHand ? { posM: hand.posM, velMs: hand.velMs, notch: hand.brake ? -hand.brake : hand.power, horn: false } : run.at(atS);
    if (!byHand && m.horn !== blown) { blown = m.horn; tell({ shot: blown ? "horn" : "hornOff" }); }
    tell({ tell: { posM: m.posM, velMs: m.velMs, notch: m.notch, ear: earAt(run, m.posM, lengthM), live: playing, room: tunnel ? "tunnel" : null } });
    $("kmh").textContent = String(Math.round(m.velMs * 3.6));
    $("handle").textContent = m.notch > 0 ? `Power ${m.notch}` : m.notch <= -5 ? "Emergency brake" : m.notch < 0 ? `Brake ${-m.notch}` : "Coasting";
    $("revs").textContent = stats.revs ? `${Math.round(Number(stats.revs))} rpm` : "";
    $("what").textContent = byHand ? "" : run.marks.findLast((k) => k.atS <= atS)?.what ?? "";
    if (document.activeElement !== $("time")) $<HTMLInputElement>("time").value = String(atS);
  }
  $("speedOut").textContent = `${hand.speed} km/h`; $("powerOut").textContent = hand.power ? String(hand.power) : "off"; $("brakeOut").textContent = hand.brake === 5 ? "emergency" : hand.brake ? String(hand.brake) : "off";
  requestAnimationFrame(frame);
}
show();
requestAnimationFrame(frame);
/** For whoever measures it in a browser. */
Object.assign(window, { __sound: { get loaded() { return loaded; }, get ctx() { return ctx; }, get out() { return out; } } });
