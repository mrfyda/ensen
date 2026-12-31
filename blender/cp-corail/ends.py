"""The two ends of a coach: the smooth cap of the roof, the wall with its lamps, the rubber tubes that close on the next coach's, buffers, couplings and hoses.

The wall is off the 1996 photograph and a train's tail of 2021, both seen from outside; the couplings and hoses are laid out after them, their lengths ASSUMED.
"""
import numpy as np

from lib.kit import box, cut, grid, grown, inside, lathe, plate, rod, round_rect, rounded, tube
from lib.skin import Surface

from plan import *  # noqa: F403
from side import RIBBED_TO, Roof, Upright, rect

SEAM_X = END_X - CORNER                                     # where the corner's bend begins
TUBE_Z, TUBE_R, TUBE_TOP = 0.690, 0.108, 3.245
DOORWAY = (0.495, 1.240, 3.080)


class End(Surface):
    """A plane across the coach, seen from outside: u to the right as one looks at it."""

    def __init__(self, e, x=END_X):
        self.e, self.x = e, x

    def base(self, u, v):
        u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float))
        return np.stack([np.full(u.shape, float(self.e * self.x)), v, -self.e * u], -1)


def outline(y0, rows=20):
    """The body's outline over a height, from there to the crown: height, half-width and the way it faces."""
    y = np.r_[np.linspace(y0, 3.026, 3)[:-1], 3.026 + (ROOF_M - 3.026) * np.sin(np.linspace(0, np.pi / 2, rows))]
    z = half(y)
    z[-1] = 0
    dy, dz = np.gradient(y), np.gradient(z)
    n = np.c_[-dz, dy]
    n /= np.linalg.norm(n, axis=1, keepdims=True)
    n[-1] = (1, 0)
    return y, z, n


def cap(kit, e):
    """The roof's smooth end, a little lower towards the wall, and the bend into that."""
    y, z, n = outline(FLASHING[1])
    share = (y - 3.129) / (ROOF_M - 3.129)
    roof = Roof(1)
    along = np.interp(y, roof.y, roof.along)
    start = RIBBED_TO[0] + (RIBBED_TO[1] - RIBBED_TO[0]) * along / roof.top
    grown_ = lambda h: (y + n[:, 0] * h, z + n[:, 1] * h)
    for s in (-1, 1):
        cols = []
        for k in np.linspace(0, 1, 5):
            cols.append(np.c_[start + (PANEL_TO - start) * k, y - CROWN_DROP * share * k ** 1.6, s * z])
        grid(kit, "body", np.stack(cols, 1) * [e, 1, 1], DOME, out=(0, 1, s * 0.5), whole=True)
        # The edge the ribs run in under.
        lip = [np.c_[start, *grown_(h)] * [e, 1, s] for h in (-0.004, 0.011)]
        lip.append(np.c_[start + 0.03, *grown_(0.0005)] * [e, 1, s])
        grid(kit, "body", np.stack(lip[:2], 1), DOME.but(grime=1, colour="#5a5249"), out=(-e, 0, 0), whole=True)
        grid(kit, "body", np.stack(lip[1:], 1), DOME.but(grime=1), out=(0, 1, s * 0.5), whole=True)
    crease = corner(kit, e)
    wall(kit, e, crease)


def corner(kit, e):
    """Where the sides and the roof go round into the wall. Returns the edge of the wall."""
    y, z, n = outline(NOTCH[1])
    share = np.clip((y - 3.129) / (ROOF_M - 3.129), 0, 1)
    y = y - CROWN_DROP * share
    turns = np.radians(np.linspace(0, 90, 6))
    for s in (-1, 1):
        cols = [np.c_[np.full(len(y), PANEL_TO), y, z]]
        for a in turns:
            r = CORNER * (1 - np.cos(a))
            cols.append(np.c_[np.full(len(y), SEAM_X + CORNER * np.sin(a)), y - n[:, 0] * r, np.maximum(z - n[:, 1] * r, 0)])
        grid(kit, "body", np.stack(cols, 1) * [e, 1, s], DOME, out=(e * 0.2, 0.5, s), whole=True)
    return np.c_[y - n[:, 0] * CORNER, np.maximum(z - n[:, 1] * CORNER, 0)]


