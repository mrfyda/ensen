"""The pictures plants are made of: python sprays.py <out folder> [samples]

Writes sprays-<season>.webp, which go to assets/plants/. Each is a sheet of 8 by 4 cells of one spray each: the end of a branch
with its leaves, bare twigs, a frond, a length of vines along their wire. The stem comes in at the middle of the lower edge.
src/route/plant-shapes.ts hangs them on trunks. Every leaf is a shape of its own, lit evenly from all round, so that a picture has
the leaves' own colour and how much of the sky each sees among the others.

Shapes and colours are assumed: drawn after what these plants look like in Portugal at the turn of the year, in April, in August and in November.
"""

import math, os, sys

import bpy
import numpy as np

COLS, ROWS, CELL_PX, OVER = 8, 4, 256, 2
SEASONS = ["winter", "spring", "summer", "autumn"]
UP = np.array([0.0, 0.0, 1.0])


def linear(rgb):
    c = np.asarray(rgb, float) / 255
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def unit(v):
    return v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-9)


class Sheet:
    """Everything in one mesh: x across the sheet, z up it, y away from the eye. A cell is 1 wide."""

    def __init__(self):
        self.v, self.f, self.c, self.n, self.done = [], [], [], 0, 0

    def add(self, v, f, colour):
        v = np.asarray(v, float)
        self.v.append(v); self.f.append(np.asarray(f) + self.n)
        self.c.append(np.broadcast_to(np.asarray(colour, float), (len(v), 3)))
        self.n += len(v)

    def settle(self, col, row, wide=1):
        """Puts what was added since the last time in a cell, and makes it fill that."""
        v = np.concatenate(self.v[self.done:]); x, z = v[:, 0], v[:, 2]; low, high = min(0.0, z.min()), z.max()
        if wide == 1: v[:, 0] *= min(1.5, 0.485 / np.abs(x).max()); v[:, 2] = 0.004 + (z - low) * 0.984 / (high - low)
        self.v[self.done:] = [v + (col + 0.5, 0.0, ROWS - 1 - row)]; self.done = len(self.v)

    def tube(self, points, thick, colour, thin=0.6):
        """A twig along points, `thick` at its foot and `thin` of that at its end."""
        p = np.asarray(points, float); d = unit(np.gradient(p, axis=0)); a = unit(np.cross(d, (0.3, 1.0, 0.1))); b = np.cross(d, a); r = np.linspace(thick, thick * thin, len(p))[:, None]
        ring = [p + r * (math.cos(t) * a + math.sin(t) * b) for t in (0, 2.09, 4.19)]; n = len(p)
        faces = [(k * n + i, k * n + i + 1, ((k + 1) % 3) * n + i + 1, ((k + 1) % 3) * n + i) for k in range(3) for i in range(n - 1)]
        self.add(np.concatenate(ring), faces, colour)

    def leaves(self, at, way, length, wide, colours, rng, curl=0.25, fold=0.35, face=None, steps=3):
        """Leaves from places, each along its own way: folded along the middle and bent down towards the tip."""
        at, way = np.asarray(at, float), unit(np.asarray(way, float)); n = len(at)
        if not n: return
        length = np.broadcast_to(length, n)[:, None] * rng.uniform(0.7, 1.2, (n, 1)); wide = np.broadcast_to(wide, n)[:, None] * rng.uniform(0.75, 1.15, (n, 1))
        side = unit(np.cross(way, unit(rng.normal(size=(n, 3)) if face is None else np.asarray(face) + rng.normal(0, 0.35, (n, 3))))); up = np.cross(side, way)
        t = np.linspace(0, 1, steps + 1); prof = np.sin(np.pi * np.clip(t * 0.94 + 0.03, 0, 1) ** 0.8)
        rows = []
        for ti, w in zip(t, prof):
            mid = at + way * length * ti - UP * (curl * length * ti ** 2)
            rows += [mid - side * wide * w * 0.5 + up * wide * w * fold * 0.5, mid, mid + side * wide * w * 0.5 + up * wide * w * fold * 0.5]
        v = np.stack(rows, 1).reshape(-1, 3); k = 3 * (steps + 1)
        faces = [(3 * s + a, 3 * s + a + 1, 3 * s + a + 4, 3 * s + a + 3) for s in range(steps) for a in (0, 1)]
        f = (np.asarray(faces)[None] + (np.arange(n) * k)[:, None, None]).reshape(-1, 4)
        self.add(v, f, np.repeat(np.asarray(colours).reshape(n, 3), k, 0))


def shades(rng, n, *colours, light=0.16):
    """Colours for so many leaves, mixed from these, each its own a little."""
    c = np.stack([linear(v) for v in colours]); w = rng.dirichlet(np.full(len(c), 0.6), n)
    return np.clip(w @ c * np.exp(rng.normal(0, light, (n, 1))) * np.exp(rng.normal(0, 0.05, (n, 3))), 0.002, 1)


def bushy(rng, **look):
    """Two sprays from one foot, leaning apart."""
    turned = lambda p, a: np.stack([p[:, 0] * math.cos(a) + p[:, 2] * math.sin(a), p[:, 1], p[:, 2] * math.cos(a) - p[:, 0] * math.sin(a)], 1)
    return [(turned(p, a), level) for a in (-0.34, 0.3) for p, level in branching(rng, **look)]


