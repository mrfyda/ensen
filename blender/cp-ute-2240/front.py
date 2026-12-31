"""The moulded yellow front that was set on the steel cars: a middle panel with the windscreen, a hood on either side that runs back over the
shoulder of the roof, the dark cowl with the sign, and the steel apron under them."""
import math

import numpy as np

from lib.kit import box, cut, grid, grown, lathe, rod, round_rect, rounded, tube
from lib.skin import Surface

from plan import *  # noqa: F403

SEAM, FOOT_Y, JOINT_Y = 1.325, 1.305, 3.135                  # the seam between middle and hood; the foot of the yellow; its joint under the cowl
BOW, ROUND = 0.18, 2.2                                      # how far the middle stands ahead of its seams, and how that falls off
# Metres ahead of the inner end at the seams, up the front and back over the roof.
SEAM_LINE = np.array([(22.911, 1.305), (22.934, 1.45), (22.960, 1.65), (22.984, 1.95), (22.994, 2.2), (22.996, 2.6), (22.992, 3.0), (22.985, 3.17), (22.976, 3.30), (22.955, 3.42), (22.910, 3.53), (22.835, 3.63), (22.745, 3.695), (22.650, 3.724), (22.5, 3.729), (22.2, 3.729), (21.92, 3.727), (21.70, 3.725), (21.49, 3.722)])
# The same where the yellow goes under the cowl, 0.85 m from the middle.
UNDER_COWL = np.array([(23.075, 3.135), (23.052, 3.25), (23.025, 3.38), (22.978, 3.52), (22.925, 3.63), (22.86, 3.72), (22.785, 3.79), (22.70, 3.832), (22.60, 3.846), (22.5, 3.848), (22.40, 3.846)])
COWL_HALF = 0.852
# The cowl itself, in the middle and at its edges.
COWL_BOW, COWL_DROP, COWL_ROLL = 0.062, 0.030, 0.062         # what its face falls back and down towards the sides, and the width of its rolled edge
COWL_MID = np.array([(23.05, 3.133), (23.160, 3.132), (23.178, 3.155), (23.182, 3.25), (23.181, 3.36), (23.170, 3.47), (23.142, 3.58), (23.090, 3.69), (23.010, 3.785), (22.905, 3.86), (22.79, 3.902), (22.66, 3.918), (22.52, 3.918), (22.42, 3.912)])
COWL_EDGE = np.array([(22.97, 3.133), (23.098, 3.132), (23.110, 3.150), (23.092, 3.25), (23.066, 3.36), (23.034, 3.47), (22.985, 3.58), (22.923, 3.70), (22.850, 3.795), (22.765, 3.852), (22.68, 3.874), (22.58, 3.878), (22.48, 3.866), (22.40, 3.852)])
SIGN = (0.812, 3.182, 3.506)
GLASS_AT = (1.213, 2.0745, 3.014)
DEEP = 0.125                                               # how far behind the front the windscreen is
LAMPS = ((1.1045, 1.620, 0.083, "head"), (0.878, 1.534, 0.063, "marker"), (0.671, 1.485, 0.063, "tail"))
CHIN = np.array([(1.332, 1.955), (1.181, 1.868), (1.059, 1.787), (0.937, 1.716), (0.840, 1.677), (0.694, 1.648), (0.457, 1.6395)])
STRIPES = ((1.40, 1.030), (0.762, 0.470), (0.175, -0.127), (-0.422, -0.719), (-1.018, -1.40))
SCREWS = ((1.246, 1.818), (0.512, 1.556))


def curve(table):
    """x at a height, through a table of (x, y), without corners."""
    x, y = np.asarray(table, float).T
    m = np.gradient(x, y)

    def at(v):
        v = np.clip(np.asarray(v, float), y[0], y[-1])
        i = np.clip(np.searchsorted(y, v) - 1, 0, len(y) - 2)
        h = y[i + 1] - y[i]
        t = (v - y[i]) / h
        return (1 + 2 * t) * (1 - t) ** 2 * x[i] + t * (1 - t) ** 2 * h * m[i] + t * t * (3 - 2 * t) * x[i + 1] + t * t * (t - 1) * h * m[i + 1]
    return at


seam_x = curve(SEAM_LINE[:10])
bow = lambda u: BOW * (1 - np.clip(np.abs(u) / SEAM, 0, 1.1) ** ROUND)


class Middle(Surface):
    """The front between its seams, over (-z, y): as one stands before it. `back` metres behind it, for the windscreen."""
    round = True

    def __init__(self, back=0.0):
        self.back = back

    def base(self, u, v):
        u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float))
        return np.stack([seam_x(v) + bow(u) - self.back, v, -u], -1)


def along(path, n):
    """So many points at even steps along a path."""
    p = np.asarray(path, float)
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
    return np.c_[[np.interp(np.linspace(0, s[-1], n), s, p[:, k]) for k in range(p.shape[1])]].T


def smoothed(path, per=5):
    from lib.kit import smooth_path
    return smooth_path(path, per)


