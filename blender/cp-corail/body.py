"""The rest of a coach: what is on its roof, what hangs under it, and what one sees of its inside."""
import numpy as np

from lib.kit import box, cut, grid, lathe, plate, rod, round_rect, tube

from plan import *  # noqa: F403
from running import bogie
from side import Roof, Upright, glazed, rect


def roof_gear(kit, kind):
    """A long hatch over the lavatory's end; at the other a slot with louvres in the shoulder, on the right side with an aerial before it. The bar has two slots more."""
    for s in (-1, 1):
        r = Roof(s)
        v0 = r.top - 0.40
        for x0, x1, v, h, p in ((10.30, 12.08, v0, 0.028, DOME.but(colour="#5f5851", grime=1)), ):
            shape = rect(x0, x1, v, r.top)
            r.panel(kit, "body", shape, p, h=h, step=(1, 0.10))
            r.sweep(kit, "body", [(x0, r.top), (x0, v), (x1, v), (x1, r.top)], [(-0.004, h - 0.001), (0, h), (0.004, h - 0.004), (0.012, -0.002)], p, closed=False, crease=40)
        if kit.fine > 0.5:
            for x in (10.72, 11.60):
                r.plate(kit, "body", rect(x - 0.07, x + 0.07, v0 + 0.05, v0 + 0.17), 0.030, IRON, 0.026, edge=0.006)
        a, b = r.at_y(3.50), r.at_y(3.86)
        for x in (-11.06, -9.65, -8.35) if kind == "bar" else (-11.06,):
            x0, x1 = x - 0.22, x + 0.22
            for v0_, v1_, p, h in ((a, b, GAP, 0.0125), (b, r.top, DOME.but(grime=1), 0.0096)):
                r.panel(kit, "body", rect(x0, x1, v0_, v1_), p, h=h, step=(1, 0.15))
            if kit.fine > 0.5:
                r.sweep(kit, "body", rect(x0, x1, a, b), [(-0.002, 0.0), (0, 0.016), (0.012, 0.016), (0.014, -0.002)], DOME.but(grime=1), crease=40)
                for v in np.linspace(a, b, 7)[1:-1]:
                    r.line(kit, "body", [(x0, v), (x1, v)], IRON.but(colour="#47423c"), 0.011, 0.0138)
    p = IRON.but(colour="#4c4842")
    y = 3.52
    box(kit, "body", -11.20, -10.92, y, 3.86, 1.205, 1.235, p, 0.006)       # a plate on the shoulder, a shelf on that, two fins
    box(kit, "body", -11.24, -10.88, 3.855, 3.880, 0.86, 1.245, p, 0.006)
    for q in (-11.20, -10.92):
        rod(kit, "body", (q, 3.86, 0.88), (q, 3.62, 1.20), 0.012, p, 6)
    for q in (0.965, 1.115):
        c = np.array([-11.06, 3.878, q])
        ring = [c + d for d in ((-0.10, 0, -0.06), (0.10, 0, -0.06), (0.10, 0, 0.06), (-0.10, 0, 0.06))]
        tip = c + (0.02, 0.125, 0)
        kit.add("body", [*ring, tip], [(1, 0, 4), (2, 1, 4), (3, 2, 4), (0, 3, 4)], p, crease=20)


def under(kit):
    last = END_X - 0.10
    q = NOTCH[2] - 0.03
    for x0, x1, z in ((-NOTCH[0], NOTCH[0], 1.375), (NOTCH[0], last, q), (-last, -NOTCH[0], q)):
        box(kit, "body", x0, x1, 1.000, 1.060, -z, z, UNDER, 0)
    for z in (-0.62, 0.62):
        box(kit, "body", -11.6, 11.6, 0.90, 1.00, z - 0.07, z + 0.07, UNDER, 0)
    # Cases as spaced on the drawing, their edges and feet measured under the left side.
    for a, b, low in ((4.18, 6.88, 0.31), (-0.15, 1.24, 0.39), (-3.54, -1.64, 0.41), (-6.24, -4.18, 0.33)):
        case(kit, a, b, low)
    for x in (2.15, 2.95):
        lathe(kit, "body", (x, 0.62, -0.95), (0, 0, 1), [(0, 0), (0.12, 0.012), (0.19, 0.05), (0.205, 0.10), (0.205, 1.80), (0.19, 1.85), (0.12, 1.888), (0, 1.90)], UNDER.but(colour="#4a4138"), 14, crease=60)
    for z in (-1.10, 1.10):                                 # pipes along the floor
        tube(kit, "body", [(-7.0, 0.94, z), (7.0, 0.94, z)], 0.022, IRON, 6, 0)
    for e in (-1, 1):
        bogie(kit, "body", e * BOGIE_X)
        # The waste pipe of the lavatory, and boxes behind the apron at either end.
        box(kit, "body", e * 11.62, e * 12.55, 0.72, 1.00, -1.15, 1.15, UNDER, 0)
    lathe(kit, "body", (12.10, 0.72, 0.75), (0.15, -1, 0), [(0, 0), (0.075, 0), (0.075, 0.30), (0.055, 0.305), (0, 0.305)], UNDER.but(colour="#54493c"), 12)


