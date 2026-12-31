"""The rest of a car: what stands on its roof, its ends, what hangs under it, its coupler, and the saloon."""
import numpy as np

from lib.kit import box, cut, grid, grown, lathe, plate, rod, round_rect, rounded, tube
from lib.roof import breaker, insulator, pantograph
from lib.skin import Surface

from plan import *  # noqa: F403
from running import HOSE, bogie

ON_ROOF = dict(pan=PAN, insulator=INSULATOR, carbon=CARBON, steel=STEEL, rubber=RUBBER)
AIR = dict(half=2.783, end=0.95, base=3.70, top=4.298, low=1.05, wide=0.843)


def on_roof(z):
    y = np.linspace(CANT, ROOF_M, 400)
    return float(np.interp(-abs(z), -half(y), y))


class Flank(Surface):
    """One leaning side of the air conditioning, over (x, how far up it)."""

    def __init__(self, side, mid):
        self.side, self.turn, self.mid = side, side, mid

    def base(self, u, v):
        a = AIR
        z = a["low"] + (a["wide"] - a["low"]) * np.asarray(v) / (a["top"] - a["base"])
        return np.stack([np.asarray(u, float) + self.mid, a["base"] + np.asarray(v, float), self.side * z], -1)


def air_conditioning(kit, mid):
    """A casing with grilles in its leaning sides and two fans on top, between two fairings that sweep down to the roof."""
    a, tall = AIR, AIR["top"] - AIR["base"]
    x = a["half"] - a["end"]
    for s in (-1, 1):
        skin = Flank(s, mid)
        holes = []
        for x0, x1, n, y0, y1 in ((-0.86, -0.32, 1, 0.20, 0.46), (-0.28, 0.27, 1, 0.20, 0.46), (0.31, 0.83, 1, 0.20, 0.46), (-1.67, -1.02, 1, 0.23, 0.42), (1.04, 1.67, 1, 0.23, 0.42)):
            hole = round_rect(x0, y0, x1, y1, 0.012, 2)
            holes.append(hole)
            skin.sweep(kit, "body", hole, [(0, -0.03), (0, 0.0)], POD.but(grime=1))
            skin.panel(kit, "body", grown(hole, 0.002), DARK, h=-0.028, step=(3, 3))
            if kit.fine > 0.5:
                bars = int((x1 - x0) / 0.042)
                for k in range(bars):
                    q = x0 + (x1 - x0) * (k + 0.5) / bars
                    skin.panel(kit, "body", [(q - 0.010, y0), (q + 0.010, y0), (q + 0.010, y1), (q - 0.010, y1)], POD.but(colour="#7c7c78"), h=-0.006, step=(3, 3))
        skin.panel(kit, "body", [(-x, 0.0), (x, 0.0), (x, tall - 0.03), (-x, tall - 0.03)], POD, holes, step=(0.9, 0.3))
        for q in (-x + 0.03, -0.94, 0.92, x - 0.03):
            skin.line(kit, "body", [(q, 0.04), (q, tall - 0.03)], GAP, wide=0.012, h=0.0015)
        skin.line(kit, "body", [(-x, 0.13), (x, 0.13)], GAP.but(colour="#55554f"), wide=0.008, h=0.0015)
        for q in np.arange(-1.5, 1.6, 0.5):                 # slots for lifting it
            skin.panel(kit, "body", round_rect(q - 0.05, 0.055, q + 0.05, 0.10, 0.01, 2), DARK, h=0.0015, step=(3, 3))
        y = np.array([tall - 0.03, tall - 0.012, tall - 0.002, tall])
        z = np.array([skin.base(0.0, tall - 0.03)[2] * s, skin.base(0.0, tall - 0.03)[2] * s - 0.008, a["wide"] - 0.022, a["wide"] - 0.045])
        grid(kit, "body", [[(mid - x, a["base"] + b, s * c), (mid + x, a["base"] + b, s * c)] for b, c in zip(y, z)], POD, out=(0, 0.5, s), crease=60, whole=True)
    w, top = a["wide"] - 0.045, a["top"]
    grid(kit, "body", [[(mid + q, top, -w), (mid + q, top, w)] for q in np.linspace(-x, x, 5)], POD, out=(0, 1, 0), whole=True)
    for q in (-0.46, 0.46):
        lathe(kit, "body", (mid + q, top - 0.004, 0), (0, 1, 0), [(0.40, 0.0), (0.40, 0.022), (0.37, 0.024), (0.355, 0.006)], POD.but(colour="#7b7b76"), 32)
        lathe(kit, "body", (mid + q, top + 0.004, 0), (0, 1, 0), [(0.356, 0), (0, 0.0002)], DARK, 28)
        for r in (0.09, 0.17, 0.25, 0.32) if kit.fine > 0.5 else ():
            lathe(kit, "body", (mid + q, top + 0.012, 0), (0, 1, 0), [(r + 0.008, 0), (r + 0.008, 0.005), (r - 0.008, 0.005), (r - 0.008, 0)], IRON, 24)
        for t in np.arange(4) * np.pi / 4 if kit.fine > 0.5 else ():
            d = np.array([np.cos(t), 0, np.sin(t)]) * 0.36
            rod(kit, "body", np.array([mid + q, top + 0.014, 0]) - d, np.array([mid + q, top + 0.014, 0]) + d, 0.007, IRON, 4)
    for q in (-1.4, -0.95, 0.95, 1.4):
        box(kit, "body", mid + q - 0.006, mid + q + 0.006, top - 0.001, top + 0.002, -w, w, GAP.but(colour="#55554f"), 0)
    # The fairings go on from the casing's outline and sweep down to the roof, further in the middle than at the shoulders.
    up, over = (5, 13) if kit.fine > 0.5 else (3, 5)
    h = np.linspace(0, 1, up)
    q = np.linspace(-1, 1, over)[1:-1]
    start = [*((v, -1) for v in h), *((1, k) for k in q), *((v, 1) for v in h[::-1])]
    for e in (-1, 1):
        rows = []
        for t in np.linspace(0, 1, 13 if kit.fine > 0.5 else 6):
            g, f = np.cos(t * np.pi / 2) ** 0.9, np.sin(t * np.pi / 2)
            row = []
            for v, k in start:
                z0 = k * (a["low"] + (a["wide"] - a["low"]) * v)
                z1 = k * a["low"]
                reach = a["end"] * 1.12 * ((1 - 0.30 * abs(k) ** 2.5) if abs(k) < 1 or v == 1 else 0.70 * v ** 0.8)
                y1 = on_roof(z1) - 0.05
                row.append((mid + e * (x + reach * f), y1 + (a["base"] + tall * v - y1) * g if v else y1, z0 + (z1 - z0) * f))
            rows.append(row)
        grid(kit, "body", rows, FAIRING, out=(e, 1.0, 0), crease=50, whole=True)
        first = np.array(rows[0])                           # and the inside of its rim over the casing's rounded edges
        grid(kit, "body", np.stack([first * [1, 0, 1] + [0, a["base"], 0], first]), FAIRING.but(grime=1), out=(-e, 0, 0), whole=True)


