"""The scenery as files a browser can load square by square, and back again. Used by scenery.py and scenery_line.py.

  index.json            the squares, what the numbers in them stand for, the credits
  ground/<x>_<y>.json   the lie of the land in a square of the grid, and the water on it
  things/<x>_<y>.json   what stands there: buildings, trees, woods and fields, roads, bridges, walls

Shapes are in schemas/scenery*.schema.json. Places are decimetres east and north of the
square's corner. Everything of one kind is a few long lists, one entry a thing, with the
corners of all of them end to end: each corner as the step from the one before.
"""

import json
from pathlib import Path

import numpy as np
import shapely

from network_pack import CELL
from scenery_ground import Land

TENTHS = 10             # steps to a metre


def steps(v):
    v = np.asarray(v, np.int64)
    return np.diff(v, prepend=0).tolist()


def back(v):
    return np.cumsum(np.array(v, np.int64))


def tenths(p, cell):
    return np.round((np.asarray(p, float) - np.array(cell) * float(CELL)) * TENTHS).astype(np.int64)


def tidy(p, closed):
    """Corners in whole decimetres, without those that fell together."""
    keep = np.ones(len(p), bool); keep[1:] = np.any(p[1:] != p[:-1], 1)
    p = p[keep]
    return p[:-1] if closed and len(p) > 1 and (p[0] == p[-1]).all() else p


def outlines(shapes, cell):
    """Polygons, or lines, as lists; and which of them were large enough to store."""
    rings, corners, points, kept = [], [], [], []
    for n, g in enumerate(shapes):
        area = shapely.get_type_id(g) == 3
        mine = [tidy(tenths(shapely.get_coordinates(r), cell), area) for r in ([g.exterior, *g.interiors] if area else [g])]
        mine = [r for k, r in enumerate(mine) if len(r) >= (3 if area else 2) or k == 0]
        if len(mine[0]) < (3 if area else 2):
            continue
        if area:                                                # the outside anticlockwise, holes the other way
            for k, r in enumerate(mine):
                turn = np.sum(r[:, 0] * np.roll(r[:, 1], -1) - np.roll(r[:, 0], -1) * r[:, 1])
                mine[k] = r[::-1] if (turn < 0) == (k == 0) else r
        kept.append(n); rings.append(len(mine)); corners += [len(r) for r in mine]; points += mine
    p = np.concatenate(points) if points else np.empty((0, 2), np.int64)
    out = {"corners": corners, "x": steps(p[:, 0]), "y": steps(p[:, 1])}
    if any(r > 1 for r in rings):
        out["rings"] = rings
    return out, np.array(kept, int)


def corners(d, cell):
    """The points of a list of shapes on the grid, and where each ring starts."""
    p = np.stack([back(d["x"]), back(d["y"])], 1) / TENTHS + np.array(cell) * float(CELL)
    return p, np.concatenate([[0], np.cumsum(np.array(d["corners"], int))]).astype(int)


def rings(d, cell):
    """The shapes back: for each, its rings (one unless it has holes) as points on the grid."""
    p, start = corners(d, cell)
    each = [p[a:b] for a, b in zip(start, start[1:])]
    if "rings" not in d:
        return [[r] for r in each]
    first = np.concatenate([[0], np.cumsum(d["rings"])]).astype(int)
    return [each[a:b] for a, b in zip(first, first[1:])]


def areas(d, cell):
    """The shapes back as polygons."""
    return [shapely.Polygon(r[0], r[1:]) for r in rings(d, cell)]


def dump(f, v):
    f.write_text(json.dumps(v, ensure_ascii=False, separators=(",", ":")) + "\n")


class Scenery:
    """The files, read back."""

    def __init__(self, folder):
        self.folder = Path(folder)
        self.index = json.loads((self.folder / "index.json").read_text())
        self.land = Land(self.tree)

    def load(self, what, cell):
        f = self.folder / what / ("%d_%d.json" % tuple(cell))
        return json.loads(f.read_text()) if f.exists() else None

    def tree(self, cell):
        g = self.load("ground", cell)
        return g and (g["tree"], g["z"])
