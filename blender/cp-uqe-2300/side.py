"""The two sides of a car, from the hem to where the ribs of the roof begin."""
import numpy as np

from lib.kit import box, grid, grown, lathe, plate, rod, round_rect, rounded, tube
from lib.ribs import bead, ribbed
from lib.skin import Skin

from plan import *  # noqa: F403

# One of the wide ribs of the side over their pitch: a flat bead whose upper edge is a slope and catches the light, and the flat between two.
FORM = [(0.0, 0.0), (0.02, 0.0), (0.045, 1.0), (0.41, 1.0), (0.54, 0.0)]
HIGH = 0.014
GRATED = Paint("#8f8f8b", 0.45, 0.6, 0.8)
SWITCH = Paint("#b9c9ae", 0.4, 0.1, 0.3)


def fine_ribs(kit, *a, **k):
    """They are wide enough to be seen in the lighter form too."""
    whole, kit.fine = kit.fine, 1.0
    ribbed(kit, *a, **k)
    kit.fine = whole


class Side(Skin):
    """A side of a car. What runs up along it keeps to its bend by a millimetre."""

    def __init__(self, side):
        super().__init__(side, half)

    def bent(self, path, closed=True, off=2.6e-3):
        return super().bent(path, closed, off)


# What stands upright on a side is cut at the same heights as what it stands beside, so that no slit opens between them.
LEVELS = [1.10, 1.25, 1.41, 1.57, 1.76, 1.95, 2.30, 2.70, 3.02]


def cut_at(path):
    """An outline with a corner more wherever it goes past one of these heights."""
    p, out = np.asarray(path, float), []
    for a, b in zip(p, np.roll(p, -1, 0)):
        t = sorted((y - a[1]) / (b[1] - a[1]) for y in LEVELS if min(a[1], b[1]) + 1e-4 < y < max(a[1], b[1]) - 1e-4)
        out += [a, *(a + (b - a) * q for q in t)]
    return np.array(out)


def car_side(kit, car, side):
    skin, length = Side(side), LENGTH[car]
    motor = car == "motor"
    runs = list(zip([0.0, *(d + FRAME_HALF for d in DOORS)], [*(d - FRAME_HALF for d in DOORS), length]))
    for i, (a, b) in enumerate(runs):
        last = i == len(runs) - 1
        foot(kit, skin, a, b, motor and last, first=i == 0, last=last)
        # Behind the bumper the ribs end upright, over it along the seam.
        end = (lambda y: np.where(y < 1.39, 22.78, steel_end(y) + 0.004)) if motor and last else b
        fine_ribs(kit, "body", skin, a, end, *RIBS, STAINLESS, PITCH, HIGH, form=FORM, taper=0.02, long=9)
        belts(kit, skin, a, float(steel_end(3.15)) if motor and last else b)
        for d in DOORS:
            for e in (-1, 1):
                if abs(d + e * FRAME_HALF - (b if e < 0 else a)) < 1e-6:
                    red_between(kit, skin, d + e * FRAME_HALF, e)
    holes = [glazed(kit, skin, x) for x in WINDOWS[car]] + [vent(kit, skin, x) for x in VENTS[car]]
    if side < 0 and motor:
        holes.append(lit_box(kit, skin, 8.21))
    if motor:
        holes += cab_side(kit, skin)
    wall(kit, skin, car, holes)
    for i, d in enumerate(DOORS):
        doorway(kit, skin, d, i)
    lettering(kit, skin, car)


