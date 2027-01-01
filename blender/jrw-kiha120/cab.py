"""The driving cab of the KiHa 120, series 300, in the car's own metres: x right of its middle, y above the rail, z back from its front.

MEASURED off three photographs whose cameras were solved together: [1] 120-330 of 2023 (Commons, "JRW Kiha120-330 Cab.jpg", MaedaAkihiko,
CC BY-SA 4.0), renewed, which is followed wherever they differ; [2] a car of 2008 (Commons, "キハ120系300番台の運転台.JPG", public domain);
[3] one of the Ōito Line of 2011 (pahoo.org), for the foot space, floor and seat. Directions and the height above the rail are from the
rails seen through [1]; where the cab stands behind the front, from the windscreen, the wiper and the door's window measured outside.
By the same three all of it is LOW: the game sets it that much higher (jrw-kiha120-cab-blender.ts).
The size is that at which the dials are 100 mm across and 130 apart, which what is seen from outside allows to 3 %.
The brake handle is that of a KiHa 40, whose valve has the same head (Commons, "Train of Kishin Line 03.jpg"): [1] to [3] have it taken out.
ASSUMED: the seat's height, all above 2.7 m, the ceiling, the wall behind, what lies beyond the door on the right, and where the levers stand
in each notch. The sun visors are folded up higher than in [1]. What cannot be read in the photographs is left blank.
"""
import math

import numpy as np

from lib.cab import *  # noqa: F403
from lib.cab import FIXED, SMALL
from lib.kit import Kit, Paint, box, cut, frame_of, grid, grown, lathe, plate, rod, round_rect, rounded, smooth_path, tube

from front import mirrors
from plan import FRONT_M

FAR, MID = "far", "mid"
VARNISH = 0.22                                             # the share of metal that tells the game a paint is varnished
LOOKS = dict(varnish=VARNISH)
BROWN, WORN = Paint("#674a35", 0.21, VARNISH, 0.06), Paint("#674a35", 0.24, VARNISH, 0.6)
PANEL = Paint("#3b3d3e", 0.5, 0, 0.1)                     # round the gauges
FLOORBOX = Paint("#554133", 0.45, 0, 0.06)
SEAM = Paint("#1b120e", 0.9, 0, 0)
CREAM, WALL, WHITEBOX = Paint("#c0bba5", 0.42, 0, 0.3), Paint("#b3b3a8", 0.55, 0, 0.1), Paint("#cbccc0", 0.36, 0, 0.1)
CEILING, FLOOR = Paint("#c9c7bc", 0.7, 0, 0), Paint("#6a6448", 0.8, 0, 0.2)
CASE = Paint("#1d2422", 0.42, 0, 0.05)
GREEN, GREENBOX = Paint("#0f7a55", 0.6, 0, 0), Paint("#3c5c56", 0.3, 0, 0.1)
RADIO = Paint("#4d5a66", 0.45, 0, 0.05)
CHROME, ALU, STEELPLATE, PLATE = Paint("#cfd2d0", 0.16, 0.9, 0), Paint("#b4b7b6", 0.38, 0.55, 0), Paint("#aeb1b1", 0.42, 0.46, 0), Paint("#c4c6c2", 0.34, 0.35, 0)
PALE = Paint("#dcdcd2", 0.45, 0, 0)                        # faces of switches with print on them
KNOB = BLACK.but(rough=0.26, metal=0.1)
RED, ORANGE, YELLOW = Paint("#c3202a", 0.28, 0.05, 0, 0.05), Paint("#f04e08", 0.3, 0, 0, 0.16), Paint("#f2dd1e", 0.45, 0, 0, 0.05)
KEYS = Paint("#c9d3da", 0.5, 0, 0)
BRONZE, WOOD = Paint("#b08d4a", 0.3, 0.6, 0), Paint("#3a2418", 0.34, 0, 0)
MOQUETTE = Paint("#5c464c", 0.98, 0, 0.04)

EYE = (-0.85, 2.55, 1.10)
LOW = 0.145
LEFT, RIGHT, GROUND, ROOF, REAR = -1.352, 1.352, 1.20, 3.30, 1.52


def leaning(at, back):
    """A frame that looks at the Driver, its top leaning so many degrees away."""
    a = math.radians(back)
    return Frame(at, (1, 0, 0), (0, math.cos(a), -math.sin(a)))


GAUGES, SWITCHES = leaning((-0.8755, 1.9648, 0.2805), 24.84), leaning((-1.2, 1.9559, 0.2739), 22.88)
TOP, FRONT = leaning((-0.875, 1.8428, 0.4505), 80.58), leaning((-0.875, 1.7404, 0.598), -10.28)
PILLAR = Frame((-0.875, 1.7404, 0.605), (1, 0, 0), (0, 1, 0))      # the desk's right end, which stands upright
BOX = Frame((-1.244, 2.2, 0.40), (0, 0, -1), (0, 1, 0))            # the switch box on the left wall, its side
BACK = Frame((-1.29, 2.2, 0.508), (1, 0, 0), (0, 1, 0))            # and its back, towards the Driver
WING = Frame((-0.344, 1.9, 0.75), (0, 0, 1), (0, 1, 0))            # the wall on the right


def board(k, mesh, outline, thick, paint, holes=(), edge=0.001, top=0.0):
    """A plate whose face is at `top`."""
    plate(k, mesh, outline, thick, lambda u, v, h: np.c_[u, v, h - thick + top], paint, holes, edge=edge)


def rect(x0, y0, x1, y1, r=0.0015):
    return round_rect(x0, y0, x1, y1, r, 3)


def round_(x, y, r, n=48):
    t = np.linspace(0, 2 * math.pi, n, endpoint=False)
    return np.c_[x + r * np.cos(t), y + r * np.sin(t)]


def folded(kit, mesh, points, paint, thick=0.0016):
    """Sheet metal cut to a flat outline of points, seen from both sides."""
    p = np.asarray(points, float)
    n = np.cross(p[1] - p[0], p[2] - p[0])
    n *= thick / np.linalg.norm(n)
    m = len(p)
    kit.add(mesh, np.vstack([p, p + n]), [tuple(range(m))[::-1], tuple(range(m, 2 * m)), *((i, (i + 1) % m, m + (i + 1) % m, m + i) for i in range(m))], paint)


