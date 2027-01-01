"""A cab's front: the red shell between its seams, the windscreen, the lamps and their louvres, and what stands on it. Made for the cab that leads."""
import numpy as np

from lib.kit import box, cut, grid, grown, inside, lathe, plate, rod, round_rect, rounded, tube

from plan import *  # noqa: F403
from shell import END, NOTCH, Front, Hood, normal_at, seams

FACE = Front()
POST = 0.046                                                # half of what stands between the two panes


def mirrored(half_):
    """A hole across the middle from its left half as one stands before it: (z, y) from its foot up."""
    p = np.asarray(half_, float)
    return np.vstack([np.c_[p[:, 0], p[:, 1]][::-1] * [-1, 1], p * [1, 1]])[::-1] * [-1, 1]


def every(path, step):
    """Closed, with corners at most so far apart."""
    p, out = np.asarray(path, float), []
    for a, b in zip(p, np.roll(p, -1, 0)):
        n = max(1, int(np.ceil(np.hypot(*(b - a)) / step)))
        out += [a + (b - a) * k / n for k in range(n)]
    return np.array(out)


def _off(points, outline):
    """How far points are from an outline."""
    a, b = outline, np.roll(outline, -1, 0)
    d = b - a
    t = np.clip(((points[:, None] - a) * d).sum(-1) / np.maximum((d * d).sum(-1), 1e-12), 0, 1)
    return np.linalg.norm(points[:, None] - a - t[..., None] * d, axis=-1).min(1)


def panel(kit, skin, mesh, outline, paint, holes=(), zones=(), lines=(), h=0.0):
    """As Surface.panel, on lines that are given: close together where the surface bends."""
    outline = np.asarray(outline, float)
    cuts = []
    for q in lines:                                         # only what lies inside, in runs
        q = np.asarray(q, float)
        keep = inside(q, outline) & (_off(q, outline) > 0.014)
        runs = np.split(np.arange(len(q)), np.nonzero(np.diff(keep.astype(int)))[0] + 1)
        cuts += [q[r] for r in runs if keep[r[0]] and len(r) > 1]
    v, f = cut(outline, holes, [z for z, _ in zones], cuts)
    mid, left = v[f].mean(1), np.ones(len(f), bool)
    points, normals = skin.base(v[:, 0], v[:, 1]), skin.normal(v[:, 0], v[:, 1])
    points = points + normals * h
    for zone, colour in [*zones][::-1]:
        here = left & inside(mid, zone)
        left &= ~here
        skin._some(kit, mesh, points, normals, f[here], colour)
    skin._some(kit, mesh, points, normals, f[left], paint)


