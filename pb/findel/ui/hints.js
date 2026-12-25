// One-time gentle feature introduction bubbles: saved in localStorage (`findel_hints_v1`), toggleable in settings.
export const HINTS_KEY = 'findel_hints_v1';
export const HINT_IDS = Object.freeze(['fly', 'events', 'shop', 'staff', 'special', 'challenges', 'logbook']);
export const HINT_ICON = Object.freeze({
  fly: 'joystick',
  events: 'fix',
  shop: 'building',
  staff: 'staff',
  special: 'star',
  challenges: 'medal',
  logbook: 'book',
});

const KNOWN = new Set(HINT_IDS);

export function validateHints(raw) {
  let data = raw;
  if (typeof raw === 'string') {
    try { data = JSON.parse(raw); } catch { return { on: true, seen: [] }; }
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return { on: true, seen: [] };
  const on = typeof data.on === 'boolean' ? data.on : true;
  const seen = Array.isArray(data.seen) ? [...new Set(data.seen.filter(id => KNOWN.has(id)))] : [];
  return { on, seen };
}

export function createHintStore(win = globalThis.window) {
  let storage = null;
  try { storage = win?.localStorage ?? null; } catch {}
  let cache = null;

  const read = () => {
    try { return storage?.getItem(HINTS_KEY) ?? null; } catch { return null; }
  };
  const write = state => {
    try { storage?.setItem(HINTS_KEY, JSON.stringify(state)); return true; } catch { return false; }
  };
  const state = () => {
    if (!cache) cache = validateHints(read());
    return cache;
  };

  return {
    load() {
      cache = validateHints(read());
      return { on: cache.on, seen: [...cache.seen] };
    },
    isEnabled() {
      return state().on;
    },
    setEnabled(on) {
      const next = { on: Boolean(on), seen: [...state().seen] };
      cache = next;
      write(next);
      return { on: next.on, seen: [...next.seen] };
    },
    hasSeen(id) {
      return state().seen.includes(id);
    },
    due(id) {
      const s = state();
      return KNOWN.has(id) && s.on && !s.seen.includes(id);
    },
    markSeen(id) {
      if (!KNOWN.has(id)) return false;
      const s = state();
      if (s.seen.includes(id)) return false;
      const next = { on: s.on, seen: [...s.seen, id] };
      cache = next;
      write(next);
      return true;
    },
  };
}

let shared = null;
const store_ = () => (shared ??= createHintStore());
export const loadHints = () => store_().load();
export const setHintsEnabled = on => store_().setEnabled(on);
export const markHintSeen = id => store_().markSeen(id);
export const isHintDue = id => store_().due(id);
