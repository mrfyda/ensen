#!/usr/bin/env python3
"""Frame-exact spot checks — the ensen#9 / D5 verification method.

A migration that touches the decode path (mp4box swap, ESM, bundler) can draw a
plausible frame that is simply the WRONG frame. Nothing in the test suite
catches that, so the check is: drive the engine to frame N, export the frame it
decoded, and prove it matches ffmpeg's frame N — and matches it BETTER than
frames N-2..N+2, which is what makes it frame-exact rather than merely
frame-ish.

    python3 tools/spot_check.py verify                    # encode invariants, all routes
    python3 tools/spot_check.py refs [route-id ...]        # extract reference PNGs
    python3 tools/spot_check.py sink [port]                # receive frames from the browser
    python3 tools/spot_check.py snippet <route-id>          # in-page capture snippet
    python3 tools/spot_check.py compare <captured.png> <route-id> [frame]

The spot points live in tests/spot-checks.baseline.json (captured pre-migration)
so this tool keeps working across the migration: it reads the media path and
frame index from there rather than hardcoding either.

`compare` needs numpy — run it as venv/bin/python3. Everything else is stdlib.

TWO TRAPS this encodes, both measured on the real Recordings (2026-08-04):
  • Reference frames MUST be extracted by frame number / exact pts, never by
    `-ss <seconds>`. st-moritz has start_pts=960 (a 16 ms offset), which is a
    whole frame at 59.94 fps — a timestamp-addressed reference is off by one.
  • The engine's frame index is the mp4 SAMPLE number, which equals display
    order only because ADR-0004 mandates -bf 0. `verify` asserts that.
"""
import json
import os
import re
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASELINE = os.path.join(ROOT, "tests/spot-checks.baseline.json")
WORK = os.path.join(ROOT, ".spot-check")


def baseline():
    with open(BASELINE) as fh:
        return json.load(fh)["routes"]


def ffprobe(args):
    return subprocess.run(["ffprobe", "-v", "error"] + args,
                          capture_output=True, text=True, check=True).stdout.strip()


def stream_info(video):
    """time_base denominator, start_pts, pts step, nb_frames, has_b_frames."""
    path = os.path.join(ROOT, video)
    if not os.path.exists(path):
        raise SystemExit(f"missing media: {video}\n"
                         "  Recordings are gitignored — see docs/media-reconstitution.md")
    raw = ffprobe(["-select_streams", "v:0", "-show_entries",
                   "stream=time_base,start_pts,nb_frames,has_b_frames,r_frame_rate",
                   "-of", "default=noprint_wrappers=1", path])
    d = dict(line.split("=", 1) for line in raw.splitlines())
    pts = [int(p) for p in ffprobe(["-select_streams", "v:0", "-read_intervals", "%+0.2",
                                    "-show_entries", "frame=pts", "-of", "csv=p=0",
                                    path]).replace(",", " ").split()[:3]]
    tb_den = int(d["time_base"].split("/")[1])
    return {
        "path": path,
        "tb_den": tb_den,
        "start_pts": int(d["start_pts"]),
        "step": pts[1] - pts[0],
        "nb_frames": int(d["nb_frames"]),
        "has_b_frames": int(d["has_b_frames"]),
        "r_frame_rate": d["r_frame_rate"],
    }


def pts_of(info, frame):
    return info["start_pts"] + frame * info["step"]


# ── verify: the invariants the frame↔time mapping rests on ────────────────
def cmd_verify(ids=None):
    routes = baseline()
    ok = True
    for rid, r in routes.items():
        if ids and rid not in ids:
            continue
        info = stream_info(r["video"])
        num, den = (int(x) for x in info["r_frame_rate"].split("/"))
        true_fps = num / den
        declared_fps = r["fps"]
        drift_s = r["frameCount"] / declared_fps - r["frameCount"] / true_fps
        print(f"{rid}")
        print(f"  media            {r['video']}")
        print(f"  -bf 0 (ADR-0004) has_b_frames={info['has_b_frames']}"
              f"  {'OK' if info['has_b_frames'] == 0 else 'VIOLATED — frame indices will drift'}")
        print(f"  pts ladder       start={info['start_pts']} step={info['step']} tb=1/{info['tb_den']}"
              f"  -> fps {info['tb_den'] / info['step']:.5f}")
        print(f"  true fps         {info['r_frame_rate']} = {true_fps:.8f}")
        print(f"  declared fps     {declared_fps}"
              f"{'  EXACT' if abs(true_fps - declared_fps) < 1e-9 else f'  ROUNDED -> {drift_s * 1000:+.2f} ms over the route'}")
        print(f"  frames           media {info['nb_frames']}  declared {r['frameCount']}"
              f"{'  EXACT' if info['nb_frames'] == r['frameCount'] else f'  declared trims {info['nb_frames'] - r['frameCount']} frames'}")
        if info["has_b_frames"] != 0:
            ok = False
        print()
    return 0 if ok else 1


