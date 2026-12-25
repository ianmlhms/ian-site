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
    const roar = loopNoise(ctx, noise, out, { type: 'lowpass', freq: 400, gain: 0.9 });
    const hiss = loopNoise(ctx, noise, out, { type: 'bandpass', freq: 2400, q: 0.8, gain: 0.05 });
    const whineAmp = gain(ctx, out, 0.02);
    const whine = osc(ctx, whineAmp, 'sine', 900);
    return {
      stoppers: [roar.src, hiss.src, whine],
      update(power) {
        set(ctx, roar.filter.frequency, 260 + 1300 * power * power);
        set(ctx, hiss.amp.gain, 0.03 + 0.14 * power);
        set(ctx, whine.frequency, 700 + 1500 * power);
        set(ctx, whineAmp.gain, 0.012 + 0.018 * power);
      },
    };
  },
  prop(ctx, noise, out) {
    const low = ctx.createBiquadFilter();
    low.type = 'lowpass'; low.frequency.value = 600; low.connect(out);
    const beat = gain(ctx, low, 0.16);
    const a = osc(ctx, beat, 'sawtooth', 70), b = osc(ctx, beat, 'sawtooth', 71.3);
    const depth = gain(ctx, beat.gain, 0.09);
    const lfo = osc(ctx, depth, 'sine', 18);
    const wash = loopNoise(ctx, noise, out, { type: 'lowpass', freq: 500, gain: 0.25 });
    return {
      stoppers: [a, b, lfo, wash.src],
      update(power) {
        const f = 45 + 55 * power;
        set(ctx, a.frequency, f); set(ctx, b.frequency, f * 1.018);
        set(ctx, lfo.frequency, 11 + 16 * power);
        set(ctx, low.frequency, 350 + 700 * power);
      },
    };
  },
  vehicle(ctx, noise, out) {
    const low = ctx.createBiquadFilter();
    low.type = 'lowpass'; low.frequency.value = 320; low.connect(out);
    const body = gain(ctx, low, 0.3);
    const motor = osc(ctx, body, 'triangle', 48), knock = osc(ctx, body, 'square', 24);
    return {
      stoppers: [motor, knock],
      update(power) { set(ctx, motor.frequency, 46 + 46 * power); set(ctx, knock.frequency, 23 + 23 * power); },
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
      set(ctx, amp.gain, 0);
      for (const node of voice.stoppers) node.stop(ctx.currentTime + 0.6);
    },
  };
}
