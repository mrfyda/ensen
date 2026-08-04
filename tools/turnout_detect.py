#!/usr/bin/env python3
"""turnout_detect.py — find turnouts in cab video by GAUGE INTRUSION.

ensen#12. The discriminating signal is convergence: a neighbouring rail closing
on ours. This measures it at the one point where it becomes unambiguous — a
turnout is the only place where a rail ends up running THROUGH our own gauge.
Rail COUNT cannot do this (plain double track shows four rails and no turnout);
the interior of our own gauge is bare sleepers and ballast everywhere else.

Four things make it work where two earlier detectors failed (see
docs/media-reconstitution.md):

  * POLARITY-FREE. The intruding rail at t=53 is DARK on bright ballast while
    our own crowns are BRIGHT, and polarity flips again in tunnels. So the
    feature takes |cross-ridge| — the magnitude of a second difference ACROSS
    the line — and never its sign. Two nuisances fall out of the same form:
    ballast is high-contrast but isotropic, killed by the structure-tensor
    coherence; sleepers are coherent but transverse, killed by differencing in
    x only (a horizontal second difference is ~0 on a horizontal line).
  * RECTIFIED. The interior is resampled into gauge-normalised coordinates u,
    so perspective slant and track curvature do not smear a thin intruder
    across the profile — and u then reads directly as "how far across our road
    the intruder has got", which is the convergence measurement itself.
  * A LOCAL GAUGE PRIOR. Do not assume the near-field gauge is fixed: on real
    footage it drifts with camera pitch and stabilisation (measured, see
    docs/media-reconstitution.md). A fixed prior silently picks our-left +
    neighbour-left as "our track" and then scores our own right rail as an
    intruder; a whole-route prior fights the true local value. So the gauge is
    the median over a +-MED_WIN_S/2 buffer around each frame — far longer than a
    turnout, so a turnout cannot drag its own prior, yet local enough to follow
    the drift.
  * A FOLLOWER THAT STAYS ON THE RAILS. The rail pair is tracked as a shortest
    path, and the corridor it is searched in is a prior in its own right: too
    tight and the path is pinned against its own wall over the upper band, too
    loose and it wanders. Getting this wrong does not look like noise, it looks
    like a turnout — a pinned path leaves our own rail inside the interval, so
    OUR OWN rail is what gets scored as the intruder. See follow().

`usweep` in the output is the confirming evidence, and the reason to prefer this
over a per-frame test: it is how far the intruder moved across our gauge while
we passed it. On the verified turnout at 53.75-55.75 u sweeps 0.78 -> 0.23
monotonically. That is convergence in its temporal form.

Output is a candidate list with a score; like tools/switch_mine.py it is a
SHORTLIST TO GO LOOK AT, not a `kind:` label. Confirm in the frames before
authoring, and pin the trim with tools/ingest_sync.py first so emitted times
land where you think they do.

TIMING — an emitted time LEADS the under-cab strike. This measures the crossing
a few metres AHEAD of the camera, and the camera leads the bogies. Snapping a
confirmed candidate to the nearest tools/switch_mine.py thump recovers the real
moment; the offset between the two is the camera-to-bogie distance and only
needs measuring once per Recording. Vision says WHAT, audio says exactly WHEN.

⚠ Verify candidates from LARGE single frames, not from contact sheets, and use
`--dump`, which draws the detected rails AND the claimed intrusion position on
the frame. That turns the judgement into "is there a rail at this line" rather
than "is there a rail somewhere in there" — the second question produced
confidently inverted labels twice while this tool was being built, both times by
reading a rail lying inside the gauge as one of our own.

⚠ And check the frame you are looking at is the frame that was SCORED. --dump
input-seeks; a scan decodes continuously through an fps filter, and the two can
land a frame apart. A frame is several metres at line speed, so the overlay can
show clean track for a candidate that scored on a real intrusion, or the
reverse. Two labels in ensen#12's set were wrong this way, so LABEL FROM
`--verify`, NOT `--dump`: it re-enters the scan over a window and draws the very
frame that produced the number. --dump remains for exploring a time you have no
candidate for.

Per-route validation status, candidate lists and measured precision live on the
issue tracker (ensen#12 and its successors), not in this file — see AGENTS.md for the tracker.

    tools/turnout_detect.py <recording.mp4> --emit candidates.tsv
    tools/turnout_detect.py <recording.mp4> --from 40 --to 70 --trace
    tools/turnout_detect.py <recording.mp4> --dump 55 54 2146

Times are in the recording's own coordinate. Add --offset to shift them into
source time if you are working from an untrimmed download.
"""
import argparse, os, subprocess, sys
import numpy as np

try:
    import cv2
except ImportError:
    sys.exit("needs opencv: uv pip install opencv-python-headless numpy")