def label(k, fit, frame, name, x0, y0, x1, y1, z=0.0, paint=PALE, turn=0.0, thick=0.0008):
    """A little sign, whose words the game writes."""
    x, y, w, h = (x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, y1 - y0
    with Frame((x, y, z)).within(turn=turn).on(k) as t:
        block(t, SMALL, (0, 0, thick / 2), (w, h, thick), paint, 0.0002)
    if name:
        fit.print(frame, name, (x, y, z + thick + 0.0004), w, h, turn=turn)


def push(k, x, y, paint, r=0.0115, high=0.010, ring_r=0.0150, dome=0.25):
    """A push button in its chromed ring."""
    lathe(k, SMALL, (x, y, 0), (0, 0, 1), [(ring_r, 0), (ring_r, 0.0022), (ring_r - 0.0012, 0.0040), (r + 0.0012, 0.0040), (r + 0.0006, 0.0016)], CHROME, 40, crease=30)
    lathe(k, SMALL, (x, y, 0.0004), (0, 0, 1), [(r, 0), (r, high * (1 - dome)), (r * 0.9, high * 0.95), (0, high)], paint, 32, crease=40)


def sunk_gauge(k, fit, frame, name, x, hands):
    """A dial behind an opening of the panel. A hand is its paint and its outline, along its own x, in metres."""
    k.add(FIXED, np.c_[round_(x, 0, 0.0525), np.full(48, -0.0100)], [(0, i, i + 1) for i in range(1, 47)], BLACK)
    fit.print(frame, f"dial-{name}", (x, 0, -0.0085), 0.1004, 0.1004, True)
    lathe(k, "glass", (x, 0, -0.0012), (0, 0, 1), [(0.0508, 0), (0, 0.0002)], SATIN, 48, crease=180)
    for i, (paint, outline) in enumerate(hands):
        own = Kit()
        plate(own, "hand", outline, 0.0006, lambda u, v, q: np.c_[u, v, q], paint, edge=0.0001)
        lathe(own, "hand", (0, 0, 0), (0, 0, 1), [(0.0034, 0), (0.0034, 0.0014), (0.0022, 0.0020), (0, 0.0020)], BRASS, 20)
        fit.moving[f"hand-{name}-{i}"] = (own, frame.within((x, 0, -0.0068 + 0.0010 * i)))


# ── The desk ───────────────────────────────────────────────────────────────

LAMPS = [-0.202 + 0.035 * i for i in range(13)]
# Round, with a neck at its top.
CUP = np.vstack([[(0.2125, 0.031)], np.array([(0.2256 + 0.032 * math.sin(t), -0.019 + 0.032 * math.cos(t)) for t in np.linspace(-0.42, -2 * math.pi + 0.38, 48)]), [(0.2375, 0.031)]])


def gauges(kit, fit):
    f = GAUGES
    with f.on(kit) as k:
        cup = CUP
        lamps = rect(-0.220, 0.092, 0.246, 0.128)
        board(k, FIXED, rect(-0.243, -0.1135, 0.302, 0.076), 0.018, PANEL, [round_(x, 0, 0.0508) for x in (-0.1268, 0, 0.1284)] + [cup, round_(0.293, 0.0056, 0.005, 20)], 0.0008)
        board(k, FIXED, rect(-0.243, 0.0768, 0.302, 0.152), 0.020, PANEL, [lamps], 0.0012, 0.002)
        sheet(k, rect(-0.224, 0.088, 0.250, 0.132), GLOSS.but(colour="#0b0c0e", rough=0.12, metal=0), FIXED, -0.0165)
        for i, u in enumerate(LAMPS):
            fit.print(f, f"lamp-{i}", (u, 0.103, -0.0158), 0.0275, 0.0192)
        fan = lambda long: [(-0.0175, -0.0062), (-0.0012, -0.0011), (0.012, -0.0013), (long, -0.0003), (long, 0.0003), (0.012, 0.0013), (-0.0012, 0.0011), (-0.0175, 0.0062), (-0.0190, 0.0030), (-0.0190, -0.0030)]
        black, red = Paint("#1c1d1f", 0.5), Paint("#d3222b", 0.5, 0, 0, 0.05)
        sunk_gauge(k, fit, f, "speed", -0.1268, [(black, [(0.0120, -0.0036), (0.0290, -0.0022), (0.0410, -0.0004), (0.0410, 0.0004), (0.0290, 0.0022), (0.0120, 0.0036)])])
        fit.print(f, "checked", (-0.1268, 0, -0.0035), 0.0310, 0.0310, True)
        sunk_gauge(k, fit, f, "supply", 0.0, [(black, fan(0.0465)), (red, fan(0.0440))])
        sunk_gauge(k, fit, f, "brake", 0.1284, [(black, fan(0.0465)), (red, fan(0.0465))])
        # The place for the Driver's watch: a green hollow, and the hook over it.
        sheet(k, grown(cup, 0.001), GREEN, FIXED, -0.0125)
        n, inner = len(cup), grown(cup, -0.0004)
        k.add(FIXED, np.vstack([np.c_[inner, np.full(n, -0.0125)], np.c_[inner, np.full(n, -0.0008)]]), [((i + 1) % n, i, n + i, n + (i + 1) % n) for i in range(n)], GREEN)
        board(k, SMALL, [(0.2205, 0.041), (0.2265, 0.041), (0.2335, 0.070), (0.2130, 0.070)], 0.0014, SATIN, edge=0.0003, top=0.0014)
        lathe(k, SMALL, (0.2232, 0.0445, 0), (0, 0, 1), [(0.0024, 0), (0.0022, 0.006), (0, 0.007)], STEEL, 14)
        watch(k, fit, f, 0.2256, -0.019)
        sheet(k, round_(0.293, 0.0056, 0.007, 20), RUBBER, FIXED, -0.012)
        lathe(k, SMALL, (0.277, 0.112, 0.002), (0, 0, 1), [(0.0142, 0), (0.0142, 0.004), (0.0126, 0.0056), (0.0112, 0.0046)], CHROME, 36, crease=30)
        lathe(k, SMALL, (0.277, 0.112, 0.002), (0, 0, 1), [(0.0112, 0), (0.0112, 0.0050), (0, 0.0050)], Paint("#4a0d10", 0.2), 32)
        fit.print(f, "lamp-boarding", (0.277, 0.112, 0.0076), 0.0222, 0.0222, True)
        label(k, fit, f, "boarding", 0.258, 0.0796, 0.2955, 0.0904, 0.002)
        for x, y in ((-0.232, 0.134), (0.0188, 0.137), (0.2968, 0.142), (-0.2288, -0.107), (0.0236, -0.104)):
            screw(k, x, y, 0.002 if y > 0 else 0, 0.0036)
        label(k, fit, f, "ats-speed", -0.2028, -0.080, -0.0932, -0.0688, paint=YELLOW, thick=0.0003)
        label(k, fit, f, "recorder", -0.2030, -0.102, -0.0990, -0.0830, paint=YELLOW, thick=0.0003)
        label(k, fit, f, "ats-more", 0.160, -0.0882, 0.262, -0.0750, paint=YELLOW, thick=0.0003)
    # Its hood: a sheet that rises towards the Driver, and two cheeks.
    at = lambda u, v, n=0.0: f.move((u, v, n))
    lip_l, lip_r = np.array((-1.1146, 2.152, 0.330)), np.array((-0.5740, 2.156, 0.330))
    folded(kit, FIXED, [at(-0.243, 0.152), at(0.302, 0.152), lip_r, lip_l], BROWN)
    folded(kit, FIXED, [at(-0.243, 0.152), lip_l, at(-0.2400, 0.029)], BROWN)
    folded(kit, FIXED, [at(0.302, 0.152), at(0.3050, 0.030), lip_r], BROWN)
    bar(kit, FIXED, lip_l, lip_r, 0.004, 0.004, WORN, 0.0012)
    recorder(kit)


def watch(k, fit, f, x, y):
    """The Driver's own, laid in its place, which is empty in the photographs: a railway pocket watch, 50 mm across."""
    lathe(k, SMALL, (x, y, -0.0125), (0, 0, 1), [(0.0235, 0), (0.0252, 0.003), (0.0252, 0.006), (0.0240, 0.0084), (0.0226, 0.0088), (0.0222, 0.0070), (0, 0.0070)], CHROME, 48, crease=30)
    lathe(k, SMALL, (x, y + 0.0250, -0.0080), (0, 1, 0), [(0.0030, 0), (0.0030, 0.003), (0.0046, 0.004), (0.0046, 0.009), (0, 0.0095)], CHROME, 16, crease=30)
    fit.print(f, "dial-watch", (x, y, -0.0050), 0.0446, 0.0446, True)
    ink = Paint("#15161a", 0.4)
    for i, (long, wide, tail) in enumerate(((0.0115, 0.0011, 0.003), (0.0180, 0.0008, 0.003), (0.0195, 0.0003, 0.005))):
        own = Kit()
        plate(own, "hand", [(-tail, -wide * 0.7), (long * 0.75, -wide), (long, -wide * 0.2), (long, wide * 0.2), (long * 0.75, wide), (-tail, wide * 0.7)], 0.0003, lambda u, v, q: np.c_[u, v, q], ink, edge=0.00005)
        fit.moving[f"hand-watch-{i}"] = (own, f.within((x, y, -0.0044 + 0.0005 * i)))


def recorder(kit):
    """The train recorder's camera on the hood, in its bracket."""
    y = 2.156
    box(kit, SMALL, -1.052, -0.986, y - 0.026, y + 0.004, 0.318, 0.340, Paint("#4b5866", 0.4, 0.1, 0), 0.002)
    for x in (-1.037, -1.017, -0.996):
        lathe(kit, SMALL, (x, y - 0.026, 0.330), (0, -1, 0), [(0.0032, 0), (0.0032, 0.006), (0.0020, 0.007), (0.0020, 0.012), (0, 0.012)], STEEL, 10)
    folded(kit, SMALL, [(-1.040, y, 0.318), (-0.980, y, 0.318), (-0.980, 2.192, 0.318), (-1.040, 2.192, 0.318)], ALU, 0.002)
    folded(kit, SMALL, [(-1.031, 2.190, 0.314), (-0.988, 2.190, 0.314), (-0.988, 2.232, 0.314), (-1.031, 2.232, 0.314)], ALU, 0.002)
    box(kit, SMALL, -0.989, -0.941, 2.163, 2.221, 0.262, 0.312, ALU.but(colour="#c9cac4"), 0.002)
    box(kit, SMALL, -0.991, -0.935, 2.158, 2.228, 0.248, 0.262, WHITE.but(rough=0.35), 0.004)
    lathe(kit, SMALL, (-1.010, 2.170, 0.320), (0, 0, 1), [(0.0040, 0), (0.0040, 0.0012), (0, 0.0014)], BLACK, 16)
    tube(kit, SMALL, [(-0.99, 2.205, 0.29), (-1.036, 2.206, 0.300), (-1.049, 2.190, 0.300), (-1.050, 2.170, 0.296), (-1.052, 2.150, 0.285)], 0.0028, BLACK, 8)


def switch_panel(kit, fit):
    f = SWITCHES
    with f.on(kit) as k:
        board(k, FIXED, rect(-0.150, -0.112, 0.0745, 0.134), 0.004, BROWN, edge=0.001)
        block(k, SMALL, (-0.1235, 0.011, 0.0001), (0.0016, 0.246, 0.0006), SEAM, 0.0001)
        for y, name in ((0.101, "washer"), (0.0475, "wiper")):
            lathe(k, SMALL, (-0.086, y - 0.004, 0), (0, 0, 1), [(0.0155, 0), (0.0155, 0.004), (0.0135, 0.006), (0.0075, 0.006), (0.0075, 0.020)], CHROME, 32, crease=30)
            lathe(k, SMALL, (-0.086, y - 0.004, 0.018), (0, 0, 1), [(0.0100, 0), (0.0150, 0.004), (0.0155, 0.012), (0.0145, 0.0150), (0, 0.0155)], KNOB, 36)
            fit.print(f, name, (-0.086, y - 0.004, 0.0342), 0.0255, 0.0255, True)
        label(k, fit, f, "driver-side", -0.0708, 0.082, -0.0608, 0.114)
        push(k, -0.025, 0.100, BLACK, 0.0112, 0.0042)
        push(k, -0.025, 0.0458, BLACK, 0.0112, 0.0042)
        label(k, fit, f, "engine-start", -0.039, 0.117, -0.0068, 0.1268)
        label(k, fit, f, "alarm-hold", -0.0405, 0.0175, -0.008, 0.027)
        lathe(k, SMALL, (0.0395, 0.101, 0), (0, 0, 1), [(0.0146, 0), (0.0146, 0.004), (0.0130, 0.0056), (0.0116, 0.0046), (0.0114, 0.0046), (0, 0.0046)], CHROME, 36, crease=30)
        fit.print(f, "lamp-emergency", (0.0395, 0.101, 0.0052), 0.0230, 0.0230, True)
        label(k, fit, f, "emergency-stop", 0.024, 0.118, 0.056, 0.1275)
        board(k, SMALL, rect(0.0108, 0.0155, 0.0690, 0.0775, 0.002), 0.004, BLACK, edge=0.0008, top=0.004)
        for x, y in ((0.0150, 0.0730), (0.0625, 0.0735), (0.0150, 0.0200), (0.0625, 0.0205)):
            screw(k, x, y, 0.004, 0.0022)
        fit.print(f, "spare-brake", (0.0399, 0.0465, 0.0045), 0.0560, 0.0600)
        lathe(k, SMALL, (0.0345, 0.044, 0.004), (0, 0, 1), [(0.0125, 0), (0.0120, 0.010), (0.0120, 0.022), (0.0182, 0.024), (0.0190, 0.027), (0.0184, 0.031), (0.0120, 0.0345), (0, 0.0355)], RED, 40, crease=40)
        # Which cab drives: a turned switch and a lock under it.
        board(k, FIXED, rect(-0.1125, -0.0850, -0.0325, 0.0130, 0.004), 0.008, BLACK, edge=0.001, top=0.008)
        board(k, SMALL, rect(-0.1100, -0.0820, -0.0350, 0.0110, 0.003), 0.0012, PALE, edge=0.0004, top=0.0092)
        fit.print(f, "cab-change", (-0.0725, -0.0355, 0.0096), 0.0750, 0.0930)
        dial_switch(k, (-0.0750, -0.0187, 0.0092), 45, 0.0195, 0.029)
        lathe(k, SMALL, (-0.0745, -0.0645, 0.0092), (0, 0, 1), [(0.0118, 0), (0.0118, 0.005), (0.0100, 0.0064), (0.0060, 0.0064), (0.0058, 0.0040), (0, 0.0040)], CHROME.but(colour="#6b6a66"), 32, crease=30)
        board(k, SMALL, rect(-0.1095, -0.0960, -0.0340, -0.0840, 0.0005), 0.0006, ALU, edge=0.0002, top=0.0006)
        # Which way it drives.
        board(k, SMALL, rect(-0.0060, -0.0630, 0.0540, -0.0025, 0.004), 0.003, PALE, edge=0.0008, top=0.003)
        fit.print(f, "way", (0.0240, -0.03275, 0.0034), 0.0600, 0.0605)
        lathe(k, SMALL, (0.0160, -0.0325, 0.003), (0, 0, 1), [(0.0185, 0), (0.0185, 0.004), (0.0165, 0.0055), (0.0165, 0.011), (0, 0.0112)], DULL.but(colour="#7c7e7e"), 40, crease=30)
        ball_lever(k, (0.0160, -0.0325, 0.0140), 43, 0.0420, 0.0112)
        for x, y in ((-0.105, -0.1045), (0.0575, -0.103), (-0.129, 0.0188), (-0.130, -0.0965), (0.060, 0.128)):
            screw(k, x, y, 0, 0.0034, DULL)


def dial_switch(k, at, turn, r, long):
    """A turned switch with a finger grip across it that points somewhere: degrees from its frame's x."""
    lathe(k, SMALL, at, (0, 0, 1), [(r, 0), (r, 0.004), (r * 0.9, 0.007), (r * 0.9, 0.012), (0, 0.0122)], KNOB, 36, crease=30)
    with Frame(at).within(turn=math.radians(turn)).on(k) as t:
        sweep(t, SMALL, [(-long * 0.72, 0, 0.010), (-long * 0.3, 0, 0.018), (long * 0.4, 0, 0.018), (long, 0, 0.011)], [(0.012, 0.012), (0.014, 0.018), (0.013, 0.018), (0.006, 0.010)], (0, 1, 0), KNOB, 0.3)
        block(t, SMALL, (long * 0.52, 0, 0.0268), (long * 0.6, 0.0012, 0.0008), WHITE, 0.0002)


def ball_lever(k, at, turn, reach, r):
    """A lever with a ball at its end and an arrowhead at the other, which says where it stands; `turn` is the ball's way."""
    with Frame(at).within(turn=math.radians(turn)).on(k) as t:
        board(t, SMALL, [(-0.0215, 0), (-0.012, -0.0105), (0.004, -0.0095), (0.013, -0.0055), (0.013, 0.0055), (0.004, 0.0095), (-0.012, 0.0105)], 0.008, KNOB, edge=0.0016, top=0.007)
        rod(t, SMALL, (0.008, 0, 0.004), (reach, 0, 0.012), 0.0050, KNOB, 16, r1=0.0040)
        ball(t, SMALL, (reach + r * 0.6, 0, 0.0128), r, KNOB, 28)
        lathe(t, SMALL, (0, 0, 0.007), (0, 0, 1), [(0.0030, 0), (0.0030, 0.0014), (0, 0.0016)], CHROME, 6, crease=20)


def column(kit, fit):
    """Right of the gauges: the fare display's keys over the protection radio, which is let into it."""
    f = GAUGES
    with f.on(kit) as k:
        radio = rect(0.3115, -0.0840, 0.4825, 0.0130)
        board(k, FIXED, [(0.3045, -0.1135), (0.518, -0.1135), (0.518, 0.020), (0.500, 0.020), (0.500, 0.247), (0.3045, 0.247)], 0.022, BROWN, [radio], 0.001, -0.001)
        sheet(k, rect(0.309, -0.087, 0.485, 0.016), RADIO, FIXED, -0.0225)
        with Frame((0, 0, -0.0215)).on(k) as r:
            board(r, SMALL, rect(0.3125, -0.0835, 0.3690, -0.0128), 0.0012, RED.but(rough=0.5, metal=0), edge=0.0003, top=0.0012)
            lathe(r, SMALL, (0.3330, -0.0480, 0.001), (0, 0, 1), [(0.0245, 0), (0.0245, 0.006), (0.0215, 0.009), (0.0110, 0.009), (0.0105, 0.0125), (0, 0.0130)], BLACK, 36, crease=30)
            block(r, SMALL, (0.4275, -0.0025, 0.0004), (0.111, 0.0190, 0.0012), PANEL, 0.0003)
            for x in (0.388, 0.4400):
                lathe(r, SMALL, (x, -0.0668, 0), (0, 0, 1), [(0.0092, 0), (0.0092, 0.003), (0.0078, 0.0044), (0.0076, 0.0110), (0, 0.0116)], BLACK, 28)
            for i in range(20):
                lathe(r, SMALL, (0.4000 + (i % 5) * 0.0063, -0.0360 - (i // 5) * 0.0063, 0.0001), (0, 0, 1), [(0.0020, 0), (0, 0.0001)], RUBBER, 10)
            screw(r, 0.3630, -0.0190, 0.0012, 0.0026)
            fit.print(f, "radio", (0.3970, -0.0355, -0.0195), 0.1690, 0.0960)
        lathe(k, SMALL, (0.3255, -0.0038, -0.0215), (0, 0, 1), [(0.0022, 0), (0, 0.0012)], RED, 12)
        # The keys' housing stands proud of it.
        block(k, FIXED, (0.398, 0.131, 0.0095), (0.160, 0.202, 0.021), CASE, 0.003)
        block(k, FIXED, (0.4180, 0.210, 0.0205), (0.083, 0.021, 0.0010), GLOSS, 0.0004)
        block(k, SMALL, (0.4180, 0.2085, 0.0210), (0.070, 0.0050, 0.0012), RUBBER, 0.0003)
        board(k, SMALL, rect(0.3620, 0.0400, 0.4720, 0.1930, 0.002), 0.0012, BLACK.but(rough=0.35), edge=0.0004, top=0.0212)
        block(k, SMALL, (0.4180, 0.1690, 0.0212), (0.094, 0.0082, 0.0008), GLOSS.but(colour="#2b0a0c"), 0.0002)
        block(k, SMALL, (0.3790, 0.1855, 0.0215), (0.0120, 0.0076, 0.0026), BLACK, 0.0006)
        for row in range(5):
            for col in range(3):
                key(k, 0.3882 + col * 0.0193, 0.1382 - row * 0.0195, 0.0158, 0.0160, 0.0212, YELLOW if not row or (row == 4 and col) else KEYS, 0.0020)
        fit.print(f, "keypad", (0.4170, 0.1165, 0.0236), 0.1040, 0.1500)
        for x in (0.4550, 0.4400, 0.4250, 0.4100):
            lathe(k, SMALL, (x, 0.1800, 0.0212), (0, 0, 1), [(0.0016, 0), (0, 0.0008)], DULL.but(colour="#4a4a44"), 10)
        for x, y in ((0.3390, 0.0310), (0.5115, -0.0925), (0.3115, 0.0290), (0.4940, 0.0290)):
            screw(k, x, y, 0 if x > 0.35 else 0.0, 0.0032)
    # Its side and its head, back to the front of the car.
    x0, x1, x2 = -0.571, -0.3755, -0.357
    a, b = f.move((0, 0.247, 0)), f.move((0, -0.1135, 0))
    folded(kit, MID, [(x1, a[1], a[2] - 0.002), (x1, 1.83, b[2]), (x1, 1.83, 0.02), (x1, a[1], 0.02)], BROWN)
    folded(kit, MID, [(x0, a[1], a[2]), (x1, a[1], a[2]), (x1, a[1], 0.02), (x0, a[1], 0.02)], BROWN)
    folded(kit, MID, [(x0, a[1], a[2]), (x0, a[1], 0.02), (x0, 1.98, 0.02), (x0, 1.98, 0.25)], BROWN)
    c = f.move((0, 0.020, 0))
    folded(kit, MID, [(x2, c[1], c[2]), (x2, b[1], b[2]), (x2, b[1], 0.02), (x2, c[1], 0.02)], BROWN)
    folded(kit, MID, [(x1, c[1], c[2]), (x2, c[1], c[2]), (x2, c[1], 0.02), (x1, c[1], 0.02)], BROWN)


ROUND, BEND = 0.074, -0.083                                # the left part's round nose, and where on the desk's top it begins
FLAT, ARC = 0.124 - BEND, 0.074 * math.radians(90.86)
HUB = TOP.move((0, BEND, -ROUND))


def along(s, h=0.0):
    """Down the left part of the desk, `s` from its back: over the top, round the nose and down the front; `h` above it."""
    if s <= FLAT:
        return TOP.move((0, 0.124 - s, h))
    if s <= FLAT + ARC:
        a = math.radians(9.42) + (s - FLAT) / ROUND
        return HUB + (0, (ROUND + h) * math.cos(a), (ROUND + h) * math.sin(a))
    return FRONT.move((0, 0.0027 - (s - FLAT - ARC), h))


def strip(kit, mesh, x0, x1, s0, s1, h, paint, thick=0.0):
    """A band of the curved part between two x."""
    steps = np.r_[s0, [s for s in np.linspace(FLAT, FLAT + ARC, 19) if s0 < s < s1], s1]
    rows = np.array([[along(s, h) * (0, 1, 1) + (x, 0, 0) for x in (x0, x1)] for s in steps])
    grid(kit, mesh, rows, paint, out=(0, 1, 1), crease=60)
    if thick:
        for x, way in ((x0, (-1, 0, 0)), (x1, (1, 0, 0))):
            grid(kit, mesh, np.array([[along(s, q) * (0, 1, 1) + (x, 0, 0) for q in (h - thick, h)] for s in steps]), paint, out=way, crease=60)


def power(kit, fit):
    """The left part, and the handle in its slot. It turns about the middle of the round nose."""
    x0, x1, X = -1.337, -1.0150, lambda u: -0.875 + u
    s0, s1, w0, w1 = 0.170, 0.389, 0.2195, 0.2360
    strip(kit, FIXED, x0, x1, 0.0, 0.0850, 0, BROWN)
    for a, b, p, q in ((x0, X(-0.2665), 0.0868, 0.404), (X(-0.2475), x1, 0.0868, 0.404), (X(-0.2665), X(-0.2475), 0.0868, w0), (X(-0.2665), X(-0.2475), w1, 0.404)):
        strip(kit, FIXED, a, b, p, q, 0, BROWN)
    strip(kit, SMALL, x0, x1, 0.0850, 0.0868, -0.0006, SEAM)
    for x, way in ((x0, (-1, 0, 0)), (x1, (1, 0, 0))):
        rows = np.array([[along(s) * (0, 1, 1) + (x, 0, 0), np.array((x, max(1.62, along(s)[1] - 0.10), min(along(s)[2], 0.55)))] for s in np.linspace(0, 0.404, 28)])
        grid(kit, FIXED, rows, BROWN, out=way, crease=60)
    foot = along(0.404)
    folded(kit, MID, [(x0, foot[1], foot[2]), (x1, foot[1], foot[2]), (x1, foot[1], 0.34), (x0, foot[1], 0.34)], FLOORBOX)
    tube(kit, SMALL, [along(s, 0.001) * (0, 1, 1) + (x0 - 0.004, 0, 0) for s in np.linspace(0, 0.404, 30)], 0.0050, RUBBER, 8, 0)
    # The steel plate over it, with the slot, the band that closes it and the window for the notch.
    a, b = 0.208, 0.344
    for u0, u1, p, q in ((-0.322, -0.2995, s0, s1), (-0.2995, -0.2715, s0, a), (-0.2995, -0.2715, b, s1), (-0.2715, -0.2665, s0, s1), (-0.2665, -0.2475, s0, w0), (-0.2665, -0.2475, w1, s1), (-0.2475, -0.229, s0, s1)):
        strip(kit, SMALL, X(u0), X(u1), p, q, 0.0022, STEELPLATE, 0.0022)
    strip(kit, SMALL, X(-0.2990), X(-0.2720), a, b, 0.0004, RUBBER)
    strip(kit, SMALL, X(-0.2972), X(-0.2738), a + 0.001, b - 0.002, 0.0016, STEELPLATE)
    for u, s in ((-0.3165, 0.177), (-0.2365, 0.177), (-0.3150, 0.378), (-0.2360, 0.378)):
        on = Frame(along(s, 0.0022) * (0, 1, 1) + (X(u), 0, 0), (1, 0, 0), TOP.axes[1] if s < FLAT else FRONT.axes[1])
        with on.on(kit) as k:
            screw(k, 0, 0, 0, 0.0046)
    with Frame(along(0.2275, 0.0022) * (0, 1, 1) + (X(-0.2410), 0, 0), (1, 0, 0), (0, math.sin(0.45), -math.cos(0.45))).on(kit) as k:
        block(k, SMALL, (0, 0, 0.0002), (0.0095, 0.0009, 0.0004), BLACK, 0.0001)
    lever, tilt = Kit(), 0.367                             # how far the stem leans from upright with the power off
    c, s = math.cos(tilt), math.sin(tilt)
    x = X(-0.2855)
    tube(lever, "lever", [(0, 0.055 * c, 0.055 * s), (0, 0.084 * c, 0.084 * s), (0, 0.0935, 0.0275), (0, 0.108, 0.0140), (0, 0.122, -0.0030), (0, 0.133, -0.0190)], 0.0108, ALU.but(rough=0.3, metal=0.75), 20, 6)
    way = np.array((0, 0.0106, -0.0143))
    lathe(lever, "lever", (0, 0.1235, -0.0060), way, [(0.0108, 0), (0.0134, 0.001), (0.0136, 0.011), (0.0126, 0.012)], CHROME, 28, crease=30)
    lathe(lever, "lever", (0, 0.1300, -0.0150), way, [(0.0126, 0), (0.0215, 0.003), (0.0290, 0.010), (0.0322, 0.019), (0.0310, 0.027), (0.0250, 0.0345), (0.0140, 0.0385), (0, 0.0395)], GLOSS.but(rough=0.1), 48, crease=60)
    # The notch, written on a drum behind the window, which no light from outside is worked out for.
    r, at = 0.0725, math.radians(9.42) + (0.2278 - FLAT) / ROUND
    for i, sign in enumerate(("切", "1", "2", "3", "4", "5")):
        a0 = at - i * NOTCH
        rows = np.array([[(q, r * math.cos(t), r * math.sin(t)) for q in (0.0165, 0.0405)] for t in (a0 - NOTCH / 2, a0, a0 + NOTCH / 2)])
        grid(lever, "lever", rows, PALE.but(glow=0.16), out=(0, 1, 0.3), crease=60)
        on = Frame((0.0285, (r + 0.0003) * math.cos(a0), (r + 0.0003) * math.sin(a0)), (1, 0, 0), (0, math.sin(a0), -math.cos(a0)))
        with on.on(lever) as k:
            written(k, "lever", sign, 0.0200, BLACK, 0.0002)
    fit.moving["lever-power"] = (lever, Frame(HUB * (0, 1, 1) + (x, 0, 0)))
    fit.rod((0, 0.09, 0.03), (0, 0.125, -0.008), 0.0105, "lever-power")
    fit.rod((0, 0.133, -0.02), (0, 0.158, -0.052), 0.026, "lever-power")


NOTCH = math.radians(13)                                   # what the handle turns by from one notch to the next: ASSUMED


def written(k, mesh, text, high, paint, bold=0.0):
    """Letters as flat shapes, in the free font that comes with Blender (Noto Sans CJK, OFL), their strokes `bold` wider to each side."""
    import bpy
    from pathlib import Path
    fonts = Path(bpy.utils.resource_path("LOCAL")) / "datafiles" / "fonts"
    curve = bpy.data.curves.new("letters", "FONT")
    curve.body, curve.size, curve.align_x, curve.align_y, curve.resolution_u = text, high * 1.15, "CENTER", "CENTER", 3
    curve.offset = bold
    curve.font = bpy.data.fonts.load(str(next(fonts.glob("Noto Sans CJK*"))), check_existing=True)
    ob = bpy.data.objects.new("letters", curve)
    mesh_ = ob.to_mesh()
    p = np.array([v.co for v in mesh_.vertices])
    faces = [tuple(f.vertices) for f in mesh_.polygons]
    way = lambda f: np.cross(p[f[1]] - p[f[0]], p[f[2]] - p[f[0]])[2] > 0
    k.add(mesh, p, [f if way(f) else f[::-1] for f in faces], paint)
    ob.to_mesh_clear()
    bpy.data.objects.remove(ob)


def desktop(kit, fit):
    f, end = TOP, 0.527
    with f.on(kit) as k:
        tray = rect(-0.094, -0.046, 0.134, 0.096, 0.004)
        board(k, FIXED, rect(-0.134, -0.1515, end, 0.1245, 0.0005), 0.024, BROWN, [tray], 0.0004)
        for x in (0.1535, 0.4155):                          # joints of the plates
            block(k, SMALL, (x, 0.004 if x > 0.4 else 0.04, 0.0001), (0.0018, 0.31 if x > 0.4 else 0.17, 0.0006), SEAM, 0.0001)
        block(k, SMALL, (0.2850, -0.1420, 0.0014), (0.0018, 0.0220, 0.0006), SEAM, 0.0001)
        for u, v in ((-0.1185, 0.1075), (-0.1145, -0.1535 + 0.004), (0.1615, 0.1155), (-0.158, 0.1075), (-0.158, 0.0520), (-0.2005, 0.0265), (-0.4400, 0.0450), (-0.4000, 0.0220), (-0.4420, 0.0990)):
            screw(k, u, v, 0, 0.0044)
        push(k, -0.3868, 0.0817, RED.but(rough=0.5), 0.0106, 0.0200, dome=0.08)
        fit.print(f, "stop-cap", (-0.3868, 0.0817, 0.0212), 0.0195, 0.0195, True)
        push(k, -0.2053, 0.0814, BLACK, 0.0106, 0.0190, dome=0.12)
        label(k, fit, f, "engine-stop", -0.4020, 0.0436, -0.3675, 0.0566)
        label(k, fit, f, "engine-brake", -0.2270, 0.0493, -0.1810, 0.0612)
        doors(k, fit, f)
        gear(k, fit, f)
        alertness(k, fit, f)
        broadcasting(k, fit, f)
        stand(k, fit, f)
    # The round nose, and the front under it in its three parts.
    r = 0.0065
    c = f.move((0, -0.1515, -r)) * (0, 1, 1)
    rows = np.array([[c + (x, r * math.cos(a), r * math.sin(a)) for x in (-1.009, -0.348)] for a in np.linspace(math.radians(9.42), math.radians(100.28), 9)])
    grid(kit, FIXED, rows, WORN.but(grime=0.38), out=(0, 1, 1), crease=60)
    top = 0.0705
    with FRONT.on(kit) as k:
        for u0, u1 in ((-0.134, 0.2628), (0.2645, 0.3705)):
            board(k, FIXED, rect(u0, -0.079, u1, top, 0.0008), 0.004, BROWN, edge=0.0008)
        block(k, SMALL, (0.2636, -0.004, -0.003), (0.004, 0.15, 0.001), SEAM, 0.0001)
        for u, v, r_ in ((-0.1115, -0.069, 0.0054), (0.2490, -0.0600, 0.0054), (0.2700, 0.0605, 0.0032), (0.3600, 0.0600, 0.0032), (0.2730, -0.0610, 0.0032), (0.3620, -0.0620, 0.0032)):
            screw(k, u, v, 0, r_, BROWN.but(colour="#83604c", metal=0.15) if r_ > 0.005 else STEEL)
        # The lamp switch, and the button that answers the ATS.
        board(k, FIXED, rect(-0.0270, -0.0360, 0.0360, 0.0300, 0.004), 0.012, BLACK, edge=0.001, top=0.012)
        board(k, SMALL, rect(-0.0255, -0.0345, 0.0345, 0.0265, 0.003), 0.0010, PLATE, edge=0.0004, top=0.0130)
        fit.print(FRONT, "lamps-switch", (0.0045, -0.0040, 0.0135), 0.0600, 0.0610)
        with Frame((0.0045, -0.0060, 0.0130)).on(k) as t:
            lathe(t, SMALL, (0, 0, 0), (0, 0, 1), [(0.0190, 0), (0.0190, 0.007), (0.0178, 0.008)], CHROME, 40, crease=30)
            dial_switch(t, (0, 0, 0.007), -78, 0.0178, 0.034)
        lathe(k, SMALL, (0.1290, 0.0130, 0), (0, 0, 1), [(0.0160, 0), (0.0160, 0.006), (0.0150, 0.009), (0.0118, 0.009), (0.0116, 0.006)], CHROME, 40, crease=30)
        lathe(k, SMALL, (0.1290, 0.0130, 0.003), (0, 0, 1), [(0.0113, 0), (0.0113, 0.0185), (0.0104, 0.0200), (0, 0.0202)], WHITE.but(rough=0.4), 36, crease=40)
        fit.print(FRONT, "ats-check", (0.1290, 0.0130, 0.0236), 0.0195, 0.0195, True)
    with PILLAR.on(kit) as k:
        board(k, FIXED, rect(0.3740, -0.1010, 0.5270, 0.0745, 0.001), 0.004, BROWN, edge=0.0012)
        board(k, FIXED, rect(0.3740, GROUND - 1.7404, 0.5270, -0.1030, 0.001), 0.004, BROWN, edge=0.0012)
        block(k, FIXED, (0.3725, -0.23, -0.012), (0.002, 0.61, 0.024), WORN, 0.0006)
        for u, v in ((0.3880, 0.0640), (0.5080, 0.0655), (0.3880, -0.0905), (0.5150, -0.0880), (0.3885, -0.1165), (0.5150, -0.1200), (0.3900, -0.2410), (0.3920, -0.3670), (0.3920, -0.4900)):
            screw(k, u, v, 0, 0.0034)
        board(k, SMALL, rect(0.4070, -0.0670, 0.4420, 0.0130, 0.002), 0.009, BLACK, edge=0.0015, top=0.009)
        label(k, fit, PILLAR, "heated-glass", 0.4170, -0.0260, 0.4290, 0.0010, 0.009, Paint("#1f6b3c", 0.4, 0, 0, 0.1))
        lathe(k, SMALL, (0.4245, -0.0500, 0.009), (0, 0, 1), [(0.0080, 0), (0.0080, 0.003), (0.0062, 0.005), (0, 0.0052)], BLACK, 24)
        lathe(k, SMALL, (0.4730, -0.0230, 0), (0, 0, 1), [(0.0210, 0), (0.0210, 0.0014), (0.0205, 0.0018), (0, 0.0018)], PALE, 40)
        fit.print(PILLAR, "heater", (0.4730, -0.0230, 0.0022), 0.0410, 0.0410, True)
        lathe(k, SMALL, (0.4730, -0.0230, 0.0018), (0, 0, 1), [(0.0095, 0), (0.0095, 0.008), (0.0075, 0.010), (0.0070, 0.022), (0.0130, 0.026), (0.0165, 0.031), (0.0160, 0.036), (0.0100, 0.0395), (0, 0.040)], KNOB, 32, crease=40)


def doors(k, fit, f):
    """The buttons of the doors in their sunk tray: those that open under clear flaps, one that shuts below; and how the train is staffed."""
    deep = -0.0215
    sheet(k, rect(-0.098, -0.050, 0.138, 0.100), Paint("#3c2f29", 0.5, 0, 0.1), FIXED, deep)
    for x0, x1 in ((-0.1120, -0.0945), (0.1345, 0.1500)):
        board(k, SMALL, rect(x0, -0.0470, x1, 0.0965, 0.002), 0.0016, Paint("#3c2f29", 0.45, 0.1, 0), edge=0.0004, top=0.0016)
        for y in (0.0890, -0.0370):
            screw(k, (x0 + x1) / 2, y, 0.0016, 0.0040)
    for side, x in ((-1, -0.0710), (1, 0.1080)):
        for y in (0.0890, 0.0390):
            lathe(k, SMALL, (x, y, deep), (0, 0, 1), [(0.0142, 0), (0.0142, 0.006), (0.0128, 0.0075), (0.0116, 0.0075)], BLACK, 32, crease=30)
            lathe(k, SMALL, (x, y, deep), (0, 0, 1), [(0.0114, 0), (0.0114, 0.0088), (0.0100, 0.0100), (0, 0.0104)], ORANGE, 32, crease=40)
            # Its flap, on two hinges at the outer side.
            u0, u1, z = (x - 0.024, x + 0.027, 0.0035) if side < 0 else (x - 0.027, x + 0.024, 0.0035)
            k.add("glass", [(u0, y - 0.0235, z), (u1, y - 0.0235, z), (u1, y + 0.0235, z), (u0, y + 0.0235, z)], [(0, 1, 2, 3)], SATIN)
            clear = Paint("#a9adab", 0.12, 0.1, 0)
            for a, b in (((u0, y - 0.0235), (u1, y - 0.0235)), ((u0, y + 0.0235), (u1, y + 0.0235)), ((u0 if side > 0 else u1, y - 0.0235), (u0 if side > 0 else u1, y + 0.0235))):
                bar(k, SMALL, (*a, z), (*b, z), 0.0012, 0.0020, clear, 0.0003)
            for q in (-0.010, 0.010):
                screw(k, x + side * 0.0195, y + q, z + 0.0008, 0.0030)
        lathe(k, SMALL, (x, -0.0110, deep), (0, 0, 1), [(0.0150, 0), (0.0150, 0.005), (0.0135, 0.0095), (0.0090, 0.0112), (0, 0.0118)], BLACK, 32, crease=40)
        for y0, y1, name in ((0.0600, 0.0900, None), (0.0080, 0.0390, "open"), (-0.0420, -0.0120, "shut")):
            u = -0.1185 if side < 0 else 0.1565
            label(k, fit, f, name and f"{name}-{'left' if side < 0 else 'right'}", u - 0.0045, y0, u + 0.0045, y1, 0, BLACK.but(rough=0.4), thick=0.0004)
    board(k, SMALL, rect(-0.0180, 0.0185, 0.0550, 0.0685, 0.001), 0.0014, PLATE, edge=0.0003, top=deep + 0.0014)
    fit.print(f, "door-way", (0.0185, 0.0435, deep + 0.0018), 0.0730, 0.0500)
    lathe(k, SMALL, (0.0193, 0.0540, deep + 0.0014), (0, 0, 1), [(0.0140, 0), (0.0140, 0.004), (0.0128, 0.0060), (0.0060, 0.0064), (0.0052, 0.0050), (0, 0.0050)], CHROME, 36, crease=30)
    for x in (-0.0350, 0.0705):
        for y in (0.0470, -0.0060):
            screw(k, x, y, deep, 0.0036)
    label(k, fit, f, "staffed", -0.0080, 0.0045, 0.0090, 0.0125, deep, thick=0.0004)
    label(k, fit, f, "unstaffed", 0.0315, 0.0045, 0.0490, 0.0125, deep, thick=0.0004)
    lens = ORANGE.but(colour="#c2521d", glow=0.12)
    lathe(k, SMALL, (0.0206, -0.0110, deep), (0, 0, 1), [(0.0150, 0), (0.0150, 0.003), (0.0132, 0.005), (0.0132, 0.012), (0, 0.0124)], lens, 36, crease=30)
    with Frame((0.0206, -0.0110, deep + 0.012)).within(turn=math.radians(112)).on(k) as t:
        board(t, SMALL, [(-0.0125, -0.0040), (0.0060, -0.0050), (0.0200, 0), (0.0060, 0.0050), (-0.0125, 0.0040)], 0.0095, lens, edge=0.0012, top=0.0092)


def gear(k, fit, f):
    """The lever of the gearbox: converter, neutral, direct. It stands at the converter, where a drive begins."""
    board(k, FIXED, rect(-0.1100, -0.1300, -0.0470, -0.0650, 0.004), 0.007, BLACK, edge=0.0012, top=0.007)
    board(k, SMALL, rect(-0.1085, -0.1280, -0.0485, -0.0665, 0.003), 0.0014, PLATE, edge=0.0005, top=0.0084)
    fit.print(f, "gears", (-0.0785, -0.0973, 0.0088), 0.0600, 0.0610)
    lathe(k, SMALL, (-0.0785, -0.0973, 0.0084), (0, 0, 1), [(0.0175, 0), (0.0175, 0.006), (0.0140, 0.010), (0.0118, 0.012), (0.0118, 0.030), (0.0108, 0.0315), (0, 0.0318)], KNOB, 36, crease=30)
    ball_lever(k, (-0.0785, -0.0973, 0.0365), -45, 0.0400, 0.0105)


def alertness(k, fit, f):
    """The button that answers the EB, lit from within, and the covered one beside it, whose sign cannot be read."""
    board(k, SMALL, rect(0.0610, -0.1455, 0.0980, -0.0610, 0.004), 0.0014, BROWN.but(metal=0.15), edge=0.0005, top=0.0014)
    for x, y in ((0.0655, -0.0665), (0.0935, -0.0660), (0.0655, -0.1405), (0.0935, -0.1400)):
        screw(k, x, y, 0.0014, 0.0042)
    block(k, SMALL, (0.0790, -0.1020, 0.0095), (0.0310, 0.0420, 0.0170), BLACK, 0.0012)
    block(k, SMALL, (0.0790, -0.1010, 0.0240), (0.0280, 0.0380, 0.0140), ORANGE, 0.0020)
    fit.print(f, "eb-button", (0.0790, -0.1010, 0.0316), 0.0255, 0.0355)
    board(k, SMALL, rect(0.0985, -0.0915, 0.1640, -0.0485, 0.003), 0.003, Paint("#3a322e", 0.4, 0, 0), edge=0.0006, top=0.003)
    for x in (0.1055, 0.1560):
        screw(k, x, -0.0690, 0.003, 0.0044)
    block(k, SMALL, (0.1310, -0.0650, 0.0075), (0.0270, 0.0270, 0.0100), BLACK, 0.0010)
    block(k, SMALL, (0.1310, -0.0640, 0.0150), (0.0225, 0.0190, 0.0050), Paint("#a58d97", 0.3, 0, 0), 0.0010)
    k.add("glass", [(0.1310 + a * 0.0135, -0.0640 + b * 0.0125, 0.0200) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))], [(0, 1, 2, 3)], SATIN)


def broadcasting(k, fit, f):
    """Right of the brake: the loudspeakers' plate, what it speaks to, and an ashtray's lid."""
    board(k, SMALL, rect(0.4200, -0.1285, 0.5130, 0.0110, 0.002), 0.0016, PLATE.but(grime=0.1), edge=0.0005, top=0.0016)
    for x, y in ((0.4260, 0.0040), (0.5065, 0.0050), (0.4260, -0.1205), (0.5065, -0.1190), (0.4480, -0.0200)):
        screw(k, x, y, 0.0016, 0.0042)
    fit.print(f, "speakers", (0.4665, -0.0588, 0.0020), 0.0900, 0.1360)
    for x, y, paint in ((0.4870, -0.0262, RED), (0.4490, -0.0600, KNOB), (0.4870, -0.0575, KNOB), (0.4865, -0.0900, KNOB)):
        lathe(k, SMALL, (x, y, 0.0016), (0, 0, 1), [(0.0092, 0), (0.0092, 0.0012), (0.0076, 0.0016), (0.0070, 0.0160), (0.0060, 0.0172), (0, 0.0174)], paint, 28, crease=40)
    with Frame((0.4475, -0.0885, 0.0016)).on(k) as t:
        toggle(t, 0, 0, 0.3)
    label(k, fit, f, "talk-to", 0.4640, 0.0245, 0.5075, 0.0430)
    label(k, fit, f, "talk-out", 0.4770, 0.0455, 0.4955, 0.0560)
    label(k, None, f, None, 0.4800, 0.0700, 0.4965, 0.0820)
    with Frame((0.4862, 0.0630, 0)).on(k) as t:
        lathe(t, SMALL, (0, 0, 0), (0, 0, 1), [(0.0072, 0), (0.0072, 0.003), (0.0050, 0.005), (0.0040, 0.009)], STEEL, 6, crease=20)
        rod(t, SMALL, (0, 0, 0.006), (0, 0.011, 0.032), 0.0044, BLACK, 14, r1=0.0052)
    label(k, None, f, None, 0.4330, 0.0820, 0.4560, 0.1000, 0.0040, WHITE.but(rough=0.4), thick=0.0010)
    lathe(k, SMALL, (0.4400, 0.0680, 0), (0, 0, 1), [(0.0150, 0), (0.0150, 0.003), (0.0130, 0.005), (0.0118, 0.0036), (0, 0.0030)], CHROME, 32, crease=30)


VALVE = (0.281, -0.045)
STAND = np.array([(0.165, 0.030), (0.165, -0.022), (0.1690, -0.045), (0.1775, -0.069), (0.1890, -0.088), (0.2050, -0.105), (0.2240, -0.120), (0.2450, -0.130), (0.2650, -0.1345), (0.2850, -0.1355), (0.3060, -0.1300),
                  (0.3280, -0.1165), (0.3480, -0.099), (0.3660, -0.078), (0.3820, -0.054), (0.3930, -0.030), (0.3985, -0.008), (0.3985, 0.030)])


def stand(k, fit, f):
    """The round housing of the brake valve, and the valve with its handle on."""
    high = 0.097
    board(k, FIXED, [(0.1500, -0.1535), (0.4140, -0.1535), (0.4140, 0.0050), (0.1650, 0.0050), (0.1650, -0.0550), (0.1500, -0.0550)], 0.0014, BROWN, edge=0.0004, top=0.0014)
    side = np.vstack([smooth_path(np.c_[STAND, np.zeros(len(STAND))], 3)[:, :2]])
    foot = np.vstack([[(0.165, 0.0390)], side, [(0.3985, 0.0390)]])
    head = foot
    r = 0.0035                                             # its edge is round
    rings = [(foot, 0.0)] + [(grown(head, r * (math.cos(a) - 1)), high - r + r * math.sin(a)) for a in np.linspace(0, math.pi / 2, 4)]
    n, top = len(foot), rings[-1][0]
    k.add(FIXED, np.vstack([np.c_[line, np.full(n, h)] for line, h in rings]),
          [(r * n + i, r * n + (i + 1) % n, (r + 1) * n + (i + 1) % n, (r + 1) * n + i) for r in range(4) for i in range(n)], BROWN, crease=40)
    v, t = cut(top)
    p = np.c_[v, np.full(len(v), high)]
    k.add(FIXED, p, [tuple(q) if np.cross(p[q[1]] - p[q[0]], p[q[2]] - p[q[0]])[2] > 0 else tuple(q[::-1]) for q in t], BROWN)
    x, y = VALVE
    block(k, SMALL, (0.2810, -0.1050, high), (0.0020, 0.0600, 0.0008), SEAM, 0.0001)
    block(k, SMALL, (0.2835, -0.1350, high / 2), (0.0020, 0.0020, high - 0.002), SEAM, 0.0001)
    for u, h in ((0.2585, 0.075), (0.2585, 0.024), (0.3080, 0.075), (0.3080, 0.024)):
        near = side[np.argmin(np.abs(side[:, 0] - u) + (side[:, 1] > -0.09))]
        out = near - np.array((x, -0.02)); out /= np.linalg.norm(out)
        with Frame((near[0], near[1], h), (-out[1], out[0], 0) if out[1] < 0 else (out[1], -out[0], 0), (0, 0, 1)).on(k) as s:
            screw(s, 0, 0, 0, 0.0036)
    with Frame((x, y, high)).on(k) as v_:
        lathe(v_, SMALL, (0, 0, 0), (0, 0, 1), [(0.0365, 0), (0.0365, 0.003), (0.0340, 0.005), (0.0310, 0.009)], Paint("#a7adae", 0.6, 0.1, 0.4), 40, crease=30)
        lobes = [(q[0], q[1]) for q in ((0.0385 + 0.0030 * math.cos(9 * t)) * np.array((math.cos(t), math.sin(t))) for t in np.linspace(0, 2 * math.pi, 108, endpoint=False))]
        iron = Paint("#6f6d69", 0.36, 0.6, 0.3)
        board(v_, SMALL, lobes, 0.040, iron, edge=0.003, top=0.048)
        for a in (20, 150, 265):
            with Frame((0, 0, 0)).within(turn=math.radians(a)).on(v_) as w:
                board(w, SMALL, rounded([(0.030, -0.013), (0.053, -0.010), (0.058, 0), (0.053, 0.010), (0.030, 0.013)], 0.004), 0.013, iron, edge=0.002, top=0.049)
        lathe(v_, SMALL, (0, 0, 0.047), (0, 0, 1), [(0.0270, 0), (0.0270, 0.004), (0.0245, 0.0055), (0.0120, 0.0050)], CHROME, 40, crease=30)
        lathe(v_, SMALL, (0, 0, 0.048), (0, 0, 1), [(0.0115, 0), (0.0115, 0.026), (0, 0.026)], ALU, 28, crease=30)
        # The cup round the spindle, open on one side, where the handle is put on and taken off.
        wall = [(0.0245, 0), (0.0290, 0), (0.0290, 0.036), (0.0280, 0.0385), (0.0255, 0.0385), (0.0245, 0.036), (0.0245, 0)]
        lathe(v_, SMALL, (0, 0, 0.050), (0, 0, 1), wall, CHROME, 56, crease=30, arc=(60, 350))
        for a in (60, 350):
            for way in (1, -1):
                v_.add(SMALL, [_turned(a, r_, h) for r_, h in ((0.0245, 0.050), (0.0290, 0.050), (0.0290, 0.0870), (0.0245, 0.0870))], [(0, 1, 2, 3)[::way]], CHROME)
    handle(k, fit, f, (x, y, high + 0.0745))


def _turned(deg, r, h):
    """A point as `lathe` counts its turns about z."""
    _, u, v = frame_of((0, 0, 1))
    t = math.radians(deg)
    return r * (math.cos(t) * u + math.sin(t) * v) + np.array((0, 0, h))


def handle(k, fit, f, at):
    """Laid on the spindle and turned about it; it is drawn pointing at the Driver, which is 0."""
    own = Kit()
    lathe(own, "lever", (0, 0, 0), (0, 0, 1), [(0.0150, 0), (0.0205, 0.004), (0.0215, 0.014), (0.0205, 0.030), (0.0150, 0.036), (0.0060, 0.0375), (0, 0.0375)], BRONZE, 36, crease=35)
    sweep(own, "lever", [(0, -0.010, 0.018), (0, -0.040, 0.021), (0, -0.075, 0.026), (0, -0.102, 0.030)], [(0.026, 0.020), (0.019, 0.015), (0.016, 0.013), (0.018, 0.018)], (1, 0, 0), BRONZE, 0.45)
    way = np.array((0, -1, 0.10))
    lathe(own, "lever", (0, -0.098, 0.030), way, [(0.0088, 0), (0.0128, 0.002), (0.0134, 0.010), (0.0128, 0.017), (0.0112, 0.018)], BRASS, 28, crease=30)
    lathe(own, "lever", (0, -0.114, 0.0316), way, [(0.0112, 0), (0.0142, 0.010), (0.0158, 0.034), (0.0152, 0.062), (0.0130, 0.084), (0.0092, 0.094), (0, 0.097)], WOOD, 32, crease=50)
    fit.moving["lever-brake"] = (own, f.within(at))
    fit.rod((0, -0.02, 0.02), (0, -0.10, 0.03), 0.009, "lever-brake")
    fit.rod((0, -0.11, 0.031), (0, -0.20, 0.040), 0.014, "lever-brake")


# ── On the left ────────────────────────────────────────────────────────────

def paddle(k, x, y, up, long=0.055):
    """A toggle switch with a long black finger, its plate behind it."""
    block(k, SMALL, (x, y, 0.0005), (0.0165, 0.044, 0.001), PLATE, 0.0004)
    lathe(k, SMALL, (x, y, 0.001), (0, 0, 1), [(0.0072, 0), (0.0072, 0.003), (0.0052, 0.004), (0.0050, 0.009)], CHROME, 12, crease=20)
    a = 0.35 if up else -0.35
    bar(k, SMALL, (x, y, 0.006), (x, y + long * math.sin(a), 0.006 + long * math.cos(a)), 0.0105, 0.0055, KNOB, 0.0015)


def breaker(k, x, y, on):
    board(k, SMALL, rect(x - 0.0175, y, x + 0.0175, y + 0.066, 0.001), 0.003, BLACK, edge=0.0006, top=0.003)
    block(k, SMALL, (x, y + 0.033, 0.0034), (0.024, 0.054, 0.002), GLOSS, 0.0006)
    bar(k, SMALL, (x, y + 0.033, 0.002), (x, y + 0.033 + (0.014 if on else -0.014), 0.036), 0.013, 0.010, KNOB if on else Paint("#a8802c", 0.35), 0.002)


def left_box(kit, fit):
    """The box of switches on the left wall, the interphone on its back, and what hangs under it."""
    x0, x1, z0, z1, y0, y1 = LEFT, -1.244, 0.222, 0.508, 2.102, 2.98
    box(kit, FIXED, x0 - 0.01, x1 - 0.0012, y0, y1, z0, z1, WHITEBOX, 0.004)
    with BOX.on(kit) as k:
        for a, b, c, d in ((-0.103, -0.093, 0.174, 0.130), (-0.103, 0.134, 0.174, 0.372), (-0.103, 0.376, 0.174, 0.770)):
            board(k, FIXED, rect(a, b, c, d, 0.003), 0.0024, WHITEBOX, edge=0.0008, top=0.0012)
            for x, y in ((a + 0.007, b + 0.007), (c - 0.007, b + 0.007), (a + 0.007, d - 0.007), (c - 0.007, d - 0.007)):
                screw(k, x, y, 0.0012, 0.0040)
        for i, x in enumerate((-0.0145, 0.0445, 0.1315)):
            breaker(k, x, 0.0, i != 2)
        for a, b, paint in ((-0.033, 0.0100, BRASS), (0.0250, 0.0690, BRASS.but(colour="#d2cba8")), (0.1070, 0.1500, PALE)):
            label(k, None, BOX, None, a, -0.0450, b, -0.0285, 0.0012, paint)
        for x, up in ((-0.0080, False), (0.0420, False), (0.0890, True), (0.1350, True)):
            paddle(k, x, 0.2480, up)
            paddle(k, x, 0.1860, False)
        for i, name in enumerate(("gauge-lamp", "saloon-lamp", None, None)):
            label(k, fit, BOX, name, -0.030 + i * 0.0465, 0.2130, 0.0130 + i * 0.0465, 0.2290, 0.0012, PALE if i < 2 else BRASS.but(colour="#d2cba8"))
        for i, name in enumerate(("one-man", None, None, None)):
            label(k, fit, BOX, name, -0.030 + i * 0.0465, 0.1460, 0.0130 + i * 0.0465, 0.1620, 0.0012, (PALE, WHITE, PALE, BRASS)[i])
        for row in range(7):
            for col in range(2 + row % 2):
                lathe(k, SMALL, (0.0890 + col * 0.0155 - (row % 2) * 0.00775, 0.3080 + row * 0.0082, 0.0013), (0, 0, 1), [(0.0030, 0), (0, 0.0001)], RUBBER, 12)
        block(k, SMALL, (0.0860, 0.2800, 0.0014), (0.0290, 0.0200, 0.0004), Paint("#2f8fd6", 0.6), 0.0001)
        label(k, None, BOX, None, -0.085, 0.3920, -0.0150, 0.4500, 0.0012, BRASS)
        for i, x in enumerate((0.0040, 0.0840)):
            board(k, SMALL, rect(x - 0.0025, 0.3800, x + 0.0735, 0.4540, 0.001), 0.0014, PLATE, edge=0.0004, top=0.0026)
            fit.print(BOX, f"breaker-{i}", (x + 0.0355, 0.4170, 0.0030), 0.0740, 0.0720)
            block(k, SMALL, (x + 0.0360, 0.3980, 0.0060), (0.0240, 0.0150, 0.0080), BLACK, 0.0012)
            for a, b in ((x + 0.004, 0.3860), (x + 0.067, 0.3860)):
                screw(k, a, b, 0.0026, 0.0036)
        for x, y in ((-0.050, 0.4350), (0.0180, 0.4330), (0.0900, 0.4390)):
            sweep(k, SMALL, [(x, y, 0.002), (x, y + 0.004, 0.022), (x, y + 0.002, 0.044)], [(0.022, 0.022), (0.030, 0.026), (0.026, 0.024)], (1, 0, 0), BLACK, 0.3)
        # A bow to hold on by.
        a, b = np.array((0.1350, 0.0810, 0.0012)), np.array((0.2020, -0.0370, 0.0012))
        out = [a + (0, 0, 0.004), a + (0.012, 0.004, 0.030), a * 0.75 + b * 0.25 + (0.012, 0.010, 0.056), a * 0.4 + b * 0.6 + (0.010, 0.004, 0.060), b + (0.004, -0.004, 0.034), b + (0, 0, 0.004)]
    bow = [BOX.move(p) for p in out]
    sweep(kit, SMALL, bow, [(0.017, 0.0024), (0.017, 0.0024)], (0, 0.5, 0.87), CHROME.but(rough=0.24), 0.4, 3, 8)
    interphone(kit, fit)
    train_radio(kit, fit)


def interphone(kit, fit):
    bone, base = Paint("#d5cdb6", 0.42, 0, 0.22), Paint("#cbc3aa", 0.45, 0, 0.1)
    box(kit, FIXED, -1.262, -1.200, 2.336, 2.570, 0.500, 0.545, base, 0.005)
    box(kit, SMALL, -1.312, -1.262, 2.340, 2.568, 0.505, 0.540, base, 0.006)
    box(kit, FIXED, -1.313, -1.2525, 2.336, 2.571, 0.538, 0.566, bone, 0.008)
    front = Frame((-1.2305, 2.4525, 0.545))
    with front.on(kit) as k:
        board(k, SMALL, rect(-0.0215, -0.0705, 0.0235, 0.0720, 0.001), 0.0012, Paint("#8a9191", 0.4, 0, 0), edge=0.0003, top=0.0012)
        block(k, SMALL, (0.0150, -0.0070, 0.0022), (0.0140, 0.0090, 0.0030), BLACK, 0.0008)
        block(k, SMALL, (0.0150, -0.0070, 0.0036), (0.0115, 0.0065, 0.0012), BRASS.but(metal=0, colour="#d8d2a0"), 0.0005)
        fit.print(front, "interphone", (0.0010, 0.0008, 0.0016), 0.0450, 0.1420)
    beige = Paint("#8f8263", 0.6, 0, 0)
    coiled_cord(kit, [(-1.3035, 2.335, 0.530), (-1.303, 2.300, 0.531), (-1.327, 2.255, 0.535), (-1.336, 2.215, 0.535), (-1.325, 2.196, 0.535), (-1.316, 2.225, 0.533), (-1.300, 2.262, 0.531), (-1.287, 2.292, 0.529), (-1.286, 2.332, 0.527)], beige, 52, 0.0075, 0.0024)
    with BACK.on(kit) as k:
        board(k, SMALL, rect(-0.0230, 0.0490, 0.0450, 0.1300, 0.004), 0.004, WHITEBOX, edge=0.0015, top=0.004)
        block(k, SMALL, (0.0165, 0.0870, 0.0060), (0.0350, 0.0350, 0.0060), BLACK, 0.0015)
        block(k, SMALL, (0.0165, 0.0870, 0.0094), (0.0270, 0.0270, 0.0030), GLOSS, 0.0012)
        label(k, fit, BACK, "contact", -0.0035, 0.1150, 0.0145, 0.1240, 0.004, BLACK)
        for x, y in ((0.0180, 0.1230), (0.0180, 0.0545), (-0.0150, 0.0545), (0.0330, 0.1230), (0.0330, 0.0555)):
            screw(k, x, y, 0.004, 0.0042)
        # A buzzer in a perforated box, its lead through the wall.
        block(k, SMALL, (-0.0070, -0.0025, 0.0165), (0.0380, 0.0680, 0.0330), ALU.but(colour="#cfd2d2", metal=0.2), 0.002)
        for i in range(36):
            r_, c_ = divmod(i, 6)
            lathe(k, SMALL, (-0.0215 + c_ * 0.0056 + (r_ % 2) * 0.0028, 0.0260 - r_ * 0.0043, 0.0331), (0, 0, 1), [(0.0016, 0), (0, 0.0001)], RUBBER, 8)
        lathe(k, SMALL, (0.0000, -0.0790, 0), (0, 0, 1), [(0.0150, 0), (0.0140, 0.002), (0.0110, 0.0005)], RUBBER, 24)
        tube(k, SMALL, [(-0.0050, -0.036, 0.016), (-0.0040, -0.050, 0.016), (0.0010, -0.066, 0.012), (0.0010, -0.080, 0.000)], 0.0045, RUBBER, 10)
        screw(k, 0.0390, -0.0880, 0, 0.0046)


def train_radio(kit, fit):
    """The train radio's dark box before the windscreen's post, its microphone on a coiled cord, and the ATS's switch under it."""
    dark = Paint("#33393a", 0.5, 0, 0.1)
    outline = [(-1.237, 2.334), (-1.206, 2.334), (-1.150, 2.347), (-1.147, 2.480), (-1.177, 2.527), (-1.237, 2.527)]
    plate(kit, FIXED, outline, 0.100, lambda u, v, h: np.c_[u, v, h + 0.140], dark, edge=0.005)
    for y in (2.370, 2.480):
        box(kit, SMALL, -1.224, -1.219, y, y + 0.022, 0.239, 0.243, PALE, 0.0008)
    box(kit, SMALL, -1.158, -1.150, 2.440, 2.468, 0.236, 0.2415, BLACK, 0.001)
    for x, h in ((-1.214, 0.034), (-1.196, 0.020)):
        lathe(kit, SMALL, (x, 2.526, 0.200), (0, 1, 0), [(0.0100, 0), (0.0090, 0.008), (0.0068, 0.010), (0.0068, h), (0.0040, h + 0.004), (0.0040, h + 0.020)], CHROME if x < -1.2 else RUBBER, 16, crease=30)
    tube(kit, SMALL, [(-1.214, 2.575, 0.200), (-1.226, 2.605, 0.215), (-1.240, 2.625, 0.240)], 0.0034, DULL, 8)
    tube(kit, SMALL, [(-1.196, 2.560, 0.200), (-1.186, 2.598, 0.205), (-1.160, 2.590, 0.215), (-1.143, 2.545, 0.225), (-1.137, 2.490, 0.232), (-1.136, 2.462, 0.236)], 0.0034, BLACK, 8)
    lathe(kit, SMALL, (-1.171, 2.340, 0.200), (0, -1, 0), [(0.0080, 0), (0.0080, 0.012), (0.0060, 0.014), (0.0060, 0.024)], BRONZE, 16, crease=30)
    tube(kit, SMALL, [(-1.171, 2.318, 0.200), (-1.180, 2.270, 0.195), (-1.200, 2.220, 0.180), (-1.216, 2.190, 0.160)], 0.0062, RUBBER, 10)
    # The microphone, in its clip on the box's right side.
    sweep(kit, SMALL, [(-1.128, 2.470, 0.232), (-1.126, 2.445, 0.238), (-1.126, 2.415, 0.240), (-1.128, 2.385, 0.236), (-1.130, 2.366, 0.232)], [(0.030, 0.020), (0.038, 0.030), (0.036, 0.030), (0.030, 0.026), (0.018, 0.018)], (1, 0, 0), BLACK, 0.3)
    for i in range(7):
        box(kit, SMALL, -1.137, -1.114, 2.417 + i * 0.0052, 2.4192 + i * 0.0052, 0.2535, 0.2555, RUBBER, 0.0004)
    coiled_cord(kit, [(-1.130, 2.366, 0.232), (-1.128, 2.320, 0.236), (-1.122, 2.260, 0.240), (-1.119, 2.210, 0.240), (-1.126, 2.190, 0.238), (-1.134, 2.215, 0.232), (-1.138, 2.262, 0.226), (-1.145, 2.300, 0.215), (-1.152, 2.338, 0.205)], GLOSS.but(rough=0.3), 74, 0.0075, 0.0021)
    f = Frame((-1.187, 2.141, 0.200))
    plate(kit, FIXED, [(-1.235, 2.085), (-1.146, 2.085), (-1.146, 2.193), (-1.229, 2.193)], 0.070, lambda u, v, h: np.c_[u, v, h + 0.130], Paint("#3a4042", 0.5, 0, 0.1), edge=0.002)
    with f.on(kit) as k:
        board(k, SMALL, rect(-0.0260, -0.0400, 0.0240, 0.0190, 0.001), 0.0016, BLACK, edge=0.0004, top=0.0016)
        fit.print(f, "ats-switch", (-0.0010, -0.0010, 0.0021), 0.0720, 0.0920)
        sweep(k, SMALL, [(-0.006, 0.018, 0.010), (-0.006, 0.006, 0.026), (-0.006, -0.018, 0.028), (-0.006, -0.042, 0.016)], [(0.012, 0.012), (0.020, 0.018), (0.022, 0.018), (0.012, 0.010)], (1, 0, 0), KNOB, 0.45)
        lathe(k, SMALL, (-0.006, -0.010, 0.0016), (0, 0, 1), [(0.0130, 0), (0.0120, 0.010), (0.0090, 0.018)], KNOB, 28)


# ── On the right ───────────────────────────────────────────────────────────

def right_side(kit, fit):
    """What hangs there: the case the timetable stands in, the emergency button, an open box; and the signs in their holders."""
    case(kit, fit)
    way = np.array((0.059, 0, 0.061))
    f = Frame((-0.4800, 2.1220, 0.5105), way, (0, 1, 0))
    with f.on(kit) as k:
        block(k, FIXED, (0, 0, -0.052), (0.086, 0.150, 0.096), GREENBOX, 0.003)
        board(k, FIXED, rect(-0.0400, -0.0720, 0.0400, 0.0700, 0.004), 0.0035, GREENBOX, [round_rect(-0.0310, -0.0440, 0.0310, 0.0440, 0.031, 10)], edge=0.0012, top=0.0010)
        sheet(k, round_rect(-0.0320, -0.0450, 0.0320, 0.0450, 0.031, 10), BLACK, FIXED, -0.0025)
        lathe(k, SMALL, (0, 0.0010, -0.002), (0, 0, 1), [(0.0245, 0), (0.0245, 0.004), (0.0225, 0.007), (0, 0.0074)], RED, 40, crease=40)
        fit.print(f, "emergency", (0, 0.0010, 0.0059), 0.0420, 0.0420, True)
        wire = Paint("#c9ccca", 0.3, 0.3, 0)
        tube(k, SMALL, [(*q, 0.0110) for q in np.vstack([round_rect(-0.0275, -0.0405, 0.0275, 0.0405, 0.0275, 8), [(0.0275, -0.0130)]])], 0.0011, wire, 6, 0)
        ring(k, SMALL, (0, 0, 0.0110), 0.0062, 0.0011, wire, 24)
        for a in (55, 125, 235, 305):
            c, s = math.cos(math.radians(a)), math.sin(math.radians(a))
            rod(k, SMALL, (0.0062 * c, 0.0062 * s, 0.0110), (0.0345 * c, 0.0345 * s, 0.0110), 0.0010, wire, 6)
        for x, y in ((0.0200, 0.0600), (-0.0200, -0.0600)):
            screw(k, x, y, 0.0010, 0.0042, BRONZE)
    fit.screen(f, -0.043, -0.075, 0.043, 0.075, -0.052)
    # An open box of green steel on a shelf.
    x0, x1, y0, y1, z0, z1 = -0.409, -0.347, 2.178, 2.335, 0.420, 0.592
    folded(kit, FIXED, [(x0, y0, z1), (x0, y0, z0), (x0, y1, z0), (x0, y1, z1)], GREENBOX.but(rough=0.2))
    fit.screen(Frame(((x0 + x1) / 2, 0, 0), (0, 0, 1), (0, 1, 0)), z0, y0, z1, y1)
    notch = [(x0, y0), (x1, y0), (x1, y1), (x0 + 0.044, y1), (x0 + 0.036, y1 - 0.034), (x0 + 0.027, y1 - 0.034), (x0 + 0.019, y1), (x0, y1)]
    folded(kit, FIXED, [(x, y, z1) for x, y in notch], GREENBOX)
    folded(kit, FIXED, [(x1, y0, z0), (x0, y0, z0), (x0, y1, z0), (x1, y1, z0)], GREENBOX)
    folded(kit, FIXED, [(x1, y0, z0), (x1, y0, z1), (x1, y1, z1), (x1, y1, z0)], GREENBOX)
    folded(kit, FIXED, [(x0 - 0.004, y0, z1 + 0.004), (x1, y0, z1 + 0.004), (x1, y0, z0 - 0.004), (x0 - 0.004, y0, z0 - 0.004)], CREAM, 0.003)
    lathe(kit, SMALL, (x0 + 0.040, y0 + 0.030, z1), (0, 0, 1), [(0.0080, 0), (0.0076, 0.004), (0.0040, 0.0055), (0, 0.0056)], BLACK, 20)
    box(kit, SMALL, x0 - 0.007, x0, y1 - 0.045, y1 - 0.012, z0 + 0.026, z0 + 0.040, CHROME, 0.002)
    ring_at = Frame((x0 - 0.008, y1 - 0.034, z0 + 0.033), (0, 0, 1), (0, 1, 0))
    with ring_at.on(kit) as k:
        ring(k, SMALL, (0, 0, 0), 0.0085, 0.0012, CHROME, 20)
    for z in (0.47, 0.545):
        lathe(kit, SMALL, (-0.378, y0 - 0.001, z), (0, -1, 0), [(0.0055, 0), (0.0055, 0.010), (0, 0.011)], STEEL, 8, crease=20)
    tube(kit, SMALL, [(-0.385, 2.176, 0.470), (-0.383, 2.130, 0.462), (-0.374, 2.040, 0.462), (-0.366, 1.975, 0.480), (-0.362, 1.962, 0.505), (-0.360, 1.990, 0.535), (-0.360, 2.070, 0.556), (-0.356, 2.170, 0.580), (-0.352, 2.260, 0.604)], 0.0072, RUBBER, 12)
    with WING.on(kit) as k:
        for i, name in enumerate(("protection-radio", "ats-sw", "eb-sign")):
            x = -0.368 + i * 0.0795
            board(k, SMALL, [(x, -0.060), (x + 0.0745, -0.060), (x + 0.0745, 0.045), (x + 0.0675, 0.053), (x + 0.0675, 0.095), (x + 0.007, 0.095), (x + 0.007, 0.053), (x, 0.045)], 0.004, CREAM, edge=0.0012, top=0.004)
            board(k, SMALL, rect(x + 0.0110, -0.0520, x + 0.0635, 0.0900, 0.001), 0.0010, Paint("#e2dccb", 0.5, 0, 0), edge=0.0003, top=0.0050)
            fit.print(WING, name, (x + 0.03725, 0.0190, 0.0055), 0.0500, 0.1400)
        block(k, FIXED, (-0.2500, 0.0960, 0.0100), (0.300, 0.0040, 0.0200), DULL.but(grime=0.4), 0.0008)
        label(k, fit, WING, "for-the-lock", -0.3600, 0.1010, -0.1560, 0.1580, 0.0, Paint("#1f5fc4", 0.5, 0, 0), thick=0.0004)
        # The post's flange, bolted on, and the catch of the door.
        board(k, FIXED, [(-0.1580, -0.055), (-0.1000, -0.055), (-0.1000, 0.283), (-0.1120, 0.296), (-0.1580, 0.296)], 0.005, CREAM, edge=0.001, top=0.005)
        for x, y in ((-0.1360, 0.2730), (-0.1400, 0.2160), (-0.1330, 0.1610), (-0.1480, 0.0920), (-0.1290, 0.0490)):
            lathe(k, SMALL, (x, y, 0.005), (0, 0, 1), [(0.0088, 0), (0.0088, 0.0014), (0.0066, 0.0018), (0.0066, 0.0050), (0, 0.0056)], BRONZE.but(colour="#8d8468"), 14, crease=30)
        hook(k, -0.1180, -0.0290)
        # Rust along the post's edge, most of it at the height of the desk, as in [1].
        rng, rust = np.random.default_rng(3), Paint("#3b1a14", 0.85, 0, 0)
        for y, size in [*zip(rng.normal(0.02, 0.075, 90), rng.uniform(0.0012, 0.0046, 90)), *zip(rng.uniform(-0.25, 0.55, 26), rng.uniform(0.0008, 0.0022, 26))]:
            x, t = -0.0655 - abs(rng.normal(0, 0.0045)), np.linspace(0, 2 * math.pi, 7, endpoint=False)
            r = size * rng.uniform(0.5, 1.1, 7)
            k.add(SMALL, np.c_[np.minimum(x + r * np.cos(t), -0.0648), y + 1.5 * r * np.sin(t), np.full(7, 0.0053)], [(0, i, i + 1) for i in range(1, 6)], rust)


def hook(k, x, y, way=1):
    """A chromed catch for a door or a blind."""
    board(k, SMALL, round_rect(x - 0.0105, y - 0.0330, x + 0.0105, y + 0.0330, 0.0090, 6), 0.0024, CHROME.but(rough=0.24), edge=0.0006, top=0.0024)
    bar(k, SMALL, (x - way * 0.001, y + 0.008, 0.002), (x - way * 0.001, y + 0.008, 0.020), 0.011, 0.007, CHROME, 0.0015)
    bar(k, SMALL, (x - way * 0.001, y + 0.010, 0.0185), (x - way * 0.001, y - 0.014, 0.0185), 0.011, 0.005, CHROME, 0.0015)
    for q in (0.0230, -0.0230):
        screw(k, x, y + q, 0.0024, 0.0034)


PAPER_AT = Frame((-0.5075, 2.3600, 0.3460), (0.171, 0, 0.109), (0, 1, 0))


def case(kit, fit):
    """Open to the Driver, turned towards them: the timetable stands in it."""
    f, w, low, high, deep = PAPER_AT, 0.1015, -0.1480, 0.4900, 0.052
    with f.on(kit) as k:
        inner = rect(-w + 0.024, low + 0.026, w - 0.012, high - 0.02)
        board(k, FIXED, rect(-w, low, w, high, 0.002), deep, CASE, [inner], edge=0.0012, top=0.012)
        sheet(k, grown(inner, 0.002), CASE.but(colour="#242c2a"), FIXED, -deep + 0.014)
        k.add(FIXED, [(-w, low, -deep + 0.012), (w, low, -deep + 0.012), (w, high, -deep + 0.012), (-w, high, -deep + 0.012)], [(3, 2, 1, 0)], CASE)
        block(k, SMALL, (w + 0.003, 0.17, -0.020), (0.0030, 0.62, 0.062), CREAM, 0.0008)
        for y in (0.190, 0.060, -0.100):
            screw(k, -w + 0.012, y, 0.012, 0.0032, SATIN)
        for y in (0.250, 0.420):
            bar(k, SMALL, (-0.055, y, -0.036), (0.066, y - 0.004, -0.036), 0.016, 0.002, BLACK, 0.0006)
        back = -deep + 0.0142
        for x, y in ((-0.040, 0.205), (0.040, 0.203), (-0.040, 0.330), (0.040, 0.328)):
            screw(k, x, y, back, 0.0048)
    # A louvred blind beside it, and the curtain for the night, tied up.
    box(kit, FIXED, -0.672, -0.606, 2.560, 2.900, 0.150, 0.186, CASE, 0.004)
    for y in np.arange(2.60, 2.88, 0.030):
        box(kit, SMALL, -0.660, -0.622, y, y + 0.003, 0.186, 0.189, SATIN, 0.0008)
    cloth = Paint("#2c2e30", 0.95, 0, 0)
    sweep(kit, SMALL, [(-0.590, 2.86, 0.150), (-0.596, 2.62, 0.158), (-0.606, 2.46, 0.160), (-0.600, 2.40, 0.160), (-0.618, 2.35, 0.160), (-0.606, 2.31, 0.160), (-0.602, 2.300, 0.160)], [(0.050, 0.060), (0.046, 0.055), (0.044, 0.050), (0.020, 0.024), (0.052, 0.050), (0.040, 0.040), (0.010, 0.010)], (1, 0, 0), cloth, 0.45, 5, 8)


# ── The room ───────────────────────────────────────────────────────────────

GLASS = dict(low=(2.030, 0.024), high=(3.180, 0.176))      # foot and head of the front's glass, as (y, z)


def front_wall(kit, fit):
    """The whole front of the car, leaning back over its belt: the Driver's windscreen, the door in the middle, the other windscreen."""
    (y0, z0), (y1, z1) = GLASS["low"], GLASS["high"]
    tall = math.hypot(y1 - y0, z1 - z0)
    f = Frame((0, y0, z0), (1, 0, 0), (0, y1 - y0, z1 - z0))
    panes = [round_rect(-1.226, 0, -0.572, tall, 0.045, 6), round_rect(-0.229, 0.042, 0.229, 0.86, 0.060, 6), round_rect(0.572, 0, 1.226, tall, 0.045, 6)]
    for (a, b, c, d) in ((-1.222, 0.004, -0.576, tall - 0.004), (-0.225, 0.046, 0.225, 0.856), (0.576, 0.004, 1.222, tall - 0.004)):
        fit.window(f, a, b, c, d, 0.05)
    with f.on(kit) as k:
        board(k, FAR, [(LEFT - 0.05, -0.05), (RIGHT + 0.05, -0.05), (RIGHT + 0.05, tall + 0.16), (LEFT - 0.05, tall + 0.16)], 0.030, CREAM.but(rough=0.5), panes, 0.0006)
        for pane, wide in zip(panes, (0.012, 0.010, 0.012)):
            plate(k, FAR, grown(pane, wide), 0.016, lambda u, v, h: np.c_[u, v, h - 0.010], RUBBER, [grown(pane, -0.004)], edge=0.004)
        # The leaf of the door: its joint, its stiles.
        for x in (-0.322, 0.322):
            block(k, SMALL, (x, 0.45, 0.001), (0.006, 1.0, 0.003), RUBBER, 0.0008)
        for y in (0.700, 0.500, 0.300, 0.110):
            screw(k, -0.268, y, 0, 0.0050)
        # Wipers beyond the glass.
        for s in (-1, 1):
            x = s * 0.620
            bar(k, "beyond", (x, 0.020, -0.045), (x - s * 0.012, 0.425, -0.045), 0.014, 0.012, RUBBER, 0.002)
            for d in (0, 0.024):
                rod(k, "beyond", (x + s * (0.300 - d * 3.2), -0.210, -0.052), (x + s * (0.050 - d * 2), 0.222 + d * 0.3, -0.056), 0.0040, Paint("#5a4a40", 0.45, 0.2, 0), 8)
            rod(k, "beyond", (x + s * 0.052, 0.222, -0.056), (x - s * 0.004, 0.218, -0.052), 0.0050, BLACK, 8)
    with Frame((0, -LOW, FRONT_M), (0, 0, -1), (0, 1, 0)).on(kit) as k:
        mirrors(k, "beyond")
    fit.rod(f.move((-0.620, 0.02, -0.045)), f.move((-0.608, 0.425, -0.045)), 0.007)
    with Frame((0, 0, 0.028), (1, 0, 0), (0, 1, 0)).on(kit) as k:
        board(k, FAR, [(LEFT - 0.05, GROUND - 0.02), (RIGHT + 0.05, GROUND - 0.02), (RIGHT + 0.05, y0 - 0.044), (LEFT - 0.05, y0 - 0.044)], 0.03, CREAM.but(rough=0.5), edge=0.0006)
        for x in (-0.322, 0.322):
            block(k, SMALL, (x, 1.60, 0.001), (0.006, 0.76, 0.003), RUBBER, 0.0008)
        block(k, SMALL, (0.245, 1.78, 0.030), (0.110, 0.018, 0.012), CHROME, 0.004)
        block(k, SMALL, (0.285, 1.78, 0.010), (0.040, 0.090, 0.018), CHROME, 0.005)
        bar(k, SMALL, (-0.318, 1.900, 0.060), (0.300, 1.900, 0.060), 0.030, 0.030, RUBBER, 0.010)      # the rail along the door
        for x in (-0.300, 0.280):
            bar(k, SMALL, (x, 1.900, 0.000), (x, 1.900, 0.060), 0.020, 0.020, RUBBER, 0.006)
    # From the desk's back to the foot of the glass.
    folded(kit, MID, [(LEFT, 2.088, 0.222), (-0.571, 2.088, 0.222), (-0.571, 2.018, 0.020), (LEFT, 2.018, 0.020)], UNDERDARK)
    # Sun visors, folded up: two smoked boards on a bracket.
    smoke = Paint("#1b1f24", 0.2, 0, 0)
    for a, b in ((-1.140, -0.768), (-0.758, -0.678)):
        with Frame(((a + b) / 2, 2.930, 0.205), (1, 0, 0), (0, 1, 0.10)).on(kit) as k:
            w = (b - a) / 2
            plate(k, FAR, round_rect(-w, -0.140, w, 0.120, 0.030, 6), 0.003, lambda u, v, h: np.c_[u, v, h], smoke, edge=0.0008, back=True)
    v = Frame((-0.954, 2.930, 0.205), (1, 0, 0), (0, 1, 0.10))
    fit.screen(v, -0.186, -0.140, 0.186, 0.120)
    box(kit, SMALL, -1.02, -0.88, 3.040, 3.062, 0.190, 0.240, BLACK, 0.003)
    rod(kit, SMALL, (-0.95, 3.05, 0.215), (-0.95, ROOF, 0.20), 0.008, STEEL, 12)


UNDERDARK = Paint("#2b2522", 0.8, 0, 0)


def side_window(kit, fit, x, inwards, z0, z1, y0, y1, solid, r=0.115):
    """A wall along the car with one window in it, whose corners are round; `solid` is the wall's stretch."""
    f = Frame((x, 0, 0), (0, 0, -inwards), (0, 1, 0))
    u = sorted((-inwards * z0, -inwards * z1))
    a = sorted((-inwards * solid[0], -inwards * solid[1]))
    pane = round_rect(u[0], y0, u[1], y1, r, 8)
    fit.window(f, u[0] + 0.004, y0 + 0.004, u[1] - 0.004, y1 - 0.004, r, -0.03)
    with f.on(kit) as k:
        board(k, FAR, [(a[0], GROUND - 0.02), (a[1], GROUND - 0.02), (a[1], ROOF + 0.05), (a[0], ROOF + 0.05)], 0.040, WALL, [pane], 0.0006)
        plate(k, FAR, grown(pane, 0.026), 0.010, lambda p, q, h: np.c_[p, q, h - 0.004], CREAM, [grown(pane, 0.004)], edge=0.004)
        plate(k, FAR, grown(pane, 0.006), 0.006, lambda p, q, h: np.c_[p, q, h - 0.010], RUBBER, [grown(pane, -0.004)], edge=0.002)
        plate(k, FAR, grown(pane, 0.004), 0.026, lambda p, q, h: np.c_[p, q, h - 0.037], CREAM.but(colour="#a5a396"), [grown(pane, -0.006)], edge=0.002)
    return f


def left_wall(kit, fit):
    f = side_window(kit, fit, LEFT, 1, 0.745, 1.215, 1.965, 2.790, (-0.05, REAR + 0.05))
    with f.on(kit) as k:                                   # u is -z
        for z, w, paint in ((0.655, 0.060, CREAM), (0.604, 0.030, CREAM.but(colour="#b8b3a0"))):
            block(k, FAR, (-z, 2.62, 0.004), (w, 1.36, 0.014), paint, 0.004)
        block(k, FAR, (-1.06, 1.921, 0.012), (0.90, 0.032, 0.026), ALU, 0.003)            # the sill
        board(k, FAR, rect(-1.45, 1.24, -0.630, 1.880, 0.012), 0.012, CREAM, edge=0.004, top=0.012)
        for z, y in ((0.614, 1.955), (0.629, 2.316)):
            hook(k, -z, y, -1)
        for z, y in ((0.617, 1.862), (0.725, 1.905), (0.917, 1.905), (0.655, 2.176), (0.655, 2.374), (0.655, 2.572)):
            screw(k, -z, y, 0.012, 0.0046)
        for a, b, c, d in ((2.063, 2.007, 2.043, 1.9985), (2.003, 1.947, 1.995, 1.952)):          # two black strips
            board(k, FAR, [(-0.578, b), (-0.362, d), (-0.362, c), (-0.578, a)], 0.0015, RUBBER, edge=0.0004, top=0.0015)
        board(k, SMALL, rect(-0.805, 1.785, -0.735, 1.838, 0.006), 0.010, CHROME, edge=0.002, top=0.022)
        lathe(k, SMALL, (-0.770, 1.811, 0.020), (0, 0, 1), [(0.0190, 0), (0.0190, 0.006), (0.0175, 0.008), (0.0175, 0.036), (0.0160, 0.0385), (0, 0.0390)], ALU, 32, crease=30)
        block(k, FAR, (-0.668, 1.690, 0.030), (0.060, 0.120, 0.050), BLACK, 0.008)


def right_wall(kit, fit):
    """A low wall beside the desk, a post, and the door to the gangway with its window; beyond them the way through the front and its far side."""
    with WING.on(kit) as k:
        low = 2.176 - 1.9
        board(k, FIXED, [(-0.722, GROUND - 1.92), (-0.150, GROUND - 1.92), (-0.150, low), (-0.722, low)], 0.022, CREAM.but(grime=0.15), edge=0.002)
        board(k, FAR, [(-0.722, GROUND - 1.92), (-0.150, GROUND - 1.92), (-0.150, low), (-0.722, low)][::-1], 0.002, CREAM, edge=0.0002, top=-0.0225)
        block(k, FAR, (-0.1070, 0.34, -0.020), (0.096, 2.10, 0.050), CREAM.but(grime=0.5), 0.006)
        block(k, FAR, (-0.0500, 0.34, -0.022), (0.030, 2.10, 0.040), ALU.but(colour="#a3a59f", metal=0.25), 0.003)
        pane = round_rect(0.070, 0.135, 0.640, 0.960, 0.060, 6)
        leaf = [(-0.034, GROUND - 1.89), (0.740, GROUND - 1.89), (0.740, 1.30), (-0.034, 1.30)]
        plate(k, FAR, leaf, 0.030, lambda u, v, h: np.c_[u, v, h - 0.034], WALL, [pane], edge=0.002, back=True)
        plate(k, FAR, grown(pane, 0.012), 0.006, lambda u, v, h: np.c_[u, v, h - 0.004], RUBBER, [grown(pane, -0.005)], edge=0.003)
        plate(k, FAR, grown(pane, 0.004), 0.034, lambda u, v, h: np.c_[u, v, h - 0.036], WALL, [grown(pane, -0.003)], edge=0.002, back=True)
        block(k, FAR, (0.353, 1.36, -0.015), (0.774, 0.14, 0.040), CREAM, 0.004)
        board(k, SMALL, rect(-0.0740, 0.3630, -0.0250, 0.4560, 0.008), 0.004, CREAM, edge=0.001, top=0.008)
        bar(k, SMALL, (-0.0580, 0.380, 0.0085), (-0.0580, 0.445, 0.0085), 0.0070, 0.0010, RUBBER, 0.0003)
        bar(k, SMALL, (-0.0650, 0.4180, 0.0085), (-0.0280, 0.4180, 0.0085), 0.0090, 0.0010, RUBBER, 0.0003)
        block(k, SMALL, (0.0140, 0.4220, 0.0130), (0.0660, 0.1320, 0.0340), CREAM.but(grime=0.3), 0.004)
        board(k, SMALL, rect(-0.0180, 0.3860, 0.0300, 0.4560, 0.002), 0.003, CREAM, edge=0.0008, top=0.0330)
        board(k, SMALL, [(-0.0060, 0.4210), (0.0060, 0.3960), (0.0180, 0.4210), (0.0060, 0.4460)], 0.003, ALU, edge=0.0008, top=0.0355)
        lathe(k, SMALL, (0.0060, 0.4210, 0.0355), (0, 0, 1), [(0.0050, 0), (0.0050, 0.002), (0, 0.0022)], BLACK, 16)
        for x, y in ((-0.0180, 0.700), (-0.0150, 0.5200), (-0.0130, 0.3240), (-0.0110, 0.1700), (-0.0130, 0.0100), (-0.0200, -0.0660)):
            lathe(k, SMALL, (x, y, -0.004), (0, 0, 1), [(0.0060, 0), (0.0060, 0.003), (0.0040, 0.0062), (0, 0.0080)], STEEL, 12, crease=40)
    # Beyond it. The far wall has the folding door for passengers.
    far = Frame((RIGHT, 0, 0), (0, 0, 1), (0, 1, 0))
    doors_ = [round_rect(0.745 + i * 0.41, 1.36, 0.745 + i * 0.41 + 0.262, 3.00, 0.012, 3) for i in range(2)]
    for p in doors_:
        fit.window(far, p[:, 0].min() + 0.004, 1.364, p[:, 0].max() - 0.004, 2.996, 0.012, -0.03)
    with far.on(kit) as k:
        board(k, FAR, [(-0.05, GROUND - 0.02), (2.45, GROUND - 0.02), (2.45, ROOF + 0.05), (-0.05, ROOF + 0.05)], 0.040, WALL, doors_, 0.0006)
        for p in doors_:
            plate(k, FAR, grown(p, 0.030), 0.010, lambda u, v, h: np.c_[u, v, h - 0.004], ALU.but(colour="#a9aca8", metal=0.2), [grown(p, -0.004)], edge=0.002)
        block(k, SMALL, (1.081, 2.18, 0.004), (0.006, 1.80, 0.006), RUBBER, 0.001)
    fare(kit, fit)
    # A cupboard under the other windscreen, and the end of the gangway: the saloon, closed off.
    box(kit, FAR, 0.500, RIGHT + 0.01, GROUND, 1.985, 0.02, 0.46, WHITEBOX, 0.006)
    box(kit, FAR, -0.38, RIGHT + 0.05, GROUND - 0.02, ROOF + 0.05, 2.40, 2.44, WALL, 0)
    box(kit, FAR, -0.372, -0.340, GROUND - 0.02, ROOF + 0.05, REAR - 0.01, 2.42, WALL, 0)


def fare(kit, fit):
    """For the passengers, who pay as they leave: the step at their door, the fare box beside the cab, and over it what gives out tickets. By eye, from photographs of the saloon."""
    x0, z0, z1 = 0.930, 0.700, 1.460
    box(kit, FAR, x0, RIGHT + 0.01, GROUND, GROUND + 0.002, z0, z1, STEELPLATE.but(grime=0.4), 0)
    for a, b, c, d in ((x0 - 0.030, x0, z0 - 0.030, z1 + 0.030), (x0, RIGHT, z0 - 0.030, z0), (x0, RIGHT, z1, z1 + 0.030)):
        box(kit, FAR, a, b, GROUND, GROUND + 0.006, c, d, ALU, 0.002)
    box(kit, FAR, x0 - 0.060, x0 - 0.032, GROUND, GROUND + 0.003, z0, z1, RED.but(rough=0.7, glow=0), 0)
    box(kit, FAR, x0 - 0.330, x0 - 0.062, GROUND, GROUND + 0.003, z0, z1, Paint("#b9b334", 0.8, 0, 0.2), 0)
    navy, slate = Paint("#2b3240", 0.4, 0, 0.1), Paint("#20252f", 0.35, 0, 0)
    box(kit, FAR, -0.300, 0.000, GROUND + 0.05, 2.080, 1.160, 1.560, slate, 0.012)
    box(kit, FAR, -0.310, 0.010, 1.980, 2.130, 1.150, 1.570, navy, 0.020)
    box(kit, SMALL, -0.250, -0.120, 2.130, 2.250, 1.210, 1.330, Paint("#8e9694", 0.12, 0, 0), 0.004)
    box(kit, SMALL, -0.255, -0.115, 2.250, 2.262, 1.205, 1.335, BLACK, 0.003)
    box(kit, SMALL, -0.114, -0.112, 2.140, 2.240, 1.220, 1.320, ORANGE.but(colour="#e8452a", glow=0.05), 0)
    box(kit, SMALL, -0.255, -0.115, 2.140, 2.240, 1.206, 1.209, ORANGE.but(colour="#e8452a", glow=0.05), 0)
    box(kit, SMALL, -0.090, -0.010, 2.128, 2.165, 1.180, 1.330, Paint("#2f6fae", 0.4, 0, 0), 0.006)
    for z in (1.175, 1.545):
        tube(kit, SMALL, [(0.012, 2.060, z), (0.040, 2.050, z), (0.046, 2.000, z), (0.046, 1.420, z), (0.040, 1.380, z), (0.008, 1.372, z)], 0.0110, navy, 10)
    box(kit, FAR, -0.300, -0.060, 2.330, 2.720, 1.300, 1.430, BLACK.but(rough=0.35), 0.010)
    box(kit, SMALL, -0.275, -0.085, 2.430, 2.590, 1.296, 1.301, ORANGE.but(colour="#e8452a", glow=0.05), 0.002)
    f = Frame((-0.180, 2.510, 1.296), (-1, 0, 0), (0, 1, 0))
    fit.print(f, "ticket", (0, 0, 0.0006), 0.180, 0.150)
    for x, z in ((0.905, 0.690), (0.905, 1.475)):          # handrails either side of the door
        rod(kit, SMALL, (x, GROUND, z), (x, 2.350, z), 0.0140, ALU.but(rough=0.25, metal=0.7), 14)


def rear_wall(kit):
    """Behind the Driver, whose photographs were taken through its window."""
    back = Frame((-0.34, 0, REAR), (-1, 0, 0), (0, 1, 0))
    with back.on(kit) as k:
        pane = round_rect(0.110, 2.02, 0.900, 2.86, 0.070, 6)
        board(k, FAR, [(-0.02, GROUND - 0.02), (1.06, GROUND - 0.02), (1.06, ROOF + 0.05), (-0.02, ROOF + 0.05)], 0.030, WALL, [pane], 0.0006)
        plate(k, FAR, grown(pane, 0.020), 0.012, lambda u, v, h: np.c_[u, v, h - 0.004], RUBBER, [grown(pane, -0.006)], edge=0.005)
        sheet(k, grown(pane, 0.010), Paint("#5d625f", 0.2, 0, 0), FAR, -0.034)      # the saloon behind it is not made


def floor_and_ceiling(kit):
    sheet4(kit, (LEFT - 0.05, GROUND, -0.02), (RIGHT + 0.05, GROUND, -0.02), (LEFT - 0.05, GROUND, 2.45), (RIGHT + 0.05, GROUND, 2.45), FLOOR, FAR)
    with Frame((0, ROOF, 0), (1, 0, 0), (0, 0, 1)).on(kit) as k:      # x right, y back, z down
        lamp = rect(-1.02, 0.62, -0.70, 0.78, 0.02)
        board(k, FAR, [(LEFT - 0.05, -0.02), (RIGHT + 0.05, -0.02), (RIGHT + 0.05, 2.45), (LEFT - 0.05, 2.45)], 0.02, CEILING, [lamp], edge=0.002)
        plate(k, FAR, grown(lamp, 0.012), 0.004, lambda u, v, h: np.c_[u, v, h], ALU, [grown(lamp, -0.006)], edge=0.0015)
        sheet(k, lamp, WHITE.but(rough=0.4), FAR, -0.008)
        for y in (0.55, 1.10):
            block(k, FAR, (0, y, 0.0004), (2.70, 0.004, 0.0010), DULL, 0.0001)


def foot_space(kit):
    x1 = -0.503
    box(kit, MID, LEFT, x1, GROUND - 0.01, 1.66, 0.44, 0.475, FLOORBOX, 0.002)
    for x in (-1.15, -0.93):
        block(kit, SMALL, (x, 1.44, 0.4755), (0.0024, 0.42, 0.001), SEAM, 0.0002)
    block(kit, SMALL, (-0.93, 1.48, 0.4755), (0.82, 0.0024, 0.001), SEAM, 0.0002)
    for x, y in ((-1.235, 1.52), (-1.10, 1.49), (-1.235, 1.24), (-0.98, 1.24), (-0.80, 1.24)):
        lathe(kit, SMALL, (x, y, 0.475), (0, 0, 1), [(0.0060, 0), (0.0060, 0.002), (0.0040, 0.003), (0, 0.003)], ALU, 16)
    # A box under the brake, and the rod of a cock before it.
    lower = [(0.1945, -0.0810), (0.3690, -0.0810), (0.3690, -0.4600), (0.2600, -0.4600)]
    with Frame(FRONT.move((0, 0, 0)) - (0, 0, 0.008), (1, 0, 0), (0, 0.9960, 0.0900)).on(kit) as k:
        board(k, MID, lower, 0.130, BROWN, edge=0.0015)
        for u, v in ((0.2050, -0.0920), (0.3600, -0.0900), (0.2230, -0.2200), (0.2520, -0.3560), (0.3600, -0.2700)):
            screw(k, u, v, 0, 0.0036)
    box(kit, MID, -0.680, -0.503, GROUND - 0.01, 1.40, 0.44, 0.540, FLOORBOX, 0.002)
    rust = Paint("#7b6148", 0.6, 0.15, 0.3)
    rod(kit, SMALL, (-0.515, 1.570, 0.628), (-0.492, 1.215, 0.626), 0.0085, rust, 14)
    for d in (-0.013, 0.013):
        bar(kit, SMALL, (-0.515 + d, 1.570, 0.628), (-0.517 + d * 1.1, 1.625, 0.628), 0.007, 0.011, rust, 0.002)
    # The pedal, and a black drum in the corner.
    box(kit, SMALL, -0.720, -0.640, GROUND, GROUND + 0.012, 0.520, 0.560, BLACK, 0.003)
    bar(kit, SMALL, (-0.680, GROUND + 0.012, 0.540), (-0.672, GROUND + 0.050, 0.590), 0.018, 0.010, BLACK, 0.003)
    bar(kit, SMALL, (-0.672, GROUND + 0.050, 0.580), (-0.664, GROUND + 0.036, 0.630), 0.050, 0.008, BLACK, 0.003)
    lathe(kit, SMALL, (-1.215, GROUND, 0.555), (0, 1, 0), [(0.0700, 0), (0.0700, 0.050), (0.0620, 0.068), (0.0300, 0.074), (0, 0.075)], BLACK, 36, crease=40)
    tube(kit, SMALL, [(-1.325, 1.640, 0.520), (-1.335, 1.560, 0.545), (-1.332, 1.470, 0.560), (-1.318, 1.380, 0.590), (-1.330, 1.310, 0.650), (-1.338, 1.280, 0.740)], 0.011, RUBBER, 12)


def seat(kit):
    x, frame = -0.84, Paint("#8d9296", 0.45, 0.2, 0.1)

    def cushion(f, w, h, bulge, r):
        o = round_rect(-w / 2, -h / 2, w / 2, h / 2, r, 6)
        rows = [np.c_[grown(o, -0.040 * (1 - math.cos(t))), np.full(len(o), bulge * math.sin(t))] for t in np.linspace(0, math.pi / 2, 7)]
        n = len(o)
        with f.on(kit) as k:
            k.add(MID, np.vstack(rows), [(i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j) for i in range(6) for j in range(n)] + [(6 * n, 6 * n + j, 6 * n + j + 1) for j in range(1, n - 1)], MOQUETTE, crease=60)
            k.add(SMALL, np.vstack([np.c_[o, np.zeros(n)], np.c_[grown(o, -0.008), np.full(n, -0.030)]]), [((j + 1) % n, j, n + j, n + (j + 1) % n) for j in range(n)] + [(n, n + j + 1, n + j) for j in range(1, n - 1)], frame, crease=60)
    cushion(Frame((x, 1.650, 1.090), (1, 0, 0), (0, 0.03, -1)), 0.42, 0.42, 0.055, 0.06)
    cushion(Frame((x, 1.960, 1.345), (1, 0, 0), (0, 1, 0.14)), 0.40, 0.30, 0.045, 0.06)
    box(kit, MID, x - 0.05, x + 0.05, GROUND, 1.62, 1.05, 1.15, frame, 0.01)
    box(kit, MID, x - 0.17, x + 0.17, GROUND, GROUND + 0.03, 0.96, 1.26, frame, 0.008)
    for s in (-1, 1):
        bar(kit, SMALL, (x + s * 0.12, 1.62, 1.27), (x + s * 0.12, 1.90, 1.375), 0.030, 0.012, frame, 0.004)


def make():
    kit, fit = Kit(), Fittings()
    gauges(kit, fit)
    switch_panel(kit, fit)
    column(kit, fit)
    power(kit, fit)
    desktop(kit, fit)
    left_box(kit, fit)
    right_side(kit, fit)
    front_wall(kit, fit)
    left_wall(kit, fit)
    right_wall(kit, fit)
    rear_wall(kit)
    floor_and_ceiling(kit)
    foot_space(kit)
    seat(kit)
    fit.ledge(2.152, [(LEFT, 0.222), (-1.125, 0.222), (-1.116, 0.330), (-0.573, 0.330), (-0.563, 0.180), (-0.376, 0.180), (-0.366, 0.0), (RIGHT, 0.0)])
    # Where the desk's sloping top is lowest, or it would lie in its own shade.
    y = 1.812
    nose = HUB[2] + math.sqrt(ROUND ** 2 - (y - HUB[1]) ** 2)
    fit.ledge(y, [(LEFT, nose), (-1.013, nose), (-1.009, 0.600), (-0.350, 0.600), (-0.340, 0.0), (RIGHT, 0.0)])
    fit.screen(BOX, -0.105, -0.095, 0.176, 0.780)
    fit.screen(PAPER_AT, -0.100, -0.146, 0.100, 0.488)
    return kit, fit
