"""The two sides of a car, from the skirt to the edge of its roof: a band of flush black glass between doors, and the livery."""
import numpy as np

from lib.kit import box, grid, grown, lathe, rod, round_rect, rounded
from lib.skin import Skin

from plan import *  # noqa: F403
import writing

GLASS_H = -0.0045


def car_side(kit, car, side):
    p, skin = CARS[car], Skin(side, half)
    x0, x1 = GAP, p["to"]
    d0, d1 = DOORS
    tall = INNER[1 if side > 0 else 0]
    holes = []

    # ── The band of glass, in three runs between the doors ──
    runs = [(x0, d0 - DOOR_HALF), (d0 + DOOR_HALF, d1 - DOOR_HALF), (d1 + DOOR_HALF, x1)]
    for k, (a, b) in enumerate(runs):
        band = [(a, SILL), (b, SILL), (b, HEAD), (a, HEAD)]
        if k == 1:                                          # one pane goes up into the roof's bend
            band = [(a, SILL), (b, SILL), (b, HEAD), (tall[1], HEAD), (tall[1], TALL), (tall[0], TALL), (tall[0], HEAD), (a, HEAD)]
        band = np.array(band, float)
        holes.append(band)
        glazing(kit, skin, a, b, tall if k == 1 else None, 11 * k + 3 * side)
        skin.sweep(kit, "body", band, [(-0.006, GLASS_H - 0.004), (-0.005, -0.0005), (0.0, 0.0)], TRIM, crease=60)
    for d in DOORS:
        holes.append(door(kit, skin, d, side, car == "end" and d == d1))

    # ── The sheet, its joints and its colours ──
    for x in SEAMS:
        for a, b in ((FOOT, SILL - 0.001), (HEAD + 0.001, EDGE)):
            if a > 2 and tall[0] - 0.01 < x < tall[1] + 0.01:
                a = TALL + 0.02
            holes.append(skin.slot(kit, "body", x - 0.004, a, x + 0.004, b, GAP_, deep=0.010))
    for d in DOORS:
        for s in (-1, 1):
            x = d + s * (DOOR_HALF + 0.003)
            holes.append(skin.slot(kit, "body", x - 0.004, DOOR_Y[1] + 0.045, x + 0.004, EDGE, GAP_, deep=0.010))
    zones = [(rect(a, HEAD, b, 5), YELLOW) for a, b in ((-1, d0 + DOOR_HALF + 0.003), (d1 - DOOR_HALF - 0.003, 19))]
    outline = [(x0, FOOT), (x1, FOOT), (x1, EDGE), (x0, EDGE)]
    skin.panel(kit, "body", outline, SILVER, holes, zones, step=(1.6, 0.5), levels=BENDS)
    lip(kit, skin, x0, x1, SILVER)
    if car == "end":
        cab_side(kit, skin, side)
    skirt(kit, car, side)
    marks(kit, skin, car, side)


def rect(x0, y0, x1, y1):
    return np.array([(x0, y0), (x1, y0), (x1, y1), (x0, y1)], float)


def lip(kit, skin, a, b, paint):
    """Its foot turns in."""
    n = 2 if b - a < 3 else 4
    x = np.linspace(a, b, n)
    row = lambda y, z: np.c_[x, np.full(n, y), np.full(n, skin.side * z)]
    grid(kit, "body", np.stack([row(FOOT, float(half(FOOT))), row(FOOT - 0.008, float(half(FOOT)) - 0.012), row(FOOT - 0.008, 1.40)]), paint.but(grime=1), out=(0, -1, 0), crease=40, whole=True)


