"""The deck between the cabs and what stands on it: two pantographs, the breaker, and the bar that joins them on its insulators.

Places along it are off 5629 from the side (2012) and 5605 (2014), those across it off 5611 from above (2022), which has one tall white insulator where
others have a brown post. What is hidden between the insulators at either end, and the far side of the breaker, is ASSUMED.
"""
import numpy as np

from lib.kit import box, grid, lathe, rod, tube
from plan import *  # noqa: F403

ENDS_AT = 7.12                                              # the deck goes on under both hoods
WELL_Y, WELLS_X = 3.812, (3.95, 3.60)                       # the pantographs stand lower: from here on, ahead and behind
BAR_Y = 4.200


def deck(kit):
    whole = kit.fine > 0.5
    # Over the slope a light strip turns in to a dark rail.
    line = [(3.800, 1.145), (3.822, 1.128), (3.838, 1.100), (3.843, 1.075)]
    rail = [(3.843, 1.075), (3.848, 1.070), (3.848, 1.030), (3.840, 1.024), (3.808, 1.022)]
    for s in (-1, 1):
        for path, paint in ((line, GREY_TOP), (rail, GAP.but(colour="#24272a", grime=0.9))):
            grid(kit, "body", [[(x, y, s * (z - 0.03 * (abs(x) == ENDS_AT))) for x in (-ENDS_AT, -7.07, 0, 7.07, ENDS_AT)] for y, z in path], paint, out=(0, 1, s * 0.6), crease=40, whole=True)
    w = 1.023
    a, b = WELLS_X
    cross = np.linspace(-w, w, 7)
    crown = lambda z: 0.030 * (1 - (z / w) ** 2)
    rows = [(-b - 0.16, lambda z: WELL_Y), (-b, lambda z: 3.845 + crown(z)), (a, lambda z: 3.845 + crown(z)), (a + 0.16, lambda z: WELL_Y)]
    grid(kit, "body", [[(x, y(z), z) for z in cross] for x, y in rows], DECKING, out=(0, 1, 0), crease=20, whole=True)
    for s in (-1, 1):                                       # the sheets' ends stand over the rail's inner side
        grid(kit, "body", [[(x, 3.845, s * w), (x, 3.800, s * w)] for x in (-b, a)], DECKING, out=(0, 0, s), whole=True)
    grid(kit, "body", [[(x, WELL_Y, z) for z in (-w, w)] for x in (a + 0.16, ENDS_AT)], WELL_INK, out=(0, 1, 0), whole=True)
    grid(kit, "body", [[(x, WELL_Y, z) for z in (-w, w)] for x in (-ENDS_AT, -b - 0.16)], WELL_INK, out=(0, 1, 0), whole=True)
    if whole:
        for x in (-3.0, -1.25, 1.25, 3.0):                  # joints between the hatches, and eyes to lift them by
            grid(kit, "body", [[(q, 3.8462 + crown(z), z) for z in cross] for q in (x - 0.006, x + 0.006)], GAP, out=(0, 1, 0), whole=True)
        for x in (-2.45, -0.70, 0.95, 2.72):
            for z in (-0.72, 0.72):
                box(kit, "body", x - 0.045, x + 0.045, 3.855, 3.905, z - 0.006, z + 0.006, DECKING.but(colour="#4e5154"), 0)
        for x in np.arange(-6.3, 6.4, 1.8):                 # screws in the rail
            for s in (-1, 1):
                lathe(kit, "body", (x, 3.848, s * 1.05), (0, 1, 0), [(0.012, 0), (0.010, 0.007), (0, 0.008)], STEEL.but(rough=0.5), 5, crease=180)
    # A grating let into the front hatch.
    x0, x1, z0, z1 = 2.95, 3.85, 0.18, 0.86
    plate_y = lambda z: 3.8475 + crown(z)
    grid(kit, "body", [[(x, plate_y(z), z) for z in (z0, (z0 + z1) / 2, z1)] for x in (x0, x1)], DARK, out=(0, 1, 0), whole=True)
    if whole:
        for x in np.arange(x0 + 0.03, x1, 0.06):
            grid(kit, "body", [[(q, plate_y(z) + 0.003, z) for z in (z0, (z0 + z1) / 2, z1)] for q in (x - 0.007, x + 0.007)], DECKING.but(colour="#8c837a"), out=(0, 1, 0), whole=True)


