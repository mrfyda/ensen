#!/usr/bin/env python3
"""speed_kmh.npy (per-frame km/h from a CV pass) → speed_kmh.csv, 1 Hz.

Smoothing and the standstill floor live here because they belong to the
MEASUREMENT: a 31-frame box filter over the optical-flow speed, reflect-padded so
the ends carry no edge bias, and anything under 1.2 km/h read as a stand.

It used to print `keyframes: [ { t: …, v: … }, … ]` to stdout for pasting into a
Route by hand — the fifth emitter format in the repo. tools/telemetry_emit.py is
the one writer of telemetry.json now (ensen#9 D9), and it reads a CSV.
"""
import numpy as np

FPS = 30
v = np.load("speed_kmh.npy")
k = 31; pad = k // 2
vp = np.pad(v, pad, mode='reflect')               # reflect padding -> no edge bias
sm = np.convolve(vp, np.ones(k) / k, mode='valid')
sm = np.clip(sm, 0, None); sm[sm < 1.2] = 0.0
n = len(sm)

with open("speed_kmh.csv", "w") as fh:
    fh.write("t_s,v_kmh,flag\n")
    for s in range(int(n / FPS) + 1):
        j = min(int(s * FPS), n - 1)
        fh.write(f"{s},{sm[j]:.1f},ok\n")

dt = 1 / FPS
d = sum(0.5 * (sm[i] + sm[i - 1]) / 3.6 * dt for i in range(1, n))
print(f"wrote speed_kmh.csv — {int(n / FPS) + 1} rows, total {d:.0f} m, "
      f"end-speed {sm[-1]:.0f} km/h")
print("next: cp speed_kmh.csv routes/<id>/speed-ocr.csv, then"
      " venv/bin/python tools/telemetry_emit.py write <id>")
