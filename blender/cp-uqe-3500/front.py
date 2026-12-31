"""The moulded front of a motor car: a middle panel, a cheek on either side that ends in an ear over the brow, and the roof that swells up behind it."""
import math

import numpy as np

from lib.kit import box, grid, grown, lathe, rod, round_rect, tube
from lib.skin import Surface

from plan import *  # noqa: F403

SEAM = 1.13                                                # from the middle to either seam
BROW = 3.72
# Metres behind the coupler face at the seams, measured on [3]; and how far the middle stands ahead of that.
PROFILE = [(0.60, 0.40), (0.625, 0.352), (0.66, 0.318), (0.71, 0.294), (0.78, 0.280), (0.9, 0.272), (1.2, 0.270), (1.6, 0.281), (1.9, 0.304), (2.1, 0.330), (2.3, 0.362), (2.6, 0.424), (2.9, 0.506), (3.2, 0.612), (3.4, 0.698), (3.6, 0.800), (3.75, 0.888), (3.95, 1.02), (4.1, 1.13)]
BOW = [(0.6, 0.03), (1.9, 0.04), (2.4, 0.05), (3.2, 0.085), (3.8, 0.10)]
LAMP_Y, LAMP_Z = 1.70, 0.695
SCREEN = (-1.085, 2.305, 1.085, 3.185)
MIRROR_OUT = 38                                            # how far the mirrors turn (degrees): from ahead 0.32 m of their 0.45 is seen, on 3529 at Oriente


def _smooth(table):
    """A curve through a table, without corners."""
    x, y = np.array(table).T
    m = np.gradient(y, x)
    def at(v):
        v = np.clip(np.asarray(v, float), x[0], x[-1])
        i = np.clip(np.searchsorted(x, v) - 1, 0, len(x) - 2)
        h = x[i + 1] - x[i]
        t = (v - x[i]) / h
        return (1 + 2 * t) * (1 - t) ** 2 * y[i] + t * (1 - t) ** 2 * h * m[i] + t * t * (3 - 2 * t) * y[i + 1] + t * t * (t - 1) * h * m[i + 1]
    return at


back_at, bow_at = _smooth(PROFILE), _smooth(BOW)
seam_x = lambda y: MOTOR_M - back_at(y)


class Middle(Surface):
    """The front between its seams, over (-z, y): as one stands before it."""
    round = True

    def base(self, u, v):
        return np.stack([seam_x(v) + bow_at(v) * (1 - np.clip(np.abs(u) / SEAM, 0, 1.2) ** 2), v, -u], -1)


class Cheek(Surface):
    """From the seam of the front round to the side, over metres forward of the rear seam and height."""
    round = True

    def __init__(self, side):
        self.side = self.turn = side

    def _curve(self, v):
        """Its plan at each height, from the rear seam forward."""
        front, back, out = seam_x(v) + 0.012, ear_back(v), half(v)
        low = np.clip((0.80 - v) / 0.2, 0, 1) ** 2 * 0.05       # it tucks in at the foot
        out = out - low * 0.6
        d, wide = front - back, np.maximum(out - SEAM, 0.004)
        c = [(back, out), (back + d * 0.62, out - wide * 0.10), (front - np.minimum(0.03, d * 0.2), SEAM + wide * 0.56), (front, np.full_like(front, SEAM + 0.008))]
        t = np.linspace(0, 1, 49)
        w = [(1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t ** 3]
        x, z = (sum(w[k] * c[k][i][..., None] for k in range(4)) for i in (0, 1))
        long = np.concatenate([np.zeros(x.shape[:-1] + (1,)), np.cumsum(np.hypot(np.diff(x), np.diff(z)), -1)], -1)
        return x, z, long

    def length(self, v):
        return self._curve(np.atleast_1d(np.asarray(v, float)))[2][..., -1]

    def base(self, u, v):
        u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float))
        x, z, long = (a.reshape(-1, 49) for a in self._curve(v))
        s = np.clip(u.reshape(-1), -0.01, None)
        i = np.clip((long < s[:, None]).sum(1) - 1, 0, 47)
        r = np.arange(len(s))
        t = (s - long[r, i]) / np.maximum(long[r, i + 1] - long[r, i], 1e-9)
        px, pz = x[r, i] + (x[r, i + 1] - x[r, i]) * t, z[r, i] + (z[r, i + 1] - z[r, i]) * t
        return np.stack([px.reshape(u.shape), v, self.side * pz.reshape(u.shape)], -1)


