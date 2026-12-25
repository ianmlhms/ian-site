// Fake data for preview.html only.
const WANTS = ['land', 'stand', 'service', 'push', 'takeoff', 'fix', 'service'];
const POS = [[.82, .74], [.3, .3], [.42, .31], [.47, .33], [.12, .73], [.66, .45], [1.2, .5], [.6, .28], [.52, .34], [.2, .5], [.75, .2], [.34, .52], [-.2, .3], [.5, .9], [.55, .31], [.88, .4], [.4, .45], [.45, .44], [.7, .72], [.25, .72]];
const flight = (n, airline, from, to, arr, dep) => ({ flight: n, airline, type: 'narrow', from, to, arr, dep, status: 'planned' });
const schedule = [
  flight('GU 214', 'gutland', 'Porto', 'Porto', 612, 660), flight('EI 87', 'eislek', 'London', 'London', 625, 680),
  flight('MJ 5', 'minett', 'Wien', 'Wien', 640, 700), flight('MU 1302', 'musel', 'Nice', 'Roma', 655, 720), flight('SF 40', 'sonn', 'Tenerife', 'Funchal', 700, 790),
];
const state = {
  clock: 618, money: 12480, dayMoney: 3200, points: 5400, chain: 4, schedule,
  planes: [{ id: 'a', flight: 'GU 214', phase: 'parked' }, { id: 'b', flight: 'EI 87', phase: 'approach', late: true }],
};
const item = (id, kind, icon, name, price, extra = {}) => ({ id, kind, icon, name, price, tier: 2, owned: false, locked: false, text: '', ...extra });
const shop = {
  money: 12480, rep: 2.5, tier: 2, day: 4,
  items: [
    item('s1', 'stand', 'stand', 'Propellerplaz V14', 8000, { text: 'Fir kleng Fligeren' }), item('s2', 'stand', 'stand', 'Gate A2', 18000, { text: 'Mat Bréck' }),
    item('s3', 'stand', 'stand', 'Cargoplaz Z1', 60000, { locked: true, tier: 4 }), item('s0', 'stand', 'stand', 'Propellerplaz V10', 0, { owned: true }),
    item('v1', 'vehicle', 'fuel', 'Tankwon', 6500, { text: 'Méi séier tanken' }), item('v2', 'vehicle', 'bus', 'Bus', 9000),
    item('p1', 'staff', 'staff', 'Tuermhëllef', 30000, { locked: true, needs: 'Gate A2' }),
    item('b1', 'building', 'lights', 'Pistelampen', 12000), item('l1', 'look', 'looks', 'Gaart', 4000),
    item('gutland', 'airline', 'contract', 'Gutland Air', 0, { owned: true, text: 'Porto, Wien', progress: { a: 3, b: 5 } }),
    item('eislek', 'airline', 'contract', 'Éislek Wings', 0, { text: 'London, Berlin' }),
    item('musel', 'airline', 'contract', 'Musel Airways', 0, { locked: true, rep: 3, text: 'Nice, Roma' }),
  ],
};
const report = { stars: 3, points: 8420, money: 9650, onTime: 0.92, happy: 0.87, flights: 14, pax: 1260, tips: ['runway', 'fly'] };

export const fake = {
  state, career: { money: 12480 },
  pins: n => POS.slice(0, n).map(([fx, fy], i) => ({ id: `p${i}`, fx, fy, want: WANTS[i % WANTS.length], patience: [0.9, 0.7, 0.4, 0.15, 1, 0.6][i % 6], canFly: i % 7 === 0 })),
  data: name => ({
    title: { hasSave: true, day: 4, best: 8420 },
    daystart: { day: 4, forecast: { weather: 'clouds', time: 'morning' }, flights: schedule, newAirline: 'eislek' },
    report: { day: 3, report, record: true },
    airport: { shop },
    landing: { result: { landed: true, stars: 2, vs: -1.8, offset: 2.4, dist: 420, bounce: false } },
    practice: {}, pause: {}, settings: {}, credits: {},
  }[name] ?? {}),
};
