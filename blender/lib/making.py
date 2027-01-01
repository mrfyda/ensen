"""From the shapes of a train's cars to the file Blender exports: what every train's build.py does with them."""
import sys
import time
from pathlib import Path

import bpy
import numpy as np

from . import bake
from .ribs import RIBBED

# Meshes the game has materials of its own for; and what is lit by its own lamps, so that no shade is baked on it.
SHAPE_ONLY = ("glass", "screen")
MARKS = "mark"
UNSHADED = ("lit", "lamp")
# How a car is made for near by, and for further off.
FORMS = {"": dict(fine=1.0), "-afar": dict(fine=0.4, least=0.18)}


def making(name, cars, make):
    """`make(car, **detail)` gives a kit. Reads the folder to write to, `--quick` and `--only=<car>` from the command line."""
    out, quick, only = Path(sys.argv[1]), "--quick" in sys.argv, next((a[7:] for a in sys.argv if a.startswith("--only=")), None)
    out.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for car in cars:
        if only not in (None, car):
            continue
        t = time.time()
        collection = bpy.data.collections.new(car)
        bpy.context.scene.collection.children.link(collection)
        total = 0
        for form, detail in FORMS.items():
            kit = make(car, **detail)
            meshes = {name: bake.weld(*bake.flat(parts)) for name, parts in kit.meshes.items()}
            shape_only = lambda n: n.endswith(SHAPE_ONLY) or n.split("-")[0] == MARKS or f"-{MARKS}" in n
            clear = lambda n: shape_only(n) or n in UNSHADED or n.startswith("lens")
            walls = [p[f] for n, (p, _, _, f) in meshes.items() if not clear(n)]
            solid = bake.tree(walls, ground=0.0) if walls else None
            for mesh, (p, n, c, f) in sorted(meshes.items()):
                # From further off only the painted shapes are lighter; the rest is the same.
                if form and (clear(mesh) or mesh.startswith(("door", "mirror"))):
                    continue
                shaded = not shape_only(mesh)
                seen = (np.ones(len(p)) if mesh in UNSHADED or quick else bake.sky_seen(p, n, f, [solid], 40)) if shaded else None
                if seen is not None:                       # the shade in the corner where ribs end would run along them for metres
                    seen = np.where(c[:, 6] >= RIBBED / 2, np.maximum(seen, 0.6), seen)
                    seen = np.maximum(seen, kit.least_sky(mesh, p, c))
                if mesh in kit.outside_only and not quick:
                    f = f[bake.seen_from_outside(p, f)]
                    used, at = np.unique(f, return_inverse=True)
                    p, n, c, f, seen = p[used], n[used], c[used], at.reshape(-1, 3), seen[used]
                made = bake.to_object(f"{car}.{mesh}{form}", p, n, c, f, seen, collection)
                if mesh in kit.hinges:
                    made["hinge"] = kit.hinges[mesh]
                total += len(f)
                print(f"  {car}.{mesh}{form}: {len(f)} triangles, {len(p)} corners")
        print(f"{car}: {total} triangles, {time.time() - t:.0f} s")
    bpy.ops.wm.save_as_mainfile(filepath=str(out / f"{name}.blend"), compress=True)
    bpy.ops.export_scene.gltf(
        filepath=str(out / f"{name}.raw.glb"), export_format="GLB", export_yup=True, export_normals=True, export_texcoords=False, export_materials="NONE",
        export_attributes=True, export_vertex_color="ACTIVE", export_animations=False, export_skins=False, export_morph=False, export_extras=True)
