// PROTOTYPE (src/shell/prototype-stops/variant.ts). Another stop to go on from, out of a pause, by three designs.

import { countryOf } from "../content/countries.ts";
import { loadRouteCard } from "../content/route-package.ts";
import { attr, need } from "../shell/dom.ts";
import { means, stationField } from "../shell/prototype-stops/field.ts";
import { strip } from "../shell/prototype-stops/strip.ts";
import { variant } from "../shell/prototype-stops/variant.ts";
import { loadRailway, trainIn } from "../shell/railway.ts";
import { made } from "../shell/screen.ts";
import { endFrom, wayBetween } from "../shell/stretch.ts";
import { placeOn, unstepped, Ways } from "../shell/ways.ts";
import { openOver } from "./over-drive.ts";

import "../shell/prototype-stops/prototype.css";

import type { NetworkPaths } from "../../schemas/types.js";
import type { Place } from "../shell/earth.ts";
import type { Track } from "../shell/ways.ts";
import type { Drive } from "./drive.ts";

export function pausedBy({ calls, end, onFrom }: Pick<Drive, "calls" | "end" | "onFrom">, next: string, distanceM: number, closed: () => void): void {
  const v = variant(), last = calls.length - 1, n = Math.max(0, calls.findIndex((c) => c.name === next)), train = Math.max(0, calls[n].m - distanceM);
  let at = Math.min(last - 1, n);
  const go = () => { location.href = onFrom(at); };
  const sheet = made(`<section class="column settings elsewhere proto-keys${v === "A" ? " proto-two" : ""}" tabindex="-1" data-first><p class="facts"></p><p class="small"></p><p class="go"><button class="start">Go on from here</button></p></section>`), facts = need(".facts", sheet);
  const line = v === "C" ? strip({ calls, at, to: last, ends: ["on"], train, changed(a) { at = a; say(); } }) : null;
  const field = v === "A" ? stationField({
    label: "Go on from", value: calls[at].name, options: (typed) => calls.slice(0, last).map((c) => ({ name: c.name, note: c.dep! })).filter((c) => means(typed, c.name)),
    picked(c) { set(calls.findIndex((d) => d.name === c.name)); sheet.focus(); }, asking(on) { sheet.classList.toggle("asking", on); },
  }) : null;
  if (line) facts.before(line.root);
  if (field) facts.before(field.root, field.list);
  const map = v === "B" ? mapOf() : null;
  function set(i: number) { at = Math.max(0, Math.min(last - 1, i)); say(); }
  function say() {
    const to = endFrom(at, end, last);
    field?.set(calls[at].name);
    facts.hidden = v === "C";
    facts.innerHTML = `${v === "B" ? `From <b>${attr(calls[at].name)}</b> to ` : "To "}${attr(calls[to].name)}: ${wayBetween(calls, at, to)}.`;
    need(".small", sheet).textContent = `The train stands at ${calls[at].name}, shortly before ${calls[at].dep}. The score begins anew.`;
    draw?.();
  }
  let draw: (() => void) | null = null;

  // ── B: the line as the map has it ──
  function mapOf() {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "proto-map");
    void wayOfDrive(calls.map((c) => c.name)).then(({ points, stops, trainAt }) => {
      const flat = (p: Place) => [p.lon * Math.cos((points[0].lat * Math.PI) / 180), -p.lat], all = points.map(flat), [xs, ys] = [0, 1].map((k) => all.map((p) => p[k])), [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      draw = () => {
        // Clear of the words at the left, and of the display at the right.
        const [l, t, w, h] = [innerWidth * 0.34, 100, innerWidth * 0.44, innerHeight - 220], k = Math.min(w / (x1 - x0 || 1e-9), h / (y1 - y0 || 1e-9)), put = (p: Place) => { const [x, y] = flat(p); return [l + (w - k * (x1 - x0)) / 2 + k * (x - x0), t + (h - k * (y1 - y0)) / 2 + k * (y - y0)]; };
        const to = endFrom(at, end, last), path = (a: number, b: number) => points.slice(a, b + 1).map((p) => put(p).map((c) => c.toFixed(1)).join()).join(" "), taken: number[][] = [];
        const [tx, ty] = put(trainAt(train));
        const named = [at, to, 0, last, ...calls.keys()].filter((i, j, them) => them.indexOf(i) === j).flatMap((i) => { const [x, y] = put(points[stops[i]]), box = [x, y - 10, x + 16 + calls[i].name.length * 8.5, y + 10]; if (taken.some((b) => b[0] < box[2] && b[2] > box[0] && b[1] < box[3] && b[3] > box[1])) return []; taken.push(box); return [i]; });
        svg.innerHTML = `<polyline class="way" points="${path(0, points.length)}"/><polyline class="way lit" points="${path(stops[at], stops[to])}"/>${calls.map((c, i) => { const [x, y] = put(points[stops[i]]); return `<g class="stop${i === at ? " on" : ""}" data-i="${i}" transform="translate(${x.toFixed(1)} ${y.toFixed(1)})"><circle class="reach" r="15"/><circle r="${i === at ? 8 : 5.5}"/><text x="14" y="5"${named.includes(i) ? "" : ' style="display:none"'}>${attr(c.name)}</text></g>`; }).join("")}<g class="train" transform="translate(${tx.toFixed(1)} ${ty.toFixed(1)})"><rect x="-26" y="-7" width="20" height="14" rx="3"><title>The train</title></rect></g>`;
        svg.querySelectorAll<SVGGElement>(".stop").forEach((g) => { g.onclick = () => { const i = Number(g.dataset.i); if (i === at) go(); else if (i < last) set(i); }; });
      };
      draw();
    }).catch((err: unknown) => console.error("prototype, the line:", err));
    return svg;
  }

  say();
  need(".start", sheet).onclick = go;
  openOver({
    label: "Go on from another stop", sheet, closed, keys: v === "A" ? "space or type a stop   enter go on from there   esc back" : "← → stop   enter go on from there   esc back",
    does(deed) {
      if (deed === "open") { go(); return; }
      const by = { next: 1, later: 1, before: -1, earlier: -1 }[deed as "next"];
      if (by && line) line.by("on", by); else if (by) set(at + by);
    },
  });
  if (map) sheet.before(map);
  // Typing goes to the field, before the overlay makes anything of it.
  if (field) sheet.addEventListener("keydown", (e) => { if (e.target === sheet && (/^\p{L}$/u.test(e.key) || e.key === " ") && !e.metaKey && !e.ctrlKey) { e.stopPropagation(); if (e.key === " ") e.preventDefault(); field.input.focus(); } });
}

