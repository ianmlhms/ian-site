/* From the scene to the finger and back: where a plane is on the screen, and which plane or stand a tap means (a finger is 40 px wide, a far plane 20). */
const PLANE_PX = 44, STAND_PX = 36;

export function createPicker(THREE, { stage, planes, stands }) {
  const a = new THREE.Vector3(), b = new THREE.Vector3(), HALF = { S: 15, M: 20, L: 32, XL: 36 };
  function project(x, y, z, out) {
    a.set(x, y, z).project(stage.camera); out.behind = a.z > 1; out.sx = (a.x * 0.5 + 0.5) * stage.size.w; out.sy = (0.5 - a.y * 0.5) * stage.size.h;
    if (out.behind) { out.sx = stage.size.w - out.sx; out.sy = stage.size.h - out.sy; } return out;
  }
  const p = {}, q = {};
  return {
    project,
    plane(x, y) {
      let best = null, near = Infinity;
      for (const o of planes.live.values()) {
        if (!o.shown) continue; const half = HALF[o.shown.userData.spec ? o.shown.userData.spec.size : 'M'] || 20, c = Math.cos(o.h) * half, s = Math.sin(o.h) * half;
        project(o.x + c, o.y + 3, o.z + s, p); project(o.x - c, o.y + 3, o.z - s, q); if (p.behind || q.behind) continue;
        const dx = q.sx - p.sx, dy = q.sy - p.sy, l = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((x - p.sx) * dx + (y - p.sy) * dy) / l)), d = Math.hypot(x - p.sx - dx * t, y - p.sy - dy * t) - Math.sqrt(l) * 0.18;
        if (d < PLANE_PX && d < near) { near = d; best = o.id; }
      }
      return best;
    },
    /** of these stands only: the player just chose a plane, the others do not count */
    stand(x, y, ids) {
      let best = null, near = Infinity;
      for (const id of ids) {
        const s = stands[id]; if (!s) continue; project(s.x, 0, s.z, p); b.set(s.x, 0, s.z); if (p.behind) continue;
        const px = HALF[s.size] * stage.size.h / (2 * Math.tan(stage.camera.fov * Math.PI / 360) * b.distanceTo(stage.camera.position)), d = Math.hypot(x - p.sx, y - p.sy);
        if (d < Math.max(STAND_PX, px * 0.95) && d < near) { near = d; best = id; }
      }
      return best;
    },
  };
}
