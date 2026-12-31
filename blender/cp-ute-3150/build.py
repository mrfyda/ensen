"""Makes the UTE 3150 in Blender: python build.py <out folder> [--quick]

Writes cp-ute-3150.blend, and cp-ute-3150.raw.glb by Blender's own exporter; blender/pack.py makes what the game loads of that.
"""
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parent)]

import bpy  # noqa: F401  brings mathutils, which the shapes need

import body
import front
import side
from lib.kit import Kit
from lib.making import making
from plan import CARS


def make(car, **detail):
    kit = Kit(**detail)
    # The leaves lie deep in their frames, and yet are as bright as the sides on all photographs.
    kit.least_sky = lambda mesh, p, c: 0.68 if mesh.startswith("door") else 0
    for s in (1, -1):
        side.car_side(kit, car, s)
    if car != "motor":
        front.front(kit)
        front.inside_cab(kit)
        front.coupler(kit)
    body.roof(kit, car)
    body.ends(kit, car)
    body.under(kit, car)
    body.saloon(kit, car)
    kit.meshes["body"] += kit.meshes.pop("cab", [])
    return kit


making("cp-ute-3150", CARS, make)