def roof(kit, car):
    p = CARS[car]
    length = p["length"]
    air_conditioning(kit, p["air"])
    end = p["air"] + AIR["half"] + 0.10
    back = p["air"] - AIR["half"] - 0.10
    ahead = 20.8 if car == "cab" else 18.4
    for s in (-1, 1):
        # Two ducts run the length of the roof beside the walkway.
        for a, b in ((0.35 if car == "cab" else 1.0, back), (end, ahead)):
            box(kit, "body", a, b, on_roof(0.76) - 0.01, on_roof(0.76) + 0.075, s * 0.71, s * 0.80, POD.but(colour="#73777a"), 0.010)
    if car == "cab":
        # Behind the air conditioning the walkway is dark, with an aerial and a vent on it.
        for z in np.linspace(-0.62, 0.62, 12):
            box(kit, "body", 1.9, back - 0.05, on_roof(z) + 0.004, on_roof(z) + 0.028, z - 0.036, z + 0.036, Paint("#3b3f42", 0.6, 0.2, 0.7), 0.004)
        for x in (2.35, 3.3):
            box(kit, "body", x - 0.17, x + 0.17, ROOF_M + 0.01, ROOF_M + 0.06, -0.17, 0.17, POD, 0.012)
            mushroom(kit, x, ROOF_M + 0.05, 0.13)
        front_unit(kit)
        mushroom(kit, 20.31, ROOF_M + 0.005, 0.20)
        # The aerial on the yellow, right of the cowl.
        y = 3.83
        lathe(kit, "body", (22.50, y - 0.02, 1.09), (0, 1, 0), [(0.05, -0.05), (0.05, 0.03), (0.026, 0.045), (0.024, 0.20), (0.018, 0.225), (0, 0.23)], Paint("#4a4643", 0.5, 0.1, 0.5), 12)
        return
    pantograph(kit, "body", length - 2.15, on_roof(0.55) + 0.02, CONTACT_WIRE_M, -1, ON_ROOF)
    breaker(kit, "body", length - 3.95, ROOF_M - 0.02, 0.80, ON_ROOF)
    for z in (-0.5, 0.5):
        insulator(kit, "body", length - 0.45, z, on_roof(z) - 0.02, on_roof(z) + 0.34, INSULATOR, STEEL, 7, 0.07)
    tube(kit, "body", [(length - 0.45, ROOF_M + 0.36, -0.5), (length - 0.45, ROOF_M + 0.38, 0), (length - 0.45, ROOF_M + 0.36, 0.5)], 0.013, STEEL, 8, 4)
    # Resistors under a grid at the other end.
    x0, x1 = 2.33, 3.62
    dark = Paint("#35383a", 0.6, 0.35, 0.7)
    box(kit, "body", x0, x1, ROOF_M - 0.05, ROOF_M + 0.06, -0.66, 0.66, dark, 0.01)
    box(kit, "body", x0 + 0.03, x1 - 0.03, ROOF_M + 0.05, ROOF_M + 0.17, -0.60, 0.60, DARK, 0)
    for x in np.arange(x0 + 0.04, x1, 0.085 if kit.fine > 0.5 else 0.3):
        box(kit, "body", x - 0.012, x + 0.012, ROOF_M + 0.05, ROOF_M + 0.20, -0.62, 0.62, dark, 0)
    for z in (-0.62, 0.0, 0.62):
        box(kit, "body", x0, x1, ROOF_M + 0.18, ROOF_M + 0.215, z - 0.02, z + 0.02, dark, 0.004)
    for x in (4.3, 5.2):
        mushroom(kit, x, ROOF_M, 0.14)


