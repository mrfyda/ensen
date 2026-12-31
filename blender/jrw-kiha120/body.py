"""What stands on the roof, what hangs under the floor, the bogies, and the saloon."""
import numpy as np

from lib.bogie import wheelset
from lib.kit import box, cut, grid, grown, lathe, plate, rod, round_rect, rounded, tube
from lib.skin import Skin, Surface

from plan import *  # noqa: F403


# ── On the roof ───────────────────────────────────────────────────────────

AIR_X, AIR_Y, AIR_Z = (-2.38, 1.02), (3.69, 3.905), (0.665, 0.615)      # the air conditioning, upright at one end and sloping at the other


class Flank(Surface):
    """One leaning side of it, over (x, y)."""

    def __init__(self, side):
        self.side = self.turn = side

    def base(self, u, v):
        u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float))
        return np.stack([u, v, self.side * np.interp(v, AIR_Y, AIR_Z)], -1)


def roof(kit):
    air(kit)
    # Beside it a duct to a box with a slot at its end, on the left [2], [6].
    lid = AIR.but(colour="#9aa2a7")
    box(kit, "body", -3.06, -2.42, 3.62, 3.866, -0.86, -0.34, lid, 0.012)
    box(kit, "body", -3.38, -3.05, 3.61, 3.890, -0.90, -0.30, lid, 0.012)
    box(kit, "body", -3.383, -3.377, 3.695, 3.735, -0.86, -0.34, DARK, 0)
    for x, way in ((5.12, 1), (-5.12, -1)):
        fan = [(0.300, -0.05), (0.300, 0.035), (0.362, 0.040), (0.370, 0.058), (0.352, 0.082), (0.28, 0.104), (0.15, 0.116), (0, 0.118)]
        lathe(kit, "body", (x, ROOF_M, 0), (0, 1, 0), fan, AIR.but(colour="#aeb6bc"), 36, crease=30)
        for t in np.arange(6) * np.pi / 3 if kit.fine > 0.5 else ():
            lathe(kit, "body", (x + 0.27 * np.cos(t), ROOF_M + 0.103, 0.27 * np.sin(t)), (0, 1, 0), [(0.010, 0), (0, 0.007)], ALU, 6, crease=180)
        aerial(kit, 7.09 * way, way)
        # The whistle, left of who leads here.
        w = (7.165 * way, 3.66, -0.590 * way)
        dark = Paint("#33312f", 0.5, 0.3, 0.7)
        lathe(kit, "body", w, (0, 1, 0), [(0.045, 0), (0.045, 0.085), (0.080, 0.088), (0.080, 0.100), (0.050, 0.104), (0.046, 0.175), (0.060, 0.180), (0.056, 0.200), (0.030, 0.206), (0, 0.206)], dark, 14)
        tube(kit, "body", [(7.12 * way, 3.70, -0.36 * way), (7.13 * way, 3.80, -0.42 * way), (7.15 * way, 3.80, -0.50 * way), (7.16 * way, 3.70, -0.55 * way)], 0.016, dark, 6, 3)
        for a, b in ((4.57, 4.70), (4.90, 5.04)):           # irons to climb up by, on the right of who leads the other way
            y, z = 3.575, 0.955 * -way
            tube(kit, "body", [(a * way, y, z), (a * way, y + 0.085, z + 0.012 * -way), (b * way, y + 0.085, z + 0.012 * -way), (b * way, y, z)], 0.010, Paint("#5b5d5e", 0.4, 0.5, 0.5), 6, 0)


