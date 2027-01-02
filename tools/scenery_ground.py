"""The land around the national network, from the survey tiles, and back again. Used by scenery.py and scenery_line.py.

Every square of the grid is one block of 8 by 8 cells, split into four again and again
where the survey is not flat enough for its distance from the track: 4.9 m between
heights at the rails, 1250 m at the horizon. Each place is in exactly one block, and
where a block meets a coarser one its edge follows the coarser edge, so there are no gaps.

Beside open track the ground is the network's own rail height, less the ballast; under a
bridge it is kept below the deck; above a tunnel it stays as surveyed. Under water it is
sunk, so that the water's own surface is what is seen.
"""

import hashlib, math
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import shapely

from network_pack import CELL
from track_osm import BED

SIDE = 8                # cells along a block
DEPTH = 8               # times a block can be split
N = SIDE << DEPTH       # finest cells along a square
FINE = CELL / N         # m between the finest heights
UNITS = 1 << DEPTH      # finest blocks along a square
HORIZON = 10000.0       # m from the track that the land reaches: land further off lifts the horizon by a quarter of a degree in only 6.5% of directions
NEAR = 1500.0           # m from the track within which the survey is read at 3.7 m, and beyond at 15 m
TILES = 32              # parts of a square, each side, that are read the one way or the other
FLOOR, SLANT, BEND = 0.5, 0.01, 2.5     # m a height can be out at the track, how much more per metre from it, and from where on only half as much
FORMATION = 5.5         # m either side of a track that lie level with its bed
CLEAR, STEEP = 7.0, 1.5         # from here out a cutting may rise, this much per metre
WALL = 4.5, 6.0         # ... and from here out, this much, to the bed of a higher track beside it
REACH = 40.0            # m from a track that cuttings are looked after
BESIDE = 500.0          # m from track with coarse heights within which the land is taken to be coarse too
SUNK = 1.0              # m that the ground lies under the surface of water at the track, more with distance
SEA = 0.15              # the survey reads open sea as this or less
DRY = 0.1               # land is never lower than this, so that a sheet at 0 m is the sea
LAND = (12, 11, 10)     # zoom levels, finest first
CLOSE = (14, 13, 12, 11, 10)


def allowed(d):
    """Metres that the ground may be out at a distance from the track."""
    d = np.maximum(d, 0)
    return np.minimum(FLOOR + SLANT * d, BEND + SLANT / 2 * d)


class Track:
    """Every rail in the network as points 2.5 m apart: place, height, and whether it is open (0), on a bridge (1) or in a tunnel (2)."""

    def __init__(self, net):
        p, z, kind, used, vague = [], [], [], [], []
        for piece in net.index["pieces"]:
            for s in net.piece(piece["id"]).get("sections", ()):
                at = np.linspace(0, s["s"][-1], max(2, int(math.ceil(s["s"][-1] / 2.5)) + 1))
                p.append(np.stack([np.interp(at, s["s"], s["p"][:, k]) for k in (0, 1)], 1)); z.append(np.interp(at, s["s"], s["h"]))
                k = np.zeros(len(at), np.int8)
                for v, name in ((1, "bridges"), (2, "tunnels")):
                    for a, b in s.get(name, ()):                # stored to 0.1 m: a tunnel's last point is still in it
                        k[(at > a - 0.1) & (at < b + 0.1)] = v
                kind.append(k); used.append(np.full(len(at), not s.get("unused")))
                vague.append(np.any([(at >= a) & (at <= b) for a, b in s.get("coarse", ())] or [np.zeros(len(at), bool)], 0))
        self.p, self.z, self.kind, self.used, self.vague = (np.concatenate(v) for v in (p, z, kind, used, vague))
        mine = [q[u][::20] if u[0] else q[:0] for q, u in zip(p, used)]
        self.line = shapely.STRtree([shapely.linestrings(np.concatenate([q, r[-1:]])) for q, r in zip(mine, p) if len(q)])
        self.id = hashlib.sha256(self.p[self.used].tobytes()).hexdigest()[:16]      # what is kept for one network is not for the next

    def within(self, lo, hi, reach):
        i = np.flatnonzero(((self.p > np.asarray(lo) - reach) & (self.p < np.asarray(hi) + reach)).all(1))
        return self.p[i], self.z[i], self.kind[i]

    def distance(self, q):
        """Metres from points to track that a path uses."""
        q = np.asarray(q, float).reshape(-1, 2)
        if not len(q):
            return np.empty(0)
        (i, _), d = self.line.query_nearest(shapely.points(q), return_distance=True, all_matches=False)
        out = np.empty(len(q)); out[i] = d
        return out


