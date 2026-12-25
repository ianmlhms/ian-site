// Proof for the sim: node pb/findel/harness-sim.mjs [--long] [--only=geometry,safety,...]. Under a minute without --long.
import fs from "node:fs";
import { STANDS, NODES, EXITS, ENTRIES, SIZES, fits } from "./airport.js";
import { planesOverlap } from "./sim/track.js";
import { arrivalWay, departureWay } from "./sim/flight.js";

const args = process.argv.slice(2), LONG = args.includes("--long");
const only = args.find(a => a.startsWith("--only="))?.slice(7).split(",");
let failed = 0;
const check = (ok, text) => { if (!ok) { failed++; console.log("  FAIL", text); } return ok; };
const section = (name, run) => { if (only && !only.includes(name)) return; const t = performance.now(); console.log(`# ${name}`); run(); console.log(`  (${((performance.now() - t) / 1000).toFixed(1)} s)`); };
const SIZE_IDS = Object.keys(SIZES);

section("geometry", () => {
  const site = JSON.parse(fs.readFileSync(new URL("./data/site.json", import.meta.url)));
  const lines = [...site.aero.taxiway, ...site.aero.runway].flatMap(w => w.p.slice(1).map((p, i) => [w.p[i], p]));
  const off = ([a, b], p) => {
    const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((p.x - a[0]) * dx + (p.z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
    return Math.hypot(a[0] + dx * t - p.x, a[1] + dz * t - p.z);
  };
  const worst = Math.max(...Object.values(NODES).map(n => Math.min(...lines.map(l => off(l, n)))));
  check(worst < 2, `taxi node ${worst.toFixed(1)} m off the real taxiways`);
  for (const a of STANDS) for (const b of STANDS) if (a.id < b.id) {
    check(!planesOverlap(a.x, a.z, a.h, a.size, b.x, b.z, b.h, b.size, 1), `parked ${a.id} and ${b.id} closer than 1 m`);
  }
  let ways = 0;
  for (const dir of ["24", "06"]) for (const stand of STANDS) for (const size of SIZE_IDS) {
    if (!fits(size, stand.size)) continue;
    const arrivals = EXITS[dir].map(exit => arrivalWay(dir, exit, size, stand.id)).filter(Boolean);
    const departures = ENTRIES[dir].map(entry => departureWay(dir, stand.id, size, entry)).filter(Boolean);
    check(arrivals.length > 0, `no way in to ${stand.id} for ${size} on ${dir}`);
    check(departures.length > 0, `no way out of ${stand.id} for ${size} on ${dir}`);
    for (const { track } of [...arrivals, ...departures]) {
      ways++;
      const hit = new Set();
      let bend = 0;
      for (let i = 0; i < track.n; i++) {
        if (i) bend = Math.max(bend, Math.abs(track.h[i] - track.h[i - 1]));
        for (const other of STANDS) if (other !== stand && planesOverlap(track.x[i], track.z[i], track.h[i], size, other.x, other.z, other.h, other.size, 1.2, 5)) hit.add(other.id);
      }
      check(!hit.size, `way of ${size} ${stand.id} ${dir} touches a plane parked on ${[...hit]}`);
      check(bend < 0.45, `kink of ${bend.toFixed(2)} rad on the way of ${size} ${stand.id} ${dir}`);
    }
  }
  console.log(`  ${Object.keys(NODES).length} nodes, ${STANDS.length} stands, ${ways} ways, worst node ${worst.toFixed(1)} m from the real line`);
});

console.log(failed ? `${failed} FAILED` : "ALL OK");
process.exit(failed ? 1 : 0);
