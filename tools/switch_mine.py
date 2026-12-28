#!/usr/bin/env python3
"""switch_mine.py — mine turnout (switch) crossings from a Recording's SOUNDTRACK.

A turnout is a hole in the rail: the wheels drop and strike the frog and check
rails, so each bogie fires a cluster of hard low-mid thumps. That energy lands
in a 120-500 Hz band, well under the wind/traction hiss and well over the
sub-100 Hz body boom. Plain jointed track thumps too, but at the SLEEPER/joint
cadence — periodic and speed-locked; a turnout is a short aperiodic burst that
stands proud of the local rolling floor.

This is how the 39 Alcantara switch events (ensen#8, commit e42fa61) were
authored, recovered as a repeatable tool. It reads the ORIGINAL download's
audio, because the packaged recording.mp4 is re-encoded `-an` (ADR-0004) and
carries no soundtrack.

!! WHAT THIS CANNOT DO — measured, ensen#8, 2026-07-31 !!
It finds a thump; it cannot say what made it. Bridges, rail joints, tight
curves and platform furniture all hit the same band as a frog. Six of the 39
shipped Alcantara `switch` triggers were checked against the frames and NONE
of them is a turnout: t=21.3 plain track, t=299.5 a steel girder bridge,
t=709.8 a platform road, t=1250.9 a station at 0-12 km/h, t=2146.1 and
t=3033.6 plain double track. So the OUTPUT OF THIS TOOL IS A SHORTLIST OF
TIMES TO GO LOOK AT, never a `kind:` label. Confirm identity in the footage
before authoring, and pin the trim first with tools/ingest_sync.py so the
times land where you think they do.

    yt-dlp -f 140 <id> -o src.m4a
    tools/switch_mine.py src.m4a --offset 30 --telemetry routes/<id>/telemetry.js

`--offset` is the ingest trim (ADR-0004 `-ss`), so emitted times are in ROUTE
source-time — the coordinate `environment.triggers[].t` is read in (src/media/sound/world.ts).

Candidates are NOT ground truth. Validate by eye against the frames before
trusting anything (`--frames` prints the frame index to inspect per candidate).
"""
import argparse, re, subprocess, sys
import numpy as np

SR = 8000          # 4 kHz Nyquist — ample for a 120-500 Hz band
N, HOP = 512, 128  # 64 ms window, 16 ms hop
BAND = (120.0, 500.0)


# ── input ──────────────────────────────────────────────────────────────────
def decode(path, sr=SR):
    """Original download → mono float32 PCM at `sr`."""
    p = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", path, "-ac", "1", "-ar", str(sr),
         "-f", "f32le", "-"], capture_output=True, check=True)
    return np.frombuffer(p.stdout, dtype=np.float32)


def load_keyframes(path):
    """telemetry.js / config.js `keyframes: [{t,v}, ...]` → (t[], v_kmh[])."""
    src = open(path).read()
    i = src.find("keyframes:")
    if i < 0:
        raise SystemExit(f"no keyframes in {path}")
    rows = re.findall(r"\{t:([-\d.]+),v:([-\d.]+)\}", src[i:])
    if not rows:
        raise SystemExit(f"could not parse keyframes in {path}")
    a = np.array(rows, dtype=float)
    return a[:, 0], a[:, 1]


# ── analysis ───────────────────────────────────────────────────────────────
def band_envelope(x):
    """Short-time energy in the thump band → (times[], envelope[])."""
    w = np.hanning(N).astype(np.float32)
    nf = 1 + (len(x) - N) // HOP
    idx = np.arange(N)[None, :] + HOP * np.arange(nf)[:, None]
    S = np.abs(np.fft.rfft(x[idx] * w, axis=1))
    freqs = np.fft.rfftfreq(N, 1 / SR)
    m = (freqs >= BAND[0]) & (freqs < BAND[1])
    env = S[:, m].sum(axis=1)
    return np.arange(nf) * (HOP / SR) + (N / SR) / 2, env


def speed_coupling(t_env, env, kf_t, kf_v, offset):
    """Correlate band energy with SPEED. Natural cab audio is mechanically
    coupled to the train, so this is strongly positive; a music bed is not.
    This is the check that the soundtrack is the TRAIN and not a backing track."""
    v = np.interp(t_env - offset, kf_t, kf_v, left=np.nan, right=np.nan)
    ok = np.isfinite(v)
    if ok.sum() < 100:
        return float("nan")
    # 1 s smoothing on both sides — we want the gross trend, not transients
    k = max(1, int(1.0 / (HOP / SR)))
    sm = lambda a: np.convolve(a, np.ones(k) / k, mode="same")
    return float(np.corrcoef(sm(env[ok]), sm(v[ok]))[0, 1])


