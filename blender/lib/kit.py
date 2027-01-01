"""Shapes a train is made of, in car metres: x ahead, y up from the rail head, z to the right of travel.

A Kit gathers them by mesh, each corner with its paint. Nothing here knows of any one train.
"""
from dataclasses import dataclass, replace
import math

import numpy as np
from mathutils import Vector
from mathutils.geometry import delaunay_2d_cdt


@dataclass(frozen=True)
class Paint:
    """A colour as sRGB hex, how rough, metallic and dirty (0 to 1) what has it is, and how much light of its own colour it gives."""
    colour: str
    rough: float = 0.5
    metal: float = 0.0
    grime: float = 0.5
    glow: float = 0.0

    def but(self, **more):
        return replace(self, **more)

    @property
    def all(self):
        return np.r_[self.linear, self.rough, self.metal, self.grime, self.glow]

    @property
    def linear(self):
        c = np.array([int(self.colour[i:i + 2], 16) / 255 for i in (1, 3, 5)])
        return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


class Kit:
    """`fine` scales how many sides round things get; parts smaller than `least` metres are left out."""

    def __init__(self, fine=1.0, least=0.0):
        self.meshes, self.fine, self.least = {}, fine, least
        self.least_sky = lambda mesh, points, paints: 0    # how much of the sky the shade leaves a corner at least, by its mesh, place and paint: bright faces light each other
        self.outside_only = ()                             # meshes from which the triangles are left out that nobody sees from outside
        self.hinges = {}                                   # of meshes that turn about an upright pin: its x and z, and their angles about y folded in and out (degrees); `withDoors` for one that is out only while the doors are open

    def sides(self, n, fewest=6):
        return max(fewest, round(n * self.fine))

    def add(self, mesh, points, faces, paint, normals=None, crease=34):
        """Faces of three or four corners. Without `normals` they are worked out, sharp where faces meet at more than `crease` degrees."""
        points = np.asarray(points, float)
        if len(points) and len(faces) and np.ptp(points, axis=0).max() >= self.least:
            self.meshes.setdefault(mesh, []).append((points, [tuple(f) for f in faces], paint, None if normals is None else np.asarray(normals, float), crease))

    def merge(self, other, move=lambda p: p, turn=lambda n: n, flip=False, rename=lambda m: m):
        """Takes in all of another kit, moved; `flip` where that mirrors it."""
        for mesh, parts in other.meshes.items():
            for points, faces, paint, normals, crease in parts:
                out = [f[::-1] for f in faces] if flip else faces
                self.meshes.setdefault(rename(mesh), []).append((move(points), out, paint, None if normals is None else turn(normals), crease))


# ── Outlines, as (n, 2) arrays that go round anticlockwise ─────────────────

def round_rect(x0, y0, x1, y1, r, steps=5):
    r = min(r, (x1 - x0) / 2 - 1e-5, (y1 - y0) / 2 - 1e-5)
    if r <= 1e-4:
        return np.array([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], float)
    out = []
    for cx, cy, a in ((x1 - r, y0 + r, -90), (x1 - r, y1 - r, 0), (x0 + r, y1 - r, 90), (x0 + r, y0 + r, 180)):
        for i in range(steps + 1):
            t = math.radians(a + 90 * i / steps)
            out.append((cx + r * math.cos(t), cy + r * math.sin(t)))
    return np.array(out)


def rounded(corners, r, steps=4):
    """A polygon with its corners rounded; `r` for all, or one for each."""
    pts, out = np.asarray(corners, float), []
    rs = [r] * len(pts) if np.isscalar(r) else r
    for i, p in enumerate(pts):
        a, b = pts[i - 1] - p, pts[(i + 1) % len(pts)] - p
        la, lb = np.linalg.norm(a), np.linalg.norm(b)
        cut = min(rs[i], la * 0.49, lb * 0.49)
        if cut < 1e-4:
            out.append(p)
            continue
        s, e = p + a / la * cut, p + b / lb * cut
        for k in range(steps + 1):
            t = k / steps
            out.append((1 - t) ** 2 * s + 2 * t * (1 - t) * p + t * t * e)
    return np.array(out)


