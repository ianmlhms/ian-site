/* Flow: what a guest must see. Online Pong and Air Hockey: the final score (also when the last frame would have been skipped)
 * and the host's rematch. Meme Party and Name That Tune: a notice when the host drops mid-round.
 * Two players per game in separate contexts, own mocked Realtime hub. */
import { runIfMain } from "./lib.mjs";
import { createHub, createWorld, newPlayer, closePlayers, USERS, realErrors, sleep } from "./mp_lobby_lib.mjs";

const GOAL = {   // put the ball one step before the winning goal and let the game score it
  pong: () => { p1.score = WIN_SCORE - 1; p2.y = GH - p2.h / 2; ball.x = GW - 2; ball.y = 20; ball.vx = 6; ball.vy = 0; },
  "air-hockey": () => { p1.score = WIN_SCORE - 1; p2.x = 40; p2.y = 700; puck.x = (typeof W !== "undefined" ? W : GW) / 2; puck.y = puck.r + 1; puck.vx = 0; puck.vy = -8; },
};
const OVER = { pong: "#overOv", "air-hockey": "#overlay" };

const WAIT = { timeout: 20_000 };
async function until(test, what) {
  for (const t = Date.now(); !test();) { if (Date.now() - t > WAIT.timeout) throw new Error("timed out: " + what); await sleep(100); }
}

async function pair(h, run) {
  const world = createWorld({ hub: createHub() }), players = [];
  try {
    for (const [label, user] of [["host", USERS.ian], ["guest", USERS.emma]]) {
      players.push(await newPlayer(h, world, { label, user, viewport: { width: 1180, height: 820 }, contextOptions: { hasTouch: true } }));
    }
    await run(players[0], players[1]);
    h.eq(players.flatMap(realErrors), [], "no page errors");
  } finally { await closePlayers(players); }
}

export const flow = {
  name: "mp-end-screens",
  async run(h) {
    for (const id of ["pong", "air-hockey"]) {
      h.step(`${id}: the guest gets the final score and the rematch`);
      await pair(h, async (host, guest) => {
        const frames = [];
        for (const [p, role] of [[host, "host"], [guest, "guest"]]) {
          await p.page.goto(`${h.origin}/pixelbreak.html?g=${id}`);
          await until(() => p.page.frames().some((f) => f.parentFrame()), `${role}: game frame`);
          const frame = p.page.frames().find((f) => f.parentFrame());
          await frame.waitForFunction(() => typeof NET !== "undefined" && typeof p1 !== "undefined");
          await frame.evaluate((r) => { mode = r; NET.open("abcd", r); }, role);
          frames.push(frame);
        }
        const see = (f) => f.evaluate((sel) => ({ score: [p1.score, p2.score], over: document.querySelector(sel).classList.contains("show") }), OVER[id]);
        for (const frame of frames) await frame.waitForFunction(() => running, null, WAIT);   // both sides connected
        for (let match = 1; match <= 3; match++) {   // three, so the winning goal falls on different frames
          await frames[0].waitForFunction(() => running, null, WAIT);
          await sleep(match * 37);
          await frames[0].evaluate(GOAL[id]);
          for (const [n, frame] of frames.entries()) {
            await frame.waitForFunction((sel) => document.querySelector(sel).classList.contains("show"), OVER[id], WAIT)
              .catch(() => { throw new Error(`match ${match}: no end screen on the ${n ? "guest" : "host"}`); });
          }
          const [a, b] = [await see(frames[0]), await see(frames[1])];
          h.eq(b, a, `match ${match}: same end on both sides (${a.score.join(":")})`);
          // the panel ignores input for a moment after it appears: press until it is gone on the host
          await frames[0].waitForFunction((sel) => {
            const panel = document.querySelector(sel);
            if (panel.classList.contains("show")) document.querySelector("#rematchBtn, #overlay button").click();
            return !panel.classList.contains("show");
          }, OVER[id], { ...WAIT, polling: 200 });
          await frames[1].waitForFunction((sel) => !document.querySelector(sel).classList.contains("show"), OVER[id], WAIT)
            .then(() => h.expect(true, `match ${match}: the rematch reached the guest`), () => h.expect(false, `match ${match}: the rematch reached the guest`));
        }
      });
    }
    for (const id of ["meme", "intro"]) {
      h.step(`${id}: the guest is told when the host leaves`);
      await pair(h, async (host, guest) => {
        // Name That Tune needs real audio for a round: stage the play screen instead
        if (id === "intro") await guest.page.context().route(/\/intro\.js(\?|$)/, async (route) => {
          const response = await route.fetch();
          await route.fulfill({ response, body: (await response.text()).replace("var phase = 'lobby';", "var phase = 'lobby'; window.__setPhase = function (v) { phase = v; };") });
        });
        for (const [p, role] of [[host, "host"], [guest, "guest"]]) await p.page.goto(`${h.origin}/${id}.html?room=abcd&role=${role}`);
        if (id === "meme") {
          await host.page.click("#startBtn:not([disabled])");   // enabled once the guest is in
          await guest.page.waitForSelector("#capT", WAIT);
        } else {
          await sleep(1500);   // shortcut: the staged screen shows nothing to wait for while both join
          await guest.page.evaluate(() => window.__setPhase("play"));
        }
        const note = () => guest.page.evaluate(() => { const e = document.getElementById("hostGone"); return !!e && !e.hidden; });
        h.eq(await note(), false, "no notice while the host is there");
        await host.page.context().close();
        await guest.page.waitForFunction(() => { const e = document.getElementById("hostGone"); return !!e && !e.hidden; }, null, WAIT).catch(() => {});
        h.eq(await note(), true, "notice after the host dropped");
      });
    }
  },
};

runIfMain(import.meta.url, flow);
