"""The rest of a car: what stands on its roof, its ends, what hangs under it, and the saloon."""
import numpy as np

from lib.kit import box, cut, grid, grown, lathe, plate, rod, round_rect, rounded, tube
from lib.ribs import ribbed
from lib.roof import breaker, insulator, pantograph
from lib.skin import Skin, Surface

from plan import *  # noqa: F403
from running import bogie

ON_ROOF = dict(pan=PAN, insulator=INSULATOR, carbon=CARBON, steel=STEEL, rubber=RUBBER)
ROOF_PITCH, RIBS_FROM = 0.043, 1.28                         # of the roof's ribs, and how far out they begin
CASING = {"motor": 11.0, "trailer": 10.8}                   # the middle of the air conditioning


class Roof(Skin):
    """The roof over (x, metres along its arc from the cant up)."""

    def __init__(self, side):
        super().__init__(side, half)
        d = np.r_[0, np.cumsum(np.hypot(*np.diff(ARCH, axis=0).T))]
        t = np.linspace(0, d[-1], 900)
        z, y = np.interp(t, d, ARCH[:, 0]), np.interp(t, d, ARCH[:, 1])
        k = np.exp(-0.5 * (np.arange(-60, 61) / 20) ** 2)
        soft = lambda q, e: np.convolve(np.r_[2 * q[0] - q[1:61][::-1], q, e], k / k.sum(), "valid")
        self.z, self.y = soft(z, -z[-61:-1][::-1]), soft(y, y[-61:-1][::-1])
        self.along = np.r_[0, np.cumsum(np.hypot(np.diff(self.z), np.diff(self.y)))]
        self.top = self.along[-1]
        self.dz, self.dy = np.gradient(self.z, self.along), np.gradient(self.y, self.along)

    def base(self, u, v):
        return np.stack([u, np.interp(v, self.along, self.y), self.side * np.interp(v, self.along, self.z)], -1)

    def normal(self, u, v):
        u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float))
        dy, dz = np.interp(v, self.along, self.dy), np.interp(v, self.along, self.dz)
        n = np.stack([np.zeros_like(dy), -dz, self.side * dy], -1)
        return n / np.linalg.norm(n, axis=-1, keepdims=True)

    def out(self, z):
        return float(np.interp(-z, -self.z, self.along))


def roof(kit, car):
    length = LENGTH[car]
    for side in (-1, 1):
        skin = Roof(side)
        # Back to under the rubber, which leans with the seam and lies a little further ahead in the middle.
        end = (lambda v: np.interp(np.interp(v, skin.along, skin.y), [3.53, 3.6, 3.90], [21.660, 21.675, 21.740])) if car == "motor" else (lambda v: np.full(np.shape(v), length))
        edge = skin.out(RIBS_FROM)
        vs = np.r_[np.linspace(0.0, edge, 8), edge + 0.010]
        xs = np.linspace(0, 1, 6)
        rows = np.array([[(x * float(end(v)), v) for x in xs] for v in vs])
        deep = np.where(np.arange(9) == 8, -0.003, 0.0)[:, None]      # its last strip goes on under the ribs
        grid(kit, "body", skin.at(rows[..., 0], rows[..., 1], deep), STAINLESS.but(rough=0.42, grime=0.8), flip=side < 0, normals=skin.normal(rows[..., 0], rows[..., 1]), whole=True)
        ribbed(kit, "body", skin, 0.0, end, edge, skin.top, ROOFING, ROOF_PITCH, 0.009, long=6)
        if kit.fine < 0.5:                                 # further off the ribs are one sheet that lies a little higher
            u = np.linspace(0, 1, 6)[None] * float(end(edge))
            lip = skin.at(np.repeat(u, 2, 0), np.repeat([[edge], [edge + 0.003]], 6, 1), np.array([[-0.004], [0.0036]]))
            grid(kit, "body", lip, ROOFING, out=(0, -0.2, side), whole=True)
        curbs(kit, side, ((0.30, 4.78), (9.70, 12.60)) if car == "motor" else ((9.50, 12.40),))
    casing(kit, CASING[car], 1.38, 1.02, (0.83, 0.55), 4.425, (-0.60, 0.60), 2)
    fan(kit, CASING[car] + 0.15, 4.425, 0.37)
    if car == "motor":
        # The cab's own, whose front is one plain slope.
        casing(kit, 21.00, 0.60, 0.545, (0.50, 0.365), 4.245, (-0.43, 0.02), 1, ahead=(0.65, 0.36))
        mushroom(kit, 20.66, 4.24, 0.17)
        aerial(kit)
        horns(kit)
        whole, kit.fine = kit.fine, kit.fine * 0.52
        pantograph(kit, "body", 2.92, on_roof(0.55) + 0.01, CONTACT_WIRE_M, 1, ON_ROOF)
        breaker(kit, "body", 1.10, ROOF_M - 0.02, 0.85, ON_ROOF)
        for z in (-0.62, 0.62):
            insulator(kit, "body", 0.42, z, on_roof(z) - 0.02, on_roof(z) + 0.36, INSULATOR, STEEL, 6, 0.085)
        kit.fine = whole
        tube(kit, "body", [(0.42, on_roof(0.62) + 0.38, -0.62), (0.42, on_roof(0.62) + 0.40, 0), (0.42, on_roof(0.62) + 0.38, 0.62)], 0.013, STEEL, 8, 4)