def squares(track, reach=HORIZON):
    """The squares of the grid that come within `reach` of track in use."""
    at = np.unique((track.p[track.used] // 500).astype(int), axis=0) * 500 + 250
    n, found = int(reach // CELL) + 1, set()
    for c in set(map(tuple, (at // CELL).astype(int).tolist())):
        found |= {(c[0] + i, c[1] + j) for i in range(-n, n + 1) for j in range(-n, n + 1)}
    return sorted(c for c in found if shapely.STRtree.query(track.line, shapely.box(c[0] * CELL, c[1] * CELL, (c[0] + 1) * CELL, (c[1] + 1) * CELL), "dwithin", reach).size)


def gather(survey, track, cells, unproject):
    """Every tile that reading these squares will ask for, downloaded first where it is missing: a forked process on macOS cannot."""
    part = CELL / TILES
    lo = np.array(cells) * float(CELL)
    mid = np.concatenate([lattice(v + part / 2, v + CELL - part / 2, part).reshape(-1, 2) for v in lo])
    for zoom, size, corner in ((12, CELL, lo), (14, part, mid[track.distance(mid) < NEAR + part] - part / 2)):
        ring = lattice((0, 0), (size, size), size / 4).reshape(-1, 2)
        lat, lon = unproject((corner[:, None] + ring).reshape(-1, 2))
        x, y = (lon + 180) / 360 * 2 ** zoom, (1 - np.arcsinh(np.tan(np.radians(lat))) / math.pi) / 2 * 2 ** zoom
        x, y = (np.floor(np.stack([v.reshape(len(corner), -1).min(1) - 0.01, v.reshape(len(corner), -1).max(1) + 0.01])).astype(int) for v in (x, y))
        keys = {(a, b) for x0, x1, y0, y1 in zip(*x.tolist(), *y.tolist()) for a in range(x0, x1 + 1) for b in range(y0, y1 + 1)}
        while keys and zoom >= LAND[-1]:
            missing = sorted(k for k in keys if not (survey.cache / ("%d_%d_%d.webp" % (zoom, *k))).exists())
            with ThreadPoolExecutor(4) as pool:
                got = list(pool.map(lambda k: survey.tile((zoom, *k)) is not None, missing))
            keys, zoom = {(a // 2, b // 2) for (a, b), ok in zip(missing, got) if not ok}, zoom - 1


def lattice(a, b, step):
    """Points of a grid with its corner at (0, 0), from a up to and with b."""
    x, y = (np.arange(a[k], b[k] + step / 2, step) for k in (0, 1))
    return np.stack(np.meshgrid(x, y), -1)


def spread(z, times):
    """A grid of heights with `times` as many cells, the new ones in between."""
    at = np.arange((z.shape[0] - 1) * times + 1) / times
    i = np.minimum(at.astype(int), z.shape[0] - 2); f = (at - i).astype(np.float32)
    rows = z[i] * (1 - f[:, None]) + z[i + 1] * f[:, None]
    return rows[:, i] * (1 - f) + rows[:, i + 1] * f


def sink(p, z, far, water, region):
    """Ground under water taken down out of sight of its surface, and all other ground kept above the sea. `far` is each point's distance from the track."""
    wet, deep = np.zeros(len(p), bool), SUNK + SLANT * far
    for g, level in water:
        a, b, c, d = shapely.bounds(g)
        i = np.flatnonzero((p[:, 0] >= a) & (p[:, 0] <= c) & (p[:, 1] >= b) & (p[:, 1] <= d))
        if len(i):
            shapely.prepare(g)
            i = i[shapely.contains_xy(g, p[i])]
            z[i] = np.minimum(z[i], level - deep[i]) if level > 0 else -3 * deep[i]
            wet[i] = True
    beyond = ~wet & (z <= SEA)                                  # past the edge of the map only the survey says where the sea is
    if beyond.any() and region is not None:
        i = np.flatnonzero(beyond)
        beyond[i] = ~shapely.contains_xy(region, p[i])
    z[beyond] = -3 * deep[beyond]
    dry = ~wet & ~beyond
    z[dry] = np.maximum(z[dry], DRY)
    return z


def read(survey, track, cell, water=(), region=None, zooms=(LAND, CLOSE)):
    """The survey over one square on the finest grid, read at the first of these zoom levels and close to the track at the second, which parts of it were read close up, and which owe their height to the coarse model."""
    lo = np.array(cell) * float(CELL)
    part, k = CELL / TILES, N // TILES
    mid = lattice(lo - part / 2, lo + CELL + part / 2, part)
    close = (track.distance(mid.reshape(-1, 2)).reshape(TILES + 2, TILES + 2) - part * 0.71) < NEAR        # the parts just outside too: an edge belongs to both
    far = spread(track.distance(lattice(lo, lo + CELL, part).reshape(-1, 2)).reshape(TILES + 1, -1).astype(np.float32), k)
    q = lattice(lo, lo + CELL, part / 8).reshape(-1, 2)
    z = sink(q, np.nan_to_num(survey.at(q, zooms[0])[0], nan=0.0), far[::k // 8, ::k // 8].reshape(-1), water, region)
    z = spread(z.reshape(TILES * 8 + 1, -1).astype(np.float32), k // 8)
    vague = np.zeros((TILES, TILES), bool)
    want = np.zeros((N + 1, N + 1), bool)
    for r, c in np.argwhere(close):
        want[max(0, (r - 1) * k):r * k + 1, max(0, (c - 1) * k):c * k + 1] = True
    if want.any():
        i = np.argwhere(want)
        q = lo + i[:, ::-1] * FINE
        near, _ = survey.at(q, zooms[1])
        z[want] = sink(q, np.where(np.isnan(near), z[want], near), far[want], water, region)
        i = np.flatnonzero(((track.p > lo - BESIDE) & (track.p < lo + CELL + BESIDE)).all(1))[::8]
        if track.vague[i].any():
            for r, c in np.argwhere(close[1:-1, 1:-1]):
                d = np.hypot(*(track.p[i] - lo - (np.array([c, r]) + 0.5) * part).T)
                vague[r, c] = d.min() < BESIDE and track.vague[i[d.argmin()]]
    return z, close[1:-1, 1:-1], vague


def around(p, lo, reach):
    """The part of a square's grid within `reach` of a point: two slices, or None."""
    a = np.maximum(np.ceil((p - lo - reach) / FINE).astype(int), 0)
    b = np.minimum(np.floor((p - lo + reach) / FINE).astype(int), N) + 1
    return None if (a >= b).any() else (slice(a[1], b[1]), slice(a[0], b[0]))


def bed(z, cell, track, platforms=()):
    """Make the ground agree with the tracks, and keep it out of platforms. `platforms` are [(outline, height of the top)]."""
    lo = np.array(cell) * float(CELL)
    p, h, kind = track.within(lo, lo + CELL, REACH + 5)
    near = [np.full(z.shape, np.inf, np.float32) for _ in range(3)]         # distance to open track, bridge, tunnel
    level, (most, wall) = np.zeros(z.shape, np.float32), np.full((2, *z.shape), np.inf, np.float32)
    x, y = lo[0] + np.arange(N + 1) * FINE, lo[1] + np.arange(N + 1) * FINE
    for q, rail, k in zip(p, h, kind.tolist()):
        w = around(q, lo, REACH)
        if w is None:
            continue
        d = np.hypot(x[w[1]] - q[0], (y[w[0]] - q[1])[:, None]).astype(np.float32)
        closer = d < near[k][w]
        near[k][w][closer] = d[closer]
        if k == 2:
            continue
        if k == 0:
            level[w][closer] = rail - BED
            np.minimum(wall[w], rail - BED + np.maximum(d - WALL[0], 0) * WALL[1], out=wall[w])
        np.minimum(most[w], rail - BED + np.maximum(d - CLEAR, 0) * STEEP, out=most[w])
    out = np.minimum(z, most)
    for outline, top in platforms:
        a, b = outline.min(0) - lo - 4, outline.max(0) - lo + 4
        i, j = np.maximum(np.ceil(a / FINE).astype(int), 0), np.minimum(np.floor(b / FINE).astype(int), N) + 1
        if (i < j).all():
            w = slice(i[1], j[1]), slice(i[0], j[0])
            on = shapely.dwithin(shapely.points(*np.meshgrid(x[w[1]], y[w[0]])), shapely.polygons(outline), 4.0)
            out[w][on] = np.minimum(out[w][on], top - 0.9 - BED)
    out = np.where((near[0] < FORMATION) & (near[0] <= near[1]), np.minimum(level, wall), out)
    return np.where((near[2] < near[0]) & (near[2] < near[1]), z, out), np.minimum(near[0], near[1]) < FORMATION


def split(z, track, cell, close, keep):
    """Which blocks to split: {depth: grid of True where a block of that depth is split}, and the depth of the block at every finest block."""
    lo = np.array(cell) * float(CELL)
    unit = FINE * SIDE
    mid = lattice(lo + unit / 2, lo + CELL - unit / 2, unit).reshape(-1, 2)
    d = track.distance(mid).reshape(UNITS, UNITS) - unit * 0.71
    rail = np.zeros((UNITS, UNITS), bool)                       # blocks that touch a track's bed are as fine as can be
    for r, c in np.argwhere(keep):
        rail[max(0, (r - 1) // SIDE):r // SIDE + 1, max(0, (c - 1) // SIDE):c // SIDE + 1] = True
    fold = lambda v, k, f: f(f(v.reshape(v.shape[0] // k, k, -1), 1).reshape(v.shape[0] // k, -1, k), 2)
    must, out = rail, {}
    for depth in range(DEPTH - 1, -1, -1):
        size, step = UNITS >> depth, 1 << (DEPTH - depth)
        off = np.abs(z - spread(z[::step, ::step], step))
        worst = off[:-1, :-1].copy()
        for e in (off[1:, :-1], off[:-1, 1:], off[1:, 1:]):
            np.maximum(worst, e, out=worst)
        worst = fold(worst, size * SIDE, np.max)
        nearest = fold(d, size, np.min)
        must = fold(must, 2, np.any) | (worst > allowed(nearest))
        if depth >= 5:                                          # finer than what was read is only made up
            must &= np.repeat(np.repeat(close, UNITS // TILES, 0), UNITS // TILES, 1).reshape(1 << depth, size, 1 << depth, size).any((1, 3))
        out[depth] = must
    level = np.zeros((UNITS, UNITS), np.int8)
    open_ = np.ones((1, 1), bool)
    for depth in range(DEPTH):
        out[depth] = out[depth] & open_
        open_ = np.repeat(np.repeat(out[depth], 2, 0), 2, 1)
        size = UNITS >> (depth + 1)
        level += np.repeat(np.repeat(open_, size, 0), size, 1)
    return out, level


def join(z, level, beside):
    """Lay every block's edge along the coarser block it meets. `beside` holds the depths just outside the square: south, north, west, east."""
    wide = np.full((UNITS + 2, UNITS + 2), DEPTH, np.int8)
    wide[1:-1, 1:-1] = level
    wide[0, 1:-1], wide[-1, 1:-1], wide[1:-1, 0], wide[1:-1, -1] = beside
    line = np.arange(N + 1)
    for coarse in range(DEPTH):                                 # from the coarsest up: a finer edge follows one that is settled
        step = 1 << (DEPTH - coarse)
        for turn in (False, True):
            v, w = (z.T, wide.T) if turn else (z, wide)
            a, b = w[:-1, 1:-1], w[1:, 1:-1]                    # depths below and above every line of blocks
            for r in np.flatnonzero(((np.minimum(a, b) == coarse) & (a != b)).any(1)):
                on = (np.minimum(a[r], b[r]) == coarse) & (a[r] != b[r])
                at = np.zeros(N + 1, bool)
                for c in range(SIDE):
                    at[np.flatnonzero(on) * SIDE + c] = True
                at &= line % step != 0
                row = v[r * SIDE]
                row[at] = np.interp(line[at], line[::step], row[::step])
    return z


def store(z, level, vague):
    """A square as it is written: the splits, block by block, and heights in decimetres as small steps."""
    tree, blocks, coarse = [], [], []
    z = np.round(z * 10).astype(np.int64)
    split_ = {}
    for depth in range(DEPTH + 1):
        size = UNITS >> depth
        split_[depth] = level[::size, ::size] > depth

    def walk(depth, r, c):
        if depth < DEPTH and split_[depth][r, c]:
            tree.append("1")
            for i, j in ((0, 0), (0, 1), (1, 0), (1, 1)):
                walk(depth + 1, 2 * r + i, 2 * c + j)
            return
        tree.append("0" if depth < DEPTH else "")
        step, size = 1 << (DEPTH - depth), N >> depth
        if depth >= 5 and vague[r * TILES >> depth, c * TILES >> depth]:
            coarse.append(len(blocks))
        blocks.append(z[r * size:(r + 1) * size + 1:step, c * size:(c + 1) * size + 1:step])

    walk(0, 0, 0)
    b = np.stack(blocks)
    first = b[:, 0, 0]
    d = b - np.pad(b, ((0, 0), (1, 0), (0, 0)))[:, :-1]         # from the row before, and then from the column before
    d = d - np.pad(d, ((0, 0), (0, 0), (1, 0)))[:, :, :-1]
    d[:, 0, 0] = np.diff(first, prepend=0)
    return "".join(tree), d.reshape(-1).tolist(), coarse


def leaves(tree):
    """The blocks a tree stands for, in the order their heights are stored: [(depth, row, column)]."""
    out, at = [], 0

    def walk(depth, r, c):
        nonlocal at
        if depth < DEPTH:
            at += 1
            if tree[at - 1] == "1":
                for i, j in ((0, 0), (0, 1), (1, 0), (1, 1)):
                    walk(depth + 1, 2 * r + i, 2 * c + j)
                return
        out.append((depth, r, c))

    walk(0, 0, 0)
    return np.array(out)


def heights(z):
    """The heights of every block in metres, [block, row, column], from the small steps."""
    d = np.array(z, np.int64).reshape(-1, SIDE + 1, SIDE + 1)
    first = np.cumsum(d[:, 0, 0]); d[:, 0, 0] = first
    d[:, 0] = np.cumsum(d[:, 0], 1)
    d[:, 1:] = np.cumsum(d[:, 1:], 2)
    return np.cumsum(d, 1) / 10


class Land:
    """The packed ground, read back: heights anywhere, as the blocks draw them. `load(cell)` gives a square's stored tree and heights, or None."""

    def __init__(self, load):
        self.load, self.squares = load, {}

    def square(self, cell):
        if cell not in self.squares:
            got = self.load(cell)
            if got:
                at = leaves(got[0])
                index = np.zeros((UNITS, UNITS), np.int32)
                for i, (depth, r, c) in enumerate(at.tolist()):
                    size = UNITS >> depth
                    index[r * size:(r + 1) * size, c * size:(c + 1) * size] = i
                got = index, at, heights(got[1]).astype(np.float32)
            self.squares[cell] = got
        return self.squares[cell]

    def at(self, p):
        """Heights under points; nan off the edge of what there is."""
        p = np.asarray(p, float).reshape(-1, 2)
        out, cells = np.full(len(p), np.nan), np.floor(p / CELL).astype(int)
        code = cells[:, 0] * 100000 + cells[:, 1]
        for i in [np.flatnonzero(code == c) for c in np.unique(code)]:
            cell = cells[i[0]]
            got = self.square(tuple(cell.tolist()))
            if got is None:
                continue
            index, at, z = got
            q = (p[i] - cell * float(CELL)) / FINE
            u = np.minimum((q // SIDE).astype(int), UNITS - 1)
            k = index[u[:, 1], u[:, 0]]
            depth, r, c = at[k].T
            step = (1 << (DEPTH - depth)).astype(float)
            x, y = q[:, 0] / step - c * SIDE, q[:, 1] / step - r * SIDE
            a, b = np.clip(x.astype(int), 0, SIDE - 1), np.clip(y.astype(int), 0, SIDE - 1); x, y = x - a, y - b
            out[i] = (z[k, b, a] * (1 - x) + z[k, b, a + 1] * x) * (1 - y) + (z[k, b + 1, a] * (1 - x) + z[k, b + 1, a + 1] * x) * y
        return out
