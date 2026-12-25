/* Translucent best-landing ghost plane: one shared low-poly model, no shadows, zero per-frame allocations. */

function dressGhost(root) {
  root.rotation.order = 'YZX';
  root.visible = false;
  root.traverse((o) => {
    o.castShadow = false;
    o.receiveShadow = false;
    if (!o.isMesh) return;
    if (o.renderOrder === 3 || o.material?.isShaderMaterial) { o.visible = false; return; }
    o.renderOrder = 2;
    o.onBeforeRender = () => {};
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const mat of mats) {
      if (!mat) continue;
      mat.transparent = true;
      mat.opacity = 0.32;
      mat.depthWrite = false;
      mat.vertexColors = false;
      mat.map = null;
      mat.emissiveMap = null;
      if (mat.color) mat.color.setHex(0x88dcff);
      if (mat.emissive) { mat.emissive.setHex(0x2878b8); mat.emissiveIntensity = 0.35; }
      mat.needsUpdate = true;
    }
  });
  root.userData.anim?.gear?.(1);
  root.userData.anim?.lights?.({ nav: 0, beacon: 0, landing: 0, cabin: 0 }, 0);
}

export function createGhostView(THREE, { scene, models }) {
  const pose = { t: 0, s: 0, y: 0, c: 0, psi: 0, theta: 0, phi: 0, done: true };
  let mesh = null, meshType = null, track = null, frame = null, enabled = false;

  function ensureMesh(type) {
    if (mesh && meshType === type) return mesh;
    if (mesh) { scene.remove(mesh); mesh.userData.anim?.dispose?.(); mesh = null; meshType = null; }
    if (!type) return null;
    mesh = models.createPlane(THREE, { type, airline: 'gutland', quality: 'low', level: 'far' });
    meshType = type;
    dressGhost(mesh);
    scene.add(mesh);
    return mesh;
  }

  return {
    get enabled() { return enabled; },
    setEnabled(on) {
      enabled = Boolean(on);
      if (!enabled && mesh) mesh.visible = false;
    },
    prepare(nextTrack, nextFrame) {
      track = nextTrack || null;
      frame = nextFrame || null;
      if (mesh) mesh.visible = false;
    },
    update(time, active) {
      if (!active || !enabled || !track || !frame) {
        if (mesh) mesh.visible = false;
        return;
      }
      const m = ensureMesh(track.type);
      if (!m) return;
      track.sample(time, pose);
      m.visible = !pose.done;
      if (!m.visible) return;
      m.position.set(frame.x(pose.s), pose.y, frame.z(pose.c));
      m.rotation.set(pose.phi, -frame.h(pose.psi), pose.theta);
    },
    hide() { if (mesh) mesh.visible = false; },
    dispose() {
      track = null; frame = null;
      if (mesh) { scene.remove(mesh); mesh.userData.anim?.dispose?.(); mesh = null; meshType = null; }
    },
  };
}