def detect(t_env, env, kf_t, kf_v, offset, min_kmh, k_mad, min_gap, floor_s):
    """Peaks that stand proud of the LOCAL rolling floor, while moving.

    The floor is a wide running median: it absorbs the speed-dependent rolling
    noise and the joint cadence, so the threshold self-adapts from a quiet
    30 km/h yard crawl to a 100 km/h main-line blast."""
    # running median + MAD via a strided view (cheap enough at 16 ms hop)
    w = max(3, int(floor_s / (HOP / SR)) | 1)
    pad = np.pad(env, w // 2, mode="edge")
    win = np.lib.stride_tricks.sliding_window_view(pad, w)
    floor = np.median(win, axis=1)
    mad = np.median(np.abs(win - floor[:, None]), axis=1) + 1e-9
    z = (env - floor) / mad

    v = np.interp(t_env - offset, kf_t, kf_v, left=0.0, right=0.0)
    cand = np.where((z > k_mad) & (v >= min_kmh))[0]
    if len(cand) == 0:
        return []

    # cluster: one turnout = a burst of bogie strikes, not one impulse
    events, group = [], [cand[0]]
    for i in cand[1:]:
        if (i - group[-1]) * (HOP / SR) <= min_gap:
            group.append(i)
        else:
            events.append(group); group = [i]
    events.append(group)

    out = []
    for g in events:
        g = np.array(g)
        peak = g[int(np.argmax(z[g]))]          # loudest strike in the burst
        out.append({
            "t": float(t_env[peak] - offset),   # ROUTE source-time
            "z": float(z[peak]),
            "strikes": int(len(g)),
            "span": float((g[-1] - g[0]) * (HOP / SR)),
            "kmh": float(v[peak]),
        })
    return out


# ── output ─────────────────────────────────────────────────────────────────
def main():
    ap = argparse.ArgumentParser(description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("audio", help="ORIGINAL download (has a soundtrack), e.g. src.m4a")
    ap.add_argument("--telemetry", required=True, help="routes/<id>/telemetry.js (speed gate)")
    ap.add_argument("--offset", type=float, default=0.0, help="ingest trim -ss, s")
    ap.add_argument("--fps", type=float, default=60.0, help="for --frames")
    ap.add_argument("--min-kmh", type=float, default=8.0, help="ignore near-standstill")
    ap.add_argument("--k-mad", type=float, default=6.0, help="peak threshold, MADs over floor")
    ap.add_argument("--min-gap", type=float, default=1.2, help="cluster gap, s")
    ap.add_argument("--floor-s", type=float, default=8.0, help="rolling-floor width, s")
    ap.add_argument("--top", type=int, default=0, help="keep only the N strongest")
    ap.add_argument("--frames", action="store_true", help="print frame index per candidate")
    ap.add_argument("--emit", action="store_true", help="print a triggers[] block")
    a = ap.parse_args()

    x = decode(a.audio)
    kf_t, kf_v = load_keyframes(a.telemetry)
    t_env, env = band_envelope(x)

    r = speed_coupling(t_env, env, kf_t, kf_v, a.offset)
    verdict = ("MECHANICAL — soundtrack tracks the train" if r > 0.30 else
               "WEAK — soundtrack may be dubbed/music; do not trust" if r < 0.15 else
               "marginal")
    print(f"# source        {a.audio}  ({len(x)/SR:.0f} s @ {SR} Hz)", file=sys.stderr)
    print(f"# speed-coupling r={r:+.3f}  {verdict}", file=sys.stderr)

    ev = detect(t_env, env, kf_t, kf_v, a.offset,
                a.min_kmh, a.k_mad, a.min_gap, a.floor_s)
    ev = [e for e in ev if e["t"] >= 0]
    if a.top:
        ev = sorted(sorted(ev, key=lambda e: -e["z"])[:a.top], key=lambda e: e["t"])
    print(f"# candidates    {len(ev)}  (k_mad={a.k_mad}, min_kmh={a.min_kmh})", file=sys.stderr)

    if a.emit:
        for e in ev:
            print(f'      {{ t: {e["t"]:.1f}, kind: "switch" }},'
                  f'  // z {e["z"]:.1f}, {e["strikes"]} strikes, {e["kmh"]:.0f} km/h')
    else:
        hdr = f'{"t_route":>9} {"z":>6} {"strikes":>7} {"span":>5} {"km/h":>5}'
        print(hdr + ("  frame" if a.frames else ""))
        for e in ev:
            line = (f'{e["t"]:9.2f} {e["z"]:6.1f} {e["strikes"]:7d} '
                    f'{e["span"]:5.2f} {e["kmh"]:5.0f}')
            if a.frames:
                line += f'  {int(round(e["t"] * a.fps))}'
            print(line)


if __name__ == "__main__":
    main()
