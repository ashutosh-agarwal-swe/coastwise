// The world: map generation and sizes, the kinds of coast, coastal change, content and the version stamp.
// A section that throws is reported as a failure and the next one still runs.
const check = require('./lib/check.cjs');

(async () => {
  await check.section(
    'The version shown in the game (ui.js) must match package.json, so bug reports name the right release.',
    async () => {
      // The version shown in the game (ui.js) must match package.json, so bug reports name the right release.
      const check = require('./lib/check.cjs');
      const fs = require('fs'),
        path = require('path');
      const pkg = require('../package.json');
      const ui = fs.readFileSync(path.join(__dirname, '..', 'ui.js'), 'utf8');
      const m = ui.match(/const VERSION = '([^']+)'/);
      check(
        m && m[1] === pkg.version,
        'ui.js VERSION (' + (m && m[1]) + ') matches package.json (' + pkg.version + ')',
      );
    },
  );

  await check.section('World generation: towns, industries and water on six seeds, and its layers', async () => {
    const check = require('./lib/check.cjs');
    const Sim = require('./lib/sim.cjs');
    for (const seed of [1, 2, 3, 777, 4242, 31337]) {
      const s = Sim.create(seed);
      check(
        s.towns.length >= 5 && s.inds.some(o => o.type === 'steelmill'),
        'seed ' + seed + ' has towns and a full set of industries',
      );
      const cls = [0, 0, 0, 0],
        kinds = [0, 0, 0, 0];
      for (let i = 0; i < 1e4; i++) {
        cls[Sim.depthClass(s.depth[i])]++;
        kinds[s.kind[i]]++;
      }
      const comps = [1, 2, 3].map(d => new Set(Array.from(s.comp[d]).filter(v => v >= 0)).size);
      console.log(
        seed,
        'land/shallow/open/deep %',
        cls.map(v => (v / 100).toFixed(0)).join('/'),
        'river tiles',
        kinds[2],
        'lake tiles',
        kinds[3],
        'towns',
        s.towns.length,
        'inds',
        s.inds.map(o => o.type[0]).join(''),
        'water bodies by draft',
        comps.join('/'),
      );
    }
  });

  await check.section(
    'Map guarantees: every seed gives a passenger route and a cargo route that the first steps lead to, both expected to pay once the start-up discounts end, plus deep-water sites near a town and by the refinery. The guided routes are then played for real and must make the company money.',
    async () => {
      // Map guarantees: every seed gives a passenger route and a cargo route that the first steps lead to, both
      // expected to pay once the start-up discounts end, plus deep-water sites near a town and by the refinery.
      // The guided routes are then played for real and must make the company money.
      const check = require('./lib/check.cjs');
      const Sim = require('./lib/sim.cjs');
      let retried = 0,
        worst = 0,
        fails = 0;
      const t0 = Date.now();
      for (let seed = 1; seed <= 40; seed++) {
        const a = Date.now(),
          s = Sim.create(seed * 977),
          ms = Date.now() - a;
        worst = Math.max(worst, ms);
        const g = Sim.mapGuarantees(s);
        if (s.mapAttempt) retried++;
        if (!g.ok) {
          fails++;
          console.log('  seed', seed * 977, 'route', !!g.route, 'cargo', !!g.cargo, 'deep', !!g.deep, 'oil', !!g.oil);
        }
        // the guaranteed first route really works: build it and run a year
        if (seed <= 6 && g.ok) {
          s.money = 1e6;
          const A = Sim.build(s, 'paxterm', g.route.a.x, g.route.a.y),
            B = Sim.build(s, 'paxterm', g.route.b.x, g.route.b.y);
          let yard = null;
          for (let dy = -6; dy <= 6 && !yard; dy++)
            for (let dx = -6; dx <= 6 && !yard; dx++) {
              const x = g.route.a.x + dx,
                y = g.route.a.y + dy;
              if (!Sim.placeCheck(s, 'depot', x, y) && Sim.findPath(s, Sim.berthFor(s, x, y), A.term.berth, 2))
                yard = Sim.build(s, 'depot', x, y);
            }
          const r = A.ok && B.ok && yard && Sim.createRoute(s, [A.term.id, B.term.id], 'coastferry');
          if (r && r.ok) {
            Sim.buyShip(s, r.route.id);
            for (let k = 0; k < Sim.TPD * Sim.DPM * 12; k++) Sim.tick(s);
          }
          check(
            r && r.ok && s.delivered > 0,
            'seed ' + seed * 977 + ': the guaranteed first route opens and delivers (' + s.delivered + ' in a year)',
          );
        }
      }
      check(fails === 0, 'all 40 seeds meet every map guarantee (' + retried + ' needed a regenerated map)');

      // follow the first steps exactly: the marked sites, the named ships; the company must make money
      const month = s => {
        for (let k = 0; k < Sim.TPD * Sim.DPM; k++) Sim.tick(s);
      };
      const avgs = [];
      for (let seed = 1; seed <= 10; seed++) {
        const s = Sim.create(seed),
          g = s.suggest,
          c = g.cargo;
        const marks = [
          [g.ax, g.ay],
          [g.bx, g.by],
          [g.yx, g.yy],
          [c.ax, c.ay],
          [c.bx, c.by],
        ].map(p => p.join(','));
        check(
          new Set(marks).size === marks.length && g.yx != null,
          'seed ' + seed + ': the marked sites for both routes and the shipyard are all different',
        );
        const A = Sim.build(s, 'paxterm', g.ax, g.ay),
          B = Sim.build(s, 'paxterm', g.bx, g.by),
          Y = Sim.build(s, 'depot', g.yx, g.yy);
        const r = Sim.createRoute(s, [A.term.id, B.term.id], g.ship),
          b = r.ok && Sim.buyShip(s, r.route.id);
        check(
          A.ok && B.ok && Y.ok && r.ok && b.ok,
          'seed ' + seed + ': the guided ' + Sim.SHIPS[g.ship].name.toLowerCase() + ' route opens on the marked sites',
        );
        month(s);
        month(s);
        const X = Sim.build(s, 'cargoterm', c.ax, c.ay),
          Z = Sim.build(s, 'cargoterm', c.bx, c.by);
        if (c.yx != null) Sim.build(s, 'depot', c.yx, c.yy);
        const cr = Sim.createRoute(s, [X.term.id, Z.term.id], c.ship),
          cb = cr.ok && Sim.buyShip(s, cr.route.id);
        check(
          X.ok && Z.ok && cr.ok && cb.ok,
          'seed ' + seed + ': the guided ' + Sim.SHIPS[c.ship].name.toLowerCase() + ' route opens on the marked sites',
        );
        let sum = 0;
        for (let m = 2; m < 12; m++) {
          month(s);
          if (m >= 3) sum += s.last.profit;
        }
        avgs.push(Math.round(sum / 9));
        check(
          r.route.yearProfit > 0 && cr.route.yearProfit > 0,
          'seed ' +
            seed +
            ': both guided routes made money over the year (' +
            Math.round(r.route.yearProfit) +
            ' and ' +
            Math.round(cr.route.yearProfit) +
            ')',
        );
      }
      check(
        avgs.every(v => v > 0),
        'following the first steps, the company makes money each month on average from month 4 (' +
          avgs.join(', ') +
          ')',
      );
      check(worst < 2000, 'the slowest new map took ' + worst + ' ms');
      const s1 = Sim.create(4242),
        s2 = Sim.create(4242);
      check(
        JSON.stringify(s1.towns) === JSON.stringify(s2.towns) && s1.seed === 4242,
        'the same seed gives the same map',
      );
      console.log('  40 maps in', Date.now() - t0, 'ms');
    },
  );

  await check.section(
    'Coasts: a new sea is drawn as one of six kinds of coast. The mixed coast is the original map, term for term; fjords cut deep inlets into steep land, an archipelago scatters islands over shallow sounds, a river delta splits a great river into channels behind mud flats, a reef coast puts a broken barrier reef offshore, and northern ice freezes rivers, lakes and shallow water from the first December to March (the winter a company starts in stays open).',
    async () => {
      // Coasts: a new sea is drawn as one of six kinds of coast. The mixed coast is the original map, term for term;
      // fjords cut deep inlets into steep land, an archipelago scatters islands over shallow sounds, a river delta
      // splits a great river into channels behind mud flats, a reef coast puts a broken barrier reef offshore, and
      // northern ice freezes rivers, lakes and shallow water from the first December to March (the winter a company starts in stays open).
      const check = require('./lib/check.cjs');
      // sets a company's date: month, day and tick move together, as a save requires
      const atMonth = (s, m) => {
        s.month = m;
        s.day = m * 30;
        s.tick = m * 300;
      };
      const S = require('./lib/sim.cjs'),
        W1 = S.sized(100),
        W = S.sized(220);
      const ticks = (Wx, s, n) => {
        for (let k = 0; k < n; k++) Wx.tick(s);
      };
      const month = (Wx, s) => ticks(Wx, s, Wx.TPD * Wx.DPM);
      const seeds = [1, 2, 3, 4, 5, 6];
      const make = (c, seed) => W1.create(seed, { coast: c });

      // ---- the mixed coast is the map every earlier game had
      {
        // terrain checksums from the build before coasts existed, seeds 1 to 6 on the 100 × 100 map
        const before = [-1776016134, 1185038659, -764875602, -21485421, -557258304, -26670079];
        const h = s => {
          let x = 0;
          for (let i = 0; i < s.hc.length; i++) x = (x * 31 + Math.round(s.hc[i] * 1000)) | 0;
          return x;
        };
        const got = seeds.map(seed => h(W1.create(seed)));
        check(
          got.every((v, k) => v === before[k]),
          'the mixed coast draws exactly the maps of earlier versions',
        );
        check(
          seeds.every(seed => h(make('classic', seed)) === got[seed - 1] && W1.create(seed).coast === 'classic'),
          'a new sea with no coast named is the mixed coast',
        );
      }

      // ---- every coast gives a good first route, keeps its kind through a save, and grows its own outer rings
      {
        for (const c of S.COAST_IDS) {
          const maps = seeds.map(seed => make(c, seed));
          const good = maps.filter(s => s.suggest && s.suggest.cargo).length;
          check(
            good === maps.length,
            `${S.COASTS[c].name}: ${good} of ${maps.length} maps have a first ferry route and a first cargo route`,
          );
          const back = W1.deserialize(W1.serialize(maps[0]));
          check(
            back.coast === c && back.reef.every((v, i) => v === maps[0].reef[i]),
            `${S.COASTS[c].name}: the coast and its reefs survive a save`,
          );
        }
        const big = W.create(4, { coast: 'reef' }),
          core = (x, y) => x >= 60 && y >= 60 && x < 160 && y < 160;
        let outer = 0;
        for (let i = 0; i < big.reef.length; i++) if (big.reef[i] && !core(i % 220, (i / 220) | 0)) outer++;
        check(
          big.coast === 'reef' && big.N === 220 && outer > 200,
          `the outer regions of a reef coast have their own reef (${outer} tiles)`,
        );
        const t0 = Date.now(),
          open = W.create(2, { coast: 'fjords', open: true }),
          took = Date.now() - t0;
        check(
          open.coast === 'fjords' && !open.regions && open.suggest && took < 15000,
          `an open 220 × 220 sea of fjords is ready in ${took} ms`,
        );
      }

      // ---- each coast has its own shape
      {
        const N = 100,
          at = (s, x, y) => (x >= 0 && y >= 0 && x < N && y < N ? s.depth[y * N + x] : -1);
        const sum = (c, f) => seeds.reduce((a, seed) => a + f(make(c, seed)), 0) / seeds.length;
        // deep, narrow water: three or more deep with land two tiles away on both sides
        const narrowDeep = s => {
          let n = 0;
          for (let y = 0; y < N; y++)
            for (let x = 0; x < N; x++)
              if (
                at(s, x, y) >= 3 &&
                ((at(s, x - 2, y) < 0.2 && at(s, x + 2, y) < 0.2) || (at(s, x, y - 2) < 0.2 && at(s, x, y + 2) < 0.2))
              )
                n++;
          return n;
        };
        // islands: dry land cut off from the map's west edge
        const islands = s => {
          const seen = new Uint8Array(N * N);
          let n = 0;
          for (let i = 0; i < N * N; i++) {
            if (seen[i] || s.depth[i] > 0.2) continue;
            const q = [i];
            seen[i] = 1;
            let size = 0,
              west = false;
            while (q.length) {
              const v = q.pop(),
                x = v % N,
                y = (v / N) | 0;
              size++;
              if (x === 0) west = true;
              for (const [dx, dy] of [
                [1, 0],
                [-1, 0],
                [0, 1],
                [0, -1],
              ]) {
                const X = x + dx,
                  Y = y + dy,
                  j = Y * N + X;
                if (X >= 0 && Y >= 0 && X < N && Y < N && !seen[j] && s.depth[j] <= 0.2) {
                  seen[j] = 1;
                  q.push(j);
                }
              }
            }
            if (!west && size >= 4) n++;
          }
          return n;
        };
        const flats = s => {
          let n = 0;
          for (let i = 0; i < N * N; i++) if (s.kind[i] === 1 && s.depth[i] >= 0.25 && s.depth[i] < 0.6) n++;
          return n;
        };
        const channels = s => {
          let n = 0;
          for (let i = 0; i < N * N; i++) if (s.kind[i] === 2 && s.depth[i] >= 2.2) n++;
          return n;
        };
        const shallowSea = s => {
          let n = 0,
            w = 0;
          for (let i = 0; i < N * N; i++)
            if (s.kind[i] === 1 && s.depth[i] > 0.2) {
              w++;
              if (s.depth[i] < 5) n++;
            }
          return n / w;
        };
        const fj = [sum('fjords', narrowDeep), sum('classic', narrowDeep)];
        check(
          fj[0] > fj[1] * 3 && fj[0] > 60,
          `fjords cut deep, narrow inlets (${fj[0].toFixed(0)} narrow deep tiles a map; the mixed coast ${fj[1].toFixed(0)})`,
        );
        const is = [sum('archipelago', islands), sum('classic', islands)];
        check(
          is[0] > is[1] * 2 && is[0] >= 8,
          `an archipelago is full of islands (${is[0].toFixed(1)} a map; the mixed coast ${is[1].toFixed(1)})`,
        );
        const sh = [sum('archipelago', shallowSea), sum('classic', shallowSea)];
        check(
          sh[0] > 0.8 && sh[0] > sh[1] + 0.25,
          `its sounds are shallow: ${(sh[0] * 100).toFixed(0)}% of its sea is under 5 deep (the mixed coast ${(sh[1] * 100).toFixed(0)}%)`,
        );
        const fl = [sum('delta', flats), sum('classic', flats)],
          ch = [sum('delta', channels), sum('classic', channels)];
        check(
          fl[0] > fl[1] * 2 && fl[0] > 400,
          `a river delta has wide mud flats (${fl[0].toFixed(0)} tidal tiles a map; the mixed coast ${fl[1].toFixed(0)})`,
        );
        check(
          ch[0] > ch[1] + 60,
          `and a great river with channels deep enough for coastal ships (${ch[0].toFixed(0)} tiles; the mixed coast ${ch[1].toFixed(0)})`,
        );
      }

      // ---- a reef stops every ship; its passes let them through, and dredging cuts a new one
      {
        let blocked = true,
          reefs = 0,
          joined = 0,
          lagoons = 0;
        for (const seed of seeds) {
          const s = make('reef', seed);
          for (let i = 0; i < s.reef.length; i++)
            if (s.reef[i]) {
              reefs++;
              if ([1, 2, 3].some(d => W1.wetMax(s, i, d))) blocked = false;
            }
          // the lagoon behind the reef is joined to the open sea for small craft
          const main = W1.idx(99, 50),
            comp = s.comp[1];
          for (let i = 0; i < s.reef.length; i++)
            if (s.reef[i])
              for (const d of [-1, 1, -100, 100]) {
                const j = i + d;
                if (j >= 0 && j < 10000 && !s.reef[j] && s.depth[j] >= 0.6 && s.depth[j] <= 1.8) {
                  lagoons++;
                  if (comp[j] === comp[main]) joined++;
                }
              }
        }
        check(
          reefs > 600 && blocked,
          `no ship crosses a reef at any tide (${reefs} reef tiles over ${seeds.length} maps)`,
        );
        check(
          lagoons > 0 && joined / lagoons > 0.9,
          `the lagoons behind the reefs reach the open sea through passes (${joined} of ${lagoons} lagoon edges)`,
        );
        const s = make('reef', 3);
        s.money = 1e7;
        const i = s.reef.findIndex(
          (v, k) => v && S.sized(100).owns(s, k % 100, (k / 100) | 0) && !W1.buildingBeside(s, k % 100, (k / 100) | 0),
        );
        const r = W1.dredge(s, [[i % 100, (i / 100) | 0]], 2);
        check(
          r.ok && !s.reef[i] && W1.wetMax(s, i, 2),
          'dredging a reef tile clears the coral and lets coastal ships through',
        );
      }

      // ---- northern ice
      {
        check(
          !S.iceSeason({ coast: 'ice', month: 0 }) && !S.iceSeason({ coast: 'ice', month: 2 }),
          'the first winter is open water: a new company has a year to settle in',
        );
        check(
          S.iceSeason({ coast: 'ice', month: 11 }) &&
            S.iceSeason({ coast: 'ice', month: 14 }) &&
            !S.iceSeason({ coast: 'ice', month: 15 }) &&
            !S.iceSeason({ coast: 'classic', month: 13 }),
          'from the first December the ice lasts to the end of March, on the ice coast only',
        );
        // seed 2's first ferry route ends at a terminal on water that freezes
        const s = W1.create(2, { coast: 'ice' });
        s.money = 1e7;
        const g = s.suggest,
          a = W1.build(s, 'paxterm', g.ax, g.ay).term,
          b = W1.build(s, 'paxterm', g.bx, g.by).term;
        W1.build(s, 'depot', g.yx, g.yy);
        const r = W1.createRoute(s, [a.id, b.id], g.ship).route;
        W1.buyShip(s, r.id);
        W1.buyShip(s, r.id);
        atMonth(s, 9);
        month(W1, s);
        const warned = s.events.some(e => /ice comes in December/.test(e.msg));
        check(warned && !s.ice.some(v => v), 'a month before, the company is warned; the water is still open');
        s.events.length = 0;
        month(W1, s);
        const frozen = s.ice.reduce((n, v) => n + v, 0),
          river = s.ice.findIndex((v, i) => v && s.kind[i] === 2);
        check(
          frozen > 300 && river >= 0 && s.ice[b.berth] && s.events.some(e => /ice is in/.test(e.msg)),
          `in December the rivers, lakes and shallows freeze (${frozen} tiles, ${b.name}'s berth among them)`,
        );
        let deepOpen = true;
        for (let i = 0; i < s.ice.length; i++)
          if (s.ice[i] && s.depth[i] >= W1.NEED[2] && s.kind[i] === 1) deepOpen = false;
        check(
          deepOpen && !W1.wetNow(s, river, 1),
          'frozen water stops every ship; water deep enough for coastal ships stays open',
        );
        ticks(W1, s, W1.TPD * 10);
        const held = s.ships.filter(sh => sh.hold === 'ice'),
          where = held.map(sh => [sh.x, sh.y]);
        ticks(W1, s, W1.TPD * 6);
        const still = held.every(
          (sh, k) => sh.hold === 'ice' && Math.hypot(sh.x - where[k][0], sh.y - where[k][1]) < 0.01,
        );
        check(
          held.length >= 1 && still,
          `ships caught by the ice stay put until the thaw (${held.length} of ${s.ships.length} frozen in)`,
        );
        const back = W1.deserialize(W1.serialize(s));
        check(
          back.ice && back.ice.reduce((n, v) => n + v, 0) === frozen && !('ice' in JSON.parse(W1.serialize(s))),
          'the ice is worked out again on loading, not stored in the save',
        );
        atMonth(s, 14);
        s.events.length = 0;
        month(W1, s);
        check(!s.ice.some(v => v) && s.events.some(e => /broken up/.test(e.msg)), 'in April the ice breaks up');
        ticks(W1, s, W1.TPD * 2);
        check(
          held.every((sh, k) => sh.hold !== 'ice' && Math.hypot(sh.x - where[k][0], sh.y - where[k][1]) > 0.3),
          'and the ships sail on',
        );
        const plain = W1.create(1);
        atMonth(plain, 10);
        month(W1, plain);
        month(W1, plain);
        check(!plain.ice, 'other coasts never freeze');
      }

      // ---- a save from before coasts opens as the mixed coast
      {
        const s = W1.create(3),
          o = JSON.parse(W1.serialize(s));
        delete o.coast;
        delete o.reef;
        o.version = 6;
        const back = W1.deserialize(o);
        check(
          back.coast === 'classic' &&
            back.reef.length === 10000 &&
            !back.reef.some(v => v) &&
            back.version === W1.SAVE_VERSION,
          'a format-6 save opens as the mixed coast with no reefs',
        );
        const big = W.deserialize(o);
        check(
          big.N === 220 && big.coast === 'classic' && big.reef.length === 220 * 220,
          'and grows into the 220 × 220 world',
        );
        // a real company saved by version 0.4 on its 160 × 160 world, with a tender on patrol
        const raw = check.fixture('wakeline-v6-0.4'),
          o6 = JSON.parse(raw);
        const v6 = W.deserialize(raw),
          off = 30;
        check(
          v6.N === 220 &&
            v6.regions.owned.join() === 'c' &&
            v6.guards.length === 1 &&
            v6.ships.length === o6.ships.length,
          'a 160 × 160 company from version 0.4 opens in the 220 × 220 world with its regions, ships and tender',
        );
        check(
          v6.towns.every(t => {
            const u = o6.towns.find(x => x.id === t.id);
            return !u || (t.x === u.x + off && t.y === u.y + off);
          }) && v6.guards[0].x === o6.guards[0].x + off,
          "everything on it moves out by the new ring's width",
        );
      }

      // ---- ships for the new coasts: the ice-class barge, the hovercraft and the icebreaker
      {
        const plain = W1.create(3);
        plain.money = 1e7;
        plain.delivered = 5000;
        const g0 = plain.suggest,
          c0 = g0.cargo,
          t1 = W1.build(plain, 'cargoterm', c0.ax, c0.ay).term,
          t2 = W1.build(plain, 'cargoterm', c0.bx, c0.by).term;
        const r0 = W1.createRoute(plain, [t1.id, t2.id], 'icebarge'),
          b0 = W1.buyGuard(plain, 'icebreaker', { posts: [t1.id] });
        check(
          !r0.ok &&
            /ice coast/i.test(r0.msg || r0.error || JSON.stringify(r0)) &&
            !b0.ok &&
            !S.soldHere(plain, S.SHIPS.icebarge) &&
            S.soldHere(plain, S.SHIPS.hovercraft),
          'the ice-class barge and the icebreaker are sold only on the ice coast; the hovercraft everywhere',
        );

        // seed 6 on the ice coast: its first cargo route crosses frozen water and both its berths freeze, and so does its ferry route
        const world = extra => {
          const s = W1.create(6, { coast: 'ice' });
          s.money = 1e7;
          s.delivered = 3000;
          const g = s.suggest,
            c = g.cargo;
          W1.build(s, 'depot', g.yx, g.yy);
          if (c.yx != null) W1.build(s, 'depot', c.yx, c.yy);
          const ca = W1.build(s, 'cargoterm', c.ax, c.ay).term,
            cb = W1.build(s, 'cargoterm', c.bx, c.by).term;
          const pa = W1.build(s, 'paxterm', g.ax, g.ay).term,
            pb = W1.build(s, 'paxterm', g.bx, g.by).term;
          if (extra) extra(s, { ca, cb, pa, pb });
          atMonth(s, 10);
          month(W1, s); // to the first freeze
          return { s, ca, cb, pa, pb };
        };
        const moves = (s, list, days) => {
          const at = list.map(sh => [sh.x, sh.y]);
          let held = 0;
          for (let k = 0; k < days * W1.TPD; k++) {
            W1.tick(s);
            for (const sh of list) if (sh.hold === 'ice') held++;
          }
          return { moved: list.map((sh, k) => Math.hypot(sh.x - at[k][0], sh.y - at[k][1])), held };
        };
        {
          const { s, ca, cb } = world((s, t) => {
            const rb = W1.createRoute(s, [t.ca.id, t.cb.id], 'barge').route,
              ri = W1.createRoute(s, [t.ca.id, t.cb.id], 'icebarge').route;
            W1.buyShip(s, rb.id);
            W1.buyShip(s, ri.id);
            s.testRoutes = [rb.id, ri.id];
          });
          check(s.ice[ca.berth] && s.ice[cb.berth], 'both ends of the test route are frozen in');
          const barge = s.ships.filter(sh => sh.type === 'barge'),
            ice = s.ships.filter(sh => sh.type === 'icebarge');
          for (let k = 0; k < W1.TPD * 30 && !barge.every(sh => sh.hold === 'ice'); k++) W1.tick(s); // until the barge reaches the ice
          const m = moves(s, barge, 6),
            mi = moves(s, ice, 6);
          check(
            m.moved.every(d => d < 0.01) && barge.every(sh => sh.hold === 'ice' || sh.state === 'dock'),
            'a river barge sits frozen in',
          );
          check(
            mi.moved.every(d => d > 1) && mi.held === 0,
            `an ice-class barge sails on through the ice (${mi.moved.map(d => d.toFixed(0)).join(', ')} tiles in six days)`,
          );
        }
        {
          const { s } = world((s, t) => {
            const r = W1.createRoute(s, [t.pa.id, t.pb.id], 'hovercraft').route;
            W1.buyShip(s, r.id);
            W1.buyShip(s, r.id);
          });
          ticks(W1, s, W1.TPD * 4);
          let held = 0;
          for (let k = 0; k < W1.TPD * 10; k++) {
            W1.tick(s);
            for (const sh of s.ships) if (sh.hold === 'ice' || sh.hold === 'tide') held++;
          }
          check(
            held === 0 && s.ships.every(sh => sh.type === 'hovercraft'),
            'a hovercraft never waits for the ice or the tide',
          );
        }
        {
          // the same passenger route frozen in, with and without an icebreaker posted between its ports
          const run = breaker => {
            const w = world((s, t) => {
              const r = W1.createRoute(s, [t.pa.id, t.pb.id], s.suggest.ship).route;
              W1.buyShip(s, r.id);
              W1.buyShip(s, r.id);
              if (breaker) {
                const b = W1.buyGuard(s, 'icebreaker', { posts: [t.pa.id, t.pb.id] });
                s.breakerOk = b.ok;
              }
            });
            const d0 = w.s.delivered;
            ticks(W1, w.s, W1.TPD * 60);
            return { ...w, carried: w.s.delivered - d0 };
          };
          const without = run(false),
            withB = run(true),
            s = withB.s;
          check(
            s.breakerOk && withB.carried > without.carried * 1.5 + 20,
            `an icebreaker posted between the two ports keeps the ferry running (${withB.carried} passengers in the first 60 days of ice; ${without.carried} without)`,
          );
          const lane = s.iceOpen ? s.iceOpen.size : 0,
            br = s.guards.find(x => x.type === 'icebreaker');
          check(lane > 20 && br && !s.pirates.length, `it leaves an open lane behind it (${lane} tiles)`);
          const back = W1.deserialize(W1.serialize(s));
          check(
            back.iceOpen.size === lane && [...back.iceOpen.keys()].every(i => !back.ice[i]),
            'the open lane survives a save',
          );
          W1.sellGuard(s, br.id);
          const frozenBefore = s.ice.reduce((n, v) => n + v, 0);
          ticks(W1, s, W1.TPD * (W1.ICE_LANE.days + 2));
          check(
            s.iceOpen.size === 0 && s.ice.reduce((n, v) => n + v, 0) > frozenBefore,
            `with no icebreaker the lane freezes over again within ${W1.ICE_LANE.days} days`,
          );
        }
      }

      // ---- ice and reef follow dredging and building up land at once; lanes move when a world grows
      {
        const s = W1.create(2, { coast: 'ice' });
        s.money = 1e8;
        atMonth(s, 11);
        W1.updateIce(s, true);
        const ok = i => {
          const x = i % 100,
            y = (i / 100) | 0;
          return W1.owns(s, x, y) && !W1.buildingBeside(s, x, y) && !s.occ[i] && !s.rapid[i];
        };
        const sea = s.ice.findIndex((v, i) => v && s.kind[i] === 1 && s.depth[i] > 0.5 && ok(i));
        const r = W1.dredge(s, [[sea % 100, (sea / 100) | 0]], 2);
        check(
          r.ok && !s.ice[sea] && s.dirty.ice,
          'dredging frozen shallows to open water clears the ice at once, not at the end of the month',
        );
        const river = s.ice.findIndex((v, i) => v && s.kind[i] === 2 && ok(i));
        const f = W1.fill(s, [[river % 100, (river / 100) | 0]]);
        check(
          f.ok && s.depth[river] <= 0.2 && !s.ice[river],
          'building up a frozen river to dry land leaves no ice on it',
        );
        const reefSea = W1.create(3, { coast: 'reef' });
        reefSea.money = 1e8;
        const k = reefSea.reef.findIndex(
          (v, i) =>
            v && W1.owns(reefSea, i % 100, (i / 100) | 0) && !W1.buildingBeside(reefSea, i % 100, (i / 100) | 0),
        );
        const f2 = W1.fill(reefSea, [[k % 100, (k / 100) | 0]]);
        check(f2.ok && reefSea.depth[k] <= 0.2 && !reefSea.reef[k], 'building up a reef to dry land clears the reef');
        // the icebreaker's lane changes only the small depth texture, not the ground texture
        s.dirty.tiles.clear();
        s.dirty.ice = false;
        const lane = s.ice.findIndex(v => v),
          n = S.sized(100).breakIce(s, (lane % 100) + 0.5, ((lane / 100) | 0) + 0.5);
        check(
          n > 0 && s.dirty.ice && s.dirty.tiles.size === 0,
          'breaking ice marks the ice layer for redrawing, not the 2640-pixel ground texture',
        );
        // a 160 × 160 ice-coast company saved in winter keeps its icebreaker lanes when it opens in the 220 × 220 world
        const W2 = S.sized(160),
          m = W2.create(5, { coast: 'ice' });
        atMonth(m, 11);
        W2.updateIce(m, true);
        const at = m.ice.findIndex(v => v);
        W2.breakIce(m, (at % 160) + 0.5, ((at / 160) | 0) + 0.5);
        const keys = [...m.iceOpen.keys()],
          big = W.deserialize(W2.serialize(m));
        const moved = keys.map(i => (((i / 160) | 0) + 30) * 220 + (i % 160) + 30);
        check(
          keys.length > 0 && big.iceOpen.size === keys.length && moved.every(i => big.iceOpen.has(i) && !big.ice[i]),
          `its open lanes move with the map when the world grows (${keys.length} tiles)`,
        );
      }

      // ---- a refused build-up puts back the reef, ice and icebreaker lanes it cleared on the way
      {
        // a fill that also touches the water beside a berth is refused for making the berth too shallow
        const refusedWith = (s, tiles, term) => {
          const bx = term.berth % 100,
            by = (term.berth / 100) | 0;
          for (const [dx, dy] of [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
            [1, 1],
            [-1, -1],
            [1, -1],
            [-1, 1],
          ]) {
            const x = bx + dx,
              y = by + dy;
            if (!W1.inMap(x, y) || W1.idx(x, y) === term.berth) continue;
            const r = W1.fill(s, [...tiles, [x, y]]);
            if (!r.ok && /shallow|cut off/.test(r.msg)) return r;
            if (r.ok) return null; // it went through: not a useful test spot
          }
          return null;
        };
        const s = W1.create(2, { coast: 'ice' });
        s.money = 1e8;
        atMonth(s, 11);
        W1.updateIce(s, true);
        const g = s.suggest,
          a = W1.build(s, 'paxterm', g.ax, g.ay).term;
        const owned = i =>
          W1.owns(s, i % 100, (i / 100) | 0) &&
          !W1.buildingBeside(s, i % 100, (i / 100) | 0) &&
          !s.occ[i] &&
          !s.rapid[i];
        const frozen = s.ice.findIndex(
          (v, i) => v && owned(i) && Math.hypot((i % 100) - a.x, ((i / 100) | 0) - a.y) > 6,
        );
        const lt = s.ice.findIndex(
          (v, i) =>
            v &&
            owned(i) &&
            i !== frozen &&
            Math.hypot((i % 100) - (frozen % 100), ((i / 100) | 0) - ((frozen / 100) | 0)) > 4 &&
            Math.hypot((i % 100) - a.x, ((i / 100) | 0) - a.y) > 6,
        );
        W1.breakIce(s, (lt % 100) + 0.5, ((lt / 100) | 0) + 0.5);
        const lanes = new Map(s.iceOpen),
          money = s.money;
        const r = refusedWith(
          s,
          [
            [frozen % 100, (frozen / 100) | 0],
            [lt % 100, (lt / 100) | 0],
          ],
          a,
        );
        check(
          r &&
            s.ice[frozen] === 1 &&
            !s.ice[lt] &&
            s.iceOpen.size === lanes.size &&
            [...lanes].every(([i, u]) => s.iceOpen.get(i) === u) &&
            s.money === money,
          `a refused build-up over frozen water and an icebreaker's lane leaves both as they were (${r ? r.msg : 'no refusal found'})`,
        );
        const t = W1.create(3, { coast: 'reef' });
        t.money = 1e8;
        const tg = t.suggest,
          ta = W1.build(t, 'paxterm', tg.ax, tg.ay).term;
        const reef = t.reef.findIndex(
          (v, i) => v && W1.owns(t, i % 100, (i / 100) | 0) && !W1.buildingBeside(t, i % 100, (i / 100) | 0),
        );
        const count = t.reef.reduce((n, v) => n + v, 0);
        const r2 = refusedWith(t, [[reef % 100, (reef / 100) | 0]], ta);
        check(
          r2 && t.reef[reef] === 1 && t.reef.reduce((n, v) => n + v, 0) === count,
          `a refused build-up over a reef leaves the reef (${r2 ? r2.msg : 'no refusal found'})`,
        );
        check(
          /hovercraft/i.test(W1.MILESTONES.find(m => m.at === S.SHIPS.hovercraft.unlock).unlocks),
          'the milestone that unlocks the hovercraft says so',
        );
      }
    },
  );

  await check.section(
    'Changing coasts: spring and neap tides magnified up long inlets, sea stacks, silt refilling dredged channels, erosion from the eleventh year with seawalls, groins and breakwaters, the atoll coast, and saves of all of it.',
    async () => {
      // Changing coasts: spring and neap tides magnified up long inlets, sea stacks, silt refilling dredged channels,
      // erosion from the eleventh year with seawalls, groins and breakwaters, the atoll coast, and saves of all of it.
      const check = require('./lib/check.cjs');
      const S = require('./lib/sim.cjs'),
        W1 = S.sized(100),
        W = S.sized(220);
      const N1 = W1.N;
      const ticks = (Wx, s, n) => {
        for (let k = 0; k < n; k++) Wx.tick(s);
      };
      const months = (Wx, s, n) => ticks(Wx, s, Wx.TPD * Wx.DPM * n);
      const count = a => a.reduce((x, v) => x + (v ? 1 : 0), 0);

      // ---- tides: biggest up a long inlet, as the open coast's elsewhere; springs and neaps
      {
        const f = W1.create(3, { coast: 'fjords' });
        let inlet = -1,
          open = -1,
          lake = -1;
        for (let i = 0; i < N1 * N1; i++) {
          if (f.depth[i] <= 0.2) continue;
          if (W1.ampAt(f, i) > 1.6 && inlet < 0) inlet = i;
          if (f.kind[i] === 1 && W1.ampAt(f, i) === 1 && f.expo[i] > 200 && open < 0) open = i;
          if (f.kind[i] === 3 && lake < 0) lake = i;
        }
        check(
          inlet >= 0 && open >= 0,
          `fjords: the tide is magnified up an inlet (up to ${(1 + Math.max(...f.tideAmp) / 100).toFixed(2)} times) and as the open coast's out at sea`,
        );
        check(lake < 0 || W1.ampAt(f, lake) === 1, "a lake keeps the open coast's tide");
        // wetNow follows the tide where the ship is: a tile that needs more than the open coast's tide but less than the inlet's
        const s = { ...f, tick: 10 }; // spring high water
        check(
          Math.abs(W1.tideAt(s, inlet) - W1.tide(s) * W1.ampAt(f, inlet)) < 1e-9 &&
            W1.maxTideAt(f, inlet) > W1.TIDE_MAX * 1.6,
          "the tide at a tile is the open coast's times the tile's factor",
        );
        const neap = { tick: Math.round((W1.LUNAR_HALF / 2) * W1.TPD) },
          spring = { tick: 0 };
        check(
          W1.springNeap(spring) === 1 && Math.abs(W1.springNeap(neap) - W1.NEAP) < 1e-6,
          `spring tides at the new moon, neaps (${W1.NEAP} of the range) a week later`,
        );
        // the planner expects a wait for water only spring tides cover, and a smaller one for water every high water covers
        const fake = { rapid: new Uint8Array(4), depth: Float32Array.of(1.9, 1.9, 1.3, 1.3), tideAmp: null };
        const w1 = W1.tideWait(fake, [0, 1], 2, 0.4),
          w2 = W1.tideWait(fake, [2, 3], 2, 0.4);
        check(
          w1 > 0 && w1 < W1.TPD && w2 > W1.TPD * 2,
          `the planner counts the wait for the tide: ${(w1 / W1.TPD).toFixed(1)} days for a shallow bar, ${(w2 / W1.TPD).toFixed(1)} for one only spring tides cover`,
        );
      }

      // ---- sea stacks: off rocky headlands, never in a channel, clear of the guided sites
      {
        let fjordStacks = 0,
          blocks = true,
          clear = true,
          deltaStacks = 0;
        for (const seed of [1, 2, 3]) {
          const s = W1.create(seed, { coast: 'fjords' });
          fjordStacks += count(s.stack);
          for (let i = 0; i < N1 * N1; i++)
            if (s.stack[i] && (W1.wetMax(s, i, 1) || W1.wetNow(s, i, 1))) blocks = false;
          const g = s.suggest;
          for (let i = 0; i < N1 * N1; i++)
            if (s.stack[i])
              for (const [x, y] of [
                [g.ax, g.ay],
                [g.bx, g.by],
              ])
                if (Math.abs((i % N1) - x) <= 5 && Math.abs(((i / N1) | 0) - y) <= 5) clear = false;
          deltaStacks += count(W1.create(seed, { coast: 'delta' }).stack);
        }
        const bigStacks = count(W.create(3, { coast: 'fjords' }).stack);
        check(
          fjordStacks >= 3 && bigStacks >= 10 && deltaStacks === 0,
          `sea stacks stand off the fjords' headlands (${fjordStacks} on three home coasts, ${bigStacks} on a whole world) and none on the low delta`,
        );
        check(blocks, 'no ship passes a stack at any tide');
        check(clear, 'no stack stands within five tiles of a site First steps marks');
      }

      // a company with a ferry route on the guided sites, for silt, erosion and defences
      function company(seed, opts) {
        const s = W1.create(seed, opts),
          g = s.suggest;
        s.money = 5e6;
        W1.build(s, 'depot', g.yx, g.yy);
        const a = W1.build(s, 'paxterm', g.ax, g.ay).term,
          b = W1.build(s, 'paxterm', g.bx, g.by).term;
        const r = W1.createRoute(s, [a.id, b.id], g.ship).route;
        W1.buyShip(s, r.id);
        return { s, a, b, r };
      }
      // open water by a terminal that can be dredged
      function shallowsNear(s, t, want) {
        const out = [];
        for (let dy = -6; dy <= 6; dy++)
          for (let dx = -6; dx <= 6; dx++) {
            const x = t.x + dx,
              y = t.y + dy;
            if (!W1.inMap(x, y)) continue;
            const i = y * N1 + x;
            if (
              s.depth[i] > 0.4 &&
              s.depth[i] < 1.6 &&
              s.kind[i] === 1 &&
              !W1.buildingBeside(s, x, y) &&
              !s.stack[i] &&
              !s.terms.some(q => q.berth === i)
            )
              out.push([x, y]);
            if (out.length >= want) return out;
          }
        return out;
      }

      // ---- silt: dredged water fills back toward its old depth, faster after storms; dredging it again costs half
      {
        const { s, a } = company(1);
        const tiles = shallowsNear(s, a, 6);
        const before = tiles.map(([x, y]) => s.depth[y * N1 + x]);
        const r = W1.dredge(s, tiles, 2);
        const dug = tiles.map(([x, y]) => s.depth[y * N1 + x]);
        check(
          r.ok && s.hc0.size > 0 && tiles.every(([x, y]) => s.dredged[y * N1 + x]),
          `dredging ${tiles.length} tiles remembers the corners' old heights (${s.hc0.size})`,
        );
        months(W1, s, 6);
        const six = tiles.map(([x, y]) => s.depth[y * N1 + x]);
        check(
          six.every((d, k) => d < dug[k] - 0.05 && d > before[k] - 0.01),
          `after six months the channel is shallower (${dug[0].toFixed(2)} to ${six[0].toFixed(2)}) but no shallower than before it was dug`,
        );
        const plan = W1.dredgePlan(s, tiles, 2);
        check(
          plan.n === tiles.length && plan.cost === (tiles.length * W1.DREDGE[2].cost) / 2,
          `dredging the silted channel again costs half ($${plan.cost.toLocaleString()})`,
        );
        // storms speed it up
        const t1 = company(1),
          t2 = company(1);
        for (const q of [t1, t2]) W1.dredge(q.s, tiles, 2);
        t2.s.stormMonth = true;
        W1.siltMonth(t2.s);
        t1.s.stormMonth = false;
        W1.siltMonth(t1.s);
        const i0 = tiles[0][1] * N1 + tiles[0][0];
        check(t1.s.depth[i0] - t2.s.depth[i0] > 0.02, 'a month with a storm fills the channel faster');
        // in time the channel is back to its natural bed, and forgotten
        for (let k = 0; k < 200; k++) {
          s.stormMonth = true;
          W1.siltMonth(s);
        }
        check(
          tiles.every(([x, y], k) => Math.abs(s.depth[y * N1 + x] - before[k]) < 0.02 && !s.dredged[y * N1 + x]) &&
            s.hc0.size === 0,
          'given long enough, the channel is back to its old depth and no longer counts as dredged',
        );
        // a company with silt off keeps its channels
        const off = company(1, { silt: false });
        W1.dredge(off.s, tiles, 2);
        const keep = off.s.depth[i0];
        months(W1, off.s, 6);
        check(off.s.depth[i0] === keep, 'with silt off, a dredged channel stays as it was dug');
        // a deep-water berth's upkeep keeps it dredged
        const d = company(2);
        d.s.delivered = 1e5;
        const dr = W1.deepBerth(d.s, d.a.id),
          bx = d.a.berth % N1,
          by = (d.a.berth / N1) | 0;
        check(
          dr.ok &&
            ![
              [bx, by],
              [bx + 1, by],
              [bx, by + 1],
              [bx + 1, by + 1],
            ].some(([cx, cy]) => d.s.hc0.has(cy * (N1 + 1) + cx)),
          'a deep-water berth does not silt',
        );
      }

      // ---- silt warnings: when silt chokes the water a route needs, the player is told
      {
        let warned = 0,
          tried = 0;
        for (const seed of [1, 2, 3, 4, 5]) {
          const { s, a, r } = company(seed);
          tried++;
          // every tile of water round the first terminal's berth was dug out of a bed 0.5 deep, and is silting back
          const bx = a.berth % N1,
            by = (a.berth / N1) | 0;
          for (let dy = -3; dy <= 3; dy++)
            for (let dx = -3; dx <= 3; dx++) {
              const x = bx + dx,
                y = by + dy;
              if (!W1.inMap(x, y) || s.depth[y * N1 + x] <= 0.2) continue;
              s.dredged[y * N1 + x] = 2;
              for (const [cx, cy] of [
                [x, y],
                [x + 1, y],
                [x, y + 1],
                [x + 1, y + 1],
              ]) {
                const c = cy * (N1 + 1) + cx;
                if (!s.hc0.has(c) && s.hc[c] < -0.5) s.hc0.set(c, -0.5);
              }
            }
          s.events = [];
          for (let m = 0; m < 60; m++) {
            s.stormMonth = true;
            W1.siltMonth(s);
          }
          if (s.events.some(e => /Silt (is filling|has closed)/.test(e.msg) && e.msg.includes(r.name))) warned++;
        }
        check(
          warned === tried,
          `when silt chokes the water a route needs, the player is told (${warned} of ${tried} maps)`,
        );
      }

      // ---- erosion: nothing before the eleventh year; then marked a year ahead, then lost unless a seawall guards it
      {
        const { s } = company(1);
        s.month = 119;
        months(W1, s, 1); // into January of the eleventh year
        const marked = s.erode.slice();
        check(
          s.month === 120 && marked.length > 0 && marked.every(e => e.due === 132),
          `January ${2026 + 10}: ${marked.length} stretches of shore are marked, all to go a year later`,
        );
        const early = company(1);
        early.s.month = 107;
        months(W1, early.s, 1);
        check(early.s.erode.length === 0, 'nothing is marked before the eleventh year');
        // guard one of them with a seawall on the shore beside it
        let guarded = null,
          wall = null;
        for (const e of marked) {
          const x = e.i % N1,
            y = (e.i / N1) | 0;
          for (const [dx, dy] of [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
            [1, 1],
            [-1, -1],
            [1, -1],
            [-1, 1],
          ])
            if (!W1.defenceCheck(s, 'seawall', x + dx, y + dy)) {
              wall = W1.buildDefence(s, 'seawall', x + dx, y + dy);
              guarded = e;
              break;
            }
          if (guarded) break;
        }
        check(
          guarded && wall.ok && !s.erode.some(e => e.i === guarded.i),
          'a seawall beside a marked stretch of shore saves it at once',
        );
        const routes = () =>
          s.routes.every(r => {
            const st = r.stops.map(id => W1.termById(s, id));
            return st.every((q, k) =>
              W1.findPath(s, q.berth, st[(k + 1) % st.length].berth, W1.SHIPS[r.shipType].draft),
            );
          });
        const ok0 = routes();
        s.month = 131;
        months(W1, s, 1);
        const gone = marked.filter(e => e !== guarded && s.depth[e.i] > 0.2).length,
          left = marked.filter(e => e !== guarded).length;
        check(
          gone >= Math.ceil(left * 0.7) && s.depth[guarded.i] <= 0.2,
          `a year later the sea has taken ${gone} of the ${left} unguarded stretches, and the guarded one stands`,
        );
        check(ok0 && routes(), 'the sand washed down-drift never cuts a route');
        check(s.erode.every(e => e.due === 144) && s.erode.length > 0, "and next year's stretches are marked");
        const off = company(1, { erosion: false });
        off.s.month = 119;
        months(W1, off.s, 13);
        check(off.s.erode.length === 0, 'with erosion off, the coast stays as it is');
      }

      // ---- erosion takes a terminal: half refunded, its routes skip it, a route left with one stop closes
      {
        const { s, a, b, r } = company(2);
        const g = s.suggest,
          c = W1.build(s, 'paxterm', g.ax, g.ay);
        // a third terminal on the route: a second terminal near the first town
        let third = null;
        for (let dy = -4; dy <= 4 && !third; dy++)
          for (let dx = -4; dx <= 4 && !third; dx++) {
            const q = W1.build(s, 'paxterm', b.x + dx, b.y + dy);
            if (q.ok && W1.findPath(s, q.term.berth, a.berth, 2)) third = q.term;
          }
        const r3 = third && W1.createRoute(s, [a.id, b.id, third.id], s.suggest.ship).route;
        if (r3) W1.buyShip(s, r3.id);
        const m0 = s.money,
          ships0 = s.ships.length;
        s.erode = [{ i: b.y * N1 + b.x, due: 132 }];
        s.month = 132;
        const ok = W1.erodeTile(s, b.x, b.y);
        check(
          !c.ok && third && ok === true && !s.terms.includes(b),
          'the sea takes a terminal standing on a lost stretch of shore',
        );
        check(
          s.money - m0 >= Math.round(W1.BUILD.paxterm.cost / 2) && s.month0.refunds >= W1.BUILD.paxterm.cost / 2,
          `half of what it cost is refunded ($${(s.money - m0).toLocaleString()} with the ships sold)`,
        );
        check(
          !s.routes.includes(r) && s.ships.length < ships0,
          'a route left with only one stop closes, and its ships are sold',
        );
        check(
          r3 &&
            s.routes.includes(r3) &&
            r3.stops.length === 2 &&
            !r3.stops.includes(b.id) &&
            s.ships.filter(x => x.route === r3.id).every(x => x.si < 2),
          'a longer route now skips it, and its ships sail on to their next stop',
        );
        months(W1, s, 2);
        check(
          s.ships.filter(x => x.route === r3.id).every(x => x.state !== 'lost'),
          'and keep sailing',
        );
      }

      // ---- defences: where each may stand, what they cost, what they do
      {
        const { s, a } = company(3);
        const water = shallowsNear(s, a, 1)[0];
        check(
          /shore/.test(W1.defenceCheck(s, 'seawall', water[0], water[1]) || ''),
          'a seawall must stand on the shore',
        );
        check(
          /sea/.test(W1.defenceCheck(s, 'breakwater', a.x, a.y) || '') ||
            /taken|off the shore/.test(W1.defenceCheck(s, 'breakwater', a.x, a.y) || ''),
          'a breakwater must stand in the sea',
        );
        check(
          /berth/.test(W1.defenceCheck(s, 'breakwater', a.berth % N1, (a.berth / N1) | 0) || ''),
          'a breakwater may not stand on a berth',
        );
        // a breakwater: rock in the sea, sheltering ships near it from storms
        let bw = null;
        for (let dy = -6; dy <= 6 && !bw; dy++)
          for (let dx = -6; dx <= 6 && !bw; dx++) {
            const x = a.x + dx,
              y = a.y + dy;
            if (W1.inMap(x, y) && !W1.defenceCheck(s, 'breakwater', x, y)) {
              const q = W1.buildDefence(s, 'breakwater', x, y);
              if (q.ok) bw = q.defence;
            }
          }
        check(bw && s.depth[bw.y * N1 + bw.x] <= 0.2, 'a breakwater is built as a mound of rock in the sea');
        check(
          bw && W1.sheltered(s, { x: bw.x + 3.5, y: bw.y + 0.5 }) && !W1.sheltered(s, { x: bw.x + 9.5, y: bw.y + 0.5 }),
          'ships within five tiles of it are sheltered from storms',
        );
        const m0 = s.money;
        const dm = W1.demolishDefence(s, bw.id);
        check(
          dm.ok && s.money - m0 === W1.DEFENCES.breakwater.cost / 4 && !s.defences.length,
          'demolishing it refunds a quarter',
        );
        // upkeep is charged
        const q2 = company(3);
        let wall = null;
        for (let dy = -6; dy <= 6 && !wall; dy++)
          for (let dx = -6; dx <= 6 && !wall; dx++) {
            const r = W1.buildDefence(q2.s, 'seawall', q2.a.x + dx, q2.a.y + dy);
            if (r.ok) wall = r.defence;
          }
        q2.s.month0 = W1.newLedger ? W1.newLedger() : q2.s.month0;
        const u0 = q2.s.month0.upkeep;
        ticks(W1, q2.s, W1.TPD * 3);
        check(wall && q2.s.month0.upkeep - u0 > 0, 'sea defences cost their upkeep daily');
        // a seawall starves the shore down-drift; a groin protects up-drift and starves down-drift
        let down = 0,
          up = 0;
        for (let dy = -6; dy <= 6; dy++)
          for (let dx = -6; dx <= 6; dx++) {
            const f = W1.erosionScore(q2.s, wall.x + dx, wall.y + dy);
            if (f > 0) {
              const base = W1.erosionScore({ ...q2.s, defences: [] }, wall.x + dx, wall.y + dy);
              if (f > base * 1.5) down++;
            }
          }
        check(down > 0, `the shore down-drift of a seawall wears faster (${down} tiles)`);
        const q3 = company(4);
        let groin = null;
        for (let dy = -8; dy <= 8 && !groin; dy++)
          for (let dx = -8; dx <= 8 && !groin; dx++) {
            const r = W1.buildDefence(q3.s, 'groin', q3.a.x + dx, q3.a.y + dy);
            if (r.ok) groin = r.defence;
          }
        for (let dy = -4; dy <= 4; dy++)
          for (let dx = -4; dx <= 4; dx++) {
            const f = W1.erosionScore(q3.s, groin.x + dx, groin.y + dy),
              base = W1.erosionScore({ ...q3.s, defences: [] }, groin.x + dx, groin.y + dy);
            if (base > 0 && f < base * 0.5) up++;
          }
        check(groin && up > 0, `a groin shelters the shore up-drift of it (${up} tiles)`);
      }

      // ---- saves: everything about the changing coast survives a save; older saves load with the coast held still
      {
        const { s, a } = company(5);
        W1.dredge(s, shallowsNear(s, a, 3), 2);
        let wall = null;
        for (let dy = -6; dy <= 6 && !wall; dy++)
          for (let dx = -6; dx <= 6 && !wall; dx++) {
            const r = W1.buildDefence(s, 'seawall', a.x + dx, a.y + dy);
            if (r.ok) wall = r.defence;
          }
        s.erode.push({ i: 5 * N1 + 5, due: 140 });
        const b = W1.deserialize(W1.serialize(s));
        check(
          b.version === W1.SAVE_VERSION &&
            b.defences.length === 1 &&
            b.erode.length === 1 &&
            b.hc0.size === s.hc0.size &&
            count(b.stack) === count(s.stack) &&
            b.tideAmp.every((v, i) => v === s.tideAmp[i]) &&
            b.coastal.silt &&
            b.coastal.erosion,
          'defences, marked shore, dredged corners, stacks and the tide factors all survive a save',
        );
        // the same company, saved mid-silt and loaded, carries on exactly as the one that was not saved
        months(W1, s, 4);
        months(W1, b, 4);
        check(
          s.hc.every((v, k) => v === b.hc[k]) && s.money === b.money,
          'saved and loaded mid-silt, the company carries on exactly as before',
        );
        const bad = JSON.parse(W1.serialize(s));
        bad.defences[0].type = 'moat';
        let err = null;
        try {
          W1.deserialize(JSON.stringify(bad));
        } catch (e) {
          err = e;
        }
        check(err && err.damaged, 'a save with a sea defence of an unknown kind is refused as damaged');
        const old = JSON.parse(W1.serialize(s));
        old.version = 8;
        delete old.coastal;
        delete old.defences;
        delete old.erode;
        delete old.hc0;
        delete old.stack;
        delete old.tideAmp;
        delete old.expo;
        const o = W1.deserialize(JSON.stringify(old));
        check(
          !o.coastal.silt && !o.coastal.erosion && o.defences.length === 0 && o.tideAmp && o.tideAmp.length === N1 * N1,
          'a save from before changing coasts loads with silt and erosion off, its tides worked out from its coast',
        );
      }

      // ---- the atoll coast: islands ringed by reef, atolls out at sea, and every guarantee kept
      {
        let ok = 0,
          reefs = 0;
        for (const seed of [1, 2, 3, 4, 5, 6]) {
          const s = W1.create(seed, { coast: 'atoll' });
          if (W1.mapGuarantees(s).ok && s.suggest && s.suggest.cargo) ok++;
          reefs += count(s.reef);
        }
        check(
          ok === 6 && reefs > 600,
          `Atolls: 6 of 6 maps have a first ferry route and a first cargo route, with ${reefs} reef tiles between them`,
        );
        const big = W.create(2, { coast: 'atoll' }),
          NN = W.N;
        // an atoll: reef out at sea, with only its own sandy islets near it
        let atoll = 0;
        for (let y = 6; y < NN - 6; y++)
          for (let x = 6; x < NN - 6; x++) {
            if (!big.reef[y * NN + x]) continue;
            let land = 0;
            for (let dy = -5; dy <= 5; dy++)
              for (let dx = -5; dx <= 5; dx++) if (big.depth[(y + dy) * NN + x + dx] <= 0.2) land++;
            if (land < 25) atoll++;
          }
        check(
          atoll > 60 && W.mapGuarantees(big).ok,
          `on the whole 220 world, atolls stand out at sea (${atoll} reef tiles with only islets near them)`,
        );
      }
    },
  );

  await check.section(
    'Version 0.3 content: new industries and chains, new ships, more berths, twelve milestones, more towns and industries per map, and competition that grows with the company.',
    async () => {
      // Version 0.3 content: new industries and chains, new ships, more berths, twelve milestones, more towns and
      // industries per map, and competition that grows with the company.
      const check = require('./lib/check.cjs');
      const Sim = require('./lib/sim.cjs');
      const { TPD, DPM } = Sim;
      const month = (s, n = 1) => {
        for (let k = 0; k < TPD * DPM * n; k++) Sim.tick(s);
      };

      // ---- maps carry the new industries, and more of everything
      {
        const counts = { towns: [], base: [] },
          types = new Set();
        for (let seed = 1; seed <= 10; seed++) {
          const s = Sim.create(seed);
          counts.towns.push(s.towns.length);
          counts.base.push(s.inds.filter(o => Sim.IND[o.type].base).length);
          for (const o of s.inds) types.add(o.type);
          for (const t of ['quarry', 'fishery', 'sawmill', 'cementworks', 'cannery'])
            if (!s.inds.some(o => o.type === t)) check(false, 'seed ' + seed + ' has a ' + t);
        }
        const avg = a => a.reduce((x, y) => x + y, 0) / a.length;
        check(
          avg(counts.towns) >= 10.5,
          'maps start with about 11 towns (average ' + avg(counts.towns).toFixed(1) + ', was 9)',
        );
        check(
          avg(counts.base) >= 14,
          'maps start with about 16 producers including oil rigs (average ' + avg(counts.base).toFixed(1) + ', was 8)',
        );
        check(
          ['quarry', 'fishery', 'sawmill', 'cementworks', 'cannery'].every(t => types.has(t)),
          'every map has a quarry, fishery, sawmill, cement works and cannery',
        );
      }

      // ---- the new chains work end to end with real ships
      function cargoSite(s, o, draft) {
        for (let r = 1; r <= 5; r++)
          for (let dy = -r; dy <= r; dy++)
            for (let dx = -r; dx <= r; dx++) {
              const x = o.x + dx,
                y = o.y + dy;
              if (Sim.placeCheck(s, 'cargoterm', x, y)) continue;
              const b = Sim.berthFor(s, x, y);
              if (b >= 0 && Sim.wetDepth(s.depth[b], draft)) return Sim.build(s, 'cargoterm', x, y).term;
            }
        return null;
      }
      function yardFor(s, t, draft) {
        for (let r = 1; r <= 10; r++)
          for (let dy = -r; dy <= r; dy++)
            for (let dx = -r; dx <= r; dx++) {
              const x = t.x + dx,
                y = t.y + dy;
              if (Sim.placeCheck(s, 'depot', x, y)) continue;
              const b = Sim.berthFor(s, x, y);
              if (b >= 0 && Sim.wetDepth(s.depth[b], draft) && Sim.findPath(s, b, t.berth, draft))
                return Sim.build(s, 'depot', x, y).term;
            }
        return null;
      }
      for (const [from, to, made] of [
        ['quarry', 'cementworks', 'cement'],
        ['fishery', 'cannery', 'food'],
        ['forest', 'sawmill', 'lumber'],
      ]) {
        let done = false,
          why = 'no map with a channel between them';
        for (let seed = 1; seed <= 12 && !done; seed++) {
          const s = Sim.create(seed, { sandbox: true }),
            A = s.inds.find(o => o.type === from),
            B = s.inds.find(o => o.type === to);
          const ta = cargoSite(s, A, 2),
            tb = ta && cargoSite(s, B, 2);
          if (!tb || !yardFor(s, ta, 2)) continue;
          const r = Sim.createRoute(s, [ta.id, tb.id], 'coaster');
          if (!r.ok) {
            why = r.msg;
            continue;
          }
          Sim.buyShip(s, r.route.id);
          month(s, 4);
          check(
            B.lastMade > 0,
            `${Sim.IND[from].name.toLowerCase()} → ${Sim.IND[to].name.toLowerCase()} → ${made}: the ${Sim.IND[to].name.toLowerCase()} made ${B.lastMade} ${made} last month (seed ${seed})`,
          );
          done = true;
        }
        if (!done) check(false, `${from} to ${to}: ${why}`);
      }
      // towns take cement and lumber and grow faster with them
      {
        const s = Sim.create(3),
          t = s.towns[0],
          b = Sim.deserialize(Sim.serialize(s)),
          t2 = b.towns[0];
        while ((s.tick + 1) % (TPD * DPM) !== 0) {
          Sim.tick(s);
          Sim.tick(b);
        }
        t.served.cement = t.pop;
        t.served.lumber = t.pop;
        Sim.tick(s);
        Sim.tick(b);
        check(
          Math.abs(t.growth - t2.growth - 0.006) < 1e-9,
          "cement and lumber deliveries add 0.3% each to a town's monthly growth",
        );
        check(
          Sim.TOWN_CARGO.includes('cement') && Sim.TOWN_CARGO.includes('lumber'),
          'towns take cement and lumber at cargo terminals',
        );
      }

      // ---- ships, berths and milestones
      {
        check(Object.keys(Sim.SHIPS).length === 16, 'there are 16 ships (was 8), two of them for the new coasts');
        const at = new Set(Sim.MILESTONES.map(m => m.at));
        at.add(0);
        check(
          Object.values(Sim.SHIPS).every(S => at.has(S.unlock)),
          'every ship unlocks at the start or at a milestone',
        );
        check(
          Sim.SHIPS.coaster.carries.length === Sim.CARGO_KEYS.length - 1 &&
            !Sim.SHIPS.barge.carries.includes('oil') &&
            Sim.SHIPS.barge.carries.includes('stone'),
          'the feeder ship carries every cargo; the barge carries the new bulk cargos but not oil',
        );
        check(
          Sim.MILESTONES.length === 20 &&
            Sim.MILESTONES.every((m, k) => !k || m.at > Sim.MILESTONES[k - 1].at) &&
            Sim.MILESTONES[0].at === 500 &&
            Sim.MILESTONES[19].at === 2500000,
          '20 milestones, from 500 to 2,500,000 units',
        );
        check(
          Object.values(Sim.GUARDS).every(G => at.has(G.unlock)) &&
            Object.entries(Sim.GUARDS)
              .filter(([, G]) => G.unlock)
              .every(([, G]) => new RegExp(G.name, 'i').test(Sim.MILESTONES.find(m => m.at === G.unlock).unlocks)),
          'every coast guard ship unlocks at the start or at a milestone that names it',
        );
        check(
          Object.values(Sim.SHIPS)
            .filter(S => S.unlock)
            .every(S =>
              new RegExp(S.name.replace(/^(\w+).*/, '$1'), 'i').test(
                Sim.MILESTONES.find(m => m.at === S.unlock).unlocks,
              ),
            ),
          'every ship that unlocks later is named by its milestone',
        );
        const s = Sim.create(4);
        s.money = 1e7;
        check(Sim.maxBerths(s) === 3, 'three berths per terminal at the start');
        s.delivered = 10000;
        check(Sim.maxBerths(s) === 4, 'a fourth berth at 10,000 units');
        s.delivered = 120000;
        check(Sim.maxBerths(s) === 5, 'a fifth at 120,000');
        // a milestone pays its grant as it is crossed
        const m = Sim.create(5);
        m.delivered = 2600;
        const before = m.money;
        month(m);
        const three = Sim.MILESTONES.slice(0, 3).reduce((a, x) => a + x.grant, 0);
        check(
          m.milestone === 3 && m.money - before > three - 5000,
          `reaching 2,600 units passes First voyages, Ferry line and Coastal line, and pays their grants ($${three.toLocaleString()})`,
        );
      }

      // ---- competition grows with the company
      {
        const s = Sim.create(6);
        s.month = 30;
        s.money = 5e6;
        check(
          Sim.pressure(s).rivals === 3 && Sim.PRESSURE.length === 4,
          'competition starts at local lines: three rivals',
        );
        // a company with piers at every town it can reach, past 1,000,000 units
        for (const t of s.towns)
          for (let dy = -4; dy <= 4; dy++) {
            let built = false;
            for (let dx = -4; dx <= 4 && !built; dx++) {
              const x = t.x + dx,
                y = t.y + dy;
              if (!Sim.placeCheck(s, 'paxterm', x, y) && Sim.wetDepth(s.depth[Sim.berthFor(s, x, y)], 2))
                built = Sim.build(s, 'paxterm', x, y).ok;
            }
            if (built) break;
          }
        s.delivered = 1000000;
        s.milestone = 11;
        Sim.checkPressure(s);
        check(
          s.pressure === 3 && Sim.pressure(s).name === 'Global giants',
          'past 1,000,000 units the coast attracts global giants',
        );
        check(
          s.events.some(e => /more rival lines will compete with you/.test(e.msg)),
          'the player is told when competition rises',
        );
        month(s, 30);
        const rivals = s.rivals.filter(r => r.routes.length).length,
          ships = Math.max(
            0,
            ...s.rivals.flatMap(r => r.routes.map(rt => s.rivalShips.filter(x => x.route === rt.id).length)),
          );
        check(
          rivals >= 4 && ships >= 2,
          `with global giants, ${rivals} rival lines run services within 30 months, up to ${ships} ships on a service`,
        );
        const low = Sim.create(6);
        low.month = 30;
        Sim.checkPressure(low);
        check(low.pressure === 0, 'a small company still faces only local lines');
        const big = Sim.create(6);
        big.money = 1.05e6;
        Sim.checkPressure(big);
        check(big.pressure >= 3, 'company value of $1,000,000 also counts');
      }
    },
  );

  await check.section(
    'Tides and waves worked out again only near what changed: the same answer as working out the whole map',
    async () => {
      const W = require('./lib/sim.cjs').sized(220);
      let differ = 0,
        rounds = 0,
        r = 7;
      const rnd = () => (r = (r * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
      for (const [seed, coast] of [
        [3, 'classic'],
        [6, 'fjords'],
        [9, 'atoll'],
      ]) {
        const s = W.create(seed, { coast });
        for (let k = 0; k < 8; k++) {
          for (let n = 1 + Math.floor(rnd() * 30); n > 0; n--) {
            const i = Math.floor(rnd() * W.N * W.N),
              what = rnd();
            if (what < 0.7) s.depth[i] = s.depth[i] > 0.2 ? -1 : 1;
            else if (what < 0.85) s.rapid[i] = s.rapid[i] ? 0 : 1;
            else s.kind[i] = s.kind[i] === 3 ? 1 : 3;
          }
          const whole = { depth: s.depth, kind: s.kind, rapid: s.rapid, wave: s.wave };
          W.coastFields(s);
          W.coastFields(whole);
          rounds++; // never seen before, so all of it is worked out
          if (s.tideAmp.some((v, i) => v !== whole.tideAmp[i]) || s.expo.some((v, i) => v !== whole.expo[i])) differ++;
        }
      }
      check(differ === 0, `${rounds} rounds of random changes to three coasts, ${differ} different`);
    },
  );
})();