def air(kit):
    x0, x1 = AIR_X
    y0, y1 = AIR_Y
    slope = 0.19
    for s in (1, -1):
        skin = Flank(s)
        holes = []
        for a in (-2.265, -1.795, -1.325):
            hole = round_rect(a, 3.752, a + 0.43, 3.874, 0.012, 2)
            holes.append(hole)
            skin.sweep(kit, "body", hole, [(0, -0.025), (0, 0.005), (0.014, 0.005), (0.016, 0)], AIR.but(colour="#70777b"))
            skin.panel(kit, "body", grown(hole, 0.002), DARK, h=-0.022, step=(3, 3))
            if kit.fine > 0.5:
                for i in range(12):
                    q = a + 0.018 + i * 0.0358
                    skin.panel(kit, "body", [(q - 0.004, 3.754), (q + 0.004, 3.754), (q + 0.004, 3.872), (q - 0.004, 3.872)], AIR.but(colour="#7f868a"), h=-0.008, step=(3, 3))
                for i in range(4):
                    q = 3.776 + i * 0.024
                    skin.panel(kit, "body", [(a, q - 0.003), (a + 0.43, q - 0.003), (a + 0.43, q + 0.003), (a, q + 0.003)], AIR.but(colour="#7f868a"), h=-0.007, step=(3, 3))
        skin.panel(kit, "body", [(x0 + 0.04, y0), (x1, y0), (x1 - slope, y1), (x0 + 0.075, y1)], AIR, holes, step=(0.8, 1))
        skin.line(kit, "body", [(x0 + 0.05, 3.722), (x1 - 0.04, 3.722)], GAP.but(colour="#6d7376"), wide=0.007)
        for q in (-0.86, 0.10):
            skin.line(kit, "body", [(q, 3.70), (q, y1)], GAP.but(colour="#6d7376"), wide=0.008)
    w0, w1 = AIR_Z
    for rows, out in (([[(x0 + 0.04, y0, -w0), (x0 + 0.04, y0, w0)], [(x0 + 0.075, y1, -w1), (x0 + 0.075, y1, w1)]], (-1, 0, 0)), ([[(x1, y0, -w0), (x1, y0, w0)], [(x1 - slope, y1, -w1), (x1 - slope, y1, w1)]], (1, 0.5, 0)),
                      ([[(x0 + 0.075, y1, -w1), (x0 + 0.075, y1, w1)], [(x1 - slope, y1, -w1), (x1 - slope, y1, w1)]], (0, 1, 0)), ([[(x0 + 0.04, y0, -w0), (x0 + 0.04, y0, w0)], [(x1, y0, -w0), (x1, y0, w0)]], (0, -1, 0))):
        grid(kit, "body", rows, AIR, out=out, whole=True)
    # Lids on top, their catches, and the edge that stands over the sides.
    for a, b in ((x0 + 0.10, -1.32), (-1.29, -0.88), (-0.84, 0.07), (0.12, x1 - slope - 0.02)):
        # Without an underside, whose shadow would come through so thin a sheet.
        plate(kit, "body", [(a, -w1 + 0.012), (b, -w1 + 0.012), (b, w1 - 0.012), (a, w1 - 0.012)], 0.012, lambda u, v, h: np.stack([u, y1 + np.asarray(h, float), v], -1), AIR.but(colour="#c4c8ca"), edge=0.004)
    for x in (0.27, 0.62) if kit.fine > 0.5 else ():
        for z in (-0.33, 0.33):
            tube(kit, "body", [(x, y1 + 0.010, z - 0.09), (x, y1 + 0.045, z - 0.08), (x, y1 + 0.045, z + 0.08), (x, y1 + 0.010, z + 0.09)], 0.008, Paint("#6f7274", 0.4, 0.5, 0.5), 5, 0)
    for x in (-2.0, -0.9, 0.2, 0.8):                        # its feet on the ribs
        for s in (1, -1):
            box(kit, "body", x - 0.05, x + 0.05, 3.63, 3.70, s * 0.56, s * 0.64, AIR.but(colour="#8b9094", grime=1), 0.004)


def aerial(kit, x, way):
    """The train radio's: a cone on a plate that stands on legs over the ribs."""
    dark, white = Paint("#3d3f40", 0.5, 0.3, 0.8), Paint("#8f9698", 0.6, 0, 0.8)
    box(kit, "body", x - 0.17, x + 0.17, 3.800, 3.808, -0.28, 0.28, dark, 0.002)
    for dx in (-0.14, 0.14):
        for z in (-0.25, -0.09, 0.09, 0.25):
            box(kit, "body", x + dx - 0.012, x + dx + 0.012, 3.70, 3.802, z - 0.012, z + 0.012, dark, 0)
    lathe(kit, "body", (x, 3.806, 0), (0, 1, 0), [(0.105, 0), (0.105, 0.016), (0.075, 0.026), (0.070, 0.050), (0.064, 0.060), (0.050, 0.265), (0.044, 0.285), (0.022, 0.294), (0, 0.295)], white, 20)
    if kit.fine > 0.5:
        for t in np.arange(8) * np.pi / 4:
            lathe(kit, "body", (x + 0.09 * np.cos(t), 3.822, 0.09 * np.sin(t)), (0, 1, 0), [(0.010, 0), (0, 0.010)], ALU, 5, crease=180)


# ── Under the floor ───────────────────────────────────────────────────────

