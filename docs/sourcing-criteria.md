# Route sourcing criteria — the ingestion gate

What makes a YouTube cab-ride Recording a viable Route. This is the front gate of
the Ingestion pipeline (ADR-0004): a Recording that fails the must-haves cannot
become a Route no matter how good the CV is. Derived from the DESIGN.md moat note
("auto-telemetry quality is gated by SOURCE FOOTAGE, not the CV algorithm") and the
first three hand-ingested routes.

## Must-have (fail any → not a candidate)

- **Forward driver's-eye view** — out the front window, not a side/passenger window,
  not rear-facing. The whole engine assumes forward-only motion (D7). Must be
  *clean and roughly centred* on the track: reject footage shot through a passenger
  window where a door pillar / window frame obscures a chunk of frame or the view is
  off-centre (frame-verified failure: ScotRail's famous West Highland run —
  `xzOK8dnmXCo` — is a window view with the left ~20% blocked, and 4K/25fps).
- **Single continuous run, one fixed camera** — no jump-cuts, no zoom/pan, no
  picture-in-picture during the ride. Cuts break the monotonic frame→distance
  mapping every downstream stage depends on. Watch out for **switchback lines**
  (Hakone Tozan, Alishan): the train reverses and the footage may flip cameras.
- **Visible track bed + both rails** near the vanishing point — the rail gauge is
  the metric anchor for far-field tracking (ADR-0006).
- **Identifiable unit** — authentic Route–Unit pairing (ADR-0008) means the unit
  *is* the route; we must be able to research a real Train profile for it.
- **Copyright-obtainable** — the right that matters is the filmer's video copyright
  (D3), not the railway. Prefer a contactable creator, ideally a channel with a
  consistent catalogue so one permission relationship yields many routes.

## Strong preference (each materially eases ingestion or fits the brand)

- **On-screen GPS speed overlay** — the single biggest ingestion win. Turns
  telemetry into OCR (`tools/ocr_speed.py`) with *exact* absolute scale (±1–2 km/h),
  skipping the entire optical-flow / gauge-tracking problem. See "Telemetry method"
  below. (This is why the Alcântara route was the cleanest ingest to date.)
- **≥50–60 fps** — shorter exposure → less motion blur → optical flow survives at
  speed. 30 fps already motion-blurs the near track bed to mush above ~40 km/h;
  25 fps is worse. Only relevant when there's no speed overlay.
- **4K (2160p) source** — sharp far field for gauge tracking + clean downscale to
  the 1080p playback encode (ADR-0004).
- **Known / published line length** — pins absolute scale even without a GPS
  overlay (the ×0.9387 re-anchor on Alcântara came from a verified 24 372 m).
- **Golden hour / clear / good light** — the documentary-atmospheric brand
  (PRODUCT.md) *and* less sensor noise/blur.
- **Rich description metadata** — operator, unit, line, from/to, stations. `meta.json`
  is lifted straight from the Recording's own description.

## Nice-to-have

- Clean under-cab audio (music-free) — helps sample-match the unit's voice for the
  synth (ADR-0005); a constant music bed defeats audio-based speed cues.
