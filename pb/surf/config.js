/* Surf Spot: every tuning number in one place (2 Dec 2026).
 * World frame: x runs along the beach (the waves peel towards +x), y is up, sea level is y = 0, the open sea is +z and the beach is -z.
 * A wave's crest moves towards -z; "forward" on a wave profile (p) is towards the beach. */

export const G = 9.81;

export const WAVE = Object.freeze({
  speed: 5.4,              // m/s: how fast every crest travels towards the beach
  spawnZ: 330,             // where a new swell line is born (far out)
  breakZ: 0,               // the crest reaches this z when the peak starts to pitch
  peakX: 0,                // the take-off peak (the wave peels from here towards +x, half as fast towards -x)
  endX: 265,               // end of the reef: beyond it the wave backs off into the channel
  beachZ: -232,            // the waterline of the beach
  removeZ: -250,
  heightMin: 3.2, heightMax: 4.2,
  // peel speed and hollowness (barrel length) per reef section, from x
  sections: [[-1e9, 7.6, 1.0], [45, 8.6, 1.1], [95, 10.2, 0.8], [140, 7.4, 1.35], [195, 9.0, 1.0], [235, 8.2, 0.9]],
  peelWobble: 0.13, peelWobbleW: 1.2,   // the curl surges and backs off: peel speed x (1 +- 0.13), about every 5 s (the pocket drifts)
  leftPeel: 2.0,           // the left of the peak breaks this much slower (d = P - 2 * distance)
  intervals: [13.5, 14.5, 21],   // seconds between waves at the peak: a set of three, then a lull (jittered)
});

/* the gentle open-ocean swell under everything (also in the water vertex shader: keep SWELL_GLSL in step) */
export const SWELL = Object.freeze([
  // amplitude, kx, kz, omega, phase
  [0.16, 0.052, 0.097, 1.05, 0.0],
  [0.11, -0.083, 0.061, 0.86, 1.3],
  [0.06, 0.161, 0.187, 1.82, 2.1],
]);

