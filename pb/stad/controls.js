// Hands on foot: keys and mouse, or a thumb stick, a swipe to look, one action button and one to run.
// In the car the pedals and the wheel of Lux Roam's input.js take over; looking round stays here.
const KEYS = { up: ['KeyW', 'ArrowUp'], down: ['KeyS', 'ArrowDown'], left: ['KeyA'], right: ['KeyD'], turnLeft: ['ArrowLeft'], turnRight: ['ArrowRight'], run: ['ShiftLeft', 'ShiftRight'] };
const USE = ['KeyE', 'KeyF'],
  TURN = 2.1, // rad/s with the arrow keys
  MOUSE = 0.0052, // rad per pixel
  FINGER = 0.0075,
  STICK = 52, // px to the edge of the stick
  FULL = 0.92, // the stick at its edge runs
  TAP = 8; // px a finger may move and still tap
const coarse = matchMedia('(pointer:coarse)');

export function createControls({ view, root, onUse, onLook, labels }) {
  const held = new Set(),
    looks = new Map(),
    ui = document.createElement('div');
  ui.id = 'walkControls';
  ui.hidden = true;
  ui.innerHTML = `<div class="stickArea"><div class="stick"><div></div></div></div><button type="button" class="runButton" aria-pressed="false"><svg viewBox="0 0 24 24"><circle cx="15" cy="4" r="2"/><path d="M4 12l4-4 5 1-3 6 4 2-1 5M10 15l-2 4H4M13 9l2 3h4"/></svg><small></small></button>`;
  root.append(ui);
  const area = ui.querySelector('.stickArea'),
    stick = ui.querySelector('.stick'),
    knob = stick.firstElementChild,
    runButton = ui.querySelector('.runButton');
  let thumb = null,
    running = false,
    blocked = true,
    touched = coarse.matches;
  const input = { x: 0, y: 0, run: false };

  function letGo() {
    thumb = null;
    stick.classList.remove('on');
    knob.style.transform = stick.style.transform = '';
  }
  function release() {
    held.clear();
    looks.clear();
    letGo();
  }
  addEventListener('keydown', (e) => {
    if (/input|textarea|select/i.test(e.target?.tagName || '')) return;
    if (USE.includes(e.code) && !e.repeat && !blocked) onUse();
    if (e.code.startsWith('Shift') || Object.values(KEYS).flat().includes(e.code)) held.add(e.code);
    if (!blocked && e.code.startsWith('Arrow')) e.preventDefault();
    touched = false;
  });
  addEventListener('keyup', (e) => held.delete(e.code));
  addEventListener('blur', release);

  view.addEventListener('pointerdown', (e) => {
    if (blocked) return;
    touched = e.pointerType === 'touch';
    looks.set(e.pointerId, { x: e.clientX, y: e.clientY, way: 0 });
    try {
      view.setPointerCapture(e.pointerId);
    } catch {
      /* a pointer made by a test */
    }
  });
  view.addEventListener('pointermove', (e) => {
    const p = looks.get(e.pointerId);
    if (!p) return;
    const k = e.pointerType === 'touch' ? FINGER : MOUSE,
      dx = e.clientX - p.x,
      dy = e.clientY - p.y;
    p.way += Math.hypot(dx, dy);
    p.x = e.clientX;
    p.y = e.clientY;
    if (p.way > TAP || e.pointerType !== 'touch') onLook(dx * k, dy * k * 0.8);
  });
  for (const type of ['pointerup', 'pointercancel']) view.addEventListener(type, (e) => looks.delete(e.pointerId));
  view.addEventListener('contextmenu', (e) => e.preventDefault());

  // The stick stands where the thumb comes down.
  area.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    touched = true;
    const r = stick.getBoundingClientRect();
    thumb = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0 };
    stick.style.transform = `translate(${e.clientX - r.left - r.width / 2}px, ${e.clientY - r.top - r.height / 2}px)`;
    stick.classList.add('on');
    try {
      area.setPointerCapture(e.pointerId);
    } catch {
      /* a pointer made by a test */
    }
  });
  area.addEventListener('pointermove', (e) => {
    if (thumb?.id !== e.pointerId) return;
    const dx = e.clientX - thumb.x,
      dy = e.clientY - thumb.y,
      l = Math.max(1, Math.hypot(dx, dy) / STICK);
    thumb.dx = dx / l / STICK;
    thumb.dy = dy / l / STICK;
    knob.style.transform = `translate(${dx / l}px, ${dy / l}px)`;
  });
  for (const type of ['pointerup', 'pointercancel'])
    area.addEventListener(type, (e) => {
      if (thumb?.id === e.pointerId) letGo();
    });
  // Safari now and then forgets to end a pointer: without a finger on the glass nobody walks.
  for (const type of ['touchend', 'touchcancel']) addEventListener(type, (e) => e.touches.length || letGo());
  ui.addEventListener('contextmenu', (e) => e.preventDefault());
  ui.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false }); // an iPad otherwise selects the text on a long press
  const run = (value) => {
    running = value;
    runButton.setAttribute('aria-pressed', String(value));
  };
  runButton.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    run(!running);
  });

  const pad = () => [...(navigator.getGamepads?.() || [])].find((p) => p?.connected);
  const has = (k) => (KEYS[k].some((code) => held.has(code)) ? 1 : 0);
  return {
    read(dt) {
      if (blocked) return Object.assign(input, { x: 0, y: 0, run: false });
      input.x = has('right') - has('left');
      input.y = has('up') - has('down');
      input.run = has('run') > 0;
      const turn = has('turnRight') - has('turnLeft');
      if (turn) onLook(turn * TURN * dt, 0);
      if (thumb) {
        const far = Math.hypot(thumb.dx, thumb.dy);
        input.x = thumb.dx;
        input.y = -thumb.dy;
        input.run = running || far > FULL + 0.06;
      }
      const g = pad();
      if (g && Math.hypot(g.axes[0], g.axes[1]) > 0.18) {
        input.x = g.axes[0];
        input.y = -g.axes[1];
        input.run = g.buttons[0]?.pressed || g.buttons[7]?.pressed;
      }
      if (g && Math.hypot(g.axes[2] || 0, g.axes[3] || 0) > 0.15) onLook(g.axes[2] * 2.6 * dt, g.axes[3] * 1.6 * dt);
      const l = Math.hypot(input.x, input.y);
      if (l > 1) {
        input.x /= l;
        input.y /= l;
      }
      return input;
    },
    block(value) {
      blocked = value;
      if (value) release();
    },
    show(value) {
      ui.hidden = !value;
    },
    label() {
      runButton.querySelector('small').textContent = labels.run;
      runButton.setAttribute('aria-label', labels.run);
    },
    stopRun: () => run(false),
    get touch() {
      return touched;
    },
  };
}
