"""The moulded red front of the motor cars: a shell that goes round the corners and leans back along its seam, a frame that stands out of it
round the windscreen, and the grey bumpers, plough and coupler under it."""
import numpy as np

from lib.kit import box, cut, grid, grown, lathe, plate, rod, round_rect, rounded, smooth_path, tube
from lib.skin import Surface

from plan import *  # noqa: F403

# The shell in plan, from its middle to the seam, at two heights: metres ahead and out. Corner by corner they belong together.
CHIN_Y, FOOT_Y = 1.955, 1.385
AT_CHIN = [(23.674, 0), (23.668, .15), (23.643, .33), (23.608, .50), (23.562, .69), (23.526, .87), (23.493, 1.04), (23.463, 1.152), (23.395, 1.238), (23.320, 1.320), (23.248, 1.385), (23.170, 1.425), (23.056, 1.447), (22.95, 1.461), (22.80, 1.480), (22.65, 1.497), (22.531, 1.5045)]
AT_FOOT = [(23.607, 0), (23.601, .15), (23.576, .33), (23.541, .50), (23.497, .69), (23.461, .87), (23.428, 1.04), (23.398, 1.145), (23.335, 1.225), (23.265, 1.300), (23.195, 1.360), (23.120, 1.400), (23.020, 1.432), (22.95, 1.450), (22.89, 1.463), (22.85, 1.4715), (22.811, 1.4795)]
# The lines of the frame, on the train's right, from the middle of the chin round to the middle of the brow: the edge of the shell, the foot of the
# step before it, the outer and inner edge of the frame's face.
EDGE = [(23.674, 1.945, 0), (23.643, 1.945, .33), (23.562, 1.946, .69), (23.493, 1.948, 1.04), (23.463, 1.954, 1.152), (23.389, 1.965, 1.236), (23.304, 1.991, 1.315), (23.208, 2.041, 1.382), (23.09, 2.118, 1.416), (22.977, 2.21, 1.423), (22.881, 2.309, 1.419), (22.828, 2.412, 1.417), (22.766, 2.517, 1.412), (22.705, 2.623, 1.407), (22.648, 2.731, 1.404), (22.591, 2.84, 1.403), (22.533, 2.95, 1.401), (22.473, 3.062, 1.398), (22.411, 3.176, 1.395), (22.347, 3.292, 1.392), (22.285, 3.41, 1.389), (22.244, 3.526, 1.387),
        (22.228, 3.58, 1.379), (22.220, 3.61, 1.366), (22.211, 3.638, 1.340), (22.201, 3.668, 1.286), (22.185, 3.719, 1.105), (22.169, 3.774, .924), (22.156, 3.815, .743), (22.147, 3.845, .562), (22.141, 3.866, .380), (22.137, 3.878, .198), (22.135, 3.883, 0)]
STEP_FOOT = [(23.645, 1.972, 0), (23.615, 1.972, .33), (23.535, 1.972, .69), (23.463, 1.972, 1.02), (23.406, 1.971, 1.138), (23.304, 1.984, 1.217), (23.204, 2.021, 1.289), (23.075, 2.085, 1.336), (22.96, 2.171, 1.359), (22.867, 2.268, 1.366), (22.804, 2.370, 1.367), (22.736, 2.475, 1.363), (22.683, 2.581, 1.359), (22.634, 2.688, 1.358), (22.587, 2.797, 1.357), (22.538, 2.907, 1.356), (22.488, 3.018, 1.354), (22.437, 3.131, 1.352), (22.385, 3.245, 1.350), (22.329, 3.360, 1.347), (22.275, 3.478, 1.344), (22.225, 3.545, 1.338),
             (22.21, 3.572, 1.325), (22.196, 3.598, 1.300), (22.184, 3.625, 1.246), (22.166, 3.677, 1.066), (22.148, 3.732, .886), (22.133, 3.773, .712), (22.123, 3.803, .540), (22.116, 3.824, .366), (22.112, 3.836, .19), (22.110, 3.841, 0)]
FACE_OUT = [(23.678, 2.015, 0), (23.648, 2.014, .33), (23.570, 2.012, .69), (23.505, 2.009, 1.0), (23.463, 2.014, 1.129), (23.422, 2.046, 1.217), (23.365, 2.102, 1.275), (23.280, 2.173, 1.303), (23.187, 2.256, 1.310), (23.092, 2.347, 1.307), (23.012, 2.441, 1.300), (22.950, 2.538, 1.297), (22.891, 2.636, 1.292), (22.835, 2.736, 1.289), (22.785, 2.836, 1.286), (22.736, 2.939, 1.284), (22.689, 3.042, 1.282), (22.643, 3.146, 1.281), (22.597, 3.251, 1.279), (22.556, 3.358, 1.278), (22.530, 3.464, 1.279),
            (22.516, 3.540, 1.279), (22.508, 3.580, 1.268), (22.501, 3.608, 1.243), (22.492, 3.636, 1.190), (22.481, 3.675, 1.066), (22.468, 3.721, .886), (22.457, 3.758, .705), (22.450, 3.785, .524), (22.446, 3.801, .342), (22.445, 3.809, .161), (22.445, 3.810, 0)]
FACE_IN = [(23.50, 2.075, 0), (23.487, 2.076, .33), (23.44, 2.077, .69), (23.385, 2.078, 1.0), (23.355, 2.088, 1.082), (23.33, 2.123, 1.150), (23.275, 2.182, 1.204), (23.215, 2.254, 1.225), (23.154, 2.337, 1.229), (23.097, 2.423, 1.225), (23.053, 2.511, 1.224), (23.007, 2.600, 1.221), (22.959, 2.690, 1.219), (22.911, 2.781, 1.216), (22.863, 2.873, 1.214), (22.818, 2.966, 1.211), (22.772, 3.060, 1.209), (22.727, 3.155, 1.207), (22.683, 3.251, 1.205), (22.648, 3.347, 1.205), (22.613, 3.444, 1.205),
           (22.580, 3.525, 1.203), (22.570, 3.548, 1.180), (22.563, 3.566, 1.120), (22.555, 3.582, 1.050), (22.526, 3.630, .879), (22.497, 3.678, .701), (22.480, 3.707, .521), (22.470, 3.724, .340), (22.466, 3.731, .159), (22.465, 3.733, 0)]
