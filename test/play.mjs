// Play sessions: long, scripted play-throughs in headless Chromium that look for errors the unit and browser suites
// would not reach. They take minutes each with software WebGL, so they are not part of `npm test`; run them before a
// release. One session at a time, with its arguments, or all of them with their defaults:
//   node test/play.mjs company 8 120          a company growing for ten years (seed, months), audited every month
//   node test/play.mjs first-steps 5          all 13 First steps, by clicks only (borrowing by clicks when a step costs more than the cash)
//   node test/play.mjs regions-locks          a lock, a region, a ferry across the border, a scenario's end, by clicks
//   node test/play.mjs saves 6 36             save code, autosave and reload, save file through the Company menu
//   node test/play.mjs every-mode             open sea, sandbox and each scenario for two years
//   node test/play.mjs phone                  390 x 844 with touch
//   node test/play.mjs edge-cases             the inspector on everything, the bank, demolishing, selling, game over
//   node test/play.mjs monkey 3 300 42        random buttons, keys, map clicks and drags (map seed, actions, action seed)
//   node test/play.mjs all
//
// Each session ends with PASSED or FAILED and sets the exit code. A failure is an audit problem, a page error, an action
// that threw, or a step the session set out to do that did not happen; a step the seed cannot exercise is reported as
// incomplete and fails the session too.
//
// The harness below holds the autopilot (it builds the guided routes, more ferries and supply chains, buys ships and land,
// dredges, fills, locks rapids and changes route options) and the audit run after each month or every few actions:
// page and console errors, money and ledgers that are not numbers, ships sailing on land or off the map, ships on
// routes that are gone, dry berths, ships docked that no longer exist, routes with missing stops, and NaN, undefined
// or [object Object] anywhere on screen.
import fs from 'node:fs';
import path from 'node:path';
import { launch, GAME_URL, OUT, shot, watchErrors, replaceIfAsked } from './lib/browser.mjs';
async function open(viewport = { width: 1366, height: 800 }, opts = {}) {
  const b = await launch();
  const ctx = await b.newContext({
    viewport,
    hasTouch: !!opts.touch,
    isMobile: !!opts.mobile,
    deviceScaleFactor: opts.dpr || 1,
  });
  if (opts.init) await ctx.addInitScript(opts.init.fn, opts.init.arg);
  const p = await ctx.newPage();
  const errs = watchErrors(p);
  await p.goto(GAME_URL);
  await p.waitForTimeout(1200);
  await p.evaluate(AUTOPILOT);
  return { b, ctx, p, errs };
}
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
// everything the autopilot and the audit need, defined once in the page
const AUTOPILOT = () => {
  const W = window.wakeline,
    S = W.Sim;
  const st = () => W.state;
  const rnd = (() => {
    let a = 12345;
    return () => (a = (a * 1103515245 + 12345) >>> 0) / 4294967296;
  })();
  const pick = a => a[Math.floor(rnd() * a.length)];
  const log = [];
  function site(s, o, type, minDepth, avoid, draft) {
    const r = S.BUILD[type].radius || 3;
    let best = null,
      bd = 1e9;
    for (let dy = -r - 1; dy <= r + 1; dy++)
      for (let dx = -r - 1; dx <= r + 1; dx++) {
        const x = o.x + dx,
          y = o.y + dy;
        if (S.placeCheck(s, type, x, y)) continue;
        const b = S.berthFor(s, x, y);
        if (b < 0 || !S.wetDepth(s.depth[b], draft)) continue;
        if (avoid != null && !S.findPath(s, b, avoid, draft)) continue;
        const d = Math.hypot(dx, dy);
        if (d < bd) {
          bd = d;
          best = [x, y];
        }
      }
    return best;
  }
  function buildNear(s, o, type, draft, avoid) {
    const q = site(s, o, type, 0, avoid, draft);
    if (!q) return null;
    const r = S.build(s, type, q[0], q[1]);
    return r.ok ? r.term : null;
  }
  function yardFor(s, t, draft) {
    if (s.terms.some(d => d.type === 'depot' && S.findPath(s, d.berth, t.berth, draft))) return true;
    for (let r = 1; r <= 9; r++)
      for (let dy = -r; dy <= r; dy++)
        for (let dx = -r; dx <= r; dx++) {
          const x = t.x + dx,
            y = t.y + dy;
          if (S.placeCheck(s, 'depot', x, y)) continue;
          const b = S.berthFor(s, x, y);
          if (b >= 0 && S.wetDepth(s.depth[b], draft) && S.findPath(s, b, t.berth, draft))
            return S.build(s, 'depot', x, y).ok;
        }
    return false;
  }
  const unlocked = s =>
    Object.entries(S.SHIPS)
      .filter(([, v]) => S.unlockedAt(s, v.unlock))
      .map(([k]) => k);
  function connectTowns(s) {
    const ours = new Set(
      s.terms.filter(t => !t.owner && t.type === 'paxterm').flatMap(t => S.catchment(s, t).towns.map(x => x.id)),
    );
    const towns = s.towns.filter(t => S.owns(s, t.x, t.y)).sort((a, b) => b.pop - a.pop);
    const ships = unlocked(s).filter(k => S.SHIPS[k].kind === 'pax');
    for (const a of towns)
      for (const b of towns) {
        if (a === b || (ours.has(a.id) && ours.has(b.id))) continue;
        const dd = Math.hypot(a.x - b.x, a.y - b.y);
        if (dd < 8 || dd > 55) continue;
        for (const k of ships) {
          const d = S.SHIPS[k].draft;
          const ta = buildNear(s, a, 'paxterm', d);
          if (!ta) continue;
          const tb = buildNear(s, b, 'paxterm', d, ta.berth);
          if (!tb) {
            S.demolish(s, ta.id);
            continue;
          }
          if (!yardFor(s, ta, d)) {
            S.demolish(s, ta.id);
            S.demolish(s, tb.id);
            continue;
          }
          const r = S.createRoute(s, [ta.id, tb.id], k);
          if (!r.ok) {
            S.demolish(s, ta.id);
            S.demolish(s, tb.id);
            continue;
          }
          S.buyShip(s, r.route.id);
          log.push(`month ${s.month}: ferry ${a.name}-${b.name} (${k})`);
          return true;
        }
      }
    return false;
  }
  function connectCargo(s) {
    const ships = unlocked(s).filter(k => S.SHIPS[k].kind !== 'pax');
    const prods = s.inds.filter(
      o =>
        S.IND[o.type].makes &&
        S.owns(s, o.x, o.y) &&
        !s.terms.some(t => !t.owner && t.type === 'cargoterm' && S.catchment(s, t).inds.includes(o)),
    );
    for (const o of prods.sort(() => rnd() - 0.5)) {
      const c = S.IND[o.type].makes;
      const buyers = [
        ...s.inds.filter(q => S.IND[q.type].accepts && S.IND[q.type].accepts.includes(c)),
        ...(S.TOWN_CARGO.includes(c) ? s.towns : []),
      ]
        .filter(q => S.owns(s, q.x, q.y))
        .sort((q1, q2) => Math.hypot(q1.x - o.x, q1.y - o.y) - Math.hypot(q2.x - o.x, q2.y - o.y));
      for (const q of buyers.slice(0, 3))
        for (const k of ships.filter(k => S.SHIPS[k].carries.includes(c))) {
          const d = S.SHIPS[k].draft;
          const ta = buildNear(s, o, 'cargoterm', d);
          if (!ta) continue;
          const tb = buildNear(s, q, 'cargoterm', d, ta.berth);
          if (!tb) {
            S.demolish(s, ta.id);
            continue;
          }
          if (!yardFor(s, ta, d)) {
            S.demolish(s, ta.id);
            S.demolish(s, tb.id);
            continue;
          }
          const r = S.createRoute(s, [ta.id, tb.id], k);
          if (!r.ok) {
            S.demolish(s, ta.id);
            S.demolish(s, tb.id);
            continue;
          }
          S.buyShip(s, r.route.id);
          log.push(`month ${s.month}: ${c} ${o.name || o.type} -> ${q.name} (${k})`);
          return true;
        }
    }
    return false;
  }
  function firstSteps(s) {
    const g = s.suggest;
    if (!g) return;
    const a = S.build(s, 'paxterm', g.ax, g.ay).term,
      b = S.build(s, 'paxterm', g.bx, g.by).term;
    S.build(s, 'depot', g.yx, g.yy);
    if (a && b) {
      const r = S.createRoute(s, [a.id, b.id], g.ship);
      if (r.ok) S.buyShip(s, r.route.id);
    }
    const c = g.cargo;
    if (!c) return;
    const ca = S.build(s, 'cargoterm', c.ax, c.ay).term,
      cb = S.build(s, 'cargoterm', c.bx, c.by).term;
    if (c.yx != null) S.build(s, 'depot', c.yx, c.yy);
    if (ca && cb) {
      const r = S.createRoute(s, [ca.id, cb.id], c.ship);
      if (r.ok) S.buyShip(s, r.route.id);
    }
  }
  function monthly(s) {
    const acts = [];
    const money = () => s.money;
    if (money() > 160000 && rnd() < 0.6) acts.push(connectTowns(s) ? 'ferry' : 'no ferry');
    if (money() > 180000 && rnd() < 0.6) acts.push(connectCargo(s) ? 'cargo' : 'no cargo');
    // more ships on routes that make money
    for (const r of s.routes) {
      const sh = s.ships.filter(x => x.route === r.id);
      if (r.lastIncome > r.lastCost * 1.4 && sh.length < 6 && money() > S.SHIPS[r.shipType].price * 2.5) {
        if (S.buyShip(s, r.route ? r.route.id : r.id).ok) acts.push('ship+');
      }
    }
    // land, when rich
    if (s.regions && money() > S.landPrice(s) * 1.6) {
      const can = S.REGION_GRID.filter(id => S.regionInfo(s, id).canBuy);
      if (can.length) {
        const id = pick(can);
        const r = S.buyRegion(s, id);
        acts.push('land ' + id + ':' + r.ok);
      }
    }
    // a bit of everything else, now and then
    if (rnd() < 0.15 && s.terms.length) {
      const t = pick(s.terms.filter(t => !t.owner && !t.builtin));
      if (t) {
        const b = S.berthFor(s, t.x, t.y);
        const x = b % S.N,
          y = (b / S.N) | 0;
        const r = S.dredge(
          s,
          [
            [x + 1, y],
            [x + 2, y],
          ],
          2,
        );
        acts.push('dredge:' + r.ok);
      }
    }
    if (rnd() < 0.1) {
      const x = 2 + Math.floor(rnd() * (S.N - 4)),
        y = 2 + Math.floor(rnd() * (S.N - 4));
      const r = S.fill(s, [
        [x, y],
        [x + 1, y],
      ]);
      acts.push('fill:' + (r.ok ? 'ok' : r.msg.slice(0, 30)));
    }
    // timetable and pilot are route options; a full-load wait is a per-stop order. Record what the game said.
    if (rnd() < 0.08 && s.routes.length) {
      const r = pick(s.routes);
      if (rnd() < 0.5) {
        const k = pick(['timetable', 'pilot']),
          res = S.setRouteOption(s, r.id, k, rnd() < 0.5);
        acts.push('option ' + k + ':' + (res.ok ? 'ok' : res.msg));
      } else {
        const si = Math.floor(rnd() * r.stops.length),
          res = S.setOrder(s, r.id, si, { full: rnd() < 0.5, maxWait: 5 + Math.floor(rnd() * 20) });
        acts.push('order full:' + (res.ok ? 'ok' : res.msg));
      }
    }
    if (rnd() < 0.05) {
      S.setFareLevel(s, pick([0, 1, 2]));
      acts.push('fare');
    }
    if (rnd() < 0.05 && S.setDockFee) {
      S.setDockFee(s, pick([0, 1, 2]));
      acts.push('fee');
    }
    if (rnd() < 0.04) {
      const t = s.terms.find(
        t => !t.owner && !t.builtin && !s.routes.some(r => r.stops.includes(t.id)) && t.type !== 'depot',
      );
      if (t) acts.push('demolish idle:' + S.demolish(s, t.id).ok);
    }
    if (rnd() < 0.03 && s.routes.length > 2) {
      const r = s.routes.slice().sort((a, b) => a.lastIncome - a.lastCost - (b.lastIncome - b.lastCost))[0];
      if (r.lastIncome < r.lastCost) {
        const sh = s.ships.find(x => x.route === r.id);
        if (sh && S.sellShip) acts.push('sell:' + S.sellShip(s, sh.id).ok);
      }
    }
    if (rnd() < 0.02 && s.routes.length > 3 && S.deleteRoute) {
      const r = s.routes.slice().sort((a, b) => a.lastIncome - a.lastCost - (b.lastIncome - b.lastCost))[0];
      acts.push('delete route:' + (S.deleteRoute(s, r.id) || {}).ok);
    }
    const rap = rnd() < 0.05 && s.rapid ? [...s.rapid.keys()].filter(i => s.rapid[i] === 1) : [];
    if (rap.length) {
      const i = pick(rap);
      const r = S.buildLock(s, i % S.N, (i / S.N) | 0);
      acts.push('lock:' + r.ok);
    }
    return acts;
  }
  function audit() {
    const s = st(),
      bad = [],
      ships = [...s.ships, ...(s.rivalShips || [])],
      allRoutes = [...s.routes, ...s.rivals.flatMap(r => r.routes)];
    if (!Number.isFinite(s.money)) bad.push('money ' + s.money);
    for (const [k, v] of Object.entries(s.month0 || {}))
      if (typeof v === 'number' && !Number.isFinite(v)) bad.push('ledger ' + k + ' ' + v);
    for (const sh of ships) {
      if (!Number.isFinite(sh.x) || !Number.isFinite(sh.y)) {
        bad.push('ship position not a number: ' + sh.name);
        continue;
      }
      const tx = Math.floor(sh.x),
        ty = Math.floor(sh.y);
      if (!S.inMap(tx, ty)) bad.push('ship off the map: ' + sh.name);
      else if (sh.state === 'sail' && s.depth[S.idx(tx, ty)] < -0.4)
        bad.push(
          `ship sailing on land: ${sh.name} (${sh.state}) at ${tx},${ty} depth ${s.depth[S.idx(tx, ty)].toFixed(2)}`,
        );
      if (sh.route != null && !allRoutes.some(r => r.id === sh.route)) bad.push('ship on a missing route: ' + sh.name);
      if (sh.cargo && sh.cargo.some(c => !Number.isFinite(c.amt != null ? c.amt : c.n)))
        bad.push('cargo amount not a number on ' + sh.name);
    }
    for (const t of s.terms) {
      if (!t.builtin && t.berth >= 0 && s.depth[t.berth] <= 0.2) bad.push('dry berth at ' + t.name);
      for (const id of t.docked || []) if (!ships.some(x => x.id === id)) bad.push('ghost ship docked at ' + t.name);
      for (const id of t.queue || []) if (!ships.some(x => x.id === id)) bad.push('ghost ship queued at ' + t.name);
    }
    for (const r of allRoutes)
      for (const id of r.stops) if (!s.terms.some(t => t.id === id)) bad.push('route stop missing on ' + r.name);
    for (const t of s.towns)
      if (!Number.isFinite(t.pop) || t.pop < 0) bad.push('town population ' + t.name + ' ' + t.pop);
    const txt = document.body.innerText,
      m = txt.match(/.{0,50}(\bNaN\b|undefined|\[object Object\]|Infinity|null\b).{0,50}/);
    if (m) bad.push('screen text: ' + m[0].replace(/\n/g, ' | '));
    const c = document.querySelector('#crash');
    if (c && !c.hidden) bad.push('crash screen: ' + c.innerText.slice(0, 200));
    return bad;
  }
  function poke() {
    // open a panel, an overlay or an inspector pick, as a curious player would
    const s = st(),
      what = rnd();
    if (what < 0.45) W.openPanel(pick(['routes', 'fleet', 'finance', 'board', 'chains', 'land', 'menu', null]));
    else if (what < 0.6) {
      const el = document.querySelector('#ovl');
      const opts = el ? [...el.options].map(o => o.value) : [];
      if (opts.length) W.setOverlay(pick(opts));
    } else {
      const all = [
        ...s.towns.map(o => ({ x: o.x, y: o.y })),
        ...s.inds.map(o => ({ x: o.x, y: o.y })),
        ...s.terms.map(o => ({ x: o.x, y: o.y })),
        ...s.ships.map(sh => ({ ship: sh.id })),
      ];
      const sel = pick(all);
      if (sel) {
        W.select(sel.ship ? { ship: sel.ship } : sel);
      }
    }
  }
  window.__ap = {
    log,
    firstSteps,
    monthly,
    audit,
    poke,
    connectTowns,
    connectCargo,
    site,
    buildNear,
    yardFor,
    rnd,
    pick,
  };
};
// run a company for some months with the real frame loop drawing between months
async function campaign(p, months, opts = {}) {
  const problems = [];
  for (let m = 0; m < months; m++) {
    const acts = await p.evaluate(
      ({ style }) => {
        const W = window.wakeline,
          S = W.Sim,
          s = W.state;
        const acts = window.__ap.monthly(s, style);
        for (let k = 0; k < S.TPD * S.DPM; k++) S.tick(s);
        window.__ap.poke();
        return acts;
      },
      { style: opts.style },
    );
    await frames(p, 3);
    const bad = await p.evaluate(() => window.__ap.audit());
    for (const b of bad)
      if (!problems.some(x => x.msg === b)) problems.push({ month: m, msg: b, acts: acts.join(' ') });
    if (opts.every && m % opts.every === 0) opts.onMonth && (await opts.onMonth(m));
  }
  return problems;
}
async function summary(p) {
  return p.evaluate(() => {
    const s = window.wakeline.state;
    return {
      date: window.wakeline.Sim.dateStr(s),
      money: Math.round(s.money),
      value: Math.round(window.wakeline.Sim.companyValue(s)),
      routes: s.routes.length,
      ships: s.ships.length,
      rivals: s.rivals.length,
      rivalShips: (s.rivalShips || []).length,
      delivered: s.delivered,
      milestone: s.milestone,
      regions: s.regions ? s.regions.owned.join(',') : 'open',
      pressure: s.pressure,
    };
  });
}

