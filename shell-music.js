// ─────────────────────────────────────────────────────────────────────────
//  沿線 ENSEN — generative menu music (Web Audio, no assets, no licenses).
//  The register: JR East sim / Gran Turismo menu lounge — warm electric-piano
//  chords, soft bass, sparse brushed hats, ~76 bpm. Synthesized on the fly
//  in the spirit of ADR-0005: nothing sampled, nothing external.
//  API: EnsenMusic.start() after a user gesture · .toggle() · .stop() · .muted
// ─────────────────────────────────────────────────────────────────────────

window.EnsenMusic = (() => {
  let ctx = null, master = null, timer = null, started = false;
  let muted = localStorage.getItem("ensen-music") === "off";
  const BPM = 76, BEAT = 60 / BPM, BAR = 4 * BEAT;

  // ii–V–I–IV lounge loop in D major, two bars each: Em9 · A13 · Dmaj9 · Gmaj7
  // (midi note numbers; voicings kept low-mid, roots for the bass line)
  const PROG = [
    { root: 40, chord: [52, 55, 59, 64, 66] },   // Em9
    { root: 45, chord: [49, 55, 61, 64, 67] },   // A13
    { root: 38, chord: [50, 54, 57, 61, 64] },   // Dmaj9
    { root: 43, chord: [50, 54, 59, 62, 66] },   // Gmaj7
  ];
  const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);

  function rhodes(t, midi, dur, vel) {
    // FM-ish EP: carrier + soft 2nd partial, tremolo, lowpass — round and warm
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass"; lp.frequency.value = 1600; lp.Q.value = 0.4; lp.connect(master);
    const g = ctx.createGain(); g.connect(lp);
    const trem = ctx.createOscillator(), tg = ctx.createGain();
    trem.frequency.value = 4.3; tg.gain.value = vel * 0.18;
    trem.connect(tg); tg.connect(g.gain); trem.start(t); trem.stop(t + dur + 0.1);
    [[1, 1], [2, 0.28], [2.996, 0.07]].forEach(([mult, amp]) => {
      const o = ctx.createOscillator(); o.type = "sine";
      o.frequency.value = hz(midi) * mult;
      const og = ctx.createGain(); o.connect(og); og.connect(g);
      og.gain.setValueAtTime(0.0001, t);
      og.gain.exponentialRampToValueAtTime(vel * amp, t + 0.02);
      og.gain.exponentialRampToValueAtTime(vel * amp * 0.35, t + dur * 0.5);
      og.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.start(t); o.stop(t + dur + 0.05);
    });
    g.gain.value = 1;
  }

  function bass(t, midi, dur, vel) {
    const o = ctx.createOscillator(); o.type = "triangle"; o.frequency.value = hz(midi);
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 300;
    const g = ctx.createGain(); o.connect(lp); lp.connect(g); g.connect(master);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vel, t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.start(t); o.stop(t + dur + 0.05);
  }

  let noiseBuf = null;
  function hat(t, vel) {
    if (!noiseBuf) {
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const s = ctx.createBufferSource(); s.buffer = noiseBuf;
    const hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 7000;
    const g = ctx.createGain(); s.connect(hp); hp.connect(g); g.connect(master);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vel, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
    s.start(t); s.stop(t + 0.09);
  }

  let nextBar = 0, barIdx = 0;
  function schedule() {
    while (nextBar < ctx.currentTime + 2 * BAR) {
      const t = nextBar;
      const { root, chord } = PROG[Math.floor(barIdx / 2) % PROG.length];
      if (barIdx % 2 === 0) {
        chord.forEach((n, i) => rhodes(t + 0.012 * i, n, BAR * 1.9, 0.035)); // slow roll, rings 2 bars
      } else {
        // bar two: a sparse answer — top two voices restated on the "and of 2"
        chord.slice(-2).forEach((n, i) => rhodes(t + 1.5 * BEAT + 0.012 * i, n, BAR, 0.022));
      }
      bass(t, root - 12, 2.6 * BEAT, 0.09);
      bass(t + 3 * BEAT, root - 12, 0.9 * BEAT, 0.055);
      for (let b = 0; b < 4; b++) {
        hat(t + b * BEAT + 0.5 * BEAT + (b % 2 ? 0.04 : 0.065), 0.012);  // off-beats, light swing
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
    master.gain.value = muted ? 0 : 0.5;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -28; comp.ratio.value = 3;
    master.connect(comp); comp.connect(ctx.destination);
    nextBar = ctx.currentTime + 0.1; barIdx = 0;
    schedule();
    timer = setInterval(schedule, 1000);
    started = true;
    if (ctx.state === "suspended") ctx.resume();
  }

  function apply() { if (master) master.gain.setTargetAtTime(muted ? 0 : 0.5, ctx.currentTime, 0.3); }
  function toggle() {
    muted = !muted;
    localStorage.setItem("ensen-music", muted ? "off" : "on");
    if (!started) start(); else apply();
    return !muted;
  }
  function stop() { if (timer) clearInterval(timer); if (ctx) ctx.close(); started = false; ctx = null; }

  return { start, toggle, stop, get muted() { return muted; }, get started() { return started; } };
})();
