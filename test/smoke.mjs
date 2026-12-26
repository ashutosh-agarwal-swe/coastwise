// Smoke test: does the published game start, and do its main parts work, in under a minute? It plays the way a visitor
// does, with clicks alone, so it runs against the live site as well as a build.
//   node test/smoke.mjs                          the build in dist/site
//   node test/smoke.mjs https://…/coastwise/     a live site
//   BROWSER=firefox (or webkit) node test/smoke.mjs
import { check, launch, watchErrors, shot, BROWSER } from './lib/browser.mjs';
import { serveSite } from './lib/serve-site.mjs';

const own = process.argv[2] ? null : await serveSite(),
  home = process.argv[2] || own.home;
console.log(`\n· ${home} in ${BROWSER}`);
const browser = await launch();
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 760 } }),
    p = await context.newPage(),
    errs = watchErrors(p);
  const t0 = Date.now();
  await p.goto(home);
  // A machine with no graphics card may give a browser no WebGL2. The game says so, and that is all there is to check.
  const up = await p
    .waitForFunction(
      () =>
        document.querySelector('#wc') ? 'up' : document.querySelector('#fatal:not([hidden])') ? 'no graphics' : false,
      null,
      { timeout: 180000 },
    )
    .then(h => h.jsonValue());
  if (up === 'no graphics') {
    // only the browsers still on trial may stop here: Chromium draws in software, so for it this is a failure
    const said = await p.textContent('#fatal');
    check(BROWSER !== 'chromium' && /needs WebGL2/.test(said), 'without WebGL2 the game says what it needs');
    console.log(`  NOT TESTED: ${BROWSER} has no WebGL2 on this machine, so the game was not played (${said})`);
  } else {
    check(!(await p.$('#loading')), `the game is up in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    await p.click('#wc');
    const date = await p.textContent('#date');
    for (const [name, says] of [
      ['routes', 'Routes'],
      ['fleet', 'Fleet'],
      ['finance', 'Bank loan'],
      ['board', 'Open requests'],
      ['goals', 'Milestones'],
      ['chains', 'Supply chains'],
      ['land', 'regions'],
      ['menu', 'Save code'],
    ]) {
      await p.click(`[data-panel=${name}]`);
      check((await p.textContent('#panel')).includes(says), `the ${name} panel opens`);
    }
    await p.click('#mk');
    await p.waitForFunction(() => /^W[01]:/.test(document.querySelector('#code').value));
    check(true, 'a save code is made');
    await p.fill('#cname', 'Smoke Test Lines');
    await p.press('#cname', 'Tab');
    await p.click('#panel .x');
    await p.click('#tools [data-cat=build]');
    check((await p.$$('#tray .tc')).length >= 4, 'the Build tray opens');
    await p.click('#speed [data-v="4"]');
    await p.waitForFunction(
      d => document.querySelector('#date').textContent.split(' · ')[0] !== d,
      date.split(' · ')[0],
      { timeout: 240000 }, // seconds with a graphics card; without one, as long as the machine takes to draw it
    );
    check(true, 'time passes: a month has gone by');
    await p.screenshot({ path: shot('smoke.png') });
    await p.reload();
    await p.waitForSelector('#wn');
    check((await p.textContent('#coname')).includes('Smoke Test Lines'), 'the company is still there after a reload');
    for (const [file, says] of [
      ['guide.html', 'How to play Coastwise'],
      ['privacy.html', 'Privacy'],
      ['terms.html', 'Terms'],
    ]) {
      const res = await p.goto(new URL(file, home).href);
      check(res.status() === 200 && (await p.textContent('h1')).includes(says), `${file} opens`);
    }
    check(!errs.length, 'no page errors' + (errs.length ? ':\n' + errs.join('\n') : ''));
  }
} catch (e) {
  check(false, 'the smoke test stopped: ' + e.message);
} finally {
  await browser.close();
  if (own) own.close();
}
