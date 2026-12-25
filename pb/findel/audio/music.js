// Calm departure-lounge music: 32 bars across four 8-bar sections (A warm lounge, B sunlit lift, C open bridge, D gentle return)
// plus a velvety night variant driven by env.night. Scheduled ahead on the audio clock with few short oscillators per bar.
import { tone, midiHz } from './synth.js';

const BPM = 70;
const BEAT = 60 / BPM;
const AHEAD_S = 0.65;
export const LOOP_BARS = 32;

// Four 8-bar sections in F major / D minor (MIDI note numbers, warm 7th/9th voicings).
const DAY_CHORDS = [
  // A: Warm Departure
  [53, 57, 60, 64], [50, 57, 60, 64], [46, 53, 57, 62], [48, 55, 60, 64],
  [57, 60, 64, 67], [50, 57, 60, 65], [55, 58, 62, 65], [48, 55, 58, 62],
  // B: Above the Clouds
  [58, 62, 65, 69], [60, 64, 67, 69], [57, 60, 64, 67], [50, 57, 60, 64],
  [55, 58, 62, 65], [57, 60, 64, 67], [58, 62, 65, 69], [55, 58, 62, 65],
  // C: Golden Hour (spacious bridge)
  [50, 57, 60, 64], [52, 57, 60, 64], [53, 58, 62, 65], [53, 57, 60, 64],
  [55, 58, 62, 65], [50, 57, 60, 65], [51, 55, 58, 62], [48, 55, 58, 62],
  // D: Homeward Approach
  [53, 57, 60, 64], [52, 55, 60, 64], [50, 57, 60, 65], [53, 58, 62, 65],
  [55, 58, 62, 65], [53, 55, 58, 62], [53, 57, 60, 64], [53, 57, 60, 64],
];

// Night voicings: softer, more nocturne D-minor / suspended warmth.
const NIGHT_CHORDS = [
  [50, 57, 60, 64], [53, 57, 60, 64], [55, 58, 62, 65], [52, 57, 60, 64],
  [50, 57, 60, 65], [53, 58, 62, 65], [55, 58, 62, 64], [50, 57, 60, 64],
  [53, 58, 62, 65], [52, 57, 60, 64], [50, 57, 60, 64], [55, 58, 62, 65],
  [53, 57, 60, 64], [50, 57, 60, 65], [53, 58, 62, 65], [52, 57, 60, 64],
  [50, 57, 60, 64], [55, 58, 62, 65], [51, 55, 58, 62], [53, 57, 60, 64],
  [50, 57, 60, 65], [52, 57, 60, 64], [55, 58, 62, 65], [50, 57, 60, 64],
  [53, 57, 60, 64], [50, 57, 60, 64], [53, 58, 62, 65], [55, 58, 62, 65],
  [52, 57, 60, 64], [50, 57, 60, 65], [53, 57, 60, 64], [53, 57, 60, 64],
];

// Composed sparse phrases: array of [beatOffset, midiNote] per bar within an 8-bar section; empty bars leave room to breathe.
const MELODY = [
  // A: gentle welcoming motif
  [[0, 72], [1.5, 76], [3, 74]], [[0.5, 72], [2.5, 69]], [[0, 74], [2, 72]], [[1, 76]],
  [[0, 79], [1.5, 76], [3, 74]], [[0.5, 72], [2, 74]], [[0, 77], [2.5, 74]], [],
  // B: floating lift
  [[0, 77], [1.5, 81], [3, 79]], [[0.5, 76], [2.5, 79]], [[0, 81], [2, 79], [3, 76]], [[1, 74]],
  [[0, 74], [1.5, 77], [3, 76]], [[0.5, 79], [2.5, 81]], [[0, 77], [2, 79]], [],
  // C: golden hour (very open)
  [[0.5, 76], [2.5, 74]], [[1, 72]], [[0, 74], [2.5, 77]], [],
  [[0.5, 79], [2.5, 77]], [[1, 74]], [[0, 75], [2, 74]], [],
  // D: soft return home
  [[0, 72], [1.5, 76], [3, 79]], [[0.5, 76], [2.5, 74]], [[0, 72], [2, 69]], [[1.5, 74]],
  [[0, 77], [2, 74]], [[0.5, 76], [2.5, 72]], [[0, 72]], [],
];

const NIGHT_MELODY = [
  [[0.5, 74], [2.5, 72]], [[1, 69]], [[0.5, 74]], [],
  [[0, 72], [2.5, 69]], [[1.5, 74]], [[0.5, 76], [3, 72]], [],
  [[0.5, 77], [2.5, 74]], [[1.5, 72]], [[0.5, 76]], [],
  [[0, 74], [2.5, 72]], [[1, 69]], [[0.5, 74]], [],
  [[1, 76]], [[0.5, 74], [2.5, 72]], [[1, 70]], [],
  [[0.5, 74], [2.5, 72]], [[1.5, 69]], [[0.5, 74]], [],
  [[0.5, 72], [2.5, 76]], [[1.5, 74]], [[0.5, 72]], [],
  [[1, 69]], [[0.5, 72]], [], [],
];

function seeded(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; const t = Math.imul(a ^ (a >>> 15), 1 | a); return (((t ^ (t >>> 14)) >>> 0) % 1000) / 1000; };
}

const bassMidi = root => (root - 12 < 36 ? root : root - 12);
const PENTA = [69, 72, 74, 76, 77, 79, 81, 84];
function varyMidi(midi, dir) {
  const idx = PENTA.indexOf(midi);
  if (idx < 0) return midi;
  const next = Math.max(0, Math.min(PENTA.length - 1, idx + dir));
  return PENTA[next];
}

