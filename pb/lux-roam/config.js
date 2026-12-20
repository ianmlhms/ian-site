export const SURFACES = Object.freeze({
  asphalt: { crr: 0.013, grip: 1.0, rough: 0.0, wetLoss: 0.3 },
  cobble: { crr: 0.02, grip: 0.92, rough: 0.12, wetLoss: 0.32 },
  concrete: { crr: 0.015, grip: 0.96, rough: 0.03, wetLoss: 0.28 },
  stone: { crr: 0.014, grip: 0.97, rough: 0.02, wetLoss: 0.29 },
  gravel: { crr: 0.022, grip: 0.82, rough: 0.14, wetLoss: 0.2 },
  grass: { crr: 0.055, grip: 0.68, rough: 0.16, wetLoss: 0.24 },
  dirt: { crr: 0.045, grip: 0.72, rough: 0.14, wetLoss: 0.18 },
  forest: { crr: 0.05, grip: 0.66, rough: 0.2, wetLoss: 0.22 },
  sand: { crr: 0.07, grip: 0.6, rough: 0.1, wetLoss: 0.1 },
  water: { crr: 0.09, grip: 0.5, rough: 0.1, wetLoss: 0 },
});
export const CAR = Object.freeze({
  mass: 1350,                // kg
  wheelbase: 2.62,
  trackWidth: 1.72,
  power: 215000,             // W at the wheels at full throttle (about 290 hp, car20: was 140 kW and the car hardly passed 130 km/h on a real street): 0-100 in ~4.5 s, 0-200 in ~15 s
  reversePower: 42000,       // W in reverse
  maxSpeed: 57.5,            // m/s (207 km/h; the drag holds it near 203) - the top speed on every road (no speed limits in the game); a limiter, not the drag, ends it (car20)
  limiterBand: 3.0,          // m/s: the drive fades out over the last this much below the top speed (no hard cut, no surge)
  offRoadShare: 0.5,         // off the roads (grass, fields) the car tops out at this share of the top speed (100 km/h)
  maxReverse: 12,            // m/s
  brakeDecel: 10.5,          // m/s2 at full braking on asphalt
  engineBrake: 1.6,          // m/s2 when the throttle is closed (at low speed: in a high gear it holds less, see engineBrakeHigh)
  engineBrakeHigh: 0.65,     // the share of the engine brake left at the top speed (car20: lifting at 150 km/h no longer brakes like a low gear)
  steerMax: 0.56,            // rad of the road wheel angle at standstill
  steerSpeedRef: 13,         // m/s: the steering authority falls off with the speed
  slideScrub: 0.7,           // 1/s: how fast a sliding car loses speed (at full slip): a handbrake drift, a car on ice - not a corner within the grip
  launchCap: 6.5,            // m/s2: the most the drive pushes at low speed (no rocket launch)
  steerRate: 7,              // 1/s: how fast the wheel follows the input
  cornerGrip: 1.12,          // the sideways grip of the (sports) tyres over the surface's friction: a corner at the limit pulls ~1.0 g on dry asphalt (car20)
  steerGripShare: 0.92,      // the share of the tyre grip that full lock may ask for in a corner (the rest is the margin before a slide)
  // (car20: there was a floor, steerMin 0.035 rad "even at 200 km/h" - above ~95 km/h it asked for more than the grip, so full lock at 150 km/h slid and
  // scrubbed 30-50 km/h off in 3 s.  Now full lock at any speed is a corner at the grip, which keeps its speed; only the handbrake and real slides scrub.)
  squatGain: 0.006,          // rad of body pitch per m/s2 of acceleration (negative acceleration = the nose dives)
  squatMax: 0.05,            // rad
  leanMax: 0.12,             // rad: the most the body leans in a corner
  leanGain: 0.02,            // rad of body roll per (rad of steer x m/s)
  handbrakeYaw: 1.5,         // the yaw gain with the handbrake pulled: the tail steps out
  grip: 1.45,                // the friction coefficient of the tyres (mu)
  cdA: 0.68,                 // m2, the drag that ends the speed
  airDensity: 1.2,
  crr: 0.014,                // the rolling resistance of the tyres
  bodyRadius: 1.0,           // m: the radius of the two collision circles of the car (the half width is 0.9 m)
  bodyCircles: [1.25, -1.25], // m: the circles sit this far in front of / behind the centre (4.4 m long body: nose and tail)
  fixedStep: 1 / 120,        // s: the physics step
  slopeAssist: 1.0,          // the gravity along the slope is applied in full
  handbrakeGrip: 0.42,       // the grip left on the rear axle with the handbrake pulled
  handbrakeDrag: 5.5,        // m/s2 of extra braking with the handbrake
  bumpiness: 0.55,           // how much of the ground roughness reaches the car
  rideHeight: 0.42,          // m: the bottom of the body above the ground
  track: 1.55,               // m between the left and the right wheels (the body rests on the mean of the four contact points: car.js)
  crestSink: 0.05,           // m: the body rests at most this far below the ground under its middle (a crest between the wheels)
  wheelReach: 0.3,           // m: a wheel reads the ground at most this far above or below the ground under the centre (a wheel over the edge of a deck or a wall does not drop the body)
  restitution: 0.12,         // the vertical bounce of the suspension
  airDrop: 0.28,             // m: the car leaves the ground where the ground under it drops more than this in one frame ...
  airGrade: 0.35,            // ... plus this share of the distance it moved in that frame (car20: a crest is followed at any speed and frame rate - at 200 km/h
                             // the old 0.28 m per frame launched the car over every 30 % grade change, at 30 fps over every 15 %)
  respawnTime: 1.2,          // s from a crash to the car standing again
  pushAssist: 2.2,           // m/s2: below walking pace the car creeps forward instead of stalling
  hitSpeedLoss: 0.45,        // the share of the speed kept after a glancing hit on a building
  crashSpeed: 9.0,           // m/s into a building that is a crash
});

