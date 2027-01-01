"""Makes the LE 5600 in Blender: python build.py <out folder> [--quick]

Writes cp-le-5600.blend, and cp-le-5600.raw.glb by Blender's own exporter; blender/pack.py makes what the game loads of that.
"""
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parent)]

import bpy  # noqa: F401  brings mathutils, which the shapes need
import numpy as np

import ends
import front
import roof
import running
import shell
import side
from lib.kit import Kit, rounded
from lib.making import making
from plan import HATCH_FLOOR, HATCH_WALL, RED, WINDOW, WINDOW_ROUND

EDGES = shell.seams()


def cab(**detail):
    """The cab that leads, with its end and the steps of its bogie."""
    kit = Kit(**detail)
    front.front(kit, EDGES)
    front.hood(kit, EDGES)
    front.inside_cab(kit, rounded(WINDOW, WINDOW_ROUND, side.ROUND if kit.fine > 0.5 else 2))
    for s in (1, -1):
        side.cab_side(kit, s, EDGES)
        running.side_step(kit, s)
    ends.end(kit)
    roof.horn(kit)
    return kit


def least_sky(mesh, points, paints):
    """The shade is worked out with the mirrors in, and is seen with them out; and red faces light each other."""
    of = lambda paint: (np.abs(paints[:, :3] - paint.linear) < 1e-6).all(1)
    return np.where(mesh.startswith("mirror"), 0.75, np.where(of(HATCH_FLOOR), 0.8, np.where(of(HATCH_WALL) | of(RED), 0.6, 0)))


def make(car, **detail):
    kit = Kit(**detail)
    kit.least_sky, kit.outside_only = least_sky, ("body",)
    for s in (1, -1):
        side.middle(kit, s)
    roof.roof(kit)
    running.running(kit)
    one = cab(**detail)
    kit.merge(one)
    kit.hinges = one.hinges
    # The other is the same turned about; its mirrors stay in.
    about = np.array([-1.0, 1.0, -1.0])
    ours = lambda mesh: "body" if mesh.startswith("mirror") else f"{mesh}-behind" if mesh.split("-")[0] in ("mark", "lens") else mesh
    kit.merge(cab(**detail), lambda p: p * about, lambda n: n * about, rename=ours)
    # Ahead the coupling and the hoses hang, or are held by the train before; behind they are tight on the first coach's.
    ends.coupling(kit, "free", True)
    ends.hoses(kit, "free", True)
    ends.hoses(kit, "held-ahead", False)
    behind = Kit(**detail)
    ends.coupling(behind, "held-behind", False)
    ends.hoses(behind, "held-behind", False)
    kit.merge(behind, lambda p: p * about, lambda n: n * about)
    return kit


making("cp-le-5600", ("loco",), make)
