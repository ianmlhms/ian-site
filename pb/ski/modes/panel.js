/* The mode screens (round 4A, DOM only; plain Luxembourgish): the mode tabs on the piste map (Pisten / Snowpark / Fräi fueren), the
 * stars and the lock of the picked piste, the park card, the lift list and card of the free ride, the stars on the finish card, the
 * park finish card. main.js owns the game; this only draws and calls back. */
import { formatTime } from '../progress.js';
import { STAR, specialText, starCount } from './challenges.js';
import { formatHour, kindName } from './freeride.js';
import { QUALITY_LABEL } from './park.js';
import { SKI_TYPES, BAR_LABEL, skiUnlock, unlockText } from './skis.js';
import { goalsPaneHtml, mountDailyBoard } from './goals-view.js';
import { mountDistanceBoard } from './distance.js';
import { gearSegHtml, markGear } from './gear.js';
import { t, locale, localName } from '../i18n.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const el = (html) => { const tpl = document.createElement('template'); tpl.innerHTML = html.trim(); return tpl.content.firstElementChild; };
// round 6: free ride is the main game (first tab); the piste list is the challenge list; the ski types have their own tab
export const MODE_TABS = Object.freeze([['freeride', 'Fräi fueren'], ['piste', 'Challengen'], ['park', 'Snowpark'], ['skis', 'Skier'], ['goals', 'Ziler']]);
const fmtPts = (n) => Math.round(n).toLocaleString(locale());

/** ★★☆ as HTML (won stars gold, the others grey). */
/** R8b: a lift's name in the list: a bare number ("3000", Tignes) gets its kind in front, so it never reads as part of the height. */
const listName = (l) => (/^\d[\d\s.]*$/.test(l.name) ? `${kindName(l.kind)} ${l.name}` : localName(l.name));

export function starRow(mask, size = '') {
  return `<span class="stars ${size}" aria-label="${t('{n} vun 3 Stären', { n: starCount(mask) })}">${[STAR.finish, STAR.time, STAR.special].map((b) => `<i class="${mask & b ? 'on' : ''}">★</i>`).join('')}</span>`;
}

/** What the three stars of a piste ask for. */
export function starGoals(c, mask) {
  const rows = [[t('Ukommen'), STAR.finish], [t('Ënner {time}', { time: formatTime(c.targetMs).replace(/(\.\d)\d+$/, '$1') }), STAR.time], [specialText(c), STAR.special]];
  return `<ul class="goals">${rows.map(([txt, b]) => `<li class="${mask & b ? 'on' : ''}"><i>★</i>${esc(txt)}</li>`).join('')}</ul>`;
}

