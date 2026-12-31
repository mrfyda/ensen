"""Where everything is on the UQE 2300 and 2400, in car metres: x from the inner end of the steel towards the cab, y up from the rail head, z right.
On a trailer, which is the same at both ends but for its roof, x runs towards the leading car.

Lengths, bogies, doors, windows and the width are off the dimensioned drawing (trainlogistic.com, eg-2300), wheels, coupler and roof heights
off that site's data sheet, both named in trains/cp-uqe-2300/profile.yaml. All else was measured on photographs from Wikimedia Commons:
the cameras of seven of them (2302 from the front left at Braço de Prata, 2354 at Barreiro, 2370 at Santa Apolónia, one square on from the left at
Entroncamento, 2340 at Monte Abraão, 2350 at Sintra and 2371 at Entrecampos from the front right) were solved together from the windows, doors and
rails of the drawing and from what is on the front; what two or more of them see agrees to 0.01 to 0.02 m. The roof is off one of 2308 from
above at Campolide, to 0.1 m, and the trailers' bogies off a picture square on (trainlogistic.com, CP2300bogie). ASSUMED stands where it is.
"""
import numpy as np

from lib.kit import Paint, inside  # noqa: F401

MOTOR_M, TRAILER_M = 23.14, 22.94
COUPLING_M = MOTOR_M + 0.74                                 # where the coupler meets another; the drawing's, 3 cm less than the photographs give
GAP_M = 0.65 / 2                                            # to the middle between two cars
HALF_M, ROOF_M, CANT = 1.508, 3.893, 3.53
BOGIE_IN, BOGIE_GAP = 3.06, 16.82
AXLE_GAP = {"motor": 2.60, "trailer": 2.62}
WHEEL_R = {"motor": 0.965 / 2, "trailer": 0.85 / 2}
GAUGE_M = 1.668
CONTACT_WIRE_M = 5.5

DOORS = (4.95, 11.47, 17.99)
WINDOWS = {"motor": (1.69, 2.994, 6.906, 8.21, 9.514, 13.426, 14.73, 16.034, 19.946),
           "trailer": (1.69, 2.994, 6.906, 8.21, 9.514, 13.426, 14.73, 16.034, 19.946, 21.25)}
HOPPERS = (1.69, 8.21, 14.73, 21.25)                        # those that open have a bar across; seen on three of them
VENTS = {"motor": (0.745, 9.645, 13.505, 19.945), "trailer": (0.695, 9.645, 13.505, 22.195)}
LENGTH = {"motor": MOTOR_M, "trailer": TRAILER_M}

# Heights of what runs along the side.
HEM, LAP, RIBS = 0.985, 1.065, (1.205, 1.9727)
PITCH = (RIBS[1] - RIBS[0]) / 9                             # 0.0853
BELT = (3.134, 3.171)
WINDOW = dict(half=0.46, y=(2.022, 3.066), r=0.135, wide=0.066)
VENT = (0.262, 3.236, 3.472)
# A door: half-widths and heights of its frame, of the opening in it and of a leaf's pane.
FRAME_HALF, FRAME_Y = 0.80, (HEM, 3.155)
OPENING, OPENING_Y = 0.69, (1.192, 3.062)
PANE = (0.172, 0.548, 2.05, 3.02)
RED_HALF = 1.20

# The seam: the rubber between the steel and the moulded front, its foot and how far it leans back for each metre up.
SEAM_FOOT, SEAM_LEAN = (22.811, 1.385), 0.491
RUBBER_WIDE = 0.108
seam_x = lambda y: SEAM_FOOT[0] - SEAM_LEAN * (np.asarray(y, float) - SEAM_FOOT[1])
steel_end = lambda y: seam_x(y) - RUBBER_WIDE


