"""Windows and doors in the side of a car."""
import numpy as np

from .kit import grown, lathe, round_rect


def window(kit, skin, x0, x1, y0, y1, r, frame, wide=0.05, proud=0.008, glass=-0.014, paned=None):
    """A flush window in its frame. Returns the hole it needs. `paned` draws the glass itself, where that is not one plain pane."""
    pane = round_rect(x0, y0, x1, y1, r)
    skin.sweep(kit, "body", pane, [(0, glass - 0.02), (0, proud - 0.003), (0.003, proud), (wide - 0.005, proud), (wide, proud - 0.005), (wide, -0.004)], frame)
    if paned:
        paned(pane, glass)
    else:
        skin.panel(kit, "glass", pane, None, h=glass, step=(3, 0.3))
    return grown(pane, wide - 0.001)


def panes(kit, skin, x0, x1, y0, y1, at, rubber, seed, h=-0.014, gap=0.022, levels=()):
    """A run of panes with rubber between them. No two of them hang quite true, which is what breaks up the sky in them."""
    rng = np.random.default_rng(seed)
    edges = [x0, *at, x1]
    for a, b in zip(edges, edges[1:]):
        before = len(kit.meshes.get("glass", []))
        skin.panel(kit, "glass", round_rect(a + (gap / 2 if a != x0 else 0), y0, b - (gap / 2 if b != x1 else 0), y1, 0), None, h=h, step=(9, 0.3), levels=levels)
        lean = rng.normal(0, 0.006, 2)
        for i in range(before, len(kit.meshes["glass"])):
            points, faces, paint, normals, crease = kit.meshes["glass"][i]
            mid = (points[:, 0] - (a + b) / 2) / (b - a)
            n = normals + np.c_[lean[0] + 0.008 * mid, lean[1] + 0.006 * np.sin(mid * 3 + lean[0] * 300), np.zeros(len(points))]
            kit.meshes["glass"][i] = (points, faces, paint, n / np.linalg.norm(n, axis=1, keepdims=True), crease)
    for x in at:
        skin.sweep(kit, "body", round_rect(x - gap / 2, y0, x + gap / 2, y1, 0), [(-gap / 2, h + 0.006), (-0.003, h + 0.006), (0.003, h - 0.005)], rubber)


def hopper(kit, skin, x0, x1, y0, y1, frame, wide=0.042, h=-0.014, r=0.02, levels=()):
    """The frame of a light that opens, on the glass."""
    skin.sweep(kit, "body", round_rect(x0 + wide, y0 + wide, x1 - wide, y1 - wide, r), [(0, h - 0.004), (0, h + 0.016), (0.004, h + 0.02), (wide - 0.004, h + 0.02), (wide, h + 0.016), (wide, h)], frame)


def door(kit, skin, x, half, y0, y1, p, back=-0.05):
    """A pair of leaves that slide apart, each in meshes of its own so that it can, in a frame of rubber. Returns the hole.

    `p` is the paints: leaf, rubber, dark, steel, red.
    """
    opening = round_rect(x - half, y0, x + half, y1, 0.03)
    skin.sweep(kit, "body", opening, [(-0.03, -0.11), (-0.03, back - 0.007), (0, back - 0.007), (0, 0.002), (0.004, 0.006), (0.028, 0.006), (0.034, 0)], p["rubber"])
    side = "right" if skin.side > 0 else "left"
    for s in (-1, 1):
        mesh = f"door-{side}-{'ahead' if s > 0 else 'behind'}"
        a, b = sorted((x + s * 0.014, x + s * (half - 0.008)))
        leaf, mid = round_rect(a, y0 + 0.008, b, y1 - 0.008, 0.02), (a + b) / 2 - s * 0.02
        light = round_rect(mid - 0.165, 1.95, mid + 0.165, 2.89, 0.15, 7)
        rim = grown(light, 0.022)
        skin.plate(kit, mesh, leaf, 0.036, p["leaf"], back, holes=[rim], edge=0.007, back=True)
        skin.sweep(kit, mesh, light, [(0.028, back - 0.002), (0, back - 0.002), (0, back + 0.036), (0.005, back + 0.041), (0.026, back + 0.041), (0.033, back + 0.034)], p["rubber"])
        skin.panel(kit, f"{mesh}-glass", light, None, h=back + 0.022, step=(3, 0.4))
        # The soft edges that meet in the middle, a folded seam down the leaf's back edge, and the button.
        skin.plate(kit, mesh, round_rect(*sorted((x + s * 0.0015, x + s * 0.014))[:1], y0 + 0.01, sorted((x + s * 0.0015, x + s * 0.014))[1], y1 - 0.01, 0), 0.032, p["rubber"], back, edge=0.004)
        if s > 0:                                          # and a tongue behind the other's, so that no light comes between them
            skin.plate(kit, mesh, round_rect(x - 0.014, y0 + 0.01, x + 0.014, y1 - 0.01, 0), 0.004, p["rubber"], back - 0.005, edge=0.001, back=True)
        spot, out = skin.at(x + s * 0.075, 1.98, back + 0.036), skin.normal(0, 1.98)
        lathe(kit, mesh, spot, out, [(0.042, 0), (0.042, 0.006), (0.037, 0.010), (0.028, 0.010)], p["red"], 20)
        lathe(kit, mesh, spot, out, [(0.028, 0.005), (0.024, 0.011), (0.0, 0.013)], p["steel"], 16)
    return grown(opening, 0.03)