# ── refs: extract reference PNGs addressed by exact pts ───────────────────
def cmd_refs(ids=None, span=2):
    routes = baseline()
    os.makedirs(WORK, exist_ok=True)
    manifest = {}
    for rid, r in routes.items():
        if ids and rid not in ids:
            continue
        info = stream_info(r["video"])
        target = r["spotFrame"]
        first = target - span
        first_pts = pts_of(info, first)
        # Input-seek a second early (keyframe-accurate, fast on a 5 GB file),
        # keep original timestamps, then select by exact pts. NOT by -ss time.
        seek_s = max(0, (first_pts - info["start_pts"]) / info["tb_den"] - 2.0)
        out = os.path.join(WORK, f"{rid}-ref-%02d.png")
        cmd = [
            "ffmpeg", "-hide_banner", "-nostdin", "-y",
            "-copyts", "-ss", f"{seek_s:.6f}", "-i", info["path"],
            "-vf", f"select='gte(pts\\,{first_pts})',showinfo",
            "-frames:v", str(2 * span + 1), "-fps_mode", "passthrough", out,
        ]
        print(f"{rid}: extracting frames {first}..{target + span} (target {target})")
        proc = subprocess.run(cmd, capture_output=True, text=True)
        if proc.returncode != 0:
            print(proc.stderr[-2000:])
            raise SystemExit(f"ffmpeg failed for {rid}")
        # showinfo prints each delivered frame's pts — verify we got exactly the
        # frames we asked for instead of trusting the seek.
        got = [int(m) for m in re.findall(r" pts:\s*(\d+)", proc.stderr)]
        frames = [(p - info["start_pts"]) // info["step"] for p in got]
        want = list(range(first, target + span + 1))
        if frames[: len(want)] != want:
            raise SystemExit(f"{rid}: extraction landed on {frames[:len(want)]}, wanted {want}")
        for k, fr in enumerate(want, start=1):
            src = os.path.join(WORK, f"{rid}-ref-{k:02d}.png")
            dst = os.path.join(WORK, f"{rid}-{fr}.png")
            os.replace(src, dst)
            manifest[os.path.basename(dst)] = {"route": rid, "frame": fr}
        print(f"  verified pts -> frames {want}")
    with open(os.path.join(WORK, "manifest.json"), "w") as fh:
        json.dump(manifest, fh, indent=2)
    print(f"\nreference frames in {WORK}/")
    return 0


# ── sink: receive canvas exports from the page without pasting base64 ─────
def cmd_sink(port=8138):
    from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

    os.makedirs(WORK, exist_ok=True)

    class Sink(BaseHTTPRequestHandler):
        def _cors(self):
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "*")

        def do_OPTIONS(self):
            self.send_response(204)
            self._cors()
            self.end_headers()

        def do_POST(self):
            name = os.path.basename(self.path.lstrip("/")) or "capture.png"
            n = int(self.headers.get("Content-Length", 0))
            data = self.rfile.read(n)
            with open(os.path.join(WORK, name), "wb") as fh:
                fh.write(data)
            print(f"saved {name} ({len(data)} bytes)")
            self.send_response(200)
            self._cors()
            self.end_headers()
            self.wfile.write(b"ok")

        def log_message(self, *a):
            pass

    print(f"spot-check sink on http://localhost:{port} -> {WORK}/")
    ThreadingHTTPServer(("127.0.0.1", port), Sink).serve_forever()


