// Helpers who answer wants by themselves.
export function createStaff(S) {
  return { step() {}, autoAnswer(c) { S.answer(c, true); } };
}