def branching(rng, long=0.62, angle=0.75, levels=3, kids=6, shrink=0.55, droop=0.0, straight=0.12, flat=0.45, bare=0.15):
    """The twigs of a spray that comes up from the origin: [(points, level)]."""
    out = []

    def grow(start, way, length, level):
        n = 7; p = [start]; d = way
        for _ in range(n):
            d = unit(d + rng.normal(0, straight, 3) - UP * droop * (0.4 + level * 0.5) / n * 4); p.append(p[-1] + d * length / n)
        p = np.array(p); out.append((p, level))
        if level + 1 >= levels: return
        for k in range(kids):
            t = bare + (1 - bare) * (k + rng.uniform(0.2, 0.8)) / kids; i = min(n - 1, int(t * n)); q = p[i] + (p[i + 1] - p[i]) * (t * n - i); along = unit(p[i + 1] - p[i])
            s = 1 if k % 2 else -1; aside = unit(np.array([s * rng.uniform(0.6, 1.0), rng.normal(0, flat), rng.normal(0, 0.25)]) if level == 0 else unit(rng.normal(size=3) * (1, flat + 0.3, 1)))
            a = angle * rng.uniform(0.7, 1.25)
            grow(q, unit(along * math.cos(a) + aside * math.sin(a)), length * shrink * (1.15 - 0.6 * t) * rng.uniform(0.75, 1.2), level + 1)
    grow(np.zeros(3), UP.copy(), long, 0)
    return out


def fitted(twigs, wide=0.94, high=0.96):
    """Made to fill a cell, its foot in the middle of the lower edge."""
    p = np.concatenate([t for t, _ in twigs]); k = min(high / p[:, 2].max(), wide / 2 / np.abs(p[:, 0]).max())
    return [(t * k, level) for t, level in twigs]


def along(rng, twigs, per, least=1, start=0.1):
    """Places on the finer twigs, and which way each runs there."""
    at, way = [], []
    for p, level in twigs:
        if level < least: continue
        n = max(1, int(per * (1.0 if level > least else 0.8) * rng.uniform(0.7, 1.3))) if per >= 1 else int(rng.random() < per); t = np.sort(rng.uniform(start, 1, n)) * (len(p) - 1); i = np.minimum(t.astype(int), len(p) - 2)
        at.append(p[i] + (p[i + 1] - p[i]) * (t - i)[:, None]); way.append(unit(p[i + 1] - p[i]))
    return np.concatenate(at), np.concatenate(way)


def out_from(rng, way, angle):
    """Turned away from a way by about so much, to any side."""
    return unit(way * math.cos(angle) + unit(np.cross(way, rng.normal(size=way.shape))) * math.sin(angle))


def leafy(sheet, rng, twigs, per, length, wide, colours, bark=(96, 84, 70), thick=0.011, angle=0.9, curl=0.25, least=1, light=0.16, steps=3, fold=0.35):
    for p, level in twigs: sheet.tube(p, thick * 0.5 ** level, linear(bark) * rng.uniform(0.8, 1.2))
    if not per: return
    at, way = along(rng, twigs, per, least)
    sheet.leaves(at, out_from(rng, way, angle), length, wide, shades(rng, len(at), *colours, light=light), rng, curl, fold, steps=steps)
    return at


def dots(sheet, rng, at, size, colours):
    """Fruit and flowers: small lumps."""
    base = np.array([(1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1)], float); f = [(0, 2, 4, 4), (2, 1, 4, 4), (1, 3, 4, 4), (3, 0, 4, 4), (2, 0, 5, 5), (1, 2, 5, 5), (3, 1, 5, 5), (0, 3, 5, 5)]
    for p, c in zip(at, shades(rng, len(at), *colours, light=0.1)): sheet.add(p + base * size * rng.uniform(0.8, 1.2), f, c)


# ── The cells ────────────────────────────────────────────────────────────
def barks(sheet, rng, season):
    """Four strips, west to east: eucalyptus, pine, stripped cork oak, and grey and furrowed."""
    for k, (base, marks, size, count) in enumerate([
        ((172, 160, 142), [(196, 186, 168), (138, 118, 96), (150, 128, 104)], (0.014, 0.2), 260),
        ((92, 78, 68), [(112, 94, 80), (70, 58, 50), (102, 86, 74), (84, 70, 60)], (0.022, 0.042), 1100),
        ((102, 76, 62), [(112, 84, 68), (92, 68, 56), (98, 78, 66)], (0.018, 0.09), 420),
        ((98, 90, 80), [(116, 108, 96), (74, 66, 58), (106, 98, 86)], (0.011, 0.09), 900),
    ]):
        x0 = -0.5 + k / 4
        sheet.add([(x0, 0.2, 0), (x0 + 0.25, 0.2, 0), (x0 + 0.25, 0.2, 1), (x0, 0.2, 1)], [(0, 1, 2, 3)], linear(base))
        for _ in range(count):
            w, h = np.array(size) * rng.uniform(0.6, 1.4, 2); x, z, y = rng.uniform(x0, x0 + 0.25 - w), rng.uniform(0, 1 - h), rng.uniform(0.15, 0.19); c = linear(marks[rng.integers(len(marks))]) * rng.uniform(0.8, 1.2)
            sheet.add([(x, y, z), (x + w, y + rng.normal(0, 0.01), z + rng.uniform(-0.02, 0.02)), (x + w * rng.uniform(0.7, 1), y, z + h), (x + w * 0.15, y, z + h * rng.uniform(0.8, 1))], [(0, 1, 2, 3)], c)


