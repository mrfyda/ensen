"""What driving cabs are fitted with, for any train: gauges, buttons, keys, toggles, levers, screens, a telephone, a seat.

Each is made in a frame of its own: x to the right, y up the panel (or away from the Driver, on a desktop), z out of it.
"""
from contextlib import contextmanager
import json
import math

import numpy as np

from .kit import Kit, Paint, box, cut, frame_of, grown, lathe, plate, rod, round_rect, smooth_path, tube

BLACK = Paint("#101113", 0.42, 0, 0)
SATIN = Paint("#0c0c0e", 0.34, 0.1, 0)
GLOSS = Paint("#070709", 0.16, 0.1, 0)
RUBBER = Paint("#0a0b0c", 0.92, 0, 0)
STEEL = Paint("#b9bab6", 0.32, 0.45, 0)
DULL = Paint("#75716c", 0.42, 0.4, 0)
BRASS = Paint("#c4b987", 0.36, 0.35, 0)
WHITE = Paint("#eeece2", 0.6, 0, 0)
CREAM, KNOB = Paint("#d3cfc1", 0.5, 0, 0.02), BLACK.but(metal=0.1)
FIXED, SMALL = "room", "parts"


class Frame:
    """A place with its own axes in the cab's metres: x right, y up, z towards the Driver."""

    def __init__(self, at=(0, 0, 0), x=(1, 0, 0), y=(0, 1, 0)):
        x = np.asarray(x, float) / np.linalg.norm(x)
        y = np.asarray(y, float) - x * np.dot(x, y)
        y /= np.linalg.norm(y)
        self.at, self.axes = np.asarray(at, float), np.array([x, y, np.cross(x, y)])

    def move(self, p):
        return np.asarray(p, float) @ self.axes + self.at

    def turn(self, n):
        return np.asarray(n, float) @ self.axes

    def within(self, at=(0, 0, 0), turn=0.0, tilt=0.0, roll=0.0):
        """A frame on this one, turned about its z, then leaned about its x and rolled about its y (radians)."""
        c, s = math.cos(turn), math.sin(turn)
        x, y, z = np.array([c, s, 0]), np.array([-s, c, 0]), np.array([0, 0, 1.0])
        y, z = y * math.cos(tilt) + z * math.sin(tilt), z * math.cos(tilt) - y * math.sin(tilt)
        x = x * math.cos(roll) - z * math.sin(roll)
        return Frame(self.move(at), self.turn(x), self.turn(y))

    @contextmanager
    def on(self, kit):
        """What is added inside `with` is in this frame."""
        own = Kit(kit.fine, kit.least)
        yield own
        kit.merge(own, self.move, self.turn)

    @property
    def matrix(self):
        """Columns: x, y, z, place."""
        return [float(round(v, 6)) for row in (*self.axes, self.at) for v in row]


def desk_frame(x, z, y=0.0, turn=0.0):
    """Lying on a desktop: x right, y away from the Driver, z up."""
    c, s = math.cos(turn), math.sin(turn)
    return Frame((x, y, z), (c, 0, -s), (-s, 0, -c))


class Fittings:
    """What the game has to draw or to move, beside the shapes: `prints` by name, and `moving` parts with their frames; and what light comes in
    by, `windows`, and what stands in its way inside: `screens`, `rods`, and `ledges`, level tops that end at a line."""

    def __init__(self):
        self.prints, self.moving, self.windows, self.screens, self.rods, self.ledges = {}, {}, [], [], [], []

    def _place(self, frame, x0, y0, x1, y1, z):
        f = frame.within(((x0 + x1) / 2, (y0 + y1) / 2, z))
        return dict(at=f.at.round(5).tolist(), x=(f.axes[0] * (x1 - x0) / 2).round(5).tolist(), y=(f.axes[1] * (y1 - y0) / 2).round(5).tolist())

    def window(self, frame, x0, y0, x1, y1, r, z=0.0):
        """An opening whose frame looks into the cab, its corners round."""
        self.windows.append(dict(**self._place(frame, x0, y0, x1, y1, z), round=r))

    def screen(self, frame, x0, y0, x1, y1, z=0.0):
        self.screens.append(self._place(frame, x0, y0, x1, y1, z))

    def rod(self, a, b, r, part=None):
        """Something long that throws a shadow; one of a moving part is in its frame."""
        self.rods.append(dict(a=list(a), b=list(b), r=r, **(dict(part=part) if part else {})))

    def ledge(self, y, line):
        """A level top at `y` that reaches towards the Driver as far as a line of (x, z), its x rising."""
        self.ledges.append(dict(y=y, line=[[round(float(x), 4), round(float(z), 4)] for x, z in line]))

    def print(self, frame, name, at, w, h, round_=False, turn=0.0, z=None):
        f = frame.within((at[0], at[1], at[2] if len(at) > 2 else 0.001), turn)
        self.prints[name] = dict(at=f.at.round(6).tolist(), x=(f.axes[0] * w / 2).round(6).tolist(), y=(f.axes[1] * h / 2).round(6).tolist(), **(dict(round=True) if round_ else {}))


