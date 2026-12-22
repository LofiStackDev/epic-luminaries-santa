// Soft "Jingle Bells" (James Lord Pierpont, 1857, public domain) for the home page, made with Web Audio:
// a music-box melody, a quiet bass and sleigh bells. Browsers allow sound only after the visitor
// first taps, clicks or types, so it starts then. The sound button turns it on or off, and the
// choice is remembered. santa.js calls Jingle.stop() when the call starts.
(() => {
  const btn = document.getElementById("sound");
  const label = document.getElementById("sound-label");
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!btn || !Ctx) { if (btn) btn.hidden = true; return; }

  const KEY = "santa_music";
  let enabled = true;
  enabled = false; // the loader asks: "Enter with sound" or "Enter quietly"
  let ctx = null, master = null, timer = 0, nextTime = 0, step = 0, playing = false, stopped = false;

  const BEAT = 0.42; // seconds per quarter note
  const N = { C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392, A4: 440, B4: 493.88, C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99 };
  const C3 = 130.81, F3 = 174.61, G3 = 196, D3 = 146.83;
  // chorus: [note, beats]
  const MELODY = [
    ["E5",1],["E5",1],["E5",2], ["E5",1],["E5",1],["E5",2], ["E5",1],["G5",1],["C5",1.5],["D5",.5], ["E5",4],
    ["F5",1],["F5",1],["F5",1.5],["F5",.5], ["F5",1],["E5",1],["E5",1],["E5",.5],["E5",.5], ["E5",1],["D5",1],["D5",1],["E5",1], ["D5",2],["G5",2],
    ["E5",1],["E5",1],["E5",2], ["E5",1],["E5",1],["E5",2], ["E5",1],["G5",1],["C5",1.5],["D5",.5], ["E5",4],
    ["F5",1],["F5",1],["F5",1.5],["F5",.5], ["F5",1],["E5",1],["E5",1],["E5",.5],["E5",.5], ["G5",1],["G5",1],["F5",1],["D5",1], ["C5",4],
    [null,4],
  ];
  const BASS = [C3, C3, C3, C3, F3, C3, D3, G3, C3, C3, C3, C3, F3, C3, G3, C3, null]; // one per bar

  // flatten into events with start beats
  const events = [];
  let beat = 0;
  for (const [n, len] of MELODY) { if (n) events.push({ t: beat, f: N[n], len }); beat += len; }
  const LOOP_BEATS = beat;
  BASS.forEach((f, bar) => { if (f) { events.push({ t: bar * 4, f, len: 1.6, bass: true }); events.push({ t: bar * 4 + 2, f: f * 1.5, len: 1.6, bass: true }); } });
  for (let b = 0; b < LOOP_BEATS - 4; b += 0.5) events.push({ t: b, bell: b % 1 === 0 ? 1 : 0.55 });
  events.sort((a, b) => a.t - b.t);

  let noise = null;
  function noiseBuffer() {
    if (noise) return noise;
    noise = ctx.createBuffer(1, ctx.sampleRate * 0.3, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return noise;
  }

  function tone(f, at, len, bass) {
    const dur = Math.min(len * BEAT, 1.4);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(bass ? 0.35 : 0.5, at + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur + (bass ? 0.1 : 0.5));
    g.connect(master);
    const parts = bass ? [["triangle", 1, 1]] : [["sine", 1, 1], ["sine", 2, 0.25], ["triangle", 3, 0.06]]; // music-box partials
    for (const [type, mult, vol] of parts) {
      const o = ctx.createOscillator();
      const og = ctx.createGain();
      o.type = type;
      o.frequency.value = f * mult;
      og.gain.value = vol;
      o.connect(og).connect(g);
      o.start(at);
      o.stop(at + dur + 0.6);
    }
  }

  function bell(at, vol) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer();
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 7000;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(0.12 * vol, at + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 0.16);
    src.connect(hp).connect(g).connect(master);
    src.start(at);
    src.stop(at + 0.2);
  }

  let loopStart = 0;
  function schedule() {
    while (nextTime < ctx.currentTime + 0.4) {
      const e = events[step];
      if (e.bell) bell(nextTime, e.bell); else tone(e.f, nextTime, e.len, e.bass);
      step++;
      if (step >= events.length) { step = 0; loopStart += LOOP_BEATS * BEAT; }
      nextTime = loopStart + events[step].t * BEAT;
    }
  }

  function begin() {
    if (playing || stopped || !enabled || ctx.state !== "running") return;
    playing = true;
    master.gain.cancelScheduledValues(ctx.currentTime);
    master.gain.setValueAtTime(0.0001, ctx.currentTime);
    master.gain.exponentialRampToValueAtTime(0.09, ctx.currentTime + 1.5); // soft, background level
    step = 0;
    loopStart = ctx.currentTime + 0.1;
    nextTime = loopStart + events[0].t * BEAT;
    schedule();
    timer = setInterval(schedule, 100);
    ["pointerdown", "keydown"].forEach((t) => removeEventListener(t, first, true));
  }

  function play() {
    if (playing || stopped || !enabled) return;
    try {
      if (!ctx) {
        ctx = new Ctx();
        master = ctx.createGain();
        master.gain.value = 0.0001;
        master.connect(ctx.destination);
      }
      if (ctx.state === "running") begin();
      else ctx.resume().then(begin, () => {});
    } catch { /* no audio: stay silent */ }
  }

  function pause(fadeMs = 400) {
    if (!playing) return;
    playing = false;
    clearInterval(timer);
    const now = ctx.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setValueAtTime(master.gain.value, now);
    master.gain.exponentialRampToValueAtTime(0.0001, now + fadeMs / 1000);
    setTimeout(() => { if (!playing) ctx.suspend(); }, fadeMs + 50);
  }

  function render() {
    btn.setAttribute("aria-pressed", String(enabled));
    label.textContent = enabled ? "Music on" : "Music off";
  }

  btn.addEventListener("click", () => {
    if (enabled && !playing) { play(); return; } // first click while blocked means "play"
    enabled = !enabled;
    try { localStorage.setItem(KEY, enabled ? "on" : "off"); } catch {}
    render();
    enabled ? play() : pause();
  });

  // Start on the first interaction with the page, except the Call button, which stops it anyway.
  function first(e) {
    if (e.target.closest && e.target.closest("#call-btn, #sound, #enter-quiet")) return;
    play();
  }
  ["pointerdown", "keydown"].forEach((t) => addEventListener(t, first, true));

  // Pause while the tab is hidden.
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) pause(100);
    else if (enabled && !stopped && ctx) play();
  });

  render();

  window.Jingle = {
    stop() { stopped = true; pause(600); },
    /** called from the loader's sound choice (a user gesture, so audio may start) */
    setEnabled(on) { enabled = !!on; try { localStorage.setItem(KEY, on ? "on" : "off"); } catch {} render(); on ? play() : pause(); },
    get playing() { return playing; },
  };
})();
