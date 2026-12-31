"""Where everything is on the UTE 3150, in car metres: x from the inner end towards the cab, y up from the rail head, z right.
On the motor car x runs towards its pantograph.

Lengths, bogies, axles, gauge, width and the coupler's face are off CP's dimensioned drawing, as trains/cp-ute-3150/profile.yaml has them.
All else was measured on photographs from Wikimedia Commons. The cameras of 3155 (2026) and 3255 (2016) from the front right, 3161 (2016)
from the front left, and two noses side on at Cascais (2017), which shows the right side of one car and the left of another, were solved
together from the points they share, the wheels on the rails giving the scale; 3255 from above and 3254 at night were added to them.
What is seen in two or more agrees to 0.01 to 0.02 m. ASSUMED stands where it is.
"""
import numpy as np

from lib.kit import Paint, inside, smooth_path  # noqa: F401

BODY_M, STEEL_END, NOSE_BACK = 19.0, 18.80, 18.74           # by the drawing; where the steel ends under the moulded front, and that begins
COUPLING_M = 19.64                                          # where the coupler meets another
GAP_M = 0.53 / 2                                            # to the middle between two cars, scaled off the drawing
HALF_M, ROOF_M = 1.565, 3.71
BOGIE_IN, BOGIE_GAP = 3.25, 12.5
AXLE_GAP = {"cab": 2.5, "motor": 2.8, "truss": 2.5}
WHEEL_R = {"cab": 0.475, "motor": 0.525, "truss": 0.475}
GAUGE_M = 1.668
CONTACT_WIRE_M = 5.5
PITCH = 0.0378                                              # of the ribs, on the sides and the roof alike

# Heights of what runs along the side.
SOLE_Y, RIBS = (0.957, 1.136), (1.150, 1.876)
BELT, SILL = (1.882, 1.955), (1.953, 1.976)
BAND, LINE_Y, GUTTER = (1.976, 2.926), (2.926, 2.946), (2.944, 3.020)
UPPER = 3.018                                               # from here up it is ribbed to the middle of the roof

# Not all cars with a cab are alike. 3162's (883257, seen in 2022) and 3255's have the short bay behind the cab, cases under the floor and
# a sole plate cut away over the bogies; 3152's, 3155's and 3161's the long bay, trusses under the floor and the sole plate all along.
# CP's drawing has one end with cases and one with trusses. So has ours, each as it was photographed. Of the motor car no picture shows a side
# near by: its doors are off the drawing, and that all else on it is as on the others is ASSUMED.
OUTER = 2.23                                                # the middle of a door from the end that couples to the next car
CARS = {
    "cab": dict(doors=(OUTER, 10.725, 16.865), hoppers=(4.02, 14.975), cut=True),
    "motor": dict(doors=(OUTER, 8.30, BODY_M - OUTER), hoppers=(4.02, 14.98), cut=True),
    "truss": dict(doors=(OUTER, 8.30, 16.865), hoppers=(4.02, 15.05), cut=False),
}
# A door: the half-width of its frame outside and of the opening, and their heights.
FRAME, OPENING, ARCH = 0.672, 0.575, 0.21
FRAME_Y, OPENING_Y = (1.136, 3.215), (1.205, 3.115)
LEAF_IN = 0.060                                             # how far behind the side the leaves run, in pockets
PANE = (0.052, 0.40, 2.065, 2.885)                          # a leaf's window: from the middle of the door outwards, and its heights
LAMP_Y = (3.225, 3.36)                                      # the lamp over a door
CAB_WINDOW = {1: (18.03, 18.62, 2.018, 2.875), -1: (18.127, 18.562, 2.013, 2.878)}
CAB_DOOR = (18.052, 18.644)                                 # on the left there is a door into the cab
MIRROR, HINGE, MIRROR_OUT = (18.44, 18.73, 2.415, 2.845), (18.73, 1.62), 82   # 82 degrees out beside a platform at Cruz Quebrada, 2009

OUTLINE = np.array([(1.10, HALF_M), (1.20, HALF_M), (3.02, HALF_M), (3.083, 1.552), (3.20, 1.520), (3.28, 1.485), (3.35, 1.442), (3.40, 1.401), (3.45, 1.343), (3.50, 1.262),
                    (3.55, 1.150), (3.60, 0.980), (3.64, 0.800), (3.67, 0.620), (3.69, 0.450), (3.703, 0.260), (ROOF_M, 0.0)])


_curve = np.vstack([OUTLINE[:2], smooth_path(OUTLINE[2:], 8)])


def half(y):
    """Half-width of the body at a height: upright to over the windows, then a round shoulder and a low roof."""
    return np.interp(np.asarray(y, float), _curve[:, 0], _curve[:, 1])


# ── Paint ─────────────────────────────────────────────────────────────────
YELLOW = Paint("#e49d04", 0.42, 0, 0.25)
STAINLESS = Paint("#9b9992", 0.30, 0.92, 0.95)
PLAIN = Paint("#97958e", 0.36, 0.9, 0.95)
ROOFING = Paint("#6f6a61", 0.45, 0.7, 0.75)
LEAF = Paint("#97948c", 0.34, 0.88, 0.95)
BLUE = Paint("#545b69", 0.5, 0.3, 0.9)                     # what is left of the blue lines
GOLD = Paint("#b48a2c", 0.55, 0.1, 0.9)
FRAME_INK = Paint("#1a1b1c", 0.5, 0, 0.45)
RUBBER = Paint("#101112", 0.8, 0, 0.35)
GAP = Paint("#0b0b0c", 0.9, 0, 0.2)
DARK = Paint("#0e0f10", 0.92, 0, 0.3)
BAND_INK = Paint("#101214", 0.32, 0, 0.35)                  # the black round the number and the sign
SKIRT = Paint("#171b24", 0.5, 0.1, 0.4)
BOXES = Paint("#77736a", 0.55, 0.4, 0.75)                    # what stands on the roof
IRON = Paint("#2b2a29", 0.55, 0.5, 0.9)
STEEL = Paint("#a9acac", 0.28, 0.9, 0.35)
TREAD_YELLOW = Paint("#d9b91a", 0.6, 0, 0.7)
BOGIE = Paint("#665a4e", 0.82, 0.05, 0.6)
WHEEL = Paint("#4a423b", 0.72, 0.1, 0.7)
TREAD = Paint("#6f6b65", 0.42, 0.75, 0.4)
HOSE = Paint("#5d5852", 0.6, 0.1, 0.8)
UNDER = Paint("#3d362f", 0.85, 0, 1.0)
PAN = Paint("#3a3c3e", 0.5, 0.6, 0.4)
INSULATOR = Paint("#5a2a1d", 0.25, 0, 0.3)
CARBON = Paint("#1a1a1b", 0.7, 0.1, 0.1)
