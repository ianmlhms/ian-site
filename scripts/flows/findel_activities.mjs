/* Findel: the six extra activities on screen: list, start, run, result card, leave, and the replay of a landing. FINDEL_ACT=takeoff,heli limits the run to some of them. */
import { runIfMain } from "./lib.mjs";
const IDS = (process.env.FINDEL_ACT || "takeoff,pushback,snow,marshaller,heli,replay").split(",");
export const flow = {
  name: "findel_activities", fullChromium: true, touch: true, viewport: { width: 1180, height: 820 },
  async run({ page, goto, expect, step, shot }) {
    const errors = []; page.on("pageerror", (e) => errors.push(e.message)); page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|net::ERR/.test(m.text())) errors.push(m.text()); });
    const game = (fn, arg) => page.evaluate(fn, arg);
    await goto("/pb/findel.html?test=1"); await page.waitForFunction(() => document.documentElement.dataset.findelReady || document.documentElement.dataset.bootError, null, { timeout: 60000 });
    step("the list"); await page.tap("[data-a=practiceMenu]"); await page.waitForTimeout(500);
    await page.getByText(/Aktivitéiten|Activities/).first().tap(); await page.waitForTimeout(900); await shot(`list-${IDS[0]}`);
    for (const id of IDS) {
      step(id); expect(await game((i) => window.__findel.extras.start(i, 0), id), `${id} starts`);
      await page.waitForTimeout(3500); await shot(`${id}-1`);
      const box = page.viewportSize(); await page.mouse.move(box.width * 0.5, box.height * 0.6); await page.mouse.down(); await page.mouse.move(box.width * 0.62, box.height * 0.45, { steps: 8 }); await page.waitForTimeout(6000); await page.mouse.up(); await shot(`${id}-2`);
      expect((await game(() => window.__findel.extras.state())).id === id, `${id} is still running`);
      await game(() => window.__findel.extras.finish()); await page.waitForTimeout(900); await shot(`${id}-result`);
      expect(await page.getByText(/Zréck|Back/).first().isVisible(), `${id}: a way back`);
    }
    await page.getByText(/Zréck|Back/).first().tap(); await page.waitForTimeout(900); await shot(`after-${IDS[0]}`);
    expect(!(await game(() => window.__findel.extras.state().active)), "nothing is left running");
    expect(errors.length === 0, `no errors in the console: ${errors.slice(0, 3).join(" | ")}`);
  },
};
runIfMain(import.meta.url, flow);
