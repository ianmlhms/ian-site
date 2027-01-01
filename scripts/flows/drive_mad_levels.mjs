/* Stunt-Foerer with 30 levels: a player of the old version (16 finished levels) keeps them, the map opens the next one,
 * stars, score and best times are saved, and the recorded runs of scripts/drivemad/runs.json (see pb/drive-mad/harness.js)
 * finish the same levels in the real page: physics in the browser = physics in node. */
import { readFileSync } from "node:fs";
import { runIfMain } from "./lib.mjs";

const OLD_BEST_TIMES = [295, 307, 306, 361, 230, 440, 356, 598, 259, 240, 516, 538, 386, 303, 412, 944];
const RUNS = JSON.parse(readFileSync(new URL("../drivemad/runs.json", import.meta.url), "utf8"));
const unpack = (text) => text.split(" ").flatMap((part) => Array(+part.slice(1)).fill(parseInt(part[0], 16)));

/** The save the 24-level release wrote for a player who finished 16 levels. */
const legacySave = () => ({ v: 1, done: 16, bt: Object.fromEntries(OLD_BEST_TIMES.map((time, index) => [index, time])) });

export const flow = {
  name: "drive-mad-levels", touch: false,
  async run(h) {
    const { page } = h;
    const problems = [];
    page.on("console", (message) => { if (message.type() === "error") problems.push(message.text()); });
    page.on("pageerror", (error) => problems.push(error.message));
    await page.addInitScript((save) => {
      if (sessionStorage.getItem("drive-mad-seeded")) return;
      sessionStorage.setItem("drive-mad-seeded", "1");
      localStorage.setItem("pb_save_drive-mad", JSON.stringify(save));
    }, legacySave());

    h.step("player with 16 finished levels opens the map");
    await h.goto("/pixelbreak.html?g=drive-mad&lang=en");
    await page.waitForFunction(() => document.getElementById("gf")?.contentWindow?.document.querySelector("#levels button.next"), null, { timeout: 60000 });
    const game = page.frames().find((candidate) => candidate.parentFrame());
    const readMap = () => game.evaluate(() => {
      const buttons = [...document.querySelectorAll("#levels button")];
      return { total: buttons.length, open: buttons.filter((b) => !b.disabled).length, next: +document.querySelector("#levels button.next").dataset.level + 1,
        finished: buttons.filter((b) => b.querySelector(".star.got")).length, names: new Set(buttons.map((b) => b.title)).size, start: document.getElementById("play").textContent };
    });
    await page.waitForFunction(() => document.getElementById("gf").contentWindow.document.querySelector("#levels button.next").dataset.level === "16", null, { timeout: 15000 });
    h.eq(await readMap(), { total: 30, open: 18, next: 17, finished: 16, names: 30, start: "Go on: level 17" }, "16 levels stay finished, 17 is next, 18 may be tried too, the rest is locked");

    h.step("the real page with the test handle: recorded runs win in the browser too");
    await h.goto("/pb/drive-mad.html?dmTest=1&lang=en");
    await page.waitForFunction(() => window.__driveMad, null, { timeout: 60000 });
    await page.evaluate(() => __driveMad.unlock(0));
    const play = (level, kind) => page.evaluate(([index, list]) => {
      __driveMad.startLevel(index);
      const state = __driveMad.replay(list);
      return { state, ...__driveMad.getState() };
    }, [level - 1, unpack(RUNS[level][kind])]);
    for (const level of [1, 7, 12, 18, 23, 30]) {
      const outcome = await play(level, "coin");
      h.eq([outcome.state, outcome.coin], ["won", true], `level ${level}: won with the hidden star (${(outcome.ticks / 60).toFixed(1)} s)`);
    }
    const saved = await page.evaluate(() => ({ snapshot: __driveMad.snapshot(), score: window.score }));
    h.eq([saved.snapshot.v, saved.snapshot.done, saved.score], [1, 6, 6], "score = number of finished levels");
    h.expect(saved.snapshot.lv[0][0] > 0 && saved.snapshot.lv[0][1] === 1, "best time and star of level 1 are in the save");
    await page.evaluate(() => { __driveMad.manual(false); });
    await page.waitForSelector("#result:not(.hidden)", { timeout: 15000 });
    await h.shot("drive-mad-finish");

    h.step("a crash, then one key starts again at once");
    await page.evaluate(() => { __driveMad.startLevel(1); __driveMad.replay(Array(2000).fill(1)); __driveMad.manual(false); });
    const first = await page.evaluate(() => __driveMad.getState().state);
    if (first === "dead") {
      await page.waitForTimeout(400);
      const ms = await page.evaluate(() => { const t = performance.now(); dispatchEvent(new KeyboardEvent("keydown", { code: "Space", bubbles: true })); return [__driveMad.getState().state, performance.now() - t]; });
      h.eq(ms[0], "ready", "space starts again");
      h.expect(ms[1] < 500, `a new attempt is ready in ${Math.round(ms[1])} ms`);
    }
    h.eq(problems.filter((text) => !/Failed to load resource/.test(text)), [], "no console errors");
  },
};

runIfMain(import.meta.url, flow);
