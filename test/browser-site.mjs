// The published game around the edges: slow and broken connections, the sizes and pointers of real devices, use without
// a mouse or without sight, deleting everything, news, reports and staging. Run npm run package first.
//   node test/browser-site.mjs [words from a section's name]
import path from 'node:path';
import { check, launch, ready, section as run, shot, watchErrors, finish, ROOT } from './lib/browser.mjs';
import { serveSite } from './lib/serve-site.mjs';
import { audit } from './lib/access.mjs';

const pw = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const devices = pw.devices || pw.default.devices;
const only = process.argv.slice(2).join(' ').toLowerCase();
const section = (name, fn) => (name.toLowerCase().includes(only) ? run(name, fn) : null);
const site = await serveSite({ local: true });
const open = async (options = {}) => {
  const b = await launch(),
    c = await b.newContext({ viewport: { width: 1280, height: 760 }, ...options }),
    p = await c.newPage();
  return { b, c, p, errs: watchErrors(p) };
};
const play = async o => {
  const v = await open(o);
  await v.p.goto(site.home);
  await ready(v.p, v.errs);
  await v.p.click('#wc');
  return v;
};

await section('A slow connection', async () => {
  const { b, c, p, errs } = await open();
  const net = await c.newCDPSession(p);
  await net.send('Network.enable');
  // a poor phone signal: 400 kbit/s, and 400 ms before anything answers
  await net.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 400,
    downloadThroughput: 50000,
    uploadThroughput: 50000,
  });
  const t0 = Date.now(),
    s = () => ((Date.now() - t0) / 1000).toFixed(1) + ' s';
  await p.goto(site.home, { waitUntil: 'commit' });
  await p.waitForSelector('#loading-now');
  const first = Date.now() - t0;
  check(first < 4000, `the loading screen is up in ${s()}`);
  check(
    (await p.textContent('#loading-now')) === 'Loading the coast…' && (await p.isVisible('#loading')),
    'and says what is happening',
  );
  await p.screenshot({ path: shot('site-loading.png') });
  await ready(p, errs);
  check(!(await p.$('#loading')), `the game follows in ${s()}`);
  check(Date.now() - t0 < 30000, 'within half a minute');
  finish(errs);
  await b.close();
});

await section('A connection that drops', async () => {
  for (const lost of ['sim.js', 'ui.js']) {
    const { b, p } = await open();
    site.drop = n => n === lost;
    await p.goto(site.home).catch(() => {});
    await p.waitForSelector('#loading-again:not([hidden])');
    check(
      /did not arrive/.test(await p.textContent('#loading-now')),
      `without ${lost} the page says part of the game is missing`,
    );
    check(await p.isVisible('#loading-again'), 'and offers to reload');
    if (lost === 'ui.js') await p.screenshot({ path: shot('site-dropped.png') });
    site.drop = () => false;
    await p.click('#loading-again');
    await ready(p);
    check(!(await p.$('#loading')), 'which works once the connection is back');
    await b.close();
  }
  const { b, p, errs } = await play();
  site.drop = () => true;
  await p.evaluate(() => {
    for (let i = 0; i < 300; i++) window.Sim.tick(window.wakeline.state);
  });
  check(
    await p.evaluate(() => window.wakeline.autosave()),
    'once loaded, the game plays and saves with no connection at all',
  );
  site.drop = () => false;
  finish(errs);
  await b.close();
});