SEAM_ARCH = [(1.4335, 3.60), (1.428, 3.645), (1.405, 3.672), (1.360, 3.694), (1.295, 3.722), (1.156, 3.769), (.971, 3.826), (.787, 3.874), (.602, 3.902), (.419, 3.919), (.235, 3.928), (0, 3.930)]
TOP_Y = 3.46                                                # over that the shell is part of the roof

PANE_AT, PANE_LEAN = (22.930, 2.503), 0.432                 # the plane of the windscreens: ahead at a height, and how far it leans back
GLASS = (0.106, 1.112, 2.540, 3.309)
SIGN = (0.444, 3.420, 3.622)
LAMPS = ((0.875, 1.628, 0.110, "head"), (0.670, 1.611, 0.083, "tail"), (0.490, 1.611, 0.083, "amber"))
COUPLER_Y = 1.058

step_ = lambda t: t * t * (3 - 2 * t)


def evened(p, n, wide):
    """A line through points, at even steps, with what one measures wrong by a few millimetres smoothed out over `wide` metres."""
    p = np.asarray(p, float)
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
    m = 1200
    q = np.c_[[np.interp(np.linspace(0, s[-1], m), s, p[:, k]) for k in range(p.shape[1])]].T
    w = max(1, int(wide / s[-1] * m))
    k = np.exp(-0.5 * (np.arange(-3 * w, 3 * w + 1) / w) ** 2)
    ends = np.vstack([2 * q[0] - q[1:3 * w + 1][::-1], q, 2 * q[-1] - q[-3 * w - 1:-1][::-1]])
    q = np.c_[[np.convolve(ends[:, j], k / k.sum(), "valid") for j in range(p.shape[1])]].T
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))]
    return np.c_[[np.interp(np.linspace(0, s[-1], n), s, q[:, k]) for k in range(p.shape[1])]].T


class Shell(Surface):
    """The shell over (metres along its plan from the middle, to the right as one stands before it; y)."""
    round = True

    def __init__(self):
        a, b = np.array(AT_CHIN), np.array(AT_FOOT)
        mirrored = lambda p: np.vstack([p[:0:-1] * [1, -1], p])
        s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(a, axis=0), axis=1))]
        both = np.c_[a, b]
        t = np.linspace(0, s[-1], 400)
        fine = np.c_[[np.interp(t, s, both[:, k]) for k in range(4)]].T
        whole = np.vstack([fine[:0:-1] * [1, -1, 1, -1], fine])
        w = 11
        k = np.exp(-0.5 * (np.arange(-3 * w, 3 * w + 1) / w) ** 2)
        ends = np.vstack([2 * whole[0] - whole[1:3 * w + 1][::-1], whole, 2 * whole[-1] - whole[-3 * w - 1:-1][::-1]])
        whole = np.c_[[np.convolve(ends[:, j], k / k.sum(), "valid") for j in range(4)]].T
        self.t, self.plan, self.end = t, whole[399:], s[-1]
        # How the lean of the chest goes over into that of the seam.
        ys = np.linspace(FOOT_Y - 0.1, 4.0, 1400)
        m = step_(np.clip((ys - 1.78) / 0.34, 0, 1))
        d = ys[1] - ys[0]
        whole_, i = np.cumsum(m) * d, np.argmin(np.abs(ys - CHIN_Y))
        self.ys, self.seam, self.chest = ys, whole_ - whole_[i], (ys - CHIN_Y) - (whole_ - whole_[i])

    def base(self, u, v):
        u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float))
        xa, za, xb, zb = (np.interp(np.abs(u), self.t, self.plan[:, k]) for k in range(4))
        chest, seam = np.interp(v, self.ys, self.chest), np.interp(v, self.ys, self.seam)
        k = CHIN_Y - FOOT_Y
        x = xa + (xa - xb) / k * chest - SEAM_LEAN * seam
        z = (za + (za - zb) / k * chest) * (1 + (half(v) / float(half(CHIN_Y)) - 1) * step_(np.clip((v - CHIN_Y) / 0.3, 0, 1)))
        return np.stack([x, v, -np.sign(u) * z], -1)

    def along(self, x=None, y=0.0, z=None):
        """How far along its plan the place is that has this z, or that is so far ahead, at a height."""
        p = self.base(self.t, np.full(400, y))
        return float(np.interp(z, -p[:, 2], self.t)) if x is None else float(np.interp(-x, -p[:, 0], self.t))


class Pane(Surface):
    """The plane of the windscreens, over (-z, y)."""

    def base(self, u, v):
        u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float))
        return np.stack([PANE_AT[0] - PANE_LEAN * (v - PANE_AT[1]), v, -u], -1)


def flap_foot(z):
    q = (np.abs(z) / 1.2) ** 2
    return 23.29 - 0.147 * q, 2.344 - 0.027 * q


class Chin(Surface):
    """What is under the windscreen, with CP's mark and the number, over (-z, y)."""
    round = True

    def base(self, u, v):
        u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float))
        x, y = flap_foot(u)
        return np.stack([x + (y - v) * (0.78 + 0.26 * np.clip(np.abs(u) / 1.2, 0, 1.1) ** 6), v, -u], -1)


