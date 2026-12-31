"""Where everything is on the KiHa 120 of the 300s, in car metres: x ahead from the middle of the car, y up from the rail head, z right.
Ahead is the end the railway numbers 2. Whatever both ends have is told once, for an end that looks ahead.

Published [1]: body 15.8 m, 16.3 over couplers, 2.8 wide, axles 1.9 apart, doors 0.9 m that fold, front leaning back 7.5 degrees.
All else was measured on photographs from Wikimedia Commons: 354 square from the left [2], 329 at Itoigawa from the front right [3], 341 at
Minami-Otari [4] and 336 [5] from the front left. Their cameras were solved together from 60 points of the car; what is seen in two or more
agrees to 0.01 m, and the bogies come out 10.8 m apart. Heights hang on the rail in [2], to 0.02 m. The roof from above: a car at
Minami-Otari in 2020 [6], and 333 as renewed [7]. ASSUMED stands where it is.

[1] https://jrrollingstock.travel.coocan.jp/
[2] Itoigawa_Station_Oito_Line_JR_West_Kiha_120-354_side_view.jpg, Qurren, CC BY-SA 3.0
[3] Oito-line_minamiotari-itoigawa.jpg, CC0
[4] Minami-Otari_station_2024.jpg, Smiley.toerist, CC BY-SA 4.0
[5] JRW_Kiha120-336.jpg, MaedaAkihiko, CC BY-SA 4.0
[6] Oito_line_20200321113559_(50306744636).jpg, CC BY 2.0
[7] JRW_120-333_Goto_Factory_renewal_2021-07-11.jpg, CC BY 3.0
"""
import numpy as np

from lib.kit import Paint, inside  # noqa: F401

FRONT_M, HALF_M, ROOF_M = 7.90, 1.40, 3.73
COUPLING_M = 8.15
STEEL_END = 7.43                                            # where the moulded front begins
BOGIE_GAP, AXLE_GAP, WHEEL_R = 10.8, 1.9, 0.415             # the wheels worn from 0.43
GAUGE_M = 1.067
FLOOR_M = 1.24

# ── Along the side ────────────────────────────────────────────────────────
# Places along the left side, whose driver's window is ahead; the right side has the same turned about, from the other end.
HEM, HEM_LOW, SILL = 1.056, 0.92, 0.978
WINDOW_Y, WINDOW_R, RUBBER_WIDE = (1.978, 3.019), 0.115, 0.052
WINDOWS = [(3.69, 4.836), (1.765, 2.932), (0.236, 1.405), (-1.297, -0.128), (-2.838, -1.662), (-4.38, -3.186), (-5.418, -4.74)]
SMALL_WINDOW = (-6.163, -5.647, 2.411, 3.028)
DRIVERS_WINDOW = (6.703, 7.184, 2.083, 2.945)
DOORS = [(5.49, 6.354), (-7.187, -6.308)]                   # each folds back against its jamb nearest the end of the car
DOOR_Y, DOOR_FRAME = (SILL, 3.035), 0.075
ORANGE_Y, RED_Y, LINE_Y = (1.632, 1.862), (1.299, 1.428), (3.20, 3.258)
BEADS = [(1.888, 1.916), (1.602, 1.620), (1.441, 1.456), (1.273, 1.289), (3.168, 3.190), (3.088, 3.126)]
GUTTER = (3.312, 3.354)
TOILET = (-5.44, -3.10)                                     # behind the left side; its two windows are closed with sheets

# ── The front, as one stands in the cab ───────────────────────────────────
CORNER_Z, SIDE_X = 1.296, 7.757                             # its flat face goes out to there, and from there a narrow one back to the side
FRONT_HEM, SCREEN_Y = 1.083, 2.149                          # upright up to the screens
LEAN = np.tan(np.radians(7.5))
PORTAL_Z = 0.488                                            # the upright middle with its door
SCREEN = [(0.495, 2.149), (1.267, 2.149), (1.266, 3.328), (0.495, 3.466)]
LAMP_BOX = (0.725, 1.22, 1.434, 1.648)


