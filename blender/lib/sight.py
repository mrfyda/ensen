"""Finds out by lines of sight where light gets into a cab and what stands in its way there, for one that does not say so itself.

All in metres from the Driver's eye: x right, y up, z back.
"""
import copy
import functools

import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import delaunay_2d_cdt

GRID = 1.5                                                 # degrees between two lines of sight
SMALLEST = 0.02                                            # square metres: an opening below that is a gap, and no window


def tree_of(triangles):
    return BVHTree.FromPolygons(triangles.reshape(-1, 3).tolist(), np.arange(len(triangles) * 3).reshape(-1, 3).tolist())


def _reach(tree, at, ways):
    """How far each line of sight gets."""
    o = Vector(at)
    return np.array([np.inf if t is None else t for t in (tree.ray_cast(o, Vector(w), 30.0)[3] for w in ways)])


def heads(tree, eye=(0, 0, 0), n=24, seed=3):
    """Places round the Driver's eye that it could move to."""
    rng, out = np.random.default_rng(seed), [np.asarray(eye, float)]
    while len(out) < n:
        way = rng.uniform((-0.5, -0.12, -0.3), (0.5, 0.25, 0.3))
        if _reach(tree, eye, [way / np.linalg.norm(way)])[0] > np.linalg.norm(way) + 0.08:
            out.append(out[0] + way)
    return out


def windows(tree, whole, places):
    """The openings seen from these places, as (middle, half its width, half its height, how round) whose width by its height faces the cab, the gaps, and what is seen of the walls.

    `tree` has the walls alone, `whole` also what is small or bears a picture and may close a hole in a desk.
    """
    yaw, pitch = np.radians(np.arange(-180, 180, GRID)), np.radians(np.arange(-60, 76, GRID))
    a, b = np.meshgrid(yaw, pitch)
    ways = np.stack([-np.sin(a) * np.cos(b), np.sin(b), -np.cos(a) * np.cos(b)], -1)
    solid = np.cos(b) * np.radians(GRID) ** 2
    reach = [_reach(tree, at, ways.reshape(-1, 3)).reshape(a.shape) for at in places]
    sky = [np.isinf(far) for far in reach]
    bare = [free.copy() for free in sky]
    for at, free in zip(places, bare):
        free[free] = np.isinf(_reach(whole, at, ways[free]))
    left, tried, rims = [free.copy() for free in sky], [np.zeros_like(free) for free in sky], []
    for at, far, free in zip(places, reach, sky):
        rim = _beside(free) & ~free
        rims.append(at + ways[rim] * far[rim][:, None])
    rims, found, gaps = np.concatenate(rims), [], []
    much = lambda cells: sum((c * solid).sum() for c in cells)
    patches = [None] * len(places)
    # Patch of sky after patch, the largest first: what is seen round it lies in the wall that the opening is in.
    while True:
        for k, (free, old) in enumerate(zip(left, tried)):
            patches[k] = patches[k] or _largest(free & ~old, solid)
        k = max(range(len(places)), key=lambda k: patches[k][0])
        size, patch = patches[k]
        if size < SEEN or len(gaps) > 60:
            break
        tried[k] |= patch
        patches[k] = None
        ring = _beside(patch, 2) & np.isfinite(reach[k])
        wall = _wall(places[k] + ways[ring] * reach[k][ring][:, None], places[k])
        for near in (0.1, 0.05):
            if wall is not None:
                about = _about(rims, wall, places[k], ways[patch])
                wall = _wall(about[np.abs(about @ wall[0] - wall[1]) < near], places[k])
        if wall is None:
            continue
        n, d = wall
        # As far out as what is seen round it goes: all of that is to get its light.
        off = _about(rims, wall, places[k], ways[patch]) @ n - d
        off = off[np.abs(off) < 0.3]
        if not len(off):
            continue
        d += float(np.percentile(off, 1)) - 0.005
        x = np.cross((0, 1, 0), n); x /= np.linalg.norm(x)
        y = np.cross(n, x)
        on = _met(places[k], ways[patch], n, d) @ np.stack([x, y], 1)
        lo, hi = np.percentile(on, 0.5, 0), np.percentile(on, 99.5, 0)
        if (hi - lo).max() > 4:                            # by a way that hardly leaves the wall
            continue
        middle, size, r, clear = _straight(tree, places, n, x, y, n * d, (hi + lo) / 2, (hi - lo) / 2)
        at = n * d + x * middle[0] + y * middle[1]

        def through(more):
            t = [(d - p @ n) / np.minimum(ways @ n, -1e-3) for p in places]
            on = [p + ways * far[..., None] - at for p, far in zip(places, t)]
            return [(ways @ n < -1e-3) & (far > 0) & (np.abs(p @ x) < size[0] + more) & (np.abs(p @ y) < size[1] + more) for p, far in zip(on, t)]
        mine = through(0)
        new = much([m & c for m, c in zip(mine, left)]) / max(much([m & c for m, c in zip(mine, sky)]), 1e-9)
        seen = np.mean([much([m & c]) > SEEN / 4 for m, c in zip(mine, left)])
        # Past a window something else is met: what stands before that hid some of it.
        past = any((at - a) @ (m := np.cross(x_, y_) / np.linalg.norm(np.cross(x_, y_))) < -0.03 and all(abs((at + (places[0] - at) * ((a - at) @ m) / ((places[0] - at) @ m) - a) @ v) < v @ v + 0.25 * np.linalg.norm(v) for v in (x_, y_)) for a, x_, y_, _ in found)
        shut = much([m & c for m, c in zip(mine, bare)]) < 0.3 * much([m & c for m, c in zip(mine, sky)])
        if 4 * size.prod() < SMALLEST or size.min() < 0.04 or clear < 0.6 or new < 0.4 or seen < 0.4 or past or shut:
            gaps.append((int(patch.sum()), at))
            for old, m in zip(tried, mine):
                old |= m
            patches = [None] * len(places)
            continue
        found.append((at, x * size[0], y * size[1], r))
        for c, m in zip(left, through(0.04)):
            c &= ~m
        patches = [None] * len(places)
    fit = _Fit(places, ways, solid, reach, sky, bare)
    found = fit.better(found, rims)
    print(f"  {100 * fit.missed:.1f} % of the sky seen is in none of the windows, and {100 * fit.wall:.1f} % as much wall is in them")
    return found, gaps, _Fit(places, ways, solid, reach, sky, bare, [np.ones_like(free) for free in sky]).walls(found)


