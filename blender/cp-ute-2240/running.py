"""The bogies of the 2240, off a picture of the motor car's square on (2286): a straight box frame on rubber cones beside the axle boxes, and
the car on two pairs of coil springs that stand on planks hung from the frame by links. The driving trailers have the same with shorter arms
(2253). What lies behind the frame is ASSUMED."""
import numpy as np

from lib.bogie import wheelset
from lib.kit import box, lathe, plate, rod, rounded, tube

from plan import *  # noqa: F403


def coil(kit, mesh, x, z, y0, y1, r, bar, turns, paint):
    n = max(5, round(9 * kit.fine))
    t = np.linspace(0, turns * 2 * np.pi, int(turns * n) + 1)
    tube(kit, mesh, np.c_[x + r * np.cos(t), y0 + (y1 - y0) * t / t[-1], z + r * np.sin(t)], bar, paint, 5, 0)


def bogie(kit, mesh, at, gap, r, inward, driven):
    whole, z0, half_ = kit.fine, 1.03, gap / 2
    kit.fine *= 0.75
    F, near = BOGIE, whole > 0.5
    up = r - 0.46                                           # its parts by the axle go by the size of the wheel
    out = half_ + 0.70
    for s in (-1, 1):
        P = lambda x, y, h: (at + x, y, s * (z0 + h))
        put = lambda x, y, h: np.stack([at + x, y, s * (z0 + h)], -1)
        frame = [(-out, 0.735), (-out + 0.1, 0.72), (-0.62, 0.715), (-0.50, 0.70), (0.50, 0.70), (0.62, 0.715), (out - 0.1, 0.72), (out, 0.735), (out, 0.90), (out - 0.35, 0.93), (-out + 0.35, 0.93), (-out, 0.90)]
        plate(kit, mesh, rounded(frame, 0.02, 2), 0.17, put, F, edge=0.010, back=True)
        for y in (0.712, 0.928) if near else ():           # its flanges
            box(kit, mesh, at - out + 0.12, at + out - 0.12, y - 0.008, y + 0.008, s * (z0 + 0.15), s * (z0 + 0.19), F, 0)
        for e in (-1, 1):
            x = e * half_
            box_ = lambda *a, **k: box(kit, mesh, *a, **k)
            for dx in (-0.255, 0.265):                      # a column, its flange, and the cone of rubber under it
                lathe(kit, mesh, P(x + dx, 0.575 + up, 0.085), (0, 1, 0), [(0.10, 0), (0.12, 0.004), (0.12, 0.028), (0.092, 0.034), (0.092, 0.17 - up)], F, 14)
                lathe(kit, mesh, P(x + dx, 0.475 + up, 0.085), (0, 1, 0), [(0.045, 0), (0.078, 0.03), (0.088, 0.07), (0.088, 0.10)], p_rubber, 12)
            arm = [(x - 0.35, 0.385 + up), (x + 0.35, 0.385 + up), (x + 0.35, 0.47 + up), (x + 0.17, 0.475 + up), (x + 0.13, 0.53 + up), (x - 0.13, 0.53 + up), (x - 0.17, 0.475 + up), (x - 0.35, 0.47 + up)]
            plate(kit, mesh, rounded(arm, 0.02, 2), 0.13, lambda u, v, h: put(u, v, h + 0.03), F, edge=0.010, back=True)
            lathe(kit, mesh, P(x, r, 0.10), (0, 0, s), [(0.155, 0), (0.155, 0.075), (0.135, 0.09), (0.09, 0.092), (0.085, 0.112), (0.075, 0.12), (0, 0.122)], F, 18)
            if near:
                for k in range(5):
                    t = 2 * np.pi / 5 * k + 0.4
                    lathe(kit, mesh, P(x + 0.118 * np.cos(t), r + 0.118 * np.sin(t), 0.188), (0, 0, s), [(0.017, 0), (0.017, 0.013), (0, 0.014)], F, 6)
                # The hoop that keeps the box from dropping.
                tube(kit, mesh, [P(x - 0.062, 0.60 + up, 0.20), P(x - 0.050, 0.78, 0.20), P(x - 0.028, 0.815, 0.20), P(x + 0.028, 0.815, 0.20), P(x + 0.050, 0.78, 0.20), P(x + 0.062, 0.60 + up, 0.20)], 0.017, F, 5, 0)
            # At its outer end the yoke of the rod that guides the axle.
            c = x + e * 0.60
            lathe(kit, mesh, P(c, 0.51 + up * 0.5, 0.04), (0, 0, s), [(0, 0), (0.115, 0), (0.115, 0.10), (0.085, 0.10), (0.080, 0.07), (0.035, 0.07), (0.035, 0.12), (0, 0.12)], F, 16)
            box_(at + min(c, c - e * 0.27), at + max(c, c - e * 0.27), 0.575 + up * 0.5, 0.625 + up * 0.5, s * (z0 + 0.03), s * (z0 + 0.12), paint=F, r=0.01)
            box_(at + min(c, c - e * 0.27), at + max(c, c - e * 0.27), 0.395 + up * 0.5, 0.44 + up * 0.5, s * (z0 + 0.03), s * (z0 + 0.12), paint=F, r=0.01)
            box_(at + c - 0.05, at + c + 0.05, 0.60 + up * 0.5, 0.74, s * (z0 + 0.03), s * (z0 + 0.12), paint=F, r=0.01)
            # A brake block's hanger inside the wheel, and a stone guard before the outer one.
            box_(at + x - e * (r + 0.08) - 0.05, at + x - e * (r + 0.08) + 0.05, 0.33, 0.72, s * (GAUGE_M / 2 - 0.02), s * (GAUGE_M / 2 + 0.13), paint=F, r=0.015)
            if (e > 0) == (inward < 0):
                box_(at + x + e * (r + 0.10) - 0.02, at + x + e * (r + 0.10) + 0.02, 0.07, 0.72, s * (GAUGE_M / 2 - 0.02), s * (GAUGE_M / 2 + 0.10), paint=F, r=0.008)
        # The springs in the middle, on their plank between the links, with a damper before them.
        for dx in (-0.215, 0.215):
            coil(kit, mesh, at + dx, s * (z0 + 0.11), 0.315, 0.615, 0.115, 0.029, 3.6, F)
            lathe(kit, mesh, P(dx, 0.62, 0.11), (0, 1, 0), [(0.0, 0), (0.15, 0), (0.158, 0.012), (0.158, 0.05), (0.11, 0.085)], F, 16)
            lathe(kit, mesh, P(dx, 0.262, 0.11), (0, 1, 0), [(0.0, 0), (0.12, 0), (0.15, 0.015), (0.15, 0.035), (0.09, 0.04), (0.0, 0.04)], F, 16)
        plank = [(-0.44, 0.27), (-0.36, 0.195), (0.36, 0.195), (0.44, 0.27), (0.44, 0.31), (0.30, 0.29), (-0.30, 0.29), (-0.44, 0.31)]
        plate(kit, mesh, rounded(plank, 0.015, 2), 0.05, lambda u, v, h: put(u, v, h + 0.19), F, edge=0.006, back=True)
        box(kit, mesh, at - 0.42, at + 0.42, 0.205, 0.255, s * (z0 - 0.02), s * (z0 + 0.20), F, 0.01)
        rod(kit, mesh, P(0, 0.26, 0.26), P(0, 0.47, 0.26), 0.050, F, 14)
        rod(kit, mesh, P(0, 0.45, 0.26), P(0, 0.62, 0.26), 0.058, F, 14)
        for y in (0.235, 0.635):
            box(kit, mesh, at - 0.075, at + 0.075, y - 0.022, y + 0.022, s * (z0 + 0.15), s * (z0 + 0.31), F, 0.008)
        for x in (-0.53, 0.53):
            link = rounded([(x - 0.058, 0.155), (x + 0.058, 0.155), (x + 0.050, 0.70), (x - 0.050, 0.70)], 0.03, 3)
            slot = rounded([(x - 0.024, 0.30), (x + 0.024, 0.30), (x + 0.021, 0.58), (x - 0.021, 0.58)], 0.015, 2)
            plate(kit, mesh, link, 0.03, lambda u, v, h: put(u, v, h + 0.20), F, holes=[slot], edge=0.005, back=True)
            for y in (0.225, 0.645):
                rod(kit, mesh, P(x, y, 0.05), P(x, y, 0.26), 0.032, F, 10)
        # The rod that pulls the car, and the pipes and cables down from it.
        rod(kit, mesh, P(-inward * 0.58, 0.545, 0.12), P(-inward * 0.95, 0.545, 0.12), 0.045, F, 12)
        if near:
            k = -1 if inward > 0 else 1
            box(kit, mesh, at + k * 0.62 - 0.12, at + k * 0.62 + 0.12, 0.89, 0.985, s * (z0 + 0.15), s * (z0 + 0.24), UNDER, 0.008)
            for i in range(5):
                x = k * 0.62 - 0.10 + i * 0.05
                tube(kit, mesh, [P(x, 0.90, 0.22), P(x, 0.80, 0.25), P(x + 0.03, 0.69, 0.27), P(x + 0.10, 0.655, 0.25), P(x + 0.13, 0.70, 0.20)], 0.011, HOSE, 5, 3)
            c = P(-k * (half_ - 0.47), 0.655, 0.25)
            tube(kit, mesh, [P(-k * (half_ - 0.36), 0.95, 0.20), P(-k * (half_ - 0.36), 0.78, 0.25), *[(c[0] + 0.115 * np.cos(t), c[1] + 0.115 * np.sin(t), c[2]) for t in np.linspace(0.6, 6.6, 9)], P(-k * (half_ - 0.22), 0.44, 0.26), P(-k * (half_ - 0.08), r, 0.23)], 0.014, HOSE, 5, 3)
            tube(kit, mesh, [P(k * half_, r + 0.06, 0.24), P(k * (half_ - 0.16), 0.62, 0.28), P(k * (half_ - 0.26), 0.76, 0.26), P(k * (half_ - 0.22), 0.94, 0.20)], 0.009, HOSE, 5, 4)
    for e in (-1, 1):
        x = at + e * half_
        wheelset(kit, mesh, x, r, GAUGE_M, WHEEL, TREAD, None if driven else IRON)
        if near:                                            # the bright ring with its bolts on the wheel's face
            for s in (-1, 1):
                o = (x, r, s * (GAUGE_M / 2 + 0.078))
                lathe(kit, mesh, o, (0, 0, s), [(r - 0.075, 0), (r - 0.085, 0.012), (r - 0.20, 0.012), (r - 0.205, 0)], DISC, 26)
                for t in np.arange(12) * np.pi / 6:
                    c, d = (r - 0.14) * np.cos(t), (r - 0.14) * np.sin(t)
                    if d < 0.02:
                        lathe(kit, mesh, (x + c, r + d, o[2] + s * 0.0125), (0, 0, s), [(0.016, 0), (0, 0.0002)], DARK, 6)
        if driven:
            rod(kit, mesh, (x - e * 0.52, 0.52, -0.42), (x - e * 0.52, 0.52, 0.42), 0.29, F, 20)
            box(kit, mesh, x - 0.26, x + 0.26, 0.24, 0.74, 0.46 * e, 0.62 * e, F, 0.06)
    for x in (-0.40, 0.40):
        box(kit, mesh, at + x - 0.09, at + x + 0.09, 0.42, 0.74, -z0, z0, F, 0.02)
    box(kit, mesh, at - 0.20, at + 0.20, 0.64, 0.86, -1.22, 1.22, F, 0.02)      # the bolster on the springs
    box(kit, mesh, at - 0.45, at + 0.45, 0.80, 0.96, -0.60, 0.60, F, 0.02)
    kit.fine = whole


p_rubber = Paint("#2a2623", 0.75, 0, 0.9)
HOSE = Paint("#6d6862", 0.6, 0.1, 0.8)
