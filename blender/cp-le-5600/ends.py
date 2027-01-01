"""What is under the red at either end: the beam with its buffers, the hook and the hoses, steps and ladders, and the plough. Made for the cab that leads.

Measured on 5606 square on (2018) and two ends side on (2015); the buffers' wide plates are those of 5611 and 5620. Tight on the coach behind, the hoses
end where those of blender/cp-corail/ends.py begin. What lies in the dark behind the beam is ASSUMED.
"""
import numpy as np

from lib.kit import box, grid, grown, lathe, plate, rod, rounded, tube

from plan import *  # noqa: F403
from shell import lip_x

X0, Y0, Y1 = BEAM
HOOK_INK = IRON.but(colour="#2f2d2b", grime=0.35)
LEG = BEAM_INK.but(colour="#3c3f42")


def behind(kit):
    """The dark between the red and the beam, closed to the cab's floor."""
    zs = np.linspace(-1.395, 1.395, 9)
    back = lip_x(np.zeros(9)) - 0.36 - 0.05 * zs ** 2
    grid(kit, "body", [[(x, y, z) for x, z in zip(back, zs)] for y in (0.84, LIP + 0.002)], DARK, out=(1, 0, 0), whole=True)
    box(kit, "body", 9.20, X0 - 0.02, Y0 + 0.02, Y1 - 0.01, -1.14, 1.14, UNDER, 0)
    # And from below, along the foot of the band.
    foot = np.array([(7.566, SOLE), (7.805, 0.983), (8.600, 0.840), (9.312, 0.840)])
    grid(kit, "body", [[(x, y, z) for z in (-w, w)] for (x, y), w in zip(foot, half(foot[:, 1]) - drawn(foot[:, 0]))], UNDER, out=(0, -1, 0), whole=True)
    for s in (-1, 1):                                       # upright plates at the corners, and posts that carry the front
        box(kit, "body", 9.47, 9.50, 1.24, LIP + 0.01, s * 0.70, s * 1.22, BEAM_INK, 0)
        box(kit, "body", 9.690, 9.716, 1.24, 1.418, s * 1.021, s * 1.086, LEG, 0)
        box(kit, "body", 9.318, 9.44, 0.855, 0.872, s * 1.05, s * 1.37, BEAM_INK, 0)
        box(kit, "body", 9.318, 9.44, 1.245, 1.262, s * 1.05, s * 1.37, BEAM_INK, 0)


def beam(kit):
    box(kit, "body", X0 - 0.05, X0, Y0, Y1, -1.14, 1.14, BEAM_INK, 0.012)
    near = kit.fine > 0.5
    box(kit, "body", X0, X0 + 0.012, Y1 - 0.030, Y1 + 0.004, -0.275, 0.275, BEAM_INK, 0)
    shape = rounded([(-0.262, 0.874), (0.262, 0.874), (0.262, 1.207), (-0.262, 1.207)], 0.035, 3)
    across = lambda at: (lambda u, v, h: np.stack([at + h, v, -u], -1))
    mouth = rounded([(-0.185, 0.935), (0.185, 0.935), (0.185, 1.095), (0.115, 1.155), (-0.115, 1.155), (-0.185, 1.095)], [0.02, 0.02, 0.05, 0.06, 0.06, 0.05], 2)
    plate(kit, "body", shape, 0.040, across(X0), BEAM_INK, [mouth], edge=0.004)
    plate(kit, "body", grown(mouth, 0.004), 0.001, across(X0 + 0.001), DARK, edge=0)
    for s in (-1, 1):                                       # what the hook is led between
        box(kit, "body", X0, X0 + 0.030, 0.945, 1.050, s * 0.045, s * 0.165, HOOK_INK, 0.006)
    if near:
        for s in (-1, 1):
            for y, z in ((1.187, 0.170), (1.160, 0.232), (1.110, 0.232), (1.040, 0.232), (0.968, 0.232), (0.915, 0.232), (0.892, 0.170)):
                nut(kit, (X0 + 0.039, y, s * z), 0.015)
            for y in (1.152, 1.046, 0.942):
                nut(kit, (X0 - 0.001, y, s * 0.630), 0.022)
    for s in (-1, 1):
        buffer(kit, s)
    hook(kit)


def nut(kit, at, r):
    lathe(kit, "body", at, (1, 0, 0), [(r, 0), (r, r * 0.9), (0, r * 1.05)], STEEL.but(colour="#7f807e", rough=0.5), 6, crease=61)


