"""The rest of a car: its roof and what stands on it, its ends, what hangs under it, and the saloon."""
import numpy as np

from lib.kit import box, cut, grid, lathe, plate, rod, round_rect, rounded, tube
from lib.roof import insulator, pantograph

from nose import JOINT, curve, ease
from plan import *  # noqa: F403
from running import bogie

DECK = 3.74
# The grey moulding along either edge of the roof, from the gap over the side up and over: height and distance from the middle.
RAIL = np.array([(3.700, 1.310), (3.703, 1.350), (3.718, 1.378), (3.755, 1.388), (3.800, 1.368), (3.850, 1.320), (3.900, 1.248), (3.940, 1.160), (3.965, 1.075), (3.975, 1.010), (3.970, .975), (3.950, .955), (3.880, .948), (DECK, .945)])
RAIL_JOINTS = (5.155, 10.09)
ON_ROOF = dict(pan=PAN, insulator=INSULATOR, carbon=CARBON, steel=STEEL, rubber=RUBBER)


def roof(kit, car):
    x0, x1 = GAP, 15.17 if car == "end" else MIDDLE_M - GAP
    whole = kit.fine > 0.5
    for s in (1, -1):
        cuts = [x0, *RAIL_JOINTS, x1]
        for a, b in zip(cuts, cuts[1:]):
            c, d = a + (0.007 if a != x0 else 0), b - (0.007 if b != x1 else 0)
            grid(kit, "body", [[(x, y, s * z) for x in np.linspace(c, d, 3)] for y, z in RAIL], ROOFING, flip=s < 0, crease=35, whole=True)
        grid(kit, "body", [[(x, y - 0.010, s * (z - 0.012)) for x in (x0, x1)] for y, z in RAIL], GAP_, flip=s < 0, whole=True)
        # The gap between it and the side.
        grid(kit, "body", [[(x, y, s * z) for x in (x0, x1)] for y, z in ((EDGE, float(half(EDGE))), (EDGE - 0.004, 1.34), (3.702, 1.312))], GAP_, flip=s < 0, crease=20, whole=True)
        for d in DOORS:                                     # a lamp let into it over each door
            lathe(kit, "body", (d, 3.838, s * 1.325), (0, 0.55, s * 0.84), [(0.055, -0.04), (0.055, 0.016), (0.044, 0.020), (0.036, 0.016), (0, 0.014)], POD, 16)
    # The deck between, of sheet pressed into ribs lengthways.
    n = 23
    zs = np.linspace(-0.945, 0.945, 4 * n + 1) if whole else np.array([-0.945, 0.945])
    ys = DECK + np.where(np.arange(len(zs)) % 4 < 2, 0.0, 0.014) * whole
    grid(kit, "body", [[(x, y, z) for y, z in zip(ys, zs)] for x in (x0, x1)], DECKING, out=(0, 1, 0), crease=20, whole=True)
    air(kit)
    for x in (1.35, 3.10):                                  # low vents
        if not (car == "pantograph" and x < 5):
            plate(kit, "body", rounded([(x - 0.30, DECK), (x + 0.30, DECK), (x + 0.20, DECK + 0.15), (x - 0.20, DECK + 0.15)], 0.03, 2), 0.56, lambda u, v, h: np.stack([u, v, h - 0.28], -1), DECKING.but(colour="#55595a"), edge=0.03, back=True)
    if car != "end":
        for x in (11.3, 13.2):
            plate(kit, "body", rounded([(x - 0.30, DECK), (x + 0.30, DECK), (x + 0.20, DECK + 0.13), (x - 0.20, DECK + 0.13)], 0.03, 2), 0.56, lambda u, v, h: np.stack([u, v, h - 0.28], -1), DECKING.but(colour="#55595a"), edge=0.03, back=True)
    if car == "pantograph":
        high_voltage(kit)
    if car == "end":
        cab_roof(kit)


