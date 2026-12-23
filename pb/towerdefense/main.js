import { MAX_LEVEL, RULES, SKILLS, TOWERS, metaCost } from "./content.js";
import {
  buyMetaUpgrade, createGame, placeTower, sellTower, setHeroTarget,
  starsForLives, startWave, tick, towerPrice, towerStats, upgradeCost, upgradeTower, useSkill,
} from "./simulation.js";
import { cleanProgress, completeLevel, isStrictlyMoreProgress, metaSummary, totalStars } from "./progress.js";
import { BattlefieldView } from "./renderer.js";
import { tx } from "./lb.js";

const SAVE_INTERVAL_MS = 5000;
const NOTICE_MS = 1700;
const $ = (id) => document.getElementById(id);
const safeText = (value) => String(value ?? "");

// Arcade test mode: every battlefield open and plenty of shards, kept in memory only (no saves in or out).
const TEST_MODE = window.__pbTestMode === true;
const TEST_SHARDS = 9999;
let progress = TEST_MODE
  ? cleanProgress({ level: MAX_LEVEL, meta: { shards: TEST_SHARDS } })
  : cleanProgress(window.__pbSave);
let game = null;
let selectedBuild = "rapid";
let selectedTowerId = null;
let targetSkill = null;
let speed = 1;
let paused = false;
let lastFrame = performance.now();
let countedRunKills = 0;
let noticeTimer = 0;
let resultShown = false;

window.score = progress.kills;
window.Arcade?.score(window.score);

const view = new BattlefieldView($("battlefield"), {
  onTower: selectTower,
  onPad: tapPad,
  onGround: tapGround,
});

function snapshot() {
  return cleanProgress(progress);
}

function pushSave() {
  if (TEST_MODE) return;
  try {
    if (window.__pbSaveNow) window.__pbSaveNow(snapshot()); // also arrives while the page closes
    else parent.postMessage({ __pbSave: 1, data: snapshot() }, "*");
  } catch (error) {
    console.warn("Tower Defense save failed", error);
  }
}

function applyIncomingSave(save) {
  if (TEST_MODE) return;
  if (!isStrictlyMoreProgress(save, progress)) return;
  progress = cleanProgress(save);
  window.score = progress.kills;
  window.Arcade?.score(window.score);
  renderLevels();
  renderMeta();
  updateUi();
}

function showNotice(message) {
  const notice = $("notice");
  notice.textContent = tx(safeText(message));
  notice.classList.add("show");
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => notice.classList.remove("show"), NOTICE_MS);
}

function startLevel(level) {
  if (level < 1 || level > progress.level) return;
  game = createGame(level, progress.meta);
  selectedBuild = "rapid";
  selectedTowerId = null;
  targetSkill = null;
  paused = false;
  speed = 1;
  countedRunKills = 0;
  resultShown = false;
  $("overlay").classList.add("hidden");
  $("branchSheet").classList.add("hidden");
  view.sync(game, selectedTowerId);
  renderTowerButtons();
  updateUi();
  showNotice("Tap a glowing pad to build. Tap the field to move your commander.");
}

function consumeKills(nextGame) {
  const difference = Math.max(0, nextGame.stats.kills - countedRunKills);
  if (!difference) return;
  countedRunKills += difference;
  progress = { ...progress, kills: progress.kills + difference };
  window.score = progress.kills;
  window.Arcade?.score(window.score);
}

function updateGame(dt) {
  if (!game || paused || game.status === "won" || game.status === "lost") return;
  const next = tick(game, dt * speed);
  consumeKills(next);
  game = next;
  game.events.filter((event) => event.type === "notice").forEach((event) => showNotice(event.text));
  if (game.status === "won" && !resultShown) finishLevel();
  if (game.status === "lost" && !resultShown) showResult(false, 0);
}

function finishLevel() {
  const stars = starsForLives(game.lives, game.maxLives);
  progress = completeLevel(progress, game.level, stars, 0);
  window.score = progress.kills;
  window.Arcade?.score(window.score);
  pushSave();
  renderLevels();
  renderMeta();
  showResult(true, stars);
}

