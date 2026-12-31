"""Finds out by lines of sight where light gets into a cab and what stands in its way there, for one that does not say so itself.

All in metres from the Driver's eye: x right, y up, z back.
"""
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


def windows(tree, places):
    """The openings seen from these places, as (middle, half its width, half its height, how round) whose width by its height faces the cab, and the gaps."""
    yaw, pitch = np.radians(np.arange(-180, 180, GRID)), np.radians(np.arange(-60, 76, GRID))
    a, b = np.meshgrid(yaw, pitch)
    ways = np.stack([-np.sin(a) * np.cos(b), np.sin(b), -np.cos(a) * np.cos(b)], -1)
    starts, out, rims = [], [], []
    for at in places:
        far = _reach(tree, at, ways.reshape(-1, 3)).reshape(a.shape)
        free = np.isinf(far)
        starts.append(np.tile(at, (free.sum(), 1))); out.append(ways[free])
        beside = np.roll(free, 1, 1) | np.roll(free, -1, 1)
        beside[1:] |= free[:-1]; beside[:-1] |= free[1:]
        rim = beside & ~free
        rims.append(at + ways[rim] * far[rim][:, None])
    starts, out, rims = np.concatenate(starts), np.concatenate(out), np.concatenate(rims)
    walls = [_outermost(rims, n, d) for n, d in _walls(rims, places[0])]
    # A way out leaves by the first wall it comes to.
    t = np.stack([np.where(out @ n < -1e-3, (d - starts @ n) / np.minimum(out @ n, -1e-3), np.inf) for n, d in walls], 1)
    t[t <= 0] = np.inf
    by = t.argmin(1)
    found, gaps = [], []
    for i, (n, d) in enumerate(walls):
        mine = (by == i) & np.isfinite(t[:, i])
        p = starts[mine] + out[mine] * t[mine, i][:, None]
        x = np.cross((0, 1, 0), n); x /= np.linalg.norm(x)
        y = np.cross(n, x)
        on = np.c_[p @ x, p @ y]
        for some in _patches(on):
            lo, hi = np.percentile(on[some], 0.05, 0), np.percentile(on[some], 99.95, 0)
            size, middle = (hi - lo) / 2, (hi + lo) / 2
            if 4 * size.prod() < SMALLEST or size.min() < 0.04:
                gaps.append((some.sum(), n * d + x * middle[0] + y * middle[1]))
                continue
            middle, size, r = _straight(tree, n, x, y, n * d, middle, size)
            found.append((n * d + x * middle[0] + y * middle[1], x * size[0], y * size[1], r))
    return found, gaps


def _walls(points, inside, near=0.025):
    """The upright or leaning planes that most of the windows' rims lie in, as their normals into the cab and how far off they are."""
    rng, left, out = np.random.default_rng(1), points, []
    while len(out) < 8 and len(left) > max(60, 0.03 * len(points)):
        best = (0, None, None)
        for _ in range(900):
            p, q, r = left[rng.choice(len(left), 3, False)]
            n = np.cross(q - p, r - p)
            if np.linalg.norm(n) < 0.02:
                continue
            n /= np.linalg.norm(n)
            if abs(n[1]) > 0.6:
                continue
            square = np.abs(n) > np.cos(np.radians(7))
            if square.any():
                n = square * np.sign(n)
            d = n @ (p + q + r) / 3
            score = (np.abs(left @ n - d) < near).sum() * (1.15 if square.any() else 1)
            if score > best[0]:
                best = (score, n, d)
        score, n, d = best
        if n is None or score < 0.03 * len(points):
            break
        d = np.median((left @ n)[np.abs(left @ n - d) < near])
        out.append((n, d) if n @ inside > d else (-n, -d))
        left = left[np.abs(left @ n - d) > 0.06]
    return out


def _outermost(rims, n, d, reach=0.3):
    """The same plane, as far out as what is seen round its windows goes: all of that is to get their light."""
    off = rims @ n - d
    return n, d + float(np.percentile(off[np.abs(off) < reach], 1)) - 0.005


CELL, STEP = 0.025, 0.01


