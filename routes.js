// Changing a route that is already sailing: its ships sent to another route, and its stops put in another order, added
// to or taken away. The rules for each, and then hundreds of such changes made to real companies as they sail.
'use strict';
const check = require('./lib/check.cjs');
const Sim = require('./lib/sim.cjs').sized(220);
const { SHIPS, TPD, DPM } = Sim;
const MONTH = TPD * DPM;
const sail = (s, n) => {
  for (let k = 0; k < n && !s.gameOver; k++) Sim.tick(s);
};
const reload = s => Sim.deserialize(Sim.serialize(s));
const aboard = s => s.ships.reduce((a, sh) => a + Sim.cargoOnBoard(sh), 0);
const asIs = r => r.stops.map((id, k) => ({ id, was: k }));
const waits = (s, id) => s.terms.filter(t => t.docked.includes(id) || t.queue.includes(id));

// what must hold of every company at every moment, whatever has been changed
function broken(s) {
  for (const sh of s.ships) {
    const r = Sim.routeById(s, sh.route),
      at = waits(s, sh.id);
    if (!r) return `${sh.name} is on no route`;
    if (r.shipType !== sh.type) return `${sh.name} sails a route for another kind of ship`;
    if (!(sh.si >= 0 && sh.si < r.stops.length)) return `${sh.name} is bound for stop ${sh.si} of ${r.stops.length}`;
    if (at.length > 1) return `${sh.name} is in two places`;
    if (at.length && at[0].id !== r.stops[sh.si]) return `${sh.name} is at ${at[0].name}, which is not its stop`;
    if ((sh.state === 'dock' || sh.state === 'queue') && !at.length) return `${sh.name} is alongside nothing`;
    if (at.length && sh.state !== 'dock' && sh.state !== 'queue') return `${sh.name} is at sea and in dock at once`;
    if (Sim.cargoOnBoard(sh) > SHIPS[sh.type].cap + 1e-6) return `${sh.name} carries more than it holds`;
  }
  for (const r of s.routes) if (r.orders.length !== r.stops.length) return `${r.name} has the wrong number of orders`;
  for (const t of s.terms) if (t.docked.length > t.berths) return `${t.name} has more ships in than berths`;
  return '';
}

// a coast with three terminals of one kind on one water: a ferry route between the first two, some ferries on it
function company(ships = 3) {
  for (const seed of [8, 5, 1, 2, 3, 4, 6, 7]) {
    const s = Sim.create(seed),
      g = s.suggest;
    s.money = 5e6;
    s.books.capital = 5e6;
    const A = Sim.build(s, 'paxterm', g.ax, g.ay).term,
      B = Sim.build(s, 'paxterm', g.bx, g.by).term;
    Sim.build(s, 'depot', g.yx, g.yy);
    const piers = [];
    for (const t of [...s.towns].sort(
      (a, b) => Math.hypot(a.x - g.ax, a.y - g.ay) - Math.hypot(b.x - g.ax, b.y - g.ay),
    )) {
      if (piers.length === 2) break;
      if (Sim.catchment(s, A).towns.includes(t) || Sim.catchment(s, B).towns.includes(t)) continue;
      spot: for (let dy = -4; dy <= 4; dy++)
        for (let dx = -4; dx <= 4; dx++) {
          if (Sim.placeCheck(s, 'paxterm', t.x + dx, t.y + dy)) continue;
          const r = Sim.build(s, 'paxterm', t.x + dx, t.y + dy);
          if (!r.ok) continue;
          if (Sim.catchment(s, r.term).towns.includes(t) && !Sim.routePlan(s, [A.id, B.id, r.term.id], g.ship).err) {
            piers.push(r.term);
            break spot;
          }
          Sim.demolish(s, r.term.id);
        }
    }
    if (piers.length < 2) continue;
    const r = Sim.createRoute(s, [A.id, B.id], g.ship).route;
    for (let k = 0; k < ships; k++) Sim.buyShip(s, r.id);
    return { s, A, B, C: piers[0], D: piers[1], r, kind: g.ship };
  }
  throw new Error('no coast with four piers on one water');
}

