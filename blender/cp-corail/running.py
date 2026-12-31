"""The bogie of a Corail coach, off a photograph of one square on (2023), and off one of 1996 without the yaw damper, which shows the frame behind it:
a deep plate that comes down from over the axle boxes to low in the middle, where a bowl with a stack of rubber rings carries the coach. One spring
stands on each axle box, whose arm is held in the frame. Both bogies are alike, and each looks the same from either side, which is ASSUMED of the left.
"""
import numpy as np

from lib.bogie import wheelset
from lib.kit import box, lathe, plate, rod, rounded, tube

from plan import *  # noqa: F403

RUST = BOGIE.but(colour="#5a4d40")
HOSE = Paint("#4a443d", 0.7, 0.05, 0.8)


def bogie(kit, mesh, at):
    whole = kit.fine
    kit.fine *= 0.62
    near = whole > 0.5
    F, zf = BOGIE, 1.075                                    # the back of the frame's plates
    for s in (-1, 1):
        way = s                                             # to where the yaw damper goes: on the right towards the lavatory
        P = lambda x, y, z: (at + way * x, y, s * z)
        put = lambda z: (lambda u, v, h: np.stack([at + way * u, v, s * (z + h)], -1))
        def slab(shape, r, z, thick, paint=F, edge=0.010, holes=()):
            plate(kit, mesh, rounded(shape, r, 2) if r else np.array(shape), thick, put(z), paint, holes=holes, edge=edge, back=True)
        # The frame, and the flange along its edges.
        upper = [(-1.520, 0.900), (-0.900, 0.900), (-0.670, 0.792), (-0.390, 0.640), (0.390, 0.640), (0.670, 0.792), (0.900, 0.900), (1.520, 0.900)]
        lower = [(1.520, 0.770), (1.440, 0.750), (1.000, 0.750), (0.860, 0.690), (0.700, 0.530), (0.480, 0.340), (0.330, 0.262), (-0.330, 0.262), (-0.480, 0.340), (-0.700, 0.530), (-0.860, 0.690), (-1.000, 0.750), (-1.440, 0.750), (-1.520, 0.770)]
        slab(upper + lower, 0.045, zf, 0.125, edge=0.008)
        if near:
            low = np.array(rounded(lower, 0.045, 2))
            for path in (low, np.array(upper)):
                flange(kit, mesh, path, lambda p, h: np.stack([at + way * p[:, 0], p[:, 1], np.full(len(p), s * (zf + h))], -1), F, 0.095, 0.150)
            for e in (-1, 1):                               # round covers on the plate
                lathe(kit, mesh, P(e * 0.590, 0.608, zf + 0.120), (0, 0, s), [(0.098, 0), (0.098, 0.012), (0.080, 0.014), (0.078, 0.007), (0, 0.007)], F, 26)
                lathe(kit, mesh, P(e * 0.590, 0.608, zf + 0.127), (0, 0, s), [(0.012, 0), (0.010, 0.012), (0, 0.013)], RUST, 6)
        for e in (-1, 1):
            x = e * AXLE_IN
            axle_box(kit, mesh, P, put, slab, x, e, s, near)
        carrier(kit, mesh, P, slab, s, near)
        dampers(kit, mesh, P, slab, s, near)
    for e in (-1, 1):
        x = at + e * AXLE_IN
        wheelset(kit, mesh, x, WHEEL_R, GAUGE_M, WHEEL, TREAD, sides=58)
        for z in (-0.40, 0.40):                             # two discs on each axle, 610 mm by the drawings
            rod(kit, mesh, (x, WHEEL_R, z - 0.055), (x, WHEEL_R, z + 0.055), 0.305, IRON, 26, edge=0.006)
    for e in (-1, 1):
        box(kit, mesh, at + e * 0.42 - 0.13, at + e * 0.42 + 0.13, 0.36, 0.60, -zf, zf, F, 0)
        box(kit, mesh, at + e * 1.50 - 0.05, at + e * 1.50 + 0.02, 0.77, 0.88, -zf, zf, F, 0)
    box(kit, mesh, at - 0.30, at + 0.30, 0.78, 0.93, -1.06, 1.06, F, 0)
    kit.fine = whole


