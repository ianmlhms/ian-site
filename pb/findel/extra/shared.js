/* Shared utilities, input adapter, and Findel-styled lightweight HUD for all extra activities.
 * Works identically in browser (iPad touch + desktop mouse/keyboard) and headless in Node. */
import { clamp, lerp, smooth, seeded, DEG } from '../fly/config.js';
import { resolveT } from './i18n/index.js';

export { clamp, lerp, smooth, seeded, DEG };

export const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
export const lerpAngle = (a, b, k) => wrapAngle(a + wrapAngle(b - a) * k);
export const EMPTY_EVENTS = Object.freeze([]);

const STYLE_ID = 'findel-extra-css';
const EXTRA_CSS = `
.fx{--r:clamp(54px,14vmin,88px);position:absolute;inset:0;pointer-events:none;font:600 15px/1.25 "Geist",system-ui,-apple-system,sans-serif;color:#1b1d22;user-select:none;-webkit-user-select:none;z-index:20}
.fx *{box-sizing:border-box}
.fx [hidden]{display:none!important}
.fx-pad{position:absolute;inset:0;pointer-events:auto;touch-action:none}
.fx-top{position:absolute;top:max(10px,env(safe-area-inset-top));left:max(10px,env(safe-area-inset-left));right:max(10px,env(safe-area-inset-right));display:flex;flex-direction:column;gap:8px;pointer-events:none}
.fx-bar{display:flex;flex-wrap:wrap;align-items:flex-start;gap:8px}
.fx-dials{margin-left:auto;display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end}
.fx-dial{min-width:74px;padding:6px 10px;border-radius:10px;background:#15171ce0;color:#f6f2e2;text-align:right;font:700 18px/1.05 ui-monospace,SFMono-Regular,Menlo,monospace;box-shadow:0 2px 8px #0004}
.fx-dial small{display:block;margin-top:3px;font:600 10px/1 system-ui,sans-serif;color:#c9c6b8;letter-spacing:.03em;text-transform:uppercase}
.fx-dial.good{color:#7ce89d}.fx-dial.warn{color:#ffcb05}.fx-dial.bad{color:#ff8b73}
.fx-btn{pointer-events:auto;min-height:44px;padding:0 14px;border:0;border-radius:11px;background:#15171ce0;color:#f6f2e2;font:700 14px/1 system-ui,sans-serif;cursor:pointer;display:inline-flex;align-items:center;gap:6px;box-shadow:0 2px 8px #0004}
.fx-btn:active{transform:scale(.96)}
.fx-btn[aria-pressed="true"]{background:#35e07f;color:#15171c;box-shadow:0 0 0 3px #fff,0 4px 12px #0005}
.fx-btn.sign{background:#ffcb05;color:#15171c;box-shadow:0 0 0 2px #15171c,0 4px 12px #0004}
.fx-btn.red{background:#c93524;color:#fff;box-shadow:0 0 0 2px #fff,0 4px 12px #0005}
.fx-hint{align-self:center;max-width:min(520px,100%);padding:9px 16px;border-radius:12px;background:#ffcb05;color:#15171c;font:800 clamp(15px,3.6vw,20px)/1.2 system-ui,sans-serif;text-align:center;box-shadow:0 0 0 2px #15171c,0 6px 16px #0004;pointer-events:none}
.fx-hint.soft{background:#15171ce0;color:#f6f2e2;box-shadow:0 4px 12px #0005}
.fx-stick{position:absolute;left:0;top:0;width:0;height:0;pointer-events:none;opacity:.48;transition:opacity .2s}
.fx-stick:not(.on){left:calc(env(safe-area-inset-left) + var(--r) + 14px);top:calc(100% - env(safe-area-inset-bottom) - var(--r) - 16px)}
.fx-stick.on{opacity:.95}
.fx-stick:before{content:"";position:absolute;left:calc(var(--r)*-1);top:calc(var(--r)*-1);width:calc(var(--r)*2);height:calc(var(--r)*2);border-radius:50%;border:3px solid #ffffffb5;background:#15171c38}
.fx-knob{position:absolute;left:-28px;top:-28px;width:56px;height:56px;border-radius:50%;background:#ffcb05;box-shadow:0 0 0 2px #15171c,0 4px 10px #0006}
.fx-actions{position:absolute;left:max(12px,env(safe-area-inset-left));right:max(12px,env(safe-area-inset-right));bottom:max(18px,env(safe-area-inset-bottom));display:flex;justify-content:center;align-items:flex-end;gap:10px;flex-wrap:wrap;pointer-events:none}
.fx-actions .fx-btn{min-height:54px;min-width:74px;padding:0 18px;font-size:16px;border-radius:14px}
.fx.has-stick .fx-actions{left:calc(env(safe-area-inset-left) + var(--r) * 2 + 28px);justify-content:flex-end}
.fx-card-bg{position:absolute;inset:0;display:grid;place-items:center;padding:16px;background:#0b0c0f88;pointer-events:auto}
.fx-card{width:min(400px,100%);border-radius:18px;background:#f5f0e1;color:#1b1d22;box-shadow:0 14px 36px #0008;overflow:hidden}
.fx-card header{padding:16px;background:#15171c;color:#f6f2e2;text-align:center}
.fx-card h2{margin:0;font:800 24px/1.15 system-ui,sans-serif}
.fx-stars{margin-top:8px;font-size:34px;letter-spacing:6px;color:#4c515c}
.fx-stars .on{color:#ffcb05}
.fx-card-body{padding:14px 18px;display:grid;gap:8px}
.fx-row{display:flex;justify-content:space-between;align-items:center;padding:6px 0;border-bottom:1px solid #d7d1be;font-weight:700}
.fx-row span:last-child{font-family:ui-monospace,SFMono-Regular,Menlo,monospace}
.fx-row.ok span:last-child{color:#1b7a3f}.fx-row.no span:last-child{color:#b63422}
.fx-tip{margin:4px 0 0;color:#4c5059;font-size:14px;text-align:center}
.fx-card footer{display:flex;gap:8px;padding:12px 18px 16px}
.fx-card footer .fx-btn{flex:1;justify-content:center;min-height:48px}
`;

