"""The two sides, with their windows, doors and roof. Both have the same places along them, each told from its own end (`X`); only on the left
are the windows of the toilet closed."""
import numpy as np

from lib.kit import _area, box, grid, grown, lathe, plate, rod, round_rect, rounded, tube
from lib.ribs import bead, ribbed
from lib.skin import Skin

from plan import *  # noqa: F403

RIB = 0.076                                                # of the crown of the roof, counted in [6]
LEAF_IN, LEAF_THICK = -0.05, 0.032
FOLDED = 84                                                 # degrees; ASSUMED
RISER_Z, SLOT = 1.14, 0.10                                  # the step inside a door [4], and beside its jamb room for the folded leaves


class Side(Skin):
    """Upright all the way."""

    def __init__(self, side):
        super().__init__(side, lambda y: np.full(np.shape(y), HALF_M))
        self.m = -side

    def X(self, *xs):
        """Places along this side, in order."""
        out = sorted(x * self.m for x in xs)
        return out[0] if len(out) == 1 else out

    def path(self, points):
        p = np.asarray(points, float) * [self.m, 1]
        return p if _area(p) > 0 else p[::-1]

    def rect(self, x0, x1, y0, y1, r, steps=5):
        a, b = self.X(x0, x1)
        return round_rect(a, y0, b, y1, r, steps)


def name(side):
    return "right" if side > 0 else "left"


def car_side(kit, side):
    skin = Side(side)
    droop = lambda x0, x1: [(x0, HEM), (x0 + 0.13, HEM_LOW), (x1 - 0.13, HEM_LOW), (x1, HEM)]
    foot = [(-STEEL_END, HEM - 0.03), *droop(-7.464, -6.033)[1:], *droop(5.218, 6.638), (STEEL_END, HEM)]
    outline = skin.path([*foot, (STEEL_END, 3.33), (-STEEL_END, 3.33)])
    holes = [skin.rect(a, b, *WINDOW_Y, WINDOW_R) for k, (a, b) in enumerate(WINDOWS) if side > 0 or k < 5]
    a, b, c, d = SMALL_WINDOW
    holes.append(skin.rect(a, b, c, d, 0.10))
    a, b, c, d = DRIVERS_WINDOW
    holes.append(skin.rect(a, b, c, d, 0.17))
    ways = [skin.path(rounded([(a, SILL), (b, SILL), (b, DOOR_Y[1]), (a, DOOR_Y[1])], [0, 0, 0.09, 0.09])) for a, b in DOORS]
    zones = [(skin.rect(-STEEL_END, STEEL_END, *y, 0), paint) for y, paint in ((ORANGE_Y, SIDE_ORANGE), (RED_Y, SIDE_RED), (LINE_Y, SIDE_ORANGE))]
    skin.panel(kit, "body", outline, STEEL_SIDE, holes + ways, zones, step=(1.2, 0.3))
    # The edge of the sheet along the foot.
    line = np.array(foot) * [skin.m, 1]
    line = line if skin.m > 0 else line[::-1]
    skin.sweep(kit, "body", line, [(0, 0), (0, -0.05)], STEEL_SIDE.but(grime=1), closed=False)
    for x0, x1 in ((-7.43, -6.04), (5.23, 6.63)):           # its back at the doors, where it hangs lowest
        back = skin.path([(x0, 1.10), *[(x0, 1.02)] * (x0 < 0), (x0 + 0.13 * (x0 > 0) + 0.10 * (x0 < 0), HEM_LOW + 0.002), (x1 - 0.13, HEM_LOW + 0.002), (x1, 1.10)])
        inner = Side(side)
        inner.turn = -side
        inner.panel(kit, "body", back, UNDER, ways, h=0.004, step=(3, 3))
    runs(kit, skin)
    for k, (a, b) in enumerate(WINDOWS):
        if side < 0 and k > 4:
            closed(kit, skin, a, b)
        else:
            h = window(kit, skin, skin.rect(a, b, *WINDOW_Y, WINDOW_R))
            if k == 0:                                      # seats kept free for who needs them [5]
                skin.panel(kit, f"mark-seats-{name(side)}", skin.rect(4.31, 4.60, 2.535, 2.885, 0), None, h=h + 0.0025, step=(3, 3))
    a, b, c, d = SMALL_WINDOW
    window(kit, skin, skin.rect(a, b, c, d, 0.10), sash=True)
    q = skin.X(a - 0.02, b + 0.02)
    box(kit, "body", *q, 3.046, 3.058, side * HALF_M, side * (HALF_M + 0.022), BRIGHT, 0.002)
    drivers_window(kit, skin)
    for k, way in enumerate(ways):
        doorway(kit, skin, k, way)
    fittings(kit, skin)
    for x in (-3.86, -0.52, 2.0) if side < 0 else (-2.9, 0.4, 3.6):   # where the sheets at the foot meet
        skin.line(kit, "body", [(skin.X(x), 1.062), (skin.X(x), 1.16)], GAP, wide=0.005)
    roof_side(kit, side)


