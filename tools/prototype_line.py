#!/usr/bin/env python3
"""PROTOTYPE - wipe me. Any line, from two station names: map and survey in, a drivable line out.

  python3 tools/prototype_line.py line-cascais "Cais do Sodré" "Cascais" --unit cp-uqe-2300 \
      --bbox 38.655,-9.455,38.735,-9.115 --osm /tmp/osm.json --survey /tmp/tiles

Writes prototype-lines/<id>/. Nothing about the line itself is authored: which track the
train takes, where it calls and how fast it may go all come from the map. The timetable is
SIMULATED (see run()), not CP's.
"""
import argparse, json, math, sys
from pathlib import Path

import numpy as np
import yaml

import track_osm as K
from survey_heights import Survey

ROOT = K.ROOT
DWELL, BRAKE, KEEP = 30, 0.6, 0.97     # s at each stop; m/s2; how close to the limit the timetable runs


def wrong_side(plan):
    """Edges that run on the right of a pair, going the way they are walked: Portuguese trains keep left."""
    pts, dirs = [], []
    main = [w for w in plan.ways if "service" not in w["tags"]]
    for w in main:
        q = K.resample(np.array([plan.pos[n] for n in w["nodes"]]), 8.0)
        d = np.gradient(q, axis=0); d /= np.maximum(np.hypot(*d.T)[:, None], 1e-9)
        pts.append(q); dirs.append(d)
    pts = np.concatenate(pts)
    wrong = {}
    for w in main:
        for a, b in zip(w["nodes"], w["nodes"][1:]):
            u = plan.pos[b] - plan.pos[a]; u = u / max(np.hypot(*u), 1e-9); m = (plan.pos[a] + plan.pos[b]) / 2
            d = pts - m; along, left = d @ u, d @ np.array([-u[1], u[0]])
            near = np.abs(along) < 8
            l, r = bool((near & (left > 2.8) & (left < 7.5)).any()), bool((near & (left < -2.8) & (left > -7.5)).any())
            wrong[a, b], wrong[b, a] = l and not r, r and not l
    return wrong


def find(plan, a, b):
    stops = {n: [(r, i) for name, r, i, _ in plan.stops if name == n and plan.adj.get(i)] for n in (a, b)}
    for n, found in stops.items():
        if not found: sys.exit(f"no stop called {n} on the track; the map has: {sorted({s[0] for s in plan.stops})}")
    goals = {i for _, i in stops[b]}
    wrong = wrong_side(plan)
    cost = lambda p, q: plan.dist(p, q) * (1 + 2 * wrong.get((p, q), False) + 0.4 * ("service" in plan.way[p, q]["tags"]))
    path = plan.walk([(i, n) for _, i in stops[a] for n in plan.adj[i]], goals, cost, sharpest=15)
    ref = {i: r for s in stops.values() for r, i in s}
    print(f"path: {a} platform {ref[path[0]]} to {b} platform {ref[path[-1]]}, {sum(wrong.get(e, False) for e in zip(path, path[1:]))} of {len(path)} edges on the right-hand track")
    full = plan.carry_on(plan.carry_on(path[::-1], K.BEHIND)[::-1], K.BEYOND)
    return full, full.index(path[0]), full.index(path[-1])


def calls(plan, line, first, last, train_m):
    """Every named stop on the way, and where the nose stands: the train centred on its platform."""
    seen = {}
    for name, ref, i, q in plan.stops:
        s, off = line.place(q)
        if first - 60 <= s <= last + 60 and abs(off) < 2 and plan.adj.get(i): seen.setdefault(name, []).append(s)
    out = []
    for name, at in seen.items():
        mid, ends = float(np.mean(at)), []
        for tags, p in plan.platforms:
            q = np.array([line.place(v) for v in K.resample(p, 2.0)])
            q = q[(np.abs(q[:, 1]) > 1.0) & (np.abs(q[:, 1]) < 3.6)]
            if len(q) > 10 and q[:, 0].min() - 40 < mid < q[:, 0].max() + 40: ends.append((q[:, 0].min(), q[:, 0].max()))
        if not ends:
            print(f"  ! {name}: no platform beside the track; stopping on the mapped stop")
            out.append((name, mid, 0)); continue
        lo, hi = min(e[0] for e in ends), max(e[1] for e in ends)
        out.append((name, min((lo + hi + train_m) / 2, hi - 2), hi - lo))
    return sorted(out, key=lambda c: c[1])


