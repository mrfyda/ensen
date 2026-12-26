#!/usr/bin/env python3
"""One path of the national network as a line the app can drive today.

  python3 tools/network_line.py cais-do-sodre-cascais --unit cp-ute-3150 --coupled 2 --tiles /tmp/tiles
  python3 tools/network_line.py alcantara-terra-alverca --from Campolide --as line-net-campolide-alverca --unit cp-uqe-2300 --tiles /tmp/tiles
  python3 tools/network_line.py --list pocinho

Writes prototype-lines/<id>/, in the shape of a Route package. Track, heights, limits, tunnels,
wires and stops come from network/ (tools/network.py) alone; only the ground beside the track is
sampled here, from the terrain tiles, which are downloaded if missing. The Unit is
whichever one is named, not the one CP runs, and the timetable is SIMULATED under the
mapped limits, not CP's. A path that changes ends is two lines: choose one with --run.
Needs numpy, pyyaml and pillow.
"""

import argparse, json, math, sys
from pathlib import Path

import numpy as np
import yaml

import track_osm as K
from network import project, unproject
from network_heights import COARSE, CREDITS, Ground
from network_pack import Network, plain, unpack
from network_tunnels import LEVEL, SIDE, across as roofed, bores, hides

ROOT = K.ROOT
DWELL, BRAKE, KEEP = 30, 0.6, 0.97      # s at each stop; m/s2; how close to the limit the timetable runs
STRAIGHT = 4.0                          # degrees: track that goes on from another leaves its end within this
GUESS = 30.0                            # km/h where the map has no limit


class Local:
    """The terrain in a line's own metres, as track_osm's ground wants it."""

    def __init__(self, ground, origin):
        self.ground, self.origin, self.coarse = ground, origin, False

    def at(self, p, zoom=16):
        z, level = self.ground.at(p + self.origin, tuple(range(zoom, 11, -1)))
        self.coarse |= zoom > COARSE and bool(((level > 0) & (level <= COARSE)).any())
        return z


def way(net, i):
    """A section as a train on it meets it: points, heights, and distance."""
    s = net.section(i)
    return (s["p"], s["h"]) if i > 0 else (s["p"][::-1], s["h"][::-1])


def carry_on(net, sections, metres, ends):
    """Sections straight on past the last one, until there are `metres` of them or the track stops."""
    out, gone = [], 0.0
    while gone < metres:
        i = (out or sections)[-1]
        p, _ = way(net, i)
        u, best = p[-1] - p[-2], None
        for j in ends.get(net.section(i)["joints"][1 if i > 0 else 0], ()):
            if j in (i, -i):
                continue
            q, _ = way(net, j)
            v = q[1] - q[0]
            turn = abs(math.degrees(math.atan2(u[0] * v[1] - u[1] * v[0], u @ v)))
            if turn < STRAIGHT and (best is None or turn < best[0]):
                best = turn, j
        if best is None or best[1] in out:
            break
        out.append(best[1]); gone += net.section(best[1])["s"][-1]
    return out


def wiring(net, i, ends):
    """The overhead line of a section, as [(from, to, volts)] in its own metres. A slip has no tags: it is wired if what it joins is."""
    s = net.section(i)
    beside = [net.section(j) for n in s["joints"] for j in ends.get(n, ())] if s["kind"] == "slip" else []
    steps = s.get("wires") or [[0, max((v for q in beside for _, v in q.get("wires", ())), default=-1)]]
    return [(m, to, v) for (m, v), to in zip(steps, [w[0] for w in steps[1:]] + [s["s"][-1]]) if v >= 0]


def hold(spans, s):
    """[(from, to, value)] in metres as [first, last, value] in points at `s`: neighbours share the point between them."""
    middle, v = (s[1:] + s[:-1]) / 2, np.full(len(s) - 1, -1)
    for a, b, x in spans:
        v[(middle >= a) & (middle < b)] = x
    cuts = [0, *(np.flatnonzero(np.diff(v)) + 1).tolist(), len(v)]
    return [[a, b, int(v[a])] for a, b in zip(cuts, cuts[1:]) if v[a] >= 0]