def under(kit):
    box(kit, "body", -7.46, 7.46, 1.062, 1.150, -0.85, 0.85, UNDER, 0)
    for s in (1, -1):                                       # beside that the floor stops at the wells of the doors
        ends = [-7.46, DOORS[1][0] - 0.06, DOORS[1][1] + 0.06, DOORS[0][0] - 0.06, DOORS[0][1] + 0.06, 7.46]
        for a, b in zip(ends[::2], ends[1::2]):
            box(kit, "body", *sorted((-s * a, -s * b)), 1.062, 1.150, s * 0.85, s * 1.398, UNDER, 0)
        for a, b in DOORS:                                  # and behind those it goes down
            box(kit, "body", *sorted((-s * (a - 0.07), -s * (b + 0.07))), HEM_LOW + 0.004, 1.075, s * 0.832, s * 0.852, UNDER, 0)
    for z in (-0.42, 0.42):
        box(kit, "body", -7.7, 7.7, 0.93, 1.07, z - 0.05, z + 0.05, UNDER, 0)
    for x in (BOGIE_GAP / 2, -BOGIE_GAP / 2):
        box(kit, "body", x - 0.30, x + 0.30, 0.955, 1.07, -0.82, 0.82, UNDER, 0.01)
    left(kit)
    right(kit)
    middle(kit)
    for x in (BOGIE_GAP / 2, -BOGIE_GAP / 2):
        bogie(kit, x, 1 if x < 0 else -1)
    for x, z in ((6.13, -1), (-6.13, 1), (-6.745, -1), (6.745, 1)):           # irons to climb in by, under each door
        for dx in (-0.115, 0.115):
            box(kit, "body", x + dx - 0.006, x + dx + 0.006, 0.44, HEM_LOW + 0.01, z * 1.20, z * 1.25, IRON, 0.002)
        for y in (0.445, 0.69):
            box(kit, "body", x - 0.115, x + 0.115, y - 0.005, y + 0.005, z * 1.20, z * 1.25, IRON, 0.002)
    for e in (1, -1):                                       # sockets behind the corners
        for s in (1, -1):
            box(kit, "body", e * 7.20, e * 7.42, 0.70, 0.86, s * 1.16, s * 1.22, UNDER.but(colour="#55514a"), 0.006)
            for y in (0.885, 0.675):
                for k in range(3):
                    box(kit, "body", e * (7.225 + 0.065 * k), e * (7.275 + 0.065 * k), y - 0.018, y + 0.018, s * 1.17, s * 1.23, Paint("#7c2a22", 0.6, 0, 0.8), 0.004)
            box(kit, "body", e * 7.24, e * 7.38, 1.00, 1.07, s * 0.9, s * 1.15, UNDER, 0)


def case(kit, side, x0, x1, y0, y1, z0, z1, paint=BOX, doors=1, r=0.012):
    """A box of apparatus with lids and catches on the face one sees."""
    box(kit, "body", x0, x1, y0, y1, side * z0, side * z1, paint, r)
    for x in (x0 + 0.05, x1 - 0.05):
        box(kit, "body", x - 0.02, x + 0.02, y1 - 0.01, 1.07, side * (z1 - 0.10), side * (z1 - 0.03), paint.but(grime=1), 0)
    wide = (x1 - x0) / doors
    for i in range(doors):
        a, b = x0 + wide * i + 0.018, x0 + wide * (i + 1) - 0.018
        box(kit, "body", a - 0.006, b + 0.006, y0 + 0.014, y1 - 0.024, side * z1, side * (z1 + 0.002), GAP, 0)
        box(kit, "body", a, b, y0 + 0.02, y1 - 0.03, side * z1, side * (z1 + 0.012), paint, 0.004)
        if kit.fine < 0.5:
            continue
        bare = paint.but(colour="#6e716c", metal=0.35)
        for x in (a + 0.05, b - 0.05):                      # catches at the top, hinges at the foot
            box(kit, "body", x - 0.012, x + 0.012, y1 - 0.075, y1 - 0.012, side * z1, side * (z1 + 0.024), bare, 0.003)
            rod(kit, "body", (x - 0.030, y0 + 0.020, side * (z1 + 0.012)), (x + 0.030, y0 + 0.020, side * (z1 + 0.012)), 0.009, bare, 7)
        if b - a > 0.30:
            for x in (a + 0.022, (a + b) / 2, b - 0.022):
                for y in (y0 + 0.055, y1 - 0.065):
                    lathe(kit, "body", (x, y, side * (z1 + 0.012)), (0, 0, side), [(0.009, 0), (0, 0.006)], bare, 6, crease=180)


