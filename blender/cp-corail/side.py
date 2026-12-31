"""The two sides of a coach, from the foot of its fairing to the middle of the roof, with their windows and doors."""
import numpy as np

from lib.kit import box, grid, grown, lathe, plate, rod, round_rect, tube
from lib.ribs import ribbed, strip
from lib.skin import Skin

from plan import *  # noqa: F403

# One rib over its pitch: how far up, and how much of its height. A level strip stands between a steep edge below and a sloping one above.
RIB = [(0.0, 0.0), (0.435, 0.0), (0.51, 1.0), (0.855, 1.0)]
RIB_HIGH = 0.012
SUNK = 0.010                                                # how far plates on the ribs go down between them


def rect(x0, x1, y0, y1):
    x0, x1 = min(x0, x1), max(x0, x1)
    return np.array([(x0, y0), (x1, y0), (x1, y1), (x0, y1)])


def moulding(kit, skin, x0, x1, y, profile, paint, crease=40):
    """A profile of (metres up from `y`, height above the surface), from its foot to its top, drawn along a side."""
    skin.sweep(kit, "body", np.array([(min(x0, x1), y), (max(x0, x1), y)]), [(-up, h) for up, h in profile[::-1]], paint, closed=False, crease=crease, capped=True)


class Upright(Skin):
    """A plane that stands `at` a distance from the middle of the coach."""

    def __init__(self, side, at):
        super().__init__(side, lambda y: np.full(np.shape(np.asarray(y, float)), float(at)))


class Roof(Skin):
    """The roof over (x, metres along its arc from the gutter's top up)."""

    def __init__(self, side):
        super().__init__(side, half)
        y = np.r_[np.linspace(GUTTER[1], 3.75, 60), ROOF_M - (ROOF_M - 3.75) * (1 - np.linspace(0, 1, 260)[1:]) ** 2]
        z = half(y)
        z[-1] = 0
        self.y, self.z = y, z
        self.along = np.r_[0, np.cumsum(np.hypot(np.diff(y), np.diff(z)))]
        self.top = self.along[-1]

    def base(self, u, v):
        return np.stack([u, np.interp(v, self.along, self.y), self.side * np.interp(v, self.along, self.z)], -1)

    def normal(self, u, v):
        u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float))
        a, b = np.clip(v - 0.04, 0, None), np.clip(v + 0.04, None, self.top)
        dy, dz = np.interp(b, self.along, self.y) - np.interp(a, self.along, self.y), np.interp(b, self.along, self.z) - np.interp(a, self.along, self.z)
        n = np.stack([np.zeros_like(dy), -dz, self.side * np.where(v > self.top - 0.01, 0, dy)], -1)
        return n / np.linalg.norm(n, axis=-1, keepdims=True)

    def at_y(self, y):
        return float(np.interp(y, self.y, self.along))


class Fairing(Skin):
    """The sheets between the bogies, that draw in towards their foot."""

    def __init__(self, side):
        super().__init__(side, lambda y: 1.268 + 0.125 * np.sqrt(np.clip((np.asarray(y, float) - FAIRING[3]) / (FAIRING[2] - FAIRING[3]), 0, 1)))


def ribs_end(side):
    """Where the roof's ribs end, at a place along its arc."""
    roof = Roof(side)
    return lambda v: RIBBED_TO[0] + (RIBBED_TO[1] - RIBBED_TO[0]) * np.asarray(v) / roof.top


def window(kit, skin, x0, x1, y0, y1, hopper, pane=None):
    """A window in its metal frame and its rubber. `pane` is the paint of one that is papered over. Returns the hole it needs."""
    clear = round_rect(x0, y0, x1, y1, 0.095, 6)
    a, b = FRAME, FRAME + RUBBER_W
    skin.sweep(kit, "body", clear, [(0, -0.030), (0, 0.010), (0.004, 0.015), (a - 0.006, 0.013), (a, 0.006), (a, -0.002)], FRAME_INK)
    skin.sweep(kit, "body", clear, [(a - 0.001, 0.002), (a + 0.004, 0.009), (b - 0.005, 0.009), (b, 0.001), (b, -0.004)], RUBBER)
    if pane:
        skin.panel(kit, "body", clear, pane, h=-0.012, step=(3, 0.3))
    else:
        skin.panel(kit, "glass", clear, None, h=-0.012, step=(3, 0.3))
    if hopper:                                              # the bar under the part that opens
        lo, hi = HOPPER_Y
        for y, e in ((lo, 0.018), (lo + 0.024, 0.028)):
            skin.plate(kit, "body", rect(x0 - 0.003, x1 + 0.003, y, y + e), 0.016, FRAME_INK, -0.014, edge=0.003)
    return grown(clear, b - 0.001)