def lines(shell):
    """The lines of the frame, each with as many points, and where one has to do with the next beside it."""
    counts = (30, 13, 28)

    def sampled(p):
        p = evened(p, 900, 0.022)
        p[0, 2] = p[-1, 2] = 0
        i, j = int(np.argmax(p[:, 1] > 2.33)), int(np.argmax(p[:, 1] > 3.38))
        parts = []
        for (a, b), n in zip(((0, i), (i, j), (j, len(p) - 1)), counts):
            q = p[a:b + 1]
            s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))]
            parts.append(np.c_[[np.interp(np.linspace(0, s[-1], n), s, q[:, k]) for k in range(3)]].T[(0 if not parts else 1):])
        return np.vstack(parts)
    edge, foot, out, inn = map(sampled, (EDGE, STEP_FOOT, FACE_OUT, FACE_IN))
    where = []                                              # the first lies on the shell itself
    for k, (x, y, z) in enumerate(edge):
        if y < TOP_Y:
            u = shell.along(z=z, y=y) if z < 1.2 and y < 2 else shell.along(x=x, y=y)
            edge[k] = shell.base(-u, y)
            where.append((u, y))
    # Up the sides and over the brow the step is as deep all along.
    n = edge.shape[0]
    up = step_(np.clip((np.arange(n) - counts[0] + 8) / 8, 0, 1))[:, None]
    over = step_(np.clip((edge[:, 1:2] - 3.40) / 0.22, 0, 1)) * step_(np.clip((1.42 - edge[:, 2:3]) / 0.12, 0, 1))
    foot = foot * (1 - up) + up * (edge + np.hstack([-0.028 + 0.004 * over, -0.042 * over, -0.048 * (1 - over) - 0.03 * over * np.clip(edge[:, 2:3], 0, 1)]))
    # Under the flap it is hardly a centimetre deep: on four photographs no shade lies in it there.
    flush = 1 - step_(np.clip((foot[:, 1:2] - 1.985) / 0.10, 0, 1))
    foot[:, :1] += flush * np.maximum(0, np.minimum(edge[:, :1], out[:, :1]) - 0.010 - foot[:, :1])
    chin = Chin()
    low = inn[:, 1] < flap_foot(1.2)[1]
    inn[low, 0] = chin.base(inn[low, 2], inn[low, 1])[:, 0]
    # The foot of the recess: down the sides on the flap and the plane of the windscreens, and round under the brow.
    rest = inn[~low].copy()
    y0, y1 = flap_foot(1.2)[1], PANE_AT[1] - 0.011
    for p in rest:
        if p[2] > 1.17:
            p[1], p[2] = min(p[1], 3.485), 1.200 - 0.017 * np.clip((p[1] - y0) / 0.25, 0, 1)
        else:
            p[1], p[2] = p[1] - 0.056, p[2] * 0.983
        x = Pane().base(0.0, p[1])[0]
        t = np.clip((p[1] - y0) / (y1 - y0), 0, 1)
        p[0] = flap_foot(1.2)[0] * (1 - t) + (PANE_AT[0] + 0.005) * t if p[1] < y1 else x
    return edge, foot, out, inn, rest, low, where


def strips(kit, rows, r, s, paint):
    """Faces between lines side by side, each lit as one, with an edge `r` wide broken off between two of them so that the light runs along it."""
    rows = [np.asarray(q, float) for q in rows]
    faces = []
    for a, b in zip(rows, rows[1:]):
        n = np.cross(np.gradient((a + b) / 2, axis=0), b - a)
        long = np.linalg.norm(n, axis=1, keepdims=True)
        n = n / np.maximum(long, 1e-12)
        good = long[:, 0] > 1e-7
        for k in range(3):                                  # where two lines run into one, that of the nearest place where they do not
            n[:, k] = np.interp(np.arange(len(n)), np.arange(len(n))[good], n[good, k])
        faces.append(n / np.linalg.norm(n, axis=1, keepdims=True))
    points, normals = [rows[0]], [faces[0]]
    for k in range(1, len(rows) - 1):
        a, p, b = rows[k - 1:k + 2]
        way = lambda e: (e - p) / np.maximum(np.linalg.norm(e - p, axis=1, keepdims=True), 1e-9) * np.minimum(r[k - 1], 0.4 * np.linalg.norm(e - p, axis=1, keepdims=True))
        points += [p + way(a), p + way(b)]
        normals += [faces[k - 1], faces[k]]
    points.append(rows[-1])
    normals.append(faces[-1])
    m = np.array([1, 1, s])
    q, n = np.array(points) * m, np.array(normals) * m
    mid = q.shape[1] // 2
    if np.cross(q[0, mid + 1] - q[0, mid], q[1, mid] - q[0, mid]) @ n[0, mid] < 0:
        n = -n
    ahead = n[-1, mid, 0] < 0
    grid(kit, "body", q, paint, flip=ahead, normals=-n if ahead else n, whole=True)


