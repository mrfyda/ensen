// ─────────────────────────────────────────────────────────────────────────
//  CONTENT INVARIANTS — the checks JSON Schema cannot express, in one place.
//
//  A schema catches SHAPE, and the shape is the easy half. JSON Schema cannot
//  say "these samples run forwards in time", "this marker lies beyond the
//  previous one", "this id matches its directory", or "the sourced ceiling and
//  the enforced ceiling are the same number" — and every one of those, wrong,
//  breaks the warp or the scoring SILENTLY while validating perfectly.
//
//  Two callers, deliberately the same code:
//    • `pnpm schema:check` (tools/schema-validate.js) — ajv shape + these +
//      the handful that need the filesystem (does trains/<unit>/ exist, is the
//      unit photo actually there)
//    • the engine, at content load time — route-package.ts, trains/trains.ts
//      and lines-catalogue.ts run these on every Route/Unit/line they fetch
//
//  The second caller is the reason this module has no dependencies and never
//  touches `node:fs`: content is fetched at run time now (ensen#9 D2), so a
//  contributor's typo has to fail in the browser too — loudly, naming the file
//  — rather than warping every distance below it in silence.
// ─────────────────────────────────────────────────────────────────────────

import type {
  LinesCatalogue, NetworkFilms, NetworkPaths, NetworkPiece, NetworkSignals, RailwayNetwork, RouteConfig, RouteMeta, RouteTelemetry, RouteTrack, Scenery, SceneryGround,
  SceneryThings, Timetable, TrainAssignments, TrainProfile,
} from "../../schemas/types.js";

/** `id` is the directory the content lives in — what its own id must match. */
export interface InvariantOpts {
  id?: string;
  /** The HUD skin ids this build ships (profiles only). */
  skins?: Set<string>;
  /** The exterior model ids this build ships (profiles only). */
  models?: Set<string>;
}

// ── the measured series ───────────────────────────────────────────────────
export function telemetryProblems(data: RouteTelemetry, { id }: InvariantOpts = {}): string[] {
  const errs: string[] = [];
  const k = data.keyframes || [];
  for (let i = 1; i < k.length; i++) {
    // The integration is a trapezoid rule over t. A series that repeats or goes
    // backwards still integrates — to a wrong distance.
    if (!(k[i].t > k[i - 1].t)) {
      errs.push(`keyframes[${i}]: source time must run forwards (${k[i - 1].t} → ${k[i].t})`);
      if (errs.length > 5) break;
    }
  }
  if (k.length && k[0].t !== 0) {
    errs.push(`keyframes[0]: the series must start at t=0, got ${k[0].t}`
      + " — the engine integrates from frame 0, so a later start silently shifts every distance");
  }
  return errs.map((e) => (id ? `${id}: ${e}` : e));
}

// ── the authored Route config ─────────────────────────────────────────────
export function routeProblems(data: RouteConfig, { id }: InvariantOpts = {}): string[] {
  const errs: string[] = [];
  if (id && data.id !== id) {
    errs.push(`id "${data.id}" must match the directory name "${id}"`
      + " — every other path in the package is derived from it");
  }
  const amb = data.environment?.ambience;
  if (amb) {
    for (let i = 1; i < amb.length; i++) {
      if (!(amb[i].t > amb[i - 1].t)) {
        errs.push(`environment.ambience[${i}]: beds must be in increasing source time`);
      }
    }
  }
  const trig = data.environment?.triggers;
  if (trig) {
    for (let i = 1; i < trig.length; i++) {
      if (!(trig[i].t >= trig[i - 1].t)) {
        errs.push(`environment.triggers[${i}]: triggers must be in increasing source time`
          + " — they fire when the cursor CROSSES t going forward, so an out-of-order one never fires");
      }
    }
  }
  return errs;
}