def eucalyptus(sheet, rng, season):
    green = [(112, 126, 96), (138, 148, 116), (96, 112, 86), (150, 132, 96)]
    leafy(sheet, rng, fitted(bushy(rng, angle=0.8, kids=6, droop=0.25, flat=0.6)), 26, 0.1, 0.0145, green, bark=(150, 120, 98), angle=0.8, curl=0.75, light=0.2)


def needles(sheet, rng, season, long, many, green, look):
    """Pines: a round brush of needles at the end of every twig."""
    twigs = fitted(bushy(rng, long=0.5, levels=3, shrink=0.55, **look), 0.84, 0.86)
    for p, level in twigs: sheet.tube(p, 0.011 * 0.6 ** level, linear((104, 82, 66)))
    for p, level in twigs:
        if not level: continue
        n = many; t = (1 - rng.uniform(0, 0.42, n)) * (len(p) - 1); i = np.minimum(t.astype(int), len(p) - 2)
        at = p[i] + (p[i + 1] - p[i]) * (t - i)[:, None]; way = unit(p[i + 1] - p[i])
        sheet.leaves(at, unit(out_from(rng, way, 0.95) + 0.3 * UP), long, 0.0058, shades(rng, n, *green, light=0.24), rng, 0.1, 0.2, steps=2)


def maritime(sheet, rng, season): needles(sheet, rng, season, 0.1, 60, [(100, 114, 66), (120, 132, 78), (80, 96, 54), (132, 122, 78)], dict(angle=0.85, kids=8, bare=0.22, flat=0.9))
def umbrella(sheet, rng, season): needles(sheet, rng, season, 0.085, 60, [(92, 112, 60), (112, 130, 72), (76, 96, 50)], dict(angle=0.8, kids=9, bare=0.3, flat=0.8))


def cork(sheet, rng, season):
    leafy(sheet, rng, fitted(bushy(rng, angle=0.85, kids=7, flat=0.7, levels=4, shrink=0.5)), 11, 0.042, 0.024, [(86, 94, 62), (104, 110, 78), (70, 80, 54), (122, 122, 92)], bark=(110, 98, 84), curl=0.2, light=0.22)


def holm(sheet, rng, season):
    leafy(sheet, rng, fitted(bushy(rng, angle=0.9, kids=8, flat=0.8, levels=4, shrink=0.5)), 12, 0.039, 0.022, [(76, 84, 60), (96, 100, 78), (62, 70, 52), (120, 120, 98)], bark=(98, 90, 80), curl=0.15, light=0.2)


def olive(sheet, rng, season):
    leafy(sheet, rng, fitted(bushy(rng, angle=0.62, kids=8, flat=0.6, levels=3, droop=0.12, straight=0.08)), 24, 0.062, 0.0125, [(116, 124, 92), (150, 154, 130), (98, 108, 78), (172, 172, 150)], bark=(134, 126, 110), angle=0.65, curl=0.1, light=0.2)


def citrus(sheet, rng, season):
    at = leafy(sheet, rng, fitted(bushy(rng, angle=0.85, kids=7, flat=0.8, levels=4, shrink=0.52)), 6, 0.088, 0.044, [(84, 108, 48), (104, 126, 58), (72, 94, 42)], bark=(98, 92, 70), curl=0.3, light=0.18)
    if season in ("winter", "spring"): dots(sheet, rng, at[rng.choice(len(at), 30 if season == "winter" else 9)] - 0.02 * UP - (0, 0.03, 0), 0.026, [(236, 138, 26), (244, 158, 40)])


BARE = (92, 87, 80)


def fruit(sheet, rng, season):
    twigs = fitted(bushy(rng, angle=0.6, kids=7, flat=0.7, levels=4, shrink=0.52))
    if season == "winter": leafy(sheet, rng, twigs, 0, 0, 0, None, bark=(96, 84, 78), thick=0.012); return
    if season == "spring":
        at = leafy(sheet, rng, twigs, 2, 0.05, 0.028, [(122, 140, 70), (140, 150, 84)], bark=(100, 84, 76)); at, way = along(rng, twigs, 7)
        sheet.leaves(at, out_from(rng, way, 1.1), 0.03, 0.03, shades(rng, len(at), (240, 232, 232), (246, 214, 222), (250, 244, 244), light=0.06), rng, 0, 0.1, steps=2); return
    leafy(sheet, rng, twigs, 5, 0.07, 0.04, [(92, 112, 52), (110, 128, 62), (78, 98, 46)] if season == "summer" else [(170, 136, 66), (152, 100, 58), (128, 122, 64), (178, 152, 78)], curl=0.3)


