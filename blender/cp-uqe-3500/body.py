"""The rest of a car: its roof, its ends, what hangs under it, its coupler, and the two decks inside."""
import numpy as np

from lib.bogie import bogie
from lib.kit import box, cut, grid, lathe, plate, rod, round_rect, rounded, tube
from lib.roof import breaker, insulator, pantograph
from lib.skin import Skin

from plan import *  # noqa: F403

WELL = (0.55, 5.33, 5.70, 3.95)                            # the pantograph's: its end, the foot and top of its ramp, its floor
GEAR = dict(frame=BOGIE, wheel=WHEEL, tread=TREAD, rubber=RUBBER.but(grime=1), steel=STEEL.but(grime=0.9), iron=IRON)
ON_ROOF = dict(pan=PAN, insulator=INSULATOR, carbon=CARBON, steel=STEEL, rubber=RUBBER)


def arch(n=22):
    """Heights and half-widths over the top, from one side's edge to the other's."""
    t = np.linspace(-1, 1, 2 * n + 1)
    y = DECK + (ROOF_M - DECK) * np.cos(t * np.pi / 2) ** 0.9
    z = np.sign(t) * half(np.minimum(y, ROOF_M - 1e-6))
    z[n] = 0
    return y, z


def roof(kit, car, join=None):
    x0, x1 = CARS[car]["ends"]
    y, z = arch()
    if car == "motor":
        x0 = WELL[2]
    ends = np.full(len(z), x1) if join is None else np.interp(z, join[1], join[0], left=join[0][0], right=join[0][-1])
    xs = [x0, *np.arange(np.ceil(x0), x1 - 1.6, 1.0 if kit.fine > 0.5 else 4.0)]
    rows = [np.c_[np.full(len(z), x), y, z] for x in xs] + [np.c_[ends, y, z]]
    grid(kit, "body", np.array(rows), ROOF, whole=True)
    # The seams between its sheets, a rib each, and the two gutters it is walked between.
    for x in np.arange(x0 + 1.45, x1 - 2.2, 2.9):
        rows = [np.c_[np.full(len(z), x + dx), y + dy, z * (1 + dy * 0.5)] for dx, dy in ((-0.022, 0), (-0.012, 0.009), (0.012, 0.009), (0.022, 0))]
        grid(kit, "body", np.array(rows), ROOF, crease=60)
    for s in (-1, 1):
        skin = Skin(s, half)
        for a, b in ((x0 + 0.1, x1 - 1.7),):
            skin.sweep(kit, "body", [(a, 4.045), (b, 4.045)], [(-0.010, 0), (-0.007, 0.012), (0.007, 0.012), (0.010, 0)], ROOF, closed=False, capped=True)
    if car == "motor":
        well(kit)
        cap = MOTOR_M - 2.15
        grid(kit, "body", [np.c_[np.full(len(z), cap + dx), y + 0.0015, z * 1.001] for dx in (-0.006, 0.006)], GAP)
        # On the cab's roof: two aerials and the horn's cover. ASSUMED: their places; a photograph of 3522 shows a box there.
        box(kit, "body", 23.05, 23.45, ROOF_M - 0.02, ROOF_M + 0.09, -0.16, 0.16, POD, 0.03)
        lathe(kit, "body", (22.2, ROOF_M - 0.01, 0), (0, 1, 0), [(0, 0), (0.09, 0), (0.09, 0.03), (0.05, 0.06), (0.03, 0.12), (0, 0.13)], RUBBER, 18)