class _Fit:
    """Shifts, leans and sizes windows until as much of the sky as may be is seen through them, and no wall: from all places, and as the game's shader sees it (wayOut in cab-rays.ts)."""

    def __init__(self, places, ways, solid, reach, sky, bare, cells=None):
        """Only the cells of the view near the sky count, or these."""
        cells = cells or [_beside(free, 6) for free in sky]
        self.at = np.concatenate([np.tile(p, (c.sum(), 1)) for p, c in zip(places, cells)])
        self.way = np.concatenate([ways[c] for c in cells])
        self.much = np.concatenate([solid[c] for c in cells])
        self.far = np.concatenate([far[c] for far, c in zip(reach, cells)])
        self.sky, free = (np.concatenate([f[c] for f, c in zip(v, cells)]) for v in (sky, bare))
        self.much = self.much / (self.much * free).sum() * np.where(self.sky & ~free, 0, 1)
        self.missed = self.wall = 0.0

    def _through(self, w):
        """How far it is to a window's wall, how far past its edge, and whether it is met inside."""
        at, x, y, r = w
        a, b = np.linalg.norm(x), np.linalg.norm(y)
        n = np.cross(x / a, y / b)
        down = self.way @ n
        with np.errstate(divide="ignore", invalid="ignore"):
            t = np.where(down < -0.004, ((at @ n) - self.at @ n) / down, np.inf)
        t[~(t > 0)] = np.inf
        on = self.at + self.way * np.where(np.isfinite(t), t, 0)[:, None] - at
        e = np.abs(np.stack([on @ x / a, on @ y / b], 1)) - (a, b)
        return t, e.max(1), np.linalg.norm(np.maximum(e + r, 0), axis=1) + np.minimum((e + r).max(1), 0) < r

    @staticmethod
    def _first(one, two):
        """What is met first of two walls, and of two windows in one wall the nearer."""
        better = (two[0] < one[0] - 1e-3) | (two[0] <= one[0] + 1e-3) & (two[1] < one[1])
        return tuple(np.where(better, b, a) for a, b in zip(one, two))

    def _cost(self, met):
        near, _, inside = met
        open_ = inside & np.isfinite(near)
        # What stands in the cab, before the wall, hides both.
        wall = ~self.sky & (self.far > near - 0.06)
        self.missed, self.wall = (self.much * (self.sky & ~open_)).sum(), (self.much * (wall & open_)).sum()
        return self.missed + self.wall

    def _all(self, some):
        return functools.reduce(self._first, [self._through(w) for w in some])

    def walls(self, some):
        """Where the lines of sight end in the cab, and not beyond a window."""
        near, _, inside = self._all(some)
        here = ~self.sky & ~(inside & (self.far > near))
        return self.at[here] + self.way[here] * self.far[here][:, None]

    def settle(self, some, free=range(8), steps=range(5), only=None):
        """One window after another, one of its measures after another, by ever smaller steps."""
        some, whole = list(some), self
        for k in steps:
            # A few of the lines of sight will do for the large steps.
            self, fine = whole._some(max(1, 8 >> k)), 0.5 ** k
            cost = self._cost(self._all(some))
            for _ in range(4):
                before = cost
                for j in range(len(some)) if only is None else [only]:
                    rest = self._all(some[:j] + some[j + 1:]) if len(some) > 1 else None
                    for what in free:
                        for way in (1, -1):
                            while (one := _moved(some[j], what, way * fine)) is not None:
                                met = self._through(one)
                                new = self._cost(self._first(rest, met) if rest else met)
                                if new > cost - 2e-5:
                                    break
                                some[j], cost = one, new
                if before - cost < 3e-4:
                    break
        return some, whole._cost(whole._all(some))

    def _some(self, every):
        """The same with but one in so many lines of sight."""
        if every == 1:
            return self
        few = copy.copy(self)
        for name in ("at", "way", "much", "far", "sky"):
            setattr(few, name, getattr(self, name)[::every])
        few.much = few.much * (self.much.sum() / few.much.sum())
        return few

    def better(self, found, rims):
        some, cost = self.settle(found)
        for _ in range(MOST):
            own = [self._own(some, j) for j in range(len(some))]
            j = int(np.argmax(own))
            if own[j] < AMISS:
                break
            # Its wall may have been taken wrongly, or it is a bent screen: several panes side by side.
            tries = [self.settle(some[:j] + [w] + some[j + 1:], steps=range(2), only=j) for w in _turned(some[j])]
            tries = [self.settle(min(tries, key=lambda v: v[1])[0], steps=range(1, 5))]
            if len(some) < MOST:
                tries.append(self.settle(some[:j] + _halves(some[j]) + some[j + 1:]))
            if min(c for _, c in tries) > cost - AMISS / 3:
                break
            some, cost = min(tries, key=lambda v: v[1])
        for j in reversed(range(len(some))):
            if len(some) > 1 and self._cost(self._all(some[:j] + some[j + 1:])) < cost + AMISS / 3:
                del some[j]
        # As far out as what is seen round them goes: all of that is to get its light.
        out = []
        for at, x, y, r in some:
            n = np.cross(x, y) / np.linalg.norm(np.cross(x, y))
            p = rims - at
            off = (p @ n)[(np.abs(p @ x) < x @ x + 0.1 * np.linalg.norm(x)) & (np.abs(p @ y) < y @ y + 0.1 * np.linalg.norm(y)) & (np.abs(p @ n) < 0.1)]
            by = 1 + max(0.0, 0.005 - float(np.percentile(off, 1)) if len(off) else 0.0) / max(0.2, -at @ n)
            out.append((at * by, x * by, y * by, r))
        return self.settle(out, range(2, 7), range(2, 5))[0]

    def _own(self, some, j):
        """How much of what is amiss lies about this window."""
        t, past, _ = self._through(some[j])
        near, _, inside = self._all(some)
        open_ = inside & np.isfinite(near)
        wrong = self.much * np.where(self.sky, ~open_, open_ & (self.far > near - 0.06))
        return wrong[np.isfinite(t) & (past < 0.3 * min(np.linalg.norm(some[j][1]), np.linalg.norm(some[j][2])) + 0.05)].sum()