def broadleaf(sheet, rng, season):
    """Oaks and chestnuts: some of the brown leaves stay on through the winter."""
    twigs = fitted(bushy(rng, angle=0.78, kids=7, flat=0.7, levels=4, shrink=0.52)); look = {"winter": (0.13, [(140, 112, 82), (122, 98, 74), (156, 130, 98)]), "spring": (15, [(118, 142, 60), (138, 158, 74), (102, 126, 54)]), "summer": (17, [(82, 100, 50), (96, 114, 56), (66, 86, 42)]), "autumn": (13, [(150, 110, 60), (130, 88, 54), (114, 112, 60), (162, 130, 68)])}[season]
    leafy(sheet, rng, twigs, look[0], 0.046, 0.029, look[1], bark=BARE, curl=0.3, light=0.17)


def riverside(sheet, rng, season):
    """Ash, alder and willow: narrow leaves; bare in winter, and then some twigs are red and yellow."""
    twigs = fitted(bushy(rng, angle=0.55, kids=8, flat=0.6, levels=4, shrink=0.52, straight=0.09))
    if season == "winter": leafy(sheet, rng, twigs, 0, 0, 0, None, bark=(92, 87, 80), thick=0.0095); return
    leafy(sheet, rng, twigs, 17, 0.046, 0.018, {"spring": [(134, 154, 76), (150, 168, 92), (116, 138, 66)], "summer": [(94, 114, 60), (118, 134, 82), (80, 100, 52)], "autumn": [(160, 146, 74), (142, 134, 66), (170, 138, 68), (112, 118, 62)]}[season], bark=BARE, curl=0.35, light=0.2)


def poplar(sheet, rng, season):
    twigs = fitted(bushy(rng, angle=0.42, kids=8, flat=0.6, levels=4, shrink=0.55, straight=0.07))
    if season == "winter": leafy(sheet, rng, twigs, 0, 0, 0, None, bark=(108, 105, 98), thick=0.0105); return
    leafy(sheet, rng, twigs, 14, 0.038, 0.033, {"spring": [(136, 156, 70), (152, 164, 84)], "summer": [(92, 116, 54), (116, 136, 72), (80, 104, 50)], "autumn": [(196, 166, 76), (178, 146, 62), (204, 178, 96), (152, 136, 66)]}[season], bark=BARE, curl=0.3, light=0.18)


def acacia(sheet, rng, season):
    twigs = fitted(bushy(rng, angle=0.7, kids=8, flat=0.7, levels=4, shrink=0.52, droop=0.1)); at = leafy(sheet, rng, twigs, 18, 0.05, 0.01, [(98, 114, 80), (118, 130, 92), (84, 102, 70)], bark=(116, 104, 90), curl=0.4)
    if season == "spring": dots(sheet, rng, at[rng.choice(len(at), 420)], 0.011, [(240, 204, 48), (232, 188, 36)])


def cypress(sheet, rng, season):
    leafy(sheet, rng, fitted(branching(rng, angle=0.36, kids=11, flat=0.7, levels=4, shrink=0.5, straight=0.06)), 14, 0.036, 0.012, [(82, 96, 58), (98, 112, 66), (70, 84, 52)], bark=(92, 80, 66), angle=0.35, light=0.2)


def frond(sheet, rng, season):
    """One leaf of a palm, bent over; it lies along the cell's diagonal."""
    t = np.linspace(0, 1, 24); p = np.stack([-0.46 + 0.92 * t, np.zeros(24), 0.18 + 1.25 * t - 1.12 * t ** 2], 1); sheet.tube(p, 0.011, linear((140, 132, 84)))
    n = 150; s = np.linspace(0.12, 1, n) * 22.99; i = s.astype(int); at = p[i] + (p[i + 1] - p[i]) * (s - i)[:, None]; way = unit(p[i + 1] - p[i]); side = np.where(np.arange(n) % 2, 1, -1)[:, None]
    off = unit(np.stack([-way[:, 2], np.zeros(n), way[:, 0]], 1)) * side
    sheet.leaves(at, unit(way * 0.55 + off * 0.8 - UP * 0.45 + rng.normal(0, 0.08, (n, 3))), 0.26 * np.sin(np.pi * np.linspace(0.12, 0.97, n)) ** 0.6 + 0.04, 0.016, shades(rng, n, (92, 112, 58), (112, 128, 70), (78, 98, 52)), rng, 0.35, 0.3)


def cane(sheet, rng, season):
    """Giant reed, in a stand: canes with leaves to both sides, dry ones among them, and plumes from autumn on."""
    dry = {"winter": 0.45, "spring": 0.25, "summer": 0.15, "autumn": 0.3}[season]
    for _ in range(26):
        x, y, h, lean = rng.uniform(-0.4, 0.4), rng.uniform(-0.12, 0.12), rng.uniform(0.62, 0.92), rng.normal(0, 0.09); t = np.linspace(0, 1, 9); p = np.stack([x + lean * t ** 2, np.full(9, y), h * t], 1); old = rng.random() < dry
        sheet.tube(p, 0.0055, linear((176, 160, 112) if old else (128, 138, 82)))
        n = rng.integers(13, 20); s = rng.uniform(0.2, 0.98, n) * 7.99; i = s.astype(int); at = p[i] + (p[i + 1] - p[i]) * (s - i)[:, None]
        way = np.stack([rng.choice([-1, 1], n) * rng.uniform(0.5, 1, n), rng.normal(0, 0.3, n), rng.uniform(0.4, 1.0, n)], 1)
        sheet.leaves(at, way, 0.17, 0.02, shades(rng, n, *([(188, 172, 126), (168, 150, 104)] if old else [(118, 134, 84), (142, 152, 104), (102, 120, 74)])), rng, 0.7, 0.2, steps=4)
        if season in ("autumn", "winter") and rng.random() < 0.4:
            m = 60; k = rng.uniform(0, 0.13, m)[:, None]; sheet.leaves(p[-1] + UP * k - 0.01 * UP, unit(np.stack([rng.normal(0, 0.5, m), rng.normal(0, 0.3, m), np.full(m, 0.9)], 1)), 0.05, 0.005, shades(rng, m, (196, 182, 160), (170, 152, 130)), rng, 0.4, 0, steps=2)