/** Mode tabs + the park / free ride panes inside the piste map screen. Returns the controller. */
export function attachModePanel(mapEl, { onMode, onParkStart, onFreeStart, onPickLift, onFreeDown = null, onDaily = null, onNavLift = null, gear = null }) {
  const side = mapEl.querySelector('.side');
  const pick = mapEl.querySelector('.pick');
  const tabs = el(`<div class="seg modetabs" role="tablist">${MODE_TABS.map(([id, label]) => `<button type="button" role="tab" data-mode="${id}">${t(label)}</button>`).join('')}</div>`);
  side.insertBefore(tabs, side.firstChild);
  const starsBox = el('<div class="pkstars" id="pkStars"></div>');
  pick.insertBefore(starsBox, pick.querySelector('.bestline'));
  const pane = el('<div class="modepane" id="modePane" hidden></div>');
  pick.insertBefore(pane, pick.firstChild);
  const list = el('<div class="list modelist" id="modeList" hidden></div>');
  side.insertBefore(list, pick);
  // 1 Dec 2026: the gear toggle (Ski · Twin-Tip · Snowboard), always in view on every tab: in the map's header, next to «Weiderfueren»
  // (the side column has no room left: at 1180x820 the piste list was only 42 px high, a row there squeezed it to nothing)
  const gearRow = gear ? el(`<div class="gearrow hdr"><span class="gl">${t('Ausrüstung')}</span>${gearSegHtml('segGear', gear.get())}</div>`) : null;
  if (gearRow) {
    const header = mapEl.querySelector('header');
    header.insertBefore(gearRow, header.querySelector('[data-act="resume"]') || header.querySelector('[data-act="credits"]'));
    gearRow.addEventListener('click', (e) => { const b = e.target.closest('[data-gear]'); if (b) { gear.set(b.dataset.gear); markGear(gearRow, gear.get()); } });
  }
  let mode = 'piste';
  const setMode = (m) => {
    mode = m;
    mapEl.dataset.mode = m;
    tabs.querySelectorAll('button').forEach((b) => { b.classList.toggle('on', b.dataset.mode === m); b.setAttribute('aria-selected', b.dataset.mode === m ? 'true' : 'false'); });
    pane.hidden = m === 'piste';
    list.hidden = m !== 'freeride';
  };
  tabs.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b && b.dataset.mode !== mode) { setMode(b.dataset.mode); onMode(b.dataset.mode); } });
  setMode('piste');
  return {
    get mode() { return mode; },
    setMode,
    /** 1 Dec 2026: the gear toggle shows the current gear (after a pick elsewhere). */
    refreshGear() { if (gearRow && gear) markGear(gearRow, gear.get()); },
    /** Stars, goals and the lock of the picked piste. */
    showPiste({ challenge, mask, lock, resortStars }) {
      const goals = challenge ? starGoals(challenge, mask) : '';
      const lockLine = lock && !lock.open ? `<div class="lock">${t('🔒 Gespaart: {need} ★ an dësem Skigebitt maachen se op (du hues {have}).', { need: lock.need, have: lock.have })}</div>` : '';
      starsBox.innerHTML = `<div class="starline">${starRow(mask)}<span class="m">${t('{n} ★ hei', { n: resortStars })}</span></div>${goals}${lockLine}`;
    },
    /** The park pane. */
    showPark({ layout, best, ready }) {
      if (!layout) { pane.innerHTML = `<p class="m">${t('Dëst Skigebitt huet nach kee Snowpark.')}</p>`; return; }
      const k = layout.kickers.map((x) => x.size).join(' ');
      pane.innerHTML = `<h2><span class="chip park"></span>${esc(layout.name)}</h2>
        <div class="facts">${t('{len} m · Sprongschanzen {k} · {rails} Rails · {boxes} Boxen', { len: Math.round(layout.len), k, rails: layout.rails.filter((r) => r.kind === 'rail').length, boxes: layout.rails.filter((r) => r.kind === 'box').length })}${layout.pipe ? ` · ${t('Halfpipe')}` : ''}</div>
        <div class="bestline">${best ? t('Bescht Punkten: <b>{n}</b>', { n: fmtPts(best) }) : t('Nach keng Punkten hei.')}</div>
        <div class="how">${t('An der Luucht: <b>steieren</b> oder <b>U / O</b> = dréinen (180 bis 1080), <b>Trick</b> halen oder <b>1 2 3 4</b> = Grab, <b>B</b> = Backflip, Trick + <b>erop / erof</b> = Flip. Looss d\'Tast lass: den Dréi gëtt eleng fäerdeg. Op Rails a Boxen rutschen; steieren = quer. Propper landen fir Kombo-Punkten.')}</div>
        <div class="status" id="parkStatus">${ready ? t('Prett.') : t('Park gëtt gelueden …')}</div>
        <button type="button" class="btn primary big" id="parkStart" ${ready ? '' : 'disabled'}>${t('Start Snowpark')}</button>`;
      pane.querySelector('#parkStart').addEventListener('click', (e) => { if (!e.currentTarget.disabled) onParkStart(); });
    },
    parkReady(ready) { const b = pane.querySelector('#parkStart'); if (b) { b.disabled = !ready; pane.querySelector('#parkStatus').textContent = ready ? t('Prett.') : t('Park gëtt gelueden …'); } },
    /** The free ride pane and the lift list. */
    showFree({ lifts, selected, ready }) {
      if (!list.childElementCount) {
        const sorted = [...lifts.list].sort((a, b) => b.top.y - a.top.y);
        list.innerHTML = `<div class="grp">${t('Bei e Lift ({n})', { n: sorted.length })}</div>${sorted.map((l) => `<button type="button" class="prow lrow" data-lift="${l.id}"><span class="chip lift"></span><span class="n">${esc(listName(l))}</span><span class="m" title="${t('uewen')}">↑ ${Math.round(l.top.y)} m</span></button>`).join('')}`;
        list.addEventListener('click', (e) => { const b = e.target.closest('[data-lift]'); if (b) onPickLift(lifts.byId.get(b.dataset.lift)); });
      }
      // R8b: the picked lift's row in view (scrolled inside the list only, after the layout: scrollIntoView ran before it and scrolled nothing)
      list.querySelectorAll('.lrow').forEach((b) => {
        const on = !!selected && b.dataset.lift === selected.id;
        b.classList.toggle('sel', on);
        if (on) requestAnimationFrame(() => { const top = b.getBoundingClientRect().top - list.getBoundingClientRect().top + list.scrollTop; if (top < list.scrollTop || top + b.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = Math.max(0, top - (list.clientHeight - b.offsetHeight) / 2); });
      });
      pane.innerHTML = `<h2><span class="chip lift"></span>${selected ? esc(localName(selected.name)) : t('Fräi fueren')}</h2>
        <div class="facts">${selected ? t('{kind} · ënnen {bottom} m · uewen {top} m · {len} m laang', { kind: kindName(selected.kind, selected.sub), bottom: Math.round(selected.bottom.y), top: Math.round(selected.top.y), len: Math.round(selected.len) }) : t('Tipp op e Lift op der Kaart oder an der Lëscht.')}</div>
        <div class="how">${t('Keng Auer: fuer vu Pist zu Pist an och nieft de Pisten. Ënnen um Lift: <b>Astegen</b> (L / Enter). Och uewen: <b>Erof</b> (net bei all Lift). Op der Pist: e Startpaart = eng Challenge.')}</div>
        <div class="status" id="freeStatus">${selected ? (ready ? t('Prett.') : t('Gëtt gelueden …')) : ''}</div>
        <div class="acts freeacts"><button type="button" class="btn primary big" id="freeStart" ${selected && ready ? '' : 'disabled'}>${t('Bei de Lift')}</button>${selected && selected.down && onFreeDown ? `<button type="button" class="btn big" id="freeDown" ${ready ? '' : 'disabled'} title="${t("Uewen op d'Statioun, fir erof ze fueren")}">⬇ ${t('Erof')}</button>` : ''}${selected && onNavLift ? `<button type="button" class="btn big" id="freeNav">🧭 ${t('Navigéieren')}</button>` : ''}</div>`;
      pane.querySelector('#freeStart').addEventListener('click', (e) => { if (!e.currentTarget.disabled) onFreeStart(); });
      const nv = pane.querySelector('#freeNav');               // 29 Nov: the route to this lift (Navigatioun)
      if (nv) nv.addEventListener('click', () => onNavLift(selected));
      const down = pane.querySelector('#freeDown');            // ride down: to the top station's descent mat
      if (down) down.addEventListener('click', (e) => { if (!e.currentTarget.disabled) onFreeDown(); });
    },
    /** Round 6: the ski types (the Skier tab). */
    showSkis(opts) {
      pane.innerHTML = `<h2>${t('Skier')}</h2>${skiCardsHtml(opts)}`;
      bindSkiCards(pane, opts);
    },
    /** 28 Nov 2026: the goals and badges of this ski area, the daily challenge (the Ziler tab). opts = { progress, rid, areaName, extra }. */
    showGoals(opts) {
      pane.innerHTML = goalsPaneHtml(opts);
      const dc = pane.querySelector('.dailycard');
      if (dc && onDaily && !dc.classList.contains('done')) {            // 29 Nov: a tap on today's card shows the target on the map
        dc.classList.add('tappable'); dc.setAttribute('role', 'button'); dc.setAttribute('tabindex', '0');
        dc.querySelector('.dm').insertAdjacentHTML('beforeend', `<span class="dshow">${t('Op der Kaart weisen →')}</span>`);
        dc.addEventListener('click', () => onDaily());
        dc.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onDaily(); } });
      }
      const box = pane.querySelector('#dBoard');
      if (box) mountDailyBoard(box.querySelector('[data-dboard]'), { day: box.dataset.day, type: box.dataset.type });      // the day's board (top 10 + your place; guests: a hint)
      const dist = pane.querySelector('#distBoard');
      if (dist) mountDistanceBoard(dist.querySelector('[data-distboard]'), { rid: dist.dataset.rid, areaName: opts.areaName(dist.dataset.rid), progress: opts.progress });      // Wäitste Skifuerer: top 20 + your place
    },
    freeReady(ready) { const b = pane.querySelector('#freeStart'); const d = pane.querySelector('#freeDown'); const st = pane.querySelector('#freeStatus'); if (b && st && st.textContent) { b.disabled = !ready; if (d) d.disabled = !ready; st.textContent = ready ? t('Prett.') : t('Gëtt gelueden …'); } },
  };
}

