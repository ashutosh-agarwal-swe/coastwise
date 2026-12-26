// The world in the page: regions and the Land panel, pirates and the coast guard, kinds of coast and sea defences.
// A section that throws is reported as a failure, its browsers are closed, and
// the next one still runs.
import { GAME_URL, check, finish, launch, ready, section, shot, watchErrors, replaceIfAsked } from './lib/browser.mjs';

await section(
  "Regions: the Land panel, buying land while the game runs, the labels over land for sale, the inspector's note, an older autosave opening as the home coast, and the shore past the edge of the world.",
  async () => {
    // Regions: the Land panel, buying land while the game runs, the labels over land for sale, the inspector's note,
    // an older autosave opening as the home coast, and the shore past the edge of the world.

    const b = await launch();
    const ctx = await b.newContext({ viewport: { width: 1366, height: 820 } });
    const p = await ctx.newPage();
    const errs = watchErrors(p);
    await p.route('**/fonts.googleapis.com/**', r => r.abort());
    await p.goto(GAME_URL);
    await p.waitForTimeout(800);
    await p.evaluate(() => {
      localStorage.removeItem('wakeline-map');
      localStorage.removeItem('wakeline-size');
      const m = window.wakeline;
      m.start(m.Sim.create(4));
      document.querySelector('#modal').hidden = true;
      m.ui.modal = null;
      m.state.guide.off = true;
    });
    check(
      await p.evaluate(() => {
        const s = window.wakeline.state;
        return s.N === 220 && s.regions.owned.join() === 'c';
      }),
      'a new company starts on the home coast of a 220 × 220 world',
    );

    // the Land panel, and a purchase at full speed, where the panel used to be rebuilt under the pointer
    await p.click('[data-panel="land"]');
    await p.waitForTimeout(300);
    check(
      (await p.locator('.rg').count()) === 25 && /owns 1 of the 25 regions/.test(await p.textContent('#panel')),
      'the Land panel shows the 25 regions',
    );
    await p.click('[data-rg="n"]');
    await p.evaluate(() => {
      const m = window.wakeline;
      m.state.money = 600000;
      document.querySelector('#speed [data-v="4"]').click();
    });
    // wait for the Buy button to be there and enabled, click it, and keep the reason if the click fails
    await p.waitForSelector('#buyrg:not([disabled])', { timeout: 60000 });
    // (a generous wait: with software rendering on a slow machine a frame at 4× speed can take half a second, and a click
    // waits for several frames)
    let buyErr = '';
    {
      // it asks first: going back spends nothing
      const cash = await p.evaluate(() => window.wakeline.state.money);
      await p.click('#buyrg', { timeout: 60000 });
      await p.click('#ano');
      check(
        await p.evaluate(
          c =>
            window.wakeline.state.money === c &&
            window.wakeline.state.regions.owned.length === 1 &&
            !window.wakeline.ui.modal,
          cash,
        ),
        'buying land asks first, and going back buys nothing',
      );
    }
    await p
      .click('#buyrg', { timeout: 60000 })
      .then(() => p.click('#ayes', { timeout: 60000 }))
      .catch(e => {
        buyErr = e.message.split('\n')[0];
      });
    const bought = await p
      .waitForFunction(() => window.wakeline.state.regions.owned.includes('n'), null, { timeout: 60000 })
      .then(
        () => true,
        () => false,
      );
    const owned = await p.evaluate(() => window.wakeline.state.regions.owned.join());
    check(
      bought && owned === 'c,n',
      'Buy works with the game running at full speed (owned: ' +
        owned +
        (buyErr ? '; the click failed: ' + buyErr : '') +
        ')',
    );
    await p
      .waitForFunction(() => /Next region: \$350,000/.test(document.querySelector('#panel').textContent), null, {
        timeout: 60000,
      })
      .catch(() => {});
    check(/Next region: \$350,000/.test(await p.textContent('#panel')), 'the panel shows the next price, $350,000');
    // a corner needs a side first; a side next to the North does not
    await p.click('[data-rg="se"]');
    await p.waitForTimeout(200);
    check(
      (await p.locator('#buyrg[disabled]').count()) === 1 &&
        /Buy a region beside it first/.test(await p.textContent('#panel')),
      'a corner far from your land cannot be bought yet, and says why',
    );

    // labels over land for sale open the panel on that region
    await p.evaluate(() => {
      const m = window.wakeline;
      m.openPanel(null);
      m.R.cam.x = 110;
      m.R.cam.z = 110;
      m.R.cam.dist = 120;
      m.R.cam.pitch = 0.95;
    });
    await p.waitForTimeout(700);
    const lbl = p.locator('.lbl.region[data-region="w"]');
    check((await p.locator('.lbl.region').count()) >= 5, 'land for sale is labelled on the map with its price');
    // notifications sit at the lower left, where the West label is, and keep coming at 4×: pause, then clear them
    await p.click('#speed [data-v="p"]');
    await p.waitForTimeout(100);
    await p.evaluate(() => document.querySelectorAll('#toasts > *').forEach(e => e.remove()));
    // a real mouse click at the label's centre (it can shift a pixel between frames while the camera settles)
    const box = await lbl.boundingBox();
    if (box) await p.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await p.waitForTimeout(300);
    check(
      await p.evaluate(() => window.wakeline.ui.panel === 'land' && window.wakeline.ui.landSel === 'w'),
      'clicking the West label opens the Land panel on the West',
    );
    await p.screenshot({ path: shot('w-regions-far.png') });

    // building on land you do not own is refused with the reason; the inspector says whose land it is
    const why = await p.evaluate(() => {
      const m = window.wakeline,
        S = m.Sim,
        s = m.state;
      for (let y = 170; y < 188; y++)
        for (let x = 70; x < 150; x++) {
          const e = S.placeCheck(s, 'paxterm', x, y);
          if (e && /not yours/.test(e)) {
            m.select({ x, y });
            return e;
          }
        }
      return '';
    });
    await p.waitForTimeout(300);
    check(
      /buy the South/.test(why) && /which you do not own yet/.test(await p.textContent('#panel')),
      'building in the South is refused with the region to buy, and the inspector says so',
    );

    // shore past the edge: from far out, the ground beyond the world is land and sea, not empty water
    await p.evaluate(() => {
      const m = window.wakeline;
      m.openPanel(null);
      m.R.cam.x = 80;
      m.R.cam.z = 80;
      m.R.cam.dist = 150;
      m.R.cam.pitch = 0.9;
    });
    await p.waitForTimeout(700);
    await p.screenshot({ path: shot('w-world-edge.png') });

    // Build up land: the card in the Dredge tray, a drag over shallow water, and land where the water was
    const spot = await p.evaluate(() => {
      const m = window.wakeline,
        S = m.Sim,
        s = m.state;
      s.money = 2e6;
      for (let y = 40; y < 120; y++)
        for (let x = 40; x < 120; x++) {
          const ok = (X, Y) =>
            S.owns(s, X, Y) &&
            s.depth[S.idx(X, Y)] > 0.3 &&
            s.depth[S.idx(X, Y)] < 1.5 &&
            !s.occ[S.idx(X, Y)] &&
            !s.terms.some(t => t.berth === S.idx(X, Y));
          if (ok(x, y) && ok(x + 1, y) && ok(x, y + 1) && ok(x + 1, y + 1) && !S.buildingBeside(s, x, y)) {
            m.openPanel(null);
            m.R.cam.x = x + 1;
            m.R.cam.z = y + 1;
            m.R.cam.dist = 22;
            m.R.cam.pitch = 1.1;
            return { x, y };
          }
        }
      return null;
    });
    check(!!spot, 'a patch of shallow water to build up was found');
    await p.waitForTimeout(500);
    await p.click('#tools [data-cat="dredge"]');
    await p.waitForTimeout(200);
    await p.locator('#tray .tc', { hasText: 'Build up land' }).hover();
    await p.waitForTimeout(150);
    check(
      /raise water or low ground to dry land/.test(await p.textContent('#trayinfo')),
      'the Dredge tray has a Build up land card that explains itself',
    );
    await p.locator('#tray .tc', { hasText: 'Build up land' }).click();
    await p.waitForTimeout(200);
    const scr = await p.evaluate(({ x, y }) => {
      const m = window.wakeline,
        a = m.R.project(x + 0.5, 0, y + 0.5),
        b = m.R.project(x + 1.5, 0, y + 1.5);
      return [a.x, a.y, b.x, b.y];
    }, spot);
    const m0 = await p.evaluate(() => window.wakeline.state.money);
    await p.mouse.move(scr[0], scr[1]);
    await p.mouse.down();
    await p.mouse.move(scr[2], scr[3], { steps: 4 });
    await p.waitForTimeout(150);
    check(
      /Build up land · \d+ tiles · \$/.test(await p.textContent('#status')),
      'dragging shows the tiles and the cost',
    );
    await p.mouse.up();
    await p.waitForTimeout(400);
    const after = await p.evaluate(({ x, y }) => {
      const m = window.wakeline,
        s = m.state;
      return { d: s.depth[m.Sim.idx(x, y)], money: s.money };
    }, spot);
    check(
      after.d <= 0.2 && after.money < m0,
      `the water became land (depth ${after.d.toFixed(2)}) and was paid for (${(m0 - after.money).toLocaleString()})`,
    );
    await p.screenshot({ path: shot('w-fill.png') });
    await p.keyboard.press('Escape');

    // the tide is drawn: the water stands at 0 at low water and at the drawn high-water mark half a cycle later,
    // matching the header, and ships ride at the water's height
    const tides = await p.evaluate(async () => {
      const m = window.wakeline,
        s = m.state,
        P = m.Sim.TIDE_PERIOD,
        t0 = Math.ceil(s.tick / P) * P,
        out = {};
      for (const [k, name] of [
        [0, 'low'],
        [P / 2, 'high'],
      ]) {
        s.tick = t0 + k;
        m.refreshTop();
        await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
        out[name] = { wl: m.R.wl, date: document.querySelector('#date').textContent, sn: m.Sim.springNeap(s) };
      }
      return out;
    });
    // high water is drawn at 0.3 at spring tides, less toward the neaps
    check(
      tides.low.wl < 0.01 &&
        /low water/.test(tides.low.date) &&
        tides.high.wl > 0.29 * tides.high.sn &&
        tides.high.wl <= 0.3 + 1e-6 &&
        /high water/.test(tides.high.date),
      `the water is drawn at ${tides.low.wl.toFixed(2)} at low water and ${tides.high.wl.toFixed(2)} at high water (${Math.round(tides.high.sn * 100)}% of a spring tide), as the header says`,
    );

    // an older standard-map autosave opens as the home coast, and is then saved in the new place (in a fresh
    // browser, because a page autosaves as it closes)
    const raw = check.fixture('wakeline-v3-0.2');
    const ctx2 = await b.newContext({ viewport: { width: 1366, height: 820 } });
    await ctx2.addInitScript(r => {
      if (!sessionStorage.getItem('seeded')) {
        localStorage.clear();
        localStorage.setItem('wakeline-save-v1', r);
        sessionStorage.setItem('seeded', '1');
      }
    }, raw);
    const p2 = await ctx2.newPage();
    const errs2 = watchErrors(p2);
    await p2.route('**/fonts.googleapis.com/**', r => r.abort());
    await p2.goto(GAME_URL);
    await p2.waitForTimeout(1500);
    const old = await p2.evaluate(() => {
      const s = window.wakeline.state;
      return { N: s.N, reg: !!s.regions, ships: s.ships.length, x: s.ships[0] && s.ships[0].x };
    });
    check(
      old.N === 220 && old.reg && old.ships === 4 && old.x >= 60,
      'an autosave from version 0.2 opens on the home coast with its 4 ships',
    );
    await p2.evaluate(() => window.wakeline.autosave());
    check(
      await p2.evaluate(() => !!localStorage.getItem('wakeline-save-v2')),
      'it is autosaved under the new key afterwards',
    );
    errs.push(...errs2);
    finish(errs);
    await b.close();
  },
);

