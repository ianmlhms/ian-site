/* The builder camera: a target on the ground, a distance and two angles. Pan sticks to the finger, pinch zooms and twists, wheel zooms to the cursor,
 * right drag / Alt drag turns, keys do all of it, a flick glides on. A tap (short, still) goes to onTap. It can follow a plane, fly to a place and frame
 * a set of points. x along the runway, z to the south-east; yaw = the direction the camera looks (0 = +x, positive towards +z). */
const DEG = Math.PI / 180;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const turn = (a) => { let d = a % (2 * Math.PI); if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; return d; };
const TAP_MOVE = 10, TAP_MS = 450, GLIDE = 4.2;
const KEYS = new Set(['w', 'a', 's', 'd', 'q', 'e', 'r', 'f', '+', '=', '-', '_', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'pageup', 'pagedown']);

export const FOV = 36;
export const LIMITS = { x: [-2500, 2700], z: [-900, 900], dist: [42, 1500] };

/** far away = steeper (a map), close = low (you stand on the apron and see the sky) */
export const elevation = (dist, tilt) => clamp(lerp(13, 38, clamp(Math.log(dist / 60) / Math.log(18), 0, 1)) * DEG + tilt, 5 * DEG, 80 * DEG);

export function createRig(THREE, { camera, canvas, groundY = () => 0, onTap = () => {}, onMove = () => {} }) {
  const goal = { x: 640, z: -330, yaw: -100 * DEG, tilt: 0, dist: 620, y: 0 }, cur = { ...goal };
  const speed = { x: 0, z: 0, yaw: 0 };
  const pointers = new Map(), keys = new Set();
  let flight = null, follow = null, gesture = null, tap = null, enabled = true, lastMove = 0;
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), hit = new THREE.Vector3(), tmp = new THREE.Vector3(), probe = new THREE.PerspectiveCamera(FOV, 1, 1, 9000);

  /* beyond the edge (the camera followed a plane out there) the way back is free, but nothing pulls the picture home at the first touch */
  const edge = (value, now, [lo, hi]) => clamp(value, Math.min(lo, now), Math.max(hi, now));
  const limit = (r) => { r.x = edge(r.x, cur.x, LIMITS.x); r.z = edge(r.z, cur.z, LIMITS.z); r.dist = clamp(r.dist, ...LIMITS.dist); r.tilt = clamp(r.tilt, -12 * DEG, 40 * DEG); return r; };
  function place(cam, r) {
    const e = elevation(r.dist, r.tilt), flat = Math.cos(e) * r.dist;
    cam.position.set(r.x - Math.cos(r.yaw) * flat, r.y + Math.sin(e) * r.dist, r.z - Math.sin(r.yaw) * flat);
    const floor = groundY(cam.position.x, cam.position.z) + 3; if (cam.position.y < floor) cam.position.y = floor;
    cam.lookAt(r.x, r.y + Math.min(9, r.dist * 0.03), r.z); cam.updateMatrixWorld(true);
  }
  function ground(sx, sy, y = cur.y) {
    const b = canvas.getBoundingClientRect();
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
  const touched = () => { lastMove = performance.now(); onMove(); };

  function begin() {
    const p = [...pointers.values()];
    if (p.length > 1) gesture = { kind: 'two', d: Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y), a: Math.atan2(p[1].y - p[0].y, p[1].x - p[0].x), x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2 };
    else gesture = p.length ? { kind: p[0].turn ? 'turn' : 'pan', x: p[0].x, y: p[0].y, t: performance.now() } : null;
  }
  const down = (e) => {
    if (!enabled) return;
    try { canvas.setPointerCapture(e.pointerId); } catch { /* a synthetic pointer */ }
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, turn: e.button === 1 || e.button === 2 || e.altKey || e.ctrlKey || e.metaKey });
    stop(); tap = pointers.size === 1 ? { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), still: true } : null;
    begin();
  };
  const move = (e) => {
    const p = pointers.get(e.pointerId); if (!p || !gesture) return;
    p.x = e.clientX; p.y = e.clientY;
    if (tap && tap.still) { if (Math.hypot(p.x - tap.x, p.y - tap.y) <= TAP_MOVE) return; tap.still = false; gesture.x = p.x; gesture.y = p.y; }      // a wobbly finger is still a tap
    const now = performance.now();
    if (gesture.kind === 'pan') {
      const d = drag(gesture.x, gesture.y, p.x, p.y);
      if (d) {
        follow = null; goal.x += d.x; goal.z += d.z; limit(goal);
        const dt = Math.max(0.008, (now - gesture.t) / 1000), k = Math.min(1, dt * 14);
        speed.x = lerp(speed.x, d.x / dt, k); speed.z = lerp(speed.z, d.z / dt, k);
      }
      gesture.x = p.x; gesture.y = p.y; gesture.t = now;
    } else if (gesture.kind === 'turn') {
      goal.yaw += (p.x - gesture.x) * 0.0055; goal.tilt += (p.y - gesture.y) * 0.004; gesture.x = p.x; gesture.y = p.y; limit(goal);
    } else {
      const [a, b] = [...pointers.values()], d = Math.hypot(a.x - b.x, a.y - b.y), ang = Math.atan2(b.y - a.y, b.x - a.x), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      if (gesture.d > 12 && d > 12) goal.dist *= gesture.d / d;
      goal.yaw -= turn(ang - gesture.a); limit(goal); stick();
      const s = drag(gesture.x, gesture.y, mx, my); if (s && !follow) { goal.x += s.x; goal.z += s.z; limit(goal); }
      Object.assign(gesture, { d, a: ang, x: mx, y: my });
    }
    stick(); touched();
  };
  const up = (e) => {
    if (!pointers.delete(e.pointerId)) return;
    const now = performance.now();
    if (tap && tap.still && tap.id === e.pointerId && e.type === 'pointerup' && now - tap.t < TAP_MS) onTap(e.clientX, e.clientY);
    if (!gesture || gesture.kind !== 'pan' || now - gesture.t > 60 || follow) speed.x = speed.z = 0;
    tap = null; begin();
  };
  const wheel = (e) => {
    if (!enabled) return;
    e.preventDefault(); stop();
    const a = ground(e.clientX, e.clientY), ax = a && a.x, az = a && a.z;
    goal.dist *= Math.exp(clamp(e.deltaY, -240, 240) * (e.ctrlKey ? 0.01 : 0.0014)); limit(goal); stick();
    const b = a && ground(e.clientX, e.clientY);
    if (b && !follow) { goal.x += clamp(ax - b.x, -400, 400); goal.z += clamp(az - b.z, -400, 400); limit(goal); stick(); }
    touched();
  };
  const typing = (t) => t && /^(input|textarea|select)$/i.test(t.tagName || '');
  const keydown = (e) => { const k = e.key.toLowerCase(); if (!enabled || typing(e.target) || e.metaKey || e.ctrlKey || !KEYS.has(k)) return; keys.add(k); flight = null; if (k.length > 2) e.preventDefault(); };
  const keyup = (e) => keys.delete(e.key.toLowerCase());
  const clear = () => { keys.clear(); pointers.clear(); gesture = tap = null; };
  const noMenu = (e) => e.preventDefault();
  canvas.addEventListener('pointerdown', down); canvas.addEventListener('pointermove', move); canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', wheel, { passive: false }); canvas.addEventListener('contextmenu', noMenu);
  addEventListener('keydown', keydown); addEventListener('keyup', keyup); addEventListener('blur', clear);

  function keyStep(dt) {
    if (!keys.size) return;
    const on = (...k) => (k.some((x) => keys.has(x)) ? 1 : 0), v = goal.dist * 0.85 * dt, c = Math.cos(goal.yaw), s = Math.sin(goal.yaw);
    const f = on('w', 'arrowup') - on('s', 'arrowdown'), r = on('d', 'arrowright') - on('a', 'arrowleft');
    if (f || r) follow = null;
    goal.x += (c * f - s * r) * v; goal.z += (s * f + c * r) * v; goal.yaw += (on('e') - on('q')) * 1.3 * dt; goal.tilt += (on('r') - on('f')) * 0.6 * dt;
    goal.dist *= Math.exp((on('-', '_', 'pagedown') - on('+', '=', 'pageup')) * 1.3 * dt); limit(goal); touched();
  }

  const api = {
    goal, cur, ground,
    get busy() { return pointers.size > 0 || performance.now() - lastMove < 2500; },
    get following() { return follow ? follow.id : null; },
    get flying() { return !!flight; },
    set enabled(on) { enabled = on; if (!on) { clear(); stop(); } }, get enabled() { return enabled; },
    jump(p) { stop(); follow = null; Object.assign(goal, p); limit(goal); goal.y = groundY(goal.x, goal.z); Object.assign(cur, goal); place(camera, cur); },
    flyTo(p, seconds = 1.4, ease = 'both') { stop(); follow = null; flight = { t: 0, d: seconds, ease, from: { ...cur }, to: limit({ ...goal, ...p }) }; },
    /** get(out) writes x, z (and y) of the thing to follow; it returns false when the thing is gone. snap: be there at once */
    follow(id, get, dist, snap = false) {
      stop(); follow = { id, get, out: { x: cur.x, y: 0, z: cur.z }, k: snap ? 1 : 0 }; if (dist) goal.dist = clamp(dist, ...LIMITS.dist);
      if (snap && get(follow.out) !== false) Object.assign(cur, goal, { y: follow.out.y || 0 });
    },
    unfollow() { follow = null; },
    /** the pose that shows all the points; of the given directions the one that needs the least distance (portrait screens look along the runway, wide ones across it) */
    frame(points, { yaws = [-95, -70, -120, -35, -150], margin = 0.86, top = 0.8, tilt = 0 } = {}) {
      const aspect = Math.max(0.3, canvas.clientWidth / Math.max(1, canvas.clientHeight)); probe.aspect = aspect; probe.updateProjectionMatrix();
      const x = (Math.min(...points.map((p) => p.x)) + Math.max(...points.map((p) => p.x))) / 2, z = (Math.min(...points.map((p) => p.z)) + Math.max(...points.map((p) => p.z))) / 2;
      let best = null;
      yaws.forEach((deg, i) => {
        const r = { x, z, y: 0, yaw: deg * DEG, tilt, dist: 0 };
        const fits = (d) => { r.dist = d; place(probe, r); return points.every((p) => { tmp.set(p.x, 0, p.z).project(probe); return Math.abs(tmp.x) < margin && tmp.y > -margin && tmp.y < top && tmp.z < 1; }); };
        let lo = LIMITS.dist[0], hi = LIMITS.dist[1]; for (let k = 0; k < 14; k++) { const m = (lo + hi) / 2; if (fits(m)) hi = m; else lo = m; }
        const cost = hi * (1 + i * 0.04); if (!best || cost < best.cost) best = { cost, pose: { x, z, yaw: r.yaw, tilt, dist: hi } };
      });
      return best.pose;
    },
    update(dt) {
      keyStep(dt);
      if (flight) {
        flight.t += dt; const k = clamp(flight.t / flight.d, 0, 1), e = flight.ease === 'out' ? 1 - (1 - k) ** 3 : k * k * k * (k * (k * 6 - 15) + 10), A = flight.from, B = flight.to;
        goal.x = lerp(A.x, B.x, e); goal.z = lerp(A.z, B.z, e); goal.dist = Math.exp(lerp(Math.log(A.dist), Math.log(B.dist), e)); goal.yaw = A.yaw + turn(B.yaw - A.yaw) * e; goal.tilt = lerp(A.tilt, B.tilt, e);
        Object.assign(cur, { x: goal.x, z: goal.z, dist: goal.dist, yaw: goal.yaw, tilt: goal.tilt }); if (k >= 1) flight = null;
      } else if (!pointers.size) {
        if (Math.abs(speed.x) + Math.abs(speed.z) > 0.5) { goal.x += speed.x * dt; goal.z += speed.z * dt; const k = Math.exp(-dt * GLIDE); speed.x *= k; speed.z *= k; limit(goal); }
        const a = 1 - Math.exp(-dt * 10); cur.x += (goal.x - cur.x) * a; cur.z += (goal.z - cur.z) * a; cur.yaw += turn(goal.yaw - cur.yaw) * a; cur.dist += (goal.dist - cur.dist) * a; cur.tilt += (goal.tilt - cur.tilt) * a;
      }
      let y = groundY(cur.x, cur.z);
      if (follow) {
        if (follow.get(follow.out) === false) follow = null;
        else { follow.k = Math.min(1, follow.k + dt * 0.9); const k = follow.k >= 1 ? 1 : 1 - Math.exp(-dt * (2 + 10 * follow.k)); goal.x = cur.x += (follow.out.x - cur.x) * k; goal.z = cur.z += (follow.out.z - cur.z) * k; y = follow.out.y || 0; }
      }
      cur.y += (y - cur.y) * (1 - Math.exp(-dt * 6)); goal.y = cur.y;
      place(camera, cur);
    },
    dispose() {
      canvas.removeEventListener('pointerdown', down); canvas.removeEventListener('pointermove', move); canvas.removeEventListener('pointerup', up); canvas.removeEventListener('pointercancel', up);
      canvas.removeEventListener('wheel', wheel); canvas.removeEventListener('contextmenu', noMenu); removeEventListener('keydown', keydown); removeEventListener('keyup', keyup); removeEventListener('blur', clear);
    },
  };
  return api;
}
