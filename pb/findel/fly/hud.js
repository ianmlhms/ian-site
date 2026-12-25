/* Findel, fly part: what lies over the picture: stick, one hint, callouts, small instruments, score card. Look and variables come from ui.css (.fi). */
import { icon } from "../ui/icons.js";
import { APPROACH, FT, KT, SCORE, clamp } from "./config.js";

const CSS = `
.ff{touch-action:none;pointer-events:auto;overflow:hidden}
.ff [hidden]{display:none!important}
.ff-pad{position:absolute;inset:0;touch-action:none}
.ff-base{position:absolute;left:0;top:0;width:0;height:0;pointer-events:none;opacity:.5;transition:opacity .25s;--r:78px}
.ff-base.on{opacity:.95}.ff-base.idle{opacity:.16}
.ff-base:before{content:"";position:absolute;left:calc(var(--r)*-1);top:calc(var(--r)*-1);width:calc(var(--r)*2);height:calc(var(--r)*2);border-radius:50%;box-sizing:border-box;border:3px solid #ffffffb0;background:#15171c38}
.ff-knob{position:absolute;left:-32px;top:-32px;width:64px;height:64px;border-radius:50%;background:var(--fi-sign);color:var(--fi-sign-ink);display:grid;place-items:center;box-shadow:0 0 0 2px #15171c,0 4px 12px #0006}
.ff-knob .fi-ic{width:34px;height:34px}
.ff-bar{position:absolute;top:calc(8px + var(--fi-safe-t));left:calc(8px + var(--fi-safe-l));right:calc(8px + var(--fi-safe-r));display:flex;gap:6px;align-items:flex-start;pointer-events:none}
.ff-bar .fi-btn{background:#15171ce0;color:#f6f2e2}.ff-bar .fi-btn[aria-pressed="true"]{color:var(--fi-sign)}
.ff-dials{margin-left:auto;display:flex;gap:6px}
.ff-dial{min-width:78px;height:48px;padding:5px 9px;border-radius:10px;background:#15171ce0;color:#f6f2e2;text-align:right;font:500 21px/1 var(--fi-mono)}
.ff-dial small{display:block;margin-top:4px;font:500 10px/1 var(--fi-mono);color:#c9c6b8}
.ff-dial.bad{color:#ff8b73}
.ff-hint{position:absolute;left:50%;top:calc(74px + var(--fi-safe-t));transform:translateX(-50%);display:flex;align-items:center;gap:10px;max-width:calc(100% - 24px);padding:9px 16px 9px 11px;border-radius:12px;background:var(--fi-sign);color:var(--fi-sign-ink);font-weight:800;font-size:clamp(17px,4.4vw,22px);line-height:1.15;box-shadow:0 0 0 2px #15171c,0 6px 16px #0005;pointer-events:none;white-space:nowrap}
.ff-hint.long{white-space:normal;width:max-content}
.ff-hint .fi-ic{width:30px;height:30px}
.ff-hint[data-dir="left"] .fi-ic{transform:rotate(180deg)}.ff-hint[data-dir="up"] .fi-ic{transform:rotate(-90deg)}.ff-hint[data-dir="down"] .fi-ic{transform:rotate(90deg)}
.ff-hint.pop{animation:ff-pop .25s ease-out}
.ff-hint.flare{font-size:clamp(23px,6.4vw,34px);padding:12px 22px 12px 14px}.ff-hint.flare .fi-ic{width:42px;height:42px;animation:ff-up .45s ease-in-out infinite alternate}
@keyframes ff-pop{from{transform:translateX(-50%) scale(.8);opacity:0}}
@keyframes ff-up{from{translate:0 4px}to{translate:0 -5px}}
.ff-call{position:absolute;left:0;right:0;top:27%;text-align:center;font:800 clamp(54px,15vw,104px)/1 "Geist",system-ui,sans-serif;color:#fff;text-shadow:0 0 3px #15171c,0 3px 18px #15171ccc;pointer-events:none;opacity:0;font-variant-numeric:tabular-nums}
.ff-call.go{animation:ff-call .85s ease-out}
@keyframes ff-call{0%{opacity:0;transform:scale(1.35)}14%{opacity:1;transform:none}70%{opacity:1}100%{opacity:0}}
.ff-brake{position:absolute;right:calc(18px + var(--fi-safe-r));bottom:calc(26px + var(--fi-safe-b));width:112px;height:112px;border-radius:50%;border:0;background:var(--fi-bad);color:#fff;font-weight:800;font-size:18px!important;box-shadow:0 0 0 3px #fff,0 6px 18px #0007;touch-action:none!important;-webkit-user-select:none;user-select:none}
.ff-brake:active,.ff-brake.on{transform:scale(.93);background:#8f1f10}
.ff-lever{position:absolute;left:calc(10px + var(--fi-safe-l));bottom:calc(24px + var(--fi-safe-b));width:64px;height:min(250px,34vh);border-radius:14px;background:#15171cd9;touch-action:none;--v:.4;color:#f6f2e2}
.ff-lever:before{content:"";position:absolute;left:28px;top:18px;bottom:32px;width:8px;border-radius:4px;background:linear-gradient(#ffcb05,#5a5d66)}
.ff-lever i{position:absolute;left:7px;width:50px;height:26px;margin-top:-13px;border-radius:7px;background:#f6f2e2;box-shadow:0 2px 6px #000a;top:calc(22px + (1 - var(--v))*(100% - 58px))}
.ff-lever small{position:absolute;left:0;right:0;bottom:7px;text-align:center;font:700 12px/1 "Geist",system-ui}
.ff-keys{position:absolute;right:calc(10px + var(--fi-safe-r));bottom:calc(24px + var(--fi-safe-b));display:grid;gap:7px;width:76px}
.ff-keys button{min-height:50px;border:0;border-radius:11px;background:#15171cd9;color:#f6f2e2;font-weight:700;font-size:13px;line-height:1.15}
.ff-keys b{display:block;font:500 16px/1.1 var(--fi-mono);color:var(--fi-sign)}
.ff-trim{display:grid;grid-template-columns:1fr 1fr;gap:4px}.ff-trim button{min-height:44px;font-size:20px}
.ff-trim span{grid-column:1/3;text-align:center;font:700 11px/1 "Geist",system-ui;color:#fff;text-shadow:0 0 3px #000}
.ff-bars:before,.ff-bars:after{content:"";position:absolute;left:0;right:0;height:9%;background:#0b0c0f;pointer-events:none;animation:ff-in .3s ease-out}.ff-bars:before{top:0}.ff-bars:after{bottom:0}
@keyframes ff-in{from{height:0}}
.ff-skip{position:absolute;right:calc(14px + var(--fi-safe-r));bottom:calc(11% + var(--fi-safe-b));z-index:2}
.ff-cardhost{position:absolute;inset:0;display:grid;place-items:end center;padding:14px;padding-bottom:calc(20px + var(--fi-safe-b));background:linear-gradient(#0000 35%,#0b0c0f9c)}
@media (orientation:landscape){.ff-cardhost{place-items:center end;padding-right:5vw;background:linear-gradient(90deg,#0000 35%,#0b0c0f8c)}}
.ff-card{width:min(430px,100%);max-height:100%;overflow:auto;border-radius:16px;background:var(--fi-card);box-shadow:var(--fi-shadow);animation:ff-rise .35s cubic-bezier(.2,1.1,.4,1);color:var(--fi-ink)}
@keyframes ff-rise{from{transform:translateY(40px);opacity:0}}
.ff-card header{padding:14px 16px 10px;background:var(--fi-board);color:#f6f2e2;text-align:center}
.ff-card h2{font:800 clamp(23px,6vw,29px)/1.1 "Geist",system-ui;text-wrap:balance}
.ff-stars{display:flex;justify-content:center;gap:8px;margin-top:9px;color:#4a4f5b}.ff-stars .fi-ic{width:46px;height:46px}
.ff-stars .on{color:var(--fi-sign);animation:ff-star .4s cubic-bezier(.2,1.6,.4,1) backwards;animation-delay:calc(var(--i)*.28s + .25s)}
@keyframes ff-star{from{transform:scale(0) rotate(-40deg)}}
.ff-rows{padding:10px 16px 0;display:grid;gap:0}
.ff-row{display:grid;grid-template-columns:30px 1fr auto;align-items:center;gap:8px;padding:8px 0;border-bottom:1px solid var(--fi-line);font-weight:700;font-size:17px}
.ff-row .fi-ic{width:27px;height:27px;color:var(--fi-line)}.ff-row.yes .fi-ic{color:#e0a800}
.ff-row span:last-child{font:500 16px/1 var(--fi-mono)}.ff-row.yes span:last-child{color:var(--fi-go)}.ff-row:not(.yes) span:last-child{color:var(--fi-bad)}
.ff-map{display:block;width:100%;height:auto;padding:12px 16px 2px}
.ff-tip{padding:8px 16px 0;color:var(--fi-muted);font-size:15px;line-height:1.3}
.ff-card footer{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;padding:14px 16px 16px}.ff-card footer .fi-b{flex:1 1 150px}
.ff-text{padding:16px 18px 0;font-size:18px;line-height:1.35;text-align:center}
@media (orientation:landscape){.ff-brake{right:auto;left:calc(22px + var(--fi-safe-l))}}
@media (max-height:480px){.ff-hint{top:calc(10px + var(--fi-safe-t))}.ff-call{top:20%}.ff-map{display:none}.ff-row{padding:5px 0}}
@media (prefers-reduced-motion:reduce){.ff *{animation-duration:.01s!important;animation-delay:0s!important}}`;

