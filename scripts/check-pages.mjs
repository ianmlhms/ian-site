#!/usr/bin/env node
// Stops a broken page before it goes live: parses (never runs) every inline script and every own
// .js file that is deployed, and looks for merge conflict markers. No dependencies.
//   node scripts/check-pages.mjs [site folder]     exit 0 = fine, 1 = broken (file:line listed)
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

// Parsing ES modules needs this flag: restart once with it.
if (!vm.SourceTextModule) {
  const again = spawnSync(process.execPath,
    ['--experimental-vm-modules', '--no-warnings', fileURLToPath(import.meta.url), ...process.argv.slice(2)],
    { stdio: 'inherit' });
  process.exit(again.status ?? 1);
}

const ROOT = resolve(process.argv[2] ?? join(fileURLToPath(import.meta.url), '../..'));
// Folders that are not uploaded (see deploy.yml) or are not ours.
const SKIP_DIRS = new Set(['.git', '.github', 'node_modules', '_site']);
const SKIP_TOP = new Set(['scripts', 'supabase', 'cloudflare', 'assets/vendor']);
const CHECKED = /\.(html|js|mjs|css|json)$/;
const CONFLICT = /^(<<<<<<<|>>>>>>>)( |$)/m;
const CLASSIC_TYPES = new Set(['', 'text/javascript', 'application/javascript']);
// HTML comments are matched first so a commented-out script is ignored; the last branch catches
// a script tag that is never closed.
const ATTRS = `(?:"[^"]*"|'[^']*'|[^>"'])*`;
const HTML_PARTS = new RegExp(
  `<!--[\\s\\S]*?-->|<script(?![\\w-])(${ATTRS})>([\\s\\S]*?)</script\\s*>|(<script(?![\\w-])${ATTRS}>)`, 'gi');

function* files(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    const rel = relative(ROOT, path);
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name) && !SKIP_TOP.has(rel)) yield* files(path);
    } else if (CHECKED.test(entry.name)) yield { path, rel };
  }
}

const lineAt = (text, index) => text.slice(0, index).split('\n').length;

/** Syntax error of `code` as {line, message}, or null. */
function parse(code, isModule, name) {
  try {
    if (isModule) new vm.SourceTextModule(code, { identifier: name });
    else new vm.Script(code, { filename: name });
    return null;
  } catch (error) {
    if (error.name !== 'SyntaxError') throw error;
    // Module errors carry no line in their stack; ask `node --check` (only ever for a broken file).
    const report = isModule
      ? spawnSync(process.execPath, ['--input-type=module', '--check'], { input: code, encoding: 'utf8' }).stderr
      : String(error.stack);
    const where = report.match(/^.*:(\d+)$/m);
    return { line: where ? Number(where[1]) : 1, message: error.message };
  }
}

const problems = [];
let scripts = 0;

for (const { path, rel } of files(ROOT)) {
  const text = readFileSync(path, 'utf8').replace(/^\uFEFF/, '');
  const conflict = CONFLICT.exec(text);
  if (conflict) problems.push(`${rel}:${lineAt(text, conflict.index)}  merge conflict marker`);

  if (/\.m?js$/.test(rel) && !rel.endsWith('.min.js')) {
    scripts++;
    // A .js file can be loaded either way; it is broken only if it parses as neither.
    const asScript = parse(text, false, rel);
    const asModule = asScript && parse(text, true, rel);
    if (asScript && asModule) {
      const error = /^\s*(import|export)\b/m.test(text) ? asModule : asScript;
      problems.push(`${rel}:${error.line}  ${error.message}`);
    }
  } else if (rel.endsWith('.html')) {
    for (const match of text.matchAll(HTML_PARTS)) {
      const [, attrs, code, unclosed] = match;
      if (unclosed) problems.push(`${rel}:${lineAt(text, match.index)}  <script> is never closed`);
      if (code === undefined || !code.trim()) continue;
      const type = (/(?:^|\s)type\s*=\s*["']?([^"'\s>]*)/i.exec(attrs)?.[1] ?? '').toLowerCase();
      // JSON-LD, import maps, templates and scripts with src= never run their inline text.
      if (/(?:^|\s)src\s*=/i.test(attrs) || (type !== 'module' && !CLASSIC_TYPES.has(type))) continue;
      scripts++;
      const error = parse(code, type === 'module', rel);
      if (error) {
        const line = lineAt(text, match.index + match[0].indexOf('>') + 1) + error.line - 1;
        problems.push(`${rel}:${line}  ${error.message}`);
      }
    }
  }
}

if (problems.length) {
  console.error(`check-pages: ${problems.length} problem(s)\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log(`check-pages: ${scripts} scripts OK`);