/* The Luxtram (CAF Urbos 100, 45 m, 2.65 m wide): the rails are the OSM tram ways of the bake (lines.bin, kind 2), the vehicles
 * run on them in a simulation of their own (tram-sim.js).  Rails and vehicles are drawn by tram-view.js. */
export const TRAM = Object.freeze({
  gauge: 1.435,             // m between the inner faces of the rails
  railWidth: 0.07, railHeight: 0.11, lift: 0.045,     // m: the head of the rail, and how far the track stands over the ground it is laid in
  bedWidth: 2.9,            // m: the slab / grass bed the two rails lie in
  chunk: 600,               // m of track per mesh (the frustum culls the rest)
  sampleSpacing: 2.0,       // m between the cross sections of the track mesh
  maxSpeed: 17.0,           // m/s (61 km/h): the line speed in the city
  accel: 1.1, decel: 1.0,   // m/s2
  dwell: 11,                // s at a stop
  turnback: 16,             // s the tram is out of sight at a terminus (it changes tracks there)
  stopSnap: 2.0,            // m: a tram stop is a node ON the rails of its track (the other track's stop node is 3-4 m away)
  stopMerge: 45,            // m: two platform nodes of one stop closer than this along the track are one stop
  sections: 5, sectionLength: 8.6, gap: 0.5,          // the 45 m vehicle: five articulated sections
  width: 2.65, height: 3.55, floor: 0.45,
  vehicles: 3,
  bodyHalfWidth: 1.35,      // m: the collision capsule of a section
  poleRadius: 0.22,         // m: the collision circle of a catenary pole
  catenary: { spacing: 38, height: 5.6, arm: 1.9 },   // m between the poles, the height of the contact wire, the reach of the arm
  platform: { length: 46, width: 3.0, height: 0.28, setback: 0.35 },
});