def curbs(kit, side, runs):
    """A long hood over cables beside each edge of the roof, its ends cut on a slant."""
    dark = POD.but(colour="#75726c", grime=0.8)
    z = np.array([1.330, 1.285, 1.235, 1.030, 0.985])
    up = np.array([-0.01, 0.075, 0.095, 0.115, -0.01])
    for a, b in runs:
        rows = np.array([[(x, on_roof(q) + h, side * q) for x in (a, b)] for q, h in zip(z, up)])
        grid(kit, "body", rows, dark, flip=side < 0, crease=25, whole=True)
        for i, out in ((0, -1), (1, 1)):
            c = rows[:, i]
            fan_ = [(0, k, k + 1) for k in range(1, 4)]
            kit.add("body", c, fan_ if (out > 0) != (side > 0) else [f[::-1] for f in fan_], dark.but(grime=1))


def casing(kit, mid, foot, top, wide, y1, grated, panes, ahead=None):
    """A casing that slopes on all sides, with a grating in either flank and three openings under that. `ahead` is its foot and top ahead, where they differ."""
    ahead, top_ahead = ahead or (foot, top)
    y0 = ROOF_M - 0.02
    paint = POD
    outline = lambda t, e: round_rect(mid - foot + (foot - top) * t, -(wide[0] + (wide[1] - wide[0]) * t), mid + ahead + (top_ahead - ahead) * t, wide[0] + (wide[1] - wide[0]) * t, 0.16 - 0.06 * t + e, 4)
    rows, ts = [], (0.0, 0.33, 0.66, 0.955, 0.985, 1.0)
    for t in ts:
        q = outline(min(t, 0.97), 0)
        if t == 1.0:
            q = grown(q, -0.018)
        y = y0 + (y1 - y0) * t
        low = np.array([on_roof(z) - 0.02 for z in q[:, 1]]) if t == 0 else np.full(len(q), y)
        rows.append(np.c_[q[:, 0], low, q[:, 1]])
    rows = np.array([np.vstack([r, r[:1]]) for r in rows])
    grid(kit, "body", rows, paint, flip=True, crease=36, whole=True)
    cap = rows[-1][:-1]
    v, f = cut(cap[:, [0, 2]][::1])
    pts = np.c_[v[:, 0], np.full(len(v), y1), v[:, 1]]
    n = np.cross(pts[f[0, 1]] - pts[f[0, 0]], pts[f[0, 2]] - pts[f[0, 0]])
    kit.add("body", pts, [tuple(t)[::1 if n[1] > 0 else -1] for t in f], paint)
    grid(kit, "body", np.stack([rows[0] * [1, 1, 1] + [0, 0.012, 0], (rows[0] - [mid, 0, 0]) * [1.012, 1, 1.03] + [mid, 0.0, 0], (rows[0] - [mid, 0, 0]) * [1.012, 1, 1.03] + [mid, -0.03, 0]]), paint.but(grime=1), flip=False, crease=40, whole=True)
    lean = np.array([y1 - y0, wide[0] - wide[1]])
    for s in (-1, 1):
        skin = Flank(s, mid, y0, wide[0], lean)
        a, b = grated
        w = (b - a) / panes
        tall = np.hypot(*lean)
        for k in range(panes):
            x0, x1, v0, v1 = a + k * w + 0.03, a + (k + 1) * w - 0.03, tall * 0.34, tall * 0.88
            skin.panel(kit, "body", round_rect(x0, v0, x1, v1, 0.006, 1), DARK.but(colour="#1b1a18"), h=0.003, step=(3, 3))
            if kit.fine > 0.5:
                for u in np.linspace(x0 + 0.02, x1 - 0.02, 13):
                    skin.sweep(kit, "body", [(u, v0), (u, v1)], [(-0.007, 0.0045), (0.007, 0.0045)], paint.but(grime=1), closed=False)
                for v_ in np.linspace(v0 + 0.02, v1 - 0.02, 7):
                    skin.sweep(kit, "body", [(x0, v_), (x1, v_)], [(-0.006, 0.0055), (0.006, 0.0055)], paint.but(grime=1), closed=False)
            skin.sweep(kit, "body", round_rect(x0, v0, x1, v1, 0.006, 1), [(-0.004, 0.004), (0.0, 0.007), (0.012, 0.006), (0.014, 0.0)], paint, crease=40)
        for u in (a + 0.12, (a + b) / 2, b - 0.12):
            skin.panel(kit, "body", round_rect(u - 0.05, tall * 0.12, u + 0.05, tall * 0.24, 0.006, 1), DARK, h=0.0025, step=(3, 3))
        for u in (a, b):
            skin.sweep(kit, "body", [(u, 0.02), (u, tall * 0.95)], [(-0.004, 0.0022), (0.004, 0.0022)], GAP.but(colour="#3f3e3a"), closed=False)


