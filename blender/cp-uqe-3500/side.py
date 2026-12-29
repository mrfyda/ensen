"""The two sides of a car, from the skirts to where the roof is level enough to walk on."""
import numpy as np

from lib.kit import box, grown, lathe, rod, round_rect, rounded, tube
from lib.openings import door, hopper, panes, window
from lib.skin import Skin

from plan import *  # noqa: F403

PAINTS = dict(leaf=LEAF, rubber=RUBBER, dark=DARK, steel=STEEL, red=RED)


def car_side(kit, car, side):
    p, skin = CARS[car], Skin(side, half)
    (x0, x1), (g0, g1) = p["ends"], p["glass"]
    holes, f0, f1 = [], g0 - 0.05, g1 + 0.05

    # ── The two bands of windows ──
    holes.append(window(kit, skin, g0, g1, *LOWER, 0.03, FRAME, paned=lambda pane, h: panes(kit, skin, g0, g1, *LOWER, p["panes"], RUBBER, 7 + side, h)))
    holes.append(window(kit, skin, g0, g1, *UPPER, 0.03, FRAME, paned=lambda pane, h: panes(kit, skin, g0, g1, *UPPER, p["panes"], RUBBER, 9 + side, h, levels=LEVELS)))
    for a, b in ((g0 + 0.1, g0 + 0.1 + VENT_M), (g1 - 0.1 - VENT_M, g1 - 0.1)):
        hopper(kit, skin, a, b, LOWER[1] - 0.34, LOWER[1] - 0.04, FRAME)
        hopper(kit, skin, a, b, 3.36, 3.64, FRAME, levels=LEVELS)
        # The vents over the lower windows came when the Units were refitted.
        mid, y = (a + b) / 2, LOWER[1] + 0.055
        skin.plate(kit, "body", round_rect(mid - 0.6, y, mid + 0.6, y + 0.27, 0.02), 0.028, FRAME, holes=[round_rect(mid - 0.53, y + 0.055, mid + 0.53, y + 0.215, 0.008)], edge=0.005)
        skin.panel(kit, "body", round_rect(mid - 0.535, y + 0.05, mid + 0.535, y + 0.22, 0), DARK, h=0.004, step=(3, 1))
        for i in range(4):
            skin.plate(kit, "body", round_rect(mid - 0.53, y + 0.066 + i * 0.038, mid + 0.53, y + 0.082 + i * 0.038, 0), 0.012, FRAME, 0.004, edge=0.004)

    # ── Doors, their steps and the lamp over them ──
    for d in p["doors"]:
        holes.append(door(kit, skin, d, p["door_half"], *DOOR_Y, PAINTS))
        w = p["door_half"] - 0.02
        z = side * HALF_M
        box(kit, "body", d - w, d + w, 0.60, 0.925, z - side * 0.05, z + side * 0.055, GREY.but(grime=0.95), 0.012)
        box(kit, "body", d - w + 0.03, d + w - 0.03, 0.918, 0.94, z - side * 0.06, z + side * 0.045, STEEL.but(rough=0.4), 0.004)
        for x in (d - w + 0.04, d + w - 0.04):
            for y in (0.64, 0.885):
                rod(kit, "body", (x, y, z + side * 0.05), (x, y, z + side * 0.062), 0.011, STEEL, 8)
        lathe(kit, "body", skin.at(d, 3.285), skin.normal(0, 3.285), [(0.045, 0), (0.045, 0.008), (0.034, 0.012), (0.034, 0.028), (0.024, 0.04), (0.0, 0.044)], Paint("#7d1013", 0.2, 0, 0.2), 18)
        # The lock beside each door.
        k = d + (p["door_half"] + 0.28) * (1 if d < p["length"] / 2 else -1)
        lathe(kit, "body", skin.at(k, 1.62), skin.normal(0, 1.62), [(0.026, 0), (0.026, 0.004), (0.014, 0.004), (0.012, -0.004), (0, -0.004)], STEEL, 12)

    if car == "motor":
        holes += motor_side(kit, skin, side)
    elif side > 0:
        holes.append(window(kit, skin, 24.75, 25.55, 2.16, 2.88, 0.03, FRAME))

    # ── The gaps between panels, and the sheet itself ──
    joints = [d + s * (p["door_half"] + 0.2) for d in p["doors"] for s in (-1, 1)]
    if car == "motor":
        joints = [joints[0], joints[1], joints[2]]
    stop = 21.8 if car == "motor" else x1
    for a, b in zip([x0, *joints], [*joints, stop]):
        if not any(a < d < b for d in p["doors"]):
            holes.append(skin.slot(kit, "body", a + 0.006 if a != x0 else a, SOLE - 0.004, b - 0.006, SOLE + 0.003, GAP))
    for x in joints:
        holes.append(skin.slot(kit, "body", x - 0.003, SOLE - 0.004, x + 0.003, CANT - 0.03, GAP))
    top = [(x1, DECK)] if car == "trailer" else [*((float(ear_back(y)), y) for y in np.linspace(CANT, EAR, 9)), (float(ear_back(EAR)), DECK)]
    outline = [*p["floor"], *top, (x0, DECK)]
    roof = np.array([(x0 - 1, CANT), (x1 + 1, CANT), (x1 + 1, 5), (x0 - 1, 5)])
    skin.panel(kit, "body", outline, GREY, holes, [*livery(car), (roof, ROOF)], step=(0.45, 0.24), levels=LEVELS)
    # The skirt has a thickness, seen from below.
    foot = np.array(p["floor"])
    skin.sweep(kit, "body", foot[::-1], [(0.0, -0.05), (0.0, 0.0)], GREY.but(grime=1), closed=False)

    # ── The bead where the side meets the roof, open over the upper windows ──
    for a, b in ((x0, f0), (f1, x1)):
        skin.sweep(kit, "body", [(a, CANT), (b, CANT)], [(-0.013, 0), (-0.012, 0.016), (-0.006, 0.022), (0.006, 0.022), (0.012, 0.016), (0.013, 0)], ROOF.but(rough=0.4), closed=False, capped=True)
    air_intakes(kit, skin, p["air"])
    # Where the game writes the operator's name, and on motor cars the number by the gutter.
    name, mid = "right" if side > 0 else "left", (g0 + g1) / 2 - 0.1
    skin.panel(kit, f"mark-name-{name}", round_rect(mid - 1.35, 2.275, mid + 1.35, 2.725, 0), None, h=0.0025, step=(3, 3))
    if car == "motor":
        # The moulded cap over the cab ends in a seam: along above the gutter, then up over the roof.
        c = MOTOR_M - 2.15
        skin.line(kit, "body", [(SEAM_BACK + 0.03, 3.52), (c + 0.06, 3.52), (c + 0.02, 3.54), (c, 3.58), *((c, y) for y in np.arange(3.66, DECK + 0.02, 0.055))], GAP, wide=0.010, h=0.002)
        skin.panel(kit, f"mark-uic-{name}", round_rect(22.3, 3.435, 23.4, 3.565, 0), None, h=0.0025, step=(3, 0.02))


