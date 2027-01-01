// The bones of the figure: shared by the game and by scripts/stad/person.mjs, which makes the body around them.
// Forward is +x, up +y, right +z. The body stands at y = 0 with the arms a little away from it.
const ARM = (36 * Math.PI) / 180, // away from straight down
  UPPER = 0.285,
  FORE = 0.25,
  S = [-0.018, 1.418, 0.176];
const E = [S[0], S[1] - UPPER * Math.cos(ARM), S[2] + UPPER * Math.sin(ARM)];
const HALF = {
  clavicle: [-0.012, 1.43, 0.03],
  upperarm: S,
  forearm: E,
  hand: [E[0], E[1] - FORE * Math.cos(ARM), E[2] + FORE * Math.sin(ARM)],
  thigh: [0, 0.915, 0.091],
  shin: [0.004, 0.495, 0.088],
  foot: [-0.012, 0.088, 0.088],
  toe: [0.075, 0.03, 0.095],
};
export const JOINTS = { pelvis: [0, 0.95, 0], spine: [-0.005, 1.06, 0], chest: [-0.008, 1.22, 0], neck: [-0.02, 1.48, 0], head: [-0.008, 1.6, 0] };
for (const [name, [x, y, z]] of Object.entries(HALF)) {
  JOINTS[name + 'R'] = [x, y, z];
  JOINTS[name + 'L'] = [x, y, -z];
}
const CHAIN = { clavicle: 'chest', upperarm: 'clavicle', forearm: 'upperarm', hand: 'forearm', thigh: 'pelvis', shin: 'thigh', foot: 'shin', toe: 'foot' };
/** [name, parent], parents first. */
export const BONES = [
  ['pelvis', null],
  ['spine', 'pelvis'],
  ['chest', 'spine'],
  ['neck', 'chest'],
  ['head', 'neck'],
  ...['L', 'R'].flatMap((s) => Object.entries(CHAIN).map(([name, parent]) => [name + s, HALF[parent] ? parent + s : parent])),
];
/** What can have a colour of its own. */
export const SLOTS = ['skin', 'hair', 'top', 'legs', 'shoe', 'sole', 'lace'];