MOST, AMISS = 8, 0.015                                     # windows; and from what share of the sky on one is looked at again


def _halves(w):
    """A window as two side by side, which lap over each other so that no line shows between them."""
    at, x, y, r = w
    lap = 0.02 * x / np.linalg.norm(x)
    return [(at + s * (x / 2 - lap / 2), x / 2 + lap / 2, y, min(r, 0.02)) for s in (-1, 1)]


def _turned(w):
    """A window in other walls that it may be seen in as well, nearer or further off."""
    at, x, y, r = w
    out = []
    for angle in (-0.9, -0.6, -0.3, 0.3, 0.6, 0.9):
        c, s = np.cos(angle), np.sin(angle)
        turn = lambda p: np.array((c * p[0] + s * p[2], p[1], c * p[2] - s * p[0]))
        out += [(at * k, turn(x) * k, turn(y) * k, r * k) for k in (0.6, 0.8, 1.0)]
    return out


def _moved(w, what, by):
    """A window with one of its measures changed: its turn, its lean, how far out, its place across and up, its width, its height, how round it is."""
    at, x, y, r = w
    a, b = np.linalg.norm(x), np.linalg.norm(y)
    u, v = x / a, y / b
    if what < 2:
        axis, angle = (np.array((0.0, 1, 0)), 0.14 * by) if what == 0 else (u, 0.14 * by)
        turn = lambda p: p * np.cos(angle) + np.cross(axis, p) * np.sin(angle) + axis * (axis @ p) * (1 - np.cos(angle))
        x, y = turn(x), turn(y)
        n = np.cross(x, y) / (a * b)
        return (at, x, y, r) if abs(n[1]) < 0.75 else None
    if what < 5:
        return at + 0.04 * by * (np.cross(u, v), u, v)[what - 2], x, y, r
    if what == 7:
        r += 0.03 * by
        return (at, x, y, r) if 0.005 <= r <= 0.9 * min(a, b) else None
    size = [a, b]
    size[what - 5] += 0.03 * by
    return (at, u * size[0], v * size[1], min(r, 0.9 * min(size))) if min(size) > 0.05 else None


