"""The driving cab of the UTE 2240 as it is in 2025, in level metres about its desk: x right from the instrument plate's left screws, y up from
where the desktop meets the panel, z towards the Driver.

MEASURED off two photographs whose cameras were solved together with the desk: "Cabine das CP 2240.jpg" by Joaogabrielcosta.fzz on Wikimedia
Commons (CC BY-SA 4.0), taken in December 2025, and trainlogistic.com's "Mesa de Condução" of the series (T. Henriques & C. Amendoeira), an older one.
Screws, dials and buttons of the two agree to 1 to 3 mm; the posts of the windows, seen in both, to 10 to 15 mm. What differs is as in 2025, seen in
one Unit: the radio with a screen, its row of buttons, the red button beside the brake, the flat camera monitor, a black and a chrome-ringed switch.
The scale is that of the older cab model, from a sheet of A5: indicators of 22 mm and a screen of 10.4 inches come out right, the left-hand
pane of the windscreen 2 to 3 per cent narrower than it is outside.
From outside (plan.py, front.py): the heads and the right-hand pane of the windscreen, where the side windows part, the car's middle.
ASSUMED: seat, side windows' heads, blinds, ceiling, back wall, floor, right-hand wall, the dash right of the monitor, how far the lever travels.
Labels that neither photograph shows clearly are blank.
"""
import math

import numpy as np

from lib.cab import *  # noqa: F403
from lib.cab import FIXED, SMALL
from lib.kit import Kit, Paint, box, cut, grid, grown, lathe, plate, rod, round_rect, rounded, smooth_path, tube

FAR, MID, CLOTH = "far", "mid", "cloth"
BLUE, NOSE = Paint("#2f668d", 0.27, 0, 0), Paint("#2f668d", 0.27, 0, 0.10)
INLAY = Paint("#2c6fa2", 0.30, 0, 0)
UNDER = Paint("#3f789c", 0.42, 0, 0)
WALL, POST, TRIM = Paint("#7d9fba", 0.32, 0, 0), Paint("#326389", 0.28, 0, 0), Paint("#264f70", 0.40, 0, 0)
CEILING, FLOOR = Paint("#b4b8b8", 0.8, 0, 0), Paint("#3c4245", 0.62, 0, 0.12)
PLATE, FRAME = Paint("#9b9997", 0.34, 0.02, 0.03), Paint("#a8a5a1", 0.36, 0.02, 0)
CREAM, CASE = Paint("#d3cfc1", 0.5, 0, 0.02), Paint("#79736b", 0.38, 0.04, 0.02)
KNOB, CHROME = BLACK.but(metal=0.1), Paint("#d4d6d6", 0.18, 0.95, 0)
GREY = Paint("#a7a9a6", 0.42, 0, 0.05)
YELLOW, HAND, RED = Paint("#e0b21c", 0.45, 0, 0, 0.3), Paint("#eeece2", 0.6, 0, 0, 0.25), Paint("#c32a20", 0.38, 0, 0, 0.06)
SEAT = Paint("#41616b", 0.95, 0, 0)

EYE = (0.16, 0.4815, 0.8175)
SLOPE = math.radians(2.02)                                 # the desktop falls towards the Driver, or the posts would not stand upright
DESK = Frame((0, 0, 0), (1, 0, 0), (0, math.cos(SLOPE), math.sin(SLOPE)))
TOP = Frame((0, 0, 0), DESK.turn((1, 0, 0)), DESK.turn((0, 0, -1)))      # lying on it: x right, y away from the Driver, z up
FACETS = {                                                 # turn about the upright, lean back from it, and their feet, on the desk
    "main": (0.0, 31.11, (0, 0, 0)), "screen": (8.47, 31.11, (0.0214, 0.0016, 0.0052)), "wing": (-60.56, 31.55, (0.6039, 0.0061, -0.0062)),
}
RISE = 0.281                                               # up a facet's slope to the bead along its crest
CREST = [(-0.425, 0.247, -0.091), (-0.2, 0.2465, -0.123), (0, 0.245, -0.151), (0.3, 0.2415, -0.15), (0.48, 0.2375, -0.148), (0.62, 0.232, -0.146),
         (0.678, 0.2325, -0.126), (0.717, 0.234, -0.078), (0.773, 0.2355, 0.018), (0.823, 0.235, 0.109), (0.936, 0.2345, 0.297)]
EDGE, NOSE_R = 0.395, 0.018                                # the desktop's front edge
DASH_END = 1.06
SHELF = (0.035, -0.05)                                     # under the other panes: how high, and how far it reaches
# The dash's far edge, from the glass round behind the camera monitor to where it meets the near one in a point, on the desk (x, z).
BEHIND = [(-0.47, -0.34), (0.60, -0.34), (0.636, -0.244), (0.711, -0.239), (0.748, -0.203), (0.783, -0.154), (0.962, 0.128), (DASH_END, 0.355)]


def facet(name):
    turn, lean, foot = FACETS[name]
    a, l = math.radians(turn), math.radians(lean)
    return Frame(DESK.move(foot), DESK.turn((math.cos(a), 0, -math.sin(a))), DESK.turn((-math.sin(a) * math.sin(l), math.cos(l), -math.cos(a) * math.sin(l))))


def sheet_of(k, outline, holes, paint, mesh, z):
    v, f = cut(np.asarray(outline, float), holes)
    p = np.c_[v, np.full(len(v), z)]
    n = np.cross(p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]])[:, 2]
    k.add(mesh, p, [tuple(t) if s > 0 else tuple(t[::-1]) for t, s in zip(f, n)], paint)


up = lambda z0: lambda u, v, h: np.c_[u, v, h + z0]
away = lambda points: [(x, -z) for x, z in points]


# ── The desk ───────────────────────────────────────────────────────────────

def desk(kit, fit):
    main(kit, fit)
    display(kit, fit)
    wing(kit, fit)
    hood(kit, fit)
    desktop(kit, fit)
    brake(kit, fit)
    controller(kit, fit)
    switches(kit, fit)
    monitor(kit, fit)
    microphone(kit, fit)


def round_screws(outline, screws, r=0.0105, steps=9):
    """The outline of a panel that gives way in a round to the screws of the plate it is let into."""
    p = np.asarray(outline, float)
    for q in np.asarray(screws, float):
        out = []
        for a, b in zip(p, np.roll(p, -1, 0)):
            way, off = b - a, a - q
            u, v, w = way @ way, off @ way, off @ off - r * r
            out.append(a[None])
            if v * v > u * w and u > 1e-14:
                t = np.clip([(-v - math.sqrt(v * v - u * w)) / u, (-v + math.sqrt(v * v - u * w)) / u], 0, 1)
                if t[1] - t[0] > 1e-6:
                    out.append(a + way * np.linspace(*t, max(2, math.ceil(steps * (t[1] - t[0]) * math.sqrt(u) / r)))[:, None])
        p = np.vstack(out)
        d = p - q
        far = np.linalg.norm(d, axis=1, keepdims=True)
        p = np.where(far < r, q + d / np.maximum(far, 1e-9) * r, p)
        p = p[np.linalg.norm(p - np.roll(p, 1, 0), axis=1) > 5e-5]
    return p


def plate_with_inlays(k, outline, inlays, screws, paint=PLATE, thick=0.003, z=0.0):
    """A metal plate, screwed on; blue panels let into it, which give way to the screws."""
    inlays = [round_screws(p, screws) for p in inlays]
    plate(k, FIXED, outline, thick, up(z - thick), paint, inlays, edge=0.0007)
    for p in inlays:
        sheet_of(k, p, (), INLAY, FIXED, z - 0.0006)
    for x, y in screws:
        screw(k, x, y, z, 0.0042)


def instrument(k, fit, frame, name, x, y, r, face, hands, deep=0.0135, start=0.0):
    """A dial set back in a black bezel, with no hub: what it says in its middle can be read."""
    rim = [(r, 0), (r, deep * 0.45), (r * 0.978, deep * 0.8), (r * 0.93, deep), (r * 0.875, deep * 0.94), (r * 0.83, deep * 0.68), (face, deep * 0.6), (face, 0.0008)]
    lathe(k, SMALL, (x, y, start), (0, 0, 1), rim, SATIN.but(rough=0.24), 84, crease=30)
    fit.print(frame, f"dial-{name}", (x, y, start + 0.0014), 2.01 * face, 2.01 * face, True)
    sheet_of(k, round_rect(x - face * 1.02, y - face * 1.02, x + face * 1.02, y + face * 1.02, face, 10), (), BLACK, SMALL, start + 0.0006)
    lathe(k, "glass", (x, y, start + deep * 0.62), (0, 0, 1), [(face * 1.02, 0), (0, 0.0002)], SATIN, 48, crease=180)
    for i, (paint, shape, z) in enumerate(hands):
        own = Kit()
        plate(own, "hand", shape, 0.0005, up(0), paint, edge=0.0001)
        fit.moving[f"hand-{name}-{i}"] = (own, frame.within((x, y, start + z)))


