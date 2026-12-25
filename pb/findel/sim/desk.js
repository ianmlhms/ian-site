// The tower desk: what has only one sensible answer the airport does by itself. The player (or hired staff) is asked
// only for a real choice: who gets the runway, a near or a far stand, who gets the one vehicle first.
import * as P from "./plane.js";
import { FEE } from "./score.js";
import { FLY_TO } from "./hands.js";
import { DECIDE_AT } from "./flight.js";
import { STEP } from "./track.js";

const ASK_TIME = 12;                          // seconds, twice that while it is being explained
const STAFF_DELAY = [Infinity, 6, 3.5, 2];
const HELPER = { runway: "tower", stand: "apron", vehicle: "dispatch" };
const FROM_DAY = { runway: 1, vehicle: 3, stand: 4 };
const LESSON = { runway: "runwayOrder", stand: "standNear", vehicle: "vehicle" };
const CLEAR_AT = 5600;
const CHOOSE_FROM = 32, LAND_FIRST = 16;      // seconds before the decision point: in between, both orders work
const FLY_FROM = 6500, FLY_SECONDS = 13;    // a landing is offered far enough out to be taken in peace
const MARSHAL_FROM = 150, MARSHAL_STOP = 35;  // metres before the stand
const BIG_SOON = 90, BIG_FACTOR = 1.4;