class Flank(Surface):
    """A leaning side over (x from the middle, how far up it)."""

    def __init__(self, side, mid, y0, z0, lean):
        self.side = self.turn = side
        self.o, self.up = (mid, y0, z0), lean / np.hypot(*lean)

    def base(self, u, v):
        u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float))
        return np.stack([self.o[0] + u, self.o[1] + v * self.up[0], self.side * (self.o[2] - v * self.up[1])], -1)


def fan(kit, x, y, r):
    lathe(kit, "body", (x, y - 0.004, 0), (0, 1, 0), [(r + 0.05, 0.0), (r + 0.045, 0.020), (r, 0.022), (r - 0.01, 0.006)], POD, 32)
    lathe(kit, "body", (x, y + 0.004, 0), (0, 1, 0), [(r, 0), (0, 0.0002)], DARK, 28)
    for q in (0.12, 0.22, 0.31) if kit.fine > 0.5 else ():
        lathe(kit, "body", (x, y + 0.012, 0), (0, 1, 0), [(q + 0.007, 0), (q + 0.007, 0.005), (q - 0.007, 0.005), (q - 0.007, 0)], IRON, 18)
    for t in np.arange(4) * np.pi / 4 if kit.fine > 0.5 else ():
        d = np.array([np.cos(t), 0, np.sin(t)]) * r
        rod(kit, "body", np.array([x, y + 0.014, 0]) - d, np.array([x, y + 0.014, 0]) + d, 0.007, IRON, 4)


def mushroom(kit, x, y, r):
    lathe(kit, "body", (x, y, 0), (0, 1, 0), [(r * 0.90, 0), (r * 0.90, 0.030), (r, 0.036), (r, 0.052), (r * 0.94, 0.072), (r * 0.6, 0.090), (0, 0.093)], POD.but(colour="#77776f"), 22)