def push(k, x, y, paint, high=0.0045, r=0.0165, collar=SATIN):
    """A lit push-button: a flat lens in a round collar."""
    lathe(k, SMALL, (x, y, 0), (0, 0, 1), [(r, 0), (r, high * 0.35), (r * 0.93, high * 0.85), (r * 0.82, high), (r * 0.76, high * 0.7)], collar, 40, crease=40)
    if paint:
        cap(k, SMALL, (x, y, high * 0.45), r * 0.77, high * 0.42, paint, 36, 0.4)


def main(kit, fit):
    """The instruments, and over them the unit that watches the speed (Convel)."""
    f = facet("main")
    with f.on(kit) as k:
        dial = (0.0885, 0.1105)
        sheet_of(k, [(-0.030, -0.002), (0.619, -0.002), (0.6990, RISE), (-0.030, RISE)], (), BLUE, FIXED, -0.003)
        ears = [(0, 0.1972), (0.295, 0.1972), (0.585, 0.1972), (0, 0.1105), (0.585, 0.1105), (0, 0.0243), (0.295, 0.0243), (0.585, 0.0243)]
        plate_with_inlays(k, round_rect(-0.0119, 0.0141, 0.5948, 0.2067, 0.012), [round_rect(0.003, 0.0265, 0.5825, 0.194, 0.008)], ears, FRAME, 0.0032)
        instrument(k, fit, f, "speed", *dial, 0.0683, 0.0556, [(YELLOW, [(0.012, -0.0018), (0.041, -0.0018), (0.0465, 0), (0.041, 0.0018), (0.012, 0.0018)], 0.0032)])
        # Three figures of seven strokes under the scale.
        for n in range(3):
            x, y = dial[0] - 0.0012 + n * 0.0079, dial[1] - 0.0400
            strokes = [(0, 0.0043, 0), (0.0025, 0.0021, 1), (0.0025, -0.0021, 1), (0, -0.0043, 0), (-0.0025, -0.0021, 1), (-0.0025, 0.0021, 1), (0, 0, 0)]
            for s, (dx, dy, upright) in enumerate(strokes):
                fit.print(f, f"figure-{n}-{s}", (x + dx + dy * 0.10, y + dy, 0.0018), 0.0044, 0.00125, turn=math.pi / 2 - 0.10 if upright else 0)
        lamps = {(1, 0): "doors", (3, 2): "brake", (2, 3): "convel"}
        for r in range(5):
            for c in range(4):
                x, y = 0.1963 + c * 0.0333, 0.1556 - r * 0.02315
                if (r, c) in lamps:
                    fit.print(f, f"lamp-{lamps[r, c]}", (x, y, 0.0012), 0.0252, 0.0152)
                block(k, SMALL, (x, y, 0), (0.0252, 0.0152, 0.0014), Paint("#17130f", 0.22, 0, 0), 0.0003)
        effort, line, battery = (0.3905, 0.1105), (0.5198, 0.1205), (0.5203, 0.0558)
        fit.print(f, "ring-effort", (*effort, 0.0006), 0.156, 0.156)
        fit.print(f, "ring-volts", (0.5198, 0.1115, 0.0006), 0.124, 0.150)
        half = [-90 + i * 9 for i in range(21)]
        for name, (x, y), r, at in (("effort", effort, 0.0605, [-145 + i * 10 for i in range(30)]), ("line", line, 0.0444, half), ("battery", battery, 0.0444, half)):
            for i, a in enumerate(at):
                t = math.radians(a)
                fit.print(f, f"bar-{name}-{i}", (x + r * math.sin(t), y + r * math.cos(t), 0.0010), 0.0030, 0.0078, turn=-t)
        convel(kit, fit, f)


def convel(kit, fit, f):
    own = f.within((-0.0037, 0, -0.003), turn=-0.0100)
    with own.on(kit) as k:
        block(k, FIXED, (0.2985, 0.2578, 0.0045), (0.6015, 0.0105, 0.009), BLACK, 0.0008)
        holes = [(0.0171, 0.0333, 0.2263, 0.2515), (0.0494, 0.0794, 0.2293, 0.2490), (0.1552, 0.1911, 0.2293, 0.2490), (0.2022, 0.2185, 0.2255, 0.2520), (0.2274, 0.2441, 0.2255, 0.2520), (0.3589, 0.3744, 0.2255, 0.2515)]
        cream = round_rect(-0.002, 0.2185, 0.5990, 0.2530, 0.001)
        plate(k, FIXED, cream, 0.0075, up(0), CREAM, [round_rect(a, c, b, d, 0.0008, 2) for a, b, c, d in holes], edge=0.0006)
        sheet_of(k, cream, (), RUBBER, FIXED, 0.003)
        for i, (a, b, c, d) in enumerate(holes):
            x, y = (a + b) / 2, (c + d) / 2
            if i in (1, 2):
                block(k, SMALL, (x, y, 0.0056), (b - a - 0.001, d - c - 0.001, 0.0024), GLOSS if i == 1 else Paint("#0c2620", 0.16, 0, 0), 0.0004)
            else:
                with Frame((x, y - 0.0045, 0.0055)).within(tilt=0.16).on(k) as s:
                    block(s, SMALL, (0, 0, 0), (b - a - 0.0022, 0.0125, 0.006), BLACK, 0.0012)
        for x in (0.0997, 0.1175, 0.1353):
            lathe(k, SMALL, (x, 0.2393, 0.0074), (0, 0, 1), [(0.0052, 0), (0.0052, 0.0012), (0.0043, 0.0020), (0.0022, 0.0018), (0.0018, 0.0006), (0, 0.0006)], DULL, 22)
        block(k, SMALL, (0.2621, 0.2370, 0.0095), (0.0165, 0.0178, 0.0056), BLACK, 0.0008)
        block(k, SMALL, (0.2882, 0.2370, 0.0095), (0.0168, 0.0180, 0.0056), Paint("#8c2a26", 0.36, 0, 0), 0.0008)
        for x, turn in ((0.3126, 0.6), (0.3393, -0.5)):
            lathe(k, SMALL, (x, 0.2367, 0.0074), (0, 0, 1), [(0.0116, 0), (0.0116, 0.0050), (0.0109, 0.0078), (0.0098, 0.0086), (0, 0.0086)], KNOB, 36)
            with Frame((x, 0.2367, 0.0160)).within(turn=turn).on(k) as s:
                block(s, SMALL, (0, 0, 0.0022), (0.0046, 0.0205, 0.0052), KNOB, 0.0014)
                block(s, SMALL, (0, 0.0066, 0.0050), (0.0010, 0.0060, 0.0004), WHITE, 0.0001)
        # Wheels to set the train's figures by, behind windows in a black strip.
        windows = [(0.3925, 0.4175), (0.4295, 0.4445), (0.4535, 0.4815), (0.4915, 0.5305), (0.5415, 0.5545)]
        plate(k, FIXED, round_rect(0.3845, 0.2238, 0.5590, 0.2485, 0.0008), 0.0028, up(0.0072), BLACK, [round_rect(a, 0.2292, b, 0.2432, 0.0005, 2) for a, b in windows], edge=0.0004)
        for a, b in windows:
            n = max(1, round((b - a) / 0.0125))
            for i in range(n):
                x0, x1 = a + (b - a) * i / n, a + (b - a) * (i + 1) / n
                lathe(k, SMALL, (x0 + 0.0004, 0.2362, 0.0005), (1, 0, 0), [(0, 0), (0.0080, 0), (0.0084, 0.0006), (0.0084, x1 - x0 - 0.0014), (0.0080, x1 - x0 - 0.0008), (0, x1 - x0 - 0.0008)], BLACK, 20, crease=20)
        fit.print(own, "wheels", (0.4735, 0.2362, 0.0094), 0.166, 0.0110)
        fit.print(own, "strip", (0.2985, 0.2578, 0.0093), 0.595, 0.0090)
        for x, y in ((0.5763, 0.2363), (0.3795, 0.2455), (0.3795, 0.2265)):
            screw(k, x, y, 0.0074, 0.0030)


def display(kit, fit):
    f, DEEP = facet("screen"), 0.0108                      # how far the display stands out
    with f.on(kit) as k:
        sheet_of(k, [(-0.450, -0.002), (0.0, -0.002), (0.0025, RISE), (-0.420, RISE)], (), BLUE, FIXED, -DEEP)
        plate(k, FIXED, round_rect(-0.3722, 0.0160, -0.0642, 0.2660, 0.0012), DEEP, up(-DEEP), BLACK.but(rough=0.30), [round_rect(-0.3268, 0.0638, -0.1070, 0.2252, 0.002)], edge=0.0010)
        fit.print(f, "menu", (-0.2169, 0.1445, -0.0030), 0.2190, 0.1605)
        sheet_of(k, round_rect(-0.328, 0.0625, -0.106, 0.2265, 0), (), GLOSS, FIXED, -0.0040)
        fit.print(f, "maker", (-0.2182, 0.2471, 0.0008), 0.0625, 0.0170)
        block(k, SMALL, (-0.2182, 0.2471, 0), (0.0632, 0.0177, 0.0010), WHITE, 0.0003)
        block(k, SMALL, (-0.2180, 0.0400, 0.0003), (0.0640, 0.0115, 0.0014), BLACK.but(colour="#2a251c"), 0.0006)
        for x in (-0.2410, -0.2184, -0.1937):
            cap(k, SMALL, (x, 0.0400, 0.0010), 0.0031, 0.0016, WHITE.but(glow=0.35), 16)
        for x, y in ((-0.3656, 0.2370), (-0.0716, 0.2368), (-0.0717, 0.0463), (-0.3659, 0.0459)):
            screw(k, x, y, 0, 0.0042)
    # Its left-hand end is rolled over.
    a, b = facet("screen").move((-0.4300, RISE - 0.006, -0.020)), facet("screen").move((-0.4640, -0.004, -0.020))
    rod(kit, FIXED, b, a, 0.0215, BLUE, 22)


