# 沿線 ENSEN — train sim from real cab footage

Drive real rail lines from their actual cab-ride Recordings: your inertial
driving sets a position along the Route, and the matching real frame is shown —
the **free-driving warp** (drive slower or faster than the original Driver and
the footage runs slow-motion or fast-forward, never `playbackRate`). Product
framing in `PRODUCT.md`; vocabulary in `CONTEXT.md`.

Four Routes are ingested: Campolide→Alverca and Alcântara→Castanheira (CP,
Lisbon), St. Moritz→Tirano (RhB Bernina), Minami-Ōtari→Itoigawa (JR West Ōito).

## Run

Needs Node 24+, pnpm and Chrome. WebCodecs playback needs `fetch` and a
Range-capable server for instant seeks; Vite's dev server serves true byte ranges
(probed against a 2.3 GB Recording — ADR-0010 D1), so this is all of it:

```bash
pnpm install
pnpm dev                               # http://localhost:5173 — line → service → drive
```

`tools/serve.py 8137` remains as a standalone Range-capable fallback, out of the
dev path.

**Driving controls:** `↑`/`↓` notch (Power 4 … Coast … Brake 4 … **EB**, one
position below full service brake, 10 s release lockout) · `Space` coast · `H`
horn · `M` mute · `P` pause (freezes clock and physics together) · `R` restart
the service (asks first) · `D` debug · `Esc` abandon — records nothing.

Driving a Route **is** running its real scheduled service, always scored: a task
panel states the current duty, a wall clock runs 1:1 against the measured
timetable, stops commit inside a ±3 m band scored in centimetres, and the run
ends in a driver's debrief (per-station table, four axes, penalties, grade).
Rules and rationale: `docs/adr/0009-gameplay-scored-service-runs.md`.

Heavy media (`*.mp4`) is gitignored — reconstitute per
`docs/media-reconstitution.md`.

## Test

```bash
pnpm test            # Vitest, 81 trace-driven tests
pnpm typecheck       # tsc --noEmit at strict — Vite does NOT type-check
pnpm schema:check    # every content file against schemas/ + its invariants
```

Gameplay logic is tested at one seam — the Service runner — with scripted drive
traces: clock / position / velocity / notch go in, emitted events, engine
commands and the final scorecard come out. `tests/route-packages.test.ts` drives
the real Route packages headless through the engine's own arithmetic, so a bad
schedule anchor or stop table fails here rather than in the browser.
`tests/spot-checks.test.ts` pins every Route's integrated distance to the
pre-migration baseline, exactly.

Two things no headless test can reach: the decoded IMAGE (verified frame-exact
against ffmpeg with `tools/spot_check.py` — ADR-0010 D5) and the audio, which is
verified by ear (ADR-0005).

## Where things live

| What | Where |
|---|---|
| Product: audience, positioning, principles | `PRODUCT.md` |
| Decisions + built-state architecture | `DESIGN.md`, `docs/adr/` |
| Domain glossary | `CONTEXT.md` |
| Work (issues, specs) | GitHub Issues on `mrfyda/ensen` — config in `AGENTS.md` |
| Reference reports (sourcing, line speeds, media) | `docs/` |
| Engine | `sim.ts`, `webcodec-source.ts`, `engine-coordinate.ts`, `audio.ts`, `shell.ts`, `globe.ts` |
| Gameplay (the scored service) | `service-runner.ts` + `service-hud.ts`, `service-results.ts` |
| Content loaders + validation | `route-package.ts`, `trains/registry.ts`, `lines-catalogue.ts`, `content-invariants.ts` |
| Content shape (the source of truth) | `schemas/*.schema.json` → generated `schemas/types.d.ts` |
| Tests | `tests/` (`pnpm test`) |
| Route packages | `routes/<id>/` (ADR-0004) |
| Train profiles (physics + audio voice + cab HUD skin) | `trains/<id>/` (ADR-0007) |
| Lines catalogue (the shell's IA) | `lines.yaml` (ADR-0010 D8) |
