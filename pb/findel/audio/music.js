// A quiet loop in the style of a departure lounge: warm pads, a soft bass and a sparse marimba melody, 16 bars, then again with another
// melody. Notes are scheduled slightly ahead on the audio clock, so it does not stutter when the game is busy.
import { tone, midiHz } from './synth.js';

const BPM = 76;
const BEAT = 60 / BPM;
const AHEAD_S = 0.6;
// Fmaj7  Am7  Bbmaj7  C6 | Dm7  G7sus  Fmaj7  C
const CHORDS = [[53, 57, 60, 64], [57, 60, 64, 67], [58, 62, 65, 69], [60, 64, 67, 69], [50, 57, 60, 65], [55, 60, 62, 65], [53, 57, 60, 64], [48, 55, 60, 64]];
const SCALE = [72, 74, 76, 79, 81, 84, 86];
const PATTERNS = [[0, 1.5, 2.5], [0.5, 1, 3], [0, 2, 2.5, 3.5], [1, 2.5]];

function seeded(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; const t = Math.imul(a ^ (a >>> 15), 1 | a); return (((t ^ (t >>> 14)) >>> 0) % 1000) / 1000; };
}

export function createMusic(ctx, out) {
  const soft = ctx.createBiquadFilter();
  soft.type = 'lowpass'; soft.frequency.value = 2600;
  const echo = ctx.createDelay(1.5), feedback = ctx.createGain(), wet = ctx.createGain();
  echo.delayTime.value = BEAT * 0.75; feedback.gain.value = 0.32; wet.gain.value = 0.35;
  soft.connect(out); soft.connect(echo); echo.connect(feedback); feedback.connect(echo); echo.connect(wet); wet.connect(out);

  let timer = null, next = 0, bar = 0, rnd = seeded(7), step = 3;

  function schedule(at) {
    const chord = CHORDS[bar % CHORDS.length];
    for (const note of chord) tone(ctx, soft, { freq: midiHz(note), at, dur: BEAT * 4.6, gain: 0.028, wave: 'triangle', attack: BEAT * 1.4 });
    tone(ctx, soft, { freq: midiHz(chord[0] - 12), at, dur: BEAT * 2.4, gain: 0.07, attack: 0.04 });
    tone(ctx, soft, { freq: midiHz(chord[0] - 5), at: at + BEAT * 2.5, dur: BEAT * 1.4, gain: 0.045, attack: 0.04 });
    if (bar % 8 >= 6 && rnd() < 0.5) return;                                  // room to breathe
    for (const beat of PATTERNS[Math.floor(rnd() * PATTERNS.length)]) {
      step = Math.max(0, Math.min(SCALE.length - 1, step + Math.floor(rnd() * 5) - 2));
      const hz = midiHz(SCALE[step]);
      tone(ctx, soft, { freq: hz, at: at + beat * BEAT, dur: BEAT * 1.6, gain: 0.05, attack: 0.012 });
      tone(ctx, soft, { freq: hz * 4, at: at + beat * BEAT, dur: BEAT * 0.25, gain: 0.006, attack: 0.004 });
    }
  }

  function tick() {
    while (next < ctx.currentTime + AHEAD_S) {
      schedule(Math.max(next, ctx.currentTime));
      next = Math.max(next, ctx.currentTime) + BEAT * 4;
      bar += 1;
    }
  }

  return {
    start() { if (timer !== null) return; next = ctx.currentTime + 0.1; tick(); timer = setInterval(tick, 200); },
    stop() { clearInterval(timer); timer = null; },
  };
}
