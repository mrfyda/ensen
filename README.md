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

**Driving controls:** `↑`/`↓` notch (Power 4 … Coast … Brake 4) · `Space`
coast · `H` horn · `M` mute · `P` pause · `R` reset · `D` debug · `Esc` back.

Heavy media (`*.mp4`, `frames/`) is gitignored — reconstitute per
`docs/media-reconstitution.md`.

## Where things live

| What | Where |
|---|---|
| Product: audience, positioning, principles | `PRODUCT.md` |
| Decisions + built-state architecture | `DESIGN.md`, `docs/adr/` |
| Domain glossary | `CONTEXT.md` |
| Work (issues, specs) | GitHub Issues on `mrfyda/ensen` — config in `AGENTS.md` |
| Reference reports (sourcing, line speeds, media) | `docs/` |
| Engine | `sim.js`, `webcodec-source.js`, `audio.js`, `shell.js`, `globe.js` |
| Route packages | `routes/<id>/` (ADR-0004) |
| Train profiles (physics + audio voice + cab HUD skin) | `trains/<id>/` (ADR-0007) |