def well(kit):
    """Behind the upper deck the motor car's roof drops to a floor for its pantograph."""
    e0, r0, r1, floor = WELL
    y, z = arch()
    n = 9
    rows = []
    for t in np.linspace(0, 1, n):
        rows.append(np.c_[np.full(len(z), r0 + (r1 - r0) * t), np.minimum(y, floor + (ROOF_M - floor) * t), z])
    grid(kit, "body", np.array(rows), ROOF, whole=True)
    wide = float(half(DECK))
    box(kit, "body", e0 - 0.16, r0 + 0.02, floor - 0.03, floor, -wide, wide, ROOF.but(grime=1), 0.004)
    for s in (-1, 1):
        skin = Skin(s, half)
        # Its low sides, in removable sheets.
        skin.plate(kit, "body", round_rect(0.42, DECK - 0.01, r0, floor + 0.03, 0), 0.01, ROOF, edge=0.003, back=True)
        for a, b in ((0.62, 2.9), (2.96, 5.2)):
            skin.plate(kit, "body", round_rect(a, 3.70, b, 3.92, 0.02), 0.012, ROOF, edge=0.005)
    pantograph(kit, "body", 3.0, floor, CONTACT_WIRE_M, -1, ON_ROOF)
    breaker(kit, "body", 1.25, floor, 0.75, ON_ROOF)
    box(kit, "body", 4.55, 5.05, floor, floor + 0.17, -0.42, 0.42, POD, 0.02)
    for z_ in (-0.5, 0.5):
        insulator(kit, "body", 0.75, z_, floor, floor + 0.32, INSULATOR, STEEL, 7, 0.06)
    tube(kit, "body", [(0.75, floor + 0.35, -0.5), (0.75, floor + 0.37, 0), (0.75, floor + 0.35, 0.5)], 0.012, STEEL, 8, 4)


