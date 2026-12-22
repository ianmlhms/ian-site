/* The arcade bar shows the catalogue name of the game in the active language.
 * After arcade-kit.js: <script src="/pb/bar-name.js?v=1" data-lb="…" data-en="…"></script>
 * A page that picks its name at run time sets window.__barName = {lb, en} before this file. */
(function () {
  "use strict";
  var data = document.currentScript.dataset, name = window.__barName || { lb: data.lb, en: data.en };
  function paint() {
    var lang = window.SiteLang ? SiteLang.get() : window.__pbLang;
    document.querySelectorAll(".arcade-bar__title").forEach(function (node) { node.textContent = lang === "en" ? name.en : name.lb; });
  }
  function later() { setTimeout(paint, 0); }
  document.addEventListener("DOMContentLoaded", later);
  window.addEventListener("load", later);
  window.addEventListener("message", later);
  document.addEventListener("i18n:change", later);
  window.addEventListener("langdom", later);
  later();
})();
