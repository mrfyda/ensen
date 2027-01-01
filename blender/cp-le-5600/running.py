"""The bogies, and the case between them. Off 5603 (2018), 5605 (2014), 5610 (2015) and 5620 in the sun (2025) from the side, and the axle box at the front
square on (2021): a low beam over the axle boxes, two tall coil springs in a cradle in its middle that carry the body, and an axle box on three arms
between a pair of springs. Either side of a bogie is the other turned about. What lies behind the beam is ASSUMED.
"""
import numpy as np

from lib.kit import box, grid, lathe, plate, rod, rounded, tube
from lib.skin import Skin

from plan import *  # noqa: F403


def coil(kit, x, z, y0, y1, r, wire, turns, paint=COIL):
    """A spring as a skin over its turns, which climbs with them: the shade between them is baked on it."""
    if kit.fine < 0.25:                                     # from further off it is a drum
        lathe(kit, "body", (x, y0, z), (0, 1, 0), [(r, 0), (r, y1 - y0)], paint, 7)
        return
    n, pitch = 12 if r > 0.11 else 10, (y1 - y0) / (turns + 1)
    turn = [(0.0, -wire * 1.1), (0.30, wire * 0.85), (0.58, wire * 0.85)] if r > 0.11 else [(0.0, -wire), (0.45, wire)]
    along = [(k + t, r + d) for k in range(int(turns)) for t, d in turn] + [(int(turns), r - wire)]
    t = np.radians([*np.linspace(-90, 90, n // 2 + 1), 150, 210, 270]) + np.pi / 2 * np.sign(z)     # round on the side one sees
    grid(kit, "body", [[(x + q * np.cos(a), y0 + pitch * (h + (a - t[0]) / (2 * np.pi)), z + q * np.sin(a)) for a in t] for h, q in along], paint, flip=True, crease=75, whole=True)


def bogie(kit, at):
    """`at` is its middle."""
    whole = kit.fine
    kit.fine *= 0.47                                        # low down and brown
    near = whole > 0.5
    for s in (-1, 1):
        # Along each side one goes by `u`, which runs ahead on the right and back on the left.
        P = lambda u, y, z: (at + s * u, y, s * z)
        put = lambda z: (lambda u, v, h: np.stack([at + s * u, v, s * (z + h)], -1))
        def slab(shape, z, thick, paint=BOGIE, r=0.02, edge=0.008):
            plate(kit, "body", rounded(shape, r, 1) if r else np.array(shape), thick, put(z), paint, edge=edge if near else 0)
        def block(u0, u1, y0, y1, z0, z1, paint=BOGIE, r=0):
            box(kit, "body", at + s * u0, at + s * u1, y0, y1, s * z0, s * z1, paint, r)
        beam(kit, slab, block)
        cradle(kit, P, slab, block, at, s)
        for e in (-1, 1):
            axle_box(kit, P, slab, block, e, at, s, near)
        fittings(kit, P, slab, block, near, at * s > 0)
    for e in (-1, 1):
        x = at + e * AXLE_IN
        wheels(kit, x)
        rod(kit, "body", (x - e * 0.62, 0.62, -0.50), (x - e * 0.62, 0.62, 0.50), 0.33, UNDER, 24)       # the motor
        box(kit, "body", x - 0.30, x + 0.30, 0.30, 0.88, e * 0.50, e * 0.66, UNDER, 0.05)
    box(kit, "body", at - 0.42, at + 0.42, 0.42, 0.86, -1.02, 1.02, UNDER, 0)
    kit.fine = whole


def wheels(kit, x):
    """As lib.bogie's, without what the motors hide."""
    r, back = WHEEL_R, GAUGE_M / 2 - 0.022
    for s in (-1, 1):
        o, a = np.array([x, r, s * (back + 0.135)]), np.array([0, 0, float(s)])
        lathe(kit, "body", o, a, [(r + 0.026, -0.135), (r + 0.026, -0.112), (r + 0.002, -0.098), (r - 0.004, 0.0), (r - 0.060, 0.0)], TREAD, 42, crease=40)
        lathe(kit, "body", o, a, [(r - 0.060, 0.0), (r - 0.085, -0.030), (0.170, -0.045), (0.130, 0.020), (0, 0.020)], WHEEL, 42, crease=40)
        lathe(kit, "body", o, a, [(0, -0.136), (r + 0.026, -0.135)], WHEEL, 42)
    rod(kit, "body", (x, r, -back), (x, r, back), 0.095, WHEEL, 14)


def beam(kit, slab, block):
    """From one axle to the other, low in the middle, and over the wheels behind that."""
    slab([(-1.02, 0.315), (-0.60, 0.285), (0.60, 0.285), (1.02, 0.315), (1.18, 0.380), (1.18, 0.470), (0.96, 0.500), (0.60, 0.470), (-0.60, 0.470), (-0.96, 0.500), (-1.18, 0.470), (-1.18, 0.380)], 1.090, 0.100)
    slab([(-2.25, 0.740), (-1.95, 0.720), (-1.10, 0.860), (-0.70, 0.720), (0.70, 0.720), (1.10, 0.860), (1.95, 0.720), (2.25, 0.740), (2.25, 0.900), (1.95, 0.985), (-1.95, 0.985), (-2.25, 0.900)], 0.985, 0.060, BOGIE.but(colour="#40372f"), 0.05)


def cradle(kit, P, slab, block, at, s):
    block(-0.36, 0.36, 0.462, 0.498, 1.080, 1.385, BOGIE_LIGHT)
    # Its ends stand up as rounded plates; the one towards the damper is taller and goes on along the beam.
    slab([(0.290, 0.455), (0.72, 0.440), (0.74, 0.560), (0.60, 0.690), (0.40, 0.690), (0.295, 0.640)], 1.345, 0.022, BOGIE_LIGHT, 0.05, 0.004)
    slab([(-0.42, 0.450), (-0.29, 0.455), (-0.29, 0.600), (-0.33, 0.650), (-0.40, 0.640), (-0.42, 0.600)], 1.345, 0.022, BOGIE_LIGHT, 0.03, 0.004)
    slab([(-0.060, 0.495), (0.060, 0.495), (0.012, 0.630), (-0.012, 0.630)], 1.355, 0.016, BOGIE_LIGHT, 0.008, 0.003)
    for u in (-0.158, 0.158):
        coil(kit, at + s * u, s * 1.235, 0.490, 1.050, 0.118, 0.026, 6)
        lathe(kit, "body", P(u, 0.495, 1.235), (0, 1, 0), [(0.100, 0), (0.098, 0.060), (0.070, 0.075), (0, 0.075)], BOGIE, 14)


def axle_box(kit, P, slab, block, e, at, s, near):
    """`e` is away from the bogie's middle."""
    c, y = e * AXLE_IN, WHEEL_R
    q = lambda pts: [(c + e * u, y + v) for u, v in pts][::e]
    # A casting of three arms: one up and out under its spring's top, two down to the feet that the springs stand on.
    slab(q([(0.265, 0.205), (0.110, 0.205), (0.060, 0.130), (-0.060, 0.160), (-0.150, 0.060), (-0.345, -0.215), (-0.365, -0.300), (-0.120, -0.345), (-0.035, -0.245), (0.100, -0.245), (0.240, -0.440), (0.520, -0.440), (0.545, -0.355), (0.330, -0.330), (0.215, -0.070), (0.215, 0.080), (0.300, 0.170)]), 1.120, 0.070, BOGIE_LIGHT, 0.03, 0.010)
    lathe(kit, "body", P(c, y, 1.185), (0, 0, s), [(0.178, 0), (0.176, 0.028), (0.116, 0.034), (0.112, 0.072), (0, 0.080)], BOGIE_LIGHT, 36, crease=40)
    if near:
        for k in range(8):
            t = np.pi / 4 * k
            lathe(kit, "body", P(c + 0.148 * np.cos(t), y + 0.148 * np.sin(t), 1.216), (0, 0, s), [(0.013, 0), (0, 0.013)], BOGIE, 4, crease=180)
        for k in range(4):
            t = np.pi / 2 * k
            lathe(kit, "body", P(c + 0.072 * np.cos(t), y + 0.072 * np.sin(t), 1.263), (0, 0, s), [(0.012, 0), (0, 0.011)], STEEL.but(colour="#8d8376", rough=0.6, metal=0.3), 4, crease=180)
    for u, low in ((0.345, 0.270), (-0.285, 0.330)):
        coil(kit, at + s * (c + e * u), s * 1.090, low - 0.01, 0.830, 0.096, 0.024, 5)
        lathe(kit, "body", P(c + e * u, 0.785, 1.090), (0, 1, 0), [(0, 0), (0.128, 0), (0.128, 0.030), (0.060, 0.045), (0.060, 0.100)], BOGIE, 12, crease=61)
        lathe(kit, "body", P(c + e * u, low - 0.030, 1.090), (0, 1, 0), [(0.118, 0), (0.122, 0.030), (0, 0.030)], BOGIE, 12, crease=61)
    # The wire that earths the axle, in a bow to the beam.
    if near:
        tube(kit, "body", [P(c - e * 0.075, y - 0.095, 1.265), P(c - e * 0.170, y - 0.200, 1.300), P(c - e * 0.310, y - 0.265, 1.300), P(c - e * 0.420, y - 0.200, 1.280), P(c - e * 0.455, y - 0.060, 1.250)], 0.013, BOGIE_LIGHT.but(colour="#7c6c59"), 7, 5)
    # Brake gear behind: a cylinder that leans, outside the axle.
    rod(kit, "body", P(c + e * 0.62, 0.830, 1.000), P(c + e * 0.47, 0.330, 1.060), 0.060, BOGIE, 16)
    rod(kit, "body", P(c + e * 0.66, 0.950, 0.990), P(c + e * 0.62, 0.820, 1.000), 0.030, BOGIE, 16)


def fittings(kit, P, slab, block, near, reservoir):
    # The yaw damper on the one side of the springs, between the cradle's end and a bracket of the body.
    y = 0.800
    rod(kit, "body", P(0.470, y, 1.325), P(0.820, y + 0.008, 1.325), 0.056, BOGIE_LIGHT, 20)
    rod(kit, "body", P(0.815, y + 0.008, 1.325), P(1.140, y + 0.016, 1.325), 0.045, BOGIE_LIGHT, 18)
    block(0.395, 0.480, 0.690, 0.890, 1.270, 1.365, BOGIE)
    block(1.060, 1.150, 0.770, 0.865, 1.290, 1.400, BOGIE)
    slab([(0.930, 1.040), (1.310, 1.040), (1.290, 0.985), (1.170, 0.890), (1.110, 0.735), (1.055, 0.735), (1.045, 0.900)], 1.405, 0.030, BAND, 0.015, 0.004)
    block(1.060, 1.135, 0.745, 0.900, 1.330, 1.410, BAND)
    # On the other a hanger that catches the bogie when the body is lifted: a tab on the band, and the strap under it.
    slab([(-0.965, 1.033), (-0.690, 1.033), (-0.690, 1.120), (-0.720, 1.150), (-0.965, 1.160)], 1.508, 0.008, BAND, 0.02, 0.002)
    slab([(-0.940, 1.040), (-0.700, 1.040), (-0.735, 0.990), (-0.745, 0.860), (-0.955, 0.860)], 1.425, 0.075, BAND.but(grime=0.9), 0.01, 0.006)
    slab([(-0.955, 0.880), (-0.745, 0.880), (-0.745, 0.625), (-0.800, 0.595), (-0.920, 0.600), (-0.955, 0.640)], 1.415, 0.060, BOGIE_LIGHT, 0.02, 0.006)
    block(-0.885, -0.815, 0.650, 0.730, 1.472, 1.482, GAP, 0)
    # A slanted damper beside the springs, a reservoir beside the inner axle on one side alone, and boxes under the sole.
    rod(kit, "body", P(-0.545, 0.950, 1.250), P(-0.500, 0.560, 1.250), 0.052, BOGIE, 16)
    if reservoir:
        lathe(kit, "body", P(-2.070, 0.330, 1.140), (0, 1, 0), [(0, 0), (0.150, 0), (0.160, 0.016), (0.160, 0.330), (0.150, 0.346), (0, 0.350)], BOGIE, 30, crease=40)
        for y in (0.385, 0.625):
            lathe(kit, "body", P(-2.070, y, 1.140), (0, 1, 0), [(0.160, 0), (0.168, 0.003), (0.168, 0.022), (0.160, 0.025)], BOGIE_LIGHT, 30)
    block(-1.440, -1.210, 0.915, 1.040, 1.300, 1.420, BOGIE_LIGHT, 0.012)
    if near:
        tube(kit, "body", [P(-1.15, 1.00, 1.34), P(-1.12, 0.80, 1.35), P(-1.10, 0.55, 1.33), P(-1.18, 0.40, 1.30), P(-1.34, 0.36, 1.28)], 0.014, HOSE, 6, 4)
        tube(kit, "body", [P(0.98, 1.02, 1.36), P(0.92, 0.88, 1.38), P(0.79, 0.74, 1.36), P(0.76, 0.50, 1.32), P(0.88, 0.36, 1.30), P(1.08, 0.38, 1.28)], 0.017, BOGIE_LIGHT, 7, 4)
        tube(kit, "body", [P(-2.20, 0.515, 1.08), P(-1.2, 0.515, 1.05), P(0, 0.44, 1.04), P(1.2, 0.515, 1.05), P(2.20, 0.515, 1.08)], 0.011, IRON, 5, 3)


def side_step(kit, s):
    """The Driver's step beside the outer axle: an open frame of two treads, on a plate."""
    z0, z1 = s * 1.285, s * 1.405
    x0, x1 = 7.205, 7.650
    for y in (0.478, 0.820):
        box(kit, "body", x0, x1, y, y + 0.028, z0, z1, TREADPLATE.but(colour="#7c6f60", metal=0.25), 0)
        if kit.fine > 0.5:
            for x in np.linspace(x0, x1, 11)[:-1] + 0.022:
                grid(kit, "body", [[(x - 0.006, y + 0.030, z), (x + 0.006, y + 0.030, z)] for z in (z0 + s * 0.008, z1 - s * 0.008)], BOGIE_LIGHT.but(colour="#9a8b77"), out=(0, 1, 0), whole=True)
    for x in (x0, x1 - 0.022):
        box(kit, "body", x, x + 0.022, 0.478, 0.848, z0, z1, BOGIE_LIGHT, 0)
    box(kit, "body", x1 + 0.010, x1 + 0.045, 0.460, 1.030, s * 1.18, s * 1.340, BOGIE, 0)


CASE = (2.572, 1.380)                                       # half its length, and where its sheets meet


def case(kit):
    """The transformer's tub between the bogies, flush with the band, its foot drawn in."""
    a, joint = CASE
    half_ = lambda y: 1.487 - 0.20 * np.clip((0.56 - np.asarray(y, float)) / 0.26, 0, 1) ** 1.7
    ys = np.array([0.300, 0.330, 0.370, 0.420, 0.480, 0.560, 0.800, 1.024])
    for s in (-1, 1):
        skin = Skin(s, half_)
        for x0, x1 in ((-a, -joint - 0.004), (-joint + 0.004, joint - 0.004), (joint + 0.004, a)):
            grid(kit, "body", [[skin.base(x, y) for x in (x0, x1)] for y in ys], SKIRT, out=(0, 0, s), crease=30, whole=True)
        for x in (-joint, joint):
            grid(kit, "body", [[skin.at(q, y, -0.004) for q in (x - 0.006, x + 0.006)] for y in ys], GAP, out=(0, 0, s), whole=True)
        grid(kit, "body", [[(x, 1.024, s * z) for x in (-a, a)] for z in (1.30, 1.487)], SKIRT, out=(0, 1, 0), whole=True)
    z = half_(ys)
    for e in (-1, 1):
        grid(kit, "body", [[(e * a, y, w) for w in (-q, q)] for y, q in zip(ys, z)], SKIRT, out=(e, 0, 0), whole=True)
    grid(kit, "body", [[(x, ys[0], w) for w in (-z[0], z[0])] for x in (-a, a)], UNDER, out=(0, -1, 0), whole=True)
    # Between its end and the inner axle, darker and narrower, it slopes up to the floor.
    for e in (-1, 1):
        plate(kit, "body", [(a, 0.345), (a + 0.15, 0.345), (a + 0.90, 0.780), (a + 0.90, 0.990), (a, 0.990)][::1], 2.30, lambda u, v, h: np.stack([e * u, v, h - 1.15], -1), UNDER, edge=0.0, back=True)


def floor(kit):
    """The dark under the body, as far as the cabs' own."""
    box(kit, "body", -7.62, 7.62, 0.995, SOLE + 0.004, -1.41, 1.41, UNDER, 0)


def running(kit):
    for at in (-BOGIE_X, BOGIE_X):
        bogie(kit, at)
    case(kit)
    floor(kit)
