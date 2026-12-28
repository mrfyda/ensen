// ─────────────────────────────────────────────────────────────────────────
//  CAB AUDIO ENGINE — synthesized   (ADR-0005)
//
//  Two families, split along the Train/Route seam (ADR-0007):
//
//  TRAIN sounds — the ego-vehicle, SPEED+NOTCH linked (match the warp by
//  construction). From train.audio:
//    aux      always-on filtered-noise bed (HVAC/converter air) — idle hum
//    rumble   low body (filtered triangle), grows with speed
//    whine    GTO inverter traction whine — detuned pair, sweeps up with motion,
//             regen down-sweep on brake
//    clatter  noise pulsed at the sleeper-pass frequency
//    hiss     brake air
//    horn     player-triggered two-tone (H key)
//
//  ENVIRONMENT sounds — the world, from route.environment:
//    wind      air-rush, SPEED-linked (rises as you go faster) — route-agnostic
//    ambience  bed that morphs by POSITION (source-video time) — station/open/…
//    triggers  one-shots fired when you CROSS a position (departure chime,
//              crossing bell, …) — position-linked, so they fire where the
//              event is regardless of how fast the warp took you there
//
//  Never the recording's own audio (warps/pitch-shifts; ADR-0005). Web Audio
//  needs a user gesture: call start() from the first keydown.
//  ⚠ Voicings tuned by ear; the GTO model is type-grounded (see profile sources).
// ─────────────────────────────────────────────────────────────────────────

import type { RouteConfig, TrainProfile } from "../../schemas/types.js";

type Environment = NonNullable<RouteConfig["environment"]>;
type Trigger = NonNullable<Environment["triggers"]>[number];

/** What the engine needs of a Route to voice its world (ADR-0005/0007). */
export type AudioRoute = Pick<RouteConfig, "environment" | "sleeperSpacingM">;

/** …and of a Unit: its synthesized voice, plus the running gear that paces the clunks. */
export type AudioTrain = Pick<TrainProfile, "audio" | "bogie">;

export interface AudioEngine {
  start(): void;
  update(velMs: number, notch: number, srcTime?: number | null): void;
  horn(on: boolean): void;
  /** The rush of another train beside this one, by how far its side is and how fast it goes. Null: there is none. */
  passing(train: { awayM: number; velMs: number } | null): void;
  toggleMute(): boolean;
  stats(): Record<string, unknown>;
  rearmFrom(srcTime: number): void;
  serviceSound(kind: string): void;
  chime(): void;
  /** Falls silent for good. */
  stop(): void;
  readonly started: boolean;
  readonly muted: boolean;
}