// ── the Service card: stop table, limits, anchor ──────────────────────────
export function metaProblems(data: RouteMeta, { id }: InvariantOpts = {}): string[] {
  const errs: string[] = [];
  if (id && data.id !== id) {
    errs.push(`id "${data.id}" must match the directory name "${id}"`);
  }

  // Chainage must advance down the stop table.
  const st = data.stations || [];
  for (let i = 1; i < st.length; i++) {
    if (st[i].km < st[i - 1].km) {
      errs.push(`stations[${i}] (${st[i].name}): km must not go backwards (${st[i - 1].km} → ${st[i].km})`);
    }
  }

  // Every station needs SOME time or it cannot be placed, except the ones
  // deliberately left unmeasured (t: null on a passed station).
  st.forEach((s, i) => {
    const has = s.arr != null || s.dep != null || s.t != null;
    const deliberatelyNull = "t" in s || "arr" in s || "dep" in s;
    if (!has && !deliberatelyNull) {
      errs.push(`stations[${i}] (${s.name}): carries no arr/dep/t — it cannot be placed on the line`);
    }
  });

  // Coordinates that do not say how they were placed read as surveyed. These
  // are hand-placed to ~100 m or lifted from station infoboxes, and the map
  // they draw is stylized — so the sourcing travels with them (ensen#9 D8).
  if (st.some((s) => s.lat != null) && !data.stationsGeo) {
    errs.push("stations carry lat/lon but there is no stationsGeo note saying where the"
      + " coordinates came from and how exact they are");
  }

  // Measured source times must run forwards, or a marker lands behind its
  // predecessor and the Service is unrunnable.
  // The predicate is a type guard so what follows can compare the times as
  // numbers: a station deliberately left unmeasured carries t: null, and those
  // are dropped here rather than defaulted to 0 — which would read as "this
  // station is at the start of the line".
  const times = st
    .map((s, i) => ({ i, name: s.name, t: s.arr != null ? s.arr : s.dep != null ? s.dep : s.t }))
    .filter((s): s is { i: number; name: string; t: number } => s.t != null);
  for (let j = 1; j < times.length; j++) {
    if (!(times[j].t > times[j - 1].t)) {
      errs.push(`stations[${times[j].i}] (${times[j].name}): source time must run forwards `
        + `(${times[j - 1].name} at ${times[j - 1].t} → ${times[j].t})`);
    }
  }

  // The limits map: ordered, non-overlapping, on the line.
  const lim = data.limits || [];
  let prevTo = -Infinity;
  const lastKm = st.length ? st[st.length - 1].km : Infinity;
  lim.forEach((l, i) => {
    if (!(l.toKm > l.fromKm)) errs.push(`limits[${i}]: ${l.fromKm}–${l.toKm} km does not run forwards`);
    if (l.fromKm < prevTo - 1e-9) errs.push(`limits[${i}]: overlaps the previous entry (starts ${l.fromKm}, previous ended ${prevTo})`);
    prevTo = l.toKm;
    if (l.toKm > lastKm + 1e-9) errs.push(`limits[${i}]: ends at ${l.toKm} km, past the end of the line (${lastKm} km)`);
  });

  // The anchor must land inside the Recording it anchors.
  if (data.anchor && times.length) {
    const lastT = times[times.length - 1].t;
    if (data.anchor.sourceT > lastT) {
      errs.push(`anchor.sourceT ${data.anchor.sourceT} lies past the last measured station time ${lastT}`);
    }
  }

  // play.stops must agree with the stop table, or the shell advertises a
  // different service from the one that gets scored.
  //
  // A "stop" is a stand the train MAKES, which is one per ARRIVAL — the origin
  // is where the run begins, already at rest, so it is not one. ADR-0009's own
  // accounting fixes this: the 17-station Alcântara Route scores 16 arrivals +
  // 16 departures (punctuality.samples = 32) over "16 station stops". So the
  // count is stations - 1, and the two Routes that published a stop per STATION
  // were each advertising one stand too many.
  if (data.play && st.length) {
    const flagged = st.filter((s) => s.stop).length;
    const expected = flagged > 0 ? st.length - 1 : 0;
    if (data.play.stops !== expected) {
      errs.push(`play.stops says ${data.play.stops}, but ${st.length} stations with `
        + `${flagged} flagged as stops means ${expected} stands are made `
        + "(the origin is not a stop — it is where the run begins)");
    }
  }
  return errs;
}

