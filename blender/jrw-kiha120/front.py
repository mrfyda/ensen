"""One end of the car, as it looks ahead; the other is the same turned about, but for what hangs under it: one side of the track has the hoses
at both ends, the other the plates (`plates`: -1 where they are on the left of this end). `n` is the end's number, for the names of what is lit."""
import numpy as np

from lib.kit import box, grid, grown, lathe, plate, rod, round_rect, rounded, smooth_path, tube
from lib.skin import Surface

from plan import *  # noqa: F403


class Face(Surface):
    """The front over (-z, y), as one stands before it: upright to the screens, and leaning back from there. `back` metres behind it."""

    def __init__(self, back=0.0):
        self.back = back

    def base(self, u, v):
        u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float))
        return np.stack([screen_x(v) - self.back, v, -u], -1)


class Upright(Surface):
    def __init__(self, x):
        self.x = x

    def base(self, u, v):
        u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float))
        return np.stack([np.full(u.shape, self.x), v, -u], -1)


class Corner(Surface):
    """The narrow face between front and side, over (0 at the front to 1 at the side, y)."""

    def __init__(self, side):
        self.side = side
        self.turn = -side                                   # u runs to the right of who looks at the left one

    def base(self, u, v):
        u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float))
        a, b = screen_x(v), side_x(v)
        return np.stack([a + (b - a) * u, v, self.side * (CORNER_Z + (HALF_M - CORNER_Z) * u)], -1)


CORNER_TOP = [(0.0, 3.352), (0.18, 3.372), (0.42, 3.378), (0.66, 3.362), (0.86, 3.318), (1.0, 3.25)]


def front(kit, n, plates):
    face = Face()
    for s in (1, -1):                                       # 1 is the right of who sits there
        side_name = "right" if s > 0 else "left"
        panel(kit, face, s, n, side_name)
        corner(kit, s)
        screen(kit, s, n)
    portal(kit)
    brow(kit)
    gangway(kit, n)
    for s in (1, -1):
        wiper(kit, s)
        # A bent iron at the foot, where a flag or a lamp can be hung.
        box(kit, "body", 7.948, 7.962, 1.078, 1.205, s * 1.113, s * 1.165, GREY.but(grime=0.9), 0.006)
        box(kit, "body", 7.80, 7.960, 1.074, 1.084, s * 1.118, s * 1.160, GREY.but(grime=1), 0.002)
    # Left of the driver a socket, seen on 329, 341 and 336.
    box(kit, "body", 7.898, 7.904, 1.970, 2.062, -1.183, -1.091, GREY.but(colour="#b4b7b6"), 0.002)
    box(kit, "body", 7.902, 7.942, 1.988, 2.040, -1.163, -1.111, GREY.but(colour="#b4b7b6"), 0.006)
    lathe(kit, "body", (7.940, 2.013, -1.137), (1, 0, 0), [(0.014, 0), (0.013, 0.022), (0, 0.026)], DARK, 8)
    below(kit, plates)
    coupler(kit)
    mirrors(kit)


def poly(s, points):
    """An outline of places right of the middle, on side `s`, as the front is looked at: (-z, y), anticlockwise."""
    p = np.asarray(points, float) * [-s, 1]
    x, y = p.T
    return p if (x * np.roll(y, -1) - np.roll(x, -1) * y).sum() > 0 else p[::-1]


def opening():
    """The edge of a screen's rubber, right of the middle."""
    return rounded(SCREEN, [0.0, 0.10, 0.075, 0.0], 5)


def panel(kit, face, s, n, side_name):
    hole = opening()
    z0, z1, y0, y1 = LAMP_BOX
    lamps_ = round_rect(-z1 if s > 0 else z0, y0, -z0 if s > 0 else z1, y1, 0.045, 4)
    # Under the screen and up beside it, round both of its outer corners.
    outline = [(PORTAL_Z, FRONT_HEM), (CORNER_Z, FRONT_HEM), (CORNER_Z, 3.352), (1.262, 3.330), *hole[1:-1][::-1], (PORTAL_Z, SCREEN_Y)]
    zones = [(poly(s, [(PORTAL_Z, a), (CORNER_Z, a), (CORNER_Z, b), (PORTAL_Z, b)]), c) for (a, b), c in ((ORANGE_Y, ORANGE), (RED_Y, RED))]
    face.panel(kit, "body", poly(s, outline), GREY, [grown(lamps_, -0.012)], zones, step=(0.4, 0.3), levels=[SCREEN_Y])
    face.sweep(kit, "body", [(u, FRONT_HEM) for u in sorted((-s * PORTAL_Z, -s * CORNER_Z))], [(0, 0), (0, -0.10)], GREY.but(grime=1), closed=False)
    lamps(kit, face, s, n, side_name, lamps_)


