"""What stands and hangs about a driving cab, away from the desk: a heater, a cupboard, a seat that tips up, a rail, hooks, a fire extinguisher.

Each is made in a frame on its wall: x to the right, y up, z out of it. What a cab has of it, and where, is said in its own cab.py.
"""
import math

import numpy as np

from .cab import BLACK, DULL, RUBBER, SMALL, STEEL, bar, block, screw, sheet_of, sweep, up
from .kit import Paint, box, grid, grown, lathe, plate, rod, round_rect, tube

FAR = "far"
SHADE, SLOT = Paint("#0d0e10", 0.9, 0, 0), Paint("#24272a", 0.9, 0, 0)
VINYL = Paint("#1d2023", 0.46, 0, 0.05)


def heater(k, x0, x1, y0, y1, deep, paint):
    """A convector on two feet: slots along its top and its foot, and its pipe at one end."""
    box(k, FAR, x0, x1, y0, y1, 0.004, deep, paint, 0.007)
    n = max(4, round((x1 - x0 - 0.06) / 0.0165))
    for i in range(n):
        x = x0 + 0.03 + (x1 - x0 - 0.06) * (i + 0.5) / n
        for low, high in ((y1 - 0.066, y1 - 0.020), (y0 + 0.020, y0 + 0.050)):
            sheet_of(k, round_rect(x - 0.0030, low, x + 0.0030, high, 0.0030, 2), (), SLOT, SMALL, deep + 0.0006)
    for x in (x0 + 0.05, x1 - 0.05):
        block(k, SMALL, (x, y0 - 0.030, deep * 0.5), (0.030, 0.064, deep * 0.6), DULL, 0.003)
        for y in (y0 + 0.090, y1 - 0.090):
            screw(k, x, y, deep, 0.0050, DULL)
    for y in (y0 + 0.070, y0 + 0.115):
        tube(k, SMALL, [(x1 - 0.01, y, deep * 0.5), (x1 + 0.045, y, deep * 0.5), (x1 + 0.060, y - 0.015, deep * 0.5), (x1 + 0.060, y0 - 0.080, deep * 0.5)], 0.0095, paint, 10, 3)


def cupboard(k, x0, x1, y0, y1, paint, louvres=((0.12, 0.30), (0.74, 0.92))):
    """A door of sheet metal in the wall, on hinges at its left, with two locks; `louvres` from one share of its height to another."""
    sheet_of(k, round_rect(x0 - 0.004, y0 - 0.004, x1 + 0.004, y1 + 0.004, 0.012), (), SHADE, FAR, 0.0012)
    plate(k, FAR, round_rect(x0, y0, x1, y1, 0.010), 0.014, up(0), paint, edge=0.004)
    wide, high = x1 - x0, y1 - y0
    for a, b in louvres:
        n = max(3, round((b - a) * high / 0.026))
        for i in range(n):
            y = y0 + high * (a + (b - a) * i / (n - 1))
            # Pressed out of the sheet, open at its lower edge.
            sheet_of(k, round_rect(x0 + wide * 0.18, y - 0.0080, x1 - wide * 0.18, y - 0.0015, 0.002, 2), (), SHADE, SMALL, 0.0146)
            grid(k, SMALL, [[(x, y + 0.0095, 0.0142) for x in (x0 + wide * 0.18, x1 - wide * 0.18)], [(x, y + 0.0030, 0.0190) for x in (x0 + wide * 0.18, x1 - wide * 0.18)], [(x, y - 0.0025, 0.0202) for x in (x0 + wide * 0.18, x1 - wide * 0.18)]], paint, out=(0, 0.5, 1), crease=70)
    for y in (y0 + high * 0.10, y0 + high * 0.50, y0 + high * 0.90):
        rod(k, SMALL, (x0 - 0.006, y - 0.034, 0.010), (x0 - 0.006, y + 0.034, 0.010), 0.0070, DULL, 12)
    for y in (y0 + high * 0.40, y0 + high * 0.62):
        lathe(k, SMALL, (x1 - 0.045, y, 0.014), (0, 0, 1), [(0.0130, 0), (0.0128, 0.0030), (0.0110, 0.0046), (0.0072, 0.0046), (0.0068, 0.0012), (0, 0.0012)], STEEL, 24)
        block(k, SMALL, (x1 - 0.045, y, 0.0165), (0.0050, 0.0050, 0.0040), DULL, 0.0006)