// ── the Unit ──────────────────────────────────────────────────────────────
export function trackProblems(data: RouteTrack): string[] {
  const errs: string[] = [];
  for (let i = 1; i < data.fit.length; i++) {
    if (!(data.fit[i][0] > data.fit[i - 1][0] && data.fit[i][1] > data.fit[i - 1][1])) {
      errs.push(`fit[${i}]: both distances must increase — a train would stand still or run backwards there`);
    }
  }
  for (const [what, { points, z }] of [
    ["path", { points: data.path, z: data.pathZ }] as const,
    ...data.tracks.map((t, i) => [`tracks[${i}]`, t] as const),
    ...data.bridges.map((b, i) => [`bridges[${i}]`, b] as const),
    ...data.platforms.map((p, i) => [`platforms[${i}]`, { points: p.outline, z: p.z }] as const),
  ]) {
    if (z.length !== points.length / 2) errs.push(`${what}: ${z.length} heights for ${points.length / 2} points`);
  }
  if (data.ground.z.length % data.ground.across.length) errs.push("ground.z: the last row is incomplete");
  return errs;
}

// `skins` is the set of HUD skin ids the build actually ships (D4: skins are
// first-party code). Passed in rather than imported, so this module stays pure
// and the check still catches the failure that is otherwise invisible — a
// profile naming a skin nobody bundled just draws no cab at all.
/** What the sound would get wrong without a word: wheels that are not under the train, or two kinds of drive at once. */
function soundProblems({ cars = [], sound, spec }: TrainProfile): string[] {
  const errs: string[] = [], longM = cars.reduce((sum, c) => sum + c.lengthM, 0);
  if (spec?.lengthM && Math.abs(longM - spec.lengthM) > 0.2) errs.push(`the cars come to ${longM.toFixed(2)} m and spec.lengthM is ${spec.lengthM}`);
  cars.forEach(({ lengthM, bogies }, i) => bogies.forEach(({ atM, axlesM }, k) => {
    // A bogie two cars share stands at the end of the one it is listed with.
    if (atM > lengthM || atM - axlesM / 2 < 0 || (k && atM <= bogies[k - 1].atM)) errs.push(`cars[${i}].bogies[${k}] is not under its car, or not in order`);
  }));
  if (!sound) return errs;
  if (!sound.motors === !sound.engine) errs.push("sound needs exactly one of motors / engine: what is heard of the drive");
  const { motors, engine } = sound;
  if (motors?.kind === "inverter" && !(motors.hzPerKmh && motors.pulses?.length)) errs.push("sound.motors: an inverter needs hzPerKmh and pulses");
  if (motors && motors.kind !== "inverter" && !motors.beat) errs.push(`sound.motors: a ${motors.kind} needs its beat`);
  if (motors && !cars.some((c) => c.bogies.some((b) => b.driven))) errs.push("no bogie is driven, so no motor is heard");
  for (const [i, m] of (engine?.atM ?? []).entries()) if (m > longM) errs.push(`sound.engine.atM[${i}] is behind the train`);
  for (const list of [motors?.pulses, engine?.stages]) list?.forEach((it, i) => { if (i && (it.toKmh ?? Infinity) <= (list[i - 1].toKmh ?? Infinity)) errs.push("sound: pulses and stages must be in order of speed"); });
  return errs;
}