function showResult(won, stars) {
  resultShown = true;
  window.Arcade?.gameOver(progress.kills);
  $("overlayTitle").textContent = won ? window.L('D\'Räich ass gerett', 'Realm secured') : window.L('D\'Verteidegung ass duerchbrach', 'Defenses breached');
  $("overlayText").textContent = won
    ? `${"★".repeat(stars)}${"☆".repeat(3 - stars)} · ${game.lives} ${window.L('Liewen iwwreg', 'lives remain')} · ${progress.kills} ${window.L('Géigner am Ganzen', 'lifetime defeats')}`
    : `Level ${game.level} ${window.L('ass verluer. Stell däi Kommandant anescht a probéier en anere Wee.', 'fell. Reposition your commander and try a different upgrade path.')}`;
  $("menuSections").classList.add("hidden");
  $("resultActions").classList.remove("hidden");
  $("continueBtn").textContent = won && game.level < MAX_LEVEL ? window.L('Nächste Level', 'Next level') : window.L('Level nach eng Kéier', 'Retry level');
  $("overlay").classList.remove("hidden");
  focusDialog("overlay");
  updateUi();
}

function focusDialog(id) {
  const panel = $(id).firstElementChild;
  panel.tabIndex = -1;
  panel.style.outline = "none";
  panel.focus({ preventScroll: true });
}

function showMenu() {
  game = null;
  selectedTowerId = null;
  targetSkill = null;
  paused = false;
  $("overlayTitle").textContent = "Tower Defense 3D";
  $("overlayText").textContent = window.L('Kommandéier d\'Schluechtfeld, benotz Fäegkeeten a bau dauerhaft Verbesserungen.', 'Command the battlefield, trigger skills, and forge permanent realm upgrades.');
  $("menuSections").classList.remove("hidden");
  $("resultActions").classList.add("hidden");
  $("overlay").classList.remove("hidden");
  $("branchSheet").classList.add("hidden");
  renderLevels();
  renderMeta();
  focusDialog("overlay");
  updateUi();
}

function tapPad(padIndex, point) {
  if (!game || paused) return;
  if (targetSkill === "meteor") return castTargetedSkill(point);
  if (!selectedBuild) return tapGround(point);
  const next = placeTower(game, selectedBuild, padIndex);
  if (next === game) {
    showNotice(game.towers.some((tower) => tower.padIndex === padIndex) ? "That pad is occupied" : "Not enough gold");
    return;
  }
  game = next;
  showNotice(`${TOWERS[selectedBuild].name} deployed`);
  updateUi();
}

function tapGround(point) {
  if (!game || paused) return;
  if (targetSkill === "meteor") return castTargetedSkill(point);
  selectedTowerId = null;
  selectedBuild = null;
  game = setHeroTarget(game, point);
  renderTowerButtons();
  updateInspect();
  showNotice("Commander moving");
}

function selectTower(towerId) {
  if (!game || paused) return;
  selectedTowerId = towerId;
  selectedBuild = null;
  targetSkill = null;
  renderTowerButtons();
  updateInspect();
}

function chooseBuild(type) {
  if (!game || !TOWERS[type]) return;
  selectedBuild = type;
  selectedTowerId = null;
  targetSkill = null;
  renderTowerButtons();
  updateInspect();
  showNotice(TOWERS[type].role);
}

function upgradeSelected() {
  const tower = game?.towers.find((item) => item.id === selectedTowerId);
  if (!tower) return;
  if (tower.level === 2) {
    showBranchChoices(tower);
    return;
  }
  const next = upgradeTower(game, tower.id);
  if (next === game) return showNotice(game.gold < upgradeCost(game, tower) ? "Not enough gold" : "Maximum level reached");
  game = next;
  showNotice(`${TOWERS[tower.type].name} upgraded`);
  updateUi();
}

