/* Findel, fly part: play the landing alone, with the real neighbours (world, env, models, audio). shoot.mjs drives it through window.__fly. */
import { createFly } from "./index.js";
import { kidBot, perfectBot } from "./bots.js";
import { createStubWorld } from "./stubs.js";
import { createEnv } from "../env/index.js";
import * as models from "../models/index.js";
import { createAudio } from "../audio/index.js";

const THREE = window.THREE, q = new URLSearchParams(location.search), quality = q.get("q") || "medium", app = document.getElementById("app");
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance", preserveDrawingBuffer: q.has("shoot") });
app.appendChild(renderer.domElement); renderer.info.autoReset = false;
const scene = new THREE.Scene(), env = createEnv(THREE, { scene, renderer, quality, time: +(q.get("time") || 10), weather: q.get("weather") || "sun" });
let world = null;
if (q.get("world") !== "stub") {
  try {
    const { createWorld } = await import("../world/index.js"), site = await (await fetch("../data/site.json")).json();
    world = createWorld(THREE, { site, quality, stage: null }); await world.ready;
  } catch (error) { console.warn("[fly preview] real world not ready, using the stub:", error.message); world = null; }
}
world = world || createStubWorld(THREE); scene.add(world.group);
const audio = createAudio(window); addEventListener("pointerdown", () => audio.unlock(), { once: true });
const fly = createFly({ THREE, scene, world, models, env, audio, lang: q.get("lang") || "lb", quality }); app.appendChild(fly.hud);
const options = { type: q.get("type") || "narrow", airline: q.get("airline") || "gutland", dir: q.get("dir") || "24", difficulty: q.get("difficulty") || "easy", view: q.get("view") || "cockpit", practice: !q.has("career"), seed: +(q.get("seed") || 5) };
const bots = { perfect: () => perfectBot(), kid: () => kidBot(options.seed) };
let bot = null; const reset = () => { bot = bots[q.get("bot")]?.() || null; fly.start(options); };
fly.onDone((r) => { console.log("[fly preview] result", JSON.stringify(r)); window.__result = r; reset(); });
function size() { renderer.setPixelRatio(Math.min(devicePixelRatio, quality === "high" ? 2 : 1.5)); renderer.setSize(innerWidth, innerHeight); } addEventListener("resize", size); size();
let last = 0, live = !q.has("shoot");
function tick(dt) { fly.update(dt, bot && fly.stage === "fly" ? bot(fly.session, dt) : undefined); env.update(dt, fly.camera); world.update(dt, env, fly.camera); }
function draw() { renderer.info.reset(); renderer.render(scene, fly.camera); }
env.set({ time: env.time, weather: env.weather, instant: true }); await env.prepare(() => null); reset();
window.__fly = { fly, env, world, renderer, tick, draw, THREE, bot: (name) => { bot = bots[name]?.() || null; },
  /** run on without drawing until test(session, stage) says stop */
  until(test, dt = 1 / 30, max = 4000) { const f = typeof test === "string" ? new Function("ss", "stage", "b", `return ${test}`) : test; let n = 0; while (n++ < max && !f(fly.session, fly.stage, fly.session.body)) tick(dt); for (let i = 0; i < 2; i++) tick(1 / 60); draw(); return { s: fly.session.body.s, y: fly.session.body.y, t: fly.session.time, stage: fly.stage, calls: renderer.info.render.calls, tris: renderer.info.render.triangles }; } };
requestAnimationFrame(function loop(t) { requestAnimationFrame(loop); const dt = Math.min(0.05, (t - last) / 1000); last = t; if (live && !document.hidden) { tick(dt); draw(); } });
window.__ready = true;