/** Extra HTML for the finish card of a timed run: the stars of this run, the new ones, what is left. */
export function finishStarsHtml({ challenge, runMask, totalMask, gained, unlocked }) {
  if (!challenge) return '';
  const lines = [];
  if (gained) lines.push(`<div class="new">${starCount(gained) === 1 ? t('Neie Stär!') : t('{n} nei Stären!', { n: starCount(gained) })}</div>`);
  for (const u of unlocked || []) lines.push(`<div class="new">${t('Op: {name}', { name: esc(u) })}</div>`);
  return `<div class="finstars">${starRow(totalMask, 'big')}${lines.join('')}${starGoals(challenge, runMask)}</div>`;
}

/** The park finish card: points, best, the best tricks; again / map. */
export function showParkFinish(root, { name, points, best, improved, tricks, assisted, onAgain, onMap, onFree = null }) {
  const top = [...tricks].sort((a, b) => b.points - a.points).slice(0, 5);
  const c = el(`<div class="card" id="finishCard" role="dialog" aria-label="${t('Snowpark Resultat')}">
    <h2><span class="chip park"></span>${esc(name)}</h2>
    <div class="time">${fmtPts(points)} <small>${t('Punkten')}</small></div>
    ${improved && !assisted ? `<div class="new">${t('Neie Rekord!')}</div>` : ''}
    ${assisted ? `<div class="warn">${t('Automatesch gefuer: dës Punkten zielen net.')}</div>` : ''}
    <div class="rows"><span>${t('Bescht')}</span><span>${best ? fmtPts(best) : '–'}</span><span>${t('Tricks')}</span><span>${tricks.length}</span></div>
    ${top.length ? `<ol class="tricks">${top.map((tr) => `<li><b>${esc(tr.name)}</b> <span>${QUALITY_LABEL[tr.quality]}</span> <span class="m">+${fmtPts(tr.points)}${tr.combo > 1 ? ` (x${tr.combo})` : ''}</span></li>`).join('')}</ol>` : `<p class="m">${t('Keen Trick gelant. Probéier eng Schanz!')}</p>`}
    <div class="acts">${onFree ? `<button type="button" class="btn primary" data-a="free">${t('Weider fräi fueren')}</button>` : ''}<button type="button" class="btn${onFree ? '' : ' primary'}" data-a="again">${t('Nach eng Kéier')}</button><button type="button" class="btn ghost" data-a="map">${t('Pistekaart')}</button></div>
  </div>`);
  root.appendChild(c);
  const on = { again: onAgain, map: onMap, free: onFree };
  c.querySelectorAll('[data-a]').forEach((b) => b.addEventListener('click', () => { c.remove(); on[b.dataset.a](); }));
  return { el: c, close() { c.remove(); } };
}

