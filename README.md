# 沿線 ENSEN — train sim from real cab footage

Drive real rail lines from their actual cab-ride Recordings: your inertial
driving sets a position along the Route, and the matching real frame is shown —
the **free-driving warp** (drive slower or faster than the original Driver and
the footage runs slow-motion or fast-forward, never `playbackRate`). Product
framing in `PRODUCT.md`; vocabulary in `CONTEXT.md`.

Four Routes are ingested: Campolide→Alverca and Alcântara→Castanheira (CP,
Lisbon), St. Moritz→Tirano (RhB Bernina), Minami-Ōtari→Itoigawa (JR West Ōito).

## Run

WebCodecs playback needs `fetch` + a Range-capable server (instant seeks), and
Chrome:

```bash
python3 tools/serve.py 8137
open http://localhost:8137/            # the ENSEN shell: line → service → drive
```

**Driving controls:** `↑`/`↓` notch (Power 4 … Coast … Brake 4 … **EB**, one
position below full service brake, 10 s release lockout) · `Space` coast · `H`
horn · `M` mute · `P` pause (freezes clock and physics together) · `R` restart
the service (asks first) · `D` debug · `Esc` abandon — records nothing.

Driving a Route **is** running its real scheduled service, always scored: a task
panel states the current duty, a wall clock runs 1:1 against the measured
timetable, stops commit inside a ±3 m band scored in centimetres, and the run
ends in a driver's debrief (per-station table, four axes, penalties, grade).
Rules and rationale: `docs/adr/0009-gameplay-scored-service-runs.md`.

Heavy media (`*.mp4`, `frames/`) is gitignored — reconstitute per
`docs/media-reconstitution.md`.

## Test

```bash
node --test          # no dependencies, no build
```

Gameplay logic is tested at one seam — the Service runner — with scripted drive
traces: clock / position / velocity / notch go in, emitted events, engine
commands and the final scorecard come out. `tests/route-packages.test.js` drives
the real Route packages headless, so a bad schedule anchor or stop table fails
here rather than in the browser. The HUD and the debrief are verified in-browser
by hand, per the cab-HUD-skin precedent.

## Where things live

| What | Where |
|---|---|
| Product: audience, positioning, principles | `PRODUCT.md` |
| Decisions + built-state architecture | `DESIGN.md`, `docs/adr/` |
| Domain glossary | `CONTEXT.md` |
| Work (issues, specs) | GitHub Issues on `mrfyda/ensen` — config in `AGENTS.md` |
| Reference reports (sourcing, line speeds, media) | `docs/` |
| Engine | `sim.js`, `webcodec-source.js`, `audio.js`, `shell.js`, `globe.js` |
| Gameplay (the scored service) | `service-runner.js` + `service-hud.js`, `service-results.js` |
| Tests | `tests/` (`node --test`) |
| Route packages | `routes/<id>/` (ADR-0004) |
| Train profiles (physics + audio voice + cab HUD skin) | `trains/<id>/` (ADR-0007) |
