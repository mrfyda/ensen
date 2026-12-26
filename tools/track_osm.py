#!/usr/bin/env python3
"""Put a Route on its real track plan: OpenStreetMap + a laser survey + track.yaml -> track.json.

  python3 tools/track_osm.py campolide-alverca --osm /tmp/lisbon.json --survey /tmp/heights

--osm is a cached Overpass reply and --survey a folder of terrain tiles; what is
missing is downloaded there. Needs numpy, pyyaml and pillow.

What it does:
  1. finds the one drivable path that follows the running lines in track.yaml;
  2. lines the Route's own distance up with that path, from the platform edges
     timed in track.yaml and the turnouts in turnout-labels.tsv;
  3. smooths the mapped polylines into track a train could run on;
  4. gives every track its height, and lays out the ground around the path;
  5. writes every track and platform near the path, in local metres.

A turnout is a check as well as an input: the fit is first made with the platforms
alone, and the distance from there to the turnouts is printed.

Map data (c) OpenStreetMap contributors, ODbL 1.0; heights see survey_heights.py. track.json carries the credits.
"""

import argparse, collections, heapq, json, math, sys, urllib.parse, urllib.request
from pathlib import Path

import numpy as np
import yaml

from survey_heights import CREDIT, Survey, level

ROOT = Path(__file__).resolve().parent.parent
STEP = 5.0          # m between output points
NEAR = 75.0         # tracks and platforms further than this from ours are left out
BEHIND, BEYOND = 420.0, 900.0   # path kept before the start and past the end, for the train's tail and the view ahead
EDGE = 1.78         # platform edge from the track centre: clear of the UQE 2300's steps (1.68)
AHEAD = 4.0         # the frame's lower corner looks this far ahead of the nose
ACROSS = [4, 8, 12, 17, 23, 30, 38, 48, 60, 75, 95, 120, 155, 200, 260, 340, 480]   # ground columns either side of the path
ROW = 10.0          # m between ground rows
FAR, AWAY = 100.0, 4000.0    # m between far ground points, and how far they reach past the path
WET = 0.15          # the survey reads open water as sea level; anything this low is taken down out of sight under it
BED = 0.85          # ground is kept this far below the rails, clear of the ballast
FROG = 25.0         # a turnout is seen when its crossing passes, this far from the blades, where the map puts the switch


def download(bbox, path):
    q = (f"[out:json][timeout:60][bbox:{','.join(f'{v:.3f}' for v in bbox)}];"
         '(way["railway"="rail"];node["railway"~"^(switch|station|halt|stop)$"];way["railway"~"^platform"];);out body geom qt;')
    r = urllib.request.Request("https://overpass-api.de/api/interpreter", data=urllib.parse.urlencode({"data": q}).encode(),
                               headers={"User-Agent": "railway-geometry-script/1.0"})
    with urllib.request.urlopen(r, timeout=90) as f:
        path.write_bytes(f.read())


def lengths(p):
    return np.concatenate([[0], np.cumsum(np.hypot(*np.diff(p, axis=0).T))])


def resample(p, step=STEP):
    s = lengths(p)
    at = np.linspace(0, s[-1], max(2, int(round(s[-1] / step)) + 1))
    return np.stack([np.interp(at, s, p[:, k]) for k in (0, 1)], 1)


def smooth(p, sigma=20.0):
    """Gaussian along the track, applied twice over so that curves keep their radius. The ends hold."""
    n = int(3 * sigma / STEP)
    if len(p) < 4:
        return p
    k = np.exp(-0.5 * (np.arange(-n, n + 1) * STEP / sigma) ** 2)
    k /= k.sum()

    def g(x):
        m = min(n, len(x) - 1)
        e = np.concatenate([2 * x[0] - x[m:0:-1], x, 2 * x[-1] - x[-2:-m - 2:-1]])
        e = np.pad(e, ((n - m, n - m), (0, 0)), mode="edge")
        return np.stack([np.convolve(e[:, c], k, "valid") for c in (0, 1)], 1)

    y = g(p)
    return y + g(p - y)


