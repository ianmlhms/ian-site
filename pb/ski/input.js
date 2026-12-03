/* Controls (the pattern of pb/mtb/input.js).
 *   keyboard: A D / left right steer, Space tuck, S / down snowplough, W / up skate, E jump, R back to the piste, G weather, T time,
 *             M piste map, Esc menu
 *   touch:    a steering pad under the left thumb (drag left / right), Tuck, Brake and Jump buttons under the right thumb; together
 *             well under 15 % of the screen, nothing in the middle, every target >= 44 px
 *   gamepad:  left stick steer, A / RT tuck, B / LT brake, X jump, up on the stick skates
 *   tricks (round 4A, snow park / free ride, setTrick(true)): F / Shift (touch: the Trick button, gamepad Y) = trick (grab); in the air
 *             W / S (touch: Trick held + the pad dragged up / down, gamepad stick up / down) = flip; steering in the air = spin
 *   1 Dec 2026 (keyboard, park / free ride): U / O = spin left / right (tap = 180, hold = more; on the snow: a 180 into switch / back,
 *             pivot), B = backflip, 1 2 3 4 = grabs (board: Mute, Indy, Tail grab, Method; skis: Safety, Mute, Tail grab, Japan); gamepad
 *             LB / RB = spin; H = the gear (skis / twin tips / board), only standing or slow. The keys are physical (e.code): U O B H and the
 *             digits sit in the same place on QWERTY, QWERTZ and AZERTY.
 * read() returns { steer, tuck, brake, push, jump, trick, pitch, spinKey, flipKey, grabKey, pivot, source } each frame. */
import { t } from './i18n.js';
const KEYS = { left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'], tuck: ['Space'], brake: ['KeyS', 'ArrowDown'], push: ['KeyW', 'ArrowUp'], jump: ['KeyE', 'KeyJ'], trick: ['KeyF', 'ShiftLeft', 'ShiftRight'],
  spinL: ['KeyU'], spinR: ['KeyO'], flip: ['KeyB'], grab1: ['Digit1', 'Numpad1'], grab2: ['Digit2', 'Numpad2'], grab3: ['Digit3', 'Numpad3'], grab4: ['Digit4', 'Numpad4'] };
const SPIN_KEYS = { KeyU: -1, KeyO: 1 };
const ACTION_KEYS = { KeyR: 'reset', KeyG: 'weather', KeyT: 'time', KeyM: 'map', KeyN: 'mute', KeyL: 'lift', KeyV: 'view', KeyC: 'camera', KeyX: 'midout', KeyK: 'midstay', KeyP: 'photo', KeyH: 'gear', Escape: 'menu', Enter: 'confirm' };      // R7-C: C = first person / chase
const PAD_RADIUS = 60;
const DEADZONE = 0.14;
/* The steering pad's response (physics review after launch, iPad): the first TOUCH_DEADZONE of the throw (5 px) is rest, so a thumb
 * that drifts a few pixels no longer turns him (it was linear from the first pixel: 6 px = 10 % steer = 11 degrees/s at 30 km/h), and
 * the middle of the throw is a little finer (TOUCH_CURVE: half the throw = 39 % steer, the full throw is still full steer). */
export const TOUCH_DEADZONE = 0.08;
export const TOUCH_CURVE = 1.2;
/** dx = the thumb's travel from where it touched down, as a share of the pad radius (any size) -> steer -1..1. */
export function touchSteer(dx) {
  const a = Math.min(1, Math.abs(dx));
  if (a <= TOUCH_DEADZONE) return 0;
  return Math.sign(dx) * ((a - TOUCH_DEADZONE) / (1 - TOUCH_DEADZONE)) ** TOUCH_CURVE;
}

