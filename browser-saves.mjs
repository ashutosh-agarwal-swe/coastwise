// Saving in the page: save codes and files, full or blocked storage, tabs sharing the save, damaged and hostile saves, the crash screen, saving after each change.
// A section that throws is reported as a failure, its browsers are closed, and
// the next one still runs.
import { readFileSync } from 'node:fs';
import {
  GAME_URL,
  check,
  finish,
  launch,
  ready,
  section,
  shot,
  watchErrors,
  replaceIfAsked,
  settled,
} from './lib/browser.mjs';

await section(
  'Production hardening: save codes without CompressionStream, save files, full storage, the crash screen, a newer-version save, the performance overlay and touch gestures.',
  async () => {
    // Production hardening: save codes without CompressionStream, save files, full storage, the crash screen,
    // a newer-version save, the performance overlay and touch gestures.

    const G = 'wakeline';
    const b = await launch();
    const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true, hasTouch: true });
    await ctx.addInitScript(g => {
      window.G = g;
    }, G); // lets page code below say window[G]

    // 1) no CompressionStream: save codes fall back to plain base64 and still round-trip
    {
      const p = await ctx.newPage();
      const errs = watchErrors(p);
      await p.addInitScript(() => {
        delete window.CompressionStream;
        delete window.DecompressionStream;
      });
      await p.route('**/fonts.googleapis.com/**', r => r.abort());
      await p.goto(GAME_URL);
      await p.waitForTimeout(800);
      await p.click('#wc');
      const r = await p.evaluate(async () => {
        const m = window[G];
        for (let k = 0; k < 300; k++) m.Sim.tick(m.state);
        const code = await m.makeCode();
        const back = await m.readCode(code);
        return {
          prefix: code.slice(0, 3),
          same: JSON.stringify(m.Sim.serialize(back)).length > 1000 && back.tick === m.state.tick,
        };
      });
      check(r.prefix === 'W0:' && r.same, 'save codes work without CompressionStream (' + r.prefix + ')');
      finish(errs);
      await p.close();
    }

    // 2) full storage: autosave warns once instead of failing silently
    {
      const p = await ctx.newPage();
      const errs = watchErrors(p);
      await p.addInitScript(() => {
        const orig = Storage.prototype.setItem;
        Storage.prototype.setItem = function (k, v) {
          if (/save/.test(k) && v.length > 1000) {
            const e = new Error('quota');
            e.name = 'QuotaExceededError';
            throw e;
          }
          return orig.call(this, k, v);
        };
      });
      await p.route('**/fonts.googleapis.com/**', r => r.abort());
      await p.goto(GAME_URL);
      await p.waitForTimeout(800);
      await p.evaluate(() => {
        window[G].autosave();
        window[G].autosave();
      });
      const toasts = await p.$$eval('.toast', ts => ts.map(t => t.textContent));
      check(
        toasts.filter(t => /storage in this browser is full/.test(t)).length === 1,
        'full storage gives one clear warning',
      );
      errs.length = 0;
      await p.close();
    }

    // 3) save files, the crash screen, a newer save, the overlay, touch
    const p = await ctx.newPage();
    const errs = watchErrors(p);
    await p.route('**/fonts.googleapis.com/**', r => r.abort());
    await p.goto(GAME_URL);
    await p.waitForTimeout(800);
    await p.click('#wc');
    await p.evaluate(() => {
      const m = window[G];
      for (let k = 0; k < 600; k++) m.Sim.tick(m.state);
      m.ui.paused = true;
    });
    await p.click('[data-panel="menu"]');
    const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#dl')]);
    const file = shot(G + '-save.txt');
    await dl.saveAs(file);
    const saved = readFileSync(file, 'utf8');
    check(/^W[01]:/.test(saved), 'Download save file writes a save code (' + Math.round(saved.length / 1024) + ' KB)');
    const tickBefore = await p.evaluate(() => window[G].state.tick);
    await p.evaluate(() => {
      const m = window[G];
      for (let k = 0; k < 300; k++) m.Sim.tick(m.state);
    });
    const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('#lf')]);
    await fc.setFiles(file);
    await replaceIfAsked(p, 15000);
    // a save file loads asynchronously; wait for it rather than for a fixed time
    await p
      .waitForFunction(({ t, g }) => window[g].state.tick < t + 250, { t: tickBefore, g: G }, { timeout: 60000 })
      .catch(() => {});
    const tickAfter = await p.evaluate(() => window[G].state.tick);
    check(
      Math.abs(tickAfter - tickBefore) < 50,
      'Load save file restores the saved game (tick ' + tickAfter + ', saved at ' + tickBefore + ')',
    );

    // a save from a newer version gets a clear message
    const newer =
      'W0:' +
      Buffer.from(
        JSON.stringify(G === 'wakeline' ? { game: 'wakeline', version: 99 } : { version: 99, buildings: [] }),
      ).toString('base64');
    await p.click('[data-panel="menu"]').catch(() => {});
    if (!(await p.$('#code'))) await p.click('[data-panel="menu"]');
    await p.fill('#code', newer);
    await p.click('#ld');
    await p.waitForTimeout(300);
    check(
      (await p.$$eval('.toast', ts => ts.map(t => t.textContent))).some(t => /newer version/.test(t)),
      'a save from a newer version explains itself',
    );

    // performance overlay
    await p.keyboard.press('Escape');
    await p.keyboard.press('F3');
    await p.waitForTimeout(800);
    const perfText = await p.textContent('#perft');
    check(
      (await p.isVisible('#perf')) && /fps/.test(perfText) && /GPU/.test(perfText),
      'F3 shows the performance overlay',
    );
    await p.screenshot({ path: shot(G + '-perf-overlay.png') });
    const rep = await p.evaluate(() => window[G].perfReport());
    check(rep.version && rep.frameMs && rep.tickMs.avg >= 0, 'the performance report has frame and tick timings');
    await p.keyboard.press('F3');

    // touch: a pinch zooms and never builds; a tap still uses the tool
    const fire = (type, id, x, y) =>
      p.evaluate(
        ([type, id, x, y]) =>
          document.querySelector('#gl').dispatchEvent(
            new PointerEvent(type, {
              pointerId: id,
              pointerType: 'touch',
              isPrimary: id === 1,
              clientX: x,
              clientY: y,
              button: 0,
              buttons: type === 'pointerup' ? 0 : 1,
              bubbles: true,
              cancelable: true,
            }),
          ),
        [type, id, x, y],
      );
    const before = await p.evaluate(() => ({
      dist: window[G].R.cam.dist,
      sig: window[G].Sim.serialize(window[G].state).length,
    }));
    await fire('pointerdown', 1, 540, 400);
    await fire('pointerdown', 2, 740, 400);
    for (let k = 1; k <= 5; k++) {
      await fire('pointermove', 1, 540 - k * 20, 400);
      await fire('pointermove', 2, 740 + k * 20, 400);
    }
    await fire('pointerup', 1, 440, 400);
    await fire('pointerup', 2, 840, 400);
    const after = await p.evaluate(() => window[G].R.cam.dist);
    check(
      after < before.dist * 0.75,
      'a two-finger pinch zooms in (' + before.dist.toFixed(0) + ' to ' + after.toFixed(0) + ')',
    );
    await fire('pointerdown', 1, 640, 420);
    await fire('pointerup', 1, 640, 420);
    await p.waitForTimeout(200);
    check(await p.evaluate(() => !!window[G].ui.sel), 'a one-finger tap inspects what is under it');

    // crash screen: break the renderer while the game is paused and has been left alone, when it draws only now and then
    await p.evaluate(() => (window[G].ui.paused = true));
    await p.waitForTimeout(2000);
    await p.evaluate(() => {
      const R = window[G].R;
      R._draw = R.draw;
      R.draw = () => {
        throw new Error('test crash');
      };
    });
    await p.waitForSelector('#crash:not([hidden])', { timeout: 60000 }).catch(() => {});
    check(await p.isVisible('#crash'), 'repeated errors open the crash screen');
    await p
      .waitForFunction(() => /^[MW][01]:/.test(document.querySelector('#crash-code').value), null, { timeout: 60000 })
      .catch(() => {});
    check(/^W[01]:/.test(await p.inputValue('#crash-code')), 'the crash screen offers a save code');
    await p.screenshot({ path: shot(G + '-crash.png') });
    await p.evaluate(() => {
      const R = window[G].R;
      R.draw = R._draw;
    });
    await p.click('#crash-go');
    await p.waitForTimeout(400);
    check(!(await p.isVisible('#crash')), 'Try to keep playing resumes the game');
    finish(errs.filter(e => !/test crash/.test(e)));
    await b.close();
  },
);

