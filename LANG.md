# Languages on ian.lu (lb + en) — how to add English to a page or a game

Decision (Ian, 3 Dec 2026): **Luxembourgish (`lb`) stays the default, English (`en`) is added.** No German, no French
versions (old `de`/`fr` texts in the code are dead data: leave them or delete them, never show them).

* Browser language `lb`, `de` or `fr` (first entry of `navigator.languages`) -> Luxembourgish. Anything else -> English.
* An "LB | EN" switch in the header changes it. The choice is remembered: `localStorage.site_lang_pref`, and in the account
  (`user_metadata.lang`) when signed in.
* `?lang=en` / `?lang=lb` on any URL overrides everything for that page view (tests, links). It is **not** stored as the
  visitor's choice.
* Personal / Luxembourg-specific pages (news, Lux Drive, Zuch/Tram sim, Schueberfouer, school pages, ...) stay
  Luxembourgish only: they set `<html data-lang-lock="lb">` (or simply do not load `lang.js`). Their arcade **tile and
  description** still have English text (arcade-catalogue.js).
* English must be natural, short and kid-friendly. Keep proper names (Ski Alpen, Schueberfouer, Mëllerdall, Mordsfall ...).
  Luxembourgish texts stay **unchanged**.

## The core: `/lang.js` (`window.SiteLang`)

Plain `<script>`, no dependencies, 11 KB (about 3 KB gzipped). Load it first (before `i18n-dict.js` / `i18n.js` / your game script).

| call | what it does |
|---|---|
| `SiteLang.get()` | `"lb"` or `"en"` — the active language |
| `SiteLang.set("en")` | switch + remember (`set(l, {remember:false})` = switch only). Tells every iframe of the page. Returns false for a locked page |
| `SiteLang.onChange(fn)` | `fn(lang)` now and on every change; returns an unsubscribe function. A document event `i18n:change` (`detail.lang`) is fired too |
| `SiteLang.detect()` | `{lang, source}` — what the rules say (source: `lock`, `hub`, `param`, `pref`, `parent`, `browser`, `default`) |
| `SiteLang.t(dict, key, vars?)` | text for the active language. `dict` = `{ key: {lb, en} }` **or** `{ lb: {key}, en: {key} }`. Missing `en` -> `lb`; `{name}` is replaced from `vars`; an unknown key returns the key (visible, never blank) |
| `SiteLang.withLang(url)` | adds `?lang=<active>` (for links/iframes that must open in this language) |
| `SiteLang.mountSwitch(host)` | builds the LB \| EN switch in `host`. Every `#langSw` / `[data-langsw]` is mounted automatically |
| `SiteLang.isEnglish()` | shortcut |

Order of authority: `<html data-lang-lock>` > the hub's word (`window.__pbLang`, for games) > `?lang=` > own choice
(`site_lang_pref`) > the live parent page > the browser. `localStorage.site_lang` always mirrors the active language (old
modules read it directly); a locked page does not write it.

## Pages (DOM translation): `i18n.js` + `i18n-dict.js`

Pages that use the shared dictionary keep doing so (`window.I18N`, `data-i18n`, `data-i18n-html`, `data-i18n-attr`,
`I18N.t(key)`). Both languages live in `i18n-dict.js` as `"key": { lb: "...", en: "..." }` (the old `de:` strings are ignored).
Script order in `<head>`: `lang.js`, `i18n-dict.js`, `i18n.js`. Bump the `?v=` of `i18n-dict.js` everywhere when you add
keys (`python3 scripts/check_site.py` checks that every `data-i18n` key exists).
A page's static text stays Luxembourgish in the markup (no-JS fallback) and `data-i18n="key"` swaps it to English.

## Games (arcade iframes)

The hub opens a game from `g.src` as `iframe.srcdoc`, so there is no URL to put `?lang=` on. What a game gets:

1. **Before its first script:** `window.__pbLang = "en" | "lb"` (injected by `pixelbreak.html` `withLangTag`).
2. **On every switch and on iframe load:** `postMessage({ __pbLang: "en" })` from the hub (same style as `__pbSndMute`).
3. **Ready ping:** a game that wants the language late can post `{ __pbLangReady: 1 }` to `window.parent`; the hub answers.
4. Pages the hub navigates to (`go:`/`href:` games, e.g. `geometrydash.html`, `connect4.html`) get `?lang=` from
   `SiteLang.withLang()` if you build the link yourself; otherwise `lang.js` finds `site_lang_pref` / the browser itself.

**Recipe for a game** (three lines, all you need):

```html
<script src="/lang.js"></script>            <!-- first script in <head> -->
...
<script>
const TXT = { start: { lb: "Ufänken", en: "Start" }, over: { lb: "Spill eriwwer", en: "Game over" } };
const tr = (key, vars) => SiteLang.t(TXT, key, vars);
SiteLang.onChange(() => renderTexts());     // called once now, again on every switch; re-draw static labels here
</script>
```

* Use `tr("key")` everywhere a player can read text: buttons, hints, game-over screens, tutorial, error messages, `aria-label`,
  `title`, `placeholder`, the `<title>`. Text drawn on a canvas must be redrawn in `onChange`.
* A game whose strings already live in an own table (`pb/mtb/i18n.js`, `pb/fouer/i18n.js`, `pb/lux-drive/i18n.js`,
  `pb/paket-express.js` TEXT, `pb/train-sim/copy.js`, `pb/kart-letzebuerg/copy.js`) keeps it: replace the "Luxembourgish
  only (6 Nov 2026)" pin (`pickLang() { return 'lb' }` and friends) by `SiteLang.get()` clamped to `lb`/`en`, and listen
  with `SiteLang.onChange`. Leave `de`/`fr` rows alone or delete them.
* Leaderboard/score names, number formats: `Intl` with `SiteLang.get() === "en" ? "en-GB" : "de-LU"`.
* The score board and game name shown by the hub come from `arcade-catalogue.js` (English names in `NAMES_EN`, English
  description in `desc`, Luxembourgish in `DESC_I18N.lb`). A game's own title strings should match them.
* `scripts/check_site.py` and the flows run with a Luxembourgish browser (`locale: "lb-LU"` in `scripts/flows/lib.mjs`
  `runFlow`), so existing assertions on Luxembourgish text keep working. A flow that tests English sets `locale: "en-US"` in its
  flow object, or opens the page with `?lang=en`.

## Rules for every package

* Luxembourgish strings unchanged (spell-check rules from AGENT-RULES still apply to new lb text).
* English: short, plain, friendly; no "AI" credit anywhere; no secrets.
* The flow `=lang` (scripts/flows/lang.mjs) must stay green; add your own flow assertion for your game in English
  (`?lang=en`): the visible UI has no Luxembourgish word left, and `?lang=lb` is unchanged.
* Lock a page that must stay Luxembourgish: `<html lang="lb" data-lang-lock="lb">`. Unlock (remove it) only when its English is done.
* Pages locked **temporarily** until their package lands: `profile.html` (account page). Locked for good (personal / school / Ian-only):
  `grades.html`, `homework.html`, `me.html`, `admin.html`, `health.html`, `messenger.html`.
