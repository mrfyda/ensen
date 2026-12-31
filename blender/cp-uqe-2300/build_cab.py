"""Makes the UQE 2300's cab in Blender: python build_cab.py <out folder> [samples]. Its file has a name of its own, for that of the cab made in code stands in for it."""
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parent)]

from lib import baking                                      # brings bpy, and with that mathutils, which the shapes need
import cab

baking.make("cp-uqe-2300-blender", cab, Path(sys.argv[1]), *map(int, sys.argv[2:3]))