def aerial(kit):
    """A whip on a pyramid, left behind the seam."""
    x, z, dark = 21.545, -1.075, Paint("#5d5c57", 0.6, 0.2, 0.7)
    y = on_roof(z)
    foot, head = 0.082, 0.070
    rows = [[(x + a * q, y0, z + b * q) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1), (-1, -1))] for q, y0 in ((foot, y - 0.05), (foot, y + 0.05), (head, y + 0.175), (head - 0.02, y + 0.185), (0.001, y + 0.186))]
    grid(kit, "body", rows, dark, flip=True, crease=30, whole=True)
    rod(kit, "body", (x, y + 0.18, z), (x, y + 0.545, z), 0.036, dark, 10, 0.018)


def horns(kit):
    """The horn under its hood and a short mast, right behind the seam."""
    dark = Paint("#5b5e5e", 0.5, 0.3, 0.7)
    y = on_roof(0.92)
    rows = np.array([[(x, y + h - 0.07 * k * k, 0.92 + 0.14 * k) for k in np.linspace(-1, 1, 7)] for x, h in ((20.48, 0.02), (20.60, 0.17), (20.88, 0.22))])
    grid(kit, "body", rows, dark, out=(0, 1, 0), crease=40, whole=True)
    down = lambda q: q * [1, 0, 1] + [0, y - 0.10, 0]
    for k, out in ((0, (0, 0, -1)), (-1, (0, 0, 1))):
        grid(kit, "body", np.stack([down(rows[:, k]), rows[:, k]]), dark, out=out, whole=True)
    grid(kit, "body", np.stack([down(rows[-1]), rows[-1]]), DARK, out=(1, 0, 0), whole=True)
    grid(kit, "body", np.stack([down(rows[0]), rows[0]]), dark, out=(-1, 0, 0), whole=True)
    lathe(kit, "body", (20.80, y + 0.085, 0.92), (1, 0.05, 0), [(0.045, 0.0), (0.075, 0.07), (0.105, 0.12), (0.098, 0.122), (0.03, 0.06), (0, 0.05)], dark, 16)
    x, z = 20.42, 1.17
    box(kit, "body", x - 0.02, x + 0.02, on_roof(z) - 0.02, on_roof(z) + 0.17, z - 0.02, z + 0.02, dark, 0.005)
    rod(kit, "body", (x - 0.06, on_roof(z) + 0.17, z), (x + 0.10, on_roof(z) + 0.17, z), 0.024, Paint("#a88a50", 0.4, 0.6, 0.5), 8)