def runs(kit, skin):
    """The pressed lines along the side; the lower ones stop before the doors."""
    ends = [(-STEEL_END + 0.03, DOORS[1][0] - 0.10), (DOORS[1][1] + 0.10, DOORS[0][0] - 0.10), (DOORS[0][1] + 0.10, STEEL_END - 0.03)]
    for i, (y0, y1) in enumerate(BEADS):
        for a, b in [(-STEEL_END + 0.02, STEEL_END - 0.02)] if i > 3 else ends:
            bead(kit, "body", skin, *skin.X(a, b), y0, y1, BRIGHT, 0.007 if i < 5 else 0.004)
    for a, b in ends:
        skin.line(kit, "body", [(x, 1.127) for x in skin.X(a - 0.03, b + 0.03)], GAP.but(colour="#4a4640"), wide=0.004)
    (a, b), mid = skin.X(-STEEL_END - 0.01, STEEL_END + 0.01), sum(GUTTER) / 2
    skin.sweep(kit, "body", [(a, mid), (b, mid)], [(-0.023, -0.016), (-0.019, 0.013), (-0.012, 0.024), (0.012, 0.024), (0.019, 0.013), (0.021, 0)], STEEL_SIDE.but(grime=1), closed=False, crease=40, capped=True)


def window(kit, skin, outer, sash=False):
    """A pane in black rubber; the one beside a door has a bright sash that lets down."""
    pane = grown(outer, -RUBBER_WIDE)
    w, h = RUBBER_WIDE, -0.014
    skin.sweep(kit, "body", pane, [(0, -0.10), (0, h + 0.008), (0.008, 0.005), (w - 0.012, 0.007), (w - 0.002, 0.003), (w + 0.005, -0.003)], RUBBER)
    if sash:
        skin.sweep(kit, "body", grown(pane, -0.030), [(-0.004, h - 0.012), (0, h + 0.006), (0.024, h + 0.006), (0.031, h - 0.006)], BRIGHT)
    skin.panel(kit, "glass", grown(pane, 0.003), None, h=h, step=(3, 3))
    return h


def closed(kit, skin, a, b):
    """A sheet where a window was, in a thin bright frame, as on the renewed 333."""
    sheet = skin.rect(a, b, *WINDOW_Y, WINDOW_R)
    skin.panel(kit, "body", grown(sheet, -0.012), STEEL_SIDE.but(grime=0.6, rough=0.4), h=0.003, step=(3, 3))
    skin.sweep(kit, "body", sheet, [(-0.014, 0.002), (-0.012, 0.006), (-0.002, 0.006), (0, 0)], BRIGHT)


