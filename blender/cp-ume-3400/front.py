"""The moulded front: yellow shell, dark mask with windscreen, sign and tail lamps, lamps behind glass, grilles, the coupler's pocket and the apron."""
import numpy as np

from lib.kit import box, cut, grid, grown, inside, lathe, plate, rod, round_rect, rounded, smooth_path, tube
from lib.skin import Surface

from nose import APRON as APRON_TABLE, BROW_Y, EDGE, FRAME, REACH, Apron, Mask, Shell, curve, edge_z
from plan import *  # noqa: F403

FOLD = np.array([(0, 1.845), (.15, 1.847), (.32, 1.855), (.53, 1.877), (.65, 1.890), (.75, 1.917), (.85, 1.952), (.91, 1.985), (.96, 2.030), (1.02, 2.08)])      # where the mask turns down, from its middle out: z, y
CLUSTER = np.vstack([smooth_path([(1.403, 1.978), (1.32, 1.973), (1.225, 1.953), (1.14, 1.915), (1.06, 1.858), (.99, 1.785), (.942, 1.710), (.913, 1.640)], 3), rounded([(.913, 1.640), (.884, 1.487), (1.10, 1.487)], [0, 0.075, 0], 7)[1:-1], [(1.10, 1.487), (1.22, 1.487), (1.35, 1.485), (1.400, 1.483)]])
HEAD_AT, AMBER_AT, TAIL_AT = (17.672, 1.647, 1.100), (17.592, 1.801, 1.225), (.645, 1.662)
ARCH = [(0, 1.466), (.25, 1.466), (.44, 1.463), (.53, 1.452), (.59, 1.428), (.635, 1.390), (.668, 1.335), (.693, 1.262)]            # the yellow over the coupler, from the middle down
SCOOP = [(.693, .885), (.692, .70), (.682, .60), (.650, .535), (.595, .500), (.52, .487), (0, .487)]
def spread(path, n=61):
    """So many points at even steps along a path."""
    p = np.asarray(path, float)
    far = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]
    return np.array([np.interp(np.linspace(0, far[-1], n), far, p[:, k]) for k in (0, 1)]).T


RIM = np.vstack([spread(SCOOP[::-1] + [(.693, 0.905), (.693, 1.262)], 36), spread(ARCH[::-1], 26)[1:]])      # round the coupler's opening, from the middle of its foot up to that of its head
GRILLE = (.693, 1.247, .905, 1.262)                         # the grey field with the louvres
POCKET = (17.454, .582, .600, 1.340)                        # the steel frame round the coupler: ahead, half-width, foot and head
SIGN = (.835, 3.277, 3.512)
SHOWN = (.757, 3.298, 3.457)
LOGO, NUMBER = (.385, .770, 1.982, 2.155), (-.775, -.330, 2.008, 2.142)     # on the mask: z and y
PANEL_EDGE = np.vstack([smooth_path([(SHELL, 3.189), (16.60, 3.187), (16.690, 3.166), (16.776, 3.102), (16.871, 2.961), (16.933, 2.840), (17.001, 2.704), (17.050, 2.620), (17.074, 2.540), (17.079, 2.437), (17.080, 2.271), (17.081, 2.130)], 3), rounded([(17.081, 2.130), (17.080, 2.087), (17.02, 2.087)], [0, 0.03, 0], 4)[1:-1], [(17.02, 2.087), (SHELL, 2.086)]])
HINGE = (16.57, 1.52)


class Lines:
    """Where a surface is so far out, or so far ahead, at a height."""

    def __init__(self, skin):
        self.skin, self.u = skin, np.linspace(-0.6, REACH, 401)

    def _find(self, axis, values, v, rising):
        out = []
        for want, y in np.broadcast(values, v):
            p = np.abs(self.skin.base(self.u, float(y))[:, axis]) if axis == 2 else self.skin.base(self.u, float(y))[:, axis]
            hit = np.nonzero((p[1:] >= want) if rising else (p[1:] <= want))[0]
            i = hit[0] if len(hit) else len(p) - 2
            t = np.clip((want - p[i]) / (p[i + 1] - p[i]), 0, 1) if p[i + 1] != p[i] else 0
            out.append((self.u[i] + (self.u[i + 1] - self.u[i]) * t, float(y)))
        return np.array(out)

    def front(self, points):
        """(z, y) as seen from ahead."""
        z, y = np.asarray(points, float).T
        return self._find(2, z, y, True)

    def side(self, points):
        """(x, y) as seen from the side."""
        x, y = np.asarray(points, float).T
        return self._find(0, x, y, False)


def dense(path, step=0.03):
    out = []
    p = np.asarray(path, float)
    for a, b in zip(p, p[1:]):
        n = max(1, int(np.ceil(np.hypot(*(b - a)) / step)))
        out += [a + (b - a) * k / n for k in range(n)]
    return np.array(out + [p[-1]])


def shell_panel(kit, skin, outline, paint, holes, zones, lines, h=0.0):
    """As Surface.panel, but on lines that follow the shell: close together where it bends."""
    outline = np.asarray(outline, float)
    v, f = cut(outline, holes, [z for z, _ in zones], [q for q in lines if len(q) > 1])
    mid, left = v[f].mean(1), np.ones(len(f), bool)
    points, normals = skin.at(v[:, 0], v[:, 1], h), skin.normal(v[:, 0], v[:, 1])
    for zone, colour in zones[::-1]:
        here = left & inside(mid, zone)
        left &= ~here
        skin._some(kit, "body", points, normals, f[here], colour)
    skin._some(kit, "body", points, normals, f[left], paint)


def front(kit):
    for s in (1, -1):
        shell(kit, s)
        apron(kit, s)
        mirror(kit, s)
    mask(kit)
    pocket(kit)
    coupler(kit)


