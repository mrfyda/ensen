# WebCodecs VideoDecoder for long-Route playback

Long Routes (1 h+) will be played by decoding exact frames from the compressed
Recording via the WebCodecs `VideoDecoder`, streaming a decode-ahead buffer around
the cursor.

Rejected alternatives:
- **Folder of JPEG frames** (current POC approach) — ≈30 GB/hour, can't fit in
  memory. Fine for short Segments only.
- **`video.currentTime` seeking** — not frame-accurate, which breaks the warp.

## Consequences

- Requires an in-browser MP4 demuxer (likely `mp4box.js`) to produce
  `EncodedVideoChunk`s + codec config; WebCodecs decodes but does not demux.
- Browser support: Chromium full, Safari 16.4+, recent Firefox. Fine for a personal
  build on Chrome.
- Seek cost is set by the encode-time keyframe interval (shorter GOP = faster seeks,
  larger file).
- Driving is **forward-only** (decided). The decoder is a forward streamer; the
  only backward moves are *discrete* seeks — `R` reset and the future
  "teleport-back" overrun-recovery (JR East pattern: overrun a stop/signal →
  message → teleport to a prior point). Both re-seek to the nearest earlier
  keyframe and resume forward streaming — never continuous reverse decode. So the
  keyframe interval governs startup-seek, reset, and teleport-back latency alike.
