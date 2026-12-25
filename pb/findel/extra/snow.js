/* Activity 3 (3D view + contract): SNOW PLOUGH.
 * 1..3 orange snow ploughs + ONE cheap RGBA DataTexture snow mask over the runway or apron.
 * Shared contract: create({ THREE, scene, camera, world, models, input, audio, t, seed, onDone })
 *   -> { update(dt), resize(w, h), pause(on), dispose() } */
import { createSmoke } from '../fly/effects.js';
import { clamp, createExtraHud, createExtraInput, resolveCamera, resolveHost } from './shared.js';
import { resolveT } from './i18n/index.js';
import { SNOW_AREAS, createSnowSim } from './snow-sim.js';

export { SNOW_AREAS, createSnowSim };

export function create({ THREE, scene, camera, world = null, models, input = null, audio = null, t, seed = 1, onDone, area = 1, ploughs = null, host = null, quality = 'medium', env = null, card = true } = {}) {
  const tr = resolveT(t);
  const { camera: cam } = resolveCamera(THREE, camera);
  const root = new THREE.Group();
  root.name = 'extra-snow';
  scene.add(root);

  let ss = createSnowSim({ area, ploughs, seed });

  // Build 1..3 snow plough trucks from existing Findel vehicle models
  const truckMeshes = [];
  for (let i = 0; i < ss.count; i++) {
    const m = models?.createVehicle ? models.createVehicle(THREE, { kind: 'snow', quality }) : null;
    if (m) {
      m.userData?.anim?.lift?.(0);
      m.userData?.anim?.load?.(1);
      root.add(m);
      truckMeshes.push(m);
    }
  }

  // ONE cheap mask texture (256 x 96 RGBA) updated in place — zero per-frame allocations!
  const maskRgba = new Uint8Array(ss.cols * ss.rows * 4);
  const maskTex = new THREE.DataTexture(maskRgba, ss.cols, ss.rows, THREE.RGBAFormat);
  maskTex.magFilter = THREE.LinearFilter;
  maskTex.minFilter = THREE.LinearFilter;
  maskTex.flipY = false;
  // Fixed look of the snow: bluish hollows, white crests, and a ragged border instead of a hard rectangle
  const noise = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
    const h = (a, b) => { const n = Math.sin(a * 127.1 + b * 311.7 + seed) * 43758.5453; return n - Math.floor(n); };
    const top = h(xi, yi) + (h(xi + 1, yi) - h(xi, yi)) * fx, low = h(xi, yi + 1) + (h(xi + 1, yi + 1) - h(xi, yi + 1)) * fx;
    return top + (low - top) * fy;
  };
  const edge = new Float32Array(ss.cols * ss.rows);
  const cellW = ss.area.len / ss.cols, cellH = ss.area.width / ss.rows;
  for (let r = 0; r < ss.rows; r++) {
    for (let c = 0; c < ss.cols; c++) {
      const x = (c + 0.5) * cellW, z = (r + 0.5) * cellH;
      const border = Math.min(x, ss.area.len - x, z, ss.area.width - z);
      edge[r * ss.cols + c] = clamp((border - noise(x / 5, z / 5) * 5) / 3, 0, 1);
      const lump = noise(x / 9, z / 9) * 0.65 + noise(x / 2.2, z / 2.2) * 0.35;
      const o = ((ss.rows - 1 - r) * ss.cols + c) * 4;
      maskRgba[o] = 150 + 100 * lump * lump;
      maskRgba[o + 1] = 176 + 76 * lump * lump;
      maskRgba[o + 2] = 214 + 41 * lump;
    }
  }

  const snowGeo = new THREE.PlaneGeometry(ss.area.len, ss.area.width);
  snowGeo.rotateX(-Math.PI / 2);
  const snowMat = new THREE.MeshBasicMaterial({ map: maskTex, transparent: true, opacity: 0.94, depthWrite: false, side: THREE.DoubleSide });
  const snowPlane = new THREE.Mesh(snowGeo, snowMat);
  snowPlane.position.set(ss.area.cx, 0.16, ss.area.cz);
  snowPlane.renderOrder = 3;
  root.add(snowPlane);

  // A heap of pushed snow rides in front of every blade
  const heapGeo = new THREE.SphereGeometry(1, 12, 8);
  const heapMat = new THREE.MeshBasicMaterial({ color: 0xdfe9f8 });
  const heaps = truckMeshes.map(() => {
    const pile = new THREE.Group();
    for (const [x, z, sx, sy, sz] of [[0, 0, 1.3, 1.1, 2.6], [-0.5, 2.6, 1.1, 0.8, 1.7], [-0.8, -2.4, 1, 0.7, 1.6], [0.6, 1, 0.8, 0.7, 1]]) {
      const lump = new THREE.Mesh(heapGeo, heapMat);
      lump.position.set(x, 0.1, z);
      lump.scale.set(sx, sy, sz);
      pile.add(lump);
    }
    root.add(pile);
    return pile;
  });

  // Ground target ring showing where the finger guides the ploughs
  const ringGeo = new THREE.RingGeometry(2.4, 3.6, 24);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xffcb05, transparent: true, opacity: 0.85, side: THREE.DoubleSide });
  const targetRing = new THREE.Mesh(ringGeo, ringMat);
  targetRing.position.set(ss.target.x, 0.24, ss.target.z);
  targetRing.visible = false;
  root.add(targetRing);

  const hasShaders = typeof THREE.ShaderMaterial === 'function';
  const spray = hasShaders ? createSmoke(THREE, quality === 'low' ? 60 : 120) : null;
  if (spray) root.add(spray.object);

  const domHost = resolveHost(input, host);
  const hud = createExtraHud(domHost, {
    t: tr,
    stick: false, // direct finger drag on the runway!
    dials: [
      { id: 'clean', value: '0%', label: tr('snow.dial.clean') },
      { id: 'left', value: `${ss.timeLimit} s`, label: tr('snow.dial.left') },
    ],
  });

  const ctl = createExtraInput(input, { pad: hud.pad });
  const ray = typeof THREE.Raycaster === 'function' ? new THREE.Raycaster() : null;
  const ndc = typeof THREE.Vector2 === 'function' ? new THREE.Vector2() : null;
  const groundPlane = typeof THREE.Plane === 'function' ? new THREE.Plane(new THREE.Vector3(0, 1, 0), 0) : null;
  const hitPt = new THREE.Vector3();
  const vCam = new THREE.Vector3();
  const vLook = new THREE.Vector3();
  const inBuf = { x: 0, y: 0, hasTarget: false, targetX: 0, targetZ: 0 };

  let paused = false, disposed = false, finishedSent = false;
  let elapsed = 0, tries = 0, sprayTick = 0, height = 600;

  function syncMaskTexture() {
    if (!ss.maskDirty) return;
    ss.maskDirty = false;
    const m = ss.mask, cols = ss.cols, rows = ss.rows;
    // PlaneGeometry rotated -PI/2 around X maps v=0 to +z (south) and v=1 to -z (north);
    // flip rows into DataTexture (flipY=false) so row 0 (north, cz - halfW) lands at v=1.
    for (let r = 0; r < rows; r++) {
      const src = r * cols, dst = (rows - 1 - r) * cols;
      for (let c = 0; c < cols; c++) maskRgba[(dst + c) * 4 + 3] = m[src + c] * edge[src + c];
    }
    maskTex.needsUpdate = true;
  }

  function syncVisuals(dt, fresh) {
    syncMaskTexture();
    const night = env?.night ?? 0;
    for (let i = 0; i < ss.trucks.length; i++) {
      const trk = ss.trucks[i], mesh = truckMeshes[i];
      if (!mesh) continue;
      mesh.position.set(trk.x, 0, trk.z);
      mesh.rotation.y = -trk.h;
      const size = clamp(trk.speed / 9, 0, 1);
      heaps[i].visible = size > 0.08;
      heaps[i].position.set(trk.x + Math.cos(trk.h) * 6.2, 0, trk.z + Math.sin(trk.h) * 6.2);
      heaps[i].rotation.y = -trk.h;
      const grow = 0.5 + size * 0.7;
      heaps[i].scale.set(grow, grow, grow);
      const a = mesh.userData?.anim;
      if (a) {
        a.wheels?.(trk.speed * dt);
        a.beacon?.(elapsed, night);
        a.load?.(trk.speed > 1.5 ? 1 : 0.2);
      }
    }

    // Subtle snow spray off moving blades
    if (spray && !ss.done) {
      sprayTick -= dt;
      if (sprayTick <= 0) {
        sprayTick = 0.05;
        for (let i = 0; i < ss.trucks.length; i++) {
          const trk = ss.trucks[i];
          if (trk.speed < 2.5) continue;
          const ch = Math.cos(trk.h), sh = Math.sin(trk.h);
          spray.puff(
            trk.x + ch * 4.5 - sh * 2.4, 0.9, trk.z + sh * 4.5 + ch * 2.4,
            -sh * 4.2, 2.2, ch * 4.2,
            2.2, 3.8, 0.85, 0.42,
          );
        }
      }
      spray.update(dt, height, cam.fov || 50, night);
    }

    targetRing.visible = ss.target.active && !ss.done;
    if (targetRing.visible) targetRing.position.set(ss.target.x, 0.24, ss.target.z);

    // High angled overview following the plough convoy so clearing progress is crystal clear
    const lead = ss.trucks[0];
    const focusX = lead.x * 0.65 + ss.area.cx * 0.35;
    const focusZ = lead.z * 0.55 + ss.area.cz * 0.45;
    const hCam = ss.area.len > 250 ? 96 : 74;
    const zOff = ss.area.len > 250 ? 86 : 64;
    vCam.set(focusX, hCam, focusZ + zOff);
    vLook.set(focusX, 0, focusZ);
    if (fresh) cam.position.copy(vCam);
    else cam.position.lerp(vCam, Math.min(1, dt * 3.5));
    cam.lookAt(vLook);
    cam.updateMatrixWorld?.();
  }

  function restart() {
    tries++;
    ss = createSnowSim({ area, ploughs, seed: seed + tries * 53 });
    finishedSent = false;
    hud.hideCard();
    spray?.clear();
    syncVisuals(0.016, true);
  }

  function emitDone() {
    if (finishedSent) return;
    finishedSent = true;
    audio?.engine?.('extra-snow', null);
    const res = ss.result();
    if (domHost && card !== false) {
      const f = res.facts;
      hud.showCard({
        stars: res.stars,
        title: f.retry ? tr('extra.good0') : tr(`extra.good${res.stars}`),
        tip: f.retry ? tr('snow.hint.retry') : '',
        rows: [
          { label: tr('snow.fact.clean'), value: `${f.cleanPct}%`, ok: f.cleanOk },
          { label: tr('snow.fact.ploughs'), value: `${f.ploughs}` },
          { label: tr('snow.fact.time'), value: `${Math.ceil(f.timeLeft)} s` },
        ],
        onRetry: restart,
        onDone: () => onDone?.(res),
      });
    } else {
      onDone?.(res);
    }
  }

  syncVisuals(0.016, true);
  hud.setHint(tr('extra.snow.intro'));

  function update(dt) {
    if (disposed || paused || !Number.isFinite(dt) || dt <= 0) return;
    const stepDt = Math.min(0.1, dt);
    elapsed += stepDt;

    if (!ss.done) {
      const raw = ctl.read(stepDt);
      inBuf.x = raw.x || 0;
      inBuf.y = raw.y || 0;
      inBuf.hasTarget = false;

      if (raw.hasTarget && Number.isFinite(raw.targetX) && Number.isFinite(raw.targetZ)) {
        inBuf.hasTarget = true;
        inBuf.targetX = raw.targetX;
        inBuf.targetZ = raw.targetZ;
      } else if (raw.pointerDown && ray && ndc && groundPlane) {
        ndc.set(raw.nx, raw.ny);
        ray.setFromCamera(ndc, cam);
        if (ray.ray.intersectPlane(groundPlane, hitPt)) {
          inBuf.hasTarget = true;
          inBuf.targetX = hitPt.x;
          inBuf.targetZ = hitPt.z;
        }
      }

      ss.step(stepDt, inBuf);
      const events = ss.drain();
      for (let i = 0; i < events.length; i++) {
        if (events[i].type === 'done') {
          audio?.play?.(ss.cleanRatio >= 0.65 ? 'success' : 'goAround');
          emitDone();
        }
      }
      const lead = ss.trucks[0];
      audio?.engine?.('extra-snow', {
        type: 'prop',
        power: clamp(0.1 + (lead.speed / 18) * 0.45, 0.08, 0.55),
        x: lead.x, z: lead.z,
      });
    }

    syncVisuals(stepDt, false);
    const pct = Math.round(ss.cleanRatio * 100);
    hud.setDial('clean', `${pct}%`, pct >= 92 ? 'good' : pct >= 65 ? 'warn' : '');
    hud.setDial('left', `${Math.ceil(ss.timeLeft)} s`, ss.timeLeft < 15 ? 'bad' : '');
    if (elapsed > 3.2 && !ss.done) hud.setHint(tr(ss.hint));
  }

  function resize(w, h) {
    height = Math.max(1, h || 1);
    cam.aspect = Math.max(0.3, (w || 1) / height);
    cam.fov = w < h ? 58 : 48;
    cam.updateProjectionMatrix?.();
  }

  return {
    update,
    resize,
    pause(on) {
      paused = Boolean(on);
      if (paused) { ctl.release(); audio?.engine?.('extra-snow', null); }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      audio?.engine?.('extra-snow', null);
      ctl.dispose();
      hud.dispose();
      for (const m of truckMeshes) m.userData?.anim?.dispose?.();
      maskTex.dispose();
      snowGeo.dispose(); snowMat.dispose();
      heapGeo.dispose(); heapMat.dispose();
      ringGeo.dispose(); ringMat.dispose();
      spray?.dispose?.();
      scene.remove(root);
    },
    get sim() { return ss; },
  };
}

export default create;