def ends(kit, car):
    """The end walls, the black fairing that fills the gap as wide as the cars are, plates that buff, and hoses under them."""
    length = LENGTH[car]
    heights = np.r_[HEM - 0.062, 1.10, 1.25, 1.45, 1.75, 2.05, 2.6, 3.16, CANT]
    rim = [(float(half(y)), y) for y in heights] + [tuple(p) for p in ARCH[2:-1]] + [(0.07, ROOF_M)]
    rim = np.array(rim)
    for x, out in [(0.0, -1)] + ([(length, 1)] if car == "trailer" else []):
        around = np.vstack([rim, rim[::-1] * [-1, 1]])
        ring = lambda dx, less: np.array([(x + out * dx, y + (0 if y < 1.0 else -less * np.clip((y - 2.4) / 1.2, 0, 1)), z * (1 - less / HALF_M)) for z, y in around])
        # A steel rim, then folds of black rubber that go to the coupling plane.
        steel = [ring(-0.03, 0.002), ring(-0.03, -0.0115), ring(0.003, -0.0115), ring(0.006, -0.008), ring(0.006, 0.075)]
        grid(kit, "body", steel, PLAIN.but(grime=1), flip=out > 0, crease=40, whole=True)
        folds = [(0.004, 0.055), (0.05, 0.050), (0.085, 0.066), (0.12, 0.050), (0.19, 0.050), (0.225, 0.066), (0.26, 0.050), (GAP_M, 0.050)]
        grid(kit, "body", [ring(a, b) for a, b in folds], RUBBER.but(colour="#1b1c1d", rough=0.7, grime=0.8), flip=out > 0, crease=20, whole=True)
        grid(kit, "body", [ring(0.02, 0.080), ring(GAP_M, 0.080), ring(GAP_M, 0.050)], RUBBER.but(colour="#121313", grime=0.6), flip=out < 0, crease=20, whole=True)
        q = ring(0.03, 0.078)
        v, f = cut(q[:, [2, 1]])
        wall = np.c_[np.full(len(v), x + out * 0.03), v[:, 1], v[:, 0]]
        way = np.cross(wall[f[0, 1]] - wall[f[0, 0]], wall[f[0, 2]] - wall[f[0, 0]])[0] * out > 0
        kit.add("body", wall, [tuple(t)[::1 if way else -1] for t in f], DARK)
        grid(kit, "body", [[(q, HEM - 0.062, z) for z in (-1.38, 1.38)] for q in (x, x + out * GAP_M)], UNDER, out=(0, -1, 0), whole=True)
        plane = x + out * GAP_M
        for i, z in enumerate((-1.10, -0.95, -0.45, 0.45, 0.95, 1.10)):
            low = 0.46 + 0.12 * (i % 3)
            tube(kit, "body", [(x - out * 0.05, 0.88, z), (x + out * 0.06, 0.80, z), (x + out * 0.18, low + 0.08, z), (plane, low, z)], 0.024 if i % 2 else 0.017, RUBBER.but(grime=0.9), 5, 3)
        rod(kit, "body", (x - out * 0.9, 0.80, 0), (plane, 0.80, 0), 0.080, IRON, 12)