def front(kit, edges):
    whole = kit.fine > 0.5
    side, brow, _ = edges
    up, over = side[:, [2, 1]], brow[:, [2, 1]]              # z and y along the seams
    n = 15 if whole else 9
    foot = np.c_[np.linspace(-up[0, 0], up[0, 0], n)[1:-1], np.full(n - 2, LIP)]
    outline = np.vstack([foot, up, over[::-1][1:], (over * [-1, 1])[1:], (up * [-1, 1])[::-1][1:]])
    dense = lambda path, step: FACE.bent(every(path, step))   # the same corners in the hole as in what goes round it
    screen = dense(rounded(mirrored(SCREEN), 0.012, 2), 0.20 if whole else 0.35)
    top = dense(rounded(mirrored(TOP_LAMPS), 0.006, 1), 0.26)
    z0, z1, y0, y1 = LAMPS
    lamps = [dense(round_rect(*sorted((s * z0, s * z1))[:1], y0, sorted((s * z0, s * z1))[1], y1, 0.008, 1), 0.26) for s in (-1, 1)]
    gills = [dense(round_rect(min(s * GILLS, s * (z0 - 0.008)), y0 + 0.002, max(s * GILLS, s * (z0 - 0.008)), y1 - 0.002, 0, 1), 0.2) for s in (-1, 1)]
    lines = []
    ys = np.r_[np.linspace(LIP, 1.94, 3), np.linspace(1.95, 2.032, 6), np.linspace(2.1, over[0, 1], 9)]
    for s in (-1, 1):                                       # along the corners, the brow and the fold
        for d in (0.03, 0.07, 0.12, 0.20) if whole else (0.05, 0.14):
            lines.append(np.c_[s * (up[:, 0] - d), up[:, 1]])
        lines += [np.c_[np.full(len(ys), s * q), ys] for q in ((0.45, 0.85) if whole else (0.5,))]
    lines.append(np.c_[np.zeros(len(ys)), ys])
    brow_ = np.vstack([(over * [-1, 1])[::-1], over[1:]])
    lines += [brow_ - [0, d] for d in ((0.03, 0.07, 0.125) if whole else (0.06,))]
    zs = np.linspace(-1.35, 1.35, 11 if whole else 9)
    lines += [np.c_[zs, np.full(len(zs), y)] for y in ((1.950, 1.975, 1.992, 2.010, 2.032, 2.47) if whole else (1.96, 2.02, 2.47))]
    panel(kit, FACE, "body", outline, RED, [screen, top, *lamps, *gills], (), lines)
    # Its foot goes in under itself.
    p = np.vstack([side[:1], FACE.base(foot[:, 0], foot[:, 1]), side[:1] * [1, 1, -1]])
    grid(kit, "body", np.stack([p, p - [0.012, 0.004, 0], p - [0.40, 0.004, 0]]), RED_DULL, out=(0, -1, 0), crease=50, whole=True)

    windscreen(kit, screen)
    for s in (-1, 1):
        cluster(kit, lamps[(s + 1) // 2], s)
        louvres(kit, gills[(s + 1) // 2], s)
        handles(kit, s)
        wiper(kit, s)
    top_lamps(kit, top)
    sockets(kit)
    FACE.panel(kit, "mark-number", np.array([(-NUMBER[0] - 0.01, NUMBER[2] - 0.012), (-NUMBER[1] + 0.01, NUMBER[2] - 0.012), (-NUMBER[1] + 0.01, NUMBER[3] + 0.012), (-NUMBER[0] - 0.01, NUMBER[3] + 0.012)]), None, h=0.0018, step=(0.15, 0.2))


def windscreen(kit, hole):
    """Two panes side by side in black rubber, each black along its edges."""
    FACE.sweep(kit, "body", hole, [(-0.020, -0.030), (-0.016, -0.007), (-0.012, 0.001), (0.000, 0.003), (0.005, -0.001)], RUBBER, crease=50)
    rim = grown(hole, -0.013)
    z0, z1, z2 = SCREEN[0][0] - 0.062, SCREEN[1][0] - 0.052, SCREEN[2][0] - 0.042
    y0, y1, y2 = SCREEN[0][1] + 0.046, SCREEN[1][1] - 0.018, SCREEN[2][1] - 0.066
    panes = []
    for s in (-1, 1):
        pane = every(rounded([(s * POST, y0), (s * z0, y0), (s * z1, y1), (s * z2, y2), (s * POST, y2)][::s], 0.006, 1), 0.16)
        panes.append(pane)
        FACE.panel(kit, "screen", pane, None, h=-0.006, step=(0.50, 0.45))
    FACE.panel(kit, "body", rim, FRIT, [grown(p, -0.003) for p in panes], h=-0.0065, step=(0.5, 0.9))
    FACE.sweep(kit, "body", [(0, y0 - 0.030), (0, y2 + 0.052)], [(-0.009, -0.006), (-0.007, -0.002), (0.007, -0.002), (0.009, -0.006)], RUBBER, closed=False, crease=40)
    for s in (-1, 1):                                       # blinds let down a third of the way
        foot = y2 - 0.190
        pane = [(s * (POST + 0.01), foot), (s * (z1 - 0.02), foot), (s * (z1 - 0.01), y1), (s * (z2 - 0.01), y2 + 0.02), (s * (POST + 0.01), y2 + 0.02)][::s]
        FACE.panel(kit, "body", np.array(pane), BLIND, h=-0.060, step=(0.4, 0.3))


BLIND, WALLS = Paint("#8a8b84", 0.9, 0, 0.1), Paint("#4f504a", 0.9, 0, 0.1)
DESK, SEAT = Paint("#22272d", 0.7, 0, 0.1), Paint("#343541", 0.95, 0, 0.1)


def inside_cab(kit, windows):
    """What shows through the windows of the cab, in the places src/unit-models/cp-le-5600-cab.ts has it: two walls, a desk, a seat and the bulkhead."""
    back, wall, low, high = 7.36, 1.270, 1.62, 3.46
    for s in (-1, 1):
        q = windows
        front_x = lambda y: float(FACE.base(np.array(-wall), np.array(y))[0]) - 0.05
        edge = np.array([(back, low), *((front_x(y), y) for y in np.linspace(low, 3.10, 9)), (back, 3.10)])
        v, f = cut(edge, [grown(q, 0.012)])
        kit.add("body", np.c_[v, np.full(len(v), s * wall)], [tuple(t)[::-s] for t in f], WALLS)
        grid(kit, "body", [[(x, 3.10, s * wall), (x, high, s * 1.06)] for x in (back, front_x(3.10) - 0.03)], WALLS, out=(0, 0, -s), whole=True)
    top = float(FACE.base(np.array(0.0), np.array(high))[0]) - 0.14
    grid(kit, "body", [[(x, high, z) for z in (-1.06, 1.06)] for x in (back, top)], WALLS, out=(0, -1, 0), whole=True)
    grid(kit, "body", [[(back, y, z) for z in (-wall, wall)] for y in (low, high + 0.01)], WALLS, out=(1, 0, 0), whole=True)
    grid(kit, "body", [[(x, low, z) for z in (-wall, wall)] for x in (back, 9.48)], DESK, out=(0, 1, 0), whole=True)
    edge = float(FACE.base(np.array(1.05), np.array(2.53))[0]) - 0.06
    deck = [(8.52, 1.64, 1.26), (8.52, 2.46, 1.26), (8.62, 2.53, 1.26), (8.84, 2.545, 1.26), (9.00, 2.665, 1.26), (9.10, 2.655, 1.24), (edge, 2.53, 1.05)]
    grid(kit, "body", [[(x, y, z) for z in (-w, w)] for x, y, w in deck], DESK, out=(-0.3, 1, 0), crease=20, whole=True)
    for z, x in ((-0.587, 7.82), (0.60, 7.70)):
        plate(kit, "body", rounded([(x, 1.95), (x + 0.10, 1.95), (x + 0.04, 2.95), (x - 0.06, 2.95)], 0.03, 1), 0.46, lambda u, v, h, z=z: np.stack([u, v, z - 0.23 + h], -1), SEAT, edge=0.02, back=True)
        box(kit, "body", x, x + 0.50, 1.90, 2.02, z - 0.24, z + 0.24, SEAT, 0.02)


def screws(kit, at, size=0.0055):
    if kit.fine > 0.5:
        for u, v in at:
            lathe(kit, "body", FACE.at(u, v, -0.0035), FACE.normal(u, v), [(size, 0), (0, 0.003)], STEEL.but(rough=0.45), 4, crease=180)


def lens(kit, mesh, at, r, paint, way=(1, 0, 0)):
    """A bowl behind a pane that is a little round, in a thin rim. The pane alone is the game's to light."""
    least, kit.least = kit.least, 0                         # one sees in behind the pane without its rim
    lathe(kit, "body", at, way, [(r + 0.008, -0.012), (r - 0.001, -0.002)], paint.but(rough=0.4), 18, crease=40)
    kit.least = least
    lathe(kit, mesh, at, way, [(r, -0.002), (r * 0.65, 0.006), (0, 0.0095)], paint, 18, crease=60)


def housing(kit, hole, paint, deep):
    """What lamps stand in: a black frame flush with the front, and a box behind it under clear glass."""
    FACE.sweep(kit, "body", hole, [(-0.036, -0.022), (-0.034, -0.008), (-0.030, -0.004), (-0.004, -0.003), (-0.0005, -0.008), (0.0, 0.0)], FRAME_INK, crease=50)
    inner = grown(hole, -0.034)
    FACE.sweep(kit, "body", inner, [(-0.001, -deep), (0.0, -0.010)], paint, crease=60)
    FACE.panel(kit, "body", grown(inner, 0.002), paint, h=-deep, step=(0.3, 0.2))
    FACE.panel(kit, "cover-glass", grown(inner, 0.001), None, h=-0.009, step=(0.3, 0.2))


def cluster(kit, hole, s):
    housing(kit, hole, RED.but(colour="#8f1318", rough=0.4, grime=0.2), 0.075)
    u = lambda z: s * z
    screws(kit, [(u(z), y) for z in (0.595, 0.774, 0.953) for y in (1.584, 1.8235)] + [(u(z), y) for z in (0.5435, 1.005) for y in (1.617, 1.793)])
    for z, r, name, paint in ((HEAD_Z, LENS_R, f"lens-head-{'left' if s > 0 else 'right'}", LAMP_OFF), (FOG_Z, LENS_R, "body", YELLOW_GLASS)):
        x = float(FACE.base(np.array(-z), np.array(LENS_Y))[0]) - 0.030
        lens(kit, name, (x, LENS_Y, -s * z), r, paint)


LAMP_OFF = Paint("#b9bcba", 0.14, 0.45, 0.15)


def top_lamps(kit, hole):
    housing(kit, hole, GAP.but(colour="#2a2c2f", rough=0.5), 0.100)
    screws(kit, [(s * z, y) for s in (-1, 1) for z, y in ((0.12, 3.433), (0.12, 3.711), (0.233, 3.50), (0.233, 3.64))])
    y, z, r = TOP_LENS
    for s in (-1, 1):
        x = float(FACE.base(np.array(-z), np.array(y))[0]) - 0.052
        lens(kit, f"lens-head-top-{'left' if s > 0 else 'right'}", (x, y, -s * z), r, LAMP_OFF)


def louvres(kit, hole, s):
    """Six slats that lean out over dark gaps."""
    lo, hi = np.asarray(hole).min(0), np.asarray(hole).max(0)
    FACE.sweep(kit, "body", hole, [(0, -0.040), (0, 0.0)], RED_GAP)
    FACE.panel(kit, "body", grown(hole, 0.002), RED_GAP, h=-0.038, step=(0.3, 0.3))
    step = (hi[1] - lo[1]) / 6
    for k in range(6):
        y = lo[1] + step * (k + 0.36)
        FACE.sweep(kit, "body", [(lo[0] + 0.004, y), (hi[0] - 0.004, y)], [(-0.016, -0.034), (-0.012, -0.022), (-0.002, -0.006), (0.006, -0.002), (0.015, -0.002), (0.016, -0.030)], RED, closed=False, crease=40, capped=True)


def handles(kit, s):
    r = 0.0125
    bar = [(9.630, 2.376, 1.006), (9.690, 2.395, 1.000), (9.731, 2.410, 0.955), (9.752, 2.414, 0.857), (9.760, 2.410, 0.760), (9.725, 2.395, 0.714), (9.662, 2.378, 0.708)]
    tube(kit, "body", [(x, y, -s * z) for x, y, z in bar], r, RED, 5, 2)
    corner = [(9.640, 1.945, 1.268), (9.712, 1.938, 1.325), (9.742, 1.890, 1.365), (9.722, 1.800, 1.368), (9.700, 1.712, 1.362), (9.672, 1.655, 1.330), (9.600, 1.633, 1.272)]
    tube(kit, "body", [(x, y, -s * z) for x, y, z in corner], r, RED, 5, 2)


def wiper(kit, s):
    """At rest beside the pane: an arm of two bars up to the blade's holder, with its hose."""
    at = lambda z, y, h: FACE.at(s * z, y, h)
    foot, holder = at(0.846, 2.533, 0.030), at(0.990, 3.005, 0.052)
    rod(kit, "body", at(0.846, 2.533, -0.02), at(0.846, 2.533, 0.048), 0.022, FRAME_INK, 8)
    knee = at(0.905, 2.735, 0.045)
    for a, b, wide in ((foot, knee, 0.016), (knee, holder, 0.009)):
        rod(kit, "body", a, b, wide, FRAME_INK, 4)
    out = FACE.normal(s * 0.985, 3.04)
    plate(kit, "body", rounded([(-0.036, -0.045), (-0.018, -0.068), (0.022, -0.068), (0.040, -0.040), (0.040, 0.052), (-0.036, 0.052)], 0.008, 1), 0.006, lambda u, v, h: at(0.985, 3.04, 0.050) + np.multiply.outer(u, [0, 0, -s * 1.0]) + np.multiply.outer(v, [-0.41, 0.91, 0]) + np.multiply.outer(h, out), FRAME_INK, edge=0.001, back=True)
    a, b = at(0.958, 2.640, 0.016), at(0.948, 3.262, 0.016)
    middle = at(0.985, 2.95, 0.018)
    for p, q in ((a, middle), (middle, b)):
        rod(kit, "body", p, q, 0.0075, RUBBER, 4)
    for y, z in ((2.80, 0.978), (3.10, 0.975)):
        rod(kit, "body", holder, at(z, y, 0.020), 0.005, FRAME_INK, 4)
    tube(kit, "body", [at(0.984, 3.044, 0.06), at(1.020, 3.075, 0.075), at(1.045, 3.038, 0.075), at(1.022, 2.985, 0.065), at(0.986, 2.950, 0.055)], 0.0035, RUBBER, 4, 2)


def sockets(kit):
    """For the train's lighting cable and another, on the right of the front only."""
    c, out = FACE.at(-0.265, 2.370, 0), np.array([0.93, 0.22, 0])
    out = out / np.linalg.norm(out)
    lathe(kit, "body", c - out * 0.02, out, [(0, 0), (0.056, 0), (0.056, 0.026), (0.044, 0.030), (0.042, 0.070), (0.050, 0.095), (0, 0.095)], RED, 12, crease=40)
    ahead = np.array([0.86, -0.51, 0])
    d = c + out * 0.085 + [0.012, -0.012, 0]
    lathe(kit, "body", d - ahead * 0.03, ahead, [(0, 0), (0.046, 0), (0.060, 0.022), (0.060, 0.050), (0.052, 0.054), (0.050, 0.046), (0, 0.050)], RED, 14, crease=40)
    box(kit, "body", d[0] + 0.005, d[0] + 0.035, d[1] + 0.045, d[1] + 0.066, d[2] - 0.022, d[2] + 0.022, RED, 0)
    rod(kit, "body", d + [0.045, -0.02, 0.0], d + [0.030, -0.066, 0.030], 0.009, RED, 6)
    c = FACE.at(-0.434, 2.385, 0)
    box(kit, "body", c[0] - 0.03, c[0] + 0.040, 2.325, 2.430, 0.395, 0.470, RED, 0.008)
    box(kit, "body", c[0] + 0.030, c[0] + 0.085, 2.305, 2.418, 0.401, 0.464, RED, 0.010)
    rod(kit, "body", (c[0] + 0.050, 2.421, 0.400), (c[0] + 0.050, 2.421, 0.466), 0.008, RED, 6)


def hood(kit, edges):
    """The roof over the cab, from the brow back to where it falls to the deck on either side of the notch."""
    whole = kit.fine > 0.5
    top = Hood()
    _, brow, shoulder = edges
    ahead, s_ = brow[:, [0, 2]], shoulder[:, [0, 2]]         # x and z
    x1, half_ = NOTCH
    right = [(x, -z) for x, z in s_[1:]]                     # from the corner back, on the right: -z is up as the chart has it
    left = [(x, z) for x, z in s_[1:]]
    nose = [(x, z) for x, z in ahead[::-1]] + [(x, -z) for x, z in ahead[1:]]
    step = np.linspace(x1, END, 5)
    cut_ = [(x, -half_) for x in step[::-1]] + [(x1, z) for z in np.linspace(-half_, half_, 9)[1:-1]] + [(x, half_) for x in step]
    ears = [half_ + (s_[-1, 1] - half_) * k for k in np.linspace(1, 0, 6)[1:-1]]
    outline = np.array([*nose, *right, *((END, -z) for z in ears), *cut_, *((END, z) for z in ears[::-1]), *left[::-1]])
    xs = np.linspace(END, 9.2, 10)
    lines = [np.c_[xs, np.full(len(xs), q)] for q in ((-0.60, -0.3, 0, 0.3, 0.60) if whole else (-0.5, 0, 0.5))]
    zs = np.linspace(-1.1, 1.1, 10)
    lines += [np.c_[np.full(len(zs), x), zs] for x in (8.2,)]
    back = np.vstack([ahead[::-1], ahead[1:] * [1, -1]])
    lines += [back - [d, 0] for d in ((0.035, 0.08, 0.15, 0.24, 0.34) if whole else (0.08, 0.30))]
    for s in (-1, 1):
        lines += [np.c_[s_[:, 0], s * (s_[:, 1] - d)] for d in ((0.022, 0.055, 0.105) if whole else (0.07,))]
    # Soot, thickest in the middle: paler towards the edges, step by step.
    zones = []
    for k, d in enumerate((0.030, 0.065, 0.11, 0.17, 0.24)):
        edge = [(x - d, z) for x, z in nose if abs(z) < s_[0, 1] - d]
        zones.append((np.array([*edge, *((x, -z + d) for x, z in s_[1:]), (END - 1, -s_[-1, 1] + d), (END - 1, s_[-1, 1] - d), *((x, z - d) for x, z in s_[:0:-1])]), HOOD_INK.but(colour=SOOT[k])))
    panel(kit, top, "body", outline, RED.but(grime=0.7), (), zones, lines)
    # Inside the notch: two walls and a slope down to the deck, black.
    deck = DECK - 0.004
    line = top.base(np.linspace(x1, END, 6), np.full(6, -half_))
    for s in (-1, 1):
        p = line * [1, 1, s]
        grid(kit, "body", np.stack([p, np.c_[p[:, 0], np.full(len(p), deck), p[:, 2]]]), HOLLOW, out=(0, 0, -s), whole=True)
    p = top.base(np.full(9, x1), np.linspace(-half_, half_, 9))
    grid(kit, "body", np.stack([p, np.c_[p[:, 0] - 0.05, np.full(9, deck), p[:, 2]]]), HOLLOW, out=(-1, 0, 0), whole=True)
    grid(kit, "body", [[(x, y, z) for z in (-half_, half_)] for x, y in ((END - 0.2, 3.800), (END - 0.15, deck), (x1, deck))], HOLLOW, out=(-0.1, 1, 0), crease=20, whole=True)
    return top


SOOT = ("#ab1120", "#951721", "#7d1b22", "#672025", "#552428")
HOOD_INK = RED.but(colour="#7d1a21", rough=0.45, grime=1.0)
HOLLOW = Paint("#17181a", 0.85, 0, 0.6)