/** The way of this drive over the land, and where on it its stops and the train are. */
async function wayOfDrive(names: string[]): Promise<{ points: Place[]; stops: number[]; trainAt(m: number): Place }> {
  const params = new URLSearchParams(location.search), json = <T>(url: string) => fetch(url).then((r) => r.json() as Promise<T>), file = (name: string) => json<never>(`assets/map/${name}`);
  const nearest = (points: Place[], p: Place) => points.reduce((best, q, i) => (Math.hypot(q.lon - p.lon, q.lat - p.lat) < Math.hypot(points[best].lon - p.lon, points[best].lat - p.lat) ? i : best), 0);
  if (params.has("route")) {
    const id = params.get("route")!, [films, { meta }] = await Promise.all([file("films.json") as Promise<Record<string, [number[], number[]]>>, loadRouteCard(id)]), [lon, lat] = films[id].map((s) => unstepped(s, 1e-5)), rough = lon.map((v, i) => ({ lon: v, lat: lat[i] }));
    const points = rough.flatMap((p, i) => (i ? Array.from({ length: 12 }, (_, k) => ({ lon: p.lon + ((rough[i - 1].lon - p.lon) * (11 - k)) / 12, lat: p.lat + ((rough[i - 1].lat - p.lat) * (11 - k)) / 12 })) : [p]));
    const placed = meta.stations.map((s) => ({ km: s.km * 1000, i: nearest(points, { lat: s.lat!, lon: s.lon! }) })), stops = names.map((name) => placed[meta.stations.findIndex((s) => s.name === name)].i);
    return { points, stops, trainAt(m) { const b = Math.max(1, placed.findIndex((s, i) => i > 0 && s.km >= m)), [p, q] = [placed[b - 1], placed[b]]; return points[Math.round(p.i + ((m - p.km) / (q.km - p.km || 1)) * (q.i - p.i))]; } };
  }
  const country = countryOf(params.get("country")), rail = await loadRailway(country), t = trainIn(rail, Number(params.get("service")), params.get("date")!)!;
  const way = new Ways(await json<NetworkPaths>(`${country.folder}network/paths.json`), await (file(country.id === "portugal" ? "track.json" : `track-${country.id}.json`) as Promise<Track>)).of(t.calls.map((c) => c.station.id))!;
  return {
    points: way.lon.map((lon, i) => ({ lon, lat: way.lat[i] })), stops: way.at.map((m) => Math.max(0, way.m.findIndex((v) => v >= m))),
    trainAt(m) { const b = Math.max(1, t.calls.findIndex((c, i) => i > 0 && c.m >= m)), [p, q] = [t.calls[b - 1].m, t.calls[b].m], f = (m - p) / (q - p || 1); return placeOn(way, way.at[b - 1] + f * (way.at[b] - way.at[b - 1])); },
  };
}