def glazed(kind):
    """The windows of a coach of a kind."""
    return [(i, x) for i, x in enumerate(WINDOW_AT) if kind != "bar" or i > 1]


def split(s):
    """On the bar coach the class's colour ends in the middle of a large mark, along the slant of its letters: where that is at a height."""
    return lambda y: BAR_MARK[0] + s * 0.4836 * (y - BAR_MARK[1])


def coach_side(kit, kind, s):
    skin, roof, name = Skin(s, half), Roof(s), "right" if s > 0 else "left"
    middle(kit, kind, skin)
    roof_end = ribs_end(s)
    ribbed(kit, "body", roof, lambda v: -roof_end(v), roof_end, 0.0, roof.top, ROOFING, ROOF_PITCH)
    skin.panel(kit, "body", rect(-RIBBED_TO[0], RIBBED_TO[0], GUTTER[0], GUTTER[1] + 0.006), PLAIN, h=0.002, step=(4, 0.03))
    for e in (-1, 1):
        end_panel(kit, skin, e)
        doorway(kit, skin, e)
    fairing(kit, s)
    fittings(kit, kind, skin, name)


def middle(kit, kind, skin):
    """Between the doors: the band with the windows, the ribs under it and the sole."""
    holes = [window(kit, skin, x - GLASS[0], x + GLASS[0], *GLASS[1:], i in (HOPPERS if kind != "bar" else BAR_HOPPERS)) for i, x in glazed(kind)]
    y0, y1 = BAND
    dark = 9.05
    zones = [(rect(e * dark, e * DOOR_FROM, y0, y1), GREEN) for e in (-1, 1)] + [(rect(-dark, dark, y0, y0 + LINES[1]), GREEN), (rect(-dark, dark, y1 - LINES[0], y1), GREEN)]
    if kind == "bar":
        at = split(skin.side)
        zones[0] = (np.array([(-DOOR_FROM, y0), (at(y0), y0), (at(y1), y1), (-DOOR_FROM, y1)]), GREEN)
    skin.panel(kit, "body", rect(-DOOR_FROM, DOOR_FROM, y0, y1), BAND_INK, holes, zones, step=(1.3, 0.4))
    skin.panel(kit, "body", rect(-DOOR_FROM - 0.016, DOOR_FROM + 0.016, *FLASHING), GREY, h=0.003, step=(4, 1))
    for y, out in zip(FLASHING, (-1, 1)):
        grid(kit, "body", [[skin.at(x, y, h) for x in (-DOOR_FROM, DOOR_FROM)] for h in (0.003, -0.004)], GREY, out=(0, out, 0), whole=True)
    skin.panel(kit, "body", rect(-DOOR_FROM, DOOR_FROM, y0 - 0.008, y0 + 0.008), GREY, h=-0.004, step=(4, 1))
    for e in (-1, 1):                                       # the ends of the sole, beside the steps
        grid(kit, "body", [[skin.at(e * DOOR_FROM, y, h) for h in (0.0, -0.04)] for y in (SOLE[0], RIBS[0])], SOLE_INK, out=(e, 0, 0), whole=True)
    last = RIBS_END - 0.020
    ribbed(kit, "body", skin, -last, last, *RIBS, STAINLESS, PITCH, RIB_HIGH, long=4.2, form=RIB, wide=True)
    for e in (-1, 1):
        strip(kit, "body", skin, e * (RIBS_END - 0.013), *RIBS, PLAIN, high=0.014, wide=0.026)
        skin.panel(kit, "body", rect(e * (RIBS_END - 0.002), e * DOOR_FROM, *RIBS), GREY, step=(3, 1))
    mid = 1.082
    skin.panel(kit, "body", rect(-DOOR_FROM, DOOR_FROM, mid, RIBS[0] + 0.001), SOLE_INK, h=0.004, step=(4, 1))
    skin.panel(kit, "body", rect(-DOOR_FROM, DOOR_FROM, SOLE[0], mid), SOLE_INK, h=0.0, step=(4, 1))
    for y, a, b, out in ((mid, 0.004, 0.0, -1), (RIBS[0] + 0.001, 0.004, -0.002, 1), (SOLE[0], 0.0, -0.10, -1)):
        grid(kit, "body", [[skin.at(x, y, h) for x in (-DOOR_FROM, DOOR_FROM)] for h in (a, b)], SOLE_INK, out=(0, out, 0), whole=True)