export function createInput({ root, onAction }) {
  const down = new Set();
  const pointers = new Map();
  let usedTouch = false, usedKeyboard = false, enabled = true;
  const state = { steer: 0, tuck: 0, brake: 0, push: 0, jump: false, trick: false, pitch: 0, spinKey: 0, flipKey: false, grabKey: 0, pivot: 0, source: 'none' };
  let trickMode = false;
  let jumpLatch = false;          // launch fix: a jump press shorter than a frame (a quick tap, a key tapped) still jumps once
  let pivotLatch = 0;             // 1 Dec 2026: a spin key pressed (once per press): on the snow the 180 into / out of switch
  let spinLatch = 0, flipLatch = false;      // a spin / backflip key tapped within one frame still counts (the rotation then finishes itself)

  const onKey = (e, isDown) => {
    if (e.target && /input|textarea|select/i.test(e.target.tagName)) return;
    const code = e.code;
    const control = Object.values(KEYS).some((l) => l.includes(code));
    if (control && enabled) { if (!(code === 'Space' && e.target && e.target.tagName === 'BUTTON')) e.preventDefault(); usedKeyboard = true; }
    if (isDown) { if (!down.has(code)) { down.add(code); if (KEYS.jump.includes(code) && enabled) jumpLatch = true; if (SPIN_KEYS[code] && enabled) { pivotLatch = SPIN_KEYS[code]; spinLatch = SPIN_KEYS[code]; } if (KEYS.flip.includes(code) && enabled) flipLatch = true; if (ACTION_KEYS[code]) onAction(ACTION_KEYS[code], e); } } else down.delete(code);
  };
  window.addEventListener('keydown', (e) => onKey(e, true));
  window.addEventListener('keyup', (e) => onKey(e, false));
  window.addEventListener('blur', () => { down.clear(); pointers.clear(); });

  const ui = document.createElement('div');
  ui.id = 'touchControls';
  ui.innerHTML = `
    <div class="pad" data-k="steer" aria-label="${t('Steieren')}"><div class="knob"></div><span class="lbl"><i>◀</i><i>▶</i></span></div>
    <div class="btns">
      <button type="button" class="tbtn trick" data-k="trick" aria-label="${t('Trick')}" hidden>✦<small>${t('Trick')}</small></button>
      <button type="button" class="tbtn" data-k="jump" aria-label="${t('Sprangen')}">⤒<small>${t('Sprong')}</small></button>
      <button type="button" class="tbtn" data-k="brake" aria-label="${t('Bremsen')}">⋀<small>${t('Bremsen')}</small></button>
      <button type="button" class="tbtn big" data-k="tuck" aria-label="${t('Hocken')}">⬇<small>${t('Hocken')}</small></button>
    </div>`;
  root.appendChild(ui);
  const knob = ui.querySelector('.knob');
  const bind = (el, kind) => {
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      try { el.setPointerCapture(e.pointerId); } catch (error) { /* synthetic pointer (tests) */ }
      pointers.set(e.pointerId, { kind, x0: e.clientX, x: e.clientX, y0: e.clientY, y: e.clientY }); usedTouch = true; el.classList.add('on');
      if (kind === 'jump' && enabled) jumpLatch = true;
    });
    el.addEventListener('pointermove', (e) => { const p = pointers.get(e.pointerId); if (p) { p.x = e.clientX; p.y = e.clientY; } });
    const up = (e) => { pointers.delete(e.pointerId); el.classList.remove('on'); };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('lostpointercapture', up);
  };
  for (const el of ui.querySelectorAll('[data-k]')) bind(el, el.dataset.k);

  function readTouch() {
    const t = { steer: 0, tuck: 0, brake: 0, jump: false, trick: false, pitch: 0 };
    let padY = 0, padX = 0;                  // padX: the knob shows the thumb, not the curved steer
    for (const p of pointers.values()) {
      if (p.kind === 'steer') { t.steer = touchSteer((p.x - p.x0) / PAD_RADIUS); padX = Math.max(-1, Math.min(1, (p.x - p.x0) / PAD_RADIUS)); padY = Math.max(-1, Math.min(1, (p.y0 - p.y) / (PAD_RADIUS * 0.6))); }
      else if (p.kind === 'tuck') t.tuck = 1;
      else if (p.kind === 'brake') t.brake = 1;
      else if (p.kind === 'jump') t.jump = true;
      else if (p.kind === 'trick') t.trick = true;
    }
    if (t.trick && Math.abs(padY) > 0.35) t.pitch = padY;                 // Trick held + the pad up / down: a flip
    knob.style.transform = `translate(${padX * 40}px, ${t.trick ? -t.pitch * 14 : 0}px)`;
    return t;
  }
  function readPad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const g = pads && [...pads].find((p) => p && p.connected);
    if (!g) return null;
    const ax = Math.abs(g.axes[0]) > DEADZONE ? g.axes[0] : 0;
    const ay = g.axes[1] || 0;
    return { steer: ax, tuck: Math.max(g.buttons[7]?.value || 0, g.buttons[0]?.pressed ? 1 : 0), brake: Math.max(g.buttons[6]?.value || 0, g.buttons[1]?.pressed ? 1 : 0), jump: !!g.buttons[2]?.pressed, push: ay < -0.5 ? 1 : 0, trick: !!g.buttons[3]?.pressed, pitch: Math.abs(ay) > 0.4 ? -ay : 0,
      spin: (g.buttons[5]?.pressed ? 1 : 0) - (g.buttons[4]?.pressed ? 1 : 0), pivot: padPivot(g) };
  }
  let padBumpers = 0;
  /** a bumper pressed (its edge, once per press): the ground 180 */
  function padPivot(g) { const b = (g.buttons[5]?.pressed ? 1 : 0) - (g.buttons[4]?.pressed ? 1 : 0); const edge = b && b !== padBumpers ? b : 0; padBumpers = b; return edge; }
  const held = (k) => KEYS[k].some((c) => down.has(c));
  return {
    state, ui,
    /** One frame of input; a scripted override (flows, bot) replaces everything. */
    read(override) {
      if (override) { Object.assign(state, { hard: false, spinKey: 0, flipKey: false, grabKey: 0, pivot: 0 }, override, { source: 'script' }); return state; }
      if (!enabled) { Object.assign(state, { steer: 0, tuck: 0, brake: 0, push: 0, jump: false, trick: false, pitch: 0, spinKey: 0, flipKey: false, grabKey: 0, pivot: 0 }); return state; }
      const t = readTouch(), p = readPad();
      const k = (held('right') ? 1 : 0) - (held('left') ? 1 : 0);
      state.steer = Math.abs(t.steer) > Math.abs(k) ? t.steer : (k || (p ? p.steer : 0));
      state.tuck = Math.max(held('tuck') ? 1 : 0, t.tuck, p ? p.tuck : 0);
      state.brake = Math.max(held('brake') ? 1 : 0, t.brake, p ? p.brake : 0);
      state.push = Math.max(held('push') ? 1 : 0, p ? p.push : 0);
      state.jump = held('jump') || t.jump || (p ? p.jump : false) || jumpLatch;
      jumpLatch = false;
      state.trick = trickMode && (held('trick') || t.trick || (p ? p.trick : false));
      state.pitch = trickMode ? ((held('push') ? 1 : 0) - (held('brake') ? 1 : 0) || t.pitch || (p ? p.pitch : 0)) : 0;
      const spinHeld = (held('spinR') ? 1 : 0) - (held('spinL') ? 1 : 0) || (p ? p.spin : 0);
      state.spinKey = trickMode ? spinHeld || spinLatch : 0;
      state.flipKey = trickMode && (held('flip') || flipLatch);
      state.grabKey = trickMode ? [1, 2, 3, 4].find((i) => held('grab' + i)) || 0 : 0;
      state.pivot = trickMode ? pivotLatch || (p ? p.pivot : 0) : 0;
      pivotLatch = 0; spinLatch = 0; flipLatch = false;
      state.source = usedTouch ? 'touch' : usedKeyboard ? 'keyboard' : 'none';
      state.hard = true;                     // round 7: a player's brake may become a hockey stop (scripted input never does)
      return state;
    },
    setEnabled(v) { enabled = v; if (!v) { pointers.clear(); jumpLatch = false; pivotLatch = 0; spinLatch = 0; flipLatch = false; } },
    isTouch: () => usedTouch,
    showTouch(v) { ui.hidden = !v; },
    /** Snow park / free ride: the trick button and the flip input (round 4A). */
    setTrick(on) { trickMode = !!on; ui.querySelector('[data-k="trick"]').hidden = !on; },
  };
}
