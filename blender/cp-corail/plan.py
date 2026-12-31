"""Where everything is on CP's Corail coaches, in metres: x from the middle of a coach towards its end with the lavatory, y up from the rail head, z right.

Length, width, height, bogies and axles are off the dimensioned drawings, as src/unit-models/coach-corail.ts has them. All else was measured on
photographs from Wikimedia Commons: the door end square on and a side near by (both 2021), a bogie with the side over it (2023), a coach whole with
its end wall (1996) and another whole (2023). Their cameras were solved together from the points they share, the axles giving the scale; a platform
view with the doors open (2022) was added. What is seen in two or more agrees to 0.01 to 0.03 m. ASSUMED stands where it is.
"""
import numpy as np

from lib.kit import Paint

HALF_LONG, HALF_M, ROOF_M = 13.2, 1.4125, 4.044              # to the buffers' faces; the drawings have the roof at 4.05
END_X, CORNER = 13.05, 0.11                                 # the end wall, and how round its edge is
BOGIE_X, AXLE_IN, WHEEL_R, GAUGE_M = 9.0, 1.28, 0.46, 1.668
PITCH, ROOF_PITCH = 0.0758, 0.0379                          # of the ribs on the sides, and on the roof

# Heights along the side.
SOLE, RIBS = (0.985, 1.182), (1.182, 1.940)
BAND, FLASHING, GUTTER = (1.940, 3.029), (3.029, 3.129), (3.129, 3.208)
LINES = (0.022, 0.044)                                      # the coloured lines over and under the dark band
# Windows: the clear glass, the metal frame round it and the rubber round that.
WINDOW_AT = [(i - 4.5) * 1.966 for i in range(10)]
GLASS, FRAME, RUBBER_W = (0.700, 2.032, 2.968), 0.034, 0.018
HOPPERS, HOPPER_Y = (0, 4, 5, 9), (2.731, 2.785)
LAVATORY = (11.622, 12.360, 2.030, 2.966)                   # its window, papered over: from, to, foot, top
BAR_HOPPERS, BAR_MARK, BAR_EDGE = (2, 4, 5, 9), (-9.27, 2.5525, 1.70, 0.905), (-9.20, 1.94, 0.204)
# Of the bar coach: where a large mark is and how large, and where the class's colour ends beside it: x at a height, and how much that leans. ASSUMED of its left side
RIBS_END, DOOR_FROM, DOOR_TO, PANEL_TO = 10.295, 10.315, 11.549, 12.917
APRON, RAIL = (0.699, 0.994), (0.959, 0.994)
NOTCH = (12.833, 1.574, 1.250)                              # cut out for the buffers: from here, up to here, and in to here
# A door: its leaves' plane, the jambs, the hinge between its leaves, their foot and top.
LEAF_Z, LEAF = 1.250, (10.490, 10.785, 11.377, 1.133, 2.980)
DOOR_WINDOW = (10.881, 11.217, 2.049, 2.896)
STEP_Y = (0.884, 0.617)                                     # the drawings' 0.617 and 0.885; the floor is 1.153
FAIRING = (7.39, 7.31, 0.955, 0.645)                        # its ends at the top and at the foot, and those heights
RIBBED_TO = (12.44, 12.36)                                  # where the roof's ribs end, at the gutter and at the crown
CROWN_DROP = 0.040                                          # how much lower the roof is where the end's corner begins

_t = np.linspace(0, np.pi / 2, 160)
_y, _z = 3.026 + (ROOF_M - 3.026) * np.sin(_t) ** (2 / 2.05), HALF_M * np.cos(_t) ** (2 / 2.33)


def half(y):
    """Half-width of the body at a height: upright, then an arch fitted to where 23 ribs of the roof lie; under the floor it draws in a little."""
    y = np.asarray(y, float)
    return np.where(y < 0.985, HALF_M - (0.985 - np.minimum(y, 0.985)) * 0.11, np.interp(y, _y, _z))


# ── Paint ─────────────────────────────────────────────────────────────────
STAINLESS = Paint("#a3a19b", 0.30, 0.92, 0.85)
PLAIN = Paint("#94928c", 0.42, 0.75, 0.9)                  # bare sheet, dull
GREY = Paint("#8a8986", 0.55, 0.25, 0.8)                    # the riveted strip over the windows, the pillars of the doors
POST = Paint("#aba79f", 0.55, 0.12, 0.7)                    # the pillars and the frames of the doors
ROOFING = Paint("#635a51", 0.52, 0.45, 0.8)
DOME = Paint("#857a6d", 0.46, 0.5, 1.0)
SOLE_INK = Paint("#5b5751", 0.6, 0.2, 0.9)
GREEN, DOOR_GREEN = Paint("#68a246", 0.42, 0, 0.5), Paint("#4d9a2c", 0.40, 0, 0.35)      # in the game purple for first class: these two are told by their colours
BAND_INK = Paint("#2b313c", 0.38, 0.05, 0.35)
FRAME_INK = Paint("#a5937c", 0.38, 0.7, 0.7)
FAIRING_INK = Paint("#9c8d7a", 0.50, 0.30, 0.9)
RUBBER = Paint("#111213", 0.8, 0, 0.35)
GAP = Paint("#0b0b0c", 0.9, 0, 0.2)
DARK = Paint("#0e0f10", 0.92, 0, 0.3)
STEEL = Paint("#aeb0b0", 0.26, 0.9, 0.35)
MARK_INK = Paint("#30343a", 0.5, 0.05, 0.4)
TREAD_YELLOW = Paint("#d8ac12", 0.6, 0, 0.55)
END_INK = Paint("#6a625b", 0.62, 0.3, 1.0)
END_DARK = Paint("#2a2826", 0.75, 0.1, 0.8)
RED = Paint("#a5301a", 0.45, 0, 0.4)                       # the doors inside, and between coaches
IRON = Paint("#2b2927", 0.55, 0.5, 0.9)
BOGIE = Paint("#8b7a65", 0.82, 0.05, 0.6)
WHEEL = Paint("#4a423b", 0.72, 0.1, 0.7)
TREAD = Paint("#6f6b65", 0.42, 0.75, 0.4)
UNDER = Paint("#3a332c", 0.85, 0, 1.0)
PLATE_BLUE = Paint("#1f3f8a", 0.45, 0, 0.35)