def buffer(kit, s):
    """A wide plate, arched over its top, on its sleeve."""
    y, z = BUFFER_Y, s * BUFFER_Z
    half_ = [(0.278, -0.172), (0.280, 0.075), (0.232, 0.122), (0.130, 0.158), (0.0, 0.172)]
    shape = rounded([*half_, *((-u, v) for u, v in half_[-2::-1])], [0.05, 0.08, 0.2, 0.3, 0.3, 0.3, 0.2, 0.08, 0.05], 2 if kit.fine > 0.5 else 1)
    near = kit.fine > 0.5
    put = lambda u, v, h: np.stack([HALF_LONG - 0.040 + h - 0.014 * (np.abs(u) / 0.28) ** 2 * (np.asarray(h) > 0.03), y + v, z + u], -1)
    plate(kit, "body", shape, 0.040, put, IRON.but(colour="#2f3133", metal=0.35), edge=0.008, back=True, chains=[np.c_[np.full(2, u), (-0.17, 0.13)] for u in (-0.14, 0.14)] if near else ())
    plate(kit, "body", rounded([(-0.205, -0.170), (0.205, -0.170), (0.205, 0.170), (-0.205, 0.170)], 0.03, 1), 0.030, lambda u, v, h: np.stack([X0 - 0.002 + h, y + v, z + u], -1), BEAM_INK, edge=0.004)
    lathe(kit, "body", (X0 + 0.02, y, z), (1, 0, 0), [(0.140, 0), (0.140, 0.040), (0.118, 0.050), (0.114, 0.300), (0.100, 0.306), (0.096, 0.474)], BEAM_INK.but(colour="#45413c", metal=0.3), 16)
    if near:
        for u in (-0.170, 0.170):
            for v in (-0.135, 0.135):
                nut(kit, (X0 + 0.027, y + v, z + u), 0.018)


def hook(kit):
    shape = rounded([(-0.02, -0.050), (0.13, -0.052), (0.215, -0.040), (0.262, 0.000), (0.268, 0.060), (0.235, 0.105), (0.190, 0.110), (0.172, 0.080), (0.196, 0.050), (0.180, 0.022), (0.120, 0.028), (-0.02, 0.050)], 0.012, 2)
    plate(kit, "body", shape, 0.060, lambda u, v, h: np.stack([X0 + 0.02 + u, 1.045 + v, h - 0.030], -1), HOOK_INK, edge=0.007, back=True)


def coupling(kit, mesh, hangs):
    """The screw coupling: a shackle on the hook, the screw with its handle, and the link for the next coach; tight on its hook, or hanging."""
    x = X0 + 0.215
    if hangs:
        pin, mid, last = (x, 1.072, 0), (x + 0.034, 0.765, 0), (x + 0.030, 0.620, 0)
    else:
        pin, mid, last = (x, 1.040, 0), (HALF_LONG - 0.02, 0.985, 0), (HALF_LONG + 0.105, 1.050, 0)
    at = lambda a, b, k, z: np.add(a, np.subtract(b, a) * k) + (0, 0, z)
    for s in (-1, 1):
        tube(kit, mesh, [at(pin, mid, 0, s * 0.020), at(pin, mid, 0.06, s * 0.058), at(pin, mid, 0.30, s * 0.076), at(pin, mid, 1, s * 0.066)], 0.020, HOOK_INK, 6, 2)
        rod(kit, mesh, at(mid, last, -0.1, s * 0.034), at(mid, last, 1, s * 0.046), 0.017, HOOK_INK, 6)
    rod(kit, mesh, np.add(pin, (0, 0, -0.03)), np.add(pin, (0, 0, 0.03)), 0.020, HOOK_INK, 6)
    for (p, wide, r) in ((mid, 0.096, 0.029), (last, 0.070, 0.022)):
        rod(kit, mesh, np.add(p, (0, 0, -wide)), np.add(p, (0, 0, wide)), r, HOOK_INK, 8)
    rod(kit, mesh, at(pin, mid, 0.72, 0), at(mid, last, 0.25, 0), 0.036, HOOK_INK, 8)
    top = at(mid, last, 0.25, 0)
    foot = np.add(mid, (0.004, -0.37 if hangs else -0.34, 0.0))
    rod(kit, mesh, top, foot, 0.012, HOOK_INK, 6)
    rod(kit, mesh, (foot + top) / 2, foot, 0.014, COCK_RED, 6)


