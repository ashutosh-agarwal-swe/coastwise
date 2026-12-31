// Touch screens and small windows: gestures, confirm before spending, phones and tablets either way up, the first build at seven screen sizes.
// A section that throws is reported as a failure, its browsers are closed, and
// the next one still runs.
import { GAME_URL, check, finish, launch, ready, section, shot, watchErrors, settled } from './lib/browser.mjs';

await section(
  "An autosave from a newer version, the help dialog, touch gestures that start as a tap, notifications over the map, hiding the First steps card, and the card's place on phones held either way.",
  async () => {
    // an autosave from a newer version, the help dialog, touch
    // gestures that start as a tap, notifications over the map, hiding the First steps card, and the card's place on
    // phones held either way.

    const b = await launch();
    const frames = (p, n = 2) => settled(p, n);
    const SAVE_KEY = 'wakeline-save-v2';
    const overlap = (a, c) => a && c && a.left < c.right && c.left < a.right && a.top < c.bottom && c.top < a.bottom;
    const errs = [];

    // 1. an autosave written by a newer version is kept, and nothing is written over it until the player chooses
    {
      const ctx = await b.newContext({ viewport: { width: 1366, height: 800 } }),
        p = await ctx.newPage();
      watchErrors(p, errs);
      await p.route('**/fonts.googleapis.com/**', r => r.abort());
      await p.goto(GAME_URL);
      await p.waitForTimeout(500);
      const newer = JSON.stringify({ game: 'wakeline', version: 99, N: 160, money: 123456, note: 'from the future' });
      await p.evaluate(
        ([k, v]) => {
          localStorage.clear();
          localStorage.setItem(k, v);
        },
        [SAVE_KEY, newer],
      );
      await p.reload();
      await p.waitForTimeout(1200);
      await p.evaluate(() => window.wakeline.autosave());
      const after = await p.evaluate(
        k => ({
          slot: localStorage.getItem(k),
          kept: localStorage.getItem('wakeline-save-unreadable'),
          modal: window.wakeline.ui.modal,
          text: document.querySelector('#modal').innerText,
        }),
        SAVE_KEY,
      );
      check(
        after.slot === newer &&
          after.kept === newer &&
          after.modal === 'unreadable' &&
          /newer version/.test(after.text),
        `an autosave from a newer version is left in place, copied aside, and explained (dialog: ${after.modal})`,
      );
      // 10. neither Escape nor a click on the shade closes it: there is no way into a company that would not be saved
      await p.keyboard.press('Escape');
      await p.mouse.click(8, 8);
      await frames(p, 2);
      const still = await p.evaluate(() => ({
        modal: window.wakeline.ui.modal,
        shown: !document.querySelector('#modal').hidden,
      }));
      check(
        still.modal === 'unreadable' && still.shown,
        'Escape and a click on the shade leave the recovery dialog open',
      );
      // and the keyboard cannot reach the page behind it: focus starts in the dialog and Tab goes round its buttons
      const keys = await p.evaluate(() => ({
        inert: document.querySelector('#top').inert && document.querySelector('#dock').inert,
        focus: !!document.activeElement.closest('#modal'),
      }));
      const inside = [];
      for (let k = 0; k < 8; k++) {
        await p.keyboard.press(k % 3 === 2 ? 'Shift+Tab' : 'Tab');
        inside.push(await p.evaluate(() => !!document.activeElement.closest('#modal')));
      }
      const at = await p.evaluate(() => {
        const r = document.querySelector('#top [data-panel="menu"]').getBoundingClientRect();
        document.querySelector('#top [data-panel="menu"]').focus();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2, behind: !document.activeElement.closest('#modal') };
      });
      await p.mouse.click(at.x, at.y);
      await frames(p, 2);
      const kb = await p.evaluate(
        behind => ({ behind, panel: window.wakeline.ui.panel, modal: window.wakeline.ui.modal }),
        at.behind,
      );
      check(
        keys.inert && keys.focus && inside.every(Boolean) && !kb.behind && !kb.panel && kb.modal === 'unreadable',
        `the keyboard stays in the recovery dialog (behind it inert: ${keys.inert}; focus inside after Tab/Shift+Tab: ${inside.filter(Boolean).length} of ${inside.length}; Company focusable: ${kb.behind}; opened: ${!!kb.panel}; dialog: ${kb.modal})`,
      );
      await p.click('#uk-new');
      await p.waitForTimeout(300);
      const started = await p.evaluate(
        k => ({
          slot: localStorage.getItem(k),
          kept: localStorage.getItem('wakeline-save-unreadable'),
          modal: window.wakeline.ui.modal,
        }),
        SAVE_KEY,
      );
      check(
        started.slot !== newer && started.kept === newer && started.modal === 'welcome',
        'starting a new company then autosaves it, and the copy stays',
      );
      await ctx.close();
    }

    // 12. with all nine recovery slots holding other saves, none is replaced, and the dialog asks for a download first
    {
      const ctx = await b.newContext({ viewport: { width: 1366, height: 800 } }),
        p = await ctx.newPage();
      watchErrors(p, errs);
      await p.route('**/fonts.googleapis.com/**', r => r.abort());
      await p.goto(GAME_URL);
      await p.waitForTimeout(500);
      const slots = ['wakeline-save-unreadable', ...[2, 3, 4, 5, 6, 7, 8, 9].map(n => 'wakeline-save-unreadable-' + n)];
      await p.evaluate(
        ([k, slots]) => {
          localStorage.clear();
          slots.forEach((x, i) => localStorage.setItem(x, 'Damaged save ' + (i + 1)));
          localStorage.setItem(k, 'Another damaged save');
        },
        [SAVE_KEY, slots],
      );
      await p.reload();
      await p.waitForTimeout(1000);
      const r = await p.evaluate(
        ([k, slots]) => ({
          slots: slots.map(x => localStorage.getItem(x)),
          main: localStorage.getItem(k),
          primary: (document.querySelector('#modal .primary') || {}).id,
        }),
        [SAVE_KEY, slots],
      );
      check(
        r.slots.every((v, i) => v === 'Damaged save ' + (i + 1)) &&
          r.main === 'Another damaged save' &&
          r.primary === 'uk-dl',
        `with nine other recovery copies stored, none is overwritten (slot 9: ${r.slots[8]}) and the dialog leads with the download`,
      );
      // 13. a download that may have been cancelled changes nothing: replacing the only copy needs the player's say-so
      const before = await p.evaluate(() => ({
        disabled: document.querySelector('#uk-new').disabled,
        label: document.querySelector('#uk-new').textContent,
      }));
      const dl = p.waitForEvent('download', { timeout: 60000 }).catch(() => null);
      await p.click('#uk-dl');
      const d = await dl;
      if (d) await d.cancel().catch(() => {});
      const said = await p
        .waitForFunction(() => {
          const t = [...document.querySelectorAll('.toast')].map(t => t.textContent).join(' | ');
          return /requested/.test(t) && t;
        })
        .then(
          h => h.jsonValue(), // read at once: it is gone in a few seconds
          () => '',
        );
      await frames(p, 2);
      const afterDl = await p.evaluate(() => ({
        disabled: document.querySelector('#uk-new').disabled,
        label: document.querySelector('#uk-new').textContent,
      }));
      afterDl.toast = said;
      await p.click('#uk-new', { force: true });
      await frames(p, 2);
      const stillHere = await p.evaluate(
        k => ({ modal: window.wakeline.ui.modal, main: localStorage.getItem(k) }),
        SAVE_KEY,
      );
      check(
        before.disabled &&
          afterDl.disabled &&
          /replace/.test(afterDl.label) &&
          !/downloaded\./.test(afterDl.toast) &&
          /requested/.test(afterDl.toast) &&
          stillHere.modal === 'unreadable' &&
          stillHere.main === 'Another damaged save',
        `with no copy in this browser, a download request does not unlock replacing the save (button: "${afterDl.label}", disabled ${afterDl.disabled}; message: ${afterDl.toast})`,
      );
      await p.check('#uk-ok');
      await p.click('#uk-new');
      await p.waitForTimeout(300);
      const replaced = await p.evaluate(
        k => ({ modal: window.wakeline.ui.modal, main: localStorage.getItem(k) }),
        SAVE_KEY,
      );
      check(
        replaced.modal === 'welcome' && replaced.main !== 'Another damaged save',
        'after the player confirms they have the file, a new company can start',
      );
      await ctx.close();
    }

    // 2. help from the Company menu never replaces the company; at start-up a waiting company is not replaced in one click
    {
      const ctx = await b.newContext({ viewport: { width: 1366, height: 800 } }),
        p = await ctx.newPage();
      watchErrors(p, errs);
      await p.route('**/fonts.googleapis.com/**', r => r.abort());
      await p.goto(GAME_URL);
      await p.waitForTimeout(500);
      await p.evaluate(() => {
        localStorage.clear();
      });
      await p.reload();
      await p.waitForTimeout(800);
      const first = await p.evaluate(() => [...document.querySelectorAll('#modal button')].map(x => x.textContent));
      check(
        first.includes('Sandbox instead') && first.includes('Set sail'),
        'the first welcome offers Sandbox instead and Set sail: ' + first.join(', '),
      );
      await p.click('#wc');
      const seed = await p.evaluate(() => {
        const W = window.wakeline;
        W.state.money += 777;
        W.openPanel('menu');
        return W.state.seed;
      });
      await p.click('#help');
      await frames(p, 2);
      const help = await p.evaluate(() => [...document.querySelectorAll('#modal button')].map(x => x.textContent));
      check(
        help.length === 1 && help[0] === 'Back to company',
        'help from the Company menu offers only Back to company: ' + help.join(', '),
      );
      await p.click('#wc');
      const same = await p.evaluate(
        () => window.wakeline.state.money % 1000 === 777 || String(window.wakeline.state.money).endsWith('777'),
      );
      check(same, 'and the company is still the same one after closing it');
      await p.evaluate(() => window.wakeline.autosave());
      await p.reload();
      await p.waitForTimeout(1000);
      const boot = await p.evaluate(() => [...document.querySelectorAll('#modal button')].map(x => x.textContent));
      check(
        boot.includes('Continue your company') && !boot.some(t => /sandbox/i.test(t)),
        'with a saved company waiting, the welcome has no one-click sandbox: ' + boot.join(', '),
      );
      await p.click('#wn');
      await frames(p, 2);
      const menu = await p.evaluate(
        s0 => ({
          panel: window.wakeline.ui.panel,
          same: window.wakeline.state.seed === s0,
          sea: /New sea/.test(document.querySelector('#panel').innerText),
        }),
        seed,
      );
      check(
        menu.panel === 'menu' && menu.same && menu.sea,
        'Start a different company opens New sea and leaves the company alone until a new one is started',
      );
      await ctx.close();
    }

    // 4-7. touch, notifications and hiding the card, on a desktop-sized page
    {
      const p = await b.newPage({ viewport: { width: 1366, height: 800 } });
      watchErrors(p, errs);
      await p.route('**/fonts.googleapis.com/**', r => r.abort());
      await p.goto(GAME_URL);
      await p.waitForTimeout(800);
      await p.evaluate(() => {
        const W = window.wakeline,
          s = W.Sim.create(5);
        W.start(s);
        document.querySelector('#modal').hidden = true;
        W.ui.modal = null;
        document.querySelector('#speed [data-v="p"]').click();
        const g = s.suggest,
          c = W.R.cam;
        c.x = g.ax + 0.5;
        c.z = g.ay + 0.5;
        c.dist = 25;
        W.setTool({ kind: 'build', arg: 'paxterm' });
      });
      await frames(p, 3);
      const site = await p.evaluate(() => {
        const W = window.wakeline,
          g = W.state.suggest,
          v = W.R.project(g.ax + 0.5, W.R.wl || 0, g.ay + 0.5);
        return [v.x, v.y];
      });
      const touch = (type, id, x, y) =>
        p.evaluate(
          ([type, id, x, y]) =>
            document.querySelector('#gl').dispatchEvent(
              new PointerEvent(type, {
                pointerId: id,
                pointerType: 'touch',
                isPrimary: id === 1,
                clientX: x,
                clientY: y,
                button: type === 'pointermove' ? -1 : 0,
                bubbles: true,
                cancelable: true,
              }),
            ),
          [type, id, x, y],
        );
      const count = () =>
        p.evaluate(() => ({
          terms: window.wakeline.state.terms.filter(t => !t.owner && !t.builtin).length,
          money: window.wakeline.state.money,
        }));
      // 4. a finger that slides 12 px, then a second finger: a pinch, which buys nothing
      const before = await count();
      await touch('pointerdown', 1, site[0], site[1]);
      await touch('pointermove', 1, site[0] + 12, site[1]);
      await touch('pointerdown', 2, site[0] + 120, site[1] + 40);
      await touch('pointermove', 2, site[0] + 150, site[1] + 60);
      await touch('pointermove', 1, site[0] + 6, site[1] - 6);
      await touch('pointerup', 2, site[0] + 150, site[1] + 60);
      await touch('pointerup', 1, site[0] + 6, site[1] - 6);
      const pinched = await count();
      check(
        pinched.terms === before.terms && pinched.money === before.money,
        `a pinch that starts with one finger sliding builds nothing (terminals ${before.terms} → ${pinched.terms}, money ${before.money} → ${pinched.money})`,
      );
      await frames(p, 2);
      const site2 = await p.evaluate(() => {
        const W = window.wakeline,
          g = W.state.suggest,
          v = W.R.project(g.ax + 0.5, W.R.wl || 0, g.ay + 0.5);
        return [v.x, v.y];
      });
      await touch('pointerdown', 3, site2[0], site2[1]);
      await touch('pointerup', 3, site2[0], site2[1]);
      const shown = await count(),
        said = await p.evaluate(() => document.querySelector('#status').textContent);
      check(
        shown.terms === before.terms &&
          shown.money === before.money &&
          /tap again to confirm/i.test(said) &&
          /\$15,000|15,000/.test(said),
        'a first tap with a build tool shows the cost and builds nothing: ' + said.split('|')[0].trim(),
      );
      await touch('pointerdown', 4, site2[0], site2[1]);
      await touch('pointerup', 4, site2[0], site2[1]);
      const tapped = await count();
      check(tapped.terms === before.terms + 1, 'a second tap on the same tile builds, on release');
      // 5. an information notification lets a tap through; one that can be clicked to look does not
      const toasts = await p.evaluate(() => {
        const host = document.querySelector('#toasts'),
          info = document.createElement('div'),
          go = document.createElement('div');
        info.className = 'toast info';
        info.textContent = 'Information';
        go.className = 'toast info go';
        go.textContent = 'Click to look';
        host.prepend(go);
        host.prepend(info);
        const r = info.getBoundingClientRect(),
          under = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        const out = {
          info: getComputedStyle(info).pointerEvents,
          go: getComputedStyle(go).pointerEvents,
          under: under && under.id,
        };
        info.remove();
        go.remove();
        return out;
      }, site2);
      check(
        toasts.info === 'none' &&
          toasts.go === 'auto' &&
          toasts.under !== '' &&
          toasts.under !== undefined &&
          toasts.under !== null &&
          toasts.under !== 'toasts',
        `information notifications let taps reach the map (${toasts.info}, under it: #${toasts.under}); "Click to look" ones take them (${toasts.go})`,
      );
      // 7. Hide on the card hides the card only: the steps go on, and the Harbour board can bring it back
      const hidden = await p.evaluate(async () => {
        const W = window.wakeline,
          s = W.state,
          S = W.Sim,
          g = s.suggest;
        W.setTool({ kind: 'inspect' });
        const wait = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
        await wait();
        document.querySelector('#guide [data-hide]').click();
        await wait();
        const m0 = s.money;
        S.build(s, 'paxterm', g.bx, g.by);
        const cost = m0 - s.money;
        for (let k = 0; k < S.TPD * 2; k++) S.tick(s);
        W.refreshTop && W.refreshTop();
        await wait();
        const out = {
          card: !document.querySelector('#guide').hidden,
          done: s.guide.done.slice(),
          paid: s.money - (m0 - cost),
        };
        W.openPanel('board');
        await wait();
        out.board = /First steps/.test(document.querySelector('#panel').innerText);
        const sb = document.querySelector('#showguide');
        out.button = !!sb;
        if (sb) sb.click();
        await wait();
        await wait();
        out.back = !document.querySelector('#guide').hidden;
        W.openPanel(null);
        return out;
      });
      check(
        !hidden.card && hidden.done.includes('pier2') && hidden.paid > 0,
        `with the card hidden the second-terminal step still counts and pays (done: ${hidden.done.join(' ')}; grant ${hidden.paid})`,
      );
      check(
        hidden.board && hidden.button && hidden.back,
        'the Harbour board still lists First steps and can show the card again',
      );
      await p.close();
    }

    // 9. portrait phone: the card sits below the depth legend
    {
      const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }),
        p = await ctx.newPage();
      watchErrors(p, errs);
      await p.route('**/fonts.googleapis.com/**', r => r.abort());
      await p.goto(GAME_URL);
      await p.waitForTimeout(800);
      await p.evaluate(() => {
        const W = window.wakeline,
          s = W.Sim.create(5);
        W.start(s);
        document.querySelector('#modal').hidden = true;
        W.ui.modal = null;
        W.setOverlay('depth');
        W.ui.guideKey = null;
      });
      await frames(p, 4);
      const r = await p.evaluate(() => ({
        legend: document.querySelector('#legend').hidden
          ? null
          : document.querySelector('#legend').getBoundingClientRect().toJSON(),
        guide: document.querySelector('#guide').hidden
          ? null
          : document.querySelector('#guide').getBoundingClientRect().toJSON(),
      }));
      await p.screenshot({ path: shot('b10-portrait-legend.png') });
      check(
        r.legend && r.guide && !overlap(r.legend, r.guide),
        `on a portrait phone the First steps card is below the depth legend (legend ${Math.round(r.legend && r.legend.bottom)}, card from ${Math.round(r.guide && r.guide.top)})`,
      );
      await ctx.close();
    }

    // 11. with a tool tray open on a phone, the bottom of a panel is still above the dock, where taps reach it
    for (const [w, h] of [
      [390, 844],
      [844, 390],
    ]) {
      const ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true }),
        p = await ctx.newPage();
      watchErrors(p, errs);
      await p.route('**/fonts.googleapis.com/**', r => r.abort());
      await p.goto(GAME_URL);
      await p.waitForTimeout(800);
      await p.evaluate(() => {
        const W = window.wakeline,
          s = W.Sim.create(5);
        W.start(s);
        document.querySelector('#modal').hidden = true;
        W.ui.modal = null;
      });
      await frames(p, 2);
      for (const cat of ['build', 'route']) {
        await p.evaluate(cat => {
          const W = window.wakeline;
          W.ui.cat = cat;
          W.renderToolbar();
          W.openPanel('menu');
        }, cat);
        await frames(p, 3);
        const r = await p.evaluate(() => {
          const pn = document.querySelector('#panel');
          pn.scrollTop = pn.scrollHeight;
          const h = document.querySelector('#help');
          h.scrollIntoView({ block: 'nearest' });
          const b = h.getBoundingClientRect(),
            d = document.querySelector('#dock').getBoundingClientRect();
          let hits = 0,
            all = 0;
          for (let x = b.left + 2; x < b.right - 2; x += 8)
            for (let y = b.top + 2; y < b.bottom - 2; y += 6) {
              all++;
              const e = document.elementFromPoint(x, y);
              if (e && e.closest('#help')) hits++;
            }
          return {
            hits,
            all,
            bottom: Math.round(b.bottom),
            dock: Math.round(d.top),
            panel: Math.round(pn.getBoundingClientRect().height),
          };
        });
        await p.screenshot({ path: shot(`b10-panel-${w}x${h}-${cat}.png`) });
        check(
          r.hits === r.all && r.all > 0,
          `at ${w} × ${h} with the ${cat} tray open, the Company panel's last button takes taps (${r.hits} of ${r.all} points; button ends ${r.bottom}, dock starts ${r.dock}, panel ${r.panel} px tall)`,
        );
      }
      await ctx.close();
    }

    // 14. on short landscape phones a route being drawn keeps its tray out of a panel's way, and gets it back after
    for (const [w, h] of [
      [667, 375],
      [740, 360],
      [640, 320],
    ]) {
      const ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true }),
        p = await ctx.newPage();
      watchErrors(p, errs);
      await p.route('**/fonts.googleapis.com/**', r => r.abort());
      await p.goto(GAME_URL);
      await p.waitForTimeout(800);
      await p.evaluate(() => {
        const W = window.wakeline,
          s = W.Sim.create(5);
        W.start(s);
        document.querySelector('#modal').hidden = true;
        W.ui.modal = null;
        const g = s.suggest,
          a = W.Sim.build(s, 'paxterm', g.ax, g.ay).term;
        W.setTool({ kind: 'route', arg: g.ship });
        W.ui.route.stops = [a.id];
        W.ui.cat = 'route';
        W.renderToolbar();
        W.openPanel('menu');
      });
      await frames(p, 3);
      const r = await p.evaluate(() => {
        const pn = document.querySelector('#panel'),
          h = document.querySelector('#help');
        h.scrollIntoView({ block: 'center' });
        const b = h.getBoundingClientRect();
        let hits = 0,
          all = 0;
        for (let x = b.left + 2; x < b.right - 2; x += 8)
          for (let y = b.top + 2; y < b.bottom - 2; y += 6) {
            all++;
            const e = document.elementFromPoint(x, y);
            if (e && e.closest('#help')) hits++;
          }
        return { hits, all, panel: Math.round(pn.getBoundingClientRect().height) };
      });
      await p.screenshot({ path: shot(`b10-route-${w}x${h}.png`) });
      const back = await p.evaluate(() => {
        const W = window.wakeline;
        W.openPanel(null);
        return {
          cat: W.ui.cat,
          stops: W.ui.route && W.ui.route.stops.length,
          tool: W.ui.tool.kind,
          fin: !!document.querySelector('#rfin'),
        };
      });
      check(
        r.all > 0 && r.hits === r.all && back.cat === 'route' && back.stops === 1 && back.tool === 'route' && back.fin,
        `at ${w} × ${h} with a route being drawn, Company's last button takes taps (${r.hits} of ${r.all}; panel ${r.panel} px), and closing it brings back the route tray with the draft (${back.stops} stop)`,
      );
      await ctx.close();
    }

    // 3. a phone held sideways: with the passenger terminal tool open from Show me, nothing covers the tool card or the marked shore
    {
      const ctx = await b.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true }),
        p = await ctx.newPage();
      watchErrors(p, errs);
      await p.route('**/fonts.googleapis.com/**', r => r.abort());
      await p.goto(GAME_URL);
      await p.waitForTimeout(800);
      await p.evaluate(() => {
        const W = window.wakeline,
          s = W.Sim.create(5);
        W.start(s);
        document.querySelector('#modal').hidden = true;
        W.ui.modal = null;
        W.ui.guideKey = null;
      });
      await frames(p, 3);
      await p.evaluate(() => document.querySelector('#guide [data-cat]').click());
      await frames(p, 6);
      const v = await p.evaluate(() => {
        const W = window.wakeline,
          g = W.state.suggest,
          at = W.R.project(g.ax + 0.5, W.R.wl || 0, g.ay + 0.5);
        const vis = sel => {
          const e = document.querySelector(sel);
          if (!e || !e.getClientRects().length) return null;
          return e.getBoundingClientRect().toJSON();
        };
        const tool = [...document.querySelectorAll('#tray button')].find(x => /Passenger terminal/.test(x.textContent));
        const hit = document.elementFromPoint(at.x, at.y);
        return {
          guide: vis('#guide'),
          info: vis('#trayinfo'),
          tool: tool ? tool.getBoundingClientRect().toJSON() : null,
          at: [at.x, at.y],
          hit: hit && hit.id,
        };
      });
      await p.screenshot({ path: shot('b10-landscape-tray.png') });
      check(
        v.tool && !overlap(v.guide, v.tool) && !overlap(v.info, v.tool),
        'on a phone held sideways the First steps card and tool explanation leave the Passenger terminal button clear',
      );
      check(
        v.hit === 'gl',
        `and the marked shore is on open map, where a tap reaches it (at ${v.at.map(Math.round).join(',')}: #${v.hit})`,
      );
      await ctx.close();
    }

    // the tide moves the water, not the land: with the camera over the sea, a point on an island stays on the same pixel
    {
      const p = await b.newPage({ viewport: { width: 1366, height: 800 } });
      watchErrors(p, errs);
      await p.route('**/fonts.googleapis.com/**', r => r.abort());
      await p.goto(GAME_URL);
      await p.waitForTimeout(800);
      const spots = await p.evaluate(() => {
        const W = window.wakeline,
          s = W.Sim.create(5);
        W.start(s);
        document.querySelector('#modal').hidden = true;
        W.ui.modal = null;
        document.querySelector('#speed [data-v="p"]').click();
        const N = s.N,
          g = s.suggest;
        let sea = null,
          land = null;
        for (let r = 2; r < 40 && !(sea && land); r++)
          for (let k = 0; k < 64; k++) {
            const x = Math.round(g.ax + r * Math.cos((k / 64) * 6.283)),
              y = Math.round(g.ay + r * Math.sin((k / 64) * 6.283));
            if (x < 0 || y < 0 || x >= N || y >= N) continue;
            const d = s.depth[y * N + x];
            if (!sea && d > 3) sea = [x, y];
            if (!land && d < -1.5) land = [x, y];
          }
        const c = W.R.cam;
        c.x = sea[0] + 0.5;
        c.z = sea[1] + 0.5;
        c.dist = 30;
        W.openPanel(null);
        return { sea, land, P: W.Sim.TIDE_PERIOD || W.Sim.TPD * 2 };
      });
      const at = async tick => {
        await p.evaluate(t => {
          window.wakeline.state.tick = t;
        }, tick);
        await frames(p, 90);
        return p.evaluate(
          ([sp]) => {
            const R = window.wakeline.R,
              l = sp.land,
              v = R.project(l[0] + 0.5, R.hAt(l[0] + 0.5, l[1] + 0.5), l[1] + 0.5),
              w = R.project(sp.sea[0] + 0.5, R.wl, sp.sea[1] + 0.5);
            return { x: v.x, y: v.y, wl: R.wl, wy: w.y };
          },
          [spots],
        );
      };
      // day 150, a spring tide (they come every 15 days), so high water is the full range
      const low = await at(spots.P * 75 + 1),
        high = await at(spots.P * 75 + 1 + spots.P / 2);
      check(
        high.wl - low.wl > 0.2 && Math.hypot(high.x - low.x, high.y - low.y) < 0.75 && low.wy - high.wy > 2,
        `from low to high tide the water rises (${low.wl.toFixed(2)} → ${high.wl.toFixed(2)}; on screen ${(low.wy - high.wy).toFixed(1)} px) and the island stays put (moved ${Math.hypot(high.x - low.x, high.y - low.y).toFixed(2)} px)`,
      );
      await p.close();
    }

    finish(errs);
    await b.close();
  },
);

