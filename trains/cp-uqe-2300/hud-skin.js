// ─────────────────────────────────────────────────────────────────────────
//  HUD SKIN — CP UQE 2300   ·   STUB (roadmap item 3)
//
//  The footage has no cab interior, so the cab dashboard is synthesized per
//  unit. Item 3 ("realistic synthesized cab HUD") implements draw(ctx, state)
//  to render this unit's speedometer + power/brake handle over the video.
//
//  Until then `draw` is null and the engine (sim.js) uses its minimal text
//  HUD. The style tokens below are the placeholder contract item 3 will honour
//  and per-unit-style. Attaches onto the registered profile so the engine
//  picks it up by id alongside physics + audio.
// ─────────────────────────────────────────────────────────────────────────

window.TRAINS["cp-uqe-2300"].hud = {
  speedo: {
    maxKmh:    120,        // dial range (matches physics.maxSpeed)
    redlineKmh: 110,
    face:   "#0c0f14",
    needle: "#ff5a4d",
    text:   "#e9eef5",
  },
  handle: {
    powerNotches: 4,       // P1..P4
    brakeNotches: 4,       // B1..B4
    accent: "#7CFC9B",
  },

  // ── Item 3 implements this. Signature (proposed):
  //      draw(ctx, { kmh, notch, atEnd })  // ctx = the canvas 2D context
  //    Return value ignored; it paints the cab over the already-drawn frame.
  draw: null,
};