def mushroom(kit, x, y, r):
    lathe(kit, "body", (x, y, 0), (0, 1, 0), [(r * 0.62, 0), (r * 0.62, 0.035), (r * 0.98, 0.040), (r, 0.052), (r * 0.94, 0.070), (r * 0.5, 0.082), (0, 0.085)], Paint("#4f504d", 0.55, 0.2, 0.7), 20)


def front_unit(kit):
    """The cab's own air conditioning behind the cowl: a casing that leans on all sides, with a grating in either flank."""
    y0, y1 = ROOF_M - 0.05, 4.172
    low = np.array([(20.875, 0.46), (22.60, 0.44)])
    high = np.array([(20.905, 0.345), (22.27, 0.325)])
    c = lambda q, y, i, s: (q[i][0], y, s * q[i][1])
    skin_ = POD.but(colour="#75777a")
    for s in (-1, 1):
        a, b, d, e = c(low, y0, 0, s), c(low, y0, 1, s), c(high, y1 - 0.012, 0, s), c(high, y1 - 0.012, 1, s)
        grid(kit, "body", [[a, b], [d, e]], skin_, out=(0, 0, s), whole=True)
        grid(kit, "body", [[d, e], [np.array(d) + [0.012, 0.012, -s * 0.012], np.array(e) + [-0.012, 0.012, -s * 0.012]]], skin_, out=(0, 1, s), whole=True)
        # The grating: holes in rows, as they look from a few metres.
        face = Quad(a, b, d, e, s)
        face.panel(kit, "body", round_rect(0.03, 0.30, 0.36, 0.90, 0.02, 2), DARK, h=0.002, step=(3, 3))
        for i in range(9 if kit.fine > 0.5 else 3):
            u = 0.045 + 0.30 * i / (8 if kit.fine > 0.5 else 2)
            face.sweep(kit, "body", [(u, 0.31), (u, 0.89)], [(-0.0045, 0.004), (0.0045, 0.004)], skin_, closed=False)
        for i in range(5 if kit.fine > 0.5 else 0):
            v = 0.36 + 0.48 * i / 4
            face.sweep(kit, "body", [(0.035, v), (0.355, v)], [(-0.022, 0.005), (0.022, 0.005)], skin_, closed=False)
        face.sweep(kit, "body", [(0.43, 0.03), (0.43, 0.97)], [(-0.003, 0.002), (0.003, 0.002)], GAP, closed=False)
    for i, out in ((0, -1), (1, 1)):
        grid(kit, "body", [[c(low, y0, i, -1), c(low, y0, i, 1)], [c(high, y1 - 0.012, i, -1), c(high, y1 - 0.012, i, 1)], [np.array(c(high, y1, i, -1)) + [-out * 0.012, 0, 0.012], np.array(c(high, y1, i, 1)) + [-out * 0.012, 0, -0.012]]], skin_, out=(out, 0.2, 0), whole=True)
    t = [np.array(c(high, y1, i, s)) + [0.012 * (1 if i == 0 else -1), 0, -s * 0.012] for i in (0, 1) for s in (-1, 1)]
    grid(kit, "body", [[t[0], t[1]], [t[2], t[3]]], skin_, out=(0, 1, 0), whole=True)
    mushroom(kit, 21.02, y1 - 0.003, 0.155)