def lamps(kit, face, s, n, side_name, frame):
    """A box of light-emitting diodes behind one pane, from the middle out: fog lamp, headlamp, tail lamp."""
    pane = grown(frame, -0.036)
    face.sweep(kit, "body", pane, [(0, -0.008), (0, 0.010), (0.004, 0.016), (0.030, 0.018), (0.035, 0.013), (0.036, 0)], ALU, crease=40)
    face.panel(kit, "body", grown(pane, 0.002), Paint("#17191b", 0.07, 0, 0.2), h=0.002, step=(3, 3))
    if kit.fine > 0.5:                                      # its screws
        for dz in (0.055, 0.245, 0.435):
            for y in (LAMP_BOX[2] + 0.016, LAMP_BOX[3] - 0.016):
                lathe(kit, "body", face.at(-s * (LAMP_BOX[0] + dz), y, 0.0165), (1, 0, 0), [(0.006, 0), (0, 0.0015)], DARK, 6, crease=180)
    least, kit.least = kit.least, 0.0
    y = 1.522
    for what, z, tint in (("fog", 0.827, "#b9b3a4"), ("head", 0.969, "#b6babb")):
        spots = [(0, 0)] + [(0.0185 * np.cos(a), 0.0185 * np.sin(a)) for a in np.arange(6) * np.pi / 3] + [(0.037 * np.cos(a), 0.037 * np.sin(a)) for a in np.arange(12) * np.pi / 6]
        face.panel(kit, "body", round_rect(-s * z - 0.047, y - 0.047, -s * z + 0.047, y + 0.047, 9, 4), Paint("#4a4b49", 0.2, 0.5, 0.2), h=0.004, step=(3, 3))
        for u, v in spots:
            lathe(kit, f"lens-{what}-{n}-{side_name}", face.at(-s * z + u, y + v, 0.004), (1, 0, 0), [(0.0095, 0), (0.007, 0.004), (0, 0.006)], Paint(tint, 0.12, 0.6, 0.1), 7, crease=80)
    a, b = sorted((-s * 1.040, -s * 1.165))
    face.panel(kit, f"lens-tail-{n}-{side_name}", round_rect(a, 1.466, b, 1.580, 0.006, 2), Paint("#3a1214", 0.12, 0.1, 0.1), h=0.0045, step=(3, 3))
    kit.least = least


def corner(kit, s):
    skin, least = Corner(s), kit.least
    kit.least = 0.0                                         # further off too all its stripes are there
    top = [(u, y) for u, y in CORNER_TOP]
    ring = np.array([(0, FRONT_HEM), (1, FRONT_HEM), *top[::-1]])
    zones = [(np.array([(0, a), (1, a), (1, b), (0, b)]), c) for (a, b), c in ((ORANGE_Y, ORANGE), (RED_Y, RED))]
    skin.panel(kit, "body", ring, GREY, (), zones, step=(3, 0.4), levels=[SCREEN_Y])
    # On the side, back to the steel; its foot joins the lower one of the steel.
    z = s * HALF_M
    ys = np.array([FRONT_HEM, *RED_Y, *ORANGE_Y, SCREEN_Y, 3.25])
    paints = [GREY, RED, GREY, ORANGE, GREY, GREY]
    for a, b, paint in zip(ys, ys[1:], paints):
        grid(kit, "body", [[(side_x(y), y, z), (STEEL_END - 0.004, y, z)] for y in (a, b)], paint, out=(0, 0, s), whole=True)
    grid(kit, "body", [[(float(side_x(3.25)), 3.25, z), (STEEL_END - 0.004, 3.25, z)], [(7.46, 3.318, z), (STEEL_END - 0.004, 3.318, z)]], GREY, out=(0, 0, s), whole=True)
    foot = [(7.90, FRONT_HEM, s * CORNER_Z), (SIDE_X, FRONT_HEM, z), (STEEL_END - 0.05, FRONT_HEM, z)]
    grid(kit, "body", [foot, [(x - 0.03, y, q * 0.95) for x, y, q in foot]], GREY.but(grime=1), out=(0, -1, 0), whole=True)
    kit.least = least
    # The seam between plastic and steel.
    box(kit, "body", STEEL_END - 0.006, STEEL_END + 0.003, FRONT_HEM, 3.33, z - s * 0.02, z + s * 0.0015, GAP.but(colour="#3b3a37"), 0)


def screen(kit, s, n):
    """A windscreen in rubber; behind its top a dark box with the signs."""
    face, hole = Face(), poly(s, opening())
    w = 0.050
    pane = grown(hole, -w)
    face.sweep(kit, "body", pane, [(-0.004, -0.030), (0, -0.012), (0.010, 0.004), (w - 0.014, 0.006), (w - 0.003, 0.003), (w + 0.005, -0.006)], OLD_RUBBER)
    face.panel(kit, "screen", grown(pane, 0.004), None, h=-0.012, step=(3, 3))
    inner = Face(0.045)
    lo, hi = 0.535, 1.232
    band = poly(s, [(lo - 0.02, 3.086), (hi + 0.02, 3.086), (hi + 0.02, 3.36), (lo - 0.02, 3.48)])
    inner.panel(kit, "cab", band, Paint("#10131a", 0.6, 0, 0.1), step=(3, 3))
    if kit.fine > 0.5:
        box(kit, "cab", 7.50, 7.70, 3.084, 3.090, s * lo, s * hi, Paint("#191c22", 0.6, 0, 0.1), 0)
    if s > 0:                                               # on the right where the train goes, and under it that its driver is alone
        inner.panel(kit, f"mark-way-{n}", round_rect(-1.140, 3.126, -0.590, 3.286, 0), None, h=0.0030, step=(3, 3))
        hung = Face(0.060)
        frame = round_rect(-1.112, 2.918, -0.708, 3.040, 0.010, 2)
        plate(kit, "cab", frame, 0.012, lambda u, v, h: hung.at(u, v, h), Paint("#d9ddda", 0.4, 0, 0.1), edge=0.002, back=True)
        hung.panel(kit, f"mark-alone-{n}", round_rect(-1.108, 2.922, -0.712, 3.036, 0), None, h=0.0145, step=(3, 3))


