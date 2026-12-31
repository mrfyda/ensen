"""The surfaces of the moulded cab: the yellow shell, the dark mask let into it, and the grey apron under both."""
import numpy as np

from lib.skin import Surface

from plan import HALF_M, SHELL, SECTION


def curve(table, v):
    """Values between the rows of a table by its first column, without corners."""
    x, y = np.asarray(table, float)[:, 0], np.asarray(table, float)[:, 1:]
    m = np.gradient(y, x, axis=0)
    v = np.clip(np.asarray(v, float), x[0], x[-1])
    i = np.clip(np.searchsorted(x, v) - 1, 0, len(x) - 2)
    h = (x[i + 1] - x[i])[..., None]
    t = (v - x[i])[..., None] / h
    return (1 + 2 * t) * (1 - t) ** 2 * y[i] + t * (1 - t) ** 2 * h * m[i] + t * t * (3 - 2 * t) * y[i + 1] + t * t * (t - 1) * h * m[i + 1]


def ease(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


# The mask's edge, off three pairs of pictures: as far as 3.2 the first column is its height, then it goes on round the corner to the middle of the brow; x, y, z.
EDGE = np.array([(1.6, 17.800, 1.6, .760), (1.65, 17.784, 1.65, .794), (1.7, 17.771, 1.7, .823), (1.8, 17.751, 1.8, .876), (1.9, 17.727, 1.9, .931), (1.98, 17.706, 1.98, .972), (2.1, 17.680, 2.1, 1.027), (2.2, 17.634, 2.2, 1.054), (2.35, 17.573, 2.35, 1.084),
                 (2.5, 17.503, 2.5, 1.106), (2.7, 17.405, 2.7, 1.133), (2.9, 17.303, 2.9, 1.159), (3.1, 17.202, 3.1, 1.185), (3.2, 17.148, 3.2, 1.195), (3.3, 17.087, 3.3, 1.197), (3.4, 17.030, 3.4, 1.171), (3.5, 16.985, 3.5, 1.085), (3.6, 16.985, 3.54, 1.0),
                 (3.7, 16.995, 3.566, .88), (3.85, 17.018, 3.583, .73), (4.0, 17.04, 3.591, .55), (4.2, 17.055, 3.596, .35), (4.55, 17.06, 3.597, 0.0)])
# The joint behind the shell, in the same way: over the shoulder and across the roof.
JOINT = np.array([(3.2, SHELL, 3.2, 1.553), (3.3, SHELL, 3.30, 1.542), (3.4, SHELL, 3.40, 1.525), (3.5, SHELL, 3.50, 1.499), (3.6, SHELL, 3.585, 1.467), (3.7, 16.477, 3.65, 1.426), (3.76, 16.484, 3.690, 1.380), (3.85, 16.50, 3.714, 1.26), (4.0, 16.52, 3.735, .97), (4.2, 16.54, 3.758, .62), (4.55, 16.55, 3.768, 0.0)])
# How the surface leaves the mask's edge (radians back from straight out), and how long it keeps to the way it has at either end (m, from the joint and from the edge): fitted to the outlines.
BEND = np.array([(2.0, .777, 1.462, .413), (2.25, .45, 1.05, .33), (2.7, .078, .572, .253), (3.2, .044, .25, .24), (3.55, .305, .339, .141), (3.9, .63, .15, .187), (4.55, .893, .207, .251)])
# Beside the lamps, and the bumper under them: a height, the front's x and where across it the bend begins, the joint's half-width; and the same three.
LAMPS = np.array([(1.45, 17.800, 0.75, HALF_M, 0.217, 1.478, 0.569), (1.52, 17.800, 0.75, HALF_M, 0.288, 1.476, 0.549), (1.6, 17.800, 0.76, HALF_M, 0.37, 1.474, 0.527), (1.65, 17.784, 0.794, HALF_M, 0.42, 1.473, 0.513), (1.7, 17.771, 0.823, HALF_M, 0.471, 1.471, 0.498), (1.8, 17.751, 0.876, HALF_M, 0.573, 1.468, 0.47), (1.9, 17.727, 0.931, HALF_M, 0.675, 1.465, 0.442), (1.98, 17.706, 0.972, HALF_M, 0.756, 1.463, 0.419), (2.05, 17.690, 1.005, HALF_M, 0.827, 1.461, 0.399)])
BUMPER = np.array([(0.90, 17.826, 1.10, 1.535, -.60, .30, .40), (0.93, 17.833, 1.10, 1.548, -.58, .33, .40), (1.1, 17.843, 1.10, 1.560, -.446, .551, .381), (1.35, 17.845, 1.10, HALF_M, -.296, .812, .383), (1.52, 17.845, 1.10, HALF_M, -.296, .812, .383)])
APRON = np.array([(0.27, 17.60, .86, 1.20, 0, .28, .33), (0.31, 17.655, .92, 1.34, -.05, .30, .35), (0.36, 17.700, .98, 1.41, -.12, .32, .37), (0.45, 17.745, 1.03, 1.475, -.25, .33, .38), (0.58, 17.785, 1.07, 1.510, -.38, .34, .39), (0.72, 17.807, 1.09, 1.530, -.47, .34, .40), (0.88, 17.815, 1.10, 1.535, -.57, .32, .40)])
BROW_Y = 1.998                                              # the sharp fold over the lamps
N = 40


def _bezier(p0, p1, p2, p3, n):
    t = np.linspace(0, 1, n)[None, :, None]
    p0, p1, p2, p3 = (p[:, None] for p in (p0, p1, p2, p3))
    return (1 - t) ** 3 * p0 + 3 * t * (1 - t) ** 2 * p1 + 3 * t * t * (1 - t) * p2 + t ** 3 * p3


def _plan(table, v):
    """Level sections: across the front from 0.6 m off the middle, round the corner and back along the side to the joint."""
    x, z, half, turn, back, out = curve(table, v).T
    a, b, o = np.stack([x, v, z], -1), np.stack([np.full_like(x, SHELL), v, half], -1), np.zeros_like(x)
    bend = _bezier(a, a + np.stack([-np.sin(turn) * out, o, np.cos(turn) * out], -1), b + np.stack([back, o, o], -1), b, N)
    start = a.copy()
    start[:, 2] = 0.6
    return np.concatenate([start[:, None], bend], 1)


def _brow(v):
    """The strips from the mask's edge back to the joint."""
    a, turn_ = curve(EDGE, v), curve(BEND, v)
    b = np.where((v < 3.2)[:, None], np.stack([np.full_like(v, SHELL), v, np.interp(v, SECTION[:, 0], SECTION[:, 1])], -1), curve(JOINT, v))
    turn, back, out = turn_.T
    e = 0.01
    way = curve(EDGE, v + e)[:, 1:] - curve(EDGE, v - e)[:, 1:]
    way = np.where((v > 4.54)[:, None], [0.0, -1.0], way) / np.maximum(np.linalg.norm(way, axis=1, keepdims=True), 1e-9) if len(v) else way
    off = np.stack([-way[:, 1], way[:, 0]], -1)
    w = np.clip((v - 3.0) / 0.3, 0, 1)[:, None]
    off = off * w + np.array([[0, 1.0]]) * (1 - w)
    off /= np.linalg.norm(off, axis=1, keepdims=True)
    o = np.zeros_like(turn)
    return _bezier(a, a + np.concatenate([-np.sin(turn)[:, None], np.cos(turn)[:, None] * off], 1) * out[:, None], b + np.stack([back, o, o], -1), b, N)


def _at(line, share):
    """Points so far along lines, each a share of its length."""
    long = np.concatenate([np.zeros((len(line), 1)), np.cumsum(np.linalg.norm(np.diff(line, axis=1), axis=2), 1)], 1)
    s = share * long[:, -1]
    i = np.clip((long <= s[:, None]).sum(1) - 1, 0, line.shape[1] - 2)
    r = np.arange(len(line))
    t = ((s - long[r, i]) / np.maximum(long[r, i + 1] - long[r, i], 1e-9))[:, None]
    # Between the corners of the line its own curve, or the light on it would have facets.
    a, b, before, after = line[r, i], line[r, i + 1], line[r, np.maximum(i - 1, 0)], line[r, np.minimum(i + 2, line.shape[1] - 1)]
    h = (long[r, i + 1] - long[r, i])[:, None]
    ma = (b - before) / np.maximum(long[r, i + 1] - long[r, np.maximum(i - 1, 0)], 1e-9)[:, None]
    mb = (after - a) / np.maximum(long[r, np.minimum(i + 2, line.shape[1] - 1)] - long[r, i], 1e-9)[:, None]
    return (1 + 2 * t) * (1 - t) ** 2 * a + t * (1 - t) ** 2 * h * ma + t * t * (3 - 2 * t) * b + t * t * (t - 1) * h * mb


REACH = 1.9                                                 # what `u` counts to at the joint, near enough metres


class Shell(Surface):
    """The yellow, over (u, v): u runs from the mask, or below it from 0.6 m off the middle, back to the joint at `REACH`; v is the height, and over 3.2 goes on along the mask's edge."""
    round = True

    def __init__(self, side):
        self.side, self.turn = side, -side

    def base(self, u, v):
        u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float))
        shape, u, v = u.shape, u.ravel(), np.clip(v.ravel(), 0.9, 4.55)
        share = np.clip(u / REACH, 0, 1)
        out = np.zeros((len(u), 3))
        high = v > BROW_Y - 0.012
        if high.any():
            w = v[high]
            out[high] = _at(_brow(np.maximum(w, 1.98)), share[high])
        low = v < BROW_Y
        if low.any():
            w = v[low]
            p = _at(_front(w), share[low])
            if high.any():
                k = ease((w - BROW_Y + 0.012) / 0.012)[:, None]
                q = _at(_brow(np.maximum(w, 1.98)), share[low])
                p = p * (1 - k) + q * k
            out[low] = p
        lip = 0.011 * np.where(v > BROW_Y, np.exp(-np.maximum(v - BROW_Y, 0) / 0.06), 0) * ease((v - BROW_Y + 0.012) / 0.012) * ease((out[:, 0] - 16.75) / 0.45) * ease((share - 0.04) / 0.1)
        out[:, 2] += lip
        out[:, 0] += lip * ease((out[:, 0] - 17.45) / 0.1)
        # Under 0.6 m off the middle there is only the strip between mask and coupler.
        out[:, 2] += np.where((v < 1.6) & (u < 0), u, 0)
        out[:, 2] *= self.side
        return out.reshape(*shape, 3)