/** The free ride HUD block (under the piste name): the day clock, distance, vertical, lifts; and the lift button. */
export function createFreeHud(hudEl, { onLift, onSkis = null }) {
  const box = el('<div class="freehud" id="freeHud" hidden><div class="day" id="fDay"></div><div class="fstats" id="fStats"></div></div>');
  hudEl.querySelector('.tl').appendChild(box);
  const lift = el('<button type="button" class="liftbtn" id="liftBtn" hidden>⬆ <span></span><kbd class="key">L</kbd></button>');
  hudEl.appendChild(lift);
  lift.addEventListener('click', (e) => { e.currentTarget.blur(); onLift(); });
  // round 6: at a lift station the skis can be changed (a small card)
  // 1 Dec 2026: and standing still (or very slow) anywhere: the button shows the gear (🎿 Ski / Twin-Tip, 🏂 Board) and opens the gear
  // card; never while riding (no extra button on the riding screen)
  const skiBtn = el(`<button type="button" class="skibtn" id="skiSwap" hidden aria-label="${t('Ausrüstung wiesselen (H)')}">🎿 Ski</button>`);
  hudEl.appendChild(skiBtn);
  skiBtn.addEventListener('click', (e) => { e.currentTarget.blur(); if (onSkis) onSkis(); });
  let atLift = false, still = false;
  const syncSki = () => { skiBtn.hidden = !(atLift || still); skiBtn.classList.toggle('alone', !atLift); };
  return {
    /** Standing still / slow on the snow (host.js hudTick) and the gear's label. */
    gear({ slow, label }) { if (label && skiBtn.textContent !== label) skiBtn.textContent = label; if (still !== !!slow) { still = !!slow; syncSki(); } },
    show(v) { box.hidden = !v; if (!v) { lift.hidden = true; atLift = false; still = false; syncSki(); } },
    set({ hour, stats, fixedTime }) {
      box.querySelector('#fDay').textContent = `${fixedTime ? '' : '🕘 '}${formatHour(hour)}`;
      box.querySelector('#fStats').textContent = `${(stats.distance / 1000).toFixed(1)} km · ↓ ${Math.round(stats.vertical)} m · ${t(stats.lifts === 1 ? '{n} Lift' : '{n} Liften', { n: stats.lifts })}`;
    },
    lift(liftObj, down = false) {
      lift.hidden = !liftObj; lift.classList.toggle('down', !!(liftObj && down));
      if (liftObj) { lift.firstChild.textContent = down ? '⬇ ' : '⬆ '; lift.querySelector('span').textContent = down ? t('Erof: {name}', { name: localName(liftObj.name) }) : t('Astegen: {name}', { name: localName(liftObj.name) }); }
      atLift = !!liftObj; syncSki();
    },
  };
}

