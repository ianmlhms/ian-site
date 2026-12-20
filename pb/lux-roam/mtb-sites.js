/* The real landmarks that shape the world beyond the OSM geometry. Pure data and small pure functions, shared by the game and the harness.
 *   Schiessentümpel (OSM node, wikidata Q2529613): the Black Ernz drops over a staircase of three small falls into a pool; an arched stone footbridge with a wooden
 *   railing crosses the river just upstream. The other mapped waterfalls become two-step cascades. */
export const SCHIESSENTUEMPEL = Object.freeze({
  x: 1544.2, z: 5792.6,                                                                         // the lip of the falls (a river sample)
  cascade: { length: 10, steps: 1, pool: 0.0, ledge: true, span: 7, drop: 2.6 },                           // one ledge, a flat pool below it (the ledge model with its parallel falls is cascade.js)
  bridge: { refX: 1545.7, refZ: 5784.6, upstream: 8, span: 5.4, width: 2.2, rise: 2.0, archRadius: 1.75, abutment: 3.6 },      // metres: distance upstream of the falls, clear span, deck width, hump above the banks
});