def air(kit):
    """The air conditioning: a casing with sloping sides, two fans under grilles in its top and intakes along it."""
    a, b = CASING
    top, foot = 4.183, DECK + 0.05
    base, lid = round_rect(a, -0.90, b, 0.90, 0.04, 2), round_rect(a + 0.36, -0.735, b - 0.36, 0.735, 0.04, 2)
    grey = POD
    n = len(base)
    rows = np.stack([np.c_[base[:, 0], np.full(n, foot), base[:, 1]], np.c_[lid[:, 0], np.full(n, top - 0.02), lid[:, 1]], np.c_[lid[:, 0] * 0.999 + 0.001 * lid[:, 0].mean(), np.full(n, top), lid[:, 1] * 0.985]])
    grid(kit, "body", np.concatenate([rows, rows[:, :1]], 1), grey.but(colour="#4c5250"), flip=True, crease=30, whole=True)
    v, f = cut(rows[-1][:, [0, 2]])
    kit.add("body", np.c_[v[:, 0], np.full(len(v), top), v[:, 1]], [tuple(t)[::-1] for t in f], grey.but(colour="#646a67"))
    box(kit, "body", a - 0.02, b + 0.02, foot - 0.05, foot + 0.004, -0.93, 0.93, IRON.but(grime=1), 0.006)
    rod(kit, "body", (b + 0.05, foot + 0.02, -0.86), (b + 0.05, foot + 0.02, 0.86), 0.022, grey, 8)
    rod(kit, "body", (a - 0.05, foot + 0.02, -0.86), (a - 0.05, foot + 0.02, 0.86), 0.022, grey, 8)
    mid = (a + b) / 2
    for x in (mid - 0.62, mid + 0.62):
        lathe(kit, "body", (x, top - 0.002, 0), (0, 1, 0), [(0.40, 0), (0.40, 0.010), (0.375, 0.014), (0.365, 0.004)], grey, 28)
        lathe(kit, "body", (x, top + 0.0015, 0), (0, 1, 0), [(0.368, 0), (0, 0.0)], DARK, 24)
        if kit.fine > 0.5:
            for r in (0.09, 0.16, 0.23, 0.30):
                lathe(kit, "body", (x, top + 0.004, 0), (0, 1, 0), [(r + 0.012, 0), (r + 0.010, 0.006), (r, 0.006), (r - 0.002, 0)], IRON, 24)
            for k in range(3):
                t = k * np.pi / 3
                rod(kit, "body", (x - 0.37 * np.cos(t), top + 0.010, -0.37 * np.sin(t)), (x + 0.37 * np.cos(t), top + 0.010, 0.37 * np.sin(t)), 0.006, IRON, 5)
    # Intakes with a mesh along both sides, in the slope.
    slope = lambda y: 0.90 - (y - foot) / (top - 0.02 - foot) * 0.165
    for s in (-1, 1):
        for x0, x1 in ((a + 0.45, a + 1.05), (mid - 0.86, mid - 0.32), (mid - 0.27, mid + 0.27), (mid + 0.32, mid + 0.86), (b - 1.05, b - 0.45)):
            at = lambda x, y, h, s=s: (x, y, s * (slope(y) + h))
            grid(kit, "body", [[at(x, y, 0.004) for x in (x0, x1)] for y in (3.90, 4.10)], DARK, flip=s < 0, whole=True)
            for (p, q, r, t) in ((x0, x1, 3.885, 3.90), (x0, x1, 4.10, 4.115), (x0 - 0.015, x0, 3.885, 4.115), (x1, x1 + 0.015, 3.885, 4.115)):
                grid(kit, "body", [[at(x, y, 0.010) for x in (p, q)] for y in (r, t)], grey.but(colour="#9aa09c"), flip=s < 0, whole=True)
            for x in np.linspace(x0, x1, 9)[1:-1] if kit.fine > 0.5 else ():
                grid(kit, "body", [[at(x + d, y, 0.007) for d in (-0.008, 0.008)] for y in (3.90, 4.10)], IRON, flip=s < 0, whole=True)


# The fairing over the cab: from its front edge up to its crest and down behind; ahead, height in the middle.
RISE = np.array([(16.410, 3.785), (16.402, 3.803), (16.365, 3.842), (16.28, 3.888), (16.15, 3.935), (16.0, 3.973), (15.8, 4.010), (15.6, 4.034), (15.4, 4.046), (15.165, 4.048)])


