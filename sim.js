// Coastwise: the shipping simulation. It has no DOM and no rendering, so it runs in the browser or headless in Node.
(function (root) {
  'use strict';
  // One copy of the simulation per map size. A 160 × 160 world with regions is built around the standard
  // 100 × 100 map, so the bigger copy calls on the smaller one to make its starting coast.
  const SIZES = {};
  // map sizes: 100 (one coast), 160 (a ring of eight regions around it) and 220 (a second ring of sixteen more)
  function sized(n) {
    n = +n === 220 ? 220 : +n === 160 ? 160 : 100;
    return SIZES[n] || (SIZES[n] = make(n));
  }
  const SMALLER = { 160: 100, 220: 160 };
  function make(N) {
    // ---------------------------------------------------------------- constants
    const NC = N + 1;
    const K = N / 100,
      AREA = K * K; // scale factors for larger maps
    const TPD = 10,
      DPM = 30; // ticks per day, days per month
    const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const START_YEAR = 2026;

    // depth needed for each draft class: 1 = rivers and shallows, 2 = open water, 3 = deep water
    const NEED = [0, 0.6, 2.0, 5.0];
    const DEPTH_CLASS = ['Land', 'Shallows', 'Open water', 'Deep water'];
    function depthClass(d) {
      return d < 0.6 ? (d > 0.2 ? 1 : 0) : d < 2 ? 1 : d < 5 ? 2 : 3;
    }

    // Whether a table has an entry of its own under a name that came from outside (a save, a saved setting, a caller): a
    // plain lookup would also find names every object is born with, such as constructor and toString.
    const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

    const CARGO = {
      pax: { name: 'Passengers', unit: 'people', rate: 0.32, fast: 8, color: '#d6336c' },
      ore: { name: 'Ore', unit: 't', rate: 0.34, fast: 30, color: '#8a6a4a' },
      timber: { name: 'Timber', unit: 't', rate: 0.36, fast: 25, color: '#6a8f3a' },
      food: { name: 'Food', unit: 't', rate: 0.45, fast: 12, color: '#e8a33a' },
      oil: { name: 'Oil', unit: 'kL', rate: 0.4, fast: 30, color: '#343a40' },
      goods: { name: 'Goods', unit: 'crates', rate: 0.55, fast: 15, color: '#3b82c4' },
      steel: { name: 'Steel', unit: 't', rate: 0.48, fast: 25, color: '#5f6b7a' },
      fuel: { name: 'Fuel', unit: 'kL', rate: 0.5, fast: 18, color: '#c2255c' },
      stone: { name: 'Stone', unit: 't', rate: 0.3, fast: 35, color: '#9a9a8e' },
      fish: { name: 'Fish', unit: 't', rate: 0.58, fast: 6, color: '#22b8cf' },
      cement: { name: 'Cement', unit: 't', rate: 0.5, fast: 30, color: '#adb5bd' },
      lumber: { name: 'Lumber', unit: 't', rate: 0.46, fast: 25, color: '#c08552' },
    };
    const CARGO_KEYS = Object.keys(CARGO);
    const TOWN_CARGO = ['goods', 'food', 'fuel', 'cement', 'lumber']; // what towns take at docks
    const townLedger = () => Object.fromEntries(['pax', ...TOWN_CARGO].map(k => [k, 0]));
    function ratioOf(D, c) {
      return typeof D.ratio === 'object' ? D.ratio[c] || 0 : D.ratio;
    }

    const IND = {
      mine: { name: 'Mine', makes: 'ore', base: 210 },
      forest: { name: 'Forest', makes: 'timber', base: 180 },
      farm: { name: 'Farm', makes: 'food', base: 195 },
      oilrig: { name: 'Oil rig', makes: 'oil', base: 450, offshore: true },
      steelmill: { name: 'Steel mill', accepts: ['ore'], makes: 'steel', ratio: 0.7 },
      factory: {
        name: 'Factory',
        accepts: ['ore', 'timber', 'steel'],
        makes: 'goods',
        ratio: { ore: 0.5, timber: 0.6, steel: 1.1 },
      },
      refinery: { name: 'Refinery', accepts: ['oil'], makes: 'fuel', ratio: 0.6 },
      quarry: { name: 'Quarry', makes: 'stone', base: 240 },
      fishery: { name: 'Fishery', makes: 'fish', base: 165 },
      cementworks: { name: 'Cement works', accepts: ['stone'], makes: 'cement', ratio: 0.6 },
      cannery: { name: 'Cannery', accepts: ['fish'], makes: 'food', ratio: 0.9 },
      sawmill: { name: 'Sawmill', accepts: ['timber'], makes: 'lumber', ratio: 0.75 },
    };
    const BASE_TYPES = ['mine', 'forest', 'farm', 'quarry', 'fishery'];

    const DRY_GOODS = ['ore', 'timber', 'food', 'goods', 'steel', 'stone', 'fish', 'cement', 'lumber'];
    const SHIPS = {
      riverferry: {
        name: 'River ferry',
        kind: 'pax',
        carries: ['pax'],
        cap: 45,
        draft: 1,
        speed: 0.3,
        price: 14000,
        run: 250,
        unlock: 0,
      },
      barge: {
        name: 'River barge',
        kind: 'cargo',
        carries: DRY_GOODS,
        cap: 90,
        draft: 1,
        speed: 0.24,
        price: 16000,
        run: 280,
        unlock: 0,
      },
      coastferry: {
        name: 'Coastal ferry',
        kind: 'pax',
        carries: ['pax'],
        cap: 140,
        draft: 2,
        speed: 0.42,
        price: 48000,
        run: 1100,
        unlock: 0,
      },
      coaster: {
        name: 'Feeder ship',
        kind: 'cargo',
        carries: CARGO_KEYS.filter(c => c !== 'pax'),
        cap: 260,
        draft: 2,
        speed: 0.36,
        price: 52000,
        run: 1200,
        unlock: 0,
      },
      tanker: {
        name: 'Tanker',
        kind: 'cargo',
        carries: ['oil', 'fuel'],
        cap: 900,
        draft: 3,
        speed: 0.4,
        price: 120000,
        run: 2600,
        unlock: 5000,
      },
      liner: {
        name: 'Cruise ship',
        kind: 'pax',
        carries: ['pax'],
        cap: 520,
        draft: 3,
        onboard: { rate: 0.5, after: 2 },
        speed: 0.55,
        price: 180000,
        run: 4200,
        unlock: 25000,
      },
      container: {
        name: 'Container ship',
        kind: 'cargo',
        carries: ['goods', 'food', 'timber', 'steel', 'lumber', 'cement', 'fish'],
        cap: 900,
        draft: 3,
        speed: 0.48,
        price: 160000,
        run: 3600,
        unlock: 25000,
      },
      hydrofoil: {
        name: 'Fast catamaran',
        kind: 'pax',
        carries: ['pax'],
        cap: 160,
        draft: 2,
        premium: 1.18, // passengers pay more to arrive sooner
        speed: 0.8,
        price: 110000,
        run: 2900,
        unlock: 80000,
      },
      ctanker: {
        name: 'Coastal tanker',
        kind: 'cargo',
        carries: ['oil', 'fuel'],
        cap: 380,
        draft: 2,
        speed: 0.36,
        price: 68000,
        run: 1500,
        unlock: 2500,
      },
      pusher: {
        name: 'Pusher convoy',
        kind: 'cargo',
        carries: ['ore', 'stone', 'timber', 'lumber', 'cement', 'steel', 'food'],
        cap: 230,
        draft: 1,
        speed: 0.22,
        price: 42000,
        run: 650,
        unlock: 10000,
      },
      reefer: {
        name: 'Reefer',
        kind: 'cargo',
        carries: ['fish', 'food'],
        cap: 240,
        draft: 2,
        speed: 0.56,
        price: 82000,
        run: 1900,
        unlock: 10000,
      },
      nightferry: {
        name: 'Night ferry',
        kind: 'pax',
        carries: ['pax'],
        cap: 340,
        draft: 2,
        onboard: { rate: 0.2, after: 1 },
        speed: 0.46,
        price: 115000,
        run: 2500,
        unlock: 50000,
      },
      bulk: {
        name: 'Bulk carrier',
        kind: 'cargo',
        carries: ['ore', 'stone', 'timber', 'cement', 'steel'],
        cap: 1500,
        draft: 3,
        speed: 0.38,
        price: 200000,
        run: 4100,
        unlock: 120000,
      },
      ultra: {
        name: 'Ultra container ship',
        kind: 'cargo',
        carries: ['goods', 'food', 'lumber', 'cement', 'steel', 'fish'],
        cap: 2600,
        draft: 3,
        speed: 0.5,
        price: 400000,
        run: 8200,
        unlock: 200000,
      },
      // for the new coasts: an ice-strengthened barge that sails on through the winter ice (sold on the ice coast only),
      // and a hovercraft that rides over mud flats, shallows and ice at any tide
      icebarge: {
        name: 'Ice-class barge',
        kind: 'cargo',
        carries: DRY_GOODS,
        cap: 70,
        draft: 1,
        speed: 0.22,
        price: 30000,
        run: 520,
        unlock: 0,
        iceClass: true,
        coasts: ['ice'],
      },
      hovercraft: {
        name: 'Hovercraft',
        kind: 'pax',
        carries: ['pax'],
        cap: 70,
        draft: 1,
        speed: 0.62,
        price: 50000,
        run: 1200,
        unlock: 2500,
        hover: true,
      },
    };
    // a ship or coast guard type sold only on some coasts
    function soldHere(s, D) {
      return !D.coasts || D.coasts.includes(coastOf(s));
    }

    const BUILD = {
      paxterm: { name: 'Passenger terminal', cost: 15000, upkeep: 250, radius: 4 },
      cargoterm: { name: 'Cargo terminal', cost: 20000, upkeep: 350, radius: 5 },
      depot: { name: 'Shipyard', cost: 10000, upkeep: 100 },
    };
    // berths per terminal: three to start, a fourth at 10,000 units delivered, a fifth at 120,000
    const BERTH_STEPS = [
      [0, 3],
      [10000, 4],
      [120000, 5],
    ];
    function maxBerths(s) {
      let m = 3;
      for (const [at, n] of BERTH_STEPS) if (unlockedAt(s, at)) m = n;
      return m;
    }
    const TERM_HOLD = 3000; // the most of one cargo a terminal holds; output past that is turned away
    const BERTH_COST = 12000,
      BERTH_UPKEEP = 150,
      DEEP_BERTH_COST = 25000,
      DEEP_BERTH_UNLOCK = 5000,
      DEEP_BERTH_UPKEEP = 200;
    // a terminal's monthly upkeep with its extra berths and deep-water berth: the accounts and the route planner both use it
    function termUpkeep(t) {
      return BUILD[t.type].upkeep + Math.max(0, (t.berths || 1) - 1) * BERTH_UPKEEP + (t.deep ? DEEP_BERTH_UPKEEP : 0);
    }
    const DREDGE = { 2: { cost: 2500, depth: 2.6, unlock: 0 }, 3: { cost: 9000, depth: 5.6, unlock: 25000 } };
    // Building up land: raises water or low ground to dry land 0.6 high. $2,000 a tile plus $1,500 for each unit of
    // depth filled, so a shallow bank is cheap and the open sea is not.
    const FILL = { cost: 2000, perDepth: 1500, height: 0.6 };
    // Tides: charted depths are at low water. High water comes once every two days (two seconds at normal speed, slow
    // enough to watch the shore flood and drain), so water just short of a ship's draft is passable at high water: ships
    // wait at anchor for it. Rivers have rapids that need a lock.
    // The range follows the moon. At spring tides (new and full moon, the 1st and 16th of each month) the open coast's
    // tide adds 0.8; at neap tides, a week later, only 0.52. A long, narrow inlet funnels the tide and magnifies it, as
    // in the Bay of Fundy: each tile's factor (s.tideAmp, 1 to 2.3) multiplies the open coast's tide there.
    const TIDE_MAX = 0.8,
      TIDE_PERIOD = TPD * 2,
      TIDAL_FLOOR = 0.25,
      LUNAR_HALF = 15,
      NEAP = 0.65;
    // 1 at spring tides, NEAP at neap tides
    function springNeap(s) {
      const d = (s.tick / TPD) % LUNAR_HALF;
      return NEAP + (1 - NEAP) * (0.5 + 0.5 * Math.cos((2 * Math.PI * d) / LUNAR_HALF));
    }
    function tideRange(s) {
      return TIDE_MAX * springNeap(s);
    }
    // the open coast's tide now: low water at the start of each cycle and high water halfway through
    function tide(s) {
      return tideRange(s) * (0.5 - 0.5 * Math.cos((2 * Math.PI * (s.tick % TIDE_PERIOD)) / TIDE_PERIOD));
    }
    function ampAt(s, i) {
      return s.tideAmp ? 1 + s.tideAmp[i] / 100 : 1;
    }
    function tideAt(s, i) {
      return tide(s) * ampAt(s, i);
    }
    // the most the tide ever adds at a tile: high water at spring tides
    function maxTideAt(s, i) {
      return TIDE_MAX * ampAt(s, i);
    }
    const LOCK = { cost: 25000, upkeep: 200, ticks: 6, maxDraft: 2 };
    // pilots: a fee per call by ship size and a slower approach; without one, a 3% chance per call of running aground
    const PILOT_FEE = [0, 25, 60, 150],
      PILOT_SLOW = 0.8,
      GROUND_RISK = 0.03,
      GROUND_REPAIR = 0.08,
      GROUND_DAYS = 3;
    // `pay` is what each unit earns and `pull` its weight where a rival shares the source; `pax` and `cargo` are how much of
    // what is made comes to your terminals at that price, rival or no rival. High fares pay when ships fill anyway, Low when
    // they would sail half empty.
    const FARES = [
      { name: 'Low', pay: 0.85, pull: 1.35, pax: 1.25, cargo: 1.1 },
      { name: 'Standard', pay: 1, pull: 1, pax: 1, cargo: 1 },
      { name: 'High', pay: 1.2, pull: 0.7, pax: 0.78, cargo: 0.85 },
    ];
    const inList = (list, k) => Number.isInteger(k) && k >= 0 && k < list.length;
    const fareOf = s => FARES[s.fareLevel == null ? 1 : s.fareLevel];
    const fareDraw = (s, c) => (c === 'pax' ? fareOf(s).pax : fareOf(s).cargo);
    const RIVAL_COMMIT = 24,
      RIVAL_EVERY = 4,
      RIVAL_CAPITAL = 150000;
    // a service a rival closed because it lost money is not tried again, by any line, for this many months (ten years)
    const RIVAL_SHUN = 120;
    const PAX_PER = 180; // people in a town for each passenger a day
    // Maps are drawn to have a first route worth sailing, judged by the sums of the version that first drew them, so that a
    // seed gives the same sea in every version. `MAP` asks estimateRoute for those sums.
    const MAP = { map: true },
      PAX_PER_MAP = 250;
    const TOWN_MAX = 30000; // a town grows no bigger
    const LOAN_MAX = 300000,
      LOAN_STEP = 25000,
      LOAN_SHARE = 0.4, // of what the company's ships, buildings and land stand at in its books
      LOAN_CAP = 1e8, // more than any company's limit could come to: a save that owes more was made up
      LOAN_RATE = 0.005;
    // Gentle start: two supported years, then the help fades out over the third year.
    const GENTLE_MONTHS = 24,
      RAMP_MONTHS = 12,
      STARTER_DISCOUNT = 0.4,
      RUN_DISCOUNT = 0.3;
    function intensity(s) {
      return Math.max(0, Math.min(1, (s.month - GENTLE_MONTHS) / RAMP_MONTHS));
    }
    function gentle(s) {
      return s.month < GENTLE_MONTHS;
    }
    function shipPrice(s, type) {
      const S = SHIPS[type];
      return Math.round(S.price * (S.unlock === 0 ? 1 - STARTER_DISCOUNT * (1 - intensity(s)) : 1));
    }
    // Old ships cost more to keep going: from their tenth year, 4% more each year, up to 60% more. Renewing one trades it in
    // for a new ship of the same kind, which sails on from where the old one was.
    const AGE_FROM = 10,
      AGE_STEP = 0.04,
      AGE_MOST = 0.6;
    function shipYears(s, sh) {
      return sh.built == null ? 0 : Math.max(0, (s.month - sh.built) / 12);
    }
    function ageMult(s, sh) {
      return 1 + Math.min(AGE_MOST, Math.max(0, shipYears(s, sh) - AGE_FROM) * AGE_STEP) * settled(s);
    }
    // A company saved before ships aged and fuel had a price meets both over two years from the day it is loaded, not at
    // once: 0 on that day, 1 when they count in full (always, for a company started with them).
    const SETTLE_MONTHS = 24;
    function settled(s) {
      return s.rulesFrom ? Math.min(1, (s.month - s.rulesFrom) / SETTLE_MONTHS) : 1;
    }
    // Fuel is part of what a ship costs to run, more of it for a fast ship. Its price wanders with the months, worked out from
    // the map's seed so a company saved and reloaded sees the same prices, and holds still during the gentle start.
    function fuelPrice(s, month = s.month) {
      if (month < GENTLE_MONTHS) return 1;
      const settle = Math.min(1, (month - GENTLE_MONTHS) / RAMP_MONTHS) * settled(s); // no sudden jump the month it starts to move
      return 1 + settle * ((wander(s, month, 9, 71) - 0.5) * 0.6 + (wander(s, month, 40, 72) - 0.5) * 0.8);
    }
    // a value from 0 to 1 that drifts with the months, turning about every `span` of them: the same for the same map
    function wander(s, month, span, salt) {
      const a = month / span,
        k = Math.floor(a),
        u = a - k,
        w = u * u * (3 - 2 * u),
        h = i => hash2(i, salt, (s.seed || 1) >>> 0);
      return h(k) * (1 - w) + h(k + 1) * w;
    }
    // 'a river ferry', 'an ultra container ship'
    const aName = S => (/^[aeiou]/i.test(S.name) ? 'an ' : 'a ') + S.name.toLowerCase();
    const manyOf = S => S.name.replace(/y$/, 'ie') + 's'; // River ferries, Feeder ships
    const fuelShare = S => clamp(0.35 + S.speed * 0.5, 0.45, 0.7);
    // how hard a route's ships are driven: fuel burned an hour goes up with about the cube of speed
    const PACES = [
      { name: 'Slow', speed: 0.9, burn: 0.5 },
      { name: 'Normal', speed: 1, burn: 1 },
      { name: 'Fast', speed: 1.12, burn: 1.6 },
    ];
    const paceOf = r => PACES[r && r.pace != null ? r.pace : 1];
    // a ship's running cost this month, before its age and the start-up discount
    function shipRun(s, S, r) {
      const f = fuelShare(S);
      return S.run * (1 - f + f * fuelPrice(s) * paceOf(r).burn);
    }
    function runMult(s) {
      return 1 - RUN_DISCOUNT * (1 - intensity(s));
    }
    // the part of a ship's running cost that is not fuel: her crew and her keep
    const crewCost = (s, sh) => SHIPS[sh.type].run * (1 - fuelShare(SHIPS[sh.type])) * runMult(s) * ageMult(s, sh);
    // What passengers spend aboard, each: nothing on the first day or two, then a rate a day for up to ten days. The days
    // are the ones the ship should take at her route's pace, not the ones she did, so being held up never pays.
    const ONBOARD_DAYS = 10;
    function onboardSpend(S, d, pace) {
      if (!S.onboard) return 0;
      return S.onboard.rate * clamp(d / (S.speed * pace * TPD) - S.onboard.after, 0, ONBOARD_DAYS);
    }
    const START_MONEY = 250000;
    const SANDBOX_MONEY = 1e9; // sandbox mode: money topped up monthly, everything unlocked, no foreclosure
    // (from 10,000 units on, half of what they paid before 0.5.0: a company of two ships left alone for 25 years used to earn
    // more from these than from its trade)
    const MILESTONES = [
      { at: 500, title: 'First voyages', grant: 5000, unlocks: 'A first grant' },
      { at: 1000, title: 'Ferry line', grant: 8000, unlocks: 'A grant' },
      { at: 2500, title: 'Coastal line', grant: 15000, unlocks: 'Coastal tanker, hovercraft' },
      { at: 5000, title: 'Harbour line', grant: 40000, unlocks: 'Tanker, deep-water berths, cutter' },
      {
        at: 10000,
        title: 'River company',
        grant: 25000,
        unlocks: 'Pusher convoy, reefer, a fourth berth per terminal',
      },
      { at: 15000, title: 'Port company', grant: 30000, unlocks: 'A bigger grant' },
      {
        at: 25000,
        title: 'Shipping house',
        grant: 35000,
        unlocks: 'Cruise ship, container ship, deep dredging, patrol boat',
      },
      { at: 35000, title: 'Coastwise trader', grant: 35000, unlocks: 'A grant' },
      { at: 50000, title: 'Fleet operator', grant: 35000, unlocks: 'Night ferry' },
      { at: 65000, title: 'Merchant fleet', grant: 40000, unlocks: 'A bigger grant' },
      { at: 80000, title: 'Sea lane', grant: 45000, unlocks: 'Fast catamaran' },
      { at: 120000, title: 'Bulk trader', grant: 50000, unlocks: 'Bulk carrier, a fifth berth per terminal' },
      { at: 160000, title: 'Trading house', grant: 55000, unlocks: 'A bigger grant' },
      { at: 200000, title: 'Global carrier', grant: 60000, unlocks: 'Ultra container ship' },
      { at: 275000, title: 'Line of the tides', grant: 70000, unlocks: 'A bigger grant' },
      { at: 350000, title: 'Ocean line', grant: 80000, unlocks: 'A bigger grant' },
      { at: 600000, title: 'Shipping empire', grant: 100000, unlocks: 'A bigger grant' },
      { at: 1000000, title: 'Admiral of the coast', grant: 300000, unlocks: 'A bigger grant' },
      { at: 1500000, title: 'Legend of the sea', grant: 500000, unlocks: 'A bigger grant' },
      { at: 2500000, title: 'Master of the seven seas', grant: 750000, unlocks: 'The last title' },
    ];
    const TOWN_NAMES = [
      'Gullhaven',
      'Saltmere',
      'Corran Bay',
      'Eastreach',
      'Mossford',
      'Kelpwick',
      'Brindle Point',
      'Westholm',
      'Ashcove',
      'Tarn Ferry',
      'Lowwater',
      'Pellin',
      'Skerry Head',
      'Dunmarsh',
      'Rookstead',
      'Halbard',
      'Merrow',
      'Stillwater',
      'Fennick',
      'Garth Sound',
      'Oyster Reach',
      'Calder',
      'Seaholme',
      'Wrack Point',
      'Fallowmouth',
      'Penhallow',
      'Selby Quay',
      'Marram',
      'Tidewell',
      'Holloway',
      'Cardew',
      'Brackenford',
      'Shingle Bay',
      'Ottery',
      'Gannet Rock',
      'Wendlow',
      'Hythe Green',
      'Saltash End',
      'Crannock',
      'Mire End',
    ];
    const ROUTE_COLORS = [
      '#e8590c',
      '#1c7ed6',
      '#d6336c',
      '#2b8a3e',
      '#7048e8',
      '#0c8599',
      '#e67700',
      '#5c940d',
      '#862e9c',
      '#c92a2a',
      '#087f5b',
      '#364fc7',
    ];
    const DIRS8 = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1],
    ];

    // ---------------------------------------------------------------- helpers
    const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
    const idx = (x, y) => y * N + x;
    const inMap = (x, y) => x >= 0 && y >= 0 && x < N && y < N;
    function rnd(s) {
      s.rng = (s.rng + 0x6d2b79f5) | 0;
      let t = s.rng;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    function hash2(x, y, seed) {
      let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041)) | 0;
      h = Math.imul(h ^ (h >>> 13), 1274126177);
      h ^= h >>> 16;
      return (h >>> 0) / 4294967296;
    }
    function vnoise(x, y, seed) {
      const ix = Math.floor(x),
        iy = Math.floor(y),
        fx = x - ix,
        fy = y - iy;
      const u = fx * fx * (3 - 2 * fx),
        v = fy * fy * (3 - 2 * fy);
      const a = hash2(ix, iy, seed),
        b = hash2(ix + 1, iy, seed),
        c = hash2(ix, iy + 1, seed),
        d = hash2(ix + 1, iy + 1, seed);
      return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
    }
    function fbm(x, y, seed) {
      let s = 0,
        amp = 0.5,
        f = 1,
        norm = 0;
      for (let o = 0; o < 5; o++) {
        s += amp * vnoise(x * f, y * f, seed + o * 17);
        norm += amp;
        amp *= 0.5;
        f *= 2;
      }
      return s / norm;
    }
    const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
    function fail(msg) {
      return { ok: false, msg };
    }
    function ev(s, t, msg, x, y) {
      s.events.push({ t, msg, x, y });
      if (s.events.length > 300) s.events.splice(0, 100);
    }
    const SEASONS = ['winter', 'spring', 'summer', 'autumn'];
    function season(s) {
      return Math.floor((((s.month % 12) + 1) % 12) / 3);
    }
    function seasonName(s) {
      return SEASONS[season(s)];
    }
    // seasonal output: summer crowds, the autumn harvest, winter fuel and timber
    const SEASON_MULT = {
      pax: [0.75, 1.0, 1.45, 0.95],
      food: [0.5, 0.9, 1.0, 1.7],
      timber: [1.2, 1.0, 0.9, 1.0],
      oil: [1.15, 1.0, 0.9, 1.0],
      ore: [0.9, 1.0, 1.05, 1.05],
      stone: [0.85, 1.0, 1.05, 1.05],
      fish: [0.7, 1.0, 1.2, 1.0],
    };
    function seasonMult(s, c) {
      const m = SEASON_MULT[c];
      return m ? m[season(s)] : 1;
    }
    function dateStr(s) {
      return MONTHS[s.month % 12] + ' ' + (START_YEAR + Math.floor(s.month / 12));
    }

    // ---------------------------------------------------------------- creation
    // Every map guarantees a good first route and a deep-water site near a town. A seed whose map misses either
    // is regenerated from a derived seed, so the same seed always gives the same map.
    function create(seed, opts) {
      if (GRID && !(opts && opts.open)) return expandFrom(sized(SMALLER[N]).create(seed, opts));
      seed = seed >>> 0 || 1;
      let s = null,
        g = null,
        attempt = 0;
      for (; attempt < 16; attempt++) {
        s = createWorld(attempt ? (seed + attempt * 7919) >>> 0 : seed, opts);
        g = mapGuarantees(s);
        if (g.ok) break;
      }
      s.seed = seed;
      s.mapAttempt = attempt;
      s.suggest = g.route
        ? {
            a: g.route.a.town.id,
            b: g.route.b.town.id,
            ax: g.route.a.x,
            ay: g.route.a.y,
            bx: g.route.b.x,
            by: g.route.b.y,
            ship: g.route.type,
          }
        : null;
      if (s.suggest && g.cargo) {
        const q = g.cargo.buyer,
          gc = g.cargo,
          taken = [
            [g.route.a.x, g.route.a.y],
            [g.route.b.x, g.route.b.y],
            [gc.a.x, gc.a.y],
            [gc.b.x, gc.b.y],
          ];
        s.suggest.cargo = {
          ind: gc.ind.id,
          buyer: q.id,
          buyerIsTown: !!s.towns.includes(q),
          cargo: gc.cargo,
          ship: gc.type,
          ax: gc.a.x,
          ay: gc.a.y,
          bx: gc.b.x,
          by: gc.b.y,
        };
        // one shipyard for both first routes where their ships can reach it; otherwise a second by the cargo route
        const pd = SHIPS[g.route.type].draft,
          cd = SHIPS[gc.type].draft;
        const y1 = yardSite(s, g.route.a, pd, taken);
        if (y1) {
          s.suggest.yx = y1.x;
          s.suggest.yy = y1.y;
          taken.push([y1.x, y1.y]);
        }
        if (!y1 || !findPath(s, y1.b, gc.a.b, cd)) {
          const y2 = yardSite(s, gc.a, cd, taken);
          if (y2) {
            s.suggest.cargo.yx = y2.x;
            s.suggest.cargo.yy = y2.y;
          }
        }
      }
      // sea stacks off the rocky headlands, clear of the sites First steps marks
      const sg = s.suggest,
        keep = sg
          ? [
              [sg.ax, sg.ay],
              [sg.bx, sg.by],
              [sg.yx, sg.yy],
              ...(sg.cargo
                ? [
                    [sg.cargo.ax, sg.cargo.ay],
                    [sg.cargo.bx, sg.cargo.by],
                    [sg.cargo.yx, sg.cargo.yy],
                  ]
                : []),
            ].filter(([x]) => x != null)
          : [];
      // (and clear of towns and industries, where the deep-water and oil sites are); if a stack still spoils a guarantee,
      // this map has none
      const near = [...s.towns, ...s.inds].map(o => [o.x, o.y]);
      placeStacks(
        s,
        (x, y) =>
          keep.every(([kx, ky]) => Math.abs(kx - x) > 5 || Math.abs(ky - y) > 5) &&
          near.every(([kx, ky]) => Math.abs(kx - x) > 3 || Math.abs(ky - y) > 3),
        (s.seed + s.mapAttempt * 7919) >>> 0,
      );
      recomputeWater(s);
      if (s.stack.some(v => v) && !mapGuarantees(s).ok) {
        s.stack.fill(0);
        recomputeWater(s);
      }
      updateIce(s, true);
      const sc = opts && opts.scenario && SCENARIOS[opts.scenario];
      if (sc) {
        s.scenario = { id: opts.scenario, start: 0, months: sc.months, done: false, failed: false, streak: 0 };
        s.money = sc.money;
        s.guide.off = true;
      }
      openBooks(s, s.money);
      return s;
    }
    function paxSiteNear(s, town, minDepth) {
      let best = null,
        bd = 1e9;
      for (let dy = -6; dy <= 6; dy++)
        for (let dx = -6; dx <= 6; dx++) {
          const x = town.x + dx,
            y = town.y + dy;
          if (!inMap(x, y) || placeCheck(s, 'paxterm', x, y)) continue;
          const b = berthFor(s, x, y);
          if (b < 0 || s.depth[b] < minDepth) continue;
          const d = Math.hypot(dx, dy);
          if (d < bd) {
            bd = d;
            best = { x, y, b, town };
          }
        }
      return best;
    }
    // A would-be terminal for planning: what estimateRoute and catchment need, without building anything.
    function siteTerm(s, type, site) {
      return {
        id: 'site:' + type + ':' + site.x + ',' + site.y,
        type,
        x: site.x,
        y: site.y,
        berth: site.b,
        berthDepth: s.depth[site.b],
        name: '',
      };
    }
    // Monthly profit of a one-ship route once the start-up discounts are gone, counting a shipyard's upkeep too.
    const FIRST_MIN_PROFIT = 300,
      FIRST_NEAREST = 5;
    function fullProfit(e, type) {
      return e.profit - (SHIPS[type].run - e.run) - BUILD.depot.upkeep;
    }
    // The most profitable passenger route between two towns, for a river or coastal ferry; the first steps lead here.
    function firstRoute(s) {
      const near = [1, 2].map(d => s.towns.map(t => paxSiteNear(s, t, NEED[d])).filter(Boolean));
      let best = null;
      for (const type of ['riverferry', 'coastferry']) {
        const sites = near[SHIPS[type].draft - 1];
        // on the biggest open sea only each town's nearest few partners are priced, which keeps a new map quick
        const nearest =
          N > 160
            ? sites.map(p =>
                sites
                  .filter(q => q !== p)
                  .sort(
                    (u, v) =>
                      dist(p.town.x, p.town.y, u.town.x, u.town.y) - dist(p.town.x, p.town.y, v.town.x, v.town.y),
                  )
                  .slice(0, FIRST_NEAREST),
              )
            : null;
        for (let a = 0; a < sites.length; a++)
          for (let b = a + 1; b < sites.length; b++) {
            if (nearest && !nearest[a].includes(sites[b]) && !nearest[b].includes(sites[a])) continue;
            const d = dist(sites[a].town.x, sites[a].town.y, sites[b].town.x, sites[b].town.y);
            if (d < 8 * K || d > 60 * K) continue;
            const A = siteTerm(s, 'paxterm', sites[a]),
              B = siteTerm(s, 'paxterm', sites[b]);
            if (catchment(s, A).towns.some(t => catchment(s, B).towns.includes(t))) continue;
            const e = estimateRoute(s, [A, B], type, 1, MAP);
            if (!e || !e.ok) continue;
            const full = fullProfit(e, type);
            if (!best || full > best.full)
              best = { a: sites[a], b: sites[b], d, len: e.legs[0].days, type, full, est: e };
          }
      }
      return best && best.full >= FIRST_MIN_PROFIT ? best : null;
    }
    // cargo-terminal sites within reach of a place: the nearest that fits small craft and the nearest that fits coastal ships
    function cargoSitesNear(s, o, R, taken) {
      const out = [];
      for (const need of [NEED[1], NEED[2]]) {
        let best = null,
          bd = 1e9;
        for (let dy = -R; dy <= R; dy++)
          for (let dx = -R; dx <= R; dx++) {
            const x = o.x + dx,
              y = o.y + dy;
            if (
              !inMap(x, y) ||
              placeCheck(s, 'cargoterm', x, y) ||
              (taken && taken.some(([X, Y]) => Math.max(Math.abs(X - x), Math.abs(Y - y)) <= 1))
            )
              continue;
            const b = berthFor(s, x, y);
            if (b < 0 || s.depth[b] < need) continue;
            const d = Math.hypot(dx, dy);
            if (d < bd) {
              bd = d;
              best = { x, y, b };
            }
          }
        if (best && !out.some(q => q.x === best.x && q.y === best.y)) out.push(best);
      }
      return out;
    }
    // The most profitable cargo route from a mine, forest or farm to a buyer, for a barge or a feeder ship.
    function firstCargo(s, taken) {
      let best = null;
      for (const o of s.inds) {
        const D = IND[o.type];
        if (!D.base || D.offshore) continue;
        const c = D.makes,
          from = cargoSitesNear(s, o, 4, taken);
        let buyers = [
          ...s.inds.filter(q => (IND[q.type].accepts || []).includes(c)),
          ...(TOWN_CARGO.includes(c) ? s.towns : []),
        ];
        if (N > 160)
          buyers = buyers.sort((u, v) => dist(o.x, o.y, u.x, u.y) - dist(o.x, o.y, v.x, v.y)).slice(0, FIRST_NEAREST);
        for (const q of buyers)
          for (const tb of cargoSitesNear(s, q, 4, taken))
            for (const ta of from)
              for (const type of ['barge', 'coaster']) {
                if (!SHIPS[type].carries.includes(c)) continue;
                const A = siteTerm(s, 'cargoterm', ta),
                  B = siteTerm(s, 'cargoterm', tb);
                const e = estimateRoute(s, [A, B], type, 1, MAP);
                if (!e || !e.ok || !e.carried[c]) continue;
                const full = fullProfit(e, type) + BUILD.depot.upkeep; // the passenger route's shipyard serves this one too when they share water
                if (!best || full > best.full) best = { a: ta, b: tb, ind: o, buyer: q, cargo: c, type, full, est: e };
              }
      }
      return best && best.full >= FIRST_MIN_PROFIT ? best : null;
    }
    // a cargo terminal site near a town whose berth touches the main deep-water body (a deep-water berth then makes it usable)
    // a site near a town whose berth touches the main deep water; kept 3 tiles clear of the refinery's deep site,
    // so a deep shipyard or second deep terminal always has somewhere to go
    function deepSite(s, avoid) {
      const comp = s.comp[3],
        main = mainDeep(s);
      if (main < 0) return null;
      for (const t of s.towns)
        for (let dy = -7; dy <= 7; dy++)
          for (let dx = -7; dx <= 7; dx++) {
            const x = t.x + dx,
              y = t.y + dy;
            if (
              !inMap(x, y) ||
              placeCheck(s, 'cargoterm', x, y) ||
              (avoid && Math.max(Math.abs(avoid.x - x), Math.abs(avoid.y - y)) < 3)
            )
              continue;
            const b = berthFor(s, x, y);
            if (b < 0) continue;
            const bx = b % N,
              by = (b / N) | 0;
            for (const [ex, ey] of DIRS8) {
              const X = bx + ex,
                Y = by + ey;
              if (inMap(X, Y) && comp[idx(X, Y)] === main) return { x, y, b, town: t };
            }
          }
      return null;
    }
    // a cargo-terminal site within reach of the refinery whose berth touches the main deep water, so the first tanker
    // has a refinery to sail to as soon as tankers and deep-water berths unlock
    function oilSite(s) {
      const ref = s.inds.find(o => o.type === 'refinery');
      if (!ref) return null;
      const main = mainDeep(s);
      if (main < 0) return null;
      const comp = s.comp[3],
        r = BUILD.cargoterm.radius;
      for (let dy = -r; dy <= r; dy++)
        for (let dx = -r; dx <= r; dx++) {
          const x = ref.x + dx,
            y = ref.y + dy;
          if (!inMap(x, y) || placeCheck(s, 'cargoterm', x, y)) continue;
          const b = berthFor(s, x, y);
          if (b < 0) continue;
          const bx = b % N,
            by = (b / N) | 0;
          for (const [ex, ey] of DIRS8.slice(0, 4)) {
            const X = bx + ex,
              Y = by + ey;
            if (inMap(X, Y) && comp[idx(X, Y)] === main) return { x, y, b, ind: ref };
          }
        }
      return null;
    }
    function mainDeep(s) {
      const comp = s.comp[3],
        count = new Map();
      for (let i = 0; i < N * N; i++) if (comp[i] >= 0) count.set(comp[i], (count.get(comp[i]) || 0) + 1);
      let main = -1,
        mn = 0;
      for (const [id, n] of count)
        if (n > mn) {
          mn = n;
          main = id;
        }
      return main;
    }
    // a shipyard site near a planned terminal, on water a ship of this draft can sail from to that terminal
    function yardSite(s, site, draft, taken) {
      for (let r = 1; r <= 8; r++)
        for (let dy = -r; dy <= r; dy++)
          for (let dx = -r; dx <= r; dx++) {
            if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
            const x = site.x + dx,
              y = site.y + dy;
            if (!inMap(x, y) || placeCheck(s, 'depot', x, y) || taken.some(([X, Y]) => X === x && Y === y)) continue;
            const b = berthFor(s, x, y);
            if (b < 0 || !wetDepth(s.depth[b], draft, ampAt(s, b)) || !findPath(s, b, site.b, draft)) continue;
            return { x, y, b };
          }
      return null;
    }
    function mapGuarantees(s) {
      const route = firstRoute(s),
        cargo = firstCargo(
          s,
          route
            ? [
                [route.a.x, route.a.y],
                [route.b.x, route.b.y],
              ]
            : null,
        ),
        oil = oilSite(s),
        deep = deepSite(s, oil);
      s.catchCache.clear();
      return { ok: !!(route && cargo && deep && oil), route, cargo, deep, oil };
    }
    function createWorld(seed, opts) {
      const sandbox = !!(opts && opts.sandbox);
      const s = {
        // game: the game's first name, kept so every save still loads
        version: SAVE_VERSION,
        game: 'wakeline',
        seed,
        rng: seed | 0,
        tick: 0,
        day: 0,
        month: 0,
        companyName: 'Coastwise Shipping',
        money: sandbox ? SANDBOX_MONEY : START_MONEY,
        sandbox,
        loan: 0,
        negMonths: 0,
        gameOver: false,
        hc: new Float32Array(NC * NC),
        depth: new Float32Array(N * N),
        kind: new Uint8Array(N * N),
        dredged: new Uint8Array(N * N),
        trees: new Uint8Array(N * N),
        occ: new Int32Array(N * N),
        towns: [],
        inds: [],
        terms: [],
        routes: [],
        ships: [],
        nextId: 1,
        N,
        rivals: [],
        rivalShips: [],
        dockFee: 1,
        storm: 0,
        guards: [],
        pirates: [],
        delivered: 0,
        milestone: 0,
        piratesSunk: 0,
        requests: [],
        requestLog: [],
        reqSeq: 1,
        rapid: new Uint8Array(N * N),
        reef: new Uint8Array(N * N),
        stack: new Uint8Array(N * N),
        defences: [],
        erode: [],
        hc0: new Map(),
        stormMonth: false,
        coastal: { silt: !(opts && opts.silt === false), erosion: !(opts && opts.erosion === false) },
        coast: opts && hasOwn(COASTS, opts.coast) ? opts.coast : 'classic',
        locks: [],
        fareLevel: 1,
        fareNext: null,
        rulesFrom: 0,
        edited: false,
        pressure: 0,
        cargoTotals: {},
        guide: { done: [], off: false },
        challenges: {},
        msLog: [],
        playSec: 0,
        scenario: null,
        maxLoan: 0,
        month0: null,
        last: null,
        history: [],
        stats: {},
        events: [],
        dirty: { tiles: new Set(), corners: new Set(), all: true, objects: true },
      };
      initDerived(s);
      generate(s);
      recomputeWater(s);
      if (!deepSite(s)) {
        carveDeepHarbour(s);
        recomputeWater(s);
      }
      if (!oilSite(s)) {
        const ref = s.inds.find(o => o.type === 'refinery');
        if (ref) {
          carveDeepHarbour(s, [ref], BUILD.cargoterm.radius);
          recomputeWater(s);
        }
      }
      if (!deepSite(s, oilSite(s))) {
        carveDeepHarbour(
          s,
          s.towns.filter(t => {
            const o = oilSite(s);
            return !o || dist(t.x, t.y, o.x, o.y) > 8;
          }),
        );
        recomputeWater(s);
      }
      clearCutReef(s); // a deep harbour may have been dug through the reef
      // sea stacks off the rocky headlands, then the tide's reach and the waves' exposure from the finished coast
      s.wave = waveFrom(s);
      coastFields(s);
      recomputeWater(s);
      s.month0 = newLedger();
      daily(s, true);
      return s;
    }
    // Deep water usually lies offshore, out of reach of any town's quay. When no town has a quay site touching it,
    // carve one natural deep channel along water from the main deep body to the nearest town's quay site.
    function carveDeepHarbour(s, near, reach) {
      const comp = s.comp[3],
        main = mainDeep(s);
      if (main < 0) return false;
      const goal = new Set(),
        R = reach || 7;
      for (const t of near || s.towns)
        for (let dy = -R; dy <= R; dy++)
          for (let dx = -R; dx <= R; dx++) {
            const x = t.x + dx,
              y = t.y + dy;
            if (!inMap(x, y) || placeCheck(s, 'cargoterm', x, y)) continue;
            const b = berthFor(s, x, y);
            if (b >= 0) goal.add(b);
          }
      if (!goal.size) return false;
      const from = new Int32Array(N * N).fill(-2),
        q = new Int32Array(N * N);
      let qh = 0,
        qt = 0;
      for (let i = 0; i < N * N; i++)
        if (comp[i] === main) {
          from[i] = -1;
          q[qt++] = i;
        }
      let hit = -1;
      while (qh < qt && hit < 0) {
        const c = q[qh++],
          x = c % N,
          y = (c / N) | 0;
        for (const [dx, dy] of DIRS8.slice(0, 4)) {
          const X = x + dx,
            Y = y + dy;
          if (!inMap(X, Y)) continue;
          const m = idx(X, Y);
          if (from[m] !== -2 || s.depth[m] < 0.6) continue;
          from[m] = c;
          q[qt++] = m;
          if (goal.has(m)) {
            hit = m;
            break;
          }
        }
      }
      if (hit < 0) return false;
      let x0 = N,
        y0 = N,
        x1 = 0,
        y1 = 0;
      for (let c = hit; c >= 0 && comp[c] !== main; c = from[c]) {
        const x = c % N,
          y = (c / N) | 0;
        carveTile(s, x, y, 5.6, 0);
        x0 = Math.min(x0, x);
        y0 = Math.min(y0, y);
        x1 = Math.max(x1, x);
        y1 = Math.max(y1, y);
      }
      refreshDepth(s, x0 - 1, y0 - 1, x1 + 1, y1 + 1);
      return true;
    }
    // ---------------------------------------------------------------- regions
    // The world is the standard 100 × 100 map in the middle (the home coast) with rings of new coast 30 tiles wide
    // around it: one ring of eight regions makes the 160 × 160 world, a second ring of sixteen more the 220 × 220 world
    // new games use. The player starts with the home coast and buys regions one at a time, each touching land already
    // owned. Ships sail anywhere; building needs owned land.
    const RING = 30,
      CORE = 100;
    const GRIDS = {
      160: { cuts: [0, 30, 130, 160], ids: ['nw', 'n', 'ne', 'w', 'c', 'e', 'sw', 's', 'se'] },
      220: {
        cuts: [0, 30, 60, 160, 190, 220],
        ids: [
          'fnw',
          'fnnw',
          'fn',
          'fnne',
          'fne',
          'fwnw',
          'nw',
          'n',
          'ne',
          'fene',
          'fw',
          'w',
          'c',
          'e',
          'fe',
          'fwsw',
          'sw',
          's',
          'se',
          'fese',
          'fsw',
          'fssw',
          'fs',
          'fsse',
          'fse',
        ],
      },
    };
    const GRID = GRIDS[N] || null,
      G_W = GRID ? GRID.cuts.length - 1 : 1;
    const REGION_GRID = GRID ? GRID.ids : ['c'];
    const REGION_DIR = {
      nw: 'North-west',
      n: 'North',
      ne: 'North-east',
      w: 'West',
      c: 'Home',
      e: 'East',
      sw: 'South-west',
      s: 'South',
      se: 'South-east',
      fnw: 'Far north-west',
      fnnw: 'Far north, west',
      fn: 'Far north',
      fnne: 'Far north, east',
      fne: 'Far north-east',
      fwnw: 'Far west, north',
      fw: 'Far west',
      fwsw: 'Far west, south',
      fene: 'Far east, north',
      fe: 'Far east',
      fese: 'Far east, south',
      fsw: 'Far south-west',
      fssw: 'Far south, west',
      fs: 'Far south',
      fsse: 'Far south, east',
      fse: 'Far south-east',
    };
    // the first region costs $250,000 and each one after it 40% more, up to the eighth (the first ring); past that each
    // costs 10% more than the one before, so the outer ring is a goal for a large company rather than out of reach
    const LAND_PRICE = 250000,
      LAND_STEP = 1.4,
      LAND_STEP_FAR = 1.1,
      LAND_NEAR = 8;
    function cellOf(v) {
      const c = GRID.cuts;
      for (let k = 1; k < c.length; k++) if (v < c[k]) return k - 1;
      return c.length - 2;
    }
    function regionAt(x, y) {
      if (!GRID) return 'c';
      return REGION_GRID[cellOf(y) * G_W + cellOf(x)];
    }
    function regionRect(id) {
      if (!GRID) return { x0: 0, y0: 0, x1: N, y1: N };
      const k = REGION_GRID.indexOf(id),
        c = GRID.cuts,
        cx = k % G_W,
        cy = (k / G_W) | 0;
      return { x0: c[cx], y0: c[cy], x1: c[cx + 1], y1: c[cy + 1] };
    }
    function owns(s, x, y) {
      return !s.regions || s.regions.owned.includes(regionAt(x, y));
    }
    function ownedArea(s) {
      if (!s.regions) return AREA;
      return (
        s.regions.owned.reduce((a, id) => {
          const r = regionRect(id);
          return a + (r.x1 - r.x0) * (r.y1 - r.y0);
        }, 0) / 10000
      );
    }
    function landPrice(s) {
      const b = s.regions ? s.regions.bought : 0;
      return (
        Math.round(
          (LAND_PRICE *
            Math.pow(LAND_STEP, Math.min(b, LAND_NEAR)) *
            Math.pow(LAND_STEP_FAR, Math.max(0, b - LAND_NEAR))) /
            5000,
        ) * 5000
      );
    }
    function regionNeighbours(id) {
      const k = REGION_GRID.indexOf(id),
        cx = k % G_W,
        cy = (k / G_W) | 0,
        out = [];
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const X = cx + dx,
          Y = cy + dy;
        if (X >= 0 && Y >= 0 && X < G_W && Y < G_W) out.push(REGION_GRID[Y * G_W + X]);
      }
      return out;
    }
    function regionName(s, id) {
      if (id === 'c') return 'Home coast';
      const r = regionRect(id);
      let wet = 0,
        n = 0;
      for (let y = r.y0; y < r.y1; y += 2)
        for (let x = r.x0; x < r.x1; x += 2) {
          n++;
          if (s.depth[idx(x, y)] > 0.2) wet++;
        }
      return REGION_DIR[id] + (wet / n > 0.75 ? ' waters' : wet / n < 0.2 ? ' hills' : ' coast');
    }
    function regionInfo(s, id) {
      const r = regionRect(id),
        inside = o => o.x >= r.x0 && o.x < r.x1 && o.y >= r.y0 && o.y < r.y1;
      const owned = owns(s, r.x0, r.y0),
        inds = {};
      for (const o of s.inds.filter(inside)) inds[o.type] = (inds[o.type] || 0) + 1;
      let why = '';
      if (!s.regions) why = 'All of this map is yours';
      else if (owned) why = 'Yours';
      else if (!regionNeighbours(id).some(n => s.regions.owned.includes(n))) why = 'Buy a region beside it first';
      else if (s.money < landPrice(s)) why = 'Needs $' + landPrice(s).toLocaleString('en-US') + ' in cash';
      return {
        id,
        name: regionName(s, id),
        ...r,
        owned,
        price: owned ? 0 : landPrice(s),
        canBuy: !why,
        why,
        towns: s.towns.filter(inside).map(t => t.name),
        pop: s.towns.filter(inside).reduce((a, t) => a + t.pop, 0),
        inds,
        cx: (r.x0 + r.x1) / 2,
        cy: (r.y0 + r.y1) / 2,
      };
    }
    function buyRegion(s, id) {
      if (!s.regions) return fail('All of this map is already yours');
      if (!REGION_GRID.includes(id)) return fail('There is no such region');
      const info = regionInfo(s, id);
      if (info.owned) return fail('You already own the ' + info.name);
      if (!info.canBuy)
        return fail(
          info.why === 'Buy a region beside it first'
            ? 'Land is bought outward: buy a region beside the ' + info.name + ' first'
            : 'Not enough money: the ' + info.name + ' costs $' + info.price.toLocaleString('en-US'),
        );
      s.money -= info.price;
      s.month0.building += info.price;
      s.month0.land = (s.month0.land || 0) + info.price;
      s.regions.owned.push(id);
      s.regions.bought++;
      s.regions.spent = (s.regions.spent || 0) + info.price;
      // ownership changes no heights: repaint the region's tiles and the edge tiles around it (the water shader reads
      // ownership every frame), rather than rebuilding the whole terrain mesh
      const rr = regionRect(id);
      for (let y = Math.max(0, rr.y0 - 1); y < Math.min(N, rr.y1 + 1); y++)
        for (let x = Math.max(0, rr.x0 - 1); x < Math.min(N, rr.x1 + 1); x++) s.dirty.tiles.add(idx(x, y));
      s.dirty.objects = true;
      s.catchCache.clear();
      ev(
        s,
        'good',
        `You bought the ${info.name} for $${info.price.toLocaleString('en-US')}. You can build ports, shipyards and locks there now. The next region costs $${landPrice(s).toLocaleString('en-US')}.`,
        Math.round(info.cx),
        Math.round(info.cy),
      );
      return { ok: true, price: info.price, name: info.name };
    }
    // Builds a world one ring bigger around a smaller one (a new one, or an older save): 100 → 160 → 220. The ring's terrain continues
    // the home coast's own height field past its edges, blended over a few tiles where the home coast was carved,
    // and gets rivers, trees, towns and industries of its own. Nothing on the home coast changes except its position.
    function expandFrom(old) {
      const M = old.N || 100,
        MC = M + 1,
        OFF = (N - M) / 2,
        BASE = (N - CORE) / 2,
        TILE = ['depth', 'kind', 'dredged', 'trees', 'occ', 'rapid', 'reef', 'stack'];
      const s = {};
      for (const k of Object.keys(old))
        if (
          ![
            'rivalShun',
            'comp',
            'stepCost',
            'compMark',
            'compGen',
            'crossed',
            'batchWater',
            'pathCache',
            'astar',
            'catchCache',
            'pathStats',
            'hc',
            'ice',
            'iceOpen',
            'tideAmp',
            'expo',
            'hc0',
            ...TILE,
          ].includes(k)
        )
          s[k] = old[k];
      s.N = N;
      s.events = old.events || [];
      s.dirty = { tiles: new Set(), corners: new Set(), all: true, objects: true };
      s.hc = new Float32Array(NC * NC);
      s.depth = new Float32Array(N * N);
      s.kind = new Uint8Array(N * N);
      s.dredged = new Uint8Array(N * N);
      s.trees = new Uint8Array(N * N);
      s.occ = new Int32Array(N * N);
      s.rapid = new Uint8Array(N * N);
      s.reef = new Uint8Array(N * N);
      s.stack = new Uint8Array(N * N);
      if (!old.reef) old.reef = new Uint8Array(M * M);
      if (!old.stack) old.stack = new Uint8Array(M * M);
      const coast = coastOf(old);
      const core = (x, y) => x >= OFF && y >= OFF && x < OFF + M && y < OFF + M,
        ring = (x, y) => inMap(x, y) && !core(x, y);
      const gseed = old.mapAttempt ? (old.seed + old.mapAttempt * 7919) >>> 0 : old.seed;
      // the home coast falls from hills in the west to open sea in the east; past its edges that slope folds back,
      // so the west ring has valleys and lakes and the east ring a far shore with islands across the sound
      // (u, v) are measured from the home coast's corner, so every ring continues the same height field
      const fold = u => (u < 0 ? -u * 1.6 : u > CORE ? CORE - (u - CORE) * 2.4 : u);
      const raw = (u, v) => coastRaw(coast, u, v, fold(u) / CORE, gseed);
      const CM = CORE + 1,
        vals = new Float32Array(CM * CM);
      for (let j = 0; j <= CORE; j++) for (let i = 0; i <= CORE; i++) vals[j * CM + i] = raw(i, j);
      const sea = Float32Array.from(vals).sort()[Math.floor(vals.length * (COAST_SEA[coast] || 0.6))];
      const shape = r => coastShape(coast, r - sea);
      for (let j = 0; j <= N; j++)
        for (let i = 0; i <= N; i++) {
          const u = i - OFF,
            v = j - OFF,
            cu = Math.max(0, Math.min(M, u)),
            cv = Math.max(0, Math.min(M, v)),
            edge = old.hc[cv * MC + cu];
          if (u === cu && v === cv) {
            s.hc[j * NC + i] = edge;
            continue;
          }
          const t = Math.min(1, Math.max(Math.abs(u - cu), Math.abs(v - cv)) / 12),
            w = t * t * (3 - 2 * t);
          s.hc[j * NC + i] = edge * (1 - w) + shape(raw(i - BASE, j - BASE)) * w;
        }
      for (let y = 0; y < M; y++)
        for (let x = 0; x < M; x++) {
          const a = y * M + x,
            b = (y + OFF) * N + x + OFF;
          for (const k of TILE) s[k][b] = old[k][a];
        }
      const derive = () => {
        for (let y = 0; y < N; y++)
          for (let x = 0; x < N; x++)
            if (ring(x, y)) {
              const i = idx(x, y),
                d = tileDepthFromCorners(s, x, y);
              s.depth[i] = d;
              s.kind[i] = d > 0.2 ? s.kind[i] || 1 : 0;
            }
      };
      derive();
      // where home-coast water behind rapids reaches its edge, a strip of shore keeps the ring's water away from it,
      // so a lock is still the only way in
      const oc = old.comp && old.comp[1];
      if (oc) {
        const cnt = new Map();
        for (let i = 0; i < oc.length; i++) if (oc[i] >= 0) cnt.set(oc[i], (cnt.get(oc[i]) || 0) + 1);
        const om = [...cnt].sort((a, b) => b[1] - a[1])[0][0];
        for (let y = 0; y < M; y++)
          for (let x = 0; x < M; x++) {
            if (x > 1 && y > 1 && x < M - 2 && y < M - 2) continue;
            const i = y * M + x;
            if (oc[i] < 0 || oc[i] === om) continue;
            for (let dy = -3; dy <= 3; dy++)
              for (let dx = -3; dx <= 3; dx++) {
                const X = x + OFF + dx,
                  Y = y + OFF + dy;
                if (!ring(X, Y)) continue;
                for (const [cx, cy] of [
                  [X, Y],
                  [X + 1, Y],
                  [X, Y + 1],
                  [X + 1, Y + 1],
                ]) {
                  if (cx >= OFF && cy >= OFF && cx <= OFF + M && cy <= OFF + M) continue; // the home coast's own corners stay
                  const k = cy * NC + cx;
                  if (s.hc[k] < 1.2) s.hc[k] = 1.2;
                }
              }
          }
        derive();
      }
      // rivers from the ring's high ground
      const starts = [];
      const want = Math.round((6 * (N * N - M * M)) / 15600); // six for the first ring, more for a wider one
      for (let tries = 0; tries < (900 * want) / 6 && starts.length < want; tries++) {
        const x = 3 + Math.floor(rnd(s) * (N - 6)),
          y = 3 + Math.floor(rnd(s) * (N - 6));
        if (ring(x, y) && s.depth[idx(x, y)] < -3 && !starts.some(r => dist(r.x, r.y, x, y) < 18))
          starts.push({ x, y });
      }
      for (const r0 of starts) carveRiver(s, r0.x, r0.y, ring);
      applyCoast(s, ring, gseed);
      derive();
      connectWaters(s, core, 30);
      derive();
      // ponds of a few tiles left cut off are filled in: they are too small for a port, and no ship could reach one
      for (let pass = 0; pass < 3; pass++) {
        const c = new Int32Array(N * N).fill(-1),
          q = new Int32Array(N * N),
          sizes = [],
          inCore = [];
        let id = 0;
        const wetT = i => s.depth[i] >= NEED[1] && s.rapid[i] !== 1;
        for (let i = 0; i < N * N; i++) {
          if (c[i] >= 0 || !wetT(i)) continue;
          let h = 0,
            t = 0,
            n = 0,
            k = false;
          q[t++] = i;
          c[i] = id;
          while (h < t) {
            const v = q[h++];
            n++;
            const x = v % N,
              y = (v / N) | 0;
            if (core(x, y)) k = true;
            for (const [dx, dy] of [
              [1, 0],
              [-1, 0],
              [0, 1],
              [0, -1],
            ]) {
              const X = x + dx,
                Y = y + dy;
              if (!inMap(X, Y)) continue;
              const m = idx(X, Y);
              if (c[m] < 0 && wetT(m)) {
                c[m] = id;
                q[t++] = m;
              }
            }
          }
          sizes.push(n);
          inCore.push(k);
          id++;
        }
        const main = sizes.indexOf(Math.max(...sizes));
        let filled = 0;
        for (let i = 0; i < N * N; i++)
          if (c[i] >= 0 && c[i] !== main && !inCore[c[i]] && sizes[c[i]] < 16) {
            const x = i % N,
              y = (i / N) | 0;
            filled++;
            for (const [cx, cy] of [
              [x, y],
              [x + 1, y],
              [x, y + 1],
              [x + 1, y + 1],
            ])
              if (!(cx >= OFF && cy >= OFF && cx <= OFF + M && cy <= OFF + M)) {
                const k = cy * NC + cx;
                if (s.hc[k] < 0.5) s.hc[k] = 0.5;
              }
          }
        derive();
        if (!filled) break;
      }
      for (let y = 0; y < N; y++)
        for (let x = 0; x < N; x++) {
          const i = idx(x, y);
          if (!ring(x, y) || s.depth[i] > -0.4) continue;
          if (fbm((x - BASE) / 9, (y - BASE) / 9, gseed + 3) > 0.56 && s.depth[i] > -6)
            s.trees[i] = 1 + Math.floor(rnd(s) * 3);
        }
      // everything on the old map moves by the ring's width
      const mv = i => (i == null || i < 0 ? i : ((i / M) | 0) * N + (i % M) + OFF * N + OFF);
      const at = o => {
        if (o && typeof o.x === 'number') {
          o.x += OFF;
          o.y += OFF;
        }
      };
      for (const o of [...s.towns, ...s.inds, ...s.locks]) at(o);
      for (const t of s.terms) {
        at(t);
        t.berth = mv(t.berth);
      }
      for (const lk of s.locks) lk.i = mv(lk.i);
      for (const sh of [...s.ships, ...s.rivalShips]) {
        at(sh);
        if (typeof sh.px === 'number') {
          sh.px += OFF;
          sh.py += OFF;
        }
        if (sh.path) sh.path = Int32Array.from(sh.path, mv);
        if (typeof sh.lockPass === 'number' && sh.lockPass >= 0) sh.lockPass = mv(sh.lockPass);
      }
      for (const b of [...(s.guards || []), ...(s.pirates || [])]) {
        at(b);
        if (typeof b.px === 'number') {
          b.px += OFF;
          b.py += OFF;
        }
        if (b.path) b.path = Array.from(b.path, mv);
        if (b.area != null) b.area = mv(b.area);
        if (typeof b.lockPass === 'number' && b.lockPass >= 0) b.lockPass = mv(b.lockPass);
      }
      for (const t of s.towns) if (t.harbour != null) t.harbour = mv(t.harbour);
      // sea defences, the shore marked for erosion and the dredged corners' old heights move too
      for (const d of s.defences || []) at(d);
      s.erode = (old.erode || []).map(e => ({ i: mv(e.i), due: e.due }));
      s.hc0 = new Map([...(old.hc0 || [])].map(([c, h]) => [(((c / MC) | 0) + OFF) * NC + (c % MC) + OFF, h]));
      const sg = s.suggest;
      if (sg)
        for (const o of [sg, sg.cargo])
          if (o)
            for (const [kx, ky] of [
              ['ax', 'ay'],
              ['bx', 'by'],
              ['yx', 'yy'],
            ])
              if (typeof o[kx] === 'number') {
                o[kx] += OFF;
                o[ky] += OFF;
              }
      for (const e of s.events)
        if (typeof e.x === 'number') {
          e.x += OFF;
          e.y += OFF;
        }
      initDerived(s);
      recomputeWater(s);
      // the new coast's own towns and industries; about one and a half times what the home coast started with
      placeSettlements(s, { allow: ring, area: (N * N - M * M) / 10000, A: 1.5 });
      placeStacks(s, ring, gseed);
      // a home coast starts owning only itself; a bigger world keeps what was bought (an open sea stays all yours)
      s.regions =
        M === CORE
          ? { owned: ['c'], bought: 0 }
          : old.regions
            ? { ...old.regions, owned: old.regions.owned.slice() }
            : null;
      // lanes an icebreaker keeps open move with everything else
      s.iceOpen = new Map(old.iceOpen && old.iceOpen.size ? [...old.iceOpen].map(([i, until]) => [mv(i), until]) : []);
      clearCutReef(s);
      s.catchCache.clear();
      if (!s.defences) s.defences = [];
      if (!s.coastal) s.coastal = { silt: false, erosion: false };
      coastFields(s);
      recomputeWater(s);
      updateIce(s, true);
      return s;
    }
    function initDerived(s) {
      s.comp = [null, new Int32Array(N * N), new Int32Array(N * N), new Int32Array(N * N)];
      // what a step onto each tile costs each draft in the route finder (costClass; -1 where it cannot go), kept beside
      // the connected waters and updated with them, so a search looks each cost up instead of working it out
      s.stepCost = [null, new Float32Array(N * N), new Float32Array(N * N), new Float32Array(N * N)];
      s.pathCache = new Map();
      s.catchCache = new Map();
      s.pathStats = { hits: 0, misses: 0, dropped: 0, kept: 0 };
      s.astar = {
        g: new Float32Array(N * N),
        from: new Int32Array(N * N),
        stamp: new Int32Array(N * N),
        closed: new Int32Array(N * N),
        gen: 0,
        heap: new Int32Array(N * N * 8),
        hf: new Float32Array(N * N * 8),
        hn: 0,
      };
    }
    function newLedger() {
      return {
        income: Object.fromEntries(CARGO_KEYS.map(k => [k, 0])),
        amt: {},
        pilots: 0,
        repairs: 0,
        fees: 0,
        sales: 0,
        refunds: 0,
        guards: 0,
        guardFees: 0,
        charter: 0,
        onboard: 0,
        demurrage: 0,
        guardPaid: 0,
        ransoms: 0,
        stolen: 0,
        delivered: 0,
        run: 0,
        upkeep: 0,
        interest: 0,
        purchases: 0,
        building: 0,
        land: 0, // the part of building that is land, which does not wear out
        grants: 0,
        disposal: 0, // what ships sold for, over or under what the books had them at, less buildings written off
        scrapped: 0, // what was left in the books of buildings demolished or lost to the sea, less what came back
        borrowed: 0, // new loans less what was paid back
        taxPaid: 0,
      };
    }

    function tileDepthFromCorners(s, x, y) {
      const h = s.hc[y * NC + x] + s.hc[y * NC + x + 1] + s.hc[(y + 1) * NC + x] + s.hc[(y + 1) * NC + x + 1];
      return -h / 4;
    }
    function setCornerMax(s, x, y, h) {
      if (x < 0 || y < 0 || x > N || y > N) return;
      const c = y * NC + x;
      if (s.hc[c] > h) {
        s.hc[c] = h;
        s.dirty.corners.add(c);
      }
    }
    function carveTile(s, x, y, depth, kind) {
      if (!inMap(x, y)) return;
      setCornerMax(s, x, y, -depth);
      setCornerMax(s, x + 1, y, -depth);
      setCornerMax(s, x, y + 1, -depth);
      setCornerMax(s, x + 1, y + 1, -depth);
      if (kind && s.kind[idx(x, y)] !== 1) s.kind[idx(x, y)] = kind;
    }

    // ---------------------------------------------------------------- gzip, for browsers without DecompressionStream
    // A save code made where the browser compresses (W1:) must open where it cannot. This is a plain inflater
    // (RFC 1951) behind a gzip header (RFC 1952), after Mark Adler's puff.
    const INF_LBASE = [
      3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258,
    ];
    const INF_LEXT = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
    const INF_DBASE = [
      1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145,
      8193, 12289, 16385, 24577,
    ];
    const INF_DEXT = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
    const INF_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
    // The largest save the game will open, as JSON text: a 25-year company on the largest map is a few MB, so this leaves a
    // wide margin while refusing a code built to unpack to hundreds of MB and freeze or crash the tab.
    const MAX_SAVE_BYTES = 32 * 1024 * 1024;
    // an error whose message is shown to the player as it is (the interface shows only flagged messages, not script errors)
    const saveError = msg => Object.assign(new Error(msg), { damaged: true });
    let CRC_TABLE = null;
    function crc32(u8) {
      if (!CRC_TABLE) {
        CRC_TABLE = new Uint32Array(256);
        for (let n = 0; n < 256; n++) {
          let c = n;
          for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
          CRC_TABLE[n] = c >>> 0;
        }
      }
      let c = 0xffffffff;
      for (let i = 0; i < u8.length; i++) c = CRC_TABLE[(c ^ u8[i]) & 0xff] ^ (c >>> 8);
      return (c ^ 0xffffffff) >>> 0;
    }
    // The game's own gzip reader, for browsers without DecompressionStream. It stops past `max` bytes, and checks the
    // gzip trailer (the CRC-32 and the length of what was packed), so a cut-short or altered code is refused rather than
    // read as far as it goes. A checksum catches damage; it says nothing about who made the code.
    function gunzip(src, max = MAX_SAVE_BYTES) {
      if (src[0] !== 0x1f || src[1] !== 0x8b || src[2] !== 8) throw saveError('That save code is damaged');
      let pos = 10;
      const flg = src[3];
      if (flg & 4) pos += 2 + (src[pos] | (src[pos + 1] << 8));
      if (flg & 8) while (src[pos++]);
      if (flg & 16) while (src[pos++]);
      if (flg & 2) pos += 2;
      let out = new Uint8Array(Math.max(1024, src.length * 8)),
        op = 0,
        buf = 0,
        cnt = 0;
      const room = n => {
        if (op + n > max) throw saveError('That save code is too large to be a Coastwise save');
        if (op + n <= out.length) return;
        let m = out.length * 2;
        while (m < op + n) m *= 2;
        const o = new Uint8Array(m);
        o.set(out);
        out = o;
      };
      const bits = n => {
        while (cnt < n) {
          if (pos >= src.length) throw saveError('That save code is cut short');
          buf |= src[pos++] << cnt;
          cnt += 8;
        }
        const v = buf & ((1 << n) - 1);
        buf >>>= n;
        cnt -= n;
        return v;
      };
      const table = lens => {
        const count = new Uint16Array(16),
          offs = new Uint16Array(16),
          sym = new Uint16Array(lens.length);
        for (const l of lens) count[l]++;
        count[0] = 0;
        for (let i = 1; i < 16; i++) offs[i] = offs[i - 1] + count[i - 1];
        lens.forEach((l, k) => {
          if (l) sym[offs[l]++] = k;
        });
        return { count, sym };
      };
      const decode = h => {
        let code = 0,
          first = 0,
          index = 0;
        for (let len = 1; len < 16; len++) {
          code |= bits(1);
          const c = h.count[len];
          if (code - c < first) return h.sym[index + (code - first)];
          index += c;
          first += c;
          first <<= 1;
          code <<= 1;
        }
        throw saveError('That save code is damaged');
      };
      let fixed = null,
        last;
      do {
        last = bits(1);
        const type = bits(2);
        if (type === 0) {
          buf = 0;
          cnt = 0;
          const len = src[pos] | (src[pos + 1] << 8);
          pos += 4;
          room(len);
          out.set(src.subarray(pos, pos + len), op);
          op += len;
          pos += len;
        } else if (type === 1 || type === 2) {
          let lit, dst;
          if (type === 1) {
            if (!fixed) {
              const l = [];
              for (let i = 0; i < 288; i++) l.push(i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8);
              fixed = [table(l), table(new Array(30).fill(5))];
            }
            [lit, dst] = fixed;
          } else {
            const hlit = bits(5) + 257,
              hdist = bits(5) + 1,
              hclen = bits(4) + 4,
              cl = new Array(19).fill(0);
            for (let k = 0; k < hclen; k++) cl[INF_ORDER[k]] = bits(3);
            const ch = table(cl),
              lens = [];
            while (lens.length < hlit + hdist) {
              const sy = decode(ch);
              if (sy < 16) lens.push(sy);
              else {
                let rep,
                  val = 0;
                if (sy === 16) {
                  val = lens[lens.length - 1];
                  rep = 3 + bits(2);
                } else if (sy === 17) rep = 3 + bits(3);
                else rep = 11 + bits(7);
                while (rep--) lens.push(val);
              }
            }
            lit = table(lens.slice(0, hlit));
            dst = table(lens.slice(hlit));
          }
          for (;;) {
            const sy = decode(lit);
            if (sy < 256) {
              room(1);
              out[op++] = sy;
            } else if (sy === 256) break;
            else {
              const k = sy - 257,
                len = INF_LBASE[k] + bits(INF_LEXT[k]),
                dk = decode(dst),
                d = INF_DBASE[dk] + bits(INF_DEXT[dk]);
              if (d > op) throw saveError('That save code is damaged');
              room(len);
              for (let j = 0; j < len; j++, op++) out[op] = out[op - d];
            }
          }
        } else throw saveError('That save code is damaged');
      } while (!last);
      // the trailer: CRC-32 of the unpacked bytes, then their length, both little-endian
      if (pos + 8 > src.length) throw saveError('That save code is cut short');
      const want = (src[pos] | (src[pos + 1] << 8) | (src[pos + 2] << 16) | (src[pos + 3] << 24)) >>> 0,
        size = (src[pos + 4] | (src[pos + 5] << 8) | (src[pos + 6] << 16) | (src[pos + 7] << 24)) >>> 0;
      const data = out.subarray(0, op);
      if (size !== op >>> 0 || crc32(data) !== want) throw saveError('That save code is damaged');
      return data;
    }

    // ---------------------------------------------------------------- coasts
    // The kind of coast a new sea is drawn with. Each changes how the land rises from the sea and adds its own
    // feature after the rivers are cut; the mixed coast is the original map, unchanged.
    const COASTS = {
      classic: {
        name: 'Mixed coast',
        blurb: 'Hills in the west and open sea in the east, with rivers, lakes and the odd island between.',
      },
      fjords: {
        name: 'Fjords',
        blurb:
          'Steep land cut by deep, narrow inlets. Deep water runs far inland, but flat ground for towns is scarce.',
      },
      archipelago: {
        name: 'Archipelago',
        blurb:
          'Many islands with shallow sounds between them. Short crossings everywhere; deep ships keep to the outer channels.',
      },
      delta: {
        name: 'River delta',
        blurb:
          'Low, flat land and a great river splitting into channels, with wide mud flats that small craft cross only at high tide.',
      },
      reef: {
        name: 'Reef coast',
        blurb:
          'A broken barrier reef offshore with a shallow lagoon behind it. Ships cross the reef only at its passes, or where you dredge a new one.',
      },
      atoll: {
        name: 'Atolls',
        blurb:
          'High volcanic islands ringed by coral reef, and atolls out at sea: rings of reef and sandy islets round a sheltered lagoon. Ships cross a reef only at its passes, or where you dredge a new one.',
      },
      ice: {
        name: 'Northern ice',
        blurb:
          'From December of the first year, rivers, lakes and shallow water freeze each winter until the end of March, holding every ship in them until the thaw. The winter a company starts in stays open, and deep water always does.',
      },
    };
    const COAST_IDS = Object.keys(COASTS);
    function coastOf(s) {
      return s && hasOwn(COASTS, s.coast) ? s.coast : 'classic';
    }
    // the raw height at (u, v) on the home coast's scale; g runs from 0 at its west edge to 1 at its east edge.
    // The mixed, reef and ice coasts keep the original sum, term for term, so their maps match older games.
    function coastRaw(coast, u, v, g, seed) {
      const a = (fbm(u / 22, v / 22, seed) - 0.5) * 13,
        b = (fbm(u / 55, v / 55, seed + 7) - 0.5) * 9;
      if (coast === 'fjords') return a * 0.85 + (0.36 - g) * 21 + b * 0.8;
      if (coast === 'archipelago')
        return (fbm(u / 10, v / 10, seed + 13) - 0.5) * 15 + a * 0.55 + (0.3 - g) * 9 + b * 0.5;
      if (coast === 'delta') return a * 0.5 + (0.42 - g) * 16 + b * 0.6;
      if (coast === 'atoll') {
        // volcanic islands: cones on a jittered grid, over a shore that keeps the home coast's west for its towns
        let isl = 0;
        const C = 26,
          cu = Math.floor(u / C),
          cv = Math.floor(v / C);
        for (let j = cv - 1; j <= cv + 1; j++)
          for (let i = cu - 1; i <= cu + 1; i++) {
            if (hash2(i, j, seed + 81) < 0.35) continue;
            const ox = (i + 0.2 + hash2(i, j, seed + 82) * 0.6) * C,
              oy = (j + 0.2 + hash2(i, j, seed + 83) * 0.6) * C;
            const r = 7 + hash2(i, j, seed + 84) * 7,
              d = Math.hypot(u - ox, v - oy) / r;
            if (d < 1.6) isl = Math.max(isl, (1.6 - d) * (6 + hash2(i, j, seed + 85) * 6));
          }
        return a * 0.5 + (0.24 - g) * 14 + isl + b * 0.4;
      }
      return a + (0.38 - g) * 16 + b;
    }
    // the share of the map under water, and the height above or below sea level that a raw height turns into
    const COAST_SEA = { archipelago: 0.64, delta: 0.56, atoll: 0.66 };
    function coastShape(coast, h) {
      if (coast === 'fjords') return h < 0 ? -(2.6 + Math.min(16, Math.pow(-h, 1.2) * 1.4)) : h * 1.25 + 0.4; // deep right to the shore, steep land
      if (coast === 'archipelago') return h < 0 ? -(1.1 + Math.min(9, Math.pow(-h, 1.15) * 0.5)) : h * 0.6; // shallow sounds
      if (coast === 'delta') return h < 0 ? -(1.0 + Math.min(13, Math.pow(-h, 1.25))) : 0.6 + h * 0.42; // low, flat land and a gentle shelf
      if (coast === 'atoll') return h < 0 ? -(1.4 + Math.min(15, Math.pow(-h, 1.2) * 1.6)) : h * 0.8; // steep volcanic slopes into deep water
      return h < 0 ? -(1.6 + Math.min(13, Math.pow(-h, 1.2) * 1.1)) : h * 0.75; // a shoreline step, then deeper offshore
    }
    // steps from the nearest dry land across water, up to `max` (tiles further out stay at -1)
    function distFromLand(s, max) {
      const d = new Int16Array(N * N).fill(-1),
        q = new Int32Array(N * N);
      let h = 0,
        t = 0;
      for (let y = 0; y < N; y++)
        for (let x = 0; x < N; x++)
          if (tileDepthFromCorners(s, x, y) <= 0.2) {
            d[idx(x, y)] = 0;
            q[t++] = idx(x, y);
          }
      while (h < t) {
        const i = q[h++],
          x = i % N,
          y = (i / N) | 0;
        if (d[i] >= max) continue;
        for (const [dx, dy] of DIRS8.slice(0, 4)) {
          const X = x + dx,
            Y = y + dy;
          if (!inMap(X, Y)) continue;
          const j = idx(X, Y);
          if (d[j] < 0) {
            d[j] = d[i] + 1;
            q[t++] = j;
          }
        }
      }
      return d;
    }
    const REEF_DEPTH = 0.22; // under TIDAL_FLOOR: no ship crosses a reef at any tide
    // The coast's own feature, cut where allow(x, y) holds (everywhere without it); before connectWaters and settlements.
    function applyCoast(s, allow, seed) {
      const c = coastOf(s),
        ok = (x, y) => inMap(x, y) && (!allow || allow(x, y)),
        dep = (x, y) => tileDepthFromCorners(s, x, y);
      // a corner moves only when every tile around it may change, so the home coast's edge stays as it was
      const free = (cx, cy) =>
        !allow ||
        [
          [cx - 1, cy - 1],
          [cx, cy - 1],
          [cx - 1, cy],
          [cx, cy],
        ].every(([x, y]) => !inMap(x, y) || allow(x, y));
      const carveTile = (s, x, y, depth, kind) => {
        if (!ok(x, y)) return;
        for (const [cx, cy] of [
          [x, y],
          [x + 1, y],
          [x, y + 1],
          [x + 1, y + 1],
        ])
          if (free(cx, cy)) setCornerMax(s, cx, cy, -depth);
        if (kind && s.kind[idx(x, y)] !== 1) s.kind[idx(x, y)] = kind;
      };
      const shoalTile = (s, x, y, depth) => {
        for (const [cx, cy] of [
          [x, y],
          [x + 1, y],
          [x, y + 1],
          [x + 1, y + 1],
        ]) {
          const k = cy * NC + cx;
          if (free(cx, cy) && s.hc[k] < -depth) s.hc[k] = -depth;
        }
      };
      let area = AREA;
      if (allow) {
        let n = 0;
        for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (allow(x, y)) n++;
        area = n / 10000;
      }
      if (c === 'fjords') {
        // inlets walk from deep water up into the hills, deep at the mouth and shoaling toward the head
        const shores = [];
        for (let y = 3; y < N - 3; y++)
          for (let x = 3; x < N - 3; x++) {
            if (!ok(x, y) || dep(x, y) < 1.2) continue;
            if (DIRS8.slice(0, 4).some(([dx, dy]) => dep(x + dx, y + dy) < -0.5)) shores.push(idx(x, y));
          }
        shores.sort((a, b) => hash2(a % N, (a / N) | 0, seed + 51) - hash2(b % N, (b / N) | 0, seed + 51));
        const want = Math.round(9 * area),
          mouths = [];
        for (const i of shores) {
          if (mouths.length >= want) break;
          const x0 = i % N,
            y0 = (i / N) | 0;
          if (mouths.some(j => dist(j % N, (j / N) | 0, x0, y0) < 10)) continue;
          const len = 18 + Math.floor(hash2(x0, y0, seed + 52) * 22),
            path = [];
          let px = x0,
            py = y0,
            prev = null;
          for (let step = 0; step < len; step++) {
            let best = null,
              bh = -Infinity;
            for (const [dx, dy] of DIRS8.slice(0, 4)) {
              const nx = px + dx,
                ny = py + dy;
              if (nx < 3 || ny < 3 || nx > N - 4 || ny > N - 4 || !ok(nx, ny) || path.includes(idx(nx, ny))) continue;
              const h =
                -dep(nx, ny) +
                vnoise(nx / 4, ny / 4, seed + 53) * 3 +
                (prev && prev[0] === dx && prev[1] === dy ? 1.5 : 0);
              if (h > bh) {
                bh = h;
                best = [nx, ny, dx, dy];
              }
            }
            if (!best || (step > 1 && dep(best[0], best[1]) > 0.2)) break; // it has reached other water
            px = best[0];
            py = best[1];
            prev = [best[2], best[3]];
            path.push(idx(px, py));
          }
          if (path.length < 10) continue;
          path.forEach((j, k) => {
            const x = j % N,
              y = (j / N) | 0,
              d = 6.5 - (3.5 * k) / path.length;
            carveTile(s, x, y, d, 1);
            if (k < path.length * 0.4)
              for (const [dx, dy] of DIRS8.slice(0, 4))
                if (ok(x + dx, y + dy) && hash2(x + dx, y + dy, seed + 54) < 0.35)
                  carveTile(s, x + dx, y + dy, d * 0.7, 1);
          });
          mouths.push(i);
        }
      } else if (c === 'delta') {
        // the great river: on a whole map, a wide trunk from the western hills that splits into channels near the sea
        const chan = new Uint8Array(N * N);
        const cut = (x, y, d) => {
          if (!ok(x, y)) return;
          carveTile(s, x, y, d, 2);
          chan[idx(x, y)] = 1;
        };
        const walk = (x, y, tx, ty, d, wide, stopAtSea) => {
          for (let step = 0; step < N * 2; step++) {
            cut(x, y, d);
            if (wide) {
              cut(x, y + 1, d);
              cut(x + 1, y, d);
              cut(x + 1, y + 1, d);
              if (wide > 1) {
                cut(x, y - 1, d);
                cut(x + 1, y - 1, d);
              }
            }
            if (stopAtSea && step > 4 && dep(x, y) > 2.6 && !chan[idx(x, y)]) return [x, y];
            const ex = tx - x,
              ey = ty - y;
            if (Math.abs(ex) + Math.abs(ey) < 1) return [x, y];
            const wob = (vnoise(x / 6, y / 6, seed + 61) - 0.5) * 1.6;
            if (Math.abs(ex) > Math.abs(ey) * (1 + wob) || ey === 0) x += Math.sign(ex);
            else y += Math.sign(ey);
            if (!inMap(x, y)) return [x - Math.sign(ex), y];
          }
          return [x, y];
        };
        if (!allow) {
          const cy = Math.round(N * (0.4 + hash2(1, 2, seed + 62) * 0.2));
          let sx = -1;
          for (let x = 4; x < N - 8 && sx < 0; x++) {
            let sea = true;
            for (let k = 0; k < 6 && sea; k++) if (dep(x + k, cy) < 1.5) sea = false;
            if (sea) sx = x;
          }
          if (sx > 24) {
            const fork = [sx - 20, cy];
            walk(3, cy + Math.round((hash2(3, 4, seed + 63) - 0.5) * 10), fork[0], fork[1], 2.5, 2, false);
            const spread = Math.round(13 * K);
            for (const f of [-1, -0.35, 0.3, 1])
              walk(fork[0], fork[1], sx + 8, cy + Math.round(f * spread), 2.3, Math.abs(f) < 0.5 ? 1 : 0, true);
          }
        }
        // mud flats along the shore, broken where the channels run
        const dl = distFromLand(s, 6);
        for (let y = 0; y < N; y++)
          for (let x = 0; x < N; x++) {
            const i = idx(x, y);
            if (!ok(x, y) || dl[i] < 1 || dl[i] > 6 || chan[i] || s.kind[i] !== 1) continue;
            let near = false;
            for (let dy = -1; dy <= 1 && !near; dy++)
              for (let dx = -1; dx <= 1; dx++)
                if (inMap(x + dx, y + dy) && chan[idx(x + dx, y + dy)]) {
                  near = true;
                  break;
                }
            if (!near && fbm(x / 6, y / 6, seed + 64) > 0.47) shoalTile(s, x, y, 0.55);
          }
      } else if (c === 'reef') {
        // a reef two tiles wide six tiles out, broken at passes; the lagoon behind it is shallow
        const dl = distFromLand(s, 8),
          reef = [];
        for (let y = 0; y < N; y++)
          for (let x = 0; x < N; x++) {
            const i = idx(x, y);
            if (!ok(x, y) || s.kind[i] !== 1) continue;
            const pass = vnoise(x / 6, y / 6, seed + 71); // where it is high the reef breaks, and deep water runs in to the shore
            if (dl[i] >= 1 && dl[i] <= 5 && pass < 0.6) shoalTile(s, x, y, 1.8);
            else if ((dl[i] === 6 || dl[i] === 7) && dep(x, y) > 1 && pass < 0.66) reef.push(i);
          }
        for (const i of reef) {
          shoalTile(s, i % N, (i / N) | 0, REEF_DEPTH);
          s.reef[i] = 1;
        }
      } else if (c === 'atoll') {
        // a fringing reef round every island, a shallow fringe inside it, broken at passes
        const dl = distFromLand(s, 4),
          reef = [];
        for (let y = 0; y < N; y++)
          for (let x = 0; x < N; x++) {
            const i = idx(x, y);
            if (!ok(x, y) || s.kind[i] !== 1) continue;
            const pass = vnoise(x / 5, y / 5, seed + 91);
            if (dl[i] === 1 && pass < 0.7) shoalTile(s, x, y, 1.4);
            else if (dl[i] === 2 && dep(x, y) > 1 && pass < 0.55) reef.push(i);
          }
        for (const i of reef) {
          shoalTile(s, i % N, (i / N) | 0, REEF_DEPTH);
          s.reef[i] = 1;
        }
        // atolls out in deep water: a ring of reef and sandy islets round a lagoon, entered through passes
        const far = distFromLand(s, 14),
          spots = [];
        for (let y = 14; y < N - 14; y++)
          for (let x = 14; x < N - 14; x++) {
            const i = idx(x, y);
            if (ok(x, y) && (far[i] < 0 || far[i] >= 13) && dep(x, y) > 4) spots.push(i);
          }
        spots.sort((a, b) => hash2(a % N, (a / N) | 0, seed + 92) - hash2(b % N, (b / N) | 0, seed + 92));
        const want = Math.max(1, Math.round(2 * area)),
          made = [];
        for (const c0 of spots) {
          if (made.length >= want) break;
          const cx = c0 % N,
            cy = (c0 / N) | 0;
          if (made.some(j => dist(j % N, (j / N) | 0, cx, cy) < 30)) continue;
          const r = 6 + hash2(cx, cy, seed + 93) * 4,
            deepPass = hash2(cy, cx, seed + 94) * Math.PI * 2;
          let fits = true;
          for (let dy = -Math.ceil(r + 2); dy <= Math.ceil(r + 2) && fits; dy++)
            for (let dx = -Math.ceil(r + 2); dx <= Math.ceil(r + 2); dx++)
              if (!ok(cx + dx, cy + dy)) {
                fits = false;
                break;
              }
          if (!fits) continue;
          for (let dy = -Math.ceil(r + 2); dy <= Math.ceil(r + 2); dy++)
            for (let dx = -Math.ceil(r + 2); dx <= Math.ceil(r + 2); dx++) {
              const x = cx + dx,
                y = cy + dy,
                d = Math.hypot(dx, dy) * (0.92 + vnoise(x / 3, y / 3, seed + 96) * 0.16),
                ang = Math.atan2(dy, dx);
              const gap = a => Math.abs(Math.atan2(Math.sin(ang - a), Math.cos(ang - a)));
              if (Math.abs(d - r) < 1.1) {
                if (gap(deepPass) < 0.22)
                  shoalTile(s, x, y, 5.8); // the deep pass
                else if (gap(deepPass + 2.4) < 0.2 || gap(deepPass - 2.2) < 0.2)
                  shoalTile(s, x, y, 2.4); // shallow passes
                else if (hash2(x, y, seed + 97) > 0.7)
                  shoalTile(s, x, y, -0.45); // a sandy islet
                else {
                  shoalTile(s, x, y, REEF_DEPTH);
                  s.reef[idx(x, y)] = 1;
                }
              } else if (d < r - 1.1) shoalTile(s, x, y, 2.2 + fbm(x / 4, y / 4, seed + 98) * 1.6); // the lagoon
            }
          made.push(c0);
        }
      }
    }
    // Northern ice: from the first December (the company starts in January, and that first winter stays open), rivers, lakes
    // and water too shallow for coastal ships freeze until April
    const ICE_MONTHS = [11, 0, 1, 2];
    function iceSeason(s) {
      return coastOf(s) === 'ice' && s.month >= 11 && ICE_MONTHS.includes(s.month % 12);
    }
    function iceTile(s, i) {
      return s.depth[i] > 0.2 && !s.rapid[i] && (s.kind[i] >= 2 || s.depth[i] < NEED[2]);
    }
    function updateIce(s, quiet) {
      if (coastOf(s) !== 'ice') {
        s.ice = null;
        return 0;
      }
      if (!s.ice || s.ice.length !== N * N) s.ice = new Uint8Array(N * N);
      const on = iceSeason(s);
      let changed = 0,
        frozen = 0;
      if (!on && s.iceOpen) s.iceOpen.clear();
      for (let i = 0; i < N * N; i++) {
        const v = on && iceTile(s, i) && !(s.iceOpen && s.iceOpen.has(i)) ? 1 : 0;
        if (v) frozen++;
        if (s.ice[i] !== v) {
          s.ice[i] = v;
          changed++;
          if (s.dirty) s.dirty.ice = true;
        }
      }
      if (changed && !quiet) {
        const held = s.ships.filter(
          sh => sh.path && s.ice[sh.path[Math.min(sh.path.length - 1, (sh.pi || 0) + 1)]],
        ).length;
        if (on)
          ev(
            s,
            'warn',
            `The ice is in: rivers, lakes and shallow water are frozen until April.${held ? ` ${held === 1 ? 'One of your ships is' : held + ' of your ships are'} held by it.` : ''} Deep water stays open.`,
          );
        else ev(s, 'good', 'The ice has broken up. Rivers, lakes and the shallows are open again.');
      }
      return frozen;
    }

    // ---------------------------------------------------------------- coasts that change: tides, waves, silt, erosion
    // The prevailing waves come in from the sea, which lies east on every map: from somewhere between east-north-east
    // and east-south-east, set by the map seed. The angle points toward where the waves come from (y runs south).
    function waveFrom(s) {
      return (hash2(7, 11, ((s.seed || 1) + 91) >>> 0) - 0.5) * 1.4;
    }
    // Two coastal fields, derived from the coast's shape and kept in the save (so a loaded game behaves exactly as it
    // was saved): how much the tide is magnified at each water tile, and how exposed it is to the prevailing waves.
    // A long, narrow inlet funnels the tide (the Bay of Fundy effect): the further a tile lies from the open sea up an
    // enclosed inlet, the bigger its tide, up to TIDE_AMP_MAX more than the open coast's. Lakes and water behind rapids
    // keep the open coast's tide.
    const TIDE_AMP_MAX = 1.3;
    // Tracing the rays is most of the work, and a winter's erosion changes only a few tiles, so what the last call found is
    // kept beside the company (never in its save): the next traces again only near tiles that turned from land to water or
    // back, and gets exactly what a full pass would. A company just loaded has nothing kept, and starts with a full pass.
    const coastMemo = new WeakMap();
    // Works out what the yearly coast pass builds on, without changing the company, so that the first January after loading
    // is as quick as the rest. The page calls it at a quiet moment.
    function warmCoast(s) {
      if (coastMemo.has(s)) return;
      const { tideAmp, expo } = s;
      coastFields(s);
      s.tideAmp = tideAmp;
      s.expo = expo;
    }
    const TIDE_REACH = 8,
      WAVE_REACH = 16; // how far a tile looks for land, toward each side and toward the waves
    function coastFields(s) {
      if (s.wave == null) s.wave = waveFrom(s);
      const LAND = 0,
        FRESH = 1,
        TIDAL = 2,
        now = new Uint8Array(N * N); // FRESH: water the tide does not reach (lakes, rapids)
      for (let i = 0; i < N * N; i++) if (s.depth[i] > 0.2) now[i] = s.kind[i] !== 3 && !s.rapid[i] ? TIDAL : FRESH;
      const kept = coastMemo.get(s),
        last = kept && kept.wave === s.wave ? kept : null;
      const amp = new Uint8Array(N * N),
        expo = last ? last.expo.slice() : new Uint8Array(N * N),
        enc = last ? last.enc : new Float32Array(N * N);
      const todo = new Uint8Array(N * N); // bit 1: look for land around it again; bit 2: look toward the waves again
      if (!last) todo.fill(3);
      else
        for (let i = 0; i < N * N; i++) {
          if (now[i] === last.now[i]) continue;
          todo[i] |= 3;
          if ((now[i] === LAND) === (last.now[i] === LAND)) continue; // still water: no other tile's rays change
          const x = i % N,
            y = (i / N) | 0;
          for (let Y = Math.max(0, y - WAVE_REACH); Y <= Math.min(N - 1, y + WAVE_REACH); Y++)
            for (let X = Math.max(0, x - WAVE_REACH); X <= Math.min(N - 1, x + WAVE_REACH); X++)
              todo[idx(X, Y)] |= Math.abs(X - x) <= TIDE_REACH && Math.abs(Y - y) <= TIDE_REACH ? 3 : 2;
        }
      // how far each tile is from land, counting diagonal steps as one (up to 17): a ray of r tiles reaches no further
      // than r in either direction, so water with no land within 8 is enclosed in no direction, and water with none
      // within 16 is fully open to the waves, both without tracing any ray (the same answer the rays would give)
      const near = new Int8Array(N * N).fill(17),
        lq = new Int32Array(N * N);
      let lh = 0,
        lt = 0;
      for (let i = 0; i < N * N; i++)
        if (now[i] === LAND) {
          near[i] = 0;
          lq[lt++] = i;
        }
      while (lh < lt && !last) {
        // worth finding for the whole map only
        const i = lq[lh++],
          x = i % N,
          y = (i / N) | 0,
          nd = near[i] + 1;
        if (nd > 16) continue;
        for (let k = 0; k < 8; k++) {
          const X = x + DIRS8[k][0],
            Y = y + DIRS8[k][1];
          if (!inMap(X, Y)) continue;
          const j = idx(X, Y);
          if (near[j] > nd) {
            near[j] = nd;
            lq[lt++] = j;
          }
        }
      }
      // enclosure: the share of directions in which land lies within 8 tiles
      const RAYS = 16,
        dirs = Array.from({ length: RAYS }, (_, k) => [
          Math.cos((k * Math.PI * 2) / RAYS),
          Math.sin((k * Math.PI * 2) / RAYS),
        ]);
      for (let y = 0; y < N; y++)
        for (let x = 0; x < N; x++) {
          const i = idx(x, y);
          if (!(todo[i] & 1)) continue;
          enc[i] = 0;
          if (now[i] !== TIDAL || (!last && near[i] > TIDE_REACH)) continue;
          let hit = 0;
          for (const [dx, dy] of dirs)
            for (let r = 1; r <= TIDE_REACH; r++) {
              const X = Math.round(x + dx * r),
                Y = Math.round(y + dy * r);
              if (!inMap(X, Y)) break;
              if (now[idx(X, Y)] === LAND) {
                hit++;
                break;
              }
            }
          enc[i] = hit / RAYS;
        }
      // steps up the inlet from the open sea (water with land in under a third of directions)
      const far = new Int16Array(N * N).fill(-1),
        q = new Int32Array(N * N);
      let h = 0,
        tl = 0;
      for (let i = 0; i < N * N; i++)
        if (now[i] === TIDAL && enc[i] < 0.34) {
          far[i] = 0;
          q[tl++] = i;
        }
      while (h < tl) {
        const i = q[h++],
          x = i % N,
          y = (i / N) | 0;
        for (let k = 0; k < 4; k++) {
          const X = x + DIRS8[k][0],
            Y = y + DIRS8[k][1];
          if (!inMap(X, Y)) continue;
          const j = idx(X, Y);
          if (far[j] < 0 && now[j] === TIDAL) {
            far[j] = far[i] + 1;
            q[tl++] = j;
          }
        }
      }
      const raw = new Float32Array(N * N);
      for (let i = 0; i < N * N; i++)
        if (far[i] > 0) raw[i] = clamp((far[i] - 3) / 22, 0, 1) * clamp((enc[i] - 0.45) / 0.4, 0, 1);
      // smoothed over the water around it, so the tide does not jump from one tile to the next
      for (let y = 0; y < N; y++)
        for (let x = 0; x < N; x++) {
          const i = idx(x, y);
          if (far[i] < 0) continue;
          let a = 0,
            n = 0;
          for (let dy = -2; dy <= 2; dy++)
            for (let dx = -2; dx <= 2; dx++) {
              const X = x + dx,
                Y = y + dy;
              if (!inMap(X, Y)) continue;
              const j = idx(X, Y);
              if (far[j] >= 0) {
                a += raw[j];
                n++;
              }
            }
          amp[i] = Math.round((100 * TIDE_AMP_MAX * a) / n);
        }
      // exposure: how far the water runs toward the waves (out to 16 tiles; past the map's edge is open sea)
      const toWaves = [s.wave - 0.3, s.wave, s.wave + 0.3].map(a => [Math.cos(a), Math.sin(a)]);
      for (let y = 0; y < N; y++)
        for (let x = 0; x < N; x++) {
          const i = idx(x, y);
          if (!(todo[i] & 2)) continue;
          expo[i] = 0;
          if (now[i] === LAND) continue;
          if (!last && near[i] > WAVE_REACH) {
            expo[i] = 255;
            continue;
          }
          let tot = 0;
          for (const [dx, dy] of toWaves) {
            let r = 1;
            for (; r <= WAVE_REACH; r++) {
              const X = Math.round(x + dx * r),
                Y = Math.round(y + dy * r);
              if (!inMap(X, Y)) {
                r = WAVE_REACH + 1;
                break;
              }
              if (now[idx(X, Y)] === LAND) break;
            }
            tot += Math.min(WAVE_REACH, r - 1);
          }
          expo[i] = Math.round((255 * tot) / 48);
        }
      s.tideAmp = amp;
      s.expo = expo;
      coastMemo.set(s, { wave: s.wave, now, enc, expo: expo.slice() });
    }
    // Sea stacks: columns of rock standing in the sea off high, rocky headlands, left where the waves cut through a
    // headland's arch. No ship passes one. A stack stands only in open water, with water all round it, so it never
    // cuts a channel.
    const STACK_COASTS = ['classic', 'fjords', 'reef', 'ice', 'atoll'];
    // how high the land beside the sea must stand to count as a rocky headland, by coast
    const STACK_HIGH = { fjords: 2.2, atoll: 1.2 };
    function stackHigh(s) {
      return STACK_HIGH[coastOf(s)] || 0.8;
    }
    function stackSite(s, x, y) {
      if (x < 2 || y < 2 || x > N - 3 || y > N - 3) return false;
      const i = idx(x, y);
      if (s.kind[i] !== 1 || s.depth[i] < 0.6 || s.depth[i] > 8 || s.stack[i] || s.rapid[i] || s.reef[i] || s.occ[i])
        return false;
      for (const [dx, dy] of DIRS8) {
        const j = idx(x + dx, y + dy);
        if (s.depth[j] <= 0.6 || s.stack[j] || s.rapid[j]) return false;
      }
      return true;
    }
    function placeStacks(s, allow, seed) {
      if (!STACK_COASTS.includes(coastOf(s))) return;
      const ok = (x, y) => !allow || allow(x, y),
        cand = [];
      for (let y = 3; y < N - 3; y++)
        for (let x = 3; x < N - 3; x++) {
          if (!ok(x, y) || !stackSite(s, x, y)) continue;
          // off a headland: high land within three tiles, but not deep in a bay
          let high = false,
            land = 0;
          for (let dy = -3; dy <= 3; dy++)
            for (let dx = -3; dx <= 3; dx++) {
              if (!inMap(x + dx, y + dy)) continue;
              const d = s.depth[idx(x + dx, y + dy)];
              if (d <= 0.2) {
                land++;
                if (-d > stackHigh(s)) high = true;
              }
            }
          if (high && land >= 2 && land <= 14) cand.push(idx(x, y));
        }
      cand.sort((a, b) => hash2(a % N, (a / N) | 0, seed + 95) - hash2(b % N, (b / N) | 0, seed + 95));
      let area = AREA;
      if (allow) {
        let n = 0;
        for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (allow(x, y)) n++;
        area = n / 10000;
      }
      const want = Math.round((coastOf(s) === 'fjords' ? 7 : 4) * area),
        placed = [];
      for (const i of cand) {
        if (placed.length >= want) break;
        if (placed.some(j => Math.abs((j % N) - (i % N)) < 7 && Math.abs(((j / N) | 0) - ((i / N) | 0)) < 7)) continue;
        if (s.towns.concat(s.inds).some(o => Math.abs(o.x - (i % N)) < 3 && Math.abs(o.y - ((i / N) | 0)) < 3))
          continue;
        s.stack[i] = 1;
        placed.push(i);
      }
    }

    // Silt. Waves and the longshore current carry sand along the shore, and it settles in channels dug deeper than the
    // sea bed around them. Each month every dredged corner rises back toward the height it had before it was dug,
    // faster where the water is open to the waves and after a storm; rivers silt less and lakes hardly at all. A
    // deep-water berth does not silt: its upkeep pays for keeping it dredged. Dredging silted water again costs half.
    // s.hc0 maps each dredged corner to its height before the first dredge.
    const SILT = { rate: 0.035, storm: 2.5, river: 0.7, lake: 0.25 };
    function siltMonth(s) {
      const storm = s.stormMonth ? SILT.storm : 1;
      s.stormMonth = false;
      if (!s.coastal || !s.coastal.silt || !s.hc0 || !s.hc0.size) return null;
      let x0 = N,
        y0 = N,
        x1 = -1,
        y1 = -1;
      const moves = [];
      for (const [c, h0] of s.hc0) {
        const cx = c % NC,
          cy = (c / NC) | 0;
        let f = 0,
          n = 0;
        for (const [X, Y] of [
          [cx - 1, cy - 1],
          [cx, cy - 1],
          [cx - 1, cy],
          [cx, cy],
        ]) {
          if (!inMap(X, Y)) continue;
          const i = idx(X, Y);
          if (s.depth[i] <= 0.2) continue;
          const k = s.kind[i];
          f += (0.35 + 1.3 * (s.expo ? s.expo[i] / 255 : 0.5)) * (k === 3 ? SILT.lake : k === 2 ? SILT.river : 1);
          n++;
        }
        // a corner of the bank with no water left beside it slumps straight back to its old height
        moves.push([c, n ? Math.min(h0, s.hc[c] + (SILT.rate * storm * f) / n) : h0]);
        x0 = Math.min(x0, cx - 1);
        y0 = Math.min(y0, cy - 1);
        x1 = Math.max(x1, cx);
        y1 = Math.max(y1, cy);
      }
      if (!moves.length) return null;
      // Each group of nearby dredged corners (those in one 16 × 16 block) is handled in its own small area: its depths,
      // which tiles are dredged, the connected waters and the path cache. One rectangle round channels dug far apart
      // would refresh, repaint and search across everything between them. The routes are measured once, at the end.
      const groups = new Map();
      for (const mv of moves) {
        const c = mv[0],
          k = ((c / NC) >> 4) * 64 + ((c % NC) >> 4);
        if (!groups.has(k)) groups.set(k, []);
        groups.get(k).push(mv);
      }
      const before = new Map();
      s.batchWater = true;
      try {
        for (const g of groups.values()) {
          let gx0 = N,
            gy0 = N,
            gx1 = -1,
            gy1 = -1;
          for (const [c] of g) {
            const cx = c % NC,
              cy = (c / NC) | 0;
            gx0 = Math.min(gx0, cx - 1);
            gy0 = Math.min(gy0, cy - 1);
            gx1 = Math.max(gx1, cx);
            gy1 = Math.max(gy1, cy);
          }
          const b = depthsIn(s, gx0, gy0, gx1, gy1);
          for (const [i, v] of b) if (!before.has(i)) before.set(i, v);
          for (const [c, nh] of g) {
            s.hc[c] = nh;
            s.dirty.corners.add(c);
            if (nh >= s.hc0.get(c) - 1e-4) s.hc0.delete(c);
          }
          refreshDepth(s, gx0, gy0, gx1, gy1);
          // a tile none of whose corners is still dug out is back to its natural bed
          for (let y = Math.max(0, gy0); y <= Math.min(N - 1, gy1); y++)
            for (let x = Math.max(0, gx0); x <= Math.min(N - 1, gx1); x++) {
              const i = idx(x, y);
              if (!s.dredged[i]) continue;
              if (
                ![
                  [x, y],
                  [x + 1, y],
                  [x, y + 1],
                  [x + 1, y + 1],
                ].some(([cx, cy]) => s.hc0.has(cy * NC + cx))
              )
                s.dredged[i] = 0;
            }
          waterChanged(s, gx0, gy0, gx1, gy1, b);
        }
      } finally {
        s.batchWater = false;
      }
      const cr = s.crossed;
      s.crossed = null;
      if (cr) remeasure(s, r => cr[SHIPS[r.shipType].draft]);
      siltWarnings(s, before);
      return { x0, y0, x1, y1 };
    }
    // Where a closed leg is blocked: a stop's own berth if it is too shallow even at high tide, otherwise the first tile on
    // the course a shallower ship would take that this ship cannot pass, otherwise a tile that silted shut this month
    function legBlock(s, a, b, d, before) {
      const dry = i => !wetDepth(s.depth[i], d, ampAt(s, i));
      for (const t of [a, b]) if (dry(t.berth)) return t.berth;
      for (let dd = d - 1; dd >= 1; dd--) {
        const p = findPath(s, a.berth, b.berth, dd);
        if (p) {
          const i = Array.from(p).find(dry);
          if (i != null) return i;
        }
      }
      for (const [i, v] of before || []) if (wetDepth(v, d, ampAt(s, i)) && dry(i)) return i;
      return a.berth;
    }
    // What will open a blocked tile, checked against what the game will actually do there: dredging it (with its price),
    // a deep-water berth for a stop whose own berth has silted, or neither
    function reopenAdvice(s, at, d, stops) {
      const x = at % N,
        y = (at / N) | 0,
        level = NEED[d] <= DREDGE[2].depth - 0.6 ? 2 : 3;
      const plan = unlockedAt(s, DREDGE[level].unlock) ? dredgePlan(s, [[x, y]], level) : { n: 0 };
      const t = stops.find(o => o.berth === at && !o.builtin && !o.owner);
      const deep = t && !t.deep && unlockedAt(s, DEEP_BERTH_UNLOCK);
      if (plan.n)
        return `Dredging the marked water again costs $${plan.cost.toLocaleString('en-US')}${s.dredged[at] >= level ? ' (half price for silted water)' : ''}${deep ? `, or a deep-water berth at ${t.name} ($${DEEP_BERTH_COST.toLocaleString('en-US')}) keeps that berth clear for good` : ''}.`;
      if (deep)
        return `${t.name}'s berth has silted up: a deep-water berth there ($${DEEP_BERTH_COST.toLocaleString('en-US')}) opens it again and never silts.`;
      return 'Dredging cannot reach the marked spot: open the route along another channel, or move the stop.';
    }
    // tell the player when silt has made one of their routes wait for the tide, or closed it
    function siltWarnings(s, before) {
      for (const r of s.routes) {
        const d = SHIPS[r.shipType].draft,
          st = r.stops.map(id => termById(s, id)).filter(Boolean);
        for (let k = 0; k < st.length; k++) {
          const a = st[k],
            b = st[(k + 1) % st.length];
          if (a === b) continue;
          const p = findPath(s, a.berth, b.berth, d);
          if (!p) {
            if (r.siltCut === s.month) break;
            r.siltCut = s.month;
            const at = legBlock(s, a, b, d, before);
            ev(
              s,
              'bad',
              `Silt has closed the way from ${a.name} to ${b.name} on the ${r.name} route. ${reopenAdvice(s, at, d, [a, b])}`,
              at % N,
              (at / N) | 0,
            );
            break;
          }
          // a dredged tile on the way that this month fell below the ship's draft at low water
          const hit = Array.from(p).find(
            i => s.dredged[i] && before.has(i) && before.get(i) >= NEED[d] && s.depth[i] < NEED[d],
          );
          if (hit != null && !(r.siltWarned > s.month - 12)) {
            r.siltWarned = s.month;
            ev(
              s,
              'warn',
              `Silt is filling the dredged channel on the ${r.name} route: its ships now wait for the tide there. Dredging it again costs half.`,
              hit % N,
              (hit / N) | 0,
            );
            break;
          }
        }
      }
    }

    // Erosion. From the eleventh year the sea wears the coast away. Each January some stretches of exposed sea shore are
    // marked: a year later each is lost to the sea unless a seawall guards it. Waves wear hardest at headlands, where
    // their energy gathers, and on low, soft ground; high rock lasts longest, so over the years the coast straightens.
    // The sand washed out drifts along the shore with the waves and settles a little way down-drift. A terminal or
    // shipyard on a lost tile goes with it, and half of what was spent on it is refunded. Towns and industries already
    // keep their own waterfronts.
    const ERODE_FROM = 120,
      ERODE_SHARE = 0.005,
      ERODE_DEPTH = 0.8;
    const ERODE_SOFT = { fjords: 0.45, delta: 1.4, archipelago: 1.2, atoll: 0.8 };
    const DEFENCES = {
      seawall: { name: 'Seawall', cost: 8000, upkeep: 60, short: 'stops erosion here; beaches down-drift wear faster' },
      groin: { name: 'Groin', cost: 5000, upkeep: 40, short: 'traps drifting sand: beach builds up-drift' },
      breakwater: {
        name: 'Breakwater',
        cost: 30000,
        upkeep: 150,
        short: 'calm water in storms; sand gathers behind it',
      },
    };
    const DEF_REACH = { seawall: 6, groin: 4, breakwater: 4 };
    function coastalOn(s, what) {
      return !!(s.coastal && s.coastal[what]);
    }
    // the way sand drifts along the shore at (x, y): along the shoreline, the way the waves push it
    function driftDir(s, x, y) {
      let nx = 0,
        ny = 0;
      for (const [dx, dy] of DIRS8) {
        const X = x + dx,
          Y = y + dy;
        if (inMap(X, Y) && s.depth[idx(X, Y)] > 0.2) {
          nx += dx;
          ny += dy;
        }
      }
      const l = Math.hypot(nx, ny);
      if (!l) return null;
      nx /= l;
      ny /= l;
      const wx = -Math.cos(s.wave || 0),
        wy = -Math.sin(s.wave || 0);
      let tx = -ny,
        ty = nx;
      if (tx * wx + ty * wy < 0) {
        tx = -tx;
        ty = -ty;
      }
      return [tx, ty];
    }
    function defenceAt(s, x, y) {
      return (s.defences || []).find(d => d.x === x && d.y === y) || null;
    }
    // a seawall guards its own tile and the shore on each side of it
    function isProtected(s, x, y) {
      return (s.defences || []).some(d => d.type === 'seawall' && Math.abs(d.x - x) <= 1 && Math.abs(d.y - y) <= 1);
    }
    // how the defences nearby change the wear on a stretch of shore
    function defenceFactor(s, x, y) {
      let f = 1;
      for (const d of s.defences || []) {
        const vx = x - d.x,
          vy = y - d.y,
          far = Math.max(Math.abs(vx), Math.abs(vy));
        if (far > DEF_REACH[d.type] || !far) continue;
        if (d.type === 'breakwater') {
          f *= 0.25;
          continue;
        }
        const t = d.drift || driftDir(s, d.x, d.y);
        if (!t) continue;
        const along = vx * t[0] + vy * t[1],
          across = Math.abs(-vx * t[1] + vy * t[0]);
        if (across > 2) continue;
        if (d.type === 'seawall' && along > 1) f *= 2; // the beach down-drift is starved of sand
        if (d.type === 'groin') f *= along < 0 ? 0.35 : along > 0 ? 1.6 : 1; // sand piles up up-drift, and is short down-drift
      }
      return f;
    }
    // how hard the sea wears this tile of shore; 0 where it cannot erode
    // Piers and quays stop the sand that would feed the shore beside them, so it wears faster than a bare one.
    const BUILT_WEAR = 1.15;
    const builtFactor = (s, x, y) =>
      s.terms.some(t => !t.builtin && Math.max(Math.abs(t.x - x), Math.abs(t.y - y)) <= 2) ? BUILT_WEAR : 1;
    function erosionScore(s, x, y) {
      if (x < 2 || y < 2 || x > N - 3 || y > N - 3) return 0;
      const i = idx(x, y);
      if (s.depth[i] > 0.2 || s.occ[i] || defenceAt(s, x, y) || isProtected(s, x, y)) return 0;
      let wet = 0,
        ex = 0,
        sea = false;
      for (const [dx, dy] of DIRS8) {
        const j = idx(x + dx, y + dy);
        if (s.depth[j] > 0.2) {
          wet++;
          if (s.kind[j] === 1) {
            sea = true;
            ex = Math.max(ex, s.expo ? s.expo[j] : 128);
          }
        }
      }
      if (!sea) return 0; // the sea's shore only: rivers and lakes are left alone
      const hgt = -s.depth[i],
        soft = (hgt < 1 ? 1.4 : hgt < 2.5 ? 1 : 0.45) * (ERODE_SOFT[coastOf(s)] || 1);
      return (0.15 + ex / 255) * Math.pow(wet / 8, 1.5) * soft * defenceFactor(s, x, y) * builtFactor(s, x, y);
    }
    function erodeDue(s, i) {
      const e = (s.erode || []).find(q => q.i === i);
      return e ? e.due : null;
    }
    // January: take the shore marked a year ago, then mark next year's
    function erosionYear(s) {
      if (!coastalOn(s, 'erosion') || s.month < ERODE_FROM || s.month % 12) return;
      s.erode = s.erode || [];
      const due = s.erode.filter(e => e.due <= s.month);
      s.erode = s.erode.filter(e => e.due > s.month);
      let lost = 0,
        saved = 0;
      s.batchWater = true; // the routes are measured once, after the whole winter's changes
      try {
        for (const e of due) {
          const x = e.i % N,
            y = (e.i / N) | 0;
          if (isProtected(s, x, y)) {
            saved++;
            continue;
          }
          const r = erodeTile(s, x, y);
          if (r === 'later') s.erode.push({ i: e.i, due: s.month + 12 });
          else if (r) lost++;
        }
      } finally {
        s.batchWater = false;
      }
      if (lost) {
        coastFields(s);
        recomputeWater(s);
        remeasure(s);
        s.dirty.ice = true;
      }
      s.crossed = null;
      if (lost || saved)
        ev(
          s,
          lost ? 'warn' : 'info',
          `The sea took ${lost} stretch${lost === 1 ? '' : 'es'} of shore this winter${saved ? `; seawalls saved ${saved}` : ''}.`,
        );
      // next year's: the hardest-worn shore, spread out along the coast
      const cand = [];
      let shore = 0;
      for (let y = 2; y < N - 2; y++)
        for (let x = 2; x < N - 2; x++) {
          const sc = erosionScore(s, x, y);
          if (sc <= 0) continue;
          shore++;
          if (!s.erode.some(e => e.i === idx(x, y))) cand.push([idx(x, y), sc * (0.4 + rnd(s))]);
        }
      cand.sort((a, b) => b[1] - a[1]);
      const want = Math.max(1, Math.round(shore * ERODE_SHARE)),
        picked = [];
      for (const [i] of cand) {
        if (picked.length >= want) break;
        if (picked.some(j => Math.abs((j % N) - (i % N)) < 3 && Math.abs(((j / N) | 0) - ((i / N) | 0)) < 3)) continue;
        picked.push(i);
        s.erode.push({ i, due: s.month + 12 });
      }
      const mine = picked
        .map(i => s.terms.find(t => !t.builtin && !t.owner && t.x === i % N && t.y === ((i / N) | 0)))
        .filter(Boolean);
      for (const t of mine)
        ev(
          s,
          'bad',
          `Erosion: the shore under ${t.name} will be lost to the sea in ${dateStr({ month: s.month + 12 })}. Build a seawall beside it to save it.`,
          t.x,
          t.y,
        );
      if (picked.length)
        ev(
          s,
          'info',
          `The sea is wearing at ${picked.length} more stretch${picked.length === 1 ? '' : 'es'} of shore, to go next January. The Coastal change overlay shows where.`,
        );
    }
    // a stretch of shore lost to the sea: true when it went, 'later' when it must wait a year, false when it cannot go
    function erodeTile(s, x, y) {
      const i = idx(x, y);
      if (s.depth[i] > 0.2) return false;
      // corners shared with a town, an industry or another building stay put; the others go deeper to make up for them
      const held = (cx, cy) =>
        [
          [cx - 1, cy - 1],
          [cx, cy - 1],
          [cx - 1, cy],
          [cx, cy],
        ].some(
          ([X, Y]) =>
            inMap(X, Y) &&
            (X !== x || Y !== y) &&
            (occupiedLand(s, X, Y) || (defenceAt(s, X, Y) && s.depth[idx(X, Y)] <= 0.2)),
        );
      const cs = [
          [x, y],
          [x + 1, y],
          [x, y + 1],
          [x + 1, y + 1],
        ],
        keep = cs.filter(([cx, cy]) => held(cx, cy)),
        free = cs.length - keep.length;
      const keptSum = keep.reduce((a, [cx, cy]) => a + s.hc[cy * NC + cx], 0),
        dig = free ? Math.max(ERODE_DEPTH, (ERODE_DEPTH * 4 + keptSum) / free) : Infinity;
      if (dig > 3) return false;
      const t = s.terms.find(q => !q.builtin && q.x === x && q.y === y);
      if (t && !loseTerminal(s, t)) return 'later';
      const loseDefence = d => {
        s.defences.splice(s.defences.indexOf(d), 1);
        writeOff(s, d, DEFENCES[d.type].cost, 0);
        ev(
          s,
          'bad',
          `The sea has taken the ${DEFENCES[d.type].name.toLowerCase()} at ${nearestTownName(s, d.x, d.y)}.`,
          d.x,
          d.y,
        );
      };
      const d0 = defenceAt(s, x, y);
      if (d0) loseDefence(d0);
      const hgt = -s.depth[i],
        tip = DIRS8.filter(([dx, dy]) => s.depth[idx(x + dx, y + dy)] > 0.2).length;
      const before = depthsIn(s, x - 1, y - 1, x + 1, y + 1);
      for (const [cx, cy] of cs)
        if (!held(cx, cy)) {
          const c = cy * NC + cx;
          if (s.hc[c] > -dig) {
            s.hc[c] = -dig;
            s.dirty.corners.add(c);
          }
          if (s.hc0) s.hc0.delete(c);
        }
      refreshDepth(s, x - 1, y - 1, x + 1, y + 1);
      for (let Y = y - 1; Y <= y + 1; Y++)
        for (let X = x - 1; X <= x + 1; X++)
          if (inMap(X, Y) && s.trees[idx(X, Y)] && s.depth[idx(X, Y)] > -0.4) s.trees[idx(X, Y)] = 0;
      // a high, rocky headland leaves a stack standing where the waves broke through
      if (hgt > stackHigh(s) && tip >= 5 && STACK_COASTS.includes(coastOf(s)) && rnd(s) < 0.5) s.stack[i] = 1;
      // a groin or seawall left standing in the water is gone too
      for (const d of [...(s.defences || [])])
        if (d.type !== 'breakwater' && s.depth[idx(d.x, d.y)] > 0.2) loseDefence(d);
      waterChanged(s, x - 1, y - 1, x + 1, y + 1, before);
      depositSand(s, x, y, 2, 0.45);
      s.dirty.objects = true;
      return true;
    }
    // The sea takes a terminal or shipyard: its routes skip it (a route left with fewer than two stops closes and its
    // ships are sold), rival services that called there close, and half of what was spent on it comes back.
    // Refused, for a year, while pirates hold a ship on one of its routes.
    function loseTerminal(s, t) {
      const routes = s.routes.filter(r => r.stops.includes(t.id));
      if (routes.some(r => s.ships.some(sh => sh.route === r.id && sh.seized))) return false;
      for (const rv of s.rivals || [])
        for (const r of [...rv.routes])
          if (r.stops.includes(t.id)) {
            rv.routes.splice(rv.routes.indexOf(r), 1);
            removeRivalShips(s, sh => sh.route === r.id);
            ev(s, 'info', `${rv.name} lost its ${r.name} service when the sea took ${t.name}.`);
          }
      for (const r of routes) {
        const keep = r.stops.map((id, k) => (id === t.id ? -1 : k)).filter(k => k >= 0);
        if (new Set(keep.map(k => r.stops[k])).size < 2) {
          const name = r.name;
          for (const sh of s.ships) if (sh.route === r.id) sh.charter = null; // sold with the rest, wherever it is
          deleteRoute(s, r.id);
          ev(s, 'bad', `The ${name} route closed when the sea took ${t.name}; its ships were sold.`, t.x, t.y);
          continue;
        }
        const remap = new Map(keep.map((k, n) => [k, n]));
        for (const sh of s.ships.filter(q => q.route === r.id)) {
          const atLost = r.stops[sh.si] === t.id;
          let k = sh.si;
          while (!remap.has(k)) k = (k + 1) % r.stops.length;
          sh.si = remap.get(k);
          if (atLost && !sh.charter) {
            t.docked = t.docked.filter(id => id !== sh.id);
            t.queue = t.queue.filter(id => id !== sh.id);
            sh.state = 'sail';
            sh.dock = 0;
            sh.hold = null;
            sh.piloted = false;
            replanShip(s, sh);
          }
        }
        r.stops = keep.map(k => r.stops[k]);
        if (r.orders) r.orders = keep.map(k => r.orders[k] || defaultOrder());
        ev(s, 'warn', `The ${r.name} route now skips ${t.name}, lost to the sea.`, t.x, t.y);
      }
      s.terms.splice(s.terms.indexOf(t), 1);
      dropPost(s, t.id);
      s.catchCache.clear();
      s.dirty.tiles.add(idx(t.x, t.y));
      s.dirty.objects = true;
      if (!t.owner) {
        const spent = termSpent(t),
          refund = Math.round(spent / 2);
        writeOff(s, t, spent, refund);
        s.money += refund;
        s.month0.refunds = (s.month0.refunds || 0) + refund;
        ev(
          s,
          'bad',
          `The sea has taken ${t.name}. Half of what it cost, $${refund.toLocaleString('en-US')}, has been refunded.`,
          t.x,
          t.y,
        );
      } else ev(s, 'info', `The sea has taken ${t.name}, a rival line's terminal.`, t.x, t.y);
      return true;
    }
    // Raises the sea bed at tile j toward depth `to` (never shallower than the shore allows), unless that would cut any
    // route or make a terminal's berth shallower: then it is put back as it was. Returns whether it stayed.
    function shoal(s, j, to) {
      const x = j % N,
        y = (j / N) | 0;
      const near = new Set();
      for (const t of s.terms) {
        near.add(t.berth);
        near.add(idx(t.x, t.y));
      }
      for (const lk of s.locks || []) near.add(lk.i);
      const touches = (cx, cy) =>
        [
          [cx - 1, cy - 1],
          [cx, cy - 1],
          [cx - 1, cy],
          [cx, cy],
        ].some(([X, Y]) => inMap(X, Y) && (near.has(idx(X, Y)) || s.rapid[idx(X, Y)] || s.occ[idx(X, Y)]));
      const cs = [
        [x, y],
        [x + 1, y],
        [x, y + 1],
        [x + 1, y + 1],
      ].filter(([cx, cy]) => !touches(cx, cy) && s.hc[cy * NC + cx] < -to);
      if (!cs.length) return false;
      if (
        to < 0.2 &&
        [...s.ships.filter(x => !x.charter), ...s.rivalShips, ...(s.guards || []), ...(s.pirates || [])].some(
          o => Math.abs(o.x - x - 0.5) < 1.5 && Math.abs(o.y - y - 0.5) < 1.5,
        )
      )
        return false;
      const old = cs.map(([cx, cy]) => [cy * NC + cx, s.hc[cy * NC + cx]]),
        kinds = new Map();
      for (let Y = y - 1; Y <= y + 1; Y++)
        for (let X = x - 1; X <= x + 1; X++)
          if (inMap(X, Y)) kinds.set(idx(X, Y), [s.kind[Y * N + X], s.dredged[Y * N + X]]);
      const before = depthsIn(s, x - 1, y - 1, x + 1, y + 1),
        cls = new Map(s.terms.map(t => [t.id, depthClass(s.depth[t.berth])]));
      // the original bed under each corner (what silt returns a dredged channel to) is forgotten only once the change is
      // kept: a change that is put back leaves that history exactly as it was, or silt would behave differently afterwards
      for (const [c] of old) {
        s.hc[c] = -to;
        s.dirty.corners.add(c);
      }
      refreshDepth(s, x - 1, y - 1, x + 1, y + 1);
      for (const [i] of kinds)
        if (s.depth[i] <= 0.2) {
          s.kind[i] = 0;
          s.dredged[i] = 0;
        }
      waterChanged(s, x - 1, y - 1, x + 1, y + 1, before);
      let ok = s.terms.every(t => depthClass(s.depth[t.berth]) >= cls.get(t.id));
      if (ok)
        for (const r of [...s.routes, ...(s.rivals || []).flatMap(rv => rv.routes)]) {
          const d = SHIPS[r.shipType].draft,
            st = r.stops.map(id => termById(s, id)).filter(Boolean);
          // a leg stays open exactly when both berths are in the same connected water (the route finder then always finds
          // a way), which the components answer at once, without a search
          for (let k = 0; k < st.length && ok; k++) {
            const a = st[k],
              b = st[(k + 1) % st.length];
            if (a !== b && !(s.comp[d][a.berth] >= 0 && s.comp[d][a.berth] === s.comp[d][b.berth])) ok = false;
          }
          if (!ok) break;
        }
      if (ok) {
        if (s.hc0) for (const [c] of old) s.hc0.delete(c);
        // anything under way whose course crossed it finds a new one
        for (const sh of [...s.ships, ...s.rivalShips])
          if (
            sh.path &&
            sh.state === 'sail' &&
            Array.from(sh.path.slice(sh.pi || 0)).some(
              i => Math.abs((i % N) - x) <= 1 && Math.abs(((i / N) | 0) - y) <= 1,
            )
          )
            replanShip(s, sh);
        return true;
      }
      const mid = depthsIn(s, x - 1, y - 1, x + 1, y + 1);
      for (const [c, h] of old) {
        s.hc[c] = h;
        s.dirty.corners.add(c);
      }
      refreshDepth(s, x - 1, y - 1, x + 1, y + 1);
      for (const [i, [k, dr]] of kinds) {
        s.kind[i] = k;
        s.dredged[i] = dr;
      }
      waterChanged(s, x - 1, y - 1, x + 1, y + 1, mid);
      return false;
    }
    // sand washed from (x, y) settles along the shore down-drift, `n` tiles of it, each up to `by` shallower
    function depositSand(s, x, y, n, by) {
      const dir = driftDir(s, x, y);
      if (!dir) return 0;
      let placed = 0;
      for (let step = 2; step <= 8 && placed < n; step++) {
        const X = Math.round(x + dir[0] * step),
          Y = Math.round(y + dir[1] * step);
        const cand = [[X, Y], ...DIRS8.map(([dx, dy]) => [X + dx, Y + dy])]
          .filter(([a, b]) => a > 0 && b > 0 && a < N - 1 && b < N - 1)
          .map(([a, b]) => idx(a, b))
          .filter(
            j =>
              s.kind[j] === 1 &&
              s.depth[j] > 0.45 &&
              s.depth[j] < 3 &&
              !s.stack[j] &&
              !s.reef[j] &&
              DIRS8.some(([dx, dy]) => s.depth[j + dy * N + dx] <= 0.2),
          );
        if (cand.length && shoal(s, cand[0], Math.max(0.35, s.depth[cand[0]] - by))) placed++;
      }
      return placed;
    }
    // once a year: a groin gathers sand on its up-drift side, and a breakwater gathers it behind, until a bar of sand
    // may tie it to the shore
    function defencesYear(s) {
      if (!coastalOn(s, 'erosion')) return;
      for (const d of [...(s.defences || [])]) {
        if (d.type === 'groin') {
          const t = d.drift || driftDir(s, d.x, d.y);
          if (!t) continue;
          for (let k = 1; k <= 2; k++) {
            const X = Math.round(d.x - t[0] * k),
              Y = Math.round(d.y - t[1] * k);
            const j = [[X, Y], ...DIRS8.map(([dx, dy]) => [X + dx, Y + dy])]
              .filter(([a, b]) => inMap(a, b))
              .map(([a, b]) => idx(a, b))
              .find(i => s.kind[i] === 1 && s.depth[i] > 0.4 && s.depth[i] < 2.5 && !s.stack[i]);
            if (j != null && shoal(s, j, Math.max(0.35, s.depth[j] - 0.3))) break;
          }
        } else if (d.type === 'breakwater') {
          // the water between it and the nearest shore
          let best = null,
            bd = 9;
          for (let dy = -4; dy <= 4; dy++)
            for (let dx = -4; dx <= 4; dx++) {
              const X = d.x + dx,
                Y = d.y + dy;
              if (!inMap(X, Y) || (!dx && !dy)) continue;
              const i = idx(X, Y);
              if (s.depth[i] <= 0.2 && !defenceAt(s, X, Y) && Math.hypot(dx, dy) < bd) {
                bd = Math.hypot(dx, dy);
                best = [X, Y];
              }
            }
          if (!best) continue;
          for (let k = 1; k < bd; k++) {
            const X = Math.round(d.x + ((best[0] - d.x) * k) / bd),
              Y = Math.round(d.y + ((best[1] - d.y) * k) / bd),
              j = idx(X, Y);
            if (s.depth[j] <= 0.2 || s.kind[j] !== 1 || s.stack[j]) continue;
            if (shoal(s, j, s.depth[j] <= 0.45 ? -0.15 : Math.max(0.35, s.depth[j] - 0.3))) break;
          }
        }
      }
    }
    // ---------------------------------------------------------------- building sea defences
    // A seawall and a groin stand on the shore; a breakwater is a mound of rock built in the water off it.
    function defenceCheck(s, type, x, y) {
      if (!hasOwn(DEFENCES, type)) return 'Pick a sea defence';
      const D = DEFENCES[type];
      if (!inMap(x, y) || x < 1 || y < 1 || x > N - 2 || y > N - 2) return 'Off the map';
      if (!owns(s, x, y))
        return 'That land is not yours yet: buy the ' + regionName(s, regionAt(x, y)) + ' in the Land panel';
      const i = idx(x, y);
      if (defenceAt(s, x, y)) return 'There is a sea defence here already';
      if (type === 'breakwater') {
        if (s.terms.some(t => t.berth === i)) return "That is a terminal's berth";
        if (s.depth[i] <= 0.3) return 'Build a breakwater in the sea, off the shore';
        if (s.kind[i] !== 1) return 'Breakwaters go in the sea, not in rivers or lakes';
        if (s.depth[i] > 4.5) return 'Too deep for a breakwater: at most 4.5';
        if (s.stack[i] || s.rapid[i] || s.reef[i]) return 'Rock or reef is in the way';
        if (s.occ[i]) return 'An oil rig stands there';
        if (DIRS8.some(([dx, dy]) => s.depth[idx(x + dx, y + dy)] <= 0.2))
          return 'Build it off the shore, with water all round it';
      } else {
        if (s.depth[i] > 0.2) return 'Build it on the shore, beside the sea';
        if (s.occ[i] || s.terms.some(t => t.x === x && t.y === y)) return 'That tile is taken';
        if (
          !DIRS8.slice(0, 4).some(([dx, dy]) => s.depth[idx(x + dx, y + dy)] > 0.2 && s.kind[idx(x + dx, y + dy)] !== 3)
        )
          return "It must stand at the water's edge";
      }
      if (D.cost > s.money) return 'Not enough money';
      return null;
    }
    function buildDefence(s, type, x, y) {
      const err = defenceCheck(s, type, x, y);
      if (err) return fail(err);
      if (type === 'breakwater') {
        const r = fill(s, [[x, y]], { free: true });
        if (!r.ok) return r;
      }
      const D = DEFENCES[type],
        i = idx(x, y);
      s.money -= D.cost;
      s.month0.building += D.cost;
      // the sides that face the water, for drawing it, and the way sand drifts past it
      const faces = DIRS8.slice(0, 4).filter(([dx, dy]) => inMap(x + dx, y + dy) && s.depth[idx(x + dx, y + dy)] > 0.2);
      const d = {
        id: s.nextId++,
        type,
        x,
        y,
        faces,
        drift: driftDir(s, x, y),
        name: D.name + ' at ' + nearestTownName(s, x, y),
        built: s.month,
      };
      s.defences.push(d);
      s.trees[i] = 0;
      s.dirty.objects = true;
      s.dirty.tiles.add(i);
      if (type === 'seawall') {
        const n = s.erode.length;
        s.erode = s.erode.filter(e => !isProtected(s, e.i % N, (e.i / N) | 0));
        if (n > s.erode.length)
          ev(
            s,
            'good',
            `The ${D.name.toLowerCase()} saves ${n - s.erode.length} stretch${n - s.erode.length === 1 ? '' : 'es'} of shore from the sea.`,
            x,
            y,
          );
      }
      return { ok: true, cost: D.cost, defence: d };
    }
    function demolishDefence(s, id) {
      const d = (s.defences || []).find(q => q.id === id);
      if (!d) return fail('No such sea defence');
      s.defences.splice(s.defences.indexOf(d), 1);
      s.dirty.objects = true;
      s.dirty.tiles.add(idx(d.x, d.y));
      const refund = Math.round(DEFENCES[d.type].cost * 0.25);
      writeOff(s, d, DEFENCES[d.type].cost, refund);
      s.money += refund;
      s.month0.refunds = (s.month0.refunds || 0) + refund;
      return { ok: true, cost: -refund };
    }
    // ships within reach of a breakwater sail on through a storm at full speed
    function sheltered(s, o) {
      return (s.defences || []).some(
        d => d.type === 'breakwater' && Math.abs(d.x + 0.5 - o.x) <= 5 && Math.abs(d.y + 0.5 - o.y) <= 5,
      );
    }
    // what the coast is doing at a tile, for the inspector and the status line
    function coastInfo(s, x, y) {
      const i = idx(x, y),
        out = {
          amp: ampAt(s, i),
          due: erodeDue(s, i),
          protectedBy: isProtected(s, x, y),
          stack: !!(s.stack && s.stack[i]),
          defence: defenceAt(s, x, y),
        };
      if (s.dredged[i] && s.hc0) {
        const cs = [
          [x, y],
          [x + 1, y],
          [x, y + 1],
          [x + 1, y + 1],
        ]
          .map(([cx, cy]) => cy * NC + cx)
          .filter(c => s.hc0.has(c));
        if (cs.length) {
          const nat =
            -[
              [x, y],
              [x + 1, y],
              [x, y + 1],
              [x + 1, y + 1],
            ].reduce((a, [cx, cy]) => a + (s.hc0.has(cy * NC + cx) ? s.hc0.get(cy * NC + cx) : s.hc[cy * NC + cx]), 0) /
            4;
          out.silt = {
            natural: Math.max(0, nat),
            rate: coastalOn(s, 'silt')
              ? SILT.rate *
                (0.35 + 1.3 * (s.expo ? s.expo[i] / 255 : 0.5)) *
                (s.kind[i] === 3 ? SILT.lake : s.kind[i] === 2 ? SILT.river : 1)
              : 0,
          };
        }
      }
      return out;
    }
    function generate(s) {
      const seed = s.seed,
        coast = coastOf(s);
      const raw = new Float32Array(NC * NC);
      for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) raw[j * NC + i] = coastRaw(coast, i, j, i / N, seed);
      const sorted = Float32Array.from(raw).sort();
      const sea = sorted[Math.floor(sorted.length * (COAST_SEA[coast] || 0.6))]; // about 60% of the map is under water
      for (let k = 0; k < raw.length; k++) s.hc[k] = coastShape(coast, raw[k] - sea);
      for (let y = 0; y < N; y++)
        for (let x = 0; x < N; x++) s.kind[idx(x, y)] = tileDepthFromCorners(s, x, y) > 0.2 ? 1 : 0;
      // lakes, each drained to the sea by a shallow river
      const land = (x, y) => inMap(x, y) && tileDepthFromCorners(s, x, y) < -0.8;
      const lakes = [];
      for (let tries = 0; tries < 400 * K && lakes.length < Math.round(2 * AREA); tries++) {
        const x = Math.round(6 * K) + Math.floor(rnd(s) * 40 * K),
          y = 8 + Math.floor(rnd(s) * (N - 16));
        let ok = true;
        for (let dy = -6; dy <= 6 && ok; dy++)
          for (let dx = -6; dx <= 6; dx++)
            if (!land(x + dx, y + dy)) {
              ok = false;
              break;
            }
        if (!ok || lakes.some(l => dist(l.x, l.y, x, y) < 20)) continue;
        const r = 3 + rnd(s) * 1.6;
        for (let dy = -5; dy <= 5; dy++)
          for (let dx = -5; dx <= 5; dx++) {
            const d = Math.hypot(dx, dy * 1.2) + vnoise((x + dx) / 2, (y + dy) / 2, seed + 31) * 1.2;
            if (d < r) carveTile(s, x + dx, y + dy, 1.4 + (r - d) * 0.7, 3);
          }
        lakes.push({ x, y });
      }
      const riverFrom = lakes.map(l => ({ x: l.x, y: l.y }));
      for (let tries = 0; tries < 300 * K && riverFrom.length < Math.round(4 * AREA); tries++) {
        const x = 4 + Math.floor(rnd(s) * 30 * K),
          y = 6 + Math.floor(rnd(s) * (N - 12));
        if (land(x, y) && tileDepthFromCorners(s, x, y) < -3 && !riverFrom.some(r => dist(r.x, r.y, x, y) < 18))
          riverFrom.push({ x, y });
      }
      for (const r0 of riverFrom) carveRiver(s, r0.x, r0.y);
      applyCoast(s, null, seed);
      // derived per-tile depth
      const derive = () => {
        for (let y = 0; y < N; y++)
          for (let x = 0; x < N; x++) {
            const i = idx(x, y),
              d = tileDepthFromCorners(s, x, y);
            s.depth[i] = d;
            if (d <= 0.2) s.kind[i] = 0;
            else if (!s.kind[i]) s.kind[i] = 1;
          }
      };
      derive();
      connectWaters(s);
      derive();
      // trees on mid-height land
      for (let y = 0; y < N; y++)
        for (let x = 0; x < N; x++) {
          const i = idx(x, y);
          if (s.depth[i] > -0.4) continue;
          if (fbm(x / 9, y / 9, seed + 3) > 0.56 && s.depth[i] > -6) s.trees[i] = 1 + Math.floor(rnd(s) * 3);
        }
      placeSettlements(s);
      placeRapids(s);
    }
    // a reef tile that later digging made passable (a channel joining waters, a harbour) is no longer reef
    function clearCutReef(s) {
      for (let i = 0; i < N * N; i++) if (s.reef[i] && (s.depth[i] >= TIDAL_FLOOR || s.depth[i] <= 0.2)) s.reef[i] = 0;
    }
    // rapids: white water across a narrow stretch of river, banks included, that no ship passes until a lock is built
    // on the middle of it
    function placeRapids(s) {
      const want = Math.round(2 * AREA),
        got = [];
      const deep = (X, Y) => inMap(X, Y) && s.depth[idx(X, Y)] >= 0.6,
        wet = (X, Y) => inMap(X, Y) && s.depth[idx(X, Y)] > 0.2;
      const band = i => {
        const x = i % N,
          y = (i / N) | 0;
        if (x < 3 || y < 3 || x > N - 4 || y > N - 4 || s.kind[i] !== 2 || s.occ[i] || s.depth[i] < 0.6) return null;
        const ew = deep(x - 1, y) && deep(x + 1, y) && !deep(x, y - 1) && !deep(x, y + 1),
          ns = deep(x, y - 1) && deep(x, y + 1) && !deep(x - 1, y) && !deep(x + 1, y);
        if (!ew && !ns) return null;
        const [ax, ay] = ew ? [0, 1] : [1, 0],
          tiles = [i];
        for (const sg of [1, -1]) {
          let k = 1;
          for (; k <= 3 && wet(x + ax * k * sg, y + ay * k * sg); k++)
            tiles.push(idx(x + ax * k * sg, y + ay * k * sg));
          if (k > 3) return null; // the water does not close off within three tiles
        }
        for (let dy = -4; dy <= 4; dy++)
          for (let dx = -4; dx <= 4; dx++) {
            const X = x + dx,
              Y = y + dy;
            if (inMap(X, Y) && s.kind[idx(X, Y)] === 1 && s.depth[idx(X, Y)] > 1.2) return null;
          }
        if (s.towns.some(o => dist(o.x, o.y, x, y) < 5) || s.inds.some(o => dist(o.x, o.y, x, y) < 5)) return null;
        if (tiles.some(j => s.occ[j])) return null;
        return got.some(j => dist(j % N, (j / N) | 0, x, y) < 15) ? null : tiles;
      };
      // candidates in a fixed order from the seed, so rapids do not disturb the game's random stream
      const cand = [];
      for (let i = 0; i < N * N; i++) if (s.kind[i] === 2) cand.push(i);
      cand.sort((a, b) => hash2(a % N, (a / N) | 0, s.seed + 91) - hash2(b % N, (b / N) | 0, s.seed + 91));
      for (const i of cand) {
        if (got.length >= want) break;
        const t = band(i);
        if (t) {
          got.push(i);
          for (const j of t) s.rapid[j] = 1;
        }
      }
    }
    function connectWaters(s, keep, rounds) {
      // every body of navigable water joins the largest one through a dug river channel; tiles where keep(x, y)
      // holds are never dug (the player's own coast when the world grows around it)
      for (let round = 0; round < (rounds || 12); round++) {
        const comp = new Int32Array(N * N).fill(-1),
          sizes = [],
          free = [];
        let id = 0;
        const q = new Int32Array(N * N);
        // with keep, rapids count as dry land, so water behind the home coast's rapids is not treated as joined
        const wet = i => s.depth[i] >= NEED[1] && !(keep && s.rapid[i] === 1);
        for (let i = 0; i < N * N; i++) {
          if (comp[i] >= 0 || !wet(i)) continue;
          let qh = 0,
            qt = 0;
          q[qt++] = i;
          comp[i] = id;
          let n = 0,
            f = false;
          while (qh < qt) {
            const c = q[qh++];
            n++;
            const x = c % N,
              y = (c / N) | 0;
            if (keep && !keep(x, y)) f = true;
            for (const [dx, dy] of [
              [1, 0],
              [-1, 0],
              [0, 1],
              [0, -1],
            ]) {
              const X = x + dx,
                Y = y + dy;
              if (!inMap(X, Y)) continue;
              const m = idx(X, Y);
              if (comp[m] < 0 && wet(m)) {
                comp[m] = id;
                q[qt++] = m;
              }
            }
          }
          sizes.push(n);
          free.push(f);
          id++;
        }
        const main = sizes.indexOf(Math.max(...sizes));
        // with keep, only water reaching into the free tiles is joined up; the home coast's own waters stay as they are
        const stray = sizes.findIndex((n, k) => k !== main && n >= 3 && (!keep || free[k]));
        if (stray < 0) return;
        if (keep) {
          if (!digChannel(s, comp, stray, main, keep)) return;
          continue;
        }
        // breadth-first search over all tiles from the stray body to the main one, preferring low ground
        const from = new Int32Array(N * N).fill(-2),
          cost = new Float32Array(N * N).fill(Infinity);
        const open = [];
        for (let i = 0; i < N * N; i++)
          if (comp[i] === stray) {
            cost[i] = 0;
            from[i] = -1;
            open.push(i);
          }
        let hit = -1;
        while (open.length) {
          let bi = 0;
          for (let k = 1; k < open.length; k++) if (cost[open[k]] < cost[open[bi]]) bi = k;
          const c = open.splice(bi, 1)[0];
          if (comp[c] === main) {
            hit = c;
            break;
          }
          const x = c % N,
            y = (c / N) | 0;
          for (const [dx, dy] of [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ]) {
            const X = x + dx,
              Y = y + dy;
            if (!inMap(X, Y)) continue;
            const m = idx(X, Y);

            const nc = cost[c] + 1 + Math.max(0, -tileDepthFromCorners(s, X, Y)) * 0.5;
            if (nc < cost[m]) {
              cost[m] = nc;
              from[m] = c;
              open.push(m);
            }
          }
          if (open.length > 6000) open.splice(0, open.length - 6000);
        }
        if (hit < 0) return;
        for (let c = from[hit]; c >= 0 && comp[c] !== stray; c = from[c]) carveTile(s, c % N, (c / N) | 0, 1.3, 2);
        for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) s.depth[idx(x, y)] = tileDepthFromCorners(s, x, y);
      }
    }
    // Joins one body of water to the main one along the cheapest dig, with a proper heap so even a large inland
    // sea finds its way out; tiles where keep(x, y) holds are crossed only where they are already water.
    function digChannel(s, comp, stray, main, keep) {
      const cost = new Float64Array(N * N).fill(Infinity),
        from = new Int32Array(N * N).fill(-2);
      const hp = [],
        hc = [];
      const push = (i, c) => {
        let k = hp.length;
        hp.push(i);
        hc.push(c);
        while (k) {
          const p = (k - 1) >> 1;
          if (hc[p] <= hc[k]) break;
          [hp[p], hp[k]] = [hp[k], hp[p]];
          [hc[p], hc[k]] = [hc[k], hc[p]];
          k = p;
        }
      };
      const pop = () => {
        const top = hp[0],
          last = hp.length - 1;
        hp[0] = hp[last];
        hc[0] = hc[last];
        hp.pop();
        hc.pop();
        let k = 0;
        for (;;) {
          const l = 2 * k + 1,
            r = l + 1;
          let m = k;
          if (l < hp.length && hc[l] < hc[m]) m = l;
          if (r < hp.length && hc[r] < hc[m]) m = r;
          if (m === k) break;
          [hp[m], hp[k]] = [hp[k], hp[m]];
          [hc[m], hc[k]] = [hc[k], hc[m]];
          k = m;
        }
        return top;
      };
      for (let i = 0; i < N * N; i++)
        if (comp[i] === stray) {
          cost[i] = 0;
          from[i] = -1;
          push(i, 0);
        }
      let hit = -1;
      while (hp.length) {
        const c0 = hc[0],
          c = pop();
        if (c0 > cost[c]) continue;
        if (comp[c] === main) {
          hit = c;
          break;
        }
        const x = c % N,
          y = (c / N) | 0;
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ]) {
          const X = x + dx,
            Y = y + dy;
          if (!inMap(X, Y)) continue;
          const m = idx(X, Y);
          const wet = s.depth[m] >= NEED[1] && s.rapid[m] !== 1;
          if (keep(X, Y) && !(wet && (comp[m] === main || comp[m] === stray))) continue;
          const nc = cost[c] + (wet ? 0.2 : 1 + Math.max(0, -tileDepthFromCorners(s, X, Y)) * 0.5);
          if (nc < cost[m]) {
            cost[m] = nc;
            from[m] = c;
            push(m, nc);
          }
        }
      }
      if (hit < 0) return false;
      for (let c = from[hit]; c >= 0 && comp[c] !== stray; c = from[c]) {
        const x = c % N,
          y = (c / N) | 0;
        if (!keep(x, y) && s.depth[c] < NEED[1]) {
          carveTile(s, x, y, 1.3, 2);
          s.depth[c] = tileDepthFromCorners(s, x, y);
          if (!s.kind[c]) s.kind[c] = 2;
        }
      }
      for (let y = 0; y < N; y++)
        for (let x = 0; x < N; x++) if (!keep(x, y)) s.depth[idx(x, y)] = tileDepthFromCorners(s, x, y);
      return true;
    }
    function carveRiver(s, x, y, allow) {
      // walk downhill toward the sea with 4-connected steps, carving a shallow channel
      let px = x,
        py = y;
      for (let step = 0; step < 160 * K; step++) {
        if (allow && !allow(px, py)) return;
        const d = tileDepthFromCorners(s, px, py);
        if (s.kind[idx(px, py)] === 1 && d > 1.5) return;
        carveTile(s, px, py, 1.3, 2);
        for (let dy = -2; dy <= 3; dy++)
          for (let dx = -2; dx <= 3; dx++) {
            // a gentle valley either side
            const r = Math.max(Math.abs(dx - 0.5), Math.abs(dy - 0.5));
            if (!allow || allow(Math.min(N - 1, px + dx), Math.min(N - 1, py + dy)))
              setCornerMax(s, px + dx, py + dy, r < 1.6 ? 0.5 : 1.6);
          }
        let best = null,
          bh = Infinity;
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ]) {
          const nx = px + dx,
            ny = py + dy;
          if (!inMap(nx, ny)) continue;
          if (s.kind[idx(nx, ny)] === 2) continue;
          const h = -tileDepthFromCorners(s, nx, ny) + vnoise(nx / 3, ny / 3, s.seed + 77) * 1.8 - dx * 0.9;
          if (h < bh) {
            bh = h;
            best = [nx, ny];
          }
        }
        if (!best) return;
        [px, py] = best;
      }
    }

    function landNearWater(s, x, y, kinds) {
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const X = x + dx,
            Y = y + dy;
          if (!inMap(X, Y)) continue;
          const i = idx(X, Y);
          if (s.depth[i] > 0.6 && (!kinds || kinds.includes(s.kind[i]))) return true;
        }
      return false;
    }
    function freeSite(s, x, y, gap) {
      if (!inMap(x, y) || s.depth[idx(x, y)] > -0.3 || s.occ[idx(x, y)]) return false;
      for (const o of [...s.towns, ...s.inds]) if (dist(o.x, o.y, x, y) < gap) return false;
      for (const t of s.terms) if (dist(t.x, t.y, x, y) < 2) return false;
      return true;
    }
    function townName(s) {
      const used = new Set(s.towns.map(t => t.name));
      const left = TOWN_NAMES.filter(n => !used.has(n));
      return left.length ? left[Math.floor(rnd(s) * left.length)] : 'Port ' + (s.towns.length + 1);
    }
    function addTown(s, x, y, pop) {
      const t = {
        id: s.nextId++,
        kind: 'town',
        name: townName(s),
        x,
        y,
        pop: Math.round(pop),
        served: townLedger(),
        lastServed: townLedger(),
        growth: 0,
      };
      s.towns.push(t);
      s.occ[idx(x, y)] = t.id;
      return t;
    }
    function nearestTownName(s, x, y) {
      let best = null,
        bd = 1e9;
      for (const t of s.towns) {
        const d = dist(t.x, t.y, x, y);
        if (d < bd) {
          bd = d;
          best = t;
        }
      }
      return best ? best.name : 'Coast';
    }
    function addInd(s, type, x, y) {
      const D = IND[type];
      const o = {
        id: s.nextId++,
        kind: 'ind',
        type,
        x,
        y,
        name: nearestTownName(s, x, y) + ' ' + D.name.toLowerCase(),
        prod: D.base || 0,
        made: 0,
        moved: 0,
        lastMade: 0,
        lastMoved: 0,
        pending: 0,
        received: {},
        lastReceived: {},
      };
      s.inds.push(o);
      s.occ[idx(x, y)] = o.id;
      if (D.offshore) {
        // an oil rig carries its own loading berth
        const term = {
          id: s.nextId++,
          type: 'cargoterm',
          builtin: true,
          ind: o.id,
          x,
          y,
          berth: idx(x, y),
          berthDepth: s.depth[idx(x, y)],
          berths: 2,
          deep: true,
          waiting: {},
          name: o.name,
          docked: [],
          queue: [],
        };
        s.terms.push(term);
        o.term = term.id;
      }
      return o;
    }
    function placeSettlements(s, opts) {
      const allow = opts && opts.allow,
        area = opts ? opts.area : AREA;
      const tryPlace = (n, pred, make, gap) => {
        let placed = 0;
        for (let tries = 0; tries < 4000 && placed < n; tries++) {
          const x = 2 + Math.floor(rnd(s) * (N - 4)),
            y = 2 + Math.floor(rnd(s) * (N - 4));
          if (allow && !allow(x, y)) continue;
          if (pred(x, y) && freeSite(s, x, y, gap)) {
            make(x, y);
            placed++;
          }
        }
      };
      const h = (x, y) => -s.depth[idx(x, y)];
      const deepNear = (x, y, r, d) => {
        for (let dy = -r; dy <= r; dy++)
          for (let dx = -r; dx <= r; dx++) if (inMap(x + dx, y + dy) && s.depth[idx(x + dx, y + dy)] > d) return true;
        return false;
      };
      const here = list => (allow ? list.filter(o => allow(o.x, o.y)) : list);
      tryPlace(
        Math.round(12 * area),
        (x, y) => h(x, y) < 3.5 && landNearWater(s, x, y),
        (x, y) => addTown(s, x, y, 300 + rnd(s) * 1200),
        10,
      );
      if (here(s.towns).length < Math.round(10 * area))
        tryPlace(
          Math.round(10 * area) - here(s.towns).length,
          (x, y) => h(x, y) < 3.5 && landNearWater(s, x, y),
          (x, y) => addTown(s, x, y, 300 + rnd(s) * 1200),
          7,
        );
      const need = (type, n, preds, gap) => {
        n = Math.round(n);
        for (const pred of preds) {
          const have = here(s.inds).filter(o => o.type === type).length;
          if (have >= n) return;
          tryPlace(n - have, pred, (x, y) => addInd(s, type, x, y), gap || 6);
        }
      };
      const coast = (x, y) => landNearWater(s, x, y);
      const A = (opts && opts.A) || (area > 1 ? 2 : 1);
      need('factory', A, [
        (x, y) => coast(x, y) && deepNear(x, y, 3, 2.5),
        (x, y) => coast(x, y) && deepNear(x, y, 5, 2),
        coast,
      ]);
      need('steelmill', 1, [
        (x, y) => coast(x, y) && deepNear(x, y, 3, 2.5),
        (x, y) => coast(x, y) && deepNear(x, y, 5, 2),
        coast,
      ]);
      need('refinery', 1, [
        (x, y) => coast(x, y) && deepNear(x, y, 3, 2.5),
        (x, y) => coast(x, y) && deepNear(x, y, 5, 2),
        coast,
      ]);
      const sea = (x, y) => landNearWater(s, x, y, [1]);
      need('sawmill', 1, [(x, y) => coast(x, y) && deepNear(x, y, 4, 2), coast]);
      need('cementworks', 1, [(x, y) => coast(x, y) && deepNear(x, y, 4, 2), coast]);
      need('cannery', 1, [(x, y) => sea(x, y) && deepNear(x, y, 4, 2), coast]);
      // raw producers in turns, so a crowded map still gets some of each; the last pass packs them a little closer
      const RAW = [
        ['mine', 3, [(x, y) => h(x, y) > 1.8 && coast(x, y), coast]],
        ['forest', 3, [(x, y) => landNearWater(s, x, y, [2, 3]), coast]],
        [
          'farm',
          3,
          [(x, y) => h(x, y) < 2.2 && landNearWater(s, x, y, [2, 3]), (x, y) => h(x, y) < 2.5 && coast(x, y), coast],
        ],
        ['fishery', 3, [(x, y) => h(x, y) < 1.5 && sea(x, y), sea, coast]],
        ['quarry', 2, [(x, y) => h(x, y) > 1.5 && coast(x, y), coast]],
      ];
      for (let k = 1; k <= 3; k++) for (const [type, n, preds] of RAW) need(type, Math.min(n, k) * A, preds, 7 - k);
      for (const [type, , preds] of RAW) need(type, A, [...preds, (x, y) => landNearWater(s, x, y)], 3); // at least one of each, wherever it fits
      // offshore rigs on open or deep water, away from land
      let rigs = 0;
      for (let tries = 0; tries < 3000 && rigs < Math.round(3 * A); tries++) {
        const x = Math.floor(N * 0.5) + Math.floor(rnd(s) * N * 0.46),
          y = 4 + Math.floor(rnd(s) * (N - 8)),
          i = idx(x, y);
        if (s.depth[i] < 3 || (allow && !allow(x, y))) continue;
        let nearLand = false;
        for (let dy = -4; dy <= 4 && !nearLand; dy++)
          for (let dx = -4; dx <= 4; dx++)
            if (inMap(x + dx, y + dy) && s.depth[idx(x + dx, y + dy)] < 0.2) {
              nearLand = true;
              break;
            }
        if (nearLand || s.inds.some(o => dist(o.x, o.y, x, y) < 15)) continue;
        addInd(s, 'oilrig', x, y);
        rigs++;
      }
    }

    // ---------------------------------------------------------------- water connectivity and paths
    // water this deep passes ships of draft d at some tide, where the tide is magnified amp times (1 on the open coast)
    function wetDepth(dp, d, amp) {
      return dp >= NEED[d] || (dp >= TIDAL_FLOOR && dp + TIDE_MAX * (amp || 1) >= NEED[d]);
    }
    // a sea stack is rock standing in the water: no ship passes it
    function wetMax(s, i, d) {
      if (s.stack && s.stack[i]) return false;
      const r = s.rapid[i];
      if (r) return r === 2 && d <= LOCK.maxDraft;
      return wetDepth(s.depth[i], d, ampAt(s, i));
    } // at spring high water
    function wetNow(s, i, d, iceOk) {
      if ((s.ice && s.ice[i] && !iceOk) || (s.stack && s.stack[i])) return false;
      const r = s.rapid[i];
      if (r) return r === 2 && d <= LOCK.maxDraft;
      return s.depth[i] + tideAt(s, i) >= NEED[d];
    }
    function tidalTile(s, i, d) {
      return !s.rapid[i] && s.depth[i] < NEED[d] && wetDepth(s.depth[i], d, ampAt(s, i));
    }
    // whether a terminal's berth takes ships of draft d at some tide
    function berthFits(s, t, d) {
      return !!t && t.berth >= 0 && wetDepth(t.berthDepth, d, ampAt(s, t.berth));
    }
    function recomputeWater(s) {
      recomputeComps(s);
      s.pathCache.clear();
    }
    function fillCost(s, d, x0, y0, x1, y1) {
      const cost = s.stepCost[d];
      for (let y = Math.max(0, y0); y <= Math.min(N - 1, y1); y++)
        for (let x = Math.max(0, x0); x <= Math.min(N - 1, x1); x++) {
          const i = idx(x, y);
          cost[i] = costClass(s, i, d, s.depth[i], ampAt(s, i));
        }
    }
    function recomputeComps(s, only) {
      for (let d = 1; d <= 3; d++) {
        if (only && d !== only) continue;
        fillCost(s, d, 0, 0, N - 1, N - 1);
        const comp = s.comp[d],
          cost = s.stepCost[d];
        comp.fill(-1);
        let id = 0;
        const q = new Int32Array(N * N);
        for (let i = 0; i < N * N; i++) {
          if (comp[i] >= 0 || cost[i] < 0) continue;
          let qh = 0,
            qt = 0;
          q[qt++] = i;
          comp[i] = id;
          while (qh < qt) {
            const c = q[qh++],
              x = c % N,
              y = (c / N) | 0;
            for (const [dx, dy] of DIRS8.slice(0, 4)) {
              const X = x + dx,
                Y = y + dy;
              if (!inMap(X, Y)) continue;
              const n = idx(X, Y);
              if (comp[n] >= 0 || cost[n] < 0) continue;
              comp[n] = id;
              q[qt++] = n;
            }
          }
          id++;
        }
      }
    }
    function heapPush(A, n, f) {
      let k = A.hn++;
      while (k > 0) {
        const p = (k - 1) >> 1;
        if (A.hf[p] <= f) break;
        A.heap[k] = A.heap[p];
        A.hf[k] = A.hf[p];
        k = p;
      }
      A.heap[k] = n;
      A.hf[k] = f;
    }
    function heapPop(A) {
      const top = A.heap[0],
        last = A.heap[--A.hn],
        lf = A.hf[A.hn];
      let k = 0;
      while (true) {
        let c = 2 * k + 1;
        if (c >= A.hn) break;
        if (c + 1 < A.hn && A.hf[c + 1] < A.hf[c]) c++;
        if (A.hf[c] >= lf) break;
        A.heap[k] = A.heap[c];
        A.hf[k] = A.hf[c];
        k = c;
      }
      A.heap[k] = last;
      A.hf[k] = lf;
      return top;
    }
    function findPath(s, from, to, d) {
      if (from < 0 || to < 0) return null;
      const key = from + '>' + to + '>' + d;
      const hit = s.pathCache.get(key);
      if (hit) {
        s.pathStats.hits++;
        return hit.p;
      }
      s.pathStats.misses++;
      const res = astar(s, from, to, d);
      if (s.pathCache.size > 6000) s.pathCache.delete(s.pathCache.keys().next().value); // drop the oldest
      s.pathCache.set(key, { from, to, d, p: res, len: res ? pathLength(res) : 0 });
      return res;
    }
    // What a step onto tile i costs a ship of draft d in the route finder (-1: it cannot go there), given the tile's
    // depth dp and tide factor amp. The cost takes only these few values, so it changes only when the depth crosses a
    // threshold, not with every centimetre of silt.
    function costClass(s, i, d, dp, amp) {
      if (s.stack && s.stack[i]) return -1;
      if (s.rapid[i]) return s.rapid[i] === 2 && d <= LOCK.maxDraft ? 3 : -1;
      if (!wetDepth(dp, d, amp)) return -1;
      return dp < NEED[d] ? (dp + TIDE_MAX * NEAP * amp < NEED[d] ? 6 : 1.5) : dp < NEED[d] + 0.4 ? 0.25 : 0;
    }
    // After water changes inside a rectangle, bring the connected waters up to date, one draft class at a time, from
    // what the components held before (a tile is in one exactly when it was passable). A class whose passable water did
    // not change is left alone. Water only added joins the waters beside it, merging them when it links two; only water
    // taken away can split a water in two, and then that class is worked out again in full.
    function updateComps(s, x0, y0, x1, y1) {
      for (let d = 1; d <= 3; d++) {
        const comp = s.comp[d],
          added = [];
        fillCost(s, d, x0, y0, x1, y1);
        const removed = [];
        for (let y = Math.max(0, y0); y <= Math.min(N - 1, y1); y++)
          for (let x = Math.max(0, x0); x <= Math.min(N - 1, x1); x++) {
            const i = idx(x, y),
              was = comp[i] >= 0,
              now = s.stepCost[d][i] >= 0;
            if (was && !now) removed.push(i);
            if (!was && now) added.push(i);
          }
        if (removed.length && !stillJoined(s, d, removed)) {
          recomputeComps(s, d);
          continue;
        }
        for (const i of added) {
          const x = i % N,
            y = (i / N) | 0,
            ids = new Set();
          for (let k = 0; k < 4; k++) {
            const X = x + DIRS8[k][0],
              Y = y + DIRS8[k][1];
            if (inMap(X, Y) && comp[idx(X, Y)] >= 0) ids.add(comp[idx(X, Y)]);
          }
          if (!ids.size) {
            let mx = -1;
            for (let j = 0; j < N * N; j++) if (comp[j] > mx) mx = comp[j];
            comp[i] = mx + 1;
            continue;
          }
          const [keep, ...rest] = ids;
          comp[i] = keep;
          if (rest.length) {
            const merge = new Set(rest);
            for (let j = 0; j < N * N; j++) if (merge.has(comp[j])) comp[j] = keep;
          }
        }
      }
    }
    // After water changes inside a rectangle. A cached path is kept only while it is exactly what a fresh search would
    // find: the route finder is deterministic, so that holds while the cost of every step for that draft is unchanged.
    // When the cost of any tile changes for a draft (a channel dug, a bank built up, silt crossing a threshold), every
    // path for that draft is searched afresh, so a game that runs on and the same game saved and loaded (which starts
    // with no cache) always choose the same courses.
    // Water taken away (removed, still labelled) can split its water in two only if the water beside it no longer joins
    // up. A search from one tile beside it, through the same water, looks for all the others; a few tiles taken from the
    // shore of the sea are got round within a few hundred tiles. Returns false (work the class out again in full) when
    // the water did split, or when the search would have to cover too much of the map to tell.
    function stillJoined(s, d, removed) {
      const comp = s.comp[d],
        cost = s.stepCost[d],
        by = new Map();
      for (const i of removed) {
        const id = comp[i];
        if (!by.has(id)) by.set(id, new Set());
      }
      const ids = removed.map(i => comp[i]);
      removed.forEach(i => {
        comp[i] = -1;
      });
      removed.forEach((i, k) => {
        const id = ids[k],
          x = i % N,
          y = (i / N) | 0;
        for (let q = 0; q < 4; q++) {
          const X = x + DIRS8[q][0],
            Y = y + DIRS8[q][1];
          if (!inMap(X, Y)) continue;
          const n = idx(X, Y);
          if (comp[n] === id && cost[n] >= 0) by.get(id).add(n);
        }
      });
      const mark = s.compMark || (s.compMark = new Int32Array(N * N));
      s.compGen = (s.compGen || 0) + 1;
      const q = [];
      for (const [id, edge] of by) {
        if (edge.size < 2) continue;
        const gen = ++s.compGen,
          want = new Set(edge),
          start = want.values().next().value;
        want.delete(start);
        q.length = 0;
        q.push(start);
        mark[start] = gen;
        for (let h = 0; h < q.length && want.size; h++) {
          if (q.length > 4000) return false;
          const c = q[h],
            x = c % N,
            y = (c / N) | 0;
          for (let k = 0; k < 4; k++) {
            const X = x + DIRS8[k][0],
              Y = y + DIRS8[k][1];
            if (!inMap(X, Y)) continue;
            const n = idx(X, Y);
            if (mark[n] === gen || comp[n] !== id || cost[n] < 0) continue;
            mark[n] = gen;
            want.delete(n);
            q.push(n);
          }
        }
        if (want.size) return false;
      }
      return true;
    }
    function waterChanged(s, x0, y0, x1, y1, before) {
      const crossed = [false, false, false, false];
      for (let y = Math.max(0, y0); y <= Math.min(N - 1, y1); y++)
        for (let x = Math.max(0, x0); x <= Math.min(N - 1, x1); x++) {
          const i = idx(x, y),
            a = before.get(i),
            b = s.depth[i];
          if (a == null) continue;
          const amp = ampAt(s, i);
          for (let d = 1; d <= 3; d++)
            if (!crossed[d] && costClass(s, i, d, a, amp) !== costClass(s, i, d, b, amp)) crossed[d] = true;
        }
      updateComps(s, x0, y0, x1, y1);
      for (const [key, e] of s.pathCache) {
        if (!crossed[e.d]) {
          s.pathStats.kept++;
          continue;
        }
        s.pathCache.delete(key);
        s.pathStats.dropped++;
      }
      s.crossed = s.crossed || [false, false, false, false];
      for (let d = 1; d <= 3; d++) if (crossed[d]) s.crossed[d] = true;
      // a detour or a new shortcut changes how long each affected route is (the Routes panel, and how cargo is shared
      // between competing services, both use it); legs the change did not touch come straight from the path cache
      if (s.batchWater) return; // a batch of changes (a winter's erosion, a month's silt) measures the routes once, at the end
      remeasure(s, r => crossed[SHIPS[r.shipType].draft]);
      s.crossed = null;
    }
    function remeasure(s, which) {
      for (const r of [...s.routes, ...(s.rivals || []).flatMap(rv => rv.routes)])
        if (!which || which(r)) {
          const n = routeLen(s, r);
          if (n != null) r.len = n;
        }
    }
    // a route's length round all its stops, or null when a leg has no channel for its ship
    // a route's profit over its last 12 completed months (fewer for a younger route): "a profitable year" means this.
    // (yearProfit is a smoothed pace for the Routes panel, where a month 13 months ago still counts a little.)
    function pushMonth(r, p) {
      (r.hist || (r.hist = [])).push(Math.round(p));
      if (r.hist.length > 12) r.hist.splice(0, r.hist.length - 12);
    }
    function trailingYear(r) {
      return r.hist && r.hist.length ? r.hist.reduce((a, v) => a + v, 0) : r.yearProfit || 0;
    }
    function routeLen(s, r) {
      const d = SHIPS[r.shipType].draft;
      let len = 0;
      for (let k = 0; k < r.stops.length; k++) {
        const a = termById(s, r.stops[k]),
          b = termById(s, r.stops[(k + 1) % r.stops.length]);
        if (!a || !b) return null;
        const p = findPath(s, a.berth, b.berth, d);
        if (!p) return null;
        len += pathLength(p);
      }
      return len;
    }
    function depthsIn(s, x0, y0, x1, y1) {
      const m = new Map();
      for (let y = Math.max(0, y0); y <= Math.min(N - 1, y1); y++)
        for (let x = Math.max(0, x0); x <= Math.min(N - 1, x1); x++) m.set(idx(x, y), s.depth[idx(x, y)]);
      return m;
    }
    function astar(s, from, to, d) {
      const cost = s.stepCost[d];
      if (cost[from] < 0 || cost[to] < 0) return null;
      if (s.comp[d][from] !== s.comp[d][to]) return null;
      if (from === to) return Int32Array.of(from);
      const A = s.astar;
      A.gen++;
      A.hn = 0;
      const gen = A.gen,
        tx = to % N,
        ty = (to / N) | 0;
      const H = c => {
        const ax = Math.abs((c % N) - tx),
          ay = Math.abs(((c / N) | 0) - ty);
        return Math.max(ax, ay) + 0.414 * Math.min(ax, ay);
      };
      A.g[from] = 0;
      A.stamp[from] = gen;
      A.from[from] = -1;
      heapPush(A, from, H(from));
      while (A.hn) {
        const c = heapPop(A);
        if (c === to) break;
        if (A.closed[c] === gen) continue;
        A.closed[c] = gen;
        const x = c % N,
          y = (c / N) | 0,
          gc = A.g[c];
        for (let k = 0; k < 8; k++) {
          const dx = DIRS8[k][0],
            dy = DIRS8[k][1],
            X = x + dx,
            Y = y + dy;
          if (!inMap(X, Y)) continue;
          const n = idx(X, Y);
          if (A.closed[n] === gen) continue;
          // keep a little off the shore where the water allows it; tidal water and locks cost time, so avoid them when there is a fair way round
          // water that only spring tides float a ship over costs most: it can mean a week at anchor (costClass, which the path cache also uses)
          const cc = cost[n];
          if (cc < 0) continue;
          if (dx && dy && (cost[idx(x + dx, y)] < 0 || cost[idx(x, y + dy)] < 0)) continue;
          const g = gc + (dx && dy ? 1.414 : 1) + cc;
          if (A.stamp[n] !== gen || g < A.g[n]) {
            A.stamp[n] = gen;
            A.g[n] = g;
            A.from[n] = c;
            if (A.hn < A.heap.length) heapPush(A, n, g + H(n));
          }
        }
      }
      if (A.stamp[to] !== gen) return null;
      const path = [];
      for (let c = to; c !== -1; c = A.from[c]) path.push(c);
      path.reverse();
      return Int32Array.from(path);
    }
    function pathLength(p) {
      let L = 0;
      for (let k = 1; k < p.length; k++) {
        const a = p[k - 1],
          b = p[k];
        L += a % N !== b % N && ((a / N) | 0) !== ((b / N) | 0) ? 1.414 : 1;
      }
      return L;
    }

    // ---------------------------------------------------------------- unlocks
    function unlockedAt(s, at) {
      return !!s.sandbox || s.delivered >= (at || 0);
    }

    // ---------------------------------------------------------------- terminals and catchment
    // a terminal's pier reaches one or two tiles out; the berth is the deepest water it reaches
    function berthFor(s, x, y) {
      let best = -1,
        bd = 0.6;
      for (const [dx, dy] of DIRS8.slice(0, 4)) {
        for (let k = 1; k <= 2; k++) {
          const X = x + dx * k,
            Y = y + dy * k;
          if (!inMap(X, Y)) break;
          const i = idx(X, Y);
          if (s.depth[i] <= 0.2 || s.occ[i] || (s.rapid && s.rapid[i]) || (s.stack && s.stack[i])) break;
          if (s.depth[i] > bd + (k === 2 ? 0.3 : 0)) {
            bd = s.depth[i];
            best = i;
          }
        }
      }
      return best;
    }
    // a list of [x, y] tiles, as the tools pass them; anything else is refused before it is used
    // a list of tiles for dredging or building up: whole coordinates on the map (one off it would wrap round to another
    // tile), and each tile counted once however often it is listed, so it is neither charged nor dug twice
    const tileList = t =>
      Array.isArray(t) && t.every(p => Array.isArray(p) && intLike(p[0]) && intLike(p[1]) && inMap(p[0], p[1]));
    const uniqueTiles = t => {
      const seen = new Set();
      return t.filter(([x, y]) => {
        const i = idx(x, y);
        if (seen.has(i)) return false;
        seen.add(i);
        return true;
      });
    };
    function placeCheck(s, type, x, y) {
      if (!hasOwn(BUILD, type)) return 'No such building';
      if (!intLike(x) || !intLike(y) || !inMap(x, y)) return 'Off the map';
      if (!owns(s, x, y))
        return 'That land is not yours yet: buy the ' + regionName(s, regionAt(x, y)) + ' in the Land panel';
      const i = idx(x, y),
        B = BUILD[type];
      if (s.depth[i] > -0.2) return 'Build on the shore, not in the water';
      if (s.occ[i]) return 'That tile is taken';
      if (s.terms.some(t => t.x === x && t.y === y) || defenceAt(s, x, y)) return 'That tile is taken';
      if (berthFor(s, x, y) < 0) return 'Needs open water right beside it (at least 0.6 deep)';
      if (B.cost > s.money) return 'Not enough money';
      return null;
    }
    function termName(s, type, x, y) {
      // a cargo terminal takes the name of the industry it serves, if one is in reach ("Skerry Head Docks" by the
      // Skerry Head cannery), so routes read the same as the industries; otherwise the nearest town's
      let base = nearestTownName(s, x, y);
      if (type === 'cargoterm') {
        const r = BUILD.cargoterm.radius,
          near = s.inds
            .filter(o => !IND[o.type].offshore && Math.max(Math.abs(o.x - x), Math.abs(o.y - y)) <= r)
            .sort((a, b) => dist(a.x, a.y, x, y) - dist(b.x, b.y, x, y))[0];
        const tail = near && ' ' + IND[near.type].name.toLowerCase();
        if (near && near.name.endsWith(tail)) base = near.name.slice(0, -tail.length);
      }
      const suffix = type === 'paxterm' ? 'Pier' : type === 'cargoterm' ? 'Docks' : 'Shipyard';
      let name = base + ' ' + suffix,
        n = 2;
      while (s.terms.some(t => t.name === name)) name = base + ' ' + suffix + ' ' + n++;
      return name;
    }
    function build(s, type, x, y) {
      const err = placeCheck(s, type, x, y);
      if (err) return fail(err);
      const B = BUILD[type],
        i = idx(x, y),
        berth = berthFor(s, x, y);
      s.money -= B.cost;
      s.month0.building += B.cost;
      const t = {
        id: s.nextId++,
        type,
        x,
        y,
        berth,
        berthDepth: s.depth[berth],
        berths: 1,
        deep: false,
        waiting: {},
        name: termName(s, type, x, y),
        docked: [],
        queue: [],
        moved: {},
        built: s.month,
      };
      if (type === 'cargoterm') t.limit = QUAY_START;
      s.terms.push(t);
      s.catchCache.clear();
      s.trees[i] = 0;
      s.dirty.tiles.add(i);
      s.dirty.objects = true;
      return { ok: true, cost: B.cost, term: t };
    }
    function addBerth(s, tid) {
      const t = termById(s, tid);
      if (!t || t.builtin || t.owner || t.type === 'depot') return fail('Pick a terminal');
      if (t.berths >= maxBerths(s)) {
        const nx = BERTH_STEPS.find(([at]) => !unlockedAt(s, at));
        return fail(
          `${maxBerths(s)} berths is the most a terminal can take` +
            (nx ? ` until ${nx[0].toLocaleString('en-US')} units delivered` : ''),
        );
      }
      if (BERTH_COST > s.money) return fail('Not enough money');
      s.money -= BERTH_COST;
      s.month0.building += BERTH_COST;
      t.berths++;
      s.dirty.objects = true;
      for (const r of s.routes) if (r.stops.includes(tid)) r.touched = s.month;
      return { ok: true, cost: BERTH_COST };
    }
    const DEEP_DIG_MAX = 14; // the deepest a berth's corners are dug to make up for corners kept under buildings
    // dry land with a town, an industry (not an oil rig), a terminal or a shipyard on it
    function occupiedLand(s, x, y) {
      const i = idx(x, y);
      if (s.depth[i] > 0.2) return null;
      const id = s.occ[i];
      if (id) {
        const o = s.towns.find(q => q.id === id) || s.inds.find(q => q.id === id);
        if (o && !(o.type && IND[o.type] && IND[o.type].offshore)) return o;
      }
      return s.terms.find(q => q.x === x && q.y === y) || null;
    }
    function deepBerth(s, tid) {
      const t = termById(s, tid);
      if (!t || t.builtin || t.owner) return fail('Pick a terminal');
      if (!unlockedAt(s, DEEP_BERTH_UNLOCK))
        return fail('Deep-water berths unlock after ' + DEEP_BERTH_UNLOCK.toLocaleString('en-US') + ' units delivered');
      if (t.deep) return fail('Already deep');
      if (DEEP_BERTH_COST > s.money) return fail('Not enough money');
      const x = t.berth % N,
        y = (t.berth / N) | 0;
      // a corner shared with a town, an industry, a terminal or a shipyard on dry land stays where it is, so the upgrade
      // never floods them; the other corners go deeper to make up the difference, and if that cannot reach deep water
      // the upgrade is refused before anything is charged
      const held = (cx, cy) =>
        [
          [cx - 1, cy - 1],
          [cx, cy - 1],
          [cx - 1, cy],
          [cx, cy],
        ].some(([X, Y]) => inMap(X, Y) && occupiedLand(s, X, Y));
      const cs = [
          [x, y],
          [x + 1, y],
          [x, y + 1],
          [x + 1, y + 1],
        ],
        keep = cs.filter(([cx, cy]) => held(cx, cy)),
        free = cs.length - keep.length;
      const keptSum = keep.reduce((a, [cx, cy]) => a + s.hc[cy * NC + cx], 0);
      const want = 5.6,
        dig = free ? Math.max(want, (want * 4 + keptSum) / free) : Infinity;
      if (dig > DEEP_DIG_MAX) {
        const who = cs
          .flatMap(([cx, cy]) => [
            [cx - 1, cy - 1],
            [cx, cy - 1],
            [cx - 1, cy],
            [cx, cy],
          ])
          .map(([X, Y]) => inMap(X, Y) && occupiedLand(s, X, Y))
          .find(Boolean);
        return fail(`Deepening this berth would flood ${who ? who.name : 'the buildings beside it'}`);
      }
      s.money -= DEEP_BERTH_COST;
      s.month0.building += DEEP_BERTH_COST;
      t.deep = true;
      const before = depthsIn(s, x - 1, y - 1, x + 1, y + 1);
      for (const [cx, cy] of cs) if (!held(cx, cy)) setCornerMax(s, cx, cy, -dig);
      for (const [cx, cy] of cs) s.hc0.delete(cy * NC + cx); // a deep-water berth's upkeep keeps it dredged: it does not silt
      refreshDepth(s, x - 1, y - 1, x + 1, y + 1);
      t.berthDepth = s.depth[t.berth];
      waterChanged(s, x - 1, y - 1, x + 1, y + 1, before);
      s.dirty.objects = true;
      return { ok: true, cost: DEEP_BERTH_COST };
    }
    function refreshDepth(s, x0, y0, x1, y1) {
      for (let y = Math.max(0, y0); y <= Math.min(N - 1, y1); y++)
        for (let x = Math.max(0, x0); x <= Math.min(N - 1, x1); x++) {
          const i = idx(x, y);
          s.depth[i] = tileDepthFromCorners(s, x, y);
          if (s.depth[i] > 0.2 && !s.kind[i]) s.kind[i] = 1;
          s.dirty.tiles.add(i);
          // a reef dug through or built over is no longer reef; ice follows the new depth at once, not at the month's end
          if (s.reef && s.reef[i] && (s.depth[i] <= 0.2 || s.depth[i] >= TIDAL_FLOOR)) {
            s.reef[i] = 0;
            s.dirty.ice = true;
          }
          if (s.stack && s.stack[i] && s.depth[i] <= 0.2) s.stack[i] = 0;
          if (s.ice) {
            if (s.iceOpen && !iceTile(s, i)) s.iceOpen.delete(i);
            const v = iceSeason(s) && iceTile(s, i) && !(s.iceOpen && s.iceOpen.has(i)) ? 1 : 0;
            if (s.ice[i] !== v) {
              s.ice[i] = v;
              s.dirty.ice = true;
            }
          }
        }
      for (const t of s.terms) if (!t.builtin && t.berth >= 0) t.berthDepth = s.depth[t.berth];
    }
    // A town or industry on a tile next to x, y: dredging there would lower the corners it shares with that tile and
    // sink it, so such water is left alone. Oil rigs stand in the sea and do not count.
    function buildingBeside(s, x, y) {
      for (const [dx, dy] of DIRS8) {
        const X = x + dx,
          Y = y + dy;
        if (!inMap(X, Y)) continue;
        const id = s.occ[idx(X, Y)];
        if (!id) continue;
        const o = s.towns.find(t => t.id === id) || s.inds.find(q => q.id === id);
        if (o && !(o.type && IND[o.type].offshore)) return o;
      }
      return null;
    }
    function dredgePlan(s, tiles, level) {
      if (!hasOwn(DREDGE, level) || !tileList(tiles))
        return { cost: 0, n: 0, ok: [], near: null, why: 'Pick water to dredge, to open or deep water' };
      tiles = uniqueTiles(tiles);
      const D = DREDGE[level];
      let cost = 0,
        n = 0,
        near = null;
      const ok = [];
      for (const [x, y] of tiles) {
        // water, or a channel dug before that silt has since filled to the surface (dredging it again costs half, as the
        // silt warnings promise; untouched land stays land)
        const i = idx(x, y);
        let v =
          (s.depth[i] > 0.2 || s.dredged[i] > 0) &&
          s.depth[i] < D.depth - 0.05 &&
          !s.occ[i] &&
          !(s.stack && s.stack[i]) &&
          owns(s, x, y);
        if (v) {
          const b = buildingBeside(s, x, y);
          if (b) {
            v = false;
            near = near || b;
          }
        }
        // water dredged before and silted up again costs half
        ok.push(v);
        if (v) {
          cost += s.dredged[i] >= level ? D.cost / 2 : D.cost;
          n++;
        }
      }
      return { near, ok, cost, n };
    }
    function dredge(s, tiles, level) {
      if (!hasOwn(DREDGE, level)) return fail('No such dredging depth');
      if (!tileList(tiles)) return fail('Pick water to dredge');
      tiles = uniqueTiles(tiles);
      const D = DREDGE[level];
      if (!unlockedAt(s, D.unlock))
        return fail('Deep dredging unlocks after ' + D.unlock.toLocaleString('en-US') + ' units delivered');
      const plan = dredgePlan(s, tiles, level);
      if (!plan.n)
        return fail(
          plan.near
            ? 'Dredging there would sink ' + plan.near.name + ': water right beside a town or industry is left alone'
            : 'Nothing to dredge: pick water shallower than ' + (level === 2 ? 'open water' : 'deep water'),
        );
      if (plan.cost > s.money) return fail('Not enough money');
      s.money -= plan.cost;
      s.month0.building += plan.cost;
      let x0 = N,
        y0 = N,
        x1 = 0,
        y1 = 0;
      tiles.forEach(([x, y], k) => {
        if (plan.ok[k]) {
          x0 = Math.min(x0, x);
          y0 = Math.min(y0, y);
          x1 = Math.max(x1, x);
          y1 = Math.max(y1, y);
        }
      });
      const before = depthsIn(s, x0 - 1, y0 - 1, x1 + 1, y1 + 1);
      tiles.forEach(([x, y], k) => {
        if (!plan.ok[k]) return;
        for (const [cx, cy] of [
          [x, y],
          [x + 1, y],
          [x, y + 1],
          [x + 1, y + 1],
        ]) {
          const c = cy * NC + cx;
          if (s.hc[c] > -D.depth && !s.hc0.has(c)) s.hc0.set(c, s.hc[c]);
        }
        carveTile(s, x, y, D.depth, 0);
        s.dredged[idx(x, y)] = level;
        s.reef[idx(x, y)] = 0;
        x0 = Math.min(x0, x);
        y0 = Math.min(y0, y);
        x1 = Math.max(x1, x);
        y1 = Math.max(y1, y);
      });
      refreshDepth(s, x0 - 1, y0 - 1, x1 + 1, y1 + 1);
      // dredging lowers the banks too; trees on a bank that now sits at the waterline are cleared with the spoil
      for (let y = y0 - 1; y <= y1 + 1; y++)
        for (let x = x0 - 1; x <= x1 + 1; x++)
          if (inMap(x, y) && s.trees[idx(x, y)] && tileDepthFromCorners(s, x, y) > -0.4) s.trees[idx(x, y)] = 0;
      waterChanged(s, x0 - 1, y0 - 1, x1 + 1, y1 + 1, before);
      s.dirty.objects = true;
      didStep(s, 'dredge');
      return { ok: true, cost: plan.cost };
    }
    // ---------------------------------------------------------------- building up land
    function fillPlan(s, tiles) {
      if (!tileList(tiles)) return { cost: 0, n: 0, why: 'Pick water or low ground to build up', ok: [] };
      tiles = uniqueTiles(tiles);
      let cost = 0,
        n = 0,
        why = '';
      const ok = [];
      const berths = new Set(s.terms.map(t => t.berth)),
        lockAt = new Set((s.locks || []).map(l => l.i));
      const ships = [...s.ships.filter(x => !x.charter), ...s.rivalShips, ...(s.guards || []), ...(s.pirates || [])];
      for (const [x, y] of tiles) {
        const i = idx(x, y),
          d = tileDepthFromCorners(s, x, y);
        let v = d > -FILL.height + 0.05,
          r = '';
        if (v && !owns(s, x, y)) {
          v = false;
          r = 'That land is not yours yet';
        } else if (v && (s.rapid[i] || lockAt.has(i))) {
          v = false;
          r = 'Rapids and locks cannot be filled';
        } else if (v && berths.has(i)) {
          v = false;
          r = "That is a terminal's berth";
        } else if (v && s.occ[i] && s.inds.some(o => o.id === s.occ[i] && IND[o.type].offshore)) {
          v = false;
          r = 'An oil rig stands there';
        } else if (v && ships.some(sh => Math.abs(sh.x - x - 0.5) < 1.2 && Math.abs(sh.y - y - 0.5) < 1.2)) {
          v = false;
          r = 'A ship is in the way';
        }
        ok.push(v);
        if (!v && r) why = why || r;
        if (v) {
          cost += Math.round(FILL.cost + FILL.perDepth * Math.max(0, d));
          n++;
        }
      }
      return { ok, n, cost, why };
    }
    // Raises the chosen tiles to dry land. Raising a tile also lifts the corners it shares with its neighbours, so
    // the change is undone if it would cut any route (yours or a rival's) or leave a berth shallower than before.
    // Ships whose path crossed the new land find a new one at once.
    // a new course from where the ship is to the stop it is bound for; with none, it is lost and tries again every few days
    // Silt and drifting sand can raise the bed under a ship, or leave it in a pocket of water cut off from the rest, while
    // its route stays open another way. A tug then brings it to the nearest water its route uses, rather than it lying
    // there for ever. A ship whose route is itself cut waits until the route is opened again.
    const FLOAT_OFF = 4;
    function wayOn(s, sh, t) {
      const r = routeOf(s, sh),
        d = SHIPS[sh.type].draft,
        from = tileOf(sh),
        p = findPath(s, from, t.berth, d);
      if (p || !r) return p;
      const c = s.comp[d][t.berth];
      if (c < 0 || s.comp[d][from] === c) return null;
      for (const id of r.stops) {
        const u = termById(s, id);
        if (!u || s.comp[d][u.berth] !== c) return null;
      }
      const near = waterNear(s, sh.x, sh.y, d, FLOAT_OFF, c),
        w = near < 0 ? waterNear(s, sh.x, sh.y, d, N, c) : near,
        q = w < 0 ? null : findPath(s, w, t.berth, d);
      if (q && !sh.owner)
        ev(
          s,
          'info',
          `The sea bed had cut ${sh.name} off from its route: a tug has brought it back to open water.`,
          (w % N) + 0.5,
          ((w / N) | 0) + 0.5,
        );
      return q;
    }
    // the same for a coast guard or pirate boat, which has no route: back onto the nearest water it can sail
    function floatOff(s, b, d) {
      if (s.comp[d][tileOf(b)] >= 0) return;
      const w = waterNear(s, b.x, b.y, d, FLOAT_OFF);
      if (w < 0) return;
      b.x = (w % N) + 0.5;
      b.y = ((w / N) | 0) + 0.5;
    }
    function replanShip(s, sh) {
      const r = routeOf(s, sh),
        t = r && termById(s, r.stops[sh.si]);
      const p = t ? wayOn(s, sh, t) : null;
      if (p) {
        sh.path = p;
        sh.pi = 0;
        sh.t = 0;
        sh.hold = null;
      } else {
        sh.path = null;
        sh.state = 'lost';
        sh.hold = null;
      }
    }
    function fill(s, tiles, opts) {
      if (!tileList(tiles)) return fail('Pick water or low ground to build up');
      tiles = uniqueTiles(tiles);
      const free = !!(opts && opts.free); // a breakwater pays for its own rock
      const plan = fillPlan(s, tiles);
      if (!plan.n) return fail(plan.why || 'Nothing to build up: pick water or low ground');
      if (!free && plan.cost > s.money)
        return fail('Not enough money: that costs $' + plan.cost.toLocaleString('en-US'));
      let x0 = N,
        y0 = N,
        x1 = 0,
        y1 = 0;
      tiles.forEach(([x, y], k) => {
        if (plan.ok[k]) {
          x0 = Math.min(x0, x);
          y0 = Math.min(y0, y);
          x1 = Math.max(x1, x);
          y1 = Math.max(y1, y);
        }
      });
      const X0 = Math.max(0, x0 - 1),
        Y0 = Math.max(0, y0 - 1),
        X1 = Math.min(N - 1, x1 + 1),
        Y1 = Math.min(N - 1, y1 + 1);
      // keep what is needed to undo it
      const corners = new Map(),
        tilesBefore = new Map(),
        berthBefore = new Map(s.terms.map(t => [t.id, t.berthDepth]));
      for (let y = y0; y <= y1 + 1; y++) for (let x = x0; x <= x1 + 1; x++) corners.set(y * NC + x, s.hc[y * NC + x]);
      for (let y = Y0; y <= Y1; y++)
        for (let x = X0; x <= X1; x++) {
          const i = idx(x, y);
          tilesBefore.set(i, [
            s.depth[i],
            s.kind[i],
            s.dredged[i],
            s.reef[i],
            s.ice ? s.ice[i] : 0,
            s.iceOpen ? s.iceOpen.get(i) : undefined,
          ]);
        }
      const classBefore = new Map(s.terms.map(t => [t.id, depthClass(s.depth[t.berth])]));
      const before = depthsIn(s, X0, Y0, X1, Y1);
      tiles.forEach(([x, y], k) => {
        if (!plan.ok[k]) return;
        for (const [cx, cy] of [
          [x, y],
          [x + 1, y],
          [x, y + 1],
          [x + 1, y + 1],
        ]) {
          const c = cy * NC + cx;
          if (s.hc[c] < FILL.height) {
            s.hc[c] = FILL.height;
            s.dirty.corners.add(c);
          }
        }
      });
      refreshDepth(s, X0, Y0, X1, Y1);
      for (let y = Y0; y <= Y1; y++)
        for (let x = X0; x <= X1; x++) {
          const i = idx(x, y);
          if (s.depth[i] <= 0.2) {
            s.kind[i] = 0;
            s.dredged[i] = 0;
          }
        }
      waterChanged(s, X0, Y0, X1, Y1, before);
      // what would it break?
      let broke = '';
      for (const t of s.terms) {
        if (t.berth < 0 || !before.has(t.berth)) continue;
        if (depthClass(s.depth[t.berth]) < classBefore.get(t.id)) {
          broke = 'That would make the berth at ' + t.name + ' too shallow';
          break;
        }
      }
      if (!broke) {
        const all = [...s.routes, ...s.rivals.flatMap(rv => rv.routes)];
        for (const r of all) {
          const d = SHIPS[r.shipType].draft,
            st = r.stops.map(id => termById(s, id)).filter(Boolean);
          for (let k = 0; k < st.length && !broke; k++) {
            const a = st[k],
              b = st[(k + 1) % st.length];
            if (a !== b && !findPath(s, a.berth, b.berth, d))
              broke =
                'That would cut off the ' +
                r.name +
                ' route' +
                (r.owner ? ' of ' + s.rivals.find(v => v.id === r.owner).name : '');
          }
          if (broke) break;
        }
      }
      if (broke) {
        // put everything back as it was
        const mid = depthsIn(s, X0, Y0, X1, Y1);
        for (const [c, h] of corners) {
          s.hc[c] = h;
          s.dirty.corners.add(c);
        }
        for (const [i, [d, k, dr, rf, ic, open]] of tilesBefore) {
          s.depth[i] = d;
          s.kind[i] = k;
          s.dredged[i] = dr;
          s.dirty.tiles.add(i);
          s.reef[i] = rf;
          if (s.ice) s.ice[i] = ic; // the reef and ice the tentative fill cleared come back too
          if (s.iceOpen) {
            if (open != null) s.iceOpen.set(i, open);
            else s.iceOpen.delete(i);
          }
        }
        s.dirty.ice = true;
        for (const t of s.terms) if (berthBefore.has(t.id)) t.berthDepth = berthBefore.get(t.id);
        waterChanged(s, X0, Y0, X1, Y1, mid);
        return fail(broke);
      }
      if (!free) {
        s.money -= plan.cost;
        s.month0.building += plan.cost;
      }
      for (const [c] of corners) if (s.hc0.has(c) && s.hc[c] >= s.hc0.get(c)) s.hc0.delete(c);
      const filled = new Set();
      for (let y = Y0; y <= Y1; y++)
        for (let x = X0; x <= X1; x++) {
          const i = idx(x, y);
          if (before.get(i) > 0.2 && s.depth[i] <= 0.2) filled.add(i);
        }
      // every course through the changed ground is planned again: a neighbouring tile left too shallow for a ship's draft,
      // or a diagonal step past new land, breaks a course as surely as land on it
      const inRect = i => {
        const x = i % N,
          y = (i / N) | 0;
        return x >= X0 - 1 && x <= X1 + 1 && y >= Y0 - 1 && y <= Y1 + 1;
      };
      for (const sh of [...s.ships, ...s.rivalShips])
        if (sh.path && sh.state === 'sail' && sh.path.slice(sh.pi || 0).some(inRect)) replanShip(s, sh);
      for (const g of s.guards || [])
        if (g.path && g.path.slice(g.pi || 0).some(inRect)) {
          if (g.area != null && filled.has(g.area)) g.area = tileOf(g);
          nextLeg(s, g);
        }
      for (const t of s.towns)
        if (t.harbour != null && filled.has(t.harbour)) t.harbour = harbourOf(s, t) >= 0 ? harbourOf(s, t) : null; // a new anchorage by the town
      for (const p of s.pirates || [])
        if (p.path && p.path.some(i => filled.has(i))) {
          p.path = null;
          p.pi = 0;
          p.t = 0;
          if (p.state === 'chase') {
            p.state = 'prowl';
            p.target = null;
          }
          if (p.state === 'home') {
            const t = townById(s, p.town),
              h = t && t.harbour;
            if (h == null || !repath(s, p, h, PIRATE.draft)) p.state = 'prowl';
          }
        }
      s.catchCache.clear();
      s.dirty.objects = true;
      return { ok: true, cost: plan.cost, n: plan.n };
    }
    // why a terminal or shipyard cannot be demolished, or '' if it can: the preview, the tap to confirm and the action all ask this
    function demolishCheck(s, tid) {
      const t = termById(s, tid);
      if (!t || t.builtin || t.owner) return 'Only your own terminals and shipyards can be demolished';
      if (s.routes.some(r => r.stops.includes(t.id))) return 'Remove it from its routes first';
      if (t.type === 'depot' && s.ships.some(sh => sh.depot === t.id && sh.state === 'new'))
        return 'Ships are waiting at this shipyard';
      return '';
    }
    function demolish(s, tid) {
      const why = demolishCheck(s, tid);
      if (why) return fail(why);
      const t = termById(s, tid);
      for (const rv of s.rivals)
        for (const r of [...rv.routes])
          if (r.stops.includes(t.id)) {
            rv.routes.splice(rv.routes.indexOf(r), 1);
            removeRivalShips(s, sh => sh.route === r.id);
            ev(s, 'info', `${rv.name} lost its ${r.name} service when ${t.name} was demolished.`);
          }
      s.terms.splice(s.terms.indexOf(t), 1);
      dropPost(s, t.id);
      s.catchCache.clear();
      s.dirty.tiles.add(idx(t.x, t.y));
      s.dirty.objects = true;
      const refund = Math.round(BUILD[t.type].cost * 0.25);
      writeOff(s, t, termSpent(t), refund);
      s.money += refund;
      s.month0.refunds = (s.month0.refunds || 0) + refund; // shown in Finance
      return { ok: true, cost: -refund };
    }
    function termById(s, id) {
      return s.terms.find(t => t.id === id) || null;
    }
    // takes rival ships off the water, and off every berth, berth queue and lock queue they were in
    function removeRivalShips(s, which) {
      const gone = new Set(s.rivalShips.filter(which).map(sh => sh.id));
      if (!gone.size) return;
      s.rivalShips = s.rivalShips.filter(sh => !gone.has(sh.id));
      for (const t of s.terms) {
        t.docked = t.docked.filter(i => !gone.has(i));
        t.queue = t.queue.filter(i => !gone.has(i));
      }
      for (const lk of s.locks || []) lk.queue = lk.queue.filter(i => !gone.has(i));
    }
    function townRadius(t) {
      return 1 + Math.floor(Math.sqrt(t.pop) / 14);
    }
    function catchment(s, t) {
      if (t.id == null) return catchmentRaw(s, t); // a terminal not built yet, such as the build preview's: never cached
      const hit = s.catchCache.get(t.id);
      if (hit) return hit;
      const c = catchmentRaw(s, t);
      s.catchCache.set(t.id, c);
      return c;
    }
    function catchmentRaw(s, t) {
      if (t.builtin) return { towns: [], inds: [s.inds.find(o => o.id === t.ind)].filter(Boolean) };
      if (t.type === 'depot') return { towns: [], inds: [] };
      const r = BUILD[t.type].radius;
      const towns = s.towns.filter(o => Math.max(Math.abs(o.x - t.x), Math.abs(o.y - t.y)) <= r + townRadius(o));
      const inds =
        t.type === 'cargoterm'
          ? s.inds.filter(o => !IND[o.type].offshore && Math.max(Math.abs(o.x - t.x), Math.abs(o.y - t.y)) <= r)
          : [];
      return { towns, inds };
    }
    // what a terminal accepts and supplies
    function accepts(s, t, cargo) {
      const c = catchment(s, t);
      if (cargo === 'pax') return t.type === 'paxterm' && c.towns.length > 0;
      if (t.type !== 'cargoterm') return false;
      if (TOWN_CARGO.includes(cargo) && c.towns.length) return true;
      return c.inds.some(o => (IND[o.type].accepts || []).includes(cargo));
    }
    function supplies(s, t, cargo) {
      const c = catchment(s, t);
      if (cargo === 'pax') return t.type === 'paxterm' && c.towns.length > 0;
      if (t.type !== 'cargoterm') return false;
      return c.inds.some(o => IND[o.type].makes === cargo);
    }

    // ---------------------------------------------------------------- routes and ships
    function routeById(s, id) {
      return s.routes.find(r => r.id === id) || null;
    }
    function shipById(s, id) {
      return s.ships.find(r => r.id === id) || null;
    }
    function routePlan(s, stops, shipType) {
      const S = hasOwn(SHIPS, shipType) ? SHIPS[shipType] : null;
      if (!S) return { err: 'No such ship type' };
      if (!Array.isArray(stops) || stops.some(id => !termById(s, id)))
        return { err: 'A route needs terminals that exist' };
      if (!soldHere(s, S))
        return {
          err: `${manyOf(S)} are sold only on the ${S.coasts.map(c => COASTS[c].name.toLowerCase()).join(' or ')} coast`,
        };
      if (stops.length < 2 || new Set(stops).size < 2) return { err: 'A route needs at least two different terminals' };
      if (stops.some((id, k) => id === stops[(k + 1) % stops.length]))
        return { err: 'A route cannot call at the same terminal twice in a row' };
      const terms = stops.map(id => termById(s, id));
      if (terms.some(t => t.type === 'depot')) return { err: 'Routes stop at terminals, not shipyards' };
      const theirs = terms.find(t => t.owner);
      if (theirs) return { err: theirs.name + ' belongs to a rival line' };
      const away = terms.find(t => !owns(s, t.x, t.y));
      if (away)
        return {
          err: away.name + ' is in the ' + regionName(s, regionAt(away.x, away.y)) + ', which is not yours yet',
        };
      const sc = s.scenario && SCENARIOS[s.scenario.id];
      if (sc && sc.only && S.kind !== sc.only) return { err: 'This scenario is passengers only' };
      for (const t of terms) {
        if (S.kind === 'pax' && t.type !== 'paxterm') return { err: S.name + ' calls at passenger terminals only' };
        if (S.kind === 'cargo' && t.type !== 'cargoterm') return { err: S.name + ' calls at cargo terminals only' };
        if (!berthFits(s, t, S.draft))
          return {
            err:
              t.name +
              ' is too shallow for a ' +
              S.name.toLowerCase() +
              ', even at high tide' +
              (S.draft === 3 ? ' (add a deep-water berth)' : ''),
          };
      }
      let len = 0;
      for (let k = 0; k < terms.length; k++) {
        const a = terms[k],
          b = terms[(k + 1) % terms.length];
        const p = findPath(s, a.berth, b.berth, S.draft);
        if (!p)
          return {
            err:
              `No ${DEPTH_CLASS[S.draft].toLowerCase()} channel from ${a.name} to ${b.name}` +
              (S.draft > 1 ? '; dredge a channel or use a smaller ship' : ''),
          };
        len += pathLength(p);
      }
      return { len };
    }
    function shortName(t) {
      return t.builtin ? t.name : t.name.replace(/ (Pier|Docks|Shipyard)( \d+)?$/, '');
    }
    const routeName = (s, stops) => shortName(termById(s, stops[0])) + ' – ' + shortName(termById(s, stops[1]));
    function createRoute(s, stops, shipType) {
      const plan = routePlan(s, stops, shipType);
      if (plan.err) return fail(plan.err);
      const used = new Set(s.routes.map(r => r.color));
      const r = {
        id: s.nextId++,
        stops: stops.slice(),
        shipType,
        color: ROUTE_COLORS.find(c => !used.has(c)) || ROUTE_COLORS[s.routes.length % ROUTE_COLORS.length],
        name: routeName(s, stops),
        len: plan.len,
        income: 0,
        cost: 0,
        lastIncome: 0,
        lastCost: 0,
        yearProfit: 0,
        orders: stops.map(defaultOrder),
        timetable: false,
        pilot: true,
        created: s.month,
        hist: [],
      };
      s.routes.push(r);
      s.dirty.objects = true;
      return { ok: true, route: r };
    }
    // per-stop orders: wait for a full load (up to maxWait days), and which cargo to load and unload (null means all)
    function defaultOrder() {
      return { full: false, maxWait: 10, load: null, unload: null };
    }
    const ORDER0 = defaultOrder(),
      STOPS_MOST = 12; // stops on one route when it is changed
    function orderOf(r, si) {
      return (r && r.orders && r.orders[si]) || ORDER0;
    }
    function setOrder(s, rid, si, patch) {
      const r = routeById(s, rid);
      if (!r) return fail('No such route');
      if (!r.orders) r.orders = r.stops.map(defaultOrder);
      while (r.orders.length < r.stops.length) r.orders.push(defaultOrder());
      const o = r.orders[si];
      if (!o) return fail('No such stop');
      for (const k of ['full', 'maxWait', 'load', 'unload']) if (k in patch) o[k] = patch[k];
      o.full = !!o.full;
      o.maxWait = clamp(Math.round(+o.maxWait || 10), 1, 60);
      for (const k of ['load', 'unload']) if (o[k] != null) o[k] = [].concat(o[k]).filter(c => hasOwn(CARGO, c));
      // a stop that loads nothing has no load to wait for: a full-load wait there would only hold the ship its whole
      // maximum wait at every call
      if (o.full && o.load && !o.load.length) {
        o.full = false;
        return { ok: true, msg: 'This stop loads nothing, so ships do not wait there for a full load' };
      }
      return { ok: true };
    }
    function setRouteOption(s, rid, key, val) {
      const r = routeById(s, rid);
      if (!r) return fail('No such route');
      if (key === 'pace') {
        if (!inList(PACES, val)) return fail('No such pace');
        r.pace = val;
        return { ok: true };
      }
      if (key !== 'timetable' && key !== 'pilot') return fail('No such option');
      r[key] = !!val;
      return { ok: true };
    }
    function timetableGap(s, r) {
      const n = s.ships.filter(x => x.route === r.id && !x.charter).length;
      return n >= 2 && r.lap ? r.lap / n : 0;
    }
    // the berth, the queue or the lock a ship is taking up, given back
    function clearPlace(s, id) {
      for (const t of s.terms) {
        t.docked = t.docked.filter(i => i !== id);
        t.queue = t.queue.filter(i => i !== id);
      }
      for (const lk of s.locks || []) lk.queue = lk.queue.filter(i => i !== id);
    }
    // whether a ship calling at these stops, under these orders, would ever unload what it carries in one lot
    function sellsAt(s, stops, orders, pk) {
      return stops.some((id, k) => {
        const t = termById(s, id),
          un = orders && orders[k] && orders[k].unload;
        return t && id !== pk.from && accepts(s, t, pk.c) && (!un || un.includes(pk.c));
      });
    }
    // Moving a ship to another route. Why it cannot go, or null.
    function moveCheck(s, sh, r) {
      if (!sh) return 'No such ship';
      if (!r) return 'No such route';
      if (sh.route === r.id) return `${sh.name} already sails the ${r.name} route`;
      if (sh.type !== r.shipType)
        return `The ${r.name} route is for ${manyOf(SHIPS[r.shipType]).toLowerCase()}, and ${sh.name} is ${aName(SHIPS[sh.type])}`;
      if (sh.seized) return `Pirates hold ${sh.name}: pay its ransom or have a coast guard ship free it first`;
      if (sh.charter) return `${sh.name} is on charter: call it back before moving it`;
      if (sh.leaving) return `${sh.name} is about to leave on charter: keep it instead, then move it`;
      if (sh.state === 'aground') return `${sh.name} is aground: wait until it floats`;
      if (entryStop(s, sh, r) < 0) return `${sh.name} has no channel from where it is to the ${r.name} route`;
      return null;
    }
    // the stop of a route that is the shortest sail from where a ship is, or -1 when it can reach none of them
    function entryStop(s, sh, r) {
      const d = SHIPS[sh.type].draft,
        from = tileOf(sh);
      let best = -1,
        bl = Infinity;
      r.stops.forEach((id, k) => {
        const t = termById(s, id),
          p = t && findPath(s, from, t.berth, d);
        if (!p) return;
        const len = pathLength(p);
        if (len < bl) {
          bl = len;
          best = k;
        }
      });
      return best;
    }
    // how much of what a ship carries no stop of a route would take: it is lost when the ship moves there
    function moveLoss(s, sh, r) {
      return Math.round(sh.cargo.reduce((a, pk) => a + (sellsAt(s, r.stops, r.orders, pk) ? 0 : pk.amt), 0));
    }
    // The ships to send when a number of them is to leave one route for another: those that would lose least first.
    function shipsToMove(s, fromId, toId, n) {
      const r = routeById(s, toId);
      if (!r) return [];
      return s.ships
        .filter(sh => sh.route === fromId && !moveCheck(s, sh, r))
        .map(sh => ({ sh, lost: moveLoss(s, sh, r), aboard: cargoOnBoard(sh) }))
        .sort((a, b) => a.lost - b.lost || a.aboard - b.aboard || a.sh.id - b.sh.id)
        .slice(0, n);
    }
    // A ship goes to another route at once, from where it is, with whatever that route can sell still aboard. It is not a
    // new ship there, so a route rivals have found neglected stays so: moving ships to and fro would be a free way out.
    function moveShip(s, sid, rid) {
      const sh = shipById(s, sid),
        r = routeById(s, rid),
        why = moveCheck(s, sh, r);
      if (why) return fail(why);
      const lost = moveLoss(s, sh, r),
        from = tileOf(sh);
      clearPlace(s, sh.id);
      sh.cargo = sh.cargo.filter(pk => sellsAt(s, r.stops, r.orders, pk));
      sh.route = r.id;
      sh.si = entryStop(s, sh, r);
      Object.assign(sh, { state: 'sail', dock: 0, wait: 0, fullWait: 0, ttWait: 0, lapStart: null });
      sh.piloted = termById(s, r.stops[sh.si]).berth === from; // already alongside: no second pilot
      replanShip(s, sh);
      s.dirty.objects = true;
      return { ok: true, ship: sh, route: r, lost };
    }
    // Changing a route's stops: their order, one more, one fewer. A list of { id, was }: the terminal, and where it stands
    // in the route now, so its orders go with it (was is null for a new stop). What the change would come to, or err.
    function planStops(s, rid, list) {
      const r = routeById(s, rid);
      if (!r) return { err: 'No such route' };
      const most = Math.max(STOPS_MOST, r.stops.length);
      if (!Array.isArray(list) || list.length > most) return { err: `A route can have at most ${most} stops` };
      const used = new Set();
      for (const e of list) {
        if (!e || typeof e !== 'object') return { err: 'No such stop' };
        if (e.was == null) continue;
        if (r.stops[e.was] !== e.id || used.has(e.was)) return { err: 'The route has changed: start again' };
        used.add(e.was);
      }
      const stops = list.map(e => e.id),
        plan = routePlan(s, stops, r.shipType);
      if (plan.err) return plan;
      const orders = list.map(e => (e.was == null ? defaultOrder() : { ...orderOf(r, e.was) }));
      let lost = 0;
      for (const sh of s.ships)
        if (sh.route === rid)
          for (const pk of sh.cargo)
            if (!sellsAt(s, stops, orders, pk) && sellsAt(s, r.stops, r.orders, pk)) lost += pk.amt;
      return { stops, orders, len: plan.len, lost: Math.round(lost) };
    }
    function setStops(s, rid, list) {
      const r = routeById(s, rid),
        plan = planStops(s, rid, list);
      if (plan.err) return fail(plan.err);
      // where each stop has gone: its place now, or for one that is dropped, that of the next one kept
      const at = new Map(list.map((e, k) => [e.was, k])),
        kept = r.stops.some((_, k) => at.has(k));
      for (const sh of s.ships) {
        if (sh.route !== rid) continue;
        const gone = !at.has(sh.si);
        if (gone) {
          let k = sh.si;
          while (kept && !at.has(k)) k = (k + 1) % r.stops.length;
          sh.si = kept ? at.get(k) : 0;
        } else sh.si = at.get(sh.si);
        sh.cargo = sh.cargo.filter(pk => sellsAt(s, plan.stops, plan.orders, pk) || !sellsAt(s, r.stops, r.orders, pk));
        sh.lapStart = null; // this round was begun on the old route: it is not a measure of the new one
        if (!gone || sh.charter || sh.seized || sh.state === 'aground') continue;
        clearPlace(s, sh.id);
        Object.assign(sh, { state: 'sail', dock: 0, wait: 0, fullWait: 0, ttWait: 0, piloted: false });
        sh.path = null;
      }
      r.stops = plan.stops;
      r.orders = plan.orders;
      r.len = plan.len;
      r.name = routeName(s, r.stops);
      delete r.lap;
      for (const sh of s.ships) if (sh.route === rid && sh.state === 'sail' && !sh.path) replanShip(s, sh);
      s.dirty.objects = true;
      return { ok: true, route: r, lost: plan.lost };
    }
    function deleteRoute(s, rid) {
      const r = routeById(s, rid);
      if (!r) return fail('No such route');
      if (s.ships.some(x => x.route === rid && x.seized))
        return fail(
          'Pirates hold a ship on this route: pay for it or have a coast guard ship free it before closing the route',
        );
      if (s.ships.some(x => x.route === rid && x.charter))
        return fail('A ship of this route is on charter: call it back, or wait for it, before closing the route');
      for (const sh of s.ships.filter(x => x.route === rid)) sellShip(s, sh.id, true);
      s.routes.splice(s.routes.indexOf(r), 1);
      s.dirty.objects = true;
      return { ok: true };
    }
    function nearestDepot(s, berth, draft) {
      let best = null,
        bl = Infinity;
      for (const t of s.terms) {
        if (t.type !== 'depot' || !berthFits(s, t, draft)) continue;
        const p = findPath(s, t.berth, berth, draft);
        if (!p) continue;
        if (p.length < bl) {
          bl = p.length;
          best = t;
        }
      }
      return best;
    }
    function buyShip(s, rid) {
      const r = routeById(s, rid);
      if (!r) return fail('No such route');
      const S = SHIPS[r.shipType];
      if (!soldHere(s, S))
        return fail(
          `${manyOf(S)} are sold only on the ${S.coasts.map(c => COASTS[c].name.toLowerCase()).join(' or ')} coast`,
        );
      if (!unlockedAt(s, S.unlock))
        return fail(S.name + ' unlocks after ' + S.unlock.toLocaleString('en-US') + ' units delivered');
      const price = shipPrice(s, r.shipType);
      if (price > s.money)
        return fail('Not enough money for a ' + S.name.toLowerCase() + ' ($' + price.toLocaleString('en-US') + ')');
      const first = termById(s, r.stops[0]);
      const dep = nearestDepot(s, first.berth, S.draft);
      if (!dep) return fail('Build a shipyard that a ' + S.name.toLowerCase() + ' can sail from to ' + first.name);
      s.money -= price;
      s.month0.purchases += price;
      const n = nextNumber(s.ships, S.name);
      const sh = {
        id: s.nextId++,
        type: r.shipType,
        name: S.name + ' ' + n,
        route: r.id,
        si: 0,
        state: 'sail',
        path: findPath(s, dep.berth, first.berth, S.draft),
        pi: 0,
        t: 0,
        cargo: [],
        dock: 0,
        wait: 0,
        paid: price,
        income: 0,
        cost: 0,
        lastIncome: 0,
        lastCost: 0,
        yearProfit: 0,
        built: s.month,
        trips: 0,
        x: (dep.berth % N) + 0.5,
        y: ((dep.berth / N) | 0) + 0.5,
        hd: 0,
      };
      s.ships.push(sh);
      r.touched = s.month;
      return { ok: true, cost: price, ship: sh };
    }
    function sellShip(s, sid, quiet) {
      const sh = shipById(s, sid);
      if (!sh) return fail('No such ship');
      if (sh.seized) return fail('Pirates hold this ship: pay its ransom or have a coast guard ship free it first');
      if (sh.charter) return fail(`${sh.name} is on charter: call it back before selling it`);
      const value = shipValue(s, sh);
      s.money += value;
      s.month0.sales = (s.month0.sales || 0) + value;
      s.month0.disposal = (s.month0.disposal || 0) + value - bookValue(s, sh);
      for (const t of s.terms) {
        t.docked = t.docked.filter(i => i !== sid);
        t.queue = t.queue.filter(i => i !== sid);
      }
      for (const lk of s.locks || []) lk.queue = lk.queue.filter(i => i !== sid);
      s.ships.splice(s.ships.indexOf(sh), 1);
      if (!quiet) ev(s, 'info', `Sold ${sh.name} for $${value.toLocaleString('en-US')}.`);
      return { ok: true, cost: -value };
    }
    // the old ships of a route (ten years or more in service, and not held by pirates), and what trading them all in costs
    function oldShips(s, rid) {
      return s.ships.filter(sh => sh.route === rid && !sh.seized && !sh.charter && shipYears(s, sh) >= AGE_FROM);
    }
    function renewCost(s, sh) {
      return Math.max(0, shipPrice(s, sh.type) - shipValue(s, sh));
    }
    function renewShips(s, rid) {
      const r = routeById(s, rid);
      if (!r) return fail('No such route');
      const old = oldShips(s, rid);
      if (!old.length) return fail('This route has no ship ten years old');
      let cost = 0,
        n = 0;
      for (const sh of old.sort((a, b) => a.built - b.built)) {
        const price = shipPrice(s, sh.type),
          value = shipValue(s, sh);
        if (price - value > s.money) break;
        s.money -= price - value;
        s.month0.purchases += price;
        s.month0.sales = (s.month0.sales || 0) + value;
        s.month0.disposal = (s.month0.disposal || 0) + value - bookValue(s, sh);
        cost += price - value;
        sh.built = s.month;
        sh.paid = price;

        n++;
      }
      if (!n) return fail(`Not enough money: renewing one costs $${renewCost(s, old[0]).toLocaleString('en-US')}`);
      r.touched = s.month;
      return { ok: true, cost, renewed: n, left: old.length - n };
    }
    function nextNumber(list, base) {
      let n = 0;
      for (const o of list) {
        const m = o.name && o.name.startsWith(base + ' ') ? +o.name.slice(base.length + 1) : NaN;
        if (m > n) n = m;
      }
      return n + 1;
    }
    function shipValue(s, sh) {
      const years = (s.month - sh.built) / 12;
      return Math.round((sh.paid || SHIPS[sh.type].price) * Math.max(0.15, 0.7 - years * 0.06));
    }
    function cargoOnBoard(sh) {
      return sh.cargo.reduce((a, p) => a + p.amt, 0);
    }

    // ---------------------------------------------------------------- ship movement
    function shipStep(s, sh) {
      if (sh.seized || sh.charter) return; // towed or held by pirates, or sailing for someone else
      const S = SHIPS[sh.type],
        r = routeOf(s, sh);
      if (!r) return;

      if (sh.state === 'aground') {
        if (--sh.aground <= 0) {
          sh.state = 'sail';
          const t = termById(s, r.stops[sh.si]);
          if (t && tileOf(sh) === t.berth) tryArrive(s, sh, t);
          else {
            // its route no longer calls here
            sh.piloted = false;
            replanShip(s, sh);
          }
        }
        return;
      }
      if (sh.state === 'dock') {
        if (--sh.dock > 0) return;
        const here = termById(s, r.stops[sh.si]);
        if (here && !sh.owner) {
          // orders: wait for a full load, then keep to the timetable at the first stop
          const o = orderOf(r, sh.si);
          if (
            o.full &&
            !(o.load && !o.load.length) &&
            cargoOnBoard(sh) < S.cap &&
            (sh.fullWait || 0) < o.maxWait * TPD
          ) {
            loadAt(s, sh, here, r);
            sh.fullWait = (sh.fullWait || 0) + TPD / 2;
            sh.dock = TPD / 2;
            sh.hold = 'full';
            return;
          }
          const gap = r.timetable && sh.si === 0 ? timetableGap(s, r) : 0;
          if (gap && r.lastDepart != null && s.tick - r.lastDepart < gap * 0.95 && (sh.ttWait || 0) < gap) {
            sh.ttWait = (sh.ttWait || 0) + 1;
            sh.dock = 1;
            sh.hold = 'timetable';
            return;
          }
          if (sh.si === 0) {
            r.lastDepart = s.tick;
            sh.lapStart = s.tick;
          }
        }
        sh.fullWait = 0;
        sh.ttWait = 0;
        sh.hold = null;
        sh.piloted = false;
        if (here) here.docked = here.docked.filter(i => i !== sh.id);
        sh.si = (sh.si + 1) % r.stops.length;
        const next = termById(s, r.stops[sh.si]);
        sh.path = next && here ? findPath(s, here.berth, next.berth, S.draft) : null;
        sh.pi = 0;
        sh.t = 0;
        sh.state = sh.path ? 'sail' : 'lost';
        if (!sh.path) ev(s, 'warn', `${sh.name} cannot reach its next stop.`, sh.x, sh.y);
        return;
      }
      if (sh.state === 'queue') {
        const t = termById(s, r.stops[sh.si]);
        if (!t) {
          sh.state = 'dock';
          sh.dock = 1;
          return;
        }
        sh.wait++;
        if (t.docked.length < t.berths && t.queue[0] === sh.id) {
          t.queue.shift();
          arrive(s, sh, t);
        }
        return;
      }
      if (sh.state === 'lost') {
        if (s.tick % (TPD * 5) === 0) {
          const t = termById(s, r.stops[sh.si]);
          const p = t ? wayOn(s, sh, t) : null;
          if (p) {
            sh.path = p;
            sh.pi = 0;
            sh.t = 0;
            sh.state = 'sail';
          }
        }
        return;
      }
      const p = sh.path;
      if (!p || p.length < 2) {
        const t = termById(s, r.stops[sh.si]);
        if (t) tryArrive(s, sh, t);
        return;
      }
      let move =
        S.speed * (sh.owner ? 1 : paceOf(r).speed) * (s.storm > 0 && S.draft >= 2 && !sheltered(s, sh) ? 0.75 : 1);
      const pilot = !sh.owner && r.pilot !== false;
      sh.hold = null;
      while (move > 0 && sh.pi < p.length - 1) {
        const a = p[sh.pi],
          b = p[sh.pi + 1];
        if (sh.t === 0) {
          if (sh.lockPass === a) sh.lockPass = -1;
          if (!(S.hover ? wetMax(s, b, S.draft) : wetNow(s, b, S.draft, S.iceClass))) {
            // water no tide will ever float it over (the land was changed under its course): find another way
            if (!wetMax(s, b, S.draft)) {
              replanShip(s, sh);
              break;
            }
            sh.hold = s.ice && s.ice[b] && !S.iceClass ? 'ice' : 'tide';
            break; // at anchor until the tide is high enough, or the thaw
          }
          if (s.rapid[b] === 2 && sh.lockPass !== b && !enterLock(s, sh, b)) {
            sh.hold = 'lock';
            break;
          }
          if (sh.lockPass === b && s.tick < sh.lockUntil) {
            sh.hold = 'lock';
            break;
          }
        }
        const seg = a % N !== b % N && ((a / N) | 0) !== ((b / N) | 0) ? 1.414 : 1;
        const sp = pilot && (sh.pi < 3 || sh.pi > p.length - 5) ? PILOT_SLOW : 1; // pilots take ships in and out slowly
        const left = (1 - sh.t) * seg;
        if (move * sp >= left) {
          move -= left / sp;
          sh.pi++;
          sh.t = 0;
        } else {
          sh.t += (move * sp) / seg;
          move = 0;
        }
      }
      if (sh.pi >= p.length - 1) {
        const t = termById(s, r.stops[sh.si]);
        if (t) tryArrive(s, sh, t);
      }
    }
    // a lock takes one ship at a time; the rest queue in the order they arrive
    function enterLock(s, sh, i) {
      const lk = (s.locks || []).find(l => l.i === i);
      if (!lk) return true;
      lk.seen = lk.seen || {};
      lk.seen[sh.id] = s.tick;
      lk.queue = lk.queue.filter(id => id === sh.id || (lk.seen[id] != null && s.tick - lk.seen[id] <= 2));
      if (!lk.queue.includes(sh.id)) lk.queue.push(sh.id);
      if (lk.queue[0] !== sh.id || lk.until > s.tick) return false;
      lk.queue.shift();
      delete lk.seen[sh.id];
      lk.until = s.tick + LOCK.ticks;
      lk.passes++;
      sh.lockPass = i;
      sh.lockUntil = lk.until;
      return true;
    }
    function lockCheck(s, x, y) {
      if (!inMap(x, y)) return 'Off the map';
      if (!owns(s, x, y))
        return 'That river is not yours yet: buy the ' + regionName(s, regionAt(x, y)) + ' in the Land panel';
      const r = s.rapid[idx(x, y)];
      if (r === 2) return 'There is already a lock here';
      if (r !== 1) return 'Locks go on rapids: the white water on a river';
      if (s.depth[idx(x, y)] < 0.6) return 'Build the lock in the middle of the river, not on the bank';
      if (LOCK.cost > s.money) return 'Not enough money';
      return null;
    }
    function buildLock(s, x, y) {
      const err = lockCheck(s, x, y);
      if (err) return fail(err);
      const i = idx(x, y);
      s.money -= LOCK.cost;
      s.month0.building += LOCK.cost;
      s.rapid[i] = 2;
      s.locks.push({
        id: s.nextId++,
        x,
        y,
        i,
        queue: [],
        seen: {},
        until: 0,
        passes: 0,
        name: nearestTownName(s, x, y) + ' lock',
      });
      recomputeComps(s);
      s.pathCache.clear();
      s.dirty.tiles.add(i);
      s.dirty.objects = true;
      return { ok: true, cost: LOCK.cost };
    }
    function tryArrive(s, sh, t) {
      const r = routeOf(s, sh);
      if (!sh.owner && r && !sh.piloted) {
        sh.piloted = true;
        if (r.pilot !== false) {
          const fee = PILOT_FEE[SHIPS[sh.type].draft];
          s.money -= fee;
          s.month0.pilots = (s.month0.pilots || 0) + fee;
          r.cost += fee;
          sh.cost += fee;
        } else if (rnd(s) < GROUND_RISK) {
          const rep = Math.round((sh.paid || SHIPS[sh.type].price) * GROUND_REPAIR);
          s.money -= rep;
          s.month0.repairs = (s.month0.repairs || 0) + rep;
          r.cost += rep;
          sh.cost += rep;
          sh.state = 'aground';
          sh.aground = TPD * GROUND_DAYS;
          ev(
            s,
            'bad',
            `${sh.name} ran aground coming into ${t.name} without a pilot: ${GROUND_DAYS} days lost and $${rep.toLocaleString('en-US')} in repairs.`,
            t.x,
            t.y,
          );
          return;
        }
      }
      if (t.docked.length < t.berths && !t.queue.length) arrive(s, sh, t);
      else {
        sh.state = 'queue';
        sh.wait = 0;
        if (!t.queue.includes(sh.id)) t.queue.push(sh.id);
      }
    }
    function arrive(s, sh, t) {
      const r = routeOf(s, sh),
        rival = !!sh.owner;
      sh.state = 'dock';
      t.docked.push(sh.id);
      let moved = 0,
        pay = 0,
        aboard = 0; // what passengers spent on the way
      // unload what this stop accepts
      const keep = [],
        o = rival ? ORDER0 : orderOf(r, sh.si),
        fare = rival ? 1 : fareOf(s).pay;
      if (!rival && sh.si === 0 && sh.lapStart != null) {
        const lap = s.tick - sh.lapStart;
        r.lap = r.lap ? r.lap * 0.7 + lap * 0.3 : lap;
      }
      for (const pk of sh.cargo) {
        if (pk.from !== t.id && accepts(s, t, pk.c) && (!o.unload || o.unload.includes(pk.c))) {
          const src = termById(s, pk.from);
          const d = src ? Math.max(4, dist(src.x, src.y, t.x, t.y)) : 10;
          const days = (s.tick - pk.tick) / TPD,
            C = CARGO[pk.c];
          const timeF = Math.max(0.25, 1 - Math.max(0, days - C.fast) * 0.02);
          const here = catchment(s, t).towns,
            cold = !rival && TOWN_CARGO.includes(pk.c) && here.length > 0 && here.every(q => q.shut);
          const v = Math.round(
            pk.amt * C.rate * d * timeF * fare * (cold ? 0.5 : 1) * (pk.c === 'pax' ? SHIPS[sh.type].premium || 1 : 1),
          );
          pay += v;
          moved += pk.amt;
          if (!rival && pk.c === 'pax') aboard += pk.amt * onboardSpend(SHIPS[sh.type], d, paceOf(r).speed);
          if (!rival) {
            s.month0.income[pk.c] += v;
            s.month0.amt[pk.c] = (s.month0.amt[pk.c] || 0) + pk.amt;
            s.cargoTotals[pk.c] = (s.cargoTotals[pk.c] || 0) + pk.amt;
            s.delivered += pk.amt;
            s.month0.delivered = (s.month0.delivered || 0) + pk.amt;
            t.moved[pk.c] = (t.moved[pk.c] || 0) + pk.amt;
          }
          deliverTo(s, t, pk.c, pk.amt, rival);
        } else keep.push(pk);
      }
      sh.cargo = keep;
      if (aboard) {
        aboard = Math.round(aboard);
        pay += aboard;
        s.month0.onboard = (s.month0.onboard || 0) + aboard;
      }
      const loaded = loadAt(s, sh, t, r);
      if (rival) {
        const rv = s.rivals.find(x => x.id === sh.owner),
          f = DOCK_FEES[feeLevel(s, r)];
        const fee = t.builtin || t.owner ? 0 : Math.round(f.call + pay * f.share);
        sh.income += pay - fee;
        if (r) r.income += pay - fee;
        if (rv) {
          rv.money += pay - fee;
          rv.delivered += moved;
          rv.monthDelivered = (rv.monthDelivered || 0) + moved;
        }
        s.money += fee;
        s.month0.fees = (s.month0.fees || 0) + fee;
      } else {
        sh.income += pay;
        r.income += pay;
        s.money += pay;
      }
      sh.dock = Math.round(TPD * 0.8 + (moved + loaded) / 40);
      sh.trips++;
      if (!rival && pay > 0 && pay >= 20000)
        ev(s, 'good', `${sh.name} earned $${pay.toLocaleString('en-US')} at ${t.name}.`, t.x, t.y);
      // a ship promised to a charterer goes once she is empty; cargo no stop on her route takes does not keep her for ever
      if (sh.leaving && (!sh.cargo.length || ++sh.leaving.n > r.stops.length)) beginCharter(s, sh);
    }
    // load what a later stop accepts, as the stop's orders allow
    function loadAt(s, sh, t, r) {
      if (sh.leaving) return 0; // promised to a charterer: she only unloads now
      const S = SHIPS[sh.type],
        rival = !!sh.owner,
        o = rival ? ORDER0 : orderOf(r, sh.si);
      let room = S.cap - cargoOnBoard(sh),
        loaded = 0;
      // what a later stop buys, the best paid for each unit of room first
      const wanted = [];
      for (const c of S.carries) {
        if ((o.load && !o.load.includes(c)) || !((t.waiting[c] || 0) >= 1)) continue;
        for (let k = 1; k < r.stops.length; k++) {
          const at = (sh.si + k) % r.stops.length,
            u = termById(s, r.stops[at]),
            un = rival ? null : orderOf(r, at).unload;
          if (u && u.id !== t.id && accepts(s, u, c) && (!un || un.includes(c))) {
            wanted.push({ c, worth: CARGO[c].rate * Math.max(4, dist(t.x, t.y, u.x, u.y)) });
            break;
          }
        }
      }
      wanted.sort((a, b) => b.worth - a.worth);
      for (const { c } of wanted) {
        if (room <= 0) break;
        const w = t.waiting[c];
        // rivals win half of what is waiting at each call, more where you have let a route go, up to their part of it
        const take = Math.min(
          room,
          Math.floor(rival ? Math.min(w * (neglectedStop(s, t) ? 0.75 : 0.5), rivalsMayTake(s, t, c)) : w),
        );
        if (take < 1) continue;
        if (rival && t.rivalDue && t.rivalDue[c]) t.rivalDue[c] = Math.max(0, t.rivalDue[c] - take);
        t.waiting[c] = w - take;
        room -= take;
        loaded += take;
        takeFrom(s, t, c, take / w, rival ? null : r);
        // cargo loaded on the same day joins the same lot; later cargo is a new lot with its own loading time, so fresh
        // fish taken on during a long full-load wait is not paid as if it were as old as the first fish aboard
        const day = Math.floor(s.tick / TPD),
          same = sh.cargo.find(pk => pk.c === c && pk.from === t.id && Math.floor(pk.tick / TPD) === day);
        if (same) same.amt += take;
        else sh.cargo.push({ c, amt: take, from: t.id, tick: s.tick });
      }
      return loaded;
    }
    // Halving what waits at every call would leave you next to nothing where rival ships call often, however many ships you
    // add. So of the cargo that comes to a terminal of yours that your own ships load, rivals between them get no more
    // than their part (RIVAL_PART, more once you have let its routes go). What your ships never load is theirs to take.
    const RIVAL_PART = 0.3,
      RIVAL_PART_NEGLECTED = 0.6;
    function rivalsMayTake(s, t, c) {
      if (t.owner || c === 'pax') return Infinity;
      const yours = s.routes.some(
        r =>
          SHIPS[r.shipType].carries.includes(c) &&
          r.stops.some((id, k) => id === t.id && (!orderOf(r, k).load || orderOf(r, k).load.includes(c))) &&
          s.ships.some(sh => sh.route === r.id && !sh.charter),
      );
      return yours ? (t.rivalDue && t.rivalDue[c]) || 0 : Infinity;
    }
    // a share of a terminal's stock of c leaves on a ship: each source's part goes down by that share, and when the
    // ship is yours, the industry or town it came from is credited with carrying it
    function takeFrom(s, t, c, frac, r) {
      const m = t.src && t.src[c];
      if (!m) return;
      for (const id of Object.keys(m)) {
        const part = m[id] * Math.min(1, frac);
        m[id] -= part;
        const o = s.inds.find(x => x.id === +id) || s.towns.find(x => x.id === +id);
        if (!r) {
          if (o && o.kind !== 'town') o.taken = (o.taken || 0) + part; // what rival ships loaded, for the industry's panel
        } else {
          if (o) o.carried = (o.carried || 0) + part;
          const took = r.took || (r.took = {});
          took[id] = (took[id] || 0) + part;
        }
        if (m[id] < 0.01) delete m[id];
      }
    }
    function deliverTo(s, t, c, amt, rival) {
      const cat = catchment(s, t);
      if (c === 'pax' || TOWN_CARGO.includes(c)) {
        const towns = cat.towns;
        if (towns.length && c !== 'pax') {
          const share = amt / towns.length;
          for (const o of towns) o.served[c] = (o.served[c] || 0) + share;
        }
        if (c === 'pax' && towns.length) {
          const share = amt / towns.length;
          for (const o of towns) o.served.pax += share * 0.5;
        }
        if (c === 'pax' || towns.length) return;
      }
      // every buyer in reach shares what is landed, and a request for any of them counts the whole of it
      const buyers = cat.inds.filter(o => (IND[o.type].accepts || []).includes(c));
      for (const ind of buyers) {
        const part = amt / buyers.length;
        ind.received[c] = (ind.received[c] || 0) + part;
        ind.pending += part * ratioOf(IND[ind.type], c);
        if (!rival)
          for (const r of s.requests) if (r.key === 'deliver' && r.target === ind.id && r.cargo === c) r.got += amt;
      }
    }

    // ---------------------------------------------------------------- production
    function activeCargo(s) {
      // A terminal collects a cargo only once a route with a suitable ship calls there. Each terminal's pull on a
      // cargo grows with how often ships call (ships per length of route) and, for yours, with lower fares.
      const act = new Map(),
        pull = fareOf(s).pull;
      const add = (id, c, w) => {
        let m = act.get(id);
        if (!m) act.set(id, (m = new Map()));
        m.set(c, (m.get(c) || 0) + w);
      };
      const per = new Map();
      for (const sh of s.ships) if (!sh.charter) per.set(sh.route, (per.get(sh.route) || 0) + 1);
      for (const r of s.routes) {
        const n = per.get(r.id) || 0;
        if (!n) continue;
        const w = ((n * 30) / Math.max(10, r.len || 30)) * pull;
        // a stop told to load nothing, or only some cargoes, does not collect the rest
        r.stops.forEach((id, k) => {
          const ld = orderOf(r, k).load;
          for (const c of SHIPS[r.shipType].carries) if (!ld || ld.includes(c)) add(id, c, w);
        });
      }
      const rper = new Map();
      for (const sh of s.rivalShips || []) rper.set(sh.route, (rper.get(sh.route) || 0) + 1);
      for (const rv of s.rivals || [])
        for (const r of rv.routes) {
          const w = ((Math.max(1, rper.get(r.id) || 0) * 30) / Math.max(10, r.len || 30)) * pressure(s).pull;
          for (const id of r.stops) for (const c of SHIPS[r.shipType].carries) add(id, c, w);
        }
      return act;
    }
    // what does not wait for ever on a quay: the share of the passengers and fish left waiting that is gone each day
    const SPOIL = { pax: 0.015, fish: 0.02 };
    function spoil(s) {
      for (const t of s.terms)
        for (const c in SPOIL) {
          if (!t.waiting[c]) continue;
          t.waiting[c] *= 1 - SPOIL[c];
          const m = t.src && t.src[c];
          if (m) for (const id in m) m[id] *= 1 - SPOIL[c];
        }
    }
    // Demurrage. Cargo that keeps is stored free for a month; past that its owners charge for every day it goes on
    // waiting. How long it has waited is kept as an average for each cargo at each terminal: a day older each day, and
    // brought down by what arrives. Only cargo one of your routes could take to a buyer is counted: what no ship of yours
    // loads, or has nowhere to take, costs nothing, and its clock stops where it was. None is charged in the gentle start;
    // it comes in over the year after, and over a year for a company saved before there was any.
    const FREE_DAYS = 30,
      DEMURRAGE = 0.4, // dollars a unit a month
      QUAY_LIMITS = [250, 500, 1000, TERM_HOLD],
      QUAY_START = 1000; // what a new terminal has room for
    const demurrageEase = s => intensity(s) * (s.quayFrom == null ? 1 : clamp((s.month - s.quayFrom) / 12, 0, 1));
    // the cargo your ships both load at each terminal and have a buyer for further along the route
    function wantedCargo(s) {
      const out = new Map(),
        busy = new Set();
      for (const sh of s.ships) if (!sh.charter) busy.add(sh.route);
      for (const r of s.routes) {
        if (!busy.has(r.id)) continue;
        const ts = r.stops.map(id => termById(s, id));
        ts.forEach((t, k) => {
          if (!t || t.owner || t.builtin || t.type !== 'cargoterm') return;
          const ld = orderOf(r, k).load;
          for (const c of SHIPS[r.shipType].carries) {
            if (hasOwn(SPOIL, c) || (ld && !ld.includes(c)) || !((t.waiting[c] || 0) >= 1)) continue;
            const buyer = ts.some((u, j) => {
              const un = orderOf(r, j).unload;
              return u && u.id !== t.id && (!un || un.includes(c)) && accepts(s, u, c);
            });
            if (buyer) (out.get(t.id) || out.set(t.id, new Set()).get(t.id)).add(c);
          }
        });
      }
      return out;
    }
    // what one terminal is being charged, a month
    function demurrageAt(s, t, wanted = wantedCargo(s)) {
      const w = wanted.get(t.id);
      if (!w || !t.aged) return 0;
      let over = 0;
      for (const c of w) if (t.aged[c] > FREE_DAYS) over += t.waiting[c] || 0;
      return over * DEMURRAGE * demurrageEase(s);
    }
    function ageQuays(s) {
      const wanted = wantedCargo(s);
      let due = 0;
      for (const t of s.terms) {
        if (t.aged) for (const c of Object.keys(t.aged)) if (!(t.waiting[c] >= 1)) delete t.aged[c];
        const w = wanted.get(t.id);
        if (!w) continue;
        const aged = t.aged || (t.aged = {});
        for (const c of w) aged[c] = (aged[c] || 0) + 1;
        due += demurrageAt(s, t, wanted) / DPM;
      }
      s.money -= due;
      s.month0.demurrage = (s.month0.demurrage || 0) + due;
    }
    // the most of any one cargo a terminal takes in: past it, producers are turned away
    function setQuayLimit(s, tid, limit) {
      const t = termById(s, tid);
      if (!t || t.owner || t.builtin || t.type !== 'cargoterm') return fail('That is not one of your cargo terminals');
      if (!QUAY_LIMITS.includes(limit)) return fail('Not a limit a terminal can have');
      t.limit = limit;
      return { ok: true };
    }
    function produce(s) {
      spoil(s);
      townMoods(s);
      const act = activeCargo(s);
      ageQuays(s);
      // what each terminal holds is remembered by where it came from, so cargo your own ships load can be credited to the
      // industry or town that made it (the Harbour board pays for that, not for cargo a rival carries or left on the quay)
      const give = (o, c, amt, isTown) => {
        const outs = s.terms.filter(
          t =>
            !(isTown && o.shut && !t.owner) &&
            act.has(t.id) &&
            act.get(t.id).has(c) &&
            (o.term === t.id || (!o.term && catchment(s, t)[isTown ? 'towns' : 'inds'].includes(o))),
        );
        if (!outs.length) return 0;
        let tw = 0,
          took = 0;
        for (const t of outs) tw += act.get(t.id).get(c);
        for (const t of outs) {
          const sh = act.get(t.id).get(c) / tw,
            was = t.waiting[c] || 0;
          // a limit turns new cargo away, and never throws out what is already there
          t.waiting[c] = Math.max(was, Math.min(t.limit || TERM_HOLD, was + amt * sh * (t.owner ? 1 : fareDraw(s, c))));
          if (t.aged && t.aged[c]) t.aged[c] *= was / t.waiting[c];
          took += t.waiting[c] - was; // a full terminal turns the rest away
          if (t.waiting[c] > was) {
            const src = t.src || (t.src = {}),
              m = src[c] || (src[c] = {});
            m[o.id] = (m[o.id] || 0) + t.waiting[c] - was;
            if (!t.owner && c !== 'pax' && s.rivals.length) {
              const due = t.rivalDue || (t.rivalDue = {}),
                part = neglectedStop(s, t) ? RIVAL_PART_NEGLECTED : RIVAL_PART;
              due[c] = Math.min(t.waiting[c], (due[c] || 0) + (t.waiting[c] - was) * part);
            }
          }
          if (t.owner) t.rivalShare = sh;
        }
        return took;
      };
      for (const o of s.inds) {
        const D = IND[o.type];
        let amt = 0;
        if (D.base) amt = (o.prod / DPM) * seasonMult(s, D.makes);
        else if (o.pending > 0) {
          amt = Math.min(o.pending, Math.max(2, o.pending * 0.15));
          o.pending -= amt;
        }
        if (amt <= 0) continue;
        const took = give(o, D.makes, amt, false);
        o.made += Math.max(amt, took); // low fares bring out more than the usual output
        o.moved += took;
      }
      for (const t of s.towns) {
        const amt = (t.pop / PAX_PER) * seasonMult(s, 'pax'),
          took = give(t, 'pax', amt, true);
        t.made = (t.made || 0) + Math.max(amt, took);
        t.moved = (t.moved || 0) + took;
      }
    }

    // ---------------------------------------------------------------- tick
    function tick(s) {
      if (s.gameOver) return;
      for (const sh of s.ships) shipStep(s, sh);
      for (const sh of s.rivalShips) shipStep(s, sh);
      if (s.pirates.length) for (const p of [...s.pirates]) pirateStep(s, p);
      for (const g of s.guards) guardStep(s, g);
      updateShipPositions(s);
      s.tick++;
      if (s.tick % TPD === 0) {
        s.day++;
        daily(s, false);
        if (s.day % DPM === 0) monthly(s);
      }
    }
    function updateShipPositions(s) {
      for (const sh of s.ships.length ? (s.rivalShips.length ? s.ships.concat(s.rivalShips) : s.ships) : s.rivalShips) {
        const p = sh.path;
        if (!p || !p.length) continue;
        const i = Math.min(sh.pi, p.length - 1),
          a = p[i],
          b = p[Math.min(i + 1, p.length - 1)];
        const ax = (a % N) + 0.5,
          ay = ((a / N) | 0) + 0.5,
          bx = (b % N) + 0.5,
          by = ((b / N) | 0) + 0.5;
        let x = ax + (bx - ax) * sh.t,
          y = ay + (by - ay) * sh.t;
        if (sh.state === 'queue') {
          const rr = routeOf(s, sh),
            t = rr ? termById(s, rr.stops[sh.si]) : null;
          const k = t ? t.queue.indexOf(sh.id) : 0;
          const prev = p[Math.max(0, p.length - 3)];
          x = (prev % N) + 0.5 + Math.sin(k * 2.1) * 0.35;
          y = ((prev / N) | 0) + 0.5 + Math.cos(k * 2.1) * 0.35;
        }
        if (bx !== ax || by !== ay) sh.hd = Math.atan2(bx - ax, by - ay);
        // a ship joining the queue moves out to the anchorage, and one leaving it moves in to the berth, over about a day
        // rather than in one jump
        if (
          (sh.state === 'queue' || sh.state === 'dock') &&
          Number.isFinite(sh.x) &&
          Math.hypot(x - sh.x, y - sh.y) > 0.05
        ) {
          x = sh.x + (x - sh.x) * 0.3;
          y = sh.y + (y - sh.y) * 0.3;
        }
        sh.px = sh.x;
        sh.py = sh.y;
        sh.x = x;
        sh.y = y;
      }
    }
    function daily(s, first) {
      s.catchCache.clear();
      if (!first) {
        produce(s);
        // running costs and upkeep accrue daily
        let run = 0,
          up = 0;
        const rm = runMult(s);
        for (const sh of s.ships) {
          const r = routeById(s, sh.route),
            c = (sh.charter || sh.seized ? crewCost(s, sh) : shipRun(s, SHIPS[sh.type], r) * rm * ageMult(s, sh)) / DPM;
          run += c;
          sh.cost += c;
          if (sh.charter) {
            const h = sh.charter.hire / DPM;
            s.money += h;
            sh.income += h;
            s.month0.charter = (s.month0.charter || 0) + h;
          } else if (r) r.cost += c;
        }
        for (const t of s.terms) if (!t.builtin && !t.owner) up += termUpkeep(t) / DPM;
        up += ((s.locks || []).length * LOCK.upkeep) / DPM;
        for (const d of s.defences || []) up += DEFENCES[d.type].upkeep / DPM;
        s.money -= run + up;
        s.month0.run += run;
        s.month0.upkeep += up;
        guardsDaily(s);
        checkRequests(s);
        checkGuide(s);
        if (s.storm > 0) {
          s.stormMonth = true;
          if (--s.storm === 0) ev(s, 'info', 'The storm has passed.');
        } else if (season(s) === 0 && rnd(s) < 0.035) {
          s.storm = 2 + Math.floor(rnd(s) * 3);
          ev(s, 'warn', 'A winter storm: ships in open and deep water slow by a quarter.');
        }
        if (s.day % 7 === 0) rivalsWeekly(s);
      }
      s.stats = { value: companyValue(s), queued: s.ships.filter(x => x.state === 'queue').length };
    }
    // a month's interest: on the loan, and at the same rate on cash below zero, so running up a debt is never cheaper than
    // borrowing; none in the gentle start
    // ---------------------------------------------------------------- the books
    // The company's accounts, kept the way a real one's are: what a month earned is not what its cash did. A ship is an
    // asset at what it cost, and wears down evenly over 20 years to 15% of that; terminals, berths, channels and defences
    // are one pool that loses 8% a year of what is left; land keeps its cost. Cargo on the quay belongs to its owners and
    // is nowhere in the books. At each month end what was earned, spent and used up gives the net income, which goes to
    // retained earnings, and assets = liabilities + shareholders' equity to the cent.
    const SHIP_LIFE = 240,
      RESIDUAL = 0.15,
      WORKS_RATE = 0.08,
      TAX = 0.15;
    // what the books carry a ship or coast guard ship at, `ahead` months from now
    function bookValue(s, sh, ahead = 0) {
      const paid = sh.paid || (SHIPS[sh.type] || GUARDS[sh.type]).price,
        age = clamp(s.month + ahead - (sh.built || 0), 0, SHIP_LIFE);
      return paid * (1 - ((1 - RESIDUAL) * age) / SHIP_LIFE);
    }
    const ownVessels = s => [...s.ships, ...(s.guards || []).filter(g => !g.owner)];
    // new rules come in over the year after the gentle start, and over a year for a company saved before there were any
    const taxRate = s => (s.sandbox ? 0 : TAX * demurrageEase(s));
    // Income tax, 15% of the year's income before tax. A loss is carried forward against later years. Tax for a year
    // is worked out as it goes, known at the end of December and paid at the end of March.
    const taxRunning = b => Math.max(0, b.taxYear + b.taxCarry);
    const taxOwed = s => (s.books ? s.books.taxDue + taxRunning(s.books) : 0);
    function payTax(s, L) {
      const b = s.books;
      if (s.month % 12 !== 2 || !b.taxDue) return;
      s.money -= b.taxDue;
      L.taxPaid = (L.taxPaid || 0) + b.taxDue;
      ev(s, 'info', `Income tax of $${Math.round(b.taxDue).toLocaleString('en-US')} for last year has been paid.`);
      b.taxDue = 0;
    }
    function openBooks(s, capital) {
      const works =
        s.terms.reduce((a, t) => a + (t.builtin || t.owner ? 0 : BUILD[t.type].cost * 0.5), 0) +
        (s.locks || []).length * LOCK.cost * 0.5;
      const b = (s.books = {
        capital,
        retained: 0,
        works,
        taxYear: 0,
        taxCarry: 0,
        taxDue: 0,
        year: {},
        before: null,
        sheet: null,
        first: 0,
        fresh: s.month > 0 || s.day > 0,
      });
      const x = takeSheet(s, 0);
      b.first = x.assets;
      b.retained = x.assets - x.owed - capital;
      x.retained = b.retained;
      b.sheet = x;
    }
    // the statement of financial position, `ahead` months of wear from now
    function takeSheet(s, ahead) {
      const b = s.books,
        cash = Math.max(0, s.money),
        overdraft = Math.max(0, -s.money),
        ships = ownVessels(s).reduce((a, sh) => a + bookValue(s, sh, ahead), 0),
        land = (s.regions && s.regions.spent) || 0,
        tax = taxOwed(s);
      return {
        m: s.month,
        cash,
        ships,
        works: b.works,
        land,
        assets: cash + ships + b.works + land,
        overdraft,
        loan: s.loan,
        tax,
        owed: overdraft + s.loan + tax,
        capital: b.capital,
        retained: b.retained,
      };
    }
    // figures added up over a year, line by line
    function addLedger(y, L) {
      for (const k of Object.keys(L)) if (typeof L[k] === 'number') y[k] = (y[k] || 0) + L[k];
      y.income = y.income || {};
      for (const c in L.income) if (L.income[c]) y.income[c] = (y.income[c] || 0) + L.income[c];
    }
    // A building that is gone is worth nothing any more: what the books still held it at, less what came back for it, is
    // written off as a loss. One from a save made before the month it was built was kept counts as old as the company.
    function writeOff(s, o, spent, refund) {
      const left = spent * Math.pow(1 - WORKS_RATE / 12, s.month - (o.built || 0)),
        loss = Math.max(0, left - refund);
      s.month0.scrapped = (s.month0.scrapped || 0) + loss;
      s.month0.disposal = (s.month0.disposal || 0) - loss;
    }
    const termSpent = t =>
      BUILD[t.type].cost + Math.max(0, (t.berths || 1) - 1) * BERTH_COST + (t.deep ? DEEP_BERTH_COST : 0);
    function closeBooks(s, L) {
      const b = s.books,
        owedBefore = taxOwed(s);
      let wear = 0;
      for (const sh of ownVessels(s)) wear += bookValue(s, sh) - bookValue(s, sh, 1);
      // building adds to the pool, and a refund and what is written off with it take from it; more than all that is left is
      // a gain
      if (!b.fresh) b.works += (L.building || 0) - (L.land || 0) - (L.refunds || 0) - (L.scrapped || 0);
      if (b.works < 0) {
        L.disposal = (L.disposal || 0) - b.works;
        b.works = 0;
      }
      const worn = (b.works * WORKS_RATE) / 12;
      b.works -= worn;
      L.depreciation = wear + worn;
      // costs as the player pays them, less interest, which has its own line below what the business itself earned
      L.operating = L.total - (L.costs - L.interest) - L.depreciation + (L.disposal || 0);
      L.before = L.operating - L.interest + (L.grants || 0);
      b.taxYear += L.before * taxRate(s);
      if (s.month % 12 === 11) {
        const all = b.taxYear + b.taxCarry;
        b.taxDue += Math.max(0, all);
        b.taxCarry = Math.min(0, all);
        b.taxYear = 0;
      }
      L.tax = taxOwed(s) - owedBefore;
      L.net = L.before - L.tax;
      b.retained += L.net;
      addLedger(b.year, L);
      b.sheet = takeSheet(s, 1);
      if (b.fresh) {
        // opened part way through this month, on a company from an older version: start from what is there
        b.retained = b.sheet.retained = b.sheet.assets - b.sheet.owed - b.capital;
        b.fresh = false;
      }
      if (s.month % 12 === 11) {
        const x = b.sheet;
        b.before = { ...b.year, y: Math.floor(s.month / 12), first: b.first, last: x.assets };
        b.year = {};
        b.first = x.assets;
        if (b.taxDue >= 1)
          ev(
            s,
            s.money < b.taxDue ? 'warn' : 'info',
            `Income tax for the year is $${Math.round(b.taxDue).toLocaleString('en-US')}, on what the company earned after interest and depreciation. It is paid at the end of March.`,
          );
      }
    }
    // how the last full year went, by the measures a lender or shareholder would use
    function ratios(s) {
      const y = s.books && s.books.before,
        x = s.books && s.books.sheet;
      if (!y || !x) return null;
      const average = (y.first + y.last) / 2,
        safe = (a, b) => (b > 0 ? a / b : null);
      return {
        year: START_YEAR + y.y,
        margin: safe(y.net, y.total),
        turnover: safe(y.total, average),
        returned: safe(y.net, average),
        debt: safe(x.owed, x.assets),
        cover: safe(y.before + y.interest, y.interest),
      };
    }
    // What the bank lends: $300,000 to anyone, and to a larger company two fifths of what its ships, buildings and land
    // stand at in its books. A company that shrinks is not asked for the loan back, but can borrow no more.
    function creditLimit(s) {
      const x = s.books && s.books.sheet,
        assets = x ? x.ships + x.works + x.land : 0;
      return s.sandbox ? LOAN_MAX : Math.max(LOAN_MAX, Math.floor((assets * LOAN_SHARE) / LOAN_STEP) * LOAN_STEP);
    }
    // the bank deals in $25,000 at a time, and in larger sums with a company that can borrow millions
    const loanStep = s => (creditLimit(s) >= 1e6 ? 4 : 1) * LOAN_STEP;
    function interestDue(s) {
      return Math.round((s.loan + (s.sandbox ? 0 : Math.max(0, -s.money))) * LOAN_RATE * intensity(s));
    }
    function monthly(s) {
      const L = s.month0;
      L.interest = interestDue(s);
      s.money -= L.interest;
      payTax(s, L);
      const income =
        Object.values(L.income).reduce((a, v) => a + v, 0) +
        (L.fees || 0) +
        (L.guardFees || 0) +
        (L.charter || 0) +
        (L.onboard || 0);
      s.monthDeliveredMine = L.delivered || 0;
      L.total = income;
      L.costs =
        L.run +
        L.upkeep +
        L.interest +
        (L.pilots || 0) +
        (L.repairs || 0) +
        (L.guards || 0) +
        (L.guardPaid || 0) +
        (L.ransoms || 0) +
        (L.demurrage || 0);
      if (L.demurrage >= 1 && !(s.last && s.last.demurrage >= 1)) {
        const at = s.terms.filter(t => demurrageAt(s, t) >= 1).map(t => t.name);
        ev(
          s,
          'warn',
          `Cargo has waited over ${FREE_DAYS} days at ${at.slice(0, 2).join(' and ') || 'your terminals'}${at.length > 2 ? ` and ${at.length - 2} more` : ''}, and its owners charge demurrage: $${Math.round(L.demurrage).toLocaleString('en-US')} last month. Add a ship, or limit what the terminal takes in.`,
        );
      }
      L.profit = income - L.costs;
      s.last = L;
      s.month0 = newLedger();
      if (s.fareNext != null) {
        s.fareLevel = s.fareNext;
        s.fareNext = null;
      }
      s.history.push({
        m: s.month,
        money: Math.round(s.money),
        income,
        profit: Math.round(L.profit),
        moved: Math.round(L.delivered || 0),
        spent: Math.round((L.purchases || 0) + (L.building || 0) - (L.sales || 0) - (L.refunds || 0)), // put into the company, less what came back out
      });
      if (s.history.length > 120) s.history.shift();
      // month ends in a row owing enough for the Debt free challenge; once there have been enough, paying it down keeps them
      // (only months that charge interest count: in the gentle start owing costs nothing)
      s.debtRun =
        s.loan >= DEBT_OWED && intensity(s) > 0
          ? Math.min(DEBT_MONTHS, (s.debtRun || 0) + 1)
          : (s.debtRun || 0) >= DEBT_MONTHS
            ? DEBT_MONTHS
            : 0;
      for (const r of s.routes) {
        r.lastIncome = r.income;
        r.lastCost = r.cost;
        r.yearProfit = ((r.yearProfit || 0) * 11) / 12 + (r.income - r.cost);
        pushMonth(r, r.income - r.cost);
        r.income = 0;
        r.cost = 0;
        r.lastTook = r.took || {}; // how much it took from each producer and town
        r.took = {};
      }
      for (const g of s.guards) {
        g.lastCost = g.cost;
        g.cost = 0;
      }
      for (const sh of s.ships) {
        sh.lastIncome = sh.income;
        sh.lastCost = sh.cost;
        sh.yearProfit = ((sh.yearProfit || 0) * 11) / 12 + (sh.income - sh.cost);
        sh.income = 0;
        sh.cost = 0;
      }
      for (const t of s.terms) {
        t.lastMoved = t.moved;
        t.moved = {};
      }
      // industries respond to service
      for (const o of s.inds) {
        const D = IND[o.type];
        o.lastMade = Math.round(o.made);
        o.lastMoved = Math.round(o.moved);
        o.lastCarried = Math.round(o.carried || 0);
        o.carried = 0;
        o.lastTaken = Math.round(o.taken || 0);
        o.taken = 0;
        o.lastReceived = o.received;
        o.received = {};
        if (D.base) {
          const share = o.made > 0 ? o.moved / o.made : 0;
          if (share > 0.6) o.prod = Math.min(D.base * 3, o.prod * 1.04);
          else if (share > 0) o.prod = o.prod * (1 + (rnd(s) - 0.45) * 0.04);
          else o.prod = Math.max(D.base * 0.5, o.prod * (1 + (rnd(s) - 0.55) * 0.04));
        }
        o.made = 0;
        o.moved = 0;
      }
      // towns grow with service
      for (const t of s.towns) {
        const sv = t.served;
        const fuelW = season(s) === 0 ? 0.006 : 0.003; // fuel matters most in winter
        // cement and lumber are building materials: towns that get them build faster
        const g =
          0.001 +
          0.008 * Math.min(1, sv.pax / Math.max(1, t.pop * 0.06)) +
          0.005 * Math.min(1, sv.goods / Math.max(1, t.pop * 0.04)) +
          0.005 * Math.min(1, sv.food / Math.max(1, t.pop * 0.04)) +
          fuelW * Math.min(1, (sv.fuel || 0) / Math.max(1, t.pop * 0.03)) +
          0.003 * Math.min(1, (sv.cement || 0) / Math.max(1, t.pop * 0.02)) +
          0.003 * Math.min(1, (sv.lumber || 0) / Math.max(1, t.pop * 0.02));
        const before = t.pop;
        t.pop = Math.min(TOWN_MAX, Math.round(t.pop * (1 + g)));
        t.growth = g;
        t.lastServed = sv;
        t.served = townLedger();
        t.lastMade = Math.round(t.made || 0);
        t.lastMovedPax = Math.round(t.moved || 0);
        t.made = 0;
        t.moved = 0;
        t.lastCarried = Math.round(t.carried || 0);
        t.carried = 0; // passengers your own ships took from it
        if (Math.floor(t.pop / 1000) > Math.floor(before / 1000))
          ev(s, 'good', `${t.name} has grown to ${t.pop.toLocaleString('en-US')} people.`, t.x, t.y);
      }
      // new settlements appear on empty shores
      if (s.month % 7 === 6 && s.towns.filter(t => owns(s, t.x, t.y)).length < Math.round(24 * ownedArea(s))) {
        for (let tries = 0; tries < 1600; tries++) {
          const x = 2 + Math.floor(rnd(s) * (N - 4)),
            y = 2 + Math.floor(rnd(s) * (N - 4));
          if (!owns(s, x, y)) continue;
          if (-s.depth[idx(x, y)] < 3.5 && landNearWater(s, x, y) && freeSite(s, x, y, 11)) {
            const t = addTown(s, x, y, 150 + rnd(s) * 200);
            ev(s, 'info', `A new settlement, ${t.name}, has appeared on the shore.`, x, y);
            s.dirty.objects = true;
            break;
          }
        }
      }
      if (
        s.month % 10 === 9 &&
        s.inds.filter(o => IND[o.type].base && owns(s, o.x, o.y)).length < Math.round(24 * ownedArea(s))
      ) {
        const types = BASE_TYPES;
        const type = types[Math.floor(rnd(s) * types.length)];
        for (let tries = 0; tries < 800; tries++) {
          const x = 2 + Math.floor(rnd(s) * (N - 4)),
            y = 2 + Math.floor(rnd(s) * (N - 4));
          if (owns(s, x, y) && landNearWater(s, x, y) && freeSite(s, x, y, 8)) {
            const o = addInd(s, type, x, y);
            ev(s, 'info', `A new ${IND[type].name.toLowerCase()} has opened: ${o.name}.`, x, y);
            s.dirty.objects = true;
            break;
          }
        }
      }
      // Production cached the old service areas before growth. Radius changes and new
      // settlements or industries must take effect before the next ship loads.
      s.catchCache.clear();
      // milestones
      while (s.milestone < MILESTONES.length && s.delivered >= MILESTONES[s.milestone].at) {
        const m = MILESTONES[s.milestone++];
        s.money += m.grant;
        L.grants = (L.grants || 0) + m.grant;
        (s.msLog || (s.msLog = [])).push({
          title: m.title,
          at: m.at,
          month: s.month,
          playSec: Math.round(s.playSec || 0),
        });
        ev(
          s,
          'good',
          `Milestone: ${m.title} (${m.at.toLocaleString('en-US')} units delivered). Grant $${m.grant.toLocaleString('en-US')}. Unlocked: ${m.unlocks}.`,
        );
      }
      closeBooks(s, L);
      s.history[s.history.length - 1].net = Math.round(L.net);
      newRequests(s);
      piratesMonthly(s);
      const nextSeason = Math.floor(((((s.month + 1) % 12) + 1) % 12) / 3);
      if (nextSeason !== season(s))
        ev(
          s,
          'info',
          [
            'Winter: a quarter fewer passengers, half the food, and towns grow faster with fuel.',
            'Spring: output is back to normal, apart from food at 90%.',
            'Summer: 45% more passengers.',
            'Autumn: the harvest is in, so farms ship 70% more food.',
          ][nextSeason],
        );
      rivalsMonthly(s);
      rivalGuards(s);
      ensureChains(s);
      for (const lk of s.locks || []) {
        lk.lastPasses = lk.passes - (lk.passes0 || 0);
        lk.passes0 = lk.passes;
      }
      checkChallenges(s);
      checkScenario(s);
      // money trouble
      {
        const was = fuelPrice(s),
          now = fuelPrice(s, s.month + 1);
        if (was <= 1.25 && now > 1.25)
          ev(
            s,
            'warn',
            'Fuel is dear: a quarter over its usual price. Ships sent slowly burn little more than half as much for the same distance, which pays wherever more of them call than the cargo needs (Routes › Orders).',
          );
        else if (was >= 0.8 && now < 0.8)
          ev(s, 'info', 'Fuel is cheap: a fifth under its usual price. A fast pace costs less than usual.');
      }
      if (s.month + 1 === GENTLE_MONTHS - 6)
        ev(
          s,
          'warn',
          'The gentle start ends in six months. Over the following year starter ships lose their 40% discount, running costs lose their 30% discount, loan interest starts, cargo left waiting over a month is charged for, income tax begins and the bank can take a company that owes more than it lends.',
        );
      if (s.month + 1 === GENTLE_MONTHS)
        ev(
          s,
          'info',
          'The gentle start is over. Discounts and interest-free borrowing fade out over the next 12 months, and pirates may take to the sea: coast guard ships are in the dock.',
        );
      if (s.sandbox) {
        if (s.books) s.books.capital += Math.max(0, SANDBOX_MONEY - s.money); // topped up by its owner
        s.money = Math.max(s.money, SANDBOX_MONEY);
        s.negMonths = 0;
      } else if (s.money < 0 && gentle(s)) {
        s.negMonths = 0;
        ev(
          s,
          'warn',
          'The company is in the red. During the gentle start the bank waits, but borrow or sell a ship before it ends.',
        );
      } else if (s.money < 0) {
        // the bank waits only while what is left to borrow would cover the debt, whether or not the loan has been taken out
        const credit = Math.max(0, creditLimit(s) - s.loan);
        if (-s.money <= credit) {
          s.negMonths = 0;
          ev(s, 'bad', 'The company is in the red. Borrow from the bank in the Finance panel, or sell a ship.');
        } else {
          s.negMonths++;
          if (s.negMonths >= 3) {
            endGame(s, 'bank');
            ev(
              s,
              'bad',
              'The company has been in the red for three months by more than the bank will lend. The bank has taken the fleet.',
            );
          } else
            ev(
              s,
              'bad',
              `$${Math.round(-s.money).toLocaleString('en-US')} in the red, and the bank will lend only $${credit.toLocaleString('en-US')} more: ${3 - s.negMonths} month${3 - s.negMonths === 1 ? '' : 's'} before it takes the fleet. Sell ships or close losing routes.`,
            );
        }
      } else s.negMonths = 0;
      if (!s.gameOver) endingsMonthly(s);
      siltMonth(s);
      s.month++;
      for (const sh of s.ships) if (sh.charter && sh.charter.until <= s.month) endCharter(s, sh);
      if (coastalOn(s, 'erosion') && s.month === ERODE_FROM - 1)
        ev(
          s,
          'warn',
          'From January the sea starts wearing away the coast. Each January stretches of exposed shore are marked, to be lost a year later unless a seawall guards them. The Coastal change overlay shows them.',
        );
      if (s.month % 12 === 0) {
        const n = s.routes.reduce((a, r) => a + oldShips(s, r.id).length, 0);
        if (n)
          ev(
            s,
            'info',
            `${n} of your ships ${n === 1 ? 'is' : 'are'} ten years old or more, and cost${n === 1 ? 's' : ''} more to run each year. Routes › Renew trades old ships in for new ones.`,
          );
      }
      erosionYear(s);
      if (s.month % 12 === 0 && s.month >= ERODE_FROM) defencesYear(s);
      updateIce(s);
      if (coastOf(s) === 'ice' && s.month % 12 === 10 && s.month >= 10)
        ev(
          s,
          'warn',
          'The ice comes in December: rivers, lakes and shallow water freeze until April, and ships caught in them wait for the thaw. Deep water stays open.',
        );
      // the cash history records the closing balance, after the month's grants, refunds and interest are all posted
      const h = s.history[s.history.length - 1];
      if (h && h.m === s.month - 1) h.money = Math.round(s.money);
      ev(s, 'month', 'autosave');
    }
    // ---------------------------------------------------------------- rival lines
    // Rivals appear after the gentle start. Each estimates a service's monthly profit before starting it and keeps
    // it for at least two years. A service runs between two of your terminals, where the rival pays you a dock fee
    // per call, or from a terminal the rival builds beside a producer you have not reached. High fees put rivals off.
    const RIVALS = [
      { name: 'Bluefin Lines', color: '#364fc7' },
      { name: 'Northstar Freight', color: '#5c940d' },
      { name: 'Cormorant & Co', color: '#862e9c' },
      { name: 'Kittiwake Shipping', color: '#0b7285' },
      { name: 'Ironside Bulk', color: '#495057' },
      { name: 'Albatross Global', color: '#a61e4d' },
    ];
    // Competition grows with the company: a level is reached when units delivered, passengers carried or company
    // value passes its threshold, whichever comes first. Levels never drop once reached.
    const PRESSURE = [
      {
        units: 0,
        pax: 0,
        value: 0,
        name: 'Local lines',
        rivals: 3,
        services: 3,
        every: RIVAL_EVERY,
        extraShips: 0,
        pull: 1,
      },
      {
        units: 250000,
        pax: 250000,
        value: 500000,
        name: 'Regional competition',
        rivals: 4,
        services: 4,
        every: 3,
        extraShips: 0,
        pull: 1.1,
      },
      {
        units: 500000,
        pax: 500000,
        value: 750000,
        name: 'National carriers',
        rivals: 5,
        services: 5,
        every: 3,
        extraShips: 1,
        pull: 1.2,
      },
      {
        units: 1000000,
        pax: 1000000,
        value: 1000000,
        name: 'Global giants',
        rivals: 6,
        services: 6,
        every: 2,
        extraShips: 1,
        pull: 1.35,
      },
    ];
    function companySize(s) {
      return { units: s.delivered, pax: (s.cargoTotals && s.cargoTotals.pax) || 0, value: companyValue(s) };
    }
    function reached(s, P) {
      const z = companySize(s);
      return z.units >= P.units || z.pax >= P.pax || z.value >= P.value;
    }
    function pressure(s) {
      return PRESSURE[Math.min(PRESSURE.length - 1, s.pressure || 0)];
    }
    function pressureLevel(s) {
      let lv = 0;
      while (lv + 1 < PRESSURE.length && reached(s, PRESSURE[lv + 1])) lv++;
      return lv;
    }
    function checkPressure(s) {
      const lv = Math.max(s.pressure || 0, pressureLevel(s));
      for (let k = (s.pressure || 0) + 1; k <= lv; k++) {
        const P = PRESSURE[k];
        ev(
          s,
          'warn',
          `${P.name}: your company has passed ${P.units.toLocaleString('en-US')} units, ${P.pax.toLocaleString('en-US')} passengers or $${P.value.toLocaleString('en-US')} in value, so more rival lines will compete with you. Up to ${P.rivals} rival lines may run ${P.services} services each, looking for new ones every ${P.every} months${P.extraShips ? ' with an extra ship on each' : ''}, and they win ${Math.round((P.pull - 1) * 100)}% more of any shared cargo.`,
        );
      }
      s.pressure = lv;
    }
    const DOCK_FEES = [
      { name: 'Low', call: 100, share: 0.02 },
      { name: 'Standard', call: 250, share: 0.05 },
      { name: 'High', call: 600, share: 0.12 },
    ];
    function routeOf(s, sh) {
      if (!sh.owner) return routeById(s, sh.route);
      const rv = s.rivals.find(r => r.id === sh.owner);
      return rv ? rv.routes.find(r => r.id === sh.route) || null : null;
    }
    function rivalShipType(s, a, b, kind) {
      const d = Math.min(a.berthDepth, b.berthDepth);
      if (kind === 'pax') return d >= NEED[2] ? 'coastferry' : 'riverferry';
      return d >= NEED[2] ? 'coaster' : 'barge';
    }
    // monthly supply of a cargo at a terminal's catchment (or a would-be terminal's)
    function supplyRate(s, cat, c) {
      if (c === 'pax') return cat.towns.reduce((a, t) => a + (t.pop / PAX_PER) * DPM, 0);
      return cat.inds.reduce(
        (a, o) => a + (IND[o.type].makes === c ? (IND[o.type].base ? o.prod : o.lastMade || 0) : 0),
        0,
      );
    }
    function wants(cat, c) {
      if (c === 'pax') return cat.towns.length > 0;
      if (TOWN_CARGO.includes(c) && cat.towns.length) return true;
      return cat.inds.some(o => (IND[o.type].accepts || []).includes(c));
    }
    // the monthly profit a rival expects from a service, from supply, distance, ship capacity, running costs and fees
    // The most a rival service between a and b could make, from the straight-line (octile) distance between the berths:
    // no course is shorter, and a longer one carries no more and pays no less in fees, so when even this is nothing the
    // pair is passed over without a search for its course. (The estimate's other terms do not depend on the course.)
    function rivalBound(s, a, ca, b, cb, type, ba, bb) {
      const ax = ba % N,
        ay = (ba / N) | 0,
        bx = bb % N,
        by = (bb / N) | 0,
        dx = Math.abs(ax - bx),
        dy = Math.abs(ay - by);
      return rivalEstimate(s, a, ca, b, cb, type, Math.max(dx, dy) + 0.414 * Math.min(dx, dy), true);
    }
    function rivalEstimate(s, a, ca, b, cb, type, len, bound) {
      const S = SHIPS[type],
        n = type === 'riverferry' || type === 'barge' ? 2 : 1;
      const legs = (n * DPM * TPD * S.speed * 0.75) / Math.max(8, len),
        cap = legs * S.cap;
      const d = Math.max(4, dist(a.x, a.y, b.x, b.y)),
        shared = t => (t && !t.owner && !t.builtin && s.routes.some(r => r.stops.includes(t.id)) ? 0.5 : 1);
      let rev = 0;
      for (const c of S.carries) {
        if (wants(cb, c)) rev += Math.min(cap / 2, supplyRate(s, ca, c) * 0.8 * shared(a)) * CARGO[c].rate * d;
        if (wants(ca, c)) rev += Math.min(cap / 2, supplyRate(s, cb, c) * 0.8 * shared(b)) * CARGO[c].rate * d;
      }
      const run = n * shipRun(s, S, null);
      if (bound) return rev - run;
      const f = DOCK_FEES[s.dockFee == null ? 1 : s.dockFee],
        feeT = t => (t && !t.owner && !t.builtin ? 1 : 0);
      const fees = (legs / 2) * (feeT(a) + feeT(b)) * f.call + (rev * f.share * (feeT(a) + feeT(b))) / 2;
      return rev - fees - run;
    }
    // What a route should earn in a month, before production grows: supply in reach, ship capacity, time at sea
    // (late cargo pays less), running costs, pilots and the upkeep of its terminals. A planning aid, not a promise.
    // The expected time at anchor waiting for the tide on a course, in ticks, for a ship of draft d at speed v. Each
    // stretch of tidal water costs one wait for a tide high enough for its shallowest water (water only spring tides
    // cover can cost days); a stretch too long to cross while the tide stays up costs a further wait for each high
    // water it takes.
    function tideWait(s, p, d, v) {
      let total = 0,
        r = 0,
        len = 0;
      const end = () => {
        if (r <= 0) return;
        const q = cycleShare(Math.min(1, r), 1),
          up = q * TIDE_PERIOD,
          cross = len / (v || 0.3);
        total += waitOnce(r) + (up > 0 ? Math.max(0, cross / up - 1) * (TIDE_PERIOD - up) : 0);
        r = 0;
        len = 0;
      };
      for (let k = 0; k < p.length; k++) {
        const i = p[k],
          need = s.rapid[i] ? 0 : NEED[d] - s.depth[i];
        if (need <= 0) {
          end();
          continue;
        }
        r = Math.max(r, need / (TIDE_MAX * ampAt(s, i)));
        len += k && p[k - 1] % N !== i % N && ((p[k - 1] / N) | 0) !== ((i / N) | 0) ? 1.414 : 1;
      }
      end();
      return total;
    }
    // the share of a tide cycle, whose high water is a share m of the spring tide's, with water enough for a share r
    function cycleShare(r, m) {
      return m <= r ? 0 : 1 - Math.acos(clamp(1 - (2 * r) / m, -1, 1)) / Math.PI;
    }
    function waitOnce(r) {
      r = Math.min(1, r);
      const cycle = m => (Math.pow(1 - cycleShare(r, m), 2) * TIDE_PERIOD) / 2;
      if (r <= NEAP) return cycle((1 + NEAP) / 2);
      // spring tides only: the share of the lunar half-cycle when high water is enough
      const f = Math.acos(clamp((2 * (r - NEAP)) / (1 - NEAP) - 1, -1, 1)) / Math.PI;
      return (Math.pow(1 - f, 2) * LUNAR_HALF * TPD) / 2 + cycle(1);
    }
    // What a producer or town makes in a month that your other routes do not already take. A route remembers what it took from
    // each last month (`lastTook`); one too new to have a month behind it is counted for what its ships could take.
    const YOUNG = 2;
    function leftFor(s, o, c, made, own) {
      let left = made;
      for (const r of s.routes || []) {
        if (own && r.id === own.id) continue;
        const took = (r.lastTook && r.lastTook[o.id]) || 0;
        if (took || s.month - (r.created || 0) >= YOUNG) {
          left -= took;
          continue;
        }
        const S = SHIPS[r.shipType];
        if (!S.carries.includes(c)) continue;
        const n = s.ships.filter(x => x.route === r.id && !x.charter).length;
        if (
          !n ||
          !r.stops.some(id =>
            (q => q && [...catchment(s, q).towns, ...catchment(s, q).inds].includes(o))(termById(s, id)),
          )
        )
          continue;
        const lap = (r.len || 60) / S.speed + r.stops.length * (TPD * 0.8 + S.cap / 40);
        left -= Math.min(made, (S.cap * n * TPD * DPM) / lap);
      }
      return Math.max(0, left);
    }
    function supplyLeft(s, cat, c, own) {
      const k = seasonMult(s, c) * fareDraw(s, c);
      if (c === 'pax')
        return cat.towns.reduce(
          (a, t) => a + leftFor(s, t, c, (t.pop / (own === MAP ? PAX_PER_MAP : PAX_PER)) * DPM * k, own),
          0,
        );
      return cat.inds.reduce(
        (a, o) =>
          a + (IND[o.type].makes === c ? leftFor(s, o, c, (IND[o.type].base ? o.prod : o.lastMade || 0) * k, own) : 0),
        0,
      );
    }
    // `own`: the route this is an estimate of, when it is already sailing, so that what it carries now is not counted
    // against it
    function estimateRoute(s, stops, type, ships, own) {
      if (!hasOwn(SHIPS, type)) return null;
      const S = SHIPS[type],
        n = Math.max(1, Math.round(+ships || 1)),
        terms = stops.map(x => (typeof x === 'object' ? x : termById(s, x)));
      if (terms.length < 2 || terms.some(t => !t || t.berth < 0)) return null;
      const legs = [];
      let roundTicks = 0;
      for (let k = 0; k < terms.length; k++) {
        const a = terms[k],
          b = terms[(k + 1) % terms.length],
          p = findPath(s, a.berth, b.berth, S.draft);
        if (!p) return { ok: false, msg: `No channel from ${a.name} to ${b.name} for ${aName(S)}` };
        const len = pathLength(p),
          ticks = len / S.speed + TPD * 0.8 + S.cap / 40 + tideWait(s, p, S.draft, S.speed);
        legs.push({ a, b, len, days: ticks / TPD });
        roundTicks += ticks;
      }
      const rounds = (n * TPD * DPM) / roundTicks,
        gap = roundTicks / TPD / n, // days between sailings
        cat = terms.map(t => catchment(s, t));
      let income = 0,
        onboard = 0,
        demurrage = 0;
      const carried = {},
        left = {}; // what keeps, and would be left on the quay for want of room
      // one hold shared by every cargo, as in loading: each leg carries at most the ship's capacity a month, and a cargo
      // takes room on every leg it rides until it is unloaded
      const room = legs.map(() => S.cap * rounds);
      for (let k = 0; k < terms.length; k++) {
        const loads = [];
        for (const c of S.carries) {
          if (!supplies(s, terms[k], c)) continue;
          // some of the passengers and fish are gone before a ship comes for them
          const supply = supplyLeft(s, cat[k], c, own) / (own === MAP ? 1 : 1 + ((SPOIL[c] || 0) * gap) / 2);
          if (!supply) continue;
          // the cargo rides to the next stop that takes it
          let days = 0;
          const rides = [];
          for (let j = 1; j < terms.length; j++) {
            const li = (k + j - 1) % terms.length;
            days += legs[li].days;
            rides.push(li);
            const u = terms[(k + j) % terms.length];
            if (u.id !== terms[k].id && accepts(s, u, c)) {
              const d = Math.max(4, dist(terms[k].x, terms[k].y, u.x, u.y));
              loads.push({ c, supply, d, days, rides, worth: CARGO[c].rate * d });
              break;
            }
          }
        }
        if (own !== MAP) loads.sort((a, b) => b.worth - a.worth); // as a ship loads: the best paid first
        for (const { c, supply, d, days, rides } of loads) {
          const amt = Math.max(0, Math.min(supply, ...rides.map(li => room[li])));
          if (!hasOwn(SPOIL, c) && supply - amt >= 1) {
            left[c] = (left[c] || 0) + supply - amt;
            // a quay that fills keeps its cargo for as many months as it holds more than one of loading
            const hold = terms[k].limit || (terms[k].waiting ? TERM_HOLD : QUAY_START);
            if (own !== MAP && supply - amt > supply * 0.05 && hold > amt && !terms[k].builtin)
              demurrage += hold * DEMURRAGE;
          }
          if (amt <= 0) continue;
          for (const li of rides) room[li] -= amt;
          const late = Math.max(0.25, 1 - Math.max(0, days - CARGO[c].fast) * 0.02);
          income += amt * CARGO[c].rate * d * late * fareOf(s).pay * (c === 'pax' ? S.premium || 1 : 1);
          if (c === 'pax') onboard += amt * onboardSpend(S, d, 1);
          carried[c] = (carried[c] || 0) + amt;
        }
      }
      const run = shipRun(s, S, null) * runMult(s) * n,
        pilots = PILOT_FEE[S.draft] * rounds * terms.length;
      const upkeep = [...new Set(terms)].reduce((a, t) => a + (t.builtin || t.owner ? 0 : termUpkeep(t)), 0); // the same sum the monthly accounts charge
      return {
        ok: true,
        income: Math.round(income + onboard),
        onboard: Math.round(onboard),
        run: Math.round(run),
        pilots: Math.round(pilots),
        upkeep,
        demurrage: Math.round(demurrage * demurrageEase(s)),
        demurrageLater: Math.round(demurrage), // the same once it is charged in full
        profit: Math.round(income + onboard - run - pilots - upkeep - demurrage * demurrageEase(s)),
        // each ship's round trip, whatever the fleet; more ships sail more often, not faster: sailings are this far apart
        roundDays: roundTicks / TPD,
        intervalDays: roundTicks / TPD / n,
        ships: n,
        legs: legs.map(L => ({ from: L.a.name, to: L.b.name, days: L.days })),
        carried,
        left,
      };
    }
    // What one more ship on a route would add to its profit a month
    function nextShip(s, r) {
      const n = s.ships.filter(x => x.route === r.id && !x.charter).length,
        now = n ? estimateRoute(s, r.stops, r.shipType, n, r) : null,
        next = estimateRoute(s, r.stops, r.shipType, n + 1, r);
      if (!next || !next.ok || (n && (!now || !now.ok))) return null;
      return next.profit - (now ? now.profit : -next.upkeep);
    }
    // The cheapest water to dredge so that a ship can sail a route it cannot now: the tiles, the way through, what they cost, and whether deep
    // dredging is still locked. Null when no dredging on your land would do it.
    function channelPlan(s, stops, type) {
      if (!hasOwn(SHIPS, type)) return null;
      const S = SHIPS[type],
        level = S.draft === 3 ? 3 : 2,
        D = DREDGE[level],
        path = [], // the whole way of each leg that had no channel, to show on the map
        tiles = new Map();
      if (S.draft < 2) return null;
      for (let k = 0; k < stops.length; k++) {
        const a = termById(s, stops[k]),
          b = termById(s, stops[(k + 1) % stops.length]);
        if (!a || !b || a.berth < 0 || b.berth < 0) return null;
        if (findPath(s, a.berth, b.berth, S.draft)) continue;
        const way = cheapestCut(s, a.berth, b.berth, S.draft, level, tiles);
        if (!way) return null;
        for (const i of way.cut) tiles.set(i, true);
        path.push(...way.path.reverse());
      }
      const list = [...tiles.keys()].map(i => [i % N, (i / N) | 0]);
      return {
        tiles: list,
        path,
        n: list.length,
        level,
        cost: dredgePlan(s, list, level).cost,
        locked: !unlockedAt(s, D.unlock),
      };
    }
    // Dijkstra over the four sides of each tile: water deep enough costs next to nothing, water that could be dredged costs
    // its price. Returns the tiles to dredge and the way.
    function cheapestCut(s, from, to, draft, level, dug) {
      const cost = new Float64Array(N * N).fill(Infinity),
        back = new Int32Array(N * N).fill(-1),
        heap = [[0, from]],
        price = DREDGE[level].cost;
      cost[from] = 0;
      const push = e => {
        let i = heap.push(e) - 1;
        while (i > 0) {
          const p = (i - 1) >> 1;
          if (heap[p][0] <= heap[i][0]) break;
          [heap[p], heap[i]] = [heap[i], heap[p]];
          i = p;
        }
      };
      const pop = () => {
        const top = heap[0],
          last = heap.pop();
        if (heap.length) {
          heap[0] = last;
          for (let i = 0; ;) {
            const l = 2 * i + 1;
            if (l >= heap.length) break;
            const m = l + 1 < heap.length && heap[l + 1][0] < heap[l][0] ? l + 1 : l;
            if (heap[i][0] <= heap[m][0]) break;
            [heap[i], heap[m]] = [heap[m], heap[i]];
            i = m;
          }
        }
        return top;
      };
      while (heap.length) {
        const [c, i] = pop();
        if (c > cost[i]) continue;
        if (i === to) break;
        const x = i % N,
          y = (i / N) | 0;
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ]) {
          const X = x + dx,
            Y = y + dy;
          if (!inMap(X, Y)) continue;
          const q = idx(X, Y);
          let w;
          if (s.rapid[q] === 1 || (s.rapid[q] === 2 && draft > LOCK.maxDraft)) continue;
          if (wetMax(s, q, draft) || dug.has(q)) w = 1;
          else if (
            (s.depth[q] > 0.2 || s.dredged[q] > 0) &&
            !s.occ[q] &&
            !(s.stack && s.stack[q]) &&
            owns(s, X, Y) &&
            !buildingBeside(s, X, Y)
          )
            w = s.dredged[q] >= level ? price / 2 : price;
          else continue;
          if (c + w < cost[q]) {
            cost[q] = c + w;
            back[q] = i;
            push([c + w, q]);
          }
        }
      }
      if (cost[to] === Infinity) return null;
      const cut = [],
        path = [];
      for (let i = to; i >= 0; i = back[i]) {
        path.push(i);
        if (!wetMax(s, i, draft) && !dug.has(i)) cut.push(i);
      }
      return { cut, path };
    }
    // digs what channelPlan found, all or nothing
    function digRoute(s, stops, type) {
      const plan = channelPlan(s, stops, type);
      if (!plan || !plan.n) return fail('No dredging on your land would open a channel there');
      return dredge(s, plan.tiles, plan.level);
    }
    // where a service runs, for remembering it: a terminal's berth, or for a rival's own terminal the producer it was
    // built beside (a later attempt may put its terminal on a tile next to the old one)
    function placeOf(t) {
      return t.owner && t.serves != null ? -1 - t.serves : t.berth;
    }
    // whether the lines are still shunning a service between these two places (and forget those whose time is up)
    function shunned(s, b1, b2) {
      if (!s.rivalShun || !s.rivalShun.length) return false;
      s.rivalShun = s.rivalShun.filter(e => e[2] > s.month);
      const lo = Math.min(b1, b2),
        hi = Math.max(b1, b2);
      return s.rivalShun.some(e => e[0] === lo && e[1] === hi);
    }
    // A route nobody has put a ship or a berth into for three years. Rivals go for it first, and take more of what waits at
    // its stops.
    const NEGLECT = 36,
      NEGLECT_WATCHED = 12;
    // rivals watch a company its shareholders are unhappy with: a year is enough then
    const neglectAfter = s => ((s.flatYears || 0) >= FLAT.warn[0] ? NEGLECT_WATCHED : NEGLECT);
    function neglected(s, r) {
      return s.month - Math.max(r.touched || 0, r.created || 0, s.rulesFrom || 0) >= neglectAfter(s);
    }
    function neglectedStop(s, t) {
      const rs = s.routes.filter(r => r.stops.includes(t.id));
      return freePlay(s) && rs.length > 0 && rs.every(r => neglected(s, r));
    }
    function rivalCandidates(s) {
      const mine = s.terms.filter(t => !t.builtin && t.type !== 'depot');
      const out = [];
      for (const a of mine)
        for (const b of mine) {
          if (a.id >= b.id || a.type !== b.type) continue;
          const ca = catchment(s, a),
            cb = catchment(s, b);
          if (ca.towns.some(t => cb.towns.includes(t)) || ca.inds.some(o => cb.inds.includes(o))) continue; // same place: no trade between them
          if (s.rivals.some(rv => rv.routes.some(r => r.stops.includes(a.id) && r.stops.includes(b.id)))) continue;
          if (shunned(s, placeOf(a), placeOf(b))) continue; // tried and lost money not long ago
          const kind = a.type === 'paxterm' ? 'pax' : 'cargo';
          const type = rivalShipType(s, a, b, kind),
            S = SHIPS[type];
          if (rivalBound(s, a, ca, b, cb, type, a.berth, b.berth) <= 0) continue; // cannot pay, whatever the course
          const p = findPath(s, a.berth, b.berth, S.draft);
          if (!p) continue;
          const len = pathLength(p);
          if (len < 8) continue;
          const profit = rivalEstimate(s, a, ca, b, cb, type, len);
          const easy = neglectedStop(s, a) && neglectedStop(s, b);
          if (profit > 0) out.push({ a, b, type, len, score: easy ? profit * 2 : profit, easy });
        }
      return out.sort((x, y) => y.score - x.score);
    }
    // a site for a rival's own terminal: beside a producer that no terminal reaches yet
    function rivalSites(s) {
      const out = [];
      const reached = o => s.terms.some(t => !t.builtin && t.type === 'cargoterm' && catchment(s, t).inds.includes(o));
      for (const o of s.inds) {
        const D = IND[o.type];
        if (!D.base || D.offshore || reached(o) || !owns(s, o.x, o.y)) continue;
        let site = null;
        for (let r = 1; r <= 4 && !site; r++)
          for (let dy = -r; dy <= r && !site; dy++)
            for (let dx = -r; dx <= r && !site; dx++) {
              const x = o.x + dx,
                y = o.y + dy;
              if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
              if (
                !inMap(x, y) ||
                !owns(s, x, y) ||
                s.depth[idx(x, y)] > -0.2 ||
                s.occ[idx(x, y)] ||
                s.terms.some(t => t.x === x && t.y === y)
              )
                continue;
              const b = berthFor(s, x, y);
              if (b >= 0) site = { x, y, berth: b, depth: s.depth[b] };
            }
        if (!site) continue;
        const ca = { towns: [], inds: [o] };
        for (const b of s.terms) {
          if (b.type !== 'cargoterm' || b.builtin) continue;
          const cb = catchment(s, b);
          if (!wants(cb, D.makes) || shunned(s, -1 - o.id, placeOf(b))) continue;
          const fake = { x: site.x, y: site.y, berthDepth: site.depth },
            type = rivalShipType(s, fake, b, 'cargo'),
            S = SHIPS[type];
          if (rivalBound(s, fake, ca, b, cb, type, site.berth, b.berth) - BUILD.cargoterm.upkeep <= 0) continue;
          const p = findPath(s, site.berth, b.berth, S.draft);
          if (!p) continue;
          const len = pathLength(p);
          if (len < 8) continue;
          const profit = rivalEstimate(s, fake, ca, b, cb, type, len) - BUILD.cargoterm.upkeep;
          if (profit > 0) out.push({ site, ind: o, b, type, len, score: profit });
        }
      }
      return out.sort((x, y) => y.score - x.score);
    }
    function rivalTerminal(s, rv, site) {
      const t = {
        id: s.nextId++,
        type: 'cargoterm',
        owner: rv.id,
        x: site.x,
        y: site.y,
        berth: site.berth,
        berthDepth: s.depth[site.berth],
        berths: 1,
        deep: false,
        waiting: {},
        name: termName(s, 'cargoterm', site.x, site.y).replace(/ Docks/, ' ' + rv.name.split(' ')[0] + ' Docks'),
        docked: [],
        queue: [],
        moved: {},
      };
      s.terms.push(t);
      s.catchCache.clear();
      s.dirty.objects = true;
      s.dirty.tiles.add(idx(site.x, site.y));
      rv.money -= BUILD.cargoterm.cost;
      return t;
    }
    function rivalsMonthly(s) {
      if (!s.rivals) s.rivals = [];
      for (const rv of s.rivals) {
        for (const r of [...rv.routes]) {
          r.months = (r.months || 0) + 1;
          r.lastIncome = r.income;
          r.yearProfit = ((r.yearProfit || 0) * 11) / 12 + (r.income - r.cost);
          pushMonth(r, r.income - r.cost);
          r.income = 0;
          r.cost = 0;
          // a rival commits to a service for two years, then closes it if it lost money over the past year
          if (r.months >= RIVAL_COMMIT && trailingYear(r) < 0) {
            // the lines remember it, by the places it ran between, so no line opens the same losing service again for
            // ten years
            const bs = r.stops
              .map(id => termById(s, id))
              .filter(Boolean)
              .map(placeOf);
            if (bs.length === 2)
              (s.rivalShun || (s.rivalShun = [])).push([
                Math.min(bs[0], bs[1]),
                Math.max(bs[0], bs[1]),
                s.month + RIVAL_SHUN,
              ]);
            removeRivalShips(s, sh => sh.route === r.id && sh.owner === rv.id);
            rv.routes.splice(rv.routes.indexOf(r), 1);
            ev(s, 'good', `${rv.name} has closed its ${r.name} service: it was losing money.`);
          }
        }
        // its own terminals close when no service uses them, its own or another line's (rivals call at each other's)
        for (const t of s.terms.filter(t => t.owner === rv.id))
          if (!s.rivals.some(v => v.routes.some(r => r.stops.includes(t.id)))) {
            s.terms.splice(s.terms.indexOf(t), 1);
            dropPost(s, t.id);
            s.catchCache.clear();
            s.dirty.objects = true;
            s.dirty.tiles.add(idx(t.x, t.y));
          }
        rv.lastDelivered = rv.monthDelivered || 0;
        rv.monthDelivered = 0;
      }
      s.lastFees = s.last ? s.last.fees || 0 : 0;
      const early = s.scenario && s.scenario.id === 'leader' && s.month >= 6;
      if (!(gentle(s) && !early)) checkPressure(s);
      const P = pressure(s);
      if ((gentle(s) && !early) || s.month % P.every !== 0) return;
      const mineShips = s.ships.length;
      const lv = s.pressure || 0,
        cap = (2 + Math.floor(mineShips / 6) + Math.floor(ownedArea(s))) * (1 + lv * 0.5) + lv * 3; // each level adds ships on top of the scaled cap
      if (s.rivalShips.length >= cap * 2) return;
      const fee = DOCK_FEES[s.dockFee == null ? 1 : s.dockFee];
      if (fee.share >= 0.12 && rnd(s) < 0.6) return; // high fees put most rivals off
      // a new line arrives once every line already here runs two services; otherwise the smallest line grows
      const open = s.rivals.filter(x => x.routes.length < P.services).sort((a, b) => a.routes.length - b.routes.length);
      let rv =
        s.rivals.length < Math.min(P.rivals, RIVALS.length) && open.every(x => x.routes.length >= 2) ? null : open[0];
      if (!rv && s.rivals.length < Math.min(P.rivals, RIVALS.length)) {
        const R = RIVALS[s.rivals.length];
        rv = {
          id: -(s.rivals.length + 1),
          name: R.name,
          color: R.color,
          routes: [],
          money: RIVAL_CAPITAL * (1 + (s.pressure || 0)),
          delivered: 0,
          monthDelivered: 0,
          lastDelivered: 0,
        };
        s.rivals.push(rv);
      }
      if (!rv) return;
      // the best of a service between existing terminals and one from a new terminal of its own
      const cand = rivalCandidates(s),
        sites = rv.money >= BUILD.cargoterm.cost + 50000 ? rivalSites(s) : [];
      let pick =
        cand[0] && (!sites[0] || cand[0].score >= sites[0].score * 0.8)
          ? cand[Math.floor(rnd(s) * Math.min(2, cand.length))]
          : null;
      if (!pick && sites[0]) {
        const st = sites[0],
          own = rivalTerminal(s, rv, st.site);
        own.serves = st.ind.id;
        pick = { a: own, b: st.b, type: st.type, len: st.len, score: st.score, own: true };
      }
      if (!pick) return;
      const r = {
        id: s.nextId++,
        owner: rv.id,
        stops: [pick.a.id, pick.b.id],
        shipType: pick.type,
        name: shortName(pick.a) + ' – ' + shortName(pick.b),
        income: 0,
        cost: 0,
        lastIncome: 0,
        yearProfit: 0,
        months: 0,
        fee: s.dockFee == null ? 1 : s.dockFee,
        len: pick.len,
        expect: Math.round(pick.score),
        hist: [],
      };
      rv.routes.push(r);
      const n = (pick.type === 'riverferry' || pick.type === 'barge' ? 2 : 1) + P.extraShips;
      // the ships start at alternate ends of the service, each at the stop it is recorded at, in a berth if one is free
      // (else in the queue like any arrival); a third ship waits three days before its first sailing
      for (let k = 0; k < n; k++) {
        const S = SHIPS[pick.type],
          at = k % 2 ? pick.b : pick.a,
          b = at.berth,
          id = s.nextId++,
          free = at.docked.length < at.berths && !at.queue.length;
        s.rivalShips.push({
          id,
          owner: rv.id,
          type: pick.type,
          name: rv.name + ' ' + S.name.toLowerCase(),
          route: r.id,
          si: k % 2,
          state: free ? 'dock' : 'queue',
          dock: 2 + Math.floor(k / 2) * TPD * 3,
          path: null,
          pi: 0,
          t: 0,
          cargo: [],
          wait: 0,
          income: 0,
          cost: 0,
          trips: 0,
          x: (b % N) + 0.5,
          y: ((b / N) | 0) + 0.5,
          hd: 0,
        });
        if (free) at.docked.push(id);
        else at.queue.push(id);
      }
      const f = DOCK_FEES[s.dockFee == null ? 1 : s.dockFee];
      if (pick.own)
        ev(
          s,
          'warn',
          `${rv.name} has built its own terminal, ${pick.a.name}, and runs ${aName(SHIPS[pick.type])} from it to ${pick.b.name}. Cargo there now splits between you by how often each of you calls and what you charge.`,
          pick.a.x,
          pick.a.y,
        );
      else
        ev(
          s,
          'warn',
          `${rv.name} has started ${aName(SHIPS[pick.type])} service between ${pick.a.name} and ${pick.b.name}. It competes for cargo at your terminals and pays you $${f.call} a call plus ${Math.round(f.share * 100)}% of its takings.${pick.easy ? ` It chose a route you have put nothing into for ${neglectAfter(s) === 12 ? 'a year' : 'three years'}, and takes more of what waits there. A new or renewed ship puts that right.` : ''}`,
          pick.a.x,
          pick.a.y,
        );
      s.dirty.objects = true;
    }
    function rivalsWeekly(s) {
      // running costs for rival ships, so a poor service eventually closes
      for (const sh of s.rivalShips || []) {
        const rv = s.rivals.find(r => r.id === sh.owner),
          r = rv && rv.routes.find(x => x.id === sh.route);
        const c = (shipRun(s, SHIPS[sh.type], null) * 7) / DPM;
        if (r) r.cost += c;
        if (rv) rv.money -= c;
      }
    }
    // ---------------------------------------------------------------- pirates and the coast guard
    // Each town keeps count of the harbour board requests missed for it, or for an industry near it. At three it turns to
    // piracy once the gentle start is over (the start of year 3): it sends out two pirate boats, and one more for every
    // year it stays at it, up to four. They raid loaded cargo ships within reach of the town, take their cargo and hold
    // the ship until it is bought back or a coast guard ship sinks its captor. Boarding a passenger ship for ransom is
    // rare: 1 in 10,000 of the passenger ships a pirate comes alongside. Pirate boats outrun most cargo ships, and run
    // from a coast guard ship that chases them: a cutter or patrol boat can catch them, a tender cannot. Meeting a town's
    // requests lowers its count; at zero its pirates give up and release what they hold. Sunk boats are rebuilt after
    // three months while the town is still at odds with the board.
    // Missed requests are not the only way to it, or a company that meets them would have the sea to itself: when no town has
    // been at it for a year (LAWLESS.calm), one that no ship of yours serves, on the water your cargo routes use, takes to
    // piracy by itself, with one boat and a second after a year. It has one grievance, so a request met there, or your ships
    // carrying its people, puts an end to it.
    // Coast guard ships patrol around a spot or are posted between up to three ports. One within reach of an attack
    // drives the pirates off, unless it fails: a tender half the time, a cutter one time in five, a patrol boat never. When it belongs to another line, the owner of the ship it protected pays that line 5% of
    // the ship's value and the cargo aboard (5% of the ship's value when it frees a held ship), the same way round for
    // the player and the rival lines. Rival lines post a coast guard ship only after pirates have taken one of their own.
    const PIRATE_AT = 3,
      PIRATE_WARN = 2,
      PIRATE_MAX = 9,
      PIRATE_BOATS = 2,
      PIRATE_BOATS_MAX = 4,
      LAWLESS = { calm: 12, chance: 0.25, boats: 1, most: 2 },
      PIRATE_REBUILD = 3;
    const PIRATE = { name: 'Pirate boat', draft: 1, speed: 0.55, sight: 12, range: 32, reach: 0.8, flee: 6 };
    const RANSOM_CHANCE = 1 / 10000,
      PROTECT_RANGE = 5,
      HELD_MOST = 360, // days a ship is held before it is let go
      SAFE_MONTHS = 12, // a ship bought back is left alone this long
      FORGIVE = 36, // months without another miss for a town to forget one
      PROTECT_SHARE = 0.05,
      GUARD_CONTACT = 1.2,
      RIVAL_BUYBACK_DAYS = 20,
      RIVAL_GUARD_WAIT = 3;
    // Coast guard ships, weakest first. Each time one tries to stop pirates (guarding a ship they attack, or catching
    // their boat) it fails with the chance `fail`. Rival lines cannot buy patrol boats (`playerOnly`), but a patrol boat
    // guards their ships like any other, and they pay the 5% fee when it saves one.
    const GUARDS = {
      tender: { name: 'Tender', draft: 1, speed: 0.45, sight: 8, price: 15000, run: 350, fail: 0.5, unlock: 0 },
      cutter: { name: 'Cutter', draft: 2, speed: 0.58, sight: 10, price: 40000, run: 900, fail: 0.2, unlock: 5000 },
      patrol: {
        name: 'Patrol boat',
        draft: 2,
        speed: 0.7,
        sight: 12,
        price: 120000,
        run: 3200,
        fail: 0,
        unlock: 25000,
        playerOnly: true,
      },
      // not a fighting ship: it keeps a lane open through the winter ice wherever it sails (ice coast only)
      icebreaker: {
        name: 'Icebreaker',
        draft: 1,
        speed: 0.45,
        sight: 0,
        price: 60000,
        run: 1400,
        fail: 1,
        unlock: 0,
        playerOnly: true,
        breaker: true,
        coasts: ['ice'],
      },
    };
    const ICE_LANE = { radius: 1.5, days: 30 }; // tiles within 1.5 of an icebreaker open, and freeze again a month after it last passed
    // opens the ice around (x, y) and keeps it open for a few days
    function breakIce(s, x, y) {
      if (!s.ice) return 0;
      if (!s.iceOpen) s.iceOpen = new Map();
      const until = s.tick + ICE_LANE.days * TPD,
        r = Math.ceil(ICE_LANE.radius);
      let n = 0;
      for (let dy = -r; dy <= r; dy++)
        for (let dx = -r; dx <= r; dx++) {
          const X = Math.floor(x) + dx,
            Y = Math.floor(y) + dy;
          if (!inMap(X, Y) || Math.hypot(X + 0.5 - x, Y + 0.5 - y) > ICE_LANE.radius + 0.5) continue;
          const i = idx(X, Y);
          if (s.ice[i]) {
            s.ice[i] = 0;
            s.dirty.ice = true;
            n++;
          }
          if (iceTile(s, i)) s.iceOpen.set(i, until);
        }
      return n;
    }
    // lanes freeze again once no icebreaker has passed for a few days
    function refreezeLanes(s) {
      if (!s.iceOpen || !s.iceOpen.size) return;
      if (!iceSeason(s)) {
        s.iceOpen.clear();
        return;
      }
      for (const [i, until] of s.iceOpen)
        if (s.tick >= until) {
          s.iceOpen.delete(i);
          if (iceTile(s, i) && !s.ice[i]) {
            s.ice[i] = 1;
            s.dirty.ice = true;
          }
        }
    }
    const ownerOf = sh => sh.owner || 0;
    const poss = name => (/s$/.test(name) ? name + "'" : name + "'s");
    function lineName(s, owner) {
      if (!owner) return s.companyName || 'you';
      const rv = (s.rivals || []).find(r => r.id === owner);
      return rv ? rv.name : 'a rival line';
    }
    function tileOf(o) {
      return idx(Math.max(0, Math.min(N - 1, Math.floor(o.x))), Math.max(0, Math.min(N - 1, Math.floor(o.y))));
    }
    // a boat chasing something keeps its course while it still ends within a tile of where it is aiming: a new search
    // only when the quarry has moved on, rather than every few ticks across the whole map
    function stillAims(b, to) {
      const p = b.path;
      if (!p || b.pi >= p.length - 1 || to < 0) return false;
      const e = p[p.length - 1];
      return Math.abs((e % N) - (to % N)) <= 1 && Math.abs(((e / N) | 0) - ((to / N) | 0)) <= 1;
    }
    function pathTo(s, from, to, d) {
      const p = astar(s, from, to, d);
      return p ? Array.from(p) : null;
    }
    // a new course from where a boat is now, part-way along its current leg, without jumping back to the middle of a tile
    function repath(s, b, to, d) {
      const p = b.path;
      if (p && b.pi < p.length - 1 && b.t > 0) {
        const rest = pathTo(s, p[b.pi + 1], to, d);
        if (rest) {
          b.path = [p[b.pi], ...rest];
          b.pi = 0;
          return true;
        }
      }
      b.path = pathTo(s, tileOf(b), to, d);
      b.pi = 0;
      b.t = 0;
      return !!b.path;
    }
    // moves a pirate or coast guard ship along its path, holding where the tide is too low, and updates its position
    function moveAlong(s, b, speed, d) {
      const p = b.path;
      b.px = b.x;
      b.py = b.y;
      if (!p || p.length < 2) return;
      let move = speed;
      while (move > 0 && b.pi < p.length - 1) {
        const a = p[b.pi],
          c = p[b.pi + 1];
        if (b.t === 0) {
          if (b.lockPass === a) b.lockPass = -1;
          if (!wetNow(s, c, d, !!(GUARDS[b.type] && GUARDS[b.type].breaker))) break;
          if (s.rapid[c] === 2 && b.lockPass !== c && !enterLock(s, b, c)) break; // locks take one boat at a time
          if (b.lockPass === c && s.tick < b.lockUntil) break;
        }
        const seg = a % N !== c % N && ((a / N) | 0) !== ((c / N) | 0) ? 1.414 : 1,
          left = (1 - b.t) * seg;
        if (move >= left) {
          move -= left;
          b.pi++;
          b.t = 0;
        } else {
          b.t += move / seg;
          move = 0;
        }
      }
      const i = Math.min(b.pi, p.length - 1),
        a = p[i],
        c = p[Math.min(i + 1, p.length - 1)];
      const ax = (a % N) + 0.5,
        ay = ((a / N) | 0) + 0.5,
        cx = (c % N) + 0.5,
        cy = ((c / N) | 0) + 0.5;
      b.x = ax + (cx - ax) * b.t;
      b.y = ay + (cy - ay) * b.t;
      if (cx !== ax || cy !== ay) b.hd = Math.atan2(cx - ax, cy - ay);
    }
    // a water tile for draft d within r tiles of (x, y), on the same water as `comp` when given
    function waterNear(s, x, y, d, r, comp) {
      let best = -1,
        bd = Infinity;
      for (let Y = Math.max(0, Math.floor(y) - r); Y <= Math.min(N - 1, Math.floor(y) + r); Y++)
        for (let X = Math.max(0, Math.floor(x) - r); X <= Math.min(N - 1, Math.floor(x) + r); X++) {
          const i = idx(X, Y);
          if (!wetMax(s, i, d) || (comp != null && s.comp[d][i] !== comp)) continue;
          const dd = dist(X + 0.5, Y + 0.5, x, y);
          if (dd < bd) {
            bd = dd;
            best = i;
          }
        }
      return best;
    }
    function wanderPath(s, b, cx, cy, r, d) {
      const from = tileOf(b),
        comp = s.comp[d][from];
      for (let k = 0; k < 24; k++) {
        const a = rnd(s) * Math.PI * 2,
          rr = 3 + rnd(s) * r,
          x = Math.round(cx + Math.cos(a) * rr),
          y = Math.round(cy + Math.sin(a) * rr);
        if (!inMap(x, y)) continue;
        const i = idx(x, y);
        if (i === from || !wetMax(s, i, d) || s.comp[d][i] !== comp) continue;
        const p = pathTo(s, from, i, d);
        if (p) return p;
      }
      return null;
    }
    function townById(s, id) {
      return s.towns.find(t => t.id === id) || null;
    }
    function leaveLocks(s, id) {
      for (const lk of s.locks || []) lk.queue = lk.queue.filter(i => i !== id);
    }
    // the town a request counts against: the town itself, or the nearest town within 20 tiles of the industry
    function requestTown(s, r) {
      const o =
        r.key === 'serveTown' || r.key === 'growTown' ? townById(s, r.target) : s.inds.find(x => x.id === r.target);
      return o ? townFor(s, o) : null;
    }
    // the town a place answers to: itself, or the nearest town to an industry
    function townFor(s, o) {
      if (o.kind === 'town') return o;
      let best = null,
        bd = 20;
      for (const t of s.towns) {
        const d = dist(t.x, t.y, o.x, o.y);
        if (d < bd) {
          bd = d;
          best = t;
        }
      }
      return best;
    }
    // the board picks towns that have lost patience more often, so the player has a way to win them back
    function pickFor(s, list) {
      const w = list.map(o => {
          const t = townFor(s, o),
            m = (t && t.misses) || 0;
          return (1 + m) ** 3;
        }),
        sum = w.reduce((a, v) => a + v, 0);
      let r = rnd(s) * sum;
      for (let k = 0; k < list.length; k++) {
        r -= w[k];
        if (r < 0) return list[k];
      }
      return list[list.length - 1];
    }
    // A town that has given up on the board (PIRATE_AT requests missed) has given up on you too: its people stay off your ships
    // and it pays half for what you land there. It gives you another chance while a request of its own is open, and is won
    // back when one is met. Not in the gentle start, scenarios or the sandbox.
    function shutOut(s, t) {
      return (
        (t.misses || 0) >= PIRATE_AT &&
        !t.trust &&
        !gentle(s) &&
        freePlay(s) &&
        !s.requests.some(r => {
          const q = requestTown(s, r);
          return q && q.id === t.id;
        })
      );
    }
    // kept on each town (t.shut), worked out once a day, with news when a town you serve changes its mind
    function townMoods(s) {
      for (const t of s.towns) {
        const now = shutOut(s, t);
        if (now === !!t.shut) continue;
        t.shut = now;
        if (!s.terms.some(q => !q.owner && !q.builtin && catchment(s, q).towns.includes(t))) continue;
        if (now)
          ev(
            s,
            'bad',
            `${t.name} has turned its back on ${s.companyName}: its people will not board your ships, and it pays half for cargo. Meet one of its Harbour board requests to win it back.`,
            t.x,
            t.y,
          );
        else if ((t.misses || 0) >= PIRATE_AT)
          ev(
            s,
            'info',
            t.trust
              ? `You kept your word to ${t.name}: its people are boarding your ships again.`
              : `${t.name} is giving you another chance while its request is open: its people are boarding your ships again.`,
            t.x,
            t.y,
          );
      }
    }
    function requestMissed(s, r) {
      const t = requestTown(s, r);
      if (!t) return;
      const was = t.misses || 0;
      t.trust = false;
      t.misses = Math.min(PIRATE_MAX, was + 1);
      t.missAt = s.month;
      if (s.scenario) return;
      if (t.misses === PIRATE_WARN)
        ev(
          s,
          'warn',
          `${t.name} is losing patience with the harbour board: ${PIRATE_WARN} of its requests missed. At ${PIRATE_AT} it turns to piracy, and its people stay off your ships. Meeting its requests wins it back.`,
          t.x,
          t.y,
        );
      else if (t.misses === PIRATE_AT)
        ev(
          s,
          'bad',
          `${t.name} has given up on the harbour board: ${PIRATE_AT} requests missed. ${gentle(s) ? 'Once the gentle start ends, its pirates' : 'Its pirates'} will raid cargo ships near it.`,
          t.x,
          t.y,
        );
    }
    function requestMet(s, r) {
      const t = requestTown(s, r);
      if (!t || !t.misses) return;
      t.trust = true; // one request met wins its people back, until the next one missed; its pirates take longer
      easeTown(s, t);
    }
    // one missed request forgotten; at none the town's pirates give up
    function easeTown(s, t) {
      t.misses--;
      if (t.misses === 0 && t.pirates) {
        t.pirates = false;
        t.pirateSince = null;
        let freed = 0;
        for (const p of s.pirates.filter(p => p.town === t.id)) {
          if (p.prize) {
            const sh = victimById(s, p.prize);
            if (sh) {
              freeShip(s, sh);
              freed++;
            }
          }
          s.pirates.splice(s.pirates.indexOf(p), 1);
          leaveLocks(s, p.id);
        }
        ev(
          s,
          'good',
          `${t.name} is back on good terms with the harbour board. Its pirates have given up${freed ? ` and released ${freed === 1 ? 'the ship they held' : 'the ships they held'}` : ''}.`,
          t.x,
          t.y,
        );
        s.dirty.objects = true;
      }
    }
    function victimById(s, id) {
      return s.ships.find(x => x.id === id) || s.rivalShips.find(x => x.id === id) || null;
    }
    function cargoValue(s, sh) {
      const r = routeOf(s, sh),
        next = r ? termById(s, r.stops[sh.si]) : null;
      let v = 0;
      for (const pk of sh.cargo) {
        const src = termById(s, pk.from);
        const d = src && next ? Math.max(4, dist(src.x, src.y, next.x, next.y)) : 15;
        v += pk.amt * CARGO[pk.c].rate * d;
      }
      return Math.round(v);
    }
    function buybackPrice(s, sh) {
      const value = sh.owner ? SHIPS[sh.type].price * 0.5 : shipValue(s, sh);
      if (SHIPS[sh.type].kind === 'pax')
        return Math.round(Math.max(20000, cargoOnBoard(sh) * 250 + value * 0.25) / 500) * 500;
      return Math.round(Math.max(4000, value * 0.2) / 500) * 500;
    }
    // what a ship is worth to its line, for the 5% a coast guard of another line is paid
    function shipWorth(s, sh) {
      return sh.owner ? SHIPS[sh.type].price * 0.5 : shipValue(s, sh);
    }
    function payBetween(s, from, to, amt) {
      amt = Math.round(amt);
      if (amt <= 0 || from === to) return 0;
      if (!from) {
        s.money -= amt;
        s.month0.guardPaid = (s.month0.guardPaid || 0) + amt;
      } else {
        const rv = s.rivals.find(r => r.id === from);
        if (rv) rv.money -= amt;
      }
      if (!to) {
        s.money += amt;
        s.month0.guardFees = (s.month0.guardFees || 0) + amt;
      } else {
        const rv = s.rivals.find(r => r.id === to);
        if (rv) rv.money += amt;
      }
      return amt;
    }
    function harbourOf(s, t) {
      return waterNear(s, t.x + 0.5, t.y + 0.5, PIRATE.draft, 6, null);
    }
    function pirateBoats(s, t) {
      const angry = (t.misses || 0) >= PIRATE_AT;
      return Math.min(
        angry ? PIRATE_BOATS_MAX : LAWLESS.most,
        (angry ? PIRATE_BOATS : LAWLESS.boats) +
          Math.floor((s.month - (t.pirateSince == null ? s.month : t.pirateSince)) / 12),
      );
    }
    // how many it sent out a month ago: having that many still, it adds one; having fewer, it is rebuilding
    const pirateBoatsBefore = (s, t) => pirateBoats({ month: s.month - 1 }, t);
    function launchPirates(s, t, n) {
      const h = t.harbour != null && wetMax(s, t.harbour, PIRATE.draft) ? t.harbour : harbourOf(s, t);
      if (h < 0) return 0;
      t.harbour = h;
      for (let k = 0; k < n; k++)
        s.pirates.push({
          id: s.nextId++,
          town: t.id,
          name: `${t.name} pirates`,
          x: (h % N) + 0.5,
          y: ((h / N) | 0) + 0.5,
          px: null,
          py: null,
          hd: 0,
          path: null,
          pi: 0,
          t: 0,
          state: 'prowl',
          target: null,
          prize: null,
          flee: 0,
          seen: {},
          seenDay: s.day,
        });
      s.dirty.objects = true;
      return n;
    }
    // The town that takes to piracy by itself: not one your ships serve, with a harbour on the water of one of your cargo
    // routes (of any route, for a company that carries no cargo) and near enough for its boats to reach the ships on it. The nearest few are as likely as each other.
    function lawlessTown(s) {
      const lanes = [],
        busy = s.routes.filter(r => s.ships.some(sh => sh.route === r.id && !sh.charter)),
        cargo = busy.filter(r => SHIPS[r.shipType].kind !== 'pax');
      for (const r of cargo.length ? cargo : busy) {
        for (let k = 0; k < r.stops.length; k++) {
          const a = termById(s, r.stops[k]),
            b = termById(s, r.stops[(k + 1) % r.stops.length]),
            p = a && b && findPath(s, a.berth, b.berth, SHIPS[r.shipType].draft);
          if (p) for (let i = 0; i < p.length; i += 4) lanes.push(p[i]);
        }
      }
      if (!lanes.length) return null;
      const near = [];
      for (const t of s.towns) {
        if (t.lastCarried || (t.lastServed && TOWN_CARGO.some(c => t.lastServed[c] > 0))) continue;
        const h = harbourOf(s, t);
        if (h < 0) continue;
        const comp = s.comp[PIRATE.draft][h];
        let d = Infinity;
        for (const i of lanes)
          if (s.comp[PIRATE.draft][i] === comp) d = Math.min(d, dist(i % N, (i / N) | 0, t.x, t.y));
        if (d <= PIRATE.range * 0.75) near.push({ t, d });
      }
      if (!near.length) return null;
      near.sort((a, b) => a.d - b.d || a.t.id - b.t.id);
      return near[Math.floor(rnd(s) * Math.min(4, near.length))].t;
    }
    function piratesMonthly(s) {
      if (s.scenario) return;
      // a town with one grievance left is won back by being served, as well as by a request met
      for (const t of s.towns) if (t.pirates && t.misses === 1 && t.lastCarried > 0) easeTown(s, t);
      if (s.towns.some(t => t.pirates)) s.pirateCalm = s.month;
      else if (!gentle(s) && s.month - (s.pirateCalm ?? -LAWLESS.calm) >= LAWLESS.calm && rnd(s) < LAWLESS.chance) {
        const t = lawlessTown(s);
        if (t) {
          Object.assign(t, { pirates: true, misses: Math.max(1, t.misses || 0), missAt: s.month });
          Object.assign(t, { rebuildAt: s.month, pirateSince: s.month });
          s.pirateCalm = s.month;
          ev(
            s,
            'bad',
            `Pirates sail from ${t.name}. No ship of yours serves it, and some of its people have taken to raiding: they take cargo ships within about ${PIRATE.range} tiles and hold them until they are bought back or a coast guard ship sinks the boat. Carry its people, or meet its request on the harbour board, and they give up.`,
            t.x,
            t.y,
          );
        }
      }
      for (const t of s.towns)
        if (t.misses && s.month - (t.missAt ?? s.month) >= FORGIVE) {
          t.missAt = s.month;
          easeTown(s, t);
        }
      // a ship nobody has paid for in a year is worth less to them than its berth
      for (const sh of s.ships)
        if (sh.seized && s.day - sh.seized.day >= HELD_MOST) {
          letGo(s, sh);
          ev(s, 'info', `Pirates have given up waiting for a price and let ${sh.name} go.`, sh.x, sh.y);
        }
      for (const t of s.towns) {
        if (!t.pirates && (t.misses || 0) >= PIRATE_AT && !gentle(s)) {
          if (harbourOf(s, t) < 0) continue;
          t.pirates = true;
          t.rebuildAt = s.month;
          t.pirateSince = s.month;
          ev(
            s,
            'bad',
            `Pirates sail from ${t.name}. They raid loaded cargo ships within about ${PIRATE.range} tiles of the town, take the cargo and hold the ship until it is bought back or a coast guard ship sinks them. Coast guard ships are in the dock; meeting ${t.name}'s requests on the harbour board wins it back.`,
            t.x,
            t.y,
          );
        }
        if (t.pirates && s.month >= (t.rebuildAt || 0)) {
          const have = s.pirates.filter(p => p.town === t.id).length,
            want = pirateBoats(s, t);
          if (have < want && launchPirates(s, t, want - have) && have)
            ev(
              s,
              'warn',
              `${t.name} has ${want > have && have >= pirateBoatsBefore(s, t) ? 'added a pirate boat: it now sends out ' + want : 'built new pirate boats'}.`,
              t.x,
              t.y,
            );
        }
      }
    }
    function seize(s, p, v) {
      const t = townById(s, p.town),
        own = ownerOf(v),
        pax = SHIPS[v.type].kind === 'pax';
      const stolen = pax ? 0 : cargoValue(s, v),
        what = pax
          ? `${cargoOnBoard(v)} passengers`
          : v.cargo.map(pk => `${pk.amt} ${CARGO[pk.c].unit} of ${CARGO[pk.c].name.toLowerCase()}`).join(', ');
      if (!own) s.month0.stolen = (s.month0.stolen || 0) + stolen;
      else {
        const rv = s.rivals.find(r => r.id === own);
        if (rv) {
          rv.raided = (rv.raided || 0) + 1;
          if (rv.raidedAt == null) rv.raidedAt = s.month;
        }
      }
      if (!pax) v.cargo = [];
      v.seized = { by: p.id, town: p.town, price: buybackPrice(s, v), day: s.day, ransom: pax };
      v.state = 'seized';
      v.path = null;
      v.hold = null;
      for (const tm of s.terms) {
        tm.docked = tm.docked.filter(i => i !== v.id);
        tm.queue = tm.queue.filter(i => i !== v.id);
      }
      for (const lk of s.locks || []) lk.queue = lk.queue.filter(i => i !== v.id);
      p.prize = v.id;
      p.target = null;
      p.state = 'home';
      p.path = t && t.harbour != null ? pathTo(s, tileOf(p), t.harbour, PIRATE.draft) : null;
      p.pi = 0;
      p.t = 0;
      if (!own)
        ev(
          s,
          'bad',
          pax
            ? `Pirates from ${t ? t.name : 'the coast'} have boarded ${v.name} and hold its ${what} for a ransom of $${v.seized.price.toLocaleString('en-US')}. Pay it from the ship's inspector, or send a coast guard ship to sink their boat.`
            : `Pirates from ${t ? t.name : 'the coast'} have taken ${v.name}${what ? ` and its ${what} (worth about $${stolen.toLocaleString('en-US')})` : ''}. They hold the ship until you pay $${v.seized.price.toLocaleString('en-US')} from its inspector, or a coast guard ship sinks their boat.`,
          v.x,
          v.y,
        );
      else if (s.guards.some(g => !g.owner) || s.ships.some(x => x.seized))
        ev(s, 'info', `Pirates from ${t ? t.name : 'the coast'} have taken a ship of ${lineName(s, own)}.`, v.x, v.y);
    }
    function attack(s, p, v) {
      const pax = SHIPS[v.type].kind === 'pax';
      if (pax && rnd(s) >= RANSOM_CHANCE) return false; // pirates rarely board a passenger ship
      const own = ownerOf(v),
        t = townById(s, p.town);
      const near = s.guards
        .filter(g => !GUARDS[g.type].breaker && dist(g.x, g.y, v.x, v.y) <= PROTECT_RANGE)
        .sort((a, b) => GUARDS[a.type].fail - GUARDS[b.type].fail);
      let g = null;
      for (const c of near) {
        if (rnd(s) >= GUARDS[c.type].fail) {
          g = c;
          break;
        }
      }
      if (!g && near.length && (!own || near.some(c => !c.owner)))
        ev(
          s,
          'bad',
          `${near.length > 1 ? 'The coast guard ships nearby' : near[0].owner ? poss(lineName(s, near[0].owner)) + ' ' + GUARDS[near[0].type].name.toLowerCase() : near[0].name} failed to stop pirates boarding ${own ? 'a ship of ' + lineName(s, own) : v.name}.`,
          v.x,
          v.y,
        );
      if (g) {
        const saved = shipWorth(s, v) + (pax ? 0 : cargoValue(s, v)),
          fee = g.owner !== own ? payBetween(s, own, g.owner, saved * PROTECT_SHARE) : 0;
        p.state = 'flee';
        p.flee = TPD * 5;
        p.target = null;
        p.path = t && t.harbour != null ? pathTo(s, tileOf(p), t.harbour, PIRATE.draft) : null;
        p.pi = 0;
        p.t = 0;
        if (g.state !== 'chase') {
          g.state = 'chase';
          g.target = p.id;
          g.path = null;
        }
        if (!own)
          ev(
            s,
            'good',
            `${g.owner ? poss(lineName(s, g.owner)) : 'Your'} ${GUARDS[g.type].name.toLowerCase()} drove pirates off ${v.name}.${fee ? ` You pay ${lineName(s, g.owner)} $${fee.toLocaleString('en-US')}, 5% of the ship and cargo it saved.` : ''}`,
            v.x,
            v.y,
          );
        else if (!g.owner)
          ev(
            s,
            'good',
            `Your ${GUARDS[g.type].name.toLowerCase()} drove pirates off a ship of ${lineName(s, own)}.${fee ? ` ${lineName(s, own)} pays you $${fee.toLocaleString('en-US')}, 5% of the ship and cargo it saved.` : ''}`,
            v.x,
            v.y,
          );
        return true;
      }
      seize(s, p, v);
      return true;
    }
    function freeShip(s, sh) {
      sh.seized = null;
      const S = SHIPS[sh.type],
        r = routeOf(s, sh),
        next = r ? termById(s, r.stops[sh.si]) : null;
      const comp = next ? s.comp[S.draft][next.berth] : null;
      const at = waterNear(s, sh.x, sh.y, S.draft, 12, comp);
      if (at >= 0) {
        sh.x = (at % N) + 0.5;
        sh.y = ((at / N) | 0) + 0.5;
      }
      sh.px = sh.x;
      sh.py = sh.y;
      sh.path = next && at >= 0 ? findPath(s, at, next.berth, S.draft) : null;
      sh.pi = 0;
      sh.t = 0;
      sh.state = sh.path ? 'sail' : 'lost';
    }
    // her captors leave her, and leave her alone for a year
    function letGo(s, sh) {
      const p = s.pirates.find(x => x.prize === sh.id);
      if (p) {
        p.prize = null;
        p.state = 'prowl';
        p.path = null;
      }
      sh.safe = s.month + SAFE_MONTHS;
      freeShip(s, sh);
    }
    function payRansom(s, sid) {
      const sh = shipById(s, sid);
      if (!sh || !sh.seized) return fail('Pirates do not hold that ship');
      const price = sh.seized.price;
      if (price > s.money) return fail(`Not enough money: the pirates want $${price.toLocaleString('en-US')}`);
      s.money -= price;
      s.month0.ransoms = (s.month0.ransoms || 0) + price;
      letGo(s, sh);
      ev(s, 'info', `You paid $${price.toLocaleString('en-US')} and ${sh.name} is back on its route.`, sh.x, sh.y);
      return { ok: true, cost: price };
    }
    function sinkPirate(s, p, g) {
      const t = townById(s, p.town);
      s.pirates.splice(s.pirates.indexOf(p), 1);
      leaveLocks(s, p.id);
      if (t) t.rebuildAt = s.month + PIRATE_REBUILD;
      g.sunk = (g.sunk || 0) + 1;
      if (!g.owner) s.piratesSunk = (s.piratesSunk || 0) + 1; // the company's own tally, kept when ships are sold
      const sh = p.prize ? victimById(s, p.prize) : null;
      let fee = 0;
      if (sh && sh.seized) {
        const own = ownerOf(sh);
        if (g.owner !== own) fee = payBetween(s, own, g.owner, shipWorth(s, sh) * PROTECT_SHARE);
        freeShip(s, sh);
      }
      s.dirty.objects = true;
      const by = g.owner ? `${poss(lineName(s, g.owner))} ${GUARDS[g.type].name.toLowerCase()}` : g.name;
      if (!g.owner || (sh && !ownerOf(sh)))
        ev(
          s,
          'good',
          `${by} sank a pirate boat from ${t ? t.name : 'the coast'}${sh ? ` and freed ${sh.owner ? 'a ship of ' + lineName(s, sh.owner) : sh.name}` : ''}.${fee ? (g.owner ? ` You pay ${lineName(s, g.owner)} $${fee.toLocaleString('en-US')}, 5% of the ship's value.` : ` ${lineName(s, ownerOf(sh))} pays you $${fee.toLocaleString('en-US')}, 5% of the ship's value.`) : ''}`,
          g.x,
          g.y,
        );
    }
    function pirateStep(s, p) {
      const t = townById(s, p.town);
      if (!t) {
        s.pirates.splice(s.pirates.indexOf(p), 1);
        leaveLocks(s, p.id);
        return;
      }
      if (!p.path || p.pi >= p.path.length - 1) floatOff(s, p, PIRATE.draft);
      if (p.seenDay !== s.day) {
        p.seen = {};
        p.seenDay = s.day;
      }
      const prize = p.prize ? victimById(s, p.prize) : null;
      if (p.prize && (!prize || !prize.seized)) {
        p.prize = null;
        p.state = 'prowl';
        p.path = null;
      }
      // a coast guard ship chasing it: it runs, away from the guard, and keeps running while the guard is within 10
      // tiles (towing a ship, it is too slow to get far and does not try)
      const chaser = prize
        ? null
        : s.guards.find(
            g =>
              g.state === 'chase' &&
              g.target === p.id &&
              dist(g.x, g.y, p.x, p.y) < (p.state === 'flee' ? 10 : PIRATE.flee),
          );
      if (p.state === 'flee') p.flee--;
      if (chaser && (p.state !== 'flee' || p.flee <= 0 || !p.path || p.pi >= p.path.length - 1)) {
        const a0 = Math.atan2(p.y - chaser.y, p.x - chaser.x),
          comp = s.comp[PIRATE.draft][tileOf(p)],
          d0 = dist(p.x, p.y, chaser.x, chaser.y);
        for (const da of [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8]) {
          // straight away if it can, else the nearest way round
          const to = waterNear(s, p.x + Math.cos(a0 + da) * 12, p.y + Math.sin(a0 + da) * 12, PIRATE.draft, 4, comp);
          if (to < 0 || dist((to % N) + 0.5, ((to / N) | 0) + 0.5, chaser.x, chaser.y) <= d0) continue;
          const keep = { path: p.path, pi: p.pi, t: p.t };
          if (repath(s, p, to, PIRATE.draft)) {
            const k = p.path[Math.min(p.path.length - 1, 4)];
            if (dist((k % N) + 0.5, ((k / N) | 0) + 0.5, chaser.x, chaser.y) > d0 - 0.5) {
              p.state = 'flee';
              p.flee = TPD * 2;
              p.target = null;
              break;
            }
          }
          Object.assign(p, keep);
        }
        if (p.state !== 'flee' || p.flee <= 0) {
          // cornered: make for whatever water nearby is farthest from the guard
          let best = -1,
            bd = d0;
          for (let k = 0; k < 12; k++) {
            const to = waterNear(
              s,
              p.x + Math.cos((k / 12) * 6.283) * 8,
              p.y + Math.sin((k / 12) * 6.283) * 8,
              PIRATE.draft,
              3,
              comp,
            );
            if (to >= 0) {
              const dd = dist((to % N) + 0.5, ((to / N) | 0) + 0.5, chaser.x, chaser.y);
              if (dd > bd) {
                bd = dd;
                best = to;
              }
            }
          }
          if (best >= 0 && repath(s, p, best, PIRATE.draft)) {
            p.state = 'flee';
            p.flee = TPD;
            p.target = null;
          }
        }
      } else if (p.state === 'flee' && p.flee <= 0) {
        p.state = 'prowl';
        p.path = null;
      }
      if (p.state === 'chase') {
        const v = victimById(s, p.target);
        if (!v || v.seized || v.state !== 'sail' || !v.cargo.length || dist(v.x, v.y, p.x, p.y) > PIRATE.sight * 1.6) {
          p.state = 'prowl';
          p.target = null;
          p.path = null;
        } else if (dist(v.x, v.y, p.x, p.y) <= PIRATE.reach) {
          attack(s, p, v);
          return;
        } else if ((!p.path || s.tick % 5 === p.id % 5) && !stillAims(p, tileOf(v))) {
          if (!repath(s, p, tileOf(v), PIRATE.draft)) {
            p.state = 'prowl';
            p.target = null;
          }
        }
      }
      if (p.state === 'prowl' && s.tick % 5 === p.id % 5 && dist(p.x, p.y, t.x, t.y) < PIRATE.range + PIRATE.sight) {
        let best = null,
          bd = PIRATE.sight;
        for (const v of s.ships.length ? s.ships.concat(s.rivalShips) : s.rivalShips) {
          if (
            v.state !== 'sail' ||
            v.seized ||
            v.safe > s.month ||
            !v.cargo.length ||
            SHIPS[v.type].kind === 'pax' ||
            s.pirates.some(q => q.target === v.id)
          )
            continue;
          const d = dist(v.x, v.y, p.x, p.y);
          if (d < bd) {
            bd = d;
            best = v;
          }
        }
        if (best) {
          const path = pathTo(s, tileOf(p), tileOf(best), PIRATE.draft);
          if (path) {
            p.state = 'chase';
            p.target = best.id;
            p.path = path;
            p.pi = 0;
            p.t = 0;
          }
        }
      }
      if (!p.path || p.pi >= p.path.length - 1) {
        if (p.state === 'home' || p.state === 'anchor') {
          p.state = 'anchor';
          p.px = p.x;
          p.py = p.y;
        } else if (p.state !== 'chase') {
          p.path = wanderPath(s, p, t.x, t.y, PIRATE.range, PIRATE.draft);
          p.pi = 0;
          p.t = 0;
          if (!p.path) {
            p.px = p.x;
            p.py = p.y;
          }
        }
      }
      if (p.state !== 'anchor') moveAlong(s, p, PIRATE.speed * (prize ? 0.6 : 1), PIRATE.draft);
      // the ship it holds is towed behind it
      if (prize) {
        prize.px = prize.x;
        prize.py = prize.y;
        prize.x = p.x - Math.sin(p.hd || 0) * 0.7;
        prize.y = p.y - Math.cos(p.hd || 0) * 0.7;
        prize.hd = p.hd;
      }
      // a passenger ship that passes alongside: very rarely boarded for ransom
      else if (p.state === 'prowl')
        for (const v of s.ships.length ? s.ships.concat(s.rivalShips) : s.rivalShips) {
          if (
            v.state !== 'sail' ||
            v.seized ||
            v.safe > s.month ||
            SHIPS[v.type].kind !== 'pax' ||
            p.seen[v.id] ||
            dist(v.x, v.y, p.x, p.y) > PIRATE.reach
          )
            continue;
          p.seen[v.id] = 1;
          if (attack(s, p, v)) return;
        }
    }
    // ---- coast guard ships
    // a terminal is gone (demolished, taken by the sea, closed by its rival line): coast guard ships posted there drop it
    // from their ports at once, and one left with no port patrols where it is
    function dropPost(s, tid) {
      for (const g of s.guards || []) {
        if (g.mode !== 'post' || !g.posts.includes(tid)) continue;
        g.posts = g.posts.filter(id => id !== tid);
        if (!g.posts.length) {
          g.mode = 'patrol';
          g.area = tileOf(g);
          if (!g.owner) ev(s, 'info', `${g.name} has no port left to guard and patrols where it is.`, g.x, g.y);
        } else if (g.si >= g.posts.length) g.si = g.posts.length - 1;
      }
    }
    // An escort sails with the ships of one cargo route: with a loaded one before an empty one, and among those with the one
    // nearest to a pirate boat that no other escort is with.
    function escortWard(s, g) {
      let best = null,
        bw = Infinity;
      const draft = GUARDS[g.type].draft,
        comp = s.comp[draft][tileOf(g)];
      for (const sh of s.ships) {
        if (sh.route !== g.escort || sh.seized || sh.charter || sh.state === 'lost') continue;
        if (s.guards.some(o => o !== g && o.mode === 'escort' && o.ward === sh.id)) continue;
        if (s.comp[draft][tileOf(sh)] !== comp) continue;
        let w = sh.cargo.length ? 0 : 1000;
        let near = 200;
        for (const p of s.pirates) near = Math.min(near, dist(p.x, p.y, sh.x, sh.y));
        w += near + (sh.id === g.ward ? -8 : 0); // not back and forth between two alike
        if (w < bw) {
          bw = w;
          best = sh;
        }
      }
      return best;
    }
    function escortStep(s, g) {
      const G = GUARDS[g.type],
        r = routeById(s, g.escort);
      if (!r) {
        // the route is gone: it keeps to the water it is on
        g.mode = 'patrol';
        g.area = tileOf(g);
        g.escort = null;
        g.ward = null;
        if (!g.owner) ev(s, 'info', `${g.name} has no route left to escort and patrols where it is.`, g.x, g.y);
        nextLeg(s, g);
        return;
      }
      g.state = 'sail';
      if (s.tick % 5 === g.id % 5 || g.ward == null) {
        const sh = escortWard(s, g);
        g.ward = sh ? sh.id : null;
        if (sh && dist(sh.x, sh.y, g.x, g.y) > 1.5) {
          // make for a point a little ahead of the ship, so as to meet it and not only follow
          const ahead = sh.path && sh.path.length ? sh.path[Math.min(sh.path.length - 1, sh.pi + 3)] : tileOf(sh),
            to = wetMax(s, ahead, G.draft) ? ahead : waterNear(s, sh.x, sh.y, G.draft, 3, s.comp[G.draft][tileOf(g)]);
          if (to >= 0 && !stillAims(g, to) && !repath(s, g, to, G.draft)) g.path = null;
        }
      }
      if (g.path && g.pi < g.path.length - 1)
        moveAlong(s, g, G.speed * (s.storm > 0 && G.draft >= 2 && !sheltered(s, g) ? 0.75 : 1), G.draft);
      else {
        g.px = g.x;
        g.py = g.y;
      }
    }
    function guardTarget(s, g) {
      if (g.mode === 'post') {
        g.posts = g.posts.filter(id => termById(s, id));
        if (!g.posts.length) {
          g.mode = 'patrol';
          g.area = tileOf(g);
        } else {
          g.si = (g.si + 1) % g.posts.length;
          return termById(s, g.posts[g.si]).berth;
        }
      }
      return null;
    }
    function nextLeg(s, g) {
      const G = GUARDS[g.type];
      g.state = 'sail';
      g.target = null;
      g.pi = 0;
      g.t = 0;
      if (g.mode === 'escort') {
        g.path = null; // escortStep finds its ship again
        return;
      }
      const to = guardTarget(s, g);
      // between its ports a posted ship sails from berth to berth, the same few legs again and again: the path cache has them
      const leg = to != null ? findPath(s, tileOf(g), to, G.draft) : null;
      g.path =
        to != null
          ? leg
            ? Array.from(leg)
            : null
          : wanderPath(s, g, (g.area % N) + 0.5, ((g.area / N) | 0) + 0.5, 10, G.draft);
      if (!g.path) {
        g.state = 'wait';
        g.wait = TPD;
      }
    }
    function guardStep(s, g) {
      const G = GUARDS[g.type];
      if (!g.path || g.pi >= g.path.length - 1) floatOff(s, g, G.draft);
      if (G.breaker && s.ice && iceSeason(s)) breakIce(s, g.x, g.y);
      if (!G.breaker && g.state !== 'chase' && s.tick % 5 === g.id % 5 && s.pirates.length) {
        let best = null,
          bd = G.sight;
        for (const p of s.pirates) {
          const d = dist(p.x, p.y, g.x, g.y);
          // an escort leaves its ship only for a boat that is on them, or that holds a prize it could free
          if (d < bd && (g.mode !== 'escort' || p.prize || d <= PROTECT_RANGE)) {
            bd = d;
            best = p;
          }
        }
        if (best) {
          g.state = 'chase';
          g.target = best.id;
          g.path = null;
        }
      }
      if (g.state === 'chase') {
        const p = s.pirates.find(x => x.id === g.target);
        if (!p || dist(p.x, p.y, g.x, g.y) > G.sight * 2) {
          nextLeg(s, g);
        } else if (dist(p.x, p.y, g.x, g.y) <= GUARD_CONTACT) {
          if (rnd(s) >= G.fail) {
            sinkPirate(s, p, g);
            nextLeg(s, g);
            return;
          }
          p.state = 'flee';
          p.flee = TPD * 2;
          p.target = null;
          p.path = wanderPath(s, p, p.x, p.y, 10, PIRATE.draft);
          p.pi = 0;
          p.t = 0;
          g.state = 'wait';
          g.wait = TPD;
          g.target = null;
          g.missed = (g.missed || 0) + 1;
          if (!g.owner) ev(s, 'warn', `${g.name} caught up with a pirate boat, but it got away.`, g.x, g.y);
          return;
        } else if (!g.path || s.tick % 5 === g.id % 5) {
          // aim a few tiles ahead of the boat, where it is going, when the water there suits this ship
          const ahead =
            p.path && p.pi < p.path.length - 1 && dist(p.x, p.y, g.x, g.y) > 2
              ? p.path[Math.min(p.path.length - 1, p.pi + 4)]
              : -1;
          const to =
            ahead >= 0 && wetMax(s, ahead, G.draft)
              ? ahead
              : wetMax(s, tileOf(p), G.draft)
                ? tileOf(p)
                : waterNear(s, p.x, p.y, G.draft, 2, s.comp[G.draft][tileOf(g)]);
          if (!stillAims(g, to) && (to < 0 || !repath(s, g, to, G.draft))) nextLeg(s, g);
        }
      }
      if (g.mode === 'escort' && g.state !== 'chase') {
        escortStep(s, g);
        return;
      }
      if (g.state === 'wait') {
        g.px = g.x;
        g.py = g.y;
        if (--g.wait <= 0) nextLeg(s, g);
        return;
      }
      if (!g.path || g.pi >= g.path.length - 1) {
        if (g.state === 'chase') {
          g.px = g.x;
          g.py = g.y;
          return;
        }
        if (g.mode === 'post') {
          g.state = 'wait';
          g.wait = TPD;
          g.px = g.x;
          g.py = g.y;
          return;
        }
        nextLeg(s, g);
      }
      moveAlong(s, g, G.speed * (s.storm > 0 && G.draft >= 2 && !sheltered(s, g) ? 0.75 : 1), G.draft);
    }
    // orders: { posts: [terminal ids, up to 3] } to sail between them, or { area: tile } to patrol within 10 tiles of it
    function guardOrders(s, type, orders, owner) {
      if (!hasOwn(GUARDS, type)) return fail('No such coast guard ship');
      const G = GUARDS[type];
      if (orders.escort != null) {
        const r = routeById(s, orders.escort);
        if (!r) return fail('No such route');
        if (G.breaker) return fail('An icebreaker does not guard ships');
        if (SHIPS[r.shipType].kind === 'pax') return fail('Pirates leave passenger ships alone: escort a cargo route');
        const ts = r.stops.map(id => termById(s, id));
        const c = ts.map(t => (berthFits(s, t, G.draft) ? s.comp[G.draft][t.berth] : -1));
        if (c.some(v => v < 0 || v !== c[0])) return fail(`${r.name} is too shallow for ${aName(G)}`);
        return { ok: true, mode: 'escort', escort: r.id, first: ts[0].berth };
      }
      if (orders.posts && orders.posts.length) {
        orders = { ...orders, posts: [...new Set(orders.posts)] };
        if (orders.posts.length > 3) return fail('A coast guard ship is posted between at most three ports');
        for (const id of orders.posts) {
          const t = termById(s, id);
          if (!t) return fail('No such port');
          if (t.owner && t.owner !== owner) return fail(`${t.name} belongs to another line`);
          if (!berthFits(s, t, G.draft)) return fail(`${t.name} is too shallow for ${aName(G)}`);
        }
        const a = termById(s, orders.posts[0]).berth;
        for (const id of orders.posts.slice(1))
          if (s.comp[G.draft][termById(s, id).berth] !== s.comp[G.draft][a])
            return fail(`A ${G.name.toLowerCase()} cannot sail between those ports`);
        return { ok: true, mode: 'post', posts: orders.posts.slice(), first: a };
      }
      if (orders.area != null) {
        if (!wetMax(s, orders.area, G.draft)) return fail(`The water there is too shallow for ${aName(G)}`);
        return { ok: true, mode: 'patrol', area: orders.area, first: orders.area };
      }
      return fail('Pick up to three ports, a stretch of water to patrol, or a route to escort');
    }
    function buyGuard(s, type, orders) {
      if (!hasOwn(GUARDS, type)) return fail('No such coast guard ship');
      const G = GUARDS[type];
      if (!soldHere(s, G))
        return fail(
          `${G.name}s are sold only on the ${G.coasts.map(c => COASTS[c].name.toLowerCase()).join(' or ')} coast`,
        );
      if (!unlockedAt(s, G.unlock))
        return fail(`${G.name} unlocks after ${G.unlock.toLocaleString('en-US')} units delivered`);
      const o = guardOrders(s, type, orders, 0);
      if (!o.ok) return o;
      if (G.price > s.money) return fail(`Not enough money for ${aName(G)} ($${G.price.toLocaleString('en-US')})`);
      const dep = nearestDepot(s, o.first, G.draft);
      if (!dep) return fail(`Build a shipyard on the same water that ${aName(G)} can sail from`);
      s.money -= G.price;
      s.month0.purchases += G.price;
      const n = nextNumber(
        s.guards.filter(x => !x.owner),
        G.name,
      );
      const g = {
        id: s.nextId++,
        owner: 0,
        type,
        name: G.name + ' ' + n,
        mode: o.mode,
        posts: o.posts || [],
        area: o.area != null ? o.area : null,
        escort: o.escort ?? null,
        ward: null,
        si: -1,
        state: 'sail',
        target: null,
        wait: 0,
        x: (dep.berth % N) + 0.5,
        y: ((dep.berth / N) | 0) + 0.5,
        px: null,
        py: null,
        hd: 0,
        path: pathTo(s, dep.berth, o.first, G.draft),
        pi: 0,
        t: 0,
        built: s.month,
        paid: G.price,
        cost: 0,
        lastCost: 0,
        sunk: 0,
      };
      if (o.mode === 'post') g.si = 0;
      s.guards.push(g);
      s.dirty.objects = true;
      return { ok: true, cost: G.price, guard: g };
    }
    function setGuardOrders(s, gid, orders) {
      const g = s.guards.find(x => x.id === gid && !x.owner);
      if (!g) return fail('No such coast guard ship');
      const o = guardOrders(s, g.type, orders, 0);
      if (!o.ok) return o;
      if (s.comp[GUARDS[g.type].draft][tileOf(g)] !== s.comp[GUARDS[g.type].draft][o.first])
        return fail(`${g.name} cannot sail there from where it is`);
      g.mode = o.mode;
      g.posts = o.posts || [];
      g.area = o.area != null ? o.area : null;
      g.escort = o.escort ?? null;
      g.ward = null;
      g.si = -1;
      nextLeg(s, g);
      return { ok: true };
    }
    function guardValue(s, g) {
      const years = (s.month - g.built) / 12;
      return Math.round(g.paid * Math.max(0.15, 0.7 - years * 0.06));
    }
    function sellGuard(s, gid) {
      const g = s.guards.find(x => x.id === gid && !x.owner);
      if (!g) return fail('No such coast guard ship');
      const v = guardValue(s, g);
      s.money += v;
      s.month0.sales = (s.month0.sales || 0) + v;
      s.month0.disposal = (s.month0.disposal || 0) + v - bookValue(s, g);
      s.guards.splice(s.guards.indexOf(g), 1);
      leaveLocks(s, g.id);
      s.dirty.objects = true;
      ev(s, 'info', `Sold ${g.name} for $${v.toLocaleString('en-US')}.`);
      return { ok: true, cost: -v };
    }
    function guardsDaily(s) {
      refreezeLanes(s);
      const rm = runMult(s);
      for (const g of s.guards) {
        const c = GUARDS[g.type].run / DPM;
        if (!g.owner) {
          const v = c * rm;
          s.money -= v;
          s.month0.guards = (s.month0.guards || 0) + v;
          g.cost += v;
        } else {
          const rv = s.rivals.find(r => r.id === g.owner);
          if (rv) rv.money -= c;
        }
      }
      // rival lines buy their ships back after a few weeks, if they can
      for (const sh of s.rivalShips)
        if (sh.seized && s.day - sh.seized.day >= RIVAL_BUYBACK_DAYS) {
          const rv = s.rivals.find(r => r.id === sh.owner);
          if (!rv || rv.money < sh.seized.price) continue;
          rv.money -= sh.seized.price;
          const p = s.pirates.find(x => x.prize === sh.id);
          if (p) {
            p.prize = null;
            p.state = 'prowl';
            p.path = null;
          }
          freeShip(s, sh);
        }
    }
    // A rival line puts a coast guard ship on its ports a few months after pirates first take one of its ships: a
    // tender, and a cutter in its place once it has lost three. Rival lines cannot buy patrol boats.
    function rivalGuards(s) {
      if (!s.pirates.length) return;
      for (const rv of s.rivals) {
        if (!rv.routes.length || !rv.raided || s.month < rv.raidedAt + RIVAL_GUARD_WAIT) continue;
        const have = s.guards.find(g => g.owner === rv.id);
        if (have && (have.type !== 'tender' || rv.raided < 3)) continue;
        const ports = [...new Set(rv.routes.flatMap(r => r.stops))].map(id => termById(s, id)).filter(Boolean);
        if (!ports.length) continue;
        const near = t => Math.min(...s.pirates.map(p => dist(p.x, p.y, t.x, t.y)));
        ports.sort((a, b) => near(a) - near(b));
        if (near(ports[0]) > PIRATE.range * 1.5) continue;
        let type =
          rv.raided >= 3 && ports.slice(0, 3).every(t => berthFits(s, t, GUARDS.cutter.draft)) ? 'cutter' : 'tender';
        if (GUARDS[type].playerOnly) type = 'cutter'; // rival lines cannot buy patrol boats
        const G = GUARDS[type];
        if (have && type === 'tender') continue;
        if (rv.money < G.price + 60000) continue;
        const comp = s.comp[G.draft][ports[0].berth],
          posts = ports.filter(t => berthFits(s, t, G.draft) && s.comp[G.draft][t.berth] === comp).slice(0, 3);
        if (!posts.length) continue;
        if (have) {
          s.guards.splice(s.guards.indexOf(have), 1);
          leaveLocks(s, have.id);
        }
        rv.money -= G.price;
        const b = posts[0].berth;
        s.guards.push({
          id: s.nextId++,
          owner: rv.id,
          type,
          name: `${rv.name} ${G.name.toLowerCase()}`,
          mode: 'post',
          posts: posts.map(t => t.id),
          area: null,
          si: 0,
          state: 'wait',
          target: null,
          wait: TPD,
          x: (b % N) + 0.5,
          y: ((b / N) | 0) + 0.5,
          px: null,
          py: null,
          hd: 0,
          path: null,
          pi: 0,
          t: 0,
          built: s.month,
          paid: G.price,
          cost: 0,
          lastCost: 0,
          sunk: 0,
        });
        ev(
          s,
          'info',
          `${rv.name} has posted ${aName(G)} between ${posts.map(t => t.name).join(', ')}. It guards any ship nearby; a ship of yours it protects costs you 5% of the ship and cargo it saves.`,
          posts[0].x,
          posts[0].y,
        );
        s.dirty.objects = true;
      }
    }
    function pirateNear(s, fx, fy) {
      let best = null,
        bd = 0.9;
      for (const o of s.pirates) {
        const d = dist(o.x, o.y, fx, fy);
        if (d < bd) {
          bd = d;
          best = { kind: 'pirate', o };
        }
      }
      for (const o of s.guards) {
        const d = dist(o.x, o.y, fx, fy);
        if (d < bd) {
          bd = d;
          best = { kind: 'guard', o };
        }
      }
      return best;
    }
    // New fares start with the next month: changed at once, they could be low while people gather on the quay and high the
    // day the ship lands them. Before the first ship is bought there is nothing to gain, so they change straight away.
    function setFareLevel(s, level) {
      if (!inList(FARES, level)) return fail('No such fare level');
      s.fareNext = s.ships.length && level !== s.fareLevel ? level : null;
      if (s.fareNext === null) s.fareLevel = level;
      return { ok: true };
    }
    // A rival service pays the dock fee it was started under for as long as it runs; the fee you set applies to services
    // started after it. Otherwise a low fee could draw rivals in and a high one be charged them later.
    function feeLevel(s, r) {
      return r && r.fee != null ? r.fee : s.dockFee == null ? 1 : s.dockFee;
    }
    function setDockFee(s, level) {
      if (!inList(DOCK_FEES, level)) return fail('No such fee level');
      s.dockFee = level;
      return { ok: true };
    }
    // your share of the cargo moved last month, or null when nobody moved any (an empty market has no share)
    function marketShare(s) {
      const mine = s.monthDeliveredMine || 0,
        theirs = (s.rivals || []).reduce((a, r) => a + (r.lastDelivered || 0), 0);
      return mine + theirs > 0 ? mine / (mine + theirs) : null;
    }
    // a month that counts toward a market goal: a rival runs ships, cargo was moved, and your share reached `need`
    function marketMonth(s, need) {
      const sh = marketShare(s);
      return (s.rivalShips || []).length > 0 && sh != null && sh >= need;
    }
    // older saves and maps get the steel mill the new chain needs
    const CHAIN_NEWS = {
      steelmill: 'It turns ore into steel, and factories make more goods from steel than from ore.',
      sawmill: 'It turns timber into lumber, which towns build with.',
      quarry: 'It makes stone for the cement works.',
      cementworks: 'It turns stone into cement, which towns build with.',
      fishery: 'Its fish must reach the cannery fast: fish loses value after 6 days.',
      cannery: 'It turns fish into food for towns.',
    };
    function ensureChains(s) {
      const type = Object.keys(CHAIN_NEWS).find(k => !s.inds.some(o => o.type === k));
      if (!type) return;
      const sea = type === 'fishery' || type === 'cannery';
      // every site on land you own, in random order; a little closer to its neighbours if the coast is crowded
      for (const gap of [7, 5]) {
        const sites = [];
        for (let y = 2; y < N - 2; y++)
          for (let x = 2; x < N - 2; x++)
            if (owns(s, x, y) && landNearWater(s, x, y, sea ? [1] : undefined) && freeSite(s, x, y, gap))
              sites.push([x, y]);
        if (!sites.length) continue;
        const [x, y] = sites[Math.floor(rnd(s) * sites.length)];
        const o = addInd(s, type, x, y);
        ev(s, 'info', `A new ${IND[type].name.toLowerCase()} has opened: ${o.name}. ${CHAIN_NEWS[type]}`, x, y);
        s.dirty.objects = true;
        return;
      }
    }
    function companyValue(s) {
      let v = s.money - s.loan - taxOwed(s);
      for (const sh of s.ships) v += shipValue(s, sh);
      for (const g of s.guards || []) if (!g.owner) v += guardValue(s, g);
      for (const t of s.terms) if (!t.builtin && !t.owner) v += BUILD[t.type].cost * 0.5;
      v += (s.locks || []).length * LOCK.cost * 0.5;
      if (s.regions) v += s.regions.spent || 0; // land keeps what you paid for it
      return Math.round(v);
    }
    // the amount must be a positive number: anything else is refused before cash or the loan change
    const amountOk = amt => typeof amt === 'number' && Number.isFinite(amt) && amt > 0;
    function borrow(s, amt) {
      if (!amountOk(amt)) return fail('Borrow a positive amount');
      amt = Math.min(amt, creditLimit(s) - s.loan);
      if (amt <= 0) return fail('The bank will lend no more than $' + creditLimit(s).toLocaleString('en-US'));
      s.loan += amt;
      s.money += amt;
      s.month0.borrowed = (s.month0.borrowed || 0) + amt;
      s.maxLoan = Math.max(s.maxLoan || 0, s.loan);
      return { ok: true };
    }
    function repay(s, amt) {
      if (!amountOk(amt)) return fail('Repay a positive amount');
      amt = Math.min(amt, s.loan, Math.max(0, s.money));
      if (amt <= 0) return fail(s.loan ? 'Not enough money to repay' : 'No loan to repay');
      s.loan -= amt;
      s.money -= amt;
      s.month0.borrowed = (s.month0.borrowed || 0) - amt;
      return { ok: true };
    }

    // ---------------------------------------------------------------- harbour board requests
    // A town with full passenger service grows about 0.9% a month, 17% in the 18 months a request gives, so a tenth is what
    // passenger ships alone can manage with time to set up the service. The goal is a round number, rounded finely enough
    // that a small town is not asked for much more than that tenth.
    const growGoal = t => {
      const step = t.pop < 250 ? 1 : t.pop < 500 ? 5 : t.pop < 2000 ? 10 : 50;
      return Math.ceil((t.pop * 1.1) / step) * step;
    };
    // Where a cargo terminal could serve an industry or town: the berths of those you have there, then those you could build.
    function* quaysBy(s, o) {
      if (o.kind !== 'town' && IND[o.type].offshore) {
        for (const t of s.terms) if (t.builtin && t.ind === o.id) yield t.berth;
        return;
      }
      const own = s.terms.filter(t => t.type === 'cargoterm' && !t.builtin && !t.owner);
      for (const t of own) {
        const c = catchment(s, t);
        if (c.inds.includes(o) || c.towns.includes(o)) yield t.berth;
      }
      const r = BUILD.cargoterm.radius + (o.kind === 'town' ? townRadius(o) : 0);
      for (let y = o.y - r; y <= o.y + r; y++)
        for (let x = o.x - r; x <= o.x + r; x++) {
          const why = placeCheck(s, 'cargoterm', x, y);
          if (!why || why === 'Not enough money') yield berthFor(s, x, y);
        }
    }
    // The waters a ship of these drafts could load or land at beside a place: draft and stretch of water, one for each.
    function watersBy(s, o, drafts, quays = quaysBy) {
      const waters = new Set();
      for (const b of quays(s, o))
        for (const d of drafts) if (b >= 0 && s.comp[d][b] >= 0) waters.add(d + ':' + s.comp[d][b]);
      return waters;
    }
    const shareWater = (a, b) => [...a].some(w => b.has(w));
    // the drafts of the ships you can buy today that carry a cargo
    const draftsFor = (s, c) => [
      ...new Set(
        Object.values(SHIPS)
          .filter(S => S.carries.includes(c) && unlockedAt(s, S.unlock) && soldHere(s, S))
          .map(S => S.draft),
      ),
    ];
    // Whether a cargo can be taken between a place and one of these others, the nearest looked at first.
    function canShip(s, o, others, c) {
      const drafts = draftsFor(s, c),
        list = others.sort((a, b) => dist(o.x, o.y, a.x, a.y) - dist(o.x, o.y, b.x, b.y));
      if (!drafts.length || !list.length) return false;
      const here = watersBy(s, o, drafts);
      return here.size > 0 && list.some(q => shareWater(here, watersBy(s, q, drafts)));
    }
    // Whether a producer's cargo has somewhere to go: a buyer on your land, on the same water as the producer for a ship you
    // can buy today that carries the cargo.
    function canSell(s, o) {
      const c = IND[o.type].makes;
      return canShip(
        s,
        o,
        [
          ...s.inds.filter(q => (IND[q.type].accepts || []).includes(c)),
          ...(TOWN_CARGO.includes(c) ? s.towns : []),
        ].filter(q => owns(s, q.x, q.y)),
        c,
      );
    }
    // Whether an industry can be brought a cargo: something that makes it, on your land or out at sea, can ship it there.
    // A maker that needs a cargo itself counts only if that is made somewhere.
    function canSupply(s, o, c) {
      const makers = k => s.inds.filter(q => IND[q.type].makes === k && (IND[q.type].offshore || owns(s, q.x, q.y)));
      return canShip(
        s,
        o,
        makers(c).filter(q => IND[q.type].base || IND[q.type].accepts.some(k => makers(k).length)),
        c,
      );
    }
    // Whether a passenger ship you can buy today could sail between a town and another on your land.
    function* piersBy(s, t) {
      for (const q of s.terms) if (q.type === 'paxterm' && !q.owner && catchment(s, q).towns.includes(t)) yield q.berth;
      const r = BUILD.paxterm.radius + townRadius(t);
      for (let y = t.y - r; y <= t.y + r; y++)
        for (let x = t.x - r; x <= t.x + r; x++) {
          const why = placeCheck(s, 'paxterm', x, y);
          if (!why || why === 'Not enough money') yield berthFor(s, x, y);
        }
    }
    function canVisit(s, t) {
      const drafts = draftsFor(s, 'pax'),
        here = watersBy(s, t, drafts, piersBy);
      return (
        here.size > 0 &&
        s.towns
          .filter(q => q !== t && owns(s, q.x, q.y))
          .sort((a, b) => dist(t.x, t.y, a.x, a.y) - dist(t.x, t.y, b.x, b.y))
          .some(q => shareWater(here, watersBy(s, q, drafts, piersBy)))
      );
    }
    // one of a list that passes the test, picked as pickFor does, or null
    function pickWhere(s, list, ok) {
      const c = [...list];
      while (c.length) {
        const p = pickFor(s, c);
        if (ok(p)) return p;
        c.splice(c.indexOf(p), 1);
      }
      return null;
    }
    const GROW_REWARD = 35000;
    const REQUESTS = {
      serveTown: {
        make: s => {
          const c = s.towns.filter(
            t => owns(s, t.x, t.y) && !s.terms.some(x => x.type === 'paxterm' && catchment(s, x).towns.includes(t)),
          );
          const t = pickWhere(s, c, q => canVisit(s, q));
          if (!t) return null;
          return { text: `Start a passenger service to ${t.name}`, target: t.id, reward: 30000, months: 15 };
        },
        // met when your own ships carried passengers from the town last month (a rival's service does not count)
        done: (s, r) => {
          const t = s.towns.find(x => x.id === r.target);
          return !!t && (t.lastCarried || 0) > 0;
        },
      },
      deliver: {
        make: s => {
          const c = s.inds.filter(o => IND[o.type].accepts && owns(s, o.x, o.y));
          // a cargo that can be brought there: one with no maker, or cut off by land, would only be a request to miss
          let can = [];
          const o = pickWhere(s, c, q => (can = IND[q.type].accepts.filter(k => canSupply(s, q, k))).length > 0);
          if (!o) return null;
          const cg = can[Math.floor(rnd(s) * can.length)];
          const n = 400 + Math.floor(rnd(s) * 5) * 100;
          return {
            text: `Deliver ${n} ${CARGO[cg].unit} of ${CARGO[cg].name.toLowerCase()} to ${o.name}`,
            target: o.id,
            cargo: cg,
            n,
            got: 0,
            reward: 35000 + n * 30,
            months: 18,
          };
        },
        done: (s, r) => r.got >= r.n,
      },
      carry: {
        // only a producer whose cargo a ship could take to a buyer on your land: one that has none is passed over for another
        make: s => {
          const c = s.inds.filter(o => IND[o.type].base && owns(s, o.x, o.y));
          const o = pickWhere(s, c, q => canSell(s, q));
          if (!o) return null;
          return { text: `Carry 60% of ${o.name}'s output for a month`, target: o.id, reward: 35000, months: 15 };
        },
        // met when your own ships loaded at least 60% of last month's output: not what a rival carried, or what waits on a quay
        done: (s, r) => {
          const o = s.inds.find(x => x.id === r.target);
          return !!o && o.lastMade > 0 && (o.lastCarried || 0) / o.lastMade >= 0.6;
        },
      },
      growTown: {
        // only a town that can grow a tenth before it reaches the most a town holds
        make: s => {
          const tw = s.towns.filter(t => owns(s, t.x, t.y) && growGoal(t) <= TOWN_MAX);
          const t = pickWhere(s, tw, q => canVisit(s, q));
          if (!t) return null;
          const goal = growGoal(t);
          return {
            text: `Help ${t.name} grow to ${goal.toLocaleString('en-US')} people`,
            target: t.id,
            goal,
            // growing is its own reward once a company is on its feet: from year 3 the town offers goodwill, not cash
            reward: s.month + 1 < GENTLE_MONTHS ? GROW_REWARD : 0,
            months: 24,
          };
        },
        done: (s, r) => {
          const t = s.towns.find(x => x.id === r.target);
          return t && t.pop >= r.goal;
        },
      },
    };
    // how many requests stand at once: a small company is not asked for more than it could take on
    const requestsOpen = s => (s.ships.length < 12 ? 2 : s.ships.length < 30 ? 3 : 4);
    function newRequests(s) {
      const keys = Object.keys(REQUESTS);
      for (let tries = 0; tries < 12 && s.requests.length < requestsOpen(s); tries++) {
        const key = keys[Math.floor(rnd(s) * keys.length)];
        if (s.requests.some(r => r.key === key)) continue;
        const r = REQUESTS[key].make(s);
        if (!r) continue;
        Object.assign(r, { id: s.reqSeq++, key, deadline: s.month + r.months, start: s.month });
        s.requests.push(r);
        ev(
          s,
          'info',
          `The harbour board asks: ${r.text} by ${MONTHS[r.deadline % 12]} ${START_YEAR + Math.floor(r.deadline / 12)} (${r.reward ? `$${r.reward.toLocaleString('en-US')} reward` : 'no cash, but the town remembers it'}).`,
        );
      }
    }
    function checkRequests(s) {
      for (const r of [...s.requests]) {
        if (REQUESTS[r.key].done(s, r)) {
          s.money += r.reward;
          s.month0.grants += r.reward;
          s.requests.splice(s.requests.indexOf(r), 1);
          s.requestLog.unshift({ text: r.text, ok: true, date: dateStr(s) });
          requestMet(s, r);
          ev(
            s,
            'good',
            `Harbour board request met: ${r.text}.${r.reward ? ` +$${r.reward.toLocaleString('en-US')}.` : ''}`,
          );
        } else if (s.month >= r.deadline) {
          s.requests.splice(s.requests.indexOf(r), 1);
          s.requestLog.unshift({ text: r.text, ok: false, date: dateStr(s) });
          requestMissed(s, r);
          ev(s, 'bad', `Harbour board request missed: ${r.text}.`);
        }
      }
      s.requestLog.length = Math.min(s.requestLog.length, 8);
    }

    // ---------------------------------------------------------------- charters
    // A ship you can spare is hired out for a set time at a monthly hire. The charterer takes her away, and pays for fuel
    // and pilots; you go on paying the crew. The hire is agreed for the whole time from the market on the day, so a long
    // charter signed in a good month is worth having. What stops it being money for nothing: charterers want a ship that
    // has sailed for you for a year, take at most one in three, offer less for each one already out and for an old one,
    // and nothing she carries counts toward your units, your towns or your share.
    const CHARTER = { service: 12, share: 3, margin: 0.008, crowd: 0.1, worn: 0.03, recall: 2 };
    const CHARTER_TERMS = [
      { months: 6, rate: 1.1 },
      { months: 12, rate: 1 },
      { months: 24, rate: 0.9 },
    ];
    function charterMarket(s, month = s.month) {
      const settle = clamp((month - GENTLE_MONTHS) / RAMP_MONTHS, 0, 1);
      return 1 + settle * ((wander(s, month, 14, 81) - 0.5) * 0.7 + (wander(s, month, 50, 82) - 0.5) * 0.7);
    }
    const hiredOut = s => s.ships.filter(sh => sh.charter || sh.leaving).length;
    const charterRoom = s => Math.floor(s.ships.length / CHARTER.share);
    function charterQuote(s, sh, months) {
      const T = CHARTER_TERMS.find(x => x.months === months),
        crew = crewCost(s, sh),
        out = hiredOut(s) - (sh.charter || sh.leaving ? 1 : 0),
        net =
          (sh.paid || SHIPS[sh.type].price) *
          CHARTER.margin *
          T.rate *
          charterMarket(s) *
          Math.max(0.5, 1 - shipYears(s, sh) * CHARTER.worn) *
          Math.max(0.4, 1 - out * CHARTER.crowd);
      return { hire: Math.round(crew + net), crew: Math.round(crew), net: Math.round(net) };
    }
    // why a ship cannot be hired out today, or null
    function charterCheck(s, sh) {
      if (s.gameOver) return 'The company has ended';
      if (sh.charter || sh.leaving) return `${sh.name} is already promised to a charterer`;
      if (sh.seized) return 'Pirates hold this ship';
      if (sh.state === 'aground') return 'This ship is aground';
      const wait = CHARTER.service - (s.month - (sh.built || 0));
      if (sh.built != null && wait > 0)
        return `Charterers want a ship with a year in service: ${wait} month${wait === 1 ? '' : 's'} to go`;
      if (hiredOut(s) >= charterRoom(s))
        return s.ships.length < CHARTER.share
          ? `Charterers deal with companies of ${CHARTER.share} ships or more`
          : `Charterers take at most one ship in ${CHARTER.share} of yours`;
      return null;
    }
    function charterShip(s, sid, months) {
      const sh = shipById(s, sid);
      if (!sh) return fail('No such ship');
      if (!CHARTER_TERMS.some(x => x.months === months)) return fail('Charters run for 6, 12 or 24 months');
      const why = charterCheck(s, sh);
      if (why) return fail(why);
      sh.leaving = { months, hire: charterQuote(s, sh, months).hire, n: 0 };
      const now = !sh.cargo.length;
      if (now) beginCharter(s, sh);
      return { ok: true, now, ship: sh };
    }
    // changed your mind before she has gone
    function cancelCharter(s, sid) {
      const sh = shipById(s, sid);
      if (!sh || !sh.leaving) return fail('That ship is not about to leave on charter');
      sh.leaving = null;
      return { ok: true };
    }
    function beginCharter(s, sh) {
      const L = sh.leaving,
        r = routeById(s, sh.route),
        home = r && termById(s, r.stops[0]);
      for (const t of s.terms) {
        t.docked = t.docked.filter(i => i !== sh.id);
        t.queue = t.queue.filter(i => i !== sh.id);
      }
      for (const lk of s.locks || []) lk.queue = lk.queue.filter(i => i !== sh.id);
      sh.leaving = null;
      sh.charter = { hire: L.hire, until: s.month + L.months };
      Object.assign(sh, { state: 'charter', cargo: [], path: null, pi: 0, t: 0, dock: 0, wait: 0, si: 0, hold: null });
      sh.fullWait = 0;
      sh.ttWait = 0;
      sh.lockPass = -1;
      if (home) {
        sh.x = (home.berth % N) + 0.5;
        sh.y = ((home.berth / N) | 0) + 0.5;
      }
      ev(
        s,
        'info',
        `${sh.name} has left on charter until ${dateStr({ month: sh.charter.until })}, at $${L.hire.toLocaleString('en-US')} a month.`,
      );
    }
    // back at the first stop of her route, as if she had just come in
    function endCharter(s, sh, quiet) {
      const r = routeById(s, sh.route),
        t = r && termById(s, r.stops[0]);
      sh.charter = null;
      sh.state = 'sail';
      sh.si = 0;
      sh.piloted = true; // the charterer's pilot brought her in
      sh.lapStart = null;
      if (t) {
        sh.x = (t.berth % N) + 0.5;
        sh.y = ((t.berth / N) | 0) + 0.5;
      }
      sh.px = sh.x;
      sh.py = sh.y;
      if (!quiet) ev(s, 'info', `${sh.name} is back from charter${t ? ' at ' + t.name : ''}.`, sh.x, sh.y);
    }
    const recallFee = sh => Math.round(sh.charter.hire * CHARTER.recall);
    function recallShip(s, sid) {
      const sh = shipById(s, sid);
      if (!sh || !sh.charter) return fail('That ship is not on charter');
      const fee = recallFee(sh);
      if (fee > s.money) return fail(`Not enough money: calling it back costs $${fee.toLocaleString('en-US')}`);
      s.money -= fee;
      s.month0.charter = (s.month0.charter || 0) - fee;
      endCharter(s, sh, true);
      return { ok: true, cost: fee };
    }

    // ---------------------------------------------------------------- first steps on the harbour board
    function suggestNames(s) {
      const a = s.suggest && s.towns.find(t => t.id === s.suggest.a),
        b = s.suggest && s.towns.find(t => t.id === s.suggest.b);
      return a && b ? [a.name, b.name] : null;
    }
    // the guided cargo route: producer, buyer, cargo and ship, by name
    function suggestCargo(s) {
      const c = s.suggest && s.suggest.cargo;
      if (!c) return null;
      const ind = s.inds.find(o => o.id === c.ind),
        buyer = c.buyerIsTown ? s.towns.find(t => t.id === c.buyer) : s.inds.find(o => o.id === c.buyer);
      return ind && buyer
        ? {
            from: ind.name,
            to: buyer.name,
            cargo: CARGO[c.cargo].name.toLowerCase(),
            ship: SHIPS[c.ship].name,
            yard: c.yx != null,
            at: [[c.ax, c.ay], [c.bx, c.by], ...(c.yx != null ? [[c.yx, c.yy]] : [])],
          }
        : null;
    }
    // cargo terminals the player built: not the oil rigs' own terminals, not a rival's
    const ownCargoTerms = s => s.terms.filter(t => t.type === 'cargoterm' && !t.builtin && !t.owner);
    // For the guided cargo route: which of its two ends already has one of your cargo terminals in reach. A cargo
    // terminal built somewhere else (a misclick in an earlier step, say) does not count towards it.
    function cargoEnds(s) {
      const c = s.suggest && s.suggest.cargo;
      if (!c) return null;
      const ind = s.inds.find(o => o.id === c.ind),
        buyer = c.buyerIsTown ? s.towns.find(t => t.id === c.buyer) : s.inds.find(o => o.id === c.buyer);
      if (!ind || !buyer) return null;
      const own = ownCargoTerms(s),
        atA = own.filter(t => catchment(s, t).inds.includes(ind));
      const atB = own.filter(t => (c.buyerIsTown ? catchment(s, t).towns : catchment(s, t).inds).includes(buyer));
      // two different terminals: a single terminal reaching both ends cannot make a route on its own
      const both = atA.some(a => atB.some(b => b !== a));
      // and a shipyard the suggested ship can sail from to the first end: buying the ship needs one
      const yardOk = atA.some(t => !!nearestDepot(s, t.berth, SHIPS[c.ship].draft));
      return { a: atA.length > 0, b: atB.length > 0, both, yardOk, built: (atA.length > 0) + (atB.length > 0) };
    }
    // Step 2 wants a second terminal: one of yours reaching the first town and a different one reaching the second.
    // A single terminal near both (the towns can be close) does not make a route on its own.
    // which of the two suggested towns have a passenger terminal of yours
    function paxEnds(s) {
      const own = s.terms.filter(t => t.type === 'paxterm' && !t.owner),
        g = s.suggest;
      const A = g && s.towns.find(t => t.id === g.a),
        B = g && s.towns.find(t => t.id === g.b);
      if (!A || !B) return null;
      return {
        a: own.some(t => catchment(s, t).towns.includes(A)),
        b: own.some(t => catchment(s, t).towns.includes(B)),
      };
    }
    function twoPiers(s) {
      const own = s.terms.filter(t => t.type === 'paxterm' && !t.owner),
        g = s.suggest;
      const A = g && s.towns.find(t => t.id === g.a),
        B = g && s.towns.find(t => t.id === g.b);
      if (!A || !B) return own.length >= 2 && paxTowns(s).size >= 2;
      const atA = own.filter(t => catchment(s, t).towns.includes(A)),
        atB = own.filter(t => catchment(s, t).towns.includes(B));
      return atA.some(a => atB.some(b => b !== a));
    }
    const paxTowns = s =>
      new Set(s.terms.filter(t => t.type === 'paxterm' && !t.owner).flatMap(t => catchment(s, t).towns.map(o => o.id)));
    const ferryName = s => SHIPS[(s.suggest && s.suggest.ship) || 'coastferry'].name;
    const GUIDE = [
      {
        id: 'pier',
        text: s => {
          const n = suggestNames(s);
          return n ? `Build a passenger terminal in ${n[0]}` : 'Build a passenger terminal by a town';
        },
        hint: () =>
          'In the dock at the bottom, click Build, then Passenger terminal, and click the marked shore. A terminal there reaches water deep enough for the ferry in step 4.',
        at: s => (s.suggest && s.suggest.ax != null ? [[s.suggest.ax, s.suggest.ay]] : []),
        cat: 'build',
        reward: 5000,
        check: s => paxTowns(s).size >= 1,
      },
      // the second terminal goes in whichever of the two suggested towns still has none (the first may have gone in either)
      {
        id: 'pier2',
        text: s => {
          const n = suggestNames(s),
            e = paxEnds(s);
          if (!n) return 'Build one in a second town';
          return e && e.a && !e.b
            ? `Build a passenger terminal in ${n[1]}`
            : e && e.b && !e.a
              ? `Build a passenger terminal in ${n[0]}`
              : `Build passenger terminals in ${n[0]} and ${n[1]}`;
        },
        hint: s => {
          const n = suggestNames(s);
          return n
            ? `Build it on the marked shore. ${n[0]} and ${n[1]} are the pair of towns on this map where a first ferry earns most.`
            : 'Pick a town 10 to 40 tiles away on the same water.';
        },
        at: s => {
          const g = s.suggest,
            e = paxEnds(s);
          if (!g || g.bx == null) return [];
          const free = ([x, y]) => !s.terms.some(t => t.x === x && t.y === y);
          const want =
            e && e.a && !e.b
              ? [[g.bx, g.by]]
              : e && e.b && !e.a
                ? [[g.ax, g.ay]]
                : [
                    [g.ax, g.ay],
                    [g.bx, g.by],
                  ];
          return want.filter(free);
        },
        cat: 'build',
        reward: 5000,
        check: s => twoPiers(s),
      },
      {
        id: 'yard',
        text: () => 'Build a shipyard',
        hint: () =>
          'In the dock, click Build, then Shipyard, and place it on the marked shore. New ships sail out from the nearest shipyard on their water.',
        at: s => (s.suggest && s.suggest.yx != null ? [[s.suggest.yx, s.suggest.yy]] : []),
        cat: 'build',
        reward: 5000,
        check: s => s.terms.some(t => t.type === 'depot'),
      },
      {
        id: 'route',
        text: s => `Open a ${ferryName(s).toLowerCase()} route and buy a ship`,
        hint: s =>
          `In the dock at the bottom of the screen, click Routes, then ${ferryName(s)}. Click your two passenger terminals on the map, then click "Open route + buy ship". The panel shows the profit to expect before you open it.`,
        cat: 'route',
        reward: 10000,
        check: s => s.routes.some(r => SHIPS[r.shipType].kind === 'pax' && s.ships.some(sh => sh.route === r.id)),
      },
      {
        id: 'first',
        text: () => 'Deliver your first 200 passengers',
        hint: () =>
          'The Routes button in the top bar shows what each route earns. The first month costs more than it earns, because the ship has to sail out from the shipyard.',
        reward: 5000,
        check: s => ((s.cargoTotals && s.cargoTotals.pax) || 0) >= 200,
      },
      {
        id: 'cterms',
        text: s => {
          const c = suggestCargo(s),
            e = cargoEnds(s);
          if (c && e && e.both && !e.yardOk) return `Build a shipyard the ${c.ship.toLowerCase()} can sail from`;
          return c
            ? `Build cargo terminals by ${c.from} and ${c.to}${e && e.built === 1 ? ' (1 of 2 built)' : ''}`
            : 'Build two cargo terminals';
        },
        hint: s => {
          const c = suggestCargo(s);
          return c
            ? `${c.from} makes ${c.cargo} and ${c.to} buys it. Build › Cargo terminal on each marked shore: a cargo terminal collects from industries within 5 tiles.${c.yard ? ` The ${c.ship.toLowerCase()} cannot reach your first shipyard, so build a second one on the marked shore too.` : ''}`
            : 'A cargo terminal collects from industries within 5 tiles. Put one by a mine, forest or farm, and one by a place that buys what it makes.';
        },
        at: s => {
          const c = suggestCargo(s),
            e = cargoEnds(s);
          if (!c) return [];
          return c.at.filter((p, k) => !(e && ((k === 0 && e.a) || (k === 1 && e.b))));
        },
        cat: 'build',
        reward: 5000,
        check: s => {
          const e = cargoEnds(s);
          if (e) return e.both && e.yardOk;
          return (
            ownCargoTerms(s).length >= 2 &&
            ownCargoTerms(s).some(t => CARGO_KEYS.some(c => c !== 'pax' && supplies(s, t, c)))
          );
        },
      },
      {
        id: 'cargo',
        text: s => {
          const c = suggestCargo(s);
          return c ? `Open a ${c.ship.toLowerCase()} route from ${c.from} to ${c.to}` : 'Start a cargo route';
        },
        hint: s => {
          const c = suggestCargo(s);
          return c
            ? `Routes in the dock, then ${c.ship}. Click the terminal by ${c.from}, then the one by ${c.to}, then "Open route + buy ship".`
            : 'Routes in the dock, then a cargo ship. Click your two cargo terminals, then "Open route + buy ship".';
        },
        cat: 'route',
        reward: 10000,
        check: s =>
          s.routes.some(r => SHIPS[r.shipType].kind === 'cargo') && s.ships.some(sh => SHIPS[sh.type].kind === 'cargo'),
      },
      // four steps that show the rest of the coast: digging channels, rivers with rapids, pirates and the sea itself.
      // Each pays back what the cheapest way to do it costs. A step that does not apply on this map (no rapids on your
      // land, erosion switched off) is passed over.
      {
        id: 'dredge',
        text: () => 'Dredge a channel',
        hint: () =>
          'Ships need water deep enough for them: 0.6 for small craft, 2 for coastal ships, 5 for big ones (the Depth classes overlay shows which is which). In the dock, click Dredge, then Dredge to open water, and drag a rectangle over shallow water, by a terminal or across a sandbar. Dredged water slowly silts back, and dredging it again costs half.',
        cat: 'dredge',
        reward: 5000,
        check: s => !!(s.guide.did && s.guide.did.dredge),
      },
      {
        id: 'lock',
        text: () => 'Build a lock on the rapids',
        hint: () =>
          'White water on a river (rapids) blocks every ship. A lock in the middle of the rapids lets small craft and coastal ships through, one at a time, and opens the river to the towns, forests and factories upstream. In the dock, click Build, then Lock, and click the marked rapids.',
        at: s => {
          const i = lockSite(s);
          return i < 0 ? [] : [[i % N, (i / N) | 0]];
        },
        cat: 'build',
        reward: LOCK.cost,
        skip: s => lockSite(s) < 0,
        check: s => (s.locks || []).length > 0,
      },
      {
        id: 'guard',
        text: () => 'Buy a coast guard ship and post it at your ports',
        hint: () =>
          `Towns remember the Harbour board requests you miss. At ${PIRATE_AT} misses, from the third year, a town turns to piracy: its boats raid loaded cargo ships and hold them for a price. So may a town none of your ships serve. In the dock, click Coast guard, then Tender, click one to three of your terminals, then Buy. A tender fails half the time; cutters and patrol boats, unlocked later, do better.`,
        cat: 'guard',
        reward: GUARDS.tender.price,
        check: s => (s.guards || []).some(g => !g.owner && !GUARDS[g.type].breaker),
      },
      {
        id: 'defence',
        text: () => 'Build a sea defence',
        hint: () =>
          `From January ${START_YEAR + Math.floor(ERODE_FROM / 12)} the sea wears the coast away: each January it marks stretches of exposed shore, and a year later they are gone, with anything built on them. In the dock, click Sea defences: a seawall guards its own tile and the eight around it, a groin holds sand on the shore, and a breakwater in open water calms the sea behind it. Put a seawall on the shore beside one of your terminals. The Coastal change overlay shows the shore the sea will take next.`,
        cat: 'defence',
        reward: DEFENCES.seawall.cost,
        skip: s => !coastalOn(s, 'erosion'),
        check: s => (s.defences || []).length > 0,
      },
      {
        id: 'k1',
        text: () => 'Reach 1,000 units delivered',
        hint: () =>
          'A busy route earns more with a second ship. Watch the Routes panel: a route in the red needs fewer ships or a different pair of stops.',
        reward: 10000,
        check: s => s.delivered >= 1000,
      },
      {
        id: 'k5',
        text: () => 'Reach 5,000 units: the Harbour line milestone',
        hint: () =>
          'It unlocks tankers and deep-water berths. The Harbour board button in the top bar lists the current requests.',
        reward: 0,
        check: s => s.delivered >= 5000,
      },
    ];
    // rapids on your land where a lock can go (-1 if none): a lock step's mark, and whether it applies at all
    function lockSite(s) {
      for (let i = 0; i < N * N; i++)
        if (s.rapid[i] === 1) {
          const x = i % N,
            y = (i / N) | 0,
            e = lockCheck(s, x, y);
          if (!e || e === 'Not enough money') return i;
        }
      return -1;
    }
    function didStep(s, k) {
      if (s.guide) (s.guide.did || (s.guide.did = {}))[k] = true;
    }
    function stepText(s, st) {
      return typeof st.text === 'function' ? st.text(s) : st.text;
    }
    function guideNext(s) {
      const g = s.guide;
      if (!g || g.off) return null;
      return GUIDE.find(st => !g.done.includes(st.id)) || null;
    }
    // The card can be hidden and shown again; the steps still tick off and pay their grants while it is hidden.
    // (g.off is for scenarios, which have no First steps at all.)
    function setGuide(s, on) {
      if (!s.guide) s.guide = { done: [], off: false };
      s.guide.hidden = !on;
      return { ok: true };
    }
    function checkGuide(s) {
      const g = s.guide;
      if (!g || g.off) return;
      for (const st of GUIDE) {
        if (g.done.includes(st.id)) continue;
        if (st.skip && st.skip(s)) {
          g.done.push(st.id);
          (g.paid || (g.paid = [])).push(st.id);
          continue;
        } // does not apply on this map
        if (!st.check(s)) break;
        g.done.push(st.id);
        const pay = s.sandbox || (g.paid && g.paid.includes(st.id)) ? 0 : st.reward;
        (g.paid || (g.paid = [])).push(st.id);
        if (pay) {
          s.money += pay;
          s.month0.grants += pay;
        }
        ev(s, 'good', `First steps: ${stepText(s, st)}${pay ? ` (+$${pay.toLocaleString('en-US')})` : ''}.`);
      }
    }

    // ---------------------------------------------------------------- challenges: optional goals, checked monthly
    // Ten regular challenges, and five hard ones (hard: true) that take a very large company or many years of play
    const DEBT_OWED = 100000,
      DEBT_MONTHS = 12; // Debt free: how much must be owed, and for how many month ends in a row
    // Ten good years: whether each of the last ten years, counted back from this month end, had a delivery in it. A month
    // recorded before 2026-12-24 did not note its deliveries, so one that earned anything counts.
    function tenWorkingYears(s) {
      const h = s.history.slice(-120);
      if (h.length < 120) return false;
      for (let y = 0; y < 10; y++)
        if (!h.slice(y * 12, y * 12 + 12).some(m => (m.moved != null ? m.moved > 0 : m.income > 0))) return false;
      return true;
    }
    const CHALLENGES = [
      { id: 'fleet', name: 'Fleet of twenty', text: 'Run 20 ships at once.', test: s => s.ships.length >= 20 },
      {
        id: 'black',
        name: 'All in the black',
        text: 'Five routes at least a year old, every route with a profitable year.',
        test: s =>
          s.routes.filter(r => s.month - (r.created || 0) >= 12).length >= 5 &&
          s.routes.every(r => trailingYear(r) > 0),
      },
      {
        id: 'upriver',
        name: 'Upriver',
        text: 'Take 50 ships through locks.',
        test: s => (s.locks || []).reduce((a, l) => a + l.passes, 0) >= 50,
      },
      {
        id: 'cruise',
        name: 'Cruise line',
        text: 'Run a cruise ship.',
        test: s => s.ships.some(sh => sh.type === 'liner'),
      },
      {
        id: 'top',
        name: 'Top of the market',
        text: 'Hold 80% of the market while a rival runs ships.',
        test: s => marketMonth(s, 0.8),
      },
      {
        id: 'debt',
        name: 'Debt free',
        text: 'Owe the bank $100,000 or more for 12 months running once it charges interest (from the third year), then repay all of it.',
        test: s => (s.debtRun || 0) >= DEBT_MONTHS && s.loan === 0,
      },
      {
        id: 'value',
        name: 'Millionaire',
        text: 'Reach a company value of $1,000,000.',
        test: s => companyValue(s) >= 1e6,
      },
      {
        id: 'manifest',
        name: 'Full manifest',
        text: 'Deliver every kind of cargo at least once.',
        test: s => CARGO_KEYS.every(c => (s.cargoTotals[c] || 0) > 0),
      },
      {
        id: 'mixed',
        name: 'Mixed fleet',
        text: 'Run eight different kinds of ship at once.',
        test: s => new Set(s.ships.map(sh => sh.type)).size >= 8,
      },
      {
        id: 'hunter',
        name: 'Pirate hunter',
        text: 'Sink 10 pirate boats with your coast guard.',
        test: s => (s.piratesSunk || 0) >= 10,
      },
      { id: 'fifty', name: 'Armada', hard: true, text: 'Run 50 ships at once.', test: s => s.ships.length >= 50 },
      {
        id: 'ferries',
        name: 'Ferry fleet',
        hard: true,
        text: 'Carry 250,000 passengers.',
        test: s => (s.cargoTotals.pax || 0) >= 250000,
      },
      {
        id: 'land',
        name: 'Landowner',
        hard: true,
        text: 'Own every region of the map (regions map only).',
        test: s => !!s.regions && s.regions.owned.length >= REGION_GRID.length,
      },
      {
        id: 'decade',
        name: 'Ten good years',
        hard: true,
        text: 'Run the company for ten years, delivering something in every one of them, and end them with money in the bank.',
        test: s => s.month >= 119 && s.money > 0 && tenWorkingYears(s),
      }, // checked as the 120th month ends
      {
        id: 'multi',
        name: 'Multimillionaire',
        hard: true,
        text: 'Reach a company value of $10,000,000.',
        test: s => companyValue(s) >= 1e7,
      },
    ];
    function checkChallenges(s) {
      if (!s.challenges) s.challenges = {};
      for (const c of CHALLENGES)
        if (!s.challenges[c.id] && c.test(s)) {
          s.challenges[c.id] = dateStr(s);
          ev(s, 'good', `Challenge complete: ${c.name}.`);
        }
    }

    // ---------------------------------------------------------------- endings
    // Besides foreclosure, a company can end three ways, and win one. In free play (not sandbox, not a scenario) reaching
    // the Shipping empire milestone with no loan wins, and the game goes on; from then, or from year 25, the owner can retire
    // and take a score. Outside the sandbox, rival lines carrying three quarters of the trade for two years buy the
    // company out, and five losing years in a row turn the shareholders against the owner. Both build up over years,
    // with warnings on the way, and a single good month or year starts the count again.
    const WIN = MILESTONES.find(m => m.title === 'Shipping empire'),
      WIN_AT = WIN.at; // 600,000 units delivered
    const RETIRE_FROM = 24 * 12; // the first month of year 25
    const TAKEOVER = { from: 48, share: 0.25, months: 24, warn: [12, 18] }; // from year 5: your share at or below 25%
    // Shareholders also want a company that grows. A year is flat when it delivers no more than 3% over the best of the years
    // before it and puts less than 3% of the company's value into ships, ports and land. From the fourth flat year in a row
    // they take a fifth of the cash above $100,000 as a dividend; after eight they vote you out. Free play only, from year 4,
    // and never once a shipping empire is built.
    const FLAT = { grow: 1.03, spend: 0.03, warn: [2, 3], dividend: 4, share: 0.2, keep: 100000, out: 8 };
    const REVOLT = { from: 36, years: 5, warn: [3, 4] }; // years that start from year 4 count
    const ENDINGS = ['bank', 'takeover', 'revolt', 'retired'];
    const freePlay = s => !s.sandbox && !s.scenario;
    function endGame(s, kind, extra) {
      s.gameOver = true;
      s.ending = { kind, month: s.month, ...extra };
    }
    // The score: points for what the company is worth, what it carried, the challenges it met, and the Shipping empire, with
    // more for reaching it sooner. Each part is listed, so a player can see what a choice is worth.
    // A company nobody has played yet: still in its first month, with its starting cash, name, debt and land, and nothing
    // built, bought, dug or sailed. Anything a player does leaves a mark on one of these (every purchase or loan moves
    // the cash), and the marks are saved, so a company played for a minute and reloaded still counts as played.
    function untouched(s) {
      const start =
        s.scenario && SCENARIOS[s.scenario.id]
          ? SCENARIOS[s.scenario.id].money
          : s.sandbox
            ? SANDBOX_MONEY
            : START_MONEY;
      return (
        s.month === 0 &&
        s.money === start &&
        s.loan === 0 &&
        !s.maxLoan &&
        !(s.guide && s.guide.hidden) &&
        s.companyName === 'Coastwise Shipping' &&
        !s.gameOver &&
        s.routes.length === 0 &&
        s.ships.length === 0 &&
        (s.guards || []).length === 0 &&
        (s.defences || []).length === 0 &&
        !s.terms.some(t => !t.builtin && !t.owner) &&
        !(s.regions && s.regions.owned.length > 1) &&
        !s.dredged.some(v => v > 0) &&
        (s.dockFee == null || s.dockFee === 1) &&
        (s.fareLevel == null || s.fareLevel === 1)
      );
    }
    const SCORE_FLEET_AFTER = 12; // months a ship must have sailed before it counts toward the score
    function scoreOf(s) {
      const done = CHALLENGES.filter(c => s.challenges && s.challenges[c.id]);
      const parts = [
        { label: 'Company value, a point per $1,000', pts: Math.max(0, Math.floor(companyValue(s) / 1000)) },
        { label: 'Units delivered, a point per 100', pts: Math.floor(s.delivered / 100) },
        {
          label: `Challenges, ${done.filter(c => !c.hard).length} at 250 and ${done.filter(c => c.hard).length} hard at 1,000`,
          pts: done.reduce((a, c) => a + (c.hard ? 1000 : 250), 0),
        },
      ];
      // The fleet earns its own points, so building one counts as well as holding cash: a point per $2,000 of what its ships
      // cost new (company value counts them only at what they would sell for). A ship counts after a year in service, so
      // buying ships just before retiring does not pay.
      const fleet = s.ships.filter(sh => sh.built == null || s.month - sh.built >= SCORE_FLEET_AFTER);
      if (fleet.length)
        parts.splice(1, 0, {
          label: `Fleet: ${fleet.length} ship${fleet.length === 1 ? '' : 's'} a year or more in service, a point per $2,000 of what they cost`,
          pts: Math.floor(fleet.reduce((a, sh) => a + SHIPS[sh.type].price, 0) / 2000),
        });
      if (s.won)
        parts.push({
          label: `A shipping empire in year ${Math.floor(s.won.month / 12) + 1}: 2,000, and 100 for each year under 25`,
          pts: 2000 + 100 * Math.max(0, 25 - (Math.floor(s.won.month / 12) + 1)),
        });
      return { total: parts.reduce((a, p) => a + p.pts, 0), parts };
    }
    function retireCheck(s) {
      if (s.gameOver) return 'The company has already ended';
      if (!freePlay(s))
        return s.sandbox ? 'There is no score to retire with in the sandbox' : 'A scenario ends with its own goal';
      if (!s.won && s.month < RETIRE_FROM)
        return `You can retire from January ${START_YEAR + RETIRE_FROM / 12}, or once you build a shipping empire`;
      return null;
    }
    function retire(s) {
      const why = retireCheck(s);
      if (why) return fail(why);
      const sc = scoreOf(s);
      endGame(s, 'retired', { score: sc.total });
      ev(s, 'good', `You retire from ${s.companyName} with a score of ${sc.total.toLocaleString('en-US')}.`);
      return { ok: true, score: sc };
    }
    // What a rival line is worth, on the same footing as companyValue: cash, its ships at their depreciated value (a ship
    // with no build date counts as new) and half the cost of its own terminals.
    function rivalValue(s, rv) {
      let v = rv.money || 0;
      for (const sh of s.rivalShips || [])
        if (sh.owner === rv.id) {
          const years = sh.built == null ? 0 : Math.max(0, (s.month - sh.built) / 12);
          v += Math.round(SHIPS[sh.type].price * Math.max(0.15, 0.7 - years * 0.06));
        }
      for (const t of s.terms) if (t.owner === rv.id && BUILD[t.type]) v += BUILD[t.type].cost * 0.5;
      return Math.round(v);
    }
    // The rival that would buy the company: the one named at the first warning, if it is still trading and still worth
    // more than the company; otherwise the most valuable rival worth more; none if no rival can afford it.
    function takeoverBuyer(s) {
      const mine = companyValue(s),
        able = (s.rivals || []).filter(rv => rivalValue(s, rv) > mine);
      if (!able.length) return null;
      return (
        able.find(rv => rv.id === s.takeoverBy) ||
        able.reduce((b, rv) => (rivalValue(s, rv) > rivalValue(s, b) ? rv : b))
      );
    }
    // Buying back shares fends off one takeover, once a game: from the first warning, for a fifth of the company's value
    // (at least $50,000), paid in cash. The count of months starts again.
    function fendCost(s) {
      return Math.max(50000, Math.round((companyValue(s) * 0.2) / 1000) * 1000);
    }
    function fendCheck(s) {
      if (s.gameOver) return 'The company has already ended';
      if (s.sandbox) return 'There are no takeovers in the sandbox';
      if (s.fended != null) return 'You have already bought back your shares once';
      if ((s.takeoverRun || 0) < TAKEOVER.warn[0]) return 'Nobody is trying to buy the company';
      if (s.money < fendCost(s))
        return `Buying back your shares costs ${'$' + fendCost(s).toLocaleString('en-US')} in cash`;
      return null;
    }
    function fendOff(s) {
      const why = fendCheck(s);
      if (why) return fail(why);
      const cost = fendCost(s);
      s.money -= cost;
      s.month0.buyback = (s.month0.buyback || 0) + cost;
      // a fifth of the shares leave the books at what was paid in for them, and the rest of the price comes out of
      // retained earnings
      const paidIn = s.books.capital / 5;
      s.books.capital -= paidIn;
      s.books.retained -= cost - paidIn;
      s.fended = s.month;
      s.takeoverRun = 0;
      s.takeoverBy = null;
      ev(
        s,
        'good',
        `${s.companyName} has bought back its shares for $${cost.toLocaleString('en-US')}: the takeover is off. This can be done only once.`,
      );
      return { ok: true, cost };
    }
    // whether the year just ended was flat, from the cash history; null when the history does not say (a save from before it
    // noted what each month delivered and spent)
    function flatYear(s) {
      const h = s.history,
        n = h.length;
      if (n < 24 || h.slice(-24).some(m => m.moved == null || m.spent == null)) return null;
      const sum = (from, k) => h.slice(from, from + 12).reduce((a, m) => a + (m[k] || 0), 0);
      let best = 0;
      for (let from = n - 24; from >= 0; from -= 12) best = Math.max(best, sum(from, 'moved'));
      if (sum(n - 12, 'moved') > best * FLAT.grow) return false;
      // money put into the company is no answer while a third of the towns it serves have turned their backs on it
      const mine = s.terms.filter(t => !t.owner && !t.builtin),
        served = s.towns.filter(t => mine.some(q => catchment(s, q).towns.includes(t)));
      const spurned = served.length > 0 && served.filter(t => t.shut).length * 3 >= served.length;
      return spurned || sum(n - 12, 'spent') < Math.max(1, companyValue(s)) * FLAT.spend;
    }
    function endingsMonthly(s) {
      if (s.sandbox) return;
      // the Shipping empire: free play only, and the loan must be paid off
      if (freePlay(s) && !s.won && s.delivered >= WIN_AT) {
        if (s.loan > 0) {
          if (!s.winAsk) {
            s.winAsk = true;
            ev(
              s,
              'info',
              `You have carried ${WIN_AT.toLocaleString('en-US')} units. Pay off the loan to finish as a shipping empire.`,
            );
          }
        } else {
          s.won = { month: s.month, seen: false };
          s.won.score = scoreOf(s).total;
          ev(
            s,
            'good',
            `You have built a shipping empire: ${WIN_AT.toLocaleString('en-US')} units carried, and no debts. Score so far ${s.won.score.toLocaleString('en-US')}. Sail on, or retire from Goals.`,
          );
        }
      }
      // a hostile takeover: a month counts when rival ships run and your share of the cargo moved is 25% or less. The
      // buyer must be worth more than the company; the one named in the first warning stays the one named while it can.
      if (s.month >= TAKEOVER.from) {
        const sh = marketShare(s);
        if (!(s.rivalShips || []).length || (sh != null && sh > TAKEOVER.share)) {
          s.takeoverRun = 0;
          s.takeoverBy = null;
          s.takeoverWait = false;
        } else if (sh != null) {
          s.takeoverRun = Math.min(TAKEOVER.months, (s.takeoverRun || 0) + 1);
          const B = takeoverBuyer(s);
          if (s.takeoverRun === TAKEOVER.warn[0] || (s.takeoverBy == null && B)) s.takeoverBy = B ? B.id : null;
          const who = B ? B.name : 'a rival line',
            fend = s.fended == null ? ' Buying back your shares, once, from Goals, fends it off.' : '';
          if (s.takeoverRun >= TAKEOVER.months) {
            if (B) {
              endGame(s, 'takeover', { name: B.name });
              ev(
                s,
                'bad',
                `${B.name} has bought out the shareholders of ${s.companyName}. Rival lines carried three quarters of the trade for two years.`,
              );
              return;
            }
            if (!s.takeoverWait) {
              s.takeoverWait = true;
              ev(
                s,
                'warn',
                `Rival lines have carried three quarters of the trade for two years, but none is yet worth enough to buy ${s.companyName}. The first that is will.${fend}`,
              );
            }
          } else if (TAKEOVER.warn.includes(s.takeoverRun))
            ev(
              s,
              'warn',
              `Rival lines have carried three quarters or more of the trade for ${s.takeoverRun} months running. At ${TAKEOVER.months}, ${B ? who + ' buys the company out' : 'a rival line worth more than you buys the company out'}. Win back a month above ${Math.round(TAKEOVER.share * 100)}% to start the count again.${fend}`,
            );
        }
      }
      if (s.month % 12 === 11 && freePlay(s) && !s.won && s.month - 11 >= REVOLT.from && flatYear(s) !== null) {
        if (!flatYear(s)) s.flatYears = 0;
        else {
          s.flatYears = (s.flatYears || 0) + 1;
          const n = s.flatYears,
            how =
              'Carry 3% more in a year than in the best of the nine before it, or put 3% of what the company is worth into ships, ports or land, to win them round. The second does not count while a third of the towns you serve have turned their backs on you.';
          if (n >= FLAT.out) {
            endGame(s, 'revolt', { flat: true });
            ev(
              s,
              'bad',
              `After ${FLAT.out} years without growth, the shareholders of ${s.companyName} have voted you out.`,
            );
            return;
          }
          // a dividend is a share of the profits kept so far: there is none to take from a company with none
          const spare = n >= FLAT.dividend ? Math.round((s.money - FLAT.keep) * FLAT.share) : 0,
            pay = Math.max(0, Math.min(spare, Math.floor(s.books.retained)));
          if (pay) {
            s.books.retained -= pay;
            s.money -= pay;
            s.month0.dividend = (s.month0.dividend || 0) + pay;
            ev(
              s,
              'bad',
              `${n} years without growth: the shareholders have taken a dividend of $${pay.toLocaleString('en-US')}. At ${FLAT.out} they vote you out. ${how}`,
            );
          } else if (n >= FLAT.warn[0])
            ev(
              s,
              'warn',
              `${n} years without growth. From the ${FLAT.dividend}th the shareholders take a share of the cash each year, and at ${FLAT.out} they vote you out. ${how}`,
            );
        }
      }
      // a shareholder revolt: counted at the end of each calendar year from year 4. A year counts against you only if it
      // lost money and the company is worth less than a year before: heavy investment that builds value is not punished.
      if (s.month % 12 === 11) {
        const value = companyValue(s),
          before = s.yearValue;
        s.yearValue = value;
        if (s.month - 11 >= REVOLT.from) {
          const year = s.history
            .filter(h => h.m > s.month - 12 && h.m <= s.month)
            .reduce((a, h) => a + (h.net ?? h.profit), 0);
          const fell = before == null || value < before; // a save from before this rule has no figure: the loss alone counts
          if (year >= 0) s.lossYears = 0;
          else if (!fell) {
            s.lossYears = 0;
            ev(
              s,
              'info',
              `A losing year ($${Math.round(-year).toLocaleString('en-US')}), but ${s.companyName} is worth more than a year ago, so the shareholders are content.`,
            );
          } else {
            s.lossYears = (s.lossYears || 0) + 1;
            if (s.lossYears >= REVOLT.years) {
              endGame(s, 'revolt');
              ev(
                s,
                'bad',
                `After ${REVOLT.years} losing years in a row, each leaving the company worth less, the shareholders of ${s.companyName} have voted you out.`,
              );
              return;
            }
            if (REVOLT.warn.includes(s.lossYears))
              ev(
                s,
                'warn',
                `${s.lossYears} losing years in a row with the company worth less each time (this year $${Math.round(-year).toLocaleString('en-US')} lost, value down $${Math.round(before == null ? 0 : before - value).toLocaleString('en-US')}). After ${REVOLT.years}, the shareholders vote you out. A year in profit, or one that leaves the company worth more, starts the count again.`,
              );
          }
        }
      }
    }
    function endingStatus(s) {
      const B = takeoverBuyer(s);
      return {
        score: freePlay(s) ? scoreOf(s) : null,
        won: s.won || null,
        winAt: WIN_AT,
        retire: retireCheck(s),
        retireFrom: RETIRE_FROM,
        takeover: {
          run: s.takeoverRun || 0,
          months: TAKEOVER.months,
          share: TAKEOVER.share,
          from: TAKEOVER.from,
          by: B ? B.name : null,
          fend: fendCheck(s),
          fendCost: fendCost(s),
          fended: s.fended != null,
        },
        revolt: { years: s.lossYears || 0, of: REVOLT.years, from: REVOLT.from },
        flat: { years: s.flatYears || 0, of: FLAT.out, dividend: FLAT.dividend },
        bank: { months: s.negMonths || 0 },
        ending: s.ending || null,
        freePlay: freePlay(s),
      };
    }

    // ---------------------------------------------------------------- scenarios: a fixed map, a goal and a deadline
    // `months` is the time a new company gets. Oil boom and Market leader had twice as long before 2026-12-24 (`was`): a
    // company begun then keeps the time it was promised, so its own deadline is kept with it (s.scenario.months).
    const SCENARIOS = {
      ferry: {
        name: 'Ferry company',
        seed: 6101,
        money: 200000,
        months: 60,
        only: 'pax',
        goal: 'Carry 15,000 passengers',
        say: time => `Passenger ships only. Carry 15,000 passengers within ${time}.`,
        progress: s => (s.cargoTotals.pax || 0) / 15000,
      },
      oil: {
        name: 'Oil boom',
        seed: 7207,
        money: 320000,
        months: 24,
        was: 48,
        goal: 'Deliver 20,000 units of oil and fuel',
        say: time => `Deliver 20,000 units of oil and fuel within ${time}. Tankers unlock at 5,000 units delivered.`,
        progress: s => ((s.cargoTotals.oil || 0) + (s.cargoTotals.fuel || 0)) / 20000,
      },
      leader: {
        name: 'Market leader',
        seed: 8311,
        money: 250000,
        months: 48,
        was: 96,
        goal: 'Hold 60% of the market for 12 months running',
        say: time =>
          `Rival lines arrive after six months instead of two years. Within ${time}, hold at least 60% of the market for twelve months in a row.`,
        progress: s => (s.scenario.streak || 0) / 12,
      },
    };
    const inYears = months =>
      [
        'no time',
        'one year',
        'two years',
        'three years',
        'four years',
        'five years',
        'six years',
        'seven years',
        'eight years',
      ][months / 12] || months + ' months';
    for (const D of Object.values(SCENARIOS)) D.brief = D.say(inYears(D.months));
    // how long this company has: its own deadline, or the one its scenario had before deadlines were kept with the company
    const scenarioMonths = sc => {
      const D = SCENARIOS[sc.id];
      return sc.months != null ? sc.months : D.was || D.months;
    };
    function scenarioStatus(s) {
      const sc = s.scenario,
        D = sc && SCENARIOS[sc.id];
      if (!D) return null;
      const months = scenarioMonths(sc);
      return {
        id: sc.id,
        name: D.name,
        brief: D.say(inYears(months)),
        goal: D.goal,
        progress: Math.min(1, D.progress(s)),
        monthsLeft: Math.max(0, sc.start + months - s.month),
        done: sc.done,
        failed: sc.failed,
      };
    }
    function checkScenario(s) {
      const sc = s.scenario,
        D = sc && SCENARIOS[sc.id];
      if (!D || sc.done || sc.failed) return;
      if (sc.id === 'leader') sc.streak = marketMonth(s, 0.6) ? (sc.streak || 0) + 1 : 0; // any month that does not count starts the run again
      if (D.progress(s) >= 1) {
        sc.done = true;
        ev(s, 'good', `Scenario won: ${D.name}.`);
      } else if (s.month + 1 >= sc.start + scenarioMonths(sc)) {
        sc.failed = true;
        ev(s, 'bad', `Scenario lost: ${D.name}. The deadline has passed.`);
      }
    }

    // ---------------------------------------------------------------- supply chains: who could trade with whom, and who does
    function chainLinks(s) {
      const out = [],
        served = new Set();
      for (const r of s.routes) {
        if (!s.ships.some(sh => sh.route === r.id && !sh.charter)) continue;
        // a link counts only where the stops' orders let the cargo on at one end and off at the other
        r.stops.forEach((a, ka) =>
          r.stops.forEach((b, kb) => {
            if (a === b) return;
            const ta = termById(s, a),
              tb = termById(s, b);
            if (!ta || !tb) return;
            const lo = orderOf(r, ka).load,
              un = orderOf(r, kb).unload,
              ca = catchment(s, ta),
              cb = catchment(s, tb);
            for (const c of SHIPS[r.shipType].carries) {
              if ((lo && !lo.includes(c)) || (un && !un.includes(c))) continue;
              for (const p of [...ca.inds, ...(c === 'pax' ? ca.towns : [])])
                for (const q of [...cb.inds, ...cb.towns]) served.add(p.id + '>' + q.id + '>' + c);
            }
          }),
        );
      }
      const takers = c => [
        ...s.inds.filter(o => (IND[o.type].accepts || []).includes(c)),
        ...(TOWN_CARGO.includes(c) ? s.towns : []),
      ];
      for (const p of s.inds) {
        const c = IND[p.type].makes;
        if (!c) continue;
        const near = takers(c)
          .filter(q => q !== p)
          .map(q => ({ q, d: dist(p.x, p.y, q.x, q.y) }))
          .sort((a, b) => a.d - b.d);
        near.forEach(({ q }, k) => {
          const on = served.has(p.id + '>' + q.id + '>' + c);
          if (on || k < 2) out.push({ ax: p.x + 0.5, ay: p.y + 0.5, bx: q.x + 0.5, by: q.y + 0.5, c, served: on });
        });
      }
      return out;
    }
    function chainSummary(s) {
      const L = s.last || s.month0,
        by = {};
      for (const o of s.inds) {
        const k = o.type;
        const b = by[k] || (by[k] = { n: 0, made: 0, moved: 0 });
        b.n++;
        b.made += o.lastMade || 0;
        b.moved += o.lastMoved || 0;
      }
      const towns = {
        n: s.towns.length,
        pop: s.towns.reduce((a, t) => a + t.pop, 0),
        made: s.towns.reduce((a, t) => a + (t.lastMade || 0), 0),
        moved: s.towns.reduce((a, t) => a + (t.lastMovedPax || 0), 0),
      };
      return { inds: by, towns, delivered: Object.assign({}, L.amt || {}) };
    }

    // ---------------------------------------------------------------- inspection helpers
    function heightAt(s, fx, fy) {
      fx = clamp(fx, 0, N - 0.001);
      fy = clamp(fy, 0, N - 0.001);
      const x = Math.floor(fx),
        y = Math.floor(fy),
        u = fx - x,
        v = fy - y;
      const c = (i, j) => s.hc[j * NC + i];
      return (
        c(x, y) * (1 - u) * (1 - v) + c(x + 1, y) * u * (1 - v) + c(x, y + 1) * (1 - u) * v + c(x + 1, y + 1) * u * v
      );
    }
    function entityAt(s, x, y) {
      const t = s.terms.find(o => o.x === x && o.y === y && !o.builtin);
      if (t) return { kind: 'term', o: t };
      const lk = (s.locks || []).find(l => l.x === x && l.y === y);
      if (lk) return { kind: 'lock', o: lk };
      const df = defenceAt(s, x, y);
      if (df) return { kind: 'defence', o: df };
      if (s.stack && s.stack[idx(x, y)]) return { kind: 'stack', o: { x, y, name: 'Sea stack' } };
      if (s.rapid[idx(x, y)] === 1) return { kind: 'rapids', o: { x, y } };
      const id = s.occ[idx(x, y)];
      if (id) {
        const o = s.towns.find(v => v.id === id) || s.inds.find(v => v.id === id);
        if (o) return { kind: o.kind === 'town' ? 'town' : 'ind', o };
      }
      const tw = s.towns.find(v => Math.max(Math.abs(v.x - x), Math.abs(v.y - y)) <= townRadius(v));
      if (tw) return { kind: 'town', o: tw };
      return null;
    }
    function shipNear(s, fx, fy) {
      let best = null,
        bd = 0.9;
      for (const sh of [...s.ships.filter(x => !x.charter), ...(s.rivalShips || [])]) {
        const d = Math.hypot(sh.x - fx, sh.y - fy);
        if (d < bd) {
          bd = d;
          best = sh;
        }
      }
      return best;
    }

    // ---------------------------------------------------------------- save / load
    function b64(u8) {
      if (typeof btoa === 'function') {
        let str = '';
        for (let i = 0; i < u8.length; i += 8192) str += String.fromCharCode.apply(null, u8.subarray(i, i + 8192));
        return btoa(str);
      }
      return Buffer.from(u8).toString('base64');
    }
    function unb64(str) {
      if (typeof atob === 'function') {
        const bin = atob(str),
          u8 = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
        return u8;
      }
      return new Uint8Array(Buffer.from(str, 'base64'));
    }
    const TYPED = ['hc', 'depth', 'kind', 'dredged', 'trees', 'occ', 'rapid', 'reef', 'stack', 'tideAmp', 'expo'];
    // what a company in play holds that is not written out as it stands: worked out again on loading, or written below
    const NOT_SAVED = new Set([
      'batchWater',
      'crossed',
      'stepCost',
      'compMark',
      'compGen',
      'dirty',
      'events',
      'comp',
      'pathCache',
      'astar',
      'catchCache',
      'pathStats',
      'ice',
      'iceOpen',
      'hc0',
    ]);
    function serialize(s) {
      const o = {};
      for (const k of Object.keys(s)) {
        if (NOT_SAVED.has(k)) continue;
        if (k === 'depth' || k === 'occ') continue; // worked out again on loading, with the tiles that differ kept (below)
        if (TYPED.includes(k)) {
          const a = s[k];
          o[k] = sparseOf(a) || { t: a.constructor.name, d: b64(new Uint8Array(a.buffer, a.byteOffset, a.byteLength)) };
        } else if (k === 'ships' || k === 'rivalShips')
          o[k] = s[k].map(sh => ({ ...sh, path: sh.path ? Array.from(sh.path) : null }));
        else o[k] = s[k];
      }
      if (s.iceOpen && s.iceOpen.size) o.iceOpen = [...s.iceOpen]; // lanes an icebreaker keeps open, as [tile, tick]
      if (s.hc0 && s.hc0.size) o.hc0 = [...s.hc0]; // dredged corners and their heights before dredging, as [corner, height]
      // Depth follows from the corner heights and the towns and industries mark the tiles they stand on, so neither layer
      // is written out (together a third of a save). The few tiles where a layer differs from what it would be worked
      // out to (land shaped before depth followed the corners exactly) are kept as [tile, value].
      const dep = derivedDepth(s),
        occ = derivedOcc(s),
        depthFix = [],
        occFix = [];
      for (let i = 0; i < N * N; i++) {
        if (dep[i] !== s.depth[i]) depthFix.push([i, s.depth[i]]);
        if (occ[i] !== s.occ[i]) occFix.push([i, s.occ[i]]);
      }
      o.depthFix = depthFix;
      o.occFix = occFix;
      const json = JSON.stringify(o);
      return `${json.slice(0, -1)},"seal":"${sealOf(json)}"}`;
    }
    // A save ends with a seal worked out from everything before it. One changed by hand no longer matches: it still plays,
    // but the company is marked (s.edited) and its score stays out of Best scores. This is a deterrent, not a lock: the
    // game and the way it seals are both in the player's hands, and only a server could tell for certain.
    const SEAL = /,"seal":"([0-9a-f]{16})"\}$/;
    function sealOf(text) {
      let a = 0x9e3779b9,
        b = 0x7f4a7c15;
      for (let i = 0; i < text.length; i++) {
        const c = text.charCodeAt(i);
        a = Math.imul(a ^ c, 0x85ebca6b);
        b = Math.imul(b ^ c, 0xc2b2ae35);
        a ^= a >>> 15;
        b ^= b >>> 13;
      }
      return [a ^ (b >>> 7), b ^ (a >>> 9)].map(v => (v >>> 0).toString(16).padStart(8, '0')).join('');
    }
    function sealBroken(text) {
      const m = SEAL.exec(text.slice(-40));
      return !m || sealOf(text.slice(0, text.length - m[0].length) + '}') !== m[1];
    }
    // Save format versions: 1 = Phase 1 and the gentle start, 2 = Phases 3 and 4 (seasons, chains, rivals, map size),
    // 3 = version 0.2 (rapids and locks, route orders, pilots, fares, rival terminals, first steps, scenarios),
    // 4 = version 0.3 (stone, fish, cement and lumber, five new industries, six new ships, twelve milestones, rising competition),
    // 5 = regions: land around the home coast bought a region at a time (s.regions; absent means the whole map is open),
    // 6 = pirates and the coast guard (s.guards, s.pirates, towns' missed requests, ships held by pirates), 7 = kinds of
    // coast (s.coast, s.reef), 8 = 20 milestones, 9 = changing coasts: spring and neap tides magnified in inlets
    // (s.tideAmp), wave exposure (s.expo), sea stacks (s.stack), silt (s.hc0), erosion (s.erode) and sea defences (s.defences).
    // 10 = depth and occupancy are no longer written out but worked out on loading, with the tiles that differ
    // (depthFix, occFix), 11 = mostly empty byte layers written as their marked tiles only (sparseOf).
    // Every older version loads; a save from a newer game is refused with a clear message instead of half-loading.
    const SAVE_VERSION = 14;
    // A byte layer that is mostly empty (dredged water, rapids, reefs, stacks, trees, the tide factors) is written as
    // its marked tiles only, as [tile, value, tile, value, ...]: a few hundred bytes instead of 63 KB on the large map.
    function sparseOf(a) {
      if (!(a instanceof Uint8Array)) return null;
      let n = 0;
      for (let i = 0; i < a.length; i++) if (a[i]) n++;
      if (n > a.length / 8) return null;
      const s = new Array(n * 2);
      let k = 0;
      for (let i = 0; i < a.length; i++)
        if (a[i]) {
          s[k++] = i;
          s[k++] = a[i];
        }
      return { t: 'Uint8Array', s };
    }
    function fromSparse(e, key) {
      const a = new Uint8Array(N * N),
        s = e.s;
      if (!Array.isArray(s) || s.length % 2) throw damaged('the ' + key + ' layer is unreadable');
      for (let k = 0; k < s.length; k += 2) {
        const i = s[k],
          v = s[k + 1];
        if (!intLike(i) || i < 0 || i >= N * N || !intLike(v) || v < 1 || v > 255)
          throw damaged('the ' + key + ' layer is unreadable');
        a[i] = v;
      }
      return a;
    }
    function derivedDepth(s) {
      const d = new Float32Array(N * N);
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) d[y * N + x] = tileDepthFromCorners(s, x, y);
      return d;
    }
    function derivedOcc(s) {
      const occ = new Int32Array(N * N);
      for (const list of [s.towns, s.inds])
        for (const o of list || [])
          if (o && intLike(o.x) && intLike(o.y) && inMap(o.x, o.y) && intLike(o.id)) occ[o.y * N + o.x] = o.id;
      return occ;
    }
    // a save from format 10 on: the depth and occupancy layers from the corner heights, towns and industries, and the tiles that differ
    function deriveLayers(s, o) {
      const fixes = (list, what) => {
        if (list == null) return [];
        if (
          !Array.isArray(list) ||
          list.some(e => !Array.isArray(e) || !intLike(e[0]) || e[0] < 0 || e[0] >= N * N || !finite(e[1]))
        )
          throw damaged('the ' + what + ' corrections are unreadable');
        return list;
      };
      if (!s.depth) {
        if (!(s.hc instanceof Float32Array) || s.hc.length !== NC * NC) throw damaged('the terrain is the wrong size');
        s.depth = derivedDepth(s);
        for (const [i, v] of fixes(o.depthFix, 'depth')) s.depth[i] = v;
      }
      if (!s.occ) {
        if (!Array.isArray(s.towns) || !Array.isArray(s.inds)) throw damaged('towns missing');
        s.occ = derivedOcc(s);
        for (const [i, v] of fixes(o.occFix, 'occupancy')) {
          if (!intLike(v)) throw damaged('the occupancy corrections are unreadable');
          s.occ[i] = v;
        }
      }
      delete s.depthFix;
      delete s.occFix;
    }
    // ---------------------------------------------------------------- checking a save before it replaces anything
    // A save is checked in two passes: the structure before migration (so migrating cannot trip over it), and the
    // contents after, before anything is derived from them. A damaged save is refused with a reason, and the company
    // already open (and its autosave) is left alone. Names lose markup characters and colours must be plain hex,
    // so a shared save cannot change the page.
    // cheap checks before an autosave overwrites the slot: a company whose cash or date has gone bad is never written over a good save
    // what any company must be to be played or saved: cash a number (it may be negative), and a calendar of whole,
    // non-negative, consistent ticks, days and months (a fraction of a tick would never reach the next day)
    function healthy(s) {
      return (
        !!s &&
        finite(s.money) &&
        calendarOk(s) &&
        (s.loan == null || (finite(s.loan) && s.loan >= 0 && s.loan <= LOAN_CAP))
      );
    }
    // The two counters that number new things. Past 9,007,199,254,740,991 adding one no longer changes a number, so
    // everything new would share an id; a real company never comes near this limit.
    const COUNTER_MAX = 1e12;
    const counterOk = v => natural(v) && v <= COUNTER_MAX;
    function calendarOk(s) {
      return (
        natural(s.tick) &&
        natural(s.day) &&
        natural(s.month) &&
        Math.floor(s.tick / TPD) === s.day &&
        Math.floor(s.day / DPM) === s.month
      );
    }
    function damaged(why) {
      const e = new Error('This save is damaged (' + why + ') and was not loaded. Your current company is unchanged.');
      e.damaged = true;
      return e;
    }
    const finite = v => typeof v === 'number' && Number.isFinite(v);
    const intLike = v => finite(v) && Math.floor(v) === v;
    const natural = v => Number.isSafeInteger(v) && v >= 0;
    // The most a save may hold of anything. The whole file has a size limit too, but a small file can still list more towns
    // or ships than the game could draw or run at a playable speed. Each limit is far above what play reaches: over 25 years
    // companies owning the whole 220 map saw at most 68 towns, 113 industries and 18 stretches of shore marked for the sea,
    // and the largest fleet the play sessions have grown is 176 ships.
    const LIST_MAX = {
      towns: 500,
      inds: 500,
      terms: 2000,
      ships: 2000,
      routes: 2000,
      rivals: 50,
      rivalShips: 500,
      guards: 500,
      pirates: 500,
      locks: 500,
      defences: 5000,
      erode: 5000,
      rivalShun: 5000,
      requests: 50,
      requestLog: 200,
      msLog: 200,
      history: 1000,
      path: 5000,
      iceOpen: N * N,
      depthFix: N * N,
      occFix: N * N,
      hc0: NC * NC,
    };
    const LIST_NAMES = { inds: 'industries', terms: 'terminals' };
    // The names of everything kept inside a town, ship, route and so on. A save may hold a few values under other names (a
    // field from a later build, say); many are padding, which would fill the browser's storage, and refuse it.
    const KNOWN = new Set(
      `a age aged aground amt area at ax ay b berth berthDepth berths bought building built builtin buyer buyerIsTown bx by c cargo
  carried charter color cost costs created d date day deadline deep delivered demurrage did dividend dock docked done drift due erosion expect faces failed fee fees flat flee fleet food from
  full fullWait goal got grants growth guardFees guardPaid guards harbour hd hire hist hold i id income ind interest key kind lap lapStart lastCarried lastCost
  lastDelivered lastDepart lastIncome lastMade lastMoved lastMovedPax lastPasses lastReceived lastServed leaving len limit load lockPass lockUntil m made maxWait missed
  misses mode money month monthDelivered months moved n name off ok onboard orders owned owner pace paid passes passes0 path pending pi pilot piloted pilots
  pirateSince pirates playSec pop posts price prize prod profit purchases px py queue queued raided raidedAt ransom ransoms rebuildAt received refunds repairs
  reward rivalShare rivalShips route routes run s sales score seen seenDay seized serves served share ship shipType ships shown shut si silt spent src start state stolen stops
  streak sunk t target term terms text tick timetable title total touched town trips trust ttWait type unload until upkeep value wait waiting x y yearProfit yx yy assets before books borrowed capital cash depreciation disposal first fresh land last loan net operating overdraft owed retained sheet tax taxCarry taxDue taxPaid taxYear works year escort lastTook missAt safe took ward taken lastTaken rivalDue scrapped`.split(
        /\s+/,
      ),
    );
    const LIST_ANY = 3000,
      FIELDS_ANY = 3000; // any other list (a terminal's queue, a route's stops), and the fields of any one thing
    // Every field a company is saved with. A save is read field by field from this list, so anything else in it is left
    // behind instead of being carried along, and written back, for ever. A new field of the state must be added here, or to
    // NOT_SAVED if it is worked out again on loading: a test compares both lists with a company in play.
    const SAVED = new Set([
      'version',
      'game',
      'N',
      'seed',
      'rng',
      'mapAttempt',
      'tick',
      'day',
      'month',
      'playSec',
      'companyName',
      'coast',
      'coastal',
      'sandbox',
      'scenario',
      'regions',
      'suggest',
      'guide',
      'money',
      'loan',
      'maxLoan',
      'debtRun',
      'negMonths',
      'dockFee',
      'fareLevel',
      'fareNext',
      'rulesFrom',
      'quayFrom',
      'books',
      'month0',
      'last',
      'lastFees',
      'history',
      'stats',
      'yearValue',
      'lossYears',
      'flatYears',
      'edited',
      'gameOver',
      'ending',
      'won',
      'winAsk',
      'scoreKept',
      'fended',
      'takeoverRun',
      'takeoverBy',
      'takeoverWait',
      'delivered',
      'monthDeliveredMine',
      'cargoTotals',
      'milestone',
      'msLog',
      'challenges',
      'requests',
      'requestLog',
      'reqSeq',
      'nextId',
      'towns',
      'inds',
      'terms',
      'routes',
      'ships',
      'locks',
      'guards',
      'pirates',
      'piratesSunk',
      'pirateCalm',
      'defences',
      'erode',
      'hc0',
      'rivals',
      'rivalShips',
      'rivalShun',
      'pressure',
      'storm',
      'stormMonth',
      'wave',
      'iceOpen',
      'depthFix',
      'occFix',
      ...TYPED,
    ]);
    function precheckSave(s, o) {
      for (const k of ['towns', 'inds', 'terms', 'routes', 'ships'])
        if (!Array.isArray(s[k])) throw damaged(k + ' missing');
      for (const k of ['rivals', 'rivalShips', 'guards', 'pirates', 'locks'])
        if (s[k] != null && !Array.isArray(s[k])) throw damaged(k + ' is not a list');
      if (!(s.hc instanceof Float32Array) || s.hc.length !== NC * NC) throw damaged('the terrain is the wrong size');
      for (const k of ['depth', 'kind', 'dredged', 'trees', 'occ'])
        if (!s[k] || s[k].length !== N * N) throw damaged('the ' + k + ' layer is the wrong size');
      if ((o.version || 1) >= 3 && (!s.rapid || s.rapid.length !== N * N))
        throw damaged('the rapids layer is the wrong size');
      for (const k of ['stack', 'tideAmp', 'expo'])
        if (s[k] != null && s[k].length !== N * N) throw damaged('the ' + k + ' layer is the wrong size');
      for (const k of ['defences', 'erode', 'hc0'])
        if (s[k] != null && !Array.isArray(s[k])) throw damaged(k + ' is not a list');
      for (const k of ['money', 'month', 'day', 'tick', 'seed', 'nextId', 'delivered'])
        if (!finite(s[k])) throw damaged((k === 'money' ? 'cash' : k) + ' is missing or not a number');
    }
    // Names keep ordinary punctuation (an ampersand, quotes, an apostrophe); the interface escapes them where it shows
    // them. Only angle brackets and control characters (below a space) are dropped, here and in the Company name field.
    const cleanName = (v, max = 60) =>
      [...String(v == null ? '' : v)]
        .filter(c => c >= ' ' && c !== '\x7f' && c !== '<' && c !== '>')
        .join('')
        .slice(0, max);
    const SAFE_NAME = v => cleanName(v);
    // What a save may hold. Text is allowed only under these keys: free text (names, board requests, dates, milestone
    // titles) is cleaned as above, and a word (a kind, a state, a cargo, a colour) must be a plain word. Any other string,
    // where a number, flag or list belongs, is refused: a shared save cannot put text where the panels expect numbers.
    const TEXT_KEYS = new Set(['name', 'text', 'date', 'title', 'companyName']);
    const WORD_KEYS = new Set([
      'game',
      'coast',
      'type',
      'kind',
      'key',
      'cargo',
      'c',
      'state',
      'hold',
      'mode',
      'shipType',
      'ship',
      'id',
    ]);
    const WORD_LISTS = new Set(['done', 'paid', 'owned', 'load', 'unload']); // lists of words: steps, regions, cargo filters
    const WORD = /^[\w#.-]{0,40}$/;
    function checkShape(o) {
      const known = k =>
        KNOWN.has(k) ||
        SAVED.has(k) ||
        /^-?\d+$/.test(k) ||
        hasOwn(CARGO, k) ||
        CHALLENGES.some(c => c.id === k) ||
        GUIDE.some(g => g.id === k);
      const walk = (v, key, inList, depth) => {
        if (depth > 12) throw damaged('it is nested too deeply');
        if (typeof v === 'string') {
          if (inList ? WORD_LISTS.has(key) && WORD.test(v) : WORD_KEYS.has(key) && WORD.test(v)) return v;
          if (!inList && (TEXT_KEYS.has(key) || key === 'challenges')) return cleanName(v, 160);
          if (!inList && key === 'color') return v; // a route or line colour that is not plain hex is replaced in checkSave
          throw damaged((inList ? 'a list in ' : '') + key + ' holds text where a number belongs');
        }
        if (typeof v === 'number') {
          if (!Number.isFinite(v)) throw damaged(key + ' is not a number');
          return v;
        }
        if (v === null || typeof v === 'boolean') return v;
        if (Array.isArray(v)) {
          if (v.length > (hasOwn(LIST_MAX, key) ? LIST_MAX[key] : LIST_ANY))
            throw damaged('it lists more ' + (LIST_NAMES[key] || key) + ' than the game can hold');
          for (let k = 0; k < v.length; k++) v[k] = walk(v[k], key, true, depth + 1);
          return v;
        }
        if (typeof v === 'object') {
          if (Object.keys(v).length > FIELDS_ANY) throw damaged(key + ' has more fields than the game can hold');
          for (const k of Object.keys(v)) {
            if (k === '__proto__' || k === 'constructor' || k === 'prototype')
              throw damaged('it has a field called ' + k);
            if (!known(k)) {
              delete v[k];
              continue;
            } // left behind, as unknown fields of the save itself are
            // a challenge's date sits under the challenge's id, a sighting under a ship's id
            v[k] = walk(v[k], key === 'challenges' && typeof v[k] === 'string' ? 'challenges' : k, false, depth + 1);
          }
          return v;
        }
        throw damaged(key + ' holds something a save cannot');
      };
      for (const k of Object.keys(o)) if (!TYPED.includes(k)) o[k] = walk(o[k], k, false, 0);
    }
    // Route orders: one per stop, each with a full-load flag, a wait of 1 to 60 days and cargo filters of known cargo
    function checkOrders(r) {
      if (r.orders == null) {
        r.orders = r.stops.map(defaultOrder);
        return;
      }
      if (!Array.isArray(r.orders)) throw damaged('the ' + r.name + ' route has bad stop orders');
      for (const o of r.orders) {
        if (!o || typeof o !== 'object' || Array.isArray(o))
          throw damaged('the ' + r.name + ' route has bad stop orders');
        if (typeof o.full !== 'boolean')
          throw damaged('a stop order on the ' + r.name + ' route has no full-load setting');
        if (!intLike(o.maxWait) || o.maxWait < 1 || o.maxWait > 60)
          throw damaged('a stop order on the ' + r.name + ' route waits outside 1 to 60 days');
        for (const k of ['load', 'unload'])
          if (o[k] != null && (!Array.isArray(o[k]) || o[k].some(c => !hasOwn(CARGO, c))))
            throw damaged('a stop order on the ' + r.name + ' route filters a cargo that does not exist');
      }
      while (r.orders.length < r.stops.length) r.orders.push(defaultOrder());
      r.orders.length = r.stops.length;
    }
    // the numbers the Harbour board, the town and terminal panels and the company panels show
    const NUMS = {
      requests: ['deadline', 'reward', 'id', 'start', 'months', 'target', 'n', 'got', 'goal'],
      msLog: ['at', 'month', 'playSec'],
      history: ['m', 'money', 'income', 'profit', 'net', 'moved', 'spent'],
    };
    function checkNumbers(s) {
      const need = (o, keys, what, optional) => {
        for (const k of keys)
          if (o[k] != null || !optional.includes(k)) if (!finite(o[k])) throw damaged(what + ' has no ' + k);
      };
      for (const r of s.requests || []) {
        need(r, NUMS.requests, 'a board request', ['n', 'got', 'goal', 'target', 'months', 'start']);
        if (r.cargo != null && !hasOwn(CARGO, r.cargo))
          throw damaged('a board request for a cargo that does not exist');
        if (typeof r.text !== 'string') throw damaged('a board request has no text');
      }
      for (const l of s.requestLog || [])
        if (!l || typeof l.text !== 'string' || typeof l.ok !== 'boolean')
          throw damaged('a board decision is unreadable');
      for (const m of s.msLog || []) need(m, NUMS.msLog, 'a milestone record', ['playSec', 'month']);
      for (const h of s.history || [])
        need(h, NUMS.history, 'a month of cash history', ['income', 'profit', 'net', 'moved', 'spent']);
      for (const t of s.towns)
        for (const k of ['misses', 'growth']) if (t[k] != null && !finite(t[k])) throw damaged('a town has a bad ' + k);
      for (const t of s.terms) {
        if (!intLike(t.berths) || t.berths < 1 || t.berths > 12) throw damaged('a terminal has a bad number of berths');
        if (!finite(t.berthDepth)) throw damaged('a terminal has no berth depth');
      }
      for (const g of s.guards || [])
        if (g.sunk != null && !finite(g.sunk)) throw damaged('a coast guard ship has a bad tally');
      for (const k of ['requests', 'requestLog', 'msLog', 'history'])
        if (s[k] != null && !Array.isArray(s[k])) throw damaged(k + ' is not a list');
    }
    // The kind of every value the game works on as it runs: a list where it walks a list, a table of numbers where it adds
    // to one, a whole number where it counts. A save with a value of the wrong kind in any of them would load and then stop
    // the game the first time that value was used (or write an autosave the game cannot read back), so it is refused here.
    function checkTypes(s) {
      const bad = what => {
        throw damaged(what);
      };
      const plain = o => !!o && typeof o === 'object' && !Array.isArray(o);
      const numMap = (o, what, optional) => {
        if (o == null && optional) return;
        if (!plain(o)) bad(what + ' is unreadable');
        for (const v of Object.values(o)) if (!finite(v)) bad(what + ' holds something that is not a number');
      };
      const numMap2 = (o, what, optional) => {
        if (o == null && optional) return;
        if (!plain(o)) bad(what + ' is unreadable');
        for (const v of Object.values(o)) numMap(v, what);
      };
      const tiles = (a, what) => {
        if (!(Array.isArray(a) || ArrayBuffer.isView(a))) bad(what + ' is not a list of places on the map');
        for (const i of a) if (!intLike(i) || i < 0 || i >= N * N) bad(what + ' leaves the map');
      };
      const intList = (a, what, optional) => {
        if (a == null && optional) return;
        if (!Array.isArray(a) || a.some(v => !intLike(v))) bad(what + ' is not a list of numbers');
      };
      const nums = (o, keys, what) => {
        for (const k of keys) if (o[k] != null && !finite(o[k])) bad(what + ' has a bad ' + k);
      };
      const between = (v, lo, hi, what, optional) => {
        if (v == null && optional) return;
        if (!intLike(v) || v < lo || v > hi) bad(what + ' is out of range');
      };
      // the calendar and the counters
      if (!calendarOk(s)) bad('its date is not a whole, consistent number of ticks, days and months');
      if (!counterOk(s.nextId)) bad('the number the next new thing would get is out of range');
      if (!counterOk(s.reqSeq)) bad('the number the next board request would get is out of range');
      if (!(s.delivered >= 0)) bad('units delivered is below zero');
      if (s.loan != null && !(s.loan >= 0 && s.loan <= LOAN_CAP)) bad('the loan is outside what the bank lends');
      if (s.maxLoan != null && !(s.maxLoan >= 0)) bad('the largest loan is below zero');
      between(s.negMonths, 0, 3, 'the months in the red', true);
      between(s.flatYears, 0, FLAT.out, 'the flat years', true);
      between(s.debtRun, 0, DEBT_MONTHS, 'the months in debt', true);
      between(s.milestone, 0, MILESTONES.length, 'the milestone reached', true);
      between(s.fareLevel, 0, FARES.length - 1, 'the fare level', true);
      between(s.fareNext, 0, FARES.length - 1, "next month's fares", true);
      between(s.rulesFrom, 0, s.month, 'the month its running costs changed', true);
      between(s.quayFrom, 0, s.month, 'the month demurrage began', true);
      between(s.dockFee, 0, DOCK_FEES.length - 1, 'the dock fee', true);
      between(s.pressure, 0, 1000, 'the rival pressure', true);
      between(s.piratesSunk, 0, 1e9, 'pirates sunk', true);
      between(s.pirateCalm, 0, 1e6, 'the month pirates were last at sea', true);
      // a scenario must be one the game has, started no later than today, and not both won and lost
      if (s.scenario != null) {
        const sc = s.scenario;
        if (!plain(sc) || !hasOwn(SCENARIOS, sc.id)) bad('it is for a scenario this version does not have');
        between(sc.start, 0, s.month, "the scenario's start");
        if (sc.months != null && sc.months !== SCENARIOS[sc.id].months && sc.months !== SCENARIOS[sc.id].was)
          bad('the scenario has a deadline the game never gave');
        if (sc.done && sc.failed) bad('the scenario is both won and lost');
        between(sc.streak, 0, 10000, "the scenario's streak", true);
      }
      numMap(s.cargoTotals, 'the cargo totals', true);
      if (s.books != null && !plain(s.books)) bad('its books are unreadable');
      const books = s.books || {};
      if (s.books) {
        for (const k of ['capital', 'retained', 'works', 'taxYear', 'taxCarry', 'taxDue', 'first'])
          if (!finite(books[k])) bad('its books have no ' + k);
        if (books.works < 0 || books.capital < 0) bad('its books hold less than nothing');
        if (books.taxDue < 0 || books.taxCarry > 0) bad('its books have tax the wrong way round');
        if (books.sheet != null) numMap(books.sheet, 'its last statement');
        if (!plain(books.year)) bad("a year's ledger is unreadable");
      }
      for (const L of [s.month0, s.last, books.year, books.before])
        if (L != null) {
          if (!plain(L)) bad("a month's ledger is unreadable");
          numMap(L.income, "a month's income", true);
          numMap(L.amt, "a month's amounts", true);
          for (const [f, v] of Object.entries(L))
            if (f !== 'income' && f !== 'amt' && v != null && !finite(v)) bad("a month's ledger has a bad " + f);
        }
      for (const t of s.towns) {
        if (!(t.pop >= 0)) bad('a town with no population');
        numMap(t.served, "a town's deliveries", true);
        numMap(t.lastServed, "a town's deliveries last month", true);
        nums(
          t,
          ['carried', 'lastCarried', 'made', 'moved', 'lastMade', 'lastMovedPax', 'growth', 'misses', 'missAt'],
          'a town',
        );
      }
      for (const q of s.inds) {
        numMap(q.received, "an industry's deliveries", true);
        numMap(q.lastReceived, "an industry's deliveries last month", true);
        nums(
          q,
          ['prod', 'made', 'moved', 'lastMade', 'lastMoved', 'pending', 'carried', 'lastCarried', 'taken', 'lastTaken'],
          'an industry',
        );
      }
      for (const t of s.terms) {
        intList(t.queue, "a terminal's queue");
        intList(t.docked, "a terminal's berths");
        numMap(t.waiting, "a terminal's waiting cargo", true);
        numMap(t.moved, "a terminal's moved cargo", true);
        numMap(t.lastMoved, "a terminal's cargo last month", true);
        numMap2(t.src, "where a terminal's cargo came from", true);
        numMap(t.rivalDue, 'what rival ships may load at a terminal', true);
        numMap(t.aged, "how long a terminal's cargo has waited", true);
        if (t.aged && Object.values(t.aged).some(v => v < 0)) bad('cargo has waited less than no time');
        if (t.limit != null && !QUAY_LIMITS.includes(t.limit)) bad('a terminal has a limit the game never gave');
      }
      for (const sh of [...s.ships, ...(s.rivalShips || [])]) {
        if (sh.path != null) tiles(sh.path, "a ship's course");
        if (
          !Array.isArray(sh.cargo) ||
          sh.cargo.some(c => !plain(c) || !hasOwn(CARGO, c.c) || !finite(c.amt) || c.amt < 0)
        )
          bad("a ship's cargo is unreadable");
        nums(sh, ['pi', 'si', 't', 'dock', 'wait', 'age', 'income', 'cost', 'lastIncome', 'lastCost'], 'a ship');
      }
      for (const r of [...s.routes, ...(s.rivals || []).flatMap(rv => rv.routes)]) {
        intList(r.hist, "a route's history", true);
        nums(
          r,
          ['len', 'income', 'cost', 'lastIncome', 'lastCost', 'yearProfit', 'months', 'expect', 'touched'],
          'a route',
        );
        between(r.pace, 0, PACES.length - 1, "a route's pace", true);
      }
      for (const rv of s.rivals || []) {
        nums(rv, ['delivered', 'lastDelivered', 'money'], 'a rival line');
        for (const r of rv.routes) between(r.fee, 0, DOCK_FEES.length - 1, 'the dock fee a rival service agreed', true);
      }
      for (const q of s.requests || []) {
        if (!plain(q) || !hasOwn(REQUESTS, q.key)) bad('a board request is of a kind the game does not have');
      }
      for (const lk of s.locks || []) {
        if (!plain(lk)) bad('a lock is unreadable');
        intList(lk.queue, "a lock's queue", true);
        nums(lk, ['passes', 'passes0', 'lastPasses'], 'a lock');
      }
      if (s.guide != null) {
        const g = s.guide;
        if (!plain(g)) bad('the First steps are unreadable');
        for (const k of ['done', 'paid'])
          if (g[k] != null && (!Array.isArray(g[k]) || g[k].some(v => typeof v !== 'string')))
            bad('the First steps are unreadable');
      }
      if (
        s.regions != null &&
        (!plain(s.regions) || !Array.isArray(s.regions.owned) || s.regions.owned.some(v => typeof v !== 'string'))
      )
        bad('the land you own is unreadable');
      if (s.stats != null && !plain(s.stats)) bad("the company's figures are unreadable");
    }
    // What the values say about each other: ids that are unique where the game looks them up, things on the map on whole
    // tiles, every ship a terminal or lock lists still afloat, rival ships owned by their line, land that this map has,
    // and endings and wins that agree with the company's own history. A save can hold all the right kinds of value and
    // still contradict itself; such a save would play wrongly long after it loaded, so it is refused here.
    function checkLinks(s) {
      const bad = what => {
        throw damaged(what);
      };
      const plain = o => !!o && typeof o === 'object' && !Array.isArray(o);
      const unique = (list, what) => {
        const seen = new Set();
        for (const o of list) {
          if (seen.has(o.id)) bad('two ' + what + ' share an id');
          seen.add(o.id);
        }
      };
      const rivals = s.rivals || [],
        rivalShips = s.rivalShips || [],
        guards = s.guards || [];
      // everything numbered from the one counter shares one set of numbers (the game looks several kinds up together)
      unique(rivals, 'rival lines');
      unique(
        [
          ...s.towns,
          ...s.inds,
          ...s.terms,
          ...s.routes,
          ...rivals.flatMap(rv => rv.routes),
          ...s.ships,
          ...rivalShips,
          ...guards,
          ...(s.pirates || []),
          ...(s.locks || []),
          ...(s.defences || []),
        ],
        'things',
      );
      // towns, industries and terminals stand on a tile of the map (moving vessels may sit just past its edge; these may not)
      for (const [list, what] of [
        [s.towns, 'a town'],
        [s.inds, 'an industry'],
        [s.terms, 'a terminal'],
      ])
        for (const o of list)
          if (!intLike(o.x) || !intLike(o.y) || !inMap(o.x, o.y)) bad(what + ' is not on a tile of the map');
      // every new town, industry, terminal, route, ship, lock, coast guard ship, pirate boat and sea defence takes the next
      // number from one counter, so it must be past every number in use, or the next thing built would share one
      let top = -1;
      for (const o of [
        ...s.towns,
        ...s.inds,
        ...s.terms,
        ...s.ships,
        ...rivalShips,
        ...guards,
        ...(s.pirates || []),
        ...s.routes,
        ...rivals.flatMap(rv => rv.routes),
        ...(s.locks || []),
        ...(s.defences || []),
      ])
        if (o.id > top) top = o.id;
      if (!intLike(s.nextId) || s.nextId <= top) bad('the next number it would give out is already in use');
      for (const t of s.terms) if (t.berth < 0 || t.berth >= N * N) bad("a terminal's berth is off the map");
      // what may wait where: ships of every line and the coast guard at terminals; at locks, pirate boats too, which pass
      // through them like anyone else
      const atTerminals = new Set([...s.ships, ...rivalShips, ...guards].map(v => v.id)),
        atLocks = new Set([...atTerminals, ...(s.pirates || []).map(v => v.id)]);
      const occupied = new Set(),
        lockTiles = new Set();
      for (const t of s.terms)
        for (const id of [...t.docked, ...t.queue]) {
          if (!atTerminals.has(id)) bad('a terminal lists a ship that is not there');
          if (occupied.has(id)) bad('a ship occupies more than one terminal or queue position');
          occupied.add(id);
        }
      for (const lk of s.locks || []) {
        if (
          !intLike(lk.id) ||
          lk.id < 0 ||
          !intLike(lk.x) ||
          !intLike(lk.y) ||
          !inMap(lk.x, lk.y) ||
          lk.i !== idx(lk.x, lk.y) ||
          s.rapid[lk.i] !== 2 ||
          lockTiles.has(lk.i)
        )
          bad('a lock does not match its map tile');
        lockTiles.add(lk.i);
        if (!Array.isArray(lk.queue)) bad('a lock has no queue');
        for (const id of lk.queue) {
          if (!atLocks.has(id)) bad('a lock lists a ship that is not there');
          if (occupied.has(id)) bad('a ship occupies more than one terminal or queue position');
          occupied.add(id);
        }
      }
      for (const sh of rivalShips) {
        const rv = rivals.find(r => r.id === sh.owner);
        if (!rv || !rv.routes.some(r => r.id === sh.route))
          bad('a rival ship belongs to no rival line, or sails for another');
      }
      for (const g of guards) {
        for (const k of ['sunk', 'missed', 'cost', 'lastCost', 'paid', 'wait', 'built', 'pi', 't', 'si', 'hd'])
          if (g[k] != null && !finite(g[k])) bad('a coast guard ship has a bad ' + k);
        if (g.mode === 'escort' ? !intLike(g.escort) || !!g.owner : g.mode !== 'post' && g.mode !== 'patrol')
          bad('a coast guard ship has orders the game does not know');
        if (g.ward != null && !intLike(g.ward)) bad('a coast guard ship escorts a ship that cannot be');
        if (!Array.isArray(g.posts) || g.posts.some(v => !intLike(v))) bad("a coast guard ship's posts are unreadable");
        if (g.area != null && (!intLike(g.area) || g.area < 0 || g.area >= N * N))
          bad('a coast guard ship patrols off the map');
      }
      // what a ship's value, wages and timetable are worked out from
      for (const sh of [...s.ships, ...rivalShips])
        for (const k of ['built', 'trips', 'paid', 'yearProfit', 'lapStart', 'fullWait', 'ttWait', 'hd', 'safe'])
          if (sh[k] != null && !finite(sh[k])) bad('a ship has a bad ' + k);
      if (
        s.challenges != null &&
        (!plain(s.challenges) || Object.values(s.challenges).some(v => typeof v !== 'string'))
      )
        bad('the challenges met are unreadable');
      if (s.regions != null) {
        const own = s.regions.owned;
        if (new Set(own).size !== own.length || own.some(r => !REGION_GRID.includes(r)))
          bad('the land owned names a region this map does not have');
        // land is bought outward from the home coast, one region beside another, so what is owned is one connected piece
        // holding the home coast, and the count of purchases (which sets the next price) matches it
        if (!own.includes('c')) bad('the land owned has lost the home coast');
        const reached = new Set(['c']),
          todo = ['c'];
        while (todo.length)
          for (const n of regionNeighbours(todo.pop()))
            if (own.includes(n) && !reached.has(n)) {
              reached.add(n);
              todo.push(n);
            }
        if (reached.size !== own.length) bad('the land owned is not one piece around the home coast');
        if (s.regions.bought !== own.length - 1) bad('the land bought does not match the land owned');
      }
      for (const [k, v] of Object.entries(s.cargoTotals || {})) {
        if (!CARGO_KEYS.includes(k)) bad('a cargo total is for a cargo the game does not have');
        if (v < 0) bad('a cargo total is below zero');
      }
      // the endings: one is recorded exactly when the company has ended, and nothing is dated after today
      if (!!s.ending !== !!s.gameOver) bad('how the company ended does not match whether it has');
      if (s.ending && (s.ending.month < 0 || s.ending.month > s.month))
        bad('the company ended outside its own lifetime');
      if (s.ending && s.won && s.won.month > s.ending.month) bad('a shipping empire was won after the company ended');
      if (s.ending && s.ending.kind === 'retired' && (!freePlay(s) || (!s.won && s.ending.month < RETIRE_FROM)))
        bad('a retirement the rules did not allow yet');
      if (s.won) {
        if (s.won.month < 0 || s.won.month > s.month)
          bad("the shipping empire is dated outside the company's lifetime");
        if (s.delivered < WIN_AT || !freePlay(s)) bad('a shipping empire the company has not built');
      }
      if (s.fended != null && (s.fended < 0 || s.fended > s.month)) bad('the share buy-back is dated after today');
      // a scenario's result: won only with its goal met (what counts toward each goal never falls once it is decided),
      // lost only once its time was up, never both, and begun no later than today
      const sc = s.scenario,
        D = sc && SCENARIOS[sc.id];
      if (D) {
        if (sc.start < 0 || sc.start > s.month) bad("the scenario began outside the company's lifetime");
        // checkScenario runs before the monthly increment. A save already counts completed months.
        const elapsed = s.month - sc.start,
          months = scenarioMonths(sc);
        if ((sc.streak || 0) > Math.min(elapsed, months)) bad('the scenario counts more months than it has run');
        if (sc.done && sc.failed) bad('the scenario is both won and lost');
        if (sc.done && !(D.progress(s) >= 1)) bad('the scenario is won without its goal met');
        if (sc.failed && elapsed < months) bad('the scenario is lost before its time was up');
        if (sc.done && !elapsed) bad('the scenario is won before the first month ended');
        if (!sc.done && !sc.failed && elapsed >= months) bad('the scenario has no result at its deadline');
      }
    }
    // A save that passes every check is played for a month (300 ticks, or until it ends) on a copy, then written and read back, before it replaces the
    // company on screen: whatever the checks above did not foresee shows up here as a refusal, not as a crash later.
    function dryRun(str) {
      const t = deserialize(str);
      try {
        // a full month of ticks from wherever the save was made, so a save from late in a month gets the whole month too,
        // its month end included
        for (let k = 0; k < TPD * DPM && !t.gameOver; k++) tick(t);
        deserialize(serialize(t));
      } catch (e) {
        if (e && e.damaged) throw e;
        throw damaged('it stops the game when played: ' + String((e && e.message) || e).slice(0, 80));
      }
      return true;
    }
    const HEX = /^#[0-9a-f]{3}([0-9a-f]{3})?$/i;
    function checkSave(s) {
      const inMapXY = o => finite(o.x) && finite(o.y) && o.x >= -1 && o.y >= -1 && o.x <= N + 1 && o.y <= N + 1;
      const ids = (list, what, neg) => {
        for (const o of list) {
          if (!o || typeof o !== 'object' || !intLike(o.id) || (!neg && o.id < 0))
            throw damaged(what + ' with a bad id');
          if (!inMapXY(o)) throw damaged(what + ' ' + o.id + ' is off the map');
        }
      };
      ids(s.towns, 'a town');
      ids(s.inds, 'an industry');
      ids(s.terms, 'a terminal');
      ids(s.ships, 'a ship');
      ids(s.rivalShips || [], 'a rival ship');
      ids(s.guards || [], 'a coast guard ship');
      ids(s.pirates || [], 'a pirate boat');
      for (const t of s.towns) if (!finite(t.pop)) throw damaged('a town with no population');
      for (const q of s.inds) if (!hasOwn(IND, q.type)) throw damaged('an industry of an unknown kind');
      for (const t of s.terms)
        if (!hasOwn(BUILD, t.type) || !intLike(t.berth)) throw damaged('a terminal of an unknown kind');
      for (const g of s.guards || [])
        if (!hasOwn(GUARDS, g.type)) throw damaged('a coast guard ship of an unknown kind');
      for (const d of s.defences || [])
        if (!d || !hasOwn(DEFENCES, d.type) || !intLike(d.id) || !intLike(d.x) || !intLike(d.y) || !inMap(d.x, d.y))
          throw damaged('a sea defence of an unknown kind or off the map');
      for (const e of s.erode || [])
        if (!e || !intLike(e.i) || e.i < 0 || e.i >= N * N || !finite(e.due))
          throw damaged('a stretch of shore marked for erosion is off the map');
      for (const c of s.hc0 || [])
        if (!Array.isArray(c) || !intLike(c[0]) || c[0] < 0 || c[0] >= NC * NC || !finite(c[1]))
          throw damaged('a dredged corner is off the map');
      // the endings: what ended the company, the Shipping empire, and the two counts that build toward a takeover and a revolt
      if (
        s.ending != null &&
        (typeof s.ending !== 'object' ||
          !ENDINGS.includes(s.ending.kind) ||
          !intLike(s.ending.month) ||
          (s.ending.score != null && !intLike(s.ending.score)))
      )
        throw damaged('the record of how the company ended is damaged');
      if (
        s.won != null &&
        (typeof s.won !== 'object' || !intLike(s.won.month) || (s.won.score != null && !intLike(s.won.score)))
      )
        throw damaged('the record of the shipping empire is damaged');
      for (const k of ['takeoverRun', 'lossYears'])
        if (s[k] != null && (!intLike(s[k]) || s[k] < 0 || s[k] > 1000)) throw damaged(k + ' is out of range');
      for (const k of ['fended', 'takeoverBy'])
        if (s[k] != null && !intLike(s[k])) throw damaged(k + ' is not a whole number');
      if (s.yearValue != null && !finite(s.yearValue)) throw damaged('the value a year ago is not a number');
      if (
        s.rivalShun != null &&
        (!Array.isArray(s.rivalShun) ||
          s.rivalShun.some(e => !Array.isArray(e) || e.length !== 3 || !e.every(intLike) || e[1] >= N * N))
      )
        throw damaged("the rival lines' memory of failed services is unreadable");
      const termIds = new Set(s.terms.map(t => t.id));
      const routeCheck = (r, who) => {
        if (!r || !intLike(r.id) || !hasOwn(SHIPS, r.shipType) || !Array.isArray(r.stops))
          throw damaged(who + ' route with a bad id or ship');
        if (r.stops.some(id => !termIds.has(id)))
          throw damaged('the ' + SAFE_NAME(r.name) + ' route stops at a terminal that is not there');
        for (const k of ['took', 'lastTook'])
          if (
            r[k] != null &&
            (typeof r[k] !== 'object' || Array.isArray(r[k]) || Object.values(r[k]).some(v => !finite(v) || v < 0))
          )
            throw damaged('the ' + SAFE_NAME(r.name) + ' route has an unreadable count of what it took');
        r.name = SAFE_NAME(r.name);
        // a rival's service has no colour or stop orders of its own (it is drawn in its line's colour): only a colour it
        // does carry is checked, so loading a save changes nothing in it
        if (who === 'a') {
          if (!HEX.test(r.color || '')) r.color = ROUTE_COLORS[Math.abs(r.id) % ROUTE_COLORS.length];
          checkOrders(r);
        } else if (r.color != null && !HEX.test(r.color)) delete r.color;
      };
      for (const r of s.routes) routeCheck(r, 'a');
      for (const rv of s.rivals || []) {
        if (!rv || !intLike(rv.id) || !Array.isArray(rv.routes)) throw damaged('a rival line with a bad id');
        rv.name = SAFE_NAME(rv.name);
        if (!HEX.test(rv.color || '')) rv.color = '#888888';
        if (!finite(rv.money)) throw damaged('a rival line with no cash');
        for (const r of rv.routes) routeCheck(r, 'a rival');
      }
      const routeIds = new Set(s.routes.map(r => r.id)),
        rivalRouteIds = new Set((s.rivals || []).flatMap(rv => rv.routes.map(r => r.id)));
      for (const sh of s.ships) {
        if (!hasOwn(SHIPS, sh.type)) throw damaged('a ship of an unknown kind');
        if (!routeIds.has(sh.route)) throw damaged('a ship on a route that is not there');
      }
      // A charter: one the game could have signed, on a ship that is away and nowhere else. The hire is bounded by the best
      // market a new ship could meet.
      const away = new Set(s.terms.flatMap(t => [...(t.docked || []), ...(t.queue || [])]));
      for (const sh of s.ships) {
        if (!!sh.charter !== (sh.state === 'charter')) throw damaged('a ship is on charter and at sea at once');
        if (sh.charter && sh.leaving) throw damaged('a ship on charter is about to leave on charter');
        for (const c of [sh.charter, sh.leaving])
          if (c != null) {
            if (typeof c !== 'object' || Array.isArray(c)) throw damaged("a ship's charter is unreadable");
            if (!intLike(c.hire) || c.hire < 0 || c.hire > SHIPS[sh.type].run * 2 + SHIPS[sh.type].price * 0.02)
              throw damaged('a charter pays more than any charterer would');
          }
        if (sh.leaving && (!CHARTER_TERMS.some(x => x.months === sh.leaving.months) || !natural(sh.leaving.n)))
          throw damaged('a ship is leaving on a charter the game does not offer');
        if (sh.charter) {
          if (!intLike(sh.charter.until) || sh.charter.until <= s.month || sh.charter.until > s.month + 24)
            throw damaged('a charter ends on a date it could not');
          if (away.has(sh.id) || sh.cargo.length || sh.path) throw damaged('a ship on charter is still at work');
        }
      }
      for (const sh of s.rivalShips || []) {
        if (sh.charter || sh.leaving) throw damaged('a rival ship is on charter');
        if (!hasOwn(SHIPS, sh.type)) throw damaged('a rival ship of an unknown kind');
        if (!rivalRouteIds.has(sh.route)) throw damaged('a rival ship on a route that is not there');
      }
      for (const k of ['loan', 'maxLoan']) if (s[k] != null && !finite(s[k])) throw damaged(k + ' is not a number');
      if (!intLike(s.seed)) throw damaged('the map seed is not a whole number');
      checkNumbers(s);
      checkTypes(s);
      checkLinks(s);
      // names and text the panels show
      s.companyName = SAFE_NAME(s.companyName) || 'Coastwise Shipping';
      for (const list of [
        s.towns,
        s.inds,
        s.terms,
        s.ships,
        s.rivalShips || [],
        s.guards || [],
        s.pirates || [],
        s.defences || [],
      ])
        for (const o of list) if (o.name != null) o.name = SAFE_NAME(o.name);
    }
    // Reading a save: any failure on the way, foreseen or not, is reported as a damaged save that was not loaded, never as
    // a bare script error, and the company on screen is untouched either way.
    function deserialize(str) {
      try {
        return readSave(str);
      } catch (e) {
        if (e && (e.damaged || e.newer || /Not a Coastwise save|too large/.test(e.message || ''))) throw e;
        throw damaged('part of it could not be read: ' + String((e && e.message) || e).slice(0, 80));
      }
    }
    function readSave(str) {
      let o;
      if (typeof str === 'string' && str.length > MAX_SAVE_BYTES)
        throw saveError('That save is too large to be a Coastwise save');
      try {
        o = typeof str === 'string' ? JSON.parse(str) : str;
      } catch (e) {
        throw new Error('Not a Coastwise save', { cause: e });
      }
      if (!o || typeof o !== 'object' || o.game !== 'wakeline') throw new Error('Not a Coastwise save');
      if ((o.version || 1) > SAVE_VERSION) {
        const e = new Error(
          'This company was saved by a newer version of Coastwise (save format ' +
            o.version +
            '). Update the game to load it.',
        );
        e.newer = true;
        throw e;
      }
      // the map sizes this version has made: an older, smaller world gains a ring on loading; any other size is not ours
      const size = o.N == null ? 100 : o.N;
      if (size !== 100 && size !== 160 && size !== 220)
        throw damaged('it is for a map size this version does not have');
      // formats before 12 had no seal. The smaller world inside an older save is read as an object, already checked here.
      const edited =
        !!o.edited || (typeof str === 'string' && ((o.version || 1) >= 12 ? sealBroken(str) : 'seal' in o));
      if (size < N && GRID) return Object.assign(expandFrom(sized(SMALLER[N]).deserialize(o)), { edited });
      delete o.seal;
      if (size !== N) throw damaged('it is for a ' + size + ' × ' + size + ' map, larger than this one');
      checkShape(o);
      const s = {};
      for (const k of Object.keys(o)) {
        if (!SAVED.has(k)) continue;
        if (TYPED.includes(k)) {
          const e = o[k];
          if (!e || typeof e !== 'object') throw damaged('the ' + k + ' layer is unreadable');
          if (e.s) {
            s[k] = fromSparse(e, k);
            continue;
          }
          const Ctor = { Float32Array, Uint8Array, Int32Array }[e.t];
          if (!Ctor || typeof e.d !== 'string') throw damaged('the ' + k + ' layer is unreadable');
          const u8 = unb64(e.d);
          s[k] = new Ctor(u8.buffer, 0, Math.floor(u8.byteLength / Ctor.BYTES_PER_ELEMENT));
        } else s[k] = o[k];
      }
      deriveLayers(s, o);
      precheckSave(s, o);
      s.ships = (o.ships || []).map(sh => ({ ...sh, path: sh.path ? Int32Array.from(sh.path) : null }));
      s.rivalShips = (o.rivalShips || []).map(sh => ({ ...sh, path: sh.path ? Int32Array.from(sh.path) : null }));
      s.N = N;
      if (!s.rivals) s.rivals = [];
      if (s.dockFee == null) s.dockFee = 1;
      if (!s.storm) s.storm = 0;
      s.guards = s.guards || [];
      s.pirates = s.pirates || [];
      for (const t of s.towns) {
        t.served.fuel = t.served.fuel || 0;
        t.lastServed.fuel = t.lastServed.fuel || 0;
      }
      if ((o.version || 1) < 3) {
        // older maps have no rapids; their companies skip the first steps and keep pilots on every route
        s.rapid = new Uint8Array(N * N);
        s.locks = [];
        s.fareLevel = 1;
        s.cargoTotals = {};
        s.guide = { done: [], off: true };
        s.challenges = {};
        s.msLog = [];
        s.playSec = 0;
        s.scenario = null;
        s.maxLoan = s.loan || 0;
        s.suggest = null;
        for (const r of s.routes) {
          r.orders = r.stops.map(defaultOrder);
          r.timetable = false;
          r.pilot = true;
          r.created = r.created == null ? 0 : r.created;
        }
        for (const rv of s.rivals) {
          if (rv.money < RIVAL_CAPITAL / 2) rv.money += RIVAL_CAPITAL;
          for (const r of rv.routes) if (r.len == null) r.len = 30;
        }
        for (const k of ['month0', 'last'])
          if (s[k]) {
            s[k].amt = s[k].amt || {};
            s[k].pilots = s[k].pilots || 0;
            s[k].repairs = s[k].repairs || 0;
          }
      }
      if ((o.version || 1) < 4) {
        // new cargos in the ledgers and town tallies; milestones re-counted on the longer list without paying the
        // ones passed long ago; competition starts at the level the company already has
        for (const k of ['month0', 'last']) if (s[k]) for (const c of CARGO_KEYS) s[k].income[c] = s[k].income[c] || 0;
        for (const t of s.towns) {
          t.served = Object.assign(townLedger(), t.served);
          t.lastServed = Object.assign(townLedger(), t.lastServed);
        }
        s.milestone = MILESTONES.filter(m => s.delivered >= m.at).length;
        s.pressure = pressureLevel(s);
      }
      // a company the bank took before the other endings existed
      if (s.gameOver && !s.ending) s.ending = { kind: 'bank', month: s.month };
      // a company that finished the First steps before the dredging, lock, coast guard and sea defence steps were added
      // has them counted as done, without their grants; one still working through the steps meets them in their turn
      if (s.guide && Array.isArray(s.guide.done) && s.guide.done.includes('k5'))
        for (const id of ['dredge', 'lock', 'guard', 'defence'])
          if (!s.guide.done.includes(id)) {
            s.guide.done.push(id);
            (s.guide.paid || (s.guide.paid = [])).push(id);
          }
      // routes from before the 12-month history start it from their smoothed year, which drops out after 12 months
      for (const r of [...s.routes, ...(s.rivals || []).flatMap(rv => rv.routes || [])])
        if (!Array.isArray(r.hist)) r.hist = [Math.round(r.yearProfit || 0)];
      if ((o.version || 1) < 8) {
        // format 8 has 20 milestones (eight new ones in between): re-count which are passed, without paying the new
        // ones passed already; the pirate tally starts from what the coast guard ships still owned have sunk
        s.milestone = MILESTONES.filter(m => s.delivered >= m.at).length;
        s.piratesSunk = (s.guards || []).filter(g => !g.owner).reduce((a, g) => a + (g.sunk || 0), 0);
      }
      // a save with no count of board requests goes on from the ones it holds
      if (s.reqSeq == null)
        s.reqSeq =
          1 +
          (Array.isArray(s.requests) ? s.requests : []).reduce(
            (a, r) => Math.max(a, r && counterOk(r.id) ? r.id : 0),
            0,
          );
      if ((o.version || 1) < 12) s.rulesFrom = s.month; // its ships' age and the price of fuel start to count from here
      if ((o.version || 1) < 13) s.quayFrom = s.month; // demurrage and income tax come in over the year from here
      // towns start forgetting missed requests from here
      if ((o.version || 1) < 14) for (const t of s.towns) if (t.misses) t.missAt = s.month;
      s.version = SAVE_VERSION;
      s.edited = edited;
      // a rival service left calling at a terminal that has gone (before 0.3.1 a line could close a terminal another
      // line still used) is closed, with its ships
      for (const rv of s.rivals || [])
        for (const r of [...(Array.isArray(rv.routes) ? rv.routes : [])])
          if (r.stops.some(id => !s.terms.some(t => t.id === id))) {
            rv.routes.splice(rv.routes.indexOf(r), 1);
            removeRivalShips(s, sh => sh.route === r.id);
          }
      checkSave(s);
      s.events = [];
      s.dirty = { tiles: new Set(), corners: new Set(), all: true, objects: true };
      // before format 7 every sea was the mixed coast, with no reefs
      if (!hasOwn(COASTS, s.coast)) s.coast = 'classic';
      if (!s.reef || s.reef.length !== N * N) s.reef = new Uint8Array(N * N);
      s.iceOpen = new Map(Array.isArray(o.iceOpen) ? o.iceOpen : []);
      // before format 9 coasts never changed: a company saved then keeps them still (silt and erosion off); its tides
      // still follow the moon and are magnified in inlets, from the shape of its coast
      if ((o.version || 1) < 9) {
        s.coastal = { silt: false, erosion: false };
        s.defences = [];
        s.erode = [];
      }
      s.coastal = { silt: !!(s.coastal && s.coastal.silt), erosion: !!(s.coastal && s.coastal.erosion) };
      s.defences = s.defences || [];
      s.erode = s.erode || [];
      s.stormMonth = !!s.stormMonth;
      s.hc0 = new Map(s.hc0 || []);
      if (!s.stack || s.stack.length !== N * N) s.stack = new Uint8Array(N * N);
      if (!s.tideAmp || !s.expo || s.wave == null) coastFields(s);
      updateIce(s, true);
      initDerived(s);
      recomputeWater(s);
      // (after the derived state is built: the check needs catchments) until 2026-12-08 the oil rigs' own terminals ticked off "Build cargo terminals" on every map; undo that
      // where the player has not built them, without paying the reward twice
      const gd = s.guide;
      if (
        gd &&
        !gd.off &&
        gd.done.includes('cterms') &&
        !gd.done.includes('cargo') &&
        !GUIDE.find(st => st.id === 'cterms').check(s)
      ) {
        gd.done = gd.done.filter(id => id !== 'cterms');
        gd.paid = [...new Set([...(gd.paid || []), 'cterms'])];
      }
      // before 0.3.1, Hide on the First steps card turned the whole guide off: now it hides only the card. Steps already
      // met are marked done without their grants, so loading does not pay out a lump sum.
      if (gd && gd.off && !s.scenario) {
        gd.off = false;
        gd.hidden = true;
        gd.paid = gd.paid || [];
        for (const st of GUIDE) {
          if (gd.done.includes(st.id)) continue;
          if (!st.check(s)) break;
          gd.done.push(st.id);
          gd.paid.push(st.id);
        }
      }
      // a company from before there were books opens them with what it owns and owes today
      if (!s.books) openBooks(s, s.scenario ? SCENARIOS[s.scenario.id].money : s.sandbox ? SANDBOX_MONEY : START_MONEY);
      return s;
    }

    // what the page uses
    const Sim = {
      accepts,
      addBerth,
      ageMult,
      ampAt,
      BERTH_COST,
      bookValue,
      BOOKS: { life: SHIP_LIFE, residual: RESIDUAL, works: WORKS_RATE },
      ratios,
      TAX,
      taxOwed,
      berthFits,
      berthFor,
      borrow,
      build,
      BUILD,
      buildDefence,
      buildLock,
      buyGuard,
      buyRegion,
      buyShip,
      CARGO,
      CARGO_KEYS,
      cargoOnBoard,
      catchment,
      chainLinks,
      chainSummary,
      CHALLENGES,
      cleanName,
      COAST_IDS,
      coastalOn,
      coastInfo,
      coastOf,
      COASTS,
      companySize,
      companyValue,
      create,
      createRoute,
      moveCheck,
      moveLoss,
      moveShip,
      shipsToMove,
      planStops,
      setStops,
      STOPS_MOST,
      dateStr,
      DEEP_BERTH_COST,
      DEEP_BERTH_UNLOCK,
      deepBerth,
      DEF_REACH,
      defenceAt,
      defenceCheck,
      DEFENCES,
      deleteRoute,
      demolish,
      demolishCheck,
      demolishDefence,
      DEPTH_CLASS,
      depthClass,
      deserialize,
      DOCK_FEES,
      dredge,
      DREDGE,
      dredgePlan,
      dryRun,
      endingStatus,
      entityAt,
      ERODE_FROM,
      estimateRoute,
      FARES,
      fendCheck,
      fendCost,
      fendOff,
      fill,
      FILL,
      fillPlan,
      findPath,
      fuelPrice,
      fuelShare,
      gentle,
      GENTLE_MONTHS,
      GRID,
      GROUND_DAYS,
      GROUND_REPAIR,
      GROUND_RISK,
      GUARDS,
      guardValue,
      GUIDE,
      guideNext,
      gunzip,
      healthy,
      heightAt,
      ICE_LANE,
      iceSeason,
      IND,
      inMap,
      intensity,
      interestDue,
      isProtected,
      LAND_NEAR,
      LAND_PRICE,
      LAND_STEP,
      LAND_STEP_FAR,
      landPrice,
      LOAN_CAP,
      LOAN_MAX,
      LOAN_STEP,
      LOCK,
      lockCheck,
      marketShare,
      MAX_SAVE_BYTES,
      maxBerths,
      MILESTONES,
      MONTHS,
      N,
      NC,
      NEAP,
      freePlay,
      neglected,
      NEED,
      oldShips,
      orderOf,
      owns,
      PACES,
      payRansom,
      PILOT_FEE,
      PIRATE_AT,
      pirateNear,
      placeCheck,
      pressure,
      PRESSURE,
      PROTECT_RANGE,
      RAMP_MONTHS,
      ratioOf,
      REGION_GRID,
      regionAt,
      regionInfo,
      regionName,
      regionRect,
      renewCost,
      renewShips,
      repay,
      requestTown,
      retire,
      retireCheck,
      routeById,
      routeOf,
      runMult,
      SAVE_VERSION,
      aName,
      manyOf,
      cancelCharter,
      channelPlan,
      creditLimit,
      digRoute,
      FORGIVE,
      HELD_MOST,
      loanStep,
      nextShip,
      PAX_PER,
      QUAY_START,
      SAFE_MONTHS,
      CHARTER,
      CHARTER_TERMS,
      charterCheck,
      charterMarket,
      charterQuote,
      charterRoom,
      charterShip,
      crewCost,
      demurrageAt,
      demurrageEase,
      DEMURRAGE,
      FREE_DAYS,
      hiredOut,
      QUAY_LIMITS,
      recallFee,
      recallShip,
      setQuayLimit,
      saveError,
      SCENARIOS,
      scenarioStatus,
      scoreOf,
      season,
      seasonMult,
      seasonName,
      sellGuard,
      sellShip,
      serialize,
      setDockFee,
      setFareLevel,
      setGuardOrders,
      setGuide,
      setOrder,
      setRouteOption,
      shipById,
      shipNear,
      shipPrice,
      shipRun,
      SHIPS,
      shipValue,
      shipYears,
      sized,
      soldHere,
      SPOIL,
      springNeap,
      START_YEAR,
      stepText,
      supplies,
      TAKEOVER,
      termById,
      tick,
      tidalTile,
      tide,
      TIDE_MAX,
      TIDE_PERIOD,
      tideRange,
      timetableGap,
      TOWN_CARGO,
      townRadius,
      DPM,
      TPD,
      unlockedAt,
      untouched,
      warmCoast,
      wetDepth,
      wetMax,
      WIN_AT,
      rectTiles: (x0, y0, x1, y1) => {
        const out = [];
        for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++)
          for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) if (inMap(x, y)) out.push([x, y]);
        return out;
      },
      // only the tests look at these (test/lib/sim.cjs opens them)
      forTests: {
        deliverTo,
        easeTown,
        activeCargo,
        AGE_FROM,
        closeBooks,
        endingsMonthly,
        newLedger,
        openBooks,
        payTax,
        takeSheet,
        attack,
        breakIce,
        buildingBeside,
        canSell,
        cargoValue,
        checkGuide,
        checkPressure,
        checkScenario,
        coastFields,
        crc32,
        erodeTile,
        loadAt,
        erosionScore,
        feeLevel,
        firstRoute,
        flatYear,
        growGoal,
        idx,
        KNOWN,
        onboardSpend,
        wantedCargo,
        LIST_MAX,
        loseTerminal,
        LUNAR_HALF,
        mapGuarantees,
        maxTideAt,
        NEGLECT,
        NOT_SAVED,
        ownedArea,
        pathLength,
        PIRATE,
        PIRATE_BOATS,
        PIRATE_BOATS_MAX,
        PIRATE_REBUILD,
        piratesMonthly,
        PROTECT_SHARE,
        pushMonth,
        recomputeComps,
        requestsOpen,
        RETIRE_FROM,
        RING,
        RIVAL_COMMIT,
        RIVAL_GUARD_WAIT,
        rivalCandidates,
        rivalEstimate,
        rivalGuards,
        rivalShipType,
        rivalSites,
        rivalsMonthly,
        routeLen,
        routePlan,
        SANDBOX_MONEY,
        SAVED,
        sheltered,
        shipWorth,
        shoal,
        shutOut,
        siltMonth,
        sinkPirate,
        suggestNames,
        termUpkeep,
        tideAt,
        tideWait,
        trailingYear,
        updateIce,
        waterChanged,
        wetNow,
      },
    };
    return Sim;
  }
  const Sim = sized(typeof root !== 'undefined' && root && root.WAKELINE_N);
  if (typeof module !== 'undefined' && module.exports) module.exports = Sim;
  else root.Sim = Sim;
})(typeof window !== 'undefined' ? window : globalThis);
