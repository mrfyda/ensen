#!/usr/bin/env python3
"""The land and everything on it along the whole national network, from one build.

  python scenery.py --map /tmp/corridor.osm.pbf --buildings /tmp/eubucco --cover /tmp/worldcover --tiles /tmp/tiles --keep /tmp/keep [--out scenery]

Follows tools/network.py, whose tracks it reads from network/. --map is an extract of
OpenStreetMap, --buildings a folder for EUBUCCO's files, --cover one for ESA's WorldCover and
--tiles one of terrain tiles; what is missing is downloaded there. --keep holds what need not
be worked out twice. The same input gives the same files. Needs numpy, pillow, shapely, osmium and pyarrow.

  1. reads what the map has near the track (scenery_sources.py);
  2. gives every river, reservoir and sea its height (scenery_water.py);
  3. lays the ground, fine at the track and coarser with distance (scenery_ground.py);
  4. chooses what stands on it, clears the railway, and measures it (scenery_things.py);
  5. writes it square by square (scenery_pack.py), and reports: totals, sizes, what is
     guessed or coarse, and what was dropped and why.

Map data (c) OpenStreetMap contributors, ODbL 1.0; the other sources are in the index.
"""

import argparse, collections, gzip, json, multiprocessing, pickle, sys, time
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
import shapely

import scenery_ground as G
import scenery_sources as Q
import scenery_things as T
import scenery_water as A
from network import unproject
from network_heights import CREDITS, Ground
from network_pack import CELL, Network, unpack
from scenery_pack import Scenery, areas, back, corners, dump, outlines, rings, steps, tenths

ROOT = Path(__file__).resolve().parent.parent
COVERS = ["farmland", "grass", "vineyard", "orchard", "scrub", "wood", "sand", "rock"]     # drawn in this order, each over the last
ROADS = ["motorway", "trunk", "primary", "secondary", "tertiary", "unclassified", "residential", "living_street", "footway", "steps", "path", "pedestrian", "cycleway"]
WALLS = ["wall", "retaining_wall", "noise_barrier", "city_wall"]
LEAVES = ["any", "needles", "palm"]
PROCESSES = 5
W = {}                  # what the processes share


def box(cell, more=0.0):
    x, y = (v * float(CELL) for v in cell)
    return shapely.box(x - more, y - more, x + CELL + more, y + CELL + more)


def pool(work, cells):
    """The work done for every square, by processes that share what is in W."""
    with ProcessPoolExecutor(PROCESSES, multiprocessing.get_context("fork")) as p:
        return list(p.map(work, cells))


def lay(cell):
    """Step 3 for one square: its heights and splits, kept until its neighbours are known."""
    near = W["wet"].query(box(cell, 60.0))
    water = sorted(((g, W["water"][k]["level"]) for k in near.tolist() for g in A.parts(shapely.intersection(W["water"][k]["shape"], box(cell, 50.0)))), key=lambda v: (-v[1], v[0].bounds))
    z, close, vague = G.read(W["survey"], W["track"], cell, water, W["region"], W.get("zooms", (G.LAND, G.CLOSE)))
    lo = np.array(cell) * float(CELL)
    slabs = [(o, h) for o, h in W["platforms"] if len(o) > 3 and (o.max(0) > lo - 5).all() and (o.min(0) < lo + CELL + 5).all()]
    z, keep = G.bed(z, cell, W["track"], slabs)
    _, level = G.split(z, W["track"], cell, close, keep)
    at = np.zeros((G.N + 1, G.N + 1), bool)
    for depth in range(G.DEPTH + 1):
        size, step = G.UNITS >> depth, 1 << (G.DEPTH - depth)
        for r, c in np.argwhere(level[::size, ::size] == depth):
            at[r * size * G.SIDE:(r + 1) * size * G.SIDE + 1:step, c * size * G.SIDE:(c + 1) * size * G.SIDE + 1:step] = True
    np.savez(W["laid"] / ("%d_%d.npz" % cell), level=level, at=np.packbits(at), z=z[at], vague=vague)
    return level[0], level[-1], level[:, 0], level[:, -1]


def write_ground(cell):
    """The square with its edges laid along its neighbours', and the water in it."""
    f = W["laid"] / ("%d_%d.npz" % cell)
    d = np.load(f)
    at = np.unpackbits(d["at"], count=(G.N + 1) ** 2).astype(bool).reshape(G.N + 1, -1)
    z = np.zeros(at.shape, np.float32); z[at] = d["z"]
    plain = np.full(G.UNITS, G.DEPTH, np.int8)
    side = lambda dx, dy, k: W["edges"].get((cell[0] + dx, cell[1] + dy), (plain,) * 4)[k]
    z = G.join(z, d["level"], (side(0, -1, 1), side(0, 1, 0), side(-1, 0, 3), side(1, 0, 2)))
    tree, heights, coarse = G.store(z, d["level"], d["vague"])
    out = {"id": "%d_%d" % cell, "tree": tree, "z": heights, **({"coarse": coarse} if coarse else {})}
    dump(f.with_suffix(".json"), out)
    f.unlink()
    return len(heights) // (G.SIDE + 1) ** 2, int(d["vague"].sum())