function showBranchChoices(tower) {
  const definition = TOWERS[tower.type];
  $("branchTitle").textContent = `${tx(definition.name)}: ${window.L('wiel däi Wee', 'choose a path')}`;
  ["A", "B"].forEach((branch) => {
    const button = $(`branch${branch}`);
    button.replaceChildren();
    const name = document.createElement("strong");
    const note = document.createElement("span");
    name.textContent = tx(definition.branches[branch].name);
    note.textContent = tx(definition.branches[branch].note);
    button.append(name, note);
  });
  $("branchCost").textContent = `${upgradeCost(game, tower)} Gold`;
  $("branchSheet").classList.remove("hidden");
  focusDialog("branchSheet");
}

function chooseBranch(branch) {
  const tower = game?.towers.find((item) => item.id === selectedTowerId);
  if (!tower) return;
  const next = upgradeTower(game, tower.id, branch);
  if (next === game) return showNotice("Not enough gold");
  game = next;
  $("branchSheet").classList.add("hidden");
  showNotice(`${TOWERS[tower.type].branches[branch].name} unlocked`);
  updateUi();
}

function sellSelected() {
  if (!game || !selectedTowerId) return;
  const tower = game.towers.find((item) => item.id === selectedTowerId);
  if (!tower) return;
  const refund = Math.floor(tower.spent * RULES.sellRate);
  game = sellTower(game, tower.id);
  selectedTowerId = null;
  showNotice(`Tower sold +${refund} gold`);
  updateUi();
}

function activateSkill(key) {
  if (!game || paused || game.status !== "wave") return showNotice("Skills activate during a wave");
  if (game.skills[key] > 0) return showNotice(`${SKILLS[key].name} is recharging`);
  if (key === "meteor") {
    targetSkill = "meteor";
    selectedBuild = null;
    selectedTowerId = null;
    renderTowerButtons();
    updateInspect();
    return showNotice("Tap the battlefield to call the meteor");
  }
  const next = useSkill(game, key);
  if (next === game) return showNotice(key === "heal" ? "Base is already at full life" : "Skill unavailable");
  game = next;
  showNotice(`${SKILLS[key].name} activated`);
  updateUi();
}

function castTargetedSkill(point) {
  const next = useSkill(game, "meteor", point);
  targetSkill = null;
  if (next === game) return showNotice("Meteor unavailable");
  game = next;
  showNotice("Meteor inbound");
  updateUi();
}

function renderTowerButtons() {
  const container = $("towerTray");
  container.replaceChildren();
  Object.entries(TOWERS).forEach(([type, definition]) => {
    const button = document.createElement("button");
    const name = document.createElement("strong");
    const price = document.createElement("span");
    button.className = `towerCard${selectedBuild === type ? " selected" : ""}`;
    button.dataset.type = type;
    button.setAttribute("aria-pressed", String(selectedBuild === type));
    button.setAttribute("aria-label", `${tx(definition.name)}, ${tx(definition.role)}, ${towerPrice(type, progress.meta)} Gold`);
    name.textContent = definition.short;
    price.textContent = `${towerPrice(type, progress.meta)}g`;
    button.append(name, price);
    container.appendChild(button);
  });
}

function updateInspect() {
  const panel = $("inspectPanel");
  const tower = game?.towers.find((item) => item.id === selectedTowerId);
  if (!tower) {
    panel.classList.add("hidden");
    return;
  }
  const stats = towerStats(tower);
  const branchName = tower.branch ? ` · ${tx(TOWERS[tower.type].branches[tower.branch].name)}` : "";
  $("inspectText").textContent = `${tx(stats.name)} L${tower.level}${branchName} · ${tx(stats.role)}`;
  $("upgradeBtn").textContent = tower.level >= 3 ? window.L('Héchste Level', 'Max level') : tower.level === 2 ? `${window.L('Wee wielen', 'Choose path')} · ${upgradeCost(game, tower)}g` : `${window.L('Verbesseren', 'Upgrade')} · ${upgradeCost(game, tower)}g`;
  $("upgradeBtn").disabled = tower.level >= 3;
  $("sellBtn").textContent = `${window.L('Verkafen', 'Sell')} · ${Math.floor(tower.spent * RULES.sellRate)}g`;
  panel.classList.remove("hidden");
}

