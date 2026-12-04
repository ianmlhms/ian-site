/* Controls: keyboard (A D / ← → steer, W / ↑ paddle · pump · grab, S / ↓ duck dive · crouch · grab, Space pop up · ollie, R back to the
 * peak, T time of day, G weather, M sound, Esc / P menu, H help), touch (a steering pad under the left thumb, three buttons under the right
 * one) and the first gamepad. Touch labels: Paddelen / Pompelen / Packen, Dauchen / Hocken, Opstoen / Sprangen. read() gives { steer, up, down, jump, jumpPressed, downPressed } once per frame. */

const KEYS = { up: ['KeyW', 'ArrowUp'], down: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'], jump: ['Space'] };
const ACTION_KEYS = { KeyR: 'peak', KeyT: 'time', KeyG: 'weather', KeyM: 'sound', Escape: 'menu', KeyP: 'menu', KeyH: 'help', Enter: 'confirm', KeyC: 'camera' };
const PAD_RADIUS = 60;
const STEER_ZONE = 0.42;     // share of the screen width (from the left) where a touch steers
const DEADZONE = 0.16;

export function createInput({ root, onAction }) {
  const down = new Set();
  const pointers = new Map();
  let usedTouch = false, lastDevice = 'kb';
  const state = { steer: 0, up: false, down: false, jump: false, jumpPressed: false, downPressed: false, source: 'none' };
  let prevJump = false, prevDown = false, padPrev = {};
  let enabled = true;
  const latch = { jump: false, down: false };

  let usedTouchKb = false;
  const isTyping = (e) => e.target && /input|textarea|select/i.test(e.target.tagName);
  window.addEventListener('keydown', (e) => {
    if (isTyping(e)) return;
    const code = e.code;
    if (Object.values(KEYS).some((l) => l.includes(code))) { if (!(code === 'Space' && e.target && e.target.tagName === 'BUTTON')) e.preventDefault(); }
    lastDevice = 'kb'; usedTouchKb = true;
    if (!down.has(code)) {
      down.add(code);
      // a press is latched until the next frame reads it: a tap shorter than a frame (a fast key, a slow frame) still counts
      if (enabled && KEYS.jump.includes(code)) latch.jump = true;
      if (enabled && KEYS.down.includes(code)) latch.down = true;
      if (ACTION_KEYS[code]) onAction(ACTION_KEYS[code], e);
    }
  });
  window.addEventListener('keyup', (e) => down.delete(e.code));
  window.addEventListener('blur', () => down.clear());

  const ui = document.createElement('div');
  ui.id = 'touchControls';
  ui.innerHTML = `
    <div class="pad" data-pad="steer" aria-hidden="true"><div class="knob"></div><span class="lbl">◀ ▶</span></div>
    <div class="btns">
      <button type="button" class="tbtn" data-btn="down" aria-label="Dauchen"><span class="ic">▼</span><small>Dauchen</small></button>
      <button type="button" class="tbtn" data-btn="up" aria-label="Paddelen"><span class="ic">▲</span><small>Paddelen</small></button>
      <button type="button" class="tbtn big" data-btn="jump" aria-label="Opstoen"><span class="ic">⤒</span><small>Opstoen</small></button>
    </div>`;
  root.appendChild(ui);
  const pad = ui.querySelector('.pad'), knob = ui.querySelector('.knob');
  const bind = (el, kind) => {
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      try { el.setPointerCapture(e.pointerId); } catch (error) { /* synthetic pointer (tests) */ }
      pointers.set(e.pointerId, { kind, x0: e.clientX, x: e.clientX });
      if (kind === 'jump') latch.jump = true; else if (kind === 'down') latch.down = true;
      usedTouch = true; lastDevice = 'touch'; el.classList.add('on');
    });
    const move = (e) => { const p = pointers.get(e.pointerId); if (p) p.x = e.clientX; };
    const up = (e) => { pointers.delete(e.pointerId); el.classList.remove('on'); };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('lostpointercapture', up);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  };
  bind(pad, 'steer');
  for (const b of ui.querySelectorAll('.tbtn')) bind(b, b.dataset.btn);
  // the thumb can steer anywhere on the left side of the picture, not only on the pad (on an iPad the pad is a small target far
  // from where the thumb rests): a touch there steers from where it landed, like the pad
  const zoneOk = (e) => enabled && e.pointerType === 'touch' && document.body.classList.contains('touch') && e.clientX < window.innerWidth * STEER_ZONE
    && !(e.target && e.target.closest && e.target.closest('button, select, .wcard, .stut, .smenu, .shelp, .sresult, #touchControls'));
  root.addEventListener('pointerdown', (e) => {
    if (!zoneOk(e) || [...pointers.values()].some((p) => p.kind === 'steer')) return;
    try { e.target.setPointerCapture(e.pointerId); } catch (error) { /* synthetic pointer (tests) */ }
    pointers.set(e.pointerId, { kind: 'steer', x0: e.clientX, x: e.clientX, zone: true });
    usedTouch = true; lastDevice = 'touch'; pad.classList.add('on');
  });
  const zoneMove = (e) => { const p = pointers.get(e.pointerId); if (p && p.zone) p.x = e.clientX; };
  const zoneUp = (e) => { const p = pointers.get(e.pointerId); if (p && p.zone) { pointers.delete(e.pointerId); pad.classList.remove('on'); } };
  window.addEventListener('pointermove', zoneMove); window.addEventListener('pointerup', zoneUp); window.addEventListener('pointercancel', zoneUp);

  function readTouch() {
    const t = { steer: 0, up: false, down: false, jump: false };
    for (const p of pointers.values()) {
      if (p.kind === 'steer') t.steer = Math.max(-1, Math.min(1, (p.x - p.x0) / PAD_RADIUS));
      else t[p.kind] = true;
    }
    const travel = Math.max(20, (pad.clientWidth - knob.clientWidth) / 2 - 8);
    knob.style.transform = `translateX(${(t.steer * travel).toFixed(1)}px)`;
    return t;
  }
  function readPad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const g = pads && [...pads].find((p) => p && p.connected);
    if (!g) return null;
    const ax = Math.abs(g.axes[0] || 0) > DEADZONE ? g.axes[0] : 0;
    const btn = (i) => !!(g.buttons[i] && g.buttons[i].pressed);
    if (ax || g.buttons.some((b) => b && b.pressed)) lastDevice = 'pad';
    const out = { steer: ax || (btn(15) ? 1 : 0) - (btn(14) ? 1 : 0), up: btn(2) || btn(7) || btn(12) || (g.axes[1] || 0) < -0.6, down: btn(1) || btn(6) || btn(13) || (g.axes[1] || 0) > 0.6, jump: btn(0) };
    if (btn(9) && !padPrev.start) onAction('menu');
    if (btn(3) && !padPrev.y && enabled) onAction('peak');
    padPrev = { start: btn(9), y: btn(3) };
    return out;
  }
  const held = (k) => KEYS[k].some((c) => down.has(c));

  return {
    state, ui,
    get usedTouch() { return usedTouch; },
    /** what the player uses: 'kb', 'touch' (also on a touch-first device before the first touch) or 'pad' */
    device() { return lastDevice === 'kb' && document.body.classList.contains('touch') && !usedTouchKb ? 'touch' : lastDevice; },
    setEnabled(v) { enabled = v; latch.jump = false; latch.down = false; if (!v) { pointers.clear(); ui.querySelectorAll('.on').forEach((e) => e.classList.remove('on')); } },
    /** Context labels of the touch buttons (paddling, riding, in the air). */
    setLabels({ up, down: dn, jump }) {
      const set = (kind, text) => { const b = ui.querySelector(`[data-btn="${kind}"]`); if (b && b.dataset.label !== text) { b.dataset.label = text; b.querySelector('small').textContent = text; b.setAttribute('aria-label', text); } };
      set('up', up); set('down', dn); set('jump', jump);
    },
    /** Once per frame. override (tests, the autopilot) replaces the whole input. */
    read(override) {
      let steer = 0, up = false, dn = false, jump = false;
      if (override) { steer = override.steer || 0; up = !!override.up; dn = !!override.down; jump = !!override.jump; state.source = 'script'; }
      else if (!enabled) readPad();         // Start still closes the menu
      if (!override && enabled) {
        const t = readTouch(), p = readPad();
        steer = (held('right') ? 1 : 0) - (held('left') ? 1 : 0);
        if (t.steer) steer = t.steer;
        if (p && p.steer) steer = p.steer;
        up = held('up') || t.up || !!(p && p.up);
        dn = held('down') || t.down || !!(p && p.down);
        jump = held('jump') || t.jump || !!(p && p.jump);
      }
      state.steer = Math.max(-1, Math.min(1, steer)); state.up = up; state.down = dn; state.jump = jump;
      state.jumpPressed = (jump && !prevJump) || (!override && enabled && latch.jump); state.downPressed = (dn && !prevDown) || (!override && enabled && latch.down);
      latch.jump = false; latch.down = false;
      if (override && override.jumpPressed) state.jumpPressed = true;
      if (override && override.downPressed) state.downPressed = true;
      prevJump = jump; prevDown = dn;
      return state;
    },
  };
}
