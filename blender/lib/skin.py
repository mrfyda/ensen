"""Surfaces of a car body over (u, v), u to the right and v up as they are looked at, and what is let into them or stands on them."""
import numpy as np

from .kit import _area, cut, grown, inside, plate


class Surface:
    """`base(u, v)` gives points of it. `turn` is -1 for one that is looked at from its other side."""
    turn = 1
    round = False                                          # whether it bends along u too

    def base(self, u, v):
        raise NotImplementedError

    def normal(self, u, v):
        u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float))
        e = 1e-3
        du, dv = self.base(u + e, v) - self.base(u - e, v), self.base(u, v + e) - self.base(u, v - e)
        n = np.cross(du, dv) * self.turn
        return n / np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-12)

    def at(self, u, v, h=0.0):
        u, v, h = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float), np.asarray(h, float))
        return self.base(u, v) + self.normal(u, v) * h[..., None]

    def bent(self, path, closed=True, off=4e-4):
        """The path with corners added where a straight line would leave the surface."""
        p, out = np.asarray(path, float), []
        n = len(p)
        for i in range(n if closed else n - 1):
            q, r = p[i], p[(i + 1) % n]
            for k in range(1, 33):
                t = np.linspace(0, 1, k + 1)[:, None]
                line = q + (r - q) * t
                mids = (line[1:] + line[:-1]) / 2
                ends = self.base(line[:, 0], line[:, 1])
                if np.abs(self.base(mids[:, 0], mids[:, 1]) - (ends[1:] + ends[:-1]) / 2).max() < off:
                    break
            out.extend(line[:-1])
        return np.array(out if closed else out + [p[-1]])

    def _way(self, faces):
        return [tuple(f) if self.turn > 0 else tuple(f)[::-1] for f in faces]

    def panel(self, kit, mesh, outline, paint, holes=(), zones=(), h=0.0, step=(0.6, 0.25), levels=()):
        """Fills an outline round its holes. `zones` are (outline, paint) of other colours on it; `levels` heights at which it bends."""
        outline = np.asarray(outline, float)
        (x0, y0), (x1, y1) = outline.min(0), outline.max(0)
        lines = [[(x, y0), (x, y1)] for x in np.arange(x0 + step[0], x1 - 0.05, step[0])]
        heights = sorted({*np.round(np.arange(y0 + step[1], y1 - 0.02, step[1]), 4), *(y for y in levels if y0 + 1e-3 < y < y1 - 1e-3)})
        lines += [[(x0, y), (x1, y)] for y in heights]
        v, f = cut(outline, holes, [z for z, _ in zones], lines)
        mid, left = v[f].mean(1), np.ones(len(f), bool)
        points, normals = self.at(v[:, 0], v[:, 1], h), self.normal(v[:, 0], v[:, 1])
        for zone, colour in [*zones][::-1]:
            here = left & inside(mid, zone)
            left &= ~here
            self._some(kit, mesh, points, normals, f[here], colour)
        self._some(kit, mesh, points, normals, f[left], paint)

    def _some(self, kit, mesh, points, normals, f, paint):
        if len(f):
            used, at = np.unique(f, return_inverse=True)
            kit.add(mesh, points[used], self._way(at.reshape(-1, 3)), paint, normals[used])

    def sweep(self, kit, mesh, outline, profile, paint, closed=True, crease=50):
        """A profile of (metres out from the outline, height above the surface) drawn along it, from its inner edge to its outer one."""
        outline = self.bent(outline, closed)
        if closed and _area(outline) < 0:
            outline = outline[::-1]
        rings = [grown(outline, d, closed) for d, _ in profile]
        points = np.concatenate([self.at(r[:, 0], r[:, 1], h) for r, (_, h) in zip(rings, profile)])
        n = len(outline)
        faces = [(k * n + i, (k + 1) * n + i, (k + 1) * n + (i + 1) % n, k * n + (i + 1) % n) for k in range(len(profile) - 1) for i in range(n if closed else n - 1)]
        kit.add(mesh, points, self._way(faces), paint, crease=crease)

    def groove(self, kit, mesh, path, paint, wide=0.009, deep=0.012):
        """The gap round a panel. Returns the hole the surface needs for it."""
        w = wide / 2
        self.sweep(kit, mesh, path, [(-w, 0), (-w, -deep), (w, -deep), (w, 0)], paint)
        path = np.asarray(path, float)
        path = path if _area(path) > 0 else path[::-1]
        return grown(path, w), grown(path, -w)

    def slot(self, kit, mesh, x0, y0, x1, y1, paint, deep=0.012):
        """A straight gap. Returns its hole."""
        hole = np.array([(x0, y0), (x1, y0), (x1, y1), (x0, y1)], float)
        self.sweep(kit, mesh, hole, [(-min(x1 - x0, y1 - y0) / 2, -deep), (0, -deep), (0, 0)], paint)
        return hole

    def line(self, kit, mesh, path, paint, wide=0.008, h=0.0012, closed=False):
        """A flat line on the surface."""
        self.sweep(kit, mesh, path, [(-wide / 2, h), (wide / 2, h)], paint, closed)

    def plate(self, kit, mesh, outline, thick, paint, h=0.0, holes=(), **more):
        outline = np.asarray(outline, float)
        full = self.bent(outline)
        inner = []
        if len(full) > len(outline):                       # it bends: so does its face
            (u0, v0), (u1, v1) = outline.min(0), outline.max(0)
            inner = [[(u0, v), (u1, v)] for v in np.arange(v0 + 0.04, v1 - 0.01, 0.045)] + [[(u, v0), (u, v1)] for u in np.arange(u0 + 0.08, u1 - 0.02, 0.09)] * self.round
        plate(kit, mesh, full, thick, lambda x, y, k: self.at(x, y, h + k), paint, holes=[self.bent(q) for q in holes], chains=inner, **more)

    def ribs(self, kit, mesh, x0, x1, y0, y1, pitch, high, paint, h=0.0, upright=True, fill=0.55):
        """Pressed ribs side by side."""
        a0, a1 = (x0, x1) if upright else (y0, y1)
        for a in np.arange(a0 + pitch * 0.25, a1 - pitch * 0.5, pitch):
            b = a + pitch * fill
            at = [(a, y0), (b, y0), (b, y1), (a, y1)] if upright else [(x0, a), (x1, a), (x1, b), (x0, b)]
            e = min(high * 0.6, pitch * fill * 0.3)
            self.plate(kit, mesh, at, high, paint, h, edge=e)


class Skin(Surface):
    """The side of a car over (x, y): `side` is 1 for the right of travel and -1 for the left; `half(y)` is the half-width at each height."""

    def __init__(self, side, half):
        self.side = self.turn = side
        self.half = half

    def base(self, u, v):
        return np.stack([u, v, self.side * self.half(v)], -1)