/** The park HUD line: points and the open combo. */
export const parkHudText = (judge) => `${t('{n} Punkten', { n: fmtPts(judge.score) })}${judge.combo > 1 ? ` · ${t('Kombo x{n}', { n: judge.combo })}` : ''}`;
export const trickToast = (ev) => `${ev.name} · ${QUALITY_LABEL[ev.quality]} +${fmtPts(ev.points)}${ev.combo > 1 ? ` (x${ev.combo})` : ''}`;

/* ---------------- round 6 ---------------- */
const dots = (n) => `${'●'.repeat(n)}${'○'.repeat(5 - n)}`;
/** A ski drawn in CSS: the base colour, its pattern, the tips (twin: both ends), its width / length. */
export function skiDrawing(look) {
  const hex = (n) => '#' + n.toString(16).padStart(6, '0');
  const a = hex(look.art);
  const pat = {
    stripe: `linear-gradient(${a}, ${a}) 10% 50% / 62% 22% no-repeat`,
    chevron: `repeating-linear-gradient(60deg, transparent 0 9px, ${a} 9px 13px)`,
    race: `linear-gradient(${a}, ${a}) 0 22% / 100% 16% no-repeat, linear-gradient(${a}, ${a}) 0 78% / 100% 16% no-repeat`,
    dots: `radial-gradient(circle, ${a} 30%, transparent 34%) 0 0 / 14px 100%`,
    zigzag: `repeating-linear-gradient(-55deg, transparent 0 8px, ${a} 8px 12px)`,
  }[look.pattern] || 'none';
  if (look.board) return `<span class="skidraw board" style="--base:${hex(look.base)};--tip:${hex(look.tip)}"><i style="background:linear-gradient(${a}, ${a}) 50% 50% / 64% 26% no-repeat, var(--base)"></i></span>`;
  return `<span class="skidraw${look.twin ? ' twin' : ''}" style="--base:${hex(look.base)};--tip:${hex(look.tip)};--len:${Math.round(look.length * 88)}%;--wid:${Math.round(10 * look.width)}px"><i style="background:${pat}, var(--base)"></i></span>`;
}
/** The ski cards: drawing, name, handling, the unlock (with progress) and the pick button. opts = { stats, selected } */
export function skiCardsHtml({ stats, selected, goofy = false, onStance = null }) {
  return `<p class="m fairnote">${t('Zäitleef (Challengen, Bestenlëschten), Snowpark-Punkten an Online-Rennen: all Ski an de Snowboard fuere gläich (All-Mountain), fir datt et fair bleift. Beim fräie Fueren mécht de Ski den Ënnerscheed.')}</p>
  <div class="skis">${SKI_TYPES.map((sk) => {
    const u = skiUnlock(sk, stats);
    const on = sk.id === selected;
    const need = u.parts.map((p) => `<span class="${p.done ? 'ok' : ''}">${esc(t(p.label))}: ${p.have} / ${p.need} ${esc(t(p.unit))}</span>`).join('');
    return `<div class="skicard${on ? ' sel' : ''}${u.open ? '' : ' locked'}" data-ski="${sk.id}">
      ${skiDrawing(sk.look)}
      <div class="sk"><b>${esc(t(sk.name))}</b> <span class="m">${esc(t(sk.short))}</span></div>
      <div class="sktext">${esc(t(sk.text))}</div>
      ${sk.board && u.open && onStance ? stanceHtml(goofy) : ''}
      <div class="bars">${Object.entries(sk.bars).map(([k, v]) => `<span>${t(BAR_LABEL[k])} <i>${dots(v)}</i></span>`).join('')}</div>
      ${u.open ? `<button type="button" class="btn${on ? ' primary' : ''}" data-pick="${sk.id}" ${on ? 'disabled' : ''}>${on ? t('Gewielt') : t('Wielen')}</button>` : `<div class="lock">🔒 ${esc(unlockText(sk, t, locale()))}</div><div class="need">${need}</div>`}
    </div>`;
  }).join('')}</div>`;
}
/** 28 Nov 2026: the stance choice on the snowboard card: regular (left foot forward) or goofy (right foot forward). */
const stanceHtml = (goofy) => `<div class="stance" role="group" aria-label="${t('Stand')}"><span class="m">${t('Stand')}</span>
  <button type="button" class="btn${goofy ? '' : ' primary'}" data-stance="regular" aria-pressed="${goofy ? 'false' : 'true'}">${t('Regulär · lénke Fouss vir')}</button>
  <button type="button" class="btn${goofy ? ' primary' : ''}" data-stance="goofy" aria-pressed="${goofy ? 'true' : 'false'}">${t('Goofy · rietse Fouss vir')}</button></div>`;
