// What the land and water do to a company over years, each measured against the same world without it, and faults found
// by playing long games with every kind of ship (2027-01-01).
const check = require('./lib/check.cjs');
const S = require('./lib/sim.cjs');
const N = S.N;
const months = (s, n) => {
  for (let k = 0; k < n * S.TPD * S.DPM; k++) S.tick(s);
};
// the first site on the map for a building whose berth is in water `comp` of draft class d
function siteOn(s, type, d, comp) {
  for (let y = 2; y < N - 2; y++)
    for (let x = 2; x < N - 2; x++) {
      if (S.placeCheck(s, type, x, y)) continue;
      const b = S.berthFor(s, x, y);
      if (b >= 0 && s.comp[d][b] === comp) return [x, y];
    }
  return null;
}
// a company with its first ferry route, as First steps suggests it
function ferry(seed) {
  const s = S.create(seed, { sandbox: true }),
    g = s.suggest;
  const a = S.build(s, 'paxterm', g.ax, g.ay).term,
    b = S.build(s, 'paxterm', g.bx, g.by).term;
  S.build(s, 'depot', g.yx, g.yy);
  const r = S.createRoute(s, [a.id, b.id], g.ship).route;
  S.buyShip(s, r.id);
  return { s, a, b, r, sh: s.ships[0] };
}

