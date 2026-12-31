# Is three.js's WebGPURenderer worth moving to? (ensen#27)

**Answer: stay with `WebGLRenderer` for now, and do ensen#26 on it.** In Chrome and Firefox a whole
drive runs on the new renderer and looks the same, so the move is possible and small. But it would make
the game slower where it is slowest today, in the cab; in Safari the drive did not start; and it gives
ensen#26 nothing that the present renderer cannot do at the same speed. Waiting costs little: all but one of the shaders have been ported once, in about
230 lines. *What would change the answer* is at the end.

Tested with three.js 0.185.1 on an Apple M3 Pro (36 GB, macOS 27) in December 2026. The code is on the
branch `webgpu-test` and is a prototype; the game does not use it.

## What was tried

`&renderer=webgpu` on any drive (dev server only) draws it with the new renderer, `webgpu-gl` with its
WebGL 2 fallback, and `webgl` with the present one, timed the same way. The new renderer takes the
same three.js materials. What it does not take are the shaders of our own: `ShaderMaterial` and
`onBeforeCompile`. Those were rewritten in TSL in `src/webgpu-test/`. The game's own files changed by
35 lines, nearly all to make renderers in one place (`src/route/renderers.ts`).

Everything on a drive runs: cabs, scenery, tunnels, signals, other trains near and far, dusk and night,
the outside view, the film, and key F. Not tried: the menu, which is newer (ADR-0014).

## The pictures

Fifteen places, each with both renderers at the same moment: at a platform, in the Rossio tunnel and at
its mouth, on open line, beside another train and far from one, signals at dusk, at night, outside. They
look the same. The mean difference is 1.5 to 8 of 255; the present renderer against itself gives 0.2 to
0.4. What is left:

| Difference | Comes from |
| --- | --- |
| Ballast grain, grass tufts and dirt on trains fall elsewhere | Neither. They are random, and the new renderer uses up random numbers for its own names |
| Edges are smoothed a little differently | The renderer (not on the fallback, which smooths as today) |
| The cab's soft shadows differ by a few levels | The renderer |
| The film is about 3 of 255 lighter | The browser: how Chrome copies a `VideoFrame` to WebGPU |
| With the renderer's own order of work (`&pass=own`), lamp halos are larger and more orange, and haze is mixed before tone mapping instead of after | The renderer. The port has each material do its own tone mapping, which avoids it |

No fault of the port is known that shows in a picture.

## The measurements

1280x720, Chrome 147 without a window, on the real graphics card (`apple, metal-3`). The page ran at 120
pictures a second. Every run had a browser of its own, with nothing else heavy running. Medians of 2 or 3
runs. Between runs, medians differed by up to 5%. The 99th percentiles differed by up to 6% in real time, and
by up to a third at six times the speed.

| Drive | | Present | WebGPU | Fallback |
| --- | --- | --- | --- | --- |
| Cascais line, cab (19221) | work of the render calls, median / 99th percentile, ms | 2.0 / 3.7 | 3.5 / 7.2 | 6.1 / 10.3 |
| | frames over 17 ms | 0% | 0% | 0.07% |
| Rossio to Sintra, cab (18839) | render calls, ms | 2.3 / 4.6 | 4.5 / 10.8 | 8.1 / 15.7 |
| | frames over 17 ms | 0% | 0.7% | 1.8% |
| Same at dusk (18703) | render calls, ms | 2.7 / 5.2 | 5.7 / 11.7 | 9.2 / 16.9 |
| | frames over 17 ms | 0% | 1.1% | 3.4% |
| Outside view | render calls, ms | 1.4 / 2.1 | 2.2 / 3.0 | 3.2 / 4.2 |
| | frames over 17 ms | 0% | 0.2% | 0.1% |
| Film behind the windscreen | render calls, ms | 1.9 / 3.9 | 3.1 / 8.2 | |

The median time between frames is 8.3 ms everywhere, which is the screen's 120 a second. The frame budget
(at most 1% of frames over 17 ms on the Cascais drive) is kept by all three. At six times the speed, when
new land comes in quickly, Rossio goes to 0% / 0.9% / 2.6%, and the longest frame to 9 / 58 / 67 ms.

Without waiting for the screen, a whole frame takes:

