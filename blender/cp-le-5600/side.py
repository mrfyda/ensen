"""A side of the cab with its door, window and mirror, made for the cab that leads, and the sides and grilles between the cabs."""
import numpy as np

from lib.kit import box, cut, grid, grown, lathe, plate, rod, round_rect, rounded, tube
from lib.skin import Skin

from front import HOLLOW, HOOD_INK, RED_DULL, panel
from plan import *  # noqa: F403
from shell import END, Cheek

ROUND = 5                                                   # how many pieces make a corner of the window
LEDGE_Y = 3.205                                             # the upper edge of the sheets between the cabs


def rect(x0, x1, y0, y1):
    return np.array([(x0, y0), (x1, y0), (x1, y1), (x0, y1)], float)


def hollow(kit, skin, path, deep, wall, floor, lip=None, step_=3):
    """A pressed recess. Returns its hole."""
    path = skin.bent(path)
    if kit.fine < 0.5:
        skin.panel(kit, "body", path, floor, h=0.0012, step=(3, 3))
        return None
    skin.sweep(kit, "body", path, [(-0.003, -deep), (0.003, 0.0)], lip or wall, crease=50)
    skin.panel(kit, "body", grown(path, 0.001), floor, h=-deep, step=(step_, step_))
    return grown(path, 0.003)


def cab_side(kit, s, edges):
    skin = Cheek(s)
    front, _, shoulder = edges
    whole = kit.fine > 0.5
    a, b = front[:, :2], shoulder[:, :2]
    corner, top = (7.080, 3.800), 3.800
    lip_x = np.linspace(9.312, a[0, 0], 4)
    under = [(GREY_X, SOLE), (DRAWN_FROM, SOLE), (7.566, SOLE), (7.805, 0.983), (8.600, 0.840), (9.312, 0.840), *((x, LIP) for x in lip_x[:-1])]
    outline = np.vstack([under, a, b[1:], falls(b[-1], corner)[1:], [(DRAWN_FROM, top), *((GREY_X, y) for y in (top, SHOULDER + 0.03, SHOULDER, SHOULDER - 0.03, 2.60, BAND_Y))]])
    holes = [*door(kit, skin), window(kit, skin), *slots(kit, skin), *mirror(kit, skin, s), step(kit, skin, s), port(kit, skin, PORTS[0])]
    band = np.array([(GREY_X - 1, SOLE - 1), (9.313, SOLE - 1), (9.313, LIP + 1e-4), (9.288, LIP + 1e-4), (9.288, BAND_Y), (GREY_X - 1, BAND_Y)])
    grey = np.array([(GREY_X - 1, BAND_Y), (GREY_X, BAND_Y), (GREY_X + 0.012, SHOULDER), corner, (corner[0], 5), (GREY_X - 1, 5)])
    lines = [a - [d, 0] for d in ((0.035, 0.08, 0.145, 0.22, 0.33) if whole else (0.07, 0.24))]
    lines += [b - [0, d] for d in ((0.025, 0.060, 0.105) if whole else (0.08,))]
    xs = np.linspace(GREY_X, 9.9, 7)
    lines += [np.c_[xs, np.full(len(xs), y)] for y in (*((1.960, 2.000) if whole else ()), 2.60, SHOULDER - 0.03, SHOULDER, SHOULDER + 0.03)]
    ys = np.linspace(0.8, 4.1, 12)
    lines += [np.c_[np.full(len(ys), x), ys] for x in ((7.0, 7.81, 8.75, 9.1) if whole else (7.0, 8.0, 9.0))]
    panel(kit, skin, "body", outline, RED, [h for h in holes if h is not None], [(band, BAND), (grey, GREY)], lines)
    # The band's front edge, and a rail of light along its foot over the skirt.
    p = skin.base(np.full(2, 9.312), np.array([0.840, LIP]))
    grid(kit, "body", np.stack([p, p - [0.004, 0, s * 0.012], p - [0.06, 0, s * 0.03]], 1), BAND, out=(1, 0, 0), crease=50, whole=True)
    skin.sweep(kit, "body", [(7.805, 0.981), (8.600, 0.838), (9.300, 0.838)], [(-0.004, -0.02), (-0.004, 0.006), (0.004, 0.006), (0.006, 0.0)], BAND.but(rough=0.28), closed=False, crease=40)
    lip = skin.base(lip_x, np.full(4, LIP))
    grid(kit, "body", np.stack([lip, lip - [0, 0.003, s * 0.014], lip - [0, 0.003, s * 0.12]]), RED_DULL, out=(0, -1, 0), crease=50, whole=True)
    rear(kit, skin, s, b[-1], corner)
    skirt(kit, s)
    marks(kit, skin, s)


