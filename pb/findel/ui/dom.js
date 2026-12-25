// Tiny DOM and formatting helpers shared by the screens.
const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ESCAPES[c]);

export function el(tag, cls, html) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (html !== undefined) node.innerHTML = html;
  return node;
}

export const clockText = minutes => {
  const m = Math.max(0, Math.floor(Number(minutes) || 0));
  return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};
const groups = n => String(Math.abs(Math.round(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
export const numberText = n => `${n < 0 ? '−' : ''}${groups(Number(n) || 0)}`;
export const moneyText = n => `${numberText(n)}\u00a0€`;
export const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;

/** Departure-board letters. Only the tiles whose letter changed flip. */
export function setFlaps(host, text) {
  if (host.dataset.flap === text) return false;
  host.dataset.flap = text;
  host.setAttribute('aria-label', text);
  const chars = [...text];
  while (host.children.length > chars.length) host.lastChild.remove();
  const still = reducedMotion();
  chars.forEach((char, i) => {
    let tile = host.children[i];
    if (!tile) { tile = el('i'); tile.setAttribute('aria-hidden', 'true'); host.appendChild(tile); }
    if (tile.textContent === char) return;
    tile.textContent = char;
    tile.className = char === ' ' ? 'gap' : '';
    if (!still) {
      void tile.offsetWidth;                 // restart the flip
      tile.classList.add('flip');
    }
  });
  return true;
}
export const flaps = (text, cls = '') =>
  `<span class="fi-flaps ${cls}" role="img" aria-label="${esc(text)}">${[...String(text)].map(c => `<i aria-hidden="true"${c === ' ' ? ' class="gap"' : ''}>${esc(c)}</i>`).join('')}</span>`;