# Geometry. These defaults suit a camera mounted low and forward, where our own
# track fills the lower frame. A much wider field of view puts our gauge in far
# fewer pixels and needs --res 1920 with a lower --band; re-derive per Recording
# rather than assuming, and check a --dump before trusting a full run.
#
# The band and the corridor are coupled: a taller band recedes further, so its
# rails move further inward, so the corridor must be wider. Setting one without
# the other is how the follower ends up tracking its own wall -- see follow().
W, H = 960, 540                 # working resolution
YBOT, YTOP = 534, 400           # near-field band (the closest few metres)
BAND = (524, 540)               # bottom strip used to seed the rail pair
XLO, XHI = 60, 900              # ignore outside this (HUD overlays, letterbox)
CTR_TOL = 110.0                 # how far our track's centre may sway
GAUGE_LO, GAUGE_HI = 120, 460   # plausible near-field gauge, px
NU = 64                         # interior resampling columns
EDGE = 0.22                     # gauge fraction masked off at each rail
#   0.22 not 0.14: the coherence box filter spreads each of our own rails ~5 px,
#   and at 0.14 that shoulder was itself the profile peak on clean track.
MED_WIN_S = 20.0                # full width of the gauge-estimate buffer, s
SPAN = 45                       # follower corridor half-width, px; see follow()
CORRIDOR_FRAC = 0.34            # ...as a fraction of band height, when derived


def set_geometry(res, band_top, band_bot, gauge_lo, gauge_hi, xlo, xhi,
                 corridor=None):
    """Re-derive the pixel geometry for a differently-framed recording."""
    global W, H, YBOT, YTOP, BAND, GAUGE_LO, GAUGE_HI, XLO, XHI, CTR_TOL, SPAN
    W, H = res, int(round(res * 9 / 16))
    YBOT = int(round(band_bot * H)) - 1
    YTOP = int(round(band_top * H))
    BAND = (max(0, YBOT - 10), YBOT + 1)
    GAUGE_LO, GAUGE_HI = gauge_lo, gauge_hi
    XLO, XHI = int(round(xlo * W)), int(round(xhi * W))
    CTR_TOL = 0.115 * W
    # Each rail moves inward across the band by an amount set by the band's
    # height and where the track vanishes, NOT by the gauge: measured on
    # Alcantara the total narrowing is ~80 px whether the near-field gauge is
    # 190 px or 340 px. So scale the corridor with the band, and re-check
    # `wall` on any recording framed differently -- this fraction is one
    # route's measurement, not a law.
    SPAN = int(corridor) if corridor else max(
        12, int(round(CORRIDOR_FRAC * (YBOT - YTOP))))


# ── feature ────────────────────────────────────────────────────────────────
def line_map(gray, railpx=7, win=9):
    """Polarity-free THIN-LINE energy: |cross-ridge| * coherence * longitude.

    Three nuisances, three factors:

    * Ballast is high-contrast but isotropic -> killed by the structure-tensor
      coherence (l1-l2)/(l1+l2), ~1 on oriented structure and ~0 on texture.
    * Sleepers are coherent but transverse -> killed by differencing across x
      only; a horizontal second difference is ~0 on a horizontal line.
    * A rail is a thin LINE (two edges a rail-head apart), whereas a shadow
      boundary is a STEP. The cross-ridge 2I(x) - I(x-d) - I(x+d) is ~0 on a
      symmetric step and large on a line of width ~d.

    The ridge factor was A/B'd against plain gradient magnitude. Both separate
    turnouts from the labelled negatives at similar rates, but the ridge form has
    a far better TAIL — its worst negative scored 0.70 against 2.90 — and those
    outliers are pair-selection failures that would surface as false candidates.
    It wins on the tail, not on the median.

    Polarity-free throughout, via |.| on the ridge: an intruding rail can be dark
    on bright ballast while our own crowns are bright, and the polarity flips
    again in tunnels.
    """
    g = cv2.GaussianBlur(gray.astype(np.float32), (0, 0), 1.0)
    d = max(2, int(railpx))
    ridge = np.zeros_like(g)
    ridge[:, d:-d] = 2 * g[:, d:-d] - g[:, : -2 * d] - g[:, 2 * d:]
    ridge = np.abs(ridge)
    gx = cv2.Sobel(g, cv2.CV_32F, 1, 0, ksize=3)
    gy = cv2.Sobel(g, cv2.CV_32F, 0, 1, ksize=3)
    k = (win, win)
    Jxx = cv2.boxFilter(gx * gx, -1, k)
    Jyy = cv2.boxFilter(gy * gy, -1, k)
    Jxy = cv2.boxFilter(gx * gy, -1, k)
    tr = np.maximum(Jxx + Jyy, 0.0)
    dsc = np.sqrt(np.maximum((Jxx - Jyy) ** 2 + 4 * Jxy ** 2, 0.0))
    coh = dsc / (tr + 1e-6)
    theta = 0.5 * np.arctan2(2 * Jxy, Jxx - Jyy)
    # smooth ALONG the line so a continuous rail beats a chance alignment
    out = ridge * coh * np.abs(np.cos(theta))
    return cv2.boxFilter(out, -1, (3, 11))


