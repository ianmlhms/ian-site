# Findel models
Preview: `/pb/findel/models/preview.html` (turntable, sliders). Check: `node pb/findel/models/check.mjs`.
- **Planes**: nose +x, right side +z, origin on the ground under the main gear. 7 types x 8 airlines. One rigged mesh (rig.js), so flaps, gear, fans and doors cost no extra draw calls. Near 9k to 15k triangles in 3 to 4 calls, far 1.3k to 2.5k in 2 to 3 (+ shadow pass). `level:'auto'|'near'|'far'`, default auto (THREE.LOD).
- **anim**: rudder / elevator / aileron take -1..1 (+ = nose right, nose up, roll right). `lights(state, t)`: cabin also fades the landing beams in, so pass night there. Only pass landing:1 to planes that land, take off or line up.
- **anchors** are contact points at real sill height. `dockPose(type, kind, {rear})` in dock.js (no three.js, the sim may import it) gives { x, z, h, lift } in the plane's frame.
- **Vehicles**: `wheels(d)` = metres since the last call; `beacon(t, night)`, t < 0 = off; bus: lift opens the doors; snow: lift raises the plough; deice: load = spray. Bag carts trail by themselves when wheels() is called.
- **Crowd**: pose 0..1 = walk phase, or POSE.STAND / WAVE / MARSHAL / CARRY; colour WORKER = vest and helmet.
- **Cockpit**: eye = origin; put the group on anchors.cockpit; camera near <= 0.1, pitch about -0.16 rad. Fields of `needles(d)` are listed in cockpit.js.
- Textures: 1024 x 512 per type + airline, plus sharp 2048 ones for close planes (medium 3, high 8, low none). They are cached and never freed.

## State and next steps (paused 25 Dec 2026, usage limit)
Done and looked at in Chromium; WebKit seen for one plane, the cockpit and the fleet. 25 planes + 30 vehicles on the Mini: 115 calls, about 98k triangles without the shadow pass.
Last check.mjs result: AssertionError [ERR_ASSERTION]: jumbo gutland near span: 66.39920806884766 should be 68 ± 1.6
1. If the check fails, fix the first message; it stops there, so later types may not have been checked yet.
2. Not seen in a screenshot yet: the last two edits (nose tip normals in geo.js, closed rudder / flap gap in foil.js).
3. Jumbo near is up to about 15.8k triangles (goal 14k). Not tested on a real iPad.
4. Photos compared: A320, MD-11F, 747-8F. None found for the propeller plane and the small jet (Wikimedia search failed), nor a real top view.
5. Weak: people have no faces; the open cargo door covers the freighter title; the bus is empty inside.