def fairing(kit):
    """The brow over the number panel, and the roof rising from it to its full arch."""
    mid = Middle()
    arch = lambda z: FLAT + (ROOF_M - FLAT) * np.maximum(1 - (np.abs(z) / HALF_M) ** 2, 0) ** (1 / 2.2)
    zs = np.sin(np.linspace(-np.pi / 2, np.pi / 2, 45)) * (SEAM + 0.004)
    k = np.abs(zs) / SEAM
    front = mid.base(-zs, np.full_like(zs, BROW))[:, 0] + 0.058 * (1 - k ** 2.4)
    # From under the brow round its lip: metres ahead of `front`, and above the brow's foot. At its ends it turns back into the ears.
    lip = [(-0.10, 0.012), (0.0, 0.0), (0.008, 0.004), (0.012, 0.014), (0.013, 0.035), (0.009, 0.065), (0.0, 0.092), (-0.018, 0.112)]
    turn = np.clip((k - 0.80) / 0.20, 0, 1)
    turn = turn * turn * (3 - 2 * turn)
    rows = []
    for i, (dx, dy) in enumerate(lip):
        y = BROW - 0.004 + dy * (1 + 0.80 * k ** 3)
        rows.append(np.c_[front + dx + (seam_x(y) + 0.011 - front - dx) * turn * (i > 0), y, zs])
    ear = float(ear_back(EAR))
    top, join = rows[-1], np.full_like(zs, MOTOR_M - 2.15)
    for x in np.linspace(0, 1, 26)[1:] ** 1.25:
        x = top[:, 0] + (join - top[:, 0]) * x
        # In the middle it swells at once and is up within 0.8 m; its shoulders stay low at first, which leaves a hollow on either side.
        ahead = (top[:, 0] - x)
        fast, slow = 1 - (1 - np.clip(ahead / 0.80, 0, 1)) ** 2.2, np.clip(ahead / (1.25 - 0.45 * k ** 6), 0, 1)
        slow = (slow * slow * (3 - 2 * slow)) ** 0.9
        w = np.clip((k - 0.42) / 0.55, 0, 1)
        g = fast + (slow - fast) * w * w * (3 - 2 * w)
        y = top[:, 1] + (arch(zs) - top[:, 1]) * g
        edge = np.clip((k - 0.93) / 0.07, 0, 1) * (x < ear + 0.03)     # never lower than the side it meets
        rows.append(np.c_[x, y + np.maximum(DECK + 0.003 - y, 0) * edge, zs])
    # Its edges go on under the ears and the sides behind them.
    for i, row in enumerate(rows):
        x, y = row[[0, -1], 0], row[[0, -1], 1]
        low = np.minimum(y, np.where(x > ear, EAR, DECK)) - 0.03
        wide = np.where(x > ear, SEAM + 0.02, half(low) - 0.006)
        behind = np.where(x > ear - 0.01, 0.03, 0.0)
        # First to the very edge of what it meets, then down behind it.
        out = np.clip((float(seam_x(EAR)) - x) / (float(seam_x(EAR)) - ear), 0, 1)
        meets = np.c_[x, np.where(x > ear, np.minimum(y, EAR + 0.002), DECK + 0.002), np.array([-1, 1]) * np.where(x > ear, SEAM + 0.008 + (float(half(EAR)) - SEAM - 0.008) * out, float(half(DECK)))]
        tuck = np.c_[x - behind, low, np.array([-1, 1]) * wide]
        rows[i] = np.vstack([tuck[:1], meets[:1], row, meets[1:], tuck[1:]])
    grid(kit, "body", np.array(rows)[:, ::-1], ROOF, crease=40, whole=True)
    return join, zs