def shell(kit, side):
    skin, whole = Shell(side), kit.fine > 0.5
    at = Lines(skin)
    # The yellow's outline: the arch over the coupler, round the grille, the foot, the joint, and back over the brow down the mask's edge.
    z0, z1, y0, y1 = GRILLE
    arch = at.front(RIM[RIM[:, 1] > GRILLE[3] - 1e-6][::-1])
    field = at.front([(z0 + 0.10, y1), (z0 + 0.25, y1), (z0 + 0.40, y1), (z1 - 0.045, y1), (z1 - 0.013, y1 - 0.013), (z1, y1 - 0.045), (z1, 1.15), (z1, 1.05), (z1, 0.925)])
    foot = np.array([(u, 0.925 - 0.008 * np.clip((u - 1.0) / 0.6, 0, 1)) for u in np.linspace(field[-1][0], REACH, 14)[1:]])
    joint = np.array([(REACH, v) for v in np.r_[0.94, np.arange(1.0, 3.0, 0.2), 3.05, 3.12, np.arange(3.2, 3.51, 0.05), 3.547, 3.594, 3.654, 3.7, 3.73, 3.76, np.arange(3.85, 4.5, 0.1), 4.55]])
    over = np.array([(u, 4.55) for u in np.linspace(REACH, 0, 14)[1:]])
    rim = np.array([(0, v) for v in np.r_[np.arange(4.50, 3.2, -0.04), np.arange(3.2, 1.65, -0.06), 1.62]])
    chin = at.front([(float(edge_z(y)), y) for y in (1.60, 1.575, 1.553, 1.535, 1.525)] + [(0.24, 1.518), (0, 1.518)])
    outline = np.vstack([arch, field, foot, joint, over, rim, chin])

    lamp = at.front(dense(np.vstack([CLUSTER, CLUSTER[:1]]), 0.035)[:-1])
    lines = [[(u, v) for v in np.r_[np.arange(0.93, 1.38, 0.11), np.arange(1.385, 1.50, 0.016), np.arange(1.52, 1.98, 0.09), BROW_Y - 0.012, BROW_Y - 0.006, BROW_Y, BROW_Y + 0.02, BROW_Y + 0.05, np.arange(2.1, 3.2, 0.17), np.arange(3.2, 4.5, 0.10)]] for u in (np.r_[-0.45, -0.25, np.arange(0.05, 1.15, 0.10), np.arange(1.2, 1.9, 0.23)] if whole else np.r_[-0.3, np.arange(0.1, 1.9, 0.22)])]
    levels = np.r_[1.0, 1.17, 1.32, np.arange(1.385, 1.50, 0.016), 1.62, 1.80, BROW_Y - 0.012, BROW_Y - 0.006, BROW_Y, BROW_Y + 0.02, BROW_Y + 0.05, np.arange(2.15, 3.2, 0.18), np.arange(3.24, 4.5, 0.10)]
    lines += [[(u, v) for u in np.linspace(-0.6, REACH, 28 if whole else 16)] for v in (levels if whole else levels[::2])]
    lines = [np.array(q)[inside(q, outline)] for q in lines]
    # The black panel round the cab's side window begins on it.
    edge = np.vstack([at.side(PANEL_EDGE[:-1]), [(REACH, 2.086)]])
    panel = np.vstack([edge, [(REACH + 0.01, 2.086), (REACH + 0.01, 3.189)]])
    shell_panel(kit, skin, outline, YELLOW, [lamp], [(panel, PANEL)], lines)

    # Its edges: back round the mask, in under the arch and at the foot, and at the joint.
    inward = np.array([-1.0, 0, 0])
    a = np.vstack([[(0, 4.55)], rim, chin])
    p = skin.base(a[:, 0], a[:, 1])
    way = np.gradient(p, axis=0)
    into = np.cross(way, inward) * side
    into /= np.maximum(np.linalg.norm(into, axis=1, keepdims=True), 1e-9)
    into[-1] = into[-2] = (0, 1, 0)
    dull = YELLOW.but(grime=0.9)
    q = p + into * 0.004 + inward * 0.006
    grid(kit, "body", np.stack([p, q], 1), dull, flip=side > 0, crease=60, whole=True)
    # Beside the screen the mask lies deeper, and the wall down to it is dark.
    deep = np.minimum(Mask().base(-q[:, 2], q[:, 1])[:, 0] - 0.012, q[:, 0] - 0.03)
    grid(kit, "body", np.stack([q, np.c_[deep, q[:, 1:]]], 1), TRIM, flip=side > 0, crease=60, whole=True)
    a = np.vstack([field[-1:], foot])
    p = skin.base(a[:, 0], a[:, 1])
    grid(kit, "body", np.stack([p, p * [1, 1, 0.992] + [-0.004, -0.004, 0], p * [1, 1, 0.93] + [-0.05, -0.002, 0]]), dull, out=(0, -1, 0), crease=60, whole=True)
    box(kit, "body", SHELL - 0.012, SHELL, 0.885, 0.925, side * 1.40, side * 1.545, GAP_, 0)        # behind the foot of the joint
    if whole:                                               # screws beside the joint, and the plugged hole behind the lamps
        for v in (1.02, 1.30, 1.72, 2.02):
            lathe(kit, "body", skin.at(REACH - 0.035, v), skin.normal(REACH - 0.035, v), [(0.007, 0), (0.005, 0.0015), (0, 0.001)], IRON, 6, crease=180)
        u, v = at.side([(17.535, 1.447)])[0]
        lathe(kit, "body", skin.at(u, v), skin.normal(u, v), [(0.021, 0.0008), (0.017, 0.003), (0.012, 0.0015), (0, 0.001)], YELLOW.but(colour="#c27a10", grime=0.8), 14)

    grille(kit, skin, at, field)
    cluster(kit, skin, at, lamp, side)


