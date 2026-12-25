/* Test phase: on ian.lu the game opens only after /findel-test.html has checked the account. Remove this file and its script tags at the launch.
 * shortcut: a lock in the page, not on the server (the code is public anyway); enough to keep it out of sight until the launch. */
(function () {
  if (!/(^|\.)ian\.lu$/.test(location.hostname)) return;
  var ok = false;
  try { ok = localStorage.getItem("findel_tester") === "1"; } catch (error) { console.warn("[findel] no storage, test access needs it", error); }
  if (!ok) { location.replace("/findel-test.html"); throw new Error("findel: test phase"); }
})();
