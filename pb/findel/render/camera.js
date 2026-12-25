/* The builder camera: a target on the ground, a distance and two angles. Pan sticks to the finger, pinch zooms and
 * twists, wheel zooms to the cursor, right/Shift/Alt drag or a sideways swipe on the trackpad turns, a flick glides on. A tap goes to onTap.
 * Keys: W A S D move, arrows walk and turn (Q E too), R F tilt, + - zoom, H home. Turning and zooming keep a followed plane in the picture;
 * whoever is left far outside the airport (the plane flew off, or was let go out there) is brought back by onHome.
 * Features: gentle smoothed follow (never hard-locked), ground + building roof clearance, prefers-reduced-motion
 * support (zero unsolicited/inertia motion), and immediate touch priority over any automatic flight or follow. */
const DEG = Math.PI / 180;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const turn = (a) => { let d = a % (2 * Math.PI); if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; return d; };
const TAP_MOVE = 10, TAP_MS = 450, GLIDE = 4.2;
const KEYS = new Set(['w', 'a', 's', 'd', 'q', 'e', 'r', 'f', '+', '=', '-', '_', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'pageup', 'pagedown']);
const MOVE_KEYS = new Set(['w', 'a', 's', 'd', 'arrowup', 'arrowdown']);
export const AIRPORT = { x: [-2100, 2100], z: [-700, 200] };      // the middle of the picture never rests outside this
const HOME_AFTER = 1500;      // ms without a touch out in the fields, then the camera goes home

export const FOV = 36;
export const LIMITS = { x: [-2500, 2700], z: [-900, 900], dist: [42, 1500] };

/** far away = steeper (a map), close = low (you stand on the apron and see the sky) */
export const elevation = (dist, tilt) => clamp(lerp(13, 38, clamp(Math.log(dist / 60) / Math.log(18), 0, 1)) * DEG + tilt, 5 * DEG, 80 * DEG);

