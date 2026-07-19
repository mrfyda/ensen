#!/usr/bin/env python3
# Full-route telemetry: optical-flow speed over an entire Recording, streamed
# frame-by-frame from ffmpeg (no on-disk frame explosion). Same calibration as
# the segment (0.6 m sleeper spacing; band tuned in 640x360 space) — the camera
# is fixed to the train so the ground scale is invariant across the whole route.
#   usage:  venv/bin/python route_telemetry.py route.mp4
#   writes: speed_route.npy + keyframes_route.txt
import subprocess, sys, numpy as np, cv2

SRC = sys.argv[1]
W, H, FPS = 640, 360, 30
r0, r1 = 290, 332
c0, c1 = int(0.40 * W), int(0.60 * W)
M_PER_DSPX = 0.6 / 31.0 * 2          # identical scale to the segment pipeline
FB = W * H

proc = subprocess.Popen(
    ["ffmpeg", "-v", "error", "-i", SRC, "-vf", f"fps={FPS},scale={W}:{H},format=gray",
     "-f", "rawvideo", "-"], stdout=subprocess.PIPE)

def readf():
    b = proc.stdout.read(FB)
    return None if len(b) < FB else np.frombuffer(b, np.uint8).reshape(H, W)

prev = readf()
flows = [0.0]
i = 0
while True:
    cur = readf()
    if cur is None:
        break
    fl = cv2.calcOpticalFlowFarneback(prev, cur, None, 0.5, 4, 31, 3, 7, 1.5, 0)
    seg = fl[r0:r1, c0:c1]
    flows.append(float(np.median(np.hypot(seg[..., 0], seg[..., 1]))))
    prev = cur
    i += 1
    if i % 2000 == 0:
        print(f"  …{i} frames", flush=True)

v = np.array(flows) * M_PER_DSPX * FPS * 3.6     # km/h
np.save("speed_route.npy", v)

k = 31; pad = k // 2
sm = np.convolve(np.pad(v, pad, mode="reflect"), np.ones(k) / k, mode="valid")
sm = np.clip(sm, 0, None); sm[sm < 1.2] = 0.0
n = len(sm)
idx = list(range(0, n, 2 * FPS))
if idx[-1] != n - 1:
    idx.append(n - 1)
keys = [(round(j / FPS, 1), int(round(sm[j]))) for j in idx]
with open("keyframes_route.txt", "w") as fo:
    fo.write("  keyframes: [\n    ")
    for j, (t, vv) in enumerate(keys):
        fo.write(f"{{ t: {t}, v: {vv} }}, ")
        if (j + 1) % 6 == 0:
            fo.write("\n    ")
    fo.write("\n  ],\n")
print(f"frames={n}  keyframes={len(keys)}  max={sm.max():.0f}  "
      f"cruise(median moving)={np.median(sm[sm > 10]):.0f} km/h")