def under(kit, car):
    """The floor, what hangs under it, and the bogies. The long case with folded sides beside the leading bogie is that of 2354; the rest is ASSUMED."""
    length = LENGTH[car]
    b0, b1 = BOGIE_IN, BOGIE_IN + BOGIE_GAP
    last = 22.62 if car == "motor" else length - 0.03
    box(kit, "body", 0.03, last, 0.985, 1.15, -1.40, 1.40, UNDER, 0)
    for z in (-0.95, 0.95):
        box(kit, "body", 0.1, min(last, 22.0) - 0.1, 0.90, 1.0, z - 0.06, z + 0.06, UNDER, 0)
    for b in (b0, b1):
        box(kit, "body", b - 0.40, b + 0.40, 0.93, 1.0, -1.25, 1.25, UNDER, 0.02)
    brown = Paint("#574a3a", 0.8, 0.05, 0.9)
    cases = [(13.35, 17.10, 0.36, 1.33), (9.55, 11.10, 0.45, 1.25), (6.2, 9.2, 0.42, 1.28)] if car == "motor" else [(15.0, 17.2, 0.42, 1.28), (10.4, 13.6, 0.40, 1.30), (5.6, 8.6, 0.45, 1.28)]
    for k, (a, b, low, out) in enumerate(cases):
        box(kit, "body", a, b, low, 0.985, -out, out, brown, 0.015)
        for s in (-1, 1):
            if k == 0 or car == "trailer" and k == 1:      # folded sheet
                n = int((b - a) / 0.15) // (1 if kit.fine > 0.5 else 3)
                xs = np.linspace(a + 0.08, b - 0.08, n)[:, None] + [-0.018, -0.018, 0.018, 0.018]
                zs = np.tile([out - 0.002, out + 0.020, out + 0.020, out - 0.002], n)
                grid(kit, "body", [[(x, y, s * z) for x, z in zip(xs.ravel(), zs)] for y in (low + 0.03, 0.965)], brown, out=(0, 0, s), whole=True)
                continue
            n = max(2, round((b - a) / 0.75))
            for i in range(n):
                x0, x1 = a + (b - a) * i / n + 0.03, a + (b - a) * (i + 1) / n - 0.03
                box(kit, "body", x0, x1, low + 0.04, 0.955, s * out, s * (out + 0.018), brown.but(colour="#5f5241"), 0.006)
                if i % 2:
                    for y in np.arange(low + 0.10, 0.88, 0.075):
                        box(kit, "body", x0 + 0.05, x1 - 0.05, y, y + 0.036, s * (out + 0.016), s * (out + 0.032), brown.but(colour="#3a3128"), 0)
    for x, r, w in ((12.25, 0.27, 0.62), (11.75, 0.20, 0.62)) if car == "motor" else ((14.35, 0.24, 0.6), (9.6, 0.24, 0.6)):
        for s in (-1, 1):                                  # air tanks across
            rod(kit, "body", (x, 0.68, s * (1.22 - w)), (x, 0.68, s * 1.22), r, brown, 16, edge=0.06)
            for q in (0.55,):
                z = s * (1.22 - w * q)
                lathe(kit, "body", (x, 0.68, z - 0.02), (0, 0, 1), [(r + 0.004, 0), (r + 0.012, 0.004), (r + 0.012, 0.036), (r + 0.004, 0.04)], IRON, 20)
    for z in (-1.30, 1.30):
        tube(kit, "body", [(b0 + 2.2, 0.93, z), (b1 - 2.2, 0.93, z)], 0.018, IRON, 5, 0)
    if car == "motor":
        # Boxes that hang low before the first wheels, with their cable.
        for s in (-1, 1):
            box(kit, "body", 22.26, 22.60, 0.70, 0.835, s * 0.86, s * 1.10, BOGIE, 0.02)
            box(kit, "body", 22.28, 22.58, 0.60, 0.70, s * 0.90, s * 1.06, BOGIE.but(colour="#7a6248"), 0.03)
            rod(kit, "body", (22.43, 0.83, s * 0.98), (22.43, 0.95, s * 0.98), 0.03, BOGIE, 8)
            tube(kit, "body", [(22.30, 0.62, s * 1.0), (22.22, 0.42, s * 1.0), (22.05, 0.30, s * 0.98), (21.92, 0.36, s * 0.95)], 0.013, Paint("#6d6457", 0.6, 0.1, 0.8), 6, 4)
    for i, b in enumerate((b0, b1)):
        bogie(kit, "body", b, car, 1 if i == 0 else -1, car == "motor" and i == 1)


LAMP_SCALE = 5                                             # what stands inside has, instead of its dirt, how high the lamps over it are: metres in this many