def left(kit):
    """As [2] has it: the tank, the brake's valves, a frame with a filter, a box with two windows, the extinguisher and one more box."""
    s = -1
    tank = [(-0.29, 0.30), (0.29, 0.30), (0.33, 0.36), (0.33, 0.80), (0.27, 0.89), (-0.27, 0.89), (-0.33, 0.80), (-0.33, 0.36)]
    plate(kit, "body", rounded(tank, 0.05, 3), 1.39, lambda u, v, h: np.stack([2.26 + np.asarray(h, float), v, s * 0.90 + u], -1), BOX, edge=0.02, back=True)
    for x in (3.41, 2.545):
        box(kit, "body", x - 0.028, x + 0.028, 0.215, 1.07, s * 1.232, s * 1.246, BOX.but(colour="#858c8c"), 0.003)
        box(kit, "body", x - 0.028, x + 0.028, 0.875, 0.905, s * 0.58, s * 1.24, BOX, 0.002)
    box(kit, "body", 2.18, 3.69, 0.215, 0.290, s * 0.60, s * 1.20, BOX.but(colour="#7f8686"), 0.008)
    case(kit, s, 1.69, 2.06, 0.48, 0.90, 0.75, 1.20)
    flat = Skin(s, lambda y: np.full(np.shape(y), 1.212))
    flat.panel(kit, "mark-valves", round_rect(1.755, 0.70, 1.995, 0.79, 0), None, h=0.0025, step=(3, 3))
    case(kit, s, 0.50, 1.02, 0.56, 0.98, 0.70, 1.18)
    for x in (0.49, 1.13):
        box(kit, "body", x - 0.015, x + 0.015, 0.36, 1.07, s * 0.80, s * 1.10, BOX.but(colour="#6d7170", grime=1), 0)
    box(kit, "body", 0.48, 1.14, 0.355, 0.385, s * 0.80, s * 1.10, BOX.but(colour="#6d7170", grime=1), 0.004)
    case(kit, s, 0.07, 0.20, 0.46, 0.95, 0.95, 1.20)
    ring = [(0.33 + 0.075 * np.cos(t), 0.83 + 0.11 * np.sin(t), s * (1.10 + 0.012 * t)) for t in np.linspace(0, 11, 18)]
    tube(kit, "body", ring, 0.013, Paint("#8a8f8f", 0.5, 0.2, 0.8), 5, 2)
    case(kit, s, -2.05, -0.75, 0.38, 0.985, 0.60, 1.21, doors=1)
    for a, b, c, d in ((-1.38, -1.18, 0.60, 0.83), (-1.84, -1.62, 0.58, 0.84)):
        box(kit, "body", a, b, c, d, s * 1.216, s * 1.226, Paint("#1a211f", 0.1, 0, 0.3), 0.002)
    box(kit, "body", -1.90, -1.56, 0.545, 0.555, s * 1.215, s * 1.236, BOX, 0.002)
    case(kit, s, -2.35, -2.11, 0.48, 0.88, 0.95, 1.18)
    lathe(kit, "body", (-2.65, 0.375, s * 1.09), (0, 1, 0), [(0.0, 0), (0.105, 0), (0.118, 0.012), (0.118, 0.50), (0.085, 0.555), (0.04, 0.58), (0, 0.585)], BOX.but(colour="#9aa1a1"), 18)
    case(kit, s, -3.54, -2.785, 0.385, 0.99, 0.62, 1.20, doors=1)
    box(kit, "body", -3.52, -2.85, 0.965, 1.02, s * 1.0, s * 1.215, DARK, 0)
    for y, a, b in ((0.99, 1.55, 3.2), (0.955, 0.2, 2.0), (1.0, -2.5, 0.3)):
        tube(kit, "body", [(a, y, s * 1.27), (b, y, s * 1.27)], 0.016, IRON, 6, 0)
    for x in (2.15, 1.35, -0.2, -2.9):
        rod(kit, "body", (x - 0.03, 0.985, s * 1.26), (x + 0.03, 0.985, s * 1.26), 0.030, Paint("#6b6a63", 0.5, 0.3, 0.8), 8)


