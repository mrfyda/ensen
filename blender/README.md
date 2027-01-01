# Trains made in Blender

Each train is a folder of Python that builds its shapes, bakes how much of the sky every corner sees, and exports them.
Blender runs as a Python package (`pip install bpy==5.3.1`), so no app is needed.

```sh
python -I blender/cp-uqe-3500/build.py /tmp/3500          # cp-uqe-3500.blend (7 MB, not kept) and the exported .raw.glb; 30 s
python -I blender/cp-uqe-3500/build.py /tmp/3500 --quick  # without the shade, 5 s
python -I blender/pack.py /tmp/3500/cp-uqe-3500.raw.glb assets/models/cp-uqe-3500.glbz

python -I blender/cp-ute-2240/build.py /tmp/2240          # the same for the UTE 2240, 25 s; --only=cab or --only=motor makes one of its cars
python -I blender/pack.py /tmp/2240/cp-ute-2240.raw.glb assets/models/cp-ute-2240.glbz

python -I blender/cp-ume-3400/build.py /tmp/3400          # the UME 3400, 30 s; --only=end, --only=pantograph or --only=plain makes one of its cars
python -I blender/pack.py /tmp/3400/cp-ume-3400.raw.glb assets/models/cp-ume-3400.glbz

python -I blender/cp-ute-3150/build.py /tmp/3150          # the UTE 3150, 32 s; its cars are cab, motor and truss
python -I blender/pack.py /tmp/3150/cp-ute-3150.raw.glb assets/models/cp-ute-3150.glbz

python -I blender/cp-corail/build.py /tmp/corail          # the Corail coaches of the Intercidades, 25 s; --only=second, --only=first or --only=bar makes one of them
python -I blender/pack.py /tmp/corail/cp-corail.raw.glb assets/models/cp-corail.glbz

python -I blender/cp-le-5600/build.py /tmp/5600           # the locomotive of the Intercidades, 2 min
python -I blender/pack.py /tmp/5600/cp-le-5600.raw.glb assets/models/cp-le-5600.glbz

python -I blender/jrw-kiha120/build.py /tmp/kiha          # the KiHa 120, a single car, 13 s
python -I blender/pack.py /tmp/kiha/jrw-kiha120.raw.glb assets/models/jrw-kiha120.glbz

python -I blender/cp-uqe-2300/build.py /tmp/2300          # the UQE 2300, 2 min
python -I blender/pack.py /tmp/2300/cp-uqe-2300.raw.glb assets/models/cp-uqe-2300.glbz

python -I blender/cp-uqe-3500/build_cab.py /tmp/3500 1024  # its cab and the light in it; 2 min on a graphics card, 16 in place of 1024 for a quick look
python -I blender/pack.py /tmp/3500/cp-uqe-3500-cab.raw.glb assets/models/cp-uqe-3500-cab.glbz /tmp/3500/cp-uqe-3500-cab.json
cp /tmp/3500/cp-uqe-3500-cab.webp assets/models/

python -I blender/cp-ute-2240/build_cab.py /tmp/2240 1024  # the same for the cab of the 2240, 2 min
python -I blender/pack.py /tmp/2240/cp-ute-2240-cab.raw.glb assets/models/cp-ute-2240-cab.glbz /tmp/2240/cp-ute-2240-cab.json
cp /tmp/2240/cp-ute-2240-cab.webp assets/models/

python -I blender/jrw-kiha120/build_cab.py /tmp/120 1024    # the same for the cab of the KiHa 120, 2 min
python -I blender/pack.py /tmp/120/jrw-kiha120-cab.raw.glb assets/models/jrw-kiha120-cab.glbz /tmp/120/jrw-kiha120-cab.json
cp /tmp/120/jrw-kiha120-cab.webp assets/models/

python -I blender/cp-uqe-2300/build_cab.py /tmp/2300 1024   # and for the cab of the 2300, 2 min; `cp-uqe-2300-cab` is its cab made in code, see below
python -I blender/pack.py /tmp/2300/cp-uqe-2300-blender-cab.raw.glb assets/models/cp-uqe-2300-blender-cab.glbz /tmp/2300/cp-uqe-2300-blender-cab.json
cp /tmp/2300/cp-uqe-2300-blender-cab.webp assets/models/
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
| `cp-ute-2240/`, `cp-ute-3150/`, `cp-uqe-2300/` | the same for those, and `running.py`, their bogies |
| `cp-ume-3400/` | the same for that one; `nose.py` is the surfaces its moulded front lies on, `writing.py` the lettering that is made as shapes |
| `cp-corail/` | the same for those coaches; `ends.py` makes their two ends. `first` has only a saloon: its shapes are those of `second`, and the game turns green into purple |
| `cp-le-5600/` | the same for that locomotive; `shell.py` is the surface of its cab, as rounded planes, and `build.py` makes one cab and puts it on twice |
| `jrw-kiha120/` | the same for that one; `front.py` makes one end, and `build.py` puts it on twice |
| `lib/cab.py` | what cabs are fitted with, for any train: gauges, buttons, keys, toggles, levers, screens, a telephone, the train protection panel |
| `lib/furniture.py` | what stands and hangs about a cab, away from its desk: a heater, a cupboard, a seat that tips up, a rail, hooks, a fire extinguisher |
| `lib/daylight.py`, `lib/baking.py` | how the light from the windows spreads through a cab, baked by Cycles; and from the shapes of a cab to its file |
| `lib/sight.py`, `from_code.py` | where light gets into a cab that is made in code, and its file |
| `cp-uqe-3500/cab.py`, `cp-ute-2240/cab.py`, `cp-uqe-2300/cab.py`, `jrw-kiha120/cab.py` | the cabs of those trains, with their sources |
| `letters.py` | a font cut down to the letters of a cab's signs |
| `pack.py` | the small file the game loads |

Shapes are in car metres: x ahead, y up from the rail head, z right. Changes made by hand in the `.blend` are lost with the next build.

The game puts on materials, dirt, lettering, lamps and the light of the saloons itself (`src/unit-models/cp-uqe-3500-blender.ts`), by the names of the meshes:
`motor.` or `trailer.` (`cab.` or `motor.` on the 2240, and `truss.` for the other end of the 3150; `end.`, `pantograph.` or `plain.` on the 3400; `second.` or `bar.` on the Corail coaches and `loco.` on the 5600, from their middle), then `body`, `body-afar` (further off), `glass`, `screen`, `lit`, `lamp`, `door-<side>-<way>`, `mirror-<side>`, `lens-…`, `mark-…`. `lens-door-<side>…` are lamps that burn while the doors there are open.
At the ends of a coach `coupled-…`, `held-…` and `free-…` are its coupling and hoses, tight or hanging; the game shows those that fit its place in the train.
What two trains have in common in that is in `src/unit-models/blender-unit.ts`.
What turns about an upright pin says where that is, and how far it turns (`Kit.hinges`): the game has the mirrors out at stations (`src/unit-models/mirrors.ts`),
those with `withDoors` only while the doors are open, and only where the platform is. A leaf of a door that has such a pin folds (`src/unit-models/doors.ts`):
the second of two hangs on the first, whose pin is its `onX` and `onZ`. It turns as far the other way; where not, as with the mirrors of the 5600 on their arms, `onDeg` says how far the first one turns.

Every form of a mesh that `Kit.outside_only` names is made without the triangles that nobody can see from outside, which on the 5600 is one in twelve (`seen_from_outside` in `lib/bake.py`).

The shut doors, the lenses that are out and the mirrors at rest of the 3400 are drawn in one go with the body: all have the same corners on the graphics card, and each
form of a car only draws some of them (`formsOf` in `src/unit-models/blender-unit.ts`). So a body has to stay under 65,000 corners with all of that. `cover-glass` is clear glass before lamps,
and `number-<Unit>` a car's number, of which the game takes the one it needs.

Ribs (`lib/ribs.py`) are real, but their corners have the normal of the plain body, and `painted(material, ribM)` in `src/unit-models/gltf.ts` takes that
of each little face near by. As the ribs get narrower than pixels it goes over to the plain one, so that they do not flicker, and the far form needs none.
A train with ribs says there how far apart they are.

A cab is in the metres of its own desk, or of its car. Its large faces (`room`) have their light in a picture, all else (`parts`, `cloth`, `hand-…`, `lever-…`) at its corners,
so that the game (`src/unit-models/baked-cab.ts`) draws it in six calls and without a shadow map. That is the light of the sky; the sun, lamps outside and what metal and glass
mirror are worked out for every point by `src/unit-models/cab-rays.ts`, from the windows and what stands before them, which `lib/cab.py` writes into the file.
Small things whose paint has a little metal in it, such as rims of gauges, knobs, toggles and thin levers, mirror a made-up room of bright windows (`src/route/cab-view.ts`) in place of that.
In a cab that has a `VARNISH` (`jrw-kiha120/cab.py`) paint so marked is varnished: it mirrors the cab's own windows more brightly and keeps its colour in the sun, and so does brushed steel.
`src/route/cab-light.ts` tells it what gets to the windows. Where the dials, labels and screens go, and about what the hands
and levers turn, comes as numbers in the file; what they show is drawn by the game. A lamp, a bar of light or a stroke of a figure is such a drawing too, of little `matt`:
the game says how much light it gives itself (`shine` in `baked-cab.ts`). A `live` one, such as a screen with writing, has a sheet of its own, which `redraw` paints anew.
All letters, on trains and in cabs, are written by `src/unit-models/lettering.ts`, so that every browser puts them in the same place.

## Cabs made in code, with their light worked out here

The other cabs keep the shapes that `src/unit-models/<id>-cab.ts` gives them. Blender only works out the light:

```sh
node tools/cab-shapes.ts cp-ute-3150 /tmp/cab               # takes the cab out of the game's code; no browser
python -I blender/from_code.py /tmp/cab cp-ute-3150 512      # the light in it, 2 min; 32 in place of 512 for a quick look
python -I blender/pack.py /tmp/cab/cp-ute-3150-cab.raw.glb assets/models/cp-ute-3150-cab.glbz /tmp/cab/cp-ute-3150-cab.json
cp /tmp/cab/cp-ute-3150-cab.webp assets/models/
```

and the train's id goes into `LIT_CABS` (`src/content/trains.ts`). The 1400 has two cabs, one with its long hood ahead; `Pocinho` as a third word after the folder makes the shapes of that, `cp-ld-1400-turned`. No cab has to say anything about itself: `cab-shapes.ts` drives it through every notch, speed and
warning to see what moves, lights up or is written anew, and `lib/sight.py` finds its windows (up to eight), the edges of its hood and desk, its levers, and what
stands before the windows, by lines of sight. It shifts, leans and sizes each window until the sky seen from all places round the Driver's eye is in them and the walls are not,
and prints how much is amiss: one or two hundredths are usual. An earlier `-cab.json` as a last word to `from_code.py` keeps the windows it has, and with them the patches of sun where they were. A lining whose windows are cut out of its picture counts as a wall with those holes; a tiled picture, such as
stains, is laid over its paints by the game, one for each cab. Where the light on a face changes evenly it is not cut up.
They are meant to look as they do when the game lights them live, and `from_code.py` takes so much of the sky's light that they are as bright; where that is little,
for much of it comes in, the sun counts for less by as much. So the picture has two lights beside each other: that of the sky, and how far the game's own lights in place
of the windows reach (`src/route/window-lights.ts`), from which `cab-rays.ts` works out their glint; and what is polished mirrors the same made-up room as in the cabs lit live.
In the game (`litCab` in `src/unit-models/baked-cab.ts`) the cab is made as ever, but it is not drawn: it goes on moving its parts and writing on its displays, and the file's shapes follow.

After a change to the shapes or paints of such a cab all this has to be done again, for the game draws what is in the file. `tests/unit-lit-cabs.test.ts` tells of shapes
that no longer agree, but not of paints. Letterings, dials and how things move are taken from the code each time.

Where the file does not come, the model made in code is shown, that of the 2300's cab with its own light worked out; `&model=code` in `pnpm dev` shows it for comparison.

`tests/unit-cp-uqe-3500-blender.test.ts` and the same for the 2240, the 2300, the 3150, the 3400 and the KiHa 120 look at the packed files from 26 sides: no face may be seen from behind, nothing of the inside may show but through
a window, and all lettering has to lie 1 to 8 mm before what it stands on. `tests/shell.ts` does the looking, for any car.
`tests/coach-corail-blender.test.ts` does it for the coaches.
`tests/unit-cp-uqe-3500-cab-blender.test.ts` and the same for the 2240, the 2300 and the KiHa 120 look out of the Driver's eye all over the cab in the same way (`tests/cab-sight.ts`),
from every place that the game lets the head be: the outside may show through the windows only, not in the narrowest slit. `tests/unit-lit-cabs.test.ts` does that for the cabs made in code too, but for those it names.

# Plants made in Blender

`plants/sprays.py` grows the ends of branches leaf by leaf, for every kind of tree and shrub and for each season, and takes their pictures:

```sh
python -I blender/plants/sprays.py /tmp/sprays 32          # sprays-<season>.webp, one of which a drive loads; 45 s each (needs pillow too)
cp /tmp/sprays/*.webp assets/plants/
```

The game hangs them on trunks and limbs (`src/route/plant-shapes.ts`) and draws the trees (`src/route/plant-look.ts`). The order of the cells is the same in both files.