def screen_x(y):
    return FRONT_M - LEAN * np.maximum(np.asarray(y, float) - SCREEN_Y, 0)


def side_x(y):
    """Where the narrow face meets the side."""
    return SIDE_X - LEAN * np.maximum(np.asarray(y, float) - SCREEN_Y, 0)


SHOULDER = np.array([(3.33, 1.40), (3.355, 1.394), (3.40, 1.350), (3.45, 1.262), (3.50, 1.146), (3.55, 1.040), (3.595, 0.95)])
CROWN = 0.95


def half(y):
    """Half-width of the body at a height: upright to the gutter, a round shoulder, and the ribbed crown."""
    y = np.asarray(y, float)
    t = np.clip((ROOF_M - y) / (ROOF_M - SHOULDER[-1, 0]), 0, 1)
    return np.where(y < SHOULDER[-1, 0], np.interp(y, *SHOULDER.T), CROWN * np.sqrt(t))


def roof_y(z):
    z = np.abs(np.asarray(z, float))
    return np.where(z < CROWN, ROOF_M - (ROOF_M - SHOULDER[-1, 0]) * (z / CROWN) ** 2, np.interp(-z, -SHOULDER[:, 1], SHOULDER[:, 0]))


# ── Paint ─────────────────────────────────────────────────────────────────
GREY = Paint("#90959c", 0.42, 0, 0.45)
BROW = Paint("#94958f", 0.48, 0, 0.5)
HOOD = Paint("#7d7b78", 0.48, 0, 0.7)
ORANGE, RED = Paint("#df7c00", 0.40, 0, 0.4), Paint("#c4152f", 0.40, 0, 0.4)
SIDE_ORANGE, SIDE_RED = Paint("#df7a12", 0.38, 0, 0.5), Paint("#c2162f", 0.38, 0, 0.5)
STEEL_SIDE = Paint("#a39d95", 0.34, 0.85, 0.75)
BRIGHT = Paint("#c2bfb8", 0.26, 0.92, 0.5)
ROOFING, SHOULDERS = Paint("#8f979d", 0.55, 0.1, 0.8), Paint("#98a0a8", 0.5, 0.05, 0.6)
PORTAL = Paint("#3b3f3d", 0.5, 0.05, 0.5)
CHEEK = Paint("#2b2a28", 0.6, 0, 0.5)
OLD_RUBBER = Paint("#4b3f3c", 0.7, 0, 0.5)
RUBBER = Paint("#141415", 0.75, 0, 0.35)
GAP = Paint("#0b0b0c", 0.9, 0, 0.2)
DARK = Paint("#0e0f10", 0.92, 0, 0.3)
INK = Paint("#0a0d10", 0.08, 0, 0.15)
LEAF = Paint("#a9afb6", 0.42, 0.05, 0.4)
ALU = Paint("#b7babd", 0.32, 0.75, 0.3)
IRON = Paint("#51463c", 0.62, 0.35, 0.8)
CASTING = Paint("#53463b", 0.6, 0.3, 0.7)
SKIRT = Paint("#75756e", 0.6, 0.05, 1.0)
BOX = Paint("#7c827d", 0.6, 0.05, 1.0)
UNDER = Paint("#2f2b27", 0.85, 0, 1.0)
BOGIE = Paint("#6f6a5e", 0.8, 0.05, 0.9)
WHEEL = Paint("#4b4038", 0.62, 0.3, 0.7)
TREAD = Paint("#7a7066", 0.40, 0.7, 0.8)
HOSE = Paint("#2a2826", 0.7, 0, 0.35)
YELLOW = Paint("#e0ab10", 0.5, 0, 0.5)
AIR = Paint("#c3c7c9", 0.5, 0.05, 0.6)
