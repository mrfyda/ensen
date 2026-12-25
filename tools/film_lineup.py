#!/usr/bin/env python3
"""Place a cab-ride film on a known track plan, with no camera calibration by hand.

  python3 tools/film_lineup.py signals route.mp4 --work /tmp/lineup
  python3 tools/film_lineup.py align campolide-alverca --work /tmp/lineup

`signals` decodes the film once and measures, from the picture alone:
  - the vanishing point of the track, second by second, from how features spread;
  - how much the view turns between frames;
  - how far the track bed slides between frames, on a strip of ground laid flat;
  - how the rails bend, and how far apart they look.
`align` finds the run along track.json that turns where the film turns. One unknown,
the focal length, sets both the metres per unit of slide and the angle per pixel.

MEASURES only: it writes to --work, never to a Route. Needs numpy, scipy,
opencv-python-headless and ffmpeg. Method and results: docs/film-lineup.md.
"""

import os
for k in ("OMP_NUM_THREADS", "VECLIB_MAXIMUM_THREADS", "OPENBLAS_NUM_THREADS"):
    os.environ.setdefault(k, "1")
import argparse, json, resource, subprocess, sys, time
from multiprocessing import get_context
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
GAUGE = 1.668       # m, Iberian
SECOND = 30         # frames per window; the windows are the unit of everything slow
FLOW_F = 0.78       # focal length / width for the second-order terms of a turn; the result does not depend on it
NEAR, FAR = 0.78, 0.13      # rows of ground used, as fractions of the height below the horizon
ROWS, COLS, SHIFTS = 256, 64, 24
Q = np.linspace(1 / NEAR, 1 / FAR, ROWS)        # height / rows below the horizon: proportional to distance ahead
DQ = Q[1] - Q[0]
M = np.linspace(-0.7, 0.7, COLS)                # sideways / camera height
WIDE = np.linspace(-3.2, 3.2, 160)
GAPS = (1, 4, 16)   # frames between the two strips compared: long gaps resolve low speed


# ── signals ──────────────────────────────────────────────────────────────────

def probe(film):
    out = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
                          "stream=width,height,nb_frames,r_frame_rate", "-of", "json", film], capture_output=True, check=True)
    s = json.loads(out.stdout)["streams"][0]
    a, b = map(int, s["r_frame_rate"].split("/"))
    return s["width"], s["height"], int(s["nb_frames"]), a / b


def read(film, first, count, w, h, fps):
    p = subprocess.Popen(["ffmpeg", "-v", "error", "-threads", "1", "-filter_threads", "1", "-ss", f"{max(0, (first - .5) / fps):.4f}",
                          "-i", film, "-frames:v", str(count), "-pix_fmt", "gray", "-f", "rawvideo", "-"], stdout=subprocess.PIPE)
    try:
        for _ in range(count):
            b = p.stdout.read(w * h)
            if len(b) < w * h:
                return
            yield np.frombuffer(b, np.uint8).reshape(h, w)
    finally:
        p.stdout.close(); p.wait()


def half(g):
    return cv2.resize(g, None, fx=.5, fy=.5, interpolation=cv2.INTER_AREA)


def follow(a, b):
    """Corners followed from frame a to b, kept if following them back returns to the start: x0, y0, x1, y1.

    True corners only: rails, wires and platform edges run along the track, so in a steady bend they stand still
    in the picture, and a point taken on one says that nothing turns."""
    lk = dict(winSize=(17, 17), maxLevel=4)
    p = cv2.goodFeaturesToTrack(a, 500, .0005, 8, blockSize=5, useHarrisDetector=True, k=.2)
    if p is None:
        return np.empty((0, 4))
    q, s, _ = cv2.calcOpticalFlowPyrLK(a, b, p, None, **lk)
    r, t, _ = cv2.calcOpticalFlowPyrLK(b, a, q, None, **lk)
    ok = (s.ravel() == 1) & (t.ravel() == 1) & (np.abs(r - p).reshape(-1, 2).max(1) < .3)
    return np.c_[p.reshape(-1, 2)[ok], q.reshape(-1, 2)[ok]].astype(float)


