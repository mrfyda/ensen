"""Where everything is on CP's LE 5600, in metres: x from the middle of the locomotive towards the cab that leads, y up from the rail head, z right.

Length, bogies and wheelbase are those of the dimensioned drawings, as src/unit-models/cp-le-5600.ts has them; they give the scale. All else was
measured on photographs from Wikimedia Commons whose cameras were solved together: 5606 square on (2018), two locomotives' cab sides square on (2015),
5610 (2015), 5603 (2018, 2019), 5606 (2023), 5605 (2014, two), 5629 from the side (2012), 5611 (2022) and 5611 from above (2022). What is seen in two
or more agrees to 0.01 to 0.03 m. Both cabs are alike, and so is either half of the locomotive turned about, but for what stands on the roof.
ASSUMED stands where it is.
"""
import numpy as np

from lib.kit import Paint

HALF_LONG = 10.22                                          # to the buffers' faces
BOGIE_X, AXLE_IN, WHEEL_R, GAUGE_M = 5.25, 1.5, 0.60, 1.668  # its wheels are 1.25 m when new, and were photographed worn
CONTACT_WIRE_M = 5.5

# ── The body ──
BAND_Y, SOLE, SHOULDER, DECK, RAIL_Y = 1.478, 1.035, 3.270, 3.870, 3.845
LIP = 1.395                                                 # the foot of the red on the front
GREY_X = 6.775                                              # where the red ends, up to the shoulder; it goes on to (7.08, 3.80). It is up to 0.06 m off that on some
DRAWN_FROM, DRAWN = 7.0, 0.042                              # from here the cab draws in, so much for every metre


def half(y):
    """Half-width of the sides at a height: they lean in a little, and over the shoulder a good deal more."""
    return np.interp(y, [0.0, 1.478, SHOULDER, 3.800], [1.507, 1.505, 1.457, 1.145])


def drawn(x):
    """How far the cab has drawn in at a place along it."""
    return DRAWN * np.maximum(0.0, np.abs(np.asarray(x, float)) - DRAWN_FROM)


# The sides' windows, doors and covers, as (x, y) on the cab.
WINDOW, WINDOW_ROUND = [(8.074, 2.643), (8.732, 2.643), (8.485, 3.202), (8.074, 3.202)], (0.095, 0.125, 0.085, 0.105)
DOOR = (7.160, 7.792, 1.571, 3.246, 0.072)                  # its gap: from, to, foot, top, and how round
WELLS = ((1.807, 0.162), (2.357, 0.162))                    # the hollows of its handles at its edge to the front: height, radius
SILL = (7.199, 7.737, 1.480, 1.567)
STEP = (7.249, 7.697, 1.164, 1.348)
SLOTS = ((7.833, 7.971), (6.973, 7.110))                    # two hollows with a rail between them: from, to
SLOT_Y = (1.231, 1.478, 1.510, 2.742)
HATCH = [(8.978, 2.747), (8.974, 3.089), (8.929, 3.173), (8.758, 3.172), (8.762, 2.813), (8.792, 2.747)]      # the cover with the mirror on its back
# What it lies over, a good way deep, with the corner behind it that its arm comes out of.
HATCH_HOLE = [(8.978, 2.746), (8.974, 3.090), (8.929, 3.174), (8.622, 3.173), (8.625, 3.094), (8.691, 3.094), (8.692, 3.050), (8.760, 3.050), (8.763, 2.813), (8.792, 2.746)]
HATCH_DEEP = 0.088
# Out, as 5611 (2022), 5605 (2014) and 5603 (2019) have it: its lower corner ahead is then at x 8.70, z 1.505, and it has turned by 44 degrees.
# No one pin does that. An arm turns on a post in the hollow, and the cover on the end of the arm, whose place is that of the cover folded in.
POST, ELBOW, ARM_OUT, COVER_OUT = (8.726, 1.342), (8.921, 1.349), 116, 44
PORTS = ((8.416, 1.137, 0.129), (2.370, 1.344, 0.100), (-2.340, 1.344, 0.100))       # round sockets for the depot's supply
SIDE_STEP_Y = 1.214

# Grilles in the shoulder, from the cab ahead on the left side; from the one behind on the right.
GRILLES = [(6.562, 5.326), (5.226, 4.002), (3.900, 2.681), (2.580, 1.362), (1.255, 0.035), (-0.065, -1.287), (-1.392, -3.912), (-4.030, -5.235), (-5.343, -6.550)]
LOUVRED = 6                                                 # of these the wide one, with level louvres
GRILLE_Y = (3.320, 3.775)

