/* Pure adaptive quality scaler for real iPads: measures frame time only during active play (ignoring warmup,
 * hidden tabs, loading and pauses), steps down smoothly in small increments (pixel ratio, shadow size & refresh
 * rate, puddle reflections, crowd, effects), recovers at most once and slowly, and never overrides an explicit
 * player quality setting. No DOM, no THREE, no Math.random, zero per-frame allocations. */

export const BASE_RATIO = Object.freeze({ low: 1, medium: 1.5, high: 2 });
export const BASE_SHADOW = Object.freeze({ low: 0, medium: 2048, high: 3072 });
export const QUALITIES = Object.freeze(['low', 'medium', 'high']);

export const STEPS = Object.freeze([
  Object.freeze({ step: 0, dprScale: 1.0,  shadowScale: 1.0, shadowEvery: 1, mirrorScale: 0.5,  mirrorEvery: 1, people: 1.0,  effects: 1.0,  worldLow: false }),
  Object.freeze({ step: 1, dprScale: 1.0,  shadowScale: 1.0, shadowEvery: 2, mirrorScale: 0.35, mirrorEvery: 2, people: 0.8,  effects: 0.75, worldLow: false }),
  Object.freeze({ step: 2, dprScale: 0.85, shadowScale: 0.5, shadowEvery: 2, mirrorScale: 0.25, mirrorEvery: 2, people: 0.6,  effects: 0.6,  worldLow: false }),
  Object.freeze({ step: 3, dprScale: 0.75, shadowScale: 0.5, shadowEvery: 3, mirrorScale: 0,    mirrorEvery: 0, people: 0.35, effects: 0.4,  worldLow: true }),
  Object.freeze({ step: 4, dprScale: 0.65, shadowScale: 0,   shadowEvery: 0, mirrorScale: 0,    mirrorEvery: 0, people: 0.2,  effects: 0.25, worldLow: true }),
  Object.freeze({ step: 5, dprScale: 0.55, shadowScale: 0,   shadowEvery: 0, mirrorScale: 0,    mirrorEvery: 0, people: 0,    effects: 0.15, worldLow: true }),
]);

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const validQuality = (q) => (QUALITIES.includes(q) ? q : 'medium');

/** Resolve concrete rendering parameters for a base quality level and step index (0..STEPS.length-1). */
export function resolveProfile(baseQuality, stepIndex, devicePixelRatio = 1, out = {}) {
  const base = validQuality(baseQuality);
  const idx = clamp(Math.floor(stepIndex) || 0, 0, STEPS.length - 1);
  const s = STEPS[idx];
  const devDpr = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  const maxDpr = Math.min(devDpr, BASE_RATIO[base]);
  const dpr = idx === 0 ? maxDpr : Math.min(maxDpr, Math.max(0.75, Math.round(maxDpr * s.dprScale * 100) / 100));
  const baseShadow = BASE_SHADOW[base];
  const shadowSize = baseShadow > 0 && s.shadowScale > 0 ? Math.max(512, Math.round((baseShadow * s.shadowScale) / 256) * 256) : 0;
  const shadowEvery = shadowSize > 0 ? s.shadowEvery : 0;
  const mirrorScale = base === 'low' ? 0 : s.mirrorScale;
  const mirrorEvery = mirrorScale > 0 ? s.mirrorEvery : 0;

  out.base = base;
  out.step = idx;
  out.dpr = dpr;
  out.dprScale = s.dprScale;
  out.shadowSize = shadowSize;
  out.shadowEvery = shadowEvery;
  out.mirrorScale = mirrorScale;
  out.mirrorEvery = mirrorEvery;
  out.people = s.people;
  out.effects = s.effects;
  out.worldQuality = base === 'low' || s.worldLow ? 'low' : base;
  return out;
}

const DEFAULTS = Object.freeze({
  warmupS: 4.5,
  resumeGraceS: 1.5,
  cooldownS: 3.0,
  downWindowS: 3.5,
  downMinFrames: 20,
  upWindowS: 14.0,
  upMinFrames: 180,
  slowMs: 38,
  fastMs: 22,
  minFrameMs: 4,
  maxFrameMs: 250,
  maxUps: 1,
});

/**
 * Pure frame-time controller.
 * - `choice`: 'auto' | 'low' | 'medium' | 'high' (any non-'auto' choice locks the scaler at step 0 of that level).
 * - `autoBase`: 'low' | 'medium' | 'high' (starting level when `choice === 'auto'`).
 * - `fixed`: when true (e.g. screenshot/test mode), automatic stepping is disabled.
 */
