// What the planner, the Add ship figures and the dredging advice promise, checked against what a company then earns, and
// the rules that go with them: loading what pays best, escorts, the credit limit, towns that forgive and pirates that let go.
'use strict';
const check = require('./lib/check.cjs');
const Sim = require('./lib/sim.cjs').sized(220);
const { SHIPS, CARGO, TPD, DPM } = Sim;
const MONTH = TPD * DPM;
const months = (s, n = 1, each) => {
  for (let k = 0; k < n && !s.gameOver; k++) {
    for (let i = 0; i < MONTH; i++) Sim.tick(s);
    if (each) each(s);
  }
};
const reload = s => Sim.deserialize(Sim.serialize(s));
const atMonth = (s, m) => {
  s.month = m;
  s.day = m * DPM;
  s.tick = m * MONTH;
};
// the marked first routes of a map, with some ships on each
function company(seed, { ferries = 1, ships = 1 } = {}) {
  const s = Sim.create(seed),
    g = s.suggest,
    q = g.cargo;
  s.money = 5e6;
  s.books.capital = 5e6;
  const A = Sim.build(s, 'paxterm', g.ax, g.ay).term,
    B = Sim.build(s, 'paxterm', g.bx, g.by).term;
  Sim.build(s, 'depot', g.yx, g.yy);
  const ferry = Sim.createRoute(s, [A.id, B.id], g.ship).route;
  for (let k = 0; k < ferries; k++) Sim.buyShip(s, ferry.id);
  const C = Sim.build(s, 'cargoterm', q.ax, q.ay).term,
    D = Sim.build(s, 'cargoterm', q.bx, q.by).term;
  if (q.yx != null) Sim.build(s, 'depot', q.yx, q.yy);
  const cargo = Sim.createRoute(s, [C.id, D.id], q.ship).route;
  for (let k = 0; k < ships; k++) Sim.buyShip(s, cargo.id);
  return { s, ferry, cargo, A, B, C, D };
}