def front(kit):
    mid = Middle()
    holes = []

    # ── The middle: red below a white smile, a grey mask above ──
    def curve(sag, n=28):
        t = np.linspace(-1, 1, n)
        return np.c_[t * 1.2, 2.095 - sag * (1 - np.abs(t) ** 2.2)]
    mask = np.vstack([curve(0.065), [(1.2, 4.2), (-1.2, 4.2)]])
    smile = np.vstack([curve(0.205), curve(0.065)[::-1]])
    foot = [(0.79 - 0.10 * math.cos(a), 0.712 - 0.10 * math.sin(a)) for a in np.linspace(np.pi / 2, 0, 7)]    # the legs beside it end round
    half_ = [*foot, (0.69, 1.40), (0.66, 1.475), (0.585, 1.505)]
    rim = np.array([*half_, *((-u, v) for u, v in half_[::-1])])
    holes.append(np.vstack([[(0.79, 0.5)], rim, [(-0.79, 0.5)]]))
    lips = [(-0.082, -0.16), (-0.075, -0.075), (-0.055, -0.036), (-0.030, -0.014), (-0.012, -0.004), (0, 0)]
    # Round the corners of the legs the lip goes straight back, or it would hang below them.
    mid.sweep(kit, "body", rim, lips, RED, closed=False, crease=60, fade=lambda p: np.clip((p[:, 1] - 0.612) / 0.10, 0, 1) ** 0.5)
    kit_rim = round_rect(-1.105, 2.285, 1.105, 3.205, 0.055)
    holes.append(grown(kit_rim, 0.014))
    for s in (-1, 1):
        holes.append(lamps(kit, mid, s))
    holes.append(display(kit, mid))
    for u0, u1 in ((-1.108, -0.905), (0.905, 1.108)):
        holes.append(mid.slot(kit, "body", u0, 3.238, u1, 3.245, GAP))
    edge = 1.106
    outline = [(-edge, 0.612), (edge, 0.612), (edge, BROW + 0.004), (-edge, BROW + 0.004)]
    mid.panel(kit, "body", outline, RED, holes, [(mask, MASK), (smile, WHITE)], step=(0.10, 0.07), levels=[y for y, _ in PROFILE])
    # The rubber in the seams, wide below the smile and thin above.
    for s in (-1, 1):
        ys = np.array([0.612, 0.64, 0.68, 0.74, *np.arange(0.85, BROW, 0.1), BROW + 0.002])
        for a, wide in ((0.5, 0.024), (2.1, 0.015)):
            y = np.r_[ys[ys < 2.1], 2.11] if a < 1 else np.r_[2.1, ys[ys > 2.11]]
            path = np.c_[np.full_like(y, s * (edge + 0.012)), y]
            mid.sweep(kit, "body", path, [(-0.034, -0.012), (-wide / 2 - 0.001, -0.012), (-wide / 2, 0.002), (wide / 2, 0.002), (0.013, -0.02), (0.034, -0.024)], RUBBER, closed=False)

    # ── The windscreen: its rubber, the black border baked into its edge, the clear pane ──
    mid.sweep(kit, "body", kit_rim, [(-0.004, -0.02), (-0.003, 0.0), (0.004, 0.006), (0.014, 0.006), (0.019, 0.0), (0.019, -0.01)], RUBBER)
    pane, clear = grown(kit_rim, -0.002), round_rect(-1.045, 2.355, 1.045, 3.125, 0.075)
    ink = Paint("#060708", 0.06, 0, 0.12)
    mid.panel(kit, "body", pane, ink, [clear], h=-0.004, step=(0.12, 0.09))
    mid.panel(kit, "screen", clear, None, h=-0.004, step=(0.12, 0.09))
    wipers(kit, mid)

    for side in (1, -1):
        cheek(kit, side)
    # Where the game writes: CP's mark, the Unit's number, and what the sign says.
    for name, (x0, y0, x1, y1), h in (("logo", (-1.03, 3.465, -0.57, 3.690), 0.0025), ("number", (0.45, 3.465, 1.05, 3.690), 0.0025), ("sign", (-0.81, 3.254, 0.81, 3.420), -0.008)):
        mid.panel(kit, f"mark-{name}", round_rect(x0, y0, x1, y1, 0), None, h=h, step=(0.12, 0.09))
    return fairing(kit)


