"""The bogies of the 3150, off photographs of 3254 (2016), 3255 (2016) and a car near by at Alcântara (2018): a frame with two swan necks,
low between the axles, on a pair of coil springs at each axle box; the car on two short drums between plates. A ladder stands before each
outer axle. What lies behind the frame is ASSUMED."""
import numpy as np

from lib.bogie import wheelset
from lib.kit import box, lathe, plate, rod, rounded, tube

from plan import *  # noqa: F403


def coil(kit, mesh, x, z, y0, y1, r, bar, turns, paint):
    if kit.fine < 0.3:                                      # from further off one sees no more than a drum
        lathe(kit, mesh, (x, y0, z), (0, 1, 0), [(r, 0), (r, y1 - y0)], paint, 6)
        return
    n = 8
    t = np.linspace(0, turns * 2 * np.pi, int(turns * n) + 1)
    tube(kit, mesh, np.c_[x + r * np.cos(t), y0 + (y1 - y0) * t / t[-1], z + r * np.sin(t)], bar, paint, 4, 0)


def bogie(kit, mesh, at, gap, r, inward, driven):
    whole, z0, h = kit.fine, 0.985, gap / 2
    kit.fine *= 0.50
    F, near, more = BOGIE, whole > 0.5, h - 1.25            # the motor bogie's axles stand further out, and its necks with them
    up = r - 0.475
    for s in (-1, 1):
        P = lambda x, y, d: (at + x, y, s * (z0 + d))
        put = lambda x, y, d: np.stack([at + x, y, s * (z0 + d)], -1)
        half_ = [(0.0, 0.158), (0.30, 0.165), (0.47, 0.235), (0.60, 0.40), (0.72, 0.565), (0.86, 0.625), (1.82, 0.635), (1.90, 0.70), (1.90, 0.80), (1.82, 0.838), (0.92, 0.838), (0.74, 0.80), (0.61, 0.70), (0.47, 0.52), (0.34, 0.40), (0.0, 0.385)]
        half_ = [(x + more * (x > 0.4), y + up * (y > 0.5)) for x, y in half_]
        outline = np.array([*half_, *((-x, y) for x, y in half_[1:-1][::-1])])
        plate(kit, mesh, rounded(outline, 0.07, 2), 0.13, put, F, edge=0.012, back=True)
        if near:                                            # the flange along its edge
            rib = rounded(outline, 0.07, 2)
            ring = np.vstack([rib, rib[:1]])
            grid_rows(kit, mesh, ring, put, F)
        for e in (-1, 1):
            x = e * h
            for dx in (-0.325, 0.325):                      # the springs, on the arms of the axle box
                coil(kit, mesh, at + x + dx, s * (z0 + 0.075), 0.262 + up, 0.625 + up, 0.082, 0.021, 4.2, F.but(colour="#514a43"))
                lathe(kit, mesh, P(x + dx, 0.605 + up, 0.075), (0, 1, 0), [(0, 0), (0.112, 0), (0.112, 0.035), (0.0, 0.036)], F, 14)
                lathe(kit, mesh, P(x + dx, 0.226 + up, 0.075), (0, 1, 0), [(0, 0), (0.090, 0), (0.116, 0.012), (0.116, 0.032), (0.0, 0.040)], F, 14)
            arm = [(x - 0.45, 0.205 + up), (x - 0.10, 0.165 + up), (x + 0.10, 0.165 + up), (x + 0.45, 0.205 + up), (x + 0.45, 0.238 + up), (x + 0.20, 0.25 + up), (x + 0.185, 0.56 + up), (x + 0.12, 0.60 + up), (x - 0.12, 0.60 + up), (x - 0.185, 0.56 + up), (x - 0.20, 0.25 + up), (x - 0.45, 0.238 + up)]
            plate(kit, mesh, rounded(arm, 0.02, 2), 0.14, lambda u, v, d: put(u, v, d + 0.01), F, edge=0.012, back=True)
            lathe(kit, mesh, P(x, r, 0.14), (0, 0, s), [(0.150, 0), (0.150, 0.045), (0.128, 0.062), (0.095, 0.064), (0.088, 0.095), (0.05, 0.112), (0, 0.116)], F.but(colour="#57504a"), 20, crease=50)
            if near:
                for k in range(4):
                    t = np.pi / 2 * k + np.pi / 4
                    lathe(kit, mesh, P(x + 0.118 * np.cos(t), r + 0.118 * np.sin(t), 0.200), (0, 0, s), [(0.016, 0), (0, 0.013)], F, 6, crease=180)
            # The brake block's hanger inside the wheel.
            box(kit, mesh, at + x - e * (r + 0.09) - 0.05, at + x - e * (r + 0.09) + 0.05, 0.30, 0.70, s * (GAUGE_M / 2 - 0.02), s * (GAUGE_M / 2 + 0.11), F, 0)
            if (e > 0) == (inward < 0):
                # The ladder before the outer axle, and a stone guard at the rail.
                q0, q1, zl = at + x - e * 0.03, at + x + e * 0.255, z0 + 0.315
                for q in (q0, q1):
                    box(kit, mesh, q - 0.020, q + 0.020, 0.335, 0.825, s * zl, s * (zl + 0.012), F, 0)
                    box(kit, mesh, q - 0.008, q + 0.008, 0.68, 0.825, s * (z0 + 0.10), s * (zl + 0.005), F, 0)
                for y in (0.350, 0.575, 0.805):
                    rod(kit, mesh, (q0, y, s * (zl + 0.004)), (q1, y, s * (zl + 0.004)), 0.013, F, 8)
                box(kit, mesh, at + x + e * (r + 0.13) - 0.022, at + x + e * (r + 0.13) + 0.022, 0.09, 0.84, s * (GAUGE_M / 2 - 0.02), s * (GAUGE_M / 2 + 0.03), F, 0)
        # The drum the car stands on, between its plates.
        c = 0.0
        lathe(kit, mesh, P(c, 0.39, 0.035), (0, 1, 0), [(0, 0), (0.36, 0), (0.40, 0.012), (0.40, 0.045), (0.30, 0.062), (0.30, 0.095), (0.45, 0.108), (0.46, 0.128), (0.45, 0.142), (0.31, 0.150), (0.31, 0.190), (0.455, 0.206), (0.465, 0.222), (0.455, 0.238), (0.365, 0.250), (0.350, 0.40), (0.335, 0.47), (0.24, 0.50), (0, 0.50)], F, 32, crease=40)
        # A damper beside it, the cable to the wheel's sensor in its rubber, and the rod that pulls the car.
        rod(kit, mesh, P(-0.15 * inward, 0.225, 0.335), P(-0.15 * inward, 0.50, 0.335), 0.036, F.but(colour="#6a5a4c"), 12)
        rod(kit, mesh, P(-0.15 * inward, 0.50, 0.335), P(-0.15 * inward, 0.72, 0.335), 0.027, STEEL.but(rough=0.5, grime=0.8), 10)
        for y in (0.225, 0.745):
            box(kit, mesh, at - 0.15 * inward - 0.045, at - 0.15 * inward + 0.045, y - 0.03, y + 0.03, s * (z0 + 0.10), s * (z0 + 0.375), F, 0)
        q = 0.03 * inward
        if near:
            lathe(kit, mesh, P(q, 0.28, 0.375), (0, 1, 0), [p for k in range(6) for p in ((0.052 - k * 0.003, k * 0.034), (0.036 - k * 0.002, k * 0.034 + 0.018))] + [(0.02, 0.21), (0, 0.212)], p_rubber, 10, crease=60)
            rod(kit, mesh, P(q, 0.165, 0.375), P(q, 0.285, 0.375), 0.040, F.but(colour="#6a5a4c"), 10)
            tube(kit, mesh, [P(q, 0.48, 0.375), P(q + 0.01, 0.70, 0.385), P(q + 0.05, 0.86, 0.37), P(q + 0.20, 0.935, 0.33), P(q + 0.38, 0.955, 0.25)], 0.010, HOSE, 5, 4)
            tube(kit, mesh, [P(q - 0.03, 0.48, 0.365), P(q - 0.015, 0.70, 0.370), P(q + 0.02, 0.86, 0.36), P(q + 0.16, 0.945, 0.32), P(q + 0.36, 0.965, 0.24)], 0.010, HOSE, 5, 4)
        lug = 0.46 * inward
        rod(kit, mesh, P(lug, 0.585, 0.24), P(lug + 0.52 * inward, 0.560, 0.24), 0.024, F, 10)
        lathe(kit, mesh, P(lug, 0.585, 0.19), (0, 0, s), [(0, 0), (0.062, 0), (0.062, 0.10), (0, 0.101)], F, 14)
        box(kit, mesh, at + lug - 0.05, at + lug + 0.05, 0.555, 0.615, s * (z0 + 0.05), s * (z0 + 0.20), F, 0)
        hang = lug + 0.62 * inward
        plate(kit, mesh, rounded([(hang - 0.075, 0.50), (hang + 0.075, 0.50), (hang + 0.12, 0.815), (hang - 0.12, 0.815)], 0.02, 2), 0.10, lambda u, v, d: put(u, v, d + 0.19), F, edge=0.008, back=True)
        for e in (-1, 1):                                   # the horns either side of the drum
            lathe(kit, mesh, P(e * 0.56, 0.66, 0.135), (0, 0, s), [(0.055, 0), (0.055, 0.05), (0, 0.052)], F, 10)
    for e in (-1, 1):
        x = at + e * h
        wheelset(kit, mesh, x, r, GAUGE_M, WHEEL, TREAD, sides=40)
        if driven:
            rod(kit, mesh, (x - e * 0.50, 0.52, -0.42), (x - e * 0.50, 0.52, 0.42), 0.29, F, 18)
            box(kit, mesh, x - 0.26, x + 0.26, 0.24, 0.76, 0.46 * e, 0.62 * e, F, 0.06)
    x = at - inward * (h + r + 0.13)                        # bars across before the outer axle
    for y in (0.185, 0.345):
        box(kit, mesh, x - 0.020, x + 0.020, y - 0.022, y + 0.022, -0.83, 0.83, F, 0)
    for x in (-0.36, 0.36):
        box(kit, mesh, at + x - 0.10, at + x + 0.10, 0.36, 0.66, -z0, z0, F, 0)
    box(kit, mesh, at - 0.30, at + 0.30, 0.66, 0.94, -1.25, 1.25, F, 0)       # the bolster on the drums
    kit.fine = whole


def grid_rows(kit, mesh, ring, put, paint):
    """A narrow flange that stands out all round a plate's face."""
    from lib.kit import grown
    inner, n = grown(ring[:-1], -0.030), len(ring) - 1
    q = [put(p[:, 0], p[:, 1], np.full(n, d)) for p, d in ((ring[:-1], 0.129), (ring[:-1], 0.150), (inner, 0.150), (inner, 0.129))]
    points = np.concatenate(q)
    faces = [(k * n + i, k * n + (i + 1) % n, (k + 1) * n + (i + 1) % n, (k + 1) * n + i) for k in range(3) for i in range(n)]
    a, b, c = points[list(faces[n][:3])]
    if (np.cross(b - a, c - a) @ (points[n] - points[0])) < 0:
        faces = [t[::-1] for t in faces]
    kit.add(mesh, points, faces, paint, crease=40)


p_rubber = Paint("#22201e", 0.75, 0, 0.9)