def wall(kit, skin, car, holes):
    """The plain steel over the ribs, red about the doors."""
    length, y0, y1 = LENGTH[car], RIBS[1], CANT
    ends = [(float(steel_end(y0)) + 0.004, y0), (float(steel_end(y1)) + 0.004, y1)] if car == "motor" else [(length, y0), (length, y1)]
    outline = [(0.0, y0)]
    for d in DOORS:
        outline += [(d - FRAME_HALF, y0), (d - FRAME_HALF, FRAME_Y[1]), (d + FRAME_HALF, FRAME_Y[1]), (d + FRAME_HALF, y0)]
    outline += [*ends, (0.0, y1)]
    red = [(np.array([(d - RED_HALF, y0 - 0.01), (d + RED_HALF, y0 - 0.01), (d + RED_HALF, y1 + 0.01), (d - RED_HALF, y1 + 0.01)]), SIDE_RED) for d in DOORS]
    skin.panel(kit, "body", outline, STAINLESS.but(rough=0.36, grime=0.65), holes, red, step=(0.65, 0.24))
    # The sheets meet on a lap with rivets below the roof, and at a seam between two windows.
    skin.sweep(kit, "body", [(0.0, CANT - 0.012), (ends[1][0], CANT - 0.012)], [(-0.012, 0.0), (-0.011, 0.003), (0.012, 0.003)], STAINLESS, closed=False)
    if kit.fine > 0.5:
        for x in np.arange(1.05, ends[1][0] - (0.05 if car == "motor" else 1.0), 0.42):
            if min(abs(x - d) for d in DOORS) > RED_HALF and abs(x - 8.21) > 0.45 and abs(x - 14.45) > 0.30:
                stud(kit, skin, x, 3.505, 0.006)


def belts(kit, skin, a, b):
    """The narrow lap over the windows, red where the wall is."""
    cuts = sorted({a, b, *(c for d in DOORS for c in (d - RED_HALF, d + RED_HALF) if a < c < b)})
    for c, d in zip(cuts, cuts[1:]):
        red = min(abs((c + d) / 2 - q) for q in DOORS) < RED_HALF
        skin.sweep(kit, "body", [(c, sum(BELT) / 2), (d, sum(BELT) / 2)], [(-0.0185, 0.0), (-0.0170, 0.005), (0.0150, 0.005), (0.0185, 0.0)], SIDE_RED if red else PLAIN, closed=False, crease=30)


def red_between(kit, skin, x, way):
    """Red goes on between the ribs as far as the brush got."""
    rng = np.random.default_rng(int(x * 100) + (skin.side > 0))
    for k in range(9):
        y0, y1 = RIBS[0] + (k + 0.555) * PITCH, RIBS[0] + (k + 0.99) * PITCH
        if y1 > RIBS[1] - 0.004:
            y1 = RIBS[1] - 0.001
        far = x + way * (0.30 + rng.uniform(-0.03, 0.03))
        a, b = sorted((x + way * 0.021, far))
        r = (y1 - y0) * 0.49
        path = rounded([(a, y0), (b, y0), (b, y1), (a, y1)], [0, r, r, 0] if way > 0 else [r, 0, 0, r], 1)
        skin.panel(kit, "body", path, SIDE_RED, h=0.0012, step=(9, 9))


def stud(kit, skin, x, y, r, h=0.003, paint=PLAIN.but(rough=0.45, colour="#b0b0ae")):
    """The head of a rivet or a bolt, as four little faces that shine like a round one."""
    n = skin.normal(x, y)
    points = [*(skin.at(u, v, h) for u, v in ((x - r, y), (x, y - r), (x + r, y), (x, y + r))), skin.at(x, y, h + r * 0.5)]
    lean = [n + (p - points[4]) * 0.6 / r for p in points[:4]]
    kit.add("body", points, skin._way([(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4)]), paint, [*(q / np.linalg.norm(q) for q in lean), n])


