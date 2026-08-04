// ─────────────────────────────────────────────────────────────────────────
//  SCHEMA VALIDATION — the Route/Train content, checked against schemas/.
//
//  JSON Schema is the source of truth for the shape of content (ensen#9 D9):
//  the TS types are generated from it, the Python emitters validate against it,
//  and the tests assert through it rather than re-listing fields by hand.
//
//  But a schema catches SHAPE, not CORRECTNESS, and the shape is the easy half.
//  JSON Schema cannot say "these samples must run forwards in time", "this
//  marker must lie beyond the previous one along the integrated distance", or
//  "this id must match its directory" — and every one of those, wrong, breaks
//  the warp or the scoring silently while validating perfectly. So each schema
//  is paired here with the invariants it cannot express. That pairing is the
//  point of this module; the ajv call on its own would be a false comfort.
// ─────────────────────────────────────────────────────────────────────────

const fs = require("node:fs");
const path = require("node:path");

const Ajv2020 = require("ajv/dist/2020");

const ROOT = path.join(__dirname, "..");
const SCHEMA_DIR = path.join(ROOT, "schemas");

const SCHEMAS = ["telemetry", "route", "meta", "profile", "lines"];

function loadSchemas() {
  const ajv = new Ajv2020({ allErrors: true, strict: true });
  // `format` is annotation-only here (ajv-formats not installed): uri/date-time
  // assertions would need it, and silently ignoring an unknown keyword is worse
  // than declaring it a no-op out loud.
  ajv.addFormat("uri", () => true);
  const validators = {};
  for (const name of SCHEMAS) {
    const schema = JSON.parse(fs.readFileSync(path.join(SCHEMA_DIR, `${name}.schema.json`), "utf8"));
    validators[name] = ajv.compile(schema);
  }
  return validators;
}

const validators = loadSchemas();

// ── shape ────────────────────────────────────────────────────────────────
// Returns [] when clean, else human-readable "instancePath: message" strings.
function checkShape(kind, data) {
  const validate = validators[kind];
  if (!validate) throw new Error(`no schema named "${kind}" (have: ${SCHEMAS.join(", ")})`);
  if (validate(data)) return [];
  return validate.errors.map((e) => {
    const where = e.instancePath || "(root)";
    const extra = e.params && Object.keys(e.params).length
      ? ` ${JSON.stringify(e.params)}`
      : "";
    return `${where} ${e.message}${extra}`;
  });
}

// ── invariants JSON Schema cannot express ────────────────────────────────

function checkTelemetry(data, { id } = {}) {
  const errs = [];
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

function checkRoute(data, { dir, trainsDir = path.join(ROOT, "trains") } = {}) {
  const errs = [];
  if (dir && data.id !== path.basename(dir)) {
    errs.push(`id "${data.id}" must match the directory name "${path.basename(dir)}"`
      + " — every other path in the package is derived from it");
  }
  if (data.unit && !fs.existsSync(path.join(trainsDir, data.unit))) {
    errs.push(`unit "${data.unit}" has no profile at trains/${data.unit}/`
      + " (authentic pairing is mandatory — ADR-0008)");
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

function checkMeta(data, { dir } = {}) {
  const errs = [];
  if (dir && data.id !== path.basename(dir)) {
    errs.push(`id "${data.id}" must match the directory name "${path.basename(dir)}"`);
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

  // Measured source times must run forwards, or a marker lands behind its
  // predecessor and the Service is unrunnable.
  const times = st
    .map((s, i) => ({ i, name: s.name, t: s.arr != null ? s.arr : s.dep != null ? s.dep : s.t }))
    .filter((s) => s.t != null);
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

function checkProfile(data, { dir } = {}) {
  const errs = [];
  if (dir && data.id !== path.basename(dir)) {
    errs.push(`id "${data.id}" must match the directory name "${path.basename(dir)}"`);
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
  if (data.photo && !fs.existsSync(path.join(ROOT, "assets/units", `${data.id}.jpg`))) {
    errs.push(`photo credit is present but assets/units/${data.id}.jpg is missing`);
  }
  return errs;
}

function checkLines(data, { routesDir = path.join(ROOT, "routes") } = {}) {
  const errs = [];
  const ids = new Set();
  for (const L of data.lines || []) {
    if (ids.has(L.id)) errs.push(`duplicate line id "${L.id}"`);
    ids.add(L.id);
    for (const s of L.services) {
      if (!fs.existsSync(path.join(routesDir, s))) {
        errs.push(`line "${L.id}": service "${s}" has no Route package at routes/${s}/`);
      }
    }
    if (!L.services.includes(L.mapFrom)) {
      errs.push(`line "${L.id}": mapFrom "${L.mapFrom}" is not one of its services`
        + " — the corridor would be drawn from a Route the line does not offer");
    }
  }
  return errs;
}

const INVARIANTS = {
  telemetry: checkTelemetry,
  route: checkRoute,
  meta: checkMeta,
  profile: checkProfile,
  lines: checkLines,
};

// Shape first, then the invariants — the invariant checks assume a valid shape.
function validate(kind, data, opts = {}) {
  const shape = checkShape(kind, data);
  if (shape.length) return shape;
  return INVARIANTS[kind](data, opts);
}

module.exports = { validate, checkShape, SCHEMAS, ROOT };
