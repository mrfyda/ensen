"""Its bogies: axle boxes held by links, each with a coil spring standing on an arm at its outer end and a damper beside it.

The one under the cab was read off 3427 at São Bento and 3423 square on; the driven one that two cars share, off a passing Unit
at São Martinho. ASSUMED: what lies behind the frames.
"""
import numpy as np

from lib.bogie import wheelset
from lib.kit import box, lathe, plate, rod, rounded, tube

from plan import *  # noqa: F403

ROCKER = 1.16                                               # the middle of the axle boxes, out from that of the track


def spring(kit, x, y0, y1, z, r=0.092, wire=0.0165, turns=4.6):
    n = 34 if kit.fine > 0.5 else 0
    if not n:
        rod(kit, "body", (x, y0, z), (x, y1, z), r, BOGIE.but(colour="#4d4137"), 8)
        return
    t = np.linspace(0, turns * 2 * np.pi, n)
    lie = np.clip((t / t[-1] - 0.5) * 1.16 + 0.5, 0, 1)      # its last turns lie flat
    path = np.c_[x + r * np.cos(t), y0 + wire + (y1 - y0 - 2 * wire) * lie, z + r * np.sin(t)]
    tube(kit, "body", path, wire, BOGIE, 5, 0)
    rod(kit, "body", (x, y0, z), (x, y1, z), r * 0.42, IRON.but(grime=1), 8)


