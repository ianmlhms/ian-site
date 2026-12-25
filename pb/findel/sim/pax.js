// Passenger buses and the clock of getting off and on. Only for the eye: the turnaround never waits for anything in here
// (it still waits for its own fleet bus in service.js, which stays out of sight while these buses do the visible trips).
import { TYPES } from "./types.js";
import { slotOf } from "./roads.js";
import { STAND_BY_ID } from "../airport.js";

export const GAP = 0.45, WALK = 3.5;            // seconds between two people, metres per second
export const OFF_SHARE = 0.42;                  // share of the people time for getting off
const MAX_BUSES = 8, HOME_SLOT = 34, HOLD = 16;
const NEAR = ["rollout", "taxiIn", "parked"];

/** Stays till tomorrow: people only get off, no service, nobody boards. */
const sleeps = c => c.row.depAt === null;

/** How many little people stand for one planeload. */
export const groupSize = type => (TYPES[type].people ? Math.max(4, Math.min(11, Math.round(TYPES[type].people / 3))) : 0);
/** Stands out on the apron: people go by bus. Everybody else walks or uses a bridge. */
export const byBus = standId => standId[0] === "G" || /^V(2|3)/.test(standId);

export function createPax(S, send) {
  const buses = [], trips = new Map();          // plane id -> { arr, dep }
  let serial = 1000;
  function spawn(c, dep) {
    let k = 0;
    while (buses.some(b => b.k === k)) k++;
    if (k >= MAX_BUSES) return null;
    const home = slotOf("pax", HOME_SLOT + k);
    const pax = { plane: c.id, airline: c.pub.airline, type: c.type, dep, front: c.stand[0] === "G", leg: "drive", t0: S.t, loaded: false };
    const pub = { id: serial++, kind: "bus", x: home.x, z: home.z, h: home.h, speed: 0, busy: true, load: 0, pax };
    const bus = { pub, pax, k, c, extra: true, kind: "bus", area: "pax", x: home.x, z: home.z, h: home.h, v: 0, prev: { x: home.x, z: home.z, h: home.h }, legs: [], s: 0, at: { home }, waited: 0, state: "pax", stopAt: Infinity, to: null };
    buses.push(bus);
    S.state.vehicles.push(pub);
    return bus;
  }
  /** Stairs for a plane that sleeps here: the fleet has no job there, but its people want to get off. */
  function spawnStairs(c) {
    const bus = spawn(c, false);
    if (!bus) return null;
    Object.assign(bus, { kind: "stairs", night: true });
    bus.pub.kind = "stairs"; delete bus.pub.pax;
    bus.state = "pax"; send(bus, { stand: c.stand, kind: "stairs", size: c.size, type: c.type });
    return bus;
  }
  function driveStairs(bus) {
    const { c } = bus, board = c.pub.board;
    if (bus.legs.length) return;
    if (bus.task === "home") return remove(bus);
    if (board.first < 0) board.first = S.t + 2;
    if (board.off < 0 && S.t >= board.first + board.span * OFF_SHARE) board.off = S.t;
    if (board.off >= 0 && S.t >= board.first + groupSize(c.type) * GAP + 8) { bus.pub.busy = false; bus.task = "home"; send(bus, { area: "pax", slot: HOME_SLOT + bus.k }); }
  }
  /** a sleeping plane has just parked: its own clock, stairs unless it has a bridge or its own step */
  function unload(c) {
    if (c.pub.board || STAND_BY_ID[c.stand].bridge) return;
    const needs = TYPES[c.type].needs.stairs, came = needs ? spawnStairs(c) : null;
    if (needs && !came) return;
    c.pub.board = { t0: S.t, first: needs ? -1 : S.t + 2, off: needs ? -1 : S.t + 2, full: -1, span: TYPES[c.type].people, night: true };
  }

  function go(bus, to, task) {
    bus.task = task;
    bus.pax.leg = "drive";
    send(bus, to);
  }
  const toStand = bus => go(bus, { stand: bus.c.stand, kind: "bus", size: bus.c.size, type: bus.c.type, second: bus.pax.dep }, "toPlane");
  const toStop = (bus, stop) => go(bus, { stop }, "toStop");
  const goHome = bus => { bus.pax.loaded = false; go(bus, { area: "pax", slot: HOME_SLOT + bus.k }, "home"); };
  /** drives off with its people on board */
  const carry = (bus, to) => { bus.pax.loaded = true; to(bus); };
  function remove(bus) {
    buses.splice(buses.indexOf(bus), 1);
    S.state.vehicles.splice(S.state.vehicles.indexOf(bus.pub), 1);
  }

  /** times of the turnaround the people on the ground follow */
  function clock(c) {
    const share = c.pub.service?.pax;
    if (!c.pub.board && !c.job?.people) return;
    const board = c.pub.board ??= { t0: c.job.startedAt, first: -1, off: -1, full: -1, span: c.job.people };
    if (board.first < 0 && share > 0) board.first = S.t;
    if (board.off < 0 && share >= OFF_SHARE) board.off = S.t;
    if (board.full < 0 && share >= 1) board.full = S.t;
  }

  function drive(bus) {
    const { c, pax } = bus, trip = trips.get(c.id), board = c.pub.board;
    const here = c.phase === "parked" || c.phase === "ready", gone = !S.planes.includes(c) || !(here || NEAR.includes(c.phase));
    const arrived = !bus.legs.length, n = groupSize(c.type), waited = (since, each = 1, extra = 6) => since >= 0 && S.t - Math.max(pax.t0, since) >= n * GAP * each + extra;
    if (arrived && pax.leg === "drive" && bus.task !== "home") {
      pax.leg = bus.task === "toPlane" ? "plane" : "stop";
      pax.t0 = S.t;
    }
    // nobody drives up to a plane that still moves, and the second bus lets the first one in
    const blocked = bus.task === "toPlane" && (!here || (pax.dep && trip.arr?.task === "toPlane" && trip.arr.pax.leg === "drive"));
    bus.stopAt = blocked && bus.legs.length === 1 ? Math.max(0, bus.legs[0].length - bus.legs[0].dock - HOLD) : Infinity;
    if (bus.task === "home") { if (arrived) remove(bus); return; }
    if (pax.dep) {
      if (gone) return goHome(bus);
      if (pax.leg === "stop" && S.t - pax.t0 >= n * GAP + 6) carry(bus, toStand);
      else if (pax.leg === "plane" && waited(board?.off ?? -1, 1.6, 8) && board.full >= 0) goHome(bus);
    } else if (pax.leg === "plane") {
      if (gone || (waited(board?.first ?? -1) && board.off >= 0)) carry(bus, b => toStop(b, "arr"));
    } else if (pax.leg === "stop") { if (S.t - pax.t0 >= n * GAP + 4) goHome(bus); }
    else if (gone && bus.task === "toPlane") goHome(bus);
  }

  return {
    buses,
    step() {
      for (const c of S.planes) {
        if (!sleeps(c)) clock(c);
        else if (c.phase === "parked" && c.row.status === "night" && TYPES[c.type].people) unload(c);
        if (trips.has(c.id) || c.serviced || !c.stand || !NEAR.includes(c.phase) || !TYPES[c.type].people || !byBus(c.stand)) continue;
        const arr = spawn(c, false), dep = arr && !sleeps(c) ? spawn(c, true) : null;
        trips.set(c.id, { arr, dep });
        if (arr) toStand(arr);
        if (dep) toStop(dep, "dep");
      }
      for (let i = buses.length - 1; i >= 0; i--) (buses[i].night ? driveStairs : drive)(buses[i]);
    },
  };
}
