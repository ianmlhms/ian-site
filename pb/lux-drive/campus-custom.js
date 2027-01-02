/* The hand-modelled buildings of the campus that are not plain extruded parts: the registry of the custom models a baked building can ask for
 * (`custom` in campus_spec.py).  Every model: (soup, ground, building) -> nothing, or its own collision walls; it adds its faces. */
import { forum } from './campus-forum.js';
import { laml } from './campus-laml.js';
import { lmrl } from './campus-lmrl.js';
import { pool } from './campus-pool.js';

export const CUSTOM = { forum, laml, lmrl, pool };