# ── Small things ───────────────────────────────────────────────────────────

def block(k, mesh, at, size, paint, r=0.001):
    (x, y, z), (w, h, d) = at, size
    box(k, mesh, x - w / 2, x + w / 2, y - h / 2, y + h / 2, z - d / 2, z + d / 2, paint, r)


def blanks(k, paint, places, z=0.001, deep=0.002, mesh=SMALL, r=0.0006):
    for x, y, w, h in places:
        block(k, mesh, (x, y, z), (w, h, deep), paint, r)


def bar(kit, mesh, a, b, w, d, paint, r=0.004):
    """A bar with broken edges from one point to another."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    way = b - a
    side = np.cross(way, (0, 0, 1)) if abs(way[2]) < 0.9 * np.linalg.norm(way) else np.array([1.0, 0, 0])
    with Frame((a + b) / 2, side, way).on(kit) as k:
        block(k, mesh, (0, 0, 0), (w, np.linalg.norm(way), d), paint, r)


def cap(k, mesh, at, r, high, paint, n=24, flat=0.35):
    """A dome of radius `r`, `high` at its middle; `flat` of it is upright at its foot."""
    x, y, z = at
    steps = [(r, 0), (r, high * flat)] + [(r * math.cos(t), high * (flat + (1 - flat) * math.sin(t))) for t in np.linspace(0, math.pi / 2, 7)[1:-1]] + [(0, high)]
    lathe(k, mesh, (x, y, z), (0, 0, 1), steps, paint, n, crease=50)


def ball(k, mesh, at, r, paint, n=24):
    lathe(k, mesh, np.asarray(at) - (0, 0, r), (0, 0, 1), [(r * math.sin(t), r - r * math.cos(t)) for t in np.linspace(0, math.pi, 13)], paint, n, crease=180)


def ring(k, mesh, at, r, tube_r, paint, n=36):
    x, y, z = at
    lathe(k, mesh, (x, y, z), (0, 0, 1), [(r + tube_r * math.cos(t), tube_r * math.sin(t)) for t in np.linspace(-math.pi / 2, math.pi / 2, 9)][::1], paint, n, crease=180)
    lathe(k, mesh, (x, y, z), (0, 0, 1), [(r + tube_r * math.cos(t), tube_r * math.sin(t)) for t in np.linspace(math.pi / 2, math.pi * 1.5, 9)], paint, n, crease=180)


def screw(k, x, y, z=0.0, r=0.0033, paint=STEEL):
    """A raised head with its cross cut in."""
    lathe(k, SMALL, (x, y, z), (0, 0, 1), [(r, 0), (r * 0.98, r * 0.18), (r * 0.8, r * 0.38), (r * 0.45, r * 0.5), (0, r * 0.52)], paint, 16, crease=60)
    a = x * 40 + y * 17
    for t in (a, a + math.pi / 2):
        c, s, l, w, h = math.cos(t), math.sin(t), r * 0.55, r * 0.11, z + r * 0.54
        k.add(SMALL, [(c * u - s * v + x, s * u + c * v + y, h) for u, v in ((-l, -w), (l, -w), (l, w), (-l, w))], [(0, 1, 2, 3)], RUBBER)


def gauge(k, fit, frame, name, x, y, r, face, hands, hub=BLACK, bezel=SATIN):
    """A round instrument: its rim, its face for the game to draw, its hands to turn, its glass. A hand is (paint, from, to, width, tail) in radii of the face."""
    rim = [(r, 0), (r, 0.0035), (r * 0.985, 0.0062), (r * 0.955, 0.0078), (r * 0.915, 0.0078), (r * 0.885, 0.0066), (face + 0.0012, 0.0048), (face, 0.0010)]
    lathe(k, SMALL, (x, y, 0), (0, 0, 1), rim, bezel, 72, crease=30)
    fit.print(frame, f"dial-{name}", (x, y, 0.0012), 2.01 * face, 2.01 * face, True)
    lathe(k, SMALL, (x, y, 0.003), (0, 0, 1), [(face * 0.16, 0), (face * 0.155, 0.0016), (face * 0.12, 0.0022), (0, 0.0022)], hub, 28)
    lathe(k, "glass", (x, y, 0.0056), (0, 0, 1), [(face * 1.02, 0), (0, 0.0002)], SATIN, 48, crease=180)
    made = []
    for i, (paint, a, b, w, tail) in enumerate(hands):
        own, a, b, h, t = Kit(), a * face, b * face, w * face, tail * face
        shape = [(a, -h), (b - 2 * h, -h), (b, 0), (b - 2 * h, h), (a, h)]
        plate(own, "hand", shape, 0.0005, lambda u, v, q: np.c_[u, v, q], paint, edge=0.0001)
        if tail:
            plate(own, "hand", [(0, -h * 0.8), (0, h * 0.8), (-t, h * 2.2), (-t, -h * 2.2)], 0.0005, lambda u, v, q: np.c_[u, v, q], paint, edge=0.0001)
        made.append(own)
        fit.moving[f"hand-{name}-{i}"] = (own, frame.within((x, y, 0.0022 + 0.0007 * i)))
    return made


def instrument(k, fit, frame, name, x, y, r, face, hands, deep=0.0135, start=0.0):
    """A dial set back in a black bezel, with no hub: what it says in its middle can be read."""
    rim = [(r, 0), (r, deep * 0.45), (r * 0.978, deep * 0.8), (r * 0.93, deep), (r * 0.875, deep * 0.94), (r * 0.83, deep * 0.68), (face, deep * 0.6), (face, 0.0008)]
    lathe(k, SMALL, (x, y, start), (0, 0, 1), rim, SATIN.but(rough=0.24), 84, crease=30)
    fit.print(frame, f"dial-{name}", (x, y, start + 0.0014), 2.01 * face, 2.01 * face, True)
    sheet_of(k, round_rect(x - face * 1.02, y - face * 1.02, x + face * 1.02, y + face * 1.02, face, 10), (), BLACK, SMALL, start + 0.0006)
    lathe(k, "glass", (x, y, start + deep * 0.62), (0, 0, 1), [(face * 1.02, 0), (0, 0.0002)], SATIN, 48, crease=180)
    for i, (paint, shape, z) in enumerate(hands):
        own = Kit()
        plate(own, "hand", shape, 0.0005, up(0), paint, edge=0.0001)
        fit.moving[f"hand-{name}-{i}"] = (own, frame.within((x, y, start + z)))


def button(k, x, y, paint, r=0.0178):
    """A domed lens in a black bezel."""
    lathe(k, SMALL, (x, y, 0), (0, 0, 1), [(r, 0), (r, 0.0016), (r * 0.96, 0.0032), (r * 0.8, 0.0036), (r * 0.75, 0.0014)], SATIN, 40)
    cap(k, SMALL, (x, y, 0.0010), r * 0.76, 0.0036, paint, 36, 0.12)


def key(k, x, y, w, h, z, paint, deep=0.0032):
    """A key cap: its edges fall away to its foot."""
    lo, hi = round_rect(-w / 2, -h / 2, w / 2, h / 2, 0.0014, 3), round_rect(-w / 2 + 0.0011, -h / 2 + 0.0011, w / 2 - 0.0011, h / 2 - 0.0011, 0.0012, 3)
    n, points = len(lo), np.vstack([np.c_[lo, np.full(len(lo), z)], np.c_[hi, np.full(len(hi), z + deep)]]) + (x, y, 0)
    k.add(SMALL, points, [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)] + [(n, n + i, n + i + 1) for i in range(1, n - 1)], paint, crease=70)


def toggle(k, x, y, lean=0.12, paint=STEEL):
    """A miniature toggle switch with its nut and washer."""
    lathe(k, SMALL, (x, y, 0), (0, 0, 1), [(0.0078, 0), (0.0078, 0.0008), (0.0062, 0.0009)], paint, 24)
    lathe(k, SMALL, (x, y, 0.0008), (0, 0, 1), [(0.0062, 0), (0.0062, 0.0026), (0.0054, 0.0032), (0.0036, 0.0032), (0.0034, 0.0048), (0.0022, 0.0050)], paint, 6, crease=20)
    top = np.array((x, y + 0.012 * lean, 0.0145))
    rod(k, SMALL, (x, y, 0.004), top, 0.0018, paint, 12, r1=0.0024)
    ball(k, SMALL, top, 0.0040, paint, 14)


def worn_plate(k, mesh, outline, thick, paint, rim, wide=0.0045, z=0.0, holes=(), edge=0.0008):
    """A plate on a desk whose paint has come off along its rim: `rim` is the paint there, whose wear says how much of it is gone."""
    outline = np.asarray(outline, float)
    outline = outline if _turns(outline) > 0 else outline[::-1]
    inner = grown(outline, -wide)
    put = lambda u, v, h: np.c_[u, v, h + z]
    plate(k, mesh, inner, thick, put, paint, holes, edge=0.00001)
    n, top = len(outline), grown(outline, -edge)
    rings = np.vstack([np.c_[outline, np.full(n, z)], np.c_[outline, np.full(n, z + thick - edge)], np.c_[top, np.full(n, z + thick)], np.c_[inner, np.full(n, z + thick)]])
    k.add(mesh, rings, [(r * n + i, r * n + (i + 1) % n, (r + 1) * n + (i + 1) % n, (r + 1) * n + i) for r in range(3) for i in range(n)], rim, crease=50)


def _turns(p):
    q = np.roll(p, -1, 0)
    return (p[:, 0] * q[:, 1] - q[:, 0] * p[:, 1]).sum()


def sheet(k, outline, paint, mesh=FIXED, z=0.0):
    v, f = cut(np.asarray(outline, float) if _turns(np.asarray(outline, float)) > 0 else np.asarray(outline, float)[::-1])
    p = np.c_[v, np.full(len(v), z)]
    n = np.cross(p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]])[:, 2]
    k.add(mesh, p, [tuple(t) if s > 0 else tuple(t[::-1]) for t, s in zip(f, n)], paint)


def sheet4(k, tl, tr, bl, br, paint, mesh=FIXED):
    k.add(mesh, [bl, br, tr, tl], [(0, 1, 2, 3)], paint)


def sheet_of(k, outline, holes, paint, mesh, z):
    v, f = cut(np.asarray(outline, float), holes)
    p = np.c_[v, np.full(len(v), z)]
    n = np.cross(p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]])[:, 2]
    k.add(mesh, p, [tuple(t) if s > 0 else tuple(t[::-1]) for t, s in zip(f, n)], paint)


up = lambda z0: lambda u, v, h: np.c_[u, v, h + z0]            # where `plate` puts an outline, lying `z0` over its frame


def sweep(k, mesh, path, sizes, side, paint, r=0.35, steps=4, smooth=6):
    """A rounded bar whose width (along `side`) and depth change along a curve: a handset, an arm rest."""
    p = smooth_path(path, smooth)
    at = np.linspace(0, 1, len(sizes))
    s = np.linspace(0, 1, len(p))
    w, d = np.interp(s, at, [v[0] for v in sizes]), np.interp(s, at, [v[1] for v in sizes])
    along = np.gradient(p, axis=0)
    along /= np.linalg.norm(along, axis=1, keepdims=True)
    side = np.asarray(side, float) / np.linalg.norm(side)
    rows, unit_ = [], round_rect(-0.5, -0.5, 0.5, 0.5, r, steps)
    for q, a, wide, deep in zip(p, along, w, d):
        u = side - a * np.dot(a, side)
        u /= np.linalg.norm(u)
        v = np.cross(a, u)
        rows.append(q + unit_[:, :1] * wide * u + unit_[:, 1:] * deep * v)
    n, m = len(unit_), len(rows)
    faces = [(i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j) for i in range(m - 1) for j in range(n)]
    faces += [(0, i + 1, i) for i in range(1, n - 1)] + [((m - 1) * n, (m - 1) * n + i, (m - 1) * n + i + 1) for i in range(1, n - 1)]
    k.add(mesh, np.vstack(rows), faces, paint, crease=48)


def coiled_cord(k, path, paint, turns=60, coil=0.0085, wire=0.0021):
    """A telephone's cord, wound along a curve."""
    centre = smooth_path(path, 40)
    long = np.r_[0, np.cumsum(np.linalg.norm(np.diff(centre, axis=0), axis=1))]
    t = np.linspace(0, 1, turns * 9 + 1)
    p = np.stack([np.interp(t * long[-1], long, centre[:, i]) for i in range(3)], 1)
    along = np.gradient(p, axis=0)
    along /= np.linalg.norm(along, axis=1, keepdims=True)
    _, u, _ = frame_of(along[0])
    out = []
    for i, (q, a) in enumerate(zip(p, along)):
        u = u - a * np.dot(u, a)
        u /= np.linalg.norm(u)
        w = i / 9 * 2 * math.pi
        out.append(q + coil * (math.cos(w) * u + math.sin(w) * np.cross(a, u)))
    tube(k, SMALL, out, wire, paint, 6, 0)