def insulator(kit, mesh, x, z, y0, y1, paint, cap, sheds, r):
    """As lib.roof's, lighter: there are two dozen of them."""
    h, profile = (y1 - y0) / sheds, [(r * 0.55, 0)]
    for i in range(sheds):
        profile += [(r, (i + 0.42) * h), (r * 0.55, (i + 0.72) * h)]
    n = 6 if r < 0.09 else 8 if r < 0.12 else 12
    lathe(kit, mesh, (x, y0, z), (0, 1, 0), profile + [(r * 0.5, y1 - y0)] + [(0, y1 - y0)] * (kit.least > 0), paint, n, crease=61)
    lathe(kit, mesh, (x, y1 - 0.004, z), (0, 1, 0), [(r * 0.5, 0), (r * 0.62, 0.030), (0, 0.032)], cap, n, crease=61)


def post(kit, x, z, y0, y1, paint, r=0.066, sheds=5, foot=True):
    if foot:
        box(kit, "body", x - 0.095, x + 0.095, y0 - 0.01, y0 + 0.022, z - 0.06, z + 0.06, IRON, 0)
    insulator(kit, "body", x, z, y0 + 0.018 * foot, y1, paint, STEEL.but(rough=0.5), sheds, r)


def bar(kit):
    """The red bar along the middle on its posts, with a soft link in it."""
    for x, paint in ((-3.73, INSULATOR), (-2.03, INSULATOR_BLUE), (-0.38, INSULATOR_BLUE), (0.39, INSULATOR_BLUE), (2.12, INSULATOR)):
        post(kit, x, 0.0, 3.868, 4.170, paint)
    for path in ([(-4.05, BAR_Y - 0.02, 0.10), (-3.80, BAR_Y, 0.0), (-0.28, BAR_Y, 0.0)], [(0.28, BAR_Y, 0.0), (3.55, BAR_Y, 0.0), (4.30, BAR_Y + 0.045, 0.0), (4.62, BAR_Y + 0.045, 0.0)]):
        tube(kit, "body", path, 0.0165, BUS, 8, 0)
    tube(kit, "body", [(-0.30, BAR_Y, 0), (-0.15, BAR_Y - 0.004, 0), (0.0, BAR_Y - 0.030, 0), (0.15, BAR_Y - 0.004, 0), (0.30, BAR_Y, 0)], 0.011, IRON, 6, 3)
    for x in (-0.30, 0.30):
        rod(kit, "body", (x - 0.06, BAR_Y, 0), (x + 0.06, BAR_Y, 0), 0.024, IRON, 8)
    # A thick insulator beside it: the voltage transformer.
    box(kit, "body", -2.07, -1.52, 3.862, 3.880, -0.62, -0.20, IRON, 0.006)
    post(kit, -1.82, -0.40, 3.875, 4.170, INSULATOR, 0.170, 7, False)
    lathe(kit, "body", (-1.82, 4.170, -0.40), (0, 1, 0), [(0.10, 0), (0.150, 0.004), (0.150, 0.014), (0.04, 0.024), (0.030, 0.060), (0, 0.062)], STEEL.but(rough=0.5), 18)
    tube(kit, "body", [(-1.82, 4.215, -0.40), (-1.80, 4.235, -0.20), (-1.84, 4.205, 0.0)], 0.009, IRON, 5, 3)


def front_gear(kit):
    """Ahead: a tall insulator at the bar's end and the pantograph's own connections."""
    post(kit, 4.36, 0.0, 3.815, 4.225, INSULATOR_WHITE, 0.100, 9)
    lathe(kit, "body", (4.36, 4.225, 0.0), (0, 1, 0), [(0.06, 0), (0.06, 0.035), (0.02, 0.045), (0.016, 0.09), (0, 0.092)], STEEL.but(rough=0.5), 12)
    post(kit, 4.60, 0.12, 3.815, 4.050, INSULATOR_BLUE, 0.075, 5)
    post(kit, 4.76, -0.28, 3.815, 4.150, INSULATOR, 0.100, 5)
    tube(kit, "body", [(4.60, 4.245, 0.0), (4.85, 4.17, 0.05), (5.10, 4.11, 0.10), (5.28, 4.10, 0.20)], 0.012, IRON, 6, 3)
    tube(kit, "body", [(4.76, 4.18, -0.28), (4.95, 4.16, -0.22), (5.20, 4.10, -0.16)], 0.010, IRON, 5, 3)
    # The light cable that earths it, and the post that holds its end.
    tube(kit, "body", [(4.48, 3.835, 0.42), (4.95, 3.850, 0.52), (5.60, 3.960, 0.64), (6.25, 4.120, 0.73), (6.60, 4.155, 0.75)], 0.012, WHITE, 6, 4)
    lathe(kit, "body", (6.62, 3.805, 0.75), (0, 1, 0), [(0.06, 0), (0.06, 0.014), (0.034, 0.020), (0.031, 0.345), (0.022, 0.362), (0, 0.366)], PAN.but(colour="#85888a"), 12)