def glazing(kit, skin, a, b, tall, seed):
    """Clear panes and black ones side by side, flush, with a thin joint between them."""
    rng = np.random.default_rng(seed + 50)
    panes = sorted(w for w in (*OUTER, *HOPPERS, *(INNER if tall else ())) if w[0] > a - 0.01 and w[1] < b + 0.3)
    edges = [a, *(x for w in panes for x in w if a < x < b), b]
    clear = lambda u0, u1: any(w[0] - 0.01 < (u0 + u1) / 2 < w[1] + 0.01 for w in panes)
    for u0, u1 in zip(edges, edges[1:]):
        up = TALL if tall and abs(u0 - tall[0]) < 0.01 else HEAD
        pane = rect(u0 + (0.004 if u0 > a else 0), SILL, u1 - (0.004 if u1 < b else 0), up)
        if not clear(u0, u1):
            skin.panel(kit, "body", pane, BAND, h=GLASS_H, step=(3, 2))
            continue
        before = len(kit.meshes.get("glass", []))
        skin.panel(kit, "glass", pane, None, h=GLASS_H, step=(3, 0.6), levels=BENDS)
        lean = rng.normal(0, 0.005, 2)                      # no two hang quite true
        for i in range(before, len(kit.meshes["glass"])):
            points, faces, paint, normals, crease = kit.meshes["glass"][i]
            n = normals + np.array([lean[0], lean[1], 0])
            kit.meshes["glass"][i] = (points, faces, paint, n / np.linalg.norm(n, axis=1, keepdims=True), crease)
        # The black border printed on it.
        ink = BAND.but(colour="#0a0b0d")
        skin.sweep(kit, "body", pane, [(-0.022, GLASS_H + 0.0012), (0.0, GLASS_H + 0.0012)], ink)
        if up == TALL:
            skin.sweep(kit, "body", [(u0, HEAD), (u1, HEAD)], [(-0.012, GLASS_H + 0.0014), (0.012, GLASS_H + 0.0014)], ink, closed=False)
        if any(abs(u0 - w[0]) < 0.01 for w in HOPPERS):
            hopper(kit, skin, u0, u1)
    for x in edges[1:-1]:
        up = TALL if tall and min(abs(x - t) for t in tall) < 0.01 else HEAD
        skin.sweep(kit, "body", [(x, SILL), (x, up)], [(-0.0045, GLASS_H - 0.001), (-0.0045, GLASS_H + 0.0016), (0.0045, GLASS_H + 0.0016), (0.0045, GLASS_H - 0.001)], Paint("#4a4e51", 0.55, 0.1, 0.5), closed=False)


def hopper(kit, skin, u0, u1):
    """The light that tips in over a fixed pane, in a deep black frame with a bright bar under it."""
    frame, light = rounded(rect(u0 + 0.006, 2.455, u1 - 0.006, HEAD - 0.006), 0.012, 2), rounded(rect(u0 + 0.105, 2.498, u1 - 0.105, 2.785), 0.02, 3)
    black = Paint("#111316", 0.35, 0, 0.35)
    skin.plate(kit, "body", frame, 0.007, black, GLASS_H + 0.001, holes=[light], edge=0.003)
    skin.sweep(kit, "body", light, [(-0.002, GLASS_H), (-0.002, 0.002), (0.004, 0.0045), (0.012, 0.0045), (0.014, 0.002)], black.but(rough=0.5))
    skin.sweep(kit, "body", [(u0 + 0.02, 2.468), (u1 - 0.02, 2.468)], [(-0.006, 0.002), (-0.005, 0.010), (0.005, 0.010), (0.006, 0.002)], STEEL.but(rough=0.4), closed=False, capped=True)


# ── Doors ──────────────────────────────────────────────────────────────────

