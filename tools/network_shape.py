"""The shape of the national network: mapped lines made into track a train could run on. Used by network.py.

Track is fitted in chains that run straight on through switches, each as one smooth
curve (a cubic B-spline whose bend changes as gradually as the map allows). A track
that leaves another at a switch starts at its place and in its direction, so every
section joins the next without a step. Needs numpy.
"""

import collections, heapq, math

import numpy as np

KNOT = 10.0         # m between the points that hold a curve
STEP = 5.0          # m between output points
NEAR = 75.0         # track further than this from any path is left out
FIRM = 90.0         # how strongly a change of bend is resisted: detail shorter than about 150 m goes
ASIDE = 0.6         # m the curve may leave the mapped line before it is let bend more
ASTRAY = 2.0        # ... and the most it may, to keep a bend within what a train can take
TIGHTEST = {"1668": 150.0, "1000": 75.0, "1067": 160.0}     # m. Broad gauge: INF TSI (EU 1299/2014) 4.2.3.4. Metre gauge: the Vouga line's sharpest, ASSUMED.
                    # Gauge 1067: Japan's MLIT, interpretation of the technical standards for railways, III-3 (article 14)
SWAY = 9.81 * (160 + 153) / 1500            # m/s2 round a curve at the posted speed: INF TSI's largest cant and cant deficiency (4.2.4.2, 4.2.4.3)
HOLD = 1e8          # weight that makes a track pass through a switch
FIRMEST = 1e4       # ... and must stay far above this, the most that `firm` grows to
LEAVES = 25         # degrees: the sharpest a track can leave another and still be led off it
TURNOUT = 220.0     # m: the curve through a switch. The map marks where the two tracks' lines cross; the blades are before it
BLADES = 25.0       # m: and no more than this before it


