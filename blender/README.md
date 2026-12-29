# Trains made in Blender

Each train is a folder of Python that builds its shapes, bakes how much of the sky every corner sees, and exports them.
Blender runs as a Python package (`pip install bpy==5.3.1`), so no app is needed.

```sh
python -I blender/cp-uqe-3500/build.py /tmp/3500          # cp-uqe-3500.blend (7 MB, not kept) and the exported .raw.glb; 30 s
python -I blender/cp-uqe-3500/build.py /tmp/3500 --quick  # without the shade, 5 s
python -I blender/pack.py /tmp/3500/cp-uqe-3500.raw.glb assets/models/cp-uqe-3500.glbz
```

| | |
|---|---|
| `lib/kit.py` | outlines and solids: boxes, turned parts, bars, pipes, plates, surfaces |
| `lib/skin.py` | a body's surface, and what is let into it or stands on it: panels, gaps, frames, ribs |
| `lib/openings.py`, `lib/bogie.py`, `lib/roof.py` | windows and doors, a bogie, a pantograph and its breaker, for any train |
| `lib/bake.py` | normals, shade, Blender meshes |
| `cp-uqe-3500/plan.py` | every dimension with its source, the paints and the livery |
| `cp-uqe-3500/{front,side,body}.py` | the shapes of that train |
| `pack.py` | the small file the game loads |

Shapes are in car metres: x ahead, y up from the rail head, z right. Changes made by hand in the `.blend` are lost with the next build.

The game puts on materials, dirt, lettering, lamps and the light of the saloons itself (`src/unit-models/cp-uqe-3500-blender.ts`), by the names of the meshes:
`motor.` or `trailer.`, then `body`, `body-afar` (further off), `glass`, `screen`, `lit`, `lamp`, `door-<side>-<way>`, `lens-…`, `mark-…`.
On trial: `&model=blender` in `pnpm dev` shows it; everywhere else, and where the file does not come, the model made in code is shown.

`tests/unit-cp-uqe-3500-blender.test.ts` looks at the packed file from 26 sides: no face may be seen from behind, nothing of the inside may show but through
a window, and all lettering has to lie 1 to 8 mm before what it stands on. `tests/shell.ts` does the looking, for any car.
