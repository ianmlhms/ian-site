// Run from the worktree root with the browser slot and Playwright on NODE_PATH.
// Tests run sequentially so only one browser owns the GPU.
const { execFileSync } = require('node:child_process');
const { join } = require('node:path');
for (const suite of ['transfer', 'gameplay', 'traffic', 'touch']) {
  execFileSync(process.execPath, [join(__dirname, suite + '.cjs')], { stdio: 'inherit' });
}
