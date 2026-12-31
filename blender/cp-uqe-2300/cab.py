"""The driving cab of the UQE 2300 as it is in 2025, in level metres about its desk: x right, y up from the writing desk, z towards the Driver.

MEASURED off two photographs whose cameras were solved together with the desk: "Cabine da CP 2311.jpg" by Joaogabrielcosta.fzz on Wikimedia Commons
(CC BY-SA 4.0), taken in June 2025, and trainlogistic.com's "CP2300Cab" (T. Henriques & C. Amendoeira), an older one. What is in both falls within 1 mm
in the middle case; the hood and the posts to 10 to 20 mm. What differs is as in 2025, seen in one Unit: no telephone on the pillar, the labels at the
left of the brake, a black radio, the camera monitor. The handset, the grooves for pens and the foot of the desk at the right are off the older one.
The scale is that of the train protection panel, 0.601 m long as in the UTE 2240: keys then stand 19.0 to 19.2 mm apart, which is 3/4 inch, a sheet of
A6 comes out 2 per cent too large, and the left-hand pane of the windscreen reaches as far from the car's middle as it does outside.
Off the outside model (src/unit-models/cp-uqe-2300.ts): the windscreen's head, the door beside the Driver, the car's middle.
ASSUMED: the panel over the windscreen, which stills of a sister Unit show roughly, seat, blinds, ceiling, back wall, floor, the right-hand side, how
far the levers travel, and what stands right of the radio but for three of its keys. Labels that neither photograph shows clearly are blank.
"""
import math

import numpy as np

from lib.cab import *  # noqa: F403
from lib.cab import FIXED, SMALL
from lib.kit import Kit, Paint, box, cut, grid, grown, lathe, plate, rod, round_rect, rounded, smooth_path, tube

FAR, MID = "far", "mid"
CONSOLE, HOOD = Paint("#3c3c3f", 0.36, 0, 0), Paint("#3f4044", 0.32, 0, 0)
FACE = Paint("#36373a", 0.42, 0, 0)
WALL, REVEAL, POST, RUBBERY = Paint("#44464a", 0.40, 0, 0), Paint("#626467", 0.42, 0, 0), Paint("#595b5e", 0.40, 0, 0), Paint("#1b1c1e", 0.6, 0, 0)
CEILING, FLOOR = Paint("#9d9a91", 0.8, 0, 0), Paint("#1d1e20", 0.7, 0, 0.1)
SEAM = Paint("#0b0b0c", 0.9, 0, 0)
LABEL, KEYCAP = Paint("#d6d4ca", 0.45, 0, 0), Paint("#cfcabb", 0.42, 0, 0, 0.06)
AMBER, LIT_RED = Paint("#d99a22", 0.4, 0, 0, 0.18), Paint("#e2202a", 0.35, 0, 0, 0.9)
DARK_KEY, YELLOW_KEY = Paint("#535b58", 0.4, 0, 0), Paint("#e6cf1e", 0.4, 0, 0, 0.12)
CHROME = Paint("#d4d6d6", 0.18, 0.95, 0)
PLASTIC = Paint("#101114", 0.24, 0, 0)
YELLOW, HAND, RED = Paint("#d9a63c", 0.45, 0, 0, 0.2), Paint("#eeece2", 0.6, 0, 0, 0.25), Paint("#b3241c", 0.45, 0, 0, 0.12)
SEAT = Paint("#2f7363", 0.95, 0, 0)

EYE = (0.0, 0.6104, -0.0587)
LOOKS = dict(gloss=2.4)
SLOPE = math.radians(2.0)                                  # the desktop falls towards the Driver: 2.2 by the rails outside, 1.1 to 2.1 by upright edges
DESK = Frame((0, 0, 0), (1, 0, 0), (0, math.cos(SLOPE), math.sin(SLOPE)))
TOP = Frame((0, 0, 0), DESK.turn((1, 0, 0)), DESK.turn((0, 0, -1)))      # lying on it: x right, y away from the Driver, z up
MIDDLE = 0.590                                             # the car's
other = lambda x: 2 * MIDDLE - x                           # its right-hand half, taken as the mirror of the left
FACETS = {                                                 # turn about the upright, lean back from it, and their feet, on the desk
    "main": (0.0, 39.37, (0, 0.0181, -0.932)), "left": (34.28, 40.04, (-0.4, -0.0145, -0.757)),
    "sign": (-38.06, 41.87, (0.323, 0.0263, -0.853)), "radio": (-65.45, 42.20, (0.526, 0.0503, -0.728)),
}
LEDGE = 0.0315                                             # how high the switches stand, and the block at the right
CREST, LIP = 0.236, 0.008                                  # the hood's edge, and how round it is
# The hood's edge from the left-hand wall round to its front at the right, on the desk (x, z).
EDGE = [(-0.850, -0.594), (-0.800, -0.634), (-0.677, -0.750), (-0.520, -0.877), (-0.400, -0.958), (-0.300, -1.018), (-0.262, -1.0265), (0.205, -1.0265), (0.245, -1.013), (0.400, -0.888), (0.545, -0.769), (0.580, -0.730),
        (0.663, -0.534), (0.706, -0.432), (0.722, -0.404), (0.752, -0.391), (0.800, -0.383), (0.845, -0.375)]
RIGHT = 0.845                                              # and its end at the right
BREAK, FALLS = (-1.045, -1.085), 0.21                      # between these the hood goes over from level to falling towards the glass
fallen = lambda z: np.clip((BREAK[0] - np.asarray(z)) / (BREAK[0] - BREAK[1]), 0, 1)
hood_y = lambda z: CREST - FALLS * np.where(fallen(z) < 1, fallen(z) ** 2 * (BREAK[0] - BREAK[1]) / 2, (sum(BREAK) / 2 - np.asarray(z)))
FRONT, BLOCK = -0.448, -0.328                              # the desk's front edge before the Driver, and at the right
NOSE = 0.012

# The windscreen leans: 30 and 26 degrees by its two edges, 25 by the side window, 25 outside.
RAKE = math.radians(26.5)
GLASS_FOOT = (0.205, -1.285)
SCREEN = Frame(DESK.move((MIDDLE, *GLASS_FOOT)), (1, 0, 0), DESK.turn((0, math.cos(RAKE), math.sin(RAKE))))      # in the glass: x from the car's middle, y up the slope, z inwards
HEAD = 0.80                                                # up the slope to the head of the glass


def facet(name):
    turn, lean, foot = FACETS[name]
    a, l = math.radians(turn), math.radians(lean)
    return Frame(DESK.move(foot), DESK.turn((math.cos(a), 0, -math.sin(a))), DESK.turn((-math.sin(a) * math.sin(l), math.cos(l), -math.cos(a) * math.sin(l))))


def on_facet(name, u, v, w=0.0):
    """A place on a face, on the desk."""
    turn, lean, foot = FACETS[name]
    a, l = math.radians(turn), math.radians(lean)
    x, y = np.array((math.cos(a), 0, -math.sin(a))), np.array((-math.sin(a) * math.sin(l), math.cos(l), -math.cos(a) * math.sin(l)))
    return np.asarray(foot) + x * u + y * v + np.cross(x, y) * w


_unit = lambda n: n / np.linalg.norm(n, axis=1, keepdims=True)


def poly(k, mesh, points, paint, out):
    """A flat face of any outline, seen from the way `out`."""
    p = np.asarray(points, float)
    n = np.cross(p[1] - p[0], p[2] - p[0])
    k.add(mesh, p if n @ np.asarray(out, float) > 0 else p[::-1], [tuple(range(len(p)))] if len(p) < 5 else [(0, i, i + 1) for i in range(1, len(p) - 1)], paint)


# ── The desk ───────────────────────────────────────────────────────────────

def desk(kit, fit):
    main(kit, fit)
    left(kit, fit)
    sign(kit, fit)
    radio(kit, fit)
    faces(kit)
    hood(kit, fit)
    desktop(kit, fit)
    counter(kit, fit)
    switches(kit, fit)
    clip(kit)
    brake(kit, fit)
    traction(kit, fit)
    reverser(kit, fit)
    handset(kit, fit)
    monitor(kit, fit)
    microphone(kit)


def label(fit, frame, name, x, y, w, h, z=0.0002):
    fit.print(frame, name, (x, y, z), w, h)


NEEDLE = [(0.0095, -0.0017), (0.0400, -0.0017), (0.0430, 0), (0.0400, 0.0017), (0.0095, 0.0017)]


def dial(k, fit, f, name, x, y):
    """The large instruments, all of one make."""
    instrument(k, fit, f, name, x, y, 0.0675, 0.0565, [(YELLOW, NEEDLE, 0.0032)], 0.0100)


