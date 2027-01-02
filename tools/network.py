#!/usr/bin/env python3
"""The national railway from one build: every CP stopping pattern as a path over real track, at real heights.

  python3 tools/network.py --osm /tmp/portugal.json --feed /tmp/gtfs.zip --tiles /tmp/tiles [--out network]

--osm is a cached Overpass reply and --tiles a folder of terrain tiles; what is missing
is downloaded there. --feed is CP's timetable. Needs numpy, pillow and pyyaml. The
same input gives the same files.

  1. makes one graph of the mapped track, and finds for every stopping pattern in the
     feed one drivable run that passes a platform at each call: over the tracks the
     map's own train routes take, or where it has none on the left of a pair and off
     the sidings, past a loop where it does not call, and never round a turn a train
     could not take;
  2. shapes all track used by a path or near one (network_shape.py) and gives it its
     heights (network_heights.py);
  3. cuts it into sections and writes them square by square (network_parts.py,
     network_pack.py), with the speed limits that network/limit-corrections.yaml
     corrects;
  4. drives every path from the files alone, and reports. The first line is how many
     pass every check; what is guessed or coarse is listed.

Map data (c) OpenStreetMap contributors, ODbL 1.0; heights see network_heights.py.

What of this is Portugal's is in PORTUGAL. Another country has a tool of its own that says
the same of it and calls `build`: tools/japan.py.
"""

import argparse, collections, csv, dataclasses, datetime, functools, gzip, heapq, io, json, math, sys, time, urllib.parse, urllib.request, zipfile
from pathlib import Path

import numpy as np
import yaml

from network_heights import COARSE, CREDITS, RAIL, Ground, beside, level, rough, under
from network_pack import ABOVE, Network as Files, Pack
from network_parts import Sections
from network_shape import ASTRAY, STEP, TIGHTEST, TURNOUT, Shape, near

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
ELSEWAY = 3.0       # ... and leaving the tracks the map says this train takes
CLOSED = 20.0       # ... and track no passenger train may use
REVERSE = 4000.0    # cost of changing ends, in m
MEETING = 0.75      # share of a pattern's trains that must meet another in a loop for all of them to be sent through it
REJOIN = 500.0      # m past the end of a loop by which it is back on the through track
STATION = 450.0     # platforms further than this from CP's own point belong to another station
SHORT = 120.0       # a platform with less than this beside the track is a poor place to stop
ELSEWHERE = 800.0   # cost of standing at another track than the one the map stops this train on
OPERATOR = "Comboios de Portugal"
ROOT = Path(__file__).resolve().parent.parent
# What a train can run on. Curves: see TIGHTEST. Ramps, over 100 m: IP's Network Statement 2028, Annex 2.3.6, has none on broad gauge
# above 22 per thousand, rounded down and leaving out short ones; for the metre gauge INF TSI (EU 1299/2014) 4.2.3.3. Vertical curves: 4.2.3.5.
# Gauge 1067: Japan's Ministry of Land (MLIT), interpretation of the technical standards for railways, III-7 (article 18), where no locomotive draws goods.
RAMP = {"1668": 0.025, "1000": 0.035, "1067": 0.035}
GAUGES = {"1668": "broad gauge", "1000": "metre gauge", "1067": "gauge 1067"}
CREST, HOLLOW = 500.0, 900.0
KINK = 1.0          # degrees of turn at one point that its neighbours do not share


def grid(lat0, lon0, scale=1.0):
    """A national grid as (project, unproject): transverse Mercator on the GRS80 ellipsoid about an origin, metres east and north of it."""
    def project(lat, lon):
        return ahead(lat, lon, lat0, lon0) * scale

    def unproject(p):
        """Latitude and longitude of points on the grid, to a millimetre: `project`, solved."""
        p = np.asarray(p, float)
        lat, lon = lat0 + p[..., 1] / 111030, lon0 + p[..., 0] / 85790
        for _ in range(6):
            off = p - project(lat, lon)
            lat, lon = lat + off[..., 1] / 111030, lon + off[..., 0] / (111320 * np.cos(np.radians(lat)))
        return lat, lon

    return project, unproject


def ahead(lat, lon, lat0, lon0):
    a, f = 6378137.0, 1 / 298.257222101
    n = f / (2 - f)
    A = a / (1 + n) * (1 + n ** 2 / 4 + n ** 4 / 64)
    al = (n / 2 - 2 * n ** 2 / 3 + 5 * n ** 3 / 16, 13 * n ** 2 / 48 - 3 * n ** 3 / 5, 61 * n ** 3 / 240)
    e = 2 * math.sqrt(n) / (1 + n)

    def tm(lat, lon):
        p, l = np.radians(lat), np.radians(np.asarray(lon) - lon0)
        t = np.sinh(np.arctanh(np.sin(p)) - e * np.arctanh(e * np.sin(p)))
        xi, eta = np.arctan2(t, np.cos(l)), np.arctanh(np.sin(l) / np.sqrt(1 + t * t))
        x = A * (eta + sum(c * np.cos(2 * j * xi) * np.sinh(2 * j * eta) for j, c in enumerate(al, 1)))
        y = A * (xi + sum(c * np.sin(2 * j * xi) * np.cosh(2 * j * eta) for j, c in enumerate(al, 1)))
        return x, y

    x, y = tm(np.asarray(lat, float), np.asarray(lon, float))
    return np.stack([x, y - tm(lat0, lon0)[1]], -1)


