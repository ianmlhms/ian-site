// Building blocks shared by engines, effects, ambience and music.
export function noiseBuffer(ctx, seconds = 2) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  let brown = 0, peak = 0;
  for (let i = 0; i < len; i++) {
    const white = Math.random() * 2 - 1;
    brown = (brown + 0.02 * white) / 1.02;
    const s = white * 0.35 + brown * 2.0;     // warmer than white noise
    data[i] = s;
    const a = Math.abs(s);
    if (a > peak) peak = a;
  }
  // Crossfade loop seam so looping noise never clicks when wrapping
  const seam = Math.min(256, Math.floor(len / 8));
  for (let i = 0; i < seam; i++) {
    const f = i / seam;
    data[len - seam + i] = data[len - seam + i] * (1 - f) + data[i] * f;
  }
  if (peak > 0.92) {
    const scale = 0.92 / peak;
    for (let i = 0; i < len; i++) data[i] *= scale;
  }
  return buf;
}

export function loopNoise(ctx, buffer, out, { type = 'lowpass', freq = 800, q = 0.7, gain = 0 } = {}) {
  const src = ctx.createBufferSource();
  src.buffer = buffer; src.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = type; filter.frequency.value = freq; filter.Q.value = q;
  const amp = ctx.createGain();
  amp.gain.value = 0;
  if (gain > 0) amp.gain.setTargetAtTime(gain, ctx.currentTime, 0.03);
  src.connect(filter); filter.connect(amp); amp.connect(out);
  src.start(0, Math.random() * buffer.duration);
  return { src, filter, amp, stop: (at = ctx.currentTime) => src.stop(at) };
}

/** One enveloped note; nodes free themselves when it ends. */
export function tone(ctx, out, { freq, to, at = ctx.currentTime, dur = 0.2, gain = 0.2, wave = 'sine', attack = 0.008 }) {
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  const att = Math.max(0.004, Math.min(attack, dur * 0.45));
  osc.type = wave;
  osc.frequency.setValueAtTime(freq, at);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, at + dur);
  amp.gain.value = 0;
  amp.gain.setValueAtTime(0.0001, at);
  amp.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), at + att);
  amp.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  if (typeof amp.gain.linearRampToValueAtTime === 'function') amp.gain.linearRampToValueAtTime(0, at + dur + 0.015);
  osc.connect(amp); amp.connect(out);
  osc.start(at); osc.stop(at + dur + 0.025);
}

export function burst(ctx, buffer, out, { at = ctx.currentTime, dur = 0.3, gain = 0.2, type = 'bandpass', freq = 1200, to, q = 1, attack = 0.01 }) {
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = type; filter.Q.value = q;
  filter.frequency.setValueAtTime(freq, at);
  if (to) filter.frequency.exponentialRampToValueAtTime(to, at + dur);
  const amp = ctx.createGain();
  const att = Math.max(0.004, Math.min(attack, dur * 0.45));
  amp.gain.value = 0;
  amp.gain.setValueAtTime(0.0001, at);
  amp.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), at + att);
  amp.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  if (typeof amp.gain.linearRampToValueAtTime === 'function') amp.gain.linearRampToValueAtTime(0, at + dur + 0.015);
  src.connect(filter); filter.connect(amp); amp.connect(out);
  src.start(at, Math.random() * Math.max(0, buffer.duration - dur - 0.1)); src.stop(at + dur + 0.025);
}

export const midiHz = m => 440 * 2 ** ((m - 69) / 12);
