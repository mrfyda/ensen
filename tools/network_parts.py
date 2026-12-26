"""The national network cut into sections, each with its own shape, heights and what the map says of it. Used by network.py.

A section runs between switches, or between two plain points where a long stretch is
cut so that it can be stored by place. Where a path crosses from one track to another
through a double slip, the curved track of the slip is a section too.
"""

import math

import numpy as np

from network_shape import FIRM, STEP, TURNOUT, fit, read_off

LONG = 2500.0       # m: longer than this is cut
SCALE = 1000        # stored in whole millimetres


class Part:
    """Track from joint `a` to joint `b`: points and heights in whole millimetres, and the run and samples it came from."""
    __slots__ = ("a", "b", "p", "z", "run", "i", "j", "id", "cell", "s", "used")

    def __init__(self, a, b, p, z, run=None, i=0, j=0, used=True):
        self.a, self.b, self.run, self.i, self.j, self.used = a, b, run, i, j, used
        self.p, self.z = np.round(p * SCALE).astype(np.int64), np.round(z * SCALE).astype(np.int64)
        self.s = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(self.p, axis=0).T))]) / SCALE


def direction(shape, r, at, on):
    """The unit direction of run r at place `at`, going from its first node to its last (on = 1) or back (-1)."""
    d = read_off(shape.curves[r.chain], [at], True)[0]
    return d / np.hypot(*d) * (on if r.b > r.a else -on)