- Station stops included — station rhythm + departure chimes are authored from the
  stop table (see Alcântara's 16 stops).
- Minimal watermarks/logos over the track bed. (A GPS speedometer is the *one* good
  overlay; everything else obscuring the rails is a liability.)

## Telemetry method decision tree (drives per-route ingest cost)

1. **Baked-in GPS speedometer?** → OCR with `tools/ocr_speed.py`. Exact scale, cheap.
   NOTE: the tool's `green_mask()` is tuned to Rail World PT's green digits; a
   channel with white/other-colour digits needs the mask adapted (and the crop box
   located from a frame). Lowest cost — prefer these sources.
2. **No overlay, but known line length + 4K/≥50fps?** → gauge-anchored far-field
   tracking (ADR-0006, `tools/gauge_calib.py` + `route_gauge.py`), then re-anchor
   total distance to the published length. Correct *shape*; absolute scale from the
   length anchor.
   ⚠️ `gauge_calib.py` hardcodes **1.668 m (Iberian)**. Set it per line:
   standard = 1.435 m, metre-gauge (RhB Bernina, MGB Glacier, most Swiss rack) =
   1.000 m. Wrong gauge = wrong absolute speed.
   ⚠️ Curvy lines (Cintura, Bernina spirals) over-read on curves/platforms — a
   known residual, quantified in docs/adr-0006-scorecard.md, tracked as ensen#5.
3. **Neither** → optical-flow VO (`tools/route_vo.py`), ±25% and blur-limited above
   ~40 km/h. Last resort.

## Channel intelligence (2026-07-19 global search)

- **Baked-in GPS speedometer confirmed only on Japanese channels**: TrainView
  (列車展望チャンネル, tags `速度計・マップ付`) and eENAGA (`[GPS速度計][4K]`). These are
  the cheapest telemetry sources found.
- **Rail Relaxation** (@RailRelaxation) — deepest scenic-Europe 4K/60 forward-cab
  catalogue (Bernina, Glacier, Semmering, Douro, Centovalli, French Alps). Their
  videos carry a baked-in on-screen overlay: speed dial + altitude + **cumulative
  distance** (frame-verified on Bernina: "30 km/h / 2135 m / 26.9 km"). So they are
  **method #1 (OCR)** sources, and the cumulative-distance readout is the *best*
  telemetry target found — OCR distance→time gives the speed/distance mapping with
  exact absolute scale, no gauge tracking or length anchor. Numerals are white on an
  analog dial (not the Rail World PT green), so adapt `ocr_speed.py`'s colour mask.
  (railrelaxation.com also carries interactive GPS maps as a bonus.)
- **Rail World PT** (existing supplier, one permission arranged) is **tapped out**
  for cab rides — only the two already-ingested videos; recent uploads pivoted to
  talking-head content.
- **Nordic flagships** (RailCowGirl, Swedish Railcam) deliberately show only a
  static Vmax (speed-limit) line, no live km/h HUD → method #2/#3, not OCR.

## Verification checklist before committing to ingest

1. URL resolves live (YouTube oEmbed endpoint, or `yt-dlp -F`).
2. `yt-dlp -F` → confirm real max resolution + fps (stronger than title claims;
   ScotRail West Highland is a cautionary case: title reads "HD" but it's 4K/25).
3. Pull frames (`yt-dlp --download-sections` + `ffmpeg`) and eyeball:
   forward-cab view? camera consistent across sampled points (no cuts)? overlay/
   watermark over the rails? If overlay present, note its crop box for `ocr_speed.py`.
4. Unit identifiable → a Train profile can be researched (ADR-0007/0008).

## Reference imagery is not Recording footage

Everything above gates **Recordings** — video we redistribute frame-by-frame as
part of a Route package. Cab reference photos are a different thing and are not
held to the same bar.

A cab HUD skin (`trains/<id>/hud-skin.js`, ADR-0007) is original Canvas 2D
drawing code. Photos of a real driving desk are researched and used as *visual
reference* to hand-draw it; no source pixels ship. That is not redistribution,
so a commercial or CC licence is **not required** for a reference photo.

- **Credit anyway.** Record the reference URL and the photographer in the Train
  profile's `sources`. Not considered required — it is courtesy, and it keeps
  the provenance trail intact for whoever reads the skin next.
- **Prefer freely-licensed references** where they exist (Wikimedia Commons
  often has cab interiors), but their absence is not a blocker. Precedent:
  `cp-uqe-2300` was drawn from trainlogistic.eu, which is not CC-licensed.
- **Separate what is sourced from what is invented.** Both shipped skins carry a
  header comment splitting elements read off the photo from elements that are
  semantic to the sim — unreadable lamp legends, quantities the engine does not
  model. Keep that habit; it is what makes the skins honest.
- **No reference at all → stylize, and label it.** `rhb-abe812` is a plausible
  modern-Stadler synthesis marked "⚠ STYLIZED, NOT photo-faithful", because no
  CC-licensed Allegra cab image exists.

The asymmetry is deliberate. A Recording is republished as filmed, so the
filmer's copyright is the whole question (D3). A hand-drawn instrument panel is
a new work that happens to depict a real object.
