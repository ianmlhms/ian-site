/* Shared Supabase auth for ian.lu. ES module. */
import "./i18n-dict.js?v=66";
import { openAuthDialog, openFaceDialog, openPasskeyDialog } from "./auth-ui.js?v=12";
import { esc } from "./pin-pad.js?v=5";
import {
  openProfilePinDialog,
  resetPinBriefing,
  startPinBriefing,
} from "./pin-brief.js?v=11";
import * as quick from "./quick-login.js?v=2";

const cfg = window.PB_CONFIG || {};
const PASSWORD_ALPHABET =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZ" +
  "abcdefghijklmnopqrstuvwxyz" +
  "0123456789-_";
const RANDOM_PASSWORD_LENGTH = 32;
const PIN_FUNCTION = "auth-pin";
const KART_ALLOWED_PAGES = new Set([
  "kart-account.html",
  "kart-link.html",
  "kart.html",
  "privacy.html",
]);

export const authConfigured =
  /^https:\/\/.+\.supabase\.co\/?$/.test(
    (cfg.url || "").trim(),
  ) && (cfg.anonKey || "").trim().length > 20;

// One cache for every URL variant of this module. Multiple
// GoTrue clients race on refresh and corrupt the session.
const _g = (window.__pbAuth = window.__pbAuth || {
  sb: null,
  ready: null,
  session: null,
  cbs: [],
});

async function getCreateClient() {
  if (window.supabase?.createClient) {
    return window.supabase.createClient;
  }
  try {
    const module = await import(
      "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.117.1/+esm"
    );
    return module.createClient;
  } catch {
    const module = await import(
      "https://esm.sh/@supabase/supabase-js@2.117.1"
    );
    return module.createClient;
  }
}

function storedSession() {
  try {
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (!/^sb-.+-auth-token$/.test(key)) continue;
      const parsed = JSON.parse(
        localStorage.getItem(key) || "null",
      );
      const stored = parsed?.currentSession || parsed;
      if (stored?.access_token &&
          stored?.refresh_token && stored?.user) {
        return stored;
      }
    }
  } catch { /* unreadable storage means no recovery hint */ }
  return null;
}

/** Synchronous best guess, for chrome that must decide before the client is up.
 *  theme.js makes the same read before first paint; this one is for the pages
 *  that still have to answer the question when the client never came up at all. */
export const hasStoredSession = () => Boolean(storedSession());

/* The CSS for the hub's sign-in banner, 🔒 badges and .signed-in-only elements
 * keys off this class, so it has to be corrected the moment the truth is known —
 * in both directions, since theme.js sets it optimistically before first paint. */
function markSignedIn(current) {
  document.documentElement.classList.toggle("auth-in", Boolean(current));
}

export function isKartAccount(current = _g.session) {
  return current?.user?.user_metadata?.account_kind === "kart";
}

function pageName() {
  return location.pathname.split("/").filter(Boolean).pop() || "index.html";
}

function guardKartAccount(current) {
  if (!isKartAccount(current) || KART_ALLOWED_PAGES.has(pageName())) return false;
  location.replace(`${location.origin}/kart-account.html`);
  return true;
}

function parentHandlesPresence() {
  if (window.top === window) return false;
  try {
    return Boolean(window.parent.__pbAuth);
  } catch {
    return false;
  }
}

function startPresencePing() {
  if (!_g.sb || parentHandlesPresence()) return;
  if (!_g.presenceModule) {
    _g.presenceModule = import("./presence-ping.js?v=10");
  }
  void _g.presenceModule
    .then(({ startPresence }) => startPresence(_g.sb, () => _g.session))
    .catch((error) => {
      if (_g.presenceImportWarned) return;
      _g.presenceImportWarned = true;
      console.warn("[presence] module failed to load", error);
    });
  if (!_g.session?.user?.id) return;
  if (!_g.noticeModule) _g.noticeModule = import("./site-notice.js?v=5");
  void _g.noticeModule
    .then(({ showNotices }) => showNotices(_g.sb, () => _g.session))
    .catch((error) => console.warn("[notice] module failed to load", error));
  startAccountCheck();
  startInvitePop();
}