def wiper(kit, s):
    """A pair of arms from under the screen, their blade upright near the middle."""
    face, metal = Face(), Paint("#5f5247", 0.42, 0.5, 0.7)
    pivot, blade = (0.900, 1.995), (0.622, 2.195, 2.395, 2.595)
    at = lambda z, y, h: face.at(-s * z, y, h)
    plate(kit, "body", round_rect(-0.050, -0.022, 0.050, 0.022, 0.022, 4), 0.012, lambda u, v, h: face.at(-s * pivot[0] + u + s * 0.012, pivot[1] + v, h), GREY.but(colour="#b4b8bb"), edge=0.004)
    rod(kit, "body", at(pivot[0], pivot[1], 0.008), at(pivot[0], pivot[1], 0.050), 0.013, metal, 8)
    rod(kit, "body", at(pivot[0] + 0.030, pivot[1], 0.008), at(pivot[0] + 0.030, pivot[1], 0.045), 0.010, metal, 8)
    for dz, dy in ((0.0, 0.0), (0.030, 0.0)):
        tube(kit, "body", [at(pivot[0] + dz, pivot[1] + dy, 0.048), at(pivot[0] + dz - 0.13, pivot[1] + 0.19, 0.055), at(blade[0] + dz * 0.7, blade[2], 0.040)], 0.006, metal, 5, 2)
    rod(kit, "body", at(blade[0] - 0.006, blade[2], 0.040), at(blade[0] + 0.028, blade[2], 0.040), 0.007, metal, 6)
    tube(kit, "body", [at(blade[0], y, h) for y, h in ((blade[1] + 0.03, 0.016), (2.30, 0.028), (blade[2], 0.034), (2.50, 0.028), (blade[3] - 0.03, 0.016))], 0.0045, metal, 5, 2)
    tube(kit, "body", [at(blade[0], y, 0.004) for y in np.linspace(blade[1], blade[3], 4)], 0.006, RUBBER, 5, 0)


def portal(kit):
    """The upright middle: its cheeks before the leaning screens, the plate over the door, and the frame that meets another car's."""
    # Cheeks: dark inside, a light edge ahead.
    for s in (1, -1):
        shape = [(7.60, 1.090), (7.898, 1.090), (7.898, 3.222), (7.716, 3.478), (7.60, 3.478)]
        plate(kit, "body", shape, 0.012, lambda x, y, h, s=s: np.stack([x, y, s * (0.4825 + h)], -1), CHEEK, edge=0.001, back=True)
        box(kit, "body", 7.897, 7.901, 1.085, 3.222, s * 0.4815, s * 0.4950, GREY.but(colour="#8f9294"), 0)
    # The plate over it slopes back to the brow, whose edge is round.
    zs = np.linspace(-0.496, 0.496, 9)
    top = 3.470 + 0.046 * (1 - (zs / 0.496) ** 2)
    low = np.c_[np.full(9, 7.902), np.full(9, 3.222), zs]
    grid(kit, "body", np.stack([low, np.c_[screen_x(top) + 0.004, top, zs]]), HOOD, out=(1, 0.5, 0), whole=True)
    grid(kit, "body", np.stack([low, low - [0.004, 0.014, 0]]), HOOD, out=(1, 0, 0), whole=True)
    grid(kit, "body", np.stack([low - [0.004, 0.014, 0], low - [0.25, 0.014, 0]]) * [1, 1, 0.968], CHEEK, out=(0, -1, 0), whole=True)
    for s in (1, -1):
        grid(kit, "body", [[(7.902, 3.222, s * 0.496), (float(screen_x(top[0])) + 0.004, top[0], s * 0.496)], [(7.898, 3.200, s * 0.496), (7.70, 3.440, s * 0.496)]], HOOD, out=(0, 0, s), whole=True)
    # Behind the frame all is dark; the sill under it is bare.
    ahead = lambda u, v, h: np.stack([h, v, -u], -1)
    back = Upright(7.845)
    back.panel(kit, "body", round_rect(-0.484, 1.09, 0.484, 3.215, 0), GAP, [round_rect(-0.27, 1.22, 0.27, 3.00, 0.05)], step=(3, 3))
    box(kit, "body", 7.62, 7.900, 1.066, 1.092, -0.496, 0.496, IRON, 0.004)
    ring, way = round_rect(-0.438, 1.126, 0.438, 3.192, 0.006, 1), round_rect(-0.361, 1.172, 0.361, 3.112, 0.075, 5)
    plate(kit, "body", ring, 0.065, lambda u, v, h: ahead(u, v, 7.835 + h), PORTAL, holes=[way], edge=0.004)
    # The folded bellows between the frame and the cheeks.
    for s in (1, -1):
        for i in range(3 if kit.fine > 0.5 else 0):
            box(kit, "body", 7.846 + i * 0.012, 7.854 + i * 0.012, 1.13, 3.18, s * 0.440, s * (0.470 - 0.008 * (i % 2)), Paint("#241d19", 0.9, 0, 0.6), 0.003)
    if kit.fine > 0.5:                                      # pins on the one side, slots for another car's on the other
        for y in (2.915, 2.800, 2.350, 1.480, 1.390, 2.105):
            lathe(kit, "body", (7.900, y, 0.402), (1, 0, 0), [(0.013, 0), (0.013, 0.010), (0.007, 0.022), (0, 0.024)], ALU.but(grime=0.9), 8)
            box(kit, "body", 7.8995, 7.9008, y - 0.016, y + 0.016, -0.410, -0.392, GAP, 0)
        for z in (0.16, -0.16):
            box(kit, "body", 7.8995, 7.9008, 3.145, 3.160, z - 0.018, z + 0.018, GAP, 0)
    door(kit)