export function profileProblems(data: TrainProfile, { id, skins, models }: InvariantOpts = {}): string[] {
  const errs: string[] = [];
  if (id && data.id !== id) {
    errs.push(`id "${data.id}" must match the directory name "${id}"`);
  }
  const te = data.physics?.teCurve;
  if (te) {
    if (te[0].kmh !== 0) {
      errs.push("physics.teCurve[0].kmh must be 0 — the curve is normalized to the starting TE,"
        + " so a curve that does not start at rest rescales every acceleration");
    }
    for (let i = 1; i < te.length; i++) {
      if (!(te[i].kmh > te[i - 1].kmh)) errs.push(`physics.teCurve[${i}]: speeds must increase`);
    }
  }
  // The unit ceiling appears twice — as the spec figure and as the engine clamp.
  const specMax = data.spec?.maxSpeedKmh, physMax = data.physics?.maxSpeed;
  if (specMax != null && physMax != null && specMax !== physMax) {
    errs.push(`spec.maxSpeedKmh (${specMax}) and physics.maxSpeed (${physMax}) disagree`
      + " — the sourced ceiling and the enforced ceiling must be the same number");
  }
  // A device measures its cadence in ONE unit. Both would leave the engine
  // picking, and neither leaves it counting nothing — the device would never
  // alert, which is indistinguishable from a Unit that carries no device.
  const safety = data.safety;
  if (safety) {
    const byTime = safety.cadenceS != null, byDist = safety.cadenceM != null;
    if (byTime === byDist) {
      errs.push(`safety needs exactly one of cadenceS / cadenceM (has ${byTime ? "both" : "neither"})`
        + " — a device whose trigger is time counts seconds and one whose trigger is distance counts metres,"
        + " and a device counting nothing never alerts at all");
    }
    // An alert that outlasts its own cadence never resolves: the device would
    // re-arm into its own live alert and the Player could never be back in the
    // clear. Only checkable against a time cadence — an alert window in seconds
    // and a cadence in metres are not comparable without a speed.
    if (byTime && !(safety.alertS < safety.cadenceS!)) {
      errs.push(`safety.alertS (${safety.alertS}) must be shorter than safety.cadenceS (${safety.cadenceS})`
        + " — an alert window that outlasts the cadence can never be answered back to a settled state");
    }
  }
  errs.push(...soundProblems(data));
  if (skins && data.hud != null && !skins.has(data.hud)) {
    errs.push(`hud "${data.hud}" is not a skin this build ships (have: ${[...skins].join(", ")})`
      + " — an unknown skin id draws no cab at all, which reads as hud: null");
  }
  if (models && data.model != null && !models.has(data.model)) {
    errs.push(`model "${data.model}" is not a Unit model this build ships (have: ${[...models].join(", ")})`);
  }
  return errs;
}

// ── the Lines catalogue ───────────────────────────────────────────────────
export function linesProblems(data: LinesCatalogue): string[] {
  const errs: string[] = [];
  const ids = new Set();
  for (const L of data.lines || []) {
    if (ids.has(L.id)) errs.push(`duplicate line id "${L.id}"`);
    ids.add(L.id);
    if (!L.services.includes(L.mapFrom)) {
      errs.push(`line "${L.id}": mapFrom "${L.mapFrom}" is not one of its services`
        + " — the corridor would be drawn from a Route the line does not offer");
    }
  }
  return errs;
}

// ── the national network ──────────────────────────────────────────────────
export function networkProblems(data: RailwayNetwork): string[] {
  const errs: string[] = [];
  let next = 1;
  for (const p of data.pieces) {
    if (p.sections && p.first !== next) errs.push(`piece ${p.id}: starts at section ${p.first}, not ${next} — a section number would point at the wrong piece`);
    next += p.sections;
  }
  return errs;
}

export function networkPieceProblems(data: NetworkPiece, { id }: InvariantOpts = {}): string[] {
  const errs: string[] = [];
  if (id && data.id !== id) errs.push(`id "${data.id}" does not match its file (${id})`);
  (data.sections ?? []).forEach((s, i, all) => {
    if (s.x.length !== s.y.length || s.x.length !== s.z.length) errs.push(`section ${s.id}: x, y and z differ in length`);
    if (i && s.id !== all[i - 1].id + 1) errs.push(`section ${s.id}: follows ${all[i - 1].id} — numbers must run on`);
    if (s.line != null && !data.lines[s.line]) errs.push(`section ${s.id}: no line ${s.line}`);
    for (const list of [s.limits, s.wires]) {
      if (list?.some((v, k) => k > 0 && v[0]! <= list[k - 1][0]!)) errs.push(`section ${s.id}: places must increase`);
    }
  });
  (data.platforms ?? []).forEach((p, i) => {
    if (p.x.length !== p.y.length || p.x.length !== p.z.length) errs.push(`platforms[${i}]: x, y and z differ in length`);
  });
  return errs;
}