def basis(s, h, m, slope=False):
    """The four control points that shape a curve of m spans of h metres at s, and their weights there (or in its slope)."""
    i = np.clip((s // h).astype(int), 0, m - 1)
    u = s / h - i
    if slope:
        w = np.stack([-(1 - u) ** 2 / 2, (3 * u - 4) * u / 2, (-3 * u * u + 2 * u + 1) / 2, u * u / 2], -1) / h
    else:
        w = np.stack([(1 - u) ** 3 / 6, ((3 * u - 6) * u * u + 4) / 6, (((3 - 3 * u) * u + 3) * u + 1) / 6, u ** 3 / 6], -1)
    return i, w


def solve(b, r):
    """x for a symmetric system with seven diagonals: b[k] is the k-th above the middle one, r one column per right-hand side."""
    n = len(b[0])
    d, e, f, g = (list(map(float, v)) + [0.0] * (n - len(v)) for v in b)
    d1, d2, d3, l1, l2, l3 = 1.0, 1.0, 1.0, (0.0, 0.0, 0.0), (0.0, 0.0), 0.0
    D, L1, L2, L3 = [0.0] * n, [0.0] * (n + 3), [0.0] * (n + 3), [0.0] * (n + 3)
    for i in range(n):                          # row i of L D L': L1[i] couples i and i + 1, and so on
        a, p, q = d[i], e[i], f[i]
        if i > 0:
            t = L1[i - 1] * D[i - 1]
            a -= L1[i - 1] * t; p -= L2[i - 1] * t; q -= L3[i - 1] * t
        if i > 1:
            t = L2[i - 2] * D[i - 2]
            a -= L2[i - 2] * t; p -= L3[i - 2] * t
        if i > 2:
            a -= L3[i - 3] * L3[i - 3] * D[i - 3]
        D[i] = a
        L1[i], L2[i], L3[i] = p / a, q / a, g[i] / a
    out = []
    for c in np.asarray(r, float).T:
        x = c.tolist() + [0.0] * 3
        for i in range(n):
            v = x[i]
            if i > 0: v -= L1[i - 1] * x[i - 1]
            if i > 1: v -= L2[i - 2] * x[i - 2]
            if i > 2: v -= L3[i - 3] * x[i - 3]
            x[i] = v
        for i in range(n):
            x[i] /= D[i]
        for i in range(n - 1, -1, -1):
            x[i] -= L1[i] * x[i + 1] + L2[i] * x[i + 2] + L3[i] * x[i + 3]
        out.append(x[:n])
    return np.array(out).T


def fit(length, s, y, w, firm, order, pins=()):
    """Control points of the smoothest curve near values y at places s, weighted w.

    `firm` resists change in the `order`-th difference, span by span. pins: [(place, value, slope or None)]
    are met exactly. Returns (h, m, control points)."""
    m = max(1, int(round(length / KNOT))); h = length / m; n = m + 3
    y = np.asarray(y, float).reshape(len(s), -1)
    knots = (np.arange(n) - 1) * h
    # Solved as the difference from the line through the points: the numbers stay small, and rounding errors with them.
    # That line also counts for a very little itself, or a long stretch without a point would be held by nothing.
    seen = w > 0
    line = np.stack([np.interp(knots, s[seen], v) for v in y[seen].T], 1)
    rows = [(basis(s, h, m), w, y)]
    if pins:
        at = np.array([p[0] for p in pins], float)
        rows.append((basis(at, h, m), np.full(len(pins), HOLD), np.array([np.atleast_1d(p[1]) for p in pins], float)))
        led = [p for p in pins if p[2] is not None]
        if led:
            at = np.array([p[0] for p in led], float)
            rows.append((basis(at, h, m, True), np.full(len(led), HOLD), np.array([np.atleast_1d(p[2]) for p in led], float)))
    b, r = np.zeros((4, n)), np.zeros((n, y.shape[1]))
    b[0] += 1e-3
    for (i, a), v, t in rows:
        t = t - (a[:, :, None] * line[i[:, None] + np.arange(4)]).sum(1)
        for j in range(4):
            for k in range(j, 4):
                b[k - j] += np.bincount(i + j, v * a[:, j] * a[:, k], n)
            for c in range(r.shape[1]):
                r[:, c] += np.bincount(i + j, v * a[:, j] * t[:, c], n)
    d, k = {2: (1.0, -2.0, 1.0), 3: (-1.0, 3.0, -3.0, 1.0)}[order], n - order
    v = np.broadcast_to(firm, m)[np.minimum(np.arange(k), m - 1)]
    kink = v[:, None] * sum(d[j] * line[j:j + k] for j in range(order + 1))
    for j in range(order + 1):
        r[j:j + k] -= d[j] * kink
        for q in range(j, order + 1):
            b[q - j][j:j + k] += v * d[j] * d[q]
    return h, m, line + solve(b, r)


def read_off(curve, s, slope=False):
    h, m, c = curve
    i, w = basis(np.asarray(s, float), h, m, slope)
    return (w[:, :, None] * c[i[:, None] + np.arange(4)]).sum(1)


def speed(tags):
    """Posted limits of a way in km/h: (with the way, against it, for trains that do not tilt), None where the map has none."""
    def number(v):
        try:
            return float(str(v).split()[0])
        except (ValueError, IndexError):
            return None

    both = number(tags.get("maxspeed"))
    slow = next((number(c) for c in tags.get("maxspeed:conditional", "").split(";") if "conventional_trains" in c), None)
    return number(tags.get("maxspeed:forward")) or both, number(tags.get("maxspeed:backward")) or both, slow


class Run:
    """A stretch of track to build: a section of the network, or what of one lies near a path.

    It lies on its chain from place `a` to place `b`; `marks` are the places of its mapped nodes."""
    __slots__ = ("nodes", "k", "used", "chain", "a", "b", "marks")

    def __init__(self, nodes, k, used):
        self.nodes, self.k, self.used = nodes, k, used


def near(net, used, grid):
    """Every used section whole, and what of the others lies within NEAR of one."""
    def along(k, step):
        s = net.s[k]; at = np.linspace(0, s[-1], max(2, int(s[-1] // step) + 1))
        return at, np.stack([np.interp(at, s, net.p[net.nodes[k]][:, c]) for c in (0, 1)], 1)

    about = grid(np.concatenate([along(k, 20.0)[1] for k in sorted(used)]), 100.0)
    out = []
    for k, run in enumerate(net.nodes):
        if k in used:
            out.append(Run(run, k, True)); continue
        at, p = along(k, 25.0)
        by = np.array([len(about.near(q, NEAR)) > 0 for q in p])
        for a, b in zip(*(np.flatnonzero(np.diff(np.concatenate([[False], by, [False]]).astype(int)) == v) for v in (1, -1))):
            i, j = np.searchsorted(net.s[k], at[a], "right") - 1, np.searchsorted(net.s[k], at[b - 1])
            if j > i:
                out.append(Run(run[max(0, i):j + 1], k, False))
    return out


def chain(net, runs):
    """Runs strung together through switches, the straightest pair first: [[(run, backwards)]]."""
    ends = collections.defaultdict(list)
    for i, r in enumerate(runs):
        ends[r.nodes[0]].append((i, 0)); ends[r.nodes[-1]].append((i, 1))
    tags = [net.ways[net.of[r.nodes[0], r.nodes[1]][0]]["tags"] for r in runs]
    kind = [(t.get("service") is None, t.get("name")) for t in tags]
    onward = {}
    for n, at in sorted(ends.items()):
        out = {(i, e): net.heading(runs[i].nodes[::-1] if e else runs[i].nodes) for i, e in at}
        pairs = []
        for x, a in enumerate(at):
            for c in at[x + 1:]:
                if a[0] != c[0]:
                    u, v = -out[a], out[c]
                    turn = abs(math.degrees(math.atan2(u[0] * v[1] - u[1] * v[0], u @ v)))
                    if turn < LEAVES:
                        pairs.append((turn + sum(p != q for p, q in zip(kind[a[0]], kind[c[0]])), a, c))
        for _, a, c in sorted(pairs):
            if a not in onward and c not in onward:
                onward[a], onward[c] = c, a
    done, out = set(), []
    for start in sorted((i, e) for i in range(len(runs)) for e in (0, 1)):       # from every free end, then the closed rings
        if start in onward:
            continue
        i, e = start
        if i not in done:
            out.append(follow(i, e, onward, done))
    for i in range(len(runs)):
        if i not in done:
            out.append(follow(i, 0, onward, done))
    return out


def follow(i, e, onward, done):
    """The chain that enters run i at its end e."""
    out = []
    while i not in done:
        done.add(i); out.append((i, bool(e)))
        on = onward.get((i, 1 - e))
        if on is None:
            break
        i, e = on
    return out


class Shape:
    """Runs of track as smooth curves. After building: `chains`, and for each its curve and how far that is off the mapped nodes."""

    def __init__(self, net, runs, astray=ASTRAY):
        self.astray = astray
        self.net, self.runs = net, runs
        self.chains = chain(net, runs)
        self.lines, self.meet = [], collections.defaultdict(list)
        for i, r in enumerate(runs):
            self.meet[r.nodes[0]].append((i, 0)); self.meet[r.nodes[-1]].append((i, 1))
        for c, links in enumerate(self.chains):
            nodes, at = [], [0]
            for i, back in links:
                v = runs[i].nodes[::-1] if back else runs[i].nodes
                nodes += v if not nodes else v[1:]
                at.append(len(nodes) - 1); runs[i].chain = c
            self.lines.append((nodes, at, float(np.hypot(*np.diff(net.p[nodes], axis=0).T).sum())))
        self.through = collections.defaultdict(set)
        for c, (nodes, at, _) in enumerate(self.lines):
            for j in at[1:-1]:
                self.through[nodes[j]].add(c)
        self.order = self.rank()
        self.place, self.head, self.ends, self.by, self.shift = {}, {}, set(), {}, {}
        self.curves = [None] * len(self.chains)
        self.off = [None] * len(self.chains)
        early = [c for c in self.order if self.shape(c)]
        for c in early:                                         # now that the track it leaves has its shape
            self.shape(c)

    def rank(self):
        """The order to build in: a track after the one it leaves, the longest first."""
        wait = [set().union(*(self.through[n] for n in (l[0][0], l[0][-1]) if n in self.through)) - {c} for c, l in enumerate(self.lines)]
        after = collections.defaultdict(list)
        for c, w in enumerate(wait):
            for h in w:
                after[h].append(c)
        size = [-l[2] for l in self.lines]
        ready, every, out, done = [(size[c], c) for c, w in enumerate(wait) if not w], sorted((v, c) for c, v in enumerate(size)), [], set()
        heapq.heapify(ready)
        while len(out) < len(size):
            c = heapq.heappop(ready)[1] if ready else next(c for _, c in every if c not in done)     # two tracks that each leave the other
            if c in done:
                continue
            done.add(c); out.append(c)
            for x in after[c]:
                wait[x].discard(c)
                if not wait[x] and x not in done:
                    heapq.heappush(ready, (size[x], x))
        return out

    def shape(self, c):
        """Fit chain c, and place the switches it is the first to pass. True if it leaves a track that has no shape yet."""
        nodes, at, _ = self.lines[c]
        p = self.net.p[nodes].copy()
        for e in (0, -1):
            if nodes[e] in self.place:                          # off the blades, not the point the map marks
                p[e] = self.place[nodes[e]]
        s = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(p, axis=0).T))])
        joints = [j for j in at if len(self.meet[nodes[j]]) > 1]
        ahead = [self.shift[nodes[j]] if self.by.get(nodes[j]) == c else 0.0 for j in joints]
        pins = [(s[j] + a, self.place[nodes[j]], self.lead(c, nodes, s, p, j)) for j, a in zip(joints, ahead) if nodes[j] in self.place]
        m = max(1, int(round(s[-1] / KNOT)))
        firm, w = np.full(m, FIRM), np.ones(len(s))
        for _ in range(6):
            curve = fit(s[-1], s, p, w, firm, 3, pins)
            off = np.hypot(*(read_off(curve, s) - p).T)
            loose = off > ASIDE
            if not loose.any():
                break
            soft = np.zeros(m, bool)
            for v in s[loose]:
                soft[max(0, int((v - 40) / curve[0])):int((v + 40) / curve[0]) + 1] = True
            firm = np.where(soft, firm / 10, firm)
        most, mid = self.limit(nodes, s, m), (np.arange(m + 1)) * s[-1] / m
        for _ in range(8):                                      # a kink in the map is not a bend in the track
            sharp = np.abs(self.curvature(curve)) > most
            if not sharp.any():
                break
            by = np.zeros(m + 1, bool)
            for v in np.flatnonzero(sharp):
                by[max(0, v - 5):v + 6] = True
            stiff = np.where(by[:-1] | by[1:], np.clip(firm * 6, 1.0, FIRMEST), firm)
            less = np.where(np.interp(s, mid, by) > 0, w * 0.4, w)
            next_ = fit(s[-1], s, p, less, stiff, 3, pins)
            shift = np.hypot(*(read_off(next_, s) - p).T)
            if shift.max() > self.astray:
                break
            curve, off, firm, w = next_, shift, stiff, less
        self.curves[c], self.off[c] = curve, off
        moved, early = s.copy(), False
        moved[joints] += ahead
        fresh = {j: 0.0 if nodes[j] in self.place or j in (0, len(nodes) - 1) else self.blades(c, nodes[j], curve, s[j]) for j in joints}
        for _ in range(4):                                      # switches keep their order: where two blades want the same place, each gives way
            for i, j in zip(joints, joints[1:]):
                over = moved[i] + fresh[i] - moved[j] - fresh[j] + min(2.0, (moved[j] - moved[i]) / 2)
                if over > 0:
                    a, b = max(fresh[i], 0.0), max(-fresh[j], 0.0)
                    if a + b > 0:
                        fresh[i] -= over * a / (a + b); fresh[j] += over * b / (a + b)
        for j in joints:
            n = nodes[j]
            if n in self.place:
                continue
            if 0 < j < len(nodes) - 1:
                moved[j] += fresh[j]
            elif self.through[n] - {c}:
                early = True
                continue
            else:
                self.ends.add(n)
            self.by[n], self.shift[n] = c, moved[j] - s[j]
            self.place[n] = read_off(curve, moved[j:j + 1])[0]
            d = read_off(curve, moved[j:j + 1], True)[0]
            self.head[n] = d / np.hypot(*d)
        for (i, back), a, b in zip(self.chains[c], at, at[1:]):
            r = self.runs[i]
            r.a, r.b, r.marks = (moved[b], moved[a], s[a:b + 1][::-1]) if back else (moved[a], moved[b], s[a:b + 1])
        return early

    def curvature(self, curve):
        """1/m at every knot, averaged over about 20 m."""
        h, m, c = curve
        d, dd = (c[2:] - c[:-2]) / (2 * h), (c[2:] - 2 * c[1:-1] + c[:-2]) / h ** 2
        k = (d[:, 0] * dd[:, 1] - d[:, 1] * dd[:, 0]) / np.maximum(np.hypot(*d.T), 1e-6) ** 3
        return np.convolve(np.pad(k, 1, mode="edge"), (0.25, 0.5, 0.25), "valid")

    def limit(self, nodes, s, m):
        """The sharpest bend (1/m) to expect at every knot, from the gauge and the posted speed."""
        most = []
        for a, b in zip(nodes, nodes[1:]):
            t = self.net.ways[self.net.of[a, b][0]]["tags"]
            v = speed(t)[2] or speed(t)[0] or 0
            most.append(1 / max(TIGHTEST.get(t.get("gauge"), TIGHTEST["1000" if t["railway"] == "narrow_gauge" else "1668"]), 0.7 * (v / 3.6) ** 2 / SWAY))
        i = np.clip(np.searchsorted(s, np.arange(m + 1) * s[-1] / m, "right") - 1, 0, len(most) - 1)
        return np.array(most)[i]

    def blades(self, c, n, curve, s):
        """How far along its chain from the mapped switch, which is at s, the blades are."""
        off = [(i, e) for i, e in self.meet[n] if self.runs[i].chain != c]
        if len(off) != 1:
            return 0.0                                          # a crossing
        i, e = off[0]
        v = self.net.heading(self.runs[i].nodes[::-1] if e else self.runs[i].nodes)
        d = read_off(curve, [s], True)[0]; d /= np.hypot(*d)
        turn = math.acos(min(1.0, abs(float(v @ d))))
        if turn > math.radians(LEAVES):
            return 0.0
        return (-1 if v @ d > 0 else 1) * min(TURNOUT * math.tan(turn / 2), BLADES)

    def lead(self, c, nodes, s, p, j):
        """The direction to pass a switch in, if this track or the one already there leaves the other; None where two tracks cross."""
        n = nodes[j]
        if 0 < j < len(nodes) - 1 and n not in self.ends and self.by[n] != c:
            return None
        k = j + 1 if j == 0 else j - 1
        while 0 < k < len(nodes) - 1 and abs(s[k] - s[j]) < 14:
            k += 1 if k > j else -1
        v = (p[k] - p[j]) * (1 if k > j else -1)
        cos = v @ self.head[n] / max(np.hypot(*v), 1e-9)
        return self.head[n] * math.copysign(1, cos) if abs(cos) > math.cos(math.radians(LEAVES)) else None

    def joints(self, c):
        """The switches chain c passes or ends at, and their places on it: [(node, place)]."""
        out = {}
        for i, _ in self.chains[c]:
            r = self.runs[i]
            out.update({n: at for n, at in ((r.nodes[0], r.a), (r.nodes[-1], r.b)) if n in self.place})
        return list(out.items())

    def sample(self, i):
        """Run i as points about STEP apart: their places along the chain, and the points."""
        r = self.runs[i]
        at = np.linspace(r.a, r.b, max(1, int(round(abs(r.b - r.a) / STEP))) + 1)
        p = read_off(self.curves[r.chain], at)
        for e, n in ((0, r.nodes[0]), (-1, r.nodes[-1])):
            if n in self.place:
                p[e] = self.place[n]
        return at, p

    def across(self, i, at):
        """Unit vectors square to run i at places on its chain."""
        d = read_off(self.curves[self.runs[i].chain], at, True)
        d /= np.hypot(*d.T)[:, None]
        return np.stack([-d[:, 1], d[:, 0]], 1)

    def unposted(self, i, at):
        """Which places on run i the map has no speed limit for."""
        out = np.zeros(len(at), bool)
        r = self.runs[i]
        for a, b, s, t in zip(r.nodes, r.nodes[1:], r.marks, r.marks[1:]):
            if speed(self.net.ways[self.net.of[a, b][0]]["tags"])[:2] == (None, None):
                out |= (at >= min(s, t)) & (at <= max(s, t))
        return out
