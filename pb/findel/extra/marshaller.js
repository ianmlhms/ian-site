/* Activity 4 (3D view + contract): MARSHALLER.
 * First-person marshaller view with two glowing 3D wands animating left, right, slow, straight, and crossed STOP.
 * Shared contract: create({ THREE, scene, camera, world, models, input, audio, t, seed, onDone })
 *   -> { update(dt), resize(w, h), pause(on), dispose() } */
import { DEG, clamp, lerp, createExtraHud, createExtraInput, resolveCamera, resolveHost } from './shared.js';
import { resolveT } from './i18n/index.js';
import { MARSHALLER_PRESETS, createMarshallerSim } from './marshaller-sim.js';

export { MARSHALLER_PRESETS, createMarshallerSim };

function makeWand(THREE) {
  const g = new THREE.Group();
  const handleGeo = new THREE.CylinderGeometry(0.025, 0.028, 0.22, 8);
  const handleMat = new THREE.MeshBasicMaterial({ color: 0x1b1e24 });
  const handle = new THREE.Mesh(handleGeo, handleMat);
  handle.position.set(0, 0.11, 0);

  const glowGeo = new THREE.CylinderGeometry(0.036, 0.032, 0.44, 10);
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xff6a14 });
  const glow = new THREE.Mesh(glowGeo, glowMat);
  glow.position.set(0, 0.44, 0);

  g.add(handle, glow);
  g.userData.dispose = () => { handleGeo.dispose(); handleMat.dispose(); glowGeo.dispose(); glowMat.dispose(); };
  g.userData.glowMat = glowMat;
  return g;
}

