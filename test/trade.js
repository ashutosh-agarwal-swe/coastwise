// The money besides fares: hiring ships out (charters), what passengers spend aboard, demurrage on cargo left waiting,
// and the company's books. Each is checked for what it pays, where it is written down, how it could be abused and how it
// is saved.
'use strict';
const check = require('./lib/check.cjs');
const Sim = require('./lib/sim.cjs').sized(220);
const { SHIPS, TPD, DPM, FREE_DAYS, DEMURRAGE, CHARTER } = Sim;
const MONTH = TPD * DPM;
const near = (a, b, by = 1) => Math.abs(a - b) <= by;
const months = (s, n = 1, each) => {
  for (let k = 0; k < n && !s.gameOver; k++) {
    for (let i = 0; i < MONTH; i++) Sim.tick(s);
    if (each) each(s);
  }
};
// a company with a ferry route and a cargo route, and the money to try things
function company(seed, { ferries = 2, coasters = 2 } = {}) {
  const s = Sim.create(seed),
    g = s.suggest,
    q = g.cargo;
  s.money = 3e6;
  const A = Sim.build(s, 'paxterm', g.ax, g.ay).term,
    B = Sim.build(s, 'paxterm', g.bx, g.by).term;
  Sim.build(s, 'depot', g.yx, g.yy);
  const ferry = Sim.createRoute(s, [A.id, B.id], g.ship).route;
  for (let k = 0; k < ferries; k++) Sim.buyShip(s, ferry.id);
  const C = Sim.build(s, 'cargoterm', q.ax, q.ay).term,
    D = Sim.build(s, 'cargoterm', q.bx, q.by).term;
  if (q.yx != null) Sim.build(s, 'depot', q.yx, q.yy);
  const cargo = Sim.createRoute(s, [C.id, D.id], q.ship).route;
  for (let k = 0; k < coasters; k++) Sim.buyShip(s, cargo.id);
  return { s, ferry, cargo, A, B, C, D };
}
const reload = s => Sim.deserialize(Sim.serialize(s));
const refuses = (s, change) => {
  const o = JSON.parse(Sim.serialize(s));
  delete o.seal;
  change(o);
  try {
    Sim.deserialize(o);
    return null;
  } catch (e) {
    return e.damaged ? e.message : 'threw something else: ' + e.message;
  }
};