export function createRig(THREE, { camera, canvas, groundY = () => 0, clearance = null, reducedMotion = null, onTap = () => {}, onMove = () => {}, onHome = () => {}, onUse = () => {}, onLost = () => {} }) {
  const goal = { x: 640, z: -330, yaw: -100 * DEG, tilt: 0, dist: 620, y: 0 }, cur = { ...goal };
  const speed = { x: 0, z: 0, yaw: 0 };
  const pointers = new Map(), keys = new Set();
  let flight = null, follow = null, gesture = null, tap = null, enabled = true, lastMove = 0;
  const mq = typeof reducedMotion === 'boolean' ? null : globalThis.window?.matchMedia?.('(prefers-reduced-motion: reduce)') || null;
  let reduced = typeof reducedMotion === 'boolean' ? reducedMotion : Boolean(mq?.matches);
  const onMotionChange = (e) => {
    reduced = Boolean(e?.matches);
    if (reduced) { speed.x = speed.z = speed.yaw = 0; if (flight) { Object.assign(goal, flight.to); flight = null; } follow = null; }
  };
  mq?.addEventListener?.('change', onMotionChange);

  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), hit = new THREE.Vector3(), tmp = new THREE.Vector3(), probe = new THREE.PerspectiveCamera(FOV, 1, 1, 9000);

  /* beyond the edge (the camera followed a plane out there) the way back is free, but nothing pulls the picture home at the first touch */
  const edge = (value, now, [lo, hi]) => clamp(value, Math.min(lo, now), Math.max(hi, now));
  const limit = (r) => { r.x = edge(r.x, cur.x, LIMITS.x); r.z = edge(r.z, cur.z, LIMITS.z); r.dist = clamp(r.dist, ...LIMITS.dist); r.tilt = clamp(r.tilt, -12 * DEG, 40 * DEG); return r; };
  function safeY(cx, cy, cz, tx, ty, tz) {
    if (clearance) return clearance.clampCamera(cx, cy, cz, tx, ty, tz);
    let y = Math.max(cy, (groundY(cx, cz) || 0) + 4);
    const dx = tx - cx, dz = tz - cz, d = Math.hypot(dx, dz);
    if (d > 10) {
      const f = 8 / d;
      const midFloor = (groundY(cx + dx * f, cz + dz * f) || 0) + 4;
      if (midFloor > y) y = midFloor;
    }
    return y;
  }
  function place(cam, r) {
    const e = elevation(r.dist, r.tilt), flat = Math.cos(e) * r.dist;
    const cx = r.x - Math.cos(r.yaw) * flat, cy = r.y + Math.sin(e) * r.dist, cz = r.z - Math.sin(r.yaw) * flat;
    const lookY = r.y + Math.min(9, r.dist * 0.03);
    cam.position.set(cx, safeY(cx, cy, cz, r.x, lookY, r.z), cz);
    cam.lookAt(r.x, lookY, r.z); cam.updateMatrixWorld(true);
  }
  function ground(sx, sy, y = cur.y) {
    const b = canvas.getBoundingClientRect();
    if (!(b.width > 0 && b.height > 0)) return null;
    ndc.set((sx - b.left) / b.width * 2 - 1, 1 - (sy - b.top) / b.height * 2); ray.setFromCamera(ndc, camera);
    const o = ray.ray.origin, d = ray.ray.direction;
    if (d.y > -0.02) return null;      // at the horizon a finger would throw the airport away
    return hit.copy(o).addScaledVector(d, (y - o.y) / d.y);
  }
  const at = { x: 0, z: 0 };
  function drag(ax, ay, bx, by) {
    const a = ground(ax, ay); if (!a) return null; at.x = a.x; at.z = a.z;
    const b = ground(bx, by); if (!b) return null;
    at.x -= b.x; at.z -= b.z; const l = Math.hypot(at.x, at.z), max = cur.dist * 0.4; if (l > max) { at.x *= max / l; at.z *= max / l; }
    return at;
  }
  const stick = () => { Object.assign(cur, { x: goal.x, z: goal.z, yaw: goal.yaw, tilt: goal.tilt, dist: goal.dist }); place(camera, cur); };
  const stop = () => { flight = null; speed.x = speed.z = speed.yaw = 0; };
  const away = (p) => p.x < AIRPORT.x[0] || p.x > AIRPORT.x[1] || p.z < AIRPORT.z[0] || p.z > AIRPORT.z[1];
  const outside = () => away(cur);
  const seen = { x: 0, z: 0, yaw: 0, dist: 1 };
  const mark = () => { seen.x = goal.x; seen.z = goal.z; seen.yaw = goal.yaw; seen.dist = goal.dist; };
  /** the player's hand is on the camera; `moved` = it was changed since mark(), so say how */
  const touched = (moved) => {
    lastMove = performance.now(); onMove(); if (!moved) return;
    if (goal.yaw !== seen.yaw) onUse('turn', goal.yaw - seen.yaw);
    if (goal.dist !== seen.dist) onUse('zoom', Math.log(goal.dist / seen.dist));
    else if (goal.yaw === seen.yaw) onUse('move', Math.hypot(goal.x - seen.x, goal.z - seen.z));
  };

  function begin() {
    const p = [...pointers.values()];
    if (p.length > 1) gesture = { kind: 'two', d: Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y), a: Math.atan2(p[1].y - p[0].y, p[1].x - p[0].x), x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2 };
    else gesture = p.length ? { kind: p[0].turn ? 'turn' : 'pan', x: p[0].x, y: p[0].y, t: performance.now() } : null;
  }
  const down = (e) => {
    if (!enabled) return;
    try { canvas.setPointerCapture(e.pointerId); } catch { /* a synthetic pointer */ }
    const isTurn = e.button === 1 || e.button === 2 || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, turn: isTurn });
    // Player touch takes immediate priority: cancel any auto-flight, glide, or pending shot timer at once
    stop();
    if (pointers.size > 1) follow = null;
    touched();
    tap = pointers.size === 1 ? { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), still: true } : null;
    begin();
  };
  const move = (e) => {
    const p = pointers.get(e.pointerId); if (!p || !gesture) return;
    p.x = e.clientX; p.y = e.clientY;
    if (tap && tap.still) { if (Math.hypot(p.x - tap.x, p.y - tap.y) <= TAP_MOVE) return; tap.still = false; gesture.x = p.x; gesture.y = p.y; }      // a wobbly finger is still a tap
    // Once the player is actively dragging/pinching/turning, cancel follow immediately
    if (gesture.kind !== 'turn') follow = null;
    mark();
    const now = performance.now();
    if (gesture.kind === 'pan') {
      const d = drag(gesture.x, gesture.y, p.x, p.y);
      if (d) {
        goal.x += d.x; goal.z += d.z; limit(goal);
        if (!reduced) {
          const dt = Math.max(0.008, (now - gesture.t) / 1000), k = Math.min(1, dt * 14);
          speed.x = lerp(speed.x, d.x / dt, k); speed.z = lerp(speed.z, d.z / dt, k);
        } else {
          speed.x = speed.z = 0;
        }
      }
      gesture.x = p.x; gesture.y = p.y; gesture.t = now;
    } else if (gesture.kind === 'turn') {
      goal.yaw += (p.x - gesture.x) * 0.0055; goal.tilt += (p.y - gesture.y) * 0.004; gesture.x = p.x; gesture.y = p.y; limit(goal);
    } else {
      const [a, b] = [...pointers.values()], d = Math.hypot(a.x - b.x, a.y - b.y), ang = Math.atan2(b.y - a.y, b.x - a.x), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      if (gesture.d > 12 && d > 12) goal.dist *= gesture.d / d;
      goal.yaw -= turn(ang - gesture.a); limit(goal); stick();
      const s = drag(gesture.x, gesture.y, mx, my); if (s) { goal.x += s.x; goal.z += s.z; limit(goal); }
      Object.assign(gesture, { d, a: ang, x: mx, y: my });
    }
    stick(); touched(true);
  };
  const up = (e) => {
    if (!pointers.delete(e.pointerId)) return;
    const now = performance.now();
    if (tap && tap.still && tap.id === e.pointerId && e.type === 'pointerup' && now - tap.t < TAP_MS) onTap(e.clientX, e.clientY);
    if (reduced || !gesture || gesture.kind !== 'pan' || now - gesture.t > 60 || follow) speed.x = speed.z = 0;
    tap = null; begin();
  };
  const wheel = (e) => {
    if (!enabled) return;
    e.preventDefault(); stop(); mark();
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY) && !e.ctrlKey) { goal.yaw += clamp(e.deltaX, -120, 120) * 0.0035; touched(true); return; }
    const a = follow ? null : ground(e.clientX, e.clientY), ax = a && a.x, az = a && a.z;
    goal.dist *= Math.exp(clamp(e.deltaY, -240, 240) * (e.ctrlKey ? 0.01 : 0.0014)); limit(goal); stick();
    const b = a && ground(e.clientX, e.clientY);
    if (b) { goal.x += clamp(ax - b.x, -400, 400); goal.z += clamp(az - b.z, -400, 400); limit(goal); stick(); }
    touched(true);
  };
  /* Safari reports a pinch or a twist on the trackpad as its own gesture; on a touch screen the fingers are already handled above */
  let pinch = null;
  const gestureStart = (e) => { e.preventDefault(); if (!enabled || pointers.size) return; stop(); pinch = { scale: 1, rotation: 0 }; };
  const gestureChange = (e) => {
    e.preventDefault(); if (!enabled || !pinch || pointers.size || !(e.scale > 0)) return;
    mark(); goal.dist *= pinch.scale / e.scale; goal.yaw -= (e.rotation - pinch.rotation) * DEG; pinch.scale = e.scale; pinch.rotation = e.rotation; limit(goal); touched(true);
  };
  const gestureEnd = (e) => { e.preventDefault(); pinch = null; };
  const typing = (t) => t && /^(input|textarea|select)$/i.test(t.tagName || '');
  const keydown = (e) => { const k = e.key.toLowerCase(); if (!enabled || typing(e.target) || e.metaKey || e.ctrlKey) return; if (k === 'h' || k === 'home') { touched(); onHome(); return; } if (!KEYS.has(k)) return; if (MOVE_KEYS.has(k) && outside()) { touched(); onHome(); return; } keys.add(k); stop(); touched(); if (k.length > 2) e.preventDefault(); };
  const keyup = (e) => { if (e.key === 'Meta') keys.clear(); else keys.delete(e.key.toLowerCase()); };      // a Mac never reports the other key while Cmd is down
  const clear = () => { keys.clear(); pointers.clear(); gesture = tap = null; speed.x = speed.z = speed.yaw = 0; };
  const onHidden = () => { if (document.hidden) clear(); };
  const noMenu = (e) => e.preventDefault();
  canvas.addEventListener('pointerdown', down); canvas.addEventListener('pointermove', move); canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', wheel, { passive: false }); canvas.addEventListener('contextmenu', noMenu);
  canvas.addEventListener('gesturestart', gestureStart); canvas.addEventListener('gesturechange', gestureChange); canvas.addEventListener('gestureend', gestureEnd);
  addEventListener('keydown', keydown); addEventListener('keyup', keyup); addEventListener('blur', clear);
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onHidden);

  function keyStep(dt) {
    if (!keys.size) return;
    const on = (...k) => (k.some((x) => keys.has(x)) ? 1 : 0), v = goal.dist * 0.85 * dt, c = Math.cos(goal.yaw), s = Math.sin(goal.yaw);
    const f = on('w', 'arrowup') - on('s', 'arrowdown'), r = on('d') - on('a');
    if (f || r) follow = null;
    mark();
    goal.x += (c * f - s * r) * v; goal.z += (s * f + c * r) * v; goal.yaw += (on('e', 'arrowright') - on('q', 'arrowleft')) * 1.5 * dt; goal.tilt += (on('r') - on('f')) * 0.6 * dt;
    goal.dist *= Math.exp((on('-', '_', 'pagedown') - on('+', '=', 'pageup')) * 1.3 * dt); limit(goal); touched(true);
  }

  const api = {
    goal, cur, ground,
    get busy() { return pointers.size > 0 || performance.now() - lastMove < 2500; },
    get following() { return follow ? follow.id : null; },
    get flying() { return !!flight; },
    get reducedMotion() { return reduced; },
    set enabled(on) { enabled = on; if (!on) { clear(); stop(); } }, get enabled() { return enabled; },
    jump(p) { stop(); follow = null; Object.assign(goal, p); limit(goal); goal.y = groundY(goal.x, goal.z); Object.assign(cur, goal); place(camera, cur); },
    flyTo(p, seconds = 1.4, ease = 'both') {
      if (reduced) { api.jump(p); return; }
      stop(); follow = null; flight = { t: 0, d: Math.max(0.05, seconds), ease, from: { ...cur }, to: limit({ ...goal, ...p }) };
    },
    /** get(out) writes x, z (and y) of the thing to follow; returns false when gone. Reduced motion frames once without chasing. */
    follow(id, get, dist, snap = false, keep = snap) {
      stop();
      const out = { x: cur.x, y: 0, z: cur.z };
      if (dist) goal.dist = clamp(dist, ...LIMITS.dist);
      if (reduced) {
        follow = null;
        if (get(out) !== false) {
          goal.x = out.x; goal.z = out.z; goal.y = out.y || groundY(out.x, out.z);
          limit(goal); Object.assign(cur, goal); place(camera, cur);
        }
        return;
      }
      follow = { id, get, out, k: snap ? 0.6 : 0, keep };      // keep: the opening, or the player himself, may meet a plane out there
      if (snap && get(out) !== false) {
        goal.x = out.x; goal.z = out.z; goal.y = out.y || 0;
        Object.assign(cur, goal);
        place(camera, cur);
      }
    },
    unfollow() { follow = null; },
    /** the pose that shows all the points; of the given directions the one that needs the least distance */
    frame(points, { yaws = [-95, -70, -120, -35, -150], margin = 0.86, top = 0.8, bottom = margin, tilt = 0 } = {}) {
      const aspect = Math.max(0.3, canvas.clientWidth / Math.max(1, canvas.clientHeight)); probe.aspect = aspect; probe.updateProjectionMatrix();
      const x = (Math.min(...points.map((p) => p.x)) + Math.max(...points.map((p) => p.x))) / 2, z = (Math.min(...points.map((p) => p.z)) + Math.max(...points.map((p) => p.z))) / 2;
      let best = null;
      yaws.forEach((deg, i) => {
        const r = { x, z, y: 0, yaw: deg * DEG, tilt, dist: 0 };
        const fits = (d) => { r.dist = d; place(probe, r); return points.every((p) => { tmp.set(p.x, 0, p.z).project(probe); return Math.abs(tmp.x) < margin && tmp.y > -bottom && tmp.y < top && tmp.z < 1; }); };
        let lo = LIMITS.dist[0], hi = LIMITS.dist[1]; for (let k = 0; k < 14; k++) { const m = (lo + hi) / 2; if (fits(m)) hi = m; else lo = m; }
        const cost = hi * (1 + i * 0.04); if (!best || cost < best.cost) best = { cost, pose: { x, z, yaw: r.yaw, tilt, dist: hi } };
      });
      return best.pose;
    },
    update(rawDt) {
      if (!Number.isFinite(rawDt) || rawDt <= 0) return;
      const dt = clamp(rawDt, 0, 0.1);
      keyStep(dt);
      if (pointers.size > 0) {
        // Player's fingers have exclusive control while touching the screen
        place(camera, cur);
        return;
      }
      if (flight) {
        flight.t += dt; const k = clamp(flight.t / flight.d, 0, 1), e = flight.ease === 'out' ? 1 - (1 - k) ** 3 : k * k * k * (k * (k * 6 - 15) + 10), A = flight.from, B = flight.to;
        goal.x = lerp(A.x, B.x, e); goal.z = lerp(A.z, B.z, e); goal.dist = Math.exp(lerp(Math.log(A.dist), Math.log(B.dist), e)); goal.yaw = A.yaw + turn(B.yaw - A.yaw) * e; goal.tilt = lerp(A.tilt, B.tilt, e);
        Object.assign(cur, { x: goal.x, z: goal.z, dist: goal.dist, yaw: goal.yaw, tilt: goal.tilt }); if (k >= 1) flight = null;
      } else {
        if (!reduced && Math.abs(speed.x) + Math.abs(speed.z) > 0.5) {
          goal.x += speed.x * dt; goal.z += speed.z * dt; const k = Math.exp(-dt * GLIDE); speed.x *= k; speed.z *= k; limit(goal);
        } else {
          speed.x = speed.z = 0;
        }
        const a = reduced ? 1 : 1 - Math.exp(-dt * (follow ? 5 : 9));
        cur.x += (goal.x - cur.x) * a; cur.z += (goal.z - cur.z) * a; cur.yaw += turn(goal.yaw - cur.yaw) * a; cur.dist += (goal.dist - cur.dist) * a; cur.tilt += (goal.tilt - cur.tilt) * a;
      }
      let y = groundY(cur.x, cur.z);
      if (follow) {
        const gone = follow.get(follow.out) === false;
        if (!gone && !away(follow.out)) follow.keep = false;
        if (gone || (!follow.keep && away(follow.out))) { follow = null; onLost(); }
        else {
          // Gentle continuous tracking: smoothly ramps up and never hard-locks (k never snaps to 1)
          follow.k = Math.min(1, follow.k + dt * 0.45);
          const k = 1 - Math.exp(-dt * (1.2 + 2.8 * follow.k));
          goal.x = cur.x += (follow.out.x - cur.x) * k;
          goal.z = cur.z += (follow.out.z - cur.z) * k;
          y = follow.out.y || 0;
        }
      }
      if (enabled && !follow && !flight && outside() && performance.now() - lastMove > HOME_AFTER) { lastMove = performance.now(); onHome(); }
      cur.y += (y - cur.y) * (reduced ? 1 : 1 - Math.exp(-dt * 3.2)); goal.y = cur.y;
      place(camera, cur);
    },
    dispose() {
      canvas.removeEventListener('pointerdown', down); canvas.removeEventListener('pointermove', move); canvas.removeEventListener('pointerup', up); canvas.removeEventListener('pointercancel', up);
      canvas.removeEventListener('wheel', wheel); canvas.removeEventListener('contextmenu', noMenu);
      canvas.removeEventListener('gesturestart', gestureStart); canvas.removeEventListener('gesturechange', gestureChange); canvas.removeEventListener('gestureend', gestureEnd);
      removeEventListener('keydown', keydown); removeEventListener('keyup', keyup); removeEventListener('blur', clear);
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onHidden);
      mq?.removeEventListener?.('change', onMotionChange);
    },
  };
  return api;
}