def grille(kit, skin, at, field):
    """The grey field beside the coupler: five rolled louvres before a dark plate."""
    z0, z1, y0, y1 = GRILLE
    grey = APRON.but(grime=0.4)
    edge = np.vstack([at.front([(z0, y0), (0.95, y0), (z1 + 0.004, y0)]), at.front([(z1 + 0.004, 1.1), (z1 + 0.004, y1 - 0.04), (z1 - 0.01, y1 - 0.01), (z1 - 0.04, y1 + 0.004), (0.95, y1 + 0.004), (z0, y1 + 0.004)]), at.front(RIM[(RIM[:, 1] > y0) & (RIM[:, 1] < y1 + 1e-6)][::-1])])
    w0, w1, h0, h1 = 0.795, 1.205, 0.935, 1.222
    ring = lambda d: at.front(dense([(w0 - d, h0 - d), (w1 + d, h0 - d), (w1 + d, h1 + d), (w0 - d, h1 + d), (w0 - d, h0 - d)], 0.14)[:-1])
    window = ring(0)
    skin.panel(kit, "body", edge, grey, [window], h=-0.011, step=(0.12, 0.12))
    skin.sweep(kit, "body", window, [(0, -0.050), (0, -0.016), (0.005, -0.010), (0.007, -0.014)], grey, crease=60)
    skin.panel(kit, "body", window, GAP_, h=-0.048, step=(0.12, 0.3))
    n = 9 if kit.fine > 0.5 else 4
    for k in range(5):
        y = h0 + 0.033 + k * 0.056
        path = at.front([(z, y) for z in np.linspace(w0 + 0.004, w1 - 0.004, n)])
        skin.sweep(kit, "body", path, [(-0.020, -0.044), (-0.012, -0.022), (-0.004, -0.010), (0.004, -0.008), (0.010, -0.013), (0.012, -0.024), (0.004, -0.044)], grey, closed=False, crease=40, capped=True)
    # The yellow stands before it.
    q = np.vstack([at.front([(z0, y1)]), field])
    p, r = skin.at(q[:, 0], q[:, 1]), skin.at(q[:, 0], q[:, 1], -0.02)
    grid(kit, "body", np.stack([p, r], 1), YELLOW.but(grime=0.9), flip=skin.side > 0, crease=60, whole=True)


def cluster(kit, skin, at, lamp, side):
    """Indicator and headlamp in a dark housing behind clear glass, in a screwed black frame."""
    name = "right" if side > 0 else "left"
    least, kit.least = kit.least, 0.0                      # nor left out further off, or one would look through the glass at nothing
    frame = GLOSS.but(rough=0.28, colour="#121316")
    c = np.array(CLUSTER)
    pane = grown(c, -0.036)
    pane = pane[[np.hypot(*(dense(c, 0.01) - q).T).min() > 0.0345 for q in pane]]      # round the tight corner it would cross itself
    pane = np.vstack([[(1.380, 1.938)], pane[pane[:, 0] < 1.36], [(1.378, 1.522)]])
    pane = at.front(dense(np.vstack([pane, pane[:1]]), 0.05)[:-1])
    lamp = np.asarray(lamp)
    p, n = skin.base(lamp[:, 0], lamp[:, 1]), skin.normal(lamp[:, 0], lamp[:, 1]) * [1, 0, 0.4]
    rows = np.stack([p, p - n / np.linalg.norm(n, axis=1, keepdims=True) * 0.03])
    grid(kit, "body", np.concatenate([rows, rows[:, :1]], 1), YELLOW.but(grime=0.9), flip=(area(lamp) > 0) == (side > 0), crease=60, whole=True)
    skin.panel(kit, "body", grown(lamp if area(lamp) > 0 else lamp[::-1], 0.006), frame, [pane], h=-0.007, step=(0.08, 0.08))
    skin.sweep(kit, "body", pane, [(-0.001, -0.10), (-0.001, -0.014), (0.004, -0.0065)], frame, crease=60)
    skin.panel(kit, "body", pane, Paint("#0d0e10", 0.45, 0.1, 0.2), h=-0.095, step=(0.12, 0.12))
    skin.panel(kit, "cover-glass", pane, None, h=-0.010, step=(0.07, 0.07))
    if kit.fine > 0.5:
        for z, y in ((1.385, 1.962), (1.215, 1.938), (1.045, 1.822), (.930, 1.665), (.915, 1.508), (1.10, 1.503), (1.365, 1.503)):
            u, v = at.front([(z, y)])[0]
            lathe(kit, "body", skin.at(u, v, -0.007), skin.normal(u, v), [(0.0065, 0), (0.0055, 0.002), (0, 0.0022)], STEEL.but(rough=0.4), 7, crease=180)
    ahead = np.array([1.0, 0, side * 0.05])
    # The headlamp: a bright ring, the bowl behind it, and the cap before its bulb.
    o = np.array(HEAD_AT) * [1, 1, side] + [-0.012, 0, 0]
    lathe(kit, "body", o, ahead, [(0.07, -0.062), (0.099, -0.062), (0.099, 0.004), (0.095, 0.009), (0.084, 0.009), (0.079, 0.002)], CHROME.but(rough=0.25), 32)
    lathe(kit, f"lens-head-{name}", o, ahead, [(0.0795, 0.001), (0.070, -0.022), (0.052, -0.042), (0.030, -0.054), (0.014, -0.058)], CHROME.but(rough=0.12), 28)
    lathe(kit, f"lens-head-{name}", o, ahead, [(0.021, -0.057), (0.021, -0.028), (0.016, -0.020), (0, -0.018)], CHROME, 14)
    for k in range(3 if kit.fine > 0.5 else 0):
        t = 0.5 + k * 2.094
        lathe(kit, "body", o + [0.009, 0.089 * np.sin(t), 0.089 * np.cos(t)], ahead, [(0.006, 0), (0.005, 0.003), (0, 0.003)], IRON, 6)
    o = np.array(AMBER_AT) * [1, 1, side] + [-0.012, 0, 0]
    lathe(kit, "body", o, ahead, [(0.02, -0.055), (0.061, -0.055), (0.061, 0.0), (0.057, 0.004), (0.053, 0.002)], Paint("#2a2c2f", 0.4, 0.2, 0.2), 24)
    lathe(kit, "body", o, ahead, [(0.0535, 0.0), (0.050, 0.010), (0.036, 0.018), (0.018, 0.022), (0, 0.023)], AMBER, 24)
    kit.least = least