def falls(high, low, n=5):
    """From the hood's rear edge down to the deck, as (x, y): level at first, then ever steeper."""
    t = np.linspace(0, np.pi / 2, n)
    return np.c_[high[0] + (low[0] - high[0]) * np.sin(t), low[1] + (high[1] - low[1]) * np.cos(t)]


def rear(kit, skin, s, high, corner):
    """Where the hood falls back to the deck beside its notch."""
    from shell import Hood, NOTCH
    outer = falls(high, corner)
    outer = skin.base(outer[:, 0], outer[:, 1])
    cols = []
    for k in np.linspace(0, 1, 6):                          # from the notch out to the side
        z = NOTCH[1] + (abs(outer[0, 2]) - NOTCH[1]) * k
        top = Hood().base(END, -s * z)
        line = falls(top[:2], (END - 0.20 + (corner[0] - END + 0.20) * k, 3.806 + (corner[1] - 3.806) * k))
        cols.append(np.c_[line, s * (NOTCH[1] + (np.abs(outer[:, 2]) - NOTCH[1]) * k)])
    cols[-1] = outer
    inner = cols[0]                                         # and its side to the notch
    grid(kit, "body", np.stack([inner, np.c_[inner[:, 0], np.full(len(inner), 3.800), inner[:, 2]]]), HOLLOW, out=(0, 0, -s), whole=True)
    grid(kit, "body", np.stack(cols, 1), HOOD_INK, out=(-1, 0.5, 0), crease=35, whole=True)


def door(kit, skin):
    x0, x1, y0, y1, r = DOOR
    path = round_rect(x0, y0, x1, y1, r, 4)
    holes = [skin.groove(kit, "body", path, RED_GAP, 0.009, 0.012)]
    for y, r in WELLS:
        t = np.radians(np.linspace(108, 252, 9 if kit.fine > 0.5 else 6))
        edge = x1 - 0.008
        d = np.vstack([[(edge, y - r * 0.96), (edge, y + r * 0.96)], np.c_[edge + 0.045 + (r + 0.045) * np.cos(t), y + r * np.sin(t)]])
        holes.append(hollow(kit, skin, d, 0.046, RED, RED, step_=0.085))
        if kit.fine < 0.5:
            continue
        low = y < 2
        a, b = (y - 0.135, y + 0.065) if low else (y - 0.141, y + 0.060)
        skin.plate(kit, "body", round_rect(edge - 0.048, a, edge - 0.004, b, 0.020, 3), 0.006, STEEL.but(rough=0.4), -0.046, edge=0.002)
        p, q = skin.at(edge - 0.024, y - 0.004, -0.044), skin.at(edge - 0.024, y - 0.004, -0.004)
        lathe(kit, "body", p, q - p, [(0.019, 0), (0.018, 0.032), (0, 0.037)], STEEL, 8)
        tube(kit, "body", [skin.at(edge - 0.024, y - 0.004, -0.010), skin.at(edge - 0.060, y - 0.004, -0.004), skin.at(edge - 0.144, y + 0.003, -0.004)], 0.0095, STEEL, 5, 2)
        if low:
            p = skin.at(edge - 0.024, y - 0.090, -0.040)
            lathe(kit, "body", p, skin.normal(edge, y), [(0.014, 0), (0.013, 0.008), (0, 0.009)], STEEL, 8)
    x0, x1, y0, y1 = SILL
    skin.plate(kit, "body", rect(x0, x1, y0, y1), 0.004, STEEL.but(colour="#8f908c", rough=0.5), 0.0, edge=0.001)
    return holes


