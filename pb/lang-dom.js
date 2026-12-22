/* Small helper for static page text (LANG.md): mark an element with data-en="English text" and its Luxembourgish markup
 * text is kept and swapped live by SiteLang. Attributes: data-en-aria, data-en-content, data-en-title, data-en-placeholder, data-en-html.
 * <title data-en="..."> works too. Needs /lang.js first. Fires "langdom" on window after every swap. */
(function () {
  "use strict";
  /* Text a game sets from script: L(lb, en) returns the active one and remembers the pair, so a live switch also swaps it. */
  var PAIRS = { lb: new Map(), en: new Map() };
  window.L = function (lb, en) {
    PAIRS.en.set(lb, en); PAIRS.lb.set(en, lb);
    return window.SiteLang && SiteLang.get() === "en" ? en : lb;
  };
  var ATTRS = [["data-en-aria", "aria-label"], ["data-en-title", "title"], ["data-en-content", "content"], ["data-en-placeholder", "placeholder"]];
  function swap(lang) {
    var en = lang === "en";
    document.documentElement.lang = lang;
    document.querySelectorAll("[data-en]").forEach(function (node) {
      if (node.dataset.lb === undefined) node.dataset.lb = node.textContent;
      var next = en ? node.dataset.en : node.dataset.lb;
      if (node.textContent !== next) node.textContent = next;
    });
    document.querySelectorAll("[data-en-html]").forEach(function (node) {
      if (node.dataset.lbHtml === undefined) node.dataset.lbHtml = node.innerHTML;
      node.innerHTML = en ? node.dataset.enHtml : node.dataset.lbHtml;
    });
    ATTRS.forEach(function (pair) {
      document.querySelectorAll("[" + pair[0] + "]").forEach(function (node) {
        var store = "lb-" + pair[1];
        if (!node.hasAttribute("data-" + store)) node.setAttribute("data-" + store, node.getAttribute(pair[1]) || "");
        node.setAttribute(pair[1], en ? node.getAttribute(pair[0]) : node.getAttribute("data-" + store));
      });
    });
    var walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (var text; (text = walker.nextNode());) if (PAIRS[lang].has(text.nodeValue)) text.nodeValue = PAIRS[lang].get(text.nodeValue);
    window.dispatchEvent(new Event("langdom"));
  }
  function start() { if (window.SiteLang) SiteLang.onChange(swap); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
