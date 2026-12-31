"""Where everything is on the UTE 2240, in car metres: x from the inner end towards the cab, y up from the rail head, z right.
On the motor car x runs towards its pantograph.

Sources as in trains/cp-ute-2240/profile.yaml. Lengths, bogies, doors, width, wheels and roof heights are off the dimensioned drawing [3],
as src/unit-models/cp-ute-2240.ts has them.
All else was measured on photographs from Wikimedia Commons: the cameras of four of them, 2250 and 2288 from the front right, 2286 from
ahead and 2253 from the left, were solved together from the joints of the windows [3], and what is seen in two or more of them agrees to
0.01 to 0.02 m. Bands and ribs along the side, and the bogie, are off a picture of 2286 square on, to 0.01 m. ASSUMED stands where it is.
"""
import numpy as np

from lib.kit import Paint, inside  # noqa: F401

CAB_M, MOTOR_M = 22.89, 22.62                               # the steel bodies; the moulded front stands ahead of the one with the cab
COUPLING_M = CAB_M + 0.52 + 0.276                           # where the coupler meets another
GAP_M = 0.53 / 2                                            # to the middle between two cars
HALF_M, ROOF_M = 1.602, 3.865
BOGIE_IN = {"cab": 2.97, "motor": 2.90}
BOGIE_GAP = 16.82
AXLE_GAP = {"cab": 2.5, "motor": 2.8}
WHEEL_R = {"cab": 0.425, "motor": 0.5}
GAUGE_M = 1.668
CONTACT_WIRE_M = 5.5

# Heights of what runs along the side.
HEM, OVER_BOGIE = 0.67, {"cab": 0.76, "motor": 1.03}
SKIRT, BELT, RIBS, SILL = 1.17, (1.216, 1.284), (1.282, 1.93), (1.928, 1.999)
BAND = (1.997, 2.945)                                       # the windows with their black frame
GLASS = (2.056, 2.89)
HEAD, YELLOW_Y, GUTTER = (2.943, 3.016), (3.014, 3.232), 3.256
CANT = 3.49

STEEL_END = 22.60                                           # under the moulded front
CARS = {
    "cab": dict(
        length=CAB_M, ends=(0.0, STEEL_END), doors=(7.748, 15.076),
        glazing=[(0.163, 6.433, (1.791, 3.324, 4.868)), (9.052, 13.761, (10.652, 12.196)), (16.37, 22.522, (17.935, 19.478, 21.056))],
        cut=2.03, joints=(22.2, 20.04, 19.58, 17.46), grille=(10.95, 11.99), air=11.45),
    "motor": dict(
        length=MOTOR_M, ends=(0.0, MOTOR_M), doors=(11.31,),
        glazing=[(0.28, 10.31, (1.93, 3.636, 5.342, 7.04, 8.745)), (12.31, 22.34, (13.875, 15.59, 17.29, 18.995, 20.69))],
        cut=2.355, joints=(7.2, 15.4), grille=(12.6, 13.64), air=MOTOR_M / 2),
}
# A door and the bay it hangs before: half-widths and heights.
LEAF, LEAF_Y, LEAF_OUT = 0.62, (0.945, 3.085), 0.066
OPENING, FIELD, PANE = 0.575, 0.53, (0.325, 2.04, 2.885)
BAY, BAY_WIDE, BAY_TURN = 0.71, 0.965, (2.70, 2.925)
MARK = (0.33, 1.565, 1.915)                                 # CP's on a door
HINGE, MIRROR_OUT = (22.628, 1.678), 82                     # of the mirrors: ahead and out; how far they turn (degrees), measured on 2279 at a platform


def half(y):
    """Half-width of the body at a height: tucked in at the foot, upright to the cant, then a low round roof."""
    y = np.asarray(y, float)
    foot = np.interp(y, [0.3, 0.55, 0.67, 0.75, 0.85, 0.95, 1.05, 1.17], [1.38, 1.445, 1.483, 1.512, 1.545, 1.571, 1.590, HALF_M])
    t = np.clip((y - CANT) / (ROOF_M - CANT), 0, 1)
    return np.where(y < CANT, foot, HALF_M * np.maximum(1 - t ** 1.5, 0) ** 0.35)


FOOT = [0.75, 0.85, 0.95, 1.05]                              # heights at which the skirt bends

# ── Paint ─────────────────────────────────────────────────────────────────
YELLOW = Paint("#e8920a", 0.42, 0, 0.45)
STAINLESS = Paint("#a5a49f", 0.30, 0.92, 0.8)
PLAIN = Paint("#9d9c97", 0.36, 0.9, 0.75)
ROOFING = Paint("#90928e", 0.42, 0.75, 0.42)
FRAME = Paint("#1a1919", 0.5, 0, 0.4)
FILM = Paint("#1b1919", 0.55, 0, 0.4)
RUBBER = Paint("#101112", 0.8, 0, 0.35)
GAP = Paint("#0b0b0c", 0.9, 0, 0.2)
DARK = Paint("#0e0f10", 0.92, 0, 0.3)
POD = Paint("#77787c", 0.55, 0.25, 0.42)
FAIRING = Paint("#39424d", 0.36, 0.1, 0.22)
COWL = Paint("#343434", 0.50, 0, 0.16)
STEEL = Paint("#a9acac", 0.28, 0.9, 0.35)
HOOD = Paint("#4b545b", 0.5, 0.2, 0.8)
STEP = Paint("#d3a21a", 0.6, 0, 0.8)
BOGIE = Paint("#6f5d4c", 0.82, 0.05, 0.6)
WHEEL = Paint("#5e5047", 0.62, 0.3, 0.7)
TREAD = Paint("#a5a29c", 0.24, 0.95, 0.1)
DISC = Paint("#9b958a", 0.5, 0.6, 0.5)
IRON = Paint("#2b2a29", 0.55, 0.5, 0.9)
RIM = Paint("#2b2a29", 0.6, 0.1, 0.4)
UNDER = Paint("#2f2a26", 0.85, 0, 1.0)
PAN = Paint("#3a3c3e", 0.5, 0.6, 0.4)
INSULATOR = Paint("#5a2a1d", 0.25, 0, 0.3)
CARBON = Paint("#1a1a1b", 0.7, 0.1, 0.1)