def wall(kit, e, crease):
    end = End(e)
    foot, q = 1.310, NOTCH[2]
    right = [(z, y) for y, z in crease]
    edge = np.array([(-q, foot), (q, foot), (q, NOTCH[1]), *right[:-1], (0, right[-1][1]), *((-z, y) for z, y in right[:-1][::-1]), (-q, NOTCH[1])])
    w, d0, d1 = DOORWAY
    door = rect(-w, w, foot + 0.02, d1)
    frame = rect(-0.90, 0.90, foot + 0.001, 3.375)
    lamps = [round_rect(s * 1.0 - 0.098, 1.932, s * 1.0 + 0.098, 2.128, 0.097, 7) for s in (-1, 1)]
    end.panel(kit, "body", edge, END_INK, [door, *lamps], [(frame, END_DARK)], step=(3, 3))
    box(kit, "body", e * (END_X - 0.10), e * END_X, 0.86, foot + 0.001, -q + 0.019, q - 0.019, END_DARK, 0)      # the beam the buffers stand on
    doorway(kit, e, foot, w, d1)
    for s in (-1, 1):                                       # a lamp in its ring; the game makes the glass of the last coach's burn
        x, z = e * END_X, s * 1.0
        lathe(kit, "body", (x, 2.03, z), (e, 0, 0), [(0.118, 0), (0.116, 0.012), (0.106, 0.018), (0.098, 0.012), (0.094, -0.030)], IRON.but(colour="#3a3735"), 24)
        lathe(kit, "body", (x, 2.03, z), (e, 0, 0), [(0.1, -0.032), (0, -0.032)], GAP, 20)
        side = "right" if s > 0 else "left"
        lathe(kit, f"lens-tail-{'ahead' if e > 0 else 'behind'}-{side}", (x, 2.03, z), (e, 0, 0), [(0.0935, -0.016), (0.078, -0.004), (0.045, 0.005), (0, 0.008)], Paint("#5a1210", 0.18, 0, 0.3), 24)
        if kit.fine > 0.5:                                  # hooks for a lamp that is hung on
            box(kit, "body", x, x + e * 0.035, 1.505, 1.520, s * 1.05 - 0.065, s * 1.05 + 0.065, IRON, 0.003)
            for dz in (-0.05, 0.05):
                box(kit, "body", x + e * 0.022, x + e * 0.036, 1.505, 1.545, s * 1.05 + dz - 0.010, s * 1.05 + dz + 0.010, IRON, 0.002)
    end.panel(kit, f"mark-brakes-{'ahead' if e > 0 else 'behind'}", rect(-1.225, -0.915, 2.275, 2.475), None, h=0.003, step=(3, 3))


def doorway(kit, e, foot, w, top):
    """Two sliding doors with long windows, a folded bridge before them, and tubes of rubber on three sides that press on the next coach's."""
    x, deep, end = e * END_X, e * (END_X - 0.13), e * (END_X - 0.146)
    for s in (-1, 1):
        grid(kit, "body", [[(q, y, s * w) for q in (x, end)] for y in (foot, top)], END_DARK, out=(0, 0, -s), whole=True)
    grid(kit, "body", [[(q, top, z) for q in (x, end)] for z in (-w, w)], END_DARK, out=(0, -1, 0), whole=True)
    back = End(e, END_X - 0.13)
    back.panel(kit, "body", rect(-w, w, foot, top), GAP, h=-0.012, step=(3, 3))
    for s in (-1, 1):
        leaf = rect(s * 0.004, s * (w - 0.006), 1.700, top - 0.012)
        pane = round_rect(min(s * 0.115, s * 0.425), 1.840, max(s * 0.115, s * 0.425), 2.950, 0.150, 4)
        back.plate(kit, "body", leaf, 0.018, RED, 0.0, holes=[grown(pane, 0.018)], edge=0.003)
        back.sweep(kit, "body", pane, [(-0.004, 0.004), (0, 0.024), (0.018, 0.026), (0.024, 0.016)], RUBBER)
        back.panel(kit, "body", grown(pane, 0.004), GAP.but(rough=0.12), h=0.006, step=(3, 3))
        if kit.fine > 0.5:
            for y in (2.22, 2.42):
                box(kit, "body", deep + e * 0.016, deep + e * 0.046, y - 0.010, y + 0.010, -e * s * 0.055 - 0.008, -e * s * 0.055 + 0.008, STEEL, 0)
            box(kit, "body", deep + e * 0.040, deep + e * 0.052, 2.20, 2.44, -e * s * 0.055 - 0.009, -e * s * 0.055 + 0.009, STEEL, 0.003)
    bridge = End(e, END_X - 0.10)                           # the plate one walks over, folded up, and its sill
    bridge.plate(kit, "body", rect(-w + 0.02, w - 0.02, foot - 0.05, 1.712), 0.022, END_DARK.but(colour="#5d564b", rough=0.6, metal=0.3), 0.0, edge=0.004)
    box(kit, "body", x - e * 0.10, x + e * 0.075, 1.205, 1.240, -0.56, 0.56, END_DARK.but(colour="#4b4a45", metal=0.4), 0.005)
    tubes(kit, e)