export function createDesk(S) {
  const inAir = c => c.phase === "approach" || c.phase === "final";
  const secondsLeft = c => (c.toGo - DECIDE_AT) / Math.max(60, c.v);
  const mayAsk = kind => S.mode === "week" || S.day >= FROM_DAY[kind];
  const find = id => S.planes.find(c => c.id === id);
  const atHold = c => c.phase === "taxiOut" && c.s > c.holdPose * STEP - 25;

  function ask(c, kind, want, against = null, vehicle = null, limit = Infinity) {
    const lesson = S.hands.teach(LESSON[kind], c.id);
    if (against === null || !find(against)?.ask) S.score.chance();    // two planes, one question
    c.ask = { kind, against, vehicle };
    S.beat = S.t;
    c.want = want; c.askedAt = S.t;
    c.askSpan = Math.max(1, Math.min(limit, ASK_TIME * (lesson ? 2 : 1) * S.kit.patience));
    c.askUntil = S.t + c.askSpan;
  }
  function close(c) {
    if (!c?.ask) return;
    S.hands.learnt(LESSON[c.ask.kind]);
    c.ask = null; c.want = null;
  }

  // ---- the three choices ----
  function landFirst(a) {
    const d = a.ask?.against != null ? find(a.ask.against) : null;
    close(a); close(d);
    if (d && S.hands.cur?.c === d) S.hands.drop();
    P.clearToLand(S, a);
  }
  function goFirst(d, byHand = false) {
    const a = d.ask?.against != null ? find(d.ask.against) : null;
    close(d);
    d.go = true;
    if (a) { close(a); P.clearToLand(S, a); }
    if (byHand) return;
    if (S.hands.cur?.c === d) S.hands.drop();
    // The first time, the airport still offers the take-off: nobody should miss learning it because they chose.
    if (!S.hands.knows("takeoff") && S.hands.due("takeoff") && P.canGo(S, d) && (!a || secondsLeft(a) >= 8)) S.hands.offer(d, "takeoff");
    else if (P.canGo(S, d)) P.lineUp(S, d);
  }
  function takeStand(c, id) {
    close(c);
    P.assignStand(S, c, id);
  }
  function serveFirst(c) {
    const { vehicle, against } = c.ask, other = find(against);
    close(c); close(other);
    if (vehicle === "tug") {
      S.service.callTug(c);
      if (other) other.tugLater = true;
    } else S.service.prefer(c, vehicle);
  }

  /** What the player's tap does. */
  function answer(c) {
    const { kind } = c.ask;
    if (kind === "stand") { const [best] = P.standOptions(S, c); if (!best) return false; takeStand(c, best); }
    else if (kind === "vehicle") serveFirst(c);
    else if (c.want === "land") landFirst(c);
    else goFirst(c);
    return true;
  }
  /** Hired staff choose well: whoever leaves earlier first, the near stand stays free for the big one. */
  function staffAnswer(c) {
    const { kind, against } = c.ask, other = find(against);
    S.score.assisted();
    if (kind === "stand") {
      const options = P.standOptions(S, c);
      takeStand(c, options.find(id => !P.isNear(id)) ?? options[0]);
    } else if (kind === "vehicle") serveFirst(other && (other.row.depAt ?? Infinity) < (c.row.depAt ?? Infinity) ? other : c);
    else {
      const a = c.want === "land" ? c : other, d = c.want === "land" ? other : c;
      if (a && d && secondsLeft(a) > (LAND_FIRST + CHOOSE_FROM) / 2) goFirst(d); else if (a) landFirst(a); else goFirst(d);
    }
  }
  /** Nobody said anything: the plain answer, no penalty. */
  function byItself(c) {
    const { kind, against } = c.ask, other = find(against);
    S.score.defaulted();
    if (kind === "stand") { const [best] = P.standOptions(S, c); if (best) takeStand(c, best); else close(c); }
    else if (kind === "vehicle") serveFirst(other && c.id > other.id ? other : c);
    else if (c.want === "land") landFirst(c);
    else if (other && inAir(other)) landFirst(other);
    else close(c);
  }

  // ---- per plane ----
  const bigSoon = c => {
    const worth = FEE[c.type] * BIG_FACTOR;
    for (const row of S.rows) {
      if (row.arrAt === null || row === c.row || FEE[row.type] < worth || row.type === "freighter" || row.type === "jumbo") continue;
      const p = row.plane ? find(row.plane) : null;
      if (row.plane ? p && !p.stand && (inAir(p) || p.phase === "landing") : row.arrAt - S.t < BIG_SOON) return { id: p?.id ?? null };
    }
    return null;
  };
  function stand(c) {
    if (c.stand || c.ask?.kind === "stand") return;
    if (c.ask) return;                        // one question at a time
    const options = P.standOptions(S, c);
    if (!options.length) return;
    if (mayAsk("stand") && !c.standAsked) {
      let near = 0, far = 0;
      for (const id of options) if (P.isNear(id)) near++; else far++;
      const big = near === 1 && far ? bigSoon(c) : null;
      if (big) { c.standAsked = true; ask(c, "stand", "stand", big.id); return; }
    }
    P.assignStand(S, c, options.includes(c.row.prefer) ? c.row.prefer : options[0]);
  }

  /** Somebody on the ground who may want the runway before this arrival has landed. */
  const departureComing = () => S.planes.some(d => d.phase === "pushback" || d.phase === "taxiOut");

  function arrival(c) {
    if (c.toGo < CLEAR_AT && !c.flying) stand(c);
    const first = !S.planes.some(q => q !== c && inAir(q) && q.toGo < c.toGo);
    const flyable = first && c.toGo > FLY_TO && c.toGo < FLY_FROM && S.runway.busyBy === null && !S.runway.blocked && !c.ask
      && !(mayAsk("runway") && departureComing());                            // that arrival may be half of a runway question
    if (c.hand === "fly" && !flyable) S.hands.drop(c.toGo <= FLY_TO);
    else if (flyable && !c.hand && !c.passed.fly && !c.flying && c.toGo > FLY_TO + FLY_SECONDS * c.v && S.hands.due("fly")) S.hands.offer(c, "fly");
    if (c.cleared || c.ask || c.toGo >= CLEAR_AT) return;
    if (!mayAsk("runway") || !departureComing() || secondsLeft(c) < LAND_FIRST) P.clearToLand(S, c);
  }

  /** The take-off was taken by hand while the question was open: that answers it. */
  function handTakeoff(d) {
    if (!d.ask) return;
    S.score.answered(d);
    goFirst(d, true);
  }

  function holding(d) {
    let next = null;
    for (const c of S.planes) if (inAir(c) && (!next || c.toGo < next.toGo)) next = c;
    const wait = next ? secondsLeft(next) : Infinity;
    if (d.ask) {
      if (d.ask.kind === "runway" && (!next || next.id !== d.ask.against)) close(d);
      return;
    }
    if (d.hand === "takeoff") { if (S.runway.busyBy !== null || S.runway.blocked) S.hands.drop(); return; }
    if (d.event || S.hands.cur?.c === d || !P.canGo(S, d)) return;
    if (d.go) { P.lineUp(S, d); return; }
    if (next && !next.cleared && !next.ask && !next.flying && !d.askedWith?.has(next.id) && mayAsk("runway") && wait >= LAND_FIRST && wait <= CHOOSE_FROM) {
      (d.askedWith ??= new Set()).add(next.id);
      const limit = wait - LAND_FIRST + 3;
      if (next.hand === "fly") S.hands.drop();
      ask(d, "runway", "takeoff", next.id, null, limit);
      ask(next, "runway", "land", d.id, null, limit);
      if (!d.passed.takeoff && S.runway.busyBy === null && S.hands.due("takeoff")) S.hands.offer(d, "takeoff");
      return;
    }
    if (!P.gapIsSafe(S, d) || S.t < d.retryAt || (!S.hands.knows("takeoff") && (S.runway.busyBy !== null || S.hands.cur))) return;   // for the first take-off the runway is all theirs
    if (!d.passed.takeoff && S.runway.busyBy === null && (!S.hands.knows("takeoff") || wait > P.RUN_TIME[d.size] + 22) && S.hands.due("takeoff")) S.hands.offer(d, "takeoff");
    else P.lineUp(S, d);
  }

  function fuel(c) {
    if (c.hand || c.passed.fuel || c.event || c.ask || !S.service.wantsFuel(c)) return;
    if (S.hands.fuelDue()) S.hands.offer(c, "fuel");
  }

  function marshal(c) {
    if (c.hand || S.hands.cur?.c === c || c.passed.marshal || !c.mover || c.mover.res < c.mover.goal) return;
    const left = c.track.length - c.s;
    if (left > MARSHAL_STOP + 40 && left < MARSHAL_FROM && S.hands.due("marshal")) {
      c.holdAt = c.track.length - MARSHAL_STOP;
      S.hands.offer(c, "marshal");
    }
  }

  function ready(c) {
    if (c.pushAsked || c.event || c.ask || S.t < c.retryAt || S.hands.cur?.c === c) return;
    if (!S.service.needsTug(c)) { P.requestPush(c); return; }
    if (!c.tug) {
      const other = mayAsk("vehicle") && !c.tugLater && S.service.freeTugs(c) === 1
        && S.planes.find(o => o !== c && o.phase === "ready" && !o.tug && !o.ask && !o.event && !o.pushAsked && !o.tugLater && S.service.sameArea(o, c) && S.service.needsTug(o));
      if (other) { ask(c, "vehicle", "push", other.id, "tug"); ask(other, "vehicle", "push", c.id, "tug"); return; }
      S.service.callTug(c);
      return;
    }
    if (!S.service.tugReady(c)) return;
    if (!S.hands.knows("push") && S.hands.cur) return;           // the first time it waits its turn
    if (!c.passed.push && S.hands.due("push") && P.reservePush(S, c)) S.hands.offer(c, "push");
    else P.requestPush(c);
  }

  function vehicles() {
    const contest = S.service.contest();
    if (!contest) return;
    const { kind, a, b } = contest;
    if (a.ask?.vehicle === kind || b.ask?.vehicle === kind) return;            // already asked
    if (!mayAsk("vehicle") || a.ask || b.ask || a.event || b.event) { S.service.prefer(a, kind); return; }
    ask(a, "vehicle", "service", b.id, kind); ask(b, "vehicle", "service", a.id, kind);
  }

  function lessons() {
    if (S.state.events.length) S.hands.teach("event", S.state.events[0].plane);
    if (S.day > 1 && S.state.chain >= 3) S.hands.teach("chain");
    for (const c of S.planes) if (c.pub.airline !== "gutland" && !c.pub.guest) { S.hands.teach("airline", c.id); break; }
  }

  return {
    answer, handTakeoff,
    step() {
      if (S.step % 3) return;
      for (const c of S.planes) {
        if (c.ask && c.event) close(c);
        if (inAir(c)) { arrival(c); continue; }
        if (c.ask) {
          const level = S.kit.staff[HELPER[c.ask.kind]];
          if (S.t - c.askedAt >= STAFF_DELAY[level]) staffAnswer(c);
          else if (S.t >= c.askUntil) byItself(c);
        }
        if ((c.phase === "landing" || c.phase === "rollout" || c.phase === "taxiIn") && !c.stand) stand(c);
        else if (c.phase === "taxiIn") marshal(c);
        else if (c.phase === "ready") ready(c);
        else if (c.phase === "parked") fuel(c);
        else if (atHold(c)) holding(c);
      }
      // Arrivals answer their own questions too.
      for (const c of S.planes) {
        if (!c.ask || !inAir(c)) continue;
        if (S.t - c.askedAt >= STAFF_DELAY[S.kit.staff[HELPER[c.ask.kind]]]) staffAnswer(c);
        else if (S.t >= c.askUntil) byItself(c);
      }
      vehicles();
      lessons();
    },
  };
}