def grown(outline, d, closed=True):
    """The outline moved outwards by `d`, corner by corner."""
    p = np.asarray(outline, float)
    before, after = np.roll(p, 1, 0), np.roll(p, -1, 0)
    if not closed:
        before[0], after[-1] = 2 * p[0] - p[1], 2 * p[-1] - p[-2]
    unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=1, keepdims=True), 1e-9)
    e0, e1 = unit(p - before), unit(after - p)
    n0, n1 = np.c_[e0[:, 1], -e0[:, 0]], np.c_[e1[:, 1], -e1[:, 0]]
    mid = unit(n0 + n1)
    return p + mid * (d / np.maximum((mid * n0).sum(1), 0.35))[:, None]


def inside(points, outline):
    x, y = np.asarray(points, float).T
    p, q = np.asarray(outline, float), np.roll(np.asarray(outline, float), -1, 0)
    hit = np.zeros(len(x), bool)
    for (x0, y0), (x1, y1) in zip(p, q):
        if y0 != y1:
            hit ^= ((y0 > y) != (y1 > y)) & (x < (x1 - x0) * (y - y0) / (y1 - y0) + x0)
    return hit


def cut(outline, holes=(), lines=(), chains=()):
    """Triangles that fill an outline round its holes; a hole that is a pair of outlines leaves what is inside the second.
    `lines` and `chains` (closed, open) are edges they keep to as well."""
    pts, edges = [], []

    def run(path, closed=True):
        n = len(pts)
        pts.extend(map(tuple, path))
        edges.extend((n + i, n + i + 1) for i in range(len(path) - 1))
        if closed:
            edges.append((n + len(path) - 1, n))
    paths = [p for hole in holes for p in (hole if isinstance(hole, tuple) else (hole,))]
    for path in (outline, *paths, *lines):
        run(path)
    for path in chains:
        run(path, False)
    v, _, f, *_ = delaunay_2d_cdt([Vector(map(float, p)) for p in pts], edges, [], 0, 1e-5)
    v, f = np.array([tuple(p) for p in v]), np.array([t for t in f if len(t) == 3])
    mid = v[f].mean(1)
    keep = inside(mid, outline)
    for hole in holes:
        keep &= ~(inside(mid, hole[0]) & ~inside(mid, hole[1])) if isinstance(hole, tuple) else ~inside(mid, hole)
    f = f[keep]
    used, at = np.unique(f, return_inverse=True)
    return v[used], at.reshape(-1, 3)


# ── Solids ─────────────────────────────────────────────────────────────────

def box(kit, mesh, x0, x1, y0, y1, z0, z1, paint, r=0.008):
    """A box whose edges are cut by `r`, shaded as if they were round; with none it is a plain one."""
    lo, hi = np.minimum([x0, y0, z0], [x1, y1, z1]), np.maximum([x0, y0, z0], [x1, y1, z1])
    if not r or kit.fine < 0.5:
        p = [[(lo, hi)[k][i] for i, k in enumerate(c)] for c in np.ndindex(2, 2, 2)]
        kit.add(mesh, p, [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)], paint)
        return
    r = min(r, (hi - lo).min() * 0.45)
    points, normals, at = [], [], {}
    for sx in (0, 1):
        for sy in (0, 1):
            for sz in (0, 1):
                s = np.array((sx, sy, sz))
                corner = np.where(s, hi, lo)
                for axis in range(3):
                    inwards = np.where(s, -r, r) * (np.arange(3) != axis)
                    at[sx, sy, sz, axis] = len(points)
                    points.append(corner + inwards)
                    n = np.zeros(3)
                    n[axis] = 1 if s[axis] else -1
                    normals.append(n)
    faces = []

    def face(ids):
        p = np.array([points[i] for i in ids])
        out = sum(normals[i] for i in ids)
        faces.append(ids if np.dot(np.cross(p[1] - p[0], p[2] - p[0]), out) > 0 else ids[::-1])
    for axis in range(3):
        b, c = [k for k in range(3) if k != axis]
        for s in (0, 1):
            key = lambda u, v: at[tuple({axis: s, b: u, c: v}[k] for k in range(3)) + (axis,)]
            face([key(0, 0), key(1, 0), key(1, 1), key(0, 1)])
        for u in (0, 1):
            for v in (0, 1):
                key = lambda s, side: at[tuple({axis: s, b: u, c: v}[k] for k in range(3)) + (side,)]
                face([key(0, b), key(1, b), key(1, c), key(0, c)])
    for s in np.ndindex(2, 2, 2):
        face([at[s + (k,)] for k in range(3)])
    kit.add(mesh, points, faces, paint, normals)