def door(kit):
    """The door in the middle: dark round its window, light under that, with a shade over the window."""
    ahead = lambda u, v, h: np.stack([h, v, -u], -1)
    f = Upright(7.888)
    leaf = round_rect(-0.317, 1.178, 0.317, 3.054, 0.055, 4)
    glass = round_rect(-0.2325, 2.213, 0.2325, 2.930, 0.055, 4)
    rim = grown(glass, 0.042)
    dark = PORTAL.but(grime=0.4)
    plate(kit, "body", leaf, 0.034, lambda u, v, h: ahead(u, v, 7.846 + h), dark, holes=[rim], edge=0.001)
    skin_ = grown(leaf, -0.001)
    f.panel(kit, "body", skin_, dark, [rim], [(np.array([(-0.32, 1.17), (0.32, 1.17), (0.32, 2.129), (-0.32, 2.129)]), GREY)], step=(3, 3))
    f.sweep(kit, "body", skin_, [(0, 0), (0, -0.010)], GREY.but(grime=1), crease=60)
    f.sweep(kit, "body", glass, [(-0.002, -0.030), (0, -0.012), (0.008, 0.004), (0.036, 0.005), (0.042, -0.002)], OLD_RUBBER)
    f.panel(kit, "screen", grown(glass, 0.003), None, h=-0.012, step=(3, 3))
    # The shade.
    sheet = Paint("#434746", 0.45, 0.1, 0.5)
    box(kit, "body", 7.888, 7.891, 2.905, 3.010, -0.292, 0.296, sheet, 0.001)
    rows = [[(x, y, z) for z in (-0.285, 0.326)] for x, y in ((7.953, 2.826), (7.953, 2.914), (7.946, 2.921), (7.890, 2.958))]
    grid(kit, "body", rows, sheet, out=(1, 0.3, 0), crease=40, whole=True)
    grid(kit, "body", [[(x - 0.003, y - 0.001, z) for x, y, z in r] for r in rows], sheet.but(grime=1), out=(-1, -0.3, 0), whole=True)
    box(kit, "body", 7.950, 7.953, 2.8255, 2.829, -0.285, 0.326, sheet, 0)
    for z, out in ((-0.285, -1), (0.326, 1)):
        side = [(7.889, 2.826), (7.953, 2.826), (7.953, 2.914), (7.946, 2.921), (7.889, 2.958)]
        plate(kit, "body", side, 0.003, lambda x, y, h, z=z, out=out: np.stack([x, y, z + out * (h - 0.003)], -1), sheet, edge=0, back=True)
    brass = Paint("#a08a68", 0.32, 0.8, 0.4)
    box(kit, "body", 7.888, 7.896, 1.985, 2.112, 0.262, 0.306, brass, 0.003)
    tube(kit, "body", [(7.894, 2.052, 0.284), (7.926, 2.052, 0.280), (7.932, 2.050, 0.255), (7.928, 2.044, 0.190), (7.922, 2.042, 0.172)], 0.009, brass, 7, 3)


def gangway(kit, n):
    """The plate that bridges the gap to another car, folded up before the door, with its hinges; the car's number is on it."""
    foot, tip, lean = 1.206, 1.500, 0.24
    place = lambda u, v, h: np.stack([7.916 + lean * (v - foot) + h, v, -u], -1)
    t = np.linspace(0, np.pi, 19)
    arc = np.c_[0.295 * np.cos(t) * (1 + 0.10 * np.sin(t) ** 2 * np.abs(np.cos(t))), foot + 0.075 + (tip - foot - 0.075) * np.sin(t) ** 0.75]
    shape = np.vstack([[(0.295, foot)], arc, [(-0.295, foot)]])
    shape = shape[np.r_[True, np.linalg.norm(np.diff(shape, axis=0), axis=1) > 1e-4]]
    plate(kit, "body", shape, 0.007, place, GREY, edge=0.002, back=True)

    class Flat(Surface):
        def base(self, u, v):
            u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float))
            return place(u, v, np.full(u.shape, 0.007))
    skin = Flat()
    skin.panel(kit, f"mark-end-{n}", [(-0.165, 1.232), (-0.018, 1.232), (-0.018, 1.276), (0.018, 1.276), (0.018, 1.232), (0.165, 1.232), (0.165, 1.372), (-0.165, 1.372)], None, h=0.0025, step=(3, 3))
    skin.panel(kit, "mark-worn", round_rect(-0.195, 1.374, 0.195, 1.455, 0), None, h=0.0020, step=(3, 3))
    box(kit, "body", 7.888, 7.925, 1.186, 1.212, -0.322, 0.322, GREY.but(grime=1), 0.003)
    metal = Paint("#8f8a80", 0.4, 0.5, 0.8)
    for z in (0.205, -0.205):
        for d in (-0.030, 0.030):
            tall = [(7.915, 1.182), (7.952, 1.182), (7.958, 1.200), (7.956, 1.300), (7.944, 1.316)]
            plate(kit, "body", tall, 0.008, lambda x, y, h, z=z, d=d: np.stack([x, y, z + d - 0.004 + h], -1), metal, edge=0.001, back=True)
        box(kit, "body", 7.918, 7.962, 1.180, 1.190, z - 0.034, z + 0.034, metal, 0.002)
        rod(kit, "body", (7.938, 1.218, z - 0.062), (7.938, 1.218, z + 0.062), 0.010, metal, 7)
    box(kit, "body", 7.915, 7.960, 1.186, 1.270, -0.012, 0.012, metal, 0.004)
    box(kit, "body", 7.918, 7.965, 1.186, 1.196, -0.040, 0.034, metal, 0.002)