def lamps(kit, mid, s):
    """Headlamp, tail lamp and marker in one hollow, behind a bolted frame. The lenses that light are meshes of their own."""
    c = s * LAMP_Z
    outer, inner = round_rect(c - 0.365, LAMP_Y - 0.168, c + 0.365, LAMP_Y + 0.168, 0.085, 6), round_rect(c - 0.312, LAMP_Y - 0.118, c + 0.312, LAMP_Y + 0.118, 0.06, 6)
    mid.sweep(kit, "body", inner, [(0, -0.055), (0, 0.006), (0.003, 0.009), (0.048, 0.009), (0.0525, 0.005), (0.0525, -0.004)], MASK.but(rough=0.45))
    mid.panel(kit, "body", grown(inner, 0.004), Paint("#1b1d1f", 0.5, 0.2, 0.2), h=-0.05, step=(0.2, 0.2))
    for x in (c - 0.24, c - 0.08, c + 0.08, c + 0.24):
        for y in (LAMP_Y - 0.143, LAMP_Y + 0.143):
            lathe(kit, "body", mid.at(x, y, 0.009), mid.normal(x, y), [(0.0055, 0), (0.0055, 0.0015), (0, 0.002)], MASK.but(colour="#3c4144", rough=0.5), 6)
    # From the outside in: headlamp, tail lamp, marker.
    for off, r, name in ((0.202, 0.092, "head"), (0.0, 0.08, "tail"), (-0.188, 0.08, "marker")):
        u = c + s * off
        # A lamp looks straight ahead, whatever the slope of the front.
        o, a = mid.at(u, LAMP_Y, -0.05), np.array([1.0, 0, 0])
        lathe(kit, "body", o, a, [(r + 0.014, 0), (r + 0.014, 0.034), (r + 0.010, 0.040), (r + 0.003, 0.040), (r - 0.002, 0.030), (r - 0.006, 0.012)], STEEL.but(rough=0.16, grime=0.15), 32)
        lens = [(r - 0.004, 0.018), (r * 0.85, 0.025), (r * 0.55, 0.031), (r * 0.25, 0.034), (0, 0.035)]
        lathe(kit, "body" if name == "marker" else f"lens-{name}-{'left' if s > 0 else 'right'}", o, a, lens, {"head": Paint("#b9bdbf", 0.08, 0.6, 0.1), "tail": Paint("#6a0d10", 0.12, 0, 0.1), "marker": Paint("#8f979b", 0.1, 0.5, 0.1)}[name], 28)
        if name == "head":
            lathe(kit, "body", o + a * 0.030, a, [(0.020, 0), (0.020, 0.008), (0.014, 0.012), (0, 0.012)], STEEL, 12)
    return grown(inner, 0.047)                             # not `outer`, whose corners are rounder than the ring round this


def display(kit, mid):
    """The destination sign behind its own pane."""
    outer, inner = round_rect(-0.865, 3.222, 0.865, 3.452, 0.012), round_rect(-0.822, 3.252, 0.822, 3.422, 0.01)
    mid.sweep(kit, "body", inner, [(0, -0.03), (0, 0.004), (0.004, 0.008), (0.026, 0.008), (0.0295, 0.004), (0.0295, -0.004)], Paint("#33383b", 0.4, 0.2, 0.3))
    mid.sweep(kit, "body", outer, [(-0.028, -0.003), (0.002, -0.003), (0.014, -0.006)], GAP)
    mid.panel(kit, "body", grown(inner, 0.003), Paint("#0a0b0c", 0.07, 0, 0.12), h=-0.012, step=(0.1, 0.1))
    return grown(outer, 0.003)


