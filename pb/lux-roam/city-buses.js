// The city buses on their lines (bus-lines.js). traffic.js drives them like every other car,
// this only knows the way, the stops and the board. Pure.
import { other } from './world.js';
export const DWELL = 9; // s with the doors open
const CRUISE = 5; // m/s with all the stops, while nobody is near

export function cityBuses(world, lines) {
  return lines.flatMap((line, row) => {
    let i = 0;
    const nodes = line.nodes.map((d) => world.nodes[(i += d)]);
    const roads = nodes.map((a, k) => {
      const b = nodes[(k + 1) % nodes.length],
        e = a.out.find((q) => other(q, a) === b);
      if (!e) throw Error('Bus line ' + line.line + ' has no road ' + k + ': run scripts/luxroam/buses.mjs');
      return { e, a, b };
    });
    return Array.from({ length: line.buses }, (_, k) => bus(line, row, roads, Math.floor((k * roads.length) / line.buses)));
  });
}

function bus(line, row, roads, at) {
  const count = roads.length,
    wrap = (i) => ((i % count) + count) % count;
  let served = -1; // the road of the stop it has just been at
  return {
    line,
    row,
    u: 0, // m on its road while it is not in the traffic
    get at() {
      return at;
    },
    road: (ahead) => roads[wrap(at + ahead)],
    step(n) {
      at = wrap(at + n);
      if (at !== served) served = -1;
    },
    /** Metres from u to the middle of the bus at the next stop, Infinity beyond reach. */
    toStop(u, reach) {
      for (let k = 0, d = -u; k < count && d < reach; d += roads[wrap(at + k)].e.len, k++) {
        const road = wrap(at + k),
          stop = line.stops.find(([i]) => i === road);
        if (stop && road !== served && d + stop[1] > -2) return Math.max(0, d + stop[1]);
      }
      return Infinity;
    },
    serve() {
      served = at;
    },
    roll(dt) {
      this.u += CRUISE * dt;
      while (this.u >= roads[at].e.len) {
        this.u -= roads[at].e.len;
        this.step(1);
      }
    },
    /** Which of its destinations the board shows. */
    board() {
      const k = line.boards.findLastIndex(([from]) => at >= from);
      return k < 0 ? line.boards.length - 1 : k;
    },
  };
}
