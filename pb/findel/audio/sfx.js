// One-shot sounds. Every entry gets (ctx, noise, out, opts). Names include the sim's event types so the shell can pass them through.
import { tone, burst, midiHz } from './synth.js';

const chime = (ctx, out, midis, step, gain, dur) => midis.forEach((m, i) => {
  const at = ctx.currentTime + i * step;
  tone(ctx, out, { freq: midiHz(m), at, dur, gain });
  tone(ctx, out, { freq: midiHz(m) * 2.76, at, dur: dur * 0.35, gain: gain * 0.18 });   // bell partial
});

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
};
const ALIAS = { landed: 'touchdown', money: 'coin', serviceDone: 'success', parked: 'success', departed: 'success', chain: 'coin',
  late: 'back', eventStart: 'event', eventEnd: 'success', dayEnd: 'gong', click: 'tap' };
// shortcut: a repeated sound inside this window is dropped (20 planes); raise if a sound feels swallowed.
export const MIN_GAP_S = { flap: 0.035, coin: 0.18, success: 0.2, gong: 4, touchdown: 0.5, reverse: 3, event: 1 };

export const sfxName = name => (SFX[name] ? name : ALIAS[name] ?? null);
export const playSfx = (ctx, noise, out, name, opts) => SFX[name](ctx, noise, out, opts);
