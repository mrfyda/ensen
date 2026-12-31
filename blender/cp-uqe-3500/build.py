"""Makes the UQE 3500 in Blender: python build.py <out folder> [--quick]

Writes cp-uqe-3500.blend, and cp-uqe-3500.raw.glb by Blender's own exporter; blender/pack.py makes what the game loads of that.
"""
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parent)]

import bpy
import numpy as np

import body
import front
import side
from lib import bake
from lib.kit import Kit
from plan import CARS, SEAM_BACK  # noqa: F401

# Meshes the game has materials of its own for; and what is lit by its own lamps, so that no shade is baked on it.
SHAPE_ONLY = ("glass", "screen")
MARKS = "mark-"
UNSHADED = ("lit", "lamp")
# How a car is made for near by, and for further off.
FORMS = {"": dict(fine=1.0), "-afar": dict(fine=0.4, least=0.18)}


def make(car, **detail):
    kit = Kit(**detail)
    for s in (1, -1):
        side.car_side(kit, car, s)
    join = None
    if car == "motor":
        join = front.front(kit)
        front.inside_cab(kit)
        body.nose_gear(kit)
    body.roof(kit, car, join)
    body.ends(kit, car)
    body.under(kit, car)
    body.saloon(kit, car)
    kit.meshes["body"] += kit.meshes.pop("cab", [])
    return kit


def main():
    out, quick = Path(sys.argv[1]), "--quick" in sys.argv
    out.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for car in CARS:
        t = time.time()
        collection = bpy.data.collections.new(car)
        bpy.context.scene.collection.children.link(collection)
        total = 0
        for form, detail in FORMS.items():
            kit = make(car, **detail)
            meshes = {name: bake.weld(*bake.flat(parts)) for name, parts in kit.meshes.items()}
            clear = lambda n: n.endswith(SHAPE_ONLY) or n in UNSHADED or n.startswith(("lens", MARKS))
            solid = bake.tree([p[f] for n, (p, _, _, f) in meshes.items() if not clear(n)], ground=0.0)
            for name, (p, n, c, f) in sorted(meshes.items()):
                # From further off only the painted shapes are lighter; the rest is the same.
                if form and (clear(name) or name.startswith(("door", "mirror"))):
                    continue
                shaded = not name.endswith(SHAPE_ONLY) and not name.startswith(MARKS)
                seen = (np.ones(len(p)) if name in UNSHADED or quick else bake.sky_seen(p, n, f, [solid], 40)) if shaded else None
                made = bake.to_object(f"{car}.{name}{form}", p, n, c, f, seen, collection)
                if name in kit.hinges:
                    made["hinge"] = kit.hinges[name]
                total += len(f)
                print(f"  {car}.{name}{form}: {len(f)} triangles, {len(p)} corners")
        print(f"{car}: {total} triangles, {time.time() - t:.0f} s")
    bpy.ops.wm.save_as_mainfile(filepath=str(out / "cp-uqe-3500.blend"), compress=True)
    bpy.ops.export_scene.gltf(
        filepath=str(out / "cp-uqe-3500.raw.glb"), export_format="GLB", export_yup=True, export_normals=True, export_texcoords=False, export_materials="NONE",
        export_attributes=True, export_vertex_color="ACTIVE", export_animations=False, export_skins=False, export_morph=False, export_extras=True)


main()