def end_panel(kit, skin, e):
    """Beyond a door: a painted panel, cut out for the buffers, over an apron. At the lavatory's end it has a window, papered over."""
    s = skin.side
    x0, x1, nx, ny = DOOR_TO - 0.016, PANEL_TO, NOTCH[0], NOTCH[1]
    turn = lambda p: np.array([(e * x, y) for x, y in p])[::e]
    holes = [window(kit, skin, LAVATORY[0], LAVATORY[1], LAVATORY[2], LAVATORY[3], True, DOOR_GREEN)] if e > 0 else []
    top, foot = BAND[1], RAIL[1]
    skin.panel(kit, "body", turn([(x0, foot), (nx, foot), (nx, ny), (x1, ny), (x1, top), (x0, top)]), GREEN, holes, [(turn([(x0, foot), (nx, foot), (nx, 1.161), (x0, 1.161)]), SOLE_INK.but(colour="#6b6761"))], step=(0.9, 0.45))
    skin.panel(kit, "body", rect(e * x0, e * x1, *FLASHING), GREY, h=0.003, step=(3, 1))
    for y, out in zip(FLASHING, (-1, 1)):
        grid(kit, "body", [[skin.at(e * x, y, h) for x in (x0, x1)] for h in (0.003, -0.004)], GREY, out=(0, out, 0), whole=True)
    for x in (12.437,):                                     # a seam
        skin.line(kit, "body", [(e * x, 1.17), (e * x, top - 0.01)], GREEN.but(colour="#3d6d28"), 0.004, 0.0008)
    apron = turn([(x0, APRON[0]), (12.736, APRON[0]), (nx, 0.800), (nx, RAIL[0] + 0.005), (x0, RAIL[0] + 0.005)])
    skin.plate(kit, "body", apron, 0.030, SOLE_INK.but(colour="#77716a"), -0.030, edge=0.004, back=True)
    y = (RAIL[0] + RAIL[1]) / 2
    moulding(kit, skin, e * (x0 + 0.02), e * nx, y, [(-0.0185, -0.004), (-0.017, 0.012), (0.012, 0.014), (0.0185, 0.0), (0.0185, -0.004)], STEEL.but(rough=0.45, grime=0.8))
    if e > 0 and kit.fine > 0.5:                            # the lock of a hatch
        box(kit, "body", 11.947, 12.017, 1.490, 1.647, s * (HALF_M - 0.004), s * (HALF_M + 0.007), PLAIN, 0.003)
        box(kit, "body", 11.971, 11.993, 1.520, 1.617, s * HALF_M, s * (HALF_M + 0.0085), GAP, 0)
    # The recess for the buffers: its roof, its side and what closes it behind.
    q = NOTCH[2]
    box_ = lambda *a, paint, **k: box(kit, "body", *a, paint, **k)
    rust = END_INK.but(colour="#5b4c40")
    t = np.radians(np.linspace(0, 90, 7))
    edge = [(nx, q - 0.01), (nx, HALF_M), *zip(END_X - CORNER + CORNER * np.sin(t), HALF_M - CORNER * (1 - np.cos(t))), (END_X, q - 0.01)]
    fan = [(0, i, i + 1) for i in range(1, len(edge) - 1)]
    kit.add("body", [(e * x, ny, s * z) for x, z in edge], fan if e * s < 0 else [f[::-1] for f in fan], rust)
    grid(kit, "body", [[(e * nx, y_, s * z) for z in (q - 0.03, HALF_M)] for y_ in (0.80, ny)], rust, out=(e, 0, 0), whole=True)
    Upright(s, q).panel(kit, "body", rect(e * nx, e * END_X, 1.310, ny), rust, step=(3, 3))
    Upright(s, q - 0.020).panel(kit, "body", rect(e * nx, e * END_X, 0.80, 1.312), END_DARK, step=(3, 3))
    grid(kit, "body", [[(e * x, 1.310, s * z) for x in (nx, END_X)] for z in (q - 0.021, q)], END_DARK, out=(0, -1, 0), whole=True)
    if kit.fine > 0.5:
        for x in (12.88, 12.985):
            for y in (1.36, 1.51):
                lathe(kit, "body", (e * x, y, s * q), (0, 0, s), [(0.011, 0), (0.009, 0.007), (0, 0.008)], rust.but(colour="#3b322b"), 6)