SEEN = 0.012                                               # of a sphere's 12.6: what of the sky an opening shows at the least


def _beside(cells, wide=1):
    """These cells of the view all round and those next to them."""
    for _ in range(wide):
        grown = cells | np.roll(cells, 1, 1) | np.roll(cells, -1, 1)
        grown[1:] |= cells[:-1]; grown[:-1] |= cells[1:]
        cells = grown
    return cells


def _largest(cells, solid):
    """How much of the view the largest patch of cells is that hang together, and the patch."""
    runs, into, above = [], [], []
    def root(i):
        while into[i] != i:
            i = into[i]
        return i
    for row, line in enumerate(cells):
        ends = np.flatnonzero(np.diff(np.r_[0, line.astype(int), 0])).reshape(-1, 2)
        here = range(len(runs), len(runs) + len(ends))
        runs += [(row, a, b) for a, b in ends]; into += here
        for i in here:
            for j in above:
                if runs[i][1] < runs[j][2] and runs[j][1] < runs[i][2]:
                    into[root(i)] = root(j)
        if len(ends) > 1 and line[0] and line[-1]:
            into[root(here[0])] = root(here[-1])
        above = here
    size = {}
    for i, (row, a, b) in enumerate(runs):
        size[root(i)] = size.get(root(i), 0) + solid[row, a:b].sum()
    patch = np.zeros_like(cells)
    if not size:
        return 0.0, patch
    best = max(size, key=size.get)
    for i, (row, a, b) in enumerate(runs):
        patch[row, a:b] |= root(i) == best
    return size[best], patch


def _about(points, wall, at, ways, beside=0.1):
    """Those of the points that lie round where these ways go through a wall."""
    n, d = wall
    x = np.cross((0, 1, 0), n); x /= np.linalg.norm(x)
    axes = np.stack([x, np.cross(n, x)], 1)
    on, p = _met(at, ways, n, d) @ axes, points @ axes
    if not len(on):
        return points[:0]
    return points[((p > np.percentile(on, 1, 0) - beside) & (p < np.percentile(on, 99, 0) + beside)).all(1)]


