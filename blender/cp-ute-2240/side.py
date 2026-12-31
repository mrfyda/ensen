"""The two sides of a car, from the hem of the skirt to the middle of the roof."""
import numpy as np

from lib.kit import box, grid, grown, lathe, rod, round_rect
from lib.openings import hopper, panes
from lib.ribs import bead, ribbed, strip
from lib.skin import Skin

from plan import *  # noqa: F403

PITCH = 0.0378


def car_side(kit, car, side):
    p, skin = CARS[car], Skin(side, half)
    (x0, x1), doors, half_gap = p["ends"], p["doors"], BOGIE_GAP / 2
    mid = BOGIE_IN[car] + half_gap
    edges = [x0, *(d + s * BAY for d in doors for s in (-1, 1)), x1]
    last = len(edges) - 2
    for i in range(0, len(edges), 2):
        a, b = edges[i], edges[i + 1]
        # What of a run stands above the doors' turn is shorter there.
        wide = lambda w: (a + (w - BAY) * (i > 0), b - (w - BAY) * (i < last))
        ribbed(kit, "body", skin, a, b, *RIBS, STAINLESS)
        bead(kit, "body", skin, a, b, *SILL, PLAIN, 0.016)
        e = b + 0.036 * (b == STEEL_END)                       # on to the apron
        bead(kit, "body", skin, a, e, BELT[0], BELT[1], PLAIN, 0.018)
        skin.panel(kit, "body", [(a, SKIRT), (e, SKIRT), (e, BELT[0]), (a, BELT[0])], PLAIN.but(grime=1.0), step=(2.9, 1))
        c, d = wide(BAY_WIDE)
        skin.panel(kit, "body", [(c, YELLOW_Y[0]), (d, YELLOW_Y[0]), (d, YELLOW_Y[1]), (c, YELLOW_Y[1])], YELLOW, h=0.006, step=(1.4, 1))
        bead(kit, "body", skin, c, d, *HEAD, PLAIN, 0.018)
        for x in ([a] if i else []) + ([b] if i < last else []) + ([x0 + 0.05] if not i else []) + ([x1 - 0.05] if i == last and car == "motor" else []):
            strip(kit, "body", skin, x + (0.013 if x == a else -0.013 if x == b else 0), *RIBS, PLAIN)
        skirt(kit, skin, car, a, b, [q for q in (mid - half_gap, mid + half_gap) if a - 3 < q < b + 3])
    for d in doors:
        doorway(kit, skin, car, d)
    windows(kit, skin, car, side)
    lettering(kit, skin, car)
    if car == "cab":
        cab_side(kit, skin, side)
    # The roof: a bead for a gutter, then ribs all the way up.
    bead(kit, "body", skin, x0, x1, YELLOW_Y[1] - 0.006, GUTTER + 0.002, PLAIN, 0.022)
    roof_side(kit, side, x0, x1)


def lettering(kit, skin, car):
    """Where the game writes: the car's number, what may be brought in at a door, and on the left that the car is cooled."""
    name = "right" if skin.side > 0 else "left"
    patch = lambda what, x, y, w, h, up: skin.panel(kit, f"mark-{what}-{name}", round_rect(x - w / 2, y - h / 2, x + w / 2, y + h / 2, 0), None, h=up, step=(3, 3))
    if car == "motor":
        patch("uic", 18.18 if skin.side > 0 else 4.44, 3.125, 0.88, 0.124, 0.0085)
        return
    patch("uic", 18.75, 3.115, 0.88, 0.124, 0.0085)
    patch("signs", 13.98 if skin.side > 0 else 16.12, 2.49, 0.2167, 0.75, 0.0055)
    if skin.side < 0:
        patch("air", 16.66, 3.125, 0.58, 0.14, 0.0085)


class Roof(Skin):
    """The roof over (x, metres along its arc from the gutter up)."""

    def __init__(self, side):
        super().__init__(side, half)
        y = np.r_[np.linspace(GUTTER, CANT, 6), CANT + (ROOF_M - CANT) * np.sin(np.linspace(0, np.pi / 2, 260))[1:]]
        z = half(y)
        z[-1] = 0
        self.y, self.z = y, z
        self.along = np.r_[0, np.cumsum(np.hypot(np.diff(y), np.diff(z)))]
        self.top = self.along[-1]

    def base(self, u, v):
        return np.stack([u, np.interp(v, self.along, self.y), self.side * np.interp(v, self.along, self.z)], -1)

    def normal(self, u, v):
        u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float))
        e = 0.03
        a, b = np.clip(v - e, 0, None), np.clip(v + e, None, self.top)
        dy, dz = np.interp(b, self.along, self.y) - np.interp(a, self.along, self.y), np.interp(b, self.along, self.z) - np.interp(a, self.along, self.z)
        dy = np.where(v > self.top - 0.01, 0, dy)
        n = np.stack([np.zeros_like(dy), -dz, self.side * dy], -1)
        return n / np.linalg.norm(n, axis=-1, keepdims=True)

    def at_y(self, y):
        return float(np.interp(y, self.y, self.along))


