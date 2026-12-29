"""Where everything is on the UQE 3500, in car metres: x from the inner end towards the cab, y up from the rail head, z right.

Sources as in trains/cp-uqe-3500/profile.yaml. Lengths, bogies, width, height and floors are written on the dimensioned
drawing [1]; doors, windows, louvres, skirts and livery were scaled off it and measured on photographs whose cameras were
solved from it, to 0.05 m; the seams of the front were measured the same way on [3]. ASSUMED is marked where it stands.
"""
import numpy as np

from lib.kit import Paint, inside  # noqa: F401

MOTOR_M, TRAILER_M = 26.9, 26.4
HALF_M, ROOF_M = 2.926 / 2, 4.3
BOGIE_IN = {"motor": 3.45, "trailer": 3.2}
AXLE_GAP = {"motor": 2.45, "trailer": 2.4}
WHEEL_R = {"motor": 0.46, "trailer": 0.425}
GAUGE_M = 1.668
CONTACT_WIRE_M = 5.5
EAR = 3.915                                                # the top of the red on either side of the brow
SEAM_BACK = MOTOR_M - 1.30                                  # where the moulded front ends
LOW, SOLE, FLAT, CANT, DECK = 0.26, 0.97, 3.25, 3.39, 3.93
UPPER, WALL_TOP = (2.96, 3.68), 2.9

CARS = {
    "motor": dict(
        length=MOTOR_M, ends=(0.39, SEAM_BACK), doors=(6.58, 19.95), door_half=0.795, glass=(8.76, 17.65),
        panes=(9.95, 11.73, 13.22, 14.72, 16.22),
        floor=[(0.39, 0.51), (1.0, 0.51), (1.45, 0.95), (4.9, 0.95), (5.2, 0.51), (8.06, 0.51), (8.37, LOW), (18.18, LOW), (18.55, 0.51), (21.6, 0.51), (21.88, 0.93), (24.98, 0.93), (25.06, 0.66), (SEAM_BACK, 0.66)],
        air=[(19.28, 21.59)]),
    "trailer": dict(
        length=TRAILER_M, ends=(0.14, TRAILER_M - 0.14), doors=(3.2, 23.2), door_half=1.05, glass=(5.6, 20.8),
        panes=(7.11, 8.6, 10.1, 11.6, 13.09, 14.59, 16.08, 17.58, 19.29),
        floor=[(0.14, 0.98), (0.67, 0.64), (4.96, 0.64), (5.5, LOW), (20.9, LOW), (21.44, 0.64), (25.73, 0.64), (TRAILER_M - 0.14, 0.98)],
        air=[(2.05, 4.35), (TRAILER_M - 4.35, TRAILER_M - 2.05)]),
}
LOWER, DOOR_Y = (1.2, 1.97), (0.96, 3.19)
VENT_M = 1.0                                               # the framed end panes, and the vents over them


def half(y):
    """Half-width of the body at a height: a little in at the foot, upright to above the doors, then the roof's arch."""
    y = np.asarray(y, float)
    arch = HALF_M * np.sqrt(np.maximum(0, 1 - np.clip((y - FLAT) / (ROOF_M - FLAT), 0, 1) ** 2.2))
    foot = np.interp(y, [0.1, 0.55], [1.4, HALF_M])
    return np.where(y <= FLAT, foot, arch)


def ear_back(y):
    """Where the red of the front ends on top: from its seam at the gutter, forward over the ear."""
    k = np.clip((np.asarray(y, float) - CANT) / (EAR - CANT), 0, 1)
    return SEAM_BACK + 0.25 * k ** 1.3


LEVELS = [0.55, FLAT, 3.3, 3.35, CANT, 3.45, 3.52, 3.59, 3.66, 3.73, 3.8, 3.87, DECK]

# ── Paint ─────────────────────────────────────────────────────────────────
RED = Paint("#c81b1c", 0.22, 0, 0.85)
GREY = Paint("#5b5f60", 0.40, 0, 0.75)
ROOF = Paint("#6d7171", 0.60, 0, 0.45)
MASK = Paint("#555c60", 0.36, 0, 0.3)
WHITE = Paint("#dcdcd8", 0.32, 0, 0.35)
LEAF = Paint("#c3c6c4", 0.36, 0.15, 0.5)
FRAME = Paint("#3b3f41", 0.42, 0.5, 0.5)
RUBBER = Paint("#101112", 0.78, 0, 0.35)
GAP = Paint("#0b0b0c", 0.9, 0, 0.2)
POD = Paint("#494c4c", 0.6, 0.1, 0.8)
DARK = Paint("#0e0f10", 0.92, 0, 0.3)
STEEL = Paint("#a9acac", 0.28, 0.9, 0.35)
BOGIE = Paint("#857263", 0.78, 0.05, 0.8)
WHEEL = Paint("#75665a", 0.6, 0.2, 0.7)
TREAD = Paint("#a5a29c", 0.24, 0.95, 0.1)
PLOUGH = Paint("#6b7275", 0.5, 0.1, 0.8)
IRON = Paint("#2b2a29", 0.55, 0.5, 0.9)
PAN = Paint("#3a3c3e", 0.5, 0.6, 0.4)
INSULATOR = Paint("#5a2a1d", 0.25, 0, 0.3)
CARBON = Paint("#1a1a1b", 0.7, 0.1, 0.1)


def livery(car):
    """The red on a side, as outlines on grey."""
    p = CARS[car]
    length, (g0, g1) = p["length"], p["glass"]
    a, b, band = g0 - 0.06, g1 + 0.06, LOWER[1] + 0.05
    ends = [(0, CANT), (a - 0.65, CANT), (a, WALL_TOP), (b, WALL_TOP), (b + 0.8, CANT), (length, CANT), (length, SOLE), (b + 1.0, SOLE), (b + 0.18, band), (a, band), (a - 0.45, SOLE), (0, SOLE)]
    zones = [(np.array(ends[::-1]), RED)]
    if car == "motor":
        zones.append((np.array([(24.9, 0.4), (length, 0.4), (length, SOLE + 0.001), (24.9, SOLE + 0.001)]), RED))
    return zones