class Plan:
    """The mapped tracks as a graph, in metres east and north of `origin`."""

    def __init__(self, elements, origin):
        self.origin = origin
        kx, ky = self.kx, self.ky = 111320 * math.cos(math.radians(origin[0])), 111000
        self.xy = lambda g: np.array([(g["lon"] - origin[1]) * kx, (g["lat"] - origin[0]) * ky])
        self.ways = [e for e in elements if e["type"] == "way" and e["tags"].get("railway") == "rail"]
        self.pos, self.adj, self.way = {}, collections.defaultdict(set), {}
        for w in self.ways:
            for n, g in zip(w["nodes"], w["geometry"]):
                self.pos[n] = self.xy(g)
            for a, b in zip(w["nodes"], w["nodes"][1:]):
                self.adj[a].add(b); self.adj[b].add(a)
                self.way[a, b] = self.way[b, a] = w
        nodes = [e for e in elements if e["type"] == "node"]
        self.switches = {e["id"] for e in nodes if e["tags"].get("railway") == "switch"}
        self.stops = [(e["tags"].get("name"), e["tags"].get("ref") or e["tags"].get("local_ref"), e["id"], self.xy(e))
                      for e in nodes if e["tags"].get("railway") in ("stop", "station", "halt") and e["tags"].get("name")]
        self.platforms = [(e["tags"], np.array([self.xy(g) for g in e["geometry"]])) for e in elements
                          if e["type"] == "way" and str(e["tags"].get("railway", "")).startswith("platform") and e["tags"].get("subway") != "yes"]

    def dist(self, a, b):
        return float(np.hypot(*(self.pos[a] - self.pos[b])))

    def turn(self, a, b, c):
        u, v = self.pos[b] - self.pos[a], self.pos[c] - self.pos[b]
        return abs(math.degrees(math.atan2(u[0] * v[1] - u[1] * v[0], u @ v)))

    def walk(self, starts, goals, cost, sharpest=20):
        """Cheapest run over directed edges. A train cannot turn sharply, so neither may this."""
        q, seen, k = [(0.0, i, None, e) for i, e in enumerate(starts)], {}, len(starts)
        heapq.heapify(q)
        while q:
            c, _, before, (a, b) = heapq.heappop(q)
            if (a, b) in seen:
                continue
            seen[a, b] = before
            if b in goals:
                path, e = [b], (a, b)
                while e:
                    path.append(e[0]); e = seen[e]
                return path[::-1]
            for n in self.adj[b]:
                if n != a and (b, n) not in seen and self.turn(a, b, n) < sharpest:
                    k += 1
                    heapq.heappush(q, (c + cost(b, n) + self.turn(a, b, n), k, (a, b), (b, n)))
        sys.exit("track_osm: no drivable path - check start/end/running in track.yaml")

    def carry_on(self, path, metres):
        """Extend a path past its last node along the straightest track."""
        path, gone = list(path), 0.0
        while gone < metres:
            a, b = path[-2:]
            on = [n for n in self.adj[b] if n != a and self.turn(a, b, n) < 20]
            if not on:
                break
            n = min(on, key=lambda n: self.turn(a, b, n))
            gone += self.dist(b, n)
            path.append(n)
        return path

    def side(self, a, b, c):
        """At switch b on a run a-b-c: which side the other track is on, and whether it is met at the blades."""
        other = [n for n in self.adj[b] if n not in (a, c)]
        if not other:
            return None
        facing = self.turn(a, b, other[0]) < 90
        u, v = (self.pos[c] - self.pos[b]) if facing else (self.pos[b] - self.pos[a]), self.pos[other[0]] - self.pos[b]
        return ("L" if u[0] * v[1] - u[1] * v[0] > 0 else "R"), facing


class Line:
    """A polyline you can ask for the chainage and offset of a point."""

    def __init__(self, p):
        self.p, self.s = p, lengths(p)

    def place(self, q):
        a, d = self.p[:-1], np.diff(self.p, axis=0)
        t = np.clip(((q - a) * d).sum(1) / np.maximum((d ** 2).sum(1), 1e-9), 0, 1)
        f = a + t[:, None] * d
        r = np.hypot(*(q - f).T)
        i = int(r.argmin())
        left = d[i][0] * (q - f[i])[1] - d[i][1] * (q - f[i])[0]
        return self.s[i] + t[i] * math.hypot(*d[i]), math.copysign(r[i], left)


