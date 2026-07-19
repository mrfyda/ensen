#!/usr/bin/env python3
"""Read an on-screen speedometer overlay out of a cab-ride video -> speed profile CSV.

Built for Rail World PT's speed widget (bottom-right, bright-green digits + "km/h"
label on a dark semi-transparent panel, updates ~1 Hz), but the pieces are generic:
color-mask -> glyph segmentation -> template clustering -> human labels the clusters
once -> decode all frames -> clean series.

Usage (two passes):
  1. python tools/ocr_speed.py video.mp4 --crop X,Y,W,H --workdir WD
     -> extracts crops, clusters glyphs, writes WD/clusters.png; label it as
        WD/labels.json ({"0": "6", "1": "km/h-junk", ...}; non-digit labels ignored)
  2. re-run same command -> decodes, cleans, writes --out CSV + stats.

CSV columns: t_s, v_kmh (cleaned, NaN-gaps interpolated <=5s), v_raw_kmh, flag
(ok | miss | reject | interp).
"""
import argparse, json, os, subprocess, sys
import numpy as np, cv2

# ---------- glyph extraction ----------

GLYPH_W, GLYPH_H = 16, 24

def green_mask(img):
    b, g, r = img[:, :, 0].astype(int), img[:, :, 1].astype(int), img[:, :, 2].astype(int)
    return ((g > 120) & (g - np.maximum(b, r) > 40)).astype(np.uint8)

def extract_glyphs(img):
    """-> list of (x, binary GLYPH_HxGLYPH_W float array), left-to-right."""
    m = green_mask(img)
    n, lab, stats, _ = cv2.connectedComponentsWithStats(m, 8)
    keep = np.zeros_like(m)
    for i in range(1, n):
        x, y, w, h, area = stats[i]
        if area >= 25 and 20 <= h <= 140:
            keep[lab == i] = 1
    cols = keep.sum(axis=0)
    on = np.where(cols > 0)[0]
    if len(on) == 0:
        return []
    # split digit segments on column gaps
    segs, start = [], on[0]
    for a, b in zip(on[:-1], on[1:]):
        if b - a > 3:
            segs.append((start, a)); start = b
    segs.append((start, on[-1]))
    out = []
    for x0, x1 in segs:
        sub = keep[:, x0:x1 + 1]
        rows = np.where(sub.sum(axis=1) > 0)[0]
        if len(rows) == 0:
            continue
        patch = sub[rows[0]:rows[-1] + 1].astype(np.float32)
        patch = cv2.resize(patch, (GLYPH_W, GLYPH_H), interpolation=cv2.INTER_AREA)
        out.append((x0, (patch > 0.5).astype(np.float32)))
    return out

# ---------- clustering ----------

class Clusters:
    def __init__(self):
        self.templates, self.counts = [], []
    def assign(self, g, thresh=0.18):
        # best match, not first-within-threshold: a blurred '3' must not land on
        # '8' just because '8' was clustered earlier
        best, bd = -1, thresh
        for i, t in enumerate(self.templates):
            d = np.mean(np.abs(g - t))
            if d < bd:
                best, bd = i, d
        if best >= 0:
            self.counts[best] += 1
            return best
        self.templates.append(g); self.counts.append(1)
        return len(self.templates) - 1

def montage(cl, path):
    scale, pad = 4, 8
    w, h = GLYPH_W * scale, GLYPH_H * scale
    order = np.argsort(cl.counts)[::-1]
    tiles = []
    for i in order:
        img = cv2.resize((cl.templates[i] * 255).astype(np.uint8), (w, h),
                         interpolation=cv2.INTER_NEAREST)
        img = cv2.cvtColor(img, cv2.COLOR_GRAY2BGR)
        img = cv2.copyMakeBorder(img, 24, pad, pad, pad, cv2.BORDER_CONSTANT, value=(40, 40, 40))
        cv2.putText(img, f"{i}:{cl.counts[i]}", (2, 16), cv2.FONT_HERSHEY_SIMPLEX,
                    0.45, (0, 255, 255), 1)
        tiles.append(img)
    per_row = 8
    rows = [np.hstack(tiles[i:i + per_row]) for i in range(0, len(tiles), per_row)]
    wmax = max(r.shape[1] for r in rows)
    rows = [cv2.copyMakeBorder(r, 0, 0, 0, wmax - r.shape[1], cv2.BORDER_CONSTANT,
                               value=(40, 40, 40)) for r in rows]
    cv2.imwrite(path, np.vstack(rows))

# ---------- series cleaning ----------

