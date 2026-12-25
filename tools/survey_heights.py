"""Heights for a Route's track plan, from a national laser survey. Used by track_osm.py.

Portugal's 0.5 m terrain model (Direção-Geral do Território, CC BY 4.0), read from
the tiles Mapterhorn republishes, since DGT's own download needs an account.
Needs numpy and pillow.

It is a model of the bare ground: a bridge is missing from it and a tunnel is
buried in it, so a track's height there is carried across from either side.
"""

import math, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image

CREDIT = "terrain Direção-Geral do Território via Mapterhorn"
TILE = 512
RAIL = 0.2          # rail head above the ballast the survey saw


class Survey:
    def __init__(self, cache: Path, origin, kx, ky):
        self.cache, self.origin, self.kx, self.ky = cache, origin, kx, ky
        cache.mkdir(parents=True, exist_ok=True)
        self.tiles = {}

    def _load(self, key):
        f = self.cache / ("%d_%d_%d.webp" % key)
        if not f.exists():
            r = urllib.request.Request("https://tiles.mapterhorn.com/%d/%d/%d.webp" % key, headers={"User-Agent": "railway-geometry-script/1.0"})
            with urllib.request.urlopen(r, timeout=30) as reply:
                f.write_bytes(reply.read())
        rgb = np.asarray(Image.open(f).convert("RGB"), np.float32)
        return rgb[..., 0] * 256 + rgb[..., 1] + rgb[..., 2] / 256 - 32768

    def at(self, p, zoom=16):
        """Ground height under points in local metres."""
        lat, lon = self.origin[0] + p[:, 1] / self.ky, self.origin[1] + p[:, 0] / self.kx
        n = 2 ** zoom * TILE
        u = ((lon + 180) / 360 * n).astype(int)
        v = ((1 - np.arcsinh(np.tan(np.radians(lat))) / math.pi) / 2 * n).astype(int)
        keys = np.stack([u // TILE, v // TILE], 1)
        need = [(zoom, int(a), int(b)) for a, b in np.unique(keys, axis=0) if (zoom, int(a), int(b)) not in self.tiles]
        with ThreadPoolExecutor(4) as pool:
            self.tiles.update(zip(need, pool.map(self._load, need)))
        out = np.empty(len(p))
        for a, b in np.unique(keys, axis=0):
            here = (keys[:, 0] == a) & (keys[:, 1] == b)
            out[here] = self.tiles[zoom, int(a), int(b)][v[here] % TILE, u[here] % TILE]
        return out


def _solve(w, y, stiff):
    """(W + stiff * D'D) z = W y for second differences D: five diagonals, so one pass down and one back."""
    n = len(y)
    d, e, f = w.astype(float).copy(), np.zeros(n), np.zeros(n)
    for k, c in enumerate((1.0, -2.0, 1.0)):
        d[k:n - 2 + k] += stiff * c * c
    e[:n - 2] += -2 * stiff; e[1:n - 1] += -2 * stiff
    f[:n - 2] += stiff
    d, e, f, z = d.tolist(), e.tolist(), f.tolist(), (w * y).tolist()
    for i in range(n):
        for j, a in ((i + 1, e[i]), (i + 2, f[i])):
            if j < n:
                m = a / d[i]
                d[j] -= m * a
                z[j] -= m * z[i]
                if j == i + 1 and j + 1 < n:
                    e[j] -= m * f[i]
    for i in range(n - 1, -1, -1):
        z[i] = (z[i] - (e[i] * z[i + 1] if i + 1 < n else 0) - (f[i] * z[i + 2] if i + 2 < n else 0)) / d[i]
    return np.array(z)


def level(ground, clear, pins=()):
    """Rail heights along points 5 m apart: smooth as a railway is, true to the survey where
    the survey saw the track (`clear`), and through `pins`, [(index, height)]."""
    y = ground + RAIL
    held, target = np.zeros(len(y)), y.copy()
    for i, h in pins:
        held[i], target[i] = 200.0, h
    if len(y) < 4:
        return np.interp(np.arange(len(y)), [i for i, _ in pins], [h for _, h in pins]) if pins else y
    z = _solve(clear * 1.0 + held + 1e-9, target, 1e5)
    for scale in (3.0, 1.5, 0.8, 0.4, 0.2, 0.2, 0.2):       # let go of bridges the map missed, worst first
        w = clear / (1 + ((y - z) / scale) ** 2) ** 2
        z = _solve(np.maximum(held, w) + 1e-9, target, 4e3)
    return z