def _met(at, ways, n, d):
    """Where these ways go through a wall."""
    down = ways @ n
    some = down < -1e-3
    t = (d - at @ n) / down[some]
    return (at + ways[some] * t[:, None])[t > 0]


def _wall(points, inside, near=0.02):
    """The upright or leaning plane that most of these points lie in, as its normal into the cab and how far off it is."""
    if len(points) < 12:
        return None
    points = points[np.random.default_rng(1).permutation(len(points))[:4000]]
    rng, best = np.random.default_rng(1), (0, None, None)
    for _ in range(1000):
        p, q, r = points[rng.choice(len(points), 3, False)]
        n = np.cross(q - p, r - p)
        if np.linalg.norm(n) < 0.01:
            continue
        n /= np.linalg.norm(n)
        d = n @ p
        if n @ inside < d:
            n = -n
        # None leans out over the track.
        if not -0.6 < n[1] < 0.08:
            continue
        # Most stand square across or along the train, and many upright.
        flat = np.array([n[0], 0, n[2]]) / np.hypot(n[0], n[2])
        square = np.abs(flat).max() > np.cos(np.radians(12))
        if square:
            flat = (np.abs(flat) > 0.5) * np.sign(flat)
            n = flat if abs(n[1]) < 0.12 else flat * np.sqrt(1 - n[1] ** 2) + (0, n[1], 0)
        d = n @ (p + q + r) / 3
        score = (np.abs(points @ n - d) < near).sum() * (1.35 if square else 1)
        if score > best[0]:
            best = (score, n, d)
    score, n, d = best
    if n is None:
        return None
    d = np.median((points @ n)[np.abs(points @ n - d) < near])
    return (n, d) if n @ inside > d else (-n, -d)


STEP = 0.01


def _straight(tree, places, n, x, y, foot, middle, size, more=0.35, deep=0.15):
    """An opening found at a slant, as it is seen square on from close before it: its middle, half its size, how round its corners are, and how much of it is open."""
    us, vs = (np.arange(m - s - more, m + s + more, STEP) for m, s in zip(middle, size))
    out = Vector(-n)

    def open_(at):
        # And inside the cab: past its walls all is open.
        return tree.ray_cast(Vector(at), out, deep + 0.05)[0] is None and any(tree.ray_cast(p, Vector(at) - p, (Vector(at) - p).length)[0] is None for p in heads)
    heads = [Vector(p) for p in places]
    free = np.array([[open_(foot + x * u + y * v + n * deep) for v in vs] for u in us])
    # What is open belongs to it as far as it hangs together.
    mine, stack = np.zeros_like(free), [tuple(v) for v in np.argwhere(free) if abs(us[v[0]] - middle[0]) < size[0] / 2 and abs(vs[v[1]] - middle[1]) < size[1] / 2]
    if not stack:
        return middle, size, 0.005, 0.0
    while stack:
        i, j = stack.pop()
        if 0 <= i < len(us) and 0 <= j < len(vs) and free[i, j] and not mine[i, j]:
            mine[i, j] = True
            stack += [(i + 1, j), (i - 1, j), (i, j + 1), (i, j - 1)]
    ends = []
    for along, count in ((us, mine.sum(1)), (vs, mine.sum(0))):
        good = np.flatnonzero(count > 0.5 * count.max())
        ends.append((along[good[0]] - STEP / 2, along[good[-1]] + STEP / 2))
    (u0, u1), (v0, v1) = ends
    size = np.array([u1 - u0, v1 - v0]) / 2
    inside = mine[(us > u0) & (us < u1)][:, (vs > v0) & (vs < v1)]
    return np.array([u0 + u1, v0 + v1]) / 2, size, float(np.clip(np.sqrt((~inside).sum() * STEP ** 2 / 0.8584), 0.005, min(0.14, 0.6 * size.min()))), float(inside.mean())


BEHIND = 0.03


