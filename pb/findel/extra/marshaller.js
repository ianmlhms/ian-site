/* Activity 4 (3D view + contract): MARSHALLER.
 * First-person marshaller view with two glowing 3D wands animating left, right, slow, straight, and crossed STOP.
 * Shared contract: create({ THREE, scene, camera, world, models, input, audio, t, seed, onDone })
 *   -> { update(dt), resize(w, h), pause(on), dispose() } */
import { DEG, clamp, lerp, createExtraHud, createExtraInput, resolveCamera, resolveHost } from './shared.js';
import { resolveT } from './i18n/index.js';
import { announce, bonus, pickVariety } from './variety.js';
import { MARSHALLER_PRESETS, createMarshallerSim } from './marshaller-sim.js';

export { MARSHALLER_PRESETS, createMarshallerSim };

// One gloved hand with its light wand; the group's origin is the fist, +y points along the wand (0.55 long).
function makeHand(THREE) {
  const hand = new THREE.Group();
  const geos = [], mats = [];
  const part = (geo, color, y = 0, extra = {}) => {
    const mat = new THREE.MeshBasicMaterial({ color, ...extra });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(0, y, 0);
    geos.push(geo); mats.push(mat);
    hand.add(mesh);
    return mesh;
  };
  part(new THREE.CylinderGeometry(0.022, 0.024, 0.16, 10), 0x1b1e24, 0.05);
  const core = part(new THREE.CylinderGeometry(0.034, 0.03, 0.4, 12), 0xff6a14, 0.33);
  const tip = part(new THREE.SphereGeometry(0.034, 12, 8), 0xff6a14, 0.53);
  const halo = part(new THREE.CylinderGeometry(0.066, 0.058, 0.46, 12), 0xff6a14, 0.33, { transparent: true, opacity: 0.3, depthWrite: false });
  part(new THREE.SphereGeometry(0.058, 12, 10), 0x2b2f38).scale.set(1, 1.15, 0.9);      // glove
  part(new THREE.SphereGeometry(0.024, 8, 6), 0x2b2f38, 0.04).position.set(0.05, 0.02, 0.02); // thumb
  part(new THREE.CylinderGeometry(0.052, 0.056, 0.05, 12), 0xe8edf0, -0.075);           // reflective cuff
  const sleeve = new THREE.Group(); // forearm, aimed at the shoulder below the screen
  const armGeo = new THREE.CylinderGeometry(0.056, 0.082, 1, 12);
  const armMat = new THREE.MeshBasicMaterial({ color: 0xd8e236 });
  const arm = new THREE.Mesh(armGeo, armMat);
  arm.position.set(0, -0.5, 0);
  sleeve.add(arm);
  geos.push(armGeo); mats.push(armMat);
  return {
    hand, sleeve,
    glow(hex) { for (const m of [core, tip, halo]) m.material.color?.setHex?.(hex); },
    dispose() { for (const g of geos) g.dispose(); for (const m of mats) m.dispose(); },
  };
}