def bottom_peaks(L, n=8):
    prof = L[BAND[0]:BAND[1]].mean(axis=0)
    prof = cv2.GaussianBlur(prof.reshape(1, -1), (1, 9), 0).ravel()
    q = prof.copy()
    q[:XLO] = 0
    q[XHI:] = 0
    out = []
    for _ in range(n):
        j = int(np.argmax(q))
        if q[j] <= 0:
            break
        out.append((j, float(q[j])))
        q[max(0, j - 30): j + 30] = 0
    return out


def pick_pair(peaks, gauge_hint, ctr):
    """Our two rails: bracketing the camera axis, gauge closest to the hint.

    The hint is what stops a turnout from being mis-read: an intruding rail
    forms a NARROWER pair than our own, so scoring against a slow gauge estimate
    keeps the true rails selected right through the crossing.
    """
    best, bs = None, -1e9
    for a, va in peaks:
        for b, vb in peaks:
            sep = b - a
            if not (GAUGE_LO <= sep <= GAUGE_HI):
                continue
            mid = (a + b) / 2
            if abs(mid - ctr) > CTR_TOL:
                continue
            s = min(va, vb) * 2 + (va + vb)
            s *= 1.0 - 0.0030 * abs(mid - ctr)
            if gauge_hint:
                s *= 1.0 - min(0.90, 1.2 * abs(sep - gauge_hint) / gauge_hint)
            if s > bs:
                bs, best = s, (a, b)
    return best


def follow(L, x0, span=None, max_step=2, smooth=None):
    """Track one rail up the near-field band as a globally optimal path.

    Was a greedy per-row argmax with momentum, which is fine while the rail is
    the brightest thing in its window and wanders as soon as it isn't. A rail
    is continuous, so the right formulation is a shortest path: maximise summed
    line energy along x(y) under a per-row step limit. One bad row can no longer
    capture the track, because the path is chosen for the whole band at once.

    Dynamic programming over a `span`-wide corridor around the seed, vectorised
    across candidate offsets so the cost is a handful of numpy ops per row.

    THE CORRIDOR IS A REAL PRIOR, AND BOTH WAYS OF GETTING IT WRONG COST. It is
    vertical and centred on the BOTTOM seed, but a receding rail moves inward,
    so a corridor narrower than that movement pins the path against its own
    wall over the upper band.

    TOO TIGHT is the worse failure because it is SYSTEMATIC. At the original
    span=26 it happened on essentially every frame of Alcantara: the pair
    separation bottomed out at exactly gaps[0]-52 (2*span) whatever the frame
    held, and `wall` sat at a median of 0.56. The damage is not cosmetic —
    the clamp leaves our own rail some 44 px INSIDE the [xl, xr] interval near
    the top of the band, which on a 230 px gauge is 0.19, just past the EDGE
    mask. So our own rail lands in the gauge-normalised interior and is scored
    as an intruder, while the denominator is sampled off-rail and shrinks. Both
    push the score up. That is ensen#15's "follower divergence", and being
    universal is exactly why no per-frame GATE can catch it — a test only
    separates what is exceptional.

    TOO LOOSE lets the path wander onto neighbouring structure. Measured on
    Alcantara, span=60 barely binds at all (`wall` median 0.01) and is WORSE
    than span=46, which still binds a quarter of its rows: 96% precision at
    92% recall against 92%. So do not read `wall`≈0 as the target. It is a
    diagnostic for which side of the trade you are on, not a thing to minimise.
    """
    if span is None:
        span = SPAN
    n = YBOT - YTOP + 1
    lo = int(round(x0)) - span
    xs_grid = np.arange(lo, lo + 2 * span + 1)
    valid = (xs_grid >= 0) & (xs_grid < W)
    if valid.sum() < 5:
        return None
    k = len(xs_grid)
    if smooth is None:
        smooth = 0.02
    # emission: line energy at each candidate column, per row (bottom -> top)
    rows = np.arange(YBOT, YTOP - 1, -1)
    E = np.full((n, k), 0.0, np.float32)
    E[:, valid] = L[np.ix_(rows, xs_grid[valid])]
    scale = float(E.max()) + 1e-6
    E /= scale
    E[:, ~valid] = -1.0                       # never leave the frame
    # a rail may not jump: staying costs nothing, stepping costs `smooth`
    steps = np.arange(-max_step, max_step + 1)
    pen = smooth * np.abs(steps)
    # ANCHOR THE PATH AT ITS SEED. The corridor is centred on x0 but nothing used
    # to pin the path AT x0, so the DP was free to sit up to `span` away even on
    # the bottom row -- where the rails are widest, brightest and least ambiguous,
    # i.e. exactly where the seed is most trustworthy. Measured on Campolide
    # t=750.25: pick_pair selected a 258 px pair (the route median to the pixel)
    # and gaps[0] came out 305, so the two paths had drifted 47 px apart at the
    # bottom row against a corridor of 46. That is what the "wrong pair of
    # plausible width" candidates actually were -- the pair was right and the
    # FOLLOWER moved -- and it also silently corrupts `gauge`, which is reported
    # as gaps[0] and used for the 22% check and every gauge-based diagnostic.
    best = np.full(k, -1e9, np.float32)
    best[span] = E[0, span]
    back = np.zeros((n, k), np.int8)
    for i in range(1, n):
        # cand[s, x] = best[x - steps[s]] - pen[s]
        cand = np.stack([np.roll(best, s) - p for s, p in zip(steps, pen)])
        for si, s in enumerate(steps):        # roll wraps; kill the wrapped edge
            if s > 0:
                cand[si, :s] = -1e9
            elif s < 0:
                cand[si, s:] = -1e9
        arg = np.argmax(cand, axis=0)
        best = cand[arg, np.arange(k)] + E[i]
        back[i] = steps[arg]
    out = np.zeros(n, np.float32)
    j = int(np.argmax(best))
    for i in range(n - 1, -1, -1):
        out[i] = xs_grid[j]
        j = int(np.clip(j - int(back[i, j]), 0, k - 1))
    return out