class Hood(Surface):
    """The yellow beside the middle, over (x, y): how far out it stands goes by how far in it is from the seam."""
    round = True
    REACH, OUT = 0.42, 1.612

    def __init__(self, side):
        self.side = self.turn = side
        ys = np.linspace(FOOT_Y, 3.30, 30)                 # up to there the very line of the middle's edge
        self.line = np.vstack([np.c_[seam_x(ys), ys], smoothed(SEAM_LINE[8:], 5)[1:]])

    def inward(self, u, v):
        p, q = self.line[:-1], self.line[1:]
        at = np.stack([np.asarray(u, float), np.asarray(v, float)], -1)[..., None, :]
        t = np.clip(((at - p) * (q - p)).sum(-1) / ((q - p) ** 2).sum(-1), 0, 1)
        near = np.linalg.norm(at - p - t[..., None] * (q - p), axis=-1)
        i = near.argmin(-1)
        a, d = p[i], q[i] - p[i]
        way = d[..., 0] * (np.asarray(v) - a[..., 1]) - d[..., 1] * (np.asarray(u) - a[..., 0])
        return near.min(-1) * np.where(way >= 0, 1, -1)

    def base(self, u, v):
        u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float))
        t = np.clip(self.inward(u, v) / self.REACH, 0, 1)
        ear = np.clip((v - 3.12) / 0.16, 0, 1)
        out = self.OUT + 0.016 * ear * ear * (3 - 2 * ear)
        z = SEAM + (out - SEAM) * (1 - (1 - t) ** 2.4)
        # Behind the front it lies on the shoulder of the roof.
        back = np.clip((22.75 - u) / 0.45, 0, 1)
        z = z + np.maximum(half(v) + 0.024 - z, 0) * (v > 3.2) * back * back * (3 - 2 * back)
        return np.stack([u, v, self.side * z], -1)

    def ring(self, d):
        """The seam moved inwards by `d`."""
        p = self.line
        n = np.gradient(p, axis=0)
        n /= np.linalg.norm(n, axis=1, keepdims=True)
        return p + np.c_[-n[:, 1], n[:, 0]] * d


# The hood's other edge: up the steel side, round the corner, and back under the ear to its tip.
HOOD_EDGE = np.vstack([[(22.580, FOOT_Y), (22.572, 2.0), (22.565, 2.94)], rounded([(22.56, 3.05), (22.54, 3.208), (22.40, 3.208)], [0, 0.055, 0], 5)[1:-1], [(x, 3.208) for x in np.linspace(22.35, 21.90, 6)],
                       smoothed([(21.857, 3.209), (21.750, 3.228), (21.670, 3.278), (21.605, 3.375), (21.566, 3.475), (21.553, 3.58), (21.532, 3.66), (21.49, 3.722)], 3)])


def hood(kit, side):
    skin = Hood(side)
    seam = skin.line
    under = np.c_[np.linspace(HOOD_EDGE[0, 0], seam[0, 0], 15), np.full(15, FOOT_Y)]
    outline = np.vstack([seam, HOOD_EDGE[::-1][1:], under[1:-1]])          # anticlockwise as x runs right: up the front, back over the top, down the rear
    steps = [0.06, 0.12, 0.19, 0.28, 0.40]
    lines = []
    for d in steps if kit.fine > 0.5 else steps[1::2]:
        ring = skin.ring(d)
        lines.append(ring[inside(ring, outline)])
    chains = [q for q in lines if len(q) > 1] + [[(22.2, y), (22.57, y)] for y in ()]
    (x0, y0), (x1, y1) = outline.min(0), outline.max(0)
    grid_lines = [np.array([(x, y0), (x, y1)]) for x in (21.8, 22.1, 22.4, 22.7)] + [np.array([(x0, y), (x1, y)]) for y in (1.6, 1.9, 2.2, 2.5, 2.8, 3.1, 3.16, 3.22, 3.28, 3.4)]
    v, f = cut(outline, (), (), chains + grid_lines)
    points, normals = skin.at(v[:, 0], v[:, 1]), skin.normal(v[:, 0], v[:, 1])
    kit.add("body", points, skin._way(f), YELLOW, normals)
    # Its edges, back to the steel and down under the seam.
    skin.sweep(kit, "body", HOOD_EDGE, [(-0.002, -0.050), (-0.002, -0.003), (0, 0)], YELLOW, closed=False, crease=60)
    lip = skin.base(seam[:, 0], seam[:, 1])
    n = skin.ring(1.0) - skin.ring(0.0)
    inwards = np.c_[n[:, 0], n[:, 1], np.zeros(len(n))]
    grid(kit, "body", np.stack([lip, lip + inwards * 0.004 + [0, 0, -side * 0.004], lip + inwards * 0.03 + [0, 0, -side * 0.006]], 1), YELLOW.but(grime=1), out=None, flip=side < 0, crease=60, whole=True)
    foot = skin.base(under[:, 0], under[:, 1])
    grid(kit, "body", np.stack([foot, foot * [1, 1, 0.985], foot * [1, 1, 0.94] - [0.02, 0, 0]]), YELLOW.but(grime=1), out=(0, -1, 0), crease=60, whole=True)
    if kit.fine > 0.5:
        for x, y in ((22.545, 3.07), (22.60, 2.40), (22.603, 2.24), (22.606, 1.98), (22.606, 1.72), (22.606, 1.42), (22.18, 3.262), (21.92, 3.262)):
            lathe(kit, "body", skin.at(x, y), skin.normal(x, y), [(0.011, 0), (0.010, 0.0025), (0.006, 0.003), (0.004, 0.0005), (0, 0.0005)], IRON, 6, crease=180)


