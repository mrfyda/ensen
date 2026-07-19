#!/usr/bin/env bash
# Generate synthetic test frames: 720 frames @ 24fps = 30s, each stamped with
# its 0-based source index so you can verify position→frame mapping is exact.
# These exercise the full preload→seek→draw path WITHOUT real footage.
set -euo pipefail
cd "$(dirname "$0")"
rm -rf frames && mkdir frames
# testsrc has a built-in moving pattern + burned-in timestamp/frame counter,
# so position→frame seeking is visually verifiable without drawtext (this
# ffmpeg build lacks libfreetype).
ffmpeg -hide_banner -loglevel error \
  -f lavfi -i "testsrc=size=640x360:rate=24:duration=30" \
  -start_number 1 "frames/f%04d.jpg"
echo "generated $(ls frames | wc -l | tr -d ' ') frames in ./frames"