# ── snippet: what to run in the page console ──────────────────────────────
SNIPPET = """\
// ensen#9 spot check — paste in the DevTools console on the route page, once
// "loading…" has cleared. sim.js's top-level `let`s are lexical bindings in the
// page's script scope, so they are reachable and assignable from here.
(async () => {{
  const TARGET = {frame};                       // the frame to land on
  pos = {posM};                                 // its position in the engine coordinate
  vel = 0; notch = 0; paused = true; debug = true;
  source.seek(TARGET);                          // the engine's own discrete-seek path (ADR-0003)
  for (let i = 0; i < 400 && !source.decoded.has(TARGET); i++) {{
    source.ensure(TARGET);
    await new Promise(requestAnimationFrame);
  }}
  const f = source.get(TARGET);
  if (!f) throw new Error("frame " + TARGET + " never decoded");
  const c = document.createElement("canvas");
  c.width = srcW(f); c.height = srcH(f);
  c.getContext("2d").drawImage(f, 0, 0);        // the raw decoded frame, no HUD over it
  const blob = await new Promise((r) => c.toBlob(r, "image/png"));
  await fetch("http://localhost:8138/{route}-captured-" + TARGET + ".png",
              {{ method: "POST", body: blob }});
  console.log("posted frame", TARGET, c.width + "x" + c.height,
              "engine says idx", Math.round(distToFrame(dist, pos)));
}})();
"""


def cmd_snippet(rid):
    r = baseline()[rid]
    print(SNIPPET.format(frame=r["spotFrame"], posM=repr(r["spotFramePosM"]), route=rid))
    print(f"# expected: engine idx == {r['spotFrame']}, src t == {r['spotFrameSrcT']:.4f} s")
    return 0


# ── compare: frame-exactness by argmin over the neighbourhood ─────────────
def cmd_compare(captured, rid, frame=None):
    import numpy as np

    def load(p):
        # PNG via ffmpeg -> raw gray, so this needs no image library.
        w, h = 480, 270
        raw = subprocess.run(
            ["ffmpeg", "-hide_banner", "-loglevel", "error", "-i", p,
             "-vf", f"scale={w}:{h}", "-pix_fmt", "gray", "-f", "rawvideo", "-"],
            capture_output=True, check=True).stdout
        return np.frombuffer(raw, dtype=np.uint8).astype(np.float64).reshape(h, w)

    r = baseline()[rid]
    target = int(frame) if frame is not None else r["spotFrame"]
    cap = load(captured)
    scores = {}
    for fr in range(target - 2, target + 3):
        p = os.path.join(WORK, f"{rid}-{fr}.png")
        if os.path.exists(p):
            scores[fr] = float(np.abs(load(p) - cap).mean())
    if not scores:
        raise SystemExit(f"no reference frames for {rid} — run `refs {rid}` first")
    best = min(scores, key=scores.get)
    print(f"{rid}: captured vs reference frames (mean abs gray diff, lower is better)")
    for fr, s in sorted(scores.items()):
        mark = "  <-- best" if fr == best else ""
        star = " *target" if fr == target else ""
        print(f"  frame {fr:>7}  {s:8.3f}{star}{mark}")
    runner_up = min((s for fr, s in scores.items() if fr != best), default=float("inf"))
    print()
    if best == target:
        margin = (f"identical to the reference; nearest neighbour differs by {runner_up:.2f}"
                  if scores[best] < 1e-6
                  else f"nearest neighbour is {runner_up / scores[best]:.1f}x worse")
        print(f"FRAME-EXACT: best match is the target frame {target} — {margin}")
        return 0
    print(f"MISMATCH: engine drew something closest to frame {best}, not {target} "
          f"(off by {best - target:+d})")
    return 1


def main(argv):
    if len(argv) < 2:
        print(__doc__)
        return 2
    cmd, rest = argv[1], argv[2:]
    if cmd == "verify":
        return cmd_verify(rest or None)
    if cmd == "refs":
        return cmd_refs(rest or None)
    if cmd == "sink":
        return cmd_sink(int(rest[0]) if rest else 8138)
    if cmd == "snippet":
        return cmd_snippet(rest[0])
    if cmd == "compare":
        return cmd_compare(rest[0], rest[1], rest[2] if len(rest) > 2 else None)
    print(__doc__)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv))