def hoses(kit, mesh, hangs):
    """Brake pipe and reservoir pipe on either side, each behind its cock."""
    for s in (-1, 1):
        for (z, colour), end_z in zip(COCKS, (0.33, 0.47)):
            paint = COCK_RED if colour == "red" else COCK_YELLOW
            z *= s
            x = X0 + 0.065
            if hangs:
                way = [(x + 0.010, 0.735, z), (x + 0.030, 0.640, z + s * 0.018), (x + 0.040, 0.520, z + s * 0.030), (x + 0.030, 0.425, z + s * 0.010), (x + 0.005, 0.385, z - s * 0.050), (x - 0.015, 0.390, z - s * 0.095)]
            else:
                way = [(x + 0.010, 0.735, z), (x + 0.070, 0.630, z - s * 0.02), (x + 0.220, 0.540, z * 0.5 + s * end_z * 0.5), (x + 0.340, 0.520, s * end_z), (HALF_LONG, 0.545, s * end_z)]
            tube(kit, mesh, way, 0.0215, HOSE, 6, 2)
            a = np.array(way[-1])
            rod(kit, mesh, a - ([0.05, -0.012, 0] if not hangs else [0, 0, -s * 0.03]), a + ([0.002, 0, 0] if not hangs else [0, 0.0, -s * 0.03]), 0.032, IRON, 8)


def cocks(kit):
    whole, kit.fine = kit.fine, kit.fine * 0.65
    for s in (-1, 1):
        for z, colour in COCKS:
            paint = COCK_RED if colour == "red" else COCK_YELLOW
            z, x = s * z, X0 + 0.065
            rod(kit, "body", (X0 - 0.10, 0.815, z), (x, 0.805, z), 0.024, IRON, 8)
            lathe(kit, "body", (x, 0.845, z), (0, -1, 0), [(0.016, -0.01), (0.038, 0.020), (0.036, 0.062), (0.027, 0.068), (0.030, 0.086), (0.026, 0.115)], paint, 8, crease=61)
            if kit.fine > 0.5:                              # a lever bent up over the beam's foot
                h = z - s * 0.050
                tube(kit, "body", [(x, 0.800, z - s * 0.030), (x + 0.004, 0.806, h), (x + 0.016, 0.850, h - s * 0.008), (x + 0.022, 0.930, h - s * 0.012)], 0.0075, paint, 5, 2)
    # On the left the train's wire for the heating, in a loop under the corner.
    tube(kit, "body", [(X0 - 0.02, 0.720, -0.840), (X0 + 0.055, 0.690, -0.870), (X0 + 0.085, 0.560, -0.945), (X0 + 0.080, 0.440, -1.060), (X0 + 0.060, 0.430, -1.160), (X0 + 0.050, 0.520, -1.250), (X0 + 0.030, 0.600, -1.290)], 0.022, HOSE, 6, 2)
    lathe(kit, "body", (X0 - 0.03, 0.745, -0.820), (0.55, -0.62, -0.30), [(0.036, 0), (0.036, 0.05), (0.030, 0.055), (0.030, 0.11)], IRON, 10)
    kit.fine = whole


def steps(kit, s):
    """A box at each corner with a hole to step into, under a tread, and a ladder that hangs from it; a second box behind."""
    z = s * 1.384
    side = lambda u, v, h: np.stack([u, v, z - s * 0.012 + s * h], -1)
    hole = rounded([(9.818, 0.886), (10.050, 0.886), (10.050, 1.068), (9.818, 1.068)], [0, 0, 0.05, 0.05], 2)
    plate(kit, "body", [(9.780, 0.850), (10.102, 0.850), (10.102, 1.245), (9.780, 1.245)], 0.012, side, BEAM_INK, [hole], edge=0.002, back=True)
    front = [(1.172, 0.870), (1.372, 0.858), (1.384, 0.900), (1.384, 1.245), (1.172, 1.245)]
    plate(kit, "body", [(-s * u, v) for u, v in front], 0.012, lambda u, v, h: np.stack([10.090 + h, v, -u], -1), BEAM_INK, edge=0.002, back=True)
    box(kit, "body", 9.780, 9.792, 0.850, 1.245, s * 1.15, z, BEAM_INK, 0)
    box(kit, "body", 9.792, 10.090, 0.870, 0.884, s * 1.172, s * 1.372, TREADPLATE.but(colour="#54585a"), 0)
    box(kit, "body", 9.400, 9.690, 0.852, 1.258, s * 1.14, s * 1.376, BEAM_INK, 0)
    box(kit, "body", 9.690, 10.110, 1.243, 1.252, s * 0.66, z, BEAM_INK, 0)
    tread(kit, 9.830, 10.132, 1.252, 1.276, s * 0.710, s * 1.376)
    # The ladder's plate, which is turned outwards, and its rung.
    leg = [(1.172, 0.510), (1.322, 0.510), (1.322, 0.810), (1.372, 0.862), (1.172, 0.862)]
    plate(kit, "body", [(-s * u, v) for u, v in leg], 0.010, lambda u, v, h: np.stack([10.040 + h, v, -u], -1), BEAM_INK, edge=0.002, back=True)
    for x in (9.795, 10.035):
        box(kit, "body", x - 0.006, x + 0.006, 0.510, 0.855, s * 1.300, s * 1.322, LEG, 0)
    tread(kit, 9.790, 10.040, 0.505, 0.527, s * 1.180, s * 1.322)