def area(p):
    p = np.asarray(p)
    q = np.roll(p, -1, 0)
    return (p[:, 0] * q[:, 1] - q[:, 0] * p[:, 1]).sum() / 2


# ── The dark middle ────────────────────────────────────────────────────────

def both(half):
    """An outline from the half of it on the viewer's right, from the foot up."""
    h = np.asarray(half, float)
    return np.vstack([h, (h * [-1, 1])[::-1]])


def mask(kit):
    skin, whole = Mask(), kit.fine > 0.5
    ys = np.r_[1.518, 1.525, 1.535, 1.553, 1.575, 1.60, np.arange(1.66, 3.5, 0.06), 3.5, 3.54, 3.566, 3.583, 3.591, 3.597]
    rim = np.array([(float(edge_z(y)) + 0.006, y - 0.007 * (y < 1.55)) for y in ys])      # it goes on under the yellow
    outline = both(rim)
    (h1, w1), (h0, w0) = FRAME
    frame = both([(w0, h0), (w1, h1)])
    w, y0, y1 = SIGN
    sign = both([(w, y0), (w, y1)])
    holes = [frame, sign]
    fold = lambda d: np.vstack([(FOLD * [-1, 1])[::-1] + [0, d], FOLD[1:] + [0, d]])
    under = lambda d: np.vstack([fold(d), [(1.3, 1.3), (-1.3, 1.3)]])
    zones = [(under(0.035), SLATE), (under(0.016), SLATE), (under(0.0), GLOSS), (under(-0.016), GLOSS), (under(-0.04), GLOSS)] if whole else [(under(0.0), GLOSS)]
    for s in (1, -1):
        holes.append(tail(kit, skin, s))
    v, f = cut(outline, holes, [z for z, _ in zones], [[(u, 1.4), (u, 3.7)] for u in np.arange(-1.1, 1.11, 0.1 if whole else 0.22)] + [[(-1.3, y), (1.3, y)] for y in (np.r_[np.arange(1.6, 1.98, 0.055), np.arange(1.98, 2.28, 0.03), 2.287, 2.6, 2.9, 3.215, 3.26, np.arange(3.44, 3.58, 0.022)] if whole else (1.7, 1.86, 1.95, 2.0, 2.05, 2.1, 2.15, 2.2, 2.287, 3.215, 3.46, 3.52))]
               + [[(s * (float(edge_z(y)) - d), y) for y in np.arange(1.62, 2.27, 0.03)] for s in (1, -1) for d in ((0.015, 0.035, 0.06, 0.10, 0.15) if whole else (0.05, 0.12))])
    mid = v[f].mean(1)
    points, normals = skin.at(v[:, 0], v[:, 1]), skin.normal(v[:, 0], v[:, 1])
    low = inside(mid, under(0.0))
    skin._some(kit, "body", points, normals, f[low], GLOSS)
    skin._some(kit, "body", points, normals, f[~low], SLATE)
    windscreen(kit, frame)
    display(kit, sign)
    wiper(kit)
    for name, (a, b, c, d) in (("logo", LOGO), ("number", NUMBER)):
        skin.panel(kit, f"mark-{name}", round_rect(-b, c, -a, d, 0), None, h=0.0035, step=(0.05, 0.03))


def tail(kit, skin, s):
    """A tail lamp: a black ring screwed into the mask, and lights in rows behind its glass."""
    least, kit.least = kit.least, 0.0
    z, y = TAIL_AT
    u, r = -s * z, 0.108
    hole = np.array([(u + r * np.cos(t), y + r * np.sin(t)) for t in np.linspace(0, 2 * np.pi, 28, endpoint=False)])
    o, a = skin.at(u, y), np.array([1.0, 0, 0]) * 0.8 + skin.normal(u, y) * 0.2
    skin.sweep(kit, "body", hole, [(-0.028, -0.040), (-0.027, 0.001), (-0.025, 0.0022), (-0.004, 0.0022), (0.0, 0.0010), (0.001, -0.006)], GLOSS.but(rough=0.22), crease=60)
    back = o - a * 0.030
    lathe(kit, "body", back, a, [(0.086, 0), (0.062, 0.002), (0.062, 0.012), (0.058, 0.014), (0.056, 0.010), (0, 0.010)], Paint("#1c0b0d", 0.35, 0, 0.1), 24)
    ring = np.array([(u + 0.081 * np.cos(t), y + 0.081 * np.sin(t)) for t in np.linspace(0, 2 * np.pi, 24, endpoint=False)])
    skin.panel(kit, "cover-glass", ring, None, h=0.002, step=(0.09, 0.09))
    name = f"lens-tail-{'right' if s > 0 else 'left'}"
    n, up = a / np.linalg.norm(a), np.array([0, 1.0, 0])
    right = np.cross(up, n)
    for i in range(-2, 3):
        for j in range(-2, 3):
            if abs(i) + abs(j) < 4:
                c = back + n * 0.011 + right * i * 0.0205 + np.cross(n, right) * j * 0.0205
                lathe(kit, name, c, n, [(0.0085, 0), (0.0060, 0.004), (0, 0.0055)], Paint("#7a1118", 0.2, 0, 0.1), 6, crease=180)
    if kit.fine > 0.5:
        for t in (0.8, 2.36, 3.93, 5.5):
            p = u + 0.094 * np.cos(t), y + 0.094 * np.sin(t)
            lathe(kit, "body", skin.at(*p, 0.0022), skin.normal(*p), [(0.006, 0), (0, 0.002)], STEEL.but(rough=0.5), 6, crease=180)
    kit.least = least
    return hole