def radio(kit, fit, f):
    """The radio of 2025, its case standing out of the wing. Its screen is dark, as photographed."""
    deep, (x0, x1, y0, y1) = 0.0140, (0.1012, 0.3945, 0.1100, 0.2205)
    with f.on(kit) as k:
        glass = round_rect(0.1700, 0.1330, 0.3258, 0.2100, 0.0012, 2)
        plate(k, FIXED, round_rect(x0, y0, x1, y1, 0.0055), deep, up(0), CASE, [glass], edge=0.0016)
        sheet_of(k, grown(glass, 0.0006), (), Paint("#1b1d20", 0.10, 0, 0), FIXED, deep - 0.0022)
        k.add("glass", [(x, y, deep - 0.0012) for x, y in ((0.1700, 0.1330), (0.3258, 0.1330), (0.3258, 0.2100), (0.1700, 0.2100))], [(0, 1, 2, 3)], SATIN)
        # A raised field with the keys, cut out round the button in its corner.
        field = rounded([(0.1235, 0.1130), (0.3800, 0.1130), (0.3800, 0.2175), (0.1445, 0.2175), (0.1445, 0.2030), (0.1400, 0.1970), (0.1235, 0.1970)], 0.0012, 2)
        plate(k, FIXED, field, 0.0012, up(deep), CASE.but(colour="#5d5a55"), [grown(glass, 0.0010)], edge=0.0005)
        lathe(k, SMALL, (0.1330, 0.2055, deep), (0, 0, 1), [(0.0078, 0), (0.0078, 0.0010), (0.0070, 0.0016), (0.0064, 0.0008), (0, 0.0008)], CASE.but(colour="#8d7f78"), 28)
        top = deep + 0.0012
        keys = [(0.1335, y) for y in (0.1781, 0.1628, 0.1474, 0.1321)] + [(0.1605, y) for y in (0.2007, 0.1853, 0.1697, 0.1544)] + [(0.1819 + i * 0.01508, 0.1229) for i in range(10)]
        keys += [(0.3367, 0.1468), (0.3360, 0.1612), (0.3351, 0.1759), (0.3324, 0.1966), (0.3540, 0.1955)]
        for x, y in keys:
            key(k, x, y, 0.0128, 0.0128, top - 0.0002, Paint("#cfd2d2", 0.4, 0, 0, 0.03), 0.0013)
            block(k, SMALL, (x, y, top + 0.0011), (0.0098, 0.0098, 0.0005), Paint("#23262a", 0.4, 0, 0), 0.0002)
        fit.print(f, "radio", (0.2478, 0.1652, top + 0.0018), 0.2700, 0.1060)
        for x, y in ((0.1084, 0.1941), (0.1144, 0.1348), (0.3806, 0.1941), (0.3842, 0.1371)):
            screw(k, x, y, deep, 0.0030, DULL)
        cap(k, SMALL, (0.3325, 0.2111, top), 0.0027, 0.0018, CHROME.but(rough=0.3), 18)


PUSHES = [(0.1157, "#0c9a40"), (0.1606, "#0c9a40"), (0.2051, "#7d86cf"), (0.2513, "#e9ebe8"), (0.2949, "#e9ebe8"), (0.3390, "#e89a12"), (0.3830, "#c5201c")]


def wing(kit, fit):
    """At the Driver's right hand: two pressure gauges, the radio, seven buttons."""
    f = facet("wing")
    with f.on(kit) as k:
        sheet_of(k, [(0.002, -0.0085), (0.4090, -0.0085), (0.4330, 0.272), (-0.092, 0.272)], (), BLUE, FIXED, 0)
        own = rounded([(0.0790, 0.0075), (0.4030, 0.0075), (0.4290, 0.2515), (0.0690, 0.2515)], 0.0085, 5)
        plate(k, FIXED, own, 0.0022, up(0), INLAY, edge=0.0007)
        for x, y in ((0.0769, 0.2413), (0.2507, 0.2409), (0.4197, 0.2412), (0.0912, 0.0167), (0.2451, 0.0154), (0.3920, 0.0178)):
            screw(k, x, y, 0.0022, 0.0042)
        hand = lambda long: [(-0.0095, -0.0034), (0, -0.0013), (long, -0.0005), (long, 0.0005), (0, 0.0013), (-0.0095, 0.0034)]
        for name, x, y, hands in (("pipes", 0.0085, 0.1822, [(RED.but(glow=0.2), hand(0.0230), 0.0024), (HAND, hand(0.0275), 0.0036)]), ("cylinder", 0.0437, 0.0876, [(HAND, hand(0.0275), 0.0028)])):
            instrument(k, fit, f, name, x, y, 0.0425, 0.0352, hands, 0.0088)
            lathe(k, SMALL, (x, y, 0.0040), (0, 0, 1), [(0.0036, 0), (0.0034, 0.0008), (0, 0.0009)], HAND, 20)
        fit.print(f, "sign-pipes", (-0.0118, 0.2422, 0.0006), 0.0640, 0.0200)
        fit.print(f, "sign-cylinder", (0.0410, 0.0250, 0.0006), 0.0340, 0.0190)
    with f.within((0, 0, 0.0022)).on(kit) as k:
        for i, (x, colour) in enumerate(PUSHES):
            push(k, x, 0.0684, Paint(colour, 0.26, 0, 0, 0.05), 0.0048, 0.0172, SATIN if i != 2 else CHROME.but(colour="#8f8f94", rough=0.3))
    radio(kit, fit, f.within((0, 0, 0.0022)))
    fit.print(f, "pictures", (0.2480, 0.0395, 0.0029), 0.3130, 0.0245)
    # The plain face beyond the bead that ends it towards the Driver.
    face = [DESK.move(p) for p in ((0.930, 0.2345, 0.292), (DASH_END, 0.2345, 0.355), (0.800, -0.003, 0.363), (DASH_END, -0.003, 0.386))]
    sheet4(kit, *face, BLUE)


def deck_y(x, z):
    """How high the dash is behind its crest: it falls by 5.5 degrees to the glass."""
    return np.interp(x, [-0.425, 0, 0.3, 0.48, 0.62, 0.72, 0.94], [0.247, 0.245, 0.2415, 0.2375, 0.2325, 0.2345, 0.2345]) - 0.0963 * np.maximum(0, -np.asarray(z) - 0.15)


def hood(kit, fit):
    line, end = smooth_path(CREST, 5), facet("wing")
    tube(kit, FIXED, [*(DESK.move(p) for p in CREST[:-1]), DESK.move((0.908, 0.2347, 0.250)), end.move((0.4330, 0.2700, -0.0040)), end.move((0.4325, 0.2500, -0.0045)), *(end.move((0.4090 + 0.0240 * h / 0.272, h, -0.0045)) for h in (0.16, 0.06, -0.014))], 0.0118, BLUE, 16, 6)
    with DESK.on(kit) as k:
        outline = np.array([*((x, z) for x, _, z in line), *BEHIND[::-1], (-0.47, -0.085)])
        v, f = cut(outline, chains=[np.array([(-0.46, -0.151), (-0.2, -0.151)])])
        p = np.c_[v[:, 0], deck_y(v[:, 0], v[:, 1]), v[:, 1]]
        n = np.cross(p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]])[:, 1]
        k.add(FIXED, p, [tuple(t) if s > 0 else tuple(t[::-1]) for t, s in zip(f, n)], BLUE, crease=20)
        grid(k, MID, np.array([[(x, float(deck_y(x, z)) + 0.0002 if up_ else -0.8, z) for x, z in BEHIND] for up_ in (0, 1)]), BLUE, out=(0, 0, -1))
        rod(k, FIXED, *((x, float(deck_y(x, z)) - 0.0030, z) for x, z in BEHIND[-2:]), 0.0034, BLUE, 8)
        # A grille for warm air under the left-hand pane.
        with Frame((0.428, float(deck_y(0.428, -0.232)), -0.232), (1, 0, -0.03), (0, 0.0963, -1)).on(k) as g:
            plate(g, FIXED, round_rect(-0.128, -0.034, 0.128, 0.034, 0.004), 0.0016, up(0), FRAME, edge=0.0005)
            for i in range(29):
                block(g, SMALL, (-0.112 + i * 0.008, 0, 0.0016), (0.0030, 0.052, 0.0006), RUBBER, 0.0001)
    top = [DESK.move(p) for p in line]
    fit.ledge(0.236, [(-0.47, DESK.move((-0.47, 0.247, -0.085))[2]), *((p[0], p[2] + 0.010) for p in top[::3]), (0.952, top[-1][2] + 0.008), (DASH_END, 0.363), (DASH_END + 0.002, -0.6), (2.55, -0.6)])


