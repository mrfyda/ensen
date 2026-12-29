"""A two-axled bogie: a swan-necked frame hung from its axle boxes on rubber springs, with the body on air springs between.

Its shapes were read off a side view of a 3500's motor bogie (trainlogistic.com, CP3500bogie.jpg), scaled by its axle gap;
what lies behind the frame is ASSUMED as such bogies have it.
"""
import numpy as np

from .kit import box, lathe, plate, rod, rounded, tube


def wheelset(kit, mesh, x, r, gauge, paint, tread, disc=None, sides=48):
    """Two wheels on their axle. `disc` is the paint of brake discs on it, for axles that have them there."""
    face = gauge / 2 + 0.001                               # the backs of the flanges stand 1590 mm apart on a gauge of 1668
    for s in (-1, 1):
        profile = [(0.10, -0.05), (0.13, -0.03), (0.16, 0.0), (r * 0.55, 0.028), (r - 0.075, 0.012), (r - 0.065, 0.0), (r - 0.012, 0.0)]
        o, a = np.array([x, r, s * (face + 0.10)]), np.array([0, 0, float(s)])
        lathe(kit, mesh, o, -a, [(0, -0.075), (0.085, -0.075), (0.095, -0.06), (0.10, 0.0), (0.16, 0.012), (r * 0.55, 0.045), (r - 0.09, 0.022), (r - 0.075, 0.0), (r - 0.016, 0.0)], paint, sides)
        lathe(kit, mesh, o, -a, [(r - 0.016, 0.0), (r - 0.004, 0.012), (r + 0.001, 0.10), (r + 0.012, 0.108), (r + 0.027, 0.118), (r + 0.029, 0.128), (r + 0.018, 0.138), (r - 0.05, 0.14)], tread, sides)
        lathe(kit, mesh, o, -a, [(r - 0.05, 0.14), (r - 0.09, 0.12), (0.16, 0.10), (0.10, 0.14), (0.09, 0.14)], paint, sides)
    rod(kit, mesh, (x, r, -face), (x, r, face), 0.085, paint, 16)
    if disc:
        for z in (-0.32, 0.32):
            rod(kit, mesh, (x, r, z - 0.06), (x, r, z + 0.06), r - 0.12, disc, 28, edge=0.006)
            rod(kit, mesh, (x, r, z - 0.10), (x, r, z + 0.10), 0.13, paint, 16)


