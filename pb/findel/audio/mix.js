// Pure helpers (no WebAudio): distance gain and which of the many engines get a real voice.
export const MAX_ENGINES = 6;
export const STALE_S = 1.5;               // an engine that is no longer reported falls silent by itself
const KIND_LEVEL = { jet: 1, prop: 0.8, vehicle: 0.22 };

export const engineKind = type => (type === 'prop' || type === 'jet' || type === 'vehicle' ? type : 'jet');

export function engineGain({ type, power = 0, x = 0, z = 0 }, ear) {
  const y = ear.y ?? 0;
  const d = Math.hypot(x - ear.x, z - ear.z, y);
  const ref = type === 'vehicle' ? 25 : 85;
  const reach = type === 'vehicle' ? 240 : 2200;
  if (d >= reach) return 0;
  const p = Math.max(0, Math.min(1, power));
  const dist = (ref / (ref + Math.max(0, d - ref))) ** 1.65;
  // Far/high overview hush: keep engines soft in the wide airport view so music & chimes breathe
  const high = y > 180 ? 1 / (1 + ((y - 180) / 280) ** 1.5) : 1;
  return KIND_LEVEL[engineKind(type)] * (0.25 + 0.75 * p) * dist * high * (1 - (d / reach) ** 3);
}

/** Loudest `max` engines, plus how much to turn all of them down so that 20 planes do not add up to noise. */
export function pickEngines(engines, ear, max = MAX_ENGINES) {
  const voices = [];
  for (const [id, e] of engines) {
    const level = engineGain(e, ear);
    if (level > 0.008) voices.push({ id, level, state: e });
  }
  voices.sort((a, b) => b.level - a.level);
  voices.length = Math.min(voices.length, max);
  const sum = voices.reduce((s, v) => s + v.level, 0);
  return { voices, duck: sum > 1.2 ? 1.2 / sum : 1 };
}