def door(kit, skin, d, side, first):
    """Two leaves that swing out a little and slide apart, with half a red disc on each; the step under them, rail and lamp over them. `first` is the one next to the cab, which has a second button."""
    y0, y1 = DOOR_Y
    opening = rect(d - DOOR_HALF, y0, d + DOOR_HALF, y1)
    name = "right" if side > 0 else "left"
    flat = Skin(side, lambda y: np.full_like(np.asarray(y, float), HALF_M - DOOR_IN))
    skin.sweep(kit, "body", opening, [(-0.030, -0.120), (-0.030, -0.072), (-0.004, -0.066), (0.0, 0.0)], RUBBER, crease=50)
    ahead_low = d > 7                                       # on which leaf the lower half of the disc is
    for s in (-1, 1):
        mesh = f"door-{name}-{'ahead' if s > 0 else 'behind'}"
        a, b = sorted((d + s * 0.036, d + s * (DOOR_HALF - 0.008)))
        leaf = rounded(rect(a, y0 + 0.010, b, y1 - 0.006), 0.006, 2)
        light = rounded(rect(*sorted((d + s * 0.203, d + s * 0.543))[:1], 1.822, sorted((d + s * 0.203, d + s * 0.543))[1], 2.894), 0.010, 2)
        cy = DISC_Y[1] if (s > 0) == ahead_low else DISC_Y[0]
        t = np.linspace(-np.pi / 2, np.pi / 2, 37 if kit.fine > 0.5 else 19)
        disc = np.c_[d + s * DISC * np.cos(t), cy + DISC * np.sin(t)]
        disc = np.vstack([disc, [(d - s * 0.1, cy + DISC), (d - s * 0.1, cy - DISC)]])
        disc = disc if s > 0 else disc[::-1]
        hole = grown(light, 0.010)
        flat.panel(kit, mesh, grown(leaf, -0.003), YELLOW, [hole], [(disc, RED)], step=(1, 0.7))
        flat.sweep(kit, mesh, leaf, [(-0.003, 0.0), (0.0, -0.003), (0.0, -0.038)], YELLOW.but(grime=0.8), crease=60)
        flat.sweep(kit, mesh, light, [(0.0, -0.038), (0.0, 0.0012), (0.002, 0.002), (0.010, 0.0005), (0.011, -0.002)], RUBBER, crease=60)
        flat.panel(kit, f"{mesh}-glass", light, None, h=-0.003, step=(3, 2))
        back = Skin(side, lambda y: np.full_like(np.asarray(y, float), HALF_M - DOOR_IN - 0.038))
        back.turn = -side
        back.panel(kit, mesh, leaf, SILVER.but(grime=0.3), [light], step=(3, 3))
        # Its soft edge, which meets the other's.
        e0, e1 = sorted((d + s * 0.0015, d + s * 0.036))
        flat.plate(kit, mesh, rect(e0, y0 + 0.010, e1, y1 - 0.006), 0.034, RUBBER, -0.030, edge=0.006)
        if s > 0:                                           # and a tongue behind that one, so that no light comes between them
            flat.plate(kit, mesh, rect(d - 0.02, y0 + 0.012, d + 0.02, y1 - 0.008), 0.004, RUBBER, -0.036, edge=0.001, back=True)
        if s == -side:                                      # the buttons, on the leaf at the left as one stands before it
            for y, face in ((1.915, "#c9b45a"), *(((1.713, "#2f62a8"),) if first else ())):
                o, n = flat.at(d + s * 0.131, y), flat.normal(0, y)
                lathe(kit, mesh, o, n, [(0.044, 0), (0.043, 0.007), (0.036, 0.010), (0.028, 0.008)], Paint("#c4c2b6" if y > 1.8 else "#3b6fb4", 0.35, 0.1, 0.3), 20)
                lathe(kit, mesh, o, n, [(0.028, 0.006), (0.022, 0.010), (0, 0.011)], Paint(face, 0.3, 0, 0.3), 14)

    z = lambda h: side * (HALF_M + h)
    dark = Paint("#15171a", 0.55, 0.1, 0.6)
    # The rail its leaves hang from, and the lamp over it: orange, lit while they are open.
    q = float(half(DOOR_Y[1] + 0.03)) * side
    box(kit, "body", d - 0.93, d + 0.93, 3.158, 3.181, q - side * 0.02, z(0.040), dark, 0.004)
    lx = d - side * 0.008
    depth = side * float(half(3.27))
    box(kit, "body", lx - 0.052, lx + 0.052, 3.194, 3.346, depth - side * 0.03, z(0.018), YELLOW, 0.006)
    box(kit, "body", lx - side * 0.066 - 0.010, lx - side * 0.066 + 0.010, 3.180, 3.350, depth - side * 0.03, z(0.012), dark, 0.003)
    box(kit, "body", lx + side * 0.024 - 0.012, lx + side * 0.024 + 0.012, 3.214, 3.238, z(0.0), z(0.0215), GAP_, 0.002)
    lens = [[(lx - side * 0.020 + a, y, z(0.0195)) for a in (-0.021, 0.021)] for y in (3.276, 3.322)]
    grid(kit, f"lens-door-{name}{'10'[d < 7]}", lens, Paint("#d9641a", 0.25, 0, 0.1), out=(0, 0, side), whole=True)
    grid(kit, "body", np.array(lens) - [0, 0, side * 0.0008], Paint("#b4531c", 0.25, 0, 0.2), out=(0, 0, side), whole=True)
    # The step that folds down, between its brackets.
    grey = SKIRTING.but(grime=0.9)
    box(kit, "body", d - 0.655, d + 0.655, 0.768, 1.006, z(-0.10), z(0.022), grey, 0.006)
    box(kit, "body", d - 0.640, d + 0.640, 1.006, 1.012, z(-0.10), z(0.016), STEEL.but(rough=0.5, grime=0.9), 0.002)
    if kit.fine > 0.5:
        for s in (-1, 1):
            rod(kit, "body", (d + s * 0.735, 1.00, z(0.004)), (d + s * 0.675, 0.775, z(0.026)), 0.016, STEEL.but(rough=0.45, grime=0.8), 8)
            box(kit, "body", d + s * 0.70 - 0.05, d + s * 0.70 + 0.05, 0.745, 0.775, z(-0.12), z(0.03), dark, 0.004)
    box(kit, "body", d - DOOR_HALF, d + DOOR_HALF, 1.020, y0 + 0.002, z(-0.16), z(-0.004), dark, 0.004)
    box(kit, "body", d - DOOR_HALF - 0.002, d + DOOR_HALF + 0.002, FOOT - 0.01, 1.022, z(-0.16), z(-0.060), GAP_, 0)
    return opening