| | Present | WebGPU | Fallback |
| --- | --- | --- | --- |
| Cascais, cab: frame / graphics card, ms | 3.5 / 6.3 | 4.2 / 3.0 | 6.6 / 6.0 |
| Rossio, cab | 3.1 / 5.1 | 5.2 / 3.5 | 8.9 / 6.2 |
| Outside view | 3.5 / 3.8 | 2.5 / 2.5 | 4.5 / 3.5 |
| Film | 1.7 / 2.0 | 3.1 / 1.6 | |

(In the cab two canvases are drawn. Their times on the card overlap, so their sum is only a guide.)

So the new renderer asks **less of the graphics card, by a third to a half, and more of the processor, by
half to twice as much**. In the cab the processor is what limits the game here, so it gets slower;
outside, it gets faster. Most of the extra is the cab itself: at Rossio 2.1 ms becomes 4.9 on average for the
cab, and 0.8 becomes 1.3 for the world. A cab is many small parts, and they are drawn again for five soft
shadows whenever a lever moves.

| | Present | WebGPU | Fallback |
| --- | --- | --- | --- |
| First picture, Cascais (s) | 3.8 | 4.7 | 5.1 |
| Ready to drive (s) | 4.0 | 5.2 | 5.9 |
| JavaScript memory (MB) | 409 | 511 | 493 |
| Memory of the browser's graphics process (GB) | 3.45 | 3.77 | 3.68 |
| Scripts of a drive, all, gzip (kB) | 785 | 896 | 896 |

Longest frame when something new has to be made, one run each (ms):

| | Present | WebGPU | WebGPU as it comes | Fallback |
| --- | --- | --- | --- | --- |
| The sun moves on, every few minutes | 9 | 9 | **458** | 9 |
| A cut to a place 11 km on | 41 | 75 | 125 | 117 |
| First look from outside | 242 | 450 | 467 | 750 |

"As it comes" is without two mends that the prototype needed, for things that three.js 0.185.1 does:

- **A new sky to mirror makes every shader anew.** The game makes one each time the sun has moved. The
  mend is to draw it into the same texture.
- **Up to 1024 copies of a mesh make a shader for that exact number.** Our squares of plants, sleepers
  and grass all have different numbers. With 200 000 plants in squares a frame took 537 ms, and 0.6 ms
  after the mend, which puts their places in vertex data.

## The film

It plays, on filmed Routes and with key F. The film itself costs next to nothing: a frame that brings a new
picture of it takes at most 0.3 ms longer to draw than one that does not, with either renderer. **In Firefox
it is black, with no error:** Firefox does not copy a `VideoFrame` to a WebGPU texture. Painting the picture
on a canvas first works. That takes 2.1 ms for each new picture in Firefox and 0.1 ms in Chrome.
(`importExternalTexture` does take a `VideoFrame` in Firefox 162 on a Mac, but three.js does not use it here.)

## What only the new one can do

**Plants chosen by the graphics card.** A strip of 60 m on each side of 1.6 km of track; a compute shader
picks what is in view, thins it out with distance, and draws it in one indirect call. Against it, the best
that instancing does: squares of copies, those out of view skipped, far ones drawn in part. Time for a
frame, ms:

| Plants | Present, in squares | New, in squares | New, chosen by the card |
| --- | --- | --- | --- |
| 200 000 | 1.5 | 0.6 | 0.4 |
| 1 000 000 | 1.5 | 1.0 | 1.1 |
| 3 000 000 | 2.7 | 2.4 | 2.8 |
| 8 000 000 | 5.1 | 5.7 | 4.7 |

At a million the ground is already hidden. The present renderer can draw more plants than the land has
room for, so this is no reason to move. On the fallback the card cannot choose at all.

**Ambient occlusion** works and looks good under trains and along platforms and rails. Outside it costs
4.6 ms more on the graphics card and 3.3 ms more of render calls, because three.js's version cannot read
the depth of a smoothed picture and the world has to be drawn twice. The present renderer has the same
effect (`GTAOPass`); it was not timed.

## Browsers

| | WebGPU by default | What was seen |
| --- | --- | --- |
| Chrome | Mac and Windows since 113; Linux on some cards | All of it works |
| Firefox | Windows since 141, Macs with Apple's chips since 145 or 147; not Linux, Android or Intel Macs | Tried in Zen 1.28, which is Firefox 162. WebGPU is on without a setting, with the same picture and 120 a second. Render calls take 5 ms against 2, and the 99th percentile between frames is 17 ms against 9. The film needs the canvas. The fallback works, with 8 ms. The first start took 22 s against 6 |
| Safari | macOS, iOS and iPadOS 26 and later | Tried in Safari 27.0.1. **The drive was not ready after 40 s on WebGPU**, with no error, and was given up; the present renderer was ready in 7 s and kept 60 a second. The film and the plants do run on WebGPU. Why the drive does not was not looked into |

