"""The two sides of a car, from the foot of its sole plate to the middle of the roof."""
import numpy as np

from lib.kit import box, grid, grown, lathe, rod, round_rect, tube
from lib.openings import hopper, panes
from lib.ribs import ribbed, strip
from lib.skin import Skin

from plan import *  # noqa: F403

SHOULDER = UPPER + 6 * PITCH                                # the ribs above this run past over the doors
POCKET = 1.17                                               # from the middle of a door to the end of the pocket its leaf goes into


def arch(d, w, y0, y1, r, steps=7):
    """A doorway's outline: square at its foot, round at its shoulders."""
    t = np.radians(np.linspace(0, 90, steps + 1))
    right = np.c_[d + w - r + r * np.cos(t), y1 - r + r * np.sin(t)]
    left = np.c_[d - w + r - r * np.sin(t), y1 - r + r * np.cos(t)]
    return np.vstack([[(d - w, y0), (d + w, y0)], right, left])


def beside(d, way):
    """How far from a door ribs end at a height, under the edge of its frame; over that they go on to its middle."""
    top, r, w = FRAME_Y[1] - 0.012, ARCH, FRAME - 0.022
    return lambda y: d + way * np.where(np.asarray(y) > top, 0, w - r + np.sqrt(np.maximum(r * r - np.clip(np.asarray(y) - (top - r), 0, r) ** 2, 0)))


def bays(car):
    """The runs of side between doors: from, to, and whether a door is at either end."""
    doors = CARS[car]["doors"]
    edges = [0.0, *(d + s * FRAME for d in doors for s in (-1, 1)), STEEL_END if car != "motor" else BODY_M]
    return [(edges[i], edges[i + 1], i > 0, i + 2 < len(edges)) for i in range(0, len(edges), 2)]


def runs(car):
    """The runs of glass, each with the panes that can be seen through: the rest is black, before the pockets the leaves go into."""
    doors, out = CARS[car]["doors"], []
    for a, b, first, last in bays(car):
        if not last and car != "motor":
            continue                                        # the cab's
        g0, g1 = a - 0.012 if first else 0.34, b + 0.012 if last else b - 0.34   # a little way under a door's frame
        c0, c1 = a - FRAME + POCKET if first else g0, b + FRAME - POCKET if last else g1
        n = max(1, round((c1 - c0) / 1.26))
        out.append((g0, g1, [c0 + (c1 - c0) * i / n for i in range(n + 1)]))
    return out


def car_side(kit, car, side):
    skin, roof = Skin(side, half), Roof(side)
    last_x = STEEL_END if car != "motor" else BODY_M
    doors = CARS[car]["doors"]
    for a, b, first, last in bays(car):
        d0, d1 = a - FRAME, b + FRAME
        cab = not last and car != "motor"
        if not cab:
            lower(kit, skin, a, b, first, last)
            skin.panel(kit, "body", [(a, BAND[1] - 0.022), (b, BAND[1] - 0.022), (b, BAND[1]), (a, BAND[1])], PLAIN, h=0.004, step=(4, 1))
            skin.panel(kit, "body", [(a, LINE_Y[0] - 0.002), (b, LINE_Y[0] - 0.002), (b, LINE_Y[1]), (a, LINE_Y[1])], GOLD, h=0.0034, step=(4, 1))
        belt(kit, skin, a, b, GUTTER)
        ribbed(kit, "body", skin, beside(d0, 1) if first else a, beside(d1, -1) if last else b, UPPER, SHOULDER, ROOFING, PITCH)
    ribbed(kit, "body", roof, 0.0, last_x, roof.at_y(SHOULDER), roof.top, ROOFING, PITCH)
    for g0, g1, at in runs(car):
        glazing(kit, skin, car, g0, g1, at)
    for i, d in enumerate(doors):
        doorway(kit, skin, car, d, i)
    sole(kit, skin, car)
    if car == "motor":
        ends = ((0.0, 0.34), (BODY_M - 0.34, BODY_M))
    else:
        ends = ((0.0, 0.34),)
        cab_side(kit, skin, side)
    for x0, x1 in ends:                                     # yellow beside the glass at an end, and plain steel at the very end
        q0, q1 = (x0 + 0.13, x1) if x0 == 0 else (x0, x1 - 0.13)
        skin.panel(kit, "body", [(q0, BAND[0] - 0.005), (q1, BAND[0] - 0.005), (q1, BAND[1]), (q0, BAND[1])], YELLOW.but(colour="#c99a24", grime=0.9), h=0.0, step=(3, 3))
        e0, e1 = (x0, q0) if x0 == 0 else (q1, x1)
        skin.panel(kit, "body", [(e0, BAND[0] - 0.005), (e1, BAND[0] - 0.005), (e1, BAND[1]), (e0, BAND[1])], PLAIN, h=0.002, step=(3, 3))
    lettering(kit, skin, car)
    if car != "motor":
        sign_box(kit, side)