def brow(kit):
    """The moulding over the front, from its lip over the screens back on to the roof, and round to the sides."""
    fine = kit.fine > 0.5
    # Its front edge: from the side over the top of the corner to the lip, and so across. Its rear edge lies on the roof.
    lip = [(1.4008, 3.225), (1.386, 3.318), (1.365, 3.362), (1.340, 3.378), (1.315, 3.372), (CORNER_Z, 3.352), (1.262, 3.330), (1.12, 3.357), (0.95, 3.389), (0.72, 3.430), (0.495, 3.466), (0.30, 3.490), (0.14, 3.502), (0.0, 3.506)]
    rear = [(1.402, 3.275), (1.402, 3.345), (1.390, 3.372), (1.360, 3.405), (1.310, 3.440), (1.255, 3.468), (1.190, 3.496), (1.060, 3.552), (0.90, 3.632), (0.70, 3.681), (0.48, 3.720), (0.30, 3.742), (0.14, 3.753), (0.0, 3.757)]
    back_x = [7.460, 7.460, 7.458, 7.452, 7.440, 7.425, 7.410, 7.385, 7.360, 7.335, 7.318, 7.306, 7.301, 7.300]
    up = [0.0, 0.10, 0.30, 0.55, 0.75, 0.90, 1, 1, 1, 1, 1, 1, 1, 1]      # how far it sets out upwards, and not back along the side
    swell = [0, 0.03, 0.05, 0.07, 0.075, 0.075, 0.07, 0.055, 0.035, 0.022, 0.014, 0.012, 0.012, 0.012]     # and how much rounder it is there than the roof
    n = 9 if fine else 5
    cols = []
    for (z0, y0), (z1, y1), xb, k, full in zip(lip, rear, back_x, up, swell):
        if z0 >= CORNER_Z:
            t = (z0 - CORNER_Z) / (HALF_M - CORNER_Z)
            x0 = float(screen_x(y0) + (side_x(y0) - screen_x(y0)) * t)
        else:
            x0 = float(screen_x(y0))
        a, d = np.array([x0, y0, z0]), np.array([xb, y1, z1])
        rise, long = max(y1 - y0, 0.0), x0 - xb
        b = a + np.array([-0.10 * k - (1 - k) * long * 0.4, k * rise * 0.72, k * 0.10 * (z1 - z0)])
        c = d + np.array([long * 0.56, k * full, k * full * 0.6 * (z1 > 1.0)])
        t = np.linspace(0, 1, n)[:, None]
        cols.append((1 - t) ** 3 * a + 3 * t * (1 - t) ** 2 * b + 3 * t * t * (1 - t) * c + t ** 3 * d)
    half_ = np.array(cols)
    q = np.concatenate([half_, half_[::-1][1:] * [1, 1, -1]]).transpose(1, 0, 2)
    if not fine:
        q = q[:, ::1]
    grid(kit, "body", q, BROW, out=(0.4, 1, 0), crease=60, whole=True)
    # The lip turns in over the screens, and the rear edge goes down to the roof.
    front_ = q[0]
    some = np.abs(front_[:, 2]) < 1.263
    e = front_[some]
    grid(kit, "body", np.stack([e, e + [0.010, -0.004, 0], e + [0.006, -0.012, 0], e + [-0.030, -0.012, 0]]), BROW, out=(1, -0.6, 0), crease=30, whole=True)
    r = q[-1]
    inwards = np.array([0, 2.3, 0]) - r * [0, 1, 1]
    inwards /= np.linalg.norm(inwards, axis=1, keepdims=True)
    grid(kit, "body", np.stack([r, r + inwards * 0.004 - [0.003, 0, 0], r + inwards * 0.05 - [0.003, 0, 0]]), BROW.but(grime=1), out=(-1, 0, 0), crease=40, whole=True)


def mirrors(kit):
    """Two for the driver, on arms, which stay out in every photograph: on the right ahead of the corner, on the left before the window."""
    tube_, shell = Paint("#8f9292", 0.35, 0.6, 0.5), Paint("#6c6a64", 0.5, 0.1, 0.8)

    def glass(at, turn):
        c, s_ = np.cos(turn), np.sin(turn)
        place = lambda u, v, h: np.stack([at[0] + h * c + u * s_, at[1] + np.asarray(v, float), at[2] + h * s_ - u * c], -1)
        shape = round_rect(-0.088, -0.158, 0.088, 0.158, 0.035, 5)
        plate(kit, "body", shape, 0.022, place, shell, edge=0.010)
        inner = np.asarray(grown(shape, -0.006))
        kit.add("body", place(inner[:, 0], inner[:, 1], np.full(len(inner), -0.0008)), [(0, i + 1, i) for i in range(1, len(inner) - 1)], Paint("#c4cacd", 0.03, 1.0, 0.1))
        ring = np.asarray(shape)
        kit.add("body", place(ring[:, 0], ring[:, 1], np.zeros(len(ring))), [(0, i + 1, i) for i in range(1, len(ring) - 1)], shell)
        if kit.fine > 0.5:                                  # the ribs pressed in its back
            lathe(kit, "body", place(0.0, 0.0, 0.020), (c, 0, s_), [(0.052, 0), (0.050, 0.008), (0.030, 0.010), (0.026, 0.016), (0, 0.017)], shell, 14)
            for u, v in ((0.045, 0.062), (-0.045, 0.062), (0.045, -0.062), (-0.045, -0.062)):
                lathe(kit, "body", place(u * 1.1, v, 0.020), (c, 0, s_), [(0.022, 0), (0.018, 0.007), (0, 0.009)], shell, 8)
        return place
    # On the right: a plate on the corner, two struts, and the arm down to the glass.
    skin = Corner(1)
    put = lambda u, v, h: skin.at(0.42 + np.asarray(u) / 0.177, 2.73 + np.asarray(v), h)
    plate(kit, "body", round_rect(-0.042, -0.092, 0.042, 0.092, 0.006, 1), 0.006, put, tube_.but(grime=0.9), edge=0.001)
    place = glass((8.100, 2.478, 1.490), np.radians(28))
    end = np.asarray(place(0.0, 0.02, 0.040))
    knee = np.array([8.088, 2.690, 1.505])
    tube(kit, "body", [put(0.0, 0.055, 0.0), (7.93, 2.756, 1.43), knee + [-0.02, 0.004, 0], knee + [0, -0.03, 0], end + [0, 0.10, 0], end], 0.0095, tube_, 7, 3)
    rod(kit, "body", put(0.0, -0.060, 0.0), knee, 0.0085, tube_, 7)
    lathe(kit, "body", place(0.0, 0.0, 0.030), (np.cos(0.49), 0, np.sin(0.49)), [(0.017, 0), (0.017, 0.028), (0, 0.032)], IRON, 8)
    # On the left: a plate on the side, two arms out, one bar down.
    z = -HALF_M
    box(kit, "body", 7.196, 7.262, 2.655, 2.835, z, z - 0.006, tube_.but(grime=0.9), 0.002)
    place = glass((7.225, 2.470, -1.535), np.radians(-23))
    end = np.asarray(place(0.0, 0.02, 0.036))
    top, low = np.array([7.240, 2.803, z]), np.array([7.240, 2.695, z])
    tube(kit, "body", [top, top + [0.004, 0, -0.10], end * [1, 0, 1] + [0, 2.795, 0], end * [1, 0, 1] + [0, 2.76, 0], end + [0, 0.12, 0], end], 0.0095, tube_, 7, 3)
    rod(kit, "body", low, end * [1, 0, 1] + [0, 2.695, 0], 0.0085, tube_, 7)
    lathe(kit, "body", place(0.0, 0.0, 0.028), (np.cos(-0.40), 0, np.sin(-0.40)), [(0.017, 0), (0.017, 0.028), (0, 0.032)], IRON, 8)