def tread(kit, x0, x1, y0, y1, z0, z1):
    """A plate of raised diamonds: bars across, near by."""
    box(kit, "body", x0, x1, y0, y1, z0, z1, TREADPLATE, 0)
    if kit.fine > 0.5:
        n = max(2, round(abs(z1 - z0) / 0.06))
        for z in np.linspace(z0, z1, n + 1)[:-1] + (z1 - z0) / n / 2:
            grid(kit, "body", [[(x, y1 + 0.002, z - 0.006), (x, y1 + 0.002, z + 0.006)] for x in (x0 + 0.012, x1 - 0.012)], TREADPLATE.but(colour="#8d9090"), out=(0, 1, 0), whole=True)


def cable(kit):
    """The cable for working two locomotives together, in its red dummy socket at the left corner."""
    x, z = 9.742, -1.400
    lathe(kit, "body", (x, 1.440, z), (0, 1, 0), [(0.030, 0), (0.056, 0.010), (0.056, 0.215), (0.042, 0.247), (0, 0.259)], RED.but(rough=0.45), 18, crease=40)
    box(kit, "body", 9.50, x - 0.02, 1.530, 1.596, -1.378, -1.366, RED_DULL, 0)
    box(kit, "body", x - 0.075, x - 0.02, 1.540, 1.590, -1.405, -1.372, RED_DULL, 0)
    # A warning on its front: yellow, with a black edge and stroke.
    spot = lambda u, v, h: (x + 0.0565 + h, 1.560 + v, z - u)
    for k, (size, ink) in enumerate(((0.040, GAP), (0.033, Paint("#d8b012", 0.5, 0, 0.3)))):
        kit.add("body", [spot(-size, -size * 0.75, k * 0.0012), spot(size, -size * 0.75, k * 0.0012), spot(0, size, k * 0.0012)], [(0, 1, 2), (2, 1, 0)][:2 - k], ink)
    kit.add("body", [spot(*p, 0.0024) for p in ((0.004, 0.016), (-0.009, -0.002), (-0.001, -0.001), (-0.004, -0.018), (0.009, 0.002), (0.001, 0.001))], [(0, 1, 2), (3, 4, 5)], GAP)
    tube(kit, "body", [(x, 1.445, z), (x, 1.300, z - 0.005), (x - 0.005, 1.000, z - 0.006), (x - 0.01, 0.720, z), (x - 0.02, 0.560, z + 0.020), (x - 0.06, 0.500, z + 0.06), (x - 0.12, 0.560, z + 0.11), (x - 0.13, 0.700, z + 0.14)], 0.024, HOSE, 6, 2)
    for y in (1.395, 0.80):
        lathe(kit, "body", (x - 0.004, y, z - 0.003), (0, 1, 0), [(0.025, 0), (0.031, 0.006), (0.031, 0.045), (0.025, 0.052)], HOSE, 10)


RED_DULL = RED.but(rough=0.5, grime=0.9)


def plough(kit):
    """A plate across the track, lowest in the middle, cut off at its corners."""
    zs = np.array([0, 0.28, 0.55, 0.74, 0.872, 0.878, 0.95, 1.10, 1.25])
    foot = np.array([0.190, 0.207, 0.232, 0.260, 0.300, 0.406, 0.408, 0.530, 0.650])
    x = lambda z, y: 9.620 - 0.13 * z ** 2 - 0.10 * np.clip((0.55 - y) / 0.35, 0, 1)
    for s in (-1, 1):
        rows = []
        for t in np.linspace(0, 1, 5 if kit.fine > 0.5 else 3):
            y = foot + (0.85 - foot) * t
            rows.append(np.c_[x(zs, y), y, s * zs])
        grid(kit, "body", np.array(rows), SKIRT.but(colour="#35383b", grime=0.45), out=(1, 0, 0), crease=40, whole=True)
        edge = rows[0]
        grid(kit, "body", np.stack([edge, edge - [0.02, -0.01, 0]]), SKIRT, out=(0, -1, 0), whole=True)


def end(kit):
    behind(kit)
    beam(kit)
    cocks(kit)
    cable(kit)
    plough(kit)
    for s in (-1, 1):
        steps(kit, s)
