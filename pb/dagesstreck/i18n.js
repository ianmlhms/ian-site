/* The texts, Luxembourgish and English. */
const TEXTS = {
  lb: {
    title: 'Dagesstreck', lead: 'All Dag eng nei Streck, fir jidderee déi selwecht.', play: 'Fueren', again: 'Nach eng Kéier', menu: 'Menü', resume: 'Weiderfueren', loading: 'D’Streck gëtt gebaut…',
    worlds: { musel: 'Musel', minett: 'Minett', mellerdall: 'Mëllerdall', schmelz: 'Schmelz', wanter: 'Wanter', stad: 'Stad' },
    medals: { gold: 'Gold', silver: 'Sëlwer', bronze: 'Bronze' }, best: 'Deng Zäit', none: 'nach keng', today: 'Haut', yesterday: 'Gëschter', forFun: 'Just fir de Spaass: d’Serie zielt nëmmen haut.',
    streak: (n) => `${n} ${n === 1 ? 'Dag' : 'Deeg'} hannereneen`, days: 'Aner Deeg', car: 'Däin Auto', needMedals: (n) => `${n} ${n === 1 ? 'Medail' : 'Medailen'}`, needGold: (n) => `${n} × Gold`,
    how: 'Esou geet et', howGas: 'D’Auer leeft, wann s du Gas gëss.', howCut: 'Orange Feiler weisen eng Ofkierzung: méi séier, mee méi schwéier.', howSlide: 'Sprong-Knäppchen: kuerz drécken = sprangen, an der Kéier drécken a halen = rutschen.', howFall: 'Gefall? Du kënns zeréck bei déi lescht Paart.',
    keys: [['W A S D', 'fueren'], ['Espace', 'sprangen, rutschen'], ['R', 'vu vir ufänken'], ['B', 'zeréck bei d’Paart'], ['C', 'Kamera'], ['Esc', 'Paus']],
    pad: 'Kontroller: RT Gas, LT Brems, B sprangen, Y vu vir, X zeréck bei d’Paart.',
    settings: 'Bild a Toun', light: 'Dageszäit', weather: 'Wieder', ofDay: 'vum Dag', times: { dawn: 'fréi', morning: 'Moien', noon: 'Mëtteg', evening: 'Owend', dusk: 'spéit', night: 'Nuecht' }, weathers: { clear: 'kloer', cloudy: 'Wolleken', fog: 'Niwwel', rain: 'Reen', snow: 'Schnéi' },
    lookOnly: 'Ännert nëmmen d’Bild, net d’Fueren.', graphics: 'Grafik', sound: 'Toun', on: 'un', off: 'aus', camera: 'Kamera', views: { far: 'wäit', near: 'no' }, ghosts: 'Geescht',
    steer: 'Lenken', gas: 'Gas', brake: 'Brems', hop: 'Sprong', gate: 'Paart', finish: 'Zil', start: 'Géi op d’Gas!', restart: 'Vu vir', back: 'Zeréck bei d’Paart', pause: 'Paus',
    newBest: 'Nei Bescht-Zäit!', firstBest: 'Am Zil!', done: 'Am Zil', missing: (s, m) => `Nach ${s} s bis ${m}`, got: (m) => `${m}!`, against: (w) => `Wou d’Zäit bliwwen ass, géint ${w}`, yourBest: 'deng bescht Zäit', opened: 'Neit Auto fräi', share: 'Deelen', copied: 'Kopéiert', failed: 'Dat huet net geklappt. Lued d’Säit nei.',
    cars: { hatch: 'Klengen', estate: 'Break', suv: 'Geländewon', taxi: 'Taxi', van: 'Camionnette', coupe: 'Coupé' }, locale: 'lb-LU', weekdays: ['So', 'Mé', 'Dë', 'Më', 'Do', 'Fr', 'Sa'], months: ['Januar', 'Februar', 'Mäerz', 'Abrëll', 'Mee', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'],
  },
  en: {
    title: 'Dagesstreck', lead: 'A new track every day, the same for everyone.', play: 'Drive', again: 'Once more', menu: 'Menu', resume: 'Resume', loading: 'Building the track…',
    worlds: { musel: 'Moselle', minett: 'Minett', mellerdall: 'Mullerthal', schmelz: 'Steelworks', wanter: 'Winter', stad: 'City' },
    medals: { gold: 'Gold', silver: 'Silver', bronze: 'Bronze' }, best: 'Your time', none: 'none yet', today: 'Today', yesterday: 'Yesterday', forFun: 'Just for fun: only today counts for your streak.',
    streak: (n) => `${n} ${n === 1 ? 'day' : 'days'} in a row`, days: 'Other days', car: 'Your car', needMedals: (n) => `${n} ${n === 1 ? 'medal' : 'medals'}`, needGold: (n) => `${n} × gold`,
    how: 'How it works', howGas: 'The clock starts with your first gas.', howCut: 'Orange arrows show a short cut: faster, but harder.', howSlide: 'Jump button: tap = hop, hold it in a bend = slide.', howFall: 'Fell off? You return to the last gate.',
    keys: [['W A S D', 'drive'], ['Space', 'hop, slide'], ['R', 'start again'], ['B', 'back to the gate'], ['C', 'camera'], ['Esc', 'pause']],
    pad: 'Controller: RT gas, LT brake, B hop, Y start again, X back to the gate.',
    settings: 'Picture and sound', light: 'Time of day', weather: 'Weather', ofDay: 'of the day', times: { dawn: 'dawn', morning: 'morning', noon: 'noon', evening: 'evening', dusk: 'dusk', night: 'night' }, weathers: { clear: 'clear', cloudy: 'clouds', fog: 'fog', rain: 'rain', snow: 'snow' },
    lookOnly: 'Changes the picture only, not the driving.', graphics: 'Graphics', sound: 'Sound', on: 'on', off: 'off', camera: 'Camera', views: { far: 'far', near: 'near' }, ghosts: 'Ghosts',
    steer: 'Steer', gas: 'Gas', brake: 'Brake', hop: 'Hop', gate: 'Gate', finish: 'Finish', start: 'Hit the gas!', restart: 'Start again', back: 'Back to the gate', pause: 'Pause',
    newBest: 'New best time!', firstBest: 'Finished!', done: 'Finished', missing: (s, m) => `${s} s short of ${m}`, got: (m) => `${m}!`, against: (w) => `Where the time went, against ${w}`, yourBest: 'your best time', opened: 'New car', share: 'Share', copied: 'Copied', failed: 'That did not work. Please reload the page.',
    cars: { hatch: 'Small one', estate: 'Estate', suv: 'Off-roader', taxi: 'Taxi', van: 'Van', coupe: 'Coupé' }, locale: 'en-GB', weekdays: ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'], months: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  },
};
export const t = () => TEXTS[window.SiteLang && window.SiteLang.get() === 'en' ? 'en' : 'lb'];
/** 38417 -> "0:38,42" (the hundredths are cut off, never rounded up to a better one). */
export function clock(ms) {
  const c = Math.floor(ms / 10), dot = t().locale === 'en-GB' ? '.' : ',';
  return `${Math.floor(c / 6000)}:${String(Math.floor(c / 100) % 60).padStart(2, '0')}${dot}${String(c % 100).padStart(2, '0')}`;
}
/** 340 -> "+0,34" */
export const gap = (ms) => `${ms < 0 ? '−' : '+'}${(Math.abs(ms) / 1000).toFixed(2).replace('.', t().locale === 'en-GB' ? '.' : ',')}`;
export const dateText = (day) => { const d = new Date(`${day}T00:00:00Z`); return `${d.getUTCDate()}. ${t().months[d.getUTCMonth()]}`.replace(t().locale === 'en-GB' ? '. ' : '\0', ' '); };