def window(kit, skin):
    glass = rounded(WINDOW, WINDOW_ROUND, ROUND if kit.fine > 0.5 else 2)
    skin.sweep(kit, "body", glass, [(0.0, -0.026), (0.003, -0.001), (0.020, 0.001), (0.024, 0.005), (0.036, 0.005), (0.040, 0.000)], RED, crease=40)
    skin.sweep(kit, "body", glass, [(0.039, -0.002), (0.041, 0.005), (0.046, 0.005), (0.049, -0.002)], RUBBER, crease=40)
    skin.panel(kit, "glass", grown(glass, 0.001), None, h=-0.018, step=(3, 3))
    skin.sweep(kit, "body", glass, [(0.03, -0.155), (0.03, -0.105), (-0.001, -0.024)], RUBBER)      # and through the wall inside
    if kit.fine > 0.5:                                      # where the frame drains, either side of a tab
        for a, b in ((8.130, 8.291), (8.353, 8.455)):
            skin.line(kit, "body", [(a, 3.218), (b, 3.218)], RED_GAP, 0.007, 0.0012)
        skin.plate(kit, "body", rect(8.293, 8.351, 3.204, 3.226), 0.005, RED, edge=0.001)
    return grown(glass, 0.046)


def slots(kit, skin):
    """Rails to hold on to at either side of the door, each between two hollows that go down into the band."""
    out = []
    for x0, x1 in SLOTS:
        for a, b in ((x0, x0 + 0.056), (x1 - 0.057, x1)):
            for y0, y1, wall, floor in ((SLOT_Y[0], SLOT_Y[1] - 0.006, BAND, BAND.but(colour="#1d2124")), (SLOT_Y[2], SLOT_Y[3], RED, RED.but(colour="#7c0b10"))):
                out.append(hollow(kit, skin, rect(a, b, y0, y1), 0.045, wall, floor))
    return out


def mirror(kit, skin, s):
    """The cover that swings out with a mirror on its back, the arm that carries it, and the hollow it closes. ASSUMED: the outline of the glass, which no photograph shows."""
    whole, kit.fine = kit.fine, 1.0                         # one form for near by and far
    hole = hollow(kit, skin, HATCH_HOLE, HATCH_DEEP, HATCH_WALL, HATCH_FLOOR, step_=3)
    skin.plate(kit, "body", [(8.627, 3.099), (8.688, 3.099), (8.688, 3.168), (8.627, 3.168)], 0.004, RED, -0.044, edge=0.001)
    for y in (3.114, 3.153):
        lathe(kit, "body", skin.at(8.668, y, -0.040), skin.normal(8.668, y), [(0.006, 0), (0, 0.003)], STEEL, 5)
    rod(kit, "body", skin.at(8.778, 2.772, 0.004 - HATCH_DEEP), skin.at(8.716, 3.048, -0.046), 0.004, RED, 4)
    cover(kit, skin, s)
    arm(kit, s)
    kit.fine = whole
    if kit.fine > 0.5:
        skin.line(kit, "body", [(8.627, 3.090), (8.760, 2.808)], RED_GAP, 0.003, 0.0006)
    return [hole]


def cover(kit, skin, s):
    name = f"mirror-{'right' if s > 0 else 'left'}"
    lid = grown(np.array(HATCH), -0.005)
    plate(kit, name, lid, 0.010, lambda x, y, h: skin.at(x, y, h - 0.009), RED, edge=0.002, back=True)
    for x, ys in ((8.928, (3.124, 3.025, 2.925, 2.826)), (8.776, (3.117, 3.018, 2.920, 2.819))):
        for y in ys:
            lathe(kit, name, skin.at(x, y, 0.0011), skin.normal(x, y), [(0.0035, 0), (0, 0.0004)], HATCH_WALL, 5)
    pane = np.array([(8.966, 2.760), (8.963, 3.036), (8.768, 3.036), (8.770, 2.820), (8.797, 2.760)])
    skin.sweep(kit, name, pane, [(-0.008, -0.0165), (-0.006, -0.0185), (0.0, -0.0175), (0.001, -0.009)][::-1], RUBBER)
    v, f = cut(grown(pane, -0.007))
    kit.add(name, skin.at(v[:, 0], v[:, 1], -0.0168), [t[::-1] for t in skin._way(f)], CHROME.but(rough=0.04), -skin.normal(v[:, 0], v[:, 1]))
    (x, z), (px, pz) = ELBOW, POST
    rod(kit, name, (x, 3.050, s * z), (x, 3.142, s * z), 0.009, RED, 6)
    for y in (3.056, 3.136):                                # what it is held by
        rod(kit, name, (x, y, s * z), skin.at(x - 0.02, y, -0.009), 0.007, RED, 4)
    kit.hinges[name] = dict(x=x, z=s * z, inDeg=0, outDeg=s * COVER_OUT, onX=px, onZ=s * pz, onDeg=-s * ARM_OUT)