def foot(kit, skin, a, b, front, first, last):
    """Two strips under the ribs with their rivets. The lower one is deeper at the ends of a car."""
    metal = PLAIN.but(grime=1)
    if front:
        b = 22.836
    top = lambda x: [(a, x), (b, x)]
    low = [(a, HEM)]
    if first:
        low = [(a, HEM - 0.06), (0.28, HEM - 0.06), (0.40, HEM)]
    if front:
        low += [(22.42, HEM), (22.665, 0.887), (22.836, 0.887)]
    elif last:
        low += [(b - 0.40, HEM), (b - 0.28, HEM - 0.06), (b, HEM - 0.06)]
    else:
        low += [(b, HEM)]
    skin.panel(kit, "body", low + [(b, LAP), (a, LAP)], metal, step=(2.9, 1), levels=BENDS)
    skin.panel(kit, "body", [*top(LAP - 0.004), (b, RIBS[0] + 0.0015), (a, RIBS[0] + 0.0015)], metal.but(rough=0.42), h=0.003, step=(2.9, 1), levels=BENDS)
    skin.sweep(kit, "body", top(LAP - 0.004), [(0.0, 0.003), (0.0, -0.002)] if skin.side > 0 else [(0.0, 0.003), (0.0, -0.002)], metal, closed=False)
    skin.sweep(kit, "body", low, [(0.0, 0.0), (0.001, -0.002), (0.001, -0.06)], metal, closed=False, crease=60)
    inner = [[(x, y, skin.side * (float(half(1.0)) - 0.06)) for x in (a, 22.60 if front else b)] for y in (HEM, 1.21)]
    grid(kit, "body", inner, UNDER, out=(0, 0, -skin.side), whole=True)
    deep = [p for p in low if p[1] < HEM - 1e-6]
    if deep:                                               # its back, where it hangs lower
        tri = [p for p in low if p[1] < HEM - 1e-6 or p[0] in (0.40, 22.42, b - 0.40)] + [(max(p[0] for p in low if p[1] <= HEM and (p[1] < HEM or p[0] in (0.40, b - 0.40))), HEM + 0.01), (min(p[0] for p in low if p[1] < HEM or p[0] in (0.40, 22.42, b - 0.40)), HEM + 0.01)]
        points = [(x, y, skin.side * (float(half(y)) - 0.014)) for x, y in tri]
        kit.add("body", points, [(0, i, i + 1)[::-skin.side] for i in range(1, len(points) - 1)], UNDER)
    if kit.fine > 0.5:
        for x in np.arange(a + 0.06, b - 0.03, 0.18):
            stud(kit, skin, x, 1.158, 0.0075)
        for x in np.arange(a + 0.12, b - 0.05, 0.79):
            stud(kit, skin, x, 1.028, 0.012)


def framed(kit, skin, pane, wide, proud, paint):
    """The frame round a pane, on from the rubber at its edge. Returns the hole it needs, whose edge lies just clear of its foot, or what bakes the shade would find it dark."""
    skin.sweep(kit, "body", pane, [(0.001, proud), (wide - 0.004, proud), (wide + 0.0008, 0.0003), (wide + 0.010, -0.004)], paint)
    return grown(pane, wide + 0.0015)


def glazed(kit, skin, x):
    """A window in its bolted frame, some with a bar where they open."""
    w, (y0, y1), r, wide = WINDOW["half"], WINDOW["y"], WINDOW["r"], WINDOW["wide"]
    a, b, c, d = x - w + wide, x + w - wide, y0 + wide, y1 - wide
    pane = round_rect(a, c, b, d, r - 0.075, 4)
    hole = framed(kit, skin, pane, wide, 0.011, FRAME)
    waving(kit, skin, pane, -0.010, x)
    skin.sweep(kit, "body", pane, [(-0.010, -0.009), (0.003, 0.0108)], RUBBER)
    if kit.fine > 0.5:
        s = wide / 2
        for u, v in [*((x + k * 0.24, q) for k in (-1, 1) for q in (y0 + s, y1 - s)), *((q, y0 + 0.22 + k * 0.30) for k in range(3) for q in (x - w + s, x + w - s))]:
            stud(kit, skin, u, v, 0.009, 0.011, STEEL.but(rough=0.55, metal=0.6, colour="#8d9091"))
    reveal(kit, skin, pane)
    if x in HOPPERS:
        skin.sweep(kit, "body", [(a, 2.785), (b, 2.785)], [(-0.017, -0.010), (-0.015, 0.0), (0.015, 0.0), (0.017, -0.010)], RUBBER.but(rough=0.5), closed=False, crease=40)
    return hole


def reveal(kit, skin, pane):
    """The depth of the wall round a window, as far as the lining."""
    skin.sweep(kit, "body", pane, [(0.0, -(HALF_M - 1.355)), (0.0, -0.028)], Paint("#6f6a5c", 0.8, 0, 0.2))


