// Runs the test suites one after another and exits non-zero if any fails.
//   node test/run.mjs            Node suites (simulation, balance, saves)
//   node test/run.mjs browser    browser suites (needs Playwright and a browser)
//   node test/run.mjs all        both
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const which = process.argv[2] || 'node';
if (!['node', 'browser', 'all'].includes(which)) {
  console.error(`Unknown suite set "${which}": use node, browser or all`);
  process.exit(2);
}
const suites = [];
if (which === 'node' || which === 'all')
  suites.push(
    ...[
      ['test/unit.js'],
      ['test/site.mjs'],
      ['test/world.js'],
      ['test/economy.js'],
      ['test/rules.js'],
      ['test/growth.js'],
      ['test/trade.js'],
      ['test/planning.js'],
      ['test/routes.js'],
      ['test/board.js'],
      ['test/mechanics.js'],
      ['test/saves.js'],
      ['test/recovery.js'],
      ['test/fixes.js'],
      ['test/bot.js', '1', '10', 'q'],
      ['test/bot.js', '3', '10', 'q'],
      ['test/bot.js', '1', '10', 'q', '220'],
      ['test/bot.js', '3', '10', 'q', '220'],
    ],
  );
if (which === 'browser' || which === 'all')
  suites.push(
    ...[
      'test/browser-game.mjs',
      'test/browser-world.mjs',
      'test/browser-saves.mjs',
      'test/browser-touch.mjs',
      'test/browser-interface.mjs',
      'test/browser-site.mjs',
      'test/browser-controls.mjs',
      'test/smoke.mjs',
    ].map(f => [f]),
  );

if (!suites.length) {
  console.error('No suites selected');
  process.exit(2);
}
let failed = 0;
for (const args of suites) {
  const t0 = Date.now();
  console.log('\n▶ ' + args.join(' '));
  const r = spawnSync(process.execPath, args, { cwd: root, stdio: 'inherit', env: process.env });
  const ok = r.status === 0;
  if (!ok) failed++;
  console.log((ok ? '✔ ' : '✘ ') + args.join(' ') + ' (' + ((Date.now() - t0) / 1000).toFixed(1) + ' s)');
}
console.log('\n' + (suites.length - failed) + ' of ' + suites.length + ' suites passed');
process.exit(failed ? 1 : 0);
