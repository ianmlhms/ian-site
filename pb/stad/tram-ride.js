// In the tram: waiting for one, getting in, walking, standing or sitting in it, getting off, and up front the lever (tram-cab.js).
import { TRAM } from '/pb/lux-roam/config.js';
import { INSIDE } from '/pb/lux-drive/tram-body.js';
import { createCab } from './tram-cab.js';
import { soundKit } from './tram-kit.js';
const RAIL = TRAM.lift + TRAM.railHeight,
  OPEN = 0.6, // the share of a door that lets somebody through
  REACH = 4.5, // m to a door: the next one is never further along a tram
  HERE = 2.1, // m: a door right in front of somebody
  CAB_FIRST = 1.5, // m: at the nose of a tram the driver's door counts as nearer
  AISLE = 0.3, // m to each side
  WIDE = 0.95, // the same between the doors
  DOOR_ROOM = 0.75, // m along the tram that belong to a door
  ELBOWS = 0.42, // m round somebody who stands
  EYES = 1.62, // m over the floor
  SEATED = 1.31,
  FRONT = 3.1, // m from the nose: here somebody can go to the lever
  WAIT_NEAR = 34, // m from a stop
  LONG_WAIT = 30, // s: longer than that nobody waits here
  COMES_FROM = 260, // m
  OUT_OF_SIGHT = 420, // m: a tram beyond it may be sent somewhere else
  AWAY = [13, 4.5]; // m behind and over the tram, from outside
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)),
  turn = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export function createRide({ scene, world, transport, day, player, sound, root, labels, blocked, onUse, inWay, putDown, free }) {
  const { network, sim } = transport,
    joints = [0, ...TRAM.modules.map((m, k) => sim.middles[k] + m.half)], // m from the nose
    fromNose = ({ k, x }) => sim.middles[k] - x,
    doors = INSIDE.doors.map(fromNose).sort((a, b) => a - b),
    seats = INSIDE.seats.filter((s) => !s.taken).map((s) => ({ u: fromNose(s), v: s.z, facing: s.facing })),
    others = INSIDE.standing.map((s) => ({ u: fromNose(s), v: s.z }));
  const cab = createCab({ scene, world, transport, day, root, labels, blocked, onUse, inWay });
  let tram = null,
    u = 0, // m from the nose of the tram
    v = 0, // m to the right of its middle
    seat = null,
    yaw = 0, // where the player looks, against the direction of the tram
    pitch = 0,
    outside = false,
    loading = false,
    audio = null,
    waited = 0,
    note = null; // { key, seconds } for the screen
  const spot = {};

  /** A place in a tram in the world: x, y, z and the direction of the tram there. */
  function place(tr, along, side, high = INSIDE.floor, out = spot) {
    let k = 0;
    while (k < joints.length - 2 && along > joints[k + 1]) k++;
    const s = tr.sections[k],
      t = (along - joints[k]) / (joints[k + 1] - joints[k]),
      dx = s.fx - s.rx,
      dz = s.fz - s.rz,
      l = Math.hypot(dx, dz) || 1;
    out.x = s.fx - dx * t - (dz / l) * side;
    out.z = s.fz - dz * t + (dx / l) * side;
    out.y = network.tracks[tr.track].level(tr.s - along) + RAIL + high;
    out.h = Math.atan2(dz, dx);
    return out;
  }
  /** The open door in reach of somebody on the platform. */
  function door() {
    let best = null;
    for (const tr of sim.trams) {
      // At its last stop it takes nobody: it only turns round.
      if (tr.hidden || tr.stop >= network.stops[tr.track].length - 1 || tr.doors < OPEN || Math.hypot(tr.sections[3].fx - player.x, tr.sections[3].fz - player.z) > 40) continue;
      for (const at of [1.2, ...doors]) {
        const p = place(tr, at, TRAM.bodyHalfWidth),
          d = Math.hypot(p.x - player.x, p.z - player.z) - (at < 2 ? CAB_FIRST : 0);
        if (Math.abs(p.y - player.y) < 1.2 && d < (best?.d ?? REACH)) best = { tr, at, d };
      }
    }
    return best;
  }
  function sync() {
    const p = place(tram, u, v);
    Object.assign(player, { x: p.x, y: p.y, z: p.z, heading: turn(p.h + yaw), speed: Math.abs(tram.v), vx: Math.cos(p.h) * tram.v, vz: Math.sin(p.h) * tram.v });
  }
  async function listen() {
    try {
      const TS = await soundKit();
      const bus = sound.bus;
      if (!audio && bus) audio = TS.audio.create({ context: bus.ctx });
      cab.setSound(audio);
    } catch (e) {
      console.warn('[stad] the tram stays silent', e);
    }
  }
  function board({ tr, at }) {
    tram = tr;
    u = at;
    v = 0;
    seat = null;
    yaw = 0;
    pitch = 0;
    outside = false;
    player.mode = 'tram';
    listen();
    sync();
  }
  /** Out through the nearest door, onto the platform. */
  function leave() {
    const at = doors.reduce((p, q) => (Math.abs(q - u) < Math.abs(p - u) ? q : p)),
      p = { ...place(tram, at, TRAM.bodyHalfWidth + 0.95, 0) };
    if (cab.on) finish();
    tram.held = false;
    tram = null;
    audio?.setMuted(true);
    putDown({ x: p.x, z: p.z, y: p.y + 0.3, heading: turn(p.h + Math.PI / 2) });
  }
  function finish() {
    const marks = cab.stop(),
      n = marks.perfectStops + marks.okStops + marks.fairStops + marks.overruns + marks.shortStops - 1; // the first one was no stop of theirs
    player.mode = 'tram';
    u = FRONT + 0.5;
    v = 0;
    yaw = pitch = 0;
    if (n > 0) note = { key: 'shiftOver', values: [n, Math.max(0, marks.perfectStops - 1)], seconds: 6 };
  }
  async function takeLever() {
    loading = true;
    tram.held = true;
    note = { key: 'loadingCab', seconds: 20 };
    try {
      await cab.ready();
      // In the meantime the player may have got off.
      if (player.mode !== 'tram' || !tram) return;
      cab.start(tram);
      player.mode = 'tramcab';
      seat = null;
      yaw = pitch = 0;
      outside = false;
      u = 2;
      v = 0;
      note = null;
    } catch (e) {
      console.error(e);
      if (tram) tram.held = false;
      note = { key: 'noCab', seconds: 4 };
    } finally {
      loading = false;
    }
  }
  const atStop = () => tram.mode === 'dwell' && tram.doors > OPEN,
    nearestSeat = () => seats.filter((s) => Math.abs(s.u - u) < 1.3).sort((p, q) => Math.hypot(p.u - u, p.v - v) - Math.hypot(q.u - u, q.v - v))[0];

  return {
    cab,
    get active() {
      return player.mode === 'tram' || player.mode === 'tramcab';
    },
    get tram() {
      return tram;
    },
    get inside() {
      return !!tram && !outside;
    },
    place,
    label: cab.label,
    /** What the button would do now: a text key, or null. `car`: one stands beside the player, so the door has to be right here. */
    near(car = null) {
      if (loading) return null;
      if (player.mode === 'tramcab') return cab.state.v < 0.1 ? 'leaveCab' : null;
      if (player.mode !== 'tram') {
        const d = door();
        return d && (!car || d.d < HERE) && (d.at < 2 ? 'driveTram' : 'getInTram');
      }
      if (u < FRONT && atStop() && tram.stop < network.stops[tram.track].length - 1) return 'driveTram';
      if (atStop()) return 'getOffTram';
      if (seat) return 'standUp';
      return nearestSeat() ? 'sitDown' : null;
    },
    use() {
      const what = this.near();
      if (what === 'leaveCab') {
        // At a stop straight out, between two stops back to the passengers.
        if (tram.doors > OPEN) leave();
        else finish();
      } else if (what === 'getInTram') board(door());
      else if (what === 'driveTram') {
        if (player.mode !== 'tram') board(door());
        takeLever();
      } else if (what === 'getOffTram') leave();
      else if (what === 'standUp') {
        seat = null;
        v = 0;
      } else if (what === 'sitDown') {
        seat = nearestSeat();
        u = seat.u;
        v = seat.v;
        yaw = seat.facing > 0 ? 0 : Math.PI;
      }
      return what;
    },
    look(dx, dy) {
      yaw = turn(yaw + dx);
      pitch = clamp(pitch + dy, -0.9, 0.9);
    },
    nextCamera() {
      outside = !outside;
    },
    /** One frame of somebody in the tram. The simulation itself runs with the scenery. */
    update(dt, input) {
      if (player.mode === 'tramcab') {
        for (const e of cab.update(dt)) {
          if (e.type === 'stopRated' && cab.state.t > 1) note = { key: 'rated', values: [e.rating], seconds: 3.5 };
          else if (e.type === 'blocked') note = { key: 'ringBell', seconds: 3 };
          else if (e.type === 'spad') note = { key: 'passedRed', seconds: 5 };
          else if (e.type === 'missedStop') note = { key: 'missedStop', seconds: 4 };
          else if (e.type === 'doorWarning') audio?.doorChime();
          else if (e.type === 'doorsOpening') audio?.doorOpen();
          else if (e.type === 'doorsClosing') audio?.doorClose();
        }
      } else if (input && !seat) {
        const along = input.y * Math.cos(yaw) - input.x * Math.sin(yaw),
          side = input.y * Math.sin(yaw) + input.x * Math.cos(yaw),
          pace = (input.run ? 2.2 : 1.3) * dt;
        u = clamp(u - along * pace, sim.middles[0] - INSIDE.cabWall + 0.35, sim.length - (sim.middles[0] - INSIDE.cabWall + 0.35));
        const room = doors.some((d) => Math.abs(d - u) < DOOR_ROOM) ? WIDE : AISLE;
        v = clamp(v + side * pace, -Math.max(room, Math.abs(v) - pace), Math.max(room, Math.abs(v) - pace));
        for (const o of others) {
          const d = Math.hypot(u - o.u, v - o.v);
          if (d < ELBOWS) v = clamp(v + (v >= o.v ? 1 : -1) * (ELBOWS - d), -WIDE, WIDE);
        }
      }
      // The end of the line: everybody off before it turns round.
      const last = tram.stop >= network.stops[tram.track].length - 1;
      if (player.mode === 'tram' && last && tram.mode === 'dwell' && tram.timer < 3 && !loading) {
        leave();
        note = { key: 'terminus', seconds: 5 };
        return;
      }
      sync();
    },
    sound(dt, { rain, muted }) {
      if (!audio || !tram) return;
      audio.setMuted(muted);
      const s = cab.state,
        driving = player.mode === 'tramcab';
      audio.update({
        speedMs: tram.v, lever: driving ? s.lever : tram.v > 1 ? 1 : 0, accelMs2: driving ? s.a : 0, traction: driving ? s.tractionFrac : 0.3, sound: 'tram', train: 'tram', cars: 7, carLength: 45 / 7,
        camera: outside ? 'outside' : driving ? 'cab' : 'inside', curvature: 0, rain, doorsOpen01: tram.doors, brakePct: driving ? s.brakePct : 0, timeScale: 1,
      });
    },
    hush() {
      audio?.setMuted(true);
    },
    camera() {
      if (!tram || (player.mode !== 'tram' && player.mode !== 'tramcab')) return null;
      const driving = player.mode === 'tramcab';
      if (driving) cab.draw(!outside, day.env.state.night);
      const p = place(tram, outside ? sim.length / 3 : u, outside ? 0 : v, INSIDE.floor + (seat ? SEATED : EYES)),
        a = p.h + yaw;
      if (outside) {
        let t = 0.15;
        const at = (k) => [p.x - Math.cos(a) * AWAY[0] * k * 1.6, p.y + (AWAY[1] + pitch * 9) * k, p.z - Math.sin(a) * AWAY[0] * k * 1.6];
        while (t < 1 && free(...at(t + 0.05))) t += 0.05;
        const [x, y, z] = at(t);
        return { x, y, z, tx: p.x, ty: p.y + 0.4, tz: p.z, fov: 60 };
      }
      let eye = p,
        down = pitch;
      if (driving) {
        const { eye: local, eyeLookAt } = cab.model.group.userData;
        eye = local.clone().applyMatrix4(cab.model.group.matrix);
        down += Math.atan2(local.y - eyeLookAt.y, Math.abs(local.z - eyeLookAt.z));
      }
      return { x: eye.x, y: eye.y, z: eye.z, tx: eye.x + Math.cos(a) * Math.cos(down) * 4, ty: eye.y - Math.sin(down) * 4, tz: eye.z + Math.sin(a) * Math.cos(down) * 4, fov: driving ? 58 : 66 };
    },
    /** For somebody on foot at a stop: which tram comes, and when. A line with a few trams gets one sent here. */
    waiting(dt) {
      let best = null;
      network.stops.forEach((list, track) =>
        list.forEach((stop, i) => {
          if (i === list.length - 1) return;
          const p = network.tracks[track].at(stop.s, spot),
            right = (player.z - p.z) * p.dx - (player.x - p.x) * p.dz,
            d = Math.hypot(player.x - p.x, player.z - p.z);
          // The platform is on the right of the track.
          if (d < WAIT_NEAR && right > 0.8 && right < 7 && (!best || right < best.right)) best = { track, i, right };
        }),
      );
      if (!best) {
        waited = 0;
        return null;
      }
      const { track, i } = best,
        mark = sim.frontMark(track, i),
        coming = sim.trams.filter((t) => !t.hidden && t.track === track && t.s <= mark + 1).sort((a, b) => b.s - a.s)[0],
        left = coming ? (mark - coming.s) / 9 + Math.max(0, i - coming.stop) * TRAM.dwell : Infinity;
      waited += dt;
      if (left > LONG_WAIT && waited > 1.5) {
        sim.summon(track, i, COMES_FROM, (t) => Math.hypot(t.sections[3].fx - player.x, t.sections[3].fz - player.z) > OUT_OF_SIGHT);
        waited = 0;
      }
      const list = network.stops[track];
      return { to: list[list.length - 1].name, seconds: left, here: !!coming && coming.mode === 'dwell' && coming.stop === i && coming.doors > OPEN };
    },
    /** For the screen: the next stop, and on the lever how far it is. */
    info() {
      if (!tram) return null;
      const list = network.stops[tram.track],
        s = player.mode === 'tramcab' && cab.state;
      return {
        next: s ? s.headingStation?.name : list[tram.stop]?.name,
        to: list[list.length - 1].name,
        here: !s && tram.mode === 'dwell',
        metres: s ? Math.max(0, s.distanceToHeading) : null,
        limit: s ? s.limitKmh : null,
        speed: tram.v,
        desk: !!s && !outside,
        advice: s ? cab.advice() : null,
        seconds: s ? s.departFreeSec : 0,
        done: !!s?.finished,
      };
    },
    /** The next thing to say, once. */
    note() {
      const n = note;
      note = null;
      return n;
    },
    /** The player jumps somewhere else. */
    stop() {
      if (!tram) return;
      if (cab.on) cab.stop();
      tram.held = false;
      tram = null;
      audio?.setMuted(true);
    },
  };
}