def front(kit):
    shell = Shell()
    edge, foot, out, inn, rest, low, where = lines(shell)
    # Its red faces light each other, and in the step of the frame it is only a deeper red. By eye, after 2363 and 2370.
    kit.least_sky = lambda mesh, p, c: np.where((p[:, 0] > 21.2) & (p[:, 1] > 1.9) & (np.abs(c[:, :3] - RED.linear) < 1e-6).all(1), 0.6, 0)
    lamp_holes = [h for s in (-1, 1) for h in lamps(kit, shell, s)]
    # The chest and both corners in one, then the flanks beside the frame, then what lies on the roof.
    chest = [(u, y) for u, y in where if y < 1.956 and u < shell.along(z=1.153, y=CHIN_Y)]
    corner = shell.along(z=1.153, y=CHIN_Y)
    top = [(-u, y) for u, y in chest[::-1]] + chest[1:]
    outline = [(-shell.end, FOOT_Y), (shell.end, FOOT_Y), (shell.end, CHIN_Y), (corner, CHIN_Y), *top[::-1], (-corner, CHIN_Y), (-shell.end, CHIN_Y)]
    same = min(1, 1.2 * kit.fine)
    shell.panel(kit, "body", _apart(outline), RED, lamp_holes, step=(0.085 * same, 0.10 * same))
    for s in (-1, 1):
        over = _at(where, TOP_Y)
        rim = [(corner, CHIN_Y), *[(u, y) for u, y in where if y > 1.956], *((u, TOP_Y) for u in np.linspace(over, shell.end, 7)), (shell.end, CHIN_Y)]
        rim = np.array([(-s * u, y) for u, y in _apart(rim)])
        shell.panel(kit, "body", rim if s < 0 else rim[::-1], RED, step=(0.10 * same, 0.12 * same))
        over_roof(kit, shell, edge, _at(where, TOP_Y), s)
        strips(kit, [edge, foot, out, inn], [0.005, 0.012], s, RED)
        k = int((~low).argmax())                            # the recess, from the flap up
        strips(kit, [inn[k - 1:], np.vstack([inn[k - 1:k], rest])], [], s, RED.but(grime=0.6))
    chin(kit, inn[low])
    windscreen(kit, rest)
    rubber(kit)
    # The shell turns in at its foot, over the dark that is behind the bumpers.
    u = np.linspace(-shell.end, shell.end, 61)
    q = shell.base(u, np.full(61, FOOT_Y))
    grid(kit, "body", np.stack([q * [0, 1, 0.93] + [22.84, 0.02, 0], q - [0.008, 0.004, 0], q]), RED.but(grime=1, colour="#5e0a0e"), out=(0, -1, 0), crease=50, whole=True)
    bumpers(kit)
    plough(kit)


def _apart(path, least=1e-3):
    out = [path[0]]
    for p in path[1:]:
        if np.hypot(p[0] - out[-1][0], p[1] - out[-1][1]) > least:
            out.append(p)
    return np.array(out, float)


def _at(where, y):
    u, v = np.array(where).T
    i = v > 2.2
    return float(np.interp(y, v[i], u[i]))


def seam_arch(n, base=0.0):
    """The front edge of the rubber from the shell's top over the roof to its middle, on the right; `base` metres back and as much lower as the roof is there."""
    ys = np.linspace(TOP_Y, 3.55, 4)
    side_ = np.c_[seam_x(ys), ys, half(ys)]
    over = np.array([(21.748 + max(0, y - 3.55) * 0.19, y, z) for z, y in SEAM_ARCH])
    return evened(np.vstack([side_, over]), n, 0.012)


def over_roof(kit, shell, edge, u, s):
    """From the frame's edge back to the rubber, over the shoulder and the roof."""
    keep = edge[edge[:, 1] >= TOP_Y - 1e-6]
    start = shell.base(-u, TOP_Y)
    a = np.vstack([start, keep[1:] if np.linalg.norm(keep[0] - start) < 0.02 else keep])
    t = np.r_[0, np.cumsum(np.linalg.norm(np.diff(a[:, 1:], axis=0), axis=1))]
    b = seam_arch(400)
    tb = np.r_[0, np.cumsum(np.linalg.norm(np.diff(b[:, 1:], axis=0), axis=1))]
    b = np.c_[[np.interp(t / t[-1] * tb[-1], tb, b[:, k]) for k in range(3)]].T
    mix = np.linspace(0, 1, 7)[:, None, None]
    rows = a * (1 - mix) + b * mix
    # A little fuller between the two than a straight line.
    way = np.cross(np.gradient(rows, axis=0), np.gradient(rows, axis=1))
    way /= np.linalg.norm(way, axis=2, keepdims=True)
    way *= np.sign(way[:, -1:, 1:2])
    rows = rows + way * 0.010 * (4 * mix * (1 - mix))
    # It begins on the shell's own bend.
    first = shell.base(np.full(7, 0.0) - (u + (shell.end - u) * mix[:, 0, 0]), np.full(7, TOP_Y))
    k = np.arange(rows.shape[1])
    rows += (first - rows[:, 0])[:, None] * np.clip(1 - k / 5, 0, 1)[None, :, None]
    m = np.array([1, 1, s])
    grid(kit, "body", rows * m, RED, flip=s < 0, crease=60, normals=way * m, whole=True)


def chin(kit, low):
    """The panel under the flap, the flap itself and the gap between them."""
    skin = Chin()
    z = np.linspace(-1.2, 1.2, 33)
    x, y = flap_foot(z)
    way = [(-p[2], p[1]) for p in low[::-1]] + [(p[2], p[1]) for p in low[1:]]
    outline = _apart([*way, *zip(z[::-1], y[::-1])])
    same = min(1, 1.2 * kit.fine)
    skin.panel(kit, "body", outline, RED, step=(0.10 * same, 0.06 * same))
    z = z * 1.012                                           # on into the sides of the recess
    head = np.c_[np.full(33, PANE_AT[0] + 0.012), np.full(33, PANE_AT[1] - 0.012), z * 0.988]
    foot_ = np.c_[x, y, z]
    grid(kit, "body", np.stack([foot_ - [0.004, 0.012, 0], foot_ + [0, 0.004, 0], foot_ * 0.94 + head * 0.06 + [0, 0.005, 0], foot_ * 0.5 + head * 0.5 + [0.0, 0.010, 0], head]), RED, out=(0.3, 1, 0), crease=50, whole=True)
    skin.sweep(kit, "body", [(-a, b - 0.004) for a, b in zip(z, y)], [(-0.005, 0.0012), (0.005, 0.0012)], GAP, closed=False)
    if kit.fine > 0.5:
        for q in (-1.14, 0.0, 1.14):
            a, b = flap_foot(q)
            lathe(kit, "body", (a - 0.03, b + 0.021, q), (0.55, 1, 0), [(0.013, 0), (0.011, 0.004), (0, 0.005)], IRON, 8, crease=60)
    grid(kit, "body", np.stack([np.c_[np.full(33, PANE_AT[0] - 0.02), np.full(33, PANE_AT[1] - 0.012), z * 0.995], head]), GREY, out=(0, 1, 0), whole=True)
    skin.panel(kit, "mark-logo", round_rect(-0.930, 2.088, -0.420, 2.300, 0), None, h=0.0035, step=(0.07, 0.045))
    skin.panel(kit, "mark-number", round_rect(0.425, 2.110, 0.905, 2.262, 0), None, h=0.0035, step=(0.07, 0.045))