export const SURF = Object.freeze({
  paddleMax: 2.6,          // m/s lying and paddling flat out
  paddleAccel: 2.4,
  paddleDrag: 0.9,
  paddleTurn: 1.9,         // rad/s
  catchShare: 0.66,        // world speed towards the beach / wave speed: the wave has you
  catchHeading: -0.1,      // sine of the heading: the nose has to point (a little) towards the beach to stand up on the wave
  popEarlyShare: 0.46,     // under this share a pop-up is too early
  assistStroke: 2.5,       // s after his last stroke the wave still takes a beginner along (the guide only: he taps instead of holding)
  assistPop: 1.5,          // s a too early "stand up" is remembered (the guide only)
  catchAssist: 7.5,        // m/s^2 per unit of face slope while paddling down the face (the board planes)
  lateB: 0.97,             // lying on the face when the lip there pitches harder than this: over the falls
  trimBase: 6.5, trimSlope: 7.5, trimK: 0.9,   // m/s, m/s per unit slope, 1/s: the wave's push on its face
  trimFull: 0.45,           // slope from which the push is a full one (a fading shoulder lets him go)
  rideDrag: 0.16,          // 1/s
  rideDrag2: 0.0045,       // 1/m (quadratic)
  grip: 5.5,               // rad/s the velocity follows the board
  turnLoss: 0.18,          // speed lost per radian the velocity is turned
  turnRate: 2.9,           // rad/s at full steer
  turnRateLow: 1.8,        // at low speed
  pumpAccel: 2.2,          // m/s^2 while pumping on the face
  stallTrim: 8, stallDrag: 1.2,        // crouching stalls (the hand in the face, weight on the tail): m/s less trim speed / extra 1/s,
  stallTube: 3, stallDragTube: 0.32,     // so the curl catches up; in the barrel gentler (he holds the pocket with it)
  maxSpeed: 17,
  jumpVy: 3.4, jumpVyMax: 6,   // m/s ollie off the face / at most with the speed of the climb
  launchVyMax: 5.2,        // m/s at most upwards when the lip throws you
  rideVyMax: 6,            // m/s at most upwards while the board follows the face
  airSpin: 7.2,            // rad/s
  spinStartT: 0.08,        // s in the air before steering spins (a carve held into an ollie does not twist the board in a small hop)
  spinMinAir: 0.28,        // s of air left at least to start a spin
  spinSettleMax: 14,       // rad/s at most a released spin turns to finish its half turn before the board meets the water
  spinAutoT: 0.12,         // s before touch-down a held spin finishes itself (lands on the next half turn)
  flipMin: 6.5, flipMax: 13,   // rad/s: a flip is timed to the air time left, within these rates (none if even flipMax is too slow)
  flipRush: 22,            // rad/s at most a started flip speeds up to when the water comes sooner than planned (it always comes round)
  ollieCool: 0.3,          // s on the board after a landing / the take-off before the next ollie (a mashed Space chained 0.03 s hops)
  groundDepth: 0.45,       // m: lying on the board he can not paddle where the water is shallower than this (the beach)
  ollieRoom: 2.3,          // m of air at least above the board for an ollie (none under the roof of the tube)
  spinSettle: 6.0,         // rad/s a released spin finishes towards the next half turn
  landClean: 0.72,         // rad off a half turn: a clean landing
  landCrash: 1.15,         // more than this: a fall
  headroom: 1.15,          // m the lip may come down to above the board before it takes you (crouched)
  headroomStand: 1.55,
  lipPitchB: 0.86,
  pocketCarry: 0.62,       // inside the barrel the water moves with the wave at this share of its speed
  pocketSlope: 0.5,        // and the trim push acts as on a face this steep (the tube's floor is almost flat)
  pocketPump: 3,           // m/s more trim speed while pumping in the pocket (keeps up with a surging curl; crouching is 3 m/s less)
  // the foam ball: inside the tube it catches you when you are more than foamD m (x the root of the section's hollowness) behind the
  // curl; the pocket shrinks the longer you stay in (foamStart - foamClose x t, then foamLate per s after foamKnee s, down to foamMin:
  // the mouth is ~2.5 m in front of the curl, so after ~13 s nobody fits any more), so a tube is a fight to hold the pocket (pump
  // when the foam is close, stall when you run out of the mouth); the guide never closes it
  foamStart: 9, foamClose: 1.1, foamKnee: 6, foamLate: 0.55, foamMin: -1.8,
  foamGrace: 0.35, foamDeep: 1.2,   // s the foam ball touches him before it takes him / m past him it takes him at once
  foamWarnT: 1.6, foamWarnD: 3.2,   // the HUD warns ("Méi séier!") this many s before the foam reaches him, or when it is this close (m)
  whiteReach: 3.4,         // wave heights in front of the crest the broken water reaches a rider
  whitewaterB: 1.74,       // the broken part of the wave takes you
  sitAfter: 1.2,           // s without a stroke until he sits up on his board
  duckUnder: 1.2,          // m under the surface he is safe from the broken water (0.23 s after the press)
  duckTime: 1.25,          // s under the board at least while ↓ is held
  duckMax: 3.2,            // s at most: as long as broken water / a pitching lip is over you, you stay under
  whiteZone: 2.6,          // the whitewater takes a paddler up to this many wave heights in front of the old crest
  softBoreE: 0.35,         // an older bore than this (e, 0..1) only pushes a paddler back (no tumble)
  wipeTime: 2.4,
  // a fall (surfer.js stepWipe): m from the soles to the middle of his body / m that middle is rolled under / under the surface with his head out
  bodyMid: 0.85, wipeDepth: 1.5, headOut: 0.6,
  leash: 2.1, leashIn: 0.7,          // m of leash between him and the board's middle / once he has pulled it in
  riseTime: 1.0, climbTime: 0.7,     // s at the end of a fall he swims up / s he then climbs onto the board (the model; he can paddle already)
  // the top of the wave (surfer.js stepRide / atTheTop)
  flatDrag: 0.6, troughDrag: 0.2,   // extra 1/s where no face drives the board (flat water, behind the wave / the trough in front of
                           // it, where it still planes): it comes off the plane
  finK: 6,                 // 1/s at 8 m/s: how fast the velocity follows the board (less at low speed: the fins let go)
  climbPush: 1.25,         // the wave's push fades as the board points up the face (0 from ~50 degrees up)
  stallTurn: 3.2,          // rad/s the nose drops back down when he runs out of speed on the way up
  stallT: 0.55, stallSteer: 0.25,   // s he slides back after running out of speed under the lip / share of the steering he has meanwhile
  kickHeading: 0.8,        // sine of the angle on the face: steeper than this at the top he means to leave over the back
  launchVy: 4.3,           // m/s upwards at the lip from which it throws him into an air (slower: a turn off the top or over the back)
  launchTurn: 1.3,         // m/s more than that while he already steers back down
  airLevel: 4,             // 1/s: the board levels out in the air
  launchBack: -0.8,        // m/s over the wave (towards the beach) the lip gives him, so an air comes down on the face again
  holdSlope: 0.3,          // under the lip he stays only on a face at least this steep (on the far shoulder he slips off the back)
  overVy: 1.1, overUp: 0.35,   // m/s upwards he needs at least to get over the top, and the share of the height still missing (under a lip:
                           // a lot) his speed has to pay for; slower, he stays on the face under the lip and slides back
  lipWait: 0.28,           // s the lip holds a rider who neither turns down nor steers up: time to start the turn at the top
  lipJump: 0.45,           // m the water steps up in one physics step: the wall he climbs ends under the lip
  lipHold: 0.65,           // s at most the lip carries him while he turns back down; then the wave is gone
  lipRearm: 0.7,           // m down the face again before the next turn at the lip counts
  overT: 0.4, overDrag: 2.6,   // s over the back until the ride is over / extra 1/s drag there (the board sinks into the slow water)
});

