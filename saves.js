// Saves: every older format loads; damaged and hostile saves are refused; the state stays whole and consistent.
// A section that throws is reported as a failure and the next one still runs.
const check = require('./lib/check.cjs');

(async () => {
  await check.section(
    'Save compatibility: every save in test/fixtures.json.gz was written by an earlier version of the game. Each must load, migrate to the current format, run two months and survive another save and load. When the save format changes, add a save made by the old version (node test/lib/check.cjs add <save.json>) before bumping SAVE_VERSION.',
    async () => {
      // Save compatibility: every save in test/fixtures.json.gz was written by an earlier version of the game.
      // Each must load, migrate to the current format, run two months and survive another save and load.
      // When the save format changes, add a save made by the old version (node test/lib/check.cjs add <save.json>) before
      // bumping SAVE_VERSION.
      const check = require('./lib/check.cjs');
      const Sim = require('./lib/sim.cjs'),
        Big = Sim.sized(220);
      for (const f of check.fixtureNames()) {
        const json = check.fixture(f);
        const raw = JSON.parse(json);
        // a save from a bigger world opens in the 220 × 220 world the browser runs; the rest open at their own size
        const W = (raw.N || 100) > 100 ? Big : Sim;
        let s;
        try {
          s = W.deserialize(json);
        } catch (e) {
          check(false, f + ' loads: ' + e.message);
          continue;
        }
        check(
          s.version === Sim.SAVE_VERSION,
          f + ' (format ' + (raw.version || 1) + ') migrates to format ' + Sim.SAVE_VERSION,
        );
        check(
          s.ships.length === raw.ships.length && s.routes.length === raw.routes.length,
          f + ' keeps ' + raw.ships.length + ' ships on ' + raw.routes.length + ' routes',
        );
        const d0 = s.delivered;
        for (let k = 0; k < W.TPD * W.DPM * 2; k++) W.tick(s);
        check(
          Number.isFinite(s.money) && s.delivered > d0,
          f + ' keeps delivering for two months (+' + (s.delivered - d0) + ')',
        );
        const again = W.deserialize(W.serialize(s));
        check(
          again.ships.length === s.ships.length && again.version === Sim.SAVE_VERSION,
          f + ' saves and loads again',
        );
      }
      const newer = JSON.stringify({ game: 'wakeline', version: Sim.SAVE_VERSION + 1 });
      let err = null;
      try {
        Sim.deserialize(newer);
      } catch (e) {
        err = e;
      }
      check(err && err.newer === true, 'a save from a newer version is refused with a clear message');
      for (const bad of ['', 'hello', '{}', '{"game":"other"}']) {
        err = null;
        try {
          Sim.deserialize(bad);
        } catch (e) {
          err = e;
        }
        check(err && /Not a Coastwise save/.test(err.message), 'rejects ' + JSON.stringify(bad));
      }
      // a company with its cargo terminals built but no cargo route yet: loading it ran a First steps check before the
      // save's catchment cache existed, and threw
      {
        const s = Sim.create(3),
          g = s.suggest.cargo;
        s.money = 1e6;
        Sim.build(s, 'depot', s.suggest.yx, s.suggest.yy);
        if (g.yx != null) Sim.build(s, 'depot', g.yx, g.yy); // a yard its ship can sail from (step 6 needs one)
        Sim.build(s, 'cargoterm', g.ax, g.ay);
        Sim.build(s, 'cargoterm', g.bx, g.by);
        s.guide.off = false;
        if (!s.guide.done.includes('cterms')) s.guide.done.push('cterms');
        s.guide.done = s.guide.done.filter(id => id !== 'cargo');
        let back = null,
          err = null;
        try {
          back = Sim.deserialize(Sim.serialize(s));
        } catch (e) {
          err = e;
        }
        check(
          back && !err && back.guide.done.includes('cterms'),
          'a company with cargo terminals and no cargo route yet loads' + (err ? ': ' + err.message : ''),
        );
      }
    },
  );

  await check.section(
    'Saves that must not be opened: a calendar that could never reach the next day, counters below zero, a loan the bank never lent, a scenario this version does not have, a gzip code cut short or altered, text too large to be a save, and saves that read but would stop the game when played. Each is refused with a message, before it can replace the company on screen or the autosave. Then a few hundred randomly damaged saves: each is refused, or plays a month and saves cleanly.',
    async () => {
      // Saves that must not be opened: a calendar that could never reach the next day, counters below zero, a loan the bank
      // never lent, a scenario this version does not have, a gzip code cut short or altered, text too large to be a save,
      // and saves that read but would stop the game when played. Each is refused with a message, before it can replace the
      // company on screen or the autosave. Then a few hundred randomly damaged saves: each is refused, or plays a month and
      // saves cleanly.
      const check = require('./lib/check.cjs');
      const zlib = require('zlib');
      const W = require('./lib/sim.cjs').sized(220);

      // a company with a route and a ship, a few months in
      const base = (() => {
        const s = W.create(1),
          g = s.suggest;
        const a = W.build(s, 'paxterm', g.ax, g.ay).term,
          b = W.build(s, 'paxterm', g.bx, g.by).term;
        W.build(s, 'depot', g.yx, g.yy);
        W.buyShip(s, W.createRoute(s, [a.id, b.id], g.ship).route.id);
        for (let k = 0; k < W.TPD * W.DPM * 4; k++) W.tick(s);
        s.events.length = 0;
        return W.serialize(s);
      })();
      const edit = f => {
        const o = JSON.parse(base);
        f(o);
        return JSON.stringify(o);
      };
      const refused = (json, re, what) => {
        let msg = null;
        try {
          W.deserialize(json);
          W.dryRun(json);
        } catch (e) {
          msg = e.message;
        }
        check(msg && re.test(msg), what + ': ' + (msg || 'it loaded'));
      };

      // ---- the calendar and the counters
      refused(
        edit(o => {
          o.tick = 1.5;
        }),
        /date/,
        'a tick of 1.5 (the day would never come round) is refused',
      );
      refused(
        edit(o => {
          o.month = -1;
        }),
        /date/,
        'month -1 is refused',
      );
      refused(
        edit(o => {
          o.day += 7;
        }),
        /date/,
        'a day that does not match the ticks is refused',
      );
      refused(
        edit(o => {
          o.delivered = -1;
        }),
        /delivered/,
        'units delivered below zero are refused',
      );
      refused(
        edit(o => {
          o.loan = -100000;
        }),
        /loan/,
        'a loan below zero is refused',
      );
      refused(
        edit(o => {
          o.loan = W.LOAN_CAP + 1;
        }),
        /loan/,
        'a loan above what the bank lends is refused',
      );
      refused(
        edit(o => {
          o.scenario = { id: 'atlantis', start: 0, done: false, failed: false };
        }),
        /scenario/,
        'a scenario this version does not have is refused',
      );
      refused(
        edit(o => {
          o.scenario = { id: 'ferry', start: 0, done: true, failed: true };
        }),
        /both won and lost/,
        'a scenario both won and lost is refused',
      );
      refused(
        edit(o => {
          o.scenario = { id: 'ferry', start: o.month + 5, done: false, failed: false };
        }),
        /start/,
        'a scenario that starts after today is refused',
      );
      {
        const json = edit(o => {
            o.money = -45000;
          }),
          s = W.deserialize(json);
        check(s.money === -45000 && W.dryRun(json) && W.healthy(s), 'cash below zero is still a playable company');
        const t = W.deserialize(base);
        t.tick += 0.5;
        check(!W.healthy(t), 'the health check (which guards every autosave) refuses a fractional tick');
      }

      // ---- types the game works on
      refused(
        edit(o => {
          o.terms[0].queue = 7;
        }),
        /queue/,
        'a terminal queue that is not a list is refused',
      );
      refused(
        edit(o => {
          delete o.terms[0].docked;
        }),
        /berths/,
        'a terminal with no list of docked ships is refused',
      );
      refused(
        edit(o => {
          o.towns[0].served = { pax: [1, 2] };
        }),
        /deliveries/,
        'a town tally holding a list is refused',
      );
      refused(
        edit(o => {
          o.month0.income = 1;
        }),
        /income/,
        'a ledger whose income is a number, not a table, is refused',
      );
      refused(
        edit(o => {
          o.ships[0].cargo = 5;
        }),
        /cargo/,
        'ship cargo that is not a list is refused',
      );
      refused(
        edit(o => {
          o.ships[0].path = [0, 1, 999999];
        }),
        /map/,
        'a ship course off the map is refused',
      );
      refused(
        edit(o => {
          o.requests = [{ text: 'x', key: 'mystery', deadline: o.month + 3, reward: 1, id: 1 }];
        }),
        /stops the game|request/,
        'a board request of a kind the game does not know is refused when it would stop the game',
      );

      // ---- the gzip reader the game falls back on
      {
        const json = Buffer.from(base),
          gz = zlib.gzipSync(json);
        check(Buffer.from(W.gunzip(new Uint8Array(gz))).equals(json), 'an intact gzip save reads back byte for byte');
        const cut = gz.subarray(0, gz.length - 8);
        let m = '';
        try {
          W.gunzip(new Uint8Array(cut));
        } catch (e) {
          m = e.message;
        }
        check(/cut short/.test(m), 'a code with its 8-byte trailer cut off is refused: ' + m);
        const crc = Buffer.from(gz);
        crc[crc.length - 6] ^= 0x40;
        m = '';
        try {
          W.gunzip(new Uint8Array(crc));
        } catch (e) {
          m = e.message;
        }
        check(/damaged/.test(m), 'a code whose checksum does not match is refused: ' + m);
        const len = Buffer.from(gz);
        len[len.length - 2] ^= 0x01;
        m = '';
        try {
          W.gunzip(new Uint8Array(len));
        } catch (e) {
          m = e.message;
        }
        check(/damaged/.test(m), 'a code whose length does not match is refused: ' + m);
        const bomb = zlib.gzipSync(Buffer.alloc(4 * 1024 * 1024, 32));
        m = '';
        try {
          W.gunzip(new Uint8Array(bomb), 1024 * 1024);
        } catch (e) {
          m = e.message;
        }
        check(
          /too large/.test(m),
          `unpacking stops past the limit (${Math.round(bomb.length / 1024)} KB that would unpack to 4 MB, limit 1 MB): ` +
            m,
        );
        check(W.crc32(new TextEncoder().encode('123456789')) === 0xcbf43926, 'CRC-32 matches the standard check value');
      }
      {
        let m = '';
        try {
          W.deserialize('x'.repeat(W.MAX_SAVE_BYTES + 1));
        } catch (e) {
          m = e.message;
        }
        check(/too large/.test(m), 'text longer than the largest save is refused before it is parsed');
      }

      // ---- a few hundred randomly damaged saves: each is refused with a message, or plays and saves cleanly
      {
        let r = 7;
        const rand = () => (r = (r * 1103515245 + 12345) >>> 0) / 4294967296,
          pick = a => a[Math.floor(rand() * a.length)];
        const VALUES = [null, -1, 0, 1.5, 1e308, 'x', '', true, {}, [], [1, 2], { a: 1 }, 2 ** 31];
        const paths = [];
        (function walk(o, pre, d) {
          if (d > 5 || !o || typeof o !== 'object') return;
          const ks = Array.isArray(o) ? (o.length > 6 ? [0, o.length - 1] : o.map((_, i) => i)) : Object.keys(o);
          for (const k of ks) {
            paths.push([...pre, k]);
            walk(o[k], [...pre, k], d + 1);
          }
        })(JSON.parse(base), [], 0);
        let refusedN = 0,
          played = 0;
        const bad = [];
        for (let c = 0; c < 250; c++) {
          const o = JSON.parse(base);
          for (let k = 0, n = 1 + Math.floor(rand() * 2); k < n; k++) {
            const p = pick(paths);
            let par = o;
            for (const q of p.slice(0, -1)) {
              par = par && typeof par === 'object' ? par[q] : null;
            }
            if (par && typeof par === 'object') {
              if (rand() < 0.8) par[p[p.length - 1]] = pick(VALUES);
              else delete par[p[p.length - 1]];
            }
          }
          const json = JSON.stringify(o);
          let s;
          try {
            s = W.deserialize(json);
            W.dryRun(json);
          } catch (e) {
            if (e.damaged || e.newer || e.size || /Not a Coastwise save|too large/.test(e.message)) refusedN++;
            else bad.push('raw error: ' + e.message);
            continue;
          }
          try {
            for (let k = 0; k < W.TPD * W.DPM * 2; k++) W.tick(s);
            W.deserialize(W.serialize(s));
            played++;
          } catch (e) {
            bad.push('after loading: ' + e.message);
          }
        }
        check(
          !bad.length,
          `250 damaged saves: ${refusedN} refused with a message, ${played} played two months and saved cleanly, ${bad.length} misbehaved${bad.length ? ': ' + bad.slice(0, 3).join(' | ') : ''}`,
        );
      }
    },
  );

  await check.section(
    "Saves that cannot put text where the panels expect numbers, company names that come back as typed, Harbour board rewards earned only by your own ships, the closing balance in the cash history, simulation commands that refuse bad input before changing anything, and route estimates that keep a ship's round trip apart from its sailings.",
    async () => {
      // Saves that cannot put text where the panels expect numbers, company names that come back as typed, Harbour board
      // rewards earned only by your own ships, the closing balance in the cash history, simulation commands that refuse
      // bad input before changing anything, and route estimates that keep a ship's round trip apart from its sailings.
      const check = require('./lib/check.cjs');
      const S = require('./lib/sim.cjs'),
        W = S.sized(100);
      const months = (s, n) => {
        for (let k = 0; k < W.TPD * W.DPM * n; k++) W.tick(s);
      };

      // a company with a cargo route, two ships and a board request, saved
      function company() {
        const s = W.create(1, { sandbox: true }),
          c = s.suggest.cargo;
        const A = W.build(s, 'cargoterm', c.ax, c.ay).term,
          B = W.build(s, 'cargoterm', c.bx, c.by).term;
        W.build(s, 'depot', s.suggest.yx, s.suggest.yy);
        const r = W.createRoute(s, [A.id, B.id], c.ship).route;
        W.buyShip(s, r.id);
        W.buyShip(s, r.id);
        months(s, 2);
        return { s, A, B, r, farm: s.inds.find(o => o.id === c.ind) };
      }
      const base = company();
      const json = W.serialize(base.s);
      const refused = (what, edit) => {
        const o = JSON.parse(json);
        edit(o);
        let e = null;
        try {
          W.deserialize(JSON.stringify(o));
        } catch (x) {
          e = x;
        }
        check(e && e.damaged, `a save with ${what} is refused as damaged${e ? ': ' + e.message : ''}`);
      };

      // ---- the save boundary: stop orders, board requests and every field that should be a number
      check(W.deserialize(json).routes[0].orders.length === 2, 'a sound save with stop orders loads');
      const attr = '"><img src=x onerror=alert(1)>';
      refused("markup for a stop's maximum wait", o => {
        o.routes[0].orders[0].maxWait = attr;
      });
      refused('a stop wait of 0 days', o => {
        o.routes[0].orders[0].maxWait = 0;
      });
      refused('a stop wait of 61 days', o => {
        o.routes[0].orders[0].maxWait = 61;
      });
      refused('a stop wait of 2.5 days', o => {
        o.routes[0].orders[0].maxWait = 2.5;
      });
      refused('a full-load setting that is text', o => {
        o.routes[0].orders[0].full = 'yes';
      });
      refused('a cargo filter naming no cargo', o => {
        o.routes[0].orders[1].load = ['gold'];
      });
      refused('a cargo filter that is not a list', o => {
        o.routes[0].orders[1].unload = 'food';
      });
      refused('stop orders that are not a list', o => {
        o.routes[0].orders = { 0: {} };
      });
      refused('a request quantity that is markup', o => {
        o.requests[0].n = attr;
        o.requests[0].key = 'deliver';
      });
      refused('a request reward that is text', o => {
        o.requests[0].reward = '25000';
      });
      refused('a request for a cargo that does not exist', o => {
        o.requests[0].cargo = 'gold';
      });
      refused("a town's missed requests as text", o => {
        o.towns[0].misses = '<b>3</b>';
      });
      refused("a terminal's berths as text", o => {
        o.terms[0].berths = '2';
      });
      refused("a milestone record's units as text", o => {
        o.msLog = [{ title: 'Harbour line', at: '<i>500</i>', month: 3, playSec: 0 }];
      });
      refused("a ship's wait as text", o => {
        o.ships[0].wait = 'soon';
      });
      refused('text in the cash history', o => {
        o.history[0].money = '1e9';
      });
      refused('a ship state with markup', o => {
        o.ships[0].state = '<sail>';
      });
      refused('a field called __proto__', o => {
        o.towns[0] = JSON.parse('{"__proto__": {"x": 1}}');
      });
      const keep = W.deserialize(json);
      check(
        keep.money === base.s.money && keep.routes[0].orders[0].maxWait === 10,
        'refusing a damaged save leaves a good one loadable, unchanged',
      );
      // a sound save with legal edge values still loads
      {
        const o = JSON.parse(json);
        o.routes[0].orders[0] = { full: true, maxWait: 60, load: ['food'], unload: [] };
        o.routes[0].orders.pop();
        const t = W.deserialize(JSON.stringify(o));
        check(
          t.routes[0].orders.length === 2 &&
            t.routes[0].orders[0].maxWait === 60 &&
            t.routes[0].orders[1].maxWait === 10,
          'a 60-day wait and cargo filters load, and a missing stop order gets the default',
        );
      }

      // ---- names keep ordinary punctuation; only angle brackets and control characters go
      {
        const o = JSON.parse(json);
        o.companyName = 'Harbour & Sound';
        o.routes[0].name = 'O\'Neill "Express" – Bay';
        o.towns[0].name = 'Port <b>Evil</b>\u0007';
        const t = W.deserialize(JSON.stringify(o)),
          t2 = W.deserialize(W.serialize(t));
        check(
          t2.companyName === 'Harbour & Sound',
          'a company called Harbour & Sound comes back with its ampersand: ' + t2.companyName,
        );
        check(t2.routes[0].name === 'O\'Neill "Express" – Bay', 'a route name keeps its apostrophe and quotes');
        check(
          t2.towns[0].name === 'Port bEvil/b',
          'angle brackets and control characters are dropped from names: ' + t2.towns[0].name,
        );
        check(
          W.cleanName('Harbour & Sound <Ltd>', 28) === 'Harbour & Sound Ltd',
          'the Company name field applies the same rule as a save',
        );
      }

      // ---- the Harbour board pays for what your own ships carry
      {
        // rivals only: the four suggested terminals, no ship of yours, five years
        const s = W.create(1);
        for (const [t, x, y] of [
          ['paxterm', 44, 35],
          ['paxterm', 45, 82],
          ['cargoterm', 42, 14],
          ['cargoterm', 42, 82],
        ])
          W.build(s, t, x, y);
        months(s, 61);
        const paid = s.requestLog.filter(l => l.ok && /^(Carry|Start a passenger)/.test(l.text));
        check(
          s.ships.length === 0 && s.rivalShips.length > 0,
          `rival ships (${s.rivalShips.length}) serve the coast while the company has none`,
        );
        check(
          paid.length === 0,
          'with no ship of its own the company earns no carry or passenger-service reward: ' +
            JSON.stringify(paid.map(l => l.text)),
        );
      }
      {
        // your own ships: what they load is credited to the farm, and a carry request for it is met
        const { s, farm } = company();
        s.requests = [
          {
            text: `Carry 60% of ${farm.name}'s output for a month`,
            target: farm.id,
            reward: 25000,
            months: 10,
            id: 900,
            key: 'carry',
            deadline: s.month + 10,
            start: s.month,
          },
        ];
        let best = 0;
        for (let m = 0; m < 6 && s.requests.length; m++) {
          months(s, 1);
          best = Math.max(best, (farm.lastCarried || 0) / Math.max(1, farm.lastMade));
        }
        check(
          best >= 0.6 &&
            !s.requests.some(q => q.id === 900) &&
            s.requestLog.some(l => l.ok && l.text === `Carry 60% of ${farm.name}'s output for a month`),
          `the farm's output loaded by your ships counts (best month ${Math.round(best * 100)}%), and the carry request is met`,
        );
      }
      {
        // cargo left on the quay: admitted to your terminal, never loaded (the far stop unloads no food), never paid
        const { s, farm, r } = company();
        W.setOrder(s, r.id, 1, { unload: ['goods'] });
        for (const id of r.stops) W.setQuayLimit(s, id, W.QUAY_LIMITS.at(-1)); // room for all of it
        months(s, 2); // a month for what is aboard to be unloaded, and a whole month with nothing loaded
        s.requests = [
          {
            text: `Carry 60% of ${farm.name}'s output for a month`,
            target: farm.id,
            reward: 25000,
            months: 10,
            id: 901,
            key: 'carry',
            deadline: s.month + 10,
            start: s.month,
          },
        ];
        const logged = s.requestLog.length;
        months(s, 3);
        check(
          farm.lastMoved > 0 && (farm.lastCarried || 0) === 0,
          `food waits on the quay (${farm.lastMoved} t moved to it last month, none loaded)`,
        );
        check(
          s.requests.some(q => q.id === 901) &&
            !s.requestLog.slice(0, s.requestLog.length - logged).some(l => l.ok && l.text.includes(farm.name)),
          'cargo left on the quay does not meet a carry request',
        );
      }
      {
        // a passenger service: met by your ferry, not by a rival's
        const s = W.create(1, { sandbox: true }),
          g = W.mapGuarantees(s);
        const A = W.build(s, 'paxterm', g.route.a.x, g.route.a.y).term,
          B = W.build(s, 'paxterm', g.route.b.x, g.route.b.y).term;
        W.build(s, 'depot', s.suggest.yx, s.suggest.yy);
        const town = s.towns.find(t => W.catchment(s, A).towns.includes(t));
        s.requests = [
          {
            text: `Start a passenger service to ${town.name}`,
            target: town.id,
            reward: 20000,
            months: 10,
            id: 902,
            key: 'serveTown',
            deadline: s.month + 10,
            start: s.month,
          },
        ];
        months(s, 2);
        check(
          s.requests.some(q => q.id === 902),
          'terminals with no ferry do not meet a passenger-service request',
        );
        const r = W.createRoute(s, [A.id, B.id], 'coastferry').route;
        W.buyShip(s, r.id);
        months(s, 3);
        check(
          town.lastCarried > 0 && s.requestLog.some(l => l.ok && l.text.startsWith('Start a passenger')),
          `your ferry carries ${town.name}'s passengers (${town.lastCarried} last month) and meets the request`,
        );
      }

      // ---- the cash history is the closing balance, after the month's grants
      {
        const s = W.create(2);
        s.delivered = W.MILESTONES[0].at;
        const m0 = s.month;
        for (let k = 0; k < W.TPD * W.DPM * 2 && s.month < m0 + 1; k++) W.tick(s);
        const h = s.history[s.history.length - 1];
        check(
          s.milestone === 1 && s.last.grants >= W.MILESTONES[0].grant && h.money === Math.round(s.money),
          `the month's history records the cash after the $${W.MILESTONES[0].grant.toLocaleString()} grant: $${h.money.toLocaleString()} (balance $${Math.round(s.money).toLocaleString()})`,
        );
      }

      // ---- simulation commands refuse bad input before changing anything
      {
        const s = W.create(3),
          m = s.money,
          l = s.loan;
        for (const bad of [undefined, null, NaN, Infinity, -5000, 0, '25000', {}]) {
          const a = W.borrow(s, bad),
            b = W.repay(s, bad);
          check(
            !a.ok && !b.ok && s.money === m && s.loan === l,
            `borrow and repay refuse ${String(bad)} and leave cash and the loan alone`,
          );
        }
        check(
          W.borrow(s, 25000).ok && s.loan === 25000 && W.repay(s, 25000).ok && s.loan === 0,
          'a real amount still borrows and repays',
        );
        const g = W.mapGuarantees(s),
          A = W.build(s, 'paxterm', g.route.a.x, g.route.a.y).term,
          B = W.build(s, 'paxterm', g.route.b.x, g.route.b.y).term;
        let r,
          threw = null;
        try {
          r = W.createRoute(s, [A.id, B.id], 'zeppelin');
        } catch (e) {
          threw = e;
        }
        check(
          !threw && r && !r.ok && s.routes.length === 0,
          'a route for an unknown ship type is refused, not thrown: ' + (threw ? threw.message : r.msg),
        );
        try {
          r = W.createRoute(s, [A.id, 99999], 'coastferry');
        } catch (e) {
          threw = e;
        }
        check(!threw && !r.ok, 'a route to a terminal that does not exist is refused');
        check(
          W.estimateRoute(s, [A.id, B.id], 'zeppelin') === null,
          'an estimate for an unknown ship type is empty, not an error',
        );
      }

      // ---- estimates: a second ship sails as often again; it does not shorten anyone's round trip
      {
        const s = W.create(5),
          g = W.mapGuarantees(s);
        const A = W.build(s, 'paxterm', g.route.a.x, g.route.a.y).term,
          B = W.build(s, 'paxterm', g.route.b.x, g.route.b.y).term;
        const e1 = W.estimateRoute(s, [A.id, B.id], 'coastferry', 1),
          e2 = W.estimateRoute(s, [A.id, B.id], 'coastferry', 2);
        check(
          Math.abs(e1.roundDays - e2.roundDays) < 1e-9 &&
            Math.abs(e2.intervalDays - e1.roundDays / 2) < 1e-9 &&
            e1.intervalDays === e1.roundDays,
          `a round trip takes ${e1.roundDays.toFixed(1)} days with one ferry or two; two sail every ${e2.intervalDays.toFixed(1)} days`,
        );
      }

      // ---- connected waters kept up to date piece by piece match working them out from scratch
      {
        const s = W.create(4, { sandbox: true }),
          g = s.suggest;
        const same = (a, b) => {
          const f = new Map(),
            r = new Map();
          for (let i = 0; i < a.length; i++) {
            if (a[i] >= 0 !== b[i] >= 0) return false;
            if (a[i] < 0) continue;
            if (f.has(a[i]) ? f.get(a[i]) !== b[i] : r.has(b[i])) return false;
            f.set(a[i], b[i]);
            r.set(b[i], a[i]);
          }
          return true;
        };
        let n = 0,
          ok = true;
        for (let k = 0; k < 120; k++) {
          const x = g.ax + ((k * 7) % 31) - 15,
            y = g.ay + ((k * 11) % 31) - 15,
            tiles = W.rectTiles(x, y, x + 1 + (k % 3), y + (k % 2));
          const r = k % 3 ? W.dredge(s, tiles, k % 2 ? 2 : 3) : W.fill(s, tiles);
          if (!r.ok) continue;
          n++;
          const kept = [1, 2, 3].map(d => Int32Array.from(s.comp[d]));
          W.waterChanged(s, 0, 0, -1, -1, new Map()); // nothing changed: nothing to redo
          const fresh = {
            ...s,
            comp: [null, ...[1, 2, 3].map(() => new Int32Array(s.comp[1].length))],
            stepCost: [null, ...[1, 2, 3].map(() => new Float32Array(s.comp[1].length))],
          };
          W.recomputeComps(fresh);
          for (let d = 1; d <= 3; d++)
            if (!same(kept[d - 1], fresh.comp[d]) || !s.stepCost[d].every((v, i) => v === fresh.stepCost[d][i]))
              ok = false;
        }
        check(
          n > 40 && ok,
          `after ${n} rounds of dredging and building up land, the connected waters and step costs match a full recount for every ship size`,
        );
      }

      // ---- the erosion winter: the same coast and routes as before, measured once
      {
        const s = W.create(3, { sandbox: true, coast: 'fjords' });
        s.month = W.ERODE_FROM - 1;
        for (let k = 0; k < W.TPD * W.DPM * 26 && s.erode.length < 1; k++) W.tick(s);
        months(s, 13);
        const fresh = {
          ...s,
          comp: [null, ...[1, 2, 3].map(() => new Int32Array(s.comp[1].length))],
          stepCost: [null, ...[1, 2, 3].map(() => new Float32Array(s.comp[1].length))],
        };
        W.recomputeComps(fresh);
        const match = [1, 2, 3].every(
          d =>
            s.comp[d].every((v, i) => v >= 0 === fresh.comp[d][i] >= 0) &&
            s.stepCost[d].every((v, i) => v === fresh.stepCost[d][i]),
        );
        const lens = s.routes.every(r => Math.abs(r.len - (W.routeLen(s, r) || r.len)) < 1e-9);
        check(
          !s.batchWater && s.erode.length > 0 && match && lens,
          'after a winter of erosion the batch is closed, the waters match a full recount and every route is measured afresh',
        );
      }

      // ---- saves: depth and occupancy are worked out on loading, with the tiles that differ kept
      {
        const Big = S.sized(220);
        const raw = check.fixture('wakeline-v8-0.4');
        const a = Big.deserialize(raw),
          txt = Big.serialize(a),
          o = JSON.parse(txt),
          b = Big.deserialize(txt);
        let dd = 0,
          od = 0;
        for (let i = 0; i < a.depth.length; i++) {
          if (a.depth[i] !== b.depth[i]) dd++;
          if (a.occ[i] !== b.occ[i]) od++;
        }
        check(
          !o.depth && !o.occ && o.depthFix.length > 0 && dd === 0 && od === 0,
          `a save leaves out the depth and occupancy layers and gets them back exactly (${o.depthFix.length} depth corrections kept)`,
        );
        check(
          txt.length < raw.length * 0.8,
          `the save is smaller: ${Math.round(raw.length / 1024)} KB to ${Math.round(txt.length / 1024)} KB`,
        );
        const bad = JSON.parse(txt);
        bad.depthFix = [[-1, 3]];
        let e = null;
        try {
          Big.deserialize(JSON.stringify(bad));
        } catch (x) {
          e = x;
        }
        check(e && e.damaged, 'a depth correction off the map is refused');
      }

      // ---- a running company with rivals saves and loads without the save changing
      {
        const s = W.create(2);
        const g = s.suggest;
        const A = W.build(s, 'paxterm', g.ax, g.ay).term,
          B = W.build(s, 'paxterm', g.bx, g.by).term;
        W.build(s, 'depot', g.yx, g.yy);
        W.buyShip(s, W.createRoute(s, [A.id, B.id], g.ship).route.id);
        months(s, 30);
        const a = W.serialize(s),
          b = W.serialize(W.deserialize(a));
        check(
          s.rivals.some(rv => rv.routes.length) && a === b,
          `a company with ${s.rivalShips.length} rival ships is saved the same after loading`,
        );
      }

      // ---- new rival ships start where they are recorded, in a berth or the queue, and nothing jumps
      {
        const s = W.create(2);
        const g = s.suggest;
        const A = W.build(s, 'paxterm', g.ax, g.ay).term,
          B = W.build(s, 'paxterm', g.bx, g.by).term;
        W.build(s, 'depot', g.yx, g.yy);
        const r = W.createRoute(s, [A.id, B.id], g.ship).route;
        for (let k = 0; k < 3; k++) W.buyShip(s, r.id);
        let worst = 0,
          where = '',
          starts = 0,
          misplaced = 0;
        const seen = new Set(s.rivalShips.map(x => x.id));
        for (let k = 0; k < W.TPD * W.DPM * 36; k++) {
          const at = new Map([...s.ships, ...s.rivalShips].map(x => [x.id, [x.x, x.y]]));
          W.tick(s);
          for (const sh of s.rivalShips)
            if (!seen.has(sh.id)) {
              seen.add(sh.id);
              starts++;
              const rt = s.rivals.find(v => v.id === sh.owner).routes.find(q => q.id === sh.route),
                t = W.termById(s, rt.stops[sh.si]);
              if (
                Math.hypot(sh.x - ((t.berth % W.N) + 0.5), sh.y - (((t.berth / W.N) | 0) + 0.5)) > 0.01 ||
                !(t.docked.includes(sh.id) || t.queue.includes(sh.id))
              )
                misplaced++;
            }
          for (const sh of [...s.ships, ...s.rivalShips]) {
            const p = at.get(sh.id);
            if (!p || sh.seized) continue;
            const j = Math.hypot(sh.x - p[0], sh.y - p[1]);
            if (j > worst) {
              worst = j;
              where = `${sh.name} (${sh.state})`;
            }
          }
        }
        check(
          starts > 0 && misplaced === 0,
          `${starts} new rival ships each start at the stop they are recorded at, docked or queued there`,
        );
        check(
          worst < 1.5,
          `no ship moves more than a tile and a half in one tick, joining or leaving a queue included (worst ${worst.toFixed(2)}, ${where})`,
        );
      }

      // ---- the rest of the commands refuse bad input instead of failing
      {
        const s = W.create(1, { sandbox: true }),
          g = s.suggest,
          m = s.money;
        const tries = [
          ['dredge', [W.rectTiles(40, 40, 41, 41), 7]],
          ['dredge', [null, 2]],
          ['build', ['castle', g.ax, g.ay]],
          ['build', ['paxterm', 1.5, 2]],
          ['fill', [null]],
          ['fill', ['tiles']],
        ];
        const out = tries.map(([f, a]) => {
          try {
            const r = W[f](s, ...a);
            return r && r.ok === false ? 'refused' : 'accepted';
          } catch (e) {
            return 'threw ' + e.message;
          }
        });
        check(
          out.every(x => x === 'refused') && s.money === m,
          'dredging to an unknown depth, building an unknown kind or off the grid, and building up no tiles are refused: ' +
            out.join(', '),
        );
      }

      // ---- the path cache only ever holds what a fresh search would find, so a saved and loaded game sails the same
      {
        const s = W.create(3, { sandbox: true, coast: 'fjords' }),
          g = s.suggest;
        const A = W.build(s, 'paxterm', g.ax, g.ay).term,
          B = W.build(s, 'paxterm', g.bx, g.by).term;
        W.build(s, 'depot', g.yx, g.yy);
        const r = W.createRoute(s, [A.id, B.id], g.ship).route;
        for (let k = 0; k < 3; k++) W.buyShip(s, r.id);
        // courses between many pairs of water tiles round the route, besides the ships' own
        const water = [];
        for (let i = 0; i < W.N * W.N; i += 37) if (s.depth[i] > 1) water.push(i);
        const warm = () => {
          for (let k = 0; k + 1 < water.length && k < 120; k += 2) W.findPath(s, water[k], water[k + 1], 1 + (k % 3));
        };
        const stale = () => {
          let n = 0;
          for (const e of s.pathCache.values()) {
            const p = W.findPath({ ...s, pathCache: new Map() }, e.from, e.to, e.d);
            if ((p ? Array.from(p).join() : '') !== (e.p ? Array.from(e.p).join() : '')) n++;
          }
          return n;
        };
        let worst = 0,
          changes = 0;
        months(s, 1);
        warm();
        for (let k = 0; k < 40; k++) {
          // dig and fill near the route (some of it only changes how slow the water is), and let silt work on it
          const x = g.ax + ((k * 7) % 17) - 8,
            y = g.ay + ((k * 5) % 17) - 8,
            tiles = W.rectTiles(x, y, x + 1, y);
          const res = k % 4 === 3 ? W.fill(s, tiles) : W.dredge(s, tiles, k % 2 ? 2 : 3);
          if (res.ok) changes++;
          for (let t = 0; t < W.TPD * 3; t++) W.tick(s);
          for (let m = 0; m < 2; m++) {
            s.stormMonth = true;
            W.siltMonth(s);
          }
          worst = Math.max(worst, stale());
          warm();
        }
        check(
          changes > 10 && worst === 0 && s.pathCache.size > 0,
          `after ${changes} changes to the water and months of silt, every cached course (${s.pathCache.size}) is the one a fresh search finds`,
        );
        const a = W.deserialize(W.serialize(s));
        let b = W.deserialize(W.serialize(s));
        for (let t = 0; t < 1500; t++) {
          W.tick(a);
          W.tick(b);
          if (t % 7 === 6) b = W.deserialize(W.serialize(b));
        }
        check(
          W.serialize(a) === W.serialize(b),
          'the same company run on, and saved and loaded every 7 ticks, is identical after 1,500 ticks',
        );
      }

      // ---- coast guard ships drop a port that is gone
      {
        const s = W.create(1, { sandbox: true }),
          g = s.suggest;
        const A = W.build(s, 'paxterm', g.ax, g.ay).term,
          B = W.build(s, 'paxterm', g.bx, g.by).term;
        W.build(s, 'depot', g.yx, g.yy);
        W.buyGuard(s, 'cutter', { posts: [A.id, B.id] });
        const gd = s.guards[0];
        for (let t = 0; t < 30; t++) W.tick(s);
        W.demolish(s, A.id);
        const one = gd.posts.join();
        W.demolish(s, B.id);
        check(
          one === String(B.id) && !gd.posts.length && gd.mode === 'patrol',
          'a coast guard ship drops a demolished port at once, and patrols when it has none left',
        );
      }

      // ---- the rival search passes over pairs that cannot pay without changing what it finds
      {
        const Big = S.sized(220);
        const s = Big.deserialize(check.fixture('wakeline-v10-0.4'));
        s.money = 1e7;
        const near = (type, o) => {
          for (let r = 1; r <= 4; r++)
            for (let dy = -r; dy <= r; dy++)
              for (let dx = -r; dx <= r; dx++)
                if (!Big.placeCheck(s, type, o.x + dx, o.y + dy)) return Big.build(s, type, o.x + dx, o.y + dy);
          return null;
        };
        for (const o of s.towns.filter(t => Big.owns(s, t.x, t.y)).slice(0, 8)) near('paxterm', o);
        for (const o of s.inds.filter(q => Big.owns(s, q.x, q.y)).slice(0, 8)) near('cargoterm', o);
        const mine = s.terms.filter(t => !t.builtin && t.type !== 'depot'),
          brute = [];
        for (const a of mine)
          for (const b of mine) {
            if (a.id >= b.id || a.type !== b.type) continue;
            const ca = Big.catchment(s, a),
              cb = Big.catchment(s, b);
            if (ca.towns.some(t => cb.towns.includes(t)) || ca.inds.some(o => cb.inds.includes(o))) continue;
            if (s.rivals.some(rv => rv.routes.some(r => r.stops.includes(a.id) && r.stops.includes(b.id)))) continue;
            const type = Big.rivalShipType(s, a, b, a.type === 'paxterm' ? 'pax' : 'cargo'),
              p = Big.findPath(s, a.berth, b.berth, Big.SHIPS[type].draft);
            if (!p) continue;
            const len = Big.pathLength(p);
            if (len < 8) continue;
            const profit = Big.rivalEstimate(s, a, ca, b, cb, type, len);
            if (profit > 0) brute.push([a.id, b.id, type, len, profit]);
          }
        brute.sort((x, y) => y[4] - x[4]);
        const got = Big.rivalCandidates(s).map(c => [c.a.id, c.b.id, c.type, c.len, c.score]);
        check(
          mine.length >= 8 && JSON.stringify(got) === JSON.stringify(brute),
          `with ${mine.length} terminals the rival search finds exactly the services a search of every pair finds (${got.length})`,
        );
      }

      // ---- mostly empty layers are saved as their marked tiles
      {
        const Big = S.sized(220);
        const raw = check.fixture('wakeline-v10-0.4');
        const a = Big.deserialize(raw),
          txt = Big.serialize(a),
          o = JSON.parse(txt),
          b = Big.deserialize(txt);
        const layers = ['dredged', 'rapid', 'reef', 'stack', 'trees', 'tideAmp', 'kind', 'expo', 'hc'];
        check(
          ['dredged', 'rapid', 'reef', 'stack'].every(k => o[k].s) &&
            layers.every(k => a[k].every((v, i) => v === b[k][i])),
          `the dredged, rapids, reef and stack layers are saved as marked tiles and come back exactly; the save is ${Math.round(txt.length / 1024)} KB (was ${Math.round(raw.length / 1024)} KB)`,
        );
        for (const bad of [[-1, 1], [5, 300], [5]]) {
          const q = JSON.parse(txt);
          q.stack = { t: 'Uint8Array', s: bad };
          let e = null;
          try {
            Big.deserialize(JSON.stringify(q));
          } catch (x) {
            e = x;
          }
          check(e && e.damaged, 'a marked-tile layer with ' + JSON.stringify(bad) + ' is refused');
        }
      }

      // ---- a service a rival closed for losing money is not opened again for ten years
      {
        const Big = S.sized(220);
        const s = Big.deserialize(check.fixture('wakeline-v10-0.4'));
        s.money = 1e7;
        const near = (type, o) => {
          for (let r = 1; r <= 4; r++)
            for (let dy = -r; dy <= r; dy++)
              for (let dx = -r; dx <= r; dx++)
                if (!Big.placeCheck(s, type, o.x + dx, o.y + dy)) return Big.build(s, type, o.x + dx, o.y + dy);
          return null;
        };
        for (const o of s.towns.filter(t => Big.owns(s, t.x, t.y)).slice(0, 8)) near('paxterm', o);
        const c = Big.rivalCandidates(s)[0];
        if (!s.rivals.length)
          s.rivals.push({
            id: -9,
            name: 'Test Lines',
            color: '#888888',
            routes: [],
            money: 1e6,
            delivered: 0,
            lastDelivered: 0,
            monthDelivered: 0,
          });
        const rv = s.rivals[0],
          id = s.nextId++;
        rv.routes.push({
          id,
          owner: rv.id,
          stops: [c.a.id, c.b.id],
          shipType: c.type,
          name: 'Losing service',
          income: 0,
          cost: 5000,
          lastIncome: 0,
          yearProfit: -60000,
          months: Big.RIVAL_COMMIT + 1,
          len: c.len,
          expect: 1,
          hist: Array(11).fill(-5000),
        });
        const pair = x => (x.a.id === c.a.id && x.b.id === c.b.id) || (x.a.id === c.b.id && x.b.id === c.a.id);
        Big.rivalsMonthly(s);
        const closed = !rv.routes.some(r => r.id === id),
          shunned = !Big.rivalCandidates(s).some(pair);
        s.month += 121;
        const back = Big.rivalCandidates(s).some(pair);
        check(
          c && closed && shunned && back,
          `a rival service closed for losing money (${c.a.name} – ${c.b.name}) is passed over by every line for ten years, then considered again`,
        );
        const t = JSON.parse(Big.serialize(s));
        t.rivalShun = [[1, 2, 'x']];
        let e = null;
        try {
          Big.deserialize(JSON.stringify(t));
        } catch (x) {
          e = x;
        }
        check(e && e.damaged, 'an unreadable memory of failed services is refused');
      }

      // ---- the Harbour board asks only for growth a town can reach
      {
        const s = W.create(2);
        for (const t of s.towns) t.pop = t.id % 2 ? 26000 : 20000;
        s.requests = [];
        let n = 0,
          bad = 0;
        for (let m = 0; m < 48; m++) {
          months(s, 1);
          for (const r of s.requests)
            if (r.key === 'growTown') {
              n++;
              if (r.goal > 30000) bad++;
            }
        }
        check(
          n > 0 && bad === 0,
          `growth requests go only to towns that can reach their goal below 30,000 (${n} seen, none above)`,
        );
      }
      {
        // full passenger service alone adds 0.9% a month: enough, at every size, to meet the goal within the 18 months given
        let slow = [0];
        for (let pop = 100; pop <= 27000; pop++) {
          const goal = W.growGoal({ pop });
          let p = pop,
            m = 0;
          while (p < goal && m < 99) {
            p = Math.round(p * 1.009);
            m++;
          }
          if (m > slow[0]) slow = [m, pop, goal];
        }
        check(
          slow[0] <= 16,
          `a town with full passenger service can always meet its growth goal (the slowest, ${slow[1]} to ${slow[2]} people, in ${slow[0]} of 18 months)`,
        );
      }

      // ---- the board asks for a producer's output only when a ship could take it to a buyer on your land
      {
        const B = W.sized(220);
        let asked = 0;
        const bad = [];
        for (const [seed, coast] of [
          [1, 'delta'],
          [2, 'delta'],
          [4, 'archipelago'],
          [6, 'fjords'],
        ]) {
          const s = B.create(seed, { coast }),
            seen = new Set();
          for (let m = 0; m < 60; m++) {
            for (let k = 0; k < B.TPD * B.DPM; k++) B.tick(s);
            for (const r of s.requests)
              if (r.key === 'carry' && !seen.has(r.id)) {
                seen.add(r.id);
                asked++;
                const o = s.inds.find(i => i.id === r.target);
                if (!B.canSell(s, o)) bad.push(o.name);
              }
          }
        }
        const s = B.create(1),
          o = s.inds.find(i => i.type === 'farm' && B.owns(s, i.x, i.y)),
          mine = s.inds.find(i => i.type === 'mine' && B.owns(s, i.x, i.y)),
          was = [B.canSell(s, o), B.canSell(s, mine)];
        s.inds = s.inds.filter(i => !(B.IND[i.type].accepts || []).includes('ore'));
        const noBuyer = B.canSell(s, mine),
          farm = s.inds.indexOf(o);
        for (const d of [1, 2, 3]) s.comp[d].fill(-1); // no water a ship could use
        const cutOff = s.inds[farm] === o && B.canSell(s, o);
        check(
          asked > 0 && !bad.length,
          `every one of ${asked} requests to carry a producer's output had a buyer in reach${bad.length ? ', except ' + bad.join(', ') : ''}`,
        );
        check(
          was[0] && was[1] && !noBuyer && !cutOff,
          'a mine with no smelter or factory on your land is not asked for, nor a farm whose water reaches no buyer',
        );
      }

      // ---- a stop that loads nothing does not wait for a full load
      {
        const s = W.create(1, { sandbox: true }),
          g = s.suggest;
        const A = W.build(s, 'paxterm', g.ax, g.ay).term,
          B = W.build(s, 'paxterm', g.bx, g.by).term;
        W.build(s, 'depot', g.yx, g.yy);
        const r = W.createRoute(s, [A.id, B.id], g.ship).route;
        W.buyShip(s, r.id);
        const res = W.setOrder(s, r.id, 0, { full: true, maxWait: 60, load: [] });
        r.orders[0].full = true; // as an older save may hold it
        months(s, 4);
        check(
          res.ok && /loads nothing/.test(res.msg) && s.ships[0].trips >= 8,
          `a full-load wait at a stop that loads nothing is refused with a reason, and a ship given that order in an old save keeps sailing (${s.ships[0].trips} calls in four months)`,
        );
      }
    },
  );

  await check.section(
    'Saves that contradict themselves: shared ids, half tiles, ships and land that are not there, endings out of order, an unknown map size',
    async () => {
      const W = require('./lib/sim.cjs').sized(220);
      const s0 = W.create(8, { open: true }),
        g = s0.suggest;
      const a = W.build(s0, 'paxterm', g.ax, g.ay).term,
        b = W.build(s0, 'paxterm', g.bx, g.by).term;
      W.build(s0, 'depot', g.yx, g.yy);
      W.buyShip(s0, W.createRoute(s0, [a.id, b.id], g.ship).route.id);
      for (let k = 0; k < W.TPD * W.DPM * 2; k++) W.tick(s0);
      const base = W.serialize(s0),
        reg = W.serialize(W.create(8));
      const edit = (f, from = base) => {
        const o = JSON.parse(from);
        f(o);
        return JSON.stringify(o);
      };
      const refused = (json, re, what) => {
        let msg = null,
          flagged = false;
        try {
          W.deserialize(json);
          W.dryRun(json);
        } catch (e) {
          msg = e.message;
          flagged = !!e.damaged;
        }
        check(msg && flagged && re.test(msg), what + ': ' + (msg || 'it loaded'));
      };
      refused(
        edit(o => {
          o.towns[1].id = o.towns[0].id;
        }),
        /share an id/,
        'two towns with one id are refused',
      );
      refused(
        edit(o => {
          o.towns[0].x += 0.5;
        }),
        /tile of the map/,
        'a town at x + 0.5 is refused',
      );
      refused(
        edit(o => {
          o.towns[0].x = -1;
        }),
        /tile of the map/,
        'a town at x = -1 is refused (fixed things stand on the map, not in the margin ships may cross)',
      );
      refused(
        edit(o => {
          o.inds[0].x = 220;
        }),
        /tile of the map/,
        'an industry at x = 220 is refused',
      );
      refused(
        edit(o => {
          o.terms[0].y = 221;
        }),
        /tile of the map/,
        'a terminal at y = 221 is refused',
      );
      refused(
        edit(o => {
          o.inds[0].id = o.towns[0].id;
        }),
        /share an id/,
        "an industry with a town's id is refused (they are numbered from one counter)",
      );
      refused(
        edit(o => {
          o.regions.owned = [];
        }, reg),
        /lost the home coast/,
        'land with no regions at all is refused (nothing could ever be bought)',
      );
      refused(
        edit(o => {
          o.gameOver = true;
          o.ending = { kind: 'bank', month: -1 };
        }),
        /outside its own lifetime/,
        'an ending dated month -1 is refused',
      );
      refused(
        edit(o => {
          o.delivered = 600000;
          o.won = { month: -12, score: 0 };
        }),
        /outside the company's lifetime/,
        'a shipping empire dated month -12 is refused (it scored as a year-0 empire)',
      );
      refused(
        edit(o => {
          o.scenario = { id: 'ferry', done: true, failed: false, start: 0, streak: 0 };
        }),
        /won without its goal met/,
        'a Ferry company win with no passengers carried is refused',
      );
      refused(
        edit(o => {
          o.scenario = { id: 'oil', done: false, failed: true, start: 0, streak: 0 };
        }),
        /lost before its time was up/,
        'an Oil boom loss in its first month is refused',
      );
      refused(
        edit(o => {
          o.scenario = { id: 'leader', done: false, failed: false, start: 0, streak: 40 };
        }),
        /more months than it has run/,
        'a market-leader run longer than the scenario is refused',
      );
      check(
        !(
          'other' in
          W.deserialize(
            edit(o => {
              o.cargoTotals.other = 10;
            }),
          ).cargoTotals
        ),
        'a total for a cargo the game does not have is left behind',
      );
      refused(
        edit(o => {
          o.terms[0].berth = 220 * 220 + 1;
        }),
        /berth is off the map/,
        'a berth past the last tile is refused',
      );
      refused(
        edit(o => {
          o.terms[0].docked.push(987654);
        }),
        /ship that is not there/,
        'a terminal that lists a ship that is not there is refused',
      );
      refused(
        edit(o => {
          o.regions.owned.push('zz');
        }, reg),
        /region this map does not have/,
        'an unknown region among the land owned is refused',
      );
      refused(
        edit(o => {
          o.regions.owned.push(o.regions.owned[0]);
        }, reg),
        /region this map does not have/,
        'the same region owned twice is refused',
      );
      {
        // land bought outward: two regions in a row load; the far one alone, or a count of purchases that does not match, does not
        const L = W.create(8);
        L.money = 1e8;
        const first = ['e', 'w', 'n', 's'].find(id => W.buyRegion(L, id).ok);
        const grown = W.serialize(L),
          g0 = JSON.parse(grown);
        let ok;
        try {
          W.deserialize(grown);
          ok = true;
        } catch (e) {
          ok = e.message;
        }
        check(
          first && ok === true && g0.regions.owned.length === 2 && g0.regions.bought === 1,
          `land bought beside the home coast loads (${g0.regions.owned.join(', ')}): ${ok}`,
        );
        refused(
          edit(o => {
            o.regions.bought = 0;
          }, grown),
          /land bought does not match/,
          'a count of land bought that does not match the land owned is refused (it sets the next price)',
        );
        const far = W.REGION_GRID.find(
          id => id !== 'c' && id !== first && !g0.regions.owned.includes(id) && !['e', 'w', 'n', 's'].includes(id),
        );
        refused(
          edit(o => {
            o.regions.owned = ['c', far];
            o.regions.bought = 1;
          }, reg),
          /not one piece/,
          `a region owned with nothing between it and the home coast (${far}) is refused`,
        );
      }
      refused(
        edit(o => {
          o.won = { month: o.month + 12, seen: false };
        }),
        /shipping empire/,
        'a shipping empire dated next year is refused',
      );
      refused(
        edit(o => {
          o.won = { month: 0, seen: false };
        }),
        /not built/,
        'a shipping empire with 600,000 units still to carry is refused',
      );
      refused(
        edit(o => {
          o.ending = { kind: 'retired', month: 0, score: 9000 };
        }),
        /does not match/,
        'a retirement on a company still running is refused',
      );
      refused(
        edit(o => {
          o.ending = { kind: 'retired', month: 1, score: 9000 };
          o.gameOver = true;
        }),
        /did not allow/,
        'a retirement in year 1 with no shipping empire is refused',
      );
      refused(
        edit(o => {
          o.cargoTotals.fish = -5;
        }),
        /below zero/,
        'a negative fish total is refused',
      );
      refused(
        edit(o => {
          o.nextId = 7;
        }),
        /already in use/,
        'a next id below the ids in use is refused (the next thing built would share one)',
      );
      refused(
        edit(o => {
          o.challenges = 7;
        }),
        /challenges/,
        'challenges that are a number are refused (they stopped the month end when one was met)',
      );
      refused(
        edit(o => {
          o.N = 300;
        }),
        /map size this version does not have/,
        'a save for a 300 × 300 map is refused as damaged, with no reload asked for',
      );
      refused(
        edit(o => {
          o.N = 'x';
        }),
        /map size this version does not have/,
        'a save whose map size is text is refused',
      );
      // ---- names every object is born with are not kinds of anything
      for (const name of ['constructor', 'toString', 'hasOwnProperty']) {
        refused(
          edit(o => {
            o.inds[0].type = name;
          }),
          /unknown kind/,
          `an industry of type ${name} is refused`,
        );
        refused(
          edit(o => {
            o.terms[0].type = name;
          }),
          /unknown kind/,
          `a terminal of type ${name} is refused`,
        );
        refused(
          edit(o => {
            o.ships[0].type = name;
          }),
          /unknown kind/,
          `a ship of type ${name} is refused`,
        );
        refused(
          edit(o => {
            o.routes[0].shipType = name;
          }),
          /bad id or ship/,
          `a route for a ${name} is refused`,
        );
        refused(
          edit(o => {
            o.routes[0].orders[0].load = [name];
          }),
          /cargo that does not exist/,
          `a stop order for ${name} is refused`,
        );
        refused(
          edit(o => {
            o.ships[0].cargo = [{ c: name, amt: 1 }];
          }),
          /cargo is unreadable/,
          `a ship carrying ${name} is refused`,
        );
        refused(
          edit(o => {
            o.scenario = { id: name, done: false, failed: false, start: 0, streak: 0 };
          }),
          /scenario this version does not have/,
          `a scenario called ${name} is refused`,
        );
        refused(
          edit(o => {
            o.requests = [{ id: 1, key: name, text: 'x', reward: 1, deadline: 9 }];
          }),
          /kind the game does not have/,
          `a board request of kind ${name} is refused`,
        );
        check(
          W.coastOf({ coast: name }) === 'classic' &&
            W.deserialize(
              edit(o => {
                o.coast = name;
              }),
            ).coast === 'classic',
          `a coast called ${name} opens as the mixed coast`,
        );
      }
      // ---- the two counters
      for (const v of [Number.MAX_SAFE_INTEGER, 1e300, 1e12 + 1])
        refused(
          edit(o => {
            o.nextId = v;
          }),
          /next new thing/,
          `a next id of ${v} is refused (adding one to it would soon change nothing)`,
        );
      for (const v of [-1, 1.5, Number.MAX_SAFE_INTEGER, true, {}])
        refused(
          edit(o => {
            o.reqSeq = v;
          }),
          /board request would get/,
          `a board request count of ${JSON.stringify(v)} is refused`,
        );
      {
        const json = edit(o => {
            delete o.reqSeq;
            o.requests = [
              {
                id: 7,
                key: 'growTown',
                target: o.towns[0].id,
                goal: 9e5,
                text: 'x',
                reward: 1,
                months: 18,
                deadline: 40,
                start: 0,
              },
            ];
          }),
          s = W.deserialize(json);
        check(
          s.reqSeq === 8 && W.dryRun(json),
          'a save with no count of board requests goes on from the ones it holds',
        );
      }
      // ---- more of anything than the game could run
      const many = (list, n) => o => {
        const one = o[list][0];
        for (let k = 0; o[list].length < n; k++) o[list].push({ ...one, id: o.nextId++ });
      };
      for (const [list, n, name] of [
        ['towns', 501, 'towns'],
        ['inds', 501, 'industries'],
        ['terms', 2001, 'terminals'],
        ['ships', 2001, 'ships'],
      ])
        refused(
          edit(many(list, n)),
          new RegExp('more ' + name + ' than the game can hold'),
          `a save with ${n.toLocaleString()} ${name} is refused`,
        );
      refused(
        edit(o => {
          o.history = Array(1001).fill({ m: 0, money: 0 });
        }),
        /more history/,
        'and one with 1,001 months of history',
      );
      refused(
        edit(o => {
          o.terms[0].queue = Array(3001).fill(1);
        }),
        /more queue/,
        'and one with an overlong list inside a terminal',
      );
      refused(
        edit(o => {
          for (let k = 0; k < 3001; k++) o.towns[0].served['c' + k] = 1;
        }),
        /more fields/,
        'and one with thousands of fields on a town',
      );
      for (const n of check.fixtureNames()) {
        const o = JSON.parse(check.fixture(n));
        for (const [k, max] of Object.entries(W.LIST_MAX))
          if (Array.isArray(o[k]) && k !== 'iceOpen' && o[k].length > max / 4 && max < 40000)
            check(false, `${n} holds ${o[k].length} ${k}, over a quarter of the limit of ${max}`);
      }
      {
        // padding inside the company's own things is left behind, however much of it there is
        const s = W.deserialize(
          edit(o => {
            for (const t of o.towns) {
              t.junk = Array(3000).fill(1);
              t.served.extra = { a: 1 };
            }
          }),
        );
        check(
          !/junk|extra/.test(W.serialize(s)),
          'values under names the game does not know, inside a town or its tallies, are left behind',
        );
        refused(
          edit(o => {
            const r = { ...o.rivals[0], routes: o.rivals[0] ? o.rivals[0].routes : [] };
            if (!r.routes.length) {
              o.rivals = [
                { id: -1, name: 'X', color: '#111111', money: 1, routes: [{ ...o.routes[0], id: o.nextId++, fee: 9 }] },
              ];
            } else o.rivals[0].routes[0].fee = 9;
          }),
          /dock fee a rival service agreed/,
          'a dock fee the game does not have is refused',
        );
        // every name used inside a company in play is one the reader knows
        const odd = new Set(),
          names = (v, d) => {
            if (Array.isArray(v)) v.forEach(x => names(x, d));
            else if (v && typeof v === 'object')
              for (const k in v) {
                if (
                  d &&
                  !/^-?\d+$/.test(k) &&
                  !W.KNOWN.has(k) &&
                  !W.SAVED.has(k) &&
                  !W.CARGO[k] &&
                  !W.CHALLENGES.some(c => c.id === k) &&
                  !W.GUIDE.some(q => q.id === k)
                )
                  odd.add(k);
                names(v[k], d + 1);
              }
          };
        for (const n of check.fixtureNames()) names(JSON.parse(check.fixture(n)), 0);
        for (const s of [W.create(3), W.create(5, { coast: 'ice' })]) {
          for (let k = 0; k < W.TPD * W.DPM * 40; k++) W.tick(s);
          names(JSON.parse(W.serialize(s)), 0);
        }
        check(
          odd.size === 0,
          'every field name in the fixtures and in companies in play is one the reader knows' +
            (odd.size ? ': not ' + [...odd].join(', ') : ''),
        );
      }
      // ---- fields the game does not know are left behind, and every field it does know is kept
      {
        const back = JSON.parse(
          W.serialize(
            W.deserialize(
              edit(o => {
                o.padding = Array(2000).fill(123456);
                o.extra = { a: 1 };
              }),
            ),
          ),
        );
        check(!('padding' in back) && !('extra' in back), 'a field the game does not know is not written back');
        check(W.serialize(W.deserialize(base)) === base, 'and a save with none comes back the same, byte for byte');
        const lost = new Set();
        for (const s of [
          W.create(3),
          W.create(5, { sandbox: true, coast: 'ice' }),
          W.create(7207, { scenario: 'oil' }),
          W.create(8, { open: true }),
        ]) {
          for (let k = 0; k < W.TPD * W.DPM * 30; k++) W.tick(s);
          for (const k of Object.keys(s)) if (!W.SAVED.has(k) && !W.NOT_SAVED.has(k)) lost.add(k);
        }
        const src =
          require('fs').readFileSync(require('path').join(__dirname, '..', 'sim.js'), 'utf8') +
          require('fs').readFileSync(require('path').join(__dirname, '..', 'ui.js'), 'utf8');
        for (const m of src.matchAll(/(?<![\w.$])s\.([a-zA-Z]\w*) = (?!=)/g))
          if (!W.SAVED.has(m[1]) && !W.NOT_SAVED.has(m[1])) lost.add(m[1]);
        check(
          lost.size === 0,
          'every field of a company in play, and every one the code sets, is listed as saved or worked out again' +
            (lost.size ? ': not ' + [...lost].join(', ') : ''),
        );
      }
      // ---- a scenario begun when its deadline was longer keeps it
      {
        const json = check.fixture('oil-boom-month-30'),
          s = W.deserialize(json),
          st = W.scenarioStatus(s);
        check(
          st.monthsLeft === 18 && !st.failed && /within four years/.test(st.brief),
          `an Oil boom begun with 48 months still has ${st.monthsLeft} left in its 30th`,
        );
        for (let k = 0; k < W.TPD * W.DPM * 17; k++) W.tick(s);
        const late = W.deserialize(W.serialize(s));
        const open = !late.scenario.failed;
        for (let k = 0; k < W.TPD * W.DPM; k++) W.tick(late);
        check(open && late.scenario.failed && late.month === 48, 'and is decided at the end of its 48th month');
        check(W.create(7207, { scenario: 'oil' }).scenario.months === 24, 'a new one has 24');
        refused(
          edit(o => {
            o.scenario.months = 9000;
          }, json),
          /deadline the game never gave/,
          'a made-up deadline is refused',
        );
      }
      // ---- what each month of a company's cash history notes about its deliveries
      check(
        JSON.parse(base).history.some(h => h.moved > 0),
        'the cash history notes the units delivered each month',
      );
      // a rival ship and a coast guard ship, made by playing, then altered
      const grown = (() => {
        const s = W.create(3),
          q = s.suggest;
        const A = W.build(s, 'paxterm', q.ax, q.ay).term,
          B = W.build(s, 'paxterm', q.bx, q.by).term;
        W.build(s, 'depot', q.yx, q.yy);
        W.buyShip(s, W.createRoute(s, [A.id, B.id], q.ship).route.id);
        s.money += 2e6;
        W.buyGuard(s, 'tender', { posts: [A.id, B.id] });
        for (let k = 0; k < W.TPD * W.DPM * 30 && !(s.rivalShips || []).length; k++) W.tick(s);
        return W.serialize(s);
      })();
      const go = JSON.parse(grown);
      check(
        go.rivalShips.length > 0 && go.guards.length > 0,
        `the grown company has rival ships (${go.rivalShips.length}) and a coast guard ship (${go.guards.length}) to alter`,
      );
      if (go.rivalShips.length)
        refused(
          edit(o => {
            o.rivalShips[0].owner = 7;
          }, grown),
          /rival ship belongs/,
          'a rival ship owned by no rival line is refused',
        );
      if (go.guards.length)
        refused(
          edit(o => {
            o.guards[0].missed = [];
          }, grown),
          /coast guard ship has a bad missed/,
          'a coast guard ship whose tally is a list is refused',
        );
      let ok;
      try {
        W.deserialize(grown);
        W.dryRun(grown);
        ok = true;
      } catch (e) {
        ok = e.message;
      }
      check(ok === true, 'the unaltered grown company still loads: ' + ok);
    },
  );

  await check.section(
    'Pirate boats waiting at a lock: three saves from a played company (seed 7, months 56, 57 and 120) open and pass their trial month; a boat that is not there, or a pirate at a terminal, is still refused',
    async () => {
      const W = require('./lib/sim.cjs').sized(220);
      for (const m of [56, 57, 120]) {
        const json = check.fixture('pirate-in-lock-queue-month-' + m),
          o = JSON.parse(json);
        const pirates = new Set(o.pirates.map(p => p.id)),
          queued = o.locks.flatMap(l => l.queue).filter(id => pirates.has(id));
        let err = null;
        try {
          W.deserialize(json);
          W.dryRun(json);
        } catch (e) {
          err = e.message;
        }
        check(
          !err,
          `month ${m}${queued.length ? ` (pirate ${queued.join(', ')} waiting at a lock)` : ' (the month before a pirate queues)'} opens and plays its trial month: ${err || 'yes'}`,
        );
      }
      const o = JSON.parse(check.fixture('pirate-in-lock-queue-month-57')),
        lock = o.locks.find(l => l.queue.includes(192));
      const gone = JSON.parse(JSON.stringify(o));
      gone.locks.find(l => l.id === lock.id).queue[lock.queue.indexOf(192)] = 9999999;
      let msg = null;
      try {
        W.deserialize(JSON.stringify(gone));
      } catch (e) {
        msg = e.damaged && e.message;
      }
      check(
        /lock lists a ship that is not there/.test(msg || ''),
        'a lock listing a boat that is not there is still refused',
      );
      const docked = JSON.parse(JSON.stringify(o));
      docked.terms[0].queue.push(192);
      msg = null;
      try {
        W.deserialize(JSON.stringify(docked));
      } catch (e) {
        msg = e.damaged && e.message;
      }
      check(
        /terminal lists a ship that is not there/.test(msg || ''),
        'a pirate boat waiting at a terminal is refused (pirates do not dock)',
      );
    },
  );

  await check.section('Catchments refresh when growth changes the towns within reach', async () => {
    const W = require('./lib/sim.cjs').sized(220);
    const a = W.deserialize(check.fixture('seed7-186'));
    const served = s =>
      W.catchment(
        s,
        s.terms.find(t => t.id === 157),
      ).towns.some(t => t.name === 'Ottery');
    check(!served(a), 'Ottery starts outside the docks’ catchment');
    for (let k = 0; k < W.DPM * W.TPD; k++) W.tick(a);
    const b = W.deserialize(W.serialize(a));
    check(served(a) && served(b), 'Ottery comes into range in month 187 with and without reload');
    for (let k = 1; k <= W.DPM * W.TPD; k++) {
      W.tick(a);
      W.tick(b);
      if (k === 2)
        check(
          a.ships[2].cargo.some(lot => lot.c === 'cement' && lot.amt === 260),
          'the feeder picks up 260 cement',
        );
      if ([2, 8, 300].includes(k))
        check(W.serialize(a) === W.serialize(b), 'continuous and reloaded saves agree at tick ' + k);
    }
  });

  await check.section('Loan history, lock positions, unique occupancy and completed months', async () => {
    const W = require('./lib/sim.cjs').sized(220),
      s = W.create(8);
    check(W.untouched(s), 'an unplayed company can be replaced immediately');
    for (let i = 0; i < 4; i++) W.borrow(s, W.LOAN_STEP);
    for (let i = 0; i < 4; i++) W.repay(s, W.LOAN_STEP);
    check(!W.untouched(W.deserialize(W.serialize(s))), 'loan history survives full repayment and a reload');
    const rejects = (text, edit, why) => {
      const copy = JSON.parse(text);
      edit(copy);
      let reason = '';
      try {
        W.deserialize(JSON.stringify(copy));
      } catch (e) {
        if (e.damaged) reason = e.message;
      }
      check(why.test(reason), 'rejects ' + (reason || 'invalid state'));
    };
    const base = check.fixture('pirate-in-lock-queue-month-57');
    for (const patch of [{ x: -1 }, { i: 48400 }, { i: 31325 }])
      rejects(base, o => Object.assign(o.locks[0], patch), /map tile/);
    rejects(base, o => o.locks.find(l => l.queue.includes(192)).queue.push(192), /queue position/);
    rejects(
      base,
      o => {
        for (const t of o.terms.slice(0, 2)) t.docked.push(o.ships[0].id);
      },
      /queue position/,
    );
    rejects(
      base,
      o => {
        o.gameOver = true;
        o.ending = { kind: 'retired', month: 1 };
        o.delivered = 600000;
        o.won = { month: 56 };
      },
      /after the company ended/,
    );
    const oil = W.create(7207, { scenario: 'oil' }),
      leader = W.create(8311, { scenario: 'leader' });
    const advance = (v, months) => {
      for (let k = 0; k < W.DPM * W.TPD * months; k++) W.tick(v);
    };
    advance(leader, 11);
    rejects(
      W.serialize(leader),
      o => {
        o.scenario.streak = 12;
        o.scenario.done = true;
      },
      /more months/,
    );
    advance(oil, 23);
    rejects(
      W.serialize(oil),
      o => {
        o.scenario.failed = true;
      },
      /before its time/,
    );
    advance(oil, 1);
    rejects(
      W.serialize(oil),
      o => {
        o.scenario.failed = false;
      },
      /no result/,
    );
    check(W.deserialize(W.serialize(oil)).scenario.failed, 'the real deadline loss can be reopened');
    advance(oil, 1);
    check(W.deserialize(W.serialize(oil)).scenario.failed, 'continued play after a loss can be reopened');
  });
})();