def main(kit, fit):
    """Pressures, warning lamps, speed and effort, and over them the unit that watches the speed (Convel)."""
    f = facet("main")
    with f.on(kit) as k:
        dial(k, fit, f, "speed", 0.1040, 0.0960)
        dial(k, fit, f, "effort", 0.2515, 0.0950)
        for n in range(3):                                 # three figures of seven strokes
            x, y = 0.0985 + n * 0.0077, 0.0590
            for s, (dx, dy, upright) in enumerate([(0, 0.0036, 0), (0.0021, 0.0018, 1), (0.0021, -0.0018, 1), (0, -0.0036, 0), (-0.0021, -0.0018, 1), (-0.0021, 0.0018, 1), (0, 0, 0)]):
                fit.print(f, f"figure-{n}-{s}", (x + dx + dy * 0.14, y + dy, 0.0018), 0.0037, 0.0011, turn=math.pi / 2 - 0.14 if upright else 0)
        hand = lambda a, b, w: [(a, -w), (b - 0.003, -w * 0.55), (b, 0), (b - 0.003, w * 0.55), (a, w)]
        for name, x in (("cylinder", -0.3150), ("pipe", -0.2205)):
            instrument(k, fit, f, name, x, 0.0755, 0.0420, 0.0345, [(RED, hand(-0.0110, 0.0190, 0.0030), 0.0022), (HAND, hand(-0.0120, 0.0275, 0.0013), 0.0034)], 0.0130)
            lathe(k, SMALL, (x, 0.0755, 0.0040), (0, 0, 1), [(0.0030, 0), (0.0028, 0.0008), (0, 0.0009)], RED, 18)
        # The warning lamps: three rows of five behind one frame.
        plate(k, FIXED, round_rect(-0.1700, 0.0325, 0.0215, 0.1280, 0.0015), 0.0090, up(0), PLASTIC.but(rough=0.32), [round_rect(-0.1660, 0.0375, 0.0170, 0.1230, 0.0008, 2)], edge=0.0012)
        sheet_of(k, round_rect(-0.1665, 0.0370, 0.0175, 0.1235, 0.0008, 2), (), SEAM, FIXED, 0.0050)
        for r in range(3):
            for c in range(5):
                fit.print(f, f"lamp-{r * 5 + c}", (-0.1473 + c * 0.0364, 0.1084 - r * 0.02815, 0.0056), 0.0357, 0.0274)
        lathe(k, SMALL, (0.1738, 0.1525, 0), (0, 0, 1), [(0.0146, 0), (0.0146, 0.0016), (0.0140, 0.0022), (0.0137, 0.0024)], SEAM, 40)
        cap(k, SMALL, (0.1738, 0.1525, 0.0010), 0.0138, 0.0062, Paint("#c9b32a", 0.28, 0, 0, 0.03), 40, 0.25)
        for name, x, y, w in (("cylinder", -0.3225, 0.0275, 0.0330), ("pipe", -0.2225, 0.0257, 0.0440), ("speed", 0.1017, 0.0235, 0.0350), ("effort", 0.2493, 0.0230, 0.0400)):
            label(fit, f, f"name-{name}", x, y, w, 0.0058)
        for x, y in ((-0.3740, 0.2020), (0.2960, 0.1690), (-0.3370, 0.1720)):
            screw(k, x, y, 0, 0.0030, DULL)
        # The face hinges up along its foot; a groove goes round it.
        o = [(-0.3680, 0.2500), *[p for p in round_rect(-0.3680, 0.0165, 0.3330, 0.30, 0.012, 5) if p[1] < 0.04], (0.3330, 0.2500)]
        o = sorted((p for p in o if p[0] < 0), key=lambda p: -p[1]) + sorted((p for p in o if p[0] > 0), key=lambda p: p[1])
        tube(k, SMALL, [(x, y, -0.0002) for x, y in o], 0.0011, SEAM, 4, 0)
        rod(k, SMALL, (-0.3600, 0.0135, 0.0015), (0.3250, 0.0135, 0.0015), 0.0036, PLASTIC.but(rough=0.3), 10)
        for i in range(1, 12):
            lathe(k, SMALL, (-0.3600 + i * 0.0571, 0.0135, 0.0015), (1, 0, 0), [(0.0038, 0), (0.0038, 0.0006)], SEAM, 10)
    protection_panel(kit, fit, f.within((-0.3200, -0.0422, 0.0003), turn=-0.0070))


def left(kit, fit):
    """Line voltage and the screen of the drive's own computer (SIBAS)."""
    f = facet("left")
    with f.on(kit) as k:
        dial(k, fit, f, "volts", -0.2680, 0.2060)
        with Frame((-0.0715, 0.2085, 0)).within(turn=0.0160).on(k) as s:
            plate(s, FIXED, round_rect(-0.1250, -0.0610, 0.1250, 0.0610, 0.0030), 0.0040, up(0), PLASTIC.but(rough=0.36), [round_rect(-0.0680, -0.0370, 0.0680, 0.0370, 0.0030)], edge=0.0008)
            for x in (-0.1170, 0.1170):
                for y in (-0.0450, 0.0450):
                    screw(s, x, y, 0.0040, 0.0036)
            for x in (-0.0885, 0.0885):
                for i in range(4):
                    key(s, x, 0.0350 - i * 0.0220, 0.0178, 0.0184, 0.0038, KEYCAP, 0.0036)
            tube(s, SMALL, [(x, y, 0.0040) for x, y in [*round_rect(-0.0680, -0.0370, 0.0680, 0.0370, 0.0030), (0.0680, -0.0340)]], 0.0007, Paint("#6d6a62", 0.5, 0, 0), 4, 0)
        g = f.within((-0.0715, 0.2085, 0), turn=0.0160)
        fit.print(g, "screen", (0, 0, 0.0030), 0.1330, 0.0705)
        fit.print(g, "keys-screen", (0, 0.0020, 0.00765), 0.1960, 0.0860)
        fit.print(g, "maker", (-0.0960, 0.0520, 0.0042), 0.0230, 0.0040)
        sheet_of(k, [(-0.1420, 0.1690), (0.0000, 0.1690), (0.0000, 0.2480), (-0.1420, 0.2480)], (), SEAM, FIXED, 0.0022)
        label(fit, f, "name-volts", -0.2630, 0.1200, 0.0460, 0.0058)
        label(fit, f, "name-screen", -0.0750, 0.1247, 0.0420, 0.0058)
        lathe(k, SMALL, (0.0660, 0.2230, 0), (0, 0, 1), [(0.0062, 0), (0.0060, 0.0014), (0.0036, 0.0018), (0.0030, 0.0004), (0, 0.0004)], DULL, 24)


def key_field(k, x0, y0, columns, rows, pitch, size, z, paint, skip=()):
    for r in range(rows):
        for c in range(columns):
            if (r, c) not in skip:
                key(k, x0 + c * pitch, y0 - r * pitch, size, size, z, paint(r, c), 0.0026)


def sign(kit, fit):
    """What tells the signs on the train where it goes."""
    f, turn = facet("sign"), -0.0290
    with f.on(kit) as k:
        plate(k, FIXED, round_rect(0.0110, 0.0400, 0.2390, 0.1780, 0.0025), 0.0042, up(0), FACE.but(colour="#3e3f42", rough=0.36), edge=0.0012)
        for x, y in ((0.0170, 0.0510), (0.2320, 0.0440), (0.0205, 0.1700), (0.2350, 0.1640)):
            screw(k, x, y, 0.0042, 0.0042)
    own = f.within((0.1260, 0.1075, 0.0042), turn=turn)
    with own.on(kit) as k:
        plate(k, FIXED, round_rect(-0.0965, -0.0490, 0.0965, 0.0490, 0.0012), 0.0022, up(0), PLASTIC.but(rough=0.36), edge=0.0006)
        for x, y in ((-0.0790, 0.0390), (-0.0800, -0.0400), (0.0805, -0.0400), (0.0800, 0.0420)):
            screw(k, x, y, 0.0022, 0.0026, DULL)
        for r in range(4):
            for c in range(8):
                if r > 1 or c > 4:
                    key(k, -0.0609 + c * 0.0191, 0.0288 - r * 0.0191, 0.0163, 0.0163, 0.0020, YELLOW_KEY if r == 3 and c in (5, 7) else DARK_KEY, 0.0022)
        plate(k, SMALL, round_rect(-0.0690, 0.0015, 0.0235, 0.0365, 0.0012), 0.0016, up(0.0020), DARK_KEY.but(rough=0.3), [round_rect(-0.0605, 0.0100, 0.0165, 0.0275, 0.0006, 2)], edge=0.0004)
        sheet_of(k, round_rect(-0.0610, 0.0095, 0.0170, 0.0280, 0.0006, 2), (), Paint("#1f4a37", 0.12, 0, 0, 0.12), SMALL, 0.0026)
    label(fit, f, "name-sign", 0.1270, 0.0325, 0.0460, 0.0058)
    fit.print(own, "keys-sign", (0.0060, 0.0001, 0.00435), 0.1510, 0.0740)


R_COLUMNS, R_ROWS = (0.0820, 0.1010, 0.1200, 0.1390, 0.1690, 0.1880, 0.2070), (0.0657, 0.0464, 0.0275, 0.0073)


def radio(kit, fit):
    """The ground-to-train radio, and what speaks to the saloons beside it."""
    f = facet("radio")
    with f.on(kit) as k:
        plate(k, FIXED, round_rect(0.0325, -0.0205, 0.2500, 0.1720, 0.0015), 0.0048, up(0), PLASTIC.but(colour="#1c1c1f", rough=0.36), edge=0.0010)
        z = 0.0048
        for x, y in ((0.0475, 0.0364), (0.2416, 0.0377), (0.0880, -0.0105), (0.1975, -0.0105), (0.0475, 0.1210), (0.2416, 0.1210)):
            screw(k, x, y, z, 0.0032)
        tube(k, SMALL, [(x, y, z) for x, y in [*round_rect(0.0650, -0.0135, 0.2250, 0.0890, 0.0020, 2), (0.2250, -0.0110)]], 0.0007, Paint("#4a4a4c", 0.5, 0, 0), 4, 0)
        for r, y in enumerate(R_ROWS):
            for c, x in enumerate(R_COLUMNS):
                if r == 0 and c in (1, 2):
                    continue
                if (r, c) == (0, 3):
                    block(k, SMALL, (x, y, z + 0.0012), (0.0125, 0.0125, 0.0030), Paint("#8d8d8c", 0.4, 0, 0), 0.0010)
                    lathe(k, SMALL, (x, y, z + 0.0027), (0, 0, 1), [(0.0040, 0), (0.0036, 0.0003), (0, 0.0003)], SEAM, 20)
                    continue
                key(k, x, y, 0.0122, 0.0126, z - 0.0002, LIT_RED if r == 1 and c < 3 else AMBER, 0.0030)
        for i in range(11):
            block(k, SMALL, (0.0875 + i * 0.01132, 0.0818, z + 0.0008), (0.0082, 0.0053, 0.0018), KEYCAP if i else Paint("#e0a080", 0.4, 0, 0, 0.3), 0.0005)
        fit.print(f, "keys-radio", (0.1445, 0.0365, z + 0.00305), 0.1380, 0.0720)
        plate(k, SMALL, round_rect(0.0770, 0.0920, 0.1500, 0.1180, 0.001), 0.0010, up(z), SEAM, [round_rect(0.0800, 0.0945, 0.1475, 0.1160, 0.0006, 2)], edge=0.0003)
        sheet_of(k, round_rect(0.0795, 0.0940, 0.1480, 0.1165, 0.0006, 2), (), Paint("#23503c", 0.14, 0, 0, 0.12), SMALL, z + 0.0003)
        block(k, SMALL, (0.0630, 0.1435, z + 0.0020), (0.0220, 0.0190, 0.0050), Paint("#a02a33", 0.35, 0, 0, 0.05), 0.0010)
        block(k, SMALL, (0.0815, 0.1435, z + 0.0010), (0.0110, 0.0190, 0.0030), SEAM, 0.0006)
        block(k, SMALL, (0.1035, 0.1435, z + 0.0020), (0.0230, 0.0190, 0.0050), Paint("#c9481c", 0.35, 0, 0, 0.05), 0.0010)
        label(fit, f, "name-radio", 0.1400, -0.0282, 0.0560, 0.0058)
        # Beside it, three keys of the intercom can be made out.
        plate(k, FIXED, round_rect(0.2530, -0.0205, 0.3560, 0.1000, 0.0012), 0.0040, up(0), PLASTIC.but(colour="#232326", rough=0.38), edge=0.0008)
        for y, paint in ((0.0755, KEYCAP), (0.0465, Paint("#5a1a1c", 0.32, 0, 0, 0.03)), (0.0075, YELLOW_KEY.but(colour="#b9c81e"))):
            plate(k, SMALL, round_rect(0.2670, y - 0.0125, 0.3040, y + 0.0125, 0.0010, 2), 0.0022, up(0.0040), SEAM, edge=0.0004)
            block(k, SMALL, (0.2855, y, 0.0066), (0.0330, 0.0212, 0.0060), paint, 0.0012)
        screw(k, 0.3430, 0.0890, 0.0040, 0.0030)
        screw(k, 0.3430, -0.0090, 0.0040, 0.0030)
        label(fit, f, "name-intercom", 0.2930, -0.0290, 0.0290, 0.0058)