export const SCORE = Object.freeze({
  perMetre: 4,             // along the wave
  chainBank: 2.4,          // s without a new move: the chain is banked
  chainMax: 6,             // moves: a chain this long is banked at once
  tubePerSec: 335, tubePow: 1.35,   // a tube of t s is worth tubePerSec x t^tubePow (long tubes are rare: worth more per second)
  tubeMerge: 1,            // s: out of the barrel for less than this and back in = the same tube (not two)
  tubeBank: 2,             // s: inside the tube the points so far are banked every tubeBank s (a wipeout loses only the open part)
  airBase: 220, airPerSec: 260, spin: { 1: 320, 2: 760, 3: 1300, 4: 2000 }, grab: 240, flip: { 1: 1150, 2: 2700 }, cork: 1.2,
  turn: { 'Bottom Turn': 140, 'Top Turn': 180, 'Snap': 300, 'Cutback': 380, 'Roundhouse': 560, 'Carve': 160 },
  lateDrop: 220, kickout: 0.1,
  heatSeconds: 240,
});

/* Graphics levels (pb/gfx-quality.js decides which one): the water grid, the pixel ratio, particles, post pass */
export const QUALITY = Object.freeze({
  low: { cols: 87, core: 0.85, coreW: 10, heroRows: 44, bandRows: 18, maxRows: 140, ratio: 1, particles: 520, post: false, ripples: 1, seabed: 72, skyMap: 512, skySteps: 32, skyStrips: 192, coarse: 1.8, plants: 0.22, trackEvery: 3, wakeN: 60, trackMap: 384, fanN: 24, shafts: 4, antialias: false },
  medium: { cols: 133, core: 0.5, coreW: 12, heroRows: 64, bandRows: 22, maxRows: 196, ratio: 1.5, particles: 1200, post: false, ripples: 2, seabed: 128, skyMap: 768, skySteps: 40, skyStrips: 144, coarse: 1.4, plants: 0.6, trackEvery: 3, wakeN: 110, trackMap: 384, fanN: 36, shafts: 7, antialias: false },
  high: { cols: 191, core: 0.3, coreW: 14, heroRows: 96, bandRows: 28, maxRows: 276, ratio: 1.85, particles: 2600, post: true, ripples: 2, seabed: 160, skyMap: 1024, skySteps: 60, skyStrips: 48, coarse: 1, plants: 1, trackEvery: 1, wakeN: 150, trackMap: 512, fanN: 46, shafts: 10, antialias: false },
});

export const CAMERA = Object.freeze({ fov: 60, dist: 4.4, height: 1.45, lookAhead: 3.0, paddleDist: 3.9, paddleHeight: 1.25 });