/* Game invites reach you on every page (popup, or a slim banner during a live
 * game): see invite-pop.js. Top-level pages only, never kart-only accounts, and
 * the module is fetched once the page is idle so it never competes with load. */
function startInvitePop() {
  if (window.top !== window || isKartAccount() || !_g.sb || !_g.session?.user?.id) return;
  if (_g.inviteModule) {
    void _g.inviteModule
      .then(({ startInvitePop: start }) => start(_g.sb, () => _g.session))
      .catch((error) => console.warn("[invites] module failed to load", error));
    return;
  }
  if (_g.inviteScheduled) return;
  _g.inviteScheduled = true;
  const load = () => {
    _g.inviteModule = import("./invite-pop.js?v=4");
    startInvitePop();
  };
  if ("requestIdleCallback" in window) window.requestIdleCallback(load, { timeout: 3000 });
  else setTimeout(load, 1500);
}

/* One-time "is your username and class still right?" popup. Top-level pages
 * only (never the arcade iframes), and never for kart accounts. */
function accountCheckedToday() {
  const uid = _g.session?.user?.id;
  if (!uid) return false;
  try {
    // written by account-check.js once the server has said "already checked"
    return localStorage.getItem("accountCheckedDay") ===
      `${uid}|${new Date().toISOString().slice(0, 10)}`;
  } catch {
    return false;
  }
}

function startAccountCheck() {
  if (window.top !== window || isKartAccount()) return;
  // Checked accounts skip the module (27 KB) and its two requests on every page.
  if (accountCheckedToday()) return;
  if (!_g.accountCheckModule) {
    _g.accountCheckModule = import("./account-check.js?v=22");
  }
  void _g.accountCheckModule
    .then(({ startAccountCheck: start }) => start(_g.sb, () => _g.session))
    .catch((error) => console.warn("[account-check] module failed to load", error));
}

// Most pages import auth.js before they ask for the asynchronous client. Use the
// stored session as an immediate guard, then verify again when GoTrue is ready.
guardKartAccount(_g.session || storedSession());

async function recoverSession(sb, data) {
  if (data.session) return data;
  const stored = storedSession();
  if (!stored) return data;
  try {
    const result = await sb.auth.setSession({
      access_token: stored.access_token,
      refresh_token: stored.refresh_token,
    });
    return result.data?.session ? result.data : data;
  } catch {
    return data;
  }
}

function notifyAuth(event, current) {
  _g.session = current;
  markSignedIn(current);
  startPresencePing();
  if (guardKartAccount(current)) return;
  const userId = current?.user?.id || null;
  const changed = userId !== _g.lastUid;
  if (changed && current) {
    void ensureProfile().finally(schedulePinBriefing);
  } else {
    schedulePinBriefing();
  }
  const quiet = event === "TOKEN_REFRESHED" ||
    event === "SIGNED_IN" || event === "INITIAL_SESSION";
  if (quiet && !changed) return;
  _g.lastUid = userId;
  _g.cbs.forEach((callback) => callback(current));
}

/* upsert_profile only creates the profile row when it is missing. It used to be
 * awaited on EVERY page load before client() resolved — one extra round-trip
 * (and one database call) in front of every page's content. Now it runs beside
 * the page, and a successful answer is remembered per account for the day. */
const PROFILE_ENSURED_KEY = "profileEnsured";
const profileStamp = (uid) => `${uid}|${new Date().toISOString().slice(0, 10)}`;

function profileEnsuredToday(uid) {
  try {
    return localStorage.getItem(PROFILE_ENSURED_KEY) === profileStamp(uid);
  } catch {
    return false;   // storage unavailable: just ask the server again
  }
}

async function ensureProfile() {
  const current = _g.session;
  const name = current?.user?.user_metadata?.username;
  const uid = current?.user?.id;
  if (!_g.sb || !current || !name || !uid || isKartAccount(current)) return;
  if (profileEnsuredToday(uid)) return;
  try {
    const { error } = await _g.sb.rpc("upsert_profile", {
      p_username: String(name).slice(0, 24),
    });
    if (error) {
      console.warn("profile setup failed", error.message);
      return;
    }
    try {
      localStorage.setItem(PROFILE_ENSURED_KEY, profileStamp(uid));
    } catch { /* storage unavailable: asked again on the next page */ }
  } catch (error) {
    console.warn("profile setup failed", error);
  }
}