function updateSkills() {
  Object.entries(SKILLS).forEach(([key, skill]) => {
    const button = $(`skill-${key}`);
    const remaining = game?.skills[key] || 0;
    const ratio = remaining / skill.cooldown;
    button.style.setProperty("--cool", `${Math.round(ratio * 360)}deg`);
    button.disabled = !game || game.status !== "wave" || remaining > 0 || paused;
    button.querySelector("small").textContent = remaining > 0 ? `${Math.ceil(remaining)}s` : tx(skill.name);
  });
}

function updateUi() {
  $("gold").textContent = game ? Math.floor(game.gold) : "—";
  $("lives").textContent = game ? game.lives : "—";
  $("wave").textContent = game ? `${game.wave}/${game.maxWaves}` : "—";
  $("foes").textContent = game ? game.enemies.length + game.queue.length : "—";
  $("kills").textContent = progress.kills;
  $("shards").textContent = progress.meta.shards;
  $("speedBtn").textContent = `${speed}×`;
  $("speedBtn").setAttribute("aria-label", `${window.L('Tempo', 'Game speed')} ${speed}×, ${window.L('änneren', 'change')}`);
  $("pauseBtn").textContent = paused ? "▶" : "Ⅱ";
  $("pauseBtn").setAttribute("aria-label", paused ? window.L('Weiderspillen', 'Resume game') : window.L('Spill stoppen', 'Pause game'));
  const canWave = game?.status === "build";
  $("waveBtn").disabled = !canWave || paused;
  $("waveBtn").textContent = canWave ? `${window.L('Fréi starten', 'Start early')} +${Math.ceil(game.buildRemaining) * RULES.earlyGoldPerSecond}g` : window.L('Well leeft', 'Wave active');
  $("targetMode").classList.toggle("hidden", !targetSkill);
  updateSkills();
  updateInspect();
}

function renderLevels() {
  const grid = $("levelGrid");
  grid.replaceChildren();
  for (let level = 1; level <= MAX_LEVEL; level += 1) {
    const stars = progress.stars[level] || 0;
    const button = document.createElement("button");
    const label = document.createElement("strong");
    const detail = document.createElement("span");
    button.className = stars ? "levelButton complete" : "levelButton";
    button.disabled = level > progress.level;
    button.dataset.level = String(level);
    label.textContent = String(level);
    detail.textContent = stars ? "★".repeat(stars) : level > progress.level ? window.L('Gespaart', 'Locked') : window.L('Prett', 'Ready');
    button.setAttribute("aria-label", `${window.L('Schluechtfeld', 'Battlefield')} ${level}: ${stars ? `${stars} ${window.L('vun 3 Stären', 'of 3 stars')}` : level > progress.level ? window.L('gespaart', 'locked') : window.L('prett', 'ready')}`);
    button.append(label, detail);
    grid.appendChild(button);
  }
  $("starTotal").textContent = String(totalStars(progress.stars));
}

function renderMeta() {
  const container = $("metaGrid");
  container.replaceChildren();
  metaSummary(progress.meta).forEach((item) => {
    const button = document.createElement("button");
    const title = document.createElement("strong");
    const detail = document.createElement("span");
    const atCap = item.level >= item.cap;
    const cost = metaCost(item.key, item.level);
    button.className = "metaButton";
    button.dataset.meta = item.key;
    button.disabled = atCap || progress.meta.shards < cost;
    title.textContent = `${tx(item.name)} ${item.level}/${item.cap}`;
    detail.textContent = atCap ? `${tx(item.description)} · Max` : `${tx(item.description)} · ${cost} ${window.L('Splitter', 'shards')}`;
    button.append(title, detail);
    container.appendChild(button);
  });
}