def windscreen(kit, rest):
    """The grey panel the frame goes round, with two panes, the sign, and the wipers between."""
    skin = Pane()
    y0 = PANE_AT[1] - 0.013
    up = [p for p in rest if p[1] > y0]
    outline = _apart([(-1.186, y0), (1.186, y0), *((p[2], p[1]) for p in up), *((-p[2], p[1]) for p in up[::-1])])
    outline = grown(outline, 0.004)
    panes, holes = [], []
    a, b, c, d = GLASS
    for s in (-1, 1):
        pane = round_rect(*(sorted((s * a, s * b))[:1]), c, sorted((s * a, s * b))[1], d, 0.028, 3)
        panes.append(pane)
        holes.append(grown(pane, 0.0485))                   # just clear of the frame's foot, or its edge would be baked dark
        skin.sweep(kit, "body", pane, [(0, -0.030), (0, 0.006), (0.005, 0.014), (0.040, 0.014), (0.0478, 0.0003), (0.056, -0.004)], GREY.but(rough=0.45), crease=40)
        skin.sweep(kit, "body", pane, [(-0.010, -0.006), (-0.008, 0.002), (0.002, 0.008)], RUBBER)
        skin.panel(kit, "screen", pane, None, h=-0.004, step=(3, 3))
        if kit.fine > 0.5:
            r = grown(pane, 0.027)
            (x0, v0), (x1, v1) = r.min(0), r.max(0)
            for u, v in [*((x0 + (x1 - x0) * t, q) for t in (0.04, 0.35, 0.65, 0.96) for q in (v0, v1)), *((q, v0 + (v1 - v0) * t) for t in (0.33, 0.67) for q in (x0, x1))]:
                lathe(kit, "body", skin.at(u, v, 0.014), skin.normal(u, v), [(0.007, 0), (0, 0.003)], STEEL.but(rough=0.5), 5, crease=180)
    w, y1, y2 = SIGN
    sign = round_rect(-w, y1, w, y2, 0.014, 3)
    holes.append(grown(sign, 0.0375))
    black = Paint("#15181b", 0.45, 0.05, 0.3)
    skin.sweep(kit, "body", sign, [(0, -0.045), (0, 0.012), (0.004, 0.018), (0.030, 0.018), (0.0368, 0.0003), (0.045, -0.004)], black, crease=40)
    skin.panel(kit, "body", grown(sign, 0.003), Paint("#101416", 0.10, 0, 0.15), h=-0.035, step=(3, 3))
    skin.panel(kit, "mark-sign", round_rect(-w + 0.004, y1 + 0.004, w - 0.004, y2 - 0.004, 0.016, 2), None, h=-0.032, step=(3, 3))
    skin.panel(kit, "body", outline, GREY, holes, step=(0.6, 0.6))
    # Arms of bright steel from under the panes, their blades upright on the glass.
    for z in (0.234, -0.224):
        u, bright = -z, STEEL.but(rough=0.4, grime=0.6)
        rod(kit, "body", skin.at(u - 0.035, 2.515, 0.030), skin.at(u + 0.035, 2.515, 0.030), 0.012, bright, 8)
        rod(kit, "body", skin.at(u, 2.515, 0.0), skin.at(u, 2.515, 0.045), 0.016, bright, 10)
        tube(kit, "body", [skin.at(u, 2.515, 0.040), skin.at(u - 0.002, 2.70, 0.050), skin.at(u - 0.006, 2.930, 0.040)], 0.0085, bright, 6, 3)
        tube(kit, "body", [skin.at(u - 0.006, v, h) for v, h in ((2.60, 0.018), (2.76, 0.028), (2.92, 0.032), (3.08, 0.028), (3.225, 0.014))], 0.0065, IRON, 5, 2)
        tube(kit, "body", [skin.at(u - 0.007, v, 0.004) for v in (2.575, 2.9, 3.24)], 0.006, RUBBER, 5, 0)


