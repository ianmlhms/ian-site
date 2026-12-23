# Look round, 22/23 Dec 2026

What the picture is made of now, and what to keep when changing it. No speed, grip, trail line or rock place was changed.

- **Light** (`light-glsl.js`): shade under the canopy map, sun flecks (`sunFlecks`), forest air (`uAir`, fades out beyond 110-420 m so a valley stays clear), shade of the forest edge, shadow of the rider. Materials the rider never throws a shadow on define `NO_RIDER_SHADE` before the chunk.
- **Low level (iPads)**: materials that define `LOW` get one fleck lookup instead of three and no fine detail. Ground, rocks and trees define it; anything new in a shader belongs behind it. Limit against the build of 22 Dec 20:00: low +10 %, medium +15 %, high +25 % per frame.
- **Sky** (`env.js`): drawn after everything solid, so hidden sky costs nothing. White clouds, gold and blue at a low sun, `uMilk` = the sky is mist in fog.
- **Trees** (`tree-models.js`, `forest-view.js`): one tree, three levels of detail from the same random walk, so it keeps its shape; they dissolve instead of growing. Crowns are domes (`domed`), leaf cards keep the light of the crown from both sides. A jump of more than 60 m rebuilds the forest at once (one hitch).
- **Rocks** (`rock-models.js`, `rock-view.js`): beds, joints and streaks are read from the world height, so they run on from rock to rock. Strewn stream stones: part of them bare.
- **Water** (`water.js`, `water-view.js`): `findFalls(network)` is the list rocks, spray and sound use (do not change it, the rocks stand by it); `findFalls(network, FALL_STEP)` is what is drawn: a steep brook in steps along the slope.
- **Signs** (`props.js`, `junctions.js` `turnAhead`): the arrow shows the way the trail really goes.
- **Free ride**: a fallen rider goes back to dry, level ground more than a second before the fall (`isSafeSpot`), and one who pedals on the spot is taken out, like in a run.
- **Rider** (`rider.js`): one body, hands and feet are computed from the bike, both wheels spring, mud builds up over about 900 m of wet ground.
- **See-through** (`forest-view.js`): plants and trunks between the camera and the rider thin out in a cone around the rider.
- **Barriers** (`junctions.js`): they keep clear of all six trails, not only their own (they all stand in one forest). `harness.js` checks it.
- **Saves**: `save.js` hands the state over through `window.__pbSaveNow` when the arcade offers it, also when the page is only hidden (flow `saves_reload`, game `mtb`).
- **Trail line** (`ground-shader.js` `TRAIL_LIFT`): in the shade the trail gets more of the shade light than the ground, sunlit trail keeps its colour. Check with pictures 400 px wide: two bends ahead must be readable.
- **Water** (`water-view.js`): the ripples mirror bright gaps of the leaf roof; without them a pool in the shade is a black floor.
- **Thinned trees** (`forest-view.js` `THIN_FROM`): they come in between 55 and 71 m, out of the haze, and are finished before 43 m.

## Still open (small)
- Low level: field meadows are smooth.
- Rain is hard to see against dark forest. Sunlit cliffs at noon are a little too green.
- Some free-standing rocks look blocky; one stands in a village garden (Maratoun, about 1.5 km). Rock places belong to the riding, so they were left.
- Hedges show their dark core at the ends and where the rider stands inside one. The litter has a small swirl in a few places.
- Free ride has no end: past the finish one just rides on.
- Start time is close to the limit on medium and high (at most +0.5 s in single readings).
