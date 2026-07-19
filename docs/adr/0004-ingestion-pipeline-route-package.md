# Offline ingestion pipeline → self-contained Route package

A raw Recording becomes a playable Route via an **offline** build pipeline (not
runtime processing): import → optionally mark Segments → measure Telemetry by
optical flow → re-encode the video for WebCodecs (fixed ~1–2 s keyframe interval
so reset/teleport seeks stay cheap) → emit a Route package. The browser only loads
a package and plays it.

This separates heavy content production (Python/ffmpeg/OpenCV, offline) from light
playback (browser/WebCodecs), and *is* the content-scaling moat: drop in a
Recording, get a Route — no manual instrumentation.

## Package layout

`routes/<id>/` containing:
- `recording.mp4` — re-encoded, fixed GOP (POC currently uses `/frames/*.jpg`)
- `telemetry.json` — measured distance→frame mapping (POC: `keyframes` in `config.js`)
- `meta.json` — railway metadata (Operator, Unit, Lines, from/to, region), source &
  attribution, fps, segment bounds, telemetry summary. Much of it comes straight
  from the Recording's own description. See `routes/campolide-alverca/meta.json`.

## Consequences
- The `tools/` scripts (`absflow.py`, `mkkeys.py`, `calib.py`) are the seed of the
  ingest command; productizing them into one `ingest <recording>` step is the work.
- Re-encode GOP length is a tunable trade-off (shorter = cheaper seeks, bigger file).