def right(kit):
    """As [5] has it: boxes at one end, the silencer, pipes, and the radiator with its fan."""
    s, soot = 1, Paint("#5d5148", 0.7, 0.1, 1.0)
    X = lambda *q: sorted(-x for x in q)                    # [5] shows the other end
    rod(kit, "body", (-4.92, 0.80, 0.70), (-4.60, 0.80, 0.70), 0.115, soot, 16, edge=0.03)
    case(kit, s, *X(3.80, 3.42), 0.48, 0.90, 0.75, 1.20)
    case(kit, s, *X(4.14, 3.81), 0.62, 0.91, 0.80, 1.16)
    case(kit, s, *X(2.87, 2.24), 0.42, 0.88, 0.70, 1.20)
    drum = [(0, 0), (0.17, 0), (0.20, 0.03), (0.215, 0.06), (0.235, 0.075), (0.245, 0.10), (0.245, 0.80), (0.235, 0.825), (0.215, 0.84), (0.19, 0.87), (0, 0.90)]
    lathe(kit, "body", (-0.86, 0.645, 0.90), (1, 0, 0), drum, Paint("#756a5f", 0.6, 0.3, 1.0), 26)
    for x in (-0.70, -0.15):
        lathe(kit, "body", (x, 0.645, 0.90), (1, 0, 0), [(0.246, 0), (0.254, 0.004), (0.254, 0.036), (0.246, 0.04)], soot, 26)
        box(kit, "body", x, x + 0.04, 0.88, 1.07, 0.80, 1.0, soot, 0)
    tube(kit, "body", [(0.03, 0.645, 0.90), (0.12, 0.62, 0.90), (0.16, 0.50, 0.90), (0.16, 0.36, 0.95), (0.26, 0.295, 1.00), (1.00, 0.295, 1.00)], 0.052, soot, 10, 3)
    tube(kit, "body", [(-0.40, 0.40, 0.85), (-0.40, 0.295, 0.85), (-0.30, 0.27, 0.80)], 0.045, soot, 10, 2)
    for x in (-0.48, -0.05):
        box(kit, "body", x - 0.035, x + 0.035, 0.72, 1.07, 1.02, 1.10, soot, 0.004)
    # The radiator: its fan in a round duct behind, louvres beside it.
    box(kit, "body", 0.22, 0.27, 0.21, 1.07, 1.08, 1.14, soot, 0.004)
    lathe(kit, "body", (0.62, 0.62, 0.86), (0, 0, 1), [(0.325, -0.20), (0.325, 0.10), (0.318, 0.15), (0.300, 0.14), (0.300, -0.20)], soot, 30)
    lathe(kit, "body", (0.62, 0.62, 0.80), (0, 0, 1), [(0.300, 0), (0, 0.001)], DARK, 24)
    for t in np.arange(6) * np.pi / 3:
        d = np.array([np.cos(t), np.sin(t), 0])
        rod(kit, "body", np.array([0.62, 0.62, 0.90]) + d * 0.05, np.array([0.62, 0.62, 0.90]) + d * 0.28, 0.028, UNDER, 5)
    rod(kit, "body", (0.62, 0.62, 0.80), (0.62, 0.62, 0.95), 0.070, soot, 12)
    box(kit, "body", 1.02, 1.72, 0.36, 1.06, 0.55, 1.16, soot, 0.008)
    for i in range(14 if kit.fine > 0.5 else 0):
        y = 0.40 + i * 0.046
        box(kit, "body", 1.05, 1.69, y, y + 0.022, 1.158, 1.172, soot.but(colour="#4c423a"), 0)
    for x in (1.03, 1.37, 1.71):
        box(kit, "body", x - 0.014, x + 0.014, 0.36, 1.06, 1.16, 1.182, soot, 0.003)
    case(kit, s, 1.95, 2.55, 0.42, 0.95, 0.70, 1.17, soot.but(colour="#7a7267"))
    case(kit, s, 2.75, 3.45, 0.42, 0.98, 0.62, 1.18, soot.but(colour="#7a7267"), doors=2)
    for y, a, b in ((0.985, -3.9, -1.0), (0.985, 1.5, 3.9)):
        tube(kit, "body", [(a, y, 1.27), (b, y, 1.27)], 0.016, IRON, 6, 0)
    for x, low in ((-3.30, 0.52), (-3.05, 0.60), (-1.95, 0.55), (-1.12, 0.48), (1.85, 0.40), (2.65, 0.48), (3.62, 0.44)):       # pipes and cables down to them
        tube(kit, "body", [(x, 1.06, 1.12), (x + 0.01, 0.90, 1.14), (x - 0.05, low + 0.15, 1.10), (x - 0.12, low, 0.90)], 0.018, HOSE if x < 0 else IRON, 6, 4)
        rod(kit, "body", (x - 0.02, 0.965, 1.13), (x + 0.03, 0.965, 1.13), 0.030, soot, 8)
    for x in (-3.28, -1.70, 2.65):
        box(kit, "body", x - 0.05, x + 0.05, 0.70, 0.90, 0.95, 1.10, soot.but(colour="#6b6259"), 0.008)
        rod(kit, "body", (x, 0.66, 1.02), (x, 0.70, 1.02), 0.035, IRON, 10)


def middle(kit):
    """Engine, converter and shaft between the boxes. ASSUMED; one sees that something dark is there."""
    box(kit, "body", -1.55, 0.05, 0.34, 1.00, -0.42, 0.36, UNDER, 0.03)
    box(kit, "body", 0.05, 0.75, 0.38, 0.92, -0.32, 0.28, UNDER, 0.05)
    box(kit, "body", 0.75, 1.60, 0.34, 0.86, -0.30, 0.26, UNDER, 0.05)
    rod(kit, "body", (1.60, 0.56, 0), (4.35, 0.46, 0), 0.060, IRON, 10)
    box(kit, "body", -3.6, -1.7, 0.50, 1.0, -0.50, 0.45, UNDER, 0.03)
    for x in (1.95, 3.6, -3.8, 3.9):
        box(kit, "body", x - 0.03, x + 0.03, 0.96, 1.07, -1.2, 1.2, UNDER, 0)


