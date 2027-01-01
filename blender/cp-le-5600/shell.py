"""The cab's surface. It is flat planes, a little bowed on the front, whose edges are rounded: a small round where the front folds, a wide one at its
corners and its brow. `outside(p)` is how far a point is from all of that, and the three charts below ask it where the surface is."""
import numpy as np

from lib.skin import Surface

from plan import DRAWN_FROM, LIP, SHOULDER, drawn, half

FOLD = (1.990, 9.880)                                       # where the front's two planes meet, at the middle
LEAN = (0.240, 0.460)                                       # how much they go forward up to there, and back from it, for every metre up
BOW = 0.072                                                 # how much the front falls back for every square metre from its middle
# The roof's crown: x, height; it falls by `ARCH` times the square of how far one is from the middle.
CROWN = np.array([(6.9, 4.130), (7.33, 4.078), (7.84, 4.012), (8.28, 3.975), (8.70, 3.955), (9.1, 3.950), (9.6, 3.945)])
ARCH = 0.085
CORNER = ((1.4, 0.200), (2.0, 0.198), (2.6, 0.245), (3.1, 0.270), (3.8, 0.247))      # how round the front's corners are at a height
END = 7.270                                                # the hood's rear, which falls to the deck from here
NOTCH = (7.850, 0.560)                                      # cut out of it for the folded pantograph: from its rear to here, and half as wide


def _round(a, b, r):
    """Inside both, with the edge between them round."""
    u, v = a + r, b + r
    return np.hypot(np.maximum(u, 0), np.maximum(v, 0)) + np.minimum(np.maximum(u, v), 0) - r


def outside(x, y, z):
    z, lean = np.abs(z), np.maximum(y, LIP) - FOLD[0]       # under the lip the cab is as far ahead as at it
    bow = BOW * z * z
    low, high = (x - (FOLD[1] + LEAN[0] * lean - bow)) / np.hypot(1, LEAN[0]), (x - (FOLD[1] - LEAN[1] * lean - bow)) / np.hypot(1, LEAN[1])
    front = _round(low, high, 0.035)
    a, b = (half(0) - half(1.478)) / 1.478, (half(1.478) - half(SHOULDER)) / (SHOULDER - 1.478)
    wall = (z - (half(1.478) - np.where(y > 1.478, b, a) * (y - 1.478) - drawn(x)))
    steep = (half(SHOULDER) - half(3.8)) / (3.8 - SHOULDER)
    slope = (z - (half(SHOULDER) - steep * (y - SHOULDER) - drawn(x))) / np.hypot(1, steep)
    top = y - (np.interp(x, *CROWN.T) - ARCH * z * z)
    return _round(_round(_round(wall, slope, 0.02), top, 0.10), front, np.interp(y, *zip(*CORNER)))


def _root(f, lo, hi, n=44):
    """Where f, which rises, goes through nought."""
    lo, hi = np.broadcast_arrays(np.asarray(lo, float), np.asarray(hi, float))
    lo, hi = lo.copy(), hi.copy()
    for _ in range(n):
        mid = (lo + hi) / 2
        under = f(mid) < 0
        lo, hi = np.where(under, mid, lo), np.where(under, hi, mid)
    return (lo + hi) / 2


def normal_at(p, e=2e-4):
    x, y, z = np.moveaxis(np.asarray(p, float), -1, 0)
    n = np.stack([outside(x + e, y, z) - outside(x - e, y, z), outside(x, y + e, z) - outside(x, y - e, z), outside(x, y, z + e) - outside(x, y, z - e)], -1)
    return n / np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-12)


class _Chart(Surface):
    round = True

    def normal(self, u, v):
        return normal_at(self.base(u, v))


class Front(_Chart):
    """Over (-z, y), as one stands before it."""

    def base(self, u, v):
        u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float))
        return np.stack([_root(lambda x: outside(x, v, u), np.full(u.shape, 7.6), 10.4), v, -u], -1)


class Cheek(_Chart):
    """One side of the cab with the slope of its shoulder, over (x, y)."""

    def __init__(self, side):
        self.side = self.turn = side

    def base(self, u, v):
        u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float))
        return np.stack([u, v, self.side * _root(lambda z: outside(u, v, z), np.full(u.shape, 0.2), 1.7)], -1)


class Hood(_Chart):
    """The roof over (x, -z), seen from above with the front to the right."""

    def base(self, u, v):
        u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float))
        return np.stack([u, _root(lambda y: outside(u, y, v), np.full(u.shape, 2.4), 4.3), -v], -1)


# The charts meet where the surface looks as much one way as the other; the roof is asked for a little less.
UPWARDS = 0.7


def seams(steps=21):
    """Where the front meets the sides, where it meets the roof, and where that meets the sides, as points; from the lip up, from the middle out, and back."""
    front, hood = Front(), Hood()
    # Out from the middle at each height, until the surface looks sideways as much as ahead.
    def turn(y):
        y = np.asarray(y, float)
        def over(z):
            n = normal_at(front.base(-z, y))
            return n[..., 2] - n[..., 0]
        return _root(over, np.full(y.shape, 0.7), 1.5)
    def brow(z):
        z = np.asarray(z, float)
        def over(y):
            n = normal_at(front.base(-z, y))
            return UPWARDS * n[..., 1] - n[..., 0]
        return _root(over, np.full(z.shape, 3.0), 4.0)
    # Both at once where the three meet.
    lo, hi = 3.3, 3.9
    for _ in range(40):
        y = (lo + hi) / 2
        lo, hi = (y, hi) if brow(turn(y)) > y else (lo, y)
    top = (lo + hi) / 2
    ys = np.r_[np.linspace(LIP, 1.93, 3), np.linspace(1.950, 2.040, 6), np.linspace(2.09, top, steps - 9)]
    a = front.base(-turn(ys), ys)
    zs = np.linspace(0, a[-1, 2], 9)
    yb = brow(zs[:-1])
    b = np.vstack([front.base(-zs[:-1], yb), a[-1:]])
    def shoulder(x):
        x = np.asarray(x, float)
        def over(z):
            n = normal_at(hood.base(x, -z))
            return n[..., 2] - UPWARDS * n[..., 1]
        return _root(over, np.full(x.shape, 0.6), 1.3)
    xs = np.r_[a[-1, 0], np.linspace(a[-1, 0] - 0.06, 8.5, 5), np.linspace(8.2, END, 4)]
    c = np.vstack([a[-1:], hood.base(xs[1:], -shoulder(xs[1:]))])
    return a, b, c


def lip_x(z):
    """How far ahead the front's foot is."""
    return Front().base(-np.asarray(z, float), np.full(np.shape(z), LIP))[..., 0]


assert DRAWN_FROM < END
