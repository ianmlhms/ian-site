/* Local driving feedback. Career rewards are calculated independently. */
(function () {
  'use strict';
  const TS = window.TS = window.TS || {};
  const fraction = value => Math.max(0, Math.min(1, value));
  const average = values => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;

  function score(result, records, driver) {
    const stops = result.stops.filter(stop => stop.rating !== 'pass');
    const arrivals = stops.filter(stop => stop.index > 0);
    const exchanges = Object.values(records);
    const expected = exchanges.reduce((sum, stop) => sum + stop.boardingTotal + stop.alightingTotal, 0);
    const served = exchanges.reduce((sum, stop) => sum + stop.boarded + stop.alighted, 0);
    const penalty = driver.decision?.penalty || 0;
    const rows = [
      ['Precision', 240, average(arrivals.map(stop => stop.visited ? 1 - Math.max(0, Math.abs(stop.errorM) - 2) / 18 : 0).map(fraction))],
      ['Timing', 180, average(arrivals.map(stop => stop.visited ? 1 - Math.max(0, Math.abs(stop.arrDelaySec) - 30) / 120 : 0).map(fraction))],
      ['Doors', 160, (expected ? served / expected : 1) * fraction((result.visitedCount - driver.rushed.length) / Math.max(1, stops.length))],
      ['Comfort', 140, 1 - (result.harshEvents * 12 + result.emergencyBrakes * 9) / 140],
      ['Rules', 180, 1 - (result.spads * 90 + result.earlyDepartures * 15 + result.bufferHits * 35 + result.overspeedSeconds * 2) / 180],
      ['Incidents', 100, 1 - penalty / 100],
    ].map(([id, max, ratio]) => ({ id, max, points: Math.round(max * fraction(ratio)) }));
    return { rows, total: rows.reduce((sum, row) => sum + row.points, 0) };
  }

  TS.driveScore = Object.freeze({ score });
})();
