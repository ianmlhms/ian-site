/* Job "fuel" (3D view + contract): drive the tanker, park at the wing, fuel into the green.
 *   create({ THREE, scene, camera, models, input, audio, t, seed, onDone, preset }) -> { update(dt), resize(w, h), pause(on), dispose() } */
import { DEG, createExtraHud, createExtraInput, resolveCamera, resolveHost } from './shared.js';
import { resolveT } from './i18n/index.js';
import { FUEL_PLANES, GREEN, createFuelSim } from './fuel-sim.js';
import { announce, bonus, pickVariety } from './variety.js';

export { FUEL_PLANES, createFuelSim };

export function create({ THREE, scene, camera, models, input = null, audio = null, t, seed = 1, onDone, preset = 0, host = null, quality = 'medium', env = null } = {}) {
  const tr = resolveT(t);
  const { camera: cam } = resolveCamera(THREE, camera);
  const root = new THREE.Group();
  root.name = 'extra-fuel';
  scene.add(root);

  const job = preset?.id === 'job';   // inside a running day
  const variety = job ? pickVariety({ job: 'fuel', type: preset.type, env, seed }) : null;
  let ss = createFuelSim({ preset, seed, variety });

  const planeMesh = models?.createPlane ? models.createPlane(THREE, { type: ss.preset.type, airline: ss.preset.airline, quality }) : null;
  const truckMesh = models?.createVehicle ? models.createVehicle(THREE, { kind: 'fuel' }) : null;
  if (planeMesh) { planeMesh.position.set(ss.plane.x, 0, ss.plane.z); planeMesh.rotation.y = -ss.plane.h; root.add(planeMesh); }
  if (truckMesh) root.add(truckMesh);

  // the mark beside the wing: the tanker's own shape and a breathing ring
  const padGeo = new THREE.PlaneGeometry(10.5, 3.4);
  padGeo.rotateX(-Math.PI / 2);
  const padMat = new THREE.MeshBasicMaterial({ color: 0x35e07f, transparent: true, opacity: 0.45, depthWrite: false, side: THREE.DoubleSide });
  const pad = new THREE.Mesh(padGeo, padMat);
  pad.position.set(ss.mark.x, 0.18, ss.mark.z);
  pad.rotation.y = -ss.mark.h;
  const ringGeo = new THREE.RingGeometry(6, 7.2, 40);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({ color: 0x35e07f, transparent: true, opacity: 0.85, depthTest: false, side: THREE.DoubleSide });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.position.set(ss.mark.x, 0.35, ss.mark.z);
  ring.renderOrder = 5;
  root.add(pad, ring);

  const domHost = resolveHost(input, host);
  const hud = createExtraHud(domHost, { t: tr, stick: true, dials: [{ id: 'time', value: '0 s', label: tr('extra.time') }] });
  const unannounce = variety ? announce(domHost, tr(`variety.${variety}`)) : null;
  const ctl = createExtraInput(input, { pad: hud.pad, stickEl: hud.stickEl, knobEl: hud.knobEl });

  let holding = false;
  const button = hud.addButton(tr('fuel.btn'), { cls: 'sign', onHold: (on) => { holding = on; } });
  if (button) button.hidden = true;

  // the gauge: green zone and needle
  let gauge = null, needle = null;
  if (domHost && typeof document !== 'undefined') {
    gauge = document.createElement('div');
    gauge.className = 'fx-gauge';
    gauge.setAttribute('role', 'meter');
    gauge.setAttribute('aria-label', tr('fuel.gauge'));
    gauge.style.cssText = 'position:absolute;left:50%;bottom:calc(96px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);width:min(420px,70vw);height:34px;border-radius:12px;background:#17181c;box-shadow:0 0 0 3px #fff;overflow:hidden;pointer-events:none';
    const zone = document.createElement('i'), mid = document.createElement('i');
    zone.style.cssText = `position:absolute;top:0;bottom:0;left:${GREEN[0] * 100}%;width:${(GREEN[1] - GREEN[0]) * 100}%;background:#35e07f`;
    mid.style.cssText = 'position:absolute;top:0;bottom:0;width:6px;margin-left:-3px;background:#ffcb05';
    gauge.append(zone, mid);
    gauge.hidden = true;
    needle = mid;
    domHost.appendChild(gauge);
  }

  const aim = { x: 0, z: 0 };
  const inBuf = { aim: null, fuel: false };
  const vCam = new THREE.Vector3();
  const vLook = new THREE.Vector3();
  let paused = false, disposed = false, elapsed = 0, touched = false, ending = null, lift = 0;

  // one steady view with the plane, the start and the mark in it, from behind the tail: the tall floodlight mast stands in front of the nose
  function frameCamera() {
    const pts = [[ss.mark.x, ss.mark.z]];
    for (const [a, b] of [[6, 0], [-6, 0], [0, 6], [0, -6]]) pts.push([ss.truck.x + a, ss.truck.z + b]);
    const h = ss.plane.h, c = Math.cos(h), s = Math.sin(h), spec = ss.spec;
    for (const [lx, lz] of [[spec.gearX, 0], [spec.gearX - spec.length, 0], [0, spec.span / 2], [0, -spec.span / 2]]) pts.push([ss.plane.x + lx * c - lz * s, ss.plane.z + lx * s + lz * c]);
    const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2;
    const tanV = Math.tan((cam.fov * DEG) / 2), tanH = tanV * cam.aspect, flat = 0.5, up = 0.866;
    let dist = 40;
    for (const [x, z] of pts) {
      const dx = x - cx, dz = z - cz, depth = -(dx * c + dz * s) * flat, side = dz * c - dx * s, high = (dx * c + dz * s) * up;
      dist = Math.max(dist, depth + Math.max(Math.abs(side) / (tanH * 0.8), Math.abs(high) / (tanV * 0.62)));
    }
    vLook.set(cx, 0, cz);
    vCam.set(cx - c * flat * dist, up * dist, cz - s * flat * dist);
    cam.position.copy(vCam);
    cam.lookAt(vLook);
    cam.updateMatrixWorld?.();
  }

  function draw(dt) {
    const k = ss.truck;
    truckMesh?.position.set(k.x, 0, k.z);
    if (truckMesh) truckMesh.rotation.y = -k.h;
    const a = truckMesh?.userData?.anim;
    lift += ((ss.phase === 'drive' ? 0 : ss.mark.lift) - lift) * Math.min(1, dt * 2);
    a?.lift?.(lift);
    a?.wheels?.(k.v * dt);
    a?.beacon?.(elapsed);
    const breathe = 1 + Math.sin(elapsed * 3) * 0.12;
    ring.scale.set(breathe, 1, breathe);
    ring.visible = ss.phase === 'drive';
    if (gauge) gauge.hidden = ss.phase !== 'fuel';
    if (needle) { needle.style.left = `${ss.level * 100}%`; gauge.setAttribute('aria-valuenow', String(Math.round(ss.level * 100))); }
    if (button) button.hidden = ss.phase !== 'fuel';
    hud.setDial('time', `${Math.round(ss.t)} s`);
  }

  function hint() {
    if (ss.phase === 'fuel') return tr(ss.level < GREEN[0] ? 'fuel.hint.hold' : 'fuel.hint.release');
    if (ss.bumpT > 0) return tr('fuel.hint.bump');
    return ss.dist <= 15 ? tr('fuel.hint.left', { m: Math.max(1, Math.round(ss.dist - 2)) }) : tr('fuel.hint.drive');
  }

  /** every ending says why; no stars = nothing is paid */
  function end() {
    const res = job ? bonus(ss.result(), 'fuel', variety, ss.t) : ss.result();
    const n = res.stars, why = n && n < 3 ? (res.facts.over ? 'over' : 'bump') : '';
    hud.setHint(tr(`fuel.end.${n ? `good${n}` : touched ? 'time' : 'idle'}`) + (why ? ` ${tr(`fuel.why.${why}`)}` : ''));
    ending = { left: 2.6, res: n || !job ? res : null };
  }

  function update(dt) {
    if (disposed || paused || !Number.isFinite(dt) || dt <= 0) return;
    const stepDt = Math.min(0.1, dt);
    elapsed += stepDt;
    if (ending && (ending.left -= stepDt) <= 0) { const { res } = ending; ending = null; onDone?.(res); return; }
    if (!ss.done) {
      const inp = ctl.read(stepDt), len = Math.hypot(inp.x, inp.y), h = ss.plane.h;
      inBuf.aim = null;
      if (len > 0.35) {   // the truck goes the way the player presses, as seen on the screen
        aim.x = (Math.cos(h) * inp.y - Math.sin(h) * inp.x) / len;
        aim.z = (Math.cos(h) * inp.x + Math.sin(h) * inp.y) / len;
        inBuf.aim = aim;
        touched = true;
      }
      inBuf.fuel = holding || inp.action > 0.5;
      if (inBuf.fuel && ss.phase === 'fuel') touched = true;
      ss.step(stepDt, inBuf);
      for (const e of ss.drain()) {
        if (e.type === 'bump') audio?.play?.('bump', { power: 1 });
        else if (e.type === 'parked') audio?.play?.('success');
        else if (e.type === 'done') { audio?.play?.(e.retry ? 'back' : 'success'); end(); }
      }
      if (!ss.done) hud.setHint(hint());
      audio?.engine?.('extra-fuel', ss.done || ss.phase !== 'drive' ? null : { type: 'prop', power: 0.05 + Math.abs(ss.truck.v) * 0.05, x: ss.truck.x, z: ss.truck.z });
    }
    draw(stepDt);
  }

  draw(0.016);
  frameCamera();
  hud.setHint(hint());

  return {
    update,
    resize(w, h) {
      cam.aspect = Math.max(0.3, (w || 1) / Math.max(1, h || 1));
      cam.fov = w < h ? 58 : 48;
      cam.updateProjectionMatrix?.();
      ctl.rest();
      if (!disposed) frameCamera();
    },
    pause(on) {
      paused = Boolean(on);
      if (paused) { holding = false; ctl.release(); audio?.engine?.('extra-fuel', null); }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      audio?.engine?.('extra-fuel', null);
      unannounce?.();
      gauge?.remove();
      ctl.dispose();
      hud.dispose();
      planeMesh?.userData?.anim?.dispose?.();
      truckMesh?.userData?.anim?.dispose?.();
      padGeo.dispose(); padMat.dispose(); ringGeo.dispose(); ringMat.dispose();
      scene.remove(root);
    },
    get sim() { return ss; },
  };
}

export default create;