def ends(kit, car):
    """The end walls, the gangway's bellows as far as the coupling plane, dampers, cables and hoses between cars."""
    p = CARS[car]
    for x, plane, out in [(p["ends"][0], 0.0, -1)] + ([(p["ends"][1], p["length"], 1)] if car == "trailer" else []):
        # At the heights where the side and the roof bend, so that it meets them.
        over = np.unique(np.round(arch()[0], 6))
        ys = np.r_[0.98, 2.0, [y for y in LEVELS if y >= FLAT], over[over > DECK + 1e-4] if car == "trailer" else 3.955]
        grid(kit, "body", [[(x, y, s * float(half(y)) * out) for s in (1, -1)] for y in ys], GREY.but(grime=1, rough=0.6), whole=True)
        # A bead round the edge of the wall.
        w = 0.76
        for i, d in enumerate(np.linspace(0.0, abs(plane - x), max(4, int(abs(plane - x) / 0.035) // 2 * 2 + 1))):
            k = 0.045 * (i % 2)
            at = x + out * d
            ring = round_rect(-w - k, 1.05 - k, w + k, 3.40 + k, 0.18, 5)
            if i:
                n = len(ring)
                pts = np.concatenate([[(last_x, v, u) for u, v in last], [(at, v, u) for u, v in ring]])
                faces = [(j, (j + 1) % n, n + (j + 1) % n, n + j) for j in range(n)]
                kit.add("body", pts, [f if out < 0 else f[::-1] for f in faces], RUBBER.but(grime=0.8), crease=20)
            last, last_x = ring, at
        for z in (-1.02, 1.02):
            for y in (1.18, 3.42):
                rod(kit, "body", (x, y, z), (plane, y, z), 0.045, IRON, 12)
                box(kit, "body", x, x + out * 0.05, y - 0.09, y + 0.09, z - 0.09, z + 0.09, POD, 0.01)
        # Cables hang from wall to wall, low at the coupling plane.
        for i, z in enumerate((-1.30, -1.24, -1.18, 1.18, 1.25)):
            y = 0.86 - 0.05 * (i % 3)
            tube(kit, "body", [(x, y + 0.25, z), (x + out * 0.10, y + 0.22, z), (plane, y - 0.06, z)], 0.018, RUBBER.but(grime=0.9), 7, 4)
        # The bar that couples it for good, with the brake's hoses beside it.
        rod(kit, "body", (x - out * 0.9, 0.86, 0), (plane, 0.86, 0), 0.075, IRON, 14)
        rod(kit, "body", (x + out * 0.02, 0.86, 0), (x + out * 0.05, 0.86, 0), 0.14, IRON, 18)


def under(kit, car):
    p = CARS[car]
    length, floor = p["length"], np.array(p["floor"])
    low = floor[floor[:, 1] == LOW][:, 0]
    w0, w1 = low[0], low[-1]
    dark = Paint("#2c2825", 0.85, 0, 1.0)
    x0, x1 = p["ends"]
    box(kit, "body", w0, w1, LOW, LOW + 0.05, -1.41, 1.41, dark, 0.01)
    for x, d in ((w0, -1), (w1, 1)):
        plate(kit, "body", [(-1.41, LOW), (1.41, LOW), (1.41, 1.0), (-1.41, 1.0)], 0.03, lambda u, v, h, x=x, d=d: np.stack([x + d * h, v, u], -1), dark)
    for a, b in ((x0, w0), (w1, x1 if car == "trailer" else 25.9)):
        box(kit, "body", a, b, 0.95, 0.992, -HALF_M + 0.002, HALF_M - 0.002, dark, 0)
    # Bolsters over the bogies, and ribs under the low floor.
    for b in (BOGIE_IN[car], length - BOGIE_IN[car]):
        box(kit, "body", b - 0.34, b + 0.34, 0.90, 1.0, -1.32, 1.32, dark, 0.02)
        for z in (-0.8, 0.8):
            tube(kit, "body", [(b - 1.7, 0.95, z), (b, 0.93, z * 1.02), (b + 1.7, 0.95, z)], 0.02, IRON, 6, 3)
    for x in np.arange(w0 + 0.7, w1 - 0.3, 1.2):
        box(kit, "body", x - 0.03, x + 0.03, LOW - 0.035, LOW + 0.01, -1.36, 1.36, dark, 0.006)
    for z in (-0.95, -0.88, 0.9):
        tube(kit, "body", [(w0, LOW - 0.02, z), (w1, LOW - 0.02, z)], 0.017, IRON, 6, 0)
    # Boxes in the wells between bogie and low floor: air tanks, a cock and its rods.
    for x, d in ((BOGIE_IN[car] + 2.15, 1), (length - BOGIE_IN[car] - 2.15, -1)):
        if abs(x - (w0 if d > 0 else w1)) < 0.25:
            continue
        box(kit, "body", x - 0.03, x + d * 0.62, 0.50, 0.97, -1.05, -0.1, dark, 0.03)
        rod(kit, "body", (x + d * 0.10, 0.72, 0.15), (x + d * 0.10, 0.72, 1.2), 0.17, IRON, 20, edge=0.05)
    for i, b in enumerate((BOGIE_IN[car], length - BOGIE_IN[car])):
        bogie(kit, "body", b, AXLE_GAP[car], WHEEL_R[car], GAUGE_M, GEAR, 1 if i == 0 else -1, car == "motor")
        bracket(kit, b, 1 if i == 0 else -1, car)


def bracket(kit, b, inward, car):
    """The arm bent down from the body that the bogie's rod pulls: red where it leaves the red, then bare."""
    for s in (-1, 1):
        x0, x1 = sorted((b + inward * 0.68, b + inward * 1.02))
        path = [(1.12, HALF_M - 0.02), (1.12, 1.50), (1.09, 1.585), (0.93, 1.60), (0.88, 1.56), (0.66, 1.42), (0.40, 1.41)]
        for hi, lo, paint in ((0, 4, RED.but(grime=0.8)), (3, 7, BOGIE)) if car == "motor" else ((5, 7, BOGIE),):
            run = path[hi:lo]
            shift = 0.0 if hi == 0 else inward * 0.05
            rows = [[(x0 + shift, y, s * z), (x1 + shift, y, s * z)] for y, z in run]
            grid(kit, "body", rows, paint, out=(0, 0.3, s), crease=25)
            back = [[(x0 + shift, y, s * (z - 0.02)), (x1 + shift, y, s * (z - 0.02))] for y, z in run]
            grid(kit, "body", back, paint, out=(0, -0.3, -s), crease=25)
        for x in (x0, x1) if car == "motor" else ():
            side = [(y, z) for y, z in path[:4]] + [(0.93, HALF_M - 0.02)]
            pts = [(x, y, s * z) for y, z in side]
            kit.add("body", pts, [(0, 1, 2), (0, 2, 3), (0, 3, 4)], RED.but(grime=0.8))
            kit.add("body", pts, [(2, 1, 0), (3, 2, 0), (4, 3, 0)], RED.but(grime=0.8))


def nose_gear(kit):
    """Under and in the front: the snow plough, the coupler in its pocket with its folded doors, hoses and cables."""
    X = MOTOR_M
    dark = Paint("#191a1b", 0.85, 0.1, 0.5)
    # The plough: two bent sheets that meet in the middle.
    for s in (-1, 1):
        rows = []
        for k in np.linspace(0, 1, 7):
            hollow = 0.05 * np.sin(k * np.pi)
            rows.append([(X - 0.36 - 0.02 * k - hollow, 0.10 + 0.46 * k, 0.0), (X - 0.50 - 0.02 * k - hollow, 0.10 + 0.41 * k, s * 0.52), (X - 0.70 - 0.02 * k - hollow, 0.115 + 0.345 * k, s * 1.04)])
        r = np.array(rows)
        grid(kit, "body", r, PLOUGH, out=(1, 0, 0), crease=60)
        grid(kit, "body", r - [0.012, 0, 0], PLOUGH.but(grime=1), out=(-1, 0, 0), crease=60)
        edge = [[tuple(p), tuple(np.array(p) - [0.012, 0, 0])] for p in r[-1]]
        grid(kit, "body", edge, PLOUGH, out=(0, 1, 0))
        box(kit, "body", X - 1.02, X - 0.62, 0.36, 0.78, s * 0.70, s * 0.80, IRON, 0.012)
        plate(kit, "body", [(X - 1.5, 0.66), (X - 0.95, 0.66), (X - 0.95, 0.42), (X - 1.1, 0.30)], 0.02, lambda u, v, h, s=s: np.stack([u, v, s * (1.16 + h)], -1), IRON, back=True)
        # The doors that close over the coupler, folded back against the sides of the pocket.
        box(kit, "body", X - 1.0, X - 0.38, 0.74, 1.47, s * 0.635, s * 0.665, MASK.but(grime=0.7), 0.01)
        plate(kit, "body", rounded([(0.445, 0.72), (0.64, 0.72), (0.64, 1.47), (0.445, 1.47)], 0.015), 0.022, lambda u, v, h, s=s: np.stack([X - 0.385 + h, v, s * u], -1), MASK.but(grime=0.7), back=True, edge=0.006)
        box(kit, "body", X - 0.44, X - 0.38, 0.60, 0.73, s * 0.50, s * 0.60, MASK.but(grime=0.8), 0.01)
    # The dark behind it.
    box(kit, "body", X - 1.42, X - 1.40, 0.62, 1.62, -1.2, 1.2, dark, 0.004)
    box(kit, "body", X - 1.4, X - 0.40, 1.50, 1.53, -0.70, 0.70, dark, 0.004)
    box(kit, "body", X - 1.4, X - 0.62, 0.61, 0.64, -1.25, -0.70, dark, 0.004)
    box(kit, "body", X - 1.4, X - 0.62, 0.61, 0.64, 0.70, 1.25, dark, 0.004)
    coupler(kit, X, 1.05)


def coupler(kit, X, y):
    """A Scharfenberg head as photographed on a 3500: a cone and a funnel in one face, the electric box under its roller lid above."""
    iron = Paint("#33312f", 0.42, 0.65, 0.75)
    greased = Paint("#1b1a19", 0.25, 0.7, 0.3)
    z0 = -0.02
    rod(kit, "body", (X - 1.40, y, z0), (X - 0.30, y, z0), 0.105, iron, 20)
    rod(kit, "body", (X - 0.62, y, z0), (X - 0.40, y, z0), 0.15, iron, 24, edge=0.02)
    # In front, the cone is on the train's right.
    cone, hole = z0 + 0.125, z0 - 0.115
    ring = [(z, v) for z, v in zip(hole + 0.108 * np.cos(np.linspace(0, 2 * np.pi, 28, endpoint=False)), y - 0.005 + 0.108 * np.sin(np.linspace(0, 2 * np.pi, 28, endpoint=False)))]
    face = rounded([(z0 - 0.265, y - 0.185), (z0 + 0.265, y - 0.185), (z0 + 0.265, y + 0.165), (z0 - 0.265, y + 0.165)], 0.03)
    plate(kit, "body", face, 0.30, lambda u, v, h: np.stack([X - 0.315 + h, v, u], -1), iron, holes=[np.array(ring)], edge=0.010, back=True)
    lathe(kit, "body", (X - 0.016, y - 0.005, hole), (-1, 0, 0), [(0.0, 0.19), (0.05, 0.185), (0.075, 0.12), (0.108, 0.0), (0.119, 0.0005)], greased, 28)
    P = lambda pts: [(r, h) for r, h in pts]
    lathe(kit, "body", (X - 0.02, y - 0.005, cone), (1, 0, 0), P([(0.112, 0), (0.108, 0.012), (0.092, 0.055), (0.066, 0.095), (0.050, 0.112), (0, 0.115)]), greased.but(colour="#4a4742"), 28)
    box(kit, "body", X + 0.03, X + 0.125, y - 0.035, y + 0.045, cone - 0.075, cone - 0.005, greased.but(colour="#57524b"), 0.012)
    for v in (y + 0.125, y - 0.150):
        lathe(kit, "body", (X - 0.016, v, z0 + 0.005), (1, 0, 0), [(0.026, 0), (0.026, 0.008), (0.014, 0.008), (0.012, 0.001), (0, 0.001)], greased, 14)
    # The electric coupler's box, its lid a roller between two cheeks.
    for s in (-1, 1):
        cheek = rounded([(X - 0.36, y + 0.10), (X - 0.02, y + 0.10), (X - 0.02, y + 0.20), (X - 0.07, y + 0.36), (X - 0.14, y + 0.36), (X - 0.36, y + 0.22)], 0.02)
        plate(kit, "body", cheek, 0.022, lambda u, v, h, s=s: np.stack([u, v, z0 + s * (0.272 + h)], -1), iron, back=True, edge=0.005)
        rod(kit, "body", (X - 0.06, y + 0.335, z0 + s * 0.29), (X - 0.06, y + 0.335, z0 + s * 0.305), 0.022, STEEL, 12)
        for q in (y + 0.13, y + 0.2):
            rod(kit, "body", (X - 0.05, q, z0 + s * 0.29), (X - 0.05, q, z0 + s * 0.303), 0.012, STEEL, 8)
    lid = Paint("#4d5152", 0.4, 0.3, 0.8)
    lathe(kit, "body", (X - 0.09, y + 0.275, z0 - 0.262), (0, 0, 1), [(0, 0), (0.062, 0), (0.07, 0.01), (0.07, 0.514), (0.062, 0.524), (0, 0.524)], lid, 12, crease=20)
    box(kit, "body", X - 0.36, X - 0.12, y + 0.20, y + 0.33, z0 - 0.25, z0 + 0.25, lid, 0.015)
    # The handle that lets go, hoses and cables that hang back into the pocket.
    tube(kit, "body", [(X - 0.08, y - 0.19, z0 + 0.02), (X - 0.01, y - 0.27, z0 - 0.03), (X + 0.07, y - 0.35, z0 - 0.10)], 0.017, STEEL.but(grime=0.6), 8, 3)
    box(kit, "body", X - 0.10, X - 0.03, y - 0.165, y - 0.135, z0 + 0.26, z0 + 0.37, iron, 0.006)
    for z, r in ((-0.40, 0.024), (0.37, 0.020), (0.43, 0.014)):
        tube(kit, "body", [(X - 1.0, 1.32, z), (X - 0.62, 1.25, z), (X - 0.50, 1.0, z * 1.05), (X - 0.52, 0.78, z), (X - 0.62, 0.72, z * 0.85), (X - 0.9, 0.80, z * 0.7)], r, RUBBER.but(grime=0.7), 8, 5)
    for z in (-0.40, 0.37):
        rod(kit, "body", (X - 0.505, 0.93, z * 1.05), (X - 0.507, 0.99, z * 1.05), 0.034, STEEL.but(grime=0.6), 6)
    tube(kit, "body", [(X - 0.36, y + 0.26, z0 + 0.33), (X - 0.50, y + 0.30, z0 + 0.36), (X - 0.72, y + 0.12, z0 + 0.34), (X - 1.1, y + 0.05, z0 + 0.3)], 0.030, RUBBER, 8, 5)


LAMP_SCALE = 5                                             # what stands inside has, instead of its dirt, how high the lamps over it are: metres in this many


def saloon(kit, car):
    """Two decks between the stairs, and the entrances at the height of the bogies, as their windows show them."""
    p = CARS[car]
    (x0, x1), (g0, g1) = p["ends"], p["glass"]
    STEP = Paint("#b9a21f", grime=3.27 / LAMP_SCALE)            # its yellow edge
    WALL, CEILING, FLOOR, SEAT, POLE = (Paint(c) for c in ("#8f8f88", "#96948a", "#4b5156", "#3f4a5a", "#a8a69c"))
    inner = 1.36

    def room(a, b, y0, y1, gap, doors=()):
        wall, ceiling, floor = (c.but(grime=(y1 - 0.07) / LAMP_SCALE) for c in (WALL, CEILING, FLOOR))
        across = lambda y: np.minimum(inner, half(y) - 0.05)
        for s in (-1, 1):
            for lo, hi in ((y0, gap[0]), (gap[1], y1)):
                ys = np.linspace(lo, hi, 6)
                spans = np.reshape([a, *(d + e * p["door_half"] for d in doors for e in (-1, 1)), b], (-1, 2))
                for c, d in spans:
                    grid(kit, "lit", [[(c, y, s * float(across(y))), (d, y, s * float(across(y)))] for y in ys], wall, out=(0, 0, -s))
            for d in doors:                                # the sides, sill and head of a doorway, as deep as the wall
                x_, z_, (y_, top) = p["door_half"], s * inner, DOOR_Y
                for e in (-1, 1):
                    grid(kit, "lit", [[(d + e * x_, y, z_), (d + e * x_, y, s * (HALF_M - 0.06))] for y in (y0, top)], wall, out=(-e, 0, 0))
                grid(kit, "lit", [[(d - x_, y0, z), (d + x_, y0, z)] for z in (z_, s * (HALF_M - 0.05))], STEP, out=(0, 1, 0))
                grid(kit, "lit", [[(d - x_, top, z), (d + x_, top, z)] for z in (z_, s * (HALF_M - 0.05))], wall, out=(0, -1, 0))
                box(kit, "lit", d - x_, d + x_, top, y1, z_ - s * 0.05, z_ + s * 0.02, wall, 0)
            box(kit, "lamp", a + 0.1, b - 0.1, y1 - 0.07, y1 - 0.03, s * 0.42, s * 0.50, wall, 0)
        w = float(across(y1))
        grid(kit, "lit", [[(a, y1, -w), (b, y1, -w)], [(a, y1, w), (b, y1, w)]], ceiling)
        grid(kit, "lit", [[(a, y0, -inner), (b, y0, -inner)], [(a, y0, inner), (b, y0, inner)]], floor, flip=True)
        for x, f in ((a, True), (b, False)):
            ys = np.linspace(y0, y1, 8)
            grid(kit, "lit", [[(x, y, -float(across(y))), (x, y, float(across(y)))] for y in ys], ceiling, flip=f)
    room(g0 - 0.1, g1 + 0.1, 0.39, 2.24, LOWER)
    room(g0 - 0.1, g1 + 0.1, 2.32, 4.08, UPPER)
    room(x0 + 0.1, g0 - 0.2, 1.0, 3.34, (1.9, 2.9), p["doors"][:1])
    room(g1 + 0.2, 21.6 if car == "motor" else x1 - 0.1, 1.0, 3.34, (1.9, 2.9), p["doors"][1:])
    pairs = [(-1.08, -0.6), (0.6, 1.08)]
    for deck, lamps in ((0.39, 2.17), (2.32, 4.01)):
        seat, pole = SEAT.but(grime=lamps / LAMP_SCALE), POLE.but(grime=lamps / LAMP_SCALE)
        for i, x in enumerate(np.arange(g0 + 0.35, g1 - 0.6, 0.77)):
            way = 1 if i % 2 else -1                       # back to back in bays of four, as the drawing has them
            for zs in pairs:
                for z in zs:
                    back = x + (0.0 if way > 0 else 0.45)
                    box(kit, "lit", back - 0.045, back + 0.045, deck + 0.44, deck + 1.16, z - 0.215, z + 0.215, seat, 0)
                    box(kit, "lit", min(back, back + way * 0.45), max(back, back + way * 0.45), deck + 0.36, deck + 0.47, z - 0.215, z + 0.215, seat, 0)
        for x in np.arange(g0 + 1.2, g1 - 1, 2.9):
            for z in (-0.36, 0.36):
                rod(kit, "lit", (x, deck, z), (x, deck + 1.7, z), 0.017, pole, 8)
    pole = POLE.but(grime=3.27 / LAMP_SCALE)
    for d in p["doors"]:
        for dx in (-p["door_half"] - 0.1, p["door_half"] + 0.1):
            for z in (-1.05, 1.05):
                rod(kit, "lit", (d + dx, 1.08, z), (d + dx, 3.2, z), 0.018, pole, 8)