def waving(kit, skin, pane, h, x):
    """No two panes hang quite true, which is what breaks up the sky in them."""
    rng = np.random.default_rng(int(x * 1000) + (skin.side > 0))
    before = len(kit.meshes.get("glass", []))
    skin.panel(kit, "glass", pane, None, h=h, step=(3, 0.3))
    lean = rng.normal(0, 0.006, 2)
    for i in range(before, len(kit.meshes["glass"])):
        points, faces, paint, normals, crease = kit.meshes["glass"][i]
        n = normals + np.c_[lean[0] + 0.008 * (points[:, 0] - x), np.full(len(points), lean[1]), np.zeros(len(points))]
        kit.meshes["glass"][i] = (points, faces, paint, n / np.linalg.norm(n, axis=1, keepdims=True), crease)


def vent(kit, skin, x):
    """A grating of six bars in a thin frame."""
    w, y0, y1 = VENT
    hole = round_rect(x - w + 0.018, y0 + 0.018, x + w - 0.018, y1 - 0.018, 0)
    skin.sweep(kit, "body", hole, [(0, -0.05), (0, 0.006), (0.003, 0.009), (0.015, 0.009), (0.018, 0.0)], PLAIN)
    skin.panel(kit, "body", grown(hole, 0.002), DARK, h=-0.048, step=(3, 3))
    for k in range(6):
        y = y0 + 0.018 + (y1 - y0 - 0.036) * (k + 0.5) / 6
        z = [skin.at(x, y + dy, h) for dy, h in ((-0.013, 0.004), (0.006, -0.010), (-0.010, 0.006))]
        a, b = x - w + 0.018, x + w - 0.018
        grid(kit, "body", [[(q, p[1], p[2]) for q in (a, b)] for p in (*z, z[0])], GRATED, flip=skin.side > 0, crease=30, whole=True)
    return hole


def lit_box(kit, skin, x):
    """An oblong pane with a lamp behind it, on the left only."""
    pane = round_rect(x - 0.345, 3.262, x + 0.345, 3.400, 0.069, 6)
    skin.sweep(kit, "body", pane, [(0, -0.05), (0, 0.005), (0.004, 0.008), (0.016, 0.008), (0.020, 0.0)], RUBBER)
    skin.panel(kit, "glass", pane, None, h=-0.006, step=(3, 3))
    skin.panel(kit, "lit", grown(pane, 0.002), Paint("#ded3b4", grime=3.32 / 5), h=-0.045, step=(3, 3))
    return pane


