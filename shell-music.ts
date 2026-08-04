// ─────────────────────────────────────────────────────────────────────────
//  沿線 ENSEN — generative menu music (Web Audio, no assets, no licenses).
//  The register: up-tempo Japanese-jazz swing (Puyo-Puyo / GT / JR East menu
//  lounge) — ~117 bpm in C major, walking bass with chromatic approaches,
//  spang-a-lang ride, Charleston comping stabs, sparse vibraphone lead after
//  the first chorus. Voiced to match a reference track's tempo/key/feel
//  (spectral analysis: 117.5 bpm, C major, warm bass-forward balance) but
//  synthesized on the fly per ADR-0005: nothing sampled, nothing external.
//  API: .start() after a user gesture · .toggle() · .stop() · .muted
// ─────────────────────────────────────────────────────────────────────────

const EnsenMusic = (() => {
  // Same shape as the cab engine (audio.ts): the graph is built on the first
  // gesture, and every voice below runs only after start(). `stop()` is the one
  // path that tears it down, so the context itself stays nullable.
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  let started = false;
  let muted = localStorage.getItem("ensen-music") === "off";
  const BPM = 117, BEAT = 60 / BPM, BAR = 4 * BEAT, SWING = 0.62;
  const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
  const pick = <T>(a: T[]): T => a[Math.floor(Math.random() * a.length)];

  // 8-bar form, one chord per bar: I vi ii V · I(maj) V/vi ii V — lounge-swing changes in C
  const FORM = [
    { root: 48, third: 52, fifth: 55, chord: [52, 55, 59, 62] },   // Cmaj9
    { root: 45, third: 48, fifth: 52, chord: [48, 52, 55, 59] },   // Am9
    { root: 50, third: 53, fifth: 57, chord: [53, 57, 60, 64] },   // Dm9
    { root: 43, third: 47, fifth: 50, chord: [47, 53, 57, 60] },   // G13
    { root: 48, third: 52, fifth: 55, chord: [52, 55, 59, 64] },   // Cmaj9(13)
    { root: 52, third: 56, fifth: 59, chord: [56, 59, 62, 66] },   // E7b9 (V/vi)
    { root: 50, third: 53, fifth: 57, chord: [53, 57, 60, 64] },   // Dm9
    { root: 43, third: 47, fifth: 50, chord: [47, 53, 57, 60] },   // G13
  ];
  // vibraphone lead pool per bar (chord-scale tones, upper register)
  const LEAD = [[72,76,79,71],[72,74,76,79],[74,77,81,76],[71,74,77,79],
                [72,76,79,84],[68,71,74,76],[74,77,76,72],[71,74,72,69]];

  function rhodes(c: AudioContext, out: GainNode, t: number, midi: number, dur: number, vel: number) {
    const lp = c.createBiquadFilter();
    lp.type = "lowpass"; lp.frequency.value = 1800; lp.Q.value = 0.4; lp.connect(out);
    const g = c.createGain(); g.gain.value = 1; g.connect(lp);
    [[1, 1], [2, 0.25], [2.996, 0.06]].forEach(([mult, amp]) => {
      const o = c.createOscillator(); o.type = "sine";
      o.frequency.value = hz(midi) * mult;
      const og = c.createGain(); o.connect(og); og.connect(g);
      og.gain.setValueAtTime(0.0001, t);
      og.gain.exponentialRampToValueAtTime(vel * amp, t + 0.008);
      og.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.start(t); o.stop(t + dur + 0.05);
    });
  }

  function vibes(c: AudioContext, out: GainNode, t: number, midi: number, dur: number, vel: number) {
    const g = c.createGain(); g.connect(out);
    const trem = c.createOscillator(), tg = c.createGain();
    trem.frequency.value = 5.5; tg.gain.value = vel * 0.35;
    trem.connect(tg); tg.connect(g.gain); trem.start(t); trem.stop(t + dur + 0.1);
    [[1, 1], [4, 0.12]].forEach(([mult, amp]) => {
      const o = c.createOscillator(); o.type = "sine";
      o.frequency.value = hz(midi) * mult;
      const og = c.createGain(); o.connect(og); og.connect(g);
      og.gain.setValueAtTime(0.0001, t);
      og.gain.exponentialRampToValueAtTime(vel * amp, t + 0.005);
      og.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.start(t); o.stop(t + dur + 0.05);
    });
    g.gain.value = 1;
  }

  function bassNote(c: AudioContext, out: GainNode, t: number, midi: number, dur: number, vel: number) {
    const o = c.createOscillator(); o.type = "triangle"; o.frequency.value = hz(midi);
    const lp = c.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 340;
    const g = c.createGain(); o.connect(lp); lp.connect(g); g.connect(out);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vel, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.start(t); o.stop(t + dur + 0.05);
  }

  let noiseBuf: AudioBuffer | null = null;
  function tick(c: AudioContext, out: GainNode, t: number, vel: number, freq: number, dur: number) {
    if (!noiseBuf) {
      noiseBuf = c.createBuffer(1, c.sampleRate, c.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const s = c.createBufferSource(); s.buffer = noiseBuf;
    const hp = c.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = freq;
    const g = c.createGain(); s.connect(hp); hp.connect(g); g.connect(out);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vel, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.start(t); s.stop(t + dur + 0.03);
  }

  // Charleston-family comping patterns (beat offsets within the bar)
  const COMP = [[0, 1.5], [0.5, 2], [0, 2.5], [1, 2.5], [0, 1.5, 3]];

  let nextBar = 0, barIdx = 0;
  function schedule() {
    // Called from start() and from the interval it arms, both of which exist only
    // once the context does.
    const c = ctx, out = master;
    if (!c || !out) return;
    while (nextBar < c.currentTime + 2 * BAR) {
      const t = nextBar;
      const bar = FORM[barIdx % 8];
      const next = FORM[(barIdx + 1) % 8];

      // walking bass: root · color · color · chromatic approach to next root
      const walk = [bar.root - 12,
                    pick([bar.third, bar.fifth]) - 12,
                    pick([bar.fifth, bar.root]) - 12,
                    next.root - 12 + pick([-1, 1])];
      walk.forEach((n, b) => bassNote(c, out, t + b * BEAT, n, BEAT * 0.95, b === 0 ? 0.11 : 0.085));

      // ride: spang-a-lang — every beat, swung skip note on 2 and 4
      for (let b = 0; b < 4; b++) {
        tick(c, out, t + b * BEAT, b % 2 ? 0.02 : 0.014, 7500, 0.09);
        if (b % 2) tick(c, out, t + (b + SWING) * BEAT, 0.011, 8500, 0.05);
      }
      tick(c, out, t + 1 * BEAT, 0.016, 3000, 0.03);   // soft hat chick on 2 & 4
      tick(c, out, t + 3 * BEAT, 0.016, 3000, 0.03);

      // comping stabs (Charleston variants), roll the voicing slightly —
      // held back for the first 4 bars so the intro builds on bass + ride
      if (barIdx >= 4) pick(COMP).forEach((off) => {
        bar.chord.forEach((n, i) => rhodes(c, out, t + (off + 0.014 * i) * BEAT, n, 0.55, 0.032));
      });

      // vibraphone lead: enters after the first chorus, sparse, laid back
      if (barIdx >= 8 && barIdx % 2 === 0) {
        const line = LEAD[barIdx % 8];
        const hits = pick([[0], [0, 2.62], [1.62, 3], [0, 1.62, 3]]);
        hits.forEach((off, i) => vibes(c, out, t + off * BEAT, line[i % line.length], 1.4, 0.05));
      }
      nextBar += BAR; barIdx++;
    }
  }

  // Autoplay policy: a ctx created before the first gesture starts "suspended";
  // resume() only takes effect once called from within (or after) a user gesture.
  function resumeIfNeeded() { if (ctx && ctx.state === "suspended") ctx.resume(); }

  function start() {
    if (started) { resumeIfNeeded(); apply(); return; }
    const AC = window.AudioContext
      || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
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
    resumeIfNeeded();
  }

  function apply() {
    if (master && ctx) master.gain.setTargetAtTime(muted ? 0 : 0.55, ctx.currentTime, 0.3);
  }
  function toggle() {
    muted = !muted;
    localStorage.setItem("ensen-music", muted ? "off" : "on");
    if (!started) start(); else apply();
    return !muted;
  }
  function stop() { if (timer) clearInterval(timer); if (ctx) ctx.close(); started = false; ctx = null; }

  return { start, toggle, stop, get muted() { return muted; }, get started() { return started; },
           get state() { return ctx ? ctx.state : "none"; } };
})();

export default EnsenMusic;