export function createMusic(ctx, out) {
  const soft = ctx.createBiquadFilter();
  soft.type = 'lowpass'; soft.frequency.value = 2400;
  const echo = ctx.createDelay(1.5), feedback = ctx.createGain(), wet = ctx.createGain();
  echo.delayTime.value = BEAT * 0.75; feedback.gain.value = 0.30; wet.gain.value = 0.30;
  soft.connect(out); soft.connect(echo); echo.connect(feedback); feedback.connect(echo); echo.connect(wet); wet.connect(out);

  let timer = null, next = 0, bar = 0, night = 0;
  const rnd = seeded(19);

  function applyTone() {
    const t = ctx.currentTime;
    soft.frequency.setTargetAtTime(2400 - night * 1250, t, 1.2);
    wet.gain.setTargetAtTime(0.30 + night * 0.14, t, 1.2);
    feedback.gain.setTargetAtTime(0.30 + night * 0.10, t, 1.2);
  }

  function scheduleBar(at, index) {
    const pos = index % LOOP_BARS;
    const cycle = Math.floor(index / LOOP_BARS);
    const section = Math.floor(pos / 8);               // 0:A, 1:B, 2:C, 3:D
    const isNight = night >= 0.5;
    const chord = (isNight ? NIGHT_CHORDS : DAY_CHORDS)[pos];
    const padWave = isNight || section === 2 ? 'sine' : 'triangle';
    const padGain = isNight ? 0.022 : section === 2 ? 0.024 : 0.026;

    // Warm sustained pad
    for (const note of chord) {
      tone(ctx, soft, { freq: midiHz(note), at, dur: BEAT * 4.5, gain: padGain, wave: padWave, attack: BEAT * 1.5 });
    }

    // Soft bass: breathing root (+ gentle fifth pulse in daytime A/B/D)
    const root = bassMidi(chord[0]);
    tone(ctx, soft, { freq: midiHz(root), at, dur: BEAT * (isNight || section === 2 ? 3.8 : 2.3), gain: isNight ? 0.055 : 0.068, wave: 'sine', attack: 0.06 });
    if (!isNight && section !== 2 && pos % 8 !== 7) {
      tone(ctx, soft, { freq: midiHz(root + 7), at: at + BEAT * 2.5, dur: BEAT * 1.3, gain: 0.036, wave: 'sine', attack: 0.05 });
    }

    // Gentle sunlit shimmer arpeggio in Section B (daytime) or delicate starlight bell at night
    if (!isNight && section === 1 && pos % 8 < 7) {
      const arp = [chord[1] + 12, chord[2] + 12, chord[3] + 12];
      tone(ctx, soft, { freq: midiHz(arp[pos % 3]), at: at + BEAT * 1.0, dur: BEAT * 1.4, gain: 0.017, wave: 'sine', attack: 0.02 });
      tone(ctx, soft, { freq: midiHz(arp[(pos + 1) % 3]), at: at + BEAT * 3.0, dur: BEAT * 1.2, gain: 0.015, wave: 'sine', attack: 0.02 });
    } else if (isNight && pos % 4 === 2) {
      const star = chord[chord.length - 1] + 12;
      tone(ctx, soft, { freq: midiHz(star), at: at + BEAT * 3.0, dur: BEAT * 2.2, gain: 0.016, wave: 'sine', attack: 0.03 });
    }

    // Composed phrase with gentle deterministic cycle variation (strictly in-key)
    const phrase = (isNight ? NIGHT_MELODY : MELODY)[pos];
    for (let i = 0; i < phrase.length; i++) {
      const [beat, baseMidi] = phrase[i];
      // Subtle variation on alternate cycles so long sessions never feel stiff
      const note = cycle > 0 && i === phrase.length - 1 && rnd() < 0.25 ? varyMidi(baseMidi, rnd() < 0.5 ? -1 : 1) : baseMidi;
      const lift = !isNight && cycle % 2 === 1 && section === 1 && i === 0 && note <= 74 ? 12 : 0;
      const hz = midiHz(note + lift);
      const tNote = at + beat * BEAT;
      tone(ctx, soft, { freq: hz, at: tNote, dur: BEAT * (isNight ? 2.1 : 1.65), gain: isNight ? 0.036 : 0.044, wave: 'sine', attack: isNight ? 0.025 : 0.016 });
      if (!isNight && hz * 3 <= 2400) {
        tone(ctx, soft, { freq: hz * 3, at: tNote, dur: BEAT * 0.28, gain: 0.004, wave: 'sine', attack: 0.008 });
      }
    }
  }

  function tick() {
    if (next < ctx.currentTime - 0.1) next = ctx.currentTime + 0.05;   // never stack missed bars after a stall
    while (next < ctx.currentTime + AHEAD_S) {
      const at = Math.max(next, ctx.currentTime);
      scheduleBar(at, bar);
      next = at + BEAT * 4;
      bar += 1;
    }
  }

  return {
    start() { if (timer !== null) return; applyTone(); next = ctx.currentTime + 0.1; tick(); timer = setInterval(tick, 200); },
    stop() { clearInterval(timer); timer = null; },
    tick,
    setNight(value) {
      const clamped = Math.max(0, Math.min(1, Number(value) || 0));
      if (Math.abs(clamped - night) < 0.02) return;
      night = clamped;
      applyTone();
    },
    get night() { return night; },
    get bar() { return bar; },
  };
}