def faces(kit):
    """The faces that all these are let into, and those between them, out to under the hood."""
    with DESK.on(kit) as k:
        up_to = 0.2220                                    # the hood falls to 0.224 over the back of the main face
        at = lambda name, u, y: on_facet(name, u, (y - FACETS[name][2][1]) / math.cos(math.radians(FACETS[name][1])))
        foot, low = LEDGE - 0.004, 0.018
        l0, l1, l2, l3 = at("left", -0.4400, low), at("left", 0.0640, foot), at("left", 0.1480, up_to), at("left", -0.3900, up_to)
        m0, m1, m2, m3 = at("main", -0.3680, foot), at("main", 0.3330, foot), at("main", 0.3330, up_to), at("main", -0.3950, up_to)
        t0, t1, t2, t3 = at("sign", 0.0060, 0.026), at("sign", 0.2560, 0.026), at("sign", 0.3080, up_to), at("sign", -0.0940, up_to)
        r0, r1, r2, r3 = at("radio", 0.0060, 0.026), at("radio", 0.3600, 0.026), at("radio", 0.3600, up_to), at("radio", 0.0060, up_to)
        for corners_, out in (((l0, l1, l2, l3), (0, 0, 1)), ((l1, m0, m3, l2), (1, 0, 0.2)), ((m0, m1, m2, m3), (0, 0, 1)), ((m1, t0, t3, m2), (-1, 0, 0.2)), ((t0, t1, t2, t3), (0, 0, 1)), ((t1, r0, r3, t2), (-0.5, 0, 1)), ((r0, r1, r2, r3), (-1, 0, 0.5))):
            for three in (corners_[:3], (corners_[0], *corners_[2:])):      # four corners between two faces do not lie in a plane
                poly(k, FIXED, three, FACE, out)
        # The end towards the Driver, under the hood's front.
        e = (RIGHT, 0.026, -0.392)
        poly(k, FIXED, (r1, e, (e[0], up_to, e[2]), (r2[0], up_to, r2[2])), CONSOLE, (0, 0, 1))
        poly(k, FIXED, (l0, l3, (-0.860, up_to, l3[2] + 0.05), (-0.860, low, l0[2] + 0.05)), FACE, (0.3, 0, 1))
        rod(k, FIXED, l1, l2, 0.0030, FACE, 8)


def hood(kit, fit):
    line = np.array(EDGE)
    keep = [line[0]]                                       # its corners a little round
    for a, b, c in zip(line[:-2], line[1:-1], line[2:]):
        keep += [b + (a - b) * min(0.3, 0.010 / np.linalg.norm(a - b)), b, b + (c - b) * min(0.3, 0.010 / np.linalg.norm(c - b))]
    line = np.array([*keep, line[-1]])
    back_ = -1.300
    with DESK.on(kit) as k:
        inner = line + np.c_[np.gradient(line[:, 1]), -np.gradient(line[:, 0])] / np.linalg.norm(np.gradient(line, axis=0), axis=1)[:, None] * LIP
        # The lip: a quarter round and its under side.
        rows = [[(x + (p - x) * math.sin(t), CREST - LIP + LIP * math.cos(t), z + (q - z) * math.sin(t)) for (x, z), (p, q) in zip(inner, line)] for t in np.linspace(0, math.pi / 2, 6)]
        rows += [[(p, CREST - 0.028, q) for p, q in line], [(x + (x - p) * 1.2, CREST - 0.030, z + (z - q) * 1.2) for (x, z), (p, q) in zip(inner, line)]]
        grid(k, FIXED, rows, HOOD, out=(0, 1, 1), crease=60)
        outline = np.array([*inner, (RIGHT, back_), (-0.880, back_)])
        # Vents for warm air let in, and a black sheet under them.
        vents = [(-0.3745, -0.0340), (0.0260, 0.3470)]
        v, f = cut(outline, chains=[np.array([(-0.879, z), (RIGHT - 0.001, z)]) for z in np.linspace(*BREAK, 4)])
        p = np.c_[v[:, 0], hood_y(v[:, 1]), v[:, 1]]
        n = np.cross(p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]])[:, 1]
        k.add(FIXED, p, [tuple(t) if s > 0 else tuple(t[::-1]) for t, s in zip(f, n)], HOOD, _unit(np.c_[np.zeros(len(v)), np.ones(len(v)), -FALLS * fallen(v[:, 1])]))
        for a, b in vents:
            with Frame(((a + b) / 2, float(hood_y(-1.2650)), -1.2650), (1, 0, 0), (0, -0.21, -1)).on(k) as g:
                w = (b - a) / 2
                slot = round_rect(-w + 0.0170, -0.0065, w - 0.0170, 0.0065, 0.0050, 4)
                plate(g, FIXED, round_rect(-w, -0.0185, w, 0.0185, 0.0015), 0.0032, up(0), Paint("#8b8d8e", 0.38, 0.05, 0.05), [slot], edge=0.0006)
                sheet_of(g, grown(slot, 0.001), (), SEAM, FIXED, 0.0004)
                for x in np.arange(-w + 0.0200, w - 0.0170, 0.0052):
                    block(g, SMALL, (x, 0, 0.0016), (0.0013, 0.0130, 0.0016), Paint("#6e6f70", 0.4, 0.05, 0), 0.0002)
                for x in (-w + 0.0075, w - 0.0075):
                    for y in (-0.0105, 0.0105):
                        screw(g, x, y, 0.0032, 0.0026, DULL)
        # Its right-hand end goes down to the floor, and closes that of the desk under it.
        with Frame((RIGHT, 0, 0), (0, 0, -1), (0, 1, 0)).on(k) as g:       # ahead, up, and away from the Driver
            o = [(0.345, -0.85), (-back_, -0.85), (-back_, float(hood_y(back_))), (-BREAK[1], float(hood_y(BREAK[1]))), (-BREAK[0], CREST), (0.375, CREST), (0.375, CREST - 0.030), (0.392, CREST - 0.030), (0.392, LEDGE), (0.385, LEDGE), (0.385, 0), (0.328, 0), (0.328, -0.056), (0.345, -0.056)]
            sheet_of(g, o, (), WALL, MID, 0)
    top = [DESK.move((x, CREST, z)) for x, z in EDGE]
    fit.ledge(0.240, [(-0.870, top[0][2]), *((p[0], p[2]) for p in top[1:]), (RIGHT + 0.002, -1.40), (2.20, -1.40)])


# The writing desk's edge towards the Driver, from the arm at the left round to the right (x, z).
NOSE_LINE = [(-0.396, -0.345), (-0.285, -0.343), (-0.272, -0.356), (-0.270, -0.415), (-0.258, -0.436), (-0.234, -0.448), (0.182, -0.448), (0.204, -0.440), (0.252, -0.342), (0.272, -0.328), (RIGHT, -0.328)]


def nose(k, line, y, r, deep, paint, mesh=FIXED):
    """A desktop's round front edge along a line, and its face down to `deep` under it."""
    line = np.asarray(line, float)
    d = np.gradient(line, axis=0)
    d /= np.linalg.norm(d, axis=1, keepdims=True)
    out = np.c_[-d[:, 1], d[:, 0]]                         # to the right of the way it goes, towards the Driver
    turn = np.linspace(0, math.pi / 2, 7)
    rows = [np.c_[line[:, 0] - out[:, 0] * r * (1 - math.sin(t)), np.full(len(line), y - r + r * math.cos(t)), line[:, 1] - out[:, 1] * r * (1 - math.sin(t))] for t in turn]
    low = np.linspace(0, math.pi / 2, 6)
    rows += [np.c_[line[:, 0] - out[:, 0] * r * (1 - math.cos(t)), np.full(len(line), y - deep + r - r * math.sin(t)), line[:, 1] - out[:, 1] * r * (1 - math.cos(t))] for t in low]
    rows.append(np.c_[line[:, 0] - out[:, 0] * 0.05, np.full(len(line), y - deep), line[:, 1] - out[:, 1] * 0.05])
    grid(k, mesh, rows, paint, out=(0, 0.2, 1), crease=60)
    return np.c_[line[:, 0] - out[:, 0] * r, line[:, 1] - out[:, 1] * r]


def corners_round(line, reach=0.012, steps=4):
    """An open line whose corners are round."""
    p, out = np.asarray(line, float), []
    for a, b, c in zip(p[:-2], p[1:-1], p[2:]):
        u, v = a - b, c - b
        s, t = b + u * min(0.45, reach / np.linalg.norm(u)), b + v * min(0.45, reach / np.linalg.norm(v))
        out += [(1 - q) ** 2 * s + 2 * q * (1 - q) * b + q * q * t for q in np.linspace(0, 1, steps)]
    return np.array([p[0], *out, p[-1]])