export function injectExtraCss() {
  if (typeof document === 'undefined') return;
  if (document.getElementById(STYLE_ID)) return;
  const s = document.createElement('style');
  s.id = STYLE_ID;
  s.textContent = EXTRA_CSS;
  document.head?.appendChild(s);
}

/** Resolve DOM host from `input` or explicit `host` option. Returns null in headless Node. */
export function resolveHost(input, host) {
  if (typeof document === 'undefined') return null;
  if (host && typeof host.appendChild === 'function') return host;
  if (input && typeof input.appendChild === 'function') return input;
  if (input?.host && typeof input.host.appendChild === 'function') return input.host;
  if (input?.element && typeof input.element.appendChild === 'function') return input.element;
  return null;
}

/**
 * Unified one-finger touch/mouse + keyboard + programmatic input reader.
 * Zero per-frame allocations: returns a reused state object on read(dt).
 */
export function createExtraInput(input, { pad = null, stickEl = null, knobEl = null, onKey = null } = {}) {
  const state = {
    x: 0, y: 0, action: 0, up: 0, down: 0,
    pointerDown: false, nx: 0, ny: 0,
    hasTarget: false, targetX: 0, targetZ: 0, signal: null,
    touched: false,
  };
  const held = new Set();
  const stick = { x: 0, y: 0 };
  const soft = { x: 0, y: 0 };
  const offs = [];
  let finger = null, ox = 0, oy = 0, radius = 72;

  const isProgrammatic = input && typeof input === 'object' && !('appendChild' in input) && !input.host && !input.element;

  const on = (el, ev, fn, opts) => {
    if (!el?.addEventListener) return;
    el.addEventListener(ev, fn, opts);
    offs.push(() => el.removeEventListener(ev, fn, opts));
  };

  const placeStick = (x, y) => { if (stickEl) stickEl.style.transform = `translate(${x}px,${y}px)`; };
  const placeKnob = (x, y) => { if (knobEl) knobEl.style.transform = `translate(${x}px,${y}px)`; };

  function restStick() {
    if (!stickEl) return;
    stickEl.classList.remove('on');
    stickEl.style.transform = '';
    placeKnob(0, 0);
  }

  function release() {
    held.clear();
    finger = null;
    stick.x = stick.y = soft.x = soft.y = 0;
    state.pointerDown = false;
    restStick();
  }

  if (pad) {
    on(pad, 'pointerdown', (e) => {
      if (finger !== null) return;
      finger = e.pointerId;
      try { pad.setPointerCapture?.(e.pointerId); } catch { /* ignore */ }
      const r = pad.getBoundingClientRect();
      radius = clamp(Math.min(window.innerWidth, window.innerHeight) * 0.14, 54, 88);
      stickEl?.classList.add('on');
      ox = e.clientX - r.left;
      oy = e.clientY - r.top;
      placeStick(ox, oy);
      placeKnob(0, 0);
      stick.x = 0; stick.y = 0;
      state.pointerDown = true;
      state.nx = r.width > 0 ? (ox / r.width) * 2 - 1 : 0;
      state.ny = r.height > 0 ? 1 - (oy / r.height) * 2 : 0;
      state.touched = true;
      e.preventDefault();
    });
    on(pad, 'pointermove', (e) => {
      if (e.pointerId !== finger) return;
      const r = pad.getBoundingClientRect();
      const px = e.clientX - r.left, py = e.clientY - r.top;
      state.nx = r.width > 0 ? clamp((px / r.width) * 2 - 1, -1, 1) : 0;
      state.ny = r.height > 0 ? clamp(1 - (py / r.height) * 2, -1, 1) : 0;
      let dx = px - ox, dy = py - oy;
      const d = Math.hypot(dx, dy);
      if (d > radius) {
        ox += dx * (1 - radius / d);
        oy += dy * (1 - radius / d);
        dx *= radius / d; dy *= radius / d;
        placeStick(ox, oy);
      }
      placeKnob(dx, dy);
      stick.x = clamp(dx / radius, -1, 1);
      stick.y = clamp(-dy / radius, -1, 1);
    });
    const end = (e) => {
      if (e.pointerId !== finger) return;
      finger = null;
      stick.x = stick.y = 0;
      state.pointerDown = false;
      restStick();
    };
    on(pad, 'pointerup', end);
    on(pad, 'pointercancel', end);
    on(pad, 'lostpointercapture', end);
  }

  if (typeof window !== 'undefined') {
    on(window, 'keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName || '')) return;
      held.add(e.code);
      state.touched = true;
      if (onKey && !e.repeat && onKey(e.code, e)) e.preventDefault();
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) e.preventDefault();
    });
    on(window, 'keyup', (e) => { held.delete(e.code); });
    on(window, 'blur', release);
  }

  restStick();

  return {
    state,
    read(dt = 1 / 60) {
      if (isProgrammatic) {
        const src = typeof input.read === 'function' ? input.read(dt) : input;
        state.x = clamp(Number(src?.x) || 0, -1, 1);
        state.y = clamp(Number(src?.y) || 0, -1, 1);
        state.action = clamp(Number(src?.action) || 0, 0, 1);
        state.up = clamp(Number(src?.up) || 0, 0, 1);
        state.down = clamp(Number(src?.down) || 0, 0, 1);
        state.pointerDown = Boolean(src?.pointerDown);
        if (Number.isFinite(src?.nx)) state.nx = src.nx;
        if (Number.isFinite(src?.ny)) state.ny = src.ny;
        state.hasTarget = Boolean(src?.hasTarget);
        if (Number.isFinite(src?.targetX)) state.targetX = src.targetX;
        if (Number.isFinite(src?.targetZ)) state.targetZ = src.targetZ;
        state.signal = src?.signal || null;
        if (src?.touched) state.touched = true;
        return state;
      }
      const kx = (held.has('ArrowRight') || held.has('KeyD') ? 1 : 0) - (held.has('ArrowLeft') || held.has('KeyA') ? 1 : 0);
      const ky = (held.has('ArrowUp') || held.has('KeyW') ? 1 : 0) - (held.has('ArrowDown') || held.has('KeyS') ? 1 : 0);
      const tx = clamp(stick.x + kx, -1, 1);
      const ty = clamp(stick.y + ky, -1, 1);
      const k = 1 - Math.exp(-Math.min(0.1, Math.max(0, dt)) * (finger !== null ? 16 : 9));
      soft.x += (tx - soft.x) * k;
      soft.y += (ty - soft.y) * k;
      state.x = Math.abs(soft.x) < 0.005 ? 0 : soft.x;
      state.y = Math.abs(soft.y) < 0.005 ? 0 : soft.y;
      state.action = held.has('Space') || held.has('KeyE') ? 1 : 0;
      state.up = held.has('KeyR') || held.has('PageUp') || held.has('KeyE') ? 1 : 0;
      state.down = held.has('KeyF') || held.has('PageDown') || held.has('KeyQ') ? 1 : 0;
      return state;
    },
    rest: restStick,
    release,
    dispose() {
      release();
      for (const f of offs) f();
      offs.length = 0;
    },
  };
}

