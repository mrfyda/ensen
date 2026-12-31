"""Heights for the national network's track, from the national laser survey. Used by network.py.

The survey (see survey_heights.py) is not finished: where it has no tile, the next
coarser level is used. Its tiles are also filled out with a coarse global model where
it stops part-way; there the ground is suspiciously smooth, which is how those points
are told apart. It is a model of the bare ground, so across a bridge or through a
tunnel the height is carried from either side. Tracks on one bed get one height.
Needs numpy and pillow.
"""

import hashlib, math, time, urllib.error, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image

from network_shape import KNOT, fit, read_off

CREDITS = [
    {"credit": "Terrain: Direção-Geral do Território, via Mapterhorn", "licence": "CC BY 4.0"},
    {"credit": "Terrain where that survey is not finished: produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved. "
               "MDT © Instituto Geográfico Nacional de España, via Mapterhorn", "licence": "Copernicus free, full and open licence; CC BY 4.0"},
]
URL = "https://tiles.mapterhorn.com/%d/%d/%d.webp"
TILE = 512
RAIL = 0.2          # rail head above the ballast the survey saw
LEVELS = (16, 15, 14, 13, 12)
COARSE = 13         # from this level down it is a 30 m radar model of the surface, not a laser survey of the ground
SMOOTH = 0.005      # finer than that, ground with less of it rough than this was filled in from that model
WINDOW = 24         # pixels either side over which roughness is judged
BED = 7.0           # m between the centres of tracks that can share a bed
LEVEL = 0.6         # m of difference in the survey under which they do
MOUTH = 12.0        # m past the end of a bridge or tunnel where the survey is still not of the track
FIRM = 500.0        # how strongly a change of gradient is resisted: detail shorter than about 250 m goes
VAGUE = 0.02        # what a point of the coarse model counts for
STIFF = 4e4         # ... and FIRM there: only what is longer than about 2 km is believed
STEEP = {"1668": 0.024, "1000": 0.035, "1067": 0.025}       # the steepest to expect over 100 m. Broad gauge: IP's Network Statement 2028, Annex 2.3.6, gives 22 per
                    # thousand, rounded down, as the network's steepest ramp. Metre gauge: INF TSI (EU 1299/2014) 4.2.3.3, for want of a table
                    # Gauge 1067: Japan's MLIT, interpretation of the technical standards for railways, III-7 (article 18), where locomotives draw goods
PORTAL = 120.0      # m inside a tunnel or bridge where its gradient settles; between them it is even