def doorway(kit, skin, d, i):
    """The frame of a door with its two leaves, that go into the wall; the lamp and the step."""
    name, (y0, y1) = "right" if skin.side > 0 else "left", OPENING_Y
    outer = np.array([(d - FRAME_HALF, FRAME_Y[0]), (d + FRAME_HALF, FRAME_Y[0]), (d + FRAME_HALF, FRAME_Y[1]), (d - FRAME_HALF, FRAME_Y[1])])
    outer = cut_at(outer)
    opening = cut_at(rounded([(d - OPENING, y0), (d + OPENING, y0), (d + OPENING, y1), (d - OPENING, y1)], [0.09, 0.09, 0.045, 0.045], 2))
    skin.panel(kit, "body", outer, PLAIN, [grown(opening, 0.006)], h=0.013, step=(3, 9), levels=LEVELS)
    skin.sweep(kit, "body", outer, [(-0.0005, 0.013), (0.0, 0.0115), (0.0, -0.004)], PLAIN, crease=60)
    skin.sweep(kit, "body", opening, [(-0.006, -0.085), (-0.006, -0.012), (0.0, 0.008), (0.006, 0.013)], PLAIN.but(grime=1), crease=50)
    skin.sweep(kit, "body", [(d - FRAME_HALF, HEM), (d + FRAME_HALF, HEM)], [(0.0, 0.010), (0.001, -0.002), (0.001, -0.06)], PLAIN.but(grime=1), closed=False, crease=60)
    # Below the sill a lap goes on from the one beside the door.
    skin.sweep(kit, "body", [(d - FRAME_HALF, 1.145), (d + FRAME_HALF, 1.145)], [(-0.003, 0.010), (0.0, 0.017), (0.022, 0.017), (0.025, 0.010)], PLAIN, closed=False, crease=30)
    grid(kit, "body", [[(x, y, skin.side * (float(half(1.0)) - 0.06)) for x in (d - FRAME_HALF, d + FRAME_HALF)] for y in (HEM, 1.18)], UNDER, out=(0, 0, -skin.side), whole=True)
    back, face = -0.066, -0.030
    within = Side(skin.side)                          # the same from inside the car
    within.turn = -skin.side
    for s in (-1, 1):
        mesh = f"door-{name}-{'ahead' if s > 0 else 'behind'}"
        a, b = sorted((d + s * 0.012, d + s * (OPENING + 0.018)))
        leaf = cut_at(round_rect(a, y0 - 0.012, b, y1 + 0.016, 0))
        p, q = sorted((d + s * PANE[0], d + s * PANE[1]))
        light = cut_at(round_rect(p, PANE[2], q, PANE[3], 0.095, 3))
        rim = grown(light, 0.024)
        skin.panel(kit, mesh, leaf, LEAF, [rim], h=face, step=(3, 9), levels=LEVELS)
        within.panel(kit, mesh, leaf, LEAF.but(grime=0.1), [rim], h=-back, step=(3, 9), levels=LEVELS)
        skin.sweep(kit, mesh, leaf, [(0, face), (0, back)], LEAF)
        skin.sweep(kit, mesh, light, [(0.026, back - 0.001), (0, back - 0.001), (0, face + 0.004), (0.025, face + 0.003), (0.026, face - 0.002)], RUBBER)
        skin.panel(kit, f"{mesh}-glass", light, None, h=back + 0.022, step=(3, 0.5))
        edge = sorted((d, d + s * 0.012))
        pad(kit, mesh, skin, round_rect(edge[0], y0 - 0.010, edge[1], y1 + 0.014, 0), back, face - 0.003, RUBBER)
        if s > 0:                                          # and a tongue behind the other's, so that no light comes between them
            tongue = round_rect(d - 0.014, y0 - 0.010, d + 0.014, y1 + 0.014, 0)
            pad(kit, mesh, skin, tongue, back - 0.005, back - 0.001, RUBBER)
            within.panel(kit, mesh, tongue, RUBBER, h=0.005 - back, step=(3, 9), levels=LEVELS)
        # The two small grips one pulls it by.
        for y in (2.30, 2.44) if kit.fine > 0.5 else ():
            g = d + s * 0.085
            pad(kit, mesh, skin, round_rect(g - 0.016, y - 0.045, g + 0.016, y + 0.045, 0.012, 1), face, face + 0.010, IRON)
        # The button beside the door.
        k = d + s * 0.845
        lathe(kit, "body", skin.at(k, 2.125, 0.002), skin.normal(k, 2.125), [(0.040, 0), (0.038, 0.012), (0.024, 0.014)], STEEL.but(rough=0.4), 12)
        lathe(kit, "body", skin.at(k, 2.125, 0.002), skin.normal(k, 2.125), [(0.024, 0.013), (0, 0.017)], SWITCH, 12)
    # The lamp over it, in a black box.
    z = float(half(3.36))
    box(kit, "body", d - 0.045, d + 0.045, 3.302, 3.422, skin.side * (z - 0.01), skin.side * (z + 0.030), IRON.but(metal=0.1), 0.008)
    skin.panel(kit, f"lens-door-{name}{i}", round_rect(d - 0.034, 3.318, d + 0.034, 3.402, 0.010, 2), Paint("#d9a45c", 0.2, 0, 0.2), h=0.0395, step=(1, 1))
    # The yellow step under it, on brackets.
    w, near, out = 0.79, float(half(HEM)) - 0.12, 1.632
    plan_ = [(d - w, near), (d + w, near), (d + w, out - 0.085), (d + w - 0.085, out), (d - w + 0.085, out), (d - w, out - 0.085)]
    put = lambda u, v, h: np.stack([u, 0.928 + h, skin.side * v], -1)
    plate(kit, "body", plan_, 0.046, put, STEP, edge=0.004, back=True)
    if kit.fine > 0.5:
        for v in np.linspace(near + 0.18, out - 0.04, 3):   # ribbed for the foot
            box(kit, "body", d - w + 0.09, d + w - 0.09, 0.974, 0.979, skin.side * (v - 0.007), skin.side * (v + 0.007), STEP.but(colour="#a88018", grime=1), 0)
    for x in (d - 0.5, d + 0.5):
        box(kit, "body", x - 0.03, x + 0.03, 0.74, 0.93, skin.side * 1.18, skin.side * 1.30, UNDER, 0)
        box(kit, "body", x - 0.03, x + 0.03, 0.89, 0.93, skin.side * 1.18, skin.side * 1.56, UNDER, 0)