def rail(k, x, y0, y1, r=0.0135, off=0.055):
    """An upright rail of brushed steel to hold on to, on two feet."""
    paint = Paint("#8a8c89", 0.34, 0.6, 0)
    tube(k, SMALL, [(x, y0, 0.004), (x, y0, off - 0.022), (x, y0 + 0.006, off - 0.007), (x, y0 + 0.022, off), (x, y1 - 0.022, off), (x, y1 - 0.006, off - 0.007), (x, y1, off - 0.022), (x, y1, 0.004)], r, paint, 16, 4)
    for y in (y0, y1):
        lathe(k, SMALL, (x, y, 0), (0, 0, 1), [(0.0300, 0), (0.0300, 0.0030), (0.0280, 0.0050), (r, 0.0060)], paint, 28)


def hooks(k, x, y, n=2, apart=0.110):
    """Coat hooks on a strip."""
    block(k, SMALL, (x, y, 0.003), (apart * (n - 1) + 0.060, 0.030, 0.006), DULL, 0.002)
    for i in range(n):
        at = x + (i - (n - 1) / 2) * apart
        for reach, rise in ((0.046, 0.044), (0.026, -0.014)):
            tube(k, SMALL, [(at, y, 0.006), (at, y - 0.010, reach * 0.55), (at, y - 0.004 + rise * 0.3, reach * 0.95), (at, y + rise, reach)] if rise > 0 else
                 [(at, y - 0.006, 0.006), (at, y - 0.032, reach * 0.7), (at, y - 0.034, reach * 1.2), (at, y - 0.018, reach * 1.5)], 0.0038, STEEL, 10, 5)
            end = (at, y + rise, reach) if rise > 0 else (at, y - 0.018, reach * 1.5)
            lathe(k, SMALL, np.array(end) - (0, 0.003, 0), (0, 1, 0), [(0, 0), (0.0052, 0.001), (0.0066, 0.005), (0.0052, 0.009), (0, 0.010)], STEEL, 14)


def tipped_seat(k, x, y, wide=0.38, high=0.34, paint=VINYL):
    """A seat for a second person, tipped up against the wall: `y` is its hinge."""
    for s in (-1, 1):
        block(k, SMALL, (x + s * (wide / 2 + 0.012), y + 0.050, 0.020), (0.008, 0.170, 0.040), BLACK.but(metal=0.1), 0.002)
        lathe(k, SMALL, (x + s * (wide / 2 + 0.016), y, 0.028), (s, 0, 0), [(0.0130, 0), (0.0125, 0.004), (0, 0.005)], STEEL, 18)
    rod(k, SMALL, (x - wide / 2 - 0.012, y, 0.028), (x + wide / 2 + 0.012, y, 0.028), 0.0090, DULL, 14)
    board = round_rect(x - wide / 2, y - 0.030, x + wide / 2, y + high, 0.045, 6)
    plate(k, SMALL, board, 0.016, up(0.030), BLACK.but(rough=0.5), edge=0.003, back=True)
    # What one sits on looks at the wall; from here one sees the board under it, and the cushion beside it.
    plate(k, SMALL, grown(board, 0.006), 0.024, up(0.006), paint, edge=0.008)
    for sx in (-1, 1):
        for sy in (0.060, high - 0.075):
            screw(k, x + sx * wide * 0.33, y + sy, 0.046, 0.0060)
    bar(k, SMALL, (x - wide * 0.33, y + high * 0.44, 0.052), (x + wide * 0.33, y + high * 0.44, 0.052), 0.024, 0.012, DULL.but(colour="#55534f"), 0.003)