def air_intakes(kit, skin, places):
    """Air conditioning on the shoulder of the roof: a slatted intake under two hatches."""
    for a, b in places:
        skin.plate(kit, "body", grown(round_rect(a, 3.57, b, 4.13, 0.02), 0.03), 0.012, ROOF, edge=0.006, holes=[round_rect(a, 3.57, b, 3.77, 0.01)])
        skin.panel(kit, "body", round_rect(a, 3.57, b, 3.77, 0), DARK, h=0.002, step=(3, 0.05), levels=LEVELS)
        for x in np.arange(a + 0.06, b - 0.03, 0.115):
            skin.rib(kit, "body", [(x, 3.585), (x, 3.755)], 0.034, 0.026, POD)
        mid = (a + b) / 2
        for q, r, slats in ((a + 0.12, mid - 0.05, False), (mid + 0.05, b - 0.12, True)):
            skin.plate(kit, "body", round_rect(q, 3.81, r, 4.1, 0.03), 0.016, POD, 0.012, edge=0.005, holes=[round_rect(q + 0.07, 3.85, r - 0.07, 4.06, 0.02)])
            skin.panel(kit, "body", round_rect(q + 0.06, 3.84, r - 0.06, 4.07, 0), DARK, h=0.014, step=(3, 0.05))
            if slats:
                for i in range(6):
                    skin.rib(kit, "body", [(q + 0.07, 3.866 + i * 0.034), (r - 0.07, 3.866 + i * 0.034)], 0.020, 0.014, POD, 0.014)