def grip(k, mesh, at, profile, paint, n=40):
    """A turned handle, its axis upright in its frame's y."""
    lathe(k, mesh, at, (0, 1, 0), profile, paint, n, crease=40)


def slot_with_brushes(k, x, mid, long, paint, wide=0.021, z=0.0):
    """The slot a lever moves in, closed by two rows of bristles, between two strips."""
    rng = np.random.default_rng(5)
    k.add(FIXED, [(x - wide / 2, mid - long / 2, z + 0.0002), (x + wide / 2, mid - long / 2, z + 0.0002), (x + wide / 2, mid + long / 2, z + 0.0002), (x - wide / 2, mid + long / 2, z + 0.0002)], [(0, 1, 2, 3)], RUBBER)
    hair = Paint("#4d443c", 0.95, 0, 0)
    for side in (-1, 1):
        for y in np.arange(mid - long / 2 + 0.001, mid + long / 2, 0.0011):
            a, reach, up = rng.normal(0, 0.28), wide * rng.uniform(0.42, 0.6), rng.uniform(0.0006, 0.0026)
            root, tip = np.array((x + side * wide / 2, y, z + 0.0012)), np.array((x + side * (wide / 2 - reach), y + reach * a, z + up))
            w = np.array((0, 0.0005, 0))
            k.add(SMALL, [root - w, root + w, tip + w * 0.6, tip - w * 0.6], [(0, 1, 2, 3)[::side]], hair)
        block(k, FIXED, (x + side * (wide / 2 + 0.0035), mid, z + 0.0009), (0.007, long + 0.012, 0.0022), paint, 0.0005)


