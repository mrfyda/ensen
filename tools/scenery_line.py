#!/usr/bin/env python3
"""The scenery beside one exported line, in the shape the app draws today.

  python scenery_line.py line-net-cais-do-sodre-cascais [--ground] [--covered]

Reads prototype-lines/<id>/track.json (tools/network_line.py) and scenery/
(tools/scenery.py), and writes prototype-lines/<id>/prototype-surroundings.json. With
--ground it also replaces the ground in track.json, so that the line needs no terrain
tiles. Needs numpy and shapely.

The app stands everything on the ground it has beside the path, and that ends 480 m out:
what is further off is left out here. Woods, orchards and vineyards become single trees.
It also digs its tunnels open, so what is above one is bridged over the cut, or left out;
--covered is for an app that does not.
"""

import argparse, json, math
from pathlib import Path

import numpy as np
import shapely

import scenery_things as T
import track_osm as K
from network import project
from network_pack import CELL, Network
from scenery_ground import Track
from scenery_pack import Scenery, areas, back, corners, rings

ROOT = K.ROOT
WIDE = 440.0            # m from the path that things are kept
PIECE = 200.0           # m of line that the app draws at a time: water is cut across between them
SHELF, DEEP = 0.05, 0.8         # how fast the ground falls away under water, and to how many m: the app puts water just above the lowest ground at its
                        # corners, which must be shallow, and grass on all ground, which must be deep
NEAR_ENOUGH, WRONG = 0.3, 1.5   # m that the app may put water off its level before a corner is moved, and before the piece is left out
EAVES = 2.5             # m that a house on a slope stands above the ground behind it, at least
OVER_CUT = 40.0         # m either side of a tunnel that a road above it is carried on a bridge
LOW = 0.45              # m: the app's sea stands at 0.3 and would cover land lower than this
TIDAL = 15              # decimetres: water no higher than this is left to that same sheet of sea
# m2 of ground for each plant, its height, how much that varies, and how far from the path there are any. GUESSED
PLANTS = {"wood": (80, 6.0, 6.0, 260), "scrub": (90, 1.5, 2.5, 200), "orchard": (36, 2.6, 1.6, 200), "vineyard": (14, 1.1, 0.5, 110)}


class Ground:
    """The packed land in a line's own metres, as track_osm's ground wants it. `water` is [(shape, level)], cut to what is drawn; far below the sea, it is part of it."""

    def __init__(self, land, origin, water):
        self.land, self.origin, self.water = land, origin, water

    def at(self, p, zoom=16):
        q = np.asarray(p) + self.origin
        z = np.nan_to_num(self.land.at(q), nan=-3.0)
        z = np.where(z > 0, np.maximum(z, LOW), z)
        for shape, level in self.water:
            x0, y0, x1, y1 = shape.bounds
            i = np.flatnonzero((q[:, 0] >= x0) & (q[:, 0] <= x1) & (q[:, 1] >= y0) & (q[:, 1] <= y1))
            if len(i):
                shapely.prepare(shape)
                i = i[shapely.contains_xy(shape, q[i])]
                z[i] = level - 0.15 - np.minimum(SHELF * shapely.distance(shape.boundary, shapely.points(q[i])), DEEP)
        return z


class Drawn:
    """The ground as the app reads it: rows across the path, looked up by the nearest place on it."""

    def __init__(self, path, ground):
        self.p, self.s = path, K.lengths(path)
        self.across, self.row = np.array(ground["across"], float), ground["rowM"]
        self.z = np.array(ground["z"], float).reshape(-1, len(self.across))

    def at(self, q, s):
        i = int(np.searchsorted(self.s, s)); i = np.arange(max(0, i - 90), min(len(self.p) - 1, i + 90))
        a, d = self.p[i], self.p[i + 1] - self.p[i]; size = np.hypot(*d.T)
        t = np.clip(((q - a) * d).sum(1) / size ** 2, 0, 1); e = q - a - t[:, None] * d
        far = np.hypot(*e.T); j = int(far.argmin())
        off = math.copysign(far[j], e[j, 0] * d[j, 1] - e[j, 1] * d[j, 0])
        r = min((self.s[i[j]] + t[j] * size[j]) / self.row, len(self.z) - 1.001); k = int(r)
        low, high = (float(np.interp(off, self.across, self.z[m])) for m in (k, k + 1))
        return low + (r - k) * (high - low)

    def settle(self, p, s, level):
        """Corners for a piece of water that make the app put it at its level: 0.15 m above the lowest ground at any of them. None if none do."""
        high = np.array([self.at(q, s) for q in p]) + 0.15
        keep = high > level - NEAR_ENOUGH
        if keep.sum() >= 3 and not keep.all():
            some = shapely.polygons(p[keep])
            if some.is_valid and abs(some.area / shapely.polygons(p).area - 1) < 0.15:
                p, high = p[keep], high[keep]
        if high.min() > level + NEAR_ENOUGH:                    # no corner touches the water: put one where its edge does
            q = shapely.get_coordinates(shapely.segmentize(shapely.polygons(p), 8.0))[:-1]
            h = np.array([self.at(v, s) for v in q]) + 0.15
            best = q[int(np.abs(h - level).argmin())]
            ring = [v for a, b in zip(p, np.roll(p, -1, 0)) for v in ([a, best] if abs(np.hypot(*(best - a)) + np.hypot(*(b - best)) - np.hypot(*(b - a))) < 0.01 and np.hypot(*(best - a)) > 0.01 else [a])]
            p, high = np.array(ring), np.append(high, np.abs(h - level).min() + level)
        return p if abs(high.min() - level) < WRONG else None