function schedulePinBriefing() {
  if (isKartAccount() || pageName() === "kart-account.html") {
    resetPinBriefing();
    return;
  }
  injectCss();
  if (document.body) {
    void startPinBriefing(uiDeps);
    return;
  }
  document.addEventListener(
    "DOMContentLoaded",
    () => void startPinBriefing(uiDeps),
    { once: true },
  );
}

/* Language (lang.js): the account remembers the chosen language in user_metadata.lang (merged by updateUser, nothing new in the DB).
 * A device without an own choice takes the account's; an own choice is pushed up when it is made (SiteLang.set). */
function syncAccountLanguage(current) {
  const siteLang = window.SiteLang;
  if (!siteLang) return;
  siteLang.saveToAccount = (lang) => {
    if (!_g.sb || !_g.session || _g.session.user?.user_metadata?.lang === lang) return;
    _g.sb.auth.updateUser({ data: { lang } }).catch((error) => console.warn("language sync", error));
  };
  const saved = current?.user?.user_metadata?.lang;
  let hasOwnChoice = false;
  try { hasOwnChoice = Boolean(localStorage.getItem("site_lang_pref")); } catch { /* storage blocked */ }
  if (!hasOwnChoice && siteLang.LANGS.includes(saved)) siteLang.set(saved);
}

async function initializeClient() {
  const createClient = await getCreateClient();
  _g.sb = createClient(
    cfg.url.replace(/\/$/, ""),
    cfg.anonKey,
  );
  const initial = await _g.sb.auth.getSession();
  const data = await recoverSession(_g.sb, initial.data);
  _g.session = data.session;
  markSignedIn(data.session);
  syncAccountLanguage(data.session);
  _g.lastUid = data.session?.user?.id || null;
  _g.sb.auth.onAuthStateChange(notifyAuth);
  startPresencePing();
  if (guardKartAccount(data.session)) return _g.sb;
  // Not awaited (see ensureProfile): pages get their client one round-trip sooner.
  void ensureProfile().finally(schedulePinBriefing);
  return _g.sb;
}

export async function client() {
  // Await initialisation whenever it has been started. `initializeClient` assigns
  // `_g.sb` before it awaits the session, so returning on `_g.sb` alone handed a
  // second caller a client whose `session()` was still empty — rtc-ring.js reads
  // the session immediately after awaiting this and would see nobody signed in.
  //
  // Caching the rejected promise left one bad boot — CDN blocked, offline for a
  // moment — reading as "signed out" for the rest of the page's life, which is how
  // the sign-in banner ended up in front of a signed-in user. Clear it so the next
  // caller (or the next onAuth pass) genuinely retries.
  if (!_g.ready) {
    // An older copy of this module (different ?v=) may already have built the
    // client without recording a promise. Reuse it rather than creating a second
    // session-managing client, which is the race this cache exists to prevent.
    if (_g.sb) {
      startPresencePing();
      return _g.sb;
    }
    _g.ready = initializeClient().catch((error) => {
      _g.ready = null;
      throw error;
    });
  }
  await _g.ready;
  startPresencePing();
  return _g.sb;
}

export const session = () => _g.session;

export const username = () => _g.session
  ? (_g.session.user.user_metadata?.username ||
    _g.session.user.email)
  : null;

export function onAuth(callback) {
  _g.cbs.push(callback);
}

function randomPassword() {
  const bytes = new Uint8Array(RANDOM_PASSWORD_LENGTH);
  crypto.getRandomValues(bytes);
  return Array.from(
    bytes,
    (byte) => PASSWORD_ALPHABET[byte & 63],
  ).join("");
}

/* Thrown when auth-pin itself is unreachable, as opposed to it answering
 * "those credentials are wrong". Only the former may fall back to GoTrue —
 * falling back on a genuine rejection would just retry a bad password. */
class PinServiceDown extends Error {}

/** A rejection carries our own JSON body; anything else is the service failing. */
function isServiceDown(error, data) {
  if (!error) return !data;
  const status = error.context?.status;
  return typeof status !== "number" || status === 404 || status >= 500;
}

