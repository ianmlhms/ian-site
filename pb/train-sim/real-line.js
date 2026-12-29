/* Lokféierer: real-line scenery data (TS.realLine).
 *
 * The Mosel line is built from real OSM geometry (scripts/zuch/build_real_line.py).  Besides the layout tokens (real-mosel.js) it has scenery data per leg in
 * GAME coordinates (s = metres from the leg start, lat = metres to the right of the track axis): a land-class raster, river windows, road polylines, relief
 * (terrain height 220 m left / right of the line), villages and the real level crossings.  This module loads that file once (preload, async, before the track is
 * built) and resolves it for one track: leg ids -> absolute s.
 *
 *   TS.realLine.preload(routeDef)         fetches data/real/<key>-features.json when the route has real data (Mosel line: sceneryId 'mosel'; W2c: TS.realLines[sceneryId])
 *   TS.realLine.resolve(def, comp)        -> real | null.  comp.legs = [{ id, s0, s1 }] from track.js
 *   real.water        [{ s0, s1, side, off, half, name }]       absolute s
 *   real.reliefAt(s)  -> { l, r }                                terrain height relative to the track 220 m left / right
 *   real.landAt(s, lat) -> class code (see CLASS)               0 field 1 meadow 2 forest 3 vine 4 resid 5 indus 6 water 7 orchard 8 urban 9 scrub ...
 *   real.roads        [{ c, w, p: [[s, lat], ...] }]            absolute s
 *   real.places       [{ name, kind, s, lat }]
 *   real.crossingHints(index) -> { s, barrier, l, r } | null    the real crossing the index-th crossing of the track stands for
 *   real.crossingNear(s, tol) -> { s, barrier, l, r, arms: { l, r } } | null   the real crossing at s (arms = the OSM roads of both sides, W2b)
 *   real.mirror(L)    the same data for the return direction (s -> L - s, lat -> -lat) */
