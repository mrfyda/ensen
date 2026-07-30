# Media reconstitution & ingest recipes

Reference for regenerating the heavy media that git excludes (`frames/`,
`*.mp4` — see `.gitignore`), and the proven disk-light ingest recipe.
(Moved from NEXT-TESTS.md when its work items migrated to the issue tracker,
2026-07-22.)

## Reusable disk-light ingest recipe (proven on Bernina)

```
URL=$(yt-dlp -f 299 -g <id>)
ffmpeg -i "$URL" -vf crop=W:H:X:Y,fps=2 crops/%07d.png   # streams — stores only crops
tools/ocr_overlay.py … --emit routes/<id>/telemetry.js
```

Env: `uv venv v && uv pip install opencv-python-headless numpy` + `tesseract`
(brew). Re-encode invariants for recording.mp4 are in ADR-0004 (`+faststart`,
`-bf 0`, exact ffmpeg command).

## Campolide→Alverca (routes/campolide-alverca, route.mp4)

- Source video: `yt-dlp -f 137 youtube.com/watch?v=0Xwnh6quADk`
- Trim/re-encode:
  `ffmpeg -i cabview1080.mp4 -ss 68 -t 1450 -c:v libx264 -preset veryfast -g 30 -keyint_min 30 -sc_threshold 0 -bf 0 -crf 23 -an -movflags +faststart route_trim.mp4`
  then copy to the repo as `route.mp4` for playback.
- R&D venv (telemetry tooling): `python3 -m venv venv && venv/bin/pip install
  numpy opencv-python-headless torch torchvision transformers`
- R&D scripts live in `tools/` (route_depth_telemetry.py, route_telemetry.py,
  absflow.py, calib.py, mkkeys.py, depth_test.py, raft_test2.py,
  gauge_calib.py, route_gauge.py).
- Gauge calibration constants for THIS recording: vh=246.7, K=8299 (from
  cal_1050.jpg rails + cal_slow.jpg sleeper period 33 px). Current best
  telemetry = far-field + physics filter (4 s median + 1.3 m/s² clamp +
  GPS-verified 24 372 m anchor); backup `telemetry-route-farfield.bak`.

## Bernina (routes/st-moritz-tirano)

- fmt 299 1080p60 → `ffmpeg -ss 94 …` (ADR-0004 exact cmd) → recording.mp4
  (4.7 GB, 420 325 frames / 7012.42 s @ 59.94 fps).
- Download resilience: `--concurrent-fragments 5 --retries infinite --continue`
  (first attempt 403'd mid-download).

## Ōito (routes/minami-otari-itoigawa)

- fmt 299 → `-ss 30` trim of the white-card intro; ends t=3491 at the Itoigawa
  arrival (outro card excluded via frameCount 209 460).
- ⚠ **LOCAL RESEARCH ONLY** — the source video carries an explicit
  "reproduction and secondary use prohibited" notice; recording.mp4 is
  gitignored and must never be redistributed.

## Telemetry R&D pointers

- Full cited research report was deep-research task `wabthteo0`; key leads =
  Metric3D v2, UniDepth V2, Image-as-IMU (ICCV'25). Optical flow, RAFT, audio,
  and depth-differencing were all ruled out for the blurred 30 fps source —
  rationale in ADR-0002/ADR-0006, the open residual is ensen#5, and the R&D
  journal is in git history (the retired NEXT-TESTS.md).