def below(kit, plates):
    """Under the front: posts and a beam, closed with plates on one side; on the other sockets and hoses."""
    x, foot, top = 7.850, 0.455, FRONT_HEM + 0.01
    box(kit, "body", 7.40, 7.745, 1.094, 1.150, -1.396, 1.396, UNDER, 0)
    box(kit, "body", 7.42, 7.47, 1.057, 1.100, -1.396, 1.396, UNDER, 0)
    box(kit, "body", 7.74, 7.885, 1.094, 1.150, -1.292, 1.292, UNDER, 0)
    for s in (1, -1):
        # The corner goes back along the side, and is lettered there.
        box(kit, "body", 7.49, x, foot, top, s * 1.232, s * 1.240, SKIRT, 0.002)
        box(kit, "body", x - 0.010, x, foot, top, s * 1.180, s * 1.240, SKIRT, 0.002)
        box(kit, "body", x - 0.10, x, 0.60, top, s * 0.458, s * 0.545, SKIRT.but(colour="#75736c"), 0.006)
        gusset = [(1.185, foot + 0.13), (1.185, 0.86), (0.89, foot + 0.13)]
        if s != plates:
            plate(kit, "body", poly(s, gusset), 0.010, lambda u, v, h: np.stack([x - 0.012 + h, v, -u], -1), SKIRT, edge=0.001, back=True)
    box(kit, "body", x - 0.012, x, foot, 0.600, -1.200, 1.200, SKIRT, 0.003)
    box(kit, "body", x - 0.16, x - 0.004, foot, foot + 0.012, -1.20, 1.20, SKIRT.but(grime=1), 0)
    rod(kit, "body", (x + 0.045, 0.555, -0.34), (x + 0.045, 0.555, 0.40), 0.010, IRON, 7)
    for z in (-0.34, 0.40):
        rod(kit, "body", (x, 0.555, z), (x + 0.050, 0.555, z), 0.010, IRON, 7)
    box(kit, "body", x - 0.03, x + 0.004, 0.613, 0.685, 0.16, 0.455, SKIRT.but(colour="#7d7a72"), 0.004)
    # The side with the plates.
    s = plates
    sheet = [(0.545, 0.470), (0.98, 0.470), (1.178, 0.690), (1.178, top), (0.545, top)]
    plate(kit, "body", poly(s, [(0.545, 0.455), (1.236, 0.455), (1.236, top), (0.545, top)]), 0.006, lambda u, v, h: np.stack([x - 0.010 + h, v, -u], -1), SKIRT.but(colour="#7f8280"), edge=0.001, back=True)
    plate(kit, "body", poly(s, rounded([(0.560, 0.548), (0.990, 0.548), (1.166, 0.700), (1.166, 1.050), (0.560, 1.050)], 0.012, 2)), 0.007, lambda u, v, h: np.stack([x - 0.002 + h, v, -u], -1), SKIRT, edge=0.002)
    Upright(x).sweep(kit, "body", poly(s, [(0.560, 0.548), (0.990, 0.548), (1.166, 0.700), (1.166, 1.050), (0.560, 1.050)]), [(0.001, -0.002), (0.005, -0.001)], GAP)
    tube(kit, "body", [(x, 0.905, s * 0.605), (x + 0.040, 0.905, s * 0.610), (x + 0.042, 0.905, s * 0.64), (x + 0.042, 0.905, s * 1.10), (x + 0.040, 0.905, s * 1.13), (x, 0.905, s * 1.135)], 0.009, SKIRT, 6, 2)
    if kit.fine > 0.5:
        for z, y in ((1.145, 1.02), (1.145, 0.79), (1.03, 0.605), (0.60, 1.02), (0.60, 0.60)):
            lathe(kit, "body", (x + 0.005, y, s * z), (1, 0, 0), [(0.016, 0), (0.014, 0.010), (0, 0.012)], IRON, 6)
    # The side with the hoses: a box, a round socket with its lid, cocks, and hoses that hang in loops to the middle.
    s = -plates
    box(kit, "body", x - 0.20, x - 0.03, 0.520, top, s * 0.86, s * 1.115, SKIRT.but(colour="#7c8181"), 0.004)
    lid = (x + 0.005, 0.925, s * 1.00)
    lathe(kit, "body", lid, (1, -0.12, 0), [(0.0, 0), (0.090, 0), (0.092, 0.020), (0.082, 0.032), (0.070, 0.030), (0.066, 0.036), (0, 0.038)], Paint("#4f5453", 0.5, 0.2, 0.7), 22)
    box(kit, "body", x - 0.06, x + 0.010, 0.985, 1.060, s * 0.955, s * 1.045, SKIRT.but(colour="#5f6463"), 0.006)
    box(kit, "body", x + 0.042, x + 0.046, 0.905, 0.945, s * 0.970, s * 1.030, Paint("#8b8063", 0.4, 0.5, 0.6), 0)
    for z in (0.905, 1.095):                                # the bow that holds the lid
        tube(kit, "body", [(x - 0.02, 0.99, s * z), (x + 0.015, 0.93, s * z), (x + 0.018, 0.83, s * (z + (1.0 - z) * 0.55)), (x + 0.015, 0.800, s * 1.0)], 0.009, SKIRT.but(colour="#5f6463"), 5, 3)
    white, black = Paint("#8f9696", 0.45, 0.4, 0.8), Paint("#33312f", 0.5, 0.2, 0.8)
    rod(kit, "body", (x - 0.02, 0.985, s * 0.685), (x + 0.012, 0.985, s * 0.685), 0.036, white.but(colour="#8d918e"), 12)
    hose = lambda points, r=0.021: tube(kit, "body", points, r, HOSE, 9, 4)
    for z0, end, paint, sink in ((0.625, (0.16, 0.285), white, 0.225), (0.420, (-0.20, 0.330), black, 0.245)):
        start = np.array([x + 0.020, 0.905, s * z0])
        tube(kit, "body", [start + [-0.14, 0.03, 0], start, start + [0.045, -0.035, 0], start + [0.050, -0.100, -s * 0.010]], 0.027, paint, 9, 3)
        rod(kit, "body", start + [0.050, -0.100, -s * 0.010], start + [0.048, -0.160, -s * 0.030], 0.030, paint.but(grime=0.9), 8)
        tube(kit, "body", [start + [-0.01, 0.040, 0], start + [0.03, 0.052, -s * 0.03], start + [0.055, 0.020, -s * 0.10], start + [0.055, -0.045, -s * 0.135]], 0.008, white, 5, 2)
        a, b = start + [0.048, -0.150, -s * 0.028], np.array([x + 0.075, end[1], s * end[0]])
        mid = np.array([x + 0.085, sink, s * ((z0 + end[0]) / 2 - 0.05)])
        hose([a, a + [0.01, -0.13, -s * 0.05], mid + [0, 0.06, s * 0.13], mid, b])
        rod(kit, "body", b, b + [0.0, 0.055, -s * 0.070], 0.029, CASTING, 8)
    hose([(x - 0.03, 0.96, s * 0.93), (x + 0.05, 0.90, s * 0.84), (x + 0.07, 0.62, s * 0.76), (x + 0.07, 0.38, s * 0.80), (x + 0.06, 0.295, s * 0.90), (x + 0.05, 0.36, s * 0.99), (x + 0.03, 0.62, s * 1.03), (x + 0.02, 0.76, s * 1.035)], 0.024)
    rod(kit, "body", (x + 0.02, 0.70, s * 1.035), (x + 0.015, 0.84, s * 1.03), 0.036, white.but(colour="#9aa09e"), 10)