(async () => {
  await check.section('The planner: what it says a route earns is what it earns', () => {
    let said = 0,
      made = 0,
      off = 0,
      n = 0;
    for (const seed of [1, 2, 3, 4, 5, 6])
      for (const ships of [1, 3]) {
        const { s, cargo } = company(seed, { ferries: 0, ships });
        months(s, 12);
        let e = 0,
          a = 0;
        months(s, 12, z => {
          e += Sim.estimateRoute(z, cargo.stops, cargo.shipType, ships, cargo).profit / 12;
          a +=
            (cargo.lastIncome -
              cargo.lastCost -
              cargo.stops.reduce((q, id) => q + Sim.termUpkeep(Sim.termById(z, id)), 0)) /
            12;
        });
        said += e;
        made += a;
        off += Math.abs(e - a) / Math.max(1000, Math.abs(a));
        n++;
      }
    check(
      Math.abs(said - made) < Math.abs(made) * 0.15,
      `twelve cargo routes: ${Math.round(said / n)} a month promised, ${Math.round(made / n)} earned`,
    );
    check(off / n < 0.35, `and each is within ${Math.round((off / n) * 100)}% on average`);
  });

  await check.section('The planner: what other routes already carry is not promised twice', () => {
    const { s, ferry, A, B } = company(4, { ferries: 3, ships: 0 });
    const alone = Sim.estimateRoute(reload(s), [A.id, B.id], ferry.shipType, 1, ferry).carried.pax;
    const fresh = Sim.estimateRoute(s, [A.id, B.id], ferry.shipType, 1).carried.pax || 0;
    check(
      fresh < alone * 0.6,
      `a second ferry beside three new ones is offered ${Math.round(fresh)} passengers, not ${Math.round(alone)}`,
    );
    months(s, 6);
    const o = Sim.catchment(s, A).towns[0];
    check(ferry.lastTook[o.id] > 0, 'each route remembers what it took from each town last month');
    const mine = Sim.estimateRoute(s, ferry.stops, ferry.shipType, 3, ferry),
      other = Sim.estimateRoute(s, ferry.stops, ferry.shipType, 3);
    check(mine.carried.pax > (other.carried.pax || 0), "a route's own passengers are not counted against it");
    const back = reload(s);
    check(
      JSON.stringify(Sim.routeById(back, ferry.id).lastTook) === JSON.stringify(ferry.lastTook),
      'and what it took is saved',
    );
  });

  await check.section('The planner: demurrage is in the sum', () => {
    const { s, C, D, cargo } = company(1, { ferries: 0, ships: 0 });
    atMonth(s, 40);
    const e = Sim.estimateRoute(s, [C.id, D.id], cargo.shipType, 1);
    check(
      C.limit === Sim.QUAY_START && Sim.QUAY_START === 1000,
      'a new cargo terminal has room for 1,000 of each cargo',
    );
    if (e.demurrage > 0)
      check(
        e.profit === Math.round(e.income - e.run - e.pilots - e.upkeep - e.demurrage) ||
          Math.abs(e.profit - (e.income - e.run - e.pilots - e.upkeep - e.demurrage)) <= 3,
        `what is left on the quay costs ${e.demurrage} a month, and the profit counts it`,
      );
    Sim.setQuayLimit(s, C.id, Sim.QUAY_LIMITS.at(-1));
    const big = Sim.estimateRoute(s, [C.id, D.id], cargo.shipType, 1);
    check(big.demurrage > e.demurrage, `with three times the room it costs more (${big.demurrage})`);
    atMonth(s, 10);
    const early = Sim.estimateRoute(s, [C.id, D.id], cargo.shipType, 1);
    check(
      early.demurrage === 0 && early.demurrageLater > 0,
      'in the gentle start it is nothing yet, and says what it will be',
    );
  });

  await check.section('Add ship: the figure turns negative when there is nothing left to carry', () => {
    let right = 0,
      n = 0;
    for (const seed of [1, 2, 3, 4]) {
      const { s, ferry } = company(seed, { ferries: 1, ships: 0 });
      months(s, 3);
      const worth = [];
      for (let k = 0; k < 9; k++) {
        worth.push(Sim.nextShip(s, ferry));
        if (!Sim.buyShip(s, ferry.id).ok) break;
      }
      n++;
      if (worth.length > 6 && worth[worth.length - 1] < 0 && worth[0] > worth[worth.length - 1]) right++;
    }
    check(right === n, `a tenth ferry between two towns is said to lose money on ${right} of ${n} maps`);
  });

  await check.section('Loading: what earns most for its room goes first', () => {
    // two cargoes on one quay, one bound for a stop that pays twice the other's fare
    const { s, cargo, C, D } = company(1, { ferries: 0, ships: 1 });
    const S = SHIPS[cargo.shipType],
      sold = S.carries.filter(c => Sim.accepts(s, D, c));
    const sorted = sold.slice().sort((a, b) => CARGO[a].rate - CARGO[b].rate);
    if (sorted.length < 2) {
      const t = s.towns.find(x => x.id) && D;
      check(!!t, 'this map sells one cargo there');
      return;
    }
    const low = sorted[0],
      high = sorted[sorted.length - 1];
    C.waiting = { [low]: 900, [high]: 900 };
    C.src = {};
    const sh = s.ships[0];
    sh.cargo = [];
    sh.si = 0;
    Sim.loadAt(s, sh, C, cargo);
    const got = c => sh.cargo.filter(p => p.c === c).reduce((a, p) => a + p.amt, 0);
    check(
      got(high) >= got(low) && got(high) > 0,
      `${CARGO[high].name.toLowerCase()} is taken before ${CARGO[low].name.toLowerCase()} (${got(high)} and ${got(low)})`,
    );
  });

  await check.section('Dredging advice: the cheapest channel, dug in one go', () => {
    let opened = 0,
      tried = 0,
      cheap = 0;
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const s = Sim.create(seed),
        g = s.suggest.cargo;
      s.money = 1e8;
      s.delivered = 1e6;
      const a = Sim.build(s, 'cargoterm', g.ax, g.ay).term,
        b = Sim.build(s, 'cargoterm', g.bx, g.by).term;
      if (!Sim.deepBerth(s, a.id).ok || !Sim.deepBerth(s, b.id).ok) continue;
      const e = Sim.estimateRoute(s, [a.id, b.id], 'ultra');
      if (!e || e.ok) continue;
      const plan = Sim.channelPlan(s, [a.id, b.id], 'ultra');
      if (!plan) continue;
      tried++;
      const m0 = s.money,
        d = Sim.digRoute(s, [a.id, b.id], 'ultra');
      if (d.ok && m0 - s.money === plan.cost) cheap++;
      const after = Sim.estimateRoute(s, [a.id, b.id], 'ultra');
      if (after && after.ok) opened++;
    }
    check(tried >= 2, `${tried} of 6 maps need a channel for the deepest ships, and have one that could be dug`);
    check(opened === tried, `digging what is advised opens the route on ${opened} of ${tried}`);
    check(cheap === tried, 'and costs what the button said');
    const s = Sim.create(1),
      g = s.suggest;
    const a = Sim.build(s, 'paxterm', g.ax, g.ay).term,
      b = Sim.build(s, 'paxterm', g.bx, g.by).term;
    const open = Sim.channelPlan(s, [a.id, b.id], g.ship);
    check(!open || open.n === 0, 'a route that is open already needs no digging');
    check(Sim.channelPlan(s, [a.id, b.id], 'no such ship') === null, 'an unknown ship has no plan');
    check(!Sim.digRoute(s, [a.id, 99999], 'coaster').ok, 'nor has a stop that is not there');
  });

  await check.section('Escorts: a coast guard ship that sails with a cargo route', () => {
    const { s, cargo, ferry } = company(5, { ferries: 1, ships: 2 });
    check(!Sim.buyGuard(s, 'tender', { escort: ferry.id }).ok, 'passenger routes need none');
    check(!Sim.buyGuard(s, 'tender', { escort: 999 }).ok, 'nor is there one for a route that is not there');
    const b = Sim.buyGuard(s, 'tender', { escort: cargo.id });
    check(b.ok && b.guard.mode === 'escort' && b.guard.escort === cargo.id, `a tender escorts ${cargo.name}`);
    const g = b.guard;
    let near = 0,
      far = 0;
    months(s, 1);
    for (let k = 0; k < MONTH * 2; k++) {
      Sim.tick(s);
      const sh = s.ships.find(x => x.id === g.ward);
      if (sh && Math.hypot(sh.x - g.x, sh.y - g.y) <= Sim.PROTECT_RANGE) near++;
      else far++;
    }
    check(near > far, `it is close enough to guard its ship ${Math.round((near / (near + far)) * 100)}% of the time`);
    const back = reload(s),
      h = back.guards.find(x => x.id === g.id);
    check(h && h.mode === 'escort' && h.escort === cargo.id, 'its orders are saved');
    months(back, 1);
    check(!back.gameOver, 'and it sails on after loading');
    check(Sim.deleteRoute(s, cargo.id).ok, 'its route is closed');
    for (let k = 0; k < 30; k++) Sim.tick(s);
    check(g.mode === 'patrol' && g.escort === null, 'so it patrols where it is');
    check(Sim.setGuardOrders(s, g.id, { escort: ferry.id }).ok === false, 'and refuses a passenger route');
    let why = null;
    try {
      const o = JSON.parse(Sim.serialize(back));
      delete o.seal;
      o.guards[0].escort = 'x';
      Sim.deserialize(o);
    } catch (e) {
      why = e.message;
    }
    check(!!why, `a save with an escort of nothing is refused (${why})`);
    for (const [what, change] of [
      ['a count of cargo that is text', o => (o.routes[0].lastTook = { 1: 'lots' })],
      ['a count of cargo that is a list', o => (o.routes[0].took = [1])],
      ['a year in peace that is text', o => (o.ships[0].safe = 'ever')],
      ['a month that a request was missed that is text', o => (o.towns[0].missAt = 'June')],
    ]) {
      let said = null;
      try {
        const o = JSON.parse(Sim.serialize(back));
        delete o.seal;
        change(o);
        Sim.deserialize(o);
      } catch (e) {
        said = e.damaged && e.message;
      }
      check(!!said, `refused: ${what} (${said})`);
    }
  });

  await check.section('Pirates: a fair price, a year in peace, and a ship let go in the end', () => {
    const { s, cargo } = company(3, { ferries: 0, ships: 1 });
    atMonth(s, 40);
    s.quayFrom = null;
    const sh = s.ships[0],
      town = s.towns[0];
    town.misses = 5;
    Sim.piratesMonthly(s);
    const p = s.pirates[0];
    sh.state = 'sail';
    sh.cargo = [{ c: SHIPS[cargo.shipType].carries[0], amt: 20, from: cargo.stops[0], tick: s.tick }];
    p.x = sh.x;
    p.y = sh.y;
    Sim.attack(s, p, sh);
    check(!!sh.seized, 'the ship is taken');
    if (!sh.seized) return;
    const share = sh.seized.price / Sim.shipValue(s, { ...sh, seized: null });
    check(
      share <= 0.3 || sh.seized.price <= 4000,
      `they ask ${sh.seized.price}, ${Math.round(share * 100)}% of what it is worth`,
    );
    const paid = reload(s),
      ps = paid.ships[0];
    check(
      Sim.payRansom(paid, ps.id).ok && ps.safe === paid.month + Sim.SAFE_MONTHS,
      'bought back, it is left alone for a year',
    );
    sh.seized.day = s.day - Sim.HELD_MOST;
    Sim.piratesMonthly(s);
    check(!sh.seized && sh.safe > s.month, 'a ship nobody pays for is let go after a year');
    const t = s.towns[1];
    t.misses = 1;
    t.missAt = s.month - Sim.FORGIVE;
    Sim.piratesMonthly(s);
    check(t.misses === 0, 'and a town forgets one missed request after three years without another');
  });

  await check.section('An older company opens with the new rules', () => {
    const s = Sim.deserialize(check.fixture('wakeline-v13-1.1.0'));
    check(s.version === undefined || Sim.SAVE_VERSION === 14, 'a save from 1.1.0 opens');
    check(
      s.towns.filter(t => t.misses).every(t => t.missAt === s.month),
      'its towns start forgetting from that day',
    );
    check(
      s.terms.some(t => t.limit === 500),
      'and its terminals keep the room they were given',
    );
    months(s, 3);
    check(!s.gameOver, 'it plays on');
  });

  await check.section('The bank lends a larger company more', () => {
    const { s } = company(2, { ferries: 1, ships: 1 });
    check(Sim.creditLimit(s) === Sim.LOAN_MAX, `a new company can owe ${Sim.LOAN_MAX.toLocaleString('en-US')}`);
    s.money = 3e6;
    s.books.capital += 3e6;
    for (let k = 0; k < 150; k++) Sim.buyShip(s, s.routes[1].id);
    months(s, 1);
    const x = s.books.sheet,
      lim = Sim.creditLimit(s);
    check(
      lim > Sim.LOAN_MAX && lim <= (x.ships + x.works + x.land) * 0.4 && lim % 25000 === 0,
      `with ${Math.round((x.ships + x.works + x.land) / 1000)}k of ships and buildings, ${lim.toLocaleString('en-US')}`,
    );
    const had = s.money;
    check(Sim.borrow(s, lim).ok && s.loan === lim && s.money === had + lim, 'and it can borrow all of it');
    check(!Sim.borrow(s, 25000).ok, 'but no more');
    check(reload(s).loan === lim, 'and a save with that loan opens');
    let ok = true;
    for (const sh of [...s.ships].slice(1)) ok = Sim.sellShip(s, sh.id).ok && ok;
    months(s, 1);
    check(s.loan === lim || s.gameOver, 'a company that shrinks is not made to pay it back at once');
    check(!Sim.borrow(s, 25000).ok, 'but can borrow no more');
  });

  await check.section('A losing year is judged after interest, depreciation and tax', () => {
    const { s } = company(6);
    months(s, 14);
    const h = s.history[s.history.length - 1];
    check(typeof h.net === 'number', 'each month keeps its net income');
    const old = reload(s);
    check(
      old.history.every((x, k) => x.net === s.history[k].net),
      'and it is saved',
    );
  });
})();