const el = (tag, cls, html = "") => { const n = document.createElement(tag); n.className = cls; n.innerHTML = html; return n; };
const DIRS = { left: "left", right: "right", up: "up", down: "down", flare: "up" };

export function createHud({ text, act }) {
  if (!document.getElementById("ff-css")) { const s = document.createElement("style"); s.id = "ff-css"; s.textContent = CSS; document.head.appendChild(s); }
  const root = el("div", "fi ff", `
    <div class="ff-pad"><div class="ff-base"><div class="ff-knob">${icon("plane")}</div></div></div>
    <div class="ff-bar"><button type="button" class="fi-btn" data-f="around">${icon("takeoff")}</button><button type="button" class="fi-btn" data-f="view">${icon("camera")}</button>
      <button type="button" class="fi-btn" data-f="frames" aria-pressed="true"><svg class="fi-ic" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4"><rect x="2.500" y="2.500" width="19" height="19" rx="4.500"/><rect x="8.500" y="8.500" width="7" height="7" rx="1.500"/></svg></button>
      <div class="ff-dials"><div class="ff-dial" data-k="v"><span></span><small>km/h</small></div><div class="ff-dial" data-k="h"><span></span><small>ft</small></div></div></div>
    <div class="ff-call" aria-hidden="true"></div><div class="ff-hint" role="status" aria-live="polite" hidden></div>
    <div class="ff-lever" role="slider" tabindex="0" aria-valuemin="0" aria-valuemax="100" hidden><i></i><small></small></div>
    <div class="ff-keys" hidden><button type="button" data-f="gear"></button><button type="button" data-f="flaps"></button><div class="ff-trim"><span></span><button type="button" data-f="trimDown">▼</button><button type="button" data-f="trimUp">▲</button></div></div>
    <button type="button" class="ff-brake" hidden></button>
    <button type="button" class="fi-b primary ff-skip" data-f="skip" hidden></button><div class="ff-cardhost" hidden></div>`);
  const $ = (s) => root.querySelector(s), pad = $(".ff-pad"), hint = $(".ff-hint"), call = $(".ff-call"), brake = $(".ff-brake"), lever = $(".ff-lever"), keys = $(".ff-keys"), skip = $(".ff-skip"), host = $(".ff-cardhost"), bar = $(".ff-bar");
  const vNode = $('[data-k="v"]'), hNode = $('[data-k="h"]');
  let easy = true, job = false, shown = null, lastV = -1, lastH = -1, lastKeys = "";
  const onClick = (e) => { const b = e.target.closest("[data-f]"); if (b) { act(b.dataset.f); if (b.dataset.f !== "again" && b.dataset.f !== "ok") b.blur(); } };
  const onMenu = (e) => e.preventDefault();
  root.addEventListener("click", onClick);
  root.addEventListener("contextmenu", onMenu);

  const once = (node, prop, v) => { if (node[prop] !== v) node[prop] = v; };
  function words() {
    for (const [f, key] of [["around", "around"], ["view", "view"], ["frames", "frames"]]) { const b = $(`[data-f="${f}"]`); b.setAttribute("aria-label", text(key)); b.title = text(key); }
    skip.textContent = text("skip"); brake.textContent = text("brake"); lever.lastElementChild.textContent = text("throttle"); lever.setAttribute("aria-label", text("throttle")); $(".ff-trim span").textContent = text("trimKey");
    $('[data-f="trimUp"]').setAttribute("aria-label", `${text("trimKey")} +`); $('[data-f="trimDown"]').setAttribute("aria-label", `${text("trimKey")} -`);
  }

  return {
    root, pad, knob: $(".ff-knob"), base: $(".ff-base"), brake, lever,
    start(isEasy, isJob = false) {
      easy = isEasy; job = isJob; hNode.lastElementChild.textContent = job ? "m" : "ft"; words(); shown = null; lastV = lastH = -1; lastKeys = ""; hint.hidden = true; call.className = "ff-call"; host.hidden = true; host.innerHTML = ""; skip.hidden = true; brake.hidden = true; root.classList.remove("ff-bars");
      bar.hidden = false; pad.hidden = false; lever.hidden = keys.hidden = easy; vNode.lastElementChild.textContent = easy ? "km/h" : "kt";
    },
    frames(on, locked = false) { const b = $('[data-f="frames"]'); b.setAttribute("aria-pressed", String(on)); b.hidden = locked; b.disabled = locked; },
    dials(b, vref, input, state) {
      const v = Math.round(easy ? b.V * 3.6 / 5 : b.V / KT) * (easy ? 5 : 1), h = job ? b.y : b.y / FT, hh = h > 200 ? Math.round(h / 20) * 20 : h > 50 ? Math.round(h / 5) * 5 : Math.round(h);
      if (v !== lastV) { vNode.firstElementChild.textContent = v; lastV = v; } if (hh !== lastH) { hNode.firstElementChild.textContent = hh; lastH = hh; }
      const bad = !easy && b.y > 5 && (b.V < vref * 0.93 || b.V > vref * 1.35); if (vNode.classList.contains("bad") !== bad) vNode.classList.toggle("bad", bad);
      if (!easy) { const k = `${input.gear}|${input.flaps}|${Math.round(b.gear * 4)}|${state}`; if (k !== lastKeys) { lastKeys = k; const g = $('[data-f="gear"]'), f = $('[data-f="flaps"]'); g.innerHTML = `${text("gearKey")}<b>${b.gear > 0.05 && b.gear < 0.95 ? "···" : b.gear > 0.5 ? "▼" : "—"}</b>`; f.innerHTML = `${text("flapsKey")}<b>${input.flaps}/3</b>`; } }
    },
    hint(key, textKey, dir) {
      const id = key || "";
      if (shown === id) return; shown = id; hint.hidden = !key; if (!key) return;
      hint.className = `ff-hint${key === "flare" ? " flare" : ""}`; hint.dataset.dir = dir || DIRS[key] || "";
      hint.innerHTML = `${icon(hint.dataset.dir ? "arrow" : key === "steer" ? "joystick" : key === "gates" ? "plane" : key === "gear" || key === "flaps" ? "gear" : "fix")}<span></span>`;
      hint.lastElementChild.textContent = text(textKey || key); if (hint.lastElementChild.textContent.length > 26) hint.classList.add("long");
      void hint.offsetWidth; hint.classList.add("pop");
    },
    call(word) { call.textContent = word; call.className = "ff-call"; void call.offsetWidth; call.className = "ff-call go"; },
    rolling(on) { once(brake, "hidden", !on); if (on) lever.hidden = keys.hidden = true; },
    movie(on) { root.classList.toggle("ff-bars", on); skip.hidden = !on; if (on) { bar.hidden = lever.hidden = keys.hidden = brake.hidden = pad.hidden = true; hint.hidden = true; shown = ""; call.className = "ff-call"; } },
    card(r, { again, zone }) {
      bar.hidden = lever.hidden = keys.hidden = brake.hidden = pad.hidden = hint.hidden = skip.hidden = true; root.classList.remove("ff-bars");
      const row = (ok, key, value) => `<div class="ff-row${ok ? " yes" : ""}">${icon("star")}<span>${text(key)}</span><span>${value}</span></div>`;
      const title = !r.landed ? "aroundTitle" : r.hard && !r.stars ? "s0" : r.stars === 3 ? "s3" : r.stars === 2 ? "s2" : r.stars === 1 ? "s1" : "s0b";
      const zoneRange = zone || APPROACH.zone;
      const tip = r.job && r.landed && (r.hard || r.long) ? (r.hard ? "jobHard" : "jobLong") : r.landed && r.stars < 3 ? (!r.soft ? "tipSoft" : !r.centre ? "tipCentre" : r.dist < zoneRange[0] ? "tipShort" : "tipLong") : "";
      const buttons = `${again ? `<button type="button" class="fi-b big${r.landed && r.stars === 3 ? "" : " primary"}" data-f="again">${text("again")}</button>` : ""}<button type="button" class="fi-b big${again && !(r.landed && r.stars === 3) ? "" : " primary"}" data-f="ok">${text("ok")}</button>`;
      host.innerHTML = `<div class="ff-card" role="dialog" aria-label="${text(title)}"><header><h2>${text(title)}</h2>${r.landed ? `<div class="ff-stars" role="img" aria-label="${r.stars}/3">${[0, 1, 2].map((i) => `<span class="${i < r.stars ? "on" : ""}" style="--i:${i}">${icon("star")}</span>`).join("")}</div>` : ""}</header>
        ${r.landed ? `${map(r, zoneRange)}<div class="ff-rows">${row(r.soft, "soft", `${r.vs.toFixed(1)} m/s`)}${row(r.centre, "centre", `${Math.abs(r.offset).toFixed(0)} m`)}${row(r.zone, "zone", `${Math.round(r.dist)} m`)}</div>${tip ? `<p class="ff-tip">${text(tip)}</p>` : ""}` : `<p class="ff-text">${text(`r_${r.reason || "player"}`)}</p>`}
        <footer>${buttons}</footer></div>`;
      host.hidden = false; host.querySelector(".primary")?.focus({ preventScroll: true });
    },
    closeCard() { host.hidden = true; host.innerHTML = ""; },
    dispose() { root.removeEventListener("click", onClick); root.removeEventListener("contextmenu", onMenu); root.remove(); },
  };
}

