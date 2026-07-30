#!/usr/bin/env bash
# Extract a real segment to a frame sequence — the POC 'frames' source path
# (sim.js falls back to it when ROUTE.source != 'video'). Real Routes use the
# streaming WebCodecs path instead: ADR-0003/ADR-0004, docs/media-reconstitution.md.
#
#   ./extract-frames.sh INPUT.mp4 START DURATION
#   e.g.  ./extract-frames.sh campolide.mp4 00:12:30 75
#
# Rules:
#   • Keep SOURCE fps — do NOT drop frames (temporal resolution IS slow-mo
#     smoothness). We read the source fps and reuse it.
#   • Downscale to ~720p (resolution isn't the variable; memory is).
#
# Then update config.js: set `fps` and `frameCount` to the values printed
# below, and author `keyframes` from the in-cab speedometer at this segment.
set -euo pipefail
cd "$(dirname "$0")"
IN="${1:?usage: ./extract-frames.sh INPUT START DURATION}"
START="${2:?need START (e.g. 00:12:30)}"
DUR="${3:?need DURATION seconds (e.g. 75)}"

FPS=$(ffprobe -v error -select_streams v:0 -of csv=p=0 \
      -show_entries stream=r_frame_rate "$IN" | awk -F/ '{printf "%.4g", $1/$2}')
echo "source fps = $FPS   (record this — it must match ROUTE.fps exactly; sim.js maps frame<->time as dt=1/fps)"

rm -rf frames && mkdir frames
ffmpeg -hide_banner -loglevel error \
  -ss "$START" -i "$IN" -t "$DUR" \
  -vf "scale=-2:720" -fps_mode passthrough -q:v 3 \
  -start_number 1 "frames/f%04d.jpg"

N=$(ls frames | wc -l | tr -d ' ')
echo "extracted $N frames @ ${FPS}fps → ./frames"
echo "now in config.js set:  fps: $FPS ,  frameCount: $N"