def _front(v):
    """Lamps' level over the bumper, with the shelf between them that stands out less towards the middle."""
    lamps, bumper = _plan(LAMPS, np.clip(v, 1.45, 2.05)), _plan(BUMPER, np.clip(v, 0.9, 1.52))
    lamps[..., 1] = bumper[..., 1] = v[:, None]
    k = 1 - ease((v - 1.380) / 0.100)
    line = lamps * (1 - k)[:, None, None] + bumper * k[:, None, None]
    line[:, 0, 2] += (line[:, 1, 2] - 0.6) * ease((v - 1.50) / 0.12)     # higher up it begins at the mask's edge
    return line


class Apron(Surface):
    """The grey under the shell, over the same; its foot tucks in."""
    round = True

    def __init__(self, side):
        self.side, self.turn = side, -side

    def base(self, u, v):
        u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float))
        shape, u, v = u.shape, u.ravel(), np.clip(v.ravel(), 0.27, 0.9)
        out = _at(_plan(APRON, v), np.clip(u / REACH, 0, 1))
        out[:, 2] += np.minimum(u, 0)
        out[:, 2] *= self.side
        return out.reshape(*shape, 3)


# ── The mask ──
FLAT = np.array([(1.80, 17.850), (1.90, 17.775), (1.989, 17.707), (2.06, 17.653), (2.147, 17.590), (2.25, 17.525), (2.287, 17.505), (2.5, 17.410), (2.8, 17.274), (3.11, 17.131), (3.215, 17.082), (3.30, 17.045), (3.60, 16.915)])
CHIN = np.array([(1.50, 17.817), (1.60, 17.824), (1.70, 17.824), (1.80, 17.810), (1.90, 17.790), (2.00, 17.763), (2.15, 17.712)])
FRAME = ((3.225, 1.177), (2.287, 1.045))                     # the windscreen's trim: height and half-width at its head and foot


