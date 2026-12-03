#!/usr/bin/env node
/* Ski Alpen English check (dev tool; needs the `typescript` package: TS_PATH=/path/to/typescript.js, default ~/Developer/finologee-site).
 *   node scripts/ski/i18n-check.mjs            -> t('...') keys without an English entry, English entries no t() uses, {placeholder} mismatches
 *   node scripts/ski/i18n-check.mjs --left [file...]  -> text-looking string literals NOT inside t(...) (what is still untranslated); `// i18n-keep` on the same line silences one */
import fs from 'fs'; import path from 'path'; import { pathToFileURL } from 'url';
const TS = process.env.TS_PATH || (process.env.HOME + '/Developer/finologee-site/node_modules/typescript/lib/typescript.js');
const ts = (await import(pathToFileURL(TS))).default;
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const ski = path.join(root, 'pb/ski');
const walk = (d, o = []) => { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) { if (f === 'data' || f === 'img') continue; walk(p, o); } else if (f.endsWith('.js') && !f.startsWith('harness')) o.push(p); } return o; };
const args = process.argv.slice(2); const left = args.includes('--left'); const only = args.filter((a) => !a.startsWith('--'));
const used = new Map(); const rest = []; const allLit = new Set();
for (const f of walk(ski)) {
  if (f.includes('/i18n/') || f.endsWith('/i18n.js')) continue;
  const rel = path.relative(root, f); const src = fs.readFileSync(f, 'utf8');
  const sf = ts.createSourceFile(f, src, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const lines = src.split('\n');
  const isT = (n) => n.parent && ts.isCallExpression(n.parent) && n.parent.arguments[0] === n && ts.isIdentifier(n.parent.expression) && /^(t|tr)$/.test(n.parent.expression.text);
  (function v(n) {
    if ((ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n))) {
      const line = sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
      allLit.add(n.text);
      if (isT(n)) (used.get(n.text) || used.set(n.text, []).get(n.text)).push(`${rel}:${line}`);
      else rest.push({ rel, line, s: n.text, keep: /i18n-keep/.test(lines[line - 1]) });
    } else if (ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n)) {
      const line = sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
      rest.push({ rel, line, s: n.text, keep: /i18n-keep/.test(lines[line - 1]) });
    }
    ts.forEachChild(n, v);
  })(sf);
}
if (left) {
  let n = 0;
  for (const { rel, line, s, keep } of rest) {
    if (keep || (only.length && !only.some((o) => rel.includes(o)))) continue;
    const texts = [...s.matchAll(/(?:aria-label|title|placeholder|alt)="([^"]*)"/g)].map((m) => m[1]);
    for (const p of s.replace(/<[^>]*>/g, '\u0001').replace(/<[^>]*$/, '\u0001').replace(/^[^<]*>/, '\u0001').split('\u0001')) texts.push(p);
    for (let x of texts) {
      x = x.replace(/\$\{[^}]*\}/g, '').trim();
      if (!/[A-Za-zÀ-ÿ]{2,}/.test(x)) continue;
      if (/^[a-z0-9_.#:\[\]>\-,\/=\s'"*+~()%]+$/.test(x) && !/\s[a-z]{3,}\s/.test(x)) continue;
      if (/^(https?:|\/|\.\/|\w+\.(js|css|webp|json|png))/.test(x)) continue;
      if (/[{};]|=>/.test(x) && !/\s/.test(x)) continue;
      console.log(`${rel}:${line}: ${x.slice(0, 120)}`); n++;
    }
  }
  console.log(`${n} text-looking strings outside t()`); process.exit(0);
}
const { default: EN } = await import(pathToFileURL(path.join(ski, 'i18n/index.js')));
const ph = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
let bad = 0;
for (const [k, where] of used) if (!(k in EN)) { console.log(`MISSING en: ${JSON.stringify(k)}  (${where[0]})`); bad++; }
for (const [k, v] of Object.entries(EN)) {
  if (!used.has(k) && !allLit.has(k)) { console.log(`UNUSED en key: ${JSON.stringify(k)}`); bad++; }
  if (ph(k) !== ph(v)) { console.log(`PLACEHOLDERS differ: ${JSON.stringify(k)} -> ${JSON.stringify(v)}`); bad++; }
}
console.log(`${used.size} t() keys, ${Object.keys(EN).length} English entries, ${bad} problems`);
process.exit(bad ? 1 : 0);