def drivers_window(kit, skin):
    a, b, c, d = DRIVERS_WINDOW
    outer = skin.rect(a, b, c, d, 0.17, 7)
    pane = grown(outer, -0.058)
    skin.sweep(kit, "body", pane, [(0, -0.09), (0, -0.055), (0.022, -0.050), (0.030, 0.004), (0.038, 0.012), (0.052, 0.012), (0.058, 0)], ALU.but(colour="#a9a7a2"))
    skin.sweep(kit, "body", grown(pane, -0.020), [(0, -0.060), (0.004, -0.050), (0.022, -0.050)], RUBBER)
    skin.panel(kit, "glass", grown(pane, 0.002), None, h=-0.062, step=(3, 3))
    # A strip bent over its top keeps the rain off.
    over = grown(outer, 0.022)
    top = over[over[:, 1] > 2.84]
    i = int(np.argmax(np.linalg.norm(np.diff(np.vstack([top, top[:1]]), axis=0), axis=1)))
    top = np.vstack([top[i + 1:], top[:i + 1]])
    skin.sweep(kit, "body", top, [(-0.004, 0), (-0.004, 0.030), (0.004, 0.030), (0.004, 0)], ALU.but(colour="#a9a7a2"), closed=False, capped=True)


def doorway(kit, skin, k, way):
    side, (a, b) = skin.side, DOORS[k]
    f, z = DOOR_FRAME, side * HALF_M
    ring = np.asarray(way)
    # The pressed frame round the opening, up one jamb, over and down the other.
    x0, x1 = skin.X(a, b)
    jambs = np.array([(x1, SILL), *[p for p in ring if p[1] > SILL + 0.01], (x0, SILL)])
    skin.sweep(kit, "body", jambs, [(0, -0.12), (0, 0.004), (0.006, 0.011), (f - 0.014, 0.011), (f - 0.004, 0.006), (f, 0)], STEEL_SIDE.but(grime=0.5), closed=False, capped=True)
    box(kit, "body", x0 - f, x1 + f, SILL - 0.014, SILL + 0.002, z - side * 0.13, z + side * 0.030, BRIGHT, 0.004)
    box(kit, "body", x0 - 0.02, x1 + 0.02, SILL - 0.055, SILL - 0.014, z - side * 0.02, z + side * 0.018, YELLOW, 0.004)
    # A strip over the frame that leads the rain away.
    box(kit, "body", x0 - f - 0.02, x1 + f + 0.02, 3.128, 3.146, z, z + side * 0.022, STEEL_SIDE, 0.004)
    leaves(kit, skin, k)
    # The well inside: its floor, the step up, and the walls beside it.
    way_ = 1 if k == 0 else -1                             # towards the end of the car, along this side
    jamb, slot = (b, b - SLOT) if way_ > 0 else (a, a + SLOT)
    e = 1 if skin.X(jamb) > (x0 + x1) / 2 else -1
    mid = skin.X(slot)
    dull = UNDER.but(colour="#6f6d66", grime=0.6)
    near, inner = side * (HALF_M - 0.12), side * RISER_Z
    lit = lambda rows, paint, out: grid(kit, "body", rows, paint, out=out, whole=True)
    lit([[(x, SILL, q) for q in (z - side * 0.10, side * 0.86)] for x in (x0 - 0.01, x1 + 0.01)], dull.but(colour="#8b897f"), (0, 1, 0))
    far = x0 if e > 0 else x1
    lit([[(x, y, inner) for x in (far, mid)] for y in (SILL, FLOOR_M)], dull, (0, 0, side))
    lit([[(mid, y, q) for q in (inner, side * 0.86)] for y in (SILL, FLOOR_M)], dull, (e, 0, 0))
    box(kit, "body", far, mid, FLOOR_M - 0.02, FLOOR_M + 0.004, inner - side * 0.02, inner + side * 0.022, BRIGHT.but(colour="#b9a040"), 0.003)
    lit([[(x, y, side * 0.86) for x in (mid, skin.X(jamb))] for y in (SILL, FLOOR_M)], dull, (0, 0, side))
    for x, out in ((x0, 1), (x1, -1)):
        lit([[(x, y, q) for q in (near + side * 0.02, side * 0.86)] for y in (SILL, FLOOR_M)], LEAF.but(grime=0.2), (out, 0, 0))
        lit([[(x - out * 0.004, y, q) for q in (z, side * 0.84)] for y in (HEM_LOW + 0.004, 1.12)], UNDER, (-out, 0, 0))
        lit([[(x, y, q) for q in (near + side * 0.02, side * 1.29)] for y in (FLOOR_M, DOOR_Y[1])], LEAF.but(grime=0.2), (out, 0, 0))
    lit([[(x, DOOR_Y[1], q) for q in (near + side * 0.02, side * 1.29)] for x in (x0, x1)], LEAF.but(grime=0.2), (0, -1, 0))
    # Behind the hem, from below: a box round the well.
    box(kit, "body", x0 - 0.07, x1 + 0.07, HEM_LOW + 0.004, SILL - 0.004, side * 0.84, z - side * 0.004, UNDER, 0)
    # Rails to hold beside it.
    for x in (a - 0.05, b + 0.05):
        x = skin.X(x)
        tube(kit, "body", [(x, 1.29, z), (x, 1.292, z + side * 0.045), (x, 1.33, z + side * 0.055), (x, 2.29, z + side * 0.055), (x, 2.328, z + side * 0.045), (x, 2.33, z)], 0.0105, BRIGHT, 7, 0)