@dataclasses.dataclass
class Country:
    """What a build has to be told of a country."""
    who: str                                    # whose timetable it is, for the report
    timetable: str                              # ... and in the credits
    epsg: str
    project: object
    unproject: object
    query: str                                  # what Overpass is asked for
    operator: str                               # of the map's train routes that its trains take
    tool: str
    gauge: str = "1668"                         # of track that the map gives none
    ground: type = Ground                       # where heights are read
    heights: list = dataclasses.field(default_factory=lambda: CREDITS)
    above: float = ABOVE                        # m from rail to platform where the map does not say
    astray: float = ASTRAY                      # m that a track may leave the mapped line to be no sharper than a train can take
    limits: str = ""                            # where the speed limits come from, if not from the map


# ETRS89 / PT-TM06: true to 2 cm in 100 m everywhere on the mainland.
project, unproject = grid(39.66825833333333, -8.133108333333334)
PORTUGAL = Country(who="CP", timetable="CP – Comboios de Portugal, published timetable feed", epsg="EPSG:3763", project=project, unproject=unproject, query=QUERY, operator=OPERATOR, tool="tools/network.py")


def download(path, query=QUERY):
    r = urllib.request.Request("https://overpass-api.de/api/interpreter", data=urllib.parse.urlencode({"data": query}).encode(),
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

    def __init__(self, elements, country=PORTUGAL):
        self.country = country
        self.ways = [e for e in elements if e["type"] == "way" and e["tags"].get("railway") in ("rail", "narrow_gauge") and len(e["nodes"]) > 1]
        ids, ll = {}, []
        for w in self.ways:
            for n, g in zip(w["nodes"], w["geometry"]):
                if n not in ids:
                    ids[n] = len(ll); ll.append((g["lat"], g["lon"]))
        self.ids, self.p = ids, country.project(*np.array(ll).T)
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
        """Which way a run sets off. A balloon loop shorter than LOOK is judged by its first edge."""
        v = self.p[run[1:]] - self.p[run[0]]
        r = np.hypot(*v.T)
        far = np.flatnonzero(r >= LOOK)
        i = far[0] if len(far) else len(r) - 1 if r[-1] > 0 else 0
        return v[i] / r[i]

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
        self.closed = np.array([self.shut(k) for k in range(len(self.nodes))])
        self.loop = np.zeros(len(self.nodes), bool)
        self.wrong = np.zeros(2 * len(self.nodes))
        for k in range(len(self.nodes)):
            siding = np.mean([t is not None for t, _ in self.tag(k, "service")])
            self.loop[k] = siding > 0.5
            wrong = [left[k] / count[k], right[k] / count[k]]
            for way in {t if s > 0 else {"forward": "backward", "backward": "forward"}.get(t, t) for t, s in self.tag(k, "railway:preferred_direction")} - {None}:
                wrong = {"forward": [0, 1], "backward": [1, 0]}.get(way, [0, 0])
            for d in (0, 1):
                self.wrong[2 * k + d] = wrong[d]
                cost[2 * k + d] = 1 + WRONG * wrong[d] + SIDING * siding + CLOSED * self.closed[k]
        return cost

    def shut(self, k):
        """How much of a section is a yard, an industrial spur or a freight-only line."""
        t = [self.ways[self.of[a, b][0]]["tags"] for a, b in zip(self.nodes[k], self.nodes[k][1:])]
        no = [v.get("service") in ("yard", "spur") or v.get("usage") == "industrial" or v.get("railway:traffic_mode") == "freight" for v in t]
        return float(np.average(no, weights=np.maximum(np.diff(self.s[k]), 1e-6)))

    @functools.cache
    def measure(self, i):
        """Metres along mapped way i to each of its nodes."""
        nodes = [self.ids[n] for n in self.ways[i]["nodes"]]
        return dict(zip(nodes, np.concatenate([[0], np.cumsum(np.hypot(*np.diff(self.p[nodes], axis=0).T))]).tolist()))

    def along(self, ways):
        """Which sections these ways run along. A route can end part-way, but only a junction lets it leave."""
        return np.array([any(self.of[e][0] in ways for e in zip(run, run[1:])) for run in self.nodes])

    def reach(self, d, s, goals, limit, cost=None):
        """Cheapest runs from `s` metres along directed section `d` to each (section, place) in `goals`: {goal: (cost, metres, sections)}."""
        cost = self.cost if cost is None else cost
        want = collections.defaultdict(list)
        for g in goals:
            want[g[0]].append(g)
        found = {}
        for g in want.get(d, ()):
            if g[1] > s:
                found[g] = ((g[1] - s) * cost[d], g[1] - s, [d])
        rest = self.len[d >> 1] - s
        q, seen, k = [(rest * cost[d], rest, 0, d, None)], {}, 0
        while q and (len(found) < len(goals) or q[0][0] < max(f[0] for f in found.values())):
            c, m, _, e, before = heapq.heappop(q)
            if e in seen and e != d or m > limit:
                continue
            seen[e] = before
            for f, extra in self.next[e]:
                if f in seen:
                    continue
                for g in want.get(f, ()):
                    price = c + extra + g[1] * cost[f]
                    if g not in found or price < found[g][0]:
                        run, b = [f], e
                        while b is not None:
                            run.append(b); b = seen[b]
                        found[g] = (price, m + g[1], run[::-1])
                k += 1
                n = self.len[f >> 1]
                heapq.heappush(q, (c + extra + n * cost[f], m + n, k, f, e))
        return found


def through(net, run):
    """A run with each loop on the way swapped for the through track beside it, where the rules know one: (sections, [(loop, through track)])."""
    out, swaps, j = [run[0]], [], 1
    while j < len(run):
        if net.loop[run[j] >> 1] and not net.loop[out[-1] >> 1]:
            back, gone = {}, 0.0                                # where the loop may have joined the through track again
            for e in range(j + 1, len(run)):
                gone += net.len[run[e - 1] >> 1]
                if not net.loop[run[e] >> 1]:
                    back[run[e], 0.0] = e, gone
                    if gone > min(m for _, m in back.values()) + REJOIN:
                        break
            found = net.reach(out[-1], net.len[out[-1] >> 1], list(back), 2 * gone) if back else {}
            for g, (e, gone) in back.items():
                if g in found and not net.loop[[d >> 1 for d in found[g][2]]].any():
                    way = found[g][2][1:-1]
                    out += way; swaps.append((run[j:e], way)); j = e
                    break
        out.append(run[j]); j += 1
    return out, swaps


def metres(net, l):
    """How long a leg is."""
    return sum(net.len[d >> 1] for d in l["run"][:-1]) + l["to"][1] - l["from"][1]


def left(net, loop, way):
    """Whether a train finds the loop on the left of the through track."""
    (x, y), (u, v) = net.out[way[0]], net.out[loop[0]]
    return x * v > y * u


def unloop(net, place, out, trains):
    """Move calls from a loop of a single line to its through track, if that has a platform too.

    The map's routes were drawn on the left through a station, so a loop on the left says nothing by itself. Trains both ways
    are booked on the through track, and one is sent to the loop to meet another: GPIAAF's report F_RI2019/03 has a day of that at
    Livração. So a loop is kept where trains call in it the other way too, or where nearly all of a pattern's trains have a meeting there."""
    called = {l["to"][0] for o in out for l in o["legs"][:-1]}
    at, over = [], collections.defaultdict(set)                 # where on its way a path has each section and each call, and which paths run a section
    for x, o in enumerate(out):
        gone, where = 0.0, {}
        for l in o["legs"]:
            m = gone - l["from"][1]
            for d in l["run"]:
                where[d] = m, m + net.len[d >> 1]; m = where[d][1]; over[d].add(x)
            gone += metres(net, l)
        at.append((where, np.repeat(np.cumsum([0.0] + [metres(net, l) for l in o["legs"]]), 2)))

    def inside(x, t, first, last):
        """The minutes from which to which trip t of path x is between the start of one section and the end of another."""
        where, calls = at[x]
        return np.interp((where[first][0], where[last][1]), calls, trains[t][1])

    def meet(x, loop, back):
        """The share of a pattern's trains that are in the station with one of those that go the other way over the sections `back`."""
        others = [(trains[t][0], *inside(y, t, *back)) for y in over[back[0]] & over[back[1]] for t in out[y]["trips"]]
        run = met = 0
        for t in out[x]["trips"]:
            a, b = inside(x, t, loop[0], loop[-1])
            run += len(trains[t][0]); met += len(trains[t][0] & set().union(*(days for days, c, d in others if c <= b and a <= d)))
        return met / max(run, 1)

    for x, o in enumerate(out):
        for n, i in enumerate(o["calls"][1:-1], 1):
            a, b = o["legs"][n - 1:n + 1]
            if not net.loop[a["to"][0] >> 1] or b["turned"]:
                continue
            run = a["run"] + b["run"][1:]
            for loop, way in through(net, run)[1]:
                if a["to"][0] not in loop:
                    continue
                j = run.index(loop[0]); back = run[j + len(loop)] ^ 1, run[j - 1] ^ 1
                stand = max((c for c in place[i] if c[0] in way), key=lambda c: c[3], default=None)
                if (stand and stand[3] >= min(SHORT, a["platform"]) and over[back[0]] & over[back[1]] and left(net, loop, way)
                        and not {d ^ 1 for d in loop} & called and meet(x, loop, back) < MEETING):
                    k = way.index(stand[0])
                    a["run"], b["run"] = run[:j] + way[:k + 1], way[k:] + run[j + len(loop):]
                    a["to"] = b["from"] = stand[:2]
                    a["platform"] = stand[3]; o["moved"][n] = loop, way
                    a["m"], b["m"] = metres(net, a), metres(net, b)
                    o["m"] = sum(l["m"] for l in o["legs"])


def platforms(elements, project=project):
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
    for p in platforms(elements, net.country.project):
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
    """CP's stops, its stopping patterns {calls: [(trip, train type, metres from the first call)]}, and when each trip runs {trip: (days, [minutes at its first call, ...])}, arrival and departure by turns."""
    with zipfile.ZipFile(feed) as z:
        table = lambda n: csv.DictReader(io.TextIOWrapper(z.open(n + ".txt"), "utf-8-sig"))
        stops = {r["stop_id"]: (r["stop_name"], float(r["stop_lat"]), float(r["stop_lon"])) for r in table("stops")}
        kind = {r["route_id"]: r["route_short_name"] for r in table("routes")}
        kind = {r["trip_id"]: kind[r["route_id"]] for r in table("trips")}
        calls = collections.defaultdict(list)
        for r in table("stop_times"):
            clock = [sum(int(v) * u for v, u in zip(r[k].split(":"), (60, 1, 1 / 60))) for k in ("arrival_time", "departure_time")]
            calls[r["trip_id"]].append((int(r["stop_sequence"]), r["stop_id"], float(r["shape_dist_traveled"]), clock))
        day = lambda v: datetime.date(int(v[:4]), int(v[4:6]), int(v[6:])).toordinal()
        week = ("monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday")
        runs = {r["service_id"]: {d for d in range(day(r["start_date"]), day(r["end_date"]) + 1) if r[week[(d - 1) % 7]] == "1"} for r in table("calendar")}
        for r in table("calendar_dates"):
            (runs[r["service_id"]].add if r["exception_type"] == "1" else runs[r["service_id"]].discard)(day(r["date"]))
        days = {r["trip_id"]: runs[r["service_id"]] for r in table("trips")}
    patterns, trains = collections.defaultdict(list), {}
    for t, c in calls.items():
        c.sort()
        patterns[tuple(v[1] for v in c)].append((t, kind[t], [v[2] - c[0][2] for v in c]))     # a train from over the border does not start at 0
        trains[t] = days[t], [m for v in c for m in v[3]]
    return stops, patterns, trains


def routes(net, elements, ids, at):
    """The train routes the map has for this operator: [{id, kind, calls: {stop: (order, node)}, on: which sections}]."""
    of = {w["id"]: i for i, w in enumerate(net.ways)}
    out = []
    for e in elements:
        if e["type"] != "relation" or e["tags"].get("route") != "train" or net.country.operator not in e["tags"].get("operator", ""):
            continue
        calls = {}
        for m in e["members"]:
            if m["type"] == "node" and m["role"].startswith("stop") and m["ref"] in net.ids:
                n = net.ids[m["ref"]]; d = np.hypot(*(at - net.p[n]).T); i = int(d.argmin())
                if d[i] < STATION:
                    calls.setdefault(ids[i], (len(calls), n))
        ways = {of[m["ref"]] for m in e["members"] if m["type"] == "way" and not m["role"] and m["ref"] in of}
        out.append({"id": e["id"], "kind": e["tags"].get("ref", "").split(" ")[0], "calls": calls, "on": net.along(ways)})
    return out


def likeliest(known, calls, kind):
    """For each hop of a pattern, the mapped route that runs it in the same direction and is most like this train; None where there is none."""
    def like(r):
        on = [r["calls"][c][0] for c in calls if c in r["calls"]]
        forward = sum(a < b for a, b in zip(on, on[1:]))
        return forward, r["kind"] == kind, -len(r["calls"]), -r["id"]

    order = sorted(range(len(known)), key=lambda i: like(known[i]), reverse=True)
    return [next((i for i in order if a in known[i]["calls"] and b in known[i]["calls"] and known[i]["calls"][a][0] < known[i]["calls"][b][0]), None)
            for a, b in zip(calls, calls[1:])]


def places(net, elements, stops, ids, at):
    """Where a train can stand at each stop: {stop: [(directed section, metres along it, metres off the platform, platform length)]}, and the stops with no platform."""
    found, grid, q, own = berths(net, elements, [(stops[i][0], p) for i, p in zip(ids, at)])
    place, bare = {}, []
    for i, p, b in zip(ids, at, found):
        if not b:
            bare.append(i)
            j = grid.near(p, 250.0); d = np.hypot(*(q[j, :2] - p).T)
            b = [(int(k), *(2 * [float(q[j[own[j] == k][d[own[j] == k].argmin()], 2])]), 99.0) for k in sorted(set(own[j].tolist()))]
        place[i] = [(2 * k + d, (lo + hi) / 2 if not d else net.len[k] - (lo + hi) / 2, off, hi - lo) for k, lo, hi, off in b for d in (0, 1)]
    return place, bare


def choose(net, place, patterns, known):
    """The run each pattern takes: ([{calls, trips, kind, cp, legs}], [(calls, the call it cannot reach)])."""
    memo = {}
    # The tracks of a mapped route are what its trains use, whatever the map calls them and whichever side they are on.
    costs = [np.where(np.repeat(r["on"], 2), 1, net.cost + ELSEWAY).tolist() for r in known] + [net.cost.tolist()]
    of = collections.defaultdict(set)
    for k, run in enumerate(net.nodes):
        for n in run:
            of[n].add(k)

    def stand(i, r):
        """What it costs to stop at each place of a station, on a train of route r."""
        here = of[known[r]["calls"][i][1]] if r < len(known) else None
        return [(2 * max(0.0, SHORT - c[3]) if c[3] else 500.0) + (ELSEWHERE if here and c[0] >> 1 not in here else 0) for c in place[i]]

    def hop(i, j, r, metres):
        if (i, j, r) not in memo:
            goals = [c[:2] for c in place[j]]
            memo[i, j, r] = [net.reach(d, s, goals, 1.25 * metres + 3000, costs[r]) for d, s, *_ in place[i]]
        return memo[i, j, r]

    out, failed = [], []
    for calls, trips in patterns.items():
        dist, kind = trips[0][2], collections.Counter(k for _, k, _ in trips).most_common(1)[0][0]
        by = [len(known) if r is None else r for r in likeliest(known, calls, kind)]
        best, back = [(c, None, 0) for c in stand(calls[0], by[0])], []
        for n, (i, j) in enumerate(zip(calls, calls[1:])):
            runs, halt = hop(i, j, by[n], dist[n + 1] - dist[n]), stand(j, by[n])
            step = [(math.inf, None, 0)] * len(place[j])
            for x, r in enumerate(runs):
                for turned, y0 in ((0, x), (1, x ^ 1)):
                    if turned and n == 0 or best[y0][0] == math.inf:
                        continue
                    for y, c in enumerate(place[j]):
                        g = r.get(c[:2])
                        if g and (price := best[y0][0] + g[0] + turned * REVERSE + halt[y]) < step[y][0]:
                            step[y] = (price, (y0, x), turned)
            if all(s[0] == math.inf for s in step):
                failed.append((calls, n)); break
            back.append(step); best = step
        else:
            y, legs = min(range(len(best)), key=lambda y: best[y][0]), []
            for n in range(len(back) - 1, -1, -1):
                _, (y0, x), turned = back[n][y]
                end = place[calls[n + 1]][y]
                _, _, run = hop(calls[n], calls[n + 1], by[n], 0)[x][end[:2]]
                run, loops = through(net, run)
                legs.append({"from": place[calls[n]][x][:2], "to": end[:2], "run": run, "platform": end[3], "turned": bool(turned),
                             "route": None if by[n] == len(known) else known[by[n]]["id"], "loops": loops})
                legs[-1]["m"] = metres(net, legs[-1])
                y = y0
            out.append({"calls": calls, "trips": [t for t, *_ in trips], "kind": kind, "cp": dist[-1], "hops": np.diff(dist).tolist(),
                        "m": sum(l["m"] for l in legs), "legs": legs[::-1], "platform": place[calls[0]][y][3], "moved": {}})
    return out, failed


def followed(net, o):
    """The stretches of section a path covers: (leg, directed section, from, to)."""
    for n, l in enumerate(o["legs"]):
        for j, d in enumerate(l["run"]):
            yield n, d, l["from"][1] if j == 0 else 0.0, l["to"][1] if j == len(l["run"]) - 1 else float(net.len[d >> 1])


def passed(o, n):
    """The loops that leg n of a path is taken past: [(loop, through track)]."""
    return o["legs"][n]["loops"] + [o["moved"][c] for c in (n, n + 1) if c in o["moved"]]


def agreement(net, out, known, stops):
    """How far paths keep to the map's own train routes: share of the way on their tracks, share of stops on the track they stop on, share of the way beside their loops, the stops moved out of one, and the others on another track."""
    on = off = past = right = 0.0
    moved, wrong = collections.Counter(), collections.Counter()
    for o in out:
        by = [known[r] if r is not None else None for r in likeliest(known, o["calls"], o["kind"])]
        for n, d, a, b in followed(net, o):
            if by[n]:
                on, off = (on + b - a, off) if by[n]["on"][d >> 1] else (on, off + b - a)
                past += b - a if not by[n]["on"][d >> 1] and any(d in way for _, way in passed(o, n)) else 0
        for n, i in enumerate(o["calls"]):
            r = by[max(0, n - 1)]
            if n in o["moved"]:
                moved[stops[i][0]] += 1
            elif r and i in r["calls"]:
                q, near = net.p[r["calls"][i][1]], []
                for l in o["legs"][max(0, n - 1):n + 1]:
                    for d in l["run"]:
                        p = net.p[net.nodes[d >> 1]]; a, v = p[:-1], np.diff(p, axis=0)
                        t = np.clip(((q - a) * v).sum(1) / np.maximum((v ** 2).sum(1), 1e-9), 0, 1)
                        near.append(np.hypot(*(a + t[:, None] * v - q).T).min())
                if min(near) < 1.5:
                    right += 1
                else:
                    wrong[stops[i][0]] += 1
    return on / (on + off), right / (right + sum(moved.values()) + sum(wrong.values())), past / (on + off), moved, wrong


def posts(net, elements, out):
    """Path distance between neighbouring km posts of a line, against what the posts say: {line: [(km, km, metres on the path)]}."""
    at = []
    for e in elements:
        if e["type"] == "node" and e["tags"].get("railway") == "milestone" and e["id"] in net.ids:
            try:
                at.append((float((e["tags"].get("railway:position:exact") or e["tags"].get("railway:position", "")).replace(",", ".")), net.ids[e["id"]]))
            except ValueError:
                pass
    km, node = np.array([k for k, _ in at]), np.array([n for _, n in at], int)
    line = {}
    for n in node.tolist():
        names = [net.ways[net.of[n, m][0]]["tags"].get("name") for m in net.adj[n]]
        line[n] = next((v.split(" - ")[0] for v in names if v), "unnamed track")
    found, left = collections.defaultdict(dict), {d >> 1 for o in out for _, d, *_ in followed(net, o)}
    for o in sorted(out, key=lambda o: -o["m"]):
        uses = {d >> 1 for _, d, *_ in followed(net, o)}
        if not uses & left:
            continue
        left -= uses
        p, s, gone = [], [], 0.0
        for _, d, a, b in followed(net, o):
            run, m = net.nodes[d >> 1], net.s[d >> 1]
            m, run = (m[-1] - m[::-1], run[::-1]) if d & 1 else (m, run)
            i = np.flatnonzero((m > a) & (m < b))
            c = np.r_[a, m[i], b]
            p.append(np.stack([np.interp(c, m, net.p[run][:, k]) for k in (0, 1)], 1)); s.append(gone + c - a); gone += b - a
        p, s = np.concatenate(p), np.concatenate(s)
        grid, seen = Grid(net.p[node], 500.0), {}
        a, v = p[:-1], np.diff(p, axis=0)
        for i in range(len(a)):
            for j in grid.near((a[i] + a[i + 1]) / 2 if i + 1 < len(a) else a[i], 20 + np.hypot(*v[i]) / 2):
                q = net.p[node[j]]
                t = min(1.0, max(0.0, float((q - a[i]) @ v[i] / max(v[i] @ v[i], 1e-9)))); r = float(np.hypot(*(a[i] + t * v[i] - q)))
                if r < 14 and r < seen.get(j, (99,))[0]:           # a post beside either track of a pair serves both
                    seen[j] = r, s[i] + t * math.hypot(*v[i])
        hits = sorted((m, km[j], line[int(node[j])], int(j)) for j, (_, m) in seen.items())
        for (m, k, name, i), (n, l, other, j) in zip(hits, hits[1:]):
            if name == other and 0.4 < abs(l - k):
                found[name][min(i, j), max(i, j)] = (float(k), float(l), n - m)
    return {k: list(v.values()) for k, v in sorted(found.items())}


def flaws(net, o, known):
    """What a train could not do on this path: [reason]."""
    out, gauge = [], set()
    runs, at = [l["run"] for l in o["legs"]], o["legs"][0]["from"][0]
    for l, run in zip(o["legs"], runs):
        if run[0] != (at ^ 1 if l["turned"] else at):
            out.append("a break at a stop")
        at = run[-1]
        for a, b in zip(run, run[1:]):
            if net.end(a) != net.nodes[b >> 1][-1 if b & 1 else 0]:
                out.append("a break")
            elif b not in [e for e, _ in net.next[a]]:
                out.append("an impossible turn")
        for d in run:
            t = net.ways[net.of[tuple(net.nodes[d >> 1][:2])][0]]["tags"]
            gauge.add(t.get("gauge") or ("1000" if t["railway"] == "narrow_gauge" else net.country.gauge))
            if net.closed[d >> 1] > 0.5 and not any(r["on"][d >> 1] for r in known):
                out.append("track no passenger train uses")
    if len(gauge) > 1:
        out.append("a change of gauge")
    if abs(o["m"] / o["cp"] - 1) > 0.02:
        out.append(f"more than 2% off {net.country.who}'s distance")
    if not all([o["platform"], *(l["platform"] for l in o["legs"])]):
        out.append("a call with no platform")
    return sorted(set(out))


def ride(net, path):
    """Drive a path from the files alone: ({fault: (where, what)}, tightest curve, steepest 100 m, gauge)."""
    out, tight, steep, lim = {}, math.inf, 0.0, "1668"
    for run in path["runs"]:
        p, h = [], []
        for i in run["sections"]:
            s = net.section(i)
            q, z = (s["p"], s["h"]) if i > 0 else (s["p"][::-1], s["h"][::-1])
            lim = min(lim, g) if (g := str(s.get("gaugeMm"))) in RAMP else lim
            if p and (np.abs(p[-1][-1] - q[0]).max() > 0.0015 or abs(h[-1][-1] - z[0]) > 0.0015):
                out["a break"] = q[0], f"{np.hypot(*(p[-1][-1] - q[0])):.2f} m"
            p.append(q if not p else q[1:]); h.append(z if not h else z[1:])
        p, h = np.concatenate(p), np.concatenate(h)
        s = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(p, axis=0).T))])
        # Every 5 m, so that a short section between two switches weighs no more than its length.
        at = np.arange(0, s[-1], STEP)
        p, h = np.stack([np.interp(at, s, p[:, c]) for c in (0, 1)], 1), np.interp(at, s, h)
        turn = np.diff(np.unwrap(np.arctan2(*np.diff(p, axis=0).T[::-1]))) / STEP
        climb = np.diff(h) / STEP
        ramp, sag = np.convolve(climb, np.ones(20) / 20, "valid"), np.convolve(np.diff(climb) / STEP, np.ones(4) / 4, "valid")
        curve = np.convolve(turn, np.ones(4) / 4, "valid")
        kink = np.degrees(np.abs(turn[1:-1] - (turn[:-2] + turn[2:]) / 2)) * STEP
        radius, grade = 1 / max(np.abs(curve).max(), 1e-9), np.abs(ramp).max()
        tight, steep = min(tight, radius), max(steep, grade)
        for bad, i, what in ((radius < TIGHTEST[lim] * 0.95, np.abs(curve).argmax() + 2, f"a {radius:.0f} m curve"), (grade > RAMP[lim], np.abs(ramp).argmax() + 10, f"{1000 * grade:.0f} per thousand"),
                             (sag.max() > 1 / HOLLOW or -sag.min() > 1 / CREST, np.abs(sag).argmax() + 2, f"a {1 / max(np.abs(sag).max(), 1e-9):.0f} m vertical curve"), (kink.max() > KINK, kink.argmax() + 1, f"a {kink.max():.1f} degree kink")):
            if bad:
                out[what.split(" ", 1)[1] if what[0] == "a" else "too steep"] = p[i], what
        if any("platform" not in c for c in run["calls"]):
            out["a call with no platform"] = p[0], ""
    return out, tight, steep, lim