def windscreen(kit, frame):
    flat = Mask(flat=True)
    pane = grown(frame, -0.052)
    flat.sweep(kit, "body", frame, [(-0.054, -0.004), (-0.052, 0.002), (-0.048, 0.007), (-0.003, 0.007), (0.001, 0.004), (0.004, -0.03)], TRIM, crease=40)
    ink = grown(pane, 0.002)
    clear = rounded(both([(0.966, 2.340), (1.063, 3.105)]), 0.03, 3)
    lines = [[(u, 2.2), (u, 3.3)] for u in np.arange(-0.9, 0.91, 0.3)] + [[(-1.2, y), (1.2, y)] for y in (2.55, 2.75, 2.95)]
    v, f = cut(ink, (), [clear], lines)
    seen = inside(v[f].mean(1), clear)
    at, normals = flat.at(v[:, 0], v[:, 1], 0.002), flat.normal(v[:, 0], v[:, 1])
    for mesh, paint, some in (("body", INK, f[~seen]), ("screen", None, f[seen])):
        used, own = np.unique(some, return_inverse=True)
        kit.add(mesh, at[used], own.reshape(-1, 3).tolist(), paint, normals[used])
    flat.sweep(kit, "body", clear, [(-0.003, 0.000), (-0.002, 0.0028), (0.002, 0.0028), (0.003, 0.000)], INK)
    if kit.fine > 0.5:
        for z in np.arange(-1.0, 1.01, 0.2):
            for y in (3.200, 2.310):
                if abs(z) < 0.99 or y > 3:
                    lathe(kit, "body", flat.at(-z, y, 0.007), flat.normal(-z, y), [(0.006, 0), (0.005, 0.002), (0, 0.002)], STEEL.but(rough=0.5), 6, crease=180)
        for z, y in ((1.131, 3.05), (1.107, 2.87), (1.082, 2.69), (1.058, 2.51)):
            for s in (1, -1):
                lathe(kit, "body", flat.at(s * z, y, 0.007), flat.normal(s * z, y), [(0.006, 0), (0.005, 0.002), (0, 0.002)], STEEL.but(rough=0.5), 6, crease=180)


def display(kit, sign):
    """The destination, set back under the brow behind its glass."""
    flat = Mask(flat=True)
    w, y0, y1 = SHOWN
    along = lambda p: np.vstack([p[i] + (p[(i + 1) % 4] - p[i]) * t for i in range(4) for t in np.linspace(0, 1, 11, endpoint=False)])
    a, b = along(sign), along(both([(w + 0.018, y0 - 0.016), (w + 0.018, y1 + 0.020)]))
    rounding = Mask()
    p = np.array([rounding.at(a[:, 0], a[:, 1], h) for h in (0.0, -0.006)] + [flat.at(a[:, 0], a[:, 1], 0.004)] + [flat.at(b[:, 0], b[:, 1], h) for h in (0.000, -0.012)])
    grid(kit, "body", np.concatenate([p, p[:, :1]], 1), SLATE.but(colour="#1a1d21"), out=None, crease=40, whole=True)
    flat.panel(kit, "body", grown(b, 0.004), INK.but(colour="#0b0c0c", rough=0.08), h=-0.010, step=(0.4, 0.3))
    flat.panel(kit, "mark-sign", round_rect(-w, y0, w, y1, 0), None, h=-0.0068, step=(0.4, 0.3))


def wiper(kit):
    """The only one: it turns below the screen's middle and lies along its foot."""
    flat, black = Mask(flat=True), Paint("#15171a", 0.45, 0.25, 0.3)
    at = lambda z, y, h: flat.at(-z, y, h)
    lathe(kit, "body", at(-0.066, 2.249, 0), flat.normal(0.066, 2.249), [(0.030, 0), (0.030, 0.012), (0.020, 0.030), (0.014, 0.042), (0, 0.044)], black, 14)
    tube(kit, "body", [at(-0.066, 2.249, 0.040), at(0.10, 2.285, 0.046), at(0.30, 2.327, 0.050), at(0.52, 2.375, 0.034)], 0.010, black, 6, 3)
    tube(kit, "body", [at(-0.04, 2.243, 0.030), at(0.14, 2.275, 0.040), at(0.34, 2.322, 0.044)], 0.006, black, 5, 3)
    line = lambda t: (0.17 + 0.765 * t, 2.296 + 0.142 * t)
    tube(kit, "body", [at(*line(t), 0.012) for t in np.linspace(0, 1, 8)], 0.0065, RUBBER, 5, 0)
    tube(kit, "body", [at(*line(0.12), 0.016), at(*line(0.30), 0.028), at(*line(0.48), 0.034), at(*line(0.66), 0.028), at(*line(0.86), 0.016)], 0.0055, black, 5, 2)
    tube(kit, "body", [at(-0.075, 2.235, 0.030), at(-0.150, 2.200, 0.034), at(-0.145, 2.135, 0.036), at(-0.075, 2.115, 0.036), at(-0.005, 2.165, 0.030), at(0.0, 2.21, 0.022)], 0.0042, RUBBER, 5, 4)


# ── The apron, the pocket and what is in it ────────────────────────────────

