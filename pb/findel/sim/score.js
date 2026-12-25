// Money, points, mood, chain and the report card.
export function createScore(S, career) {
  const { state } = S;
  const stats = state.stats = { flights: 0, landed: 0, departed: 0, onTime: 0, late: 0, goArounds: 0, pax: 0, tons: 0, bestChain: 0, flown: 0, bestLanding: 0 };
  return {
    answered() {}, wentAround() { stats.goArounds++; }, landed() { stats.landed++; }, parked() {}, pushed() {}, departed() { stats.departed++; stats.flights++; }, expired() {}, step() {},
    report: () => ({ stars: 1, points: state.points, money: state.dayMoney, onTime: 1, flights: stats.flights, pax: stats.pax, tips: [] }),
  };
}
