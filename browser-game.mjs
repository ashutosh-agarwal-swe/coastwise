// The game in the page: a company from first build to routes, rivals and seasons, the sandbox, the inspector, overlays, locks, orders and scenarios.
// A section that throws is reported as a failure, its browsers are closed, and
// the next one still runs.
import {
  GAME_URL,
  check,
  finish,
  launch,
  section,
  shot,
  watchErrors,
  replaceIfAsked,
  settled,
} from './lib/browser.mjs';

await section(
  'A company built and run in the page: terminals, a route clicked on the map, a save code, deliveries',
  async () => {
    const b = await launch();
    const p = await (await b.newContext({ viewport: { width: 1366, height: 820 } })).newPage();
    const errs = watchErrors(p);
    // wait for n drawn frames, so the camera and picking reflect the last change
    const frames = (pg, n) => settled(pg, n);
    await p.route('**/fonts.googleapis.com/**', r => r.abort());
    await p.goto(GAME_URL);
    await p.waitForTimeout(1500);
    await p.screenshot({ path: shot('1-welcome.png') });
    await p.click('#wc');
    // a fixed seed so the run is repeatable
    await p.evaluate(() => window.wakeline.start(window.wakeline.Sim.create(777)));
    await p.waitForTimeout(500);
    await p.evaluate(() => {
      const c = window.wakeline.R.cam;
      c.x = 50;
      c.z = 50;
      c.dist = 120;
      c.pitch = 1.1;
    });
    await p.waitForTimeout(600);
    await p.screenshot({ path: shot('2-map.png') });
    // build terminals and a shipyard through the API, as the scripted company does
    const setup = await p.evaluate(() => {
      const { Sim } = window.wakeline,
        s = window.wakeline.state;
      const site = (o, type, minDepth, other) => {
        let best = null,
          bd = 1e9;
        for (let dy = -6; dy <= 6; dy++)
          for (let dx = -6; dx <= 6; dx++) {
            const x = o.x + dx,
              y = o.y + dy;
            if (Sim.placeCheck(s, type, x, y)) continue;
            const b = Sim.berthFor(s, x, y);
            if (s.depth[b] < minDepth) continue;
            if (other != null && !Sim.findPath(s, b, other, minDepth >= 2 ? 2 : 1)) continue;
            const d = Math.hypot(dx, dy);
            if (d < bd && d <= (Sim.BUILD[type].radius || 3) + 1) {
              bd = d;
              best = [x, y];
            }
          }
        return best;
      };
      const towns = [...s.towns].sort((a, b) => b.pop - a.pop);
      const out = { routes: [] };
      for (let i = 0; i < towns.length && out.routes.length < 2; i++)
        for (let j = i + 1; j < towns.length && out.routes.length < 2; j++) {
          const a = towns[i],
            b2 = towns[j];
          const d = Math.hypot(a.x - b2.x, a.y - b2.y);
          if (d < 15 || d > 60) continue;
          const pa = site(a, 'paxterm', 2);
          if (!pa) continue;
          const ta = Sim.build(s, 'paxterm', ...pa).term;
          const pb = site(b2, 'paxterm', 2, ta.berth);
          if (!pb) {
            Sim.demolish(s, ta.id);
            continue;
          }
          const tb = Sim.build(s, 'paxterm', ...pb).term;
          if (!s.terms.some(t => t.type === 'depot' && Sim.findPath(s, t.berth, ta.berth, 2))) {
            const pd = site(a, 'depot', 2, ta.berth);
            if (pd) Sim.build(s, 'depot', ...pd);
          }
          out.routes.push([ta.id, tb.id, a.name, b2.name]);
        }
      const rig = s.inds.find(o => o.type === 'oilrig'),
        ref = s.inds.find(o => o.type === 'refinery');
      if (rig && ref) {
        const rt = Sim.termById(s, rig.term);
        const pr = site(ref, 'cargoterm', 2, rt.berth);
        if (pr) {
          const tr = Sim.build(s, 'cargoterm', ...pr).term;
          if (!s.terms.some(t => t.type === 'depot' && Sim.findPath(s, t.berth, rt.berth, 2))) {
            const pd = site(ref, 'depot', 2, rt.berth);
            if (pd) Sim.build(s, 'depot', ...pd);
          }
          out.oil = [rt.id, tr.id, rt.x, rt.y, tr.x, tr.y];
        }
      }
      out.money = s.money;
      return out;
    });
    console.log('setup', JSON.stringify(setup));
    check(setup.routes.length >= 1, 'terminals and a shipyard build through the API');
    // open the first passenger route with real clicks: the route tool, then each terminal tile
    // a point on screen over the tile, where the map itself (not a panel or the tray) takes the click
    const screenOf = async (tx, ty) =>
      p.evaluate(
        ([tx, ty]) => {
          const m = window.wakeline;
          for (let sy = 60; sy < 800; sy += 3)
            for (let sx = 0; sx < 1366; sx += 3) {
              const t = m.R.pick(m.state, sx, sy);
              if (t && t.x === tx && t.y === ty) {
                const el = document.elementFromPoint(sx + 1, sy + 1);
                if (el && el.id === 'gl') return [sx + 1, sy + 1];
              }
            }
          return null;
        },
        [tx, ty],
      );
    const r0 = setup.routes[0];
    const pos = await p.evaluate(
      ids =>
        ids.map(id => {
          const t = window.wakeline.Sim.termById(window.wakeline.state, id);
          return [t.x, t.y];
        }),
      [r0[0], r0[1]],
    );
    await p.click('[data-cat="route"]');
    await p.click('#tray .tc >> nth=2'); // coastal ferry
    // frame both terminals where the map itself takes the click (clear of the top bar, panels and the route tray)
    let framed = false;
    for (const zoom of [1.6, 2, 2.5, 3]) {
      for (const shift of [0, 0.15, -0.15, 0.3, -0.3]) {
        await p.evaluate(
          ([a, b, zoom, shift]) => {
            const c = window.wakeline.R.cam,
              span = Math.hypot(a[0] - b[0], a[1] - b[1]) + 6;
            c.x = (a[0] + b[0]) / 2;
            c.z = (a[1] + b[1]) / 2 + span * shift;
            c.dist = Math.max(40, span * zoom);
            c.pitch = 1.5;
            c.yaw = 0;
          },
          [...pos, zoom, shift],
        );
        await frames(p, 2);
        if ((await screenOf(...pos[0])) && (await screenOf(...pos[1]))) {
          framed = true;
          break;
        }
      }
      if (framed) break;
    }
    const clicked = [];
    for (const t of pos) {
      const sp = await screenOf(...t);
      clicked.push(!!sp);
      if (!sp) {
        console.log('terminal off screen', t);
        continue;
      }
      await p.mouse.move(...sp);
      await p.waitForTimeout(60);
      await p.mouse.click(...sp);
    }
    check(clicked.every(Boolean), 'both terminals of the first route are on screen to click');
    await p.waitForTimeout(200);
    await p.screenshot({ path: shot('3-route-draft.png') });
    await p.keyboard.press('Enter');
    await p.waitForTimeout(300);
    console.log(
      'after route tool: routes',
      await p.evaluate(() =>
        window.wakeline.state.routes.map(
          r => r.name + ' ships ' + window.wakeline.state.ships.filter(x => x.route === r.id).length,
        ),
      ),
    );
    // the route made by those clicks, and its first ship (bought from the route editor), must exist before the API takes over
    const clickedRoute = await p.evaluate(
      ids => {
        const s = window.wakeline.state,
          r = s.routes.find(q => q.stops.length === 2 && q.stops.includes(ids[0]) && q.stops.includes(ids[1]));
        return r ? { id: r.id, ships: s.ships.filter(x => x.route === r.id).length } : null;
      },
      [r0[0], r0[1]],
    );
    check(
      clickedRoute && clickedRoute.ships >= 1,
      'the route clicked on the map exists, with its first ship: ' + JSON.stringify(clickedRoute),
    );
    // the rest through the API, then let time run
    await p.evaluate(setup => {
      const { Sim } = window.wakeline,
        s = window.wakeline.state;
      if (setup.routes[1]) {
        const r = Sim.createRoute(s, setup.routes[1].slice(0, 2), 'coastferry');
        if (r.ok) Sim.buyShip(s, r.route.id);
      }
      if (setup.oil) {
        const r = Sim.createRoute(s, setup.oil.slice(0, 2), 'coaster');
        if (r.ok) {
          Sim.buyShip(s, r.route.id);
          Sim.buyShip(s, r.route.id);
        }
      }
      for (const r of s.routes) Sim.buyShip(s, r.id);
      for (let k = 0; k < 300 * 14; k++) Sim.tick(s);
    }, setup);
    await p.keyboard.press('Escape');
    const shipPos = await p.evaluate(() => {
      const s = window.wakeline.state;
      const sh = s.ships.find(x => x.state === 'sail') || s.ships[0];
      return sh ? [sh.x, sh.y] : null;
    });
    await p.evaluate(sp => {
      const c = window.wakeline.R.cam;
      c.x = sp[0];
      c.z = sp[1];
      c.dist = 14;
      c.pitch = 0.55;
      c.yaw = 0.7;
    }, shipPos);
    await p.waitForTimeout(900);
    await p.screenshot({ path: shot('4-ship-close.png') });
    await p.evaluate(() => {
      const c = window.wakeline.R.cam;
      c.dist = 45;
      c.pitch = 0.85;
    });
    await p.click('[data-panel="routes"]');
    await p.waitForTimeout(500);
    await p.screenshot({ path: shot('5-routes.png') });
    await p.click('[data-panel="finance"]');
    await p.waitForTimeout(300);
    await p.screenshot({ path: shot('6-finance.png') });
    await p.click('[data-panel="board"]');
    await p.click('[data-panel="fleet"]');
    await p.click('[data-panel="menu"]');
    for (const o of ['depth', 'catchment', 'demand', 'profit']) {
      await p.selectOption('#ovl', o);
      await p.waitForTimeout(150);
    }
    await p.selectOption('#ovl', 'depth');
    await p.evaluate(() => {
      const c = window.wakeline.R.cam;
      c.dist = 110;
      c.pitch = 1.2;
      c.x = 50;
      c.z = 50;
    });
    await p.waitForTimeout(400);
    await p.screenshot({ path: shot('7-depth.png') });
    await p.selectOption('#ovl', '');
    // inspector on a terminal and a ship, dredge drag, build click
    const tpos = await p.evaluate(() => {
      const s = window.wakeline.state;
      const t = s.terms.find(x => x.type === 'paxterm');
      return [t.x, t.y];
    });
    await p.evaluate(tp => {
      const c = window.wakeline.R.cam;
      c.x = tp[0];
      c.z = tp[1];
      c.dist = 22;
      c.pitch = 0.8;
      c.yaw = -0.4;
      window.wakeline.select({ x: tp[0], y: tp[1] });
    }, tpos);
    await p.waitForTimeout(500);
    await p.screenshot({ path: shot('8-terminal.png') });
    await p.evaluate(() => {
      const s = window.wakeline.state;
      window.wakeline.select({ ship: s.ships[0].id });
    });
    await p.waitForTimeout(300);
    // save code round trip
    await p.click('[data-panel="menu"]');
    await p.click('#mk');
    await p.waitForFunction(() => document.querySelector('#code').value.length > 10);
    const before = await p.evaluate(() => [
      window.wakeline.state.ships.length,
      Math.round(window.wakeline.state.money),
    ]);
    await p.click('#ld');
    await replaceIfAsked(p);
    await p.waitForTimeout(500);
    const after = await p.evaluate(() => [window.wakeline.state.ships.length, Math.round(window.wakeline.state.money)]);
    console.log('save code', await p.$eval('#code', e => e.value.length), 'before', before, 'after', after);
    check(before[0] === after[0], 'save code round trip keeps the fleet');
    const st = await p.evaluate(() => {
      const s = window.wakeline.state;
      return {
        money: Math.round(s.money),
        ships: s.ships.length,
        delivered: s.delivered,
        last: s.last && s.last.profit,
        states: s.ships.map(x => x.state).join(','),
      };
    });
    console.log('state', JSON.stringify(st));
    check(st.ships >= 1 && st.delivered > 0, 'ships deliver cargo: ' + JSON.stringify(st));
    const fps = await p.evaluate(
      () =>
        new Promise(r => {
          let n = 0;
          const t0 = performance.now();
          const f = () => {
            n++;
            if (performance.now() - t0 < 2000) requestAnimationFrame(f);
            else r(n / 2);
          };
          requestAnimationFrame(f);
        }),
    );
    console.log('fps (software GL)', fps);
    finish(errs);
    await b.close();
  },
);

