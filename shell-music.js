// ─────────────────────────────────────────────────────────────────────────
//  沿線 ENSEN — generative menu music (Web Audio, no assets, no licenses).
//  The register: Gran Turismo / JR East menu jazz — mid-tempo swing (104 bpm),
//  walking bass with chromatic approaches, spang-a-lang ride, Charleston
//  comping stabs, sparse vibraphone lead after the first chorus. Synthesized
//  on the fly in the spirit of ADR-0005: nothing sampled, nothing external.
//  API: EnsenMusic.start() after a user gesture · .toggle() · .stop() · .muted
// ─────────────────────────────────────────────────────────────────────────

window.EnsenMusic = (() => {
  let ctx = null, master = null, timer = null, started = false;
  let muted = localStorage.getItem("ensen-music") === "off";
  const BPM = 104, BEAT = 60 / BPM, BAR = 4 * BEAT, SWING = 0.62;
  const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
  const pick = (a) => a[Math.floor(Math.random() * a.length)];

  // 8-bar form, one chord per bar: I vi ii V · I(maj) V/ii ii V — lounge-swing changes in D
  const FORM = [
    { root: 50, third: 54, fifth: 57, chord: [54, 57, 61, 64] },   // Dmaj9
    { root: 47, third: 50, fifth: 54, chord: [50, 54, 57, 61] },   // Bm9
    { root: 52, third: 55, fifth: 59, chord: [55, 59, 62, 66] },   // Em9
    { root: 45, third: 49, fifth: 52, chord: [49, 55, 59, 62] },   // A13
    { root: 50, third: 54, fifth: 57, chord: [54, 57, 61, 66] },   // Dmaj9(13)
    { root: 54, third: 58, fifth: 61, chord: [58, 61, 64, 68] },   // F#7b9 (V/ii)
    { root: 52, third: 55, fifth: 59, chord: [55, 59, 62, 66] },   // Em9
    { root: 45, third: 49, fifth: 52, chord: [49, 55, 59, 62] },   // A13
  ];
  // vibraphone lead pool per bar (chord-scale tones, upper register)
  const LEAD = [[74,78,81,73],[74,76,78,81],[76,79,83,78],[73,76,79,81],
                [74,78,81,86],[70,73,76,78],[76,79,78,74],[73,76,74,71]];

  function rhodes(t, midi, dur, vel) {
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass"; lp.frequency.value = 1800; lp.Q.value = 0.4; lp.connect(master);
    const g = ctx.createGain(); g.gain.value = 1; g.connect(lp);
    [[1, 1], [2, 0.25], [2.996, 0.06]].forEach(([mult, amp]) => {
      const o = ctx.createOscillator(); o.type = "sine";
      o.frequency.value = hz(midi) * mult;
      const og = ctx.createGain(); o.connect(og); og.connect(g);
      og.gain.setValueAtTime(0.0001, t);
      og.gain.exponentialRampToValueAtTime(vel * amp, t + 0.008);
      og.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.start(t); o.stop(t + dur + 0.05);
    });
  }

  function vibes(t, midi, dur, vel) {
    const g = ctx.createGain(); g.connect(master);
    const trem = ctx.createOscillator(), tg = ctx.createGain();
    trem.frequency.value = 5.5; tg.gain.value = vel * 0.35;
    trem.connect(tg); tg.connect(g.gain); trem.start(t); trem.stop(t + dur + 0.1);
    [[1, 1], [4, 0.12]].forEach(([mult, amp]) => {
      const o = ctx.createOscillator(); o.type = "sine";
      o.frequency.value = hz(midi) * mult;
      const og = ctx.createGain(); o.connect(og); og.connect(g);
      og.gain.setValueAtTime(0.0001, t);
      og.gain.exponentialRampToValueAtTime(vel * amp, t + 0.005);
      og.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.start(t); o.stop(t + dur + 0.05);
    });
    g.gain.value = 1;
  }

  function bassNote(t, midi, dur, vel) {
    const o = ctx.createOscillator(); o.type = "triangle"; o.frequency.value = hz(midi);
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 340;
    const g = ctx.createGain(); o.connect(lp); lp.connect(g); g.connect(master);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vel, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.start(t); o.stop(t + dur + 0.05);
  }

  let noiseBuf = null;
  function tick(t, vel, freq, dur) {
    if (!noiseBuf) {
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const s = ctx.createBufferSource(); s.buffer = noiseBuf;
    const hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = freq;
    const g = ctx.createGain(); s.connect(hp); hp.connect(g); g.connect(master);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vel, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.start(t); s.stop(t + dur + 0.03);
  }

  // Charleston-family comping patterns (beat offsets within the bar)
  const COMP = [[0, 1.5], [0.5, 2], [0, 2.5], [1, 2.5], [0, 1.5, 3]];

  let nextBar = 0, barIdx = 0;
  function schedule() {
    while (nextBar < ctx.currentTime + 2 * BAR) {
      const t = nextBar;
      const bar = FORM[barIdx % 8];
      const next = FORM[(barIdx + 1) % 8];

      // walking bass: root · color · color · chromatic approach to next root
      const walk = [bar.root - 12,
                    pick([bar.third, bar.fifth]) - 12,
                    pick([bar.fifth, bar.root]) - 12,
                    next.root - 12 + pick([-1, 1])];
      walk.forEach((n, b) => bassNote(t + b * BEAT, n, BEAT * 0.95, b === 0 ? 0.11 : 0.085));

      // ride: spang-a-lang — every beat, swung skip note on 2 and 4
      for (let b = 0; b < 4; b++) {
        tick(t + b * BEAT, b % 2 ? 0.02 : 0.014, 7500, 0.09);
        if (b % 2) tick(t + (b + SWING) * BEAT, 0.011, 8500, 0.05);
      }
      tick(t + 1 * BEAT, 0.016, 3000, 0.03);   // soft hat chick on 2 & 4
      tick(t + 3 * BEAT, 0.016, 3000, 0.03);

      // comping stabs (Charleston variants), roll the voicing slightly
      pick(COMP).forEach((off) => {
        bar.chord.forEach((n, i) => rhodes(t + (off + 0.014 * i) * BEAT, n, 0.55, 0.032));
      });

      // vibraphone lead: enters after the first chorus, sparse, laid back
      if (barIdx >= 8 && barIdx % 2 === 0) {
        const line = LEAD[barIdx % 8];
        const hits = pick([[0], [0, 2.62], [1.62, 3], [0, 1.62, 3]]);
        hits.forEach((off, i) => vibes(t + off * BEAT, line[i % line.length], 1.4, 0.05));
      }
      nextBar += BAR; barIdx++;
    }
  }

  function start() {
    if (started) { apply(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.55;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -28; comp.ratio.value = 3;
    master.connect(comp); comp.connect(ctx.destination);
    nextBar = ctx.currentTime + 0.1; barIdx = 0;
    schedule();
    timer = setInterval(schedule, 1000);
    started = true;
    if (ctx.state === "suspended") ctx.resume();
  }

  function apply() { if (master) master.gain.setTargetAtTime(muted ? 0 : 0.55, ctx.currentTime, 0.3); }
  function toggle() {
    muted = !muted;
    localStorage.setItem("ensen-music", muted ? "off" : "on");
    if (!started) start(); else apply();
    return !muted;
  }
  function stop() { if (timer) clearInterval(timer); if (ctx) ctx.close(); started = false; ctx = null; }

  return { start, toggle, stop, get muted() { return muted; }, get started() { return started; } };
})();