def analyse(gray, gauge_hint, ctr):
    return analyse_map(line_map(gray), gauge_hint, ctr)


def local_hint(vid, t, ctr, fps=4.0, fallback=None):
    """The gauge prior scan() would have used at time `t`.

    A one-off frame has no buffer, so --dump used to fall back on the
    whole-route median -- which is exactly the global prior scan() refuses to
    use, and it can select a different pair and report a different score than
    the run that produced the candidate. Since the documented way to verify a
    candidate IS the dump, the dump has to reproduce the scan.
    """
    half = MED_WIN_S / 2
    gs = []
    for _, g in frames(vid, fps, max(0.0, t - half), t + half):
        p = pick_pair(bottom_peaks(line_map(g)), None, ctr)
        if p:
            gs.append(p[1] - p[0])
    return float(np.median(gs)) if len(gs) >= 3 else fallback


def analyse_map(L, gauge_hint, ctr):
    pair = pick_pair(bottom_peaks(L), gauge_hint, ctr)
    if pair is None:
        return None
    xl = follow(L, pair[0])
    xr = follow(L, pair[1])
    if xl is None or xr is None:
        return None
    rows = np.arange(YBOT, YTOP - 1, -1)
    gaps = xr - xl
    if gaps.min() < 60:
        return None
    # Reject the frame outright if the selected pair is not our gauge. When the
    # follower loses a rail it locks onto ballast and the "gauge" jumps -- at
    # t=35.5 it picked 455 px against a local median of 338, i.e. our left rail
    # plus a bright patch of ballast, and then scored our real right rail as an
    # intruder. That produced the single highest score of the whole route (4.54)
    # on plain track. A wrong pair is always wide or narrow of the local median,
    # so this is cheap and catches it at the source.
    if gauge_hint and abs(gaps[0] - gauge_hint) > 0.22 * gauge_hint:
        return None
    # How much of each path is pinned against its corridor wall. The gauge check
    # above only looks at gaps[0] -- the BOTTOM row, where the corridor is
    # centred and so can never be wrong -- which is why a clamped follower used
    # to pass it (ensen#15). This is the same question asked over the whole band.
    wall = float(np.mean((np.abs(xl - xl[0]) >= SPAN - 1) |
                         (np.abs(xr - xr[0]) >= SPAN - 1)))
    us = np.linspace(EDGE, 1 - EDGE, NU)
    strip = np.empty((len(rows), NU), np.float32)
    railE = np.empty(len(rows) * 2, np.float32)
    for i, y in enumerate(rows):
        xs = (xl[i] + us * gaps[i]).astype(np.float32)
        strip[i] = np.interp(xs, np.arange(W), L[y])
        railE[2 * i] = L[y, int(round(min(max(xl[i], 0), W - 1)))]
        railE[2 * i + 1] = L[y, int(round(min(max(xr[i], 0), W - 1)))]
    prof = cv2.GaussianBlur(strip.mean(axis=0).reshape(1, -1), (1, 5), 0).ravel()
    ref = float(np.mean(railE))
    j = int(np.argmax(prof))
    return dict(L=L, xl=xl, xr=xr, rows=rows, gaps=gaps, strip=strip, prof=prof,
                ref=ref, peak=float(prof[j]), wall=wall,
                u=float(EDGE + (1 - 2 * EDGE) * j / (NU - 1)),
                score=float(prof[j]) / (ref + 1e-6),
                gauge=float(gaps[0]))