# ── The cab's side, behind its moulded front ───────────────────────────────

WINDOW = (15.985, 16.440, 2.110, 3.105)


def cab_side(kit, skin, side):
    gap = 0.0084 if kit.fine > 0.5 else 0
    x0, x1 = CAB_SEAM, SHELL - gap
    a, b, c, d = WINDOW
    ring = round_rect(a, c, b, d, 0.125, 6)
    pane = round_rect(a + 0.052, c + 0.055, b - 0.052, d - 0.055, 0.085, 6)
    panel = np.vstack([[(x1 + 0.01, 2.086), (x1 + 0.01, 3.189)], rounded([(15.90, 3.188), (15.525, 3.187), (15.533, 2.424), (15.985, 2.088), (16.2, 2.086)], [0, 0.05, 0.02, 0.03, 0], 4)])
    for x in (x0, x1) if gap else ():
        skin.slot(kit, "body", x, FOOT, x + gap, EDGE, GAP_, deep=0.010)
    skin.panel(kit, "body", [(x0 + gap, FOOT), (x1, FOOT), (x1, EDGE), (x0 + gap, EDGE)], YELLOW, [grown(ring, -0.004)], [(panel, PANEL)], step=(0.6, 0.4), levels=BENDS)
    lip(kit, skin, x0 - 0.001, SHELL + 0.001, YELLOW)
    black = Paint("#0f1113", 0.4, 0, 0.3)
    skin.sweep(kit, "body", ring, [(-0.052, -0.030), (-0.050, 0.004), (-0.044, 0.009), (-0.034, 0.009), (-0.026, 0.005), (-0.010, 0.005), (-0.004, 0.003), (0.001, -0.0005)], black, crease=50)
    skin.panel(kit, "glass", pane, None, h=-0.012, step=(3, 0.5), levels=BENDS)
    # Its lower half slides up behind the other: a bright-edged sash and the bar between them.
    sash = round_rect(a + 0.066, c + 0.068, b - 0.066, 2.985, 0.075, 5)
    skin.sweep(kit, "body", sash, [(-0.012, -0.011), (-0.012, -0.005), (0.0, -0.005), (0.002, -0.011)], Paint("#2c2f32", 0.3, 0.3, 0.3), crease=50)
    skin.sweep(kit, "body", [(a + 0.066, 2.555), (b - 0.066, 2.555)], [(-0.011, -0.011), (-0.010, -0.003), (0.010, -0.003), (0.011, -0.011)], black, closed=False, capped=True)
    if kit.fine > 0.5:                                      # the maker's plate low down on the yellow
        skin.plate(kit, "body", rect(16.522, 1.432, 16.61, 1.52)[[0, 1, 2, 3]] - [0.15, 0], 0.002, Paint("#d8d6c8", 0.5, 0, 0.5), edge=0.001)


