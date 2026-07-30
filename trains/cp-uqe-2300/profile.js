// ─────────────────────────────────────────────────────────────────────────
//  TRAIN PROFILE — CP UQE 2300 (EMU)
//
//  A Train is the UNIT you drive, decoupled from the ROUTE (the recording).
//  It is pure data the engine reads — three voicings of one unit:
//    • physics — inertial feel (the only load-bearing sim property)
//    • audio   — synthesized cab voice, speed+notch linked (ADR-0005)
//    • hud     — cab dashboard skin (ADR-0007; filled in by hud-skin.js)
//
//  Profiles register into a global TRAINS registry keyed by id; the engine
//  (sim.js) selects one by id. Superseded by ADR-0008: the Route declares its
//  authentic unit (ROUTE.unit) and that is what you drive; ?train=<id> survives
//  as a dev override only. No Train-selection menu is built — the shell selects
//  a line and a service, and the unit follows from the Route.
//
//  This unit is the one the Campolide→Alverca recording was actually filmed on
//  (routes/campolide-alverca/meta.json → railway.unit). Whether the selected
//  Train MUST match the recording's real unit (authentic) or may be any unit
//  over any route (gamey) is RESOLVED: authentic only (ADR-0008). The
//  decoupling here still supports both.
// ─────────────────────────────────────────────────────────────────────────

(window.TRAINS = window.TRAINS || {})["cp-uqe-2300"] = {
  id: "cp-uqe-2300",
  name: "CP UQE 2300",
  unitClass: "EMU (Sorefame UQE 2300)",

  // ── Verified spec (sources at bottom) — grounds the physics + future HUD ──
  spec: {
    builder:    "Sorefame (body) / Siemens (traction)",
    introduced: 1992,
    propulsion: "3-phase async induction, Siemens GTO VVVF inverter; regen braking",
    powerKW:    3100,    // at wheel (8 × 393 kW motors)
    startingTE_kN: 277,
    massT:      180.4,   // tare, in service
    cars:       "4 (M-T-T-M), 95.6 m",
    maxSpeedKmh: 120,
    supply:     "25 kV 50 Hz AC",
    gaugeMm:    1668,    // Iberian — corroborates ADR-0006 gauge anchor
  },

  // ── Physics (GROUNDED in the spec above; inertia is load-bearing) ─────────
  physics: {
    // accel/decel are NOT published for this unit → derived from TE ÷ mass and
    // service-derated (cf. comparable RENFE 447 ≈ 1.0 m/s²). Honest estimates.
    maxAccel: 0.9,    // m/s²  full power, low speed (277 kN ÷ 180.4 t ≈ 1.53 theo., derated)
    maxBrake: 1.0,    // m/s²  full brake (226 kN ÷ 180.4 t ≈ 1.25 theo., service-derated)
    ebBrake:  1.4,    // m/s²  EMERGENCY brake — NOT published; derived as full-service ×1.4
                      //       (≈ the 1.25 theoretical rate with the service derate lifted)
    rolling:  0.06,   // m/s²  rolling resistance — feel-tuned (no Davis coeffs sourced)
    maxSpeed: 120,    // km/h  service ceiling (verified) → clamp + speedo redline
    // Real tractive-effort curve (kN @ km/h): pull falls off ~3× by line speed,
    // so the engine tapers acceleration with speed (sim.js teFactor).
    teCurve: [ { kmh: 0, kN: 277 }, { kmh: 63, kN: 172.5 }, { kmh: 120, kN: 92.5 } ],
  },

  // ── Running gear — shapes the switch/turnout clunk cadence (audio.js).
  //  Approximate (per-bogie geometry not sourced): each bogie = 2 axles axleGapM
  //  apart ("du-dut"); a car's two bogies are bogieGapM apart; `tail` following
  //  bogies fade out behind the cab. Recording is an 8-car 2×UQE formation.
  bogie: { axleGapM: 2.5, bogieGapM: 16, tail: 5 },

  // ── Audio voice (ADR-0005) ───────────────────────────────────────────────
  //  The ENGINE (audio.js) owns the Web Audio graph; these are the per-unit
  //  voicings it reads. The rail-clatter RATE is NOT here — it comes from the
  //  ROUTE (sleeperSpacingM) so the cadence tracks the warp by construction.
  //  Voiced as the unit's REAL propulsion: a 1992 Siemens GTO VVVF inverter —
  //  rising traction whine + sweep on power, regen down-sweep on brake (NOT a
  //  DC motor-roar unit). Timbre is type-grounded but not yet sample-matched to
  //  the reference clip (a tuning pass; see sources). Levels target laptop
  //  speakers: most energy in the audible mid-band, not sub-bass.
  audio: {
    // Idle hum = filtered NOISE (HVAC/converter air), always on. This is what
    // makes a standstill read as a real train, not a synth tone.
    aux: {
      color:      340,   // bandpass centre Hz (airy machinery band)
      gainIdle:   0.06,
      gainCruise: 0.10,
    },
    // Low body — soft, well-filtered triangle. Near-silent at idle, grows w/ speed.
    rumble: {
      hz:         56,    // standstill fundamental
      hzPerKmh:   0.7,
      gainIdle:   0.015,
      gainCruise: 0.09,
    },
    // Traction whine — detuned triangle pair (beats → mechanical), low-passed.
    // SILENT at idle (gainIdle 0); sweeps up with motion; more under power.
    whine: {
      hzIdle:     90,    // pitch once moving (gain ramps from 0, so silent at rest)
      hzPerKmh:   6.5,   // sweep rate, capped at hzMax
      hzMax:      950,
      detuneHz:   1.5,   // 2nd osc offset → slow beating
      gainIdle:   0.0,   // no comic idle tone
      gainCruise: 0.12,
      powerBoost: 0.10,  // extra gain at full power (scaled by notch)
      brakeBoost: 0.06,  // regen braking keeps the inverter audible as it sweeps DOWN
    },
    // Rail clatter: bandpassed noise pulsed at the sleeper-pass frequency.
    clatter: {
      gain:  0.20,   // bed gain at speed
      color: 1600,   // bandpass centre Hz (bogie/wheel character)
    },
    // Air/brake hiss on brake application.
    brakeHiss: { gain: 0.16, color: 3000 },
    // Two-tone horn, player-triggered (H). Pitch is GENERIC (CP-specific horn
    // tones not sourced) — a recognizable two-tone chord, ~a perfect-fourth apart.
    horn: { hz1: 311, hz2: 415, gain: 0.18 },
  },

  // ── HUD skin (ADR-0007) ──────────────────────────────────────────────────
  //  Filled in by hud-skin.js (loaded after this file). Null → engine falls
  //  back to the minimal text HUD.
  hud: null,

  // ── Sources for the spec + propulsion (see DESIGN: profiles are sourced,
  //  not invented; no ready-made sim profile exists for this unit) ──────────
  sources: [
    "https://www.trainlogistic.eu/pt/Comboios/Gabinete/fich_atm2300.htm", // full datasheet
    "https://pt.wikipedia.org/wiki/Série_2300_da_CP",                      // identity + propulsion
    "https://www.youtube.com/watch?v=0Xwnh6quADk",                         // the exact unit/route (audio ref)
  ],
};