def edge_z(y):
    """The mask's half-width at a height."""
    y = np.asarray(y, float)
    side = curve(EDGE[:17, [0, 3]], np.clip(y, 1.6, 3.5))[..., 0]
    return np.where(y < 1.6, np.interp(y, [1.518, 1.525, 1.535, 1.553, 1.575, 1.6], [0.0, 0.48, 0.62, 0.70, 0.737, 0.760]), np.where(y > 3.5, np.interp(y, [3.5, 3.54, 3.566, 3.583, 3.591, 3.597], [1.085, 1.0, .88, .73, .55, 0.0]), side))


class Mask(Surface):
    """Over (-z, y), as one stands before it: a flat windscreen and a hollow under it that runs out to its edges, over a chin that bends back to the sides."""
    round = True

    def __init__(self, back=0.0, flat=False):
        self.back, self.flat = back, flat

    def base(self, u, v):
        u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float))
        z = np.abs(u)
        x = curve(FLAT, v)[..., 0]
        if not self.flat:
            rim = curve(EDGE[:17, [0, 1]], np.clip(v, 1.6, 3.5))[..., 0] - 0.012
            wide = 0.02 + 0.17 * ease((2.27 - v) / 0.2)
            t = np.clip((z - edge_z(v) + wide) / wide, 0, 1.02)
            x = x + np.maximum(rim - x, 0) * t * t * (v > 1.9)
            chin = curve(CHIN, v)[..., 0] - 0.105 * z * z * ease((v - 1.45) / 0.35)
            k = 0.010                                       # how soft the fold between the two is
            d = np.clip((x - chin) / k / 4 + 0.5, 0, 1)
            x = np.where(v < 2.27, x + (chin - x) * d - 2 * k * d * (1 - d), x)
            # The brow rolls forward over the sign.
            top = ease((v - 3.45) / 0.10)
            x = x * (1 - top) + (np.interp(z, [0, .55, .73, .88, 1.0, 1.085, 1.2], [17.05, 17.03, 17.008, 16.985, 16.973, 16.973, 16.975])) * top
        return np.stack([x - self.back, v, -u], -1)