def spread(tracks, at, w, h, rounds=10, slid=None):
    """The point the picture spreads from, shared by a window, and the turn (yaw, pitch, roll in px) of each frame.

    Once the turn is taken out, every still point moves straight away from that point, whatever its distance.
    `slid` is the rows of ground gone by in each frame. Whatever shows below the horizon is no further off than the
    ground, so a point there that moves slower than the ground was followed wrongly: blur makes such points stand still."""
    f, at = FLOW_F * w, np.array(at, float)
    turn, scale, parts = np.zeros((len(tracks), 3)), .3, []
    for t in tracks:
        x, y = (t[:, 0] + t[:, 2]) / 2 - w / 2, (t[:, 1] + t[:, 3]) / 2 - h / 2
        parts.append((x + w / 2, y + h / 2, t[:, 2] - t[:, 0], t[:, 3] - t[:, 1],
                      np.stack([1 + x * x / f ** 2, x * y / f ** 2, -y / f], 1), np.stack([x * y / f ** 2, 1 + y * y / f ** 2, x / f], 1)))
    for _ in range(rounds):
        hh, g, back, res = np.zeros((2, 2)), np.zeros(2), [], []
        for i, (x, y, u, v, U, V) in enumerate(parts):
            rx, ry = x - at[0], y - at[1]
            r = np.hypot(rx, ry) + 1e-6
            du, dv = u - U @ turn[i], v - V @ turn[i]
            c = (rx * dv - ry * du) / r
            js, jf = -(rx[:, None] * V - ry[:, None] * U) / r[:, None], np.stack([-dv, du], 1) / r[:, None]
            real = np.ones(len(x), bool) if slid is None else (ry < 20) | (dv > .6 * slid[i] * DQ * np.maximum(ry, 0) ** 2 / h)
            k = (np.minimum(1, r / 60) * real / (1 + (c / (2 * scale)) ** 2))[:, None]
            a = np.linalg.inv((js * k).T @ js + 1e-6 * np.eye(3)); b = (js * k).T @ jf; e = -(js * k).T @ c
            hh += (jf * k).T @ jf - b.T @ a @ b; g += -(jf * k).T @ c - b.T @ a @ e
            back.append((a, e, b)); res.append(np.abs(c[real]))
        res = np.concatenate(res)
        scale = 1.48 * np.median(res) + .02 if len(res) else 1.0
        d = np.clip(np.linalg.solve(hh + 1e-3 * np.eye(2), g), -15, 15)
        at = at + d
        for i, (a, e, b) in enumerate(back):
            turn[i] += a @ (e - b @ d)
    sd = np.sqrt(np.diag(np.linalg.inv(hh + 1e-9 * np.eye(2)))) * scale
    return at, sd, turn


def lay_flat(g, at, cols, bend=0.0, q=Q):
    """The ground ahead seen from above: rows even in distance, columns in camera heights to the side, along the bend."""
    down = g.shape[0] / q
    x = at[0] + (cols[None, :] + bend * (q[:, None] / Q[-1]) ** 2) * down[:, None]
    y = np.repeat((at[1] + down)[:, None], len(cols), 1)
    return cv2.remap(g, x.astype(np.float32), y.astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)


def ridge(s):
    """Thin lines along the strip, bright or dark, evened out row by row."""
    s = cv2.GaussianBlur(s.astype(np.float32), (3, 5), 0)
    r = s - (np.roll(s, 3, 1) + np.roll(s, -3, 1)) / 2
    r[:, :3] = r[:, -3:] = 0
    return r / (np.abs(r).mean(1, keepdims=True) * 3 + 2)


BENDS = np.linspace(-2.4, 2.4, 121)


