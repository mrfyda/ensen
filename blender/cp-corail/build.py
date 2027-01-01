"""Makes the Corail coaches in Blender: python build.py <out folder> [--quick]

Writes cp-corail.blend, and cp-corail.raw.glb by Blender's own exporter; blender/pack.py makes what the game loads of that.
`second` and `bar` are whole coaches. First class differs from second in its paint, which the game changes, and in its saloon, which is all that `first` has.
"""
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parent)]

import bpy  # noqa: F401  brings mathutils, which the shapes need

import body
import ends
import side
from lib.kit import Kit
from lib.making import making


def make(car, **detail):
    kit = Kit(**detail)
    # The leaves stand back between their pillars, and yet are as bright as the sides on all photographs.
    kit.least_sky = lambda mesh, p, c: 0.68 if mesh.startswith("door") else 0
    body.saloon(kit, car)
    if car == "first":
        return kit
    for s in (1, -1):
        side.coach_side(kit, car, s)
    ends.ends(kit)
    body.roof_gear(kit, car)
    body.under(kit)
    return kit


making("cp-corail", ("second", "first", "bar"), make)