def belt(kit, skin, a, b, y):
    """A folded cover of steel, once blue."""
    d, mid = (y[1] - y[0]) / 2, (y[0] + y[1]) / 2
    skin.sweep(kit, "body", [(a, mid), (b, mid)], [(-d, 0), (-d, 0.010), (-d * 0.5, 0.019), (d * 0.55, 0.019), (d, 0.006), (d, 0)], BLUE, closed=False, crease=20, capped=True)


def lower(kit, skin, a, b, first, last):
    """Under the windows: a sill, the belt and the ribs, which end in a bar at a door."""
    belt(kit, skin, a, b, BELT)
    skin.panel(kit, "body", [(a, SILL[0]), (b, SILL[0]), (b, SILL[1] + 0.001), (a, SILL[1] + 0.001)], GOLD.but(colour="#8f7a45", grime=1), h=0.0034, step=(4, 1))
    ribbed(kit, "body", skin, a, b, *RIBS, STAINLESS, PITCH)
    for x, s, door in ((a, 1, first), (b, -1, last)):
        strip(kit, "body", skin, x + s * 0.013, *RIBS, PLAIN, high=0.011)
    foot(kit, skin, a, b)
    skin.panel(kit, "body", [(a, RIBS[1]), (b, RIBS[1]), (b, BELT[0]), (a, BELT[0])], PLAIN.but(grime=1), step=(4, 1))
    # Small plates screwed on the ribs beside a door, where buttons and locks were.
    if first and kit.fine > 0.5:
        x = a + 0.075
        box(kit, "body", x - 0.045, x + 0.045, 1.80, 1.862, skin.side * HALF_M, skin.side * (HALF_M + 0.014), PLAIN, 0.003)
        lathe(kit, "body", (x + 0.012, 1.831, skin.side * (HALF_M + 0.014)), (0, 0, skin.side), [(0.022, 0), (0.020, 0.004), (0, 0.005)], PLAIN.but(rough=0.5), 12)
    if last:
        box(kit, "body", b - 0.38, b - 0.10, 1.19, 1.34, skin.side * HALF_M, skin.side * (HALF_M + 0.013), PLAIN, 0.003)


def foot(kit, skin, a, b):
    """The lowest edge of a side, and its underside on to the floor."""
    skin.panel(kit, "body", [(a, SOLE_Y[1]), (b, SOLE_Y[1]), (b, RIBS[0] + 0.001), (a, RIBS[0] + 0.001)], PLAIN.but(grime=1), h=0.0045, step=(4, 1))
    grid(kit, "body", [[(x, SOLE_Y[1] + 0.003, skin.side * z) for x in (a, b)] for z in (HALF_M + 0.004, 1.45)], UNDER, out=(0, -1, 0), whole=True)
    grid(kit, "body", [[(x, RIBS[0] + 0.001, skin.side * (HALF_M + h)) for x in (a, b)] for h in (0.0045, -0.004)], PLAIN.but(grime=1), out=(0, 1, 0), whole=True)