def cab_roof(kit):
    """Behind the shell the yellow goes on as a narrow strip, and a grey fairing rises out of it into the mouldings of the roof."""
    n = 49 if kit.fine > 0.5 else 25
    t = np.linspace(-1, 1, n)
    # The joint over the roof, a hand of yellow behind it, and beside the fairing down to the roof's edge.
    vs = np.linspace(4.55, 3.2, 28)
    j = curve(JOINT, vs)
    j = j[j[:, 1] < 3.7685]
    right = j[j[:, 1] >= EDGE - 0.002]
    right = np.vstack([right, [(16.476, EDGE, 1.380)]])
    line = np.vstack([right * [1, 1, -1], right[::-1][1:] if right[0, 2] else right[::-1][1:]])
    line = line[np.argsort(line[:, 2])]
    z = np.linspace(-1.380, 1.380, n)
    front = np.c_[np.interp(z, line[:, 2], line[:, 0]), np.interp(z, line[:, 2], line[:, 1]), z]
    k = np.abs(z) / 1.380
    rows = [front]
    for x in (16.42, 16.30, 16.20, 16.05, 15.85, 15.6, 15.35, 15.16):
        y = front[:, 1] + 0.055 * ease((16.5 - x) / 0.35) * (1 - k ** 4)
        rows.append(np.c_[np.minimum(np.full(n, x), front[:, 0] - 0.01 * (16.5 - x)), np.where(k > 0.999, EDGE, y), z])
    grid(kit, "body", np.array(rows), YELLOW, out=(0, 1, 0), crease=40, whole=True)
    grid(kit, "body", [front + [0.004, 0.0008, 0], front + [-0.004, 0.0008, 0]], GAP_, out=(0, 1, 0), whole=True)
    # The fairing: at each place its section grows into that of the mouldings' edge and the crest between them.
    m = 31 if kit.fine > 0.5 else 15
    rail = np.array([(3.712, 1.376), (3.755, 1.387), (3.800, 1.368), (3.850, 1.320), (3.900, 1.248), (3.940, 1.160), (3.966, 1.075), (3.99, 0.98), (4.012, .84), (4.034, .55), (4.048, .27), (4.055, 0.0)])
    length = np.r_[0, np.cumsum(np.hypot(*np.diff(rail, axis=0).T))]
    q = np.linspace(0, 1, m)
    ry, rz = (np.interp(q * length[-1], length, rail[:, i]) for i in (0, 1))
    grid_rows = []
    for x, y in RISE:
        w = ease((16.41 - x) / 0.90)
        wide = np.interp(x, [15.6, 15.9, 16.1, 16.28, 16.37, 16.41], [1.387, 1.366, 1.328, 1.25, 1.16, 1.08])
        low = np.interp(x, [15.2, 15.66, 15.93, 16.2, 16.41], [3.690, 3.690, 3.712, 3.742, 3.762])
        half_ = np.c_[np.full(m, x) - 0.08 * (rz / 1.387) ** 4 * (1 - w), low + (ry - ry[0]) / (ry[-1] - ry[0]) * (y - low), rz / 1.387 * wide]
        grid_rows.append(np.vstack([half_ * [1, 1, -1], half_[::-1][1:]]))
    first = grid_rows[0] * [1, 0, 1] + [0.004, 3.755, 0]
    grid(kit, "body", np.array([first, *grid_rows]), COWL, out=(0, 1, 0), crease=50, whole=True)
    last = grid_rows[-1]
    back = last * [1, 0, 1] + [0, DECK - 0.03, 0]
    grid(kit, "body", np.stack([last, last * [1, 1, 1] - [0.01, 0.006, 0], back - [0.01, 0, 0]]), COWL.but(grime=1), out=(-1, 0, 0), crease=50, whole=True)
    # Two dark strips over it to the foot of the aerials.
    for s in (-1, 1):
        zs = np.array([s * 0.80 - 0.055, s * 0.80 + 0.055])
        lines = []
        for row in grid_rows:
            o = np.argsort(row[:, 2])
            lines.append([(np.interp(v, row[o, 2], row[o, 0]), np.interp(v, row[o, 2], row[o, 1]) + 0.0035, v) for v in zs])
        jx = float(np.interp(0.8, [0, 1], [16.55, 16.515]))
        lines = [[(jx, 3.757, v) for v in zs], [(16.42, 3.786, v) for v in zs]] + lines
        grid(kit, "body", lines, COWL.but(colour="#2a2f34"), out=(0, 1, 0), crease=60, whole=True)
        x = 12.67
        box(kit, "body", x - 0.18, x + 0.18, DECK + 0.02, DECK + 0.10, s * 0.76 - 0.05, s * 0.76 + 0.05, DARK, 0.008)
        box(kit, "body", x - 0.03, x + 0.03, DECK + 0.10, DECK + 0.115, s * 0.76 - 0.20, s * 0.76 + 0.20, POD, 0.003)
        rod(kit, "body", (x, DECK + 0.11, s * 0.76), (x, DECK + 0.44, s * 0.76), 0.016, POD.but(colour="#8d9391"), 8, 0.012)
    # The grey box behind it with a round cover, and a low one.
    top = Paint("#7a807d", 0.5, 0.1, 0.6)
    plate(kit, "body", rounded([(13.60, DECK), (15.17, DECK), (15.12, 4.02), (13.68, 4.06)], 0.02, 2), 0.86, lambda u, v, h: np.stack([u, v, h - 0.43], -1), top, edge=0.02, back=True)
    lathe(kit, "body", (14.15, 4.045, 0.02), (0, 1, 0), [(0.15, 0), (0.15, 0.03), (0.13, 0.075), (0.10, 0.085), (0, 0.088)], top.but(colour="#5d6362"), 22)
    box(kit, "body", 12.15, 12.90, DECK + 0.01, DECK + 0.14, -0.30, 0.30, DECKING.but(colour="#5b6061"), 0.03)


