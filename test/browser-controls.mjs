// What players asked for after trying the game: Space that always pauses, a first card that teaches every control, speed
// buttons that stay put, a switch for each kind of sound, and routes that can be changed while they sail.
//   node test/browser-controls.mjs [words from a section's name]
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  check,
  launch,
  ready,
  section as run,
  settled,
  shot,
  watchErrors,
  finish,
  GAME_URL,
  ROOT,
} from './lib/browser.mjs';

const only = process.argv.slice(2).join(' ').toLowerCase();
const section = (name, fn) => (name.toLowerCase().includes(only) ? run(name, fn) : null);
const play = async ({ save, keep, ...options } = {}) => {
  const b = await launch(),
    c = await b.newContext({ viewport: { width: 1366, height: 800 }, ...options });
  if (keep) await c.addInitScript(o => Object.entries(o).forEach(([k, v]) => localStorage.setItem(k, v)), keep);
  const p = await c.newPage(),
    errs = watchErrors(p);
  await p.goto(GAME_URL);
  await ready(p, errs);
  await p.evaluate(j => {
    const W = window.wakeline;
    W.start(j ? W.Sim.deserialize(j) : W.Sim.create(8));
    document.querySelector('#modal').hidden = true;
    W.ui.modal = null;
  }, save);
  return { b, c, p, errs };
};
const paused = p => p.evaluate(() => window.wakeline.ui.paused);

await section('Space pauses, whatever was clicked last', async () => {
  const { b, p, errs } = await play();
  // presses Space and says whether the game went from sailing to paused, or back
  const toggles = async () => {
    const was = await paused(p);
    await p.keyboard.press('Space');
    return (await paused(p)) !== was;
  };
  check(await toggles(), 'Space pauses');
  check(await toggles(), 'and carries on');
  for (const [what, sel] of [
    ['the 2× button', '#speed [data-v="2"]'],
    ['Pause itself', '#speed [data-v="p"]'],
    ['a panel button', '[data-panel="finance"]'],
    ['a tool', '#tools [data-cat="build"]'],
  ]) {
    await p.click(sel);
    const on = await p.evaluate(() => ({
      speed: window.wakeline.ui.speed,
      panel: window.wakeline.ui.panel,
      cat: window.wakeline.ui.cat,
    }));
    const ok = await toggles(),
      after = await p.evaluate(() => ({
        speed: window.wakeline.ui.speed,
        panel: window.wakeline.ui.panel,
        cat: window.wakeline.ui.cat,
      }));
    check(
      ok && JSON.stringify(on) === JSON.stringify(after),
      `after a click on ${what}, Space pauses and presses nothing`,
    );
  }
  await p.evaluate(() => window.wakeline.openPanel('menu'));
  const ticked = await p.isChecked('#letters');
  await p.click('#letters');
  check((await toggles()) && (await p.isChecked('#letters')) === !ticked, 'after a click on a tick box, too');
  await p.click('#letters');
  await p.focus('#cname');
  await p.keyboard.press('End');
  const name = await p.inputValue('#cname'),
    was = await paused(p);
  await p.keyboard.press('Space');
  check(
    (await p.inputValue('#cname')) === name + ' ' && (await paused(p)) === was,
    'in a box for text it types a space',
  );

  // with the keyboard alone, Space still presses the button Tab has reached
  await p.click('[data-panel="goals"]');
  await p.keyboard.press('Tab');
  await p.focus('[data-panel="fleet"]');
  const before = await paused(p);
  await p.keyboard.press('Space');
  check(
    (await p.evaluate(() => window.wakeline.ui.panel)) === 'fleet' && (await paused(p)) === before,
    'a button reached with Tab is pressed by Space, and the game is not paused',
  );
  // held down, it repeats: one press is one pause
  await p.mouse.click(700, 400);
  const held = await paused(p);
  await p.keyboard.down('Space');
  await p.keyboard.down('Space');
  await p.keyboard.down('Space');
  await p.keyboard.up('Space');
  check((await paused(p)) !== held, 'Space held down counts once');
  await p.evaluate(() => window.wakeline.showControls());
  const inDialog = await paused(p);
  await p.keyboard.press('Space'); // the dialog's own button has the focus
  check(
    (await paused(p)) === inDialog && (await p.isHidden('#modal')),
    'in a dialog it presses the button that is ready',
  );
  finish(errs);
  await b.close();
});