def desktop(kit, fit):
    line = corners_round(NOSE_LINE)
    with DESK.on(kit) as k:
        inner = nose(k, line, 0, 0.0130, 0.056, CONSOLE)
        # The writing desk lies in the console: a groove goes round it, open at the front.
        slot = [(x, -z) for x, z in round_rect(-0.2860, 0.5480, -0.2740, 0.6340, 0.0059, 4)]
        drum = [(0.1745, -0.6520), (0.1990, -0.6520), (0.2010, -0.5260), (0.1765, -0.5260)]
        outline = np.array([*inner, (RIGHT, -0.80), (-0.396, -0.80)])
        v, f = cut(outline, [np.array(slot), np.array(drum)])
        p = np.c_[v[:, 0], np.zeros(len(v)), v[:, 1]]
        n = np.cross(p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]])[:, 1]
        k.add(FIXED, p, [tuple(t) if s > 0 else tuple(t[::-1]) for t, s in zip(f, n)], CONSOLE)
        groove = corners_round([(-0.3722, -0.3460), (-0.3722, -0.7950), (0.3300, -0.7950), (0.3400, -0.4900), (0.3420, -0.3300)], 0.007, 5)
        tube(k, SMALL, [(x, -0.0004, z) for x, z in groove], 0.0013, SEAM, 4, 0)
        tube(k, SMALL, [(-0.3722, 0.0002, -0.3580), (-0.3722, -0.0040, -0.3470), (-0.3722, -0.0130, -0.3431), (-0.3722, -0.0430, -0.3431)], 0.0010, SEAM, 4, 0)
        # The step up to the switches and to the block at the right, notched for the handset; a cove at its foot.
        step = corners_round([(-0.4000, -0.8060), (0.3380, -0.8060), (0.3440, -0.7900), (0.3440, -0.6200), (0.4600, -0.6200), (0.4600, -0.3850), (RIGHT, -0.3850)], 0.012, 5)
        inner = nose(k, step, LEDGE, 0.0080, 0.040, CONSOLE)
        cove = [(0.0002, -0.7965), (0.0020, -0.8010), (0.0060, -0.8045), (0.0120, -0.8062)]
        grid(k, FIXED, np.array([[(x, y, z) for x in (-0.4000, -0.1, 0.1, 0.3420)] for y, z in cove]), CONSOLE, out=(0, 1, 1), crease=60)
        bar(k, SMALL, (-0.3775, 0.0340, -0.8330), (-0.3440, 0.0030, -0.7965), 0.0024, 0.0120, SEAM, 0.0006)
        pens = [round_rect(a, 0.4140, a + 0.0205, 0.6000, 0.0100, 6) * (1, -1) for a in (0.4870, 0.5230)]
        outline = np.array([*inner, (RIGHT, -0.970), (-0.4000, -0.970)])
        v, f = cut(outline, pens)
        p = np.c_[v[:, 0], np.full(len(v), LEDGE), v[:, 1]]
        n = np.cross(p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]])[:, 1]
        k.add(FIXED, p, [tuple(t) if s > 0 else tuple(t[::-1]) for t, s in zip(f, n)], CONSOLE)
        for o in pens:                                     # troughs for pens
            m, rows = len(o), []
            for t in np.linspace(0, 1, 5):
                q = grown(o[::-1], -0.0092 * (1 - math.cos(t * math.pi / 2)) if t else 0)
                rows.append(np.c_[q[:, 0], np.full(m, LEDGE - 0.0070 * math.sin(t * math.pi / 2)), q[:, 1]])
            rows = np.array(rows)
            faces_ = [(r * m + i, r * m + (i + 1) % m, (r + 1) * m + (i + 1) % m, (r + 1) * m + i) for r in range(4) for i in range(m)]
            c = rows[1:, :, :].mean((0, 1))
            q = rows.reshape(-1, 3)
            t0 = faces_[0]
            out = np.cross(q[t0[1]] - q[t0[0]], q[t0[2]] - q[t0[0]]) @ (c + (0, 0.05, 0) - q[t0[0]])
            k.add(FIXED, q, [t if out > 0 else t[::-1] for t in faces_], CONSOLE, crease=60)
            poly(k, FIXED, rows[-1], CONSOLE, (0, 1, 0))
        # The under side of the desk, and what it stands on.
        poly(k, FIXED, [(-0.39, -0.055, -0.36), (RIGHT, -0.055, -0.36), (RIGHT, -0.055, -0.80), (-0.39, -0.055, -0.80)], SEAM, (0, -1, 0))
    line = [(x, z) for x, z in NOSE_LINE]
    a = [(-0.870, -0.385), (-0.400, -0.360), *line[1:-1], (RIGHT, -0.328), (RIGHT + 0.002, -1.40), (2.20, -1.40)]
    fit.ledge(float(DESK.move((0, -0.020, FRONT))[1]), [(x, float(DESK.move((0, -0.020, z))[2])) for x, z in a])


COUNTER = 0.0300                                           # how high the counter at the left stands


def counter(kit, fit):
    """At the Driver's left hand: a plunger, the socket of a lamp and the key of the cab."""
    with DESK.on(kit) as k:
        x0, x1, z0 = -0.840, -0.3830, -0.3890
        r = 0.0160
        # Round along its front and its right-hand edge.
        path = corners_round([(x0, z0 - 0.020), (x1, z0), (x1, -0.900)], 0.012, 5)
        d = np.gradient(path, axis=0)
        d /= np.linalg.norm(d, axis=1, keepdims=True)
        out = np.c_[-d[:, 1], d[:, 0]]
        inner = path - out * r
        rows = [np.c_[path[:, 0] - out[:, 0] * r * (1 - math.sin(t)), np.full(len(path), COUNTER - r + r * math.cos(t)), path[:, 1] - out[:, 1] * r * (1 - math.sin(t))] for t in np.linspace(0, math.pi / 2, 6)]
        rows += [np.c_[path[:, 0], np.full(len(path), 0.004), path[:, 1]], np.c_[path + out * 0.004, np.full(len(path), 0.0)][:, [0, 2, 1]]]
        grid(k, FIXED, rows, CONSOLE, out=(0.5, 0.5, 1), crease=60)
        outline = np.array([*inner, (x0, -0.900)])
        v, f = cut(outline)
        p = np.c_[v[:, 0], np.full(len(v), COUNTER), v[:, 1]]
        n = np.cross(p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]])[:, 1]
        k.add(FIXED, p, [tuple(t) if s > 0 else tuple(t[::-1]) for t, s in zip(f, n)], CONSOLE)
        a, b = on_facet("left", -0.4400, 0.0582), on_facet("left", 0.0600, 0.0582)
        bar(k, SMALL, (a[0], COUNTER + 0.0006, a[2]), (b[0], COUNTER + 0.0006, b[2]), 0.0020, 0.0016, SEAM, 0.0004)
        # Its box, down to the floor, with two holes.
        poly(k, MID, [(x0, 0.004, z0 - 0.020), (x1, 0.004, z0), (x1, -0.85, z0), (x0, -0.85, z0 - 0.020)], CONSOLE, (0, 0, 1))
        for x, y in ((-0.4540, 0.0060), (-0.5700, -0.1620)):
            lathe(k, SMALL, (x, y, z0 - 0.0015 - 0.020 * (x1 - x) / (x1 - x0)), (0, 0, 1), [(0.0140, 0), (0.0136, 0.0012), (0.0120, 0.0002), (0, 0.0002)], SEAM, 28)
    lie = lambda x, z: Frame(DESK.move((x, COUNTER, z)), DESK.turn((1, 0, 0)), DESK.turn((0, 0, -1)))
    f = lie(-0.6640, -0.4910)
    with f.on(kit) as k:
        lathe(k, SMALL, (0, 0, 0), (0, 0, 1), [(0.0120, 0), (0.0118, 0.0018), (0.0100, 0.0020), (0.0098, 0.0220), (0.0085, 0.0225)], DULL, 28)
        lathe(k, SMALL, (0, 0, 0.0215), (0, 0, 1), [(0.0100, 0), (0.0200, 0.0055), (0.0285, 0.0150), (0.0298, 0.0215), (0.0285, 0.0290), (0.0215, 0.0360), (0.0120, 0.0392), (0, 0.0400)], PLASTIC.but(rough=0.4), 44, crease=60)
        lathe(k, SMALL, (-0.0500, 0.0050, 0), (0, 0, 1), [(0.0080, 0), (0.0076, 0.0016), (0.0030, 0.0020), (0.0024, 0.0006), (0, 0.0006)], DULL, 24)
        fit.print(f, "sign-plunger", (-0.0190, -0.0370, 0.0003), 0.0420, 0.0070)
    f = lie(-0.5320, -0.5410)
    with f.on(kit) as k:
        plate(k, SMALL, round_rect(-0.0300, -0.0330, 0.1000, 0.0330, 0.0020), 0.0009, up(0), CONSOLE.but(rough=0.30), edge=0.0004)
        lathe(k, SMALL, (0, 0, 0.0004), (0, 0, 1), [(0.0165, 0), (0.0162, 0.0024), (0.0145, 0.0032), (0.0122, 0.0024), (0.0118, 0.0004), (0, 0.0002)], CHROME.but(rough=0.3), 40)
        lathe(k, SMALL, (0, 0, 0.0008), (0, 0, 1), [(0.0116, 0), (0, 0.0002)], SEAM, 28)
        x, y = 0.0400, 0.0200
        lathe(k, SMALL, (x, y, 0.0004), (0, 0, 1), [(0.0120, 0), (0.0118, 0.0030), (0.0104, 0.0040), (0, 0.0040)], DULL, 32)
        with Frame((x, y, 0.0040), (0.90, 0.43, 0), (0, 0, 1)).on(k) as g:
            plate(g, SMALL, rounded([(-0.0045, 0), (0.0045, 0), (0.0045, 0.0080), (0.0120, 0.0130), (0.0120, 0.0270), (-0.0120, 0.0270), (-0.0120, 0.0130), (-0.0045, 0.0080)], 0.003, 3), 0.0022, up(-0.0011), CHROME.but(rough=0.28), edge=0.0004, back=True)
            tube(g, SMALL, [(0.0140 * math.cos(t) + 0.004, 0.0210 + 0.0030 * math.sin(t), 0.0140 * math.sin(t)) for t in np.linspace(0, 2 * math.pi, 25)], 0.0009, CHROME, 6, 0)
        fit.print(f, "sign-socket", (-0.0080, -0.0245, 0.0012), 0.0300, 0.0050)


PLATES = [(-0.2290 + i * 0.0370 + 0.0182, 0.0165) for i in range(8)] + [(0.1037, 0.0168), (0.1585, 0.0168)]      # their middles, away from z -0.85


def paddle_switch(kit, fit, f, name, lean=0.0):
    """A labelled plate with a slot, and the flat lever that stands in it."""
    with f.on(kit) as k:
        slot = round_rect(-0.0067, -0.0105, 0.0067, 0.0215, 0.0006, 2)
        plate(k, FIXED, round_rect(-0.0181, -0.0400, 0.0181, 0.0400, 0.0006, 2), 0.0016, up(0), LABEL, [slot], edge=0.0004)
        sheet_of(k, grown(slot, 0.0006), (), SEAM, FIXED, 0.0004)
        for y in (-0.0342, 0.0348):
            screw(k, 0, y, 0.0016, 0.0036)
        # Its lever: out of the slot, a waist, and a flat end that leans away.
        with Frame((0, 0.0060, 0)).within(tilt=-0.26 + lean).on(k) as g:
            side = [(-0.0060, -0.0010), (0.0060, -0.0010), (0.0056, 0.0150), (0.0072, 0.0245), (0.0086, 0.0330), (-0.0086, 0.0330), (-0.0072, 0.0245), (-0.0056, 0.0150)]
            with Frame((0, 0, 0), (1, 0, 0), (0, 0, 1)).on(g) as s:                # x across, y up out of the panel, z towards the Driver
                plate(s, SMALL, side, 0.0105, up(-0.0052), PLASTIC, edge=0.0012, back=True)
    fit.print(f, name, (0, -0.0155, 0.0018), 0.0340, 0.0250)


