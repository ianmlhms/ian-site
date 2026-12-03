/* ============================================================================
 * lang.js — the one language core of ian.lu (Luxembourgish "lb" + English "en"). Plain <script>, no build step, no
 * dependencies, safe in the hub, in pages, and inside game iframes. Documented in LANG.md (read that first).
 *
 *   SiteLang.get()            -> "lb" | "en"   the active language
 *   SiteLang.detect()         -> { lang, source }   what the rules say right now (source: lock|hub|param|pref|parent|browser|default)
 *   SiteLang.set(l, opts?)    -> switch + remember (opts.remember === false: switch only, e.g. a game told by the hub)
 *   SiteLang.onChange(fn)     -> fn(lang) now and on every change; returns an unsubscribe function
 *   SiteLang.t(dict, key, vars?)  -> text for the active language. dict is { key: {lb, en} } or { lb: {key}, en: {key} };
 *                                    a missing en falls back to lb, {name} in the text is replaced from vars
 *   SiteLang.withLang(url)    -> url with ?lang=<active> added (a link or iframe src that must open in this language)
 *   SiteLang.mountSwitch(host)-> builds the "LB | EN" switch inside host (every #langSw / [data-langsw] is mounted automatically)
 *   SiteLang.tellFrames()     -> posts the language to every iframe of this page (set() does it; call after adding a frame)
 *
 * Rules (Ian, 3 Dec 2026): Luxembourgish stays the default. Order of authority: <html data-lang-lock> > the hub's word
 * (window.__pbLang / __pbLang message, for games) > ?lang=lb|en > the visitor's own choice (localStorage site_lang_pref, plus the
 * account when signed in) > the live parent page (a framed game) > the browser: first of navigator.languages lb/de/fr -> lb,
 * anything else -> en. Nothing else (no German, no French).
 *
 * localStorage: site_lang_pref = the visitor's explicit choice (only written by set()); site_lang = mirror of the active language
 * for older modules that read it directly (always written). Iframe protocol, same style as __pbSndMute:
 *   hub -> game  postMessage({ __pbLang: "en" })        sent on frame load, on change, and as the answer to the ready ping
 *   game -> hub  postMessage({ __pbLangReady: 1 })      sent by every page that runs in a frame
 * Games opened by the hub as srcdoc also get window.__pbLang injected before their first script, so no flash of the wrong language.
 * ========================================================================== */
