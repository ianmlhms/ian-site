// Fake data for preview.html only.
import { newCareer } from '../sim/career.js';

const career = { ...newCareer(), money: 12480, day: 4, tier: 2, rep: 2.5, owned: ['tier:2', 'bags:1'], contracts: { gutland: { level: 1, n: 3 }, eislek: { level: 2, n: 8 } } };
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
const report = { stars: 3, points: 8420, money: 9650, onTime: 0.92, happy: 0.87, flights: 14, pax: 1260, tips: ['goArounds', 'fly'] };
const logbook = {
  v: 1,
  types: ['prop', 'regio', 'narrow', 'wide'],
  specials: ['heli'],
  airlines: ['gutland', 'eislek', 'minett'],
  places: ['Paräis', 'Frankfurt', 'Wien', 'London', 'Porto', 'Teneriffa'],
  landings: { n: 5, perfect: 2, types: ['prop', 'narrow'], best: { stars: 3, vs: 0.72, offset: 1.4, dist: 390, type: 'narrow' } },
  rec: { days: 6, perfectDays: 3, points: 8420, money: 9650, chain: 11, flights: 14, pax: 1260, totalFlights: 58, totalPax: 5420, totalTons: 190 },
  goals: ['firstDay', 'threeStars', 'chain10', 'tier2', 'flights50', 'flyFirst', 'flyPerfect', 'firstBuy'],
};

export const fake = {
  state, career, logbook,
  pins: n => POS.slice(0, n).map(([fx, fy], i) => ({ id: `p${i}`, fx, fy, want: WANTS[i % WANTS.length], patience: [0.9, 0.7, 0.4, 0.15, 1, 0.6][i % 6], canFly: i % 7 === 0 })),
  data: name => ({
    title: { hasSave: true, day: 4, best: 8420, logbook },
    daystart: { day: 4, forecast: { weather: 'clouds', time: 'morning' }, flights: schedule, newAirline: 'eislek' },
    report: { day: 3, report, record: true, goals: ['threeStars', 'flyFirst'] },
    airport: { career, logbook },
    logbook: { logbook },
    landing: { result: { landed: true, stars: 2, vs: -1.8, offset: 2.4, dist: 420, bounce: false } },
    practice: { medals: { calm: 3, otherEnd: 2 }, ghost: false }, pause: {}, settings: {}, credits: {},
  }[name] ?? {}),
};
