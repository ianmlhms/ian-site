// Continuous engine voices: jet (roar + whine), propeller (beating blades), ground vehicle (small diesel).
import { loopNoise } from './synth.js';

const GLIDE = 0.12;
const set = (ctx, param, value) => param.setTargetAtTime(value, ctx.currentTime, GLIDE);

function osc(ctx, out, type, freq) {
  const o = ctx.createOscillator();
  o.type = type; o.frequency.value = freq; o.connect(out); o.start();
  return o;
}
function gain(ctx, out, value) {
  const g = ctx.createGain();
  g.gain.value = value; g.connect(out);
  return g;
}

const BUILD = {
  jet(ctx, noise, out) {
    const roar = loopNoise(ctx, noise, out, { type: 'lowpass', freq: 380, gain: 0.85 });
    const hiss = loopNoise(ctx, noise, out, { type: 'bandpass', freq: 1450, q: 0.9, gain: 0.04 });
    const whineAmp = gain(ctx, out, 0.01);
    const whine = osc(ctx, whineAmp, 'sine', 640);
    return {
      stoppers: [roar.src, hiss.src, whine],
      update(power) {
        set(ctx, roar.filter.frequency, 240 + 1050 * power * power);
        set(ctx, hiss.amp.gain, 0.02 + 0.09 * power);
        set(ctx, whine.frequency, 520 + 760 * power);
        set(ctx, whineAmp.gain, 0.008 + 0.011 * power);
      },
    };
  },
  prop(ctx, noise, out) {
    const low = ctx.createBiquadFilter();
    low.type = 'lowpass'; low.frequency.value = 540; low.connect(out);
    const beat = gain(ctx, low, 0.15);
    const a = osc(ctx, beat, 'sawtooth', 70), b = osc(ctx, beat, 'sawtooth', 71.3);
    const depth = gain(ctx, beat.gain, 0.08);
    const lfo = osc(ctx, depth, 'sine', 18);
    const wash = loopNoise(ctx, noise, out, { type: 'lowpass', freq: 440, gain: 0.22 });
    return {
      stoppers: [a, b, lfo, wash.src],
      update(power) {
        const f = 45 + 52 * power;
        set(ctx, a.frequency, f); set(ctx, b.frequency, f * 1.018);
        set(ctx, lfo.frequency, 11 + 15 * power);
        set(ctx, low.frequency, 320 + 600 * power);
      },
    };
  },
  vehicle(ctx, noise, out) {
    const low = ctx.createBiquadFilter();
    low.type = 'lowpass'; low.frequency.value = 300; low.connect(out);
    const body = gain(ctx, low, 0.28);
    const motor = osc(ctx, body, 'triangle', 48), knock = osc(ctx, body, 'triangle', 24);
    return {
      stoppers: [motor, knock],
      update(power) { set(ctx, motor.frequency, 46 + 44 * power); set(ctx, knock.frequency, 23 + 22 * power); },
    };
  },
};

export function createEngineVoice(ctx, noise, bus, kind) {
  const amp = gain(ctx, bus, 0);
  const voice = BUILD[kind](ctx, noise, amp);
  return {
    kind,
    update(level, power) { set(ctx, amp.gain, level); voice.update(Math.max(0, Math.min(1, power))); },
    stop() {
      const t = ctx.currentTime;
      amp.gain.setTargetAtTime(0, t, 0.08);
      if (typeof amp.gain.linearRampToValueAtTime === 'function') amp.gain.linearRampToValueAtTime(0, t + 0.55);
      for (const node of voice.stoppers) node.stop(t + 0.6);
    },
  };
}
