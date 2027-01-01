/* Three short tones: a gate, the finish, a medal. The engine and the tyres come from lux-roam/sound.js. */
const NOTES = { gate: [[660, 0]], good: [[660, 0], [880, 0.07]], finish: [[523, 0], [659, 0.11], [784, 0.22]], medal: [[523, 0], [659, 0.1], [784, 0.2], [1047, 0.32]], fall: [[220, 0], [165, 0.1]] };
export function createChime() {
  const Ctx = window.AudioContext || window.webkitAudioContext; let ctx = null, muted = false;
  const wake = () => { try { ctx = ctx || (Ctx ? new Ctx() : null); if (ctx && ctx.state === 'suspended') ctx.resume().catch((e) => console.warn('[dagesstreck] sound', e)); } catch (error) { console.warn('[dagesstreck] no sound', error); } };
  for (const g of ['pointerdown', 'touchend', 'keydown']) window.addEventListener(g, wake, true);
  return {
    mute(v) { muted = v; },
    play(name) {
      if (!ctx || muted || ctx.state !== 'running') return;
      for (const [hz, at] of NOTES[name]) { const o = ctx.createOscillator(), g = ctx.createGain(), s = ctx.currentTime + at; o.type = 'triangle'; o.frequency.value = hz; g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(0.14, s + 0.012); g.gain.exponentialRampToValueAtTime(0.001, s + 0.32); o.connect(g).connect(ctx.destination); o.start(s); o.stop(s + 0.34); }
    },
  };
}
