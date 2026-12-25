#!/usr/bin/env python3
"""The national railway as one graph, and the track every CP train takes over it.

  python3 tools/network.py --osm /tmp/portugal.json --feed /tmp/gtfs.zip [--out /tmp/paths.json]

--osm is a cached Overpass reply, downloaded if missing. Needs numpy.

For every stopping pattern in the feed it picks one drivable run of track that
passes a platform at each call: on the left of a pair, off the sidings, and never
round a turn a train could not take. Prints what it could not do.

Map data (c) OpenStreetMap contributors, ODbL 1.0.
"""

import argparse, collections, csv, heapq, io, json, math, sys, time, urllib.parse, urllib.request, zipfile
from pathlib import Path

import numpy as np

QUERY = """[out:json][timeout:170];
area["ISO3166-1"="PT"][admin_level=2]->.pt;
way["railway"~"^(rail|narrow_gauge)$"](area.pt)->.w;
.w out body geom qt;
node(w.w)[railway];out body qt;
node["railway"~"^(station|halt|stop)$"](area.pt);out body qt;
(way["railway"~"^platform"](area.pt);way["public_transport"="platform"]["train"="yes"](area.pt););out body geom qt;
relation["railway"="platform"](area.pt);out body geom qt;
relation["route"="train"](area.pt);out body qt;"""

SHARPEST = 25       # degrees between the two sides of a junction that a train can still take
LOOK = 14.0         # m along the track over which a heading is taken: single map edges are too short to trust
BESIDE = 5.0        # a platform edge this close to a track's centre serves it
LOOSE = 9.0         # ... or this close, for platforms mapped as a line down their middle
WRONG, SIDING, DIVERGE = 2.0, 0.6, 60.0     # what running on the right, on a siding, and over a diverging switch cost, in track
REVERSE = 4000.0    # cost of changing ends, in m
STATION = 450.0     # platforms further than this from CP's own point belong to another station


def project(lat, lon):
    """ETRS89 / PT-TM06 (EPSG:3763), Portugal's national grid: true to 2 cm in 100 m everywhere on the mainland."""
    a, f = 6378137.0, 1 / 298.257222101
    n = f / (2 - f)
    A = a / (1 + n) * (1 + n ** 2 / 4 + n ** 4 / 64)
    al = (n / 2 - 2 * n ** 2 / 3 + 5 * n ** 3 / 16, 13 * n ** 2 / 48 - 3 * n ** 3 / 5, 61 * n ** 3 / 240)
    e = 2 * math.sqrt(n) / (1 + n)

    def tm(lat, lon):
        p, l = np.radians(lat), np.radians(np.asarray(lon) - -8.133108333333334)
        t = np.sinh(np.arctanh(np.sin(p)) - e * np.arctanh(e * np.sin(p)))
        xi, eta = np.arctan2(t, np.cos(l)), np.arctanh(np.sin(l) / np.sqrt(1 + t * t))
        x = A * (eta + sum(c * np.cos(2 * j * xi) * np.sinh(2 * j * eta) for j, c in enumerate(al, 1)))
        y = A * (xi + sum(c * np.sin(2 * j * xi) * np.cosh(2 * j * eta) for j, c in enumerate(al, 1)))
        return x, y

    x, y = tm(np.asarray(lat, float), np.asarray(lon, float))
    return np.stack([x, y - tm(39.66825833333333, -8.133108333333334)[1]], -1)


def download(path):
    r = urllib.request.Request("https://overpass-api.de/api/interpreter", data=urllib.parse.urlencode({"data": QUERY}).encode(),
                               headers={"User-Agent": "railway-geometry-script/1.0"})
    with urllib.request.urlopen(r, timeout=200) as f:
        path.write_bytes(f.read())


