// Soft "Jingle Bells" (James Lord Pierpont, 1857, public domain) made with Web
// Audio: a music-box melody, a quiet bass and sleigh bells.

const BEAT = 0.42; // seconds per quarter note
const N = { C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392, A4: 440, B4: 493.88, C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99 };
const C3 = 130.81, F3 = 174.61, G3 = 196, D3 = 146.83;
// chorus: [note, beats]
const MELODY: [keyof typeof N | null, number][] = [
  ["E5",1],["E5",1],["E5",2], ["E5",1],["E5",1],["E5",2], ["E5",1],["G5",1],["C5",1.5],["D5",.5], ["E5",4],
  ["F5",1],["F5",1],["F5",1.5],["F5",.5], ["F5",1],["E5",1],["E5",1],["E5",.5],["E5",.5], ["E5",1],["D5",1],["D5",1],["E5",1], ["D5",2],["G5",2],
  ["E5",1],["E5",1],["E5",2], ["E5",1],["E5",1],["E5",2], ["E5",1],["G5",1],["C5",1.5],["D5",.5], ["E5",4],
  ["F5",1],["F5",1],["F5",1.5],["F5",.5], ["F5",1],["E5",1],["E5",1],["E5",.5],["E5",.5], ["G5",1],["G5",1],["F5",1],["D5",1], ["C5",4],
  [null,4],
];
const BASS: (number | null)[] = [C3, C3, C3, C3, F3, C3, D3, G3, C3, C3, C3, C3, F3, C3, G3, C3, null]; // one per bar

// flatten into events with start beats
type Note = { t: number; f?: number; len?: number; bass?: boolean; bell?: number };
const events: Note[] = [];
let beat = 0;
for (const [n, len] of MELODY) { if (n) events.push({ t: beat, f: N[n], len }); beat += len; }
const LOOP_BEATS = beat;
BASS.forEach((f, bar) => { if (f) { events.push({ t: bar * 4, f, len: 1.6, bass: true }); events.push({ t: bar * 4 + 2, f: f * 1.5, len: 1.6, bass: true }); } });
for (let b = 0; b < LOOP_BEATS - 4; b += 0.5) events.push({ t: b, bell: b % 1 === 0 ? 1 : 0.55 });
events.sort((a, b) => a.t - b.t);


export type Jingle = {
  play: () => void;
  pause: (fadeMs?: number) => void;
  dispose: () => void;
  isPlaying: () => boolean;
};

/** Browsers allow sound only after a tap or key press; play() before that waits. */
export function createJingle(onChange?: (playing: boolean) => void): Jingle {
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  const ctx = new Ctx!();
  const master = ctx.createGain();
  master.gain.value = 0.0001;
  master.connect(ctx.destination);
  let noise: AudioBuffer | null = null;
  let timer: ReturnType<typeof setInterval> | undefined;
  let nextTime = 0, step = 0, loopStart = 0;
  let playing = false, wanted = false, disposed = false;

  const noiseBuffer = () => {
    if (noise) return noise;
    noise = ctx.createBuffer(1, ctx.sampleRate * 0.3, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return noise;
  }

  const tone = (f: number, at: number, len: number, bass: boolean) => {
    const dur = Math.min(len * BEAT, 1.4);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(bass ? 0.35 : 0.5, at + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur + (bass ? 0.1 : 0.5));
    g.connect(master);
    const parts: [OscillatorType, number, number][] = bass ? [["triangle", 1, 1]] : [["sine", 1, 1], ["sine", 2, 0.25], ["triangle", 3, 0.06]]; // music-box partials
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

  const bell = (at: number, vol: number) => {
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

  const schedule = () => {
    while (nextTime < ctx.currentTime + 0.4) {
      const e = events[step];
      if (e.bell) bell(nextTime, e.bell); else tone(e.f!, nextTime, e.len!, !!e.bass);
      step++;
      if (step >= events.length) { step = 0; loopStart += LOOP_BEATS * BEAT; }
      nextTime = loopStart + events[step].t * BEAT;
    }
  }

  const begin = () => {
    if (playing || !wanted || disposed || ctx.state !== "running") return;
    playing = true;
    master.gain.cancelScheduledValues(ctx.currentTime);
    master.gain.setValueAtTime(0.0001, ctx.currentTime);
    master.gain.exponentialRampToValueAtTime(0.09, ctx.currentTime + 1.5);
    step = 0;
    loopStart = ctx.currentTime + 0.1;
    nextTime = loopStart + events[0].t * BEAT;
    schedule();
    timer = setInterval(schedule, 100);
    onChange?.(true);
  };
  const pause = (fadeMs = 400) => {
    wanted = false;
    if (!playing) return;
    playing = false;
    clearInterval(timer);
    onChange?.(false);
    const now = ctx.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setValueAtTime(Math.max(master.gain.value, 0.0001), now);
    master.gain.exponentialRampToValueAtTime(0.0001, now + fadeMs / 1000);
    setTimeout(() => {
      if (!playing && !disposed) ctx.suspend();
    }, fadeMs + 50);
  };
  // If the system stops the sound (a call, another app), the next tap starts it again.
  ctx.addEventListener("statechange", () => {
    if (ctx.state === "running" || !playing) return;
    playing = false;
    clearInterval(timer);
    onChange?.(false);
  });
  return {
    play() {
      wanted = true;
      // Safari opens the sound output in a tap only once something plays in it: a silent sample does.
      const unlock = ctx.createBufferSource();
      unlock.buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
      unlock.connect(ctx.destination);
      unlock.start(0);
      if (ctx.state === "running") begin();
      else ctx.resume().then(begin, () => {});
    },
    pause,
    // playing only while the context really runs: Safari can report a context it never started
    isPlaying: () => playing && ctx.state === "running",
    dispose() {
      pause(500);
      setTimeout(() => {
        disposed = true;
        ctx.close();
      }, 700);
    },
  };
}
