/* The city buses of Lux Drive: the measures and the driving of the two vehicles, shared by the route bake, the simulation, the view and the test.  Pure.
 * A bus is one or two rigid sections.  Every section rides on two points of its route (its axles; the rear section of the articulated bus on the joint and its axle):
 * `at` = metres behind the front axle, `nose` / `tail` = the body in front of the first and behind the second point. */
export const BUS = Object.freeze({
  width: 2.55, halfWidth: 1.275, height: 3.35,       // (with the roof boxes)
  solo: Object.freeze({ length: 12, sections: Object.freeze([Object.freeze({ at: 0, base: 5.9, nose: 2.7, tail: 3.4 })]) }),
  artic: Object.freeze({ length: 18, sections: Object.freeze([Object.freeze({ at: 0, base: 5.9, nose: 2.7, tail: 1.2 }), Object.freeze({ at: 7.7, base: 4.6, nose: -0.6, tail: 3.0 })]) }),
  accel: 1.0, decel: 1.1, lateral: 1.1,              // m/s2 (standing passengers)
  minCurveSpeed: 3.2,                                // m/s in the tightest corner
  dwell: 9,                                          // s with the doors open
  kerbGap: 0.3,                                      // m between the doors and the kerb at a stop
  minRadius: 10.5,                                   // m: the tightest bend a route may have
});