await section('The first card teaches every control', async () => {
  const { b, p, errs } = await play({ newcomer: true });
  await settled(p);
  const card = () => p.locator('#guide').innerText();
  check(/First steps: the controls/.test(await card()), 'a newcomer sees the controls before the first step');
  const rows = await p.$$eval('#guide [data-ctl]', r => r.map(e => [e.dataset.ctl, e.cells[0].textContent]));
  check(
    rows.filter(r => r[0][0] === 'm').length === 5 && rows.filter(r => r[0][0] === 'k').length === 13,
    'five for the mouse and thirteen for the keyboard: ' + rows.map(r => r[1]).join(' · '),
  );
  await p.screenshot({ path: shot('controls-card.png') });

  // every line is something the game really does: each is used once, and ticks itself
  const cam = () => p.evaluate(() => ({ ...window.wakeline.R.cam }));
  const ticks = () => p.$$eval('#guide .tried', r => r.map(e => e.dataset.ctl).join(' '));
  check((await ticks()) === '', 'nothing is ticked yet');
  const drag = async (button, dx, dy) => {
    await p.mouse.move(800, 400);
    await p.mouse.down({ button });
    await p.mouse.move(800 + dx, 400 + dy, { steps: 4 });
    await p.mouse.up({ button });
  };
  const does = async (id, use, changed) => {
    const was = await cam();
    await use();
    // the browser hands over a wheel or a drag in its own time
    await p
      .waitForFunction(id => document.querySelector(`#guide [data-ctl="${id}"].tried`), id, { timeout: 20000 })
      .catch(() => {});
    const now = await cam(),
      ok = changed ? changed(was, now) : true;
    check(ok && (await ticks()).split(' ').includes(id), `${id} works and is ticked`);
  };
  const hold = async k => {
    await p.keyboard.down(k);
    await settled(p, 3);
    await p.keyboard.up(k);
  };
  await does('m-left', () => p.mouse.click(800, 400));
  await p.evaluate(() => window.wakeline.openPanel(null));
  await does(
    'm-right',
    () => drag('right', 80, 0),
    (a, z) => a.yaw !== z.yaw,
  );
  await does(
    'm-middle',
    () => drag('middle', 80, 0),
    (a, z) => a.x !== z.x || a.z !== z.z,
  );
  await does(
    'm-wheel',
    () => p.mouse.wheel(0, 200),
    (a, z) => a.dist !== z.dist,
  );
  await does(
    'k-pan',
    () => hold('w'),
    (a, z) => a.x !== z.x || a.z !== z.z,
  );
  await does(
    'k-turn',
    () => hold('q'),
    (a, z) => a.yaw !== z.yaw,
  );
  await does(
    'k-tilt',
    () => hold('f'),
    (a, z) => a.pitch !== z.pitch,
  );
  await does('k-space', () => p.keyboard.press('Space'));
  await does('k-speed', () => p.keyboard.press('3'));
  check((await p.evaluate(() => window.wakeline.ui.speed)) === 4, 'key 3 is speed 4×');
  await does('k-b', () => p.keyboard.press('b'));
  check((await p.evaluate(() => window.wakeline.ui.tool.kind)) === 'demolish', 'B takes the demolish tool');
  await does('k-esc', () => p.keyboard.press('Escape'));
  check((await p.evaluate(() => window.wakeline.ui.tool.kind)) === 'inspect', 'Esc puts it away');
  await does('k-enter', () => p.keyboard.press('Enter'));
  await does('k-undo', () => p.keyboard.press('Control+z'));
  await does('k-m', () => p.keyboard.press('m'));
  await does('k-f3', () => p.keyboard.press('F3'));
  await p.keyboard.press('F3');
  await does('k-map', async () => {
    await p.focus('#speed [data-v="p"]');
    await p.keyboard.press('Shift+Tab');
    await p.keyboard.press('ArrowRight');
    await p.keyboard.press('Enter');
  });
  await p.evaluate(() => {
    window.wakeline.openPanel(null);
    window.wakeline.setTool({ kind: 'dredge', arg: 2 });
    // on a slow machine a key held for three frames is held for seconds, and the view may be of the sky by now
    Object.assign(window.wakeline.R.cam, { x: 110, z: 110, dist: 40, pitch: 0.9 });
  });
  await settled(p);
  await does('m-drag', () => drag('left', 30, 0));
  await does('k-h', () => p.keyboard.press('h'));
  check((await p.innerText('#modal h1')) === 'Controls', 'H opens the list');
  await p.keyboard.press('h');
  check(await p.isHidden('#modal'), 'and H closes it');
  check((await ticks()).split(' ').length === rows.length, 'every line has been ticked');

  await p.click('#guide [data-learnt]');
  check(/First steps 1 of 13/.test(await card()), 'then comes the first step');
  await p.click('#guide [data-controls]');
  check(
    (await p.locator('#modal [data-ctl]').count()) === rows.length,
    'whose Controls button shows the whole list again',
  );
  await p.keyboard.press('Escape');
  check(
    (await p.evaluate(() => localStorage.getItem('wakeline-controls'))) === '1',
    'the card has been seen, in this browser',
  );
  await p.evaluate(() => window.wakeline.start(window.wakeline.Sim.create(9)));
  await settled(p);
  check(/First steps 1 of 13/.test(await card()), 'so the next company starts at the first step');

  // the guide on the web and the list in the game say the same
  const readme = readFileSync(path.join(ROOT, 'README.md'), 'utf8').split('## Controls')[1].split('\n## ')[0];
  const cells = readme
    .split('\n')
    .filter(l => l.startsWith('| '))
    .map(l => l.split('|')[1].toLowerCase());
  const absent = rows.filter(([, key]) => {
    const k = key.toLowerCase().match(/^(left click|left drag|right drag|middle drag|ctrl\+z|tab to the map|\w+)/)[0];
    return !cells.some(c =>
      c
        .split(/[^a-z0-9+]+/)
        .join(' ')
        .includes(` ${k} `),
    );
  });
  check(!absent.length, 'the guide lists every one of them too' + absent.map(r => ', not ' + r[1]).join(''));
  finish(errs);
  await b.close();

  const t = await play({ newcomer: true, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await settled(t.p);
  const touch = await t.p.locator('#guide').innerText();
  check(/Two fingers/.test(touch) && !/Ctrl|Wheel/.test(touch), 'on a phone the card shows gestures, and no keys');
  const box = await t.p.locator('#guide').boundingBox(),
    dock = await t.p.locator('#dock').boundingBox();
  check(box.y + box.height < dock.y && box.x >= 0 && box.x + box.width <= 390, 'and fits between the bar and the dock');
  await t.p.screenshot({ path: shot('controls-card-phone.png') });
  finish(t.errs);
  await t.b.close();

  const small = await play({ newcomer: true, viewport: { width: 1280, height: 600 } });
  await settled(small.p);
  const next = await small.p.locator('#guide [data-learnt]').boundingBox(),
    d2 = await small.p.locator('#dock').boundingBox();
  check(next.y + next.height <= d2.y, 'on a short screen the list scrolls and its button stays in reach');
  await small.b.close();
});

await section('The speed buttons stay where they are', async () => {
  for (const [w, h, touch] of [
    [1920, 1000],
    [1366, 768],
    [1024, 768],
    [820, 1180, true],
    [390, 844, true],
    [320, 640, true],
    [844, 390, true],
    [568, 320, true],
  ]) {
    const { b, p, errs } = await play({ viewport: { width: w, height: h }, hasTouch: !!touch, isMobile: !!touch });
    const seen = await p.evaluate(() => {
      const W = window.wakeline,
        s = W.state,
        spots = new Set(),
        heights = new Set(),
        wide = new Set(),
        at = q => {
          const r = document.querySelector(q).getBoundingClientRect();
          return [r.x, r.y, r.width].map(v => v.toFixed(1)).join();
        };
      W.ui.paused = true;
      let looks = 0;
      for (const name of ['A', 'Coastwise Shipping', 'WWWWWWWWWWWWWWWWWWWWWWWWWWWW'])
        for (const cash of [0, 250000, -1234567, 98765432])
          for (let d = 0; d < 360; d += 11) {
            s.companyName = name;
            s.money = cash;
            s.tick = d * 3 + (d % 10);
            s.month = d % 12;
            s.storm = d % 4 ? 0 : 5;
            s.delivered = d * cash > 0 ? 1234567 : d;
            s.last = d % 3 ? { net: cash / 25, amt: { pax: d }, delivered: d } : null;
            s.stats.queued = d % 2 ? 12 : 0;
            W.refreshTop();
            for (const v of 'p124') spots.add(v + at(`#speed [data-v="${v}"]`));
            spots.add('sound' + at('#sound'));
            spots.add('routes' + at('[data-panel="routes"]'));
            heights.add(document.querySelector('#top').getBoundingClientRect().height);
            const bar = document.querySelector('#top').getBoundingClientRect();
            for (const el of document.querySelectorAll('#top .stat b, #coname, #date')) {
              const r = el.getBoundingClientRect();
              if (r.width && (r.right > bar.right + 1 || r.bottom > bar.bottom)) wide.add(el.id);
            }
            looks++;
          }
      return { looks, spots: [...spots], heights: [...heights], wide: [...wide] };
    });
    check(
      seen.spots.length === 6 && seen.heights.length === 1,
      `${w} × ${h}: in ${seen.looks} states of the bar, each button is in one place and the bar has one height${seen.spots.length === 6 ? '' : ': ' + seen.spots.join(' | ')}`,
    );
    if (w === 390) check(seen.heights[0] < 145, `on a phone the bar is ${Math.round(seen.heights[0])} px high`);
    check(!seen.wide.length, 'and every figure is inside it ' + seen.wide.join());
    finish(errs);
    await b.close();
  }
});

await section('Sounds that can be switched off one by one', async () => {
  // a setting kept by an older version: its volume and mute stand, and every kind of sound is on
  const { b, p, errs } = await play({ keep: { 'wakeline-sound': '{"vol":0.3,"muted":false}' } });
  const audio = () =>
    p.evaluate(() => {
      const a = window.wakeline.audio;
      return {
        vol: a.vol,
        muted: a.muted,
        ch: JSON.parse(JSON.stringify(a.ch)),
        bus: Object.fromEntries(Object.entries(a.bus).map(([k, g]) => [k, +g.gain.value.toFixed(2)])),
        master: a.master && +a.master.gain.value.toFixed(2),
      };
    });
  const old = await audio();
  check(
    old.vol === 0.3 && !old.muted && Object.values(old.ch).every(c => c.on && c.vol === 1),
    'an older setting is kept',
  );
  await p.click('#sound');
  check((await p.innerText('#panel h2')) === 'Sound', 'the speaker beside the speed buttons opens the sound settings');
  const names = await p.$$eval('#panel [data-chon]', e => e.map(x => x.dataset.chon));
  check(
    names.join() === 'sea,weather,birds,ui',
    'with a switch each for the sea, wind and rain, birds, and buttons and news',
  );
  await p.screenshot({ path: shot('sound.png') });
  await p.click('[data-chon="sea"]');
  let a = await audio();
  check(
    a.bus.sea === 0 && a.bus.weather === 1 && a.bus.birds === 1 && a.bus.ui === 1 && a.master === 0.3,
    'the sea can be silenced and the rest left on',
  );
  check(await p.isDisabled('[data-chvol="sea"]'), 'and its slider rests while it is off');
  await p.locator('[data-chvol="birds"]').fill('40');
  a = await audio();
  check(a.bus.birds === 0.4 && a.bus.weather === 1, 'each has a level of its own');
  // every sound the game makes goes through one of the four
  const routed = await p.evaluate(() => {
    const W = window.wakeline.audio,
      seen = [],
      connect = window.AudioNode.prototype.connect;
    window.AudioNode.prototype.connect = function (to, ...r) {
      if (to === W.master) seen.push('master');
      for (const k in W.bus) if (to === W.bus[k]) seen.push(k);
      return connect.call(this, to, ...r);
    };
    for (const k of ['good', 'bad', 'warn']) window.wakeline.toast(k, 'A sound ' + k);
    window.AudioNode.prototype.connect = connect;
    return seen;
  });
  check(routed.length >= 4 && routed.every(k => k === 'ui'), 'news goes through its own switch: ' + routed.join());
  await p.keyboard.press('m');
  a = await audio();
  check(a.muted && a.master === 0 && (await p.isChecked('#mute')), 'M mutes everything, and the panel shows it');
  check(
    await p.$eval('#sound', e => e.classList.contains('off') && /off/.test(e.getAttribute('aria-label'))),
    'and the speaker is crossed out',
  );
  await p.keyboard.press('m');
  a = await audio();
  check(!a.muted && a.master === 0.3 && a.bus.sea === 0, 'M again brings back what was on, and only that');
  const kept = await p.evaluate(() => JSON.parse(localStorage.getItem('wakeline-sound')));
  check(kept.vol === 0.3 && kept.ch.sea.on === false && kept.ch.birds.vol === 0.4, 'the settings are kept');
  await p.evaluate(() => window.wakeline.openPanel('menu'));
  await p.click('#soundb');
  check((await p.innerText('#panel h2')) === 'Sound', 'Company leads there too');
  finish(errs);
  await b.close();

  for (const bad of [
    '{"vol":1e9,"muted":0,"ch":{"sea":{"vol":-5},"birds":7,"ui":{"vol":"x","on":0}}}',
    '{"vol":null}',
    'nonsense',
    '[]',
  ]) {
    const t = await play({ keep: { 'wakeline-sound': bad } }),
      v = await t.p.evaluate(() => {
        const a = window.wakeline.audio;
        return [a.vol, ...Object.values(a.ch).map(c => c.vol)];
      });
    check(
      v.every(x => typeof x === 'number' && x >= 0 && x <= 1),
      `an unreadable setting is no louder than full: ${bad.slice(0, 24)} gives ${v}`,
    );
    finish(t.errs);
    await t.b.close();
  }
});

await section('On phones and tablets, everything within reach of a finger', async () => {
  // goes through every panel, tray and dialog, and says what is wrong with any control in it
  const audit = (p, state, root) =>
    p.evaluate(
      ([state, root]) => {
        const out = new Set(),
          R = document.querySelector(root);
        if (!R || !R.getClientRects().length) return [`${state}: not shown`];
        const box = R.getBoundingClientRect(),
          name = e =>
            (e.id || e.textContent.trim() || e.getAttribute('aria-label') || e.type || e.tagName).slice(0, 26);
        if (R.scrollWidth > R.clientWidth + 1) out.add(`${state}: wider than the screen`);
        if (box.left < -1 || box.right > innerWidth + 1 || box.top < -1 || box.bottom > innerHeight + 1)
          out.add(`${state}: runs off the screen`);
        for (const e of R.querySelectorAll('button, select, input, a, summary')) {
          if (e.disabled || !e.getClientRects().length) continue;
          e.scrollIntoView({ block: 'center', inline: 'center' });
          const r = e.getBoundingClientRect(),
            label = e.closest('label'),
            tick = /checkbox|radio/.test(e.type),
            hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2),
            size = tick && label ? label.getBoundingClientRect() : r,
            small = e.tagName === 'A' || e.tagName === 'SUMMARY' ? 24 : 40;
          if (!hit || !(e.contains(hit) || (label && label.contains(hit))))
            out.add(`${state}: "${name(e)}" is covered`);
          if (size.height < small - 0.5) out.add(`${state}: "${name(e)}" is only ${Math.round(size.height)} px high`);
          // an iPhone zooms the page in when a box with text under 16 px is tapped
          if (
            /^(INPUT|SELECT|TEXTAREA)$/.test(e.tagName) &&
            !tick &&
            e.type !== 'range' &&
            parseFloat(getComputedStyle(e).fontSize) < 16
          )
            out.add(`${state}: "${name(e)}" would zoom the page on an iPhone`);
        }
        return [...out];
      },
      [state, root],
    );
  // wide: in the widest of the usual system fonts, with more space between the letters as well, and a big company's long
  // figures. The font is named so that every machine that has it measures the same.
  for (const [w, h, wide] of [
    [320, 568],
    [320, 568, true],
    [360, 640, true],
    [390, 844],
    [568, 320],
    [568, 320, true],
    [601, 900, true],
    [740, 960, true],
    [768, 1024, true],
    [901, 700, true],
    [1024, 768, true],
    [844, 390],
    [844, 390, true],
    [820, 1180],
  ]) {
    const { b, p, errs } = await play({
      save: check.fixture('wakeline-v12-1.0.0'),
      viewport: { width: w, height: h },
      hasTouch: true,
      isMobile: true,
    });
    if (wide)
      await p.addStyleTag({
        content: '* { font-family: "DejaVu Sans", Verdana, sans-serif !important; letter-spacing: 0.09em !important }',
      });
    await p.evaluate(wide => {
      const W = window.wakeline,
        s = W.state;
      W.ui.paused = true;
      if (!wide) return;
      s.money = -12345678;
      s.last.net = 1234567;
      for (const sh of s.ships) Object.assign(sh, { lastIncome: 123456, lastCost: 3 });
      s.ships[1].seized = { price: 123500, town: s.towns[0].id, day: s.day, by: 0 };
    }, wide);
    await settled(p);
    const wrong = [];
    // the figures in the top bar, each in its own place; the fleet's may end in an ellipsis
    wrong.push(
      ...(await p.evaluate(() =>
        [...document.querySelectorAll('.stat b:not(#fleet), .stat small')]
          .filter(e => e.getClientRects().length && e.scrollWidth > e.clientWidth + 1)
          .map(e => `"${e.textContent}" runs into the next figure`),
      )),
    );
    for (const name of ['routes', 'fleet', 'finance', 'board', 'goals', 'chains', 'land', 'menu', 'sound']) {
      await p.evaluate(n => window.wakeline.openPanel(n), name);
      wrong.push(...(await audit(p, name, '#panel')));
    }
    for (const box of ['ord', 'ships', 'stops']) {
      await p.evaluate(b => {
        window.wakeline.openPanel('routes');
        document.querySelector(`[data-${b}]`).click();
      }, box);
      wrong.push(...(await audit(p, 'routes ' + box, '#panel')));
    }
    for (const kind of ['ship', 'cargoterm', 'town', 'industry']) {
      await p.evaluate(kind => {
        const W = window.wakeline,
          s = W.state,
          o =
            kind === 'town'
              ? s.towns[0]
              : kind === 'industry'
                ? s.inds.find(i => W.Sim.IND[i.type].base)
                : s.terms.find(t => t.type === kind && !t.owner && !t.builtin);
        W.select(kind === 'ship' ? { ship: s.ships[0].id } : { x: o.x, y: o.y });
      }, kind);
      wrong.push(...(await audit(p, 'the panel of a ' + kind, '#panel')));
    }
    await p.evaluate(() => window.wakeline.openPanel(null));
    let least = Infinity,
      where = '';
    for (const cat of ['build', 'dredge', 'route', 'defence', 'guard']) {
      await p.evaluate(cat => {
        const W = window.wakeline;
        W.setTool({ kind: 'inspect' });
        W.ui.cat = null;
        W.renderToolbar();
        document.querySelector(`#tools [data-cat="${cat}"]`).click();
        document.querySelector('#tray .tc:not([aria-disabled])').click();
      }, cat);
      await settled(p, 2);
      wrong.push(...(await audit(p, cat + ' tray', '#dock')));
      const room = await p.evaluate(
        () =>
          document.querySelector('#dock').getBoundingClientRect().top -
          document.querySelector('#top').getBoundingClientRect().bottom,
      );
      if (room < least) [least, where] = [room, cat];
    }
    const out = await p.evaluate(() => {
      const c = [...document.querySelectorAll('.tcan')].find(e => e.getClientRects().length);
      if (c) c.click();
      return c ? window.wakeline.ui.tool.kind + document.querySelector('#tray').hidden : 'none';
    });
    if (h <= 520) check(out === 'inspecttrue', `${w} × ${h}: Cancel puts the drawing away and brings the tools back`);
    await p.evaluate(() => {
      window.wakeline.setTool({ kind: 'inspect' });
      window.wakeline.ui.cat = null;
      window.wakeline.renderToolbar();
    });
    wrong.push(...(await audit(p, 'top bar', '#top')));
    await p.evaluate(() => window.wakeline.showWelcome('help'));
    wrong.push(...(await audit(p, 'help', '#modal')));
    const size = `${w} × ${h}${wide ? ' with wide letters and long figures' : ''}`;
    check(
      !wrong.length,
      `${size}: nothing is covered, cut off, run together, too small to tap or zooms the page ${wrong.slice(0, 5).join('; ')}`,
    );
    check(least >= 80, `${size}: with any tool in hand there are at least ${Math.round(least)} px of map (${where})`);
    finish(errs);
    await b.close();
  }
});

await section("What a producer's panel and the board say about the same cargo", async () => {
  const { b, p, errs } = await play({ save: check.fixture('wakeline-v12-1.0.0') });
  const r = await p.evaluate(() => {
    const W = window.wakeline,
      s = W.state,
      o = s.inds.find(
        i =>
          W.Sim.IND[i.type].base &&
          s.routes.some(r => r.stops.some(t => W.Sim.catchment(s, W.Sim.termById(s, t)).inds.includes(i))),
      );
    W.ui.paused = true;
    // the case a player reported: all of it reaches a quay, and rival ships load most of it there
    Object.assign(o, { lastMade: 200, lastMoved: 200, lastCarried: 44, lastTaken: 128, made: 50, carried: 20 });
    s.requests = [
      {
        id: 1,
        key: 'carry',
        text: `Carry 60% of ${o.name}'s output for a month`,
        target: o.id,
        reward: 35000,
        months: 15,
        deadline: s.month + 9,
        start: s.month,
      },
    ];
    W.select({ x: o.x, y: o.y });
    const panel = document.querySelector('#panel').innerText;
    W.openPanel('board');
    return { panel, board: document.querySelector('#panel .req').innerText };
  });
  check(
    /Taken by your ships\s+22%/.test(r.panel) &&
      /Taken by rival ships\s+64%/.test(r.panel) &&
      /Reached a quay\s+100%/.test(r.panel),
    'the panel says who took it: ' + r.panel.match(/Taken by your ships[\s\S]*?100%/)?.[0].replace(/\s+/g, ' '),
  );
  check(
    /Your ships took 22% last month, rivals 64%; 40% so far this month/.test(r.board),
    'the request says the same, and how this month is going',
  );
  check(
    /[Rr]ival ships|add a ship|waiting on your quay/.test(r.board),
    'and what to do about it: ' + r.board.split('\n').find(l => /rival|ship|quay/i.test(l) && !/took/.test(l)),
  );
  finish(errs);
  await b.close();
});

await section('Changing a route from the Routes panel', async () => {
  const { b, p, errs } = await play({ save: check.fixture('wakeline-v12-1.0.0') });
  // a third pier on the water of two ferry routes, so there is a stop to add
  const set = await p.evaluate(() => {
    const W = window.wakeline,
      s = W.state;
    W.ui.paused = true;
    const [r, r2] = s.routes.filter(x => x.shipType === 'riverferry');
    W.openPanel('routes');
    return {
      r: r.id,
      r2: r2.id,
      stops: r.stops,
      other: r2.stops.find(id => !r.stops.includes(id)),
      n: s.ships.filter(x => x.route === r.id).length,
      money: s.money,
    };
  });
  const route = id =>
    p.evaluate(id => {
      const W = window.wakeline,
        r = W.Sim.routeById(W.state, id);
      return {
        stops: r.stops,
        name: r.name,
        len: r.len,
        ships: W.state.ships.filter(x => x.route === id).map(x => x.id),
      };
    }, id);
  const rows = () => p.$$eval('#editbox li span', e => e.map(x => x.textContent));
  await p.click(`[data-stops="${set.r}"]`);
  const names = await rows();
  check(names.length === set.stops.length, 'Change stops lists them in order: ' + names.join(', '));
  check(await p.isDisabled('#editok'), 'with nothing to apply until something changes');
  await p.click('#editbox [data-down="0"]');
  check((await rows()).join() === [names[1], names[0]].join(), 'an arrow moves a stop');
  check(
    await p.evaluate(() => document.activeElement.dataset.up === '1'),
    'and the focus goes with it, so the keyboard can move it on',
  );
  check((await route(set.r)).stops.join() === set.stops.join(), 'nothing has changed on the water yet');
  await p.selectOption('#addstop', String(set.other));
  check(
    (await rows()).length === 3 && /Round trip \d+ tiles, now \d+/.test(await p.innerText('#editbox')),
    'a stop is added, with the new round trip: ' + (await p.innerText('#editbox p')),
  );
  check(
    await p.evaluate(() => window.wakeline.R.draftLine && window.wakeline.R.draftLine.length > 6),
    'and the new course is drawn on the map',
  );
  await p.screenshot({ path: shot('route-stops.png') });
  await p.click('#editbox [data-drop="2"]');
  check(
    (await rows()).length === 2 && (await p.isDisabled('#editbox [data-drop="0"]')),
    'one is taken off again, but never fewer than two',
  );

  // the same stop by a click on the map
  await p.evaluate(id => {
    const W = window.wakeline,
      t = W.Sim.termById(W.state, id);
    Object.assign(W.R.cam, { x: t.x, z: t.y, dist: 22 });
  }, set.other);
  await p.waitForTimeout(300);
  const spot = await p.evaluate(id => {
    const W = window.wakeline,
      t = W.Sim.termById(W.state, id);
    return W.R.project(t.x + 0.5, 0.3, t.y + 0.5);
  }, set.other);
  await p.mouse.click(spot.x, spot.y);
  check(
    (await rows()).length === 3 && (await p.evaluate(() => window.wakeline.ui.panel)) === 'routes',
    'a click on a terminal adds it, and the panel stays',
  );
  await p.click('#editok');
  // only a change that would lose cargo asks first
  if (await p.isVisible('#ayes')) await p.click('#ayes');
  let now = await route(set.r);
  check(
    now.stops.join() === [set.stops[1], set.stops[0], set.other].join(),
    `${now.name} calls at ${now.stops.length} stops in the new order`,
  );
  check((await p.locator('#editbox').count()) === 0, 'and the editor closes');
  await p.keyboard.press('Control+z');
  now = await route(set.r);
  check(now.stops.join() === set.stops.join(), 'Undo puts the old stops back');

  // ships to another route
  await p.evaluate(() => window.wakeline.openPanel('routes'));
  await p.click(`[data-ships="${set.r}"]`);
  await p.fill('#moven', '2');
  await p.selectOption('#moveto', String(set.r2));
  const there = (await route(set.r2)).ships.length;
  await p.click('#movego');
  if (await p.isVisible('#ayes')) await p.click('#ayes');
  const after = [await route(set.r), await route(set.r2)];
  check(
    after[0].ships.length === set.n - 2 && after[1].ships.length === there + 2,
    `two of ${set.n} ships move across`,
  );
  check((await p.evaluate(() => window.wakeline.state.money)) === set.money, 'for nothing');
  await p.keyboard.press('Control+z');
  check((await route(set.r)).ships.length === set.n, 'and Undo brings them back');

  // one ship, from its own panel; one with cargo the route cannot sell asks first
  const one = (await route(set.r)).ships[0];
  await p.evaluate(
    ([id, to]) => {
      const W = window.wakeline,
        sh = W.Sim.shipById(W.state, id),
        r = W.Sim.routeById(W.state, to);
      sh.cargo = [{ c: 'pax', amt: 12, from: r.stops[0], tick: W.state.tick }];
      r.orders.forEach(o => (o.unload = []));
      W.select({ ship: id });
    },
    [one, set.r2],
  );
  await p.selectOption('#reroute', String(set.r2));
  check(/12 units aboard/.test(await p.innerText('#modal')), 'a ship whose cargo would be lost asks first');
  await p.click('#ano');
  check(
    (await route(set.r)).ships.includes(one) && (await p.inputValue('#reroute')) === '',
    'Go back leaves it where it is',
  );
  await p.selectOption('#reroute', String(set.r2));
  await p.click('#ayes');
  check((await route(set.r2)).ships.includes(one), 'and it goes when told to');

  // a new route opened with a ship already owned
  const cash = await p.evaluate(
    ([a, c]) => {
      const W = window.wakeline;
      W.ui.cat = 'route';
      W.setTool({ kind: 'route', arg: 'riverferry' });
      W.ui.route.stops = [a, c];
      W.renderToolbar();
      return W.state.money;
    },
    [set.stops[0], set.other],
  );
  check(/buy ship/.test(await p.innerText('#rfin')), 'a new route buys a ship unless told otherwise');
  await p.selectOption('#rship', String(set.r));
  check(/move ship/.test(await p.innerText('#rfin')), 'or takes one from a route you choose');
  const had = (await route(set.r)).ships.length;
  await p.click('#rfin');
  const made = await p.evaluate(() => {
    const W = window.wakeline,
      r = W.state.routes.at(-1);
    return { money: W.state.money, ships: W.state.ships.filter(x => x.route === r.id).length };
  });
  check(
    made.money === cash && made.ships === 1 && (await route(set.r)).ships.length === had - 1,
    'which costs nothing',
  );
  // closing the panel forgets a change half made
  await p.click(`[data-stops="${set.r}"]`);
  await p.click('#editbox [data-down="0"]');
  await p.evaluate(() => window.wakeline.openPanel(null));
  check(
    await p.evaluate(() => !window.wakeline.ui.edit && !window.wakeline.R.draftLine),
    'closing the panel drops a change not applied',
  );
  // and it all sails on
  const sound = await p.evaluate(() => {
    const W = window.wakeline;
    for (let k = 0; k < 900; k++) W.Sim.tick(W.state);
    W.Sim.deserialize(W.Sim.serialize(W.state));
    return W.state.ships.every(sh => sh.si < W.Sim.routeById(W.state, sh.route).stops.length);
  });
  check(sound, 'three months later every ship has a stop to sail to, and the company saves and opens');
  finish(errs);
  await b.close();

  const t = await play({
    save: check.fixture('wakeline-v12-1.0.0'),
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  await t.p.evaluate(id => {
    window.wakeline.ui.paused = true;
    window.wakeline.openPanel('routes');
    document.querySelector(`[data-stops="${id}"]`).click();
  }, set.r);
  const fit = await t.p.$$eval('#editbox li', li =>
    li.every(e => {
      const r = [...e.querySelectorAll('button')].map(x => x.getBoundingClientRect());
      return r.length === 3 && r.every(x => x.width >= 40 && x.height >= 40 && Math.abs(x.top - r[0].top) < 1);
    }),
  );
  check(fit, 'on a phone each stop has its three buttons on one line, big enough for a finger');
  finish(t.errs);
  await t.b.close();
});