def bogie(kit, at, inward):
    """A welded frame with a leg either side of each axle box, which stands on rubber; a bolster on two air springs, with rods to the body [2], [5]."""
    whole, half_, F, near = kit.fine, AXLE_GAP / 2, BOGIE, kit.fine > 0.5
    kit.fine *= 0.62
    r, z0, dark = WHEEL_R, 0.86, Paint("#292623", 0.75, 0, 0.9)
    for s in (1, -1):
        P = lambda x, y, h: (at + x, y, s * (z0 + h))
        put = lambda x, y, h: np.stack([at + np.asarray(x, float), y, s * (z0 + np.asarray(h, float))], -1)
        o, i = half_ + 0.255, half_ - 0.245                 # its outer and inner legs
        frame = [(-o - 0.12, 0.66), (-o - 0.10, 0.52), (-o + 0.05, 0.175), (-o + 0.115, 0.175), (-o + 0.115, 0.60), (-i - 0.115, 0.60), (-i - 0.115, 0.175), (-i - 0.05, 0.175), (-i + 0.14, 0.40), (-0.33, 0.305), (0.33, 0.305),
                 (i - 0.14, 0.40), (i + 0.05, 0.175), (i + 0.115, 0.175), (i + 0.115, 0.60), (o - 0.115, 0.60), (o - 0.115, 0.175), (o - 0.05, 0.175), (o + 0.10, 0.52), (o + 0.12, 0.66), (o + 0.07, 0.775), (0.80, 0.775), (0.55, 0.700), (-0.55, 0.700), (-0.80, 0.775), (-o - 0.07, 0.775)]
        plate(kit, "body", rounded(frame, 0.012, 2), 0.125, put, F, edge=0.008, back=True)
        if near:                                            # its flange along the top, and round the ends
            rim = np.array([(-o - 0.12, 0.66), (-o - 0.07, 0.775), (-0.80, 0.775), (-0.55, 0.700), (0.55, 0.700), (0.80, 0.775), (o + 0.07, 0.775), (o + 0.12, 0.66)])
            for a, b in zip(rim, rim[1:]):
                d = (b - a) / np.linalg.norm(b - a)
                q = np.array([-d[1], d[0]]) * 0.010
                plate(kit, "body", np.array([a - q, b - q, b + q, a + q]), 0.150, lambda u, v, h: put(u, v, h - 0.004), F, edge=0.003, back=True)
        for e in (-1, 1):
            x = e * half_
            # The axle box with its cover, its rubber on both sides, and the bar that ties the legs.
            plate(kit, "body", rounded([(x - 0.120, 0.30), (x + 0.120, 0.30), (x + 0.128, 0.55), (x + 0.06, 0.585), (x - 0.06, 0.585), (x - 0.128, 0.55)], 0.025, 2), 0.135, lambda u, v, h: put(u, v, h + 0.015), F.but(colour="#7a6d5d"), edge=0.012, back=True)
            lathe(kit, "body", P(x, 0.435, 0.148), (0, 0, s), [(0.090, 0), (0.090, 0.012), (0.075, 0.018), (0.060, 0.010), (0, 0.010)], F.but(colour="#5b5349"), 16)
            for k in range(3 if near else 0):
                t = np.pi / 2 + k * 2 * np.pi / 3
                lathe(kit, "body", P(x + 0.036 * np.cos(t), 0.435 + 0.036 * np.sin(t), 0.156), (0, 0, s), [(0.024, 0), (0.016, 0.013), (0, 0.015)], F.but(colour="#6b6155"), 8)
            for d in (-1, 1):
                for k in range(3):
                    box(kit, "body", at + x + d * (0.128 + k * 0.012), at + x + d * (0.134 + k * 0.012), 0.33 - k * 0.02, 0.56, s * (z0 + 0.02), s * (z0 + 0.12), dark, 0)
            rod(kit, "body", P(x - 0.21, 0.215, 0.062), P(x + 0.21, 0.215, 0.062), 0.036, F, 10)
            # A brake block and its hanger, on the inner side of the wheel only.
            c = x - e * (r + 0.045)
            box(kit, "body", at + c - 0.035, at + c + 0.035, 0.32, 0.56, s * (GAUGE_M / 2 - 0.01), s * (GAUGE_M / 2 + 0.10), IRON, 0.012)
            box(kit, "body", at + c - e * 0.05 - 0.02, at + c - e * 0.05 + 0.02, 0.38, 0.80, s * (GAUGE_M / 2 + 0.02), s * (GAUGE_M / 2 + 0.07), F, 0.006)
            if (e > 0) == (inward < 0):                     # a guard before the outer wheel, just off the rail
                box(kit, "body", at + x + e * (r + 0.09) - 0.015, at + x + e * (r + 0.09) + 0.015, 0.075, 0.70, s * (GAUGE_M / 2 - 0.02), s * (GAUGE_M / 2 + 0.08), F, 0.006)
                box(kit, "body", at + x + e * 0.20, at + x + e * (r + 0.09), 0.62, 0.70, s * (GAUGE_M / 2 + 0.02), s * (z0 + 0.03), F, 0.006)
        # The air spring in its pot, the bolster's end over it.
        lathe(kit, "body", P(0, 0.545, 0.02), (0, 1, 0), [(0, 0), (0.245, 0), (0.262, 0.018), (0.262, 0.030)], F, 22)
        lathe(kit, "body", P(0, 0.572, 0.02), (0, 1, 0), [(0.240, 0), (0.262, 0.035), (0.262, 0.090), (0.240, 0.125)], dark, 22)
        lathe(kit, "body", P(0, 0.660, 0.02), (0, 1, 0), [(0.268, 0), (0.282, 0.012), (0.282, 0.145), (0.262, 0.165), (0.18, 0.168)], F.but(colour="#8a8779"), 24)
        arm = [(-0.17, 0.825), (0.17, 0.825), (0.13, 0.955), (-0.13, 0.955)]
        plate(kit, "body", arm, 0.20, lambda u, v, h: put(u, v, h), F.but(colour="#8a8779"), edge=0.012, back=True)
        # The rod that pulls the car, in rubber at both ends, and its lug on the body.
        a, b = -inward * 0.92, -inward * 0.31
        for x, q in ((a, 0.078), (b, 0.072)):
            rod(kit, "body", P(x, 0.690, 0.10), P(x + inward * 0.050, 0.690, 0.10), q, dark, 14)
            rod(kit, "body", P(x + inward * 0.052, 0.690, 0.10), P(x + inward * 0.068, 0.690, 0.10), q * 1.02, F, 14)
        rod(kit, "body", P(a, 0.690, 0.10), P(b, 0.690, 0.10), 0.034, F, 12)
        plate(kit, "body", rounded([(a - inward * 0.02, 0.59), (a - inward * 0.02, 1.06), (a - inward * 0.20, 1.06), (a - inward * 0.12, 0.59)], 0.02, 2) if inward > 0 else rounded([(a + 0.02, 0.59), (a + 0.12, 0.59), (a + 0.20, 1.06), (a + 0.02, 1.06)], 0.02, 2),
              0.13, lambda u, v, h: put(u, v, h + 0.03), UNDER.but(colour="#4a453e"), edge=0.005, back=True)
        # The brake's cylinder over the inner wheel, a damper, a hose.
        c = inward * 0.93
        rod(kit, "body", P(c - 0.12, 0.815, 0.02), P(c + 0.13, 0.815, 0.02), 0.088, F.but(colour="#7a6f60"), 16, edge=0.02)
        rod(kit, "body", P(c - inward * 0.13, 0.815, 0.02), P(c - inward * 0.36, 0.800, 0.02), 0.026, IRON, 8)
        if near:
            tube(kit, "body", [P(c + inward * 0.16, 0.86, 0.06), P(c + inward * 0.26, 0.78, 0.10), P(c + inward * 0.30, 0.55, 0.12), P(c + inward * 0.27, 0.32, 0.10)], 0.013, HOSE, 5, 4)
            tube(kit, "body", [P(-0.95, 0.80, 0.02), P(-0.60, 0.735, 0.03), P(0.60, 0.735, 0.03), P(0.95, 0.80, 0.02)], 0.011, IRON, 5, 0)
    for e in (-1, 1):
        x = at + e * half_
        wheelset(kit, "body", x, r, GAUGE_M, WHEEL, TREAD, sides=30)
        if inward > 0 or e > 0:                             # a gear case on the driven axles
            box(kit, "body", x - 0.24, x + 0.24, 0.20, 0.68, -0.16, 0.20, UNDER, 0.06)
    for x in (-0.30, 0.30):
        rod(kit, "body", (at + x, 0.50, -z0), (at + x, 0.50, z0), 0.075, F, 12)
    box(kit, "body", at - 0.17, at + 0.17, 0.80, 0.955, -z0 - 0.02, z0 + 0.02, F, 0.01)
    kit.fine = whole