def rubber(kit):
    """The ribbed strip between the front and the steel, over the roof from side to side."""
    n = 20 if kit.fine > 0.5 else 16
    ys = np.linspace(1.368, TOP_Y, n // 2)
    shell = Shell()
    front_ = np.vstack([shell.base(np.full(len(ys), -shell.end), ys), seam_arch(n)[1:]])
    back = np.vstack([np.c_[steel_end(ys), ys, half(ys)], seam_arch(n)[1:] - [RUBBER_WIDE, 0, 0]])
    # On the roof its rear edge lies on the steel, which is lower there than the front is.
    over = back[:, 1] > 3.5
    back[over, 1] -= 0.034 * step_(np.clip((back[over, 1] - 3.5) / 0.15, 0, 1))
    across = [(-0.06, -0.012), (0.0, 0.006), (0.02, 0.010), *(q for k in range(4) for q in ((0.10 + k * 0.215, 0.010), (0.155 + k * 0.215, 0.018), (0.21 + k * 0.215, 0.010))), (0.98, 0.010), (1.0, -0.008)]
    along = np.gradient(front_, axis=0)
    out = np.cross(along, [1.0, 0, 0])
    out /= np.linalg.norm(out, axis=1, keepdims=True)
    out *= np.where(out[:, 2:3] + out[:, 1:2] < 0, -1, 1)
    for s in (-1, 1):
        rows = np.array([front_ * (1 - t) + back * t + out * h for t, h in across]) * [1, 1, s]
        for k in range(len(across) - 1):
            ridge = across[k][1] > 0.012 or across[k + 1][1] > 0.012
            grid(kit, "body", rows[k:k + 2], STRIP if ridge else RUBBER, flip=s < 0, crease=20, whole=True)


def lamps(kit, shell, s):
    """Three lamps behind an oblong hole in a frame of its own. Lenses that light are meshes of their own."""
    side_ = "right" if s > 0 else "left"
    U = lambda z: -s * shell.along(z=z, y=1.62)
    oblong = lambda a, b, y0, y1, r: round_rect(*sorted((U(a), U(b)))[:1], y0, sorted((U(a), U(b)))[1], y1, r, 6)
    hole, rim = oblong(0.383, 0.995, 1.513, 1.744, 0.045), oblong(0.328, 1.043, 1.464, 1.789, 0.105)
    least, kit.least = kit.least, 0.0                       # nor are they left out further off, or one would look through the holes
    shell.sweep(kit, "body", hole, [(0, -0.030), (0, 0.004), (0.006, 0.010)], RED, crease=50)
    ring = np.array([*rim])
    inner = grown(hole, 0.006)
    shell.panel(kit, "body", ring, RED, [inner], h=0.010, step=(0.1, 0.1))
    shell.sweep(kit, "body", ring, [(-0.0005, 0.010), (0.004, 0.006), (0.005, -0.010)], RED, crease=50)
    shell.sweep(kit, "body", ring, [(0.0045, 0.0014), (0.011, 0.0014)], GAP)
    if kit.fine > 0.5:
        (x0, v0), (x1, v1) = inner.min(0), inner.max(0)
        for u, v in [*((x0 + (x1 - x0) * t, q) for t in (0.1, 0.5, 0.9) for q in (v0 - 0.020, v1 + 0.020)), (x0 - 0.024, 1.628), (x1 + 0.024, 1.628)]:
            lathe(kit, "body", shell.at(u, v, 0.010), shell.normal(u, v), [(0.008, 0), (0, 0.003)], IRON, 5, crease=180)
    shell.sweep(kit, "body", hole, [(0, -0.28), (0, -0.028)], DARK)
    face = 23.392
    grid(kit, "body", [[(face, y, s * z) for z in (0.30, 1.08)] for y in (1.46, 1.80)], DARK.but(colour="#141414", rough=0.6), out=(1, 0, 0), whole=True)
    for z, y, r, what in LAMPS:
        o = (face, y, s * z)
        lathe(kit, "body", o, (1, 0, 0), [(r, 0), (r, 0.030), (r * 0.97, 0.036), (r * 0.84, 0.036), (r * 0.80, 0.026)], STEEL.but(rough=0.25, grime=0.3), 18)
        lens = [(r * 0.82, 0.024), (r * 0.66, 0.031), (r * 0.35, 0.037), (0, 0.039)]
        if what == "amber":
            lathe(kit, "body", o, (1, 0, 0), lens, Paint("#a86a08", 0.14, 0.1, 0.2), 16)
        else:
            # As it is unlit, and before it what is shown while it burns.
            glassy = Paint("#a4a9a8", 0.10, 0.5, 0.2) if what == "head" else Paint("#7c1015", 0.16, 0, 0.2)
            lathe(kit, "body", o, (1, 0, 0), lens, glassy, 18)
            lathe(kit, f"lens-{what}-{side_}", (face + 0.012, y, s * z), (1, 0, 0), lens, glassy, 18)
    kit.least = least
    return [grown(hole, 0.002)]


BUMPER = [(23.510, 0.7235), (23.462, 0.950), (23.390, 1.150), (23.300, 1.300), (23.262, 1.345), (23.200, 1.374), (23.0, 1.436), (22.735, 1.520)]


def bumpers(kit):
    """A block on either side, that goes round the corner."""
    p = np.array(BUMPER)
    d = np.gradient(p, axis=0)
    n = np.c_[-d[:, 1], d[:, 0]] / np.linalg.norm(d, axis=1, keepdims=True)
    n *= np.where(n[:, 1:2] < 0, -1, 1)
    n[0] = [1, 0]
    for s in (-1, 1):
        rows = [np.c_[p[:, 0] - n[:, 0] * h, np.full(len(p), y), s * (p[:, 1] - n[:, 1] * h)] for h, y in ((0.16, 1.194), (0.008, 1.194), (0, 1.202), (0, 1.374), (0.008, 1.383), (0.16, 1.383), (0.16, 1.194))]
        grid(kit, "body", rows, APRON, out=None, flip=s > 0, crease=30, whole=True)
        for i, out in ((0, (0, 0, -s)), (-1, (-1, 0, 0))):
            q = np.array([r[i] for r in rows])
            grid(kit, "body", [[q[0], q[5]], [q[1], q[4]], [q[2], q[3]]], APRON, out=out, crease=30, whole=True)
        lathe(kit, "body", (22.80, 1.290, s * 1.503), (0.3, 0, s), [(0.013, 0), (0.010, 0.004), (0, 0.004)], IRON, 8)


def sheet(kit, corners, paint, thick=0.014, back=UNDER):
    """A flat piece of steel plate seen from both sides, its corners in order; the way it looks is ahead or out."""
    c = np.array(corners, float)
    if np.cross(c[1] - c[0], c[2] - c[0]) @ (c.mean(0) - [22.6, 0.9, 0]) < 0:
        c = c[::-1]
    n = np.cross(c[1] - c[0], c[2] - c[0])
    n /= np.linalg.norm(n)
    fan = [(0, i, i + 1) for i in range(1, len(c) - 1)]
    kit.add("body", c, fan, paint)
    kit.add("body", c - n * thick, [f[::-1] for f in fan], back)
    k = len(c)
    kit.add("body", np.vstack([c, c - n * thick]), [(i, i + k, (i + 1) % k + k, (i + 1) % k) for i in range(k)], paint)


def plough(kit):
    """The plate under the bumpers and the plough of flat sheets under that, with its mouth for the coupler."""
    A, F, I, O, C = (23.139, 0.893, 1.250), (23.150, 0.897, 0.667), (23.300, 0.462, 0.393), (23.163, 0.396, 1.1745), (23.440, 0.252, 0.0)
    M, R = (23.385, 0.455, 0.0), (22.838, 0.893, 1.455)
    for s in (-1, 1):
        m = lambda *ps: [np.array(p) * [1, 1, s] for p in ps]
        sheet(kit, m((23.15, 1.24, 0.49), (23.15, 0.897, 0.49), F, A, (23.139, 1.24, 1.250)), APRON)
        sheet(kit, m((23.139, 1.24, 1.250), A, R, (22.838, 1.24, 1.468)), APRON)
        sheet(kit, m(A, F, I), APRON.but(colour="#414a53"))
        sheet(kit, m(A, I, O), APRON)
        sheet(kit, m(I, M, C), APRON)
        sheet(kit, m(I, C, O), APRON)
        sheet(kit, m(O, R, A), APRON.but(grime=1))
        for z in (0.882, 1.169):
            lathe(kit, "body", (23.1505, 1.022, s * z), (1, 0, 0), [(0.013, 0), (0.012, 0.0008), (0, 0.0008)], GAP, 8)
    # The dark behind: a wall across, its floor, and the beam the coupler hangs under.
    grid(kit, "body", [[(22.845, y, z) for z in (-1.434, 1.434)] for y in (0.90, 1.41)], DARK, out=(1, 0, 0), whole=True)
    grid(kit, "body", [[(x, 0.90, z) for z in (-1.43, 1.43)] for x in (22.0, 22.845)], UNDER, out=(0, -1, 0), whole=True)
    box(kit, "body", 22.84, 23.14, 0.872, 0.900, -0.62, 0.62, APRON.but(grime=1), 0.006)
    box(kit, "body", 22.92, 23.02, 1.30, 1.37, -0.48, 0.48, IRON, 0.01)


class Upright(Surface):
    """What stands square across the line, over (-z, y)."""

    def __init__(self, x):
        self.x = x

    def base(self, u, v):
        u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float))
        return np.stack([np.full(u.shape, self.x), v, -u], -1)