def order(p):
    """Things near each other one after the other: by strips of 500 m."""
    p = np.asarray(p, float).reshape(-1, 2)
    return np.lexsort((p[:, 0], p[:, 1], np.floor(p[:, 0] / 500), np.floor(p[:, 1] / 500)))


def some(name, which):
    """A list that a piece only has if there is anything in it."""
    return {name: which} if len(which) else {}


def high(tags, usual):
    """Heights in decimetres, `usual` metres where the map has none, and which of them are mapped."""
    h = [T.number(t.get("height")) for t in tags]
    return [int(round((v or u) * 10)) for v, u in zip(h, usual)], [k for k, v in enumerate(h) if v]


class Square:
    """One square of the grid being furnished: what is near it, what a cab can see of it, and the counts for the report."""

    def __init__(self, cell):
        self.cell, self.lo, self.here = cell, np.array(cell) * float(CELL), box(cell)
        self.said, self.count, self.names = collections.Counter(), collections.Counter(), []
        b, track, land = W["buildings"], W["track"], W["land"]
        near = W["town"].query(shapely.points(self.lo + CELL / 2), "dwithin", CELL * 0.71 + 6000)
        self.near = near[((W["at"][near] > self.lo - 5000) & (W["at"][near] < self.lo + CELL + 5000)).all(1)]
        self.sight = T.Sight(cell, track, land, b["shape"][self.near], b["h"][self.near], Q.MAPPED)
        self.grid = G.lattice(self.lo + 50, self.lo + CELL - 50, 100.0).reshape(-1, 2)
        self.far = track.distance(self.grid)
        self.seen, look = np.zeros(len(self.grid), bool), self.far < Q.MAPPED
        self.seen[look] = self.sight.seen(self.grid[look], np.nan_to_num(land.at(self.grid[look]), nan=0) + 1.5, Q.MAPPED)
        self.patch = shapely.box(self.grid[:, 0] - 75, self.grid[:, 1] - 75, self.grid[:, 0] + 75, self.grid[:, 1] + 75)
        rails = track.line.geometries[track.line.query(self.here, "dwithin", T.KEEP["cover"][0])]
        self.rails = shapely.union_all(shapely.simplify(rails, 5.0)) if len(rails) else None

    def beside(self, reach):
        """The part of the square within `reach` of track in use."""
        return shapely.intersection(shapely.buffer(self.rails, reach, quad_segs=4), self.here) if self.rails else shapely.Polygon()

    def view(self, kind):
        """Where things of a kind are kept: near the track, and further off what is seen."""
        sure, most = T.KEEP[kind]
        return shapely.intersection(shapely.union_all([*self.patch[self.seen & (self.far < most)], self.beside(sure)]), self.here)

    def lines(self, tree, shapes, region, least=5.0):
        """Lines cut to a region, in order: (shapes, which each came from)."""
        k = np.sort(tree.query(region, "intersects")) if not region.is_empty else np.empty(0, int)
        cut = [(g, n) for whole, n in zip(shapely.intersection(shapes[k], region), k.tolist()) for g in shapely.get_parts(shapely.line_merge(whole)) if shapely.get_type_id(g) == 1 and shapely.length(g) >= least]
        if not cut:
            return np.empty(0, object), np.empty(0, int)
        g, n = np.array([v[0] for v in cut], object), np.array([v[1] for v in cut])
        o = order(shapely.get_coordinates(shapely.point_on_surface(g)))
        return g[o], n[o]

    def name(self, text):
        if text not in self.names:
            self.names.append(text)
        return self.names.index(text)

    def buildings(self):
        """In the square their middle is in."""
        b, at = W["buildings"], W["at"]
        i = self.near[(np.floor(at[self.near] / CELL).astype(int) == np.array(self.cell)).all(1)]
        d = W["track"].distance(at[i]); sure, most = T.KEEP["building"]
        ok, look = d < sure, (d >= sure) & (d < most)
        ok[look] = self.sight.seen(at[i][look], np.nan_to_num(W["land"].at(at[i][look]), nan=0) + b["h"][i][look] * 0.8, most)
        self.said[f"buildings more than {sure:g} m away that no cab can see"] += int((look & ~ok).sum())
        i = i[ok]; i = i[order(at[i])]
        lists, kept = outlines(b["shape"][i], self.cell); i = i[kept]
        for k, v in (("building", b["from"][i]), ("kind", b["kind"][i])):
            for u, n in zip(*np.unique(v, return_counts=True)):
                self.count[k, int(u)] += int(n)
        self.count["from pictures"] += int((~b["mapped"][i]).sum())
        return len(i) and {**lists, "h": np.round(b["h"][i] * 10).astype(int).tolist(), "kind": b["kind"][i].tolist(), "from": b["from"][i].tolist(),
                           **some("base", [[n, int(round(b["base"][k] * 10))] for n, k in enumerate(i.tolist()) if np.isfinite(b["base"][k])]),
                           **some("name", [[n, self.name(b["name"][k])] for n, k in enumerate(i.tolist()) if b["name"][k] is not None])}

    def trees(self):
        p, tags = W["trees"]
        i = np.flatnonzero((np.floor(p / CELL).astype(int) == np.array(self.cell)).all(1)); i = i[order(p[i])]
        q, (h, mapped) = tenths(p[i], self.cell), high([tags[k] for k in i], [T.TREE] * len(i))
        self.count["trees"] += len(i); self.count["trees guessed"] += len(i) - len(mapped)
        return len(i) and {"x": steps(q[:, 0]), "y": steps(q[:, 1]), "h": h, "leaf": [T.leaf(tags[k]) for k in i], **some("mapped", mapped)}

    def rows(self):
        shapes, tags = W["rows"]
        g, n = self.lines(W["rowtree"], shapes, self.view("row"))
        lists, kept = outlines(shapely.simplify(g, 1.0), self.cell); tags = [tags[k] for k in n[kept]]
        h, mapped = high(tags, [T.TREE] * len(tags))
        self.count["rows"] += len(tags); self.count["rows km"] += shapely.length(g).sum() / 1000
        return len(tags) and {**lists, "h": h, "leaf": [T.leaf(t) for t in tags], **some("mapped", mapped)}

    def cover(self):
        keep, got = self.view("cover"), []
        if keep.is_empty:
            return None
        for k in np.sort(W["covertree"].query(keep, "intersects")).tolist():
            whole, kind, leaf = W["cover"][k]
            got += [(COVERS.index(kind), leaf, g, False) for g in A.parts(shapely.intersection(whole, keep)) if g.area > 60]
        wet = [g for k in W["wet"].query(keep, "intersects").tolist() for g in A.parts(shapely.intersection(W["water"][k]["shape"], keep))]
        got += [(COVERS.index(kind), 0, g, True) for kind, g in self.blank(keep, [v[2] for v in got] + wet)]
        got.sort(key=lambda v: (v[0], v[2].bounds))
        lists, kept = outlines([v[2] for v in got], self.cell); got = [got[k] for k in kept]
        for kind, _, g, seen in got:
            self.count["cover", COVERS[kind]] += 1; self.count["km2", COVERS[kind]] += g.area / 1e6; self.count["satellite km2", COVERS[kind]] += seen * g.area / 1e6
        leaves = [v[1] for v in got]
        return len(got) and {**lists, "kind": [v[0] for v in got], **({"leaf": leaves} if any(leaves) else {}), **some("satellite", [k for k, v in enumerate(got) if v[3]])}

    def blank(self, keep, mapped):
        """What the satellite saw where the map has nothing: [(kind, shape)]."""
        n = int(CELL / Q.PATCH)
        x, y = (v.ravel() for v in np.meshgrid(*(self.lo[k] + (np.arange(n) + 0.5) * Q.PATCH for k in (0, 1))))
        free = W["satellite"][self.cell].ravel() > 0
        free[free] = shapely.contains_xy(keep, x[free], y[free])
        for g in mapped:
            x0, y0, x1, y1 = g.bounds
            i = np.flatnonzero(free & (x >= x0) & (x <= x1) & (y >= y0) & (y <= y1))
            if len(i):
                shapely.prepare(g)
                free[i] = ~shapely.contains_xy(g, x[i], y[i])
        kind = np.where(free.reshape(n, n), W["satellite"][self.cell], 0)
        out = []
        for k, name in enumerate(Q.PLAIN.values(), 1):
            edge = np.diff(np.pad((kind == k).astype(np.int8), ((0, 0), (1, 1))), axis=1)
            (r, a), (_, b) = np.nonzero(edge == 1), np.nonzero(edge == -1)     # each row's runs, as strips
            if len(r):
                whole = shapely.union_all(shapely.box(self.lo[0] + a * Q.PATCH, self.lo[1] + r * Q.PATCH, self.lo[0] + b * Q.PATCH, self.lo[1] + (r + 1) * Q.PATCH))
                shapes = shapely.make_valid(shapely.simplify(shapely.get_parts(whole), Q.PATCH * 0.75))
                shapes = W["rail"].clear(shapes[shapely.area(shapes) > 4 * Q.PATCH ** 2], 6.0, 6.0)
                out += [(name, g) for g in A.parts(shapely.intersection(shapes, self.here)) if g.area > 400]
        return out

    def roads(self):
        shapes, tags = W["roads"]
        g, n = self.lines(W["roadtree"], shapes, self.view("road"))
        close = self.beside(T.KEEP["road"][0])
        ok = np.array([ROADS[W["roadkind"][k]] in T.MAJOR or shapely.intersects(close, v) for v, k in zip(g, n)], bool)
        g, n = g[ok], n[ok]
        lists, kept = outlines(shapely.simplify(g, 0.5), self.cell); n = n[kept]
        wide = [T.width(tags[k]) for k in n]; mapped = [k for k, (_, known) in enumerate(wide) if known]
        self.count["roads"] += len(n); self.count["roads km"] += shapely.length(g).sum() / 1000; self.count["roads guessed"] += len(n) - len(mapped)
        return len(n) and {**lists, "w": [int(round(v * 10)) for v, _ in wide], "kind": [W["roadkind"][k] for k in n], **some("mapped", mapped)}

    def bridges(self):
        """Whole, in the square of their middle."""
        mine, (sure, most) = [], T.KEEP["bridge"]
        for v in (v for v in W["bridges"] if v["cell"] == self.cell):
            spots = np.arange(0, len(v["p"]), max(1, len(v["p"]) // 8))
            if v["far"] < sure or self.sight.seen(v["p"][spots], v["z"][spots] + 1.0, most).any():
                mine.append(v)
            else:
                self.said[f"road bridges more than {sure:g} m away that no cab can see"] += 1
        if not mine:
            return None
        lists, _ = outlines([shapely.linestrings(v["p"]) for v in mine], self.cell)
        for v in mine:
            self.count["foot" if v["foot"] else "bridges"] += 1; self.count["over"] += v["over"]
        return {**lists, "z": steps(np.concatenate([tidy_with(v["p"], v["z"], self.cell) for v in mine])), "w": [int(round(v["w"] * 10)) for v in mine],
                "kind": [ROADS.index(v["kind"]) for v in mine], **some("over", [k for k, v in enumerate(mine) if v["over"]])}

    def walls(self):
        shapes, tags = W["walls"]
        g, n = self.lines(W["walltree"], shapes, self.view("wall"), 2.0)
        lists, kept = outlines(shapely.simplify(g, 0.3), self.cell); tags = [tags[k] for k in n[kept]]
        kind = ["noise_barrier" if t.get("wall") == "noise_barrier" else t["barrier"] for t in tags]
        h, mapped = high(tags, [T.WALL[k] for k in kind])
        self.count["walls"] += len(tags); self.count["walls km"] += shapely.length(g).sum() / 1000; self.count["walls guessed"] += len(tags) - len(mapped)
        return len(tags) and {**lists, "h": h, "kind": [WALLS.index(k) for k in kind], **some("mapped", mapped)}

    def water(self):
        spots, got = shapely.STRtree(shapely.points(self.grid)), []
        for k in np.sort(W["wet"].query(self.here, "intersects")).tolist():
            w = W["water"][k]
            for g in A.parts(shapely.intersection(w["shape"], self.here)):
                if g.area < 20:
                    continue
                on = spots.query(g, "intersects")
                if (w["sort"] == "sea" or W["track"].line.query(g, "dwithin", T.KEEP["water"][0]).size
                        or (self.seen[on].any() if len(on) else self.sight.seen(shapely.get_coordinates(shapely.point_on_surface(g)), np.array([w["level"] + 1.0]), Q.MAPPED).any())):
                    got.append((w["sort"] != "sea", w["level"], g, w["guess"]))
                else:
                    self.said[f"water more than {T.KEEP['water'][0]:g} m away that no cab can see"] += 1
        got.sort(key=lambda v: (v[0], v[1], v[2].bounds))
        lists, kept = outlines([v[2] for v in got], self.cell); got = [got[k] for k in kept]
        for fresh, _, g, guess in got:
            self.count["water" if fresh else "sea"] += 1; self.count["water km2" if fresh else "sea km2"] += g.area / 1e6; self.count["water guessed"] += guess
        return len(got) and {**lists, "level": [int(round(v[1] * 10)) for v in got], **some("sea", [k for k, v in enumerate(got) if not v[0]]), **some("guess", [k for k, v in enumerate(got) if v[3]])}


def furnish(cell):
    """Steps 4 and 5 for one square. Returns the counts and sizes for the report."""
    q, name = Square(cell), "%d_%d.json" % cell
    things = {k: v for k in ("buildings", "trees", "rows", "cover", "roads", "bridges", "walls") if (v := getattr(q, k)())}
    ground = json.loads((W["laid"] / name).read_text())
    parts = {**things, "ground": ground}
    if (water := q.water()):
        parts["water"] = water
    weigh = lambda raw: (len(raw), len(gzip.compress(raw, 6, mtime=0)))
    size = {k: weigh(json.dumps(v, separators=(",", ":")).encode()) for k, v in parts.items()}
    dump(W["out"] / "ground" / name, {**ground, **some("water", water or ())})
    if things:
        dump(W["out"] / "things" / name, {"id": ground["id"], **some("names", q.names), **things})
    whole = [weigh(f.read_bytes())[1] if f.exists() else 0 for f in (W["out"] / k / name for k in ("ground", "things"))]
    return q.said, q.count, size, whole


def tidy_with(p, z, cell):
    """Heights for the corners that `outlines` keeps of a line."""
    q = tenths(p, cell)
    keep = np.ones(len(q), bool); keep[1:] = np.any(q[1:] != q[:-1], 1)
    return np.round(z[keep] * 10).astype(np.int64)


def platforms(net):
    """Every platform in the network: its outline on the grid, and the lowest height of its top."""
    out = []
    for piece in net.index["pieces"]:
        for x in net.piece(piece["id"]).get("platforms", ()):
            p = np.stack([unpack(x["x"]), unpack(x["y"])], 1) / 1000
            closed = len(p) > 3 and np.hypot(*(p[0] - p[-1])) < 0.5
            out.append((p if closed else p[:3], float(unpack(x["z"]).min()) / 1000))
    return out


def stops(net):
    """Where every stop is: its name at each of its platforms' edges on the track, and once for a stop without any."""
    out = []
    for p in net.paths.values():
        for r in p["runs"]:
            along = np.concatenate([[0], np.cumsum([net.section(i)["s"][-1] for i in r["sections"]])])
            for c in r["calls"]:
                k = min(int(np.searchsorted(along, c["at"], "right")) - 1, len(r["sections"]) - 1)
                s = net.section(r["sections"][k]); m = c["at"] - along[k]
                m = m if r["sections"][k] > 0 else s["s"][-1] - m
                out.append((tuple(round(float(np.interp(m, s["s"], s["p"][:, i])), 1) for i in (0, 1)), net.names[c["stop"]]))
    return [(np.array(p), n) for p, n in sorted(set(out))]


def heaviest(net, sizes):
    """The most that has to be there for any 5 km of any path: every square whose things or land can be in sight. (bytes compressed, path, km), and the middle one."""
    cost, seen, most, every = {}, {}, (0, "", 0), []
    for name, p in net.paths.items():
        for r in p["runs"]:
            pts = np.concatenate([net.section(i)["p"][::1 if i > 0 else -1] for i in r["sections"]])
            s = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(pts, axis=0).T))])
            at = np.arange(0, s[-1], 1000.0); q = np.stack([np.interp(at, s, pts[:, k]) for k in (0, 1)], 1)
            need = []
            for v in q:
                key = tuple((v // 250).astype(int).tolist())
                if key not in seen:
                    c, own = np.array(key) * 250 + 125, []
                    for what, reach in (("ground", G.HORIZON), ("things", 2000.0)):
                        lo, hi = ((c - reach) // CELL).astype(int), ((c + reach) // CELL).astype(int)
                        own += [(what, x, y) for x in range(lo[0], hi[0] + 1) for y in range(lo[1], hi[1] + 1)
                                if np.hypot(*np.maximum(np.maximum(np.array([x, y]) * CELL - c, c - np.array([x + 1, y + 1]) * CELL), 0)) < reach]
                    seen[key] = frozenset(own)
                need.append(seen[key])
            for i in range(max(1, len(need) - 5)):
                key = frozenset().union(*need[i:i + 6])
                if key not in cost:
                    cost[key] = sum(sizes.get(k, 0) for k in key); every.append(cost[key])
                if cost[key] > most[0]:
                    most = cost[key], name, i
    return most, float(np.median(every))


def survey_error(track, land, survey, water):
    """How far the packed ground is from the survey, by distance from the track, away from water and from the track bed."""
    rng, out = np.random.default_rng(5), []
    base = track.p[track.used & (track.kind == 0)]
    tree = shapely.STRtree([w["shape"] for w in water])
    for lo, hi, zoom in ((10, 50, (16, 15, 14, 13, 12)), (50, 150, (16, 15, 14, 13, 12)), (150, 500, G.CLOSE), (500, 1500, G.CLOSE), (1500, 5000, G.LAND), (5000, 9500, G.LAND)):
        a, r = rng.uniform(0, 2 * np.pi, 20000), rng.uniform(lo, hi, 20000)
        p = base[rng.integers(0, len(base), 20000)] + np.stack([np.cos(a), np.sin(a)], 1) * r[:, None]
        d = track.distance(p); p = p[(d >= lo) & (d < hi)]
        wet = np.zeros(len(p), bool); wet[np.unique(tree.query(shapely.points(p), "dwithin", 10.0)[0])] = True
        p = p[~wet]
        if zoom[0] == 16:                                       # only where the track's own tiles are: they are not worth downloading for this
            lat, lon = unproject(p); x, y = (lon + 180) / 360 * 65536, (1 - np.arcsinh(np.tan(np.radians(lat))) / np.pi) / 2 * 65536
            p = p[[(survey.cache / f"16_{int(a)}_{int(b)}.webp").exists() for a, b in zip(x, y)]]
        off = np.abs(land.at(p) - survey.at(p, zoom)[0]); off = off[np.isfinite(off)]
        if not len(off):
            continue
        out.append((lo, hi, float(np.median(off)), float(np.percentile(off, 95))))
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--map", type=Path, required=True); ap.add_argument("--buildings", type=Path, required=True); ap.add_argument("--cover", type=Path, required=True); ap.add_argument("--tiles", type=Path, required=True)
    ap.add_argument("--keep", type=Path, required=True); ap.add_argument("--network", type=Path, default=ROOT / "network"); ap.add_argument("--out", type=Path, default=ROOT / "scenery")
    a = ap.parse_args()
    began = time.time()
    step = lambda text: print(f"{time.time() - began:5.0f} s  {text}", file=sys.stderr, flush=True)
    for f in (a.keep, a.buildings, a.cover, a.out / "ground", a.out / "things"):
        f.mkdir(parents=True, exist_ok=True)

    net = Network(a.network); track = G.Track(net)
    if not a.map.exists():
        step("asking for an extract of the map"); Q.download_map(a.map, track)
    found, as_of = Q.read_map(a.map, track, a.keep)
    more = Q.read_buildings(a.buildings, track, a.keep)
    step(f"read: {sum(len(v[0]) for v in found.values())} things on the map, {len(more['h'])} buildings in EUBUCCO")

    said = collections.Counter()
    survey = Ground(a.tiles, unproject)
    region = shapely.simplify(shapely.union_all([box(c) for c in G.squares(track, Q.MAPPED)]), 0)
    kept = a.keep / f"water-{Q.digest(a.map, a.network / 'index.json', A.__file__, G.__file__)}.pickle"
    if not kept.exists():
        kept.write_bytes(pickle.dumps(A.waters(found, track, survey, region, Q.MAPPED + 2000)))
    water, dropped = pickle.loads(kept.read_bytes()); said.update(dropped)
    step(f"{len(water)} pieces of water given their height")

    cells = G.squares(track)
    W["satellite"] = Q.read_cover(a.cover, cells, a.keep)
    G.gather(survey, track, cells, unproject)
    step("terrain tiles here")
    laid = a.keep / f"ground-{Q.digest(kept, *sorted((a.network / 'pieces').glob('*.json')), G.__file__)}"
    W.update(survey=survey, track=track, region=region, water=water, wet=shapely.STRtree([w["shape"] for w in water]), platforms=platforms(net), laid=laid, out=a.out)
    if not (laid / "blocks").exists():
        laid.mkdir(exist_ok=True)
        W["edges"] = dict(zip(cells, pool(lay, cells)))
        (laid / "blocks").write_text(json.dumps(pool(write_ground, cells)))
    blocks = json.loads((laid / "blocks").read_text())
    step(f"ground laid: {sum(n for n, _ in blocks)} blocks in {len(cells)} squares")

    def stored(cell):
        f = laid / ("%d_%d.json" % tuple(cell))
        if f.exists():
            g = json.loads(f.read_text())
            return g["tree"], g["z"]

    land = G.Land(stored)
    rail = T.Railway(track, W["platforms"])
    b, test = T.buildings(found, more, [w["shape"] for w in water], said)
    b["shape"] = shapely.simplify(b["shape"], 0.25)
    wet = np.zeros(len(b["shape"]), bool)
    wet[np.unique(W["wet"].query(shapely.centroid(b["shape"]), "within")[0])] = True
    b["base"], ok, b["name"] = T.clear_buildings(b, rail, stops(net), said, T.highest(b["shape"], land), wet)
    b = {k: v[ok] if k != "tags" else None for k, v in b.items()}
    at = shapely.get_coordinates(shapely.centroid(b["shape"]))
    step(f"{len(at)} buildings measured")

    p, tags = shapely.get_coordinates(found["tree"][0]).reshape(-1, 2), found["tree"][1]
    near, clash = track.distance(p) < T.KEEP["tree"][0], np.zeros(len(p), bool)
    clash[list(rail.near(shapely.points(p), 5.0))] = True
    clash[np.unique(rail.slabs.query(shapely.points(p), "within")[0])] = True
    said["trees on a track or in a platform"] += int((near & clash).sum())
    i = np.flatnonzero(near & ~clash); W["trees"] = p[i], [tags[k] for k in i]
    W["rows"] = rail.clear(found["row"][0], 5.0, 5.0), found["row"][1]
    W["walls"] = rail.clear(found["wall"][0], T.GAUGE, T.ROOM - 0.2), found["wall"][1]
    flat = np.array([t.get("bridge", "no") == "no" for t in found["road"][1]], bool)
    W["roads"] = found["road"][0][flat], [t for t, on in zip(found["road"][1], flat) if on]
    W["roadkind"] = [ROADS.index(t["highway"].removesuffix("_link")) for t in W["roads"][1]]
    cover = []
    shapes = shapely.make_valid(shapely.simplify(found["cover"][0], 2.0))
    shapes = rail.clear(shapes, 6.0, 6.0)
    for g, t in zip(shapes, found["cover"][1]):
        kind = next(Q.COVER[k, t[k]] for k in ("natural", "landuse") if (k, t.get(k)) in Q.COVER)
        cover += [(q, kind, T.leaf(t)) for q in A.parts(g)]
    bridges = []
    for sort, foot in (("road", False), ("path", True)):
        for q, t in T.chain([(shapely.get_coordinates(g), t) for g, t in zip(*found[sort][:2]) if t.get("bridge", "no") not in ("no", "proposed", "abandoned", "razed")]):
            long, d = float(np.hypot(*np.diff(q, axis=0).T).sum()), float(track.distance(q[[0, len(q) // 2, -1]]).min())
            sure, most = T.KEEP["path" if foot else "bridge"]
            if d > (most if long >= T.LONG else sure):
                continue
            if (got := T.deck(q, foot, rail, land)) is None:
                said["roads on the railway's own bridge"] += 1
                continue
            p, z, over = got
            if foot and not over:
                continue                                        # a path over a stream
            bridges.append({"p": p, "z": z, "far": d, "over": over, "foot": foot, "w": T.width(t)[0], "kind": t["highway"].removesuffix("_link"), "cell": tuple(np.floor(p[len(p) // 2] / CELL).astype(int).tolist())})
    water = T.let_under(water, rail, said)
    W.update(rail=rail, land=land, water=water, wet=shapely.STRtree([w["shape"] for w in water]), buildings=b, at=at, town=shapely.STRtree(shapely.points(at)), cover=cover, bridges=bridges, covertree=shapely.STRtree([c[0] for c in cover]),
             rowtree=shapely.STRtree(W["rows"][0]), walltree=shapely.STRtree(W["walls"][0]), roadtree=shapely.STRtree(W["roads"][0]))
    step("the railway cleared")
    land.squares.clear()
    for old in [*a.out.glob("ground/*.json"), *a.out.glob("things/*.json")]:
        old.unlink()
    done = pool(furnish, cells)
    count, size, whole = collections.Counter(), collections.Counter(), {}
    for cell, (s, c, z, w) in zip(cells, done):
        said.update(s); count.update(c)
        for k, (raw, small) in z.items():
            size[k, 0] += raw; size[k, 1] += small
        whole["ground", *cell], whole["things", *cell] = w
    dump(a.out / "index.json", {
        "source": {"data": "© OpenStreetMap contributors", "licence": "ODbL 1.0", "url": "https://www.openstreetmap.org/copyright", "asOf": as_of, "tool": "tools/scenery.py", "heights": CREDITS, "buildings": Q.CREDITS, "cover": Q.COVER_CREDITS},
        "grid": "EPSG:3763", "cellM": CELL, "ground": {"cells": G.SIDE, "depth": G.DEPTH, "seaM": 0},
        "buildingKinds": T.KINDS, "coverKinds": COVERS, "roadKinds": ROADS, "wallKinds": WALLS, "leafKinds": LEAVES,
        "pieces": [{"id": "%d_%d" % c, "things": bool(whole["things", *c])} for c in cells]})
    step(f"written to {a.out}")
    report(a, net, track, rail, survey, water, land, cells, blocks, count, said, size, whole, test)
    step("done")


def verify(folder, track, rail, cells):
    """Look over the finished files alone: {fault: [where]}. All should be empty."""
    s, bad = Scenery(folder), collections.defaultdict(list)
    way = shapely.STRtree(rail.lines)
    for cell in cells:
        t = s.load("things", cell) or {}
        lifted = {i for i, _ in t.get("buildings", {}).get("base", ())}
        for kind, room in (("buildings", 2.0), ("walls", 2.0), ("rows", 4.5)):
            if kind in t:
                g = areas(t[kind], cell) if kind == "buildings" else [shapely.linestrings(r[0]) for r in rings(t[kind], cell)]
                i, k = way.query(g, "dwithin", room)
                if kind == "buildings" and len(i):              # a house may stand under a railway bridge, if it ends there
                    top = T.highest(np.array(g, object)[i], s.land) + np.array(t[kind]["h"])[i] / 10
                    i = i[~(rail.on_bridge[k] & (top < rail.z[k] - 2.0))]
                for i in np.unique(i).tolist():
                    if kind != "buildings" or i not in lifted:
                        bad[f"{kind} in the way of a train"].append(shapely.get_coordinates(g[i])[0])
        if "trees" in t:
            q = np.stack([back(t["trees"][k]) for k in "xy"], 1) / 10 + np.array(cell) * float(CELL)
            bad["trees in the way of a train"] += list(q[np.unique(way.query(shapely.points(q), "dwithin", 4.8)[0])])
        if "bridges" in t:
            z = back(t["bridges"]["z"]) / 10; p, start = corners(t["bridges"], cell)
            for i in t["bridges"].get("over", ()):
                q, h = p[start[i]:start[i + 1]], z[start[i]:start[i + 1]]
                line = shapely.linestrings(q); along = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(q, axis=0).T))])
                for k in way.query(line, "intersects").tolist():
                    m = float(shapely.line_locate_point(line, shapely.point_on_surface(shapely.intersection(line, rail.lines[k]))))
                    if 0 < float(np.interp(m, along, h)) - rail.z[k] < 5.8:
                        bad["bridges too low over the rails"].append(q[0])
        w = (s.load("ground", cell) or {}).get("water")
        if w:
            g = shapely.make_valid(np.array(areas(w, cell), object))
            i, k = way.query(g, "intersects")
            low = np.array(w["level"])[i] / 10 > rail.z[k] - 0.5
            bad["water over the rails"] += [shapely.get_coordinates(rail.lines[j])[0] for j in k[low]]
    on = np.flatnonzero(track.kind == 0)[::4]
    other = shapely.STRtree(shapely.points(track.p[track.kind > 0]))
    ends = np.unique(other.query(shapely.points(track.p[on]), "dwithin", 25.0)[0])      # beside a bridge or a tunnel's mouth the ground may be higher or lower
    on = np.delete(on, ends)
    near, k = way.query(shapely.points(track.p[on]), "dwithin", 14.0)
    gap = np.zeros(len(on)); np.maximum.at(gap, near, np.abs(rail.z[k] - track.z[on[near]]))
    off = s.land.at(track.p[on]) - track.z[on]
    pair = " where two tracks lie side by side, one 0.7 m or more above the other: finer than the ground's cells"
    for k, v in ((" ", gap < 0.7), (pair, gap >= 0.7)):
        bad["ground over the sleepers" + k.rstrip()] = list(track.p[on][v & (off > -0.4)])
        bad["ground far under open track" + k.rstrip()] = list(track.p[on][v & (off < -1.6)])
    have = set(cells)
    for x, y in cells:
        for dx, dy in ((1, 0), (0, 1)):
            if (x + dx, y + dy) in have:
                m = np.arange(5.0, CELL, 9.0)
                q = np.stack([np.full(len(m), (x + 1) * CELL), y * CELL + m] if dx else [x * CELL + m, np.full(len(m), (y + 1) * CELL)], 1).astype(float)
                e = np.array([dx, dy]) * 1e-6
                gap = np.abs(s.land.at(q - e) - s.land.at(q + e)) > 0.11
                bad["gaps between squares"] += list(q[gap])
    return {k: v for k, v in bad.items() if len(v)}


def report(a, net, track, rail, survey, water, land, cells, blocks, count, said, size, whole, test):
    out, mb = [], lambda n: f"{n / 1e6:.1f} MB"
    say = out.append
    n = [count["building", k] for k in range(3)]
    say(f"along {sum(s['s'][-1] for q in net.index['pieces'] for s in net.piece(q['id']).get('sections', ()) if not s.get('unused')) / 1000:.0f} km of track in use, in {len(cells)} squares of {CELL // 1000} km:")
    say(f"  buildings: {sum(n)}, of which {count['from pictures']} are not on the map and were seen in aerial pictures")
    say(f"    height: {n[0]} mapped, {n[1]} from mapped floors, {n[2]} GUESSED ({n[2] / max(1, sum(n)):.0%})")
    say("    " + ", ".join(f"{k} {count['kind', i]}" for i, k in enumerate(T.KINDS) if count["kind", i]))
    if test:
        say("    such guesses, tried on the buildings whose height is known, are out by (mappers often give a whole street one height, which flatters the first):")
        for k, v in test.items():
            say(f"      {k}: {np.median(np.abs(v)):.1f} m (median), {np.abs(v).mean():.1f} m (mean), {np.mean(np.abs(v) < 3):.0%} within 3 m")
    say(f"  single trees: {count['trees']} ({count['trees guessed']} at a GUESSED {T.TREE:g} m); rows of trees: {count['rows']}, {count['rows km']:.0f} km")
    say("  woods and fields: " + ", ".join(f"{k} {count['cover', k]} ({count['km2', k]:.0f} km2" + (f", {v:.0f} of them where the map is blank, by satellite)" if (v := count["satellite km2", k]) else ")") for k in COVERS))
    say(f"  water: {count['water']} pieces, {count['water km2']:.0f} km2 ({count['water guessed']} with a GUESSED width), and {count['sea km2']:.0f} km2 of sea")
    say(f"  roads: {count['roads']} pieces, {count['roads km']:.0f} km ({count['roads guessed'] / max(1, count['roads']):.0%} with a GUESSED width); road bridges: {count['bridges']}; footbridges: {count['foot']}; {count['over']} of them over the railway")
    say(f"  walls: {count['walls']}, {count['walls km']:.0f} km ({count['walls guessed'] / max(1, count['walls']):.0%} with a GUESSED height)")
    say("dropped or changed:")
    for k, v in said.most_common():
        if v:
            say(f"  {k}: {v}")
    say("ground against the survey, by distance from the track (median, and 95% within):")
    for lo, hi, mid, most in survey_error(track, land, survey, water):
        say(f"  {lo} to {hi} m: {mid:.2f} m, {most:.2f} m")
    say(f"  {sum(n for n, _ in blocks)} blocks of {G.SIDE} by {G.SIDE} cells; {sum(v for _, v in blocks) * (CELL / G.TILES / 1000) ** 2:.0f} km2 beside the track have COARSE heights, from a 30 m radar model:")
    where = collections.Counter()
    names = stops(net); at = np.array([p for p, _ in names])
    for cell in cells:
        g = json.loads((a.out / "ground" / ("%d_%d.json" % cell)).read_text())
        if "coarse" in g:
            leaves = G.leaves(g["tree"])[g["coarse"]]
            for depth, r, c in leaves.tolist():
                s = CELL / (1 << depth); p = np.array(cell) * CELL + (np.array([c, r]) + 0.5) * s
                where[names[int(np.hypot(*(at - p).T).argmin())][1]] += s * s / 1e6
    say("  nearest stops: " + (", ".join(f"{k} ({v:.1f} km2)" for k, v in where.most_common(40)) or "none"))
    faults, names_at = verify(a.out, track, rail, cells), lambda q: names[int(np.hypot(*(at - q).T).argmin())][1]
    say("checked from the files alone: nothing in the way of a train, ground under the rails, water below them, bridges clear of the wires, no gaps between squares: " + ("all good" if not faults else "FAULTS"))
    for k, v in faults.items():
        say(f"  {k}: {len(v)}, near " + ", ".join(f"{n} ({c})" for n, c in collections.Counter(names_at(q) for q in v[:3000]).most_common(8)))
    say("sizes, as JSON and compressed (gzip):")
    for k in ("ground", "water", "buildings", "cover", "roads", "trees", "rows", "walls", "bridges"):
        say(f"  {k}: {mb(size[k, 0])}, {mb(size[k, 1])}")
    files = [f for f in sorted(a.out.rglob("*.json"))]
    say(f"  in all {len(files)} files, {mb(sum(f.stat().st_size for f in files))}, {mb(sum(whole.values()))} compressed")
    (most, name, km), middle = heaviest(net, {k: v for k, v in whole.items()})
    say(f"  most needed for any 5 km: {mb(most)} compressed ({name}, from km {km}); {mb(middle)} for the middle one. Land {G.HORIZON / 1000:g} km around, things 2 km")
    (a.out / "report.txt").write_text("\n".join(out) + "\n")
    print("\n".join(out))


if __name__ == "__main__":
    main()
