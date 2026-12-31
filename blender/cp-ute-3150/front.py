"""The moulded yellow front: one shell round both corners, let in for the windscreen, the lamps and the coupler; the black band with the sign
over the windscreen, the steel skirt under it, the coupler, and what one sees of the cab."""
import numpy as np

from lib.kit import _area, box, cut, grid, grown, lathe, plate, rod, round_rect, rounded, tube
from lib.skin import Surface

from plan import *  # noqa: F403

OUT = 1.587                                                 # half-width of the yellow
FOOT, CREASE, LIP, EDGE = 1.130, 1.916, 2.008, 2.062        # heights: its foot; where the chin turns in to the ledge, the ledge to its inner slope, and that to the black sill
MOUTH, BROW = 1.437, 3.210                                  # half-width of the opening for band and windscreen, and its top
TURN, SIDE_X = 1.35, 18.80                                  # from here out the front rounds into the side, and where it has done so
# How far ahead the middle of it is, at each height.
CHIN = np.array([(1.10, 19.188), (1.13, 19.200), (1.27, 19.255), (1.45, 19.312), (1.60, 19.345), (1.72, 19.367), (1.84, 19.382), (1.90, 19.384), (1.96, 19.378), (2.10, 19.372), (3.21, 19.350)])
POCKET = (0.232, 0.222, 0.360, 1.528, 0.175)                # let in over the coupler: half-widths of its top, its floor's foot and its opening's, the height of its top, how deep its foot is
LAMP = (0.822, 1.180, 1.424, 1.620)                         # a lamp's box: across, and its heights
HOLLOW = (0.690, 1.204, 1.402, 1.644)                       # the hollow it sits in, which runs out towards the middle
SIGN = (0.516, 2.995, 3.132)
ROOF_LINE = np.array([(0, 3.766), (0.23, 3.759), (0.43, 3.745), (0.656, 3.721), (0.855, 3.685), (0.997, 3.652), (1.139, 3.612), (1.28, 3.571), (1.394, 3.508), (1.465, 3.452), (1.507, 3.403), (1.543, 3.354), (1.571, 3.297), (1.583, 3.248), (OUT, BROW)])

_chin = smooth_path(CHIN, 8)
_roof = smooth_path(ROOF_LINE, 8)


def lerp(t, a, b):
    return a + (b - a) * np.clip(t, 0, 1)


def plan_x(z, y):
    """How far ahead the front is, `z` from the middle and `y` up, below the brow and before it rounds into the side."""
    z, y = np.broadcast_arrays(np.abs(np.asarray(z, float)), np.asarray(y, float))
    chin = np.interp(y, _chin[:, 0], _chin[:, 1]) - lerp((y - FOOT) / (CREASE - FOOT), 0.100, 0.120) * z ** 2.2
    band = 19.335 - 0.145 * z ** 1.3
    x = lerp((y - LIP) / (BROW - LIP), chin, band)
    # The ledge under the windscreen slopes in to the sill; at its ends there is nothing left of it.
    in_ = np.maximum(0.172 - 0.077 * z ** 2.2, 0)
    x = x - in_ * np.interp(y, [CREASE, LIP, EDGE], [0, 0.22, 1.0]) * (z < MOUTH + 0.06) * (y < EDGE + 0.05)
    return x


class Shell(Surface):
    """The front over (metres round it from the middle, y), as one stands before it: to the left is the train's right."""
    round = True
    BEND = 0.36                                             # metres of it for the rounding

    def base(self, u, v):
        u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float))
        s, way = np.abs(u), np.where(u > 0, -1, 1)
        t = np.clip((s - TURN) / self.BEND, 0, 1) * np.pi / 2
        z = np.where(s < TURN, s, TURN + (OUT - TURN) * np.sin(t))
        ahead = plan_x(z, v)
        x = ahead - (ahead - SIDE_X) * (1 - np.cos(t)) - np.maximum(s - TURN - self.BEND, 0)
        return np.stack([x, v, way * z], -1)


END = TURN + Shell.BEND + SIDE_X - NOSE_BACK                # round to where it begins on the side


def brow_at(z, w):
    """The brow: from the opening's top, `w` 0, up and back to the roof, 1. Rounder over the middle than at the shoulders."""
    z = np.abs(z)
    p = np.interp(z, [0.4, 0.95], [1.95, 3.0])
    t = np.asarray(w) * np.pi / 2
    x0, top = brow_foot(z), np.interp(z, _roof[:, 0], _roof[:, 1])
    return NOSE_BACK + 0.05 + (x0 - NOSE_BACK - 0.05) * np.cos(t) ** (2 / p), BROW + (top - BROW) * np.sin(t) ** (2 / p)