def bogie(kit, at, shared):
    """`at` is its middle. The body of the car it is under lies behind it, or to both sides."""
    F, whole = BOGIE, kit.fine
    kit.fine *= 0.52
    gap = AXLE_GAP["shared" if shared else "end"]
    a, near = gap / 2, whole > 0.5
    for s in (-1, 1):
        P = lambda x, y, z: (at + x, y, s * z)
        put = lambda z: (lambda x, y, h: np.stack([at + x, y, s * (z + h)], -1))
        # The frame: a bent box girder, high over the axles and low between them.
        half_ = [(0, 0.80), (0.42, 0.80), (0.62, 0.86), (a - 0.30, 0.90), (a + 0.52, 0.90), (a + 0.56, 0.78), (a + 0.20, 0.745), (a - 0.24, 0.735), (a - 0.40, 0.66), (a - 0.50, 0.50), (0.30, 0.36), (0, 0.36)]
        outline = half_ + [(-x, y) for x, y in half_[-2:0:-1]]
        plate(kit, "body", rounded(outline[::-1], 0.05, 2), 0.15, put(0.99), F, edge=0.014, back=True)
        # What it stands on over its middle: an air spring under a shared joint, a bolster's end under the cab.
        lathe(kit, "body", P(0, 0.79, 0.93), (0, 1, 0), [(0.24, 0), (0.30, 0.012), (0.315, 0.05), (0.30, 0.088), (0.24, 0.10)], RUBBER.but(grime=1), 18)
        for e in (-1, 1):
            x = e * a
            # The axle box with its round cover, and the arm that carries the spring.
            lathe(kit, "body", P(x, WHEEL_R, ROCKER - 0.16), (0, 0, s), [(0.165, 0), (0.165, 0.19), (0.150, 0.205), (0.128, 0.205), (0.122, 0.235), (0.112, 0.245), (0, 0.247)], F.but(colour="#4a433b"), 20)
            for k in range(4 if near else 0):
                t = np.pi / 2 * k + 0.4
                lathe(kit, "body", P(x + 0.138 * np.cos(t), WHEEL_R + 0.138 * np.sin(t), ROCKER + 0.044), (0, 0, s), [(0.014, 0), (0.014, 0.010), (0, 0.012)], IRON, 6)
            arm = rounded([(x - e * 0.46, 0.185), (x + e * 0.34, 0.165), (x + e * 0.34, 0.330), (x + e * 0.17, 0.350), (x + e * 0.10, 0.55), (x - e * 0.12, 0.56), (x - e * 0.22, 0.36), (x - e * 0.46, 0.30)][::e], 0.03, 2)
            plate(kit, "body", arm, 0.13, put(ROCKER - 0.10), F, edge=0.010, back=True)
            q, zs = x + e * 0.255, ROCKER + 0.040
            rod(kit, "body", P(q, 0.165, zs), P(q, 0.345, zs), 0.106, F, 18)
            spring(kit, at + q, 0.345, 0.640, s * zs)
            rod(kit, "body", P(q, 0.640, zs), P(q, 0.760, zs), 0.106, F, 16)
            box(kit, "body", at + q - 0.075, at + q + 0.075, 0.72, 0.80, s * (zs - 0.16), s * (zs + 0.03), F, 0.012)
            # The link from the box to the frame, an eye at each end.
            l0, l1 = x - e * 0.18, x - e * 0.78
            for m, r in ((l0, 0.062), (l1, 0.070)):
                rod(kit, "body", P(m, 0.415, ROCKER + 0.10), P(m, 0.515, ROCKER + 0.10), r, F, 12)
                rod(kit, "body", P(m, 0.400, ROCKER + 0.10), P(m, 0.535, ROCKER + 0.10), r * 0.4, IRON, 8)
            for y in (0.438, 0.482):
                box(kit, "body", at + min(l0, l1), at + max(l0, l1), y, y + 0.020, s * (ROCKER + 0.065), s * (ROCKER + 0.135), F, 0.006)
            box(kit, "body", at + min(l1, l1 - e * 0.16), at + max(l1, l1 - e * 0.16), 0.41, 0.52, s * 1.02, s * (ROCKER + 0.11), F, 0.014)
            box(kit, "body", at + min(x - e * 0.22, x - e * 0.08), at + max(x - e * 0.22, x - e * 0.08), 0.40, 0.55, s * (ROCKER - 0.05), s * (ROCKER + 0.12), F, 0.014)
            # The damper from the frame down to the box.
            rod(kit, "body", P(x - e * 0.06, 0.53, ROCKER + 0.145), P(x + e * 0.005, 0.68, ROCKER + 0.115), 0.034, DAMPER, 12)
            rod(kit, "body", P(x + e * 0.0, 0.665, ROCKER + 0.118), P(x + e * 0.05, 0.84, ROCKER + 0.080), 0.046, F, 12)
            rod(kit, "body", P(x - e * 0.063, 0.522, ROCKER + 0.10), P(x - e * 0.063, 0.522, ROCKER + 0.19), 0.020, IRON, 8)
            # The cable that hangs from the frame to the axle's end.
            tube(kit, "body", [P(q - e * 0.02, 0.76, zs + 0.10), P(q - e * 0.02, 0.50, zs + 0.17), P(q - e * 0.06, 0.24, zs + 0.17), P(x + e * 0.10, 0.17, zs + 0.17), P(x + e * 0.02, 0.27, zs + 0.13), P(x + e * 0.0, 0.36, zs + 0.09)], 0.013, F.but(colour="#7a6750"), 5, 4)
        # A pipe along the frame on its clips, and the bar that keeps the body from rolling.
        tube(kit, "body", [P(-a + 0.25, 0.70, 1.155), P(-0.55, 0.66, 1.155), P(-0.2, 0.61, 1.155), P(0.2, 0.61, 1.155), P(0.55, 0.66, 1.155), P(a - 0.25, 0.70, 1.155)], 0.014, IRON.but(grime=1), 5, 3)
        rod(kit, "body", P(0.10, 0.52, 1.19), P(0.10, 0.90, 1.19), 0.034, F, 10)
        box(kit, "body", at + 0.02, at + 0.18, 0.40, 0.54, s * 1.10, s * 1.26, F, 0.018)
        if shared:
            # From a bracket in its middle a damper to either body, and what the bodies hold them by.
            box(kit, "body", at - 0.09, at + 0.09, 0.50, 0.64, s * 1.10, s * 1.33, F, 0.016)
            for e in (-1, 1):
                foot, knee, top = P(e * 0.09, 0.575, 1.30), P(e * 0.52, 0.690, 1.335), P(e * 0.93, 0.790, 1.37)
                rod(kit, "body", foot, knee, 0.044, DAMPER.but(colour="#a19a8c", grime=0.9), 14)
                rod(kit, "body", knee, top, 0.057, DAMPER.but(colour="#a19a8c", grime=0.9), 14)
                bracket(kit, at + e * 1.00, s, e)
                box(kit, "body", at + e * 0.42 - 0.05, at + e * 0.42 + 0.05, 0.16, 0.50, s * 1.04, s * 1.16, F, 0.02)
        else:
            foot, knee, top = P(0.20, 0.530, 1.30), P(-0.36, 0.660, 1.335), P(-0.80, 0.765, 1.37)
            rod(kit, "body", foot, knee, 0.046, DAMPER, 14)
            rod(kit, "body", knee, top, 0.060, DAMPER, 14)
            lathe(kit, "body", knee, np.subtract(top, knee), [(0.046, -0.012), (0.064, -0.010), (0.064, 0.012), (0.060, 0.014)], DAMPER.but(colour="#5b636a"), 14)
            bracket(kit, at - 0.87, s, -1)
            # A pipe that blows sand before the wheel.
            tube(kit, "body", [P(a + 0.52, 0.80, 0.98), P(a + 0.62, 0.56, 0.95), P(a + 0.78, 0.26, 0.86), P(a + 0.80, 0.15, 0.84)], 0.030, F, 7, 3)
            rod(kit, "body", P(a + 0.56, 0.34, 0.90), P(a + 0.56, 0.34, 1.04), 0.10, F, 14)
    for e in (-1, 1):
        x = at + e * a
        wheelset(kit, "body", x, WHEEL_R, GAUGE_M, WHEEL, TREAD, None if shared else IRON, 36)
        if shared:                                          # its motors lie between the wheels
            rod(kit, "body", (x - e * 0.52, 0.48, -0.46), (x - e * 0.52, 0.48, 0.46), 0.27, F, 20)
            box(kit, "body", x - 0.20, x + 0.20, 0.24, 0.62, 0.48 * e, 0.63 * e, F, 0.05)
    box(kit, "body", at - 0.32, at + 0.32, 0.46, 0.78, -1.02, 1.02, F, 0.02)
    kit.fine = whole


def bracket(kit, x, s, e):
    """What a body holds a bogie's damper by: a gusseted arm bent out of its floor."""
    grey = SKIRTING.but(grime=0.9)
    box(kit, "body", x - 0.42 if e > 0 else x - 0.16, x + 0.16 if e > 0 else x + 0.42, 0.855, 0.885, s * 1.18, s * 1.47, grey, 0.004)
    web = [(x - e * 0.10, 0.735), (x + e * 0.07, 0.735), (x + e * 0.13, 0.860), (x - e * 0.38, 0.860), (x - e * 0.34, 0.835)][::e]
    plate(kit, "body", web, 0.016, lambda u, v, h: np.stack([u, v, s * (1.425 + h)], -1), grey, edge=0.004, back=True)
    rod(kit, "body", (x + e * -0.045, 0.785, s * 1.30), (x + e * -0.045, 0.785, s * 1.46), 0.026, IRON, 8)
