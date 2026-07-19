#!/usr/bin/env python3
"""Read a burnt-in numeric overlay (cumulative DISTANCE or SPEED) out of a cab-ride
video → telemetry keyframes, using Tesseract.

Why Tesseract and not template-clustering (cf. tools/ocr_speed.py): ocr_speed.py's
colour-mask + glyph-clustering works for Rail World PT's green digits on a dark panel,
but Rail Relaxation-style overlays are WHITE digits over ANY background (snow, sky,
forest). There the digit edges pick up background/compression noise, so clustering
explodes into thousands of near-duplicate templates. Tesseract with a digit whitelist
on the upscaled crop is robust to that. (Validated on the Bernina St.Moritz–Tirano
run: 94% read coverage across snow/tunnel/forest.)

DISTANCE mode is preferred when the overlay shows cumulative km: distance is the
mapping the engine needs, with exact absolute scale — no CV, no integration drift.
Speed is derived as the local slope of distance (the overlay's 100 m resolution means
per-second differencing is 0-or-spike, so slope is taken over a ±W second window).

Pipeline handles the common intro montage (distance previews the whole run then RESETS
to ~0) by detecting the reset and trimming everything before it.

Usage:
  python tools/ocr_overlay.py VIDEO --crop X,Y,W,H --workdir WD \
      --mode distance --line-km 61 --emit routes/<id>/telemetry.js \
      --video-rel routes/<id>/recording.mp4

  # crops can be pre-populated in WD/crops (e.g. from a disk-light streaming extract:
  #   URL=$(yt-dlp -f 299 -g URL); ffmpeg -i "$URL" -vf crop=W:H:X:Y,fps=2 WD/crops/%07d.png )
  # if WD/crops is non-empty the tool skips extraction.

Requires: tesseract on PATH, opencv-python, numpy.
"""
import argparse, os, re, subprocess, sys
import numpy as np, cv2


def extract_crops(video, crops, x, y, w, h, fps):
    if os.listdir(crops):
        return
    print('extracting crops via ffmpeg...', flush=True)
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', video,
                    '-vf', f'crop={w}:{h}:{x}:{y},fps={fps}',
                    os.path.join(crops, '%07d.png')], check=True)


def tess(img):
    ok, buf = cv2.imencode('.png', img)
    p = subprocess.run(['tesseract', 'stdin', 'stdout', '--psm', '7',
                        '-c', 'tessedit_char_whitelist=0123456789.'],
                       input=buf.tobytes(), capture_output=True)
    return p.stdout.decode('utf-8', 'ignore').strip()


def parse(s, decimals, vmax):
    # prefer a clean fixed-decimal token; else longest number, /10^d if it overshoots
    m = re.findall(r'\d{1,3}\.\d', s) if decimals == 1 else re.findall(r'\d+', s)
    if m:
        v = float(m[0])
    else:
        m = re.findall(r'\d+\.?\d*', s)
        if not m:
            return None
        v = float(max(m, key=len))
        if v > vmax:
            v = v / (10 ** decimals)
    v = round(v, decimals)
    return v if 0 <= v <= vmax else None


def read_series(crops, files, decimals, vmax):
    vals = []
    for k, f in enumerate(files):
        g = cv2.cvtColor(cv2.imread(os.path.join(crops, f)), cv2.COLOR_BGR2GRAY)
        up = cv2.resize(g, None, fx=3, fy=3, interpolation=cv2.INTER_CUBIC)
        v = parse(tess(up), decimals, vmax)
        if v is None:                       # fall back to inverted hard-threshold binary
            m = (g > 238).astype(np.uint8) * 255
            inv = cv2.resize(255 - m, None, fx=3, fy=3, interpolation=cv2.INTER_NEAREST)
            v = parse(tess(inv), decimals, vmax)
        vals.append(v)
        if k % 1000 == 0:
            print(f'  ocr {k}/{len(files)}', flush=True)
    return vals


def trim_reset(raw, t, max_start_s=300):
    """run start = a valid reading >30 immediately followed by a valid <5 (intro reset)."""
    valid = [i for i in range(len(raw)) if not np.isnan(raw[i])]
    for a, b in zip(valid[:-1], valid[1:]):
        if t[a] < max_start_s and raw[a] > 30 and raw[b] < 5:
            return b
    return 0


def clean_distance(d, seg_t, max_kmh):
    flags = np.array(['ok'] * len(d), dtype=object)
    last, last_i = None, None
    for i in range(len(d)):
        if np.isnan(d[i]):
            flags[i] = 'miss'; continue
        ok = d[i] >= -0.05
        if last is not None:
            gap = seg_t[i] - seg_t[last_i]
            if d[i] < last - 0.15 or (d[i] - last) > (max_kmh / 3600.0) * gap + 0.25:
                ok = False
        if ok:
            last, last_i = d[i], i
        else:
            d[i] = np.nan; flags[i] = 'reject'
    idx = np.where(~np.isnan(d))[0]
    d = np.interp(np.arange(len(d)), idx, d[idx])
    interp = np.ones(len(d), bool); interp[idx] = False
    flags[interp & (flags != 'reject')] = 'interp'
    return np.maximum.accumulate(d), flags