def apron(kit, side):
    skin = Apron(side)
    at = Lines(skin)
    whole = kit.fine > 0.5
    foot = [(u, 0.272) for u in np.r_[-0.6, -0.3, 0, 0.15, 0.3, 0.42, 0.54, 0.66]]
    rear = at.side([(17.10, 0.345), (17.05, 0.488), (17.01, 0.65), (16.975, 0.80), (16.968, 0.875)])
    top = at.front([(1.25, 0.875), (0.95, 0.875)])
    crown = [(u, 0.875) for u in np.linspace(rear[-1][0], top[0][0], 9)[1:-1]]
    scoop = at.front(np.vstack([[(.693, 0.875)], RIM[RIM[:, 1] < 0.874][::-1]]))
    outline = np.vstack([foot, [(0.80, 0.280), (1.0, 0.300)], rear, crown, top, scoop])
    lines = [[(u, v) for v in np.arange(0.26, 0.9, 0.05)] for u in np.r_[np.arange(-0.5, 0.2, 0.2), np.arange(0.2, 0.95, 0.07 if whole else 0.2), np.arange(1.0, 1.7, 0.15)]] + [[(u, v) for u in np.linspace(-0.6, 1.7, 34 if whole else 14)] for v in (0.29, 0.31, 0.335, 0.36, 0.40, 0.45, 0.51, 0.58, 0.66, 0.75, 0.83)]
    shell_panel(kit, skin, outline, APRON, [], [], [np.array(q)[inside(q, outline)] for q in lines])
    rim = np.vstack([outline[len(foot) + 1:len(foot) + 2 + len(rear) + len(crown) + len(top) + 1]])
    p, n = skin.base(rim[:, 0], rim[:, 1]), skin.normal(rim[:, 0], rim[:, 1])
    low = p - n * 0.05
    grid(kit, "body", np.stack([p, p - n * 0.006 + [0, 0.004, 0], low], 1), APRON.but(grime=0.9), flip=side > 0, crease=60, whole=True)
    # From behind and below one sees its other side.
    back = Apron(side)
    back.turn = side
    back.panel(kit, "body", outline, APRON.but(grime=1), h=0.05, step=(0.3, 0.2))
    p = skin.base(np.array([q[0] for q in foot] + [0.80, 1.0, rear[0][0]]), np.array([q[1] for q in foot] + [0.280, 0.300, rear[0][1]]))
    grid(kit, "body", np.stack([p, p + [-0.05, 0.004, 0]]), APRON.but(grime=1), out=(0, -1, 0), crease=60, whole=True)
    # The dark between it and the yellow.
    shell_ = Shell(side)
    u = np.r_[at.front([(0.691, 0.88)])[0][0], np.linspace(0.15, 1.62, 16)]
    a, b = skin.at(u, np.full(len(u), 0.86), -0.035), shell_.at(u, np.full(len(u), 0.945), -0.035)
    grid(kit, "body", np.stack([a, b]), GAP_, flip=side > 0, whole=True)


def pocket(kit):
    """The opening for the coupler: yellow under its arch, then grey, back to a steel frame."""
    ahead, w, y0, y1 = POCKET
    n = len(RIM)
    frame_half = [(0, y0), (w * 0.5, y0), (w - 0.05, y0), (w - 0.015, y0 + 0.015), (w, y0 + 0.05), (w, 0.8), (w, 1.0), (w, 1.2), (w, y1 - 0.05), (w - 0.015, y1 - 0.015), (w - 0.05, y1), (w * 0.5, y1), (0, y1)]
    a, b = RIM, spread(frame_half, n)
    for s in (1, -1):
        shell_, apron_ = Shell(s), Apron(s)
        lift = lambda q: np.array([(shell_ if y > 0.9 else apron_).base(*Lines(shell_ if y > 0.9 else apron_).front([(z, y)])[0]) for z, y in q])
        front_, back = lift(a), np.c_[np.full(n, ahead), b[:, 1], s * b[:, 0]]
        front_[:, 0] -= 0.011 * ((a[:, 1] > 0.9) & (a[:, 1] < GRILLE[3] - 1e-6))
        front_[:, 2] = s * a[:, 0]
        into = np.array([-1.0, 0, 0])
        soft = front_ + into * 0.012 + (back - front_) * [0, 0.02, 0.02]
        deep = front_ * [0, 1, 1] + [17.715, 0, 0] + (back - front_) * [0, 0.12, 0.12]
        for j, k, paint in ((front_, soft, None), (soft, deep, None), (deep, back, "grey")):
            rows = np.stack([j, k])
            yellow = a[:, 1] > GRILLE[3] - 1e-6
            i = int(np.argmax(yellow))
            step = rows.copy()                               # the grey ends a little behind the yellow
            step[0, i, 0] -= 0.011 * (j is not deep)
            step[1, i, 0] -= 0.011 * (k is soft)
            for rows, part, colour in ((step, slice(0, i + 1), APRON.but(grime=0.25)), (rows, slice(i, n), YELLOW.but(grime=0.9) if paint is None else APRON.but(colour="#15181c", grime=0.2))):
                grid(kit, "body", rows[:, part], colour, flip=s > 0, crease=45, whole=True)
    # The steel frame, and the dark behind it with a few pipes.
    ring = np.vstack([b, (b * [-1, 1])[::-1][1:-1]])
    plate(kit, "body", ring, 0.012, lambda x, y, h: np.stack([ahead - 0.008 + h, y, -x], -1), Paint("#34332f", 0.5, 0.45, 0.6), holes=[grown(ring if area(ring) > 0 else ring[::-1], -0.020)], edge=0.004)
    dark = Paint("#0c0d0e", 0.9, 0.1, 0.1)
    far = ahead - 0.62
    box(kit, "body", far - 0.02, far, 0.42, 1.46, -0.72, 0.72, dark, 0)
    for s in (-1, 1):
        box(kit, "body", far, ahead - 0.002, 0.58, 1.36, s * (w - 0.006), s * (w + 0.014), dark, 0)
    for y in (y0 + 0.006, y1 - 0.006):
        box(kit, "body", far, ahead - 0.002, y - 0.014 * (y < 1), y + 0.014 * (y > 1), -w, w, dark, 0)
    pipe = Paint("#4a4a47", 0.5, 0.4, 0.8)
    tube(kit, "body", [(far, 1.20, -0.36), (far + 0.34, 1.21, -0.36), (far + 0.36, 1.31, -0.37), (far + 0.36, 1.335, -0.42), (far + 0.36, 1.30, -0.47), (far + 0.30, 1.05, -0.48)], 0.020, pipe, 8, 4)
    rod(kit, "body", (far + 0.36, 1.17, -0.36), (far + 0.36, 1.235, -0.36), 0.030, pipe, 8)
    rod(kit, "body", (far + 0.30, 1.30, -0.5), (far + 0.30, 1.30, 0.5), 0.016, pipe, 8)


