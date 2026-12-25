/* Translucent best-landing ghost plane: one shared low-poly model, no shadows, skips wet/snow via ATM_ACTOR,
 * fades gently if right on top of the cockpit camera, zero per-frame allocations, clean disposal. */
const BASE_OPACITY = 0.34;
const NEAR_FADE_START = 8, NEAR_FADE_END = 22;
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

function dressGhost(root, matsOut) {
  matsOut.length = 0;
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
      mat.opacity = BASE_OPACITY;
      mat.depthWrite = false;
      mat.vertexColors = false;
      mat.map = null;
      mat.emissiveMap = null;
      mat.defines = { ...mat.defines, ATM_ACTOR: 1 };
      if (mat.color) mat.color.setHex(0x88dcff);
      if (mat.emissive) { mat.emissive.setHex(0x2878b8); mat.emissiveIntensity = 0.38; }
      mat.needsUpdate = true;
      matsOut.push(mat);
    }
  });
  root.userData.anim?.gear?.(1);
  root.userData.anim?.lights?.({ nav: 0, beacon: 0, landing: 0, cabin: 0 }, 0);
}

export function createGhostView(THREE, { scene, models, groundY = null }) {
  const pose = { t: 0, s: 0, y: 0, c: 0, psi: 0, theta: 0, phi: 0, done: true };
  const mats = [];
  let mesh = null, meshType = null, track = null, frame = null, enabled = false, lastOpacity = BASE_OPACITY;

  function dropMesh() {
    if (!mesh) return;
    scene.remove(mesh);
    mesh.userData.anim?.dispose?.();
    mesh = null;
    meshType = null;
    mats.length = 0;
    lastOpacity = BASE_OPACITY;
  }

  function ensureMesh(type) {
    if (mesh && meshType === type) return mesh;
    dropMesh();
    if (!type) return null;
    mesh = models.createPlane(THREE, { type, airline: 'gutland', quality: 'low', level: 'far' });
    meshType = type;
    dressGhost(mesh, mats);
    scene.add(mesh);
    return mesh;
  }

  return {
    get enabled() { return enabled; },
    get mesh() { return mesh; },
    get pose() { return pose; },
    setEnabled(on) {
      enabled = Boolean(on);
      if (!enabled) dropMesh();
    },
    prepare(nextTrack, nextFrame) {
      track = nextTrack || null;
      frame = nextFrame || null;
      if (mesh) mesh.visible = false;
    },
    /** camera (optional): fades ghost out gently if < 22 m from the camera so cockpit view is never blocked. */
    update(time, active, camera = null) {
      if (!active || !enabled || !track || !frame) {
        if (mesh) mesh.visible = false;
        return;
      }
      const m = ensureMesh(track.type);
      if (!m) return;
      track.sample(time, pose);
      if (pose.done) { m.visible = false; return; }
      const x = frame.x(pose.s), z = frame.z(pose.c);
      const floor = groundY ? Math.max(0, groundY(x, z) || 0) : 0;
      const y = Math.max(floor, pose.y);
      m.position.set(x, y, z);
      m.rotation.set(pose.phi, -frame.h(pose.psi), pose.theta);
      let opacity = BASE_OPACITY;
      if (camera?.position) {
        const d = Math.hypot(camera.position.x - x, camera.position.y - y, camera.position.z - z);
        opacity = BASE_OPACITY * clamp((d - NEAR_FADE_START) / (NEAR_FADE_END - NEAR_FADE_START), 0, 1);
      }
      m.visible = opacity > 0.02;
      if (m.visible && Math.abs(opacity - lastOpacity) > 0.005) {
        lastOpacity = opacity;
        for (let i = 0; i < mats.length; i++) mats[i].opacity = opacity;
      }
    },
    hide() { if (mesh) mesh.visible = false; },
    dispose() { track = null; frame = null; dropMesh(); },
  };
}