# ── Inside ────────────────────────────────────────────────────────────────

LAMP_SCALE = 5                                             # what stands inside has, instead of its dirt, how high the lamps over it are: metres in this many


def saloon(kit):
    """Long seats either side as in 356 after its renewal [JRW_Kiha120-356_Inside.jpg, MaedaAkihiko, CC BY-SA 4.0], curtains at the windows, straps, and the room of the toilet."""
    lamps, top, inner = 3.27, 3.36, 1.295
    L = lamps / LAMP_SCALE
    C = lambda c: Paint(c, grime=L)
    wall, ceiling, ground, seat, dark, pole, cloth, steel = (C(c) for c in ("#d3d1c4", "#cdcdc6", "#7a7263", "#2a6347", "#2e3a35", "#d79a1c", "#aeb491", "#a5a8a6"))
    lit = lambda rows, paint, out: grid(kit, "lit", rows, paint, out=out, whole=True)
    for s in (1, -1):
        X = lambda *xs, m=-s: (lambda o: o[0] if len(o) == 1 else o)(sorted(x * m for x in xs))
        views = [(x0, x1, *WINDOW_Y, WINDOW_R, 0.060) for k, (x0, x1) in enumerate(WINDOWS) if s > 0 or k < 5]
        views += [(*SMALL_WINDOW, 0.10, 0.060), (*DRIVERS_WINDOW, 0.17, 0.062), *((x0 - 0.01, x1 + 0.01, FLOOR_M + 0.002, DOOR_Y[1], 0.01, 0.0) for x0, x1 in DOORS)]
        holes = [grown(round_rect(X(x0, x1)[0], y0, X(x0, x1)[1], y1, r), -d) for x0, x1, y0, y1, r, d in views]
        v, f = cut([(-7.70, FLOOR_M), (7.70, FLOOR_M), (7.70, top), (-7.70, top)], holes)
        kit.add("lit", np.c_[v, np.full(len(v), s * inner)], [tuple(t)[::-s] for t in f], wall)
        # Curtains drawn back to both edges of each window, tied lower down.
        for k, (x0, x1) in enumerate(WINDOWS):
            if s < 0 and k > 4:
                continue
            for q, d in ((x0 + 0.055, 1), (x1 - 0.055, -1)):
                rows = []
                for y, w in ((3.00, 0.13), (2.70, 0.12), (2.35, 0.085), (2.15, 0.065), (1.93, 0.09)):
                    rows.append([(X(q + d * w * u), y, s * (inner - 0.03 - 0.018 * (i % 2))) for i, u in enumerate(np.linspace(0, 1, 6))])
                lit(rows, cloth, (0, 0, s))
        benches(kit, s, X, inner, seat, dark, pole)
        # Racks, bars and straps.
        rod(kit, "lit", (-5.3, 3.00, s * 0.62), (5.3, 3.00, s * 0.62), 0.014, steel, 6)
        for x in np.arange(-4.9, 5.0, 0.35):
            if kit.fine > 0.5 and not (s < 0 and x < TOILET[1] + 0.1):
                box(kit, "lit", x - 0.004, x + 0.004, 2.80, 3.00, s * 0.62 - 0.012, s * 0.62 + 0.012, C("#6d8a64"), 0)
                t = np.linspace(0, 2 * np.pi, 9)
                tube(kit, "lit", np.c_[np.full(9, x), 2.745 + 0.058 * np.cos(t), s * 0.62 + 0.058 * np.sin(t)], 0.009, C("#dca62e"), 4, 0)
        box(kit, "lit", -5.2, 5.2, 2.985, 3.005, s * 1.05, s * inner, steel, 0) if s > 0 else box(kit, "lit", TOILET[1], 5.2, 2.985, 3.005, s * 1.05, s * inner, steel, 0)
        box(kit, "lamp", -6.9, 6.9, lamps, lamps + 0.04, s * 0.40, s * 0.52, wall, 0)
        for x in (5.44, -6.26):                             # yellow poles at the doors
            tube(kit, "lit", [(X(x), FLOOR_M, s * 0.98), (X(x), 2.9, s * 0.98), (X(x), 3.05, s * 1.10)], 0.019, pole, 7, 2)
    lit([[(x, top, -inner), (x, top, inner)] for x in (-7.65, 7.65)], ceiling, (0, -1, 0))
    lit([[(x, FLOOR_M, z) for z in (-1.12, 1.12)] for x in (-7.70, 7.70)], ground, (0, 1, 0))
    for s in (1, -1):
        lit([[(x, FLOOR_M, z) for z in (s * 1.12, s * inner)] for x in sorted((-s * DOORS[0][0], -s * DOORS[1][1]))], ground, (0, 1, 0))
    # The toilet's room.
    b0, b1 = TOILET
    lit([[(b0, y, -0.28), (b1, y, -0.28)] for y in (FLOOR_M, top)], wall, (0, 0, 1))
    for x, e in ((b0, -1), (b1, 1)):
        lit([[(x, y, -inner), (x, y, -0.28)] for y in (FLOOR_M, top)], wall, (e, 0, 0))
    box(kit, "lit", -4.75, -3.95, FLOOR_M, 3.1, -0.285, -0.27, C("#c6cbc6"), 0)