def arm(kit, s):
    """A sheet with two holes between a level flange and one that slopes, on a tube round the post, with a bar and a cable under it."""
    name = f"mirror-arm-{'right' if s > 0 else 'left'}"
    post, end = np.array(POST), np.array(ELBOW)
    long = np.hypot(*(end - post))
    u = (end - post) / long
    back = np.array([u[1], -u[0]])                          # away from the cover, which is ahead when it is out
    at = lambda a, y, h: np.stack(np.broadcast_arrays(post[0] + u[0] * a + back[0] * h, y, s * (post[1] + u[1] * a + back[1] * h)), -1)
    foot, top = 3.095, lambda a: 3.165 - 0.033 * np.asarray(a) / long
    web = [(0, foot), (long, foot), (long, top(long)), (0, top(0))]
    holes = [[(0.030, foot + 0.014), (0.082, foot + 0.010), (0.070, foot + 0.046), (0.034, foot + 0.050)], [(0.108, foot + 0.009), (0.172, foot + 0.009), (0.172, foot + 0.024), (0.108, foot + 0.036)]]
    plate(kit, name, web, 0.003, lambda a, y, h: at(a, y, h), RED, [np.array(h) for h in holes], edge=0, back=True)
    shelf = [(0, 0), (long, 0), (long - 0.006, 0.026), (0, 0.030)]
    plate(kit, name, shelf, 0.004, lambda a, h, k: at(a, foot + k, h), RED, edge=0, back=True)
    plate(kit, name, shelf, 0.004, lambda a, h, k: at(a, top(a) - k, h), RED, edge=0, back=True)
    rod(kit, name, at(0, 3.045, 0), at(0, 3.168, 0), 0.011, RED, 8)
    plate(kit, name, [(0.085, 3.052), (long, 3.052), (long, 3.092), (0.085, 3.092)], 0.005, lambda a, y, h: at(a, y, h - 0.018), HATCH_WALL, edge=0, back=True)
    tube(kit, name, [at(0.004, 3.060, 0.012), at(0.045, 3.034, 0.016), at(0.110, 3.024, 0.014), at(long - 0.01, 3.060, 0.006)], 0.0035, RUBBER, 4, 3)
    # The strip that fills the corner beside the cover while that is in.
    strip = lambda x, y, h: np.stack(np.broadcast_arrays(x, y, s * (post[1] + h)), -1)
    bent = np.array([(8.739, 0.0445), (8.706, 0.0445), (8.698, 0.036), (8.696, 0.012)])
    for (x0, h0), (x1, h1) in zip(bent, bent[1:]):
        for way in (1, -1):
            kit.add(name, [strip(x0, 3.057, h0), strip(x1, 3.057, h1), strip(x1, 3.167, h1), strip(x0, 3.167, h0)], [(0, 1, 2, 3)[::way]], RED)
    kit.hinges[name] = dict(x=POST[0], z=s * POST[1], inDeg=0, outDeg=-s * ARM_OUT)


def step(kit, skin, s):
    x0, x1, y0, y1 = STEP
    hole = hollow(kit, skin, round_rect(x0, y0, x1, y1, 0.020, 3), 0.140, BAND, DARK)
    p = skin.at(np.array([x0 + 0.01, x1 - 0.01]), SIDE_STEP_Y)
    box(kit, "body", x0 + 0.006, x1 - 0.006, SIDE_STEP_Y - 0.030, SIDE_STEP_Y, p[1, 2] - s * 0.13, p[1, 2] - s * 0.002, TREADPLATE, 0)
    return hole


def port(kit, skin, where):
    """A round socket for the depot's supply under a bar, and the small plate beside it."""
    x, y, r = where
    t = np.radians(np.arange(14) * 360 / 14)
    ring = np.c_[x + r * np.cos(t), y + r * np.sin(t)]
    hole = hollow(kit, skin, ring, 0.055, BAND, BAND.but(colour="#131517"))
    if kit.fine > 0.5:
        o, n = skin.at(x, y, -0.054), skin.normal(x, y)
        lathe(kit, "body", o, n, [(r * 0.58, 0), (r * 0.55, 0.020), (0, 0.022)], BAND.but(colour="#2c3134"), 12)
        across = np.array([1.0, 0, 0])
        for dy, w in ((r * 0.74, r * 0.36), (-r * 0.74, r * 0.20)):
            q = skin.at(x, y + dy, -0.030)
            rod(kit, "body", q - across * w, q + across * w, 0.007, IRON, 6)
        skin.plate(kit, "body", round_rect(x - r * 0.15, y - r * 0.72, x + r * 0.15, y + r * 0.72, 0.01, 2), 0.010, IRON, -0.036, edge=0.002)
        tube(kit, "body", [skin.at(x, y + r * 0.42, -0.024), skin.at(x, y + r * 0.34, -0.008), skin.at(x, y - r * 0.26, -0.008), skin.at(x, y - r * 0.34, -0.024)], 0.008, STEEL.but(rough=0.5, colour="#8b8d8c"), 5, 1)
    return hole


