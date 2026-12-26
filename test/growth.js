// The rules that arrived with 1.0: what happens to a company that stops trying, fuel and pace, fares, ships in older
// saves, and the seal on a save.
const check = require('./lib/check.cjs');
const S = require('./lib/sim.cjs').sized(220),
  MONTH = S.TPD * S.DPM;
const months = (s, n) => {
  for (let k = 0; k < n * MONTH && !s.gameOver; k++) S.tick(s);
};
function company(seed) {
  const s = S.create(seed),
    g = s.suggest;
  const a = S.build(s, 'paxterm', g.ax, g.ay).term,
    b = S.build(s, 'paxterm', g.bx, g.by).term;
  S.build(s, 'depot', g.yx, g.yy);
  const r = S.createRoute(s, [a.id, b.id], g.ship).route;
  S.buyShip(s, r.id);
  return { s, a, b, r };
}

(async () => {
  await check.section('A company that stops trying: towns, shareholders and rivals, one after the other', async () => {
    const { s, a, r } = company(3),
      town = S.catchment(s, a).towns[0];
    // first the towns
    months(s, 26);
    s.requests = [];
    town.misses = S.PIRATE_AT;
    for (let k = 0; k < S.TPD; k++) S.tick(s);
    check(town.shut && S.shutOut(s, town), 'a town with three requests missed turns its back on you');
    s.requests = [];
    for (const t of s.terms) t.waiting.pax = 0;
    const own = S.catchment(s, a).towns;
    for (const t of own) t.misses = S.PIRATE_AT;
    for (let k = 0; k < S.TPD * 3; k++) {
      s.requests = [];
      S.tick(s);
    }
    check(!(a.waiting.pax > 0), 'and nobody from it waits for your ships');
    s.requests = [{ id: s.reqSeq++, key: 'serveTown', target: town.id, reward: 1, deadline: s.month + 6 }];
    check(!S.shutOut(s, town), 'an open request of its own is another chance');
    s.requests = [];
    check(S.shutOut(s, town), 'which it takes back when the request goes');
    town.misses = 9;
    s.requests = [{ id: s.reqSeq++, key: 'serveTown', target: town.id, text: 'x', reward: 1, deadline: s.month + 6 }];
    town.lastCarried = 5;
    for (let k = 0; k < S.TPD; k++) S.tick(s);
    check(town.misses === 8 && !S.shutOut(s, town), 'meeting one wins its people back, however many it had missed');
    check(
      !S.shutOut(
        S.deserialize(S.serialize(s)),
        S.deserialize(S.serialize(s)).towns.find(t => t.id === town.id),
      ),
      'and a save remembers it',
    );
    town.lastCarried = 0;
    s.requests = [{ id: s.reqSeq++, key: 'serveTown', target: town.id, text: 'x', reward: 1, deadline: s.month }];
    for (let k = 0; k < S.TPD; k++) S.tick(s);
    check(S.shutOut(s, town), 'and the next one missed loses them again');
    check(!S.shutOut({ ...s, month: 3 }, { ...town, misses: 9 }), 'none of it in the gentle start');
    for (const q of own) Object.assign(q, { misses: 0, shut: false });
    // then the shareholders
    const h = (moved, spent) =>
      Array.from({ length: 48 }, (_, m) => ({ m, money: 0, income: 0, profit: 0, moved, spent }));
    check(
      S.flatYear({ ...s, history: h(100, 0) }) === true &&
        S.flatYear({ ...s, history: h(100, 0).slice(0, 20) }) === null,
      'a year like the one before is flat; two years of history are needed to say so',
    );
    const grown = h(100, 0);
    for (const m of grown.slice(-12)) m.moved = 104;
    check(
      S.flatYear({ ...s, history: grown }) === false &&
        S.flatYear({ ...s, history: h(100, S.companyValue(s)) }) === false,
      'carrying 4% more, or putting money into the company, is growth',
    );
    for (const q of s.towns) q.shut = true;
    check(
      S.flatYear({ ...s, history: h(100, S.companyValue(s)) }) === true,
      'but money is no answer while the towns it serves have turned their backs on it',
    );
    for (const q of s.towns) q.shut = false;
    const swap = company(3);
    swap.s.money = 1e6;
    for (let k = 0; k < 5; k++) S.sellShip(swap.s, S.buyShip(swap.s, swap.r.id).ship.id);
    months(swap.s, 1);
    check(
      swap.s.history[0].spent < 5 * S.shipPrice(swap.s, swap.r.shipType),
      'buying ships and selling them again is not investment',
    );
    const old = h(100, 0);
    for (const m of old) delete m.spent;
    check(S.flatYear({ ...s, history: old }) === null, 'an older save is not judged on what it never wrote down');
    // then the rivals
    check(!S.neglected(s, r), 'a new route is not neglected');
    s.month += S.NEGLECT;
    check(S.neglected(s, r), 'one with nothing put into it for three years is');
    r.touched = s.month - 12;
    check(
      !S.neglected(s, r) && S.neglected({ ...s, flatYears: 2 }, r),
      'or for one year, once the shareholders are restless',
    );
    s.money = 1e6;
    S.buyShip(s, r.id);
    check(!S.neglected(s, r), 'and a new ship puts that right');
  });

  await check.section(
    'A company left alone with two ships is voted out, and says why; the sandbox is left alone',
    async () => {
      const { s } = company(1);
      let warned = 0,
        paid = 0;
      for (let k = 0; k < 300 * MONTH && !s.gameOver; k++) {
        S.tick(s);
        for (const e of s.events) {
          if (/years without growth/.test(e.msg)) warned++;
          if (/taken a dividend/.test(e.msg)) paid++;
        }
        s.events.length = 0;
      }
      check(
        s.ending && s.ending.kind === 'revolt' && s.ending.flat && s.month < 300,
        `it ends in month ${s.month}, not after 25 years`,
      );
      check(warned >= 3 && paid >= 1, `with ${warned} warnings, ${paid} of them with a dividend taken`);
      const json = S.serialize(s);
      check(S.serialize(S.deserialize(json)) === json, 'and its save comes back letter for letter');
      const b = S.create(1, { sandbox: true });
      months(b, 160);
      check(!b.gameOver && !b.flatYears, 'a sandbox has no shareholders');
    },
  );

  await check.section('Nothing a company in play writes down is dropped when its save is read', async () => {
    for (const [seed, opts] of [
      [5, { coast: 'ice' }],
      [12, { coast: 'delta' }],
    ]) {
      const s = S.create(seed, opts);
      s.money = 1e7;
      for (let k = 0; k < 60; k++) {
        months(s, 1);
        if (k === 30) for (const t of s.towns) t.misses = S.PIRATE_AT;
      }
      const json = S.serialize(s);
      check(
        s.month === 60 && S.serialize(S.deserialize(json)) === json,
        `${opts.coast}, five years: ${Math.round(json.length / 1024)} KB, the same after reading and writing it again`,
      );
    }
  });

  await check.section('Growing a town pays cash for the first two years, and goodwill after', async () => {
    const asked = { early: [], late: [] };
    for (const seed of [3, 5, 9]) {
      const s = S.create(seed),
        seen = new Set();
      for (let m = 0; m < 60; m++) {
        s.lossYears = 0;
        s.negMonths = 0;
        s.money = 1e6;
        months(s, 1);
        for (const r of s.requests)
          if (r.key === 'growTown' && !seen.has(r.id)) {
            seen.add(r.id);
            asked[s.month < 24 ? 'early' : 'late'].push(r.reward);
          }
      }
    }
    check(
      asked.early.length > 0 && asked.early.every(v => v === 35000),
      `$35,000 for each of the ${asked.early.length} asked before year 3`,
    );
    check(
      asked.late.length > 0 && asked.late.every(v => v === 0),
      `no cash for the ${asked.late.length} asked from year 3`,
    );
    const meet = reward => {
      const s = S.create(3);
      months(s, 26);
      const t = s.towns[0];
      t.misses = 5;
      s.requests = [
        { id: s.reqSeq++, key: 'growTown', target: t.id, goal: 1, text: 'x', reward, deadline: s.month + 6 },
      ];
      const before = s.month0.grants;
      s.events.length = 0;
      for (let k = 0; k < S.TPD; k++) S.tick(s);
      return {
        paid: s.month0.grants - before,
        misses: t.misses,
        news: s.events.map(e => e.msg).find(v => /request met/.test(v)),
      };
    };
    const promised = meet(35000),
      free = meet(0);
    check(promised.paid === 35000, 'one promised cash before then still pays it');
    check(
      free.paid === 0 && free.misses === 4 && !/\$/.test(free.news),
      `one without cash still wins the town back: "${free.news}"`,
    );
  });

  await check.section('Fuel and pace', async () => {
    const { s, r } = company(3),
      prices = Array.from({ length: 600 }, (_, m) => S.fuelPrice(s, m));
    check(
      prices.slice(0, 24).every(p => p === 1),
      'fuel holds its price in the gentle start',
    );
    check(
      Math.min(...prices) > 0.3 && Math.max(...prices) < 1.7 && Math.max(...prices) - Math.min(...prices) > 0.4,
      `then moves between ${Math.min(...prices).toFixed(2)} and ${Math.max(...prices).toFixed(2)} of its usual price`,
    );
    check(
      prices.every((p, m) => !m || Math.abs(p - prices[m - 1]) < 0.12),
      'never by more than an eighth in a month',
    );
    check(S.fuelPrice(S.deserialize(S.serialize(s)), 77) === prices[77], 'and the same after loading');
    const T = S.SHIPS.coastferry,
      cost = p => S.shipRun(s, T, { pace: p });
    check(
      cost(0) < cost(1) && cost(1) < cost(2) && cost(1) === T.run,
      'a slow ship costs less to run and a fast one more',
    );
    check(
      !S.setRouteOption(s, r.id, 'pace', 9).ok &&
        !S.setRouteOption(s, r.id, 'pace', 'constructor').ok &&
        S.setRouteOption(s, r.id, 'pace', 0).ok,
      'only the three paces are taken',
    );
    // the ship really is slower: time a passage each way
    const trip = p => {
      const c = company(3),
        sh = c.s.ships[0];
      S.setRouteOption(c.s, c.r.id, 'pace', p);
      months(c.s, 6);
      return sh.trips;
    };
    const slow = trip(0),
      fast = trip(2);
    check(slow < fast, `in six months a slow ferry makes ${slow} calls and a fast one ${fast}`);
    check(S.deserialize(S.serialize(s)).routes[0].pace === 0, 'a save keeps the pace');
  });

  await check.section('Fares: what each level draws, and changes from the next month', async () => {
    const { s } = company(3);
    months(s, 3);
    S.setFareLevel(s, 2);
    check(s.fareLevel === 1 && s.fareNext === 2, 'a change waits for the month to end');
    S.setFareLevel(s, 1);
    check(s.fareNext === null, 'and can be taken back');
    S.setFareLevel(s, 2);
    months(s, 1);
    check(s.fareLevel === 2 && s.fareNext === null, 'then it counts');
    check(
      !S.setFareLevel(s, 'length').ok && !S.setDockFee(s, 'length').ok,
      'a level the game does not have is refused',
    );
    const made = lv => {
      const c = company(3);
      c.s.ships[0].state = 'dock';
      c.s.ships[0].dock = 1e9;
      c.s.fareLevel = lv;
      for (const t of c.s.terms) t.waiting.pax = 0;
      let n = 0;
      for (let k = 0; k < MONTH * 2; k++) {
        S.tick(c.s);
      }
      for (const t of c.s.terms) n += t.waiting.pax || 0;
      return n;
    };
    const [lo, st, hi] = [0, 1, 2].map(made);
    check(
      lo > st && st > hi,
      `with no rival about, low fares fill the quay with ${Math.round(lo)}, standard ${Math.round(st)}, high ${Math.round(hi)}`,
    );
  });

  await check.section(
    'An older company meets ship age and fuel prices over two years, not on the day it is loaded',
    async () => {
      const s = S.deserialize(check.fixture('seed7-186')),
        at = s.month,
        old = s.ships.filter(x => S.shipYears(s, x) > S.AGE_FROM);
      check(
        s.rulesFrom === at && old.length > 0 && old.every(x => S.ageMult(s, x) === 1) && S.fuelPrice(s) === 1,
        `${old.length} ships over ${S.AGE_FROM} years old cost no more on the first day`,
      );
      s.month = at + 12;
      const half = S.ageMult(s, old[0]);
      s.month = at + 24;
      const full = S.ageMult(s, old[0]);
      s.month = at;
      check(half > 1 && full > half, `a year on ${half.toFixed(2)} times as much, two years on ${full.toFixed(2)}`);
      check(
        S.deserialize(S.serialize(s)).rulesFrom === at,
        'saving and loading again does not start the two years over',
      );
    },
  );

  await check.section('The seal on a save', async () => {
    const { s } = company(3);
    months(s, 2);
    const json = S.serialize(s);
    check(S.deserialize(json).edited === false, 'a save the game wrote is as it left it');
    const rich = S.deserialize(json.replace(/"money":-?[\d.]+/, '"money":99999999'));
    check(rich.edited === true && rich.money === 99999999, 'one with its cash changed still opens, and is marked');
    check(S.deserialize(S.serialize(rich)).edited === true, 'for good');
    check(S.deserialize(json.replace(/,"seal":"\w+"\}$/, '}')).edited === true, 'taking the seal off marks it too');
    check(
      S.deserialize(check.fixture('seed7-186')).edited === false,
      'a save from before there were seals is not marked',
    );
  });
})();
