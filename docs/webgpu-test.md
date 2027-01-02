# Is three.js's WebGPURenderer worth moving to? (ensen#27, asked again in ensen#29)

**Answer, January 2027: not now. Stay with `WebGLRenderer`.** December's main reason is gone: with 5 to 7 draws
the cab is now *faster* on WebGPU. The world is slower there, though, and the world is what makes pictures
late. Together they come out about even on a screen of 120 a second, and the page works two to three times as long
for each picture. That does not pay for a port of some 1,150 statements of shader.

How sure: **fairly sure** that a move now makes the slow places no faster in Firefox. It was the
same in every round and at every place. **Not a full drive**: one place at a time, held still, without some of the
paints. What that leaves open is under *What was not compared*. *What would change the answer* is at the end.

Tested with three.js 0.188 on an Apple M2 with a 60 Hz screen, on 1 and 2 January 2027. December's test was on an M3 Pro
at 120 Hz with three.js 0.185.1: its numbers cannot be set beside these. The code is on the branch `webgpu-test-2`, a
prototype; the game does not use it.

## The measurements

Firefox 162 without a window, pixel ratio 2, in a page of 1280x720. As in the game the cab is drawn at 2 and the world at 1.5. Every run had a browser of its own, old and
new by turns, with nothing else measured beside it. The game builds a place and is then held still; a new renderer of either kind draws that
same scene, with everything shifted a little each time as if the train ran. Medians, in ms.

**A whole picture**, page and graphics card, as the browser shows it, without waiting for the screen:

| Place | World alone, as from outside | | Cab and world, each time | | Cab every third time | |
| --- | --- | --- | --- | --- | --- | --- |
| | **WebGL** | **WebGPU** | **WebGL** | **WebGPU** | **WebGL** | **WebGPU** |
| Coast at Oeiras, 19221 | 6.5 | 7.7 | 12.0 | 9.9 | 8.7 | 8.4 |
| Lisbon Entrecampos, 16420 | 6.4 | 8.6 | 9.3 | 9.4 | 7.7 | 9.0 |
| The 4000, 124 | 6.6 | 7.6 | 10.7 | 9.2 | 8.0 | 8.1 |
| The 3400, 15161 | 6.4 | 7.6 | 11.0 | 9.9 | 8.3 | 8.3 |
| The Douro, 995 | 5.1 | 5.4 | 8.6 | 6.4 | 6.5 | 5.8 |
| Porto Campanhã, outside, 15703 | 8.5 | 10.0 | | | | |
| Runs of each | 3 | 3 | 2 | 2 | 3 | 3 |

The game draws the cab each time on a screen of 60 a second, where there is time enough with either, and every third time on a
quicker one. So the last pair counts where pictures are late today. Between runs these medians differed by up to 5 %.

**The cab alone**, with its whole shader, 3 runs: 3500 3.7 / **2.6**, 3150 6.6 / **4.6** (WebGL / WebGPU).

**Work of the render calls**, on the page:

| | WebGL | WebGPU |
| --- | --- | --- |
| World, six places | 0.6 to 1.4 | 1.3 to 3.9 |
| Cab | 0.1 | 0.2 |
| 99th percentile, world | 1.1 to 2.4 | 3.6 to 9.8 |

Worst is 16420 with its 430 draws: 1.4 / 3.9.

### Can these be trusted?

- **Nothing piled up.** After the loop the card was waited for: at most 0.1 s, which is also how seldom Firefox tells that it is done. That makes the first WebGPU figure above 10.3 at most.
- **Without showing anything**, into a smoothed picture of its own (2 runs): coast, cab and world each time 12.2 / 10.0, world alone 5.6 / 7.7; 16420 9.9 / 7.8 and 5.3 / 7.4. It says the same.
- **One loop says otherwise.** Drawing to the page's canvas again and again within one frame of the page, WebGL takes 5.3 to 6.9 with the cab every third time, and WebGPU 5.9 to 8.7. But WebGL then leaves out the smoothing at the end of each picture, which WebGPU does every time. It is no measure of a picture that is seen, and if anything speaks against moving.
- **A failed shader looked like speed.** At 124 and 15161 WebGPU first drew no sky, and only the pictures told. Those runs were thrown away and done again. The test now stops when a shader fails.

