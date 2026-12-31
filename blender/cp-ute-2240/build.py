"""Makes the UTE 2240 in Blender: python build.py <out folder> [--quick]

Writes cp-ute-2240.blend, and cp-ute-2240.raw.glb by Blender's own exporter; blender/pack.py makes what the game loads of that.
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
    for s in (1, -1):
        side.car_side(kit, car, s)
    if car == "cab":
        front.front(kit)
        front.inside_cab(kit)
        body.coupler(kit)
    body.roof(kit, car)
    body.ends(kit, car)
    body.under(kit, car)
    body.saloon(kit, car)
    kit.meshes["body"] += kit.meshes.pop("cab", [])
    return kit


making("cp-ute-2240", CARS, make)
