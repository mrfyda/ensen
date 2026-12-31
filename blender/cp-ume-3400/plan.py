"""Where everything is on the UME 3400, in car metres: x from a car's inner joint towards the cab, y up from the rail head, z right.
Of its four cars the two in the middle are alike but for the pantograph; each meets the next over the middle of a bogie they share.

Sources as in trains/cp-ume-3400/profile.yaml. Lengths, bogies, axles, doors, panes, width and the heights along the side are off the
dimensioned drawing [2], as src/unit-models/cp-ume-3400.ts has them.
All else was measured on photographs from Wikimedia Commons: the cameras of eight of them, 3408, 3406 (two), 3412 and 3427 from close by,
3423 square on from the right, one from far ahead and one from a bridge, were solved together from the joints of doors and panes [2] and
from the front's own points, to 1 or 2 pixels of 4000; what is seen in two or more of them agrees to 0.01 to 0.02 m.
ASSUMED stands where it is.
"""
import numpy as np

from lib.kit import Paint, inside  # noqa: F401

END_M, MIDDLE_M = 18.08, 15.32                              # joint to coupler face, and joint to joint
GAP = 0.2                                                   # from a joint to the end wall of a car
HALF_M, ROOF_M = 1.561, 3.975
BOGIE_END = 15.06                                           # from the joint to the bogie under the cab
AXLE_GAP, WHEEL_R, GAUGE_M = {"shared": 2.8, "end": 2.2}, 0.425, 1.668
CONTACT_WIRE_M = 5.5

# Heights of what runs along the side.
FOOT, SILL, HEAD, EDGE = 0.90, 1.838, 2.896, 3.690
SKIRT = (0.590, 0.885)
CAB_SEAM, SHELL = 15.15, 16.475                              # where the cab begins, and its moulded front

DOORS, DOOR_HALF, DOOR_Y = (3.185, 12.135), 0.797, (1.062, 3.150)
DOOR_IN = 0.027                                             # how far the flat leaves stand back
SEAMS = (6.004, 7.655, 9.304)                               # upright joints of the plain side
OUTER = ((0.568, 1.796), (13.518, 14.741))
HOPPERS = ((4.563, 5.795), (9.517, 10.77))
INNER = ((6.22, 7.443), (7.862, 9.12))                       # of each pair the one further back as seen from outside is tall: up to `TALL`
TALL = 3.208
CASING = (5.77, 9.545)                                      # the air conditioning's foot

CARS = {"end": dict(length=END_M, to=CAB_SEAM), "pantograph": dict(length=MIDDLE_M, to=MIDDLE_M - GAP), "plain": dict(length=MIDDLE_M, to=MIDDLE_M - GAP)}

# A side's section, at two joints in three photographs: height and half-width.
SECTION = np.array([(0.88, 1.520), (0.905, 1.538), (0.94, 1.549), (1.0, 1.556), (1.10, 1.560), (1.2, HALF_M), (2.96, HALF_M), (3.05, 1.560), (3.12, 1.558), (3.2, 1.553), (3.3, 1.542), (3.4, 1.525), (3.5, 1.499), (3.58, 1.469), (3.62, 1.448), (3.65, 1.426), (3.67, 1.406), (EDGE, 1.380), (3.76, 1.28)])


def half(y):
    return np.interp(np.asarray(y, float), SECTION[:, 0], SECTION[:, 1])


BENDS = [0.905, 0.94, 1.0, 1.1, 1.2, 2.96, 3.05, 3.12, 3.2, 3.25, 3.3, 3.35, 3.4, 3.45, 3.5, 3.54, 3.58, 3.62, 3.65, 3.67]

# Two half circles slipped past each other on every door: their radius, and the heights of the upper one's middle and the lower one's.
DISC, DISC_Y = 0.782, (2.362, 1.857)
MIRROR_OUT = 130                                            # how far the mirrors turn (degrees), off 0.3 m of their 0.4 seen from ahead at Rio Tinto

# ── Paint ─────────────────────────────────────────────────────────────────
YELLOW = Paint("#e18a08", 0.26, 0, 0.22)
SILVER = Paint("#a9aba9", 0.34, 0.42, 0.55)
RED = Paint("#8f1524", 0.30, 0, 0.35)
BAND = Paint("#15181d", 0.16, 0, 0.2)                       # between the panes
PANEL = Paint("#121418", 0.22, 0, 0.2)                     # round the cab's side window
SLATE = Paint("#171a1f", 0.52, 0, 0.05)
GLOSS = Paint("#0b0c0e", 0.10, 0, 0.15)
APRON = Paint("#2e353f", 0.42, 0.05, 0.4)
SKIRTING = Paint("#68727c", 0.42, 0.25, 0.75)
ROOFING = Paint("#5c6467", 0.5, 0.15, 0.55)
COWL = Paint("#454d54", 0.42, 0.1, 0.4)
DECKING = Paint("#414546", 0.7, 0.15, 0.55)
POD = Paint("#6d7472", 0.55, 0.2, 0.7)
INK = Paint("#060708", 0.06, 0, 0.15)
RUBBER = Paint("#101112", 0.8, 0, 0.35)
TRIM = Paint("#15181b", 0.5, 0, 0.15)
GAP_ = Paint("#0b0b0c", 0.9, 0, 0.2)
DARK = Paint("#0e0f10", 0.92, 0, 0.3)
STEEL = Paint("#a9acac", 0.28, 0.9, 0.35)
CHROME = Paint("#c9cdcf", 0.10, 1.0, 0.1)
BOGIE = Paint("#6b5a49", 0.82, 0.05, 0.6)
DAMPER = Paint("#7d858c", 0.45, 0.35, 0.7)
WHEEL = Paint("#4d4239", 0.62, 0.3, 0.7)
TREAD = Paint("#a5a29c", 0.24, 0.95, 0.1)
IRON = Paint("#2b2a29", 0.55, 0.5, 0.9)
UNDER = Paint("#2f2a26", 0.85, 0, 1.0)
BELLOWS = Paint("#3a4148", 0.75, 0, 0.6)
PAN = Paint("#3a3c3e", 0.5, 0.6, 0.4)
INSULATOR = Paint("#5a2a1d", 0.25, 0, 0.3)
CARBON = Paint("#1a1a1b", 0.7, 0.1, 0.1)
AMBER = Paint("#b9571a", 0.2, 0, 0.2)