/** The runway from above, the yellow zone and the spot where the wheels touched. */
function map(r, zone = APPROACH.zone) {
  const L = 1100, W = 400, k = W / L, x = clamp(r.dist, -40, L - 30) * k + 6, y = 36 + clamp(r.offset, -30, 30) * 0.9, [a, b] = zone;
  const keys = Array.from({ length: 6 }, (_, i) => `<rect x="12" y="${13 + i * 8.2}" width="16" height="4.600" fill="#fff"/>`).join("");
  return `<svg class="ff-map" viewBox="0 0 ${W} 72" aria-hidden="true"><rect x="0" y="6" width="${W}" height="60" rx="3" fill="#4a4e57"/>${keys}
    <rect x="${a * k + 6}" y="8" width="${(b - a) * k}" height="56" fill="#ffcb05" fill-opacity=".28" stroke="#ffcb05" stroke-width="2.500"/>
    <rect x="0" y="${36 - SCORE.centre * 0.9}" width="${W}" height="${SCORE.centre * 1.8}" fill="#fff" fill-opacity=".14"/><path d="M36 36H${W}" stroke="#fff" stroke-width="2" stroke-dasharray="16 11"/>
    <circle cx="${x}" cy="${y}" r="9" fill="${r.stars > 1 ? "#22c35e" : "#ff5a3c"}" stroke="#fff" stroke-width="3"/></svg>`;
}