def find_path(plan, hints):
    first = next(s for s in plan.stops if s[0] == hints["start"]["station"] and s[1] == hints["start"]["platform"])
    ends = [s[3] for s in plan.stops if s[0] == hints["end"]]
    goals = {n for n, q in plan.pos.items() if any(np.hypot(*(q - e)) < 25 for e in ends)}
    toward = np.mean(ends, 0) - first[3]
    starts = [(first[2], n) for n in plan.adj[first[2]] if (plan.pos[n] - plan.pos[first[2]]) @ toward > 0]
    rough = Line(np.array([plan.pos[n] for n in plan.walk(starts, goals, plan.dist)]))
    at = {n: rough.place(q) for n, q in plan.pos.items()}

    def cost(a, b):
        w, d = plan.way[a, b]["tags"], plan.dist(a, b)
        s, off = at[b]
        if abs(off) > 130:
            return d * 50
        name = w.get("name") or ""
        astray = any(r["from"] <= s < r["to"] and (r["line"] not in name or any(x in name for x in r.get("not", []))) for r in hints["running"])
        return d * (1 + 3 * astray + 0.4 * ("service" in w))

    core = plan.walk(starts, goals, cost)
    path = plan.carry_on(plan.carry_on(core[::-1], BEHIND)[::-1], BEYOND)
    return path, path.index(core[0])


