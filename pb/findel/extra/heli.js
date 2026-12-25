/* Activity 5 (3D view + contract): RESCUE HELICOPTER.
 * Flies Findel's existing rescue helicopter (type: 'heli') from Findel's H pad to a hospital roof or meadow and back.
 * Shared contract: create({ THREE, scene, camera, world, models, input, audio, t, seed, onDone })
 *   -> { update(dt), resize(w, h), pause(on), dispose() } */
import { createSmoke } from '../fly/effects.js';
import { clamp, createExtraHud, createExtraInput, resolveCamera, resolveHost } from './shared.js';
import { resolveT } from './i18n/index.js';
import { HELI_MISSIONS, createHeliSim } from './heli-sim.js';

export { HELI_MISSIONS, createHeliSim };

function buildHelipad(THREE, radius, colorHex = 0xffcb05) {
  const g = new THREE.Group();
  const discGeo = new THREE.CircleGeometry(radius, 28);
  discGeo.rotateX(-Math.PI / 2);
  const discMat = new THREE.MeshBasicMaterial({ color: 0x383e46, side: THREE.DoubleSide });
  const disc = new THREE.Mesh(discGeo, discMat);
  disc.position.set(0, 0.16, 0);

  const ringGeo = new THREE.RingGeometry(radius - 1.1, radius, 28);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({ color: colorHex, side: THREE.DoubleSide });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.position.set(0, 0.2, 0);

  // Crisp white "H" bars
  const barMat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
  const sideGeo = new THREE.PlaneGeometry(1.4, radius * 0.85);
  sideGeo.rotateX(-Math.PI / 2);
  const crossGeo = new THREE.PlaneGeometry(radius * 0.65, 1.4);
  crossGeo.rotateX(-Math.PI / 2);
  const hL = new THREE.Mesh(sideGeo, barMat); hL.position.set(-radius * 0.28, 0.22, 0);
  const hR = new THREE.Mesh(sideGeo, barMat); hR.position.set(radius * 0.28, 0.22, 0);
  const hC = new THREE.Mesh(crossGeo, barMat); hC.position.set(0, 0.22, 0);

  g.add(disc, ring, hL, hR, hC);
  g.userData.dispose = () => {
    discGeo.dispose(); discMat.dispose();
    ringGeo.dispose(); ringMat.dispose();
    sideGeo.dispose(); crossGeo.dispose(); barMat.dispose();
  };
  return g;
}

function buildHospital(THREE, width, height) {
  const g = new THREE.Group();
  const bodyGeo = new THREE.BoxGeometry(width, height, width);
  const bodyMat = new THREE.MeshStandardMaterial ? new THREE.MeshStandardMaterial({ color: 0xf0f4f7, roughness: 0.7 }) : new THREE.MeshBasicMaterial({ color: 0xf0f4f7 });
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  body.position.set(0, height * 0.5, 0);

  const bandGeo = new THREE.BoxGeometry(width + 0.4, 2.6, width + 0.4);
  const bandMat = new THREE.MeshBasicMaterial({ color: 0x2688a8 });
  const band = new THREE.Mesh(bandGeo, bandMat);
  band.position.set(0, height - 2.2, 0);

  g.add(body, band);
  g.userData.dispose = () => { bodyGeo.dispose(); bodyMat.dispose(); bandGeo.dispose(); bandMat.dispose(); };
  return g;
}