def coupler(kit):
    """A small automatic coupler: a hook with its knuckle on the right, a horn on the left, on a shank between two hangers."""
    y, X = 0.885, COUPLING_M
    box(kit, "body", 7.30, X - 0.24, y - 0.075, y + 0.075, -0.075, 0.075, CASTING, 0.02)
    for z in (0.315, -0.315):                               # the hangers and the bar they carry
        rows = [[(7.70 + dx * w, yy, z + dz * w) for dx, dz in ((-1, -1), (1, -1), (1, 1), (-1, 1), (-1, -1))] for yy, w in ((1.095, 0.075), (1.00, 0.072), (0.835, 0.045))]
        grid(kit, "body", rows, SKIRT.but(colour="#7a766c"), out=None, crease=30, whole=True)
    box(kit, "body", 7.66, 7.775, 0.735, 0.832, -0.375, 0.375, IRON, 0.006)
    box(kit, "body", 7.66, 7.80, 0.800, 0.835, -0.13, 0.13, IRON.but(colour="#4b4640"), 0.006)
    seen = lambda low: lambda u, v, h: np.stack([u, y + low + np.asarray(h, float), v], -1)       # shapes seen from above, over (x, z)
    cast = lambda shape, low, high, paint=CASTING, r=0.007: plate(kit, "body", rounded([(X + a, b) for a, b in shape][::-1], r, 2), high - low, seen(low), paint, edge=0.005, back=True)
    worn, bare = CASTING.but(colour="#57443a", metal=0.35, grime=0.6), CASTING.but(colour="#8b867c", metal=0.7, rough=0.4, grime=0.5)
    # The body with its open jaw, two lugs that hold the pin, the knuckle in them, and the horn that leads another's in.
    cast([(-0.36, -0.10), (-0.21, -0.125), (-0.165, -0.04), (-0.175, 0.05), (-0.135, 0.135), (-0.065, 0.165), (-0.060, 0.215), (-0.145, 0.228), (-0.36, 0.10)], -0.115, 0.095)
    for low in (0.070, -0.130):
        cast([(-0.19, 0.03), (-0.135, 0.030), (-0.040, 0.062), (-0.032, 0.145), (-0.060, 0.200), (-0.16, 0.205)], low, low + 0.050)
    lathe(kit, "body", (X - 0.085, y - 0.085, 0.112), (0, 1, 0), [(0.046, 0), (0.046, 0.158)], bare, 16)
    lathe(kit, "body", (X - 0.085, y + 0.118, 0.112), (0, 1, 0), [(0.032, 0), (0.032, 0.014), (0.026, 0.019), (0, 0.020)], Paint("#4f4a45", 0.4, 0.6, 0.6), 14)
    cast([(-0.115, 0.082), (-0.052, 0.062), (-0.040, -0.058), (0.004, -0.066), (0.018, -0.040), (0.018, 0.040), (-0.002, 0.082), (-0.075, 0.108)], -0.125, 0.112, worn, 0.009)
    for z0, z1, y0, y1, c in ((-0.050, -0.012, -0.095, 0.085, "#7b6a5c"), (0.022, 0.038, -0.110, 0.010, "#83766a"), (-0.012, 0.022, 0.060, 0.104, "#4a2b24"), (-0.050, 0.010, -0.122, -0.098, "#5f3623")):
        box(kit, "body", X + 0.0175, X + 0.0192, y + y0, y + y1, z0, z1, CASTING.but(colour=c, grime=0.5), 0)
    lathe(kit, "body", (X - 0.012, y + 0.1125, 0.035), (0, 1, 0), [(0.014, 0), (0, 0.0004)], DARK, 10)
    horn = [(-0.36, -0.085), (-0.215, -0.120), (-0.135, -0.135), (-0.035, -0.265), (-0.010, -0.325), (-0.045, -0.345), (-0.10, -0.300), (-0.215, -0.205), (-0.36, -0.150)]
    cast(horn, -0.070, 0.060, r=0.005)
    # A rib runs along the top of the horn, whose tip is worn; over the body stands the box of the lock.
    cast([(-0.215, -0.130), (-0.135, -0.145), (-0.050, -0.246), (-0.040, -0.262), (-0.130, -0.160), (-0.215, -0.145)], 0.055, 0.085, r=0.002)
    cast([(-0.034, -0.268), (-0.0095, -0.324), (-0.030, -0.334), (-0.060, -0.292)], -0.0715, 0.0615, CASTING.but(colour="#7a5a4e", metal=0.4, grime=0.5), 0.003)
    cast([(-0.30, -0.055), (-0.165, -0.055), (-0.150, -0.030), (-0.150, 0.020), (-0.165, 0.045), (-0.30, 0.045)], 0.085, 0.172, r=0.012)
    cast([(-0.34, -0.030), (-0.18, -0.030), (-0.18, 0.020), (-0.34, 0.020)], -0.150, -0.105)
    box(kit, "body", X - 0.175, X - 0.115, y - 0.105, y + 0.088, -0.030, 0.055, DARK, 0)
    tube(kit, "body", [(X - 0.12, y - 0.12, 0.06), (X - 0.09, y - 0.19, 0.02), (X - 0.12, y - 0.22, -0.12), (7.93, 0.640, -0.28), (7.87, 0.625, -0.42)], 0.010, IRON, 6, 3)
    for z in (0.17, -0.13):                                 # chains that hold up what hangs
        links = [(7.79, 0.79, z), (7.87, 0.74, z + 0.01), (7.90, 0.60, z + 0.02), (7.905, 0.44, z + 0.03)]
        path = smooth_path(links, 5)
        for i, (p, q) in enumerate(zip(path, path[1:])) if kit.fine > 0.5 else ():
            d = np.array([0, 0, 0.011]) if i % 2 else np.array([0.011, 0, 0])
            more = (q - p) * 0.22
            for e in (1, -1):
                rod(kit, "body", p + d * e - more, q + d * e + more, 0.0045, IRON, 4)