def motor_side(kit, skin, side):
    """What only a motor car has: its equipment rooms behind louvres, and the cab's window or door."""
    holes = []
    # The transformer's room at the inner end, and the window next to it.
    holes += louvred(kit, skin, 1.32, 3.4, 2.18, 3.11)
    holes.append(window(kit, skin, 3.76, 5.2, 2.16, 2.88, 0.03, FRAME))
    hopper(kit, skin, 4.0, 4.96, 2.58, 2.86, FRAME)
    if side < 0:
        holes += louvred(kit, skin, 21.9, 24.0, 2.18, 3.11)
        holes.append(window(kit, skin, 24.92, 25.34, 2.12, 3.1, 0.15, FRAME, wide=0.045))
        skin.plate(kit, "body", round_rect(24.92, 2.60, 25.34, 2.63, 0), 0.024, FRAME, -0.016, edge=0.005)
        skin.sweep(kit, "body", round_rect(24.95, 2.14, 25.31, 2.6, 0.12), [(0, -0.012), (0.002, 0.0), (0.02, 0.0), (0.022, -0.012)], RUBBER)
        return holes

    # ── The right side: compressor room, its lower hatch, and the cab's door ──
    room = round_rect(22.60, 1.24, 24.08, 3.25, 0.01)
    holes.append(skin.groove(kit, "body", room, GAP))
    skin.plate(kit, "body", round_rect(23.03, 2.29, 23.87, 3.12, 0.01), 0.012, RED, edge=0.004)
    skin.ribs(kit, "body", 23.06, 23.84, 2.31, 3.10, 0.034, 0.018, RED, 0.011)
    hinges(kit, skin, 22.75, 23.95, 3.17)
    skin.panel(kit, "body", round_rect(23.04, 2.08, 23.86, 2.26, 0), DARK, h=0.001, step=(3, 3))
    for i in range(4):
        skin.plate(kit, "body", round_rect(23.04, 2.085 + i * 0.044, 23.86, 2.112 + i * 0.044, 0), 0.026, RED, edge=0.008)
    lid = rounded([(22.76, 1.30), (23.92, 1.30), (24.02, 1.40), (24.02, 2.03), (22.66, 2.03), (22.66, 1.40)], 0.02)
    slots = [round_rect(x, 1.42, x + 0.23, 1.95, 0.01) for x in (22.98, 23.42)]
    skin.plate(kit, "body", lid, 0.02, RED, holes=slots, edge=0.004)
    skin.sweep(kit, "body", grown(lid, 0.012), [(-0.008, 0.001), (0.008, 0.001)], GAP)
    for (a, b), (c, d) in ((s[0], s[len(s) // 2]) for s in slots):
        a, c, b, d = min(a, c), max(a, c), min(b, d), max(b, d)
        skin.panel(kit, "body", round_rect(a, b, c, d, 0), RED.but(colour="#4c090c", grime=0.9), h=0.001, step=(3, 3))
        skin.ribs(kit, "body", a, c, b, d, 0.03, 0.014, RED.but(colour="#8a0f13"), 0.001)
    for x in (22.80, 23.88):
        lathe(kit, "body", skin.at(x, 1.90, 0.02), skin.normal(0, 1.9), [(0.03, 0), (0.03, 0.004), (0.016, 0.004), (0.014, 0.001), (0, 0.001)], STEEL, 14)
        skin.panel(kit, "body", round_rect(x - 0.035, 1.80, x + 0.035, 1.835, 0.01), DARK, h=0.0215, step=(1, 1))
    bolts(kit, skin, [(x, y) for x in (22.63, 24.05) for y in (1.5, 1.85, 2.35, 2.75)] + [(x, 1.265) for x in (22.75, 23.34, 23.93)])
    # The small louvres next to the entrance.
    skin.plate(kit, "body", round_rect(20.99, 2.68, 21.66, 3.20, 0.01), 0.010, RED, edge=0.003, holes=[round_rect(21.03, 2.72, 21.62, 3.16, 0.005)])
    skin.panel(kit, "body", round_rect(21.02, 2.71, 21.63, 3.17, 0), RED.but(colour="#8f0f14"), h=0.001, step=(3, 3))
    skin.ribs(kit, "body", 21.03, 21.62, 2.725, 3.155, 0.026, 0.008, RED, 0.001, upright=False)

    d0, d1 = 24.78, 25.4
    holes.append(skin.groove(kit, "body", round_rect(d0, 1.24, d1, 3.2, 0.05), GAP, wide=0.014))
    holes.append(window(kit, skin, 24.87, 25.31, 2.13, 3.14, 0.11, RUBBER, wide=0.035))
    skin.plate(kit, "body", round_rect(24.87, 2.60, 25.31, 2.622, 0), 0.012, RUBBER, -0.016, edge=0.004)
    holes.append(skin.groove(kit, "body", round_rect(24.40, 1.32, 24.70, 1.66, 0.012), GAP, wide=0.007))
    lathe(kit, "body", skin.at(24.62, 1.40), skin.normal(0, 1.4), [(0.014, 0), (0.014, 0.003), (0, 0.003)], STEEL, 10)
    # Its handle in a hollow, its lock, the rails on either side and the tread between them.
    skin.panel(kit, "body", round_rect(24.84, 1.55, 24.98, 1.66, 0.02), GAP, h=0.0012, step=(1, 1))
    skin.plate(kit, "body", round_rect(24.83, 1.62, 25.0, 1.65, 0.012), 0.012, STEEL, 0.022, edge=0.004, back=True)
    lathe(kit, "body", skin.at(24.88, 1.50), skin.normal(0, 1.5), [(0.018, 0), (0.018, 0.006), (0, 0.006)], STEEL, 12)
    z = skin.half(2.0) + 0.075
    for x in (24.52, 25.38):
        tube(kit, "body", [(x, 1.30, HALF_M - 0.01), (x, 1.295, z - 0.03), (x, 1.32, z), (x, 1.40, z), (x, 1.9, z), (x, 2.38, z), (x, 2.45, z), (x, 2.475, z - 0.03), (x, 2.47, HALF_M - 0.01)], 0.017, STEEL, 10, 4)
        for y in (1.30, 2.47):
            lathe(kit, "body", skin.at(x, y), skin.normal(0, y), [(0.034, 0), (0.034, 0.006), (0.018, 0.014)], STEEL, 14)
    box(kit, "body", d0 - 0.05, d1 - 0.02, 1.195, 1.225, HALF_M - 0.01, HALF_M + 0.05, STEEL, 0.006)
    # Two steps down to the ballast, in red frames.
    for x in (24.92, 25.20):
        tube(kit, "body", [(x, 0.90, 1.44), (x, 0.80, 1.46), (x, 0.40, 1.47)], 0.014, RED.but(grime=0.9), 8, 3)
    for y in (0.40, 0.74):
        box(kit, "body", 24.91, 25.21, y, y + 0.022, 1.36, 1.49, RED.but(grime=0.9), 0.005)
        box(kit, "body", 24.93, 25.19, y + 0.02, y + 0.027, 1.38, 1.48, STEEL.but(rough=0.45), 0.003)
    return holes


def hinges(kit, skin, x0, x1, y):
    """The bar a louvred cover hangs from, on its brackets."""
    z = lambda h: skin.side * (HALF_M + h)
    rod(kit, "body", (x0, y, z(0.03)), (x1, y, z(0.03)), 0.014, RED, 10)
    for x in (x0 + 0.03, x1 - 0.13):
        box(kit, "body", x, x + 0.1, y - 0.05, y + 0.035, z(-0.005), z(0.045), RED, 0.01)
        box(kit, "body", x + 0.03, x + 0.07, y - 0.11, y - 0.04, z(-0.005), z(0.03), RED, 0.008)


def louvred(kit, skin, x0, x1, y0, y1):
    """A cover of fine upright ribs, hung in front of the wall, over a flat hatch."""
    skin.panel(kit, "body", round_rect(x0 - 0.03, y0 - 0.03, x1 + 0.03, y1 + 0.02, 0), RED.but(colour="#5c0b0f", grime=0.9), h=0.0012, step=(3, 3))
    skin.plate(kit, "body", round_rect(x0, y0, x1, y1, 0.012), 0.022, RED, 0.012, edge=0.006, back=True)
    skin.ribs(kit, "body", x0 + 0.02, x1 - 0.02, y0 + 0.02, y1 - 0.02, 0.043, 0.017, RED, 0.033)
    hinges(kit, skin, x0 - 0.02, x1 + 0.02, y1 + 0.045)
    for x in ((x0 * 3 + x1) / 4, (x0 + 3 * x1) / 4):
        box(kit, "body", x - 0.05, x + 0.05, y0 - 0.05, y0 + 0.012, skin.side * (HALF_M - 0.002), skin.side * (HALF_M + 0.045), RED, 0.008)
    hatch = round_rect(x0 - 0.06, 1.22, x1 + 0.06, 3.26, 0.012)
    bolts(kit, skin, [(x, y) for x in (x0 - 0.035, x1 + 0.035) for y in (1.35, 1.75, 2.1)] + [(x0 + (x1 - x0) * t, 1.25) for t in (0.1, 0.5, 0.9)])
    return [skin.groove(kit, "body", hatch, GAP)]


def bolts(kit, skin, places, r=0.009):
    for x, y in places:
        lathe(kit, "body", skin.at(x, y), skin.normal(0, y), [(r, 0), (r, 0.004), (r * 0.6, 0.006), (0, 0.006)], STEEL.but(rough=0.5), 8)