def curve(table):
    """x at a height, through a table of (x, y), without corners."""
    x, y = np.asarray(table, float).T
    m = np.gradient(x, y)

    def at(v):
        v = np.clip(np.asarray(v, float), y[0], y[-1])
        i = np.clip(np.searchsorted(y, v) - 1, 0, len(y) - 2)
        h = y[i + 1] - y[i]
        t = (v - y[i]) / h
        return (1 + 2 * t) * (1 - t) ** 2 * x[i] + t * (1 - t) ** 2 * h * m[i] + t * t * (3 - 2 * t) * x[i + 1] + t * t * (t - 1) * h * m[i + 1]
    return at


# Half-width at each height, off the edges of the doors of 2302.
_side = curve([(1.434, 0.80), (1.437, 0.95), (1.447, 1.10), (1.460, 1.25), (1.489, 1.45), (1.502, 1.60), (1.508, 1.75), (1.505, 1.90), (1.500, 2.05), (1.487, 2.40), (1.476, 2.60), (1.456, 3.00), (1.448, 3.16), (1.431, 3.53)])
# The roof over (half-width, height): its shoulder, and the arch off the front of 2302.
ARCH = np.array([(1.431, 3.53), (1.429, 3.572), (1.418, 3.606), (1.397, 3.630), (1.360, 3.650), (1.295, 3.678), (1.156, 3.726), (0.971, 3.782), (0.787, 3.829), (0.602, 3.863), (0.419, 3.882), (0.235, 3.891), (0.0, ROOF_M)])
_up = np.linspace(CANT, ROOF_M, 700)
_across = np.interp(_up, ARCH[:, 1], ARCH[:, 0])


def half(y):
    """Half-width of the body at a height: widest at 1.75 m, tucked in at the foot, leaning in to the cant, then a low roof."""
    y = np.asarray(y, float)
    return np.where(y < CANT, _side(y), np.interp(y, _up, _across))


def on_roof(z):
    return float(np.interp(-abs(z), -ARCH[:, 0], ARCH[:, 1]))


BENDS = [1.10, 1.25]                                        # heights at which the foot of the side bends

# ── Paint ─────────────────────────────────────────────────────────────────
RED = Paint("#a60c13", 0.27, 0, 0.30)
SIDE_RED = Paint("#a8151c", 0.42, 0, 0.55)
STAINLESS = Paint("#9b9c9c", 0.31, 0.82, 0.60)
PLAIN = Paint("#979796", 0.38, 0.80, 0.55)
LEAF = Paint("#9b978f", 0.36, 0.78, 0.5)
ROOFING = Paint("#5d5852", 0.55, 0.4, 0.4)
FRAME = Paint("#5d6163", 0.55, 0.25, 0.6)                   # round the windows
GREY = Paint("#343c44", 0.36, 0.05, 0.3)                   # round the windscreen
APRON = Paint("#2b3238", 0.42, 0.05, 0.14)                  # bumpers and plough
STRIP = Paint("#8b9196", 0.34, 0.6, 0.45)                   # the rubber of the seam, which shines
RUBBER = Paint("#131415", 0.75, 0, 0.35)
GAP = Paint("#0b0b0c", 0.9, 0, 0.2)
DARK = Paint("#0e0f10", 0.92, 0, 0.3)
POD = Paint("#8a8a86", 0.5, 0.35, 0.55)
STEEL = Paint("#a9acac", 0.28, 0.9, 0.35)
STEP = Paint("#c99a1c", 0.6, 0, 0.8)
BOGIE = Paint("#6a5846", 0.82, 0.05, 0.6)
WHEEL = Paint("#5e5047", 0.62, 0.3, 0.7)
TREAD = Paint("#a5a29c", 0.24, 0.95, 0.1)
IRON = Paint("#2b2a29", 0.55, 0.5, 0.9)
UNDER = Paint("#3a332c", 0.85, 0, 1.0)
PAN = Paint("#3a3c3e", 0.5, 0.6, 0.4)
INSULATOR = Paint("#5a2a1d", 0.25, 0, 0.3)
CARBON = Paint("#1a1a1b", 0.7, 0.1, 0.1)
