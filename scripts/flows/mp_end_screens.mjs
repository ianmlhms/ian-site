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
          await sleep(2500);
          const frame = p.page.frames().find((f) => f.parentFrame());
          await frame.evaluate((r) => { mode = r; NET.open("abcd", r); }, role);
          frames.push(frame);
        }
        await sleep(2000);
        const see = (f) => f.evaluate((sel) => ({ score: [p1.score, p2.score], over: document.querySelector(sel).classList.contains("show") }), OVER[id]);
        for (let match = 1; match <= 3; match++) {   // three, so the winning goal falls on different frames
          await sleep(600 + match * 37);
          await frames[0].evaluate(GOAL[id]);
          await sleep(2000);
          const [a, b] = [await see(frames[0]), await see(frames[1])];
          h.eq(b, a, `match ${match}: same end on both sides (${a.score.join(":")})`);
          await frames[0].evaluate(() => document.querySelector("#rematchBtn, #overlay button").click());
          await sleep(1500);
          h.eq((await see(frames[1])).over, false, `match ${match}: the rematch reached the guest`);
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
        for (const [p, role] of [[host, "host"], [guest, "guest"]]) { await p.page.goto(`${h.origin}/${id}.html?room=abcd&role=${role}`); await sleep(1500); }
        await sleep(1500);
        if (id === "meme") await host.page.click("#startBtn:not([disabled])");
        else await guest.page.evaluate(() => window.__setPhase("play"));
        await sleep(1500);
        const note = () => guest.page.evaluate(() => { const e = document.getElementById("hostGone"); return !!e && !e.hidden; });
        h.eq(await note(), false, "no notice while the host is there");
        await host.page.context().close();
        await sleep(3000);
        h.eq(await note(), true, "notice after the host dropped");
      });
    }
  },
};

runIfMain(flow, import.meta.url);