def brow_foot(z):
    s = np.where(z < TURN, z, TURN + Shell.BEND * np.arcsin(np.clip((z - TURN) / (OUT - TURN), 0, 1)) / (np.pi / 2))
    return Shell().base(s, np.full(np.shape(s), BROW))[..., 0]


class Brow(Surface):
    """The brow over (-z, y), for what is let into it."""
    round = True

    def base(self, u, v):
        u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float))
        z = np.abs(u)
        p, top = np.interp(z, [0.4, 0.95], [1.95, 3.0]), np.interp(z, _roof[:, 0], _roof[:, 1])
        k = np.clip((v - BROW) / (top - BROW), 0, 0.999)
        b = NOSE_BACK + 0.05
        return np.stack([b + (brow_foot(z) - b) * (1 - k ** p) ** (1 / p), v, -u], -1)


class Band(Surface):
    """The black band over the windscreen, over (-z, y)."""
    round = True

    def base(self, u, v):
        u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float))
        return np.stack([np.interp(v, [2.80, 3.00, 3.14, 3.21], [19.302, 19.322, 19.330, 19.322]) - 0.145 * np.abs(u) ** 1.3, v, -u], -1)


class Screen(Surface):
    """The windscreen, over (-z, y)."""
    round = True

    def base(self, u, v):
        u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float))
        return np.stack([19.105 - 0.027 * u * u, v, -u], -1)


def front(kit):
    shell = Shell()
    shell_front(kit, shell)
    brow(kit)
    band(kit)
    windscreen(kit)
    skirt(kit)


def shell_front(kit, shell):
    """The yellow from its foot to the brow, round to the sides, with holes for the lamps."""
    holes = [lamp(kit, shell, s) for s in (-1, 1)]
    m = MOUTH
    jambs = (EDGE, 2.3, 2.5, 2.7, 3.0, BROW)
    corner = lambda s: [(s * m, y) for y in jambs]
    side = np.linspace(TURN, END, 11)
    rise = [1.3, 1.5, 1.7, 1.9, 2.2, 2.6, 3.0]
    under = np.linspace(-m, m, 39)
    wt, wi, wf, top, deep = POCKET
    cheek = np.c_[np.linspace(wt, wf, 6), np.linspace(top, FOOT, 6)]
    right = [*map(tuple, cheek), *((u, FOOT) for u in np.r_[np.linspace(wf, TURN, 13)[1:], side[1:]]), *((END, y) for y in rise), *((u, BROW) for u in side[::-1] if u > m + 0.01), *corner(1)[::-1]]
    left = [(-u, y) for u, y in right][::-1]
    outline = np.array([*right, *((u, EDGE) for u in under[::-1][1:-1]), *left, *((u, top) for u in np.linspace(-wt, wt, 7)[1:-1])])
    if kit.fine < 0.5:
        rise = rise[::2]
    chains = []
    for y in (1.20, 1.30, 1.40, 1.50, 1.60, 1.70, 1.80, 1.87, CREASE, 1.95, LIP, 2.035) if kit.fine > 0.5 else (1.3, 1.5, 1.7, CREASE, LIP):
        chains.append(np.array([(-END, y), (END, y)]))
    for y in (2.3, 2.7, 3.0):
        chains += [np.array([(-END, y), (-m, y)]), np.array([(m, y), (END, y)])]
    for u in side[1:-1]:
        chains += [np.array([(s * u, FOOT), (s * u, BROW)]) for s in (-1, 1) if u > m]
    for u in np.r_[np.arange(0, MOUTH, 0.105 if kit.fine > 0.5 else 0.30), TURN]:
        chains += [np.array([(s * u, FOOT), (s * u, EDGE)]) for s in ((-1, 1) if u else (1,))]
    v, f = cut(outline, holes, (), chains)
    kit.add("body", shell.at(v[:, 0], v[:, 1]), shell._way(f), YELLOW, shell.normal(v[:, 0], v[:, 1]))
    # The hollow over the coupler: a flat floor that goes in towards its foot, between two cheeks.
    across = np.linspace(-1, 1, 7)
    head = shell.at(across * wt, np.full(7, top))
    x1 = float(shell.at(wi, FOOT)[0]) - deep
    low = np.c_[np.full(7, x1), np.full(7, FOOT), -across * wi]
    floor = np.array([head + (low - head) * t for t in np.linspace(0, 1, 6)])
    grid(kit, "body", floor, YELLOW.but(grime=0.7), out=(1, 0.3, 0), crease=30, whole=True)
    for s in (-1, 1):
        rim = shell.at(s * cheek[:, 0], cheek[:, 1])
        grid(kit, "body", np.stack([rim, floor[:, -1 if s > 0 else 0]], 1), YELLOW.but(grime=0.6), out=(0.3, 0, s), crease=30, whole=True)
    # Dark over all that stands behind its foot.
    z = np.array([0, wi, wf, wf + 0.01, 0.6, 0.9, 1.2, 1.4, 1.56])
    z = np.r_[-z[::-1], z[1:]]
    ahead = np.interp(np.abs(z), *np.array([(wi, x1), *((abs(p[2]), p[0]) for p in shell.at(np.linspace(wf, TURN + 0.3, 12), np.full(12, FOOT)))]).T) - 0.035 * (np.abs(z) > wf)
    grid(kit, "body", [np.c_[np.full(len(z), 18.60), np.full(len(z), FOOT + 0.004), z], np.c_[ahead, np.full(len(z), FOOT + 0.004), z]], GAP, out=(0, -1, 0), whole=True)
    # Its foot turns in, and so does its edge at the side, down on the steel.
    for s in (-1, 1):
        u = s * np.r_[np.linspace(wf, TURN, 14), np.linspace(TURN, END, 9)[1:]]
        foot = shell.at(u, np.full(len(u), FOOT))
        inwards = np.c_[-np.where(np.abs(foot[:, 2]) < 1.5, 1.0, 0.3), np.zeros(len(u)), -np.sign(foot[:, 2]) * np.where(np.abs(foot[:, 2]) > 1.45, 1.0, 0)]
        grid(kit, "body", np.stack([foot, foot + inwards * 0.05 + [0, 0.002, 0]]), YELLOW.but(grime=1), out=(0, -1, 0), crease=60, whole=True)
    for s in (-1, 1):
        rows = [[(NOSE_BACK, h, s * OUT), (NOSE_BACK, h, s * (float(half(h)) - 0.03))] for h in (FOOT, *rise, 3.1, 3.16, BROW)]
        grid(kit, "body", rows, YELLOW.but(grime=1), out=(-1, 0, 0), whole=True)
        # The jambs beside the windscreen, in to the black.
        jamb = [[shell.at(s * m, h), Screen().at(s * (m - 0.012), h, 0.002)] for h in jambs]
        grid(kit, "body", jamb, YELLOW.but(grime=0.7), out=(0, 0, s), whole=True)