# ── video ──────────────────────────────────────────────────────────────────
def open_stream(vid, fps, t0=None, t1=None):
    cmd = ["ffmpeg", "-v", "error"]
    if t0:
        cmd += ["-ss", str(t0)]
    cmd += ["-i", vid]
    if t1:
        cmd += ["-t", str(t1 - (t0 or 0))]
    cmd += ["-vf", f"fps={fps},scale={W}:{H}", "-pix_fmt", "gray",
            "-f", "rawvideo", "-"]
    return subprocess.Popen(cmd, stdout=subprocess.PIPE)


def frames(vid, fps, t0=None, t1=None):
    p = open_stream(vid, fps, t0, t1)
    i = 0
    while True:
        buf = p.stdout.read(W * H)
        if len(buf) < W * H:
            break
        yield (t0 or 0) + i / fps, np.frombuffer(buf, np.uint8).reshape(H, W)
        i += 1
    p.stdout.close()
    p.wait()


def one_frame(vid, t):
    p = subprocess.run(
        ["ffmpeg", "-v", "error", "-ss", str(t), "-i", vid, "-frames:v", "1",
         "-vf", f"scale={W}:{H}", "-pix_fmt", "gray", "-f", "rawvideo", "-"],
        capture_output=True, check=True).stdout
    return np.frombuffer(p[: W * H], np.uint8).reshape(H, W)


# ── calibration ────────────────────────────────────────────────────────────
def duration(vid):
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
         "format=duration", "-of", "csv=p=0", vid],
        capture_output=True, text=True, check=True).stdout.strip()
    return float(out)


def calibrate(vid, n=100):
    """Where does OUR track sit at the bottom scanline on this recording?

    Sampled by seeking, not by decoding the whole file. Only the CENTRE is
    fixed here -- the camera is bolted over our own track, so it barely sways.
    The returned gauge is a whole-route median, used only to seed a scan before
    its local buffer fills; the gauge is NOT constant on this footage (190-340
    px), so scan() re-estimates it locally per frame.
    """
    dur = duration(vid)
    ctrs, gs = [], []
    for k in range(n):
        t = dur * (k + 0.5) / n
        try:
            g = one_frame(vid, t)
        except subprocess.CalledProcessError:
            continue
        pk = bottom_peaks(line_map(g))
        # no centre prior yet: take the strongest plausible pair near mid-frame
        p = pick_pair(pk, None, W / 2)
        if p:
            ctrs.append((p[0] + p[1]) / 2)
            gs.append(p[1] - p[0])
    if len(ctrs) < 10:
        return W / 2, None
    return float(np.median(ctrs)), float(np.median(gs))


# ── scan ───────────────────────────────────────────────────────────────────
def scan(vid, fps, t0, t1, trace=False, ctr=None, gauge0=None, on_emit=None):
    """Score every sampled frame, against a LOCAL, SYMMETRIC gauge estimate.

    The gauge prior is what decides which pair of lines is "our track", and
    getting it wrong is the difference between scoring an intruder and scoring
    our own rail. Two things it must not be:

      * causal -- a cold start has no prior at all, so the first samples take
        the strongest bracketing pair whatever its width. At t=35.5 that was
        our left rail plus a bright patch of ballast 455 px away (local median
        338), which scored our real right rail as an intruder and produced the
        highest score of the entire route, 4.54, on plain track;
      * global -- the near-field gauge swings 190-340 px over this recording,
        so the whole-route median (278) fights the true local value (335 at
        t=55) and can select our-left + the intruder instead.

    So: buffer +-MED_WIN_S/2, take the median of the per-frame unconstrained
    pair widths over that window, and score the centre frame against it. The
    window is ~10 s, an order of magnitude longer than a turnout, so a turnout
    cannot drag its own prior, and it tracks the slow framing excursions.
    """
    from collections import deque
    if ctr is None:
        ctr = W / 2
    half = max(3, int(MED_WIN_S * fps / 2))
    buf = deque()          # (t, raw_gauge_or_nan) -- only the widths are used
    rows = []
    if trace:
        print("# t\tscore\tu\tgauge\tpeak\tref\twall", flush=True)

    def emit(t, g, L):
        gs = [b[1] for b in buf if b[1] == b[1]]
        hint = float(np.median(gs)) if len(gs) >= 3 else gauge0
        r = analyse_map(L, hint, ctr)
        if on_emit:
            on_emit(t, g, hint, r)
        if r is None:
            rows.append((t, np.nan, np.nan, np.nan, np.nan, np.nan))
            return
        rows.append((t, r["score"], r["u"], r["gauge"], r["peak"], r["wall"]))
        if trace:
            print(f"{t:8.2f}\t{r['score']:.4f}\t{r['u']:.3f}\t"
                  f"{r['gauge']:.0f}\t{r['peak']:.1f}\t{r['ref']:.1f}\t"
                  f"{r['wall']:.3f}", flush=True)

    pending = deque()
    for t, g in frames(vid, fps, t0, t1):
        L = line_map(g)
        p = pick_pair(bottom_peaks(L), None, ctr)      # unconstrained: noisy,
        buf.append((t, float(p[1] - p[0]) if p else np.nan))      # median is not
        pending.append((t, g, L))
        if len(buf) > 2 * half + 1:
            buf.popleft()
        if len(pending) > half:
            emit(*pending.popleft())
    while pending:
        emit(*pending.popleft())
        if len(buf) > 1:
            buf.popleft()
    return np.array(rows, dtype=float)