class Sections:
    """Every section, and the way each path takes over them."""

    def __init__(self, net, shape, samples, z, out):
        self.net, self.shape, self.samples = net, shape, samples
        self.start = np.concatenate([[0], np.cumsum([len(a) for a, _ in samples])])
        self.z, self.of = z, {r.k: i for i, r in enumerate(shape.runs) if r.used}
        cuts = [{0, len(a) - 1} for a, _ in samples]
        for i, (at, p) in enumerate(samples):
            n = len(at) - 1
            for k in range(1, int(n * STEP // LONG) + 1):
                cuts[i].add(k * n // (int(n * STEP // LONG) + 1))
        self.slips, laid = {}, []                               # {(section, next one): (sample left at, sample joined at, which slip, backwards)}
        meets = sorted({m for o in out for l in o["legs"] for m in zip(l["run"], l["run"][1:]) if self.crosses(*m)})
        self.taken = {e for a, b in meets for e in (a, b ^ 1)}  # ends of sections that a slip leaves from
        for a, b in meets:
            self.slip(a, b, cuts, laid)
        self.parts, self.within = [], []
        for i, r in enumerate(shape.runs):
            c, mine = sorted(cuts[i]), []
            for j, k in zip(c, c[1:]):
                mine.append(len(self.parts))
                self.parts.append(Part(self.joint(i, j), self.joint(i, k), samples[i][1][j:k + 1], z[self.start[i] + j:self.start[i] + k + 1], i, j, k, r.used))
            self.within.append(mine)
        self.first = len(self.parts)                            # the slips come after the rest
        self.parts += [Part(self.joint(i, j), self.joint(e, f), p, h) for i, j, e, f, p, h in laid]

    def joint(self, i, j):
        r = self.shape.runs[i]
        if j in (0, len(self.samples[i][0]) - 1):
            return "n", r.nodes[-1 if j else 0]
        return "c", i, j

    def crosses(self, a, b):
        """Whether directed sections a and b meet at an angle, where two tracks cross. If either only leaves the other there, it is already in its direction."""
        r, t = (self.shape.runs[self.of[d >> 1]].chain for d in (a, b))
        return r != t and {r, t} <= self.shape.through[self.net.end(a)]

    def slip(self, a, b, cuts, laid):
        """Lay the curve between directed sections a and b."""
        if (a, b) in self.slips:
            return
        i, e = self.of[a >> 1], self.of[b >> 1]
        r, t = self.shape.runs[i], self.shape.runs[e]
        n = self.net.end(a)
        u, v = direction(self.shape, r, r.a if a & 1 else r.b, -1 if a & 1 else 1), direction(self.shape, t, t.b if b & 1 else t.a, -1 if b & 1 else 1)
        turn = math.acos(min(1.0, float(u @ v)))
        reach = TURNOUT * math.tan(turn / 2)
        ends = []
        for x, d, last in ((i, a, True), (e, b, False)):
            m = len(self.samples[x][0]) - 1
            k = min(max(1, math.ceil(reach / STEP)), max(1, (m - 1) // 2 if {d, d ^ 1} <= self.taken else m - 1))
            ends.append(k if (d & 1) == last else m - k)
        (j, f) = ends
        cuts[i].add(j); cuts[e].add(f)
        p, q = self.samples[i][1][j], self.samples[e][1][f]
        u, v = direction(self.shape, r, self.samples[i][0][j], -1 if a & 1 else 1), direction(self.shape, t, self.samples[e][0][f], -1 if b & 1 else 1)
        mid = self.shape.place[n]
        length = float(np.hypot(*(mid - p)) + np.hypot(*(q - mid)))
        curve = fit(length, np.array([0.0, length]), np.stack([p, q]), np.ones(2), FIRM, 3, [(0.0, p, u), (length, q, v)])
        s = np.linspace(0, length, max(2, int(round(length / STEP))) + 1)
        points = read_off(curve, s); points[0], points[-1] = p, q
        h = [self.z[self.start[x] + y] for x, y in ((i, j), (e, f))]
        g = [self.grade(x, y) * (-1 if d & 1 else 1) for x, y, d in ((i, j, a), (e, f, b))]
        x = s / length
        height = h[0] * (1 + 2 * x) * (1 - x) ** 2 + g[0] * length * x * (1 - x) ** 2 + h[1] * x ** 2 * (3 - 2 * x) + g[1] * length * x ** 2 * (x - 1)
        self.slips[a, b], self.slips[b ^ 1, a ^ 1] = (j, f, len(laid), False), (f, j, len(laid), True)
        laid.append((i, j, e, f, points, height))

    def grade(self, i, j):
        """Gradient of run i at sample j, from its first node to its last."""
        a, b = max(0, j - 1), min(len(self.samples[i][0]) - 1, j + 1)
        p, z = self.samples[i][1], self.z[self.start[i]:self.start[i + 1]]
        return float((z[b] - z[a]) / np.hypot(*np.diff(p[a:b + 1], axis=0).T).sum())

    def place(self, d, s):
        """Metres along directed section d of the graph -> its run, and the sample (with a fraction) there."""
        k = d >> 1
        i = self.of[k]; r = self.shape.runs[i]
        s = self.net.len[k] - s if d & 1 else s
        at = np.interp(s, self.net.s[k], r.marks)
        return i, min(max((at - r.a) / (r.b - r.a), 0.0), 1.0) * (len(self.samples[i][0]) - 1)

    def follow(self, o):
        """A path as runs between changes of end: [{"parts": [(part, backwards)], "calls": [(call, metres along the run)]}]."""
        runs, way = [], []
        for l in o["legs"]:
            if l["turned"] or not way:
                way.append([[], []])
            run = l["run"] if not way[-1][0] else l["run"][1:]
            way[-1][0].extend(run)
        n = 0
        for w in way:
            legs = [o["legs"][n]]
            while n + len(legs) < len(o["legs"]) and not o["legs"][n + len(legs)]["turned"]:
                legs.append(o["legs"][n + len(legs)])
            w[1] = [(n, legs[0]["from"], 0)]
            at = 0
            for x, l in enumerate(legs):
                at += len(l["run"]) - 1
                w[1].append((n + x + 1, l["to"], at))
            n += len(legs)
        for sections, stops in way:
            parts, index = [], []                               # index[x]: where in `parts` graph section x of the run starts and ends
            for x, d in enumerate(sections):
                i = self.of[d >> 1]
                last = len(self.samples[i][0]) - 1
                enter = self.slips.get((sections[x - 1], d)) if x else None
                leave = self.slips.get((d, sections[x + 1])) if x + 1 < len(sections) else None
                if enter:
                    parts.append((self.first + enter[2], enter[3]))
                lo, hi = sorted((enter[1] if enter else last * (d & 1), leave[0] if leave else last * (1 - (d & 1))))
                mine = [k for k in self.within[i] if lo <= self.parts[k].i and self.parts[k].j <= hi]
                index.append(len(parts))
                parts += [(k, bool(d & 1)) for k in (reversed(mine) if d & 1 else mine)]
            along = np.concatenate([[0], np.cumsum([self.parts[k].s[-1] for k, _ in parts])])
            calls = []
            for call, (d, s), x in stops:
                i, at = self.place(d, s)
                best = None
                for y in range(index[x], index[x + 1] if x + 1 < len(index) else len(parts)):
                    k, back = parts[y]; part = self.parts[k]
                    if part.run != i:
                        continue
                    j = min(max(at, part.i), part.j)
                    m = float(np.interp(j - part.i, np.arange(len(part.s)), part.s))
                    m = along[y] + (part.s[-1] - m if back else m)
                    if best is None or abs(j - at) < best[0]:
                        best = abs(j - at), m
                calls.append((call, best[1]))
            runs.append({"parts": parts, "calls": calls, "length": float(along[-1])})
        return runs

    def joined(self, parts):
        """A run of parts as one line: points, heights (m) and distance."""
        p, z = [], []
        for k, back in parts:
            q, h = self.parts[k].p, self.parts[k].z
            q, h = (q[::-1], h[::-1]) if back else (q, h)
            p.append(q if not p else q[1:]); z.append(h if not z else h[1:])
        p, z = np.concatenate(p) / SCALE, np.concatenate(z) / SCALE
        return p, z, np.concatenate([[0], np.cumsum(np.hypot(*np.diff(p, axis=0).T))])

    def tags(self, part):
        """The tags of the mapped way under every step of a part, whether it is drawn the same way round, its id, and the metres along it. None for a slip."""
        if part.run is None:
            return None
        r = self.shape.runs[part.run]
        at = self.samples[part.run][0][part.i:part.j + 1]
        mid = (at[1:] + at[:-1]) / 2
        up = r.marks if r.marks[-1] > r.marks[0] else -r.marks
        e = np.clip(np.searchsorted(up, mid if r.marks[-1] > r.marks[0] else -mid, "right") - 1, 0, len(r.nodes) - 2)
        ways = [self.net.of[a, b] for a, b in zip(r.nodes, r.nodes[1:])]
        past = np.abs(mid - r.marks[e]).tolist()
        return [(self.net.ways[i]["tags"], way, self.net.ways[i]["id"], self.net.measure(i)[r.nodes[x]] + way * m) for x, m in zip(e.tolist(), past) for i, way in [ways[x]]]
