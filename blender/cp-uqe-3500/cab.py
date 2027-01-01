"""The driving cab of the UQE 3500, in the desk's own metres: x right and z towards the Driver from the near left corner of the
traction lever's plate, y up from the desktop.

MEASURED off one photograph, trainlogistic.com's "Mesa de Condução" of the series (T. Henriques & C. Amendoeira), whose camera was
solved from the desktop and four facets of the desk: dials and fittings fall within 2 mm of it, median, lever heights within 10 mm.
ESTIMATED: the seat's place, the monitor above its cut-off top edge, the desk's right arm, what the telephone hides, and all that is
behind the photographer: ceiling, doors, back wall, floor. The walls follow the windows seen from outside.
What cannot be read in the photograph is left blank. A cap, a jacket, papers and a mobile telephone in it are left out.
"""
import math

import numpy as np

from lib.cab import *  # noqa: F403
from lib.cab import FIXED, SMALL, _turns
from lib.kit import Kit, Paint, box, cut, grid, grown, lathe, plate, rod, round_rect, rounded, smooth_path, tube

FAR = "far"                                                # walls and what else is seen without needing to be fine
CLOTH = "cloth"
DESK, WORN = Paint("#69716f", 0.38, 0, 0), Paint("#69716f", 0.38, 0, 0.62)
PANEL = Paint("#585e67", 0.46, 0, 0)
HOOD = Paint("#6b7376", 0.44, 0, 0)
UNDER = Paint("#3c4043", 0.7, 0, 0)
WALL, TRIM = Paint("#939c9e", 0.5, 0, 0), Paint("#747d80", 0.5, 0, 0.05)
CEILING, FLOOR = Paint("#b4b6b0", 0.8, 0, 0), Paint("#6d7570", 0.62, 0, 0.12)
FACE = Paint("#0b0c0e", 0.5, 0, 0)
KNOB = BLACK.but(metal=0.1)                                # as the black of the desk, and shines as the rims do: the game goes by the metal in it
ALLOY, RIM = Paint("#c0c3c1", 0.25, 0.92, 0), Paint("#b2b5b4", 0.30, 0.85, 0.66)
TRAY = Paint("#b9bbb3", 0.4, 0.15, 0.1)
BEZEL = Paint("#8b9195", 0.45, 0, 0)
YELLOW, RED, GREEN, BLUE = Paint("#d8b32a", 0.42, 0, 0, 0.32), Paint("#c22a22", 0.42, 0, 0, 0.3), Paint("#3fae48", 0.42, 0, 0, 0.25), Paint("#2b56c4", 0.42, 0, 0, 0.3)
HAND = Paint("#eeece2", 0.6, 0, 0, 0.25)
CLOTH_PAINT = Paint("#8c8c88", 0.95, 0, 0)

EYE = (-0.165, 0.56, 0.45)
FACETS = {                                                 # turn about the upright, lean back from it, and where they stand
    "gauges": (-64.5, 28.6, (-0.78, 0, -0.0947)), "display": (-42.8, 30.2, (-0.6, 0, -0.2881)),
    "main": (-1.6, 33.2, (-0.14, 0.008, -0.388)), "radio": (42.4, 29.2, (0.23, 0.004, -0.3281)),
}
TOP = 0.265                                                # up a facet's slope, into the hood
LIP = [(-0.93, -0.02), (-0.905, -0.08), (-0.893, -0.155), (-0.848, -0.229), (-0.715, -0.338), (-0.551, -0.445), (-0.42, -0.475), (-0.312, -0.488), (-0.203, -0.489), (-0.094, -0.48), (0.011, -0.463), (0.112, -0.439),
       (0.174, -0.421), (0.246, -0.391), (0.286, -0.371), (0.343, -0.327), (0.387, -0.288), (0.428, -0.24), (0.461, -0.197), (0.5, -0.13), (0.535, -0.03), (0.555, 0.1), (0.565, 0.24)]
DESK_EDGE = [(-1.12, 0.36), (-0.7, 0.36), (-0.655, 0.2), (-0.53, 0.105), (-0.38, 0.088), (0.12, 0.1), (0.235, 0.105), (0.29, 0.155), (0.32, 0.26)]
FILTERS = ["#76605a", "#785c58", "#c08a70", "#a9bdb9", "#5b8659", "#a3a43f", "#c9b983", "#cbb9a6", "#5a80a2", "#bfa23c", "#c8b290", "#b1c493", "#95473f", "#c9a565", "#b2c6a4", "#aebf90"]
LAMPS = {5: "lamp-vigilance", 13: "lamp-open", 14: "lamp-shut"}   # those of the sixteen that can be told (cp-uqe-3500-faces.ts)


def facet(name):
    turn, lean, foot = FACETS[name]
    a, l = math.radians(turn), math.radians(lean)
    return Frame(foot, (math.cos(a), 0, math.sin(a)), (math.sin(a) * math.sin(l), math.cos(l), -math.cos(a) * math.sin(l)))


def edge(x, slant, foot=0.0):
    return [(x + slant * foot, foot), (x + slant * TOP, TOP)]


def desk(kit, fit):
    gauges(kit, fit)
    display(kit, fit)
    instruments(kit, fit)
    radio(kit, fit)
    desktop(kit, fit)
    levers(kit, fit)
    switches(kit)
    for a, b, r in (((-0.022, 0, -0.134), (-0.02, 0.054, -0.1555), 0.005), ((-0.597, 0.02, -0.077), (-0.601, 0.084, -0.08), 0.0098), ((0.247, 0.004, 0.030), (0.247, 0.072, 0.030), 0.010),
                    ((-0.004, 0.024, -0.308), (0.040, 0.0265, -0.341), 0.008), ((0.485, 0.085, 0.045), (0.485, 0.225, -0.095), 0.030)):
        fit.rod(a, b, r)
    telephone(kit)
    hood(kit, fit)


def gauges(kit, fit):
    """Far left: two pairs of air pressures."""
    f = facet("gauges")
    with f.on(kit) as k:
        (a, b), (c, d) = edge(-0.072, -0.188), edge(0.053, 0.184)
        sheet(k, [a, c, d, b], PANEL)
        hands = [(HAND, 0, 0.86, 0.03, 0.34), (RED, 0, 0.78, 0.034, 0.4)]
        gauge(k, fit, f, "cylinders", -0.0365, 0.177, 0.0418, 0.0318, hands, RED)
        gauge(k, fit, f, "supply", -0.0151, 0.0715, 0.0418, 0.0318, hands, RED)
        block(k, SMALL, (-0.0345, 0.1275, 0.001), (0.043, 0.0125, 0.002), BLACK, 0.0005)
        for x in (-0.052, -0.017):
            screw(k, x, 0.1275, 0.002)
        screw(k, -0.108, 0.235)


