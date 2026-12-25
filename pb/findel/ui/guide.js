/* The guide: the tower lead, a small portrait with one short sentence that points at the one thing to tap.
 *
 *   const guide = createGuide({ root, t });            // createUI already has one: ui.guide
 *   guide.say({ id, text, target, onSkip });           // floats next to `target` (element or CSS selector), or at the bottom without one.
 *                                                      // `text` is already translated. The same id again only moves the bubble.
 *                                                      // `onSkip` (optional) adds the "skip" button.
 *   guide.clear(id);                                   // takes it away (without id: whatever is shown)
 *
 * Screens that lay the bubble out in their own page use guideHTML(t, text, { skip: true }) instead (skip button: data-a="skipGuide"). */
import { esc } from './dom.js';

/** the tower lead, painted: headset, dark uniform, yellow collar */
const PORTRAIT = '<svg class="fi-guide-face" viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="24" fill="#63b3f5"/><path d="M8 45c1-10 8-14 16-14s15 4 16 14c-10 5-22 5-32 0z" fill="#1d2430"/><path d="M19 32l5 7 5-7z" fill="#ffcb05"/><circle cx="24" cy="21" r="10.5" fill="#e8b48a"/><path d="M13 21c-1-9 4-13 11-13s12 4 11 13c-2-4-4-6-6-7-4 3-10 4-16 7z" fill="#4a2f22"/><circle cx="20" cy="22" r="1.4" fill="#15171c"/><circle cx="28" cy="22" r="1.4" fill="#15171c"/><path d="M20 27q4 3 8 0" fill="none" stroke="#15171c" stroke-width="1.5" stroke-linecap="round"/><path d="M12 22a12 12 0 0 1 24 0" fill="none" stroke="#15171c" stroke-width="2.4"/><rect x="10" y="19" width="5" height="8" rx="2.5" fill="#15171c"/><rect x="33" y="19" width="5" height="8" rx="2.5" fill="#15171c"/><path d="M13 26q1 6 8 5.5" fill="none" stroke="#15171c" stroke-width="1.6"/></svg>';

export const guideHTML = (t, text, { skip = false } = {}) => `<div class="fi-guide" role="note">${PORTRAIT}<div class="fi-guide-say"><small>${esc(t('guide.name'))}</small><p>${esc(text)}</p></div>${skip ? `<button type="button" class="fi-b quiet fi-guide-skip" data-a="skipGuide">${esc(t('guide.skip'))}</button>` : ''}</div>`;

export function createGuide({ root, t }) {
  let node = null, shown = null, marked = null, frame = 0;
  const find = target => (typeof target === 'string' ? document.querySelector(target) : target);
  function mark(element) {
    if (element === marked) return;
    marked?.classList.remove('fi-guided');
    marked = element ?? null;
    marked?.classList.add('fi-guided');
  }
  /** above the target if there is room, else below; kept inside the screen. Follows it while it moves. */
  function place() {
    if (!node) return;
    const element = find(shown.target), box = element?.getBoundingClientRect(), host = root.getBoundingClientRect();
    mark(box?.width ? element : null);
    const w = node.offsetWidth, h = node.offsetHeight, gap = 14;
    let left = (host.width - w) / 2, top = host.height - h - 90, side = 'none';
    if (box?.width) {
      side = box.top - host.top > h + gap ? 'above' : 'below';
      top = side === 'above' ? box.top - host.top - h - gap : box.bottom - host.top + gap;
      left = box.left - host.left + box.width / 2 - w / 2;
    }
    left = Math.max(8, Math.min(host.width - w - 8, left));
    node.style.transform = `translate(${Math.round(left)}px,${Math.round(Math.max(8, Math.min(host.height - h - 8, top)))}px)`;
    node.dataset.side = side;
    if (box?.width) node.style.setProperty('--fi-tail', `${Math.round(Math.max(18, Math.min(w - 18, box.left - host.left + box.width / 2 - left)))}px`);
    frame = requestAnimationFrame(place);
  }
  function clear(id) {
    if (!node || (id !== undefined && id !== shown.id)) return;
    cancelAnimationFrame(frame); node.remove(); node = null; shown = null; mark(null);
  }
  return {
    say({ id, text, target = null, onSkip = null }) {
      if (shown?.id === id && shown.text === text) { shown.target = target; return; }
      clear();
      shown = { id, text, target };
      node = document.createElement('div');
      node.className = 'fi-guide-float';
      node.setAttribute('aria-live', 'polite');
      node.innerHTML = guideHTML(t, text, { skip: Boolean(onSkip) });
      node.querySelector('.fi-guide-skip')?.addEventListener('click', () => { clear(); onSkip(); });
      root.appendChild(node);
      place();
    },
    clear,
  };
}