// size, pixel density and touch of real devices, in Chromium; their own browsers are the release's manual check
for (const name of [
  'iPhone SE (3rd gen)',
  'iPhone 15 Pro Max',
  'iPhone 15 Pro Max landscape',
  'Pixel 7',
  'Galaxy S24',
  'iPad Mini',
  'iPad Pro 11 landscape',
  'a small laptop',
  'a full HD screen',
])
  await section('On ' + name, async () => {
    const d =
      devices[name] ||
      {
        'a small laptop': { viewport: { width: 1366, height: 768 } },
        'a full HD screen': { viewport: { width: 1920, height: 1080 } },
      }[name];
    if (!d) return check(false, 'Playwright does not know this device');
    const { defaultBrowserType, ...options } = d;
    void defaultBrowserType;
    options.deviceScaleFactor = 1; // three times the pixels says nothing more here and takes nine times as long to draw
    const { b, p, errs } = await play(options);
    const press = sel => (d.hasTouch ? p.tap(sel) : p.click(sel));
    const { width, height } = p.viewportSize();
    const fits = sel =>
      p.$eval(sel, e => {
        const r = e.getBoundingClientRect();
        return r.width > 0 && r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1;
      });
    check((await fits('#top')) && (await fits('#dock')), `the bars fit ${width} × ${height}`);
    check(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nothing sticks out sideways');
    await press('[data-panel=routes]');
    check(
      (await fits('#panel')) && (await p.$eval('#panel', e => e.clientHeight)) >= 150,
      'a panel fits, with room to read',
    );
    await press('#panel .x');
    await press('#tools [data-cat=build]');
    await press('#tray .tc');
    check(await p.evaluate(() => window.wakeline.ui.tool.kind === 'build'), 'a tool can be picked');
    if (d.hasTouch) {
      const small = await p.evaluate(
        () =>
          [...document.querySelectorAll('#tools button, #tray button, #top .btns button')]
            .map(e => e.getBoundingClientRect())
            .filter(r => r.width && (r.height < 43 || r.width < 43)).length,
      );
      check(!small, 'every button is big enough for a finger');
    }
    await p.screenshot({ path: shot('site-' + name.replace(/\W+/g, '-').toLowerCase() + '.png') });
    finish(errs);
    await b.close();
  });

await section('For everyone: names, contrast, sizes', async () => {
  const { b, p, errs } = await open();
  const look = async what => {
    const faults = await audit(p);
    check(!faults.length, what + (faults.length ? ':\n       ' + faults.slice(0, 12).join('\n       ') : ''));
  };
  await p.goto(site.home);
  await ready(p, errs);
  await look('the welcome');
  await p.click('#wc');
  // a company with something in every panel
  const { default: ck } = await import('./lib/check.cjs');
  await p.evaluate(t => {
    const w = window.wakeline;
    w.start(window.Sim.deserialize(t));
    w.ui.paused = true;
    w.ui.news.push({ date: 'Jan 2026', msg: 'A town grew', x: 5, y: 5 });
    w.ui.newsOpen = true;
  }, ck.fixture('seed7-186'));
  await look('the bars and the map');
  for (const name of ['routes', 'fleet', 'finance', 'board', 'goals', 'chains', 'land', 'menu']) {
    await p.evaluate(n => window.wakeline.openPanel(n), name);
    await look('the ' + name + ' panel');
  }
  await p.evaluate(() => {
    const w = window.wakeline;
    w.openPanel(null);
    w.select({ ship: w.state.ships[0].id });
  });
  await look('a ship');
  await p.evaluate(() => window.wakeline.openPanel(null));
  for (const cat of ['build', 'dredge', 'route', 'defence', 'guard']) {
    await p.evaluate(c => document.querySelector(`#tools [data-cat=${c}]`).click(), cat);
    await look('the ' + cat + ' tray');
  }
  await p.evaluate(() => {
    window.wakeline.toast('good', 'Good news');
    window.wakeline.toast('bad', 'Bad news, far away', 9, 9);
    window.wakeline.toast('warn', 'A warning');
  });
  // they fade in; one that leaves meanwhile takes its animation with it, which is no failure
  await p.evaluate(() => Promise.allSettled(document.getAnimations().map(a => a.finished)).then(() => {}));
  await look('notifications');
  await p.evaluate(() => (window.wakeline.state.ships = null));
  await p.evaluate(() => (window.wakeline.ui.paused = false));
  await p.waitForSelector('#crash-go');
  await look('the crash screen');
  for (const f of ['guide.html', 'privacy.html', 'terms.html', 'nothing-here']) {
    await p.goto(site.home + f);
    await look(f);
    const levels = await p.$$eval('h1, h2, h3, h4', hs => hs.map(h => +h.tagName[1]));
    check(
      levels[0] === 1 && levels.every((l, k) => !k || l <= levels[k - 1] + 1),
      f + ': headings go down one level at a time',
    );
  }
  await b.close();
});

await section('At four times the size', async () => {
  // WCAG 1.4.10: a 1,280-pixel window zoomed to 400% is 320 pixels wide
  const { b, p } = await open({ viewport: { width: 320, height: 256 } });
  for (const f of ['guide.html', 'privacy.html', 'terms.html', 'nothing-here']) {
    await p.goto(site.home + f);
    const out = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    check(out <= 0, `${f} needs no sideways scrolling`);
  }
  await p.setViewportSize({ width: 640, height: 380 });
  await p.goto(site.home);
  await ready(p);
  await p.click('#wc');
  await p.click('[data-panel=finance]');
  check(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    'the game at 200% has no sideways scrolling',
  );
  await b.close();
});

await section('Without a mouse', async () => {
  const { b, p, errs } = await play();
  check(
    (await p.$eval('#speed [data-v="1"]', e => e.getAttribute('aria-pressed'))) === 'true',
    'the speed in use is marked',
  );
  await p.focus('#speed [data-v="p"]');
  await p.keyboard.press('Enter');
  check(
    (await p.$eval('#speed [data-v="p"]', e => e.getAttribute('aria-pressed'))) === 'true',
    'and changes with the keyboard',
  );
  await p.focus('[data-panel=goals]');
  await p.keyboard.press('Enter');
  check(await p.isVisible('#panel'), 'Enter opens a panel');
  check(
    (await p.$eval('[data-panel=goals]', e => e.getAttribute('aria-expanded'))) === 'true',
    'whose button says it is open',
  );
  await p.keyboard.press('Escape');
  check(!(await p.isVisible('#panel')), 'and Escape closes it');
  await p.evaluate(() => window.wakeline.toast('info', 'Look at the far corner', 20, 20));
  await p.focus('.toast.go button');
  await p.keyboard.press('Enter');
  check(
    await p.evaluate(() => Math.abs(window.wakeline.R.cam.x - 20) < 0.01),
    'a notification that leads somewhere works from the keyboard',
  );
  // Tab reaches the map, and the status line then reads out what the tile cursor is on
  await p.focus('#speed [data-v="p"]');
  await p.keyboard.press('Shift+Tab');
  const live = () => p.$eval('#status', e => e.getAttribute('aria-live'));
  check(
    (await p.evaluate(() => document.activeElement.id)) === 'gl' && (await live()) === 'polite',
    'on the map, the status line is read out',
  );
  // every step changes the line, whatever the two tiles are: a line that stays the same is not read out. On level land,
  // with the same height all round, only the place can tell two tiles apart.
  await p.evaluate(() => {
    const { state: s, ui, Sim } = window.wakeline;
    for (let y = ui.hover.y - 8; y <= ui.hover.y + 8; y++)
      for (let x = ui.hover.x - 8; x <= ui.hover.x + 8; x++)
        if (Sim.inMap(x, y) && !Sim.entityAt(s, x, y)) s.depth[y * Sim.N + x] = -0.3;
  });
  const heard = [await p.textContent('#status')];
  for (const key of ['ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp']) {
    await p.keyboard.press(key);
    heard.push(await p.textContent('#status'));
  }
  check(
    heard.every((line, k) => !k || line !== heard[k - 1]),
    `and every step of the tile cursor changes it: ${heard.slice(-2).join(' / ')}`,
  );
  await p.keyboard.press('Tab');
  check((await live()) === null, 'away from the map it is not');
  // single-key shortcuts can be switched off (WCAG 2.1.4)
  await p.click('[data-panel=menu]');
  await p.uncheck('#letters');
  await p.click('#panel .x');
  await p.evaluate(() => document.activeElement.blur());
  await p.keyboard.press('b');
  check(
    await p.evaluate(() => window.wakeline.ui.tool.kind !== 'demolish'),
    'with single-key shortcuts off, B does nothing',
  );
  await p.keyboard.press('Space');
  check(await p.evaluate(() => !window.wakeline.ui.paused), 'and Space still resumes');
  await p.reload();
  await ready(p, errs);
  check(!(await p.evaluate(() => window.wakeline.ui.letters)), 'the choice is remembered');
  finish(errs);
  await b.close();
});

await section('News, reports and a crash', async () => {
  const { b, p, errs } = await play();
  await p.evaluate(() => {
    const s = window.wakeline.state;
    s.events.push({ t: 'info', msg: 'Ottery grew to 2,000 people.', x: 30, y: 40 });
  });
  await p.click('[data-panel=board]');
  await p.click('summary:has-text("News")');
  check(
    (await p.textContent('#panel')).includes('Ottery grew to 2,000 people.'),
    'the board keeps what a notification said',
  );
  await p.waitForTimeout(1200);
  check(await p.isVisible('[data-look]'), 'and stays open as the panel refreshes');
  await p.click('[data-look]');
  check(await p.evaluate(() => window.wakeline.R.cam.x === 30), 'and shows where it happened');
  await p.evaluate(() => {
    window.opened = [];
    window.open = u => window.opened.push(u);
  });
  await p.click('[data-panel=menu]');
  await p.click('#report');
  check(
    (await p.evaluate(() => window.opened.length)) === 0 &&
      /as soon as its form opens/.test(await p.textContent('#modal')) &&
      /Coastwise 1\./.test(await p.inputValue('#reptext')),
    'Report a problem shows the report before anything is sent',
  );
  await p.click('#repno');
  check((await p.evaluate(() => window.opened.length)) === 0, 'and Go back sends nothing');
  await p.click('#report');
  await p.fill('#reptext', (await p.inputValue('#reptext')).replace(/Browser: .*/, 'Browser: not said'));
  await p.click('#repgo');
  const at = new URL(await p.evaluate(() => window.opened[0]));
  check(
    at.host === 'github.com' && /Coastwise 1\./.test(at.searchParams.get('body')) && at.href.length < 7000,
    'then it opens a filled-in form',
  );
  check(/Browser: not said/.test(at.searchParams.get('body')), 'with what the player left in it');
  check(
    (await p.$$eval('#panel a[target=_blank]', as => as.map(a => a.getAttribute('href')))).join() ===
      'privacy.html,guide.html,guide.html#shipping-terms,privacy.html,terms.html',
    'the guide, privacy and terms are a click away',
  );
  // a crash: the error is logged, and playing on leaves a notice whose buttons a real click can reach
  const ships = await p.evaluate(() => {
    const s = window.wakeline.state,
      kept = s.ships;
    s.ships = null;
    return kept.length;
  });
  await p.waitForSelector('#crash-go');
  await p.click('#crash-post');
  check(
    (await p.evaluate(() => window.opened.length)) === 1 && /Error: /.test(await p.inputValue('#crash-form textarea')),
    'the crash screen shows its report first too',
  );
  await p.click('#crash-send');
  check(
    /^Crash: /.test(new URL(await p.evaluate(() => window.opened[1])).searchParams.get('title')),
    'a crash can be reported with its error',
  );
  await p.evaluate(() => (window.wakeline.state.ships = []));
  check(ships === 0, 'the company had no ships to lose');
  await p.click('#crash-go');
  for (let k = 0; k < 6; k++) await p.evaluate(n => window.wakeline.toast('info', 'Message ' + n), k);
  await p.click('#recsave');
  check(
    !(await p.$('#recnote')) && (await p.evaluate(() => !window.wakeline.ui.recovery)),
    'after a crash, Save it here can be clicked, and turns saving back on',
  );
  const report = await p.evaluate(() => {
    const s = window.wakeline.state,
      kept = s.routes;
    s.routes = null;
    const r = window.wakeline.perfReport();
    s.routes = kept;
    return r;
  });
  check(report.world === 'unreadable' && report.version, 'a report can be made of a damaged company');
  await p.reload();
  await ready(p);
  check(
    (await p.evaluate(() => JSON.parse(localStorage.getItem('wakeline-log')).length)) >= 1,
    'the error is still in the log after a reload',
  );
  check(errs.length > 0, 'and went to the console');
  await b.close();
});

await section('Deleting everything', async () => {
  const { b, p, errs } = await play();
  await p.evaluate(() => {
    localStorage.setItem('another-page', 'keep me');
    localStorage.setItem('wakeline-best', '[]');
    window.wakeline.state.companyName = 'Gone Tomorrow';
    window.wakeline.autosave();
  });
  await p.click('[data-panel=menu]');
  await p.click('#wipe');
  check(/deleted for good/.test(await p.textContent('#modal')), 'it asks first');
  await p.click('#ano');
  check(await p.evaluate(() => !!localStorage.getItem('wakeline-save-v2')), 'Go back keeps everything');
  await p.click('#wipe');
  await Promise.all([p.waitForEvent('load'), p.click('#ayes')]);
  await ready(p, errs);
  const left = await p.evaluate(() => ({ ...localStorage }));
  check(
    !JSON.stringify(left).includes('Gone Tomorrow') && !('wakeline-best' in left),
    'the companies, scores and settings are gone',
  );
  check(left['another-page'] === 'keep me', "another page's data on the same address is left alone");
  check(!!(await p.$('#ws')), 'and the game welcomes a new player');
  finish(errs);
  await b.close();
});

await section('Privacy: nothing leaves before a yes, and everything kept can be seen, taken and deleted', async () => {
  const { b, c, p, errs } = await open();
  const away = [],
    counted = () => away.filter(u => /visit-counter/.test(u)).length;
  c.on(
    'request',
    r => !r.url().startsWith(new URL(site.home).origin) && !/^(data|blob):/.test(r.url()) && away.push(r.url()),
  );
  await p.goto(site.home);
  await ready(p, errs);
  await p.waitForTimeout(1500);
  check(away.length === 0, `opening the page contacts nobody but its own host (${away.join(', ')})`);
  check((await c.cookies()).length === 0, 'and sets no cookie');
  check(!(await p.isChecked('#wcount')), 'the start screen asks about counting with the box empty');
  check(
    /United States/.test(await p.textContent('#modal')) && /under 16/.test(await p.textContent('#modal')),
    'and says who sees what, and what younger players should do',
  );
  await p.click('#wc');
  await p.waitForTimeout(500);
  check(counted() === 0, 'leaving it empty counts nothing');
  await p.reload();
  await ready(p, errs);
  check((await p.$('#wcount')) === null && counted() === 0, 'a no is remembered and not asked about again');
  await p.click('#wc');
  await p.click('[data-panel=menu]');
  check(!(await p.isChecked('#count')), 'Company shows the choice');
  await p.check('#count');
  await p.waitForTimeout(500);
  check(counted() === 1, 'a yes there counts this visit');
  check(
    /^\d{4}-\d\d-\d\d$/.test(await p.evaluate(() => localStorage.getItem('wakeline-count'))),
    'and is kept with its date',
  );
  await p.reload();
  await ready(p, errs);
  await p.waitForTimeout(500);
  check(counted() === 2 && away.length === 2, 'the next visit is counted once, with nothing else sent');
  await p.click('#wc');
  await p.click('[data-panel=menu]');
  await p.uncheck('#count');
  await p.reload();
  await ready(p, errs);
  await p.waitForTimeout(500);
  check(counted() === 2, 'unticking the box stops it at once');
  // everything kept, in one file
  await p.click('#wc');
  await p.click('[data-panel=menu]');
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#mydata')]);
  const mine = JSON.parse(await (await import('node:fs/promises')).readFile(await dl.path(), 'utf8'));
  const keys = await p.evaluate(() =>
    [localStorage, sessionStorage].flatMap(s => Object.keys(s)).filter(k => k.startsWith('wakeline-')),
  );
  check(
    dl.suggestedFilename() === 'coastwise-my-data.json' && keys.length > 1 && keys.every(k => k in mine.kept),
    `Download all my data has every one of the ${keys.length} things kept`,
  );
  check(
    Object.values(mine.kept).some(v => v && v.companyName),
    'and the company in it can be read by other programs',
  );
  // an error older than a month is dropped, a newer one stays
  await p.evaluate(() => {
    const at = d => new Date(Date.now() - d * 864e5).toISOString().slice(0, 19) + 'Z 1.2.0 ';
    localStorage.setItem('wakeline-log', JSON.stringify([at(31) + 'old trouble', at(2) + 'new trouble']));
  });
  await p.reload();
  await ready(p, errs);
  const log = await p.evaluate(() => localStorage.getItem('wakeline-log'));
  check(!/old trouble/.test(log) && /new trouble/.test(log), 'an error is kept for 30 days and no longer');
  finish(errs);
  await b.close();
});

await section('Real terms', async () => {
  const { b, p, errs } = await open();
  await p.goto(site.home);
  await ready(p, errs);
  const { default: ck } = await import('./lib/check.cjs');
  await p.evaluate(t => {
    const w = window.wakeline;
    w.start(window.Sim.deserialize(t));
    w.ui.modal = null;
    document.querySelector('#modal').hidden = true;
    w.ui.paused = true;
  }, ck.fixture('seed7-186'));
  const said = await p.evaluate(() => {
    const w = window.wakeline,
      out = {};
    for (const sh of w.state.ships) {
      w.select({ ship: sh.id });
      out[sh.type] = document.querySelector('#panel').innerText;
    }
    const cargo = w.state.ships.find(x => window.Sim.SHIPS[x.type].kind === 'cargo');
    Object.assign(cargo, { cargo: [], state: 'sail', hold: null });
    w.select({ ship: cargo.id });
    out.empty = document.querySelector('#panel').innerText;
    return out;
  });
  const all = Object.values(said).join('\n');
  check(/\b\d+ knots/.test(all) && !/tiles a tick/.test(all), 'ships give their speed in knots');
  check(/In ballast \(empty\), sailing to /.test(said.empty), 'an empty cargo ship is in ballast');
  finish(errs);
  await b.close();
});

await section('Staging beside the game', async () => {
  const { b, c, p, errs } = await play();
  await p.evaluate(() => {
    window.wakeline.state.companyName = 'Live Lines';
    window.wakeline.autosave();
  });
  const live = await p.evaluate(() => localStorage.getItem('wakeline-save-v2'));
  const was = site.dir;
  site.dir = path.join(ROOT, 'dist', 'staging');
  const q = await c.newPage();
  await q.goto(site.home + '?staging');
  await ready(q, errs);
  await q.click('#wc');
  await q.evaluate(() => window.wakeline.autosave());
  site.dir = was;
  check(
    !(await q.textContent('#coname')).includes('Live Lines'),
    'staging, at the same address, does not open the live company',
  );
  check((await q.evaluate(() => localStorage.getItem('wakeline-save-v2'))) === live, 'and does not write over it');
  check(!(await p.$('#slotnote')), 'nor take its place in the other tab');
  finish(errs);
  await b.close();
});
site.close();