def roof_side(kit, side, x0, x1):
    roof = Roof(side)
    end = x1
    if x1 == STEEL_END:                                    # a hand's breadth in under the edge of the moulded front
        z = lambda v: np.interp(v, roof.along, roof.z)
        end = lambda v: np.where(z(v) > 1.40, 21.68, np.interp(z(v), [0.80, 0.852, 1.02, 1.16, 1.28, 1.35], [22.56, 22.54, 22.40, 22.16, 21.84, 21.66]))
    ribbed(kit, "body", roof, x0, end, 0.0, roof.top, ROOFING, PITCH)


def skirt(kit, skin, car, a, b, bogies):
    """The skirt between two doors, cut away over the bogies."""
    p, over = CARS[car], OVER_BOGIE[car]
    if car == "cab" and b == STEEL_END:
        b = STEEL_END + 0.034
    marks = sorted({a, b, *(x for q in bogies for x in (max(a, q - p["cut"]), min(b, q + p["cut"])) if a < x < b)})
    strips = []
    for c, d in zip(marks, marks[1:]):
        low = over if any(abs((c + d) / 2 - q) < p["cut"] for q in bogies) else HEM
        n = max(2, round((SKIRT - low) / PITCH))
        # Whole ribs, so that those over a bogie go on into those beside it.
        ribbed(kit, "body", skin, c, d, SKIRT - n * PITCH, SKIRT, STAINLESS, PITCH)
        foot = SKIRT - n * PITCH
        skin.sweep(kit, "body", [(c, foot), (d, foot)], [(-0.012, -0.05), (-0.012, 0.010), (-0.010, 0.012), (0.008, 0.012), (0.010, 0.010), (0.010, -0.05), (-0.012, -0.05)], PLAIN.but(grime=1), closed=False, capped=True)
        strips += [(c, foot), (d, foot)]
        inner = [y for y in (foot, *FOOT, 1.06) if y >= foot]
        grid(kit, "body", [[(x, y, skin.side * (float(half(y)) - 0.05)) for x in (c, d)] for y in inner] + [[(x, 1.06, skin.side * 1.48) for x in (c, d)]], UNDER, out=(0, 0, -skin.side), whole=True)
    for (x, f), (_, g) in zip(strips[1::2], strips[2::2]):          # where it is cut, the edge of the sheet and what is behind it
        rows = [[(x, y, skin.side * (float(half(y)) + h)) for h in (0.008, -0.05)] for y in sorted((f, g))]
        for out in (-1, 1):
            grid(kit, "body", rows, PLAIN.but(grime=1), out=(out, 0, 0), whole=True)
    for x in {round(x, 4) for x, _ in strips}:
        foot = min(f for y, f in strips if abs(y - x) < 1e-3)
        strip(kit, "body", skin, x + (0.013 if x == round(a, 4) else -0.013 if x == round(b, 4) else 0), foot - 0.012, SKIRT, PLAIN, levels=FOOT)
    for x in p["joints"]:
        if a < x < b:
            foot = min(f for (y, f), (z, _) in zip(strips[::2], strips[1::2]) if y <= x <= z)
            for s in (-1, 1):
                strip(kit, "body", skin, x + s * 0.017, foot - 0.012, SKIRT + 0.002, PLAIN, wide=0.018, high=0.014, levels=FOOT)
            skin.panel(kit, "body", [(x - 0.012, foot), (x + 0.012, foot), (x + 0.012, SKIRT), (x - 0.012, SKIRT)], GAP, h=0.0095, step=(3, 0.1), levels=FOOT)


