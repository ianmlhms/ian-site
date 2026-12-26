// The round "want" signs floating over the planes: pooled elements, moved with transforms only, at most one DOM write per change.
import { el } from './dom.js';
import { icon } from './icons.js';
import { has } from '../i18n/index.js';
import { layoutPins, PIN } from './layout.js';
import { JOB_ICON } from './day.js';

const RING_STEPS = 40;
const HAND = 176, AGAIN = 40, ROW = 46;      // the hand button, one more row for the quiet button under it
const WANTS = ['land', 'stand', 'service', 'push', 'takeoff', 'fix'];
export const EVENT_ICON = Object.freeze({
  latePax: 'ev_latePax', deice: 'ev_deice', bird: 'ev_bird', bagCart: 'ev_bagCart',
  vip: 'ev_vip', sportsTeam: 'ev_sportsTeam', medPriority: 'ev_medPriority',
  schoolTerrace: 'ev_schoolTerrace', teddyBear: 'ev_teddyBear', bagJam: 'ev_bagJam',
});

export function createPins({ host, t, emit, insets }) {
  const live = new Map(), spare = [], memory = new Map();

  function make() {
    const node = el('div', 'fi-pin', `<span class="fi-lead"></span><span class="fi-dot"></span><div class="fi-tile">
      <button type="button" class="fi-want"><svg class="fi-ring" viewBox="0 0 58 58" aria-hidden="true"><rect x="3" y="3" width="52" height="52" rx="15" pathLength="${RING_STEPS}"/></svg><span class="fi-glyph"></span></button>
      <button type="button" class="fi-hand"><span></span><b></b><svg class="fi-handring" viewBox="0 0 182 54" preserveAspectRatio="none" aria-hidden="true"><rect x="2" y="2" width="178" height="50" rx="25" pathLength="100"/></svg></button><button type="button" class="fi-skip"></button><button type="button" class="fi-again" hidden>?</button><span class="fi-trouble" role="img" hidden>${icon('fix')}</span><span class="fi-edge">${icon('arrow')}</span></div>`);
    const parts = {
      node, tile: node.querySelector('.fi-tile'), want: node.querySelector('.fi-want'), hand: node.querySelector('.fi-hand'), skip: node.querySelector('.fi-skip'), again: node.querySelector('.fi-again'), trouble: node.querySelector('.fi-trouble'), left: node.querySelector('.fi-handring rect'),
      ring: node.querySelector('.fi-ring rect'), glyph: node.querySelector('.fi-glyph'), lead: node.querySelector('.fi-lead'),
      dot: node.querySelector('.fi-dot'), edge: node.querySelector('.fi-edge'), state: {}, id: null,
    };
    parts.want.addEventListener('click', () => emit('tapWant', { id: parts.id }));
    parts.hand.addEventListener('click', () => emit('tapHand', { id: parts.id }));
    parts.skip.addEventListener('click', () => emit('tapSkip', { id: parts.id }));
    parts.again.addEventListener('click', () => emit('tapHow', { id: parts.id }));
    host.appendChild(node);
    return parts;
  }

  /** write only when the value differs from the last write */
  const once = (parts, key, value, write) => { if (parts.state[key] !== value) { parts.state[key] = value; write(value); } };
  const wantLabel = (w, evKind, off) => {
    const base = w === 'fix' && evKind && has(`event.${evKind}.title`) ? t(`event.${evKind}.title`) : t(`want.${w}`);
    return off ? `${base} (${t('want.offscreen')})` : base;
  };

  function dress(parts, pin) {
    once(parts, 'none', !pin.want, v => { parts.want.hidden = v; });       // nothing to decide, but it can be flown by hand
    const want = WANTS.includes(pin.want) ? pin.want : 'fix';
    const evKind = want === 'fix' && pin.eventKind ? pin.eventKind : '';
    const optional = Boolean(want === 'fix' && pin.optional);
    const glyph = evKind && EVENT_ICON[evKind] ? EVENT_ICON[evKind] : want;
    once(parts, 'id', String(parts.id), v => { parts.node.dataset.id = v; });
    once(parts, 'want', want, v => { parts.node.dataset.want = v; });
    once(parts, 'evKind', evKind, v => { parts.node.dataset.event = v; });
    once(parts, 'optional', optional, v => { parts.node.dataset.optional = String(v); });
    once(parts, 'glyph', glyph, v => { parts.glyph.innerHTML = icon(v); });
    once(parts, 'label', `${want}|${evKind}|${Boolean(parts.state.off)}`, () => {
      parts.want.setAttribute('aria-label', wantLabel(want, evKind, Boolean(parts.state.off)));
    });
    once(parts, 'hand', `${pin.hand ?? ''}|${pin.airline ?? ''}`, () => {
      parts.hand.hidden = !pin.hand;
      if (!pin.hand) return;
      parts.hand.dataset.job = pin.hand; parts.hand.dataset.airline = pin.airline ?? '';
      parts.hand.children[0].innerHTML = icon(JOB_ICON[pin.hand]);
      parts.hand.children[1].textContent = t(`hand.${pin.hand}`);
    });
    once(parts, 'trouble', pin.trouble ?? '', v => { parts.trouble.hidden = !v; if (v) parts.trouble.setAttribute('aria-label', t(`toast.${v}`)); });
    once(parts, 'left', Math.round((pin.handLeft ?? 1) * 100), v => { parts.left.style.strokeDashoffset = String(100 - v); });
    once(parts, 'beside', Boolean(pin.want), v => { parts.node.dataset.beside = String(v); });
    once(parts, 'again', Boolean(pin.hand && pin.again), v => { parts.again.hidden = !v; parts.again.setAttribute('aria-label', t('hand.how')); });
    once(parts, 'skip', Boolean(pin.skip), v => { parts.skip.hidden = !v; parts.skip.textContent = t('hand.skip'); });
    const patience = Math.max(0, Math.min(1, pin.patience ?? 1));
    once(parts, 'ring', Math.round(patience * RING_STEPS), v => { parts.ring.style.strokeDashoffset = String(RING_STEPS - v); });
    const mood = optional ? 'calm' : patience > 0.5 ? 'ok' : patience > 0.22 ? 'warn' : 'bad';
    once(parts, 'mood', mood, v => { parts.node.dataset.mood = v; });
  }

  function place(parts, spot) {
    const x = Math.round(spot.x), y = Math.round(spot.y);
    once(parts, 'pos', `${x},${y}`, () => { parts.tile.style.transform = `translate3d(${x - PIN / 2}px, ${y - PIN / 2}px, 0)`; });
    once(parts, 'off', spot.off, v => {
      parts.node.classList.toggle('off', v);
      parts.want.setAttribute('aria-label', wantLabel(parts.state.want ?? 'fix', parts.state.evKind ?? '', v));
    });
    if (spot.off) once(parts, 'angle', `${Math.round(spot.angle * 20)},${spot.w},${spot.h}`, () => {
      const cos = Math.cos(spot.angle), sin = Math.sin(spot.angle), cx = (spot.w - PIN) / 2, cy = (spot.h - PIN) / 2;
      const reach = Math.min(spot.w / 2 / Math.max(1e-6, Math.abs(cos)), spot.h / 2 / Math.max(1e-6, Math.abs(sin))) + 12;
      parts.edge.style.transform = `translate(${Math.round(cx + cos * reach)}px,${Math.round(cy + sin * reach)}px) rotate(${spot.angle}rad)`;
    });
    // a thin lead from the tile to the plane, so a pin that was pushed aside still says whose it is
    const dx = spot.ax - x, dy = spot.ay - y, length = Math.hypot(dx, dy);
    once(parts, 'lead', spot.off ? 'none' : `${x},${y},${Math.round(spot.ax)},${Math.round(spot.ay)}`, v => {
      if (v === 'none') return;
      parts.lead.style.transform = `translate3d(${x}px, ${y}px, 0) rotate(${Math.atan2(dy, dx)}rad) scaleX(${length / 100})`;
      parts.dot.style.transform = `translate3d(${Math.round(spot.ax) - 4}px, ${Math.round(spot.ay) - 4}px, 0)`;
    });
  }

  function update(list) {
    const box = insets();
    for (const pin of list) {
      // how much room the sign takes, for the layout
      pin.w = pin.hand ? HAND + (pin.want ? PIN + 4 : 0) + (pin.again ? AGAIN : 0) : PIN;
      pin.h = pin.skip ? PIN + ROW : PIN;
    }
    const seen = new Set();
    const byId = new Map(list.map(pin => [pin.id, pin]));
    for (const spot of layoutPins(list, box, memory, box.avoid)) {
      let parts = live.get(spot.id);
      if (!parts) {
        parts = spare.pop() ?? make();
        parts.id = spot.id; parts.state = {};
        parts.node.hidden = false;
        live.set(spot.id, parts);
      }
      seen.add(spot.id);
      parts.spot = spot; parts.hand_ = Boolean(byId.get(spot.id).hand);
      dress(parts, byId.get(spot.id));
      place(parts, spot);
    }
    for (const [id, parts] of live) if (!seen.has(id)) { parts.node.hidden = true; live.delete(id); spare.push(parts); }
  }

  return {
    update,
    /** is there a job button within 22 px of this point? */
    covers(x, y) {
      for (const { spot, hand_ } of live.values()) if (hand_ && Math.abs(x - spot.cx) < spot.w / 2 + 22 && y > spot.y - PIN / 2 - 22 && y < spot.y - PIN / 2 + spot.h + 22) return true;
      return false;
    },
    relabel() { for (const parts of [...live.values(), ...spare]) parts.state = {}; },
    clear() { update([]); },
  };
}
