// One-shot sounds. Every entry gets (ctx, noise, out, opts). Names include the sim's event types so the shell can pass them through.
import { tone, burst, midiHz } from './synth.js';

const chime = (ctx, out, midis, step, gain, dur) => midis.forEach((m, i) => {
  const at = ctx.currentTime + i * step;
  const hz = midiHz(m);
  tone(ctx, out, { freq: hz, at, dur, gain });
  // Keep bell overtone warm and below harsh shrill frequencies (>3 kHz)
  const partialHz = hz * 2.76 <= 2800 ? hz * 2.76 : hz * 2 <= 2800 ? hz * 2 : 0;
  if (partialHz > 0) tone(ctx, out, { freq: partialHz, at, dur: dur * 0.32, gain: gain * 0.14 });
});

const GATE_SCALE = [67, 69, 71, 74, 76, 79, 81, 83, 84];
const CALLOUT_MIDI = { 100: 81, 50: 79, 30: 76, 20: 74, 10: 72 };

const SFX = {
  tap: (c, n, o) => tone(c, o, { freq: 520, to: 760, dur: 0.075, gain: 0.15, wave: 'triangle' }),
  back: (c, n, o) => tone(c, o, { freq: 540, to: 370, dur: 0.085, gain: 0.13, wave: 'triangle' }),
  flap: (c, n, o) => {
    burst(c, n, o, { dur: 0.04, gain: 0.28, freq: 1450, to: 900, q: 1.4, attack: 0.004 });
    tone(c, o, { freq: 240, to: 140, dur: 0.035, gain: 0.08, wave: 'triangle', attack: 0.004 });
  },
  error: (c, n, o) => {
    tone(c, o, { freq: 220, dur: 0.12, gain: 0.16, wave: 'triangle', attack: 0.006 });
    tone(c, o, { freq: 165, at: c.currentTime + 0.13, dur: 0.17, gain: 0.15, wave: 'triangle', attack: 0.006 });
  },
  coin: (c, n, o) => chime(c, o, [81, 86], 0.07, 0.11, 0.26),
  buy: (c, n, o) => { burst(c, n, o, { dur: 0.08, gain: 0.18, freq: 850 }); chime(c, o, [72, 76, 79, 84], 0.08, 0.11, 0.45); },
  success: (c, n, o) => chime(c, o, [74, 81], 0.1, 0.11, 0.4),
  star: (c, n, o, { index = 0 } = {}) => {
    const base = 72 + Math.min(2, Math.max(0, index)) * 3;
    chime(c, o, [base, base + 7], 0.035, 0.13, 0.65);
  },
  unlock: (c, n, o) => chime(c, o, [72, 76, 79, 84], 0.11, 0.12, 0.78),
  // airport "ding dong ding": the call before an announcement
  gong: (c, n, o) => chime(c, o, [76, 72, 79], 0.42, 0.15, 1.45),
  touchdown: (c, n, o) => {
    burst(c, n, o, { dur: 0.22, gain: 0.26, freq: 1750, to: 850, q: 4 });
    burst(c, n, o, { at: c.currentTime + 0.06, dur: 0.18, gain: 0.18, freq: 1950, to: 1000, q: 4.5 });
    burst(c, n, o, { dur: 0.35, gain: 0.42, type: 'lowpass', freq: 170 });
  },
  bump: (c, n, o) => {
    burst(c, n, o, { dur: 0.45, gain: 0.38, type: 'lowpass', freq: 140 });
    tone(c, o, { freq: 92, to: 48, dur: 0.28, gain: 0.22 });
  },
  reverse: (c, n, o) => burst(c, n, o, { dur: 3.0, gain: 0.3, type: 'lowpass', freq: 1200, to: 280, attack: 0.45 }),
  goAround: (c, n, o) => chime(c, o, [74, 70], 0.18, 0.12, 0.5),
  beep: (c, n, o) => tone(c, o, { freq: 880, dur: 0.16, gain: 0.09, wave: 'sine', attack: 0.008 }),
  thunder: (c, n, o) => burst(c, n, o, { at: c.currentTime + 0.4, dur: 2.5, gain: 0.42, type: 'lowpass', freq: 380, to: 85, attack: 0.08 }),
  event: (c, n, o) => chime(c, o, [79, 79], 0.16, 0.12, 0.3),
  // landing cockpit & airframe cues
  gear: (c, n, o, { down = true } = {}) => {
    const t = c.currentTime;
    burst(c, n, o, { dur: 0.45, gain: 0.22, type: 'lowpass', freq: down ? 320 : 420, to: down ? 180 : 520, attack: 0.04 });
    tone(c, o, { freq: down ? 150 : 120, to: down ? 108 : 165, dur: 0.36, gain: 0.14, wave: 'triangle', attack: 0.03 });
    burst(c, n, o, { at: t + 0.38, dur: 0.12, gain: 0.28, type: 'lowpass', freq: 240, to: 90, attack: 0.006 });
    tone(c, o, { freq: 110, to: 62, at: t + 0.38, dur: 0.11, gain: 0.17, wave: 'triangle', attack: 0.006 });
  },
  flaps: (c, n, o) => {
    const t = c.currentTime;
    burst(c, n, o, { dur: 0.032, gain: 0.16, freq: 1650, to: 1100, q: 2.0, attack: 0.004 });
    tone(c, o, { freq: 260, to: 330, at: t + 0.03, dur: 0.28, gain: 0.11, wave: 'triangle', attack: 0.03 });
    burst(c, n, o, { at: t + 0.03, dur: 0.3, gain: 0.14, type: 'bandpass', freq: 640, to: 840, q: 1.5, attack: 0.03 });
  },
  gate: (c, n, o, { index = 0 } = {}) => {
    const m = GATE_SCALE[Math.min(GATE_SCALE.length - 1, Math.max(0, Math.floor(index) || 0))];
    chime(c, o, [m, m + 5], 0.045, 0.11, 0.34);
  },
  flare: (c, n, o) => chime(c, o, [77, 84], 0.09, 0.13, 0.42),
  spoilers: (c, n, o) => {
    burst(c, n, o, { dur: 0.07, gain: 0.28, type: 'bandpass', freq: 1050, to: 520, q: 1.5, attack: 0.006 });
    burst(c, n, o, { at: c.currentTime + 0.03, dur: 0.45, gain: 0.34, type: 'lowpass', freq: 920, to: 360, attack: 0.04 });
  },
  callout: (c, n, o, { value = 50 } = {}) => {
    const m = CALLOUT_MIDI[value] ?? 81;
    const hz = midiHz(m);
    const ping = (at, gain) => {
      tone(c, o, { freq: hz, at, dur: 0.17, gain, wave: 'sine', attack: 0.007 });
      if (hz * 2 <= 2400) tone(c, o, { freq: hz * 2, at, dur: 0.065, gain: gain * 0.12, wave: 'sine', attack: 0.006 });
    };
    ping(c.currentTime, 0.13);
    if (value === 10) ping(c.currentTime + 0.09, 0.1);
  },
};
const ALIAS = { landed: 'touchdown', money: 'coin', serviceDone: 'success', parked: 'success', departed: 'success', chain: 'coin',
  late: 'back', eventStart: 'event', eventEnd: 'success', dayEnd: 'gong', click: 'tap' };
// shortcut: a repeated sound inside this window is dropped (20 planes); raise if a sound feels swallowed.
export const MIN_GAP_S = { flap: 0.035, coin: 0.18, success: 0.2, gong: 4, touchdown: 0.5, reverse: 3, event: 1,
  gear: 0.25, flaps: 0.12, gate: 0.12, flare: 0.8, spoilers: 0.5, callout: 0.06 };

export const sfxName = name => (SFX[name] ? name : ALIAS[name] ?? null);
export const playSfx = (ctx, noise, out, name, opts) => SFX[name](ctx, noise, out, opts ?? undefined);