def shell(windows, box, walls):
    """Flat sheets that close a cab all round but for its windows, behind all that is seen of its walls: triangles. Those overlap at their ends, and what of them is outside would throw daylight into the corners."""
    lo, hi = box[0] - 0.002, box[1] + 0.002
    facing = [np.cross(x, y) / np.linalg.norm(np.cross(x, y)) for _, x, y, _ in windows]
    # On a side with a window the sheet lies behind the window, and clear of the wall round it.
    planes = [(np.eye(3)[k] * s, s * (lo if s > 0 else hi)[k], []) for k in range(3) for s in (1, -1) if all(n[k] * s < 0.8 for n in facing)]
    for (at, x, y, _), n in zip(windows, facing):
        off = min(at @ n - BEHIND, float((walls @ n).min()) - 0.005)
        same = next((i for i, (m, d, _) in enumerate(planes) if m @ n > 0.99 and abs(d - off) < 0.1), None)
        if same is None:
            planes.append((n, off, []))
        else:
            planes[same] = (planes[same][0], min(planes[same][1], off), [])
    # Windows of one wall hardly lie in one plane: a sheet has a hole for each that is behind it, too.
    for m, d, holes in planes:
        for (at, x, y, _), n in zip(windows, facing):
            if m @ n > 0.7:
                onto = lambda v, off: v - n * ((v @ m - off) / (n @ m))
                holes.append((onto(at, d), *(onto(v * (1 + (0.01 + 1.5 * (at @ m - d)) / np.linalg.norm(v)), 0) for v in (x, y))))
    out = []
    for i, (n, d, holes) in enumerate(planes):
        u = np.cross((0, 1, 0) if abs(n[1]) < 0.9 else (0, 0, 1), n); u /= np.linalg.norm(u)
        v = np.cross(n, u)
        face = [n * d + 9 * (a * u + b * v) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        for j, (m, e, _) in enumerate(planes):
            if j == i or not face:
                continue
            side, cut = [p @ m - e for p in face], []
            for p, q, a, b in zip(face, face[1:] + face[:1], side, side[1:] + side[:1]):
                if a >= 0:
                    cut.append(p)
                if (a >= 0) != (b >= 0):
                    cut.append(p + (q - p) * a / (a - b))
            face = cut
        if len(face) < 3:
            continue
        rings = [face] + [[at + a * x + b * y for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))] for at, x, y in holes]
        flat, edges = [], []
        for ring in rings:
            edges += [(len(flat) + k, len(flat) + (k + 1) % len(ring)) for k in range(len(ring))]
            flat += [Vector((p @ u, p @ v)) for p in ring]
        points, _, triangles, *_ = delaunay_2d_cdt(flat, edges, [], 0, 1e-6)
        points = np.array([tuple(p) for p in points])
        for t in triangles:
            middle = points[list(t)].mean(0)
            here = n * d + middle[0] * u + middle[1] * v
            if any(here @ m < e - 1e-4 for j, (m, e, _) in enumerate(planes) if j != i):
                continue
            if not any(abs((middle[0] - at @ u) * (u @ x) + (middle[1] - at @ v) * (v @ x)) < x @ x and abs((middle[0] - at @ u) * (u @ y) + (middle[1] - at @ v) * (v @ y)) < y @ y for at, x, y in holes):
                out.append([n * d + a * u + b * v for a, b in points[list(t)]])
    return np.array(out)


def ledges(tree, box):
    """The two levels that most of what lies before the Driver has, a hood and a desk, each as its height and the line it ends at towards them."""
    (x0, _, z0), (x1, _, _) = box
    xs, zs = np.linspace(x0 + 0.005, x1 - 0.005, 121), np.arange(z0, 0.35, 0.01)
    down = Vector((0, -1, 0))
    high = np.array([[h.y if h else -9.0 for h in (tree.ray_cast(Vector((x, -0.06, z)), down, 5.0)[0] for z in zs)] for x in xs])
    floor = np.percentile(high[high > -8], 1)
    count, edges = np.histogram(high[high > floor + 0.25], np.arange(floor, 0, 0.01))
    weight = np.convolve(count, (1, 1, 1), "same")
    # The hood by its crest, which is higher than most of it where it falls off towards the glass.
    levels = [float(np.median(high[np.abs(xs) < 0.7].max(1)))]
    for k in np.argsort(-weight):
        y = edges[k] + 0.005
        if weight[k] > 0.03 * high.size and all(abs(y - other) > 0.08 for other in levels):
            levels.append(y)
        if len(levels) == 2:
            break
    levels = sorted(levels, reverse=True) or [-8.0]
    out = []
    for y in (levels * 2)[:2]:
        y -= 0.015
        line = []
        for x, column in zip(xs, high):
            # From the crest on: before it the hood may fall off towards the glass.
            solid = np.flatnonzero(column >= y)
            solid = solid[solid >= column[zs < -0.3].argmax()] if column.max() >= y else solid
            end = z0 - 1.0
            if len(solid):
                past = np.flatnonzero(np.diff(solid) > 3)
                end = zs[solid[past[0]] if len(past) else solid[-1]] + 0.005
            line.append([round(float(x), 4), round(float(end), 4)])
        out.append(dict(y=round(float(y), 4), line=line))
    return out