def switches(kit, fit):
    f = Frame(DESK.move((0, LEDGE, -0.850)), DESK.turn((1, 0, 0)), DESK.turn((0, 0, -1)))
    with f.on(kit) as k:
        plate(k, FIXED, round_rect(-0.2380, -0.0340, 0.2070, 0.0660, 0.0015), 0.0014, up(0), CONSOLE.but(rough=0.42), edge=0.0006)
        for x, y in ((-0.2330, -0.0300), (-0.0370, -0.0300), (0.2015, -0.0285), (0.2015, 0.0600)):
            screw(k, x, y, 0.0014, 0.0034, DULL)
        for x, y in ((-0.2935, 0.0155), (0.2595, 0.0180)):      # two lit buttons, whose words cannot be read
            block(k, SMALL, (x, y, 0.0030), (0.0345, 0.0245, 0.0060), PLASTIC, 0.0016)
            block(k, SMALL, (x, y, 0.0072), (0.0265, 0.0175, 0.0050), KEYCAP, 0.0014)
    for i, (x, y) in enumerate(PLATES):
        paddle_switch(kit, fit, f.within((x, y, 0.0014)), f"switch-{i}", -0.28 if i == 9 else 0.0)
    # The doors' own two, on the block at the right.
    f = Frame(DESK.move((0.4120, LEDGE, -0.6800)), DESK.turn((1, 0, 0)), DESK.turn((0, 0, -1)))
    with f.on(kit) as k:
        plate(k, FIXED, round_rect(-0.0490, -0.0520, 0.0490, 0.0520, 0.0010), 0.0020, up(0), PLASTIC.but(rough=0.34), edge=0.0006)
        for x in (-0.0430, 0.0430):
            for y in (-0.0455, 0.0455):
                screw(k, x, y, 0.0020, 0.0033)
    for i, x in enumerate((-0.0186, 0.0186)):
        paddle_switch(kit, fit, f.within((x, 0, 0.0020)), f"switch-{10 + i}")


def clip(kit):
    """A sprung clip for papers: a bar with a ribbed tab to press, and two wires that hold them down."""
    dark = Paint("#2b2b2d", 0.36, 0, 0)
    with Frame(DESK.move((-0.0220, 0, -0.7060)), DESK.turn((1, 0, 0)), DESK.turn((0, 0, -1))).on(kit) as k:
        plate(k, SMALL, round_rect(-0.0440, -0.0170, 0.0440, 0.0390, 0.0030), 0.0060, up(0), dark, edge=0.0014)
        with Frame((0, -0.0020, 0.0170)).within(tilt=-0.10).on(k) as g:
            plate(g, SMALL, rounded([(-0.0630, -0.0220), (0.0630, -0.0220), (0.0560, 0.0140), (-0.0560, 0.0140)], 0.0030, 3), 0.0060, up(-0.0030), dark, edge=0.0016, back=True)
        with Frame((-0.0020, 0.0110, 0.0190)).within(tilt=0.36).on(k) as g:
            plate(g, SMALL, rounded([(-0.0270, 0), (0.0270, 0), (0.0200, 0.0400), (-0.0200, 0.0400)], 0.0030, 3), 0.0036, up(0), dark, edge=0.0010, back=True)
            for i in range(7):
                w = 0.0225 - 0.0009 * i
                block(g, SMALL, (0, 0.0050 + i * 0.0052, 0.0041), (2 * w, 0.0020, 0.0016), dark, 0.0005)
        for s in (-1, 1):
            rod(k, SMALL, (s * 0.0590, 0.0040, 0.0120), (s * 0.0590, 0.0170, 0.0120), 0.0062, dark, 16)
            root, tip = np.array((s * 0.0560, -0.0200, 0.0150)), np.array((s * 0.0790, -0.0920, 0.0055))
            rod(k, SMALL, root, tip, 0.0016, dark, 10)
            way = (tip - root) / np.linalg.norm(tip - root)
            lathe(k, SMALL, tip - way * 0.0080, way, [(0.0020, 0), (0.0040, 0.0010), (0.0046, 0.0060), (0.0046, 0.0190), (0.0036, 0.0230), (0, 0.0240)], CHROME.but(rough=0.32, metal=0.7), 18)


BRAKE_FOOT, BRAKE_LET_OFF = np.array((-0.2800, -0.0600, -0.5700)), np.array((-0.2800, 0.1180, -0.6890))


def brake(kit, fit):
    """The brake's lever, let off as photographed. It tips about a pin under the desk."""
    with TOP.on(kit) as k:
        slot = round_rect(-0.2860, 0.5480, -0.2740, 0.6340, 0.0059, 4)
        n = len(slot)
        rings = np.vstack([np.c_[slot, np.full(n, z)] for z in (0, -0.024)])
        k.add(SMALL, rings, [(i, (i + 1) % n, n + (i + 1) % n, n + i)[::-1] for i in range(n)], SEAM, crease=40)
        sheet_of(k, slot, (), SEAM, SMALL, -0.0235)
    fit.print(TOP, "sign-brake", (-0.3240, 0.5930, 0.0003), 0.0560, 0.1040)
    foot, ball_at = DESK.move(BRAKE_FOOT), DESK.move(BRAKE_LET_OFF)
    f, long, own = Frame(foot, (1, 0, 0), ball_at - foot), float(np.linalg.norm(ball_at - foot)), Kit()
    lathe(own, "lever", (0, 0.045, 0), (0, 1, 0), [(0, 0), (0.0042, 0.0002), (0.0042, long - 0.060)], CHROME, 18)
    ball(own, "lever", (0, 0, 0), 0.0001, CHROME, 3)
    lathe(own, "lever", (0, long, 0), (0, 1, 0), [(0.0205 * math.sin(t), -0.0205 * math.cos(t)) for t in np.linspace(0.18, math.pi, 15)], PLASTIC.but(rough=0.14), 36, crease=180)
    fit.moving["lever-brake"] = (own, f)
    fit.rod((0, 0.060, 0), (0, long - 0.020, 0), 0.0045, "lever-brake")
    fit.rod((0, long - 0.002, 0), (0, long + 0.002, 0), 0.0200, "lever-brake")


DRUM = (0.0870, -0.5890, 0.1075)                           # the traction handle's axle: how deep under the desk, its z, and the drum's radius


def traction(kit, fit):
    deep, z, r = DRUM
    dark = Paint("#15171f", 0.26, 0, 0)
    with DESK.on(kit) as k:
        t = np.linspace(-0.625, 0.625, 26)                 # the drum stands out of its slot
        for x0, x1 in ((0.1760, 0.1995),):
            rim = np.array([[(x, -deep + r * math.cos(a), z + r * math.sin(a)) for x in (x0, x1)] for a in t])
            grid(k, SMALL, rim, dark, normals=np.array([[(0, math.cos(a), math.sin(a))] * 2 for a in t]), out=(0, 1, 0))
            for x, way in ((x0, 1), (x1, -1)):
                edge = [(x, -deep + r * math.cos(a), z + r * math.sin(a)) for a in t]
                k.add(SMALL, edge, [(0, i, i + 1)[::way] for i in range(1, len(edge) - 1)], dark)
        poly(k, FIXED, [(0.170, -0.004, -0.66), (0.205, -0.004, -0.66), (0.205, -0.004, -0.52), (0.170, -0.004, -0.52)], SEAM, (0, 1, 0))
    fit.print(TOP, "sign-traction", (0.1460, 0.5930, 0.0003), 0.0400, 0.0960)
    f, own = Frame(DESK.move((0.1877, -deep, z)), DESK.turn((1, 0, 0)), DESK.turn((0, 1, 0))), Kit()
    # Its arm rises from the drum and ends in a round knob, whose face looks up along it.
    sweep(own, "lever", [(0, r - 0.006, 0), (0, r + 0.022, 0), (0, r + 0.055, 0), (0, r + 0.080, 0)], [(0.0205, 0.0240), (0.0190, 0.0190), (0.0180, 0.0175), (0.0200, 0.0200)], (1, 0, 0), dark, 0.42, 5, 5)
    top = r + 0.070
    lathe(own, "lever", (0, top, 0), (0, 1, 0), [(0.0090, 0), (0.0125, 0.0070), (0.0168, 0.0150), (0.0192, 0.0225), (0.0196, 0.0280)], PLASTIC.but(rough=0.16), 44, crease=50)
    lathe(own, "lever", (0, top + 0.0280, 0), (0, 1, 0), [(0.0197, 0), (0.0197, 0.0024), (0.0186, 0.0030)], CHROME.but(rough=0.22), 44, crease=40)
    lathe(own, "lever", (0, top + 0.0305, 0), (0, 1, 0), [(0.0187, 0), (0.0170, 0.0032), (0.0110, 0.0058), (0, 0.0068)], PLASTIC.but(rough=0.14), 44, crease=60)
    fit.moving["lever-traction"] = (own, f)
    fit.rod((0, r + 0.010, 0), (0, r + 0.072, 0), 0.0100, "lever-traction")
    fit.rod((0, r + 0.088, 0), (0, r + 0.100, 0), 0.0185, "lever-traction")


def reverser(kit, fit):
    x, y = 0.2775, 0.6530
    with TOP.on(kit) as k:
        plate(k, SMALL, round_rect(0.2370, 0.6000, 0.3230, 0.7030, 0.0040), 0.0009, up(0), CONSOLE.but(rough=0.30), edge=0.0004)
        lathe(k, SMALL, (x, y, 0), (0, 0, 1), [(0.0170, 0), (0.0168, 0.0060), (0.0158, 0.0072), (0, 0.0072)], PLASTIC, 40)
        cap(k, SMALL, (0.2938, 0.7380, 0), 0.0035, 0.0010, WHITE, 18)
    fit.print(TOP, "sign-reverser", (0.2800, 0.6510, 0.0012), 0.0840, 0.1020)
    own = Kit()                                            # as the game turns it, the blade points along x
    blade = [(-0.0165, -0.0062), (0.0190, -0.0062), (0.0222, 0), (0.0190, 0.0062), (-0.0165, 0.0062), (-0.0190, 0)]
    lathe(own, "lever", (0, 0, 0), (0, 0, 1), [(0.0148, 0), (0.0146, 0.0050), (0.0130, 0.0070), (0, 0.0070)], PLASTIC, 36)
    plate(own, "lever", blade, 0.0210, up(0.0030), PLASTIC, edge=0.0016)
    fit.moving["lever-reverser"] = (own, TOP.within((x, y, 0.0070), turn=math.pi / 2))