function buyUpgrade(key) {
  const next = buyMetaUpgrade(progress.meta, key);
  if (next.shards === progress.meta.shards) return;
  progress = { ...progress, meta: next };
  pushSave();
  renderMeta();
  renderTowerButtons();
  updateUi();
}

function frame(now) {
  const dt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;
  updateGame(dt);
  if (game) view.sync(game, selectedTowerId);
  view.render(dt);
  updateUi();
  requestAnimationFrame(frame);
}

$("towerTray").addEventListener("click", (event) => {
  const button = event.target.closest(".towerCard");
  if (button) chooseBuild(button.dataset.type);
});
$("levelGrid").addEventListener("click", (event) => {
  const button = event.target.closest(".levelButton");
  if (button && !button.disabled) startLevel(Number(button.dataset.level));
});
$("metaGrid").addEventListener("click", (event) => {
  const button = event.target.closest(".metaButton");
  if (button && !button.disabled) buyUpgrade(button.dataset.meta);
});
Object.keys(SKILLS).forEach((key) => { $(`skill-${key}`).onclick = () => activateSkill(key); });
$("waveBtn").onclick = () => { if (game) game = startWave(game, true); };
$("speedBtn").onclick = () => { speed = speed === 3 ? 1 : speed + 1; updateUi(); };
$("pauseBtn").onclick = () => { if (game) paused = !paused; updateUi(); };
$("menuBtn").onclick = showMenu;
$("upgradeBtn").onclick = upgradeSelected;
$("sellBtn").onclick = sellSelected;
$("branchA").onclick = () => chooseBranch("A");
$("branchB").onclick = () => chooseBranch("B");
$("branchCancel").onclick = () => $("branchSheet").classList.add("hidden");
$("continueBtn").onclick = () => startLevel(game.status === "won" && game.level < MAX_LEVEL ? game.level + 1 : game.level);
$("resultMenuBtn").onclick = showMenu;
function renderGfx() {
  const box = $("gfx");
  if (!window.ArcadeGfx) { box.classList.add("hidden"); return; }
  const current = window.ArcadeGfx.choice(), labels = window.ArcadeGfx.LABELS;
  box.replaceChildren();
  const title = document.createElement("span");
  title.textContent = labels.title;
  box.append(title);
  ["auto", "low", "medium", "high"].forEach((choice) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = labels[choice];
    button.dataset.gfx = choice;
    button.setAttribute("aria-pressed", String(choice === current));
    if (choice === current) button.classList.add("on");
    box.append(button);
  });
}
$("gfx").addEventListener("click", (event) => {
  const choice = event.target.dataset?.gfx;
  if (choice && window.ArcadeGfx) window.ArcadeGfx.set(choice);
});
if (window.ArcadeGfx) window.ArcadeGfx.onChange(renderGfx);
renderGfx();
$("helpBtn").onclick = () => $("helpBtn").setAttribute("aria-expanded", String(!$("helpPanel").classList.toggle("hidden")));
window.addEventListener("resize", () => view.resize());
window.addEventListener("message", (event) => {
  if (event.source === window.parent && event.data?.__pbLoadSave === 1) applyIncomingSave(event.data.data);
});
window.addEventListener("pagehide", pushSave);
// a wave must not run on while the page is in the background (iPad app switch): pause it, and save
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) return;
  if (game && game.status === "wave" && !paused) { paused = true; updateUi(); }
  pushSave();
});

applyIncomingSave(window.__pbSave);
setTimeout(() => applyIncomingSave(window.__pbSave), 0);
setInterval(pushSave, SAVE_INTERVAL_MS);
try {
  parent.postMessage({ __pbWantSave: 1 }, "*");
} catch (error) {
  console.warn("Tower Defense save request failed", error);
}

renderTowerButtons();
renderLevels();
renderMeta();
showMenu();
window.addEventListener("langdom", () => { renderTowerButtons(); renderLevels(); renderMeta(); updateUi(); });
document.documentElement.dataset.gameBooted = "true";
requestAnimationFrame(frame);