def high_voltage(kit):
    """The pantograph over the car's inner end, and what the current goes through beside it."""
    pantograph(kit, "body", 1.55, DECK + 0.02, CONTACT_WIRE_M, 1, ON_ROOF)
    for x, z, h, r in ((2.95, -0.55, 0.30, 0.07), (2.95, -0.12, 0.30, 0.07), (3.55, 0.45, 0.32, 0.075), (4.25, -0.25, 0.30, 0.07), (4.85, 0.40, 0.30, 0.07), (4.85, -0.55, 0.30, 0.07)):
        insulator(kit, "body", x, z, DECK, DECK + h, INSULATOR, STEEL, 6, r)
    insulator(kit, "body", 2.85, 0.62, DECK, DECK + 0.40, Paint("#3b5f94", 0.3, 0, 0.3), STEEL, 7, 0.09)
    y = DECK + 0.335
    for path in ([(1.9, DECK + 0.45, 0.50), (2.4, y + 0.12, 0.60), (2.85, y + 0.10, 0.62)], [(2.85, y + 0.09, 0.62), (3.2, y + 0.04, 0.55), (3.55, y + 0.02, 0.45)], [(2.95, y, -0.55), (2.95, y, -0.12)], [(2.95, y, -0.12), (3.6, y + 0.03, -0.18), (4.25, y, -0.25)], [(4.25, y, -0.25), (4.55, y + 0.02, 0.1), (4.85, y, 0.40)], [(4.85, y, 0.40), (4.85, y, -0.55)]):
        tube(kit, "body", path, 0.013, STEEL, 7, 4)
    box(kit, "body", 3.25, 4.05, DECK, DECK + 0.20, -0.72, -0.38, POD, 0.02)
    rod(kit, "body", (3.30, DECK + 0.30, 0.10), (3.95, DECK + 0.30, 0.10), 0.085, INSULATOR, 14)
    for x in (3.30, 3.95):
        rod(kit, "body", (x - 0.03, DECK + 0.30, 0.10), (x + 0.03, DECK + 0.30, 0.10), 0.095, STEEL, 14)
        rod(kit, "body", (x, DECK, 0.10), (x, DECK + 0.23, 0.10), 0.04, POD, 8)


# ── Ends ───────────────────────────────────────────────────────────────────

