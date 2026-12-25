/* Findel: one planeload followed from the plane to the arrivals door, and the next one from the departure door to the cabin. Day 2, stand V31 or V29 (bus).
 * The sim is stepped by hand; where the little people are is read from the drawn crowd. FINDEL_SHOTS=folder keeps a picture of every step. */
import fs from "node:fs";
import path from "node:path";
import { runIfMain } from "./lib.mjs";

const DOORS = { arr: [681, -529.4], dep: [739, -529.4] };

export const flow = {
  name: "findel_pax", fullChromium: true, touch: true, viewport: { width: 1180, height: 820 },
  async run({ page, goto, expect, step }) {
    const out = process.env.FINDEL_SHOTS; if (out) fs.mkdirSync(out, { recursive: true });
    const errors = []; page.on("pageerror", (e) => errors.push(e.message)); page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|net::ERR/.test(m.text())) errors.push(m.text()); });
    await page.addInitScript(() => localStorage.setItem("findel_settings_v1", JSON.stringify({ quality: "medium", sound: false, music: false })));
    const boot = async () => {
      step("boot"); await goto("/pb/findel.html?test=1"); await page.waitForFunction(() => document.documentElement.dataset.findelReady || document.documentElement.dataset.bootError, null, { timeout: 60000 });
      await page.tap("[data-a=start]"); await page.waitForSelector("[data-a=go]", { timeout: 8000 }); await page.tap("[data-a=go]"); await page.waitForFunction(() => window.__findel.mode === "day");
      await page.evaluate(() => {
        const g = window.__findel, real = g.sim.step, sim = g.sim; g.shots.cancel(); sim.step = () => {}; g.stepReal = (dt) => { real.call(sim, dt); sim.events(); };      // from here on only the test moves time
        const bus = (dep) => sim.state.vehicles.find((v) => v.pax && v.pax.plane === g.who && v.pax.dep === dep);
        const plane = () => sim.state.planes.find((p) => p.id === g.who);
        const CHECK = {
          arrStairs: () => bus(false)?.pax.leg === "plane" && plane().board?.first >= 0 && sim.state.t - Math.max(bus(false).pax.t0, plane().board.first) > 3.2,
          arrFull: () => bus(false)?.pax.leg === "plane" && sim.state.t - Math.max(bus(false).pax.t0, plane().board?.first ?? 1e9) > 6.5,
          arrDrive: () => bus(false)?.pax.leg === "drive" && bus(false).pax.loaded && bus(false).speed > 5,
          arrStop: () => bus(false)?.pax.leg === "stop" && sim.state.t - bus(false).pax.t0 > 2.6,
          depStop: () => bus(true)?.pax.leg === "stop" && sim.state.t - bus(true).pax.t0 > 2.8,
          depPlane: () => bus(true)?.pax.leg === "plane" && plane()?.board?.off >= 0 && sim.state.t - Math.max(bus(true).pax.t0, plane().board.off) > 4.2,
        };
        g.until = (name, seconds = 400) => {
          for (let i = 0; i < seconds * 10; i++) {
            if (!g.who) g.who = sim.state.vehicles.find((v) => v.pax && !v.pax.dep)?.pax.plane;
            if (g.who && CHECK[name]()) return sim.state.t;
            for (const p of sim.state.planes) if (p.want && !(p.id === g.who && p.want === "push")) sim.command({ type: "want", plane: p.id });
            real.call(sim, 0.1); sim.events();
          }
          return null;
        };
        g.where = () => {                                   // the people drawn right now, without the vests
          let mesh = null; g.stage.scene.traverse((o) => { if (o.isInstancedMesh && o.geometry.getAttribute("who")) mesh = o; });
          const list = [], role = mesh.geometry.getAttribute("who"), m = mesh.instanceMatrix.array;
          for (let i = 0; i < mesh.count; i++) if (role.getY(i) !== 1) list.push([m[i * 16 + 12], m[i * 16 + 13], m[i * 16 + 14]]);
          const b = (dep) => { const v = bus(dep); return v ? [v.x, v.z] : null; };
          return { list, arr: b(false), dep: b(true), plane: plane() ? [plane().x, plane().z] : null, stand: plane()?.stand };
        };
      });
    };
    // day 2: its first bus plane both brings people and takes some along
    step("day 2"); await goto("/pb/findel.html?test=1"); await page.waitForFunction(() => document.documentElement.dataset.findelReady || document.documentElement.dataset.bootError, null, { timeout: 60000 });
    await page.evaluate(async () => { const { newCareer } = await import("/pb/findel/sim/career.js"), { store } = await import("/pb/findel/save.js"); store({ ...newCareer(), day: 2, lessons: ["fly", "marshal", "push", "takeoff", "runwayOrder"] }); });
    await boot();
    const near = (list, at, r) => at ? list.filter((q) => Math.hypot(q[0] - at[0], q[2] - at[1]) < r).length : 0;
    const look = async (name, view, time = 13) => {
      await page.evaluate(([view, time]) => { const g = window.__findel; g.freeze(time, "sun"); g.rig.jump({ tilt: 0, yaw: -Math.PI / 2, ...view }); }, [view, time]);
      await page.waitForTimeout(1500);
      if (out) await page.screenshot({ path: path.join(out, `${name}.jpg`), type: "jpeg", quality: 85 });
      return page.evaluate(() => window.__findel.where());
    };
    const reach = async (name) => { step(name); const t = await page.evaluate((n) => window.__findel.until(n), name); expect(t !== null, `the sim gets to ${name} (t ${t?.toFixed(0)})`); };
    const atPlane = (w, dist = 42, yaw = -0.6) => ({ x: w.arr[0] + 2, z: w.arr[1] + 5, dist, yaw, tilt: 0.12 });
    const where = () => page.evaluate(() => window.__findel.where());

    await reach("depStop");
    let w = await look("5-dep-terminal", { x: DOORS.dep[0] - 3, z: DOORS.dep[1] + 8, dist: 42, yaw: -1.2, tilt: 0.14 });
    expect(near(w.list, DOORS.dep, 12) >= 3, `people come out of the departure door (${near(w.list, DOORS.dep, 12)})`);
    await look("5-dep-terminal-night", { x: DOORS.dep[0] - 3, z: DOORS.dep[1] + 8, dist: 42, yaw: -1.2, tilt: 0.14 }, 22.6);

    await reach("arrStairs"); w = await where(); expect(/^V(2|3)/.test(w.stand), `the followed plane is out on a bus stand (${w.stand})`);
    w = await look("1-arr-stairs", atPlane(w));
    expect(w.list.filter((q) => q[1] > 0.8 && Math.hypot(q[0] - w.plane[0], q[2] - w.plane[1]) < 25).length >= 1, "people come down the stairs");
    await look("1-arr-stairs-top", { ...atPlane(w), dist: 48, yaw: -2.5, tilt: 0.45 });
    await look("1-arr-stairs-night", atPlane(w), 22.6);
    await reach("arrFull"); w = await where(); w = await look("2-arr-loading", { ...atPlane(w), yaw: -2.3, tilt: 0.3 });
    expect(near(w.list, w.arr, 15) >= 3, `the bus fills (${near(w.list, w.arr, 15)} at the bus)`);
    await look("2-arr-bus-close", { x: w.arr[0], z: w.arr[1] + 8, dist: 42, yaw: -2.0, tilt: 0.05 });
    await look("2-arr-normal-distance", { x: w.arr[0] + 10, z: w.arr[1] - 20, dist: 170, yaw: -Math.PI / 2 });
    // the departing group of the same plane boards it while the first bus is on its way to the terminal
    await reach("depPlane"); w = await where(); const d = { x: (w.dep[0] + w.plane[0]) / 2, z: (w.dep[1] + w.plane[1]) / 2 };
    w = await look("6-dep-stairs", { ...d, dist: 48, yaw: -0.6, tilt: 0.2 });
    expect(near(w.list, w.dep, 22) >= 3, `the departing group gets out of its bus at the plane (${near(w.list, w.dep, 22)})`);
    await look("6-dep-stairs-top", { ...d, dist: 55, yaw: -2.4, tilt: 0.5 });
    await look("6-dep-stairs-night", { ...d, dist: 48, yaw: -0.6, tilt: 0.2 }, 22.6);

    await reach("arrDrive"); w = await where(); w = await look("3-arr-driving", { x: w.arr[0], z: w.arr[1], dist: 42, yaw: 0.2, tilt: 0.02 });
    expect(w.list.filter((q) => q[1] > 0.5 && Math.hypot(q[0] - w.arr[0], q[2] - w.arr[1]) < 8).length >= 4, `they sit in the bus while it drives (${w.list.filter((q) => Math.hypot(q[0] - w.arr[0], q[2] - w.arr[1]) < 8).map((q) => q[1].toFixed(2))})`);
    await reach("arrStop"); w = await look("4-arr-terminal", { x: DOORS.arr[0] + 3, z: DOORS.arr[1] + 8, dist: 42, yaw: -1.9, tilt: 0.14 });
    expect(near(w.list, DOORS.arr, 12) >= 3, `people get out and walk to the arrivals door (${near(w.list, DOORS.arr, 12)})`);
    await look("4-arr-terminal-top", { x: DOORS.arr[0], z: DOORS.arr[1] + 8, dist: 48, tilt: 0.55 });
    await look("4-arr-terminal-night", { x: DOORS.arr[0] + 3, z: DOORS.arr[1] + 8, dist: 42, yaw: -1.9, tilt: 0.14 }, 22.6);
    await look("4-terminal-normal-distance", { x: 710, z: -500, dist: 170 });

    // a fresh day 1: the plane on a stand near the pier, whose people walk along the painted line
    await page.evaluate(() => localStorage.removeItem("findel_save_v1")); await boot();
    step("walk stand");
    const walk = await page.evaluate(() => { const g = window.__findel;
      for (let i = 0; i < 6000; i++) { const p = g.sim.state.planes.find((q) => /^(V1|B|A1[24])/.test(q.stand || "") && q.phase === "parked" && q.board?.first >= 0 && g.sim.state.t - q.board.first > 5 && g.sim.state.t - q.board.first < 9); if (p) return { x: p.x, z: p.z, stand: p.stand };
        for (const q of g.sim.state.planes) if (q.want) g.sim.command({ type: "want", plane: q.id }); g.stepReal(0.1); }
      return null; });
    expect(!!walk, "a plane on a stand near the pier comes along");
    if (walk) { const on = await look("7-walk", { x: walk.x - 22, z: walk.z - 12, dist: 70, tilt: 0.4 }); expect(on.list.filter((q) => Math.hypot(q[0] - walk.x, q[2] - walk.z) < 70).length >= 3, "people walk along the footpath"); }
    expect(errors.length === 0, `no errors in the console: ${errors.slice(0, 3).join(" | ")}`);
  },
};
runIfMain(import.meta.url, flow);