def glazing(kit, skin, car, g0, g1, at):
    """A band of dark glass, its strips of steel over and under it, and the hopper that opens."""
    a, b = g0, g1
    lo, hi = BAND[0] + 0.022, BAND[1] - 0.022
    joints = [x for x in at if g0 + 0.1 < x < g1 - 0.1]
    panes(kit, skin, a - 0.006, b + 0.006, lo - 0.004, hi + 0.004, joints, RUBBER, int(a * 10) + 3 + skin.side, h=-0.004, gap=0.008)
    for x0, x1 in ((a, at[0]), (at[-1], b)):               # black behind it before a pocket
        if x1 - x0 > 0.1:
            skin.panel(kit, "body", sorted_rect(x0, x1, lo - 0.01, hi + 0.01), GAP, h=-0.018, step=(3, 3))
            for x, out in ((x0, -1), (x1, 1)):
                grid(kit, "body", [[skin.at(x, y, h) for h in (-0.018, -0.05)] for y in (lo - 0.01, hi + 0.01)], GAP, out=(out, 0, 0), whole=True)
    skin.panel(kit, "body", [(a - 0.004, BAND[0]), (b + 0.004, BAND[0]), (b + 0.004, lo), (a - 0.004, lo)], PLAIN, h=0.004, step=(4, 1))
    for y, out in ((lo, 1), (hi, -1)):                      # the strips' edges, down to the glass
        grid(kit, "body", [[skin.at(x, y, h) for x in (a - 0.004, b + 0.004)] for h in (0.004, -0.010)], PLAIN, out=(0, out, 0), whole=True)
    for x, way in ((a, 1), (b, -1)):                        # a black bar at either end
        skin.panel(kit, "body", sorted_rect(x, x + way * 0.045, lo, hi), FRAME_INK, h=0.002, step=(3, 3))
        for q, out in ((x + way * 0.045, way), (x, -way)):
            grid(kit, "body", [[skin.at(q, y, h) for h in (0.002, -0.010)] for y in (lo, hi)], FRAME_INK, out=(out, 0, 0), whole=True)
    if kit.fine > 0.5:
        for x in np.arange(a + 0.12, b - 0.05, 0.43):
            for y in (BAND[0] + 0.011, BAND[1] - 0.010):
                lathe(kit, "body", skin.at(x, y, 0.004), skin.normal(0, y), [(0.007, 0), (0, 0.0045)], STEEL.but(rough=0.5), 5, crease=180)
    for x in CARS[car]["hoppers"]:
        if g0 < x < g1:
            hopper(kit, skin, x - 0.32, x + 0.32, 2.545, 2.80, FRAME_INK.but(colour="#24282d"), wide=0.032, h=-0.004, r=0.01)


def sorted_rect(x0, x1, y0, y1):
    x0, x1 = min(x0, x1), max(x0, x1)
    return np.array([(x0, y0), (x1, y0), (x1, y1), (x0, y1)])


def sole(kit, skin, car):
    """The plain plate along the foot of a side."""
    y0, y1 = SOLE_Y
    if car == "truss":
        pieces = [((0.03, 0.03), (18.56, 18.52))]
    else:
        pieces = [((0.03, 0.03), (1.445, 1.350)), ((3.55, 3.99), (15.62, 15.46))]
        if car == "motor":
            pieces = [((0.03, 0.03), (1.445, 1.350)), ((3.38, 3.82), (15.62, 15.18)), ((BODY_M - 1.445, BODY_M - 1.350), (BODY_M - 0.03, BODY_M - 0.03))]
    for (ta, la), (tb, lb) in pieces:
        shape = np.array([(la, y0), (lb, y0), (tb, y1), (ta, y1)])
        skin.panel(kit, "body", shape, PLAIN.but(grime=1), h=0.004, step=(2.9, 1))
        skin.sweep(kit, "body", shape, [(-0.0005, 0.004), (0, 0.002), (0, -0.030)], PLAIN.but(grime=1), crease=50)
        inner = Skin(skin.side, lambda y: half(y) - 0.030)
        inner.turn = -skin.side
        inner.panel(kit, "body", shape, UNDER, step=(6, 1))