def benches(kit, s, X, inner, seat, dark, pole):
    """Runs of green seats along the wall, with a rounded screen at each end."""
    runs = [(3.05, 5.25), (0.15, 2.95), (-2.75, 0.05)] + ([(-5.40, -2.85)] if s > 0 else [])
    box_ = lambda x0, x1, y0, y1, z0, z1, paint: box(kit, "lit", *X(x0, x1), y0, y1, s * z0, s * z1, paint, 0.02)
    for x0, x1 in runs:
        box_(x0, x1, 1.58, 1.69, 0.80, inner - 0.02, seat)
        box_(x0, x1, 1.70, 2.06, inner - 0.12, inner - 0.02, seat)
        box_(x0 + 0.02, x1 - 0.02, FLOOR_M + 0.06, 1.58, 0.92, inner - 0.02, dark)
        for x in (x0, x1):
            shape = rounded([(0.72, 1.45), (inner, 1.45), (inner, 2.25), (1.12, 2.25), (0.80, 1.95)], [0.05, 0, 0, 0.22, 0.18], 4)
            plate(kit, "lit", shape, 0.03, lambda u, v, h, x=x: np.stack([np.asarray(X(x) - 0.015 + h, float) * np.ones(np.shape(u)), v, s * np.asarray(u)], -1), dark, edge=0, back=True)