await section(
  'Tabs sharing the one save slot, damaged and hostile save codes, the fallback gzip decoder, the crash rescue buttons, the keyboard map cursor, the start camera, notifications, the F3 tick counter, the demolish preview, the catchment overlay, the save-code button and the region repaint.',
  async () => {
    // tabs sharing the one save slot, damaged and
    // hostile save codes, the fallback gzip decoder, the crash rescue buttons, the keyboard map cursor, the start
    // camera, notifications, the F3 tick counter, the demolish preview, the catchment overlay, the save-code button and
    // the region repaint.

    const b = await launch(),
      errs = [];
    const ctx = await b.newContext({ viewport: { width: 1366, height: 800 } });
    await ctx.route('**/fonts.googleapis.com/**', r => r.abort());
    const open = async init => {
      const p = await ctx.newPage();
      watchErrors(p, errs);
      if (init) await p.addInitScript(init);
      await p.goto(GAME_URL);
      await ready(p, errs);
      await p.evaluate(() => {
        const m = document.querySelector('#modal');
        if (!m.hidden) {
          window.wakeline.ui.modal = null;
          m.hidden = true;
        }
      });
      return p;
    };
    const slot = p =>
      p.evaluate(() => {
        try {
          return JSON.parse(localStorage.getItem('wakeline-save-v2')).companyName;
        } catch {
          return null;
        }
      });

    // ---- 1. two tabs: the tab that last started a company owns the save slot; the other stops autosaving
    const A = await open(() => {
      if (!sessionStorage.getItem('x')) {
        localStorage.clear();
        sessionStorage.setItem('x', '1');
      }
    });
    await A.evaluate(() => {
      window.wakeline.start(window.wakeline.Sim.create(5));
      window.wakeline.state.companyName = 'Old Tab Co';
      window.wakeline.autosave();
    });
    const B = await open();
    await B.evaluate(() => {
      const W = window.wakeline,
        s = W.Sim.create(9);
      s.companyName = 'New company';
      W.start(s);
    });
    check((await slot(B)) === 'New company', 'the second tab starts a new company and saves it');
    // the first tab crosses a month boundary
    const wrote = await A.evaluate(() => {
      const W = window.wakeline,
        s = W.state;
      const m = s.month;
      while (s.month === m) W.Sim.tick(s);
      return W.autosave();
    });
    await A.waitForTimeout(200);
    check(
      !wrote && (await slot(A)) === 'New company',
      'the first tab, still running its older company, does not save over the newer one',
    );
    check(
      await A.evaluate(
        () =>
          !!document.querySelector('#slotnote') &&
          /stopped autosaving/.test(document.querySelector('#slotnote').textContent),
      ),
      'it says it has stopped autosaving, and offers a save file or to save there instead',
    );
    await A.click('#slottake');
    const told = await B.waitForFunction(() => !!document.querySelector('#slotnote'), null, { timeout: 60000 }).then(
      () => true,
      () => false,
    );
    check(
      (await slot(A)) === 'Old Tab Co' && told,
      'choosing "Save this one here" saves that company, and the other tab is told at once',
    );
    await A.close();

    // ---- 4 and 5. damaged and hostile save codes; 33. a compressed code without DecompressionStream
    const p = B;
    await p.evaluate(() => {
      window.wakeline.ui.paused = true;
    });
    const before = await p.evaluate(() => ({
        name: window.wakeline.state.companyName,
        money: window.wakeline.state.money,
      })),
      slotBefore = await slot(p);
    const damagedLoad = await p.evaluate(async () => {
      const W = window.wakeline,
        o = JSON.parse(W.Sim.serialize(W.state));
      delete o.money;
      try {
        await W.readCode(JSON.stringify(o));
        return 'loaded';
      } catch (e) {
        return e.message;
      }
    });
    check(
      /damaged \(cash is missing/.test(damagedLoad),
      'a save code with its cash missing is refused with the reason: ' + damagedLoad,
    );
    await p.evaluate(() => {
      const m = window.wakeline;
      m.openPanel('menu');
    });
    await p.fill(
      '#code',
      await p.evaluate(() => {
        const W = window.wakeline,
          o = JSON.parse(W.Sim.serialize(W.state));
        delete o.money;
        return JSON.stringify(o);
      }),
    );
    await p.click('#ld');
    await p.waitForTimeout(400);
    const why = await p.evaluate(() =>
      [...document.querySelectorAll('#toasts .toast')].map(e => e.textContent).join(' / '),
    );
    check(
      /damaged \(cash is missing/.test(why),
      'loading it from the Company panel says why it was refused: ' + why.slice(0, 120),
    );
    const afterBad = await p.evaluate(() => ({
      name: window.wakeline.state.companyName,
      money: window.wakeline.state.money,
    }));
    await p.evaluate(() => {
      window.wakeline.ui.paused = false;
    });
    check(
      afterBad.name === before.name && afterBad.money === before.money && (await slot(p)) === slotBefore,
      'loading it from the Company panel leaves the open company and its autosave as they were',
    );
    const hostile = await p.evaluate(async () => {
      const W = window.wakeline,
        s = W.Sim.create(3),
        g = s.suggest;
      s.money = 1e7;
      W.Sim.build(s, 'depot', g.yx, g.yy);
      const a = W.Sim.build(s, 'paxterm', g.ax, g.ay).term,
        b = W.Sim.build(s, 'paxterm', g.bx, g.by).term;
      const r = W.Sim.createRoute(s, [a.id, b.id], g.ship).route;
      W.Sim.buyShip(s, r.id);
      const o = JSON.parse(W.Sim.serialize(s));
      o.routes[0].color = 'red;"><img id=pwn1 src=x>';
      o.routes[0].name = '<img id=pwn2 src=x>Ferry';
      o.companyName = '<img id=pwn3 src=x>Co';
      W.start(await W.readCode(JSON.stringify(o)));
      for (const pn of ['routes', 'fleet', 'menu', 'finance', 'board']) {
        W.openPanel(pn);
        await new Promise(r => requestAnimationFrame(r));
      }
      return { injected: !!document.querySelector('#pwn1, #pwn2, #pwn3'), color: W.state.routes[0].color };
    });
    check(
      !hostile.injected && /^#[0-9a-f]{6}$/i.test(hostile.color),
      'a save with markup in its route colour and names opens without adding anything to the page (colour now ' +
        hostile.color +
        ')',
    );
    const fallback = await p.evaluate(async () => {
      window.wakeline.ui.paused = true; // or a month's income arrives between making the code and comparing it
      const W = window.wakeline,
        code = await W.makeCode(),
        keep = window.DecompressionStream;
      window.DecompressionStream = undefined;
      try {
        const st = await W.readCode(code);
        return { kind: code.slice(0, 3), ok: st.companyName === W.state.companyName && st.money === W.state.money };
      } catch (e) {
        return { kind: code.slice(0, 3), err: e.message };
      } finally {
        window.DecompressionStream = keep;
      }
    });
    check(
      fallback.kind === 'W1:' && fallback.ok,
      'a compressed save code opens in a browser without DecompressionStream: ' + JSON.stringify(fallback),
    );

    // ---- 9. a new company opens on land the player can build on
    const cam = await p.evaluate(() => {
      const out = [];
      for (const seed of [1, 2, 4, 8, 11, 99]) {
        const W = window.wakeline;
        W.start(W.Sim.create(seed));
        out.push(W.Sim.owns(W.state, Math.floor(W.R.cam.x), Math.floor(W.R.cam.z)));
      }
      return out;
    });
    check(
      cam.every(Boolean),
      'on seeds 1, 2, 4, 8, 11 and 99 a new company opens looking at its own home coast: ' + JSON.stringify(cam),
    );

    // ---- 10. the keyboard map cursor: Tab to the map, arrows to the site, Enter to build
    await p.evaluate(() => {
      const W = window.wakeline;
      W.start(W.Sim.create(5));
      const g = W.state.suggest;
      W.R.cam.x = g.ax + 3.5;
      W.R.cam.z = g.ay - 2.5;
      W.R.cam.yaw = 0;
      W.R.cam.dist = 40;
      W.setTool({ kind: 'build', arg: 'paxterm' });
      document.activeElement && document.activeElement.blur();
    });
    let onMap = false;
    for (let k = 0; k < 80 && !onMap; k++) {
      await p.keyboard.press('Tab');
      onMap = await p.evaluate(() => document.activeElement && document.activeElement.id === 'gl');
    }
    check(onMap, 'the map can be reached with Tab');
    const startAt = await p.evaluate(
      () => window.wakeline.ui.hover && [window.wakeline.ui.hover.x, window.wakeline.ui.hover.y],
    );
    const goal = await p.evaluate(() => [window.wakeline.state.suggest.ax, window.wakeline.state.suggest.ay]);
    for (let k = 0; k < Math.abs(goal[0] - startAt[0]); k++)
      await p.keyboard.press(goal[0] > startAt[0] ? 'ArrowRight' : 'ArrowLeft');
    for (let k = 0; k < Math.abs(goal[1] - startAt[1]); k++)
      await p.keyboard.press(goal[1] > startAt[1] ? 'ArrowDown' : 'ArrowUp');
    const at = await p.evaluate(() => [window.wakeline.ui.hover.x, window.wakeline.ui.hover.y]);
    await p.keyboard.press('Enter');
    await p.waitForTimeout(200);
    const built = await p.evaluate(
      g => window.wakeline.state.terms.some(t => t.type === 'paxterm' && !t.builtin && t.x === g[0] && t.y === g[1]),
      goal,
    );
    check(
      at[0] === goal[0] && at[1] === goal[1] && built,
      `the arrow keys move the tile cursor to the suggested site (${at}) and Enter builds the terminal there`,
    );
    // clicking the map focuses it too, but then Enter still finishes a route and the arrows still pan
    await p.evaluate(() => {
      const W = window.wakeline;
      W.setTool({ kind: 'inspect' });
    });
    await p.mouse.click(683, 300);
    // the key is held for three drawn frames, not a fixed time: on a slow machine 300 ms can pass with no frame at all
    const panned = await p.evaluate(async () => {
      const c = window.wakeline.R.cam,
        x = c.x,
        z = c.z;
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
      await new Promise(r => {
        let k = 0;
        const f = () => (++k >= 3 ? r() : requestAnimationFrame(f));
        requestAnimationFrame(f);
      });
      window.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowUp', bubbles: true }));
      return Math.hypot(c.x - x, c.z - z) > 0.5;
    });
    check(panned, 'after a mouse click on the map, the arrow keys still pan the camera');

    // ---- 16. the demolish preview gives the game's own reason
    const demo = await p.evaluate(() => {
      const W = window.wakeline,
        s = W.state,
        S = W.Sim,
        g = s.suggest;
      s.money = 1e7;
      const b2 = S.build(s, 'paxterm', g.bx, g.by).term;
      S.build(s, 'depot', g.yx, g.yy);
      const a = s.terms.find(t => t.type === 'paxterm' && !t.builtin && t !== b2);
      S.createRoute(s, [a.id, b2.id], g.ship);
      W.setTool({ kind: 'demolish' });
      W.ui.hover = null;
      return [a.x, a.y];
    });
    await p.evaluate(([x, y]) => {
      const W = window.wakeline;
      W.R.cam.x = x;
      W.R.cam.z = y;
    }, demo);
    await p.waitForTimeout(200);
    const dsp = await p.evaluate(([x, y]) => {
      const W = window.wakeline,
        m = W.R;
      for (let sy = 100; sy < 700; sy += 3)
        for (let sx = 0; sx < 1366; sx += 3) {
          const t = m.pick(W.state, sx, sy);
          if (t && t.x === x && t.y === y) return [sx, sy];
        }
      return null;
    }, demo);
    if (dsp) await p.mouse.move(...dsp);
    await p.waitForTimeout(150);
    const preview = await p.evaluate(() => document.querySelector('#status').textContent);
    check(
      dsp && /Remove it from its routes first/.test(preview) && !/25% refund/.test(preview),
      'pointing at a terminal on a route with Demolish says why it cannot go, not that it would be refunded: ' +
        preview.slice(0, 80),
    );
    await p.evaluate(() => window.wakeline.setTool({ kind: 'inspect' }));

    // ---- 17. the catchment overlay follows new terminals, even while paused
    const catchOk = await p.evaluate(async () => {
      const W = window.wakeline,
        s = W.state,
        S = W.Sim;
      W.ui.paused = true;
      W.setOverlay('catchment');
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      const before = W.ui.catchSig;
      const t = s.towns.find(q => S.owns(s, q.x, q.y) && !s.terms.some(u => Math.hypot(u.x - q.x, u.y - q.y) < 8));
      let made = null;
      for (let dy = -4; dy <= 4 && !made; dy++)
        for (let dx = -4; dx <= 4 && !made; dx++)
          if (!S.placeCheck(s, 'paxterm', t.x + dx, t.y + dy)) made = S.build(s, 'paxterm', t.x + dx, t.y + dy).term;
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      const after = W.ui.catchSig;
      W.setOverlay(null);
      W.ui.paused = false;
      return made && before !== after && after.split(',').includes(String(made.id));
    });
    check(catchOk, 'the catchment overlay redraws when a terminal is built, while the game is paused');

    // ---- 18. switching panels while a save code is made
    const sc = await p.evaluate(async () => {
      const W = window.wakeline;
      W.openPanel('menu');
      document.querySelector('#mk').click();
      W.openPanel('fleet');
      await new Promise(r => setTimeout(r, 800));
      W.openPanel('menu');
      for (let k = 0; k < 600 && document.querySelector('#mk').disabled; k++)
        await new Promise(r => setTimeout(r, 100));
      return document.querySelector('#mk') && !document.querySelector('#mk').disabled;
    });
    check(sc, 'opening another panel while the save code is made causes no error, and the button works again after');

    // ---- 12. the crash screen's rescue buttons wait for a real save code
    const crash = await p.evaluate(async () => {
      const W = window.wakeline,
        R = W.R;
      R._d = R.draw;
      R.draw = () => {
        throw new Error('test crash (expected)');
      };
      for (let k = 0; k < 3000 && !document.querySelector('#crash:not([hidden]) #crash-dl'); k++)
        await new Promise(r => setTimeout(r, 20));
      const first = {
        copy: document.querySelector('#crash-copy').disabled,
        dl: document.querySelector('#crash-dl').disabled,
        text: document.querySelector('#crash-code').value,
      };
      for (let k = 0; k < 3000 && document.querySelector('#crash-dl').disabled; k++)
        await new Promise(r => setTimeout(r, 20));
      const later = {
        dl: document.querySelector('#crash-dl').disabled,
        code: document.querySelector('#crash-code').value.slice(0, 3),
      };
      R.draw = R._d;
      document.querySelector('#crash-go').click();
      return { first, later };
    });
    check(
      crash.first.dl &&
        crash.first.copy &&
        /Making/.test(crash.first.text) &&
        !crash.later.dl &&
        /^W[01]:/.test(crash.later.code),
      'the rescue buttons stay disabled while the save code is made, then offer the real code: ' +
        JSON.stringify(crash),
    );
    for (let k = errs.length - 1; k >= 0; k--) if (/test crash \(expected\)/.test(errs[k])) errs.splice(k, 1); // the crash this test caused

    // ---- 13. F3's ticks per frame keep counting after 600 ticks
    const tpf = await p.evaluate(async () => {
      const W = window.wakeline;
      for (let k = 0; k < 700; k++) W.perf.tick.push(1);
      W.perf.tick.splice(0, W.perf.tick.length - 600);
      W.ui.paused = false;
      document.querySelector('#speed [data-v="4"]').click();
      W.perf.tpf.length = 0;
      const sum = () => W.perf.tpf.slice(-30).reduce((a, v) => a + v, 0);
      for (let k = 0; k < 600 && !sum(); k++) await new Promise(r => setTimeout(r, 100));
      return sum();
    });
    check(tpf > 0, `with the tick sample list full, F3 still counts ticks per frame (${tpf} in the last 30 frames)`);

    // ---- 14. notifications are forgotten when they go
    const toasts = await p.evaluate(async () => {
      const W = window.wakeline;
      for (let k = 0; k < 30; k++) W.state.events.push({ t: 'info', msg: 'Note ' + k });
      for (let k = 0; k < 600 && W.state.events.length; k++) await new Promise(r => setTimeout(r, 100)); // shown by a frame
      const now = W.ui.toastMap.size;
      W.start(W.Sim.create(4));
      return { now, after: W.ui.toastMap.size };
    });
    check(
      toasts.now <= 4 && toasts.after === 0,
      `only the notifications on screen are remembered (${toasts.now} of 30), and none after starting a company`,
    );

    // ---- 15. buying a region repaints it without rebuilding the terrain mesh
    const mesh = await p.evaluate(async () => {
      const W = window.wakeline,
        R = W.R;
      let n = 0;
      const keep = R.buildTerrain;
      R.buildTerrain = function (...a) {
        n++;
        return keep.apply(this, a);
      };
      W.state.money = 1e7;
      const r = W.Sim.buyRegion(W.state, 'n');
      await new Promise(r2 => requestAnimationFrame(() => requestAnimationFrame(r2)));
      R.buildTerrain = keep;
      return { ok: r.ok, n };
    });
    check(mesh.ok && mesh.n === 0, 'buying a region does not rebuild the terrain mesh');

    // ---- keyboard: Tab back to the map after picking a tool, and the cursor is there at once
    await p.evaluate(() => {
      const W = window.wakeline;
      W.setTool({ kind: 'build', arg: 'cargoterm' });
      W.R.preview = [];
      document.querySelector('[data-cat="build"]').focus();
    });
    await p.keyboard.press('Shift+Tab');
    let back = false;
    for (let k = 0; k < 80 && !back; k++) {
      back = await p.evaluate(() => document.activeElement && document.activeElement.id === 'gl');
      if (!back) await p.keyboard.press('Tab');
    }
    const cur = await p.evaluate(() => ({ kb: window.wakeline.ui.kbMap, shown: window.wakeline.R.preview.length > 0 }));
    check(
      back && cur.kb && cur.shown,
      'Tabbing back to the map after picking a tool shows the cursor straight away, before any arrow key',
    );

    // ---- the Goals panel lists ten regular challenges and five hard ones apart
    const chal = await p.evaluate(() => {
      const W = window.wakeline;
      W.openPanel('goals');
      const hs = [...document.querySelectorAll('#panel h3')],
        at = name => hs.find(h => h.textContent === name);
      const count = h => {
        let el = h && h.nextElementSibling;
        while (el && el.tagName !== 'UL') el = el.nextElementSibling;
        return el ? el.querySelectorAll('li').length : 0;
      };
      return {
        reg: count(at('Challenges')),
        hard: count(at('Hard challenges')),
        millionaire: /Millionaire<\/b>: Reach a company value of \$1,000,000/.test(
          document.querySelector('#panel').innerHTML,
        ),
      };
    });
    check(
      chal.reg === 10 && chal.hard === 5 && chal.millionaire,
      'the Goals panel lists 10 challenges and, apart, 5 hard ones; Millionaire asks for $1,000,000: ' +
        JSON.stringify(chal),
    );

    // ---- crash rescue offers only this tab's company, even when another tab owns the shared autosave
    {
      const ctx3 = await b.newContext({ viewport: { width: 1366, height: 800 } });
      await ctx3.route('**/fonts.googleapis.com/**', r => r.abort());
      const open3 = async () => {
        const q = await ctx3.newPage();
        watchErrors(q, errs);
        await q.goto(GAME_URL);
        await q.waitForFunction(() => window.wakeline && window.wakeline.state);
        await q.evaluate(() => {
          const m = document.querySelector('#modal');
          if (!m.hidden) {
            window.wakeline.ui.modal = null;
            m.hidden = true;
          }
        });
        return q;
      };
      const TA = await open3();
      await TA.evaluate(() => {
        const W = window.wakeline;
        W.state.companyName = 'Company A';
        W.autosave();
      });
      const TB = await open3();
      await TB.evaluate(() => {
        const W = window.wakeline,
          s2 = W.Sim.create(77);
        s2.companyName = 'Company B';
        W.start(s2);
      });
      await TA.waitForFunction(() => !!document.querySelector('#slotnote'), null, { timeout: 60000 }).catch(() => {});
      const rescue = async breakSerialize =>
        TA.evaluate(async brk => {
          const W = window.wakeline,
            R = W.R;
          R._d = R.draw;
          R.draw = () => {
            throw new Error('test crash (expected)');
          };
          const keepCS = window.CompressionStream;
          window.CompressionStream = function () {
            throw new Error('no compressor (expected)');
          };
          const keepSer = W.Sim.serialize;
          if (brk)
            W.Sim.serialize = () => {
              throw new Error('cannot serialize (expected)');
            };
          for (
            let k = 0;
            k < 1500 &&
            (!document.querySelector('#crash:not([hidden]) #crash-dl') ||
              document.querySelector('#crash-dl').disabled) &&
            !/No save of this company/.test((document.querySelector('#crash-code') || {}).value || '');
            k++
          )
            await new Promise(r => setTimeout(r, 20));
          const code = document.querySelector('#crash-code').value,
            src = document.querySelector('#crash-src').textContent,
            dl = document.querySelector('#crash-dl').disabled;
          window.CompressionStream = keepCS;
          W.Sim.serialize = keepSer;
          R.draw = R._d;
          document.querySelector('#crash-go').click();
          let name = null;
          if (code.startsWith('W0:')) name = JSON.parse(decodeURIComponent(escape(atob(code.slice(3))))).companyName;
          return {
            name,
            src,
            dl,
            lost: !!W.ui.slotLost,
            slot: JSON.parse(localStorage.getItem('wakeline-save-v2')).companyName,
          };
        }, breakSerialize);
      const r1 = await rescue(false);
      check(
        r1.lost && r1.slot === 'Company B' && r1.name === 'Company A' && /Company A/.test(r1.src) && !r1.dl,
        "with Company B in the shared autosave and the compressor failing, the rescue file still holds this tab's Company A: " +
          JSON.stringify(r1),
      );
      const r2 = await rescue(true);
      check(
        r2.name === 'Company A' && /last good copy/.test(r2.src),
        "and with the company itself unwritable, it offers this tab's own last good copy, saying so: " + r2.src,
      );
      for (let k = errs.length - 1; k >= 0; k--) if (/\(expected\)/.test(errs[k])) errs.splice(k, 1);
      // 8. an interleaved write by a tab that has lost the slot is put right at once by the tab that owns it
      await TA.evaluate(() => {
        const W = window.wakeline;
        localStorage.setItem('wakeline-save-v2', W.Sim.serialize(W.state));
      }); // as if its check came just before B took over
      const healed = await TB.waitForFunction(
        () => {
          try {
            return JSON.parse(localStorage.getItem('wakeline-save-v2')).companyName === 'Company B';
          } catch {
            return false;
          }
        },
        null,
        { timeout: 60000 },
      ).then(
        () => true,
        () => false,
      );
      check(
        healed,
        'when a tab that has lost the slot writes over it anyway (an interleaved write), the owning tab puts its company back at once',
      );
      await ctx3.close();
    }

    // ---- 10. the status line says what passes at high tide, by the game's own rule
    const tidal = await p.evaluate(() => {
      const W = window.wakeline,
        s = W.state;
      let i = -1;
      for (let k = 0; k < s.depth.length; k++)
        if (s.depth[k] >= 0.3 && s.depth[k] < 0.55 && !s.rapid[k] && !(s.reef && s.reef[k])) {
          i = k;
          break;
        }
      W.setTool({ kind: 'inspect' });
      W.ui.hover = { x: i % s.N, y: (i / s.N) | 0 };
      W.updateStatus();
      return { d: s.depth[i], text: document.querySelector('#status').textContent };
    });
    check(
      /small craft at high tide only/.test(tidal.text) && !/fits nothing/.test(tidal.text),
      `water ${tidal.d.toFixed(2)} deep says small craft can pass at high tide, not that nothing fits: ${tidal.text.split('·').slice(-2).join('·').trim()}`,
    );

    // ---- 11. play time counts real time, even at a low frame rate
    const pace = await p.evaluate(async () => {
      const W = window.wakeline;
      W.ui.paused = false;
      W.ui.modal = null;
      const s = W.state,
        p0 = s.playSec || 0,
        t0 = performance.now();
      // a slow frame loop: busy-wait 250 ms in each of the next frames, so the game runs at about 4 frames a second (or
      // slower, on a machine whose software graphics are slow already); the gaps between frames are recorded
      let busy = true;
      const at = [];
      const slow = () => {
        if (!busy) return;
        at.push(performance.now());
        const e = performance.now() + 250;
        while (performance.now() < e);
        requestAnimationFrame(slow);
      };
      requestAnimationFrame(slow);
      await new Promise(r => setTimeout(r, 4000));
      while (at.length < 4) await new Promise(r => setTimeout(r, 200)); // a few frames at least, however slow they are
      busy = false;
      const gaps = at.slice(1).map((t, k) => (t - at[k]) / 1000);
      // what the game should count, by its rule (real time, a gap over a second counting as one), and what the capped
      // simulation step would have counted (a tenth of a second a frame)
      return {
        played: (s.playSec || 0) - p0,
        wall: (performance.now() - t0) / 1000,
        rule: gaps.reduce((a, g) => a + Math.min(1, g), 0),
        capped: gaps.reduce((a, g) => a + Math.min(0.1, g), 0),
        frames: gaps.length,
      };
    });
    check(
      pace.frames >= 2 && pace.played > pace.rule * 0.8 && pace.played > pace.capped * 1.5,
      `at about ${(pace.frames / pace.wall).toFixed(1)} frames a second, ${pace.wall.toFixed(1)} s of play counts ${pace.played.toFixed(1)} s (real time, a long gap counting a second: ${pace.rule.toFixed(1)} s; the capped step would count ${pace.capped.toFixed(1)} s)`,
    );

    // ---- a tab that opens on an unreadable autosave does not take the slot from a tab that is saving
    {
      const ctx2 = await b.newContext({ viewport: { width: 1366, height: 800 } });
      await ctx2.route('**/fonts.googleapis.com/**', r => r.abort());
      const T1 = await ctx2.newPage();
      watchErrors(T1, errs);
      await T1.addInitScript(() => {
        if (!sessionStorage.getItem('y')) {
          sessionStorage.setItem('y', '1');
          localStorage.clear();
        }
      });
      await T1.goto(GAME_URL);
      await T1.waitForFunction(() => window.wakeline && window.wakeline.state);
      await T1.evaluate(() => {
        const m = document.querySelector('#modal');
        if (!m.hidden) {
          window.wakeline.ui.modal = null;
          m.hidden = true;
        }
      });
      const owner1 = await T1.evaluate(() => localStorage.getItem('wakeline-save-owner'));
      await T1.evaluate(() => localStorage.setItem('wakeline-save-v2', '{"game":"wakeline","version":8,"broken')); // the slot becomes unreadable
      const T2 = await ctx2.newPage();
      watchErrors(T2, errs);
      await T2.goto(GAME_URL);
      await T2.waitForFunction(() => window.wakeline && window.wakeline.ui && window.wakeline.ui.unreadable, null, {
        timeout: 60000,
      }).catch(() => {});
      await T2.waitForTimeout(400);
      const held = await T2.evaluate(() => ({
        held: !!window.wakeline.ui.holdAutosave,
        owner: localStorage.getItem('wakeline-save-owner'),
      }));
      const t1told = await T1.evaluate(() => !!document.querySelector('#slotnote'));
      check(
        held.held && held.owner === owner1 && !t1told,
        'a second tab that finds the autosave unreadable (and so does not save) leaves the slot with the first tab, which carries on saving',
      );
      await T2.evaluate(() => {
        const ok = document.querySelector('#uk-ok');
        if (ok) ok.checked = true;
        document.querySelector('#uk-new').disabled = false;
        document.querySelector('#uk-new').click();
      });
      const took = await T1.waitForFunction(() => !!document.querySelector('#slotnote'), null, { timeout: 60000 }).then(
        () => true,
        () => false,
      );
      check(took, 'once it starts a new company there, it takes the slot and the first tab is told');
      for (let k = errs.length - 1; k >= 0; k--)
        if (/could not be read|Unexpected|JSON/.test(errs[k])) errs.splice(k, 1); // the broken autosave this test wrote
      await ctx2.close();
    }

    finish(errs);
    await b.close();
  },
);

await section(
  "The save boundary and the page around it: a shared save with markup where numbers belong is refused and the company on screen stays; a company name with an ampersand survives the Company field, the autosave and a reload; the crash screen offers only a copy the game can open again; explicit navigation stops following a ship; demolishing says what was refunded; and with no WebGL2 the game's controls are gone and only the explanation is left.",
  async () => {
    // The save boundary and the page around it: a shared save with markup where numbers belong is refused and the company
    // on screen stays; a company name with an ampersand survives the Company field, the autosave and a reload; the crash
    // screen offers only a copy the game can open again; explicit navigation stops following a ship; demolishing says
    // what was refunded; and with no WebGL2 the game's controls are gone and only the explanation is left.

    const b = await launch(),
      errs = [];
    const ctx = await b.newContext({ viewport: { width: 1366, height: 800 } });
    await ctx.route('**/fonts.googleapis.com/**', r => r.abort());
    const p = await ctx.newPage();
    watchErrors(p, errs);
    await p.goto(GAME_URL);
    await ready(p, errs);
    const frames = n => settled(p, n);
    // New notifications go in at the top and old ones leave after a while, so "the last child" can be any of them. Wait
    // for a visible notification of the given kind whose text matches, whatever else is on screen, and return its text
    // (or, after the wait, every notification's text, for the failure message).
    const toastMatching = (re, kind, ms = 60000) =>
      p.evaluate(
        async ([src, flags, kind, ms]) => {
          const re = new RegExp(src, flags),
            t0 = Date.now(),
            all = () => [...document.querySelectorAll('#toasts .toast')].filter(e => e.getClientRects().length);
          while (Date.now() - t0 < ms) {
            const hit = all().find(e => (!kind || e.classList.contains(kind)) && re.test(e.innerText.trim()));
            if (hit) return { ok: true, text: hit.innerText.trim() };
            await new Promise(r => setTimeout(r, 100));
          }
          return {
            ok: false,
            text: all()
              .map(e => e.innerText.trim())
              .join(' | '),
          };
        },
        [re.source, re.flags, kind, ms],
      );
    // a company with a ferry route and a ship, on the 220 world the page plays
    await p.evaluate(() => {
      const W = window.wakeline,
        S = W.Sim,
        s = S.create(5, { sandbox: true });
      W.start(s);
      document.querySelector('#modal').hidden = true;
      W.ui.modal = null;
      W.ui.paused = true;
      const g = S.mapGuarantees(s),
        A = S.build(s, 'paxterm', g.route.a.x, g.route.a.y).term,
        B = S.build(s, 'paxterm', g.route.b.x, g.route.b.y).term;
      S.build(s, 'depot', s.suggest.yx, s.suggest.yy);
      const r = S.createRoute(s, [A.id, B.id], 'coastferry').route;
      S.buyShip(s, r.id);
      for (let k = 0; k < S.TPD * 3; k++) S.tick(s);
    });
    await frames(3);

    // ---- a shared save with markup for a stop's wait: refused, and the company on screen is untouched
    const bad = await p.evaluate(() => {
      const W = window.wakeline,
        o = JSON.parse(W.Sim.serialize(W.state));
      o.routes[0].orders[0].maxWait = '10" autofocus onfocus="window.__pwned=1';
      o.companyName = 'Imported';
      return 'W0:' + btoa(unescape(encodeURIComponent(JSON.stringify(o))));
    });
    const before = await p.evaluate(() => ({
      name: window.wakeline.state.companyName,
      money: window.wakeline.state.money,
      routes: window.wakeline.state.routes.length,
    }));
    await p.evaluate(() => window.wakeline.openPanel('menu'));
    await frames(2);
    await p.fill('#code', bad);
    await p.click('#ld');
    const dmg = await toastMatching(/damaged/i, 'bad'); // read before anything else is waited for: it goes in a few seconds
    await frames(4);
    const now = await p.evaluate(() => ({
      name: window.wakeline.state.companyName,
      money: window.wakeline.state.money,
      routes: window.wakeline.state.routes.length,
    }));
    check(
      JSON.stringify(now) === JSON.stringify(before),
      'the damaged save is not loaded and the company on screen stays as it was',
    );
    check(dmg.ok, 'the player is told the save is damaged: ' + dmg.text);
    // and again with nothing else on screen, then with an older notification already showing: the warning is found either way
    for (const older of [false, true]) {
      await p.fill('#code', bad);
      // the older notification goes up just before the load (on a slow machine a few frames outlast its six seconds)
      await p.evaluate(older => {
        const m = window.wakeline.ui.toastMap;
        for (const v of m.values()) {
          clearTimeout(v.tm);
          v.el.remove();
        }
        m.clear(); // as the game drops them: timers too
        // kept up until the check below: on a slow machine the click itself can wait out its six seconds
        if (older) {
          const msg = 'First steps: Build a passenger terminal in Tarn Ferry';
          window.wakeline.toast('info', msg);
          clearTimeout(m.get('info' + msg).tm);
        }
      }, older);
      await p.click('#ld');
      const again = await toastMatching(/damaged/i, 'bad'),
        count = await p.evaluate(() => document.querySelectorAll('#toasts .toast').length),
        order = await p.evaluate(() =>
          [...document.querySelectorAll('#toasts .toast')]
            .map(e => (e.classList.contains('bad') ? 'bad' : 'other'))
            .join(),
        );
      check(
        again.ok && (!older || (count >= 2 && order.startsWith('bad'))),
        `the damaged-save warning is found ${older ? 'above an older notification, which is the last one in the list' : 'with no other notification'} (${again.text.slice(0, 60)}; ${order})`,
      );
    }
    await p.evaluate(() => {
      window.wakeline.openPanel('routes');
      window.wakeline.ui.orders = window.wakeline.state.routes[0].id;
      window.wakeline.renderPanel(true);
    });
    await frames(2);
    const waits = await p.$$eval('[data-wait]', els => els.map(e => ({ v: e.value, attrs: e.getAttributeNames() })));
    check(
      waits.length === 2 &&
        waits.every(w => w.v === '10' && !w.attrs.includes('onfocus')) &&
        !(await p.evaluate(() => window.__pwned)),
      'the stop orders show plain numbers and no attribute from the file',
    );

    // ---- a company name with an ampersand: typed, autosaved, reloaded
    await p.evaluate(() => window.wakeline.openPanel('menu'));
    await frames(2);
    await p.fill('#cname', 'Harbour & Sound <Ltd>');
    await p.press('#cname', 'Tab');
    await frames(2);
    check(
      (await p.inputValue('#cname')) === 'Harbour & Sound Ltd',
      'the Company field drops only angle brackets, as a save does: ' + (await p.inputValue('#cname')),
    );
    await p.evaluate(() => window.wakeline.autosave());
    await p.reload();
    await ready(p, errs);
    await p.evaluate(() => {
      document.querySelector('#modal').hidden = true;
      window.wakeline.ui.modal = null;
      window.wakeline.ui.paused = true;
    });
    await frames(2);
    const back = await p.evaluate(() => ({
      name: window.wakeline.state.companyName,
      top: document.querySelector('#coname').textContent,
    }));
    check(
      back.name === 'Harbour & Sound Ltd' && back.top.startsWith('Harbour & Sound Ltd'),
      'the name comes back after the autosave and a reload, ampersand and all: ' + back.name,
    );

    // ---- following a ship, then asking to look elsewhere: the camera goes there and stays
    const sid = await p.evaluate(() => window.wakeline.state.ships[0].id);
    await p.evaluate(sid => {
      window.wakeline.select({ ship: sid });
    }, sid);
    await frames(2);
    await p.click('#follow');
    await frames(2);
    check(await p.evaluate(sid => window.wakeline.ui.follow === sid, sid), 'Follow with the camera follows the ship');
    await p.evaluate(() => {
      const W = window.wakeline,
        s = W.state,
        t = s.terms.find(x => x.type === 'paxterm');
      window.__far = { x: t.x, y: t.y };
      W.openPanel('routes');
    });
    await frames(2);
    // move the ship well away from the first stop, then use Routes › Show
    await p.evaluate(() => {
      const W = window.wakeline,
        sh = W.state.ships[0];
      sh.x = window.__far.x + 40;
      sh.y = window.__far.y + 40;
    });
    // the panel redraws itself a few times a second, so the button is pressed where it is found
    await p.evaluate(() => document.querySelector('[data-show]').click());
    await frames(30);
    const cam = await p.evaluate(() => {
      const W = window.wakeline,
        c = W.R.cam,
        t = W.Sim.termById(W.state, W.state.routes[0].stops[0]);
      return { follow: W.ui.follow, d: Math.hypot(c.x - t.x, c.z - t.y) };
    });
    check(
      cam.follow === null && cam.d < 2,
      `Routes › Show stops following and the camera stays on the route (${cam.d.toFixed(1)} tiles from its first stop after 30 frames)`,
    );

    // ---- demolishing says what came back
    const term = await p.evaluate(() => {
      const W = window.wakeline,
        S = W.Sim,
        s = W.state;
      for (let r = 1; r < 12; r++)
        for (let dy = -r; dy <= r; dy++)
          for (let dx = -r; dx <= r; dx++) {
            const x = s.suggest.ax + dx,
              y = s.suggest.ay + dy;
            if (!S.placeCheck(s, 'cargoterm', x, y)) {
              const t = S.build(s, 'cargoterm', x, y).term;
              return { x: t.x, y: t.y };
            }
          }
      return null;
    });
    await p.evaluate(t => window.wakeline.select(t), term);
    await frames(2);
    // watch for the notification before clicking, and before waiting on frames: an info toast goes after 6 s
    const [dem] = await Promise.all([toastMatching(/^Demolished\. Refunded \$[\d,]+\.$/, 'info'), p.click('#demo')]);
    await frames(2);
    check(dem.ok, 'demolishing reports the refund, not a negative price: ' + dem.text);

    // ---- the ground worked out again only around changed corners matches the whole ground worked out at once
    const terr = await p.evaluate(() => {
      const W = window.wakeline,
        S = W.Sim,
        s = W.state,
        R = W.R,
        g = s.suggest;
      let r = null;
      for (let k = 0; k < 60 && !(r && r.ok); k++) {
        const x = g.ax + (k % 9) - 4,
          y = g.ay + ((k * 5) % 9) - 4;
        r = S.dredge(s, S.rectTiles(x, y, x + 1, y + 1), 2);
      }
      const n = s.dirty.corners.size,
        t0 = performance.now();
      R.sync(s, false);
      const ms = performance.now() - t0;
      const part = [Float32Array.from(R.hs), Float32Array.from(R.tPos), Float32Array.from(R.tNor)];
      const t1 = performance.now();
      R.updateTerrainMesh(s);
      const full = performance.now() - t1;
      const same = [R.hs, R.tPos, R.tNor].every((a, k) => a.every((v, i) => v === part[k][i]));
      return { dredged: !!(r && r.ok), corners: n, same, ms: +ms.toFixed(1), full: +full.toFixed(1) };
    });
    check(
      terr.dredged && terr.corners > 0 && terr.same,
      `after dredging, the ground worked out around the ${terr.corners} changed corners matches the whole ground worked out again (${terr.ms} ms with the depth upload, against ${terr.full} ms for the whole ground)`,
    );

    // ---- corners changed far apart are worked out a group at a time, and still match the whole ground
    const terr2 = await p.evaluate(() => {
      const W = window.wakeline,
        S = W.Sim,
        s = W.state,
        R = W.R,
        NC = S.NC;
      const picks = [];
      for (let i = 0; i < s.depth.length && picks.length < 3; i += 997) {
        const x = i % S.N,
          y = (i / S.N) | 0;
        if (s.depth[i] > 0.4 && !picks.some(([a, b]) => Math.abs(a - x) + Math.abs(b - y) < 60)) picks.push([x, y]);
      }
      for (const [x, y] of picks)
        for (const c of [y * NC + x, y * NC + x + 1, (y + 1) * NC + x]) {
          s.hc[c] -= 0.3;
          s.dirty.corners.add(c);
        }
      const t0 = performance.now();
      R.updateTerrainMesh(s, s.dirty.corners);
      const ms = performance.now() - t0;
      s.dirty.corners.clear();
      const part = [Float32Array.from(R.hs), Float32Array.from(R.tPos), Float32Array.from(R.tNor)];
      R.updateTerrainMesh(s);
      return {
        places: picks.length,
        ms: +ms.toFixed(1),
        same: [R.hs, R.tPos, R.tNor].every((a, k) => a.every((v, i) => v === part[k][i])),
      };
    });
    check(
      terr2.places === 3 && terr2.same,
      `corners changed in ${terr2.places} places far apart are worked out a group at a time (${terr2.ms} ms) and match the whole ground worked out again`,
    );

    // ---- an overlay refreshed with new colours repaints only what changed, and ends up as a full repaint would
    const ovl = await p.evaluate(() => {
      const W = window.wakeline,
        S = W.Sim,
        s = W.state,
        R = W.R;
      W.setOverlay('catchment');
      const t = s.terms.find(x => x.type === 'paxterm'),
        at = [t.x + 8, t.y + 8];
      let built = null;
      for (let k = 0; k < 200 && !built; k++) {
        const x = at[0] + (k % 15) - 7,
          y = at[1] + ((k / 15) | 0) - 7;
        if (!S.placeCheck(s, 'cargoterm', x, y)) built = S.build(s, 'cargoterm', x, y);
      }
      R.sync(s, false);
      const t0 = performance.now();
      W.setOverlay('catchment');
      const ms = performance.now() - t0;
      const c = R.ctx,
        w = R.tex2d.width,
        a = c.getImageData(0, 0, w, w).data;
      R.repaintAll(s);
      const b = c.getImageData(0, 0, w, w).data;
      let diff = 0;
      for (let i = 0; i < a.length; i++)
        if (a[i] !== b[i]) {
          diff++;
          if (diff > 10) break;
        }
      W.setOverlay(null);
      return { built: !!(built && built.ok), ms: +ms.toFixed(1), diff };
    });
    check(
      ovl.built && ovl.diff === 0,
      `the catchment overlay refreshed after a new terminal repaints only the changed tiles (${ovl.ms} ms) and matches a full repaint`,
    );

    // ---- labels are placed where the canvas is, read once a frame
    const lab = await p.evaluate(() => {
      const R = window.wakeline.R,
        s = window.wakeline.state,
        t = s.towns[0];
      const a = R.project(t.x, 1, t.y);
      R.cvRect = null;
      const b = R.project(t.x, 1, t.y);
      return Math.hypot(a.x - b.x, a.y - b.y);
    });
    check(
      lab < 1e-6,
      'a label placed with the rectangle read at the start of the frame lands where a fresh reading puts it',
    );

    // ---- Routes › Sell passes over a ship pirates hold
    const sold = await p.evaluate(() => {
      const W = window.wakeline,
        S = W.Sim,
        s = W.state,
        r = s.routes[0];
      S.buyShip(s, r.id);
      const on = s.ships.filter(x => x.route === r.id),
        newest = on[on.length - 1];
      newest.seized = { by: -1, town: s.towns[0].id, price: 1000, day: s.day, ransom: false };
      W.ui.orders = null;
      W.openPanel('routes');
      W.renderPanel(true);
      const n = on.length;
      document.querySelector('[data-sell="' + r.id + '"]').click();
      document.querySelector('#ayes').click();
      const left = s.ships.filter(x => x.route === r.id);
      const kept = left.includes(newest);
      newest.seized = null;
      return { before: n, after: left.length, kept };
    });
    check(
      sold.after === sold.before - 1 && sold.kept,
      `Sell on a route sells a ship pirates do not hold (${sold.before} ships to ${sold.after}, the held one kept)`,
    );

    // ---- a large fleet lists sixty ships until asked for all; a stop that loads nothing cannot wait for a full load
    const fleet = await p.evaluate(async () => {
      const W = window.wakeline,
        S = W.Sim,
        s = W.state,
        r = s.routes[0];
      s.money = 1e9;
      while (s.ships.length < 75) S.buyShip(s, r.id);
      W.openPanel('fleet');
      W.renderPanel(true);
      const first = document.querySelectorAll('#panel [data-ship]').length,
        btn = document.querySelector('#fleetall');
      btn.click();
      const all = document.querySelectorAll('#panel [data-ship]').length;
      document.querySelector('#fleetall').click();
      W.ui.orders = r.id;
      W.openPanel('routes');
      W.renderPanel(true);
      const sel = document.querySelector('[data-load="0"]');
      sel.value = 'none';
      sel.dispatchEvent(new Event('change', { bubbles: true }));
      W.renderPanel(true);
      const box = document.querySelector('[data-full="0"]');
      const out = { first, all, n: s.ships.length, disabled: box.disabled, full: r.orders[0].full };
      S.setOrder(s, r.id, 0, { load: null });
      while (s.ships.length > 2) S.sellShip(s, s.ships[s.ships.length - 1].id, true);
      return out;
    });
    check(
      fleet.first === 60 && fleet.all === fleet.n,
      `the Fleet panel lists the first 60 of ${fleet.n} ships, and all of them after Show all`,
    );
    check(
      fleet.disabled && !fleet.full,
      'with Load set to nothing, the full-load box for that stop is off and cannot be ticked',
    );

    // ---- the crash screen with the company on screen broken: the last good copy is offered, and it opens
    await p.evaluate(() => {
      const W = window.wakeline;
      W.autosave();
      W.state.money = NaN;
      const R = W.R;
      R._draw = R.draw;
      R.draw = () => {
        throw new Error('test crash');
      };
      W.ui.paused = false;
    });
    await p.waitForSelector('#crash:not([hidden])', { timeout: 60000 }).catch(() => {});
    await p
      .waitForFunction(
        () =>
          !document.querySelector('#crash-copy').disabled ||
          /No copy/.test(document.querySelector('#crash-code').value),
        null,
        { timeout: 60000 },
      )
      .catch(() => {});
    const rescue = await p.evaluate(async () => {
      const W = window.wakeline,
        code = document.querySelector('#crash-code').value;
      let money;
      try {
        money = (await W.readCode(code)).money;
      } catch (e) {
        money = 'refused: ' + e.message;
      }
      return {
        src: document.querySelector('#crash-src').textContent,
        copy: !document.querySelector('#crash-copy').disabled,
        money,
      };
    });
    check(
      rescue.copy && Number.isFinite(rescue.money),
      'the crash screen offers a code the game reads back, with sound cash: ' + JSON.stringify(rescue.money),
    );
    check(
      /cannot be saved/.test(rescue.src) && /last good copy|last autosave/.test(rescue.src),
      'it says the company on screen could not be saved and which copy it offers: ' + rescue.src,
    );
    await p.evaluate(() => {
      const R = window.wakeline.R;
      R.draw = R._draw;
    });
    await ctx.close();

    // ---- storage full: a notice that stays until a save works again
    {
      const ctx3 = await b.newContext({ viewport: { width: 1366, height: 800 } });
      await ctx3.route('**/fonts.googleapis.com/**', r => r.abort());
      await ctx3.addInitScript(() => {
        const orig = Storage.prototype.setItem;
        window.__full = true;
        Storage.prototype.setItem = function (k, v) {
          if (window.__full && String(v).length > 1000) throw new DOMException('full', 'QuotaExceededError');
          return orig.call(this, k, v);
        };
      });
      const q = await ctx3.newPage(),
        e3 = [];
      watchErrors(q, e3);
      await q.goto(GAME_URL);
      await q.waitForFunction(() => window.wakeline && window.wakeline.state);
      await q.evaluate(() => {
        document.querySelector('#modal').hidden = true;
        window.wakeline.ui.modal = null;
        window.wakeline.autosave();
      });
      await q.waitForTimeout(10000); // longer than any notification lasts
      const st = await q.evaluate(() => ({
        note: !!document.getElementById('storenote'),
        text: (document.getElementById('storenote') || {}).innerText || '',
      }));
      check(
        st.note && /storage in this browser is full/.test(st.text),
        'with storage full, a notice says nothing is being saved and is still there after ten seconds',
      );
      await q.evaluate(() => {
        window.__full = false;
      });
      await q.click('#storetry');
      await q.waitForTimeout(300);
      check(
        await q.evaluate(() => !document.getElementById('storenote')),
        'once storage works again, Try saving again saves and the notice goes',
      );
      check(e3.length === 0, 'no page errors with storage full: ' + e3.join(' / '));
      await ctx3.close();
    }

    // ---- no WebGL2: only the explanation is left, and nothing the player can press throws
    const ctx2 = await b.newContext({ viewport: { width: 1366, height: 800 } });
    await ctx2.route('**/fonts.googleapis.com/**', r => r.abort());
    await ctx2.addInitScript(() => {
      const g = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (t, ...a) {
        return /webgl/i.test(t) ? null : g.call(this, t, ...a);
      };
    });
    const q = await ctx2.newPage(),
      errs2 = [];
    watchErrors(q, errs2);
    await q.goto(GAME_URL);
    await q.waitForTimeout(600);
    const fb = await q.evaluate(() => ({
      fatal: !document.querySelector('#fatal').hidden && document.querySelector('#fatal').innerText,
      role: document.querySelector('#fatal').getAttribute('role'),
      focused: document.activeElement && document.activeElement.id,
      shown: [...document.querySelectorAll('button, select, input, textarea, a[href]')]
        .filter(e => e.getClientRects().length && !e.closest('[inert]'))
        .map(e => e.id || e.textContent.trim()),
    }));
    check(
      /needs WebGL2/.test(fb.fatal) && fb.role === 'alert' && fb.focused === 'fatal',
      'the WebGL2 message is shown, announced and focused',
    );
    check(fb.shown.length === 0, 'no game control can be seen or reached: ' + JSON.stringify(fb.shown));
    await q.mouse.click(683, 30);
    await q.mouse.click(683, 400);
    for (const k of ['Tab', 'Space', 'Enter', 'w', 'b', 'Escape', 'F3', '1']) await q.keyboard.press(k);
    await q.waitForTimeout(300);
    check(errs2.length === 0, 'clicks and keys on the fallback page raise no errors: ' + errs2.join(' / '));
    await ctx2.close();
    finish(errs.filter(e => !/test crash/.test(e)));
    await b.close();
  },
);

await section(
  'Keeping what the player does: a change made while paused (a loan) survives a reload straight after it, a change is saved soon after even with no reload, the Company panel says when the last save was, and a tab that has lost the save slot still does not write. Also: holding Space pauses once, and a save file download says it was requested.',
  async () => {
    // Keeping what the player does: a change made while paused (a loan) survives a reload straight after it, a change is
    // saved soon after even with no reload, the Company panel says when the last save was, and a tab that has lost the
    // save slot still does not write. Also: holding Space pauses once, and a save file download says it was requested.

    const b = await launch(),
      errs = [];
    const frames = (p, n) => settled(p, n);
    const ctx = await b.newContext({ viewport: { width: 1366, height: 820 } });
    await ctx.route('**/fonts.googleapis.com/**', r => r.abort());
    const p = await ctx.newPage();
    watchErrors(p, errs);
    await p.goto(GAME_URL);
    await ready(p, errs);
    await p.evaluate(() => {
      const W = window.wakeline;
      W.start(W.Sim.create(11));
      document.querySelector('#modal').hidden = true;
      W.ui.modal = null;
      W.ui.paused = true;
      W.autosave();
    });

    // ---- a loan taken while paused, then an immediate reload
    await p.evaluate(() => window.wakeline.openPanel('finance'));
    await frames(p, 2);
    await p.click('#borrow');
    const took = await p.evaluate(() => ({ loan: window.wakeline.state.loan, money: window.wakeline.state.money }));
    await p.reload();
    await ready(p, errs);
    const back = await p.evaluate(() => ({
      loan: window.wakeline.state.loan,
      money: window.wakeline.state.money,
      month: window.wakeline.state.month,
    }));
    check(
      took.loan === 25000 && back.loan === 25000 && back.money === took.money,
      `a loan taken while paused survives an immediate reload (loan ${took.loan} → ${back.loan}, cash ${took.money} → ${back.money})`,
    );

    // ---- a change is saved a moment later, without leaving the page; the Company panel says when
    await p.evaluate(() => {
      const W = window.wakeline;
      document.querySelector('#modal').hidden = true;
      W.ui.modal = null;
      W.ui.paused = true;
      W.openPanel('finance');
    });
    await frames(p, 2);
    await p.click('#repay');
    const soon = await p.evaluate(async () => {
      const t0 = Date.now();
      let saved = null;
      while (Date.now() - t0 < 60000) {
        const raw = localStorage.getItem('wakeline-save-v2');
        saved = raw ? window.wakeline.Sim.deserialize(raw) : null;
        if (saved && saved.loan === 0) break;
        await new Promise(r => setTimeout(r, 200));
      }
      window.wakeline.openPanel('menu');
      return {
        loan: saved && saved.loan,
        after: Date.now() - t0,
        text: (document.querySelector('#savedat') || {}).textContent || '',
      };
    });
    check(
      soon.loan === 0 && soon.after < 60000 && /Last saved in this browser at/.test(soon.text),
      `a repayment is saved within ${Math.round(soon.after / 100) / 10} s with no reload, and the Company panel says when (${soon.text})`,
    );

    // ---- a tab that has lost the slot still writes nothing
    const lost = await p.evaluate(async () => {
      const W = window.wakeline;
      localStorage.setItem('wakeline-save-owner', JSON.stringify({ tab: 'another-tab', company: 'X', at: Date.now() }));
      const before = localStorage.getItem('wakeline-save-v2');
      W.openPanel('finance');
      await new Promise(r => setTimeout(r, 50));
      document.querySelector('#borrow').click();
      document.dispatchEvent(new Event('visibilitychange'));
      await new Promise(r => setTimeout(r, 2500));
      return localStorage.getItem('wakeline-save-v2') === before;
    });
    check(lost, 'a tab that another tab has taken the save slot from writes nothing, even on a change or when hidden');

    // ---- holding Space: one toggle, however many repeats
    const space = await p.evaluate(async () => {
      const W = window.wakeline;
      document.querySelectorAll('#slotnote').forEach(n => n.remove());
      document.activeElement.blur();
      W.ui.paused = false;
      const seen = [];
      for (let k = 0; k < 4; k++) {
        document.body.dispatchEvent(
          new KeyboardEvent('keydown', { key: ' ', code: 'Space', repeat: k > 0, bubbles: true, cancelable: true }),
        );
        seen.push(W.ui.paused);
      }
      document.body.dispatchEvent(new KeyboardEvent('keyup', { key: ' ', code: 'Space', bubbles: true }));
      document.body.dispatchEvent(
        new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true, cancelable: true }),
      );
      seen.push(W.ui.paused);
      return seen;
    });
    check(
      space.join() === 'true,true,true,true,false',
      'a held Space pauses once and stays paused through its repeats; a second press resumes: ' + space.join(),
    );

    // ---- the download says it was requested, not done
    const dl = await p.evaluate(async () => {
      const W = window.wakeline;
      W.openPanel('menu');
      document.querySelector('#dl').click();
      const t0 = Date.now(),
        all = () => [...document.querySelectorAll('#toasts .toast')].map(t => t.textContent).join(' | ');
      while (Date.now() - t0 < 60000 && !/Download requested|downloaded/.test(all()))
        await new Promise(r => setTimeout(r, 100));
      return all();
    });
    check(
      /Download requested/.test(dl) && !/Save file downloaded/.test(dl),
      'downloading a save file says the download was requested: ' + dl.slice(0, 120),
    );

    await ctx.close();
    finish(errs);
    await b.close();
  },
);