def doorway(kit, skin, car, d, i):
    """A frame of steel let into the side, two leaves behind it that go into pockets, the step and the lamp over it."""
    side, name = skin.side, "right" if skin.side > 0 else "left"
    post = Post(side)
    outer, inner = arch(d, FRAME, *FRAME_Y, ARCH), arch(d, OPENING, *OPENING_Y, 0.135)
    thick = 0.026
    post.panel(kit, "body", grown(outer, -0.004), PLAIN, [inner], h=thick, step=(3, 3))
    post.sweep(kit, "body", outer, [(-0.004, thick), (0, thick - 0.005), (0, -0.09)], PLAIN, crease=40)
    post.sweep(kit, "body", inner, [(0, -0.115), (0, thick - 0.006), (0.006, thick), (0.007, thick)], PLAIN.but(grime=1), crease=40)
    # The lip that keeps rain off it, over the arch from shoulder to shoulder.
    lip = arch(d, FRAME - 0.012, 3.0, FRAME_Y[1] - 0.012, ARCH - 0.012)[1:]
    lip = np.vstack([lip, [(d - FRAME + 0.012, 3.0)]])
    post.sweep(kit, "body", lip, [(-0.016, thick - 0.002), (-0.014, 0.050), (0.004, 0.054), (0.014, 0.046), (0.014, -0.12)], PLAIN.but(grime=1), closed=False, crease=40, capped=True)
    if kit.fine > 0.5:                                      # rivets round it
        bolt = lambda x, y: lathe(kit, "body", post.at(x, y, thick), post.normal(0, y), [(0.007, 0), (0, 0.004)], PLAIN.but(rough=0.5), 5, crease=180)
        for y in np.arange(1.28, 3.0, 0.15):
            for s in (-1, 1):
                bolt(d + s * 0.624, y)
        for x in np.linspace(-0.40, 0.40, 7):
            bolt(d + x, 3.165)
    # The step: a yellow edge that stands out a little, and the dark floor behind it.
    z = side * HALF_M
    box(kit, "body", d - 0.535, d + 0.535, 1.178, 1.206, z - side * 0.10, z + side * 0.058, TREAD_YELLOW, 0.005)
    grid(kit, "body", [[(x, OPENING_Y[0] + 0.001, z - side * t) for x in (d - OPENING, d + OPENING)] for t in (0.215, 0.02)], UNDER.but(colour="#4a463e"), out=(0, 1, 0), whole=True)
    for s in (-1, 1):
        way = "ahead" if s > 0 else "behind"
        mesh = f"door-{name}-{way}"
        out = -LEAF_IN
        x0, x1 = sorted((d + s * 0.040, d + s * (OPENING + 0.045)))
        leaf = round_rect(x0, OPENING_Y[0] + 0.004, x1, OPENING_Y[1] + 0.02, 0.0)
        a, b = sorted((d + s * (0.040 + PANE[0]), d + s * (0.040 + PANE[1])))
        light = round_rect(a, PANE[2], b, PANE[3], 0.145, 4)
        rim = grown(light, 0.022)
        t = 0.036
        post.plate(kit, mesh, leaf, t, LEAF, out - t, holes=[rim], edge=0.002, back=True)
        post.sweep(kit, mesh, light, [(0.028, out - t - 0.002), (0, out - t - 0.002), (0, out + 0.002), (0.005, out + 0.007), (0.020, out + 0.007), (0.028, out - 0.004)], RUBBER)
        post.panel(kit, f"{mesh}-glass", light, None, h=out - 0.012, step=(3, 0.5))
        # Broad black rubber where the two meet; behind one a tongue, so that no light comes between them.
        q0, q1 = sorted((d + s * 0.0012, d + s * 0.040))
        post.plate(kit, mesh, round_rect(q0, OPENING_Y[0] + 0.006, q1, OPENING_Y[1] + 0.02, 0), t + 0.004, RUBBER, out - t, edge=0.006)
        if s > 0:
            post.plate(kit, mesh, round_rect(d - 0.03, OPENING_Y[0] + 0.006, d + 0.03, OPENING_Y[1] + 0.02, 0), 0.004, RUBBER, out - t - 0.005, edge=0.001, back=True)
        # The grip one pulls it by, and rivets down its edge.
        g = d + s * 0.074
        for y in (2.225, 2.375):
            box(kit, mesh, g - 0.010, g + 0.010, y - 0.012, y + 0.012, z + side * (out - 0.002), z + side * (out + 0.022), STEEL, 0)
        box(kit, mesh, g - 0.010, g + 0.010, 2.215, 2.385, z + side * (out + 0.012), z + side * (out + 0.024), STEEL, 0.004)
        if kit.fine > 0.5:
            for y in (*np.arange(1.26, 2.2, 0.23), *np.arange(2.44, 3.1, 0.21)):
                lathe(kit, mesh, post.at(d + s * 0.066, y, out), post.normal(0, y), [(0.0065, 0), (0, 0.004)], LEAF.but(rough=0.5), 5, crease=180)
    # One handrail, at the edge of the frame.
    x = d + 0.600
    tube(kit, "body", [post.at(x - 0.005, 1.545, 0.0), post.at(x - 0.02, 1.560, 0.045), post.at(x - 0.02, 1.62, 0.058), post.at(x - 0.02, 2.06, 0.058), post.at(x - 0.02, 2.12, 0.045), post.at(x - 0.005, 2.135, 0.0)], 0.011, STEEL, 7, 3)
    # The lamp that burns while the door is open, in its little roof.
    y0, y1 = LAMP_Y
    zl = side * (float(half(y0)) - 0.03)
    zo = side * (HALF_M + 0.045)
    box(kit, "body", d - 0.062, d + 0.062, y0, y1, zl, zo, IRON.but(colour="#46443f", grime=0.8), 0.008)
    box(kit, "body", d - 0.078, d + 0.078, y1 - 0.004, y1 + 0.012, side * (float(half(y1)) - 0.03), zo + side * 0.028, IRON.but(colour="#46443f", grime=0.8), 0.004)
    box(kit, "body", d - 0.042, d + 0.042, y0 + 0.022, y1 - 0.026, zo - side * 0.01, zo + side * 0.002, Paint("#8b8a80", 0.2, 0, 0.4), 0)
    Post(side, abs(zo)).panel(kit, f"lens-door-{name}{i}", round_rect(d - 0.042, y0 + 0.022, d + 0.042, y1 - 0.026, 0.010, 2), Paint("#d9a45c", 0.2, 0, 0.2), h=0.0045, step=(1, 1))