def speed_from_distance(d, seg_t, max_kmh, W=12):
    spd = np.zeros(len(d))
    for i in range(len(d)):
        a = max(0, i - W); b = min(len(d) - 1, i + W)
        spd[i] = (d[b] - d[a]) / (seg_t[b] - seg_t[a]) * 3600.0 if b > a else 0.0
    k = 7; spd = np.convolve(np.pad(spd, k // 2, mode='edge'), np.ones(k) / k, mode='valid')
    return np.clip(spd, 0, max_kmh)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('video')
    ap.add_argument('--crop', required=True, help='X,Y,W,H of the numeric field')
    ap.add_argument('--workdir', required=True)
    ap.add_argument('--mode', choices=['distance', 'speed'], default='distance')
    ap.add_argument('--decimals', type=int, default=1)
    ap.add_argument('--fps', type=float, default=2.0, help='crop sampling fps')
    ap.add_argument('--out-hz', type=float, default=1.0, help='keyframe rate')
    ap.add_argument('--max-kmh', type=float, default=80.0)
    ap.add_argument('--line-km', type=float, default=None)
    ap.add_argument('--playback-fps', type=int, default=60)
    ap.add_argument('--video-rel', default=None)
    ap.add_argument('--emit', default=None)
    ap.add_argument('--no-trim', action='store_true', help='skip intro-reset trimming')
    a = ap.parse_args()
    x, y, w, h = map(int, a.crop.split(','))
    crops = os.path.join(a.workdir, 'crops'); os.makedirs(crops, exist_ok=True)
    extract_crops(a.video, crops, x, y, w, h, a.fps)
    files = sorted(os.listdir(crops)); print(f'{len(files)} crops', flush=True)

    step = max(1, round(a.fps / a.out_hz))
    files = files[::step]
    vmax = (a.line_km * 1.1) if (a.mode == 'distance' and a.line_km) else a.max_kmh
    vals = read_series(crops, files, a.decimals, vmax)
    t = np.arange(len(vals)) * (step / a.fps)
    raw = np.array([np.nan if v is None else v for v in vals], float)
    print(f'read coverage {100*np.mean(~np.isnan(raw)):.1f}%', flush=True)

    if a.mode == 'speed':
        keys = [(int(t[i]), round(float(np.nan_to_num(raw[i])), 1)) for i in range(len(raw))]
        dur = int(t[-1])
    else:
        start = 0 if a.no_trim else trim_reset(raw, t)
        print(f'run start t={t[start]:.0f}s (raw={raw[start]})', flush=True)
        seg_t = t[start:] - t[start]
        d = raw[start:].copy()
        off = np.nanmin(d[:20]); d = d - (0 if np.isnan(off) else off)
        d, flags = clean_distance(d, seg_t, a.max_kmh)
        spd = speed_from_distance(d, seg_t, a.max_kmh)
        dur = int(seg_t[-1])
        with open(os.path.join(a.workdir, 'series.csv'), 'w') as fh:
            fh.write('t_s,v_kmh,dist_km,flag\n')
            for i in range(len(d)):
                fh.write(f'{int(seg_t[i])},{round(float(spd[i]),1)},{round(float(d[i]),3)},{flags[i]}\n')
        print(f'TRIMMED {dur}s ({dur/60:.1f}min) total {d[-1]:.2f}km | '
              f'avg-moving {np.mean(spd[spd>3]):.1f} max {spd.max():.0f} km/h | '
              f'trim source t={t[start]:.0f}s', flush=True)
        keys = [(int(seg_t[i]), round(float(spd[i]), 1)) for i in range(len(d))]

    if a.emit:
        arr = ','.join('{t:%d,v:%g}' % (tt, vv) for tt, vv in keys)
        with open(a.emit, 'w') as fh:
            fh.write(f'// Telemetry OCR\'d from the on-screen {a.mode} overlay (Tesseract,\n'
                     '// tools/ocr_overlay.py). Exact absolute scale — no CV, no drift.\n'
                     'Object.assign(ROUTE, {\n'
                     f'  video: "{a.video_rel or a.video}",\n'
                     f'  frameCount: {dur * a.playback_fps},\n'
                     f'  keyframes: [{arr}]\n'
                     '});\n')
        print(f'wrote {a.emit} ({len(keys)} keyframes)')


if __name__ == '__main__':
    main()
