// Small airport events, one at a time: data-driven, seeded, never blocking a day.
// Weather may decide which variant appears, never its timing or reward (DESIGN 2.4).
import { xOf } from "./flight.js";
import { nextDecision } from "./plane.js";
import { DAY_SECONDS } from "./schedule.js";
import { TYPES } from "./types.js";

const EVERY = [0, 155, 115, 100, 90, 80, 72];              // average seconds between regular events, by tier
const PER_DAY = 6;                                          // events in one day, at most
const QUIET_MIN = 20, QUIET_MAX = 23;                       // nothing for this long: a small optional event
const PLACE_POS = { terrace: [720, -565], terminal: [745, -555], apron: [640, -535] };

/** Data-driven event catalog. Choice 0 is the default for one-tap; weather-swapped pairs share identical limit, work, effect and reward. */
export const EVENTS = Object.freeze([
  { id: "latePax", place: "plane", limit: 24, work: 3, optional: false, effect: "holdPush", weathers: ["sun", "clouds", "rain", "fog", "storm"], swap: "deice",
    choices: [{ id: "wait", points: 30, money: 120, happy: 0.04 }, { id: "depart", work: 1, points: 15, money: 60, happy: -0.02 }] },
  { id: "deice", place: "plane", limit: 24, work: 3, optional: false, effect: "holdPush", weathers: ["snow"], swap: "latePax",
    choices: [{ id: "deice", points: 30, money: 120, happy: 0.04 }, { id: "fastDeice", work: 1, points: 15, money: 60, happy: -0.02 }] },
  { id: "bird", place: "runway", limit: 22, work: 2.5, optional: false, effect: "blockRunway", weathers: null,
    choices: [{ id: "shoo", points: 35, money: 100, happy: 0.02 }, { id: "horn", work: 0.5, points: 15, money: 0, happy: -0.03 }] },
  { id: "bagCart", place: "plane", limit: 24, work: 3, optional: false, effect: "pauseBags", weathers: null,
    choices: [{ id: "collect", points: 30, money: 100, happy: 0.02 }, { id: "helper", work: 0.5, points: 15, money: -80, happy: 0.04 }] },
  { id: "vip", place: "plane", limit: 26, work: 2.5, optional: true, effect: "moodBoost", weathers: null,
    choices: [{ id: "escort", points: 35, money: 160, happy: 0.05 }, { id: "wave", work: 1, points: 20, money: 80, happy: 0.02 }] },
  { id: "sportsTeam", place: "plane", limit: 26, work: 2.5, optional: true, effect: "fastTurn", weathers: null,
    choices: [{ id: "greet", points: 30, money: 130, happy: 0.05, speedBoost: 6 }, { id: "fastGate", work: 1, points: 20, money: 70, happy: 0.02, speedBoost: 10 }] },
  { id: "medPriority", place: "plane", limit: 24, work: 2.5, optional: true, effect: "priority", weathers: null,
    choices: [{ id: "priority", points: 40, money: 150, happy: 0.06, speedBoost: 8 }, { id: "standard", work: 1, points: 20, money: 75, happy: 0.02 }] },
  { id: "schoolTerrace", place: "terrace", limit: 26, work: 2.5, optional: true, effect: "moodBoost", weathers: ["sun", "clouds"], swap: "teddyBear",
    choices: [{ id: "wave", points: 25, money: 80, happy: 0.04 }, { id: "tour", work: 6, points: 40, money: 220, happy: 0.02 }] },
  { id: "teddyBear", place: "terminal", limit: 26, work: 2.5, optional: true, effect: "moodBoost", weathers: null,
    choices: [{ id: "return", points: 25, money: 80, happy: 0.04 }, { id: "visit", work: 6, points: 40, money: 220, happy: 0.02 }] },
  { id: "bagJam", place: "apron", limit: 25, work: 2.5, optional: true, effect: "bonus", weathers: null,
    choices: [{ id: "clear", points: 25, money: 100, happy: 0.02 }, { id: "technician", work: 0.5, points: 15, money: -120, happy: 0.04 }] },
].map(def => Object.freeze({ ...def, reward: Object.freeze({ points: def.choices[0].points, money: def.choices[0].money, happy: def.choices[0].happy }) })));