class Post(Skin):
    """Upright all the way: a door's frame, or what else stands `at` a distance from the middle."""

    def __init__(self, side, at=HALF_M):
        super().__init__(side, lambda y: np.full(np.shape(np.asarray(y, float)), float(at)))


class Roof(Skin):
    """The roof over (x, metres along its arc from the belt up)."""

    def __init__(self, side):
        super().__init__(side, half)
        y = np.r_[np.linspace(UPPER, 3.45, 60), ROOF_M - (ROOF_M - 3.45) * (1 - np.linspace(0, 1, 220)[1:]) ** 2]
        z = half(y)
        z[-1] = 0
        self.y, self.z = y, z
        self.along = np.r_[0, np.cumsum(np.hypot(np.diff(y), np.diff(z)))]
        self.top = self.along[-1]

    def base(self, u, v):
        return np.stack([u, np.interp(v, self.along, self.y), self.side * np.interp(v, self.along, self.z)], -1)

    def normal(self, u, v):
        u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float))
        e = 0.04
        a, b = np.clip(v - e, 0, None), np.clip(v + e, None, self.top)
        dy, dz = np.interp(b, self.along, self.y) - np.interp(a, self.along, self.y), np.interp(b, self.along, self.z) - np.interp(a, self.along, self.z)
        dy = np.where(v > self.top - 0.01, 0, dy)
        n = np.stack([np.zeros_like(dy), -dz, self.side * dy], -1)
        return n / np.linalg.norm(n, axis=-1, keepdims=True)

    def at_y(self, y):
        return float(np.interp(y, self.y, self.along))


