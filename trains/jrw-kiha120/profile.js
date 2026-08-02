// ─────────────────────────────────────────────────────────────────────────
//  TRAIN PROFILE — JR West KiHa 120-300 (single-car diesel railcar)
//
//  The unit of the Minami-Ōtari→Itoigawa recording (routes/minami-otari-
//  itoigawa). The Ōito Line's non-electrified JR West section is worked by
//  KiHa 120 single cars, one-man (ADR-0008 authentic pairing). Spec SOURCED
//  (links at bottom); the -300 subseries figures are used (the cars actually
//  on this line). Physics GROUNDED in the spec (adhesion + power derived).
//  Audio is a GENERIC DIESEL-DMU voicing — NOT sample-matched (this source
//  declares its own speedo "approximate" and prohibits reuse; no clean match
//  attempted). This is a DIESEL unit, so the electric-traction "whine" family
//  is suppressed and the engine rumble carries the voice. hud:null → text HUD.
//  Select with ?train=jrw-kiha120 (or via ROUTE.unit).
// ─────────────────────────────────────────────────────────────────────────

(window.TRAINS = window.TRAINS || {})["jrw-kiha120"] = {
  id: "jrw-kiha120",
  name: "JR West KiHa 120-300",
  unitClass: "Single-car diesel railcar (DMU), one-man",

  // ── Verified spec (sources at bottom) ────────────────────────────────────
  spec: {
    builder:    "Niigata Tekkō / JR-West Gotō Works",
    introduced: 1992,     // built 1991–1996; -300 subseries
    propulsion: "Komatsu SA6D125H-1 diesel, 330 PS (243 kW) @ 2000 rpm; diesel-hydraulic (torque converter)",
    powerKW:    243,      // installed engine power per car (330 PS)
    massT:      27.7,     // tare (-300 subseries)
    cars:       "single car, 16.3 m over body; bogies WDT54/WTR238; one-man operation",
    maxSpeedKmh: 95,
    supply:     "none — diesel (non-electrified line)",
    gaugeMm:    1067,     // Cape gauge
  },

  // ── Physics (GROUNDED, approximate) ──────────────────────────────────────
  //  No published TE curve for this hydraulic DMU. Starting TE estimated from
  //  adhesion (μ≈0.25 on ~14 t driven-axle load ≈ 34 kN); knee where at-wheel
  //  power (~180 kW after hydraulic loss) caps TE (≈19 km/h). Accel/brake are
  //  light-DMU feel values, derated for comfort.
  physics: {
    maxAccel: 0.65,   // m/s²  ~34 kN ÷ ~30 t service ≈ 1.1 theo., derated
    maxBrake: 0.9,    // m/s²  friction brake (no regen — diesel)
    ebBrake:  1.26,   // m/s²  EMERGENCY brake — NOT published; derived as full-service ×1.4
    rolling:  0.05,   // m/s²  feel-tuned (no Davis coeffs sourced)
    maxSpeed: 95,     // km/h  service ceiling (verified)
    teCurve: [ { kmh: 0, kN: 34 }, { kmh: 19, kN: 34 }, { kmh: 95, kN: 7 } ],
  },

  // ── Running gear — clunk cadence (audio.js). Cape-gauge jointed track on
  //  this rural line is characterful; axle/bogie gaps NOT sourced (standard-ish
  //  for a 16.3 m single railcar on two bogies).
  bogie: { axleGapM: 2.1, bogieGapM: 11, tail: 2 },

  // ── Audio voice — GENERIC DIESEL DMU (NOT sample-matched) ────────────────
  //  A single Komatsu diesel under the floor: the character is a low engine
  //  THROB that revs with power/notch (not a smooth electric whine). The synth
  //  is speed-linked, so this is an approximation — engine rumble dominant, the
  //  electric-traction whine family suppressed. Revisit if a clean-audio
  //  recording of a KiHa 120 is ever matched (cf. cp-uqe-3500 method).
  audio: {
    aux: {
      color:      180,   // idle diesel throb (low)
      gainIdle:   0.10,  // diesel idles loud (engine always running)
      gainCruise: 0.12,
    },
    rumble: {
      hz:         72,    // diesel engine block rumble — dominant voice
      hzPerKmh:   0.10,  // rises modestly (rpm not tightly speed-locked on a hydraulic)
      gainIdle:   0.05,
      gainCruise: 0.16,
    },
    // Electric traction whine — SUPPRESSED (this is a diesel; no such tone).
    whine: {
      hzIdle:     30,
      hzPerKmh:   2.0,
      hzMax:      200,
      detuneHz:   1.2,
      gainIdle:   0.0,
      gainCruise: 0.0,   // off — diesel has no traction whine
      powerBoost: 0.0,
      brakeBoost: 0.0,
    },
    clatter: {
      gain:  0.24,       // jointed Cape-gauge rural track
      color: 900,
    },
    brakeHiss: { gain: 0.15, color: 2600 },   // air-brake release
    horn: { hz1: 370, hz2: 494, gain: 0.18 }, // generic JR two-tone (KiHa horn not sourced)
  },

  // No cab HUD skin yet (engine falls back to the text HUD). Reference IS
  // sourced: two Commons cab photos of the -300 subseries — キハ120系300番台の
  // 運転台.JPG (public domain) and JRW_Kiha120-330_Cab.jpg (CC BY-SA 4.0,
  // MaedaAkihiko). Tracked as ensen#16.
  hud: null,

  // ── Sources ───────────────────────────────────────────────────────────────
  sources: [
    "https://en.wikipedia.org/wiki/KiHa_120",                          // spec: builder, engine, mass, length, speed, gauge
    "https://ja.wikipedia.org/wiki/JR西日本キハ120形気動車",            // -300 subseries: 330 PS, 27.7 t, Komatsu, WDT54/WTR238, one-man
    "https://en.wikipedia.org/wiki/%C5%8Cito_Line",                    // Ōito Line: single-track, non-electrified, KiHa 120 worked
    "https://www.youtube.com/watch?v=FVZ-tFc4MmQ",                     // the recording (TrainView) this unit is paired with
  ],
};
