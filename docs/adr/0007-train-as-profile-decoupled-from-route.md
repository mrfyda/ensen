# Train is a first-class profile, decoupled from Route

A **Train** (the unit you drive) is data separate from a **Route** (the
recording). The engine loads a Train profile by id and reads three voicings from
it; the Route supplies the video + telemetry + track geometry.

```
Route   (what was filmed)         Train/Unit (who's driving)       Engine (generic)
──────────────────────────        ──────────────────────────       ──────────────────
config.js / telemetry-route.js    trains/<id>/profile.js           sim.js  (physics loop)
  fps, frames, video                physics: accel/brake/rolling/  audio.js (synth graph)
  keyframes (speed→frame)             maxSpeed                     webcodec-source.js
  sleeperSpacingM                   audio: motor/clatter/hiss      (HUD renderer)
  routes/<id>/meta.json             hud: cab skin (item 3 stub)
```

## Why
Audio (ADR-0005) was the forcing function: motor timbre, brake character, and
notch feel are properties of the **unit**, not the line. Physics
(`maxAccel/maxBrake/rolling`) was already unit-specific but lived in the route
`config.js`; the cab HUD (roadmap item 3) is unit-specific too. Rather than wire
audio to a global config and refactor at item 4, we extracted the Train seam now.

The Train was the natural deep-module boundary: the engine stays generic (one
physics integrator, one Web Audio graph, one HUD renderer) and a Train is pure
data plugged into it. Adding a second unit = a new `trains/<id>/` profile, no
engine change.

## How
- Profiles register into a global `TRAINS` registry keyed by id
  (`trains/cp-uqe-2300/profile.js`). `hud-skin.js` augments the same entry.
- `sim.js` selects by id: `?train=<id>`, default `cp-uqe-2300`. Roadmap item 4's
  Route/Train selection menu replaces that static pick with UI — the registry is
  already the seam it needs.
- The **rail-clatter rate** stays on the Route (`sleeperSpacingM`), not the
  Train: cadence is a property of the track, voiced by the unit. So `audio.js`
  reads both sides — Train for timbre, Route for rhythm.

## Open (deferred to roadmap item 4)
Whether the selected Train **must** match the recording's real unit (authentic;
`meta.json` records it) or may be **any** unit over **any** route (gamey, more
replay). The decoupling here supports both — authentic just filters the menu to
the matching unit; it does not force the choice. Decide when the selection menu
is built.

> **RESOLVED by ADR-0008 (2026-07-19): authentic only.** The Route declares its
> unit (`ROUTE.unit`) and that is what you drive; `?train=<id>` survives as a dev
> override. No Train-selection menu was built — the shell selects a line and a
> service, and the unit follows from the Route.

> **Note:** ADR-0012 replaced the sound this was written around. A profile now says where
> every axle is and what the drive is made of, and the strike of a wheel comes from where
> the track has a gap, so `sleeperSpacingM` is only drawn.

## Status
Accepted. `cp-uqe-2300` (the unit the Campolide→Alverca recording was filmed on)
is the first and only profile; its HUD skin is a stub pending item 3. Relates to
ADR-0005 (audio), ADR-0004 (route package), and DESIGN roadmap items 2–4.

> **Note (2026-07-30):** the "roadmap items" cited above were the POC-era
> numbering, retired to the issue tracker on 2026-07-23 — items 2 (audio) and 3
> (cab HUD skins) are built, item 4 is resolved as above. Left in place as
> historical record; live work is on the tracker. Four profiles now exist
> (`cp-uqe-2300`, `cp-uqe-3500`, `rhb-abe812`, `jrw-kiha120`); the two without a
> HUD skin are ensen#11 (`cp-uqe-3500`) and ensen#16 (`jrw-kiha120`).
