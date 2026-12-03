/* ============================================================================
 * i18n.js — DOM translation for ian.lu (LB · EN), on top of lang.js (SiteLang owns detection, storage, the switch and the iframe
 * protocol — see LANG.md). No build step. Load as a plain <script> in <head> AFTER lang.js, i18n-dict.js and theme.js.
 *
 *   Markup:
 *     <h1 data-i18n="key">fallback</h1>            -> textContent
 *     <p  data-i18n-html="key">fallback</p>         -> innerHTML (allows <b>, &nbsp;)
 *     <input data-i18n-attr="placeholder:key|title:key2">
 *
 *   JS API (window.I18N):
 *     t(key, lang?)     -> translated string for the active language (en falls back to lb; a missing key shows the key)
 *     lang              -> "lb" | "en"
 *     set(lang)         -> switch language, persist, re-apply, fire i18n:change
 *     apply(root?)      -> (re)translate a DOM subtree (default: document)
 *     onChange(fn)      -> subscribe to language changes (also fires once now)
 *
 *   Dynamic content rendered by other scripts should call I18N.t(...) and
 *   listen for the "i18n:change" event on document to re-render.
 * ========================================================================== */
(function () {
  "use strict";

  var SL = window.SiteLang;
  if (!SL) { console.error("i18n.js needs lang.js before it"); return; }
  var LANGS = SL.LANGS;
  var DICT = window.I18N_DICT || {};

  function t(key, l) {
    var entry = DICT[key];
    if (!entry) return key; // surfaces missing keys instead of blanking text
    return entry[l || SL.get()] || entry.lb || entry.en || key;
  }

  function applyAttrs(el) {
    var spec = el.getAttribute("data-i18n-attr");
    if (!spec) return;
    spec.split("|").forEach(function (pair) {
      var idx = pair.indexOf(":");
      if (idx < 0) return;
      var attr = pair.slice(0, idx).trim();
      var key = pair.slice(idx + 1).trim();
      if (attr && key) el.setAttribute(attr, t(key));
    });
  }

  function apply(root) {
    root = root || document;
    document.documentElement.lang = SL.get();
    root.querySelectorAll("[data-i18n]").forEach(function (el) {
      el.textContent = t(el.getAttribute("data-i18n"));
    });
    root.querySelectorAll("[data-i18n-html]").forEach(function (el) {
      el.innerHTML = t(el.getAttribute("data-i18n-html"));
    });
    root.querySelectorAll("[data-i18n-attr]").forEach(applyAttrs);
  }

  function onChange(fn) {
    document.addEventListener("i18n:change", function (e) { fn(e.detail.lang); });
    fn(SL.get()); // fire immediately so callers render in the current language
  }

  // A language change (the switch, the account, the hub telling a game) re-translates the page.
  document.addEventListener("i18n:change", function () { apply(document); });

  function boot() { apply(document); }

  window.I18N = {
    get lang() { return SL.get(); },
    t: t,
    set: function (l) { return SL.set(l); },
    apply: apply,
    onChange: onChange,
    LANGS: LANGS,
  };

  // Apply ASAP. <head> scripts run before body exists, so wait for DOM.
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