await section('Phase 3 and 4 in the browser: rivals drawn and listed, seasons, storms, the large sea.', async () => {
  // Phase 3 and 4 in the browser: rivals drawn and listed, seasons, storms, the large sea.
  const b = await launch();
  const p = await (await b.newContext({ viewport: { width: 1366, height: 820 } })).newPage();
  const errs = watchErrors(p);
  await p.route('**/fonts.googleapis.com/**', r => r.abort());
  await p.goto(GAME_URL);
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(1200);
  await p.click('#wc');
  const out = await p.evaluate(() => {
    const { Sim } = window.wakeline;
    window.wakeline.start(Sim.create(777));
    const s = window.wakeline.state;
    s.money = 5e6;
    const site = (o, type, minDepth, other) => {
      let best = null,
        bd = 1e9;
      for (let dy = -6; dy <= 6; dy++)
        for (let dx = -6; dx <= 6; dx++) {
          const x = o.x + dx,
            y = o.y + dy;
          if (Sim.placeCheck(s, type, x, y)) continue;
          const b = Sim.berthFor(s, x, y);
          if (s.depth[b] < minDepth) continue;
          if (other != null && !Sim.findPath(s, b, other, 2)) continue;
          const d = Math.hypot(dx, dy);
          if (d < bd && d <= (Sim.BUILD[type].radius || 3) + 1) {
            bd = d;
            best = [x, y];
          }
        }
      return best;
    };
    const terms = [];
    for (const t of [...s.towns].sort((a, b) => b.pop - a.pop)) {
      const q = site(t, 'paxterm', 2, terms[0] && terms[0].berth);
      if (q) terms.push(Sim.build(s, 'paxterm', ...q).term);
      if (terms.length >= 4) break;
    }
    const pd = site(
      s.towns.find(t => Math.hypot(t.x - terms[0].x, t.y - terms[0].y) < 8) || terms[0],
      'depot',
      2,
      terms[0].berth,
    );
    if (pd) Sim.build(s, 'depot', ...pd);
    const r = Sim.createRoute(s, [terms[0].id, terms[1].id], 'coastferry');
    for (let k = 0; k < 3; k++) Sim.buyShip(s, r.route.id);
    s.month = 34; // past the gentle start
    for (let k = 0; k < Sim.TPD * Sim.DPM * 14; k++) Sim.tick(s);
    const c = window.wakeline.R.cam;
    const t0 = terms[0];
    c.x = t0.x;
    c.z = t0.y;
    c.dist = 45;
    c.pitch = 1.0;
    return {
      terms: terms.length,
      rivals: s.rivals.map(r => r.name + ':' + r.routes.length),
      rivalShips: s.rivalShips.length,
      fees: s.last && s.last.fees,
      share: (Sim.marketShare(s) ?? 1).toFixed(2),
      season: Sim.seasonName(s),
    };
  });
  console.log('rivals', JSON.stringify(out));
  check(
    out.rivals.length > 0 && out.rivalShips > 0,
    'a rival line starts after the gentle start: ' + JSON.stringify(out),
  );
  await p.waitForTimeout(700);
  await p.screenshot({ path: shot('p3-rivals.png') });
  await p.click('[data-panel="finance"]');
  await p.waitForTimeout(300);
  await p.screenshot({ path: shot('p3-finance.png') });
  await p.evaluate(() => {
    const s = window.wakeline.state;
    s.month = Math.floor(s.month / 12) * 12 + 13;
    s.storm = 3;
    window.wakeline.openPanel(null);
  });
  await p.waitForTimeout(700);
  await p.screenshot({ path: shot('p3-winter-storm.png') });
  console.log('date', await p.textContent('#date'));
  check((await p.textContent('#date')).includes('winter'), 'the date shows the season');
  await p.evaluate(() => {
    const W = window.wakeline;
    W.ui.holdAutosave = true;
    localStorage.clear();
    localStorage.setItem('wakeline-size', '160');
  }); // no saved company, so the page starts a new one
  await p.reload();
  await p.waitForTimeout(2500);
  console.log(
    'large',
    JSON.stringify(
      await p.evaluate(() => ({
        N: window.wakeline.Sim.N,
        towns: window.wakeline.state.towns.length,
        inds: window.wakeline.state.inds.length,
      })),
    ),
  );
  check(
    await p.evaluate(() => window.wakeline.Sim.N === 220 && !window.wakeline.state.regions),
    'someone who picked the large map before regions gets the open sea, at 220 x 220',
  );
  await p.screenshot({ path: shot('p4-large.png') });
  await p.evaluate(() => localStorage.setItem('wakeline-size', '100'));
  // a save code or a map seed left in session storage by anything else on the same domain is ignored: either used to replace
  // the saved company, with no copy kept
  {
    const was = await p.evaluate(async () => {
      const W = window.wakeline;
      W.autosave();
      sessionStorage.setItem('wakeline-pending-code', await W.makeCode(W.Sim.create(77)));
      sessionStorage.setItem('wakeline-new-seed', '78');
      return W.state.seed;
    });
    await p.reload();
    await p.waitForTimeout(2500);
    check(
      await p.evaluate(was => window.wakeline.state.seed === was && was !== 77 && was !== 78, was),
      'a save code or map seed planted in session storage is ignored at start, and the saved company opens',
    );
  }
  // New sea: pick a kind of coast; the choice is described, remembered and shown in the Company panel
  await p.evaluate(() => {
    localStorage.setItem('wakeline-map', 'regions');
    const m = document.querySelector('#modal');
    if (!m.hidden) {
      window.wakeline.ui.modal = null;
      m.hidden = true;
    }
    window.wakeline.openPanel('menu');
  });
  await p.waitForTimeout(300);
  await p.selectOption('#mcoast', 'reef');
  check(/barrier reef/.test(await p.textContent('#coastblurb')), 'choosing a coast shows what it is like');
  await p.fill('#seed', '4');
  await p.click('#nw');
  await replaceIfAsked(p);
  await p.waitForTimeout(2500);
  await p.evaluate(() => {
    const m = document.querySelector('#modal');
    if (!m.hidden) {
      window.wakeline.ui.modal = null;
      m.hidden = true;
    }
  });
  const reefSea = await p.evaluate(() => {
    const s = window.wakeline.state;
    return { coast: s.coast, reef: s.reef.reduce((n, v) => n + v, 0), kept: localStorage.getItem('wakeline-coast') };
  });
  check(
    reefSea.coast === 'reef' && reefSea.reef > 100 && reefSea.kept === 'reef',
    `a new sea is drawn as a reef coast (${reefSea.reef} reef tiles) and the choice is kept for next time`,
  );
  await p.evaluate(() => {
    const m = document.querySelector('#modal');
    if (!m.hidden) {
      window.wakeline.ui.modal = null;
      m.hidden = true;
    }
    window.wakeline.openPanel('menu');
  });
  await p.waitForTimeout(300);
  check(/This sea: Reef coast, regions/.test(await p.textContent('#coastnow')), 'the Company panel names the coast');
  await p.evaluate(() => {
    const W = window.wakeline;
    W.openPanel(null);
    const s = W.state,
      i = s.reef.findIndex(v => v);
    W.R.cam.x = i % s.N;
    W.R.cam.z = (i / s.N) | 0;
    W.R.cam.dist = 40;
  });
  await p.waitForTimeout(800);
  await p.screenshot({ path: shot('p5-reef.png') });
  const cards = async cat =>
    p.evaluate(c => {
      const W = window.wakeline;
      W.ui.cat = c;
      W.setTool({ kind: 'inspect' });
      W.renderToolbar();
      return [...document.querySelectorAll('#tray .tc b')].map(e => e.textContent);
    }, cat);
  const reefStatus = await p.evaluate(() => {
    const W = window.wakeline,
      s = W.state,
      i = s.reef.findIndex(v => v);
    W.ui.hover = { x: i % s.N, y: (i / s.N) | 0 };
    W.updateStatus();
    return document.querySelector('#status').textContent;
  });
  check(
    /^Reef/.test(reefStatus),
    'pointing at a reef says so in the status line: ' + reefStatus.split('·').slice(0, 2).join('·').trim(),
  );
  const reefShips = await cards('route'),
    reefGuards = await cards('guard');
  check(
    reefShips.includes('Hovercraft') && !reefShips.includes('Ice-class barge') && !reefGuards.includes('Icebreaker'),
    'off the ice coast, the Routes tray has the hovercraft but no ice-class barge, and Coast guard no icebreaker',
  );
  await p.evaluate(() => {
    const W = window.wakeline;
    W.ui.cat = null;
    W.renderToolbar();
  });
  // northern ice: in the second winter the rivers and shallows show frozen and a held ship says so
  await p.evaluate(() => {
    const m = document.querySelector('#modal');
    if (!m.hidden) {
      window.wakeline.ui.modal = null;
      m.hidden = true;
    }
    window.wakeline.openPanel('menu');
  });
  await p.selectOption('#mcoast', 'ice');
  await p.fill('#seed', '2');
  await p.click('#nw');
  await replaceIfAsked(p);
  await p.waitForTimeout(2500);
  const ice = await p.evaluate(() => {
    const W = window.wakeline,
      s = W.state;
    s.month = 11;
    W.Sim.updateIce(s);
    const n = s.ice.reduce((a, v) => a + v, 0);
    const i = s.ice.findIndex((v, k) => v && s.kind[k] === 2);
    W.R.cam.x = i % s.N;
    W.R.cam.z = (i / s.N) | 0;
    W.R.cam.dist = 45;
    const m = document.querySelector('#modal');
    if (!m.hidden) {
      window.wakeline.ui.modal = null;
      m.hidden = true;
    }
    return n;
  });
  await p.waitForTimeout(900);
  await p.screenshot({ path: shot('p5-ice.png') });
  const iceShips = await cards('route'),
    iceGuards = await cards('guard');
  check(
    iceShips.includes('Ice-class barge') && iceGuards.includes('Icebreaker'),
    'on the ice coast, the ice-class barge and the icebreaker are for sale',
  );
  const lane = await p.evaluate(() => {
    const W = window.wakeline,
      s = W.state;
    W.ui.cat = null;
    W.renderToolbar();
    const i = s.ice.findIndex((v, k) => v && s.kind[k] === 2);
    let n = 0;
    for (let k = 0; k < 8; k++) n += W.Sim.breakIce(s, (i % s.N) + 0.5 + k, ((i / s.N) | 0) + 0.5);
    return n;
  });
  await p.waitForTimeout(900);
  await p.screenshot({ path: shot('p5-ice-lane.png') });
  check(lane > 0, `an icebreaker's lane opens the ice on the map (${lane} tiles)`);
  const iceStatus = await p.evaluate(() => {
    const W = window.wakeline,
      s = W.state,
      i = s.ice.findIndex(v => v);
    W.ui.hover = { x: i % s.N, y: (i / s.N) | 0 };
    W.updateStatus();
    return document.querySelector('#status').textContent;
  });
  check(/frozen until April/.test(iceStatus), 'pointing at frozen water says so in the status line');
  const fleet = await p.evaluate(() => {
    const W = window.wakeline,
      S = W.Sim,
      s = W.state,
      g = s.suggest;
    s.money = 1e7;
    S.build(s, 'depot', g.yx, g.yy);
    const a = S.build(s, 'paxterm', g.ax, g.ay).term;
    const r = S.buyGuard(s, 'icebreaker', { posts: [a.id] });
    W.openPanel('fleet');
    const row = [...document.querySelectorAll('#panel tr')].find(tr => /Icebreaker/.test(tr.textContent));
    return { ok: r.ok, row: row ? row.textContent : '' };
  });
  check(
    fleet.ok && /breaking ice/.test(fleet.row) && !/sunk/.test(fleet.row),
    'the Fleet panel says an icebreaker is breaking ice, not how many pirates it sank',
  );
  // the 5 × 5 Land grid fits a 320 px phone, with short prices
  await p.setViewportSize({ width: 320, height: 640 });
  await p.waitForTimeout(400);
  const grid = await p.evaluate(async () => {
    const W = window.wakeline,
      s = W.state;
    s.regions.bought = 9;
    W.openPanel('land');
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const g = document.querySelector('.rgrid'),
      pn = document.querySelector('#panel'),
      pr = pn.getBoundingClientRect();
    const cells = [...g.querySelectorAll('.rg')],
      out = cells.filter(
        c => c.getBoundingClientRect().right > pr.right + 0.5 || c.scrollWidth > c.clientWidth + 1,
      ).length;
    return {
      n: cells.length,
      out,
      scroll: pn.scrollWidth > pn.clientWidth + 1,
      price: cells.map(c => c.querySelector('small').textContent).find(x => /M$/.test(x)) || '',
    };
  });
  await p.screenshot({ path: shot('p5-land-320.png') });
  check(
    grid.n === 25 && grid.out === 0 && !grid.scroll && /^\$\d+(\.\d+)?M$/.test(grid.price),
    `on a 320 px phone all 25 regions fit the Land panel, with prices like ${grid.price}`,
  );
  await p.setViewportSize({ width: 1366, height: 820 });
  check(
    ice > 1000 && (await p.evaluate(() => window.wakeline.state.events.length >= 0)),
    `the ice shows on the map (${ice} frozen tiles)`,
  );
  await p.evaluate(() => {
    localStorage.removeItem('wakeline-coast');
    localStorage.removeItem('wakeline-map');
  });
  finish(errs);
  await b.close();
});