def case(kit, a, b, low, z=1.13):
    p = UNDER.but(colour="#463d34")
    box(kit, "body", a, b, low, 1.0, -z, z, p, 0.015)
    n = max(1, round((b - a) / 0.68))
    for s in (-1, 1):
        for i in range(n):
            x0, x1 = a + (b - a) * i / n + 0.025, a + (b - a) * (i + 1) / n - 0.025
            box(kit, "body", x0, x1, low + 0.03, 0.70, s * z, s * (z + 0.014), p.but(colour="#51473c"), 0)


LAMP_SCALE = 5                                             # what stands inside has, instead of its dirt, how high the lamps over it are: metres in this many
FLOOR, LAMPS, CEILING, INNER = 1.165, 3.14, 3.24, 1.300


def inside_paints():
    L = LAMPS / LAMP_SCALE
    names = dict(wall="#b9b5a6", ceiling="#c6c3b8", ground="#3b4046", second="#4b5a86", first="#5c6b9e", cover="#dcdedd", curtain="#4d9a2a", shell="#8d8f8e", post="#17181a", wood="#8a6a48", counter="#c9c6bd", dark="#26282b", red="#7a1c10", lobby="#908d85", steel="#a9acac")
    return {k: Paint(c, grime=L) for k, c in names.items()}


def saloon(kit, kind):
    """A long room under two rows of lamps between two lobbies, as far as its windows show it. Seats, covers and curtains are off photographs of 2022 and
    2023; how they are spread over the length, and all of the bar's inside, is ASSUMED."""
    p = inside_paints()
    lit = lambda rows, paint, out: grid(kit, "lit", rows, paint, out=out, whole=True)
    end = 9.93
    low, high = GLASS[1] - 0.03, GLASS[2] + 0.03
    for s in (-1, 1):
        views = [round_rect(x - 0.715, low + 0.012, x + 0.715, high - 0.012, 0.09, 3) for _, x in glazed(kind)]
        v, f = cut([(-end, low), (end, low), (end, high), (-end, high)], views)
        for z, paint, way in ((INNER, p["wall"], -s), (INNER + 0.02, p["post"], s)):
            kit.add("lit", np.c_[v, np.full(len(v), s * z)], [tuple(t)[::way] for t in f], paint)
        for y0, y1 in ((FLOOR, low), (high, CEILING)):
            lit([[(x, y, s * INNER) for x in (-end, end)] for y in (y0, y1)], p["wall"], (0, 0, -s))
        for _, x in glazed(kind):                           # curtains drawn to the sides, in folds
            for e in (-1, 1):
                if kind == "bar" and x < 0:
                    continue
                q = np.linspace(0.50, 0.71, 6)
                lit([[(x + e * a, y, s * (1.285 + 0.016 * (-1) ** i)) for i, a in enumerate(q)] for y in (low - 0.05, high)], p["curtain"], (0, 0, s))
        box(kit, "lit", -end, end, 2.98, 3.01, s * 0.98, s * 1.29, p["shell"], 0)          # the rack
        for a in np.arange(-end + 0.35, end - 1.0, 1.60):
            box(kit, "lamp", a, a + 1.22, LAMPS, LAMPS + 0.035, s * 0.42, s * 0.60, p["wall"], 0)
    lit([[(x, CEILING, z) for z in (-INNER, INNER)] for x in (-end, end)], p["ceiling"], (0, -1, 0))
    lit([[(x, FLOOR, z) for z in (-INNER, INNER)] for x in (-end, end)], p["ground"], (0, 1, 0))
    for e in (-1, 1):                                       # the walls to the lobbies, with a door of glass
        lit([[(e * end, y, z) for z in (-INNER, INNER)] for y in (FLOOR, CEILING)], p["wall"], (-e, 0, 0))
        box(kit, "lit", e * (end - 0.02), e * end, FLOOR, 3.02, -0.38, 0.38, p["dark"], 0)
        lobby(kit, e, p, lit)
    if kind == "bar":
        bar(kit, p)
        seats(kit, p, "first", 0.75, end - 0.35)
    else:
        seats(kit, p, kind, -end + 0.30, end - 0.30)