class Quad(Surface):
    """A flat face over (0 to 1 along, 0 to 1 up)."""

    def __init__(self, a, b, d, e, side):
        self.q, self.turn = [np.asarray(p, float) for p in (a, b, d, e)], side

    def base(self, u, v):
        a, b, d, e = self.q
        u, v = (np.asarray(t, float)[..., None] for t in np.broadcast_arrays(u, v))
        return (a * (1 - u) + b * u) * (1 - v) + (d * (1 - u) + e * u) * v


def ends(kit, car):
    """The end walls with their flutes, the black bellows as far as the coupling plane, buffing plates, cables and hoses between cars."""
    p = CARS[car]

    def outside(y, h=0.013):
        """A point of the body's outline, `h` out from it: over the ribs."""
        lo, hi = max(y - 1e-3, 0.3), min(y + 1e-3, ROOF_M)
        dy, dz = hi - lo, float(half(hi) - half(lo))
        long = np.hypot(dy, dz)
        return y - dz / long * h, float(half(y)) + dy / long * h
    heights = [HEM - 0.03, 0.75, 0.85, 0.95, 1.05, SKIRT, 2.0, 3.0, CANT, *(CANT + (ROOF_M - CANT) * np.sin(np.linspace(0, np.pi / 2, 18))[1:-1])]
    rim = [outside(y) for y in heights] + [(ROOF_M + 0.013, 0.15)]
    for x, plane, out in [(0.0, -GAP_M, -1)] + ([(p["length"], p["length"] + GAP_M, 1)] if car == "motor" else []):
        rows = [[(x, y, s * z * out) for s in (1, -1)] for y, z in rim]
        grid(kit, "body", rows, PLAIN.but(grime=1, rough=0.55), out=(out, 0, 0), whole=True)
        grid(kit, "body", [[(x - out * 0.01, y, z) for _, y, z in row] for row in rows[:6]], UNDER, out=(-out, 0, 0), whole=True)
        # The rim of the body, a little proud of its sides, and flutes beside the bellows.
        for s in (-1, 1):
            band = [[(x - out * 0.055, y, s * z), (x + out * 0.004, y, s * z)] for y, z in rim]
            grid(kit, "body", band, RIM, out=(0, 0.2, s), crease=40, whole=True)
            grid(kit, "body", [[(q[0][0], q[0][1], q[0][2]), (q[0][0], q[0][1], q[0][2] - s * 0.03)] for q in band], PLAIN.but(grime=1), out=(-out, 0, 0), whole=True)
            grid(kit, "body", [[(q[1][0], q[1][1], q[1][2]), (q[1][0], q[1][1], q[1][2] - s * 0.05)] for q in band], RIM, out=(out, 0, 0), whole=True)
            for z in np.arange(1.08, 1.46, 0.048) if kit.fine > 0.5 else ():
                box(kit, "body", x, x + out * 0.010, 1.0, 3.3, s * z - 0.011, s * z + 0.011, PLAIN.but(grime=1), 0)
            # The box that carries the bellows.
            box(kit, "body", x, x + out * 0.125, 0.98, 3.34, s * 0.80, s * 0.98, PLAIN.but(grime=0.9), 0.008)
        box(kit, "body", x, x + out * 0.125, 3.34, 3.46, -0.98, 0.98, PLAIN.but(grime=0.9), 0.008)
        ring = round_rect(-0.70, 1.02, 0.70, 3.30, 0.14, 4)
        path = [(x + out * 0.150, v, u) for u, v in np.vstack([ring, ring[:1]])]
        tube(kit, "body", path, 0.115, RUBBER.but(grime=0.8), 12, 0)
        box(kit, "body", x, x + out * 0.12, 0.985, 1.0, -0.80, 0.80, DARK, 0)
        # Behind the bellows a dark way through.
        grid(kit, "body", [[(x + out * 0.10, y, z) for z in (-0.7, 0.7)] for y in (1.0, 3.3)], DARK, out=(out, 0, 0), whole=True)
        for z in (-1.05, 1.05):                             # plates that slide on those of the next car
            lathe(kit, "body", (x, 0.93, z), (out, 0, 0), [(0.10, 0), (0.10, 0.03), (0.055, 0.04), (0.055, 0.16), (0.165, 0.185), (0.172, 0.205), (0.10, 0.232), (0, 0.24)], IRON, 18)
        for i, z in enumerate((-1.36, -1.28, -0.55, 0.55, 1.28, 1.36)):
            low = 0.42 + 0.13 * (i % 3)
            tube(kit, "body", [(x, 0.90, z), (x + out * 0.07, 0.84, z), (x + out * 0.16, low + 0.10, z), (plane, low, z)], 0.024 if i % 2 else 0.017, RUBBER.but(grime=0.9), 7, 4)
        rod(kit, "body", (x - out * 0.8, 0.90, 0), (plane, 0.90, 0), 0.080, IRON, 12)


