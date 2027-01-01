/* The camera: behind the car in two distances, and the slow flight along the track behind the menu. */
const T = window.THREE;
const VIEWS = Object.freeze({ far: { back: 7.4, up: 2.75, look: 1.25 }, near: { back: 5, up: 1.75, look: 1.1 } });
export const VIEW_IDS = Object.freeze(Object.keys(VIEWS));
const FLIGHT = 17;                     // m/s along the track

export function createCamera() {
  const camera = new T.PerspectiveCamera(62, 1, 0.3, 2600), at = new T.Vector3(), eye = new T.Vector3();
  let yaw = 0, slope = 0, fast = 0, way = 0, cold = true, shake = 0, turn = 0.6;
  const wrap = (a) => a - Math.round(a / (2 * Math.PI)) * 2 * Math.PI;
  const lens = (wide) => { const upright = camera.aspect < 1, fov = Math.min(88, (upright ? 78 : 60) + wide); if (Math.abs(fov - camera.fov) > 0.05) { camera.fov = fov; camera.updateProjectionMatrix(); } return upright ? 1.18 : 1; };
  const clearOf = (S, x, y, z) => { const g = S.query(x, z, y + 1.2); return Math.max(y, g + 0.9, S.waterAt(x, z) + 0.8); };
  return {
    camera,
    snap() { cold = true; },
    /** Moves the middle of the picture aside, to where no panel covers it. */
    shift(part) { const w = window.innerWidth, h = window.innerHeight; if (part && w > h) camera.setViewOffset(w, h, -w * part, 0, w, h); else camera.clearViewOffset(); },
    jolt(v) { shake = Math.min(0.35, shake + v); },
    follow(p, c, view, dt) {
      const S = c.track.surface, v = Math.hypot(c.vx, c.vz), { back, up, look } = VIEWS[view] || VIEWS.far;
      const head = Math.atan2(c.fz, c.fx), travel = v > 6 && c.forward > 0 ? Math.atan2(c.vz, c.vx) : head, want = head + wrap(travel - head) * 0.55, k = (r) => (cold ? 1 : 1 - Math.exp(-r * dt));
      yaw += wrap(want - yaw) * k(c.wheels > 1 ? 7.5 : 4); slope += (Math.max(-0.5, Math.min(0.5, v > 4 ? c.vy / v : 0)) - slope) * k(3.2); fast += (v - fast) * k(2.5);
      const more = lens(Math.min(17, fast * 0.34)), d = back * more * (1 - Math.min(0.14, fast * 0.003)), fx = Math.cos(yaw), fz = Math.sin(yaw);
      // nothing solid between the car and the camera
      let free = d;
      for (let q = 1.8; q <= d; q += 0.7) { const x = p.x - fx * q, z = p.z - fz * q, y = p.y + up * (q / d), list = S.solidsAt(x, z); if (list && list.some((n) => { const s = S.solids[n]; if (s.bar || y > s.high + 0.4 || y < s.low) return false; const dx = x - s.x, dz = z - s.z; return Math.abs(dx * s.c + dz * s.s) < s.hl + 0.35 && Math.abs(-dx * s.s + dz * s.c) < s.hw + 0.35; })) { free = Math.max(2.4, q - 0.7); break; } }
      const x = p.x - fx * free, z = p.z - fz * free, y = clearOf(S, x, p.y + up * more + (d - free) * 0.3 - slope * free * 0.72, z);
      eye.set(x, cold ? y : eye.y + (y - eye.y) * k(11), z); if (eye.y < y - 0.6) eye.y = y - 0.6;
      shake *= Math.exp(-7 * dt); const t = performance.now() * 0.05;
      camera.position.set(eye.x, eye.y + Math.sin(t) * shake, eye.z); at.set(p.x + fx * 4, p.y + look + slope * 5.2, p.z + fz * 4); camera.lookAt(at); cold = false;
    },
    fly(track, dt) {
      const { main, surface: S } = track, end = (main.n - 2) * 2; way = (way + dt * FLIGHT) % end;
      const point = (m) => { const i = Math.max(0, Math.min(main.n - 2, m / 2)), a = Math.floor(i), f = i - a; return [main.x[a] + (main.x[a + 1] - main.x[a]) * f, main.y[a] + (main.y[a + 1] - main.y[a]) * f, main.z[a] + (main.z[a + 1] - main.z[a]) * f]; };
      const mean = (m, r) => { const q = [-1, -0.5, 0, 0.5, 1].map((e) => point(m + e * r)); return [0, 1, 2].map((k) => q.reduce((s, v) => s + v[k], 0) / 5); };
      const a = mean(way, 30), b = mean(way + 62, 30), dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz) || 1, x = a[0] - (dx / l) * 12 - (dz / l) * 9, z = a[2] - (dz / l) * 12 + (dx / l) * 9, y = Math.max(a[1] + 17, clearOf(S, x, a[1] + 17, z) + 3), k = cold ? 1 : 1 - Math.exp(-1.6 * dt);
      lens(0); camera.position.lerp(eye.set(x, y, z), k); at.lerp(new T.Vector3(...b), k); camera.lookAt(at); cold = false;
    },
    /** Round the standing car, when one chooses it. */
    around(p, c, dt) { turn += dt * 0.5; const S = c.track.surface, x = p.x + Math.cos(turn) * 6.4, z = p.z + Math.sin(turn) * 6.4; lens(0); camera.position.set(x, clearOf(S, x, p.y + 1.5, z), z); camera.lookAt(at.set(p.x, p.y + 0.2, p.z)); cold = true; },
    start() { way = 0; cold = true; },
  };
}