def desktop(kit, fit):
    with TOP.on(kit) as k:
        # The slab, round along its front, over a second roll.
        x0, x1 = -0.47, DASH_END
        turn = [(EDGE - NOSE_R + NOSE_R * math.sin(t), -0.0022 - NOSE_R + NOSE_R * math.cos(t)) for t in np.linspace(0, math.pi / 2, 8)]
        front = [*turn, (EDGE, -0.0262), (EDGE - 0.0022, -0.0282), (EDGE - 0.0022, -0.0298), (EDGE, -0.0318), (EDGE, -0.090), (EDGE - 0.004, -0.100), (EDGE - 0.014, -0.1052), (0.12, -0.1052)]
        xs = [x0, -0.2, 0.1, 0.4, 0.65, 0.95, x1]
        grid(k, FIXED, np.array([[(x, -z, y) for x in xs] for z, y in front]), NOSE, out=(0, -1, -1), crease=50)
        slot, well = round_rect(-0.0624, -0.3088, -0.0465, -0.1850, 0.004, 3), round_rect(0.3300, -0.2900, 0.4300, -0.1270, 0.001, 2)
        sheet_of(k, [(x0, -(EDGE - NOSE_R)), (x1, -(EDGE - NOSE_R)), (x1, 0.02), (x0, 0.02)], [slot, well], NOSE.but(grime=0), FIXED, -0.0022)
        # Two plates, with blue panels let into them.
        ears = [(-0.0499, 0.0180), (0.1002, 0.0192), (0.2481, 0.0198), (0.3940, 0.0202), (0.5378, 0.0180)]
        plate_with_inlays(k, round_rect(-0.0605, -0.1165, 0.5470, -0.0070, 0.008), [round_rect(-0.0456, -0.1132, 0.5352, -0.0206, 0.007)], away(ears), PLATE, 0.0024, z=0.0002)
        outline = rounded(away([(-0.2905, 0.1130), (0.6620, 0.1130), (0.7262, 0.2180), (0.6450, 0.3742), (-0.2905, 0.3742)]), [0.009, 0.004, 0.009, 0.009, 0.009], 5)
        around = away([(-0.2771, 0.1214), (-0.1423, 0.1243), (-0.0886, 0.3633), (0.4519, 0.3640), (0.6381, 0.3589), (0.7162, 0.2191), (0.6263, 0.1249), (-0.2714, 0.3614)])
        left, right = (round_screws(p, around, 0.0095) for p in (round_rect(-0.2750, -0.3590, 0.0030, -0.1206, 0.007), rounded(away([(0.4532, 0.1285), (0.6585, 0.1270), (0.7080, 0.2170), (0.6330, 0.3595), (0.4532, 0.3595)]), 0.007, 5)))
        plate(k, FIXED, outline, 0.0024, up(-0.0022), PLATE, [left, right, well], edge=0.0007)
        sheet_of(k, left, [slot], INLAY, FIXED, -0.0004)
        sheet_of(k, right, (), INLAY, FIXED, -0.0004)
        for x, z in ((-0.2771, 0.1214), (-0.1423, 0.1243), (-0.2714, 0.3614), (-0.0886, 0.3633), (0.0916, 0.3647), (0.2710, 0.3646), (0.4519, 0.3640), (0.6381, 0.3589), (0.7162, 0.2191), (0.6263, 0.1249), *ears):
            screw(k, x, -z, 0.0002, 0.0042)
        # A groove for pens along the foot of the screen.
        with Frame((-0.2695, -0.0725, -0.0022)).within(turn=0.144).on(k) as g:
            plate(g, FIXED, round_rect(-0.084, -0.0110, 0.084, 0.0110, 0.003), 0.0010, up(0), BLUE, [round_rect(-0.080, -0.0080, 0.080, 0.0080, 0.004)], edge=0.0008)
            sheet_of(g, round_rect(-0.081, -0.0090, 0.081, 0.0090, 0.004), (), BLUE.but(colour="#4f86ab"), FIXED, 0.0002)
        block(k, SMALL, (-0.2430, -0.4100, -0.0680), (0.1050, 0.0500, 0.0920), BLACK, 0.0100)      # under its edge, in the older photograph
        indicators(k, fit)
        # A clip for papers.
        with Frame((0.1625, -0.1400, 0.0002)).on(k) as g:
            plate(g, SMALL, round_rect(-0.0520, -0.0130, 0.0520, 0.0190, 0.0015), 0.0012, up(0), STEEL.but(rough=0.22, metal=0.8), edge=0.0003)
            tube(g, SMALL, [(-0.0505, 0.0170, 0.0030), (0.0505, 0.0170, 0.0030)], 0.0024, CHROME, 10, 0)
            tube(g, SMALL, [(-0.0505, 0.0170, 0.0030), (-0.0510, 0, 0.0055), (-0.0490, -0.0120, 0.0048), (-0.0230, -0.0118, 0.0050), (-0.0120, -0.0040, 0.0060), (0, -0.0005, 0.0064), (0.0120, -0.0040, 0.0060), (0.0230, -0.0118, 0.0050), (0.0490, -0.0120, 0.0048), (0.0510, 0, 0.0055), (0.0505, 0.0170, 0.0030)], 0.0011, CHROME, 8, 3)
            for x in (-0.036, 0.036):
                lathe(g, SMALL, (x, 0.0040, 0.0012), (0, 0, 1), [(0.0044, 0), (0.0040, 0.0010), (0, 0.0014)], CHROME, 20)
            # The board's lip, under which a sheet is held.
            plate(g, SMALL, rounded([(-0.0170, -0.0115), (0.0170, -0.0115), (0.0100, -0.0200), (-0.0100, -0.0200)], 0.004, 3), 0.0008, up(0.0008), STEEL, edge=0.0002)
    a = np.array([(-0.47, EDGE), (DASH_END, EDGE), (DASH_END + 0.002, SHELF[1]), (2.55, SHELF[1])])
    fit.ledge(float(DESK.move((0, -0.021, EDGE))[1]), [(x, float(DESK.move((0, -0.021, z))[2])) for x, z in a])


WHITES, GREENS, YELLOWS, AMBER, LILAC = "#d6d9d6", "#0a8250", "#d9b41c", "#e29422", "#9ba5b6"
ROWS = [(0.0529, 0.0524, [WHITES] * 5 + [YELLOWS] * 3), (0.0537, 0.0920, [GREENS, WHITES, WHITES, GREENS, YELLOWS, LILAC, AMBER, YELLOWS])]


def indicators(k, fit):
    lens = lambda x, z, colour, glow=0.05: (cap(k, SMALL, (x, -z, -0.0004), 0.0105, 0.0016, Paint(colour, 0.34, 0, 0, glow), 30, 0.5),
                                            lathe(k, SMALL, (x, -z, -0.0006), (0, 0, 1), [(0.0120, 0), (0.0118, 0.0007), (0.0106, 0.0008)], RUBBER, 30))
    for x0, z, colours in ROWS:
        for i, colour in enumerate(colours):
            lens(x0 + i * 0.04055, z, colour)
    lens(0.3772, 0.0712, "#a92a24")
    lathe(k, SMALL, (0.0537, -0.0920, 0.0010), (0, 0, 1), [(0.0040, 0), (0.0036, 0.0006), (0, 0.0006)], BLACK, 20)
    fit.print(TOP, "sign-start", (0.0125, -0.0720, 0.0004), 0.1090, 0.0700)
    fit.print(TOP, "sign-lamps", (0.1950, -0.0722, 0.0018), 0.3120, 0.0670)
    # The key that takes possession of the cab, seen edge on.
    x, y = 0.4818, -0.0700
    lathe(k, SMALL, (x, y, -0.0006), (0, 0, 1), [(0.0278, 0), (0.0276, 0.0022), (0.0268, 0.0028), (0.0172, 0.0028)], WHITE.but(rough=0.4), 48)
    lathe(k, SMALL, (x, y, 0.0004), (0, 0, 1), [(0.0174, 0.0018), (0.0166, 0.0022), (0.0100, 0.0020), (0.0096, 0.0008), (0, 0.0008)], DULL, 36)
    lathe(k, SMALL, (x, y, 0.0008), (0, 0, 1), [(0.0074, 0), (0.0074, 0.0050), (0.0066, 0.0058), (0, 0.0058)], STEEL, 28)
    with Frame((x, y, 0.006), (0.05, 1, 0), (0, 0, 1)).on(k) as g:
        plate(g, SMALL, rounded([(-0.0045, 0), (0.0045, 0), (0.0045, 0.0060), (0.0100, 0.0120), (0.0100, 0.0250), (-0.0100, 0.0250), (-0.0100, 0.0120), (-0.0045, 0.0060)], 0.0030, 3), 0.0022, up(-0.0011), CHROME.but(rough=0.28), edge=0.0004, back=True)
    fit.print(TOP, "sign-key", (0.4827, -0.1040, 0.0004), 0.0450, 0.0175)
    # The switch that turns the mirrors.
    x, y = 0.5832, -0.0455
    plate(k, SMALL, round_rect(x - 0.0212, y - 0.0220, x + 0.0212, y + 0.0220, 0.0025), 0.0075, up(-0.0022), BLACK, edge=0.0016)
    lathe(k, SMALL, (x, y, 0.0050), (0, 0, 1), [(0.0165, 0), (0.0160, 0.0016), (0.0115, 0.0022), (0.0108, 0.0070), (0.0088, 0.0090), (0, 0.0084)], KNOB, 36)
    for t in np.arange(8) * math.pi / 4:
        block(k, SMALL, (x + 0.0098 * math.cos(t), y + 0.0098 * math.sin(t), 0.0120), (0.0024, 0.0024, 0.0050), KNOB, 0.0006)
    fit.print(TOP, "sign-mirrors", (0.5833, -0.0824, -0.0014), 0.0560, 0.0225)