class Ground:
    """Ground heights by place, from tiles kept in `cache`. A tile the server does not have leaves an empty .none file.

    For another survey: `size` of a tile, its `levels`, the `rank` of one (COARSE or less where it is no laser survey), and whether tiles are `filled` out from a coarser one."""
    size, levels, filled = TILE, LEVELS, True
    rank = staticmethod(lambda zoom: zoom)

    def __init__(self, cache, latlon):
        self.cache, self.latlon = Path(cache), latlon
        self.cache.mkdir(parents=True, exist_ok=True)

    def tile(self, key):
        f, none = (self.cache / ("%d_%d_%d.%s" % (*key, x)) for x in ("webp", "none"))
        if none.exists():
            return None
        for wait in (2, 5, 10, 0):
            if f.exists():
                break
            try:
                r = urllib.request.Request(URL % key, headers={"User-Agent": "railway-geometry-script/1.0"})
                with urllib.request.urlopen(r, timeout=30) as reply:
                    part = f.with_suffix(".part"); part.write_bytes(reply.read()); part.rename(f)
            except urllib.error.HTTPError as e:
                if e.code == 404:
                    none.touch()
                    return None
                time.sleep(wait)
            except OSError:
                time.sleep(wait)
        rgb = np.asarray(Image.open(f).convert("RGB"), np.float32)
        return rgb[..., 0] * 256 + rgb[..., 1] + rgb[..., 2] / 256 - 32768

    def at(self, p, levels=None):
        """Heights under points on the grid, and the zoom level each came from: 0 where the tile was only filled in."""
        lat, lon = self.latlon(p); size = self.size
        x, y = (lon + 180) / 360, (1 - np.arcsinh(np.tan(np.radians(lat))) / math.pi) / 2
        z, level = np.full(len(p), np.nan), np.zeros(len(p), int)
        for zoom in levels or self.levels:
            left = np.flatnonzero(np.isnan(z))
            if not len(left):
                break
            u, v = x[left] * 2 ** zoom * size - 0.5, y[left] * 2 ** zoom * size - 0.5
            key = np.stack([(u + 0.5) // size, (v + 0.5) // size], 1).astype(int)
            order = np.lexsort(key.T)
            cuts = np.flatnonzero(np.any(np.diff(key[order], axis=0), 1)) + 1

            def fill(i):
                a, b = key[i[0]].tolist()
                t = self.tile((zoom, a, b))
                if t is None:
                    return
                c, r = np.clip(u[i] - a * size, 0, size - 1.001), np.clip(v[i] - b * size, 0, size - 1.001)
                j, k = c.astype(int), r.astype(int); c, r = c - j, r - k
                z[left[i]] = (t[k, j] * (1 - c) + t[k, j + 1] * c) * (1 - r) + (t[k + 1, j] * (1 - c) + t[k + 1, j + 1] * c) * r
                level[left[i]] = self.rank(zoom)
                if self.filled and zoom > COARSE:
                    d = np.abs(t[1:-1, 2:] + t[1:-1, :-2] + t[2:, 1:-1] + t[:-2, 1:-1] - 4 * t[1:-1, 1:-1]) > 4.5 / 2 ** (zoom - 11)      # heights come in steps of this
                    n = np.zeros((size + 1, size + 1), np.int32); n[2:-1, 2:-1] = d.cumsum(0).cumsum(1); n[-1], n[:, -1] = n[-2], n[:, -2]
                    a, b, e, g = np.maximum(j - WINDOW, 0), np.minimum(j + WINDOW, size), np.maximum(k - WINDOW, 0), np.minimum(k + WINDOW, size)
                    level[left[i[(n[g, b] - n[e, b] - n[g, a] + n[e, a]) < SMOOTH * (b - a) * (g - e)]]] = 0

            with ThreadPoolExecutor(4) as pool:
                list(pool.map(fill, np.split(order, cuts)))
        return z, level


def under(ground, p, across, keep):
    """The survey under points of track: the middle of three places a metre apart, so that an edge or a stray stone does not count. Kept in `keep`."""
    name = Path(keep) / ("ground-%s.npz" % hashlib.sha256(np.round(p, 2).tobytes()).hexdigest()[:16])
    if not name.exists():
        q = np.concatenate([p, p + across, p - across])
        z, level = ground.at(q)
        z, level = z.reshape(3, -1), level.reshape(3, -1)
        np.savez(name, z=np.median(z, 0), level=level.min(0))
    d = np.load(name)
    return d["z"], d["level"]


def beside(p, rank, reach):
    """For every point, the nearest one within `reach` that belongs to a chain of lower rank: (index or -1, distance)."""
    cell = np.floor(p / reach).astype(np.int64)
    code = lambda c: c[:, 0] * (1 << 32) + c[:, 1]
    order = np.argsort(code(cell), kind="stable")
    codes = code(cell)[order]
    best, far = np.full(len(p), -1), np.full(len(p), reach)
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            want = code(cell + (dx, dy))
            a, b = np.searchsorted(codes, want, "left"), np.searchsorted(codes, want, "right")
            for k in range(int((b - a).max())):
                i = np.flatnonzero(a + k < b)
                j = order[a[i] + k]
                d = np.hypot(*(p[i] - p[j]).T)
                ok = (rank[j] < rank[i]) & (d < far[i])
                best[i[ok]], far[i[ok]] = j[ok], d[ok]
    return best, far


def hidden(net, run, at, kind):
    """Which places along a run the map has in a tunnel or on a bridge, a little past its ends too, and the layer it is on."""
    out, layer = np.zeros(len(at), bool), np.zeros(len(at), int)
    for a, b, s, t in zip(run.nodes, run.nodes[1:], run.marks, run.marks[1:]):
        tags = net.ways[net.of[a, b][0]]["tags"]
        if tags.get(kind, "no") not in ("no", "building_passage"):
            i = (at > min(s, t) - MOUTH) & (at < max(s, t) + MOUTH)
            out |= i
            try:
                layer[i] = int(tags.get("layer", "1" if kind == "bridge" else "-1"))
            except ValueError:
                pass
    return out, layer


def gauge(net, run):
    t = net.ways[net.of[run.nodes[0], run.nodes[1]][0]]["tags"]
    g = t.get("gauge", "1000" if t["railway"] == "narrow_gauge" else "1668")
    return g if g in STEEP else "1668"


def settle(length, s, y, w, rough, unseen, steep, pins):
    """The height curve of a chain from what the survey saw of it: smooth as a railway is, and not led astray by what is not track."""
    m = max(1, int(round(length / KNOT))); h = length / m
    knot = (np.arange(m) + 0.5) * h
    order = np.argsort(s[~unseen], kind="stable")
    at, vague = s[~unseen][order], rough[~unseen][order]
    after = np.clip(np.searchsorted(at, knot), 0, len(at) - 1)
    before = np.maximum(after - 1, 0)
    to, gap = np.minimum(np.abs(knot - at[before]), np.abs(at[after] - knot)), at[after] - at[before]
    firm = np.where(vague[before] | vague[after], STIFF, FIRM)
    # Unseen for long: an even gradient between bends near the two ends, as such things are built.
    firm = np.where(gap > PORTAL, np.where(to > PORTAL, FIRM * 100, np.where(firm < STIFF, FIRM / 10, firm)), firm)
    for go in range(5):
        curve = fit(length, s, y, w, firm * 4, 2, pins)
        for scale in (3.0, 2.0, 1.4, 1.0, 0.7, 0.5, 0.4, 0.3, 0.3):     # let go of bridges the map missed, worst first
            r = (y - read_off(curve, s)[:, 0]) / np.where(rough, np.maximum(scale, 3.0), scale)
            curve = fit(length, s, y, w / (1 + r ** 2) ** 2 + 1e-9 * (w > 0), firm, 2, pins)
        z = read_off(curve, np.arange(0, length + h, h).clip(0, length))[:, 0]
        n = min(int(round(100 / h)), len(z) - 1)
        over = np.flatnonzero(np.abs(z[n:] - z[:-n]) / (n * h) > steep)
        if not len(over) or go == 4:
            return curve
        by = np.zeros(m, bool)                                  # no railway climbs like that: believe the survey less there
        for i in over:
            by[max(0, i - 20):i + n + 20] = True
        firm = np.where(by, firm * 6, firm)


def rough(shape, samples, zoom, masks):
    """Which samples owe their height to the coarse model: seen in it, or carried across from where it was."""
    out, blind = zoom <= COARSE, masks["bridge"] | masks["tunnel"]
    start = np.concatenate([[0], np.cumsum([len(a) for a, _ in samples])])
    for links in shape.chains:
        idx = np.concatenate([np.arange(start[i], start[i + 1])[::-1 if back else 1] for i, back in links])
        seen = np.flatnonzero(~blind[idx])
        if len(seen):
            j = np.searchsorted(seen, np.arange(len(idx)))
            out[idx] = out[idx[seen[np.clip(j, 0, len(seen) - 1)]]] | out[idx[seen[np.clip(j - 1, 0, len(seen) - 1)]]] & blind[idx]
    return out


def level(net, shape, samples, seen, zoom):
    """Rail heights at every sample. `samples` is [(places on the chain, points)] by run; `seen` and `zoom` are the survey's, end to end.

    Returns (heights end to end, {"bridge": ..., "tunnel": ...} masks)."""
    runs, size = shape.runs, [len(a) for a, _ in samples]
    start = np.concatenate([[0], np.cumsum(size)])
    rank = np.empty(len(shape.chains), int); rank[shape.order] = np.arange(len(shape.order))
    own = np.repeat([rank[r.chain] for r in runs], size)
    p = np.concatenate([q for _, q in samples])
    masks, layer = {}, np.zeros(len(p), int)
    for kind in ("bridge", "tunnel"):
        got = [hidden(net, r, at, kind) for r, (at, _) in zip(runs, samples)]
        masks[kind] = np.concatenate([g[0] for g in got])
        layer = np.where(masks[kind], np.concatenate([g[1] for g in got]), layer)
    blind = masks["bridge"] | masks["tunnel"]
    near, _ = beside(p, own, BED)
    z, at_node = np.empty(len(p)), {}
    for c in shape.order:
        links = [i for i, _ in shape.chains[c]]
        idx = np.concatenate([np.arange(start[i], start[i + 1]) for i in links])
        s = np.concatenate([samples[i][0] for i in links])
        y, w = seen[idx] + RAIL, np.where(blind[idx], 0.0, 1.0)
        rough = zoom[idx] <= COARSE
        w[rough] *= VAGUE
        j = near[idx]
        has = j >= 0
        n = np.where(has, j, 0)
        shared = has & (blind[idx] == blind[n]) & (layer[idx] == layer[n]) & (masks["tunnel"][idx] == masks["tunnel"][n])
        shared &= blind[idx] | rough | (np.abs(y - z[n]) < LEVEL) | (np.abs(seen[idx] - seen[n]) < LEVEL)
        y, w = np.where(shared, z[n], y), np.where(shared, 1.0, w)
        nodes, at, length = shape.lines[c]
        length = shape.curves[c][0] * shape.curves[c][1]
        pins, joints = [], shape.joints(c)
        for node, place in joints:
            if node in at_node:
                h, slope, head = at_node[node]
                d = read_off(shape.curves[c], [place], True)[0]; d /= np.hypot(*d)
                cos = float(d @ head)
                pins.append((place, h, slope * cos if abs(cos) > 0.9 else None))
        if not (w > 0).any():                       # nothing seen of it: level between what it joins
            curve = fit(length, np.array([0.0, length]), np.interp([0, length], [q[0] for q in pins], [q[1] for q in pins]) if pins else np.median(y) * np.ones(2), np.ones(2) * 1e-3, FIRM, 2, pins)
        else:
            curve = settle(length, s, y, w, rough & ~shared, w == 0, STEEP[gauge(net, runs[links[0]])], pins)
        z[idx] = read_off(curve, s)[:, 0]
        for node, place in joints:
            if node not in at_node:
                d = read_off(shape.curves[c], [place], True)[0]; d /= np.hypot(*d)
                at_node[node] = float(read_off(curve, [place])[0, 0]), float(read_off(curve, [place], True)[0, 0]), d
    for i, r in enumerate(runs):
        for e, n in ((start[i], r.nodes[0]), (start[i + 1] - 1, r.nodes[-1])):
            if n in at_node:
                z[e] = at_node[n][0]
    return z, masks