def pad(kit, mesh, skin, outline, h0, h1, paint):
    """A flat thing on a surface, or a strip of it in front of what is behind."""
    outline = cut_at(outline)
    skin.panel(kit, mesh, outline, paint, h=h1, step=(3, 9), levels=LEVELS)
    skin.sweep(kit, mesh, outline, [(0, h1), (0, h0)], paint)


def lettering(kit, skin, car):
    """Where the game writes: CP's mark by each door, the car's number, what it weighs, and how far apart its bogies are."""
    name, s = "right" if skin.side > 0 else "left", skin.side
    patch = lambda what, x, y, w, h, up=0.0030: skin.panel(kit, f"mark-{what}-{name}", round_rect(x - w / 2, y - h / 2, x + w / 2, y + h / 2, 0), None, h=up, step=(3, 0.12))
    for i, d in enumerate(DOORS):
        patch(f"cp{i}", d + s * 0.62, 3.365, 0.46, 0.264)
    if car == "motor":
        patch("uic", 8.21, 3.462, 0.80, 0.082)
        patch("tara", 0.50, 3.4995, 0.86, 0.050, 0.0055)
        if s > 0:
            patch("span", 14.45, 3.462, 0.52, 0.056)
    else:
        patch("tara", LENGTH[car] - 0.50, 3.4995, 0.86, 0.050, 0.0055)


def cab_side(kit, skin):
    """What is by the cab: on the right its door with two rails, on the left a sliding window; on both a small pane before it and the mirror."""
    corner = rounded([(21.712, 2.437), (21.985, 2.437), (22.015, 2.480), (21.775, 3.045), (21.712, 3.045)], [0.02, 0.03, 0.02, 0.03, 0.03], 4)
    skin.sweep(kit, "body", corner, [(0, -0.03), (0, 0.003), (0.012, 0.004), (0.016, 0.0)], RUBBER)
    skin.panel(kit, "body", grown(corner, 0.002), Paint("#0d1114", 0.08, 0, 0.2), h=-0.008, step=(3, 3))
    holes = [grown(corner, 0.010)]
    if skin.side < 0:
        a, b, c, d = 21.073, 21.552, 2.520, 3.268
        pane = round_rect(a, c, b, d, 0.05, 4)
        holes.append(framed(kit, skin, pane, 0.032, 0.010, PLAIN))
        skin.panel(kit, "glass", pane, None, h=-0.012, step=(3, 0.4))
        skin.sweep(kit, "body", pane, [(-0.012, -0.010), (-0.010, 0.0), (0.003, 0.0098)], RUBBER)
        skin.sweep(kit, "body", [(a + 0.235, c), (a + 0.235, d)], [(-0.008, -0.012), (-0.007, -0.006), (0.007, -0.006), (0.008, -0.012)], RUBBER, closed=False)
        reveal(kit, skin, pane)
        # What is left of two makers' badges.
        skin.panel(kit, "body", round_rect(21.150, 3.315, 21.440, 3.455, 0), PLAIN.but(colour="#8b8984", rough=0.6), h=0.002, step=(3, 3))
        for x in (21.222, 21.368):
            lathe(kit, "body", skin.at(x, 3.385, 0.002), skin.normal(x, 3.385), [(0.066, 0), (0.066, 0.0015), (0.050, 0.0015), (0.050, 0)], FRAME, 20)
    else:
        x0, x1, y0, y1 = 21.090, 21.545, 1.568, 3.285
        pane = round_rect(21.172, 2.532, 21.487, 3.170, 0.05, 4)
        holes.append(framed(kit, skin, pane, 0.028, 0.008, PLAIN))
        skin.panel(kit, "glass", pane, None, h=-0.012, step=(3, 0.4))
        skin.sweep(kit, "body", pane, [(-0.012, -0.010), (-0.010, 0.0), (0.003, 0.0078 if skin.side > 0 else 0.0098)], RUBBER)
        reveal(kit, skin, pane)
        ink = GAP.but(grime=0.3)
        up = rounded([(x0, RIBS[1]), (x0, y1), (x1, y1), (x1, RIBS[1])], [0, 0.05, 0.05, 0], 4)
        skin.sweep(kit, "body", up, [(-0.004, 0.0012), (0.004, 0.0012)], ink, closed=False)
        for x in (x0, x1):                                 # down through the ribs
            skin.sweep(kit, "body", [(x, y0), (x, RIBS[1])], [(-0.005, 0.0), (-0.005, HIGH + 0.001), (0.005, HIGH + 0.001), (0.005, 0.0)], ink, closed=False)
        skin.sweep(kit, "body", [(x0, y0), (x1, y0)], [(-0.006, 0.0), (-0.006, HIGH + 0.001), (0.006, HIGH + 0.001), (0.006, 0.0)], ink, closed=False)
        skin.panel(kit, "body", round_rect(x0 + 0.03, 2.13, x0 + 0.10, 2.19, 0.01, 2), IRON, h=0.004, step=(3, 3))
        for x, low, high in ((20.965, 1.262, 2.720), (21.565, 1.262, 2.460)):
            out = lambda y: skin.at(x, y, 0.075)
            ys = np.linspace(low + 0.03, high - 0.03, 7)
            tube(kit, "body", [skin.at(x, low, 0.0), skin.at(x, low + 0.004, 0.055), *(out(y) for y in ys), skin.at(x, high - 0.004, 0.055), skin.at(x, high, 0.0)], 0.013, STEEL.but(rough=0.35), 8, 2)
        # The foothold under it: a hole in the ribs, whose edge stands before them.
        well = round_rect(21.150, 1.218, 21.462, 1.330, 0.004, 1)
        skin.sweep(kit, "body", well, [(0.0, HIGH + 0.001), (0.0, HIGH + 0.005), (0.018, HIGH + 0.005), (0.018, 0.0)], PLAIN.but(grime=1))
        skin.panel(kit, "body", grown(well, 0.001), DARK, h=HIGH + 0.0012, step=(3, 3))
    mirror(kit, skin)
    return holes