def brake(kit, fit):
    """The brake by hand at the left, its lever let off as photographed."""
    with TOP.on(kit) as k:
        slot = round_rect(-0.0624, -0.3088, -0.0465, -0.1850, 0.004, 3)
        n = len(slot)
        rings = np.vstack([np.c_[slot, np.full(n, z)] for z in (-0.0004, -0.026)])
        k.add(SMALL, rings, [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)], DULL, crease=40)
        sheet_of(k, slot, (), RUBBER, SMALL, -0.0255)
        # Bristles close it.
        rng, hair = np.random.default_rng(5), [Paint(c, 0.95, 0, 0) for c in ("#6b4a2c", "#8a6238", "#57391f")]
        for side in (-1, 1):
            for y in np.arange(-0.3065, -0.1870, 0.0013):
                a, reach, h = rng.normal(0, 0.3), 0.0159 * rng.uniform(0.42, 0.62), rng.uniform(-0.0052, -0.0016)
                root, tip = np.array((-0.05445 + side * 0.00795, y, -0.0040)), np.array((-0.05445 + side * (0.00795 - reach), y + reach * a, h))
                w = np.array((0, 0.0008, 0))
                k.add(SMALL, [root - w, root + w, tip + w * 0.7, tip - w * 0.7], [(0, 1, 2, 3)[::side]], hair[rng.integers(3)])
        # More towards the Driver, red at the end.
        wide = lambda z: -0.0765 - 0.0161 * (z - 0.2030) / 0.1058
        for z0, z1, colour in ((0.2030, 0.2926, "#dfe1e2"), (0.2926, 0.3088, "#c0201c")):
            sheet_of(k, away([(wide(z1), z1), (-0.0765, z1), (-0.0765, z0), (wide(z0) - 1e-5, z0)]), (), Paint(colour, 0.4, 0, 0), SMALL, 0.0002)
        push_at = (-0.1140, -0.3255)
        lathe(k, SMALL, (*push_at, -0.0004), (0, 0, 1), [(0.0150, 0), (0.0148, 0.0135), (0.0138, 0.0150), (0.0120, 0.0150)], KNOB, 40)
        cap(k, SMALL, (*push_at, 0.0135), 0.0125, 0.0040, RED.but(colour="#d4503c"), 36, 0.5)
        push(k, -0.1849, -0.1483, None, 0.0055, 0.0165)
        cap(k, SMALL, (-0.1849, -0.1483, 0.0020), 0.0130, 0.0020, Paint("#7a4c08", 0.26, 0, 0), 36, 0.4)
        fit.print(TOP, "push-alert", (-0.1849, -0.1483, 0.0046), 0.0235, 0.0235, True)
        fit.print(TOP, "sign-alert", (-0.1845, -0.1785, 0.0002), 0.0530, 0.0190)
        fit.print(TOP, "sign-brake", (-0.0553, -0.3305, 0.0002), 0.0415, 0.0175)
        # Seen in the older photograph only, for the seat hides them in the other.
        turner(k, -0.2035, -0.3225, KNOB, 0.5)
        fit.print(TOP, "sign-turner", (-0.2005, -0.3470, 0.0002), 0.0400, 0.0165)
        x, y = -0.3930, -0.1870
        lathe(k, SMALL, (x, y, -0.0022), (0, 0, 1), [(0.0350, 0), (0.0350, 0.0018), (0.0340, 0.0026), (0.0170, 0.0026)], CHROME.but(rough=0.24), 48)
        lathe(k, SMALL, (x, y, 0.0004), (0, 0, 1), [(0.0165, 0), (0.0152, 0.0095), (0.0062, 0.0105), (0.0062, 0.0210)], RUBBER, 32)
        lathe(k, SMALL, (x, y, 0), (0, 0, 1), [(0.0062, 0.0205), (0.0125, 0.0225), (0.0200, 0.0278), (0.0215, 0.0312), (0.0188, 0.0355), (0.0120, 0.0388), (0, 0.0400)], RED.but(rough=0.24), 44, crease=50)
        fit.print(TOP, "sign-stop", (-0.3780, -0.2340, -0.0018), 0.0440, 0.0180)
    # The lever's own frame leans away from the Driver.
    foot, knob = DESK.move((-0.0545, -0.020, 0.2140)), DESK.move((-0.0507, 0.0646, 0.1502))
    knob = foot + (knob - foot) * 1.0
    with Frame(foot, (1, 0, 0), knob - foot).on(kit) as k:
        long = float(np.linalg.norm(knob - foot))
        block(k, SMALL, (0, long / 2, 0), (0.0125, long, 0.0055), CHROME, 0.0016)
        ball(k, SMALL, (0, long, 0), 0.0208, GLOSS, 36)
        ball(k, SMALL, (0.0195, long + 0.0085, 0), 0.0122, GLOSS, 24)
    fit.rod(tuple(map(float, foot)), tuple(map(float, knob)), 0.0065)
    fit.rod(tuple(map(float, knob)), tuple(map(float, knob + (0, 0.004, 0))), 0.0200)


def turner(k, x, y, paint, turn, ring=SATIN, blade=(0.0048, 0.0250, 0.0190), z=-0.0004):
    """A switch with an upright blade to turn it by, its end a point."""
    lathe(k, SMALL, (x, y, z), (0, 0, 1), [(0.0168, 0), (0.0166, 0.0024), (0.0150, 0.0040), (0.0128, 0.0042), (0.0126, 0.0036)], ring, 40, crease=40)
    lathe(k, SMALL, (x, y, z), (0, 0, 1), [(0.0127, 0.0034), (0.0122, 0.0046), (0, 0.0050)], paint, 32)
    w, long, high = blade
    with Frame((x, y, z + 0.0045)).within(turn=turn).on(k) as g:
        s = np.array([(-w / 2, -long * 0.45), (w / 2, -long * 0.45), (w / 2 * 1.1, long * 0.1), (w * 0.12, long * 0.62), (-w * 0.12, long * 0.62), (-w / 2 * 1.1, long * 0.1)])
        lo, hi = np.c_[s * (1.12, 1), np.zeros(6)], np.c_[s * (0.8, 0.94), np.full(6, high)]
        k_ = np.vstack([lo, hi])
        g.add(SMALL, k_, [(i, (i + 1) % 6, 6 + (i + 1) % 6, 6 + i) for i in range(6)] + [(6, 7, 8, 9), (6, 9, 10, 11)], paint, crease=30)


# The drum beside the lever: its axis across the desk, and its bands by degrees from upright, towards the Driver.
DRUM, BANDS = (-0.0814, 0.2077, 0.1172), [(-42, -4.6, "#a9d0bd"), (-4.6, 7.7, "#e6e7ea"), (7.7, 10.3, "#ece7c4"), (10.3, 18.3, "#eeb468"), (18.3, 26.2, "#de5a1e"), (26.2, 33.6, "#c4481c"), (33.6, 42.0, "#a02226")]
SHROUD = (-0.0420, 0.2000, 0.1000)
AT_NOUGHT = -9.2                                           # how the handle stands beside the 0, in both photographs


def arc(k, mesh, wheel, x0, x1, a, b, paint, step=3.0):
    y, z, r = wheel
    t = np.radians(np.linspace(a, b, max(2, math.ceil((b - a) / step) + 1)))
    p = np.array([[(x, y + r * math.cos(u), z + r * math.sin(u)) for x in (x0, x1)] for u in t])
    n = np.array([[(0, math.cos(u), math.sin(u))] * 2 for u in t])
    grid(k, mesh, p, paint, normals=n, out=(0, 1, 0.01))


def cheek(k, mesh, wheel, x, reach, paint, out):
    y, z, r = wheel
    t = np.radians(np.linspace(-reach, reach, 30))
    rim = [(x, y + r * math.cos(u), z + r * math.sin(u)) for u in t]
    k.add(mesh, rim, [(0, i, i + 1)[::out] for i in range(1, len(rim) - 1)], paint)


