"""The rest of a car: what stands on its roof, its ends, what hangs under it, and the saloon."""
import numpy as np

from lib.kit import box, cut, grid, grown, lathe, plate, rod, round_rect, rounded, tube
from lib.roof import breaker, insulator, pantograph
from lib.skin import Surface

from plan import *  # noqa: F403
from running import bogie

ON_ROOF = dict(pan=PAN, insulator=INSULATOR, carbon=CARBON, steel=STEEL, rubber=RUBBER)


def on_roof(z):
    y = np.linspace(3.0, ROOF_M, 400)
    return float(np.interp(-abs(z), -half(y), y))


class Quad(Surface):
    """A flat face over (0 to 1 along, 0 to 1 up) between four corners: low rear, low front, high rear, high front; metres are `long` and `tall`."""

    def __init__(self, a, b, d, e, side):
        self.q, self.turn = [np.asarray(p, float) for p in (a, b, d, e)], side
        self.long, self.tall = np.linalg.norm(self.q[1] - self.q[0]), np.linalg.norm(self.q[2] - self.q[0])

    def base(self, u, v):
        a, b, d, e = self.q
        u, v = np.broadcast_arrays(np.asarray(u, float) / self.long, np.asarray(v, float) / self.tall)
        u, v = u[..., None], v[..., None]
        return (a * (1 - u) + b * u) * (1 - v) + (d * (1 - u) + e * u) * v


class Flank(Surface):
    """A box's leaning side, over (x, metres up it)."""

    def __init__(self, y0, y1, w0, w1, side):
        self.at_, self.turn, self.tall = (y0, y1, w0, w1), side, np.hypot(y1 - y0, w1 - w0)

    def base(self, u, v):
        y0, y1, w0, w1 = self.at_
        u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float) / self.tall)
        return np.stack([u, y0 + (y1 - y0) * v, self.turn * (w0 + (w1 - w0) * v)], -1)


def casing(kit, low, high, y0, y1, paint, soft=0.014):
    """A box that leans on all sides: (rear x, front x, half-width) at its foot and its top. Returns its two flanks and its front as faces to put things on."""
    (a0, b0, w0), (a1, b1, w1) = low, high
    t = soft
    ring = lambda x0, x1, w, y: np.array([(x0, y, -w), (x1, y, -w), (x1, y, w), (x0, y, w)])
    r0, r1, r2, r3 = ring(a0, b0, w0, y0), ring(a1, b1, w1, y1 - t), ring(a1 + t * 0.4, b1 - t * 0.4, w1 - t * 0.4, y1 - t * 0.3), ring(a1 + t, b1 - t, w1 - t, y1)
    for i, out in enumerate(((0, 0.2, -1), (1, 0.2, 0), (0, 0.2, 1), (-1, 0.2, 0))):
        j = (i + 1) % 4
        grid(kit, "body", [[r[i], r[j]] for r in (r0, r1, r2, r3)], paint, out=out, crease=60, whole=True)
    grid(kit, "body", [[r3[0], r3[1]], [r3[3], r3[2]]], paint, out=(0, 1, 0), whole=True)
    grid(kit, "body", [[r0[0], r0[1]], [r0[3], r0[2]]], paint.but(grime=1), out=(0, -1, 0), whole=True)
    return {s: Flank(y0, y1 - t, w0, w1, s) for s in (-1, 1)}


