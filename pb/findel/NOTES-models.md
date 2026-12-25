# Findel models
Preview: `/pb/findel/models/preview.html` (turntable, sliders). Check: `node pb/findel/models/check.mjs`.
- **Planes**: nose +x, right side +z, origin on the ground under the main gear. 7 types x 8 airlines. One rigged mesh (rig.js), so flaps, gear, fans and doors cost no extra draw calls. Near 9k to 14k triangles in 3 to 4 calls, far 1.3k to 2.5k in 2 to 3 (+ shadow pass). `level:'auto'|'near'|'far'`, default auto (THREE.LOD).
- **anim**: rudder / elevator / aileron take -1..1 (+ = nose right, nose up, roll right). `lights(state, t)`: cabin also fades the landing beams in, so pass night there. Only pass landing:1 to planes that land, take off or line up.
- **anchors** are contact points at real sill height. `dockPose(type, kind, {rear})` in dock.js (no three.js, the sim may import it) gives { x, z, h, lift } in the plane's frame.
- **Vehicles**: `wheels(d)` = metres since the last call; `beacon(t, night)`, t < 0 = off; bus: lift opens the doors; snow: lift raises the plough; deice: load = spray. Bag carts trail by themselves when wheels() is called.
- **Crowd**: pose 0..1 = walk phase, or POSE.STAND / WAVE / MARSHAL / CARRY; colour WORKER = vest and helmet.
- **Cockpit**: eye = origin; put the group on anchors.cockpit; camera near <= 0.1, pitch about -0.16 rad. Fields of `needles(d)` are listed in cockpit.js.
- Textures: 1024 x 512 per type + airline, plus sharp 2048 ones for close planes (medium 3, high 8, low none). They are cached and never freed.

## State (25 Dec 2026, round 2)
`check.mjs` passes to the end: size, ground contact, gear, anchors, budgets (near <= 14k, far <= 2.6k), vehicles, docking.
Seen in Chromium; WebKit seen in round 1 for one plane, the cockpit and the fleet. 25 planes + 30 vehicles on the Mini: 115 calls, about 98k triangles without the shadow pass (measured before the last trims).
Open:
1. Not tested on a real iPad.
2. Photos compared: A320, MD-11F, 747-8F. None found for the propeller plane and the small jet, nor a real top view.
3. People have no faces; the bus is empty inside; big engines have 16 sides, visible closer than about 35 m.
