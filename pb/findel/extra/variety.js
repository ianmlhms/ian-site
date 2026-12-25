/* The hand jobs inside a day: one small difference per job, taken from the day, named in two or three words. None on day 1. */
const BIG = new Set(['wide', 'freighter', 'jumbo']);
export const CAPTAIN_S = Object.freeze({ marshal: 16, push: 26, takeoff: 22, fuel: 18 });   // done faster than this: one star more

export function careerDay() {
  try { return Number(JSON.parse(globalThis.localStorage?.getItem('findel_save_v1') || 'null')?.c?.day) || 1; } catch { return 1; }
}

/** 'wind' | 'wet' | 'dusk' | 'captain' | 'big' | null */
export function pickVariety({ job, type, env = null, seed = 1, day = careerDay() }) {
  if (day < 2) return null;
  const list = job === 'fuel' ? [] : ['wind'];
  if ((env?.wet ?? 0) > 0.35) list.push('wet');
  if ((env?.night ?? 0) > 0.3) list.push('dusk');
  if (BIG.has(type)) list.push('big');
  if (job !== 'fly') list.push('captain');
  return list[Math.abs((seed | 0) + day) % list.length];
}

/** Captain's time bonus on a finished job. */
export const bonus = (result, job, variety, seconds) => (variety === 'captain' && result.stars > 0 && seconds <= CAPTAIN_S[job]
  ? { ...result, stars: Math.min(3, result.stars + 1) } : result);

/** The words, small at the top left of the middle, gone after a few seconds. */
export function announce(host, text) {
  if (!host || !text || typeof document === 'undefined') return () => {};
  const el = document.createElement('div');
  el.className = 'fx-variety';
  el.textContent = text;
  el.style.cssText = 'position:absolute;left:50%;top:calc(132px + env(safe-area-inset-top,0px));transform:translateX(-50%);z-index:6;pointer-events:none;white-space:nowrap;background:#17181c;color:#ffcb05;font:700 17px/1.2 system-ui,sans-serif;padding:8px 14px;border-radius:999px';
  host.appendChild(el);
  const timer = setTimeout(() => el.remove(), 5000);
  return () => { clearTimeout(timer); el.remove(); };
}