def cap(kit, side):
    """The yellow over the brow, from the seam in to under the cowl, back to a slant edge on the roof."""
    outer, inner = smoothed(SEAM_LINE[7:], 6), smoothed(UNDER_COWL, 6)
    outer = np.vstack([[(float(seam_x(JOINT_Y)), JOINT_Y)], outer[outer[:, 1] > JOINT_Y + 0.004] if False else outer[(outer[:, 1] > JOINT_Y + 0.004) | (outer[:, 0] < 22.9)]])
    ends = np.interp(np.linspace(0, 1, 9), [0, 0.28, 0.5, 0.72, 0.88, 1], [22.42, 22.30, 22.12, 21.86, 21.66, 21.49])
    rows, m = [], 34 if kit.fine > 0.5 else 20
    a, b = along(inner, 90), along(np.vstack([outer]), 90)
    # Along both lines points answer to each other by how far round the bend they are.
    turn = lambda p: np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]
    cols = []
    for k, w in enumerate(np.linspace(0, 1, 9)):
        z = COWL_HALF - 0.03 + (SEAM - COWL_HALF + 0.03) * w
        t = np.clip((z - COWL_HALF) / (SEAM - COWL_HALF), 0, 1) ** 1.35
        front = np.array([(np.interp(y, UNDER_COWL[:7, 1], UNDER_COWL[:7, 0]), y) for y in np.linspace(JOINT_Y, 3.70, 12)])
        # Each lengthwise line: up the front, round the bend, along the roof.
        p = np.array([a[i] * (1 - t) + b[j] * t for i, j in pair(a, b)])
        keep = p[p[:, 0] > ends[k]]
        tail = np.array([[ends[k], np.interp(ends[k], p[::-1, 0], p[::-1, 1]) if ends[k] > p[-1, 0] else roof_y(z) + 0.02]])
        cols.append(np.c_[along(np.vstack([keep, tail]), m), np.full(m, z * side)])
    q = np.array(cols).transpose(1, 0, 2)
    grid(kit, "body", q, YELLOW, flip=side > 0, crease=40, whole=True)
    # Its rear edge goes down to the ribs.
    edge = q[-1]
    grid(kit, "body", np.stack([edge, edge - [0.002, 0.004, 0], edge - [0.002, 0.05, 0]]), YELLOW, out=(-1, 0, 0), crease=60, whole=True)
    return q


def pair(a, b):
    """Which point of one line answers to which of the other: by the way they look, then by how far along they are."""
    def key(p):
        d = np.gradient(p, axis=0)
        ang = np.unwrap(np.arctan2(d[:, 1], d[:, 0]))
        s = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]
        return (ang - ang[0]) / (ang[-1] - ang[0]) + 0.25 * s / s[-1]
    ka, kb = np.maximum.accumulate(key(a)), np.maximum.accumulate(key(b))
    grid_ = np.linspace(0, 1.25, 70)
    return list(zip(np.clip(np.searchsorted(ka, grid_), 0, len(a) - 1), np.clip(np.searchsorted(kb, grid_), 0, len(b) - 1)))


def roof_y(z):
    y = np.linspace(CANT, ROOF_M, 400)
    return float(np.interp(-abs(z), -half(y), y))


