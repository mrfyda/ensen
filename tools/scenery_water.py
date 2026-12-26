"""Rivers, reservoirs and the sea near the national network, each at its own height. Used by scenery.py.

The map says where water is, and the survey, which measured its surface, how high. A
reservoir gets one height. A river that falls is cut into lengths, each level, and
none is higher than its banks. A dam parts the water above it from the water below.
"""

import numpy as np
import shapely

from network_pack import CELL
from scenery_ground import CLOSE, LAND, NEAR

LENGTH = 250.0          # m: a falling river is cut into squares of this
LEVEL = 1.0             # m of difference across one water under which it is all one height
STEP = 0.2              # m between the heights of a falling river's lengths
POOL = 0.55             # m either side of a height that most of a water has, within which it is that height
LAP = 25.0              # m that lower water runs on under higher water: from a boat's height, no gap shows at the step
SHORE = 4.0             # m in from the bank where the survey sees water alone
SMALL = 150.0           # m2: ponds smaller than this are left out
WIDTH = {"river": 8.0, "canal": 5.0}    # GUESSED width of a river mapped only as a line, without a width
NOT = {"wastewater", "fountain", "reflecting_pool"}


def parts(g):
    """The polygons in whatever a cut left over."""
    g = shapely.get_parts(np.atleast_1d(np.asarray(g, object)))
    more = shapely.get_type_id(g) == 7
    if more.any():
        g = np.concatenate([g[~more], shapely.get_parts(g[more])])
    return g[shapely.get_type_id(g) == 3]


def sea(coast, region):
    """The sea within a region, from the map's coastline, which has the sea on its right. Land that no coast touches stays land."""
    lines = shapely.intersection(np.asarray(coast, object), region)
    lines = shapely.get_parts(lines[~shapely.is_empty(lines)])
    lines = lines[shapely.get_type_id(lines) == 1]
    if not len(lines):
        return np.empty(0, object)
    faces = shapely.get_parts(shapely.polygonize(shapely.get_parts(shapely.union_all([*lines, region.boundary]))))
    a, b = [], []
    for ln in lines:
        q = shapely.get_coordinates(ln)
        a.append(q[:-1]); b.append(q[1:])
    a, b = np.concatenate(a), np.concatenate(b)
    d = b - a; size = np.hypot(*d.T); ok = size > 1
    mid, right = (a + b)[ok] / 2, np.stack([d[ok, 1], -d[ok, 0]], 1) / size[ok, None]
    tree, votes = shapely.STRtree(faces), np.zeros(len(faces))
    for side in (1, -1):
        i, j = tree.query(shapely.points(mid + right * side * 0.5), "within")
        np.add.at(votes, j, side * size[ok][i])
    return faces[votes > 0]


def ribbons(lines, tags, water):
    """Rivers the map has only as a line: strips of water where no mapped area has them. [(strip, width guessed or not)]"""
    out = []
    left = shapely.difference(np.asarray(lines, object), water) if len(lines) else []
    for g, t in zip(left, tags):
        try:
            wide, known = float(t["width"].replace(",", ".").split()[0].rstrip("m")), True
        except (KeyError, ValueError, IndexError):
            wide, known = WIDTH[t["waterway"]], False
        for ln in shapely.get_parts(g):
            if shapely.length(ln) > 20:
                out.append((shapely.buffer(ln, wide / 2, cap_style="flat", quad_segs=2), known))
    return out


