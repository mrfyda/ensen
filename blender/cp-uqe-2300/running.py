"""The bogies: the motor cars' stand on coil springs on either side of the axle boxes (2305 square on at Entroncamento, 2370 at Santa Apolónia), the
trailers' on rubber round them, each box led by two links (trainlogistic.com, CP2300bogie). Both carry the car on air. What lies behind the
frame is ASSUMED."""
import numpy as np

from lib.kit import box, lathe, plate, rod, rounded, tube

from plan import *  # noqa: F403

BELLOWS = Paint("#4d443b", 0.8, 0, 0.9)
HOSE = Paint("#6d6457", 0.6, 0.1, 0.8)


def coil(kit, mesh, x, z, y0, y1, r, bar, turns, paint):
    n = max(5, round(11 * kit.fine))
    t = np.linspace(0, turns * 2 * np.pi, int(turns * n) + 1)
    tube(kit, mesh, np.c_[x + r * np.cos(t), y0 + (y1 - y0) * t / t[-1], z + r * np.sin(t)], bar, paint, 4, 0)


def damper(kit, mesh, P, x, h, y0, y1, r):
    mid = y0 + (y1 - y0) * 0.45
    rod(kit, mesh, P(x, y0, h), P(x, mid + 0.02, h), r * 0.86, BOGIE, 16)
    rod(kit, mesh, P(x, mid, h), P(x, y1, h), r, BOGIE, 16)
    for y in (y0 - 0.02, y1 + 0.02):
        rod(kit, mesh, P(x, y, h - 0.07), P(x, y, h + 0.045), r * 0.62, IRON, 8)


def wheels(kit, mesh, x, r, discs):
    """Two wheels on their axle, with brake discs on it where a car has them."""
    face = GAUGE_M / 2 + 0.001                             # the backs of the flanges stand 1590 mm apart on a gauge of 1668
    for s in (-1, 1):
        o, a = np.array([x, r, s * (face + 0.10)]), np.array([0, 0, -float(s)])
        lathe(kit, mesh, o, a, [(0, -0.05), (0.095, -0.05), (r * 0.5, 0.045), (r - 0.075, 0.0), (r - 0.004, 0.0)], WHEEL, 52, crease=50)
        lathe(kit, mesh, o, a, [(r - 0.004, 0.0), (r + 0.001, 0.102), (r + 0.027, 0.118), (r + 0.020, 0.137)], TREAD, 52, crease=50)
        lathe(kit, mesh, o, a, [(r + 0.020, 0.137), (r - 0.09, 0.12), (0.09, 0.12)], WHEEL, 36)
    rod(kit, mesh, (x, r, -face), (x, r, face), 0.085, WHEEL, 14)
    if discs:
        for z in (-0.32, 0.32):
            rod(kit, mesh, (x, r, z - 0.06), (x, r, z + 0.06), r - 0.12, IRON, 30)