await section(
  "Touch gestures (follow, twist, tilt, confirm before spending), the wheel in line mode, browser shortcuts, focus through panel refreshes, region labels, start() resetting the overlay, the sound settings row, tablets' header and panel, phones' speed buttons and status line, and a lost WebGL context.",
  async () => {
    // touch gestures (follow, twist, tilt, confirm before spending), the wheel in
    // line mode, browser shortcuts, focus through panel refreshes, region labels, start() resetting the overlay, the
    // sound settings row, tablets' header and panel, phones' speed buttons and status line, and a lost WebGL context.

    const b = await launch(),
      errs = [];
    const frames = (p, n = 2) => settled(p, n);
    const overlap = (a, c) => a && c && a.left < c.right && c.left < a.right && a.top < c.bottom && c.top < a.bottom;
    async function page(w, h, touch) {
      const ctx = await b.newContext({
          viewport: { width: w, height: h },
          hasTouch: !!touch,
          isMobile: !!touch && w < 700,
        }),
        p = await ctx.newPage();
      watchErrors(p, errs);
      await p.route('**/fonts.googleapis.com/**', r => r.abort());
      await p.goto(GAME_URL);
      await p.waitForTimeout(800);
      await p.evaluate(() => {
        const W = window.wakeline;
        W.start(W.Sim.create(5));
        document.querySelector('#modal').hidden = true;
        W.ui.modal = null;
      });
      await frames(p, 3);
      return { ctx, p };
    }
    const fire = (p, type, id, x, y) =>
      p.evaluate(
        ([type, id, x, y]) =>
          document.querySelector('#gl').dispatchEvent(
            new PointerEvent(type, {
              pointerId: id,
              pointerType: 'touch',
              isPrimary: id === 1,
              clientX: x,
              clientY: y,
              button: type === 'pointermove' ? -1 : 0,
              bubbles: true,
              cancelable: true,
            }),
          ),
        [type, id, x, y],
      );

    // ---- PC: wheel, shortcuts, focus, labels, start(), sound settings
    {
      const { ctx, p } = await page(1366, 800, false);
      // a wheel in line mode (Firefox) zooms as much as one in pixel mode
      const z = await p.evaluate(() => {
        const W = window.wakeline,
          c = W.R.cam;
        c.dist = 60;
        document.querySelector('#gl').dispatchEvent(
          new WheelEvent('wheel', {
            deltaY: 3,
            deltaMode: 1,
            bubbles: true,
            cancelable: true,
            clientX: 600,
            clientY: 400,
          }),
        );
        return c.dist;
      });
      check(z > 60 * 1.08, `one wheel click in line mode zooms out by ${Math.round((z / 60 - 1) * 100)}%`);
      // Ctrl, Cmd and Alt shortcuts belong to the browser; Space on a button reached with Tab presses it
      const keys = await p.evaluate(() => {
        const W = window.wakeline,
          kd = o => window.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...o }));
        const tool0 = W.ui.tool.kind;
        kd({ key: 'b', ctrlKey: true });
        const tool1 = W.ui.tool.kind;
        const sp0 = W.ui.speed;
        kd({ key: '2', metaKey: true });
        const sp1 = W.ui.speed;
        kd({ key: 'r', ctrlKey: true });
        const tilt = W.ui.keys.has('r');
        const btn = document.querySelector('#top [data-panel="fleet"]');
        btn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
        btn.focus();
        const p0 = W.ui.paused;
        btn.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }));
        return { tool: tool0 === tool1, speed: sp0 === sp1, tilt, paused: W.ui.paused === p0 };
      });
      check(keys.tool && keys.speed && !keys.tilt, 'Ctrl+B, Cmd+2 and Ctrl+R are left to the browser');
      check(keys.paused, 'Space on a button reached with Tab does not pause the game');
      // the timed panel refresh keeps the focus on the same button
      const focus = await p.evaluate(async () => {
        const W = window.wakeline;
        W.openPanel('finance');
        await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
        document.querySelector('#borrow').focus();
        W.state.money += 12345;
        W.renderPanel(false);
        const a = document.activeElement && document.activeElement.id;
        W.openPanel(null);
        return a;
      });
      check(focus === 'borrow', 'a panel refresh keeps the keyboard focus on the same button (' + focus + ')');
      // region labels: buttons a keyboard reaches, outside any aria-hidden; towns in a bought region stop looking far away
      const lab = await p.evaluate(async () => {
        const W = window.wakeline,
          s = W.state,
          S = W.Sim,
          wait = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
        W.R.cam.dist = 100;
        await wait();
        await wait();
        const reg = document.querySelector('#labels .lbl.region'),
          hidden = document.querySelector('#labels').getAttribute('aria-hidden');
        const id = ['n', 'w', 's', 'e'].find(r => s.towns.some(t => S.regionAt(t.x, t.y) === r));
        const town = s.towns.find(t => S.regionAt(t.x, t.y) === id),
          key = 't' + town.id;
        const before = W.ui.labels.get(key) && W.ui.labels.get(key).className;
        s.money = 1e7;
        S.buyRegion(s, id);
        await wait();
        await wait();
        return {
          tag: reg && reg.tagName,
          aria: reg && reg.getAttribute('aria-label'),
          hidden,
          before,
          after: W.ui.labels.get(key) && W.ui.labels.get(key).className,
        };
      });
      check(
        lab.tag === 'BUTTON' && /for sale/.test(lab.aria || '') && lab.hidden == null,
        'regions for sale are labelled buttons, not inside an aria-hidden layer',
      );
      check(
        /away/.test(lab.before) && !/away/.test(lab.after),
        `a town in a region just bought stops looking far away ("${lab.before}" → "${lab.after}")`,
      );
      // a new company starts with no overlay
      const ov = await p.evaluate(async () => {
        const W = window.wakeline;
        W.setOverlay('depth');
        W.start(W.Sim.create(7));
        await new Promise(r => requestAnimationFrame(r));
        return {
          v: document.querySelector('#ovl').value,
          legend: document.querySelector('#legend').hidden,
          ov: W.R.overlay,
        };
      });
      check(ov.v === '' && ov.legend && !ov.ov, 'starting a company clears the overlay and its legend');
      // the sound settings: the slider and Mute on one line
      const snd = await p.evaluate(async () => {
        const W = window.wakeline;
        W.openPanel('sound');
        await new Promise(r => requestAnimationFrame(r));
        const m = document.querySelector('#mute').closest('label'),
          v = document.querySelector('#vol').closest('label');
        const r = [m.getBoundingClientRect(), v.getBoundingClientRect()];
        W.openPanel(null);
        return { disp: getComputedStyle(m).display, same: Math.abs(r[0].top - r[1].top) < 12 };
      });
      check(snd.disp === 'flex' && snd.same, 'volume and Mute sit on one line');
      // the performance overlay sits above the dock, inside the screen's safe edge
      const perf = await p.evaluate(async () => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F3', bubbles: true }));
        await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
        const a = document.querySelector('#perf').getBoundingClientRect(),
          d = document.querySelector('#dock').getBoundingClientRect();
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F3', bubbles: true }));
        return a.bottom <= d.top + 1;
      });
      check(perf, 'the performance overlay sits above the dock');
      // a region's spoken label follows its price
      const say = await p.evaluate(async () => {
        const W = window.wakeline,
          s = W.state,
          S = W.Sim,
          wait = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
        W.R.cam.dist = 100;
        await wait();
        const el = document.querySelector('#labels .lbl.region');
        if (!el) return null;
        const a = el.getAttribute('aria-label');
        const other = S.REGION_GRID.find(
          r => r !== el.dataset.region && !s.regions.owned.includes(r) && S.regionInfo(s, r).canBuy !== false,
        );
        s.money = 1e8;
        S.buyRegion(s, other);
        await wait();
        const now = [...document.querySelectorAll('#labels .lbl.region')].find(
          x => x.dataset.region === el.dataset.region,
        );
        return { a, b: now && now.getAttribute('aria-label'), price: S.landPrice(s) };
      });
      check(
        say && say.a !== say.b && say.b.includes(say.price.toLocaleString()),
        `a region's spoken label follows its price ("${say && say.b}")`,
      );
      // the crash screen keeps the keyboard out of the page behind it
      const cr = await p.evaluate(async () => {
        const W = window.wakeline,
          R = W.R;
        R._d = R.draw;
        R.draw = () => {
          throw new Error('test crash');
        };
        // wait for the crash screen and its controls to be drawn, not a fixed time
        for (let k = 0; k < 3000 && !document.querySelector('#crash:not([hidden]) #crash-go'); k++)
          await new Promise(r => setTimeout(r, 50));
        if (!document.querySelector('#crash-go')) {
          R.draw = R._d;
          return { shown: false, missing: true };
        }
        const out = {
          shown: !!document.querySelector('#crash:not([hidden])'),
          inert: document.querySelector('#top').inert,
          focus: !!document.activeElement.closest('#crash'),
        };
        const sp = W.ui.speed,
          tool = W.ui.tool.kind;
        for (const key of [' ', '3', 'b', 'F3'])
          window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
        out.keys =
          W.ui.paused &&
          W.ui.speed === sp &&
          W.ui.tool.kind === tool &&
          document.querySelector('#perf').hidden !== false;
        R.draw = R._d;
        document.querySelector('#crash-go').click();
        out.after = document.querySelector('#top').inert;
        return out;
      });
      check(
        cr.shown && cr.inert && cr.focus && !cr.after,
        'the crash screen takes the keyboard while it is open, and gives it back',
      );
      check(cr.keys, 'game shortcuts (Space, 1 2 3, B, F3) do nothing behind the crash screen');
      // graphics restored while this browser cannot save: no reload; the player is offered a download first
      const nosave = await p.evaluate(async () => {
        const W = window.wakeline,
          gl = W.R.gl,
          ext = gl.getExtension('WEBGL_lose_context');
        if (!ext) return null;
        const set = Storage.prototype.setItem;
        Storage.prototype.setItem = function () {
          throw new DOMException('full', 'QuotaExceededError');
        };
        window.__navigated = false;
        addEventListener('beforeunload', () => {
          window.__navigated = true;
        });
        ext.loseContext();
        await new Promise(r => setTimeout(r, 200));
        ext.restoreContext();
        for (let k = 0; k < 600 && W.ui.modal !== 'glost' && !window.__navigated; k++)
          await new Promise(r => setTimeout(r, 100));
        Storage.prototype.setItem = set;
        const m = W.ui.modal,
          txt = document.querySelector('#modal').innerText;
        return { m, txt, nav: window.__navigated };
      });
      if (nosave) {
        check(
          nosave.m === 'glost' && /Download save file/.test(nosave.txt) && !nosave.nav,
          'when the company cannot be saved, the page does not reload: it offers a download first',
        );
        await p.reload();
        await p.waitForTimeout(1000);
        await p.evaluate(() => {
          const W = window.wakeline;
          W.start(W.Sim.create(5));
          document.querySelector('#modal').hidden = true;
          W.ui.modal = null;
        });
      }
      // a lost graphics context: drawing stops without errors, and when it comes back the company reloads where it was
      const lost = await p.evaluate(async () => {
        const W = window.wakeline,
          gl = W.R.gl,
          ext = gl.getExtension('WEBGL_lose_context');
        if (!ext) return null;
        window.__lose = ext;
        W.state.companyName = 'Context Test Co';
        W.autosave();
        ext.loseContext();
        await new Promise(r => setTimeout(r, 300));
        return { lost: W.R.lost };
      });
      if (lost) {
        check(lost.lost, 'a lost graphics context stops the drawing');
        const nav = p.waitForNavigation({ timeout: 60000 }).catch(() => null);
        await p.evaluate(() => window.__lose.restoreContext());
        await nav;
        await p.waitForTimeout(1200);
        const back = await p.evaluate(() => ({
          name: window.wakeline.state.companyName,
          modal: window.wakeline.ui.modal,
        }));
        check(
          back.name === 'Context Test Co' && !back.modal,
          'when it comes back the page reloads straight into the saved company',
        );
      } else check(true, 'WEBGL_lose_context is not offered here; skipped');
      await ctx.close();
    }

    // ---- touch: follow released, twist across ±180°, tilt buttons, confirm before demolishing, the route estimate on a tap
    {
      const { ctx, p } = await page(844, 390, true);
      const r = await p.evaluate(() => {
        const W = window.wakeline,
          s = W.state,
          g = s.suggest,
          S = W.Sim;
        const a = S.build(s, 'paxterm', g.ax, g.ay).term,
          b = S.build(s, 'paxterm', g.bx, g.by).term;
        S.build(s, 'depot', g.yx, g.yy);
        const rt = S.createRoute(s, [a.id, b.id], g.ship).route;
        S.buyShip(s, rt.id);
        W.ui.follow = s.ships[0].id;
        document.querySelector('#speed [data-v="p"]').click();
        return { a: a.id, ship: s.ships[0].id, cam: W.R.cam.x };
      });
      await fire(p, 'pointerdown', 1, 300, 200);
      await fire(p, 'pointerdown', 2, 500, 200);
      for (let k = 1; k <= 4; k++) {
        await fire(p, 'pointermove', 1, 300 + k * 30, 200);
        await fire(p, 'pointermove', 2, 500 + k * 30, 200);
      }
      await fire(p, 'pointerup', 1, 420, 200);
      await fire(p, 'pointerup', 2, 620, 200);
      check(await p.evaluate(() => window.wakeline.ui.follow === null), 'a two-finger pan stops following a ship');
      // twist with the fingers crossing the ±180° line: a small turn, not a full one
      const yaw0 = await p.evaluate(() => window.wakeline.R.cam.yaw);
      await fire(p, 'pointerdown', 1, 500, 210);
      await fire(p, 'pointerdown', 2, 300, 190); // about 174°
      await fire(p, 'pointermove', 2, 300, 210);
      await fire(p, 'pointermove', 2, 300, 230); // to about -174°
      await fire(p, 'pointerup', 1, 500, 210);
      await fire(p, 'pointerup', 2, 300, 230);
      const dyaw = await p.evaluate(y0 => window.wakeline.R.cam.yaw - y0, yaw0);
      check(
        Math.abs(dyaw) < 0.5,
        `twisting across ±180° turns the view a little (${dyaw.toFixed(2)} rad), not a whole turn`,
      );
      // tilt buttons on a touch screen
      const tilt = await p.evaluate(async () => {
        const W = window.wakeline,
          el = document.querySelector('#camctl');
        const p0 = W.R.cam.pitch;
        document.querySelector('#tiltup').click();
        const p1 = W.R.cam.pitch;
        document.querySelector('#tiltdn').click();
        document.querySelector('#tiltdn').click();
        return { shown: !el.hidden, up: p1 > p0, down: W.R.cam.pitch < p1 };
      });
      check(tilt.shown && tilt.up && tilt.down, 'a touch screen has tilt buttons, and they tilt the view');
      // demolish on touch: the first tap only says what it would do
      const t = await p.evaluate(id => {
        const W = window.wakeline,
          s = W.state,
          tm = W.Sim.termById(s, id);
        W.setTool({ kind: 'demolish' });
        const c = W.R.cam;
        c.x = tm.x + 0.5;
        c.z = tm.y + 0.5;
        c.dist = 20;
        return { x: tm.x, y: tm.y };
      }, r.a);
      await frames(p, 3);
      const pt = await p.evaluate(t => {
        const W = window.wakeline,
          v = W.R.project(t.x + 0.5, Math.max(0, W.R.hAt(t.x + 0.5, t.y + 0.5)), t.y + 0.5);
        return [v.x, v.y];
      }, t);
      const nTerms = () => p.evaluate(() => window.wakeline.state.terms.filter(x => !x.builtin && !x.owner).length);
      const n0 = await nTerms();
      await fire(p, 'pointerdown', 5, pt[0], pt[1]);
      await fire(p, 'pointerup', 5, pt[0], pt[1]);
      const n1 = await nTerms(),
        st = await p.evaluate(() => ({
          text: document.querySelector('#status').textContent,
          armed: window.wakeline.ui.armed,
        }));
      check(
        n1 === n0 && /Remove it from its routes first/.test(st.text) && !/tap again/i.test(st.text) && !st.armed,
        'on touch, a tap with Demolish on a terminal still on a route says why it cannot go, and asks for no confirmation: ' +
          st.text.split('|')[0].trim(),
      );
      // an idle terminal: the first tap only shows what it would do; the second demolishes it
      const idle = await p.evaluate(id => {
        const W = window.wakeline,
          s = W.state,
          S = W.Sim,
          tm = S.termById(s, id);
        s.money = 1e7;
        let made = null;
        for (let r = 3; r < 12 && !made; r++)
          for (let dy = -r; dy <= r && !made; dy++)
            for (let dx = -r; dx <= r && !made; dx++)
              if (!S.placeCheck(s, 'cargoterm', tm.x + dx, tm.y + dy))
                made = S.build(s, 'cargoterm', tm.x + dx, tm.y + dy).term;
        W.setTool({ kind: 'demolish' });
        const c = W.R.cam;
        c.x = made.x + 0.5;
        c.z = made.y + 0.5;
        return { x: made.x, y: made.y, id: made.id };
      }, r.a);
      await frames(p, 3);
      const ip = await p.evaluate(t => {
        const W = window.wakeline,
          v = W.R.project(t.x + 0.5, Math.max(0, W.R.hAt(t.x + 0.5, t.y + 0.5)), t.y + 0.5);
        return [v.x, v.y];
      }, idle);
      const m0 = await nTerms();
      await fire(p, 'pointerdown', 6, ip[0], ip[1]);
      await fire(p, 'pointerup', 6, ip[0], ip[1]);
      const m1 = await nTerms(),
        st2 = await p.evaluate(() => document.querySelector('#status').textContent);
      await fire(p, 'pointerdown', 6, ip[0], ip[1]);
      await fire(p, 'pointerup', 6, ip[0], ip[1]);
      const m2 = await nTerms();
      check(
        m1 === m0 && /tap again/i.test(st2) && m2 === m0 - 1,
        'on an idle terminal, the first tap only shows what it would do and the second demolishes it: ' +
          st2.split('|')[0].trim(),
      );
      // a tap where the tool cannot act: the reason, and nothing to confirm
      const water = await p.evaluate(() => {
        const W = window.wakeline,
          s = W.state,
          c = W.R.cam;
        W.ui.cat = 'build';
        W.setTool({ kind: 'build', arg: 'paxterm' });
        W.renderToolbar();
        let at = null;
        const N = s.N,
          m = N >> 1;
        for (let y = m - 40; y < m + 40 && !at; y++)
          for (let x = m - 40; x < m + 40 && !at; x++) if (s.depth[y * N + x] > 3) at = { x, y };
        c.x = at.x + 0.5;
        c.z = at.y + 0.5;
        return at;
      });
      await frames(p, 3);
      const wp = await p.evaluate(a => {
        const W = window.wakeline,
          v = W.R.project(a.x + 0.5, W.R.wl || 0, a.y + 0.5);
        return [v.x, v.y];
      }, water);
      await fire(p, 'pointerdown', 7, wp[0], wp[1]);
      await fire(p, 'pointerup', 7, wp[0], wp[1]);
      const ws = await p.evaluate(() => {
        const st = document.querySelector('#status');
        return {
          st: st.textContent,
          armed: window.wakeline.ui.armed,
          seen: st.getClientRects().length > 0 && document.body.classList.contains('tray-open'),
        };
      });
      check(
        !ws.armed && !/tap again/i.test(ws.st) && /water/.test(ws.st),
        'a tap on open water with Build says why and asks for no confirmation: ' + ws.st.split('|')[0].trim(),
      );
      check(ws.seen, 'on a phone held sideways with the tray open, that reason is on screen');
      // the route estimate's breakdown on a tap
      const why = await p.evaluate(
        async ([a]) => {
          const W = window.wakeline,
            s = W.state,
            g = s.suggest;
          W.ui.cat = 'route';
          W.setTool({ kind: 'route', arg: g.ship });
          W.ui.route.stops = [a, s.terms.find(x => x.type === 'paxterm' && x.id !== a).id];
          W.renderToolbar();
          await new Promise(r => requestAnimationFrame(r));
          const est = document.querySelector('#tray [data-why]');
          if (!est) return null;
          est.click();
          const ti = document.querySelector('#trayinfo');
          return ti.getClientRects().length ? ti.textContent : 'hidden';
        },
        [r.a],
      );
      check(
        why && /running/.test(why) && /round trip/.test(why),
        'tapping the route estimate shows its breakdown, on a phone held sideways too',
      );
      // a locked card shows what it is on a tap
      const locked = await p.evaluate(async () => {
        const W = window.wakeline;
        W.ui.cat = 'guard';
        W.setTool({ kind: 'inspect' });
        W.renderToolbar();
        await new Promise(r => requestAnimationFrame(r));
        const c = [...document.querySelectorAll('#tray .tc')].find(x => x.getAttribute('aria-disabled') === 'true');
        if (!c) return null;
        c.click();
        const ti = document.querySelector('#trayinfo');
        const txt = ti.getClientRects().length ? ti.textContent : 'hidden';
        ti.click();
        return { txt, gone: !ti.getClientRects().length };
      });
      check(
        locked && /Unlocks at/.test(locked.txt),
        'tapping a locked card says what it does and when it unlocks, on a short screen too',
      );
      check(locked && locked.gone, 'and a tap on that explanation puts it away');
      await ctx.close();
    }

    // ---- tablets: the header in one or two rows, and panels above the dock with a tray open
    for (const [w, h] of [
      [768, 1024],
      [1024, 768],
      [820, 1180],
    ]) {
      const { ctx, p } = await page(w, h, true);
      const r = await p.evaluate(async () => {
        const W = window.wakeline;
        W.ui.cat = 'route';
        W.renderToolbar();
        W.openPanel('menu');
        await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
        const q = s => document.querySelector(s).getBoundingClientRect().toJSON();
        return {
          top: q('#top'),
          panel: q('#panel'),
          dock: q('#dock'),
          z: ['#guide', '#panel', '#dock', '#toasts'].map(s => +getComputedStyle(document.querySelector(s)).zIndex),
        };
      });
      await p.screenshot({ path: shot(`b12-tablet-${w}x${h}.png`) });
      check(
        r.top.height < 140 && !overlap(r.panel, r.dock),
        `at ${w} × ${h} the header is ${Math.round(r.top.height)} px tall and the panel ends above the dock (${Math.round(r.panel.bottom)} vs ${Math.round(r.dock.top)})`,
      );
      check(
        r.z[0] < r.z[1] && r.z[2] < r.z[1] && r.z[1] < r.z[3],
        'the First steps card and the dock sit under panels, and notifications over them',
      );
      await ctx.close();
    }

    // ---- phones: narrow speed buttons, a status line that wraps, touch gestures in the welcome
    {
      const { ctx, p } = await page(390, 844, true);
      const r = await p.evaluate(async () => {
        const W = window.wakeline;
        W.showWelcome('help');
        await new Promise(r => requestAnimationFrame(r));
        const out = {
          speed: document.querySelector('#speed').getBoundingClientRect().width,
          welcome: document.querySelector('#modal').innerText,
          btn: document.querySelector('#modal .mrow').getBoundingClientRect().bottom <= innerHeight,
        };
        // a build waiting for its second tap, with a long description: the phrase that says what to do must be drawn inside
        // the part of the status line that is not clipped (text rectangles, not the box's height over its line height)
        document.querySelector('#wc').click();
        const hx = 60,
          hy = 60;
        W.setTool({ kind: 'build', arg: 'paxterm' });
        W.ui.hover = { x: hx, y: hy };
        W.ui.armed = 'build:paxterm@' + hx + ',' + hy;
        W.ui.armedTile = { x: hx, y: hy, fx: hx + 0.5, fz: hy + 0.5 };
        W.ui.dragInfo =
          'Passenger terminal · $15,000 · berth 2.4 deep: coastal ships fit · reaches Tarn Ferry-on-the-Long-Water (1,442) and Upper Marsh End (980)';
        W.updateStatus();
        await new Promise(r => requestAnimationFrame(r));
        const st = document.querySelector('#status'),
          cs = getComputedStyle(st),
          box = st.getBoundingClientRect();
        const clip = {
          top: box.top + parseFloat(cs.paddingTop) - 1,
          bottom: box.bottom - parseFloat(cs.paddingBottom) + 1,
          left: box.left - 1,
          right: box.right + 1,
        };
        const node = [...st.childNodes].find(n => n.nodeType === 3 && /Tap again to confirm/.test(n.textContent)),
          at = node ? node.textContent.indexOf('Tap again to confirm') : -1;
        const range = document.createRange();
        if (node) {
          range.setStart(node, at);
          range.setEnd(node, at + 'Tap again to confirm'.length);
        }
        const rects = node ? [...range.getClientRects()] : [];
        out.phrase =
          rects.length > 0 &&
          rects.every(
            q => q.top >= clip.top && q.bottom <= clip.bottom && q.left >= clip.left && q.right <= clip.right,
          );
        const btn = document.querySelector('#sconfirm'),
          br = btn && btn.getBoundingClientRect();
        out.button =
          !!br &&
          br.width > 0 &&
          br.top >= clip.top - 2 &&
          br.bottom <= box.bottom + 1 &&
          document.elementFromPoint(br.left + br.width / 2, br.top + br.height / 2) === btn;
        W.setTool({ kind: 'inspect' });
        out.vp = document.querySelector('meta[name=viewport]').content;
        return out;
      });
      check(r.speed <= 160, `the speed buttons take ${Math.round(r.speed)} px on a phone`);
      check(
        /Two fingers/.test(r.welcome) && !/Right drag/.test(r.welcome) && r.btn,
        'the welcome on a touch screen lists gestures, with its buttons in view',
      );
      check(
        r.phrase && r.button,
        `with a long description, "Tap again to confirm" and the Confirm button are drawn inside the visible status line (phrase ${r.phrase}, button ${r.button})`,
      );
      check(/viewport-fit=cover/.test(r.vp), 'the page uses the whole screen, with the HUD inside the safe areas');
      await p.screenshot({ path: shot('b12-phone.png') });
      await ctx.close();
    }
    for (let k = errs.length - 1; k >= 0; k--) if (/test crash/.test(errs[k])) errs.splice(k, 1); // the crash the crash-screen test causes on purpose
    finish(errs);
    await b.close();
  },
);