def controller(kit, fit):
    dark, side = Paint("#0c0d0f", 0.34, 0, 0), Paint("#8e8d8c", 0.36, 0.2, 0.05)
    with TOP.on(kit) as k:
        frame = round_rect(0.3262, -0.2975, 0.4380, -0.1215, 0.006)
        slots = [round_rect(0.3355, -0.2885, 0.3730, -0.1290, 0.0008, 2), round_rect(0.3805, -0.2885, 0.4160, -0.1290, 0.0008, 2)]
        plate(k, FIXED, frame, 0.0060, up(-0.0004), PLATE.but(rough=0.30), slots, edge=0.0014)
        sheet_of(k, round_rect(0.327, -0.2965, 0.437, -0.1225, 0.005), (), RUBBER, FIXED, -0.004)
    with DESK.on(kit) as k:
        for a, b, colour in BANDS:
            arc(k, SMALL, DRUM, 0.3385, 0.3715, a, b, Paint(colour, 0.34, 0, 0, 0.03))
        cheek(k, SMALL, DRUM, 0.3715, 43, dark, 1)
        cheek(k, SMALL, DRUM, 0.3385, 43, dark, -1)
        arc(k, SMALL, SHROUD, 0.3830, 0.4135, -64, 64, dark)
        cheek(k, SMALL, SHROUD, 0.4135, 64, side, 1)
        cheek(k, SMALL, SHROUD, 0.3830, 64, side, -1)
        arc(k, SMALL, (*SHROUD[:2], SHROUD[2] + 0.0003), 0.3945, 0.4025, -54, 54, RUBBER)
    for name, a, w, h in (("sign-nought", -1.5, 0.0080, 0.0060), ("sign-braking", 13.9, 0.0270, 0.0070), ("sign-emergency", 37.2, 0.0290, 0.0070)):
        t, (y, z, r) = math.radians(a), DRUM
        at = DESK.move((0.3550, y + (r + 0.0006) * math.cos(t), z + (r + 0.0006) * math.sin(t)))
        fit.print(Frame(at, (1, 0, 0), DESK.turn((0, math.sin(t), -math.cos(t)))), name, (0, 0, 0), w, h)
    lever = Kit()
    turned = [(0.0150, 0.1240), (0.0146, 0.1420), (0.0140, 0.1650), (0.0136, 0.1858), (0.0131, 0.1872), (0.0136, 0.1886), (0.0136, 0.1918), (0.0131, 0.1932), (0.0136, 0.1946), (0.0137, 0.2030), (0.0148, 0.2085), (0.0186, 0.2135), (0.0207, 0.2185), (0.0205, 0.2235), (0.0178, 0.2288), (0.0110, 0.2325), (0, 0.2338)]
    lathe(lever, "lever", (0, 0, 0), (0, 1, 0), turned, GLOSS.but(rough=0.2), 44, crease=50)
    # Hands have worn the black off under its knob, in 2025.
    n, rng = 88, np.random.default_rng(11)
    turns, thick = np.arange(n) * 2 * math.pi / n, lambda h: np.interp(h, [0.142, 0.165, 0.1858], [0.0146, 0.0140, 0.0136]) + 0.00025
    low = 0.1720 + 0.0080 * (np.sin(2 * turns + 0.6) + 0.6 * np.sin(5 * turns + 2)) + rng.normal(0, 0.0011, n)
    rows = np.array([[(thick(h) * math.cos(t), h, thick(h) * math.sin(t)) for t, h in zip(turns, low + (0.1935 - low) * part)] for part in np.linspace(0, 1, 7)])
    lever.add("lever", rows.reshape(-1, 3), [(q * n + i, (q + 1) * n + i, (q + 1) * n + (i + 1) % n, q * n + (i + 1) % n) for q in range(6) for i in range(n)], Paint("#8f8a86", 0.42, 0.04, 0), crease=60)
    fit.moving["lever-controller"] = (lever, Frame(DESK.move((0.3985, DRUM[0], 0.2037)), DESK.turn((1, 0, 0)), DESK.turn((0, 1, 0))))
    fit.rod((0, 0.124, 0), (0, 0.222, 0), 0.0150, "lever-controller")


def switches(kit, fit):
    """Right of the lever: which way to run, lights, wipers, pantograph, and the buttons that couple."""
    with TOP.on(kit) as k:
        # The reverser: a cone with three hollows for the fingers.
        x, y = 0.5020, -0.2030
        lathe(k, SMALL, (x, y, -0.0004), (0, 0, 1), [(0.0420, 0), (0.0420, 0.0050), (0.0408, 0.0076), (0.0385, 0.0086), (0, 0.0086)], GREY, 64)
        far, round_ = 0.0850, 0.0610                        # each hollow is a round of that radius about an upright so far out
        rows = []
        for h, r in ((0.0084, 0.0380), (0.0125, 0.0380), (0.0168, 0.0380), (0.0176, 0.0374), (0.0200, 0.0341), (0.0225, 0.0307), (0.0250, 0.0273), (0.0272, 0.0243), (0.0282, 0.0228), (0.0287, 0.0216)):
            half, row = math.acos(min(1, (r * r + far * far - round_ ** 2) / (2 * r * far))), []
            for a in np.radians((-127, -7, 113)):
                for t in np.linspace(-half, half, 17):
                    row.append((far * math.cos(t) - math.sqrt(max(0, round_ ** 2 - (far * math.sin(t)) ** 2)) if half > 1e-6 else r, a + t))
                row += [(r, t) for t in np.linspace(a + half, a + 2 * math.pi / 3 - half, 13)[1:-1]]
            rows.append([(x + q * math.cos(t), y + q * math.sin(t), h) for q, t in row])
        rows = np.array(rows)
        m, n = rows.shape[:2]
        k.add(SMALL, rows.reshape(-1, 3), [(q * n + i, q * n + (i + 1) % n, (q + 1) * n + (i + 1) % n, (q + 1) * n + i) for q in range(m - 1) for i in range(n)], GREY, crease=30)
        k.add(SMALL, rows[-1], [(0, i, i + 1) for i in range(1, n - 1)], GREY)
        silver = CHROME.but(colour="#a5a6aa", rough=0.28)
        turner(k, 0.6132, -0.1691, KNOB, 0.02)
        turner(k, 0.6435, -0.2191, KNOB, -0.12, silver)
        turner(k, 0.5695, -0.2632, KNOB, 0.0, silver, (0.0036, 0.0270, 0.0210))
        push(k, 0.5309, -0.3235, Paint("#e3bfa6", 0.28, 0, 0, 0.12), 0.0046, 0.0170, silver.but(colour="#77767a"))
        push(k, 0.6100, -0.3222, Paint("#c3d3d2", 0.28, 0, 0, 0.05), 0.0046, 0.0170, silver)
    for name, x, z, w, h in (("forward", 0.4690, 0.1430, 0.0300, 0.0160), ("back", 0.4700, 0.2660, 0.0300, 0.0160), ("pantograph", 0.5695, 0.2790, 0.0740, 0.0620), ("wiper", 0.5985, 0.2005, 0.0200, 0.0160),
                             ("washer", 0.6300, 0.2510, 0.0200, 0.0160), ("couple", 0.5315, 0.3488, 0.0230, 0.0140), ("uncouple", 0.6100, 0.3480, 0.0300, 0.0140)):
        fit.print(TOP, f"sign-{name}", (x, -z, 0.0002), w, h)


def monitor(kit, fit):
    """The screen of the cameras on the doors, a flat box on a rail; dark as photographed."""
    w, h, deep, turn = 0.2145, 0.2197, 0.0550, math.radians(-62.6)
    m = Frame(DESK.move((0.7820, 0.2555, -0.0680)), DESK.turn((math.cos(turn), 0, -math.sin(turn))), (0, 1, 0)).within(tilt=-0.0)
    case, inner = Paint("#5d6066", 0.38, 0, 0), round_rect(0.0135, 0.0600, 0.1960, 0.1900, 0.004)
    with m.on(kit) as k:
        plate(k, FIXED, round_rect(0, 0, w, h, 0.004), deep, up(-deep), case, [round_rect(0.0098, 0.0565, 0.2000, 0.1935, 0.005)], edge=0.0030, back=True)
        # The rim falls in to the glass.
        a, b = round_rect(0.0068, 0.0535, 0.2030, 0.1965, 0.007), inner
        rings = np.vstack([np.c_[a, np.full(len(a), 0.0)], np.c_[b, np.full(len(b), -0.0105)]])
        n = len(a)
        k.add(FIXED, rings, [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)], case.but(rough=0.28), crease=30)
        sheet_of(k, grown(inner, 0.001), (), GLOSS.but(colour="#0c0d10", rough=0.12), FIXED, -0.0100)
        k.add("glass", [(x, y, -0.0092) for x, y in ((0.0135, 0.0600), (0.1960, 0.0600), (0.1960, 0.1900), (0.0135, 0.1900))], [(0, 1, 2, 3)], SATIN)
        block(k, FIXED, (w / 2 + 0.002, -0.0115, 0.0060), (w + 0.012, 0.0215, 0.0240), BLUE, 0.0065)
        block(k, SMALL, (w / 2 + 0.002, -0.0135, -0.0560), (w + 0.006, 0.0165, 0.1200), case.but(colour="#3f4348"), 0.003)
        tube(k, SMALL, [(w - 0.02, 0.055, -deep), (w - 0.005, 0.052, -deep - 0.035), (w + 0.004, 0.030, -deep - 0.045), (w - 0.004, 0.006, -deep - 0.030), (w - 0.03, -0.004, -deep - 0.010)], 0.0042, RUBBER, 10, 6)
    fit.screen(m, 0, 0, w, h, -0.02)