def lobby(kit, e, p, lit):
    """Behind the doors: bare walls, a floor, one lamp, and the way on to the next coach."""
    a, b, z = 9.95, 11.60, 1.185
    for s in (-1, 1):                                       # its walls stand beside the doorways
        for x0, x1 in ((a, 10.480), (11.440, b)):
            lit([[(e * x, y, s * z) for x in (x0, x1)] for y in (FLOOR - 0.03, 3.02)], p["lobby"], (0, 0, -s))
        lit([[(e * x, y, s * z) for x in (a, b)] for y in (2.99, 3.06)], p["lobby"], (0, 0, -s))
    lit([[(e * x, 3.05, q) for q in (-z, z)] for x in (a, b)], p["ceiling"], (0, -1, 0))
    lit([[(e * x, FLOOR - 0.012, q) for q in (-1.19, 1.19)] for x in (a, b)], p["ground"], (0, 1, 0))
    for x, out in ((a, 1), (b, -1)):
        lit([[(e * x, y, q) for q in (-z, z)] for y in (FLOOR - 0.03, 3.05)], p["lobby"], (e * out, 0, 0))
        box(kit, "lit", e * (x + out * 0.004), e * (x + out * 0.02), FLOOR, 2.95, -0.36, 0.36, p["red"] if x > 11 else p["steel"], 0)
        box(kit, "lit", e * (x + out * 0.018), e * (x + out * 0.026), 1.85, 2.75, -0.20, 0.20, p["post"], 0)      # its window
    box(kit, "lamp", e * 10.55, e * 11.05, 3.00, 3.035, -0.09, 0.09, p["wall"], 0)


def seats(kit, p, kind, a, b):
    """Rows of two and two, or of two and one in first class; half of them face either way."""
    rows = np.arange(a, b - 0.60, 0.983)
    places = (-1.02, -0.55, 0.55, 1.02) if kind == "second" else (-1.00, 0.46, 0.99)
    wide = 0.215 if kind == "second" else 0.245
    for i, x in enumerate(rows):
        way = 1 if i < len(rows) / 2 else -1
        back = x + (0.12 if way > 0 else 0.62)
        for z in places:
            lean = lambda u, v, h, back=back, way=way: np.stack([back - way * 0.16 * (v - FLOOR - 0.40) + way * h, v, u], -1)
            shape = np.array([(z - wide, FLOOR + 0.40), (z + wide, FLOOR + 0.40), (z + wide, FLOOR + 1.02), (z + wide * 0.7, FLOOR + 1.16), (z - wide * 0.7, FLOOR + 1.16), (z - wide, FLOOR + 1.02)])
            plate(kit, "lit", shape, 0.11, lean, p[kind], edge=0.0, back=True)
            cover = round_rect(z - wide * 0.72, FLOOR + 0.92, z + wide * 0.72, FLOOR + 1.175, 0)
            plate(kit, "lit", cover, 0.13, lambda u, v, h, lean=lean: lean(u, v, h - 0.01), p["cover"], edge=0.0)
            front, y = back + way * 0.52, FLOOR + 0.47
            grid(kit, "lit", [[(q, y, u) for u in (z - wide, z + wide)] for q in (back + way * 0.05, front)], p[kind], out=(0, 1, 0), whole=True)
            grid(kit, "lit", [[(front, v, u) for u in (z - wide, z + wide)] for v in (y - 0.14, y)], p[kind], out=(way, 0, 0), whole=True)
        for z0, z1 in ((places[0], places[1] if kind == "second" else places[0]), (places[-2], places[-1])):
            grid(kit, "lit", [[(back + way * 0.40, y, z) for z in (min(z0, z1) - 0.12, max(z0, z1) + 0.12)] for y in (FLOOR, FLOOR + 0.33)], p["dark"], out=(way, 0, 0), whole=True)


def bar(kit, p):
    """A counter with shelves behind where there are no windows, and high tables with stools where there are."""
    box(kit, "lit", -9.6, -6.1, FLOOR, FLOOR + 1.02, -0.45, -0.05, p["wood"], 0)
    box(kit, "lit", -9.6, -6.0, FLOOR + 1.02, FLOOR + 1.07, -0.50, 0.05, p["counter"], 0)
    box(kit, "lit", -9.6, -6.2, FLOOR, 2.70, -1.28, -1.00, p["steel"], 0)
    for y in (1.75, 2.15, 2.50):
        box(kit, "lit", -9.4, -6.4, y, y + 0.18, -1.00, -0.90, p["cover"], 0)
    box(kit, "lit", -5.95, -5.90, FLOOR, 3.05, -1.29, -0.55, p["wood"], 0)
    for s in (-1, 1):                                       # a board along the windows to stand at
        box(kit, "lit", -5.7, 0.35, FLOOR + 1.02, FLOOR + 1.06, s * 0.92, s * 1.29, p["counter"], 0)
        for x in (-5.0, -4.0, -2.6, -1.6, -0.6):
            box(kit, "lit", x - 0.02, x + 0.02, FLOOR, FLOOR + 0.72, s * 0.70, s * 0.74, p["steel"], 0)
            box(kit, "lit", x - 0.15, x + 0.15, FLOOR + 0.72, FLOOR + 0.77, s * 0.72 - 0.15, s * 0.72 + 0.15, p["red"], 0)
    box(kit, "lit", 0.50, 0.54, FLOOR, 3.05, -1.29, -0.42, p["wood"], 0)
    box(kit, "lit", 0.50, 0.54, FLOOR, 3.05, 0.42, 1.29, p["wood"], 0)