await section(
  'A route finished with Enter while paused is saved; replacing a company asks first, keeps a copy and restores it; an error inside the simulation stops the game at once; the shipping empire dialog dates the win as the news does',
  async () => {
    const b = await launch();
    const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
    const p = await ctx.newPage();
    const errs = watchErrors(p);
    await p.goto(GAME_URL);
    await ready(p, errs);
    await p.evaluate(() => {
      const W = window.wakeline;
      W.ui.modal = null;
      document.querySelector('#modal').hidden = true;
    });

    // 1) paused, two terminals and a shipyard saved, then the route drafted and finished with Enter: no click marks it
    const setup = await p.evaluate(async () => {
      const W = window.wakeline,
        S = W.Sim,
        s = W.state,
        g = s.suggest;
      W.ui.paused = true;
      const A = S.build(s, 'paxterm', g.ax, g.ay).term,
        B = S.build(s, 'paxterm', g.bx, g.by).term;
      S.build(s, 'depot', g.yx, g.yy);
      W.autosave();
      W.ui.dirty = false;
      W.setTool({ kind: 'route', arg: g.ship });
      W.ui.route.stops = [A.id, B.id];
      document.activeElement && document.activeElement.blur && document.activeElement.blur();
      return { routes: s.routes.length, name: s.companyName };
    });
    await p.keyboard.press('Enter');
    const afterEnter = await p.evaluate(() => ({
      routes: window.wakeline.state.routes.length,
      ships: window.wakeline.state.ships.length,
      dirty: window.wakeline.ui.dirty,
    }));
    check(
      setup.routes === 0 && afterEnter.routes === 1 && afterEnter.ships === 1 && afterEnter.dirty,
      `a route finished with Enter while paused marks the company changed (routes ${afterEnter.routes}, ships ${afterEnter.ships}, changed ${afterEnter.dirty})`,
    );
    await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); // as when the tab is hidden: pending changes are written
    await p.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await p.reload();
    await ready(p, errs);
    const reloaded = await p.evaluate(() => ({
      routes: window.wakeline.state.routes.length,
      ships: window.wakeline.state.ships.length,
    }));
    check(
      reloaded.routes === 1 && reloaded.ships === 1,
      `after hiding the page and reloading, the route and its ship are there (routes ${reloaded.routes}, ships ${reloaded.ships})`,
    );
    await p.evaluate(() => {
      const W = window.wakeline;
      W.ui.modal = null;
      document.querySelector('#modal').hidden = true;
    });

    // 2) New sea over a company in play asks first; Keep playing changes nothing; Replace keeps a copy; Restore swaps back
    const name0 = await p.evaluate(() => {
      const W = window.wakeline;
      W.state.companyName = 'Kept Line';
      W.openPanel('menu');
      return W.state.companyName;
    });
    await p.fill('#seed', '77');
    await p.click('#nw');
    const asked = await p.evaluate(() => ({
      modal: window.wakeline.ui.modal,
      text: document.querySelector('#modal').innerText,
    }));
    check(
      asked.modal === 'replace' && /Put Kept Line away\?/.test(asked.text) && /Your companies/.test(asked.text),
      'starting a new company over one in play asks first, and says a copy is kept',
    );
    await p.click('#modal #rk');
    check(
      await p.evaluate(() => window.wakeline.state.companyName === 'Kept Line' && window.wakeline.ui.modal === null),
      'Keep playing leaves the company as it was',
    );
    await p.evaluate(() => window.wakeline.openPanel('menu'));
    await p.fill('#seed', '77');
    await p.click('#nw');
    await replaceIfAsked(p);
    await p
      .waitForFunction(() => window.wakeline.state.companyName !== 'Kept Line', null, { timeout: 60000 })
      .catch(() => {});
    const replaced = await p.evaluate(() => {
      const v = (JSON.parse(localStorage.getItem('wakeline-prev') || 'null') || [])[0];
      return {
        name: window.wakeline.state.companyName,
        seed: window.wakeline.state.seed,
        prev: v && v.name,
        code: v && v.code.slice(0, 3),
      };
    });
    check(
      replaced.seed === 77 && replaced.prev === name0 && replaced.code === 'W1:',
      `Replace starts the new company and keeps the old one as a packed save code (${JSON.stringify(replaced)})`,
    );
    await p.evaluate(() => {
      const W = window.wakeline;
      W.ui.modal = null;
      document.querySelector('#modal').hidden = true;
      W.openPanel('menu');
    });
    check(
      (await p.locator('#panel [data-play]').count()) === 1 && /Kept Line/.test(await p.textContent('#panel')),
      'the Company menu lists it, ready to play',
    );
    await p.reload();
    await ready(p, errs);
    // the company that replaced it is played a little (named, a terminal built), so the restore has one to keep in its place
    await p.evaluate(() => {
      const W = window.wakeline,
        s = W.state,
        g = s.suggest;
      W.ui.modal = null;
      document.querySelector('#modal').hidden = true;
      s.companyName = 'New Line';
      W.Sim.build(s, 'paxterm', g.ax, g.ay);
      W.openPanel('menu');
    });
    await p.click('[data-play="0"]');
    await p
      .waitForFunction(() => window.wakeline.state.companyName === 'Kept Line', null, { timeout: 60000 })
      .catch(() => {});
    const restored = await p.evaluate(() => ({
      name: window.wakeline.state.companyName,
      routes: window.wakeline.state.routes.length,
      prev: ((JSON.parse(localStorage.getItem('wakeline-prev') || 'null') || [])[0] || {}).name,
    }));
    check(
      restored.name === 'Kept Line' && restored.routes === 1 && restored.prev === 'New Line',
      `after a reload, Restore brings the old company back with its route, and keeps the one it replaced (${JSON.stringify(restored)})`,
    );
    await p.screenshot({ path: shot('restore-previous.png') });

    // 3) the shipping empire's dialog: dated by the month it was built, with the score then and what retiring now scores
    const won = await p.evaluate(async () => {
      const W = window.wakeline,
        s = W.state,
        S = W.Sim;
      s.month = 150;
      s.day = 150 * S.DPM;
      s.tick = s.day * S.TPD;
      s.delivered = S.WIN_AT + 10;
      s.loan = 0;
      s.won = { month: 149, seen: false, score: 4321 };
      W.ui.modal = null;
      document.querySelector('#modal').hidden = true;
      W.ui.paused = false;
      for (let k = 0; k < 600 && W.ui.modal !== 'won'; k++) await new Promise(r => setTimeout(r, 100));
      return {
        modal: W.ui.modal,
        text: document.querySelector('#modal').innerText,
        then: S.dateStr({ month: 149 }),
        now: S.dateStr(s),
      };
    });
    check(
      won.modal === 'won' &&
        won.text.includes(won.then) &&
        !won.text.includes(won.now) &&
        /score of 4,321/.test(won.text) &&
        /Retiring now scores/.test(won.text),
      `the win dialog says ${won.then}, as the news and Goals do, with the score then and what retiring now scores`,
    );
    await ctx.close();
    finish(errs);

    // 4) an error inside the simulation at a month's end: the crash screen at once, not three frames later (or never)
    {
      const c2 = await b.newContext({ viewport: { width: 1280, height: 800 } }),
        q = await c2.newPage(),
        qe = [];
      q.on('pageerror', e => qe.push(e.message));
      await q.goto(GAME_URL);
      await ready(q, qe);
      const r = await q.evaluate(async () => {
        const W = window.wakeline;
        W.ui.modal = null;
        document.querySelector('#modal').hidden = true;
        const real = W.Sim.tick;
        let n = 0;
        W.Sim.tick = st => {
          if (++n === 1) throw new Error('a month-end failure');
          return real(st);
        }; // once, as a once-a-month error would
        W.ui.paused = false;
        W.ui.speed = 1;
        for (let k = 0; k < 600 && !document.querySelector('.cbox'); k++) await new Promise(r => setTimeout(r, 100));
        const box = document.querySelector('.cbox');
        W.Sim.tick = real;
        return {
          crash: !!box && !box.closest('[hidden]'),
          paused: W.ui.paused,
          text: box ? box.innerText.slice(0, 160) : '',
        };
      });
      check(
        r.crash && r.paused,
        `one error inside the simulation stops the game behind the crash screen at once (${r.text.replace(/\n+/g, ' | ').slice(0, 100)})`,
      );
      await c2.close();
    }
    await b.close();
  },
);

