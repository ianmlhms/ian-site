/* The small card that explains the camera: one row each for moving, turning and zooming, in the words of the device in hand
 * (fingers, or mouse and keys). A row is ticked off when the player has done it; done or closed, the card never comes back by itself. */
import { esc } from './dom.js';
import { icon } from './icons.js';

const KEY = 'findel_controls_v1', ROWS = ['move', 'turn', 'zoom'], ENOUGH = { move: 60, turn: 0.35, zoom: 0.25 };   // metres, radians, log of the distance
const LEAVE_MS = 1400;

export function createControlsCard({ root, t, storage = globalThis.localStorage, mouse = matchMedia('(hover: hover) and (pointer: fine)') }) {
  let node = null, timer = 0; const sum = { move: 0, turn: 0, zoom: 0 };
  const seen = () => { try { return storage.getItem(KEY) === '1'; } catch { return false; } };
  const remember = () => { try { storage.setItem(KEY, '1'); } catch { /* it only shows again next time */ } };
  function hide() { clearTimeout(timer); timer = 0; node?.remove(); node = null; }
  function draw() {
    const way = mouse.matches ? 'keys' : 'touch';
    node.innerHTML = `<b>${esc(t('controls.title'))}</b><button type="button" class="fi-camcard-x" aria-label="${esc(t('controls.close'))}">×</button>
      <ul>${ROWS.map((id) => `<li data-row="${id}"${sum[id] >= ENOUGH[id] ? ' class="done"' : ''}>${icon('check')}<span><b>${esc(t(`controls.${id}`))}</b> ${esc(t(`controls.${way}.${id}`))}</span></li>`).join('')}</ul>`;
    node.querySelector('button').addEventListener('click', () => { remember(); hide(); });
  }
  return {
    show() { if (seen() || node) return; for (const id of ROWS) sum[id] = 0; node = document.createElement('div'); node.className = 'fi-camcard'; draw(); root.appendChild(node); },
    hide,
    relabel() { if (node) draw(); },
    /** the player moved the camera: kind and how much */
    did(kind, amount) {
      if (!node || !(kind in sum)) return;
      sum[kind] += Math.abs(amount) || 0;
      if (sum[kind] >= ENOUGH[kind]) node.querySelector(`[data-row="${kind}"]`).classList.add('done');
      if (!timer && ROWS.every((id) => sum[id] >= ENOUGH[id])) { remember(); timer = setTimeout(hide, LEAVE_MS); }
    },
  };
}