await section(
  'Pirates and the coast guard in the browser: the Coast guard tray buys a ship from a click on the water, the inspector shows coast guard ships, pirate boats and a held ship with its price, paying it frees the ship, and the Harbour board lists the towns losing patience. Also checks that the boats are drawn without errors.',
  async () => {
    // Pirates and the coast guard in the browser: the Coast guard tray buys a ship from a click on the water, the
    // inspector shows coast guard ships, pirate boats and a held ship with its price, paying it frees the ship, and the
    // Harbour board lists the towns losing patience. Also checks that the boats are drawn without errors.

    const b = await launch(),
      errs = [];
    const frames = (p, n = 2) =>
      p.evaluate(
        n =>
          new Promise(r => {
            let k = 0;
            const f = () => (++k >= n ? r() : requestAnimationFrame(f));
            requestAnimationFrame(f);
          }),
        n,
      );
    const p = await b.newPage({ viewport: { width: 1366, height: 800 } });
    watchErrors(p, errs);
    await p.route('**/fonts.googleapis.com/**', r => r.abort());
    await p.goto(GAME_URL);
    await p.waitForTimeout(800);

    // a cargo route with a pirate town beside it, and a raid
    const info = await p.evaluate(() => {
      const W = window.wakeline,
        S = W.Sim,
        s = S.create(5);
      W.start(s);
      document.querySelector('#modal').hidden = true;
      W.ui.modal = null;
      W.ui.guideKey = null;
      const g = s.suggest,
        c = g.cargo;
      const ca = S.build(s, 'cargoterm', c.ax, c.ay).term,
        cb = S.build(s, 'cargoterm', c.bx, c.by).term;
      S.build(s, 'depot', g.yx, g.yy);
      if (c.yx != null) S.build(s, 'depot', c.yx, c.yy);
      const r = S.createRoute(s, [ca.id, cb.id], c.ship).route;
      S.buyShip(s, r.id);
      S.buyShip(s, r.id);
      s.money = 5e6;
      s.month = 30;
      const mid = { x: (ca.x + cb.x) / 2, y: (ca.y + cb.y) / 2 },
        t = s.towns
          .slice()
          .sort((a, b) => Math.hypot(a.x - mid.x, a.y - mid.y) - Math.hypot(b.x - mid.x, b.y - mid.y))[0];
      t.misses = 5;
      S.piratesMonthly(s);
      const v = s.ships[0],
        pb = s.pirates[0];
      v.state = 'sail';
      v.cargo = [{ c: 'fish', amt: 90, from: ca.id, tick: s.tick }];
      pb.x = v.x;
      pb.y = v.y;
      S.attack(s, pb, v);
      document.querySelector('#speed [data-v="p"]').click();
      return { town: t.name, harbour: t.harbour, held: v.id, price: v.seized && v.seized.price, pirate: pb.id };
    });
    check(info.price > 0, `a pirate boat from ${info.town} holds a ship for $${info.price}`);

    // the held ship's inspector: the price, and paying it
    await p.evaluate(id => window.wakeline.select({ ship: id }), info.held);
    await frames(p, 3);
    const held = await p.evaluate(() => ({
      text: document.querySelector('#panel').innerText,
      btn: !!document.querySelector('#ransom'),
    }));
    check(
      /Held by pirates from/.test(held.text) && held.btn,
      'the inspector says the ship is held and offers to pay for it',
    );
    await p.screenshot({ path: shot('b11-held.png') });
    const m0 = await p.evaluate(() => window.wakeline.state.money);
    await p.click('#ransom');
    await frames(p, 3);
    const paid = await p.evaluate(
      ([id, m0]) => {
        const s = window.wakeline.state,
          sh = s.ships.find(x => x.id === id);
        return { free: !sh.seized, cost: Math.round(m0 - s.money) };
      },
      [info.held, m0],
    );
    check(paid.free && paid.cost === info.price, `paying $${paid.cost} frees it`);

    // the pirate boat's inspector
    await p.evaluate(id => window.wakeline.select({ boat: id }), info.pirate);
    await frames(p, 3);
    const pt = await p.evaluate(() => document.querySelector('#panel').innerText);
    check(
      /Pirate boat/.test(pt) && new RegExp(info.town).test(pt),
      'a pirate boat can be inspected: where it is from and what it is doing',
    );

    // the Coast guard tray: pick a tender, click the pirate town's water, buy it
    await p.evaluate(() => {
      const W = window.wakeline;
      W.openPanel(null);
    });
    await p.click('#tools [data-cat="guard"]');
    await frames(p, 2);
    const cards = await p.evaluate(() => [...document.querySelectorAll('#tray .tc b')].map(b => b.textContent));
    check(
      cards.join() === 'Tender,Cutter,Patrol boat',
      'the Coast guard tray offers ' + cards.join(', ') + ', weakest first',
    );
    await p.evaluate(() => [...document.querySelectorAll('#tray .tc')][0].click());
    await frames(p, 2);
    const at = await p.evaluate(h => {
      const W = window.wakeline,
        N = W.state.N,
        x = (h % N) + 0.5,
        y = Math.floor(h / N) + 0.5,
        c = W.R.cam;
      c.x = x;
      c.z = y;
      c.dist = 20;
      return { x, y };
    }, info.harbour);
    await frames(p, 4);
    const pt2 = await p.evaluate(a => {
      const W = window.wakeline,
        v = W.R.project(a.x, W.R.wl || 0, a.y);
      return [v.x, v.y];
    }, at);
    await p.mouse.click(pt2[0], pt2[1]);
    await frames(p, 2);
    const tray = await p.evaluate(() => ({
      side: (document.querySelector('#tray .trayside') || {}).innerText || '',
      enabled: !document.querySelector('#gfin').disabled,
    }));
    check(
      /Patrol around/.test(tray.side) && tray.enabled,
      'a click on open water sets a patrol: ' + tray.side.split('\n')[0],
    );
    await p.screenshot({ path: shot('b11-tray.png') });
    const before = await p.evaluate(() => window.wakeline.state.guards.filter(g => !g.owner).length);
    await p.click('#gfin');
    await frames(p, 3);
    const bought = await p.evaluate(() => {
      const W = window.wakeline,
        g = W.state.guards.filter(x => !x.owner);
      return { n: g.length, sel: W.ui.sel && W.ui.sel.boat, text: document.querySelector('#panel').innerText };
    });
    check(
      bought.n === before + 1 && bought.sel && /Patrolling/.test(bought.text) && /Sell/.test(bought.text),
      'Buy puts a tender on the water and opens its inspector',
    );

    // it shows in the fleet, and the board lists the town losing patience
    await p.evaluate(() => window.wakeline.openPanel('fleet'));
    await frames(p, 2);
    const fleet = await p.evaluate(() => document.querySelector('#panel').innerText);
    check(/Coast guard/.test(fleet) && /Tender 1/.test(fleet), 'the Fleet panel lists coast guard ships');
    await p.evaluate(() => window.wakeline.openPanel('board'));
    await frames(p, 2);
    const board = await p.evaluate(() => document.querySelector('#panel').innerText);
    check(
      /Towns losing patience/.test(board) &&
        new RegExp(info.town + ': 5 missed').test(board) &&
        /pirates: \d boat/.test(board),
      'the Harbour board lists the towns losing patience, and which have pirates',
    );

    // run a while with the boats drawn: no errors
    await p.evaluate(() => {
      window.wakeline.openPanel(null);
      document.querySelector('#speed [data-v="4"]').click();
    });
    await p.waitForTimeout(3000);
    await p.screenshot({ path: shot('b11-running.png') });
    finish(errs);
    await b.close();
  },
);

