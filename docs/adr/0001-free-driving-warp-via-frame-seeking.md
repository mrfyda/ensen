# Free-driving warp via frame-accurate seeking

We render the experience by seeking to exact frames of a real cab Recording,
driven by an inertial physics model (position → frame index) — **not** a 3D world
and **not** `video.playbackRate`. Real footage gives photoreal authenticity at
near-zero asset cost; frame-seeking (vs playbackRate) is what lets the Player's
own speed — including stopping dead and slow-motion — drive the footage. This is
the whole product thesis, validated by the POC passing the speed-legibility
dealbreaker.
