// The level of the tram tracks, and the rails beside the two tracks of the line: crossovers, branches, sidings.
import { clamp, mix } from './world.js';

const SPIKE = 9, // m on each side: a shorter bump or dip comes from another layer of the survey
  STEEP = 0.07,
  ROUND = 7; // m on each side over which the rails bend
/** The survey under a track, calmed down to what rails can follow. */
export function calmed(raw) {
  const n = raw.length,
    at = (list, i) => list[Math.max(0, Math.min(n - 1, i))];
  const clean = raw.map((_, i) => {
    const around = [];
    for (let k = -SPIKE; k <= SPIKE; k += 3) around.push(at(raw, i + k));
    return around.sort((p, q) => p - q)[around.length >> 1];
  });
  // Half way between the lowest line over the ground and the highest line under it.
  const over = clean.slice(),
    under = clean.slice();
  for (let i = 1; i < n; i++) {
    over[i] = Math.max(over[i], over[i - 1] - STEEP);
    under[i] = Math.min(under[i], under[i - 1] + STEEP);
  }
  for (let i = n - 2; i >= 0; i--) {
    over[i] = Math.max(over[i], over[i + 1] - STEEP);
    under[i] = Math.min(under[i], under[i + 1] + STEEP);
  }
  let curve = over.map((v, i) => (v + under[i]) / 2);
  for (let pass = 0; pass < 3; pass++) {
    const prev = curve;
    let sum = 0;
    for (let k = -ROUND; k <= ROUND; k++) sum += at(prev, k);
    curve = prev.map((_, i) => {
      const mean = sum / (2 * ROUND + 1);
      sum += at(prev, i + ROUND + 1) - at(prev, i - ROUND);
      return mean;
    });
  }
  return curve;
}


const CELL = 4, // m, the grid of the track points
  SAME = 0.35, // m: closer to a track it is that track
  JOINED = 3.2, // m: closer to a track it lies on its level
  SOFT = 4; // points on each side over which the corners of the map are rounded
const keyOf = (i, j) => i * 100003 + j;

/** The closest place on the tracks: { dist, y, x, z }, or null further than a cell away. Track points are 1 m apart. */
function finder(tracks) {
  const grid = new Map();
  for (const t of tracks)
    for (let i = 0; i < t.pts.length / 2; i++) {
      const k = keyOf(Math.floor(t.pts[2 * i] / CELL), Math.floor(t.pts[2 * i + 1] / CELL));
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push([t, i]);
    }
  return (x, z) => {
    let best = null;
    const a = Math.floor(x / CELL),
      b = Math.floor(z / CELL);
    for (let i = a - 1; i <= a + 1; i++)
      for (let j = b - 1; j <= b + 1; j++)
        for (const [t, n] of grid.get(keyOf(i, j)) || []) {
          const m = Math.min(n + 1, t.pts.length / 2 - 1),
            px = t.pts[2 * n],
            pz = t.pts[2 * n + 1],
            dx = t.pts[2 * m] - px,
            dz = t.pts[2 * m + 1] - pz,
            u = clamp(((x - px) * dx + (z - pz) * dz) / (dx * dx + dz * dz || 1)),
            dist = Math.hypot(x - px - u * dx, z - pz - u * dz);
          if (!best || dist < best.dist) best = { dist, y: t.level(t.cum[n] + u * (t.cum[m] - t.cum[n])), x: px + u * dx, z: pz + u * dz };
        }
    return best;
  };
}
function everyMetre(way) {
  const out = [[way[0], way[1]]];
  for (let i = 2; i < way.length; i += 2) {
    const n = Math.max(1, Math.ceil(Math.hypot(way[i] - way[i - 2], way[i + 1] - way[i - 1])));
    for (let k = 1; k <= n; k++) out.push([mix(way[i - 2], way[i], k / n), mix(way[i - 1], way[i + 1], k / n)]);
  }
  return out;
}
/** The pieces of the ways that are on neither track: [{ pts, levels }], a point about every metre, joined to the track at their ends. */
export function sidings({ ways, tracks }, ground) {
  const nearest = finder(tracks),
    out = [];
  for (const way of ways) {
    const points = everyMetre(way),
      near = points.map(([x, z]) => nearest(x, z)),
      beside = near.map((q) => !q || q.dist > SAME);
    for (let i = 0; i < points.length; i++) {
      if (!beside[i]) continue;
      let last = i;
      while (beside[last + 1]) last++;
      const from = Math.max(0, i - 1),
        to = Math.min(points.length - 1, last + 1);
      i = last;
      if (to - from < 4) continue;
      const line = points.slice(from, to + 1).map((p, k) => (beside[from + k] ? p : [near[from + k].x, near[from + k].z]));
      const round = line.map((p, k) => {
        const reach = Math.min(SOFT, k, line.length - 1 - k);
        let x = 0,
          z = 0;
        for (let m = -reach; m <= reach; m++) {
          x += line[k + m][0];
          z += line[k + m][1];
        }
        return [x / (2 * reach + 1), z / (2 * reach + 1)];
      });
      const own = calmed(
        Float64Array.from(round, ([x, z], k) => {
          const [ax, az] = round[Math.max(0, k - 1)],
            [bx, bz] = round[Math.min(round.length - 1, k + 1)],
            long = Math.hypot(bx - ax, bz - az) || 1;
          return ground(x, z, (bx - ax) / long, (bz - az) / long);
        }),
      );
      const levels = calmed(
        own.map((y, k) => {
          const q = nearest(...round[k]);
          return q ? mix(q.y, y, clamp((q.dist - JOINED) / (CELL - JOINED))) : y;
        }),
      );
      out.push({ pts: Float32Array.from(round.flat()), levels });
    }
  }
  return out;
}