def cowl(kit):
    """The dark hood over the sign."""
    n, m = (30, 19) if kit.fine > 0.5 else (12, 9)
    mid, edge = along(smoothed(COWL_MID, 6), n), along(smoothed(COWL_EDGE, 6), n)
    ys = np.linspace(-1, 1, m)
    ys = np.sign(ys) * (1 - (1 - np.abs(ys)) ** 1.8)
    cols = []
    for k in ys:
        roll = np.clip(1 - (1 - abs(k)) * COWL_HALF / COWL_ROLL, 0, 1)
        t = 1 - np.sqrt(1 - roll * roll)
        rise = np.clip((mid[:, 1] - 3.55) / 0.35, 0, 1)
        p = (mid - np.c_[COWL_BOW * (1 - 0.6 * rise), COWL_DROP * rise] * abs(k) ** ROUND) * (1 - t) + edge * t
        cols.append(np.c_[p, np.full(n, k * COWL_HALF)])
    q = np.array(cols).transpose(1, 0, 2)
    # The sign's box is let into it: rows between are left out there, which its frame covers.
    x_at = lambda y, z: np.interp(y, *(q[1:n // 2, np.abs(ys * COWL_HALF - z).argmin(), i] for i in (1, 0)))
    w, y0, y1 = SIGN
    low = [i for i in range(n) if q[i, m // 2, 1] <= y0 or q[i, m // 2, 0] < 22.9 or q[i, m // 2, 1] >= y1]
    first_above = next(i for i in range(n) if q[i, m // 2, 1] >= y1)
    above, below = q[first_above:], q[:next(i for i in range(n) if q[i, m // 2, 1] > y0)]
    grid(kit, "body", above, COWL, flip=True, crease=45, whole=True)
    grid(kit, "body", below, COWL, flip=True, crease=45, whole=True)
    for s in (-1, 1):                                       # beside the sign, and the rolled edge on to the yellow
        column = q[:, -1 if s > 0 else 0]
        rows = [column + [0, 0, 0], column + [-0.006, -0.004, s * 0.007], column + [-0.020, -0.010, s * 0.010], column + [-0.06, -0.034, s * 0.010]]
        grid(kit, "body", np.array(rows).transpose(1, 0, 2), COWL.but(colour="#242322"), flip=s > 0, crease=50, whole=True)
    sides = q[len(below) - 1:first_above + 1]
    for s in (-1, 1):
        zs = [i for i in range(m) if s * ys[i] * COWL_HALF > w - 0.012]
        block = sides[:, zs] if len(zs) > 1 else None
        inner = np.stack([row_at(q, i, ys, s * (w - 0.01)) for i in range(len(below) - 1, first_above + 1)])
        outer = np.stack([q[i, -1 if s > 0 else 0] for i in range(len(below) - 1, first_above + 1)])
        grid(kit, "body", np.stack([inner, outer], 1), COWL, flip=s > 0, crease=45, whole=True)
    sign(kit, q, ys, below[-1], above[0])
    # Behind, it ends on the roof before the air conditioning.
    last = q[-1]
    grid(kit, "body", np.stack([last, last - [0.004, 0.006, 0], last - [0.004, 0.09, 0]]), COWL, out=(-1, 0, 0), crease=60, whole=True)
    return q


def row_at(q, i, ys, z):
    return np.array([np.interp(z, ys * COWL_HALF, q[i, :, k]) for k in range(3)])


def sign(kit, q, ys, foot, head):
    """The destination sign: a frame of black in the cowl, and dark glass set back in it."""
    w, y0, y1 = SIGN
    face = SignFace()
    outer, inner = round_rect(-w, y0, w, y1, 0.012), round_rect(-w + 0.040, y0 + 0.036, w - 0.040, y1 - 0.040, 0.006, 2)
    black = Paint("#171615", 0.45, 0.1, 0.3)
    face.sweep(kit, "body", inner, [(0, -0.030), (0, 0.004), (0.003, 0.007), (0.030, 0.007), (0.036, 0.002), (0.046, -0.02), (0.07, -0.05)], black)
    face.panel(kit, "body", grown(inner, 0.003), Paint("#0b0c0d", 0.06, 0, 0.15), h=-0.022, step=(0.15, 0.2))
    if kit.fine > 0.5:
        for x in np.linspace(-w + 0.08, w - 0.08, 7):
            for y in (y0 + 0.018, y1 - 0.020):
                lathe(kit, "body", face.at(x, y, 0.007), face.normal(x, y), [(0.006, 0), (0, 0.002)], STEEL.but(rough=0.5), 5, crease=180)
    face.panel(kit, "mark-sign", round_rect(-0.76, 3.222, 0.76, 3.464, 0), None, h=-0.019, step=(0.15, 0.2))
    # Round the frame the cowl turns in to it.
    for line, y in ((foot, y0 + 0.004), (head, y1 - 0.004)):
        z = np.clip(line[:, 2], -w - 0.02, w + 0.02)
        back = np.c_[face.base(-z, np.full(len(z), y))[:, 0] - 0.018, np.full(len(z), y), z]
        grid(kit, "body", np.stack([line, back]), COWL.but(colour="#1d1c1b"), out=(0.3, 1 if y < 3.3 else -1, 0), crease=60, whole=True)
    for s in (-1, 1):
        ys_ = np.linspace(y0, y1, 6)
        rim = np.array([front_of(q, ys, y, s * (w - 0.01)) for y in ys_])
        back = np.c_[face.base(np.full(6, -s * w), ys_)[:, 0] - 0.03, ys_, np.full(6, s * (w - 0.012))]
        grid(kit, "body", np.stack([rim, back], 1), COWL.but(colour="#1d1c1b"), out=(0.2, 0, -s), crease=60, whole=True)


def front_of(q, ys, y, z):
    line = np.array([row_at(q, i, ys, z) for i in range(1, len(q))])
    i = int(np.argmax(line[:, 1] >= y))
    a, b = line[max(i - 1, 0)], line[i]
    t = 0 if b[1] == a[1] else np.clip((y - a[1]) / (b[1] - a[1]), 0, 1)
    return a + (b - a) * t


class SignFace(Surface):
    """Upright, and bowed as the cowl is."""
    round = True

    def base(self, u, v):
        return np.stack([23.160 - COWL_BOW * np.clip(np.abs(u) / COWL_HALF, 0, 1.2) ** ROUND - 0.06 * np.clip(v - 3.36, 0, 1), v, -u], -1)


def front(kit):
    mid = Middle()
    holes = []
    z, y0, y1 = GLASS_AT
    pane = round_rect(-z, y0, z, y1, 0.035)
    glass(kit, pane)
    # The yellow jambs slant in to the glass, the head overhangs it, and the sill falls away to the front.
    mouth = np.array(rounded([(-1.292, 2.034), (1.292, 2.034), (1.292, 3.024), (-1.292, 3.024)], 0.05, 5))
    deep = Middle(DEEP)
    a, b = even(mouth, 92), even(grown(pane, 0.004), 92)
    holes.append(a)
    ring = lambda s, p, h: s.at(p[:, 0], p[:, 1], h)
    lip = [ring(mid, grown(a, 0.006), -0.004), ring(mid, a, 0.0), ring(mid, a * 0.92 + b * 0.08, -0.004), ring(mid, a * 0.80 + b * 0.20, -0.016), ring(deep, b, 0.004), ring(deep, b, -0.03)]
    q = np.array([np.vstack([r, r[:1]]) for r in lip])
    grid(kit, "body", q, YELLOW.but(grime=0.8), crease=50, whole=True)

    left = np.vstack([CHIN, CHIN[::-1] * [-1, 1]])            # the lower edge of the panel with the stripes, seen from ahead
    chin = np.c_[-left[:, 0], left[:, 1]]
    joint = np.array([p for p in chin])
    panel = np.vstack([chin, [(SEAM, 2.0286), (-SEAM, 2.0286)]])
    zones = []
    for z0, z1 in STRIPES:
        lean = lambda y: 0.70 * (2.0286 - y)
        stripe = np.array([(-z1 + lean(1.55), 1.55), (-z1, 2.0286), (-z0, 2.0286), (-z0 + lean(1.55), 1.55)])
        zones.append((clipped(stripe, panel), Paint("#17171a", 0.42, 0, 0.5)))
    for s in (-1, 1):
        holes += lamps(kit, mid, s)
    across = np.linspace(-SEAM, SEAM, 41)
    outline = [*((u, FOOT_Y) for u in across), *((u, JOINT_Y - 0.004) for u in across[::-1])]
    mid.panel(kit, "body", outline, YELLOW, holes, zones, step=(0.15, 0.15), levels=[1.45, 1.65, 1.945, 2.2, 2.6, 3.0])
    # Seams and joints: dark lines between the mouldings.
    line = lambda path, wide=0.009: mid.sweep(kit, "body", path, [(-wide / 2, 0.0008), (0, 0.0016), (wide / 2, 0.0008)], SEAM_INK, closed=False)
    line(chin)
    for s in (-1, 1):
        line([(s * 0.427, FOOT_Y), (s * 0.427, 1.6395)])
        line([(s * (SEAM - 0.002), y) for y in np.r_[np.arange(FOOT_Y, JOINT_Y, 0.12), JOINT_Y]], 0.012)
        for z_, y in SCREWS:
            lathe(kit, "body", mid.at(s * z_, y), mid.normal(s * z_, y), [(0.021, 0), (0.021, 0.002), (0.015, 0.0025), (0.013, 0.0005), (0.008, 0.0005), (0.006, 0.003), (0, 0.003)], Paint("#8a6a2a", 0.4, 0.3, 0.6), 10)
    grid(kit, "body", mid.base(across[None], np.array([JOINT_Y - 0.004, JOINT_Y + 0.001])[:, None]) - np.array([[[0, 0, 0]], [[0.05, 0, 0]]]), YELLOW.but(colour="#8a5a0c"), out=(1, 0.5, 0), whole=True)
    # The foot of the yellow turns in, and there is a dark gap over the apron.
    foot = mid.base(across, np.full(41, FOOT_Y))
    grid(kit, "body", np.stack([foot - [0.10, 0.0, 0], foot - [0.006, 0.003, 0], foot, foot + [-0.004, 0.008, 0]]), YELLOW.but(grime=1), out=(0, -1, 0), crease=60, whole=True)
    for s in (1, -1):
        hood(kit, s)
        cap(kit, s)
    cowl(kit)
    brow = np.linspace(-SEAM, SEAM, 21)
    grid(kit, "body", np.stack([mid.base(brow, np.full(21, JOINT_Y - 0.01)) - [0.03, 0, 0], np.c_[np.full(21, 22.98), np.full(21, 3.2), -brow]]), GAP, out=(1, 0, 0), whole=True)
    apron(kit)
    wipers(kit)
    marks(kit, mid)


SEAM_INK = Paint("#4a3107", 0.8, 0, 0.6)


def even(path, n):
    """A closed outline as so many points, its corners kept, beginning near its lower left."""
    p = np.asarray(path, float)
    i = int(np.argmin(p[:, 0] + p[:, 1]))
    p = np.vstack([p[i:], p[:i], p[i:i + 1]])
    ang = np.unwrap(np.arctan2(p[:, 1] - p[:, 1].mean(), (p[:, 0] - p[:, 0].mean()) * 0.42))
    return np.c_[[np.interp(np.linspace(ang[0], ang[0] + 2 * np.pi, n, endpoint=False), ang, p[:, k]) for k in (0, 1)]].T


def clipped(shape, by):
    """A convex-edged outline cut to another, by Sutherland and Hodgman; `shape` is the convex one."""
    out = [tuple(p) for p in by]
    q = np.asarray(shape, float)
    if ((q[:, 0] * np.roll(q[:, 1], -1) - np.roll(q[:, 0], -1) * q[:, 1]).sum()) < 0:
        q = q[::-1]
    for a, b in zip(q, np.roll(q, -1, 0)):
        given, out = out, []
        side = lambda p: (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])
        for p, r in zip(given, given[1:] + given[:1]):
            sp, sr = side(p), side(r)
            if sp >= 0:
                out.append(p)
            if (sp >= 0) != (sr >= 0):
                t = sp / (sp - sr)
                out.append((p[0] + (r[0] - p[0]) * t, p[1] + (r[1] - p[1]) * t))
    return np.array(out)


def lamps(kit, mid, s):
    """Headlamp, a marker that is not used and the tail lamp, each in a hollow of the moulding. Lenses that light are meshes of their own."""
    holes, least = [], kit.least
    kit.least = 0.0                                         # nor are they left out further off, or one would look through the hollows
    for z, y, r, name in LAMPS:
        u = -s * z
        hole = round_rect(u - r * 1.28, y - r * 1.28, u + r * 1.28, y + r * 1.28, 9, 6)
        holes.append(hole)
        flat = [(-r * 0.28, -0.075), (-r * 0.28, -0.034), (-r * 0.24, -0.026), (-r * 0.06, -0.004), (0, 0), (0.006, -0.004)]
        mid.sweep(kit, "body", hole, flat, YELLOW, crease=60)
        mid.panel(kit, "body", hole, GAP, h=-0.074, step=(1, 1))
        o, a = mid.at(u, y, -0.055), np.array([1.0, 0, 0]) * 0.75 + mid.normal(u, y) * 0.25
        side = "right" if s > 0 else "left"
        if name == "head":
            lathe(kit, "body", o, a, [(r * 1.02, -0.01), (r * 1.02, 0.026), (r * 0.98, 0.031), (r * 0.92, 0.029), (r * 0.90, 0.018)], STEEL.but(rough=0.18, grime=0.2), 22)
            lens = [(r * 0.93, 0.018), (r * 0.80, 0.026), (r * 0.5, 0.034), (r * 0.2, 0.038), (0, 0.0385)]
            lathe(kit, f"lens-head-{side}", o, a, lens, Paint("#a9adad", 0.10, 0.55, 0.2), 22)
        elif name == "tail":
            lathe(kit, f"lens-tail-{side}", o, a, [(r * 1.02, 0.0), (r * 0.99, 0.022), (r * 0.8, 0.031), (r * 0.4, 0.036), (0, 0.037)], Paint("#74131a", 0.18, 0, 0.3), 24)
        else:
            lathe(kit, "body", o, a, [(r * 1.02, 0.004), (r * 0.9, 0.012), (0, 0.013)], YELLOW.but(colour="#b26a10", grime=0.9), 22)
    kit.least = least
    return holes


def glass(kit, pane):
    """Three clear panes in broad black, one bow for all."""
    deep = Middle(DEEP)
    clear = [round_rect(-1.071, 2.158, -0.474, 2.928, 0.03, 3), round_rect(-0.175, 2.158, 0.147, 2.879, 0.03, 3), round_rect(0.451, 2.158, 1.077, 2.928, 0.03, 3)]
    ink = Paint("#070809", 0.06, 0, 0.15)
    outline = grown(pane, 0.002)                            # cut in one go, so that black and clear share their corners
    (x0, y0), (x1, y1) = outline.min(0), outline.max(0)
    v, f = cut(outline, (), clear, [[(x, y0), (x, y1)] for x in np.arange(x0 + 0.12, x1 - 0.05, 0.12)] + [[(x0, y), (x1, y)] for y in (2.35, 2.55, 2.75)])
    at, normals, mid = deep.at(v[:, 0], v[:, 1]), deep.normal(v[:, 0], v[:, 1]), v[f].mean(1)
    seen = np.any([inside(mid, c) for c in clear], 0)
    for mesh, paint, some in (("body", ink, f[~seen]), ("screen", None, f[seen])):
        used, own = np.unique(some, return_inverse=True)
        kit.add(mesh, at[used], own.reshape(-1, 3).tolist(), paint, normals[used])
    for c in clear:                                         # each mesh is packed in steps of its own, so a thin bead lies over the join
        deep.sweep(kit, "body", c, [(-0.003, -0.002), (-0.002, 0.0008), (0.002, 0.0008), (0.003, -0.002)], ink)
    for u in (-0.409, 0.383):                               # where the panes meet
        deep.line(kit, "body", [(u, 2.08), (u, 3.01)], Paint("#3a3b3b", 0.6, 0, 0.3), wide=0.012, h=0.002)
    deep.sweep(kit, "body", grown(pane, -0.004), [(-0.012, 0.001), (-0.010, 0.006), (0.004, 0.007), (0.012, 0.002)], RUBBER)


def wipers(kit):
    """Hung from the head of the screen, their blades upright beside the middle pane."""
    deep, black = Middle(DEEP), Paint("#5b5142", 0.5, 0.35, 0.6)
    for foot, tip, blade in (((-0.755, 3.005), (-0.525, 2.600), -0.468), ((0.700, 3.005), (0.420, 2.645), 0.392)):
        at = lambda p, h: deep.at(p[0], p[1], h)
        for off in (-0.03, 0.03):
            tube(kit, "body", [at((foot[0] + off, foot[1]), 0.05), at(((foot[0] + tip[0]) / 2 + off * 0.8, (foot[1] + tip[1]) / 2), 0.055), at((tip[0] + off * 0.6, tip[1]), 0.036)], 0.0055, black, 5, 2)
        rod(kit, "body", at((tip[0] - 0.03, tip[1]), 0.036), at((blade, tip[1] - 0.02), 0.030), 0.008, black, 6)
        tube(kit, "body", [at((blade, y), 0.012) for y in np.linspace(2.27, 2.93, 6)], 0.006, RUBBER, 5, 0)
        tube(kit, "body", [at((blade, 2.36), 0.018), at((blade, 2.48), 0.030), at((blade, 2.60), 0.034), at((blade, 2.72), 0.030), at((blade, 2.84), 0.018)], 0.005, black, 5, 2)


class Apron(Surface):
    """The steel under the front, over (metres along its plan from the middle, y): round both corners to where the skirt begins."""
    round = True

    def __init__(self):
        z = np.linspace(0, 1.36, 40)
        front = np.c_[22.915 + 0.18 * (1 - (z / 1.36) ** 2.6), z]
        side, t = np.array([(STEEL_END + 0.03, HALF_M - 0.004)]), np.linspace(0, 1, 14)[1:, None]
        turn = np.array([front[-1], (22.865, 1.50), (22.80, HALF_M - 0.004), (22.70, HALF_M - 0.004)])
        corner = (1 - t) ** 3 * turn[0] + 3 * t * (1 - t) ** 2 * turn[1] + 3 * t * t * (1 - t) * turn[2] + t ** 3 * turn[3]
        half_ = np.vstack([front, corner, side])
        self.plan = np.vstack([half_[::-1] * [1, -1], half_[1:]])
        s = np.r_[0, np.cumsum(np.hypot(*np.diff(self.plan, axis=0).T))]
        self.s, self.end = s - s[-1] / 2, s[-1] / 2
        n = np.gradient(self.plan, axis=0)
        n /= np.linalg.norm(n, axis=1, keepdims=True)
        self.out = np.c_[n[:, 1], -n[:, 0]]

    def base(self, u, v):
        u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float))
        g = lambda t: np.interp(-u, self.s, t)
        tuck = HALF_M - half(v) + 0.045 * np.clip((0.86 - v) / 0.18, 0, 1.2) ** 2 * np.clip((1.45 - np.abs(g(self.plan[:, 1]))) / 0.2, 0, 1)
        return np.stack([g(self.plan[:, 0]) - g(self.out[:, 0]) * tuck, v, g(self.plan[:, 1]) - g(self.out[:, 1]) * tuck], -1)


def apron(kit):
    skin = Apron()
    e, low = skin.end, 0.682
    metal = PLAIN.but(colour="#b0b0ac", rough=0.38, grime=0.35)
    for s in (-1, 1):
        half_ = [(0.47, 1.243), (0.47, 0.935), (0.455, 0.895), (0.40, 0.862), (0.335, 0.845), (0.302, 0.81), (0.297, 0.76), (0.32, 0.725), (0.40, 0.712), (0.70, 0.70), (1.2, low), (e, low), (e, 1.243)]
        outline = np.array([(s * u, y) for u, y in half_])
        outline = outline if s < 0 else outline[::-1]
        if s < 0:
            outline = outline[::1]
        a = outline if area(outline) > 0 else outline[::-1]
        skin.panel(kit, "body", a, metal, step=(0.11, 0.10))
        inner = Apron()
        inner.turn = -1
        inner.panel(kit, "body", a, metal.but(grime=1), h=0.034, step=(0.2, 0.4))
        skin.sweep(kit, "body", a, [(0, 0), (0.002, -0.002), (0.002, -0.035)], metal.but(grime=1), crease=60)
        # Its rolled top edge, and rivets along it.
        path = [(s * u, 1.262) for u in np.linspace(0.47, e, 34)]
        skin.sweep(kit, "body", path if s > 0 else path[::-1], [(-0.022, -0.05), (-0.022, 0.010), (-0.018, 0.017), (0.014, 0.017), (0.020, 0.010), (0.022, -0.05), (-0.022, -0.05)], PLAIN, closed=False, crease=50, capped=True)
        if kit.fine > 0.5:
            for u in np.arange(0.52, e - 0.02, 0.085):
                lathe(kit, "body", skin.at(s * u, 1.212), skin.normal(s * u, 1.212), [(0.0065, 0), (0, 0.004)], metal, 5, crease=180)
            for u, y in ((0.86, 1.10), (1.22, 1.12), (0.93, 0.87), (1.18, 0.86)):
                skin.panel(kit, "body", round_rect(s * u - 0.045, y - 0.045, s * u + 0.045, y + 0.045, 9, 4), metal.but(rough=0.5, grime=0.8), h=0.0012, step=(1, 1))
    # Behind it, and behind the gap over it, all is dark.
    dark = GAP
    u = np.linspace(-e, e, 40)
    q = skin.base(u, np.full(40, 1.27))
    grid(kit, "body", np.stack([q * [1, 0, 0.972] + [-0.045, 1.243, 0], q * [1, 0, 0.972] + [-0.045, 1.3045, 0]]), dark, flip=False, out=(1, 0, 0), whole=True)
    edge = q * [1, 0, 0.972] + [-0.044, 1.244, 0]
    for out in (-1, 1):
        grid(kit, "body", np.stack([edge * [0, 1, 1] + [STEEL_END - 0.2, 0, 0], edge]), UNDER, out=(0, out, 0), whole=True)


def area(p):
    q = np.roll(p, -1, 0)
    return (p[:, 0] * q[:, 1] - q[:, 0] * p[:, 1]).sum() / 2


class CapFace(Surface):
    """The yellow beside the cowl, over (-z, y), for what is painted on it."""
    round = True

    def base(self, u, v):
        z = np.abs(u)
        t = np.clip((z - COWL_HALF) / (SEAM - COWL_HALF), 0, 1) ** 1.35
        a = np.interp(v, UNDER_COWL[:6, 1], UNDER_COWL[:6, 0])
        b = np.interp(v, SEAM_LINE[6:13, 1], SEAM_LINE[6:13, 0])
        return np.stack([a * (1 - t) + b * t, v, -u], -1)


def marks(kit, mid):
    """Where the game writes: CP's mark on the train's right of the cowl, the Unit's number on its left."""
    face = CapFace()
    face.panel(kit, "mark-logo", round_rect(-1.318, 3.165, -0.880, 3.44, 0), None, h=0.0035, step=(0.05, 0.05))
    face.panel(kit, "mark-number", round_rect(0.873, 3.175, 1.318, 3.36, 0), None, h=0.0035, step=(0.05, 0.05))


def inside_cab(kit):
    """What is seen through the windscreen: the blue desk under it, the wall behind with its door, and the seat."""
    wall, blue, dark = Paint("#5c666b", 0.7, 0, 0.1), Paint("#3f7fae", 0.55, 0, 0.1), Paint("#202224", 0.8, 0, 0.1)
    back, floor, ahead = 20.96, 1.33, STEEL_END
    x = 22.80
    box(kit, "cab", back, back + 0.03, floor, 3.42, -1.43, 1.43, wall, 0.004)
    box(kit, "cab", back + 0.03, back + 0.045, floor, 3.2, -0.36, 0.36, wall.but(colour="#4d565b"), 0.004)
    box(kit, "cab", back + 0.045, back + 0.05, 2.25, 3.0, -0.2, 0.2, dark, 0)
    box(kit, "cab", back, x, 3.38, 3.42, -1.43, 1.43, wall, 0.004)
    for z in (-1.43, 1.43):
        box(kit, "cab", back, ahead, floor, 2.0, z - 0.02, z + 0.02, wall, 0.004)
        box(kit, "cab", back, ahead, 2.93, 3.4, z - 0.02, z + 0.02, wall, 0.004)
        box(kit, "cab", ahead - 0.05, 22.83, floor, 3.4, z * 0.93 - 0.02, z * 0.93 + 0.02, wall, 0.004)
    box(kit, "cab", 22.10, 22.80, 1.95, 2.10, -1.30, 1.30, blue.but(colour="#4c5a63"), 0.03)
    box(kit, "cab", 22.35, 22.78, 2.08, 2.33, -1.12, -0.36, blue, 0.05)
    box(kit, "cab", 22.45, 22.78, 2.08, 2.17, 0.30, 1.12, blue.but(colour="#4c5a63"), 0.03)
    box(kit, "cab", 21.45, 21.57, 1.95, 2.72, -1.02, -0.54, dark, 0.05)
    box(kit, "cab", 21.45, 21.95, 1.72, 1.86, -1.02, -0.54, dark, 0.05)