def solid(g):
    """A polygon with holes as polygons without: cut through each hole."""
    g = shapely.make_valid(g)
    out = []
    for p in shapely.get_parts(np.atleast_1d(g)):
        if shapely.get_type_id(p) != 3 or p.area < 4:
            continue
        if not p.interiors:
            out.append(p); continue
        x0, y0, x1, y1 = p.bounds
        x = float(shapely.centroid(shapely.polygons(p.interiors[0])).x)
        for half in (shapely.box(x0 - 1, y0 - 1, x, y1 + 1), shapely.box(x, y0 - 1, x1 + 1, y1 + 1)):
            for q in shapely.get_parts(shapely.intersection(p, half)):
                out += solid(q)
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("line"); ap.add_argument("--ground", action="store_true"); ap.add_argument("--covered", action="store_true")
    ap.add_argument("--scenery", type=Path, default=ROOT / "scenery"); ap.add_argument("--network", type=Path, default=ROOT / "network")
    a = ap.parse_args()
    folder = ROOT / "prototype-lines" / a.line
    track, scenery = json.loads((folder / "track.json").read_text()), Scenery(a.scenery)
    index, origin = scenery.index, project(*track["origin"])
    path = np.array(track["path"]).reshape(-1, 2); s = K.lengths(path)
    line = shapely.linestrings(path + origin)
    near = shapely.STRtree([shapely.linestrings(path[i:i + 9] + origin) for i in range(0, len(path) - 1, 8)])
    within = {far: shapely.buffer(shapely.simplify(line, 1.0), far, quad_segs=4) for far in {WIDE + 20, *(v[3] for v in PLANTS.values())}}
    reach = within[WIDE + 20]
    lo, hi = path.min(0) + origin - WIDE, path.max(0) + origin + WIDE
    cells = [(x, y) for x in range(int(lo[0] // CELL), int(hi[0] // CELL) + 1) for y in range(int(lo[1] // CELL), int(hi[1] // CELL) + 1)]
    rng, net = np.random.default_rng(7), Network(a.network)
    rails = Track(net); hidden = rails.p[:0] if a.covered else rails.p[rails.kind == 2][::2]
    below = shapely.STRtree(shapely.points(hidden))
    cut = shapely.union_all(shapely.buffer(shapely.points(hidden[((hidden > lo - 500) & (hidden < hi + 500)).all(1)]), OVER_CUT, quad_segs=2))

    def along(q):
        """Metres along the path to the point of it nearest each place, and how far off it is."""
        q = np.asarray(q, float).reshape(-1, 2)
        pairs, d = near.query_nearest(shapely.points(q), return_distance=True, all_matches=False)
        k = pairs[1] * 8
        i = np.minimum(k[:, None] + np.arange(9)[None], len(path) - 1)
        i = i[np.arange(len(q)), np.hypot(*np.moveaxis(path[i] + origin - q[:, None], -1, 0)).argmin(1)]
        return s[i], d

    flat = lambda p: np.round(p - origin, 1).ravel().tolist()
    out = {k: [] for k in ("buildings", "trees", "signals", "walls", "roads", "water")}
    names = index["buildingKinds"]
    trees, solids, streets, plants, water, tidal = [], [], [], [], [], []
    for cell in cells:
        ground = scenery.load("ground", cell)
        if ground and "water" in ground:
            w = ground["water"]; seas = set(w.get("sea", ()))
            for i, (g, level) in enumerate(zip(areas(w, cell), w["level"])):
                g = shapely.make_valid(g)
                if i not in seas and shapely.intersects(g, reach):
                    (water if level > TIDAL else tidal).append((g, level / 10))
        t = scenery.load("things", cell)
        if not t:
            continue
        if (b := t.get("buildings")):
            lifted = dict(b.get("base", ()))
            shapes = [r[0] for r in rings(b, cell)]
            mid = np.array([p.mean(0) for p in shapes]); at, d = along(mid)
            for i in np.flatnonzero(d < WIDE).tolist():
                kind, p = names[b["kind"][i]], shapes[i]
                over = 1 if kind in ("canopy", "roof") else 2 if i in lifted or below.query(shapely.polygons(p), "dwithin", 4.0).size else 0
                area = float(shapely.area(shapely.polygons(p)))
                out["buildings"].append({"p": flat(p), "s": round(float(at[i]), 1), "h": b["h"][i] / 10 + (T.OVER if i in lifted and over == 2 else 0), "over": over, "area": round(area)})
                solids.append(shapely.polygons(p))
        if (v := t.get("trees")):
            q = np.stack([back(v["x"]), back(v["y"])], 1) / 10 + np.array(cell) * float(CELL)
            trees += [(q, np.array(v["h"]) / 10)]
        if (v := t.get("rows")):
            for (p,), h in zip(rings(v, cell), v["h"]):
                m = K.lengths(p); k = np.arange(0, m[-1], 8.0)
                trees.append((np.stack([np.interp(k, m, p[:, c]) for c in (0, 1)], 1), h / 10 * (0.8 + 0.4 * rng.random(len(k)))))
        if (v := t.get("roads")):
            for (p,), w in zip(rings(v, cell), v["w"]):
                whole = shapely.intersection(shapely.linestrings(p), reach)
                for bridged, part in ((False, shapely.difference(whole, cut)), (True, shapely.intersection(whole, cut))):
                    for g in shapely.get_parts(part):
                        if shapely.get_type_id(g) == 1 and shapely.length(g) > 5:
                            q = shapely.get_coordinates(g); streets.append(shapely.buffer(g, w / 20 + 1.5, quad_segs=1))
                            out["roads"].append({"p": flat(q), "w": w / 10, "bridge": bridged, **({"z": np.round(scenery.land.at(q[[0, -1]]), 1).tolist()} if bridged else {})})
        if (v := t.get("bridges")):
            z = back(v["z"]) / 10; p, start = corners(v, cell)
            for i, w in enumerate(v["w"]):
                q, h = p[start[i]:start[i + 1]], z[start[i]:start[i + 1]]
                if (along(q)[1] < WIDE).any():
                    out["roads"].append({"p": flat(q), "w": w / 10, "bridge": True, "z": [float(h[0]), float(h[-1])]})
        if (v := t.get("walls")):
            for (p,), h in zip(rings(v, cell), v["h"]):
                if along(p)[1].min() < WIDE:
                    out["walls"].append({"p": flat(p), "h": h / 10})
        if (v := t.get("cover")):
            for g, k in zip(areas(v, cell), v["kind"]):
                kind = index["coverKinds"][k]
                if kind in PLANTS:
                    g = shapely.make_valid(g)
                    if shapely.intersects(g, reach):
                        plants.append((g, *PLANTS[kind]))

    tracks = [path[track["railed"][0]:track["railed"][1] + 1], *(np.array(k["points"]).reshape(-1, 2) for k in track["tracks"])]
    way = shapely.STRtree([shapely.linestrings(p[i:i + 9] + origin) for p in tracks for i in range(0, len(p) - 1, 8)])
    full = shapely.STRtree([*solids, *streets, *(g for g, _ in [*water, *tidal]), *(shapely.polygons(np.array(p["outline"]).reshape(-1, 2) + origin) for p in track["platforms"])])
    for g, every, low, more, far in plants:
        g = shapely.intersection(g, within[far])
        if g.is_empty:
            continue
        x0, y0, x1, y1 = g.bounds
        q = np.array([x0, y0]) + rng.random((int((x1 - x0) * (y1 - y0) / every), 2)) * (x1 - x0, y1 - y0)
        shapely.prepare(g)
        q = q[shapely.contains_xy(g, q)]
        if len(q):
            blocked = np.zeros(len(q), bool)
            blocked[np.unique(full.query(shapely.points(q), "within")[0])] = True
            blocked[np.unique(way.query(shapely.points(q), "dwithin", 6.0)[0])] = True
            blocked[np.unique(below.query(shapely.points(q), "dwithin", OVER_CUT)[0])] = True
            q = q[~blocked]; trees.append((q, low + more * rng.random(len(q))))
    for q, h in trees:
        if len(q):
            at, d = along(q)
            out["trees"] += [[*np.round(p - origin, 1).tolist(), round(float(m), 1), round(float(v), 1)] for p, m, v, off in zip(q, at, h, d) if off < WIDE]

    if a.ground:
        ours_z = np.array(track["pathZ"]); r0, r1 = track["railed"]
        laid = [(path[r0:r1 + 1], ours_z[r0:r1 + 1])] + [(np.array(k["points"]).reshape(-1, 2), np.array(k["z"])) for k in track["tracks"]]
        slabs = [(np.array(p["outline"]).reshape(-1, 2), np.array(p["z"])) for p in track["platforms"]]
        under = Ground(scenery.land, origin, [(g, level) for g, level in ((shapely.intersection(g, reach), level) for g, level in [*water, *((g, -99.0) for g, _ in tidal)]) if not g.is_empty])
        across, z = K.lay_ground(under, path, laid, slabs)
        track["ground"] = {"rowM": K.ROW, "across": across.tolist(), "z": np.round(z, 1).ravel().tolist(), "far": K.far_land(under, path)}
        (folder / "track.json").write_text(json.dumps(track, ensure_ascii=False, separators=(",", ":")) + "\n")
    app, lost, laid_water = Drawn(path, track["ground"]), 0.0, 0.0
    for b in out["buildings"]:                                  # the app builds up from the highest ground at any corner: on a slope that is a tower
        if not b["over"]:
            q = np.array(b["p"]).reshape(-1, 2)
            b["h"] = round(max(EAVES, b["h"] + app.at(q.mean(0), b["s"]) - max(app.at(v, b["s"]) for v in q)), 1)
    # Each length of line gets the water beside it, cut from bank to bank, so that no corner is out in the stream.
    drawn = [shapely.intersection(g, reach) for g, _ in water]
    turn = np.arctan2(*np.gradient(path, axis=0).T[::-1]); side = np.stack([np.sin(turn), -np.cos(turn)], 1) * (WIDE + 20)
    near_water = shapely.STRtree(drawn)
    for k in range(int(s[-1] // PIECE) + 1):
        i = np.flatnonzero((s >= k * PIECE - 5.1) & (s <= (k + 1) * PIECE + 5.1))[::4]
        if len(i) < 2:
            continue
        i = np.append(i, min(i[-1] + 4, len(path) - 1))
        ends = path[i] + origin
        strip = shapely.union_all([shapely.MultiPoint([ends[m] + t * side[i[m]] for m in (n, n + 1) for t in (-1, 1)]).convex_hull for n in range(len(i) - 1)])
        for j in np.sort(near_water.query(strip, "intersects")).tolist():
            for g in solid(shapely.intersection(drawn[j], strip)):
                at = round((k + 0.5) * PIECE, 1)
                p = app.settle(shapely.get_coordinates(g)[:-1] - origin, at, water[j][1])
                if p is None:
                    lost += g.area
                else:
                    out["water"].append({"p": np.round(p, 1).ravel().tolist(), "s": at}); laid_water += g.area
            drawn[j] = shapely.difference(drawn[j], strip)

    no = {"electricity", "shunting", "speed_limit", "speed_limit_distant", "wrong_road"}
    for piece in net.index["pieces"]:
        x, y = (int(v) for v in piece["id"].split("_"))
        if not any(abs(x - c[0]) < 2 and abs(y - c[1]) < 2 for c in cells):
            continue
        for g in net.piece(piece["id"]).get("signals", ()):
            sec = net.section(g["section"]); q = np.array([np.interp(g["at"], sec["s"], sec["p"][:, k]) for k in (0, 1)])
            i = min(int(np.searchsorted(sec["s"], g["at"], "right")), len(sec["p"]) - 1); u = (sec["p"][i] - sec["p"][i - 1]) * (g["facing"] or 1)
            at, d = along(q)
            if d[0] < 30 and not no & set(g.get("shows", ())):
                out["signals"].append([*np.round(q - origin, 1).tolist(), round(float(at[0]), 1), round(math.atan2(u[1], u[0]), 3)])

    credit = "; ".join([index["source"]["data"], *(c["credit"] for k in ("buildings", "cover") for c in index["source"][k])])
    f = folder / "prototype-surroundings.json"
    f.write_text(json.dumps({"credit": credit, **out}, ensure_ascii=False, separators=(",", ":")) + "\n")
    print(f"{a.line}: " + ", ".join(f"{k} {len(v)}" for k, v in out.items()) + f", {f.stat().st_size // 1024} KB" + ("; ground laid from scenery/" if a.ground else "")
          + (f"; {lost / (lost + laid_water):.1%} of the water left out, which the app would put more than {WRONG:g} m off its level" if lost else ""))


if __name__ == "__main__":
    main()