def leaves(kit, skin, k):
    """Two leaves, hinged to each other on the outside: the first turns on the jamb nearest the end of the car, the second goes along behind it."""
    side, (a, b) = skin.side, DOORS[k]
    way = 1 if k == 0 else -1
    jamb, far = (b, a) if way > 0 else (a, b)
    mid = (a + b) / 2
    z = side * (HALF_M + LEAF_IN)
    inset = 0.036
    pin, knuckle = skin.X(jamb - way * inset), skin.X(mid)
    turn = FOLDED * np.sign(knuckle - pin) * side
    for mesh, p, q in ((f"door-{name(side)}-ahead{k}", jamb - way * 0.006, mid + way * 0.007), (f"door-{name(side)}-behind{k}", mid - way * 0.007, far + way * 0.006)):
        x0, x1 = sorted((p, q))
        leaf = skin.rect(x0, x1, SILL + 0.007, DOOR_Y[1] - 0.008, 0.004, 1)
        light = skin.rect(x0 + 0.088, x1 - 0.088, 1.147, 2.939, 0.018, 2)
        rim = grown(light, 0.012)
        skin.plate(kit, mesh, leaf, LEAF_THICK, LEAF, LEAF_IN - LEAF_THICK, holes=[rim], edge=0.004, back=True)
        skin.sweep(kit, mesh, light, [(0.014, LEAF_IN - LEAF_THICK - 0.002), (0, LEAF_IN - LEAF_THICK - 0.002), (0, LEAF_IN + 0.001), (0.003, LEAF_IN + 0.004), (0.016, LEAF_IN + 0.004), (0.020, LEAF_IN - 0.002)], Paint("#c9cbc6", 0.45, 0.1, 0.4))
        skin.panel(kit, f"{mesh}-glass", light, None, h=LEAF_IN - 0.012, step=(3, 3))
        for x in (p, q):                                    # soft edges that close the gaps
            s = np.sign((p + q) / 2 - x)
            lip = sorted((x - s * 0.0068, x + s * 0.004))
            skin.plate(kit, mesh, skin.rect(*lip, SILL + 0.004, DOOR_Y[1] - 0.004, 0, 1), LEAF_THICK - 0.006, RUBBER, LEAF_IN - LEAF_THICK + 0.003, edge=0.002, back=True)
        skin.plate(kit, mesh, skin.rect(x0, x1, SILL + 0.0005, SILL + 0.010, 0, 1), 0.02, RUBBER, LEAF_IN - 0.026, edge=0, back=True)
        skin.plate(kit, mesh, skin.rect(x0, x1, DOOR_Y[1] - 0.012, DOOR_Y[1] + 0.004, 0, 1), 0.02, RUBBER, LEAF_IN - 0.026, edge=0, back=True)
        first = q == mid + way * 0.007
        if first:
            for y in (1.10, 1.72, 2.34, 2.97):
                c = skin.X(mid)
                box(kit, mesh, c - 0.017, c + 0.017, y - 0.036, y + 0.036, z, z + side * 0.006, Paint("#6d665e", 0.4, 0.7, 0.6), 0.002)
                rod(kit, mesh, (c, y - 0.038, z + side * 0.006), (c, y + 0.038, z + side * 0.006), 0.007, Paint("#57514b", 0.4, 0.7, 0.6), 6)
            kit.hinges[mesh] = dict(x=pin, z=z, inDeg=0, outDeg=turn)
        else:
            kit.hinges[mesh] = dict(x=knuckle, z=z, inDeg=0, outDeg=-turn, onX=pin, onZ=z)
            # What is stuck inside on its pane [5].
            skin.panel(kit, f"{mesh}-mark", skin.rect(x0 + 0.092, x1 - 0.092, 1.98, 2.70, 0, 1), None, h=LEAF_IN - 0.0095, step=(3, 3))