await section(
  "Changing coasts in the page: the New sea switches, the Sea defences tray (preview, building one by clicking the map, demolishing it), the inspector for a stack and a defence, the Coastal change overlay, the Harbour board's coast section, the top bar's spring and neap tides, and the water drawn higher up an inlet.",
  async () => {
    // Changing coasts in the page: the New sea switches, the Sea defences tray (preview, building one by clicking the
    // map, demolishing it), the inspector for a stack and a defence, the Coastal change overlay, the Harbour board's
    // coast section, the top bar's spring and neap tides, and the water drawn higher up an inlet.

    const b = await launch(),
      errs = [];
    const ctx = await b.newContext({ viewport: { width: 1366, height: 800 } });
    await ctx.route('**/fonts.googleapis.com/**', r => r.abort());
    const p = await ctx.newPage();
    watchErrors(p, errs);
    await p.goto(GAME_URL);
    await ready(p, errs);
    await p.evaluate(() => {
      document.querySelector('#modal').hidden = true;
      window.wakeline.ui.modal = null;
      window.wakeline.ui.paused = true;
    });
    const frames = n =>
      p.evaluate(
        n =>
          new Promise(r => {
            let k = 0;
            const f = () => (++k >= n ? r() : requestAnimationFrame(f));
            requestAnimationFrame(f);
          }),
        n,
      );

    // ---- New sea: both switches on by default; a company started with erosion off has it off, and the choice is remembered
    await p.evaluate(() => window.wakeline.openPanel('menu'));
    await frames(2);
    const sw = await p.evaluate(() => ({
      silt: document.querySelector('#msilt').checked,
      eros: document.querySelector('#meros').checked,
      atoll: [...document.querySelectorAll('#mcoast option')].some(o => o.value === 'atoll'),
    }));
    check(
      sw.silt && sw.eros && sw.atoll,
      'New sea offers silt and erosion, both on to start with, and the atoll coast',
    );
    await p.evaluate(() => {
      document.querySelector('#seed').value = 4;
      document.querySelector('#meros').checked = false;
      document.querySelector('#nw').click();
    });
    await replaceIfAsked(p);
    await frames(2);
    const off = await p.evaluate(() => ({
      c: window.wakeline.state.coastal,
      kept: JSON.parse(localStorage.getItem('wakeline-coastal')),
    }));
    check(
      off.c.silt && !off.c.erosion && off.kept.erosion === false,
      'a company started with erosion off has it off, and the next New sea remembers the choice',
    );

    // ---- a company on the mixed coast, for the defences
    const site = await p.evaluate(() => {
      const W = window.wakeline,
        S = W.Sim,
        s = S.create(1);
      s.money = 5e6;
      s.month = 6;
      s.regions.owned = [...new Set(S.REGION_GRID)];
      W.start(s);
      W.ui.paused = true;
      document.querySelector('#modal').hidden = true;
      W.ui.modal = null; // the welcome that New sea opened
      const g = s.suggest;
      for (let r = 2; r < 12; r++)
        for (let dy = -r; dy <= r; dy++)
          for (let dx = -r; dx <= r; dx++) {
            const x = g.ax + dx,
              y = g.ay + dy;
            if (!S.defenceCheck(s, 'seawall', x, y)) return { x, y };
          }
      return null;
    });
    // the tray
    await p.evaluate(() => {
      const b = [...document.querySelectorAll('#tools [data-cat]')].find(e => e.dataset.cat === 'defence');
      b.click();
    });
    await frames(2);
    const cards = await p.evaluate(
      () =>
        [...document.querySelectorAll('#tray .card, #tray button')]
          .map(e => e.textContent)
          .filter(t => /Seawall|Groin|Breakwater/.test(t)).length,
    );
    check(cards >= 3, 'the Sea defences tray offers a seawall, a groin and a breakwater');
    await p.evaluate(() => window.wakeline.setTool({ kind: 'defence', arg: 'seawall' }));
    // point at the site, then click it
    await p.evaluate(({ x, y }) => {
      const R = window.wakeline.R;
      Object.assign(R.cam, { x: x + 0.5, z: y + 0.5, dist: 22, pitch: 1.1, yaw: -0.4 });
    }, site);
    await frames(3);
    const xy = await p.evaluate(({ x, y }) => {
      const R = window.wakeline.R,
        v = R.project(x + 0.5, R.hAt(x + 0.5, y + 0.5), y + 0.5);
      return [v.x, v.y];
    }, site);
    await p.mouse.move(xy[0], xy[1]);
    await frames(2);
    const status = await p.evaluate(() => document.querySelector('#status').textContent);
    check(
      /Seawall · \$8,000/.test(status),
      'pointing at the shore with the seawall shows what it costs: ' + status.split('|')[0].trim(),
    );
    await p.mouse.click(xy[0], xy[1]);
    await frames(2);
    const wall = await p.evaluate(() => (window.wakeline.state.defences || [])[0] || null);
    check(wall && wall.type === 'seawall', `clicking the shore builds a seawall there (${wall && wall.name})`);
    // the inspector, then demolish from it
    await p.evaluate(w => {
      const W = window.wakeline;
      W.setTool({ kind: 'inspect' });
      W.select({ x: w.x, y: w.y });
    }, wall);
    await frames(2);
    const insp = await p.evaluate(() => document.querySelector('#panel').textContent);
    check(
      /Seawall/.test(insp) && /down-drift/.test(insp),
      'the inspector explains the seawall, and its cost to the beaches down-drift',
    );
    await p.click('#ddemo');
    await frames(2);
    check(await p.evaluate(() => window.wakeline.state.defences.length === 0), 'and demolishes it');

    // ---- the coast's first erosion: the overlay, the board, the status line
    const marked = await p.evaluate(() => {
      const W = window.wakeline,
        S = W.Sim,
        s = W.state;
      s.month = 119;
      for (let k = 0; k < S.TPD * S.DPM; k++) S.tick(s);
      W.setOverlay('coast');
      const e = s.erode[0];
      return e ? { x: e.i % s.N, y: (e.i / s.N) | 0, n: s.erode.length } : null;
    });
    check(
      marked && marked.n > 0,
      `January of the eleventh year: ${marked && marked.n} stretches of shore are marked for the sea`,
    );
    const legend = await p.evaluate(() => document.querySelector('#legend').textContent);
    check(
      /Coastal change/.test(legend) && /shore the sea takes/.test(legend),
      'the Coastal change overlay has its legend',
    );
    await p.evaluate(({ x, y }) => {
      const W = window.wakeline;
      Object.assign(W.R.cam, { x: x + 0.5, z: y + 0.5, dist: 24, pitch: 1.0, yaw: -0.5 });
    }, marked);
    await frames(3);
    await p.screenshot({ path: shot('coast-overlay.png') });
    const mxy = await p.evaluate(({ x, y }) => {
      const R = window.wakeline.R,
        v = R.project(x + 0.5, R.hAt(x + 0.5, y + 0.5), y + 0.5);
      return [v.x, v.y];
    }, marked);
    await p.mouse.move(mxy[0], mxy[1]);
    await frames(2);
    check(
      /lost to the sea in Jan 2037/.test(await p.evaluate(() => document.querySelector('#status').textContent)),
      'pointing at a marked shore says when the sea takes it',
    );
    await p.evaluate(() => window.wakeline.openPanel('board'));
    await frames(2);
    check(
      /The coast/.test(await p.evaluate(() => document.querySelector('#panel').textContent)),
      'the Harbour board has a section on the coast',
    );
    await p.evaluate(() => {
      const W = window.wakeline;
      W.openPanel(null);
      W.setOverlay(null);
    });

    // ---- the top bar names spring and neap tides
    const bar = await p.evaluate(() => {
      const W = window.wakeline,
        s = W.state,
        out = [];
      for (const day of [0, 7.5]) {
        s.tick = Math.round(day * W.Sim.TPD) + 10;
        W.refreshTop();
        out.push(document.querySelector('#date').textContent);
      }
      return out;
    });
    check(
      /spring tides/.test(bar[0]) && /neap tides/.test(bar[1]),
      `the top bar names spring and neap tides (${bar.map(t => t.split(' · ').pop()).join(', ')})`,
    );

    // ---- a fjord inlet's water stands higher than the open sea's at high water, and a stack is explained
    const water = await p.evaluate(() => {
      const W = window.wakeline,
        S = W.Sim,
        s = S.create(3, { coast: 'fjords' });
      W.start(s);
      W.ui.paused = true;
      s.tick = 10;
      W.R.sync(s, true);
      let bi = 0;
      for (let i = 0; i < s.tideAmp.length; i++) if (s.tideAmp[i] > s.tideAmp[bi]) bi = i;
      const R = W.R;
      R.draw(s, 0, 1);
      const a = R.depthData[bi * 4 + 3];
      let st = -1;
      for (let i = 0; i < s.stack.length; i++)
        if (s.stack[i]) {
          st = i;
          break;
        }
      return { amp: S.ampAt(s, bi), alpha: a, stack: st >= 0 ? { x: st % s.N, y: (st / s.N) | 0 } : null };
    });
    check(
      water.amp > 1.5 && water.alpha > 100,
      `the depth texture carries the inlet's tide factor (${water.amp.toFixed(2)}) for drawing its water higher`,
    );
    if (water.stack) {
      await p.evaluate(st => window.wakeline.select(st), water.stack);
      await frames(2);
      check(
        /Sea stack/.test(await p.evaluate(() => document.querySelector('#panel').textContent)),
        'clicking a sea stack explains it',
      );
    }
    finish(errs);
    await b.close();
  },
);
