// Moves a player from one published build to another at the same address, the way a release does, and checks that
// nothing is lost: the company opens after the update, a downloaded save brings it back after the browser's storage is
// cleared, and going back to the old build leaves the save where it was.
//   node test/upgrade.mjs <old build> <new build>      two folders holding index.html and its scripts
import { createServer } from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import path from 'node:path';
import { check, launch, ready, watchErrors, ROOT } from './lib/browser.mjs';

const [oldDir, newDir] = process.argv.slice(2).map(d => path.resolve(d));
if (!newDir || ![oldDir, newDir].every(d => existsSync(path.join(d, 'index.html')))) {
  console.error('Usage: node test/upgrade.mjs <old build> <new build>');
  process.exit(2);
}
// One address whose files change underneath it. `page` and `scripts` can differ for a moment, as they do for a browser
// that kept the old page while the new scripts went up. Files may be kept for ten minutes, as GitHub Pages allows.
const live = { page: oldDir, scripts: oldDir, keep: 'max-age=600' };
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };
const server = createServer((req, res) => {
  const name = path.basename(new URL(req.url, 'http://localhost').pathname.replace(/\/$/, '/index.html'));
  const file = path.join(name.endsWith('.html') ? live.page : live.scripts, name);
  if (!existsSync(file)) return void res.writeHead(404).end();
  res
    .writeHead(200, { 'content-type': types[path.extname(name)] || 'image/png', 'cache-control': live.keep })
    .end(readFileSync(file));
});
await new Promise(ok => server.listen(0, '127.0.0.1', ok));
const address = `http://127.0.0.1:${server.address().port}/coastwise/`;
const publish = (page, scripts = page) => Object.assign(live, { page, scripts });
const SAVE = 'wakeline-save-v2';

const company = p =>
  p.evaluate(() => {
    const s = window.wakeline.state;
    return {
      name: s.companyName,
      date: window.Sim.dateStr(s),
      money: Math.round(s.money),
      loan: s.loan,
      ships: s.ships.length,
      terminals: s.terms.length,
      routes: s.routes.length,
      milestone: s.milestone,
    };
  });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const browser = await launch(),
  context = await browser.newContext({ viewport: { width: 1280, height: 760 }, acceptDownloads: true });
const p = await context.newPage(),
  errs = watchErrors(p);

console.log('\n· A company saved on the old build');
const fixtures = JSON.parse(gunzipSync(readFileSync(path.join(ROOT, 'test', 'fixtures.json.gz'))));
await p.goto(address);
await ready(p, errs);
await p.evaluate(text => {
  const w = window.wakeline;
  w.start(window.Sim.deserialize(text));
  w.ui.modal = null;
  document.querySelector('#modal').hidden = true;
  w.ui.paused = true;
}, fixtures['seed7-186']);
check(await p.evaluate(() => window.wakeline.autosave()), 'the old build saves it');
// a second company, set aside the way every build since 0.3.0 keeps one
await p.evaluate(async text => {
  const code = await window.wakeline.makeCode(text);
  localStorage.setItem('wakeline-prev', JSON.stringify({ name: 'Set Aside Lines', date: 'May 2030', code }));
}, fixtures['pirate-in-lock-queue-month-56']);
const before = await company(p);
console.log('  ' + JSON.stringify(before));
check(before.ships > 5 && before.routes > 1, 'it has a fleet and routes to lose');

console.log('\n· The update reaches a browser that still holds the old page');
const kept = await p.evaluate(k => localStorage.getItem(k), SAVE);
publish(oldDir, newDir);
const mixed = await context.newPage();
await mixed.goto(address);
await mixed.waitForTimeout(6000);
await mixed.close();
const after = await p.evaluate(k => localStorage.getItem(k), SAVE);
const read = t => {
  const s = JSON.parse(t);
  return [s.companyName, Math.round(s.money), s.ships.length, s.day].join();
};
check(read(after) === read(kept), 'an old page with new scripts leaves the company in its slot');

console.log('\n· The new build');
publish(newDir);
await p.goto('about:blank');
errs.length = 0;
await p.goto(address + '?new'); // ?new steps past the kept copy, as the ten minutes running out would
await ready(p, errs);
check(!(await p.evaluate(() => window.wakeline.ui.unreadable)), 'the new build opens the save');
await p.evaluate(() => {
  window.wakeline.ui.paused = true;
});
check(same(await company(p), before), 'the company is the same: ' + JSON.stringify(await company(p)));
await p.click('#wc');
await p.evaluate(() => {
  const w = window.wakeline;
  for (let i = 0; i < 300; i++) window.Sim.tick(w.state);
});
check(await p.evaluate(() => window.wakeline.autosave()), 'it plays on for a month and saves');
const later = await company(p);
await p.click('[data-panel=menu]');
check((await p.textContent('#panel')).includes('Set Aside Lines'), 'the company set aside is still listed');
await p.click('#panel .x');

console.log('\n· Restore: storage cleared, then the downloaded save opened');
await p.click('[data-panel=menu]');
const [file] = await Promise.all([p.waitForEvent('download'), p.click('#dl')]);
const saved = await file.path();
await p.evaluate(() => {
  window.wakeline.ui.holdAutosave = true; // so closing the page does not write the company back
  localStorage.clear();
});
await p.reload();
await ready(p, errs);
check(
  (await company(p)).name !== later.name || (await company(p)).ships === 0,
  'with storage cleared, the company is gone',
);
await p.click('#wc');
await p.click('[data-panel=menu]');
const [chooser] = await Promise.all([p.waitForEvent('filechooser'), p.click('#lf')]);
await chooser.setFiles(saved);
await p.waitForFunction(n => window.wakeline.state.ships.length === n, later.ships, { timeout: 60000 }).catch(() => {});
await p.evaluate(() => {
  window.wakeline.ui.paused = true;
});
const back = await company(p);
check(
  back.name === later.name && back.ships === later.ships && back.routes === later.routes,
  'the save file brings it back: ' + JSON.stringify(back),
);
await p.evaluate(() => window.wakeline.autosave());
const held = await p.evaluate(k => localStorage.getItem(k), SAVE);

console.log('\n· Rolling back');
publish(oldDir);
await p.goto('about:blank');
await p.goto(address + '?back');
await ready(p, errs);
const refused = await p.evaluate(() => !!window.wakeline.ui.unreadable);
console.log('  the old build ' + (refused ? 'says it cannot open a newer save' : 'opens the save'));
if (refused) check((await p.evaluate(k => localStorage.getItem(k), SAVE)) === held, 'and leaves it where it was');
else check((await company(p)).ships === back.ships, 'with every ship');
publish(newDir);
await p.goto('about:blank');
await p.goto(address + '?again');
await ready(p, errs);
await p.evaluate(() => {
  window.wakeline.ui.paused = true;
});
check(
  (await company(p)).ships === back.ships && !(await p.evaluate(() => window.wakeline.ui.unreadable)),
  'the new build opens it again afterwards',
);
check(!errs.length, 'no page errors' + (errs.length ? ':\n' + errs.join('\n') : ''));
await browser.close();
server.close();