export const EVENT_BY_ID = Object.freeze(Object.fromEntries(EVENTS.map(def => [def.id, def])));

/** Picks the weather-matching variant of a slot without changing timing, reward or RNG draws. */
export function resolveWeather(id, weather) {
  const def = EVENT_BY_ID[id];
  if (!def || !def.weathers || def.weathers.includes(weather)) return def;
  return def.swap ? EVENT_BY_ID[def.swap] : def;
}

const TWIN = { latePax: "deice", deice: "latePax", schoolTerrace: "teddyBear", teddyBear: "schoolTerrace" };
const TEAM_SEATS = 30;        // a sports team does not fly in the rescue helicopter
const landUrgent = c => c.want === "land" && (c.toGo / Math.max(60, c.v)) < 14;

/** `gentle`: the hand-written days get two small things at most, none that holds a plane or the runway. */
export function createEvents(S, { weather = "sun", quiet = false, gentle = false } = {}) {
  const list = S.state.events, used = new Set(), most = gentle ? 2 : PER_DAY;      // never the same kind twice in a day
  let next = quiet ? Infinity : S.rng.range(55, 95), nextId = 1, quietWait = quiet ? Infinity : S.rng.range(QUIET_MIN, QUIET_MAX);

  function begin(rawId, c, x, z) {
    const def = resolveWeather(rawId, weather);
    const choiceIds = def.choices.map(ch => ch.id);
    const event = {
      id: nextId++, kind: def.id, place: def.place, plane: c?.id ?? null, x, z,
      left: def.limit, total: def.limit, solving: false, optional: def.optional,
      effect: def.effect, choices: choiceIds, reward: def.reward,
      options: def.choices.map(ch => ({ id: ch.id, seconds: ch.work ?? def.work, money: ch.money, happy: ch.happy, points: ch.points })),
    };
    S.score.chance();
    Object.defineProperty(event, "c", { value: c, enumerable: false });
    Object.defineProperty(event, "def", { value: def, enumerable: false });
    list.push(event);
    used.add(def.id);
    used.add(TWIN[def.id] ?? def.id);      // both halves of a weather pair, so that weather never changes what else may come
    if (c) { c.event = event; }
    else if (def.effect === "blockRunway") S.runway.blocked = true;
    S.emit("eventStart", c, { kind: def.id, place: def.place, event: event.id, x, z, optional: def.optional, choices: choiceIds });
  }

  function end(event, solved) {
    const idx = list.indexOf(event);
    if (idx >= 0) list.splice(idx, 1);
    const { c, def } = event;
    if (c) c.event = null;
    else if (def.effect === "blockRunway") S.runway.blocked = false;
    S.emit("eventEnd", c, { kind: event.kind, place: event.place, event: event.id, solved, choice: event.choiceId ?? null, x: event.x, z: event.z });
  }

  function applyEffect(event, ch) {
    const { c } = event;
    if (!c || !ch.speedBoost || !c.job) return;
    if (c.job.people) c.job.moved = Math.min(c.job.people, c.job.moved + ch.speedBoost);
    for (const task of c.job.tasks) if (task.state === "work" && task.left > 0) task.left = Math.max(0, task.left - ch.speedBoost * 0.5);
  }

  function findChoice(def, choice) {
    if (choice === undefined || choice === null) return def.choices[0];
    if (typeof choice === "number" && Number.isInteger(choice)) return def.choices[choice] ?? null;
    if (typeof choice === "string") return def.choices.find(ch => ch.id === choice) ?? null;
    return null;
  }

  /** Regular event draw: same RNG draws regardless of weather. */
  function tryRegular() {
    const roll = S.rng.next(), pick = S.rng.next();
    if (list.length || S.t > DAY_SECONDS - 40) return false;
    if (gentle) return tryOptional(1, pick);
    const has = id => used.has(id);
    if (roll < 0.16 && !has("bird")) {
      if (S.runway.busyBy !== null || nextDecision(S) < 24) return false;
      begin("bird", null, xOf(S.dir, 900 + 500 * pick), pick * 20 - 10);
      return true;
    }
    if (roll < 0.36 && !has("latePax")) {
      const fits = S.planes.filter(c => !c.event && !c.pushAsked && c.row.depAt !== null && TYPES[c.type].pax > 0
        && (c.phase === "ready" || (c.phase === "parked" && c.job && c.pub.service.pax > 0.65)));
      if (!fits.length) return false;
      const c = fits[Math.floor(pick * fits.length)];
      begin("latePax", c, c.x, c.z);
      return true;
    }
    if (roll < 0.52 && !has("bagCart")) {
      const fits = S.planes.filter(c => !c.event && !c.pushAsked && c.row.depAt !== null && c.job && c.pub.service.bags > 0.1 && c.pub.service.bags < 0.7);
      if (!fits.length) return false;
      const c = fits[Math.floor(pick * fits.length)];
      begin("bagCart", c, c.x, c.z);
      return true;
    }
    return tryOptional(Math.max(0, roll - 0.52) / 0.48, pick);
  }

  /** Small optional event (plane-based or standalone at terminal/terrace/apron) that adds life and fills quiet stretches. */
  function tryOptional(roll = S.rng.next(), pick = S.rng.next()) {
    if (list.length || !S.planes.some(c => !c.climbing && !c.gone && !c.done)) return false;
    if (S.planes.some(landUrgent)) return false;
    const parked = S.planes.filter(c => !c.event && !c.want && !c.pushAsked && c.row.depAt !== null && c.phase === "parked" && c.job);
    const paxParked = parked.filter(c => TYPES[c.type].pax > 0), teamParked = paxParked.filter(c => TYPES[c.type].pax >= TEAM_SEATS);
    const kind = roll < 0.2 && paxParked.length ? "vip" : roll < 0.38 && teamParked.length ? "sportsTeam" : "medPriority";
    if (roll < 0.55 && parked.length && !used.has(kind)) {
      const pool = kind === "medPriority" ? parked : kind === "sportsTeam" ? teamParked : paxParked;
      const c = pool[Math.floor(pick * pool.length)];
      begin(kind, c, c.x, c.z);
      return true;
    }
    const standalones = ["schoolTerrace", "teddyBear", "bagJam"].filter(id => !used.has(id));
    if (!standalones.length) return false;
    const def = resolveWeather(standalones[Math.floor(pick * standalones.length)], weather);
    const [bx, bz] = PLACE_POS[def.place];
    begin(def.id, null, bx + (pick - 0.5) * 14, bz + (roll - 0.5) * 8);
    return true;
  }

  return {
    fix(id, choice) {
      const event = list.find(e => e.id === id);
      if (!event || event.solving) return false;
      const ch = findChoice(event.def, choice);
      if (!ch) return false;
      event.choiceId = ch.id;
      applyEffect(event, ch);
      S.score.solved(event.c, event.left / event.total, ch);
      event.solving = true;
      event.left = Math.min(event.left, ch.work ?? event.def.work);
      return true;
    },
    step(dt) {
      for (let i = list.length - 1; i >= 0; i--) {
        const event = list[i];
        event.left -= dt;
        if (event.left > 0) continue;
        if (!event.solving) S.score.missedEvent(event.c, event.optional);
        end(event, event.solving);
      }
      if (quiet || S.step % 30 || nextId > most) return;
      if (S.t >= next && tryRegular()) {
        next = S.t + EVERY[S.kit.tier] * S.kit.events * S.rng.range(0.75, 1.25);
        return;
      }
      if (S.t - (S.offeredAt ?? 0) >= quietWait && nextId <= 2 + S.t / 100 && tryOptional()) {
        quietWait = S.rng.range(QUIET_MIN, QUIET_MAX);
      }
    },
  };
}