def tubes(kit, e):
    deep = (HALF_LONG - END_X) / 2                          # as they are pressed flat against the next ones
    x = e * (END_X + deep)
    ring = np.radians(np.linspace(0, 360, 17))[:-1]
    if kit.fine < 0.5:
        ring = ring[::2]
    a, b = deep * np.cos(ring), TUBE_R * np.sin(ring)
    def pipe(make, ends, axis):
        rows = [[make(p, q, t) for p, q in zip([*a, a[0]], [*b, b[0]])] for t in ends]
        mid = np.array(rows).reshape(-1, 3).mean(0)
        rows = np.array(rows)
        flat = rows.reshape(-1, 3)
        n = len(ring) + 1
        faces = [(i, i + 1, n + i + 1, n + i) for i in range(n - 1)]
        f = faces[2]
        out = np.cross(flat[f[1]] - flat[f[0]], flat[f[2]] - flat[f[0]]) @ (flat[list(f)].mean(0) - mid - axis * ((flat[list(f)].mean(0) - mid) @ axis)) > 0
        kit.add("body", flat, faces if out else [g[::-1] for g in faces], RUBBER, crease=50)
        for k in (0, 1):                                    # and what shuts it at its end
            c = rows[k][:-1]
            fan = [(0, i, i + 1) for i in range(1, len(c) - 1)]
            up = np.cross(c[len(c) // 3] - c[0], c[2 * len(c) // 3] - c[0]) @ axis * (1 if k else -1) > 0
            kit.add("body", c, fan if up else [g[::-1] for g in fan], GAP)
    for s in (-1, 1):
        pipe(lambda p, q, t: (x + p, t, s * TUBE_Z + q), (1.170, TUBE_TOP - 0.05), np.array([0, 1.0, 0]))
        box(kit, "body", e * END_X, e * (END_X + 0.022), 1.17, 3.36, s * 0.800, s * 0.880, END_DARK, 0.004)
        box(kit, "body", e * (END_X - 0.02), e * (END_X + 0.03), 1.18, 3.10, s * 0.560, s * 0.640, END_DARK, 0.004)
    pipe(lambda p, q, t: (x + p, TUBE_TOP + q, t), (-0.940, 0.940), np.array([0, 0, 1.0]))
    box(kit, "body", e * END_X, e * (END_X + 0.03), 3.33, 3.365, -0.86, 0.86, END_DARK, 0.004)


def buffers(kit, e):
    """Wide plates, slanted on their inner side, on their sleeves."""
    x, y = e * HALF_LONG, 1.030
    for s in (-1, 1):
        z = s * 0.925
        shape = rounded([(-0.240, -0.140), (-0.110, -0.172), (0.270, -0.172), (0.300, -0.150), (0.300, 0.150), (0.270, 0.172), (-0.170, 0.172), (-0.280, 0.0)], 0.03, 1)
        put = lambda u, v, h: np.stack([x - e * 0.040 + e * h * (1 - 0.35 * (u / 0.3) ** 2 * (h > 0.03)), y + v, z + s * u], -1)
        plate(kit, "body", shape, 0.038, put, IRON, edge=0.008, back=True)
        lathe(kit, "body", (e * (END_X - 0.02), y, z), (e, 0, 0), [(0.190, 0), (0.190, 0.024), (0.135, 0.026), (0.130, 0.075), (0.105, 0.078), (0.105, 0.150)], IRON, 16)
        for t in np.radians([45, 135, 225, 315]) if kit.fine > 0.5 else ():
            v, w = y + 0.163 * np.sin(t), z + 0.163 * np.cos(t)
            box(kit, "body", e * END_X, e * (END_X + 0.018), v - 0.015, v + 0.015, w - 0.015, w + 0.015, IRON, 0)


def hook(kit, e):
    shape = rounded([(-0.02, -0.055), (0.05, -0.060), (0.105, -0.035), (0.118, 0.045), (0.095, 0.095), (0.055, 0.105), (0.040, 0.075), (0.066, 0.045), (0.058, 0.010), (0.020, 0.015), (-0.02, 0.055)], 0.008, 2)
    plate(kit, "body", shape, 0.052, lambda u, v, h: np.stack([e * (END_X + u), 1.045 + v, h - 0.026], -1), IRON.but(colour="#6b6862"), edge=0.006, back=True)
    box(kit, "body", e * (END_X - 0.01), e * (END_X + 0.016), 0.90, 1.19, -0.17, 0.17, IRON, 0.008)


def coupling(kit, mesh, e, hangs):
    """The screw coupling on a hook: tight on the next coach's, or hanging. And the hoses and cables beside it."""
    x, plane, p = e * END_X, e * HALF_LONG, IRON.but(colour="#66625c")
    b = lambda d, y, z: (x + e * d, y, z)
    pin, mid, last = (b(0.045, 1.02, 0), b(0.075, 0.80, 0), b(0.070, 0.60, 0)) if hangs else (b(0.045, 1.02, 0), (plane, 0.985, 0), (plane + e * 0.105, 1.05, 0))
    for s in (-1, 1):
        rod(kit, mesh, np.add(pin, (0, 0, s * 0.045)), np.add(mid, (0, 0, s * 0.060)), 0.015, p, 8)
        rod(kit, mesh, np.add(mid, (0, 0, s * 0.040)), np.add(last, (0, 0, s * 0.040)), 0.016, p, 8)
    rod(kit, mesh, np.add(mid, (0, 0, -0.095)), np.add(mid, (0, 0, 0.095)), 0.026, p, 10)
    rod(kit, mesh, np.add(last, (0, 0, -0.058)), np.add(last, (0, 0, 0.058)), 0.018, p, 8)
    rod(kit, mesh, np.add(pin, (0, 0, -0.06)), np.add(pin, (0, 0, 0.06)), 0.018, p, 8)
    down = np.add(mid, (0, -0.20, 0.055))
    rod(kit, mesh, np.add(mid, (0, 0, 0.055)), down, 0.010, p, 6)
    lathe(kit, mesh, np.add(down, (0, 0.02, 0)), (0, -1, 0), [(0.012, 0), (0.034, 0.016), (0.036, 0.040), (0.018, 0.064), (0, 0.066)], p, 10)


def hoses(kit, mesh, e, hangs):
    """Brake pipe and reservoir pipe on either side, and the cables for heating and doors, as the wall of 1996 has them."""
    x, plane = END_X, HALF_LONG
    P = lambda d, y, z: (e * d, y, z)
    for s in (-1, 1):
        for z, colour in ((0.33, "#8f2a1e"), (0.47, "#a8872a")):
            z *= s
            box(kit, mesh, e * (x + 0.005), e * (x + 0.065), 0.865, 0.945, z - 0.028, z + 0.028, IRON.but(colour=colour, metal=0.1), 0.010)
            way = [P(x + 0.040, 0.87, z), P(x + 0.080, 0.74, z), P(x + 0.095, 0.55, z - s * 0.02), P(x + 0.060, 0.40, z - s * 0.05), P(x + 0.005, 0.44, z - s * 0.08), P(x - 0.015, 0.55, z - s * 0.09)] if hangs else \
                [P(x + 0.040, 0.87, z), P(x + 0.075, 0.74, z), P(x + 0.110, 0.60, z), P(plane, 0.545, z)]
            tube(kit, mesh, way, 0.021, RUBBER, 6, 3 if hangs else 2)
            if not hangs:
                rod(kit, mesh, P(plane - 0.05, 0.560, z), P(plane + 0.002, 0.545, z), 0.032, IRON, 8)
        z = s * 0.62
        box(kit, mesh, e * (x - 0.01), e * (x + 0.05), 0.80, 0.90, z - 0.05, z + 0.05, IRON, 0.010)
        way = [P(x + 0.03, 0.80, z), P(x + 0.10, 0.60, z), P(x + 0.10, 0.44, z + s * 0.08), P(x + 0.05, 0.40, z + s * 0.22), P(x + 0.02, 0.58, z + s * 0.32), P(x - 0.02, 0.74, z + s * 0.32)] if hangs else \
            [P(x + 0.03, 0.80, z), P(x + 0.08, 0.62, z), P(plane, 0.50 if s > 0 else 0.46, z)]
        tube(kit, mesh, way, 0.026, RUBBER, 6, 3 if hangs else 2)
    for z in (-0.12, 0.17):                                 # what hangs under the beam
        tube(kit, mesh, [P(x + 0.02, 0.86, z), P(x + 0.05, 0.62, z), P(x + 0.03, 0.42, z + 0.04)], 0.017, RUBBER, 5, 2)


def ends(kit):
    for e in (1, -1):
        cap(kit, e)
        buffers(kit, e)
        hook(kit, e)
        here = "ahead" if e > 0 else "behind"
        coupling(kit, f"coupled-{here}", e, False)
        coupling(kit, f"free-{here}", e, True)
        hoses(kit, f"held-{here}", e, False)
        hoses(kit, f"free-{here}", e, True)