def skirt(kit, s):
    """The sheet before the bogie, drawn in towards its foot, and round the corner to the plough."""
    out = lambda x, y: s * (half(1.0) - drawn(x) - 0.018 - 0.075 * np.clip((0.66 - y) / 0.30, 0, 1) ** 2)
    xs, n = (7.805, 8.60, 9.045), 6 if kit.fine > 0.5 else 4
    ys = np.linspace(0.362, 0.99, n)
    rows = []
    for y in ys:
        x0 = np.interp(y, [0.362, 0.983], [8.126, 7.800])
        row = [(x, min(y, np.interp(x, [7.80, 8.60, 9.05], [0.990, 0.846, 0.846]))) for x in np.linspace(x0, 9.045, 7)]
        rows.append([(x, v, out(x, v)) for x, v in row])
    grid(kit, "body", rows, SKIRT, out=(0, 0, s), crease=30, whole=True)
    edge = np.array([r[0] for r in rows])
    grid(kit, "body", np.stack([edge, edge - [0, 0, s * 0.16]], 1), SKIRT, out=(-1, -0.4, 0), whole=True)
    foot = np.array(rows[0])
    grid(kit, "body", np.stack([foot, foot - [0, 0, s * 0.20]]), SKIRT, out=(0, -1, 0), whole=True)
    # Round the corner: from upright beside the seam to across under the beam.
    rows = []
    for y in np.linspace(0.366, 0.846, n):
        z = abs(out(9.05, y))
        r = 0.26
        t = np.radians(np.linspace(0, 78, 7))
        rows.append([*((9.045 + r * np.sin(q), y, s * (z - r * (1 - np.cos(q)))) for q in t)])
    grid(kit, "body", rows, SKIRT, out=(0.6, 0, s), crease=40, whole=True)
    last = np.array([r[-1] for r in rows])
    grid(kit, "body", np.stack([last, last + [0.03, 0, -s * 0.25], last + [0.02, 0, -s * 0.50]], 1), SKIRT, out=(1, 0, 0), crease=40, whole=True)


def marks(kit, skin, s):
    flat = lambda name, x0, x1, y0, y1, h=0.0016: skin.panel(kit, f"mark-{name}", rect(x0, x1, y0, y1), None, h=h, step=(0.3, 0.3))
    side = "right" if s > 0 else "left"
    if s < 0:                                               # each cab carries it on its left only
        flat("cp", 8.071, 8.794, 2.082, 2.465)
        flat("makers", 8.830, 9.262, 1.192, 1.436, 0.002)
        flat("weights", 6.225, 6.905, 1.055, 1.452, 0.002)
        flat("rates", 5.50, 5.89, 1.205, 1.445, 0.002)
    flat(f"cab-{side}", 6.985, 7.095, 2.815, 2.930)
    flat(f"bolt-{side}", 6.800, 6.900, 3.420, 3.545)
    flat(f"oil-{side}", 8.180, 8.246, 1.106, 1.190, 0.002)


