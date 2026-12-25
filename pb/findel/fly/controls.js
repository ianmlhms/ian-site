/* Findel, fly part: fingers, mouse, keys and gamepad become one input object (see neutralInput in session.js).
 * The stick appears where the finger lands. Easy: finger up = fly up. Real: like a yoke, finger down = nose up. */
import { clamp, FLAP_STEPS, DEG } from "./config.js";
import { neutralInput } from "./session.js";

const curve = (v) => Math.sign(v) * Math.min(1, Math.abs(v)) ** 1.35;
const KEYS = { ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right", ArrowUp: "up", KeyW: "up", ArrowDown: "down", KeyS: "down", Space: "brake", KeyB: "brake", Comma: "rudderL", Period: "rudderR", KeyE: "more", PageUp: "more", KeyQ: "less", PageDown: "less" };

export function createControls({ pad, knob, base, brake, throttle, onKey }) {
  const input = neutralInput(), held = new Set(), stick = { x: 0, y: 0 }, soft = { x: 0, y: 0 };
  let easy = true, finger = null, brakeFinger = null, ox = 0, oy = 0, radius = 78, braking = false, lever = null, active = false, off = [];
  const on = (el, type, fn, opts) => { el.addEventListener(type, fn, opts); off.push(() => el.removeEventListener(type, fn, opts)); };
  const capture = (el, id) => { try { el.setPointerCapture?.(id); } catch { /* synthetic or ended pointer */ } };

  const place = (el, x, y) => { el.style.transform = `translate(${x}px,${y}px)`; };
  function rest() { const r = pad.getBoundingClientRect(); base.classList.remove("on"); const wide = r.width > r.height; place(base, r.width * (wide ? (easy ? 0.14 : 0.72) : easy ? 0.3 : 0.5), r.height - (wide ? 110 : Math.min(190, r.height * 0.2))); place(knob, 0, 0); }
  function releaseAll() { held.clear(); finger = null; brakeFinger = null; braking = false; lever = null; stick.x = stick.y = soft.x = soft.y = 0; rest(); }

  on(pad, "pointerdown", (e) => {
    if (finger !== null || !active) return;
    finger = e.pointerId; capture(pad, e.pointerId);
    const r = pad.getBoundingClientRect(); radius = clamp(Math.min(r.width, r.height) * 0.15, 58, 96); base.style.setProperty("--r", `${radius}px`);
    ox = e.clientX - r.left; oy = e.clientY - r.top; base.classList.add("on"); place(base, ox, oy); place(knob, 0, 0); stick.x = stick.y = 0;
    input.touched = true; e.preventDefault();
  });
  on(pad, "pointermove", (e) => {
    if (e.pointerId !== finger) return;
    const r = pad.getBoundingClientRect(); let dx = e.clientX - r.left - ox, dy = e.clientY - r.top - oy;
    const d = Math.hypot(dx, dy);
    if (d > radius) { ox += dx * (1 - radius / d); oy += dy * (1 - radius / d); dx *= radius / d; dy *= radius / d; place(base, ox, oy); }   // the base follows a long thumb
    place(knob, dx, dy); stick.x = curve(dx / radius); stick.y = curve(-dy / radius);
  });
  const letGo = (e) => { if (e.pointerId === finger) { finger = null; stick.x = stick.y = 0; rest(); } };
  on(pad, "pointerup", letGo); on(pad, "pointercancel", letGo); on(pad, "lostpointercapture", letGo);

  on(brake, "pointerdown", (e) => { if (!active) return; brakeFinger = e.pointerId; braking = true; capture(brake, e.pointerId); e.preventDefault(); });
  for (const t of ["pointerup", "pointercancel", "lostpointercapture"]) on(brake, t, (e) => { if (brakeFinger === null || e.pointerId === brakeFinger) { brakeFinger = null; braking = false; } });

  const pull = (e) => { const r = throttle.getBoundingClientRect(); if (r.height > 44) setThrottle(1 - (e.clientY - r.top - 22) / (r.height - 44)); };
  on(throttle, "pointerdown", (e) => { if (!active || easy) return; lever = e.pointerId; capture(throttle, e.pointerId); pull(e); e.preventDefault(); });
  on(throttle, "pointermove", (e) => { if (e.pointerId === lever) pull(e); });
  for (const t of ["pointerup", "pointercancel", "lostpointercapture"]) on(throttle, t, (e) => { if (lever === null || e.pointerId === lever) lever = null; });
  function setThrottle(v) { input.throttle = clamp(v, 0, 1); throttle.style.setProperty("--v", input.throttle); throttle.setAttribute("aria-valuenow", Math.round(input.throttle * 100)); }

  const typing = (e) => /^(input|textarea|select)$/i.test(e.target?.tagName || "");
  on(window, "keydown", (e) => {
    if (typing(e) || e.metaKey || e.ctrlKey || e.altKey) return;
    if (!active) {
      if ((e.code === "Escape" || e.code === "Enter") && !e.repeat && onKey(e.code, e.shiftKey)) e.preventDefault();
      return;
    }
    const k = KEYS[e.code];
    if (k) { if (k === "brake" && e.target?.tagName === "BUTTON") return; held.add(k); input.touched = true; e.preventDefault(); return; }
    if (!e.repeat && onKey(e.code, e.shiftKey)) e.preventDefault();
  });
  on(window, "keyup", (e) => { const k = KEYS[e.code]; if (k) held.delete(k); });
  on(window, "blur", releaseAll);
  if (typeof document !== "undefined") on(document, "visibilitychange", () => { if (document.hidden) releaseAll(); });

  let padKeys = 0;
  function gamepad() {
    const g = navigator.getGamepads?.().find?.((p) => p?.connected && p.mapping === "standard");
    if (!g) return null;
    const dead = (v) => (Math.abs(v) < 0.12 ? 0 : v), x = dead(g.axes[0]), y = dead(g.axes[1]);
    if (!easy && (g.buttons[7].value > 0.05 || g.buttons[6].value > 0.05)) setThrottle(input.throttle + (g.buttons[7].value - g.buttons[6].value) * 0.01);
    const now = (g.buttons[2].pressed ? 1 : 0) | (g.buttons[3].pressed ? 2 : 0) | (g.buttons[1].pressed ? 4 : 0), fresh = now & ~padKeys; padKeys = now;
    if (fresh & 1) onKey("KeyG"); if (fresh & 2) onKey("KeyF"); if (fresh & 4) onKey("KeyV");
    if (x || y) input.touched = true;
    return { x: curve(x), y: curve(-y), brake: g.buttons[0].pressed, rudder: (g.buttons[5].pressed ? 1 : 0) - (g.buttons[4].pressed ? 1 : 0) };
  }

  /** Reads everything once a frame. Keys and thumbs are eased a little, so nothing jerks. */
  function read(dt) {
    const stepDt = Number.isFinite(dt) && dt > 0 ? Math.min(0.1, dt) : 0;
    const pad1 = gamepad();
    const kx = (held.has("right") ? 1 : 0) - (held.has("left") ? 1 : 0), ky = (held.has("up") ? 1 : 0) - (held.has("down") ? 1 : 0);
    const tx = clamp(stick.x + kx + (pad1?.x || 0), -1, 1), ty = clamp(stick.y + ky + (pad1?.y || 0), -1, 1);
    const rate = 1 - Math.exp(-stepDt * (finger !== null || pad1 ? 16 : 7));
    soft.x += (tx - soft.x) * rate; soft.y += (ty - soft.y) * rate;
    input.x = Math.abs(soft.x) < 0.004 ? 0 : soft.x; input.y = (easy ? 1 : -1) * (Math.abs(soft.y) < 0.004 ? 0 : soft.y);
    input.brake = braking || held.has("brake") || pad1?.brake ? 1 : 0;
    input.rudder = clamp((held.has("rudderR") ? 1 : 0) - (held.has("rudderL") ? 1 : 0) + (pad1?.rudder || 0), -1, 1);
    if (!easy) { const d = (held.has("more") ? 1 : 0) - (held.has("less") ? 1 : 0); if (d) setThrottle(input.throttle + d * stepDt * 0.5); }
    return input;
  }

  return {
    input, read,
    reset(isEasy) { easy = isEasy; active = true; Object.assign(input, neutralInput(), { touched: false }); releaseAll(); setThrottle(0.42); },
    stop() { active = false; releaseAll(); },
    flaps(step) { input.flaps = clamp(input.flaps + step, 0, FLAP_STEPS.length - 1); },
    gear() { input.gear = !input.gear; },
    trim(step) { input.trim = clamp(input.trim + step * 0.5 * DEG, -4 * DEG, 10 * DEG); },
    rest, dispose() { off.forEach((f) => f()); off = []; },
  };
}
