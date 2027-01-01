# City game (working title "Stad"), started 1 Jan 2027

Ian's idea after the Kesseltown reel (Stuttgart as a browser game): Luxembourg City on foot, by car and by tram. "Make it Luxembourg City only for now and also integrate the tram so that you can ride it and then also maybe steer it, so that a few games get combined into one game."

## What the player does
You are a person in Luxembourg City. Walk and run, get into a car (yours, a parked one, one in traffic), get out anywhere, wait for the tram, ride it standing or sitting and look out, get off at any stop, or sit in the cab and drive it. Later: taxi rides, other jobs, viewpoints with a paraglider, buses to ride, a bike.
First minute: start on foot near a tram stop (Hamilius), one clear thing to do, controls explained when they are needed, never a wall of text. No empty walking: something to do within 30 seconds.

## Rules
- Page `pb/stad.html`, code `pb/stad/*.js`. The world comes from Lux Roam: import its modules (`/pb/lux-roam/...`), never copy them. A hook Lux Roam lacks is added there, small, with Lux Roam's behaviour unchanged and its tests green.
- Area: the commune of Luxembourg City plus the whole tram line (Findel to Stadion). At the edge a friendly message and a soft stop, no invisible wall in the middle of a road.
- Painted 3D, no photo textures. Real places stay where they are. Harmless: nobody gets hurt, people jump aside, no weapons, no blood.
- School iPad: 60 fps on the Mini in WebKit at 1180x820, never under 45; at most 180 draw calls, 600k triangles, 520 MB. Touch and keyboard + mouse are equal: every control is explained and reachable on both. Phones: playable, not the focus.
- Luxembourgish first, English second (`onLanguage`, `t.key` like Lux Roam's i18n). LB words checked at lod.lu. No AI credit. Time of day, season and weather can be chosen, random by default.
- Not in the arcade, no link, `noindex`, until Ian says so.

## Contracts
`pb/stad/main.js` owns the loop and the one `player`:
    player = { mode: 'foot' | 'car' | 'tram' | 'tramcab', x, y, z, heading, speed }
Each mode is a module with `enter(player, target)`, `update(dt, input)`, `leave(player) -> { x, y, z, heading }`, `camera(dt) -> { x, y, z, tx, ty, tz, fov }`, `prompt() -> text key or null`. World streaming, traffic, tram and sound always follow `player`, whatever the mode.
- `walk.js` pure walking: ground height incl. bridges, stairs, kerbs and platforms, walls via `solids`, slides along walls, never under the ground or inside a house.
- `person.js` the figure: jointed, walks, runs, stands, sits, gets in; also the base of the people on the street (instanced, few draw calls).
- `vehicles.js` who can be entered: nearest car/tram door within reach, what happens to the driver and the car that is left behind.
- `tram-ride.js`, `tram-cab.js` inside the tram, and driving it (timetable, doors, bell; the others keep their distance).
- `jobs.js` things to do. `hud.js` + `stad.css` the screen: small map, one prompt, one button for get in / out.

## Stages (each one playable and committed)
1. Walk and run, camera, walls, get into any car, drive, get out; map; iPad controls.
2. Tram: platforms, doors, ride inside, get off; then the cab and driving.
3. People on the street and at stops; streets and houses nicer close up (doors, shop windows, pavements at eye level).
4. Things to do: first drive explained, taxi, tram shift, viewpoints with paraglider; saved progress.
5. Polish as a new player, sound, night, weather, speed on iPads; then Ian tests.
