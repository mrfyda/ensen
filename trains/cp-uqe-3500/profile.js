// ─────────────────────────────────────────────────────────────────────────
//  TRAIN PROFILE — CP UQE 3500 (double-deck EMU)
//
//  The unit of the Alcântara→Castanheira recording (routes/
//  alcantara-castanheira). Spec SOURCED (links at bottom); audio voicing
//  SAMPLE-MATCHED to that recording's own soundtrack, aligned to its GPS
//  speed profile (first unit where this was possible — see the analysis
//  numbers inline). Select with ?train=cp-uqe-3500.
// ─────────────────────────────────────────────────────────────────────────

(window.TRAINS = window.TRAINS || {})["cp-uqe-3500"] = {
  id: "cp-uqe-3500",
  name: "CP UQE 3500",
  unitClass: "Double-deck EMU (CAF/Alstom, evolution of RENFE Série 450)",

  // ── Verified spec (sources at bottom) ────────────────────────────────────
  spec: {
    builder:    "CAF (body) / Alstom-Efacec (traction)",
    introduced: 1999,
    propulsion: "3-phase async squirrel-cage motors (4 FXA 2858 B), Alstom ONIX 1500 converter (IGBT era); regen braking",
    powerKW:    3475,     // at wheel
    startingTE_kN: 305.6, // tapers to 52.97 kN @ 140 km/h
    massT:      225.2,    // tare, in service
    cars:       "4 (Bo'Bo'+2'2'+2'2'+Bo'Bo'), double-deck",
    maxSpeedKmh: 140,
    supply:     "25 kV 50 Hz AC",
    gaugeMm:    1668,
  },

  // ── Physics (GROUNDED; same service-derate ratio as the 2300 profile) ────
  physics: {
    maxAccel: 0.8,    // m/s²  305.6 kN ÷ 225.2 t ≈ 1.36 theo., derated (×0.59, cf. 2300)
    maxBrake: 0.85,   // m/s²  regen max 187.2 kN ÷ 225.2 t ≈ 0.83 theo. (+air), derated
    ebBrake:  1.19,   // m/s²  EMERGENCY brake — NOT published; derived as full-service ×1.4
                      //       (air brake straight to full, regen blended out)
    rolling:  0.06,   // m/s²  feel-tuned (no Davis coeffs sourced)
    maxSpeed: 140,    // km/h  service ceiling (verified; GPS run peaked at 131)
    // TE endpoints are sourced; the 41 km/h knee is where rated power (3475 kW)
    // caps starting TE — derived, not sourced. Linear fall to the 140 figure.
    teCurve: [ { kmh: 0, kN: 305.6 }, { kmh: 41, kN: 305.6 }, { kmh: 140, kN: 52.97 } ],
  },

  // ── Running gear — clunk cadence (audio.js). Axle/bogie gaps NOT sourced:
  //  standard-ish values; 4-car single unit → shorter tail than the 2×UQE 2300.
  bogie: { axleGapM: 2.5, bogieGapM: 18, tail: 3 },

  // ── Audio voice — SAMPLE-MATCHED to the recording (2026-07-19) ───────────
  //  Method: 1 Hz GPS speed (speed-ocr.csv) aligned to the soundtrack;
  //  whitened per-second spectra → speed-proportional peak families at
  //  ≈3.4 / 4.6 / 7.4 Hz per km/h (dominant 4.6); idle tonal cluster
  //  340–580 Hz + constant ~1200 Hz converter line; low-band (rumble) peak
  //  94 Hz @ ≤60 km/h → 129 Hz @ ≥90; broadband bed centroid ~345 Hz
  //  (darker than the 2300 — heavier double-deck). corr(RMS, speed)=0.78.
  audio: {
    aux: {
      color:      470,   // idle tonal cluster (measured 340–580; ~1200 Hz line unmodelled)
      gainIdle:   0.06,
      gainCruise: 0.10,
    },
    rumble: {
      hz:         88,    // measured 94 Hz low-band peak at ≤60 km/h…
      hzPerKmh:   0.32,  // …rising to ~129 Hz by ~120 km/h
      gainIdle:   0.015,
      gainCruise: 0.10,
    },
    // IGBT-era ONIX drive: cleaner line than the 2300's GTO — dominant
    // measured slope, gentler detune beat, less power grit.
    whine: {
      hzIdle:     40,
      hzPerKmh:   4.6,   // dominant measured family (3.4/4.6/7.4 present)
      hzMax:      660,   // ≈ 4.6 × 140
      detuneHz:   0.9,
      gainIdle:   0.0,
      gainCruise: 0.11,
      powerBoost: 0.08,
      brakeBoost: 0.06,  // regen sweep-down audible in the braking spectrograms
    },
    clatter: {
      gain:  0.20,
      color: 1000,       // darker wheel/rail bed than the 2300 (measured centroid ~345)
    },
    brakeHiss: { gain: 0.14, color: 2800 },
    horn: { hz1: 311, hz2: 415, gain: 0.18 },  // generic two-tone (CP horn not sourced)
  },

  // No cab HUD skin yet (engine falls back to the text HUD). Reference IS
  // sourced: portugalferroviario.net série 373 carries a colour driving-desk
  // photo (fotomotor/2391, credited Manuel Costa). Tracked as ensen#11.
  hud: null,

  // ── Sources ───────────────────────────────────────────────────────────────
  sources: [
    "https://trainlogistic.eu/pt/Comboios/Gabinete/fich_atm3500.htm",  // full datasheet (ONIX 1500, TE, mass)
    "https://pt.wikipedia.org/wiki/Série_3500_da_CP",                   // async motors quote, identity
    "https://www.youtube.com/watch?v=bg64rdnJw_g",                      // the recording the voice is matched to
  ],
};
