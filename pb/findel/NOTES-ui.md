# Findel UI, save, texts, audio

## What is there
- `ui/index.js` `createUI`: title, day start, HUD, pause, day report, airport shop, settings, credits, practice chooser, landing result, toasts, tutorial coach.
- `ui/pins.js` + `ui/layout.js`: want signs (patience ring, joystick, lead line, edge arrow), pooled, transform only, no overlap, keep clear of the flight list.
- `ui/shop.js`: the only UI file that reads `sim/career.js`. A new catalog entry needs an `item.*` text and an icon there.
- `save.js`: `load/store/onCloud/loadSettings/storeSettings`, record `{v,tb,t,c}`, backup slot, every career field clamped, migration hook.
- `audio/`: synthesised engines (max 6, turned down together), effects, rain/wind, music loop.

## Test
- `node pb/findel/ui/harness-ui.mjs` (layout, texts, save, shop, engine mix).
- `pb/findel/ui/preview.html?screen=airport&lang=en&theme=dark&pins=20` served from the repo root.

## Contract details
- `lang`: a SiteLang-like object `{get,onChange}` or `'lb'|'en'`.
- Actions: `play {mode:'career'|'new'|'day'|'airport'|'resume'|'menu'}`, `week`, `practice {type,difficulty,view}`, `pause bool`, `speed 1|2|3`,
  `tapWant/tapFly {id}`, `buy {id: CATALOG id}`, `nextDay {day}`, `camera`, `lang`, `quality`, `weather`, `time`, `settings {sound,music,...}`.
- Screens: `title {hasSave,day,best}`, `daystart {day,flights,forecast{weather,time},newAirline,week?}`, `report {report,day,record,week}`,
  `airport {career}`, `landing {result}`, `hud {career}`, `pause`, `none`.
- Extra: `ui.setLang/speed/current/node`; `audio.listener(x,z,y)` and `dispose()`; an engine not reported for 1.5 s stops.

## Open
- Sound was not listened to and nothing was tried on a real iPad (audio unlock, safe areas, frame rate).
- `main.js` does not pass `week:true` to `daystart`, so the day of the week shows as "Dag N" there.
- The `landing` screen is ready but the shell uses fly's own score card.
- City names come from the sim in Luxembourgish; English versions are in `i18n/index.js`.

## Luxembourgish: please read these (spelling checked with lod.lu, wording and grammar are not)
`item.stand.cargo`, `item.tier.3`, `item.apron`, `item.catering`, `item.bags`, `tip.goArounds`, `want.push`, `landing.vs`, `landing.aroundText`, `item.ils.text`.
