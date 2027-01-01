// Driving the tram: the cab, the brake curves, the timetable and the marks are those of the tram simulator, the line,
// the street and the other trams those of this game. One `drive` is a shift from the stop where the player took the lever.
import { TRAM } from '/pb/lux-roam/config.js';
import { cabKit } from './tram-kit.js';
import { limitsOf, lineFor, signalsOf } from './tram-line.js';
const T = THREE,
  RAIL = TRAM.lift + TRAM.railHeight,
  HALF = TRAM.platform.length / 2,
  TOO_CLOSE = 1.6, // m in front of the nose
  FOLLOW = 160, // m: a tram this far ahead does not wait at its stop any longer
  SOON = 12, // s before the planned time the doors may close
  REPEAT = 0.16, // s between two notches while the key is held
  FIRST = 0.34,
  ASIDE = 1.9; // m from the middle of the track to a signal
const KEYS = { KeyW: 1, ArrowUp: 1, KeyS: -1, ArrowDown: -1 };

export function createCab({ scene, world, transport, day, root, labels, blocked, onUse, inWay }) {
  const { network, sim } = transport;
  let kit = null,
    model = null,
    run = null,
    tram = null,
    state = null,
    audio = null,
    lever = 0,
    press = {},
    way = 0, // the key or button that moves the lever
    repeat = 0,
    horn = false,
    stuck = 0,
    bumped = 0,
    hidden = true;
  const made = [];

  // ---- hands
  const ui = document.createElement('div');
  ui.id = 'cabControls';
  ui.hidden = true;
  ui.innerHTML = `<div class="left"><button type="button" data-do="doors"><svg viewBox="0 0 24 24"><path d="M4 3h16v18H4ZM12 3v18M9 12H7m10 0h-2"/></svg><small></small></button><button type="button" data-do="bell"><svg viewBox="0 0 24 24"><path d="M5 17h14l-2-3V9a5 5 0 0 0-10 0v5ZM10 20h4"/></svg><small></small></button></div><div class="lever"><button type="button" data-do="up"><svg viewBox="0 0 24 24"><path d="M5 15l7-7 7 7"/></svg><small></small></button><output></output><button type="button" data-do="down"><svg viewBox="0 0 24 24"><path d="M5 9l7 7 7-7"/></svg><small></small></button></div>`;
  root.append(ui);
  const notch = ui.querySelector('output'),
    words = Object.fromEntries([...ui.querySelectorAll('button')].map((b) => [b.dataset.do, b]));
  function label() {
    for (const [name, b] of Object.entries(words)) {
      b.querySelector('small').textContent = labels.cab[name];
      b.setAttribute('aria-label', labels.cab[name]);
    }
  }
  const move = (by) => {
    lever = Math.max(-8, Math.min(5, lever + by));
  };
  function hold(by) {
    if (by && by !== way) {
      move(by);
      repeat = FIRST;
    }
    way = by;
  }
  function ring(down) {
    horn = down;
    audio?.horn(down);
  }
  const doors = () => {
    press.doorPress = true;
  };
  ui.addEventListener('pointerdown', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    e.preventDefault();
    b.setPointerCapture?.(e.pointerId);
    const name = b.dataset.do;
    if (name === 'doors') doors();
    else if (name === 'bell') ring(true);
    else hold(name === 'up' ? 1 : -1);
  });
  for (const type of ['pointerup', 'pointercancel'])
    ui.addEventListener(type, () => {
      hold(0);
      if (horn) ring(false);
    });
  ui.addEventListener('contextmenu', (e) => e.preventDefault());
  ui.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
  addEventListener('keydown', (e) => {
    if (!run || blocked()) return;
    if (KEYS[e.code]) {
      if (!e.repeat) hold(KEYS[e.code]);
      e.preventDefault();
    } else if (e.repeat) return;
    else if (e.code === 'KeyD') doors();
    else if (e.code === 'KeyH') ring(true);
    else if (e.code === 'KeyX' || e.code === 'Space') lever = -8;
  });
  addEventListener('keyup', (e) => {
    if (KEYS[e.code] === way) hold(0);
    if (e.code === 'KeyH' && horn) ring(false);
  });
  addEventListener('blur', () => {
    hold(0);
    if (horn) ring(false);
  });
  const before = {};
  function gamepad() {
    const g = [...(navigator.getGamepads?.() || [])].find((p) => p?.connected);
    if (!g) return;
    const down = (i) => !!g.buttons[i]?.pressed,
      changed = (i) => {
        const now = down(i),
          was = before[i];
        before[i] = now;
        return now !== !!was && { now };
      };
    const stick = -Math.round(g.axes[1] || 0),
      want = down(12) || down(7) ? 1 : down(13) || down(6) ? -1 : stick;
    if (want !== (before.way || 0)) hold(want);
    before.way = want;
    if (changed(0)?.now) doors();
    const bell = changed(1);
    if (bell) ring(bell.now);
    if (changed(3)?.now) onUse();
  }

  // ---- the line
  const lines = [];
  function lineOf(k) {
    if (lines[k]) return lines[k];
    const track = network.tracks[k],
      stops = network.stops[k],
      at = stops.map((s) => s.s);
    const signals = signalsOf(
      track,
      at,
      (x, z) => {
        const q = world.near(x, z);
        return q && !q.e.bridge && !q.e.tube && Math.abs(q.h - world.elevation(x, z)) < 2 ? { h: q.e.h, w: q.e.w, dist: q.dist } : null;
      },
      HALF,
    );
    return (lines[k] = { track, stops, signals, marks: stops.map((_, i) => sim.frontMark(k, i)), limits: limitsOf(track.length, at, kit[1], k === 1, (s) => sim.limitAt(k, s)) });
  }

  // ---- signals beside the track: a post with a bar of light, lying for stop, upright for go, as in the city
  const post = new T.InstancedMesh(new T.CylinderGeometry(0.06, 0.06, 2.9, 8), new T.MeshLambertMaterial({ color: 0x3a4249 }), 64),
    head = new T.InstancedMesh(new T.BoxGeometry(0.16, 0.62, 0.34), new T.MeshLambertMaterial({ color: 0x15191d }), 64),
    bar = new T.InstancedMesh(new T.BoxGeometry(0.03, 0.3, 0.06), new T.MeshBasicMaterial({ color: 0xfff4dc }), 64);
  const places = [];
  for (const mesh of [post, head, bar]) {
    mesh.frustumCulled = false;
    mesh.visible = false;
    scene.add(mesh);
  }
  const M = new T.Matrix4(),
    spin = new T.Matrix4(),
    LYING = new T.Matrix4().makeRotationX(Math.PI / 2);
  function plant(line) {
    places.length = 0;
    line.signals.forEach((s) => {
      const p = line.track.at(s, {});
      places.push(new T.Matrix4().makeRotationY(-Math.atan2(p.dz, p.dx)).setPosition(p.x - p.dz * ASIDE, line.track.level(s), p.z + p.dx * ASIDE));
    });
    places.forEach((m, i) => {
      post.setMatrixAt(i, M.makeTranslation(0, 1.45, 0).premultiply(m));
      head.setMatrixAt(i, M.makeTranslation(0, 2.75, 0).premultiply(m));
    });
    for (const mesh of [post, head, bar]) {
      mesh.count = places.length;
      mesh.visible = true;
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
  function shine() {
    for (const { index, aspect } of run.signalAspects()) {
      M.makeTranslation(-0.09, 2.75, 0);
      if (aspect === 'red') M.multiply(spin.copy(LYING));
      bar.setMatrixAt(index, M.premultiply(places[index]));
    }
    bar.instanceMatrix.needsUpdate = true;
  }

  /** Something in the way of the nose: a car, somebody's legs, the next tram. */
  function inTheWay() {
    const track = network.tracks[tram.track],
      p = {};
    let gap = Infinity;
    for (const o of sim.trams) {
      if (o === tram || o.hidden || o.track !== tram.track || o.s <= tram.s) continue;
      const free = o.s - sim.length - tram.s;
      if (free < FOLLOW && o.mode === 'dwell' && o.timer > 2.4) o.timer = 2.4;
      gap = Math.min(gap, free);
    }
    if (gap < TOO_CLOSE) return true;
    track.at(Math.min(track.length, tram.s + TOO_CLOSE), p);
    return inWay(p.x, p.z, TRAM.bodyHalfWidth - 0.15, track.level(tram.s));
  }

  return {
    get on() {
      return !!run;
    },
    get state() {
      return state;
    },
    get model() {
      return model;
    },
    get summary() {
      return run?.summary();
    },
    label,
    setSound(value) {
      audio = value;
    },
    /** Fetches what a driver needs. */
    async ready() {
      kit ??= await cabKit();
      model ??= kit[0].cab.create(kit[0].config.trains.find((v) => v.id === 'tram'), { quality: 'medium' });
      if (!model.group.parent) {
        model.group.matrixAutoUpdate = false;
        model.group.visible = false;
        scene.add(model.group);
      }
    },
    /** Takes the lever of a tram that stands at a stop. */
    start(taken) {
      const TS = kit[0],
        line = lineOf(taken.track),
        train = TS.config.trains.find((v) => v.id === 'tram'),
        list = lineFor({ ...line, first: taken.stop, half: HALF });
      const clockStart = Math.round(day.env.state.hour * 3600),
        plan = TS.sim.buildTimetable(list, train, { clockStart }),
        early = Math.max(0, plan.stops[0].dep - TS.sim.constants.DEPART_FREE_BEFORE_S - SOON);
      // Who takes over a tram finds it full: it leaves as soon as the doors are shut.
      const timetable = TS.sim.timetableFrom(list, clockStart, plan.stops.map((p, i) => [i ? p.arr - early : 0, p.dep - early]), plan.total - early);
      run = TS.sim.create({ train, track: list, timetable, options: { clockStart } });
      tram = taken;
      tram.driven = true;
      tram.held = false;
      lever = 0;
      stuck = bumped = 0;
      press = { doorPress: true };
      plant(line);
      made.length = 0;
      state = run.step(0.001, { lever: 0, passengers: 120 });
    },
    /** One frame. Returns what happened in the simulator: [{ type, ... }]. */
    update(dt) {
      gamepad();
      if (way && (repeat -= dt) < 0) {
        move(way);
        repeat = REPEAT;
      }
      const wasOpen = tram.doors;
      state = run.step(dt, { ...press, lever });
      press = {};
      if (state.v > 0.2 && inTheWay()) {
        if (state.v > 1.5) bumped = 1;
        run.setSpeed(0);
        state = { ...state, v: 0 };
      }
      stuck = state.v < 0.05 && state.lever > 0 && inTheWay() ? stuck + dt : 0;
      tram.s = state.s;
      tram.v = state.v;
      // At first the doors are open already.
      tram.doors = state.t < 2.2 ? Math.max(wasOpen, state.doorsOpen01) : state.doorsOpen01;
      tram.mode = state.doorPhase === 'open' ? 'dwell' : 'run';
      notch.textContent = lever > 0 ? '+' + lever : lever < -7 ? '!' : lever;
      notch.dataset.way = Math.sign(lever);
      shine();
      const events = [...state.events];
      if (bumped) events.push({ type: 'blocked' });
      bumped = 0;
      return events;
    },
    /** What to do next: a text key. It follows the work of a driver from stop to stop. */
    advice() {
      const s = state;
      if (s.finished) return 'terminus';
      if (stuck > 0.5) return 'ringBell';
      if (s.doorPhase === 'open') return s.departFreeSec > 0 ? 'boarding' : 'shutDoors';
      if (s.doorPhase !== 'closed') return null;
      if (s.signalAspect === 'red' && s.nextSignalDistance < 220) return s.v > 0.3 ? 'redAhead' : 'waitRed';
      if (s.readyToDepart) return 'pullUp';
      if (s.platformIndex === s.nextStationIndex && s.platformIndex >= 0 && s.v < 1) {
        if (s.v < 0.13) return 'openDoors';
        if (s.distanceToHeading < 1) return 'brakeStop';
      }
      if (s.overspeed) return 'tooQuick';
      if (s.guide.state === 'late') return 'brakeHard';
      if (s.guide.state === 'brake') return s.guide.kind === 'stop' ? 'brakeStop' : 'brakeLimit';
      if (s.v < 0.3) return 'pullUp';
      return null;
    },
    /** Puts the cab round the driver. `inside`: seen from the seat. */
    draw(inside, night) {
      const sec = tram.sections[0],
        track = network.tracks[tram.track],
        dx = sec.fx - sec.rx,
        dz = sec.fz - sec.rz,
        flat = Math.hypot(dx, dz),
        y0 = track.level(tram.s) + RAIL,
        y1 = track.level(tram.s - flat) + RAIL;
      const ahead = new T.Vector3(dx, y0 - y1, dz).normalize(),
        right = new T.Vector3().crossVectors(ahead, new T.Vector3(0, 1, 0)).normalize(),
        up = new T.Vector3().crossVectors(right, ahead),
        nose = -model.group.userData.frame.zF;
      const g = model.group;
      g.matrix.makeBasis(right, up, ahead.clone().negate()).setPosition(sec.fx - ahead.x * nose, y0 - ahead.y * nose, sec.fz - ahead.z * nose);
      g.matrixWorldNeedsUpdate = true;
      g.visible = inside;
      transport.tram.cab.value = inside ? tram.id : -1;
      if (inside)
        model.update({
          lever: state.lever, speedKmh: state.v * 3.6, limitKmh: state.limitKmh, signalAspect: state.signalAspect, doorsOpen01: state.doorsOpen01, doorsReleased: state.doorsReleased,
          doorSide: 'right', night, horn, powerKw: state.powerKw, brakePct: Math.round(state.brakePct * 100),
        });
      g.updateMatrixWorld(true);
      return g;
    },
    show(value) {
      if (hidden === !value) return;
      hidden = !value;
      ui.hidden = hidden;
      if (hidden) hold(0);
    },
    /** Lets go: the tram drives on by itself. Returns the marks of the shift. */
    stop() {
      const marks = run.summary();
      ring(false);
      hold(0);
      run = null;
      model.group.visible = false;
      for (const mesh of [post, head, bar]) mesh.visible = false;
      transport.tram.cab.value = -1;
      sim.release(tram);
      tram = null;
      return marks;
    },
  };
}
