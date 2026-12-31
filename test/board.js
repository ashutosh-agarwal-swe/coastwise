// The Harbour board, rival ships at your terminals and pirates, as a player meets them: a request can always be done, what
// it counts is what your ships did, rivals leave you your part of the cargo, and pirates come whether or not you keep the
// board happy. Each was once broken in play while every rule on its own still passed, so these play whole companies.
'use strict';
const check = require('./lib/check.cjs');
const Sim = require('./lib/sim.cjs').sized(220);
const { SHIPS, IND, TPD, DPM } = Sim;
const N = 220,
  MONTH = TPD * DPM;
const month = s => {
  for (let k = 0; k < MONTH && !s.gameOver; k++) Sim.tick(s);
};
const reload = s => Sim.deserialize(Sim.serialize(s));
const kindOf = type => (type === 'paxterm' ? 'pax' : 'cargo');

// a terminal as near to a place as one can stand, with water for a ship of this draft and a way to another berth
function put(s, type, o, draft, to) {
  const need = { 1: 0.6, 2: 2, 3: 5 }[draft],
    r = (Sim.BUILD[type].radius || 3) + 1;
  let best = null,
    bd = Infinity;
  for (let y = o.y - r; y <= o.y + r; y++)
    for (let x = o.x - r; x <= o.x + r; x++) {
      const d = Math.hypot(x - o.x, y - o.y);
      if (d >= bd || Sim.placeCheck(s, type, x, y)) continue;
      const b = Sim.berthFor(s, x, y);
      if (b < 0 || s.depth[b] < need || (to != null && !Sim.findPath(s, b, to, draft))) continue;
      best = [x, y];
      bd = d;
    }
  const made = best && Sim.build(s, type, best[0], best[1]);
  return made && made.ok ? made.term : null;
}
// a company that carries what one producer makes to a buyer, with n ships, and money enough not to matter
function producer(seed, n) {
  const s = Sim.create(seed);
  s.money = s.books.capital = 5e6;
  for (const o of s.inds.filter(q => IND[q.type].base && !IND[q.type].offshore && Sim.owns(s, q.x, q.y))) {
    const c = IND[o.type].makes,
      far = b => Math.hypot(b.x - o.x, b.y - o.y);
    const buyers = [
      ...s.inds.filter(b => (IND[b.type].accepts || []).includes(c)),
      ...(Sim.TOWN_CARGO.includes(c) ? s.towns : []),
    ]
      .filter(b => Sim.owns(s, b.x, b.y) && far(b) > 12)
      .sort((a, b) => far(a) - far(b));
    for (const b of buyers.slice(0, 4))
      for (const type of ['coaster', 'barge']) {
        if (!SHIPS[type].carries.includes(c)) continue;
        const A = put(s, 'cargoterm', o, SHIPS[type].draft);
        if (!A) continue;
        const B = put(s, 'cargoterm', b, SHIPS[type].draft, A.berth),
          yard =
            B && (put(s, 'depot', o, SHIPS[type].draft, A.berth) || put(s, 'depot', b, SHIPS[type].draft, A.berth)),
          r = yard && Sim.createRoute(s, [A.id, B.id], type);
        if (r && r.ok) {
          for (let k = 0; k < n; k++) Sim.buyShip(s, r.route.id);
          return { s, o, c, r: r.route, A, B };
        }
        for (const t of [yard, B, A]) if (t) Sim.demolish(s, t.id);
      }
  }
  return null;
}