export function create({ THREE, scene, camera, world = null, models, input = null, audio = null, t, seed = 1, onDone, preset = 1, host = null, quality = 'medium', env = null } = {}) {
  const tr = resolveT(t);
  const { camera: cam } = resolveCamera(THREE, camera);
  const root = new THREE.Group();
  root.name = 'extra-marshaller';
  scene.add(root);

  let ss = createMarshallerSim({ preset, seed });
  let planeMesh = models?.createPlane ? models.createPlane(THREE, { type: ss.preset.type, airline: ss.preset.airline, quality }) : null;
  if (planeMesh) root.add(planeMesh);

  // Painted yellow lead-in centre line + nose-wheel STOP T-bar on the apron
  const markGroup = new THREE.Group();
  const leadGeo = new THREE.PlaneGeometry(92, 0.55);
  leadGeo.rotateX(-Math.PI / 2);
  const leadMat = new THREE.MeshBasicMaterial({ color: 0xffcb05, side: THREE.DoubleSide });
  const leadMesh = new THREE.Mesh(leadGeo, leadMat);
  leadMesh.position.set(-44, 0.15, 0);
  markGroup.add(leadMesh);

  const stopGeo = new THREE.PlaneGeometry(1.0, 7.5);
  stopGeo.rotateX(-Math.PI / 2);
  const stopMat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
  const stopMesh = new THREE.Mesh(stopGeo, stopMat);
  stopMesh.position.set(0, 0.17, 0);
  markGroup.add(stopMesh);

  const zoneGeo = new THREE.PlaneGeometry(2.2, 6.2);
  zoneGeo.rotateX(-Math.PI / 2);
  const zoneMat = new THREE.MeshBasicMaterial({ color: 0x35e07f, transparent: true, opacity: 0.32, side: THREE.DoubleSide });
  const zoneMesh = new THREE.Mesh(zoneGeo, zoneMat);
  zoneMesh.position.set(0, 0.14, 0);
  markGroup.add(zoneMesh);
  root.add(markGroup);

  // Two 3D light wands mounted in front of the marshaller camera
  const wandsRig = new THREE.Group();
  const leftWand = makeWand(THREE);
  const rightWand = makeWand(THREE);
  wandsRig.add(leftWand, rightWand);
  root.add(wandsRig);

  const domHost = resolveHost(input, host);
  const hud = createExtraHud(domHost, {
    t: tr,
    stick: false,
    dials: [
      { id: 'dist', value: '0 m', label: tr('marshaller.dial.dist') },
      { id: 'off', value: '0 m', label: tr('marshaller.dial.off') },
    ],
  });

  let btnSignal = null;
  let stopTriggered = false;
  let paused = false, disposed = false, finishedSent = false;
  let elapsed = 0, tries = 0;

  hud.addButton(`← ${tr('marshaller.btn.left')}`, { onHold: (on) => { btnSignal = on ? 'left' : (btnSignal === 'left' ? null : btnSignal); } });
  hud.addButton(tr('marshaller.btn.slow'), { cls: 'sign', onHold: (on) => { btnSignal = on ? 'slow' : (btnSignal === 'slow' ? null : btnSignal); } });
  hud.addButton(`${tr('marshaller.btn.right')} →`, { onHold: (on) => { btnSignal = on ? 'right' : (btnSignal === 'right' ? null : btnSignal); } });
  hud.addButton(`✕ ${tr('marshaller.btn.stop')}`, { cls: 'red', onClick: () => { stopTriggered = true; audio?.play?.('tap'); } });

  const ctl = createExtraInput(input, {
    pad: hud.pad,
    onKey: (code) => {
      if (code === 'Space' || code === 'KeyX') { stopTriggered = true; return true; }
      return false;
    },
  });

  const inBuf = { x: 0, y: 0, action: 0, signal: null };
  const vLook = new THREE.Vector3();
  const lamps = { nav: 1, beacon: 1, landing: 1, cabin: 0 };
  const wandPose = { lx: -0.52, ly: -0.58, lz: 0.15, rx: 0.52, ry: -0.58, rz: -0.15 };

  function syncMark() {
    markGroup.position.set(ss.stopMark.x, 0, ss.stopMark.z);
    markGroup.rotation.y = -ss.stopMark.h;
  }

  function placeMarshallerView(dt) {
    // Camera stands at marshaller eye level facing down the lead-in line toward the approaching plane
    const mx = ss.marshallerPos.x, mz = ss.marshallerPos.z;
    cam.position.set(mx, 2.2, mz);
    vLook.set(ss.stopMark.x - Math.cos(ss.stopMark.h) * 14, 1.8, ss.stopMark.z - Math.sin(ss.stopMark.h) * 14);
    cam.lookAt(vLook);
    cam.updateMatrixWorld?.();

    // Position the wand rig 1.25 m directly in front of the marshaller's eyes facing the plane
    const cosH = Math.cos(ss.stopMark.h), sinH = Math.sin(ss.stopMark.h);
    wandsRig.position.set(mx - cosH * 1.25, 1.85, mz - sinH * 1.25);
    // Orient local +x to camera's right so leftWand (-x) and rightWand (+x) match screen sides for every stand heading
    wandsRig.rotation.y = -ss.stopMark.h + Math.PI / 2;

    // Target wand poses for each classic marshaller signal
    const wave = Math.sin(elapsed * 5.6);
    const slowWave = Math.sin(elapsed * 2.8);
    let tlx = -0.52, tly = -0.52, tlz = 0.25 + wave * 0.35;
    let trx = 0.52, try_ = -0.52, trz = -0.25 - wave * 0.35;
    let glowHex = 0xff6a14;

    if (ss.signal === 'left') {
      // Right wand steady out, left wand beckoning
      tlx = -0.62; tly = -0.44; tlz = 0.5 + wave * 0.45;
      trx = 0.65; try_ = -0.48; trz = -1.15;
    } else if (ss.signal === 'right') {
      // Left wand steady out, right wand beckoning
      tlx = -0.65; tly = -0.48; tlz = 1.15;
      trx = 0.62; try_ = -0.44; trz = -0.5 - wave * 0.45;
    } else if (ss.signal === 'slow') {
      // Both wands horizontal, lowering gently
      tlx = -0.55; tly = -0.62 + slowWave * 0.1; tlz = 1.25;
      trx = 0.55; try_ = -0.62 + slowWave * 0.1; trz = -1.25;
      glowHex = 0xffcb05;
    } else if (ss.signal === 'stop') {
      // Both wands crossed overhead in a bold X!
      tlx = -0.22; tly = -0.18; tlz = -0.68;
      trx = 0.22; try_ = -0.18; trz = 0.68;
      glowHex = 0xff2b20;
    }

    const k = Math.min(1, dt * 11);
    wandPose.lx = lerp(wandPose.lx, tlx, k);
    wandPose.ly = lerp(wandPose.ly, tly, k);
    wandPose.lz = lerp(wandPose.lz, tlz, k);
    wandPose.rx = lerp(wandPose.rx, trx, k);
    wandPose.ry = lerp(wandPose.ry, try_, k);
    wandPose.rz = lerp(wandPose.rz, trz, k);

    leftWand.position.set(wandPose.lx, wandPose.ly, 0);
    leftWand.rotation.z = wandPose.lz;
    rightWand.position.set(wandPose.rx, wandPose.ry, 0);
    rightWand.rotation.z = wandPose.rz;
    leftWand.userData.glowMat.color?.setHex?.(glowHex);
    rightWand.userData.glowMat.color?.setHex?.(glowHex);
  }

  function syncPlane(dt) {
    if (!planeMesh) return;
    planeMesh.position.set(ss.world.x, 0, ss.world.z);
    planeMesh.rotation.y = -ss.world.h;
    const a = planeMesh.userData?.anim;
    if (a) {
      lamps.cabin = (env?.night ?? 0) > 0.3 ? 1 : 0;
      a.gear?.(1);
      a.flaps?.(0);
      a.engines?.(ss.stopping ? 0.06 : 0.22, dt);
      a.steer?.(clamp(-ss.steer * 0.55, -0.6, 0.6));
      a.lights?.(lamps, elapsed);
    }
  }

  function restart() {
    tries++;
    ss = createMarshallerSim({ preset, seed: seed + tries * 47 });
    stopTriggered = false;
    btnSignal = null;
    finishedSent = false;
    hud.hideCard();
    syncMark();
    syncPlane(0.016);
    placeMarshallerView(0.016);
  }

  function emitDone() {
    if (finishedSent) return;
    finishedSent = true;
    audio?.engine?.('extra-marshaller', null);
    const res = ss.result();
    if (domHost) {
      const f = res.facts;
      hud.showCard({
        stars: res.stars,
        title: f.retry ? tr('extra.good0') : tr(`extra.good${res.stars}`),
        tip: f.retry ? tr(ss.hint) : '',
        rows: [
          { label: tr('marshaller.fact.stop'), value: `${f.stopErr.toFixed(2)} m`, ok: f.stopOk },
          { label: tr('marshaller.fact.side'), value: `${f.latErr.toFixed(2)} m`, ok: f.latOk },
          { label: tr('marshaller.fact.angle'), value: `${f.angleDeg.toFixed(1)}°`, ok: f.angleOk },
        ],
        onRetry: restart,
        onDone: () => onDone?.(res),
      });
    } else {
      onDone?.(res);
    }
  }

  syncMark();
  syncPlane(0.016);
  placeMarshallerView(0.016);
  hud.setHint(tr('extra.marshaller.intro'));

  function update(dt) {
    if (disposed || paused || !Number.isFinite(dt) || dt <= 0) return;
    const stepDt = Math.min(0.1, dt);
    elapsed += stepDt;

    if (!ss.done) {
      const raw = typeof input?.read === 'function' ? input.read(stepDt) : ctl.read(stepDt);
      inBuf.x = raw.x || 0;
      inBuf.y = raw.y || 0;
      inBuf.action = stopTriggered ? 1 : (raw.action || 0);
      inBuf.signal = stopTriggered ? 'stop' : (raw.signal || btnSignal || null);
      ss.step(stepDt, inBuf);

      const events = ss.drain();
      for (let i = 0; i < events.length; i++) {
        const e = events[i];
        if (e.type === 'stop') audio?.play?.('tap');
        else if (e.type === 'overshoot') audio?.play?.('beep');
        else if (e.type === 'done') {
          audio?.play?.(e.stars >= 1 ? 'success' : 'back');
          emitDone();
        }
      }
      audio?.engine?.('extra-marshaller', {
        type: ss.preset.type === 'prop' ? 'prop' : 'jet',
        power: ss.stopping ? 0.08 : 0.24,
        x: ss.world.x, z: ss.world.z,
      });
    }

    syncPlane(stepDt);
    placeMarshallerView(stepDt);

    hud.setDial('dist', `${ss.s.toFixed(1)} m`, Math.abs(ss.s) <= 1.2 ? 'good' : ss.s < 0 ? 'bad' : '');
    hud.setDial('off', `${Math.abs(ss.lat).toFixed(1)} m`, Math.abs(ss.lat) <= 1.0 ? 'good' : '');
    if (elapsed > 3.2 && !ss.done) hud.setHint(tr(ss.hint));
  }

  function resize(w, h) {
    cam.aspect = Math.max(0.3, (w || 1) / Math.max(1, h || 1));
    cam.fov = w < h ? 62 : 52;
    cam.updateProjectionMatrix?.();
  }

  return {
    update,
    resize,
    pause(on) {
      paused = Boolean(on);
      if (paused) { ctl.release(); audio?.engine?.('extra-marshaller', null); }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      audio?.engine?.('extra-marshaller', null);
      ctl.dispose();
      hud.dispose();
      planeMesh?.userData?.anim?.dispose?.();
      leftWand.userData.dispose();
      rightWand.userData.dispose();
      leadGeo.dispose(); leadMat.dispose();
      stopGeo.dispose(); stopMat.dispose();
      zoneGeo.dispose(); zoneMat.dispose();
      scene.remove(root);
    },
    get sim() { return ss; },
  };
}

export default create;
