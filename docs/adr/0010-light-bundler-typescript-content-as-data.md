# Stack: a light bundler + TypeScript, and all content as data

The engine stops being zero-build. `pnpm` + Vite + TypeScript at `strict`
replace the hand-maintained import map and the `<script>` tag lists; every piece
of content — Route packages, Unit profiles, the lines catalogue — moves out of
authored `.js` and is fetched at run time as YAML/JSON, with JSON Schema as the
one definition of its shape.

The build-facing spec with the ten committed decisions (D1–D10) and the binding
acceptance checklist is the tracker issue **ensen#9** (`ready-for-agent`); this
ADR records the decisions and what was rejected.

Decided 2026-08-04 with the user across a grilling session, then built in nine
steps over `c6a054e..HEAD`.

## What this changes

- **A build step exists.** `pnpm dev` (Vite) serves the app; `pnpm build`
  bundles it. Vite is transpile-only — it does **not** type-check — so
  `pnpm typecheck` (`tsc --noEmit`) is a separate, mandatory command, and it is
  where the type safety actually comes from.
- **Dependencies exist.** `three` and `mp4box` are pnpm dependencies (`vendor/`
  is gone), plus `yaml` for the content loader. This retires two lines that were
  true for months: README's "no dependencies, no build" and DESIGN.md's "zero
  dependencies".
- **The engine is TypeScript at `strict`** — 23 first-party modules, the test
  suite and the Node tooling, all `.ts`.
- **Content is data, fetched at run time.** `routes/<id>/{route.yaml,
  telemetry.json, meta.json}`, `trains/<id>/profile.yaml`, `lines.yaml`. Nothing
  content-shaped is bundled, and nothing content-shaped executes.
- **JSON Schema is the source of truth** for that content: the TypeScript types
  are generated from it (`schemas/types.d.ts`), the Python emitters validate
  against it, the tests assert through it, and the engine validates every file it
  loads.
- **One page per Route** (`route.html?route=<id>`) instead of five
  near-identical hand-maintained ones.

## Rules other documents cite

- **Content-execution rule**: content never arrives as code. A Route or a Unit
  is data (YAML/JSON) fetched by id; the only first-party code a piece of content
  may name is a **HUD skin id** resolved against skins this build ships. This is
  what makes "add a Route without shipping a build" possible in principle, and it
  is why 238 and 197 lines of `ctx.*` cab drawing stayed code while every number
  around them became data.
- **Authored/generated split**: within a Route package, `route.yaml` and
  `meta.json` are AUTHORED (hand-written, comment-annotated), `telemetry.json` is
  GENERATED and never hand-edited. Keeping them in separate files is not tidiness
  — the emitter overwrites the generated one wholesale, and the two used to live
  in one file that was generated *then* hand-annotated, so re-running the emitter
  silently clobbered hand-added `fps`/`unit`/`meta` lines.
- **Provenance-or-frozen rule**: a generated file states how it is produced.
  `telemetry.json`'s `source` block either names a committed input and the
  transform over it — in which case regenerating must reproduce the committed
  bytes exactly, and a test enforces that — or says `regenerable: false` and
  names what is missing. The writer refuses the second kind rather than emitting
  a plausible different series.
- **Derived-not-duplicated rule** (the lines catalogue): a line authors only what
  is not a property of some Route — its id, its name, its services, and which
  service carries the corridor. Country, region, the railway's line names and the
  corridor geometry are DERIVED from that Route's `meta.json`. A field that can
  be derived cannot drift.
- **Sourcing-travels-with-the-number rule**, extended to coordinates: station
  `lat`/`lon` are accompanied by `meta.stationsGeo`, which says how they were
  placed (hand-placed to ~100 m; station infoboxes; OSM halt nodes). Enforced by
  the validator — a coordinate that does not say how it was placed reads as
  surveyed. Same discipline as ADR-0009's limits coverage-gap rule.

## Decisions