def saloon(kit, car):
    """One long room under two rows of lamps, as windows and open doors show it. Its colours are off photographs of 2391 of 2025, and of 2365 with its doors open."""
    lamps, floor, top, inner = 3.225, 1.178, 3.345, 1.335
    a, b = 0.10, (20.55 if car == "motor" else LENGTH[car] - 0.10)
    L = lamps / LAMP_SCALE
    wall, ceiling, ground, seat, shell, blue, red, steel = (Paint(c, grime=L) for c in ("#d2c39a", "#c9c2ae", "#76827e", "#6f3348", "#8b8f94", "#2c4d84", "#b3202a", "#a9a89f"))
    post = Paint("#35332f", grime=L)                        # the backs of its walls, seen from outside
    lit = lambda rows, paint, out: grid(kit, "lit", rows, paint, out=out, whole=True)
    low, high = 2.02, 3.07
    edges = [a, *(d + e * 0.70 for d in DOORS for e in (-1, 1)), b]
    for s in (-1, 1):
        for c, d in zip(edges[::2], edges[1::2]):
            views = [round_rect(x - 0.392, 2.090, x + 0.392, 2.998, 0.06, 3) for x in WINDOWS[car] if c < x - 0.44 and x + 0.44 < d]
            v, f = cut([(c, low), (d, low), (d, high), (c, high)], views)
            for z, paint, way in ((inner, wall, -s), (inner + 0.02, post, s)):
                kit.add("lit", np.c_[v, np.full(len(v), s * z)], [tuple(t)[::way] for t in f], paint)
            for y0, y1 in ((floor, low), (high, top)):
                lit([[(c, y, s * inner), (d, y, s * inner)] for y in (y0, y1)], wall, (0, 0, -s))
        for d in DOORS:
            y1 = OPENING_Y[1] + 0.02
            for e in (-1, 1):
                lit([[(d + e * 0.70, y, s * z) for z in (inner, 1.372)] for y in (floor, y1)], steel, (-e, 0, 0))
                box(kit, "lit", d + e * 0.76, d + e * 0.79, floor, 2.05, s * 0.50, s * inner, blue, 0)
                rod(kit, "lit", (d + e * 0.775, floor, s * 0.48), (d + e * 0.775, 3.3, s * 0.48), 0.018, steel, 8)
                tube(kit, "lit", [(d + e * 0.775, 2.05, s * 0.55), (d + e * 0.775, 2.30, s * 0.56), (d + e * 0.775, 2.36, s * 0.70), (d + e * 0.775, 2.30, s * 0.84), (d + e * 0.775, 2.05, s * 0.85)], 0.018, red, 6, 2)
            lit([[(d - 0.70, y1, s * z), (d + 0.70, y1, s * z)] for z in (inner, 1.372)], wall, (0, -1, 0))
            lit([[(d - 0.70, y, s * inner), (d + 0.70, y, s * inner)] for y in (y1, top)], red, (0, 0, -s))
            lit([[(d - 0.70, floor, s * z), (d + 0.70, floor, s * z)] for z in (inner - 0.01, 1.385)], ground, (0, 1, 0))
            box(kit, "lit", d - 0.70, d + 0.70, floor, floor + 0.004, s * 1.27, s * 1.38, Paint("#b9a21f", grime=L), 0)
        box(kit, "lamp", a + 0.1, b - 0.1, lamps, lamps + 0.04, s * 0.53, s * 0.67, wall, 0)
    lit([[(x, top, -inner), (x, top, inner)] for x in (a, b)], ceiling, (0, -1, 0))
    lit([[(x, floor, -inner), (x, floor, inner)] for x in (a, b)], ground, (0, 1, 0))
    for x, e in ((a, 1), (b, -1)):
        lit([[(x, y, z) for z in (-inner, inner)] for y in (floor, top)], blue, (e, 0, 0))
        box(kit, "lit", min(x, x + e * 0.02), max(x, x + e * 0.02), floor, 3.1, -0.48, 0.48, steel, 0)
    # Seats of two and two, back to back in bays, with a hoop at the aisle.
    for c, d in zip(edges[::2], edges[1::2]):
        n = max(1, int((d - c - 0.25) / 0.86))
        for i in range(n):
            x, way = c + (d - c - n * 0.86) / 2 + 0.86 * i + 0.20, 1 if i % 2 else -1
            back = x + (0.0 if way > 0 else 0.45)
            for z in (-1.10, -0.65, 0.65, 1.10):
                shape = rounded([(z - 0.205, floor + 0.42), (z + 0.205, floor + 0.42), (z + 0.20, floor + 0.98), (z + 0.13, floor + 1.16), (z - 0.13, floor + 1.16), (z - 0.20, floor + 0.98)], 0.05, 1)
                lean = lambda u, v, h, back=back, way=way: np.stack([back - way * (0.05 + 0.10 * (v - floor - 0.42)) + way * h, v, u], -1)
                plate(kit, "lit", shape, 0.055, lean, seat, edge=0.0, back=True)
                box(kit, "lit", min(back, back + way * 0.44), max(back, back + way * 0.44), floor + 0.36, floor + 0.46, z - 0.205, z + 0.205, seat, 0)
                box(kit, "lit", back + way * 0.10, back + way * 0.30, floor, floor + 0.36, z - 0.05, z + 0.05, shell, 0)
            for s in (-1, 1):
                q = back - way * 0.12
                tube(kit, "lit", [(q, floor + 0.75, s * 0.42), (q, floor + 1.16, s * 0.41), (q, floor + 1.20, s * 0.51)], 0.018, red, 4, 0)
