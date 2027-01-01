/* The board of the day: prepared, but off. How to switch it on: scripts/dagesstreck-v1.sql. While it is off nothing on the screen mentions it. */
import { GEN } from './day.js';
import { packLog } from './race.js';

export const BOARD_ON = false;
// shortcut: the bridge of Ski Alpen is loaded without a content hash; add pb/ski/modes to this page's import map when the board is switched on
const BRIDGE = '/pb/ski/modes/daily-board.js';
const ready = BOARD_ON ? import(BRIDGE).then(({ createRpc, readBoard }) => ({ bridge: createRpc({ prefix: 'dages' }), readBoard })) : null;

/** The ten best of a day as { rows: [{ rank, name, value, me }], total, me }, or null (off, signed out, offline). Sends `run` first if it is given. */
export async function boardOf(day, run = null) {
  if (!ready) return null;
  try {
    const { bridge, readBoard } = await ready;
    if (bridge.standalone) return null;
    if (run) await bridge.rpc('dagesstreck_submit', { p_day: day, p_gen: GEN, p_value: run.ms, p_splits: run.splits, p_log: packLog(run.log) });
    return readBoard(await bridge.rpc('dagesstreck_board', { p_day: day }), 'time');
  } catch (error) { console.warn('[dagesstreck] no board', error); return null; }
}