def clean_series(vals_per_sec, max_gap_s=5):
    v = np.array(vals_per_sec, dtype=float)
    flags = np.array(['ok'] * len(v), dtype=object)
    flags[np.isnan(v)] = 'miss'
    # reject spikes vs rolling median (widget is 1 Hz; a train can't jump 10 km/h/s)
    med = np.copy(v)
    for i in range(len(v)):
        w = v[max(0, i - 2):i + 3]
        w = w[~np.isnan(w)]
        if len(w):
            med[i] = np.median(w)
    bad = ~np.isnan(v) & (np.abs(v - med) > 10)
    v[bad] = np.nan; flags[bad] = 'reject'
    # physical rate limit: a train can't change speed >8 km/h in 1 s (~2.2 m/s^2).
    # Catches SUSTAINED misreads that defeat the rolling median (e.g. 130,155,181,181).
    # Forward pass against the last accepted value, gap-scaled.
    last_i = None
    for i in range(len(v)):
        if np.isnan(v[i]):
            continue
        if last_i is not None and abs(v[i] - v[last_i]) > 8 * (i - last_i):
            v[i] = np.nan; flags[i] = 'reject'
        else:
            last_i = i
    # interpolate short interior gaps
    isn = np.isnan(v)
    idx = np.where(~isn)[0]
    if len(idx) > 1:
        i = idx[0]
        while i < idx[-1]:
            if isn[i]:
                j = i
                while isn[j]:
                    j += 1
                if j - i <= max_gap_s:
                    v[i:j] = np.interp(np.arange(i, j), [i - 1, j], [v[i - 1], v[j]])
                    flags[i:j] = 'interp'
                i = j
            else:
                i += 1
    return v, flags

# ---------- main ----------

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('video')
    ap.add_argument('--crop', required=True, help='X,Y,W,H of the speed widget')
    ap.add_argument('--fps', type=float, default=2.0)
    ap.add_argument('--workdir', required=True)
    ap.add_argument('--out', default=None, help='output CSV (pass 2)')
    args = ap.parse_args()
    x, y, w, h = map(int, args.crop.split(','))
    crops = os.path.join(args.workdir, 'crops')
    os.makedirs(crops, exist_ok=True)

    if not os.listdir(crops):
        print('extracting crops...', flush=True)
        subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', args.video,
                        '-vf', f'crop={w}:{h}:{x}:{y},fps={args.fps}',
                        os.path.join(crops, '%06d.png')], check=True)
    files = sorted(os.listdir(crops))
    print(f'{len(files)} crops', flush=True)

    cl = Clusters()
    frames = []  # per crop: list of (x, cluster_id)
    for k, f in enumerate(files):
        img = cv2.imread(os.path.join(crops, f))
        frames.append([(gx, cl.assign(g)) for gx, g in extract_glyphs(img)])
        if k % 1000 == 0:
            print(f'  {k}/{len(files)} glyph clusters={len(cl.templates)}', flush=True)

    labels_path = os.path.join(args.workdir, 'labels.json')
    if not os.path.exists(labels_path):
        montage(cl, os.path.join(args.workdir, 'clusters.png'))
        print(f'no {labels_path} yet -> label clusters.png first, then re-run')
        sys.exit(2)
    labels = {int(k): v for k, v in json.load(open(labels_path)).items()}

    # decode each sample
    vals = []
    for glyphs in frames:
        chars = [labels.get(cid, '?') for _, cid in sorted(glyphs)]
        digits = [c for c in chars if c.isdigit()]
        if digits and len(digits) == len([c for c in chars if c != 'x']):  # 'x' = junk
            vals.append(int(''.join(digits)))
        else:
            vals.append(np.nan)

    # 1 sample per second (median of the fps samples in that second)
    n_sec = int(np.ceil(len(vals) / args.fps))
    per_sec = []
    for s in range(n_sec):
        chunk = [v for v in vals[int(s * args.fps):int((s + 1) * args.fps)] if not np.isnan(v)]
        per_sec.append(float(np.median(chunk)) if chunk else np.nan)
    v, flags = clean_series(per_sec)

    out = args.out or os.path.join(args.workdir, 'speed.csv')
    with open(out, 'w') as fh:
        fh.write('t_s,v_kmh,v_raw_kmh,flag\n')
        for t in range(n_sec):
            raw = per_sec[t]
            fh.write(f"{t},{'' if np.isnan(v[t]) else round(v[t],1)},"
                     f"{'' if np.isnan(raw) else int(raw)},{flags[t]}\n")

    ok = ~np.isnan(v)
    dist_km = np.nansum(v[ok]) / 3600.0
    stops = 0
    in_stop = False
    for val in v:
        z = not np.isnan(val) and val == 0
        if z and not in_stop:
            stops += 1
        in_stop = z
    print(f'wrote {out}')
    print(f'coverage {ok.sum()}/{n_sec}s ({100*ok.mean():.1f}%) | '
          f'rejects {(flags=="reject").sum()} interp {(flags=="interp").sum()}')
    print(f'max {np.nanmax(v):.0f} km/h | avg(moving) '
          f'{np.nanmean(v[ok & (v>0)]):.1f} km/h | dist ~{dist_km:.1f} km | '
          f'stops(v=0 runs) {stops}')

if __name__ == '__main__':
    main()