def rear_gear(kit):
    """Behind: the main breaker lying over its insulators."""
    post(kit, -4.61, -0.22, 3.815, 4.060, INSULATOR, 0.150, 5)
    post(kit, -4.10, -0.22, 3.880, 4.150, INSULATOR, 0.110, 4)
    post(kit, -4.62, 0.34, 3.815, 4.040, INSULATOR_BLUE, 0.075, 5)
    y, z = 4.245, -0.22
    steel = STEEL.but(colour="#a6a8a6", rough=0.45)
    lathe(kit, "body", (-4.78, y, z), (1, 0, 0), [(0, 0), (0.085, 0.002), (0.105, 0.03), (0.105, 0.22), (0.080, 0.27), (0.075, 0.33)], steel, 16)
    sheds = [(0.075, 0.0)]
    for i in range(7):
        sheds += [(0.070, i * 0.048 + 0.008), (0.098, i * 0.048 + 0.022), (0.070, i * 0.048 + 0.038)]
    sheds.append((0.078, 0.340))
    lathe(kit, "body", (-4.45, y, z), (1, 0, 0), sheds, INSULATOR, 16)
    lathe(kit, "body", (-4.11, y, z), (1, 0, 0), [(0.078, 0), (0.100, 0.03), (0.100, 0.20), (0.082, 0.24), (0.074, 0.31), (0.05, 0.345), (0, 0.35)], steel, 16)
    for x in (-4.66, -4.05):
        box(kit, "body", x - 0.06, x + 0.06, 4.05, 4.18, z - 0.05, z + 0.05, steel, 0.01)
    tube(kit, "body", [(-4.02, y + 0.07, z), (-3.95, y + 0.10, z + 0.10), (-4.02, BAR_Y + 0.01, 0.06), (-4.06, BAR_Y - 0.015, 0.10)], 0.011, IRON, 6, 4)
    tube(kit, "body", [(-4.72, y + 0.09, z), (-4.95, y + 0.06, z + 0.05), (-5.15, 4.16, 0.0), (-5.26, 4.12, 0.10)], 0.012, IRON, 6, 4)