def handset(kit, fit):
    """The telephone to the saloon in its cradle, off the older photograph."""
    with DESK.on(kit) as k:
        x = 0.4000
        box(k, SMALL, x - 0.0300, x + 0.0320, 0, 0.0180, -0.5700, -0.3480, PLASTIC, 0.0060)
        box(k, SMALL, x + 0.0240, x + 0.0360, 0.0040, 0.0290, -0.5050, -0.3950, PLASTIC, 0.0030)
        box(k, SMALL, x - 0.0290, x + 0.0310, 0.0120, 0.0300, -0.3760, -0.3500, PLASTIC, 0.0060)
        sweep(k, SMALL, [(x, 0.0330, -0.3650), (x, 0.0400, -0.3800), (x, 0.0440, -0.4200), (x, 0.0470, -0.4700), (x, 0.0500, -0.5200), (x, 0.0500, -0.5550), (x, 0.0440, -0.5760)],
              [(0.0420, 0.0200), (0.0480, 0.0280), (0.0440, 0.0250), (0.0420, 0.0230), (0.0440, 0.0240), (0.0520, 0.0320), (0.0480, 0.0200)], (1, 0, 0), PLASTIC.but(rough=0.18), 0.34, 5)
        for z, r in ((-0.5480, 0.0220), (-0.3880, 0.0200)):
            lathe(k, SMALL, (x, 0.0440, z), (0, -1, 0), [(r, 0), (r, 0.0180), (r - 0.003, 0.0230), (0, 0.0230)], PLASTIC, 28)
        for i in range(3):
            block(k, SMALL, (x + 0.0305, 0.0300, -0.4900 + i * 0.0360), (0.0040, 0.0030, 0.0200), DULL, 0.0008)
        lathe(k, SMALL, (x + 0.0040, 0.0300, -0.3640), (0, 0.10, 1), [(0.0068, 0), (0.0060, 0.0120), (0.0034, 0.0340)], RUBBER, 16)
        # Two cords, that go over the edge and down.
        coiled_cord(k, [(x + 0.0060, 0.0220, -0.3340), (x + 0.0120, 0.0160, -0.3140), (x + 0.0160, -0.0200, -0.3060), (x + 0.0180, -0.0900, -0.3080), (x + 0.0200, -0.2000, -0.3120)], RUBBER.but(rough=0.34), 26, 0.0072, 0.0020)
        tube(k, SMALL, [(x - 0.0200, 0.0100, -0.3520), (x - 0.0300, 0.0130, -0.3380), (x - 0.0390, 0.0120, -0.3240), (x - 0.0420, 0.0080, -0.3130)], 0.0030, RUBBER, 8, 6)
        coiled_cord(k, [(x - 0.0420, 0.0080, -0.3130), (x - 0.0430, -0.0250, -0.3070), (x - 0.0420, -0.0900, -0.3080), (x - 0.0400, -0.2000, -0.3120)], RUBBER.but(rough=0.34), 24, 0.0072, 0.0020)


def monitor(kit, fit):
    """The screen of the cameras on the doors, off as photographed."""
    w, h, deep, turn, tilt = 0.2860, 0.2360, 0.0700, math.radians(27.5), -0.030
    foot = Frame(DESK.move((-0.5525, 0.3526, -0.7034)), DESK.turn((math.cos(turn), 0, -math.sin(turn))), (0, 1, 0)).within(turn=-0.03, tilt=tilt)
    m = foot.within((0, h / 2 - 0.0110, 0))
    case, bronze = Paint("#1d1c1b", 0.34, 0, 0), Paint("#93764a", 0.4, 0.2, 0)
    with m.on(kit) as k:
        plate(k, FIXED, round_rect(-w / 2, -h / 2, w / 2, h / 2, 0.0030), deep, up(-deep), case, [round_rect(-0.0985, -0.0730, 0.0985, 0.0770, 0.004)], edge=0.0024, back=True)
        for x in (-1, 1):                                  # its sides are bare metal
            block(k, SMALL, (x * w / 2, 0, -deep / 2), (0.0016, h - 0.006, deep - 0.006), Paint("#6f7579", 0.45, 0.2, 0.1), 0.0004)
        sheet_of(k, round_rect(-0.0995, -0.0740, 0.0995, 0.0780, 0.004), (), Paint("#0c0e11", 0.10, 0, 0), FIXED, -0.0050)
        k.add("glass", [(x, y, -0.0038) for x, y in ((-0.0980, -0.0725), (0.0980, -0.0725), (0.0980, 0.0765), (-0.0980, 0.0765))], [(0, 1, 2, 3)], SATIN)
        for o in (round_rect(-0.1310, -0.1070, 0.1310, 0.1070, 0.0015, 2), round_rect(-0.1100, -0.0850, 0.1100, 0.0890, 0.0060, 4)):
            tube(k, SMALL, [(x, y, 0.0001) for x, y in [*o, o[0]]], 0.0006, bronze, 4, 0)
        fit.print(m, "maker-monitor", (0.1160, -0.0960, 0.0003), 0.0240, 0.0120)
        # An arm holds it to the wall behind.
        bar(k, MID, (0.02, 0, -deep + 0.01), (-0.06, 0.02, -0.24), 0.070, 0.050, WALL, 0.006)
    fit.screen(m, -w / 2, -h / 2, w / 2, h / 2, -0.030)


def microphone(kit):
    """On a hose that comes out of the side wall and up before the monitor, as it was bent in 2025."""
    path = [(-0.7720, 0.3340, -0.5780), (-0.7450, 0.3210, -0.5880), (-0.7100, 0.3134, -0.6045), (-0.6400, 0.3155, -0.6137), (-0.5800, 0.3245, -0.6238), (-0.5400, 0.3438, -0.6366), (-0.5150, 0.3827, -0.6471), (-0.5050, 0.4402, -0.6570), (-0.5000, 0.4944, -0.6630), (-0.4880, 0.5400, -0.6600)]
    with DESK.on(kit) as k:
        p = smooth_path(path, 34)
        tube(k, SMALL, p[::3], 0.0072, RUBBER.but(rough=0.5), 12, 0)
        for i in range(4, len(p) - 4, 4):                  # its rings
            way = p[i + 1] - p[i - 1]
            lathe(k, SMALL, p[i] - way * 0.10, way, [(0.0072, 0), (0.0082, 0.0007), (0.0082, 0.0016), (0.0072, 0.0023)], RUBBER.but(rough=0.45), 10)
        lathe(k, SMALL, (-0.8000, 0.3405, -0.5940), (0.80, -0.16, 0.50), [(0.0320, 0), (0.0310, 0.0120), (0.0250, 0.0180), (0.0130, 0.0220), (0.0110, 0.0340), (0, 0.0340)], RUBBER.but(rough=0.5), 32)
        lathe(k, SMALL, p[-1], (0.45, 0.85, 0.10), [(0.0090, 0), (0.0125, 0.0040), (0.0125, 0.0220), (0.0180, 0.0300), (0.0195, 0.0420), (0.0185, 0.0560), (0.0140, 0.0600), (0, 0.0610)], PLASTIC.but(rough=0.4), 30)


# ── The room, level and square to the car ──────────────────────────────────
LEFT, SIDE, REAR, ROOF, GROUND = -0.830, -0.870, 1.300, 1.270, -0.780      # the lining of the left-hand wall, the glass in it, the back wall, ceiling and floor
slant = lambda x, y, z, up_: (x, y + up_, z + up_ * math.tan(RAKE))          # up along the windscreen's slope, on the desk
TALL = 1.35
# What goes round from the windscreen's left edge to the side window, at the height of the hood (x, z).
CORNER = [(-0.4450, -1.0870), (-0.4650, -1.0760), (-0.5050, -1.0200), (-0.5700, -0.9450), (-0.6450, -0.8600), (-0.7250, -0.7550), (-0.7900, -0.6500), (LEFT, -0.5700)]


def room(kit, fit):
    screen_wall(kit, fit)
    corners(kit)
    side(kit, fit, 1)
    side(kit, fit, -1)
    overhead(kit, fit)
    back(kit)
    ceiling(kit)
    below(kit)
    beside(kit)
    seat(kit)


def screen_wall(kit, fit):
    """Two panes with a pillar between them, narrower at their heads."""
    lined = 0.0
    edge = lambda y: -1.0590 + 0.145 * y                   # the glass's far edge from the car's middle
    near = lambda y: -0.0780 + 0.010 * y
    pane = rounded([(edge(0.012), 0.012), (near(0.012), 0.012), (near(HEAD), HEAD), (edge(HEAD), HEAD)], 0.022, 5)
    with SCREEN.on(kit) as k:
        for s in (1, -1):
            o = pane * (s, 1) if s > 0 else (pane * (s, 1))[::-1]
            seal = grown(o, 0.032)
            plate(k, MID, seal, 0.0120, up(lined - 0.004), RUBBERY, [o], edge=0.0040, back=True)
            f = Frame(SCREEN.at, SCREEN.axes[0], SCREEN.axes[1])
            x0, x1 = sorted((s * -1.0140, s * -0.0745))
            fit.window(f, x0, 0.012, x1, HEAD, 0.022)
        # The lining over the panes and beside them, behind all else.
        hole = [grown(pane, 0.026), grown((pane * (-1, 1))[::-1], 0.026)]
        plate(k, MID, [(-1.52, -0.30), (1.52, -0.30), (1.52, 1.45), (-1.52, 1.45)], 0.010, up(-0.010), WALL, hole, edge=0)
        for s in (1, -1):                                  # a blind rolled up over each
            x0, x1 = sorted((s * -0.930, s * -0.085))
            lathe(k, SMALL, (x0, HEAD + 0.050, 0.045), (1, 0, 0), [(0, 0), (0.0210, 0), (0.0230, 0.002), (0.0230, x1 - x0 - 0.002), (0.0210, x1 - x0), (0, x1 - x0)], Paint("#a89f8c", 0.85, 0, 0), 20)
            sheet_of(k, round_rect(x0 + 0.012, HEAD - 0.030, x1 - 0.012, HEAD + 0.050, 0), (), Paint("#a89f8c", 0.9, 0, 0), FAR, 0.030)
            bar(k, SMALL, (x0 + 0.010, HEAD - 0.034, 0.030), (x1 - 0.010, HEAD - 0.034, 0.030), 0.012, 0.008, RUBBERY, 0.003)
            for x in (x0 - 0.004, x1 + 0.004):
                block(k, SMALL, (x, HEAD + 0.050, 0.024), (0.006, 0.054, 0.052), BLACK, 0.002)
    # The pillar, narrower at its head, on a flat shoe.
    foot = -0.055
    ring = lambda y, w, d: [(-w / 2, y, 0), (-w / 2, y, d - 0.010), (-w / 2 + 0.003, y, d - 0.003), (-w / 2 + 0.010, y, d), (w / 2 - 0.010, y, d), (w / 2 - 0.003, y, d - 0.003), (w / 2, y, d - 0.010), (w / 2, y, 0)]
    with SCREEN.on(kit) as k:
        grid(k, MID, np.array([ring(foot + 1.5 * t, 0.156 - 0.030 * t, 0.124) for t in (0, 0.25, 0.5, 1)]), POST, out=(0, 0, 1), crease=60)
        for s in (-1, 1):                                  # black guides of the blinds beside it, their catches and cords
            block(k, MID, (s * 0.0830, 0.42, 0.030), (0.012, 0.84, 0.050), RUBBERY, 0.003)
            for y in (0.200, 0.305):
                block(k, SMALL, (s * 0.0935, y, 0.046), (0.016, 0.022, 0.018), BLACK, 0.004)
            tube(k, SMALL, [(s * 0.099, 0.700, 0.052), (s * 0.103, 0.450, 0.054), (s * 0.104, 0.230, 0.054), (s * 0.109, 0.185, 0.054), (s * 0.114, 0.230, 0.054), (s * 0.111, 0.310, 0.054)], 0.0016, RUBBER, 6, 4)
            lathe(k, SMALL, (s * 0.104, 0.085, 0.054), (0, 1, 0), [(0, 0), (0.0090, 0.002), (0.0095, 0.020), (0.0050, 0.048), (0.0020, 0.058)], RUBBER, 16)
            tube(k, SMALL, [(s * 0.104, 0.140, 0.054), (s * 0.101, 0.300, 0.054), (s * 0.099, 0.700, 0.052)], 0.0014, RUBBER, 6, 4)
    with DESK.on(kit) as k:
        shoe = round_rect(MIDDLE - 0.0960, 1.0750, MIDDLE + 0.0960, 1.2600, 0.016, 6) * (1, -1)
        with Frame((0, float(hood_y(-1.0750)), -1.0750), (1, 0, 0), (0, -0.21, -1)).on(k) as g:
            plate(g, FIXED, np.c_[shoe[:, 0], -(shoe[:, 1] + 1.0750) * 1.0218], 0.0040, up(0), HOOD, edge=0.0016)
    # Wipers, both at the same side of their panes, as outside.
    for x in (-0.300, 0.830):
        w = lambda a, y, z: SCREEN.move((x + a, y, z))
        for off in (0, 0.022):
            tube(kit, "beyond", [w(off, -0.05, -0.050), w(0.050 + off, 0.16, -0.060), w(0.112 + off * 0.3, 0.40, -0.044)], 0.0050, BLACK, 6, 3)
        tube(kit, "beyond", [w(0.070 + 0.085 * t, 0.06 + 0.64 * t, -0.016) for t in np.linspace(0, 1, 6)], 0.0055, RUBBER, 6, 0)
        tube(kit, "beyond", [w(0.070 + 0.085 * t, 0.06 + 0.64 * t, -0.022 - 0.022 * math.sin(math.pi * t)) for t in np.linspace(0, 1, 7)], 0.0040, BLACK, 6, 0)
        fit.rod(tuple(map(float, w(0.070, 0.06, -0.016))), tuple(map(float, w(0.155, 0.70, -0.016))), 0.0065)