(async () => {
  await check.section('Charters: who can go, what they pay and where the ship is meanwhile', () => {
    const { s, ferry, cargo } = company(4);
    const [f1, f2, c1, c2] = s.ships;
    check(s.ships.length === 4 && f1.route === ferry.id && c1.route === cargo.id, 'four ships on two routes');
    check(/a year in service: 12 months/.test(Sim.charterCheck(s, c1)), 'a new ship is not wanted yet');
    check(!Sim.charterShip(s, c1.id, 12).ok && !c1.charter && !c1.leaving, 'and cannot be hired out');
    months(s, 13);
    check(Sim.charterCheck(s, c1) === null, 'after a year in service it is');
    check(!Sim.charterShip(s, c1.id, 7).ok, 'only the three lengths on offer are taken');
    const q6 = Sim.charterQuote(s, c1, 6),
      q12 = Sim.charterQuote(s, c1, 12),
      q24 = Sim.charterQuote(s, c1, 24);
    check(q6.net > q12.net && q12.net > q24.net && q24.net > 0, 'a longer charter pays less a month');
    check(near(q12.hire - q12.crew, q12.net), 'what is kept is the hire less the crew');
    const r = Sim.charterShip(s, c1.id, 12);
    check(r.ok && (r.now ? c1.charter : c1.leaving), 'the ship is promised');
    check(!Sim.charterShip(s, c1.id, 12).ok, 'and not twice');
    check(/one ship in 3/.test(Sim.charterCheck(s, f1) || ''), 'one in three of four ships is one');
    for (let i = 0; i < MONTH * 3 && !c1.charter; i++) Sim.tick(s);
    check(c1.charter && !c1.cargo.length && !c1.path && c1.state === 'charter', 'it unloads, then leaves the map');
    check(
      !s.terms.some(t => t.docked.includes(c1.id) || t.queue.includes(c1.id)),
      'it holds no berth and no place in a queue',
    );
    check(Sim.shipNear(s, c1.x, c1.y) !== c1, 'and cannot be clicked where it left');
    check(!Sim.sellShip(s, c1.id).ok, 'it cannot be sold');
    check(!Sim.deleteRoute(s, cargo.id).ok && Sim.routeById(s, cargo.id), 'nor its route closed');
    check(!Sim.recallShip(s, c2.id).ok && !Sim.recallShip(s, 987654).ok, 'only a chartered ship can be called back');
    months(s);
    const hire = c1.charter.hire,
      pay = [],
      idle = [c1.x, c1.y];
    months(s, 3, () => pay.push(s.last.charter));
    check(
      pay.every(v => near(v, hire)),
      `a month brings the hire agreed, $${hire}`,
    );
    check(near(c1.lastIncome, hire), 'counted to the ship');
    check(near(c1.lastCost, Sim.crewCost(s, c1), Sim.crewCost(s, c1) * 0.05), 'which costs its crew and nothing else');
    check(c1.x === idle[0] && c1.y === idle[1], 'and does not move');
    const until = c1.charter.until;
    s.events.length = 0;
    let back = false;
    for (let k = 0; k < 14 && !back; k++) {
      months(s);
      back = !c1.charter;
    }
    check(back && s.month === until, 'it is back in the month agreed');
    check(
      s.events.some(e => /is back from charter/.test(e.msg)),
      'and says so',
    );
    const before = c1.income + c1.lastIncome;
    months(s, 6);
    check(c1.state !== 'charter' && c1.state !== 'lost' && c1.income + c1.lastIncome !== before, 'and works its route');
    check(f2.state !== 'lost', 'the rest never stopped');
  });

  await check.section('Charters: calling back, changing your mind, and losing the route meanwhile', () => {
    const { s, cargo, C } = company(4);
    months(s, 13);
    const c1 = s.ships[2];
    c1.cargo = [{ c: 'food', amt: 10, from: C.id, tick: s.tick }];
    check(Sim.charterShip(s, c1.id, 6).ok && c1.leaving, 'a loaded ship waits to unload');
    check(Sim.cancelCharter(s, c1.id).ok && !c1.leaving && !c1.charter, 'and can be kept after all');
    check(!Sim.cancelCharter(s, c1.id).ok, 'once');
    c1.cargo = [];
    check(Sim.charterShip(s, c1.id, 6).now && c1.charter, 'an empty one leaves at once');
    const cash = s.money,
      fee = Sim.recallFee(c1);
    check(fee === Math.round(c1.charter.hire * CHARTER.recall), 'an early return costs two months of hire');
    s.money = fee - 1;
    check(!Sim.recallShip(s, c1.id).ok && c1.charter, 'which has to be there');
    s.money = cash;
    check(Sim.recallShip(s, c1.id).ok && !c1.charter && near(s.money, cash - fee, 0.01), 'and is paid');
    months(s, 2);
    check(c1.state !== 'lost', 'it goes back to work');
    c1.cargo = [];
    check(Sim.charterShip(s, c1.id, 24).ok, 'out again');
    Sim.loseTerminal(s, C, 'the sea');
    months(s);
    check(
      !Sim.routeById(s, cargo.id) && !Sim.shipById(s, c1.id) && s.ships.every(x => Sim.routeById(s, x.route)),
      'a terminal the sea takes while it is away closes its route and sells it with the rest',
    );
    check(!!reload(s), 'and the company still saves and loads');
  });

  await check.section('Charters: hiring out is a way through a bad year, not a business of its own', () => {
    const { s } = company(4);
    s.month = 60;
    for (const type of Object.keys(SHIPS)) {
      const S = SHIPS[type],
        sh = { type, paid: S.price, built: 48, cargo: [], route: -1 };
      // bought, worked for a year, then on charter at the usual rate for ten years, and sold
      let got = 0;
      for (let y = 1; y <= 10; y++) {
        const at = { ...s, month: 48 + y * 12, ships: [] };
        got += (12 * Sim.charterQuote(at, sh, 12).net) / Sim.charterMarket(at);
      }
      const end = Sim.shipValue({ ...s, month: 48 + 11 * 12 }, sh);
      check(got + end < S.price, `${S.name}: ten years of charters and its sale never return its price`);
      const q = Sim.charterQuote(s, sh, 12);
      check(q.net * 12 < S.price * 0.25, `${S.name}: a year's hire is a small part of its price even in a good market`);
    }
    const lo = [],
      hi = [];
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const m = Array.from({ length: 300 }, (_, k) => Sim.charterMarket({ seed }, k));
      lo.push(Math.min(...m));
      hi.push(Math.max(...m));
      check(
        m.slice(0, Sim.GENTLE_MONTHS).every(v => v === 1),
        `map ${seed}: the market is steady in the gentle start`,
      );
      check(
        m.every((v, k) => !k || Math.abs(v - m[k - 1]) < 0.12),
        `map ${seed}: and never jumps`,
      );
    }
    check(Math.min(...lo) >= 0.3 && Math.max(...hi) <= 1.7, 'it stays between 0.3 and 1.7 of the usual rate');
    const many = { ...s, ships: Array.from({ length: 30 }, (_, k) => ({ id: k, charter: k < 8 ? {} : null })) };
    const sh = { type: 'coaster', paid: 52000, built: 48, cargo: [] };
    check(
      Sim.charterQuote(many, sh, 12).net < Sim.charterQuote(s, sh, 12).net * 0.5,
      'the more ships are out, the less the next one is offered',
    );
  });

  await check.section('Spending aboard: by the length of the trip, on cruise ships and night ferries', () => {
    const L = SHIPS.liner,
      N = SHIPS.nightferry;
    check(Sim.onboardSpend(SHIPS.coastferry, 100, 1) === 0, 'nothing on a day boat');
    check(Sim.onboardSpend(L, 5, 1) === 0, 'nor on a trip of a day');
    check(Sim.onboardSpend(L, 60, 1) > Sim.onboardSpend(L, 30, 1), 'a longer cruise brings more');
    check(Sim.onboardSpend(L, 400, 1) === Sim.onboardSpend(L, 900, 1), 'up to ten days of it');
    check(Sim.onboardSpend(L, 40, 0.8) > Sim.onboardSpend(L, 40, 1), 'a slow cruise brings more than a fast one');
    check(Sim.onboardSpend(L, 40, 1) > Sim.onboardSpend(N, 40, 1), 'a cruise more than a night ferry');
    for (const d of [20, 40, 60, 100, 200]) {
      const share = Sim.onboardSpend(L, d, 1) / (d * Sim.CARGO.pax.rate);
      check(
        share <= 0.3,
        `${d} tiles: it adds ${Math.round(share * 100)}% to the fare, never more than the fare itself`,
      );
    }
    // the estimate and the money really taken agree about it
    const { s, A, B } = company(5);
    const e = Sim.estimateRoute(s, [A.id, B.id], 'nightferry');
    check(e.ok === false || (Number.isFinite(e.onboard) && e.income >= e.onboard), 'the route estimate has it');
    const r = Sim.routeById(s, s.ships[0].route),
      sh = s.ships[0];
    months(s, 6);
    check(!s.last.onboard, 'a coast ferry never writes any down');
    const T = SHIPS[sh.type],
      kept = T.onboard;
    T.onboard = { rate: 1, after: 0 };
    let sum = 0,
      pax = 0;
    months(s, 3, () => {
      sum += s.last.onboard;
      pax += s.last.income.pax;
    });
    T.onboard = kept;
    const d = Math.hypot((A.berth % 220) - (B.berth % 220), ((A.berth / 220) | 0) - ((B.berth / 220) | 0)),
      want = Sim.onboardSpend({ ...T, onboard: { rate: 1, after: 0 } }, d, 1) / (d * Sim.CARGO.pax.rate);
    check(sum > 0 && Math.abs(sum / pax - want) < want * 0.35, 'what is taken follows the number who sailed');
    check(r.lastIncome >= 0, 'and goes to the route');
  });

  await check.section('Demurrage: free for a month, then charged, and only for cargo a ship could take', () => {
    const { s, C, cargo } = company(4, { coasters: 1 });
    const c = SHIPS[cargo.shipType].carries.find(k => Sim.supplies(s, C, k));
    months(s, 20);
    check(!s.last.demurrage, 'none is charged in the first two years');
    s.month = 40;
    s.tick = 40 * MONTH;
    s.day = 40 * DPM;
    C.waiting[c] = 1000;
    C.aged = { [c]: FREE_DAYS };
    const all = Sim.wantedCargo(s);
    check(all.get(C.id) && all.get(C.id).has(c), `${c} is loaded here and has a buyer`);
    for (const t of s.terms) if (t !== C) t.aged = {};
    check(Sim.demurrageAt(s, C) === 0, 'thirty days are free');
    C.aged[c] = FREE_DAYS + 1;
    const due = Sim.demurrageAt(s, C);
    check(near(due, 1000 * DEMURRAGE * Sim.demurrageEase(s), 0.01), `then ${DEMURRAGE} dollars a unit a month`);
    C.aged[c] = 100;
    const before = C.waiting[c];
    for (let i = 0; i < TPD; i++) Sim.tick(s);
    const grown = C.waiting[c] / before;
    check(grown <= 1 ? C.aged[c] >= 100 : C.aged[c] < 101, 'what arrives brings the average down');
    check(s.month0.demurrage > 0, 'and it is written down');
    cargo.orders[cargo.stops.indexOf(C.id)].load = [];
    check(Sim.demurrageAt(s, C) === 0, 'cargo this stop is told not to load costs nothing');
    const held = C.aged[c];
    for (let i = 0; i < TPD * 3; i++) Sim.tick(s);
    check(C.aged[c] === held, 'but its clock is stopped, not wound back');
    cargo.orders[cargo.stops.indexOf(C.id)].load = null;
    // a cargo it carries but no stop buys
    const odd = SHIPS[cargo.shipType].carries.find(
      k => k !== 'fish' && !cargo.stops.some(id => Sim.accepts(s, Sim.termById(s, id), k)),
    );
    if (odd) {
      C.waiting[odd] = 2000;
      C.aged[odd] = 300;
      check(!(Sim.wantedCargo(s).get(C.id) || new Set()).has(odd), `${odd}, which nobody on the route buys, is free`);
    }
    C.waiting.pax = 500;
    C.waiting.fish = 500;
    const w = Sim.wantedCargo(s).get(C.id) || new Set();
    check(!w.has('pax') && !w.has('fish'), 'passengers and fish leave of themselves, and are never charged for');
  });

  await check.section('Demurrage: room on the quay is yours to set', () => {
    const { s, A, C, cargo } = company(4, { coasters: 1 });
    const c = SHIPS[cargo.shipType].carries.find(k => Sim.supplies(s, C, k));
    check(
      !Sim.setQuayLimit(s, C.id, 777).ok && !Sim.setQuayLimit(s, A.id, 500).ok,
      'only the sizes and places on offer',
    );
    check(!Sim.setQuayLimit(s, 987654, 500).ok, 'and only a terminal that is there');
    C.waiting[c] = 900;
    check(Sim.setQuayLimit(s, C.id, 250).ok, 'a quay is made smaller');
    for (let i = 0; i < TPD * 2; i++) Sim.tick(s);
    check(C.waiting[c] <= 900 && C.waiting[c] > 250, 'what stood there is not thrown out');
    let most = 0;
    C.waiting[c] = 0;
    months(s, 24, () => (most = Math.max(most, C.waiting[c] || 0)));
    check(most > 0 && most <= 250.001, 'and no more than that ever gathers');
    // the same company, with and without: the smaller quay pays less demurrage
    const run = limit => {
      const x = company(8, { coasters: 1 });
      if (limit) for (const t of [x.C, x.D]) Sim.setQuayLimit(x.s, t.id, limit);
      let sum = 0;
      months(x.s, 60, y => (sum += y.last.demurrage));
      return sum;
    };
    const open = run(0),
      small = run(500);
    check(
      open > 0 && small < open * 0.5,
      `five years: $${Math.round(open)} with full quays, $${Math.round(small)} at 500`,
    );
  });

  await check.section('The accounts: every dollar in and out is on a line', () => {
    const { s } = company(8);
    let worst = 0,
      seen = 0;
    months(s); // the month it was set up in, paid for before the count begins
    for (let m = 1; m < 72 && !s.gameOver; m++) {
      if (m === 14) Sim.charterShip(s, s.ships[2].id, 24);
      if (m === 50) Sim.charterShip(s, s.ships[2].id, 6);
      const cash = s.money;
      months(s);
      const L = s.last,
        extra =
          (L.grants || 0) +
          (L.sales || 0) +
          (L.refunds || 0) -
          (L.purchases || 0) -
          (L.building || 0) -
          (L.taxPaid || 0) -
          (L.dividend || 0) -
          (L.buyback || 0);
      worst = Math.max(worst, Math.abs(s.money - cash - L.profit - extra));
      if (L.charter && L.demurrage) seen++;
    }
    check(seen > 3, 'months with both hire and demurrage in them');
    check(worst < 1, `cash moves by the profit shown, to $${worst.toFixed(4)}`);
  });

  await check.section('Saves: carried over, checked, and an old company eases in', () => {
    const { s, C } = company(4);
    months(s, 13);
    s.ships[2].cargo = [];
    s.ships[3].cargo = [{ c: 'food', amt: 5, from: C.id, tick: s.tick }];
    Sim.charterShip(s, s.ships[2].id, 12);
    Sim.setQuayLimit(s, C.id, 1000);
    const a = reload(s);
    check(JSON.stringify(a.ships[2].charter) === JSON.stringify(s.ships[2].charter), 'a charter is saved');
    check(Sim.termById(a, C.id).limit === 1000, 'so is a limit');
    for (let i = 0; i < MONTH * 14; i++) {
      Sim.tick(s);
      Sim.tick(a);
    }
    s.events.length = a.events.length = 0;
    check(Sim.serialize(a) === Sim.serialize(s), 'and both companies then run alike to the last byte');
    const { s: t, C: C2 } = company(4);
    months(t, 13);
    t.ships[2].cargo = [];
    Sim.charterShip(t, t.ships[2].id, 12);
    const at = o => o.ships.find(x => x.id === t.ships[2].id);
    for (const [what, change] of [
      ['a hire of a million', o => (at(o).charter.hire = 1e6)],
      ['a hire below nothing', o => (at(o).charter.hire = -5)],
      ['a hire that is text', o => (at(o).charter.hire = '900')],
      ['a charter for ever', o => (at(o).charter.until = 9999)],
      ['a charter already over', o => (at(o).charter.until = o.month)],
      ['a charter that is a list', o => (at(o).charter = [1])],
      ['a chartered ship at sea', o => (at(o).state = 'sail')],
      ['a ship away with no charter', o => (at(o).charter = null)],
      ['a chartered ship at a berth', o => o.terms.find(x => x.id === C2.id).docked.push(t.ships[2].id)],
      ['a ship leaving for 99 months', o => (o.ships[0].leaving = { months: 99, hire: 100, n: 0 })],
      ['a ship leaving for nobody', o => (o.ships[0].leaving = 5)],
      ['a quay with room for a million', o => (o.terms.find(x => x.id === C2.id).limit = 1e6)],
      ['cargo that waited less than nothing', o => (o.terms.find(x => x.id === C2.id).aged = { food: -5 })],
      ['demurrage from the future', o => (o.quayFrom = 5000)],
    ]) {
      const why = refuses(t, change);
      check(why && !/something else/.test(why), `refused: ${what} (${why})`);
    }
    const old = Sim.deserialize(check.fixture('wakeline-v12-1.0.0'));
    check(
      old.version === Sim.SAVE_VERSION && old.quayFrom === old.month,
      'a 1.0 company opens, with demurrage from now',
    );
    check(Sim.demurrageEase(old) === 0, 'charging nothing yet');
    const got = [];
    months(old, 14, () => got.push(old.last.demurrage));
    check(got[0] === 0 && Sim.demurrageEase(old) === 1, 'and all of it a year on');
    check(!!reload(old), 'and it saves in the new format');
  });

  await check.section('The books: they balance every month, whatever the player does', () => {
    const { s, ferry, A, C } = company(8);
    s.books.capital += 3e6 - 250000; // what the test gave it counts as paid in by its shareholders
    let off = 0,
      flow = 0,
      split = 0,
      tax = 0,
      last = null,
      year = null;
    const did = new Set(),
      act = (name, r) => r && r.ok && did.add(name);
    for (let m = 0; m < 156 && !s.gameOver; m++) {
      if (m === 5) act('a loan', Sim.borrow(s, 200000));
      if (m === 14) act('a charter', Sim.charterShip(s, s.ships[1].id, 12));
      if (m === 20) act('a berth', Sim.addBerth(s, C.id));
      if (m === 28) act('a repayment', Sim.repay(s, 75000));
      if (m === 30) act('a ship sold', Sim.sellShip(s, s.ships[0].id));
      if (m === 31) act('a ship bought', Sim.buyShip(s, ferry.id));
      if (m === 40) act('a coast guard ship', Sim.buyGuard(s, 'tender', { mode: 'post', posts: [A.id] }));
      if (m === 52 && s.guards.some(g => !g.owner))
        act('a coast guard ship sold', Sim.sellGuard(s, s.guards.find(g => !g.owner).id));
      if (m === 60) {
        const id = Sim.REGION_GRID.find(k => Sim.regionInfo(s, k).canBuy);
        if (id) act('land', Sim.buyRegion(s, id));
      }
      if (m === 90) act('a demolition', Sim.demolish(s, s.terms.find(t => t.type === 'depot').id));
      if (m === 129) act('ships renewed', Sim.renewShips(s, ferry.id));
      months(s);
      s.events.length = 0;
      const x = s.books.sheet,
        L = s.last;
      off = Math.max(off, Math.abs(x.assets - x.owed - x.capital - x.retained));
      const cash = x.cash - x.overdraft;
      if (last != null) {
        const moved =
          L.total -
          L.costs +
          L.grants -
          L.taxPaid +
          (L.sales - L.purchases) +
          (L.refunds - L.building) +
          L.borrowed -
          (L.dividend || 0) -
          (L.buyback || 0);
        flow = Math.max(flow, Math.abs(cash - last - moved));
      }
      last = cash;
      split = Math.max(split, Math.abs(L.net - (L.operating - L.interest + L.grants - L.tax)));
      tax += L.taxPaid;
      if (m === 71) year = { ...s.books.before };
    }
    check(
      off < 0.01,
      `assets = debts + shareholders’ equity in all ${s.month} months (out by ${off.toExponential(1)})`,
    );
    check(flow < 0.01, `and cash moves by what the cash statement says (${flow.toExponential(1)})`);
    check(split < 0.01, 'net income is income from operations, less interest and tax, with grants');
    check(did.size === 11, `through ${[...did].join(', ')}`);
    check(tax > 0, `with $${Math.round(tax).toLocaleString('en-US')} of income tax paid on the way`);
    const twelve = Object.values(year.income).reduce((a, v) => a + v, 0) + year.fees + year.guardFees;
    check(near(year.total, twelve + year.charter + year.onboard), 'a year is the sum of its months');
  });

  await check.section('The books: depreciation, tax and interest are the textbook sums', () => {
    const s = Sim.create(4);
    s.month = 60;
    const sh = { type: 'coaster', paid: 52000, built: 60 };
    check(Sim.bookValue(s, sh) === 52000, 'a new ship stands at its cost');
    const fall = k => Sim.bookValue(s, sh, k) - Sim.bookValue(s, sh, k + 1);
    check(
      near(fall(0), (52000 * 0.85) / 240, 1e-6) && near(fall(200), fall(0), 1e-6),
      'and loses the same every month',
    );
    check(near(Sim.bookValue(s, sh, 240), 7800, 1e-6), 'down to 15% after 20 years');
    check(Sim.bookValue(s, sh, 400) === Sim.bookValue(s, sh, 240), 'and no further');
    s.loan = 120000;
    check(Sim.interestDue(s) === 600, '$120,000 at 6% a year is $600 for a month');
    s.loan = 0;
    // tax by hand: a year of 1,000 a month, a year of losses, then a year that uses them up
    const T = Sim.create(4),
      rate = Sim.TAX,
      ledger = v => ({ income: {}, total: v, costs: 0, interest: 0, grants: 0 });
    T.month = 60;
    const year = v => {
      let sum = 0;
      for (let k = 0; k < 12; k++) {
        const L = ledger(v);
        Sim.payTax(T, L);
        T.month0 = Sim.newLedger();
        Sim.closeBooks(T, L);
        sum += L.tax;
        T.month++;
      }
      return sum;
    };
    check(rate === 0.15 && near(year(1000), 12000 * rate, 0.01), 'a year that earned 12,000 is taxed 1,800');
    const cash = T.money;
    check(near(T.books.taxDue, 1800, 0.01), 'which is owed at the end of December');
    check(near(year(-1000), 0, 0.01), 'a year of losses pays nothing');
    check(near(cash - T.money, 1800, 0.01) && T.books.taxDue === 0, 'and the tax before it was paid in March');
    check(near(year(1500), 6000 * rate, 0.01), 'the loss is taken off the next year’s income');
    check(near(T.books.sheet.assets - T.books.sheet.owed - T.books.sheet.capital, T.books.retained, 40000), 'and kept');
    const g = Sim.create(4);
    months(g, 24);
    check(g.books.taxDue === 0 && g.books.year.taxPaid == null, 'none is charged in the gentle start');
    const q = Sim.ratios(T);
    check(near(q.margin * q.turnover, q.returned, 1e-9), 'margin times turnover is the return on assets');
    check(q.cover === null, 'and a year without interest has no cover to work out');
  });

  await check.section('The books: shareholders, and saves', () => {
    // a dividend can only come out of profits kept
    const { s } = company(8);
    months(s, 36);
    const run = retained => {
      const t = reload(s);
      t.books.retained = retained;
      t.money = 2e6;
      t.flatYears = 4;
      t.history = Array.from({ length: 120 }, (_, k) => ({ m: k, money: 1, income: 1, profit: 1, moved: 5, spent: 0 }));
      t.month = 131;
      t.day = 131 * DPM;
      t.tick = 131 * MONTH;
      const kept = t.books.retained;
      Sim.endingsMonthly(t);
      return [t.month0.dividend || 0, kept - t.books.retained];
    };
    const [rich, off] = run(5e6),
      [some] = run(1234.5),
      [none] = run(-5000);
    check(rich > 100000 && near(rich, off, 0.01), 'a dividend is taken out of the profits kept');
    check(some === 1234, 'and is never more than there are');
    check(none === 0, 'so a company with none pays none');
    const a = reload(s);
    check(JSON.stringify(a.books) === JSON.stringify(s.books), 'the books are saved');
    for (const [what, change] of [
      ['books that are text', o => (o.books = 'fine')],
      ['profits that are text', o => (o.books.retained = '9')],
      ['buildings worth less than nothing', o => (o.books.works = -1)],
      ['tax owed the wrong way', o => (o.books.taxDue = -500)],
      ['a loss carried forward that is a profit', o => (o.books.taxCarry = 500)],
      ['a statement with a word in it', o => (o.books.sheet.cash = 'lots')],
      ['a year that is a list', o => (o.books.year = [])],
    ]) {
      const why = refuses(s, change);
      check(why && !/something else/.test(why), `refused: ${what} (${why})`);
    }
    for (const name of check.fixtureNames()) {
      const old = Sim.deserialize(check.fixture(name)),
        had = Sim.companyValue(old);
      if (old.gameOver) continue;
      let worst = 0;
      for (let k = 0; k < 3 && !old.gameOver; k++) {
        months(old);
        const x = old.books.sheet;
        worst = Math.max(worst, Math.abs(x.assets - x.owed - x.capital - x.retained));
      }
      check(Number.isFinite(had) && worst < 0.01, `${name}: its books open, and balance from the first month`);
    }
  });
})();