def lamp(kit, skin, x, y, lens=None):
    """A bullet of clear plastic that stands out of the side; `lens` is the mesh that is lit in its place."""
    o, out = (skin.X(x), y, skin.side * HALF_M), (0, 0, skin.side)
    lathe(kit, "body", o, out, [(0.043, 0), (0.043, 0.012), (0.036, 0.017)], DARK, 14)
    shape = [(0.034, 0.014), (0.033, 0.050), (0.026, 0.078), (0.014, 0.096), (0, 0.100)]
    lathe(kit, "body", o, out, shape, Paint("#8c9092", 0.10, 0.6, 0.3), 14)
    if lens:
        lathe(kit, lens, o, out, [(r + 0.0015 * (r > 0), h + 0.0015) for r, h in shape], Paint("#a3151a", 0.15, 0, 0.2), 14)


def fittings(kit, skin):
    """Lamps by the doors, signs, loudspeakers, a hatch, hooks, and where the game writes."""
    side, z, n = skin.side, skin.side * HALF_M, name(skin.side)
    slab = lambda x0, x1, y0, y1, thick, paint, r=0.006, at="body", h=0.0: skin.plate(kit, at, skin.rect(x0, x1, y0, y1, r, 2), thick, paint, h, edge=0.003)
    lamp(kit, skin, 6.63, 2.97, f"lens-door-{n}0")
    lamp(kit, skin, -7.366, 2.985)
    lamp(kit, skin, -7.371, 2.835, f"lens-door-{n}1")
    for k, (x0, x1) in enumerate(((4.863, 5.214), (-5.986, -5.651))):       # how to board, a loudspeaker under it, the button for the door
        slab(x0, x1, 2.150, 2.402, 0.010, Paint("#e4e4e0", 0.45, 0, 0.3))
        skin.panel(kit, f"mark-board{k}-{n}", skin.rect(x0 + 0.006, x1 - 0.006, 2.156, 2.396, 0), None, h=0.0125, step=(3, 3))
        a = 5.077 if k == 0 else -6.006
        slab(a, a + 0.14, 1.997, 2.141, 0.016, Paint("#b9bba9", 0.5, 0, 0.5), 0.02)
        for i in range(6 if kit.fine > 0.5 else 0):
            slab(a + 0.025, a + 0.115, 2.018 + i * 0.018, 2.026 + i * 0.018, 0.0015, DARK, 0.003, h=0.016)
    slab(5.290, 5.372, 2.02, 2.235, 0.010, Paint("#2c2c2b", 0.45, 0, 0.4), 0.02)
    lathe(kit, "body", skin.at(skin.X(5.331), 2.15, 0.010), (0, 0, side), [(0.030, 0), (0.030, 0.005), (0.022, 0.009), (0, 0.010)], Paint("#c9ccc8", 0.35, 0.2, 0.3), 16)
    slab(-5.90, -5.645, 1.24, 1.485, 0.006, STEEL_SIDE.but(grime=0.6), 0.03)
    slab(-5.78, -5.765, 1.405, 1.425, 0.004, DARK, 0.004, h=0.006)
    slab(-6.232, -6.085, 1.02, 1.20, 0.008, STEEL_SIDE, 0.012)
    slab(-6.205, -6.112, 1.05, 1.17, 0.002, Paint("#6b665f", 0.6, 0.3, 0.9), 0.008, h=0.008)
    skin.panel(kit, f"mark-number-{n}", skin.rect(2.80, 3.84, 1.462, 1.594, 0), None, h=0.0035, step=(3, 3))
    skin.panel(kit, f"mark-depot-{n}", skin.rect(5.20, 5.41, 1.062, 1.196, 0), None, h=0.0035, step=(3, 3))
    skin.panel(kit, f"mark-s-{n}", skin.rect(6.492, 6.576, 1.133, 1.217, 0), None, h=0.0035, step=(3, 3))
    if side > 0:                                            # the filler of the tank, in a recess of its own
        slab(-0.012, 0.192, 1.352, 1.572, 0.009, STEEL_SIDE.but(grime=0.5), 0.02)
        slab(0.020, 0.160, 1.372, 1.552, 0.001, DARK, 0.015, h=0.009)
        x = skin.X(0.09)
        tube(kit, "body", [(x - 0.03, 1.39, z + side * 0.012), (x - 0.01, 1.46, z + side * 0.02), (x + 0.03, 1.53, z + side * 0.012)], 0.009, ALU, 5, 2)
    if kit.fine > 0.5:                                      # hooks for the sheets that close the way between coupled cars
        for y in (3.24, 2.87, 2.50, 1.74, 1.38):
            x = skin.X(5.352)
            box(kit, "body", x - 0.020, x + 0.020, y - 0.045, y + 0.045, z, z + side * 0.008, Paint("#6e675f", 0.4, 0.7, 0.8), 0.002)
            tube(kit, "body", [(x, y - 0.03, z + side * 0.008), (x, y - 0.045, z + side * 0.045), (x, y + 0.02, z + side * 0.050)], 0.007, Paint("#57504a", 0.4, 0.7, 0.8), 5, 2)


