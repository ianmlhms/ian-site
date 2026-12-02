/* Sound, all made in WebAudio at run time (no files): the sea, the rumble of the breaking wave, wind and board hiss with speed, spray
 * on carves, splashes, the muffled world under water, little chimes for points. Honours the arcade's mute (localStorage pb_muted,
 * the arcade:mute event, Arcade.onMute). */

export function createAudio() {
  const AC = window.AudioContext || window.webkitAudioContext;
  let ctx = null, master = null, under = null, muted = readMuted(), started = false;
  const layers = {};
  let noiseBuf = null;

  function readMuted() { try { return localStorage.getItem('pb_muted') === '1'; } catch (error) { return false; } }

  function noise(seconds = 2, brown = false) {
    const n = Math.floor(ctx.sampleRate * seconds), buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < n; i++) {
      const w = Math.random() * 2 - 1;
      if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w;
    }
    return buf;
  }
  function loop(buf, filterType, freq, q = 0.7) {
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
    const f = ctx.createBiquadFilter(); f.type = filterType; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); g.gain.value = 0;
    src.connect(f); f.connect(g); g.connect(under);
    src.start();
    return { src, f, g };
  }

  function start() {
    if (started || !AC) return;
    try {
      ctx = new AC();
      master = ctx.createGain(); master.gain.value = muted ? 0 : 0.9;
      under = ctx.createBiquadFilter(); under.type = 'lowpass'; under.frequency.value = 18000;
      under.connect(master); master.connect(ctx.destination);
      noiseBuf = noise(2.5);
      const brown = noise(4, true);
      layers.sea = loop(brown, 'lowpass', 500);
      layers.hiss = loop(noiseBuf, 'highpass', 3500);
      layers.rumble = loop(brown, 'lowpass', 220, 1.2);
      layers.wind = loop(noiseBuf, 'bandpass', 900, 0.8);
      layers.board = loop(noiseBuf, 'bandpass', 2200, 1.5);
      started = true;
    } catch (error) { console.warn('[surf] audio unavailable', error); }
  }
  const unlock = () => { start(); if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {}); };
  ['pointerdown', 'keydown', 'touchend', 'click'].forEach((e) => window.addEventListener(e, unlock, { capture: true }));
  document.addEventListener('visibilitychange', () => { if (!ctx) return; if (document.hidden) ctx.suspend().catch(() => {}); else ctx.resume().catch(() => {}); });

  function setMuted(v) {
    muted = !!v;
    if (master) master.gain.setTargetAtTime(muted ? 0 : 0.9, ctx.currentTime, 0.03);
  }
  window.addEventListener('arcade:mute', (e) => setMuted(e.detail && e.detail.muted));
  if (window.Arcade && window.Arcade.onMute) window.Arcade.onMute((m) => setMuted(m));

  function shot(type, freq, dur, gain, { q = 1, sweep = 0 } = {}) {
    if (!started || muted) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource(); src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (sweep) f.frequency.exponentialRampToValueAtTime(Math.max(60, freq * sweep), t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(under);
    src.start(t, Math.random() * 1.5); src.stop(t + dur + 0.05);
  }
  function tone(freq, dur, gain, delay = 0) {
    if (!started || muted) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = freq;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
  }

  const set = (layer, v, tc = 0.12) => { if (layers[layer]) layers[layer].g.gain.setTargetAtTime(v, ctx.currentTime, tc); };
  return {
    start, setMuted,
    isMuted: () => muted,
    /** Every frame: speed m/s, riding / air flags, how close the breaking lip is (0..1), under water. */
    update({ speed = 0, riding = false, air = false, breakNear = 0, underwater = false, whitewater = 0 }) {
      if (!started) return;
      set('sea', 0.16);
      set('hiss', 0.05 + whitewater * 0.08);
      set('rumble', 0.08 + breakNear * 0.55);
      set('wind', (riding || air ? Math.min(0.32, speed * 0.02) : 0.02) + (air ? 0.08 : 0));
      if (layers.wind) layers.wind.f.frequency.setTargetAtTime(500 + speed * 70, ctx.currentTime, 0.2);
      set('board', riding ? Math.min(0.18, speed * 0.012) : 0, 0.06);
      under.frequency.setTargetAtTime(underwater ? 420 : 18000, ctx.currentTime, 0.08);
    },
    splash(k = 1) { shot('bandpass', 1300, 0.35 + k * 0.2, 0.25 * k, { q: 0.6, sweep: 0.5 }); },
    carve(k = 1) { shot('highpass', 2400, 0.25 + 0.2 * k, 0.12 + 0.12 * k, { sweep: 0.6 }); },
    paddle() { shot('bandpass', 900, 0.18, 0.07, { q: 1.5 }); },
    wipe() { shot('lowpass', 500, 1.1, 0.5, { sweep: 0.3 }); shot('bandpass', 1200, 0.6, 0.3, { q: 0.5 }); },
    duck() { shot('lowpass', 700, 0.7, 0.25, { sweep: 0.5 }); },
    chime(level = 1) { tone(660, 0.18, 0.08); tone(990 + level * 60, 0.25, 0.07, 0.08); },
    bank() { tone(523, 0.2, 0.08); tone(784, 0.2, 0.08, 0.09); tone(1046, 0.32, 0.08, 0.18); },
    click() { tone(880, 0.06, 0.05); },
  };
}