def display(kit, fit):
    f = facet("display")
    with f.on(kit) as k:
        (a, b), (c, d) = edge(-0.214, -0.008), edge(0.124, 0.284)
        sheet(k, [a, c, d, b], PANEL)
        put = lambda u, v, h: np.c_[u, v, h + 0.0004]
        plate(k, FIXED, [(-0.214, 0.003), (0.131, 0.003), (0.131, TOP - 0.002), (-0.2155, TOP - 0.002)], 0.0062, put, FACE, [round_rect(-0.166, 0.0535, 0.0485, 0.2145, 0.002)], edge=0.0012)
        for x, y, w, h in ((-0.1665, 0.134, 0.0022, 0.163), (-0.0588, 0.2152, 0.217, 0.0022)):
            block(k, SMALL, (x, y, 0.0062), (w, h, 0.0014), DULL, 0.0004)
        fit.print(f, "menu", (-0.0585, 0.134, 0.0014), 0.2145, 0.161)
        fit.print(f, "maker", (-0.0415, 0.0255, 0.0069), 0.052, 0.013)
        for x, y in ((-0.208, 0.243), (-0.0435, 0.243), (0.125, 0.0105), (-0.0415, 0.0105)):
            screw(k, x, y, 0.0066)
        plate(k, FIXED, round_rect(0.0895 - 0.02225, 0.0205, 0.0895 + 0.02225, 0.2355, 0.002), 0.0012, lambda u, v, h: np.c_[u, v, h + 0.0066], BEZEL, edge=0.0005)
        lathe(k, SMALL, (0.0785, 0.2215, 0.0076), (0, 0, 1), [(0.0024, 0), (0.0022, 0.001), (0, 0.0013)], RED.but(colour="#ff4a4a", glow=1.4), 16)
        lathe(k, SMALL, (0.101, 0.2215, 0.0076), (0, 0, 1), [(0.0024, 0), (0.0022, 0.001), (0, 0.0013)], DULL.but(colour="#4f5230"), 16)
        row, (l, r) = (lambda n: 0.2035 - n * 0.019), (0.0805, 0.0995)
        keys = [(r if i % 2 else l, row(i // 2), HAND) for i in range(10)] + [(x, row(n), GREEN) for n in (5, 6) for x in (l, r)] + [(l, row(7), YELLOW), (r, row(7), YELLOW), (l, row(8), YELLOW), (r, row(8), BLUE), (l, row(9), BLUE), (r, row(9), BLUE)]
        for x, y, paint in keys:
            key(k, x, y, 0.0142, 0.0136, 0.0078, paint, 0.0024)
        fit.print(f, "keys-display", (0.09, 0.118, 0.01035), 0.0335, 0.188)


def instruments(kit, fit):
    """The main facet: a tray of switches under the hood, the speed, sixteen lamps, the motors' effort."""
    f = facet("main")
    with f.on(kit) as k:
        (a, b), (c, d) = edge(-0.3702, -0.1155, -0.0096), edge(0.2992, 0.103, -0.0096)
        sheet(k, [a, c, d, b], PANEL)
        for p, q in ((a, b), (c, d)):                      # behind its joints with its neighbours
            rod(k, FIXED, (*p, -0.0020), (*q, -0.0020), 0.0014, PANEL, 6)
        # What stands proud of the facet was seen from the right, so its measured place lies too far left.
        proud = Frame((0.82 * 0.013, -0.18 * 0.013, 0))
        with proud.on(k) as t:
            block(t, SMALL, (-0.04, 0.221, 0.006), (0.572, 0.0105, 0.012), BLACK, 0.001)
            holes = [(-0.302, 0.2015, 0.016, 0.025), (-0.264, 0.2, 0.028, 0.02), (-0.161, 0.2, 0.034, 0.02), (-0.127, 0.202, 0.016, 0.0275), (-0.1025, 0.202, 0.017, 0.0275), (-0.078, 0.1975, 0.016, 0.017), (0.022, 0.202, 0.016, 0.0275), (0.1245, 0.1995, 0.167, 0.023)]
            rects = [round_rect(x - w / 2, y - h / 2, x + w / 2, y + h / 2, 0.001, 2) for x, y, w, h in holes]
            plate(t, FIXED, round_rect(-0.3275, 0.180, 0.2485, 0.216, 0.0015), 0.014, lambda u, v, h: np.c_[u, v, h - 0.001], TRAY, rects, edge=0.0008)
            for x, y, w, h in holes:
                sheet(t, [(x - w / 2, y - h / 2), (x + w / 2, y - h / 2), (x + w / 2, y + h / 2), (x - w / 2, y + h / 2)], RUBBER, FIXED, 0.004)
            block(t, SMALL, (0.2505, 0.198, 0.0), (0.004, 0.038, 0.028), TRAY, 0.0008)
            for x in (-0.231, -0.214, -0.197):
                lathe(t, SMALL, (x, 0.2, 0.013), (0, 0, 1), [(0.0044, 0), (0.0044, 0.0014), (0.0036, 0.0022), (0.0016, 0.0022), (0.0014, 0.0010), (0, 0.0010)], DULL, 20)
            for x in (-0.302, -0.127, -0.1025, 0.022):
                with Frame((x, 0.2035, 0.009)).within(tilt=-0.24).on(t) as s:
                    block(s, SMALL, (0, 0, 0), (0.0125, 0.0225, 0.010), BLACK, 0.0015)
            for x, w in ((-0.264, 0.024), (-0.161, 0.030)):
                block(t, SMALL, (x, 0.2, 0.0105), (w, 0.016, 0.004), GLOSS, 0.0006)
            block(t, SMALL, (-0.0875, 0.196, 0.016), (0.0105, 0.003, 0.012), BLACK, 0.0006)
            block(t, SMALL, (-0.0535, 0.199, 0.0165), (0.013, 0.0135, 0.009), RED.but(colour="#9c2620"), 0.0014)
            block(t, SMALL, (-0.029, 0.199, 0.0155), (0.034, 0.011, 0.007), BLACK, 0.0018)
            for x in (-0.0295, -0.003):
                lathe(t, SMALL, (x, 0.1975, 0.013), (0, 0, 1), [(0.0105, 0), (0.0105, 0.006), (0.0098, 0.0095), (0.0090, 0.0102), (0, 0.0102)], KNOB, 28)
                block(t, SMALL, (x, 0.1975 + 0.006, 0.0234), (0.0012, 0.006, 0.0006), WHITE, 0.0002)
            for x in (0.056, 0.075, 0.094, 0.1155, 0.138, 0.16, 0.18, 0.199):         # thumbwheels, whose figures the photograph does not resolve
                lathe(t, SMALL, (x - 0.00675, 0.1995, 0.0055), (1, 0, 0), [(0, 0), (0.0088, 0), (0.0092, 0.0008), (0.0092, 0.0127), (0.0088, 0.0135), (0, 0.0135)], BLACK, 22, crease=20)
            for x, y in ((0.0385, 0.211), (0.0385, 0.188), (0.21, 0.211), (0.21, 0.188), (0.224, 0.2)):
                screw(t, x, y, 0.013, 0.0028)

        gauge(k, fit, f, "speed", -0.205, 0.0922, 0.067, 0.0512, [(YELLOW, 0.3, 0.82, 0.042, 0)])
        gauge(k, fit, f, "effort", 0.148, 0.0915, 0.067, 0.0505, [(YELLOW, 0.1, 0.94, 0.032, 0)], GLOSS)
        with Frame((0.82 * 0.007, -0.18 * 0.007, 0.0002)).on(k) as t:
            plate(t, FIXED, round_rect(-0.1325, 0.0285, 0.0735, 0.1495, 0.006), 0.0085, lambda u, v, h: np.c_[u, v, h], GLOSS.but(colour="#121315", rough=0.32, grime=0.2), [round_rect(-0.117, 0.047, 0.053, 0.132, 0.002)], edge=0.0018)
            for x, y in ((-0.1245, 0.089), (0.0647, 0.089), (-0.030, 0.0375)):
                screw(t, x, y, 0.0084)
        sheet(k, [(-0.114, 0.046), (0.056, 0.046), (0.056, 0.132), (-0.114, 0.132)], Paint("#5b6558", 0.6), SMALL, 0.0003)
        for i, colour in enumerate(FILTERS):
            x, y = -0.0948 + (i % 4) * 0.04, 0.1207 - (i // 4) * 0.0204
            block(k, SMALL, (x, y, 0.0010), (0.0386, 0.0192, 0.0026), Paint(colour, 0.34, 0, 0, 0.10), 0.0005)
            if i in LAMPS:
                fit.print(f, LAMPS[i], (x, y, 0.0025), 0.0376, 0.0182)
        lathe(k, SMALL, (0.2435, 0.0605, 0), (0, 0, 1), [(0.0205, 0), (0.0205, 0.0025), (0.0190, 0.0032), (0.0178, 0.0185), (0.0166, 0.0200)], KNOB, 40)
        lathe(k, SMALL, (0.2435, 0.0605, 0), (0, 0, 1), [(0.0166, 0.0200), (0, 0.0200)], BLACK, 40)      # flat, it would mirror the pale wall behind the Driver as one grey disc
        block(k, SMALL, (0.231, 0.068, 0.0202), (0.0015, 0.0065, 0.0006), WHITE, 0.0002)
        with Frame((0.2745, 0.184, 0.004)).on(k) as t:         # a black knob with waisted sides, at the tray's end
            sweep(t, SMALL, [(0, -0.021, 0.002), (0, -0.010, 0.008), (0, 0.010, 0.008), (0, 0.021, 0.002)], [(0.016, 0.010), (0.024, 0.017), (0.024, 0.017), (0.016, 0.010)], (1, 0, 0), KNOB, 0.45)
        for x, y in ((-0.038, 0.2375), (-0.029, 0.01), (0.274, 0.008), (-0.34, 0.012)):
            screw(k, x, y, 0, paint=DULL)


def radio(kit, fit):
    """Line voltage, three lamps and the ground-to-train radio, which the game does not model: its display is dark."""
    f = facet("radio")
    with f.on(kit) as k:
        (a, b), (c, d) = edge(-0.0976, -0.3155, -0.0046), edge(0.285, 0, -0.0046)
        sheet(k, [a, c, d, b], PANEL)
        hand = [(YELLOW, 0.1, 0.8, 0.036, 0.2)]
        gauge(k, fit, f, "volts", -0.0985, 0.181, 0.043, 0.0335, hand)
        gauge(k, fit, f, "blind", 0.205, 0.181, 0.043, 0.0335, hand)
        for y, colour in ((0.1105, "#5c1614"), (0.068, "#1d6a22"), (0.0255, "#1d6a22")):
            button(k, -0.097, y, Paint(colour, 0.24, 0, 0, 0.12), 0.0181)
        block(k, SMALL, (-0.0725, 0.0725, 0.0006), (0.0165, 0.135, 0.0016), BLACK, 0.0004)
        plate(k, FIXED, round_rect(-0.066, 0.0072, 0.1435, 0.2125, 0.002), 0.0022, lambda u, v, h: np.c_[u, v, h], BLACK, edge=0.0006)
        plate(k, FIXED, round_rect(-0.062, 0.0125, 0.139, 0.2085, 0.0025), 0.0026, lambda u, v, h: np.c_[u, v, h + 0.0012], Paint("#5d6873", 0.46, 0, 0.12), edge=0.0008)
        z = 0.0038
        fit.print(f, "radio", (0.0385, 0.1105, z + 0.0002), 0.198, 0.193)
        block(k, SMALL, (0.017, 0.14, z), (0.066, 0.0225, 0.0016), GLOSS, 0.0005)
        block(k, SMALL, (0.017, 0.14, z + 0.0009), (0.062, 0.0187, 0.0004), Paint("#1f5a4e", 0.16, 0, 0, 0.35), 0.0001)
        block(k, SMALL, (-0.032, 0.179, z + 0.003), (0.05, 0.027, 0.012), Paint("#17140f", 0.3, 0, 0), 0.0025)
        block(k, SMALL, (-0.044, 0.177, z + 0.0092), (0.021, 0.012, 0.0008), Paint("#3d0d0c", 0.2, 0, 0, 0.5), 0.0002)
        block(k, SMALL, (-0.0015, 0.0805, z), (0.058, 0.0205, 0.0014), BLACK, 0.0004)
        for i in range(11):
            block(k, SMALL, (-0.0145 + i * 0.0113, 0.117, z + 0.0004), (0.0064, 0.0048, 0.0012), BEZEL if i else Paint("#e08a50", 0.4, 0, 0, 0.4), 0.0004)
        keys = [(0.0295, 0.191, GREEN), (0.0105, 0.1715, YELLOW), (0.0295, 0.1715, YELLOW), (0.0485, 0.1715, YELLOW), (0.0745, 0.191, YELLOW), (0.0745, 0.1715, YELLOW), (-0.02, 0.1, YELLOW), (-0.0205, 0.0805, RED), (-0.0015, 0.0805, RED), (0.0175, 0.0805, RED), (0.0365, 0.0805, YELLOW)]
        keys += [(x, y, YELLOW) for x in (-0.0215, -0.003, 0.0165, 0.0355) for y in (0.0605, 0.0405)]
        keys += [(x - i * 0.0006, 0.1 - i * 0.02, YELLOW) for i in range(4) for x in (0.0655, 0.0845, 0.1035)]
        for x, y, paint in keys:
            key(k, x, y, 0.0136, 0.0140, z, paint, 0.0024)
        fit.print(f, "keys-radio", (0.0385, 0.1105, z + 0.00265), 0.198, 0.193)
        for x, y in ((-0.05, 0.1545), (-0.055, 0.0715), (-0.017, 0.0235), (0.132, 0.153)):
            screw(k, x, y, z)
        screw(k, -0.1185, 0.0045, 0, paint=DULL)


def flat_slab(kit, mesh, outline, top, thick, round_, paint, corner=0.05, rim=None):
    """A desktop with a round nose all along its edge."""
    p = rounded([(x, -z) for x, z in outline], corner, 8)
    p = p if _turns(p) > 0 else p[::-1]
    inner = grown(p, -round_)
    v, f = cut(inner)
    n = np.cross(np.c_[v[f[:, 1]] - v[f[:, 0]], np.zeros(len(f))], np.c_[v[f[:, 2]] - v[f[:, 0]], np.zeros(len(f))])[:, 2]
    f = [tuple(t) if s > 0 else tuple(t[::-1]) for t, s in zip(f, n)]
    put = lambda q, y: np.c_[q[:, 0], np.full(len(q), y), -q[:, 1]]
    kit.add(mesh, put(v, top), f, paint)
    rows = []
    for t in np.linspace(math.pi / 2, -math.pi / 2, 13):
        q = grown(p, -round_ * (1 - math.cos(t)))
        y = top - round_ + round_ * math.sin(t) if t >= 0 else top - thick + round_ + round_ * math.sin(t)
        rows.append(put(q, y))
    rows, m = np.array(rows), len(p)
    faces = [(r * m + i, (r + 1) * m + i, (r + 1) * m + (i + 1) % m, r * m + (i + 1) % m) for r in range(len(rows) - 1) for i in range(m)]
    kit.add(mesh, rows.reshape(-1, 3), faces, rim or paint, crease=60)
    kit.add(mesh, put(v, top - thick), [t[::-1] for t in f], paint)


def desktop(kit, fit):
    flat_slab(kit, FIXED, [*DESK_EDGE, (0.6, 0.26), (0.6, -0.55), (-1.12, -0.55)], 0, 0.052, 0.021, DESK, 0.05, WORN.but(grime=0.17))
    # The main facet stands on a low chamfer, sealed with black.
    sheet4(kit, (-0.512, 0.009, -0.377), (0.162, 0.009, -0.396), (-0.488, 0.0004, -0.345), (0.142, 0.0004, -0.363), DESK)
    bar(kit, SMALL, (-0.508, 0.0095, -0.3775), (0.157, 0.0095, -0.396), 0.004, 0.004, RUBBER, 0.001)
    bar(kit, SMALL, (0.232, 0.004, -0.326), (0.44, 0.004, -0.135), 0.004, 0.004, RUBBER, 0.001)
    bar(kit, SMALL, (-0.595, 0.003, -0.283), (-0.505, 0.006, -0.366), 0.004, 0.004, RUBBER, 0.001)
    # The writing lid in the middle: a groove round three of its sides, with a lit edge beyond it.
    groove, glint = Paint("#1d2125", 0.8, 0, 0), Paint("#8b959b", 0.4, 0, 0)
    for a, b, w in (((-0.268, 0.074), (-0.268, -0.232), 0.0042), ((-0.27, -0.231), (-0.056, -0.231), 0.0058), ((-0.262, 0.074), (-0.056, 0.074), 0.0014)):
        bar(kit, SMALL, (a[0], 0.0002, a[1]), (b[0], 0.0002, b[1]), w, 0.0007, groove, 0.0001)
    bar(kit, SMALL, (-0.2712, 0.0002, 0.074), (-0.2712, 0.0002, -0.235), 0.0014, 0.0009, glint, 0.0002)
    top = desk_frame(0, 0)
    with top.on(kit) as k:
        c, s = math.cos(0.013), math.sin(0.013)
        turned = lambda x0, y0, w, d, t: [(x0 + a * math.cos(t) - b * math.sin(t), y0 + a * math.sin(t) + b * math.cos(t)) for a, b in ((0, 0), (w, 0), (w, d), (0, d))]
        # Two banks of toggles on scuffed plates.
        worn_plate(k, FIXED, rounded(turned(-0.3193, 0.2453, 0.3197, 0.0965, 0.013), 0.002, 2), 0.0018, DULL.but(grime=0.35), DULL.but(grime=0.6), 0.003)
        worn_plate(k, FIXED, rounded([(-0.306, 0.268), (-0.093, 0.268), (-0.09, 0.288), (-0.306, 0.288)], 0.003, 2), 0.0012, STEEL.but(grime=0.2), STEEL.but(grime=0.5), 0.002, 0.0018)
        rng = np.random.default_rng(3)
        for x in (-0.281, -0.2605, -0.24, -0.219, -0.174, -0.1535, -0.1315, -0.11):
            with Frame((x, 0.3045, 0.0018)).on(k) as t:
                toggle(t, 0, 0, rng.choice((-1, 1)) * 0.2)
        for x in (-0.286, -0.264, -0.243, -0.222, -0.157, -0.135, -0.113):
            with Frame((x, 0.2515, 0.0018)).on(k) as t:
                toggle(t, 0, 0, rng.choice((-1, 1)) * 0.2)
        blanks(k, BLACK, [(-0.218, 0.273, 0.007, 0.015), (-0.111, 0.273, 0.007, 0.015)], 0.0034, 0.001)
        blanks(k, BLACK, [(-0.086, 0.321, 0.014, 0.022), (-0.183, 0.258, 0.012, 0.008), (-0.0885, 0.2545, 0.02, 0.009), (-0.058, 0.3275, 0.024, 0.009)], 0.0022, 0.001)
        for x, y in ((-0.3135, 0.2505), (-0.3135, 0.336), (-0.006, 0.255), (-0.0065, 0.337), (-0.066, 0.252)):
            screw(k, x, y, 0.0018, 0.0026)
        # A yellow button either side; their engraved plates cannot be read.
        button(k, 0.059, 0.299, YELLOW, 0.0157)
        button(k, -0.625, 0.154, YELLOW, 0.0157)
        blanks(k, BLACK, [(0.0305, 0.3385, 0.042, 0.01), (-0.618, 0.126, 0.04, 0.009)], 0.001, 0.002)
        blanks(k, TRAY, [(0.0605, 0.2705, 0.042, 0.0115)], 0.001, 0.002)
        for x, y in ((0.015, 0.3385), (0.046, 0.3385), (0.045, 0.2705), (0.076, 0.2705)):
            screw(k, x, y, 0.002, 0.0024)
    # A clip for papers, with its lug.
    with desk_frame(-0.16, -0.2035, 0.0004, 0.02).on(kit) as k:
        plate(k, SMALL, round_rect(-0.058, -0.013, 0.058, 0.013, 0.001), 0.0016, lambda u, v, h: np.c_[u, v, h], BRASS, edge=0.0004)
        block(k, SMALL, (0, 0.0095, 0.0045), (0.11, 0.0055, 0.0065), BRASS, 0.0016)
        block(k, SMALL, (0, -0.0095, 0.0030), (0.112, 0.0035, 0.0035), BRASS, 0.001)
        tube(k, SMALL, [(-0.013, -0.009, 0.003), (-0.011, -0.017, 0.0045), (0, -0.0215, 0.005), (0.011, -0.017, 0.0045), (0.013, -0.009, 0.003)], 0.0012, BRASS, 6)
        for x in (-0.052, 0.052):
            screw(k, x, 0.001, 0.0016, 0.0022)


def lever_plate(k, corners, x, slot, screws):
    """`slot` is where the stem goes from and to, metres away from the Driver."""
    (x0, y0), (x1, y1) = corners
    near, far = slot
    mid, long = (near + far) / 2, far - near
    hole = round_rect(x - 0.0105, near, x + 0.0105, far, 0.001, 2)
    worn_plate(k, FIXED, round_rect(x0, y0, x1, y1, 0.016, 8), 0.0026, ALLOY, RIM, 0.0055, 0.0, [hole], 0.0012)
    for side in (-1, 1):
        block(k, FIXED, (x + side * 0.0145, mid, 0.0034), (0.007, long + 0.012, 0.0022), STEEL, 0.0006)
    block(k, FIXED, (x, near - 0.013, 0.0034), (0.043, 0.0135, 0.0022), STEEL.but(grime=0.2), 0.0006)
    slot_with_brushes(k, x, mid, long, STEEL)
    for u, v in ((x - 0.0165, near - 0.013), (x + 0.0165, near - 0.013)):
        screw(k, u, v, 0.0044)
    for u, v in screws:
        screw(k, u, v, 0.0026)


def levers(kit, fit):
    top = desk_frame(0, 0)
    with top.on(kit) as k:
        lever_plate(k, ((0, 0), (0.1456, 0.209)), 0.0655, (0.042, 0.192), ((0.034, 0.012), (0.1036, 0.162), (0.007, 0.16), (0.136, 0.198)))
        lever_plate(k, ((-0.484, 0.0335), (-0.3385, 0.2445)), -0.4155, (0.065, 0.195), ((-0.45, 0.0455), (-0.3805, 0.1955), (-0.477, 0.1935), (-0.348, 0.234)))
        # Beside the brake lever a wedge that widens towards the Driver, pale to yellow to red: braking harder.
        wide = lambda y: -0.3985 + ((0.17 - y) / 0.093) * 0.0195
        for a, b, colour in ((0.17, 0.132, "#e4dfae"), (0.132, 0.1, "#e0c94f"), (0.1, 0.077, "#c8392c")):
            sheet(k, [(-0.3985, b), (wide(b), b), (wide(a), a), (-0.3985, a)], Paint(colour, 0.5, 0, 0.15), SMALL, 0.0029)
    # The levers themselves, about a pivot under the desk, their stems upright.
    traction, brake = Kit(), Kit()
    cone, bone, stem = Paint("#8a968f", 0.36, 0, 0), Paint("#b9b193", 0.5, 0, 0), Paint("#8a7a6c", 0.35, 0.7, 0)
    lathe(traction, "lever", (0, 0.030, 0), (0, 1, 0), [(0.0062, 0), (0.0062, 0.072), (0.0075, 0.080)], bone, 20)
    grip(traction, "lever", (0, 0, 0), [(0.0075, 0.1095), (0.0092, 0.110), (0.0112, 0.1125), (0.0122, 0.120), (0.0138, 0.140), (0.0160, 0.170), (0.0171, 0.1800), (0.0172, 0.1822), (0.0166, 0.1838), (0.0150, 0.1845), (0.0144, 0.1838), (0, 0.1836)], cone)
    fit.rod((0, 0.112, 0), (0, 0.176, 0), 0.0145, "lever-traction")
    fit.rod((0, 0.03, 0), (0, 0.112, 0), 0.006, "lever-traction")
    fit.moving["lever-traction"] = (traction, Frame((0.0655, -0.061, -0.117)))
    box(brake, "lever", -0.0045, 0.0045, 0.03, 0.098, -0.003, 0.003, stem, 0.0008)
    grip(brake, "lever", (0, 0, 0), [(0.0045, 0.0935), (0.0082, 0.094), (0.0098, 0.0958), (0.0105, 0.100), (0.0112, 0.130), (0.0119, 0.163), (0.0119, 0.1672), (0.0112, 0.1698), (0.0096, 0.1712), (0, 0.1716)], GLOSS)
    fit.rod((0, 0.05, 0), (0, 0.166, 0), 0.010, "lever-brake")
    fit.moving["lever-brake"] = (brake, Frame((-0.4155, -0.066, -0.13)))


def switches(kit):
    """What else stands on the desktop."""
    stem = Paint("#8a7a6c", 0.35, 0.7, 0)
    with desk_frame(0, 0).on(kit) as k:
        # The small ball lever stands in a crooked gate beside the traction plate.
        worn_plate(k, FIXED, round_rect(-0.058, 0.085, -0.002, 0.205, 0.004, 3), 0.0018, ALLOY, RIM, 0.004)
        way = smooth_path([(-0.022, 0.098, 0), (-0.018, 0.110, 0), (-0.026, 0.126, 0), (-0.022, 0.142, 0)], 5)[:, :2]
        side = np.array((0.0045, 0.0015))
        sheet(k, np.vstack([way - side, (way + side)[::-1]]), RUBBER, SMALL, 0.0020)
        ring(k, SMALL, (-0.022, 0.120, 0.0022), 0.0118, 0.0013, STEEL)
        for x, y in ((-0.051, 0.092), (-0.051, 0.198), (-0.009, 0.198)):
            screw(k, x, y, 0.0018, 0.0026)
        # A stub handle at the far left in its slot.
        with Frame((-0.593, 0.073, 0.0002)).within(turn=-0.5).on(k) as t:
            block(t, SMALL, (0, 0, 0.0004), (0.016, 0.054, 0.0010), RUBBER, 0.0003)
            block(t, SMALL, (0.0095, 0, 0.0009), (0.003, 0.058, 0.0014), DULL, 0.0004)
        # The crank beyond the toggles, a yellow ring round its boss.
        with Frame((-0.02, 0.296, 0.0018)).on(k) as t:
            lathe(t, SMALL, (0, 0, 0), (0, 0, 1), [(0.0150, 0), (0.0150, 0.0040), (0.0128, 0.0050), (0.0126, 0.0115)], KNOB, 36)
            lathe(t, SMALL, (0, 0, 0.0115), (0, 0, 1), [(0.0126, 0), (0.0134, 0.0006), (0.0134, 0.0020), (0.0126, 0.0026)], BRASS, 48, crease=15)
            cap(t, SMALL, (0, 0, 0.0141), 0.0128, 0.0172, KNOB, 36, 0.3)
        # Two gated switches on their own plate, turned to follow the desk.
        with Frame((0.1511, 0.1769, 0)).within(turn=-0.5425).on(k) as t:
            worn_plate(t, FIXED, round_rect(0, 0, 0.1167, 0.0848, 0.0015, 2), 0.002, DULL, DULL.but(grime=0.5), 0.003)
            for x, y in ((0.0035, 0.08), (0.11, 0.0815), (0.004, 0.0045), (0.112, 0.005)):
                screw(t, x, y, 0.002, 0.0024)
            for x, y, throw in ((0.0405, 0.0345, 0.012), (0.075, 0.0365, -0.004)):
                block(t, SMALL, (x, y, 0.0021), (0.0125, 0.036, 0.0008), RUBBER, 0.0002)
                with Frame((x, y + throw * 0.6, 0.002)).within(tilt=-throw * 18).on(t) as s:
                    block(s, SMALL, (0, 0, 0.012), (0.0085, 0.0065, 0.026), BLACK, 0.0014)
                    block(s, SMALL, (0, 0, 0.0275), (0.0175, 0.0145, 0.0115), BLACK, 0.0024)
        # A joystick in a rubber gaiter on a small plate.
        worn_plate(k, FIXED, round_rect(0.2255, -0.0715, 0.2645, 0.0105, 0.0015, 2), 0.0016, STEEL.but(grime=0.15), STEEL.but(grime=0.5), 0.003)
        for y in (-0.063, 0.004):
            screw(k, 0.2435, y, 0.0016)
        bellows = [(0.0155, 0), (0.0155, 0.004)]
        for i in range(5):
            r = 0.0148 - 0.0011 * i
            bellows += [(r, 0.0215 + i * 0.0046), (r + 0.0006, 0.0230 + i * 0.0046), (r - 0.0004, 0.0244 + i * 0.0046), (r - 0.0020, 0.0252 + i * 0.0046)]
        lathe(k, SMALL, (0.247, -0.030, 0.0016), (0, 0, 1), [(0.0155, 0), (0.0155, 0.0195), *bellows[2:], (0.0068, 0.0465), (0.0058, 0.0525), (0.0076, 0.0560), (0.0081, 0.0600), (0.0081, 0.0735), (0.0070, 0.0772), (0.0040, 0.0785), (0, 0.0787)], BLACK, 40, crease=40)
        # A blanking disc, a turning switch, a red mushroom and another by the left-hand wall.
        ring(k, SMALL, (0.312, -0.096, 0.0008), 0.0155, 0.0022, STEEL)
        lathe(k, SMALL, (0.312, -0.096, 0), (0, 0, 1), [(0.0140, 0), (0.0136, 0.0024), (0, 0.0030)], TRAY, 36)
        ring(k, SMALL, (0.337, -0.133, 0.0008), 0.0165, 0.0024, GLOSS)
        lathe(k, SMALL, (0.337, -0.133, 0), (0, 0, 1), [(0.0142, 0), (0.0142, 0.0042), (0, 0.0044)], GLOSS, 36)
        with Frame((0.337, -0.133, 0.004)).within(turn=-0.55).on(k) as t:
            block(t, SMALL, (0, 0, 0.0085), (0.0265, 0.0105, 0.0180), BLACK, 0.0018)
        for x in (-0.9,):
            lathe(k, SMALL, (x, -0.028, 0), (0, 0, 1), [(0.0165, 0), (0.0165, 0.0018), (0.0125, 0.0022), (0.0120, 0.0100)], BLACK, 32)
            lathe(k, SMALL, (x, -0.028, 0.0100), (0, 0, 1), [(0.0215, 0), (0.0236, 0.0012), (0.0236, 0.0046), (0.0222, 0.0072), (0.0170, 0.0104), (0.0090, 0.0122), (0, 0.0127)], RED.but(rough=0.3, glow=0.05), 40)
        ring(k, SMALL, (-1.0, -0.036, 0.0006), 0.0175, 0.0020, BLACK)
        lathe(k, SMALL, (-1.0, -0.036, 0), (0, 0, 1), [(0.0160, 0), (0.0156, 0.0022), (0, 0.0024)], SATIN, 32)
    rod(kit, SMALL, (-0.022, -0.01, -0.134), (-0.02, 0.046, -0.1535), 0.0037, stem, 16)
    ball(kit, SMALL, (-0.02, 0.054, -0.1555), 0.0093, GLOSS, 32)
    rod(kit, SMALL, (-0.593, 0, -0.073), (-0.598, 0.032, -0.077), 0.0042, stem, 14)
    lathe(kit, SMALL, (-0.598, 0.028, -0.077), (-0.06, 1, -0.05), [(0.0060, 0), (0.0088, 0.0008), (0.0098, 0.0040), (0.0104, 0.0520), (0.0100, 0.0565), (0.0080, 0.0588), (0, 0.0594)], GLOSS, 32)
    sweep(kit, SMALL, [(-0.022, 0.0222, -0.294), (-0.004, 0.0240, -0.308), (0.016, 0.0255, -0.323), (0.040, 0.0265, -0.341)], [(0.0150, 0.0170), (0.0155, 0.0150), (0.0170, 0.0145), (0.0160, 0.0130)], (0.6, 0, 0.8), BLACK, 0.42)


def telephone(kit):
    """The handset in its cradle on the desk's right arm, with its cord lying on the desk."""
    low, high = np.array((0.470, 0.075, 0.050)), np.array((0.470, 0.228, -0.105))
    grey, metal = Paint("#8b9094", 0.42, 0, 0.1), Paint("#9da0a1", 0.35, 0.4, 0.2)
    f = Frame((low + high) / 2, (0, 0.7, 0.7), high - low)     # x now looks up out of the slope, z to the left, towards the Driver
    with f.on(kit) as k:
        # The handset: an ear and a mouth piece, a slim grip that arches between them.
        sweep(k, SMALL, [(0.004, -0.108, 0.018), (0.012, -0.098, 0.018), (0.022, -0.075, 0.018), (0.034, -0.040, 0.018), (0.040, 0.004, 0.018), (0.036, 0.050, 0.018), (0.026, 0.082, 0.018), (0.010, 0.110, 0.018)],
              [(0.036, 0.018), (0.044, 0.030), (0.044, 0.026), (0.038, 0.020), (0.037, 0.019), (0.040, 0.021), (0.046, 0.030), (0.040, 0.026)], (0, 0, 1), BLACK, 0.34, 5)
        for y, r in ((-0.088, 0.021), (0.090, 0.023)):
            lathe(k, SMALL, (0.012, y, 0.018), (-1, 0, 0), [(r, 0), (r, 0.014), (r - 0.003, 0.020), (0, 0.020)], BLACK, 28)
        sweep(k, SMALL, [(0.043, 0.054, 0.018), (0.041, 0.078, 0.018), (0.030, 0.104, 0.018), (0.017, 0.122, 0.018)], [(0.042, 0.010), (0.049, 0.014), (0.048, 0.014), (0.042, 0.010)], (0, 0, 1), metal, 0.3)
        # The cradle: a black tray with raised ends on a grey box.
        block(k, SMALL, (-0.034, -0.004, 0.012), (0.026, 0.196, 0.062), BLACK, 0.006)
        block(k, SMALL, (-0.016, -0.106, 0.012), (0.034, 0.018, 0.058), BLACK, 0.006)
        block(k, SMALL, (-0.012, 0.034, 0.012), (0.026, 0.012, 0.040), BLACK, 0.003)
        for y in (-0.040, 0.004):
            lathe(k, SMALL, (-0.021, y, 0.012), (1, 0, 0), [(0.0135, 0), (0.0135, 0.0030), (0.0115, 0.0046), (0, 0.0050)], WHITE.but(rough=0.4), 28)
        block(k, SMALL, (-0.0205, -0.020, 0.034), (0.0015, 0.070, 0.004), Paint("#c8542a", 0.5, 0, 0), 0.0004)
        block(k, SMALL, (-0.066, 0.000, -0.004), (0.040, 0.170, 0.074), grey, 0.008)
        block(k, SMALL, (-0.030, 0.070, -0.044), (0.040, 0.095, 0.024), grey, 0.009)
    tube(kit, SMALL, [(0.492, 0.060, 0.028), (0.500, 0.020, 0.060), (0.488, 0.006, 0.105), (0.470, 0.004, 0.130), (0.505, 0.004, 0.150), (0.535, 0.030, 0.140), (0.545, 0.080, 0.100)], 0.0028, RUBBER, 8, 8)
    lathe(kit, SMALL, (0.455, 0.052, 0.030), (-0.50, -0.45, -0.35), [(0.0085, 0), (0.0070, 0.016), (0.0040, 0.036)], RUBBER, 16)
    coiled_cord(kit, [(0.436, 0.032, 0.012), (0.405, 0.0125, -0.022), (0.372, 0.0125, -0.050), (0.340, 0.0125, -0.056), (0.308, 0.0125, -0.036), (0.289, 0.0125, -0.008), (0.298, 0.0125, 0.018), (0.326, 0.0125, 0.028), (0.362, 0.0125, 0.010), (0.395, 0.0125, 0.024), (0.432, 0.016, 0.045), (0.458, 0.034, 0.058)], GLOSS.but(rough=0.28), 68)


def hood(kit, fit):
    """Its edge is a rounded section swept along the measured line; behind it the top runs level, then falls away to the glass."""
    high, half, level_to = 0.26, 0.018, -0.56
    line = smooth_path([(x, 0, z) for x, z in LIP], 5)
    long = np.r_[0, np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))]
    s = np.linspace(0, long[-1], 91)
    along = np.stack([np.interp(s, long, line[:, i]) for i in range(3)], 1)
    way = np.gradient(along, axis=0)
    way /= np.linalg.norm(way, axis=1, keepdims=True)
    out = np.c_[-way[:, 2], np.zeros(len(way)), way[:, 0]]
    angles = np.linspace(0, math.pi, 15)
    rows = [along + out * (abs(math.sin(a)) ** 0.8 * 0.02 - 0.02) + (0, high - half + math.cos(a) * half, 0) for a in angles]
    rows.append(along + out * -0.055 + (0, high - 2 * half, 0))
    grid(kit, FIXED, np.array(rows), HOOD, out=None, crease=60, flip=True)
    inner = [(p[0] - 0.02 * o[0], p[2] - 0.02 * o[2]) for p, o in zip(along, out)]
    top = np.array([(-1.12, -0.01), *inner, (1.62, 0.24), (1.62, level_to), (-1.12, level_to)])
    with Frame((0, high, 0), (1, 0, 0), (0, 0, -1)).on(kit) as k:
        sheet(k, np.c_[top[:, 0], -top[:, 1]], HOOD, "mid")
    # It bends down to the foot of the glass.
    fall = [(high, level_to)] + [(high - 0.03 * (1 - math.cos(t)), level_to - 0.05 * math.sin(t)) for t in np.linspace(0.2, 1.1, 5)] + [(0.1, -0.89)]
    grid(kit, "mid", np.array([[(x, y, z) for x in (-1.12, 1.62)] for y, z in fall[::-1]]), HOOD, crease=60, out=(0, 1, 0.3))
    fit.ledge(high - half, [(-1.12, -0.006), *((x, z) for x, z in LIP), (0.57, 0.244), (1.62, 0.244)])
    fit.ledge(-0.026, [(x, z) for x, z in DESK_EDGE] + [(0.60, 0.26), (0.602, 0.237), (1.62, 0.237)])
    for a, b in (((0.566, 0.226), (1.62, 0.226)), ((-1.12, -0.022), (-0.928, -0.028))):
        bar(kit, FIXED, (a[0], high - half, a[1]), (b[0], high - half, b[1]), 0.036, 0.036, HOOD, 0.015)
    # Left end, facing the seat, with a notice too small to read; right end, down to the arm.
    sheet4(kit, (-1.12, 0.228, -0.027), (-0.928, 0.228, -0.037), (-1.12, 0, -0.012), (-0.811, 0, -0.030), UNDER)
    notice = Frame((-0.966, 0.047, -0.0228), (1, 0, -0.058), (0, 1, -0.065))
    fit.print(notice, "notice", (0, 0, 0.0006), 0.118, 0.092)
    sheet4(kit, (0.53, 0.25, -0.236), (0.59, 0.25, 0.235), (0.44, 0, -0.136), (0.575, 0, 0.235), PANEL)
    box(kit, "mid", 0.54, 1.63, -0.81, 0.245, 0.200, 0.237, UNDER, 0.004)
    monitor(kit, fit)
    # A microphone on a goose neck lies over the hood's left end.
    neck = [(-0.95, 0.262, -0.33), (-0.965, 0.288, -0.29), (-0.97, 0.295, -0.25), (-0.948, 0.295, -0.199), (-0.901, 0.294, -0.13), (-0.832, 0.294, -0.069)]
    tube(kit, SMALL, neck, 0.0044, RUBBER, 10, 8)
    lathe(kit, SMALL, neck[-1], (0.029, -0.001, 0.047), [(0.0050, 0), (0.0086, 0.002), (0.0088, 0.022), (0.0074, 0.023), (0.0074, 0.026), (0.0090, 0.027), (0.0090, 0.053), (0.0078, 0.055), (0, 0.055)], BLACK, 24)
    lathe(kit, SMALL, (-0.95, 0.260, -0.33), (0, 1, 0), [(0.019, 0), (0.018, 0.005), (0.008, 0.007), (0.007, 0.014)], BLACK, 24)


def monitor(kit, fit):
    """Dark as photographed."""
    t = math.radians(40)
    m = Frame((-0.7026, 0.26, -0.3431), (math.cos(t), 0, -math.sin(t)), (0, 1, 0)).within(tilt=-0.06)
    fit.screen(m, -0.1755, 0.0, 0.1755, 0.277, -0.03)
    with m.on(kit) as k:
        screen(k, fit, m, "monitor", (-0.0035, 0.1415), 0.256, 0.192, (0.044, 0.0455, 0.051, 0.0405), BEZEL, 0.052)
        plate(k, FIXED, round_rect(-0.172, 0.006, 0.172, 0.274, 0.005), 0.040, lambda u, v, h: np.c_[u, v, h - 0.090], BEZEL.but(colour="#4d5256"), edge=0.012, back=True)
        block(k, SMALL, (0, 0.002, -0.05), (0.21, 0.022, 0.1), UNDER, 0.004)


# ── The room ───────────────────────────────────────────────────────────────

def window(s0, s1, y0, y1, r, grow=0.0):
    return round_rect(s0 - grow, y0 - grow, s1 + grow, y1 + grow, r + max(grow, 0), 6)


def wall(kit, fit, a, b, holes, y0=-0.8445, y1=1.28, door=None, covers=True):
    """A wall from one plan point to another, with rounded windows in it; `s` runs along it. A door is a leaf let into it: (s0, s1, top, handle)."""
    (x0, z0), (x1, z1) = a, b
    long = math.hypot(x1 - x0, z1 - z0)
    f = Frame((x0, 0, z0), (x1 - x0, 0, z1 - z0), (0, 1, 0))
    for s0, s1, low, top, r in holes:
        fit.window(f, s0 + 0.004, low + 0.004, s1 - 0.004, top - 0.004, r, -0.02)
    with f.on(kit) as k:
        put = lambda h0: lambda u, v, h: np.c_[u, v, h + h0]
        openings = [window(*h) for h in holes]
        if door:
            s0, s1, top, handle = door
            leaf = round_rect(s0, y0 + 0.02, s1, top, 0.05, 6)
            plate(k, FAR, [(0, y0), (long, y0), (long, y1), (0, y1)], 0.045, put(-0.045), WALL, [grown(leaf, 0.007)], edge=0.004)
            plate(k, FAR, leaf, 0.045, put(-0.050), WALL.but(colour="#7f8d96"), openings, edge=0.004)
            plate(k, FAR, grown(leaf, 0.03), 0.003, put(-0.053), RUBBER, [grown(leaf, -0.012)], edge=0.0005)      # the seal in the gap round it
            for s in (0.18, 0.55, 0.92):
                y = y0 + 0.02 + s * (top - y0)
                x = s1 + 0.010 if handle < (s0 + s1) / 2 else s0 - 0.010
                lathe(k, SMALL, (x, y - 0.045, 0.004), (0, 1, 0), [(0, 0), (0.010, 0), (0.010, 0.09), (0, 0.09)], TRIM, 16)
            block(k, SMALL, (handle, 0.03, 0.000), (0.042, 0.16, 0.010), STEEL, 0.004)
            way = 1 if handle < (s0 + s1) / 2 else -1
            sweep(k, SMALL, [(handle, 0.055, 0.004), (handle, 0.055, 0.040), (handle + way * 0.02, 0.055, 0.052), (handle + way * 0.115, 0.053, 0.052)], [(0.018, 0.018), (0.016, 0.016), (0.018, 0.013), (0.020, 0.012)], (0, 1, 0), STEEL, 0.4)
            lathe(k, SMALL, (handle, -0.015, 0.004), (0, 0, 1), [(0.011, 0), (0.011, 0.004), (0.0085, 0.005), (0, 0.005)], STEEL, 20)
        else:
            plate(k, FAR, [(0, y0), (long, y0), (long, y1), (0, y1)], 0.045, put(-0.045), WALL, openings, edge=0.0005)
        for h in holes:
            if covers and not door:
                cover = window(*h[:4], h[4] * 0.6, 0.055)
                plate(k, FAR, cover, 0.0030, put(0), WALL.but(grime=0.15), [window(*h, 0.004)], edge=0.0012)
                for x, y in ((h[0] - 0.04, h[2] - 0.036), (h[1] + 0.04, h[2] - 0.036), (h[0] - 0.04, h[3] + 0.036), (h[1] + 0.04, h[3] + 0.036)):
                    screw(k, x, y, 0.003, 0.0042)
            level = -0.002 if door else 0.0
            plate(k, FAR, window(*h, 0.010), 0.0090, put(level), RUBBER, [window(*h, -0.004)], edge=0.0035)
            plate(k, FAR, window(*h, 0.0), 0.006, put(level - 0.044), RUBBER, [window(*h, -0.010)], edge=0.001)
    return f


SEAM, REAR, LEFT, RIGHT, ROOF, GROUND = -0.06, 1.62, -1.12, 1.61, 1.26, -0.84
GLASS = (-0.855, 1.345, (0.12, -0.87), (1.02, -0.66))      # left, right, its foot and its head as (y, z)


def room(kit, fit):
    ahead = 0.23 / 0.66
    wall(kit, fit, (LEFT, REAR), (LEFT, SEAM), [(REAR - 0.8, REAR - 0.36, -0.05, 0.93, 0.1)], door=(REAR - 0.92, REAR - 0.24, 1.10, REAR - 0.88))
    wall(kit, fit, (LEFT, SEAM), (-0.92 + 0.2 * ahead, -0.95), [(0.042, 0.4, 0.318, 0.67, 0.045)])
    grow = math.hypot(0.2, 0.66) * ahead
    wall(kit, fit, (1.41 - 0.2 * ahead, -0.95), (RIGHT, SEAM), [(0.29 + grow, 0.648 + grow, 0.318, 0.67, 0.045)])
    wall(kit, fit, (RIGHT, SEAM), (RIGHT, REAR), [(0.45, 0.89, -0.04, 0.96, 0.1)], door=(0.33, 1.01, 1.10, 0.97))
    wall(kit, fit, (RIGHT, REAR), (LEFT, REAR), [], door=(1.02, 1.70, 1.12, 1.08))
    # Strips over the corners where walls meet.
    for x, z in ((LEFT, SEAM), (RIGHT, SEAM), (LEFT, REAR), (RIGHT, REAR)):
        bar(kit, FAR, (x, GROUND, z), (x, ROOF, z), 0.026, 0.026, TRIM, 0.006)
    windscreen(kit, fit)
    # Ceiling: level over the Driver, then down to the head of the glass, a joint between; a lamp and a grille are let into it.
    down = Frame((0, ROOF, -0.1), (1, 0, 0), (0, 0.25, 0.52))
    with Frame((0, ROOF, 0), (1, 0, 0), (0, 0, 1)).on(kit) as k:      # x right, y back, z down
        lamp, vent = round_rect(-0.32, 0.28, 0.18, 0.44, 0.03), round_rect(0.55, 0.20, 0.95, 0.44, 0.02)
        plate(k, FAR, [(LEFT, -0.1), (RIGHT, -0.1), (RIGHT, REAR), (LEFT, REAR)], 0.02, lambda u, v, h: np.c_[u, v, h - 0.02], CEILING, [lamp, vent], edge=0.002)
        plate(k, FAR, grown(lamp, 0.012), 0.004, lambda u, v, h: np.c_[u, v, h], TRIM, [grown(lamp, -0.006)], edge=0.0015)
        sheet(k, lamp, WHITE.but(rough=0.4), FAR, -0.006)
        plate(k, FAR, grown(vent, 0.014), 0.004, lambda u, v, h: np.c_[u, v, h], TRIM, [grown(vent, -0.004)], edge=0.0015)
        sheet(k, vent, RUBBER, FAR, -0.018)
        for y in np.arange(0.215, 0.44, 0.022):
            with Frame((0.75, y, -0.006)).within(tilt=0.6).on(k) as t:
                block(t, FAR, (0, 0, 0), (0.395, 0.016, 0.0016), TRIM, 0.0004)
        for x in (-0.55, 0.38, 1.12):
            block(k, FAR, (x, 0.76, 0.0004), (0.004, 1.70, 0.0008), UNDER, 0.0001)
        for y in (0.60, 1.10):
            block(k, FAR, (0.245, y, 0.0004), (2.72, 0.004, 0.0008), UNDER, 0.0001)
    sheet4(kit, (LEFT, ROOF, -0.1), (RIGHT, ROOF, -0.1), (LEFT, 1.0, -0.64), (RIGHT, 1.0, -0.64), CEILING, FAR)
    bar(kit, FAR, (LEFT, ROOF - 0.002, -0.1), (RIGHT, ROOF - 0.002, -0.1), 0.03, 0.008, TRIM, 0.003)
    # Floor, with a skirting round it, and what the desk stands on: a footwell between two pedestals, a ribbed rest for the feet.
    sheet4(kit, (LEFT - 0.05, GROUND, -0.96), (RIGHT + 0.05, GROUND, -0.96), (LEFT - 0.05, GROUND, REAR + 0.002), (RIGHT + 0.05, GROUND, REAR + 0.002), FLOOR, FAR)
    box(kit, "mid", -1.1, 1.6, GROUND, -0.03, -0.235, -0.205, UNDER, 0.004)
    box(kit, "mid", -1.12, -0.78, GROUND, -0.045, -0.21, 0.31, UNDER, 0.012)
    box(kit, "mid", 0.34, 0.60, GROUND, -0.045, -0.21, 0.225, UNDER, 0.012)
    for x in (-0.95, 0.47):
        plate(kit, "mid", round_rect(x - 0.11, -0.72, x + 0.11, -0.12, 0.01), 0.003, lambda u, v, h, z=(0.31 if x < 0 else 0.225): np.c_[u, v, h + z], UNDER.but(colour="#474c4f"), edge=0.001)
        with Frame((x, 0, 0.314 if x < 0 else 0.229)).on(kit) as k:
            for u, v in ((-0.1, -0.71), (0.1, -0.71), (-0.1, -0.13), (0.1, -0.13)):
                screw(k, u, v, 0, 0.004)
            lathe(k, SMALL, (0.075, -0.42, 0), (0, 0, 1), [(0.012, 0), (0.012, 0.003), (0.0095, 0.004), (0, 0.004)], DULL, 20)
    with Frame((-0.21, GROUND + 0.05, -0.06), (1, 0, 0), (0, 0.42, -1)).on(kit) as k:
        block(k, "mid", (0, 0, 0), (0.86, 0.26, 0.012), DULL, 0.003)
        for y in np.arange(-0.115, 0.12, 0.014):
            block(k, "mid", (0, y, 0.0072), (0.84, 0.006, 0.0028), DULL.but(grime=0.3), 0.001)
    seat(kit)


def windscreen(kit, fit):
    """One pane in a rubber seal, its corners round, set in a frame that closes the front from wall to wall; a blind rolled up over it, wipers beyond it."""
    left, right, (y0, z0), (y1, z1) = GLASS
    tall = math.hypot(y1 - y0, z1 - z0)
    f = Frame((0, y0, z0), (1, 0, 0), (0, y1 - y0, z1 - z0))
    pane = round_rect(left, 0, right, tall, 0.11, 8)
    fit.window(f, left + 0.014, 0.014, right - 0.014, tall - 0.145, 0.10)
    with f.on(kit) as k:
        plate(k, FAR, [(LEFT - 0.05, -0.12), (RIGHT + 0.05, -0.12), (RIGHT + 0.05, tall + 0.24), (LEFT - 0.05, tall + 0.24)], 0.034, lambda u, v, h: np.c_[u, v, h - 0.004], WALL.but(colour="#a5aaa8", rough=0.6), [pane], edge=0.012)
        plate(k, FAR, grown(pane, 0.012), 0.020, lambda u, v, h: np.c_[u, v, h - 0.022], RUBBER, [grown(pane, -0.014)], edge=0.007)
        # The blind: its roller in two brackets, a hand's breadth of cloth, the bar it is pulled by.
        lathe(k, SMALL, (left + 0.05, tall - 0.020, 0.058), (1, 0, 0), [(0, 0), (0.022, 0), (0.024, 0.002), (0.024, right - left - 0.102), (0.022, right - left - 0.1), (0, right - left - 0.1)], TRIM, 24)
        for x in (left + 0.045, right - 0.045):
            block(k, SMALL, (x, tall - 0.016, 0.050), (0.006, 0.060, 0.062), BLACK, 0.002)
        sheet(k, [(left + 0.065, tall - 0.135), (right - 0.065, tall - 0.135), (right - 0.065, tall - 0.02), (left + 0.065, tall - 0.02)], Paint("#a9aba6", 0.9, 0, 0), FAR, 0.036)
        bar(k, SMALL, (left + 0.06, tall - 0.138, 0.036), (right - 0.06, tall - 0.138, 0.036), 0.014, 0.012, TRIM, 0.004)
    for x in (-0.155, 0.655):
        bar(kit, "beyond", (x, 0.188, -0.900), (x + 0.64, 0.158, -0.900), 0.007, 0.014, RUBBER, 0.002)
        bar(kit, "beyond", (x, 0.193, -0.907), (x + 0.64, 0.163, -0.907), 0.006, 0.006, DULL.but(colour="#2a2b2c"), 0.002)
        for t in (0.12, 0.37, 0.63, 0.88):
            block(kit, "beyond", (x + 0.64 * t, 0.192 - 0.03 * t, -0.905), (0.016, 0.012, 0.014), BLACK, 0.002)
        fit.rod((x, 0.188, -0.902), (x + 0.64, 0.158, -0.902), 0.007)
        rod(kit, "beyond", (x - 0.3, 0.02, -0.945), (x + 0.30, 0.182, -0.912), 0.0058, BLACK, 10, r1=0.0042)


def seat(kit):
    """Its cloth, the high back and the black arm rest are in the photograph, turned aside; how far it stands from the desk is not."""
    x, dark = EYE[0], Paint("#17181a", 0.6, 0, 0.1)
    def cushion(centre, size, frame, bulge, r=0.05):
        w, h = size
        o = round_rect(-w / 2, -h / 2, w / 2, h / 2, r, 6)
        rows = []
        for t in np.linspace(0, math.pi / 2, 7):
            rows.append(np.c_[grown(o, -0.045 * (1 - math.cos(t))), np.full(len(o), bulge * math.sin(t))])
        inner = rows[-1]
        n = len(o)
        with frame.on(kit) as k:
            k.add(CLOTH, np.vstack(rows), [(i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j) for i in range(6) for j in range(n)] + [(6 * n, 6 * n + j, 6 * n + j + 1) for j in range(1, n - 1)], CLOTH_PAINT, crease=60)
            back = np.c_[o, np.full(n, 0.0)]
            k.add(CLOTH, np.vstack([back, np.c_[grown(o, -0.01), np.full(n, -0.05)]]), [((j + 1) % n, j, n + j, n + (j + 1) % n) for j in range(n)] + [(n, n + j + 1, n + j) for j in range(1, n - 1)], CLOTH_PAINT.but(colour="#2a2b2d"), crease=60)
    cushion(None, (0.48, 0.44), Frame((x, -0.385, 0.42), (1, 0, 0), (0, 0.06, -1)), 0.055)
    cushion(None, (0.47, 0.66), Frame((x, 0.02, 0.735), (1, 0, 0), (0, 1, 0.16)), 0.05, 0.09)
    box(kit, "mid", x - 0.10, x + 0.10, GROUND, -0.44, 0.36, 0.56, dark, 0.02)
    box(kit, "mid", x - 0.24, x + 0.24, GROUND, GROUND + 0.02, 0.24, 0.70, dark, 0.006)
    for side in (-1, 1):
        sweep(kit, SMALL, [(x + side * 0.275, -0.170, 0.73), (x + side * 0.275, -0.160, 0.62), (x + side * 0.275, -0.155, 0.46), (x + side * 0.275, -0.165, 0.36)], [(0.046, 0.034), (0.052, 0.040), (0.052, 0.036), (0.046, 0.026)], (1, 0, 0), dark, 0.4)


def make():
    kit, fit = Kit(), Fittings()
    desk(kit, fit)
    room(kit, fit)
    return kit, fit
