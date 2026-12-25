// The turnaround: jobs at a parked plane and the few vehicles that do them. Vehicles drive real ways and give way to planes.
import { SIZES, STAND_BY_ID } from "../airport.js";
import { TYPES } from "./types.js";
import { STEP as POSE, wrap } from "./track.js";
import { drivePlan, sampleRoad, slotOf, areaOf } from "./roads.js";
import { createPax, OFF_SHARE } from "./pax.js";

const FAST = 15, CREEP = 3.2, BACK = 3.6, TURN_RATE = 2.6;
const BRIDGE_TIME = 4, PAX_PACE = 1.3;        // the passenger buses hurry: the terminal is far from some stands
const LONG_WAIT = 25, OVER_TIME = 5.5;
const CROOKED = 12;                           // seconds lost when a plane stands crooked

/** Planes on a remote stand need a bus; people walk to small planes near the pier. */
const needsBus = c => c.stand[0] === "G" || (/^V(2|3)/.test(c.stand) && c.size !== "S");

export function createService(S) {
  const jobs = [], vehicles = S.vehicles = [];
  const areaSlots = { pax: 0, cargo: 0 };
  const addVehicle = (kind, area) => {
    const slot = areaSlots[area]++, home = slotOf(area, slot);
    const pub = { id: vehicles.length + 1, kind, x: home.x, z: home.z, h: home.h, speed: 0, busy: false, load: 0 };
    vehicles.push({ pub, kind, area, slot, x: home.x, z: home.z, h: pub.h, v: 0, prev: { x: home.x, z: home.z, h: pub.h }, legs: [], s: 0, at: { home }, task: null, waited: 0, state: "home" });
    S.state.vehicles.push(pub);
  };
  for (const [key, count] of Object.entries(S.kit.vehicles)) {
    const [kind, area = "pax"] = key.split("@");
    for (let i = 0; i < count; i++) addVehicle(kind, area);
  }

  const pax = createPax(S, (v, to) => send(v, to));

  // ---- jobs ----
  function start(c) {
    const type = TYPES[c.type], stand = STAND_BY_ID[c.stand], tasks = [];
    for (const [kind, seconds] of Object.entries(type.needs)) {
      if (kind === "stairs" && stand.bridge) tasks.push({ kind: "bridge", total: BRIDGE_TIME, left: BRIDGE_TIME, state: "work", vehicle: null });
      else tasks.push({ kind, total: seconds / S.kit.speed, left: seconds / S.kit.speed, state: "wait", vehicle: null });
    }
    if (c.trouble === "crooked") for (const task of tasks) if (task.kind === "stairs" || task.kind === "bridge") task.left = task.total += CROOKED;
    if (type.people && needsBus(c)) tasks.push({ kind: "bus", total: 2, left: 2, state: "wait", vehicle: null });
    const area = areaOf(c.stand), canDo = task => task.state === "work" || vehicles.some(v => v.kind === task.kind && v.area === area);
    const doable = tasks.filter(canDo);                         // a job without any vehicle for it (no catering yet) is left out, else the plane waits for ever
    const people = type.people * (stand.bridge ? 0.75 : 1) * S.kit.boarding;
    c.job = { plane: c, area, tasks: doable, people, moved: 0, startedAt: S.t, settled: {}, first: null };
    c.pub.service = Object.fromEntries([...doable.map(task => [task.kind, 0]), ...(people ? [["pax", 0]] : [])]);
    jobs.push(c.job);
  }
  const taskOf = (job, kind) => job.tasks.find(task => task.kind === kind);
  const isUp = task => !task || task.left <= 0;                 // stairs and bus stay until everybody is on board

  function stepJob(job, dt) {
    const c = job.plane, frozen = c.event?.kind === "bagCart";
    const doors = isUp(taskOf(job, "bridge")) && isUp(taskOf(job, "stairs")) && isUp(taskOf(job, "bus"));
    if (job.people && doors && job.moved < job.people) {
      const off = job.people * OFF_SHARE, food = taskOf(job, "catering");
      if (job.moved < off || !food || food.left <= 0) job.moved = Math.min(job.people, job.moved + dt);
      c.pub.service.pax = job.moved / job.people;
    }
    const seated = !job.people || job.moved >= job.people;
    // The tug comes early only when nobody else could want it: else who gets it first is the desk's question.
    if (!job.tasks.some(task => task.state === "wait") && (seated || job.moved > job.people * 0.5) && tugsOf(job.area) >= waitingForTug(job.area)) callTug(c);
    for (const task of job.tasks) {
      if (task.state === "work" && task.left > 0 && !(frozen && task.kind === "bags")) task.left = Math.max(0, task.left - dt);
      c.pub.service[task.kind] = 1 - task.left / task.total;
      const stays = task.kind === "stairs" || task.kind === "bridge" || task.kind === "bus";
      if (task.state === "work" && task.left <= 0 && (!stays || seated)) {
        task.state = "done";
        if (task.vehicle) leave(task.vehicle);
      }
    }
    if (!seated || job.tasks.some(task => task.state !== "done")) return;
    if (vehicles.some(v => v.near === c.id)) return;            // the last one still backs out
    jobs.splice(jobs.indexOf(job), 1);
    c.job = null; c.serviced = true;
    S.emit("serviceDone", c, { stand: c.stand });
  }

  // ---- vehicles ----
  function send(v, to, near = null) {
    v.legs = drivePlan({ x: v.x, z: v.z, ...(v.at ?? null) }, to);
    v.s = 0; v.at = null; v.waited = 0; v.stop = 0;
    if (v.extra) v.goal = to;
    v.near = v.legs[0].reverse ? v.near : near;                 // still touches the plane it leaves
    v.nextNear = near;
  }
  function leave(v) {
    v.task = null; v.pub.busy = false; v.pub.load = v.kind === "bags" || v.kind === "belt" ? 1 : 0;
    v.state = "free";
    if (!nextTask(v)) goHome(v);
  }
  function goHome(v) { send(v, { area: v.area, slot: v.slot }); v.state = "home"; }
  /** waits for a truck: not while the player has it in hand, nor right after they botched it */
  const open = (t, kind) => t.kind === kind && t.state === "wait" && !t.hand && !(t.holdUntil > S.t);
  const fuelOf = c => c.job?.tasks.find(t => t.kind === "fuel");
  const idle = (kind, area) => { let n = 0; for (const v of vehicles) if (v.kind === kind && v.area === area && !v.pub.busy) n++; return n; };
  let contested = null;
  function nextTask(v) {
    if (v.kind === "tug") return false;
    let job = null, second = null;
    for (const j of jobs) {
      if (j.area !== v.area || !j.tasks.some(t => open(t, v.kind))) continue;
      if (!job || (j.first === v.kind && job.first !== v.kind)) { second = job; job = j; } else second ??= j;
    }
    if (!job) return false;
    // Two planes, one vehicle: it waits until the desk has said who comes first.
    if (second && !job.settled[v.kind] && !second.settled[v.kind] && idle(v.kind, v.area) <= 1) {
      contested = { kind: v.kind, a: job.plane, b: second.plane };
      return false;
    }
    const task = job.tasks.find(t => open(t, v.kind)), c = job.plane;
    task.state = "coming"; task.vehicle = v; v.task = task; v.pub.busy = true; v.pub.load = v.kind === "bags" ? 1 : 0.5;
    v.state = "out"; v.goal = { stand: c.stand, kind: v.kind, size: c.size, type: c.type };
    send(v, v.goal, c.id);
    return true;
  }
  /** A plane stands on the crossing or gets there before a vehicle would be over it. */
  const laneBusy = cross => S.traffic.movers.some(m => {
    const from = Math.floor(m.s / POSE), last = Math.min(m.track.n - 1, from + Math.ceil(m.v * OVER_TIME / POSE) + 2);
    if (m.res >= m.goal && m.v < 0.05) return false;
    for (let i = from; i <= last; i++) if (Math.hypot(m.track.x[i] - cross.x, m.track.z[i] - cross.z) < 36) return true;
    return false;
  });
  /** the fleet looks at the fleet only; passenger buses also look at each other (and give up after a while instead of locking) */
  const tooClose = v => vehicles.some(o => !(v.extra && o.kind === "bus") && inWay(v, o)) || (!!v.extra && v.waited < LONG_WAIT && pax.buses.some(o => inWay(v, o)));
  const inWay = (v, o) => {
    if (o === v || o.at || (!o.legs.length && o.state !== "push")) return false;
    const dx = o.x - v.x, dz = o.z - v.z;
    if (dx * dx + dz * dz > 100) return false;
    const c = Math.cos(v.h), s = Math.sin(v.h), ahead = dx * c + dz * s;
    return ahead > 1 && Math.abs(dz * c - dx * s) < 2.2 && Math.cos(o.h - v.h) > 0.5;
  };
  const point = { x: 0, z: 0, h: 0 }, later = { x: 0, z: 0, h: 0 };

  function drive(v, dt) {
    const leg = v.legs[0];
    if (!leg) { v.v = 0; return; }
    const left = leg.length - v.s, brake = Math.sqrt(2 * 3 * Math.max(0, left));
    sampleRoad(leg, v.s, point); sampleRoad(leg, v.s + 5, later);
    const bend = Math.abs(later.h - point.h) / 5, last = v.legs.length === 1 && left < 9 ? CREEP : v.extra ? FAST * PAX_PACE : FAST;
    let target = Math.min(leg.reverse ? BACK : last * S.kit.drive, bend > 0.01 ? Math.sqrt(3.4 / bend) : FAST * S.kit.drive, brake + 0.4);
    target *= Math.max(0.15, Math.cos(wrap(point.h - v.h)));     // turns on the spot before it drives off
    const stop = leg.stops[v.stop];
    if (stop && !leg.reverse) {
      if (v.s > stop.s) v.stop++;
      else if (stop.s - v.s < 22 && (laneBusy(stop.cross) && v.waited < LONG_WAIT)) { target = Math.min(target, Math.sqrt(2 * 3.5 * Math.max(0, stop.s - v.s - 1))); if (v.v < 0.2) v.waited += dt; }
    }
    if (!leg.reverse && tooClose(v)) { target = 0; if (v.extra) v.waited += dt; }
    if (v.stopAt < Infinity && !leg.reverse) target = Math.min(target, Math.sqrt(2 * 2.5 * Math.max(0, v.stopAt - v.s)));
    v.v += Math.max(-7 * dt, Math.min(4 * dt, target - v.v));
    v.s = Math.min(leg.length, v.s + v.v * dt);
    sampleRoad(leg, v.s, point);
    v.x = point.x; v.z = point.z;
    v.h += Math.max(-TURN_RATE * dt, Math.min(TURN_RATE * dt, wrap(point.h - v.h)));
    if (v.s < leg.length - 0.05) return;
    v.legs.shift(); v.s = 0; v.stop = 0; v.near = v.nextNear;
    if (v.legs.length) return;
    v.v = 0;
    if (v.state === "out") { v.at = v.goal; v.task.state = "work"; }
    if (v.state === "hook") { v.at = v.goal; v.state = "hooked"; }
    if (v.state === "pax") v.at = v.goal?.stop ? { stop: v.goal.stop, h: v.h } : v.goal;
    if (v.state === "home") { v.at = { home: slotOf(v.area, v.slot) }; v.near = null; v.pub.busy = false; v.pub.load = 0; }
  }

  // ---- tugs ----
  const needsTug = c => !STAND_BY_ID[c.stand].through;
  /** Calls a tug for a plane that is (nearly) ready. */
  function callTug(c) {
    if (c.tug || !needsTug(c)) return;
    const area = areaOf(c.stand), v = vehicles.find(o => o.kind === "tug" && o.area === area && !o.pub.busy);
    if (!v) return;
    c.tug = v; v.pub.busy = true; v.state = "hook";
    v.goal = { stand: c.stand, kind: "tug", size: c.size, type: c.type };
    send(v, v.goal, null);
  }
  const tugsOf = area => { let n = 0; for (const v of vehicles) if (v.kind === "tug" && v.area === area) n++; return n; };
  const waitingForTug = area => S.planes.filter(c => (c.phase === "parked" || c.phase === "ready") && !c.done && c.stand && needsTug(c) && areaOf(c.stand) === area).length;
  /** Puts the tug at the nose of a plane that was pushed back by hand, and sends it home. */
  function dropTug(c) {
    const v = c.tug;
    if (!v) return;
    const reach = SIZES[c.size].nose + 4;
    v.x = c.x + Math.cos(c.h) * reach; v.z = c.z + Math.sin(c.h) * reach; v.h = c.h + Math.PI; v.v = 0; v.legs = [];
    Object.assign(v.prev, { x: v.x, z: v.z, h: v.h });
    v.at = { ...v.goal, pushed: true };
    goHome(v); v.pub.busy = false;
    c.tug = null;
  }
  const tugReady = c => !needsTug(c) || c.tug?.state === "hooked";
  function carryTug(c) {
    const v = c.tug;
    if (!v) return;
    if (c.phase === "pushback" && c.wait === undefined) {
      const reach = SIZES[c.size].nose + 4;
      v.state = "push"; v.at = null;
      v.x = c.x + Math.cos(c.h) * reach; v.z = c.z + Math.sin(c.h) * reach; v.h = c.h + Math.PI; v.v = c.v;
    } else if (c.phase === "pushback" || c.phase === "taxiOut") {
      v.at = { ...v.goal, pushed: true };
      goHome(v); v.pub.busy = false;
      c.tug = null;
    }
  }

  return {
    start, tugReady, callTug, needsTug, dropTug,
    freeTugs: c => idle("tug", areaOf(c.stand)),
    sameArea: (a, b) => areaOf(a.stand) === areaOf(b.stand),
    /** The vehicle two planes wait for, once. */
    contest() { const it = contested; contested = null; return it && it.a.job && it.b.job ? it : null; },
    prefer(c, kind) {
      if (!c.job) return;
      for (const j of jobs) j.settled[kind] = true;
      c.job.first = kind;
      for (const v of vehicles) if (v.kind === kind && !v.pub.busy) nextTask(v);
    },
    finish(c) { c.serviced = true; },
    /** The plane still needs fuel and no truck has started on it. */
    wantsFuel: c => ["wait", "coming"].includes(fuelOf(c)?.state),
    /** The player's truck: the airport's own one turns away. */
    holdFuel(c) {
      const task = fuelOf(c), v = task.vehicle;
      task.hand = true; task.vehicle = null; task.state = "wait";
      if (v) leave(v);
    },
    releaseFuel(c, wait = 0) { const task = fuelOf(c); if (task) { task.hand = false; task.holdUntil = S.t + wait; } },
    fuelled(c) { Object.assign(fuelOf(c), { hand: false, state: "work", left: 0 }); },
    waiting: () => jobs.reduce((sum, job) => sum + job.tasks.filter(task => task.state === "wait").length, 0),
    step(dt) {
      for (const list of [vehicles, pax.buses]) for (const v of list) { v.prev.x = v.x; v.prev.z = v.z; v.prev.h = v.h; }
      for (let i = jobs.length - 1; i >= 0; i--) stepJob(jobs[i], dt);
      if (S.step % 6 === 0) for (const v of vehicles) if (!v.pub.busy) nextTask(v);
      for (const v of vehicles) drive(v, dt);
      pax.step();
      for (const v of pax.buses) drive(v, dt);
      for (const c of S.planes) {
        // After the last arrival nobody has to wait for the timetable any more.
        if (c.phase === "parked" && c.serviced && !c.done && (S.t >= (c.row.depAt ?? 0) - 45 || S.rows.every(r => r.plane || r.arrAt === null))) c.phase = "ready";
        else if (c.tug && c.phase !== "parked" && c.phase !== "ready") carryTug(c);
      }
    },
    publish(f) {
      for (const list of [vehicles, pax.buses]) for (const v of list) {
        const o = v.pub, p = v.prev;
        o.x = p.x + (v.x - p.x) * f; o.z = p.z + (v.z - p.z) * f; o.h = wrap(p.h + wrap(v.h - p.h) * f); o.speed = v.v;
        if (v.kind === "bus" && !v.extra) o.hidden = !v.at?.home;
      }
    },
  };
}
