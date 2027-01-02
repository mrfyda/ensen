"""What stands on the land beside the national network: chosen, cleared off the track, and measured. Used by scenery.py.

Everything near the track is kept; further off, only what can be seen from a cab over the
land and the houses in between. Nothing is left on a track, in a platform or in the way of
a train. A height the map does not give is GUESSED from mapped buildings, and marked.
"""

import collections, math

import numpy as np
import shapely

from network_pack import CELL
from scenery_sources import COVER, MAPPED, PATHS, ROADS

EYE = 2.7               # m above the rail that a Driver looks from
# Within the first distance everything is kept; up to the second, what a cab can see.
KEEP = {
    "building": (250.0, 1500.0),    # a house of 7 m is 5 lines tall at 1.5 km, on a screen of 1080
    "cover": (400.0, 2000.0),       # woods and fields further off are the colour of a hillside
    "water": (1000.0, MAPPED),      # a river or the sea fills a valley
    "road": (300.0, 1000.0), "bridge": (300.0, 2000.0), "path": (150.0, 150.0), "wall": (100.0, 100.0), "tree": (250.0, 250.0), "row": (400.0, 400.0),
}
MAJOR = {"motorway", "trunk", "primary", "secondary"}   # the only roads that are looked for beyond the first distance
LONG = 60.0             # m: road bridges shorter than this are not looked for further off
GAUGE = 2.2             # m either side of a track's centre that a train and its sway need
ROOM = 2.5              # ... and what is cut to stand clear of it
OVER = 6.8              # m from rail to the underside of what a railway passes beneath, clear of the wires
CANOPY = 4.4            # m from rail to a platform roof. GUESSED
DECK = 7.2              # m from rail to the surface of a road over it
FOOT = 6.4              # ... and of a footbridge
SHARED = 60.0           # m that a bridge can run along a track before it is taken to be the railway's own, with a road on it
RAMP = 0.06             # how steeply a road bridge climbs to that
STOREY, LOFT = 3.1, 1.0         # m for each mapped floor, and the roof above them
HALL = 0.2              # share of a station's outline over tracks and platforms from which it is a hall they run through, not a house beside them
SUPPORTS = {"pillar", "support", "pier", "pylon", "bridge"}     # what the map calls the legs of a bridge; one that stands in water needs no such name
LEGS = 3.5              # m either side of a track that the two legs of a bridge's tower stand clear
UNDER = 2.5             # m from rail to the top of a house beneath a railway bridge: under the deck
THICK = 1.5             # m of what is overhead, from its underside to its top, and ...
SHEET = 0.5             # ... of a roof over a platform. GUESSED
STATION = 250.0         # m from a stop within which a building the map calls a station is that stop's
WALL = {"noise_barrier": 3.5, "retaining_wall": 2.2, "wall": 2.0, "city_wall": 5.0}     # GUESSED heights where the map has none

GROUPS = {"house": "house detached semidetached_house terrace bungalow farm annexe cabin semi-detached terraced", "flats": "apartments dormitory apartment", "residential": "residential", "works": "industrial warehouse factory manufacture hangar",
          "shop": "commercial retail office hotel supermarket", "public": "school university hospital public civic college kindergarten government fire_station train_station transportation sports_hall sports_centre stadium",
          "church": "church chapel cathedral monastery mosque synagogue religious", "shed": "shed garage garages outbuilding farm_auxiliary hut carport service barn stable sty cowshed ruins agricultural",
          "roof": "roof shelter", "greenhouse": "greenhouse", "tower": "transformer_tower tower water_tower silo storage_tank"}
KIND = {w: k for k, v in GROUPS.items() for w in v.split()}
KINDS = [*GROUPS, "other", "station", "canopy"]
MAPPED_HEIGHT, MAPPED_FLOORS, GUESS = 0, 1, 2
LEAF = {"needleleaved": 1, "palm": 2}
GENUS = {"pinus": 1, "cupressus": 1, "cedrus": 1, "picea": 1, "abies": 1, "araucaria": 1, "phoenix": 2, "washingtonia": 2}
TREE = 7.5              # m: a tree without a mapped height. GUESSED
AREAS, CROWDS = (25, 60, 120, 250, 600, 1500), (1000, 3000, 6000, 10000, 14000)     # m2 of a building, and of all buildings within 100 m, that part it from others of its kind