def mound(rng, n, wide=0.46, high=0.88):
    """Places in the half of a ragged ball that a shrub fills, more of them outside, and which way is out."""
    a, u, r = rng.uniform(0, 2 * math.pi, n), rng.uniform(0, 1, n), rng.uniform(0.5, 1, n) ** 0.5; d = np.stack([np.cos(a) * np.sqrt(1 - u ** 2), np.sin(a) * np.sqrt(1 - u ** 2), u], 1)
    lump = 0.78 + 0.22 * np.sin(5 * a + 3 * u) * np.cos(4 * u + a * 2)
    return d * (r * lump)[:, None] * (wide, 0.3, high), d


def broom(sheet, rng, season):
    """Broom and gorse: green whips more than leaves, yellow all over in spring."""
    n = 300; at = np.stack([rng.normal(0, 0.03, n), rng.normal(0, 0.03, n), np.zeros(n)], 1); way = np.stack([rng.normal(0, 0.42, n), rng.normal(0, 0.35, n), np.ones(n)], 1)
    long = rng.beta(2.2, 1.6, n) * 0.95; sheet.leaves(at, way, long, 0.0062, shades(rng, n, (96, 112, 62), (116, 128, 74), (82, 96, 56), (126, 114, 80)), rng, 0.16, 0, steps=4)
    k = np.repeat(np.arange(n), 5); f = rng.uniform(0.35, 1, len(k)); way = unit(way); tip = at[k] + way[k] * (long[k] * f)[:, None] - UP * (0.16 * long[k] * f ** 2)[:, None]
    sheet.leaves(tip, unit(way[k] + rng.normal(0, 0.45, (len(k), 3))), 0.075, 0.0055, shades(rng, len(k), (100, 116, 64), (120, 132, 76), (84, 100, 56)), rng, 0.1, 0, steps=2)
    if season == "spring": sheet_at = tip[rng.random(len(tip)) < 0.62]; dots(sheet, rng, sheet_at + rng.normal(0, 0.012, sheet_at.shape), 0.011, [(232, 194, 52), (222, 176, 40), (238, 208, 84)])


def heath(sheet, rng, season):
    """Heather, rockrose and lavender: low, brown-green, of many fine sprigs."""
    n = 190; at = np.stack([rng.normal(0, 0.05, n), rng.normal(0, 0.04, n), np.zeros(n)], 1); way = unit(np.stack([rng.normal(0, 0.6, n), rng.normal(0, 0.4, n), np.ones(n)], 1)); long = rng.beta(2.4, 1.5, n) * 0.95
    sheet.leaves(at, way, long, 0.0062, shades(rng, n, (112, 90, 72), (96, 80, 64)), rng, 0.08, 0, steps=4)
    k = np.repeat(np.arange(n), 17); f = rng.uniform(0.38, 1.02, len(k)); p = at[k] + way[k] * (long[k] * f)[:, None] - UP * (0.08 * long[k] * f ** 2)[:, None]
    sheet.leaves(p, unit(way[k] + rng.normal(0, 0.6, (len(k), 3))), 0.042, 0.0085, shades(rng, len(k), (110, 112, 74), (130, 126, 88), (96, 96, 64), (122, 104, 78), light=0.24), rng, 0.15, 0.1, steps=2)
    if season == "spring": dots(sheet, rng, p[rng.random(len(p)) < 0.2], 0.009, [(178, 112, 150), (238, 232, 226), (164, 98, 140)])


def bramble(sheet, rng, season):
    """Canes that arch over and come down again, with leaves of three."""
    green = {"winter": [(98, 110, 66), (118, 104, 72), (84, 98, 58), (120, 90, 70)], "spring": [(112, 134, 66), (130, 150, 80), (94, 116, 58)], "summer": [(90, 108, 58), (106, 122, 68), (112, 106, 66)], "autumn": [(112, 114, 64), (136, 92, 62), (98, 106, 58)]}[season]
    for k in range(17):
        s, h, w = (1 if k % 2 else -1), rng.uniform(0.35, 0.95), rng.uniform(0.18, 0.47); t = np.linspace(0, 1, 11); p = np.stack([rng.normal(0, 0.05) + s * w * t, rng.normal(0, 0.12) * t, h * (2.5 * t - 1.75 * t ** 2.1).clip(0)], 1); sheet.tube(p, 0.0055, linear((118, 84, 76)))
        n = 26; f = np.sort(rng.uniform(0.12, 1, n)) * 9.99; i = f.astype(int); at = p[i] + (p[i + 1] - p[i]) * (f - i)[:, None]; way = unit(p[i + 1] - p[i]); stalk = out_from(rng, way, 1.0)
        for turn in (-0.7, 0, 0.7): sheet.leaves(at + stalk * 0.035, unit(stalk + turn * np.cross(stalk, way) - 0.15 * UP), 0.052, 0.036, shades(rng, n, *green, light=0.2), rng, 0.3, 0.3)