(async () => {
  await check.section('Rivals leave you your part of the cargo you ship', () => {
    let kept = 0,
      companies = 0,
      met = 0,
      worst = 0;
    for (const seed of [3, 5, 8]) {
      const P = producer(seed, 6);
      if (!check(!!P, `seed ${seed}: a producer with a buyer`)) continue;
      const { s, o, r, c } = P;
      let made = 0,
        yours = 0,
        rivals = 0,
        moved = 0,
        months = 0;
      const stock = () => s.terms.reduce((a, t) => a + ((t.src && t.src[c] && t.src[c][o.id]) || 0), 0);
      let from = 0;
      for (let m = 0; m < 60; m++) {
        s.money = Math.max(s.money, 1e6);
        if (m % 12 === 0) r.touched = s.month; // a route that is looked after
        for (const sh of s.ships) if (sh.seized) Sim.payRansom(s, sh.id);
        if (m === 36) from = stock();
        month(s);
        if (m < 36) continue;
        months++;
        made += o.lastMade;
        moved += o.lastMoved;
        yours += o.lastCarried;
        rivals += o.lastTaken;
        if (o.lastCarried >= 0.6 * o.lastMade) met++;
      }
      companies++;
      worst = Math.max(worst, rivals / made);
      kept += yours / made / 3;
      const gap = Math.abs(moved - yours - rivals - (stock() - from)) / moved;
      check(
        gap < 0.03,
        `seed ${seed}: all that reached a quay is on your ships, on rival ones or still there (${(gap * 100).toFixed(1)}% unexplained)`,
      );
      check(months === 24 && s.rivals.length > 0, 'over two years with rival lines about');
    }
    check(worst < 0.36, `rivals take no more than about three tenths of it: at most ${Math.round(worst * 100)}%`);
    check(kept > 0.7, `six ships carry most of what their producer makes: ${Math.round(kept * 100)}%`);
    check(met >= companies * 12, `and a request to carry 60% of it would be met in ${met} months of ${companies * 24}`);
  });

  await check.section('What rivals may take is kept for each terminal and cargo', () => {
    const P = producer(3, 2),
      { s, A, c } = P;
    for (let m = 0; m < 30; m++) {
      s.money = Math.max(s.money, 1e6);
      month(s);
    }
    const b = reload(s),
      t = Sim.termById(b, A.id);
    check(A.rivalDue && A.rivalDue[c] >= 0, 'it grows as cargo comes in');
    check(
      t.rivalDue[c] === A.rivalDue[c] || Math.abs(t.rivalDue[c] - A.rivalDue[c]) < 0.01,
      'and is saved with the company',
    );
    month(b);
    month(s);
    check(Sim.serialize(b) === Sim.serialize(s), 'which sails on the same from its save');
    const o = JSON.parse(Sim.serialize(s));
    delete o.seal;
    o.terms.find(q => q.id === A.id).rivalDue = { [c]: 'x' };
    let refused = false;
    try {
      Sim.deserialize(JSON.stringify(o));
    } catch {
      refused = true;
    }
    check(refused, 'a save with nonsense there is refused');
  });

  await check.section('Every request can be done', () => {
    // looked at afresh, not with the rules that post them: is there a berth by both places for some ship that carries it?
    const spots = (s, o, type) => {
      if (o.kind !== 'town' && IND[o.type].offshore)
        return s.terms.filter(t => t.builtin && t.ind === o.id).map(t => t.berth);
      const r = Sim.BUILD[type].radius + (o.kind === 'town' ? 3 : 0),
        out = s.terms
          .filter(t => t.type === type && !t.owner && !t.builtin)
          .filter(t => [...Sim.catchment(s, t).towns, ...Sim.catchment(s, t).inds].includes(o))
          .map(t => t.berth);
      for (let y = o.y - r; y <= o.y + r; y++)
        for (let x = o.x - r; x <= o.x + r; x++) if (!Sim.placeCheck(s, type, x, y)) out.push(Sim.berthFor(s, x, y));
      return out;
    };
    const waters = (s, o, type, c) => {
      const out = new Set();
      for (const S of Object.values(SHIPS))
        if (S.kind === kindOf(type) && S.carries.includes(c) && Sim.unlockedAt(s, S.unlock) && Sim.soldHere(s, S))
          for (const b of spots(s, o, type)) if (s.comp[S.draft][b] >= 0) out.add(S.draft + ':' + s.comp[S.draft][b]);
      return out;
    };
    let asked = 0;
    const kinds = new Set(),
      cannot = [];
    for (const seed of [2, 7, 9, 18, 19]) {
      const s = Sim.create(seed),
        seen = new Set();
      for (let m = 0; m < 96; m++) {
        s.money = 1e6;
        month(s);
        for (const r of s.requests) {
          if (seen.has(r.id)) continue;
          seen.add(r.id);
          asked++;
          kinds.add(r.key);
          const o = s.towns.find(t => t.id === r.target) || s.inds.find(i => i.id === r.target),
            pax = r.key === 'serveTown' || r.key === 'growTown',
            c = pax ? 'pax' : r.key === 'deliver' ? r.cargo : IND[o.type].makes,
            type = pax ? 'paxterm' : 'cargoterm',
            here = waters(s, o, type, c),
            others = pax
              ? s.towns
              : r.key === 'deliver'
                ? s.inds.filter(i => IND[i.type].makes === c)
                : [
                    ...s.inds.filter(i => (IND[i.type].accepts || []).includes(c)),
                    ...(Sim.TOWN_CARGO.includes(c) ? s.towns : []),
                  ];
          const ok = others.some(
            q =>
              q !== o &&
              (IND[q.type]?.offshore || Sim.owns(s, q.x, q.y)) &&
              [...waters(s, q, type, c)].some(w => here.has(w)),
          );
          if (!ok) cannot.push(`seed ${seed}: ${r.text}`);
        }
      }
    }
    check(asked >= 50 && kinds.size === 4, `${asked} requests of all ${kinds.size} kinds looked at`);
    check(
      !cannot.length,
      'each has a ship, a berth and somewhere to sail: ' + (cannot.slice(0, 3).join('; ') || 'yes'),
    );
  });

  await check.section('A delivery counts for every buyer in reach of the terminal', () => {
    const P = producer(5, 1),
      { s, B, c } = P,
      first = Sim.catchment(s, B).inds.find(o => (IND[o.type].accepts || []).includes(c));
    if (!check(!!first, 'a terminal by a buyer')) return;
    const twin = { ...first, id: s.nextId++, name: 'Second buyer', received: {}, lastReceived: {}, pending: 0 };
    first.received = {};
    first.pending = 0;
    s.inds.push(twin);
    s.catchCache.clear();
    s.requests = [first, twin].map((o, k) => ({
      id: 900 + k,
      key: 'deliver',
      text: 't',
      target: o.id,
      cargo: c,
      n: 1e6,
      got: 0,
      reward: 0,
      months: 99,
      deadline: 999,
      start: 0,
    }));
    Sim.deliverTo(s, B, c, 100, false);
    check(first.received[c] === 50 && twin.received[c] === 50, 'two buyers side by side share 100 t');
    check(
      s.requests.every(r => r.got === 100),
      'and a request for either counts all of it, not only one for the first',
    );
  });

  await check.section('Pirates come to every company from the third year', () => {
    const styles = {
      'ignores the board': () => {},
      'meets every request': s => {
        s.requests = [];
        for (const t of s.towns) if (t.misses && !t.pirates) t.misses = 0;
      },
    };
    for (const [style, act] of Object.entries(styles)) {
      const firsts = [];
      let calm = 0;
      for (const seed of [1, 2, 4, 6]) {
        const s = Sim.create(seed),
          g = s.suggest,
          a = Sim.build(s, 'paxterm', g.ax, g.ay).term,
          b = Sim.build(s, 'paxterm', g.bx, g.by).term;
        Sim.build(s, 'depot', g.yx, g.yy);
        s.money = 1e6;
        const r = Sim.createRoute(s, [a.id, b.id], g.ship).route;
        for (let k = 0; k < 3; k++) Sim.buyShip(s, r.id);
        let first = null;
        for (let m = 0; m < 48; m++) {
          s.money = Math.max(s.money, 3e5);
          act(s);
          month(s);
          if (s.pirates.length && first == null) first = s.month;
          if (m < 23 && s.pirates.length) calm++;
        }
        firsts.push(first);
      }
      check(!calm, `a company that ${style} sees none in the gentle start`);
      check(
        firsts.every(m => m != null && m <= 42),
        `and has met them by the middle of year 4 (months ${firsts.join(', ')})`,
      );
    }
  });

  await check.section('A town that takes to piracy by itself', () => {
    // plays a company that meets every request until a town does
    const until = seed => {
      const P = producer(seed, 3),
        { s } = P;
      for (let m = 0; m < 48 && !s.pirates.length; m++) {
        s.requests = [];
        s.money = Math.max(s.money, 1e6);
        month(s);
      }
      return { ...P, town: s.towns.find(t => t.pirates) };
    };
    const { s, r, town } = until(3);
    if (!check(!!town, 'one does')) return;
    check(!town.lastCarried, `${town.name} is a town none of your ships serve`);
    check(
      town.misses === 1 && s.pirates.length === 1,
      'with one grievance and one boat, not the two of a town let down three times',
    );
    const news = s.events.find(e => /Pirates sail from/.test(e.msg));
    check(!news || /No ship of yours serves it/.test(news.msg), 'the news says why, and how to end it');
    const near = Math.min(...r.stops.map(id => Sim.termById(s, id)).map(t => Math.hypot(t.x - town.x, t.y - town.y)));
    check(near < 60, `near enough to trouble the cargo route (${Math.round(near)} tiles from its end)`);
    const again = reload(s);
    month(again);
    month(s);
    check(Sim.serialize(again) === Sim.serialize(s), 'a save made meanwhile sails on the same');
    check(s.towns.filter(t => t.pirates).length === 1, 'no second town joins in while it is at it');

    // served, it gives up; and the coast has a year of peace
    const t = s.towns.find(q => q.pirates);
    t.lastCarried = 5;
    Sim.piratesMonthly(s);
    check(!t.pirates && !s.pirates.length && !t.misses, 'your ships carrying its people puts an end to it');
    let quiet = 0;
    while (!s.pirates.length && quiet < 60) {
      s.requests = [];
      s.money = Math.max(s.money, 1e6);
      for (const q of s.towns) if (!q.pirates) q.misses = 0;
      month(s);
      quiet++;
    }
    check(quiet >= 12 && quiet < 40, `the next comes after a year's peace or more (${quiet} months)`);
    const u = s.towns.find(q => q.pirates);
    Sim.easeTown(s, u);
    check(!u.pirates && !s.pirates.length, 'a request met ends it too');
    const sc = Sim.create(3, { scenario: Object.keys(Sim.SCENARIOS)[0] });
    sc.month = 60;
    for (let k = 0; k < 40; k++) Sim.piratesMonthly(sc);
    check(!sc.pirates.length, 'and scenarios still have none');
  });

  await check.section('Things that happen seldom, and still have to be said', () => {
    const said = (s, re) => s.events.some(e => re.test(e.msg));
    const s = Sim.create(5);
    s.money = 1e6;
    for (const type of ['groin', 'seawall']) {
      let spot = null;
      for (let i = 0; i < N * N && !spot; i++)
        if (!Sim.defenceCheck(s, type, i % N, (i / N) | 0)) spot = [i % N, (i / N) | 0];
      Sim.buildDefence(s, type, ...spot);
      s.events.length = 0;
      Sim.erodeTile(s, ...spot);
      check(
        !s.defences.length && said(s, new RegExp(`The sea has taken the ${type}`)),
        `a ${type} the sea takes is in the news`,
      );
    }
    s.money = -9e5;
    s.events.length = 0;
    month(s);
    month(s);
    check(
      said(s, /During the gentle start the bank waits/),
      'a company in the red in the gentle start is told the bank waits',
    );
    const { s: q, A } = producer(5, 0),
      g = Sim.buyGuard(q, 'tender', { mode: 'post', posts: [A.id] });
    for (const r of [...q.routes]) Sim.deleteRoute(q, r.id);
    q.events.length = 0;
    const gone = g.ok && Sim.demolish(q, A.id).ok;
    check(
      gone && said(q, /no port left to guard/) && q.guards[0].mode === 'patrol',
      'a tender whose only port is demolished says so and patrols',
    );
  });
})();