One run each of the page below, on the same Mac. The long first start in Zen is at least partly shaders
that are made once and then kept: in a test build of the same Firefox, WebGPU took 21 s the first time and
6 s the second, and the present renderer 19 s and 6 s. A test build of Safari's engine without WebGPU ran
the fallback, but was ready only after 30 s.

Sources: the [implementation status](https://github.com/gpuweb/gpuweb/wiki/Implementation-Status) kept by
the WebGPU group, [MDN](https://developer.mozilla.org/en-US/docs/Web/API/WebGPU_API) and its data, [caniuse](https://caniuse.com/webgpu),
[WebKit on Safari 26](https://webkit.org/blog/16993/news-from-wwdc25-web-technology-coming-this-fall-in-safari-26-beta/),
[Firefox 147](https://www.firefox.com/en-US/firefox/147.0/releasenotes/) and
[Mozilla's bug 1827116](https://bugzilla.mozilla.org/show_bug.cgi?id=1827116).

`webgpu-check.html` runs a short form of this in any browser, in about a minute and a half:

```
WEBGPU_CHECK=<file for the results> pnpm exec vite --config vite.webgpu.config.ts --port 5227 --strictPort
```

Then open <http://localhost:5227/webgpu-check.html> and press Start.

## The work to move

What each shader took:

| Shader | Lines of TSL | |
| --- | --- | --- |
| Sky | 18 | Easy: line by line |
| Film | 14, and 15 for the canvas | Easy |
| Houses, and what is left out of tiles | 8 | Easy |
| Dirt on trains | 28 | Medium: one helper made a small vector one long, and the paint went white |
| Ground with roads and vines | 45 | Hard: a value first used in one arm of a choice is empty in the other, with no error |
| Tunnel light, and leaves without glare | 60 | Medium to read, easy to write: a lighting model has a place for each of these, where today three.js's own shader text is cut up |
| Lamps | 22 and 19 | Medium: WebGPU has no points larger than a pixel, so each is a quad |

What is left for a real move, all of it small:

1. Put these where the GLSL is now, instead of finding each material by its key.
2. The menu's map: its shaders of the globe, the air and the land, and its lines (`LineMaterial`).
3. `init()` is asynchronous, so the cab, the outside view and the map have to wait for it.
4. The two mends above, and the canvas for the film.
5. A picture of the land may not be closed once it is on the card: the new renderer asks for the first one
   again, and warns. Nothing is seen of it.
6. Win back the time in the cab, by joining its parts into fewer meshes. This is the only open-ended item.

About 400 lines in a dozen files, without the map and the last. No test looks at a shader.

## What ensen#26 gains or loses by staying

- **Materials, and trains from Blender:** nothing either way. Both renderers take the same materials and glTF.
- **Light:** contact shadows can be had now. three.js offers a few effects only for the new renderer, such
  as light thrown back by surfaces (`SSGINode`).
- **Plants:** nothing. The land is full before instancing is slow.
- **Loses:** the lighter load on the graphics card, which may matter on weaker cards or a 4K screen. That
  was not tested.

To keep a later move small, ensen#26 should use textures and three.js's own material settings where it can,
and keep patches to shaders in the files that have them now.

Its light needed more than that. To port as well: what every surface reads through `shutOut` in `tunnels.ts` (the
sun's shadows from `sun-shadows.ts`, the open sky from `sky-shade.ts`, the haze from `haze.ts`, the light of trains
from `window-light.ts`), the sky in `daylight.ts` and `skies.ts`, all of `water.ts`, `cab-mask.ts`, and of the trains
their saloons (`saloon.ts`), the glare of their lamps (`lamps.ts`) and the table that joined parts look their looks up in (`joining.ts`).

## What would change the answer

Look again when one of these is true:

- three.js no longer calls the renderer experimental. Its [manual](https://threejs.org/manual/en/webgpurenderer.html)
  says so for this version, and that one may see "missing features or a better performance with `WebGLRenderer`".
- The drive starts in Safari, and the same drives take no more render time than now: run `tests/webgpu-measure.ts` with a newer three.js.
- ensen#26 wants something only the new one has, and the maintainer prefers the look enough to pay for it.
- The game turns out to be limited by the graphics card on the computers it is played on.
- three.js stops looking after `WebGLRenderer`.