(async () => {
  await check.section('Ships sent to another route', () => {
    const { s, A, B, C, D, r, kind } = company(3);
    const r2 = Sim.createRoute(s, [A.id, C.id], kind).route;
    sail(s, 2 * MONTH);
    const sh = s.ships[0],
      n = s.ships.length,
      cash = s.money,
      r1n = s.ships.filter(x => x.route === r.id).length,
      m = Sim.moveShip(s, sh.id, r2.id);
    check(m.ok && sh.route === r2.id, `a ferry moves from ${r.name} to ${r2.name}`);
    check(s.money === cash && s.ships.length === n, 'it costs nothing, and no ship is bought or sold');
    check(s.ships.filter(x => x.route === r.id).length === r1n - 1, 'the old route has one ship fewer');
    check(!broken(s), 'and the company is sound: ' + (broken(s) || 'yes'));
    const inc = sh.trips;
    sail(s, 3 * MONTH);
    check(
      sh.trips > inc + 2 && r2.lastIncome > 0,
      `it carries on there: ${sh.trips - inc} calls, ${r2.lastIncome} last month`,
    );
    const back = reload(s);
    check(back.ships[0].route === r2.id && !broken(back), 'and is there after a save and a load');

    // a ship already alongside a stop of the new route is not charged for a second pilot
    const at = s.ships.find(x => x.route === r.id);
    for (let k = 0; k < 6000 && !(at.state === 'dock' && r.stops[at.si] === A.id); k++) Sim.tick(s);
    const pilots = s.month0.pilots || 0;
    Sim.moveShip(s, at.id, r2.id);
    check(
      at.piloted && r2.stops[at.si] === A.id && !waits(s, at.id).length,
      'a ship alongside a shared stop leaves its berth and joins there',
    );
    Sim.shipStep && Sim.shipStep(s, at);
    check((s.month0.pilots || 0) === pilots, 'and pays no second pilot');

    // refusals, each with its reason
    const other = Object.keys(SHIPS).find(
      k => k !== kind && SHIPS[k].kind === 'pax' && !Sim.routePlan(s, [A.id, B.id], k).err,
    );
    const r3 = other && Sim.createRoute(s, [A.id, B.id], other).route;
    const no = (why, re) => check(re.test(why || ''), 'refused: ' + why);
    if (r3) no(Sim.moveShip(s, sh.id, r3.id).msg, /is for/);
    no(Sim.moveShip(s, sh.id, r2.id).msg, /already sails/);
    no(Sim.moveShip(s, 999999, r2.id).msg, /No such ship/);
    no(Sim.moveShip(s, sh.id, 999999).msg, /No such route/);
    for (const [k, v, re] of [
      ['seized', { price: 1, town: 0 }, /Pirates hold/],
      ['charter', { hire: 1, until: 999 }, /on charter/],
      ['leaving', { months: 6, hire: 1, n: 0 }, /about to leave/],
    ]) {
      sh[k] = v;
      no(Sim.moveShip(s, sh.id, r.id).msg, re);
      sh[k] = null;
    }
    const was = sh.state;
    sh.state = 'aground';
    no(Sim.moveShip(s, sh.id, r.id).msg, /aground/);
    sh.state = was;

    // cargo: what the new route can sell stays aboard, what it cannot is lost and said beforehand
    const r4 = Sim.createRoute(s, [C.id, D.id], kind).route;
    sh.cargo = [
      { c: 'pax', amt: 10, from: A.id, tick: s.tick },
      { c: 'pax', amt: 5, from: C.id, tick: s.tick },
    ];
    check(Sim.moveLoss(s, sh, r4) === 0, 'passengers any other pier would take stay aboard');
    r4.orders[0].unload = [];
    r4.orders[1].unload = [];
    const lost = Sim.moveLoss(s, sh, r4),
      done = Sim.moveShip(s, sh.id, r4.id);
    check(lost === 15 && done.lost === 15 && !sh.cargo.length, 'those no stop would land are lost, as moveLoss said');

    // choosing which go: the ones with least to lose
    const list = Sim.shipsToMove(s, r.id, r4.id, 99);
    check(
      list.every((x, k) => !k || list[k - 1].lost <= x.lost) &&
        Sim.shipsToMove(s, r.id, r4.id, 1).length === Math.min(1, list.length),
      'ships with least to lose are the first to go',
    );
    // moving ships to and fro does not make a neglected route look cared for
    const t = r2.touched;
    s.month += 5;
    Sim.moveShip(s, s.ships.find(x => x.route !== r2.id).id, r2.id);
    check(r2.touched === t, 'a ship that is only moved does not count as something new on the route');
  });

  await check.section('Stops in another order, added and taken away', () => {
    const { s, A, B, C, D, kind } = company(1);
    const r = Sim.createRoute(s, [A.id, B.id, C.id], kind).route;
    for (let k = 0; k < 3; k++) Sim.buyShip(s, r.id);
    r.timetable = true;
    Sim.setOrder(s, r.id, 1, { full: true, maxWait: 7 });
    sail(s, 4 * MONTH);
    check(r.lap > 0, 'a round trip has been timed');
    const bound = s.ships.filter(x => x.route === r.id).map(x => [x.id, r.stops[x.si], x.x, x.y, x.state]);
    const order = [
        { id: C.id, was: 2 },
        { id: B.id, was: 1 },
        { id: A.id, was: 0 },
      ],
      cargo = aboard(s),
      plan = Sim.planStops(s, r.id, order),
      d = Sim.setStops(s, r.id, order);
    check(d.ok && r.stops.join() === [C.id, B.id, A.id].join(), 'the stops are turned round');
    check(
      r.len === plan.len && plan.lost === 0 && aboard(s) === cargo,
      'the length is the one promised, and nothing aboard is lost',
    );
    check(r.orders[1].full && r.orders[1].maxWait === 7 && !r.orders[0].full, 'each stop keeps its orders');
    check(
      bound.every(([id, to, x, y, st]) => {
        const sh = Sim.shipById(s, id);
        return r.stops[sh.si] === to && sh.x === x && sh.y === y && sh.state === st;
      }),
      'every ship stays where it is, bound for the same stop',
    );
    check(
      r.lap === undefined && Sim.timetableGap(s, r) === 0,
      'the timetable waits for a round of the new route to be timed',
    );
    check(
      r.name === s.routes.at(-1).name && r.name.startsWith(C.name.split(' ')[0]),
      'the route is named after its first two stops: ' + r.name,
    );
    sail(s, 4 * MONTH);
    check(r.lap > 0 && r.lastIncome > 0 && !broken(s), `and it sails: ${r.lastIncome} last month ${broken(s)}`);

    // one more stop
    Sim.setStops(s, r.id, [...asIs(r), { id: D.id, was: null }]);
    check(r.stops.length === 4 && r.orders.length === 4 && !r.orders[3].full, 'a stop is added, with ordinary orders');
    let landed = 0;
    for (let k = 0; k < 3 * MONTH; k++) {
      Sim.tick(s);
      landed = Math.max(landed, D.moved.pax || 0); // it starts again each month
    }
    check(landed > 0, `and ships call there: ${Math.round(landed)} passengers landed`);

    // taking one off while ships are there, on the way there, and aground there
    const ships = s.ships.filter(x => x.route === r.id);
    let k = 0;
    while (k++ < 9000 && !ships.some(x => x.state === 'dock' && r.stops[x.si] === D.id)) Sim.tick(s);
    const there = ships.find(x => x.state === 'dock' && r.stops[x.si] === D.id),
      next = r.stops[(there.si + 1) % 4];
    Sim.setStops(
      s,
      r.id,
      asIs(r).filter(e => e.id !== D.id),
    );
    check(
      !D.docked.length && !D.queue.length && r.stops[there.si] === next && there.state === 'sail',
      'a ship alongside a stop that goes leaves for the next one',
    );
    const leg = [there.x, there.y];
    sail(s, 1);
    check(Math.hypot(there.x - leg[0], there.y - leg[1]) < 1.5, 'from where it was, without a jump');
    sail(s, 3 * MONTH);
    check(!broken(s) && r.lastIncome > 0, 'and the route pays: ' + r.lastIncome);

    Sim.setStops(s, r.id, [...asIs(r), { id: D.id, was: null }]);
    k = 0;
    while (k++ < 9000 && there.state !== 'dock') Sim.tick(s);
    for (const t of s.terms) t.docked = t.docked.filter(id => id !== there.id);
    Object.assign(there, { state: 'aground', aground: 3, dock: 0 });
    const cut = there.si,
      spot = [there.x, there.y];
    Sim.setStops(
      s,
      r.id,
      asIs(r).filter((e, i) => i !== cut),
    );
    sail(s, 3);
    check(
      there.state === 'sail' && Math.hypot(there.x - spot[0], there.y - spot[1]) < 1.5,
      'a ship aground at a stop that goes floats off there, and is not set down at another port',
    );
    sail(s, MONTH);
    check(!broken(s), 'and sails on ' + broken(s));

    // refusals
    const no = (list, re) => {
      const before = JSON.stringify([r.stops, r.orders, r.name, r.len]),
        x = Sim.setStops(s, r.id, list);
      check(
        !x.ok && re.test(x.msg) && JSON.stringify([r.stops, r.orders, r.name, r.len]) === before,
        'refused, and nothing changed: ' + x.msg,
      );
    };
    const [a, b, c] = asIs(r);
    no([a], /at least two/);
    no([a, b, { id: b.id, was: null }], /twice in a row/);
    no([a, b, { id: a.id, was: null }], /twice in a row/);
    no([a, b, { id: 999999, was: null }], /exist/);
    no([a, b, { ...c, was: 0 }], /has changed/);
    no([a, a, b], /has changed/);
    no([a, b, null], /No such stop/);
    no('stops', /at most/);
    no(
      Array.from({ length: 13 }, (_, i) => ({ id: i % 2 ? A.id : B.id, was: null })),
      /at most 12/,
    );
    const depot = s.terms.find(t => t.type === 'depot');
    no([a, b, { id: depot.id, was: null }], /not shipyards/);
    check(!Sim.setStops(s, 999999, [a, b]).ok, 'and there must be such a route');
  });

  await check.section('A stop taken off that was the only buyer', () => {
    const s = Sim.create(8),
      g = s.suggest,
      q = g.cargo;
    s.money = 5e6;
    s.books.capital = 5e6;
    const C = Sim.build(s, 'cargoterm', q.ax, q.ay).term,
      D = Sim.build(s, 'cargoterm', q.bx, q.by).term;
    Sim.build(s, 'depot', g.yx, g.yy);
    if (q.yx != null) Sim.build(s, 'depot', q.yx, q.yy);
    const r = Sim.createRoute(s, [C.id, D.id], q.ship).route;
    Sim.buyShip(s, r.id);
    const sh = s.ships[0];
    for (let k = 0; k < 9000 && !(sh.cargo.length && sh.state === 'sail'); k++) Sim.tick(s);
    const amt = Sim.cargoOnBoard(sh);
    // another cargo terminal on the same water that buys none of it
    let E = null;
    for (let i = 0; i < s.depth.length && !E; i++) {
      const x = i % 220,
        y = (i / 220) | 0;
      if (Math.hypot(x - C.x, y - C.y) > 25 || Sim.placeCheck(s, 'cargoterm', x, y)) continue;
      const t = Sim.build(s, 'cargoterm', x, y);
      if (!t.ok) continue;
      if (!sh.cargo.some(pk => Sim.accepts(s, t.term, pk.c)) && !Sim.routePlan(s, [C.id, t.term.id], q.ship).err)
        E = t.term;
      else Sim.demolish(s, t.term.id);
    }
    check(!!E, 'found a terminal that buys none of it');
    const list = [
        { id: C.id, was: 0 },
        { id: E.id, was: null },
      ],
      plan = Sim.planStops(s, r.id, list);
    check(plan.lost === Math.round(amt) && amt > 0, `the plan says ${plan.lost} units would be lost`);
    const d = Sim.setStops(s, r.id, list);
    check(d.lost === plan.lost && !sh.cargo.length && !broken(s), 'and they are, so the hold is not blocked for ever');
  });

  await check.section('Real companies, changed over and over as they sail', () => {
    let seed = 12345;
    const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff,
      pick = a => a[Math.floor(rnd() * a.length)];
    const names = check.fixtureNames().filter(n => {
      const o = JSON.parse(check.fixture(n));
      return (o.version || 1) >= 8 && (o.ships || []).length > 5 && (o.routes || []).length > 2;
    });
    let companies = 0;
    for (const name of names.slice(-8)) {
      const s = Sim.deserialize(check.fixture(name));
      if (s.gameOver) continue;
      let moved = 0,
        changed = 0,
        refused = 0,
        why = '';
      for (let k = 0; k < 120 && !why; k++) {
        const r = pick(s.routes),
          sh = pick(s.ships);
        if (!r || !sh) break;
        const cash = s.money,
          cargo = aboard(s),
          pos = new Map(s.ships.map(x => [x.id, [x.x, x.y]]));
        let res;
        if (rnd() < 0.5) {
          const to = pick(s.routes.filter(x => x.shipType === sh.type));
          res = to ? Sim.moveShip(s, sh.id, to.id) : { ok: false };
          if (res.ok) moved++;
        } else {
          const list = asIs(r),
            fits = s.terms.filter(
              t => !t.owner && t.type === (SHIPS[r.shipType].kind === 'pax' ? 'paxterm' : 'cargoterm'),
            );
          for (let j = 1 + Math.floor(rnd() * 3); j > 0; j--) {
            const way = rnd();
            if (way < 0.5)
              list.splice(Math.floor(rnd() * list.length), 0, list.splice(Math.floor(rnd() * list.length), 1)[0]);
            else if (way < 0.8) list.splice(Math.floor(rnd() * (list.length + 1)), 0, { id: pick(fits).id, was: null });
            else list.splice(Math.floor(rnd() * list.length), 1);
          }
          res = Sim.setStops(s, r.id, list.filter(Boolean));
          if (res.ok) changed++;
        }
        if (!res.ok) refused++;
        const lost = cargo - aboard(s);
        if (s.money !== cash) why = 'money changed hands';
        else if (Math.abs(lost - (res.lost || 0)) > 0.51) why = `lost ${lost}, said ${res.lost}`;
        else if (s.ships.some(x => pos.get(x.id)[0] !== x.x || pos.get(x.id)[1] !== x.y)) why = 'a ship jumped';
        why = why || broken(s);
        sail(s, Math.floor(rnd() * 40));
        why = why || broken(s);
      }
      if (!why)
        try {
          const a = reload(s);
          sail(a, 50);
          sail(s, 50);
          if (Sim.serialize(a) !== Sim.serialize(s)) why = 'a saved copy sails differently';
        } catch (e) {
          why = 'its save does not open: ' + e.message;
        }
      sail(s, 2 * MONTH);
      why = why || broken(s);
      const stuck = s.ships.filter(x => x.state === 'lost').length;
      companies++;
      check(!why, `${name}: ${moved} ships moved, ${changed} routes changed, ${refused} refused, ${stuck} lost ${why}`);
    }
    check(companies >= 4, `${companies} companies`);
  });
})();