def simulate(s, limit, stops, accel):
    """A run up to the limit and back down for each stop: [(t, s, v)], and [(arrival, departure)]."""
    v = limit * KEEP
    halts = [int(np.argmin(np.abs(s - c))) for c in stops]
    v[halts] = 0
    for i in range(1, len(s)):
        v[i] = min(v[i], math.sqrt(v[i - 1] ** 2 + 2 * accel(v[i - 1]) * (s[i] - s[i - 1])))
    for i in range(len(s) - 2, -1, -1):
        v[i] = min(v[i], math.sqrt(v[i + 1] ** 2 + 2 * BRAKE * (s[i + 1] - s[i])))
    t, out, times, halts = 0.0, [], [], set(halts)
    for i in range(len(s)):
        if i:
            t += 2 * (s[i] - s[i - 1]) / max(v[i] + v[i - 1], 0.1)
        if i in halts:
            arrival = t
            out.append((t, s[i], 0.0)); t += 8 if i == 0 else 0 if i == len(s) - 1 else DWELL
            times.append((arrival, t))
        out.append((t, s[i], v[i]))
    return np.array(out), times


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("path", nargs="?"); ap.add_argument("--list", metavar="TEXT"); ap.add_argument("--as", dest="id"); ap.add_argument("--run", type=int, default=0)
    ap.add_argument("--from", dest="start"); ap.add_argument("--to", dest="end")
    ap.add_argument("--unit", default="cp-uqe-2300"); ap.add_argument("--coupled", type=int, default=1)
    ap.add_argument("--network", type=Path, default=ROOT / "network"); ap.add_argument("--tiles", type=Path)
    a = ap.parse_args()
    net = Network(a.network)
    if a.list is not None or not a.path or a.path not in net.paths:
        for p in net.paths.values():
            if (a.list or "") in p["id"]:
                print(f"{p['id']}: {p['train']}, {len(p['trips'])} trains, " + " / ".join(f"{len(r['calls'])} stops, {r['lengthM'] / 1000:.1f} km" for r in p["runs"]))
        sys.exit(0 if a.list is not None else "network_line: name one of these paths")
    if not a.tiles:
        sys.exit("network_line: --tiles is needed for the ground")
    path = net.paths[a.path]
    run = path["runs"][a.run]
    unit = yaml.safe_load((ROOT / "trains" / a.unit / "profile.yaml").read_text())
    physics = unit["physics"]
    cars = unit["spec"]["cars"].split(",")[-1].split()
    train_m = (float(cars[0]) if len(cars) > 1 and cars[1] == "m" else 100.0) * a.coupled      # not every profile gives a length

    calls = run["calls"]
    pick = lambda name, last: next((i for i, c in enumerate(calls) if plain(name) in plain(net.names[c["stop"]])), None) if name else last
    i0, i1 = pick(a.start, 0), pick(a.end, len(calls) - 1)
    if i0 is None or i1 is None or i0 >= i1:
        sys.exit(f"network_line: stops are {', '.join(net.names[c['stop']] for c in calls)}")
    calls = calls[i0:i1 + 1]

    for p in net.index["pieces"]:
        net.piece(p["id"])
    ends = {}
    for p in net.loaded.values():
        for s in p.get("sections", ()):
            ends.setdefault(s["joints"][0], []).append(s["id"]); ends.setdefault(s["joints"][1], []).append(-s["id"])
    before = [-i for i in carry_on(net, [-run["sections"][0]], K.BEHIND, ends)[::-1]]
    after = carry_on(net, run["sections"], K.BEYOND, ends)
    sections = before + run["sections"] + after

    # Everything below is in metres from the first stop, on the grid's axes.
    along = np.concatenate([[0], np.cumsum([net.section(i)["s"][-1] for i in sections])])
    zero = along[len(before)]
    p, h = (np.concatenate(v) for v in zip(*[tuple(x if k == 0 else x[1:] for x in way(net, i)) for k, i in enumerate(sections)]))
    s = K.lengths(p)
    nose = []
    for c in calls:
        lo, hi = (zero + v for v in c["platform"]) if "platform" in c else (zero + c["at"],) * 2
        nose.append(max(lo, min((lo + hi + train_m) / 2, hi - 2)))
    first, last = max(0.0, nose[0] - K.BEHIND), min(s[-1], nose[-1] + K.BEYOND)
    at = np.linspace(first, last, int(round((last - first) / K.STEP)) + 1)
    ours, ours_z = np.stack([np.interp(at, s, p[:, k]) for k in (0, 1)], 1), np.interp(at, s, h)
    lat, lon = (round(float(v), 5) for v in unproject(ours[len(ours) // 2]))
    origin = project(lat, lon)
    ours = ours - origin
    lead, tail = (max(0, math.ceil((want - have) / K.STEP)) for want, have in ((K.BEHIND, nose[0] - first), (K.BEYOND, last - nose[-1])))
    ours = np.concatenate([ours[0] + (ours[0] - ours[4]) / 4 * np.arange(lead, 0, -1)[:, None], ours, ours[-1] + (ours[-1] - ours[-5]) / 4 * np.arange(1, tail + 1)[:, None]])
    ours_z = np.concatenate([np.full(lead, ours_z[0]), ours_z, np.full(tail, ours_z[-1])])
    railed = [lead, len(ours) - tail - 1]
    to_path = lambda v: v - first + lead * K.STEP                # metres along `sections` -> along `path`

    metre = first + (np.arange(len(ours)) - lead) * (at[1] - at[0])       # along `sections`, at every point of the path
    wires = []
    for k, i in enumerate(sections):
        start, end = along[k], along[k + 1]
        wires += [(start + a, start + b, v) if i > 0 else (end - b, end - a, v) for a, b, v in wiring(net, abs(i), ends)]
    wires = hold(wires, metre)

    # Neighbours: whatever has a point within NEAR of the path, cut to what is.
    taken, cells = {abs(i) for i in sections}, {}
    for i, q in enumerate(ours[::4]):
        cells.setdefault(tuple((q // K.NEAR).astype(int)), []).append(i)

    def near(q, reach):
        x, y = (q // K.NEAR).astype(int)
        i = [k for u in (-1, 0, 1) for v in (-1, 0, 1) for k in cells.get((x + u, y + v), ())]
        return bool(i) and float(np.hypot(*(ours[::4][i] - q).T).min()) < reach

    dark = np.zeros(len(ours), bool)
    for k, i in enumerate(sections):
        for u, v in net.section(i).get("tunnels", ()):
            u, v = (along[k] + u, along[k] + v) if i > 0 else (along[k + 1] - v, along[k + 1] - u)
            dark |= (metre >= u - 0.1) & (metre <= v + 0.1)
    wired = np.zeros(len(ours), bool)
    for u, v, _ in wires:
        wired[u:v] = True
    r0, r1 = railed[0], railed[1] + 1
    tracks, bridges, switches, laid, hollow = [], [], [], [(ours[r0:r1], ours_z[r0:r1])], [(dark[r0:r1], wired[r0:r1])]
    lo, hi = ours.min(0) + origin - 200, ours.max(0) + origin + 200
    for piece in net.loaded.values():
        for x in piece.get("sections", ()):
            q = x["p"]
            if (q.max(0) < lo).any() or (q.min(0) > hi).any():
                continue
            q, z = q - origin, x["h"]
            keep = np.array([near(v, K.NEAR) for v in q])
            if not keep.any():
                continue
            mask = lambda spans: np.any([(x["s"] >= u - 0.1) & (x["s"] <= v + 0.1) for u, v in spans], 0) if spans else np.zeros(len(q), bool)
            for b, e in zip(*(np.flatnonzero(np.diff(np.concatenate([[False], mask(x.get("bridges")) & keep, [False]]).astype(int)) == k) for k in (1, -1))):
                if e - b > 1:
                    bridges.append({"points": np.round(q[b:e], 2).ravel().tolist(), "z": np.round(z[b:e], 2).tolist()})
            if x["id"] in taken:
                continue
            dark = mask(x.get("tunnels"))
            for b, e in zip(*(np.flatnonzero(np.diff(np.concatenate([[False], keep, [False]]).astype(int)) == k) for k in (1, -1))):
                if e - b > 1:
                    laid.append((q[b:e], z[b:e]))
                    on = hold(wiring(net, x["id"], ends), x["s"][b:e])
                    hollow.append((dark[b:e], np.array([any(u <= j < v for u, v, _ in on) for j in range(e - b)])))
                    tracks.append({"main": x["kind"] == "running", "points": np.round(q[b:e], 2).ravel().tolist(), "z": np.round(z[b:e], 2).tolist(), **({"wires": on} if on else {})})
        for j in piece.get("switches", ()):
            q = way(net, ends[j][0])[0][0] - origin
            if near(q, K.NEAR):
                switches.append(np.round(q, 2).tolist())

    platforms, slabs, lines = [], [], [K.Line(q) for q, _ in laid]
    height = {id(ln): z for ln, (_, z) in zip(lines, laid)}
    middle = np.array([ln.p.mean(0) for ln in lines]); size = np.array([np.hypot(*(ln.p - m).T).max() for ln, m in zip(lines, middle)])
    for piece in net.loaded.values():
        for x in piece.get("platforms", ()):
            q = np.stack([unpack(x["x"]), unpack(x["y"])], 1) / 1000 - origin
            if len(q) < 4 or np.hypot(*(q[0] - q[-1])) > 0.5 or not near(q.mean(0), K.NEAR):
                continue
            by = [lines[i] for i in np.flatnonzero(np.hypot(*(middle - q.mean(0)).T) < size + 400) if min(np.hypot(*(lines[i].p - v).T).min() for v in q) < 12]
            if not by:
                continue
            outline, edges = K.set_back(q[:-1], by)
            served = [ln for ln in by if any(abs(ln.place(v)[1]) < K.EDGE + 0.1 for e in edges for v in e[:: max(1, len(e) - 1)])] or by

            def top(v):
                return np.array([min(((abs(off), np.interp(d, ln.s, height[id(ln)])) for ln in served for d, off in [ln.place(w)]), key=lambda k: k[0])[1] for w in v]) + x["aboveRailM"]

            slabs.append((outline, top(outline)))
            platforms.append({"station": net.names.get(x["stop"], x["stop"]), "ref": x.get("ref", ""), "outline": np.round(outline, 2).ravel().tolist(), "z": np.round(slabs[-1][1], 2).tolist(),
                              "edges": [{"points": np.round(e, 2).ravel().tolist(), "z": np.round(top(e), 2).tolist()} for e in edges]})
    survey = Local(Ground(a.tiles, unproject), origin)
    # Tunnels, and the ground: dug clear of every track but those with a hill over them.
    line = K.Line(ours)
    under = np.concatenate([q[d] for (q, _), (d, _) in zip(laid, hollow)])
    beside = [len(under) > 0 and any(np.hypot(*(under - v).T).min() < 12 for v in q[::2]) for q, _ in laid]
    ahead = np.gradient(ours, axis=0); ahead /= np.hypot(*ahead.T)[:, None]

    def surface(at, off):
        i = min(int(np.searchsorted(line.s, at)), len(ours) - 1)
        return float(survey.at((ours[i] + off * np.array([ahead[i, 1], -ahead[i, 0]]))[None])[0])

    tunnels = bores(line, [(q, z, d[:-1] & d[1:], w) for (q, z), (d, w), b in zip(laid, hollow, beside) if b], surface)
    bare = []
    for (q, z), (d, _) in zip(laid, hollow):
        d = d.copy()
        for i in np.flatnonzero(d):
            at_s, left = line.place(q[i])
            d[i] = any(hides(b, at_s, -left, z[i]) for b in tunnels)
        bare.append((q[~d], z[~d]))
    across, ground = K.lay_ground(survey, ours, bare, slabs, tunnels, roofed)

    # A simulated run under the posted limits, for the timetable; the engine turns it into its own metres.
    posted, names = [], set()
    for k, i in enumerate(sections):
        x = net.section(i); names |= {x["name"].split(" - ")[0]} if x["name"] else set()
        length = x["s"][-1]
        for (m, fwd, back, slow), to in zip(x.get("limits", ()), [v[0] for v in x.get("limits", ())][1:] + [length]):
            v = slow or (fwd if i > 0 else back)
            if v:
                u, w = (m, to) if i > 0 else (length - to, length - m)
                posted.append((along[k] + u, along[k] + w, v))
    s = np.unique(np.concatenate([np.arange(nose[0], nose[-1], 5.0), nose]))
    kmh = np.full(len(s), np.nan)
    for u, w, v in posted:
        kmh[(s >= u) & (s < w)] = v
    curve = physics.get("teCurve")

    def accel(v):
        f = np.interp(v * 3.6, [c["kmh"] for c in curve], [c["kN"] for c in curve]) / curve[0]["kN"] if curve else 1
        return max(0.05, 0.8 * physics["maxAccel"] * f)

    T, times = simulate(s, np.minimum(np.where(np.isfinite(kmh), kmh, GUESS), physics["maxSpeed"]) / 3.6, nose, accel)
    T = T[np.r_[True, np.diff(T[:, 0]) > 1e-6]]
    grid = np.unique(np.round(np.concatenate([np.arange(0, T[-1, 0], 1.0), T[-1:, 0], np.ravel(times)]), 2))
    v = np.interp(grid, T[:, 0], T[:, 2])
    ran, there = np.concatenate([[0], np.cumsum((v[1:] + v[:-1]) / 2 * np.diff(grid))]), np.interp(grid, T[:, 0], T[:, 1])
    fit = [(0.0, there[0])]
    for e, q in zip(ran, there):
        if e - fit[-1][0] > 40 and q - fit[-1][1] > 20:
            fit.append((e, q))
    if len(fit) > 1 and ran[-1] - fit[-1][0] < 5:
        fit.pop()
    fit.append((ran[-1], there[-1]))
    km = lambda q: round(float(np.interp(q, there, ran)) / 1000, 3)
    limits = []
    for q, k in zip(s, kmh):
        if not np.isfinite(k):
            limits.append(None)
        elif limits and limits[-1] and limits[-1]["kmh"] == k:
            limits[-1]["toKm"] = km(q)
        else:
            if limits and limits[-1]:
                limits[-1]["toKm"] = km(q)
            limits.append({"fromKm": km(q), "toKm": km(q), "kmh": k, "source": "OpenStreetMap maxspeed on the track taken, with network/limit-corrections.yaml, not checked against IP's tables"})
    limits = [x for x in limits if x and x["toKm"] > x["fromKm"]]

    credits = CREDITS if survey.coarse or any("coarse" in net.section(i) for i in sections) else CREDITS[:1]
    name = a.id or f"line-net-{a.path}"
    folder = ROOT / "prototype-lines" / name; folder.mkdir(parents=True, exist_ok=True)
    source = net.index["source"]
    dump = lambda f, x: (folder / f).write_text(json.dumps(x, ensure_ascii=False, separators=(",", ":")) + "\n")
    dump("track.json", {
        "source": {**{k: source[k] for k in ("data", "licence", "url", "asOf")}, "tool": "tools/network_line.py", "heights": "; ".join(c["credit"] for c in credits), "heightsLicence": "; ".join(c["licence"] for c in credits)},
        "origin": [lat, lon], "fit": [[round(float(x), 1), round(float(to_path(y)), 1)] for x, y in fit],
        "path": np.round(ours, 2).ravel().tolist(), "pathZ": np.round(ours_z, 2).tolist(), "railed": railed, "pathWires": wires, "tracks": tracks, "bridges": bridges, "tunnels": tunnels, "switches": switches, "platforms": platforms,
        "ground": {"rowM": K.ROW, "across": across.tolist(), "z": np.round(ground, 1).ravel().tolist(), "far": K.far_land(survey, ours)}})
    dump("prototype-surroundings.json", {"credit": source["data"], **{k: [] for k in ("buildings", "trees", "signals", "walls", "roads", "water")}})       # the app will not start without one
    dump("telemetry.json", {"source": {"regenerable": False, "note": "Simulated by tools/network_line.py, not measured."}, "keyframes": [{"t": float(t), "v": round(float(q) * 3.6, 3)} for t, q in zip(grid, v)]})
    rows = []
    for i, (c, q, (arrival, departure)) in enumerate(zip(calls, nose, times)):
        y, x = (float(k) for k in unproject(np.array([np.interp(q, K.lengths(p), p[:, k]) for k in (0, 1)])))
        rows.append({"name": net.names[c["stop"]], "km": km(q), "lat": round(y, 5), "lon": round(x, 5), "arr": None if i == 0 else round(arrival, 2), "dep": None if i == len(calls) - 1 else round(departure, 2), "stop": True})
    start, end = rows[0]["name"], rows[-1]["name"]
    (folder / "meta.json").write_text(json.dumps({"id": name, "title": f"{start} → {end}",
        "railway": {"operator": "CP – Comboios de Portugal", "unit": f"{a.coupled}× {unit['name']} (stand-in)", "lines": sorted(names), "from": start, "to": end, "region": "PROTOTYPE", "country": "Portugal"},
        "source": {"platform": "none", "channel": "none", "url": "https://www.openstreetmap.org", "attribution": "; ".join([source["data"], *(c["credit"] for c in credits)])},
        "play": {"durationS": round(float(grid[-1])), "distanceKm": round(float(ran[-1]) / 1000, 1), "stops": len(rows) - 1},
        "stationsGeo": "OpenStreetMap platforms on the track taken; the nose of a train centred on its platform.", "stations": rows,
        "service": {"name": f"{path['train']} service", "from": start, "to": end},
        "anchor": {"wallClock": "07:00:00", "sourceT": times[0][1], "synthetic": True, "source": "SYNTHETIC. The timetable is a simulated run under the mapped speed limits, not CP's own."},
        "limits": limits, "limitsCoverage": "Every stretch the map gives a maxspeed for; nothing is checked against IP's tables."}, ensure_ascii=False, indent=1) + "\n")
    # The cab hears a tunnel while the nose is in one.
    beds = [{"t": 0.0, "bed": "open"}]
    for b in tunnels:
        u = np.linspace(b["from"], b["to"], len(b["z"]))
        here = u[(np.array(b["left"]) < SIDE) & (np.array(b["right"]) > -SIDE) & (np.abs(np.array(b["z"]) - np.interp(u, line.s, ours_z)) < LEVEL)]
        if b["kind"] != "slab" and len(here) > 1:
            beds += [{"t": round(float(np.interp(v - lead * K.STEP + first, there, grid)), 1), "bed": k} for v, k in ((here[0], "tunnel"), (here[-1], "open"))]
    (folder / "route.yaml").write_text(yaml.safe_dump({"id": name, "unit": a.unit, "coupledUnits": a.coupled, "fps": 30, "frameCount": int(grid[-1] * 30) + 1, "sleeperSpacingM": 0.6, "environment": {"ambience": beds}}, allow_unicode=True, sort_keys=False))
    print(f"{start} → {end}: {ran[-1] / 1000:.2f} km, {len(rows)} stops, {grid[-1] / 60:.0f} min simulated, limits mapped on {np.isfinite(kmh).mean():.0%}, rail {ours_z.min():.0f} to {ours_z.max():.0f} m, "
          f"{len(tracks)} other tracks, {len(platforms)} platforms, {len(tunnels)} tunnels, {(folder / 'track.json').stat().st_size // 1024} KB")
    print(f"drive it: pnpm dev, then route.html?route={name}")


if __name__ == "__main__":
    main()
