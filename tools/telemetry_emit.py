#!/usr/bin/env python3
"""The ONE writer of routes/<id>/telemetry.json  (ensen#9 D9).

Five scripts used to emit telemetry, each in its own format: ocr_overlay.py wrote
`Object.assign(ROUTE, {...})`, route_gauge.py wrote `Object.assign(CONFIG, {...})`
into a file at the repo root, mkkeys.py and route_telemetry.py printed JS
fragments to be pasted by hand. Producer-side drift was therefore already real —
two of them disagreed about the very name of the object they were extending — and
none of them validated anything.

Now the split is: the MEASUREMENT tools (ocr_speed.py, ocr_overlay.py,
route_gauge.py, route_telemetry.py, mkkeys.py) write a CSV of what they measured,
and this is the only thing that turns a CSV into the Route's telemetry.json. It
validates against schemas/telemetry.schema.json before writing, and it takes its
parameters from the file it is regenerating (`source` in telemetry.json) rather
than from a shell history — so "regenerate the telemetry" is a command anyone can
run, and a drifted emitter is a test failure instead of a surprise.

Two Routes cannot be regenerated and say so in their own data
(`source.regenerable: false`): campolide-alverca's series was hand re-anchored
after the CV pipeline ran, and minami-otari-itoigawa's OCR input was never
committed. This refuses them rather than emitting a plausible different series —
which would move every distance on the Route and break the ADR-0009 scoring
against marks that no longer mean anything.

Usage:
  venv/bin/python tools/telemetry_emit.py check [<id> ...]   # regenerate in memory, compare bytes
  venv/bin/python tools/telemetry_emit.py write <id>         # regenerate on disk
"""
import csv
import json
import os
import sys

import jsonschema

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ROUTES = os.path.join(ROOT, "routes")
SCHEMA = os.path.join(ROOT, "schemas", "telemetry.schema.json")


def route_ids():
    return sorted(d for d in os.listdir(ROUTES) if os.path.isdir(os.path.join(ROUTES, d)))


def num(v):
    """Match the committed formatting: whole speeds as integers, else 1 decimal.

    Not cosmetic — byte-identical reproduction is the acceptance gate, and
    `15.0` where the file says `15` would fail it for no measurement reason.
    """
    r = round(float(v), 1)
    return int(r) if r == int(r) else r


def keyframes_from_csv(route_dir, src):
    path = os.path.join(route_dir, src["csv"])
    with open(path, newline="") as fh:
        rows = list(csv.DictReader(fh))
    if src["column"] not in (rows[0] if rows else {}):
        raise SystemExit(f"{path}: no column {src['column']!r} (have: {', '.join(rows[0])})")

    lo = src.get("fromRow", 0)
    hi = src.get("toRow", len(rows) - 1)
    if not (0 <= lo <= hi < len(rows)):
        raise SystemExit(f"{path}: rows {lo}-{hi} do not fit a {len(rows)}-row file")
    seg = rows[lo:hi + 1]

    # Source time is re-zeroed on the first row taken: the Recording was trimmed
    # out of a longer upload, and the engine integrates from ITS frame 0.
    t0 = int(seg[0]["t_s"])
    ts = [int(r["t_s"]) - t0 for r in seg]
    raw = [None if r[src["column"]] == "" else float(r[src["column"]]) for r in seg]

    if src["fill"] == "none":
        missing = [ts[i] for i, v in enumerate(raw) if v is None]
        if missing:
            raise SystemExit(
                f"{path}: {len(missing)} empty {src['column']} cells (first at t={missing[0]}) "
                "but fill is \"none\" — a missing sample read as 0 km/h would quietly shorten the line"
            )
        vals = raw
    else:
        known = [i for i, v in enumerate(raw) if v is not None]
        if not known:
            raise SystemExit(f"{path}: every {src['column']} cell is empty")
        if known[0] != 0 or known[-1] != len(raw) - 1:
            raise SystemExit(
                f"{path}: rows {lo}-{hi} start or end on an empty cell — interpolation would have to "
                "EXTRAPOLATE the ends, which invents measurement. Trim the window to measured rows."
            )
        vals = []
        for i, v in enumerate(raw):
            if v is not None:
                vals.append(v)
                continue
            a = max(j for j in known if j < i)
            b = min(j for j in known if j > i)
            vals.append(raw[a] + (raw[b] - raw[a]) * (i - a) / (b - a))

    return [{"t": ts[i], "v": num(vals[i])} for i in range(len(seg))]


def render(doc):
    """Serialize exactly the way the committed files are written."""
    out = ["{"]
    if "$schema" in doc:
        out.append(f'  "$schema": {json.dumps(doc["$schema"])},')
    src = json.dumps(doc["source"], indent=2, ensure_ascii=False).split("\n")
    out.append('  "source": ' + src[0])
    out += ["  " + line for line in src[1:-1]]
    out.append("  " + src[-1] + ",")
    out.append('  "keyframes": [')
    last = len(doc["keyframes"]) - 1
    for i, k in enumerate(doc["keyframes"]):
        comma = "" if i == last else ","
        out.append(f'    {{ "t": {json.dumps(k["t"])}, "v": {json.dumps(k["v"])} }}{comma}')
    out.append("  ]")
    out.append("}")
    return "\n".join(out) + "\n"


def rebuild(rid):
    """The regenerated bytes for one Route, or None if it is frozen."""
    route_dir = os.path.join(ROUTES, rid)
    path = os.path.join(route_dir, "telemetry.json")
    with open(path) as fh:
        committed = json.load(fh)
    src = committed.get("source")
    if src is None:
        raise SystemExit(f"{path}: no `source` block — it cannot say how it was produced")
    if not src["regenerable"]:
        return None, src["note"]

    doc = {"$schema": committed.get("$schema"), "source": src,
           "keyframes": keyframes_from_csv(route_dir, src)}
    if doc["$schema"] is None:
        del doc["$schema"]

    with open(SCHEMA) as fh:
        jsonschema.validate(doc, json.load(fh))
    return render(doc), None


def main(argv):
    if len(argv) < 2 or argv[1] not in ("check", "write"):
        sys.exit(__doc__)
    cmd = argv[1]
    ids = argv[2:] or route_ids()
    if cmd == "write" and len(ids) != 1:
        sys.exit("write takes exactly one Route id")

    failed = 0
    for rid in ids:
        path = os.path.join(ROUTES, rid, "telemetry.json")
        built, frozen = rebuild(rid)
        if built is None:
            print(f"frozen  {rid}\n          {frozen}")
            if cmd == "write":
                sys.exit(f"refusing to write {rid}: its input is not in the repo")
            continue
        with open(path) as fh:
            have = fh.read()
        if cmd == "write":
            with open(path, "w") as fh:
                fh.write(built)
            print(f"wrote   {rid}  ({len(json.loads(built)['keyframes'])} keyframes)"
                  + ("" if built == have else "  — CHANGED"))
            continue
        if built == have:
            print(f"ok      {rid}  reproduces byte-for-byte from {json.loads(built)['source']['csv']}")
        else:
            failed += 1
            print(f"DIFF    {rid}  regenerating from its CSV does NOT reproduce the committed file")
            print(f"          committed {len(have)} bytes, regenerated {len(built)} bytes")
    if cmd == "check":
        print(f"\n{len(ids)} Route(s) checked, {failed} differ")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