def middle(kit, s):
    """Between the cabs: the band, the smooth sheets and the slope with its grilles."""
    skin = Skin(s, half)
    x0, x1 = -GREY_X, GREY_X
    levels = (SOLE, BAND_Y, SHOULDER, 3.800)
    ports = [port(kit, skin, p) for p in PORTS[1:]]
    # Three strips that meet at sharp edges.
    skin.panel(kit, "body", rect(x0, x1, SOLE, BAND_Y), BAND, ports, step=(1.7, 0.6))
    wall = lambda y0, y1, paint, holes=(): strip(kit, skin, x0, x1, y0, y1, paint, holes)
    wall(BAND_Y, SHOULDER, GREY)
    holes = []
    for k, (a, b) in enumerate(GRILLES):
        a, b = sorted((a, b) if s < 0 else (-a, -b))
        holes.append(grille(kit, skin, a, b, k == LOUVRED))
    wall(SHOULDER, 3.800, GREY_TOP, holes)
    skin.sweep(kit, "body", [(x0 + 0.10, LEDGE_Y), (x1 - 0.10, LEDGE_Y)], [(-0.004, 0.0002), (-0.003, 0.003), (0.0, 0.003), (0.012, 0.0003)], GREY, closed=False, crease=20)
    for q in (-4.4, 0.0, 4.4):                              # joints of the sheets
        skin.line(kit, "body", [(q, BAND_Y + 0.01), (q, LEDGE_Y - 0.01)], GREY.but(colour="#83857f"), 0.003, 0.0008)
    skin.line(kit, "body", [(x0, BAND_Y), (x1, BAND_Y)], GAP.but(colour="#2a2d30"), 0.004, 0.0008)
    skin.panel(kit, f"mark-uic-{'right' if s > 0 else 'left'}", rect(-0.60, 0.60, 1.262, 1.382), None, h=0.002, step=(0.6, 0.3))
    xs = np.array([-7.566, -DRAWN_FROM, DRAWN_FROM, 7.566])
    edge = np.c_[xs, np.full(4, SOLE), s * (half(SOLE) - drawn(xs))]
    grid(kit, "body", np.stack([edge, edge - [0, 0, s * 0.10]]), BAND, out=(0, -1, 0), whole=True)


def strip(kit, skin, x0, x1, y0, y1, paint, holes=()):
    """A flat part between two heights, shaded as flat right up to its edges."""
    v, f = cut(rect(x0, x1, y0, y1), [h for h in holes if h is not None], [[(x, y0), (x, y1)] for x in np.linspace(x0, x1, 9 if kit.fine > 0.5 else 5)[1:-1]])
    n = np.broadcast_to(skin.normal(0.0, (y0 + y1) / 2), (len(v), 3))
    kit.add("body", skin.base(v[:, 0], v[:, 1]), skin._way(f), paint, n)


def grille(kit, skin, a, b, level):
    """A frame in the slope with slats before a dark hole: upright ones, but in the wide one level ones on three posts."""
    y0, y1 = GRILLE_Y
    hole = rect(a, b, y0, y1)
    if kit.fine < 0.5:
        strip(kit, _Raised(skin, 0.0015), a, b, y0, y1, GRILLE.but(colour="#33383c", rough=0.6))
        return None
    skin.sweep(kit, "body", hole, [(-0.010, -0.045), (-0.009, 0.002), (0.0, 0.004), (0.004, 0.0)], GREY_TOP.but(colour="#8a8c8a"), crease=40)
    strip(kit, _Raised(skin, -0.044), a, b, y0, y1, GRILLE_DARK)
    if level:
        n = 12
        for k in range(n):
            y = y0 + 0.018 + (y1 - y0 - 0.036) * (k + 0.5) / n
            bar(kit, skin, [(a + 0.008, y), (b - 0.008, y)], [(-0.014, -0.028), (-0.005, -0.002), (0.011, -0.028)], GRILLE.but(colour="#3c4246"))
        for x in np.linspace(a, b, 5)[1:-1]:
            bar(kit, skin, [(x, y0 + 0.01), (x, y1 - 0.01)], [(-0.008, -0.034), (-0.008, -0.014), (0.008, -0.014), (0.008, -0.034)], GRILLE_DARK)
        return grown(hole, 0.003)
    n = round((b - a - 0.02) / 0.052)
    for k in range(n):
        x = a + 0.01 + (b - a - 0.02) * (k + 0.5) / n
        bar(kit, skin, [(x, y0 + 0.010), (x, y1 - 0.010)], [(-0.019, -0.024), (-0.004, -0.003), (0.017, -0.024)], GRILLE)
    return grown(hole, 0.003)


def bar(kit, skin, path, profile, paint):
    skin.sweep(kit, "body", path, profile, paint, closed=False, crease=40)


class _Raised(Skin):
    """A side moved outwards."""

    def __init__(self, skin, h):
        super().__init__(skin.side, skin.half)
        self.h = h

    def base(self, u, v):
        u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float))
        return super().base(u, v) + Skin.normal(Skin(self.side, self.half), u, np.clip(v, SHOULDER + 0.01, 3.79)) * self.h

    def normal(self, u, v):
        return Skin.normal(Skin(self.side, self.half), u, np.clip(v, SHOULDER + 0.01, 3.79))