// The end of a play session: anything left wrong (an audit problem, a page error, an unfinished step) fails the
// process, so a script that runs it sees the failure rather than a log line.
function verdict(failures) {
  const list = failures.filter(Boolean);
  if (list.length) {
    console.log('FAILED: ' + list.join('; '));
    process.exitCode = 1;
  } else console.log('PASSED');
}

const SESSIONS = {
  company: async args => {
    // Session 1: a growing company on a regions world, ten years, with the frame loop and panels between months
    const seed = +(args[0] || 8),
      months = +(args[1] || 120);
    const { b, p, errs } = await open();
    await p.evaluate(sd => {
      const W = window.wakeline,
        s = W.Sim.create(sd);
      W.start(s);
      document.querySelector('#modal').hidden = true;
      W.ui.modal = null;
      window.__ap.firstSteps(s);
      document.querySelector('#speed [data-v="p"]').click();
    }, seed);
    await frames(p, 3);
    const t0 = Date.now();
    const problems = await campaign(p, months, {
      every: 24,
      onMonth: async m => {
        await p.screenshot({ path: shot(`s1-${seed}-m${m}.png`) });
        console.log('month', m, JSON.stringify(await summary(p)));
      },
    });
    console.log('final', JSON.stringify(await summary(p)), ((Date.now() - t0) / 1000).toFixed(0) + 's');
    console.log(
      'save size',
      await p.evaluate(async () => {
        const W = window.wakeline,
          j = W.Sim.serialize(W.state),
          c = await W.makeCode();
        return (j.length / 1024).toFixed(0) + ' KB JSON, ' + (c.length / 1024).toFixed(0) + ' KB code';
      }),
    );
    console.log('autopilot log (last 12):', (await p.evaluate(() => window.__ap.log.slice(-12))).join(' / '));
    console.log('PROBLEMS', problems.length);
    for (const x of problems.slice(0, 30)) console.log(' -', 'm' + x.month, x.msg, '<<', x.acts);
    console.log('PAGE ERRORS', errs.length);
    for (const e of [...new Set(errs)].slice(0, 10)) console.log(' -', e.slice(0, 600));
    verdict([problems.length && problems.length + ' problems', errs.length && errs.length + ' page errors']);
    await b.close();
  },
  'first-steps': async args => {
    // Session 2: a new player who only clicks: First steps card, Show me, tray cards, the map, Routes, Open route + buy ship,
    // then the four steps that show the rest of the coast (dredging, a lock, a coast guard tender, a seawall), borrowing
    // from the bank by clicks when a step costs more than the cash in hand. A step the map passes over (no rapids on your
    // land, erosion off) is ticked off by the game itself; any other step the driver has no handler for fails at once.
    const seed = +(args[0] || 5);
    const { b, p, errs } = await open();
    const log = (...a) => console.log(...a);
    await p.evaluate(sd => {
      const W = window.wakeline;
      W.start(W.Sim.create(sd));
      document.querySelector('#modal').hidden = true;
      W.ui.modal = null;
    }, seed);
    await frames(p, 3);
    const card = () =>
      p.evaluate(() => {
        const g = document.querySelector('#guide');
        return g && !g.hidden ? g.innerText.replace(/\n+/g, ' | ') : '(no card)';
      });
    // centre the camera on a tile, then click it where it shows on screen
    async function clickTile(x, y) {
      await p.evaluate(
        ([x, y]) => {
          const c = window.wakeline.R.cam;
          c.x = x + 0.5;
          c.z = y + 0.5;
          c.dist = 24;
        },
        [x, y],
      );
      await frames(p, 3);
      const q = await p.evaluate(
        ([x, y]) => {
          const R = window.wakeline.R;
          const v = R.project(x + 0.5, Math.max(R.wl || 0, R.hAt(x + 0.5, y + 0.5)), y + 0.5);
          return v && [v.x, v.y];
        },
        [x, y],
      );
      const hit = await p.evaluate(([X, Y]) => {
        const e = document.elementFromPoint(X, Y);
        return e ? e.tagName + '#' + e.id : 'none';
      }, q);
      if (hit !== 'CANVAS#gl') log('   (click at', x, y, 'lands on', hit, ')');
      await p.mouse.click(q[0], q[1]);
      await frames(p, 2);
    }
    async function pickCard(name) {
      const c = p.locator('#tray .tc', { hasText: name }).first();
      if (!(await c.count())) {
        log('   no card', name);
        return false;
      }
      await c.click();
      await frames(p, 1);
      return true;
    }
    async function showMe() {
      const bt = p.locator('#guide button[data-cat]');
      if (await bt.count()) {
        await bt.click({ timeout: 5000 }).catch(e => log('   show me: ' + e.message.split('\n')[0]));
        await frames(p, 2);
      }
    }
    const marks = () =>
      p.evaluate(() => {
        const s = window.wakeline.state,
          n = window.wakeline.Sim.guideNext(s);
        return n && n.at ? n.at(s) : [];
      });
    const shipName = () =>
      p.evaluate(() => {
        const s = window.wakeline.state,
          g = s.suggest;
        const n = window.wakeline.Sim.guideNext(s);
        const k = n.id === 'route' || n.id === 'first' ? g.ship : g.cargo.ship;
        return window.wakeline.Sim.SHIPS[k].name;
      });
    const nextId = () =>
      p.evaluate(() => {
        const n = window.wakeline.Sim.guideNext(window.wakeline.state);
        return n ? n.id : null;
      });
    const toastText = () =>
      p.evaluate(() =>
        [...document.querySelectorAll('#toasts > *')]
          .map(e => e.innerText)
          .slice(-2)
          .join(' / '),
      );
    const did = id => p.evaluate(id => window.wakeline.state.guide.done.includes(id), id);
    const fail = [];
    // borrow through the Finance panel until the cash covers `need`, as a player would
    async function afford(need) {
      for (let k = 0; k < 12 && (await p.evaluate(n => window.wakeline.state.money < n, need)); k++) {
        await p.evaluate(() => window.wakeline.openPanel('finance'));
        await frames(p, 1);
        const bt = p.locator('#borrow');
        if (!(await bt.count()) || !(await bt.isEnabled())) break;
        await bt.click();
        await frames(p, 1);
      }
      await p.evaluate(() => window.wakeline.openPanel(null));
    }
    // tiles near the company's own terminals, nearest first, that pass a test run in the page
    const nearOwn = (test, r = 8) =>
      p.evaluate(
        ([src, r]) => {
          const W = window.wakeline,
            s = W.state,
            S = W.Sim,
            N = s.N,
            f = new Function('s', 'S', 'x', 'y', 'i', 'return (' + src + ')'),
            out = [];
          for (const t of s.terms.filter(t => !t.owner && !t.builtin))
            for (let dy = -r; dy <= r; dy++)
              for (let dx = -r; dx <= r; dx++) {
                const x = t.x + dx,
                  y = t.y + dy;
                if (x < 0 || y < 0 || x >= N || y >= N) continue;
                if (f(s, S, x, y, y * N + x)) out.push([Math.hypot(dx, dy), x, y]);
              }
          return out
            .sort((a, b) => a[0] - b[0])
            .slice(0, 6)
            .map(o => [o[1], o[2]]);
        },
        [test.toString(), r],
      );
    async function runFor(days) {
      await p.evaluate(d => {
        const W = window.wakeline,
          S = W.Sim;
        for (let k = 0; k < S.TPD * d; k++) S.tick(W.state);
      }, days);
      await frames(p, 3);
    }
    for (let guard = 0; guard < 40; guard++) {
      const id = await nextId();
      log(`[${id}]`, await card());
      if (!id) break;
      if (id === 'pier' || id === 'pier2' || id === 'yard' || id === 'cterms') {
        await showMe();
        const ms = await marks();
        if (!ms.length) {
          log('   no marks');
          break;
        }
        const [x, y] = ms[0];
        const yard =
          id === 'yard' ||
          (id === 'cterms' &&
            (await p.evaluate(
              ([x, y]) => {
                const c = window.wakeline.state.suggest.cargo;
                return c.yx === x && c.yy === y;
              },
              [x, y],
            )));
        if (!(await pickCard(yard ? 'Shipyard' : id === 'cterms' ? 'Cargo terminal' : 'Passenger terminal'))) break;
        await clickTile(x, y);
        await runFor(2);
        log('   built?', await toastText());
        if (id === 'cterms') log('   card now:', await card());
      } else if (id === 'route' || id === 'cargo') {
        await showMe();
        const name = await shipName();
        if (!(await pickCard(name))) break;
        const ends = await p.evaluate(id => {
          const s = window.wakeline.state,
            g = s.suggest;
          const want =
            id === 'route'
              ? [
                  [g.ax, g.ay],
                  [g.bx, g.by],
                ]
              : [
                  [g.cargo.ax, g.cargo.ay],
                  [g.cargo.bx, g.cargo.by],
                ];
          return want.map(([x, y]) => {
            const t = s.terms.find(
              t =>
                !t.owner &&
                Math.max(Math.abs(t.x - x), Math.abs(t.y - y)) <= 4 &&
                t.type === (id === 'route' ? 'paxterm' : 'cargoterm'),
            );
            return t ? [t.x, t.y] : [x, y];
          });
        }, id);
        for (const [x, y] of ends) await clickTile(x, y);
        log(
          '   tray:',
          await p
            .evaluate(() => (document.querySelector('#tray .trayside') || {}).innerText || '')
            .then(t => t.replace(/\n+/g, ' | ')),
        );
        const fin = p.locator('#rfin');
        if ((await fin.count()) && (await fin.isEnabled())) {
          await fin.click();
          await frames(p, 2);
        } else {
          log('   cannot finish the route');
          break;
        }
        await runFor(2);
        log('   after:', await toastText());
      } else if (id === 'dredge') {
        // Show me opens the Dredge tray; a click on one shallow tile by a terminal dredges it
        await showMe();
        if (!(await pickCard('Dredge to open water'))) {
          fail.push('dredge: no card');
          break;
        }
        for (const [x, y] of await nearOwn('s.depth[i] > 0.25 && s.depth[i] < 1.9 && !s.rapid[i]')) {
          await clickTile(x, y);
          await runFor(1);
          if (await did('dredge')) break;
        }
        log('   dredged?', await did('dredge'), await toastText());
      } else if (id === 'lock') {
        await afford(await p.evaluate(() => window.wakeline.Sim.LOCK.cost + 5000));
        await showMe();
        if (!(await pickCard('Lock'))) {
          fail.push('lock: no card');
          break;
        }
        const ms = await marks();
        if (!ms.length) {
          fail.push('lock: no rapids marked');
          break;
        }
        await clickTile(ms[0][0], ms[0][1]);
        await runFor(1);
        log('   lock?', await did('lock'), await toastText());
      } else if (id === 'guard') {
        await afford(await p.evaluate(() => window.wakeline.Sim.GUARDS.tender.price + 5000));
        await showMe();
        if (!(await pickCard('Tender'))) {
          fail.push('guard: no card');
          break;
        }
        const ports = await p.evaluate(() =>
          window.wakeline.state.terms
            .filter(t => !t.owner && !t.builtin && t.type !== 'depot')
            .slice(0, 2)
            .map(t => [t.x, t.y]),
        );
        for (const [x, y] of ports) await clickTile(x, y);
        const gfin = p.locator('#gfin');
        if ((await gfin.count()) && (await gfin.isEnabled())) {
          await gfin.click();
          await frames(p, 2);
        } else {
          fail.push('guard: cannot buy');
          break;
        }
        await runFor(1);
        log('   guard?', await did('guard'), await toastText());
      } else if (id === 'defence') {
        await afford(await p.evaluate(() => window.wakeline.Sim.DEFENCES.seawall.cost + 5000));
        await showMe();
        if (!(await pickCard('Seawall'))) {
          fail.push('defence: no card');
          break;
        }
        for (const [x, y] of await nearOwn("!S.defenceCheck(s, 'seawall', x, y)", 6)) {
          await clickTile(x, y);
          await runFor(1);
          if (await did('defence')) break;
        }
        log('   seawall?', await did('defence'), await toastText());
      } else if (id === 'first' || id === 'k1' || id === 'k5') {
        // goals met by time: the ships deliver while the days run
        await runFor(id === 'first' ? 20 : 60);
      } else {
        fail.push(`seed ${seed}: no handler for the step "${id}"`);
        log('   no handler for', id);
        break;
      }
    }
    log(
      'final step',
      await nextId(),
      '| money',
      await p.evaluate(() => Math.round(window.wakeline.state.money)),
      '| routes',
      await p.evaluate(() => window.wakeline.state.routes.map(r => r.name + ' ' + r.shipType).join('; ')),
    );
    await p.screenshot({ path: shot('s2-' + seed + '.png') });
    log('audit', JSON.stringify(await p.evaluate(() => window.__ap.audit())));
    log('PAGE ERRORS', errs.length);
    for (const e of [...new Set(errs)].slice(0, 8)) log(' -', e.slice(0, 500));
    const left = await nextId(),
      audit = await p.evaluate(() => window.__ap.audit());
    verdict([
      ...fail,
      left && `seed ${seed}: First steps stopped at ${left}`,
      audit.length && audit.length + ' audit problems',
      errs.length && errs.length + ' page errors',
    ]);
    await b.close();
  },
  'regions-locks': async () => {
    // Session 3: by clicks. A lock on rapids from the Build tray; a region from the Land panel and a pier in it; a ferry
    // across the border; the end of a scenario.
    const { b, p, errs } = await open();
    const say = (...a) => console.log(...a);
    // Each step's outcome is checked, not only logged: a step that does not happen fails the session, and a step this seed
    // cannot exercise (no rapids, no ferry pair) is reported as incomplete, which fails it too.
    const fails = [],
      incomplete = [];
    const expect = (ok, what) => {
      say((ok ? 'ok   ' : 'FAIL ') + what);
      if (!ok) fails.push(what);
    };
    const toast = () =>
      p.evaluate(() =>
        [...document.querySelectorAll('#toasts > *')]
          .slice(-1)
          .map(e => e.innerText)
          .join(''),
      );
    async function clickTile(x, y) {
      await p.evaluate(
        ([x, y]) => {
          const W = window.wakeline,
            c = W.R.cam;
          c.x = x + 0.5;
          c.z = y + 0.5;
          c.dist = 24;
          W.openPanel(null);
        },
        [x, y],
      );
      await frames(p, 3);
      const q = await p.evaluate(
        ([x, y]) => {
          const R = window.wakeline.R,
            v = R.project(x + 0.5, Math.max(R.wl || 0, R.hAt(x + 0.5, y + 0.5)), y + 0.5);
          return [v.x, v.y];
        },
        [x, y],
      );
      await p.mouse.click(q[0], q[1]);
      await frames(p, 2);
    }
    async function tool(cat, name) {
      await p.click(`#tools [data-cat="${cat}"]`);
      await frames(p, 1);
      const c = p.locator('#tray .tc', { hasText: name }).first();
      await c.click();
      await frames(p, 1);
    }
    await p.evaluate(() => {
      const W = window.wakeline,
        s = W.Sim.create(7);
      s.money = 3e6;
      W.start(s);
      document.querySelector('#modal').hidden = true;
      W.ui.modal = null;
      document.querySelector('#speed [data-v="p"]').click();
    });
    // 1. a lock on the first rapids
    const rap = await p.evaluate(() => {
      const s = window.wakeline.state,
        S = window.wakeline.Sim;
      for (let i = 0; i < s.rapid.length; i++)
        if (s.rapid[i] === 1 && S.owns(s, i % S.N, (i / S.N) | 0) && !S.lockCheck(s, i % S.N, (i / S.N) | 0))
          return [i % S.N, (i / S.N) | 0];
      return null;
    });
    if (rap) {
      await tool('build', 'Lock');
      await clickTile(rap[0], rap[1]);
      const n = await p.evaluate(() => window.wakeline.state.locks.length);
      say('lock on rapids at', rap, ':', await toast(), '| locks now', n);
      expect(n === 1, 'a lock is built on the rapids by clicking');
    } else {
      say('no rapids with a lock site on the home coast of this map');
      incomplete.push('no rapids to put a lock on');
    }
    // 2. buy a region from the Land panel, by clicking
    await p.evaluate(() => window.wakeline.openPanel('land'));
    await frames(p, 2);
    const target = await p.evaluate(() => {
      const S = window.wakeline.Sim,
        s = window.wakeline.state;
      return S.REGION_GRID.find(id => S.regionInfo(s, id).canBuy && s.towns.some(t => S.regionAt(t.x, t.y) === id));
    });
    await p.click(`[data-rg="${target}"]`);
    await frames(p, 2);
    await p.click('#buyrg');
    await p.click('#ayes');
    await frames(p, 2);
    const owned = await p.evaluate(() => window.wakeline.state.regions.owned);
    say('bought', target, ':', await toast(), '| owned', owned.join());
    expect(!!target && owned.includes(target), 'a region with a town is bought from the Land panel');
    // 3. a pier in the new region and one at home, a shipyard, and a ferry between them, all by clicks
    const plan = await p.evaluate(id => {
      const W = window.wakeline,
        S = W.Sim,
        s = W.state;
      const pier = t => {
        for (let r = 1; r <= 5; r++)
          for (let dy = -r; dy <= r; dy++)
            for (let dx = -r; dx <= r; dx++) {
              const x = t.x + dx,
                y = t.y + dy;
              if (!S.placeCheck(s, 'paxterm', x, y) && S.wetDepth(s.depth[S.berthFor(s, x, y)], 2)) return [x, y];
            }
        return null;
      };
      for (const a of s.towns.filter(t => S.regionAt(t.x, t.y) === id)) {
        const pa = pier(a);
        if (!pa) continue;
        for (const h of s.towns
          .filter(t => S.regionAt(t.x, t.y) === 'c')
          .sort((u, v) => Math.hypot(u.x - a.x, u.y - a.y) - Math.hypot(v.x - a.x, v.y - a.y))) {
          const ph = pier(h);
          if (!ph) continue;
          if (S.findPath(s, S.berthFor(s, ph[0], ph[1]), S.berthFor(s, pa[0], pa[1]), 2))
            return { away: a.name, home: h.name, pa, ph };
        }
      }
      return null;
    }, target);
    if (!plan) {
      say('no ferry pair across the border on this map');
      incomplete.push('no ferry pair across the border');
    } else {
      const before = await p.evaluate(() => window.wakeline.state.terms.filter(t => !t.owner && !t.builtin).length);
      await tool('build', 'Passenger terminal');
      await clickTile(plan.pa[0], plan.pa[1]);
      say('pier in', plan.away, ':', await toast());
      await tool('build', 'Passenger terminal');
      await clickTile(plan.ph[0], plan.ph[1]);
      say('pier in', plan.home, ':', await toast());
      const yard = await p.evaluate(ph => {
        const W = window.wakeline,
          S = W.Sim,
          s = W.state;
        for (let r = 1; r <= 8; r++)
          for (let dy = -r; dy <= r; dy++)
            for (let dx = -r; dx <= r; dx++) {
              const x = ph[0] + dx,
                y = ph[1] + dy;
              if (
                !S.placeCheck(s, 'depot', x, y) &&
                S.wetDepth(s.depth[S.berthFor(s, x, y)], 2) &&
                S.findPath(s, S.berthFor(s, x, y), S.berthFor(s, ph[0], ph[1]), 2)
              )
                return [x, y];
            }
        return null;
      }, plan.ph);
      await tool('build', 'Shipyard');
      await clickTile(yard[0], yard[1]);
      say('shipyard:', await toast());
      await tool('route', 'Coastal ferry');
      await clickTile(plan.ph[0], plan.ph[1]);
      await clickTile(plan.pa[0], plan.pa[1]);
      say(
        'route tray:',
        await p
          .evaluate(() => (document.querySelector('#tray .trayside') || {}).innerText || '')
          .then(t => t.replace(/\n+/g, ' | ')),
      );
      expect(
        await p.evaluate(n => window.wakeline.state.terms.filter(t => !t.owner && !t.builtin).length === n + 3, before),
        'two piers and a shipyard are built by clicking',
      );
      await p.click('#rfin');
      await frames(p, 2);
      say('route:', await toast());
      expect(
        await p.evaluate(() => window.wakeline.state.routes.length === 1 && window.wakeline.state.ships.length === 1),
        'the ferry route opens with a ship',
      );
      await p.evaluate(() => {
        const W = window.wakeline;
        for (let k = 0; k < W.Sim.TPD * W.Sim.DPM * 3; k++) W.Sim.tick(W.state);
      });
      await frames(p, 3);
      const run = await p.evaluate(() => {
        const s = window.wakeline.state,
          r = s.routes[0];
        return r ? { name: r.name, income: Math.round(r.lastIncome), delivered: s.delivered } : null;
      });
      say('three months on', JSON.stringify(run));
      expect(!!run && run.delivered > 0, 'the ferry across the border carries passengers');
    }
    // 4. the end of a scenario: won, then keep sailing
    await p.evaluate(() => {
      const W = window.wakeline,
        s = W.Sim.create(W.Sim.SCENARIOS.ferry.seed, { scenario: 'ferry' });
      W.start(s);
      document.querySelector('#modal').hidden = true;
      W.ui.modal = null;
      s.cargoTotals = s.cargoTotals || {};
      s.cargoTotals.pax = 20000;
      s.delivered = 20000;
      for (let k = 0; k < W.Sim.TPD * W.Sim.DPM; k++) W.Sim.tick(s);
    });
    await frames(p, 4);
    const end = await p.evaluate(() => {
      const md = document.querySelector('#modal');
      return md.hidden ? '(no end screen)' : md.innerText.replace(/\n+/g, ' | ').slice(0, 220);
    });
    say('scenario end:', end);
    expect(
      await p.evaluate(() => {
        const s = window.wakeline.state;
        return !!(s.scenario && s.scenario.done);
      }),
      'the scenario is won',
    );
    expect(/won/i.test(end), 'the scenario result dialog says it was won');
    const keep = p.locator('#scok');
    expect((await keep.count()) === 1, 'the result dialog has a Keep sailing button');
    if (await keep.count()) {
      await keep.click();
      await frames(p, 3);
      const after = await p.evaluate(() => ({
        hidden: document.querySelector('#modal').hidden,
        paused: window.wakeline.ui.paused,
        modal: window.wakeline.ui.modal,
      }));
      say('after Keep sailing', JSON.stringify(after));
      expect(after.hidden && !after.modal, 'Keep sailing closes the dialog');
    }
    const audit = await p.evaluate(() => window.__ap.audit());
    say('audit', JSON.stringify(audit));
    say('PAGE ERRORS', errs.length);
    for (const e of [...new Set(errs)].slice(0, 8)) say(' -', e.slice(0, 400));
    if (incomplete.length) say('INCOMPLETE: ' + incomplete.join('; '));
    verdict([
      audit.length && audit.length + ' audit problems',
      errs.length && errs.length + ' page errors',
      fails.length && fails.length + ' steps failed: ' + fails.join('; '),
      incomplete.length && 'incomplete: ' + incomplete.join('; '),
    ]);
    await b.close();
  },
  saves: async args => {
    // Session 4: saves. A three-year company, then a save code round trip, an autosave and reload, a save file
    // downloaded and loaded back through the Company menu, and save sizes.
    const seed = +(args[0] || 6),
      months = +(args[1] || 36);
    const { b, p, errs } = await open({ width: 1366, height: 800 }, {});
    await p.evaluate(sd => {
      localStorage.clear();
      const W = window.wakeline,
        s = W.Sim.create(sd);
      W.start(s);
      document.querySelector('#modal').hidden = true;
      W.ui.modal = null;
      window.__ap.firstSteps(s);
      document.querySelector('#speed [data-v="p"]').click();
    }, seed);
    const probs = await campaign(p, months);
    const problems = probs.map(x => 'campaign: ' + x.msg); // everything that should fail this session, with the seed below
    console.log(
      'after campaign',
      JSON.stringify(await summary(p)),
      'problems',
      probs.map(x => x.msg),
    );
    const digest = () =>
      p.evaluate(() => {
        const s = window.wakeline.state;
        return JSON.stringify({
          tick: s.tick,
          money: Math.round(s.money),
          ships: s.ships.map(x => x.id + ':' + x.state + ':' + x.x.toFixed(2)).join(','),
          routes: s.routes.map(r => r.id + r.stops.join('-')).join(','),
          terms: s.terms.length,
          regions: s.regions && s.regions.owned.join(),
          rivals: s.rivals.map(r => r.routes.length).join(),
          delivered: s.delivered,
          guide: s.guide.done.join(),
          pressure: s.pressure,
        });
      });
    // the first field that differs between two digests, so a failure names what changed
    const firstDiff = (a, b) => {
      const x = JSON.parse(a),
        y = JSON.parse(b);
      const k = Object.keys(x).find(k => JSON.stringify(x[k]) !== JSON.stringify(y[k]));
      return k
        ? `${k}: ${JSON.stringify(x[k]).slice(0, 80)} became ${JSON.stringify(y[k]).slice(0, 80)}`
        : 'unknown field';
    };
    const sizes = await p.evaluate(async () => {
      const W = window.wakeline,
        json = W.Sim.serialize(W.state),
        code = await W.makeCode();
      return { json: json.length, code: code.length };
    });
    console.log(
      'save sizes: JSON',
      (sizes.json / 1024).toFixed(0),
      'KB; save code',
      (sizes.code / 1024).toFixed(0),
      'KB',
    );
    // 1. save code round trip
    const d0 = await digest();
    await p.evaluate(async () => {
      const W = window.wakeline,
        code = await W.makeCode(),
        st = await W.readCode(code);
      W.start(st);
      return true;
    });
    await frames(p, 2);
    const d1 = await digest();
    if (d0 !== d1) problems.push('save code round trip changed the company: ' + firstDiff(d0, d1));
    console.log('save code round trip identical:', d0 === d1);
    if (d0 !== d1) console.log('  before', d0.slice(0, 300), '\n  after ', d1.slice(0, 300));
    // 2. autosave, then reload the page
    await p.evaluate(() => window.wakeline.autosave());
    const stored = await p.evaluate(() => (localStorage.getItem('wakeline-save-v2') || '').length);
    console.log('autosave stored', (stored / 1024).toFixed(0), 'KB');
    await p.reload();
    await p.waitForTimeout(1500);
    await p.evaluate(() => {
      document.querySelector('#modal').hidden = true;
      window.wakeline.ui.modal = null;
      window.wakeline.ui.paused = true;
    }); // the pause button toggles, so set it
    const d2 = await digest();
    if (d1 !== d2) problems.push('autosave reload changed the company: ' + firstDiff(d1, d2));
    console.log('autosave reload identical:', d1 === d2);
    if (d1 !== d2) console.log('  before', d1.slice(0, 300), '\n  after ', d2.slice(0, 300));
    // 3. download a save file through the Company menu and load it back the same way
    await p.evaluate(() => window.wakeline.openPanel('menu'));
    await frames(p, 2);
    const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 15000 }), p.click('#dl')]);
    const file = path.join(OUT, 'play-save-' + seed + '.txt');
    await dl.saveAs(file);
    console.log('downloaded', dl.suggestedFilename(), (fs.statSync(file).size / 1024).toFixed(0), 'KB');
    await p.evaluate(() => {
      const W = window.wakeline;
      W.start(W.Sim.create(99));
    });
    await frames(p, 2);
    await p.evaluate(() => window.wakeline.openPanel('menu'));
    await frames(p, 2);
    const [fc] = await Promise.all([p.waitForEvent('filechooser', { timeout: 10000 }), p.click('#lf')]);
    await fc.setFiles(file);
    await replaceIfAsked(p, 5000);
    await p.waitForTimeout(2500);
    await p.evaluate(() => {
      window.wakeline.ui.paused = true;
    });
    const d3 = await digest();
    if (d2 !== d3) problems.push('save file round trip changed the company: ' + firstDiff(d2, d3));
    console.log('save file round trip identical:', d2 === d3);
    if (d2 !== d3) console.log('  before', d2.slice(0, 300), '\n  after ', d3.slice(0, 300));
    // 4. carry on for six months after all that
    await p.evaluate(() => {
      const W = window.wakeline,
        S = W.Sim;
      const st = () => W.state;
      const rnd = (() => {
        let a = 12345;
        return () => (a = (a * 1103515245 + 12345) >>> 0) / 4294967296;
      })();
      const pick = a => a[Math.floor(rnd() * a.length)];
      const log = [];
      function site(s, o, type, minDepth, avoid, draft) {
        const r = S.BUILD[type].radius || 3;
        let best = null,
          bd = 1e9;
        for (let dy = -r - 1; dy <= r + 1; dy++)
          for (let dx = -r - 1; dx <= r + 1; dx++) {
            const x = o.x + dx,
              y = o.y + dy;
            if (S.placeCheck(s, type, x, y)) continue;
            const b = S.berthFor(s, x, y);
            if (b < 0 || !S.wetDepth(s.depth[b], draft)) continue;
            if (avoid != null && !S.findPath(s, b, avoid, draft)) continue;
            const d = Math.hypot(dx, dy);
            if (d < bd) {
              bd = d;
              best = [x, y];
            }
          }
        return best;
      }
      function buildNear(s, o, type, draft, avoid) {
        const q = site(s, o, type, 0, avoid, draft);
        if (!q) return null;
        const r = S.build(s, type, q[0], q[1]);
        return r.ok ? r.term : null;
      }
      function yardFor(s, t, draft) {
        if (s.terms.some(d => d.type === 'depot' && S.findPath(s, d.berth, t.berth, draft))) return true;
        for (let r = 1; r <= 9; r++)
          for (let dy = -r; dy <= r; dy++)
            for (let dx = -r; dx <= r; dx++) {
              const x = t.x + dx,
                y = t.y + dy;
              if (S.placeCheck(s, 'depot', x, y)) continue;
              const b = S.berthFor(s, x, y);
              if (b >= 0 && S.wetDepth(s.depth[b], draft) && S.findPath(s, b, t.berth, draft))
                return S.build(s, 'depot', x, y).ok;
            }
        return false;
      }
      const unlocked = s =>
        Object.entries(S.SHIPS)
          .filter(([, v]) => S.unlockedAt(s, v.unlock))
          .map(([k]) => k);
      function connectTowns(s) {
        const ours = new Set(
          s.terms.filter(t => !t.owner && t.type === 'paxterm').flatMap(t => S.catchment(s, t).towns.map(x => x.id)),
        );
        const towns = s.towns.filter(t => S.owns(s, t.x, t.y)).sort((a, b) => b.pop - a.pop);
        const ships = unlocked(s).filter(k => S.SHIPS[k].kind === 'pax');
        for (const a of towns)
          for (const b of towns) {
            if (a === b || (ours.has(a.id) && ours.has(b.id))) continue;
            const dd = Math.hypot(a.x - b.x, a.y - b.y);
            if (dd < 8 || dd > 55) continue;
            for (const k of ships) {
              const d = S.SHIPS[k].draft;
              const ta = buildNear(s, a, 'paxterm', d);
              if (!ta) continue;
              const tb = buildNear(s, b, 'paxterm', d, ta.berth);
              if (!tb) {
                S.demolish(s, ta.id);
                continue;
              }
              if (!yardFor(s, ta, d)) {
                S.demolish(s, ta.id);
                S.demolish(s, tb.id);
                continue;
              }
              const r = S.createRoute(s, [ta.id, tb.id], k);
              if (!r.ok) {
                S.demolish(s, ta.id);
                S.demolish(s, tb.id);
                continue;
              }
              S.buyShip(s, r.route.id);
              log.push(`month ${s.month}: ferry ${a.name}-${b.name} (${k})`);
              return true;
            }
          }
        return false;
      }
      function connectCargo(s) {
        const ships = unlocked(s).filter(k => S.SHIPS[k].kind !== 'pax');
        const prods = s.inds.filter(
          o =>
            S.IND[o.type].makes &&
            S.owns(s, o.x, o.y) &&
            !s.terms.some(t => !t.owner && t.type === 'cargoterm' && S.catchment(s, t).inds.includes(o)),
        );
        for (const o of prods.sort(() => rnd() - 0.5)) {
          const c = S.IND[o.type].makes;
          const buyers = [
            ...s.inds.filter(q => S.IND[q.type].accepts && S.IND[q.type].accepts.includes(c)),
            ...(S.TOWN_CARGO.includes(c) ? s.towns : []),
          ]
            .filter(q => S.owns(s, q.x, q.y))
            .sort((q1, q2) => Math.hypot(q1.x - o.x, q1.y - o.y) - Math.hypot(q2.x - o.x, q2.y - o.y));
          for (const q of buyers.slice(0, 3))
            for (const k of ships.filter(k => S.SHIPS[k].carries.includes(c))) {
              const d = S.SHIPS[k].draft;
              const ta = buildNear(s, o, 'cargoterm', d);
              if (!ta) continue;
              const tb = buildNear(s, q, 'cargoterm', d, ta.berth);
              if (!tb) {
                S.demolish(s, ta.id);
                continue;
              }
              if (!yardFor(s, ta, d)) {
                S.demolish(s, ta.id);
                S.demolish(s, tb.id);
                continue;
              }
              const r = S.createRoute(s, [ta.id, tb.id], k);
              if (!r.ok) {
                S.demolish(s, ta.id);
                S.demolish(s, tb.id);
                continue;
              }
              S.buyShip(s, r.route.id);
              log.push(`month ${s.month}: ${c} ${o.name || o.type} -> ${q.name} (${k})`);
              return true;
            }
        }
        return false;
      }
      function firstSteps(s) {
        const g = s.suggest;
        if (!g) return;
        const a = S.build(s, 'paxterm', g.ax, g.ay).term,
          b = S.build(s, 'paxterm', g.bx, g.by).term;
        S.build(s, 'depot', g.yx, g.yy);
        if (a && b) {
          const r = S.createRoute(s, [a.id, b.id], g.ship);
          if (r.ok) S.buyShip(s, r.route.id);
        }
        const c = g.cargo;
        if (!c) return;
        const ca = S.build(s, 'cargoterm', c.ax, c.ay).term,
          cb = S.build(s, 'cargoterm', c.bx, c.by).term;
        if (c.yx != null) S.build(s, 'depot', c.yx, c.yy);
        if (ca && cb) {
          const r = S.createRoute(s, [ca.id, cb.id], c.ship);
          if (r.ok) S.buyShip(s, r.route.id);
        }
      }
      function monthly(s) {
        const acts = [];
        const money = () => s.money;
        if (money() > 160000 && rnd() < 0.6) acts.push(connectTowns(s) ? 'ferry' : 'no ferry');
        if (money() > 180000 && rnd() < 0.6) acts.push(connectCargo(s) ? 'cargo' : 'no cargo');
        // more ships on routes that make money
        for (const r of s.routes) {
          const sh = s.ships.filter(x => x.route === r.id);
          if (r.lastIncome > r.lastCost * 1.4 && sh.length < 6 && money() > S.SHIPS[r.shipType].price * 2.5) {
            if (S.buyShip(s, r.route ? r.route.id : r.id).ok) acts.push('ship+');
          }
        }
        // land, when rich
        if (s.regions && money() > S.landPrice(s) * 1.6) {
          const can = S.REGION_GRID.filter(id => S.regionInfo(s, id).canBuy);
          if (can.length) {
            const id = pick(can);
            const r = S.buyRegion(s, id);
            acts.push('land ' + id + ':' + r.ok);
          }
        }
        // a bit of everything else, now and then
        if (rnd() < 0.15 && s.terms.length) {
          const t = pick(s.terms.filter(t => !t.owner && !t.builtin));
          if (t) {
            const b = S.berthFor(s, t.x, t.y);
            const x = b % S.N,
              y = (b / S.N) | 0;
            const r = S.dredge(
              s,
              [
                [x + 1, y],
                [x + 2, y],
              ],
              2,
            );
            acts.push('dredge:' + r.ok);
          }
        }
        if (rnd() < 0.1) {
          const x = 2 + Math.floor(rnd() * (S.N - 4)),
            y = 2 + Math.floor(rnd() * (S.N - 4));
          const r = S.fill(s, [
            [x, y],
            [x + 1, y],
          ]);
          acts.push('fill:' + (r.ok ? 'ok' : r.msg.slice(0, 30)));
        }
        // timetable and pilot are route options; a full-load wait is a per-stop order. Record what the game said.
        if (rnd() < 0.08 && s.routes.length) {
          const r = pick(s.routes);
          if (rnd() < 0.5) {
            const k = pick(['timetable', 'pilot']),
              res = S.setRouteOption(s, r.id, k, rnd() < 0.5);
            acts.push('option ' + k + ':' + (res.ok ? 'ok' : res.msg));
          } else {
            const si = Math.floor(rnd() * r.stops.length),
              res = S.setOrder(s, r.id, si, { full: rnd() < 0.5, maxWait: 5 + Math.floor(rnd() * 20) });
            acts.push('order full:' + (res.ok ? 'ok' : res.msg));
          }
        }
        if (rnd() < 0.05) {
          S.setFareLevel(s, pick([0, 1, 2]));
          acts.push('fare');
        }
        if (rnd() < 0.05 && S.setDockFee) {
          S.setDockFee(s, pick([0, 1, 2]));
          acts.push('fee');
        }
        if (rnd() < 0.04) {
          const t = s.terms.find(
            t => !t.owner && !t.builtin && !s.routes.some(r => r.stops.includes(t.id)) && t.type !== 'depot',
          );
          if (t) acts.push('demolish idle:' + S.demolish(s, t.id).ok);
        }
        if (rnd() < 0.03 && s.routes.length > 2) {
          const r = s.routes.slice().sort((a, b) => a.lastIncome - a.lastCost - (b.lastIncome - b.lastCost))[0];
          if (r.lastIncome < r.lastCost) {
            const sh = s.ships.find(x => x.route === r.id);
            if (sh && S.sellShip) acts.push('sell:' + S.sellShip(s, sh.id).ok);
          }
        }
        if (rnd() < 0.02 && s.routes.length > 3 && S.deleteRoute) {
          const r = s.routes.slice().sort((a, b) => a.lastIncome - a.lastCost - (b.lastIncome - b.lastCost))[0];
          acts.push('delete route:' + (S.deleteRoute(s, r.id) || {}).ok);
        }
        const rap = rnd() < 0.05 && s.rapid ? [...s.rapid.keys()].filter(i => s.rapid[i] === 1) : [];
        if (rap.length) {
          const i = pick(rap);
          const r = S.buildLock(s, i % S.N, (i / S.N) | 0);
          acts.push('lock:' + r.ok);
        }
        return acts;
      }
      function audit() {
        const s = st(),
          bad = [],
          ships = [...s.ships, ...(s.rivalShips || [])],
          allRoutes = [...s.routes, ...s.rivals.flatMap(r => r.routes)];
        if (!Number.isFinite(s.money)) bad.push('money ' + s.money);
        for (const [k, v] of Object.entries(s.month0 || {}))
          if (typeof v === 'number' && !Number.isFinite(v)) bad.push('ledger ' + k + ' ' + v);
        for (const sh of ships) {
          if (!Number.isFinite(sh.x) || !Number.isFinite(sh.y)) {
            bad.push('ship position not a number: ' + sh.name);
            continue;
          }
          const tx = Math.floor(sh.x),
            ty = Math.floor(sh.y);
          if (!S.inMap(tx, ty)) bad.push('ship off the map: ' + sh.name);
          else if (sh.state === 'sail' && s.depth[S.idx(tx, ty)] < -0.4)
            bad.push(
              `ship sailing on land: ${sh.name} (${sh.state}) at ${tx},${ty} depth ${s.depth[S.idx(tx, ty)].toFixed(2)}`,
            );
          if (sh.route != null && !allRoutes.some(r => r.id === sh.route))
            bad.push('ship on a missing route: ' + sh.name);
          if (sh.cargo && sh.cargo.some(c => !Number.isFinite(c.amt != null ? c.amt : c.n)))
            bad.push('cargo amount not a number on ' + sh.name);
        }
        for (const t of s.terms) {
          if (!t.builtin && t.berth >= 0 && s.depth[t.berth] <= 0.2) bad.push('dry berth at ' + t.name);
          for (const id of t.docked || [])
            if (!ships.some(x => x.id === id)) bad.push('ghost ship docked at ' + t.name);
          for (const id of t.queue || []) if (!ships.some(x => x.id === id)) bad.push('ghost ship queued at ' + t.name);
        }
        for (const r of allRoutes)
          for (const id of r.stops) if (!s.terms.some(t => t.id === id)) bad.push('route stop missing on ' + r.name);
        for (const t of s.towns)
          if (!Number.isFinite(t.pop) || t.pop < 0) bad.push('town population ' + t.name + ' ' + t.pop);
        const txt = document.body.innerText,
          m = txt.match(/.{0,50}(\bNaN\b|undefined|\[object Object\]|Infinity|null\b).{0,50}/);
        if (m) bad.push('screen text: ' + m[0].replace(/\n/g, ' | '));
        const c = document.querySelector('#crash');
        if (c && !c.hidden) bad.push('crash screen: ' + c.innerText.slice(0, 200));
        return bad;
      }
      function poke() {
        // open a panel, an overlay or an inspector pick, as a curious player would
        const s = st(),
          what = rnd();
        if (what < 0.45) W.openPanel(pick(['routes', 'fleet', 'finance', 'board', 'chains', 'land', 'menu', null]));
        else if (what < 0.6) {
          const el = document.querySelector('#ovl');
          const opts = el ? [...el.options].map(o => o.value) : [];
          if (opts.length) W.setOverlay(pick(opts));
        } else {
          const all = [
            ...s.towns.map(o => ({ x: o.x, y: o.y })),
            ...s.inds.map(o => ({ x: o.x, y: o.y })),
            ...s.terms.map(o => ({ x: o.x, y: o.y })),
            ...s.ships.map(sh => ({ ship: sh.id })),
          ];
          const sel = pick(all);
          if (sel) {
            W.select(sel.ship ? { ship: sel.ship } : sel);
          }
        }
      }
      window.__ap = {
        log,
        firstSteps,
        monthly,
        audit,
        poke,
        connectTowns,
        connectCargo,
        site,
        buildNear,
        yardFor,
        rnd,
        pick,
      };
    });
    const after = await campaign(p, 6);
    console.log(
      'six more months',
      JSON.stringify(await summary(p)),
      'problems',
      after.map(x => x.msg),
    );
    console.log('PAGE ERRORS', errs.length);
    for (const e of [...new Set(errs)].slice(0, 8)) console.log(' -', e.slice(0, 400));
    problems.push(...after.map(x => 'after reloading: ' + x.msg));
    verdict([...problems.map(x => x + ` (seed ${seed})`), errs.length && errs.length + ' page errors']);
    await b.close();
  },
  'every-mode': async () => {
    // Session 5: every mode for two years: open sea, sandbox, and each scenario
    const { b, p, errs } = await open();
    const modes = await p.evaluate(() => [
      { open: true },
      { sandbox: true },
      ...Object.keys(window.wakeline.Sim.SCENARIOS).map(k => ({ scenario: k })),
    ]);
    const allProbs = [];
    for (const m of modes) {
      await p.evaluate(m => {
        const W = window.wakeline,
          seed = m.scenario ? W.Sim.SCENARIOS[m.scenario].seed : 11;
        const s = W.Sim.create(seed, m);
        W.start(s);
        document.querySelector('#modal').hidden = true;
        W.ui.modal = null;
        window.__ap.firstSteps(s);
        document.querySelector('#speed [data-v="p"]').click();
      }, m);
      await frames(p, 3);
      const probs = await campaign(p, 24);
      allProbs.push(...probs);
      const sc = await p.evaluate(() => {
        const s = window.wakeline.state;
        return s.scenario ? JSON.stringify(window.wakeline.Sim.scenarioStatus(s)) : '';
      });
      const modal = await p.evaluate(() => {
        const md = document.querySelector('#modal');
        return md && !md.hidden ? md.innerText.slice(0, 160).replace(/\n/g, ' | ') : '';
      });
      console.log(
        JSON.stringify(m),
        JSON.stringify(await summary(p)),
        sc,
        modal ? 'MODAL: ' + modal : '',
        probs.length ? 'PROBLEMS ' + probs.map(x => x.msg).join(' ; ') : '',
      );
      await p.screenshot({ path: shot('s5-' + (m.scenario || Object.keys(m)[0]) + '.png') });
      await p.evaluate(() => {
        const md = document.querySelector('#modal');
        if (md) md.hidden = true;
        window.wakeline.ui.modal = null;
      });
    }
    console.log('PAGE ERRORS', errs.length);
    for (const e of [...new Set(errs)].slice(0, 8)) console.log(' -', e.slice(0, 400));
    verdict([allProbs.length && allProbs.length + ' problems', errs.length && errs.length + ' page errors']);
    await b.close();
  },
  phone: async () => {
    // Session 6: a phone. Welcome screen, First steps, tapping Build and the map, panels, all at 390 x 844 with touch.
    const { b, p, errs } = await open({ width: 390, height: 844 }, { touch: true, mobile: true, dpr: 2 });
    await frames(p, 3);
    await p.screenshot({ path: shot('s6-welcome.png') });
    const boxes = async () =>
      p.evaluate(() =>
        Object.fromEntries(
          [
            '#top',
            '#dock',
            '#guide',
            '#panel',
            '#toasts',
            '#tray',
            '#trayinfo',
            '#modal .card, #modal > div',
            '#status',
          ].map(sel => {
            const e = document.querySelector(sel);
            if (!e || e.hidden || (!e.offsetParent && getComputedStyle(e).position !== 'fixed')) return [sel, null];
            const r = e.getBoundingClientRect();
            return [
              sel,
              r.width ? [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)] : null,
            ];
          }),
        ),
      );
    console.log('welcome', JSON.stringify(await boxes()));
    // close the welcome with "Set sail" (#wc), the normal company: never "Sandbox instead", which has no First steps
    const wb = await p.$$eval('#modal button', bs => bs.map(b => b.id + ':' + b.textContent.trim()));
    console.log('welcome buttons', wb.join(', '));
    const problems = [];
    await p.tap('#modal #wc').catch(e => problems.push('could not tap Set sail: ' + e.message.split('\n')[0]));
    await frames(p, 3);
    const game = await p.evaluate(() => ({
      seed: window.wakeline.state.seed,
      sandbox: !!window.wakeline.state.sandbox,
    }));
    console.log('company', JSON.stringify(game));
    if (game.sandbox) problems.push('the welcome started a sandbox instead of a normal company');
    await p.screenshot({ path: shot('s6-start.png') });
    console.log('playing', JSON.stringify(await boxes()));
    // overlaps between the fixed parts of the screen, leaving out a part and what it contains (the status line sits in the
    // dock), and then what matters: every button that should be usable can be reached, with nothing drawn over it
    const ov = (a, c) => a && c && a[0] < c[2] && c[0] < a[2] && a[1] < c[3] && c[1] < a[3];
    const bx = await boxes();
    const names = Object.keys(bx).filter(k => bx[k]);
    const nested = await p.evaluate(list => {
      const el = sel => document.querySelector(sel),
        out = {};
      for (const a of list)
        for (const c of list) if (a !== c && el(a) && el(c) && el(a).contains(el(c))) out[a + '|' + c] = true;
      return out;
    }, names);
    for (let i = 0; i < names.length; i++)
      for (let j = i + 1; j < names.length; j++)
        if (ov(bx[names[i]], bx[names[j]]) && !nested[names[i] + '|' + names[j]] && !nested[names[j] + '|' + names[i]])
          console.log('  overlap:', names[i], names[j]);
    const blocked = await p.evaluate(() =>
      [...document.querySelectorAll('#top button, #guide button, #tools button, #speed button')]
        .filter(b => {
          const r = b.getBoundingClientRect();
          if (!r.width || !r.height) return false;
          // Both phone toolbars scroll sideways. A partially visible button's centre can be
          // outside its clipping row. Bring it into view, check the actual hit, then reset.
          const row = b.closest('#top .btns, #tools');
          const left = row && row.scrollLeft;
          try {
            if (row && /^(auto|scroll)$/.test(getComputedStyle(row).overflowX)) {
              const box = row.getBoundingClientRect();
              if (r.left < box.left || r.right > box.right) {
                row.scrollLeft += (r.left + r.right - box.left - box.right) / 2;
              }
            }
            const rect = b.getBoundingClientRect();
            const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
            return !hit || !b.contains(hit);
          } finally {
            if (row && row.scrollLeft !== left) row.scrollLeft = left;
          }
        })
        .map(b => (b.textContent || b.getAttribute('aria-label') || b.id).trim().slice(0, 24)),
    );
    if (blocked.length) problems.push('buttons covered by something else: ' + blocked.join(', '));
    // Show me on the First steps card, then a card, then a tap on the marked shore
    const sm = p.locator('#guide button[data-cat]');
    if (await sm.count()) {
      await sm.tap();
      await frames(p, 3);
    }
    await p.screenshot({ path: shot('s6-showme.png') });
    console.log('after Show me', JSON.stringify(await boxes()));
    const card = p.locator('#tray .tc', { hasText: 'Passenger terminal' }).first();
    if (await card.count()) {
      await card.tap();
      await frames(p, 2);
    }
    const m = await p.evaluate(() => {
      const s = window.wakeline.state,
        n = window.wakeline.Sim.guideNext(s);
      return n.at(s)[0];
    });
    const q = await p.evaluate(([x, y]) => {
      const R = window.wakeline.R;
      const v = R.project(x + 0.5, Math.max(0, R.hAt(x + 0.5, y + 0.5)), y + 0.5);
      const e = document.elementFromPoint(v.x, v.y);
      return [v.x, v.y, e.tagName + '#' + e.id];
    }, m);
    console.log('marked shore on screen at', q);
    // the point must pick the marked tile, on the map itself
    const picked = await p.evaluate(([x, y]) => {
      const W = window.wakeline,
        t = W.R.pick(W.state, x, y);
      return t ? [t.x, t.y] : null;
    }, q);
    if (!picked || picked[0] !== m[0] || picked[1] !== m[1] || !/CANVAS#gl/.test(q[2]))
      problems.push(
        `the tap point ${q.slice(0, 2).map(Math.round)} picks ${picked} on ${q[2]}, not the marked shore ${m}`,
      );
    const st0 = await p.evaluate(() => ({
      money: window.wakeline.state.money,
      terms: window.wakeline.state.terms.filter(t => !t.owner && !t.builtin).length,
    }));
    await p.touchscreen.tap(q[0], q[1]);
    await frames(p, 4); // the first tap shows the cost and spends nothing
    const st1 = await p.evaluate(() => ({
      money: window.wakeline.state.money,
      terms: window.wakeline.state.terms.filter(t => !t.owner && !t.builtin).length,
      status: document.querySelector('#status').textContent,
    }));
    console.log('after the first tap:', st1.status);
    if (st1.terms !== st0.terms || st1.money < st0.money - 1)
      problems.push('the first tap built or spent: ' + JSON.stringify([st0, st1]));
    await p.touchscreen.tap(q[0], q[1]);
    await frames(p, 4); // the second builds
    const st2 = await p.evaluate(
      ([x, y]) => ({
        terms: window.wakeline.state.terms.filter(t => !t.owner && !t.builtin).length,
        there: window.wakeline.state.terms.filter(t => !t.owner && !t.builtin && t.x === x && t.y === y).length,
        toast: [...document.querySelectorAll('#toasts > *')].map(e => e.innerText).join(' / '),
      }),
      m,
    );
    console.log('after the second tap', JSON.stringify(st2));
    if (st2.terms !== st0.terms + 1 || st2.there !== 1)
      problems.push(
        `the second tap should build exactly one terminal on the marked shore ${m} (seed ${game.seed}): ` +
          JSON.stringify(st2),
      );
    await p.screenshot({ path: shot('s6-built.png') });
    for (const pn of ['routes', 'finance', 'land', 'menu']) {
      await p.evaluate(pn => window.wakeline.openPanel(pn), pn);
      await frames(p, 2);
      await p.screenshot({ path: shot('s6-panel-' + pn + '.png') });
    }
    console.log('panel open', JSON.stringify(await boxes()));
    const audit = await p.evaluate(() => window.__ap.audit());
    console.log('audit', JSON.stringify(audit));
    console.log('PAGE ERRORS', errs.length);
    for (const e of [...new Set(errs)].slice(0, 8)) console.log(' -', e.slice(0, 400));
    verdict([
      ...problems,
      audit.length && audit.length + ' audit problems',
      errs.length && errs.length + ' page errors',
    ]);
    await b.close();
  },
  'edge-cases': async () => {
    // Session 8: edge cases. Inspect every kind of thing, the bank, refused demolitions, selling every ship, deleting a
    // busy route, running out of money, and resizing.
    const { b, p, errs } = await open();
    const probs = [],
      note = (k, v) => console.log(k.padEnd(44), typeof v === 'string' ? v : JSON.stringify(v));
    // problems the campaign helper finds after each month count too, with the month and what the company had just done
    const keep = (label, found) => {
      for (const x of found)
        probs.push(`${label}, month ${x.month}: ${x.msg}${x.acts ? ' (after: ' + x.acts + ')' : ''}`);
    };
    const audit = async label => {
      const bad = await p.evaluate(() => window.__ap.audit());
      if (bad.length) probs.push(label + ': ' + bad.join(' ; '));
      if (errs.length) probs.push(label + ': PAGE ERROR ' + errs.splice(0).join(' / ').slice(0, 500));
    };
    await p.evaluate(() => {
      const W = window.wakeline,
        s = W.Sim.create(14);
      W.start(s);
      document.querySelector('#modal').hidden = true;
      W.ui.modal = null;
      window.__ap.firstSteps(s);
      document.querySelector('#speed [data-v="p"]').click();
    });
    keep('opening campaign', await campaign(p, 40)); // past the gentle start, so rivals are about
    note('company', await summary(p));
    // 1. inspect one of everything
    const picks = await p.evaluate(() => {
      const s = window.wakeline.state,
        S = window.wakeline.Sim,
        out = [];
      const add = (label, sel) => sel && out.push([label, sel]);
      add('town', s.towns[0] && { x: s.towns[0].x, y: s.towns[0].y });
      for (const t of ['mine', 'refinery', 'oilrig', 'fishery', 'cannery']) {
        const o = s.inds.find(o => o.type === t);
        add(t, o && { x: o.x, y: o.y });
      }
      const own = s.terms.find(t => !t.owner && !t.builtin && t.type !== 'depot'),
        yard = s.terms.find(t => t.type === 'depot'),
        rival = s.terms.find(t => t.owner),
        rig = s.terms.find(t => t.builtin);
      add('own terminal', own && { x: own.x, y: own.y });
      add('shipyard', yard && { x: yard.x, y: yard.y });
      add('rival terminal', rival && { x: rival.x, y: rival.y });
      add('rig terminal', rig && { x: rig.x, y: rig.y });
      const lk = (s.locks || [])[0];
      add('lock', lk && { x: lk.x, y: lk.y });
      const rp = [...s.rapid.keys()].find(i => s.rapid[i] === 1);
      add('rapids', rp != null && { x: rp % S.N, y: (rp / S.N) | 0 });
      const deep = [...s.depth.keys()].find(i => s.depth[i] > 6);
      add('deep sea', { x: deep % S.N, y: (deep / S.N) | 0 });
      const shore = [...s.depth.keys()].find(i => s.depth[i] < -0.5 && !s.occ[i]);
      add('shore', { x: shore % S.N, y: (shore / S.N) | 0 });
      add('own ship', s.ships[0] && { ship: s.ships[0].id });
      add('rival ship', s.rivalShips[0] && { ship: s.rivalShips[0].id });
      const away = s.towns.find(t => !S.owns(s, t.x, t.y));
      add('town on land not owned', away && { x: away.x, y: away.y });
      return out;
    });
    for (const [label, sel] of picks) {
      await p.evaluate(sel => window.wakeline.select(sel), sel);
      await frames(p, 2);
      const panel = await p.evaluate(() =>
        document.querySelector('#panel').innerText.split('\n').filter(Boolean).slice(0, 2).join(' · '),
      );
      const btns = await p.$$eval('#panel button', bs =>
        bs.map(b => b.id || b.textContent.trim()).filter(t => t && t !== '×'),
      );
      note('inspect ' + label, panel + '  [' + btns.join(', ') + ']');
      await audit('inspect ' + label);
    }
    note(
      'missing from this map',
      [
        'town',
        'mine',
        'refinery',
        'oilrig',
        'fishery',
        'cannery',
        'own terminal',
        'shipyard',
        'rival terminal',
        'rig terminal',
        'lock',
        'rapids',
        'deep sea',
        'shore',
        'own ship',
        'rival ship',
        'town on land not owned',
      ]
        .filter(k => !picks.some(([l]) => l === k))
        .join(', ') || 'nothing',
    );
    // 2. the bank, through the Finance panel
    await p.evaluate(() => window.wakeline.openPanel('finance'));
    await frames(p, 2);
    const m0 = await p.evaluate(() => window.wakeline.state.money);
    await p.click('#borrow');
    await frames(p, 2);
    const m1 = await p.evaluate(() => ({ money: window.wakeline.state.money, loan: window.wakeline.state.loan }));
    note('borrow', { before: Math.round(m0), after: Math.round(m1.money), loan: m1.loan });
    const repay = p.locator('#repay');
    if (await repay.count()) {
      await repay.click();
      await frames(p, 2);
    }
    note(
      'repay',
      await p.evaluate(() => ({
        money: Math.round(window.wakeline.state.money),
        loan: window.wakeline.state.loan,
        toast: [...document.querySelectorAll('#toasts > *')]
          .slice(-1)
          .map(e => e.innerText)
          .join(''),
      })),
    );
    await audit('bank');
    // 3. demolish a terminal in use and a shipyard, from the inspector
    const used = await p.evaluate(() => {
      const s = window.wakeline.state,
        t = s.terms.find(t => !t.owner && s.routes.some(r => r.stops.includes(t.id)));
      return { x: t.x, y: t.y };
    });
    await p.evaluate(sel => window.wakeline.select(sel), used);
    await frames(p, 2);
    await p.click('#demo');
    await frames(p, 2);
    note(
      'demolish a terminal in use',
      await p.evaluate(() =>
        [...document.querySelectorAll('#toasts > *')]
          .slice(-1)
          .map(e => e.innerText)
          .join(''),
      ),
    );
    await audit('demolish in use');
    // 4. sell every ship on one route from the inspector, then delete a route with ships docked
    const rid = await p.evaluate(() => window.wakeline.state.routes[0].id);
    for (let k = 0; k < 12; k++) {
      const sid = await p.evaluate(rid => {
        const sh = window.wakeline.state.ships.find(x => x.route === rid);
        return sh ? sh.id : null;
      }, rid);
      if (sid == null) break;
      await p.evaluate(sid => window.wakeline.select({ ship: sid }), sid);
      await frames(p, 2);
      if (await p.locator('#sell').count()) {
        await p.click('#sell');
        await frames(p, 2);
        await p.click('#ayes');
        await frames(p, 2);
      } else {
        note('no sell button for ship', sid);
        break;
      }
    }
    note(
      'route with no ships',
      await p.evaluate(rid => {
        const s = window.wakeline.state,
          r = s.routes.find(r => r.id === rid);
        return r ? r.name + ', ships: ' + s.ships.filter(x => x.route === rid).length : 'gone';
      }, rid),
    );
    keep('route with no ships', await campaign(p, 2));
    await audit('route with no ships');
    const busy = await p.evaluate(() => {
      const s = window.wakeline.state;
      const t = s.terms.find(t => t.docked && t.docked.some(id => s.ships.some(x => x.id === id)));
      if (!t) return null;
      const sh = s.ships.find(x => t.docked.includes(x.id));
      return sh.route;
    });
    if (busy != null) {
      const r = await p.evaluate(rid => {
        const W = window.wakeline,
          out = W.Sim.deleteRoute(W.state, rid);
        return out.ok;
      }, busy);
      note('delete a route with a ship docked', r);
      keep('deleted busy route', await campaign(p, 2));
      await audit('deleted busy route');
    }
    // 5. resize to a small laptop and a narrow window, open panels
    for (const vp of [
      { width: 1024, height: 640 },
      { width: 760, height: 900 },
      { width: 1366, height: 800 },
    ]) {
      await p.setViewportSize(vp);
      await frames(p, 3);
      for (const pn of ['routes', 'finance', 'land']) {
        await p.evaluate(pn => window.wakeline.openPanel(pn), pn);
        await frames(p, 2);
      }
      const over = await p.evaluate(() => {
        const a = document.querySelector('#panel').getBoundingClientRect(),
          d = document.querySelector('#dock').getBoundingClientRect(),
          t = document.querySelector('#top').getBoundingClientRect();
        return {
          panelBottom: Math.round(a.bottom),
          dockTop: Math.round(d.top),
          panelTop: Math.round(a.top),
          topBottom: Math.round(t.bottom),
          overlapsDock: a.bottom > d.top + 1 && a.right > d.left && a.left < d.right,
          overlapsTop: a.top < t.bottom - 1,
        };
      });
      note(`layout at ${vp.width}x${vp.height}`, over);
      await p.screenshot({ path: shot(`s8-${vp.width}.png`) });
      await audit('layout ' + vp.width);
    }
    // 6. run out of money with the loan maxed: three months in the red and the bank takes the fleet
    await p.evaluate(() => {
      const W = window.wakeline,
        s = W.state;
      s.loan = W.Sim.LOAN_MAX;
      s.money = -2e6;
      W.openPanel(null);
    });
    for (let k = 0; k < 4; k++) {
      await p.evaluate(() => {
        const W = window.wakeline;
        for (let i = 0; i < W.Sim.TPD * W.Sim.DPM; i++) W.Sim.tick(W.state);
      });
      await frames(p, 3);
    }
    note(
      'game over',
      await p.evaluate(() => ({
        over: window.wakeline.state.gameOver,
        modal: document.querySelector('#modal').hidden
          ? ''
          : document.querySelector('#modal').innerText.slice(0, 200).replace(/\n/g, ' | '),
      })),
    );
    await p.screenshot({ path: shot('s8-over.png') });
    const btns = await p.$$eval('#modal button', bs => bs.map(b => b.id + ':' + b.textContent.trim()));
    note('game over buttons', btns.join(', '));
    const first = await p.$('#modal button');
    if (first) {
      await first.click();
      await frames(p, 3);
    }
    note('after the first button', await summary(p));
    await audit('after game over');
    console.log('PROBLEMS', probs.length);
    for (const x of probs) console.log(' -', x.slice(0, 600));
    console.log('PAGE ERRORS', errs.length);
    for (const e of [...new Set(errs)].slice(0, 8)) console.log(' -', e.slice(0, 400));
    verdict([probs.length && probs.length + ' problems', errs.length && errs.length + ' page errors']);
    await b.close();
  },
  monkey: async args => {
    // Session 7: a monkey. Random buttons, selects, keys, wheel, map clicks and drags with whatever tool is chosen.
    // node test/play.mjs monkey [map seed] [actions] [action seed]: the action seed (the map seed if not given) decides
    // the sequence of actions, so a failing run can be repeated exactly. Both seeds are printed.
    const seed = +(args[0] || 3),
      N = +(args[1] || 300),
      actSeed = +(args[2] || seed);
    console.log('map seed', seed, '· action seed', actSeed, '·', N, 'actions');
    const { b, p, errs } = await open();
    await p.evaluate(sd => {
      const W = window.wakeline,
        s = W.Sim.create(sd, { sandbox: true });
      W.start(s);
      document.querySelector('#modal').hidden = true;
      W.ui.modal = null;
      window.__ap.firstSteps(s);
      for (let k = 0; k < 6; k++) window.__ap.monthly(s);
      for (let k = 0; k < W.Sim.TPD * W.Sim.DPM * 3; k++) W.Sim.tick(s);
    }, seed);
    await frames(p, 3);
    let r = actSeed >>> 0;
    const rnd = () => (r = (r * 1103515245 + 12345) >>> 0) / 4294967296,
      pick = a => a[Math.floor(rnd() * a.length)];
    const problems = [],
      hist = [];
    // Panels redraw themselves a few times a second, replacing their buttons, so the monkey clicks where a button is on
    // screen with the mouse, as a player does, rather than waiting for one element to hold still. A control that has
    // gone before it can be measured or chosen is an expected miss: counted, not a failure, unless most actions miss.
    // Anything else an action throws is a failure.
    let missed = 0,
      tried = 0;
    const unexpected = (i, what, e) =>
      problems.push({
        i,
        msg:
          'ACTION ERROR ' +
          what +
          ': ' +
          String((e && e.message) || e)
            .split('\n')[0]
            .slice(0, 300),
        recent: hist.slice(-5).join(' > '),
      });
    const SKIP = /Reload|Download|Save file|Load file|Copy|Paste|Export|Report|Send/i;
    for (let i = 0; i < N; i++) {
      const kind = rnd();
      let did = '';
      try {
        if (kind < 0.42) {
          await p.$$eval('[data-monkey]', els => els.forEach(e => delete e.dataset.monkey));
          const btns = await p.$$eval('button:not([disabled]), .tc, [role=button]', els =>
            els
              .filter(e => {
                const r = e.getBoundingClientRect();
                const st = getComputedStyle(e);
                return r.width > 2 && r.height > 2 && st.visibility !== 'hidden' && !e.closest('[hidden]');
              })
              .map(e => (e.innerText || e.title || e.id || e.className).trim().slice(0, 40)),
          );
          const ok = btns.map((t, k) => [t, k]).filter(([t]) => !SKIP.test(t));
          if (ok.length) {
            const [t] = pick(ok);
            did = 'button "' + t.replace(/\n/g, ' ') + '"';
            tried++;
            // find it again by its label just before the click, and click the middle of where it is drawn
            const at = await p.evaluate(t => {
              const e = [...document.querySelectorAll('button:not([disabled]), .tc, [role=button]')].find(
                e =>
                  (e.innerText || e.title || e.id || e.className).trim().slice(0, 40) === t && !e.closest('[hidden]'),
              );
              if (!e) return null;
              e.scrollIntoView({ block: 'nearest' });
              const r = e.getBoundingClientRect();
              return r.width > 2 && r.height > 2 && r.bottom > 0 && r.top < innerHeight
                ? [r.left + r.width / 2, r.top + r.height / 2]
                : null;
            }, t);
            if (at) await p.mouse.click(at[0], at[1]);
            else {
              missed++;
              did += ' (gone before the click)';
            }
          }
        } else if (kind < 0.5) {
          await p.$$eval('[data-monkeys]', els => els.forEach(e => delete e.dataset.monkeys));
          const sels = await p.$$eval('select', els =>
            els
              .filter(e => e.offsetParent)
              .map((e, k) => {
                e.dataset.monkeys = String(k);
                return [k, [...e.options].map(o => o.value)];
              }),
          );
          if (sels.length) {
            const [k, opts] = pick(sels);
            const v = pick(opts);
            did = 'select ' + v;
            tried++;
            // the select at that place in the page now (a redraw replaces it): choose the value as a player would
            const done = await p.evaluate(
              ([k, v]) => {
                const e = [...document.querySelectorAll('select')].filter(e => e.offsetParent)[k];
                if (!e || ![...e.options].some(o => o.value === v)) return false;
                e.focus();
                e.value = v;
                e.dispatchEvent(new Event('input', { bubbles: true }));
                e.dispatchEvent(new Event('change', { bubbles: true }));
                e.blur();
                return true;
              },
              [k, v],
            );
            if (!done) {
              missed++;
              did += ' (gone before the choice)';
            }
          }
        } else if (kind < 0.75) {
          const x = 80 + rnd() * 1200,
            y = 160 + rnd() * 520;
          did = `map click ${x | 0},${y | 0} tool ${await p.evaluate(() => window.wakeline.ui.tool.kind)}`;
          if (rnd() < 0.3) {
            await p.mouse.move(x, y);
            await p.mouse.down();
            await p.mouse.move(x + 60 * (rnd() - 0.5), y + 60 * (rnd() - 0.5), { steps: 3 });
            await p.mouse.up();
            did += ' (drag)';
          } else await p.mouse.click(x, y);
        } else if (kind < 0.85) {
          const k = pick([
            'Escape',
            'b',
            'B',
            'w',
            'a',
            's',
            'd',
            ' ',
            '1',
            '2',
            '3',
            'Delete',
            'Enter',
            'F3',
            'q',
            'e',
            'r',
          ]);
          did = 'key ' + k;
          await p.keyboard.press(k);
        } else if (kind < 0.9) {
          did = 'wheel';
          await p.mouse.move(683, 400);
          await p.mouse.wheel(0, (rnd() - 0.5) * 900);
        } else {
          did = 'time';
          await p.evaluate(() => {
            const W = window.wakeline;
            for (let k = 0; k < W.Sim.TPD * 5; k++) W.Sim.tick(W.state);
          });
        }
      } catch (e) {
        did += ' THREW ' + e.message.split('\n')[0];
        unexpected(i, did, e);
      }
      hist.push(did);
      await frames(p, 1);
      if (i % 10 === 9 || errs.length) {
        const bad = await p.evaluate(() => (window.__ap ? window.__ap.audit() : ['autopilot gone (page reloaded?)']));
        for (const x of bad)
          if (!problems.some(q => q.msg === x)) problems.push({ i, msg: x, recent: hist.slice(-5).join(' > ') });
        if (errs.length) {
          for (const e of errs.splice(0))
            problems.push({ i, msg: 'PAGE ERROR ' + e.slice(0, 400), recent: hist.slice(-6).join(' > ') });
        }
      }
    }
    await p.screenshot({ path: shot('s7-' + seed + '.png') });
    console.log('did', N, 'actions; last ones:', hist.slice(-6).join(' > '));
    console.log(`clicks and choices: ${tried}, of which ${missed} found the control gone`);
    console.log('PROBLEMS', problems.length);
    for (const x of problems.slice(0, 25)) console.log(' - #' + x.i, x.msg, '\n     after:', x.recent);
    verdict([
      problems.length && problems.length + ' problems (page and action errors included)',
      errs.length && errs.length + ' page errors',
      tried >= 20 &&
        missed > tried / 2 &&
        `${missed} of ${tried} clicks and choices missed their control: the session did not exercise the interface`,
    ]);
    await b.close();
  },
};

const [which, ...args] = process.argv.slice(2);
if (which === 'all') {
  const failed = [];
  for (const [name, run] of Object.entries(SESSIONS)) {
    console.log('\n=== ' + name);
    const before = process.exitCode;
    process.exitCode = 0;
    await run([]);
    if (process.exitCode) failed.push(name);
    process.exitCode = before || process.exitCode;
  }
  console.log('\n' + (failed.length ? 'FAILED sessions: ' + failed.join(', ') : 'all sessions PASSED'));
} else if (SESSIONS[which]) await SESSIONS[which](args);
else {
  console.error('Usage: node test/play.mjs <' + Object.keys(SESSIONS).join('|') + '|all> [arguments]');
  process.exitCode = 2;
}
