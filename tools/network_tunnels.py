"""Tunnels along a line: which tracks share a bore, how big it is, and what lies over it. Used by network_line.py.

The map tags stretches of track. Those side by side on one level are one bore. What lies over
it is judged from the survey's ground, which is the bare earth:

  slab   up to 15 m long, or the ground over it mostly lower than its roof would be: a road or a
         building across a cutting. The ground is dug as for open track.
  box    under the ground, but nowhere deep, or wider than an arch is built: a street over a trench.
  arch   anything else: a tunnel through a hill.

A bore may end in another, where tracks from two mouths come together, or where one more track
comes in from the open and a wider bore begins. ASSUMED: every size here.
Needs numpy.
"""

import collections, math

import numpy as np

STEP = 5.0
SHORT, SHALLOW, DEEP = 15.0, 6.5, 10.0      # m long; m of ground above the rail that would not hide a roof; m that make a hill
THIN, WIDE = 8.0, 10.0      # m between track centres: closer tracks share a bore, further ones never do. São Bento's mouth is one arch over tracks 7.5 m apart
LASTS = 80.0        # m: a wall shorter than that is not one, the tracks are only coming together
TIGHT = 4.9         # m from a covered track to an open one: closer than that no wall fits between, and the open one is in there too
SPAN = 16.0         # m from the first track to the last: more than an arch is built over
LEVEL = 1.5         # m of height between tracks that are not on one floor
SIDE = 2.6          # m from an outer track's centre to the wall
SPRING = 2.2        # m above the rail where an arch begins to lean in
WIRE = 5.5          # m from rail to contact wire, the highest any Unit wants it
COVER = 1.0         # m of ground at least over a roof
EVEN = 3            # places either side over which a changing width is eased


def stations(line, tracks):
    """Where tracks cross each STEP of the line: {k: [(m to the right, rail height, in a tunnel, wired)]}. `tracks` is [(points, heights, tunnel, wired)], the last two by step between points."""
    out = collections.defaultdict(list)
    for p, z, dark, wired in tracks:
        at = np.array([line.place(q) for q in p])
        s, off = at[:, 0] / STEP, -at[:, 1]
        for i in range(len(p) - 1):
            a, b = sorted((s[i], s[i + 1]))
            for k in range(math.ceil(a), math.floor(b) + 1 if b > a else 0):
                f = (k - s[i]) / (s[i + 1] - s[i])
                out[k].append((off[i] + f * (off[i + 1] - off[i]), z[i] + f * (z[i + 1] - z[i]), bool(dark[i]), bool(wired[i])))
    return out


def floors(met):
    """A row of tracks as rows on one level each, left to right."""
    out = []
    for m in sorted(met, key=lambda m: m[1]):
        if out and m[1] - out[-1][-1][1] < LEVEL:
            out[-1].append(m)
        else:
            out.append([m])
    return [sorted(v) for v in out]


def walls(met):
    """Which gaps between neighbours have a wall in them: {(station, floor, place in the row)}."""
    last, chains = [], []
    for k in sorted(met):
        now = []
        for n, row in enumerate(met[k]):
            for i, (u, v) in enumerate(zip(row, row[1:])):
                gap, middle, z = v[0] - u[0], (u[0] + v[0]) / 2, u[1]
                if gap < THIN:
                    continue
                chain = next((c for c in last if c["k"] == k - 1 and abs(c["middle"] - middle) < 2 and abs(c["z"] - z) < LEVEL and c not in now), None)
                if chain is None:
                    chain = {"at": []}; chains.append(chain)
                chain.update(k=k, middle=middle, z=z)
                chain["at"].append((k, n, i, gap >= WIDE)); now.append(chain)
        last = now
    return {at[:3] for c in chains for at in c["at"] if at[3] or len(c["at"]) * STEP >= LASTS}


def ease(v, pick):
    """Values that change no faster than they have to, and never the wrong side of the ones given."""
    pad = lambda x: np.pad(x, EVEN, mode="edge")
    v = pick(np.lib.stride_tricks.sliding_window_view(pad(v), 2 * EVEN + 1), 1)
    return np.lib.stride_tricks.sliding_window_view(pad(v), 2 * EVEN + 1).mean(1)


def roof(kind, half, wired):
    """Height of a bore's middle above the rail: enough for the wires and the corners of a train on its outer track, `half` m from the middle."""
    if kind != "arch":
        return WIRE + 0.9 if wired else 5.2
    wall, rise = half + SIDE, 0.0
    for off, high in ((half + 0.9, WIRE + 0.6 if wired else 4.7), (half + 1.5, 4.4)):
        rise = max(rise, (high - SPRING) / math.sqrt(1 - (off / wall) ** 2))
    return SPRING + rise


