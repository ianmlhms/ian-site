// Who may roll where. Every plane on the ground owns the poses from where it is to where it may drive (`res`).
// It gets more poses only if nobody else owns that space AND afterwards there is still an order in which everybody can finish
// (banker's algorithm over whole remaining routes). So planes queue and meet, but never overlap and never lock each other in.
import { SIZES } from "../airport.js";
import { STEP, planesOverlap } from "./track.js";

const CHUNK = 8;
const GROW = 1.2, AHEAD = 5;      // room around a moving plane, metres
const RETRY_STEPS = 6;            // a blocked plane asks again five times a second

const reachOf = size => Math.max(SIZES[size].nose, SIZES[size].tail, SIZES[size].half);

function boxesOf(track) {
  if (track.boxes) return track.boxes;
  const boxes = [];
  for (let from = 0; from < track.n; from += CHUNK) {
    const box = { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity };
    for (let i = from; i < Math.min(track.n, from + CHUNK); i++) {
      box.x0 = Math.min(box.x0, track.x[i]); box.x1 = Math.max(box.x1, track.x[i]);
      box.z0 = Math.min(box.z0, track.z[i]); box.z1 = Math.max(box.z1, track.z[i]);
    }
    boxes.push(box);
  }
  return track.boxes = boxes;
}

/** Mover: { id, size, track, s, res, goal, leaves }. `goal` = last pose of its route; `leaves` = disappears when it gets there. */
export function createTraffic() {
  const movers = [];
  const first = m => Math.min(m.res, Math.floor(m.s / STEP));

  /** First pose of m in from..to that touches poses oFrom..oTo of o, or -1. */
  function hit(m, from, to, o, oFrom, oTo) {
    const boxes = boxesOf(m.track), reach = reachOf(m.size) + reachOf(o.size) + GROW + AHEAD + 3;
    const oBoxes = boxesOf(o.track);
    for (let c = Math.floor(from / CHUNK); c <= Math.floor(to / CHUNK); c++) {
      const box = boxes[c];
      let near = false;
      for (let d = Math.floor(oFrom / CHUNK); d <= Math.floor(oTo / CHUNK) && !near; d++) {
        const other = oBoxes[d];
        near = box.x0 - reach < other.x1 && box.x1 + reach > other.x0 && box.z0 - reach < other.z1 && box.z1 + reach > other.z0;
      }
      if (!near) continue;
      for (let i = Math.max(from, c * CHUNK); i <= Math.min(to, c * CHUNK + CHUNK - 1); i++) {
        for (let j = oFrom; j <= oTo; j++) {
          if (planesOverlap(m.track.x[i], m.track.z[i], m.track.h[i], m.size, o.track.x[j], o.track.z[j], o.track.h[j], o.size, GROW, AHEAD)) return i;
        }
      }
    }
    return -1;
  }

  /** Ids of planes that can NOT finish in any order from here. */
  function stuck() {
    const done = new Set();
    for (let progress = true; progress;) {
      progress = false;
      for (const m of movers) {
        if (done.has(m)) continue;
        let free = true;
        if (m.goal > m.res) {
          for (const o of movers) {
            if (o === m) continue;
            const finished = done.has(o);
            if (finished && o.leaves) continue;
            if (hit(m, m.res + 1, m.goal, o, finished ? o.goal : first(o), finished ? o.goal : o.res) >= 0) { free = false; break; }
          }
        }
        if (free) { done.add(m); progress = true; }
      }
    }
    return movers.filter(m => !done.has(m)).map(m => m.id);
  }

  /** Last pose m could own without touching anybody, at most `to`. */
  function clearUntil(m, to) {
    let limit = to;
    for (const o of movers) {
      if (o === m || limit <= m.res) continue;
      const at = hit(m, m.res + 1, limit, o, first(o), o.res);
      if (at >= 0) limit = at - 1;
    }
    return limit;
  }

  return {
    movers,
    stuck,
    add(mover) { if (!movers.includes(mover)) movers.push(mover); },
    remove(mover) { const i = movers.indexOf(mover); if (i >= 0) movers.splice(i, 1); },
    /** Try to let m drive on to pose `to`. All or nothing when `whole`. Returns true when it got something. */
    extend(m, to, whole = false) {
      const target = clearUntil(m, Math.min(to, m.goal));
      if (target <= m.res || (whole && target < to)) return false;
      const before = stuck(), old = m.res;
      m.res = target;
      if (stuck().every(id => before.includes(id))) return true;
      m.res = old;
      return false;
    },
    /** Called every step for a rolling plane: keeps enough free road in front of it. */
    drive(m, step) {
      if (m.res >= m.goal || step < (m.retryAt ?? 0)) return;
      const need = Math.ceil((m.s + m.v * m.v / 5 + 25) / STEP);
      if (m.res >= need) return;
      if (!this.extend(m, need + 8)) m.retryAt = step + RETRY_STEPS;
    },
  };
}