def ends(kit, car):
    """The end walls, and the bellows round them as far as the middle of the joint, nearly as wide as the car."""
    p = CARS[car]
    for x, plane, out in [(GAP, 0.0, -1)] + ([(p["to"], MIDDLE_M, 1)] if car != "end" else []):
        ys = [FOOT - 0.008, *BENDS, 3.69]
        grid(kit, "body", [[(x, y, s * out * (float(half(max(y, 0.9))) - 0.0005)) for s in (1, -1)] for y in ys], SILVER.but(colour="#4a4d4f", grime=1, rough=0.6), whole=True)
        for y0, y1 in ((3.69, 3.96),):
            shape = [(-1.36, y0), (1.36, y0), (1.38, 3.76), (1.30, 3.85), (1.14, 3.94), (1.0, y1), (.93, y1), (.93, DECK - 0.002), (-.93, DECK - 0.002), (-.93, y1), (-1.0, y1), (-1.14, 3.94), (-1.30, 3.85), (-1.38, 3.76)]
            v, f = cut(np.array(shape))
            kit.add("body", np.c_[np.full(len(v), x + out * 0.001), v[:, 1], v[:, 0] * (1 if out < 0 else 1)], [tuple(t)[::1 if out < 0 else -1] for t in f], DARK)
        folds = 7 if kit.fine > 0.5 else 3
        last = None
        for i, d in enumerate(np.linspace(0, 1, folds)):
            k = -0.030 * (i % 2)
            w = 1.475 + k
            ring = rounded([(-w + 0.05, 0.915 - k), (w - 0.05, 0.915 - k), (w, 1.10), (w, 3.10), (w - 0.10, 3.45 + k), (w - 0.33, 3.63 + k), (-w + 0.33, 3.63 + k), (-w + 0.10, 3.45 + k), (-w, 3.10), (-w, 1.10)], 0.10, 3)
            at = x + (plane - x) * d
            pts = np.c_[np.full(len(ring), at), ring[:, 1], ring[:, 0]]
            if last is not None:
                n = len(ring)
                faces = [(j, (j + 1) % n, n + (j + 1) % n, n + j) for j in range(n)]
                kit.add("body", np.vstack([last, pts]), [f if out < 0 else f[::-1] for f in faces], BELLOWS, crease=20)
            last = pts
        # The floor of the joint, and cables that sag across it.
        box(kit, "body", x, plane, 0.82, 0.935, -1.39, 1.39, UNDER, 0)
        for i, z in enumerate((-0.95, -0.82, 0.80, 0.92)):
            tube(kit, "body", [(x, 0.80, z), (x + out * 0.10, 0.70 - 0.03 * (i % 2), z), (plane, 0.655 - 0.03 * (i % 2), z)], 0.018, RUBBER.but(grime=1), 6, 3)


# ── Under the floor ────────────────────────────────────────────────────────

def under(kit, car):
    p = CARS[car]
    x0, x1 = GAP, p["to"] if car != "end" else 16.60
    box(kit, "body", x0, x1, 0.852, 0.893, -1.405, 1.405, UNDER, 0)
    a, b = 2.24, 13.0 if car == "end" else MIDDLE_M - 2.24
    box(kit, "body", a, b, 0.600, 0.640, -1.36, 1.36, UNDER, 0)
    for x, d in ((a, -1), (b, 1)):
        plate(kit, "body", [(-1.40, 0.600), (1.40, 0.600), (1.40, 0.87), (-1.40, 0.87)], 0.02, lambda u, v, h, x=x, d=d: np.stack([x + d * h, v, u], -1), UNDER)
    # The equipment stands lower, with slanting ends, as from the side.
    for c, d, low in ((9.0, 12.36, 0.31), (4.0, 8.30, 0.33)) if car == "end" else ((3.6, 6.9, 0.33), (7.4, 11.7, 0.30)):
        for z0, z1 in ((-1.24, -0.12), (0.10, 1.22)):
            shape = [(c, 0.62), (c + 0.50, low), (d, low), (d, 0.62)]
            plate(kit, "body", shape, z1 - z0, lambda u, v, h, z0=z0: np.stack([u, v, z0 + h], -1), UNDER.but(colour="#4a4038"), edge=0.015, back=True)
        if kit.fine > 0.5:
            for x in np.arange(c + 0.9, d - 0.2, 0.75):
                box(kit, "body", x - 0.012, x + 0.012, low - 0.012, 0.61, -1.255, 1.235, UNDER, 0.003)
    for z in (-0.04, 0.03):
        tube(kit, "body", [(a, 0.585, z), (b, 0.585, z)], 0.018, IRON, 6, 0)
    if car == "end":
        bogie(kit, 0.0, True)
        bogie(kit, BOGIE_END, False)
        box(kit, "body", BOGIE_END - 0.3, BOGIE_END + 0.3, 0.80, 0.87, -1.0, 1.0, UNDER, 0)
        box(kit, "body", 16.60, 17.0, 0.852, 0.89, -1.38, 1.38, UNDER, 0)
    elif car == "pantograph":
        bogie(kit, 0.0, True)


# ── The saloon ─────────────────────────────────────────────────────────────

LAMP_SCALE = 5                                             # what stands inside has, instead of its dirt, how high the lamps over it are: metres in this many