def verify(vid, fps, times, ctr, gauge0, prefix="verify"):
    """Draw each time from the frame the SCAN scored, not a fresh seek.

    --dump input-seeks and rebuilds the gauge prior from a separate decode, so
    it can land a frame off the scan and report a different pair, u and score
    for the same nominal time. Measured on Campolide t=33.25: the scan scored
    1.071 at u=0.78, the dump reproduced 0.318 at u=0.24 -- two different
    claims about two different frames, and labelling either one tells you
    nothing about the candidate. Two labels in ensen#12's set are wrong this
    way (ensen#17).

    So do not search for the matching frame: re-enter scan() itself over a
    window wide enough to fill the +-MED_WIN_S/2 gauge buffer, and draw the
    frame it hands to analyse_map(). The numbers are then the scan's numbers by
    construction. The window starts on a whole second because the recordings
    are re-encoded with a keyframe every second (ADR-0004, -g == fps), so an
    input seek there is exact and the fps filter's grid lands where a
    from-zero scan's does.
    """
    dt = 1.0 / fps
    out = []
    for t in times:
        hits = []
        t0 = max(0.0, float(int(t - MED_WIN_S)))
        scan(vid, fps, t0, t + MED_WIN_S / 2 + dt, ctr=ctr, gauge0=gauge0,
             on_emit=lambda ts, g, hint, r: hits.append((ts, g, hint, r))
             if abs(ts - t) < dt / 2 else None)
        if not hits:
            print(f"t={t}: NOT SAMPLED (no scan frame within {dt/2:.3f}s)")
            out.append(None)
            continue
        ts, g, hint, r = hits[0]
        if r is None:
            print(f"t={t}: rejected by the scan at t={ts:.2f} (hint={hint:.0f})")
            out.append(None)
            continue
        p = f"{prefix}_{ts:.2f}.jpg"
        draw(g, r, p)
        print(f"t={ts:.2f} hint={hint:.0f} gauge={r['gauge']:.0f} "
              f"ref={r['ref']:.1f} peak={r['peak']:.1f} u={r['u']:.2f} "
              f"score={r['score']:.3f} wall={r['wall']:.2f} -> {p}")
        out.append(r)
    return out


def candidates(rows, thresh, min_peak, merge_s):
    """Flagged samples grouped into one event per turnout, peak-scored.

    Grouping is on the TIME GAP BETWEEN FLAGGED SAMPLES, so a run of clean
    samples longer than `merge` splits the group. A turnout complex at a station
    throat legitimately produces several events a few seconds apart.
    """
    t, s, u, gg, pk = rows[:, 0], rows[:, 1], rows[:, 2], rows[:, 3], rows[:, 4]
    ok = np.isfinite(s) & (s >= thresh) & (pk >= min_peak)
    idx = np.flatnonzero(ok)
    if not len(idx):
        return []
    groups, cur = [], [idx[0]]
    for a, b in zip(idx, idx[1:]):
        if t[b] - t[a] <= merge_s:
            cur.append(b)
        else:
            groups.append(cur)
            cur = [b]
    groups.append(cur)
    out = []
    for grp in groups:
        k = grp[int(np.argmax(s[grp]))]
        # How far the intruder travelled ACROSS our gauge while we passed it.
        # This is convergence in its temporal form and it is the confirming
        # evidence: on the verified turnout at 53.75-55.75 u sweeps 0.78 -> 0.23
        # monotonically. A big sweep is a rail crossing our road; a stationary
        # peak is more likely lineside furniture or a mis-picked rail.
        uu = u[grp]
        out.append(dict(t=float(t[k]), score=float(s[k]), u=float(u[k]),
                        usweep=float(np.nanmax(uu) - np.nanmin(uu)),
                        gauge=float(gg[k]),
                        t0=float(t[grp[0]]), t1=float(t[grp[-1]]),
                        dur=float(t[grp[-1]] - t[grp[0]]), n=len(grp)))
    return out