def find_bend(wide, q, last):
    """The bend that makes the lines along the track straightest, near the middle."""
    r, rows = ridge(wide), np.arange(len(q), dtype=np.float32)
    step, mid = WIDE[1] - WIDE[0], np.flatnonzero(np.abs(WIDE) < .9)
    best = np.empty(len(BENDS))
    for i, b in enumerate(BENDS):
        x = mid[None, :] + (b * (q / Q[-1]) ** 2 / step)[:, None]
        s = cv2.remap(r, x.astype(np.float32), np.repeat(rows[:, None], len(mid), 1), cv2.INTER_LINEAR)
        best[i] = np.sort(np.abs(s.mean(0)))[-8:].sum()
    best -= .15 * best.max() * np.minimum(1, np.abs(BENDS - last))      # where nothing is clear, stay
    i = int(np.clip(best.argmax(), 1, len(BENDS) - 2))
    a, b, c = best[i - 1:i + 2]
    return BENDS[i] + (BENDS[1] - BENDS[0]) * np.clip((a - c) / (2 * min(a - 2 * b + c, -1e-9)), -.5, .5), b


def texture(s):
    """What moves with the ground: lines along the track are taken out, light and contrast evened."""
    s = cv2.GaussianBlur(s.astype(np.float32), (3, 1), .8)
    s -= cv2.blur(s, (1, 25))
    return s / (cv2.blur(np.abs(s), (COLS | 1, 25)) + 1.5)


def slide(a, b):
    """Likeness of strip b to strip a slid 0..SHIFTS-1 rows towards the camera."""
    n = ROWS - SHIFTS - 8
    return cv2.matchTemplate(a[:n + SHIFTS - 1], b[:n], cv2.TM_CCOEFF_NORMED)[:, 0]


