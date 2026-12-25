// One-shot sounds. Every entry gets (ctx, noise, out, opts). Names include the sim's event types so the shell can pass them through.
import { tone, burst, midiHz } from './synth.js';

const chime = (ctx, out, midis, step, gain, dur) => midis.forEach((m, i) => {
  const at = ctx.currentTime + i * step;
  tone(ctx, out, { freq: midiHz(m), at, dur, gain });
  tone(ctx, out, { freq: midiHz(m) * 2.76, at, dur: dur * 0.35, gain: gain * 0.18 });   // bell partial
});

const GATE_SCALE = [72, 74, 76, 79, 81, 84, 86, 88, 91];
const CALLOUT_MIDI = { 100: 81, 50: 79, 30: 76, 20: 74, 10: 72 };

const SFX = {
  tap: (c, n, o) => tone(c, o, { freq: 520, to: 780, dur: 0.07, gain: 0.16, wave: 'triangle' }),
  back: (c, n, o) => tone(c, o, { freq: 560, to: 380, dur: 0.08, gain: 0.13, wave: 'triangle' }),
  flap: (c, n, o) => burst(c, n, o, { dur: 0.03, gain: 0.12, freq: 2600, q: 2, attack: 0.002 }),
  error: (c, n, o) => { tone(c, o, { freq: 210, dur: 0.12, gain: 0.16, wave: 'square' }); tone(c, o, { freq: 170, at: c.currentTime + 0.13, dur: 0.16, gain: 0.14, wave: 'square' }); },
  coin: (c, n, o) => chime(c, o, [88, 93], 0.07, 0.1, 0.25),
  buy: (c, n, o) => { burst(c, n, o, { dur: 0.08, gain: 0.2, freq: 900 }); chime(c, o, [72, 76, 79, 84], 0.08, 0.11, 0.45); },
  success: (c, n, o) => chime(c, o, [76, 83], 0.1, 0.11, 0.4),
  star: (c, n, o, { index = 0 } = {}) => chime(c, o, [76 + index * 4, 88 + index * 4], 0.03, 0.15, 0.7),
  unlock: (c, n, o) => chime(c, o, [72, 79, 84, 88], 0.11, 0.12, 0.8),
  // airport "ding dong ding": the call before an announcement
  gong: (c, n, o) => chime(c, o, [76, 72, 79], 0.42, 0.17, 1.5),
  touchdown: (c, n, o) => {
    burst(c, n, o, { dur: 0.22, gain: 0.3, freq: 2100, to: 900, q: 6 });
    burst(c, n, o, { at: c.currentTime + 0.06, dur: 0.18, gain: 0.2, freq: 2500, to: 1200, q: 7 });
    burst(c, n, o, { dur: 0.35, gain: 0.45, type: 'lowpass', freq: 160 });
  },
  bump: (c, n, o) => { burst(c, n, o, { dur: 0.5, gain: 0.6, type: 'lowpass', freq: 130 }); tone(c, o, { freq: 90, to: 45, dur: 0.3, gain: 0.35 }); },
  reverse: (c, n, o) => burst(c, n, o, { dur: 3.2, gain: 0.35, type: 'lowpass', freq: 1500, to: 300, attack: 0.5 }),
  goAround: (c, n, o) => chime(c, o, [74, 70], 0.18, 0.13, 0.5),
  beep: (c, n, o) => tone(c, o, { freq: 1050, dur: 0.18, gain: 0.07, wave: 'square' }),
  thunder: (c, n, o) => burst(c, n, o, { at: c.currentTime + 0.4, dur: 2.6, gain: 0.55, type: 'lowpass', freq: 420, to: 90, attack: 0.08 }),
  event: (c, n, o) => chime(c, o, [81, 81], 0.16, 0.12, 0.3),
  // landing cockpit & airframe cues
  gear: (c, n, o, { down = true } = {}) => {
    const t = c.currentTime;
    burst(c, n, o, { dur: 0.45, gain: 0.22, type: 'lowpass', freq: down ? 320 : 420, to: down ? 180 : 520, attack: 0.04 });
    tone(c, o, { freq: down ? 150 : 120, to: down ? 108 : 165, dur: 0.36, gain: 0.14, wave: 'triangle', attack: 0.03 });
    burst(c, n, o, { at: t + 0.38, dur: 0.12, gain: 0.3, type: 'lowpass', freq: 240, to: 90, attack: 0.005 });
    tone(c, o, { freq: 110, to: 62, at: t + 0.38, dur: 0.11, gain: 0.18, wave: 'triangle', attack: 0.005 });
  },
  flaps: (c, n, o) => {
    const t = c.currentTime;
    burst(c, n, o, { dur: 0.028, gain: 0.14, freq: 2200, q: 2.5, attack: 0.002 });
    tone(c, o, { freq: 260, to: 330, at: t + 0.03, dur: 0.28, gain: 0.09, wave: 'triangle', attack: 0.03 });
    burst(c, n, o, { at: t + 0.03, dur: 0.3, gain: 0.11, type: 'bandpass', freq: 680, to: 880, q: 1.6, attack: 0.03 });
  },
  gate: (c, n, o, { index = 0 } = {}) => {
    const m = GATE_SCALE[Math.min(GATE_SCALE.length - 1, Math.max(0, Math.floor(index) || 0))];
    chime(c, o, [m, m + 7], 0.045, 0.11, 0.34);
  },
  flare: (c, n, o) => chime(c, o, [77, 84], 0.09, 0.14, 0.42),
  spoilers: (c, n, o) => {
    burst(c, n, o, { dur: 0.06, gain: 0.2, type: 'bandpass', freq: 1400, to: 700, q: 2, attack: 0.004 });
    burst(c, n, o, { at: c.currentTime + 0.03, dur: 0.45, gain: 0.24, type: 'bandpass', freq: 950, to: 420, q: 0.8, attack: 0.04 });
  },
  callout: (c, n, o, { value = 50 } = {}) => {
    const m = CALLOUT_MIDI[value] ?? 84;
    const hz = midiHz(m);
    const ping = (at, gain) => {
      tone(c, o, { freq: hz, at, dur: 0.16, gain, wave: 'sine', attack: 0.006 });
      tone(c, o, { freq: hz * 2, at, dur: 0.065, gain: gain * 0.15, wave: 'sine', attack: 0.004 });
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