# ── diagnostics ────────────────────────────────────────────────────────────
def draw(gray, r, path):
    col = cv2.cvtColor(gray, cv2.COLOR_GRAY2BGR)
    vis = cv2.cvtColor(
        np.clip(r["L"] / (np.percentile(r["L"], 99.5) + 1e-6) * 255, 0, 255)
        .astype(np.uint8), cv2.COLOR_GRAY2BGR)
    for i, y in enumerate(r["rows"]):
        lx, rx = int(r["xl"][i]), int(r["xr"][i])
        gp = rx - lx
        for img in (col, vis):
            img[y, max(0, lx - 1):lx + 2] = (0, 255, 0)
            img[y, max(0, rx - 1):rx + 2] = (0, 0, 255)
            ux = int(lx + r["u"] * gp)
            img[y, max(0, ux - 1):ux + 2] = (255, 0, 255)
    st = np.clip(r["strip"] / (r["strip"].max() + 1e-6) * 255, 0, 255).astype(np.uint8)
    st = cv2.cvtColor(cv2.resize(st, (W, 150), interpolation=cv2.INTER_NEAREST),
                      cv2.COLOR_GRAY2BGR)
    cv2.imwrite(path, np.vstack([col, vis, st]), [cv2.IMWRITE_JPEG_QUALITY, 82])


