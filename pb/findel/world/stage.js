/* What stands where in which state: reads the career (sim/career.js) and throws the switches in core.js. */
import { STANDS } from '../airport.js';

/** the part of the airfield of a stand (cut in scripts/findel/bake_world.py): the concrete is always there, its buildings come with the first stand in reach */
export const zoneOf = (id) => (/^Z(9|1\d)$/.test(id) ? 'cargo2' : id[0] === 'Z' ? 'cargo' : id[0] === 'G' ? 'gees' : id[0] === 'B' ? 'pier' : id[0] === 'A' ? 'gates' : '');
const ZONES = ['cargo', 'cargo2', 'gees', 'pier', 'gates'];

/** career = null shows everything (free flight, menu picture, preview) */
export function stageOf(career) {
  const owned = new Set(career ? STANDS.filter((s) => s.price === 0).map((s) => s.id) : STANDS.map((s) => s.id)), tier = career ? career.tier ?? 1 : 9;
  for (const id of career?.owned ?? []) if (id.startsWith('stand:')) owned.add(id.slice(6));
  const zones = new Set(['', ...ZONES.filter((z) => STANDS.some((s) => zoneOf(s.id) === z && (owned.has(s.id) || s.tier <= tier)))]);
  return { owned, tier, zones, bought: new Set(career?.owned ?? []), all: !career };
}

export function applyStage(slots, career, instant) {
  const st = stageOf(career), set = (name, on) => slots.set(name, on, instant);
  for (const z of ZONES) set(`zone:${z}`, st.zones.has(z));
  for (const s of STANDS) {
    const own = st.owned.has(s.id), next = !own && s.tier <= st.tier;
    set(`stand:${s.id}`, own); set(`site:${s.id}`, next); set(`bare:${s.id}`, !own && !next);
  }
  for (const name of slots.names()) if (name.startsWith('item:')) set(name, st.all || st.bought.has(name.slice(5)));
  return st;
}