def corners(kit):
    """From the windscreen round to the side windows: a light panel beside the glass, then a hollow, all as slanting as the glass."""
    y0, half = CREST - 0.060, [(-1.15, 0), (0.0, 0.0)]
    for s in (1, -1):
        m = (lambda x: x) if s > 0 else other
        with DESK.on(kit) as k:
            low, high = -0.10, TALL
            at = lambda x, z, t: slant(m(x), CREST, z, t)
            glass_z = lambda y: GLASS_FOOT[1] + (y - GLASS_FOOT[0]) * math.tan(RAKE)
            # The panel's far edge follows the glass, which narrows upwards.
            rows = []
            for t in np.linspace(low, high, 9):
                far = -0.4990 + 0.145 * (t + 0.031) / math.cos(RAKE)
                a, b = np.array(at(far, glass_z(CREST) + 0.004, t)), np.array(at(-0.4450 + 0.05 * max(0, t) , -1.0870, t))
                rows.append([a, a + (b - a) * 0.5, b])
            grid(k, MID, rows, REVEAL, out=(s, 0, 0.1))
            p = smooth_path([(x, z) for x, z in CORNER], 4)
            shift = lambda t, i: 0.05 * max(0, t) * max(0, 1 - i / (len(p) * 0.45))
            grid(k, MID, [[at(x + shift(t, i), z, t) for i, (x, z) in enumerate(p)] for t in np.linspace(low - 0.9, high, 10)], WALL, out=(s, 0, 1), crease=60)
            for i, (x, z) in enumerate(((-0.4700, -1.2100), (-0.4600, -1.1500))):      # studs for the blind, and its cord
                a = np.array(at(x + 0.020, z, 0.32))
                block(k, SMALL, a, (0.012, 0.030, 0.022), BLACK, 0.003)
                tube(k, SMALL, [a + (s * 0.006, 0, 0), np.array(at(x + 0.055, z, 0.72))], 0.0014, RUBBER, 5, 0)
            screw_at = np.array(at(-0.4530 + 0.012, -1.1300, 0.20))
            lathe(k, SMALL, screw_at, (s, 0, 0), [(0.0045, 0), (0.0040, 0.002), (0, 0.0024)], DULL, 14)


# The small window before the door, its front edge as slanting as the train's; and the door's own (ahead, up).
QUARTER, DOOR_PANE = [(0.3680, 0.1050), (0.5620, 0.1050), (0.3680, 0.4950)], (-0.2250, 0.3240, 0.1300, 0.8600)


def side(kit, fit, s):
    """A side wall: `s` is 1 for the left. Drawn as (ahead, up); the glass lies further out than the lining, in one opening with the door's."""
    x_in, x_out = (LEFT, SIDE) if s > 0 else (other(LEFT), other(SIDE))
    turned = lambda o: (np.asarray(o, float) * (s, 1))[::s]
    f = Frame((x_in, 0, 0), (0, 0, -s), (0, 1, 0))
    deep = abs(x_out - x_in)
    quarter = rounded(QUARTER, [0.012, 0.035, 0.010], 5)
    a, b, c, d = DOOR_PANE
    door = round_rect(a, c, b, d, 0.040, 6)
    around = [(a, 0.1050), (0.5620, 0.1050), (0.3750, 0.4950), (b, 0.6200), (b, d), (a, d)]
    inner, outer = rounded(around, [0.045, 0.040, 0.05, 0.05, 0.045, 0.045], 8), rounded(grown(around, 0.036), [0.075, 0.075, 0.05, 0.05, 0.075, 0.075], 8)
    with f.on(kit) as k:
        wall = turned([(-REAR - 0.02, GROUND - 0.02), (1.42, GROUND - 0.02), (1.42, 0.18), (0.72, 0.18), (0.72, ROOF + 0.02), (-REAR - 0.02, ROOF + 0.02)])
        plate(k, FAR, wall, 0.006, up(-0.006), WALL, [turned(outer)], edge=0.004)
        # A splayed reveal from the lining to the glass, and the frame there.
        r0, r1 = turned(outer), turned(inner)
        grid(k, FAR, [np.c_[np.vstack([r, r[:1]]), np.full(len(r) + 1, z)] for r, z in ((r0, -0.004), (r1, -deep))], REVEAL, crease=60)
        plate(k, FAR, grown(r1, 0.010), 0.010, up(-deep - 0.010), RUBBERY.but(colour="#26282a"), [turned(quarter), turned(door)], edge=0.002, back=True)
        # Windows as the light has them: the slanting one as a rectangle of its middle.
        q0, q1 = sorted((s * 0.3790, s * 0.4760))
        fit.window(f, q0, 0.1240, q1, 0.3650, 0.012, -deep)
        q0, q1 = sorted((s * (a + 0.008), s * (b - 0.008)))
        fit.window(f, q0, c + 0.004, q1, d - 0.004, 0.036, -deep)
        # The door's joints, its handle, and the catch at the small window's foot.
        joint = corners_round([(0.3530, 0.0620), (0.3530, GROUND + 0.03), (-0.3100, GROUND + 0.03), (-0.3100, 0.9700), (0.3530, 0.9700), (0.3530, 0.7300)], 0.030, 5) * (s, 1)
        tube(k, FAR, [(x, y, 0.0002) for x, y in joint], 0.0012, SEAM, 4, 0)
        block(k, SMALL, (s * -0.2550, -0.0400, 0.006), (0.034, 0.130, 0.012), DULL, 0.004)
        sweep(k, SMALL, [(s * -0.2550, -0.0150, 0.010), (s * -0.2550, -0.0150, 0.046), (s * -0.2350, -0.0150, 0.054), (s * -0.1450, -0.0170, 0.054)], [(0.018, 0.018), (0.016, 0.016), (0.018, 0.013), (0.020, 0.012)], (0, 1, 0), DULL, 0.4)
        block(k, SMALL, (s * 0.4000, 0.1100, -0.028), (0.052, 0.014, 0.018), BLACK, 0.004)
        block(k, SMALL, (s * 0.4300, 0.1240, -0.022), (0.014, 0.034, 0.014), BLACK, 0.004)
        # A rail the cab's length under the windows; the wall stands out below it.
        for y in (0.9900,):
            bar(k, FAR, (s * -REAR, y, 0.001), (s * 0.30, y, 0.001), 0.010, 0.004, SEAM, 0.0015)


def overhead(kit, fit):
    """Over the windscreen: a beam, and on it the switches of the air conditioning and the battery."""
    beam = Paint("#45474b", 0.42, 0, 0)
    with SCREEN.on(kit) as k:
        box(k, MID, -1.50, 1.50, HEAD + 0.090, 1.42, 0.0, 0.130, beam, 0.014)
    f = Frame(DESK.move((0.0270, 0.9000, -0.7400)), (1, 0, 0), (0, 1, 0)).within(tilt=0.42)
    with f.on(kit) as k:
        box(k, MID, -0.150, 0.150, -0.092, 0.098, -0.190, 0, beam, 0.006)
        plate(k, FIXED, round_rect(-0.1380, -0.0820, 0.1380, 0.0820, 0.0030), 0.0030, up(0), FACE.but(rough=0.36), edge=0.0008)
        for x in (-0.131, 0.131):
            for y in (-0.075, 0.075):
                screw(k, x, y, 0.0030, 0.0028)
        for x, y in ((-0.0750, 0.0150), (0.0800, 0.0150), (0.0800, -0.0480)):
            lathe(k, SMALL, (x, y, 0.0030), (0, 0, 1), [(0.0150, 0), (0.0146, 0.0060), (0.0128, 0.0084), (0, 0.0084)], PLASTIC, 36)
            with Frame((x, y, 0.0110)).within(turn=0.5).on(k) as g:
                block(g, SMALL, (0, 0, 0.0040), (0.0060, 0.0270, 0.0110), PLASTIC, 0.0016)
                block(g, SMALL, (0, 0.0090, 0.0096), (0.0011, 0.0070, 0.0004), WHITE, 0.0001)
        for x, y, colour in ((-0.0120, 0.0300, "#d8d5c8"), (0.0160, 0.0300, "#c9761f"), (-0.0120, 0.0100, "#9c1f1c"), (0.0160, 0.0100, "#1f7a4d")):
            block(k, SMALL, (x, y, 0.0040), (0.0250, 0.0160, 0.0030), SEAM, 0.0006)
            block(k, SMALL, (x, y, 0.0064), (0.0215, 0.0125, 0.0040), Paint(colour, 0.32, 0, 0, 0.12), 0.0010)
    for name, x, y, w in (("saloon", -0.0750, 0.0480, 0.0260), ("cab", 0.0800, 0.0480, 0.0260), ("battery", -0.0600, -0.0350, 0.0560)):
        fit.print(f, f"sign-{name}", (x, y, 0.0033), w, 0.0070)