def evergreen(sheet, rng, season):
    """Mastic, strawberry tree, kermes oak: dark, on many stems."""
    leafy(sheet, rng, fitted(bushy(rng, angle=0.8, kids=7, flat=0.8, levels=4, shrink=0.52, bare=0.1)), 6, 0.058, 0.027, [(92, 108, 60), (110, 126, 72), (78, 94, 54), (126, 122, 82)], bark=(116, 98, 84), curl=0.2, light=0.24)


def stalks(sheet, rng, season):
    """Fennel, and what else stands dry on embankments from one summer to the next; its new leaves are green in winter and spring."""
    dry = [(158, 134, 98), (138, 114, 84), (172, 150, 112)] if season != "spring" else [(150, 160, 96), (134, 146, 84)]
    for _ in range(9):
        x, y, h, lean = rng.uniform(-0.14, 0.14), rng.uniform(-0.1, 0.1), rng.uniform(0.55, 0.95), rng.normal(0, 0.16); t = np.linspace(0, 1, 8); p = np.stack([x + lean * t ** 1.5, np.full(8, y), h * t], 1); c = linear(dry[rng.integers(len(dry))]); sheet.tube(p, 0.0075, c, 0.45)
        for f in (*rng.uniform(0.45, 0.9, 3), 1.0):
            foot = p[0] + (p[-1] - p[0]) * f; way = unit(np.array([rng.normal(0, 0.7), rng.normal(0, 0.4), 1.0])) if f < 1 else UP; top = foot + way * (0.12 if f < 1 else 0.02); sheet.tube([foot, (foot + top) / 2, top], 0.0036, c, 0.8)
            rays = unit(np.stack([rng.normal(0, 0.8, 11), rng.normal(0, 0.8, 11), np.ones(11)], 1)) * 0.05
            for ray in rays: sheet.tube([top, top + ray * 0.5, top + ray], 0.0016, c, 1)
            dots(sheet, rng, top + rays, 0.0075, [(206, 188, 72), (190, 174, 66)] if season == "summer" else dry)
    n = {"winter": 420, "spring": 620, "summer": 60, "autumn": 160}[season]; at = np.stack([rng.normal(0, 0.12, n), rng.normal(0, 0.08, n), rng.uniform(0, 0.24, n)], 1); sheet.leaves(at, np.stack([rng.normal(0, 0.8, n), rng.normal(0, 0.5, n), np.full(n, 0.8)], 1), 0.13, 0.0035, shades(rng, n, (116, 138, 70), (134, 152, 86)), rng, 0.4, 0, steps=3)


def blades(sheet, rng, n, green, dry, share, long, wide=0.0085, heads=0, spread=0.3):
    old = rng.random(n) < share; x = rng.uniform(-spread, spread, n) + rng.normal(0, 0.05, n); at = np.stack([x, rng.uniform(-0.1, 0.1, n), np.zeros(n)], 1); way = unit(np.stack([x * 0.9 + rng.normal(0, 0.3, n), rng.normal(0, 0.3, n), np.ones(n)], 1)); size = long * rng.beta(2.4, 1.7, n) * 1.35 * (1 - 0.45 * np.abs(x) / spread)
    sheet.leaves(at, way, size, wide, np.where(old[:, None], shades(rng, n, *dry, light=0.18), shades(rng, n, *green, light=0.2)), rng, 0.32, 0.25, steps=5)
    if heads:
        k = np.argsort(size)[-heads:]
        for q in k: tip = at[q] + way[q] * size[q] * 1.02 - UP * 0.27 * size[q]; sheet.leaves(tip + rng.normal(0, 0.006, (16, 3)) + way[q] * np.linspace(-0.09, 0.05, 16)[:, None], unit(way[q] + rng.normal(0, 0.35, (16, 3))), 0.026, 0.0065, shades(rng, 16, *dry, light=0.12), rng, 0.2, 0, steps=2)


GRASS, STRAW = [(108, 126, 62), (128, 144, 76), (92, 110, 54), (142, 148, 88)], [(184, 164, 114), (166, 144, 98), (198, 180, 132)]


def grass(sheet, rng, season): blades(sheet, rng, 340, GRASS, STRAW, {"winter": 0.14, "spring": 0.04, "summer": 0.4, "autumn": 0.35}[season], 0.95, heads={"spring": 22, "summer": 26}.get(season, 5))
def straw(sheet, rng, season): blades(sheet, rng, 270, GRASS, STRAW, {"winter": 0.62, "spring": 0.3, "summer": 0.97, "autumn": 0.9}[season], 0.98, wide=0.007, heads=30, spread=0.24)


