// Running a company: ships, cargo, towns, tides and the guide; regions and land; the sandbox; a large fleet.
// A section that throws is reported as a failure and the next one still runs.
const check = require('./lib/check.cjs');

(async () => {
  await check.section(
    'Version 0.2 systems: tides, rapids and locks, pilots, route orders and timetables, fares, rivals that build their own terminals, first steps, challenges, scenarios, supply chains and the deep-water payback target.',
    async () => {
      // Version 0.2 systems: tides, rapids and locks, pilots, route orders and timetables, fares, rivals that build
      // their own terminals, first steps, challenges, scenarios, supply chains and the deep-water payback target.
      const check = require('./lib/check.cjs');
      // sets a company's date: month, day and tick move together, as a save requires
      const atMonth = (s, m) => {
        s.month = m;
        s.day = m * 30;
        s.tick = m * 300;
      };
      const Sim = require('./lib/sim.cjs');
      const { N, idx, TPD, DPM } = Sim;
      const month = (s, n = 1) => {
        for (let k = 0; k < TPD * DPM * n; k++) Sim.tick(s);
      };

      // a company on the guaranteed first route, with money to spare
      function firstRoute(seed, shipType = 'coastferry', ships = 1) {
        const s = Sim.create(seed);
        s.money = 5e6;
        const g = Sim.mapGuarantees(s);
        const A = Sim.build(s, 'paxterm', g.route.a.x, g.route.a.y).term,
          B = Sim.build(s, 'paxterm', g.route.b.x, g.route.b.y).term;
        let yard = null;
        for (let dy = -8; dy <= 8 && !yard; dy++)
          for (let dx = -8; dx <= 8 && !yard; dx++) {
            const x = g.route.a.x + dx,
              y = g.route.a.y + dy;
            if (
              !Sim.placeCheck(s, 'depot', x, y) &&
              Sim.wetDepth(s.depth[Sim.berthFor(s, x, y)], 2) &&
              Sim.findPath(s, Sim.berthFor(s, x, y), A.berth, 2)
            )
              yard = Sim.build(s, 'depot', x, y);
          }
        const r = Sim.createRoute(s, [A.id, B.id], shipType).route;
        for (let k = 0; k < ships; k++) Sim.buyShip(s, r.id);
        return { s, A, B, r };
      }

      // ---- tides
      {
        const s = Sim.create(3),
          vals = [];
        for (let k = 0; k < Sim.TIDE_PERIOD * 2; k++) {
          vals.push(Sim.tide(s));
          s.tick++;
        }
        check(
          Math.max(...vals) > Sim.TIDE_MAX * 0.98 && Math.min(...vals) < 0.1,
          'at spring tides the tide runs from near 0 to about ' + Sim.TIDE_MAX + ', once every two days',
        );
        const highAt = day => {
          let m = 0;
          for (let k = 0; k < Sim.TIDE_PERIOD; k++)
            m = Math.max(m, Sim.tide({ tick: Math.round(day * Sim.TPD) - Sim.TIDE_PERIOD / 2 + k }));
          return m;
        };
        check(
          Math.abs(highAt(Sim.LUNAR_HALF / 2) - Sim.TIDE_MAX * Sim.NEAP) < 0.02 &&
            Math.abs(highAt(Sim.LUNAR_HALF) - Sim.TIDE_MAX) < 0.02,
          `a week after spring tides, neap high water is only ${(Sim.TIDE_MAX * Sim.NEAP).toFixed(2)}, and the springs come back every ${Sim.LUNAR_HALF} days`,
        );
        let tidal = -1,
          from = -1;
        for (let i = 0; i < N * N && tidal < 0; i++) {
          if (!Sim.tidalTile(s, i, 2) || s.depth[i] > 1.85) continue;
          const x = i % N,
            y = (i / N) | 0;
          for (const [dx, dy] of [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ]) {
            const X = x + dx,
              Y = y + dy;
            if (Sim.inMap(X, Y) && s.depth[idx(X, Y)] >= 2) {
              tidal = i;
              from = idx(X, Y);
              break;
            }
          }
        }
        check(
          tidal >= 0,
          'maps have tidal water: too shallow for coastal ships at low water, deep enough at high water',
        );
        const f = firstRoute(3),
          sh = f.s.ships[0];
        f.r.pilot = false;
        sh.state = 'sail';
        sh.path = Int32Array.of(from, tidal, from);
        sh.pi = 0;
        sh.t = 0;
        while (Sim.tide(f.s) > 0.1) f.s.tick++;
        Sim.tick(f.s);
        check(sh.hold === 'tide' && sh.pi === 0, 'a ship waits at anchor for the tide');
        let waited = 0;
        while (sh.pi === 0 && waited < 10) {
          Sim.tick(f.s);
          waited++;
        }
        check(
          sh.pi >= 1 && waited <= Sim.TIDE_PERIOD,
          'and crosses when the tide comes in (' + waited + ' ticks later)',
        );
      }

      // ---- rapids and locks
      {
        const f = firstRoute(1, 'riverferry', 2),
          s = f.s;
        let c = -1;
        for (let i = 0; i < N * N; i++)
          if (s.rapid[i] === 1 && s.depth[i] >= 0.6) {
            c = i;
            break;
          }
        check(c >= 0, 'rivers have rapids');
        const x = c % N,
          y = (c / N) | 0,
          ew = s.depth[c - 1] >= 0.6,
          a = ew ? c - 1 : c - N,
          b = ew ? c + 1 : c + N;
        check(!Sim.findPath(s, a, b, 1), 'no ship can pass the rapids');
        check(/rapids/.test(Sim.lockCheck(s, 2, 2) || ''), 'a lock needs rapids');
        const bank = ew ? c - N : c - 1;
        if (s.rapid[bank])
          check(
            /middle/.test(Sim.lockCheck(s, bank % N, (bank / N) | 0) || ''),
            'a lock goes in the middle of the river, not on the bank',
          );
        const money = s.money,
          r = Sim.buildLock(s, x, y);
        check(
          r.ok && s.money === money - Sim.LOCK.cost && !!Sim.findPath(s, a, b, 1),
          'a lock opens the river for $' + Sim.LOCK.cost.toLocaleString(),
        );
        check(!Sim.findPath(s, a, b, 3), 'locks take small craft and coastal ships, not big ships');
        // two ships reach the lock together: one goes through, the other waits its turn
        const [s1, s2] = s.ships;
        f.r.pilot = false;
        for (const sh of [s1, s2]) {
          sh.state = 'sail';
          sh.path = Int32Array.of(a, c, b, c, a);
          sh.pi = 0;
          sh.t = 0;
        }
        while (Sim.tide(s) < 0.75) s.tick++;
        Sim.tick(s);
        const lk = s.locks[0];
        check(
          lk.passes === 1 && [s1.hold, s2.hold].every(h => h === 'lock'),
          'one ship enters the lock and the other queues',
        );
        let t = 0;
        while ((s1.pi < 2 || s2.pi < 1) && t < 40) {
          Sim.tick(s);
          t++;
        }
        check(lk.passes >= 2 && t >= Sim.LOCK.ticks, 'the second ship goes through after the first (' + t + ' ticks)');
        const day0 = s.month0.upkeep;
        for (let k = 0; k < TPD; k++) Sim.tick(s);
        check(s.month0.upkeep - day0 > (Sim.LOCK.upkeep / DPM) * 0.99, 'locks cost upkeep');
      }

      // ---- pilots
      {
        const f = firstRoute(2, 'coastferry', 2);
        month(f.s, 3);
        check(
          f.s.last.pilots > 0 && f.s.last.pilots % Sim.PILOT_FEE[2] === 0,
          'pilots charge $' + Sim.PILOT_FEE[2] + ' a call for coastal ships ($' + f.s.last.pilots + ' last month)',
        );
        const g = firstRoute(2, 'coastferry', 3);
        Sim.setRouteOption(g.s, g.r.id, 'pilot', false);
        // count each grounding as it happens (the event log keeps only the latest 300 messages), over enough calls
        // (about 250 in five years) that a 3% risk shows up
        let aground = 0;
        const was = new Map();
        for (let k = 0; k < TPD * DPM * 60; k++) {
          Sim.tick(g.s);
          for (const sh of g.s.ships) {
            const now = sh.state === 'aground';
            if (now && !was.get(sh.id)) aground++;
            was.set(sh.id, now);
          }
        }
        const calls = g.s.ships.reduce((a, sh) => a + sh.trips, 0);
        check(
          g.s.last.pilots === 0 && aground > 0 && aground < calls * 0.08,
          'without pilots there are no fees, but ships sometimes run aground (' + aground + ' in ' + calls + ' calls)',
        );
      }

      // ---- route orders and timetables
      {
        const f = firstRoute(4, 'coastferry', 1),
          s = f.s;
        check(!Sim.setOrder(s, f.r.id, 5, {}).ok, 'orders need a real stop');
        Sim.setOrder(s, f.r.id, 0, { full: true, maxWait: 99 });
        check(f.r.orders[0].maxWait === 60, 'the longest full-load wait is 60 days');
        Sim.setOrder(s, f.r.id, 0, { full: true, maxWait: 2 });
        let held = 0,
          longest = 0,
          run = 0;
        for (let k = 0; k < TPD * DPM * 4; k++) {
          Sim.tick(s);
          const sh = s.ships[0];
          if (sh.hold === 'full') {
            held++;
            run++;
            longest = Math.max(longest, run);
          } else run = 0;
        }
        check(
          held > 0 && longest <= 2 * TPD + TPD,
          'a ship waits for a full load, but no longer than the stop allows (' + longest + ' ticks)',
        );
        Sim.setOrder(s, f.r.id, 0, { full: false, load: [] });
        Sim.setOrder(s, f.r.id, 1, { load: [] });
        const d0 = s.delivered;
        month(s, 2);
        check(s.delivered - d0 < 400, 'loading nothing carries next to nothing (' + (s.delivered - d0) + ')');
        Sim.setOrder(s, f.r.id, 0, { load: null });
        Sim.setOrder(s, f.r.id, 1, { load: null, unload: [] });
        Sim.setOrder(s, f.r.id, 0, { unload: [] });
        const d1 = s.delivered;
        month(s, 2);
        check(s.delivered === d1, 'unloading nothing delivers nothing');
        const t = firstRoute(5, 'coastferry', 3);
        Sim.setRouteOption(t.s, t.r.id, 'timetable', true);
        let tt = 0;
        for (let k = 0; k < TPD * DPM * 8; k++) {
          Sim.tick(t.s);
          for (const sh of t.s.ships) if (sh.hold === 'timetable') tt++;
        }
        check(
          t.r.lap > 0 && Sim.timetableGap(t.s, t.r) > 0 && tt > 0,
          'a timetable spaces three ships about ' + Math.round(Sim.timetableGap(t.s, t.r)) + ' ticks apart',
        );
      }

      // ---- fares and rivals
      {
        const f = firstRoute(6, 'coastferry', 2),
          s = f.s;
        s.fareLevel = 0;
        const lo = Sim.activeCargo(s).get(f.A.id).get('pax');
        s.fareLevel = 2;
        const hi = Sim.activeCargo(s).get(f.A.id).get('pax');
        check(
          Math.abs(lo / hi - Sim.FARES[0].pull / Sim.FARES[2].pull) < 1e-9,
          'low fares pull more of the waiting cargo than high fares',
        );
        check(!Sim.setFareLevel(s, 7).ok, 'only the three fare levels exist');
        // a rival builds its own terminal at a producer you have not reached
        // (some factories sit on a lake behind rapids, out of reach until a lock is built, so try a few maps)
        let r = null,
          term = null,
          rseed;
        for (rseed = 11; rseed < 30 && !r; rseed++) {
          const c = Sim.create(rseed);
          c.money = 5e6;
          atMonth(c, 32);
          const fac = c.inds.find(o => o.type === 'factory');
          let t = null;
          for (let dy = -4; dy <= 4 && !t; dy++)
            for (let dx = -4; dx <= 4 && !t; dx++)
              if (!Sim.placeCheck(c, 'cargoterm', fac.x + dx, fac.y + dy))
                t = Sim.build(c, 'cargoterm', fac.x + dx, fac.y + dy).term;
          if (t && Sim.rivalSites(c).length) {
            r = c;
            term = t;
          }
        }
        check(
          !!r && rseed < 20,
          'on most maps an unreached mine or forest is a site a rival could build at (seed ' + (rseed - 1) + ')',
        );
        Sim.rivalsMonthly(r);
        const own = r.terms.find(t => t.owner);
        check(
          !!own && r.rivals[0].routes.length === 1,
          'the rival builds its own terminal and a service from it: ' + (own && own.name),
        );
        if (own) {
          check(
            /rival/.test(Sim.routePlan(r, [own.id, term.id], 'barge').err || ''),
            'you cannot route through a rival terminal',
          );
          check(!Sim.demolish(r, own.id).ok && !Sim.addBerth(r, own.id).ok, 'or demolish or extend it');
          const est = r.rivals[0].routes[0].expect;
          check(est > 0, 'the rival expected the service to make $' + est + ' a month');
        }
        check(Sim.RIVAL_COMMIT === 24, 'rivals commit to a service for two years');
      }

      // ---- first steps, challenges, scenarios
      {
        const s = Sim.create(8);
        check(
          Sim.guideNext(s).id === 'pier' && Sim.suggestNames(s),
          'a new company starts its first steps with a pier, and names a good pair of towns',
        );
        const g = Sim.mapGuarantees(s);
        Sim.build(s, 'paxterm', g.route.a.x, g.route.a.y);
        const m0 = s.money;
        for (let k = 0; k < TPD; k++) Sim.tick(s);
        check(
          s.guide.done.includes('pier') && s.money > m0 - 1000,
          'the first step ticks itself off and pays a reward',
        );
        Sim.borrow(s, 100000);
        Sim.repay(s, 100000);
        month(s);
        const quick = !!s.challenges.debt;
        // the oil rigs' own cargo terminals must not count as yours
        const c8 = Sim.create(8),
          gs = c8.suggest;
        Sim.build(c8, 'paxterm', gs.ax, gs.ay);
        Sim.build(c8, 'paxterm', gs.bx, gs.by);
        Sim.build(c8, 'depot', gs.yx, gs.yy);
        const pt = c8.terms.filter(t => t.type === 'paxterm'),
          rr = Sim.createRoute(c8, [pt[0].id, pt[1].id], gs.ship).route;
        Sim.buyShip(c8, rr.id);
        month(c8, 4);
        check(
          c8.guide.done.includes('first') && Sim.guideNext(c8).id === 'cterms',
          'after the first ferry, the next step is to build cargo terminals, even with oil rig terminals on the map',
        );
        Sim.build(c8, 'cargoterm', gs.cargo.ax, gs.cargo.ay);
        Sim.build(c8, 'cargoterm', gs.cargo.bx, gs.cargo.by);
        for (let k = 0; k < TPD; k++) Sim.tick(c8);
        check(
          Sim.guideNext(c8).id === 'cargo',
          'building both marked cargo terminals moves on to opening the cargo route',
        );
        const old = Sim.create(8);
        old.guide.done = ['pier', 'pier2', 'yard', 'route', 'first', 'cterms'];
        const fixed = Sim.deserialize(Sim.serialize(old));
        check(
          Sim.guideNext(fixed).id === 'cterms' && fixed.guide.paid.includes('cterms'),
          'a save where the step ticked off wrongly gets it back, without a second reward',
        );
        check(!quick, 'borrowing $100,000 and repaying it at once does not complete the Debt free challenge');
        const owe = Sim.create(8);
        Sim.borrow(owe, 100000);
        month(owe, 24);
        const free = owe.debtRun;
        month(owe, 12);
        const run = owe.debtRun;
        month(owe, 11 - run);
        check(
          free === 0 && run > 0 && run < 12,
          'months in the gentle start, when the bank charges nothing, do not count toward it',
        );
        const kept = Sim.deserialize(Sim.serialize(owe));
        Sim.repay(owe, 25000);
        month(owe);
        Sim.repay(owe, 75000);
        month(owe);
        check(!owe.challenges.debt && owe.debtRun === 0, 'nor does paying it down after eleven months');
        month(kept);
        Sim.repay(kept, 25000);
        month(kept);
        const early = !!kept.challenges.debt;
        kept.money += 1e5;
        Sim.repay(kept, 75000);
        month(kept);
        check(
          !early && kept.debtRun === 12 && !!kept.challenges.debt,
          'owing it for twelve month ends, across a save, then repaying it in steps completes it',
        );
        // ships age: dearer to run from their tenth year, until they are traded in
        {
          const a = Sim.create(8),
            g = a.suggest;
          a.money = 1e6;
          const A = Sim.build(a, 'paxterm', g.ax, g.ay).term,
            B = Sim.build(a, 'paxterm', g.bx, g.by).term;
          Sim.build(a, 'depot', g.yx, g.yy);
          const r = Sim.createRoute(a, [A.id, B.id], g.ship).route;
          for (let k = 0; k < 3; k++) Sim.buyShip(a, r.id);
          const [x, y, z] = a.ships;
          x.built = a.month - 119;
          y.built = a.month - 180;
          z.built = a.month - 600;
          check(
            Sim.ageMult(a, x) === 1 && Math.abs(Sim.ageMult(a, y) - 1.2) < 1e-9 && Sim.ageMult(a, z) === 1.6,
            'a ship costs 20% more to run at fifteen years, and never more than 60% more',
          );
          check(Sim.oldShips(a, r.id).length === 2, 'two of the three are ten years old or more');
          const cost = Sim.renewCost(a, y),
            dearest = Sim.renewCost(a, z);
          a.money = dearest + 10;
          const one = Sim.renewShips(a, r.id);
          check(
            one.ok && one.renewed === 1 && one.left === 1 && z.built === a.month && a.money === 10,
            'renewing starts with the oldest and stops when the money does',
          );
          check(!Sim.renewShips(a, r.id).ok, 'and says so when there is not enough for one');
          a.money = 1e6;
          Sim.renewShips(a, r.id);
          check(
            a.money === 1e6 - cost && Sim.ageMult(a, y) === 1 && a.ships.length === 3 && !Sim.renewShips(a, r.id).ok,
            'a renewed ship keeps its route and costs what a new one does to run',
          );
          check(
            Sim.shipValue(a, y) < cost + 1 && Sim.shipValue(a, y) < Sim.shipPrice(a, y.type),
            'and there is no money in renewing and selling',
          );
        }
        // what waits on a quay does not wait for ever
        {
          const q = Sim.create(8),
            g = q.suggest;
          q.money = 1e6;
          const t = Sim.build(q, 'paxterm', g.ax, g.ay).term;
          t.waiting.pax = 1000;
          t.waiting.fish = 1000;
          t.waiting.ore = 1000;
          t.src = { pax: { 1: 1000 } };
          for (let k = 0; k < TPD * 10; k++) Sim.tick(q);
          check(
            Math.round(t.waiting.pax) === 860 &&
              Math.round(t.waiting.fish) === 817 &&
              t.waiting.ore === 1000 &&
              Math.round(t.src.pax[1]) === 860,
            `after ten days ${Math.round(t.waiting.pax)} of 1,000 passengers and ${Math.round(t.waiting.fish)} of 1,000 tonnes of fish are left, and all the ore`,
          );
        }
        // a rival service keeps the dock fee it was started under for as long as it runs
        {
          const f = Sim.create(8),
            r = { fee: 0, months: 3 };
          Sim.setDockFee(f, 2);
          const early = Sim.feeLevel(f, r);
          r.months = 400;
          const late = Sim.feeLevel(f, r);
          check(
            early === 0 && late === 0 && Sim.feeLevel(f, { months: 1 }) === 2,
            'a rival drawn in by a low dock fee goes on paying it; an older save has no fee on record and pays the current one',
          );
        }
        check(Sim.CHALLENGES.length >= 6, Sim.CHALLENGES.length + ' challenges');
        for (const [k, v] of Object.entries(Sim.SCENARIOS)) {
          const sc = Sim.create(v.seed, { scenario: k }),
            st = Sim.scenarioStatus(sc);
          check(
            st && st.name === v.name && st.monthsLeft === v.months && sc.money === v.money && sc.guide.off,
            'scenario ' + v.name + ' starts with its goal, money and deadline',
          );
        }
        const fe = Sim.create(Sim.SCENARIOS.ferry.seed, { scenario: 'ferry' });
        fe.money = 1e6;
        const fg = Sim.mapGuarantees(fe);
        const c1 = Sim.build(fe, 'cargoterm', fg.deep.x, fg.deep.y),
          c2 = Sim.build(fe, 'cargoterm', fg.oil.x, fg.oil.y);
        check(
          c1.ok && c2.ok && /passengers only/.test(Sim.routePlan(fe, [c1.term.id, c2.term.id], 'coaster').err || ''),
          'the ferry scenario refuses cargo routes',
        );
      }

      // ---- supply chains
      {
        const f = firstRoute(9, 'coastferry', 1);
        month(f.s, 2);
        const links = Sim.chainLinks(f.s),
          sum = Sim.chainSummary(f.s);
        check(
          links.length > 5 && links.every(l => Sim.CARGO[l.c]),
          'the supply-chain overlay has ' + links.length + ' links',
        );
        check(
          sum.inds.mine && sum.towns.n > 0 && (sum.delivered.pax || 0) > 0,
          "the chain summary counts industries, towns and last month's deliveries",
        );
      }

      // ---- saves keep the new state
      {
        const f = firstRoute(1, 'riverferry', 1),
          s = f.s;
        let c = -1;
        for (let i = 0; i < N * N; i++)
          if (s.rapid[i] === 1 && s.depth[i] >= 0.6) {
            c = i;
            break;
          }
        Sim.buildLock(s, c % N, (c / N) | 0);
        Sim.setOrder(s, f.r.id, 0, { full: true, load: ['pax'] });
        Sim.setFareLevel(s, 2);
        Sim.setRouteOption(s, f.r.id, 'timetable', true);
        const b = Sim.deserialize(Sim.serialize(s));
        check(
          b.locks.length === 1 &&
            b.rapid[c] === 2 &&
            b.routes[0].orders[0].full &&
            b.routes[0].orders[0].load[0] === 'pax' &&
            b.fareLevel === 1 &&
            b.fareNext === 2 &&
            b.routes[0].timetable,
          'a save keeps locks, orders, fares and timetables',
        );
        check(
          !!Sim.findPath(b, c - 1, c + 1, 1) || !!Sim.findPath(b, c - N, c + N, 1),
          'and the lock still opens the river after loading',
        );
      }

      // ---- the first deep-water investment pays back in about two years
      {
        const out = [];
        for (const seed of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) {
          const s = Sim.create(seed);
          s.money = 1e7;
          s.delivered = 5000;
          s.milestone = 1;
          atMonth(s, 30);
          const g = Sim.mapGuarantees(s),
            term = Sim.build(s, 'cargoterm', g.oil.x, g.oil.y).term;
          Sim.deepBerth(s, term.id);
          // a deep shipyard by the refinery, or else by the guaranteed deep quay near a town
          let yard = null;
          for (const at of [g.oil, g.deep])
            for (let r = 1; r <= 8 && !yard; r++)
              for (let dy = -r; dy <= r && !yard; dy++)
                for (let dx = -r; dx <= r && !yard; dx++) {
                  const x = at.x + dx,
                    y = at.y + dy;
                  if (Sim.placeCheck(s, 'depot', x, y)) continue;
                  const b = Sim.berthFor(s, x, y);
                  if (b < 0) continue;
                  if (
                    [
                      [1, 0],
                      [-1, 0],
                      [0, 1],
                      [0, -1],
                    ].some(
                      ([ex, ey]) =>
                        Sim.inMap((b % N) + ex, ((b / N) | 0) + ey) &&
                        Sim.findPath(s, idx((b % N) + ex, ((b / N) | 0) + ey), term.berth, 3),
                    )
                  ) {
                    yard = Sim.build(s, 'depot', x, y).term;
                    Sim.deepBerth(s, yard.id);
                  }
                }
          // the rig a player would pick: the best monthly estimate shown while drawing the route
          let best = null;
          for (const o of s.inds.filter(o => o.type === 'oilrig')) {
            const t = Sim.termById(s, o.term),
              e = Sim.estimateRoute(s, [t.id, term.id], 'tanker');
            if (e && e.ok && (!best || e.profit > best.p)) best = { t, p: e.profit };
          }
          const r = best && yard && Sim.createRoute(s, [best.t.id, term.id], 'tanker'),
            b = r && r.ok && Sim.buyShip(s, r.route.id);
          if (!b || !b.ok) {
            out.push(99);
            continue;
          }
          const invest = 2 * Sim.DEEP_BERTH_COST + b.cost;
          let cum = 0,
            pay = 99;
          for (let m = 0; m < 36 && pay === 99; m++) {
            month(s);
            cum += r.route.lastIncome - r.route.lastCost - 400;
            // pirates may take the only tanker: a player buys it back, and that comes off what it has earned
            for (const sh of s.ships)
              if (sh.seized) {
                cum -= sh.seized.price;
                Sim.payRansom(s, sh.id);
              }
            if (cum >= invest) pay = m + 1;
          }
          out.push(pay);
        }
        out.sort((a, b) => a - b);
        const med = (out[4] + out[5]) / 2;
        check(
          med <= 24 && out[out.length - 1] <= 36,
          'a tanker from the best oil rig to a deep berth by the refinery pays back its ship and berths in a median ' +
            med +
            ' months (' +
            out.join(', ') +
            ')',
        );
      }

      // ---- dredging beside a wooded bank clears the trees it sinks (a bug report from 2026-12-08)
      {
        const S = require('./lib/sim.cjs');
        let tested = 0,
          floating = 0;
        for (let seed = 1; seed <= 8 && tested < 5; seed++) {
          const s = S.create(seed, { sandbox: true });
          s.delivered = 1e6;
          for (let y = 2; y < S.N - 2 && tested < 5; y++)
            for (let x = 2; x < S.N - 2 && tested < 5; x++) {
              const i = S.idx(x, y);
              if (!(s.depth[i] > 0.4 && s.depth[i] < 1.2)) continue;
              if (
                ![
                  [1, 0],
                  [-1, 0],
                  [0, 1],
                  [0, -1],
                ].some(([dx, dy]) => s.trees[S.idx(x + dx, y + dy)])
              )
                continue;
              const r = S.dredge(s, [[x, y]], 3);
              if (!r.ok) continue;
              tested++;
              for (let yy = y - 2; yy <= y + 2; yy++)
                for (let xx = x - 2; xx <= x + 2; xx++) {
                  const k = S.idx(xx, yy);
                  if (!s.trees[k]) continue;
                  for (const [fx, fz] of [
                    [0.2, 0.2],
                    [0.8, 0.2],
                    [0.2, 0.8],
                    [0.8, 0.8],
                    [0.5, 0.5],
                  ])
                    if (S.heightAt(s, xx + fx, yy + fz) < 0) {
                      floating++;
                      break;
                    }
                }
            }
        }
        check(
          tested >= 3 && floating === 0,
          `dredging deep water beside wooded banks leaves no trees standing in the water (${tested} dredges, ${floating} wet tree tiles)`,
        );
      }

      // ---- "Build cargo terminals by X and Y" needs both, not any two cargo terminals (a bug report from 2026-12-08:
      // a stray cargo terminal built earlier made the step tick after only one of the two marked ones)
      {
        const Sim = require('./lib/sim.cjs');
        let tried = 0,
          held = 0,
          ticked = 0,
          counted = 0,
          marks = 0;
        for (let seed = 1; seed <= 8; seed++) {
          const s = Sim.create(seed),
            g = s.suggest,
            c = g && g.cargo;
          if (!c) continue;
          const a = Sim.build(s, 'paxterm', g.ax, g.ay).term,
            b = Sim.build(s, 'paxterm', g.bx, g.by).term;
          Sim.build(s, 'depot', g.yx, g.yy);
          Sim.buyShip(s, Sim.createRoute(s, [a.id, b.id], g.ship).route.id);
          // a stray cargo terminal by a town far from both marked sites, as a misclick in step 1 would leave
          let stray = null;
          for (const t of s.towns) {
            if (Math.hypot(t.x - c.ax, t.y - c.ay) < 14 || Math.hypot(t.x - c.bx, t.y - c.by) < 14) continue;
            for (let r = 1; r <= 4 && !stray; r++)
              for (let dy = -r; dy <= r && !stray; dy++)
                for (let dx = -r; dx <= r && !stray; dx++) {
                  const x = t.x + dx,
                    y = t.y + dy;
                  if (!Sim.placeCheck(s, 'cargoterm', x, y)) stray = Sim.build(s, 'cargoterm', x, y).term;
                }
            if (stray) break;
          }
          if (!stray) continue;
          for (let k = 0; k < 4000 && !s.guide.done.includes('first'); k++) Sim.tick(s);
          tried++;
          Sim.build(s, 'cargoterm', c.ax, c.ay);
          for (let k = 0; k < 20; k++) Sim.tick(s);
          if (Sim.guideNext(s).id === 'cterms') held++;
          if (/\(1 of 2 built\)/.test(Sim.stepText(s, Sim.guideNext(s)))) counted++;
          const nx = Sim.guideNext(s);
          if (nx.at && nx.at(s).every(([x, y]) => !(x === c.ax && y === c.ay))) marks++;
          Sim.build(s, 'cargoterm', c.bx, c.by);
          for (let k = 0; k < 20; k++) Sim.tick(s);
          if (s.guide.done.includes('cterms')) ticked++;
        }
        check(
          tried >= 5 && held === tried,
          `with a stray cargo terminal elsewhere, one terminal at a marked site does not finish the step (${held} of ${tried} maps)`,
        );
        check(counted === tried && marks === tried, 'the card says 1 of 2 built and the built site loses its mark');
        check(ticked === tried, 'the second marked terminal finishes the step');
      }

      // ---- building up land, and dredging that no longer sinks towns and industries (requested 2026-12-08)
      {
        const Sim = require('./lib/sim.cjs'),
          month = (s, n) => {
            for (let k = 0; k < Sim.TPD * Sim.DPM * n; k++) Sim.tick(s);
          };
        const sunk = (s, o) => Sim.heightAt(s, o.x + 0.5, o.y + 0.5) < 0.12 || s.depth[Sim.idx(o.x, o.y)] > -0.3;
        // dredging right beside an industry is refused and says why; one tile further out is fine
        {
          const s = Sim.create(3, { sandbox: true });
          s.delivered = 1e6;
          let tried = 0,
            refused = 0,
            why = '',
            sank = 0;
          for (const o of s.inds) {
            if (Sim.IND[o.type].offshore) continue;
            for (const [dx, dy] of [
              [1, 0],
              [-1, 0],
              [0, 1],
              [0, -1],
            ]) {
              const x = o.x + dx,
                y = o.y + dy,
                i = Sim.idx(x, y);
              if (!(s.depth[i] > 0.2 && s.depth[i] < 5)) continue;
              tried++;
              const r = Sim.dredge(s, [[x, y]], 3);
              if (!r.ok) {
                refused++;
                why = r.msg;
              }
              if (sunk(s, o)) sank++;
              break;
            }
          }
          check(
            tried >= 8 &&
              refused === tried &&
              sank === 0 &&
              /would sink .*: water right beside a town or industry is left alone/.test(why),
            `dredging right beside a town or industry is refused with the reason (${refused} of ${tried}), and nothing sinks`,
          );
        }
        // an industry sunk by an older version is lifted back to dry land
        {
          const s = Sim.create(3, { sandbox: true });
          const o = s.inds.find(
            q =>
              !Sim.IND[q.type].offshore &&
              [
                [1, 0],
                [-1, 0],
                [0, 1],
                [0, -1],
              ].some(([dx, dy]) => s.depth[Sim.idx(q.x + dx, q.y + dy)] > 0.5),
          );
          for (const [cx, cy] of [
            [o.x, o.y],
            [o.x + 1, o.y],
            [o.x, o.y + 1],
            [o.x + 1, o.y + 1],
          ])
            s.hc[cy * Sim.NC + cx] = -1.5; // as an old dredge left it
          s.depth[Sim.idx(o.x, o.y)] = 1.5;
          const m0 = s.money,
            r = Sim.fill(s, [[o.x, o.y]]);
          check(
            r.ok &&
              !sunk(s, o) &&
              s.money === m0 - r.cost &&
              r.cost === Sim.FILL.cost + Math.round(Sim.FILL.perDepth * 1.5),
            `building up land lifts a sunken ${Sim.IND[o.type].name.toLowerCase()} back onto dry land for $${r.cost.toLocaleString()}`,
          );
        }
        // filling across a working route's channel is refused and leaves everything as it was; beside it, a ship re-routes
        {
          let done = false;
          for (let seed = 1; seed <= 8 && !done; seed++) {
            const s = Sim.create(seed, { sandbox: true }),
              g = s.suggest;
            if (!g) continue;
            const a = Sim.build(s, 'paxterm', g.ax, g.ay).term,
              b = Sim.build(s, 'paxterm', g.bx, g.by).term;
            Sim.build(s, 'depot', g.yx, g.yy);
            const r = Sim.createRoute(s, [a.id, b.id], g.ship);
            if (!r.ok) continue;
            Sim.buyShip(s, r.route.id);
            month(s, 1);
            const sh = s.ships[0],
              d = Sim.SHIPS[sh.type].draft;
            const p = Sim.findPath(s, a.berth, b.berth, d);
            if (!p || p.length < 12) continue;
            // wall in the far terminal's berth: every bit of water within three tiles of it except the berth itself
            const bx = b.berth % Sim.N,
              by = (b.berth / Sim.N) | 0,
              wall = [];
            for (let dy = -3; dy <= 3; dy++)
              for (let dx = -3; dx <= 3; dx++) {
                const x = bx + dx,
                  y = by + dy;
                if ((dx || dy) && Sim.inMap(x, y) && s.depth[Sim.idx(x, y)] > 0.2) wall.push([x, y]);
              }
            if (s.ships.some(q => Math.hypot(q.x - bx, q.y - by) < 6)) continue;
            const hc = Float32Array.from(s.hc),
              dep = Float32Array.from(s.depth),
              money = s.money;
            const cut = Sim.fill(s, wall);
            const same =
              s.money === money && s.hc.every((v, k) => v === hc[k]) && s.depth.every((v, k) => v === dep[k]);
            if (cut.ok) {
              check(false, 'walling in a berth should be refused (seed ' + seed + ')');
              done = true;
              break;
            }
            check(
              /would cut off the .* route|too shallow/.test(cut.msg) && same,
              `walling in a route's berth is refused (${cut.msg}) and leaves the water as it was (seed ${seed})`,
            );
            // a ring two and three tiles out leaves the berth's own corners alone, so this time the route check refuses it
            const ring = wall.filter(([x, y]) => Math.max(Math.abs(x - bx), Math.abs(y - by)) >= 2);
            const cut2 = Sim.fill(s, ring);
            check(
              !cut2.ok && /would cut off the .* route/.test(cut2.msg) && s.depth.every((v, k) => v === dep[k]),
              `a ring of land around a berth is refused because it would cut the route off (${cut2.msg})`,
            );
            // fill one tile of the ship's own path that leaves a way round: it finds a new path at once
            let rerouted = false;
            for (let k = 2; k < sh.path.length - 2 && !rerouted; k++) {
              const i = sh.path[k],
                x = i % Sim.N,
                y = (i / Sim.N) | 0;
              if (sh.state !== 'sail') break;
              if (Math.hypot(sh.x - x, sh.y - y) < 3) continue;
              const f = Sim.fill(s, [[x, y]]);
              if (!f.ok) continue;
              rerouted = sh.state === 'sail' && sh.path && !Array.from(sh.path).some(j => s.depth[j] <= 0.2);
            }
            check(rerouted, 'a ship whose path crossed the new land takes a new path straight away');
            done = true;
          }
          check(done, 'a route channel to test filling against was found');
        }
      }

      // ---- found by playing (2026-12-09)
      {
        const Sim = require('./lib/sim.cjs'),
          W = Sim.sized(160);
        // a rival keeps its terminal open while another line's service still calls there
        {
          const s = Sim.create(4, { sandbox: true }),
            g = s.suggest;
          const a = Sim.build(s, 'paxterm', g.ax, g.ay).term,
            b = Sim.build(s, 'paxterm', g.bx, g.by).term;
          s.rivals = [
            { id: -1, name: 'Line A', color: '#c92a2a', routes: [], money: 1e6 },
            { id: -2, name: 'Line B', color: '#1971c2', routes: [], money: 1e6 },
          ];
          b.owner = -2; // B's own terminal; A runs a service that calls there
          s.rivals[0].routes.push({
            id: 9001,
            name: 'A service',
            stops: [a.id, b.id],
            shipType: 'coastferry',
            months: 1,
            income: 0,
            cost: 0,
            yearProfit: 0,
          });
          Sim.rivalsMonthly(s);
          check(s.terms.includes(b), "a rival keeps its terminal while another line's service still calls there");
          // and a save left with a service calling at a vanished terminal loses that service when loaded
          s.terms.splice(s.terms.indexOf(b), 1);
          s.rivalShips.push({
            id: 9002,
            owner: -1,
            route: 9001,
            type: 'coastferry',
            name: 'x',
            x: a.x,
            y: a.y,
            state: 'dock',
            si: 0,
            cargo: [],
            path: null,
            pi: 0,
            t: 0,
            wait: 0,
          });
          const back = Sim.deserialize(Sim.serialize(s));
          check(
            !back.rivals[0].routes.length && !back.rivalShips.some(sh => sh.id === 9002),
            'loading drops a rival service that calls at a terminal that has gone, with its ships',
          );
        }
        // step 2 wants a second terminal, not one that happens to reach both towns
        {
          let single = 0,
            both = 0,
            maps = 0;
          for (let seed = 1; seed <= 20; seed++) {
            const s = W.create(seed),
              g = s.suggest;
            if (!g) continue;
            maps++;
            W.build(s, 'paxterm', g.ax, g.ay);
            const st = W.GUIDE.find(x => x.id === 'pier2');
            if (st.check(s)) single++;
            W.build(s, 'paxterm', g.bx, g.by);
            if (st.check(s)) both++;
          }
          check(
            single === 0 && both === maps,
            `"Build a passenger terminal in the second town" needs a second terminal (one alone ticked it on ${single} of ${maps} maps; both did on ${both})`,
          );
        }
        // cargo terminals are named after the industry they serve; the reward message reads cleanly
        {
          const s = W.create(5),
            g = s.suggest,
            c = g.cargo;
          for (const [x, y] of [
            [g.ax, g.ay],
            [g.bx, g.by],
          ])
            W.build(s, 'paxterm', x, y);
          W.build(s, 'depot', g.yx, g.yy);
          const ta = W.build(s, 'cargoterm', c.ax, c.ay).term,
            tb = W.build(s, 'cargoterm', c.bx, c.by).term;
          const placeOf = o => o.name.slice(0, o.name.length - W.IND[o.type].name.length - 1);
          const ind = s.inds.find(o => o.id === c.ind),
            buyer = c.buyerIsTown ? null : s.inds.find(o => o.id === c.buyer);
          check(
            ta.name === placeOf(ind) + ' Docks' && (!buyer || tb.name === placeOf(buyer) + ' Docks'),
            `cargo terminals are named after the industries they serve: ${ta.name} by ${ind.name}${buyer ? ', ' + tb.name + ' by ' + buyer.name : ''}`,
          );
          const st = W.GUIDE.find(x => x.id === 'cterms');
          s.terms.splice(s.terms.indexOf(tb), 1);
          s.catchCache.clear();
          check(
            /\(1 of 2 built\)$/.test(W.stepText(s, st)),
            'with one of the two cargo terminals built, the step says 1 of 2 built',
          );
          s.terms.push(tb);
          s.catchCache.clear();
          check(
            !/of 2 built/.test(W.stepText(s, st)),
            'with both built, the step text (used in the reward message) has no count',
          );
        }
        // a rival's ship can be picked on the map
        {
          const s = Sim.create(4);
          s.rivalShips.push({
            id: 777,
            owner: -1,
            route: 1,
            type: 'coastferry',
            x: 20.5,
            y: 30.5,
            state: 'sail',
            cargo: [],
          });
          check(
            Sim.shipNear(s, 20.6, 30.4) && Sim.shipNear(s, 20.6, 30.4).id === 777,
            'clicking near a rival ship picks it',
          );
        }
      }

      // ---- interface and save edge cases
      {
        const Sim = require('./lib/sim.cjs'),
          W = Sim.sized(160);
        const cargoOnly = seed => {
          const s = W.create(seed),
            c = s.suggest && s.suggest.cargo;
          if (!c) return null;
          const a = W.build(s, 'cargoterm', c.ax, c.ay).term,
            b = W.build(s, 'cargoterm', c.bx, c.by).term;
          s.money = 5e6;
          if (c.yx != null) W.build(s, 'depot', c.yx, c.yy);
          else W.build(s, 'depot', s.suggest.yx, s.suggest.yy);
          if (!a || !b) return null;
          const r = W.createRoute(s, [a.id, b.id], c.ship).route;
          if (!r) return null;
          W.buyShip(s, r.id);
          return s;
        };
        // 8. a cargo-only company does not tick off the passenger steps
        {
          let tried = 0,
            ferry = 0,
            first = 0;
          for (let seed = 1; seed <= 12 && tried < 4; seed++) {
            const s = cargoOnly(seed);
            if (!s || !s.ships.length) continue;
            tried++;
            const route = W.GUIDE.find(x => x.id === 'route'),
              f = W.GUIDE.find(x => x.id === 'first');
            if (route.check(s)) ferry++;
            s.delivered = 500;
            if (f.check(s)) first++;
          }
          check(
            tried >= 3 && !ferry && !first,
            `a cargo-only company does not finish "Open a ferry route" or "Deliver your first 200 passengers" (tried ${tried} maps; ferry step ticked on ${ferry}, passenger step on ${first})`,
          );
        }
        {
          const s = W.create(3),
            g = s.suggest;
          const a = W.build(s, 'paxterm', g.ax, g.ay).term,
            b = W.build(s, 'paxterm', g.bx, g.by).term;
          W.build(s, 'depot', g.yx, g.yy);
          const route = W.GUIDE.find(x => x.id === 'route'),
            f = W.GUIDE.find(x => x.id === 'first');
          const r = W.createRoute(s, [a.id, b.id], s.suggest.ship || 'coastferry').route;
          const before = route.check(s);
          W.buyShip(s, r.id);
          s.cargoTotals = Object.assign(s.cargoTotals || {}, { pax: 199 });
          const at199 = f.check(s);
          s.cargoTotals.pax = 200;
          check(
            !before && route.check(s) && !at199 && f.check(s),
            'the ferry step needs a passenger route with a ship on it, and the 200 step counts passengers',
          );
        }
        // 6. the build preview's terminal (no id yet) reaches the towns at the site under the cursor, not the first site it was shown at
        {
          const s = W.create(3),
            g = s.suggest,
            at = (x, y) => ({ type: 'paxterm', x, y, berth: W.berthFor(s, x, y) });
          const names = c => c.towns.map(o => o.name).join(',');
          const first = names(W.catchment(s, at(g.ax, g.ay))),
            second = names(W.catchment(s, at(g.bx, g.by)));
          const fresh = W.create(3),
            alone = names(
              W.catchment(fresh, { type: 'paxterm', x: g.bx, y: g.by, berth: W.berthFor(fresh, g.bx, g.by) }),
            );
          check(
            first !== second && second === alone,
            `the build preview names the towns at the second site (${second}), not the first (${first})`,
          );
        }
        // 7. hiding the card does not stop the steps or their grants
        {
          const s = W.create(3),
            g = s.suggest;
          W.setGuide(s, false);
          const m0 = s.money;
          W.build(s, 'paxterm', g.ax, g.ay);
          const spent = m0 - s.money;
          for (let k = 0; k < W.TPD * 2; k++) W.tick(s);
          check(
            s.guide.hidden &&
              !s.guide.off &&
              s.guide.done.includes('pier') &&
              W.guideNext(s) &&
              W.guideNext(s).id !== 'pier',
            `with the card hidden, building the first terminal still ticks off its step (done: ${s.guide.done.join(' ')}; spent ${spent})`,
          );
          W.setGuide(s, true);
          check(!s.guide.hidden && W.guideNext(s), 'and the card can be shown again');
        }
        // an old save where Hide turned the guide off comes back with the card hidden and the steps running, and no lump sum
        {
          const s = W.create(3),
            g = s.suggest;
          W.build(s, 'paxterm', g.ax, g.ay);
          W.build(s, 'paxterm', g.bx, g.by);
          s.guide.off = true;
          s.guide.done = [];
          const o = JSON.parse(W.serialize(s));
          const money = s.money;
          const back = W.deserialize(o);
          check(
            back.guide.hidden &&
              !back.guide.off &&
              back.guide.done.includes('pier') &&
              back.guide.done.includes('pier2') &&
              back.money === money,
            `an old save with the guide hidden keeps the card hidden, counts the steps already met (${back.guide.done.join(' ')}), and pays nothing for them`,
          );
          const sc = W.create(3, { scenario: Object.keys(W.SCENARIOS)[0] }),
            sb = W.deserialize(W.serialize(sc));
          check(sb.guide.off && !sb.guide.hidden, 'a scenario still has no First steps after loading');
        }
      }

      // ---- economy and rule edge cases
      {
        const Sim = require('./lib/sim.cjs'),
          W = Sim.sized(160),
          W1 = Sim.sized(100);
        const company = seed => {
          const s = W.create(seed),
            g = s.suggest,
            c = g.cargo;
          const a = W.build(s, 'paxterm', g.ax, g.ay).term,
            b = W.build(s, 'paxterm', g.bx, g.by).term;
          W.build(s, 'depot', g.yx, g.yy);
          const r = W.createRoute(s, [a.id, b.id], g.ship).route;
          W.buyShip(s, r.id);
          s.money = 5e6;
          return { s, a, b, r, g, c };
        };
        // 1. demolishing a terminal a rival calls at takes its ships off every other berth and queue
        {
          const s = W.create(5),
            g = s.suggest;
          const a = W.build(s, 'paxterm', g.ax, g.ay).term,
            b = W.build(s, 'paxterm', g.bx, g.by).term;
          s.rivals.push({
            id: -1,
            name: 'Bluefin Lines',
            color: '#364fc7',
            routes: [
              {
                id: s.nextId++,
                owner: -1,
                stops: [b.id, a.id],
                shipType: 'riverferry',
                name: 'x',
                income: 0,
                cost: 0,
                months: 0,
              },
            ],
            money: 1e5,
            delivered: 0,
          });
          const rid = s.rivals[0].routes[0].id,
            ship = {
              id: s.nextId++,
              owner: -1,
              type: 'riverferry',
              name: 'Bluefin ferry',
              route: rid,
              si: 1,
              state: 'dock',
              dock: 50,
              path: null,
              pi: 0,
              t: 0,
              cargo: [],
              wait: 0,
              x: a.x,
              y: a.y,
            };
          const q = { ...ship, id: s.nextId++, state: 'queue' };
          s.rivalShips.push(ship, q);
          a.docked.push(ship.id);
          a.queue.push(q.id);
          const r = W.demolish(s, b.id);
          check(
            r.ok && !a.docked.includes(ship.id) && !a.queue.includes(q.id) && !s.rivalShips.length,
            'demolishing a terminal a rival line calls at takes its ships off the berths and queues at its other stops',
          );
        }
        // 2. building up land: a coast guard ship in the way stops it
        {
          const { s, a } = company(5);
          const gd = W.buyGuard(s, 'tender', { posts: [a.id] }).guard,
            berths = new Set(s.terms.map(t => t.berth));
          let at = -1;
          for (let r = 3; r < 12 && at < 0; r++)
            for (let k = 0; k < 24 && at < 0; k++) {
              const x = Math.round(a.x + r * Math.cos((k / 24) * 6.283)),
                y = Math.round(a.y + r * Math.sin((k / 24) * 6.283)),
                i = y * 160 + x;
              if (W.owns(s, x, y) && s.depth[i] > 0.5 && !berths.has(i) && !s.rapid[i]) at = i;
            }
          gd.x = (at % 160) + 0.5;
          gd.y = ((at / 160) | 0) + 0.5;
          gd.state = 'wait';
          gd.wait = 1e6;
          const plan = W.fillPlan(s, [[at % 160, (at / 160) | 0]]);
          check(
            at >= 0 && !plan.n && /in the way/.test(plan.why),
            'building up land refuses where a coast guard ship is',
          );
        }
        // 3. a 100 × 100 save with pirates and coast guard ships, opened in the 160 × 160 world: they move with the coast
        {
          const s = W1.create(5),
            g = s.suggest,
            c = g.cargo;
          const ca = W1.build(s, 'cargoterm', c.ax, c.ay).term,
            cb = W1.build(s, 'cargoterm', c.bx, c.by).term;
          W1.build(s, 'depot', g.yx, g.yy);
          if (c.yx != null) W1.build(s, 'depot', c.yx, c.yy);
          W1.buyShip(s, W1.createRoute(s, [ca.id, cb.id], c.ship).route.id);
          atMonth(s, 30);
          s.money = 1e6;
          const town = s.towns[0];
          town.misses = 5;
          W1.piratesMonthly(s);
          W1.buyGuard(s, 'tender', { area: town.harbour });
          for (let k = 0; k < 30; k++) W1.tick(s);
          const before = {
            g: s.guards.map(o => [o.x, o.y, o.area]),
            p: s.pirates.map(o => [o.x, o.y]),
            h: town.harbour,
          };
          const big = W.deserialize(W1.serialize(s)),
            t2 = big.towns.find(t => t.id === town.id);
          const okG = big.guards.every(
            (o, k) =>
              Math.abs(o.x - before.g[k][0] - 30) < 1e-9 &&
              Math.abs(o.y - before.g[k][1] - 30) < 1e-9 &&
              (o.area == null || o.area === ((before.g[k][2] / 100) | 0) * 160 + (before.g[k][2] % 100) + 30 * 161),
          );
          const okP = big.pirates.every((o, k) => Math.abs(o.x - before.p[k][0] - 30) < 1e-9);
          const okH =
            t2.harbour === ((before.h / 100) | 0) * 160 + (before.h % 100) + 30 * 161 && W.wetMax(big, t2.harbour, 1);
          let err = null;
          try {
            for (let k = 0; k < W.TPD * 5; k++) W.tick(big);
          } catch (e) {
            err = e;
          }
          check(
            big.guards.length && big.pirates.length && okG && okP && okH && !err,
            'an older small-map save opened in the big world moves its coast guard ships, pirate boats and pirate harbours with the coast',
          );
        }
        // 4. milestone grants show in Finance
        {
          const { s } = company(3);
          s.delivered = W.MILESTONES[0].at + 1;
          for (let k = 0; k < W.TPD * W.DPM; k++) W.tick(s);
          check(
            s.last.grants >= W.MILESTONES[0].grant,
            `a milestone grant ($${W.MILESTONES[0].grant.toLocaleString()}) shows in last month's grants ($${s.last.grants.toLocaleString()})`,
          );
        }
        // 5. a replacement industry opens on land you own
        {
          let fine = 0,
            n = 0;
          for (const seed of [2, 3, 4]) {
            const s = W.create(seed),
              type = 'cannery';
            s.inds = s.inds.filter(o => o.type !== type);
            for (let k = 0; k < W.TPD * W.DPM * 2; k++) W.tick(s);
            const o = s.inds.find(x => x.type === type);
            if (o) {
              n++;
              if (W.owns(s, o.x, o.y)) fine++;
            }
          }
          check(n && fine === n, `a missing chain industry reopens on land you own (${fine} of ${n})`);
        }
        // 6. a route needs two different terminals
        {
          const { s, a, b, g } = company(5);
          check(
            !W.createRoute(s, [a.id, a.id], g.ship).ok &&
              !W.createRoute(s, [a.id, b.id, b.id], g.ship).ok &&
              W.createRoute(s, [a.id, b.id], g.ship).ok,
            'a route needs two different terminals and never the same one twice in a row',
          );
        }
        // 7. last month's dock fees
        {
          const { s } = company(5);
          for (let k = 0; k < W.TPD * W.DPM; k++) W.tick(s);
          s.month0.fees = 1234;
          for (let k = 0; k < W.TPD * W.DPM; k++) W.tick(s);
          check(s.lastFees === s.last.fees && s.last.fees === 1234, "last month's dock fees are recorded");
        }
        // 8. a lost ship on the edge of the map
        {
          const { s } = company(5),
            sh = s.ships[0];
          sh.state = 'lost';
          sh.x = s.N;
          sh.y = -0.2;
          s.tick = W.TPD * 5 - 1;
          let err = null;
          try {
            W.tick(s);
            W.tick(s);
          } catch (e) {
            err = e;
          }
          check(!err, 'a lost ship at the very edge of the map looks for a way back without an error');
        }
        // 9. names are not given twice
        {
          const { s, r } = company(5);
          W.buyShip(s, r.id);
          W.buyShip(s, r.id);
          const names = () => s.ships.map(x => x.name);
          const n0 = names();
          W.sellShip(s, s.ships[0].id, true);
          W.buyShip(s, r.id);
          check(
            new Set(names()).size === names().length && names().includes(n0[2].replace(/\d+$/, '4')),
            'after selling a ship, the next one bought gets a new number: ' + names().join(', '),
          );
        }
        // 10. coast guard ships wait their turn at a lock
        {
          const { s, a } = company(5);
          const gd = W.buyGuard(s, 'tender', { posts: [a.id] }).guard,
            from = Math.floor(gd.y) * 160 + Math.floor(gd.x);
          const next = [1, -1, 160, -160].map(d => from + d).find(i => W.wetMax(s, i, 1) && s.depth[i] > 1);
          const beyond = [1, -1, 160, -160].map(d => next + d).find(i => i !== from && W.wetMax(s, i, 1));
          s.rapid[next] = 2;
          s.locks.push({
            i: next,
            x: next % 160,
            y: (next / 160) | 0,
            name: 'Test lock',
            queue: [-99],
            seen: { [-99]: s.tick + 1e6 },
            until: s.tick + 200,
            passes: 0,
          });
          gd.path = [from, next, beyond];
          gd.pi = 0;
          gd.t = 0;
          gd.state = 'sail';
          gd.x = (from % 160) + 0.5;
          gd.y = ((from / 160) | 0) + 0.5;
          for (let k = 0; k < 20; k++) W.tick(s);
          const held = gd.pi === 0 && s.locks[s.locks.length - 1].queue.includes(gd.id);
          check(held, 'a coast guard ship waits its turn at a busy lock');
        }
        // 11. sales show in the ledger
        {
          const { s } = company(5),
            v = W.shipValue(s, s.ships[0]);
          W.sellShip(s, s.ships[0].id, true);
          check(s.month0.sales === v, `selling a ship shows in the month's sales ($${v.toLocaleString()})`);
        }
      }

      // ---- more economy and rule edge cases
      {
        const Sim = require('./lib/sim.cjs'),
          W = Sim.sized(160);
        const pirateCompany = () => {
          const s = W.create(5),
            g = s.suggest,
            c = g.cargo;
          const ca = W.build(s, 'cargoterm', c.ax, c.ay).term,
            cb = W.build(s, 'cargoterm', c.bx, c.by).term;
          W.build(s, 'depot', g.yx, g.yy);
          if (c.yx != null) W.build(s, 'depot', c.yx, c.yy);
          const r = W.createRoute(s, [ca.id, cb.id], c.ship).route;
          W.buyShip(s, r.id);
          s.money = 5e6;
          atMonth(s, 30);
          const town = s.towns[0];
          town.misses = 5;
          W.piratesMonthly(s);
          const v = s.ships[0],
            p = s.pirates[0];
          v.state = 'sail';
          v.cargo = [{ c: 'fish', amt: 90, from: ca.id, tick: s.tick }];
          p.x = v.x;
          p.y = v.y;
          W.attack(s, p, v);
          return { s, r, v, p, town };
        };
        // 1. a route with a held ship cannot be closed until the ship is free
        {
          const { s, r, v } = pirateCompany();
          const res = W.deleteRoute(s, r.id);
          check(
            v.seized && !res.ok && W.routeById(s, r.id) && s.ships.includes(v),
            'a route cannot be closed while pirates hold one of its ships',
          );
          W.payRansom(s, v.id);
          const res2 = W.deleteRoute(s, r.id);
          check(res2.ok && !s.ships.length, 'once the ship is freed, the route closes and its ships are sold');
        }
        // 2. a coast guard ship sold, or a pirate boat sunk, leaves no place behind in a lock queue
        {
          const { s, p, town } = pirateCompany();
          const g = W.buyGuard(s, 'tender', { area: town.harbour }).guard;
          s.locks.push({ i: 0, x: 0, y: 0, name: 'Test lock', queue: [g.id, p.id], seen: {}, until: 0, passes: 0 });
          W.sellGuard(s, g.id);
          const lk = s.locks[s.locks.length - 1];
          const afterSell = lk.queue.slice();
          const g2 = W.buyGuard(s, 'tender', { area: town.harbour }).guard;
          s.delivered = 30000;
          g2.x = p.x + 0.5;
          g2.y = p.y;
          g2.state = 'chase';
          g2.target = p.id;
          g2.path = null;
          for (let k = 0; k < 400 && s.pirates.includes(p); k++) W.tick(s);
          check(
            !afterSell.includes(g.id) && !s.pirates.includes(p) && !lk.queue.includes(p.id),
            `a sold coast guard ship and a sunk pirate boat leave the lock queue (${lk.queue.length} left)`,
          );
        }
        // 3. land built across a pirate boat's way home: it finds another way home
        {
          const { s, p } = pirateCompany();
          const path = p.path && p.path.slice();
          if (path && path.length > 6) {
            const k = Math.floor(path.length / 2),
              i = path[k],
              x = i % 160,
              y = (i / 160) | 0;
            s.money = 1e7;
            const owned = s.regions;
            s.regions = null; // anywhere, for the test
            const r = W.fill(s, [[x, y]]);
            s.regions = owned;
            check(
              r.ok ? p.state === 'home' && p.path && !p.path.includes(i) : true,
              r.ok
                ? 'a pirate boat towing a ship home goes round land built across its way'
                : 'that tile could not be filled (skipped): ' + r.msg,
            );
          } else check(true, 'the pirate boat was already home (skipped)');
        }
      }

      // ---- a rival's tender replaced by a cutter leaves any lock queue
      {
        const Sim = require('./lib/sim.cjs'),
          W = Sim.sized(160);
        const s = W.create(5),
          g = s.suggest,
          c = g.cargo;
        const ca = W.build(s, 'cargoterm', c.ax, c.ay).term,
          cb = W.build(s, 'cargoterm', c.bx, c.by).term;
        atMonth(s, 30);
        const town = s.towns[0];
        town.misses = 5;
        W.piratesMonthly(s);
        const rv = {
          id: -3,
          name: 'Cormorant & Co',
          color: '#862e9c',
          routes: [
            {
              id: s.nextId++,
              owner: -3,
              stops: [ca.id, cb.id],
              shipType: c.ship,
              name: 'x',
              income: 0,
              cost: 0,
              months: 0,
            },
          ],
          money: 1e6,
          delivered: 0,
          raided: 1,
          raidedAt: 20,
        };
        s.rivals.push(rv);
        for (const p of s.pirates) {
          p.x = ca.x;
          p.y = ca.y;
        }
        W.rivalGuards(s);
        const tender = s.guards.find(x => x.owner === rv.id);
        s.locks.push({
          i: 0,
          x: 0,
          y: 0,
          name: 'Test lock',
          queue: [tender && tender.id],
          seen: {},
          until: 0,
          passes: 0,
        });
        rv.raided = 3;
        W.rivalGuards(s);
        const lk = s.locks[s.locks.length - 1];
        check(
          tender &&
            tender.type === 'tender' &&
            s.guards.some(x => x.owner === rv.id && x.type === 'cutter') &&
            !lk.queue.includes(tender.id),
          "a rival's tender replaced by a cutter leaves the lock queue it was in",
        );
      }

      // The First steps go on past the cargo route: dredging, a lock on the rapids, a coast guard ship and a sea defence,
      // each paid back; a lock or sea defence step that does not apply on the map is passed over, and a company that had
      // finished the old list gets the new steps counted as done without their grants.
      {
        const s = Sim.create(3);
        s.money = 5e6;
        s.guide.done = ['pier', 'pier2', 'yard', 'route', 'first', 'cterms', 'cargo'];
        s.guide.paid = s.guide.done.slice();
        const g = Sim.mapGuarantees(s),
          A = Sim.build(s, 'paxterm', g.route.a.x, g.route.a.y).term;
        let yard = null;
        for (let r = 1; r < 20 && !yard; r++)
          for (let dy = -r; dy <= r && !yard; dy++)
            for (let dx = -r; dx <= r && !yard; dx++) {
              const y = Sim.build(s, 'depot', A.x + dx, A.y + dy);
              if (y.ok) yard = y;
            }
        check(
          Sim.guideNext(s).id === 'dredge',
          'after the cargo route, the next step is dredging (' + Sim.guideNext(s).id + ')',
        );
        let dug = null;
        for (let r = 1; r < 40 && !dug; r++)
          for (let dy = -r; dy <= r && !dug; dy++)
            for (let dx = -r; dx <= r && !dug; dx++) {
              const x = A.x + dx,
                y = A.y + dy;
              if (x < 0 || y < 0 || x >= N || y >= N) continue;
              const d = s.depth[idx(x, y)];
              if (d > 0.2 && d < 2.4) {
                const k = Sim.dredge(s, [[x, y]], 2);
                if (k.ok) dug = k;
              }
            }
        let m0 = s.money;
        Sim.checkGuide(s);
        check(
          dug && s.guide.done.includes('dredge') && s.money === m0 + 5000,
          'dredging ticks off its step and pays $5,000',
        );
        const nx = Sim.guideNext(s),
          at = nx.at(s);
        check(
          nx.id === 'lock' && at.length === 1 && s.rapid[idx(at[0][0], at[0][1])] === 1,
          'the lock step marks a rapid on your land',
        );
        const lk = Sim.buildLock(s, at[0][0], at[0][1]);
        m0 = s.money;
        Sim.checkGuide(s);
        check(
          lk.ok && s.guide.done.includes('lock') && s.money === m0 + Sim.LOCK.cost,
          'building the marked lock ticks off its step and pays the lock back',
        );
        check(Sim.guideNext(s).id === 'guard', 'then a coast guard ship');
        const gd = Sim.buyGuard(s, 'tender', { posts: [A.id] });
        m0 = s.money;
        Sim.checkGuide(s);
        check(
          gd.ok && s.guide.done.includes('guard') && s.money === m0 + Sim.GUARDS.tender.price,
          'buying a tender ticks off its step and pays it back' + (gd.ok ? '' : ': ' + gd.msg),
        );
        check(
          Sim.guideNext(s).id === 'defence' && /seawall/.test(Sim.guideNext(s).hint(s)),
          'then a sea defence, with a hint that says where',
        );
        let wall = null;
        for (let r = 1; r < 12 && !wall; r++)
          for (let dy = -r; dy <= r && !wall; dy++)
            for (let dx = -r; dx <= r && !wall; dx++) {
              const w = Sim.buildDefence(s, 'seawall', A.x + dx, A.y + dy);
              if (w.ok) wall = w;
            }
        m0 = s.money;
        Sim.checkGuide(s);
        check(
          wall && s.guide.done.includes('defence') && s.money === m0 + Sim.DEFENCES.seawall.cost,
          'building a seawall ticks off its step and pays it back',
        );
        check(Sim.guideNext(s).id === 'k1', 'then the delivery goals');
        // erosion off: no sea defence step; no rapids on your land: no lock step
        const e = Sim.create(3, { erosion: false });
        e.guide.done = ['pier', 'pier2', 'yard', 'route', 'first', 'cterms', 'cargo', 'dredge', 'lock', 'guard'];
        e.guide.paid = e.guide.done.slice();
        m0 = e.money;
        Sim.checkGuide(e);
        check(
          e.guide.done.includes('defence') && e.money === m0 && Sim.guideNext(e).id === 'k1',
          'with erosion off the sea defence step is passed over, without a grant',
        );
        const l = Sim.create(3);
        l.guide.done = ['pier', 'pier2', 'yard', 'route', 'first', 'cterms', 'cargo', 'dredge'];
        l.guide.paid = l.guide.done.slice();
        for (let i = 0; i < N * N; i++) if (l.rapid[i] === 1) l.rapid[i] = 0;
        m0 = l.money;
        Sim.checkGuide(l);
        check(
          l.guide.done.includes('lock') && l.money === m0 && Sim.guideNext(l).id === 'guard',
          'with no rapids on your land the lock step is passed over',
        );
        // an old save that had finished the shorter list
        const o = Sim.create(4);
        o.guide.done = ['pier', 'pier2', 'yard', 'route', 'first', 'cterms', 'cargo', 'k1', 'k5'];
        o.guide.paid = o.guide.done.slice();
        const back = Sim.deserialize(Sim.serialize(o));
        check(
          !Sim.guideNext(back) &&
            ['dredge', 'lock', 'guard', 'defence'].every(
              id => back.guide.done.includes(id) && back.guide.paid.includes(id),
            ) &&
            back.money === o.money,
          'a save that had finished the old First steps loads with the new steps counted as done, and no grants for them',
        );
      }
    },
  );

  await check.section(
    "Regions: the 160 × 160 world built around the standard map, land bought outward a region at a time, the ring's water joined to the sea, older saves opened as the home coast, and the distant shore's heights.",
    async () => {
      // Regions: the 160 × 160 world built around the standard map, land bought outward a region at a time, the
      // ring's water joined to the sea, older saves opened as the home coast, and the distant shore's heights.
      const check = require('./lib/check.cjs');
      const S1 = require('./lib/sim.cjs'),
        W = S1.sized(160);
      const OFF = W.RING;
      const month = (s, n = 1) => {
        for (let k = 0; k < W.TPD * W.DPM * n; k++) W.tick(s);
      };

      // ---- the home coast is the standard map, moved into the middle
      {
        let same = 0,
          ring = [],
          took = 0,
          reachOk = 0,
          rapidsKept = 0,
          n = 12;
        const mainOf = c => {
          const m = new Map();
          for (let i = 0; i < c.length; i++) if (c[i] >= 0) m.set(c[i], (m.get(c[i]) || 0) + 1);
          return [...m].sort((a, b) => b[1] - a[1])[0][0];
        };
        for (let seed = 1; seed <= n; seed++) {
          const a = S1.create(seed),
            t0 = Date.now(),
            b = W.create(seed);
          took = Math.max(took, Date.now() - t0);
          const towns = a.towns.every(t =>
            b.towns.some(u => u.name === t.name && u.x === t.x + OFF && u.y === t.y + OFF),
          );
          let tiles = true;
          for (let y = 0; y < 100 && tiles; y++)
            for (let x = 0; x < 100; x++)
              if (a.depth[S1.idx(x, y)] !== b.depth[W.idx(x + OFF, y + OFF)]) {
                tiles = false;
                break;
              }
          const sg = a.suggest,
            sb = b.suggest;
          const guide = sg && sb && sb.ax === sg.ax + OFF && sb.cargo.bx === sg.cargo.bx + OFF;
          if (towns && tiles && guide) same++;
          ring.push(b.towns.length - a.towns.length);
          // every bit of ring water reaches the sea, and water behind the home coast's rapids still needs its lock
          const cb = b.comp[1],
            mb = mainOf(cb),
            ca = a.comp[1],
            ma = mainOf(ca);
          let wet = 0,
            ok = 0,
            opened = 0;
          const size = new Map();
          for (let i = 0; i < cb.length; i++) if (cb[i] >= 0) size.set(cb[i], (size.get(cb[i]) || 0) + 1);
          // puddles of one or two tiles are left alone, as on the standard map
          for (let y = 0; y < W.N; y++)
            for (let x = 0; x < W.N; x++) {
              if (W.regionAt(x, y) === 'c') continue;
              const i = W.idx(x, y);
              if (b.depth[i] >= W.NEED[1] && size.get(cb[i]) >= 3) {
                wet++;
                if (cb[i] === mb) ok++;
              }
            }
          for (let y = 0; y < 100; y++)
            for (let x = 0; x < 100; x++) {
              const i = S1.idx(x, y);
              if (ca[i] >= 0 && ca[i] !== ma) {
                if (cb[W.idx(x + OFF, y + OFF)] === mb) opened++;
              }
            }
          if (ok === wet) reachOk++;
          if (!opened) rapidsKept++;
        }
        check(
          same === n,
          `on ${n} seeds the home coast has the standard map's towns, depths and first-steps sites, moved ${OFF} tiles in`,
        );
        check(
          Math.min(...ring) >= 12,
          `the new coast around it adds ${Math.min(...ring)} to ${Math.max(...ring)} towns`,
        );
        check(
          reachOk === n,
          `ships can reach all of the new coast's water (bar puddles of one or two tiles) on ${reachOk} of ${n} maps`,
        );
        check(
          rapidsKept === n,
          `water behind the home coast's rapids still needs a lock on ${rapidsKept} of ${n} maps`,
        );
        check(took < 10000, `the world takes at most ${took} ms to build`);
      }

      // ---- owning land
      {
        const s = W.create(4);
        check(
          s.regions && s.regions.owned.join() === 'c' && W.ownedArea(s) === 1,
          'a new company owns only the home coast',
        );
        // a free shore tile in the north region
        let site = null;
        for (let y = 2; y < OFF - 2 && !site; y++)
          for (let x = OFF; x < W.N - OFF && !site; x++) {
            const e = W.placeCheck(s, 'paxterm', x, y);
            if (/not yours/.test(e || '')) {
              s.regions.owned.push('n');
              if (!W.placeCheck(s, 'paxterm', x, y)) site = [x, y];
              s.regions.owned.pop();
            }
          }
        check(!!site, 'the north region has a shore where a terminal would fit');
        check(
          /not yours yet: buy the .* in the Land panel/.test(W.placeCheck(s, 'paxterm', site[0], site[1])),
          'building on land you do not own says which region to buy',
        );
        check(
          W.landPrice(s) === 250000 && W.regionInfo(s, 'nw').why === 'Buy a region beside it first',
          'the first region costs $250,000, and a corner needs a side region first',
        );
        s.money = 200000;
        check(!W.buyRegion(s, 'n').ok, 'buying needs the cash');
        s.money = 3e6;
        const before = s.money,
          r = W.buyRegion(s, 'n');
        check(
          r.ok && s.money === before - 250000 && s.regions.owned.includes('n'),
          'buying the North pays $250,000 and the land is yours',
        );
        check(W.landPrice(s) === 350000, 'the next region costs 40% more: $350,000');
        {
          const W2 = S1.sized(220),
            at = b => W2.landPrice({ regions: { bought: b } });
          check(
            at(7) === 2635000 && at(8) === 3690000 && at(9) === 4060000 && at(23) === 15410000,
            'past the first ring of eight, each region costs 10% more than the one before ($3,690,000 to $15,410,000)',
          );
          // the 220 × 220 world: a 5 × 5 grid, bought outward through the first ring to the far one
          const w = W2.create(2);
          w.money = 5e7;
          const far = W2.buyRegion(w, 'fn'),
            n = W2.buyRegion(w, 'n'),
            fn = W2.buyRegion(w, 'fn');
          const inFar = w.towns.filter(t => W2.regionAt(t.x, t.y) === 'fn');
          check(
            W2.REGION_GRID.length === 25 && !far.ok && n.ok && fn.ok && w.regions.owned.join() === 'c,n,fn',
            'the far north can be bought only once the north coast is yours',
          );
          check(
            W2.owns(w, 110, 5) && !W2.owns(w, 5, 5) && inFar.length > 0,
            `the far regions have towns of their own (${inFar.length} in the far north)`,
          );
        }
        const v0 = W.companyValue(W.create(4));
        check(
          Math.abs(W.companyValue(s) - (v0 + (3e6 - 250000) - 250000 + 250000)) < 1,
          'land counts in company value at the price paid',
        );
        check(
          !W.placeCheck(s, 'paxterm', site[0], site[1]) && W.build(s, 'paxterm', site[0], site[1]).ok,
          'a terminal can be built there now',
        );
        check(W.buyRegion(s, 'nw').ok, 'with the North owned, the north-west corner can be bought');
        // prices for all eight
        const t = W.create(4);
        t.money = 1e9;
        let paid = 0;
        for (const id of ['n', 'e', 's', 'w', 'nw', 'ne', 'sw', 'se']) {
          const b = t.money;
          W.buyRegion(t, id);
          paid += b - t.money;
        }
        check(
          t.regions.owned.length === 9 && W.ownedArea(t) === 2.56,
          `all eight regions cost $${paid.toLocaleString()} together`,
        );
        // rivals and requests stay on owned land
        const u = W.create(5);
        u.month = 40;
        u.money = 5e6;
        for (let k = 0; k < 30; k++) month(u);
        const rivalTerms = u.terms.filter(x => x.owner);
        check(
          rivalTerms.every(x => W.owns(u, x.x, x.y)),
          `rival lines build only on the player's land (${rivalTerms.length} rival terminals)`,
        );
        check(
          u.requests.every(q => {
            const o = u.towns.find(z => z.id === q.target) || u.inds.find(z => z.id === q.target);
            return !o || W.owns(u, o.x, o.y);
          }),
          'town and industry requests come only from owned land',
        );
      }

      // ---- a route across the border: ships sail through land you do not own
      {
        let done = false;
        for (let seed = 1; seed <= 10 && !done; seed++) {
          const s = W.create(seed, { sandbox: true });
          const home = s.towns.filter(t => W.regionAt(t.x, t.y) === 'c'),
            away = s.towns.filter(t => W.regionAt(t.x, t.y) === 'n');
          if (!away.length) continue;
          W.buyRegion(s, 'n');
          const pier = t => {
            for (let r = 1; r <= 5; r++)
              for (let dy = -r; dy <= r; dy++)
                for (let dx = -r; dx <= r; dx++) {
                  const x = t.x + dx,
                    y = t.y + dy;
                  if (!W.placeCheck(s, 'paxterm', x, y) && W.wetDepth(s.depth[W.berthFor(s, x, y)], 2))
                    return W.build(s, 'paxterm', x, y).term;
                }
            return null;
          };
          const b = away.map(pier).find(Boolean);
          if (!b) continue;
          const a = home.map(pier).find(t => t && W.findPath(s, t.berth, b.berth, 2));
          if (!a) continue;
          for (let r = 1; r <= 8 && !s.terms.some(t => t.type === 'depot'); r++)
            for (let dy = -r; dy <= r; dy++)
              for (let dx = -r; dx <= r; dx++) {
                const x = a.x + dx,
                  y = a.y + dy;
                if (!W.placeCheck(s, 'depot', x, y) && W.findPath(s, W.berthFor(s, x, y), a.berth, 2)) {
                  W.build(s, 'depot', x, y);
                  break;
                }
              }
          const r = W.createRoute(s, [a.id, b.id], 'coastferry');
          if (!r.ok) continue;
          W.buyShip(s, r.route.id);
          month(s, 3);
          check(
            s.routes[0].lastIncome > 0 || s.delivered > 0,
            `a ferry from ${a.name} on the home coast to ${b.name} in the North carries passengers (seed ${seed})`,
          );
          done = true;
        }
        check(done, 'a home-to-North ferry could be set up on one of 10 seeds');
      }

      // ---- older saves open as the home coast of a new world
      {
        for (const f of check.fixtureNames()) {
          const raw = check.fixture(f),
            o = JSON.parse(raw);
          if ((o.N || 100) > 160) continue; // a save from the 220 × 220 world cannot open in this smaller one (the rules suite loads it)
          const s = W.deserialize(raw),
            ships = s.ships.length;
          const ok =
            s.N === 160 &&
            s.regions &&
            s.ships.every(sh => sh.x >= OFF && sh.y >= OFF) &&
            s.terms.filter(t => !t.builtin).every(t => W.regionAt(t.x, t.y) === 'c' && s.depth[t.berth] > 0.2);
          const d0 = s.delivered;
          month(s, 2);
          check(
            ok && ships === o.ships.length && s.delivered > d0,
            `${f} opens on the home coast of a 160 × 160 world and keeps delivering (+${s.delivered - d0})`,
          );
        }
        const s = W.create(7);
        s.money = 1e7;
        W.buyRegion(s, 'e');
        const back = W.deserialize(W.serialize(s));
        check(
          back.regions.owned.join() === 'c,e' && back.regions.bought === 1 && back.version === W.SAVE_VERSION,
          'owned regions survive a save and load',
        );
        const open = W.create(7, { open: true });
        check(
          !open.regions && W.owns(open, 2, 2) && !W.buyRegion(open, 'n').ok,
          'on the open sea everything is owned and there is nothing to buy',
        );
      }
    },
  );

  await check.section(
    'Sandbox mode: every ship and upgrade unlocked from the start, money topped up, no foreclosure, and it survives a save.',
    async () => {
      // Sandbox mode: every ship and upgrade unlocked from the start, money topped up, no foreclosure, and it survives a save.
      const check = require('./lib/check.cjs');
      const Sim = require('./lib/sim.cjs');
      const s = Sim.create(777, { sandbox: true });
      check(s.sandbox === true && s.money >= Sim.SANDBOX_MONEY, 'a sandbox company starts with unlimited money');
      check(
        Object.values(Sim.SHIPS).every(S => Sim.unlockedAt(s, S.unlock)) && Sim.unlockedAt(s, Sim.DEEP_BERTH_UNLOCK),
        'every ship and the deep-water berth are unlocked',
      );
      s.money = -5e9;
      for (let k = 0; k < Sim.TPD * Sim.DPM * 5; k++) Sim.tick(s);
      check(!s.gameOver && s.money >= Sim.SANDBOX_MONEY, 'money is topped up monthly and the bank never forecloses');
      const back = Sim.deserialize(Sim.serialize(s));
      check(back.sandbox === true, 'sandbox mode survives a save and load');
      const n = Sim.create(777);
      check(!n.sandbox && !Sim.unlockedAt(n, 25000), 'a normal company is unchanged');
    },
  );

  await check.section('A 160 × 160 open sea with over 200 ships: path caches by region, and speed', async () => {
    const check = require('./lib/check.cjs');
    // Phase 4 checks: a 160 × 160 map, regional path-cache invalidation and 200+ ships.
    // the 160 × 160 world, asked for directly: the file has loaded the game's 100 × 100 module before this section
    const Sim = require('./lib/sim.cjs').sized(160);
    const { N } = Sim;
    let t0 = Date.now();
    const s = Sim.create(+(process.argv[2] || 5), { open: true }); // the open sea: every region owned, the most towns and industries
    console.log(
      'map',
      N,
      'x',
      N,
      'created in',
      Date.now() - t0,
      'ms; towns',
      s.towns.length,
      'industries',
      s.inds.length,
      Object.entries(s.inds.reduce((a, o) => ((a[o.type] = (a[o.type] || 0) + 1), a), {}))
        .map(e => e.join(':'))
        .join(' '),
    );
    s.money = 1e8;
    // terminals at every town that has a site with coastal depth, plus a shipyard
    const sites = [];
    for (const o of s.towns) {
      let best = null;
      for (let dy = -5; dy <= 5 && !best; dy++)
        for (let dx = -5; dx <= 5 && !best; dx++) {
          const x = o.x + dx,
            y = o.y + dy;
          if (!Sim.placeCheck(s, 'paxterm', x, y) && s.depth[Sim.berthFor(s, x, y)] >= 2) best = [x, y];
        }
      if (best) {
        const r = Sim.build(s, 'paxterm', ...best);
        if (r.ok) sites.push(r.term);
      }
    }
    const main = sites.filter(t => sites.some(u => u !== t && Sim.findPath(s, t.berth, u.berth, 2)));
    for (const t of main) {
      for (let dy = -4; dy <= 4; dy++)
        for (let dx = -4; dx <= 4; dx++)
          if (!Sim.placeCheck(s, 'depot', t.x + dx, t.y + dy)) {
            Sim.build(s, 'depot', t.x + dx, t.y + dy);
            dy = dx = 9;
          }
    }
    for (const t of main) (Sim.addBerth(s, t.id), Sim.addBerth(s, t.id));
    console.log('pax terminals', sites.length, 'on the main water', main.length);
    let routes = 0;
    for (let a = 0; a < main.length; a++)
      for (let b = a + 1; b < main.length; b++) {
        const r = Sim.createRoute(s, [main[a].id, main[b].id], 'coastferry');
        if (r.ok) routes++;
      }
    let k = 0;
    while (s.ships.length < 220 && k < 2000) {
      const r = s.routes[k++ % s.routes.length];
      Sim.buyShip(s, r.id);
    }
    console.log('routes', routes, 'ships', s.ships.length);
    // regional invalidation: dredge a small patch and count what the cache kept
    const before = s.pathCache.size,
      st0 = { ...s.pathStats };
    let patch = null;
    for (let i = 0; i < N * N && !patch; i++) {
      const d = s.depth[i];
      if (d > 0.7 && d < 1.9) patch = [i % N, (i / N) | 0];
    }
    const r = Sim.dredge(s, Sim.rectTiles(patch[0], patch[1], patch[0] + 1, patch[1] + 1), 2);
    console.log(
      'dredge',
      r.ok,
      'cache before',
      before,
      'after',
      s.pathCache.size,
      'dropped',
      s.pathStats.dropped - st0.dropped,
      'kept',
      s.pathStats.kept - st0.kept,
    );
    // every kept path must still be the shortest: compare a sample against fresh searches
    let wrong = 0;
    const sample = [...s.pathCache.values()].slice(0, 200);
    s.pathCache.clear();
    for (const e of sample) {
      const p = Sim.findPath(s, e.from, e.to, e.d);
      const a = e.p ? e.len : -1,
        b = p ? Sim.pathLength(p) : -1;
      if (Math.abs(a - b) > 1e-6) wrong++;
    }
    console.log('kept paths checked', sample.length, 'stale', wrong);
    // run three years with 200+ ships
    t0 = Date.now();
    let worst = 0;
    for (let i = 0; i < Sim.TPD * Sim.DPM * 36; i++) {
      const a = process.hrtime.bigint();
      Sim.tick(s);
      const ms = Number(process.hrtime.bigint() - a) / 1e6;
      if (ms > worst) worst = ms;
    }
    const ticks = Sim.TPD * Sim.DPM * 36,
      runMs = Date.now() - t0;
    console.log(
      '3 years',
      ticks,
      'ticks in',
      Date.now() - t0,
      'ms; avg',
      ((Date.now() - t0) / ticks).toFixed(3),
      'ms/tick; worst',
      worst.toFixed(1),
      'ms; ships',
      s.ships.length,
      'rival ships',
      s.rivalShips.length,
      'queued',
      s.stats.queued,
      'delivered',
      s.delivered,
    );
    const save = Sim.serialize(s);
    const back = Sim.deserialize(save);
    console.log('save', Math.round(save.length / 1024), 'KB; reload ships', back.ships.length, 'N', back.N);
    check(s.ships.length >= 200, 'over 200 ships: ' + s.ships.length);
    check(wrong === 0, 'no stale path survives a dredge');
    check(runMs / ticks < 1, 'average tick under 1 ms');
    check(back.ships.length === s.ships.length && back.N === 160, 'a large save reloads');
  });
})();