def probe(body):
    """Where to ask the survey about one water: places on it, clear of the bank if it is wide enough, and along its bank."""
    x0, y0, x1, y1 = shapely.bounds(body)
    inner = shapely.buffer(body, -SHORE)
    core = body if inner.is_empty else inner
    every = max(8.0, float(np.sqrt(shapely.area(core) / 4e5)))
    x, y, p = np.arange(x0 + every / 2, x1, every), np.arange(y0 + every / 2, y1, every), []
    shapely.prepare(core)
    for rows in np.array_split(y, len(x) * len(y) // 1_000_000 + 1):
        q = np.stack(np.meshgrid(x, rows), -1).reshape(-1, 2)
        p.append(q[shapely.contains_xy(core, q)] if len(q) else q)
    p = np.concatenate(p)
    if len(p) < 3:
        p = shapely.get_coordinates(shapely.point_on_surface(shapely.get_parts(core)))
    return p, shapely.get_coordinates(shapely.segmentize(body, 25.0)), inner.is_empty or shapely.area(inner) < 0.5 * shapely.area(body)


def surface(body, p, z, bank, shore, narrow):
    """One water as [(piece, height)]: its own level if it lies still, or lengths of it if it falls."""
    ok, dry = ~np.isnan(z), ~np.isnan(shore)
    if not ok.any():
        return []
    p, z, bank, shore = p[ok], z[ok], bank[dry], shore[dry]
    lo, mid, hi = np.percentile(z, (10, 50, 90))
    if hi - lo < LEVEL:
        return [(body, float(mid))]
    x0, y0, x1, y1 = shapely.bounds(body)
    cells = {}
    for i, c in enumerate(map(tuple, (p // LENGTH).astype(int).tolist())):
        cells.setdefault(c, []).append(i)
    edge = {}
    for i, c in enumerate(map(tuple, (bank // LENGTH).astype(int).tolist())):
        edge.setdefault(c, []).append(i)
    height = {}
    for x in range(int(x0 // LENGTH), int(x1 // LENGTH) + 1):
        for y in range(int(y0 // LENGTH), int(y1 // LENGTH) + 1):
            for ring in (0, 1, 3):
                near = [(x + a, y + b) for a in range(-ring, ring + 1) for b in range(-ring, ring + 1)]
                i = [k for c in near for k in cells.get(c, ())]
                if len(i) >= 12:
                    break
            if not i:
                continue
            h = np.percentile(z[i], 25 if narrow else 50)
            if (j := [k for k in edge.get((x, y), ())]):
                h = min(h, np.percentile(shore[j], 20))
            height[x, y] = round(float(h) / STEP) * STEP
    left = np.array(sorted(height.values()))                    # a pool behind a dam is one height, whatever the day it was measured
    while len(left):
        first, last = np.searchsorted(left, left - POOL), np.searchsorted(left, left + POOL, "right")
        k = int(np.argmax(last - first))
        if last[k] - first[k] < max(8, len(left) / 2):
            break
        pool = left[first[k]:last[k]]; one = float(np.median(pool))
        height = {c: one if abs(h - one) <= LEVEL else h for c, h in height.items()}
        left = left[np.abs(left - one) > LEVEL]
    by = {}
    for (x, y), h in height.items():
        by.setdefault(round(h, 2), []).append(shapely.box(x * LENGTH, y * LENGTH, (x + 1) * LENGTH, (y + 1) * LENGTH))
    out = []
    for h, boxes in sorted(by.items()):
        for g in parts(shapely.intersection(body, shapely.union_all(boxes))):
            if g.area > 1:
                out.append((g, h))
    whole = np.array([g for g, _ in out], object); tree, high = shapely.STRtree(whole), np.array([h for _, h in out])
    for k, (g, h) in enumerate(out):
        above = [j for j in tree.query(g, "dwithin", LAP).tolist() if high[j] > h]
        if above:
            under = shapely.intersection(shapely.union_all(whole[above]), shapely.buffer(g, LAP, quad_segs=2))
            out[k] = max(parts(shapely.union_all([g, under, shapely.intersection(shapely.buffer(g, 0.05), shapely.buffer(under, 0.05))])), key=lambda p: p.area), h
    return out


def waters(found, track, survey, region, reach):
    """All water near the track: [{shape, level, sort, widthGuessed}], and what was left out."""
    shapes, tags, _ = found["water"]
    said = {}
    use = np.array([t.get("water") not in NOT and t.get("intermittent") != "yes" for t in tags], bool)
    said["water that is no river, lake or reservoir, or is dry at times"] = int((~use).sum())
    big = shapely.area(shapes) >= SMALL
    said[f"ponds under {SMALL:g} m2"] = int((use & ~big).sum())
    fresh = shapely.make_valid(shapes[use & big])
    salt = sea(found["coast"][0], region)
    dams = shapely.union_all(shapely.buffer(found["dam"][0], 3.0)) if len(found["dam"][0]) else shapely.Polygon()
    whole = shapely.union_all(fresh)
    if len(salt):
        shapely.prepare(whole)
        whole = shapely.difference(whole, shapely.union_all(salt))
    bodies = parts(shapely.difference(whole, dams))
    strips = ribbons(found["river"][0], found["river"][1], shapely.union_all([whole, *salt]))
    out = []
    todo = [(b, "water", False) for b in bodies] + [(b, "water", not known) for s, known in strips for b in parts(s)]
    todo = [t for t in todo if t[0].area >= SMALL and track.line.query(t[0], "dwithin", reach).size]
    asked = [probe(b) for b, _, _ in todo]
    ends = np.cumsum([0] + [len(v) for p, bank, _ in asked for v in (p, bank)])
    every = np.concatenate([v for p, bank, _ in asked for v in (p, bank)]) if asked else np.empty((0, 2))
    z = survey.at(every, LAND)[0]
    near = track.distance(every) < NEAR
    z[near] = np.where(np.isnan(fine := survey.at(every[near], CLOSE)[0]), z[near], fine)
    for k, ((body, sort, guess), (p, bank, narrow)) in enumerate(zip(todo, asked)):
        a, b, c = ends[2 * k:2 * k + 3]
        for g, h in surface(body, p, z[a:b], bank, z[b:c], narrow):
            out.append({"shape": g, "level": round(h, 1), "sort": sort, "guess": guess})
    for g in salt:
        out.append({"shape": g, "level": 0.0, "sort": "sea", "guess": False})
    return out, said