def frame_of(axis):
    a = np.asarray(axis, float)
    a = a / np.linalg.norm(a)
    u = np.cross(a, [0, 1, 0] if abs(a[1]) < 0.9 else [1, 0, 0])
    u /= np.linalg.norm(u)
    return a, u, np.cross(a, u)


def lathe(kit, mesh, start, axis, profile, paint, n=20, crease=34, arc=(0, 360)):
    """A profile of (radius, metres along) turned round an axis through `start`. It goes from its foot to its top as seen from outside."""
    a, u, v = frame_of(axis)
    n = kit.sides(n)
    whole = arc[1] - arc[0] >= 360
    turns = np.radians(np.linspace(*arc, n + (0 if whole else 1), endpoint=not whole))
    ring = np.cos(turns)[:, None] * u + np.sin(turns)[:, None] * v
    points = np.concatenate([np.asarray(start) + a * h + ring * r for r, h in profile])
    m, faces = len(turns), []
    for k in range(len(profile) - 1):
        for i in range(m if whole else m - 1):
            j, p, q = (i + 1) % m, k * m, (k + 1) * m
            faces.append((p + i, p + j, q + j, q + i))
    faces = [f for f in faces]
    kit.add(mesh, points, [_thin(points, f) for f in faces if _thin(points, f)], paint, crease=crease)


def _thin(points, f):
    """A face without corners that fall together."""
    keep = []
    for i in f:
        if not any(np.abs(points[i] - points[j]).max() < 1e-7 for j in keep):
            keep.append(i)
    return tuple(keep) if len(keep) > 2 else None