def lettering(kit, skin, car):
    """Where the game writes, on plates over the ribs: the car's number, what it weighs and how long it is, CP's mark on the motor car."""
    name, right = "right" if skin.side > 0 else "left", skin.side > 0

    def patch(what, x, y, w, h, paint):
        here = round_rect(x - w / 2, y - h / 2, x + w / 2, y + h / 2, 0)
        skin.plate(kit, "body", here, 0.006, paint, 0.0055, edge=0.001)
        skin.panel(kit, f"mark-{what}-{name}", grown(here, -0.003), None, h=0.0150, step=(3, 0.05))
    uic, tare = {"cab": (13.66, 6.6), "truss": (5.12, 12.4), "motor": (5.3, 12.5)}[car]
    patch("uic", uic, 3.142, 1.076, 0.152, FRAME_INK)
    patch("tare", tare, 3.142, 2.05, 0.100, FRAME_INK)
    for x in (1.30, BODY_M - 1.30) if car == "motor" else (1.30,):       # on the glass: who and what may come in here
        skin.panel(kit, f"mark-bring{int(x > 2)}-{name}", round_rect(x - 0.10, 2.555, x + 0.10, 2.855, 0), None, h=-0.0005, step=(3, 3))
    if car == "motor":
        patch("logo", 12.6 if right else 12.3, 1.62, 0.44, 0.40, PLAIN)


def sign_box(kit, side):
    """The box at the inner end of a car with a cab, high on the shoulder, that shows where the train goes."""
    x0, x1, y0, y1, z = 0.27, 1.15, 3.43, 3.70, side
    p = PLAIN.but(rough=0.45, grime=0.6)
    box(kit, "body", x0, x1, 3.40, y0 + 0.03, z * 0.98, z * 1.435, p, 0.004)
    box(kit, "body", x0 - 0.01, x1 + 0.01, y0 + 0.02, y1, z * 0.95, z * 1.40, p, 0.012)
    face = Post(side, 1.40)
    face.panel(kit, "body", round_rect(x0 + 0.045, y0 + 0.062, x1 - 0.045, y1 - 0.040, 0.01, 1), Paint("#0b0c0d", 0.10, 0, 0.3), h=0.002, step=(3, 3))
    face.sweep(kit, "body", round_rect(x0 + 0.045, y0 + 0.062, x1 - 0.045, y1 - 0.040, 0.01, 1), [(0, 0.0015), (0, 0.006), (0.010, 0.006), (0.012, 0)], p)
    face.panel(kit, f"mark-side-{'right' if side > 0 else 'left'}", round_rect((x0 + x1) / 2 - 0.385, 3.529, (x0 + x1) / 2 + 0.385, 3.627, 0), None, h=0.0050, step=(3, 3))


