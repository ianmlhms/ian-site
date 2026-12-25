// The turnaround: jobs and the vehicles that do them.
import { TYPES } from "./types.js";
import { setWant } from "./plane.js";
export function createService(S) {
  const active = new Set();
  return {
    start(c) { c.want = null; c.pub.service = Object.fromEntries(Object.keys(TYPES[c.type].needs).map(kind => [kind, 0])); active.add(c); },
    finish(c) { c.serviced = true; },
    step(dt) {
      for (const c of active) {
        let open = false;
        for (const [kind, seconds] of Object.entries(TYPES[c.type].needs)) { c.pub.service[kind] = Math.min(1, c.pub.service[kind] + dt / seconds / 1.6); open ||= c.pub.service[kind] < 1; }
        if (!open) { active.delete(c); c.serviced = true; S.emit("serviceDone", c); }
      }
      for (const c of S.planes) if (c.phase === "parked" && c.serviced && !c.done) { c.phase = "ready"; setWant(S, c, "push"); }
    },
  };
}