def run(s, limit, stops, accel):
    """A simulated run: up to the limit and back down for each stop. Returns [(t, s, v)] every second, and [(arr, dep)]."""
    v = limit * KEEP
    v[[int(np.argmin(np.abs(s - c))) for c in stops]] = 0
    for i in range(1, len(s)): v[i] = min(v[i], math.sqrt(v[i - 1] ** 2 + 2 * accel(v[i - 1]) * (s[i] - s[i - 1])))
    for i in range(len(s) - 2, -1, -1): v[i] = min(v[i], math.sqrt(v[i + 1] ** 2 + 2 * BRAKE * (s[i + 1] - s[i])))
    t, T, times, halts = 0.0, [], [], {int(np.argmin(np.abs(s - c))) for c in stops}
    for i in range(len(s)):
        if i: t += 2 * (s[i] - s[i - 1]) / max(v[i] + v[i - 1], 0.1)
        if i in halts:
            arr = t
            T.append((t, s[i], 0.0)); t += DWELL if i not in (0, len(s) - 1) else 8 if i == 0 else 0
            times.append((arr, t))
        T.append((t, s[i], v[i]))
    return np.array(T), times


def main():
    ap = argparse.ArgumentParser(); [ap.add_argument(a) for a in ("id", "start", "end")]
    ap.add_argument("--unit", required=True); ap.add_argument("--coupled", type=int, default=1); ap.add_argument("--bbox", required=True); ap.add_argument("--osm", type=Path, required=True); ap.add_argument("--survey", type=Path, required=True)
    a = ap.parse_args()
    box = [float(v) for v in a.bbox.split(",")]
    if not a.osm.exists(): K.download(box, a.osm)
    osm = json.loads(a.osm.read_text())
    plan = K.Plan(osm["elements"], (round((box[0] + box[2]) / 2, 3), round((box[1] + box[3]) / 2, 3)))
    unit = yaml.safe_load((ROOT / "trains" / a.unit / "profile.yaml").read_text()); phys = unit["physics"]
    train_m = float(unit["spec"]["cars"].split(",")[-1].split()[0]) * a.coupled

    path, i0, i1 = find(plan, a.start, a.end)
    raw = K.Line(np.array([plan.pos[n] for n in path]))
    stops = calls(plan, raw, raw.s[i0], raw.s[i1], train_m)
    if stops[0][0] != a.start or stops[-1][0] != a.end: sys.exit(f"stops out of order: {[c[0] for c in stops]}")
    s = np.unique(np.r_[np.arange(stops[0][1], stops[-1][1], 5.0), [c[1] for c in stops]])
    edge = [plan.way[p, q]["tags"] for p, q in zip(path, path[1:])]
    at = np.clip(np.searchsorted(raw.s, s, "right") - 1, 0, len(edge) - 1)
    posted = np.array([float(edge[i].get("maxspeed", "nan").split()[0]) for i in at])
    print(f"speed limits mapped on {np.isfinite(posted).mean():.0%} of the way: {sorted(set(posted[np.isfinite(posted)].astype(int).tolist()))}")
    limit = np.where(np.isfinite(posted), posted, 30.0)
    curve = phys.get("teCurve")
    def accel(v):
        f = np.interp(v * 3.6, [c["kmh"] for c in curve], [c["kN"] for c in curve]) / curve[0]["kN"] if curve else 1
        return max(0.05, 0.8 * phys["maxAccel"] * f)
    T, times = run(s, np.minimum(limit, phys["maxSpeed"]) / 3.6, [c[1] for c in stops], accel)

    # The engine integrates telemetry into its own metres; tie those to the path at every sample.
    keep = np.r_[True, np.diff(T[:, 0]) > 1e-6]; T = T[keep]
    grid = np.unique(np.round(np.r_[np.arange(0, T[-1, 0], 1.0), T[-1, 0], [v for p in times for v in p]], 2))
    v = np.interp(grid, T[:, 0], T[:, 2])
    ran = np.r_[0, np.cumsum((v[1:] + v[:-1]) / 2 * np.diff(grid))]
    there = np.interp(grid, T[:, 0], T[:, 1])
    fit = [(0.0, there[0])]
    for e, p in zip(ran, there):
        if e - fit[-1][0] > 40 and p - fit[-1][1] > 20: fit.append((e, p))
    if ran[-1] - fit[-1][0] < 5: fit.pop()
    fit.append((ran[-1], there[-1]))
    x, y = np.array(fit).T
    km = lambda q: round(float(np.interp(q, there, ran)) / 1000, 3)

    out = K.lay_out(plan, path, raw, x, y, Survey(a.survey, plan.origin, plan.kx, plan.ky), osm["osm3s"]["timestamp_osm_base"])
    d = ROOT / "prototype-lines" / a.id; d.mkdir(parents=True, exist_ok=True)
    (d / "track.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")) + "\n")
    limits = []
    for q, kmh in zip(s, posted):
        if not np.isfinite(kmh): continue
        if limits and limits[-1]["kmh"] == kmh: limits[-1]["toKm"] = km(q)
        else:
            if limits: limits[-1]["toKm"] = km(q)
            limits.append({"fromKm": km(q), "toKm": km(q), "kmh": kmh, "source": "OpenStreetMap maxspeed on the track taken - PROTOTYPE, not checked against IP's tables"})
    pos = lambda q: np.array([np.interp(q, raw.s, raw.p[:, k]) for k in (0, 1)])
    rows = []
    for i, ((name, c, _), (arr, dep)) in enumerate(zip(stops, times)):
        e, n = pos(c)
        rows.append({"name": name, "km": km(c), "lat": round(plan.origin[0] + n / plan.ky, 5), "lon": round(plan.origin[1] + e / plan.kx, 5),
                     "arr": None if i == 0 else round(arr, 2), "dep": None if i == len(stops) - 1 else round(dep, 2), "stop": True})
    title = f"{a.start} → {a.end}"
    lines = sorted({e["name"].split(" - ")[0] for e in edge if e.get("name")})
    (d / "meta.json").write_text(json.dumps({"id": a.id, "title": title,
        "railway": {"operator": "CP – Comboios de Portugal", "unit": f"{a.coupled}× {unit['name']}", "lines": lines, "from": a.start, "to": a.end, "region": "PROTOTYPE", "country": "Portugal"},
        "source": {"platform": "none", "channel": "none", "url": "https://www.openstreetmap.org", "attribution": "© OpenStreetMap contributors; terrain Direção-Geral do Território via Mapterhorn"},
        "play": {"durationS": round(float(grid[-1])), "distanceKm": round(float(ran[-1]) / 1000, 1), "stops": len(stops) - 1}, "stationsGeo": "OpenStreetMap stop positions on the track taken; the nose of a train centred on its platform.", "stations": rows,
        "service": {"name": "Stopping service", "from": a.start, "to": a.end},
        "anchor": {"wallClock": "07:00:00", "sourceT": times[0][1], "synthetic": True, "source": "SYNTHETIC. The timetable is a simulated run under the mapped speed limits, not CP's own."},
        "limits": [l for l in limits if l["toKm"] > l["fromKm"]], "limitsCoverage": "PROTOTYPE: every stretch the map gives a maxspeed for; nothing is checked against IP's tables."}, ensure_ascii=False, indent=1) + "\n")
    (d / "telemetry.json").write_text(json.dumps({"source": {"regenerable": False, "note": "PROTOTYPE: simulated by tools/prototype_line.py, not measured."},
        "keyframes": [{"t": float(t), "v": round(float(q) * 3.6, 3)} for t, q in zip(grid, v)]}) + "\n")
    (d / "route.yaml").write_text(yaml.safe_dump({"id": a.id, "unit": a.unit, "coupledUnits": a.coupled, "fps": 30, "frameCount": int(grid[-1] * 30) + 1, "sleeperSpacingM": 0.6}, allow_unicode=True, sort_keys=False))

    P = np.array(out["path"]).reshape(-1, 2); q = K.lengths(P); bend = np.abs(np.diff(np.unwrap(np.arctan2(*np.diff(P, axis=0).T[::-1])))) / 5
    print(f"{title}: {ran[-1] / 1000:.2f} km, {len(stops)} stops, {grid[-1] / 60:.0f} min simulated, tightest curve {1 / np.convolve(bend, np.ones(4) / 4, 'valid').max():.0f} m, {len(out['tracks'])} other tracks, {len(out['platforms'])} platforms, {(d / 'track.json').stat().st_size // 1024} KB")
    for (name, c, l), (arr, _) in zip(stops, times): print(f"  {km(c):6.2f} km  {arr / 60:5.1f} min  {name}{'' if l else '  (no platform)'}  {l:.0f} m platform")


if __name__ == "__main__":
    main()