HOOD = Paint("#3a4044", 0.5, 0.25, 0.35)


def coupler(kit):
    """The automatic coupler: cone and funnel in one plate, a lid with cut corners over it, a box of contacts on either side, its lever and hoses."""
    X, y = COUPLING_M, COUPLER_Y
    face = X
    iron, greased = Paint("#55534e", 0.42, 0.6, 0.35), Paint("#22201e", 0.25, 0.7, 0.3)
    rod(kit, "body", (22.6, y, 0), (face - 0.24, y, 0), 0.095, IRON, 16)
    rod(kit, "body", (23.05, y, 0), (23.40, y, 0), 0.14, IRON, 18, edge=0.02)
    ahead = lambda u, v, h: np.stack([h, v, -u], -1)
    hole = round_rect(0.105 - 0.096, y - 0.096, 0.105 + 0.096, y + 0.096, 9, 8)
    head = rounded([(-0.247, 0.908), (0.243, 0.908), (0.243, 1.240), (-0.247, 1.240)], 0.010, 2)
    plate(kit, "body", head, 0.22, lambda u, v, h: ahead(u, v, face - 0.22 + h), iron, holes=[hole], edge=0.008, back=True)
    Upright(face).panel(kit, "mark-plate", grown(head, -0.010), None, [grown(hole, 0.010)], h=0.0025, step=(1, 1))
    lathe(kit, "body", (face, y, -0.105), (-1, 0, 0), [(0.0, 0.19), (0.05, 0.185), (0.072, 0.12), (0.096, 0.0), (0.107, 0.0005)], greased, 22)
    box(kit, "body", face - 0.13, face - 0.03, y - 0.018, y + 0.022, -0.17, -0.04, iron, 0.006)
    lathe(kit, "body", (face - 0.004, y, 0.110), (1, 0, 0), [(0.098, 0), (0.096, 0.012), (0.090, 0.040), (0.076, 0.078), (0.056, 0.104), (0.034, 0.112), (0, 0.113)], Paint("#5a5650", 0.32, 0.75, 0.6), 24)
    box(kit, "body", face + 0.060, face + 0.128, y - 0.038, y + 0.034, 0.050, 0.118, greased.but(colour="#6b655d"), 0.010)
    for v in (1.172, 0.946):
        lathe(kit, "body", (face, v, 0.002), (1, 0, 0), [(0.026, 0), (0.026, 0.008), (0.016, 0.009), (0.014, 0.002), (0, 0.002)], Paint("#8c7650", 0.4, 0.6, 0.5), 14)
    # The boxes beside it, their fronts round, on two hinges each.
    for s in (-1, 1):
        a, b = 0.278, 0.408
        case = [(face - 0.34, a), (face - 0.055, a), (face - 0.030, a + 0.030), (face - 0.030, b - 0.030), (face - 0.055, b), (face - 0.34, b)]
        put = lambda u, v, h, s=s: np.stack([u, 0.938 + h, s * v], -1)
        plate(kit, "body", case, 0.268, put, HOOD, edge=0.006, back=True)
        for v in (0.975, 1.170):
            box(kit, "body", face - 0.10, face - 0.05, v - 0.018, v + 0.018, s * 0.240, s * 0.282, IRON, 0.004)
    box(kit, "body", face - 0.30, face - 0.02, 0.905, 0.930, 0.245, 0.395, iron, 0.004)
    lid = rounded([(face - 0.36, -0.44), (face - 0.09, -0.445), (face + 0.004, -0.33), (face + 0.004, 0.33), (face - 0.09, 0.445), (face - 0.36, 0.44)], 0.012, 2)
    put = lambda u, v, h: np.stack([u, 1.222 + h, v], -1)
    plate(kit, "body", lid, 0.026, put, HOOD.but(colour="#4a4c4a"), edge=0.004, back=True)
    for z in (-0.405, 0.405):
        lathe(kit, "body", (face - 0.12, 1.248, z), (0, 1, 0), [(0.011, 0), (0.009, 0.006), (0, 0.007)], IRON, 6)
    # The lever that lets go, hoses for air and cables, in loops.
    rod(kit, "body", (face + 0.03, 0.900, 0.0), (face + 0.21, 0.738, -0.215), 0.019, iron.but(rough=0.5), 10, 0.015)
    rod(kit, "body", (face - 0.02, 0.925, 0.02), (face + 0.04, 0.892, -0.012), 0.026, iron, 10)
    for path, r in (([(0.10, 0.90), (0.13, 0.76), (0.15, 0.60), (0.09, 0.51), (0.02, 0.54), (0.0, 0.68), (-0.02, 0.90)], 0.024), ([(-0.12, 0.90), (-0.13, 0.72), (-0.17, 0.56), (-0.24, 0.52), (-0.29, 0.62), (-0.30, 0.88)], 0.022),
                    ([(0.22, 0.92), (0.24, 0.72), (0.27, 0.56), (0.33, 0.55), (0.36, 0.68), (0.35, 0.90)], 0.024), ([(0.05, 0.90), (0.07, 0.66), (-0.02, 0.50), (-0.13, 0.50), (-0.20, 0.64), (-0.18, 0.90)], 0.020), ([(-0.22, 0.92), (-0.30, 0.74), (-0.40, 0.64), (-0.46, 0.72), (-0.45, 0.92)], 0.022)):
        n = len(path)
        tube(kit, "body", [(face - 0.20 - 0.42 * i / (n - 1), v, z) for i, (z, v) in enumerate(path)], r, RUBBER.but(colour="#29292a", grime=0.4), 6, 3)
        z, v = path[1]
        rod(kit, "body", (face - 0.20 - 0.42 / (n - 1), v - 0.02, z), (face - 0.20 - 0.42 / (n - 1), v + 0.05, z), r * 1.35, Paint("#6d6862", 0.6, 0.1, 0.8), 6)