export function networkPathsProblems(data: NetworkPaths): string[] {
  const errs: string[] = [], ids = new Set<string>();
  for (const p of data.paths) {
    if (ids.has(p.id)) errs.push(`duplicate path "${p.id}"`);
    ids.add(p.id);
    p.runs.forEach((r, i) => {
      if (r.sections.includes(0)) errs.push(`${p.id}: there is no section 0`);
      r.calls.forEach((c, k) => {
        if (k && c.at <= r.calls[k - 1].at) errs.push(`${p.id}: calls must follow one another along the run`);
        if (c.at < 0 || c.at > r.lengthM) errs.push(`${p.id}: a call off the end of its run`);
      });
      if (i && p.runs[i - 1].calls.at(-1)!.stop !== r.calls[0].stop) errs.push(`${p.id}: run ${i} does not start where the train changed ends`);
    });
  }
  return errs;
}

export function networkSignalsProblems(data: NetworkSignals): string[] {
  const errs: string[] = [], sections = new Map(data.sections.map((s) => [s.id, s]));
  const joint = (i: number, end: 0 | 1) => sections.get(Math.abs(i))!.joints[i > 0 ? end : 1 - end];
  data.signals.forEach((g, i) => {
    const s = sections.get(g.section);
    if (!s) errs.push(`signals[${i}]: stands on section ${g.section}, which is not listed`);
    else if (g.at > s.lengthM + 0.1) errs.push(`signals[${i}]: ${g.at} m along section ${g.section}, which is ${s.lengthM} m long`);
    if (!data.systems[g.system]) errs.push(`signals[${i}]: no system ${g.system}`);
  });
  data.loops.forEach((l, i) => {
    const way = [l.after, ...l.over, l.before].filter((v) => v != null);
    const unknown = way.filter((v) => !sections.has(Math.abs(v)));
    if (unknown.length) errs.push(`loops[${i}]: section ${unknown[0]} is not listed`);
    else if (way.some((v, k) => k > 0 && joint(way[k - 1], 1) !== joint(v, 0))) errs.push(`loops[${i}]: its track does not join up`);
    if (l.after == null && l.before == null) errs.push(`loops[${i}]: leads nowhere`);
  });
  return errs;
}

export function networkFilmsProblems(data: NetworkFilms): string[] {
  return data.films.flatMap(({ route, sections, at }) => [
    ...(sections.some(([id]) => !Number.isInteger(id) || !id) ? [`${route}: a section without a number`] : []),
    ...(sections.some(([, m], i) => i > 0 && m <= sections[i - 1][1]) ? [`${route}: sections must follow one another along the way`] : []),
    ...(at.some(([t, m], i) => i > 0 && (t <= at[i - 1][0] || m < at[i - 1][1])) ? [`${route}: the film's train must not run backwards`] : []),
  ]);
}

// ── the land beside the network, and what stands on it ────────────────────
export function sceneryProblems(data: Scenery): string[] {
  const ids = data.pieces.map((p) => p.id);
  return ids.filter((id, i) => ids.indexOf(id) !== i).map((id) => `duplicate piece "${id}"`);
}

