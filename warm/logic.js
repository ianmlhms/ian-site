/**
 * Pure logic for the Handwiermer web app.
 * No DOM, browser globals, or timers — fully testable in Node.
 */

export const DEFAULT_DURATION_MS = 5 * 60 * 1000;
export const MIN_DURATION_MS = 1 * 60 * 1000;
export const MAX_DURATION_MS = 10 * 60 * 1000;
export const DURATION_PRESETS_MIN = Object.freeze([3, 5, 10]);

export const DEFAULT_WORKERS = 4;
export const MAX_WORKERS = 8;
export const STOP_REASONS = Object.freeze(['user', 'hidden', 'timer']);

export const STORAGE_NOTICE_KEY = 'handwarmer_notice_ack_v2';
export const LEGACY_STORAGE_KEYS = Object.freeze([
  'handwarmer_cooldown_v1',
  'handwarmer_active_run_v1',
  'handwarmer_notice_ack_v1',
]);

/**
 * Clamp requested duration to [1 min, 10 min], defaulting to 5 min.
 */
export function clampDurationMs(ms) {
  if (!Number.isFinite(ms)) return DEFAULT_DURATION_MS;
  return Math.min(MAX_DURATION_MS, Math.max(MIN_DURATION_MS, Math.round(ms)));
}

/**
 * Choose worker count: one per reported core, 4 if unknown, at least 1, at most 8.
 */
export function computeWorkerCount(hardwareConcurrency, maxWorkers = MAX_WORKERS) {
  const cap = Number.isFinite(maxWorkers) && maxWorkers >= 1
    ? Math.min(MAX_WORKERS, Math.floor(maxWorkers))
    : MAX_WORKERS;
  if (!Number.isFinite(hardwareConcurrency) || hardwareConcurrency < 1) {
    return Math.min(DEFAULT_WORKERS, cap);
  }
  return Math.min(cap, Math.max(1, Math.floor(hardwareConcurrency)));
}

/**
 * Create a fresh initial session state.
 */
export function createInitialState(overrides = {}) {
  const durationMs = clampDurationMs(
    overrides.durationMs !== undefined ? overrides.durationMs : DEFAULT_DURATION_MS
  );
  return {
    phase: 'idle', // 'idle' | 'warming'
    durationMs,
    startedAt: null,
    endsAt: null,
    stopReason: null, // null | 'user' | 'timer' | 'hidden'
  };
}

/**
 * Advance timers for the current timestamp (pure).
 * Stops straight into idle when the timer expires.
 */
export function tickSession(state, nowMs) {
  if (!Number.isFinite(nowMs)) return state;

  if (state.phase === 'warming' && state.endsAt !== null && nowMs >= state.endsAt) {
    return {
      ...state,
      phase: 'idle',
      startedAt: null,
      endsAt: null,
      stopReason: 'timer',
    };
  }

  return state;
}

/**
 * Remaining milliseconds when warming, or the selected duration when idle.
 */
export function getRemainingMs(state, nowMs) {
  const current = tickSession(state, nowMs);
  if (current.phase === 'warming' && current.endsAt !== null) {
    return Math.max(0, current.endsAt - nowMs);
  }
  return current.durationMs;
}

/**
 * Check whether the warmer is allowed to start at nowMs.
 */
export function canStart(state, nowMs) {
  const current = tickSession(state, nowMs);
  return current.phase === 'idle';
}

/**
 * Start warming immediately from idle.
 */
export function startSession(state, nowMs) {
  const current = tickSession(state, nowMs);
  if (current.phase === 'warming') {
    return { state: current, started: false, reason: 'already_warming' };
  }
  const durationMs = clampDurationMs(current.durationMs);
  return {
    started: true,
    reason: null,
    state: {
      ...current,
      phase: 'warming',
      durationMs,
      startedAt: nowMs,
      endsAt: nowMs + durationMs,
      stopReason: null,
    },
  };
}

/**
 * Stop an active warming session immediately into idle (no cool-down).
 */
export function stopSession(state, nowMs, reason = 'user') {
  const current = tickSession(state, nowMs);
  if (current.phase !== 'warming') {
    return current;
  }

  return {
    ...current,
    phase: 'idle',
    startedAt: null,
    endsAt: null,
    stopReason: STOP_REASONS.includes(reason) ? reason : 'user',
  };
}

/**
 * Change session duration (clamped to [1 min, 10 min]).
 * If currently warming, recalculates endsAt relative to startedAt.
 */
export function setDurationMs(state, durationMs, nowMs = null) {
  const clamped = clampDurationMs(durationMs);
  let next = { ...state, durationMs: clamped };
  if (next.phase === 'warming' && next.startedAt !== null) {
    next.endsAt = next.startedAt + clamped;
    if (Number.isFinite(nowMs)) {
      next = tickSession(next, nowMs);
    }
  }
  return next;
}

/**
 * Remove legacy localStorage keys from older versions on load.
 */
export function cleanupLegacyStorage(storage) {
  if (!storage || typeof storage.removeItem !== 'function') return;
  for (const key of LEGACY_STORAGE_KEYS) {
    try {
      storage.removeItem(key);
    } catch {
      // Ignore storage errors (e.g. private browsing)
    }
  }
}

/**
 * Format milliseconds as MM:SS, rounding up so active timers never show 00:00 early.
 */
export function formatTime(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return '00:00';
  const totalSeconds = Math.ceil(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}