def _straight(tree, n, x, y, foot, middle, size, more=0.35, deep=0.15):
    """An opening found at a slant, as it is seen square on from close before it: its middle, half its size, and how round its corners are."""
    us, vs = (np.arange(m - s - more, m + s + more, STEP) for m, s in zip(middle, size))
    out = Vector(-n)
    free = np.array([[tree.ray_cast(Vector(foot + x * u + y * v + n * deep), out, deep + 0.05)[0] is None for v in vs] for u in us])
    # What is open belongs to it as far as it hangs together.
    mine, stack = np.zeros_like(free), [tuple(v) for v in np.argwhere(free) if abs(us[v[0]] - middle[0]) < size[0] / 2 and abs(vs[v[1]] - middle[1]) < size[1] / 2]
    if not stack:
        return middle, size, 0.005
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
    return np.array([u0 + u1, v0 + v1]) / 2, size, float(np.clip(np.sqrt((~inside).sum() * STEP ** 2 / 0.8584), 0.005, min(0.14, 0.6 * size.min())))


def _patches(on):
    """Which of the points lie together."""
    if len(on) < 20:
        return
    at = np.floor(on / CELL).astype(int)
    at -= at.min(0) - 2
    full = np.zeros(at.max(0) + 3, bool)
    full[at[:, 0], at[:, 1]] = True
    grown = full.copy()
    for axis in (0, 1):
        grown |= np.roll(full, 1, axis) | np.roll(full, -1, axis)
    label, n = np.zeros(grown.shape, int), 0
    for seed in np.argwhere(grown):
        if label[tuple(seed)]:
            continue
        n += 1
        stack = [tuple(seed)]
        while stack:
            i, j = stack.pop()
            if not (0 <= i < grown.shape[0] and 0 <= j < grown.shape[1]) or label[i, j] or not grown[i, j]:
                continue
            label[i, j] = n
            stack += [(i + 1, j), (i - 1, j), (i, j + 1), (i, j - 1)]
    mine = label[at[:, 0], at[:, 1]]
    for k in range(1, n + 1):
        if (mine == k).sum() >= 20:
            yield mine == k


def shell(windows, box):
    """Flat sheets that close a cab all round but for its windows: triangles. Walls overlap at their ends, and what of them is outside would throw daylight into the corners."""
    lo, hi = box[0] - 0.002, box[1] + 0.002
    facing = [np.cross(x, y) / np.linalg.norm(np.cross(x, y)) for _, x, y, _ in windows]
    # On a side with a window the sheet lies where the window is.
    planes = [(np.eye(3)[k] * s, s * (lo if s > 0 else hi)[k], []) for k in range(3) for s in (1, -1) if all(n[k] * s < 0.8 for n in facing)]
    for (at, x, y, _), n in zip(windows, facing):
        same = next((holes for m, d, holes in planes if m @ n > 0.9999 and abs(d - at @ n) < 1e-3), None)
        if same is None:
            planes.append((n, at @ n, same := []))
        same.append((at, x, y))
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
        rings = [face] + [[at + 1.03 * (a * x + b * y) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))] for at, x, y in holes]
        flat, edges = [], []
        for ring in rings:
            edges += [(len(flat) + k, len(flat) + (k + 1) % len(ring)) for k in range(len(ring))]
            flat += [Vector((p @ u, p @ v)) for p in ring]
        points, _, triangles, *_ = delaunay_2d_cdt(flat, edges, [], 0, 1e-6)
        points = np.array([tuple(p) for p in points])
        for t in triangles:
            middle = points[list(t)].mean(0)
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
    levels = []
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
            solid = np.flatnonzero(column >= y)
            end = z0 - 1.0
            if len(solid):
                past = np.flatnonzero(np.diff(solid) > 3)
                end = zs[solid[past[0]] if len(past) else solid[-1]] + 0.005
            line.append([round(float(x), 4), round(float(end), 4)])
        out.append(dict(y=round(float(y), 4), line=line))
    return out


def paleness(tree, colours, at, n=600):
    """How much light the surfaces below a place throw back, and those above it, on average over all that is not a window. `colours`: of each triangle."""
    k = np.arange(n) + 0.5
    y, a = 1 - 2 * k / n, k * 2.399963
    r = np.sqrt(1 - y * y)
    hits = [(way[1], tree.ray_cast(Vector(at), Vector(way), 30.0)[2]) for way in np.stack([r * np.cos(a), y, r * np.sin(a)], 1)]
    grey = colours @ (0.2126, 0.7152, 0.0722)
    return [float(np.mean([grey[i] for up, i in hits if i is not None and (up > 0) == above])) for above in (False, True)]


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