(function () {
  "use strict";
  if (window.SiteLang) return;

  var LANGS = ["lb", "en"];
  var DEFAULT_LANG = "lb";
  var PREF_KEY = "site_lang_pref";
  var MIRROR_KEY = "site_lang";
  var LB_BROWSER = ["lb", "de", "fr"];   // browser languages that get Luxembourgish; everything else gets English
  var listeners = [];

  function norm(value) {
    var short = String(value || "").toLowerCase().slice(0, 2);
    return LANGS.indexOf(short) >= 0 ? short : null;
  }
  function read(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }
  function write(key, value) { try { localStorage.setItem(key, value); } catch (e) { /* private mode: still works for this page */ } }

  function lockOf() {
    var root = document.documentElement;
    return norm(root && root.getAttribute("data-lang-lock"));
  }
  function paramOf() {
    try { return norm(new URLSearchParams(location.search).get("lang")); } catch (e) { return null; }
  }
  function parentLang() {
    try {
      if (window.parent && window.parent !== window && window.parent.SiteLang) return norm(window.parent.SiteLang.get());
    } catch (e) { /* cross-origin parent */ }
    return null;
  }
  function browserLang() {
    var list = (navigator.languages && navigator.languages.length) ? navigator.languages : [navigator.language];
    var first = String((list && list[0]) || "").toLowerCase().slice(0, 2);
    if (!first) return { lang: DEFAULT_LANG, source: "default" };
    return { lang: LB_BROWSER.indexOf(first) >= 0 ? "lb" : "en", source: "browser" };
  }

  function detect() {
    var found = lockOf();
    if (found) return { lang: found, source: "lock" };
    found = norm(window.__pbLang);
    if (found) return { lang: found, source: "hub" };
    found = paramOf();
    if (found) return { lang: found, source: "param" };
    found = norm(read(PREF_KEY));
    if (found) return { lang: found, source: "pref" };
    found = parentLang();
    if (found) return { lang: found, source: "parent" };
    return browserLang();
  }

  var current = detect().lang;
  if (!lockOf()) write(MIRROR_KEY, current);   // a locked page must not change what the rest of the site sees
  try { document.documentElement.lang = current; } catch (e) { /* no document yet */ }

  function get() { return current; }

  function tellFrames() {
    var frames = document.querySelectorAll ? document.querySelectorAll("iframe") : [];
    for (var i = 0; i < frames.length; i++) {
      try { frames[i].contentWindow.postMessage({ __pbLang: current }, "*"); } catch (e) { /* frame gone */ }
    }
  }

  function apply(next) {
    if (next === current) return false;
    current = next;
    if (!lockOf()) write(MIRROR_KEY, current);
    try { document.documentElement.lang = current; } catch (e) { /* ignore */ }
    listeners.slice().forEach(function (fn) { try { fn(current); } catch (e) { console.error(e); } });
    try { document.dispatchEvent(new CustomEvent("i18n:change", { detail: { lang: current } })); } catch (e) { /* old browser */ }
    syncSwitches();
    return true;
  }

  function set(lang, opts) {
    var next = norm(lang);
    if (!next || lockOf()) return false;
    if (!opts || opts.remember !== false) {
      write(PREF_KEY, next);
      if (window.SiteLang && typeof window.SiteLang.saveToAccount === "function") window.SiteLang.saveToAccount(next);
    }
    var changed = apply(next);
    tellFrames();
    return changed;
  }

  function onChange(fn) {
    listeners.push(fn);
    try { fn(current); } catch (e) { console.error(e); }
    return function () { listeners = listeners.filter(function (f) { return f !== fn; }); };
  }

  function t(dict, key, vars) {
    var entry;
    if (dict && dict[current] && typeof dict[current] === "object") entry = dict[current][key] != null ? dict[current][key] : (dict.lb && dict.lb[key]);
    else entry = dict && dict[key] != null ? (typeof dict[key] === "object" ? (dict[key][current] != null ? dict[key][current] : dict[key].lb) : dict[key]) : undefined;
    if (entry == null) return key;   // a missing key is visible instead of blank
    var text = String(entry);
    if (vars) text = text.replace(/\{(\w+)\}/g, function (m, name) { return vars[name] != null ? vars[name] : m; });
    return text;
  }

  function withLang(url) {
    try {
      var parsed = new URL(url, location.href);
      parsed.searchParams.set("lang", current);
      return /^[a-z][a-z0-9+.-]*:/i.test(String(url)) ? parsed.href : parsed.pathname.replace(/^\//, "/") + parsed.search + parsed.hash;
    } catch (e) { return url; }
  }

  // ---- the "LB | EN" switch ------------------------------------------------------------------------------
  function injectCss() {
    if (document.getElementById("sl-css")) return;
    var style = document.createElement("style");
    style.id = "sl-css";
    style.textContent =
      ".sl-switch{display:inline-flex;align-items:center;vertical-align:middle;font:600 13px/1 \"Geist\",system-ui,sans-serif;letter-spacing:.02em}" +
      ".sl-switch button{min-width:44px;min-height:44px;padding:0 8px;border:0;border-radius:0;background:none;color:var(--muted,#6b6b66);" +
      "font:inherit;cursor:pointer;text-decoration:underline;text-decoration-color:transparent;text-underline-offset:4px;-webkit-appearance:none;appearance:none}" +
      ".sl-switch button:hover{color:var(--green,var(--accent,#2f6df6))}" +
      ".sl-switch button.on{color:var(--ink,var(--text,#111));text-decoration-color:var(--green,var(--accent,#2f6df6));text-decoration-thickness:2px;cursor:default}" +
      ".sl-switch button:focus-visible{outline:2px solid var(--green,var(--accent,#2f6df6));outline-offset:-2px}" +
      ".sl-switch .sl-bar{color:var(--muted,#6b6b66);opacity:.5;user-select:none}";
    document.head.appendChild(style);
  }

  function mountSwitch(host) {
    if (!host || host.getAttribute("data-sl-mounted") || lockOf()) return host;
    host.setAttribute("data-sl-mounted", "1");
    injectCss();
    host.classList.add("sl-switch");
    host.setAttribute("role", "group");
    host.setAttribute("aria-label", "Language / Sprooch");
    host.innerHTML = '<button type="button" data-lang="lb" lang="lb" title="Lëtzebuergesch">LB</button><span class="sl-bar" aria-hidden="true">|</span>' +
      '<button type="button" data-lang="en" lang="en" title="English">EN</button>';
    host.addEventListener("click", function (event) {
      var button = event.target.closest && event.target.closest("button[data-lang]");
      if (button) set(button.getAttribute("data-lang"));
    });
    syncSwitches();
    return host;
  }

  function syncSwitches() {
    var hosts = document.querySelectorAll ? document.querySelectorAll(".sl-switch") : [];
    for (var i = 0; i < hosts.length; i++) {
      var buttons = hosts[i].querySelectorAll("button[data-lang]");
      for (var j = 0; j < buttons.length; j++) {
        var on = buttons[j].getAttribute("data-lang") === current;
        buttons[j].classList.toggle("on", on);
        buttons[j].setAttribute("aria-pressed", on ? "true" : "false");
      }
    }
  }

  function mountAll() {
    var hosts = document.querySelectorAll("#langSw,[data-langsw]");
    for (var i = 0; i < hosts.length; i++) mountSwitch(hosts[i]);
  }

  // ---- iframe protocol --------------------------------------------------------------------------------------
  window.addEventListener("message", function (event) {
    var data = event.data;
    if (!data || typeof data !== "object") return;
    if (data.__pbLang !== undefined && event.source === window.parent && window.parent !== window) {
      var told = norm(data.__pbLang);
      if (told && !lockOf()) { window.__pbLang = told; apply(told); }
    }
    if (data.__pbLangReady !== undefined && event.source && event.source !== window) {
      try { event.source.postMessage({ __pbLang: current }, "*"); } catch (e) { /* frame gone */ }
    }
  });
  if (window.parent && window.parent !== window) {
    try { window.parent.postMessage({ __pbLangReady: 1 }, "*"); } catch (e) { /* no parent */ }
  }
  // every frame that loads later (a game the hub opens) hears the current language as soon as it exists
  document.addEventListener("load", function (event) {
    if (event.target && event.target.tagName === "IFRAME") {
      try { event.target.contentWindow.postMessage({ __pbLang: current }, "*"); } catch (e) { /* ignore */ }
    }
  }, true);

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mountAll);
  else mountAll();

  window.SiteLang = {
    LANGS: LANGS,
    DEFAULT_LANG: DEFAULT_LANG,
    detect: detect,
    get: get,
    set: set,
    onChange: onChange,
    t: t,
    withLang: withLang,
    mountSwitch: mountSwitch,
    tellFrames: tellFrames,
    isEnglish: function () { return current === "en"; },
  };
})();