### Where it comes from

| Tried | WebGL | WebGPU | |
| --- | --- | --- | --- |
| 2.2 million triangles in 11 draws, without three.js | 3.0 | **2.3** | The browser's WebGPU is not slow |
| World at a quarter of the size each way, three.js's own materials | 3.1 | 4.2 | The world is slower even with few pixels |
| The same with ten triangles to each of 270 draws | 0.9 | 3.5 | It is the **draws**, not the triangles |
| 16420 when the world stands still and the camera moves: picture | 6.0 | 6.8 | instead of 8.2 |
| the same: render calls | 1.4 | **1.4** | instead of 3.7 |

(One or three short runs each.) So WebGPU is quicker per pixel and per triangle, and three.js's renderer for it dearer for
each thing drawn. Most of that is sending the place of every object again: the game keeps the train at the origin and moves the world, so
all of it is new for each picture. Recording all draws once (`BundleGroup`) cut the render calls to 0.4 ms, but the picture took 9.5 ms; why was not looked into.

## What was not compared

- **Paints:** ground, water, roads, houses' fronts, tunnel linings, trains' dirt, saloons and the joining of their parts had three.js's own material on both sides, with the same light. Lamps, glare and the shade under trains were left out on both. What was compared is 58 % of the real picture's time on WebGL at the Douro and 78 to 93 % elsewhere (one run each). If WebGPU drew all the rest in 30 % less time, as it does the cab, the world alone would still be slower at five of the six places. Only the Douro would turn out faster.
- **Maps drawn while driving:** the shadows of moving trains, the open sky's heights, the mirror of the water. They were drawn once by the game's renderer and copied. Shadows are many draws with few pixels, which is where WebGPU was weakest.
- **Driving:** land that comes in, hitches, memory. In the first round shaders took up to 10 s to make, once; when kept from an earlier start, 0.3 to 1.3 s, against 0.3 to 0.9 with WebGL.
- **Speed in Chrome and Safari**, on purpose.
- **Weaker or other graphics cards,** and Windows.

## The pictures

Seven places in Chrome, by day, at dusk and at night, in the cab and with the camera outside: the mean difference is 0.5 to 2.3 of 255. What is
left is mostly single leaves and edges. Nothing else was seen to differ.

## Browsers

| | What was seen |
| --- | --- |
| Chrome 161 | All that is ported runs and looks right |
| Firefox 162 | The same. Without a window it has WebGPU only with `layers.gpu-process.allow-headless`, and not when Playwright starts it. A `VideoFrame` still comes out black |
| WebKit 27.2, Playwright's build | New in this round: it has WebGPU. Cab and world start, run and look right by day and night. Safari itself was not opened |

To try Safari itself, on the branch `webgpu-test-2`, in a folder with `scenery/` and `timetable/`:

1. `WEBGPU_CHECK=check.jsonl pnpm exec vite --config vite.webgpu.config.ts --port 5227 --strictPort`
2. Open <http://localhost:5227/webgpu-check.html> in Safari and press Start.
3. Leave the tab in front for about three minutes. It shows a table and pictures of both renderers, and writes `check.jsonl`.

## What was wrong in December