await section(
  'Copies kept and swapped safely: a replace waits for a checked copy and stops when none can be kept; a restore writes both slots or neither; a borrowed loan counts as play; nothing is saved behind the crash screen; the save time belongs to the company on screen',
  async () => {
    const b = await launch();
    const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
    await ctx.addInitScript(() => {
      // storage that refuses chosen keys on demand, as a full or blocked store would
      window.__fail = new Set();
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, v) {
        if (window.__fail.has(k)) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
        return set.call(this, k, v);
      };
    });
    const p = await ctx.newPage();
    const errs = watchErrors(p);
    await p.goto(GAME_URL);
    await ready(p, errs);
    const hide = () =>
      p.evaluate(() => {
        const W = window.wakeline;
        W.ui.modal = null;
        document.querySelector('#modal').hidden = true;
      });
    const slots = () =>
      p.evaluate(() => {
        const m = JSON.parse(localStorage.getItem('wakeline-save-v2') || 'null');
        const v = (JSON.parse(localStorage.getItem('wakeline-prev') || 'null') || [])[0];
        return {
          main: m && m.companyName,
          mainSeed: m && m.seed,
          prev: v && v.name,
          screen: window.wakeline.state.companyName,
        };
      });
    await hide();
    // a company played only by borrowing, in its first month, is still asked about
    await p.evaluate(() => {
      const W = window.wakeline,
        s = W.state;
      W.Sim.borrow(s, 25000);
      s.companyName = 'Loan Line';
      W.autosave();
      W.openPanel('menu');
    });
    await p.fill('#seed', '31');
    await p.click('#nw');
    check(
      await p.evaluate(() => window.wakeline.ui.modal === 'replace'),
      'a company that has only borrowed, in its first month, is asked about before it is replaced',
    );
    // the copy cannot be stored: nothing changes, and replacing without one is offered
    await p.evaluate(() => window.__fail.add('wakeline-prev'));
    await p.evaluate(() => document.querySelector('#modal #ry').click());
    await p.waitForFunction(() => !window.wakeline.ui.busy && !!document.querySelector('#modal #rn'), null, {
      timeout: 60000,
    });
    const stuck = await p.evaluate(() => ({
      screen: window.wakeline.state.companyName,
      text: document.querySelector('#rmsg').textContent,
    }));
    check(
      stuck.screen === 'Loan Line' && /could be kept/.test(stuck.text) && /nothing has changed/.test(stuck.text),
      `when no copy can be kept the company stays and the dialog says so: "${stuck.text.slice(0, 110)}"`,
    );
    await p.click('#modal #rk');
    check((await slots()).screen === 'Loan Line', 'Keep playing then leaves it as it was');
    // storage works again: the copy is kept and checked before the new company starts
    await p.evaluate(() => window.__fail.clear());
    await p.evaluate(() => window.wakeline.openPanel('menu'));
    await p.fill('#seed', '31');
    await p.click('#nw');
    await replaceIfAsked(p);
    const after = await slots();
    check(
      after.prev === 'Loan Line' && after.screen !== 'Loan Line',
      `with room, the copy is kept and the new company starts (${JSON.stringify(after)})`,
    );
    // a restore whose main write fails leaves both slots and the screen as they were
    await hide();
    await p.evaluate(() => {
      const W = window.wakeline,
        s = W.state,
        g = s.suggest;
      s.companyName = 'Second Line';
      W.Sim.build(s, 'paxterm', g.ax, g.ay);
      W.autosave();
    });
    // Dispatch Escape in the same task as confirmation. The asynchronous copy must
    // never replace the old backup if the dialog was dismissed before it finished.
    await p.evaluate(() => window.wakeline.openPanel('menu'));
    await p.fill('#seed', '37');
    await p.click('#nw');
    const cancelled = await p.evaluate(async () => {
      const W = window.wakeline;
      const old = W.state,
        previous = localStorage.getItem('wakeline-prev');
      const attempt = document.querySelector('#modal #ry').onclick();
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      await attempt;
      return !W.ui.busy && !W.ui.modal && W.state === old && previous === localStorage.getItem('wakeline-prev');
    });
    check(cancelled, 'Escape during compression leaves both the screen and backup alone');
    const before = await slots();
    await p.evaluate(() => {
      for (const k of Object.keys(localStorage))
        if (/^wakeline-save/.test(k) && k !== 'wakeline-save-owner') window.__fail.add(k);
      window.wakeline.openPanel('menu');
    });
    await p.click('[data-play="0"]');
    await p.waitForFunction(() => !window.wakeline.ui.busy, null, { timeout: 60000 });
    await p.evaluate(() => window.__fail.clear());
    const failMain = await slots();
    check(
      failMain.screen === 'Second Line' && failMain.main === before.main && failMain.prev === 'Loan Line',
      `a restore whose main write fails changes nothing: screen ${failMain.screen}, main ${failMain.main}, kept ${failMain.prev}`,
    );
    // a restore whose second write fails puts the first back
    await p.evaluate(() => {
      window.__fail.add('wakeline-prev');
      window.wakeline.openPanel('menu');
    });
    await p.click('[data-play="0"]');
    await p.waitForFunction(() => !window.wakeline.ui.busy, null, { timeout: 60000 });
    await p.evaluate(() => window.__fail.clear());
    const failPrev = await slots();
    check(
      failPrev.screen === 'Second Line' && failPrev.main === before.main && failPrev.prev === 'Loan Line',
      `a restore whose second write fails puts the first back: screen ${failPrev.screen}, main ${failPrev.main}, kept ${failPrev.prev}`,
    );
    // a company the reader would refuse is never kept as the way back: the restore stops before writing anything
    await p.evaluate(() => {
      const W = window.wakeline;
      W.__dry = W.Sim.dryRun;
      let n = 0;
      W.Sim.dryRun = j => {
        if (++n === 2) {
          const e = new Error('This save is damaged (forced for the test) and was not loaded.');
          e.damaged = true;
          throw e;
        }
        return W.__dry(j);
      };
      W.openPanel('menu');
    });
    await p.click('[data-play="0"]');
    await p.waitForFunction(() => !window.wakeline.ui.busy, null, { timeout: 60000 });
    await p.evaluate(() => {
      window.wakeline.Sim.dryRun = window.wakeline.__dry;
    });
    const unreadable = await slots();
    check(
      unreadable.screen === 'Second Line' && unreadable.prev === 'Loan Line',
      `when the company on screen could not be opened again from its copy, the restore stops and both stay (${JSON.stringify(unreadable)})`,
    );
    // and with everything working, the two swap and both copies open
    await p.evaluate(() => window.wakeline.openPanel('menu'));
    await p.click('[data-play="0"]');
    await p
      .waitForFunction(() => !window.wakeline.ui.busy && window.wakeline.state.companyName === 'Loan Line', null, {
        timeout: 60000,
      })
      .catch(() => {});
    const swapped = await slots();
    const backOpens = await p.evaluate(async () => {
      const v = JSON.parse(localStorage.getItem('wakeline-prev'))[0];
      try {
        return (await window.wakeline.readCode(v.code)).companyName;
      } catch (e) {
        return 'refused: ' + e.message;
      }
    });
    check(
      swapped.screen === 'Loan Line' &&
        swapped.main === 'Loan Line' &&
        swapped.prev === 'Second Line' &&
        backOpens === 'Second Line',
      `a restore swaps the two, and the copy left behind opens (${JSON.stringify(swapped)}, the copy opens as ${backOpens})`,
    );
    // a new company whose first save fails does not show the last company's save time
    await hide();
    await p.evaluate(() => {
      const W = window.wakeline;
      W.autosave();
      W.openPanel('menu');
    });
    const t0 = await p.textContent('#savedat');
    await p.evaluate(() => {
      for (const k of Object.keys(localStorage))
        if (/^wakeline-save/.test(k) && k !== 'wakeline-save-owner') window.__fail.add(k);
      const W = window.wakeline;
      W.start(W.Sim.create(44));
      W.openPanel('menu');
    });
    const t1 = await p.textContent('#savedat');
    await p.evaluate(() => window.__fail.clear());
    check(
      /Last saved/.test(t0) && /Not saved in this browser yet/.test(t1),
      `the save time is the company's own: before "${t0}", after a new company's first save failed "${t1}"`,
    );
    // behind the crash screen nothing is written, and playing on keeps saving off until the player saves
    await hide();
    const crashed = await p.evaluate(async () => {
      const W = window.wakeline,
        s = W.state;
      W.autosave();
      const key = Object.keys(localStorage).find(k => /^wakeline-save/.test(k) && k !== 'wakeline-save-owner'),
        before = localStorage.getItem(key);
      const real = W.Sim.tick;
      let n = 0;
      W.Sim.tick = st => {
        if (++n === 1) {
          // the change comes with the failure: made any sooner, the autosave would rightly keep it before the crash
          s.money -= 12345;
          W.ui.dirty = true;
          throw new Error('a failure for the test');
        }
        return real(st);
      };
      W.ui.paused = false;
      for (let k = 0; k < 600 && !document.querySelector('.cbox'); k++) await new Promise(r => setTimeout(r, 100));
      W.Sim.tick = real;
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('pagehide'));
      const during = localStorage.getItem(key) === before;
      document.querySelector('#crash-go').click();
      await new Promise(r => setTimeout(r, 200));
      const okAfter = W.autosave() === false && localStorage.getItem(key) === before,
        note = !!document.getElementById('recnote');
      document.querySelector('#recsave').click();
      return { during, okAfter, note, saved: localStorage.getItem(key) !== before };
    });
    check(
      crashed.during && crashed.okAfter && crashed.note && crashed.saved,
      `nothing is saved behind the crash screen or after playing on until the player chooses to (${JSON.stringify(crashed)})`,
    );
    await ctx.close();
    finish(errs.filter(e => !/quota|QuotaExceeded|a failure for the test|forced for the test/i.test(e)));
    await b.close();
  },
);