(async () => {
  await check.section('Silt that closes a channel even to river craft gives a warning, and the game goes on.', () => {
    // one shallow tile between two waters, dredged for river ferries, on a coast where it silts up again in months
    const s = S.create(247, { sandbox: true, coast: 'delta' });
    let route = null;
    for (let i = N * 3; i < N * (N - 3) && !route; i++) {
      const x = i % N,
        y = (i / N) | 0;
      if (x < 3 || x > N - 4 || s.kind[i] !== 1 || s.comp[1][i] >= 0 || s.depth[i] < 0.05 || s.depth[i] > 0.55)
        continue;
      for (const [p, q] of [
        [i - 1, i + 1],
        [i - N, i + N],
      ]) {
        const cp = s.comp[1][p],
          cq = s.comp[1][q];
        if (route || cp < 0 || cq < 0 || cp === cq) continue;
        const A = siteOn(s, 'paxterm', 1, cp),
          B = siteOn(s, 'paxterm', 1, cq);
        if (!A || !B) continue;
        const a = S.build(s, 'paxterm', ...A),
          b = S.build(s, 'paxterm', ...B);
        if (!a.ok || !b.ok || !S.dredge(s, [[x, y]], 2).ok) continue;
        const Y = siteOn(s, 'depot', 1, s.comp[1][a.term.berth]);
        if (Y) S.build(s, 'depot', ...Y);
        const r = S.createRoute(s, [a.term.id, b.term.id], 'riverferry');
        if (r.ok && S.buyShip(s, r.route.id).ok) route = r.route;
      }
    }
    check(route, 'river ferries sail through a tile dredged by hand');
    let said = null;
    for (let m = 0; m < 24 && !said; m++) {
      months(s, 1);
      said = s.events.find(e => /^Silt has closed the way/.test(e.msg));
    }
    check(said, `when it silts up they are told so, in month ${s.month}: ${said && said.msg}`);
    const t = s.tick;
    months(s, 3);
    check(s.tick > t, 'and the months go on');
  });

  await check.section('A ship the sea bed has cut off, on a route that is still open, gets back to it.', () => {
    const { s, a, sh, r } = ferry(5),
      d = S.SHIPS[sh.type].draft;
    months(s, 1);
    // the nearest shallows to its route that it could never float over, as silt would leave them under it
    const strand = near => {
      let best = null;
      for (let i = 0; i < N * N; i++) {
        if (s.depth[i] < 0.2 || s.comp[d][i] >= 0) continue;
        const f = Math.hypot((i % N) - (near % N), ((i / N) | 0) - ((near / N) | 0));
        if (!best || f < best[0]) best = [f, i];
      }
      for (const t of s.terms) {
        t.docked = [];
        t.queue = [];
      }
      Object.assign(sh, { state: 'lost', path: null, x: (best[1] % N) + 0.5, y: ((best[1] / N) | 0) + 0.5 });
      return best[1];
    };
    const at = strand(a.berth);
    check(!S.findPath(s, at, a.berth, d), 'there is no way from the water it lies in');
    const trips = sh.trips;
    months(s, 2);
    check(
      sh.state !== 'lost' && sh.trips > trips,
      `within two months it has called at ${sh.trips - trips} ports again`,
    );
    check(
      s.events.some(e => e.msg.startsWith('The sea bed had cut ' + sh.name)),
      'and the player is told how',
    );
    // a route that is itself closed is not opened this way
    const far = S.termById(s, r.stops[1]),
      was = s.comp[d][far.berth];
    strand(a.berth);
    s.comp[d][far.berth] = -1;
    s.pathCache.clear();
    for (let k = 0; k < 200; k++) S.tick(s);
    check(sh.state === 'lost', 'on a closed route it waits until the way is open');
    s.comp[d][far.berth] = was;
    s.pathCache.clear();
    for (let k = 0; k < 200; k++) S.tick(s);
    check(sh.state !== 'lost', 'and sails once it is');
  });

  await check.section('A building that is gone leaves the books, and the bank lends nothing on it.', () => {
    const s = S.create(3);
    s.money = 5e6;
    S.openBooks(s, s.money);
    let spot = null;
    for (let i = 0; i < N * N && !spot; i++)
      if (!S.placeCheck(s, 'cargoterm', i % N, (i / N) | 0)) spot = [i % N, (i / N) | 0];
    const credit = S.creditLimit(s);
    for (let k = 0; k < 100; k++) S.demolish(s, S.build(s, 'cargoterm', ...spot).term.id);
    months(s, 1);
    check(
      Math.abs(s.books.sheet.works) < 1 && S.creditLimit(s) === credit,
      `a hundred terminals built and demolished leave $${Math.round(s.books.sheet.works)} in the books and the credit limit at $${S.creditLimit(s).toLocaleString('en-US')}`,
    );
    const t = S.build(s, 'cargoterm', ...spot).term;
    months(s, 24);
    const held = s.books.sheet.works;
    S.demolish(s, t.id);
    months(s, 1);
    const L = s.last,
      left = s.books.sheet.works,
      x = s.books.sheet;
    check(
      held > 16000 && left < 1 && Math.abs(L.scrapped + L.refunds - held) < 1,
      `one two years old: $${Math.round(held).toLocaleString('en-US')} in the books becomes a refund of $${L.refunds.toLocaleString('en-US')} and a loss of $${Math.round(L.scrapped).toLocaleString('en-US')}`,
    );
    check(Math.abs(x.assets - x.owed - x.capital - x.retained) < 0.01, 'and the books still balance to the cent');
    // one the sea takes, and one from a save that did not keep when it was built
    const o = S.build(s, 'cargoterm', ...spot).term;
    delete o.built;
    S.loseTerminal(s, o);
    months(s, 1);
    const y = s.books.sheet;
    check(
      s.last.refunds === 10000 && s.last.scrapped > 0 && Math.abs(y.assets - y.owed - y.capital - y.retained) < 0.01,
      'the same for a terminal the sea takes, whenever it was built',
    );
  });

  await check.section(
    'Groins and breakwaters gather sand once the sea starts to move it, in the eleventh year.',
    () => {
      const seed = 62,
        plain = S.create(seed, { sandbox: true }),
        start = Float64Array.from(plain.depth);
      const shore = (x, y) => {
        let best = 9;
        for (let dy = -4; dy <= 4; dy++)
          for (let dx = -4; dx <= 4; dx++)
            if (S.inMap(x + dx, y + dy) && start[(y + dy) * N + x + dx] <= 0.2)
              best = Math.min(best, Math.hypot(dx, dy));
        return best;
      };
      const sand = (s, at, from) => {
        let sum = 0;
        for (const [x, y] of at)
          for (let dy = -4; dy <= 4; dy++)
            for (let dx = -4; dx <= 4; dx++) {
              const i = (y + dy) * N + x + dx;
              if (S.inMap(x + dx, y + dy) && start[i] > 0.2 && !at.some(([X, Y]) => X === x + dx && Y === y + dy))
                sum += from[i] - s.depth[i];
            }
        return sum;
      };
      months(plain, S.ERODE_FROM + 1); // its first January
      for (const type of ['groin', 'breakwater']) {
        const s = S.create(seed, { sandbox: true }),
          at = [];
        for (let y = 5; y < N - 5 && at.length < 4; y += 3)
          for (let x = 5; x < N - 5 && at.length < 4; x += 3) {
            if (S.defenceCheck(s, type, x, y) || (type === 'breakwater' && (shore(x, y) < 2 || shore(x, y) > 4)))
              continue;
            if (S.buildDefence(s, type, x, y).ok) at.push([x, y]);
          }
        const built = Float64Array.from(s.depth); // a breakwater's rock slopes into the tiles beside it
        months(s, S.ERODE_FROM + 1);
        const got = sand(s, at, built),
          bare = sand(plain, at, start);
        check(
          at.length === 4 && got > bare + 1,
          `four ${type}s have raised the sea bed round them by ${got.toFixed(1)} in all in the first January (${bare.toFixed(1)} without them)`,
        );
      }
    },
  );
})();