def flange(kit, mesh, path, place, paint, z0, z1, high=0.016):
    """A plate along an edge, standing out a little on both sides of the web."""
    d = np.gradient(path, axis=0)
    n = np.c_[d[:, 1], -d[:, 0]] / np.linalg.norm(d, axis=1, keepdims=True)
    n = n if n[len(n) // 2, 1] * (1 if path[len(path) // 2, 1] > 0.5 else -1) > 0 else -n
    rings = [place(path + n * a, h) for a, h in ((0, z0), (high, z0), (high, z1), (0, z1), (0, z0))]
    k, points = len(path), np.concatenate(rings)
    mid = points.reshape(5, k, 3).mean(0)
    faces = []
    for r in range(4):
        for i in range(k - 1):
            f = (r * k + i, r * k + i + 1, (r + 1) * k + i + 1, (r + 1) * k + i)
            c = points[list(f)].mean(0) - (mid[i] + mid[i + 1]) / 2
            faces.append(f if np.cross(points[f[1]] - points[f[0]], points[f[3]] - points[f[0]]) @ c > 0 else f[::-1])
    kit.add(mesh, points, faces, paint, crease=40)


def axle_box(kit, mesh, P, put, slab, x, e, s, near):
    """A box with its cover, on an arm that is pinned in the frame, under a spring of rubber rings. `e` is away from the bogie's middle."""
    R, y = WHEEL_R, 0.457
    q = lambda pts: [(x + e * dx, y + dy) for dx, dy in pts][::e]
    # The casting: the box itself, the seat of the spring, and the arm towards the middle.
    slab(q([(0.150, -0.060), (0.155, 0.040), (0.135, 0.120), (0.140, 0.165), (-0.140, 0.165), (-0.170, 0.150), (-0.250, 0.120), (-0.470, 0.055), (-0.520, 0.000), (-0.510, -0.075), (-0.440, -0.105), (-0.270, -0.085), (-0.150, -0.060), (-0.100, -0.115), (0.090, -0.115)]), 0.030, 1.085, 0.135, edge=0.016)
    lathe(kit, mesh, P(x, y, 1.210), (0, 0, s), [(0.140, 0), (0.140, 0.060), (0.134, 0.072), (0.104, 0.074), (0.102, 0.100), (0.092, 0.112), (0, 0.114)], F2, 34)
    if near:
        for t in np.radians([45, 135, 225, 315]):
            lathe(kit, mesh, P(x + 0.120 * np.cos(t), y + 0.120 * np.sin(t), 1.280), (0, 0, s), [(0.015, 0), (0.014, 0.012), (0, 0.013)], F2, 6, crease=60)
    lathe(kit, mesh, P(x, 0.612, 1.150), (0, 1, 0), [(0, 0), (0.138, 0), (0.142, 0.012), (0.142, 0.034), (0.128, 0.042), (0.128, 0.052), (0.136, 0.060), (0.136, 0.078), (0.118, 0.086), (0.126, 0.096), (0.133, 0.112), (0.126, 0.130), (0.112, 0.138), (0.112, 0.146), (0, 0.146)], BOGIE.but(colour="#5f5345"), 30, crease=40)
    # Where the arm is pinned: a round plate with bolts, on a lug of the frame.
    px, py = x - e * 0.478, 0.414
    slab([(px - 0.10, py + 0.02), (px + 0.10, py + 0.02), (px + 0.13, 0.62), (px - 0.13, 0.62)][::-1], 0, 1.040, 0.050)
    lathe(kit, mesh, P(px, py, 1.200), (0, 0, s), [(0.092, 0), (0.092, 0.022), (0.086, 0.028), (0.048, 0.030), (0.046, 0.044), (0.030, 0.046), (0.028, 0.060), (0, 0.062)], F2, 22)
    if near:
        for t in np.radians([30, 150, 270]):
            lathe(kit, mesh, P(px + 0.070 * np.cos(t), py + 0.070 * np.sin(t), 1.226), (0, 0, s), [(0.016, 0), (0.015, 0.012), (0, 0.013)], F2, 6, crease=60)
    # The end of the frame hangs down outside the spring, with a small damper beside it.
    slab([(x + e * 0.235, 0.900), (x + e * 0.090, 0.900), (x + e * 0.090, 0.770), (x + e * 0.130, 0.640), (x + e * 0.160, 0.610), (x + e * 0.200, 0.640), (x + e * 0.235, 0.740)][::e], 0.012, 1.200, 0.030)
    lathe(kit, mesh, P(x + e * 0.158, 0.650, 1.230), (0, 0, s), [(0.018, 0), (0.017, 0.013), (0, 0.014)], F2, 6, crease=60)
    d = x + e * 0.268
    rod(kit, mesh, P(d, 0.545, 1.215), P(d, 0.700, 1.215), 0.034, F2, 14)
    rod(kit, mesh, P(d, 0.700, 1.215), P(d, 0.880, 1.215), 0.026, F2, 12)
    box(kit, mesh, *sorted((P(x + e * 0.10, 0, 0)[0], P(d + e * 0.035, 0, 0)[0])), 0.510, 0.540, s * 1.13, s * 1.25, BOGIE, 0.006)
    # The cable to the axle's end, in a loop.
    if near:
        tube(kit, mesh, [P(x - e * 0.10, 0.470, 1.300), P(x - e * 0.24, 0.480, 1.300), P(x - e * 0.38, 0.505, 1.290), P(x - e * 0.52, 0.600, 1.285), P(x - e * 0.580, 0.730, 1.275), P(x - e * 0.565, 0.930, 1.255)], 0.014, HOSE, 7, 4)
        loop = np.radians(np.linspace(-60, 300, 15))
        tube(kit, mesh, [P(x - e * 0.385 + 0.080 * np.cos(t), 0.590 + 0.080 * np.sin(t), 1.295 + 0.01 * np.sin(t / 2)) for t in loop], 0.013, HOSE, 7, 2)


F2 = BOGIE.but(colour="#83725c")


def carrier(kit, mesh, P, slab, s, near):
    """The bowl on the frame, the rings of rubber in it, and the bracket under the coach that rests on them."""
    z = 1.040
    lathe(kit, mesh, P(0, 0.330, z), (0, 1, 0), [(0, 0), (0.240, 0), (0.262, 0.012), (0.285, 0.090), (0.330, 0.150), (0.346, 0.170), (0.348, 0.262), (0.358, 0.272), (0.358, 0.300), (0.340, 0.308), (0.330, 0.290), (0.262, 0.290)], BOGIE.but(colour="#746552"), 40, crease=40)
    rings = []
    for k in range(6):
        y = 0.615 + k * 0.036
        rings += [(0.262, y - 0.330), (0.276, y - 0.330 + 0.008), (0.276, y - 0.330 + 0.024), (0.262, y - 0.330 + 0.032)]
    lathe(kit, mesh, P(0, 0.330, z), (0, 1, 0), [*rings, (0.262, 0.505), (0, 0.505)], RUBBER.but(colour="#1b1a19", grime=0.7), 36, crease=30)
    slab([(-0.430, 0.935), (-0.430, 0.900), (-0.385, 0.850), (-0.260, 0.812), (-0.040, 0.835), (0.180, 0.835), (0.300, 0.850), (0.330, 0.935)][::-1], 0.010, 0.76, 0.610, IRON.but(colour="#3f3a34", metal=0.2), 0.008)


def dampers(kit, mesh, P, slab, s, near):
    # Upright, from that bracket to the frame, on the side away from the yaw damper.
    x = -0.375
    rod(kit, mesh, P(x + 0.025, 0.840, 1.372), P(x + 0.008, 0.560, 1.372), 0.050, F2, 18)
    rod(kit, mesh, P(x + 0.009, 0.570, 1.372), P(x, 0.390, 1.372), 0.042, F2, 18)
    for y, r, q in ((0.862, 0.036, x + 0.026), (0.360, 0.040, x)):
        rod(kit, mesh, P(q, y, 1.31), P(q, y, 1.405), r, RUST, 16)
    slab([(x - 0.075, 0.560), (x - 0.045, 0.310), (x + 0.060, 0.310), (x + 0.085, 0.420), (x + 0.02, 0.56)][::-1], 0.012, 1.195, 0.120, BOGIE)
    # The yaw damper slants from the coach down to the frame's far end.
    a, b, c = P(0.330, 0.790, 1.350), P(0.560, 0.722, 1.350), P(0.810, 0.645, 1.350)
    rod(kit, mesh, a, b, 0.062, F2, 20)
    rod(kit, mesh, b, c, 0.044, F2, 18)
    rod(kit, mesh, P(0.265, 0.808, 1.295), P(0.265, 0.808, 1.405), 0.050, RUST, 18)
    rod(kit, mesh, P(0.265, 0.808, 1.280), P(0.265, 0.808, 1.425), 0.018, IRON, 8)
    slab([(0.180, 0.935), (0.150, 0.700), (0.300, 0.655), (0.370, 0.660), (0.345, 0.770), (0.300, 0.935)][::-1], 0.010, 1.235, 0.060, BOGIE.but(colour="#6a5a49"))
    rod(kit, mesh, P(0.850, 0.632, 1.295), P(0.850, 0.632, 1.405), 0.046, RUST, 16)
    slab([(0.780, 0.690), (0.790, 0.560), (0.900, 0.540), (0.930, 0.690)][::-1], 0.012, 1.195, 0.105, BOGIE)