def inside_cab(kit):
    """What the screens and the door's window show of the cab, on the left only: desk, seat, the walls behind and beside them. Colours off [3], [4]."""
    wall, desk, dark = Paint("#64736a", 0.7, 0, 0.1), Paint("#3b433f", 0.6, 0, 0.1), Paint("#1d1f21", 0.8, 0, 0.1)
    back = 6.45
    box(kit, "cab", back, back + 0.03, FLOOR_M, 3.30, -1.28, -0.36, wall, 0)
    box(kit, "cab", back - 0.002, back + 0.032, 2.10, 2.95, -1.05, -0.55, dark, 0)
    box(kit, "cab", back, 7.10, FLOOR_M, 2.15, -0.38, -0.35, wall, 0)
    box(kit, "cab", 7.12, 7.72, FLOOR_M, 1.98, -1.27, -0.50, desk, 0.02)
    box(kit, "cab", 7.35, 7.74, 1.96, 2.10, -1.24, -0.52, dark, 0.03)
    box(kit, "cab", 6.62, 7.02, 1.62, 1.74, -1.12, -0.68, dark, 0.04)
    box(kit, "cab", 6.60, 6.70, 1.70, 2.32, -1.10, -0.70, dark, 0.04)
    for s in (1, -1):                                       # under the screens, and the corners
        box(kit, "cab", 7.66, 7.80, FLOOR_M, 2.13, s * 0.50, s * 1.27, wall, 0)
        box(kit, "cab", 7.44, 7.70, FLOOR_M, 3.28, s * 1.285, s * 1.30, wall, 0)
    box(kit, "cab", 7.30, 7.70, FLOOR_M, 2.05, 0.52, 0.86, Paint("#5b6164", 0.6, 0, 0.1), 0.01)
    box(kit, "cab", 7.36, 7.66, 2.05, 2.16, 0.55, 0.83, Paint("#2a7468", 0.5, 0, 0.1), 0.01)