def wipers(kit, mid):
    black = Paint("#141516", 0.45, 0.2, 0.3)
    for u in (0.70, -0.125):
        # Pivot, arm and a blade in its spring frame, parked along the foot of the screen.
        foot, tip = (u, 2.222), (u - 0.40, 2.362)
        lathe(kit, "body", mid.at(*foot), mid.normal(*foot), [(0.032, 0), (0.032, 0.012), (0.022, 0.03), (0.016, 0.045), (0, 0.047)], black, 14)
        at = lambda t, h: mid.at(foot[0] + (tip[0] - foot[0]) * t, foot[1] + (tip[1] - foot[1]) * t, h)
        tube(kit, "body", [at(-0.12, 0.04), at(0, 0.044), at(0.3, 0.05), at(0.6, 0.048), at(1, 0.032)], 0.0085, black, 6, 3)
        tube(kit, "body", [at(0.05, 0.03), at(0.45, 0.062), at(0.62, 0.050)], 0.004, STEEL, 6, 3)
        blade = lambda t, y, h: mid.at(tip[0] + t, tip[1] + y + 0.022 * t, h)
        tube(kit, "body", [blade(t, 0, 0.010) for t in np.linspace(-0.34, 0.34, 8)], 0.0065, RUBBER, 6, 0)
        tube(kit, "body", [blade(-0.27, 0.002, 0.014), blade(-0.14, 0.004, 0.026), blade(0, 0.004, 0.032), blade(0.14, 0.004, 0.026), blade(0.27, 0.002, 0.014)], 0.005, black, 6, 3)
        # The washer's loop of hose beside the pivot.
        tube(kit, "body", [mid.at(u + 0.02 + 0.045 * math.sin(a), 2.285 - 0.045 * math.cos(a), 0.03) for a in np.linspace(0, 6, 9)], 0.0035, RUBBER, 5, 2)


def mirror(kit, side):
    """The mirror's lid, CP's arrow on it pointing back along the train; before a platform it stands out, turned about its front edge (3529 at Vila Nova da Rainha and Oriente).
    Returns the hole it leaves. ASSUMED: the hollow behind it, and what its back is like."""
    skin, back, name = Cheek(side), Cheek(side), f"mirror-{'right' if side > 0 else 'left'}"
    back.turn = -side
    m0, m1, n0, n1 = 0.05, 0.50, 2.415, 2.885
    lid, thick = round_rect(m0, n0, m1, n1, 0.012), 0.016
    arrow = np.array([(m0 + 0.035, (n0 + n1) / 2), (m1 - 0.012, n0 + 0.018), (m1 - 0.012, n1 - 0.018)])
    skin.panel(kit, name, grown(lid, -0.005), RED, zones=[(arrow, WHITE)], step=(0.075, 0.12))
    skin.sweep(kit, name, lid, [(-0.005, 0), (-0.005, -thick)], RED)
    back.panel(kit, name, grown(lid, -0.005), MASK, h=thick, step=(0.075, 0.12))
    back.panel(kit, name, round_rect(m0 + 0.03, n0 + 0.03, m1 - 0.05, n1 - 0.03, 0.03), Paint("#c9cdd0", 0.04, 1.0, 0.1), h=thick + 0.002, step=(0.075, 0.12))
    x, _, z = skin.at(m1, (n0 + n1) / 2, -thick / 2)
    kit.hinges[name] = dict(x=float(x), z=float(z), inDeg=0, outDeg=side * MIRROR_OUT)
    hole = grown(lid, 0.005)
    skin.sweep(kit, "body", lid, [(0.005, -0.05), (0.005, 0)], GAP)
    skin.panel(kit, "body", hole, GAP, h=-0.05, step=(0.15, 0.24))
    return hole