def pantograph(kit, e, up):
    """Over one end, `e` ahead or behind: its knee goes out over the cab, its head comes back. Folded, or up at the wire."""
    M, steel, whole = PAN, STEEL.but(colour="#8e9090", rough=0.5), kit.fine
    kit.fine *= 0.64
    P = lambda x, y, z: np.array([e * x, y, z], float)
    bx = lambda x0, x1, y0, y1, z0, z1, paint=M, r=0.006: box(kit, "body", e * x0, e * x1, y0, y1, z0, z1, paint, r)
    base = 4.050
    for x in (5.33, 6.13):
        for z in (-0.52, 0.52):
            post(kit, e * x, z, WELL_Y, base - 0.03, INSULATOR, 0.080, 3)
    for z in (-0.52, 0.52):
        bx(5.14, 6.29, base, base + 0.072, z - 0.035, z + 0.035)
    for x in (5.16, 5.62, 6.26):
        bx(x - 0.035, x + 0.035, base, base + 0.065, -0.52, 0.52)
    # The shaft the arm turns on, its springs, and the lifting gear beside it.
    shaft = P(5.38, base + 0.105, 0)
    rod(kit, "body", shaft + [0, 0, -0.44], shaft + [0, 0, 0.44], 0.042, M, 12)
    for z in (-0.42, 0.42):
        bx(5.33, 5.43, base + 0.03, base + 0.155, z - 0.016, z + 0.016)
    for z in (-0.20, 0.20):
        rod(kit, "body", P(5.42, base + 0.10, z), P(6.15, base + 0.085, z), 0.030, steel, 10)
        rod(kit, "body", P(5.55, base + 0.097, z), P(6.05, base + 0.087, z), 0.044, M, 12)
    bx(5.10, 5.34, base + 0.06, base + 0.235, 0.16, 0.36, M.but(colour="#55595b"), 0.02)
    bx(5.06, 5.26, base + 0.05, base + 0.20, -0.38, -0.20, M, 0.02)
    lathe(kit, "body", P(5.50, base + 0.07, -0.33), (0, 1, 0), [(0, 0), (0.10, 0), (0.10, 0.05), (0.06, 0.09), (0, 0.095)], M, 14)
    top = CONTACT_WIRE_M - 0.004 if up else 4.318
    head = P(5.56, top - (0.145 if up else 0.085), 0)
    knee = P(7.33, 4.875, 0) if up else P(7.44, 4.285, 0)
    way = (knee - shaft) / np.linalg.norm(knee - shaft)
    across = np.array([-way[1], way[0], 0]) * e
    rod(kit, "body", shaft, knee, 0.058, M.but(colour="#5b5f62"), 16, 0.043)
    # The cross-piece at the knee, and two arms that spread from its ends to those of the head.
    for d, h in ((0.0, 0.030), (0.085, 0.018)):
        rod(kit, "body", knee - way * d + [0, 0, -0.17], knee - way * d + [0, 0, 0.17], h, M, 10)
    ends = [(knee + [0, 0, z * 0.165], head + [0, 0, z * 0.44]) for z in (-1, 1)]
    for a, b in ends:
        rod(kit, "body", a, b, 0.024, M, 10, 0.018)
    for (a, b), (c, d) in (ends, ends[::-1]):                # two thin stays cross between them
        rod(kit, "body", a + (b - a) * 0.10, c + (d - c) * 0.72, 0.006, steel, 5)
    foot = knee + across * (-0.17 if up else -0.075) - way * 0.10
    for z in (-0.07, 0.07):
        rod(kit, "body", knee + [0, 0, z], foot, 0.011, M, 6)
    rod(kit, "body", foot, P(5.72, base + 0.06, 0.06), 0.015, M, 8)
    rod(kit, "body", knee + [0, -0.03, 0.10], head + [0, -0.045, 0.10], 0.008, steel, 6)
    # The head: two strips of carbon in their pans, with horns that bend down.
    rod(kit, "body", head + [0, 0, -0.50], head + [0, 0, 0.50], 0.019, M, 10)
    for s in (-1, 1):
        bx(5.56 - 0.20, 5.56 + 0.20, head[1] - 0.015, head[1] + 0.015, s * 0.47 - 0.010, s * 0.47 + 0.010)
        for dx in (-0.17, 0.17):
            rod(kit, "body", head + [dx, 0, s * 0.47], [head[0] + dx, top - 0.03, s * 0.47], 0.014, steel, 6)
    for dx in (-0.17, 0.17):
        cx = head[0] + dx
        box(kit, "body", cx - 0.020, cx + 0.020, top - 0.042, top - 0.021, -0.56, 0.56, M, 0.004)
        box(kit, "body", cx - 0.018, cx + 0.018, top - 0.022, top, -0.53, 0.53, CARBON, 0.005)
        for s in (-1, 1):
            tube(kit, "body", [(cx, top - 0.030, s * 0.55), (cx, top - 0.042, s * 0.66), (cx, top - 0.090, s * 0.79), (cx, top - 0.175, s * 0.90), (cx, top - 0.240, s * 0.955)], 0.0125, M, 7, 3)
    # Bare copper round the joints.
    for a, b, c in ((shaft + [0, 0.03, 0.12], shaft + way * 0.10 + across * 0.16 + [0, 0, 0.16], shaft + way * 0.34 + across * 0.055), (knee - way * 0.20 + across * 0.04, knee + across * 0.13 + [0, 0, 0.05], knee + (head - knee) * 0.12 + [0, 0.02, 0.18])):
        tube(kit, "body", [a, b, c], 0.009, WHITE.but(colour="#a59c8c"), 5, 5)
    kit.fine = whole


def roof(kit):
    deck(kit)
    bar(kit)
    whole, kit.fine = kit.fine, kit.fine * 0.8
    front_gear(kit)
    rear_gear(kit)
    kit.fine = whole
    pantograph(kit, 1, False)
    pantograph(kit, -1, True)


def horn(kit):
    """The bell-shaped horn on its stand between the deck and the hood, and a low vent. Each cab has them."""
    x, z = 6.90, -0.62
    for t in np.radians((20, 140, 260)):
        rod(kit, "body", (x + 0.10 * np.cos(t), WELL_Y, z + 0.10 * np.sin(t)), (x + 0.04 * np.cos(t), 3.90, z + 0.04 * np.sin(t)), 0.006, IRON, 5)
    lathe(kit, "body", (x, 3.885, z), (0, 1, 0), [(0.030, 0), (0.100, 0.004), (0.090, 0.03), (0.068, 0.11), (0.050, 0.140), (0, 0.146)], PAN.but(colour="#3b3e40", rough=0.55), 16)