/** Lightweight DOM HUD overlay shared across activities. Returns safe no-ops in Node/headless mode. */
export function createExtraHud(host, { t, stick = true, dials = [] } = {}) {
  const tr = resolveT(t);
  if (!host || typeof document === 'undefined') {
    return {
      root: null, pad: null, stickEl: null, knobEl: null, actions: null, bar: null,
      setHint() {}, setDial() {}, addButton() { return null; }, showCard() {}, hideCard() {}, dispose() {},
    };
  }
  injectExtraCss();
  const root = document.createElement('div');
  root.className = stick ? 'fx has-stick' : 'fx';

  const pad = document.createElement('div');
  pad.className = 'fx-pad';
  root.appendChild(pad);

  let stickEl = null, knobEl = null;
  if (stick) {
    stickEl = document.createElement('div');
    stickEl.className = 'fx-stick';
    knobEl = document.createElement('div');
    knobEl.className = 'fx-knob';
    stickEl.appendChild(knobEl);
    root.appendChild(stickEl);
  }

  const bar = document.createElement('div');
  bar.className = 'fx-bar';
  const dialsWrap = document.createElement('div');
  dialsWrap.className = 'fx-dials';
  const dialMap = new Map();
  for (const d of dials) {
    const el = document.createElement('div');
    el.className = 'fx-dial';
    const val = document.createElement('span');
    val.textContent = d.value ?? '0';
    const lbl = document.createElement('small');
    lbl.textContent = d.label ?? '';
    el.append(val, lbl);
    dialsWrap.appendChild(el);
    dialMap.set(d.id, { el, val, lbl, last: d.value ?? '0', cls: '' });
  }
  bar.appendChild(dialsWrap);
  const top = document.createElement('div');
  top.className = 'fx-top';
  top.appendChild(bar);
  root.appendChild(top);

  const hintEl = document.createElement('div');
  hintEl.className = 'fx-hint';
  hintEl.hidden = true;
  top.appendChild(hintEl);

  const actions = document.createElement('div');
  actions.className = 'fx-actions';
  root.appendChild(actions);

  const cardBg = document.createElement('div');
  cardBg.className = 'fx-card-bg';
  cardBg.hidden = true;
  root.appendChild(cardBg);

  host.appendChild(root);
  let lastHint = '';
  const btnOffs = [];
  const cardOffs = [];
  const onEl = (bag, el, ev, fn) => { el.addEventListener(ev, fn); bag.push(() => el.removeEventListener(ev, fn)); };
  const clearOffs = (bag) => { while (bag.length) bag.pop()(); };

  return {
    root, pad, stickEl, knobEl, actions, bar,
    setHint(text, soft = false) {
      const next = text || '';
      if (next === lastHint && hintEl.classList.contains('soft') === soft) return;
      lastHint = next;
      hintEl.hidden = !next;
      hintEl.textContent = next;
      hintEl.classList.toggle('soft', Boolean(soft));
    },
    setDial(id, value, cls = '') {
      const d = dialMap.get(id);
      if (!d) return;
      const s = String(value);
      if (s !== d.last) { d.val.textContent = s; d.last = s; }
      if (cls !== d.cls) {
        if (d.cls) d.el.classList.remove(d.cls);
        if (cls) d.el.classList.add(cls);
        d.cls = cls;
      }
    },
    addButton(label, { where = 'actions', cls = '', onClick, onHold } = {}) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `fx-btn${cls ? ' ' + cls : ''}`;
      btn.textContent = label;
      if (onClick) onEl(btnOffs, btn, 'click', (e) => { e.stopPropagation(); onClick(e); });
      if (onHold) {
        let heldId = null;
        const down = (e) => {
          e.stopPropagation(); e.preventDefault();
          if (heldId !== null) return;
          heldId = e.pointerId;
          try { btn.setPointerCapture?.(e.pointerId); } catch { /* ignore */ }
          onHold(true);
        };
        const up = (e) => {
          if (heldId === null || (e && e.pointerId !== heldId)) return;
          heldId = null;
          onHold(false);
        };
        onEl(btnOffs, btn, 'pointerdown', down);
        onEl(btnOffs, btn, 'pointerup', up);
        onEl(btnOffs, btn, 'pointercancel', up);
        onEl(btnOffs, btn, 'lostpointercapture', up);
      }
      if (where === 'bar') bar.insertBefore(btn, dialsWrap);
      else actions.appendChild(btn);
      return btn;
    },
    showCard({ stars = 0, title, tip = '', rows = [], onRetry, onDone }) {
      clearOffs(cardOffs);
      cardBg.innerHTML = '';
      const card = document.createElement('div');
      card.className = 'fx-card';
      const head = document.createElement('header');
      const h2 = document.createElement('h2');
      h2.textContent = title || tr(`extra.good${clamp(stars, 0, 3)}`);
      const st = document.createElement('div');
      st.className = 'fx-stars';
      for (let i = 0; i < 3; i++) {
        const sp = document.createElement('span');
        sp.textContent = '★';
        if (i < stars) sp.className = 'on';
        st.appendChild(sp);
      }
      head.append(h2, st);
      const body = document.createElement('div');
      body.className = 'fx-card-body';
      for (const r of rows) {
        const row = document.createElement('div');
        row.className = `fx-row${r.ok === true ? ' ok' : r.ok === false ? ' no' : ''}`;
        const a = document.createElement('span'); a.textContent = r.label;
        const b = document.createElement('span'); b.textContent = r.value;
        row.append(a, b);
        body.appendChild(row);
      }
      if (tip) {
        const p = document.createElement('p');
        p.className = 'fx-tip';
        p.textContent = tip;
        body.appendChild(p);
      }
      const foot = document.createElement('footer');
      if (onRetry) {
        const b1 = document.createElement('button');
        b1.type = 'button'; b1.className = 'fx-btn'; b1.textContent = tr('extra.retry');
        onEl(cardOffs, b1, 'click', onRetry);
        foot.appendChild(b1);
      }
      if (onDone) {
        const b2 = document.createElement('button');
        b2.type = 'button'; b2.className = 'fx-btn sign'; b2.textContent = tr('extra.done');
        onEl(cardOffs, b2, 'click', onDone);
        foot.appendChild(b2);
      }
      card.append(head, body, foot);
      cardBg.appendChild(card);
      cardBg.hidden = false;
    },
    hideCard() { clearOffs(cardOffs); cardBg.hidden = true; },
    dispose() { clearOffs(btnOffs); clearOffs(cardOffs); root.remove(); },
  };
}

export function resolveCamera(THREE, camera) {
  if (camera) return { camera, owned: false };
  return { camera: new THREE.PerspectiveCamera(52, 16 / 9, 1, 25000), owned: true };
}