- **D1 — a light bundler, and Vite.** Two entries (`index.html`,
  `route.html`), no framework: Canvas, WebCodecs and Web Audio are vanilla APIs
  and a framework adds nothing to a render loop that draws one frame per rAF.
  Vite's dev server was **probed, not assumed**, for the one thing the engine
  cannot do without — HTTP 206 byte ranges (`webcodec-source.ts` seeks by Range;
  without 206 every seek degrades to re-reading the Recording from byte 0). It
  answers 206 with correct `Content-Range`, past the 2 GB mark, for the
  open-ended `bytes=N-` form the demuxer actually sends, and the returned bytes
  checksum-match the file on disk. So there is no proxy in the dev path;
  `tools/serve.py` stays a standalone fallback. (One Vite bug found and ruled
  harmless: a SUFFIX range, `bytes=-N`, returns the FIRST N+1 bytes. The demuxer
  never sends one.)
- **D2 — content lives outside the bundle, fetched at run time.** Bundling a
  420 325-sample series into the app is silly; the real reason is the
  content-execution rule above.
- **D3 — content is pure data, split by origin.** Verified before committing to
  it: the `telemetry.js` and `profile.js` files contained zero functions and zero
  expressions. YAML for the authored half because 50–60% of those files was
  load-bearing annotation (76 of 123 lines in the CP 2300 profile was the
  *sourcing* of its numbers).
- **D4 — HUD skins stay bundled first-party code**, referenced by id from data.
  Accepted consequence: a contributed Unit picks from the shipped skins; a novel
  cab is an engine PR.
- **D5 — verification by frame-exact spot-checks**, not a golden trace: drive the
  engine to a chosen frame, export what it DECODED, and prove it matches ffmpeg's
  frame N *better than* frames N±2 — the argmin is what makes it frame-exact
  rather than frame-ish. Points chosen deliberately: the 59.94 fps Route (the
  documented trap), one stop band, one past frame 300 000. **Accepted risk**:
  drift appearing only between spot-check points goes undetected.
- **D6 — full scope, no phases.**
- **D7 — the acceptance checklist is binding**, and rewriting
  `route-packages.test.js` against the real engine lands first.
- **D8 — one `lines.yaml`**, four fields per line, everything else derived (the
  derived-not-duplicated rule). *Three since ADR-0014: no line is drawn from a Route of its own any
  more.*
- **D9 — JSON Schema is the source of truth**, and the seven Python emitters
  collapse into one schema-validated writer.
- **D10 — `strict: true`, `noUncheckedIndexedAccess` off.** The DOM-null surface
  is a dozen sites; the engine's ~128 index accesses sit in load-bearing math
  (`service-runner`, `shell`, `sim`) where every one would need a `!` assertion
  that adds noise and no safety. Also: **frames mode deleted**, which removes the
  `<img>`-or-`VideoFrame` union no type could pin down.

## Rejected

- **Zero-build JSDoc + `@ts-check` (+ `tsc` for checking only).** Keeps the
  no-build property and gets most of the type safety. Rejected because the
  content problem is the bigger one: the two things that actually hurt were
  authored content executing as `.js` and five hand-maintained route pages
  drifting, and neither is fixed by annotating comments. Once a build exists to
  solve those, paying for JSDoc syntax buys nothing.
- **Bun** (as runtime + bundler + test runner). Fewer moving parts, and its test
  runner would have replaced Vitest. Rejected: the engine's hard constraint is a
  dev server with exact HTTP Range semantics over multi-GB media, and Vite's was
  probed against the real 2.3 GB Recording. Betting the one load-bearing
  behaviour on the less-exercised server was not worth the tidiness.
- **A UI framework now** (Svelte the closest call). The UI-heavy layers — shell,
  HUD, gameplay — are where one would pay off, and the shell is already ~440
  lines of imperative DOM. Rejected for now because the engine's own surface is a
  canvas and a render loop, and a framework there is inert weight. Left open:
  Svelte if a screen later demands it, which is a smaller step from ESM + Vite
  than it was from a zero-build import map.