def saloon(kit, car):
    """One long room under two rows of lamps, as its windows show it: red seats in bays, yellow posts by the doors."""
    p = CARS[car]
    lamps, floor, top, inner = 3.24, 1.09, 3.30, 1.46
    a, b = GAP + 0.03, p["to"] - 0.05
    L = lamps / LAMP_SCALE
    wall, ceiling, ground, seat, shell, post = (Paint(c, grime=L) for c in ("#a3a49e", "#a9a9a2", "#54585c", "#8a1f26", "#5a6067", "#c98a14"))
    low, high = SILL - 0.02, HEAD + 0.02
    lit = lambda rows, paint, out: grid(kit, "lit", rows, paint, out=out, whole=True)
    for s in (-1, 1):
        tall = INNER[1 if s > 0 else 0]
        edges = [a, *(d + e * DOOR_HALF for d in DOORS for e in (-1, 1)), b]
        for c, d in zip(edges[::2], edges[1::2]):
            lit([[(c, y, s * inner), (d, y, s * inner)] for y in (floor, low)], wall, (0, 0, -s))
            cuts = [c, *(tall if c < tall[0] < d else ()), d]
            for u0, u1 in zip(cuts, cuts[1:]):
                y0 = TALL + 0.02 if abs(u0 - tall[0]) < 0.01 else high
                lit([[(u, y, s * min(inner, float(half(y)) - 0.05)) for u in (u0, u1)] for y in (y0, top)], wall, (0, 0, -s))
        for d in DOORS:
            for e in (-1, 1):
                lit([[(d + e * DOOR_HALF, y, s * z) for z in (inner - 0.02, HALF_M - 0.09)] for y in (floor, DOOR_Y[1] - 0.03)], wall, (-e, 0, 0))
                rod(kit, "lit", (d + e * (DOOR_HALF - 0.055), 1.55, s * 1.43), (d + e * (DOOR_HALF - 0.055), 2.75, s * 1.43), 0.020, post, 8)
                x = d + e * (DOOR_HALF + 0.16)
                rod(kit, "lit", (x, floor, s * 0.62), (x, top, s * 0.62), 0.018, post, 8)
                rod(kit, "lit", (x, 1.95, s * 0.62), (x, 1.95, s * inner), 0.016, post, 6)
                box(kit, "lit", x - 0.015, x + 0.015, floor + 0.25, 1.95, s * 0.75, s * inner, shell, 0)
            lit([[(u, y, s * z) for u in (d - DOOR_HALF, d + DOOR_HALF)] for y, z in ((DOOR_Y[1] - 0.03, HALF_M - 0.09), (DOOR_Y[1] - 0.03, inner - 0.02), (top, inner - 0.02))], wall, (0, -1, -s))
            lit([[(d - DOOR_HALF, floor, s * z), (d + DOOR_HALF, floor, s * z)] for z in (inner - 0.02, HALF_M - 0.09)], Paint("#b9a21f", grime=L), (0, 1, 0))
        box(kit, "lamp", a + 0.1, b - 0.1, lamps, lamps + 0.04, s * 0.50, s * 0.62, wall, 0)
    lit([[(x, top, -1.49), (x, top, 1.49)] for x in (a, b)], ceiling, (0, -1, 0))
    lit([[(x, floor, -inner), (x, floor, inner)] for x in (a, b)], ground, (0, 1, 0))
    for x, e in ((a, 1), (b, -1)):
        lit([[(x, y, z) for z in (-inner, inner)] for y in (floor, top)], wall if x == b and car == "end" else shell, (e, 0, 0))
    # Backs on the lines between the bays, a seat before each.
    for x, ways in ((6.005, (1, -1)), (7.655, (1, -1)), (9.305, (1, -1)), (4.355, (1,)), (10.955, (-1,)), (0.42, (1,)), (1.97, (-1,)), (13.35, (1,)), (14.90, (-1,))):
        if x > b - 0.1:
            continue
        for way in ways:
            for z in (-1.18, -0.70, 0.70, 1.18):
                shape = rounded([(z - 0.21, 1.50), (z + 0.21, 1.50), (z + 0.20, 2.05), (z + 0.13, 2.27), (z - 0.13, 2.27), (z - 0.20, 2.05)], 0.05, 2)
                lean = lambda u, v, h, way=way: np.stack([x + way * (0.13 - 0.10 * (v - 1.5) + h - 0.055), v, u], -1)
                plate(kit, "lit", shape, 0.055, lean, seat, edge=0.0, back=True)
                box(kit, "lit", min(x + way * 0.10, x + way * 0.54), max(x + way * 0.10, x + way * 0.54), 1.43, 1.53, z - 0.21, z + 0.21, seat, 0)