/** Things stored as lists side by side: every list as long as there are things, and as many corners as were counted. */
function listProblems(what: string, d: { corners?: number[]; rings?: number[]; x: number[]; y: number[] }, each: Record<string, number[] | undefined>, corner: Record<string, number[]> = {}): string[] {
  const errs: string[] = [], sum = (v: number[]) => v.reduce((a, b) => a + b, 0);
  const points = d.corners ? sum(d.corners) : d.x.length, things = d.rings?.length ?? d.corners?.length ?? d.x.length;
  if (d.rings && sum(d.rings) !== d.corners!.length) errs.push(`${what}: ${d.corners!.length} outlines for ${sum(d.rings)} rings`);
  for (const [name, list] of Object.entries({ x: d.x, y: d.y, ...corner })) if (list.length !== points) errs.push(`${what}.${name}: ${list.length} places for ${points} corners`);
  for (const [name, list] of Object.entries(each)) if (list && list.length !== things) errs.push(`${what}.${name}: ${list.length} for ${things} things`);
  return errs;
}

export function sceneryGroundProblems(data: SceneryGround, { id }: InvariantOpts = {}): string[] {
  const errs: string[] = [];
  if (id && data.id !== id) errs.push(`id "${data.id}" does not match its file (${id})`);
  // Every split adds three blocks to the one there was; a block at the greatest depth has no digit of its own.
  const blocks = 1 + 3 * [...data.tree].filter((c) => c === "1").length;
  if (data.z.length % blocks) errs.push(`${data.z.length} heights do not go into ${blocks} blocks`);
  if (data.coarse?.some((i) => i >= blocks)) errs.push(`coarse: names a block past the last of ${blocks}`);
  if (data.water) errs.push(...listProblems("water", data.water, { level: data.water.level }));
  return errs;
}

export function sceneryThingsProblems(data: SceneryThings, { id }: InvariantOpts = {}): string[] {
  const { buildings: b, trees: t, rows: r, cover: c, roads: o, bridges: g, walls: w } = data, errs: string[] = [];
  if (id && data.id !== id) errs.push(`id "${data.id}" does not match its file (${id})`);
  if (b) errs.push(...listProblems("buildings", b, { h: b.h, kind: b.kind, from: b.from }));
  if (b?.name?.some(([i, n]) => i >= b.h.length || !data.names?.[n])) errs.push("buildings.name: names a building or a name that is not there");
  if (b?.base?.some(([i]) => i >= b.h.length)) errs.push("buildings.base: past the last building");
  if (t) errs.push(...listProblems("trees", t, { h: t.h, leaf: t.leaf }));
  if (r) errs.push(...listProblems("rows", r, { h: r.h, leaf: r.leaf }));
  if (c) errs.push(...listProblems("cover", c, { kind: c.kind, leaf: c.leaf }));
  if (o) errs.push(...listProblems("roads", o, { w: o.w, kind: o.kind }));
  if (g) errs.push(...listProblems("bridges", g, { w: g.w, kind: g.kind }, { z: g.z }));
  if (w) errs.push(...listProblems("walls", w, { h: w.h, kind: w.kind }));
  return errs;
}

// ── CP's timetable, and the trains that run it ────────────────────────────
export function timetableProblems(data: Timetable): string[] {
  const errs: string[] = [];
  const within = (what: string, i: number, list: unknown[]) => {
    if (i >= list.length) errs.push(`${what}: ${i} is past the end of a list of ${list.length}`);
  };
  data.patterns.forEach((p, i) => {
    p.stations.forEach((s) => within(`patterns[${i}].stations`, s, data.stations));
    if (p.m.length !== p.stations.length) errs.push(`patterns[${i}]: ${p.m.length} distances for ${p.stations.length} stations`);
    if (p.m.some((m, j) => j > 0 && !(m > p.m[j - 1]))) errs.push(`patterns[${i}]: distances must increase`);
  });
  data.timings.forEach((t, i) => {
    within(`timings[${i}].pattern`, t.pattern, data.patterns);
    const n = data.patterns[t.pattern]?.stations.length;
    if (t.arr.length !== n || t.dep.length !== n) errs.push(`timings[${i}]: needs an arrival and a departure for each of ${n} stations`);
    if (t.dep.some((dep, j) => dep < t.arr[j] || (j > 0 && t.arr[j] < t.dep[j - 1]))) errs.push(`timings[${i}]: times must run forwards`);
  });
  const days = (Date.parse(data.feed.to) - Date.parse(data.feed.from)) / 86_400_000 + 1;
  data.calendars.forEach((c, i) => {
    if (c.length !== days) errs.push(`calendars[${i}]: ${c.length} days, but the feed covers ${days}`);
  });
  const byNumber = new Map<number, string[]>();
  data.trips.forEach((t, i) => {
    within(`trips[${i}].timing`, t.timing, data.timings);
    within(`trips[${i}].calendar`, t.calendar, data.calendars);
    within(`trips[${i}].assignment`, t.assignment, data.assignments);
    const mine = data.calendars[t.calendar] ?? "";
    const others = byNumber.get(t.number) ?? [];
    if (others.some((o) => [...mine].some((d, j) => d === "1" && o[j] === "1"))) {
      errs.push(`trips[${i}]: train ${t.number} runs twice on one day — a number and a date must name one train`);
    }
    byNumber.set(t.number, [...others, mine]);
  });
  return errs;
}

