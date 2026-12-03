/* The guide of the daily challenge "Dagesfuerderung" (29 Nov 2026; pure: no THREE, no DOM, Node-testable).
 * The challenge itself (modes/daily.js) says WHAT; this says WHERE: the next target of today's challenge in the ski area the player is in,
 * how far it is, which way to turn, the short progress text for the HUD chip and the words of the intro card.
 *   time   the start gate of the piste
 *   combo  the bottom station of the lift, then (lift ridden) the start gate of the piste
 *   stars  the start gate of the nearest open piste that still misses a star (kept until it is full or the player moves on)
 * Everything the game knows comes in as small callbacks (createGuide), so the same code runs in the checks. */
import { dailyText, dailyProgress, dailyDone } from './daily.js';
import { t, locale, localName } from '../i18n.js';

export const NEAR_GATE_M = 45;                          // within this many metres of the target: "du bass do" (the Start button shows)
const FULL_MASK = 7;
const ARROW_DEG = 360;

const kmNum = (m) => (m / 1000).toLocaleString(locale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 });   // 1,2 (lb) / 1.2 (en)
/** Metres as the chip shows them: "340 m", "1,2 km" (Luxembourgish decimal comma). */
export function distText(m) {
  if (!Number.isFinite(m)) return '';
  if (m < 1000) return `${Math.max(0, Math.round(m / 10) * 10)} m`;
  return `${kmNum(m)} km`;
}
/** m:ss of a time in ms. */
export const clockText = (ms) => { const s = Math.floor(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
/** Piste length as "1,2 km". */
export const kmText = (m) => `${kmNum(m)} km`;

/** The angle (degrees, clockwise from straight ahead) from a viewer at (x, z) looking along `yaw` (rad, x east, z south) to (tx, tz). */
export function relativeDeg(x, z, yaw, tx, tz) {
  const a = Math.atan2(tz - z, tx - x) - yaw;
  const wrapped = Math.atan2(Math.sin(a), Math.cos(a));
  return Math.round((wrapped * 180) / Math.PI * 10) / 10 % ARROW_DEG;
}

/** The guide of one ski area for today's challenge `ch` (null when the challenge is of another area: then only the texts work).
 *  deps = { rid, pistes (list of pistes with id / name / diff / length), hash5, gateOf(piste) -> {x,z,heading}, liftOf(key) -> { lift, spot } | null,
 *           maskOf(piste) -> star mask, isOpen(piste) -> bool, areaName } */
export function createGuide(ch, deps) {
  const { rid, pistes, hash5, gateOf, liftOf, maskOf, isOpen, areaName } = deps;
  const here = !!ch && ch.rid === rid;
  const byKey = new Map();
  for (const p of pistes) byKey.set(hash5(p.id), p);
  const piste = ch && ch.pisteKey ? byKey.get(ch.pisteKey) || null : null;
  let liftMemo;                                   // looked up on first use (the game's lift net may not be built when the guide is made)
  const getLift = () => { if (liftMemo === undefined) liftMemo = here && ch.type === 'combo' ? liftOf(ch.liftKey) : null; return liftMemo; };
  let starPiste = null;

  const gateTarget = (p, why) => { const g = gateOf(p); return { kind: 'gate', x: g.x, z: g.z, heading: g.heading, piste: p, lift: null, why }; };
  const missing = (p) => p.id !== 'park' && isOpen(p) && (maskOf(p) & FULL_MASK) !== FULL_MASK;
  const pickStar = (pos) => {
    let best = null, bd = Infinity;
    for (const p of pistes) {
      if (!missing(p) || p.length < 380) continue;
      const g = gateOf(p), d = Math.hypot(g.x - pos.x, g.z - pos.z);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  };

  const guide = {
    ch, here, piste, get lift() { return getLift(); },
    /** The next target (or null: nothing to go to, the challenge is done / the data is missing). */
    next(progress, pos) {
      if (!here || dailyDone(progress, ch.day)) return null;
      const pr = dailyProgress(progress, ch);
      if (ch.type === 'time') return piste ? gateTarget(piste, 'run') : null;
      if (ch.type === 'combo') {
        if (pr.step < 1) { const lift = getLift(); return lift ? { kind: 'lift', x: lift.spot.x, z: lift.spot.z, heading: lift.spot.heading, piste: null, lift: lift.lift, why: 'lift' } : null; }
        return piste ? gateTarget(piste, 'run') : null;
      }
      if (!starPiste || !missing(starPiste)) starPiste = pickStar(pos || { x: 0, z: 0 });
      return starPiste ? gateTarget(starPiste, 'run') : null;
    },
    /** Forget the remembered star piste (after a run, a teleport): the next call picks the nearest again. */
    refresh() { starPiste = null; },
    /** Where the player should be put when he comes in through "Lass fueren": the first target. */
    startSpot(progress, pos) { return guide.next(progress, pos); },
    /** "Lift ✓ · Pist 0/1", "Stäre 2/6", "Pist 0/1". */
    progressText(progress) {
      const pr = dailyProgress(progress, ch);
      if (pr.done) return t('Gemaach ✓');
      if (ch.type === 'stars') return t('Stäre {have}/{need}', { have: pr.have, need: pr.need });
      if (ch.type === 'combo') return t('Lift {mark} · Pist 0/1', { mark: pr.step >= 1 ? '✓' : '0/1' });
      return t('Pist 0/1');
    },
    /** The headline of the chip: "Dagesfuerderung: Sponda FIS ënner 1:31 · 1,2 km". */
    title() {
      if (!ch) return t('Dagesfuerderung');
      const area = areaName(ch.rid);
      if (ch.type === 'time') return t('Dagesfuerderung: {piste} ënner {time}', { piste: localName(ch.pisteName), time: clockText(ch.targetMs) }) + (piste ? ` · ${kmText(piste.length)}` : '');
      if (ch.type === 'combo') return t('Dagesfuerderung: Lift {lift} + Pist {piste}', { lift: localName(ch.liftName), piste: localName(ch.pisteName) });
      return t('Dagesfuerderung: {n} nei Stären · {area}', { n: ch.n, area });
    },
    /** The intro card: { head, lines[], go } in plain Luxembourgish. */
    intro(progress) {
      const area = areaName(ch.rid);
      const lines = [];
      if (ch.type === 'time') {
        lines.push(t("Fuer d'Pist <b>{piste}</b> ({where}) vum Start bis an d'Zil.", { piste: esc(localName(ch.pisteName)), where: `${esc(area)}${piste ? `, ${kmText(piste.length)}` : ''}` }));
        lines.push(t('Ziel: <b>ënner {time}</b>.', { time: clockText(ch.targetMs) }));
        lines.push(t('Et zielt eng gülteg Zäit, ouni Hëllef: bleif op der Pist a fuer duerch de Zil.'));
        lines.push(t('Fuer bis bei de Start-Paart a tipp op <b>Start</b>.'));
      } else if (ch.type === 'combo') {
        lines.push(t('<b>1.</b> Fuer mam Lift <b>{lift}</b> erop.', { lift: esc(localName(ch.liftName)) }));
        lines.push(t("<b>2.</b> Fuer duerno d'Pist <b>{piste}</b> vum Start bis an d'Zil.", { piste: esc(localName(ch.pisteName)) }));
        lines.push(t('Béid Schrëtt zielen an där Reiefolleg.'));
      } else {
        lines.push(t('Huel <b>{n} nei Stären</b> zu {area}.', { n: ch.n, area: esc(area) }));
        lines.push(t('Fuer Pisten, wou dir nach Stäre feelen: déi nootst ass markéiert. Eng Stär zielt nëmmen den éischte Kéier.'));
        lines.push(t("Fuer eng Pist vum Start bis an d'Zil a tipp op <b>Start</b>."));
      }
      const pr = dailyProgress(progress, ch);
      return { head: t('Dagesfuerderung: {text}', { text: dailyText(ch, area) }), lines, progress: guide.progressText(progress), have: pr.have, need: pr.need, go: t('Lass!') };
    },
  };
  return guide;
}

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
