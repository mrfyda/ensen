# Trains made in Blender

Each train is a folder of Python that builds its shapes, bakes how much of the sky every corner sees, and exports them.
Blender runs as a Python package (`pip install bpy==5.3.1`), so no app is needed.

```sh
python -I blender/cp-uqe-3500/build.py /tmp/3500          # cp-uqe-3500.blend (7 MB, not kept) and the exported .raw.glb; 30 s
python -I blender/cp-uqe-3500/build.py /tmp/3500 --quick  # without the shade, 5 s
python -I blender/pack.py /tmp/3500/cp-uqe-3500.raw.glb assets/models/cp-uqe-3500.glbz

python -I blender/cp-ute-2240/build.py /tmp/2240          # the same for the UTE 2240, 25 s; --only=cab or --only=motor makes one of its cars
python -I blender/pack.py /tmp/2240/cp-ute-2240.raw.glb assets/models/cp-ute-2240.glbz

python -I blender/cp-uqe-3500/build_cab.py /tmp/3500 1024  # its cab and the light in it; 2 min on a graphics card, 16 in place of 1024 for a quick look
python -I blender/pack.py /tmp/3500/cp-uqe-3500-cab.raw.glb assets/models/cp-uqe-3500-cab.glbz /tmp/3500/cp-uqe-3500-cab.json
cp /tmp/3500/cp-uqe-3500-cab.webp assets/models/
```

| | |
|---|---|
| `lib/kit.py` | outlines and solids: boxes, turned parts, bars, pipes, plates, surfaces |
| `lib/skin.py` | a body's surface, and what is let into it or stands on it: panels, gaps, frames, ribs |
| `lib/openings.py`, `lib/bogie.py`, `lib/roof.py` | windows and doors, a bogie, a pantograph and its breaker, for any train |
| `lib/ribs.py` | sides and roofs of ribbed steel, for any train, with the bars their ribs end in and rolled mouldings |
| `lib/bake.py`, `lib/making.py` | normals, shade, Blender meshes; and from the shapes of a train's cars to its file |
| `cp-uqe-3500/plan.py` | every dimension with its source, the paints and the livery |
| `cp-uqe-3500/{front,side,body}.py` | the shapes of that train |
| `cp-ute-2240/` | the same for that one, and `running.py`, its bogies |
| `lib/cab.py` | what cabs are fitted with, for any train: gauges, buttons, keys, toggles, levers, screens, a telephone |
| `lib/daylight.py` | how the light from the windows spreads through a cab, baked by Cycles |
| `cp-uqe-3500/cab.py` | the cab of that train, with its sources |
| `pack.py` | the small file the game loads |

Shapes are in car metres: x ahead, y up from the rail head, z right. Changes made by hand in the `.blend` are lost with the next build.

The game puts on materials, dirt, lettering, lamps and the light of the saloons itself (`src/unit-models/cp-uqe-3500-blender.ts`), by the names of the meshes:
`motor.` or `trailer.` (`cab.` or `motor.` on the 2240), then `body`, `body-afar` (further off), `glass`, `screen`, `lit`, `lamp`, `door-<side>-<way>`, `mirror-<side>`, `lens-…`, `mark-…`. `lens-door-<side>…` are lamps that burn while the doors there are open.
What two trains have in common in that is in `src/unit-models/blender-unit.ts`.
What turns about an upright pin says where that is, and how far it turns (`Kit.hinges`): the game has the mirrors out at stations (`src/unit-models/mirrors.ts`),
those with `withDoors` only while the doors are open, and only where the platform is.

Ribs (`lib/ribs.py`) are real, but their corners have the normal of the plain body, and `painted(material, ribM)` in `src/unit-models/gltf.ts` takes that
of each little face near by. As the ribs get narrower than pixels it goes over to the plain one, so that they do not flicker, and the far form needs none.
A train with ribs says there how far apart they are.

A cab is in the metres of its own desk. Its large faces (`room`) have their light in a picture, all else (`parts`, `cloth`, `hand-…`, `lever-…`) at its corners,
so that the game (`src/unit-models/baked-cab.ts`) draws it in six calls and without a shadow map. That is the light of the sky; the sun, lamps outside and what metal and glass
mirror are worked out for every point by `src/unit-models/cab-rays.ts`, from the windows and what stands before them, which `lib/cab.py` writes into the file.
`src/route/cab-light.ts` tells it what gets to the windows. Where the dials, labels and screens go, and about what the hands
and levers turn, comes as numbers in the file; what they show is drawn by the game.

Where the file does not come, the model made in code is shown; `&model=code` in `pnpm dev` shows it for comparison.

`tests/unit-cp-uqe-3500-blender.test.ts` and `tests/unit-cp-ute-2240-blender.test.ts` look at the packed files from 26 sides: no face may be seen from behind, nothing of the inside may show but through
a window, and all lettering has to lie 1 to 8 mm before what it stands on. `tests/shell.ts` does the looking, for any car.
`tests/unit-cp-uqe-3500-cab-blender.test.ts` looks out of the Driver's eye all over the cab in the same way.

# Plants made in Blender

`plants/sprays.py` grows the ends of branches leaf by leaf, for every kind of tree and shrub and for each season, and takes their pictures:

```sh
python -I blender/plants/sprays.py /tmp/sprays 32          # sprays-<season>.webp, one of which a drive loads; 45 s each (needs pillow too)
cp /tmp/sprays/*.webp assets/plants/
```

The game hangs them on trunks and limbs (`src/route/plant-shapes.ts`) and draws the trees (`src/route/plant-look.ts`). The order of the cells is the same in both files.