def windows(kit, skin, car, side):
    """The bands of glass in their black frames, and the film between them and the doors."""
    p = CARS[car]
    for k, (g0, g1, joints) in enumerate(p["glazing"]):
        a, b = g0 - 0.045, g1 + 0.02 if g1 > 22 and car == "cab" else g1 + 0.045
        pane = round_rect(g0, GLASS[0], g1, GLASS[1], 0.006, 1)
        outer = np.array([(a, BAND[0]), (b, BAND[0]), (b, BAND[1]), (a, BAND[1])])
        skin.panel(kit, "body", outer, FRAME, [grown(pane, 0.004)], h=0.004, step=(9, 1))
        skin.sweep(kit, "body", pane, [(0, -0.045), (0, 0.002), (0.005, 0.004)], RUBBER)
        panes(kit, skin, g0 - 0.008, g1 + 0.008, GLASS[0] - 0.008, GLASS[1] + 0.008, joints, RUBBER, 11 + 5 * k + side, h=-0.004, gap=0.009)
        if kit.fine > 0.5:                                  # the screws that hold it
            for x in np.arange(g0 + 0.14, g1 - 0.05, 0.291):
                for y in ((BAND[0] + GLASS[0]) / 2, (BAND[1] + GLASS[1]) / 2):
                    lathe(kit, "body", skin.at(x, y, 0.004), skin.normal(0, y), [(0.0075, 0), (0, 0.003)], STEEL.but(rough=0.5), 5, crease=180)
        # On to the door, where the film ends on a slant, or to the end of the car.
        for x, way in ((a, -1), (b, 1)):
            near = [d for d in p["doors"] if 0 < (d - x) * way < 2]
            if near:
                d = near[0]
                e, t = d - way * (BAY - 0.0), d - way * (BAY_WIDE - 0.02)
                q = x - way * 0.006
                film = np.array([(q, BAND[0]), (e, BAND[0]), (e, BAY_TURN[0]), (t, BAND[1]), (q, BAND[1])])
                skin.panel(kit, "body", film if way > 0 else film[::-1], FILM, h=0.003, step=(3, 3))
            else:
                e = p["ends"][0 if way < 0 else 1]
                if abs(e - x) > 0.02:
                    q0, q1 = sorted((e, x - way * 0.006))
                    skin.panel(kit, "body", [(q0, BAND[0]), (q1, BAND[0]), (q1, BAND[1]), (q0, BAND[1])], PLAIN, h=0.002, step=(3, 3))
    if car == "motor" or side < 0:
        for x in ((17.68, 18.615),) if car == "motor" else ((18.24, 19.15),):
            hopper(kit, skin, *x, 2.553, 2.784, FRAME, wide=0.028, h=-0.004, r=0.02)
    # The lamps and the vent in the yellow at each door, and the grille.
    for d in p["doors"]:
        for s in (-1, 1):
            x, z = d + s * (1.28 if side > 0 else 1.10), skin.side * (HALF_M + 0.006)
            if s != side:                                   # the lamps on the left as one looks at the door
                for y in (3.085, 3.155):
                    box(kit, "body", x - 0.055, x + 0.055, y - 0.028, y + 0.028, z, z + skin.side * 0.035, Paint("#c9c6bd", 0.2, 0.1, 0.4), 0.010)
                    skin.panel(kit, f"lens-door-{'right' if side > 0 else 'left'}{p['doors'].index(d)}", round_rect(x - 0.048, y - 0.021, x + 0.048, y + 0.021, 0.008, 2), Paint("#d9a45c", 0.2, 0, 0.2), h=0.0425, step=(1, 1))
            else:
                box(kit, "body", x - 0.05, x + 0.05, 3.045, 3.2, z, z + skin.side * 0.022, DARK, 0.004)
                for i in range(4):
                    box(kit, "body", x - 0.055, x + 0.055, 3.052 + i * 0.039, 3.074 + i * 0.039, z + skin.side * 0.01, z + skin.side * 0.034, FRAME, 0.004)
    g0, g1 = p["grille"]
    skin.plate(kit, "body", round_rect(g0, 3.02, g1, 3.225, 0.006, 1), 0.016, FRAME, 0.004, holes=[round_rect(g0 + 0.02, 3.038, g1 - 0.02, 3.207, 0.004, 1)], edge=0.003)
    skin.panel(kit, "body", round_rect(g0 + 0.01, 3.03, g1 - 0.01, 3.215, 0), DARK, h=0.0075, step=(3, 3))
    for i in range(5):
        skin.rib(kit, "body", [(g0 + 0.02, 3.054 + i * 0.034), (g1 - 0.02, 3.054 + i * 0.034)], 0.022, 0.010, FRAME, 0.0075)