def post(kit, e, s, path, y0, y1, paint):
    """A rounded pillar: a path of (distance from the middle, distance out) carried up from one height to another, shut at both ends."""
    path = np.array(path)
    mid = path[len(path) // 2]
    ends = path[[0, -1]].mean(0)
    grid(kit, "body", [[(e * d, y, s * z) for d, z in path] for y in (y0, y1)], paint, out=(e * (mid - ends)[0], 0, s * (mid - ends)[1]), crease=60, whole=True)
    n = len(path)
    fan = [(0, i, i + 1) for i in range(1, n - 1)]
    for y, up in ((y0, -1), (y1, 1)):
        p = [(e * d, y, s * z) for d, z in path]
        a, b, c = (np.array(p[i]) for i in (0, n // 2, n - 1))
        kit.add("body", p, fan if np.cross(b - a, c - a)[1] * up > 0 else [t[::-1] for t in fan], paint.but(grime=1))


def doorway(kit, skin, e):
    """A door set back between two rounded pillars, in two leaves: the narrow one turns in about the jamb and takes the other with it."""
    s, name = skin.side, f"{'right' if skin.side > 0 else 'left'}-{'ahead' if e > 0 else 'behind'}"
    d0, fold, d1, y0, y1 = LEAF
    X = lambda d: e * d
    inner = [(DOOR_FROM, 1.36), (DOOR_FROM, HALF_M), (10.322, 1.430), (10.345, 1.437), (10.410, 1.437), (10.442, 1.425), (10.464, 1.397), (10.474, 1.350), (10.474, 1.190)]
    outer = [(DOOR_TO, 1.36), (DOOR_TO, HALF_M), (11.543, 1.430), (11.522, 1.439), (11.488, 1.436), (11.462, 1.420), (11.448, 1.393), (11.444, 1.350), (11.444, 1.190)]
    post(kit, e, s, inner, 1.077, FLASHING[1], GREY)
    post(kit, e, s, outer, 0.705, FLASHING[1], GREY)
    # Over it a gutter that keeps the rain off, and the plate behind that.
    moulding(kit, Upright(s, HALF_M), X(10.331), X(11.559), 3.143, [(-0.016, -0.03), (-0.016, 0.052), (-0.010, 0.060), (0.004, 0.060), (0.016, 0.040), (0.018, -0.03)], PLAIN)
    Upright(s, 1.272).panel(kit, "body", rect(X(10.474), X(11.444), y1 + 0.010, 3.130), GREY.but(colour="#6f7074"), step=(3, 3))
    grid(kit, "body", [[(X(d), 3.127, s * z) for d in (10.46, 11.46)] for z in (1.26, 1.45)], GREY.but(colour="#55565a"), out=(0, -1, 0), whole=True)
    grid(kit, "body", [[(X(d), y1 + 0.010, s * z) for d in (10.474, 11.444)] for z in (1.19, 1.272)], GAP, out=(0, -1, 0), whole=True)
    # The frame the leaves shut against.
    Upright(s, LEAF_Z - 0.052).panel(kit, "body", rect(X(10.470), X(11.446), 1.095, y1 + 0.02), GAP, [rect(X(d0 + 0.045), X(d1 - 0.045), 1.153, y1 - 0.035)], step=(3, 3))
    sill = GREY.but(metal=0.5)
    box(kit, "body", X(10.474), X(11.444), 1.098, 1.128, s * 1.15, s * (LEAF_Z + 0.012), sill, 0.004)
    box(kit, "body", X(10.474), X(11.444), 1.040, 1.100, s * 1.10, s * 1.165, GREY, 0)
    leaves(kit, e, s, name)
    steps(kit, e, s)
    # The rail one pulls oneself up by, on the outer pillar.
    x, bow = X(11.377), 1.405
    tube(kit, "body", [(X(11.450), 2.200, s * 1.412), (X(11.432), 2.197, s * bow), (X(11.395), 2.180, s * bow), (x, 2.130, s * bow), (x, 1.750, s * bow), (x, 1.370, s * bow), (X(11.395), 1.318, s * bow), (X(11.432), 1.299, s * bow), (X(11.450), 1.296, s * 1.412)], 0.0125, STEEL, 8, 3)
    for y in (2.205, 1.292):
        box(kit, "body", X(11.436), X(11.468), y - 0.026, y + 0.026, s * 1.385, s * 1.424, STEEL, 0.004)


def leaves(kit, e, s, name):
    d0, fold, d1, y0, y1 = LEAF
    out, t = Upright(s, LEAF_Z), 0.044
    X = lambda d: e * d
    thin, wide = f"door-{name}-thin", f"door-{name}-wide"
    turned = Upright(s, LEAF_Z - t - 0.002)
    turned.turn = -s
    out.plate(kit, thin, rect(X(d0), X(fold - 0.0015), y0, y1), t, DOOR_GREEN, -t, edge=0.003, back=True)
    out.plate(kit, thin, rect(X(fold - 0.012), X(fold + 0.012), y0 + 0.004, y1 - 0.004), 0.003, RUBBER, -t - 0.006, edge=0.001, back=True)
    turned.panel(kit, thin, rect(X(d0 + 0.004), X(fold - 0.006), y0 + 0.004, y1 - 0.004), RED, step=(3, 3))
    w0, w1, v0, v1 = DOOR_WINDOW
    pane = round_rect(min(X(w0), X(w1)), v0, max(X(w0), X(w1)), v1, 0.125, 6)
    rim = grown(pane, 0.030)
    edge = d1 - 0.070
    out.plate(kit, wide, rect(X(fold + 0.0015), X(edge), y0, y1), t, DOOR_GREEN, -t, holes=[rim], edge=0.003, back=True)
    turned.panel(kit, wide, rect(X(fold + 0.006), X(edge - 0.004), y0 + 0.004, y1 - 0.004), RED, [rim], step=(3, 3))
    out.sweep(kit, wide, pane, [(0.036, -t - 0.004), (0, -t - 0.004), (0, 0.004), (0.006, 0.010), (0.026, 0.010), (0.036, 0.002)], RUBBER)
    out.panel(kit, f"{wide}-glass", pane, None, h=-0.014, step=(3, 0.4))
    out.plate(kit, wide, rect(X(edge), X(d1), y0, y1), t - 0.004, RUBBER, -t + 0.001, edge=0.008, back=True)
    turned.panel(kit, wide, round_rect(min(X(edge - 0.16), X(edge - 0.006)), y0 + 0.006, max(X(edge - 0.16), X(edge - 0.006)), y0 + 0.20, 0.05), RUBBER, h=0.0015, step=(3, 3))
    pin = s * e * 90
    kit.hinges[thin] = dict(x=X(d0), z=s * LEAF_Z, inDeg=0, outDeg=pin)
    kit.hinges[wide] = kit.hinges[f"{wide}-glass"] = dict(x=X(fold), z=s * LEAF_Z, inDeg=0, outDeg=-pin, onX=X(d0), onZ=s * LEAF_Z)
    if kit.fine < 0.5:
        return
    for y in (1.242, 2.895):                                # hinges on the outside, and the knobs of the pins
        rod(kit, thin, (X(fold - 0.002), y - 0.052, s * (LEAF_Z + 0.002)), (X(fold - 0.002), y + 0.052, s * (LEAF_Z + 0.002)), 0.0085, RUBBER, 8)
    for y in (1.186, 2.941):
        lathe(kit, thin, (X(10.523), y, s * LEAF_Z), (0, 0, s), [(0.009, 0), (0.008, 0.005), (0, 0.006)], RUBBER, 10)
    # The lock and its lever.
    out.plate(kit, wide, rect(X(11.215), X(11.273), 1.690, 1.847), 0.009, STEEL, 0.0, edge=0.003)
    rod(kit, wide, (X(11.245), 1.792, s * (LEAF_Z + 0.006)), (X(11.245), 1.792, s * (LEAF_Z + 0.034)), 0.012, STEEL, 12)
    tube(kit, wide, [(X(11.245), 1.792, s * (LEAF_Z + 0.030)), (X(11.215), 1.806, s * (LEAF_Z + 0.032)), (X(11.158), 1.852, s * (LEAF_Z + 0.036))], 0.0075, STEEL, 8, 3)
    lathe(kit, wide, (X(11.245), 1.737, s * (LEAF_Z + 0.009)), (0, 0, s), [(0.012, 0), (0.011, 0.004), (0.006, 0.001), (0, 0.001)], IRON, 10)
    rod(kit, wide, (X(11.24), 1.79, s * (LEAF_Z - t)), (X(11.24), 1.79, s * (LEAF_Z - t - 0.04)), 0.012, STEEL, 10)
    box(kit, wide, X(11.13), X(11.25), 1.780, 1.800, s * (LEAF_Z - t - 0.048), s * (LEAF_Z - t - 0.034), STEEL, 0.004)


def steps(kit, e, s):
    """Two steps between casings under a door, and the one that swings out over the gap to a platform."""
    X, sheet, g = lambda d: e * d, GREY.but(colour="#9a9893", grime=0.8), s
    def slab(shape, z0, z1, paint, edge=0.006):
        plate(kit, "body", np.array(shape), z1 - z0, lambda x, y, h: np.stack([e * x, y, g * (z0 + h)], -1), paint, edge=edge, back=True)
    slab([(10.225, 0.983), (10.360, 0.756), (10.620, 0.756), (10.620, 1.062), (10.225, 1.062)], 1.16, 1.402, sheet, 0.012)
    y0, y1 = 0.756, 1.062
    ring = [(10.619, 1.402), (10.755, 1.215), (10.755, 1.16), (10.619, 1.16)]
    p = np.array([(X(d), y, g * z) for y in (y0, y1) for d, z in ring])
    faces = [(0, 1, 5, 4), (1, 2, 6, 5), (4, 5, 6, 7), (0, 3, 2, 1)]
    mid = p.mean(0)
    kit.add("body", p, [f if np.cross(p[f[1]] - p[f[0]], p[f[2]] - p[f[0]]) @ (p[list(f)].mean(0) - mid) > 0 else f[::-1] for f in faces], sheet)
    box(kit, "body", X(11.318), X(11.446), 0.772, 1.082, g * 1.15, g * 1.402, sheet, 0.010)
    box(kit, "body", X(10.74), X(11.33), 0.86, 1.10, g * 1.10, g * 1.150, sheet, 0)          # the riser
    box(kit, "body", X(10.745), X(11.320), STEP_Y[0] - 0.036, STEP_Y[0], g * 1.12, g * 1.362, sheet, 0.005)
    box(kit, "body", X(10.752), X(11.314), STEP_Y[0] - 0.002, STEP_Y[0] + 0.004, g * 1.15, g * 1.358, TREAD_YELLOW, 0)
    box(kit, "body", X(10.752), X(11.314), 0.784, STEP_Y[0] - 0.034, g * 1.10, g * 1.318, sheet, 0)
    slab([(10.793, 0.680), (11.264, 0.680), (11.292, 0.786), (10.765, 0.786)], 1.02, 1.262, sheet)
    if kit.fine > 0.5:
        box(kit, "body", X(10.963), X(11.123), 0.967, 1.059, g * 1.148, g * 1.1535, STEEL.but(rough=0.4), 0.002)
    # The swinging step, on two arms.
    out = [(10.375, 1.19), (11.430, 1.19), (11.430, 1.420), (11.330, 1.505), (10.560, 1.505), (10.375, 1.420)]
    plate(kit, "body", np.array(out), 0.018, lambda x, z, h: np.stack([e * x, STEP_Y[1] - 0.018 + h, g * z], -1), TREAD_YELLOW, edge=0.004, back=True)
    for d in (10.66, 11.20):
        rod(kit, "body", (X(d), 0.600, g * 1.24), (X(d), 0.790, g * 1.09), 0.018, IRON, 8)


def fairing(kit, s):
    f, (x0, x1, y1, y0) = Fairing(s), FAIRING
    shape = np.array([(-x1, y0), (x1, y0), (x0, y1), (-x0, y1)])
    heights = [0.655, 0.68, 0.72, 0.78, 0.86]
    lamp = round_rect(1.79, 0.70, 2.03, 0.845, 0.07, 5)
    f.panel(kit, "body", shape, FAIRING_INK, [lamp], step=(3.7, 1), levels=heights)
    f.sweep(kit, "body", lamp, [(-0.012, -0.05), (-0.010, 0.0), (0.0, 0.006), (0.016, 0.006), (0.020, 0.0)], FAIRING_INK.but(colour="#4b443c"))
    Upright(s, 1.30).panel(kit, "body", grown(lamp, 0.02), GAP, step=(3, 3))
    foot = [(x, y0) for x in (-x1, x1)]
    grid(kit, "body", [[(x, y, s * z) for x, _ in foot] for y, z in ((y0, 1.268), (y0 - 0.006, 1.255), (y0 - 0.002, 1.16))], FAIRING_INK.but(grime=1), out=(0, -1, 0), whole=True)
    grid(kit, "body", [[(x, y1, s * z) for x in (-x0, x0)] for z in (1.393, 1.30)], FAIRING_INK.but(grime=1), out=(0, 1, 0), whole=True)
    for e in (-1, 1):                                       # its ends
        rows = [[(e * (x1 + (x0 - x1) * (y - y0) / (y1 - y0)), y, s * z) for z in (1.16, float(f.half(y)))] for y in (y0, *heights, y1)]
        grid(kit, "body", rows, FAIRING_INK.but(colour="#4b443c"), out=(e, 0, 0), whole=True)
        if kit.fine > 0.5:
            for x in (7.27, 4.35, 1.45):                    # ASSUMED but for the one near its end: where its sheets meet
                f.line(kit, "body", [(e * (x + 0.02), y0 + 0.004), (e * (x + 0.03), y1 - 0.004)], GAP, 0.006, 0.0008)
    if kit.fine > 0.5:
        skin = f
        for x in (6.45, 4.75, -4.75, -6.45):                  # the catches along the upper edge
            skin.plate(kit, "body", rect(x - 0.13, x + 0.13, 0.918, 0.932), 0.008, FAIRING_INK.but(colour="#a59a8c"), 0.0, edge=0.002)
            skin.plate(kit, "body", rect(x + 0.22, x + 0.28, 0.905, 0.925), 0.010, IRON, 0.0, edge=0.002)


def mark_shape():
    """CP's mark, one metre wide, its foot at 0: the outline of src/unit-models/cp-logo.ts."""
    out, at = [], [107.0, 0.0]
    def line(x, y): out.append((x, y)); at[:] = [x, y]
    def bend(*c):
        p = np.array([at, *zip(c[::2], c[1::2])], float)
        for t in np.linspace(0, 1, 6 if len(p) == 4 else 4)[1:]:
            q = p
            while len(q) > 1:
                q = q[:-1] * (1 - t) + q[1:] * t
            out.append(tuple(q[0]))
        at[:] = c[-2:]
    out.append((107, 0)); line(42, 0); bend(18, 0, 0, 22, 0, 48); bend(0, 75, 18, 97, 42, 97); line(93, 97); bend(105, 97, 112, 80); line(140, 37); bend(143, 32, 151, 32)
    line(193, 32); bend(205, 32, 211, 40, 211, 50); bend(211, 61, 205, 69, 193, 69); line(157, 69); bend(143, 69, 137, 80); line(112, 122); line(149, 122); line(160, 105); bend(164, 98, 168, 98)
    line(197, 98); bend(223, 98, 242, 78, 242, 50); bend(242, 22, 223, 0, 197, 0); line(145, 0); bend(133, 0, 124, 13); line(97, 57); bend(92, 65, 80, 65)
    line(42, 65); bend(34, 65, 29, 57, 29, 48); bend(29, 36, 37, 28, 47, 28); line(90, 28)
    p = np.array(out) / 242
    return np.c_[p[:, 0], 0.504 - p[:, 1]]


def fittings(kit, kind, skin, name):
    """What is fixed to a side: the mark, holders and plates, and where the game writes."""
    s = skin.side
    M = lambda x: s * x                                     # the mark stands to the right as one looks at it: ASSUMED of the left side
    wide = 0.813
    p = mark_shape() * wide
    p = np.c_[p[:, 0] - wide / 2, p[:, 1]] * [s, 1] + [M(6.862), 1.371]
    top = Upright(s, HALF_M + RIB_HIGH)
    top.plate(kit, "body", p[::s], 0.024, MARK_INK, -SUNK, edge=0.002)
    def patch(what, x, y, w, h, up, on=skin, holes=()):
        on.panel(kit, f"mark-{what}-{name}", rect(x - w / 2, x + w / 2, y - h / 2, y + h / 2), None, holes, h=up, step=(3, 0.12 if on is not skin else 3))
    u = -0.25 if s > 0 else 0.96                             # its number, not in the same place on both sides
    top.plate(kit, "body", rect(u - 0.50, u + 0.50, 1.225, 1.377), 0.004 + SUNK, PLATE_BLUE, -SUNK, edge=0.001)
    patch("uic", u, 1.301, 0.98, 0.140, 0.0065, top)
    vent(kit, top)
    if kind == "bar":
        x, y, w, h = BAR_MARK
        patch("logo", x, y, w + 0.06, h + 0.04, 0.003)
        patch("bar", -7.35, 2.45, 1.10, 0.44, 0.003)
    # The plate that says where the train goes, on its two hooks.
    x0, x1 = M(8.463), M(9.228)
    away = 0.020
    top.plate(kit, "body", round_rect(min(x0, x1), 1.383, max(x0, x1), 1.691, 0.020, 3), 0.004, PLATE_BLUE, away, edge=0.001, back=True)
    patch("route", (x0 + x1) / 2, 1.537, 0.745, 0.280, away + 0.0065, top, [rect(M(x) - 0.030, M(x) + 0.030, 1.655, 1.690) for x in (8.542, 9.171)] + [rect(M(8.852) - 0.030, M(8.852) + 0.030, 1.380, 1.418)])
    if kit.fine > 0.5:
        for x in (8.542, 9.171):
            box(kit, "body", M(x) - 0.026, M(x) + 0.026, 1.640, 1.750, s * (HALF_M + 0.008), s * (HALF_M + 0.018), PLAIN, 0.002)
            box(kit, "body", M(x) - 0.010, M(x) + 0.010, 1.668, 1.722, s * (HALF_M + 0.016), s * (HALF_M + 0.044), IRON, 0.003)
        box(kit, "body", M(8.852) - 0.028, M(8.852) + 0.028, 1.360, 1.392, s * (HALF_M + 0.008), s * (HALF_M + 0.018), PLAIN, 0.002)
        box(kit, "body", M(8.852) - 0.012, M(8.852) + 0.012, 1.370, 1.415, s * (HALF_M + 0.018), s * (HALF_M + 0.046), IRON, 0.003)
    for e in (-1, 1):
        here = "ahead" if e > 0 else "behind"
        x = e * 9.970
        if kit.fine > 0.5:
            box(kit, "body", x - 0.052, x + 0.052, 1.628, 1.682, s * (HALF_M + 0.004), s * (HALF_M + 0.034), PLAIN, 0.004)
        c = e * 9.80                                        # the card with its number in the train
        top.plate(kit, "body", rect(c - 0.090, c + 0.090, 1.552, 1.704), 0.008 + SUNK, PLATE_BLUE, -SUNK, edge=0.001)
        patch(f"card-{here}", c, 1.628, 0.170, 0.142, 0.0105, top)
        inside = -0.0085 if e > 0 else 0.003
        patch(f"class-{here}", e * 11.975, 2.360, 0.46, 0.60, inside)
        patch(f"under-{here}", *((12.015, 1.620, 0.68, 0.50) if e > 0 else (-11.930, 1.635, 0.75, 0.60)), 0.003, holes=[rect(11.944, 12.020, 1.487, 1.650)] if e > 0 else ())
        if kind != "bar" or e > 0:
            patch(f"seats-{here}", e * (9.965 if e > 0 else 9.930), 2.080, 0.64, 0.12, 0.003)
        patch(f"lift-{here}", e * 9.858, 1.128, 0.094, 0.060, 0.0065)
        patch(f"water-{here}", e * 11.98, 0.794, 0.10, 0.10, 0.003)
    f = Fairing(s)                                          # signs on the fairing; those of the right side are ASSUMED to stand as on the left
    for what, x, w in (("speed", 3.70, 0.84), ("notes", 0.37, 2.10), ("brake", 3.02, 0.50), ("label", -0.88, 0.36)):
        f.panel(kit, f"mark-{what}-{name}", rect(-s * x - w / 2, -s * x + w / 2, 0.795, 0.945), None, h=0.003, step=(0.7, 0.03))


def vent(kit, top):
    """Under a window in the middle the ribs stop at a plate: with a louvre in it on the left, plain on the right."""
    if top.side > 0:
        top.plate(kit, "body", rect(0.17, 1.72, 1.335, 1.930), 0.005 + SUNK, PLAIN, -SUNK, edge=0.002)
        return
    x0, x1, y0, y1 = -1.71, -0.28, 1.515, 1.820
    top.plate(kit, "body", rect(-1.800, -0.180, 1.420, 1.936), 0.005 + SUNK, PLAIN, -SUNK, holes=[rect(x0, x1, y0, y1)], edge=0.002)
    top.panel(kit, "body", rect(x0 - 0.01, x1 + 0.01, y0 - 0.01, y1 + 0.01), GAP, h=0.0006, step=(3, 3))
    n = 7
    for k in range(n) if kit.fine > 0.5 else ():
        y = y0 + (k + 0.5) * (y1 - y0) / n
        moulding(kit, top, x0, x1, y, [(0.012, 0.0008), (-0.012, 0.012), (-0.014, 0.014), (0.015, 0.004), (0.017, 0.002)], PLAIN, 20)