def mirror(kit, skin):
    """The mirror on its bracket, seen along the side in every photograph there is, so it stays there; whether it folds is not known."""
    name, s = f"mirror-{'right' if skin.side > 0 else 'left'}", skin.side
    dark = Paint("#2b2e31", 0.45, 0.1, 0.5)
    y0, y1 = 2.408, 2.955
    near = s * (float(half(2.9)) + 0.045)
    case = rounded([(21.652, y0), (21.885, y0), (21.885, y1), (21.652, y1)], 0.045, 4)
    plate(kit, name, case, 0.062, lambda u, v, h: np.stack([u, v, near + s * h], -1), dark, edge=0.014, back=True)
    plate(kit, name, grown(case, -0.018), 0.002, lambda u, v, h: np.stack([u, v, near - s * h], -1), Paint("#c9cdd0", 0.05, 1.0, 0.1), edge=0)
    # Its arms: a short one at the head, and a rod down to a box on the side.
    at = lambda x, y, h: skin.at(x, y, h)
    tube(kit, "body", [at(21.965, 2.945, 0.0), at(21.955, 2.945, 0.06), (21.87, 2.945, near + s * 0.025)], 0.013, dark, 6, 2)
    box(kit, "body", 21.93, 21.985, 2.915, 2.975, s * float(half(2.945)), s * (float(half(2.945)) + 0.030), dark, 0.006)
    tube(kit, "body", [(21.86, 2.425, near + s * 0.025), (21.915, 2.425, near + s * 0.022), (21.918, 2.40, near + s * 0.018), (21.918, 2.31, near + s * 0.012)], 0.009, dark, 6, 2)
    box(kit, "body", 21.875, 21.960, 2.225, 2.312, s * float(half(2.27)), s * (float(half(2.27)) + 0.070), Paint("#6f706c", 0.5, 0.4, 0.8), 0.008)