def cheek(kit, side):
    skin = Cheek(side)
    holes, s = [], side                                    # near its rear seam it is almost straight, so that metres along it are metres ahead
    # Two round hollows low down, each with a socket in it.
    for x, r in ((25.985, 0.115), (25.755, 0.085)):
        c = x - SEAM_BACK
        ring = round_rect(c - r, 1.0 - r, c + r, 1.0 + r, r, 7)
        holes.append(ring)
        skin.sweep(kit, "body", ring, [(-r * 0.32, -0.085), (-r * 0.24, -0.075), (-0.010, -0.012), (-0.003, -0.002), (0, 0)], RED, crease=60)
        o, a = skin.at(c, 1.0, -0.085), skin.normal(c, 1.0)
        lathe(kit, "body", o, a, [(r * 0.75, 0), (r * 0.52, 0.004), (r * 0.52, 0.03), (r * 0.44, 0.034), (r * 0.40, 0.02), (r * 0.16, 0.02), (r * 0.13, 0.036), (0, 0.038)], RED.but(colour="#8f1115", grime=0.7), 20)
    holes.append(mirror(kit, side))
    ys = np.r_[0.612, 0.63, 0.66, 0.70, np.arange(0.76, CANT, 0.11)]
    # Its foot steps up behind the lower corner, and its top is the ear.
    long = skin.length(ys)
    edge = [(long[i], y) for i, y in enumerate(ys)]
    foot = [(0.0, 0.70), (0.235, 0.70), (0.245, 0.612)]
    skin.panel(kit, "body", [*foot, *edge, (float(skin.length(CANT - 0.006)[0]), CANT - 0.006), (0, CANT - 0.006)], RED, holes, step=(0.075, 0.12), levels=[y for y, _ in PROFILE])
    up = np.r_[CANT + 0.006, np.linspace(CANT + 0.05, EAR - 0.09, 8), EAR - 0.07, EAR - 0.045, EAR - 0.022, EAR - 0.008, EAR - 0.001]
    # Its front corner is rounded off.
    long = skin.length(up) - 0.06 * (1 - np.sqrt(1 - np.clip((up - EAR + 0.06) / 0.06, 0, 1) ** 2))
    skin.panel(kit, "body", [(0, up[0]), *zip(long, up), (0, up[-1])], RED, step=(0.06, 0.05), levels=up)
    # The gap under the ear, and a rolled edge all along the front seam, which stands a little proud of the middle.
    n = 24
    at = np.linspace(0, float(skin.length(CANT)[0]), n)
    for profile, short in (([(-0.007, -0.002), (-0.007, -0.013)], 0.03), ([(-0.02, -0.013), (0.02, -0.013)], 0), ([(0.007, -0.013), (0.007, -0.002)], 0.03)):
        skin.sweep(kit, "body", np.c_[np.minimum(at, at[-1] - short), np.full(n, CANT)][: n - 2 * (short > 0)], profile, GAP, closed=False)
    ys, long = np.r_[ys, CANT, up[1:]], np.r_[skin.length(ys), skin.length(CANT), long[1:]]
    p = np.stack([skin.base(long, ys) + np.array([dx, 0, dz * s]) for dx, dz in ((0, 0), (0.0, -0.005), (-0.004, -0.009), (-0.05, -0.010))], 1)
    grid(kit, "body", p, RED, flip=s < 0, crease=60)
    x = float(seam_x(CANT))
    box(kit, "body", x - 0.06, x + 0.0125, CANT - 0.02, CANT + 0.02, s * (SEAM + 0.001), s * (SEAM + 0.009), GAP, 0)       # where the gap ends at that seam
    # The rear seam, and the edge of its foot.
    y = np.r_[np.arange(0.70, CANT, 0.1), CANT]
    skin.sweep(kit, "body", np.c_[np.zeros(len(y)), y], [(-0.007, 0.0012), (0.007, 0.0012)], GAP, closed=False)
    y = np.linspace(0.68, CANT + 0.03, 24)                   # and what is behind it, over to the side
    grid(kit, "body", [skin.base(np.array([0.0, 0.02]), np.full(2, v)) * [1, 1, 0] + [[-0.05, 0, s * (float(half(v)) - 0.0015)], [0, 0, s * (float(half(v)) - 0.016)]] for v in y], GAP, out=(0, 0, s), whole=True)