- **A WASM-targeting language for the engine** (Rust/Zig). No: the engine is
  seek-and-draw. The per-frame work is decode (native already, via WebCodecs) and
  one `drawImage`; the arithmetic between them is a trapezoid integration over a
  Float64Array. There is nothing for WASM to make faster, and it would put a
  compile step between the author and every experiment.
- **Golden-trace verification** — record the engine's full frame/position trace
  before the migration, diff after. Rejected in favour of D5's spot-checks: a
  golden trace proves the arithmetic reproduces itself, which the baseline test
  already does per-Route, but says nothing about whether the *decoder* still
  hands back the frame that arithmetic asked for. That is the half that a new
  bundler, a new module system and a new mp4box major could break, and only a
  decoded-image comparison catches it.
- **`lines/` as a domain peer of `routes/` and `trains/`** (a directory per
  line). Rejected: a line is four fields and one of them is a pointer. A
  directory per line would be three files' worth of ceremony around data that
  fits on four lines, and it would invite exactly the duplication D8 removed.
- **Declarative HUDs** (a cab skin as data: gauges, positions, ranges). Tempting,
  because it would let a contributed Unit ship its own cab. Rejected: the two
  shipped skins are 238 and 197 lines of hand-tuned `ctx.*` — an analogue
  Portuguese driving desk with needle inertia and a modern Stadler TFT — and any
  data language expressive enough for both is a drawing DSL, i.e. a second
  renderer to maintain. Skin ids keep the seam without the DSL.
- **Manufacturing the missing telemetry inputs** (dumping committed keyframes
  back out as CSV so all four Routes could meet the byte-identical gate).
  Rejected as circular: the check would pass while proving nothing about the
  emitter. Acceptance 8 is scoped to the two Routes with a genuine committed
  input, and the other two say `regenerable: false` in their own data.

## Consequences

- **Two commands, not one.** `pnpm typecheck` is not optional and not implied by
  `pnpm build`: Vite transpiles without checking, so a type error ships happily
  until `tsc` runs.
- **`pnpm dev` is the supported way to run the build.** A `vite build` does not
  copy the content directories into `dist/` — by design (D2) — so a distributed
  build would ship them as a served directory alongside it.
- **Content errors fail at load, in the browser.** `content-invariants.ts` holds
  the invariants JSON Schema cannot express (a series that runs forwards, a
  marker beyond its predecessor, an id matching its directory) and both the
  engine and `pnpm schema:check` run the same code. A contributed Route reaches
  the engine without passing through a build, and the failures that matter are
  the quiet ones.
- **A schema change is now a four-file change**, in one direction: edit the
  schema, run `pnpm schema:types`, and the types, the validator, the Python
  writer and the tests all follow. Hand-editing `schemas/types.d.ts` would be a
  fourth definition of the content shape.
- **The suite drives the engine's own arithmetic.** `route-packages.test.ts`
  imports `engine-coordinate.ts` rather than reimplementing the integration, and
  reads each Route's speed ceiling from the Unit profile the engine clamps to.
  Both were mirrors that could have drifted while the suite stayed green.
- **`window.__ensen`** is a dev-only inspection handle (Vite strips it from a
  production build). ES module scope is not reachable from a console the way
  classic-script top-level `let` was, and D5's frame-exact checks work by driving
  the engine to a frame and reading back what it decoded.
- **mp4box 2.4.1 needs `createFile(true)`.** From 1.x on, `keepMdatData`
  defaults to discarding, and with it off the file parses perfectly, reports the
  right track and sample count, emits a byte-identical codec description — and
  delivers ZERO samples. Every symptom points at the decoder.
  `tests/mp4box-demux.test.ts` pins it as an executable fact.
- **Two facts measured on the way that other documents lean on**: `has_b_frames=0`
  holds on all four Recordings (ADR-0004's `-bf 0` invariant is real), and
  st-moritz's media carries `start_pts=960` — a whole frame at 59.94 fps — so
  reference frames must be addressed by exact pts, never by `-ss <seconds>`.