def bogie(kit, mesh, at, gap, r, gauge, p, inward, driven, lift=0.0):
    """`at` is its middle, `inward` the way to the middle of the car, `p` the paints: frame, wheel, tread, rubber, steel, iron."""
    F, z0 = p["frame"], 1.06
    half = gap / 2
    lo = r - 0.46 + lift                                   # smaller wheels carry the frame a little lower
    Y = lambda y: y + lo
    for s in (-1, 1):
        put = lambda x, y, h: np.stack([at + x, Y(y), s * (z0 + h)], -1)
        P = lambda x, y, h: (at + x, Y(y), s * (z0 + h))
        # The side frame: a deep channel in the middle, necks that rise over the axle boxes.
        top = [(-half - 0.33, 0.90), (-half + 0.02, 0.915), (-0.86, 0.905), (-0.68, 0.80), (-0.56, 0.62), (-0.44, 0.565), (0.44, 0.565), (0.56, 0.62), (0.68, 0.80), (0.86, 0.905), (half - 0.02, 0.915), (half + 0.33, 0.90)]
        foot = [(half + 0.33, 0.755), (half - 0.18, 0.735), (half - 0.31, 0.68), (0.80, 0.56), (0.70, 0.36), (0.58, 0.295), (-0.58, 0.295), (-0.70, 0.36), (-0.80, 0.56), (-half + 0.31, 0.68), (-half + 0.18, 0.735), (-half - 0.33, 0.755)]
        shape = rounded((top + foot)[::-1], [0.02] + [0.10] * 10 + [0.02, 0.02] + [0.08] * 10 + [0.02], 3)
        plate(kit, mesh, shape, 0.16, put, F, edge=0.014, back=True)
        flange = 0.018                                      # its top and bottom plates stand out past the web
        rim = [(x, y) for x, y in rounded(top, 0.10, 3)]
        for path, w in ((rim, flange), ([(x, y) for x, y in rounded(foot, 0.08, 3)], flange)):
            path = np.array(path)
            outer = np.concatenate([[(at + x, Y(y) + e, s * (z0 + h)) for x, y in path] for e, h in ((0.0, 0.155), (0.0, 0.185), (-0.016, 0.185), (-0.016, 0.155))])
            n = len(path)
            faces = [(k * n + i, k * n + i + 1, (k + 1) * n + i + 1, (k + 1) * n + i) for k in range(3) for i in range(n - 1)]
            up = s * (path[-1][0] - path[0][0]) > 0
            kit.add(mesh, outer, [f if not up else f[::-1] for f in faces], F, crease=30)

        # The air spring: a bellows between two dishes.
        lathe(kit, mesh, P(0, 0.565, 0.0), (0, 1, 0), [(0, 0), (0.33, 0), (0.34, 0.012), (0.34, 0.03), (0.30, 0.05), (0.27, 0.085)], F, 28)
        lathe(kit, mesh, P(0, 0.65, 0.0), (0, 1, 0), [(0.29, 0.0), (0.355, 0.018), (0.385, 0.06), (0.392, 0.10), (0.385, 0.14), (0.355, 0.182), (0.30, 0.20)], p["rubber"], 32)
        lathe(kit, mesh, P(0, 0.85, 0.0), (0, 1, 0), [(0.30, 0), (0.36, 0.006), (0.36, 0.028), (0.30, 0.04), (0.30, 0.09), (0, 0.09)], F, 28)

        for e in (-1, 1):
            x = e * half
            box_ = lambda *a, **k: box(kit, mesh, *a, **k)
            # The axle box: a casting with its cover, between two rubber springs under the neck.
            body = rounded([(x - 0.30, 0.50), (x - 0.155, 0.36), (x - 0.09, 0.30), (x + 0.09, 0.30), (x + 0.155, 0.36), (x + 0.30, 0.50), (x + 0.30, 0.565), (x + 0.15, 0.59), (x - 0.15, 0.59), (x - 0.30, 0.565)], 0.05, 3)
            plate(kit, mesh, body, 0.15, lambda u, v, h: put(u, v, h + 0.005), F, edge=0.016, back=True)
            lathe(kit, mesh, P(x, 0.46, 0.13), (0, 0, s), [(0.17, 0), (0.17, 0.045), (0.155, 0.06), (0.10, 0.065), (0.095, 0.085), (0.085, 0.095), (0, 0.098)], F, 28)
            for k in range(6):
                t = np.pi / 3 * k + 0.3
                lathe(kit, mesh, P(x + 0.128 * np.cos(t), 0.46 + 0.128 * np.sin(t), 0.19), (0, 0, s), [(0.017, 0), (0.017, 0.014), (0, 0.016)], F, 6)
            for dx in (-0.215, 0.215):
                lathe(kit, mesh, P(x + dx, 0.555, 0.075), (0, 1, 0), [(0.095, 0), (0.095, 0.03), (0.082, 0.045), (0.09, 0.075), (0.078, 0.09), (0.086, 0.12), (0.074, 0.135), (0.08, 0.17), (0.05, 0.19)], p["rubber"], 18)
                lathe(kit, mesh, P(x + dx, 0.72, 0.075), (0, 1, 0), [(0, 0), (0.115, 0), (0.12, 0.01), (0.12, 0.03)], F, 18)
            # Its damper at the outer end, on two lugs.
            d = x + e * 0.31
            rod(kit, mesh, P(d, 0.34, 0.19), P(d, 0.60, 0.19), 0.045, F, 14)
            rod(kit, mesh, P(d, 0.58, 0.19), P(d, 0.82, 0.19), 0.052, F, 14)
            for y in (0.33, 0.825):
                box_(at + d - 0.055, at + d + 0.055, Y(y - 0.022), Y(y + 0.022), s * (z0 + 0.03), s * (z0 + 0.25), paint=F, r=0.01)
            box_(at + min(x + e * 0.12, d), at + max(x + e * 0.12, d), Y(0.33), Y(0.40), s * (z0 + 0.04), s * (z0 + 0.10), paint=F, r=0.012)
            # A stone guard before the wheel, just off the rail.
            if (e > 0) == (inward < 0):
                tube(kit, mesh, [P(x + e * 0.32, 0.74, -0.09), P(x + e * 0.47, 0.60, -0.13), P(x + e * 0.52, 0.34, -0.16)], 0.026, F, 8, 4)
                box_(at + x + e * 0.52 - 0.025, at + x + e * 0.52 + 0.025, 0.045, Y(0.36), s * (gauge / 2 - 0.02), s * (gauge / 2 + 0.09), paint=F, r=0.008)
            # Brake pads on both faces of the wheel, in their caliper.
            cx = x - e * (r + 0.06)
            box_(at + cx - 0.07, at + cx + 0.07, Y(0.36), Y(0.62), s * (gauge / 2 - 0.06), s * (gauge / 2 + 0.16), paint=F, r=0.02)
            rod(kit, mesh, (at + cx - e * 0.05, Y(0.66), s * 0.55), (at + cx - e * 0.05, Y(0.66), s * 0.98), 0.075, F, 14)
            # The hose down to it.
            tube(kit, mesh, [P(x - e * 0.10, 0.93, 0.20), P(x - e * 0.04, 0.78, 0.25), P(x - e * 0.13, 0.62, 0.24), P(x - e * 0.32, 0.55, 0.20)], 0.013, p["rubber"], 6, 4)

        # The rod that pulls the car, thick where its damper is; its brackets on the frame.
        rod(kit, mesh, P(inward * 0.86, 0.515, 0.26), P(inward * 0.34, 0.505, 0.26), 0.066, F, 18)
        rod(kit, mesh, P(inward * 0.36, 0.505, 0.26), P(inward * 0.04, 0.50, 0.26), 0.052, F, 16)
        lathe(kit, mesh, P(inward * 0.36, 0.505, 0.26), (-inward, 0, 0), [(0.06, -0.01), (0.075, 0), (0.075, 0.02), (0.05, 0.026)], F, 16)
        rod(kit, mesh, P(0.0, 0.50, 0.14), P(0.0, 0.50, 0.33), 0.036, p["steel"], 12)
        box(kit, mesh, at - 0.07, at + 0.07, Y(0.42), Y(0.585), s * (z0 + 0.15), s * (z0 + 0.22), F, 0.016)
        # The lever and the link that keep the body from rolling, with an eye at each end.
        lx = -inward * 0.42
        for x, y, q in ((lx, 0.93, 0.040), (lx - inward * 0.06, 0.40, 0.05), (lx + inward * 0.20, 0.44, 0.075)):
            rod(kit, mesh, P(x, y, 0.17), P(x, y, 0.27), q, F, 16)
            rod(kit, mesh, P(x, y, 0.16), P(x, y, 0.285), q * 0.45, p["steel"], 10)
        rod(kit, mesh, P(lx, 0.93, 0.22), P(lx - inward * 0.06, 0.40, 0.22), 0.022, F, 10)
        tube(kit, mesh, [P(lx - inward * 0.06, 0.40, 0.22), P(lx + inward * 0.06, 0.39, 0.22), P(lx + inward * 0.20, 0.44, 0.22)], 0.032, F, 10, 3)
        # The parking brake's cylinder under the frame.
        rod(kit, mesh, P(-0.13, 0.33, 0.20), P(0.24, 0.33, 0.20), 0.062, F, 16)
        box(kit, mesh, at - 0.26, at - 0.12, Y(0.27), Y(0.44), s * (z0 + 0.15), s * (z0 + 0.25), F, 0.02)
        # Pipes along the frame and the cable to the axle's end.
        tube(kit, mesh, [P(-half - 0.2, 0.945, 0.10), P(-0.8, 0.94, 0.10), P(-0.5, 0.66, 0.12), P(0, 0.60, 0.17), P(0.5, 0.66, 0.12), P(0.8, 0.94, 0.10), P(half + 0.2, 0.945, 0.10)], 0.011, p["iron"], 6, 5)
        tube(kit, mesh, [P(half * inward + 0.02, 0.47, 0.24), P(half * inward + 0.10, 0.60, 0.30), P(half * inward - 0.02, 0.84, 0.24), P(half * inward - 0.16, 0.95, 0.16)], 0.010, p["rubber"], 6, 5)

    for e in (-1, 1):
        x = at + e * half
        wheelset(kit, mesh, x, r, gauge, p["wheel"], p["tread"], None if driven else p["iron"])
        if driven:
            # The motor and its gear case, seen between the wheels.
            rod(kit, mesh, (x - e * 0.50, Y(0.52), -0.42), (x - e * 0.50, Y(0.52), 0.42), 0.27, F, 24)
            box(kit, mesh, x - 0.24, x + 0.24, Y(0.26), Y(0.68), 0.46 * e, 0.62 * e, F, 0.06)
    for x in (-0.33, 0.33):
        box(kit, mesh, at + x - 0.10, at + x + 0.10, Y(0.33), Y(0.60), -z0, z0, F, 0.02)
    box(kit, mesh, at - 0.42, at + 0.42, Y(0.60), Y(0.72), -0.62, 0.62, F, 0.02)
