#!/usr/bin/env python3
"""ingest_sync.py — pin a Route's trim offset exactly, by frame matching.

Everything authored against the ORIGINAL download (soundtrack events, in-frame
clocks, timetable anchors) arrives in SOURCE time, but the Route package plays
`recording.mp4`, which is that source trimmed by ADR-0004's `-ss`. Get the trim
wrong and every authored timestamp is wrong by the same amount.

The trim is documented per route in `meta.json.recording.reconstitute`, but
documented is not measured: `-ss` lands on the decoder's nearest usable point,
and the figure gets copied by hand between docs. This measures it.

Both files are the same footage, so a short slice of the source can simply be
located inside the recording by image correlation:

    yt-dlp -f "bv*[height=1080]" --download-sections "*300-315" \
           --force-keyframes-at-cuts -o src_slice.mp4 <id>
    tools/ingest_sync.py src_slice.mp4 300 routes/<id>/recording.mp4 --expect 20

Prints the measured trim. On the Alcantara package this returns 20.00 s
against a documented 20 s, at r=0.9995 — i.e. the trim is exact and audio-mined
timestamps need no correction.
"""
import argparse, subprocess
import numpy as np

W, H = 96, 54          # tiny greyscale — we are matching layout, not detail


def frames(path, ss, dur, fps):
    p = subprocess.run(
        ["ffmpeg", "-v", "error", "-ss", f"{ss:.3f}", "-t", f"{dur:.3f}", "-i", path,
         "-vf", f"fps={fps},scale={W}:{H},format=gray", "-f", "rawvideo", "-"],
        capture_output=True, check=True)
    a = np.frombuffer(p.stdout, dtype=np.uint8).astype(np.float32)
    n = a.size // (W * H)
    if n == 0:
        raise SystemExit(f"no frames decoded from {path} at {ss}s")
    return a[: n * W * H].reshape(n, W * H)


def unit(a):
    a = a - a.mean(axis=1, keepdims=True)
    return a / (np.linalg.norm(a, axis=1, keepdims=True) + 1e-9)


def measure(src, src_t, rec, expect, dur, search, fps):
    """Locate the source slice inside the recording; return (trim, r)."""
    A = unit(frames(src, 0, dur, fps))
    lo = max(0.0, src_t - expect - search)
    B = unit(frames(rec, lo, dur + 2 * search, fps))
    if len(B) < len(A):
        raise SystemExit("search window shorter than the slice")
    scores = [float((A * B[s:s + len(A)]).sum(axis=1).mean())
              for s in range(len(B) - len(A) + 1)]
    s = int(np.argmax(scores))
    return src_t - (lo + s / fps), scores[s]


def main():
    ap = argparse.ArgumentParser(description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("source_slice", help="short slice of the ORIGINAL download")
    ap.add_argument("source_t", type=float, help="source time the slice starts at, s")
    ap.add_argument("recording", help="routes/<id>/recording.mp4")
    ap.add_argument("--expect", type=float, required=True, help="documented -ss, s")
    ap.add_argument("--dur", type=float, default=10.0, help="slice length to match, s")
    ap.add_argument("--search", type=float, default=6.0, help="+/- search window, s")
    ap.add_argument("--fps", type=float, default=15.0, help="match sampling rate")
    a = ap.parse_args()

    trim, r = measure(a.source_slice, a.source_t, a.recording,
                      a.expect, a.dur, a.search, a.fps)
    drift = trim - a.expect
    print(f"measured trim  -ss {trim:.2f}s   (documented {a.expect:g}s, "
          f"drift {drift:+.2f}s)   r={r:.4f}")
    if r < 0.9:
        print("  ! weak match — widen --search or pick a slice with more structure")
    elif abs(drift) < 0.1:
        print("  trim is exact; source-time timestamps transfer unchanged")
    else:
        print(f"  SHIFT authored source-time timestamps by {-drift:+.2f}s")


if __name__ == "__main__":
    main()