def lamp(kit, shell, s):
    """One hollow with its box: two round lamps behind clear glass, white within and red without. Returns the hole."""
    least, kit.least = kit.least, 0.0
    z0, z1, y0, y1 = HOLLOW
    n = 6
    corners = lambda a, b, c, d, inner, outer: rounded([(min(-s * a, -s * b), c), (max(-s * a, -s * b), c), (max(-s * a, -s * b), d), (min(-s * a, -s * b), d)], [outer, inner, inner, outer] if s > 0 else [inner, outer, outer, inner], n)
    rim = corners(z0, z1, y0, y1, 0.118, 0.050)
    b0, b1, h0, h1 = LAMP
    seat = corners(b0, b1, h0, h1, 0.030, 0.030)
    x = 19.150                                              # the box looks straight ahead
    flat = lambda p, h=0.0: np.c_[np.full(len(p), x + h), p[:, 1], -p[:, 0]]
    close = lambda q: np.vstack([q, q[:1]])
    outer = shell.at(rim[:, 0], rim[:, 1])
    ring = [close(outer), close(outer * 0.96 + flat(seat) * 0.04 - [0.003, 0, 0]), close(outer * 0.80 + flat(seat) * 0.20 - [0.008, 0, 0]), close(outer * 0.25 + flat(seat) * 0.75 - [0.004, 0, 0]), close(flat(seat, 0.004)), close(flat(seat, -0.03))]
    grid(kit, "body", np.stack(ring), YELLOW.but(grime=0.6), out=None, flip=False, crease=70, whole=True)
    black = Paint("#141517", 0.35, 0.1, 0.3)
    face = lambda u, v, h: np.stack([x - 0.012 + h, v, -u], -1)
    plate(kit, "body", seat, 0.014, face, black, holes=[grown(seat, -0.020)], edge=0.004)
    inner = grown(seat, -0.019)
    kit.add("body", flat(inner, -0.010), [tuple(range(len(inner)))], Paint("#0c0d0f", 0.12, 0.0, 0.25))
    side = "right" if s > 0 else "left"
    for z, name, colour in ((0.916, "head", "#b9bdc0"), (1.083, "tail", "#651018")):
        o = (x - 0.010, 1.5225, s * z)
        lathe(kit, "body", o, (1, 0, 0), [(0.066, 0.0), (0.066, 0.006), (0.060, 0.008)], black, 20)
        lathe(kit, f"lens-{name}-{side}", o, (1, 0, 0), [(0.0605, -0.002), (0.060, 0.004), (0.056, 0.0095), (0.030, 0.0120), (0, 0.0125)], Paint(colour, 0.14, 0.35 if name == "head" else 0, 0.2), 22)
    kit.least = least
    return rim


