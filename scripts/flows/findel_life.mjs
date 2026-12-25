/* Findel: the living airport. In the running game: people and vehicles are there and move, nothing is on the runway while a plane is about to use it,
 * the water arch can be called, no console errors. Routes and rules in detail: node pb/findel/world/life/test.mjs */
import { runIfMain } from "./lib.mjs";

export const flow = {
  name: "findel_life", fullChromium: true, touch: true, viewport: { width: 1180, height: 820 },
  async run({ page, goto, expect, step }) {
    const errors = []; page.on("pageerror", (e) => errors.push(e.message)); page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|net::ERR/.test(m.text())) errors.push(m.text()); });
    await page.addInitScript(() => localStorage.setItem("findel_settings_v1", JSON.stringify({ quality: "medium", sound: false, music: false })));
    step("boot"); await goto("/pb/findel.html?test=1"); await page.waitForFunction(() => document.documentElement.dataset.findelReady || document.documentElement.dataset.bootError, null, { timeout: 60000 });
    const look = () => page.evaluate(() => {
      const out = {};
      window.__findel.world.group.children.filter((m) => /^(folk|life|birds apron)/.test(m.name)).forEach((m) => {
        const a = m.instanceMatrix.array; out[m.name] = { n: m.visible ? m.count : 0, at: Array.from({ length: m.visible ? m.count : 0 }, (_, i) => [a[i * 16 + 12], a[i * 16 + 14]]) };
      });
      return out;
    });
    const see = (x, z, dist) => page.evaluate(([x, z, dist]) => { const g = window.__findel; g.shots.cancel(); g.rig.jump({ x, z, dist, yaw: 0, tilt: 0 }); }, [x, z, dist]);
    await page.evaluate(() => { const w = window.__findel.world; window.__life = w.life; w.life = () => {}; });      // the test plays its own day instead of the running one
    step("forecourt"); await see(770, -670, 200);      // a morning with departures to come, whatever light the player chose
    await page.evaluate(() => window.__life({ clock: 480, planes: [], schedule: Array.from({ length: 8 }, (_, i) => ({ dep: 500 + i * 12 })) })); await page.waitForTimeout(25000);      // they arrive one after the other
    const a = await look(); await page.waitForTimeout(1500); const b = await look();
    expect(a.folk?.n > 8 && a["life cars"]?.n > 5, `people and cars are there (${a.folk?.n}, ${a["life cars"]?.n})`);
    expect(JSON.stringify(a.folk.at) !== JSON.stringify(b.folk.at), "people move");
    step("runway"); await see(0, 0, 500);
    await page.evaluate(() => window.__life({ clock: 600, schedule: [], planes: [{ phase: "final", x: 1500, y: 60, z: 0, speed: 70, type: "narrow" }] }));
    await page.waitForTimeout(6000);
    const on = Object.entries(await look()).filter(([k]) => k !== "birds apron").flatMap(([, v]) => v.at).filter(([x, z]) => Math.abs(x) < 1998 && Math.abs(z) < 45);
    expect(on.length === 0, `nothing on the runway strip while a plane is on final (${on.length})`);
    step("water arch"); await see(690, -420, 180);
    expect(await page.evaluate(() => window.__findel.world.salute({ x: 690, z: -430, h: Math.PI / 2 })), "the arch starts");
    // the engines come from the fire station by road first
    const sprays = await page.waitForFunction(() => window.__findel.world.group.children.find((m) => m.name === "water").visible, null, { timeout: 150000, polling: 500 }).then(() => true, () => false);
    expect(sprays, "water sprays once the engines are there");
    step("lowest quality"); await page.evaluate(() => window.__findel.world.quality("low")); await page.waitForTimeout(500);
    expect(Object.values(await look()).every((v) => v.n === 0), "nothing on the lowest step");
    expect(errors.length === 0, `no errors in the console: ${errors.slice(0, 3).join(" | ")}`);
  },
};
runIfMain(import.meta.url, flow);