# ── What hangs under the side ──────────────────────────────────────────────

def skirt(kit, car, side):
    a, b = 2.19, 13.055 if car == "end" else MIDDLE_M - 2.19
    y0, y1 = SKIRT
    grey = SKIRTING
    profile = [(y1 - 0.012, 1.40), (y1, 1.470), (y1 - 0.010, 1.483), (0.80, 1.500), (0.70, 1.500), (0.645, 1.487), (0.612, 1.455), (0.594, 1.400), (y0, 1.30)]
    cuts = [a, 5.05, 8.895, 10.4, b]
    for u0, u1 in zip(cuts, cuts[1:]):
        lean = lambda u, y: u + {a: 0.03, b: -0.03}.get(u, 0) * (y1 - y) / 0.3
        rows = [[(lean(u0, y) + 0.004 * (u0 != a), y, side * z), (lean(u1, y) - 0.004 * (u1 != b), y, side * z)] for y, z in profile]
        grid(kit, "body", rows, grey, flip=side > 0, crease=35, whole=True)
    for x in cuts[1:-1]:
        grid(kit, "body", [[(u, y, side * (z - 0.006)) for u in (x - 0.006, x + 0.006)] for y, z in profile], GAP_, flip=side > 0, whole=True)
    for x, s in ((a, 1), (b, -1)):
        pts = [(x + s * 0.03 * (y1 - y) / 0.3, y, side * z) for y, z in profile]
        fan = [(0, i, i + 1) for i in range(1, len(pts) - 1)]
        kit.add("body", pts, [f[::-1] for f in fan] if (s > 0) == (side > 0) else fan, grey.but(grime=1))
    if kit.fine > 0.5:                                      # sockets behind small openings
        for x in (8.55, 11.05) if side > 0 else (4.6, 8.55):
            box(kit, "body", x - 0.062, x + 0.062, 0.700, 0.828, side * 1.45, side * 1.5025, GAP_, 0.004)
            box(kit, "body", x - 0.040, x - 0.005, 0.730, 0.760, side * 1.49, side * 1.506, Paint("#8a3b32", 0.5, 0, 0.6), 0.002)


# ── Where the game writes ──────────────────────────────────────────────────

def marks(kit, skin, car, side):
    name = "right" if side > 0 else "left"
    put = lambda what, a, b, c, d, h=0.003: skin.panel(kit, f"mark-{what}-{name}", rect(a, c, b, d), None, h=h, step=(0.6, 0.06), levels=BENDS)
    on_glass = GLASS_H + 0.0035
    if kit.fine > 0.5:
        for x in (DOORS[1] - 1.089, DOORS[0] + 1.089):
            writing.smoke(kit, skin, x, 2.784, on_glass)
        writing.cooled(kit, skin, 9.330 - side * 0.100, 2.792, on_glass)
        for unit in writing.UNITS if car != "end" else ():
            writing.number(kit, skin, f"number-{unit}", unit + writing.ADDED[car], 8.49 - side * 0.41 if side > 0 else 7.31, 1.306)
    if car == "end":
        put("uic", *((8.03, 8.95) if side > 0 else (6.44, 7.36)), 1.285, 1.405)
        put("cp", 13.66, 14.56, 1.16, 1.64)
        put("name", 13.08, 14.98, 3.235, 3.52)
        put("signs", 13.075, 13.290, 2.05, 2.868, on_glass)
        put("tara", 13.95, 14.35, 0.985, 1.09)