export function createAudioEngine(train: AudioTrain, route: AudioRoute): AudioEngine {
  const A = train.audio;
  const ENV: Environment = route.environment || {};
  const SLEEPER = route.sleeperSpacingM || 0.6;
  const KMH = 3.6;

  // The whole graph is built once, in start(), from the first user gesture — the
  // autoplay policy leaves no choice. Every entry point below returns early
  // until `started`, which is what the definite-assignment `!` records: these
  // are not optional layers, they are not-yet-built ones. The layers that ARE
  // optional (wind, ambience, horn) keep an honest `| undefined` and are guarded
  // individually, because a Route or a Unit can simply not have them.
  let ctx!: AudioContext;
  let master!: GainNode;
  let started = false, muted = false;
  let noiseBuf!: AudioBuffer; // shared noise, reused by fireTrigger's clacks
  // train layers
  let auxGain!: GainNode, rumbleOsc!: OscillatorNode, rumbleGain!: GainNode;
  let whineOsc!: OscillatorNode, whineOsc2!: OscillatorNode, whineGain!: GainNode;
  let clatterGain!: GainNode, clatterLFO!: OscillatorNode, clatterLFOGain!: GainNode, hissGain!: GainNode;
  let hornGain: GainNode | undefined, hornOn = false;
  // environment layers
  let windGain: GainNode | undefined, windLP: BiquadFilterNode | undefined;
  let passGain: GainNode | undefined, passBP: BiquadFilterNode;
  let ambBP: BiquadFilterNode | undefined, ambGain: GainNode | undefined;
  let lastSrcTime = 0, lastTrig = "—";
  const firedTriggers = new Set();

  // Ambience bed recipes (filtered-noise character per zone).
  const BEDS: Record<string, { color: number; q: number; gain: number }> = {
    station: { color: 500, q: 0.6, gain: 0.10 },
    open:    { color: 900, q: 0.4, gain: 0.045 },
    urban:   { color: 700, q: 0.5, gain: 0.07 },
    tunnel:  { color: 300, q: 1.2, gain: 0.14 },
  };

  function noiseBuffer(c: AudioContext): AudioBuffer {
    const len = c.sampleRate * 2;
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }
  function bandNoise(
    c: AudioContext, buf: AudioBuffer, type: BiquadFilterType,
    freq: number, q: number | null, dest: AudioNode,
  ): BiquadFilterNode {
    const f = c.createBiquadFilter();
    f.type = type; f.frequency.value = freq; if (q != null) f.Q.value = q; f.connect(dest);
    const n = c.createBufferSource(); n.buffer = buf; n.loop = true; n.connect(f); n.start();
    return f;
  }

  function start() {
    if (started) return;
    started = true;
    // Safari shipped it prefixed for years; the cast is that history, not a hole.
    const AC = window.AudioContext
      || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) { console.warn("[audio] Web Audio unavailable"); return; }
    ctx = new AC();
    noiseBuf = noiseBuffer(ctx);
    const noise = noiseBuf;

    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.9;
    master.connect(ctx.destination);

    // ── TRAIN ───────────────────────────────────────────────────────────────
    // Aux air (idle hum)
    auxGain = ctx.createGain(); auxGain.gain.value = 0; auxGain.connect(master);
    bandNoise(ctx, noise, "bandpass", A.aux.color, 0.7, auxGain);

    // Rumble body
    rumbleGain = ctx.createGain(); rumbleGain.gain.value = 0; rumbleGain.connect(master);
    const rumbleLP = ctx.createBiquadFilter();
    rumbleLP.type = "lowpass"; rumbleLP.frequency.value = 260; rumbleLP.connect(rumbleGain);
    rumbleOsc = ctx.createOscillator(); rumbleOsc.type = "triangle";
    rumbleOsc.frequency.value = A.rumble.hz; rumbleOsc.connect(rumbleLP); rumbleOsc.start();

    // Traction whine (detuned triangle pair → lowpass)
    whineGain = ctx.createGain(); whineGain.gain.value = 0; whineGain.connect(master);
    const whineLP = ctx.createBiquadFilter();
    whineLP.type = "lowpass"; whineLP.frequency.value = 1400; whineLP.Q.value = 0.5; whineLP.connect(whineGain);
    whineOsc = ctx.createOscillator(); whineOsc.type = "triangle";
    whineOsc.frequency.value = A.whine.hzIdle; whineOsc.connect(whineLP); whineOsc.start();
    whineOsc2 = ctx.createOscillator(); whineOsc2.type = "triangle";
    whineOsc2.frequency.value = A.whine.hzIdle + A.whine.detuneHz; whineOsc2.connect(whineLP); whineOsc2.start();

    // Rail clatter (noise pulsed by LFO at sleeper rate)
    clatterGain = ctx.createGain(); clatterGain.gain.value = 0; clatterGain.connect(master);
    bandNoise(ctx, noise, "bandpass", A.clatter.color, 0.8, clatterGain);
    clatterLFO = ctx.createOscillator(); clatterLFO.type = "triangle"; clatterLFO.frequency.value = 0;
    clatterLFOGain = ctx.createGain(); clatterLFOGain.gain.value = 0;
    clatterLFO.connect(clatterLFOGain); clatterLFOGain.connect(clatterGain.gain); clatterLFO.start();

    // Brake hiss
    hissGain = ctx.createGain(); hissGain.gain.value = 0; hissGain.connect(master);
    bandNoise(ctx, noise, "bandpass", A.brakeHiss.color, 0.5, hissGain);

    // Horn (two detuned saws → lowpass; persistent, gain 0 until H held)
    if (A.horn) {
      hornGain = ctx.createGain(); hornGain.gain.value = 0; hornGain.connect(master);
      const hornLP = ctx.createBiquadFilter();
      hornLP.type = "lowpass"; hornLP.frequency.value = 2500; hornLP.connect(hornGain);
      const h1 = ctx.createOscillator(); h1.type = "sawtooth"; h1.frequency.value = A.horn.hz1; h1.connect(hornLP); h1.start();
      const h2 = ctx.createOscillator(); h2.type = "sawtooth"; h2.frequency.value = A.horn.hz2; h2.connect(hornLP); h2.start();
    }

    // ── ENVIRONMENT ──────────────────────────────────────────────────────────
    // Wind / air-rush (speed-linked)
    if (ENV.wind) {
      windGain = ctx.createGain(); windGain.gain.value = 0; windGain.connect(master);
      windLP = bandNoise(ctx, noise, "lowpass", ENV.wind.colorBase || 450, null, windGain);
    }
    // Ambience bed (morphs by position)
    if (ENV.ambience && ENV.ambience.length) {
      ambGain = ctx.createGain(); ambGain.gain.value = 0; ambGain.connect(master);
      const first = BEDS[ENV.ambience[0].bed] || BEDS.open;
      ambBP = bandNoise(ctx, noise, "bandpass", first.color, first.q, ambGain);
    }

    // Another train going by: the air it pushes and its wheels, brighter the faster it goes
    passGain = ctx.createGain(); passGain.gain.value = 0; passGain.connect(master);
    passBP = bandNoise(ctx, noise, "bandpass", 420, 0.6, passGain);

    // Unlock blip (diagnostic)
    const blip = ctx.createOscillator(), bg = ctx.createGain();
    blip.type = "sine"; blip.frequency.value = 660; blip.connect(bg); bg.connect(master);
    const t0 = ctx.currentTime;
    bg.gain.setValueAtTime(0.0001, t0);
    bg.gain.exponentialRampToValueAtTime(0.22, t0 + 0.02);
    bg.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.18);
    blip.start(t0); blip.stop(t0 + 0.2);

    if (ctx.state === "suspended") ctx.resume();
    console.log("[audio] started — state:", ctx.state, "sampleRate:", ctx.sampleRate);
  }

  // Bogie-over-rail-gap "clunk" — TUNED TO MEASUREMENT (2026-07-19): real
  // under-cab switch impacts in the UQE 3500 recording (Campolide throat,
  // t≈420–424 s) put 66–87% of energy in 100–400 Hz (centroid ~270–570 Hz,
  // decay τ 20–60 ms) with only 1–6% above 1500 Hz. So: a dominant low THUMP
  // + a modest mid knock + a faint tick/ring — not the bright steel clang
  // this used to be. `peak` scales the whole hit.
  function clack(start: number, peak: number) {
    // low body thump — the bulk of the hit (100–400 Hz band)
    const ob = ctx.createOscillator(), gb = ctx.createGain();
    ob.type = "sine"; ob.frequency.setValueAtTime(190, start);
    ob.frequency.exponentialRampToValueAtTime(95, start + 0.05);
    ob.connect(gb); gb.connect(master);
    gb.gain.setValueAtTime(0.0001, start);
    gb.gain.exponentialRampToValueAtTime(peak * 1.4, start + 0.003);
    gb.gain.exponentialRampToValueAtTime(0.0001, start + 0.07);
    ob.start(start); ob.stop(start + 0.09);
    // mid knock (400–1500 Hz share): short bandpassed noise burst
    const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = "bandpass";
    bp.frequency.value = 620; bp.Q.value = 1.2;
    const ng = ctx.createGain(); src.connect(bp); bp.connect(ng); ng.connect(master);
    ng.gain.setValueAtTime(0.0001, start);
    ng.gain.exponentialRampToValueAtTime(peak * 0.55, start + 0.002);
    ng.gain.exponentialRampToValueAtTime(0.0001, start + 0.05);
    src.start(start); src.stop(start + 0.07);
    // impact tick (the "tk") + faint metallic ring — small, per measurement
    const s2 = ctx.createBufferSource(); s2.buffer = noiseBuf; s2.loop = true;
    const hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 1500;
    const ng2 = ctx.createGain(); s2.connect(hp); hp.connect(ng2); ng2.connect(master);
    ng2.gain.setValueAtTime(0.0001, start);
    ng2.gain.exponentialRampToValueAtTime(peak * 0.45, start + 0.001);
    ng2.gain.exponentialRampToValueAtTime(0.0001, start + 0.02);
    s2.start(start); s2.stop(start + 0.04);
    const partials = [1860, 3050], amps = [0.16, 0.1];
    partials.forEach((f, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = "sine"; o.frequency.value = f; o.connect(g); g.connect(master);
      g.gain.setValueAtTime(0.0001, start);
      g.gain.exponentialRampToValueAtTime(peak * amps[i], start + 0.0015);
      g.gain.exponentialRampToValueAtTime(0.0001, start + 0.06);
      o.start(start); o.stop(start + 0.08);
    });
  }

  // Flange squeal — MEASURED in the UQE 3500 recording (Campolide arrival
  // throat, ~30 km/h): a narrowband ~2850 Hz tone holding ~0.6 s. Synth =
  // vibrato sine + high-Q noise ring at the same centre. Fires only on
  // switch triggers authored with `squeal: true` (tight/diverging moves).
  function squeal(start: number) {
    const f0 = 2850, dur = 0.65;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = "sine"; o.frequency.value = f0;
    const lfo = ctx.createOscillator(), lg = ctx.createGain();
    lfo.type = "sine"; lfo.frequency.value = 7.5; lg.gain.value = 28;   // warble
    lfo.connect(lg); lg.connect(o.frequency);
    o.connect(g); g.connect(master);
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(0.05, start + 0.12);
    g.gain.setValueAtTime(0.05, start + dur - 0.25);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = "bandpass";
    bp.frequency.value = f0; bp.Q.value = 22;
    const ng = ctx.createGain(); src.connect(bp); bp.connect(ng); ng.connect(master);
    ng.gain.setValueAtTime(0.0001, start);
    ng.gain.exponentialRampToValueAtTime(0.055, start + 0.1);
    ng.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    o.start(start); o.stop(start + dur + 0.05);
    lfo.start(start); lfo.stop(start + dur + 0.05);
    src.start(start); src.stop(start + dur + 0.05);
  }

  function fireTrigger(kind: string, velMs: number, trg: Trigger | null) {
    if (!ctx) return;
    const now = ctx.currentTime;
    const tone = (type: OscillatorType, f: number, start: number, dur: number, peak: number) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type; o.frequency.value = f; o.connect(g); g.connect(master);
      g.gain.setValueAtTime(0.0001, start);
      g.gain.exponentialRampToValueAtTime(peak, start + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
      o.start(start); o.stop(start + dur + 0.02);
    };
    if (kind === "departure_chime") {
      tone("sine", 784, now, 0.5, 0.2);          // G5
      tone("sine", 1047, now + 0.18, 0.5, 0.2);  // C6
    } else if (kind === "crossing_bell") {
      for (let i = 0; i < 8; i++) tone("triangle", i % 2 ? 660 : 740, now + i * 0.22, 0.2, 0.16);
    } else if (kind === "switch") {
      // Bogies crossing the points, from the CAB: cab car's two bogies (each =
      // 2 axles → "du-dut"), then a fading tail from following bogies. Cadence
      // scales with the PLAYER's speed (warp-correct): clunk at now + offset/v.
      const v = Math.min(Math.max(velMs || 0, 1.5), 45); // clamp for sane scheduling
      const b = train.bogie || { axleGapM: 2.5, bogieGapM: 16, tail: 4 };
      let d = 0;
      const pair = (off: number, amp: number) => { clack(now + off / v, amp); clack(now + (off + b.axleGapM) / v, amp); };
      pair(0, 0.5); pair(b.bogieGapM, 0.45);              // cab car: leading + trailing bogie
      for (let i = 1; i <= b.tail; i++) {                 // following cars, fading
        d = b.bogieGapM * (i + 1);
        const amp = 0.45 * Math.pow(0.6, i);
        if (d / v < 6) pair(d, amp);                      // cap scheduling horizon
      }
      if (trg && trg.squeal) squeal(now + 0.05);          // authored tight/diverging move
    }
  }

  function update(velMs: number, notch: number, srcTime?: number | null) {
    if (!started || !ctx) return;
    const kmh = velMs * KMH;
    const t = ctx.currentTime, tc = 0.1;
    const set = (param: AudioParam, val: number, k?: number) => param.setTargetAtTime(val, t, k || tc);
    const speedFrac = Math.min(1, kmh / 100);
    const power = notch > 0 ? notch / 4 : 0;
    const braking = notch < 0 ? -notch / 4 : 0;

    // ── TRAIN ──
    set(auxGain.gain, A.aux.gainIdle + (A.aux.gainCruise - A.aux.gainIdle) * speedFrac);
    set(rumbleOsc.frequency, A.rumble.hz + A.rumble.hzPerKmh * kmh);
    set(rumbleGain.gain, A.rumble.gainIdle + (A.rumble.gainCruise - A.rumble.gainIdle) * speedFrac);

    const wf = Math.min(A.whine.hzMax, A.whine.hzIdle + A.whine.hzPerKmh * kmh);
    set(whineOsc.frequency, wf);
    set(whineOsc2.frequency, wf + A.whine.detuneHz);
    let wg = A.whine.gainIdle + (A.whine.gainCruise - A.whine.gainIdle) * speedFrac;
    wg += A.whine.powerBoost * power + (A.whine.brakeBoost || 0) * braking;
    set(whineGain.gain, wg);

    set(clatterLFO.frequency, Math.min(velMs / SLEEPER, 80));
    const cg = A.clatter.gain * speedFrac;
    set(clatterGain.gain, cg);
    set(clatterLFOGain.gain, cg * 0.9);

    set(hissGain.gain, A.brakeHiss.gain * braking * (0.3 + 0.7 * speedFrac));

    // ── ENVIRONMENT ──
    if (windGain && windLP && ENV.wind) {
      set(windGain.gain, Math.min(ENV.wind.maxGain, (ENV.wind.gainPerKmh || 0) * kmh));
      set(windLP.frequency, (ENV.wind.colorBase || 450) + (ENV.wind.colorPerKmh || 9) * kmh);
    }
    if (ambGain && ambBP && ENV.ambience && srcTime != null) {
      let bed = BEDS[ENV.ambience[0].bed] || BEDS.open;
      for (const z of ENV.ambience) if (srcTime >= z.t) bed = BEDS[z.bed] || bed;
      set(ambBP.frequency, bed.color, 0.6);
      set(ambBP.Q, bed.q, 0.6);
      set(ambGain.gain, bed.gain, 0.6); // slow morph across zones
    }
    if (ENV.triggers && ENV.triggers.length && srcTime != null) {
      if (srcTime < lastSrcTime - 0.5) rearmFrom(srcTime);   // unannounced back-jump (debug scrub)
      ENV.triggers.forEach((trg, i) => {
        if (!firedTriggers.has(i) && lastSrcTime < trg.t && trg.t <= srcTime) {
          fireTrigger(trg.kind, velMs, trg); firedTriggers.add(i);
          lastTrig = `${trg.kind}@${srcTime.toFixed(0)}s`;
          console.log(`[audio] trigger ${trg.kind} @ srcTime ${srcTime.toFixed(1)}s, ${(velMs * KMH).toFixed(0)} km/h`);
        }
      });
      lastSrcTime = srcTime;
    }
  }

  // ── Service sounds (ensen#1) ─────────────────────────────────────────────
  // The gameplay layer's own voice: the doors of the dwell ritual, the
  // overspeed warning, the EB. Kept deliberately quiet and short —
  // PRODUCT.md's chrome-restraint bar applies to the ears as much as the
  // screen, and a completed stop gets a toast, not a chime. These are
  // cab/platform sounds, not an arcade's. `limit_warn` is throttled so
  // approaching a limit ticks rather than buzzes.
  //   ("sound", not "cue" — CONTEXT.md reserves that word away from Position
  //    triggers, which these are not: the Service asks for them, not the Route.)
  let lastWarnAt = -Infinity;
  function serviceSound(kind: string) {
    if (!started || !ctx) return;
    const now = ctx.currentTime;
    const tone = (type: OscillatorType, f: number, start: number, dur: number, peak: number) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type; o.frequency.value = f; o.connect(g); g.connect(master);
      g.gain.setValueAtTime(0.0001, start);
      g.gain.exponentialRampToValueAtTime(peak, start + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
      o.start(start); o.stop(start + dur + 0.02);
    };
    const air = (start: number, dur: number, peak: number, color: number) => {
      const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
      const bp = ctx.createBiquadFilter(); bp.type = "bandpass";
      bp.frequency.value = color; bp.Q.value = 0.7;
      const g = ctx.createGain(); src.connect(bp); bp.connect(g); g.connect(master);
      g.gain.setValueAtTime(0.0001, start);
      g.gain.exponentialRampToValueAtTime(peak, start + 0.05);
      g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
      src.start(start); src.stop(start + dur + 0.05);
    };

    if (kind === "doors_open")       { air(now, 0.9, 0.09, 2200); }
    else if (kind === "doors_close") { air(now, 0.7, 0.10, 1800); tone("sine", 520, now + 0.55, 0.18, 0.06); }
    else if (kind === "limit_warn") {
      if (now - lastWarnAt < 1.4) return;          // one soft tick per ~1.5 s
      lastWarnAt = now;
      tone("sine", 880, now, 0.14, 0.05);
    } else if (kind === "limit_over") {
      if (now - lastWarnAt < 0.7) return;          // faster, still not a buzzer
      lastWarnAt = now;
      tone("square", 990, now, 0.12, 0.045);
    } else if (kind === "limit_brake") {           // brake for a lower limit ahead: two notes down
      tone("sine", 1175, now, 0.16, 0.09);
      tone("sine", 784, now + 0.18, 0.3, 0.09);
    } else if (kind === "eb") {
      tone("square", 660, now, 0.22, 0.08);
      tone("square", 495, now + 0.2, 0.4, 0.08);
      air(now, 1.6, 0.16, 3000);                   // the brake pipe dumping
    }
  }

  // Re-arm Position triggers for a discrete backward seek (reset, or the
  // gameplay overrun recovery placing the train back at the stop). Everything
  // AHEAD of the new position is armed again because the Player will cross it
  // again; everything behind stays fired, so a small recovery cut does not
  // replay the chimes and switch clunks already lived through. Was reset-only
  // — the engine prerequisite ADR-0009 books against G2.
  function rearmFrom(srcTime: number) {
    firedTriggers.clear();
    (ENV.triggers || []).forEach((trg, i) => { if (trg.t < srcTime) firedTriggers.add(i); });
    lastSrcTime = srcTime;
  }

  // ASSUMED: how loud, and how it falls off with distance. Nothing here was measured.
  function passing(train: { awayM: number; velMs: number } | null) {
    if (!started || !ctx || !passGain) return;
    const speed = train ? Math.min(1.4, train.velMs / 40) : 0, near = train ? 4 / (4 + train.awayM) : 0;
    passGain.gain.setTargetAtTime(0.5 * speed * near, ctx.currentTime, 0.08);
    if (train) passBP.frequency.setTargetAtTime(260 + 520 * speed, ctx.currentTime, 0.1);
  }

  function horn(on: boolean) {
    if (!started || !ctx || !hornGain || hornOn === on) return;
    hornOn = on;
    hornGain.gain.setTargetAtTime(on ? (A.horn.gain ?? 0.18) : 0, ctx.currentTime, on ? 0.015 : 0.08);
  }

  function toggleMute() {
    muted = !muted;
    // Mute is allowed before the graph exists — start() reads `muted` when it
    // builds the master gain. Testing `started` rather than `master` is what
    // makes that safe: the two were always set together, but only one says so.
    if (started) master.gain.setTargetAtTime(muted ? 0 : 0.9, ctx.currentTime, 0.05);
    return muted;
  }

  function stats(): Record<string, unknown> {
    if (!started) return { state: "not started" };
    return {
      state: ctx.state,
      whineHz: Math.round(whineOsc.frequency.value),
      whineG: +whineGain.gain.value.toFixed(3),
      clatterHz: +clatterLFO.frequency.value.toFixed(1),
      windG: windGain ? +windGain.gain.value.toFixed(3) : 0,
      ambG: ambGain ? +ambGain.gain.value.toFixed(3) : 0,
      horn: hornOn ? "ON" : "—",
      trig: lastTrig,
    };
  }

  return {
    start, update, horn, passing, toggleMute, stats, rearmFrom, serviceSound,
    chime: () => fireTrigger("departure_chime", 0, null),
    stop() { if (started && ctx) void ctx.close(); },
    get started() { return started; },
    get muted() { return muted; },
  };
}