class Roof(Skin):
    """The roof over (x, metres along its arc from the gutter up)."""

    def __init__(self, side):
        super().__init__(side, half)
        z = np.r_[np.linspace(1.40, CROWN, 60), np.linspace(CROWN, 0, 80)[1:]]
        y = roof_y(z)
        self.y, self.z = y, z
        self.along = np.r_[0, np.cumsum(np.hypot(np.diff(y), np.diff(z)))]
        self.top = self.along[-1]
        self.crown = float(self.along[59])

    def base(self, u, v):
        return np.stack([u, np.interp(v, self.along, self.y), self.side * np.interp(v, self.along, self.z)], -1)

    def normal(self, u, v):
        u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float))
        a, b = np.clip(v - 0.03, 0, None), np.clip(v + 0.03, None, self.top)
        dy, dz = np.interp(b, self.along, self.y) - np.interp(a, self.along, self.y), np.interp(b, self.along, self.z) - np.interp(a, self.along, self.z)
        n = np.stack([np.zeros_like(dy), -dz, self.side * np.where(v > self.top - 0.01, 0, dy)], -1)
        return n / np.linalg.norm(n, axis=-1, keepdims=True)


def roof_side(kit, side):
    roof, end = Roof(side), 7.42                           # the ribs go in under the moulding, the shoulders as far as its seam at the side
    vs = np.linspace(0, roof.crown, 9 if kit.fine > 0.5 else 5)
    xs = np.linspace(-7.47, 7.47, 9)
    uu, vv = np.meshgrid(xs, vs)
    grid(kit, "body", roof.at(uu, vv), SHOULDERS, out=(0, 1, side), normals=roof.normal(uu, vv), whole=True)
    # The ribbed sheet lies on the shoulders with an edge of its own.
    e, up = np.clip(xs, -end, end), 0.012 + 0.0045 * (kit.fine < 0.5)
    grid(kit, "body", np.stack([roof.at(e, np.full(9, roof.crown), h) for h in (0.0, up)]), ROOFING, out=(0, 0, side), whole=True)
    ribbed(kit, "body", roof, -end, end, roof.crown, roof.top, ROOFING, RIB, high=0.010, h=0.012)