export function create({ THREE, scene, camera, world = null, models, input = null, audio = null, t, seed = 1, onDone, mission = 1, host = null, quality = 'medium', env = null, card = true } = {}) {
  const tr = resolveT(t);
  const { camera: cam } = resolveCamera(THREE, camera);
  const root = new THREE.Group();
  root.name = 'extra-heli';
  scene.add(root);

  const groundFn = world?.groundY ? (x, z) => world.groundY(x, z) : null;
  let ss = createHeliSim({ mission, seed, ground: groundFn });

  // Existing yellow-red Findel rescue helicopter model
  const rig = new THREE.Group();
  rig.rotation.order = 'YZX';
  let heliMesh = models?.createPlane ? models.createPlane(THREE, { type: 'heli', airline: 'gutland', quality }) : null;
  if (heliMesh) rig.add(heliMesh);
  root.add(rig);

  // Findel home helipad + destination pad (hospital roof or sunny meadow)
  const homePad = buildHelipad(THREE, ss.home.radius, 0xffcb05);
  homePad.position.set(ss.home.x, ss.home.y, ss.home.z);
  root.add(homePad);

  const destPad = buildHelipad(THREE, ss.dest.radius, 0x35e07f);
  destPad.position.set(ss.dest.x, ss.dest.y, ss.dest.z);
  root.add(destPad);

  let hospitalMesh = null;
  let meadowMesh = null;
  if (ss.mission.kind === 'hospital' && ss.dest.roofH > 0) {
    hospitalMesh = buildHospital(THREE, ss.dest.radius * 2.15, ss.dest.roofH);
    hospitalMesh.position.set(ss.dest.x, ss.dest.groundY, ss.dest.z);
    root.add(hospitalMesh);
  } else {
    const mGeo = new THREE.CircleGeometry(ss.dest.radius * 2.1, 24);
    mGeo.rotateX(-Math.PI / 2);
    const mMat = new THREE.MeshBasicMaterial({ color: 0x56a64b, side: THREE.DoubleSide });
    meadowMesh = new THREE.Mesh(mGeo, mMat);
    meadowMesh.position.set(ss.dest.x, ss.dest.y + 0.08, ss.dest.z);
    meadowMesh.userData.dispose = () => { mGeo.dispose(); mMat.dispose(); };
    root.add(meadowMesh);
  }

  // Tall glowing beacon ring hovering above the active pad so players spot their goal from 1+ km away
  const beaconGeo = new THREE.RingGeometry(8, 10.5, 28);
  beaconGeo.rotateX(-Math.PI / 2);
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xffcb05, transparent: true, opacity: 0.72, side: THREE.DoubleSide });
  const beaconRing = new THREE.Mesh(beaconGeo, beaconMat);
  root.add(beaconRing);

  const hasShaders = typeof THREE.ShaderMaterial === 'function';
  const wash = hasShaders ? createSmoke(THREE, quality === 'low' ? 50 : 100) : null;
  if (wash) root.add(wash.object);

  const domHost = resolveHost(input, host);
  const hud = createExtraHud(domHost, {
    t: tr,
    stick: true,
    dials: [
      { id: 'dist', value: '0 m', label: tr('heli.dial.dist') },
      { id: 'alt', value: '0 m', label: tr('heli.dial.alt') },
    ],
  });

  let holdUp = false, holdDown = false;
  let paused = false, disposed = false, finishedSent = false;
  let elapsed = 0, tries = 0, washTick = 0, height = 600;

  hud.addButton(`▲ ${tr('heli.btn.up')}`, { onHold: (on) => { holdUp = on; } });
  hud.addButton(`▼ ${tr('heli.btn.down')}`, { cls: 'sign', onHold: (on) => { holdDown = on; } });

  const ctl = createExtraInput(input, { pad: hud.pad, stickEl: hud.stickEl, knobEl: hud.knobEl });
  const inBuf = { x: 0, y: 0, up: 0, down: 0 };
  const vCam = new THREE.Vector3();
  const vLook = new THREE.Vector3();
  const lamps = { nav: 1, beacon: 1, landing: 1, cabin: 0 };

  function syncVisuals(dt, fresh) {
    const h = ss.heli;
    rig.position.set(h.x, h.y, h.z);
    rig.rotation.set(h.roll, -h.h, h.pitch);

    const a = heliMesh?.userData?.anim;
    if (a) {
      lamps.cabin = (env?.night ?? 0) > 0.3 ? 1 : 0;
      a.gear?.(1);
      a.engines?.(h.rotor, dt);
      a.lights?.(lamps, elapsed);
    }

    // Active pad beacon gently bobs above target pad
    const pad = ss.phase === 'return' ? ss.home : ss.dest;
    beaconRing.visible = ss.phase === 'outbound' || ss.phase === 'return';
    if (beaconRing.visible) {
      beaconRing.position.set(pad.x, pad.y + 18 + Math.sin(elapsed * 3) * 3, pad.z);
      beaconMat.color?.setHex?.(ss.phase === 'return' ? 0xffcb05 : 0x35e07f);
    }

    // Gentle rotor downwash puffs near ground/pad
    if (wash) {
      washTick -= dt;
      if (h.agl < 12 && !ss.done && washTick <= 0) {
        washTick = 0.08;
        const ang = (elapsed * 7.3) % (Math.PI * 2);
        const r = 4 + (1 - h.agl / 12) * 3;
        wash.puff(h.x + Math.cos(ang) * r, h.y - h.agl + 0.5, h.z + Math.sin(ang) * r, Math.cos(ang) * 5, 0.8, Math.sin(ang) * 5, 2.4, 3.5, 0.8, 0.22);
      }
      wash.update(dt, height, cam.fov || 52, env?.night ?? 0);
    }

    // Smooth chase camera; lifts slightly when hovering near a pad so the player sees the H beneath the wheels
    const nearPad = clamp(1 - ss.distToPad / 55, 0, 1);
    const back = 24 - nearPad * 4;
    const up = 10 + nearPad * 12;
    vCam.set(h.x - Math.cos(h.h) * back, h.y + up, h.z - Math.sin(h.h) * back);
    vLook.set(h.x + Math.cos(h.h) * (16 - nearPad * 12), h.y - nearPad * 4, h.z + Math.sin(h.h) * (16 - nearPad * 12));
    if (fresh) cam.position.copy(vCam);
    else cam.position.lerp(vCam, Math.min(1, dt * 4.5));
    cam.lookAt(vLook);
    cam.updateMatrixWorld?.();
  }

  function restart() {
    tries++;
    ss = createHeliSim({ mission, seed: seed + tries * 43, ground: groundFn });
    holdUp = holdDown = false;
    finishedSent = false;
    hud.hideCard();
    wash?.clear();
    syncVisuals(0.016, true);
  }

  function emitDone() {
    if (finishedSent) return;
    finishedSent = true;
    audio?.engine?.('extra-heli', null);
    const res = ss.result();
    if (domHost && card !== false) {
      const f = res.facts;
      hud.showCard({
        stars: res.stars,
        title: f.retry ? tr('extra.good0') : tr(`extra.good${res.stars}`),
        tip: f.retry ? tr(ss.hint) : '',
        rows: [
          { label: tr('heli.fact.outbound'), value: `${f.outboundOffset.toFixed(1)} m`, ok: f.outboundOk },
          { label: tr('heli.fact.return'), value: `${f.returnOffset.toFixed(1)} m`, ok: f.returnOk },
          { label: tr('heli.fact.time'), value: `${Math.round(f.duration)} s` },
        ],
        onRetry: restart,
        onDone: () => onDone?.(res),
      });
    } else {
      onDone?.(res);
    }
  }

  syncVisuals(0.016, true);
  hud.setHint(tr('extra.heli.intro'));

  function update(dt) {
    if (disposed || paused || !Number.isFinite(dt) || dt <= 0) return;
    const stepDt = Math.min(0.1, dt);
    elapsed += stepDt;

    if (!ss.done) {
      const raw = ctl.read(stepDt);
      inBuf.x = raw.x || 0;
      inBuf.y = raw.y || 0;
      inBuf.up = Math.max(raw.up || 0, holdUp ? 1 : 0);
      inBuf.down = Math.max(raw.down || 0, holdDown ? 1 : 0);
      ss.step(stepDt, inBuf);

      const events = ss.drain();
      for (let i = 0; i < events.length; i++) {
        const e = events[i];
        if (e.type === 'padLand') audio?.play?.('touchdown');
        else if (e.type === 'returnStart') audio?.play?.('success');
        else if (e.type === 'bounce') audio?.play?.('bump');
        else if (e.type === 'done') {
          audio?.play?.(e.retry ? 'back' : 'success');
          emitDone();
        }
      }
      audio?.engine?.('extra-heli', {
        type: 'prop',
        power: clamp(ss.heli.rotor * 0.8, 0.35, 0.9),
        x: ss.heli.x, z: ss.heli.z,
      });
      audio?.listener?.(cam.position.x, cam.position.z, cam.position.y);
    }

    syncVisuals(stepDt, false);
    hud.setDial('dist', `${Math.round(ss.distToPad)} m`, ss.distToPad <= ss.dest.radius ? 'good' : '');
    hud.setDial('alt', `${Math.round(ss.heli.agl)} m`);
    if (elapsed > 3.2 && !ss.done) hud.setHint(tr(ss.hint));
  }

  function resize(w, h) {
    height = Math.max(1, h || 1);
    cam.aspect = Math.max(0.3, (w || 1) / height);
    cam.fov = w < h ? 62 : 52;
    cam.updateProjectionMatrix?.();
    ctl.rest();
  }

  return {
    update,
    resize,
    pause(on) {
      paused = Boolean(on);
      if (paused) { holdUp = holdDown = false; ctl.release(); audio?.engine?.('extra-heli', null); }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      audio?.engine?.('extra-heli', null);
      ctl.dispose();
      hud.dispose();
      heliMesh?.userData?.anim?.dispose?.();
      homePad.userData.dispose();
      destPad.userData.dispose();
      hospitalMesh?.userData?.dispose?.();
      meadowMesh?.userData?.dispose?.();
      beaconGeo.dispose(); beaconMat.dispose();
      wash?.dispose?.();
      scene.remove(root);
    },
    get sim() { return ss; },
  };
}

export default create;