await section(
  'The first build by touch, at the screen sizes where it went wrong: Show me, then Passenger terminal, must leave the marked shore where a finger can reach it (the map, not the tray, under it); the first tap shows the cost without moving the dock, so a second tap at the very same point lands on the map again and builds one terminal, paid once; "Tap again to confirm" is drawn where it can be read; and the Confirm button does the same as the second tap.',
  async () => {
    // The first build by touch, at the screen sizes where it went wrong: Show me, then Passenger terminal, must leave the
    // marked shore where a finger can reach it (the map, not the tray, under it); the first tap shows the cost without
    // moving the dock, so a second tap at the very same point lands on the map again and builds one terminal, paid once;
    // "Tap again to confirm" is drawn where it can be read; and the Confirm button does the same as the second tap.

    const b = await launch(),
      errs = [];
    const frames = (p, n) => settled(p, n);

    // where the marked shore is on screen, what is under it, and where the dock starts
    const probe = p =>
      p.evaluate(() => {
        const W = window.wakeline,
          s = W.state,
          st = W.Sim.guideNext(s),
          at = st && st.at ? st.at(s) : [];
        if (!at.length) return null;
        const q = W.R.project(at[0][0] + 0.5, 0.3, at[0][1] + 0.5),
          el = q && document.elementFromPoint(q.x, q.y);
        return {
          x: q && q.x,
          y: q && q.y,
          hit: el
            ? (el.id ? '#' + el.id : el.tagName.toLowerCase()) +
              (el.closest('#dock') && el.id !== 'dock' ? ' in #dock' : '')
            : 'nothing',
          dock: document.querySelector('#dock').getBoundingClientRect().top,
          terms: s.terms.filter(t => t.type === 'paxterm' && !t.owner).length,
          money: s.money,
          tile: at[0],
        };
      });
    // whether "Tap again to confirm" is drawn inside the status line's unclipped area
    const phraseShown = p =>
      p.evaluate(() => {
        const st = document.querySelector('#status'),
          cs = getComputedStyle(st),
          box = st.getBoundingClientRect();
        const top = box.top + parseFloat(cs.paddingTop) - 1,
          bottom = box.bottom - parseFloat(cs.paddingBottom) + 1;
        const node = [...st.childNodes].find(n => n.nodeType === 3 && /Tap again to confirm/.test(n.textContent));
        if (!node) return false;
        const k = node.textContent.indexOf('Tap again to confirm'),
          r = document.createRange();
        r.setStart(node, k);
        r.setEnd(node, k + 20);
        const rects = [...r.getClientRects()];
        return (
          rects.length > 0 &&
          rects.every(q => q.top >= top && q.bottom <= bottom && q.left >= box.left - 1 && q.right <= box.right + 1)
        );
      });

    const cases = [
      [844, 390, 994881],
      [667, 375, 994881],
      [390, 844, 713963],
      [320, 568, 531465],
      [768, 1024, 410065],
      [1024, 768, 410065],
      [568, 320, 524410],
      [667, 375, 994881, true],
      [568, 320, 524410, true],
    ]; // again with wide letters, as some phones' fonts have: the tool row used to wrap and push the tray over the shore
    for (const [w, h, seed, wide] of cases) {
      const ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true });
      await ctx.route('**/fonts.googleapis.com/**', r => r.abort());
      const p = await ctx.newPage();
      watchErrors(p, errs);
      await p.goto(GAME_URL);
      await ready(p, errs);
      if (wide) await p.addStyleTag({ content: '* { letter-spacing: .09em }' });
      await p.evaluate(seed => {
        const W = window.wakeline;
        W.start(W.Sim.create(seed));
        document.querySelector('#modal').hidden = true;
        W.ui.modal = null;
        W.ui.paused = true;
      }, seed);
      await frames(p, 3);
      await p.tap('#guide [data-cat]');
      await frames(p, 3);
      await p.locator('#tray .tc', { hasText: 'Passenger terminal' }).first().tap();
      await frames(p, 6);
      const before = await probe(p);
      await p.screenshot({ path: shot(`18-${w}x${h}${wide ? '-wide' : ''}-ready.png`) });
      if (wide) {
        const row = await p.evaluate(() => {
          const t = document.querySelector('#tools'),
            last = t.lastElementChild;
          const r = {
            one: t.getBoundingClientRect().height < 70,
            scrolls: t.scrollWidth > t.clientWidth,
            fade: t.classList.contains('more'),
          };
          t.scrollLeft = 9999;
          const b = last.getBoundingClientRect();
          r.reached = b.right <= innerWidth && b.left >= 0;
          t.scrollLeft = 0;
          return r;
        });
        check(
          row.one && row.scrolls && row.fade && row.reached,
          `${w} × ${h} with wide letters: the tools stay on one row that scrolls to its last button, fading while there is more: ` +
            JSON.stringify(row),
        );
      }
      const reach = !!before && before.hit === '#gl';
      check(
        reach,
        `${w} × ${h}: after Show me and Passenger terminal, the marked shore is on the open map (${before ? `${Math.round(before.x)},${Math.round(before.y)} hits ${before.hit}; dock from ${Math.round(before.dock)}` : 'no mark'})`,
      );
      if (!reach) {
        await ctx.close();
        continue;
      }
      const useButton = w === 390; // one size confirms with the button instead of a second tap
      await p.touchscreen.tap(before.x, before.y);
      await frames(p, 3);
      const armed = await probe(p),
        shown = await phraseShown(p);
      await p.screenshot({ path: shot(`18-${w}x${h}-armed.png`) });
      check(
        armed.terms === 0 && Math.abs(armed.dock - before.dock) <= 1 && armed.hit === '#gl' && shown,
        `${w} × ${h}: the first tap shows the cost and builds nothing; the dock stays put (${Math.round(before.dock)} → ${Math.round(armed.dock)}), the spot is still on the map (${armed.hit}), and "Tap again to confirm" can be read (${shown})`,
      );
      if (useButton) await p.tap('#sconfirm');
      else await p.touchscreen.tap(before.x, before.y);
      await frames(p, 3);
      const after =
        (await probe(p)) ||
        (await p.evaluate(() => {
          const s = window.wakeline.state;
          return { terms: s.terms.filter(t => t.type === 'paxterm' && !t.owner).length, money: s.money };
        }));
      const cost = await p.evaluate(() => window.wakeline.Sim.BUILD.paxterm.cost);
      check(
        after.terms === 1 && Math.round(before.money - after.money) === cost,
        `${w} × ${h}: ${useButton ? 'Confirm' : 'a second tap on the same point'} builds one terminal, paid once (${after.terms} built, ${Math.round(before.money - after.money)} spent of ${cost})`,
      );
      await ctx.close();
    }

    finish(errs);
    await b.close();
  },
);

