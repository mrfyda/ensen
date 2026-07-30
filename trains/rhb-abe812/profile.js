// ─────────────────────────────────────────────────────────────────────────
//  TRAIN PROFILE — RhB ABe 8/12 "Allegra" (dual-voltage EMU railcar)
//
//  The unit of the St. Moritz→Tirano recording (routes/st-moritz-tirano).
//  The Bernina line's regular regional (R) service is ALWAYS an Allegra —
//  the only RhB stock cleared for the line's 1000 V DC (ADR-0008 authentic
//  pairing). Spec SOURCED (links at bottom). Physics GROUNDED in the spec.
//  Audio: sample-match ATTEMPTED 2026-07-20 (per-second spectrum vs the 1 Hz
//  speed trace) — the source does NOT carry a clean speed-locked train signal
//  (corr RMS<->speed only +0.15, no speed-proportional tonal family, R^2~=0),
//  unlike the GPS-synced 3500 (corr 0.78). So the voicing stays a GENERIC
//  IGBT-EMU synthesis, with the whine de-emphasised (no whine tone is evident
//  in the recording). Cab HUD skin: trains/rhb-abe812/hud-skin.js (stylized).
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
    ebBrake:  1.4,    // m/s²  EMERGENCY brake — NOT published; derived as full-service ×1.4
                      //       (metre-gauge rack-capable brake rigging; the 70‰ case sets the floor)
    rolling:  0.06,   // m/s²  feel-tuned (no Davis coeffs sourced)
    maxSpeed: 100,    // km/h  service ceiling (verified; this line's recorded max was ~70)
    // TE knee derived from rated power: v = P/F = 2.4 MW / 280 kN ≈ 8.6 m/s ≈ 31 km/h.
    // Above the knee, TE falls as P/v → 2.4 MW / 27.8 m/s ≈ 86 kN at 100 km/h.
    teCurve: [ { kmh: 0, kN: 280 }, { kmh: 31, kN: 280 }, { kmh: 100, kN: 86 } ],
  },

  // ── Running gear — clunk cadence (audio.js). 3-car articulated on Jakobs
  //  bogies; axle/bogie gaps NOT sourced (standard-ish metre-gauge values).
  bogie: { axleGapM: 2.4, bogieGapM: 15, tail: 3 },

  // ── Audio voice — GENERIC IGBT-EMU; sample-match attempted, source unsuitable ─
  //  Sample-match analysis (2026-07-20, 7012 s spectrum vs speed): motion IS
  //  audible (moving bed ~+8 dB over stops; energy weakly rises with speed in
  //  the 300–1200 Hz mid-band, corr ≤0.32) but there is NO speed-locked tonal
  //  family (peak-freq-vs-speed R²≈0) and overall corr(RMS,speed)=0.15 — the
  //  "Rail Relaxation" soundtrack is a music/ambient bed, not clean train audio.
  //  So values below are a physically-plausible synthesis, NOT measured; the
  //  whine is de-emphasised since the recording shows no such tone. A real
  //  measured voicing would need a clean-audio ABe 8/12 recording (cf. 3500).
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
      gainCruise: 0.06,  // de-emphasised: the sample-match found NO whine tone in this recording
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

  // Cab HUD lives in trains/rhb-abe812/hud-skin.js (loaded AFTER this file; it
  // sets P.hud = a stylized modern-TFT panel). This stays null as the fallback
  // if that skin isn't loaded. No CC-licensed Allegra cab photo exists, so the
  // skin is a plausible modern-Stadler synthesis, not photo-faithful.
  hud: null,

  // ── Sources ───────────────────────────────────────────────────────────────
  sources: [
    "https://en.wikipedia.org/wiki/Rhaetian_Railway_ABe_8/12",  // spec: builder, converter, power, TE, arrangement, speed, supply
    "https://de.wikipedia.org/wiki/RhB_ABe_8/12",               // Dienstmasse 122 t / Leergewicht 106 t, Anfahrzugkraft 280 kN, 2320 kW cont.
    "https://en.wikipedia.org/wiki/Stadler_Allegra",            // Allegra family (ABe 8/12 dual-voltage, RhB-only)
    "https://www.youtube.com/watch?v=OiXOj3iOURU",              // the recording this unit is paired with
  ],
};