def number(v):
    try:
        x = float(str(v).replace(",", ".").split()[0].rstrip("m"))
        return x if math.isfinite(x) else None
    except (ValueError, IndexError):
        return None


def leaf(t):
    words = " ".join((t.get("genus", ""), t.get("species", ""))).lower().split()
    return LEAF.get(t.get("leaf_type")) or next((GENUS[w] for w in words if w in GENUS), 0)


# ── How high a building is ───────────────────────────────────────────────

class Heights:
    """Guesses for buildings without a mapped height, learned from those that have one."""

    def __init__(self, at, kind, area, crowd, known):
        self.known = np.flatnonzero(np.isfinite(known))
        self.kind, self.h = kind, known
        size, dense = np.digitize(area, AREAS), np.digitize(crowd, CROWDS)
        self.keys = [(kind * 100 + size) * 100 + dense, kind * 100 + size, kind, np.zeros(len(kind), int)]
        self.at, self.typical = at, self.table(self.known)
        self.tree = shapely.STRtree(shapely.points(at[self.known]))

    def table(self, known):
        """The middle height of mapped buildings of the same kind, size and surroundings, as closely as at least 25 of them allow."""
        out = np.full(len(self.kind), np.nan)
        for key in self.keys:
            u, inv, n = np.unique(key[known], return_inverse=True, return_counts=True)
            if not len(u):
                break
            order = np.lexsort((self.h[known], inv)); start = np.cumsum(n) - n
            mid = self.h[known][order][start + n // 2]
            j = np.minimum(np.searchsorted(u, key), len(u) - 1)
            hit = np.isnan(out) & (u[j] == key) & (n[j] >= (25 if key.any() else 1))
            out[hit] = mid[j][hit]
        return np.nan_to_num(out, nan=6.5)

    def guess(self, which, skip=False):
        """Heights for the buildings `which`. With `skip`, no building may look at its own."""
        out = self.typical[which].copy(); left = np.ones(len(which), bool)
        for reach in (60, 150, 500):
            a = np.flatnonzero(left)
            i, j = self.tree.query(shapely.points(self.at[which[a]]), "dwithin", reach)
            j = self.known[j]
            if skip:
                ok = which[a[i]] != j; i, j = i[ok], j[ok]
            alike = self.kind[j] == self.kind[which[a[i]]]
            for pick, value in ((alike, self.h[j]), (np.ones(len(i), bool), self.typical[which[a[i]]] * self.h[j] / self.typical[j])):
                k, v = i[pick], value[pick]
                order = np.lexsort((v, k)); k, v = k[order], v[order]
                u, first, n = np.unique(k, return_index=True, return_counts=True)
                good = (n >= 3) & left[a[u]]
                out[a[u[good]]] = v[first[good] + n[good] // 2]; left[a[u[good]]] = False
        return out


def crowding(at, area):
    """m2 of buildings within 100 m of each building."""
    cell = np.floor(at / 50).astype(np.int64)
    code = cell[:, 0] * (1 << 32) + cell[:, 1]
    u, inv = np.unique(code, return_inverse=True)
    total, out = np.bincount(inv, weights=area), np.zeros(len(at))
    for dx in (-2, -1, 0, 1, 2):
        for dy in (-2, -1, 0, 1, 2):
            if abs(dx) + abs(dy) < 4:
                want = (cell[:, 0] + dx) * (1 << 32) + cell[:, 1] + dy
                j = np.minimum(np.searchsorted(u, want), len(u) - 1)
                out += np.where(u[j] == want, total[j], 0)
    return out


def buildings(found, more, water, said):
    """The map's buildings, and those only the pictures have: {shape, kind, h, from, name, tags}."""
    shapes, tags, ids = found["building"]
    shapes = np.array([max(shapely.get_parts(g), key=lambda p: p.area) if shapely.get_num_geometries(g) > 1 else shapely.get_geometry(g, 0) for g in shapes], object)
    up = np.array([(number(t.get("layer")) or 0) >= 0 and t.get("location") != "underground" for t in tags], bool)
    said["buildings under the ground"] += int((~up).sum())
    shapes, tags = shapes[up], [t for t, b in zip(tags, up) if b]
    shapes = shapely.polygons(shapely.get_exterior_ring(shapes))                # courtyards cannot be seen from a train
    big = shapely.area(shapes) >= 12
    said["buildings under 12 m2"] += int((~big).sum())
    shapes, tags = shapes[big], [t for t, b in zip(tags, big) if b]
    seen = np.flatnonzero(more["from"] == "msft")
    extra = shapely.polygons(shapely.get_exterior_ring(shapely.get_geometry(more["shape"][seen], 0)))
    fit = shapely.area(extra) >= 20
    said["buildings under 20 m2 seen only in pictures"] += int((~fit).sum())
    extra, seen = extra[fit], seen[fit]
    tree = shapely.STRtree(shapes)
    twice = np.zeros(len(extra), bool); twice[np.unique(tree.query(extra, "intersects")[0])] = True
    said["buildings seen in pictures that the map has too"] += int(twice.sum())
    wet = np.zeros(len(extra), bool); wet[np.unique(shapely.STRtree(water).query(shapely.centroid(extra), "within")[0])] = True
    said["buildings seen in pictures that stand in water"] += int((wet & ~twice).sum())
    extra, seen = extra[~twice & ~wet], seen[~twice & ~wet]
    what = [t.get("building") if t.get("building") not in (None, "yes") else "roof" if t.get("amenity") == "shelter" else t.get("man_made", "other") for t in tags]
    kind = [KIND.get(w, "other") for w in what] + [KIND.get(k, "other") if k in ("agricultural", "industrial") else "other" for k in more["kind"][seen]]
    kind = np.array([KINDS.index(k) for k in kind])
    g = np.concatenate([shapes, extra]); at, area = shapely.get_coordinates(shapely.centroid(g)), shapely.area(g)
    h, by = np.full(len(g), np.nan), np.full(len(g), GUESS)
    for i, t in enumerate(tags):
        v, n = number(t.get("height")), number(t.get("building:levels"))
        if v and 2 <= v <= 200:
            h[i], by[i] = v, MAPPED_HEIGHT
        elif n and 0 < n <= 50:
            h[i], by[i] = n * STOREY + LOFT, MAPPED_FLOORS
    model = Heights(at, kind, area, crowding(at, area), h)
    todo = np.flatnonzero(by == GUESS)
    low = np.where(area[todo] < 25, 4.0, 99.0)
    known, test = model.known, None
    if len(known) > 100:                            # how far off such guesses are, on buildings whose height is known
        own = model.guess(known, skip=True) - h[known]
        square = np.unique(np.floor(at[known] / 2000).astype(int), axis=0, return_inverse=True)[1].ravel()
        blind = np.empty(len(known))
        for k in range(5):
            out = square % 5 == k
            blind[out] = model.table(known[~out])[known[out]] - h[known[out]]
        test = {"with neighbours": own, "with none mapped within 2 km": blind, "all as one height": 6.5 - h[known]}
    h[todo] = np.minimum(model.guess(todo), low)
    return {"shape": g, "kind": kind, "h": h, "from": by, "tags": tags + [{}] * len(extra), "mapped": np.arange(len(g)) < len(shapes)}, test


# ── Keeping the railway clear ────────────────────────────────────────────

def let_under(water, rail, said):
    """Water that would flow over the rails is a canal in a pipe there, or a stream whose banks hide it: it stops short of the track."""
    out = []
    for w in water:
        k = rail.tree.query(w["shape"], "dwithin", 2.0)
        k = k[rail.z[k] - 1.0 < w["level"]]
        if len(k):
            said["water cut where it would flow over the rails"] += 1
            w = {**w, "shape": shapely.difference(w["shape"], shapely.buffer(shapely.union_all(rail.lines[k]), 15.0))}
        out.append(w)
    return out


class Railway:
    """The tracks as short lines to measure from: `open` ones and those on bridges, and those in tunnels; and the platforms."""

    def __init__(self, track, platforms):
        cut = np.flatnonzero((np.hypot(*np.diff(track.p, axis=0).T) > 3) | (np.diff(track.kind) != 0) | (np.arange(1, len(track.p)) % 10 == 0)) + 1
        a, b = np.concatenate([[0], cut]), np.concatenate([cut, [len(track.p)]])
        joined = np.concatenate([np.hypot(*(track.p[cut] - track.p[cut - 1]).T) < 3, [False]])
        lines, kind, z = [], [], []
        for i, j, on in zip(a.tolist(), b.tolist(), joined.tolist()):
            q = track.p[i:j + on]
            if len(q) > 1:
                lines.append(shapely.linestrings(q)); kind.append(track.kind[i]); z.append(track.z[i:j].mean())
        kind = np.array(kind); lines = np.array(lines, object)
        self.lines, self.z, self.on_bridge = lines[kind < 2], np.array(z)[kind < 2], (kind == 1)[kind < 2]
        self.tree = shapely.STRtree(self.lines)
        self.platforms = platforms
        self.slabs = shapely.STRtree([shapely.make_valid(shapely.polygons(o)) if len(o) > 3 else shapely.buffer(shapely.linestrings(o), 1.5) for o, _ in platforms])

    def near(self, g, reach):
        """Which of the shapes come within `reach` of track in the open, and the lines each meets: {index: [line]}."""
        i, j = self.tree.query(g, "dwithin", reach)
        out = collections.defaultdict(list)
        for a, b in zip(i.tolist(), j.tolist()):
            out[a].append(b)
        return out

    def clear(self, g, reach, room):
        """Shapes with the way of a train cut out of them."""
        g = np.array(g, object)
        for i, j in self.near(g, reach).items():
            g[i] = shapely.difference(shapely.make_valid(g[i]), shapely.buffer(shapely.union_all(self.lines[j]), room, quad_segs=2))
        return g


def highest(shapes, land):
    """The highest ground at any corner of each shape: what a house on a slope is built up from."""
    p, of = shapely.get_coordinates(shapes, return_index=True)
    out = np.full(len(shapes), -np.inf)
    np.maximum.at(out, of, np.nan_to_num(land.at(p), nan=-np.inf))
    return out


def supports(b, rail, ground, wet, said):
    """The legs of the railway's own bridges, which the map has as buildings: a tower becomes its two legs beside the track, and a pier that ends under the deck is left to whoever draws the deck.
    Adds the legs to `b`, and returns which buildings they replace."""
    gone, legs = np.zeros(len(b["shape"]), bool), []
    for i, lines in rail.near(np.where(b["mapped"], b["shape"], None), GAUGE).items():
        t = b["tags"][i]
        if not rail.on_bridge[lines].any() or not (wet[i] or SUPPORTS & {t.get("building"), t.get("man_made")}):
            continue
        gone[i] = True
        if b["from"][i] != GUESS and ground[i] + b["h"][i] > rail.z[lines].max() + OVER:
            parts = shapely.get_parts(shapely.difference(shapely.make_valid(b["shape"][i]), shapely.buffer(shapely.union_all(rail.lines[lines]), LEGS, quad_segs=2)))
            legs += [(p, i) for p in parts if shapely.get_type_id(p) == 3 and p.area > 6]
            said["towers of railway bridges, drawn as their two legs"] += 1
        else:
            said["piers under railway bridges, left to the bridge itself"] += 1
    if legs:
        of = np.array([i for _, i in legs])
        for k in ("h", "from", "mapped"):
            b[k] = np.append(b[k], b[k][of])
        b["shape"] = np.append(b["shape"], np.array([p for p, _ in legs], object)); b["kind"] = np.append(b["kind"], np.full(len(of), KINDS.index("tower"))); b["tags"] = b["tags"] + [{}] * len(of)
    return np.append(gone, np.zeros(len(legs), bool))


def clear_buildings(b, rail, stops, said, ground=None, wet=None):
    """Cut or lift every building that stands in the way, and name the stations. `ground` is the highest under each, m above the sea, and `wet` whether it stands in water.
    Returns the underside of what does not stand on the ground, m above the sea; which to keep; and the names. The height of what is lifted becomes its thickness."""
    ground = np.full(len(b["shape"]), np.nan) if ground is None else ground
    gone = supports(b, rail, ground, np.zeros(len(b["shape"]), bool) if wet is None else wet, said)
    ground = np.append(ground, np.full(len(gone) - len(ground), np.nan))
    g, n = b["shape"], len(b["shape"])
    base, keep, name = np.full(n, np.nan), ~gone, [None] * n
    tags = b["tags"]
    where, names = np.array([p for p, _ in stops]).reshape(-1, 2), [k for _, k in stops]
    near = shapely.STRtree(shapely.points(where))
    for i in np.flatnonzero(b["mapped"]):
        t = tags[i]
        if t.get("building") in ("train_station", "station") or t.get("railway") in ("station", "halt") or t.get("public_transport") == "station":
            k = near.query_nearest(g[i], max_distance=STATION, all_matches=False)
            if k.size:
                b["kind"][i] = KINDS.index("station"); name[i] = names[int(k.ravel()[-1])]
    roof = lambda i: b["kind"][i] in (KINDS.index("roof"), KINDS.index("station"), KINDS.index("canopy"))
    met = rail.near(g, GAUGE)
    for i in np.flatnonzero(b["kind"] == KINDS.index("station")).tolist():
        on = [*rail.slabs.geometries[rail.slabs.query(g[i], "intersects")], *(shapely.buffer(rail.lines[met[i]], ROOM, quad_segs=2) if i in met else ())]
        if i in met and shapely.area(shapely.intersection(shapely.make_valid(g[i]), shapely.union_all(on))) > HALL * g[i].area:
            base[i] = float(rail.z[met[i]].max()) + OVER; said["station halls over their tracks"] += 1
    hall = np.isfinite(base)
    a, s = rail.slabs.query(np.where(hall, None, g), "intersects")
    slabs = np.array([rail.slabs.geometries[k] for k in range(len(rail.platforms))], object)
    share = shapely.area(shapely.intersection(shapely.make_valid(g[a]), slabs[s])) / shapely.area(g[a])
    for i, k, part in zip(a.tolist(), s.tolist(), share.tolist()):
        if roof(i) and b["kind"][i] != KINDS.index("station"):
            b["kind"][i], base[i] = KINDS.index("canopy"), max(np.nan_to_num(base[i], nan=-99), rail.platforms[k][1] - 0.9 + CANOPY)
        elif part > 0.5:
            if keep[i]:
                said["buildings standing in a platform"] += 1
            keep[i] = False
        else:
            cut = shapely.get_parts(shapely.difference(shapely.make_valid(g[i]), slabs[k])); cut = cut[shapely.get_type_id(cut) == 3]
            if len(cut):
                g[i] = max(cut, key=lambda p: p.area); said["buildings trimmed at a platform"] += 1
    for i, lines in rail.near(np.where(hall, None, g), GAUGE).items():
        if not keep[i]:
            continue
        high, low = float(rail.z[lines].max()), float(rail.z[lines].min())
        if rail.on_bridge[lines].all() and ground[i] + 3 < low - UNDER:       # a house under a viaduct
            b["h"][i] = min(b["h"][i], low - UNDER - ground[i])
            continue
        way = shapely.buffer(shapely.union_all(rail.lines[lines]), ROOM, quad_segs=2)
        left = shapely.get_parts(shapely.difference(shapely.make_valid(g[i]), way)); left = left[shapely.get_type_id(left) == 3]
        most = max(left, key=lambda p: p.area) if len(left) else None
        under = most is not None and shapely.get_num_interior_rings(most) > 0        # the track comes out inside it, as at a tunnel's mouth
        if most is not None and not under and most.area > 0.7 * g[i].area and not (roof(i) and b["kind"][i] != KINDS.index("station")):
            g[i] = most; said["buildings trimmed at a track"] += 1
        elif b["mapped"][i] and (under or roof(i) or (number(tags[i].get("layer")) or 0) > 0 or tags[i].get("building") == "bridge"):
            canopy = b["kind"][i] == KINDS.index("canopy")
            base[i] = high + (max(CANOPY + 0.6, 5.0) if canopy else OVER)
            said["roofs and buildings the railway runs under"] += 1
        else:
            keep[i] = False; said["buildings standing on a track" if b["mapped"][i] else "buildings seen in pictures standing on a track"] += 1
    up = np.isfinite(base); sheet = up & (b["kind"] == KINDS.index("canopy"))
    b["h"] = np.where(sheet, SHEET, np.where(up, np.where(b["from"] == GUESS, THICK, np.maximum(b["h"] - OVER, THICK)), b["h"]))
    return base, keep, np.array(name, object)


# ── What can be seen ─────────────────────────────────────────────────────

class Sight:
    """What a Driver could see from the track in and near one square: the land, with the houses on it."""

    GRID = 20.0

    def __init__(self, cell, track, land, shapes, tall, reach):
        self.lo = np.array(cell) * float(CELL) - reach
        n = int((CELL + 2 * reach) / self.GRID) + 1
        x = self.lo[0] + np.arange(n) * self.GRID; y = self.lo[1] + np.arange(n) * self.GRID
        z = land.at(np.stack(np.meshgrid(x, y), -1).reshape(-1, 2)).reshape(n, n)
        self.z = np.nan_to_num(z, nan=-50.0).astype(np.float32)
        if len(shapes):
            c = np.floor((shapely.get_coordinates(shapely.centroid(shapes)) - self.lo) / self.GRID + 0.5).astype(int)
            ok = ((c >= 0) & (c < n)).all(1) & (shapely.area(shapes) > 60)
            top = self.z.copy(); np.maximum.at(top, (c[ok, 1], c[ok, 0]), self.z[c[ok, 1], c[ok, 0]] + tall[ok].astype(np.float32))
            self.z = top
        eye = track.used & (track.kind < 2)
        i = np.flatnonzero(eye)[::40]                                       # every 100 m
        i = i[((track.p[i] > self.lo - 100) & (track.p[i] < self.lo + n * self.GRID + 100)).all(1)]
        self.eyes, self.high = track.p[i], track.z[i] + EYE

    def seen(self, p, top, reach, most=16):
        """Whether each point, `top` m above sea, is in sight of any of the places on the track within `reach`."""
        out = np.zeros(len(p), bool)
        if not len(p) or not len(self.eyes):
            return out
        tree = shapely.STRtree(shapely.points(self.eyes))
        steps = np.linspace(0.02, 0.98, 32)
        for part in np.array_split(np.arange(len(p)), len(p) // 20000 + 1):
            i, j = tree.query(shapely.points(p[part]), "dwithin", reach)
            order = np.lexsort((j, i)); i, j = i[order], j[order]
            _, first, n = np.unique(i, return_index=True, return_counts=True)
            rank, count = np.arange(len(i)) - np.repeat(first, n), np.repeat(n, n)
            some = np.floor(rank * most / count) != np.floor((rank - 1) * most / count)     # evenly along the track
            i, j = i[some], j[some]
            a, b = self.eyes[j], p[part][i]
            far = np.hypot(*(b - a).T)
            hid = np.zeros(len(i), bool)
            for t in steps:
                live = np.flatnonzero(~hid & (far * t > 12) & (far * (1 - t) > 30))
                q = np.floor((a[live] + (b[live] - a[live]) * t - self.lo) / self.GRID + 0.5).astype(int)
                ok = ((q >= 0) & (q < self.z.shape[0])).all(1); live, q = live[ok], q[ok]
                hid[live] = self.z[q[:, 1], q[:, 0]] > self.high[j[live]] + (top[part][i[live]] - self.high[j[live]]) * t
            out[part[np.unique(i[~hid])]] = True
        return out


# ── Bridges ──────────────────────────────────────────────────────────────

def chain(ways):
    """Bridges are mapped in pieces: those of one kind that meet end to end, and only they, as one line. [(points, tags)]"""
    ways = [(np.asarray(p), t, t.get("ends", (None, None))) for p, t in ways]
    kind = lambda t: t["highway"].removesuffix("_link")
    at = collections.defaultdict(list)
    for i, (_, t, ends) in enumerate(ways):
        for n in ends:
            at[n, kind(t)].append(i)
    done, out = set(), []
    for i, (p, t, ends) in enumerate(ways):
        if i in done:
            continue
        done.add(i); line, tag, (a, b) = p, dict(t), ends
        for turn in (0, 1):
            while b is not None:
                on = [k for k in at[b, kind(t)] if k not in done]
                if len(on) != 1 or len(at[b, kind(t)]) != 2:
                    break
                q, u, (c, d) = ways[on[0]]; done.add(on[0])
                q, b = (q, d) if c == b else (q[::-1], c)
                line = np.concatenate([line, q[1:]])
                tag["wide"] = max(width(tag)[0], width(u)[0])
            line, a, b = line[::-1], b, a
        out.append((line, tag))
    return out


def width(t):
    """Metres across a road, and whether the map says so."""
    if "wide" in t:
        return t["wide"], number(t.get("width")) is not None
    if (w := number(t.get("width"))) and 0.5 < w < 60:
        return w, True
    if t["highway"] in PATHS:
        return 3.0, False
    lanes = number(t.get("lanes"))
    return (lanes if lanes and 0 < lanes < 12 else 1 if t.get("oneway") == "yes" and "link" in t["highway"] else 2) * 3.2 + 1, False


def met(line, track):
    """How far along a line a track crosses it: more than once where the two roads of a motorway are one line there and back."""
    return [float(shapely.line_locate_point(line, shapely.point_on_surface(g))) for g in shapely.get_parts(shapely.intersection(line, track))]


def deck(p, foot, rail, land):
    """The height of a bridge along its line: straight from bank to bank, and high enough over any track it crosses. None if it is the railway's own bridge."""
    line = shapely.linestrings(p)
    on = rail.tree.query(line, "dwithin", 1.5)
    if len(on) and shapely.length(shapely.intersection(line, shapely.buffer(shapely.union_all(rail.lines[on]), 1.5))) > SHARED:
        return None
    p = shapely.get_coordinates(shapely.segmentize(line, 12.0))
    s = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(p, axis=0).T))])
    ends = land.at(p[[0, -1]])
    if np.isnan(ends).any() or s[-1] < 1:
        return None
    z = ends[0] + (ends[1] - ends[0]) * s / s[-1]
    line, over = shapely.linestrings(p), False
    for k, m in ((k, m) for k in np.unique(rail.tree.query(line, "intersects")) for m in met(line, rail.lines[k])):
        here = float(np.interp(m, s, z))
        if rail.on_bridge[k] and here < rail.z[k] - 1.5:
            continue                                            # the railway is the one on top
        over = True
        need = rail.z[k] + (FOOT if foot else DECK)
        z = np.maximum(z, need) if foot else np.maximum(z, need - RAMP * np.maximum(np.abs(s - m) - 8, 0))
    return p, z, over