# ── The front ──
SCREEN = [(1.052, 2.575), (1.053, 3.198), (0.951, 3.377)]    # half of the windscreen's hole: z, y
TOP_LAMPS = [(0.251, 3.415), (0.249, 3.728)]
LAMPS = (0.534, 1.012, 1.580, 1.835)                        # the frame of the two lamps: z from, to, foot and top
GILLS = 0.360                                               # to where the louvres beside them go
LENS_Y, HEAD_Z, FOG_Z, LENS_R = 1.704, 0.661, 0.872, 0.086
TOP_LENS = (3.560, 0.105, 0.078)
NUMBER = (-0.568, -0.991, 1.441, 1.542)

# ── Under it ──
BUFFER_Y, BUFFER_Z = 1.030, 0.950
BEAM = (9.690, 0.857, 1.246)
COCKS = ((0.510, "red"), (0.662, "yellow"))

# ── Paint ─────────────────────────────────────────────────────────────────
RED = Paint("#be0c20", 0.27, 0, 0.42)                       # as much lighter than the grey as 5605, 5606, 5610 and 5611 have it
RED_DULL = RED.but(rough=0.45, grime=1.0)
GREY = Paint("#8f918e", 0.30, 0.12, 0.55)
GREY_TOP = Paint("#999b98", 0.34, 0.12, 0.60)
BAND = Paint("#3d4348", 0.36, 0.05, 0.75)
SKIRT = Paint("#363b40", 0.50, 0.05, 0.8)
BEAM_INK = Paint("#26292c", 0.58, 0.15, 0.6)
DECKING = Paint("#5c6062", 0.62, 0.10, 0.9)
WELL_INK = Paint("#45494b", 0.72, 0.10, 1.0)
RUBBER = Paint("#111214", 0.75, 0, 0.35)
FRIT = Paint("#14171b", 0.07, 0, 0.15)
GAP = Paint("#0b0b0c", 0.9, 0, 0.2)
DARK = Paint("#0e0f10", 0.92, 0, 0.3)
RED_GAP = Paint("#3a0507", 0.8, 0, 0.5)
HATCH_FLOOR, HATCH_WALL = Paint("#960e17", 0.7, 0, 0.5), Paint("#720b12", 0.8, 0, 0.5)
STEEL = Paint("#b4b5b2", 0.30, 0.85, 0.45)
TREADPLATE = Paint("#6c6f71", 0.55, 0.55, 0.9)
GRILLE = Paint("#41474c", 0.60, 0.1, 0.5)
GRILLE_DARK = Paint("#191c1f", 0.8, 0.1, 0.5)
CHROME = Paint("#d8dadb", 0.10, 1.0, 0.1)
FRAME_INK = Paint("#1b1d20", 0.42, 0.1, 0.5)
IRON = Paint("#2c2b2a", 0.5, 0.5, 0.9)
YELLOW_GLASS = Paint("#a87905", 0.16, 0.1, 0.25)
COCK_RED, COCK_YELLOW = Paint("#a3302a", 0.5, 0, 0.7), Paint("#bb9a24", 0.5, 0, 0.7)
HOSE = Paint("#26282a", 0.7, 0, 0.7)
BOGIE = Paint("#7c6650", 0.80, 0.05, 0.7)
BOGIE_LIGHT = BOGIE.but(colour="#92795e")
COIL = Paint("#7d6d5c", 0.55, 0.2, 0.6)
WHEEL = Paint("#574b40", 0.72, 0.1, 0.8)
TREAD = Paint("#77736c", 0.38, 0.8, 0.4)
UNDER = Paint("#332e29", 0.88, 0, 1.0)
PAN, CARBON = Paint("#3c4043", 0.50, 0.45, 0.6), Paint("#1a1a1b", 0.6, 0.1, 0.3)
INSULATOR, INSULATOR_BLUE, INSULATOR_WHITE = Paint("#4b2c20", 0.22, 0, 0.55), Paint("#33465c", 0.24, 0, 0.5), Paint("#c9ccca", 0.24, 0, 0.5)
BUS = Paint("#b5342a", 0.45, 0, 0.45)
WHITE = Paint("#dcdcd6", 0.5, 0, 0.5)