def under(kit, car):
    p = CARS[car]
    length, gap = p["length"], BOGIE_GAP
    b0, b1 = BOGIE_IN[car], BOGIE_IN[car] + gap
    last = length if car == "motor" else STEEL_END
    # The floor and its beams.
    box(kit, "body", 0.03, last - 0.03, 1.04, 1.235, -1.50, 1.50, UNDER, 0)
    for z in (-1.05, 1.05):
        box(kit, "body", 0.1, last - 0.1, 0.96, 1.05, z - 0.06, z + 0.06, UNDER, 0)
    for b in (b0, b1):
        box(kit, "body", b - 0.35, b + 0.35, 0.955, 1.05, -1.25, 1.25, UNDER, 0.02)
    mid = b0 + gap / 2
    cases = [(-5.7, -2.3, 0.42, 1), (-1.6, 1.4, 0.36, 1), (2.1, 5.7, 0.45, 1)] if car == "motor" else [(-5.6, -3.4, 0.5, 1), (-2.2, 1.2, 0.46, 1), (2.2, 4.2, 0.55, 1)]
    for k, (a, b, low, _) in enumerate(cases):              # their places are off the drawing [3], what they look like is ASSUMED
        for s in (-1, 1):
            z0, z1 = s * 0.35, s * 1.32
            box(kit, "body", mid + a, mid + b, low, 1.0, z0, z1, UNDER, 0.02)
            n = max(2, round((b - a) / 0.8))
            for i in range(n):
                x0, x1 = mid + a + (b - a) * i / n + 0.03, mid + a + (b - a) * (i + 1) / n - 0.03
                box(kit, "body", x0, x1, low + 0.05, 0.94, z1, z1 + s * 0.018, UNDER.but(colour="#38322c"), 0.006)
                if (i + k) % 3 == 1:
                    for y in np.arange(low + 0.11, 0.88, 0.09):
                        box(kit, "body", x0 + 0.05, x1 - 0.05, y, y + 0.045, z1 + s * 0.016, z1 + s * 0.034, UNDER.but(colour="#241f1b"), 0)
    rod(kit, "body", (mid - 3.0, 0.72, 0.75), (mid - 1.8, 0.72, 0.75), 0.18, IRON, 16)
    rod(kit, "body", (mid + 1.5, 0.72, -0.75), (mid + 2.1, 0.72, -0.75), 0.18, IRON, 16)
    for z in (-1.36, 1.36):
        tube(kit, "body", [(b0 + 2.2, 0.93, z), (b1 - 2.2, 0.93, z)], 0.018, IRON, 5, 0)
    for i, b in enumerate((b0, b1)):
        bogie(kit, "body", b, AXLE_GAP[car], WHEEL_R[car], 1 if i == 0 else -1, car == "motor")


class Upright(Surface):
    """What stands square across the line, over (-z, y)."""

    def __init__(self, x):
        self.x = x

    def base(self, u, v):
        u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float))
        return np.stack([np.full(u.shape, self.x), v, -u], -1)


