// Helpers who answer wants by themselves, after a moment. The player may always be quicker (and only then gets the points).
import * as P from "./plane.js";

const DELAY = [Infinity, 9, 5, 2.2];      // seconds by level
const JOB = { stand: "apron", service: "dispatch", takeoff: "tower" };
const TOWER_MARGIN = 2;                   // the tower helper plays safe

export function createStaff(S) {
  function answer(c) {
    if (c.want === "stand") { const [best] = P.standOptions(S, c); if (best) P.assignStand(S, c, best); }
    else if (c.want === "service") S.service.start(c);
    else if (c.want === "push") P.requestPush(S, c);
    else if (c.want === "takeoff" && P.canGo(S, c) && P.nextDecision(S) > P.RUN_TIME[c.size] + TOWER_MARGIN) P.lineUp(S, c);
  }
  return {
    /** The ring ran out long ago: the airport does it alone. */
    autoAnswer: answer,
    step() {
      if (S.step % 6) return;
      for (const c of S.planes) {
        const job = JOB[c.want];
        if (job && !c.event && S.t - c.wantSince >= DELAY[S.kit.staff[job]]) answer(c);
      }
    },
  };
}