export function assignmentsProblems(data: TrainAssignments): string[] {
  const errs: string[] = [];
  const ids = new Set();
  for (const r of data.rules) {
    if (ids.has(r.id)) errs.push(`duplicate rule id "${r.id}"`);
    ids.add(r.id);
    if (!r.category && !r.numbers && !r.calls) errs.push(`rule "${r.id}": has no condition, so it would take every trip below it`);
    r.sources.forEach((s, i) => {
      if ((s.date == null) === (s.read == null)) errs.push(`rule "${r.id}": sources[${i}] needs either its date or the day it was read`);
    });
    for (const [from, to] of r.numbers ?? []) {
      if (from > to) errs.push(`rule "${r.id}": numbers ${from}–${to} run backwards`);
    }
  }
  return errs;
}

export type ContentKind = "telemetry" | "route" | "meta" | "profile" | "lines" | "track" | "network" | "network-piece" | "network-paths" | "network-signals" | "network-films" | "network-rock" | "network-plants" | "network-plants-square" | "network-bridges" | "network-tunnels" | "network-canopies" | "network-roads" | "network-roads-square" | "scenery" | "scenery-ground" | "scenery-things" | "timetable" | "assignments" | "limit-corrections";

// The dispatch table is `any`-typed on its data parameter, and only here: the
// callers hold freshly parsed JSON/YAML keyed by a kind string, so the type is
// not known until the kind is. tools/schema-validate.js runs the ajv shape check
// FIRST and only then dispatches, which is what makes the cast safe — the
// functions above are individually typed, and that is where the checking lives.
export const INVARIANTS: Record<ContentKind, (data: any, opts?: InvariantOpts) => string[]> = {
  telemetry: telemetryProblems,
  route: routeProblems,
  meta: metaProblems,
  profile: profileProblems,
  lines: linesProblems,
  track: trackProblems,
  network: networkProblems,
  "network-piece": networkPieceProblems,
  "network-paths": networkPathsProblems,
  "network-signals": networkSignalsProblems,
  "network-films": networkFilmsProblems,
  "network-rock": () => [],
  "network-plants": () => [],
  "network-plants-square": () => [],
  "network-bridges": () => [],
  "network-tunnels": () => [],
  "network-canopies": () => [],
  "network-roads": () => [],
  "network-roads-square": () => [],
  scenery: sceneryProblems,
  "scenery-ground": sceneryGroundProblems,
  "scenery-things": sceneryThingsProblems,
  timetable: timetableProblems,
  assignments: assignmentsProblems,
  "limit-corrections": () => [],      // tools/network.py holds them against the map
};

// One throw for every load site, so a content error reads the same in the
// browser console as it does in `pnpm schema:check`.
export function assertContent(what: string, problems: string[]): void {
  if (!problems.length) return;
  throw new Error(`${what} is invalid:\n  - ${problems.join("\n  - ")}`);
}