def microphone(kit, fit):
    f = facet("main")
    with f.on(kit) as k:
        plate(k, SMALL, round_rect(0.6130, 0.1835, 0.6320, 0.2220, 0.0035), 0.0030, up(-0.003), BLACK.but(rough=0.3), edge=0.0010)
        for y in (0.2164, 0.1882):
            screw(k, 0.6226, y, 0, 0.0038)
        lathe(k, SMALL, (0.6245, 0.2020, 0), (0, 0, 1), [(0.0082, 0), (0.0080, 0.0080), (0.0062, 0.0120), (0, 0.0120)], BLACK, 24)
    # A Unit's own neck, bent by hand: as it was in 2025.
    path = [f.move((0.6245, 0.2020, 0.008)), *(DESK.move(p) for p in ((0.604, 0.176, -0.079), (0.581, 0.182, -0.078), (0.566, 0.201, -0.077), (0.559, 0.229, -0.077), (0.551, 0.255, -0.077)))]
    neck = smooth_path(path, 7)
    tube(kit, SMALL, neck, 0.0050, Paint("#1a1b1d", 0.34, 0.5, 0), 12, 0)
    tip = DESK.move((0.534, 0.300, -0.077))
    lathe(kit, SMALL, path[-1], tip - path[-1], [(0.0052, 0), (0.0098, 0.0030), (0.0100, 0.0180), (0.0090, 0.0188), (0.0090, 0.0205), (0.0116, 0.0220), (0.0118, 0.0430), (0.0104, 0.0478), (0, 0.0484)], RUBBER, 28)
    fit.rod(tuple(map(float, path[2])), tuple(map(float, tip)), 0.0075)


# ── The room, level and square to the car ──────────────────────────────────
MIDDLE, LEFT, RIGHT, REAR, ROOF, GROUND = 1.04, -0.47, 2.55, 1.58, 1.30, -0.75
SILL, HEAD = 0.081, 0.851                                  # clear glass of the windscreen, off the outside
other = lambda x: 2 * MIDDLE - x                           # the right-hand half, taken as the mirror of the left
GLAZED = lambda x: -0.394 - 0.157 * (min(x, other(x)) + 0.028)
LINING = 0.040                                             # the lining stands before the glass
# The left-hand corner in plan: the wall turns in, a recess with the cords of the blind, a post that faces the Driver a little.
CORNER = [(LEFT, -0.022), (-0.4285, -0.1026), (-0.4500, -0.1080), (-0.4500, -0.2360), (-0.4108, -0.2431), (-0.3718, -0.2623), (-0.0626, -0.3567)]


def wall(kit, fit, a, b, holes=(), y0=GROUND, y1=ROOF, paint=WALL, seal=0.027, set_back=LINING, clear=0.0, mesh=FAR, door=None):
    """A wall from one plan point to another, seen from the side where that runs to the right; `holes` are the openings in its lining, (from, to, foot, head, corner).
    `seal`: how far the black edge of the glass reaches into them."""
    (x0, z0), (x1, z1) = a, b
    long = math.hypot(x1 - x0, z1 - z0)
    f = Frame((x0, 0, z0), (x1 - x0, 0, z1 - z0), (0, 1, 0))
    outlines = [round_rect(s0, low, s1, top, r, 6) for s0, s1, low, top, r in holes]
    with f.on(kit) as k:
        if holes:
            plate(k, mesh, [(0, y0), (long, y0), (long, y1), (0, y1)], set_back, up(-set_back), paint, outlines, edge=0.006)
        else:
            sheet_of(k, [(0, y0), (long, y0), (long, y1), (0, y1)], (), paint, mesh, 0)
        for h, o in zip(holes, outlines):
            plate(k, mesh, grown(o, 0.004), 0.010, up(-set_back - 0.006), RUBBER.but(rough=0.6), [grown(o, -seal)], edge=0.003, back=True)
            s0, s1, low, top, r = h
            fit.window(f, s0 + seal, low + seal, s1 - seal, top - seal, max(0.004, r - seal * 0.4), -set_back)
    return f


def room(kit, fit):
    front(kit, fit)
    # Side walls: a window beside the Driver and a sliding one behind it.
    side = [(0.0350, 0.7300, 0.0440, 0.8200, 0.075), (0.7700, 1.0950, 0.0440, 0.8200, 0.040)]
    from_rear = [(REAR - b, REAR - a, low, top, r) for a, b, low, top, r in side]
    from_front = [(a + 0.034, b + 0.034, low, top, r) for a, b, low, top, r in side]
    for f in (wall(kit, fit, (LEFT, REAR), (LEFT, -0.034), from_rear, seal=0.020), wall(kit, fit, (RIGHT, -0.034), (RIGHT, REAR), from_front, seal=0.020)):
        with f.on(kit) as k:
            for s0, s1, low, top, r in (from_rear if f.at[0] < 0 else from_front):
                if s1 - s0 < 0.4:                          # its two panes, and a catch
                    block(k, SMALL, ((s0 + s1) / 2, 0.42, -0.034), (s1 - s0 - 0.03, 0.022, 0.012), BLACK, 0.003)
                    block(k, SMALL, ((s0 + s1) / 2, 0.442, -0.026), (0.05, 0.016, 0.010), BLACK, 0.003)
                else:
                    blind(k, s0, s1, top + 0.045, 0.030)
            for y in (-0.10, 0.93):
                bar(k, FAR, (0.02, y, 0.001), (REAR - 0.0, y, 0.001), 0.012, 0.004, TRIM, 0.0015)
    corners = [CORNER, [(other(x), z) for x, z in CORNER[::-1]]]
    for plan in corners:
        for a, b in zip(plan[:-1], plan[1:]):
            wall(kit, fit, a, b, paint=POST if min(a[1], b[1]) < -0.2 else WALL if max(a[1], b[1]) > -0.05 else TRIM, mesh=MID if a[0] < MIDDLE else FAR)
    back(kit, fit)
    ceiling(kit)
    below(kit)
    seat(kit)


def blind(k, s0, s1, y, out):
    """Rolled up over its window: a tube in two brackets, a hand's breadth of cloth, a bar to pull it by."""
    lathe(k, SMALL, (s0 + 0.012, y, out), (1, 0, 0), [(0, 0), (0.019, 0), (0.021, 0.002), (0.021, s1 - s0 - 0.026), (0.019, s1 - s0 - 0.024), (0, s1 - s0 - 0.024)], Paint("#7d8c99", 0.8, 0, 0), 20)
    for s in (s0 + 0.008, s1 - 0.008):
        block(k, SMALL, (s, y + 0.004, out * 0.6), (0.005, 0.050, out * 1.6), BLACK, 0.002)
    sheet_of(k, round_rect(s0 + 0.02, y - 0.062, s1 - 0.02, y, 0), (), Paint("#7d8c99", 0.9, 0, 0), FAR, out - 0.020)
    bar(k, SMALL, (s0 + 0.018, y - 0.066, out - 0.020), (s1 - 0.018, y - 0.066, out - 0.020), 0.012, 0.009, BLACK, 0.003)


def front(kit, fit):
    """Three panes in one bow, lined, with round posts between."""
    lined = lambda x: GLAZED(x) + LINING
    a, b, c, d = CORNER[-1][0], 0.715, 0.8375, 1.1850
    slant = math.hypot(1, 0.157)
    left = [(0.0, (0.6120 - a) * slant, SILL - 0.027, HEAD + 0.027, 0.065)]
    z = lined(b)
    fronts = [((a, lined(a)), (b, z), left), ((b, z), (other(b), z), [(c - b, d - b, SILL - 0.027, HEAD - 0.022, 0.065)]),
              ((other(b), z), (other(a), lined(a)), [((other(b) - other(a)) * -slant - left[0][1], (other(a) - other(b)) * slant, SILL - 0.027, HEAD + 0.027, 0.065)])]
    for p, q, holes in fronts:
        s0, s1, low, top, r = holes[0]
        holes = [(s0 + 0.0008 if s0 == 0 else s0, s1 - 0.0008 if s0 else s1, low, top, r)]
        f = wall(kit, fit, p, q, holes, paint=POST, mesh=MID)
        with f.on(kit) as k:
            blind(k, *holes[0][:2], top + 0.050, 0.034)
    # Posts between the panes, round at their corners.
    for x0, x1 in ((0.6170, 0.8020), (other(0.8950), other(0.6170))):
        o = round_rect(x0, -0.5, x1, z + 0.034, 0.030, 6)
        rim = [p for p in o if p[1] > z - 0.02]
        rim = sorted(rim, key=lambda p: (p[0], p[1] if p[0] < (x0 + x1) / 2 else -p[1]))
        rim = [(x0, z - 0.03), *rim, (x1, z - 0.03)]
        grid(kit, MID, np.array([[(x, y, q) for x, q in rim] for y in (-0.05, 0.2, 0.55, ROOF)]), POST, out=(0, 0, 1), crease=50)
    # Wipers hang from the head of the screen, their blades beside the posts.
    for sign, x0 in ((1, 0), (-1, 2 * MIDDLE)):
        at = lambda x, y, out=0.03: (x0 + sign * x, y, GLAZED(x) - out)
        for off in (-0.03, 0.03):
            tube(kit, "beyond", [at(0.250 + off, 0.905, 0.045), at(0.12 + off * 0.8, 0.700, 0.055), at(-0.005 + off * 0.5, 0.520, 0.036)], 0.0052, BLACK, 6, 3)
        tube(kit, "beyond", [at(0.014, y, 0.014) for y in np.linspace(0.20, 0.84, 6)], 0.0060, RUBBER, 6, 0)
        tube(kit, "beyond", [at(0.014, 0.28, 0.020), at(0.014, 0.40, 0.032), at(0.014, 0.52, 0.036), at(0.014, 0.64, 0.032), at(0.014, 0.76, 0.020)], 0.0048, BLACK, 6, 3)
        fit.rod(at(0.014, 0.20, 0.014), at(0.014, 0.84, 0.014), 0.007)
    # A notice on the post, and the cords of the blind in the corner.
    (ax, az), (bx, bz) = CORNER[-2], CORNER[-1]
    post = Frame((ax, 0, az), (bx - ax, 0, bz - az), (0, 1, 0))
    fit.print(post, "notice", (*NOTICE[:2], 0.0012), *NOTICE[2:4], turn=NOTICE[4])
    for x, z_, y in ((-0.436, -0.150, 0.40), (-0.434, -0.178, 0.345)):
        tube(kit, SMALL, [(x, 0.92, z_), (x + 0.004, 0.65, z_), (x - 0.002, y, z_)], 0.0019, RUBBER, 6, 4)
        lathe(kit, SMALL, (x - 0.002, y - 0.030, z_), (0, 1, 0), [(0, 0), (0.0068, 0.001), (0.0072, 0.010), (0.0046, 0.026), (0.0026, 0.031)], RUBBER, 16)