export function create({ THREE, scene, camera, world = null, models, input = null, audio = null, t, seed = 1, onDone, preset = 1, host = null, quality = 'medium', env = null, card = true } = {}) {
  const tr = resolveT(t);
  const { camera: cam } = resolveCamera(THREE, camera);
  const root = new THREE.Group();
  root.name = 'extra-marshaller';
  scene.add(root);

  const job = preset?.id === 'job';   // inside a running day
  const variety = job ? pickVariety({ job: 'marshal', type: preset.type, env, seed }) : null;
  let ss = createMarshallerSim({ preset, seed, variety });
  let stopped = false, ending = null;   // did the player give the STOP?
  const whistles = [];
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

  // Two gloved hands with light wands, held in front of the marshaller's eyes (they move with the camera)
  const wandsRig = new THREE.Group();
  const leftWand = makeHand(THREE);
  const rightWand = makeHand(THREE);
  wandsRig.add(leftWand.sleeve, leftWand.hand, rightWand.sleeve, rightWand.hand);
  root.add(wandsRig);
  const armDir = new THREE.Vector3(), armUp = new THREE.Vector3(0, 1, 0);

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
  const unannounce = variety ? announce(resolveHost(input, host), tr(`variety.${variety}`)) : null;
  const vLook = new THREE.Vector3();
  const lamps = { nav: 1, beacon: 1, landing: 1, cabin: 0 };
  // hand positions in half-screens (x right, y up), wand tilt in radians (+ leans left)
  const wandPose = { lx: -0.52, ly: -0.45, lz: 0.25, rx: 0.52, ry: -0.45, rz: -0.25 };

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

    wandsRig.position.copy(cam.position);
    wandsRig.quaternion?.copy(cam.quaternion);

    // Target wand poses for each classic marshaller signal
    const wave = Math.sin(elapsed * 5.6);
    const slowWave = Math.sin(elapsed * 2.8);
    let tlx = -0.5, tly = -0.45, tlz = 0.25 + wave * 0.35;
    let trx = 0.5, try_ = -0.45, trz = -0.25 - wave * 0.35;
    let glowHex = 0xff6a14;

    if (ss.signal === 'left') {
      // Right wand steady out to the side, left wand beckoning
      tlx = -0.5; tly = -0.38; tlz = 0.1 + wave * 0.55;
      trx = 0.42; try_ = -0.3; trz = -1.45;
    } else if (ss.signal === 'right') {
      // Left wand steady out, right wand beckoning
      tlx = -0.42; tly = -0.3; tlz = 1.45;
      trx = 0.5; try_ = -0.38; trz = -0.1 - wave * 0.55;
    } else if (ss.signal === 'slow') {
      // Both wands out, patting down gently
      tlx = -0.42; tly = -0.42 + slowWave * 0.12; tlz = 1.5;
      trx = 0.42; try_ = -0.42 + slowWave * 0.12; trz = -1.5;
      glowHex = 0xffcb05;
    } else if (ss.signal === 'stop') {
      // Both wands crossed in a bold X!
      tlx = -0.2; tly = -0.42; tlz = -0.72;
      trx = 0.2; try_ = -0.42; trz = 0.72;
      glowHex = 0xff2b20;
    }

    const k = Math.min(1, dt * 11);
    wandPose.lx = lerp(wandPose.lx, tlx, k);
    wandPose.ly = lerp(wandPose.ly, tly, k);
    wandPose.lz = lerp(wandPose.lz, tlz, k);
    wandPose.rx = lerp(wandPose.rx, trx, k);
    wandPose.ry = lerp(wandPose.ry, try_, k);
    wandPose.rz = lerp(wandPose.rz, trz, k);

    // Sized from the screen, so both wands stay in view on a phone held upright and on a wide iPad
    const D = 1.5, hh = D * Math.tan((cam.fov * DEG) / 2), hw = hh * cam.aspect;
    const size = Math.min(hw * 0.5, hh * 0.55) / 0.55;
    place(leftWand, wandPose.lx * hw, wandPose.ly * hh, wandPose.lz, -0.62 * hw, -1.5 * hh, size, D);
    place(rightWand, wandPose.rx * hw, wandPose.ry * hh, wandPose.rz, 0.62 * hw, -1.5 * hh, size, D);
    leftWand.glow(glowHex);
    rightWand.glow(glowHex);
  }

  function place(w, x, y, tilt, elbowX, elbowY, size, D) {
    w.hand.position.set(x, y, -D);
    w.hand.rotation.z = tilt;
    w.hand.scale.set(size, size, size);
    w.sleeve.position.set(x, y - 0.08 * size, -D);
    const dx = x - elbowX, dy = y - 0.08 * size - elbowY;
    w.sleeve.quaternion?.setFromUnitVectors?.(armUp, armDir.set(dx, dy, 0).normalize?.() ?? armDir);
    w.sleeve.scale.set(size, Math.hypot(dx, dy), size);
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
    ss = createMarshallerSim({ preset, seed: seed + tries * 47, variety });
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
    const res = job ? bonus(ss.result(), 'marshal', variety, ss.t) : ss.result();
    if (job) {   // every ending says why; no STOPP of the player's own or a bad stop: no stars, nothing paid
      const n = stopped && !ss.overshot ? res.stars : 0;
      const why = ss.overshot ? 'over' : !stopped ? 'idle' : n ? `good${n}` : 'far';
      // under three stars: name the biggest miss
      const f = res.facts, miss = [[ss.s < 0 ? 'past' : 'short', f.stopErr, 0.85], ['side', f.latErr, 0.9], ['turned', f.angleDeg, 6]].sort((x, y) => y[1] / y[2] - x[1] / x[2])[0];
      const because = !ss.overshot && stopped && n < 3 && miss[1] > miss[2] ? ` ${tr(`marshaller.why.${miss[0]}`, { n: miss[0] === 'turned' ? Math.round(miss[1]) : miss[1].toFixed(1) })}` : '';
      hud.setHint(tr(`marshaller.end.${why}`) + because);
      // shortcut: the whistle is three of the game's beeps, give audio/ a real whistle sound when it gets one
      if (ss.overshot) [0, 180, 360].forEach((ms) => whistles.push(setTimeout(() => audio?.play?.('beep'), ms)));
      ending = { left: 2.6, res: n ? res : null };
      return;
    }
    if (domHost && card !== false) {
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
  hud.setHint(tr(job ? 'marshaller.job.straight' : 'extra.marshaller.intro'));

  function update(dt) {
    if (disposed || paused || !Number.isFinite(dt) || dt <= 0) return;
    const stepDt = Math.min(0.1, dt);
    elapsed += stepDt;
    if (ending && (ending.left -= Math.min(0.1, dt)) <= 0) { const { res } = ending; ending = null; onDone?.(res); return; }

    if (!ss.done) {
      const raw = ctl.read(stepDt);
      inBuf.x = raw.x || 0;
      inBuf.y = raw.y || 0;
      inBuf.action = stopTriggered ? 1 : (raw.action || 0);
      inBuf.signal = stopTriggered ? 'stop' : (raw.signal || btnSignal || null);
      if (inBuf.signal === 'stop' || raw.action > 0.5) stopped = true;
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
    if (job) { if (!ss.done) hud.setHint(tr(`marshaller.job.${ss.cue()}`)); }
    else if (elapsed > 3.2 && !ss.done) hud.setHint(tr(ss.hint));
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
      if (paused) { btnSignal = null; ctl.release(); audio?.engine?.('extra-marshaller', null); }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      audio?.engine?.('extra-marshaller', null);
      ctl.dispose();
      unannounce?.();
      whistles.forEach(clearTimeout);
      hud.dispose();
      planeMesh?.userData?.anim?.dispose?.();
      leftWand.dispose();
      rightWand.dispose();
      leadGeo.dispose(); leadMat.dispose();
      stopGeo.dispose(); stopMat.dispose();
      zoneGeo.dispose(); zoneMat.dispose();
      scene.remove(root);
    },
    get sim() { return ss; },
  };
}

export default create;