def grille(kit, face, u0, u1, v0, v1, bars, paint, upright=True, frame=0.022):
    """A dark opening with slats, in a frame."""
    face.panel(kit, "body", round_rect(u0, v0, u1, v1, 0), DARK, h=0.002, step=(3, 3))
    for i in range(bars if kit.fine > 0.5 else max(3, bars // 4)):
        t = (i + 0.5) / (bars if kit.fine > 0.5 else max(3, bars // 4))
        w = 0.35 * ((u1 - u0) if upright else (v1 - v0)) / bars
        if upright:
            q = u0 + (u1 - u0) * t
            face.panel(kit, "body", [(q - w / 2, v0), (q + w / 2, v0), (q + w / 2, v1), (q - w / 2, v1)], paint, h=0.006, step=(3, 3))
        else:
            q = v0 + (v1 - v0) * t
            face.panel(kit, "body", [(u0, q - w / 2), (u1, q - w / 2), (u1, q + w / 2), (u0, q + w / 2)], paint, h=0.006, step=(3, 3))
    face.sweep(kit, "body", round_rect(u0, v0, u1, v1, 0), [(0, 0.002), (0, 0.011), (frame, 0.011), (frame, 0)], paint)


def curb(kit, x0, x1, foot, top, y1, paint):
    """What a box stands on: walls that lean in from the roof."""
    for s in (-1, 1):
        y0 = on_roof(foot) - 0.02
        grid(kit, "body", [[(x0 - 0.04, y0, s * foot), (x1 + 0.04, y0, s * foot)], [(x0, y1, s * top), (x1, y1, s * top)]], paint, out=(0, 0.3, s), whole=True)
    for x, dx, out in ((x0, -0.04, -1), (x1, 0.04, 1)):
        zs = np.linspace(-1, 1, 9)
        grid(kit, "body", [[(x + dx, on_roof(z * foot) - 0.02, z * foot) for z in zs], [(x, y1, z * top) for z in zs]], paint, out=(out, 0.2, 0), whole=True)
    grid(kit, "body", [[(x, y1, -top), (x, y1, top)] for x in (x0, x1)], GAP, out=(0, 1, 0), whole=True)


def fan(kit, x, y, r, z=0.0):
    lathe(kit, "body", (x, y - 0.004, z), (0, 1, 0), [(r, 0.0), (r, 0.045), (r - 0.02, 0.048), (r - 0.03, 0.020)], BOXES.but(colour="#7f7d77"), 28)
    lathe(kit, "body", (x, y + 0.016, z), (0, 1, 0), [(r - 0.028, 0), (0, 0.0002)], DARK, 24)
    if kit.fine > 0.5:
        for t in np.linspace(-0.8, 0.8, 9):
            w = (r - 0.03) * np.sqrt(1 - t * t)
            box(kit, "body", x - w, x + w, y + 0.032, y + 0.040, z + t * r - 0.010, z + t * r + 0.010, BOXES.but(colour="#7f7d77"), 0)


def mushroom(kit, x, y, r, tall):
    lathe(kit, "body", (x, y, 0), (0, 1, 0), [(r, 0), (r * 1.01, 0.018), (r * 0.98, 0.035), (r * 0.74, tall * 0.92), (r * 0.66, tall), (0, tall * 1.02)], PLAIN.but(rough=0.4, grime=0.5), 26, crease=30)


def duct(kit, x0, x1, half_=0.50, top=3.925):
    """The long box in the middle of the roof that brings the air, its top ribbed as the roof is and its sides in pressed panels."""
    foot = on_roof(half_) - 0.02
    n = 14 if kit.fine > 0.5 else 5
    for i in range(n):                                     # slats side by side make its top
        z0, z1 = (-half_ + 2 * half_ * (i + k) / n for k in (0, 1))
        g = 0.018 if kit.fine > 0.5 else 0.0
        grid(kit, "body", [[(x, top - (0.010 if q else 0), z) for x in (x0, x1)] for z, q in ((z0, 0), (z1 - g, 0), (z1 - g * 0.6, 1), (z1 - g * 0.4, 1), (z1, 0))], ROOFING, out=(0, 1, 0), crease=30, whole=True)
    for s in (-1, 1):
        face = Quad((x0, foot, s * (half_ + 0.03)), (x1, foot, s * (half_ + 0.03)), (x0, top, s * half_), (x1, top, s * half_), s)
        face.panel(kit, "body", [(0, 0), (face.long, 0), (face.long, face.tall), (0, face.tall)], ROOFING, step=(5, 1))
        for q in np.arange(0.0, face.long - 0.9, 2.05):
            for v in (0.33, 0.66):
                face.sweep(kit, "body", [(q + 0.75, face.tall * v), (min(q + 2.0, face.long - 0.05), face.tall * v)], [(-0.030, 0.0), (-0.024, 0.008), (0.024, 0.008), (0.030, 0.0)], ROOFING, closed=False, crease=30, capped=True)
            face.line(kit, "body", [(q + 0.70, 0.01), (q + 0.70, face.tall - 0.01)], GAP.but(colour="#4b4945"), wide=0.010)
    for x, out in ((x0, -1), (x1, 1)):
        grid(kit, "body", [[(x, foot, z * (half_ + 0.03)) for z in (-1, 1)], [(x, top, z * half_) for z in (-1, 1)]], ROOFING.but(grime=1), out=(out, 0, 0), whole=True)


def air_conditioning(kit, x0, x1):
    """The saloon's unit: a casing with a grille in either flank and two fans, on a curb that spreads to the roof."""
    curb(kit, x0 - 0.02, x1 + 0.02, 1.00, 0.88, 3.845, BOXES.but(grime=0.9))
    flank = casing(kit, (x0, x1, 0.905), (x0 + 0.14, x1 - 0.14, 0.775), 3.865, 4.345, BOXES)
    for s, face in flank.items():
        g0, g1 = (x0 + x1) / 2 - 0.62, (x0 + x1) / 2 + 0.64
        grille(kit, face, g0, g1, 0.06, face.tall - 0.05, 12, BOXES.but(colour="#5d5c57"), upright=False)
        for q in (x0 + 0.62, g0 - 0.05, g1 + 0.05, x1 - 0.62):
            face.line(kit, "body", [(q, 0.015), (q, face.tall - 0.02)], GAP.but(colour="#55534e"), wide=0.010)
    for out, x in ((1, x1), (-1, x0)):
        a, b = x, x - out * 0.14
        face = Quad((a, 3.865, 0.905 * out), (a, 3.865, -0.905 * out), (b, 4.331, 0.775 * out), (b, 4.331, -0.775 * out), 1)
        face.line(kit, "body", [(face.long / 2, 0.015), (face.long / 2, face.tall - 0.02)], GAP.but(colour="#55534e"), wide=0.010)
        if kit.fine > 0.5:
            for u in (0.10, 0.60, face.long / 2 - 0.06, face.long / 2 + 0.06, face.long - 0.60, face.long - 0.10):
                for v in (0.05, face.tall - 0.05):
                    lathe(kit, "body", face.at(u, v), face.normal(u, v), [(0.010, 0), (0, 0.005)], IRON, 6, crease=180)
    mid = (x0 + x1) / 2
    for q in (-0.52, 0.46):
        fan(kit, mid + q, 4.345, 0.29)
    for q in (-1.1, 0.0, 1.0):
        box(kit, "body", mid + q - 0.005, mid + q + 0.005, 4.344, 4.347, -0.75, 0.75, GAP.but(colour="#55534e"), 0)


def front_unit(kit):
    """The cab's own unit behind the brow: like the other but low in front, with a louvre on the left and a large grille on the right."""
    curb(kit, 16.84, 18.64, 0.815, 0.630, 3.800, BOXES.but(grime=0.9))
    flank = casing(kit, (16.845, 18.665, 0.658), (16.985, 18.130, 0.568), 3.820, 4.195, BOXES)
    face, up = flank[1], flank[1].tall
    grille(kit, face, 16.99, 17.60, 0.035, up - 0.03, 9, BOXES.but(colour="#66645f"), upright=False)
    for face in flank.values():
        grille(kit, face, 18.115, 18.290, 0.075, up * 0.52, 8, BOXES, frame=0.024)
    fan(kit, 17.33, 4.195, 0.205, -0.03)


def roof(kit, car):
    if car != "motor":
        air_conditioning(kit, 9.50, 13.12)
        duct(kit, 0.45, 9.44)
        duct(kit, 13.22, 16.76)
        front_unit(kit)
        mushroom(kit, 2.46, 3.922, 0.20, 0.14)
        mushroom(kit, 16.32, 3.922, 0.24, 0.23)
        # The aerial, right of the front unit on legs of its own.
        p, z = IRON.but(colour="#6b6862"), 1.10
        plate(kit, "body", [(18.44, 1.00), (18.64, 1.00), (18.64, 1.20), (18.44, 1.20)], 0.010, lambda u, v, h: np.stack([u, 3.760 + h, v], -1), p, edge=0.002, back=True)
        for x, q in ((18.46, 1.02), (18.62, 1.02), (18.54, 1.18)):
            rod(kit, "body", (x, on_roof(q) - 0.02, q), (x, 3.762, q), 0.010, p, 6)
        lathe(kit, "body", (18.545, 3.770, z), (0, 1, 0), [(0.046, 0), (0.046, 0.022), (0.034, 0.030), (0.028, 0.30), (0.018, 0.342), (0, 0.346)], Paint("#8f8c84", 0.5, 0.05, 0.6), 14)
        return
    duct(kit, 9.90, 13.40)
    duct(kit, 0.45, 1.38)
    air_conditioning(kit, 6.02, 9.70)
    resistors(kit, 1.49, 5.19)
    breaker(kit, "body", 14.05, ROOF_M - 0.03, 0.62, ON_ROOF)
    pantograph(kit, "body", 15.85, on_roof(0.55) + 0.02, CONTACT_WIRE_M, -1, ON_ROOF)
    # The grey box on its frame, as 3152 and 3162 have it, and a fuse behind.
    box(kit, "body", 16.42, 16.78, on_roof(0.3) + 0.46, on_roof(0.3) + 0.80, 0.12, 0.52, BOXES, 0.015)
    for z in (-0.45, 0.45):
        insulator(kit, "body", 13.72, z, on_roof(z) - 0.02, on_roof(z) + 0.30, INSULATOR, STEEL, 6, 0.065)
    for x in (13.65, 5.55):
        mushroom(kit, x, ROOF_M - 0.02, 0.19, 0.12) if x < 6 else None


def resistors(kit, x0, x1):
    """The braking resistors: a wide flat basket of dark mesh on legs."""
    p = Paint("#5b554c", 0.6, 0.4, 0.9)
    y0, y1 = 3.885, 4.300
    flank = casing(kit, (x0, x1, 0.94), (x0 + 0.10, x1 - 0.10, 0.80), y0, y1, p)
    for s, face in flank.items():
        n, u0, u1 = 40 if kit.fine > 0.5 else 10, x0 + 0.12, x1 - 0.12
        face.panel(kit, "body", round_rect(u0, 0.03, u1, face.tall - 0.03, 0), DARK, h=0.002, step=(4, 1))
        for i in range(n + 1):
            q = u0 + (u1 - u0) * i / n
            face.panel(kit, "body", [(q - 0.012, 0.03), (q + 0.012, 0.03), (q + 0.012, face.tall - 0.03), (q - 0.012, face.tall - 0.03)], p, h=0.006, step=(3, 3))
        for v in (0.12, 0.21, 0.30) if kit.fine > 0.5 else ():
            face.panel(kit, "body", [(u0, v - 0.006), (u1, v - 0.006), (u1, v + 0.006), (u0, v + 0.006)], p, h=0.0075, step=(5, 3))
        for q in np.linspace(x0 + 0.12, x1 - 0.12, 8):
            z = 0.88
            box(kit, "body", q - 0.02, q + 0.02, on_roof(z) - 0.03, y0 + 0.01, s * z - 0.02, s * z + 0.02, p, 0)
    for i in range(18 if kit.fine > 0.5 else 6):            # the top is slats across
        m = 18 if kit.fine > 0.5 else 6
        q = x0 + 0.16 + (x1 - x0 - 0.32) * i / (m - 1)
        box(kit, "body", q - 0.035, q + 0.035, y1 - 0.002, y1 + 0.016, -0.74, 0.74, p.but(colour="#6b655b"), 0)
    for z in (-0.60, 0.0, 0.60):
        box(kit, "body", x0 + 0.12, x1 - 0.12, y1 + 0.012, y1 + 0.028, z - 0.02, z + 0.02, p, 0)


def ends(kit, car):
    """The end walls with their flutes, the black bellows as far as the coupling plane, buffing plates, cables and hoses between cars."""
    def outside(y, h=0.013):
        """A point of the body's outline, `h` out from it: over the ribs."""
        lo, hi = max(y - 4e-3, 1.0), min(y + 4e-3, ROOF_M)
        dy, dz = hi - lo, float(half(hi) - half(lo))
        long = np.hypot(dy, dz)
        return y - dz / long * h, float(half(y)) + dy / long * h
    heights = [0.99, 1.10, 1.20, 2.0, 2.9, *np.linspace(3.02, 3.50, 9), 3.55, 3.60, 3.635, 3.66, 3.68, 3.694, 3.704]
    rim = [outside(y) for y in heights] + [(ROOF_M + 0.013, 0.12)]
    wall = PLAIN.but(grime=1, rough=0.55, metal=0.7)
    for x, plane, out in [(0.0, -GAP_M, -1)] + ([(BODY_M, BODY_M + GAP_M, 1)] if car == "motor" else []):
        rows = [[(x, y, s * z * out) for s in (1, -1)] for y, z in rim]
        grid(kit, "body", rows, wall, out=(out, 0, 0), whole=True)
        grid(kit, "body", [[(x - out * 0.01, y, z) for _, y, z in row] for row in rows[:3]], UNDER, out=(-out, 0, 0), whole=True)
        for s in (-1, 1):                                   # the rim of the body, a little proud of its sides, and flutes beside the bellows
            band_ = [[(x - out * 0.10, y, s * z), (x + out * 0.004, y, s * z)] for y, z in rim]
            grid(kit, "body", band_, PLAIN.but(grime=0.9), out=(0, 0.2, s), crease=40, whole=True)
            grid(kit, "body", [[q[0], (q[0][0], q[0][1], q[0][2] - s * 0.03)] for q in band_], PLAIN.but(grime=1), out=(-out, 0, 0), whole=True)
            grid(kit, "body", [[q[1], (q[1][0], q[1][1], q[1][2] - s * 0.05)] for q in band_], PLAIN.but(grime=0.9), out=(out, 0, 0), whole=True)
            for z in np.arange(1.04, 1.50, 0.038) if kit.fine > 0.5 else ():
                box(kit, "body", x, x + out * 0.010, 1.0, 3.16, s * z - 0.009, s * z + 0.009, wall, 0)
            box(kit, "body", x, x + out * 0.115, 0.98, 3.20, s * 0.80, s * 0.96, wall, 0.008)
        box(kit, "body", x, x + out * 0.115, 3.20, 3.32, -0.96, 0.96, wall, 0.008)
        ring = round_rect(-0.70, 1.02, 0.70, 3.16, 0.14, 4)
        tube(kit, "body", [(x + out * 0.150, v, u) for u, v in np.vstack([ring, ring[:1]])], 0.115, RUBBER.but(grime=0.8), 10, 0)
        box(kit, "body", x, x + out * 0.11, 0.985, 1.0, -0.80, 0.80, DARK, 0)
        box(kit, "body", x - out * 0.06, x + out * 0.012, 0.76, 1.0, -1.46, 1.46, UNDER, 0.004)
        grid(kit, "body", [[(x + out * 0.10, y, z) for z in (-0.7, 0.7)] for y in (1.0, 3.18)], DARK, out=(out, 0, 0), whole=True)
        for z in (-1.05, 1.05):
            lathe(kit, "body", (x, 0.90, z), (out, 0, 0), [(0.10, 0), (0.10, 0.03), (0.055, 0.04), (0.055, 0.16), (0.150, 0.185), (0.157, 0.205), (0.10, 0.232), (0, 0.24)], IRON, 18)
        for i, z in enumerate((-1.38, -1.28, -0.55, 0.55, 1.28, 1.38)):
            low = 0.44 + 0.13 * (i % 3)
            tube(kit, "body", [(x - out * 0.05, 0.90, z), (x + out * 0.06, 0.84, z), (x + out * 0.16, low + 0.10, z), (plane, low, z)], 0.026 if i % 2 else 0.018, RUBBER.but(grime=0.9), 6, 2)
        for z in (-0.35, 0.35):                             # cables from roof to roof
            tube(kit, "body", [(x - out * 0.25, ROOF_M + 0.02, z), (x - out * 0.05, ROOF_M + 0.10, z), (x + out * 0.12, ROOF_M + 0.05, z), (plane, ROOF_M + 0.01, z)], 0.028, IRON.but(grime=1), 6, 2)
        rod(kit, "body", (x - out * 0.8, 0.90, 0), (plane, 0.90, 0), 0.080, IRON, 12)


def case(kit, a, b, low, side, look, z0=0.42, z1=1.36, top=1.0):
    """A case under the floor on one side: `look` is what its doors are like."""
    p = UNDER.but(colour="#544c43")
    box(kit, "body", a, b, low, top, side * z0, side * z1, p, 0.015)
    n = max(1, round((b - a) / 0.72))
    for i in range(n):
        x0, x1 = a + (b - a) * i / n + 0.025, a + (b - a) * (i + 1) / n - 0.025
        box(kit, "body", x0, x1, low + 0.04, top - 0.05, side * z1, side * (z1 + 0.014), p.but(colour="#5b5349"), 0)
        if look == "slats" or (look == "mixed" and i % 2):
            for y in np.arange(low + 0.10, top - 0.12, 0.052 if kit.fine > 0.5 else 0.12):
                box(kit, "body", x0 + 0.05, x1 - 0.05, y, y + 0.026, side * (z1 + 0.012), side * (z1 + 0.026), p.but(colour="#2a2521"), 0)
        elif kit.fine > 0.5:
            for y in (low + 0.12, top - 0.16):
                box(kit, "body", x0 + 0.03, x0 + 0.09, y, y + 0.05, side * (z1 + 0.012), side * (z1 + 0.030), IRON, 0)


def tank(kit, x0, x1, y, z, r):
    lathe(kit, "body", (x0, y, z), (1, 0, 0), [(0, 0), (r * 0.6, 0.012), (r * 0.93, 0.05), (r, 0.10), (r, x1 - x0 - 0.10), (r * 0.93, x1 - x0 - 0.05), (r * 0.6, x1 - x0 - 0.012), (0, x1 - x0)], UNDER.but(colour="#4d463e"), 18, crease=60)
    for x in (x0 + 0.18, x1 - 0.18):
        lathe(kit, "body", (x - 0.02, y, z), (1, 0, 0), [(r + 0.001, 0), (r + 0.008, 0.002), (r + 0.008, 0.038), (r + 0.001, 0.04)], IRON, 18)


def under(kit, car):
    b0, b1 = BOGIE_IN, BOGIE_IN + BOGIE_GAP
    last = BODY_M if car == "motor" else STEEL_END
    box(kit, "body", 0.03, last - 0.03, 1.02, 1.135, -1.52, 1.52, UNDER, 0)     # the floor and its beams
    for z in (-1.05, 1.05):
        box(kit, "body", 0.1, last - 0.1, 0.93, 1.03, z - 0.06, z + 0.06, UNDER, 0)
    for b in (b0, b1):
        box(kit, "body", b - 0.35, b + 0.35, 0.92, 1.03, -1.25, 1.25, UNDER, 0.02)
    # Where the cases, tanks and trusses are is off the drawing; their doors are like 3255's, what is behind them ASSUMED.
    if car == "cab":
        for s in (-1, 1):
            case(kit, 6.90, 9.02, 0.36, s, "slats")
            case(kit, 9.10, 11.38, 0.35, s, "plain" if s > 0 else "mixed")
            case(kit, 6.22, 6.82, 0.42, s, "plain")
        case(kit, 5.10, 5.72, 0.68, 1, "plain")
        case(kit, 12.40, 12.56, 0.45, 1, "none")
        tank(kit, 11.55, 12.35, 0.78, 1.12, 0.15)
        tank(kit, 13.42, 14.05, 0.60, 1.20, 0.14)
        tank(kit, 11.55, 12.45, 0.80, -1.10, 0.17)
        tank(kit, 12.60, 13.75, 0.80, -1.10, 0.17)
    elif car == "motor":
        for s in (-1, 1):
            case(kit, 6.45, 7.75, 0.40, s, "plain")
            case(kit, 8.15, 10.82, 0.34, s, "slats")
            case(kit, 10.90, 11.72, 0.36, s, "plain")
            case(kit, 11.98, 12.92, 0.40, s, "mixed")
        tank(kit, 5.10, 6.25, 0.80, 0.95, 0.16)
    else:
        for s in (-1, 1):                                   # the trusses that keep this one from sagging
            z, p = s * 1.40, UNDER.but(colour="#5d5348")
            for x0, x1 in ((4.20, 7.62), (14.95, 11.78)):
                for dz in (-0.05, 0.05):
                    beam(kit, (x0 + (0.55 if dz * s > 0 else 0) * np.sign(x1 - x0), 1.00, z + dz), (x1, 0.27, z + dz), 0.035, p)
            beam(kit, (7.62, 0.265, z), (11.78, 0.265, z), 0.034, p)
            for x in (7.70, 11.70):
                box(kit, "body", x - 0.07, x + 0.07, 0.42, 0.97, z - 0.06, z + 0.06, p, 0.008)
                box(kit, "body", x - 0.13, x + 0.13, 0.33, 0.42, z - 0.07, z + 0.07, p, 0.008)
                box(kit, "body", x - 0.15, x + 0.15, 0.225, 0.31, z - 0.08, z + 0.08, p, 0.010)
        for x in (7.70, 11.70):
            box(kit, "body", x - 0.06, x + 0.06, 0.52, 0.64, -1.36, 1.36, UNDER, 0.01)
        tank(kit, 7.95, 9.35, 0.78, 0.62, 0.20)
        case(kit, 10.0, 11.3, 0.55, 1, "plain", 0.30, 1.15)
        case(kit, 9.6, 10.9, 0.55, -1, "plain", 0.30, 1.15)
    for z in (-1.38, 1.38):
        tube(kit, "body", [(b0 + 1.9, 0.91, z), (b1 - 1.9, 0.91, z)], 0.018, IRON, 5, 0)
    for i, b in enumerate((b0, b1)):
        bogie(kit, "body", b, AXLE_GAP[car], WHEEL_R[car], 1 if i == 0 else -1, car == "motor")


def beam(kit, a, b, w, paint):
    """A flat bar from one place to another in an upright plane along the car."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    d = (b - a) / np.linalg.norm(b - a)
    n = np.array([-d[1], d[0], 0]) * w
    t = np.array([0, 0, 0.012])
    p = [q + i * n + j * t for q in (a, b) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    f = [(0, 1, 2, 3), (4, 7, 6, 5), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)]
    mid = np.mean(p, 0)
    out = lambda t_: np.cross(np.subtract(p[t_[1]], p[t_[0]]), np.subtract(p[t_[2]], p[t_[0]])) @ (np.mean([p[i] for i in t_], 0) - mid) > 0
    kit.add("body", p, [t_ if out(t_) else t_[::-1] for t_ in f], paint)


LAMP_SCALE = 5                                             # what stands inside has, instead of its dirt, how high the lamps over it are: metres in this many


def saloon(kit, car):
    """One long room under two rows of lamps, as its windows show it. Its colours are off photographs of 2016 and 2022."""
    from side import POCKET, runs
    lamps, floor, top, inner = 3.12, 1.21, 3.25, 1.44
    a, b = 0.10, (17.60 if car != "motor" else BODY_M - 0.10)
    doors = CARS[car]["doors"]
    L = lamps / LAMP_SCALE
    wall, ceiling, ground, seat, shell, blue, yellow = (Paint(c, grime=L) for c in ("#cdc9b0", "#c9cac2", "#565b59", "#4f8486", "#cfcab0", "#2a5296", "#cdbb7c"))
    post = Paint("#17181a", grime=L)                        # the backs of its walls, seen from outside
    low, high = BAND[0] - 0.02, BAND[1] + 0.02
    lit = lambda rows, paint, out: grid(kit, "lit", rows, paint, out=out, whole=True)
    for s in (-1, 1):
        edges = [a, *(d + e * OPENING for d in doors for e in (-1, 1)), b]
        for c, d in zip(edges[::2], edges[1::2]):
            views = []                                      # behind each pane between two pockets the wall has a window
            for g0, g1, at in runs(car):
                views += [round_rect(q + 0.085, low + 0.055, r - 0.085, high - 0.055, 0.07, 3) for q, r in zip(at, at[1:]) if c < q + 0.1 and r - 0.1 < d]
            v, f = cut([(c, low), (d, low), (d, high), (c, high)], views)
            for z, paint, way in ((inner, wall, -s), (inner + 0.02, post, s)):
                kit.add("lit", np.c_[v, np.full(len(v), s * z)], [tuple(t)[::way] for t in f], paint)
            for y0, y1 in ((floor, low), (high, top)):
                lit([[(c, y, s * inner), (d, y, s * inner)] for y in (y0, y1)], wall, (0, 0, -s))
        for d in doors:
            y1 = OPENING_Y[1]
            for e in (-1, 1):
                lit([[(d + e * OPENING, y, s * z) for z in (inner, HALF_M - 0.10)] for y in (floor - 0.01, y1)], wall, (-e, 0, 0))
                q = d + e * (OPENING + 0.16)
                if a < q < b:                               # the screen beside a door, blue at its edge
                    box(kit, "lit", q - 0.015, q + 0.015, floor, 1.95, s * 0.62, s * inner, shell, 0)
                    rod(kit, "lit", (q, floor, s * 0.60), (q, 3.2, s * 0.60), 0.019, blue, 8)
            lit([[(d - OPENING, y1, s * z), (d + OPENING, y1, s * z)] for z in (inner, HALF_M - 0.10)], wall, (0, -1, 0))
            lit([[(d - OPENING, y, s * inner), (d + OPENING, y, s * inner)] for y in (y1, top)], yellow, (0, 0, -s))
        box(kit, "lamp", a + 0.1, b - 0.1, lamps, lamps + 0.035, s * 0.50, s * 0.62, wall, 0)
        box(kit, "lit", a, b, 3.13, top, s * 0.80, s * 0.92, blue, 0)
    lit([[(x, top, -inner), (x, top, inner)] for x in (a, b)], ceiling, (0, -1, 0))
    lit([[(x, floor, -inner), (x, floor, inner)] for x in (a, b)], ground, (0, 1, 0))
    for x, e in ((a, 1), (b, -1)):
        lit([[(x, y, z) for z in (-inner, inner)] for y in (floor, top)], wall, (e, 0, 0))
        box(kit, "lit", min(x, x + e * 0.02), max(x, x + e * 0.02), floor, 3.1, -0.36, 0.36, blue.but(colour="#3c4f66"), 0)
    # Seats in rows of two and two, their backs with a hoop at the aisle.
    for d0, d1 in zip(doors, doors[1:]):
        row = np.arange(d0 + OPENING + 0.36, d1 - OPENING - 0.55, 0.81)
        for i, x in enumerate(row):
            way = 1 if i < len(row) / 2 else -1
            for z in (-1.17, -0.69, 0.69, 1.17):
                back = x + (0.0 if way > 0 else 0.45)
                shape = rounded([(z - 0.21, floor + 0.42), (z + 0.21, floor + 0.42), (z + 0.20, floor + 0.92), (z + 0.13, floor + 1.12), (z - 0.13, floor + 1.12), (z - 0.20, floor + 0.92)], 0.05, 1)
                lean = lambda u, v, h, back=back, way=way: np.stack([back - way * (0.05 + 0.10 * (v - floor - 0.42)) + way * h, v, u], -1)
                plate(kit, "lit", shape, 0.055, lean, seat, edge=0.0, back=True)
                box(kit, "lit", min(back, back + way * 0.44), max(back, back + way * 0.44), floor + 0.36, floor + 0.46, z - 0.21, z + 0.21, seat, 0)
            for s in (-1, 1):
                q = x + (0.0 if way > 0 else 0.45) - way * 0.10
                tube(kit, "lit", [(q, floor + 0.72, s * 0.46), (q, floor + 1.14, s * 0.45), (q, floor + 1.18, s * 0.56)], 0.018, blue, 5, 2)
                box(kit, "lit", q - 0.05, q + 0.05, floor, floor + 0.36, s * 0.72, s * 1.14, shell, 0)
                box(kit, "lit", q - way * 0.035 - 0.012, q - way * 0.035 + 0.012, floor + 0.36, floor + 1.04, s * 0.50, s * 1.36, shell, 0)
