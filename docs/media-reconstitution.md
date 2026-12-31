# Media reconstitution & ingest recipes

Reference for regenerating the heavy media that git excludes (`*.mp4` — see
`.gitignore`), and the proven disk-light ingest recipe.
(Moved from NEXT-TESTS.md when its work items migrated to the issue tracker,
2026-07-22.)

The JPEG frame-sequence path is gone (ensen#9 D10, 2026-08-04) along with
`extract-frames.sh` / `make-synthetic-frames.sh`: a Route is a `recording.mp4`
decoded by WebCodecs, full stop. A leftover `frames/` directory is inert — it
stays gitignored, and nothing reads it.

## Reusable disk-light ingest recipe (proven on Bernina)

```
URL=$(yt-dlp -f 299 -g <id>)
ffmpeg -i "$URL" -vf crop=W:H:X:Y,fps=2 crops/%07d.png   # streams — stores only crops
tools/ocr_overlay.py …                                   # writes WD/series.csv
cp WD/series.csv routes/<id>/speed-ocr.csv
uv run python tools/telemetry_emit.py write <id>       # the ONE writer of telemetry.json
```

The measurement tools write a CSV and nothing else; `telemetry_emit.py` is the
only thing that writes `routes/<id>/telemetry.json`, from the `source` recipe in
that file (ADR-0010 D9). `--emit` is gone — it wrote a JS format nothing reads.

Env: `uv venv v && uv pip install opencv-python-headless numpy` + `tesseract`
(brew) for the OCR step (`tools/ocr_overlay.py`); the emitters themselves run in
the project env (`uv run python …`, deps in `pyproject.toml`). Re-encode invariants for recording.mp4 are in ADR-0004 (`+faststart`,
`-bf 0`, exact ffmpeg command).

## Campolide→Alverca (routes/campolide-alverca, route.mp4)

- Source video: `yt-dlp -f 137 youtube.com/watch?v=0Xwnh6quADk`
- Trim/re-encode:
  `ffmpeg -i cabview1080.mp4 -ss 68 -t 1450 -c:v libx264 -preset veryfast -g 30 -keyint_min 30 -sc_threshold 0 -bf 0 -crf 23 -an -movflags +faststart route_trim.mp4`
  then copy to the repo as `route.mp4` for playback.
- R&D venv (telemetry tooling): the project env `uv run python …` already has
  `jsonschema` and `pyyaml`, which is what lets the emitters validate their own
  output against `schemas/` before writing it (ensen#9 D9). The measurement
  scripts need OpenCV and friends: `uv venv /tmp/rnd && VIRTUAL_ENV=/tmp/rnd uv
  pip install numpy opencv-python-headless` (add `torch torchvision
  transformers` for the depth/RAFT experiments), or `uv pip install --python
  .venv/bin/python …` to widen the project env locally.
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

## Trigger authoring (environment one-shots)

The packaged `recording.mp4` is re-encoded `-an`, so **the soundtrack only
exists on the original download**. Re-fetch it audio-only when authoring —
`yt-dlp -f 140 <id>` is ~25-110 MB and all four sources still carry it.

- `tools/ingest_sync.py` — measure the trim before authoring anything in source
  time. Alcantara measures `-ss 20.00` against a documented 20 (r=0.9995), so
  its timestamps transfer unchanged; do not assume that for the others.
- `tools/switch_mine.py` — mines 120-500 Hz thump-band transients. Its
  `speed-coupling r` doubles as a **soundtrack-validity gate**: Alcantara scores
  r=+0.82, i.e. the audio is mechanically coupled to the train rather than a
  dubbed music bed. Worth running at ingest on any new Recording.

⚠ **Ruled out (ensen#8, 2026-07-31): audio cannot identify a track feature.**
The thump band cannot tell a frog from a girder bridge, a rail joint or a tight
curve. Six shipped Alcantara `switch` triggers were checked against the frames
and none is a turnout (details in the `switch_mine.py` docstring). Two visual
detectors also failed on this footage — `tools/switch_detect.py` (rail-glint
peak counting) and a shear-summed ridge count, which scored *anti*-correlated
with truth (single track 14 "rails", turnout 6, plain double track 4). Rail
*count* cannot separate a turnout from plain double track at all.

- `tools/turnout_detect.py` — **the convergence signal, measured** (ensen#12,
  2026-07-31). A turnout is the only place where a rail runs THROUGH our own
  gauge, so the tool follows our two rails, resamples the interior into
  gauge-normalised coordinates, and scores thin-line energy found in there.
  The feature is polarity-free (`|cross-ridge| x coherence x longitudinal-ness`),
  which is what handles the three nuisances that beat the earlier attempts:
  ballast is high-contrast but incoherent, sleepers are coherent but transverse,
  and rail polarity flips between sun and tunnel. `usweep` in the output is
  convergence in its temporal form — how far the intruder crossed our gauge as
  we passed it. Runs offline at ~4 fps over the recording (~25 min for a 54-min
  route); it is a shortlist, not a `kind:` label.

  A **level crossing** is a gauge intrusion by this measure — a deck between the
  rails is exactly what it looks for — so crossings appear in the output. That
  is useful rather than wrong (the engine wants `crossing_bell` triggers too),
  but it means the list is "track features in our gauge", not "turnouts".

  **Timing**: an emitted time *leads* the under-cab strike by roughly a second
  at 20 km/h — it measures the crossing a few metres ahead of the camera, and
  the camera leads the bogies. Snapping a confirmed candidate to the nearest
  `switch_mine.py` thump recovers the real moment, and the offset is the
  camera-to-bogie distance, measured once per Recording. Vision says *what*,
  audio says exactly *when*.

  Per-route validation status and candidate lists live on the issue tracker.

**Three traps this footage sets, all measured on Alcantara:**

1. **The near-field gauge is not constant** — it swings 190–340 px in slow
   60–200 s excursions, and every onset coincides exactly with a station
   departure (6/6), most likely electronic stabilisation or traction pitch. Any
   fixed geometric prior silently selects our-left + neighbour-left as "our
   track" and then scores our own right rail as an intruder. `turnout_detect.py`
   takes the gauge from a ±10 s median instead. **This is a warning for the
   telemetry tooling too**: ADR-0006's gauge-anchored tracking assumes fixed
   calibration constants (`vh`, `A`, `K`), and this recording does not honour
   that assumption — plausibly related to the curve/platform residual in
   ensen#5.
2. **Do not label this footage from contact sheets.** Reading the gauge interior
   off 400×174 and even 620×248 tiles produced confidently wrong labels twice
   during ensen#12 — in both cases a rail lying inside the gauge was read as one
   of our own, which inverts the label. Verify from large single frames, or from
   `turnout_detect.py --dump`, which draws the detected rails and the intrusion
   peak onto the frame.

   **And check you are looking at the frame that was scored.** A one-off seek
   and a continuous decode through an `fps` filter can land a frame apart, and
   a frame is several metres at line speed — so an overlay can show clean track
   for a candidate that scored on a real intrusion, or the reverse. Compare the
   dump's gauge and score against the `--trace` row before believing either.
   Two of ensen#12's labels were wrong this way (ensen#15).
3. **A tracker parameter can manufacture the very signal it is measuring.**
   The rail follower searches a corridor around its bottom seed; a receding
   rail moves inward across the band, and where the corridor was too narrow to
   allow that, the path pinned against its own wall — leaving *our own rail*
   inside the measured interval, where it was then scored as an intruder. This
   was not an occasional wander but the state of **essentially every frame** of
   the route, which is why it survived a per-frame consistency check: a gate
   only separates what is exceptional. Widening it changed nothing about the
   signal and everything about the measurement (ensen#15).

## Telemetry R&D pointers

- Full cited research report was deep-research task `wabthteo0`; key leads =
  Metric3D v2, UniDepth V2, Image-as-IMU (ICCV'25). Optical flow, RAFT, audio,
  and depth-differencing were all ruled out for the blurred 30 fps source —
  rationale in ADR-0002/ADR-0006, the open residual is ensen#5, and the R&D
  journal is in git history (the retired NEXT-TESTS.md).