def bogie(kit, mesh, at, car, inward, guard):
    """`at` is its middle, `inward` the way to the middle of the car; `guard` whether its outer end is that of the train."""
    whole, z0, driven = kit.fine, 1.04, car == "motor"
    kit.fine *= 0.5
    gap, r, near = AXLE_GAP[car], WHEEL_R[car], whole > 0.5
    h2 = gap / 2
    for s in (-1, 1):
        P = lambda x, y, h: (at + x, y, s * (z0 + h))
        put = lambda x, y, h: np.stack([at + x, y, s * (z0 + h)], -1)
        side_ = lambda path, h, thick, paint=BOGIE, edge=0.008: plate(kit, mesh, path if s > 0 else path[::-1], thick, lambda u, v, w: put(u, v, w + h), paint, edge=edge, back=True)
        box_ = lambda x0, x1, y0, y1, h0, h1, paint=BOGIE, q=0.01: box(kit, mesh, at + min(x0, x1), at + max(x0, x1), y0, y1, s * (z0 + h0), s * (z0 + h1), paint, q if y1 - y0 > 0.12 else 0)
        if driven:
            top = [(-h2 - 0.92, 0.835), (-h2 - 0.30, 0.858), (-h2 + 0.36, 0.858), (-h2 + 0.56, 0.80), (-h2 + 0.84, 0.555), (0, 0.548), (h2 - 0.84, 0.555), (h2 - 0.56, 0.80), (h2 - 0.36, 0.858), (h2 + 0.30, 0.858), (h2 + 0.92, 0.835)]
            low = [(h2 + 0.92, 0.70), (h2 + 0.60, 0.655), (h2 - 0.46, 0.655), (h2 - 0.53, 0.58), (h2 - 0.66, 0.40), (h2 - 0.80, 0.335), (0, 0.325), (-h2 + 0.80, 0.335), (-h2 + 0.66, 0.40), (-h2 + 0.53, 0.58), (-h2 + 0.46, 0.655), (-h2 - 0.60, 0.655), (-h2 - 0.92, 0.70)]
        else:
            top = [(-1.50, 0.835), (-1.0, 0.845), (-0.90, 0.843), (-0.50, 0.632), (-0.40, 0.628), (0.40, 0.628), (0.50, 0.632), (0.90, 0.848), (1.0, 0.852), (1.50, 0.845)]
            low = [(1.50, 0.70), (1.16, 0.690), (1.02, 0.660), (0.90, 0.60), (0.83, 0.48), (0.815, 0.375), (0.60, 0.365), (0.0, 0.348), (-0.60, 0.362), (-0.775, 0.368), (-0.79, 0.48), (-0.87, 0.60), (-1.0, 0.655), (-1.16, 0.680), (-1.50, 0.69)]
        side_(rounded((top + low)[::-1], 0.05, 2), 0.0, 0.16, edge=0.012)
        if near:                                            # the edge of its top plate stands out past the web
            path = np.array(rounded(top, 0.05, 2))[1:-1]
            ring = np.concatenate([[P(x, y + e, h) for x, y in path] for e, h in ((0.0, 0.155), (0.0, 0.184), (-0.016, 0.184), (-0.016, 0.155))])
            n = len(path)
            faces = [(k * n + i, k * n + i + 1, (k + 1) * n + i + 1, (k + 1) * n + i) for k in range(3) for i in range(n - 1)]
            kit.add(mesh, ring, [f[::-1] if s > 0 else f for f in faces], BOGIE, crease=30)
        # The air spring between frame and car.
        foot = 0.55 if driven else 0.628
        lathe(kit, mesh, P(0, foot, -0.01), (0, 1, 0), [(0.0, 0), (0.17, 0), (0.17, 0.055), (0.0, 0.055)], BOGIE, 16)
        lathe(kit, mesh, P(0, foot + 0.05, -0.01), (0, 1, 0), [(0.16, 0.0), (0.27, 0.016), (0.345, 0.06), (0.372, 0.12), (0.360, 0.18), (0.30, 0.225), (0.0, 0.23)], BELLOWS, 26)
        lathe(kit, mesh, P(0, foot + 0.27, -0.01), (0, 1, 0), [(0.0, 0), (0.38, 0), (0.385, 0.03), (0.0, 0.03)], BOGIE, 22)
        # The big damper beside it, in a shoe on the frame, up to a bracket on the car.
        d = 0.335 if driven else 0.45
        damper(kit, mesh, P, d, 0.235, 0.37, 0.80, 0.050)
        box_(d - 0.075, d + 0.075, 0.285, 0.365, 0.14, 0.31, q=0)
        box_(d - 0.12, d + 0.05, 0.815, 0.90, 0.10, 0.27)
        for e in (-1, 1):
            x = e * h2
            cap = [(0.0, 0.0), (0.118, 0.0), (0.118, 0.085), (0.105, 0.10), (0.0, 0.102)]
            if driven:
                for dx in (-0.335, 0.335):                  # a coil between a seat on the box's arm and one under the frame
                    coil(kit, mesh, at + x + dx, s * (z0 + 0.09), 0.335, 0.625, 0.098, 0.026, 3.3, BOGIE)
                    lathe(kit, mesh, P(x + dx, 0.622, 0.09), (0, 1, 0), [(0, 0), (0.13, 0), (0.135, 0.02), (0.10, 0.045), (0, 0.045)], BOGIE, 14)
                    lathe(kit, mesh, P(x + dx, 0.298, 0.09), (0, 1, 0), [(0, 0), (0.12, 0), (0.135, 0.018), (0.09, 0.036), (0, 0.036)], BOGIE, 14)
                arm = [(x - 0.47, 0.265), (x + 0.47, 0.265), (x + 0.47, 0.325), (x + 0.22, 0.335), (x + 0.165, 0.45), (x + 0.12, 0.585), (x - 0.12, 0.585), (x - 0.165, 0.45), (x - 0.22, 0.335), (x - 0.47, 0.325)]
                side_(rounded(arm, 0.03, 2), 0.03, 0.10)
                lathe(kit, mesh, P(x, r - 0.012, 0.10), (0, 0, s), cap, BOGIE, 22, crease=50)
                damper(kit, mesh, P, x - e * 0.225, 0.20, 0.37, 0.70, 0.040)
                box_(x + e * 0.60, x + e * 0.84, 0.56, 0.665, 0.02, 0.12)
            else:
                horn = [(x - 0.13, 0.665), (x - 0.115, 0.43), (x - 0.10, 0.32), (x + 0.10, 0.32), (x + 0.115, 0.43), (x + 0.13, 0.665)]
                side_(rounded(horn, 0.03, 2), 0.02, 0.10)
                lathe(kit, mesh, P(x, 0.655, 0.07), (0, 1, 0), [(0.15, 0), (0.17, 0.02), (0.165, 0.07), (0, 0.07)], BELLOWS, 16)
                lathe(kit, mesh, P(x, r, 0.10), (0, 0, s), cap, BOGIE, 22, crease=50)
                damper(kit, mesh, P, x, 0.215, 0.545, 0.800, 0.036)
                box_(x - 0.075, x + 0.075, 0.815, 0.835, 0.14, 0.27, q=0.004)
                # Two links that lead the box, the lower from its inner side, the upper from its outer one.
                k = -e
                web = [(x + k * 0.02, 0.50), (x + k * 0.23, 0.36), (x + k * 0.23, 0.29), (x + k * 0.11, 0.29), (x - k * 0.02, 0.36)]
                side_(rounded(web if k > 0 else web[::-1], 0.012, 2), 0.045, 0.07)
                box_(x + k * 0.21, x + k * 0.58, 0.313, 0.345, 0.075, 0.12)
                box_(x + k * 0.55, x + k * 0.69, 0.285, 0.372, 0.03, 0.19)
                box_(x + k * 0.10, x + k * 0.26, 0.585, 0.612, 0.075, 0.12)
                box_(x + k * 0.23, x + k * 0.38, 0.535, 0.640, 0.03, 0.19)
                lug = [(x - k * 0.08, 0.40), (x - k * 0.18, 0.49), (x - k * 0.225, 0.56), (x - k * 0.205, 0.625), (x - k * 0.135, 0.625), (x - k * 0.115, 0.56), (x - k * 0.05, 0.50)]
                side_(rounded(lug if k < 0 else lug[::-1], 0.012, 2), 0.05, 0.05)
                lathe(kit, mesh, P(x - k * 0.17, 0.59, 0.095), (0, 0, s), [(0.042, 0), (0.042, 0.02), (0, 0.022)], BOGIE, 12)
            for k in range(4 if near else 0):               # bolts round the cap
                t = np.pi / 2 * k + 0.4
                box_(x + 0.088 * np.cos(t) - 0.010, x + 0.088 * np.cos(t) + 0.010, r - 0.012 * driven + 0.088 * np.sin(t) - 0.010, r - 0.012 * driven + 0.088 * np.sin(t) + 0.010, 0.195, 0.210, q=0)
            # Brake pads or blocks inside the wheel, and a stone guard before the first one of a train.
            q = x - e * (r + 0.085)
            box_(q - 0.045, q + 0.045, 0.30, 0.68, GAUGE_M / 2 - 0.02 - z0, GAUGE_M / 2 + 0.12 - z0, q=0.012)
            if guard and e == -inward:
                w = x + e * 0.80
                box_(w - 0.085, w + 0.085, 0.195, 0.70, -0.16, -0.03, q=0.008)
                box_(w - 0.05, w + 0.05, 0.075, 0.24, -0.19, -0.10, q=0.006)
        if near:
            # Pipes along the frame, and the cable down to the end of an axle.
            lift = 0.022
            path = [(x, y + lift) for x, y in top[1:-1]]
            tube(kit, mesh, [P(x, y, 0.07) for x, y in path], 0.012, HOSE, 5, 0)
            k = -inward * h2
            tube(kit, mesh, [P(k + inward * 0.44, 0.95, 0.20), P(k + inward * 0.46, 0.78, 0.25), P(k + inward * 0.43, 0.50, 0.26), P(k + inward * 0.34, 0.30, 0.27), P(k + inward * 0.18, 0.29, 0.26), P(k + inward * 0.02, r - 0.02, 0.215)], 0.013, HOSE, 5, 4)
            tube(kit, mesh, [P(-inward * 0.42, 0.90, 0.20), P(-inward * 0.42, 0.36, 0.20)], 0.020, BOGIE, 7, 0)
            for y in (0.36, 0.86):
                rod(kit, mesh, P(-inward * 0.42, y, 0.12), P(-inward * 0.42, y, 0.245), 0.034, IRON, 10)
    for e in (-1, 1):
        x = at + e * h2
        wheels(kit, mesh, x, r, not driven)
        if driven:
            rod(kit, mesh, (x - e * 0.52, 0.50, -0.42), (x - e * 0.52, 0.50, 0.42), 0.28, BOGIE, 20)
            box(kit, mesh, x - 0.26, x + 0.26, 0.24, 0.74, 0.46 * e, 0.62 * e, BOGIE, 0.06)
    for x in (-0.36, 0.36):
        box(kit, mesh, at + x - 0.09, at + x + 0.09, 0.36, 0.54, -z0, z0, BOGIE, 0.02)
    box(kit, mesh, at - 0.45, at + 0.45, 0.58, 0.80, -0.62, 0.62, BOGIE, 0.02)
    kit.fine = whole