def herbs(sheet, rng, season):
    """Mallow, clover, wood sorrel: broad leaves near the ground, in flower from the end of winter."""
    n = 330; x = rng.uniform(-0.42, 0.42, n); h = rng.uniform(0.05, 0.92, n) * (1 - (x / 0.5) ** 2); top = np.stack([x + rng.normal(0, 0.03, n), rng.uniform(-0.15, 0.15, n), h], 1); foot = top * (0.72, 1, 0); c = [(104, 126, 60), (124, 144, 72), (88, 108, 52)] if season != "summer" else [(140, 132, 84), (118, 122, 72), (160, 144, 100)]
    sheet.leaves(foot, top - foot, np.linalg.norm(top - foot, axis=1), 0.005, shades(rng, n, *c), rng, 0, 0, steps=1); sheet.leaves(top, unit(np.stack([rng.normal(0, 1, n), rng.normal(0, 0.6, n) - 0.4, rng.uniform(0, 0.8, n)], 1)), 0.085, 0.075, shades(rng, n, *c, light=0.2), rng, 0.25, 0.25, face=(0, -0.5, 1))
    if season in ("winter", "spring"): k = rng.choice(n, 16 if season == "winter" else 90, replace=False); dots(sheet, rng, top[k] + UP * 0.03 - (0, 0.05, 0), 0.016, [(232, 208, 60), (240, 220, 90)] if season == "winter" else [(232, 208, 60), (238, 234, 224), (190, 130, 170)])


def vines(sheet, rng, season, post=True):
    """Two cells wide: 2.4 m of a row on its wires, with a post or without."""
    wood, wire = (92, 74, 60), (150, 148, 140)
    if post: sheet.add(np.array([(-0.45 + a, b, z) for z in (0, 0.93) for a, b in ((-0.018, -0.018), (0.018, -0.018), (0.018, 0.018), (-0.018, 0.018))]), [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (4, 5, 6, 7)], linear((128, 118, 104)))
    for z in (0.36, 0.6, 0.84): sheet.tube([(-0.5, 0, z), (0.5, 0, z), (1.5, 0, z)], 0.0035, linear(wire), 1)
    for x in ((-0.22, 0.26, 0.74, 1.22) if post else (-0.27, 0.2, 0.78, 1.2)):
        t = np.linspace(0, 1, 7)[:, None]; foot = np.array([x, 0, 0.0]); head = np.array([x + rng.normal(0, 0.03), 0, 0.36]); p = foot + (head - foot) * t + np.sin(t * 9 + rng.uniform(0, 6)) * (0.014, 0.01, 0); sheet.tube(p, 0.022, linear(wood), 0.75)
        for s in (-1, 1): sheet.tube([head, head + (s * 0.1, 0, 0.02), head + (s * 0.22, 0, 0.005)], 0.012, linear(wood))
        shoots = []
        for k in range(11):
            q = head + (rng.uniform(-0.2, 0.2), 0, 0.01); h = rng.uniform(0.3, 0.58) * (0.55 if season == "spring" else 1); lean, bow, v = rng.normal(0, 0.07), rng.normal(0, 0.05), np.linspace(0, 1, 8)[:, None]
            p = q + v * (lean, rng.normal(0, 0.04), h) + np.sin(v * math.pi) * (bow, 0, 0); shoots.append((p, 1)); sheet.tube(p, 0.0052, linear((112, 90, 74) if season == "winter" else (124, 104, 68)))
        if season == "winter": continue
        at, way = along(rng, shoots, {"spring": 5, "summer": 19, "autumn": 14}[season], 1, 0.0); at = at + rng.normal(0, 1, at.shape) * (0.05, 0.05, 0.03); at[:, 0] = at[:, 0].clip(-0.46, 1.46)
        look = {"spring": [(146, 164, 78), (164, 176, 96)], "summer": [(94, 118, 50), (114, 136, 62), (82, 104, 46)], "autumn": [(172, 136, 66), (150, 84, 54), (122, 62, 48), (178, 152, 78), (128, 122, 66)]}[season]
        sheet.leaves(at, unit(rng.normal(size=at.shape) * (1, 1, 0.5) - UP * 0.3), 0.075 if season != "spring" else 0.05, 0.075 if season != "spring" else 0.045, shades(rng, len(at), *look, light=0.18), rng, 0.3, 0.25, face=(0, -1, 0.5))


def reed(sheet, rng, season):
    """Bulrush and sedge at the water's edge."""
    n = 170; dry = {"winter": 0.75, "spring": 0.3, "summer": 0.15, "autumn": 0.5}[season]; old = rng.random(n) < dry; at = np.stack([rng.uniform(-0.38, 0.38, n), rng.uniform(-0.15, 0.15, n), np.zeros(n)], 1)
    c = np.where(old[:, None], shades(rng, n, (176, 154, 108), (152, 130, 92)), shades(rng, n, (112, 126, 66), (134, 144, 80))); sheet.leaves(at, np.stack([rng.normal(0, 0.12, n), rng.normal(0, 0.1, n), np.ones(n)], 1), rng.uniform(0.5, 0.95, n), 0.011, c, rng, 0.08, 0.2, steps=4)
    for _ in range(16): x, z = rng.uniform(-0.36, 0.36), rng.uniform(0.6, 0.86); sheet.tube([(x, -0.05, 0), (x + 0.01, -0.05, z)], 0.003, linear((150, 132, 88)), 1); sheet.tube([(x + 0.01, -0.05, z), (x + 0.012, -0.05, z + 0.09)], 0.011, linear((104, 72, 48)), 1)


def vines2(sheet, rng, season): vines(sheet, rng, season, False)