async function invokePin(body) {
  const sb = await client();
  const { data, error } = await sb.functions.invoke(
    PIN_FUNCTION,
    { body },
  );
  if (error || !data || data.error) {
    if (isServiceDown(error, data)) throw new PinServiceDown("PIN service unavailable");
    throw new Error("PIN request failed");
  }
  return data;
}

export async function loginWithPin(identifier, pin) {
  const sb = await client();
  const data = await invokePin({
    action: "login",
    identifier,
    pin,
  });
  if (!data.hashed_token) throw new Error("PIN request failed");
  const result = await sb.auth.verifyOtp({
    type: "email",
    token_hash: data.hashed_token,
  });
  if (result.error) throw result.error;
  return result.data;
}

const MERGE_PROOF_STORAGE_KEY = "ianlu-merge-proof";
const PROOF_ERROR = Object.freeze({
  wrong: "wrong_credentials",
  unavailable: "unavailable",
  cannotMerge: "cannot_merge",
});
const INSUFFICIENT_PRIVILEGE = "42501";

function proofError(code, message, cause) {
  return Object.assign(new Error(message), { code, cause });
}

/** auth-pin answers a PIN login with a magic-link hash, a password login with a session. */
async function openProofSession(proof, data) {
  const accessToken = data.session?.access_token;
  const refreshToken = data.session?.refresh_token;
  if (accessToken && refreshToken) {
    const { error } = await proof.auth.setSession({
      access_token: accessToken,
      refresh_token: refreshToken,
    });
    if (error) throw error;
    return;
  }
  if (!data.hashed_token) throw proofError(PROOF_ERROR.wrong, "no session returned");
  const { error } = await proof.auth.verifyOtp({
    type: "email",
    token_hash: data.hashed_token,
  });
  if (error) throw error;
}

async function requestMergeTicket(data) {
  const createClient = await getCreateClient();
  const proof = createClient(cfg.url.replace(/\/$/, ""), cfg.anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
      storageKey: MERGE_PROOF_STORAGE_KEY,
    },
  });
  try {
    await openProofSession(proof, data);
    const { data: ticket, error } = await proof.rpc("issue_merge_ticket");
    if (error) throw error;
    return ticket;
  } finally {
    const { error } = await proof.auth.signOut({ scope: "local" });
    if (error) console.warn("[merge] could not clear the proof session", error);
  }
}

/** Proves ownership of ANOTHER account (PIN or password) without touching the
 *  main session, and resolves to a one-time merge ticket issued as that account. */
export async function proveOtherAccount(identifier, secret) {
  const proofSecret = String(secret ?? "");
  if (!identifier || !proofSecret) {
    throw proofError(PROOF_ERROR.wrong, "missing credentials");
  }
  const credential = /^\d+$/.test(proofSecret)
    ? { pin: proofSecret }
    : { password: proofSecret };
  let data;
  try {
    data = await invokePin({ action: "login", identifier, ...credential });
  } catch (error) {
    const down = error instanceof PinServiceDown;
    throw proofError(
      down ? PROOF_ERROR.unavailable : PROOF_ERROR.wrong,
      down ? "PIN service unavailable" : "wrong PIN or password",
      error,
    );
  }
  try {
    const ticket = await requestMergeTicket(data);
    if (!ticket) throw new Error("no merge ticket returned");
    return ticket;
  } catch (error) {
    if (Object.values(PROOF_ERROR).includes(error?.code)) throw error;
    const blocked = error?.code === INSUFFICIENT_PRIVILEGE;
    throw proofError(
      blocked ? PROOF_ERROR.cannotMerge : PROOF_ERROR.unavailable,
      blocked ? "this account cannot be merged" : "merge ticket request failed",
      error,
    );
  }
}

export async function loginWithPassword(
  identifier,
  password,
) {
  const sb = await client();
  let data;
  try {
    data = await invokePin({ action: "login", identifier, password });
  } catch (error) {
    // auth-pin down. Legacy accounts still have a real password GoTrue knows,
    // so sign them in directly rather than locking the whole site out — which
    // is exactly what happened when the frontend shipped ahead of the function.
    // Only works with an email; username resolution needs the service role.
    if (!(error instanceof PinServiceDown) || !identifier.includes("@")) throw error;
    const direct = await sb.auth.signInWithPassword({ email: identifier, password });
    if (direct.error) throw direct.error;
    return direct.data;
  }
  const accessToken = data.session?.access_token;
  const refreshToken = data.session?.refresh_token;
  if (!accessToken || !refreshToken) {
    throw new Error("Password request failed");
  }
  const result = await sb.auth.setSession({
    access_token: accessToken,
    refresh_token: refreshToken,
  });
  if (result.error) throw result.error;
  return result.data;
}