def bores(line, tracks, ground):
    """The bores along a line, in order. `ground(s, off)` is the survey's height there."""
    rows = stations(line, tracks)
    met = {k: floors([m for m in row if m[2]]) for k, row in rows.items() if any(m[2] for m in row)}
    between, found, last = walls(met), [], []
    for k in sorted(met):
        groups = []                                             # [left, right, rail, wired, how far up the next track is]
        for n, row in enumerate(met[k]):
            for i, (off, z, _, wired) in enumerate(row):
                if i and (k, n, i - 1) not in between:
                    groups[-1][1] = off; groups[-1][3] |= wired
                else:
                    groups.append([off, off, z, wired, math.inf])
        for g in groups:
            for off, z, dark, _ in rows[k] + rows[k][::-1]:
                if abs(z - g[2]) < LEVEL:
                    if not dark and g[0] - TIGHT < off < g[1] + TIGHT:
                        g[0], g[1] = min(g[0], off), max(g[1], off)
                elif z > g[2] and g[0] - 6 < off < g[1] + 6:
                    g[4] = min(g[4], z - g[2])
        pairs = sorted((abs(g[0] + g[1] - b[k - 1][0] - b[k - 1][1]), i, j) for i, g in enumerate(groups) for j, b in enumerate(last)
                       if k - 1 in b and abs(g[2] - b[k - 1][2]) < LEVEL and g[0] - SIDE < b[k - 1][1] + SIDE and b[k - 1][0] - SIDE < g[1] + SIDE)
        gone, on = set(), {}

        def front(j, k, g, was):
            """Whether track in group g at place k is out in the open at place j, and so passes a mouth between them; `was` is the bore there."""
            mine = [m for m in rows[k] if m[2] and abs(m[1] - g[2]) < LEVEL and g[0] - 1 < m[0] < g[1] + 1 and not was[0] - TIGHT < m[0] < was[1] + TIGHT]
            return any(not o[2] and abs(o[1] - m[1]) < LEVEL and abs(o[0] - m[0]) < 1.5 for m in mine for o in rows[j])

        for _, i, j in pairs:
            now, was = groups[i], last[j][k - 1]
            if i not in on and j not in gone and not front(k - 1, k, now, was) and not front(k, k - 1, was, now):
                on[i] = last[j]; gone.add(j)
        for i, g in enumerate(groups):
            if i not in on:
                on[i] = {}; found.append(on[i])
            on[i][k] = g
        last = list(on.values())
    out = []

    def sliver(b):
        """One or two places cut off the end of another bore by tags that do not start together."""
        ends = [(n, g) for n, g in ((min(b) - 1, b[min(b)]), (max(b) + 1, b[max(b)]))]
        return len(b) < 3 and any(n in c and c is not b and abs(c[n][2] - g[2]) < LEVEL and c[n][0] - SIDE < g[1] and g[0] < c[n][1] + SIDE for c in found for n, g in ends)

    def opens(k, j, g):
        """Whether any track of group g at place k is out in the open at place j. If not, the bore only runs into another."""
        mine = [m for m in rows[k] if m[2] and abs(m[1] - g[2]) < LEVEL and g[0] - 1 < m[0] < g[1] + 1]
        return any(not o[2] and abs(o[1] - m[1]) < LEVEL and abs(o[0] - m[0]) < 1.5 for m in mine for o in rows.get(j, ()))

    for b in [b for b in found if not sliver(b)]:
        k = sorted(b)
        left, right, z, up = (np.array([b[j][c] for j in k]) for c in (0, 1, 2, 4))
        s = np.linspace(k[0] * STEP - STEP / 2, k[-1] * STEP + STEP / 2, max(2, len(k)))        # the ends lie anywhere between two places
        if len(k) == 1:
            left, right, z, up = (v.repeat(2) for v in (left, right, z, up))
        over = np.array([ground(a, (u + v) / 2) for a, u, v in zip(s, left, right)]) - z
        kind = "slab" if s[-1] - s[0] <= SHORT or np.median(over) < SHALLOW else "box" if over.max() < DEEP or np.median(right - left) > SPAN else "arch"
        left, right, wired = ease(left, np.min), ease(right, np.max), any(v[3] for v in b.values())
        high = np.minimum([roof(kind, (v - u) / 2, wired) for u, v in zip(left, right)], ease(np.where(np.isfinite(up), up - 1.1, 99), np.min))
        out.append({"kind": kind, "from": round(float(s[0]), 1), "to": round(float(s[-1]), 1), "opens": [opens(k[0], k[0] - 1, b[k[0]]), opens(k[-1], k[-1] + 1, b[k[-1]])], "wired": wired,
                    **{n: np.round(v, 2).tolist() for n, v in (("left", left), ("right", right), ("z", z), ("roof", high))}})
    return sorted(out, key=lambda b: (b["from"], b["left"][0]))


def across(bore, s):
    """Left wall, right wall, rail and the least ground over a bore at a place, or None where it is not, or has none over it."""
    if bore["kind"] == "slab" or not bore["from"] <= s <= bore["to"]:
        return None
    at = np.linspace(bore["from"], bore["to"], len(bore["z"]))
    left, right, z, high = (float(np.interp(s, at, bore[k])) for k in ("left", "right", "z", "roof"))
    return left - SIDE, right + SIDE, z, z + high + COVER


def hides(bore, s, off, z):
    """Whether track at a place is in a bore that the ground lies over."""
    at = across(bore, s)
    return at is not None and at[0] < off < at[1] and abs(z - at[2]) < LEVEL