def doorway(kit, skin, car, d):
    """The bay of plain steel, the opening in it, the leaf that hangs before that, and the step."""
    side = skin.side
    a, b = BAY + 0.004, BAY_WIDE + 0.004                    # a little over what ends at it
    edge = [(d - a, HEM - 0.03), (d + a, HEM - 0.03), (d + a, BAY_TURN[0]), (d + b, BAY_TURN[1]), (d + b, GUTTER - 0.016), (d - b, GUTTER - 0.016), (d - b, BAY_TURN[1]), (d - a, BAY_TURN[0])]
    post = Post(side)
    way_in = round_rect(d - OPENING, LEAF_Y[0] + 0.02, d + OPENING, LEAF_Y[1] - 0.05, 0.02)
    well = round_rect(d - OPENING, HEM + 0.01, d + OPENING, LEAF_Y[0] - 0.03, 0.01)
    post.panel(kit, "body", edge, PLAIN, [way_in, well], h=0.012, step=(3, 3))
    post.sweep(kit, "body", edge, [(-0.0005, 0.012), (0.0, 0.010), (0.0, -0.02)], PLAIN, crease=60)
    post.sweep(kit, "body", way_in, [(0, -0.10), (0, 0.012)], PLAIN)
    # Where the skirt curves away from the posts, a gusset closes the gap.
    for s in (-1, 1):
        ys = np.array([HEM - 0.03, *FOOT, SKIRT])
        x = d + s * BAY
        rows = [[(x, y, side * float(half(y) - 0.02)), (x, y, side * (HALF_M + 0.012))] for y in ys]
        for out in (-1, 1):
            grid(kit, "body", rows, PLAIN, out=(out, 0, 0), whole=True)
    # The step behind the hem: a dark box with the plate one treads on.
    post.sweep(kit, "body", well, [(0, -0.28), (0, 0.012)], UNDER)
    post.panel(kit, "body", grown(well, 0.004), UNDER.but(colour="#4a443c"), h=-0.28, step=(3, 3))
    z = side * HALF_M
    box(kit, "body", d - BAY, d + BAY, HEM - 0.005, 1.05, z - side * 0.30, z - side * 0.282, UNDER, 0)
    box(kit, "body", d - BAY, d + BAY, HEM - 0.03, HEM + 0.008, z - side * 0.30, z - side * 0.002, UNDER, 0)
    box(kit, "body", d - BAY, d + BAY, 1.04, 1.06, side * 1.45, z + side * 0.0118, UNDER, 0)
    box(kit, "body", d - 0.60, d + 0.60, 0.598, 0.632, z - side * 0.22, z + side * 0.055, STEP, 0.008)
    box(kit, "body", d - 0.56, d + 0.56, 0.632, 0.637, z - side * 0.20, z + side * 0.045, STEP.but(colour="#b98d18", grime=1), 0)
    # The rail the leaf runs in, over it.
    box(kit, "body", d - BAY_WIDE + 0.02, d + BAY_WIDE - 0.02, 3.135, 3.215, z, z + side * 0.075, PLAIN, 0.010)

    name = "right" if side > 0 else "left"
    mesh, out = f"door-{name}-behind", LEAF_OUT
    leaf, field = round_rect(d - LEAF, LEAF_Y[0], d + LEAF, LEAF_Y[1], 0.012), round_rect(d - FIELD, LEAF_Y[0] + 0.045, d + FIELD, LEAF_Y[1] - 0.06, 0.004, 1)
    w, y0, y1 = PANE
    light = round_rect(d - w, y0, d + w, y1, 0.13, 5)
    rim = grown(light, 0.03)
    thick = 0.034
    post.plate(kit, mesh, leaf, thick, PLAIN, out - thick, holes=[rim], edge=0.004, back=True)
    post.panel(kit, mesh, field, YELLOW, [rim], h=out + 0.0008, step=(3, 0.5))
    post.sweep(kit, mesh, light, [(0.034, out - thick - 0.002), (0, out - thick - 0.002), (0, out + 0.002), (0.006, out + 0.006), (0.026, out + 0.006), (0.034, out - 0.004)], RUBBER)
    post.panel(kit, f"{mesh}-glass", light, None, h=out - 0.010, step=(3, 0.5))
    # Soft rubber all round, on to the bay.
    post.sweep(kit, mesh, grown(leaf, -0.008), [(0.004, out - thick + 0.001), (0.004, 0.013)], RUBBER)
    hw, a, b = MARK
    post.panel(kit, f"{mesh}-mark{CARS[car]['doors'].index(d)}", round_rect(d - hw, a, d + hw, b, 0), None, h=out + 0.0028, step=(3, 3))
    # The button beside it.
    k = d + 0.794 * (1 if side < 0 else -1)
    lathe(kit, "body", post.at(k, 2.136, 0.003), post.normal(0, 2.136), [(0.040, 0), (0.040, 0.010), (0.034, 0.014), (0.020, 0.014), (0.018, 0.018), (0, 0.019)], Paint("#d9a413", 0.4, 0, 0.3), 16)