RED = Paint("#9e1712", 0.46, 0, 0.03)


def extinguisher(kit, x, y, z, high=0.480, r=0.088, face=0.95, way=(0.105, -0.050), hose=(-0.070, 0.050)):
    """A fire extinguisher that stands with its foot at (x, y, z), upright. `face`: which way its paper looks, about the upright; `way`: where its lever points, across and back; `hose`: where that hangs."""
    top, (wx, wz), (hx, hz) = y + high, way, hose
    lathe(kit, SMALL, (x, y, z), (0, 1, 0), [(0, 0.004), (r - 0.012, 0.004), (r, 0.016), (r, high - 0.055), (r * 0.94, high - 0.028), (r * 0.74, high - 0.008), (r * 0.36, high + 0.004), (0.020, high + 0.008), (0.020, high + 0.030), (0, high + 0.030)], RED, 48, crease=50)
    block(kit, SMALL, (x, top + 0.050, z), (0.040, 0.050, 0.040), BLACK, 0.006)
    bar(kit, SMALL, (x - wx * 0.1, top + 0.082, z), (x + wx, top + 0.112, z + wz), 0.020, 0.010, RED.but(rough=0.3), 0.003)
    bar(kit, SMALL, (x - wx * 0.1, top + 0.066, z), (x + wx * 0.9, top + 0.060, z + wz * 0.9), 0.018, 0.008, BLACK, 0.003)
    tube(kit, SMALL, [(x + hx * 0.23, top + 0.050, z + hz * 0.32), (x + hx, top + 0.040, z + hz), (x + hx * 1.34, top - 0.040, z + hz * 1.04), (x + hx * 1.14, top - 0.200, z + hz * 1.4), (x + hx * 0.71, top - 0.330, z + hz * 1.7)], 0.0085, RUBBER.but(rough=0.5), 10, 6)
    # Its paper, blank.
    t = np.linspace(-0.75, 0.75, 13) + face
    look = (math.sin(face), 0, math.cos(face))
    around = lambda out, a, h: [(x + (r + out) * math.sin(v), h, z + (r + out) * math.cos(v)) for v in a]
    grid(kit, SMALL, [around(0.0006, t, h) for h in (top - 0.250, top - 0.085)], Paint("#b9b5a8", 0.4, 0, 0.05), out=look)
    for low, up_ in ((top - 0.120, top - 0.100), (top - 0.150, top - 0.142), (top - 0.172, top - 0.164), (top - 0.194, top - 0.186)):
        grid(kit, SMALL, [around(0.0014, t[1:-1], h) for h in (low, up_)], Paint("#4a2320", 0.45, 0, 0), out=look)


def bracket(k, x, y, high=0.480, r=0.088, off=0.012):
    """Holds an extinguisher off a wall: a rail, a foot, and a strap round it with its catch. Its axis then stands `r + off` out from the wall."""
    z = r + off
    block(k, SMALL, (x, y + high * 0.45, 0.004), (0.050, high * 0.95, 0.008), DULL, 0.002)
    plate(k, SMALL, round_rect(x - 0.040, 0.004, x + 0.040, z + 0.05, 0.010), 0.006, lambda u, v, h: np.c_[u, y - h, v], DULL, edge=0.001, back=True)
    t = np.linspace(-math.pi * 0.86, math.pi * 0.86, 26)
    grid(k, SMALL, [[(x + (r + 0.003) * math.sin(a), h, z + (r + 0.003) * math.cos(a)) for a in t] for h in (y + high * 0.60, y + high * 0.60 + 0.022)], DULL.but(rough=0.35), out=(0, 0, 1), crease=60)
    block(k, SMALL, (x + (r + 0.008) * math.sin(0.6), y + high * 0.60 + 0.011, z + (r + 0.008) * math.cos(0.6)), (0.030, 0.026, 0.012), STEEL, 0.002)