# In the order of `CELLS` in src/route/plant-shapes.ts. Vines are two cells wide.
CELLS = [barks, eucalyptus, eucalyptus, maritime, umbrella, cork, holm, olive, olive, citrus, fruit, broadleaf, riverside, poplar, acacia, cypress, frond, cane, broom, heath, bramble, evergreen, reed, maritime, vines, None, stalks, grass, straw, herbs, vines2]


def render(season, folder, samples):
    from PIL import Image
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sheet = Sheet()
    for k, cell in ((k, c) for k, c in enumerate(CELLS) if c): cell(sheet, np.random.default_rng(1000 + 17 * k), season); sheet.settle(k % COLS, k // COLS, 2 if cell in (vines, vines2) else 1)
    v, f, c = np.concatenate(sheet.v), np.concatenate([np.asarray(q).reshape(-1, 4) for q in sheet.f]), np.concatenate(sheet.c)
    mesh = bpy.data.meshes.new("sprays"); mesh.from_pydata(v.tolist(), [], [tuple(dict.fromkeys(q)) for q in f.tolist()])
    mesh.color_attributes.new("paint", "FLOAT_COLOR", "POINT").data.foreach_set("color", np.concatenate([c, np.ones((len(c), 1))], 1).ravel())
    it = bpy.data.objects.new("sprays", mesh); bpy.context.collection.objects.link(it)
    m = bpy.data.materials.new("leaf"); m.use_nodes = True; tree = m.node_tree; tree.nodes.clear()
    paint, front, back, mix, out = (tree.nodes.new(n) for n in ("ShaderNodeVertexColor", "ShaderNodeBsdfDiffuse", "ShaderNodeBsdfTranslucent", "ShaderNodeMixShader", "ShaderNodeOutputMaterial"))
    paint.layer_name = "paint"; mix.inputs[0].default_value = 0.3
    for a, b in ((paint.outputs[0], front.inputs[0]), (paint.outputs[0], back.inputs[0]), (front.outputs[0], mix.inputs[1]), (back.outputs[0], mix.inputs[2]), (mix.outputs[0], out.inputs[0])): tree.links.new(a, b)
    mesh.materials.append(m)
    scene = bpy.context.scene; world = bpy.data.worlds.new("even"); world.use_nodes = True; world.node_tree.nodes["Background"].inputs[0].default_value = (1, 1, 1, 1); scene.world = world
    eye = bpy.data.cameras.new("eye"); eye.type = "ORTHO"; eye.ortho_scale = COLS; seat = bpy.data.objects.new("eye", eye); seat.location = (COLS / 2, -8, ROWS / 2); seat.rotation_euler = (math.pi / 2, 0, 0); bpy.context.collection.objects.link(seat); scene.camera = seat
    scene.render.engine = "CYCLES"; prefs = bpy.context.preferences.addons["cycles"].preferences
    for kind in ("METAL", "OPTIX", "CUDA", "HIP"):
        try: prefs.compute_device_type = kind
        except TypeError: continue
        prefs.get_devices(); scene.cycles.device = "GPU"
        for d in prefs.devices: d.use = True
        break
    scene.cycles.samples, scene.cycles.use_adaptive_sampling, scene.cycles.use_denoising, scene.cycles.max_bounces = samples, False, False, 3
    r = scene.render; r.resolution_x, r.resolution_y, r.film_transparent = COLS * CELL_PX * OVER, ROWS * CELL_PX * OVER, True
    r.image_settings.file_format, r.image_settings.color_mode, r.image_settings.color_depth = "PNG", "RGBA", "8"; scene.view_settings.view_transform = "Standard"
    r.filepath = os.path.join(folder, f"sprays-{season}.png"); bpy.ops.render.render(write_still=True)
    im = np.asarray(Image.open(r.filepath).convert("RGBA"), np.float32) / 255; a = im[..., 3:]; small = np.concatenate([im[..., :3] * a, a], -1).reshape(ROWS * CELL_PX, OVER, COLS * CELL_PX, OVER, 4).mean((1, 3))
    Image.fromarray((spread(small) * 255 + 0.5).astype(np.uint8), "RGBA").save(os.path.join(folder, f"sprays-{season}.webp"), quality=72, alpha_quality=70, method=6, exact=True)


def spread(im):
    """Leaves' colours run on into what is clear around them, or their edges would be dark from afar."""
    out, a = np.zeros_like(im[..., :3]), im[..., 3:]
    left = np.ones_like(a); level, weight = im[..., :3], a
    for _ in range(8):
        size = im.shape[0] // level.shape[0]; wide = lambda v: np.repeat(np.repeat(v, size, 0), size, 1)
        colour, w = wide(level), wide(weight); share = left * np.clip(w * 50, 0, 1); out += share * colour / np.maximum(w, 1e-4); left -= share
        level, weight = (v.reshape(v.shape[0] // 2, 2, v.shape[1] // 2, 2, -1).mean((1, 3)) for v in (level, weight))
    return np.concatenate([out + left * im[..., :3].sum((0, 1)) / a.sum(), a], -1).clip(0, 1)


if __name__ == "__main__":
    folder = sys.argv[1]; os.makedirs(folder, exist_ok=True)
    for season in (sys.argv[3].split(",") if len(sys.argv) > 3 else SEASONS): render(season, folder, int(sys.argv[2]) if len(sys.argv) > 2 else 96)