def first_look(film, w, h, n, fps):
    """A starting vanishing point from a dozen half-seconds across the film."""
    seen = []
    for a in np.linspace(0, n - 40, 14)[1:-1].astype(int):
        g = [half(x) for x in read(film, int(a), 16, w, h, fps)]
        at, sd, _ = spread([follow(x, y) for x, y in zip(g, g[1:])], (w / 4, h / 4), w // 2, h // 2, 40)
        if sd.max() < 1:
            seen.append(at)
    return np.median(seen, 0)


def measure(job):
    """One part of the film. Reads two windows more at either end, so that the parts join without a seam."""
    cv2.setNumThreads(1)
    film, w, h, n, fps, lo, hi, at, out = job
    t0, W = time.time(), SECOND
    a, b = max(0, lo - 2 * W), min(n, hi + 2 * W)
    frames, tracks, seen, old, last, bend = [], [], [], {}, None, 0.0
    rec = {k: [] for k in ("at", "sd", "bend", "clear", "wide")}
    likeness = np.full((hi - lo, len(GAPS), SHIFTS), np.nan, np.float32)
    kept = {}

    def strips(j0, j1):
        nonlocal bend
        c = np.array([a + W * (i + .5) for i in range(len(seen))])
        p = np.array([s[0] for s in seen])
        pos = lambda j: np.array([np.interp(j, c, p[:, 0]), np.interp(j, c, p[:, 1])]) * 2
        mid = [lay_flat(frames[j - base], pos(j), WIDE, 0, Q[::4]).astype(np.float32) for j in range(j0, j1, 5)]
        bend, clear = find_bend(np.mean(mid, 0), Q[::4], bend) if mid else (bend, 0)
        for j in range(j0, j1):
            old[j] = texture(lay_flat(frames[j - base], pos(j), M, bend))
            old.pop(j - max(GAPS) - 1, None)
            if lo <= j < hi:
                for k, gap in enumerate(GAPS):
                    if j - gap in old:
                        likeness[j - lo, k] = slide(old[j - gap], old[j])
                if j % 10 == 0:
                    rec["wide"].append(lay_flat(frames[j - base], pos(j), WIDE, bend, Q[::4]))
                    rec["bend"].append(bend); rec["clear"].append(clear)

    base, done = a, a
    for j, g in enumerate(read(film, a, b - a, w, h, fps), a):
        s = half(g)
        if last is not None:
            tracks.append(follow(last, s))
            if lo <= j < hi:
                kept[j] = tracks[-1]
        last = s
        frames.append(g)
        if len(tracks) == W or (j == b - 1 and tracks):
            p, sd, _ = spread(tracks, at, w // 2, h // 2)
            if sd.max() > 3 or np.abs(p - at).max() > 40:       # standing still: nothing spreads
                p = at
            k = a + W * len(seen)
            if lo <= k < hi:
                rec["at"].append(p); rec["sd"].append(sd)
            seen.append((p, sd)); at, tracks = p, []
            upto = b if j == b - 1 else k + W // 2
            strips(done, upto)
            done = upto
            frames, base = frames[done - base:], done
    np.savez(out, lo=lo, likeness=likeness.astype(np.float16), **{k: np.array(v) for k, v in rec.items()},
             points=np.array([len(kept.get(j, ())) for j in range(lo, hi)]),
             tracks=np.round(np.concatenate(list(kept.values())) * 64).astype(np.uint16))
    use = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / (1e6 if sys.platform == "darwin" else 1e3)
    print(f"  frames {lo}-{hi}: {time.time() - t0:.0f} s, {use:.0f} MB", flush=True)
    return use


def turning(job):
    """The turn in every frame of one part, once the speed is known."""
    part, w, h, slid, at = job
    z = np.load(part)
    n, points, t = z["points"], np.r_[0, np.cumsum(z["points"])], z["tracks"] / 64.
    out = np.zeros((len(n), 3), np.float32)
    for k in range(0, len(n), SECOND):          # the track into frame j is kept at j
        j = np.arange(k, min(k + SECOND, len(n)))
        j = j[n[j] > 0]
        if len(j) > 4 and slid[j].sum() > 3:
            out[j] = spread([t[points[i]:points[i + 1]] for i in j], at[k // SECOND], w // 2, h // 2, 8, slid[j])[2]
    return out


def signals(a):
    w, h, n, fps = probe(a.film)
    t0 = time.time()
    span = [int(x * fps) for x in a.span] if a.span else [0, n]
    at = first_look(a.film, w, h, n, fps)
    print(f"{w}x{h} at {fps:g}, {n} frames; vanishing point starts at {at[0] * 2:.0f}, {at[1] * 2:.0f}")
    a.work.mkdir(parents=True, exist_ok=True)
    cuts = np.unique(np.r_[np.arange(span[0], span[1], 5 * 29 * SECOND), span[1]])
    parts = [a.work / f"part{i:02d}.npz" for i in range(len(cuts) - 1)]
    jobs = [(a.film, w, h, n, fps, int(x), int(y), at, p) for x, y, p in zip(cuts, cuts[1:], parts)]
    with get_context("spawn").Pool(a.workers) as pool:
        most = max(pool.imap_unordered(measure, jobs))
    print(f"  decoded in {time.time() - t0:.0f} s")
    got = [np.load(p) for p in parts]
    z = {k: np.concatenate([g[k] for g in got]) for k in got[0].files if k not in ("lo", "tracks", "points")}
    slid = np.zeros(span[1] - span[0])
    v = np.repeat(ride(z)[0], BLOCK)
    slid[:len(v)] = v
    jobs = [(p, w, h, slid[x - span[0]:y - span[0]], z["at"][(x - span[0]) // SECOND:]) for x, y, p in zip(cuts, cuts[1:], parts)]
    with get_context("spawn").Pool(a.workers) as pool:
        z["turns"] = np.concatenate(pool.map(turning, jobs, 1))
    np.savez(a.work / "signals.npz", fps=fps, size=(w, h), start=span[0], **z)
    for p in parts:
        p.unlink()
    print(f"signals: {time.time() - t0:.0f} s with {a.workers} workers, at most {most:.0f} MB each")


# ── align ────────────────────────────────────────────────────────────────────

BLOCK = 6           # frames per speed sample
FINE = 0.05         # rows per frame between the speeds tried; one step per block is about 0.1 g, all a train can do
CHANGE = 0.05       # likeness a change of speed must gain for each step
KNOT = 20.0         # m between the points the run is solved at


def rail_gap(z):
    """How far apart our two rails look, in camera heights: the strongest pair of lines either side of the middle."""
    step, got = WIDE[1] - WIDE[0], []
    for s in z["wide"][::3]:
        r = np.abs(ridge(s)[:32]).mean(0)
        left, right = np.flatnonzero((WIDE < -.05) & (WIDE > -.9)), np.flatnonzero((WIDE > .05) & (WIDE < .9))
        i, j = left[r[left].argmax()], right[r[right].argmax()]
        fine = []
        for k in (i, j):
            a, b, c = r[k - 1:k + 2]
            fine.append(WIDE[k] + step * np.clip((a - c) / (2 * min(a - 2 * b + c, -1e-6)), -.5, .5))
        got.append(fine[1] - fine[0])
    return np.array(got)


def ride(z):
    """Rows of ground slid per frame, one sample per BLOCK: the best path through the likeness maps a train could take."""
    like = z["likeness"].astype(np.float32)
    n = len(like) // BLOCK
    d = np.arange(0, 14 + 1e-9, FINE)

    def tried(k):
        c = np.nanmean(like[:n * BLOCK, k].reshape(n, BLOCK, SHIFTS), 1)
        at = d * GAPS[k]
        i = np.clip(at.astype(int), 0, SHIFTS - 2); f = np.clip(at - i, 0, 1)
        a, b, e, g = c[:, np.maximum(i - 1, 0)], c[:, i], c[:, i + 1], c[:, np.minimum(i + 2, SHIFTS - 1)]
        y = b + .5 * f * (e - a + f * (2 * a - 5 * b + 4 * e - g + f * (3 * (b - e) + g - a)))
        y[:, at > SHIFTS - 3] = np.nan
        return y

    with np.errstate(all="ignore"):
        import warnings; warnings.simplefilter("ignore", RuntimeWarning)
        one, four, many = (tried(k) for k in range(3))
    one = np.nan_to_num(one, nan=0.0)
    crawl = np.nanmin(np.stack([one, np.nan_to_num(four, nan=9), np.nan_to_num(many, nan=9)]), 0)
    s = np.where(d < .6, crawl, one)            # at a crawl neighbouring speeds look alike in one frame, not in sixteen
    m = len(d)
    best, back = s[0].copy(), np.zeros((n, m), np.int8)
    for i in range(1, n):
        c = np.stack([np.r_[-9e9, best[:-1]] - CHANGE, best, np.r_[best[1:], -9e9] - CHANGE])
        k = c.argmax(0)
        back[i] = k - 1
        best = c[k, np.arange(m)] + s[i]
    o, j = np.empty(n, int), int(best.argmax())
    for i in range(n - 1, -1, -1):
        o[i] = j; j += back[i, j]
    v = d[o]
    for c, reach in ((one, 5), (four, 3), (many, 1)):      # sharpen on the longest gap that still holds this speed
        w = np.nan_to_num(np.take_along_axis(c, np.clip(o[:, None] + np.arange(-reach - 1, reach + 2), 0, m - 1), 1), nan=-1)
        g = np.clip(w.argmax(1), 1, 2 * reach + 1)
        a, b, e = (w[np.arange(n), g + k] for k in (-1, 0, 1))
        x = d[o] + (g - reach - 1 + np.clip((a - e) / (2 * np.minimum(a - 2 * b + e, -1e-6)), -1, 1)) * FINE
        v = np.where((w.min(1) > -1) & (b > .3), np.maximum(x, 0), v)
    from scipy.ndimage import median_filter
    return median_filter(v, 7), s[np.arange(n), o]


class Plan:
    """The path of a track plan: heading at any distance along it."""

    def __init__(self, xy):
        self.xy = xy
        self.s = np.r_[0, np.cumsum(np.hypot(*np.diff(xy, axis=0).T))]
        self.h = np.unwrap(np.arctan2(*np.diff(xy, axis=0).T[::-1]))
        self.m = (self.s[1:] + self.s[:-1]) / 2

    def heading(self, s):
        return np.interp(s, self.m, self.h)

    def bend(self, s, d=2.5):
        return (self.heading(s + d) - self.heading(s - d)) / (2 * d)


def beside(track, plan, station):
    """Where the platform of a station that our path runs along begins and ends."""
    a, d = plan.xy[:-1], np.diff(plan.xy, axis=0)
    at = []
    for p in track["platforms"]:
        if station not in p["station"]:
            continue
        for e in p["edges"]:
            for q in np.array(e["points"]).reshape(-1, 2):
                t = np.clip(((q - a) * d).sum(1) / (d ** 2).sum(1), 0, 1)
                r = np.hypot(*(q - a - t[:, None] * d).T)
                i = r.argmin()
                if r[i] < 2.6:
                    at.append(plan.s[i] + t[i] * np.hypot(*d[i]))
    if not at:
        sys.exit(f"film_lineup: no platform of {station} beside the path")
    return min(at), max(at)
def film_run(z):
    """What the film says, by distance slid: rows of ground gone by and pixels turned, at every BLOCK."""
    v, sure = ride(z)
    fps = float(z["fps"])
    t = (np.arange(len(v)) + 1) * BLOCK / fps + float(z["start"]) / fps
    rows = np.cumsum(v * BLOCK)
    turned = np.cumsum(z["turns"][:len(v) * BLOCK, 0].reshape(-1, BLOCK).sum(1)) * 2      # measured at half size
    gap = rail_gap(z)
    near = np.abs(gap - np.median(gap)) < .05
    at = np.interp(t, (np.arange(len(z["at"])) + .5) * SECOND / fps + float(z["start"]) / fps, z["at"][:, 0] * 2)
    return dict(t=t, v=v, sure=sure, rows=rows, turned=turned, gap=float(np.median(gap[near])), near=float(near.mean()), at=at, high=int(z["size"][1]))


def pivot(film, metre):
    """How far behind the camera the car points along the track, m. In a bend the camera swings out, and the
    vanishing point moves aside by the bend times this."""
    n = 15
    dx, turn = film["rows"][n:] - film["rows"][:-n], film["turned"][n:] - film["turned"][:-n]
    ok = dx > 40
    per_m, aside = turn[ok] / (dx[ok] * metre), film["at"][n // 2:][:len(dx)][ok]
    aside = aside - np.median(aside[np.abs(per_m) < np.percentile(np.abs(per_m), 40)])
    bent = np.abs(per_m) > np.percentile(np.abs(per_m), 85)
    return float(np.clip(-np.median(aside[bent] / per_m[bent]), 0, 40))


SLACK = 0.02        # the slide is trusted to about this, as an error that drifts; sleepers and gauge look steady to 1-2%
DRIFTS = 500.0      # m over which that error changes
HEADING = 0.6       # deg the plan and the film may differ by at a knot; more than the residual, as a map's errors run on
WANDER = 0.05       # deg the summed turn wanders per KNOT
COARSE, OFF = 40.0, 5.0     # m between steps, and between positions tried, in the first search


def search(u, turned, F, plan, back, first, last, reach):
    """Coarse search over all runs: position tried = distance slid + an offset that may only change slowly.
    `first` and `last` are the stretches the run starts and ends in; None leaves that end open."""
    g = np.arange(u[0], u[-1], COARSE)
    psi = np.degrees(np.interp(g, u, turned) / F)
    off = np.arange(-reach, reach + 1e-9, OFF)
    inside = lambda s, span: np.where((s >= span[0]) & (s <= span[1]), 0.0, 9e9) if span else np.zeros(len(s))
    th = np.degrees(plan.heading(g[:, None] + off[None, :] - back))
    cost, moves, steps = inside(g[0] + off, first), [], range(-2, 3)
    for i in range(1, len(g)):
        c = np.full((len(steps), len(off)), 9e9)
        for k, d in enumerate(steps):
            j = np.arange(len(off)) - d
            ok = (j >= 0) & (j < len(off))
            miss = (psi[i] - psi[i - 1]) - (th[i, ok] - th[i - 1, j[ok]])
            c[k, ok] = cost[j[ok]] + np.minimum((miss / HEADING) ** 2, 9) + (d * OFF / (2 * SLACK * COARSE)) ** 2
        b = c.argmin(0)
        moves.append(b); cost = c[b, np.arange(len(off))]
    cost = cost + inside(g[-1] + off, last)
    j = int(cost.argmin()); total = float(cost[j]); path = [j]
    for b in moves[::-1]:
        j -= steps[b[j]]; path.append(j)
    return g, g + off[path[::-1]], total


def refine(u, turned, F, plan, back, g, s, first, last):
    """Smooth least squares from the coarse run: positions, focal length, and a heading drift with a steady part."""
    from scipy.sparse import coo_matrix
    from scipy.sparse.linalg import spsolve
    k = np.linspace(u[0], u[-1], int((u[-1] - u[0]) / KNOT) + 1)
    n, du = len(k), k[1] - k[0]
    x = np.interp(k, g, s); x[k > g[-1]] = s[-1] + k[k > g[-1]] - g[-1]
    psi = np.interp(k, u, turned) / F
    psi = psi - psi[0] + plan.heading(x[0] - back)
    drift, scale = np.zeros(n), 1.0
    rho = np.exp(-du / DRIFTS)
    sh, sb, se = np.radians(HEADING), np.radians(WANDER), SLACK * np.sqrt(1 - rho ** 2)
    psi0 = plan.heading(x[0] - back)
    for it in range(60):
        r, rows, cols, vals, rhs = 0, [], [], [], []

        def add(c, w, b):       # w * (sum of coefficient * unknown) = w * b, unknowns: x, drift, scale, drift per knot
            nonlocal r
            m = len(b)
            for col, co in c:
                rows.append(np.arange(r, r + m)); cols.append(np.broadcast_to(col, m)); vals.append(np.broadcast_to(co, m) * w)
            rhs.append(b * w); r += m

        i = np.arange(n)
        slope = plan.bend(x - back)
        miss = psi0 + (psi - psi0) * scale + drift - plan.heading(x - back)
        w = 1 / sh / np.sqrt(1 + (miss / (2 * sh)) ** 2)
        add([(i, slope), (n + i, -1.0), (2 * n, -(psi - psi0))], w, slope * x + psi0 - plan.heading(x - back))
        add([(n + i[1:], 1.0), (n + i[:-1], -1.0), (2 * n + 1, -1.0)], 1 / sb, np.zeros(n - 1))
        a = i[1:-1]
        add([(a + 1, 1 / du), (a, -(1 + rho) / du), (a - 1, rho / du)], 1 / se, np.full(n - 2, 1 - rho))
        add([(i[1:2], 1 / du), (i[:1], -1 / du)], 1 / SLACK, np.ones(1))
        add([(np.array([n]), 1.0)], 1 / np.radians(5), np.zeros(1))
        add([(np.array([2 * n]), 1.0)], 1 / .1, np.ones(1))
        for span, e in ((first, 0), (last, n - 1)):
            if span and not span[0] <= x[e] <= span[1]:
                add([(np.array([e]), 1.0)], 1 / 5., np.array([np.clip(x[e], *span)]))
        A = coo_matrix((np.concatenate(vals), (np.concatenate(rows), np.concatenate(cols))), shape=(r, 2 * n + 2)).tocsr()
        y = spsolve((A.T @ A + 1e-9 * coo_matrix((np.ones(2 * n + 2), (np.arange(2 * n + 2),) * 2))).tocsc(), A.T @ np.concatenate(rhs))
        step = np.clip(y[:n] - x, -10, 10)
        x, drift, scale = np.maximum.accumulate(x + step), y[n:2 * n], float(np.clip(y[2 * n], .8, 1.25))
        if np.abs(step).max() < .05:
            break
    miss = np.degrees(psi0 + (psi - psi0) * scale + drift - plan.heading(x - back))
    return dict(u=k, x=x, F=F / scale, miss=miss, drift=np.degrees(drift))


LENS = np.arange(.76, 1.17, .04)     # turning may read this much smaller or larger than the gauge says: lenses are not ideal


def line_up(film, plan, first, last, reach=600.0, verbose=False):
    """The run along the plan that fits the film. Returns path metres at every film sample, and how well it fits."""
    row = lambda F: F * GAUGE / film["gap"] * DQ / film["high"]     # m per row slid, from the focal length and the gauge
    if first and last:
        metre = (np.mean(last) - np.mean(first)) / film["rows"][-1]
        tries = [metre]
    else:
        tries = row(film["high"]) * np.exp(np.arange(-.4, .81, .02))
    best = None
    for metre, bent in ((m, b) for m in tries for b in LENS):
        F, back = metre / row(1.0) * bent, pivot(film, metre)
        go = film["rows"] * metre
        moving = np.r_[True, np.diff(go) > 1e-6]
        zero = np.mean(first) if first else np.mean(last) - go[-1]
        u, turned = go[moving] + zero, film["turned"][moving]
        if u[-1] > plan.s[-1] + reach or u[0] < -reach:
            continue
        g, s, cost = search(u, turned, F, plan, back, first, last, reach)
        if best is None or cost < best[0]:
            best = cost, metre, F, back, u, turned, g, s, go + zero
    if best is None or best[0] > 9e8:
        return None
    cost, metre, F, back, u, turned, g, s, go = best
    fit = refine(u, turned, F, plan, back, g, s, first, last)
    at = np.interp(go, fit["u"], fit["x"])
    return dict(t=film["t"], at=at, metre=metre, F=fit["F"], gauge_F=metre / row(1.0), back=back, cost=cost / len(g), miss=float(np.sqrt(np.mean(fit["miss"] ** 2))),
                turn=float(np.degrees(np.std(plan.heading(fit["x"])))), fit=fit, coarse=(g, s))


def ends_of(track, plan, route):
    names = [s["name"] for s in json.loads((route / "meta.json").read_text())["stations"]]
    return beside(track, plan, names[0]), beside(track, plan, names[-1])


def align(a):
    route = ROOT / "routes" / a.route
    track = json.loads((route / "track.json").read_text())
    plan = Plan(np.array(track["path"]).reshape(-1, 2))
    film = film_run(np.load(a.work / "signals.npz"))
    t0 = time.time()
    r = line_up(film, plan, *ends_of(track, plan, route))
    print(f"aligned in {time.time() - t0:.1f} s: film and plan headings differ by {r['miss']:.2f} deg rms, of {r['turn']:.0f} deg of turning")
    print(f"found from the film: {r['metre'] * 1000:.1f} mm per row, turning scale {r['F']:.0f} px, gauge scale {r['gauge_F']:.0f} px, pivot {r['back']:.1f} m behind")
    np.savetxt(a.work / "lineup.csv", np.c_[r["t"], r["at"]], "%.2f", ",", header="t_s,path_m", comments="")
    print(f"wrote {a.work / 'lineup.csv'}")


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("signals"); p.add_argument("film"); p.add_argument("--work", type=Path, required=True)
    p.add_argument("--workers", type=int, default=2); p.add_argument("--span", type=float, nargs=2, help="only these seconds")
    p.set_defaults(run=signals)
    p = sub.add_parser("align"); p.add_argument("route"); p.add_argument("--work", type=Path, required=True); p.set_defaults(run=align)
    a = ap.parse_args()
    a.run(a)