await section(
  'Quick wins: Sandbox mode, the industry inspector, colour-blind-safe overlays and the guaranteed deep harbour.',
  async () => {
    // Quick wins: Sandbox mode, the industry inspector, colour-blind-safe overlays and the guaranteed deep harbour.

    const b = await launch();
    const p = await (await b.newContext({ viewport: { width: 1366, height: 820 } })).newPage();
    const errs = watchErrors(p);
    await p.route('**/fonts.googleapis.com/**', r => r.abort());
    await p.goto(GAME_URL);
    await p.waitForTimeout(800);
    await p.click('#ws');
    await p.waitForTimeout(400);
    check(
      (await p.textContent('#cash')) === 'Unlimited' && /Sandbox/.test(await p.textContent('#coname')),
      'the welcome screen starts a sandbox company',
    );
    check(
      await p.evaluate(() =>
        Object.values(window.wakeline.Sim.SHIPS).every(S =>
          window.wakeline.Sim.unlockedAt(window.wakeline.state, S.unlock),
        ),
      ),
      'every ship is unlocked in sandbox',
    );
    // industry inspector on a processor and on a producer
    await p.evaluate(() => window.wakeline.start(window.wakeline.Sim.create(777)));
    await p.evaluate(() => {
      const m = window.wakeline,
        s = m.state,
        o = s.inds.find(x => x.type === 'factory');
      m.select({ x: o.x, y: o.y });
      const c = m.R.cam;
      c.x = o.x;
      c.z = o.y;
      c.dist = 30;
      return o.name;
    });
    await p.waitForTimeout(400);
    const panel = await p.textContent('#panel');
    check(
      /Takes/.test(panel) &&
        /Makes per unit/.test(panel) &&
        /Steel/.test(panel) &&
        /Buyers of goods/.test(panel) &&
        /Served by/.test(panel),
      'the factory inspector shows inputs, ratios, buyers and terminals',
    );
    check(!/NaN|undefined/.test(panel), 'the factory inspector has no NaN or undefined');
    await p.screenshot({ path: shot('w-inspector-factory.png') });
    await p.evaluate(() => {
      const m = window.wakeline,
        s = m.state,
        o = s.inds.find(x => x.type === 'mine');
      m.select({ x: o.x, y: o.y });
    });
    await p.waitForTimeout(300);
    const mine = await p.textContent('#panel');
    check(
      /Buyers of ore/.test(mine) && /Steel mill|steel mill/i.test(mine) && !/NaN|undefined/.test(mine),
      'the mine inspector says who buys its ore',
    );
    // the guaranteed deep harbour, on the depth overlay
    const deep = await p.evaluate(() => {
      const m = window.wakeline,
        g = m.Sim.mapGuarantees(m.state);
      m.openPanel(null);
      m.setOverlay('depth');
      const c = m.R.cam;
      c.x = g.deep.x;
      c.z = g.deep.y;
      c.dist = 46;
      c.pitch = 1.25;
      return g.ok;
    });
    check(deep, 'the map has a deep-water site near a town');
    await p.waitForTimeout(600);
    await p.screenshot({ path: shot('w-deep-harbour.png') });
    await p.evaluate(() => window.wakeline.setOverlay('catchment'));
    await p.waitForTimeout(400);
    const legend = await p.innerHTML('#legend');
    check(/#0072b2/.test(legend) && /#e69f00/.test(legend), 'the catchment overlay uses blue and orange');
    await p.evaluate(() => window.wakeline.setOverlay(null));
    finish(errs);
    await b.close();
  },
);

await section(
  'Version 0.2 interface: first steps, locks, route orders, fares, the chain diagram and overlay, labels for ships waiting on the tide, scenarios and sound settings.',
  async () => {
    // Version 0.2 interface: first steps, locks, route orders, fares, the chain diagram and overlay,
    // labels for ships waiting on the tide, scenarios and sound settings.

    const b = await launch();
    const p = await (await b.newContext({ viewport: { width: 1366, height: 820 } })).newPage();
    const errs = watchErrors(p);
    await p.route('**/fonts.googleapis.com/**', r => r.abort());
    // the panels redraw while the game runs unless a control in them has focus, as it does when a player clicks one
    const setCtl = (sel, v, ev = 'change') =>
      p.evaluate(
        ([sel, v, ev]) => {
          const e = document.querySelector(sel);
          e.focus();
          if (e.type === 'checkbox') e.checked = v;
          else e.value = v;
          e.dispatchEvent(new Event(ev, { bubbles: true }));
        },
        [sel, v, ev],
      );
    const closeModal = () =>
      p.evaluate(() => {
        document.querySelector('#modal').hidden = true;
        window.wakeline.ui.modal = null;
      });
    await p.goto(GAME_URL);
    await p.waitForTimeout(800);
    await p.evaluate(() => window.wakeline.start(window.wakeline.Sim.create(8)));
    await closeModal();
    await p.waitForTimeout(400);
    const g = await p.textContent('#guide');
    check(
      /passenger terminal in /i.test(g) && /marked shore/.test(g),
      'the first-steps card names a town and points at a marked shore',
    );
    await p.click('#guide button[data-cat]');
    await p.waitForTimeout(400);
    check(
      await p.evaluate(() =>
        [...document.querySelectorAll('.lbl.guide')].some(e => !e.hidden && /Build here/.test(e.textContent)),
      ),
      '"Show me" flies to the shore the map marks with "Build here"',
    );
    check(
      (await p.evaluate(() => window.wakeline.ui.cat === 'build')) && /Lock/.test(await p.textContent('#tray')),
      '"Show me" opens Build, which now has the lock',
    );
    await p.screenshot({ path: shot('w-guide.png') });
    // step 4 must name the buttons a player will actually find: Routes in the dock, the ship, then the open button
    await p.evaluate(() => {
      const m = window.wakeline,
        S = m.Sim,
        s = S.create(8);
      m.start(s);
      document.querySelector('#modal').hidden = true;
      m.ui.modal = null;
      const g = s.suggest;
      S.build(s, 'paxterm', g.ax, g.ay);
      S.build(s, 'paxterm', g.bx, g.by);
      S.build(s, 'depot', g.yx, g.yy);
      for (let k = 0; k < S.TPD; k++) S.tick(s);
      m.setTool({ kind: 'inspect' });
      m.ui.cat = null;
    });
    await p.waitForTimeout(500);
    const g4 = await p.textContent('#guide');
    check(/4 of \d/.test(g4) && /dock/.test(g4), 'step 4 says the Routes button is the one in the dock');
    await p.click('#tools [data-cat="route"]');
    await p.waitForTimeout(200);
    check(
      /Coastal ferry/.test(await p.textContent('#tray')),
      'the dock Routes button lists the Coastal ferry the hint names',
    );
    await p.click('#tray .tc:has-text("Coastal ferry")');
    await p.waitForTimeout(200);
    check(
      g4.includes('"' + (await p.textContent('#rfin')).trim() + '"'),
      'the hint quotes the open-route button exactly',
    );
    check(
      /open water/.test(await p.textContent('#trayinfo')) &&
        /Passengers only, 140 seats/.test(await p.textContent('#trayinfo')),
      'the selected ship is explained above the cards',
    );
    await p.hover('#tray .tc:has-text("Feeder ship")');
    await p.waitForTimeout(150);
    check(
      /every cargo except passengers/.test(await p.textContent('#trayinfo')),
      'pointing at the feeder ship explains what it carries and does',
    );
    await p.hover('#tray .tc:has-text("River barge")');
    await p.waitForTimeout(150);
    check(
      /cannot carry oil or fuel/.test(await p.textContent('#trayinfo')),
      'pointing at the river barge says what it cannot carry',
    );
    // pick the two guided terminals: the panel shows the profit to expect before the route opens
    await p.evaluate(() => {
      const m = window.wakeline,
        s = m.state;
      for (const t of s.terms.filter(t => t.type === 'paxterm')) m.ui.route.stops.push(t.id);
      m.renderToolbar();
    });
    await p.waitForTimeout(200);
    const est = await p.textContent('#tray .trayside');
    check(
      /About \+\$[\d,]+ a month/.test(est),
      'drawing the guided route shows a positive monthly estimate: ' + est.replace(/\s+/g, ' ').trim(),
    );
    const rb = await p.evaluate(() => {
      const r = document.querySelector('#rfin').getBoundingClientRect();
      return { l: r.left, r: r.right, w: innerWidth };
    });
    check(
      rb.l >= 0 && rb.r <= rb.w,
      'the open-route button is on screen without scrolling the ship list (' +
        Math.round(rb.r) +
        ' of ' +
        rb.w +
        ' px)',
    );
    await p.screenshot({ path: shot('w-guide-step4.png') });
    // notifications stay clear of the dock, however tall the open tray is
    await p.evaluate(() => {
      const box = document.querySelector('#toasts');
      for (const m of ['A key notification', 'Another one']) {
        const el = document.createElement('div');
        el.className = 'toast info';
        el.textContent = m;
        box.prepend(el);
      }
    });
    await p.waitForTimeout(250);
    const clash = await p.evaluate(() => {
      const d = document.querySelector('#dock').getBoundingClientRect();
      return [...document.querySelectorAll('#toasts .toast')].filter(t => {
        const r = t.getBoundingClientRect();
        return r.height && r.bottom > d.top && r.right > d.left && r.left < d.right;
      }).length;
    });
    check(clash === 0, 'notifications sit above the dock while the ship list is open');
    await p.screenshot({ path: shot('w-toasts-tray.png') });
    // a tray closes when you click the map with no tool picked
    await p.evaluate(() => {
      const m = window.wakeline;
      m.setTool({ kind: 'inspect' });
      m.ui.cat = 'build';
      m.renderToolbar();
    });
    await p.mouse.click(683, 300);
    await p.waitForTimeout(250);
    check(
      await p.evaluate(() => window.wakeline.ui.cat === null && document.querySelector('#tray').hidden),
      'clicking the map with no tool picked closes the open tray',
    );
    // opening a route puts the ship list away; so does building a terminal
    await p.evaluate(() => {
      const m = window.wakeline,
        s = m.state;
      m.ui.cat = 'route';
      m.setTool({ kind: 'route', arg: s.suggest.ship });
      m.ui.route.stops = s.terms.filter(t => t.type === 'paxterm').map(t => t.id);
      m.renderToolbar();
    });
    await p.click('#rfin');
    await p.waitForTimeout(250);
    check(
      await p.evaluate(
        () =>
          window.wakeline.ui.cat === null &&
          window.wakeline.ui.tool.kind === 'inspect' &&
          window.wakeline.state.routes.length === 1,
      ),
      'opening a route closes the ship list and goes back to inspecting',
    );
    // Building by a click on the map: the camera is moved, the frames drawn, and the click aimed at the drawn ground
    // (the renderer's height, not the simulation's). What the click hit is recorded, so a miss is told apart from a tray
    // that failed to close: the tile aimed at and the tile the renderer picks there, the element under the pointer, the
    // build's result and the tray's state.
    const built = await p.evaluate(() => {
      const m = window.wakeline,
        s = m.state,
        c = s.suggest.cargo;
      m.ui.cat = 'build';
      m.setTool({ kind: 'build', arg: 'cargoterm' });
      m.renderToolbar();
      m.openPanel(null);
      return [c.ax, c.ay];
    });
    await p.evaluate(([x, y]) => {
      const c = window.wakeline.R.cam;
      c.x = x + 0.5;
      c.z = y + 0.5;
      c.dist = 18;
    }, built);
    const drawn = () => settled(p);
    await drawn();
    await drawn();
    const aim = await p.evaluate(([x, y]) => {
      const W = window.wakeline,
        R = W.R,
        v = R.project(x + 0.5, Math.max(R.wl || 0, R.hAt(x + 0.5, y + 0.5)), y + 0.5);
      const el = document.elementFromPoint(v.x, v.y),
        t = R.pick(W.state, v.x, v.y);
      return {
        x: v.x,
        y: v.y,
        picked: t && [t.x, t.y],
        under: el ? el.id || el.tagName.toLowerCase() : null,
        terms: W.state.terms.filter(t => t.type === 'cargoterm' && !t.builtin).length,
      };
    }, built);
    await p.mouse.move(aim.x, aim.y);
    await drawn();
    await p.mouse.down();
    await p.mouse.up();
    await drawn();
    await p.waitForTimeout(150);
    const after = await p.evaluate(() => {
      const W = window.wakeline;
      return {
        terms: W.state.terms.filter(t => t.type === 'cargoterm' && !t.builtin).length,
        cat: W.ui.cat,
        trayHidden: document.querySelector('#tray').hidden,
        tool: W.ui.tool.kind,
        toast: [...document.querySelectorAll('#toasts > *')]
          .slice(-1)
          .map(e => e.innerText)
          .join(''),
      };
    });
    const diag = JSON.stringify({ aimed: built, picked: aim.picked, under: aim.under, ...after });
    check(
      aim.under === 'gl' && aim.picked && aim.picked[0] === built[0] && aim.picked[1] === built[1],
      'the click lands on the map canvas, on the tile aimed at: ' + diag,
    );
    check(after.terms === aim.terms + 1, 'clicking the marked tile builds the cargo terminal: ' + diag);
    check(
      after.cat === null && after.trayHidden && after.tool === 'inspect',
      'building a terminal closes the Build tray: ' + diag,
    );

    // a company on the first route, with a lock built
    await p.evaluate(() => {
      const m = window.wakeline,
        S = m.Sim,
        s = S.create(1, { sandbox: true });
      m.start(s);
      document.querySelector('#modal').hidden = true;
      m.ui.modal = null;
      const g = S.mapGuarantees(s),
        A = S.build(s, 'paxterm', g.route.a.x, g.route.a.y).term,
        B = S.build(s, 'paxterm', g.route.b.x, g.route.b.y).term;
      let yard = null;
      for (let dy = -8; dy <= 8 && !yard; dy++)
        for (let dx = -8; dx <= 8 && !yard; dx++) {
          const x = g.route.a.x + dx,
            y = g.route.a.y + dy;
          if (
            !S.placeCheck(s, 'depot', x, y) &&
            S.wetDepth(s.depth[S.berthFor(s, x, y)], 2) &&
            S.findPath(s, S.berthFor(s, x, y), A.berth, 2)
          )
            yard = S.build(s, 'depot', x, y);
        }
      const r = S.createRoute(s, [A.id, B.id], 'coastferry').route;
      for (let k = 0; k < 3; k++) S.buyShip(s, r.id);
      let c = -1;
      for (let i = 0; i < S.N * S.N; i++)
        if (s.rapid[i] === 1 && s.depth[i] >= 0.6) {
          c = i;
          break;
        }
      window.__lock = { x: c % S.N, y: (c / S.N) | 0 };
      for (let k = 0; k < S.TPD * 40; k++) S.tick(s);
    });
    // lock tool on the map
    const lk = await p.evaluate(() => window.__lock);
    await p.evaluate(({ x, y }) => {
      const m = window.wakeline,
        c = m.R.cam;
      c.x = x + 0.5;
      c.z = y + 0.5;
      c.dist = 14;
      c.pitch = 1.2;
      m.setTool({ kind: 'lock', arg: 0 });
    }, lk);
    await p.waitForTimeout(500);
    await p.screenshot({ path: shot('w-rapids.png') });
    const pt = await p.evaluate(({ x, y }) => window.wakeline.R.project(x + 0.5, 0, y + 0.5), lk);
    await p.mouse.move(pt.x, pt.y);
    await p.waitForTimeout(150);
    await p.mouse.down();
    await p.mouse.up();
    await p.waitForTimeout(400);
    check(
      await p.evaluate(
        ({ x, y }) =>
          window.wakeline.state.rapid[y * window.wakeline.Sim.N + x] === 2 && window.wakeline.state.locks.length === 1,
        lk,
      ),
      'clicking the rapids with the lock tool builds a lock',
    );
    await p.screenshot({ path: shot('w-lock.png') });
    await p.evaluate(({ x, y }) => {
      const m = window.wakeline;
      m.setTool({ kind: 'inspect' });
      m.select({ x, y });
    }, lk);
    await p.waitForTimeout(300);
    check(
      /lock/i.test(await p.textContent('#panel')) && /Ships through/.test(await p.textContent('#panel')),
      'the inspector explains the lock',
    );
    // route orders
    await p.evaluate(() => window.wakeline.openPanel('routes'));
    await p.waitForTimeout(200);
    await p.evaluate(() => document.querySelector('[data-ord]').click());
    await p.waitForTimeout(200);
    check(/Orders:/.test(await p.textContent('#panel')), 'a route opens its orders');
    await setCtl('[data-full="0"]', true);
    await setCtl('[data-load="1"]', 'none');
    await setCtl('[data-opt="timetable"]', true);
    await setCtl('[data-opt="pilot"]', false);
    const ord = await p.evaluate(() => {
      const r = window.wakeline.state.routes[0];
      return { full: r.orders[0].full, load: r.orders[1].load, tt: r.timetable, pilot: r.pilot };
    });
    check(
      ord.full && Array.isArray(ord.load) && ord.load.length === 0 && ord.tt && ord.pilot === false,
      'full load, a load filter, a timetable and pilots are set from the panel: ' + JSON.stringify(ord),
    );
    await p.screenshot({ path: shot('w-orders.png') });
    // fares
    await p.evaluate(() => window.wakeline.openPanel('finance'));
    await p.waitForTimeout(200);
    await setCtl('#fare', '0');
    check(
      await p.evaluate(() => [window.wakeline.state.fareLevel, window.wakeline.state.fareNext].includes(0)),
      'fares are set in Finance',
    );
    // chains
    await p.evaluate(() => window.wakeline.openPanel('chains'));
    await p.waitForTimeout(300);
    check((await p.$$eval('#panel svg.chain rect', r => r.length)) >= 8, 'the chain panel draws the supply chain');
    await p.screenshot({ path: shot('w-chains-panel.png') });
    await p.evaluate(() => {
      const m = window.wakeline;
      m.openPanel(null);
      const c = m.R.cam;
      c.dist = 120;
      c.x = 50;
      c.z = 50;
      c.pitch = 1.3;
    });
    await p.selectOption('#ovl', 'chains');
    await p.waitForTimeout(500);
    check(
      (await p.evaluate(() => (window.wakeline.R.extraLines || []).length > 5)) && (await p.isVisible('#legend')),
      'the supply-chain overlay draws links with a legend',
    );
    await p.screenshot({ path: shot('w-chains-overlay.png') });
    await p.selectOption('#ovl', '');
    check(
      /water|tide/.test(await p.textContent('#date')),
      'the top bar shows the tide: ' + (await p.textContent('#date')),
    );
    // a ship held for the tide gets a label
    await p.evaluate(() => {
      const s = window.wakeline.state,
        sh = s.ships[0];
      window.wakeline.ui.paused = true;
      window.__was = { state: sh.state, hold: sh.hold, ships: s.ships.length };
      sh.state = 'sail'; // by now it may have run aground, which is labelled first
      sh.hold = 'tide';
      const c = window.wakeline.R.cam;
      c.x = sh.x;
      c.z = sh.y;
      c.dist = 25;
    });
    const labelled = await p
      .waitForFunction(() =>
        [...document.querySelectorAll('.lbl.hold')].some(e => !e.hidden && /tide/.test(e.textContent)),
      )
      .then(
        () => true,
        () => false,
      );
    const why = await p.evaluate(() => {
      const W = window.wakeline,
        sh = W.state.ships[0];
      return JSON.stringify({
        before: window.__was,
        now: { state: sh.state, hold: sh.hold, paused: W.ui.paused, modal: W.ui.modal, dist: W.R.cam.dist },
        labels: [...document.querySelectorAll('.lbl.hold')].map(e => (e.hidden ? '(hidden) ' : '') + e.textContent),
      });
    });
    check(labelled, 'a ship waiting for the tide is labelled on the map ' + why);
    await p.evaluate(() => {
      const sh = window.wakeline.state.ships[0];
      sh.state = window.__was.state;
      sh.hold = window.__was.hold;
      window.wakeline.ui.paused = false;
    });
    // goals: challenges; company: scenarios and sound
    await p.evaluate(() => window.wakeline.openPanel('goals'));
    await p.waitForTimeout(200);
    check(/Challenges/.test(await p.textContent('#panel')), 'the Goals panel lists challenges');
    await p.evaluate(() => window.wakeline.openPanel('menu'));
    await p.waitForTimeout(200);
    await p.click('#soundb');
    check(/Volume/.test(await p.textContent('#panel')), 'the company panel leads to the sound settings');
    await setCtl('#mute', true);
    check(
      await p.evaluate(() => JSON.parse(localStorage.getItem('wakeline-sound')).muted === true),
      'mute is remembered',
    );
    await p.evaluate(() => window.wakeline.openPanel('menu'));
    await p.waitForTimeout(200);
    await setCtl('#mmode', 'sc:oil');
    await p.evaluate(() => document.querySelector('#nw').click());
    await replaceIfAsked(p);
    await p.waitForTimeout(400);
    check(
      (await p.evaluate(() => window.wakeline.state.scenario && window.wakeline.state.scenario.id === 'oil')) &&
        /Oil boom/.test(await p.textContent('#modal')),
      'a scenario starts with its briefing',
    );
    await p.click('#scgo');
    await p.evaluate(() => window.wakeline.openPanel('board'));
    await p.waitForTimeout(200);
    check(/Scenario: Oil boom/.test(await p.textContent('#panel')), 'the harbour board shows scenario progress');
    await p.screenshot({ path: shot('w-scenario.png') });
    finish(errs);
    await b.close();
  },
);

await section('Hiring ships out, demurrage and room on the quay, in the panels', async () => {
  const b = await launch();
  const p = await (await b.newContext({ viewport: { width: 1366, height: 820 } })).newPage();
  const errs = watchErrors(p);
  await p.goto(GAME_URL);
  await p.waitForTimeout(800);
  // a company in its fourth year: three ferries, a coaster, and a full quay
  const ids = await p.evaluate(() => {
    const m = window.wakeline,
      S = m.Sim,
      s = S.create(4),
      g = s.suggest,
      q = g.cargo;
    s.books.capital += 3e6 - s.money; // paid in by its shareholders, so the books still balance
    s.money = 3e6;
    const A = S.build(s, 'paxterm', g.ax, g.ay).term,
      B = S.build(s, 'paxterm', g.bx, g.by).term;
    S.build(s, 'depot', g.yx, g.yy);
    const f = S.createRoute(s, [A.id, B.id], g.ship).route;
    for (let k = 0; k < 3; k++) S.buyShip(s, f.id);
    const C = S.build(s, 'cargoterm', q.ax, q.ay).term,
      D = S.build(s, 'cargoterm', q.bx, q.by).term;
    if (q.yx != null) S.build(s, 'depot', q.yx, q.yy);
    const c = S.createRoute(s, [C.id, D.id], q.ship).route;
    S.buyShip(s, c.id);
    for (let k = 0; k < 300 * 37; k++) S.tick(s);
    s.events.length = 0;
    m.start(s);
    m.ui.speed = 0;
    document.querySelector('#modal').hidden = true;
    m.ui.modal = null;
    const sh = s.ships[0];
    sh.cargo = [];
    m.select({ ship: sh.id });
    return {
      sh: sh.id,
      name: sh.name,
      term: [C.x, C.y],
      all: s.terms.filter(t => t.type === 'cargoterm' && !t.owner && !t.builtin).length,
    };
  });
  const panel = () => p.evaluate(() => document.querySelector('#panel').innerText);
  await p.waitForSelector('[data-hire]', { timeout: 60000 });
  check((await p.locator('[data-hire]').count()) === 3, 'a ship with a year in service shows three charters on offer');
  check(/you keep paying the crew \(\$[\d,]+ a month\)/.test(await panel()), 'and says who pays for what');
  await p.screenshot({ path: shot('t-charter-offer.png') });
  await p.click('[data-hire="12"]');
  await p.waitForSelector('#recall', { timeout: 60000 });
  check(
    /On charter until \w+ \d{4}, at \$[\d,]+ a month/.test(await panel()),
    'hired out: until when and for how much',
  );
  check((await p.locator('#sell').count()) === 0, 'and no Sell button');
  check(await p.evaluate(id => !!window.wakeline.state.ships.find(x => x.id === id).charter, ids.sh), 'it has gone');
  await p.screenshot({ path: shot('t-charter-on.png') });
  await p.evaluate(() => window.wakeline.openPanel('fleet'));
  await p.waitForTimeout(400);
  check(
    /Charterers pay .* this month\. They would take 1 of your ships and have 1:/.test(await panel()),
    'the fleet panel has the market and how many are out',
  );
  await p.screenshot({ path: shot('t-fleet.png') });
  await p.click('[data-recall]');
  await p.waitForSelector('#ayes', { timeout: 60000 });
  check(/2 months' hire/.test(await p.textContent('#modal')), 'calling it back asks first, with the price');
  await p.click('#ayes');
  await p.waitForTimeout(500);
  check(
    await p.evaluate(id => !window.wakeline.state.ships.find(x => x.id === id).charter, ids.sh),
    'and brings it back',
  );
  await p.evaluate(([x, y]) => window.wakeline.select({ x, y }), ids.term);
  await p.waitForSelector('#qlimit', { timeout: 60000 });
  check(/Demurrage: \$[\d,]+ a month/.test(await panel()), 'a terminal with old cargo says what it is charged');
  await p.screenshot({ path: shot('t-quay.png') });
  await p.selectOption('#qlimit', '500');
  await p.evaluate(() => document.activeElement.blur());
  await p.waitForTimeout(300);
  check(
    await p.evaluate(([x, y]) => window.wakeline.state.terms.find(t => t.x === x && t.y === y).limit === 500, ids.term),
    'room on the quay is set from the list',
  );
  await p.click('#qall');
  await p.waitForTimeout(300);
  check(
    (await p.evaluate(() => window.wakeline.state.terms.filter(t => t.limit === 500).length)) === ids.all,
    'and at every cargo terminal at once',
  );
  await p.evaluate(() => window.wakeline.openPanel('finance'));
  await p.waitForTimeout(400);
  check(/Demurrage on cargo left waiting/.test(await panel()), 'Finance has demurrage on a line of its own');
  await p.screenshot({ path: shot('t-finance.png') });
  const text = await panel();
  check(
    ['Revenue', 'Depreciation', 'Income from operations', 'Net income'].every(w => text.includes(w)),
    'the income statement runs from revenue to net income',
  );
  check(
    await p.evaluate(() => {
      const m = window.wakeline,
        net = m.state.last.net;
      return document.querySelector('#profit').textContent.replace(/[^\d]/g, '') === String(Math.abs(Math.round(net)));
    }),
    'and the bar at the top shows the same net income',
  );
  await p.click('[data-span="before"]');
  await p.waitForTimeout(300);
  check(
    await p.evaluate(() => document.querySelector('[data-span="before"]').getAttribute('aria-pressed') === 'true'),
    'a full year can be looked at as well',
  );
  for (const id of ['cash', 'sheet', 'measures']) await p.click(`[data-book="${id}"] summary`);
  await p.waitForTimeout(300);
  const books = await panel();
  check(/Change in cash/.test(books), 'where the cash went opens');
  check(/Return on assets/.test(books) && /Times interest earned/.test(books), 'so do the measures of the year');
  check(
    await p.evaluate(() => {
      const sums = [...document.querySelectorAll('[data-book="sheet"] tr.sum td.num')].map(e => e.textContent);
      return sums.length === 2 && sums[0] === sums[1];
    }),
    'and what it owns equals what is owed and what is the shareholders’',
  );
  await p.evaluate(() => window.wakeline.renderPanel(true));
  check((await p.locator('details[data-book][open]').count()) === 3, 'they stay open when the panel is redrawn');
  await p.evaluate(() => (document.querySelector('#panel').style.maxHeight = 'none'));
  await p.setViewportSize({ width: 1366, height: 2300 });
  await p.waitForTimeout(500);
  await p.locator('#panel').screenshot({ path: shot('t-books.png') });
  finish(errs);
  await b.close();
});