def coupler(kit):
    """A Scharfenberg head as photographed close by on a 3400: cone and funnel in one plate, a box of contacts on either side, a lid over all and the bar that lets go."""
    X, y, z0 = END_M, 1.062, -0.009
    iron, plate_ = Paint("#1d1c1b", 0.5, 0.5, 0.5), Paint("#6b6357", 0.55, 0.45, 0.7)
    greased, black = Paint("#1b1a19", 0.25, 0.7, 0.3), Paint("#17181a", 0.4, 0.1, 0.4)
    rod(kit, "body", (X - 1.30, y, z0), (X - 0.30, y, z0), 0.080, iron, 14)
    rod(kit, "body", (X - 0.60, y, z0), (X - 0.36, y, z0), 0.11, iron, 16, edge=0.02)
    cone, hole = z0 + 0.109, z0 - 0.108
    turn = np.linspace(0, 2 * np.pi, 30, endpoint=False)
    ring = np.c_[hole + 0.106 * np.cos(turn), y - 0.004 + 0.106 * np.sin(turn)]
    face = rounded([(z0 - 0.240, y - 0.157), (z0 + 0.240, y - 0.157), (z0 + 0.240, y + 0.169), (z0 - 0.240, y + 0.169)], 0.010, 2)
    plate(kit, "body", face, 0.26, lambda u, v, h: np.stack([X - 0.275 + h, v, u], -1), plate_, holes=[ring], edge=0.006, back=True)
    # The horn beside the cone's foot.
    plate(kit, "body", rounded([(z0 + 0.235, y - 0.157), (z0 + 0.402, y - 0.157), (z0 + 0.402, y - 0.130), (z0 + 0.300, y - 0.128), (z0 + 0.235, y - 0.105)], 0.008, 2), 0.045, lambda u, v, h: np.stack([X - 0.066 + h, v, u], -1), plate_, edge=0.006, back=True)
    lathe(kit, "body", (X - 0.016, y - 0.004, hole), (-1, 0, 0), [(0.0, 0.20), (0.05, 0.195), (0.078, 0.13), (0.106, 0.0), (0.112, 0.0005)], greased, 30)
    lathe(kit, "body", (X - 0.018, y - 0.004, cone), (1, 0, 0), [(0.108, 0), (0.104, 0.016), (0.090, 0.055), (0.068, 0.090), (0.052, 0.104), (0, 0.108)], greased.but(colour="#3f3c37"), 30)
    box(kit, "body", X + 0.02, X + 0.118, y - 0.055, y + 0.045, cone - 0.080, cone - 0.022, greased.but(colour="#7c766b", rough=0.4), 0.012)
    rod(kit, "body", (X + 0.045, y + 0.030, cone - 0.03), (X + 0.03, y + 0.042, hole + 0.03), 0.013, greased.but(colour="#6a655c"), 8)
    for v in (y + 0.104, y - 0.118):
        lathe(kit, "body", (X - 0.015, v, z0), (1, 0, 0), [(0.027, 0), (0.027, 0.012), (0.021, 0.014), (0.012, 0.014), (0.011, 0.002), (0, 0.002)], greased.but(colour="#4a4843"), 16)
    # The lid, bent down at its front, on bolts.
    lid = Paint("#1f2123", 0.5, 0.2, 0.6)
    top = rounded([(X - 0.34, -0.33), (X - 0.10, -0.395), (X - 0.005, -0.375), (X - 0.005, 0.375), (X - 0.10, 0.395), (X - 0.34, 0.33)], 0.03, 3)
    plate(kit, "body", top, 0.010, lambda u, v, h: np.stack([u, y + 0.170 + h, v], -1), lid, edge=0.004, back=True)
    if kit.fine > 0.5:
        for x, z in ((-0.05, -0.18), (-0.05, -0.11), (-0.05, 0.12), (-0.05, 0.19), (-0.13, -0.24), (-0.13, 0.24), (-0.16, 0.04)):
            lathe(kit, "body", (X + x, y + 0.180, z), (0, 1, 0), [(0.010, 0), (0.010, 0.008), (0, 0.010)], STEEL.but(rough=0.45, grime=0.6), 6, crease=30)
        lathe(kit, "body", (X - 0.09, y + 0.180, -0.20), (0, 1, 0), [(0.016, 0), (0.016, 0.012), (0.010, 0.014), (0.010, 0.030), (0, 0.032)], Paint("#7d2a22", 0.4, 0.2, 0.5), 8)
    for s in (1, -1):
        c = z0 + s * 0.318
        box(kit, "body", X - 0.33, X - 0.055, y - 0.128, y + 0.150, c - 0.040, c + 0.040, black, 0.006)
        box(kit, "body", X - 0.057, X - 0.050, y - 0.120, y + 0.142, c - 0.034, c + 0.034, black.but(rough=0.28), 0.003)
        for v in (y + 0.060, y - 0.062):                    # pins that lead the other's boxes in
            rod(kit, "body", (X - 0.075, v, c - s * 0.062), (X + 0.015, v, c - s * 0.062), 0.009, STEEL, 8)
            box(kit, "body", X - 0.16, X - 0.070, v - 0.018, v + 0.018, c - s * 0.040 - 0.016, c - s * 0.040 + 0.016, black, 0.003)
        for v in (y + 0.075, y - 0.055):                    # white plates on its outer side
            box(kit, "body", X - 0.13, X - 0.10, v - 0.035, v + 0.035, c + s * 0.038, c + s * 0.0415, Paint("#b9bab6", 0.5, 0, 0.6), 0)
        # Its hose, down and back into the dark.
        tube(kit, "body", [(X - 0.27, y - 0.02, c + s * 0.05), (X - 0.33, y - 0.10, c + s * 0.07), (X - 0.46, y - 0.26, c + s * 0.06), (X - 0.72, y - 0.33, c - s * 0.02), (X - 1.1, y - 0.20, c - s * 0.1)], 0.036, RUBBER.but(grime=0.8), 9, 4)
        rod(kit, "body", (X - 0.255, y - 0.02, c + s * 0.040), (X - 0.30, y - 0.065, c + s * 0.062), 0.044, black, 10)
        tube(kit, "body", [(X - 0.60, 1.30, c + s * 0.12), (X - 0.52, 1.05, c + s * 0.16), (X - 0.46, 0.80, c + s * 0.08), (X - 0.52, 0.70, c - s * 0.06), (X - 0.80, 0.78, c - s * 0.12)], 0.014, RUBBER.but(grime=0.8), 7, 5)
    tube(kit, "body", [(X - 0.20, y - 0.17, 0.375), (X - 0.17, y - 0.21, 0.385), (X - 0.19, y - 0.25, 0.375), (X - 0.22, y - 0.21, 0.37)], 0.006, Paint("#a89a2a", 0.5, 0, 0.5), 5, 3)
    # The bar.
    box(kit, "body", X - 0.06, X - 0.01, y - 0.200, y - 0.150, z0 - 0.035, z0 + 0.035, plate_, 0.012)
    tube(kit, "body", [(X - 0.03, y - 0.165, z0 - 0.005), (X + 0.02, y - 0.205, z0 - 0.045), (X + 0.13, y - 0.320, z0 - 0.200)], 0.021, iron.but(colour="#4b4a47"), 9, 3)
    for name, (z, w, v0, v1) in {"box0": (z0 + 0.318, 0.034, y - 0.120, y + 0.142), "box1": (z0 - 0.318, 0.034, y - 0.120, y + 0.142)}.items():
        p = [[(X - 0.0482, v, u) for u in (z + w, z - w)] for v in (v0, v1)]
        grid(kit, f"mark-{name}", p, None, out=(1, 0, 0), whole=True)