NOTICE = (0.1770, 0.5755, 0.2015, 0.1110, 0.0)                # seen in 2025: its middle along the post and up, width, height, turn


def back(kit, fit):
    """A plain wall with the door to the saloon."""
    f = Frame((RIGHT, 0, REAR), (-1, 0, 0), (0, 1, 0))
    with f.on(kit) as k:
        long, mid = RIGHT - LEFT, RIGHT - MIDDLE
        leaf = round_rect(mid - 0.34, GROUND + 0.02, mid + 0.34, 1.17, 0.03, 4)
        plate(k, FAR, [(0, GROUND), (long, GROUND), (long, ROOF), (0, ROOF)], 0.03, up(-0.03), WALL, [leaf], edge=0.005)
        plate(k, FAR, grown(leaf, -0.006), 0.012, up(-0.026), WALL.but(colour="#8ba3b5"), edge=0.004)
        sheet_of(k, grown(leaf, 0.002), (), RUBBER, FAR, -0.024)
        plate(k, FAR, round_rect(mid - 0.21, 0.28, mid + 0.21, 0.96, 0.05), 0.004, up(-0.015), RUBBER, edge=0.0015)
        sheet_of(k, round_rect(mid - 0.19, 0.30, mid + 0.19, 0.94, 0.04), (), GLOSS, FAR, -0.0105)
        block(k, SMALL, (mid - 0.27, 0.06, -0.011), (0.040, 0.15, 0.008), STEEL, 0.003)
        sweep(k, SMALL, [(mid - 0.27, 0.085, -0.008), (mid - 0.27, 0.085, 0.034), (mid - 0.25, 0.085, 0.044), (mid - 0.16, 0.083, 0.044)], [(0.018, 0.018), (0.016, 0.016), (0.018, 0.013), (0.020, 0.012)], (0, 1, 0), STEEL, 0.4)


def ceiling(kit):
    with Frame((0, ROOF, 0), (1, 0, 0), (0, 0, 1)).on(kit) as k:      # x right, y back, z down
        lamp, vent = round_rect(-0.02, 0.30, 0.48, 0.46, 0.03), round_rect(1.24, 0.24, 1.64, 0.48, 0.02)
        plate(k, FAR, [(LEFT, -0.52), (RIGHT, -0.52), (RIGHT, REAR), (LEFT, REAR)], 0.02, up(-0.02), CEILING, [lamp, vent], edge=0.002)
        for o in (lamp, vent):
            plate(k, FAR, grown(o, 0.012), 0.004, up(0), FRAME, [grown(o, -0.005)], edge=0.0015)
        sheet_of(k, lamp, (), WHITE.but(rough=0.4), FAR, -0.006)
        sheet_of(k, vent, (), RUBBER, FAR, -0.018)
        for y in np.arange(0.255, 0.48, 0.022):
            with Frame((1.44, y, -0.006)).within(tilt=0.6).on(k) as t:
                block(t, FAR, (0, 0, 0), (0.395, 0.016, 0.0016), FRAME, 0.0004)
        for y in (0.62, 1.10):
            block(k, FAR, (MIDDLE, y, 0.0004), (RIGHT - LEFT, 0.004, 0.0008), UNDER.but(colour="#7c8487"), 0.0001)


def below(kit):
    """What the desk stands on: a footwell, a cupboard at its right with a black pull, a shelf under the right-hand panes."""
    sheet4(kit, (LEFT - 0.05, GROUND, -0.55), (RIGHT + 0.05, GROUND, -0.55), (LEFT - 0.05, GROUND, REAR), (RIGHT + 0.05, GROUND, REAR), FLOOR, FAR)
    box(kit, MID, LEFT, DASH_END, GROUND, -0.10, 0.10, 0.13, UNDER, 0.003)
    box(kit, MID, LEFT, -0.33, GROUND, -0.108, 0.13, 0.33, UNDER, 0.010)
    box(kit, MID, 0.72, DASH_END - 0.002, GROUND, -0.108, 0.10, 0.345, UNDER, 0.010)
    box(kit, MID, DASH_END - 0.004, DASH_END, -0.115, -0.018, 0.10, EDGE - 0.022, BLUE, 0.001)
    with Frame((0, 0, 0.345)).on(kit) as k:
        plate(k, MID, round_rect(0.745, -0.71, 1.035, -0.15, 0.012), 0.004, up(0), UNDER.but(colour="#3c86b4"), edge=0.0015)
        block(k, SMALL, (0.795, -0.30, 0.007), (0.034, 0.120, 0.010), BLACK, 0.004)
        block(k, SMALL, (0.795, -0.30, 0.0122), (0.020, 0.100, 0.001), RUBBER, 0.0003)
        for x, y in ((0.765, -0.69), (1.015, -0.69), (0.765, -0.17), (1.015, -0.17)):
            screw(k, x, y, 0.004, 0.004)
    with Frame((0.16, GROUND + 0.05, 0.27), (1, 0, 0), (0, 0.42, -1)).on(kit) as k:      # a rest for the feet
        block(k, MID, (0, 0, 0), (0.70, 0.26, 0.012), DULL, 0.003)
        for y in np.arange(-0.115, 0.12, 0.014):
            block(k, MID, (0, y, 0.0072), (0.68, 0.006, 0.0028), DULL.but(grime=0.3), 0.001)
    box(kit, FAR, 0.55, RIGHT + 0.02, GROUND, SHELF[0], -0.60, SHELF[1], WALL, 0.010)


def seat(kit):
    """A high back of dark ribbed cloth with a black arm rest is in the photograph, turned aside; where it stands is ASSUMED."""
    x, dark = EYE[0], Paint("#17181a", 0.5, 0, 0.1)

    def cushion(size, frame, bulge, r=0.05):
        o = round_rect(-size[0] / 2, -size[1] / 2, size[0] / 2, size[1] / 2, r, 6)
        rows, n = [np.c_[grown(o, -0.045 * (1 - math.cos(t))), np.full(len(o), bulge * math.sin(t))] for t in np.linspace(0, math.pi / 2, 7)], len(o)
        with frame.on(kit) as k:
            k.add(CLOTH, np.vstack(rows), [(i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j) for i in range(6) for j in range(n)] + [(6 * n, 6 * n + j, 6 * n + j + 1) for j in range(1, n - 1)], SEAT, crease=60)
            k.add(SMALL, np.vstack([np.c_[o, np.zeros(n)], np.c_[grown(o, -0.01), np.full(n, -0.05)]]), [((j + 1) % n, j, n + j, n + (j + 1) % n) for j in range(n)] + [(n, n + j + 1, n + j) for j in range(1, n - 1)], dark, crease=60)
    cushion((0.48, 0.44), Frame((x, -0.33, 0.80), (1, 0, 0), (0, 0.06, -1)), 0.055)
    cushion((0.46, 0.62), Frame((x, 0.08, 1.115), (1, 0, 0), (0, 1, 0.14)), 0.05, 0.09)
    box(kit, MID, x - 0.10, x + 0.10, GROUND, -0.39, 0.74, 0.94, dark, 0.02)
    box(kit, MID, x - 0.24, x + 0.24, GROUND, GROUND + 0.02, 0.62, 1.08, dark, 0.006)
    for side in (-1, 1):
        sweep(kit, SMALL, [(x + side * 0.275, -0.130, 1.11), (x + side * 0.275, -0.120, 1.00), (x + side * 0.275, -0.115, 0.84), (x + side * 0.275, -0.125, 0.74)], [(0.046, 0.034), (0.052, 0.040), (0.052, 0.036), (0.046, 0.026)], (1, 0, 0), dark, 0.4)


def make():
    kit, fit = Kit(), Fittings()
    desk(kit, fit)
    room(kit, fit)
    return kit, fit