| In 0.185.1 | In 0.188 |
| --- | --- |
| A new sky to mirror made every shader anew | **Mended.** Three new skies, no new shader |
| A shader for every number of copies up to 1024 | **Mended.** 10, 20, 35 and 2000 copies share one. By its source, not where a mesh has more than about six attributes of its own |
| Tone mapping needed a buffer, or a patch | **Mended:** `DirectRenderPipeline`. It leaves out materials with a `fragmentNode` |
| A `VideoFrame` is black in Firefox | Still so. By way of a canvas, as in December |
| The drive did not start in Safari | Not known: the whole drive is not ported. The parts that are start in its engine |
| No vertex data of three bytes | **Mended:** it is widened |
| | New: a single number of one or two bytes at a corner stops the renderer. The baked cabs have those |
| | New: a picture that is read without a filter gets no sampler, and WGSL that asks for one fails |
| Called experimental by its [manual](https://threejs.org/manual/en/webgpurenderer.html) | Still so, with "a better performance with `WebGLRenderer`" in some scenes |

## The work to move

About 1,150 statements of GLSL in 34 files, against some 230 lines in December.

| | Statements | State and difficulty |
| --- | --- | --- |
| Cab (`cab-rays.ts`, `baked-cab.ts`) | 183 | Done, 240 lines. Long, but line by line |
| Light of the world (`tunnels.ts`, `sun-shadows.ts`, `sky-shade.ts`, `haze.ts`, `window-light.ts`), sky (`daylight.ts`, `skies.ts`) | 230 | Reading it is done, 200 lines; the mirroring of polished train paint is not. Drawing its maps is not done |
| Plants (`plant-look.ts`) | 116 | Done but for their shadows and taking their pictures, 100 lines |
| Ground, shore, earth, roads | 229 | Not done. Medium: long, and WGSL wants slopes worked out before any branch |
| Water, tunnel linings, gates, steel | 108 | Not done. Medium |
| Trains (`saloon.ts`, `weathering.ts`, `gltf.ts`, `joining.ts`, `lamps.ts`, a display) | 106 | Not done; dirt and lamps were in December. Medium |
| `glow.ts`, `cab-mask.ts`, `cab-light.ts`, `train-sight.ts`, film | 84 | Not done; the first and last were in December. The middle ones read back from the card, which WebGPU only does later |
| Menu (`map-*.ts`) | 91 | Not done |

Two places use WebGL in ways that have to be thought out anew. This was read, not tried:

- **`sun-shadows.ts`** keeps what stands in a second depth picture and lays it back under moving cars. It copies a quarter of a depth picture, which WebGPU only does with whole ones, and wipes a quarter, which it does not do at all. It also changes the target while three.js draws. Each map would need a picture or a layer of its own.
- **`train-forms.ts`** makes textures in strips with calls to WebGL itself (`properties`, `state`, `createFramebuffer`).

Small uniform arrays go into one buffer: WebGPU has room for twelve in a shader, and a cab alone would need more.

## The two extras of ensen#29

Mirroring near things, and light from one surface to the next, would come with a move, and do not pay for it. They cost time on top, where there is none to spare. Neither was tried.

## What would change the answer

Look again when one of these is true. `node tests/webgpu-bench.ts` on the branch does it in a few minutes a place.

- **The world takes far fewer draws**, as cabs now do: at 7 draws WebGPU won by 30 %. ensen#29 wants that anyway, and it helps today's renderer too.
- **The world stands still and the camera moves**, with the origin set anew now and then. That brought the render calls level at the one place tried.
- three.js sends less for each object, or no longer calls the renderer experimental.
- The maintainer wants something only the new renderer has enough to pay for the port.
- three.js stops looking after `WebGLRenderer`.

## December 2026, where it still holds

With three.js 0.185.1, on an M3 Pro, mostly in Chrome:

- **A whole drive ran on WebGPU** in Chrome and Firefox and looked the same, film and key F included. Since then the game's light has become its own.
- **The pattern was the same:** less work for the card (by a third to a half), more for the processor (half to twice as much). The cab, then of 250 to 450 draws, was what made it slower.
- **The WebGL 2 fallback was slower than both** everywhere. Not tried again.
- **Plants chosen by the card** gave nothing: today's renderer draws more plants than the land has room for.
- **Ambient occlusion** (`GTAONode`) cost 4.6 ms on the card and 3.3 ms of render calls outside.
- **WebGPU by default:** Chrome on Mac and Windows; Firefox on Windows and on Macs with Apple's chips, not on Linux, Android or Intel Macs; Safari from 26. See the [implementation status](https://github.com/gpuweb/gpuweb/wiki/Implementation-Status).

All of December's text and numbers are in this file's history, and its code is on the branch `webgpu-test`.
