/* Findel models: aircraft, ground vehicles, people, cockpit. Contract in ../DESIGN.md 4.3, details in ../NOTES-models.md. */
export { createPlane } from './plane.js';
export { TYPES as PLANE_TYPES } from './types.js';
export { createVehicle, VEHICLE_KINDS } from './vehicles.js';

export { dockPose, DOCK } from './dock.js';
export { createCrowd, POSE, WORKER, CREW } from './crowd.js';
export { SPECIAL_IDS } from './livery-special.js';
export { createCockpit } from './cockpit.js';