def liner(kit):
    """The inside of the cheeks and of the walls behind them."""
    wall = Paint("#a9a89f", 0.7, 0, 0.1)
    for side in (1, -1):
        skin = Cheek(side)
        ys = np.linspace(1.9, CANT, 8)
        long = skin.length(ys)
        grid(kit, "cab", [skin.at(np.linspace(0, n - 0.02, 8), np.full(8, y), -0.045) for y, n in zip(ys, long)], wall, out=(-0.3, 0, -side))
        # And what is behind the gaps between the mouldings, or daylight would come through them.
        for deep, ys in ((-0.10, np.linspace(0.75, 1.3, 4)), (-0.022, np.r_[np.linspace(1.3, CANT, 10), 3.6, 3.8, EAR])):
            grid(kit, "body", [skin.at(np.linspace(0, n - 0.01, 8), np.full(8, y), deep) for y, n in zip(ys, skin.length(ys))], GAP, out=(0.3, 0, side))
        z = side * (SEAM + np.array([-0.05, 0.03]))
        for y0, y1 in ((0.75, 2.2), (2.2, 3.2), (3.2, EAR)):
            grid(kit, "body", [[(float(seam_x(y)) - 0.03, y, v) for v in z] for y in (y0, y1)], GAP, out=(1, 0, 0))


def inside_cab(kit):
    """What is seen through the windscreen: the desk under it, the wall behind with its door, a seat and the blind."""
    wall, desk, dark = Paint("#a9a89f", 0.7, 0, 0.1), Paint("#2f3234", 0.7, 0, 0.1), Paint("#202224", 0.8, 0, 0.1)
    back, floor = MOTOR_M - 2.35, 1.25
    liner(kit)
    box(kit, "cab", back - 0.03, back, floor, 3.6, -1.38, 1.38, wall, 0.004)
    box(kit, "cab", back - 0.01, back + 0.012, floor, 3.2, -0.38, 0.38, wall.but(colour="#8f8f88"), 0.006)
    box(kit, "cab", back, back + 0.014, 2.3, 3.0, 0.62, 1.2, dark, 0.006)
    for z in (-1.38, 1.38):
        box(kit, "cab", back, SEAM_BACK + 0.05, floor, 2.1, z - 0.02, z + 0.02, wall, 0.004)
        box(kit, "cab", back, 24.8, 2.0, 3.4, z - 0.02, z + 0.02, wall, 0.004)
        box(kit, "cab", 25.46, SEAM_BACK + 0.04, 2.0, 3.4, z - 0.02, z + 0.04, wall, 0.004)
    box(kit, "cab", back, SEAM_BACK, 3.33, 3.37, -1.38, 1.38, wall, 0.004)
    box(kit, "cab", SEAM_BACK - 0.02, MOTOR_M - 0.86, 3.33, 3.37, -1.06, 1.06, wall, 0.004)
    box(kit, "cab", MOTOR_M - 1.25, MOTOR_M - 0.46, 2.05, 2.24, -1.1, 1.1, desk, 0.03)
    box(kit, "cab", MOTOR_M - 1.15, MOTOR_M - 0.85, 2.22, 2.36, -0.72, 0.05, desk, 0.03)
    box(kit, "cab", MOTOR_M - 0.80, MOTOR_M - 0.77, 2.98, 3.18, -1.03, 1.03, Paint("#8e938f", 0.8, 0, 0.1), 0.004)
    box(kit, "cab", MOTOR_M - 1.95, MOTOR_M - 1.83, 1.9, 2.72, -0.62, -0.14, dark, 0.05)
    box(kit, "cab", MOTOR_M - 1.95, MOTOR_M - 1.5, 1.72, 1.86, -0.62, -0.14, dark, 0.05)
