"""What stands on a roof: a pantograph on its insulators, and the breaker and bars beside it."""
import numpy as np

from .kit import box, lathe, rod, tube


def insulator(kit, mesh, x, z, y0, y1, paint, cap, sheds=6, r=0.075):
    h = (y1 - y0) / sheds
    profile = [(0, 0), (r * 0.6, 0)]
    for i in range(sheds):
        a = i * h
        profile += [(r * 0.55, a + h * 0.15), (r, a + h * 0.40), (r, a + h * 0.52), (r * 0.55, a + h * 0.80)]
    lathe(kit, mesh, (x, y0, z), (0, 1, 0), profile + [(0, y1 - y0)], paint, 10)
    rod(kit, mesh, (x, y1 - 0.004, z), (x, y1 + 0.03, z), r * 0.7, cap, 12)


def pantograph(kit, mesh, x, base, contact, way, p):
    """One arm, its knee on the side `way`, up at the wire. `p` is the paints: pan, insulator, carbon, steel, rubber."""
    M, y0 = p["pan"], base + 0.36
    X = lambda dx: x + way * dx
    for dx in (-0.78, 0.78):
        for z in (-0.55, 0.55):
            insulator(kit, mesh, x + dx, z, base, y0 - 0.03, p["insulator"], p["steel"], 5)
    for z in (-0.58, 0.58):
        box(kit, mesh, x - 0.95, x + 0.95, y0, y0 + 0.07, z - 0.035, z + 0.035, M, 0.008)
    for dx in (-0.95, -0.35, 0.62, 0.95):
        box(kit, mesh, X(dx) - 0.035, X(dx) + 0.035, y0, y0 + 0.07, -0.58, 0.58, M, 0.008)
    # The main shaft with its springs, the lower arm that widens to its foot, and the thin rod that steers the knee.
    shaft, knee = np.array([X(-0.35), y0 + 0.13, 0]), np.array([X(1.02), (y0 + contact) / 2 + 0.03, 0])
    rod(kit, mesh, shaft + [0, 0, -0.42], shaft + [0, 0, 0.42], 0.045, M, 14)
    for z in (-0.40, 0.40):
        box(kit, mesh, shaft[0] - 0.05, shaft[0] + 0.05, y0 + 0.05, y0 + 0.17, z - 0.02, z + 0.02, M, 0.008)
    rod(kit, mesh, shaft, knee, 0.062, M, 16, 0.042)
    for z in (-0.17, 0.17):
        rod(kit, mesh, (X(-0.30), y0 + 0.11, z), (X(0.50), y0 + 0.10, z), 0.032, p["steel"], 12)
        rod(kit, mesh, (X(-0.15), y0 + 0.105, z), (X(0.42), y0 + 0.10, z), 0.046, M, 12)
    rod(kit, mesh, (X(0.10), y0 + 0.09, 0.09), knee + [way * 0.13, -0.10, 0.04], 0.016, M, 8)
    rod(kit, mesh, knee + [0, 0, -0.10], knee + [0, 0, 0.10], 0.045, M, 14)
    head = np.array([X(-0.12), contact - 0.17, 0])
    for z in (-1, 1):
        rod(kit, mesh, knee + [0, 0, z * 0.07], head + [0, 0, z * 0.30], 0.021, M, 10, 0.017)
    for t in (0.35, 0.7):
        a, b = knee + (head - knee) * t, 0.07 + 0.23 * t
        rod(kit, mesh, a + [0, 0, -b], a + [0, 0, b], 0.012, M, 8)
    rod(kit, mesh, knee + [way * 0.10, -0.06, 0.0], head + [way * 0.05, -0.08, 0.0], 0.009, p["steel"], 6)
    # The head: two strips of carbon in their pans, on springs, with horns that bend down.
    rod(kit, mesh, head + [0, 0, -0.46], head + [0, 0, 0.46], 0.022, M, 10)
    for s in (-1, 1):
        box(kit, mesh, head[0] - 0.21, head[0] + 0.21, head[1] - 0.02, head[1] + 0.02, s * 0.46 - 0.012, s * 0.46 + 0.012, M, 0.005)
        for dx in (-0.17, 0.17):
            rod(kit, mesh, head + [dx, 0, s * 0.46], head + [dx, 0.10, s * 0.46], 0.018, p["steel"], 10)
    top = contact - 0.004
    for dx in (-0.17, 0.17):
        cx = head[0] + dx
        box(kit, mesh, cx - 0.022, cx + 0.022, top - 0.045, top - 0.022, -0.56, 0.56, M, 0.005)
        box(kit, mesh, cx - 0.019, cx + 0.019, top - 0.024, top, -0.53, 0.53, p["carbon"], 0.005)
        for s in (-1, 1):
            tube(kit, mesh, [(cx, top - 0.030, s * 0.55), (cx, top - 0.045, s * 0.66), (cx, top - 0.10, s * 0.78), (cx, top - 0.21, s * 0.87), (cx, top - 0.27, s * 0.88)], 0.013, M, 8, 4)
    # The cable that carries the current past the joints.
    tube(kit, mesh, [shaft + [0, 0.02, 0.10], shaft + [way * 0.12, 0.13, 0.13], shaft + (knee - shaft) * 0.3 + [0, 0.05, 0.05]], 0.010, p["rubber"], 6, 5)


def breaker(kit, mesh, x, base, along, p):
    """The main breaker on its post, an arrester and the bar over to the pantograph's frame."""
    y = base
    box(kit, mesh, x - 0.20, x + 0.20, y, y + 0.05, -0.45, 0.45, p["pan"], 0.01)
    insulator(kit, mesh, x, -0.28, y + 0.05, y + 0.34, p["insulator"], p["steel"], 6, 0.085)
    insulator(kit, mesh, x, 0.28, y + 0.05, y + 0.36, p["insulator"], p["steel"], 8, 0.065)
    rod(kit, mesh, (x, y + 0.40, -0.40), (x, y + 0.40, 0.05), 0.075, p["insulator"], 16)
    for z in (-0.42, 0.05):
        rod(kit, mesh, (x, y + 0.40, z - 0.03), (x, y + 0.40, z + 0.03), 0.085, p["steel"], 16)
    tube(kit, mesh, [(x, y + 0.40, 0.08), (x, y + 0.41, 0.28), (x + along * 0.5, y + 0.40, 0.30), (x + along, y + 0.40, 0.30)], 0.013, p["steel"], 8, 4)
