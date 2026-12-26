// Unit tests: the small functions everything else is built on, each on its own, with the answers worked out by hand.
//   node test/unit.js
'use strict';
const { gzipSync, crc32: zlibCrc } = require('node:zlib');
const check = require('./lib/check.cjs');
const Sim = require('./lib/sim.cjs').sized(100);
const same = (got, want, what) =>
  check(JSON.stringify(got) === JSON.stringify(want), `${what}: ${JSON.stringify(got)}`);
const near = (got, want, what, by = 1e-9) => check(Math.abs(got - want) <= by, `${what}: ${got}`);
const throws = (fn, what) => {
  let e = null;
  try {
    fn();
  } catch (x) {
    e = x;
  }
  check(e && e.damaged, `${what}${e ? `: "${e.message}"` : ' was let through'}`);
};

(async () => {
  await check.section('Dates', () => {
    same(Sim.dateStr({ month: 0 }), 'Jan 2026', 'the first month');
    same(Sim.dateStr({ month: 11 }), 'Dec 2026', 'the last month of the first year');
    same(Sim.dateStr({ month: 24 }), 'Jan 2028', 'the start of the third year');
  });

  await check.section('Tides', () => {
    const at = day => Sim.springNeap({ tick: day * Sim.TPD });
    near(at(0), 1, 'spring tides on the 1st');
    near(at(7.5), Sim.NEAP, 'neaps a week later');
    near(at(15), 1, 'springs again on the 16th');
    near(Sim.tide({ tick: 0 }), 0, 'low water at the start of a day');
    near(
      Math.max(...Array.from({ length: 20 }, (_, k) => Sim.tide({ tick: k }))),
      Sim.TIDE_MAX,
      'high water in the first two days',
      0.02,
    );
  });

  await check.section('Depth and draught', () => {
    same(
      [0.1, 0.3, 0.6, 1.9, 2, 4.9, 5, 9].map(Sim.depthClass),
      [0, 1, 1, 1, 2, 2, 3, 3],
      'depth classes at their edges',
    );
    check(Sim.wetDepth(2, 2), 'a coastal ship crosses 2.0 at any tide');
    check(Sim.wetDepth(1.3, 2) && !Sim.wetDepth(1.1, 2), 'at high water it crosses 1.3, and never 1.1');
    check(Sim.wetDepth(1.1, 2, 1.5), 'and 1.1 up an inlet that magnifies the tide by half');
  });

  await check.section('Rectangles', () => {
    same(
      Sim.rectTiles(3, 2, 2, 1),
      [
        [2, 1],
        [3, 1],
        [2, 2],
        [3, 2],
      ],
      'dragged backwards',
    );
    same(Sim.rectTiles(-2, -2, 0, 0), [[0, 0]], 'half off the map');
    same(Sim.rectTiles(200, 200, 210, 210), [], 'all off the map');
  });

  await check.section('Names', () => {
    same(Sim.cleanName('<b>Tide & Co</b>', 28), 'bTide & Co/b', 'markup loses its brackets');
    same(Sim.cleanName('a\u0000b\u001bc\u007fd'), 'abcd', 'control characters go');
    same(Sim.cleanName(null), '', 'nothing is an empty name');
    same(Sim.cleanName('x'.repeat(99), 28).length, 28, 'a long name is cut');
  });

  await check.section('Prices', () => {
    const land = n => Sim.landPrice({ regions: { bought: n } });
    same(land(0), 250000, 'the first region');
    same(land(1), 350000, 'the second costs 40% more');
    near(land(9) / land(8), 1.1, 'past the eighth, each costs 10% more', 0.01);
    const ship = Object.keys(Sim.SHIPS).find(k => Sim.SHIPS[k].unlock === 0);
    same(
      Sim.shipPrice({ month: 0 }, ship),
      Math.round(Sim.SHIPS[ship].price * 0.6),
      'a starter ship is 40% off at first',
    );
    same(Sim.shipPrice({ month: 600 }, ship), Sim.SHIPS[ship].price, 'and full price later');
    same(Sim.fuelPrice({ month: 3, seed: 1 }), 1, 'fuel is steady in the gentle start');
    const fuel = Array.from({ length: 300 }, (_, m) => Sim.fuelPrice({ month: 24 + m, seed: 5 }));
    check(
      fuel.every(p => p > 0.3 && p < 1.7),
      `then stays between 0.3 and 1.7 of that: ${Math.min(...fuel).toFixed(2)} to ${Math.max(...fuel).toFixed(2)}`,
    );
    check(
      Object.values(Sim.SHIPS).every(S => Sim.fuelShare(S) >= 0.45 && Sim.fuelShare(S) <= 0.7),
      "fuel is 45% to 70% of every ship's cost",
    );
  });

  await check.section('Interest', () => {
    same(Sim.interestDue({ month: 0, loan: 300000, money: 0 }), 0, 'none in the first two years');
    const late = { month: 600, loan: 100000, money: 0 };
    same(Sim.interestDue(late), 500, 'half a per cent a month on the loan');
    same(Sim.interestDue({ ...late, money: -100000 }), 1000, 'and the same on cash below zero');
    same(Sim.interestDue({ ...late, money: -100000, sandbox: true }), 500, 'but not in the sandbox');
  });

  await check.section('What counts as a sound company', () => {
    const s = Sim.create(1);
    check(Sim.healthy(s), 'a new one is');
    for (const [k, v] of [
      ['money', NaN],
      ['money', Infinity],
      ['loan', -1],
      ['loan', 1e9],
      ['month', NaN],
    ])
      check(!Sim.healthy({ ...s, [k]: v }), `${k} of ${v} is not`);
    check(!Sim.healthy(null), 'nor is nothing');
  });

  await check.section('Checksums and unpacking', () => {
    const text = Buffer.from('The tide waits for nobody. '.repeat(400) + 'é海');
    same(Sim.crc32(text) >>> 0, zlibCrc(text) >>> 0, "the checksum matches zlib's");
    same(Sim.crc32(Buffer.from('123456789')) >>> 0, 0xcbf43926, 'and the published test value');
    for (const level of [0, 1, 9])
      check(
        Buffer.from(Sim.gunzip(gzipSync(text, { level }))).equals(text),
        `unpacks what zlib packed at level ${level}`,
      );
    throws(() => Sim.gunzip(Buffer.from('not gzip at all')), 'something that is not gzip is refused');
    const bad = gzipSync(text);
    bad[Math.floor(bad.length / 2)] ^= 0xff;
    throws(() => Sim.gunzip(bad), 'a flipped byte is refused');
    throws(() => Sim.gunzip(gzipSync(Buffer.alloc(5e6)), 1e6), 'more than the limit is refused');
  });
})();