export async function signIn(identifier, password) {
  return loginWithPassword(identifier, password);
}

export async function signUp(email, _password, uname) {
  return signUpRandom(email, uname);
}

export async function signUpRandom(email, uname) {
  const sb = await client();
  const password = randomPassword();
  _g.pinSetupPending = true;
  const { data, error } = await sb.auth.signUp({
    email,
    password,
    options: {
      data: { username: uname, pin_account: true },
    },
  });
  if (error) {
    _g.pinSetupPending = false;
    throw error;
  }
  if (!data.session) _g.pinSetupPending = false;
  return data;
}

export async function setPin(pin, length, proof = {}) {
  _g.pinSetupPending = true;
  try {
    const data = await invokePin({
      action: "set",
      pin,
      length,
      currentCredential: proof.currentCredential || "",
      recovery: proof.recovery === true,
    });
    _g.pinSetupPending = false;
    schedulePinBriefing();
    return data;
  } catch (error) {
    _g.pinSetupPending = false;
    throw error;
  }
}

export async function pinStatus() {
  const sb = await client();
  const [pinResult, edgeStatus] = await Promise.all([
    sb.rpc("has_pin"),
    invokePin({ action: "status" }),
  ]);
  if (pinResult.error) throw pinResult.error;
  return Object.freeze({
    hasPin: pinResult.data === true,
    isLegacy: edgeStatus.isLegacy === true,
  });
}