export function bindSkiCards(root, { onPick, onStance = null }) {
  if (onStance) root.querySelectorAll('[data-stance]').forEach((b) => b.addEventListener('click', () => onStance(b.dataset.stance === 'goofy')));
  root.querySelectorAll('[data-pick]').forEach((b) => b.addEventListener('click', () => { if (!b.disabled) onPick(b.dataset.pick); }));
}
/** 1 Dec 2026: the small gear card (standing still / at a lift): Ski · Twin-Tip · Snowboard in one tap, «Méi Ski» opens the ski card. */
export function showGearCard(root, { current, onPick, onMore, onClose }) {
  const c = el(`<div class="card gearcard" id="gearCard" role="dialog" aria-label="${t('Ausrüstung')}"><h2>${t('Ausrüstung')}</h2>${gearSegHtml('gearPick', current)}
    <div class="acts"><button type="button" class="btn" data-a="more">${t('Méi Ski …')}</button><button type="button" class="btn ghost" data-a="close">${t('Zou')}</button></div></div>`);
  root.appendChild(c);
  let closed = false;
  const close = () => { if (closed) return; closed = true; c.remove(); if (onClose) onClose(); };
  c.querySelector('#gearPick').addEventListener('click', (e) => { const b = e.target.closest('[data-gear]'); if (b) { onPick(b.dataset.gear); close(); } });
  c.querySelector('[data-a="more"]').addEventListener('click', () => { close(); onMore(); });
  c.querySelector('[data-a="close"]').addEventListener('click', close);
  return { el: c, close };
}
/** The ski card at a lift station (an overlay; picking closes it). */
export function showSkiCard(root, opts) {
  const c = el(`<div class="card skicardbox" id="skiCard" role="dialog" aria-label="${t('Ski wielen')}"><h2>${t('Ski wielen')}</h2>${skiCardsHtml(opts)}<div class="acts"><button type="button" class="btn ghost" data-a="close">${t('Zou')}</button></div></div>`);
  root.appendChild(c);
  const close = () => { c.remove(); if (opts.onClose) opts.onClose(); };
  bindSkiCards(c, { onPick: (id) => { opts.onPick(id); close(); }, onStance: opts.onStance ? (g) => { opts.onStance(g); close(); } : null });
  c.querySelector('[data-a="close"]').addEventListener('click', close);
  return { el: c, close };
}