def mirror(kit, side):
    """A black housing against the panel, its glass outwards; it turns about its rear edge until it looks back past the cab's window."""
    skin, name = Shell(side), f"mirror-{'right' if side > 0 else 'left'}"
    at = Lines(skin)
    black = Paint("#17191c", 0.22, 0, 0.35)
    shape = rounded([(16.585, 2.272), (17.020, 2.272), (17.032, 2.46), (16.965, 2.690), (16.895, 2.802), (16.585, 2.802)], [0.035, 0.035, 0.12, 0.10, 0.06, 0.05], 4)
    # It is flat, and leans as the panel does there.
    a, b = (skin.base(*at.side([(x, 2.52)])[0]) for x in (16.60, 17.00))
    n = np.array([-(b - a)[2] * side, 0, side * (b - a)[0]])
    n = n * np.sign(n[2] * side) / np.linalg.norm(n)
    along = (b - a) / (b - a)[0]
    place = lambda x, y, h: a + np.multiply.outer(x - 16.60, along) * [1, 0, 1] + np.stack([0 * y, y - a[1], 0 * y], -1) + np.multiply.outer(h, n)
    for d0, d1, h0, h1 in ((0.0, 0.0, 0.012, 0.040), (0.0, -0.010, 0.040, 0.054), (-0.010, -0.030, 0.054, 0.062), (-0.030, -0.031, 0.062, 0.050)):
        p, q = grown(shape, d0), grown(shape, d1)
        rows = np.stack([place(p[:, 0], p[:, 1], np.full(len(p), h0)), place(q[:, 0], q[:, 1], np.full(len(q), h1))])
        grid(kit, name, np.concatenate([rows, rows[:, :1]], 1), black, out=None, flip=side < 0, crease=50, whole=True)
    plate(kit, name, grown(shape, -0.030), 0.004, lambda x, y, h: place(x, y, 0.0585 + h), Paint("#565c60", 0.05, 1.0, 0.1), edge=0.002)
    v, f = cut(shape)
    kit.add(name, place(v[:, 0], v[:, 1], np.full(len(v), 0.012)), [tuple(t)[::1 if side < 0 else -1] for t in f], black)
    kit.hinges[name] = dict(x=HINGE[0], z=float(side * (abs(a[2]) + 0.03)), inDeg=0, outDeg=-side * MIRROR_OUT)
    # Its two arms' foot stays on the panel.
    for y in (2.36, 2.70):
        box(kit, "body", 16.545, 16.60, y - 0.03, y + 0.03, side * (abs(a[2]) - 0.02), side * (abs(a[2]) + 0.035), black, 0.008)


def inside_cab(kit):
    """What is seen through the windscreen: the blue hood of the desk, the wall behind with its door, a seat, and the blind."""
    wall, desk, dark = Paint("#a7aaa6", 0.7, 0, 0.1), Paint("#24336a", 0.6, 0, 0.1), Paint("#202224", 0.8, 0, 0.1)
    back, floor = 15.35, 1.08
    box(kit, "cab", back - 0.03, back, floor, 3.55, -1.42, 1.42, wall, 0)
    box(kit, "cab", back, back + 0.015, floor, 3.15, -0.36, 0.36, wall.but(colour="#858a89"), 0)
    box(kit, "cab", back + 0.015, back + 0.02, 2.2, 2.95, -0.2, 0.2, dark, 0)
    for z in (-1.44, 1.44):
        box(kit, "cab", back, 16.60, floor, 2.08, z - 0.01, z + 0.01, wall, 0)
        box(kit, "cab", back, 16.60, 3.10, 3.5, z - 0.01, z + 0.01, wall, 0)
        box(kit, "cab", 15.30, 15.95, 2.0, 3.2, z - 0.01, z + 0.01, wall, 0)
        box(kit, "cab", 15.95, 16.48, 2.08, 3.10, z * 0.93 - 0.01, z * 0.93 + 0.01, dark, 0)
    box(kit, "cab", back, 16.62, 3.42, 3.44, -1.42, 1.42, wall, 0)
    box(kit, "cab", 16.55, 17.36, 2.02, 2.16, -1.08, 1.08, Paint("#3a3f46", 0.7, 0, 0.1), 0.03)
    box(kit, "cab", 16.95, 17.40, 2.14, 2.36, -0.55, 0.60, desk, 0.05)
    box(kit, "cab", 16.88, 17.30, 2.14, 2.40, -0.36, 0.42, desk, 0.05)
    box(kit, "cab", 17.02, 17.03, 2.78, 3.12, -1.02, 1.02, Paint("#8f9692", 0.8, 0, 0.1), 0)
    box(kit, "cab", 16.05, 16.17, 1.9, 2.76, -0.24, 0.24, dark, 0.05)
    box(kit, "cab", 16.05, 16.52, 1.62, 1.75, -0.24, 0.24, dark, 0.05)
