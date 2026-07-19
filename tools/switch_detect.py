#!/usr/bin/env python3
"""switch_detect.py — PROBE: can we auto-find turnouts in the cab video?

Idea: a turnout adds rails to the track we're on (diverging rail + frog + check
rails). The low evening sun glints off rail heads, so in a near-field ROI centred
on our track, count the bright rail-glint peaks per scanline. Plain track ≈ 2;
a switch transiently bumps it to 3-4. Spikes over time = candidate turnouts.

This is a falsifiable first pass, NOT a finished detector. It prints candidate
times; validate them by eye against the frames before trusting anything.
"""
import sys, glob, os
import numpy as np
import cv2

FRAMES = "/Users/rafaelcortes/code/sim/frames"
FPS = 30
STEP = 3  # sample every Nth frame

# Near-field ROI (fractions of H,W): lower-centre, where our track's rails are.
R0, R1 = 0.60, 0.82
C0, C1 = 0.30, 0.70

def rail_peaks(gray):
    """Avg # of bright vertical-glint peaks across scanlines in the ROI."""
    h, w = gray.shape
    roi = gray[int(R0*h):int(R1*h), int(C0*w):int(C1*w)].astype(np.float32)
    counts = []
    for row in roi[::3]:                      # a few scanlines
        # local brightness relative to the row → rails pop as bright peaks
        sm = cv2.GaussianBlur(row.reshape(1, -1), (1, 9), 0).ravel()
        thr = np.median(sm) + 1.2 * sm.std()
        above = sm > thr
        # count rising edges of "above-threshold" runs = # of bright lines
        edges = np.sum((~above[:-1]) & (above[1:]))
        counts.append(edges)
    return float(np.mean(counts)) if counts else 0.0

def main():
    files = sorted(glob.glob(os.path.join(FRAMES, "f*.jpg")))
    if not files:
        print("no frames found"); sys.exit(1)
    idxs, series = [], []
    for i in range(0, len(files), STEP):
        img = cv2.imread(files[i], cv2.IMREAD_GRAYSCALE)
        if img is None:
            continue
        idxs.append(i + 1)                    # f0001 is frame index 1
        series.append(rail_peaks(img))
    idxs = np.array(idxs); series = np.array(series)
    # smooth over ~1 s and find peaks above baseline
    k = max(1, int(FPS / STEP))
    kern = np.ones(k) / k
    sm = np.convolve(series, kern, mode="same")
    base = np.median(sm)
    thr = base + 0.8                          # >~0.8 extra rails over baseline
    cand = []
    for j in range(1, len(sm) - 1):
        if sm[j] > thr and sm[j] >= sm[j-1] and sm[j] > sm[j+1]:
            cand.append((idxs[j], sm[j]))
    # merge candidates within 1.5 s
    merged = []
    for fr, val in cand:
        if merged and (fr - merged[-1][0]) < 1.5 * FPS:
            if val > merged[-1][1]:
                merged[-1] = (fr, val)
        else:
            merged.append([fr, val])
    print(f"baseline rails ≈ {base:.2f}   threshold {thr:.2f}   ({len(files)} frames)")
    print("frame   t(s)   railcount   <- candidate turnouts")
    for fr, val in merged:
        print(f"{fr:5d}  {fr/FPS:5.1f}   {val:.2f}")
    # dump the full series for inspection
    np.save("/Users/rafaelcortes/code/sim/tools/switch_series.npy",
            np.vstack([idxs, series, sm]))

if __name__ == "__main__":
    main()