/** The lift ride panel: the lift, time to the top, Iwwersprangen and the view toggle. */
export function createRideHud(hudEl, { onSkip, onView, onMap = null, onMid = null }) {
  const box = el(`<div class="ridehud" id="rideHud" hidden><div class="rl"><b id="rName"></b><span class="m" id="rLeft"></span></div>
    <div class="rbar"><i id="rBar"></i></div>
    <div class="rb"><button type="button" class="btn" id="rView" aria-label="${t('Vue wiesselen (V)')}">👁 ${t('Vue')}</button>${onMap ? `<button type="button" class="btn" id="rMap" aria-label="${t('Pistekaart (M)')}">🗺 ${t('Kaart')}</button>` : ''}<button type="button" class="btn primary" id="rSkip" aria-label="${t('Iwwersprangen (Enter)')}">⏭ ${t('Iwwersprangen')}</button></div></div>`);
  hudEl.appendChild(box);
  // 28 Nov 2026: at a mid station the choice "Hei erausgoen" / "Weiderfueren" (big buttons; keeps riding if nobody answers)
  const mid = el(`<div class="midchoice" id="midChoice" role="group" aria-label="${t('Tëschestatioun')}" hidden><div class="mt"><b id="mdTitle"></b><span id="mdLeft"></span></div>
    <div class="mb"><button type="button" class="btn big" id="midOut" aria-label="${t('Hei erausgoen (X)')}">${t('Hei erausgoen')} <kbd class="key">X</kbd></button><button type="button" class="btn big primary" id="midStay" aria-label="${t('Weiderfueren (K)')}">${t('Weiderfueren')} <kbd class="key">K</kbd></button></div></div>`);
  hudEl.appendChild(mid);
  if (onMap) box.querySelector('#rMap').addEventListener('click', (e) => { e.currentTarget.blur(); onMap(); });
  if (onMid) for (const [id, c] of [['midOut', 'out'], ['midStay', 'stay']]) mid.querySelector('#' + id).addEventListener('click', (e) => { e.currentTarget.blur(); onMid(c); });
  box.querySelector('#rSkip').addEventListener('click', (e) => { e.currentTarget.blur(); onSkip(); });
  box.querySelector('#rView').addEventListener('click', (e) => { e.currentTarget.blur(); onView(); });
  return {
    /** The mid station choice (ride.mid, or null to hide it). */
    mid(m) {
      mid.hidden = !m;
      if (!m) return;
      mid.querySelector('#mdTitle').textContent = m.kind === 'chain' ? t('Tëschestatioun · {name}', { name: localName(m.name) }) : t('Statioun · {name}', { name: localName(m.name) });
      mid.querySelector('#mdLeft').textContent = m.at ? t('de Zuch steet · weider no {n} s', { n: Math.ceil(m.left) }) : t('nach {n} s', { n: Math.ceil(m.left) });
      mid.querySelector('#midOut').classList.toggle('sel', m.choice === 'out');
      mid.querySelector('#midStay').classList.toggle('sel', m.choice !== 'out');
    },
    show(lift) { if (!lift) mid.hidden = true; box.hidden = !lift; if (lift) box.querySelector('#rName').textContent = `${kindName(lift.kind, lift.sub)} ${localName(lift.name)}`; },
    set({ left, share, view, down = false }) {
      const m = Math.floor(left / 60), sec = Math.ceil(left % 60);
      box.querySelector('#rLeft').textContent = left > 0.5 ? `${t('nach {time} bis {where}', { time: `${m ? `${m} min ` : ''}${sec} s`, where: down ? t('ënnen') : t('uewen') })} · ${view === 'window' ? t('Fënster') : t('Vu baussen')}` : down ? t('Ënnen!') : t('Uewen!');
      box.querySelector('#rBar').style.transform = `scaleX(${Math.max(0, Math.min(1, share)).toFixed(3)})`;
    },
  };
}

