// Building blocks shared by engines, effects, ambience and music.
export function noiseBuffer(ctx, seconds = 2) {
  const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
  const data = buf.getChannelData(0);
  let brown = 0;
  for (let i = 0; i < data.length; i++) {
    const white = Math.random() * 2 - 1;
    brown = (brown + 0.02 * white) / 1.02;
    data[i] = white * 0.35 + brown * 2.2;     // warmer than white noise
  }
  return buf;
}

export function loopNoise(ctx, buffer, out, { type = 'lowpass', freq = 800, q = 0.7, gain = 0 } = {}) {
  const src = ctx.createBufferSource();
  src.buffer = buffer; src.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = type; filter.frequency.value = freq; filter.Q.value = q;
  const amp = ctx.createGain();
  amp.gain.value = gain;
  src.connect(filter); filter.connect(amp); amp.connect(out);
  src.start(0, Math.random() * buffer.duration);
  return { src, filter, amp, stop: (at = ctx.currentTime) => src.stop(at) };
}

/** One enveloped note; nodes free themselves when it ends. */
export function tone(ctx, out, { freq, to, at = ctx.currentTime, dur = 0.2, gain = 0.2, wave = 'sine', attack = 0.008 }) {
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  osc.type = wave;
  osc.frequency.setValueAtTime(freq, at);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, at + dur);
  amp.gain.setValueAtTime(0.0001, at);
  amp.gain.exponentialRampToValueAtTime(gain, at + attack);
  amp.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  osc.connect(amp); amp.connect(out);
  osc.start(at); osc.stop(at + dur + 0.02);
}

export function burst(ctx, buffer, out, { at = ctx.currentTime, dur = 0.3, gain = 0.2, type = 'bandpass', freq = 1200, to, q = 1, attack = 0.01 }) {
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = type; filter.Q.value = q;
  filter.frequency.setValueAtTime(freq, at);
  if (to) filter.frequency.exponentialRampToValueAtTime(to, at + dur);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, at);
  amp.gain.exponentialRampToValueAtTime(gain, at + attack);
  amp.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  src.connect(filter); filter.connect(amp); amp.connect(out);
  src.start(at, Math.random() * Math.max(0, buffer.duration - dur - 0.1)); src.stop(at + dur + 0.02);
}

export const midiHz = m => 440 * 2 ** ((m - 69) / 12);
