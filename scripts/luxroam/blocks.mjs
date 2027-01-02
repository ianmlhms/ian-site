// node scripts/luxroam/blocks.mjs: which houses are drawn as blocks of flats or town houses (pb/lux-roam/quarters.js).
import assert from 'node:assert/strict';
import { PALETTE, STYLE, STYLE_SHOP } from '../../pb/lux-roam/building-style.js';
import { setBack } from '../../pb/lux-roam/fronts.js';
import { styleFor } from '../../pb/lux-roam/quarters.js';

const box = (w, d) => [0, 0, w, 0, w, d, 0, d];
const house = (eave, ridge, pts) => ({ id: 7, style: STYLE.house, levels: 1, eave, ridge, roof: 1, pts });
const kind = (b, character) => styleFor(b, character).style & 7;

assert.equal(kind(house(13.5, 18, box(30, 14)), 'village'), STYLE.apartment, 'a wide, high house is a block of flats');
assert.equal(kind(house(2.2, 19, box(40, 18)), 'village'), STYLE.apartment, 'a garage in the yard does not make it a cottage');
assert.equal(kind(house(13.5, 18, box(10, 12)), 'village'), STYLE.house, 'a tall, narrow house stays a house');
assert.equal(kind(house(5.5, 9, box(30, 14)), 'village'), STYLE.house, 'a low farm stays a house');
assert.equal(kind(house(4, 21, box(20, 14)), 'city'), STYLE.town, 'a tall city house is no cottage with shutters');
assert.equal(kind(house(5, 9, box(20, 14)), 'city'), STYLE.house, 'a low city house keeps its shutters');
assert.equal(styleFor(house(13.5, 18, box(30, 14)), 'village').palette, PALETTE.village);

const town = STYLE.town | STYLE_SHOP;
assert.deepEqual(setBack(town, 8), { garden: true, style: STYLE.town }, 'behind a lawn: a door and a garden instead of the shop');
assert.deepEqual(setBack(town, 0), { garden: false, style: town }, 'on the street the shop stays');
assert.deepEqual(setBack(STYLE.house, 8), { garden: false, style: STYLE.house }, 'small houses have their own rule');
console.log('blocks ok');
