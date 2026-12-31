"""What is written on every car, as flat shapes in the paint of its body, so that no picture has to be drawn for it: its number and the small signs on the glass."""
import bpy
import numpy as np

from lib.kit import Paint

from plan import *  # noqa: F403

INK, WHITE, BAN = Paint("#1d2023", 0.6, 0, 0.3), Paint("#dfe1df", 0.5, 0, 0.2), Paint("#b3262c", 0.5, 0, 0.2)
UNITS = (3427, 3423)                                        # those the game has: 90 94 5 003477-4 and 003473-3 stand on their leading cars
ADDED = {"pantograph": 100, "plain": 150}                   # ASSUMED: what the numbers of the cars between are, over that of the Unit


def arc(cx, cy, rx, ry, a, b, n=7):
    t = np.radians(np.linspace(a, b, n))
    return np.c_[cx + rx * np.cos(t), cy + ry * np.sin(t)]


# Figures as strokes in a box one high, of the narrow upright kind photographed; `None` lifts the pen.
FIGURES = {
    "0": [np.vstack([arc(.25, .72, .20, .23, 0, 180), arc(.25, .28, .20, .23, 180, 360), [(.45, .72)]])],
    "1": [[(.12, .76), (.30, .95), (.30, .05)]],
    "2": [np.vstack([arc(.25, .72, .20, .23, 170, -35), [(.05, .05), (.46, .05)]])],
    "3": [arc(.24, .73, .19, .22, 160, -88), arc(.24, .28, .21, .23, 88, -160)],
    "4": [[(.34, .05), (.34, .95), (.03, .30), (.48, .30)]],
    "5": [np.vstack([[(.42, .95), (.10, .95), (.08, .55)], arc(.24, .32, .21, .27, 120, -150)])],
    "6": [arc(.25, .30, .20, .25, 0, 360, 13), [(.05, .32), (.12, .62), (.34, .95)]],
    "7": [[(.04, .95), (.46, .95), (.18, .05)]],
    "8": [arc(.25, .73, .17, .22, 0, 360, 13), arc(.25, .28, .21, .23, 0, 360, 13)],
    "9": [arc(.25, .70, .20, .25, 0, 360, 13), [(.45, .68), (.38, .38), (.16, .05)]],
    "-": [[(.06, .42), (.38, .42)]],
    " ": [],
}


def check_digit(digits):
    """The last figure of a number on the UIC's list."""
    return (10 - sum(sum(map(int, str(int(d) * (1 if i % 2 else 2)))) for i, d in enumerate(reversed(digits))) % 10) % 10


def number(kit, skin, mesh, own, at, y):
    """Its number on a side, read from outside; `at` is where it begins, its last six figures underlined."""
    six = f"{own:06d}"
    x, high, wide = 0.0, 0.080, 0.0092
    for i, ch in enumerate(f"90 94 5 {six}-{check_digit('90945' + six)}"):
        for stroke in FIGURES[ch]:
            p = np.asarray(stroke, float) * [0.86, 1] * high + [x, 0]
            skin.sweep(kit, mesh, np.c_[at + skin.side * p[:, 0], y + p[:, 1]][::skin.side], [(-wide / 2, 0.0016), (wide / 2, 0.0016)], INK, closed=False)
        if i == 7:
            x0 = x + 0.044 * 0.5
        x += {"-": 0.040, " ": 0.034}.get(ch, 0.0545)
        if i == 13:
            skin.sweep(kit, mesh, np.array([(at + skin.side * x0, y - 0.018), (at + skin.side * (x - 0.010), y - 0.018)])[::skin.side], [(-0.0025, 0.0016), (0.0025, 0.0016)], INK, closed=False)


def ribbon(kit, skin, path, wide, paint, h, closed=False):
    path = np.asarray(path, float)
    skin.sweep(kit, "body", path if closed else path[::skin.side], [(-wide / 2, h), (wide / 2, h)], paint, closed=closed)


def smoke(kit, skin, x, y, h):
    """No smoking: a cigarette under a red bar."""
    X = lambda p: np.asarray(p, float) * [skin.side, 1] + [x, y]
    ribbon(kit, skin, X([(-0.041, -0.016), (0.041, -0.016)]), 0.019, WHITE, h)
    for d in (-0.006, 0.0, 0.006):
        ribbon(kit, skin, X([(-0.022 + d, 0.044), (-0.016 + d, 0.028), (0.008 + d, 0.018), (0.024 + d, 0.006), (0.026 + d, -0.002)]), 0.0032, WHITE, h)
    ribbon(kit, skin, X([(0.042, 0.042), (-0.042, -0.042)]), 0.008, BAN, h + 0.0006)
    ribbon(kit, skin, arc(x, y, 0.061, 0.061, 0, 360, 25)[:-1], 0.008, BAN, h + 0.0006, closed=True)


def cooled(kit, skin, x, y, h):
    """That the car is cooled: a sun, two flakes of snow, and so in words."""
    X = lambda p: np.asarray(p, float) * [skin.side, 1] + [x, y]
    ribbon(kit, skin, arc(x, y, 0.019, 0.019, 0, 360, 17)[:-1], 0.007, WHITE, h, closed=True)
    for t in np.arange(10) * np.pi / 5:
        d = np.array([np.cos(t), np.sin(t)])
        ribbon(kit, skin, X([d * 0.022, d * 0.031]), 0.008, WHITE, h)
    for cx, cy, r in ((0.020, 0.046, 0.014), (0.038, 0.018, 0.007)):
        for t in np.arange(3) * np.pi / 3 + 0.5:
            d = np.array([np.cos(t), np.sin(t)]) * r
            ribbon(kit, skin, X([(cx, cy) - d, (cx, cy) + d]), r / 4, WHITE, h)
    words(kit, skin, "Veículo Climatizado", X([(0.050, 0.030)])[0], 0.0215, 0.185, h)


def words(kit, skin, text, at, high, wide, h):
    """Small print in the letters Blender brings along."""
    curve = bpy.data.curves.new("words", "FONT")
    curve.body, curve.size, curve.resolution_u = text, high, 1
    ob = bpy.data.objects.new("words", curve)
    bpy.context.scene.collection.objects.link(ob)
    mesh = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    p = np.array([v.co[:2] for v in mesh.vertices])
    faces = [tuple(f.vertices) for f in mesh.polygons]
    bpy.data.objects.remove(ob)
    p = p * [wide / np.ptp(p[:, 0]), 1]
    q = np.c_[at[0] + skin.side * p[:, 0], at[1] + p[:, 1]]
    tri = [t for f in faces for t in ([f] if len(f) == 3 else [(f[0], f[i], f[i + 1]) for i in range(1, len(f) - 1)])]
    kit.add("body", skin.at(q[:, 0], q[:, 1], h), tri, WHITE, skin.normal(q[:, 0], q[:, 1]))
