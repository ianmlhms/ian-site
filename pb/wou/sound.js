/* Wou ass dat? sounds: a few short, soft WebAudio blips (no files). Follows the arcade mute (Arcade.onMute). */
let ctx = null;
let muted = false;

function ac() {
  if (muted) return null;
  try {
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  } catch { return null; }
}

function tone(freq, start, dur, { type = 'sine', gain = 0.08, slide = 0 } = {}) {
  const a = ac();
  if (!a) return;
  const t = a.currentTime + start;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(freq * slide, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

export const sound = {
  setMuted(v) { muted = !!v; },
  pin() { tone(520, 0, 0.09, { type: 'triangle', gain: 0.07, slide: 0.6 }); },
  step() { tone(180, 0, 0.07, { type: 'sine', gain: 0.05, slide: 0.7 }); },
  tick() { tone(1250, 0, 0.025, { type: 'square', gain: 0.012 }); },
  result(score) {
    const good = score >= 4000, ok = score >= 2000;
    const base = good ? 523 : ok ? 440 : 330;
    tone(base, 0, 0.16, { type: 'triangle', gain: 0.07 });
    tone(base * (good ? 1.26 : 1.19), 0.1, 0.18, { type: 'triangle', gain: 0.06 });
    if (good) tone(base * 1.5, 0.2, 0.28, { type: 'triangle', gain: 0.06 });
  },
  final() {
    [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.09, 0.22, { type: 'triangle', gain: 0.055 }));
  },
  warn() { tone(880, 0, 0.06, { type: 'square', gain: 0.02 }); },
};