export async function resetPin(email) {
  const sb = await client();
  const redirectTo = location.href.replace(/#.*$/, "");
  const { error } = await sb.auth.resetPasswordForEmail(
    email,
    { redirectTo },
  );
  if (error) throw error;
}

/** Yes/no: does this username or e-mail belong to an account? (works signed out) */
export async function accountExists(identifier) {
  const sb = await client();
  const { data, error } = await sb.rpc("account_exists", { p_identifier: identifier });
  if (error) throw error;
  return data === true;
}

export async function signOut() {
  const sb = await client();
  const { error } = await sb.auth.signOut();
  if (error) throw error;
  resetPinBriefing();
}

/* ---------- Face ID / passkey and face scan (quick-login.js) ----------
 * Extras next to the PIN: every one of them may fail, and the dialogs then
 * leave the normal login right where it was. */

export const passkeySupported = () => quick.passkeySupported();
export const passkeyCancelled = (error) => quick.passkeyCancelled(error);
export const passkeyAlreadyHere = (error) => quick.passkeyAlreadyHere(error);

export async function loginWithPasskey() {
  return quick.passkeyLogin(await client());
}

export async function registerPasskey() {
  if (!session()) throw new Error("not signed in");
  return quick.passkeyRegister(await client());
}

export async function listPasskeys() {
  if (!session()) return [];
  return quick.passkeyList(await client());
}

export async function removePasskey(passkeyId) {
  return quick.passkeyRemove(await client(), passkeyId);
}

/** Usernames whose face is saved on this device (no keys, no face data). */
export const faceLoginAccounts = () =>
  quick.faceEntries().map((entry) => Object.freeze({
    userId: entry.userId,
    username: entry.username,
  }));

/** This browser holds a working (v2) face key for the signed-in player. */
export const hasFaceHere = () => {
  const entry = _g.session?.user?.id && quick.faceEntryFor(_g.session.user.id);
  return Boolean(entry && !entry.legacy);
};

/** A face saved by the first version (no PIN check back then) that must be scanned again. */
export const faceNeedsRescan = () =>
  Boolean(_g.session?.user?.id && quick.faceEntryFor(_g.session.user.id)?.legacy);

export async function loginWithFace(entry) {
  return quick.faceLogin(await client(), entry);
}

/** Server-side check of the signed-in player's PIN (or old password). */
export async function reauthenticate(credential) {
  if (!session()) throw new Error("not signed in");
  return quick.faceReauth(await client(), credential);
}

export async function enrollFace(face, credential) {
  const current = session();
  if (!current || isKartAccount(current)) throw new Error("not signed in");
  return quick.faceEnroll(await client(), {
    userId: current.user.id,
    username: username(),
    face,
    credential,
  });
}

export async function forgetFace() {
  const current = session();
  if (!current) return;
  await quick.faceForget(await client(), current.user.id);
}

export async function listFaceDevices() {
  const current = session();
  if (!current) return [];
  return quick.faceDevices(await client(), current.user.id);
}

export async function removeFaceDevice(deviceId) {
  const current = session();
  if (!current) throw new Error("not signed in");
  return quick.faceDeviceRemove(await client(), current.user.id, deviceId);
}

export async function forgetAllFaces() {
  const current = session();
  if (!current) throw new Error("not signed in");
  return quick.faceForgetAll(await client(), current.user.id);
}

/** Admins (app_admins) cannot use the face scan; the server refuses it anyway.
 *  Unknown (request failed) counts as admin here, so the option stays hidden. */
export async function isAdmin() {
  const userId = _g.session?.user?.id;
  if (!userId) return false;
  if (_g.adminCheck?.userId !== userId) {
    const pending = client()
      .then((sb) => sb.rpc("is_admin"))
      .then(({ data, error }) => {
        if (error) throw error;
        return data === true;
      });
    _g.adminCheck = { userId, pending };
    pending.catch(() => {
      if (_g.adminCheck?.pending === pending) _g.adminCheck = null;
    });
  }
  try {
    return await _g.adminCheck.pending;
  } catch (error) {
    console.warn("[face] admin check failed", error);
    return true;
  }
}

const uiDeps = Object.freeze({
  session,
  isKartAccount,
  username,
  signOut,
  loginPin: loginWithPin,
  loginPassword: loginWithPassword,
  signUpRandom,
  setPin,
  pinStatus,
  resetPin,
  accountExists,
  pinSetupPending: () => _g.pinSetupPending === true,
  passkeySupported,
  loginPasskey: loginWithPasskey,
  passkeyCancelled,
  passkeyAlreadyHere,
  registerPasskey,
  reauth: reauthenticate,
  faceEntries: quick.faceEntries,
  loginFace: loginWithFace,
  enrollFace,
});

/* Appended last so it outranks the per-page <style> blocks, which would
 * otherwise dictate how the modal's inputs and buttons look. */
function injectCss() {
  if (document.getElementById("auth-css")) return;
  const link = document.createElement("link");
  link.id = "auth-css";
  link.rel = "stylesheet";
  // resolved against this module, not the page: a relative "auth.css" 404s on /pb/… (and any other sub-path) pages
  link.href = new URL("auth.css?v=4", import.meta.url).href;
  document.head.appendChild(link);
}

export function openAuthModal() {
  injectCss();
  openAuthDialog(uiDeps);
}

export function openPinSetup() {
  injectCss();
  if (!session()) {
    openAuthModal();
    return;
  }
  if (isKartAccount()) return;
  void openProfilePinDialog(uiDeps);
}

/** PIN check, then camera dialog that saves the signed-in player's face on this device. */
export async function openFaceSetup(onDone) {
  injectCss();
  if (!session() || isKartAccount() || await isAdmin()) return;
  openFaceDialog(uiDeps, { mode: "enroll", onDone });
}

/** PIN check, then "Face ID aschalten" (a Supabase passkey for this device). */
export function openPasskeySetup(onDone) {
  injectCss();
  if (!session() || isKartAccount()) return;
  openPasskeyDialog(uiDeps, { onDone });
}

export function mountAccountButton(host) {
  injectCss();
  const existing = host.querySelector(".auth-btn");
  const button = existing || document.createElement("button");
  const sync = () => {
    const label = session()
      ? `👤 ${esc(username())}`
      : "👤 " + esc(window.I18N?.t?.("auth.signinShort") || "Sign in");
    button.innerHTML = label;
  };
  if (!existing) {
    button.className = "auth-btn";
    button.addEventListener("click", openAuthModal);
    host.appendChild(button);
    onAuth(sync);
    client().then(sync).catch(sync);
  }
  sync();
  return button;
}