def stretches(shape, samples, on, where, line):
    """Where a mark on the samples of used track holds, as [(line, from station, to station, km)], the longest first. Two tracks side by side count once."""
    start, found = np.concatenate([[0], np.cumsum([len(a) for a, _ in samples])]), {}
    for links in shape.chains:
        mine = [(i, back) for i, back in links if shape.runs[i].used]
        if not mine:
            continue
        idx = np.concatenate([np.arange(start[i], start[i + 1])[::-1 if back else 1] for i, back in mine])
        p = np.concatenate([samples[i][1][::-1 if back else 1] for i, back in mine])
        e = np.flatnonzero(np.diff(np.concatenate([[False], on[idx], [False]]).astype(int)))
        joined = []
        for a, b in zip(e[::2], e[1::2]):
            if joined and (a - joined[-1][1]) * STEP < 1000:
                joined[-1][1] = b
            else:
                joined.append([a, b])
        for a, b in joined:
            km = on[idx[a:b]].sum() * STEP / 1000
            if km >= 0.1:
                r = shape.runs[mine[0][0]] if len(mine) == 1 else shape.runs[mine[int(np.searchsorted(np.cumsum([len(samples[i][0]) for i, _ in mine]), (a + b) // 2, "right"))][0]]
                key = (line(r), *sorted((where(p[a]), where(p[b - 1]))))
                found[key] = max(km, found.get(key, 0.0))
    return sorted(((*k, v) for k, v in found.items()), key=lambda x: -x[3])


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--osm", type=Path, required=True); ap.add_argument("--feed", type=Path, required=True); ap.add_argument("--tiles", type=Path, required=True)
    ap.add_argument("--out", type=Path, default=ROOT / "network")
    a = ap.parse_args()
    corrections = yaml.safe_load((ROOT / "network/limit-corrections.yaml").read_text())["corrections"]
    if not a.osm.exists():
        download(a.osm)
    osm = json.loads(a.osm.read_text())
    build(PORTUGAL, osm["elements"], osm["osm3s"]["timestamp_osm_base"], read(a.feed), a.tiles, a.out, corrections)


def build(country, elements, as_of, feed, tiles, out_to, corrections=()):
    """Steps 1 to 4. `feed` is what `read` gives."""
    project, who = country.project, country.who
    began, said = time.time(), []

    def say(text):
        said.append(text)

    def step(text):
        print(f"{time.time() - began:4.0f} s  {text}", file=sys.stderr, flush=True)

    net = Network(elements, country)
    step(f"{net.len.sum() / 1000:.0f} km of mapped track in {len(net.nodes)} sections")
    stops, patterns, trains = feed
    ids = list(stops)
    at = project(*np.array([stops[i][1:] for i in ids]).T)
    place, bare = places(net, elements, stops, ids, at)
    say(f"stations with a platform beside the track: {len(ids) - len(bare)} of {len(ids)}" + (f"; without: {', '.join(stops[i][0] for i in bare)}" if bare else ""))
    known = routes(net, elements, ids, at)
    name = lambda o: f"{stops[o['calls'][0]][0]} to {stops[o['calls'][-1]][0]}"
    say(f"agreement with the map's own {who} train routes:")
    for what, use in (("chosen by the rules alone", []), ("chosen with those routes as evidence", known)):
        out, failed = choose(net, place, patterns, use)
        if use:
            unloop(net, place, out, trains)
        way, halt, past, moved, wrong = agreement(net, out, known, stops)
        say(f"  {what}: {way:.1%} of the way and {halt:.1%} of stops on the same track" + (f", {past:.1%} of the way beside one of their loops" if past else ""))
    aside = {tuple(a): b for o in out for l in o["legs"] for a, b in l["loops"]}
    say(f"  taken past {len(aside)} loops those routes go through though the train does not call. {sum(left(net, a, b) for a, b in aside.items())} of them are on its left: that is how the routes were drawn, not a choice of track")
    say(f"  called at on the through track of a single line, not in a loop on the left, for the same reason: {', '.join(f'{k} ({v})' for k, v in sorted(moved.items()))}")
    say(f"  {who}'s times cannot be kept over many of those loops. That makes the times evidence for these paths, and no longer an independent check of them")
    say("  other stops on another track: " + (", ".join(f"{k} ({v})" for k, v in wrong.most_common()) or "none"))
    assumed = collections.Counter(f"{stops[o['calls'][n]][0]} > {stops[o['calls'][n + 1]][0]}" for o in out for n, l in enumerate(o["legs"]) if l["route"] is None)
    say(f"  ASSUMED, no mapped route there: {', '.join(assumed) or 'none'}")
    step("paths chosen")

    used = {d >> 1 for o in out for _, d, *_ in followed(net, o)}
    runs = near(net, used | {d >> 1 for o in out for n in range(len(o["legs"])) for a, _ in passed(o, n) for d in a}, Grid)     # a loop trains go past is built like the rest
    for r in runs:
        r.used = r.k in used
    shape = Shape(net, runs, country.astray)
    samples = [shape.sample(i) for i in range(len(runs))]
    p = np.concatenate([q for _, q in samples])
    step(f"{len(p)} points of track shaped")
    across = np.concatenate([shape.across(i, s) for i, (s, _) in enumerate(samples)])
    seen, zoom = under(country.ground(tiles, country.unproject), p, across, tiles)
    z, masks = level(net, shape, samples, seen, zoom)
    vague = rough(shape, samples, zoom, masks)
    step("heights laid")
    sections = Sections(net, shape, samples, z, out)
    source = {"data": "© OpenStreetMap contributors", "licence": "ODbL 1.0", "url": "https://www.openstreetmap.org/copyright", "asOf": as_of, "tool": country.tool,
              "heights": country.heights, "timetable": country.timetable, **({"limits": country.limits} if country.limits else {})}
    paths = Pack(sections, vague, ids, stops, at, elements, project, corrections, country.epsg, country.gauge, country.above).write(out_to, out, source)
    step(f"written to {out_to}")

    files = Files(out_to)
    where = lambda q: stops[ids[int(np.hypot(*(at - q).T).argmin())]][0]
    faults, tight, steep = {}, collections.defaultdict(list), collections.defaultdict(list)
    for o, q in zip(out, paths):
        got, radius, grade, gauge = ride(files, q)
        faults[q["id"]] = [*flaws(net, o, known), *(f"{what or fault} near {where(spot)}" for fault, (spot, what) in got.items())]
        tight[gauge].append((radius, q["id"])); steep[gauge].append((grade, q["id"]))
    good = sum(not f for f in faults.values())
    said.insert(0, f"{good} of {len(patterns)} stopping patterns pass every check")
    for k, f in faults.items():
        if f:
            said.insert(1, f"  {k}: {'; '.join(f)}")
    for calls, n in failed:
        said.insert(1, f"  no path: {stops[calls[0]][0]} to {stops[calls[-1]][0]}, stuck at {stops[calls[n]][0]} > {stops[calls[n + 1]][0]}")

    far = max(out, key=lambda o: abs(o["m"] / o["cp"] - 1))
    say(f"furthest from {who}'s distance: {name(far)}, {far['m'] / 1000:.1f} km against {far['cp'] / 1000:.1f} ({far['m'] / far['cp'] - 1:+.1%})")
    say("distance between km posts, path against post:")
    for line, d in posts(net, elements, out).items():
        off = [(m - 1000 * abs(k - l), k, l) for k, l, m in d]
        steady = [x for x in off if abs(x[0]) < 200]
        jumps = "; ".join(f"{k:g} > {l:g}" for x, k, l in off if abs(x) >= 200)
        say(f"  {line}: {len(d)} pairs, median {np.median([abs(x[0]) for x in steady] or [0]):.0f} m out, sum {sum(x[0] for x in steady):+.0f} m" + (f"; the numbering jumps at {jumps}" if jumps else ""))
    turned = collections.Counter(f"{name(o)} at {stops[o['calls'][n]][0]}" for o in out for n, l in enumerate(o["legs"]) if l["turned"])
    say(f"change ends on the way: {'; '.join(turned)}")

    line = lambda r: (net.ways[net.of[r.nodes[0], r.nodes[1]][0]]["tags"].get("name") or "unnamed track").split(" - ")[0]
    start = np.concatenate([[0], np.cumsum([len(s) for s, _ in samples])])
    mine = np.repeat([r.used for r in runs], np.diff(start))
    blind = masks["bridge"] | masks["tunnel"]
    off, sure = np.abs(seen + RAIL - z), mine & ~blind & (zoom > COARSE)
    say(f"track: {sum(net.len[k] for k in used) / 1000:.0f} km used by a path, {sum(np.hypot(*np.diff(q, axis=0).T).sum() for r, (_, q) in zip(runs, samples) if not r.used) / 1000:.0f} km beside it, {len(sections.parts)} sections, {len(sections.parts) - sections.first} of them slips")
    bend = np.concatenate(shape.off)
    say(f"  off the mapped line: median {np.median(bend):.2f} m, 95% within {np.percentile(bend, 95):.2f} m, at most {bend.max():.2f} m")
    say(f"  ASSUMED: switches start before the point the map marks, by {np.median([abs(v) for v in shape.shift.values() if v]):.0f} m (median), {max(abs(v) for v in shape.shift.values()):.0f} m at most, as a {TURNOUT:.0f} m curve would")
    for g, what in ((g, what) for g, what in GAUGES.items() if g in tight):
        say(f"  {what}: tightest curve {min(tight[g])[0]:.0f} m (limit {TIGHTEST[g]:.0f}, {min(tight[g])[1]}), steepest 100 m {1000 * max(steep[g])[0]:.0f} per thousand (limit {1000 * RAMP[g]:.0f}, {max(steep[g])[1]})")
    say(f"heights against the laser survey, in the open: median {np.median(off[sure]):.2f} m, 95% within {np.percentile(off[sure], 95):.2f} m, {(off[sure] > 1.5).sum() * STEP / 1000:.1f} km further than 1.5 m off")
    say("  longest of those, where the map has the track beside its bed, or misses a bridge or a tunnel:")
    for l, x, y, km in stretches(shape, samples, sure & (off > 1.5), where, line)[:8]:
        say(f"    {l}: {x} - {y}, {km:.1f} km")
    say(f"  carried across {5 * (mine & masks['bridge']).sum() / 1000:.0f} km of bridges and {5 * (mine & masks['tunnel']).sum() / 1000:.0f} km of tunnels")
    j, _ = beside(p, np.repeat(np.arange(len(runs)), np.diff(start)), 6.0)
    i = np.flatnonzero(j >= 0); gap = np.abs(z[i] - z[j[i]]); level_ = (np.abs(seen[i] - seen[j[i]]) < 0.3) & (blind[i] == blind[j[i]])
    say(f"  tracks within 6 m of each other: 95% within {np.percentile(gap, 95):.2f} m in height; {(level_ & (gap > 0.5)).sum() * STEP:.0f} m more than 0.5 m apart where the survey has them level")
    bare = np.concatenate([shape.unposted(i, s) for i, (s, _) in enumerate(samples)])
    for what, on in (("COARSE heights, from a 30 m radar model", vague & mine), ("NO SPEED LIMIT on the map", bare & mine)):
        say(f"{what}: {on.sum() * STEP / 1000:.0f} km of track, {on.sum() / mine.sum():.1%}")
        for l, x, y, km in stretches(shape, samples, on, where, line):
            say(f"  {l}: {x} - {y}, {km:.1f} km")
    if corrections:
        say("CORRECTED speed limits, from network/limit-corrections.yaml:")
    for c in corrections:
        say(f"  {c['line']}: {c['where']}, {c['lengthM'] / 1000:.1f} km at {c['kmh']} km/h, where the map has {c['mapKmh']}" + (", ASSUMED for one of the two ways" if c.get("assumed") else ""))
    tops = [p.get("heightAssumed", False) for q in files.index["pieces"] for p in files.piece(q["id"]).get("platforms", ())]
    say(f"platforms: {len(tops)}, {sum(tops)} of them at an ASSUMED {country.above:g} m above the rail")
    size = [f for f in out_to.rglob("*.json") if f.name != "signals.json"]       # that one is from tools/signals.py
    say(f"{len(size)} files, {sum(f.stat().st_size for f in size) / 1e6:.1f} MB, {sum(len(gzip.compress(f.read_bytes(), 9, mtime=0)) for f in size) / 1e6:.1f} MB compressed")
    (out_to / "report.txt").write_text("\n".join(said) + "\n")
    print("\n".join(said))
    step("done")


if __name__ == "__main__":
    main()