def cab_side(kit, skin, side):
    """Beside the cab: yellow over ribs. On the left a door leads in, on the right it only has a window."""
    a, b = CARS["cab"]["doors"][2] + FRAME, STEEL_END
    w0, w1, v0, v1 = CAB_WINDOW[side]
    pane = round_rect(w0 + 0.045, v0 + 0.045, w1 - 0.045, v1 - 0.045, 0.065, 5)
    y0, y1 = BELT[1], LINE_Y[1]
    skin.panel(kit, "body", [(a, y0), (b, y0), (b, y1), (a, y1)], YELLOW.but(grime=0.6), [grown(pane, 0.040)], h=0.004, step=(0.4, 0.3))
    skin.sweep(kit, "body", pane, [(0, -0.125), (0, 0.006), (0.004, 0.012), (0.034, 0.014), (0.045, 0.008), (0.046, 0.001)], RUBBER)
    skin.panel(kit, "glass", pane, None, h=-0.012, step=(3, 0.3))
    if kit.fine > 0.5:                                      # the bar where its upper half slides
        box(kit, "body", w0 + 0.05, w1 - 0.05, 2.435, 2.452, side * (HALF_M - 0.013), side * (HALF_M - 0.002), RUBBER, 0.002)
        for x in np.arange(a + 0.10, b - 0.1, 0.085):
            lathe(kit, "body", skin.at(x, LINE_Y[0] + 0.004, 0.004), skin.normal(0, 2.9), [(0.006, 0), (0, 0.003)], YELLOW.but(grime=1), 5, crease=180)
    belt(kit, skin, a, b, BELT)
    foot(kit, skin, a, b)
    skin.panel(kit, "body", [(a, RIBS[1]), (b, RIBS[1]), (b, BELT[0]), (a, BELT[0])], PLAIN.but(grime=1), step=(4, 1))
    if side > 0:
        ribbed(kit, "body", skin, a, b, *RIBS, STAINLESS, PITCH)
        for x in (a + 0.013, NOSE_BACK - 0.022):
            strip(kit, "body", skin, x, *RIBS, PLAIN)
        box(kit, "body", 18.19, 18.71, 1.158, 1.262, side * HALF_M, side * (HALF_M + 0.013), PLAIN, 0.003)
    else:
        d0, d1 = CAB_DOOR
        for x0, x1 in ((a, 17.972), (18.092, 18.606)):
            ribbed(kit, "body", skin, x0, x1, *RIBS, STAINLESS, PITCH)
            strip(kit, "body", skin, x0 + 0.013, *RIBS, PLAIN, high=0.012)
            strip(kit, "body", skin, x1 - 0.013, *RIBS, PLAIN, high=0.012)
        for x0, x1 in ((17.972, 18.092), (18.606, b)):
            skin.panel(kit, "body", [(x0, RIBS[0] - 0.002), (x1, RIBS[0] - 0.002), (x1, BELT[0] + 0.004), (x0, BELT[0] + 0.004)], PLAIN, h=0.004, step=(3, 3))
        for x in (d0, d1):                                  # the gap round the door, from its foot to the belt over it
            skin.panel(kit, "body", sorted_rect(x - 0.005, x + 0.005, 1.215, BELT[0]), GAP, h=0.0052, step=(3, 0.3))
            skin.panel(kit, "body", sorted_rect(x - 0.005, x + 0.005, BELT[1], LINE_Y[1]), GAP, h=0.0052, step=(3, 0.3))
        box(kit, "body", d0 + 0.02, d1 - 0.01, 1.205, 1.232, side * HALF_M, side * (HALF_M + 0.020), STEEL, 0.003)
        # The lock and the knob beside the saloon's door.
        box(kit, "body", 17.552, 17.670, 1.63, 1.758, side * HALF_M, side * (HALF_M + 0.016), PLAIN, 0.003)
        lathe(kit, "body", (17.610, 1.694, side * (HALF_M + 0.016)), (0, 0, side), [(0.026, 0), (0.024, 0.006), (0.012, 0.007), (0.010, 0.002), (0, 0.002)], STEEL, 16)
        box(kit, "body", 17.556, 17.648, 1.802, 1.864, side * HALF_M, side * (HALF_M + 0.014), PLAIN, 0.003)
    mirror(kit, side)


def mirror(kit, side):
    """The mirror in its flat box, folded against the side as it is under way. With the doors open it stands out where the platform is."""
    name, z = f"mirror-{'right' if side > 0 else 'left'}", lambda h: side * (HINGE[1] + h)
    x0, x1, y0, y1 = MIRROR
    dark = Paint("#26282b", 0.5, 0.1, 0.5)
    box(kit, name, x0, x1, y0, y1, z(-0.034), z(0.034), dark, 0.010)
    box(kit, name, x0 + 0.02, x1 - 0.02, y0 + 0.02, y1 - 0.02, z(-0.0355), z(-0.030), Paint("#c9cdd0", 0.04, 1.0, 0.1), 0)
    kit.hinges[name] = dict(x=HINGE[0], z=side * HINGE[1], inDeg=0, outDeg=side * MIRROR_OUT, withDoors=True)
    rod(kit, "body", (HINGE[0], y0 + 0.02, z(0)), (HINGE[0], y1 - 0.02, z(0)), 0.012, dark, 8)