/** The challenge prompt when the skier rides into a start gate (not blocking: it goes away when he skis on). */
export function createChallengePrompt(hudEl, { onStart, onNo }) {
  const box = el(`<div class="chprompt" id="chPrompt" hidden role="dialog" aria-label="${t('Challenge')}"><div class="t" id="chText"></div><div class="g m" id="chGoal"></div>
    <div class="acts"><button type="button" class="btn primary" id="chStart">${t('Start (Enter)')}</button><button type="button" class="btn ghost" id="chNo">${t('Nee')}</button></div></div>`);
  hudEl.appendChild(box);
  let current = null;
  box.querySelector('#chStart').addEventListener('click', (e) => { e.currentTarget.blur(); if (current) onStart(current); });
  box.querySelector('#chNo').addEventListener('click', (e) => { e.currentTarget.blur(); if (current) onNo(current); });
  return {
    get current() { return current; },
    show(marker, { mask = 0, goal = '' } = {}) {
      current = marker;
      box.hidden = !marker;
      if (!marker) return;
      box.querySelector('#chText').innerHTML = marker.park ? t('Snowpark: <b>{name}</b> → Start?', { name: esc(localName(marker.name)) }) : t('Challenge: <b>{name}</b> {stars} → Start?', { name: esc(localName(marker.name)), stars: starRow(mask) });
      box.querySelector('#chGoal').textContent = goal;
    },
  };
}
