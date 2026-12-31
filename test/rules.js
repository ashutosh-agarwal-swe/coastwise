// The rules that judge a company: pirates and the coast guard, milestones and challenges, and the endings.
// A section that throws is reported as a failure and the next one still runs.
const check = require('./lib/check.cjs');

(async () => {
  await check.section(
    'Pirates and the coast guard: towns that keep missing harbour board requests turn to piracy, pirate boats raid loaded cargo ships and hold them, passenger ships are boarded for ransom only 1 time in 10,000, coast guard ships drive pirates off and sink them (tenders fail half the time, cutters one time in five, patrol boats never), lines pay each other 5% for protection, and a town won back calls its pirates off.',
    async () => {
      // Pirates and the coast guard: towns that keep missing harbour board requests turn to piracy, pirate boats raid
      // loaded cargo ships and hold them, passenger ships are boarded for ransom only 1 time in 10,000, coast guard ships
      // drive pirates off and sink them (tenders fail half the time, cutters one time in five, patrol boats never), lines
      // pay each other 5% for protection, and a town won back calls its pirates off.
      const check = require('./lib/check.cjs');
      // sets a company's date: month, day and tick move together, as a save requires
      const atMonth = (s, m) => {
        s.month = m;
        s.day = m * 30;
        s.tick = m * 300;
      };
      const W = require('./lib/sim.cjs').sized(160);
      const ticks = (s, n) => {
        for (let k = 0; k < n; k++) W.tick(s);
      };

      // a company with a loaded cargo ship on the way, and a pirate town by the route
      function setup(seed = 5) {
        const s = W.create(seed),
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
        const mid = { x: (ca.x + cb.x) / 2, y: (ca.y + cb.y) / 2 };
        const town = s.towns
          .slice()
          .sort((a, b) => Math.hypot(a.x - mid.x, a.y - mid.y) - Math.hypot(b.x - mid.x, b.y - mid.y))[0];
        return { s, ca, cb, r, town, ship: s.ships[0] };
      }
      // puts pirate boat p beside ship v, which is under way with cargo aboard
      function alongside(s, p, v) {
        v.state = 'sail';
        if (!v.cargo.length) v.cargo.push({ c: 'fish', amt: 120, from: W.routeOf(s, v).stops[0], tick: s.tick });
        p.x = v.x + 0.3;
        p.y = v.y;
        p.state = 'chase';
        p.target = v.id;
      }

      // ---- the board: two to four requests, and missed ones count against a town
      {
        const s = W.create(3);
        ticks(s, W.TPD * W.DPM * 3);
        check(
          s.requests.length === 2 && W.requestsOpen(s) === 2,
          `the harbour board asks a small company for two things at a time (${s.requests.length} open after three months)`,
        );
        const req = s.requests[0],
          town = W.requestTown(s, req),
          before = town ? town.misses || 0 : -1;
        for (const r of s.requests) r.deadline = s.month;
        ticks(s, W.TPD);
        check(
          town && town.misses === before + 1,
          `a missed request counts against ${town ? town.name : 'its town'} (${before} → ${town && town.misses})`,
        );
        const ind = s.inds.find(o => W.IND[o.type].base),
          near = W.requestTown(s, { key: 'carry', target: ind.id });
        const d = near ? Math.hypot(near.x - ind.x, near.y - ind.y) : 99;
        check(
          near && s.towns.every(t => Math.hypot(t.x - ind.x, t.y - ind.y) >= d - 1e-9),
          'an industry request counts against the nearest town',
        );
      }

      // ---- five misses: pirates, but not during the gentle start, and never in a scenario
      {
        const { s, town } = setup();
        atMonth(s, 10);
        town.misses = W.PIRATE_AT;
        W.piratesMonthly(s);
        check(!s.pirates.length && !town.pirates, 'no pirates during the gentle start');
        atMonth(s, 30);
        W.piratesMonthly(s);
        check(
          s.pirates.length === W.PIRATE_BOATS && town.pirates && s.pirates.every(p => p.town === town.id),
          `after it, a town at ${W.PIRATE_AT} misses sends out ${W.PIRATE_BOATS} pirate boats`,
        );
        const sc = W.create(3, { scenario: Object.keys(W.SCENARIOS)[0] });
        atMonth(sc, 40);
        sc.towns[0].misses = 9;
        W.piratesMonthly(sc);
        check(!sc.pirates.length, 'scenarios have no pirates');
      }

      // ---- a passive company meets pirates in its first seven years
      {
        const firsts = [];
        for (const seed of [1, 4, 7]) {
          const s = W.create(seed),
            g = s.suggest;
          const a = W.build(s, 'paxterm', g.ax, g.ay).term,
            b = W.build(s, 'paxterm', g.bx, g.by).term;
          W.build(s, 'depot', g.yx, g.yy);
          W.buyShip(s, W.createRoute(s, [a.id, b.id], g.ship).route.id);
          s.money = 5e6;
          let first = null;
          for (let k = 0; k < W.TPD * W.DPM * 90 && first == null; k++) {
            W.tick(s);
            if (s.pirates.length) first = s.month;
          }
          firsts.push(first);
        }
        check(
          firsts.every(m => m != null && m >= 24 && m <= 42),
          `ignoring the board brings pirates after the gentle start, within a year and a half of it (months ${firsts.join(', ')})`,
        );
      }

      // ---- a raid: the cargo is taken and the ship held until it is bought back
      {
        const { s, town, ship } = setup();
        town.misses = 5;
        W.piratesMonthly(s);
        const p = s.pirates[0];
        alongside(s, p, ship);
        const value = W.cargoValue(s, ship);
        W.attack(s, p, ship);
        check(
          ship.seized && !ship.cargo.length && p.prize === ship.id && s.month0.stolen === value,
          `pirates take the cargo ($${value} of it) and hold the ship`,
        );
        const trips = ship.trips;
        ticks(s, W.TPD * 3);
        check(
          ship.seized && ship.trips === trips && Math.hypot(ship.x - p.x, ship.y - p.y) < 1,
          'a held ship leaves its route and is towed behind the pirate boat',
        );
        check(!W.sellShip(s, ship.id).ok, 'a held ship cannot be sold');
        const price = ship.seized.price,
          m0 = s.money,
          r = W.payRansom(s, ship.id);
        check(
          r.ok && Math.round(m0 - s.money) === price && !ship.seized && p.prize === null,
          `paying $${price.toLocaleString()} frees it`,
        );
        ticks(s, W.TPD * 20);
        check(
          ship.state !== 'lost' && ship.trips > trips,
          `and it goes back to work (${ship.trips - trips} call${ship.trips - trips === 1 ? '' : 's'} in the next 20 days)`,
        );
      }

      // ---- passenger ships: boarded for ransom about 1 time in 10,000
      {
        const s = W.create(5),
          g = s.suggest;
        const a = W.build(s, 'paxterm', g.ax, g.ay).term,
          b = W.build(s, 'paxterm', g.bx, g.by).term;
        W.build(s, 'depot', g.yx, g.yy);
        const r = W.createRoute(s, [a.id, b.id], g.ship).route;
        W.buyShip(s, r.id);
        atMonth(s, 30);
        const town = s.towns[0];
        town.misses = 5;
        W.piratesMonthly(s);
        const p = s.pirates[0],
          v = s.ships[0];
        v.state = 'sail';
        v.cargo = [{ c: 'pax', amt: 80, from: a.id, tick: 0 }];
        let tries = 0;
        while (!v.seized && tries < 200000) {
          tries++;
          p.x = v.x;
          p.y = v.y;
          W.attack(s, p, v);
        }
        check(
          v.seized && v.seized.ransom && tries > 300,
          `a passenger ship was boarded after ${tries.toLocaleString()} encounters (1 in 10,000 expected), held with its passengers for a ransom of $${v.seized && v.seized.price}`,
        );
        check(
          v.cargo.length && v.seized.price >= 20000,
          'the passengers stay aboard and the ransom is at least $20,000',
        );
      }

      // ---- how often each coast guard ship fails to stop an attack: a tender half the time, a cutter one time in
      // five, a patrol boat never
      {
        const rate = type => {
          const { s, town, ship } = setup();
          town.misses = 5;
          W.piratesMonthly(s);
          s.delivered = 30000;
          const p = s.pirates[0],
            g = W.buyGuard(s, type, { posts: [W.routeById(s, ship.route).stops[0]] }).guard;
          let stopped = 0;
          const n = 600;
          for (let k = 0; k < n; k++) {
            ship.seized = null;
            ship.state = 'sail';
            ship.cargo = [{ c: 'fish', amt: 100, from: W.routeById(s, ship.route).stops[0], tick: s.tick }];
            p.prize = null;
            p.state = 'chase';
            p.x = ship.x;
            p.y = ship.y;
            g.x = ship.x + 2;
            g.y = ship.y;
            W.attack(s, p, ship);
            if (!ship.seized) stopped++;
          }
          return stopped / n;
        };
        const pb = rate('tender'),
          td = rate('cutter'),
          ct = rate('patrol');
        check(Math.abs(pb - 0.5) < 0.07, `a tender stops ${Math.round(pb * 100)}% of attacks (half expected)`);
        check(Math.abs(td - 0.8) < 0.06, `a cutter stops ${Math.round(td * 100)}% (four in five expected)`);
        check(ct === 1, `a patrol boat stops ${Math.round(ct * 100)}%`);
      }

      // ---- a rival line's coast guard ship stops an attack on your ship, and you pay it 5% of the ship and cargo
      {
        let done = false;
        for (let k = 0; k < 40 && !done; k++) {
          const { s, town, ship } = setup();
          town.misses = 5;
          W.piratesMonthly(s);
          s.rng = 7000 + k * 131;
          const p = s.pirates[0];
          alongside(s, p, ship);
          s.rivals.push({
            id: -1,
            name: 'Bluefin Lines',
            color: '#364fc7',
            routes: [],
            money: 100000,
            delivered: 0,
            monthDelivered: 0,
          });
          s.guards.push({
            id: s.nextId++,
            owner: -1,
            type: 'cutter',
            name: 'Bluefin cutter',
            mode: 'patrol',
            posts: [],
            area: null,
            si: 0,
            state: 'wait',
            target: null,
            wait: 100,
            x: ship.x + 2,
            y: ship.y,
            px: null,
            py: null,
            hd: 0,
            path: null,
            pi: 0,
            t: 0,
            built: s.month,
            paid: 40000,
            cost: 0,
            lastCost: 0,
            sunk: 0,
          });
          const saved = W.shipWorth(s, ship) + W.cargoValue(s, ship),
            m0 = s.money,
            rv0 = s.rivals[0].money;
          W.attack(s, p, ship);
          if (ship.seized) continue; // the cutter failed this time
          done = true;
          const fee = Math.round(saved * W.PROTECT_SHARE);
          check(
            ship.cargo.length && p.state === 'flee',
            'a ship guarded by a coast guard ship is not taken when the guard holds',
          );
          check(
            Math.round(m0 - s.money) === fee &&
              Math.round(s.rivals[0].money - rv0) === fee &&
              s.month0.guardPaid === fee,
            `you pay the rival line 5% of the ship and cargo it saved ($${fee.toLocaleString()} of $${Math.round(saved).toLocaleString()})`,
          );
        }
        check(done, 'a rival cutter held at least once in 40 tries');
      }

      // ---- your tender guards a rival's ship and you are paid; so does your patrol boat, which never fails
      {
        const rivalShip = s => {
          const rv = {
            id: -2,
            name: 'Northstar Freight',
            color: '#5c940d',
            routes: [],
            money: 200000,
            delivered: 0,
            monthDelivered: 0,
          };
          s.rivals.push(rv);
          const mine = s.ships[0];
          const v = {
            ...mine,
            id: s.nextId++,
            owner: -2,
            name: 'Northstar coaster',
            cargo: [{ c: 'ore', amt: 200, from: W.routeById(s, mine.route).stops[0], tick: s.tick }],
            seized: null,
            state: 'sail',
          };
          rv.routes.push({ ...W.routeById(s, mine.route), id: s.nextId++, owner: -2 });
          v.route = rv.routes[0].id;
          s.rivalShips.push(v);
          return v;
        };
        let done = false;
        for (let k = 0; k < 40 && !done; k++) {
          const { s, town } = setup();
          town.misses = 5;
          W.piratesMonthly(s);
          s.rng = 9100 + k * 77;
          const v = rivalShip(s);
          const g = W.buyGuard(s, 'tender', { posts: [W.routeById(s, s.ships[0].route).stops[0]] }).guard;
          g.x = v.x + 1;
          g.y = v.y;
          const p = s.pirates[0];
          p.x = v.x;
          p.y = v.y;
          const saved = W.shipWorth(s, v) + W.cargoValue(s, v),
            m0 = s.money;
          W.attack(s, p, v);
          if (v.seized) continue;
          done = true;
          const fee = Math.round(saved * W.PROTECT_SHARE);
          check(
            Math.round(s.money - m0) === fee && s.month0.guardFees === fee,
            `your tender guards a rival's ship and you are paid 5% of the ship and cargo ($${fee.toLocaleString()})`,
          );
        }
        check(done, 'your tender held at least once in 40 tries');
        const { s, town } = setup();
        town.misses = 5;
        W.piratesMonthly(s);
        s.delivered = 30000;
        const v = rivalShip(s);
        const g = W.buyGuard(s, 'patrol', { posts: [W.routeById(s, s.ships[0].route).stops[0]] }).guard;
        g.x = v.x + 1;
        g.y = v.y;
        const p = s.pirates[0];
        p.x = v.x;
        p.y = v.y;
        const fee = Math.round((W.shipWorth(s, v) + W.cargoValue(s, v)) * W.PROTECT_SHARE),
          rv0 = s.rivals.find(r => r.id === v.owner).money;
        W.attack(s, p, v);
        check(
          !v.seized &&
            s.month0.guardFees === fee &&
            Math.round(rv0 - s.rivals.find(r => r.id === v.owner).money) === fee,
          `your patrol boat guards a rival's ship too, and the rival pays you 5% ($${fee.toLocaleString()})`,
        );
      }

      // ---- a coast guard ship runs a pirate boat down, sinks it and frees what it holds
      {
        const { s, town, ship } = setup();
        town.misses = 5;
        W.piratesMonthly(s);
        const p = s.pirates[0];
        alongside(s, p, ship);
        W.attack(s, p, ship);
        s.delivered = 30000; // patrol boats unlock at 25,000 units
        const gb = W.buyGuard(s, 'patrol', { posts: [W.routeById(s, ship.route).stops[0]] });
        const g = gb.guard;
        g.x = p.x + 3;
        g.y = p.y;
        g.path = null;
        g.state = 'sail';
        let n = 0;
        while (s.pirates.includes(p) && n < W.TPD * 30) {
          W.tick(s);
          n++;
        }
        check(
          gb.ok && !s.pirates.includes(p) && g.sunk === 1 && !ship.seized,
          `a patrol boat sank the pirate boat in ${(n / W.TPD).toFixed(1)} days and freed ${ship.name}`,
        );
        check(
          town.rebuildAt === s.month + W.PIRATE_REBUILD,
          `the town builds a new boat after ${W.PIRATE_REBUILD} months while it is still at odds with the board`,
        );
      }

      // ---- winning the town back: at zero its pirates give up and release what they hold
      {
        const { s, town, ship } = setup();
        town.misses = 5;
        W.piratesMonthly(s);
        const p = s.pirates[0];
        alongside(s, p, ship);
        W.attack(s, p, ship);
        check(ship.seized, 'a ship is held');
        const meet = () => {
          s.requests.push({
            id: s.reqSeq++,
            key: 'growTown',
            target: town.id,
            goal: 1,
            reward: 1000,
            text: 'Help ' + town.name + ' grow',
            deadline: s.month + 10,
            start: s.month,
          });
          ticks(s, W.TPD);
        };
        for (let k = 0; k < 4; k++) meet();
        check(
          town.misses === 1 && town.pirates && s.pirates.length === W.PIRATE_BOATS,
          'meeting its requests brings the count down; the pirates stay until it reaches zero',
        );
        meet();
        check(
          town.misses === 0 && !town.pirates && !s.pirates.some(q => q.town === town.id) && !ship.seized,
          'at zero they give up and release the ship',
        );
      }

      // ---- buying, posting, selling and paying for coast guard ships
      {
        const { s, ca, cb } = setup();
        check(!W.buyGuard(s, 'tender', { posts: [] }).ok, 'a coast guard ship needs ports or water to patrol');
        const four = s.terms
          .filter(t => !t.builtin && !t.owner)
          .map(t => t.id)
          .concat(s.terms.filter(t => t.builtin).map(t => t.id))
          .slice(0, 4);
        check(
          four.length === 4 && /at most three/.test(W.buyGuard(s, 'tender', { posts: four }).msg || ''),
          'it is posted between at most three ports',
        );
        const lockedT = W.buyGuard(s, 'cutter', { posts: [ca.id] }),
          lockedC = W.buyGuard(s, 'patrol', { posts: [ca.id] });
        check(
          !lockedT.ok && /5,000/.test(lockedT.msg) && !lockedC.ok && /25,000/.test(lockedC.msg),
          'tenders come first: cutters unlock at 5,000 units delivered and patrol boats at 25,000',
        );
        check(
          W.GUARDS.patrol.price > W.GUARDS.cutter.price * 2 && W.GUARDS.patrol.run > W.GUARDS.cutter.run * 2,
          `a patrol boat costs the most to buy and run ($${W.GUARDS.patrol.price.toLocaleString()}, $${W.GUARDS.patrol.run.toLocaleString()} a month)`,
        );
        const b = W.buyGuard(s, 'tender', { posts: [ca.id, cb.id, ca.id] });
        check(
          b.ok && b.cost === W.GUARDS.tender.price && b.guard.posts.join() === [ca.id, cb.id].join(),
          'a tender posted between two ports (a port listed twice counts once)',
        );
        const g = b.guard,
          seen = new Set();
        for (let k = 0; k < W.TPD * W.DPM; k++) {
          W.tick(s);
          if (g.state === 'wait') seen.add(g.si);
        }
        check(seen.size === 2, 'it calls at both of its posts in turn');
        const cost = W.GUARDS.tender.run * W.runMult(s);
        check(
          Math.abs(s.last.guards - cost) < cost * 0.08,
          `it costs about $${Math.round(cost)} a month to run ($${Math.round(s.last.guards)})`,
        );
        const o = W.setGuardOrders(s, g.id, { area: cb.berth });
        check(o.ok && g.mode === 'patrol', 'it can be given new orders: patrol');
        const v = W.guardValue(s, g),
          m1 = s.money,
          sold = W.sellGuard(s, g.id);
        check(sold.ok && Math.round(s.money - m1) === v && !s.guards.length, `and sold for $${v}`);
      }

      // ---- rival lines buy their ships back, and post coast guard ships of their own
      {
        const { s, town, r } = setup();
        town.misses = 5;
        W.piratesMonthly(s);
        const rv = {
          id: -3,
          name: 'Cormorant & Co',
          color: '#862e9c',
          routes: [{ ...r, id: s.nextId++, owner: -3 }],
          money: 500000,
          delivered: 0,
          monthDelivered: 0,
        };
        s.rivals.push(rv);
        const v = {
          ...s.ships[0],
          id: s.nextId++,
          owner: -3,
          route: rv.routes[0].id,
          name: 'Cormorant coaster',
          seized: null,
          state: 'sail',
          cargo: [],
        };
        s.rivalShips.push(v);
        const p = s.pirates[0];
        alongside(s, p, v);
        W.attack(s, p, v);
        const price = v.seized && v.seized.price,
          rv0 = rv.money;
        ticks(s, W.TPD * 21);
        check(
          price && !v.seized && rv.money <= rv0 - price,
          `a rival line pays $${price} to get its ship back after a few weeks`,
        );
        W.rivalGuards(s);
        check(
          !s.guards.some(g => g.owner === rv.id),
          'a rival line waits a few months after its first loss before posting a coast guard ship',
        );
        atMonth(s, rv.raidedAt + W.RIVAL_GUARD_WAIT);
        W.rivalGuards(s);
        const first = s.guards.find(g => g.owner === rv.id);
        check(first && first.type === 'tender' && first.mode === 'post', 'then posts a tender on its ports');
        rv.raided = 3;
        rv.money = 500000;
        W.rivalGuards(s);
        const now = s.guards.filter(g => g.owner === rv.id);
        check(
          now.length === 1 && now[0].type === 'cutter',
          `and after three losses a ${now[0] && now[0].type} in its place`,
        );
        rv.raided = 20;
        rv.money = 5e6;
        W.rivalGuards(s);
        check(!s.guards.some(g => g.owner === rv.id && g.type === 'patrol'), 'rival lines never buy a patrol boat');
      }

      // ---- a rival line that has lost nothing to pirates posts no coast guard ship
      {
        const { s, town, r } = setup();
        town.misses = 5;
        W.piratesMonthly(s);
        s.rivals.push({
          id: -4,
          name: 'Kittiwake Shipping',
          color: '#0b7285',
          routes: [{ ...r, id: s.nextId++, owner: -4 }],
          money: 900000,
          delivered: 0,
          monthDelivered: 0,
        });
        s.month += 12;
        W.rivalGuards(s);
        check(!s.guards.length, 'a rival line never raided posts no coast guard ship, however rich');
      }

      // ---- the longer a town stays at it, the more boats it sends out
      {
        const { s, town } = setup();
        town.misses = 5;
        W.piratesMonthly(s);
        const n0 = s.pirates.length;
        s.month += 12;
        W.piratesMonthly(s);
        const n1 = s.pirates.length;
        s.month += 36;
        W.piratesMonthly(s);
        const n2 = s.pirates.length;
        check(
          n0 === 2 && n1 === 3 && n2 === W.PIRATE_BOATS_MAX,
          `pirate boats: ${n0} at first, ${n1} after a year, ${n2} at most`,
        );
      }

      // ---- pirates outrun cargo ships, and run from a coast guard ship: a tender cannot catch them, a patrol boat can
      {
        check(
          W.PIRATE.speed > W.SHIPS.coaster.speed &&
            W.PIRATE.speed > W.SHIPS.coastferry.speed &&
            W.PIRATE.speed > W.GUARDS.tender.speed &&
            W.PIRATE.speed < W.GUARDS.cutter.speed &&
            W.PIRATE.speed < W.GUARDS.patrol.speed,
          `a pirate boat (${W.PIRATE.speed}) outruns feeder ships, coastal ferries and a tender (${W.GUARDS.tender.speed}), but not a cutter (${W.GUARDS.cutter.speed}) or a patrol boat (${W.GUARDS.patrol.speed})`,
        );
        const chase = type => {
          const { s, town, ca } = setup();
          town.misses = 5;
          W.piratesMonthly(s);
          s.delivered = 30000;
          const p = s.pirates[0];
          s.pirates.splice(1);
          const g = W.buyGuard(s, type, { posts: [ca.id] }).guard;
          // the guard starts three tiles from the boat, on water both can use
          const from = Math.floor(p.y) * 160 + Math.floor(p.x);
          let at = -1;
          for (let r = 3; r < 8 && at < 0; r++)
            for (let k = 0; k < 16 && at < 0; k++) {
              const x = Math.round(p.x + r * Math.cos((k / 16) * 6.283)),
                y = Math.round(p.y + r * Math.sin((k / 16) * 6.283));
              const i = y * 160 + x;
              if (
                x > 0 &&
                y > 0 &&
                x < 160 &&
                y < 160 &&
                W.wetMax(s, i, W.GUARDS[type].draft) &&
                s.comp[1][i] === s.comp[1][from]
              )
                at = i;
            }
          g.x = (at % 160) + 0.5;
          g.y = Math.floor(at / 160) + 0.5;
          g.path = null;
          g.state = 'chase';
          g.target = p.id;
          const d0 = Math.hypot(g.x - p.x, g.y - p.y);
          let fled = false,
            gap = 0,
            k = 0;
          for (; k < W.TPD * 20 && s.pirates.includes(p); k++) {
            W.tick(s);
            if (p.state === 'flee') fled = true;
            if (k === W.TPD * 6) gap = Math.hypot(g.x - p.x, g.y - p.y) - d0;
          }
          return { sunk: !s.pirates.includes(p), fled, gap, days: (k / W.TPD).toFixed(1) };
        };
        const t = chase('tender'),
          c = chase('patrol');
        check(
          t.fled && t.gap > 1,
          `a pirate boat runs from a tender chasing it and pulls away (${t.gap.toFixed(1)} tiles farther after six days${t.sunk ? `; cornered after ${t.days} days` : ''})`,
        );
        check(c.sunk, `a patrol boat runs it down (${c.days} days)`);
      }

      // ---- saves keep the coast guard, the pirates and the ships they hold
      {
        const { s, town, ship } = setup();
        town.misses = 5;
        W.piratesMonthly(s);
        const p = s.pirates[0];
        alongside(s, p, ship);
        W.attack(s, p, ship);
        const g = W.buyGuard(s, 'tender', { area: town.harbour }).guard;
        g.state = 'wait';
        g.wait = 1e6;
        g.x = (p.x + 60) % 160;
        g.y = (p.y + 60) % 160; // kept far off, so the held ship stays held
        ticks(s, W.TPD * 2);
        const back = W.deserialize(W.serialize(s));
        check(
          back.version === W.SAVE_VERSION &&
            back.guards.length === s.guards.length &&
            back.pirates.length === s.pirates.length &&
            back.ships[0].seized &&
            back.towns.find(t => t.id === town.id).misses === 5,
          "a save keeps coast guard ships, pirate boats, held ships and towns' missed requests",
        );
        let err = null;
        try {
          ticks(back, W.TPD * W.DPM);
        } catch (e) {
          err = e;
        }
        check(!err && back.month === s.month + 1, 'and the game goes on after loading');
      }
    },
  );

  await check.section(
    'Milestones and challenges: 20 milestones, the Millionaire challenge at $1,000,000, and the challenges added with them.',
    async () => {
      // Milestones and challenges: 20 milestones, the Millionaire challenge at $1,000,000, and the challenges added with them.
      const check = require('./lib/check.cjs');
      const S = require('./lib/sim.cjs'),
        W = S.sized(100),
        W2 = S.sized(220);
      const C = id => W.CHALLENGES.find(c => c.id === id);
      const fresh = () => {
        const s = W.create(3);
        s.challenges = {};
        return s;
      };

      check(
        W.CHALLENGES.length === 15 && new Set(W.CHALLENGES.map(c => c.id)).size === 15,
        '15 challenges, each with its own id',
      );
      check(
        W.CHALLENGES.filter(c => !c.hard).length === 10 &&
          W.CHALLENGES.filter(c => c.hard)
            .map(c => c.id)
            .join() === 'fifty,ferries,land,decade,multi',
        'ten regular challenges and five hard ones: Armada, Ferry fleet, Landowner, Ten good years and Multimillionaire',
      );
      {
        const s = fresh(),
          v0 = W.companyValue(s);
        s.money += 1e6 - v0 - 1;
        check(!C('value').test(s), 'Millionaire is not met just under a company value of $1,000,000');
        s.money += 2;
        check(
          C('value').test(s) && /\$1,000,000/.test(C('value').text),
          'and is met at $1,000,000 (it asked for $2,000,000 before)',
        );
        s.money += 9e6;
        check(C('multi').test(s), 'Multimillionaire is met at $10,000,000');
      }
      {
        const s = fresh();
        for (const c of W.CARGO_KEYS.slice(1)) s.cargoTotals[c] = 1;
        s.cargoTotals[W.CARGO_KEYS[0]] = 0;
        check(!C('manifest').test(s), 'Full manifest is not met while one cargo has never been delivered');
        s.cargoTotals[W.CARGO_KEYS[0]] = 1;
        check(C('manifest').test(s), `and is met once all ${W.CARGO_KEYS.length} have been`);
        s.cargoTotals.pax = 249999;
        check(!C('ferries').test(s), 'Ferry fleet is not met at 249,999 passengers');
        s.cargoTotals.pax = 250000;
        check(C('ferries').test(s), 'and is met at 250,000');
      }
      {
        const s = fresh(),
          kinds = Object.keys(W.SHIPS);
        s.ships = kinds.slice(0, 7).map((type, k) => ({ id: k + 1, type }));
        check(!C('mixed').test(s), 'Mixed fleet is not met with seven kinds of ship');
        s.ships.push({ id: 99, type: kinds[7] });
        check(C('mixed').test(s), 'and is met with eight');
        s.ships = Array.from({ length: 49 }, (_, k) => ({ id: k + 1, type: 'coaster' }));
        check(!C('fifty').test(s), 'Armada is not met with 49 ships');
        s.ships.push({ id: 50, type: 'coaster' });
        check(C('fifty').test(s), 'and is met with 50');
      }
      {
        // pirate hunter: the company's own tally, kept when the ship that sank them is sold
        const s = W.create(4);
        s.money = 1e7;
        s.challenges = {};
        const g = s.suggest;
        W.build(s, 'depot', g.yx, g.yy);
        const a = W.build(s, 'paxterm', g.ax, g.ay).term;
        W.buyGuard(s, 'tender', { posts: [a.id] });
        const gd = s.guards[0];
        for (let k = 0; k < 10; k++) {
          const p = { id: 500 + k, town: s.towns[0].id, x: gd.x, y: gd.y, state: 'hunt' };
          s.pirates.push(p);
          W.sinkPirate(s, p, gd);
        }
        W.sellGuard(s, gd.id);
        check(
          s.piratesSunk === 10 && !s.guards.length && C('hunter').test(s),
          'Pirate hunter counts the boats your coast guard sank, even after the ship that sank them is sold',
        );
      }
      {
        const s = W2.create(3);
        s.money = 1e9;
        s.challenges = {};
        for (const id of W2.REGION_GRID) if (id !== 'c') s.regions.owned.push(id);
        check(
          C('land').test(s) && !C('land').test(W2.create(3, { open: true })),
          'Landowner is met by owning all 25 regions, and never on the open sea',
        );
      }
      {
        const s = fresh();
        s.history = Array.from({ length: 120 }, (_, m) => ({
          m,
          money: 1,
          income: 0,
          profit: 0,
          moved: m % 12 === 5 ? 40 : 0,
        }));
        s.month = 118;
        check(!C('decade').test(s), 'Ten good years is not met in the tenth year');
        s.month = 119;
        check(C('decade').test(s), 'and is met as the 120th month ends, with a delivery in each year');
        s.history[41].moved = 0;
        check(!C('decade').test(s), 'but not with a year that delivered nothing');
        s.history[41] = { m: 41, money: 1, income: 900, profit: 0 };
        check(C('decade').test(s), 'a month recorded before deliveries were noted counts if it earned anything');
        const idle = W.create(3);
        for (let k = 0; k < W.TPD * W.DPM * 121; k++) {
          W.tick(idle);
          idle.events.length = 0;
        }
        check(
          idle.money > 0 && !idle.challenges.decade,
          'a company that never builds anything does not complete it in ten years',
        );
        s.money = -5;
        check(!C('decade').test(s), 'but not with the bank account overdrawn');
      }
      // a format-7 save: re-counted on the 20 milestones without paying the new ones again, pirate tally from its ships
      {
        const raw = check.fixture('wakeline-v7-0.4'),
          o = JSON.parse(raw);
        const s = W2.deserialize(raw);
        check(
          o.version === 7 &&
            o.milestone === 1 &&
            s.milestone === W.MILESTONES.filter(m => o.delivered >= m.at).length &&
            s.milestone === 3 &&
            s.money === o.money,
          `a format-7 company that had passed 1 of 12 milestones (${o.delivered} units) has passed 3 of the 20, with no new grants paid`,
        );
        check(
          s.version === W.SAVE_VERSION &&
            s.piratesSunk === 0 &&
            s.coast === 'ice' &&
            s.iceOpen.size === o.iceOpen.length,
          'and keeps its coast and icebreaker lanes',
        );
      }
    },
  );

  await check.section(
    'The endings: a shipping empire (a win that lets the game go on), retiring with a score, a hostile takeover after two years with rivals carrying three quarters of the trade, a shareholder revolt after five losing years in a row, and foreclosure, recorded like the others. Warnings come before each loss, one good month or year resets the count, the sandbox has none of them, and a scenario has only the losses.',
    async () => {
      // The endings: a shipping empire (a win that lets the game go on), retiring with a score, a hostile takeover after two
      // years with rivals carrying three quarters of the trade, a shareholder revolt after five losing years in a row, and
      // foreclosure, recorded like the others. Warnings come before each loss, one good month or year resets the count, the
      // sandbox has none of them, and a scenario has only the losses.
      const check = require('./lib/check.cjs');
      // sets a company's date: month, day and tick move together, as a save requires
      const atMonth = (s, m) => {
        s.month = m;
        s.day = m * 30;
        s.tick = m * 300;
      };
      const S = require('./lib/sim.cjs'),
        W = S.sized(100);
      const events = s => s.events.map(e => e.msg).join(' | ');
      const fresh = o => {
        const s = W.create(3, o);
        s.events.length = 0;
        return s;
      };

      // ---- the Shipping empire
      {
        const s = fresh();
        s.delivered = W.WIN_AT - 1;
        W.endingsMonthly(s);
        check(!s.won, 'short of 600,000 units there is no shipping empire');
        s.delivered = W.WIN_AT;
        s.loan = 50000;
        W.endingsMonthly(s);
        W.endingsMonthly(s);
        check(
          !s.won && s.events.filter(e => /Pay off the loan/.test(e.msg)).length === 1,
          'with a loan, the win waits for it to be paid off, and says so once',
        );
        s.loan = 0;
        atMonth(s, 12 * 12);
        W.endingsMonthly(s);
        check(
          s.won && s.won.month === 144 && !s.gameOver && /built a shipping empire/.test(events(s)),
          'paid off: the shipping empire is won and the game goes on',
        );
        const sc = W.scoreOf(s),
          bonus = sc.parts.find(p => /shipping empire/.test(p.label));
        check(
          bonus && bonus.pts === 2000 + 100 * (25 - 13) && sc.total === sc.parts.reduce((a, p) => a + p.pts, 0),
          'the score adds 2,000 for the shipping empire and 100 for each year under 25: ' + JSON.stringify(sc.parts),
        );
        check(W.retireCheck(s) === null, 'once the shipping empire is won the owner can retire, before year 25');
      }

      // ---- the score's parts
      {
        const s = fresh();
        s.money = 1234567;
        s.loan = 0;
        s.delivered = 45678;
        s.challenges = { fleet: 'x', fifty: 'y' };
        const v = W.companyValue(s),
          sc = W.scoreOf(s);
        check(
          sc.parts[0].pts === Math.floor(v / 1000) &&
            sc.parts[1].pts === 456 &&
            sc.parts[2].pts === 1250 &&
            sc.parts.length === 3,
          'a point per $1,000 of value, per 100 units, 250 a challenge and 1,000 a hard one',
        );
        s.money = -5e6;
        check(
          W.scoreOf(s).parts[0].pts === 0,
          'a company worth less than nothing scores nothing for its value, not less',
        );
      }
      // ---- the fleet's part: what the ships cost new, once they have sailed a year; a ship bought on the eve of retiring adds nothing
      {
        const s = fresh(),
          g = s.suggest;
        s.money = 5e6;
        const A = W.build(s, 'paxterm', g.ax, g.ay).term,
          B = W.build(s, 'paxterm', g.bx, g.by).term;
        W.build(s, 'depot', g.yx, g.yy);
        const r = W.createRoute(s, [A.id, B.id], g.ship).route;
        W.buyShip(s, r.id);
        W.buyShip(s, r.id);
        const fleetPart = st => W.scoreOf(st).parts.find(p => /^Fleet/.test(p.label));
        check(!fleetPart(s), 'ships bought this month add no fleet points yet');
        s.month += 12;
        const f = fleetPart(s),
          want = Math.floor((2 * W.SHIPS[g.ship].price) / 2000);
        check(
          f && f.pts === want && /2 ships/.test(f.label),
          `a year on, two ships count at what they cost new: ${f && f.pts} of ${want} points (${f && f.label})`,
        );
        check(
          W.scoreOf(s).total === W.scoreOf(s).parts.reduce((a, p) => a + p.pts, 0),
          'the total is the sum of the parts, fleet included',
        );
      }

      // ---- retiring
      {
        const s = fresh();
        check(
          /2050/.test(W.retireCheck(s)) && !W.retire(s).ok && !s.gameOver,
          'before year 25, and without a shipping empire, the owner cannot retire',
        );
        atMonth(s, W.RETIRE_FROM);
        const r = W.retire(s);
        check(
          r.ok &&
            s.gameOver &&
            s.ending.kind === 'retired' &&
            s.ending.score === r.score.total &&
            s.ending.month === W.RETIRE_FROM,
          'from January 2050 (year 25) the owner can retire, which ends the company with its score',
        );
        const m = s.month,
          d = s.day;
        for (let k = 0; k < W.TPD * 3; k++) W.tick(s);
        check(
          s.month === m && s.day === d && !W.retire(s).ok,
          'a retired company does not run on, and cannot retire twice',
        );
        const back = W.deserialize(W.serialize(s));
        check(
          back.gameOver && back.ending.kind === 'retired' && back.ending.score === r.score.total,
          'a retired company saves and loads as retired',
        );
        const sb = fresh({ sandbox: true });
        atMonth(sb, W.RETIRE_FROM);
        check(!W.retire(sb).ok && /sandbox/.test(W.retireCheck(sb)), 'the sandbox has no score to retire with');
        const sc = fresh({ scenario: 'ferry' });
        atMonth(sc, W.RETIRE_FROM);
        check(
          !W.retire(sc).ok && /scenario/.test(W.retireCheck(sc)),
          'a scenario ends with its own goal, not by retiring',
        );
      }

      // ---- a hostile takeover
      // two stand-in rivals: Northern Steam carries the trade, Gull Line is worth more
      const market = (s, mine, theirs) => {
        s.monthDeliveredMine = mine;
        s.rivals = [
          { id: -1, name: 'Northern Steam', lastDelivered: theirs, money: 5e6, routes: [] },
          { id: -2, name: 'Gull Line', lastDelivered: 1, money: 6e6, routes: [] },
        ];
        s.rivalShips = [{}];
      };
      {
        const s = fresh();
        market(s, 20, 80);
        atMonth(s, W.TAKEOVER.from - 1);
        W.endingsMonthly(s);
        check(!s.takeoverRun, 'before year 5 a weak share does not count toward a takeover');
        const warns = [];
        for (let k = 1; k <= 23; k++) {
          atMonth(s, s.month + 1);
          s.events.length = 0;
          W.endingsMonthly(s);
          if (s.events.some(e => e.t === 'warn')) warns.push(k);
        }
        check(
          s.takeoverRun === 23 && !s.gameOver && warns.join() === '12,18',
          'each month at 25% or less counts, with warnings at 12 and 18 months: ' + warns.join(),
        );
        // Northern Steam grows richer after the first warning: the buyer named then is still the one that buys
        s.rivals[0].money = 9e6;
        atMonth(s, s.month + 1);
        W.endingsMonthly(s);
        check(
          s.gameOver &&
            s.ending.kind === 'takeover' &&
            s.ending.name === 'Gull Line' &&
            /Gull Line has bought out/.test(events(s)),
          'at 24 months the rival named at the first warning buys the company out, though another has grown richer since',
        );
        s.rivals = [];
        s.rivalShips = []; // the stand-in rivals above are not whole enough to save
        const back = W.deserialize(W.serialize(s));
        check(
          back.ending.kind === 'takeover' && back.ending.name === 'Gull Line',
          'and the save remembers who bought it',
        );
      }
      {
        // the warnings name the same buyer
        const s = fresh();
        market(s, 20, 80);
        const named = [];
        for (let k = 1; k <= 18; k++) {
          atMonth(s, W.TAKEOVER.from - 1 + k);
          s.events.length = 0;
          if (k === 13) s.rivals[0].money = 9e6;
          W.endingsMonthly(s);
          for (const e of s.events)
            if (e.t === 'warn')
              named.push(/Gull Line/.test(e.msg) ? 'Gull' : /Northern Steam/.test(e.msg) ? 'Northern' : '?');
        }
        check(named.join() === 'Gull,Gull', 'both warnings name the same buyer: ' + named.join());
      }
      {
        // a buyer must be worth more than the company: with none, the count waits at 24 and the company stays
        const s = fresh();
        market(s, 20, 80);
        s.rivals.forEach(r => {
          r.money = 1000;
        });
        s.money = 4e6;
        atMonth(s, 80);
        s.takeoverRun = 23;
        W.endingsMonthly(s);
        check(
          !s.gameOver && s.takeoverRun === 24 && /none is yet worth enough/.test(events(s)),
          'with no rival worth more than the company, two years of lost trade end nothing yet: ' +
            events(s).slice(0, 90),
        );
        s.events.length = 0;
        atMonth(s, 81);
        W.endingsMonthly(s);
        check(!s.gameOver && !/none is yet worth/.test(events(s)), 'and it says so once');
        s.rivals[1].money = 9e6;
        atMonth(s, 82);
        W.endingsMonthly(s);
        check(s.gameOver && s.ending.name === 'Gull Line', 'the first rival worth more then buys it');
      }
      {
        // buying back the shares: once a game, from the first warning, for a fifth of the company's value in cash
        const s = fresh();
        market(s, 20, 80);
        atMonth(s, 70);
        s.takeoverRun = 5;
        check(
          !W.fendOff(s).ok && /Nobody is trying/.test(W.fendCheck(s)),
          'before the first warning there is nothing to fend off',
        );
        s.takeoverRun = 14;
        const cost = W.fendCost(s);
        s.money = cost - 1;
        check(
          !W.fendOff(s).ok && /costs/.test(W.fendCheck(s)),
          'without the cash it cannot be done: ' + W.fendCheck(s),
        );
        s.money = cost + 5000;
        const m0 = s.money,
          r = W.fendOff(s);
        check(
          r.ok && s.money === m0 - cost && s.takeoverRun === 0 && s.fended === 70 && cost >= 50000,
          `with ${cost.toLocaleString()} in cash, buying back the shares ends the takeover and starts the count again`,
        );
        s.takeoverRun = 14;
        s.money = 1e7;
        check(!W.fendOff(s).ok && /already/.test(W.fendCheck(s)), 'and it can be done only once');
        s.rivals = [];
        s.rivalShips = [];
        check(W.deserialize(W.serialize(s)).fended === 70, 'a save remembers that it was done');
      }
      {
        const s = fresh();
        market(s, 20, 80);
        atMonth(s, 60);
        s.takeoverRun = 20;
        market(s, 26, 74);
        W.endingsMonthly(s);
        check(s.takeoverRun === 0, 'a month above 25% starts the count again');
        s.takeoverRun = 20;
        s.monthDeliveredMine = 0;
        s.rivals.forEach(r => {
          r.lastDelivered = 0;
        });
        W.endingsMonthly(s);
        check(s.takeoverRun === 20, 'a month with no cargo moved at all neither counts nor resets');
        market(s, 1, 99);
        s.rivalShips = [];
        W.endingsMonthly(s);
        check(s.takeoverRun === 0, 'with no rival ships running there is no takeover count');
      }

      // ---- a shareholder revolt
      const year = (s, endMonth, profit) => {
        atMonth(s, endMonth);
        s.history = [];
        for (let m = endMonth - 11; m <= endMonth; m++) s.history.push({ m, money: 0, income: 0, profit: profit / 12 });
      };
      {
        const s = fresh();
        year(s, 35, -60000);
        W.endingsMonthly(s);
        check(!s.lossYears, 'a losing third year (the gentle start and its ramp) does not count');
        const warns = [];
        for (let k = 0; k < 4; k++) {
          s.events.length = 0;
          s.money -= 24000;
          year(s, 47 + 12 * k, -24000);
          W.endingsMonthly(s);
          if (s.events.some(e => e.t === 'warn')) warns.push(s.lossYears);
        }
        check(
          s.lossYears === 4 && !s.gameOver && warns.join() === '3,4',
          'losing years from year 4 count, with warnings after the third and fourth: ' + warns.join(),
        );
        year(s, 46 + 12 * 4, -24000);
        W.endingsMonthly(s);
        check(s.lossYears === 4, 'only the end of a calendar year is counted');
        s.money -= 24000;
        year(s, 47 + 12 * 4, -24000);
        W.endingsMonthly(s);
        check(
          s.gameOver && s.ending.kind === 'revolt' && /voted you out/.test(events(s)),
          'the fifth losing year in a row, each leaving the company worth less, ends with the shareholders voting you out',
        );
      }
      {
        // a losing year that leaves the company worth more (building up the fleet) does not count
        const s = fresh();
        year(s, 47, -1);
        W.endingsMonthly(s);
        s.lossYears = 4;
        s.events.length = 0;
        s.money += 500000;
        year(s, 59, -30000);
        W.endingsMonthly(s);
        check(
          !s.gameOver && s.lossYears === 0 && /worth more than a year ago/.test(events(s)),
          'a losing year that leaves the company worth more starts the count again, and says why',
        );
        s.lossYears = 4;
        s.money -= 900000;
        year(s, 71, -30000);
        W.endingsMonthly(s);
        check(s.gameOver && s.ending.kind === 'revolt', 'a losing year with the value down counts');
      }
      {
        // a save from before this rule, with no value from a year ago: the loss alone counts, as it did
        const s = fresh();
        s.lossYears = 4;
        delete s.yearValue;
        year(s, 83, -30000);
        W.endingsMonthly(s);
        check(
          s.gameOver && s.ending.kind === 'revolt',
          'with no figure from a year ago (an older save) a losing year counts as before',
        );
      }
      {
        const s = fresh();
        s.lossYears = 4;
        year(s, 95, 1200);
        W.endingsMonthly(s);
        check(s.lossYears === 0 && !s.gameOver, 'a year in profit starts the count again');
      }

      // ---- the sandbox, scenarios and foreclosure
      {
        const sb = fresh({ sandbox: true });
        market(sb, 1, 99);
        atMonth(sb, 200);
        sb.takeoverRun = 23;
        sb.lossYears = 4;
        year(sb, 203, -1e6);
        sb.delivered = 1e6;
        W.endingsMonthly(sb);
        check(!sb.gameOver && !sb.won, 'the sandbox has no endings');
        const sc = fresh({ scenario: 'leader' });
        market(sc, 1, 99);
        atMonth(sc, 70);
        sc.takeoverRun = 23;
        sc.delivered = 1e6;
        sc.loan = 0;
        W.endingsMonthly(sc);
        check(
          sc.gameOver && sc.ending.kind === 'takeover' && !sc.won,
          'a scenario can be lost to a takeover, but has no shipping empire',
        );
        const b = fresh();
        atMonth(b, 40);
        b.money = -1000;
        b.loan = W.LOAN_MAX;
        b.negMonths = 2;
        for (let k = 0; k < W.TPD * W.DPM; k++) W.tick(b);
        check(b.gameOver && b.ending && b.ending.kind === 'bank', 'foreclosure is recorded as an ending too');
        // cash below zero is charged like the loan, once the gentle start is over
        const red = fresh();
        atMonth(red, 40);
        red.money = -100000;
        red.loan = 50000;
        const young = fresh();
        young.money = -100000;
        check(
          W.interestDue(red) === 750 && W.interestDue(young) === 0,
          'a company $100,000 in the red with a $50,000 loan is charged interest on both ($750 a month), and nothing in the gentle start',
        );
        // the bank counts what it would still lend, not whether the loan has been taken out
        const debt = (money, loan) => {
          const v = fresh();
          atMonth(v, 40);
          v.money = money;
          v.loan = loan;
          for (let m = 0; m < 3 && !v.gameOver; m++) {
            for (let k = 0; k < W.TPD * W.DPM; k++) W.tick(v);
          }
          return v;
        };
        const never = debt(-400000, 0),
          part = debt(-60000, 275000),
          covered = debt(-100000, 100000);
        check(
          never.gameOver && never.ending.kind === 'bank' && never.month === 43,
          `a company that never borrowed is foreclosed after three months $400,000 in the red (month ${never.month})`,
        );
        check(
          part.gameOver && part.ending.kind === 'bank',
          'and so is one $60,000 in the red with $25,000 left to borrow',
        );
        check(
          !covered.gameOver && covered.negMonths === 0,
          'but not while the bank would still lend enough to cover the debt',
        );
        const old = fresh();
        old.gameOver = true;
        delete old.ending;
        check(
          W.deserialize(W.serialize(old)).ending.kind === 'bank',
          'a save the bank took before endings were recorded loads as foreclosed',
        );
      }

      // ---- damaged records
      {
        const s = fresh();
        s.ending = { kind: 'champion', month: 3 };
        s.gameOver = true;
        let threw = '';
        try {
          W.deserialize(W.serialize(s));
        } catch (e) {
          threw = e.message;
        }
        check(/ended/.test(threw), 'an ending of an unknown kind is refused as damaged: ' + threw);
        const t = fresh();
        t.takeoverRun = -2;
        threw = '';
        try {
          W.deserialize(W.serialize(t));
        } catch (e) {
          threw = e.message;
        }
        check(/takeoverRun/.test(threw), 'a negative takeover count is refused');
      }
    },
  );

  await check.section(
    'Scenarios decided by playing them, with nothing granted: a ferry company, an oil boom and a market leader won, an oil boom lost on its deadline',
    async () => {
      const W = require('./lib/sim.cjs').sized(220);
      // the suggested passenger route, and more ships on it while there is money: no counters, cash or dates are set
      function play(id, ships) {
        const s = W.create(W.SCENARIOS[id].seed, { scenario: id }),
          g = s.suggest;
        const A = W.build(s, 'paxterm', g.ax, g.ay).term,
          B = W.build(s, 'paxterm', g.bx, g.by).term;
        W.build(s, 'depot', g.yx, g.yy);
        const r = W.createRoute(s, [A.id, B.id], g.ship).route;
        W.buyShip(s, r.id);
        for (let m = 0; m < 120 && !s.scenario.done && !s.scenario.failed; m++) {
          if (s.ships.length < ships && s.money > 80000) W.buyShip(s, r.id);
          for (let k = 0; k < W.TPD * W.DPM; k++) W.tick(s);
          s.events.length = 0;
        }
        return s;
      }
      const ferry = play('ferry', 2);
      check(
        ferry.scenario.done && !ferry.scenario.failed && ferry.month <= 60 && ferry.cargoTotals.pax >= 15000,
        `Ferry company won by carrying passengers: ${ferry.cargoTotals.pax.toLocaleString()} by month ${ferry.month} of 60`,
      );
      const oil = play('oil', 3),
        oilFuel = (oil.cargoTotals.oil || 0) + (oil.cargoTotals.fuel || 0);
      check(
        oil.scenario.failed && !oil.scenario.done && oil.month === 24 && oilFuel < 20000,
        `Oil boom lost on its deadline when no oil or fuel moved (month ${oil.month}, ${oilFuel} units), however many passengers were carried (${(oil.cargoTotals.pax || 0).toLocaleString()})`,
      );
      const lead = play('leader', 4);
      check(
        lead.scenario.done && lead.scenario.streak >= 12 && lead.month <= 48,
        `Market leader won with 12 months running at 60% of the market or more, by month ${lead.month} of 48`,
      );
      // the oil boom won: feeder ships from the rigs to one terminal by the refinery, bought as the money allows
      function boom(rigs, ships) {
        const s = W.create(W.SCENARIOS.oil.seed, { scenario: 'oil' }),
          ref = s.inds.find(o => o.type === 'refinery' && W.owns(s, o.x, o.y)),
          R = W.BUILD.cargoterm.radius;
        const from = s.inds
            .filter(o => o.type === 'oilrig' && W.owns(s, o.x, o.y))
            .slice(0, rigs)
            .map(o => W.termById(s, o.term)),
          near = (x, y, r, type, ok) => {
            let best = null;
            for (let Y = y - r; Y <= y + r; Y++)
              for (let X = x - r; X <= x + r; X++) {
                if (W.placeCheck(s, type, X, Y)) continue;
                const b = W.berthFor(s, X, Y);
                if (s.depth[b] < 2) continue;
                const n = ok(b);
                if (n && (!best || n < best.n)) best = { X, Y, n };
              }
            return best && W.build(s, type, best.X, best.Y).term;
          };
        const len = (a, b) => {
          const p = W.findPath(s, a, b, 2);
          return p && p.length;
        };
        const dock = near(ref.x, ref.y, R, 'cargoterm', b => len(from[0].berth, b));
        near(dock.x, dock.y, 6, 'depot', b => len(b, dock.berth));
        const routes = from.map(t => W.createRoute(s, [t.id, dock.id], 'coaster').route);
        while (!s.scenario.done && !s.scenario.failed) {
          for (let k = 0; k < 2; k++)
            if (s.ships.length < ships && s.money > 40000) W.buyShip(s, routes[s.ships.length % routes.length].id);
          for (let k = 0; k < W.TPD * W.DPM; k++) W.tick(s);
          s.events.length = 0;
        }
        return s;
      }
      const won = boom(2, 4),
        short = boom(1, 4);
      check(
        won.scenario.done && won.month <= 24 && won.maxLoan === 0,
        `Oil boom won with two rigs, four feeder ships and no loan, in month ${won.month} of 24`,
      );
      check(
        short.scenario.failed,
        `and lost with one rig (${Math.round(short.cargoTotals.oil || 0).toLocaleString()} of 20,000 units), so the deadline asks for a plan`,
      );
    },
  );
})();
