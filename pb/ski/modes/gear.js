/* The gear switch (1 Dec 2026; Ian: "make it more visible and easier to switch skis and between skis and snowboard"). Pure: no THREE,
 * no DOM. Three kinds of gear over the six ski types of skis.js: Ski (the last normal ski picked: All-Mountain, Carving, Race, Powder),
 * Twin-Tip (the 'park' type: rides backwards as long as you like) and Snowboard. The HTML of the three-way toggle is shared by the map's
 * start panel, the pause menu and the small gear card of the riding HUD (that card only shows standing still or at a lift). */
import { SKI_BY_ID } from './skis.js';
import { t } from '../i18n.js';

export const GEARS = Object.freeze([
  { id: 'ski', icon: '🎿', name: 'Ski' },
  { id: 'twin', icon: '⛷️', name: 'Twin-Tip' },
  { id: 'board', icon: '🏂', name: 'Snowboard' },
]);
export const GEAR_BY_ID = new Map(GEARS.map((g) => [g.id, g]));
/** m/s: switching while riding only below this (standing / very slow, on the snow), or at a lift station. */
export const GEAR_SLOW = 2.5;

/** The gear of a ski type id. */
export const gearOf = (skiId) => (skiId === 'snowboard' ? 'board' : skiId === 'park' ? 'twin' : 'ski');
/** The ski type id for a gear: the board, the twin tips or the last normal ski (lastSki, else All-Mountain). */
export function gearSkiId(gear, lastSki = 'allmountain') {
  if (gear === 'board') return 'snowboard';
  if (gear === 'twin') return 'park';
  return SKI_BY_ID.has(lastSki) && gearOf(lastSki) === 'ski' ? lastSki : 'allmountain';
}
/** The next gear in the order Ski -> Twin-Tip -> Snowboard -> Ski (the H key). */
export const nextGear = (gear) => GEARS[(GEARS.findIndex((g) => g.id === gear) + 1) % GEARS.length].id;
/** The short label of the riding HUD button. */
export const gearLabel = (gear) => { const g = GEAR_BY_ID.get(gear) || GEARS[0]; return `${g.icon} ${g.id === 'board' ? 'Board' : g.name}`; };

/** The three-way toggle (buttons with data-gear; the current one .on, aria-pressed). */
export function gearSegHtml(id, current) {
  return `<div class="seg gearseg" id="${id}" role="group" aria-label="${t('Ausrüstung')}">${GEARS.map((g) => `<button type="button" data-gear="${g.id}" title="${g.name}" aria-label="${g.name}" class="${g.id === current ? 'on' : ''}" aria-pressed="${g.id === current}"><i aria-hidden="true">${g.icon}</i><span class="gn"> ${g.name}</span></button>`).join('')}</div>`;
}
/** Marks the current gear in a toggle made by gearSegHtml. */
export function markGear(seg, current) {
  if (!seg) return;
  seg.querySelectorAll('[data-gear]').forEach((b) => { const on = b.dataset.gear === current; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
}