def brow(kit):
    n, m = (13, 22) if kit.fine > 0.5 else (6, 12)
    half_z = np.r_[np.linspace(0, 1.2, m)[:-1], 1.2 + (OUT - 1.2) * np.sin(np.linspace(0, np.pi / 2, m // 2 + 2))]
    z = np.r_[-half_z[::-1], half_z[1:]]
    rows = []
    for w in np.linspace(0, 1, n):
        x, y = brow_at(z, w)
        rows.append(np.c_[x, y, -z])
    rows.append(rows[-1] * [0, 1, 1] + [NOSE_BACK, 0, 0])
    grid(kit, "body", np.array(rows), YELLOW, crease=50, whole=True)
    # Its rear edge goes down on the ribs, and its lower one hangs a little before the band.
    edge = rows[-1]
    grid(kit, "body", np.stack([edge, edge * [1, 1, 0.93] - [0.0, 0.10, 0]]), YELLOW.but(grime=1), out=(-1, 0, 0), whole=True)
    u = np.linspace(-MOUTH, MOUTH, 41)
    lip = Shell().at(u, np.full(41, BROW))
    grid(kit, "body", np.stack([lip, lip - [0.05, 0, 0]]), YELLOW.but(grime=1), out=(0, -1, 0), whole=True)
    # Two lamps over all behind one glass in the shape of a boat.
    skin = Brow()
    boat = lambda d: rounded([(-0.262 - d, 3.425 - d), (0.262 + d, 3.425 - d), (0.300 + d, 3.482), (0.198 + d * 0.8, 3.668 + d), (-0.198 - d * 0.8, 3.668 + d), (-0.300 - d, 3.482)], [0.05, 0.05, 0.03, 0.045, 0.045, 0.03], 5)
    skin.sweep(kit, "body", boat(0), [(-0.020, 0.0075), (-0.016, 0.012), (-0.002, 0.011), (0.004, -0.004)], RUBBER, crease=60)
    skin.panel(kit, "body", grown(boat(0), -0.018), Paint("#5b5f63", 0.10, 0.0, 0.25), h=0.0085, step=(0.06, 0.05))
    least, kit.least = kit.least, 0.0
    for s in (-1, 1):
        o, a = skin.at(s * 0.105, 3.548, 0.0095), skin.normal(s * 0.105, 3.548)
        lathe(kit, f"lens-top-{'left' if s > 0 else 'right'}", o, a, [(0.072, 0), (0.060, 0.0030), (0, 0.0045)], Paint("#8f9396", 0.12, 0.3, 0.2), 22)
    kit.least = least


def band(kit):
    """The black box with the sign, number and mark, leaning over the windscreen."""
    face = Band()
    w, y0, y1 = SIGN
    m, lo, hi = MOUTH - 0.004, 2.80, BROW - 0.006
    across = np.linspace(-w, w, 15)
    hole = np.array([*((t, y0) for t in across), *((w, y) for y in (3.0, 3.07)), *((t, y1) for t in across[::-1]), *((-w, y) for y in (3.07, 3.0))])
    u = np.linspace(-m, m, 31)
    bends = (3.0, 3.07, 3.14)
    outline = np.array([*((t, lo) for t in u), *((m, y) for y in bends), *((t, hi) for t in u[::-1]), *((-m, y) for y in bends[::-1])])
    face.panel(kit, "body", outline, BAND_INK, [hole], step=(0.12, 1), levels=bends)
    # Its underside goes back to the windscreen in two folds.
    a, back = face.at(u, np.full(31, lo)), Screen().at(u, np.full(31, 2.742))
    mid = a * [0, 0, 1] + np.c_[a[:, 0] - 0.085 * np.clip((a[:, 0] - back[:, 0]) / 0.18, 0, 1), np.full(31, 2.765), np.zeros(31)]
    grid(kit, "body", np.stack([a, mid]), BAND_INK, out=(1, -1, 0), crease=30, whole=True)
    grid(kit, "body", np.stack([mid, back + [-0.02, 0, 0]]), BAND_INK.but(grime=0.7), out=(0, -1, 0), crease=30, whole=True)
    top = face.at(u, np.full(31, hi))
    grid(kit, "body", np.stack([top, top - [0.05, 0, 0], top + [-0.05, 0.012, 0]]), GAP, out=(1, 1, 0), crease=20, whole=True)
    for s in (-1, 1):
        rows = [[face.at(s * m, y), face.at(s * m, y) - [0.25, 0, 0]] for y in (lo, *bends, hi)]
        grid(kit, "body", rows, BAND_INK, out=(0, 0, -s), whole=True)
    # The sign stands back in its opening, behind glass.
    face.sweep(kit, "body", hole, [(0, -0.052), (0, 0.0)], BAND_INK.but(rough=0.5), crease=50)
    face.panel(kit, "body", grown(hole, 0.002), Paint("#0a0b0c", 0.08, 0, 0.2), h=-0.050, step=(0.06, 0.2))
    face.panel(kit, "mark-sign", grown(hole, -0.004), None, h=-0.0465, step=(0.06, 0.2))
    if kit.fine > 0.5:
        for x in (-1.0, -0.33, 0.33, 1.0):
            lathe(kit, "body", face.at(x, 3.172), face.normal(x, 3.172), [(0.007, 0), (0, 0.003)], STEEL.but(rough=0.5), 5, crease=180)
    face.panel(kit, "mark-logo", round_rect(-1.250, 2.872, -0.724, 3.140, 0), None, h=0.0030, step=(0.07, 1), levels=bends)
    face.panel(kit, "mark-number", round_rect(0.728, 2.945, 1.228, 3.150, 0), None, h=0.0030, step=(0.07, 1), levels=bends)


def windscreen(kit):
    """Three panes side by side in black, set back under the band, with a sill that falls away to the ledge."""
    skin = Screen()
    m, y0, y1 = MOUTH - 0.012, 2.106, 2.775
    ink = Paint("#0b0c0e", 0.10, 0, 0.2)
    clear = [round_rect(-1.362, 2.128, -0.507, 2.80, 0.03, 3), round_rect(-0.475, 2.128, 0.475, 2.80, 0.03, 3), round_rect(0.507, 2.128, 1.362, 2.80, 0.03, 3)]
    outline = np.array([(-m, y0), (m, y0), (m, 2.83), (-m, 2.83)])
    v, f = cut(outline, (), clear, [[(x, y0), (x, 2.83)] for x in np.arange(-1.3, 1.31, 0.13)] + [[(-m, y), (m, y)] for y in (2.35, 2.6)])
    at, normals, mid = skin.at(v[:, 0], v[:, 1]), skin.normal(v[:, 0], v[:, 1]), v[f].mean(1)
    seen = np.any([inside(mid, c) for c in clear], 0)
    for mesh, paint, some in (("body", ink, f[~seen]), ("screen", None, f[seen])):
        used, own = np.unique(some, return_inverse=True)
        kit.add(mesh, at[used], own.reshape(-1, 3).tolist(), paint, normals[used])
    for c in clear:                                         # each mesh is packed in steps of its own, so a thin bead lies over the join
        skin.sweep(kit, "body", c, [(-0.003, -0.002), (-0.002, 0.0008), (0.002, 0.0008), (0.003, -0.002)], ink)
    for x in (-0.491, 0.491):
        skin.line(kit, "body", [(x, y0), (x, 2.79)], Paint("#4a4d4f", 0.6, 0, 0.3), wide=0.010, h=0.002)
    # The sill, black and worn, out to the yellow.
    u = np.linspace(-MOUTH, MOUTH, 41)
    edge = Shell().at(u, np.full(41, EDGE))
    inner = skin.at(u * m / MOUTH, np.full(41, y0))
    grid(kit, "body", np.stack([edge - [0.0, 0.002, 0], edge + [-0.004, 0.006, 0], inner]), Paint("#24272a", 0.55, 0, 0.9), out=(0.3, 1, 0), crease=40, whole=True)
    black = Paint("#17181a", 0.5, 0.2, 0.4)
    if kit.fine > 0.5:
        for s in (-1, 1):
            for y in (2.362, 2.658):
                lathe(kit, "body", skin.at(s * 1.394, y), skin.normal(s * 1.394, y), [(0.010, 0), (0.008, 0.003), (0, 0.004)], STEEL.but(rough=0.4), 8)
    # Three wipers hang from the head; each arm comes down from its left.
    for z in (1.257, 0.275, -0.670):
        b = -z
        tube(kit, "body", [skin.at(b, y, 0.012) for y in np.linspace(2.30, 2.74, 4)], 0.0065, RUBBER, 5, 0)
        tube(kit, "body", [skin.at(b, 2.38, 0.020), skin.at(b, 2.52, 0.032), skin.at(b, 2.66, 0.020)], 0.005, black, 5, 2)
        for off in (0.0, 0.055):
            tube(kit, "body", [skin.at(b + 0.155 + off, 2.775, 0.045), skin.at(b + 0.05 + off * 0.8, 2.64, 0.055), skin.at(b - 0.05 + off * 0.6, 2.522, 0.042)], 0.0055, black, 5, 2)
        rod(kit, "body", skin.at(b - 0.055, 2.520, 0.042), skin.at(b + 0.005, 2.520, 0.034), 0.008, black, 6)


class Skirt(Surface):
    """The steel under the front, over (metres round it from the middle, y): it follows the foot of the yellow a hand further in."""
    round = True
    CORNER, LONG = 1.545, 1.20                              # half-width where it turns, and how far it goes back along the side

    def __init__(self):
        z = np.r_[0, np.linspace(0.5, 1.49, 14)]
        self.front = np.c_[19.135 - 0.100 * np.maximum(z - 0.05, 0) ** 2.2, z]
        plan = np.vstack([self.front, rounded([self.front[-1], (18.800, self.CORNER), (18.70, self.CORNER)], 0.05, 4)[1:-1], [(17.60, self.CORNER)]])
        s = np.r_[0, np.cumsum(np.hypot(*np.diff(plan, axis=0).T))]
        self.s, self.plan, self.end = s, plan, s[-1]
        self.turn_at = float(np.interp(0.05, [0, 1], [s[len(self.front) - 1], s[len(self.front) + 3]]))

    def base(self, u, v):
        u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float))
        a = np.abs(u)
        x, z = np.interp(a, self.s, self.plan[:, 0]), np.interp(a, self.s, self.plan[:, 1])
        tuck = 0.05 * np.clip((0.95 - v) / 0.35, 0, 1) ** 1.5 * (z < 1.5)
        return np.stack([x - tuck, v, np.where(u > 0, -1, 1) * z], -1)

    def at_x(self, x):
        """How far round a place on the side is."""
        k = len(self.plan) - 2
        return float(np.interp(-x, -self.plan[k:, 0], self.s[k:]))


def skirt(kit):
    skin = Skirt()
    top = FOOT + 0.012
    side = [(18.74, 0.856), (18.60, 0.880), (18.45, 0.910), (18.20, 0.960), (17.95, 1.050), (17.66, 1.134)]
    low = lambda s: np.interp(s, [0.50, skin.s[len(skin.front) - 1], skin.at_x(18.74)], [0.628, 0.846, 0.856])
    round_ = np.r_[np.linspace(0.50, skin.s[len(skin.front) - 1], 12), skin.s[len(skin.front):-1]]
    right = [(0.42, 0.632), *((u, float(low(u))) for u in round_), *((skin.at_x(x), y) for x, y in side), (skin.at_x(17.66), top), (0.42, top)]
    same = min(1, 1.2 * kit.fine)
    for s in (-1, 1):
        a = np.array([(s * u, y) for u, y in right])
        a = a if _area(a) > 0 else a[::-1]
        skin.panel(kit, "body", a, SKIRT, step=(0.13 * same, 0.20))
        skin.sweep(kit, "body", a, [(0, 0), (0.002, -0.003), (0.002, -0.026)], SKIRT.but(grime=1), crease=60)
        inner = Skirt()
        inner.turn = -1
        inner.panel(kit, "body", a, UNDER, h=0.020, step=(0.13 * same, 0.20))
        # The plate one hooks the hoses on.
        o = lambda du, dv, h, s=s: skin.at(s * 1.03 + du, 1.01 + dv, h)
        kit.add("body", [o(-0.05, -0.05, 0.004), o(0.05, -0.05, 0.004), o(0.05, 0.05, 0.004), o(-0.05, 0.05, 0.004)], [(0, 1, 2, 3)], SKIRT.but(colour="#2a2d33"))
        tube(kit, "body", [o(-s * 0.01, 0.03, 0.0), o(-s * 0.01, 0.025, 0.05), o(s * 0.0, -0.03, 0.055), o(s * 0.012, -0.07, 0.03)], 0.011, SKIRT, 6, 3)
    # A bar joins its halves behind the coupler, and over all that is dark.
    box(kit, "body", 19.00, 19.075, 0.632, 0.720, -0.50, 0.50, SKIRT, 0.006)
    q = np.linspace(-1.46, 1.46, 25)
    x = 18.91 - 0.10 * np.abs(q) ** 2.2
    grid(kit, "body", np.stack([np.c_[x, low(np.abs(q)) + 0.06, q], np.c_[x, np.full(25, 1.15), q]]), GAP, out=(1, 0, 0), whole=True)


def coupler(kit):
    """The automatic coupler: cone and funnel in one plate between two white pads, a chequered plate over it, hoses and the lever under it."""
    X, y = COUPLING_M, 1.0
    iron, greased = Paint("#54524d", 0.45, 0.55, 0.8), Paint("#1b1a19", 0.25, 0.7, 0.3)
    ahead = lambda u, v, h: np.stack([h, v, -u], -1)
    face = X - 0.004
    rod(kit, "body", (18.30, y, 0), (face - 0.18, y, 0), 0.085, IRON, 14)
    rod(kit, "body", (18.95, y, 0), (19.12, y, 0), 0.135, IRON, 16, edge=0.02)
    box(kit, "body", 18.75, 18.95, 0.78, 1.10, -0.45, 0.45, IRON, 0.02)
    hole = round_rect(0.105 - 0.088, y - 0.088, 0.105 + 0.088, y + 0.088, 9, 7)
    plate(kit, "body", rounded([(-0.225, 0.868), (0.225, 0.868), (0.225, 1.150), (-0.225, 1.150)], 0.012, 2), 0.16, lambda u, v, h: ahead(u, v, face - 0.16 + h), iron, holes=[hole], edge=0.008, back=True)
    lathe(kit, "body", (face, y, -0.105), (-1, 0, 0), [(0.0, 0.155), (0.05, 0.150), (0.07, 0.10), (0.088, 0.0), (0.098, 0.0005)], greased, 20)
    box(kit, "body", face - 0.11, face - 0.02, y - 0.016, y + 0.016, -0.17, -0.04, iron, 0.006)
    lathe(kit, "body", (face - 0.004, y, 0.122), (1, 0, 0), [(0.082, 0), (0.078, 0.02), (0.070, 0.055), (0.052, 0.080), (0.036, 0.090), (0, 0.092)], Paint("#8d877c", 0.35, 0.7, 0.6), 20)
    box(kit, "body", face + 0.045, face + 0.105, y - 0.034, y + 0.034, 0.075, 0.120, greased.but(colour="#57524b"), 0.010)
    for v in (1.108, 0.890):
        lathe(kit, "body", (face, v, 0.0), (1, 0, 0), [(0.026, 0), (0.026, 0.008), (0.015, 0.009), (0.013, 0.002), (0, 0.002)], Paint("#a5803a", 0.35, 0.6, 0.5), 14)
    for z in (-0.198, 0.198):
        for v in (0.895, 1.125):
            lathe(kit, "body", (face, v, z), (1, 0, 0), [(0.013, 0), (0.013, 0.008), (0, 0.009)], iron, 6)
    white = Paint("#c9c5b8", 0.55, 0, 0.75)
    least, kit.least = kit.least, 0.0
    for s in (-1, 1):                                       # the pads are rounded to the front
        pad = rounded([(19.455, s * 0.268), (19.590, s * 0.268), (19.600, s * 0.300), (19.590, s * 0.392), (19.455, s * 0.392)], [0.004, 0.02, 0.03, 0.035, 0.004], 4)
        if _area(pad) < 0:
            pad = pad[::-1]
        plate(kit, "body", pad, 0.250, lambda u, v, h: np.stack([u, 0.892 + h, v], -1), white, edge=0.006, back=True)
        for v in (0.95, 1.09):
            box(kit, "body", 19.50, 19.56, v - 0.018, v + 0.018, s * 0.22, s * 0.275, iron, 0.004)
        box(kit, "body", 19.40, 19.47, 0.88, 1.15, s * 0.225, s * 0.375, IRON, 0.006)
    kit.least = least
    # The chequered plate one stands on, its corners cut off, bent down at its edge.
    top = np.array([(19.17, -0.42), (19.44, -0.42), (19.585, -0.255), (19.585, 0.255), (19.44, 0.42), (19.17, 0.42)])
    tread = Paint("#3f4447", 0.5, 0.4, 0.9)
    place = lambda u, v, h: np.stack([u, 1.156 + h, v], -1)
    plate(kit, "body", top, 0.048, place, tread, edge=0.004, back=True)
    if kit.fine > 0.5:
        for i in range(8):
            for j in range(11):
                u, v = 19.205 + i * 0.045, -0.36 + j * 0.072
                if u < 19.42 or abs(v) < 0.40 - (u - 19.42):
                    a = 0.012 if (i + j) % 2 else -0.012
                    kit.add("body", [(u - 0.013, 1.2052, v - a), (u, 1.2052, v + 0.004), (u + 0.013, 1.2052, v + a), (u, 1.2052, v - 0.004)], [(0, 1, 2, 3)] if a > 0 else [(0, 1, 2, 3)], tread.but(colour="#6d7274", rough=0.3, metal=0.8))
    # The lever, bright where hands hold it, and the hoses.
    tube(kit, "body", [(face - 0.10, 0.870, -0.01), (face - 0.02, 0.840, -0.05), (face + 0.03, 0.780, -0.13), (face + 0.055, 0.715, -0.235)], 0.019, STEEL.but(rough=0.4, grime=0.5), 8, 3)
    for path, r in (([(0.27, 0.90), (0.285, 0.74), (0.26, 0.50), (0.21, 0.36), (0.15, 0.43), (0.13, 0.66), (0.14, 0.86)], 0.026), ([(-0.20, 0.88), (-0.17, 0.70), (-0.14, 0.52), (-0.19, 0.40), (-0.29, 0.34), (-0.35, 0.44), (-0.36, 0.66), (-0.30, 0.90)], 0.026),
                    ([(-0.02, 0.86), (-0.04, 0.66), (0.01, 0.58), (0.06, 0.64), (0.05, 0.85)], 0.016), ([(0.32, 0.92), (0.40, 0.72), (0.47, 0.62), (0.53, 0.70), (0.52, 0.95)], 0.020)):
        n = len(path)
        tube(kit, "body", [(face - 0.17 - 0.16 * abs(i / (n - 1) - 0.4), v, z) for i, (z, v) in enumerate(path)], r, RUBBER.but(colour="#2a2a2b", grime=0.4), 7, 4)
        z, v = path[1]
        rod(kit, "body", (face - 0.18, v - 0.03, z), (face - 0.18, v + 0.05, z), r * 1.35, HOSE, 6)


def inside_cab(kit):
    """What is seen through the windscreen: the desk under it, the wall behind with its door, the seat, and the blinds."""
    wall, grey, dark = Paint("#4b4e49", 0.8, 0, 0.1), Paint("#3a3d3c", 0.6, 0, 0.1), Paint("#17181a", 0.8, 0, 0.1)
    back, floor, ahead = 17.66, 1.20, 18.78
    box(kit, "cab", back, back + 0.03, floor, 3.36, -1.40, 1.40, wall, 0.004)
    box(kit, "cab", back + 0.03, back + 0.045, floor, 3.10, -0.36, 0.36, wall.but(colour="#40443f"), 0.004)
    box(kit, "cab", back + 0.045, back + 0.05, 2.15, 2.9, -0.2, 0.2, dark, 0)
    box(kit, "cab", back, 18.95, 3.34, 3.38, -1.30, 1.30, wall, 0.004)
    for s in (-1, 1):
        w0, w1, v0, v1 = CAB_WINDOW[s]
        for x0, x1, y0, y1 in ((back, ahead + 0.02, floor, v0 + 0.02), (back, ahead + 0.02, v1 - 0.02, 3.22), (back, w0 + 0.02, v0, v1), (w1 - 0.02, ahead + 0.02, v0, v1)):
            box(kit, "cab", x0, x1, y0, y1, s * 1.42, s * 1.46, wall, 0)
        box(kit, "cab", ahead, 18.92, floor, 3.2, s * 1.40, s * 1.43, dark, 0)
    box(kit, "cab", 18.45, 19.04, 1.90, 2.04, -1.36, 1.36, grey, 0.03)
    box(kit, "cab", 18.40, 18.90, 2.02, 2.20, 0.30, 1.05, grey.but(colour="#303332"), 0.04)
    box(kit, "cab", 18.40, 19.02, floor, 1.95, -1.36, 1.36, dark, 0)
    box(kit, "cab", 17.95, 18.07, 1.85, 2.62, 0.46, 0.90, dark, 0.05)
    box(kit, "cab", 17.95, 18.40, 1.62, 1.76, 0.46, 0.90, dark, 0.05)
    blind = Paint("#83866f", 0.85, 0, 0.1)
    box(kit, "cab", 19.035, 19.040, 2.26, 2.74, -0.30, 0.30, blind, 0)
    box(kit, "cab", 19.000, 19.005, 2.56, 2.74, -1.22, -0.60, blind, 0)