def inside_cab(kit):
    """What is seen through the windscreen: the desk, the wall behind with its door, the seat and the blinds, in the colours that they have in cab.py."""
    wall, desk, dark, cloth = Paint("#434649", 0.7, 0, 0.1), Paint("#33322f", 0.45, 0, 0.1), Paint("#202224", 0.8, 0, 0.1), Paint("#2f7363", 0.95, 0, 0.1)
    back, floor, top = 20.62, 1.25, 3.42
    ahead = lambda y: PANE_AT[0] - PANE_LEAN * (y - PANE_AT[1]) - 0.045
    box(kit, "cab", back, back + 0.03, floor, top, -1.40, 1.40, wall.but(colour="#55585b"), 0.004)
    box(kit, "cab", back + 0.03, back + 0.045, floor, 3.2, -0.36, 0.36, wall.but(colour="#5f6265"), 0.004)
    box(kit, "cab", back + 0.045, back + 0.05, 2.35, 3.05, -0.2, 0.2, dark, 0)
    xs = np.array([21.60, 22.0, 22.4, 22.9])
    zs = np.interp(xs, [21.60, 22.0, 22.4, 22.9], [1.385, 1.33, 1.225, 1.165])
    over = [(back, 1.385), *((min(x, ahead(top)), z) for x, z in zip(xs, zs))]
    grid(kit, "cab", [[(x, top, s * z) for x, z in over] for s in (-1, 1)], wall.but(colour="#9d9a91"), out=(0, -1, 0), whole=True)
    for s in (-1, 1):
        view = round_rect(21.075, 2.522, 21.550, 3.266, 0.05, 3) if s < 0 else round_rect(21.174, 2.534, 21.485, 3.168, 0.05, 3)
        v, f = cut([(back, floor), (21.62, floor), (21.62, top), (back, top)], [view])
        for z, paint, way in ((1.385, wall, -s), (1.405, dark, s)):
            kit.add("cab", np.c_[v, np.full(len(v), s * z)], [tuple(t)[::way] for t in f], paint)
        for y0, y1 in ((floor, 2.30), (2.30, 2.50), (2.50, 2.90), (2.90, top)):
            q = [[(min(x, ahead(max(y, 2.503))), y, s * z) for x, z in zip(xs, zs)] for y in (y0, y1)]
            grid(kit, "cab", q, wall, out=(0, 0, -s), whole=True)
    grid(kit, "cab", [[(x, floor, z) for z in (-1.40, 1.40)] for x in (back, 22.4)], dark, out=(0, 1, 0), whole=True)
    grid(kit, "cab", [[(22.28, y, z) for z in (-1.30, 1.30)] for y in (floor, 2.12)], desk, out=(-1, 0, 0), whole=True)
    grid(kit, "cab", [[(x, y, z) for z in (-1.30, 1.30)] for x, y in ((22.28, 2.12), (22.62, 2.20), (22.70, 2.40), (22.93, 2.44))], desk, out=(0, 1, 0), crease=30, whole=True)
    box(kit, "cab", 22.50, 22.74, 2.20, 2.47, -0.98, -0.30, desk.but(colour="#2b2a29"), 0.03)
    box(kit, "cab", 21.35, 21.47, 1.95, 2.78, -0.83, -0.35, cloth, 0.05)
    box(kit, "cab", 21.40, 21.90, 1.92, 2.06, -0.83, -0.35, cloth, 0.05)
    for z0, z1, low in ((0.10, 1.115, 3.02), (-1.115, -0.10, 3.17)):
        grid(kit, "cab", [[(ahead(y) - 0.02, y, z) for z in (z0, z1)] for y in (low, 3.33)], Paint("#b3aa93", 0.9, 0, 0.1), out=(1, 0, 0), whole=True)
