// Small surprises, one at a time. Each is solved by one tap; if nobody cares it ends by itself and costs a bit of mood.
import { xOf } from "./flight.js";
import { nextDecision } from "./plane.js";

const LIFE = { latePax: 24, bagCart: 24, deice: 26, bird: 22 };
const WORK = { latePax: 2.5, bagCart: 3, deice: 5, bird: 2.5 };      // seconds until it is really over after the tap
const EVERY = [0, 170, 130, 110, 95, 85, 75];                        // average seconds between two, by tier

export function createEvents(S, { weather, quiet }) {
  const list = S.state.events;
  let next = quiet ? Infinity : S.rng.range(60, 110), nextId = 1;

  function begin(kind, c, x, z) {
    const event = { id: nextId++, kind, plane: c?.id ?? null, x, z, left: LIFE[kind], total: LIFE[kind], solving: false };
    Object.defineProperty(event, "c", { value: c, enumerable: false });
    list.push(event);
    if (c) { c.event = event; c.wantPause = S.t; } else S.runway.blocked = true;
    S.emit("eventStart", c, { kind, event: event.id, x, z });
  }
  function end(event, solved) {
    list.splice(list.indexOf(event), 1);
    const { c } = event;
    if (c) { c.event = null; c.wantSince += S.t - c.wantPause; } else S.runway.blocked = false;
    S.emit("eventEnd", c, { kind: event.kind, event: event.id, solved, x: event.x, z: event.z });
  }
  /** Something that fits right now; the same draw every time, so weather changes only the look. */
  function tryBegin() {
    const roll = S.rng.next(), pick = S.rng.next();
    if (list.length) return false;
    if (roll < 0.22) {
      const busy = S.runway.busyBy !== null || nextDecision(S) < 20;
      if (busy) return false;
      begin("bird", null, xOf(S.dir, 900 + 500 * pick), pick * 20 - 10);
      return true;
    }
    const kind = roll < 0.6 ? "latePax" : "bagCart";
    const fits = S.planes.filter(c => !c.event && !c.pushAsked && c.row.depAt !== null && (kind === "bagCart" ? c.job && c.pub.service.bags > 0.1 && c.pub.service.bags < 0.7 : c.phase === "ready" && c.want === "push" && c.pub.pax !== 0));
    if (!fits.length) return false;
    const c = fits[Math.floor(pick * fits.length)];
    begin(kind === "latePax" && weather === "snow" ? "deice" : kind, c, c.x, c.z);
    return true;
  }
  return {
    fix(id) {
      const event = list.find(e => e.id === id);
      if (!event || event.solving) return false;
      S.score.solved(event.c, event.left / event.total);
      event.solving = true; event.left = Math.min(event.left, WORK[event.kind]);
      return true;
    },
    step(dt) {
      for (let i = list.length - 1; i >= 0; i--) {
        const event = list[i];
        event.left -= dt;
        if (event.left > 0) continue;
        if (!event.solving) S.score.missedEvent(event.c);
        end(event, event.solving);
      }
      if (S.t < next || S.step % 30) return;
      if (tryBegin()) next = S.t + EVERY[S.kit.tier] * S.kit.events * S.rng.range(0.7, 1.3);
    },
  };
}