export function createScaler({ choice = 'auto', autoBase = 'medium', fixed = false, devicePixelRatio = 1, config = null } = {}) {
  const cfg = config ? { ...DEFAULTS, ...config } : DEFAULTS;
  let userChoice = choice === 'auto' || QUALITIES.includes(choice) ? choice : 'auto';
  let autoLevel = validQuality(autoBase);
  let base = userChoice === 'auto' ? autoLevel : userChoice;
  let dprDev = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  let step = 0;
  let upsUsed = 0;
  let ignoreLeft = cfg.warmupS;
  let downTime = 0, downSum = 0, downCount = 0;
  let upTime = 0, upSum = 0, upCount = 0;
  let wasInactive = false;
  const profile = resolveProfile(base, 0, dprDev);

  function resetWindows() {
    downTime = downSum = downCount = 0;
    upTime = upSum = upCount = 0;
  }

  function refresh() {
    return resolveProfile(base, step, dprDev, profile);
  }

  function setChoice(nextChoice, nextAutoBase = autoLevel) {
    autoLevel = validQuality(nextAutoBase);
    userChoice = nextChoice === 'auto' || QUALITIES.includes(nextChoice) ? nextChoice : 'auto';
    base = userChoice === 'auto' ? autoLevel : userChoice;
    step = 0;
    upsUsed = 0;
    ignoreLeft = cfg.warmupS;
    wasInactive = false;
    resetWindows();
    return refresh();
  }

  function setDevicePixelRatio(nextDpr) {
    if (Number.isFinite(nextDpr) && nextDpr > 0) dprDev = nextDpr;
    return refresh();
  }

  /** Pause measurement cleanly (e.g. tab hidden, loading screen, scene fade). */
  function pause(graceS = cfg.resumeGraceS) {
    wasInactive = true;
    resetWindows();
    if (graceS > ignoreLeft) ignoreLeft = graceS;
  }

  /**
   * Feed one real frame duration in ms.
   * Returns the updated profile object ONLY when the step changed, otherwise null (zero allocations).
   */
  function sample(dtMs, { playing = true, hidden = false, loading = false } = {}) {
    if (fixed || userChoice !== 'auto') return null;
    if (hidden || loading || !playing) {
      pause(cfg.resumeGraceS);
      return null;
    }
    if (!Number.isFinite(dtMs) || dtMs < cfg.minFrameMs || dtMs > cfg.maxFrameMs) {
      // Ignore huge spikes (background wake, GC freeze, synthetic 0ms frame)
      if (dtMs > cfg.maxFrameMs) pause(cfg.resumeGraceS);
      return null;
    }
    const dtS = dtMs * 0.001;
    if (wasInactive) {
      wasInactive = false;
      ignoreLeft = Math.max(ignoreLeft, cfg.resumeGraceS);
    }
    if (ignoreLeft > 0) {
      ignoreLeft = Math.max(0, ignoreLeft - dtS);
      return null;
    }

    // Track slow window (for stepping down)
    downTime += dtS;
    downSum += dtMs;
    downCount++;
    if (downTime >= cfg.downWindowS && downCount >= cfg.downMinFrames) {
      const avg = downSum / downCount;
      downTime = downSum = downCount = 0;
      if (avg > cfg.slowMs && step < STEPS.length - 1) {
        step++;
        ignoreLeft = cfg.cooldownS;
        resetWindows();
        return refresh();
      }
    }

    // Track fast window (for stepping up at most once, slowly, never flickering)
    if (step > 0 && upsUsed < cfg.maxUps) {
      if (dtMs > cfg.slowMs) {
        // Any genuinely slow frame resets the calm recovery timer
        upTime = upSum = upCount = 0;
      } else {
        upTime += dtS;
        upSum += dtMs;
        upCount++;
        if (upTime >= cfg.upWindowS && upCount >= cfg.upMinFrames) {
          const avg = upSum / upCount;
          upTime = upSum = upCount = 0;
          if (avg < cfg.fastMs) {
            step--;
            upsUsed++;
            ignoreLeft = cfg.cooldownS;
            resetWindows();
            return refresh();
          }
        }
      }
    }
    return null;
  }

  return {
    get profile() { return profile; },
    get choice() { return userChoice; },
    get locked() { return fixed || userChoice !== 'auto'; },
    get step() { return step; },
    get upsUsed() { return upsUsed; },
    setChoice,
    setDevicePixelRatio,
    pause,
    sample,
  };
}