def main():
    ap = argparse.ArgumentParser(description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("video")
    ap.add_argument("--fps", type=float, default=4.0)
    ap.add_argument("--from", dest="t0", type=float, default=None)
    ap.add_argument("--to", dest="t1", type=float, default=None)
    ap.add_argument("--thresh", type=float, default=0.32,
                    help="intrusion score to flag on. Measured, not guessed: "
                         "the highest threshold that still loses no labelled "
                         "turnout on Alcantara. It moved 0.50 -> 0.32 when the "
                         "follower corridor was widened, because a follower "
                         "that stays ON the rails measures a larger "
                         "denominator — see ensen#15")
    ap.add_argument("--min-peak", type=float, default=25.0,
                    help="absolute energy floor; the score is a ratio to our "
                         "own rails, and in a dark tunnel a small numerator "
                         "over a smaller denominator reads high out of noise")
    ap.add_argument("--merge", type=float, default=2.5,
                    help="seconds; peaks closer than this are one turnout")
    ap.add_argument("--max-score", type=float, default=1.5,
                    help="reject implausibly high scores. The score is the "
                         "intruder's energy over OUR OWN rails', and an intruder "
                         "is a rail like ours, so a ratio far above 1 means the "
                         "denominator is wrong — the follower lost a rail onto "
                         "ballast")
    ap.add_argument("--min-sweep", type=float, default=0.10,
                    help="minimum travel of the intruder across our gauge. A "
                         "real crossing sweeps; a train standing at a platform "
                         "cannot, which is what this rejects")
    ap.add_argument("--gauge-dev", type=float, default=None,
                    help="OPT-IN. Reject a candidate whose peak frame's gauge is "
                         "further than this fraction from the whole-route median. "
                         "Only for a recording whose gauge is actually STABLE: on "
                         "Ōito (gauge 188±) 0.15 drops 10 of 30 candidates, all "
                         "non-turnouts, costing nothing. DO NOT use it on "
                         "Alcantara — that gauge legitimately swings 190-340 px "
                         "with camera pitch, which is the whole reason the prior "
                         "is local (see scan()), and 0.15 there drops 10 of 29 "
                         "candidates INCLUDING the verified turnout at 53.75-55.75. "
                         "Check calibrate()'s median against a --trace before "
                         "trusting this")
    ap.add_argument("--max-dur", type=float, default=None,
                    help="OPT-IN. Reject events longer than this many seconds. A "
                         "turnout is a point feature, and a structure that holds "
                         "a rail-like line in the gauge for much longer is often "
                         "an open-deck bridge: on Ōito --max-dur 8 drops 5 of 12 "
                         "bridges. But DURATION DEPENDS ON --thresh, because a "
                         "lower threshold admits more samples and --merge fuses "
                         "them: Campolide t=13.00 is a 5.5 s event at 0.32 and a "
                         "14 s event at 0.15, and it is a real turnout complex "
                         "both times. So re-measure the cap against the threshold "
                         "you are actually running")
    ap.add_argument("--min-n", type=int, default=2,
                    help="drop events with fewer supporting samples. A real "
                         "crossing persists while the train traverses it; at "
                         "4 fps even 90 km/h gives 2-4 samples")
    ap.add_argument("--offset", type=float, default=0.0,
                    help="ADR-0004 ingest trim, added to emitted times")
    ap.add_argument("--res", type=int, default=960,
                    help="working width; raise for a wide-FOV camera whose "
                         "near-field gauge is only a few dozen px at 960")
    ap.add_argument("--band", type=float, nargs=2, default=(0.741, 0.991),
                    metavar=("TOP", "BOT"),
                    help="near-field band as fractions of frame height")
    ap.add_argument("--gauge", type=float, nargs=2, default=(120, 460),
                    metavar=("LO", "HI"), help="plausible near-field gauge, px")
    ap.add_argument("--xrange", type=float, nargs=2, default=(0.062, 0.938),
                    metavar=("LO", "HI"),
                    help="usable width as fractions; excludes HUD overlays")
    ap.add_argument("--edge", type=float, default=None,
                    help="gauge fraction masked off at EACH rail before the "
                         "interior is searched. 0.22 is measured on Alcantara, "
                         "where our rails carry ~20 units of line energy; a "
                         "sharper recording spreads a wider shoulder past the "
                         "mask and the profile peak pins at the mask edge on "
                         "clean track — watch for u at exactly EDGE or 1-EDGE")
    ap.add_argument("--corridor", type=int, default=None,
                    help="follower corridor half-width, px. Defaults to a "
                         "fraction of the band height. It must exceed how far "
                         "a rail moves inward across the band, or the follower "
                         "tracks its own wall — watch `wall` in the summary")
    ap.add_argument("--emit", help="write candidates to a TSV")
    ap.add_argument("--trace", action="store_true", help="per-frame series")
    ap.add_argument("--dump", nargs="*", type=float, help="diagnostic panels")
    ap.add_argument("--verify", nargs="*", type=float,
                    help="like --dump, but draws the frame the SCAN scored "
                         "instead of a fresh seek — use this to label "
                         "candidates. See verify()")
    a = ap.parse_args()

    set_geometry(a.res, a.band[0], a.band[1], a.gauge[0], a.gauge[1],
                 a.xrange[0], a.xrange[1], a.corridor)
    if a.edge is not None:
        global EDGE
        EDGE = a.edge
    ctr, g0 = calibrate(a.video)
    print(f"# calibrated: track centre x={ctr:.0f} px, typical gauge={g0:.0f} px, "
          f"band={YBOT - YTOP} rows, corridor=+-{SPAN} px", file=sys.stderr)

    if a.verify:
        verify(a.video, a.fps, a.verify, ctr, g0)
        return

    if a.dump:
        for t in a.dump:
            hint = local_hint(a.video, t, ctr, a.fps, g0)
            g = one_frame(a.video, t)
            r = analyse(g, hint, ctr)
            if r is None:
                print(f"t={t}: FAIL (hint={hint:.0f})")
                continue
            p = f"turnout_{t}.jpg"
            draw(g, r, p)
            print(f"t={t}: hint={hint:.0f} gauge={r['gauge']:.0f} "
                  f"ref={r['ref']:.1f} peak={r['peak']:.1f} u={r['u']:.2f} "
                  f"score={r['score']:.3f} wall={r['wall']:.2f} -> {p}")
        return

    rows = scan(a.video, a.fps, a.t0, a.t1, a.trace, ctr, g0)
    cands = [c for c in candidates(rows, a.thresh, a.min_peak, a.merge)
             if c["n"] >= a.min_n and c["usweep"] >= a.min_sweep
             and c["score"] <= a.max_score
             and (a.max_dur is None or c["dur"] <= a.max_dur)
             and (a.gauge_dev is None or not g0
                  or abs(c["gauge"] - g0) <= a.gauge_dev * g0)]
    ok = np.isfinite(rows[:, 1])
    print(f"# {os.path.basename(a.video)}  fps={a.fps}  samples={len(rows)} "
          f"({ok.sum()} scored)  candidates={len(cands)}", file=sys.stderr)
    if ok.sum():
        s = rows[ok, 1]
        print(f"# score  median={np.median(s):.3f} p90={np.percentile(s,90):.3f} "
              f"p99={np.percentile(s,99):.3f} max={s.max():.3f}", file=sys.stderr)
        wl = rows[ok, 5]
        print(f"# wall   median={np.median(wl):.2f} p90={np.percentile(wl,90):.2f}"
              f"  (rows pinned against the corridor; a high value means "
              f"--corridor is too tight and the follower is tracking its wall)",
              file=sys.stderr)
    lines = ["t\tscore\tu\tusweep\tt_start\tt_end\tdur\tn"]
    for c in cands:
        lines.append(f"{c['t']+a.offset:.2f}\t{c['score']:.3f}\t{c['u']:.2f}\t"
                     f"{c['usweep']:.2f}\t{c['t0']+a.offset:.2f}\t"
                     f"{c['t1']+a.offset:.2f}\t{c['dur']:.2f}\t{c['n']}")
    txt = "\n".join(lines)
    if a.emit:
        open(a.emit, "w").write(txt + "\n")
        print(f"# wrote {a.emit}", file=sys.stderr)
    else:
        print(txt)


if __name__ == "__main__":
    main()