def rod(points):
    """A mesh as a rod with round ends, and how well it does for one: its ends, its radius, and how far its corners are from it on average, by its radius."""
    middle = (points.max(0) + points.min(0)) / 2
    _, _, axes = np.linalg.svd(points - points.mean(0), full_matrices=False)
    on = (points - middle) @ axes.T
    lo, hi = on.min(0), on.max(0)
    size = hi - lo
    r = (size[1] + size[2]) / 4
    half = max(size[0] / 2 - r, 1e-4)
    middle = middle + (lo + hi) / 2 @ axes
    s = np.clip(on[:, 0] - (lo[0] + hi[0]) / 2, -half, half)
    away = np.linalg.norm(points - middle - s[:, None] * axes[0], axis=1)
    return middle - half * axes[0], middle + half * axes[0], float(r), float(np.abs(away - r).mean() / max(r, 1e-4))


def board(triangles):
    """A mesh as a flat board, if it is about that: its middle, and from there to two of its edges."""
    points = triangles.reshape(-1, 3)
    _, _, axes = np.linalg.svd(points - points.mean(0), full_matrices=False)
    on = points @ axes.T
    lo, hi = on.min(0), on.max(0)
    middle, half = (lo + hi) / 2 @ axes, (hi - lo) / 2
    if half[2] > 0.1:
        return None
    tree, out = tree_of(triangles), Vector(axes[2])
    full = np.mean([tree.ray_cast(Vector(middle + a * half[0] * axes[0] + b * half[1] * axes[1] - 2 * half[2] * axes[2] - 0.01 * axes[2]), out)[0] is not None for a in np.linspace(-0.95, 0.95, 20) for b in np.linspace(-0.95, 0.95, 20)])
    return (middle, axes[0] * half[0], axes[1] * half[1]) if full > 0.8 else None


def screens(meshes, windows, spots, above, most=3, least=0.012):
    """What stands before the windows, as boards: of what is seen of them from these spots it hides that share or more. What ends below `above` counts as a hood or a desk."""
    hidden, whole = {}, 0
    owner = np.concatenate([[i] * len(P) for i, P in enumerate(meshes)])
    tree = tree_of(np.concatenate(meshes))
    for at, x, y, _ in windows:
        n = np.cross(x, y) / np.linalg.norm(np.cross(x, y))
        for spot in spots:
            if (spot - at) @ n < 0.1:
                continue
            for a in np.linspace(-0.9, 0.9, 7):
                for b in np.linspace(-0.9, 0.9, 7):
                    way = at + a * x + b * y - spot
                    share = np.linalg.norm(np.cross(x, y)) * abs(way @ n) / np.linalg.norm(way) ** 3
                    whole += share
                    hit, _, i, t = tree.ray_cast(Vector(spot), Vector(way), np.linalg.norm(way))
                    # Not the wall that the window is in.
                    if hit is not None and t > 0.08 and hit.y > above and (np.array(hit) - at) @ n > 0.08:
                        hidden[owner[i]] = hidden.get(owner[i], 0) + share
    out = []
    for share, i in sorted(((share / whole, i) for i, share in hidden.items() if share > least * whole), reverse=True):
        flat = board(meshes[i])
        print(f"  mesh {i} hides {100 * share:.1f} % of the windows" + ("" if flat else ", and is no flat board"))
        if flat and len(out) < most:
            out.append((share, i, *flat))
    return out
