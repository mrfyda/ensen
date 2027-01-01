"""Sides and roofs of ribbed stainless steel: pressed ribs that run the length of a car.

Their corners have the normal of the plain body, not of the rib. The game draws near by which way each little face looks, and lets that go
over into the plain normal as the ribs get narrower than its pixels, so that they never flicker; `paint.glow` tells it which faces these are.
Further off the same surface comes without ribs.
"""
import numpy as np

RIBBED = 2.0                                               # what a ribbed paint has for its glow
# One rib over its pitch: how far across, and how much of its height. Half is level, with the welds in it.
FORM = [(0.0, 0.0), (0.47, 0.0), (0.565, 0.85), (0.735, 1.0), (0.905, 0.85)]


def rows(y0, y1, pitch, high, form=FORM):
    """Places across and heights of all ribs between y0 and y1, a whole number of them."""
    n = max(1, round((y1 - y0) / pitch))
    step = (y1 - y0) / n
    return np.array([(y0 + (k + t) * step, h * high) for k in range(n) for t, h in form] + [(y1, 0.0)])


def ribbed(kit, mesh, skin, x0, x1, y0, y1, paint, pitch=0.0378, high=0.009, long=3.8, h=0.0, form=FORM, taper=0.0, wide=False, dirt=None):
    """Ribs along u from x0 to x1, side by side between y0 and y1 on a surface. Their ends stay open, so that something has to stand before them,
    or run out over `taper` metres. `x0` and `x1` can be functions of the height across them. `wide` is for some that are twice as far apart as the
    others of a car. `dirt` is the paint of the edge that faces down, where it is `form`'s third corner, and of what lies under that from its second."""
    paint = paint.but(glow=RIBBED / 2 if wide else RIBBED)
    if kit.fine < 0.5:
        v = np.linspace(y0, y1, max(2, round((y1 - y0) / 0.16) + 1))
        across = np.c_[v, np.full(len(v), high * 0.45)]
        long = 6.0
    else:
        across = rows(y0, y1, pitch, high, form)
    start, end = (np.broadcast_to(x(across[:, 0]) if callable(x) else x, len(across)).astype(float) for x in (x0, x1))
    t = np.linspace(0, 1, max(1, round((end.max() - start.min()) / long)) + 1)
    uu, vv = np.meshgrid(t, across[:, 0])
    uu, up = start[:, None] + (end - start)[:, None] * uu, np.repeat(across[:, 1][:, None], len(t), 1)
    if taper:
        uu, up = np.c_[uu[:, 0], uu[:, 0] + taper, uu[:, 1:-1], uu[:, -1] - taper, uu[:, -1]], np.c_[up[:, 0] * 0, up, up[:, 0] * 0]
        vv = np.repeat(across[:, 0][:, None], uu.shape[1], 1)
    points, normals = skin.at(uu, vv, up + h), skin.normal(uu, vv)
    r, c = uu.shape
    faces = [(i * c + j, i * c + j + 1, (i + 1) * c + j + 1, (i + 1) * c + j) for i in range(r - 1) for j in range(c - 1)]
    lined = {i for i in range(r - 1) if i % len(form) in (1, 2)} if dirt and kit.fine >= 0.5 else set()
    for ink, some in ((paint, lambda i: i not in lined), (dirt, lambda i: i in lined)):
        if ink:
            kit.add(mesh, points.reshape(-1, 3), skin._way([f for k, f in enumerate(faces) if some(k // (c - 1))]), ink.but(glow=paint.glow), normals.reshape(-1, 3))


def strip(kit, mesh, skin, x, y0, y1, paint, wide=0.026, high=0.012, levels=()):
    """The bar in which ribs end, up along v."""
    ys = [y0, *(y for y in levels if y0 + 1e-3 < y < y1 - 1e-3), y1]
    w = wide / 2
    skin.sweep(kit, mesh, [(x, y) for y in ys], [(-w, -0.004), (-w + 0.001, high), (w - 0.001, high), (w, -0.004)], paint, closed=False, crease=60, capped=True)


def bead(kit, mesh, skin, x0, x1, y0, y1, paint, high=0.014):
    """A rolled moulding along u, between two heights."""
    d, mid = (y1 - y0) / 2, (y0 + y1) / 2
    skin.sweep(kit, mesh, [(x0, mid), (x1, mid)], [(-d, 0), (-d * 0.92, high * 0.55), (-d * 0.6, high), (d * 0.6, high), (d * 0.92, high * 0.55), (d, 0)], paint, closed=False, crease=40, capped=True)