class Post(Skin):
    """A door's bay is upright down to its foot."""

    def __init__(self, side):
        super().__init__(side, lambda y: np.where(np.asarray(y, float) < CANT, HALF_M, half(y)))


def mirror(kit, side):
    """The mirror in its housing, folded against the side as it is under way. With the doors open it stands out where the platform is (2279)."""
    name, z = f"mirror-{'right' if side > 0 else 'left'}", lambda h: side * (HINGE[1] + h)
    y0, y1, dark = 2.440, 2.884, Paint("#34302f", 0.5, 0.1, 0.5)
    box(kit, name, 22.390, HINGE[0], y0, y1, z(-0.022), z(0.052), dark, 0.008)
    box(kit, name, 22.408, HINGE[0] - 0.018, y0 + 0.018, y1 - 0.018, z(-0.0235), z(-0.021), Paint("#c9cdd0", 0.04, 1.0, 0.1), 0)
    kit.hinges[name] = dict(x=HINGE[0], z=side * HINGE[1], inDeg=0, outDeg=side * MIRROR_OUT, withDoors=True)
    # It turns on a pin between lugs, on the left before a plate.
    if side < 0:
        box(kit, "body", 22.612, 22.704, 2.455, 2.900, side * 1.60, z(-0.030), dark, 0.006)
    rod(kit, "body", (HINGE[0], 2.42, z(0)), (HINGE[0], 2.925, z(0)), 0.009, dark, 8)
    for y in (2.425, 2.905):
        box(kit, "body", HINGE[0] - 0.02, HINGE[0] + 0.035, y - 0.012, y + 0.012, side * 1.595, z(0.014), dark, 0.003)


def cab_side(kit, skin, side):
    """The cab's sliding window, the mirror, and what is let into the steel on the left."""
    x0, x1, y0, y1 = 21.444, 21.825, 2.08, 2.714
    for q0, q1 in ((y0, y1), (y0, 2.453)):
        skin.sweep(kit, "body", round_rect(x0 + 0.018, q0 + 0.018, x1 - 0.018, q1 - 0.018, 0.006, 1), [(0, -0.006), (0, 0.010), (0.003, 0.012), (0.017, 0.012), (0.018, 0.010), (0.018, -0.006)], FRAME)
    mirror(kit, side)
    box(kit, "body", 22.50, 22.70, 1.06, 1.10, side * 1.30, side * 1.585, UNDER, 0)
    box(kit, "body", 22.585, 22.603, 1.15, 1.32, side * 1.48, side * 1.6085, GAP, 0)
    if side < 0:
        # A hatch in the ribs under the window, and the button for who needs the ramp.
        for x in (21.905, 21.943, 21.302, 21.340):
            strip(kit, "body", skin, x, *RIBS, PLAIN, wide=0.024, high=0.014)
        for x in (21.924, 21.321):
            skin.panel(kit, "body", [(x - 0.01, RIBS[0]), (x + 0.01, RIBS[0]), (x + 0.01, RIBS[1]), (x - 0.01, RIBS[1])], GAP, h=0.0095, step=(3, 3))
        box(kit, "body", 15.815, 15.92, 1.385, 1.50, side * HALF_M, side * (HALF_M + 0.020), PLAIN, 0.004)
        lathe(kit, "body", (15.868, 1.443, side * (HALF_M + 0.020)), (0, 0, side), [(0.030, 0), (0.030, 0.006), (0.022, 0.009), (0, 0.010)], Paint("#1f7a4a", 0.4, 0, 0.3), 16)
    # A small plate with holes near the end of the skirt.
    box(kit, "body", 22.36, 22.45, 0.93, 1.05, side * (float(half(1.0)) - 0.01), side * (float(half(1.0)) + 0.018), PLAIN, 0.004)
