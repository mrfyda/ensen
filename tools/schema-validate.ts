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
//  is paired with the invariants it cannot express. That pairing is the point of
//  this module; the ajv call on its own would be a false comfort.
//
//  Those invariants now live in ../content-invariants.ts, because the ENGINE
//  runs them too — content is fetched at run time (ensen#9 D2), so a contributed
//  Route has to fail in the browser as well, not only in CI. What stays here is
//  the half that needs a filesystem.
// ─────────────────────────────────────────────────────────────────────────

import fs from "node:fs";
import path from "node:path";

import Ajv2020 from "ajv/dist/2020.js";
import type { ValidateFunction } from "ajv";

import { INVARIANTS } from "../src/content/content-invariants.ts";
import { HUD_SKIN_IDS, UNIT_MODEL_IDS } from "../src/content/trains.ts";

import type { ContentKind, InvariantOpts } from "../src/content/content-invariants.ts";

/** Where the content lives, for the checks that ask the filesystem. */
export interface ValidateOpts extends InvariantOpts {
  /** The package directory — its basename is the id the content must declare. */
  dir?: string;
  routesDir?: string;
  trainsDir?: string;
}

const ROOT = path.join(import.meta.dirname, "..");
const SCHEMA_DIR = path.join(ROOT, "schemas");

const SCHEMAS: ContentKind[] = ["telemetry", "route", "meta", "profile", "lines", "track", "network", "network-piece", "network-paths", "network-signals", "network-films", "network-rock", "network-plants", "network-plants-square", "network-bridges", "network-tunnels", "network-canopies", "network-roads", "network-roads-square", "scenery", "scenery-ground", "scenery-things", "timetable", "assignments", "limit-corrections"];

function loadSchemas() {
  const ajv = new Ajv2020({ allErrors: true, strict: true });
  // `format` is annotation-only here (ajv-formats not installed): uri/date-time
  // assertions would need it, and silently ignoring an unknown keyword is worse
  // than declaring it a no-op out loud.
  ajv.addFormat("uri", () => true);
  const validators = {} as Record<ContentKind, ValidateFunction>;
  for (const name of SCHEMAS) {
    const schema = JSON.parse(fs.readFileSync(path.join(SCHEMA_DIR, `${name}.schema.json`), "utf8"));
    validators[name] = ajv.compile(schema);
  }
  return validators;
}

const validators = loadSchemas();

// ── shape ────────────────────────────────────────────────────────────────
// Returns [] when clean, else human-readable "instancePath: message" strings.
function checkShape(kind: ContentKind, data: unknown): string[] {
  const validate = validators[kind];
  if (!validate) throw new Error(`no schema named "${kind}" (have: ${SCHEMAS.join(", ")})`);
  if (validate(data)) return [];
  return (validate.errors ?? []).map((e) => {
    const where = e.instancePath || "(root)";
    const extra = e.params && Object.keys(e.params).length
      ? ` ${JSON.stringify(e.params)}`
      : "";
    return `${where} ${e.message}${extra}`;
  });
}

// ── the invariants that need a filesystem ────────────────────────────────
// The shape-level invariants are shared with the engine (content-invariants.ts).
// These four cannot be: they ask whether a file on disk exists. They are also
// exactly what a contributed package gets wrong first — a Route paired with a
// unit that was never added, a photo credited but never committed, a line
// offering a service that is not there.
function filesystemProblems(
  kind: ContentKind,
  data: any,
  { routesDir = path.join(ROOT, "routes"), trainsDir = path.join(ROOT, "trains") }: ValidateOpts = {},
): string[] {
  const errs: string[] = [];
  if (kind === "route" && data.unit && !fs.existsSync(path.join(trainsDir, data.unit))) {
    errs.push(`unit "${data.unit}" has no profile at trains/${data.unit}/`
      + " (authentic pairing is mandatory — ADR-0008)");
  }
  if (kind === "profile" && data.photo && !fs.existsSync(path.join(ROOT, "assets/units", `${data.id}.jpg`))) {
    errs.push(`photo credit is present but assets/units/${data.id}.jpg is missing`);
  }
  if (kind === "lines") {
    for (const L of data.lines || []) {
      for (const s of L.services) {
        if (!fs.existsSync(path.join(routesDir, s))) {
          errs.push(`line "${L.id}": service "${s}" has no Route package at routes/${s}/`);
        }
      }
    }
  }
  return errs;
}

// Shape first, then the invariants — the invariant checks assume a valid shape.
// `dir` (the package directory) is how the id-matches-its-directory check gets
// the name it must match; callers that only know the id pass `id` instead.
function validate(kind: ContentKind, data: unknown, opts: ValidateOpts = {}): string[] {
  const shape = checkShape(kind, data);
  if (shape.length) return shape;
  const id = opts.dir ? path.basename(opts.dir) : opts.id;
  return [
    ...INVARIANTS[kind](data, { ...opts, id, skins: HUD_SKIN_IDS, models: UNIT_MODEL_IDS }),
    ...filesystemProblems(kind, data, opts),
  ];
}

export { validate, checkShape, SCHEMAS, ROOT };