def back(kit):
    """A plain wall with the door to the saloon."""
    right = other(LEFT)
    with Frame((right, 0, REAR), (-1, 0, 0), (0, 1, 0)).on(kit) as k:
        long, mid = right - LEFT, right - MIDDLE
        leaf = round_rect(mid - 0.34, GROUND + 0.02, mid + 0.34, 1.13, 0.03, 4)
        plate(k, FAR, [(-0.06, GROUND - 0.02), (long + 0.06, GROUND - 0.02), (long + 0.06, ROOF + 0.02), (-0.06, ROOF + 0.02)], 0.03, up(-0.03), WALL.but(colour="#55585b"), [leaf], edge=0.005)
        plate(k, FAR, grown(leaf, -0.006), 0.012, up(-0.026), WALL.but(colour="#5f6265"), edge=0.004)
        sheet_of(k, grown(leaf, 0.002), (), SEAM, FAR, -0.024)
        plate(k, FAR, round_rect(mid - 0.21, 0.28, mid + 0.21, 0.94, 0.05), 0.004, up(-0.015), RUBBERY, edge=0.0015)
        sheet_of(k, round_rect(mid - 0.19, 0.30, mid + 0.19, 0.92, 0.04), (), GLOSS, FAR, -0.0105)
        block(k, SMALL, (mid - 0.27, 0.06, -0.011), (0.040, 0.15, 0.008), DULL, 0.003)
        sweep(k, SMALL, [(mid - 0.27, 0.085, -0.008), (mid - 0.27, 0.085, 0.034), (mid - 0.25, 0.085, 0.044), (mid - 0.16, 0.083, 0.044)], [(0.018, 0.018), (0.016, 0.016), (0.018, 0.013), (0.020, 0.012)], (0, 1, 0), DULL, 0.4)


def ceiling(kit):
    left_, right = LEFT - 0.06, other(LEFT) + 0.06
    with Frame((0, ROOF, 0), (1, 0, 0), (0, 0, 1)).on(kit) as k:      # x right, y back, z down
        lamp, vent = round_rect(-0.25, 0.30, 0.25, 0.46, 0.03), round_rect(0.90, 0.24, 1.30, 0.48, 0.02)
        plate(k, FAR, [(left_, -0.90), (right, -0.90), (right, REAR + 0.02), (left_, REAR + 0.02)], 0.02, up(-0.02), CEILING, [lamp, vent], edge=0.002)
        for o in (lamp, vent):
            plate(k, FAR, grown(o, 0.012), 0.004, up(0), REVEAL, [grown(o, -0.005)], edge=0.0015)
        sheet_of(k, lamp, (), WHITE.but(rough=0.4), FAR, -0.006)
        sheet_of(k, vent, (), SEAM, FAR, -0.018)
        for y in np.arange(0.255, 0.48, 0.022):
            with Frame((1.10, y, -0.006)).within(tilt=0.6).on(k) as t:
                block(t, FAR, (0, 0, 0), (0.395, 0.016, 0.0016), REVEAL, 0.0004)


def below(kit):
    """Footwell, the box under the counter, the desk's leg at the right, and the wall under the right-hand pane."""
    right = other(LEFT)
    sheet4(kit, (LEFT - 0.06, GROUND, -1.45), (right + 0.06, GROUND, -1.45), (LEFT - 0.06, GROUND, REAR + 0.02), (right + 0.06, GROUND, REAR + 0.02), FLOOR, FAR)
    dark = CONSOLE.but(colour="#313236", rough=0.45)
    box(kit, MID, LEFT - 0.02, RIGHT - 0.004, GROUND, -0.03, -0.92, -0.80, dark, 0.003)
    box(kit, MID, -0.420, -0.330, GROUND, -0.060, -0.86, -0.395, dark, 0.010)
    box(kit, MID, 0.300, RIGHT - 0.006, GROUND, -0.050, -0.88, -0.372, dark, 0.012)
    with Frame((-0.02, GROUND + 0.05, -0.56), (1, 0, 0), (0, 0.42, -1)).on(kit) as k:      # a rest for the feet
        block(k, MID, (0, 0, 0), (0.56, 0.26, 0.012), DULL.but(metal=0.1, rough=0.5), 0.003)
        for y in np.arange(-0.115, 0.12, 0.014):
            block(k, MID, (0, y, 0.0072), (0.54, 0.006, 0.0028), DULL.but(grime=0.3, metal=0.1), 0.001)
    # Under the right-hand pane: a sill, a plain wall, and a duct along the desk's side.
    box(kit, FAR, RIGHT, right + 0.02, GROUND, 0.215, -1.44, -1.235, WALL, 0.012)
    box(kit, FAR, RIGHT - 0.01, RIGHT + 0.055, GROUND, GROUND + 0.42, -1.25, -0.40, WALL.but(colour="#5a5c5f"), 0.006)


def beside(kit):
    """At the Driver's left, seen in 2025: a fire extinguisher, and a cream tube for flags with a strap round it."""
    red, x, z = Paint("#9e1712", 0.46, 0, 0.03), -0.660, -0.245
    r, top = 0.088, -0.300
    lathe(kit, SMALL, (x, GROUND, z), (0, 1, 0), [(0, 0.004), (r - 0.012, 0.004), (r, 0.016), (r, top - GROUND - 0.055), (r * 0.94, top - GROUND - 0.028), (r * 0.74, top - GROUND - 0.008), (r * 0.36, top - GROUND + 0.004), (0.020, top - GROUND + 0.008), (0.020, top - GROUND + 0.030), (0, top - GROUND + 0.030)], red, 44, crease=60)
    block(kit, SMALL, (x, top + 0.050, z), (0.040, 0.050, 0.040), BLACK, 0.006)
    bar(kit, SMALL, (x - 0.01, top + 0.082, z), (x + 0.105, top + 0.112, z - 0.050), 0.020, 0.010, RED.but(rough=0.3), 0.003)
    bar(kit, SMALL, (x - 0.01, top + 0.066, z), (x + 0.095, top + 0.060, z - 0.045), 0.018, 0.008, BLACK, 0.003)
    tube(kit, SMALL, [(x - 0.016, top + 0.050, z + 0.016), (x - 0.070, top + 0.040, z + 0.050), (x - 0.094, top - 0.040, z + 0.052), (x - 0.080, top - 0.200, z + 0.070), (x - 0.050, top - 0.330, z + 0.085)], 0.0085, RUBBER.but(rough=0.5), 10, 6)
    # Its paper, blank: the words cannot be read.
    t = np.linspace(-0.75, 0.75, 13) + 0.95
    grid(kit, SMALL, [[(x + (r + 0.0006) * math.sin(a), y, z + (r + 0.0006) * math.cos(a)) for a in t] for y in (top - 0.250, top - 0.085)], Paint("#b9b5a8", 0.4, 0, 0.05), out=(0.8, 0, 0.6))
    for y0, y1 in ((top - 0.120, top - 0.100), (top - 0.150, top - 0.142), (top - 0.172, top - 0.164), (top - 0.194, top - 0.186)):
        grid(kit, SMALL, [[(x + (r + 0.0014) * math.sin(a), y, z + (r + 0.0014) * math.cos(a)) for a in t[1:-1]] for y in (y0, y1)], Paint("#4a2320", 0.45, 0, 0), out=(0.8, 0, 0.6))
    cream, x, z, r, top = Paint("#cdbf8d", 0.6, 0, 0.05), -0.765, -0.080, 0.056, -0.135
    lathe(kit, SMALL, (x, GROUND, z), (0, 1, 0), [(0, 0.002), (r, 0.002), (r, top - GROUND - 0.150), (r * 1.06, top - GROUND - 0.148), (r * 1.06, top - GROUND - 0.004), (r * 1.02, top - GROUND), (0, top - GROUND)], cream, 40, crease=40)
    lathe(kit, SMALL, (x, top - 0.165, z), (0, 1, 0), [(r * 1.015, 0), (r * 1.05, 0.002), (r * 1.05, 0.013), (r * 1.015, 0.015)], BLACK, 40)


def seat(kit):
    """Its green cloth is in the photograph of 2025, its shape but for a corner ASSUMED."""
    x, dark = EYE[0], Paint("#17181a", 0.5, 0, 0.1)

    def cushion(size, frame, bulge, r=0.05):
        o = round_rect(-size[0] / 2, -size[1] / 2, size[0] / 2, size[1] / 2, r, 6)
        rows, n = [np.c_[grown(o, -0.045 * (1 - math.cos(t))), np.full(len(o), bulge * math.sin(t))] for t in np.linspace(0, math.pi / 2, 7)], len(o)
        with frame.on(kit) as k:
            k.add(SMALL, np.vstack(rows), [(i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j) for i in range(6) for j in range(n)] + [(6 * n, 6 * n + j, 6 * n + j + 1) for j in range(1, n - 1)], SEAT, crease=60)
            k.add(SMALL, np.vstack([np.c_[o, np.zeros(n)], np.c_[grown(o, -0.01), np.full(n, -0.05)]]), [((j + 1) % n, j, n + j, n + (j + 1) % n) for j in range(n)] + [(n, n + j + 1, n + j) for j in range(1, n - 1)], dark, crease=60)
    cushion((0.48, 0.44), Frame((x, -0.215, -0.030), (1, 0, 0), (0, 0.06, -1)), 0.055)
    cushion((0.46, 0.62), Frame((x, 0.190, 0.270), (1, 0, 0), (0, 1, 0.14)), 0.05, 0.09)
    box(kit, MID, x - 0.10, x + 0.10, GROUND, -0.275, -0.10, 0.10, dark, 0.02)
    box(kit, MID, x - 0.24, x + 0.24, GROUND, GROUND + 0.02, -0.24, 0.22, dark, 0.006)


def make():
    kit, fit = Kit(), Fittings()
    desk(kit, fit)
    room(kit, fit)
    return kit, fit