def coupler(kit):
    """The automatic coupler in its hood: cone and funnel in one plate, a box of contacts on either side, hoses and cables under it."""
    X, y = COUPLING_M, 1.033
    iron, greased = Paint("#5d5b56", 0.45, 0.55, 0.8), Paint("#1b1a19", 0.25, 0.7, 0.3)
    face = X - 0.085
    rod(kit, "body", (22.2, y, 0), (face - 0.30, y, 0), 0.10, IRON, 16)
    rod(kit, "body", (22.70, y, 0), (22.98, y, 0), 0.155, IRON, 18, edge=0.02)
    box(kit, "body", 22.55, 22.75, 0.80, 1.22, -0.50, 0.50, IRON, 0.02)
    hole = round_rect(0.119 - 0.093, y - 0.093, 0.119 + 0.093, y + 0.093, 9, 7)
    plate_ = rounded([(-0.226, 0.872), (0.248, 0.872), (0.248, 1.180), (-0.226, 1.180)], 0.012, 2)
    ahead = lambda u, v, h: np.stack([h, v, -u], -1)
    plate(kit, "body", plate_, 0.20, lambda u, v, h: ahead(u, v, face - 0.20 + h), iron, holes=[hole], edge=0.008, back=True)
    Upright(face).panel(kit, "mark-plate", grown(plate_, -0.008), None, [grown(hole, 0.009)], h=0.0025, step=(1, 1))
    lathe(kit, "body", (face, y, -0.119), (-1, 0, 0), [(0.0, 0.17), (0.05, 0.165), (0.07, 0.11), (0.093, 0.0), (0.104, 0.0005)], greased, 20)
    box(kit, "body", face - 0.12, face - 0.03, y - 0.018, y + 0.018, -0.19, -0.05, iron, 0.006)
    lathe(kit, "body", (face - 0.004, y, 0.103), (1, 0, 0), [(0.092, 0), (0.088, 0.02), (0.078, 0.055), (0.058, 0.080), (0.040, 0.088), (0, 0.090)], Paint("#8d877c", 0.35, 0.7, 0.6), 20)
    box(kit, "body", face + 0.05, face + 0.115, y - 0.030, y + 0.040, 0.045, 0.105, greased.but(colour="#57524b"), 0.010)
    for v in (1.142, 0.916):
        lathe(kit, "body", (face, v, -0.008), (1, 0, 0), [(0.026, 0), (0.026, 0.008), (0.015, 0.009), (0.013, 0.002), (0, 0.002)], Paint("#a5803a", 0.35, 0.6, 0.5), 14)
    for z in (-0.195, 0.180):
        for v in (0.90, 1.15):
            lathe(kit, "body", (face, v, z), (1, 0, 0), [(0.013, 0), (0.013, 0.008), (0, 0.009)], iron, 6)
    # The boxes beside it, each with its yellow warning, and the bent plate over all.
    for s in (-1, 1):
        a, b = 0.262 * s, 0.405 * s
        box(kit, "body", face - 0.36, face - 0.075, 0.905, 1.205, a, b, HOOD, 0.012)
        box(kit, "body", face - 0.076, face - 0.060, 0.925, 1.185, a + s * 0.012, b - s * 0.012, HOOD.but(colour="#3e464c"), 0.004)
        u0, u1 = sorted((-(a + s * 0.016), -(b - s * 0.016)))
        Upright(face - 0.060).panel(kit, f"mark-box{'01'[s > 0]}", round_rect(u0, 0.929, u1, 1.181, 0), None, [round_rect(-s * 0.334 - 0.034, 1.019, -s * 0.334 + 0.034, 1.093, 0)], h=0.0025, step=(1, 1))
        plate(kit, "body", [(-0.033, 0), (0.033, 0), (0.033, 0.072), (-0.033, 0.072)], 0.002, lambda u, v, h, s=s: np.stack([face - 0.060 + h, 1.02 + v, s * 0.334 - u], -1), Paint("#d9b21c", 0.5, 0, 0.6), edge=0)
        plate(kit, "body", [(-0.020, 0), (0.020, 0), (0.0, 0.036)], 0.001, lambda u, v, h, s=s: np.stack([face - 0.0575 + h, 1.036 + v, s * 0.334 - u], -1), GAP, edge=0)
        for v in (0.95, 1.03, 1.11, 1.18):
            rod(kit, "body", (face - 0.14, v, a - s * 0.03), (face - 0.14, v, a + s * 0.002), 0.012, STEEL, 6)
    top = [(22.90, 1.247), (face - 0.13, 1.247), (face - 0.095, 1.238), (face - 0.075, 1.205)]
    grid(kit, "body", [[(x, v, -0.43), (x, v, 0.43)] for x, v in top], HOOD, out=(0.2, 1, 0), crease=50, whole=True)
    grid(kit, "body", [[(x - 0.006, v - 0.010, -0.43), (x - 0.006, v - 0.010, 0.43)] for x, v in top], HOOD.but(grime=1), out=(-0.2, -1, 0), crease=50, whole=True)
    grid(kit, "mark-hood", [[(x + 0.004, v + 0.0025, -0.415), (x + 0.004, v + 0.0025, 0.415)] for x, v in [(23.15, 1.247), *top[1:]]], None, out=(0.2, 1, 0), crease=50, whole=True)
    for s in (-1, 1):
        edge = [[(x, v, s * 0.43), (x - 0.006, v - 0.010, s * 0.43)] for x, v in top]
        grid(kit, "body", edge, HOOD, out=(0, 0, s), whole=True)
        box(kit, "body", 22.93, face - 0.10, 1.185, 1.243, s * 0.424, s * 0.438, HOOD, 0.003)
    grid(kit, "body", [[(face - 0.075, 1.205, z) for z in (-0.43, 0.43)], [(face - 0.081, 1.195, z) for z in (-0.43, 0.43)]], HOOD, out=(1, -0.5, 0), whole=True)
    for z in (-0.154, 0.146):
        lathe(kit, "body", (face - 0.084, 1.222, z), (1, 0.35, 0), [(0.012, 0), (0, 0.0002)], GAP, 8)
    # The lever that lets go, hoses for air and cables, in loops.
    tube(kit, "body", [(face - 0.12, 0.89, -0.03), (face - 0.02, 0.83, -0.10), (face + 0.05, 0.75, -0.19), (face + 0.10, 0.70, -0.26)], 0.021, STEEL.but(rough=0.45, grime=0.6), 8, 3)
    for path, r in (([(0.02, 0.88), (0.035, 0.80), (0.05, 0.62), (0.13, 0.36), (0.06, 0.27), (-0.02, 0.33), (0.02, 0.60), (0.06, 0.86)], 0.024), ([(-0.17, 0.90), (-0.16, 0.70), (-0.19, 0.42), (-0.25, 0.34), (-0.31, 0.45), (-0.30, 0.72), (-0.28, 0.90)], 0.022),
                    ([(0.36, 0.92), (0.37, 0.72), (0.33, 0.60), (0.27, 0.58), (0.23, 0.68), (0.22, 0.86)], 0.024), ([(-0.40, 0.90), (-0.42, 0.72), (-0.47, 0.60), (-0.53, 0.60), (-0.55, 0.74), (-0.50, 0.95)], 0.022)):
        n = len(path)
        tube(kit, "body", [(face - 0.16 - 0.16 * abs(i / (n - 1) - 0.4), v, z) for i, (z, v) in enumerate(path)], r, RUBBER.but(colour="#2a2a2b", grime=0.3), 7, 4)
        z, v = path[1]
        rod(kit, "body", (face - 0.17, v - 0.02, z), (face - 0.17, v + 0.06, z), r * 1.35, HOSE, 6)
    box(kit, "body", face - 0.20, face - 0.17, 0.72, 0.90, -0.462, -0.440, Paint("#b3261f", 0.5, 0, 0.4), 0.006)


