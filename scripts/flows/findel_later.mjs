/* Findel: a day of a later career on screen: the small events with their choices, a special visitor, the report. */
import { runIfMain } from "./lib.mjs";

export const flow = {
  name: "findel_later", fullChromium: true, touch: true, viewport: { width: 820, height: 1180 },
  async run({ page, goto, expect, step, shot }) {
    const errors = []; page.on("pageerror", (e) => errors.push(e.message)); page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|net::ERR/.test(m.text())) errors.push(m.text()); });
    const game = (fn, arg) => page.evaluate(fn, arg), ready = () => page.waitForFunction(() => document.documentElement.dataset.findelReady || document.documentElement.dataset.bootError, null, { timeout: 60000 });
    await goto("/pb/findel.html?test=1"); await ready();
    step("a later day"); await game(async () => {     // a career in tier 3, bought through the real shop rules
      const C = await import("/pb/findel/sim/career.js"), S = await import("/pb/findel/save.js"); let c = { ...C.newCareer(), money: 1e8, rep: 5, day: 9 };
      for (let round = 0; round < 40; round++) for (const item of C.CATALOG) if ((item.tier || 1) <= 3) { try { const n = C.buy({ ...c, money: 1e8, rep: 5 }, item.id); if (n && n.owned) c = n; } catch { /* not yet allowed */ } }
      S.store({ ...c, money: 9000 }); });
    await goto("/pb/findel.html?test=1"); await ready(); console.log("    tier", await game(() => window.__findel.career?.tier), "owned", await game(() => window.__findel.career?.owned?.length));
    await page.tap("[data-a=start]"); await page.waitForSelector("[data-a=go]", { timeout: 8000 }); await page.waitForTimeout(500); await shot("daystart"); await page.tap("[data-a=go]"); await page.waitForFunction(() => window.__findel.mode === "day");
    const seen = new Set(); let sheet = false, special = false;
    for (let i = 0; i < 420 && (await game(() => window.__findel.mode)) === "day"; i++) {
      const now = await game(() => { const g = window.__findel, s = g.sim; for (let k = 0; k < 40 && !s.state.over; k++) { s.step(1 / 10); for (const p of s.state.planes) if (p.want && p.want !== "fix") s.command({ type: "want", plane: p.id }); if (s.state.events.some((e) => !e.solving)) break; }
        return { events: s.state.events.filter((e) => !e.solving).map((e) => e.kind), special: s.state.planes.some((p) => ["heli", "bizjet", "oldie"].includes(p.type) && p.phase === "parked") }; });
      await page.waitForTimeout(60);
      if (now.special && !special) { special = true; await page.waitForTimeout(700); await shot("special"); }
      for (const kind of now.events) if (!seen.has(kind)) { seen.add(kind); await page.waitForTimeout(500); if (seen.size === 1) await shot("event");
        // what happened is asked on the card, with both choices
        if (!sheet && (await page.locator(".fi-ask:not([hidden]) p").waitFor({ timeout: 2500 }).then(() => true, () => false))) { sheet = true; expect((await page.locator(".fi-ask .fi-choice").count()) === 2, "an event offers two choices"); await shot("event-card"); await page.locator(".fi-ask .fi-choice").first().tap({ timeout: 1200 }).catch(() => {}); } }
      await game(() => { for (const e of window.__findel.sim.state.events) if (!e.solving) window.__findel.sim.command({ type: "fix", event: e.id }); });
    }
    console.log("    events seen:", [...seen].join(", "), "| card", sheet, "| special visitor", special); expect(seen.size >= 3, `at least three kinds of events (${seen.size})`);
    await page.waitForTimeout(2500); await shot("report3");
    expect(errors.length === 0, `no errors in the console: ${errors.slice(0, 3).join(" | ")}`);
  },
};
runIfMain(import.meta.url, flow);