def rod(kit, mesh, a, b, r, paint, n=12, r1=None, edge=None):
    """A round bar with closed ends and its edges broken."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    r1 = r if r1 is None else r1
    long = np.linalg.norm(b - a)
    e = min(edge if edge is not None else 0.12 * min(r, r1), long / 3)
    profile = [(0, 0), (r - e, 0), (r, e), (r1, long - e), (r1 - e, long), (0, long)] if min(r, r1) > 0.04 and kit.fine > 0.5 else [(0, 0), (r, 0), (r1, long), (0, long)]
    lathe(kit, mesh, a, b - a, profile, paint, n, crease=50)


def smooth_path(points, per=6):
    """A curve through the points."""
    p = np.asarray(points, float)
    p = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    out = []
    for i in range(1, len(p) - 2):
        for t in np.linspace(0, 1, per, endpoint=False):
            a, b, c, d = p[i - 1:i + 3]
            out.append(0.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return np.array(out + [p[-2]])


def tube(kit, mesh, path, r, paint, n=8, smooth=6):
    """A pipe, hose or cable along a curve through the points; `smooth` 0 keeps its corners."""
    n, smooth = kit.sides(n, 4), max(1, round(smooth * kit.fine)) if smooth else 0
    p = smooth_path(path, smooth) if smooth else np.asarray(path, float)
    along = np.gradient(p, axis=0)
    along /= np.linalg.norm(along, axis=1, keepdims=True)
    _, u, _ = frame_of(along[0])
    turns, points, normals = np.linspace(0, 2 * np.pi, n, endpoint=False), [], []
    for q, a in zip(p, along):
        u = u - a * np.dot(u, a)
        u /= np.linalg.norm(u)
        ring = np.cos(turns)[:, None] * u + np.sin(turns)[:, None] * np.cross(a, u)
        points.append(q + ring * r)
        normals.append(ring)
    k = len(p)
    faces = [(i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j) for i in range(k - 1) for j in range(n)]
    points, normals = np.concatenate(points), np.concatenate(normals)
    kit.add(mesh, points, faces, paint, normals)
    for end, s in ((0, -1), (k - 1, 1)):
        ring = np.arange(n) + end * n
        kit.add(mesh, points[ring], [tuple(range(n))[::s]] if n <= 4 else [(0, i, i + 1)[::s] for i in range(1, n - 1)], paint)


def plate(kit, mesh, outline, thick, place, paint, holes=(), edge=0.006, back=False, chains=()):
    """A sheet or casting of an outline, `thick` through, its front edge broken. `place(x, y, h)` puts a point of it, `h` in front of its back, where it goes."""
    outline = np.asarray(outline, float)
    if _area(outline) < 0:
        outline = outline[::-1]
    holes = [h if _area(h) > 0 else h[::-1] for h in map(np.asarray, holes)]
    if kit.fine < 0.5:
        edge, chains = 0.0, chains[::3]
    inner, wider = grown(outline, -edge), [grown(h, edge) for h in holes]
    v, f = cut(inner, wider, chains=chains)
    put = lambda p, h: np.asarray(place(np.asarray(p)[:, 0], np.asarray(p)[:, 1], np.full(len(p), float(h))))
    a, b, c = put(v[f[0, 0]][None], thick)[0], put(v[f[0, 1]][None], thick)[0], put(v[f[0, 2]][None], thick)[0]
    out = put(v[f[0, 0]][None], thick + 1)[0] - a
    turned = np.dot(np.cross(b - a, c - a), out) < 0
    way = (lambda fs: [t[::-1] for t in fs]) if turned else (lambda fs: fs)
    kit.add(mesh, put(v, thick), way([tuple(t) for t in f]), paint)
    if back:
        v, f = cut(outline, holes, chains=chains)          # out to its very edge, which is not broken there
        kit.add(mesh, put(v, 0), way([tuple(t)[::-1] for t in f]), paint)
    for path, more, hole in [(outline, inner, False)] + [(h, w, True) for h, w in zip(holes, wider)]:
        n = len(path)
        rings = np.concatenate([put(path, 0), put(path, thick - edge)] + [put(more, thick)] * (edge > 0))
        faces = [(k * n + i, k * n + (i + 1) % n, (k + 1) * n + (i + 1) % n, (k + 1) * n + i) for k in range(1 + (edge > 0)) for i in range(n)]
        kit.add(mesh, rings, way([t[::-1] for t in faces] if hole else faces), paint, crease=50)


def _area(p):
    p = np.asarray(p)
    q = np.roll(p, -1, 0)
    return (p[:, 0] * q[:, 1] - q[:, 0] * p[:, 1]).sum() / 2


def grid(kit, mesh, points, paint, flip=False, crease=34, normals=None, out=None, whole=False):
    """A surface through rows of points; seen from the side where rows go up and columns to the right, or from the way `out`.
    `whole` keeps every point also in a lighter form, where its edge has to meet another surface."""
    points = np.asarray(points, float)
    if kit.fine < 0.5:
        some = lambda n: [*range(0, n - 1, 2 if n > 8 else 1), n - 1]
        points = points if whole else points[some(points.shape[0])][:, some(points.shape[1])]
    if out is not None:
        faces = np.cross(points[:-1, 1:] - points[:-1, :-1], points[1:, :-1] - points[:-1, :-1])
        flip = (faces @ np.asarray(out, float)).sum() < 0
    r, c = points.shape[:2]
    faces = [(i * c + j, i * c + j + 1, (i + 1) * c + j + 1, (i + 1) * c + j) for i in range(r - 1) for j in range(c - 1)]
    flat = points.reshape(-1, 3)
    faces = [t for t in (_thin(flat, f[::-1] if flip else f) for f in faces) if t]
    kit.add(mesh, flat, faces, paint, None if normals is None else np.asarray(normals).reshape(-1, 3), crease)