def screen(k, fit, frame, name, at, w, h, bezel, paint, deep=0.05, below=0.0, z=0.0):
    """A flat monitor: a case, a sunk bezel, its glass. `bezel` is left, bottom, right, top."""
    l, b, r, t = bezel
    x, y = at
    put = lambda u, v, q: np.c_[u, v, q + z - deep]
    plate(k, FIXED, round_rect(x - w / 2 - l, y - h / 2 - b, x + w / 2 + r, y + h / 2 + t, 0.006), deep, put, paint, [round_rect(x - w / 2 - 0.004, y - h / 2 - 0.004, x + w / 2 + 0.004, y + h / 2 + 0.004, 0.002)], edge=0.004, back=True)
    k.add(FIXED, [(x + s * (w / 2 + 0.005), y + t_ * (h / 2 + 0.005), z - 0.007) for s, t_ in ((-1, -1), (1, -1), (1, 1), (-1, 1))], [(0, 1, 2, 3)], GLOSS.but(colour="#0b0d12", rough=0.2))
    k.add("glass", [(x + s * w / 2, y + t_ * h / 2, z - 0.0055) for s, t_ in ((-1, -1), (1, -1), (1, 1), (-1, 1))], [(0, 1, 2, 3)], SATIN)


def protection_panel(kit, fit, own):
    """The unit that watches the speed (Convel), the same in every cab: 0.601 m long, from its strip's left end 2 mm left of 0, between 0.2185 and 0.2530 up; its pictures, `strip`, over it.
    MEASURED on the UTE 2240 off "Cabine das CP 2240.jpg" on Wikimedia Commons."""
    with own.on(kit) as k:
        block(k, FIXED, (0.2985, 0.2578, 0.0045), (0.6015, 0.0105, 0.009), BLACK, 0.0008)
        holes = [(0.0171, 0.0333, 0.2263, 0.2515), (0.0494, 0.0794, 0.2293, 0.2490), (0.1552, 0.1911, 0.2293, 0.2490), (0.2022, 0.2185, 0.2255, 0.2520), (0.2274, 0.2441, 0.2255, 0.2520), (0.3589, 0.3744, 0.2255, 0.2515)]
        cream = round_rect(-0.002, 0.2185, 0.5990, 0.2530, 0.001)
        plate(k, FIXED, cream, 0.0075, up(0), CREAM, [round_rect(a, c, b, d, 0.0008, 2) for a, b, c, d in holes], edge=0.0006)
        sheet_of(k, cream, (), RUBBER, FIXED, 0.003)
        for i, (a, b, c, d) in enumerate(holes):
            x, y = (a + b) / 2, (c + d) / 2
            if i in (1, 2):
                block(k, SMALL, (x, y, 0.0056), (b - a - 0.001, d - c - 0.001, 0.0024), GLOSS if i == 1 else Paint("#0c2620", 0.16, 0, 0), 0.0004)
            else:
                with Frame((x, y - 0.0045, 0.0055)).within(tilt=0.16).on(k) as s:
                    block(s, SMALL, (0, 0, 0), (b - a - 0.0022, 0.0125, 0.006), BLACK, 0.0012)
        # Clear lamps in their rings: unlit faintly red, yellow and green, in two photographs of the 2240 and one of the 5600.
        for x, colour in ((0.0997, "#5c2f2c"), (0.1175, "#6b5636"), (0.1353, "#3c5450")):
            lathe(k, SMALL, (x, 0.2393, 0.0074), (0, 0, 1), [(0.0052, 0), (0.0052, 0.0012), (0.0043, 0.0020)], DULL, 22)
            lathe(k, SMALL, (x, 0.2393, 0.0074), (0, 0, 1), [(0.0043, 0.0020), (0.0022, 0.0018), (0.0018, 0.0006), (0, 0.0006)], Paint(colour, 0.3, 0, 0), 22)
        block(k, SMALL, (0.2621, 0.2370, 0.0095), (0.0165, 0.0178, 0.0056), BLACK, 0.0008)
        block(k, SMALL, (0.2882, 0.2370, 0.0095), (0.0168, 0.0180, 0.0056), Paint("#8c2a26", 0.36, 0, 0), 0.0008)
        for x, turn in ((0.3126, 0.6), (0.3393, -0.5)):
            lathe(k, SMALL, (x, 0.2367, 0.0074), (0, 0, 1), [(0.0116, 0), (0.0116, 0.0050), (0.0109, 0.0078), (0.0098, 0.0086), (0, 0.0086)], KNOB, 36)
            with Frame((x, 0.2367, 0.0160)).within(turn=turn).on(k) as s:
                block(s, SMALL, (0, 0, 0.0022), (0.0046, 0.0205, 0.0052), KNOB, 0.0014)
                block(s, SMALL, (0, 0.0066, 0.0050), (0.0010, 0.0060, 0.0004), WHITE, 0.0001)
        # Wheels to set the train's figures by, behind windows in a black strip.
        windows = [(0.3925, 0.4175), (0.4295, 0.4445), (0.4535, 0.4815), (0.4915, 0.5305), (0.5415, 0.5545)]
        plate(k, FIXED, round_rect(0.3845, 0.2238, 0.5590, 0.2485, 0.0008), 0.0028, up(0.0072), BLACK, [round_rect(a, 0.2292, b, 0.2432, 0.0005, 2) for a, b in windows], edge=0.0004)
        for a, b in windows:
            n = max(1, round((b - a) / 0.0125))
            for i in range(n):
                x0, x1 = a + (b - a) * i / n, a + (b - a) * (i + 1) / n
                lathe(k, SMALL, (x0 + 0.0004, 0.2362, 0.0005), (1, 0, 0), [(0, 0), (0.0080, 0), (0.0084, 0.0006), (0.0084, x1 - x0 - 0.0014), (0.0080, x1 - x0 - 0.0008), (0, x1 - x0 - 0.0008)], BLACK, 20, crease=20)
        fit.print(own, "wheels", (0.4735, 0.2362, 0.0094), 0.166, 0.0110)
        fit.print(own, "strip", (0.2985, 0.2578, 0.0093), 0.595, 0.0090)
        for x, y in ((0.5763, 0.2363), (0.3795, 0.2455), (0.3795, 0.2265)):
            screw(k, x, y, 0.0074, 0.0030)


def save(fit, path, **more):
    path.write_text(json.dumps(dict(
        prints=fit.prints, moving={n: f.matrix for n, (_, f) in fit.moving.items()}, windows=fit.windows, screens=fit.screens, rods=fit.rods, ledges=fit.ledges, **more)))