(function () {
  'use strict';
  const TS = (window.TS = window.TS || {});
  const TAG = '[Lokféierer] real line: ';
  const DATA_VERSION = 6;
  /* W2c: the Mosel line keeps sceneryId 'mosel'; the other real lines (north, south, west, ...) are registered by their real-<id>.js layout in TS.realLines and
     use their own data file data/real/<id>-features.json (build_real_route.py).  realKey(def) -> the data set of a route, or null (generic landscape). */
  const realKey = (def) => (!def ? null : def.sceneryId === 'mosel' ? 'mosel' : TS.realLines && def.sceneryId && TS.realLines[def.sceneryId] ? def.sceneryId : null);
  const dataUrl = (key) => '/pb/train-sim/data/real/' + key + '-features.json?v=' + DATA_VERSION;
  const CLASS = Object.freeze({ field: 0, meadow: 1, forest: 2, vine: 3, resid: 4, indus: 5, water: 6, orchard: 7, urban: 8, scrub: 9, quarry: 10, cemetery: 11, park: 12, rail: 13 });
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const caches = new Map();     // key -> parsed document
  const pendings = new Map();   // key -> promise

  async function preload(def) {
    const key = realKey(def);
    if (!key) return null;
    if (caches.has(key)) return caches.get(key);
    if (!pendings.has(key)) {
      pendings.set(key, fetch(dataUrl(key), { cache: 'force-cache' })
        .then((res) => { if (!res.ok) throw new Error('HTTP ' + res.status); return res.json(); })
        .then((doc) => { caches.set(key, doc); return doc; })
        .catch((error) => { console.warn(TAG + 'scenery data failed to load, the generic landscape is used', error); pendings.delete(key); return null; }));
    }
    return pendings.get(key);
  }

  function resolve(def, comp) {
    const key = realKey(def);
    const doc = key ? caches.get(key) : null;
    if (!doc || !comp.legs || !comp.legs.length) return null;
    const legs = comp.legs.filter((l) => doc.legs[l.id]).map((l) => {
      const f = doc.legs[l.id];
      return { id: l.id, s0: l.s0, s1: l.s1, k: (l.s1 - l.s0) / f.L, f };
    });
    if (!legs.length) return null;
    const water = [];
    const roads = [];
    const places = [];
    const crossings = [];
    const rasters = [];
    const fars = [];
    const relief = [];
    const industry = [];     // W3: steelworks / logistics silhouettes (build_industry.py), absolute s
    const overbridges = [];  // W5 roads2: roads that cross the line on a bridge (real_line_overbridges.py), absolute s
    legs.forEach((l) => {
      l.f.water.forEach((w) => water.push({ s0: l.s0 + w.s0 * l.k, s1: l.s0 + w.s1 * l.k, side: w.side, off: w.off, half: w.half, name: w.name, kind: w.kind }));
      l.f.roads.forEach((r) => roads.push({ c: r.c, w: r.w, n: r.n, ref: r.ref, f: r.f, p: r.p.map(([s, lat]) => [l.s0 + s * l.k, lat]), leg: l.id }));
      l.f.places.forEach((p) => places.push({ name: p.name, kind: p.kind, s: l.s0 + p.s * l.k, lat: p.lat }));
      l.f.crossings.forEach((c) => crossings.push({ s: l.s0 + c.s * l.k, barrier: c.barrier, l: c.l, r: c.r, arms: c.arms || null, leg: l.id }));
      const r = l.f.land;
      rasters.push({ s0: l.s0, s1: l.s1, ds: r.ds * l.k, n: r.n, rows: r.rows, parcels: r.parcels || null });
      if (l.f.far) fars.push({ s0: l.s0, s1: l.s1, ds: l.f.far.ds * l.k, n: l.f.far.n, rows: l.f.far.rows });
      relief.push({ s0: l.s0, s1: l.s1, step: l.f.relief.step * l.k, l: l.f.relief.l, r: l.f.relief.r });
      (l.f.industry || []).forEach((o) => industry.push(Object.assign({}, o, { s: l.s0 + o.s * l.k })));
      (l.f.ob || []).forEach((o) => overbridges.push({ s: l.s0 + o.s * l.k, c: o.c, w: o.w, n: o.n, r: o.r, p: o.p.map(([s, lat]) => [l.s0 + s * l.k, lat]), leg: l.id }));
    });
    /* A road end is a real junction when another road's end (or the same way split into two records) meets it there; otherwise it is a dead end in the
     * open (a field track that was only mapped / only fetched that far, or the real pipeline has no arm data for it, REAL-LINES.md "roads to nowhere"):
     * real-scenery.js tapers the ribbon into the ground there instead of a paved edge that just stops. Grid key: 2 m is well under the shortest real arm (38 m). */
    const GRID = 2;
    const endCount = new Map();
    const keyOf = (s, lat) => Math.round(s / GRID) + '|' + Math.round(lat / GRID);
    roads.forEach((r) => {
      if (r.p.length < 2) return;
      [r.p[0], r.p[r.p.length - 1]].forEach(([s, lat]) => { const k = keyOf(s, lat); endCount.set(k, (endCount.get(k) || 0) + 1); });
    });
    roads.forEach((r) => {
      if (r.p.length < 2) { r.freeEnd = [false, false]; return; }
      const a = r.p[0], b = r.p[r.p.length - 1];
      /* W5: the pipeline (real_line_roads_tidy.py) marks the free ends (bit 0 start, bit 1 end) with the T-junctions onto the middle of a way counted as junctions */
      r.freeEnd = r.f !== undefined ? [(r.f & 1) !== 0, (r.f & 2) !== 0] : [(endCount.get(keyOf(a[0], a[1])) || 0) < 2, (endCount.get(keyOf(b[0], b[1])) || 0) < 2];
    });
    industry.sort((a, b) => a.s - b.s);
    overbridges.sort((a, b) => a.s - b.s);
    water.sort((a, b) => a.s0 - b.s0);
    crossings.sort((a, b) => a.s - b.s);
    const find = (list, s) => {
      let lo = 0;
      let hi = list.length - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (list[mid].s0 <= s) lo = mid; else hi = mid - 1;
      }
      const e = list[lo];
      return e && s >= e.s0 - 1e-6 && s <= e.s1 + 1e-6 ? e : null;
    };
    const rawReliefAt = (e, s) => {
      const f = clamp((s - e.s0) / e.step, 0, e.l.length - 1.0001);
      const i = Math.floor(f);
      const t = f - i;
      /* Catmull-Rom between the samples (a piecewise-linear relief has a kink at every sample, and a strip mesh between rows then departs from the function) */
      const cr = (a, i0) => {
        const p0 = a[Math.max(0, i0 - 1)]; const p1 = a[i0]; const p2 = a[i0 + 1]; const p3 = a[Math.min(a.length - 1, i0 + 2)];
        return p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)));
      };
      return { l: cr(e.l, i), r: cr(e.r, i) };
    };
    /* W5 roads2: where one relief record ends and the next one starts (a leg and the 290 m block of the station beside it, sampled 50 real m / 50 game m apart and smoothed over
     * their own end rows) the two do not agree: 1 - 2 m of valley wall at 220 m beside the line, a step of 0.9 m in the ground on a steep valley side (hole scan: north s 2945,
     * metz s 15320).  The mismatch is split half and half and faded out over JOIN_BLEND m on both sides, so the ground is continuous there. */
    const JOIN_BLEND = 40;
    const joins = [];
    for (let i = 0; i + 1 < relief.length; i++) {
      const a = relief[i]; const b = relief[i + 1];
      if (Math.abs(a.s1 - b.s0) > 2) continue;
      const va = rawReliefAt(a, a.s1); const vb = rawReliefAt(b, b.s0);
      if (Math.abs(vb.l - va.l) < 0.05 && Math.abs(vb.r - va.r) < 0.05) continue;
      joins.push({ s: (a.s1 + b.s0) / 2, dl: vb.l - va.l, dr: vb.r - va.r });
    }
    const smooth01 = (t) => { const c = clamp(t, 0, 1); return c * c * (3 - 2 * c); };
    const reliefAt = (s) => {
      const e = find(relief, s);
      if (!e) return { l: 0, r: 0 };
      const v = rawReliefAt(e, s);
      for (let k = 0; k < joins.length; k++) {
        const j = joins[k];
        if (s < j.s - JOIN_BLEND || s > j.s + JOIN_BLEND) continue;
        const w = s < j.s ? smooth01((s - (j.s - JOIN_BLEND)) / JOIN_BLEND) / 2 : -(1 - smooth01((s - j.s) / JOIN_BLEND)) / 2;
        v.l += j.dl * w; v.r += j.dr * w;
      }
      return v;
    };
    const landAt = (s, lat) => {
      const e = find(rasters, s);
      if (!e) return CLASS.field;
      const row = clamp(Math.floor((s - e.s0) / e.ds), 0, e.n - 1);
      const col = Math.floor((lat - doc.lat0) / doc.col);
      if (col < 0 || col >= doc.cols) return CLASS.field;
      return parseInt(e.rows[row][col], 16);
    };
    /* coarse far raster (60 m cells, +-1500 m): colours the far ground beyond the strip */
    const farAt = (s, lat) => {
      const e = find(fars, s);
      const far = doc.far;
      if (!e || !far) return landAt(s, lat);
      const row = clamp(Math.floor((s - e.s0) / e.ds), 0, e.n - 1);
      const col = Math.floor((lat - far.lat0) / far.col);
      if (col < 0 || col >= far.cols) return CLASS.field;
      return parseInt(e.rows[row][col], 16);
    };
    /* the cells of the raster: iteration helper for the chunk builder, [s0, s1) in absolute s */
    const rowsIn = (s0, s1) => {
      const out = [];
      rasters.forEach((e) => {
        if (e.s1 < s0 || e.s0 > s1) return;
        for (let i = Math.max(0, Math.floor((s0 - e.s0) / e.ds)); i < e.n; i++) {
          const a = e.s0 + i * e.ds;
          if (a >= s1) break;
          out.push({ s: a, ds: e.ds, text: e.rows[i], parcels: e.parcels ? e.parcels[i] : null });
        }
      });
      return out;
    };
    const api = {
      water, roads, places, crossings, industry, overbridges, reliefAt, landAt, farAt, rowsIn, CLASS, lat0: doc.lat0, col: doc.col, cols: doc.cols,
      crossingHints: (index) => crossings[index] || null,
      /* is there real data at s?  (an express can run on from the real legs onto authored ones) */
      covers: (s) => !!find(relief, s),
      /* the industrial objects whose centre lies in [s0, s1) */
      industryIn: (s0, s1) => industry.filter((o) => o.s >= s0 && o.s < s1),
      /* W5: a real road that runs beside the line over [s - span, s + span] on side sd (+1 right / -1 left) at a lateral distance within [lo, hi] and without drifting more than
         DRIFT m over that stretch -> { lat, c, w } (lat at s) or null.  The crossing planner T-joins a synthetic cross road into it instead of drawing a second parallel road. */
      parallelRoadAt: (s, sd, lo, hi, span) => {
        const half = span === undefined ? 60 : span;
        let best = null;
        for (const r of roads) {
          if (r.c === 'track' || r.c === 'service') continue;
          let a = Infinity; let b = -Infinity; let latLo = Infinity; let latHi = -Infinity; let latAt = null; let ok = true;
          for (let i = 0; i + 1 < r.p.length && ok; i++) {
            const [s0, l0] = r.p[i]; const [s1, l1] = r.p[i + 1];
            if (Math.max(s0, s1) < s - half || Math.min(s0, s1) > s + half) continue;
            for (const [ps, pl] of [[s0, l0], [s1, l1]]) {
              if (ps < s - half || ps > s + half) continue;
              if (sd * pl < lo || sd * pl > hi) ok = false;
              a = Math.min(a, ps); b = Math.max(b, ps); latLo = Math.min(latLo, pl); latHi = Math.max(latHi, pl);
            }
            if (Math.min(s0, s1) <= s && Math.max(s0, s1) >= s && s1 !== s0) latAt = l0 + (l1 - l0) * (s - s0) / (s1 - s0);
          }
          if (!ok || latAt === null || b - a < half * 1.5 || latHi - latLo > 25) continue;
          const d = Math.abs(latAt);
          if (!best || d < Math.abs(best.lat)) best = { lat: latAt, c: r.c, w: r.w };
        }
        return best;
      },
      /* the real crossing within `tol` m of s (arms: the real roads on the left / right, see crossing-roads.js) */
      crossingNear: (s, tol) => crossings.find((c) => Math.abs(c.s - s) <= (tol || 30)) || null,
      mirrored: false,
    };
    api.mirror = (L) => Object.assign({}, api, {
      mirrored: true, L,
      covers: (s) => !!find(relief, L - s),
      water: water.map((w) => ({ s0: L - w.s1, s1: L - w.s0, side: -w.side, off: w.off, half: w.half, name: w.name, kind: w.kind })).sort((a, b) => a.s0 - b.s0),
      roads: roads.map((r) => Object.assign({}, r, { p: r.p.map(([s, lat]) => [L - s, -lat]) })),
      places: places.map((p) => Object.assign({}, p, { s: L - p.s, lat: -p.lat })),
      reliefAt: (s) => { const q = reliefAt(L - s); return { l: q.r, r: q.l }; },
      landAt: (s, lat) => landAt(L - s, -lat),
      farAt: (s, lat) => farAt(L - s, -lat),
      rowsIn: (s0, s1) => rowsIn(L - s1, L - s0).map((r) => ({ s: L - r.s - r.ds, ds: r.ds, text: r.text.split('').reverse().join(''), parcels: r.parcels ? r.parcels.split('').reverse().join('') : null })).reverse(),
      overbridges: overbridges.map((o) => Object.assign({}, o, { s: L - o.s, p: o.p.map(([s, lat]) => [L - s, -lat]).reverse() })).sort((a, b) => a.s - b.s),
      industry: industry.map((o) => Object.assign({}, o, { s: L - o.s, l: -o.l, p: o.p ? o.p.map(([a, b]) => [-a, -b]) : undefined })).sort((a, b) => a.s - b.s),
      industryIn: (s0, s1) => industry.filter((o) => L - o.s >= s0 && L - o.s < s1).map((o) => Object.assign({}, o, { s: L - o.s, l: -o.l, p: o.p ? o.p.map(([a, b]) => [-a, -b]) : undefined })),
      crossingHints: (index) => { const c = crossings[crossings.length - 1 - index]; return c ? { s: L - c.s, barrier: c.barrier, l: c.r, r: c.l } : null; },
    });
    return Object.freeze(api);
  }

  TS.realLine = Object.freeze({ preload, resolve, CLASS });
})();