class Grid:
    """Points looked up by place."""

    def __init__(self, p, cell):
        self.p, self.cell, self.at = p, cell, collections.defaultdict(list)
        for i, (x, y) in enumerate((p // cell).astype(int).tolist()):
            self.at[x, y].append(i)

    def near(self, q, r):
        x0, y0, x1, y1 = (int(v // self.cell) for v in (q[0] - r, q[1] - r, q[0] + r, q[1] + r))
        i = [k for x in range(x0, x1 + 1) for y in range(y0, y1 + 1) for k in self.at.get((x, y), ())]
        if not i:
            return np.empty(0, int)
        i = np.array(i)
        return i[np.hypot(*(self.p[i] - q).T) <= r]


class Network:
    """Track as sections between junctions. Section k is run forwards as 2k and backwards as 2k + 1."""

    def __init__(self, elements):
        self.ways = [e for e in elements if e["type"] == "way" and e["tags"].get("railway") in ("rail", "narrow_gauge") and len(e["nodes"]) > 1]
        ids, ll = {}, []
        for w in self.ways:
            for n, g in zip(w["nodes"], w["geometry"]):
                if n not in ids:
                    ids[n] = len(ll); ll.append((g["lat"], g["lon"]))
        self.ids, self.p = ids, project(*np.array(ll).T)
        adj, of = collections.defaultdict(list), {}
        for i, w in enumerate(self.ways):
            for a, b in zip(w["nodes"], w["nodes"][1:]):
                a, b = ids[a], ids[b]
                if a != b and (a, b) not in of:
                    adj[a].append(b); adj[b].append(a)
                    of[a, b], of[b, a] = (i, 1), (i, -1)
        self.adj, self.of = adj, of
        self.nodes, self.s = [], []
        done = set()

        def follow(a, b):
            run = [a, b]
            done.update(((a, b), (b, a)))
            while len(adj[run[-1]]) == 2 and run[-1] != a:
                n = next(v for v in adj[run[-1]] if v != run[-2])
                done.update(((run[-1], n), (n, run[-1])))
                run.append(n)
            self.nodes.append(run)
            self.s.append(np.concatenate([[0], np.cumsum(np.hypot(*np.diff(self.p[run], axis=0).T))]))

        for a in [n for n in adj if len(adj[n]) != 2] + list(adj):
            for b in adj[a]:
                if (a, b) not in done:
                    follow(a, b)
        self.len = np.array([s[-1] for s in self.s])
        self.leave = collections.defaultdict(list)
        self.out, self.into = {}, {}
        for k, run in enumerate(self.nodes):
            for d, r in ((2 * k, run), (2 * k + 1, run[::-1])):
                self.out[d], self.into[d ^ 1] = self.heading(r), -self.heading(r)
                self.leave[r[0]].append(d)
        self.next = {d: self.onward(d) for d in self.out}
        self.cost = self.price()

    def heading(self, run):
        q = self.p[run[0]]
        for n in run[1:]:
            v = self.p[n] - q
            if np.hypot(*v) >= LOOK:
                break
        return v / np.hypot(*v)

    def end(self, d):
        return self.nodes[d >> 1][0 if d & 1 else -1]

    def onward(self, d):
        """What a train leaving `d` can run on to, and what the switch costs it."""
        u, on = self.into[d], []
        for e in self.leave[self.end(d)]:
            if e != d ^ 1:
                v = self.out[e]
                turn = abs(math.degrees(math.atan2(u[0] * v[1] - u[1] * v[0], u @ v)))
                if turn < SHARPEST:
                    on.append((e, turn))
        straight = min((t for _, t in on), default=0)
        return [(e, DIVERGE if t > straight + 1 else 0.0) for e, t in on]

    def tag(self, k, name):
        run = self.nodes[k]
        return [(self.ways[self.of[a, b][0]]["tags"].get(name), self.of[a, b][1]) for a, b in zip(run, run[1:])]

    def price(self):
        """Cost of a metre of each section, each way: sidings are dear, and so is the right-hand track of a pair."""
        at, head, own = [], [], []
        main = [all(t is None for t, _ in self.tag(k, "service")) for k in range(len(self.nodes))]
        for k, run in enumerate(self.nodes):
            n = max(1, int(self.len[k] // 25)); t = (np.arange(n) + 0.5) / n * self.len[k]
            q = np.stack([np.interp(t, self.s[k], self.p[run][:, c]) for c in (0, 1)], 1)
            i = np.clip(np.searchsorted(self.s[k], t) - 1, 0, len(run) - 2)
            v = np.diff(self.p[run], axis=0); v /= np.maximum(np.hypot(*v.T)[:, None], 1e-9)
            at.append(q); head.append(v[i]); own.append(np.full(n, k))
        q, u, own = np.concatenate(at), np.concatenate(head), np.concatenate(own)
        on = np.flatnonzero(np.array(main)[own])
        grid = Grid(q[on], 40.0)
        left, right = np.zeros(len(self.nodes)), np.zeros(len(self.nodes))
        for i in on:
            j = on[grid.near(q[i], 20.0)]
            j = j[(own[j] != own[i]) & (np.abs(u[j] @ u[i]) > 0.98)]
            d = q[j] - q[i]
            off = d @ np.array([-u[i][1], u[i][0]])
            off = off[np.abs(d @ u[i]) < 14]
            l, r = ((off > 2.8) & (off < 7.5)).any(), ((off < -2.8) & (off > -7.5)).any()
            left[own[i]] += l and not r; right[own[i]] += r and not l
        count = np.bincount(own, minlength=len(self.nodes))
        cost = np.zeros(2 * len(self.nodes))
        self.wrong = np.zeros(2 * len(self.nodes))
        for k in range(len(self.nodes)):
            siding = np.mean([t is not None for t, _ in self.tag(k, "service")])
            wrong = [left[k] / count[k], right[k] / count[k]]
            for way in {t if s > 0 else {"forward": "backward", "backward": "forward"}.get(t, t) for t, s in self.tag(k, "railway:preferred_direction")} - {None}:
                wrong = {"forward": [0, 1], "backward": [1, 0]}.get(way, [0, 0])
            for d in (0, 1):
                self.wrong[2 * k + d] = wrong[d]
                cost[2 * k + d] = 1 + WRONG * wrong[d] + SIDING * siding
        return cost

    def reach(self, d, s, goals, limit):
        """Cheapest runs from `s` metres along directed section `d` to each (section, place) in `goals`: {goal: (cost, metres, sections)}."""
        want = collections.defaultdict(list)
        for g in goals:
            want[g[0]].append(g)
        found = {}
        for g in want.get(d, ()):
            if g[1] > s:
                found[g] = ((g[1] - s) * self.cost[d], g[1] - s, [d])
        rest = self.len[d >> 1] - s
        q, seen, k = [(rest * self.cost[d], rest, 0, d, None)], {}, 0
        while q and len(found) < len(goals):
            c, m, _, e, before = heapq.heappop(q)
            if e in seen and e != d or m > limit:
                continue
            seen[e] = before
            for f, extra in self.next[e]:
                if f in seen:
                    continue
                for g in want.get(f, ()):
                    price = c + extra + g[1] * self.cost[f]
                    if g not in found or price < found[g][0]:
                        run, b = [f], e
                        while b is not None:
                            run.append(b); b = seen[b]
                        found[g] = (price, m + g[1], run[::-1])
                k += 1
                n = self.len[f >> 1]
                heapq.heappush(q, (c + extra + n * self.cost[f], m + n, k, f, e))
        return found


def platforms(elements):
    """Every platform's outline or centre line, sampled every 3 m."""
    out = []
    for e in elements:
        t = e.get("tags", {})
        if t.get("subway") == "yes" or t.get("tram") == "yes" or not (str(t.get("railway", "")).startswith("platform") or t.get("public_transport") == "platform"):
            continue
        for g in [e["geometry"]] if e["type"] == "way" else [m["geometry"] for m in e.get("members", []) if m.get("geometry")]:
            p = project(*np.array([(v["lat"], v["lon"]) for v in g]).T)
            s = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(p, axis=0).T))])
            if s[-1] > 5:
                at = np.linspace(0, s[-1], int(s[-1] // 3) + 2)
                out.append(np.stack([np.interp(at, s, p[:, c]) for c in (0, 1)], 1))
    return out


def berths(net, elements, stations):
    """For each station, the stretches of track beside its platforms: [(section, from, to, distance off)]."""
    pts, own = [], []
    for k, run in enumerate(net.nodes):
        n = max(2, int(net.len[k] // 4)); t = np.linspace(0, net.len[k], n)
        pts.append(np.column_stack([np.interp(t, net.s[k], net.p[run][:, c]) for c in (0, 1)] + [t])); own.append(np.full(n, k))
    q, own = np.concatenate(pts), np.concatenate(own)
    grid = Grid(q[:, :2], 25.0)
    where = np.array([p for _, p in stations])
    out = [[] for _ in stations]
    for p in platforms(elements):
        d = np.hypot(*(where - p.mean(0)).T); i = int(d.argmin())
        if d[i] > STATION:
            continue
        beside = collections.defaultdict(list)
        for v in p:
            j = grid.near(v, LOOSE)
            off = np.hypot(*(q[j, :2] - v).T)
            for k in set(own[j].tolist()):
                m = own[j] == k; b = off[m].argmin()
                beside[k].append((q[j[m][b], 2], off[m][b]))
        for k, b in beside.items():
            s, off = np.array(b).T
            if s.max() - s.min() > 15:
                out[i].append((k, float(s.min()), float(s.max()), float(np.percentile(off, 20))))
    for i, found in enumerate(out):
        best = min((b[3] for b in found), default=None)
        merged = {}
        for k, a, b, off in found:
            if off <= BESIDE or off <= best + 1.5:
                o = merged.get(k)
                merged[k] = (min(a, o[0]), max(b, o[1]), min(off, o[2])) if o else (a, b, off)
        out[i] = [(k, *v) for k, v in merged.items()]
    # A platform can run past a switch: the longest piece is where the train stands.
    return out, grid, q, own


def read(feed):
    with zipfile.ZipFile(feed) as z:
        table = lambda n: csv.DictReader(io.TextIOWrapper(z.open(n + ".txt"), "utf-8-sig"))
        stops = {r["stop_id"]: (r["stop_name"], float(r["stop_lat"]), float(r["stop_lon"])) for r in table("stops")}
        calls = collections.defaultdict(list)
        for r in table("stop_times"):
            calls[r["trip_id"]].append((int(r["stop_sequence"]), r["stop_id"], float(r["shape_dist_traveled"])))
    patterns = collections.defaultdict(list)
    for t, c in calls.items():
        c.sort()
        patterns[tuple(v[1] for v in c)].append((t, [v[2] for v in c]))
    return stops, patterns


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--osm", type=Path, required=True); ap.add_argument("--feed", type=Path, required=True); ap.add_argument("--out", type=Path)
    a = ap.parse_args()
    if not a.osm.exists():
        download(a.osm)
    began = time.time()
    elements = json.loads(a.osm.read_text())["elements"]
    net = Network(elements)
    print(f"{net.len.sum() / 1000:.0f} km of track in {len(net.nodes)} sections ({time.time() - began:.0f} s)")
    stops, patterns = read(a.feed)
    ids = list(stops)
    at = project(*np.array([stops[i][1:] for i in ids]).T)
    found, grid, q, own = berths(net, elements, [(stops[i][0], p) for i, p in zip(ids, at)])
    place, bare = {}, []
    for i, p, b in zip(ids, at, found):
        if not b:
            bare.append(stops[i][0])
            j = grid.near(p, 250.0); d = np.hypot(*(q[j, :2] - p).T)
            b = [(int(k), *(2 * [float(q[j[own[j] == k][d[own[j] == k].argmin()], 2])]), 99.0) for k in set(own[j].tolist())]
        place[i] = [(2 * k + d, (lo + hi) / 2 if not d else net.len[k] - (lo + hi) / 2, off, hi - lo) for k, lo, hi, off in b for d in (0, 1)]
    print(f"{len(ids) - len(bare)} of {len(ids)} stations have a platform beside the track ({time.time() - began:.0f} s); without: {', '.join(bare) or 'none'}")

    memo = {}

    def hop(i, j, metres):
        if (i, j) not in memo:
            goals = [c[:2] for c in place[j]]
            memo[i, j] = [net.reach(d, s, goals, 1.25 * metres + 3000) for d, s, *_ in place[i]]
        return memo[i, j]

    out, failed = [], []
    for calls, trips in patterns.items():
        dist = trips[0][1]
        best = [(0.0 if c[3] else 500.0, None, 0) for c in place[calls[0]]]
        back = []
        for n, (i, j) in enumerate(zip(calls, calls[1:])):
            runs = hop(i, j, dist[n + 1] - dist[n])
            step = [(math.inf, None, 0)] * len(place[j])
            for x, r in enumerate(runs):
                for turned, y0 in ((0, x), (1, x ^ 1)):
                    if turned and n == 0 or best[y0][0] == math.inf:
                        continue
                    for y, c in enumerate(place[j]):
                        g = r.get(c[:2])
                        if g and best[y0][0] + g[0] + turned * REVERSE + (0 if c[3] else 500) < step[y][0]:
                            step[y] = (best[y0][0] + g[0] + turned * REVERSE + (0 if c[3] else 500), (y0, x), turned)
            if all(s[0] == math.inf for s in step):
                failed.append((stops[calls[0]][0], stops[calls[-1]][0], f"{stops[i][0]} > {stops[j][0]}", len(trips)))
                break
            back.append(step); best = step
        else:
            y = min(range(len(best)), key=lambda y: best[y][0])
            legs, reversals = [], 0
            for n in range(len(back) - 1, -1, -1):
                _, (y0, x), turned = back[n][y]
                g = hop(calls[n], calls[n + 1], 0)[x][place[calls[n + 1]][y][:2]]
                legs.append({"from": place[calls[n]][x][:2], "to": place[calls[n + 1]][y][:2], "m": g[1], "run": g[2], "platform": place[calls[n + 1]][y][3]})
                reversals += turned; y = y0
            legs.reverse()
            out.append({"calls": calls, "trips": [t for t, _ in trips], "cp": dist[-1], "m": sum(l["m"] for l in legs), "reversals": reversals, "legs": legs})

    print(f"\n{len(out)} of {len(patterns)} stopping patterns have a drivable path ({time.time() - began:.0f} s)")
    for f in failed:
        print("  no path: %s to %s, stuck at %s (%d trips)" % f)
    whole = [o for o in out if all(l["platform"] for l in o["legs"])]
    print(f"{len(whole)} of them stop at a platform at every call")
    off = sorted(out, key=lambda o: -abs(o["m"] / o["cp"] - 1))
    print(f"{sum(abs(o['m'] / o['cp'] - 1) < 0.02 for o in out)} are within 2% of CP's distance; worst:")
    for o in off[:6]:
        print(f"  {stops[o['calls'][0]][0]} to {stops[o['calls'][-1]][0]}: {o['m'] / 1000:.1f} km, CP {o['cp'] / 1000:.1f}")
    ran = collections.Counter()
    for o in out:
        for l in o["legs"]:
            for d in l["run"]:
                ran["m"] += net.len[d >> 1]; ran["wrong"] += net.len[d >> 1] * net.wrong[d]
                ran["siding"] += net.len[d >> 1] * (net.cost[d] - 1 - WRONG * net.wrong[d]) / SIDING
    print(f"on the right-hand track for {ran['wrong'] / ran['m']:.1%} of the way, on sidings for {ran['siding'] / ran['m']:.1%}")
    turned = [o for o in out if o["reversals"]]
    print(f"{len(turned)} patterns change ends on the way: " + "; ".join(sorted({f"{stops[o['calls'][0]][0]} to {stops[o['calls'][-1]][0]}" for o in turned})))
    used = {d >> 1 for o in out for l in o["legs"] for d in l["run"]}
    print(f"{sum(net.len[k] for k in used) / 1000:.0f} km of track used")
    if a.out:
        a.out.write_text(json.dumps(out))


if __name__ == "__main__":
    main()
