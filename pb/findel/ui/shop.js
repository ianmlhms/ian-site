// The one place that knows sim/career.js: turns a career into the plain "shop" the airport screen draws.
export function buildShop(data) {
  return data.shop ?? { items: [], money: data.career?.money ?? 0 };
}
