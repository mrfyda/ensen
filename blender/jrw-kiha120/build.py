"""Makes the KiHa 120 in Blender: python build.py <out folder> [--quick]

Writes jrw-kiha120.blend, and jrw-kiha120.raw.glb by Blender's own exporter; blender/pack.py makes what the game loads of that.
"""
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parent)]

import bpy  # noqa: F401  brings mathutils, which the shapes need
import numpy as np

import body
import front
import side
from lib.kit import Kit
from lib.making import making


def make(car, **detail):
    kit = Kit(**detail)
    for s in (1, -1):
        side.car_side(kit, s)
    for n, way in ((2, 1), (1, -1)):
        end = Kit(**detail)
        front.front(end, n, plates=-way)
        front.inside_cab(end)
        about = np.array([way, 1, way])
        kit.merge(end, lambda p: p * about, lambda q: q * about)
    body.roof(kit)
    body.under(kit)
    body.saloon(kit)
    kit.meshes["body"] += kit.meshes.pop("cab", [])
    return kit


making("jrw-kiha120", ("car",), make)
