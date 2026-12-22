#!/usr/bin/env node
// Every quick check, side by side: the page check, scripts/rules/* and scripts/pacman/*.
//   node scripts/check-all.mjs      exit 0 = all passed
import { execFile } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const SCRIPTS = fileURLToPath(new URL('.', import.meta.url));
const run = promisify(execFile);
const checks = ['check-pages.mjs', ...['rules', 'pacman'].flatMap((dir) =>
  readdirSync(join(SCRIPTS, dir)).filter((f) => f.endsWith('.mjs')).map((f) => `${dir}/${f}`))];

const failed = (await Promise.all(checks.map(async (name) => {
  const started = Date.now();
  const took = () => `${((Date.now() - started) / 1000).toFixed(1)}s`;
  try {
    await run(process.execPath, [join(SCRIPTS, name)], { cwd: join(SCRIPTS, '..'), maxBuffer: 1 << 24 });
    console.log(`PASS ${name} (${took()})`);
  } catch (error) {
    console.log(`FAIL ${name} (${took()})\n${error.stdout ?? ''}${error.stderr ?? error.message}`);
    return name;
  }
}))).filter(Boolean);

console.log(failed.length ? `${failed.length} of ${checks.length} checks failed` : `all ${checks.length} checks passed`);
process.exit(failed.length ? 1 : 0);
