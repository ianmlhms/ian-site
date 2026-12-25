// Findel audio, all synthesised. { unlock, set, play, engine, ambience, music } plus listener() (where the camera is) and dispose().
// Nothing exists before the first unlock() (iOS needs a tap). The arcade's mute (pb_muted / arcade:mute) always wins.
import { noiseBuffer, loopNoise } from './synth.js';
import { pickEngines, engineKind, STALE_S } from './mix.js';
import { createEngineVoice } from './engines.js';
import { playSfx, sfxName, MIN_GAP_S } from './sfx.js';
import { createMusic } from './music.js';

const MUTED_KEY = 'pb_muted';
const MIX_MS = 100;
const clamp01 = v => Math.max(0, Math.min(1, Number(v) || 0));

export function createAudio(win = window) {
  const AC = win.AudioContext ?? win.webkitAudioContext;
  const engines = new Map(), voices = new Map(), lastPlayed = new Map();
  let ear = { x: 750, y: 120, z: -400 };
  let level = { master: 0.8, sound: true };
  let wantMusic = false, nightLevel = 0;
  let ctx = null, master = null, engineBus = null, sfxBus = null, musicBus = null, noise = null;
  let rain = null, wind = null, music = null, mixTimer = null;
  let arcadeMuted = false;
  try { arcadeMuted = win.localStorage.getItem(MUTED_KEY) === '1'; } catch (error) { console.warn('[findel] audio: storage unavailable', error.message); }

  const bus = (value, out) => { const g = ctx.createGain(); g.gain.value = value; g.connect(out); return g; };
  const audible = () => level.sound && !arcadeMuted && win.document.visibilityState !== 'hidden';

  function apply() {
    if (!ctx) return;
    if (audible()) ctx.resume().catch(error => console.warn('[findel] audio resume', error.message));
    else ctx.suspend().catch(error => console.warn('[findel] audio suspend', error.message));
    master.gain.setTargetAtTime(level.master, ctx.currentTime, 0.05);
    if (music) { if (wantMusic && audible()) music.start(); else music.stop(); }
  }

  function mix() {
    if (ctx.state !== 'running') return;
    const now = ctx.currentTime;
    for (const [id, e] of engines) if (now - e.seen > STALE_S) engines.delete(id);
    const { voices: wanted, duck } = pickEngines(engines, ear);
    const keep = new Set(wanted.map(v => v.id));
    for (const [id, voice] of voices) if (!keep.has(id)) { voice.stop(); voices.delete(id); }
    for (const { id, level: gain, state } of wanted) {
      const kind = engineKind(state.type);
      let voice = voices.get(id);
      if (voice && voice.kind !== kind) { voice.stop(); voice = null; }
      if (!voice) { voice = createEngineVoice(ctx, noise, engineBus, kind); voices.set(id, voice); }
      voice.update(gain * duck * 0.55, state.power);
    }
  }

  function build() {
    ctx = new AC();
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -14; limiter.ratio.value = 8;
    limiter.connect(ctx.destination);
    master = bus(level.master, limiter);
    engineBus = bus(0.68, master);
    sfxBus = bus(0.9, master);
    musicBus = bus(0.68, master);
    noise = noiseBuffer(ctx);
    const air = bus(0.45, master);
    // Warm bandpass rain (never raw highpass static hiss) + low wind rumble
    rain = loopNoise(ctx, noise, air, { type: 'bandpass', freq: 1350, q: 0.65 });
    wind = loopNoise(ctx, noise, air, { type: 'bandpass', freq: 290, q: 0.9 });
    music = createMusic(ctx, musicBus);
    music.setNight(nightLevel);
    mixTimer = win.setInterval(mix, MIX_MS);
  }

  function onMute(event) { arcadeMuted = Boolean(event.detail?.muted); apply(); }
  win.addEventListener('arcade:mute', onMute);
  win.document.addEventListener('visibilitychange', apply);

  return {
    unlock() {
      if (!AC) return false;
      try {
        if (!ctx) {
          build();
          const silent = ctx.createBufferSource();           // iOS opens the output only for a sound started inside the tap
          silent.buffer = ctx.createBuffer(1, 1, 22050); silent.connect(ctx.destination); silent.start();
        }
        apply();
        return true;
      } catch (error) { console.warn('[findel] audio unavailable', error.message); ctx = null; return false; }
    },
    /** set(0.8) or set(false) or set({ master, sound, music }) */
    set(value) {
      const patch = typeof value === 'number' ? { master: value } : typeof value === 'boolean' ? { sound: value } : value ?? {};
      level = { master: 'master' in patch ? clamp01(patch.master) : level.master, sound: 'sound' in patch ? Boolean(patch.sound) : level.sound };
      if ('music' in patch) wantMusic = Boolean(patch.music);
      apply();
    },
    play(name, opts) {
      const key = sfxName(name);
      if (!key || !ctx || ctx.state !== 'running') return;
      const now = ctx.currentTime;
      if (now - (lastPlayed.get(key) ?? -99) < (MIN_GAP_S[key] ?? 0.04)) return;
      lastPlayed.set(key, now);
      playSfx(ctx, noise, sfxBus, key, opts);
    },
    /** Call as often as you like; pass null to stop. Unreported engines stop by themselves after 1.5 s. */
    engine(id, state) {
      if (!state) { engines.delete(id); return; }
      if (!ctx) return;
      const e = engines.get(id) ?? {};                        // reused: this runs every frame
      e.type = state.type; e.power = state.power; e.x = state.x; e.z = state.z; e.seen = ctx.currentTime;
      engines.set(id, e);
    },
    listener(x, z, y = ear.y) { ear.x = x; ear.z = z; ear.y = y; },
    ambience(env) {
      if (!env) return;
      if (typeof env.night === 'number') {
        nightLevel = clamp01(env.night);
        music?.setNight(nightLevel);
      } else if (typeof env.time === 'number') {
        nightLevel = env.time < 5.5 || env.time >= 20.5 ? 1 : 0;
        music?.setNight(nightLevel);
      }
      if (!ctx) return;
      const wet = env.weather === 'storm' ? 1 : env.weather === 'rain' ? 0.65 : 0;
      rain.amp.gain.setTargetAtTime(wet * 0.3, ctx.currentTime, 0.8);
      const blow = clamp01((env.windKt ?? 0) / 35) + (env.weather === 'storm' ? 0.4 : env.weather === 'snow' ? 0.15 : 0);
      wind.amp.gain.setTargetAtTime(0.02 + blow * 0.28, ctx.currentTime, 0.8);
    },
    music(on, opts) {
      wantMusic = Boolean(on);
      if (opts && typeof opts.night === 'number') {
        nightLevel = clamp01(opts.night);
        music?.setNight(nightLevel);
      }
      apply();
    },
    dispose() {
      win.removeEventListener('arcade:mute', onMute);
      win.document.removeEventListener('visibilitychange', apply);
      win.clearInterval(mixTimer); music?.stop(); voices.clear(); engines.clear();
      ctx?.close(); ctx = null;
    },
  };
}
export default createAudio;
