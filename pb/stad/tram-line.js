// The line as the rules of the tram simulator (pb/train-sim/sim.js) want it: stops, limits, signals, slopes.
// Pure: no THREE, no page. Distances are metres along a track of Lux Roam's network, for the front of the tram.
const STEP = 4, // m between two looks at the track
  SHORT = 70, // m: a shorter stretch takes the limit of the slower one beside it
  SLOWEST = 15, // km/h
  FASTEST = 70,
  LINE_UP = 14, // m from a signal to the road it guards
  ONE_ROAD = 45, // m: crossings closer than this share a signal
  FREE_OF_STOP = 30; // m from the end of a platform
const KMH = 3.6;

/** The place on our track for a place on the surveyed line, whose stops are the same ones in the same order. */
function between(stops, real) {
  return (d) => {
    let i = 0;
    while (i < real.length - 2 && real[i + 1] <= d) i++;
    return stops[i] + ((d - real[i]) / (real[i + 1] - real[i])) * (stops[i + 1] - stops[i]);
  };
}

/** The speed limits [{ s, kmh }] of a track: those of the real line, and never faster than a curve allows. */
export function limitsOf(length, stops, survey, back, curve) {
  const long = survey.length,
    real = survey.stops.map((p) => (back ? long - p.s : p.s));
  if (back) real.reverse();
  const place = between(stops, real);
  const at = new Float64Array(Math.ceil(length / STEP) + 1).fill(FASTEST);
  for (const [s0, s1, kmh] of survey.segs) {
    const [from, to] = (back ? [long - s1, long - s0] : [s0, s1]).map(place);
    for (let i = Math.max(0, Math.floor(from / STEP)); i < at.length && i * STEP < to; i++) at[i] = Math.min(at[i], kmh);
  }
  const zones = [];
  for (let i = 0; i < at.length; i++) {
    const kmh = Math.max(SLOWEST, Math.min(at[i], 5 * Math.floor((curve(i * STEP) * KMH) / 5 + 0.2)));
    const last = zones[zones.length - 1];
    if (last?.kmh === kmh) last.n++;
    else zones.push({ kmh, n: 1 });
  }
  // A board every few metres helps nobody: the shortest stretch joins the slower neighbour, again and again.
  while (zones.length > 1) {
    const i = zones.reduce((best, z, k) => (z.n < zones[best].n ? k : best), 0);
    if (zones[i].n * STEP >= SHORT) break;
    const beside = [zones[i - 1], zones[i + 1]].filter(Boolean),
      to = beside.reduce((p, q) => (Math.abs(q.kmh - zones[i].kmh) < Math.abs(p.kmh - zones[i].kmh) ? q : p));
    to.kmh = Math.min(to.kmh, zones[i].kmh);
    to.n += zones[i].n;
    zones.splice(i, 1);
    for (let k = zones.length - 1; k > 0; k--)
      if (zones[k].kmh === zones[k - 1].kmh) {
        zones[k - 1].n += zones[k].n;
        zones.splice(k, 1);
      }
  }
  let s = 0;
  return zones.map(({ kmh, n }) => {
    const limit = { s, kmh };
    s += n * STEP;
    return limit;
  });
}

/** Signals where a road crosses the track, one for a whole junction: [s]. `roadAt(x, z)`: the road there, { h (direction), w, dist } or null. */
export function signalsOf(track, stops, roadAt, half) {
  const out = [];
  let last = -Infinity;
  const p = {};
  for (let s = 60; s < track.length - 60; s += STEP) {
    track.at(s, p);
    const q = roadAt(p.x, p.z);
    if (!q || q.dist > q.w || Math.abs(p.dx * Math.sin(q.h) - p.dz * Math.cos(q.h)) < 0.6) continue;
    if (s - last > ONE_ROAD) {
      const at = s - LINE_UP;
      if (!stops.some((m) => Math.abs(at - m) < half + FREE_OF_STOP - 20)) out.push(at);
    }
    last = s;
  }
  return out;
}

/** What TS.sim.create wants, for the stretch from stop `first` to the end of the line. */
export function lineFor({ track, stops, first, marks, limits, signals, half }) {
  return {
    kind: 'tram',
    length: track.length,
    limits,
    signals: signals.map((s) => ({ s })),
    stations: stops.slice(first).map((stop, i) => ({ name: stop.name, s: marks[first + i], side: 'right', size: 2, platformStart: stop.s - half, platformEnd: stop.s + half })),
    frameAt: (s) => ({ grade: (track.level(Math.min(track.length, s + 8)) - track.level(Math.max(0, s - 8))) / 16, curvature: 0 }),
  };
}
