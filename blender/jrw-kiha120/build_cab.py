"""Makes the KiHa 120's cab in Blender: python build_cab.py <out folder> [samples]"""
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parent)]

from lib import baking                                      # brings bpy, and with that mathutils, which the shapes need
import cab

baking.make("jrw-kiha120", cab, Path(sys.argv[1]), *map(int, sys.argv[2:3]))
