"""From the shapes of a cab to its file: `make` bakes the light in it.

Writes <id>-cab.blend, .raw.glb and .json, which blender/pack.py makes the game's file of, and the light map beside it as .webp.
"""
import time

import bpy
import numpy as np

from . import bake, daylight
from .cab import save

SIZE = 2048
# How fine the light map is on what the Driver has before them, on what is beside it, and on the walls.
SHARES = {"room": 1.0, "mid": 0.55, "far": 0.30}
FINE = 100_000                                             # places are kept to a hundredth of a millimetre


def lit_prints(fit, collection):
    """A patch inside each printed face, to see how much light falls on it."""
    p, f, n = [], [], []
    for i, one in enumerate(fit.prints.values()):
        at, x, y = (np.array(one[k]) for k in ("at", "x", "y"))
        out = np.cross(x, y) / np.linalg.norm(np.cross(x, y))
        p += [at + 0.55 * (a * x + b * y) + 0.0006 * out for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        n += [out] * 4
        f += [(4 * i, 4 * i + 1, 4 * i + 2), (4 * i, 4 * i + 2, 4 * i + 3)]
    return daylight.add("prints", (np.array(p), np.array(n), np.full((len(p), 7), 0.2), np.array(f)), collection)


def make(name, cab, out, samples=256):
    """`cab`: a module with `make`, which gives its kit and its fittings, `EYE`, and `LOOKS`, if the game is to know more of it (`CabShape` in cab-rays.ts)."""
    out.mkdir(parents=True, exist_ok=True)
    start, told = time.time(), lambda what: print(f"cab: {what}, {time.time() - start:.0f} s", flush=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    collection = bpy.context.scene.collection
    kit, fit = cab.make()
    welded = lambda parts: bake.weld(*bake.flat(parts), FINE)
    still = {mesh: daylight.add(mesh, welded(parts), collection) for mesh, parts in kit.meshes.items() if mesh != "glass"}
    moving = {part: daylight.add(part, welded(own.meshes[next(iter(own.meshes))]), collection, frame) for part, (own, frame) in fit.moving.items()}
    prints = lit_prints(fit, collection)
    for mesh in SHARES:
        print(f"  {mesh}: {len(still[mesh].data.polygons)} triangles")
    room = daylight.spread_out([(still.pop(mesh), share) for mesh, share in SHARES.items()], SIZE)
    room.name = "room"
    told("laid out")
    daylight.sky()
    daylight.cycles(samples)
    prints.visible_diffuse = False                         # it only looks, and stands in nobody's way
    for ob in (prints, *moving.values()):
        ob.hide_render = True
    picture = daylight.to_picture(room, SIZE)
    if samples < 1024:                                     # so few leave a grain
        picture = daylight.smooth(picture, out)
    told("light map")
    for ob in (prints, *moving.values()):
        ob.hide_render = False
    seen = daylight.to_corners([*still.values(), *moving.values(), prints])
    told("corners")
    for ob in (*still.values(), *moving.values()):
        colour = ob.data.color_attributes["Color"]
        c = np.empty(len(ob.data.vertices) * 4, np.float32); colour.data.foreach_get("color", c)
        c[3::4] = np.sqrt(np.clip(seen[ob.name], 0, 1))
        colour.data.foreach_set("color", c)
    for one, light in zip(fit.prints.values(), seen["prints"].reshape(-1, 4)):
        one["light"] = [round(float(max(v, 0.6 * np.median(light))), 4) for v in light]      # a key may stand on the place looked at
    bpy.data.objects.remove(prints)
    daylight.add("glass", welded(kit.meshes["glass"]), collection)
    save(fit, out / f"{name}-cab.json", eye=cab.EYE, **getattr(cab, "LOOKS", {}))
    daylight.save_picture(picture, out / f"{name}-cab.webp")
    np.save(out / "light.npy", picture[:, :, :3].astype(np.float16))
    bpy.ops.wm.save_as_mainfile(filepath=str(out / f"{name}-cab.blend"), compress=True)
    bpy.ops.export_scene.gltf(
        filepath=str(out / f"{name}-cab.raw.glb"), export_format="GLB", export_yup=True, export_normals=True, export_texcoords=True, export_materials="NONE",
        export_attributes=True, export_vertex_color="NAME", export_vertex_color_name="Color", export_animations=False, export_skins=False, export_morph=False)
    told("done")

