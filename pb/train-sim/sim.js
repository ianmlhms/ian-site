/* Lokféierer: pure physics + rules (no DOM, no THREE). Units: m, s, m/s, euros. */
(function () {
  'use strict';
  window.TS = window.TS || {};

  const G = 9.81, KMH = 3.6;
  const LEVER_MIN = -8, LEVER_MAX = 5, LEVER_EB = -8, BRAKE_NOTCHES = 7, POWER_NOTCHES = 5;
  const DOOR_MOVE_S = 2.0, DOOR_WARN_S = 2.2, DOOR_MAX_SPEED = 0.5 / KMH;
  const STANDSTILL = 0.12, HOLD_V = 0.05, PARK_MAX_V = 0.5;
  const OVERSPEED_TOL_KMH = 3, OVERSPEED_FINE_BASE = 0.8, OVERSPEED_FINE_PER_KMH = 0.35;
  const TRACTION_UP = 0.9, TRACTION_DOWN = 1.6;              // force fraction per second
  const BRAKE_UP = 2.5, BRAKE_DOWN = 2.4, EB_UP = 5;         // decel (m/s^2) per second
  const ROLL_A = 0.0021, ROLL_B = 0.00005, AIR_RHO = 1.2;
  const PAX_KG = 72, HARSH_FRACTION = 0.8, HARSH_MIN_V = 5, HARSH_COOLDOWN = 6;
  const PERFECT_M = 2, OK_M = 8, OVERRUN_M = 15, STOP_ZONE_BEHIND = 90, STOP_ZONE_AHEAD = 40, MISSED_AFTER_M = 160;
  const SIGNAL_REVEAL_M = 450, HOLD_CHANCE = 0.3, HOLD_MIN_S = 8, HOLD_MAX_S = 34, SIGNAL_NEAR_STATION_M = 420;
  const SPAD_FINE = 250, OVERRUN_FINE = 40, SHORT_FINE = 10, HARSH_FINE = 6, EARLY_FINE = 12, EB_FINE = 0, BUFFER_FINE = 80;
  const PERFECT_BONUS = 50, OK_BONUS = 25, FAIR_BONUS = 10, ON_TIME_S = 30, ON_TIME_BONUS = 20, LATE_FINE_PER_MIN = 10;
  /* What the timetable assumes of the driver (fitted with scripts/zuch/drive_bot.mjs, see ZUCHREAL-W5-TIMING.md): 90 % of the line speed, the train's own traction, the service brake at B3.5 of 7,
   * and 5 s per leg (tram 3 s) for the start-up and the last creep into the platform. A driver at 85 - 97 % of the limits is then within about +-5 % of the running time of every leg. */
  const TIMETABLE_SPEED_SHARE = 0.9, TIMETABLE_SPEED_SHARE_TRAM = 0.96, TIMETABLE_ACCEL_FACTOR = 1.0, TIMETABLE_BRAKE_FACTOR = 0.5, TIMETABLE_LEG_OVERHEAD_S = 5, TIMETABLE_LEG_OVERHEAD_TRAM_S = 3;
  /* Departure timing (ZUCHREAL-W5-TIMING.md): a scheduled dwell is what the stop really takes (the player opens the doors, the passengers exchange, the player closes the doors) plus a short
   * slack; the old fixed 30 - 45 s (and 75 s at the origin) was far longer than that for small stops and shorter for big ones. EARLY_OK_S: the lever may go to power this many seconds before the
   * scheduled departure time without an early-departure fine (EARLY_FINE); the HUD's "clear to depart" comes at the same moment. */
  const EARLY_OK_S = 10, DEPART_FREE_BEFORE_S = EARLY_OK_S;
  const OPEN_LAG_S = 1.5, CLOSE_LAG_S = 1.5, DEPART_SLACK_S = 1, EXCHANGE_MARGIN = 1.05, DWELL_MIN_S = 18, TRAM_DWELL_MIN_S = 20, DWELL_JITTER_S = 2;
  const FIRST_DEPARTURE_MIN_S = 40, FIRST_DEPARTURE_MIN_TRAM_S = 37, FIRST_INTRO_S = 5;   // the tram fills through eight doors: with 40 s its driver only waits
  /* The passenger model shared with train-sim.js (planFor / beginExchange draw the real counts from it): boarding by station size x sqrt(capacity / 90), alighting 22 - 55 % of the people on board */
  const PAX_BOARD_BASE = Object.freeze({ 1: 9, 2: 20, 3: 36 }), PAX_ALIGHT_RANGE = Object.freeze([0.22, 0.55]), PAX_SIZE_ALIGHT = Object.freeze({ 1: 0.8, 2: 1, 3: 1.2 });
  const PAX_BOARD_SPREAD_MEAN = 1.05;   // boarding is drawn x (0.7 + rand x 0.7)
  const paxBoardScale = (capacity) => Math.min(2.4, Math.max(1, Math.sqrt((capacity || 90) / 90)));
  const SPAD_RESET_S = 4, POWER_MARGIN = 2.4;
  /* reverse gear: only at a standstill with the lever at 0 or braking, 10 km/h at most; backing up more than BACK_FREE_M before the doors open costs REVERSE_FINE */
  const REVERSE_MAX_MS = 10 / KMH, REVERSE_SWITCH_V = 0.3, BACK_FREE_M = 20, REVERSE_FINE = 15;
  /* braking guide: distance needed at notch B4 (of 7), plus a short reaction lag */
  const GUIDE_NOTCH = 4, GUIDE_LAG_S = 0.6, GUIDE_MIN_V = 4, GUIDE_SIGNAL_M = 1200, GUIDE_SIGNAL_MARGIN_M = 10;
  /* variation: service patterns, temporary speed restrictions (TSR), random events */
  const RE_CHANCE = 0.4, RE_MIN_INTERMEDIATE = 3, TSR_MIN_KMH = 40, TSR_MAX_KMH = 60, TSR_MIN_LEN = 200, TSR_MAX_LEN = 500;
  const TSR_AFTER_STATION_M = 800, TSR_BEFORE_STATION_M = 900, TSR_GAP_M = 300, TSR_MARGIN_KMH = 20, TSR_WARN_M = 900;
  const HELD_DOORS_S = 10, HELD_DOORS_CHANCE = 0.35, CROWD_CHANCE = 0.3, CONNECTION_CHANCE = 0.3, CROWD_FACTOR = 1.8, CROWD_REASONS = 3;
  const CONNECTION_MIN_S = 18, CONNECTION_MAX_S = 30, CROWD_WARN_M = 1200, PARK_HINT_COOLDOWN_S = 3;

  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
  const approach = (cur, target, up, down, dt) => target > cur ? Math.min(target, cur + up * dt) : Math.max(target, cur - down * dt);
  function rngFrom(seed) {
    let a = (seed >>> 0) || 1;
    return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }

  function trainLength(train) { return Math.max(8, (train.cars || 1) * (train.carLength || 20)); }

  function sortedLimits(track) {
    const list = (track.limits || []).filter(l => Number.isFinite(l.s) && Number.isFinite(l.kmh)).map(l => ({ s: l.s, kmh: l.kmh }));
    return list.sort((a, b) => a.s - b.s);
  }
  function limitAt(limits, x, fallback) {
    let kmh = limits.length ? limits[0].kmh : fallback;
    for (const l of limits) { if (l.s <= x) kmh = l.kmh; else break; }
    return kmh;
  }
  function effectiveLimit(limits, rear, front, fallback) {
    let kmh = limitAt(limits, front, fallback);
    kmh = Math.min(kmh, limitAt(limits, rear, fallback));
    for (const l of limits) { if (l.s > rear && l.s <= front) kmh = Math.min(kmh, l.kmh); }
    return kmh;
  }
  function nextLimitAhead(limits, front, currentKmh) {
    for (const l of limits) { if (l.s > front && l.kmh !== currentKmh) return { s: l.s, kmh: l.kmh, tsr: !!l.tsr }; }
    return null;
  }

  /* Limits with temporary restrictions merged in: one sorted list, each entry holds from s until the next one. */
  function mergeRestrictions(base, restrictions, fallbackKmh) {
    if (!restrictions || !restrictions.length) return base;
    const points = new Set([0, ...base.map(l => l.s)]);
    restrictions.forEach(r => { points.add(r.s0); points.add(r.s1); });
    const out = [];
    [...points].sort((a, b) => a - b).forEach(s => {
      const baseKmh = limitAt(base, s, fallbackKmh);
      let kmh = baseKmh, tsr = false;
      restrictions.forEach(r => { if (s >= r.s0 && s < r.s1 && r.kmh < kmh) { kmh = r.kmh; tsr = true; } });
      const prev = out[out.length - 1];
      if (!prev || prev.kmh !== kmh || prev.tsr !== tsr) out.push({ s, kmh, tsr });
    });
    return out;
  }

  /* The train's traction and running resistance exactly as the simulation applies them (create() below and the timetable's acceleration both use it) */
  function tractionModel(train) {
    const baseMass = (train.massT || 80) * 1000, maxMs = (train.maxKmh || 100) / KMH;
    const fMax = (train.accel || 0.8) * baseMass;
    const kneeV = Math.max(10, maxMs * 0.42);
    const cdA = train.model === 'hst' ? 5.5 : train.kind === 'tram' ? 6 : 7 + (train.cars || 1) * 0.6;
    const resistAt = (speed) => baseMass * G * (ROLL_A + ROLL_B * speed) + 0.5 * AIR_RHO * cdA * speed * speed;
    const power = Math.max(fMax * kneeV, POWER_MARGIN * resistAt(maxMs) * maxMs);   // enough power to actually reach the top speed in a compressed route
    return { baseMass, fMax, kneeV, cdA, resistAt, power };
  }


  /* Running time of one leg along the real speed-limit profile (REAL-LINES.md "W4 premium trains"): a speed cap per PROFILE_STEP_M segment (the lower limit of the segment, times
   * TIMETABLE_SPEED_SHARE, never above the train's top speed), standstill at both ends, forward pass with the acceleration and backward pass with the braking the timetable assumes.  The older
   * average-of-the-limits figure let a leg with a slow stretch (curves, switch areas) look faster than any driver can run it: the premium trains arrived 200 - 250 s late on metz / paris. */
  const PROFILE_STEP_M = 25, PROFILE_MIN_V = 1.5;
  function legTravelSeconds(limits, s0, s1, vmax, accelAt, brake, fallbackKmh, share = TIMETABLE_SPEED_SHARE, trainLen = 0, gradeAt = () => 0) {
    const n = Math.max(2, Math.ceil((s1 - s0) / PROFILE_STEP_M)), ds = (s1 - s0) / n;
    const segCap = [];
    for (let k = 0; k < n; k++) segCap.push(Math.max(PROFILE_MIN_V, Math.min(vmax, (trainLen > 0 ? effectiveLimit(limits, s0 + ds * (k + 0.5) - trainLen, s0 + ds * (k + 0.5), fallbackKmh) : limitAt(limits, s0 + ds * (k + 0.5), fallbackKmh)) / KMH) * share));
    const v = new Array(n + 1).fill(0);
    for (let k = 1; k < n; k++) v[k] = Math.min(segCap[k - 1], segCap[k]);
    /* the gradient under the train's centre (like step()'s frameGrade): an uphill takes from the traction and can pull the speed below the cap (the sustainable speed where the
     * traction equals running resistance + slope: a railcar on the Norden line), a downhill helps the brake */
    const slope = (k) => gradeAt(s0 + ds * (k - 0.5) - trainLen / 2);
    const vFloor2 = PROFILE_MIN_V * PROFILE_MIN_V;
    for (let k = 1; k <= n; k++) v[k] = Math.min(v[k], Math.sqrt(Math.max(vFloor2, v[k - 1] * v[k - 1] + 2 * (accelAt(v[k - 1]) - G * slope(k)) * ds)));
    for (let k = n - 1; k >= 0; k--) v[k] = Math.min(v[k], Math.sqrt(v[k + 1] * v[k + 1] + 2 * Math.max(0.1 * brake, brake + G * slope(k + 1)) * ds));
    let t = 0;
    for (let k = 0; k < n; k++) t += ds / Math.max(PROFILE_MIN_V * 0.5, (v[k] + v[k + 1]) / 2);
    return t;
  }

  /* How long the REAL passenger module (passengers.js) needs for one door cycle, measured with scripts/zuch/exchange_probe.mjs (medium / high quality; 'low' is a few seconds slower in a crowd).
   * Structure follows the module: alighting people leave one per ALIGHT_GAP (0.8 s, never slower than the 16 s cap) through every door, boarding starts when the last one is out (+ 1.6 s)
   * and lets one person per door in every BOARD_GAP (1.2 s, 22 s cap); on top come the walk along the platform (0.02 s per metre of train) and a congestion term (0.05 s per person).
   * Fitted to 6 trains x 9 count pairs; the spread of single runs is about +-15 %. Doors: cars x doors per side, minus the locomotive of an IC or a Dosto set and the two power cars of a TGV.
   * The tram (eight doors a side, no steps, 25 Dec 2026, 27 count pairs) is hardly ever congested: perPaxTram. */
  const EXCHANGE_FIT = Object.freeze({ base: 2.5, perMetre: 0.02, perPax: 0.05, perPaxTram: 0.03, alightGap: 0.8, alightMaxS: 16, alightMinGap: 0.25, boardGap: 1.2, boardMaxS: 22, doorSpread: 1.15 });
  const MAX_EXCHANGE_DOORS = 12;
  function exchangeDoors(train) {
    const powerCars = train.model === 'ic' || train.model === 'dosto' ? 1 : train.model === 'hst' ? 2 : 0;   // IC and Dosto: a CFL 3000 / 4000 locomotive without passenger doors
    const doors = Math.max(1, (train.doorsPerSide || 2) * Math.max(1, (train.cars || 1) - powerCars));
    /* the real passenger module does not get faster with more than ~12 usable doors (exchange_probe.mjs: the 10-car TGV with 16 doors needs 53.9 s for 150 / 80, the old 8-car one with 12 doors 54.4 s) */
    return Math.min(doors, MAX_EXCHANGE_DOORS);
  }
  function exchangeSeconds(train, alighting, boarding) {
    const F = EXCHANGE_FIT, doors = exchangeDoors(train), a = Math.max(0, alighting), b = Math.max(0, boarding);
    const perDoorOut = Math.max(a ? 1 : 0, F.doorSpread * a / doors);
    const tOut = a ? Math.max(F.alightMinGap * perDoorOut, Math.min(F.alightMaxS, F.alightGap * perDoorOut)) : 0;
    const perDoorIn = Math.max(1, b / doors);
    const tIn = perDoorIn * clamp(F.boardMaxS / perDoorIn, 0.2, F.boardGap) * 1.05;
    const gap = a ? tOut + 1.6 : 0.6;
    return F.base + gap + tIn + F.perMetre * trainLength(train) + (train.model === 'tram' ? F.perPaxTram : F.perPax) * (a + b);
  }
  /* seconds a stop is scheduled for, from the exchange the stop is expected to see */
  function dwellFor(train, alighting, boarding) {
    return Math.max(DWELL_MIN_S, Math.round(OPEN_LAG_S + EXCHANGE_MARGIN * exchangeSeconds(train, alighting, boarding) + CLOSE_LAG_S + DOOR_WARN_S + DOOR_MOVE_S + DEPART_SLACK_S));
  }
  /* the expected passengers at stop i (size 1 - 3) with `onboard` people already aboard: { alighting, boarding, onboard (after the stop) } */
  function expectedExchange(train, station, onboard, { first = false, last = false, crowdFactor = 1 } = {}) {
    const capacity = train.capacity || 90, size = PAX_BOARD_BASE[station.size] ? station.size : 2;
    const mid = (PAX_ALIGHT_RANGE[0] + PAX_ALIGHT_RANGE[1]) / 2;
    const alighting = first ? 0 : last ? onboard : Math.min(onboard, Math.round(onboard * mid * PAX_SIZE_ALIGHT[size]));
    const room = Math.max(0, capacity - (onboard - alighting));
    const boarding = last ? 0 : Math.min(room, Math.max(2, Math.round(PAX_BOARD_BASE[size] * paxBoardScale(capacity) * PAX_BOARD_SPREAD_MEAN * crowdFactor)));
    return { alighting, boarding, onboard: onboard - alighting + boarding };
  }

  /* acceleration (m/s2) at speed v the timetable assumes: the sim's own traction (full force up to the knee, constant power above) minus the running resistance, times a factor for the
   * driver's lever work and the traction ramp; never below a small floor so a leg always finishes */
  function timetableAccel(train, factor) {
    const { baseMass, fMax, power, resistAt } = tractionModel(train);
    return (v) => Math.max(0.05, factor * (Math.min(fMax, power / Math.max(v, 0.1)) - resistAt(v)) / baseMass);
  }

  /* Timetable: seconds from service start. Travel at ~TIMETABLE_SPEED_SHARE of the line speed incl. accel/brake losses; the dwell of every stop is what the expected passenger exchange there
     takes (dwellFor: the people on board are followed through the whole service, a crowded station of the plan counts CROWD_FACTOR x boarding).
     options.pass = indices of stations the train runs through (express): no dwell, no braking loss. options.plan = the service plan (crowd incidents). */
  function buildTimetable(track, train, options = {}) {
    const rng = options.rng || Math.random, limits = options.limits || sortedLimits(track), stations = track.stations || [];
    const passSet = new Set(options.pass || []);
    const vmax = (train.maxKmh || 100) / KMH, accelAt = timetableAccel(train, options.accelFactor ?? TIMETABLE_ACCEL_FACTOR), brake = Math.max(0.3, (train.brake || 0.9) * (options.brakeFactor ?? TIMETABLE_BRAKE_FACTOR));
    const stops = stations.map((st, i) => ({ name: st.name, s: st.s, arr: 0, dep: 0, pass: false }));
    const lastIdx = stations.length - 1;
    const noseRule = train.kind === 'tram' || track.kind === 'tram';   // same rule as step(): a rail train is held to a limit until its REAR has cleared the board, a tram follows its nose
    const gradeAt = options.gradeAt || ((x) => { try { const f = track.frameAt(clamp(x, 0, track.length)); return Number.isFinite(f.grade) ? f.grade : 0; } catch (e) { return 0; } });   // as step()'s frameGrade
    const crowds = ((options.plan && options.plan.incidents) || []).filter(x => x.kind === 'crowd');
    const crowdAt = (i) => { const c = crowds.find(x => x.station === i); return c ? (c.factor || CROWD_FACTOR) : 1; };
    const jitter = () => Math.round((rng() - 0.5) * 2 * DWELL_JITTER_S);   // keeps the random stream of the old fixed-range dwell: one draw per stop
    /* the origin: the player reads the hint, opens the doors, the first people board, the doors close */
    let aboard = 0, clock = options.firstDeparture;
    if (stations[0]) {
      const first = expectedExchange(train, stations[0], 0, { first: true, last: lastIdx === 0, crowdFactor: crowdAt(0) });
      aboard = first.onboard;
      if (clock === undefined) clock = Math.max(train.model === 'tram' ? FIRST_DEPARTURE_MIN_TRAM_S : FIRST_DEPARTURE_MIN_S, dwellFor(train, 0, first.boarding) + FIRST_INTRO_S);
    } else clock = clock ?? FIRST_DEPARTURE_MIN_S;
    let last = 0;
    if (stops[0]) stops[0].dep = clock;
    for (let i = 1; i < stations.length; i++) {
      if (passSet.has(i) && i < lastIdx) continue;
      const prev = stations[last], st = stations[i], dist = Math.max(50, st.s - prev.s);
      const travel = legTravelSeconds(limits, prev.s, prev.s + dist, vmax, accelAt, brake, train.maxKmh || 100, options.share ?? (noseRule ? TIMETABLE_SPEED_SHARE_TRAM : TIMETABLE_SPEED_SHARE), noseRule ? 0 : trainLength(train), gradeAt);
      const arr = clock + travel + (options.legOverhead ?? (noseRule ? TIMETABLE_LEG_OVERHEAD_TRAM_S : TIMETABLE_LEG_OVERHEAD_S)), isLast = i === lastIdx;
      const ex = expectedExchange(train, st, aboard, { last: isLast, crowdFactor: crowdAt(i) });
      aboard = ex.onboard;
      const variation = isLast ? 0 : dwellFor(train, ex.alighting, ex.boarding) + jitter();
      const dwell = !isLast && noseRule ? Math.max(TRAM_DWELL_MIN_S, variation) : variation;
      stops[i].arr = Math.round(arr); stops[i].dep = Math.round(arr + dwell);
      for (let j = last + 1; j < i; j++) {                      // passed stations: interpolate by distance
        const f = (stations[j].s - prev.s) / Math.max(1, st.s - prev.s);
        const at = Math.round(stops[last].dep + (arr - stops[last].dep) * f);
        stops[j].arr = at; stops[j].dep = at; stops[j].pass = true;
      }
      clock = arr + dwell; last = i;
    }
    return Object.freeze({ clockStart: options.clockStart ?? 8 * 3600, stops: Object.freeze(stops.map(x => Object.freeze(x))), total: clock });
  }

  /* Per-service variation. Pure given rng; the first service of a save stays plain (RB, no restrictions, no events). */
  const EMPTY_PLAN = Object.freeze({ pattern: 'RB', pass: Object.freeze([]), tsr: Object.freeze([]), incidents: Object.freeze([]) });
  function planService(track, train, opts = {}) {
    const rng = opts.rng || Math.random, stations = track.stations || [], n = stations.length, base = sortedLimits(track);
    const fixedPass = (track.passFixed || []).filter(i => i > 0 && i < n - 1);   // an express service (route.passNames): always runs through these stations
    if (opts.varied === false || (opts.services || 0) < 1 || n < 2) return fixedPass.length ? Object.freeze({ ...EMPTY_PLAN, pattern: 'RE', pass: Object.freeze(fixedPass.slice()) }) : EMPTY_PLAN;
    const intermediate = [];
    for (let i = 1; i < n - 1; i++) intermediate.push(i);
    const isTram = (train && train.kind === 'tram') || track.kind === 'tram';
    const isTgv = track.kind === 'hst';   // the TGV 803B always calls at every stop of its list: no random express
    let pass = fixedPass.slice();
    if (!fixedPass.length && !isTram && !isTgv && intermediate.length >= RE_MIN_INTERMEDIATE && rng() < (opts.reChance ?? RE_CHANCE)) {
      const count = intermediate.length >= 5 && rng() < 0.5 ? 2 : 1, pool = intermediate.slice();
      while (pass.length < count && pool.length) pass.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
      pass.sort((a, b) => a - b);
    }
    const tsr = [];
    const drawn = rng() < 0.25 ? 0 : rng() < 0.7 ? 1 : 2;
    const wanted = track.express ? 0 : drawn;   // an express: no temporary restriction in the middle of a long fast stretch
    for (let attempt = 0; attempt < 14 && tsr.length < wanted; attempt++) {
      const leg = Math.floor(rng() * (n - 1)), a = stations[leg], b = stations[leg + 1];
      const len = Math.round((TSR_MIN_LEN + rng() * (TSR_MAX_LEN - TSR_MIN_LEN)) / 10) * 10;
      /* W2c: the real lines have legs of 0.5 - 2 km: the clearances shrink on short stretches (30 % of the gap each, at most the old constants), so they still get restrictions */
      const gap = b.s - a.s, after = Math.min(TSR_AFTER_STATION_M, gap * 0.3), before = Math.min(TSR_BEFORE_STATION_M, gap * 0.3);
      const lo = a.s + after, hi = b.s - before - len;
      if (hi <= lo) continue;
      const s0 = Math.round(lo + rng() * (hi - lo)), s1 = s0 + len, kmh = 5 * Math.round((TSR_MIN_KMH + rng() * (TSR_MAX_KMH - TSR_MIN_KMH)) / 5);
      let minBase = Infinity;
      for (let k = 0; k <= 6; k++) minBase = Math.min(minBase, limitAt(base, s0 + (len * k) / 6, train.maxKmh || 100));
      if (minBase < kmh + TSR_MARGIN_KMH) continue;
      if (tsr.some(r => s0 < r.s1 + TSR_GAP_M && s1 > r.s0 - TSR_GAP_M)) continue;
      if (typeof track.inTunnel === 'function' && (track.inTunnel(s0) || track.inTunnel(s1) || track.inTunnel(s0 + len / 2))) continue;
      tsr.push({ s0, s1, kmh });
    }
    tsr.sort((x, y) => x.s0 - y.s0);
    const stopping = intermediate.filter(i => !pass.includes(i));
    const incidents = [];
    const takeStop = () => stopping.length ? stopping[Math.floor(rng() * stopping.length)] : -1;
    if (rng() < HELD_DOORS_CHANCE) { const i = takeStop(); if (i > 0) incidents.push({ kind: 'doorsHeld', station: i }); }
    if (rng() < CROWD_CHANCE) { const i = takeStop(); if (i > 0 && !incidents.some(x => x.station === i)) incidents.push({ kind: 'crowd', station: i, reason: Math.floor(rng() * CROWD_REASONS), factor: CROWD_FACTOR }); }
    if (rng() < CONNECTION_CHANCE) incidents.push({ kind: 'connection' });
    return Object.freeze({ pattern: pass.length ? 'RE' : 'RB', pass: Object.freeze(pass), tsr: Object.freeze(tsr), incidents: Object.freeze(incidents) });
  }

  /* The timetable of a saved service (rows [arr, dep] per station), so a resumed run keeps exactly the times it had. */
  function timetableFrom(track, clockStart, rows, total, passList) {
    const stations = track.stations || [], pass = new Set(passList || []);
    if (!Array.isArray(rows) || rows.length !== stations.length || !rows.every(r => Array.isArray(r) && Number.isFinite(r[0]) && Number.isFinite(r[1]))) return null;
    const stops = stations.map((st, i) => Object.freeze({ name: st.name, s: st.s, arr: rows[i][0], dep: rows[i][1], pass: pass.has(i) && i > 0 && i < stations.length - 1 }));
    return Object.freeze({ clockStart, stops: Object.freeze(stops), total: Number.isFinite(total) ? total : 0 });
  }

  function create(config) {
    const { train, track } = config;
    const options = config.options || {};
    const seed = options.seed || Date.now();
    const rng = options.rng || rngFrom(seed);
    const stations = track.stations || [];
    const plan = options.plan || EMPTY_PLAN;
    const passSet = new Set((plan.pass || []).filter(i => i > 0 && i < stations.length - 1));
    const isPass = (i) => passSet.has(i);
    const baseLimits = sortedLimits(track);
    const limits = mergeRestrictions(baseLimits, plan.tsr, train.maxKmh || 100);
    const len = trainLength(train);
    const baseMass = (train.massT || 80) * 1000;
    const maxMs = (train.maxKmh || 100) / KMH;
    const hardCapMs = train.hardCapKmh > 0 ? train.hardCapKmh / KMH : 0;
    const { fMax, kneeV, cdA, resistAt, power } = tractionModel(train);
    const brakeMax = train.brake || 0.9, ebMax = train.emergency || Math.max(1.2, brakeMax * 1.4);
    const timetable = config.timetable || buildTimetable(track, train, { rng, clockStart: options.clockStart, limits, pass: [...passSet], plan });
    const lastIndex = stations.length - 1;

    const signals = (track.signals || []).map((sg, i) => ({ srcIndex: i, s: sg.s, kind: sg.kind || 'main', hold: false, revealedAt: -1, clearAfter: 0, cleared: false, passed: false }))
      .filter(sg => Number.isFinite(sg.s)).sort((a, b) => a.s - b.s).map((sg, i) => ({ ...sg, index: i }));
    signals.forEach(sg => {
      const nearStation = stations.some((st, i) => !(track.express && isPass(i)) && st.s - sg.s > 20 && st.s - sg.s < SIGNAL_NEAR_STATION_M);
      sg.hold = nearStation && sg.s > 700 && rng() < (options.holdChance ?? HOLD_CHANCE);
      sg.clearAfter = HOLD_MIN_S + rng() * (HOLD_MAX_S - HOLD_MIN_S);
    });
    if ((plan.incidents || []).some(x => x.kind === 'connection')) {   // late connection: one more signal before a stop holds the train
      const spots = signals.filter(sg => !sg.hold && sg.s > 700 && stations.some((st, i) => !isPass(i) && i > 0 && st.s - sg.s > 20 && st.s - sg.s < SIGNAL_NEAR_STATION_M));
      const pickSg = spots.length ? spots[Math.floor(rng() * spots.length)] : null;
      if (pickSg) { pickSg.hold = true; pickSg.reason = 'connection'; pickSg.clearAfter = CONNECTION_MIN_S + rng() * (CONNECTION_MAX_S - CONNECTION_MIN_S); }
    }
    const heldAt = (plan.incidents || []).filter(x => x.kind === 'doorsHeld').map(x => x.station);
    const crowdAt = (plan.incidents || []).filter(x => x.kind === 'crowd');
    const tsrWarned = new Set(), crowdWarned = new Set(), heldFired = new Set();

    const visits = stations.map(() => ({ arrived: false, departed: false, skipped: false, opened: false, arriveT: 0, errorM: 0, rating: '', arrDelay: 0, depDelay: 0, boarded: 0, alighted: 0 }));
    const totals = { reverseFines: 0, overspeedSec: 0, overspeedFine: 0, spads: 0, harsh: 0, ebs: 0, early: 0, overruns: 0, shorts: 0, perfect: 0, ok: 0, fair: 0, missed: 0, bufferHits: 0 };

    let s = stations.length ? stations[0].s : 0, v = 0, a = 0, t = 0, distance = 0;
    const startS = s;
    let dir = 1, backedM = 0, reverseBlockedNow = false;   // dir -1 = reverse gear (v stays the speed magnitude, s moves backwards)
    let lever = 0, tractionFrac = 0, brakeDecel = 0, passengers = 0;
    let doorPhase = 'closed', doorTimer = 0, doorsOpen01 = 0, doorsReleased = false, doorSide = null, doorStation = -1;
    let parking = false, parkingAuto = false, heldUntil = -1, parkHintAt = -99, gradeOverride = null;
    let spadActive = false, spadStill = 0, harshCooldown = 0, overspeedWasOn = false, ebWas = false;
    let cash = 0, lastDelay = 0, finished = false;

    const frameGrade = (x) => { if (gradeOverride !== null) return gradeOverride; try { const f = track.frameAt(clamp(x, 0, track.length)); return Number.isFinite(f.grade) ? f.grade : 0; } catch (e) { return 0; } };

    function stationOverlap() {
      const rear = s - len;
      for (let i = 0; i < stations.length; i++) {
        const st = stations[i], ps = st.platformStart ?? st.s - 60, pe = st.platformEnd ?? st.s + 20;
        if (s >= ps + 4 && rear <= pe - 4) return i;
      }
      return -1;
    }
    function nextStationIndex() {
      for (let i = 0; i < stations.length; i++) if (!visits[i].departed && !visits[i].skipped && !isPass(i)) return i;
      return lastIndex;
    }
    function nextStopAfter(i) {
      for (let j = i + 1; j < stations.length; j++) if (!isPass(j)) return j;
      return lastIndex;
    }
    function aspectOf(sg, front) {
      if (sg.passed && front > sg.s) return 'green';
      if (spadActive && sg.index === spadSignal) return 'red';
      if (isRed(sg)) return 'red';
      const nxt = signals[sg.index + 1];
      if (nxt && nxt.s - sg.s < 2600 && isRed(nxt)) return 'yellow';
      return 'green';
    }
    function isRed(sg) { return sg.hold && !sg.cleared; }
    let spadSignal = -1;

    function expectedDelay(front, ni) {
      const stops = timetable.stops;
      if (!stops.length) return 0;
      const vis = visits[ni];
      if (ni >= 0 && vis && vis.arrived && !vis.departed) return Math.max(vis.arrDelay, t - stops[ni].dep);
      if (ni <= 0) return Math.max(0, t - stops[0].dep);
      const p = stops[ni - 1], n = stops[ni], f = clamp((front - p.s) / Math.max(1, n.s - p.s), 0, 1);
      return t - (p.dep + f * (n.arr - p.dep));
    }

    function step(dt, input = {}) {
      const events = [];
      dt = clamp(dt, 0, 0.1);
      if (finished) dt = Math.min(dt, 0.05);
      t += dt;
      passengers = input.passengers ?? passengers;
      const mass = baseMass + passengers * PAX_KG;
      const wantLever = clamp(Math.round(input.lever ?? lever), LEVER_MIN, LEVER_MAX);
      lever = spadActive ? LEVER_EB : wantLever;

      /* --- reverser --- */
      if (input.reverseToggle) {
        if (v > REVERSE_SWITCH_V) events.push({ type: 'reverserRefused', reason: 'moving' });
        else if (lever > 0) events.push({ type: 'reverserRefused', reason: 'lever' });
        else if (doorPhase !== 'closed' || doorsOpen01 > 0) events.push({ type: 'reverserRefused', reason: 'doors' });
        else { dir = -dir; v = 0; events.push({ type: 'reverser', reverse: dir < 0 }); }
      }

      /* --- doors --- */
      const platformIdx = stationOverlap();
      if (input.parkingToggle) {
        if (parking) { parking = false; parkingAuto = false; events.push({ type: 'parkingReleased', auto: false }); }
        else if (v > PARK_MAX_V) events.push({ type: 'parkingRefused' });
        else { parking = true; parkingAuto = false; events.push({ type: 'parkingApplied', auto: false }); }
      }
      if (input.doorPress) {
        if (heldUntil > t) events.push({ type: 'doorsRefused', reason: 'held' });
        else if (doorPhase === 'closed') {
          if (v > DOOR_MAX_SPEED) events.push({ type: 'doorsRefused', reason: 'moving' });
          else if (platformIdx < 0) events.push({ type: 'doorsRefused', reason: 'noPlatform' });
          else if (isPass(platformIdx)) events.push({ type: 'doorsRefused', reason: 'expressPass' });
          else {
            doorPhase = 'opening'; doorsReleased = true; doorStation = platformIdx; doorSide = stations[platformIdx].side || 'right';
            const vis = visits[platformIdx];
            const reRate = vis.opened && backedM > 0.5;   // backed up after the first opening: the stop is rated again at the new position
            if (!vis.opened || reRate) {
              if (reRate) unrateStop(vis);
              vis.opened = true; vis.errorM = s - stations[platformIdx].s;
              vis.rating = classify(vis.errorM);
              if (!reRate) vis.arrDelay = platformIdx === 0 ? 0 : Math.round(t - timetable.stops[platformIdx].arr);
              applyStopResult(platformIdx, vis, events);
            }
            if (backedM > BACK_FREE_M && !train.scout) { totals.reverseFines++; cash -= REVERSE_FINE; events.push({ type: 'reverseFine', fine: REVERSE_FINE, metres: backedM }); }
            backedM = 0;
            events.push({ type: 'doorsOpening', stationIndex: platformIdx, side: doorSide });
          }
        } else if (doorPhase === 'open') { doorPhase = 'warning'; doorTimer = 0; events.push({ type: 'doorWarning' }); }
        else if (doorPhase === 'warning') { doorPhase = 'open'; events.push({ type: 'doorsReopened' }); }
      }
      if (doorPhase === 'opening') {
        doorsOpen01 = Math.min(1, doorsOpen01 + dt / DOOR_MOVE_S);
        if (doorsOpen01 >= 1) { doorPhase = 'open'; events.push({ type: 'doorsOpened', stationIndex: doorStation, side: doorSide, terminus: doorStation === lastIndex }); }
      } else if (doorPhase === 'warning') {
        doorTimer += dt;
        if (doorTimer >= DOOR_WARN_S) {
          if (heldAt.includes(doorStation) && !heldFired.has(doorStation)) {   // a passenger holds the doors: +10 s
            heldFired.add(doorStation); doorPhase = 'open'; doorTimer = 0; heldUntil = t + HELD_DOORS_S;
            events.push({ type: 'doorsHeld', stationIndex: doorStation, seconds: HELD_DOORS_S });
          } else { doorPhase = 'closing'; events.push({ type: 'doorsClosing', stationIndex: doorStation }); }
        }
      } else if (doorPhase === 'closing') {
        doorsOpen01 = Math.max(0, doorsOpen01 - dt / DOOR_MOVE_S);
        if (doorsOpen01 <= 0) { doorPhase = 'closed'; doorsReleased = false; events.push({ type: 'doorsClosed', stationIndex: doorStation }); }
      }
      const doorsLocked = doorsReleased || doorsOpen01 > 0;
      if (!parking && v < HOLD_V && doorsLocked) { parking = true; parkingAuto = true; events.push({ type: 'parkingApplied', auto: true }); }
      if (parking && parkingAuto && !doorsLocked && lever > 0) { parking = false; parkingAuto = false; events.push({ type: 'parkingReleased', auto: true }); }
      if (parking && !parkingAuto && !doorsLocked && lever > 0 && t - parkHintAt > PARK_HINT_COOLDOWN_S) { parkHintAt = t; events.push({ type: 'parkingBlocked' }); }

      /* --- forces --- */
      const ebNow = lever <= LEVER_EB;
      const power01 = lever > 0 && !doorsLocked && !parking ? lever / POWER_NOTCHES : 0;
      tractionFrac = approach(tractionFrac, power01, TRACTION_UP, TRACTION_DOWN, dt);
      let brakeTarget = 0;
      if (ebNow) brakeTarget = ebMax; else if (lever < 0) brakeTarget = (-lever / BRAKE_NOTCHES) * brakeMax;
      if (doorsLocked && v < 0.5) brakeTarget = Math.max(brakeTarget, 0.5);
      if (parking) brakeTarget = Math.max(brakeTarget, brakeMax);
      brakeDecel = approach(brakeDecel, brakeTarget, ebNow ? EB_UP : BRAKE_UP, BRAKE_DOWN, dt);

      const revMaxMs = train.scout ? maxMs : REVERSE_MAX_MS;   // test mode: reverse at full speed
      const topMs = dir < 0 ? revMaxMs : maxMs;
      const speedFade = clamp((topMs - v) / (topMs * (dir < 0 ? 0.25 : 0.06)), 0, 1);
      const tractionN = tractionFrac * Math.min(fMax, power / Math.max(v, 1)) * speedFade;
      const resist = mass * G * (ROLL_A + ROLL_B * v) + 0.5 * AIR_RHO * cdA * v * v;
      const grade = frameGrade(s - len / 2);
      const gradeN = mass * G * grade * dir;
      let acc = (tractionN - resist - gradeN) / mass;
      if (v > 0) acc -= brakeDecel;
      /* standstill: the train holds exactly unless traction is really applied (brake, doors, parking brake: no creep on any grade) */
      const wantsMove = lever > 0 && !parking && !doorsLocked;
      if (v < HOLD_V && !wantsMove) { v = 0; a = 0; acc = 0; }
      else if (v === 0 && acc <= brakeDecel) acc = 0;
      else if (v <= STANDSTILL && acc <= 0) { acc = 0; v = 0; }
      let vNew = Math.max(0, v + acc * dt);
      if (hardCapMs > 0 && vNew > hardCapMs) vNew = hardCapMs;
      if (dir < 0 && vNew > revMaxMs) vNew = revMaxMs;   // reverse gear: 10 km/h   // Luxtram: never above its real top speed, not even downhill
      if (vNew <= 0 && v <= STANDSTILL) { v = 0; a = 0; } else { a = (vNew - v) / Math.max(dt, 1e-6); v = vNew; }
      const ds = v * dt; s += ds * dir; distance += ds;
      if (dir < 0) {
        backedM += ds;
        // reversing is limited by the start of the route and by every signal already passed (the train never backs through a signal)
        let floorS = startS, why = 'start';
        for (const sg of signals) if (sg.passed && sg.s + 0.5 > floorS && sg.s + 0.5 <= s + ds + 1e-6) { floorS = sg.s + 0.5; why = 'signal'; }
        if (s < floorS) { s = floorS; v = 0; a = 0; if (!reverseBlockedNow) events.push({ type: 'reverseBlocked', reason: why }); reverseBlockedNow = true; }
        else reverseBlockedNow = false;
        // a stop given up as missed counts again once the train is back within the missed distance
        stations.forEach((st, i) => {
          const vis = visits[i];
          if (vis.skipped && !vis.opened && s <= st.s + MISSED_AFTER_M) { vis.skipped = false; totals.missed = Math.max(0, totals.missed - 1); cash += OVERRUN_FINE * 2; }
        });
      }
      if (v < 0.02 && tractionN === 0) v = 0;

      /* --- buffer stop at the end of the line --- */
      // the end of the line stays inside the last stop's arrival zone and door overlap, so a train that overran into it can still open
      // its doors and finish the service (before, it stood a few metres outside both and the run, endless included, never ended)
      const lastSt = stations[lastIndex];
      const endS = lastSt
        ? Math.min(track.length - 3, lastSt.s + 70, (lastSt.platformEnd ?? lastSt.s + 20) + len - 6, lastSt.s + STOP_ZONE_AHEAD + Math.max(0, (lastSt.platformEnd ?? lastSt.s) - lastSt.s) - 1)
        : track.length;
      if (s > endS) {
        if (v > 3) { totals.bufferHits++; cash -= BUFFER_FINE; events.push({ type: 'buffer', fine: BUFFER_FINE }); }
        s = endS; v = 0; a = 0;
      }

      /* --- limits and overspeed --- */
      // Rail: a limit change counts for the whole train (an increase applies once the rear has passed the board). Tram (Ian): at the NOSE for decreases AND increases:
      // the limit is the one in force at the front of the tram, and the HUD's next limit / distance (below) is measured from the same point.
      const noseRule = train.kind === 'tram' || track.kind === 'tram';
      const limitKmh = Math.min(noseRule ? limitAt(limits, s, train.maxKmh || 100) : effectiveLimit(limits, s - len, s, train.maxKmh || 100), train.maxKmh || 999);
      const nextLimit = nextLimitAhead(limits, s, limitAt(limits, s, train.maxKmh || 100));
      const vKmh = v * KMH, over = vKmh - (limitKmh + OVERSPEED_TOL_KMH);
      if (over > 0 && !spadActive && !train.scout && dir > 0) {   // scout (arcade test mode, tram): no overspeed fines
        const fine = (OVERSPEED_FINE_BASE + OVERSPEED_FINE_PER_KMH * over) * dt;
        totals.overspeedSec += dt; totals.overspeedFine += fine; cash -= fine;
        if (!overspeedWasOn) events.push({ type: 'overspeed', limitKmh, kmh: vKmh });
        overspeedWasOn = true;
      } else if (over <= -2) overspeedWasOn = false;

      /* --- signals --- */
      let nextSignal = null;
      for (const sg of signals) {
        const dist = sg.s - s;
        if (sg.hold && !sg.cleared && dist < SIGNAL_REVEAL_M && dist > -5 && sg.revealedAt < 0) { sg.revealedAt = t; events.push({ type: 'signalHeld', reason: sg.reason || 'traffic', signalIndex: sg.index }); }
        if (sg.hold && !sg.cleared && sg.revealedAt >= 0 && t - sg.revealedAt >= sg.clearAfter) sg.cleared = true;
        if (!sg.passed && s > sg.s) {
          sg.passed = true;
          if (isRed(sg) && !spadActive && train.scout) events.push({ type: 'spadIgnored', signalIndex: sg.index });   // test mode: no SPAD
          else if (isRed(sg) && !spadActive) {
            spadActive = true; spadStill = 0; spadSignal = sg.index; totals.spads++; cash -= SPAD_FINE;
            events.push({ type: 'spad', signalIndex: sg.index, fine: SPAD_FINE });
          }
        }
        if (!nextSignal && sg.s > s - 1 && !sg.passed) nextSignal = sg;
      }
      if (spadActive) {
        if (v < HOLD_V) { spadStill += dt; if (spadStill >= SPAD_RESET_S) { spadActive = false; const sg = signals[spadSignal]; if (sg) sg.cleared = true; spadSignal = -1; events.push({ type: 'spadCleared' }); } }
        else spadStill = 0;
      }
      const signalAspect = nextSignal ? aspectOf(nextSignal, s) : 'green';
      const nextSignalDistance = nextSignal ? nextSignal.s - s : Infinity;

      /* --- comfort --- */
      harshCooldown = Math.max(0, harshCooldown - dt);
      if (!ebNow && !spadActive && brakeDecel > brakeMax * HARSH_FRACTION && v > HARSH_MIN_V && harshCooldown === 0) {
        harshCooldown = HARSH_COOLDOWN; totals.harsh++; cash -= HARSH_FINE; events.push({ type: 'harsh', fine: HARSH_FINE });
      }
      if (ebNow && !ebWas && !spadActive && v > 1) { totals.ebs++; cash -= EB_FINE; events.push({ type: 'emergency' }); }
      ebWas = ebNow;

      /* --- station logic --- */
      const ni = nextStationIndex();
      const stNext = stations[ni];
      for (let i = 0; i < stations.length; i++) {
        const vis = visits[i], st = stations[i];
        if (isPass(i)) continue;
        if (!vis.arrived && !vis.skipped && v < 0.3 && s >= st.s - STOP_ZONE_BEHIND && s <= st.s + STOP_ZONE_AHEAD + (st.platformEnd ? Math.max(0, st.platformEnd - st.s) : 0)) {
          vis.arrived = true; vis.arriveT = t; events.push({ type: 'arrived', stationIndex: i, errorM: s - st.s });
        }
        if (doorPhase !== 'closed' && vis.leaveT !== undefined) vis.leaveT = undefined;   // the doors opened again: judged anew after they close
        if (vis.leaveT === undefined && vis.opened && !vis.departed && doorPhase === 'closed' && wantsMove) vis.leaveT = t;   // first power notch after the doors closed: that is when "early" is judged
        if (!vis.departed && !vis.skipped && vis.opened && doorPhase === 'closed' && s - st.s > 3 && v > 0.5 && i < lastIndex) {
          vis.departed = true; vis.depDelay = Math.round(t - timetable.stops[i].dep);
          if ((vis.leaveT ?? t) < timetable.stops[i].dep - EARLY_OK_S) { totals.early++; cash -= EARLY_FINE; events.push({ type: 'earlyDeparture', stationIndex: i, fine: EARLY_FINE }); }
          const delay = vis.depDelay;
          if (delay <= ON_TIME_S) cash += ON_TIME_BONUS; else cash -= Math.min(60, ((delay - ON_TIME_S) / 60) * LATE_FINE_PER_MIN);
          events.push({ type: 'departed', stationIndex: i, delaySec: delay });
        }
        if (!vis.opened && !vis.skipped && s > st.s + MISSED_AFTER_M && i < lastIndex) {
          vis.skipped = true; totals.missed++; cash -= OVERRUN_FINE * 2;
          events.push({ type: 'missedStop', stationIndex: i, fine: OVERRUN_FINE * 2 });
        }
      }
      if (!finished && lastIndex >= 0 && visits[lastIndex].arrived && v === 0 && doorPhase === 'open') {
        finished = true; events.push({ type: 'terminus', stationIndex: lastIndex });
      }

      const delaySec = Math.round(expectedDelay(s, ni));
      lastDelay = delaySec;
      const vi = visits[ni];
      const ready = !!(vi && vi.opened && doorPhase === 'closed' && !vi.departed && ni < lastIndex);
      const hi = ready ? nextStopAfter(ni) : ni;
      /* --- heads-up events: restriction ahead, crowded platform ahead --- */
      (plan.tsr || []).forEach((r, k) => {
        if (!tsrWarned.has(k) && s < r.s0 && r.s0 - s < TSR_WARN_M) { tsrWarned.add(k); events.push({ type: 'tsrAhead', kmh: r.kmh, distance: r.s0 - s }); }
      });
      crowdAt.forEach((c) => {
        if (!crowdWarned.has(c.station) && ni === c.station && !visits[ni].opened && stNext && stNext.s - s < CROWD_WARN_M) { crowdWarned.add(c.station); events.push({ type: 'crowdAhead', stationIndex: c.station, reason: c.reason }); }
      });
      const guide = brakingGuide(ni, nextSignal);
      const platformStopped = v < 0.3 ? platformIdx : -1;
      const stoppedAtMarkerError = platformStopped >= 0 || (stNext && Math.abs(s - stNext.s) < 120) ? (stNext ? s - stNext.s : 0) : 0;
      return {
        s, v, a, t, distance, lever, tractionFrac, brakeDecel, brakePct: clamp(brakeDecel / ebMax, 0, 1),
        powerKw: Math.round(tractionN * v / 1000), grade, mass, doorPhase, doorsOpen01, doorSide, doorsReleased, doorsLocked,
        atStationIndex: platformStopped, platformIndex: platformIdx, stoppedAtMarkerError,
        nextStationIndex: ni, distanceToStop: stNext ? stNext.s - s : 0, nextStation: stNext || null,
        readyToDepart: ready, headingIndex: hi, headingStation: stations[hi] || null, distanceToHeading: stations[hi] ? stations[hi].s - s : 0,
        signalAspect, nextSignalDistance, nextSignalIndex: nextSignal ? nextSignal.index : -1, limitKmh,
        nextLimit: nextLimit ? { ...nextLimit, distance: nextLimit.s - s } : null,
        delaySec, clockSec: timetable.clockStart + t, events, score: Math.round(cash), cash, spadActive, finished,
        scheduledDep: stNext ? timetable.stops[ni].dep : 0, departureWaitSec: stNext ? Math.max(0, timetable.stops[ni].dep - t) : 0,
        departFreeSec: stNext ? Math.max(0, timetable.stops[ni].dep - DEPART_FREE_BEFORE_S - t) : 0,
        overspeed: over > 0, totals: { ...totals },
        reverse: dir < 0, backedM, parkingBrake: parking, parkingAuto, spadHoldSec: spadActive ? Math.max(0, SPAD_RESET_S - spadStill) : 0, heldDoorsSec: Math.max(0, heldUntil - t),
        guide, pattern: plan.pattern || 'RB', passIndices: [...passSet],
      };
    }

    /* Braking guide: what B4 needs from here vs. the distance left to the strictest target (stop marker, lower limit, red signal). */
    function brakingGuide(ni, nextSignal) {
      const none = { state: 'none', kind: '', distance: 0, needed: 0, targetKmh: 0 };
      if (v < GUIDE_MIN_V || finished) return none;
      const dB4 = brakeMax * GUIDE_NOTCH / BRAKE_NOTCHES;
      const targets = [];
      const stSt = stations[ni];
      if (stSt && !visits[ni].opened && stSt.s - s > -5) targets.push({ kind: 'stop', d: stSt.s - s, vt: 0 });
      const lower = limits.find((l) => l.s > s && l.kmh / KMH < v - 0.4);
      if (lower) targets.push({ kind: 'limit', d: lower.s - s, vt: lower.kmh / KMH });
      if (nextSignal && isRed(nextSignal) && nextSignal.s - s < GUIDE_SIGNAL_M) targets.push({ kind: 'signal', d: nextSignal.s - s - GUIDE_SIGNAL_MARGIN_M, vt: 0 });
      let best = none, bestRank = -1;
      targets.forEach((tg) => {
        const vv = v * v - tg.vt * tg.vt;
        if (vv <= 0) return;
        const needed = vv / (2 * dB4) + v * GUIDE_LAG_S;
        if (tg.d > needed * 1.15 + 8 + v) return;
        const req = vv / (2 * Math.max(1, tg.d - v * GUIDE_LAG_S));
        const state = brakeDecel >= req * 0.97 ? 'ok' : req > dB4 * 1.12 ? 'late' : 'brake';
        const rank = (state === 'late' ? 3 : state === 'brake' ? 2 : 1) * 1e5 - tg.d;
        if (rank > bestRank) { bestRank = rank; best = { state, kind: tg.kind, distance: tg.d, needed, targetKmh: Math.round(tg.vt * KMH) }; }
      });
      return best;
    }

    function classify(err) {
      const e = Math.abs(err);
      if (err > OVERRUN_M) return 'overrun';
      if (e <= PERFECT_M) return 'perfect';
      if (e <= OK_M) return 'ok';
      if (e <= OVERRUN_M) return 'fair';
      return 'short';
    }
    function unrateStop(vis) {
      const r = vis.rating;
      if (r === 'perfect') { totals.perfect--; cash -= PERFECT_BONUS; }
      else if (r === 'ok') { totals.ok--; cash -= OK_BONUS; }
      else if (r === 'fair') { totals.fair--; cash -= FAIR_BONUS; }
      else if (r === 'overrun') { totals.overruns--; cash += OVERRUN_FINE; }
      else if (r === 'short') { totals.shorts--; cash += SHORT_FINE; }
    }
    function applyStopResult(i, vis, events) {
      const r = vis.rating;
      if (r === 'perfect') { totals.perfect++; cash += PERFECT_BONUS; }
      else if (r === 'ok') { totals.ok++; cash += OK_BONUS; }
      else if (r === 'fair') { totals.fair++; cash += FAIR_BONUS; }
      else if (r === 'overrun') { totals.overruns++; cash -= OVERRUN_FINE; }
      else if (r === 'short') { totals.shorts++; cash -= SHORT_FINE; }
      events.push({ type: 'stopRated', stationIndex: i, errorM: vis.errorM, rating: r });
    }

    function recordExchange(index, boarded, alighted) {
      if (visits[index]) { visits[index].boarded = boarded; visits[index].alighted = alighted; }
    }

    function summary() {
      const stops = stations.map((st, i) => ({ index: i, name: st.name, errorM: visits[i].errorM, rating: visits[i].rating || (visits[i].skipped ? 'missed' : isPass(i) ? 'pass' : ''), arrDelaySec: visits[i].arrDelay, depDelaySec: visits[i].depDelay, boarded: visits[i].boarded, alighted: visits[i].alighted, visited: visits[i].opened }));
      const visited = stops.filter(x => x.visited);
      const lateStops = visited.filter(x => x.arrDelaySec > ON_TIME_S).length;
      return {
        durationSec: t, distanceM: distance, distanceKm: distance / 1000, stops, stopCount: stations.length, visitedCount: visited.length,
        perfectStops: totals.perfect, okStops: totals.ok, fairStops: totals.fair, overruns: totals.overruns, shortStops: totals.shorts, missedStops: totals.missed,
        finalDelaySec: lastDelay, arrivalDelaySec: visits[lastIndex] ? visits[lastIndex].arrDelay : 0,
        punctualStops: visited.length - lateStops, lateStops, overspeedSec: totals.overspeedSec, overspeedFine: totals.overspeedFine,
        spads: totals.spads, harshEvents: totals.harsh, emergencyBrakes: totals.ebs, earlyDepartures: totals.early, bufferHits: totals.bufferHits,
        pattern: plan.pattern || 'RB', passCount: passSet.size, simCash: cash, completed: finished,
      };
    }

    function placeBeforeStation(index, metresBefore = 60, speedMs = 3) {
      const st = stations[index]; if (!st) return;
      s = Math.max(0, st.s - metresBefore); v = speedMs; a = 0; tractionFrac = 0; brakeDecel = 0; lever = 0;
      doorPhase = 'closed'; doorsOpen01 = 0; doorsReleased = false;
      for (let i = 0; i < index; i++) { visits[i].arrived = visits[i].opened = visits[i].departed = true; }
      for (const sg of signals) { if (sg.s < s) sg.passed = true; }
      t = Math.max(t, index > 0 ? timetable.stops[index].arr - 10 : 0);
    }
    function setSpeed(ms) { v = Math.max(0, ms); }
    function setGradeOverride(g) { gradeOverride = Number.isFinite(g) ? g : null; }
    /* Test helper: makes the next signal ahead red for good and puts the train in front of it. */
    function forceRedAhead(metresBefore = 200, speedMs = 15) {
      const sg = signals.find((x) => x.s > s + 50);
      if (!sg) return false;
      sg.hold = true; sg.cleared = false; sg.clearAfter = 1e9; sg.revealedAt = -1;
      s = Math.max(0, sg.s - metresBefore); v = speedMs;
      for (const o of signals) if (o.s < s) o.passed = true;
      return true;
    }
    function place(newS, newV = 0) {
      s = clamp(newS, 0, track.length); v = Math.max(0, newV); a = 0; tractionFrac = 0; brakeDecel = 0;
      for (const sg of signals) if (sg.s < s - 5) sg.passed = true;
    }

    /* ---- resume support: a compact, JSON-safe copy of everything the rules need to carry on, and its inverse ----
       restore() brings the train back standing still at the saved position: speed 0, lever 0, doors closed, parking brake on (auto: the first
       power notch releases it). A red-signal stop is cleared. Nothing is ever credited again: cash, totals and every stop's record come back exactly. */
    const r1 = (x) => Math.round(x * 10) / 10, r2 = (x) => Math.round(x * 100) / 100;
    function snapshot() {
      const holds = signals.filter(sg => sg.hold).map(sg => [sg.index, r1(sg.clearAfter), r1(sg.revealedAt), (sg.cleared || (spadActive && sg.index === spadSignal)) ? 1 : 0, sg.reason || '']);
      return {
        s: r2(s), t: r2(t), distance: Math.round(distance), dir, backedM: r1(backedM), cash: r2(cash), lastDelay, finished,
        totals: { ...totals, overspeedSec: r2(totals.overspeedSec), overspeedFine: r2(totals.overspeedFine) },
        visits: visits.map(x => [x.arrived ? 1 : 0, x.departed ? 1 : 0, x.skipped ? 1 : 0, x.opened ? 1 : 0, r1(x.arriveT), r2(x.errorM), x.rating, x.arrDelay, x.depDelay, x.boarded, x.alighted]),
        passedN: signals.filter(sg => sg.passed).length, holds,
        heldFired: [...heldFired], tsrWarned: [...tsrWarned], crowdWarned: [...crowdWarned],
      };
    }
    const RATINGS = ['', 'perfect', 'ok', 'fair', 'overrun', 'short'];
    const fin = (x) => typeof x === 'number' && Number.isFinite(x);
    function restore(sn, bounds = {}) {
      if (!sn || typeof sn !== 'object' || !fin(sn.s) || !fin(sn.t) || sn.s < 0 || sn.s > track.length + 1) return false;
      if (!Array.isArray(sn.visits) || sn.visits.length !== stations.length) return false;
      const maxCash = bounds.maxCash ?? (100 * stations.length + 200), minCash = bounds.minCash ?? -5000;
      const num = (x, lo, hi, d = 0) => (fin(x) ? clamp(x, lo, hi) : d);
      const int = (x, hi) => Math.round(num(x, 0, hi));
      const rows = [];
      for (const row of sn.visits) {
        if (!Array.isArray(row) || row.length < 11 || !RATINGS.includes(row[6])) return false;
        rows.push(row);
      }
      s = clamp(sn.s, 0, track.length); v = 0; a = 0; t = clamp(sn.t, 0, bounds.maxT ?? 4 * 3600); distance = num(sn.distance, 0, 1e7);
      dir = sn.dir === -1 ? -1 : 1; backedM = num(sn.backedM, 0, 1e5);
      cash = num(sn.cash, minCash, maxCash); lastDelay = num(sn.lastDelay, -7200, 7200);
      const tt = sn.totals && typeof sn.totals === 'object' ? sn.totals : {};
      Object.keys(totals).forEach((k) => { totals[k] = k === 'overspeedSec' || k === 'overspeedFine' ? num(tt[k], 0, 1e5) : int(tt[k], 1e4); });
      rows.forEach((r, i) => {
        const x = visits[i];
        x.arrived = !!r[0]; x.departed = !!r[1]; x.skipped = !!r[2]; x.opened = !!r[3];
        x.arriveT = num(r[4], 0, 1e5); x.errorM = num(r[5], -3000, 3000); x.rating = r[6];
        x.arrDelay = Math.round(num(r[7], -7200, 7200)); x.depDelay = Math.round(num(r[8], -7200, 7200)); x.boarded = int(r[9], 1e4); x.alighted = int(r[10], 1e4);
      });
      signals.forEach((sg, i) => { sg.passed = i < (sn.passedN | 0); sg.hold = false; sg.cleared = false; sg.revealedAt = -1; sg.reason = undefined; });
      (Array.isArray(sn.holds) ? sn.holds : []).forEach((h) => {
        const sg = Array.isArray(h) && signals[h[0] | 0];
        if (!sg) return;
        sg.hold = true; sg.clearAfter = num(h[1], 0, 1e4, 20); sg.revealedAt = fin(h[2]) ? h[2] : -1; sg.cleared = !!h[3]; sg.reason = h[4] || undefined;
      });
      heldFired.clear(); (Array.isArray(sn.heldFired) ? sn.heldFired : []).forEach(x => fin(x) && heldFired.add(x));
      tsrWarned.clear(); (Array.isArray(sn.tsrWarned) ? sn.tsrWarned : []).forEach(x => fin(x) && tsrWarned.add(x));
      crowdWarned.clear(); (Array.isArray(sn.crowdWarned) ? sn.crowdWarned : []).forEach(x => fin(x) && crowdWarned.add(x));
      finished = !!sn.finished;
      // standing still, doors closed, parking brake on; no red-signal stop, no pending door hold
      lever = 0; tractionFrac = 0; brakeDecel = 0; doorPhase = 'closed'; doorTimer = 0; doorsOpen01 = 0; doorsReleased = false; doorSide = null; doorStation = -1;
      parking = true; parkingAuto = true; heldUntil = -1; parkHintAt = -99; spadActive = false; spadStill = 0; spadSignal = -1;
      harshCooldown = 0; overspeedWasOn = false; ebWas = false; reverseBlockedNow = false;
      return true;
    }

    return Object.freeze({
      step, summary, recordExchange, snapshot, restore, seed, placeBeforeStation, setSpeed, setGradeOverride, place, forceRedAhead, timetable, stations, length: len, plan, isPass,
      signalAspects: () => signals.map(sg => ({ index: sg.srcIndex, s: sg.s, aspect: aspectOf(sg, s), hold: sg.hold })),
      get signals() { return signals.map(sg => ({ index: sg.index, s: sg.s, hold: sg.hold, cleared: sg.cleared, passed: sg.passed })); },
      get now() { return { s, v, t }; },
    });
  }

  TS.sim = Object.freeze({
    create, buildTimetable, timetableFrom, planService, LEVER_MIN, LEVER_MAX, LEVER_EB,
    leverLabel(n) { return n === 0 ? '0' : n > 0 ? 'P' + n : n <= LEVER_EB ? 'EB' : 'B' + (-n); },
    exchangeSeconds, dwellFor, expectedExchange, exchangeDoors, paxModel: Object.freeze({ BOARD_BASE: PAX_BOARD_BASE, ALIGHT_RANGE: PAX_ALIGHT_RANGE, SIZE_ALIGHT: PAX_SIZE_ALIGHT, boardScale: paxBoardScale }),
    constants: Object.freeze({ EARLY_OK_S, DEPART_FREE_BEFORE_S, PERFECT_M, OK_M, OVERRUN_M, ON_TIME_S, OVERSPEED_TOL_KMH, DOOR_MAX_SPEED, SPAD_FINE }),
  });
})();