LAMP_SCALE = 5                                             # what stands inside has, instead of its dirt, how high the lamps over it are: metres in this many


def saloon(kit, car):
    """One long room under two rows of lamps, as its windows show it. Its colours are off a photograph of December 2026."""
    p = CARS[car]
    lamps, floor, top, inner = 3.27, 1.33, 3.40, 1.44
    a, b = 0.08, (20.90 if car == "cab" else p["length"] - 0.08)
    L = lamps / LAMP_SCALE
    wall, ceiling, ground, seat, shell, blue, red = (Paint(c, grime=L) for c in ("#c9c1ae", "#a4552a", "#3a3d3e", "#cf5a26", "#46505c", "#2d5f8c", "#a8322a"))
    post = Paint("#3c3a35", grime=L)                        # the backs of its walls, seen from outside
    low, high = GLASS[0] - 0.03, GLASS[1] + 0.03
    lit = lambda rows, paint, out: grid(kit, "lit", rows, paint, out=out, whole=True)
    for s in (-1, 1):
        # Behind each pane of a run the wall has a smaller window with round corners, as the lit saloon of 2279 shows; its back is dark.
        edges = [a, *(d + e * OPENING for d in p["doors"] for e in (-1, 1)), b]
        for c, d in zip(edges[::2], edges[1::2]):
            views = []
            for g0, g1, joints in p["glazing"]:
                ends_ = [g0, *joints, g1]
                views += [round_rect(q + 0.25, low + 0.03, r - 0.25, high - 0.03, 0.12, 3) for q, r in zip(ends_, ends_[1:]) if c < q + 0.2 and r - 0.2 < d]
            v, f = cut([(c, low), (d, low), (d, high), (c, high)], views)
            for z, paint, way in ((inner, wall, -s), (inner + 0.02, post, s)):
                kit.add("lit", np.c_[v, np.full(len(v), s * z)], [tuple(t)[::way] for t in f], paint)
        edges = [a, *(d + e * OPENING for d in p["doors"] for e in (-1, 1)), b]
        for c, d in zip(edges[::2], edges[1::2]):
            for y0, y1 in ((floor, low), (high, top)):
                lit([[(c, y, s * inner), (d, y, s * inner)] for y in (y0, y1)], wall, (0, 0, -s))
        for d in p["doors"]:
            y1 = LEAF_Y[1] - 0.05
            for e in (-1, 1):
                lit([[(d + e * OPENING, y, s * z) for z in (inner, HALF_M - 0.09)] for y in (1.065, y1)], wall, (-e, 0, 0))
                rod(kit, "lit", (d + e * (OPENING + 0.10), floor, s * 1.05), (d + e * (OPENING + 0.10), 3.2, s * 1.05), 0.018, red, 8)
                box(kit, "lit", d + e * (OPENING + 0.13), d + e * (OPENING + 0.17), floor, 3.1, s * 0.55, s * inner, blue, 0)
            lit([[(d - OPENING, y1, s * z), (d + OPENING, y1, s * z)] for z in (inner, HALF_M - 0.09)], wall, (0, -1, 0))
            lit([[(d - OPENING, y, s * inner), (d + OPENING, y, s * inner)] for y in (y1, top)], wall, (0, 0, -s))
            for i, (y, z) in enumerate(((floor, inner - 0.30), (1.14, inner - 0.02))):         # two steps down to the door
                q = inner - 0.02 if i == 0 else HALF_M - 0.09
                lit([[(d - OPENING, y, s * z_), (d + OPENING, y, s * z_)] for z_ in (z, q)], Paint("#b9a21f", grime=L) if i else ground, (0, 1, 0))
                lit([[(d - OPENING, v, s * q), (d + OPENING, v, s * q)] for v in (max(y - 0.19, 1.065), y)], ground, (0, 0, s))
        box(kit, "lamp", a + 0.1, b - 0.1, lamps, lamps + 0.04, s * 0.53, s * 0.67, wall, 0)
        box(kit, "lit", a, b, 3.30, top, s * 0.75, s * 0.83, red, 0)
    lit([[(x, top, -inner), (x, top, inner)] for x in (a, b)], ceiling, (0, -1, 0))
    lit([[(x, floor, -inner), (x, floor, inner)] for x in (a, b)], ground, (0, 1, 0))
    for x, e in ((a, 1), (b, -1)):
        lit([[(x, y, z) for z in (-inner, inner)] for y in (floor, top)], wall, (e, 0, 0))
        box(kit, "lit", min(x, x + e * 0.02), max(x, x + e * 0.02), floor, 3.1, -0.36, 0.36, blue, 0)
    # Seats in rows of two and two, back to back in bays, with a hoop at the aisle.
    for g0, g1, _ in p["glazing"]:
        for i, x in enumerate(np.arange(g0 + 0.42, min(g1, b) - 0.55, 0.80)):
            way = 1 if i % 2 else -1
            for z in (-1.18, -0.70, 0.70, 1.18):
                back = x + (0.0 if way > 0 else 0.45)
                shape = rounded([(z - 0.21, floor + 0.42), (z + 0.21, floor + 0.42), (z + 0.20, floor + 0.95), (z + 0.13, floor + 1.18), (z - 0.13, floor + 1.18), (z - 0.20, floor + 0.95)], 0.05, 2)
                lean = lambda u, v, h, back=back, way=way: np.stack([back - way * (0.05 + 0.10 * (v - floor - 0.42)) + way * h, v, u], -1)
                plate(kit, "lit", shape, 0.055, lean, seat, edge=0.0, back=True)
                box(kit, "lit", min(back, back + way * 0.44), max(back, back + way * 0.44), floor + 0.36, floor + 0.46, z - 0.21, z + 0.21, seat, 0)
                box(kit, "lit", back + way * 0.10, back + way * 0.30, floor, floor + 0.36, z - 0.05, z + 0.05, shell, 0)
            for s in (-1, 1):
                q = x + (0.0 if way > 0 else 0.45) - way * 0.12
                tube(kit, "lit", [(q, floor + 0.75, s * 0.47), (q, floor + 1.18, s * 0.46), (q, floor + 1.22, s * 0.56)], 0.018, blue, 5, 2)
