// ─────────────────────────────────────────────────────────────────────────
//  TRAIN PROFILE — RhB ABe 8/12 "Allegra" (dual-voltage EMU railcar)
//
//  The unit of the St. Moritz→Tirano recording (routes/st-moritz-tirano).
//  The Bernina line's regular regional (R) service is ALWAYS an Allegra —
//  the only RhB stock cleared for the line's 1000 V DC (ADR-0008 authentic
//  pairing). Spec SOURCED (links at bottom). Physics GROUNDED in the spec.
//  Audio is a GENERIC IGBT-EMU voicing — NOT sample-matched to this
//  recording's soundtrack (the Bernina clip carries music/narration; a clean
//  speed-aligned spectral match wasn't done — refinement backlog, cf. the
//  cp-uqe-3500 method). No cab HUD skin yet → engine's text HUD fallback.
//  Select with ?train=rhb-abe812 (or via ROUTE.unit).
// ─────────────────────────────────────────────────────────────────────────

(window.TRAINS = window.TRAINS || {})["rhb-abe812"] = {
  id: "rhb-abe812",
  name: "RhB ABe 8/12 «Allegra»",
  unitClass: "Dual-voltage articulated EMU railcar (Stadler)",

  // ── Verified spec (sources at bottom) ────────────────────────────────────
  spec: {
    builder:    "Stadler Rail",
    introduced: 2010,     // 15 units built 2009–2011
    propulsion: "ABB BORDLINE CC750 MS, 2-level IGBT-VVVF converter; 3-phase async traction motors; regen braking",
    powerKW:    2400,     // installed on the 1 kV DC Bernina supply (2600 kW on 11 kV AC; 2320 kW continuous)
    startingTE_kN: 280,   // Anfahrzugkraft (DE); EN infobox: 130 kN normal / 260 kN max
    massT:      122,      // Dienstmasse (in service); tare 106 t
    cars:       "3-car articulated (Bo'Bo'+2'2'+Bo'Bo'), 8 of 12 axles driven, 49.5 m over couplers",
    maxSpeedKmh: 100,     // service ceiling (technically capable of 120)
    supply:     "1000 V DC (Bernina line) — unit is dual-voltage 11 kV 16.7 Hz AC / 1 kV DC",
    gaugeMm:    1000,
  },

  // ── Physics (GROUNDED in the spec; derate for adhesion/grade/comfort) ────
  //  Bernina is adhesion-only on grades up to 70‰, so real accel/brake are
  //  well under the flat-track theoretical. The player's free-drive feel only;
  //  the video position is driven by telemetry, not by these.
  physics: {
    maxAccel: 0.9,    // m/s²  theo 280 kN ÷ 122 t ≈ 2.30; derated ×~0.4 (adhesion + steep grade + comfort)
    maxBrake: 1.0,    // m/s²  regen + rheostatic; must hold 70‰ descents — braked harder than a flat-line EMU
    rolling:  0.06,   // m/s²  feel-tuned (no Davis coeffs sourced)
    maxSpeed: 100,    // km/h  service ceiling (verified; this line's recorded max was ~70)
    // TE knee derived from rated power: v = P/F = 2.4 MW / 280 kN ≈ 8.6 m/s ≈ 31 km/h.
    // Above the knee, TE falls as P/v → 2.4 MW / 27.8 m/s ≈ 86 kN at 100 km/h.
    teCurve: [ { kmh: 0, kN: 280 }, { kmh: 31, kN: 280 }, { kmh: 100, kN: 86 } ],
  },

  // ── Running gear — clunk cadence (audio.js). 3-car articulated on Jakobs
  //  bogies; axle/bogie gaps NOT sourced (standard-ish metre-gauge values).
  bogie: { axleGapM: 2.4, bogieGapM: 15, tail: 3 },

  // ── Audio voice — GENERIC IGBT-EMU (NOT sample-matched to this recording) ─
  //  Light 122 t metre-gauge railcar: brighter/lighter bed than the heavy
  //  double-deck 3500. IGBT drive → clean whine, gentle detune. Tunables to
  //  revisit if a speed-aligned spectral match is ever done on the soundtrack.
  audio: {
    aux: {
      color:      520,   // idle tonal cluster (generic)
      gainIdle:   0.05,
      gainCruise: 0.09,
    },
    rumble: {
      hz:         96,    // low-band bed; lighter unit → a touch higher than the 3500's 88
      hzPerKmh:   0.30,
      gainIdle:   0.012,
      gainCruise: 0.09,
    },
    whine: {
      hzIdle:     45,
      hzPerKmh:   4.4,   // clean IGBT drive
      hzMax:      440,   // ≈ 4.4 × 100 (this unit's 100 km/h ceiling)
      detuneHz:   0.8,
      gainIdle:   0.0,
      gainCruise: 0.10,
      powerBoost: 0.08,
      brakeBoost: 0.06,  // regen sweep-down on braking
    },
    clatter: {
      gain:  0.22,       // metre-gauge jointed track on the Bernina line is characterful
      color: 1100,
    },
    brakeHiss: { gain: 0.13, color: 2900 },
    horn: { hz1: 330, hz2: 440, gain: 0.18 },  // generic two-tone (RhB horn not sourced)
  },

  // No cab HUD skin yet (engine falls back to the text HUD) — desk photos of
  // the Allegra cab not yet sourced (per-unit skins are roadmap item 4).
  hud: null,

  // ── Sources ───────────────────────────────────────────────────────────────
  sources: [
    "https://en.wikipedia.org/wiki/Rhaetian_Railway_ABe_8/12",  // spec: builder, converter, power, TE, arrangement, speed, supply
    "https://de.wikipedia.org/wiki/RhB_ABe_8/12",               // Dienstmasse 122 t / Leergewicht 106 t, Anfahrzugkraft 280 kN, 2320 kW cont.
    "https://en.wikipedia.org/wiki/Stadler_Allegra",            // Allegra family (ABe 8/12 dual-voltage, RhB-only)
    "https://www.youtube.com/watch?v=OiXOj3iOURU",              // the recording this unit is paired with
  ],
};