await section(
  'A finger left down when the page loses focus is forgotten, so the next tap works; boats, wakes and picking use the local tide height the water is drawn with',
  async () => {
    const b = await launch();
    const ctx = await b.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
      deviceScaleFactor: 2,
    });
    const p = await ctx.newPage();
    const errs = watchErrors(p);
    await p.goto(GAME_URL);
    await ready(p, errs);
    await p.evaluate(() => {
      const W = window.wakeline;
      W.start(W.Sim.create(5));
      document.querySelector('#modal').hidden = true;
      W.ui.modal = null;
      W.ui.paused = true;
    });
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
              bubbles: true,
              cancelable: true,
            }),
          ),
        [type, id, x, y],
      );
    // a spot on screen where a passenger terminal can go, with the build tool chosen
    const spot = await p.evaluate(async () => {
      const W = window.wakeline,
        s = W.state,
        g = s.suggest,
        wait = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      W.setTool({ kind: 'build', arg: 'paxterm' });
      W.R.cam.x = g.ax + 0.5;
      W.R.cam.z = g.ay + 0.5;
      W.R.cam.dist = 30;
      // the camera eases into its height, and until it is still the same point on screen is not the same place on the
      // map; only frames that were drawn count, as a paused game skips some
      for (let k = 0, was = null, last = 0, still = 0; k < 2000 && still < 3; k++) {
        await wait();
        if (W.ui.drawn === last) continue;
        last = W.ui.drawn;
        still = was != null && Math.abs(W.R.cam.ty - was) < 0.0005 ? still + 1 : 0;
        was = W.R.cam.ty;
      }
      for (let dy = -60; dy <= 60; dy += 12)
        for (let dx = -60; dx <= 60; dx += 12) {
          const x = innerWidth / 2 + dx,
            y = innerHeight / 2 + dy,
            h = W.R.pick(s, x, y);
          if (h && !W.Sim.placeCheck(s, 'paxterm', Math.floor(h.fx), Math.floor(h.fz))) return { x, y };
        }
      return null;
    });
    check(!!spot, 'found a spot on screen where the terminal can go');
    if (spot) {
      const tap = async id => {
        await fire('pointerdown', id, spot.x, spot.y);
        await fire('pointerup', id, spot.x, spot.y);
        return p.evaluate(() => !!window.wakeline.ui.armed);
      };
      const control = await tap(5);
      await p.evaluate(() => {
        window.wakeline.ui.armed = null;
        window.wakeline.ui.armedTile = null;
        window.wakeline.updateStatus();
      });
      // a finger goes down, then the window loses focus with no lift or cancel for it
      await fire('pointerdown', 1, spot.x + 40, spot.y + 40);
      await p.evaluate(() => window.dispatchEvent(new Event('blur')));
      const after = await tap(2);
      check(
        control && after,
        `the first tap after focus comes back arms the build as it did before (before ${control}, after the lost finger ${after})`,
      );
      const built = await p.evaluate(() => window.wakeline.state.terms.filter(t => !t.builtin && !t.owner).length);
      check(built === 0, 'an interrupted touch never builds anything by itself');
    }
    // the local tide: an amplified inlet against the open coast
    const tide = await p.evaluate(() => {
      const R = window.wakeline.R,
        N = window.wakeline.Sim.N,
        A = R.amp;
      if (!A) return null;
      let hi = 0;
      for (let i = 1; i < A.length; i++) if (A[i] > A[hi]) hi = i;
      let open = -1;
      for (let i = 0; i < A.length; i++)
        if (A[i] === 1) {
          open = i;
          break;
        }
      const wl0 = R.wl;
      R.wl = 0.3;
      const at = i => R.levelAt((i % N) + 0.5, Math.floor(i / N) + 0.5),
        out = { amp: A[hi], inlet: at(hi), coast: open >= 0 ? at(open) : null };
      R.wl = wl0;
      return out;
    });
    check(
      tide && tide.amp > 1.2 && Math.abs(tide.inlet - 0.3 * tide.amp) < 1e-6 && Math.abs(tide.coast - 0.3) < 1e-6,
      `the water height used for boats and picking is the tide times the local factor: ${tide && tide.inlet.toFixed(3)} in an inlet with factor ${tide && tide.amp.toFixed(2)}, ${tide && tide.coast} on the open coast`,
    );
    await ctx.close();
    finish(errs);
    await b.close();
  },
);