def line_up(plan, path, zero, hints, route):
    """Engine metres -> path metres, as [[engine, path], ...]."""
    key = json.loads((route / "telemetry.json").read_text())["keyframes"]
    kt, kv = np.array([k["t"] for k in key]), np.array([k["v"] for k in key]) / 3.6
    t = np.arange(0, kt[-1] + 0.05, 0.05)
    v = np.interp(t, kt, kv)
    ran = np.concatenate([[0], np.cumsum((v[1:] + v[:-1]) / 2 * 0.05)])
    engine = lambda at: float(np.interp(at, t, ran))
    line = Line(np.array([plan.pos[n] for n in path]))
    start = line.s[zero]

    beside = []
    for tags, p in plan.platforms:
        q = np.array([line.place(x) for x in resample(p, 2.0)])
        q = q[(np.abs(q[:, 1]) > 1.0) & (np.abs(q[:, 1]) < 3.4)]
        if len(q) > 10 and q[:, 0].max() > start:
            beside.append((q[:, 0].min(), q[:, 0].max()))
    beside.sort()
    if len(beside) != len(hints["platforms"]):
        sys.exit(f"track_osm: {len(beside)} platforms beside the path, {len(hints['platforms'])} timed in track.yaml")
    marks = [(at, edge - AHEAD) for (a, b), h in zip(beside, hints["platforms"]) for at, edge in zip(h["t"], (a, b)) if at is not None]

    def fit(marks):
        """Hit the marks within their timing error; between them stretch the telemetry as evenly as possible."""
        x = np.arange(0, ran[-1] + 50, 25.0)
        n, rows, rhs = len(x), [], []
        for at, m, sure in marks:
            i = min(int(engine(at) // 25), n - 2); f = (engine(at) - x[i]) / 25
            r = np.zeros(n); r[i], r[i + 1] = 1 - f, f
            rows.append(r / sure); rhs.append(m / sure)
        for i in range(1, n - 1):
            r = np.zeros(n); r[i - 1:i + 2] = 1, -2, 1
            rows.append(r / 1.6); rhs.append(0)
        for i in range(n - 1):
            r = np.zeros(n); r[i:i + 2] = -1, 1
            rows.append(r / 6); rhs.append(25 * 1.03 / 6)
        return x, np.linalg.lstsq(np.array(rows), np.array(rhs), rcond=None)[0]

    marks = [(at, m, 5.0) for at, m in marks]
    x, y = fit(marks)

    # The rail that crosses our gauge is caught while still near its far side, so a
    # high `u` is a track on the LEFT.
    rows = [r.split("\t") for r in (route / "turnout-labels.tsv").read_text().splitlines() if r and not r.startswith("#")][1:]
    seen = [(float(r[0]), "L" if float(r[2]) > 0.5 else "R") for r in rows if r[9] != "n"]
    mapped = [(line.s[i] + (FROG if d[1] else -FROG), d[0]) for i in range(1, len(path) - 1)
              if path[i] in plan.switches and (d := plan.side(*path[i - 1:i + 2]))]

    def pair():
        """Match turnouts seen with switches mapped on the same side, closest first and each only once."""
        near = sorted((abs(s - m), at, s) for at, hand in seen for s, h in mapped if h == hand
                      for m in [float(np.interp(engine(at), x, y))] if abs(s - m) < 70)
        found = {}
        for gap, at, s in near:
            if at not in found and s not in {q for q, _ in found.values()}:
                found[at] = s, gap
        return found

    alone = [gap for _, gap in pair().values()]
    print(f"platforms alone: {len(alone)} of {len(seen)} turnouts seen have a mapped switch of their own, median {np.median(alone):.0f} m away")
    for _ in range(4):                          # a better fit finds better pairs
        pairs = pair()
        x, y = fit(marks + [(at, s, 15.0) for at, (s, _) in pairs.items()])
    settled = [gap for _, gap in pair().values()]
    left = [abs(float(np.interp(engine(a), x, y)) - m) for a, m, _ in marks]
    print(f"with {len(pairs)} turnouts added: these within {np.median(settled):.0f} m (median), platform edges within {np.median(left):.0f} m (median), {max(left):.0f} m (worst); path starts {y[0] - start:.0f} m past the stop marker")
    print(f"mapped length {y[-1] - y[0]:.0f} m against {x[-1]:.0f} m of telemetry ({(y[-1] - y[0]) / x[-1] - 1:+.1%})")
    return x, y, line


def chains(plan, path):
    """Every other track as long runs: at each switch the straighter pair carries on and the third ends."""
    ours = {frozenset(e) for e in zip(path, path[1:])}
    onward = {}
    for b, around in plan.adj.items():
        free = [n for n in around if frozenset((b, n)) not in ours]
        while len(free) > 1:
            turn, a, c = min((plan.turn(a, b, c), a, c) for i, a in enumerate(free) for c in free[i + 1:])
            if turn > 25:
                break
            onward[a, b], onward[c, b] = c, a
            free = [n for n in free if n not in (a, c)]
    done, out = set(), []
    for a, b in list(plan.way):
        if frozenset((a, b)) in ours or frozenset((a, b)) in done:
            continue
        run = [a, b]
        done.add(frozenset((a, b)))
        for _ in range(2):
            while (n := onward.get((run[-2], run[-1]))) is not None and frozenset((run[-1], n)) not in done:
                done.add(frozenset((run[-1], n))); run.append(n)
            run.reverse()
        out.append(run)
    return sorted(out, key=lambda r: -sum(plan.dist(*e) for e in zip(r, r[1:])))


def set_back(outline, lines):
    """Bring a platform's track-side edges to EDGE from the rails. Mapped outlines are a metre or so out either way."""
    p, on = np.concatenate([resample(np.stack(e), 4.0)[:-1] for e in zip(outline, np.roll(outline, -1, 0))]), []
    for i, q in enumerate(p):
        r, foot = min(((abs(ln.place(q)[1]), ln) for ln in lines), key=lambda x: x[0])
        close = r < 2.9
        if close:
            s, off = foot.place(q)
            a = np.array([np.interp(s, foot.s, foot.p[:, k]) for k in (0, 1)])
            b = np.array([np.interp(min(s + 1, foot.s[-1]), foot.s, foot.p[:, k]) for k in (0, 1)]) - np.array([np.interp(max(s - 1, 0), foot.s, foot.p[:, k]) for k in (0, 1)])
            b /= max(np.hypot(*b), 1e-9)
            p[i] = a + np.array([-b[1], b[0]]) * math.copysign(EDGE, off)
        on.append(close)
    runs, n = [], len(p)
    first = next((i for i in range(n) if not on[i]), 0)
    for k in range(n + 1):
        i = (first + k) % n
        if k < n and on[i]:
            if not runs or runs[-1][-1] is None:
                runs.append([])
            runs[-1].append(p[i])
        elif runs and runs[-1] and runs[-1][-1] is not None:
            runs[-1].append(None)
    edges = [np.array([q for q in r if q is not None]) for r in runs]
    corner = lambda u, v: abs(u[0] * v[1] - u[1] * v[0]) > 0.02
    keep = [i for i in range(n) if i % 3 == 0 or corner(p[i] - p[i - 1], p[(i + 1) % n] - p[i])]   # some in between, to follow the grade
    return p[keep], [e for e in edges if len(e) > 3]


def covered(plan, run, q, kind, reach):
    """Which points of q lie within `reach` of a stretch of the run mapped as a bridge or tunnel."""
    spans = [resample(np.array([plan.pos[a], plan.pos[b]]), 2.0) for a, b in zip(run, run[1:]) if plan.way[a, b]["tags"].get(kind, "no") != "no"]
    if not spans:
        return np.zeros(len(q), bool)
    p = np.concatenate(spans)
    return np.array([np.hypot(*(p - v).T).min() < reach for v in q])


def lay_ground(survey, ours, tracks, platforms, tunnels=(), roofed=None):
    """Ground heights in rows across the path, dug clear of every track and platform.

    `tracks` leaves out what a hill lies over. Beside one of `tunnels`, for which `roofed` gives (left, right, rail, least height of the ground) at a place, a row is dug only by track that is open right there."""
    s = lengths(ours)
    at = np.arange(0, s[-1], ROW)
    mid = np.stack([np.interp(at, s, ours[:, k]) for k in (0, 1)], 1)
    way = np.stack([np.interp(np.minimum(at + 2.5, s[-1]), s, ours[:, k]) - np.interp(np.maximum(at - 2.5, 0), s, ours[:, k]) for k in (0, 1)], 1)
    way /= np.hypot(*way.T)[:, None]
    across = np.array([-a for a in reversed(ACROSS)] + [0] + ACROSS, float)      # + is right of travel
    p = mid[:, None] + across[None, :, None] * np.stack([way[:, 1], -way[:, 0]], 1)[:, None]
    near = np.abs(across) <= 95
    z = np.empty(p.shape[:2])
    z[:, near] = survey.at(p[:, near].reshape(-1, 2), 16).reshape(len(p), -1)
    z[:, ~near] = survey.at(p[:, ~near].reshape(-1, 2), 14).reshape(len(p), -1)
    rails, lid = np.concatenate([np.column_stack(t) for t in tracks]), np.zeros(z.shape, bool)
    for r in range(len(p)):
        about, lids = rails[np.hypot(*(rails[:, :2] - mid[r]).T) < 215], []
        for left, right, rail, over in filter(None, (roofed(b, at[r]) for b in tunnels)):
            q = about[:, :2] - mid[r]
            off = q @ (way[r, 1], -way[r, 0])
            about = about[(np.abs(q @ way[r]) < 4) & ((off < left) | (off > right) | (np.abs(about[:, 2] - rail) > 3))]
            lids.append((over, (np.append(across[1:], 999) > left) & (np.insert(across[:-1], 0, -999) < right)))
        dig = np.abs(across) <= 120
        d = np.full((len(across), 1), 999.0)
        if len(about):
            d = np.hypot(p[r, :, None, 0] - about[None, :, 0], p[r, :, None, 1] - about[None, :, 1])
            z[r, dig] = np.minimum(z[r, dig], (about[None, :, 2] - BED + np.maximum(d[dig] - 6, 0) / 1.5).min(1))
        for over, above in lids:                            # not over open track, which may cross above
            above &= d.min(1) > 6
            z[r, above], lid[r, above] = np.maximum(z[r, above], over), True
    for outline, top in platforms:                          # the survey's ground is the platform itself
        for r in np.flatnonzero(np.hypot(*(mid - outline.mean(0)).T) < 400):
            for c in np.flatnonzero(near & ~lid[r]):
                a, b = outline, np.roll(outline, -1, 0)
                q = p[r, c]
                t = np.clip(((q - a) * (b - a)).sum(1) / np.maximum(((b - a) ** 2).sum(1), 1e-9), 0, 1)
                off = np.hypot(*(a + t[:, None] * (b - a) - q).T)
                within = ((a[:, 1] > q[1]) != (b[:, 1] > q[1])) & (q[0] < (b[:, 0] - a[:, 0]) * (q[1] - a[:, 1]) / np.where(b[:, 1] == a[:, 1], 1, b[:, 1] - a[:, 1]) + a[:, 0])
                if within.sum() % 2 or off.min() < 4:
                    z[r, c] = min(z[r, c], top[off.argmin()] - 0.9 - BED)
    return across, np.where(z < WET, -3, z)


def far_land(survey, ours):
    """The land to the horizon, on a coarse grid. Sunk under the edge of the finer ground, and hidden inside it."""
    lo, hi = np.floor((ours.min(0) - AWAY) / FAR) * FAR, np.ceil((ours.max(0) + AWAY) / FAR) * FAR
    xs, ys = np.arange(lo[0], hi[0] + 1, FAR), np.arange(lo[1], hi[1] + 1, FAR)
    p = np.stack(np.meshgrid(xs, ys), -1).reshape(-1, 2)
    z = survey.at(p, 12)
    z = np.where(z < WET, -3, z)
    some = ours[::8]
    d = np.concatenate([np.hypot(q[:, None, 0] - some[None, :, 0], q[:, None, 1] - some[None, :, 1]).min(1) for q in np.array_split(p, 60)])
    return {"x": lo[0], "y": lo[1], "stepM": FAR, "columns": len(xs), "z": np.round(np.where(d < 430, z - 8, z)).astype(int).tolist(),
            "hidden": np.flatnonzero(d < 330).tolist()}


def lay_out(plan, path, raw_line, x, y, survey, as_of):
    """The track plan around a path: x are engine metres, y the same places in metres along raw_line."""
    # Smoothing moves the path by centimetres, but its length a little too: carry the fit across.
    ours = smooth(resample(raw_line.p))
    s = lengths(ours)
    y = np.interp(y, np.linspace(0, raw_line.s[-1], len(s)), s)
    cut = max(0, int((y[0] - BEHIND) / STEP))                       # the first way can reach back a long way further
    ours, y = ours[cut:], y - s[cut]
    # The path runs straight on past the end of the rails, so that there is ground beyond a buffer stop.
    before, after = (max(0, math.ceil((want - have) / STEP)) for want, have in ((BEHIND, y[0]), (BEYOND, lengths(ours)[-1] - y[-1])))
    ends = [(ours[0] - ours[4]) / 4, (ours[-1] - ours[-5]) / 4]
    railed = slice(before, before + len(ours))
    ours = np.concatenate([ours[0] + ends[0] * np.arange(before, 0, -1)[:, None], ours, ours[-1] + ends[1] * np.arange(1, after + 1)[:, None]])
    y = y + before * float(np.hypot(*ends[0]))
    line = Line(ours)

    bridge, tunnel = covered(plan, path, ours, "bridge", 12), covered(plan, path, ours, "tunnel", 12)
    under = ours[tunnel]
    ground = survey.at(ours)
    clear = ~(bridge | tunnel)
    clear[:railed.start] = clear[railed.stop:] = False      # past the buffers it is no longer track that the survey sees
    ours_z = level(ground, clear)
    grade = np.diff(ours_z) / np.diff(lengths(ours))
    print(f"rail height {ours_z.min():.1f} to {ours_z.max():.1f} m, within {np.median(np.abs(ground + 0.2 - ours_z)[clear]):.2f} m of the survey (median), "
          f"{np.percentile(np.abs(ground + 0.2 - ours_z)[clear], 95):.2f} m (95%); steepest {1000 * np.abs(grade).max():.0f} per thousand; {bridge.sum() * 5 + tunnel.sum() * 5} m carried across bridges and tunnels")

    placed = {n: (ours, int(np.argmin(np.hypot(*(ours - plan.pos[n]).T))), ours_z) for n in path if n in plan.pos}
    tracks, bridges = [], []
    beds = np.column_stack([ours, ours_z])[railed]

    def on_bridge(q, z, over):
        for a, b in zip(*(np.flatnonzero(np.diff(np.concatenate([[False], over, [False]]).astype(int)) == k) for k in (1, -1))):
            if b - a > 1:
                bridges.append({"points": np.round(q[a:b], 2).ravel().tolist(), "z": np.round(z[a:b], 2).tolist()})

    on_bridge(ours, ours_z, covered(plan, path, ours, "bridge", 4))
    for run in chains(plan, path):
        p = np.array([plan.pos[n] for n in run])
        if min(np.hypot(*(ours - q).T).min() for q in p) > NEAR:
            continue
        q = resample(p)
        lead = [0, 0]
        for e, n in enumerate((run[0], run[-1])):       # leave a switch along the track it branches from
            if n not in placed:
                continue
            host, i, _ = placed[n]
            away = (q[min(4, len(q) - 1)] - q[0]) if e == 0 else (q[-min(5, len(q))] - q[-1])
            d = host[min(i + 1, len(host) - 1)] - host[max(i - 1, 0)]
            back = host[max(0, i - 8):i] if d @ away > 0 else host[i + 1:i + 9][::-1]
            if e == 0:
                q = np.concatenate([back, host[i:i + 1], q[1:]]); lead[0] = len(back)
            else:
                q = np.concatenate([q[:-1], host[i:i + 1], back[::-1]]); lead[1] = len(back)
        q = smooth(q, 14.0)
        q = q[lead[0]:len(q) - lead[1]]
        over, under_it = covered(plan, run, q, "bridge", 12), covered(plan, run, q, "tunnel", 12)
        nodes = [(0, run[0]), (len(q) - 1, run[-1]), *((int(np.argmin(np.hypot(*(q - plan.pos[n]).T))), n) for n in run[1:-1] if n in plan.switches)]
        seen, sure = survey.at(q), ~(over | under_it)
        # Tracks this close stand on one bed; at a dead end the survey sees the concourse instead.
        for i, v in enumerate(q):
            r = np.hypot(*(beds[:, :2] - v).T); j = r.argmin()
            if r[j] < 5 and abs(seen[i] + 0.2 - beds[j, 2]) < 2:
                seen[i], sure[i] = beds[j, 2] - 0.2, True
        z = level(seen, sure, [(k, placed[n][2][placed[n][1]]) for k, n in nodes if n in placed])
        beds = np.concatenate([beds, np.column_stack([q, z])])
        for k, n in nodes:
            placed.setdefault(n, (q, k, z))
        w = plan.way[run[0], run[1]]["tags"]
        keep = np.array([np.hypot(*(ours - v).T).min() < NEAR for v in q])
        if len(under):                                      # other tunnels are out of sight; ours has its neighbours in it
            keep &= ~under_it | np.array([np.hypot(*(under - v).T).min() < 40 for v in q])
        else:
            keep &= ~under_it
        on_bridge(q, z, covered(plan, run, q, "bridge", 4) & keep)
        for a, b in zip(*(np.flatnonzero(np.diff(np.concatenate([[False], keep, [False]]).astype(int)) == k) for k in (1, -1))):
            if b - a > 1:
                tracks.append({"main": "service" not in w, "points": np.round(q[a:b], 2).ravel().tolist(), "z": np.round(z[a:b], 2).tolist()})

    laid = [(ours[railed], ours_z[railed])] + [(np.array(t["points"]).reshape(-1, 2), np.array(t["z"])) for t in tracks]
    platforms, slabs, all_lines = [], [], [Line(p) for p, _ in laid]
    heights = {id(ln): z for ln, (_, z) in zip(all_lines, laid)}
    for tags, p in plan.platforms:
        if np.hypot(*(p[0] - p[-1])) > 0.5 or np.hypot(*(ours - p.mean(0)).T).min() > NEAR:
            continue
        name = min(plan.stops, key=lambda st: np.hypot(*(st[3] - p.mean(0))))[0]
        by = [ln for ln in all_lines if min(np.hypot(*(ln.p - q).T).min() for q in p) < 12]
        if not by:
            continue
        outline, edges = set_back(p[:-1], by)
        served = [ln for ln in by if any(abs(ln.place(v)[1]) < EDGE + 0.1 for e in edges for v in e[:: max(1, len(e) - 1)])] or by

        def top(q):
            """As high as the nearest track it serves wants it. CP's suburban platforms stand 90 cm above the rail."""
            near = [min(((abs(off), np.interp(s, ln.s, heights[id(ln)])) for ln in served for s, off in [ln.place(v)]), key=lambda x: x[0])[1] for v in q]
            return np.array(near) + 0.9

        slabs.append((outline, top(outline)))
        platforms.append({"station": name, "ref": tags.get("ref", ""), "outline": np.round(outline, 2).ravel().tolist(), "z": np.round(slabs[-1][1], 2).tolist(),
                          "edges": [{"points": np.round(e, 2).ravel().tolist(), "z": np.round(top(e), 2).tolist()} for e in edges]})

    across, z = lay_ground(survey, ours, laid, slabs)

    return {
        "source": {"data": "© OpenStreetMap contributors", "licence": "ODbL 1.0", "url": "https://www.openstreetmap.org/copyright",
                   "asOf": as_of, "tool": "tools/track_osm.py",
                   "heights": CREDIT, "heightsLicence": "CC BY 4.0"},
        "origin": list(plan.origin),
        "fit": [[round(a, 1), round(b, 1)] for a, b in list(zip(x, y))[:-1:4]] + [[round(x[-1], 1), round(float(y[-1]), 1)]],
        "path": np.round(ours, 2).ravel().tolist(),
        "pathZ": np.round(ours_z, 2).tolist(),
        "railed": [railed.start, railed.stop - 1],
        "tracks": tracks,
        "bridges": bridges,
        "switches": [np.round(plan.pos[n], 2).tolist() for n in sorted(plan.switches) if n in plan.pos and np.hypot(*(ours - plan.pos[n]).T).min() < NEAR],
        "platforms": platforms,
        "ground": {"rowM": ROW, "across": across.tolist(), "z": np.round(z, 1).ravel().tolist(), "far": far_land(survey, ours)},
    }


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("route"); ap.add_argument("--osm", required=True, type=Path); ap.add_argument("--survey", required=True, type=Path)
    args = ap.parse_args()
    route = ROOT / "routes" / args.route
    hints = yaml.safe_load((route / "track.yaml").read_text())
    stations = json.loads((route / "meta.json").read_text())["stations"]
    lat, lon = [s["lat"] for s in stations], [s["lon"] for s in stations]
    if not args.osm.exists():
        download((min(lat) - 0.02, min(lon) - 0.02, max(lat) + 0.02, max(lon) + 0.02), args.osm)
    osm = json.loads(args.osm.read_text())
    origin = (round(sum(lat) / len(lat), 3), round(sum(lon) / len(lon), 3))
    plan = Plan(osm["elements"], origin)

    path, zero = find_path(plan, hints)
    x, y, raw_line = line_up(plan, path, zero, hints, route)

    survey = Survey(args.survey, origin, plan.kx, plan.ky)
    out = lay_out(plan, path, raw_line, x, y, survey, osm["osm3s"]["timestamp_osm_base"])
    (route / "track.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")) + "\n")
    ours, tracks, platforms = np.array(out["path"]).reshape(-1, 2), out["tracks"], out["platforms"]
    curve = np.unwrap(np.arctan2(*np.diff(ours, axis=0).T[::-1])); r = 5 / np.maximum(np.abs(np.convolve(np.diff(curve), np.ones(4) / 4, "valid")), 1e-6)
    print(f"wrote {len(tracks)} other tracks ({sum(len(k['points']) for k in tracks) / 2 * 5 / 1000:.0f} km), {len(out['switches'])} switches, {len(platforms)} platforms; "
          f"tightest curve on our path {r.min():.0f} m; {(route / 'track.json').stat().st_size / 1024:.0f} KB")


if __name__ == "__main__":
    main()
