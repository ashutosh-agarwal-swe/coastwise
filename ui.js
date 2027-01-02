// Coastwise: input, tools, panels, labels and the game loop.
// The game was first called Wakeline: browser storage keys (wakeline-*), the save marker and a few internal names
// keep that name, so saves and settings from before the rename still load.
(function () {
  'use strict';
  const Sim = window.Sim,
    { N, SHIPS, BUILD, CARGO, IND, NEED, DEPTH_CLASS } = Sim;
  const hex = window.WakelineHex;
  const $ = q => document.querySelector(q);
  const esc = v =>
    String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const money = v => (v < 0 ? '−$' : '$') + Math.abs(Math.round(v)).toLocaleString('en-US');
  const pct = v => Math.round(v * 100) + '%';
  const FLEET_PAGE = 60; // ships listed in the Fleet panel before Show all
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const SAVE_KEY = 'wakeline-save-v2';
  // 'regions' (start on the home coast and buy land around it) or 'open' (the whole 220 × 220 sea from the start);
  // someone who picked the large map before regions existed keeps an open sea
  function mapMode() {
    try {
      return (
        localStorage.getItem('wakeline-map') || (localStorage.getItem('wakeline-size') === '160' ? 'open' : 'regions')
      );
    } catch (e) {
      return 'regions';
    }
  }
  // the kind of coast the last new sea was drawn with, for the next one
  function coastPick() {
    try {
      const c = localStorage.getItem('wakeline-coast');
      return Sim.COAST_IDS.includes(c) ? c : 'classic';
    } catch (e) {
      return 'classic';
    }
  }
  // silt and erosion: on unless the player turned them off for their last new company
  function coastalPick() {
    try {
      const v = JSON.parse(localStorage.getItem('wakeline-coastal') || '{}');
      return { silt: v.silt !== false, erosion: v.erosion !== false };
    } catch (e) {
      return { silt: true, erosion: true };
    }
  }
  const newOpts = extra => Object.assign({ open: mapMode() === 'open', coast: coastPick(), ...coastalPick() }, extra);
  const DRAFT_NAME = ['', 'small craft', 'coastal ships', 'big ships'];

  let s, R;
  const ui = {
    tool: { kind: 'inspect' },
    cat: null,
    speed: 1,
    paused: false,
    drag: null,
    hover: null,
    sel: null,
    panel: null,
    route: null,
    follow: null,
    keys: new Set(),
    acc: 0,
    last: performance.now(),
    lastDay: -1,
    touched: 0,
    drawn: 0,
    view: '',
    toastMap: new Map(),
    labels: new Map(),
    news: [],
    tried: new Set(), // the controls used so far, for the first card of First steps
    tabbed: false, // whether the keyboard focus was moved with Tab since the last click
    edit: null, // the route being changed in the Routes panel: its stops, or its ships
    letters: true, // single-key shortcuts (Q, E, 1, 2, 3, B and so on)
  };
  try {
    ui.letters = localStorage.getItem('wakeline-letters') !== '0';
  } catch (e) {
    /* storage blocked */
  }

  // ---------------------------------------------------------------- tools
  // what each ship is for, in a player's terms; the numbers come from SHIPS
  const SHIP_USE = {
    riverferry:
      'Small and cheap to run. Goes up rivers and into shallows. Suits towns close together, or a town up a river.',
    barge:
      'Slow, small and cheap to run. Goes up rivers and into shallows. Suits a mine, forest or farm on a river or lake. It cannot carry oil or fuel.',
    coastferry:
      'The usual first passenger ship. Carries three times a river ferry but needs open water. Suits towns 10 to 40 tiles apart along the coast.',
    coaster:
      'The all-round cargo ship of the coast: it carries every cargo except passengers, including oil and fuel. It feeds mines, forests and farms into the factory, steel mill and refinery, and takes goods, food and fuel to towns.',
    tanker:
      'Oil and fuel in bulk: oil rigs to the refinery, then fuel to towns. Needs water 5.0 deep all the way, including at the berth at each end and at its shipyard: a berth already in deep water, or one given a deep-water upgrade.',
    liner:
      'Passengers in bulk between big towns far apart. Needs deep water, including at its berths (naturally deep, or upgraded).',
    container:
      'Goods, food, fish, timber, lumber, cement and steel in bulk on long runs. It cannot carry ore, stone, oil or fuel. Needs deep water, including at its berths (naturally deep, or upgraded).',
    hydrofoil:
      'Twice the speed of a coastal ferry, so passengers on long runs arrive before they lose value. Needs open water.',
    ctanker:
      'A tanker for coastal water: oil from the rigs to the refinery and fuel to towns, without deep-water berths.',
    pusher:
      'A pushed train of barges: two and a half times a river barge, as cheap to run per tonne, and still fits rivers. Slow. Suits bulk from a quarry, mine or forest up a river. It cannot carry oil, fuel or fish.',
    reefer:
      'A fast refrigerated ship for fish and food. Fish loses value after 6 days, so speed pays: fisheries to the cannery, canneries and farms to towns.',
    nightferry:
      'A big coastal ferry with cabins: more than twice the seats of a coastal ferry, for busy routes between large towns.',
    bulk: 'Ore, stone, timber, cement and steel in bulk on long deep-water runs. Cheaper per tonne than anything else, but needs deep water, including at its berths (naturally deep, or upgraded).',
    ultra:
      'The biggest ship on the coast: goods, food, lumber, cement, steel and fish between large ports. Needs deep water, including at its berths (naturally deep, or upgraded), and full holds to pay.',
    icebarge:
      'A river barge with an ice-strengthened hull: it keeps sailing through the winter ice that holds other ships. Smaller and dearer to run than a barge, so it pays most on routes the ice would close.',
    hovercraft:
      'Rides on a cushion of air over mud flats, shallows and ice at any tide, so it never waits for the tide or the thaw, and it is fast. Few seats for its price. Suits a delta, a reef lagoon or a frozen river.',
  };
  // the simulation's speeds are tiles a tick; at 40 knots to one they come out as real ships of each kind sail
  const knots = S => Math.round(S.speed * 40) + ' knots';
  const holds = S =>
    `${S.cap.toLocaleString('en-US')} ${S.kind === 'pax' ? 'passengers' : S === SHIPS.container || S === SHIPS.ultra ? 'TEU' : 'units'}`;
  const cargoList = cs => {
    const n = cs.map(c => CARGO[c].name.toLowerCase());
    return n.length > 1 ? n.slice(0, -1).join(', ') + ' and ' + n[n.length - 1] : n[0];
  };
  function shipDesc(k) {
    const S = SHIPS[k],
      days = 10 / (S.speed * Sim.TPD);
    return (
      `${S.kind === 'pax' ? `Passengers only, ${S.cap} seats` : `Carries ${cargoList(S.carries)}; ${S.cap} units`}. Needs water ${Sim.NEED[S.draft].toFixed(1)} deep${S.draft > 1 ? ` (${(Sim.NEED[S.draft] - Sim.TIDE_MAX).toFixed(1)} at high tide)` : ''}. ` +
      `${knots(S)}, about ${days.toFixed(1)} days per 10 tiles. Runs ${money(Math.round(Sim.shipRun(s, S, null) * Sim.runMult(s)))} a month${Sim.runMult(s) < 1 ? ' during the start-up discount' : ''}. ${SHIP_USE[k]}`
    );
  }
  const CATS = [
    {
      id: 'build',
      label: 'Build',
      tools: [
        {
          kind: 'build',
          arg: 'paxterm',
          name: 'Passenger terminal',
          sub: () => '$15,000 · $250/mo · reaches towns within 4 tiles',
          desc: () =>
            'Passengers board and land here. It reaches towns within 4 tiles, more for big towns. Build it on the shore with water at least 0.6 deep within two tiles: the white tile is the berth, and its depth decides which ships can call. One per town is enough; add berths later if ships queue.',
        },
        {
          kind: 'build',
          arg: 'cargoterm',
          name: 'Cargo terminal',
          sub: () => '$20,000 · $350/mo · reaches industry within 5 tiles',
          desc: () =>
            'Collects what industries within 5 tiles make, and delivers what they and nearby towns take. A cargo route needs two: one by a mine, forest, farm or plant that makes something, and one by a place that takes it. Towns take goods, food and fuel here, not passengers.',
        },
        {
          kind: 'build',
          arg: 'depot',
          name: 'Shipyard',
          sub: () => '$10,000 · $100/mo · new ships set out from here',
          desc: () =>
            'Where you buy ships. A new ship sails from the nearest shipyard whose water it can reach, so build one on the same water as your routes, with a berth deep enough for the ships you buy. It is not a stop on a route.',
        },
        {
          kind: 'lock',
          arg: 0,
          name: 'Lock',
          sub: () =>
            `${money(Sim.LOCK.cost)} · ${money(Sim.LOCK.upkeep)}/mo · opens rapids to small craft and coastal ships`,
          desc: () =>
            `Rapids (white water on a river) block every ship. A lock on the middle of the rapids lets small craft and coastal ships through, one at a time, about ${Math.round((Sim.LOCK.ticks / Sim.TPD) * 24)} hours each. Big ships still cannot pass. Use it to reach a lake, factory or forest up the river.`,
        },
      ],
    },
    {
      id: 'dredge',
      label: 'Dredge',
      tools: [
        {
          kind: 'dredge',
          arg: 2,
          name: 'Dredge to open water',
          sub: () => '$2,500 a tile · deepens to 2.6 for coastal ships',
          lock: () => Sim.DREDGE[2].unlock,
          desc: () =>
            'Drag a rectangle over water to deepen it to 2.6, deep enough for coastal ferries and feeder ships. Use it to cut a short channel through shallows or a river mouth, or to deepen the water by a terminal. Only water shallower than 2.6 is charged. A long channel is expensive: check the cost shown while you drag.',
        },
        {
          kind: 'dredge',
          arg: 3,
          name: 'Dredge to deep water',
          sub: () => '$9,000 a tile · deepens to 5.6 for big ships',
          lock: () => Sim.DREDGE[3].unlock,
          desc: () =>
            'Deepens water to 5.6 for tankers, cruise ships and container ships. Big ships also need deep water at their berths: build where the water is already deep, or add a deep-water berth to a terminal from its inspector. Usually cheaper: put the terminal where deep water already reaches the shore.',
        },
        {
          kind: 'fill',
          arg: 0,
          name: 'Build up land',
          sub: () =>
            `$${Sim.FILL.cost.toLocaleString('en-US')} a tile, +$${Sim.FILL.perDepth.toLocaleString('en-US')} per unit of depth · raises water to dry land`,
          desc: () =>
            `Drag a rectangle to raise water or low ground to dry land, ${Sim.FILL.height} above the sea. Use it to make room for a terminal, to close off water you do not need, or to lift a town or industry that ended up in the water. Each tile costs $${Sim.FILL.cost.toLocaleString('en-US')} plus $${Sim.FILL.perDepth.toLocaleString('en-US')} for each unit of depth, so shallows are cheap and open sea is not. It is refused where it would cut off a route or make a berth shallower, and it leaves berths, locks, rapids and oil rigs alone. Ships already sailing through find another way.`,
        },
      ],
    },
    {
      id: 'route',
      label: 'Routes',
      tools: Object.keys(SHIPS).map(k => ({
        kind: 'route',
        arg: k,
        name: SHIPS[k].name,
        sub: () =>
          `${money(Sim.shipPrice(s, k))}${Sim.shipPrice(s, k) < SHIPS[k].price ? ' (starter discount)' : ''} · ${SHIPS[k].kind === 'pax' ? SHIPS[k].cap + ' passengers' : SHIPS[k].cap + ' of ' + (SHIPS[k].carries.length === Sim.CARGO_KEYS.length - 1 ? 'any cargo' : cargoList(SHIPS[k].carries))} · ${DRAFT_NAME[SHIPS[k].draft]}`,
        desc: () => shipDesc(k),
        lock: () => SHIPS[k].unlock,
        hide: () => !Sim.soldHere(s, SHIPS[k]),
      })),
    },
    {
      id: 'defence',
      label: 'Sea defences',
      tools: Object.keys(Sim.DEFENCES).map(k => ({
        kind: 'defence',
        arg: k,
        name: Sim.DEFENCES[k].name,
        sub: () => `${money(Sim.DEFENCES[k].cost)} · ${money(Sim.DEFENCES[k].upkeep)}/mo · ${Sim.DEFENCES[k].short}`,
        desc: () => DEFENCE_USE[k],
      })),
    },
    {
      id: 'guard',
      label: 'Coast guard',
      tools: Object.keys(Sim.GUARDS).map(k => ({
        kind: 'guard',
        arg: k,
        name: Sim.GUARDS[k].name,
        sub: () =>
          `${money(Sim.GUARDS[k].price)} · ${money(Math.round(Sim.GUARDS[k].run * Sim.runMult(s)))}/mo · ${GUARD_USE[k].short}`,
        desc: () => guardDesc(k),
        lock: () => Sim.GUARDS[k].unlock,
        hide: () => !Sim.soldHere(s, Sim.GUARDS[k]),
      })),
    },
  ];
  // what each sea defence does, from the coasts-and-waves rule book the simulation follows
  const DEFENCE_USE = {
    seawall:
      "A wall at the water's edge. It saves its own tile and the shore on each side of it from erosion, including anything built there. But it holds back the sand the waves would have carried on, so the beaches down-drift of it wear away faster. Build it on the shore, beside the sea.",
    groin:
      'A low timber wall running out into the sea across the beach. It traps the sand drifting along the shore: the beach builds up on its up-drift side and wears less there, while the shore just down-drift gets less sand and wears more. Build it on the shore, beside the sea.',
    breakwater:
      'A mound of rock built in the sea off the shore. In a storm, ships within five tiles of it sail at full speed. The shore behind it wears far less, and each year sand gathers in its shelter, until a bar of sand may tie it to the shore. Build it off the shore, with water all round it, in sea up to 4.5 deep; it must not cut a route or stand on a berth.',
  };
  const GUARD_USE = {
    tender: {
      short: 'fails half the time',
      text: 'The first coast guard ship you can buy, and the weakest: it fails to stop pirates half the time, and pirate boats outrun it. It fits shallow water and rivers.',
    },
    cutter: {
      short: 'fails 1 time in 5',
      text: 'Stronger: it fails to stop pirates one time in five, and it is just fast enough to run a pirate boat down.',
    },
    patrol: {
      short: 'never fails, costly',
      text: 'Never fails to stop pirates and is the fastest, but expensive to buy and run. Rival lines cannot buy one, but it guards their ships too, and they pay you 5% when it saves one.',
    },
    icebreaker: {
      short: 'keeps a lane open in the ice',
      text: 'Not a fighting ship: in the winter ice it breaks a lane about three tiles wide wherever it sails, and the lane stays open for a month after it last passed. Post it between your ports so your ships can follow it, or set it to patrol a harbour. It fits rivers. Rival ships use its lanes too, and pay nothing for them.',
    },
  };
  function guardDesc(k) {
    const G = Sim.GUARDS[k];
    if (G.breaker)
      return `Needs water ${Sim.NEED[G.draft].toFixed(1)} deep, and sails through ice. Runs ${money(Math.round(G.run * Sim.runMult(s)))} a month. ${GUARD_USE[k].text}`;
    return `Needs water ${Sim.NEED[G.draft].toFixed(1)} deep. Spots pirates within ${G.sight} tiles and chases them; catching one sinks it and frees any ship it holds. Any ship within ${Sim.PROTECT_RANGE} tiles of it, yours or a rival's, is guarded from attack; a rival line pays you 5% of the value of a ship and cargo you save it. ${GUARD_USE[k].text} Click up to three of your ports to post it between them, click open water to patrol around it, or pick a cargo route to escort.`;
  }
  // tools that drag a rectangle, and tools that spend or demolish (on touch they ask for a second tap)
  const DRAG_TOOLS = new Set(['dredge', 'fill']),
    CONFIRM_TOOLS = new Set(['build', 'lock', 'demolish', 'defence']);
  const toolKey = t => t.kind + ':' + t.arg;
  function renderTrayInfo(cat) {
    const sel = cat.tools.find(t => toolKey(t) === toolKey(ui.tool));
    $('#trayinfo').innerHTML = sel
      ? `<b>${esc(sel.name)}.</b> ${esc(sel.desc())}`
      : `<span class="cap">${cat.id === 'route' ? 'Pick a ship to draw a route with. Point at a card to see what the ship carries and where it can go.' : cat.id === 'guard' ? 'Coast guard ships sink pirate boats and guard ships near them. Tenders fail half the time, cutters one time in five, patrol boats never. Pick one, then click up to three of your ports or a stretch of water.' : 'Point at a card to see what it does.'}</span>`;
  }
  function renderToolbar() {
    const nav = $('#tools');
    nav.innerHTML =
      `<button data-k="inspect" class="tb${ui.tool.kind === 'inspect' ? ' on' : ''}" aria-pressed="${ui.tool.kind === 'inspect'}" title="Inspect (Esc)">Inspect</button>
    <button data-k="demolish" class="tb${ui.tool.kind === 'demolish' ? ' on' : ''}" aria-pressed="${ui.tool.kind === 'demolish'}" title="Demolish (B)">Demolish</button><span class="sep"></span>` +
      CATS.map(
        c =>
          `<button data-cat="${esc(c.id)}" class="tb cat${ui.cat === c.id ? ' open' : ''}${c.tools.some(t => toolKey(t) === toolKey(ui.tool)) ? ' on' : ''}" aria-expanded="${ui.cat === c.id}">${c.label}</button>`,
      ).join('');
    // where the row of tools scrolls sideways, the one in use is in view
    const on = nav.querySelector('.cat.open') || nav.querySelector('.tb.on');
    if (on && nav.scrollWidth > nav.clientWidth)
      nav.scrollLeft = on.offsetLeft - nav.offsetLeft - (nav.clientWidth - on.offsetWidth) / 2;
    const tray = $('#tray'),
      cat = CATS.find(c => c.id === ui.cat);
    $('#trayinfo').classList.remove('show'); // shown on short screens only after a tap asks for it
    document.body.classList.toggle('tray-open', !!cat);
    if (!cat) {
      document.body.classList.remove('tray-side');
      tray.hidden = true;
      $('#trayinfo').hidden = true;
      ui.focus = null;
      return;
    }
    tray.hidden = false;

    $('#trayinfo').hidden = false;
    renderTrayInfo(cat);
    // a route or coast guard orders being drawn have a box of their own beside the cards (above them on a phone)
    const side = (cat.id === 'route' && ui.route) || (cat.id === 'guard' && ui.guard),
      cancel = '<button class="mini tcan">Cancel</button>';
    tray.classList.toggle('side', !!side);
    document.body.classList.toggle('tray-side', !!side);
    tray.innerHTML =
      '<div class="tcs">' +
      cat.tools
        .map((t, k) => {
          if (t.hide && t.hide()) return ''; // sold only on another kind of coast
          const at = t.lock ? t.lock() : 0,
            locked = !Sim.unlockedAt(s, at);
          return `<button class="tc${toolKey(t) === toolKey(ui.tool) ? ' on' : ''}" data-t="${esc(k)}" aria-pressed="${toolKey(t) === toolKey(ui.tool)}" title="${esc(t.name + '. ' + t.desc())}" ${locked ? 'aria-disabled="true"' : ''}><b>${esc(t.name)}</b><small>${locked ? 'Unlocks at ' + at.toLocaleString('en-US') + ' units delivered' : esc(t.sub())}</small></button>`;
        })
        .join('') +
      '</div>' +
      (cat.id === 'route' && ui.route
        ? `<div class="trayside"><span>${ui.route.stops.length} stop${ui.route.stops.length === 1 ? '' : 's'} picked</span>${routeEstimateHtml()}${spareHtml()}
      <span class="row"><button id="rfin" class="mini primary" ${ui.route.stops.length < 2 ? 'disabled' : ''}>${sparePick() ? 'Open route + move ship' : 'Open route + buy ship'}</button><button id="rcan" class="mini">Clear</button>${cancel}</span></div>`
        : '') +
      (cat.id === 'guard' && ui.guard
        ? `<div class="trayside">${escortPick()}<span>${ui.guard.escort != null ? 'Sails with the ships of that route' : ui.guard.area != null ? 'Patrol around the marked water' : ui.guard.posts.length ? `Posted between ${ui.guard.posts.length} port${ui.guard.posts.length === 1 ? '' : 's'}` : 'No ports or water picked'}</span>
      <span class="row"><button id="gfin" class="mini primary" ${ui.guard.area == null && ui.guard.escort == null && !ui.guard.posts.length ? 'disabled' : ''}>${ui.guard.reassign ? 'Give these orders' : `Buy ${esc(Sim.GUARDS[ui.guard.type].name.toLowerCase())}`}</button><button id="gcan" class="mini">Clear</button>${cancel}</span></div>`
        : '');
    tray.querySelectorAll('.tc').forEach(b => {
      const t = cat.tools[+b.dataset.t];
      const info = () => {
        $('#trayinfo').innerHTML =
          `<b>${esc(t.name)}.</b> ${esc(t.desc())}${b.getAttribute('aria-disabled') === 'true' ? ` <span class="cap">${esc(b.querySelector('small').textContent)}.</span>` : ''}`;
      };
      b.onclick = () => {
        if (b.getAttribute('aria-disabled') !== 'true') setTool(t);
        else {
          info();
          $('#trayinfo').classList.add('show');
        }
      };
      b.onmouseenter = info;
      b.onfocus = info;
      b.onmouseleave = () => renderTrayInfo(cat);
    });
    // on a phone held sideways the tools make way for the box, so it has a way out of its own
    tray.querySelectorAll('.tcan').forEach(b => {
      b.onclick = () => {
        setTool({ kind: 'inspect' });
        ui.cat = null;
        renderToolbar();
      };
    });
    const rf = $('#rfin');
    if (rf) rf.onclick = finishRoute;
    const rs = $('#rship');
    if (rs)
      rs.onchange = () => {
        ui.route.from = +rs.value || null;
        renderToolbar();
      };
    const rd = $('#rdig');
    if (rd)
      rd.onclick = () => {
        const stops = ui.route.stops.slice(),
          ship = ui.route.ship,
          d = act('dredging a channel', () => Sim.digRoute(s, stops, ship));
        if (!d.ok) return;
        toast('good', `Channel dredged for ${money(d.cost)}. Undo puts it back.`);
        drawDraft();
        renderToolbar();
        refreshTop();
      };
    const rc = $('#rcan');
    if (rc)
      rc.onclick = () => {
        ui.route.stops = [];
        R.draftLine = null;
        renderToolbar();
        updateStatus();
      };
    const gf = $('#gfin');
    if (gf) gf.onclick = finishGuard;
    $('#trayinfo').onclick = () => $('#trayinfo').classList.remove('show');
    tray.querySelectorAll('[data-why]').forEach(b => {
      b.onclick = () => {
        const ti = $('#trayinfo');
        ti.hidden = false;
        ti.textContent = b.dataset.why;
        ti.classList.add('show');
      };
    });
    const gc = $('#gcan');
    if (gc)
      gc.onclick = () => {
        ui.guard.posts = [];
        ui.guard.area = null;
        ui.guard.escort = null;
        renderToolbar();
      };
    const ge = $('#gescort');
    if (ge)
      ge.onchange = () => {
        ui.guard.escort = ge.value === '' ? null : +ge.value;
        if (ui.guard.escort != null) {
          ui.guard.posts = [];
          ui.guard.area = null;
        }
        renderToolbar();
        const again = $('#gescort');
        if (again) again.focus();
      };
  }
  // the third way to post a coast guard ship: with the ships of one cargo route
  function escortPick() {
    if (Sim.GUARDS[ui.guard.type].breaker) return '';
    const rs = s.routes.filter(r => SHIPS[r.shipType].kind === 'cargo');
    if (!rs.length) return '';
    return `<label class="field">Escort <select id="gescort"><option value="">no route: pick ports or water</option>${rs.map(r => `<option value="${esc(r.id)}" ${ui.guard.escort === r.id ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}</select></label>`;
  }
  function doneBuilding() {
    ui.cat = null;
    ui.focus = null;
    setTool({ kind: 'inspect' });
  }
  function setTool(t) {
    ui.tool = t;
    ui.drag = null;
    R.preview = [];
    R.rings = [];
    ui.dragInfo = '';
    ui.armed = null;
    ui.armedTile = null;
    if (t.kind === 'route') {
      if (!ui.route || ui.route.ship !== t.arg) ui.route = { ship: t.arg, stops: ui.route ? ui.route.stops : [] };
      R.showLines = true;
    } else {
      ui.route = null;
      R.draftLine = null;
      syncLines();
    }
    if (t.kind === 'guard') {
      if (!ui.guard) ui.guard = { type: t.arg, posts: [], area: null, escort: null, reassign: null };
      ui.guard.type = t.arg;
    } else ui.guard = null;
    const grid = t.kind === 'dredge' || t.kind === 'fill';
    if (R.gridOn !== grid) {
      R.gridOn = grid;
      R.repaintAll(s);
    }
    if (t.kind === 'route') drawDraft();
    document.body.classList.toggle('confirm-tool', CONFIRM_TOOLS.has(t.kind));
    renderToolbar();
    updateStatus();
    frameFocus();
  }
  $('#tools').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.k) {
      ui.cat = null;
      setTool({ kind: b.dataset.k });
    } else if (b.dataset.cat) {
      ui.foldedCat = null;
      ui.cat = ui.cat === b.dataset.cat ? null : b.dataset.cat;
      renderToolbar();
    }
  });
  function syncLines() {
    R.showLines = ui.tool.kind === 'route' || ui.panel === 'routes' || R.overlay === 'profit' || !!R.selRoute;
  }

  // ---------------------------------------------------------------- hover and previews
  function termAtTile(x, y) {
    const e = Sim.entityAt(s, x, y);
    if (e && e.kind === 'term') return e.o;
    if (e && e.kind === 'ind' && e.o.term) return Sim.termById(s, e.o.term);
    return s.terms.find(t => t.berth === y * N + x && !t.builtin) || null;
  }
  function updateHover(tile) {
    ui.hover = tile;
    const t = ui.tool;
    R.rings = [];
    R.preview = [];
    if (!tile) {
      ui.dragInfo = '';
      updateStatus();
      return;
    }
    if (t.kind === 'build') {
      const err = Sim.placeCheck(s, t.arg, tile.x, tile.y),
        B = BUILD[t.arg];
      const berth = Sim.berthFor(s, tile.x, tile.y);
      R.preview = [{ x: tile.x, y: tile.y, col: err ? [0.9, 0.2, 0.2] : [0.2, 0.75, 0.45] }];
      if (berth >= 0) R.preview.push({ x: berth % N, y: (berth / N) | 0, col: [1, 1, 1] });
      if (B.radius) R.rings = [{ x: tile.x, y: tile.y, r: B.radius }];
      let info = `${B.name} · ${money(B.cost)}`;
      if (berth >= 0) {
        const d = s.depth[berth],
          cls = Sim.depthClass(d);
        info += ` · berth ${d.toFixed(1)} deep: ${cls >= 3 ? 'big ships fit' : cls === 2 ? 'coastal ships fit' : 'small craft only'}`;
      }
      if (!err && B.radius) {
        const fake = { type: t.arg, x: tile.x, y: tile.y, berth };
        const c = Sim.catchment(s, fake);
        const names = [...c.towns.map(o => `${o.name} (${o.pop.toLocaleString('en-US')})`), ...c.inds.map(o => o.name)];
        info += names.length ? ' · reaches ' + names.join(', ') : ' · nothing in reach';
      }
      ui.dragInfo = info + (err ? ' · ' + err : '');
    } else if (t.kind === 'dredge') {
      if (ui.drag) {
        const tiles = Sim.rectTiles(ui.drag.start.x, ui.drag.start.y, tile.x, tile.y),
          plan = Sim.dredgePlan(s, tiles, t.arg);
        tiles.forEach(([x, y], k) => R.preview.push({ x, y, col: plan.ok[k] ? [0.95, 0.75, 0.2] : [0.6, 0.6, 0.6] }));
        ui.dragInfo = `${t.arg === 2 ? 'Dredge to open water' : 'Dredge to deep water'} · ${plan.n} tiles · ${money(plan.cost)}${plan.cost > s.money ? ' · not enough money' : ''}`;
      } else {
        R.preview = [{ x: tile.x, y: tile.y, col: [1, 1, 1] }];
        ui.dragInfo = 'Drag a rectangle over water to dredge it';
      }
    } else if (t.kind === 'fill') {
      if (ui.drag) {
        const tiles = Sim.rectTiles(ui.drag.start.x, ui.drag.start.y, tile.x, tile.y),
          plan = Sim.fillPlan(s, tiles);
        tiles.forEach(([x, y], k) => R.preview.push({ x, y, col: plan.ok[k] ? [0.55, 0.8, 0.35] : [0.6, 0.6, 0.6] }));
        ui.dragInfo = `Build up land · ${plan.n} tiles · ${money(plan.cost)}${plan.cost > s.money ? ' · not enough money' : ''}${!plan.n && plan.why ? ' · ' + plan.why : ''}`;
      } else {
        R.preview = [{ x: tile.x, y: tile.y, col: [1, 1, 1] }];
        ui.dragInfo = 'Drag a rectangle over water or low ground to build it up into dry land';
      }
    } else if (t.kind === 'route') {
      const term = termAtTile(tile.x, tile.y),
        S = SHIPS[t.arg];
      for (const id of ui.route.stops) {
        const u = Sim.termById(s, id);
        if (u) R.preview.push({ x: u.x, y: u.y, col: [0.91, 0.35, 0.05] });
      }
      let info = `${S.name} route · ${ui.route.stops.length} stops`;
      if (term) {
        const ok =
          (S.kind === 'pax' ? term.type === 'paxterm' : term.type === 'cargoterm') &&
          Sim.berthFits(s, term, S.draft) &&
          !term.owner;
        R.preview.push({ x: term.x, y: term.y, col: ok ? [0.2, 0.75, 0.45] : [0.9, 0.2, 0.2] });
        info += ` · ${term.name}${ok ? '' : term.type === 'depot' ? ': a shipyard, not a stop' : term.owner ? ': a rival terminal' : !Sim.berthFits(s, term, S.draft) ? ': too shallow for this ship, even at high tide' : S.kind === 'pax' ? ': not a passenger terminal' : ': not a cargo terminal'}`;
      } else info += ' · click terminals in order, then Open route (or Enter)';
      ui.dragInfo = info;
    } else if (t.kind === 'guard') {
      const G = Sim.GUARDS[t.arg],
        gd = ui.guard,
        term = termAtTile(tile.x, tile.y),
        i = tile.y * N + tile.x;
      for (const id of gd.posts) {
        const u = Sim.termById(s, id);
        if (u) R.preview.push({ x: u.x, y: u.y, col: [0.91, 0.35, 0.05] });
      }
      if (gd.area != null) R.rings = [{ x: gd.area % N, y: (gd.area / N) | 0, r: 10, col: [0.91, 0.35, 0.05, 0.95] }];
      let info = `${G.name} · `;
      if (term) {
        const ok = !term.owner && Sim.berthFits(s, term, G.draft);
        R.preview.push({ x: term.x, y: term.y, col: ok ? [0.2, 0.75, 0.45] : [0.9, 0.2, 0.2] });
        info += `${term.name}${ok ? (gd.posts.includes(term.id) ? ': click to take it off the list' : ': click to post it here') : term.owner ? ': a rival terminal' : ': too shallow'}`;
      } else if (Sim.wetMax(s, i, G.draft)) {
        R.preview.push({ x: tile.x, y: tile.y, col: [0.2, 0.75, 0.45] });
        info += 'click to patrol around here';
      } else info += 'click up to three of your ports, or open water to patrol, or pick a route to escort';
      ui.dragInfo = info;
    } else if (t.kind === 'lock') {
      const err = Sim.lockCheck(s, tile.x, tile.y);
      R.preview = [{ x: tile.x, y: tile.y, col: err ? [0.9, 0.2, 0.2] : [0.2, 0.75, 0.45] }];
      ui.dragInfo = err
        ? 'Lock · ' + err
        : `Lock · ${money(Sim.LOCK.cost)} · one ship at a time, about ${Math.round((Sim.LOCK.ticks / Sim.TPD) * 24)} hours each`;
    } else if (t.kind === 'defence') {
      const err = Sim.defenceCheck(s, t.arg, tile.x, tile.y),
        D = Sim.DEFENCES[t.arg],
        reach = Sim.DEF_REACH[t.arg];
      R.preview = [{ x: tile.x, y: tile.y, col: err ? [0.9, 0.2, 0.2] : [0.2, 0.75, 0.45] }];
      if (!err) R.rings = [{ x: tile.x, y: tile.y, r: t.arg === 'seawall' ? 1 : reach, col: [0.2, 0.6, 0.85, 0.9] }];
      const due = s.erode.filter(
        e => Math.abs((e.i % N) - tile.x) <= 1 && Math.abs(((e.i / N) | 0) - tile.y) <= 1,
      ).length;
      ui.dragInfo = `${D.name} · ${money(D.cost)} · ${money(D.upkeep)}/mo${err ? ' · ' + err : t.arg === 'seawall' && due ? ` · saves ${due} stretch${due === 1 ? '' : 'es'} of shore marked for the sea` : ''}`;
    } else if (t.kind === 'demolish') {
      const term = termAtTile(tile.x, tile.y),
        df = !term && Sim.defenceAt(s, tile.x, tile.y),
        why = term ? Sim.demolishCheck(s, term.id) : '';
      R.preview = [{ x: tile.x, y: tile.y, col: (term && !why) || df ? [0.95, 0.35, 0.15] : [0.6, 0.6, 0.6] }];
      ui.dragInfo = df
        ? 'Demolish ' + df.name + ' (25% refund)'
        : !term
          ? 'Click one of your terminals, shipyards or sea defences'
          : why
            ? term.name + ': ' + why
            : 'Demolish ' + term.name + ' (25% refund)';
    } else ui.dragInfo = '';
    // the keyboard cursor shows where Enter will act, with any tool
    if (
      ui.kbMap &&
      document.activeElement &&
      document.activeElement.id === 'gl' &&
      !R.preview.some(q => q.x === tile.x && q.y === tile.y)
    )
      R.preview.push({ x: tile.x, y: tile.y, col: [1, 0.78, 0.15] });
    updateStatus();
  }
  // touch instructions and tilt buttons follow the pointer last used, so a 2-in-1 switches when its user does
  let TOUCH = matchMedia('(pointer: coarse)').matches;
  function setTouchMode(on) {
    if (on === TOUCH && document.body.classList.contains('touch') === on) return;
    TOUCH = on;
    document.body.classList.toggle('touch', on);
    $('#camctl').hidden = !on;
    if (ui.started) updateStatus();
  }
  window.addEventListener(
    'pointerdown',
    e => {
      if (e.pointerType === 'touch' || e.pointerType === 'mouse') setTouchMode(e.pointerType === 'touch');
    },
    { capture: true, passive: true },
  );
  // what can pass over water this deep, by the game's own rule (wetDepth): at any tide, or only at high tide
  function fitsText(d, amp) {
    const always = [1, 2, 3].filter(k => d >= NEED[k]),
      high = [1, 2, 3].filter(k => d < NEED[k] && Sim.wetDepth(d, k, amp));
    const name = ks => ks.map(k => DRAFT_NAME[k]).join(', ');
    if (!always.length && !high.length) return 'fits nothing at any tide';
    return [
      always.length ? 'fits ' + name(always) : '',
      high.length ? (always.length ? '' : 'fits ') + name(high) + ' at high tide only' : '',
    ]
      .filter(Boolean)
      .join('; ');
  }
  // what the coast is doing at a tile, as short phrases: the tide there, silt, erosion
  function coastBits(x, y) {
    const i = y * N + x,
      c = Sim.coastInfo(s, x, y),
      out = [];
    if (s.depth[i] > 0.2 && c.amp > 1.05) out.push(`tides ${c.amp.toFixed(1)}× the open coast's`);
    if (c.silt) out.push(c.silt.rate ? `dredged, silting about ${c.silt.rate.toFixed(2)} a month` : 'dredged');
    else if (s.dredged[i]) out.push('dredged');
    if (c.due != null) out.push(`to be lost to the sea in ${Sim.dateStr({ month: c.due })} unless a seawall guards it`);
    else if (c.protectedBy && s.depth[i] <= 0.2) out.push('guarded by a seawall');
    return out;
  }
  function updateStatus() {
    const h = ui.hover;
    let txt = '';
    if (h && Sim.inMap(h.x, h.y)) {
      const i = h.y * N + h.x,
        d = s.depth[i];
      if (s.stack && s.stack[i]) txt = 'Sea stack · a column of rock the waves cut from a headland; no ship passes it';
      else if (d > 0.2 && s.rapid[i])
        txt =
          s.rapid[i] === 2
            ? 'Lock · one ship at a time'
            : 'Rapids · no ship passes until a lock is built (Build › Lock, mid-river)';
      else if (d > 0.2)
        txt = `${s.reef && s.reef[i] ? 'Reef · no ship crosses it' : ['Land', 'Sea', 'River', 'Lake'][s.kind[i]]}${s.ice && s.ice[i] ? ' · frozen until April' : ''} · depth ${d.toFixed(1)}${[1, 2, 3].some(k => Sim.tidalTile(s, i, k)) ? ' · tidal' : ''} · ${DEPTH_CLASS[Sim.depthClass(d)].toLowerCase()} · ${fitsText(d, Sim.ampAt(s, i))}${coastBits(
          h.x,
          h.y,
        )
          .map(b => ' · ' + b)
          .join('')}`;
      else {
        const e = Sim.entityAt(s, h.x, h.y);
        txt =
          (e
            ? e.kind === 'town'
              ? `${e.o.name} · ${e.o.pop.toLocaleString('en-US')} people`
              : e.o.name
            : `Land · height ${(-d).toFixed(1)}`) +
          coastBits(h.x, h.y)
            .map(b => ' · ' + b)
            .join('');
      }
      // Two tiles side by side can read the same, and a line that does not change is not read out again: with the
      // keyboard cursor it ends with the place, so every step is heard
      if (ui.kbMap)
        txt += ` · ${h.x} across, ${h.y} down${h.x === 0 || h.y === 0 || h.x === N - 1 || h.y === N - 1 ? ', the edge of the map' : ''}`;
    }
    // On touch a building tool shows what a tap would do, then waits for a second tap or Confirm. The action comes first,
    // so it is what a narrow screen still shows when the description is cut off.
    const armed = armedTile(),
      st = $('#status');
    if (ui.dragInfo) txt = (armed ? 'Tap again to confirm · ' : '') + ui.dragInfo + (txt ? '   |   ' + txt : '');
    else if (confirmTool())
      txt = 'Tap a spot to see what it costs, then tap it again to confirm' + (txt ? '   |   ' + txt : '');
    st.classList.toggle('info', !!ui.dragInfo || confirmTool()); // on short screens it shows only then
    if (armed) {
      st.innerHTML = `<button id="sconfirm" class="mini primary" type="button">Confirm</button> ${esc(txt)}`;
      return;
    }
    st.textContent =
      txt ||
      (TOUCH
        ? 'Tap to use the tool; two fingers pan, pinch to zoom and twist to turn. Start with Build below, then Routes.'
        : 'Space pauses, WASD moves the map, Q and E turn it, R and F tilt it, the wheel zooms. H lists every control. Start with Build in the dock below, then Routes next to it.');
  }

  // a tool that spends or demolishes on touch: two taps (or a tap and Confirm), and a status line of fixed height for it,
  // so the first tap never moves the dock over the spot the second tap has to reach
  const confirmTool = () => TOUCH && CONFIRM_TOOLS.has(ui.tool.kind);
  function armedTile() {
    const a = ui.armedTile;
    return a && ui.armed === toolKey(ui.tool) + '@' + a.x + ',' + a.y ? a : null;
  }
  $('#status').addEventListener('click', e => {
    if (!e.target.closest('#sconfirm')) return;
    const t = armedTile();
    ui.armed = null;
    ui.armedTile = null;
    if (t) useTool(t);
    else updateStatus();
  });

  // ---------------------------------------------------------------- input
  // notifications sit just above the dock, however tall the open tray makes it; a spot being shown is framed again
  new ResizeObserver(() => {
    document.documentElement.style.setProperty('--dockh', Math.ceil($('#dock').getBoundingClientRect().height) + 'px');
    frameFocus();
  }).observe($('#dock'));
  addEventListener('resize', () => frameFocus());
  const cv = $('#gl');
  cv.addEventListener('contextmenu', e => e.preventDefault());
  cv.addEventListener('pointerdown', e => {
    $('#trayinfo').classList.remove('show');
    try {
      cv.setPointerCapture(e.pointerId);
    } catch (x) {
      /* synthetic or finished pointer */
    }
    if (e.button === 2 || e.button === 1) {
      ui.cam = { b: e.button, x: e.clientX, y: e.clientY };
      ui.focus = null;
      return;
    }
    if (e.button !== 0) return;
    const tile = R.pick(s, e.clientX, e.clientY);
    if (!tile) return;
    tried('m-left');
    useTool(tile);
  });
  // what a click (or Enter, with the keyboard cursor) on a tile does with the current tool
  function useTool(tile) {
    const t = ui.tool;
    if (t.kind === 'inspect') {
      if (ui.cat) {
        ui.cat = null;
        renderToolbar();
      }
      // while a route's stops are being changed, a click on a terminal its ships can use adds it
      const r = ui.panel === 'routes' && ui.edit && ui.edit.mode === 'stops' && Sim.routeById(s, ui.edit.id),
        stop = r && termAtTile(tile.x, tile.y);
      if (stop && stop.type !== 'depot') {
        if (stopChoices(r).includes(stop)) addToEdit(stop.id);
        else toast('warn', `${Sim.aName(SHIPS[r.shipType]).replace(/^a/, 'A')} cannot call at ${stop.name}`);
        return;
      }
      const sh = Sim.shipNear(s, tile.fx, tile.fz),
        bt = Sim.pirateNear(s, tile.fx, tile.fz);
      const dd = o => (o ? Math.hypot(o.x - tile.fx, o.y - tile.fz) : 9);
      if (bt && dd(bt.o) <= dd(sh)) select({ boat: bt.o.id });
      else if (sh) select({ ship: sh.id });
      else select({ x: tile.x, y: tile.y });
      return;
    }
    // terminals, shipyards and locks are built one at a time: after a success, put the tools away
    if (t.kind === 'build') {
      const r = act(
        'building a ' + BUILD[t.arg].name.toLowerCase(),
        () => Sim.build(s, t.arg, tile.x, tile.y),
        BUILD[t.arg].name + ' built',
      );
      if (r.ok) doneBuilding();
      else updateHover(tile);
      return;
    }
    if (t.kind === 'lock') {
      const r = act('building a lock', () => Sim.buildLock(s, tile.x, tile.y), 'Lock built: the river is open');
      if (r.ok) doneBuilding();
      else updateHover(tile);
      return;
    }
    if (t.kind === 'demolish') {
      const term = termAtTile(tile.x, tile.y),
        df = !term && Sim.defenceAt(s, tile.x, tile.y);
      act(
        'demolishing',
        () =>
          term
            ? Sim.demolish(s, term.id)
            : df
              ? Sim.demolishDefence(s, df.id)
              : { ok: false, msg: 'Nothing of yours here' },
        'Demolished',
      );
      updateHover(tile);
      return;
    }
    if (t.kind === 'defence') {
      const r = act(
        'building a ' + Sim.DEFENCES[t.arg].name.toLowerCase(),
        () => Sim.buildDefence(s, t.arg, tile.x, tile.y),
        Sim.DEFENCES[t.arg].name + ' built',
      );
      if (r.ok) doneBuilding();
      else updateHover(tile);
      return;
    }
    if (t.kind === 'route') {
      addStop(tile);
      return;
    }
    if (t.kind === 'guard') {
      addPost(tile);
      return;
    }
    if (t.kind === 'dredge' || t.kind === 'fill') {
      ui.drag = { start: tile };
      updateHover(tile);
    }
  }
  cv.addEventListener('pointermove', e => {
    if (ui.cam) {
      const dx = e.clientX - ui.cam.x,
        dy = e.clientY - ui.cam.y;
      ui.cam.x = e.clientX;
      ui.cam.y = e.clientY;
      if (dx || dy) tried(ui.cam.b === 2 ? 'm-right' : 'm-middle');
      if (ui.cam.b === 2) {
        R.cam.yaw -= dx * 0.006;
        R.cam.pitch = clamp(R.cam.pitch + dy * 0.005, 0.25, 1.5);
      } else pan(-dx * R.cam.dist * 0.0022, -dy * R.cam.dist * 0.0022);
      ui.follow = null;
      return;
    }
    const tile = R.pick(s, e.clientX, e.clientY);
    if (!tile) {
      if (ui.hover && !ui.drag) updateHover(null);
      return;
    }
    if (!ui.hover || tile.x !== ui.hover.x || tile.y !== ui.hover.y) updateHover(tile);
  });
  cv.addEventListener('pointerup', () => {
    if (ui.cam) {
      ui.cam = null;
      return;
    }
    finishDrag();
  });
  function finishDrag() {
    if (!ui.drag) return;
    const d = ui.drag,
      end = ui.hover || d.start;
    ui.drag = null;
    tried('m-drag');
    if (ui.tool.kind === 'dredge')
      act('dredging', () => Sim.dredge(s, Sim.rectTiles(d.start.x, d.start.y, end.x, end.y), ui.tool.arg), 'Dredged');
    if (ui.tool.kind === 'fill')
      act('building up land', () => Sim.fill(s, Sim.rectTiles(d.start.x, d.start.y, end.x, end.y)), 'Land built up');
    updateHover(end);
  }
  // The keyboard map cursor: with the map focused (Tab to it), the arrow keys move a tile cursor that stands in for the
  // pointer, and Enter uses the current tool there (for dredging and building up land, once at each corner of the area).
  // The map follows the cursor; WASD still pans.
  function cursorStep(dx, dy) {
    const c = R.cam,
      fx = -Math.sin(c.yaw),
      fz = -Math.cos(c.yaw);
    // up the screen is the camera's forward direction, right is across it; snap to the nearest map axis
    const wx = -dy * fx + dx * -fz,
      wz = -dy * fz + dx * fx;
    const sx = Math.abs(wx) >= Math.abs(wz) ? Math.sign(wx) : 0,
      sz = Math.abs(wz) > Math.abs(wx) ? Math.sign(wz) : 0;
    const h = ui.hover || { x: Math.floor(c.x), y: Math.floor(c.z) };
    const x = clamp(h.x + sx, 0, N - 1),
      y = clamp(h.y + sz, 0, N - 1);
    updateHover({ x, y, fx: x + 0.5, fz: y + 0.5 });
    if (Math.hypot(x + 0.5 - c.x, y + 0.5 - c.z) > c.dist * 0.25) {
      c.x = x + 0.5;
      c.z = y + 0.5;
      ui.follow = null;
    }
  }
  cv.tabIndex = 0;
  cv.setAttribute(
    'aria-label',
    'Sea view. With the map focused, the arrow keys move the tile cursor and Enter uses the current tool there; W, A, S and D pan.',
  );
  // The cursor is on when the map was reached with a key (Tab), and off after any click or touch on it. (:focus-visible
  // cannot tell: Chromium turns it on for any key pressed while the map has focus, even after a click.)
  for (const t of ['pointermove', 'pointerdown', 'wheel', 'keydown', 'resize'])
    addEventListener(
      t,
      () => {
        ui.touched = performance.now();
      },
      { capture: true, passive: true },
    );
  addEventListener(
    'keydown',
    e => {
      ui.lastInput = 'key';
      if (e.key === 'Tab') ui.tabbed = true; // going round the controls with the keyboard
    },
    true,
  );
  addEventListener(
    'pointerdown',
    () => {
      ui.lastInput = 'pointer';
      ui.tabbed = false;
    },
    true,
  );
  cv.addEventListener(
    'pointerdown',
    () => {
      ui.kbMap = false;
      cv.classList.remove('kb');
      $('#status').removeAttribute('aria-live');
    },
    true,
  );
  cv.addEventListener('blur', () => {
    ui.kbMap = false;
    cv.classList.remove('kb');
    $('#status').removeAttribute('aria-live');
  });
  // coming back to the map with Tab (after picking a tool, say) shows the cursor at once, where it was or mid-screen
  cv.addEventListener('focus', () => {
    ui.kbMap = ui.lastInput === 'key';
    cv.classList.toggle('kb', ui.kbMap);
    if (ui.kbMap) {
      $('#status').setAttribute('aria-live', 'polite'); // the status line says what the tile cursor is on
      const c = R.cam;
      updateHover(
        ui.hover || { x: clamp(Math.floor(c.x), 0, N - 1), y: clamp(Math.floor(c.z), 0, N - 1), fx: c.x, fz: c.z },
      );
    }
  });
  cv.addEventListener(
    'wheel',
    e => {
      e.preventDefault();
      const dy = e.deltaMode === 1 ? e.deltaY * 32 : e.deltaMode === 2 ? e.deltaY * innerHeight : e.deltaY;
      R.cam.dist = clamp(R.cam.dist * Math.pow(1.0012, clamp(dy, -600, 600)), 5, 150);
      tried('m-wheel');
    },
    { passive: false },
  );

  // ---------------------------------------------------------------- touch: one finger uses the tool, two fingers pan, pinch-zoom and twist
  // A single finger's tool action waits until it moves or lifts, so a pinch never places or drags anything by accident.
  const touches = new Map();
  let gesture = null,
    pendingTouch = null,
    replaying = false;
  function toolCanAct(tile) {
    const t = ui.tool;
    if (t.kind === 'build') return !Sim.placeCheck(s, t.arg, tile.x, tile.y);
    if (t.kind === 'lock') return !Sim.lockCheck(s, tile.x, tile.y);
    if (t.kind === 'demolish') {
      const term = termAtTile(tile.x, tile.y);
      return term ? !Sim.demolishCheck(s, term.id) : !!Sim.defenceAt(s, tile.x, tile.y);
    }
    if (t.kind === 'defence') return !Sim.defenceCheck(s, t.arg, tile.x, tile.y);
    return true;
  }
  function replay(type, e) {
    replaying = true;
    try {
      cv.dispatchEvent(
        new PointerEvent(type, {
          pointerId: e.pointerId,
          pointerType: 'touch',
          isPrimary: true,
          clientX: e.clientX,
          clientY: e.clientY,
          button: type === 'pointermove' ? -1 : 0,
          buttons: type === 'pointerup' ? 0 : 1,
          bubbles: true,
          cancelable: true,
        }),
      );
    } finally {
      replaying = false;
    }
  }
  function gestureState() {
    const [a, b] = [...touches.values()];
    return {
      mx: (a.x + b.x) / 2,
      my: (a.y + b.y) / 2,
      d: Math.hypot(a.x - b.x, a.y - b.y) || 1,
      ang: Math.atan2(b.y - a.y, b.x - a.x),
    };
  }
  cv.addEventListener(
    'pointerdown',
    e => {
      if (e.pointerType !== 'touch' || replaying) return;
      e.stopImmediatePropagation();
      e.preventDefault();
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touches.size === 1) {
        pendingTouch = { id: e.pointerId, x: e.clientX, y: e.clientY, started: false };
        return;
      }
      if (pendingTouch && pendingTouch.started) cancelDrag();
      pendingTouch = null;
      gesture = gestureState();
      ui.armed = null;
      ui.armedTile = null;
      ui.focus = null;
    },
    { capture: true },
  );
  cv.addEventListener(
    'pointermove',
    e => {
      if (e.pointerType !== 'touch' || replaying) return;
      if (!touches.has(e.pointerId)) return;
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (gesture && touches.size >= 2) {
        e.stopImmediatePropagation();
        const g = gestureState();
        R.cam.dist = clamp((R.cam.dist * gesture.d) / g.d, 5, 150);
        pan(-(g.mx - gesture.mx) * R.cam.dist * 0.0022, -(g.my - gesture.my) * R.cam.dist * 0.0022);
        let da = g.ang - gesture.ang;
        if (da > Math.PI) da -= 2 * Math.PI;
        else if (da < -Math.PI) da += 2 * Math.PI; // across ±180° the angle wraps
        R.cam.yaw -= da;
        ui.follow = null; // moving the camera by hand stops following a ship, as it does with a mouse
        gesture = g;
        tried('t-two');
        return;
      }
      if (pendingTouch && pendingTouch.id === e.pointerId) {
        if (!pendingTouch.started) {
          // only a drag tool (dredging, building up land) starts on the move; anything that spends on a tap waits
          // for the finger to lift, so a pinch that starts with one finger sliding never buys anything
          if (
            !DRAG_TOOLS.has(ui.tool.kind) ||
            Math.hypot(e.clientX - pendingTouch.x, e.clientY - pendingTouch.y) < 10
          ) {
            e.stopImmediatePropagation();
            return;
          }
          pendingTouch.started = true;
          replay('pointerdown', { pointerId: e.pointerId, clientX: pendingTouch.x, clientY: pendingTouch.y });
        }
      } else e.stopImmediatePropagation();
    },
    { capture: true },
  );
  const touchEnd = e => {
    if (e.pointerType !== 'touch' || replaying) return;
    touches.delete(e.pointerId);
    // a finger lifting from a pinch of three: the gesture carries on from the two left, measured afresh, so the camera
    // does not jump by the distance between the old pair's middle and the new one's
    if (gesture) {
      e.stopImmediatePropagation();
      gesture = touches.size >= 2 ? gestureState() : null;
      return;
    }
    if (pendingTouch && pendingTouch.id === e.pointerId) {
      // a tap: used where the finger lifted, unless it slid far (then it was not a tap). A tool that spends money or
      // demolishes only shows what it would do on the first tap, with the cost; a second tap on the same tile does it.
      if (!pendingTouch.started) {
        e.stopImmediatePropagation();
        if (Math.hypot(e.clientX - pendingTouch.x, e.clientY - pendingTouch.y) < 30) {
          const tile = CONFIRM_TOOLS.has(ui.tool.kind) ? R.pick(s, e.clientX, e.clientY) : null,
            key = tile && toolKey(ui.tool) + '@' + tile.x + ',' + tile.y;
          if (tile && !toolCanAct(tile)) {
            ui.armed = null;
            updateHover(tile);
          } // the status line says why; nothing to confirm
          else if (tile && ui.armed !== key) {
            ui.armed = key;
            ui.armedTile = { x: tile.x, y: tile.y, fx: tile.fx, fz: tile.fz };
            updateHover(tile);
          } else {
            ui.armed = null;
            ui.armedTile = null;
            tried('t-tap');
            replay('pointerdown', e);
            replay('pointerup', e);
          }
        }
      }
      pendingTouch = null;
    }
  };
  cv.addEventListener('pointerup', touchEnd, { capture: true });
  cv.addEventListener(
    'pointercancel',
    e => {
      if (e.pointerType === 'touch') {
        touches.delete(e.pointerId);
        gesture = touches.size >= 2 ? gestureState() : null;
        pendingTouch = null;
      }
      cancelDrag();
    },
    { capture: true },
  );
  // Brings a spot into view in the part of the map nothing covers: below the header and the First steps card, above
  // the dock and its tool tray. The camera is centred on the spot, then moved once a frame has been drawn, so the spot
  // sits where the map can be seen and tapped (on a phone held sideways, the middle of the screen is under the tray).
  // an explicit request to look somewhere (a notification, Routes › Show, a link on a panel) moves the camera there
  // and stops following a ship, which would otherwise pull the camera straight back
  function lookAt(x, z, dist) {
    R.cam.x = x;
    R.cam.z = z;
    if (dist != null) R.cam.dist = dist;
    ui.follow = null;
    ui.focus = null;
  }
  // The spot is remembered until the player moves the camera, builds, or puts the tools away, and framed again whenever
  // the dock, the card or the screen changes size (choosing a tool opens its description; a phone is turned), using the
  // sizes measured then, not the ones from before.
  function showSpot(x, z) {
    const c = R.cam;
    c.x = x;
    c.z = z;
    c.dist = Math.min(c.dist, 30);
    ui.follow = null;
    ui.focus = { x, z };
    frameFocus(true);
  }
  function freeArea() {
    const hdr = $('#top').getBoundingClientRect().bottom,
      dock = $('#dock').getBoundingClientRect().top;
    const gr =
      ui.guideEl && !ui.guideEl.hidden && ui.guideEl.getClientRects().length
        ? ui.guideEl.getBoundingClientRect()
        : null;
    const g = gr && gr.width > innerWidth / 2 ? gr.bottom : 0; // a card across the screen (a phone) pushes the spot down
    return { top: Math.max(hdr, g) + 8, bottom: dock - 12 };
  }
  // whether the spot can be tapped where it is: inside the free area, with the map itself under it
  function spotClear(x, z) {
    const p = R.project(x, 0.3, z),
      a = freeArea();
    if (!p) return false;
    if (p.x < 12 || p.x > innerWidth - 12 || p.y < a.top || p.y > a.bottom) return false;
    return document.elementFromPoint(p.x, p.y) === cv;
  }
  function frameFocus(force) {
    if (!ui.focus || ui.framing) return;
    ui.framing = true;
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        ui.framing = false;
        const f = ui.focus;
        if (!f || (!force && spotClear(f.x, f.z))) return;
        const c = R.cam,
          a = freeArea();
        if (a.bottom - a.top < 40) return;
        const want = R.pick(s, innerWidth / 2, (a.top + a.bottom) / 2),
          mid = R.pick(s, innerWidth / 2, innerHeight / 2);
        if (!want || !mid) return;
        c.x = clamp(f.x + mid.fx - want.fx, -10, N + 10);
        c.z = clamp(f.z + mid.fz - want.fz, -10, N + 10);
      }),
    );
  }
  $('#tiltup').onclick = () => {
    tried('t-tilt');
    R.cam.pitch = clamp(R.cam.pitch + 0.15, 0.25, 1.5);
  };
  $('#tiltdn').onclick = () => {
    tried('t-tilt');
    R.cam.pitch = clamp(R.cam.pitch - 0.15, 0.25, 1.5);
  };
  function pan(dx, dz) {
    const c = R.cam,
      fx = -Math.sin(c.yaw),
      fz = -Math.cos(c.yaw),
      rx = -fz,
      rz = fx;
    c.x = clamp(c.x + rx * dx - fx * dz, -10, N + 10);
    c.z = clamp(c.z + rz * dx - fz * dz, -10, N + 10);
  }
  // Undo: before anything that builds, digs, buys, sells or closes, the company is written down as a save would be. Undoing
  // puts that copy back, so everything since then goes with it, days included: a copy is good for ten days and no longer,
  // or it would be a way to take back a storm or a pirate.
  const UNDO_DAYS = 10,
    UNDO_MOST = 10;
  function undoable() {
    ui.undo = (ui.undo || []).filter(u => s.tick - u.tick <= UNDO_DAYS * Sim.TPD);
    return s.gameOver ? [] : ui.undo;
  }
  function showUndo() {
    const list = undoable(),
      last = list[list.length - 1],
      b = $('#undo');
    b.disabled = !last;
    b.title = last
      ? `Undo: ${last.label} (Ctrl+Z)`
      : 'Nothing to undo. Building, digging, buying and selling can be undone for ten days';
  }
  // runs one action and, if it was done, keeps the company as it was before it
  function act(label, fn, okMsg = null) {
    let json = null;
    try {
      json = Sim.serialize(s);
    } catch (e) {
      console.error(e); // the action still goes ahead, without an undo
    }
    const before = { json, tick: s.tick, label },
      r = fn();
    if (r.ok && json) {
      undoable().push(before);
      if (ui.undo.length > UNDO_MOST) ui.undo.shift();
      showUndo();
    }
    report(r, okMsg);
    return r;
  }
  function undoLast() {
    if (ui.busy || ui.modal || crash.shown || !undoable().length) return;
    const last = ui.undo.pop(),
      rest = ui.undo,
      days = Math.floor((s.tick - last.tick) / Sim.TPD),
      name = s.companyName;
    const back = Sim.deserialize(last.json);
    back.companyName = name;
    const cam = { ...R.cam };
    show(back);
    Object.assign(R.cam, cam);
    ui.undo = rest;
    showUndo();
    markDirty();
    toast(
      'info',
      `Undone: ${last.label}.${days ? ` The date is ${days} day${days === 1 ? '' : 's'} earlier again, and anything else since then is undone too.` : ''}`,
    );
  }
  // selling a ship asks first, wherever the button is
  function askSellGuard(id) {
    const g = s.guards.find(x => x.id === id && !x.owner);
    if (g)
      askFirst(
        `Sell ${g.name}?`,
        `It fetches ${money(Sim.guardValue(s, g))}. A new ${Sim.GUARDS[g.type].name.toLowerCase()} costs ${money(Sim.GUARDS[g.type].price)}.`,
        'Sell it',
        () => act(`selling ${g.name}`, () => Sim.sellGuard(s, id)),
      );
  }
  function askSell(id) {
    const sh = Sim.shipById(s, id);
    if (!sh) return;
    if (sh.seized || sh.charter) {
      report(Sim.sellShip(s, id));
      return;
    } // refused, with the reason
    askFirst(
      `Sell ${sh.name}?`,
      `It fetches ${money(Sim.shipValue(s, sh))}. A new ${SHIPS[sh.type].name.toLowerCase()} costs ${money(Sim.shipPrice(s, sh.type))}. Anything on board is lost.`,
      'Sell it',
      () => act(`selling ${sh.name}`, () => Sim.sellShip(s, id)),
    );
  }
  function askRecall(id) {
    const sh = Sim.shipById(s, id);
    if (!sh || !sh.charter) return;
    askFirst(
      `Call ${sh.name} back early?`,
      `The charterer is owed ${Sim.CHARTER.recall} months' hire, ${money(Sim.recallFee(sh))}. Its hire of ${money(sh.charter.hire)} a month was agreed until ${Sim.dateStr({ month: sh.charter.until })}.`,
      `Call it back for ${money(Sim.recallFee(sh))}`,
      () => act(`calling ${sh.name} back`, () => Sim.recallShip(s, id), `${sh.name} is back on its route`),
    );
  }
  function report(r, okMsg) {
    if (r.ok) {
      sfx('ok');
      markDirty();
    }
    if (!r.ok) toast('warn', r.msg);
    // a negative cost is money back (a demolition's refund): say so, rather than a price with a minus sign
    else if (okMsg)
      toast(
        'info',
        okMsg +
          (r.cost > 0 ? ' for ' + money(r.cost) : '') +
          '.' +
          (r.cost < 0 ? ' Refunded ' + money(-r.cost) + '.' : ''),
      );
    else if (r.msg) toast('info', r.msg + '.'); // done, with something to say about it
    refreshTop();
    if (ui.panel) renderPanel(true);
  }
  window.addEventListener('keydown', e => {
    const TEXT_BOX =
      'textarea, input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="button"])';
    if (!R) return; // no graphics: the game never started (see the WebGL2 message)
    const on = q => !!e.target.closest && e.target.closest(q);
    // Space pauses wherever the last click was. A button keeps the focus after a click, and would take the next Space as
    // another press of itself. It does so only for someone who reached it with Tab, and boxes for text always keep it.
    if (e.key === ' ' && !(e.ctrlKey || e.metaKey || e.altKey) && !ui.modal && !crash.shown && !on(TEXT_BOX))
      if (!(ui.tabbed && on('button, a, [role="button"], summary, input, select'))) {
        e.preventDefault();
        ui.spaceDown = true; // Firefox presses a focused button when the key comes up
        if (!e.repeat) {
          setPaused(!ui.paused); // a held key repeats: only the first press counts
          tried('k-space');
        }
        return;
      }
    if (on(TEXT_BOX + ', select')) return;
    if (on('input[type="range"]') && /^(Arrow|Home|End|Page)/.test(e.key)) return; // the arrows move the slider
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      tried('k-undo');
      undoLast();
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return; // browser and system shortcuts
    if (crash.shown) return; // the crash screen is up: the game stays paused
    const k = e.key.toLowerCase();
    // Space and Enter on a focused control (a button, a link, a fold) do only what that control does: never also finish
    // a drafted route, pause the game or anything else bound to the key
    if ((k === ' ' || k === 'enter') && e.target.closest && e.target.closest('button, a, [role="button"], summary'))
      return;
    if (ui.modal === 'controls' && (k === 'h' || k === '?')) {
      closeModal();
      return;
    }
    if (ui.modal && k !== 'escape') return;
    // only when the map was reached with the keyboard (Tab): clicking the map focuses it too, and then Enter still
    // finishes a route and the arrows still pan
    if (e.target === cv && ui.kbMap) {
      const dir = { arrowup: [0, -1], arrowdown: [0, 1], arrowleft: [-1, 0], arrowright: [1, 0] }[k];
      if (dir) {
        e.preventDefault();
        cursorStep(dir[0], dir[1]);
        return;
      }
      if (k === 'enter') {
        e.preventDefault();
        tried('k-map');
        if (ui.drag) finishDrag();
        else if (ui.hover) useTool(ui.hover);
        return;
      }
    }
    if (k.length === 1 && k !== ' ' && !ui.letters) return; // switched off under Company › Controls
    ui.keys.add(k);
    if (TRIED_BY[k]) tried(TRIED_BY[k]);
    if (k === '1' || k === '2' || k === '3') setSpeed([1, 2, 4][+k - 1]);
    else if (k === 'm') {
      if (!e.repeat) muteAll(!audio.muted);
    } else if (k === 'h' || k === '?') {
      showControls();
      ui.keys.clear();
    } else if (k === 'escape') {
      if (ui.panel && !ui.modal && !ui.cat && !ui.drag && !ui.follow && ui.tool.kind === 'inspect') openPanel(null);
      ui.drag = null;
      ui.cat = null;
      ui.follow = null;
      R.selRoute = null;
      setTool({ kind: 'inspect' });
      closeModal();
    } else if (k === 'b') {
      ui.cat = null;
      setTool({ kind: 'demolish' });
    } else if (k === 'enter' && ui.route && ui.route.stops.length >= 2) finishRoute();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault();
  });
  window.addEventListener('keyup', e => {
    ui.keys.delete(e.key.toLowerCase());
    if (e.key === ' ' && ui.spaceDown) {
      ui.spaceDown = false;
      e.preventDefault();
    }
  });
  // focus lost or the page hidden mid-touch (a call, the app switcher): the browser may never send the lift or cancel
  // for fingers that were down, so they are forgotten here, or the next tap would be read as part of an old pinch
  function forgetTouches() {
    touches.clear();
    gesture = null;
    pendingTouch = null;
  }
  window.addEventListener('blur', () => {
    ui.keys.clear();
    cancelDrag();
    forgetTouches();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      cancelDrag();
      forgetTouches();
    }
  });
  // a drag or camera drag that will not finish (the window lost focus, the browser cancelled the pointer, a second finger
  // came down): it builds nothing, and its preview and price leave the map and the status line at once
  function cancelDrag() {
    const had = ui.drag || ui.dragInfo || (R && R.preview && R.preview.length);
    ui.drag = null;
    ui.cam = null;
    if (!had) return;
    R.preview = [];
    ui.dragInfo = '';
    updateStatus();
  }
  function keyCamera(dt) {
    const K = ui.keys,
      c = R.cam,
      sp = c.dist * 0.9 * dt;
    let mx = 0,
      mz = 0;
    if (K.has('w') || K.has('arrowup')) mz += sp;
    if (K.has('s') || K.has('arrowdown')) mz -= sp;
    if (K.has('a') || K.has('arrowleft')) mx -= sp;
    if (K.has('d') || K.has('arrowright')) mx += sp;
    if (mx || mz) {
      const fx = -Math.sin(c.yaw),
        fz = -Math.cos(c.yaw);
      c.x = clamp(c.x + fx * mz - fz * mx, -10, N + 10);
      c.z = clamp(c.z + fz * mz + fx * mx, -10, N + 10);
      ui.follow = null;
      ui.focus = null;
    }
    if (K.has('q')) c.yaw += dt * 1.4;
    if (K.has('e')) c.yaw -= dt * 1.4;
    if (K.has('r')) c.pitch = clamp(c.pitch + dt, 0.25, 1.5);
    if (K.has('f')) c.pitch = clamp(c.pitch - dt, 0.25, 1.5);
  }

  // ---------------------------------------------------------------- route editor
  // expected monthly profit of the route being drawn, with what goes into it
  function routeEstimateHtml() {
    const st = ui.route && ui.route.stops;
    if (!st || st.length < 2) return '';
    const e = Sim.estimateRoute(s, st, ui.route.ship);
    if (!e) return '';
    if (!e.ok) return `<span class="down">${esc(e.msg)}</span>${channelHtml()}`;
    const late =
      e.demurrageLater >= 1 && e.demurrageLater !== e.demurrage
        ? ` Once the gentle start is over, demurrage on what is left behind would be ${money(e.demurrageLater)} a month.`
        : '';
    const why = `Income ${money(e.income)}${e.onboard ? ` (${money(e.onboard)} of it spent on board)` : ''}, running ${money(e.run)}, pilots ${money(e.pilots)}, terminal upkeep ${money(e.upkeep)}${e.demurrage ? `, demurrage ${money(e.demurrage)}` : ''}. A round trip takes about ${Math.round(e.roundDays)} days. It counts what your other routes leave behind, at today's output, before towns and industries grow.${late}`;
    const what = Object.keys(e.carried)
      .map(c => `${Math.round(e.carried[c])} ${CARGO[c].name.toLowerCase()}`)
      .join(', ');
    // more than one ship can carry, of a cargo that keeps: it would stand on the quay and cost demurrage
    const over = Object.entries(e.left).sort((a, b) => b[1] - a[1])[0];
    const rest =
      over && over[1] >= 30
        ? `<span class="cap">One ship would leave about ${Math.round(over[1])} ${CARGO[over[0]].name.toLowerCase()} a month on the quay${e.demurrageLater >= 1 ? `, and its owners would charge about ${money(e.demurrageLater)} a month${Sim.gentle(s) ? ' from the third year' : ''}: add ships, or set a lower storage limit` : ''}.</span>`
        : '';
    return `<button type="button" class="est ${e.profit >= 0 ? 'up' : 'down'}" title="${esc(why)}" data-why="${esc(why)}">About ${e.profit >= 0 ? '+' : ''}${money(e.profit)} a month</button><span class="cap" title="${esc(why)}">${what ? esc(what) + ' a month' : 'Nothing to carry between these stops'}</span>${rest}`;
  }
  // no channel for this ship: what it would take to dredge one. Worked out once for each choice of stops and ship, as the
  // toolbar is drawn far more often than the water changes.
  function channelFor() {
    const rt = ui.route,
      key = `${rt.stops.join()}|${rt.ship}|${s.tick}`;
    if (!ui.channel || ui.channel.key !== key || ui.channel.s !== s)
      ui.channel = { key, s, plan: Sim.channelPlan(s, rt.stops, rt.ship) };
    return ui.channel.plan;
  }
  function channelHtml() {
    const plan = channelFor(),
      S = SHIPS[ui.route.ship];
    if (!plan)
      return S.draft < 2
        ? ''
        : '<span class="cap">Dredging on your land would not open one. A lock, more land or other stops might.</span>';
    if (!plan.n) return '';
    const what = `${plan.n} tile${plan.n === 1 ? '' : 's'}`;
    if (plan.locked)
      return `<span class="cap">Deep dredging ${what} would open one for ${money(plan.cost)}, but it unlocks at ${Sim.DREDGE[plan.level].unlock.toLocaleString('en-US')} units delivered.</span>`;
    return `<button type="button" class="mini" id="rdig" ${plan.cost > s.money ? 'disabled' : ''}>Dredge ${what} for ${money(plan.cost)}</button><span class="cap">The cheapest channel for this ship${plan.cost > s.money ? ', more than you have' : ''}. It is marked on the map.</span>`;
  }
  function addStop(tile) {
    const term = termAtTile(tile.x, tile.y),
      S = SHIPS[ui.route.ship];
    if (!term) {
      toast('warn', 'Click a terminal (or an oil rig) to add it as a stop');
      return;
    }
    if (term.type === 'depot') {
      toast('warn', 'Shipyards are where ships set out from, not stops');
      return;
    }
    if (S.kind === 'pax' && term.type !== 'paxterm') {
      toast('warn', S.name + ' calls at passenger terminals only');
      return;
    }
    if (S.kind === 'cargo' && term.type !== 'cargoterm') {
      toast('warn', S.name + ' calls at cargo terminals only');
      return;
    }
    if (term.owner) {
      toast('warn', `${term.name} belongs to a rival line`);
      return;
    }
    if (!Sim.berthFits(s, term, S.draft)) {
      toast(
        'warn',
        `${term.name} is too shallow for ${Sim.aName(S)}, even at high tide.${term.deep || term.builtin ? '' : Sim.unlockedAt(s, Sim.DEEP_BERTH_UNLOCK) ? ` Click the terminal with no tool in hand to dredge a deep-water berth there (${money(Sim.DEEP_BERTH_COST)}).` : ` Deep-water berths unlock at ${Sim.DEEP_BERTH_UNLOCK.toLocaleString('en-US')} units delivered.`}`,
      );
      return;
    }
    const st = ui.route.stops;
    if (st.length >= 2 && term.id === st[0]) {
      finishRoute();
      return;
    }
    if (st[st.length - 1] === term.id) return;
    st.push(term.id);
    drawDraft();
    renderToolbar();
    updateHover(tile);
  }
  function drawDraft() {
    const st = ui.route ? ui.route.stops : [];
    R.draftLine = lineThrough(st, ui.route ? SHIPS[ui.route.ship].draft : 1, (a, b) =>
      toast('warn', `No channel from ${a.name} to ${b.name} for ${Sim.aName(SHIPS[ui.route.ship])}`),
    );
    markChannel();
  }
  // the course from stop to stop, as points to draw on the water; noWay is told of a leg with no channel
  function lineThrough(st, draft, noWay) {
    const pts = [];
    for (let k = 1; k < st.length; k++) {
      const a = Sim.termById(s, st[k - 1]),
        b = Sim.termById(s, st[k]);
      if (!a || !b) continue;
      const p = Sim.findPath(s, a.berth, b.berth, draft);
      if (p) for (const t of p) pts.push((t % N) + 0.5, 0.12, ((t / N) | 0) + 0.5);
      else if (noWay) noWay(a, b);
    }
    return pts;
  }
  // shows where the channel on offer would be dredged
  function markChannel() {
    const st = ui.route ? ui.route.stops : [];
    if (st.length < 2 || SHIPS[ui.route.ship].draft < 2) return;
    const e = Sim.estimateRoute(s, st, ui.route.ship);
    const plan = e && !e.ok ? channelFor() : null;
    if (!plan || !plan.n) return;
    R.draftLine = plan.path.flatMap(i => [(i % N) + 0.5, 0.12, ((i / N) | 0) + 0.5]);
  }
  function addPost(tile) {
    const G = Sim.GUARDS[ui.guard.type],
      term = termAtTile(tile.x, tile.y),
      i = tile.y * N + tile.x,
      gd = ui.guard;
    if (term) {
      if (term.owner) {
        toast('warn', `${term.name} belongs to a rival line`);
        return;
      }
      if (!Sim.berthFits(s, term, G.draft)) {
        toast('warn', `${term.name} is too shallow for ${Sim.aName(G)}, even at high tide`);
        return;
      }
      gd.area = null;
      gd.escort = null;
      if (gd.posts.includes(term.id)) gd.posts = gd.posts.filter(id => id !== term.id);
      else if (gd.posts.length >= 3) {
        toast('warn', 'A coast guard ship is posted between at most three ports');
        return;
      } else gd.posts.push(term.id);
    } else if (Sim.wetMax(s, i, G.draft)) {
      gd.posts = [];
      gd.escort = null;
      gd.area = i;
    } else {
      toast(
        'warn',
        s.depth[i] > 0.2 ? `Too shallow for ${Sim.aName(G)}` : 'Click one of your ports, or open water to patrol',
      );
      return;
    }
    renderToolbar();
    updateHover(tile);
  }
  function finishGuard() {
    const gd = ui.guard;
    if (!gd) return;
    const orders =
      gd.escort != null ? { escort: gd.escort } : gd.area != null ? { area: gd.area } : { posts: gd.posts };
    if (gd.reassign) {
      const r = Sim.setGuardOrders(s, gd.reassign, orders);
      if (!r.ok) {
        toast('warn', r.msg);
        return;
      }
      markDirty();
      toast('good', 'New orders given.');
      const id = gd.reassign;
      ui.cat = null;
      setTool({ kind: 'inspect' });
      select({ boat: id });
      return;
    }
    const r = act('buying a coast guard ship', () => Sim.buyGuard(s, gd.type, orders));
    if (!r.ok) return;
    toast('good', `${r.guard.name} bought (${money(r.cost)}). It sets out from the shipyard.`);
    ui.cat = null;
    setTool({ kind: 'inspect' });
    select({ boat: r.guard.id });
    refreshTop();
  }
  // a new route can start with a ship from another route of the same kind instead of a new one
  function spareRoutes() {
    const has = new Map();
    for (const sh of s.ships)
      if (sh.type === ui.route.ship && !sh.seized && !sh.charter && !sh.leaving)
        has.set(sh.route, (has.get(sh.route) || 0) + 1);
    return s.routes.filter(r => has.has(r.id)).map(r => ({ r, n: has.get(r.id) }));
  }
  const sparePick = () => spareRoutes().find(x => x.r.id === ui.route.from);
  function spareHtml() {
    const list = spareRoutes();
    if (!list.length) return '';
    return `<label class="ship">Ship <select id="rship"><option value="">Buy a new one, ${money(Sim.shipPrice(s, ui.route.ship))}</option>${list.map(({ r, n }) => `<option value="${esc(r.id)}" ${ui.route.from === r.id ? 'selected' : ''}>Move one from ${esc(r.name)} (${n})</option>`).join('')}</select></label>`;
  }
  function finishRoute() {
    const rt = ui.route;
    if (!rt || rt.stops.length < 2) return;
    const from = sparePick();
    let b;
    const r = act('opening a route', () => {
      const made = Sim.createRoute(s, rt.stops, rt.ship);
      if (made.ok && from) {
        const [pick] = Sim.shipsToMove(s, from.r.id, made.route.id, 1);
        b = pick
          ? Sim.moveShip(s, pick.sh.id, made.route.id)
          : { ok: false, msg: `no ship of ${from.r.name} can reach it` };
      } else if (made.ok) b = Sim.buyShip(s, made.route.id);
      return made;
    });
    if (!r.ok) return;
    if (!b.ok) toast('warn', 'Route opened, but no ship yet: ' + b.msg);
    else if (from)
      toast(
        'good',
        `Route ${r.route.name} opened with ${b.ship.name} from ${from.r.name}.${b.lost ? ` It lost ${units(b.lost)} aboard that this route does not buy; Undo puts them back.` : ''}`,
      );
    else toast('good', `Route ${r.route.name} opened with ${Sim.aName(SHIPS[rt.ship])} (${money(b.cost)}).`);
    rt.stops = [];
    R.draftLine = null;
    R.lineSig = '';
    ui.cat = null;
    setTool({ kind: 'inspect' });
    openPanel('routes');
    R.selRoute = r.route.id;
    syncLines();
    refreshTop();
  }

  // ---------------------------------------------------------------- speed and top bar
  function setPaused(p) {
    ui.paused = p;
    renderSpeed();
  }
  function setSpeed(v) {
    ui.speed = v;
    ui.paused = false;
    renderSpeed();
  }
  function renderSpeed() {
    document.querySelectorAll('#speed button').forEach(b => {
      const v = b.dataset.v;
      const on = v === 'p' ? ui.paused : !ui.paused && +v === ui.speed;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on);
    });
  }
  $('#speed').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.v === 'p') setPaused(!ui.paused);
    else setSpeed(+b.dataset.v);
  });
  function refreshTop() {
    const td = Sim.tide(s),
      rg = Sim.tideRange(s),
      rising = Sim.tide({ tick: s.tick + 1 }) > td,
      sn = Sim.springNeap(s);
    $('#date').textContent =
      Sim.dateStr(s) +
      ' · ' +
      Sim.seasonName(s) +
      (s.storm > 0 ? ' · storm' : '') +
      ' · ' +
      (td > rg * 0.85 ? 'high water' : td < rg * 0.15 ? 'low water' : rising ? 'tide rising' : 'tide falling') +
      (sn > 0.95 ? ' · spring tides' : sn < 0.7 ? ' · neap tides' : '');
    $('#coname').textContent = s.companyName + (s.sandbox ? ' · Sandbox' : '');
    if (s.sandbox) $('#cash').textContent = 'Unlimited';
    else putMoney($('#cash'), s.money);
    $('#cash').classList.toggle('neg', s.money < 0);
    const pf = $('#profit');
    if (s.last) {
      const net = s.last.net ?? s.last.profit; // a month closed by an older version has no net income
      putMoney(pf, net, net >= 0 ? '+' : '');
      pf.className = net >= 0 ? 'up' : 'down';
    } else pf.textContent = 'not yet';
    $('#value').textContent = s.sandbox ? 'Sandbox' : money(Sim.companyValue(s));
    $('#fleet').textContent =
      s.ships.length +
      (s.stats.queued ? ` (${s.stats.queued} waiting)` : '') +
      (s.rivalShips && s.rivalShips.length && Sim.marketShare(s) != null
        ? ` · ${Math.round(Sim.marketShare(s) * 100)}% share`
        : '');
    $('#fleet').title = $('#fleet').textContent;
    const m = Sim.MILESTONES[s.milestone],
      prev = s.milestone ? Sim.MILESTONES[s.milestone - 1].at : 0;
    $('#msl').textContent = m
      ? `${s.delivered.toLocaleString('en-US')} / ${m.at.toLocaleString('en-US')} delivered: ${m.title}`
      : `${s.delivered.toLocaleString('en-US')} delivered`;
    $('#msbar').style.width = m ? pct(clamp((s.delivered - prev) / (m.at - prev), 0, 1)) : '100%';
    // passengers and cargo carried so far, and last month's, always in view
    const pax = (s.cargoTotals && s.cargoTotals.pax) || 0,
      cargo = s.delivered - pax,
      lp = (s.last && s.last.amt && s.last.amt.pax) || 0,
      lm = (s.last && s.last.delivered) || 0;
    $('#paxn').textContent = compact(pax);
    $('#cargon').textContent = compact(cargo);
    $('#paxn').parentNode.title =
      `${pax.toLocaleString('en-US')} passengers carried in all, ${Math.round(lp).toLocaleString('en-US')} last month`;
    $('#cargon').parentNode.title =
      `${cargo.toLocaleString('en-US')} units of cargo delivered in all, ${Math.max(0, Math.round(lm - lp)).toLocaleString('en-US')} last month`;
  }
  // an amount in the top bar: in full where it fits, otherwise short ($58k, $1.23M), so that it never runs into the next one
  function putMoney(el, v, sign = '') {
    const full = sign + money(v),
      key = full + innerWidth;
    if (el.dataset.key === key && el.textContent) return;
    el.dataset.key = key;
    el.textContent = full;
    const a = Math.abs(v),
      short =
        a >= 999500 ? [2, 1, 0].map(d => (a / 1e6).toFixed(d) + 'M') : a >= 1e4 ? [Math.round(a / 1000) + 'k'] : [];
    while (short.length && el.scrollWidth > el.clientWidth)
      el.textContent = sign + (v < 0 ? '−$' : '$') + short.shift();
    el.title = full;
  }
  // a count that fits the top bar: 12,345 · 123k · 1.23M
  const compact = n =>
    n < 100000
      ? Math.round(n).toLocaleString('en-US')
      : n < 1e6
        ? Math.round(n / 1000) + 'k'
        : (n / 1e6).toFixed(n < 1e7 ? 2 : 1) + 'M';

  // ---------------------------------------------------------------- toasts
  const STAYS = new Set(['slotnote', 'storenote', 'recnote']); // notices with buttons, which stay until they are dealt with
  const NEWS_MOST = 30;
  function toast(t, msg, x, y) {
    if (t === 'good' || t === 'bad') sfx(t);
    else if (t === 'warn') sfx('err');
    const key = t + msg,
      box = $('#toasts'),
      prev = ui.toastMap.get(key);
    if (prev && prev.el.isConnected) {
      prev.n++;
      prev.el.querySelector('.n').textContent = '×' + prev.n;
      clearTimeout(prev.tm);
      prev.tm = setTimeout(() => dropToast(key), 6000);
      return;
    }
    const el = document.createElement('div');
    el.className = 'toast ' + t;
    el.innerHTML = '<span></span><span class="n"></span>';
    el.firstChild.textContent = msg;
    if (x != null) {
      el.classList.add('go');
      el.title = 'Click to look';
      el.innerHTML = '<button type="button"></button><span class="n"></span>';
      el.firstChild.textContent = msg;
      el.onclick = () => {
        lookAt(x, y);
        dropToast(key);
      };
      // someone reading it or tabbing to it has as long as they need
      const wait = () => clearTimeout(ui.toastMap.get(key)?.tm),
        go = () => {
          const v = ui.toastMap.get(key);
          if (v) v.tm = setTimeout(() => dropToast(key), 3000);
        };
      el.onmouseenter = wait;
      el.addEventListener('focusin', wait);
      el.onmouseleave = go;
      el.addEventListener('focusout', go);
    }
    box.prepend(el);
    ui.toastMap.set(key, { el, n: 1, tm: setTimeout(() => dropToast(key), t === 'bad' ? 9000 : 6000) });
    // at most four at once; the notices that wait for an answer are not among them and never pushed out
    for (let list = [...box.children].filter(e => !STAYS.has(e.id)); list.length > 4; list.pop()) {
      const old = list[list.length - 1],
        k = [...ui.toastMap].find(([, v]) => v.el === old);
      if (k) dropToast(k[0]);
      else old.remove();
    }
  }
  // every way a notification goes (timeout, click, pushed out by newer ones, a new company) forgets it too
  function dropToast(key) {
    const v = ui.toastMap.get(key);
    if (!v) return;
    clearTimeout(v.tm);
    v.el.remove();
    ui.toastMap.delete(key);
  }
  function clearToasts() {
    for (const k of [...ui.toastMap.keys()]) dropToast(k);
    for (const e of [...$('#toasts').children]) if (e.id !== 'storenote') e.remove();
  } // storage stays broken across companies
  function drainEvents() {
    for (const e of s.events) {
      if (e.t === 'month') {
        autosave();
        continue;
      }
      toast(e.t, e.msg, e.x, e.y);
      ui.news.unshift({ date: Sim.dateStr(s), msg: e.msg, x: e.x, y: e.y, t: e.t });
      if (ui.news.length > NEWS_MOST) ui.news.pop();
    }
    s.events.length = 0;
    if (s.gameOver && ui.modal !== 'over') showOver();
    else if (s.won && !s.won.seen && !ui.modal && !ui.unreadable) showWon();
    // a save that could not be opened is waiting for the player's decision: no other dialog or panel stands in for that
    if (ui.unreadable && ui.modal !== 'unreadable') {
      openPanel(null);
      showUnreadable();
    }
  }

  // ---------------------------------------------------------------- panels
  // ---------------------------------------------------------------- land: buying the regions around the home coast
  const IND_PLURAL = t =>
    ({
      factory: 'factories',
      fishery: 'fisheries',
      cannery: 'canneries',
      quarry: 'quarries',
      oilrig: 'oil rigs',
      cementworks: 'cement works',
      steelmill: 'steel mills',
    })[t] || IND[t].name.toLowerCase() + 's';
  function regionLine(r) {
    const inds = Object.entries(r.inds)
      .map(([t, n]) => n + ' ' + (n === 1 ? IND[t].name.toLowerCase() : IND_PLURAL(t)))
      .join(', ');
    return `${r.towns.length ? r.towns.length + (r.towns.length === 1 ? ' town' : ' towns') + ' (' + r.pop.toLocaleString('en-US') + ' people)' : 'no towns'}${inds ? '; ' + inds : ''}`;
  }
  function landPanel() {
    if (!s.regions)
      return `<h2>Land</h2><p>The whole sea is yours: this company started on an open map.</p><p class="cap">Pick Regions for the next new company (Company › New sea) to start on a home coast and buy land around it.</p>`;
    const cells = Sim.REGION_GRID.map(id => {
      const r = Sim.regionInfo(s, id),
        cls = r.owned ? 'own' : r.canBuy ? 'buy' : 'no',
        sel = ui.landSel === id ? ' sel' : '';
      // on the 5 × 5 grid a million-dollar price is shortened ($3.7M) so the cells fit a phone; the full figure shows below
      const short =
        Sim.REGION_GRID.length > 9 && r.price >= 1e6
          ? '$' + (r.price / 1e6).toFixed(r.price >= 1e7 ? 1 : 2).replace(/\.?0+$/, '') + 'M'
          : money(r.price);
      return `<button class="rg ${cls}${sel}" data-rg="${esc(id)}" aria-label="${esc(r.name)}, ${r.owned ? 'yours' : money(r.price)}"><b>${esc(r.name)}</b><small>${r.owned ? 'Yours' : short}</small></button>`;
    }).join('');
    const id = ui.landSel || Sim.REGION_GRID.find(k => Sim.regionInfo(s, k).canBuy) || 'c',
      r = Sim.regionInfo(s, id);
    return `<h2>Land</h2>
    <p>Your company owns ${s.regions.owned.length} of the ${Sim.REGION_GRID.length} regions. Building ports, shipyards, locks and dredging needs land you own; ships sail anywhere. Land is bought outward, each region touching one you own. The first region costs ${money(Sim.LAND_PRICE)}, each of the next ${Sim.LAND_NEAR} costs ${Math.round((Sim.LAND_STEP - 1) * 100)}% more than the one before, and past that, each costs ${Math.round((Sim.LAND_STEP_FAR - 1) * 100)}% more than the one before.</p>
    <div class="rgrid${Sim.REGION_GRID.length > 9 ? ' g5' : ''}" style="--gw:${Math.round(Math.sqrt(Sim.REGION_GRID.length))}">${cells}</div>
    <h3>${esc(r.name)}</h3>
    <p>${esc(regionLine(r))}.</p>
    ${r.towns.length ? `<p class="cap">${esc(r.towns.slice(0, 8).join(', '))}${r.towns.length > 8 ? ' and others' : ''}.</p>` : ''}
    ${r.owned ? '<p class="cap">You own this region.</p>' : `<p>${money(r.price)} ${r.canBuy ? '' : '· <span class="warnline">' + esc(r.why) + '</span>'}</p>`}
    <div class="row">${r.owned ? '' : `<button class="mini primary" id="buyrg" ${r.canBuy ? '' : 'disabled'}>Buy the ${esc(r.name)}</button>`}<button class="mini" id="lookrg">Look there</button></div>
    <p class="cap">Next region: ${money(Sim.landPrice(s))}. A port near a border can serve towns and industries just over it; the land beyond is greyed until you buy it.</p>`;
  }
  landPanel.wire = p => {
    p.querySelectorAll('[data-rg]').forEach(
      b =>
        (b.onclick = () => {
          ui.landSel = b.dataset.rg;
          renderPanel(true);
        }),
    );
    const id = ui.landSel || Sim.REGION_GRID.find(k => s.regions && Sim.regionInfo(s, k).canBuy) || 'c';
    const buy = p.querySelector('#buyrg');
    if (buy)
      buy.onclick = () => {
        const i = Sim.regionInfo(s, id);
        askFirst(
          `Buy the ${i.name}?`,
          `It costs ${money(i.price)} of your ${money(s.money)}. Land cannot be sold again.`,
          `Buy it for ${money(i.price)}`,
          () => {
            act(`buying the ${i.name}`, () => Sim.buyRegion(s, id));
          },
        );
      };
    const look = p.querySelector('#lookrg');
    if (look)
      look.onclick = () => {
        const r = Sim.regionRect(id);
        lookAt((r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, Math.max(R.cam.dist, 70));
      };
  };
  function regionNote(x, y) {
    if (!s.regions || Sim.owns(s, x, y)) return '';
    const r = Sim.regionInfo(s, Sim.regionAt(x, y));
    return `<p class="warnline">In the ${esc(r.name)}, which you do not own yet (${money(r.price)}).</p><div class="row"><button class="mini" data-goland="${esc(r.id)}">See it in the Land panel</button></div>`;
  }
  const PANELS = {
    routes: routesPanel,
    fleet: fleetPanel,
    finance: financePanel,
    board: boardPanel,
    goals: goalsPanel,
    chains: chainsPanel,
    land: landPanel,
    menu: menuPanel,
    sound: soundPanel,
    inspect: inspectPanel,
  };
  document
    .querySelectorAll('[data-panel]')
    .forEach(b => (b.onclick = () => openPanel(ui.panel === b.dataset.panel ? null : b.dataset.panel)));
  function openPanel(name) {
    ui.panel = name;
    document.body.classList.toggle('panel-open', !!name);
    document.querySelectorAll('[data-panel]').forEach(b => {
      b.classList.toggle('on', b.dataset.panel === name);
      b.setAttribute('aria-expanded', b.dataset.panel === name);
    });
    if (name !== 'routes') {
      R.selRoute = null;
      endEdit();
    }
    syncLines();
    const p = $('#panel');
    if (!name) {
      p.hidden = true;
      R.sel = null;
      unfoldTray();
      return;
    }
    // on a short screen (a phone held sideways) an open tool tray leaves a panel only a strip of room, so the tray
    // folds while the panel is open and comes back when it closes. The tool, and a route being drawn, stay as they are.
    if (ui.cat) {
      const css = getComputedStyle(document.documentElement),
        px = v => parseFloat(css.getPropertyValue(v)) || 0;
      if (innerHeight - px('--hdr') - px('--dockh') - 16 < 240) {
        ui.foldedCat = ui.cat;
        ui.cat = null;
        renderToolbar();
      }
    }
    p.hidden = false;
    const other = ui.panelFor !== name;
    renderPanel(true);
    if (other) p.scrollTop = 0; // another panel starts at its top, not as far down as the last one was
  }
  function unfoldTray() {
    const cat = ui.foldedCat && CATS.find(c => c.id === ui.foldedCat);
    ui.foldedCat = null;
    if (cat && !ui.cat && cat.tools.some(t => toolKey(t) === toolKey(ui.tool))) {
      ui.cat = cat.id;
      renderToolbar();
    }
  }
  // what identifies a control across a refresh: its id, else its data attributes, else its text and place
  function focusKey(el, root) {
    return {
      tag: el.tagName,
      id: el.id,
      data: JSON.stringify({ ...el.dataset }),
      text: el.textContent,
      n: [...root.querySelectorAll(el.tagName)].indexOf(el),
    };
  }
  function findFocus(root, k) {
    if (k.id) {
      const e = root.querySelector('#' + CSS.escape(k.id));
      if (e) return e;
    }
    const all = [...root.querySelectorAll(k.tag)];
    return (
      (k.data !== '{}' && all.find(e => JSON.stringify({ ...e.dataset }) === k.data)) ||
      all.find(e => e.textContent === k.text) ||
      all[k.n] ||
      null
    );
  }
  function renderPanel(force) {
    if (!ui.panel) return;
    const p = $('#panel');
    if (
      !force &&
      p.contains(document.activeElement) &&
      document.activeElement.tagName !== 'BUTTON' &&
      document.activeElement !== document.body
    )
      return;
    // the timed refresh leaves the panel alone while a button is held down, and when nothing in it has changed,
    // so a click never lands on a button that has just been replaced
    if (!force && ui.panelDown) return;
    const html = PANELS[ui.panel]();
    if (!force && html === ui.panelHtml && ui.panelFor === ui.panel) return;
    ui.panelHtml = html;
    ui.panelFor = ui.panel;
    const top = p.scrollTop,
      f = document.activeElement,
      had = p.contains(f) && f !== p ? focusKey(f, p) : null;
    p.innerHTML = '<button class="x" aria-label="Close panel">×</button>' + html;
    p.scrollTop = top;
    if (had) {
      const g = findFocus(p, had);
      if (g) g.focus({ preventScroll: true });
    }
    p.querySelector('.x').onclick = () => openPanel(null);
    const w = PANELS[ui.panel].wire;
    if (w) w(p);
  }
  // Where a producer's last month went, as shares of what it made: onto your ships, onto rival ones, and what is on your
  // quays now. Ships can take more than a month's output when there was some waiting from before.
  function outputOf(o) {
    const c = IND[o.type].makes,
      made = o.lastMade || 0;
    let quay = 0;
    const routes = new Set();
    for (const t of s.terms) {
      if (t.owner) continue;
      quay += (t.src && t.src[c] && t.src[c][o.id]) || 0;
      if (t.builtin ? t.ind === o.id : t.type === 'cargoterm' && Sim.catchment(s, t).inds.includes(o))
        for (const r of s.routes) if (r.stops.includes(t.id) && SHIPS[r.shipType].carries.includes(c)) routes.add(r);
    }
    return {
      made,
      yours: made ? (o.lastCarried || 0) / made : 0,
      rivals: made ? (o.lastTaken || 0) / made : 0,
      quay: Math.round(quay),
      served: routes.size > 0,
      tired: Sim.freePlay(s) && [...routes].some(r => Sim.neglected(s, r)),
      soFar: o.made ? (o.carried || 0) / o.made : 0,
    };
  }
  // what holds a producer's cargo back from your ships, in the order it is worth putting right
  function carryAdvice(o, f) {
    if (!f.served) return 'No route of yours loads it yet: build a cargo terminal by it and send ships there.';
    if (f.yours >= 0.6) return '';
    if (f.quay > f.made * 0.5) return 'More is waiting on your quay than your ships take: add a ship, or a bigger one.';
    if (f.rivals > 0.15 && f.tired)
      return 'Rival ships take more where a route has had nothing new for years: add or renew a ship.';
    if (f.rivals > 0.15)
      return 'Rival ships are loading it too: call there more often. A higher dock fee keeps new rivals away (Company).';
    return 'Your ships did not call often enough: add a ship.';
  }
  // how much of a producer's output your own ships loaded last month, against the 60% a carry request asks for
  const carryLine = r => {
    const o = s.inds.find(x => x.id === r.target);
    if (!o) return '';
    const f = outputOf(o),
      why = carryAdvice(o, f);
    return `<br>${bar(f.yours / 0.6, f.yours >= 0.6 ? 'good' : '')} Your ships took ${pct(f.yours)} last month${f.rivals >= 0.005 ? `, rivals ${pct(f.rivals)}` : ''}; ${pct(f.soFar)} so far this month.${why ? `<small>${why}</small>` : ''}`;
  };
  const bar = (v, cls) =>
    `<span class="meter ${cls || ''}"><i style="width:${Math.round(clamp(v, 0, 1) * 100)}%"></i></span>`;
  const draftTag = d => `<span class="tag d${d}">${DRAFT_NAME[d]}</span>`;
  function shipState(sh) {
    if (sh.seized) {
      const t = s.towns.find(x => x.id === sh.seized.town);
      return `Held by pirates from ${t ? t.name : 'the coast'}${sh.seized.ransom ? ', with its passengers' : ''}`;
    }
    if (sh.charter)
      return `On charter until ${Sim.dateStr({ month: sh.charter.until })}, at ${money(sh.charter.hire)} a month`;
    const r = Sim.routeById(s, sh.route),
      t = r ? Sim.termById(s, r.stops[sh.si]) : null,
      nm = t ? t.name : '?';
    if (sh.leaving) return 'Unloading before it leaves on charter (bound for ' + nm + ')';
    if (sh.state === 'aground') return 'Aground off ' + nm + ': waiting to be towed off';
    if (sh.state === 'dock')
      return sh.hold === 'full'
        ? 'Waiting for a full load at ' + nm
        : sh.hold === 'timetable'
          ? 'Holding to the timetable at ' + nm
          : 'Loading at ' + nm;
    if (sh.hold === 'tide') return 'At anchor, waiting for the tide (bound for ' + nm + ')';
    if (sh.hold === 'ice') return 'Frozen in until the thaw in April (bound for ' + nm + ')';
    if (sh.hold === 'lock') return 'Waiting at a lock (bound for ' + nm + ')';
    return sh.state === 'queue'
      ? 'Waiting for a berth at ' + nm
      : sh.state === 'lost'
        ? 'Cannot reach ' + nm
        : (SHIPS[sh.type].kind === 'cargo' && !sh.cargo.length ? 'In ballast (empty), sailing to ' : 'Sailing to ') +
          nm;
  }

  // a route with ships ten years old or more: what they cost extra to run, and a button to trade them in
  function renewRow(r) {
    const old = Sim.oldShips(s, r.id);
    if (!old.length) return '';
    const extra = old.reduce(
        (a, sh) =>
          a + Sim.shipRun(s, SHIPS[sh.type], Sim.routeById(s, sh.route)) * Sim.runMult(s) * (Sim.ageMult(s, sh) - 1),
        0,
      ),
      cost = old.reduce((a, sh) => a + Sim.renewCost(s, sh), 0);
    return `<div class="row"><button class="mini" data-renew="${esc(r.id)}">Renew ${old.length} old ship${old.length === 1 ? '' : 's'} ${money(cost)}</button><span class="cap">Ten years old or more${extra >= 1 ? `, costing ${money(extra)} a month extra to run` : ''}.</span></div>`;
  }
  // what one more ship would bring in, worked out again each month and whenever the route's ships change
  const worths = new Map();
  function worthOf(r) {
    const n = s.ships.filter(x => x.route === r.id).length,
      key = `${s.seed}|${s.month}|${s.ships.length}|${n}|${r.pace ?? 1}|${s.routes.length}|${r.stops.join()}`,
      had = worths.get(r.id);
    let w = had && had.key === key && had.s === s ? had.w : undefined;
    if (w === undefined) {
      w = Sim.nextShip(s, r);
      if (worths.size > 400) worths.clear();
      worths.set(r.id, { key, s, w });
    }
    return w;
  }
  function addWorth(r, waiting) {
    const w = worthOf(r);
    if (w == null) return '';
    const years = Sim.shipPrice(s, r.shipType) / Math.max(1, w * 12);
    return `<div class="cap">${w >= 1 ? `One more ship would add about <b class="up">${money(w)}</b> a month, its price back in ${years < 1.5 ? `${Math.max(1, Math.round(years * 12))} months` : years < 30 ? `${years.toFixed(years < 10 ? 1 : 0)} years` : 'over 30 years'}.` : `One more ship would lose about <b class="down">${money(Math.abs(w))}</b> a month${waiting > SHIPS[r.shipType].cap * 2 ? ' once what is waiting now has gone' : ': there is not enough left to carry'}.`}</div>`;
  }
  function routesPanel() {
    if (!s.routes.length)
      return `<h2>Routes</h2><p class="cap">No routes yet. Build two terminals and a shipyard on the same water, then open Routes in the dock, pick a ship and click the terminals in order.</p>`;
    return (
      `<h2>Routes</h2><p class="cap">Profit is income minus ship running costs. Click Show to see a route on the map.</p>` +
      s.routes
        .map(r => {
          const ships = s.ships.filter(x => x.route === r.id),
            S = SHIPS[r.shipType];
          const stops = r.stops
            .map(id => {
              const t = Sim.termById(s, id);
              return t ? esc(t.name) : '?';
            })
            .join(' → ');
          const waiting = r.stops.reduce((a, id) => {
            const t = Sim.termById(s, id);
            return a + (t ? S.carries.reduce((p, c) => p + (t.waiting[c] || 0), 0) : 0);
          }, 0);
          const lp = r.lastIncome - r.lastCost,
            more = addWorth(r, waiting);
          return `<div class="rt" style="--rc:${esc(r.color)}"><b>${esc(r.name)}</b> <span class="tag">${S.name}</span>${draftTag(S.draft)}
      <div class="stops">${stops} · ${Math.round(r.len)} tiles round trip</div>
      <div>${ships.length} ship${ships.length === 1 ? '' : 's'}${ships.some(x => x.charter) ? ` (${ships.filter(x => x.charter).length} on charter)` : ''} · last month <b class="${lp >= 0 ? 'up' : 'down'}">${money(lp)}</b> · this year's pace ${money(r.yearProfit)} · ${Math.round(waiting).toLocaleString('en-US')} waiting</div>
      ${r.pilot === false ? '<div class="cap">No pilots: a 3% chance of running aground at each call</div>' : ''}${r.timetable ? '<div class="cap">Timetabled</div>' : ''}${Sim.freePlay(s) && ships.length && Sim.neglected(s, r) ? '<div class="cap warnline">Nothing new here for years: rivals go for it first and take up to three fifths of its cargo. A new or renewed ship, or a berth, puts that right.</div>' : ''}
      <div class="row"><button class="mini primary" data-add="${esc(r.id)}">Add ship ${money(Sim.shipPrice(s, r.shipType))}</button><button class="mini" data-sell="${esc(r.id)}" ${ships.length ? '' : 'disabled'}>Sell one</button><button class="mini${ui.orders === r.id ? ' on' : ''}" data-ord="${esc(r.id)}" aria-expanded="${ui.orders === r.id}">Orders</button><button class="mini${editing(r, 'stops') ? ' on' : ''}" data-stops="${esc(r.id)}" aria-expanded="${editing(r, 'stops')}">Change stops</button><button class="mini${editing(r, 'ships') ? ' on' : ''}" data-ships="${esc(r.id)}" aria-expanded="${editing(r, 'ships')}" ${ships.length ? '' : 'disabled'}>Move ships</button><button class="mini" data-show="${esc(r.id)}">Show</button><button class="mini danger" data-del="${esc(r.id)}">Close route</button></div>${editing(r, 'stops') ? stopsBox(r) : editing(r, 'ships') ? shipsBox(r, ships) : ''}${more}${renewRow(r)}</div>`;
        })
        .join('') +
      (ui.orders && Sim.routeById(s, ui.orders) ? ordersBox(Sim.routeById(s, ui.orders)) : '')
    );
  }
  // ---- changing a route: the order of its stops, one more or one fewer, and its ships sent to another route
  const editing = (r, mode) => !!ui.edit && ui.edit.id === r.id && ui.edit.mode === mode;
  function startEdit(id, mode) {
    const r = Sim.routeById(s, id);
    ui.edit =
      !r || editing(r, mode)
        ? null
        : mode === 'stops'
          ? { id, mode, list: r.stops.map((t, k) => ({ id: t, was: k })) }
          : { id, mode, n: 1, to: null };
    showEdit();
  }
  // the panel and the line on the map, after any change to what is being edited
  function showEdit() {
    const E = ui.edit;
    if (ui.tool.kind !== 'route') {
      R.draftLine = null;
      if (E && E.mode === 'stops')
        R.draftLine = lineThrough(
          [...E.list.map(e => e.id), E.list[0] && E.list[0].id],
          SHIPS[Sim.routeById(s, E.id).shipType].draft,
        );
    }
    renderPanel(true);
  }
  function endEdit() {
    if (!ui.edit) return;
    ui.edit = null;
    if (ui.tool.kind !== 'route') R.draftLine = null;
  }
  // the terminals a route's ships could call at
  const stopChoices = r =>
    s.terms.filter(
      t =>
        !t.owner &&
        t.type === (SHIPS[r.shipType].kind === 'pax' ? 'paxterm' : 'cargoterm') &&
        Sim.berthFits(s, t, SHIPS[r.shipType].draft),
    );
  function addToEdit(id) {
    const L = ui.edit.list;
    if (L.length && L[L.length - 1].id === id) {
      toast('warn', 'That is the last stop already');
      return;
    }
    L.push({ id, was: null });
    showEdit();
  }
  const editPlans = { key: '', html: '' };
  // what the change comes to: the round trip and the estimate, against what they are now
  function editResult(r, list, n) {
    const key = [
      s.seed,
      s.month,
      r.id,
      n,
      s.routes.length,
      r.stops.join(),
      list.map(e => e.id + ':' + e.was).join(),
    ].join('|');
    if (editPlans.key === key && editPlans.s === s) return editPlans;
    const plan = Sim.planStops(s, r.id, list),
      same = list.length === r.stops.length && list.every((e, k) => e.was === k);
    let html;
    if (plan.err) html = `<p class="warnline">${esc(plan.err)}.</p>`;
    else {
      const now = Sim.estimateRoute(s, r.stops, r.shipType, n, r),
        next = Sim.estimateRoute(s, plan.stops, r.shipType, n, r),
        fig = e => `<b class="${e.profit >= 0 ? 'up' : 'down'}">${money(e.profit)}</b>`,
        fleet = n > 1 ? ` with its ${n} ships` : ' with one ship';
      html = `<p>Round trip ${Math.round(plan.len)} tiles${same ? '' : `, now ${Math.round(r.len)}`}.${next && next.ok ? ` About ${fig(next)} a month${fleet}${same || !now || !now.ok ? '' : `, against ${fig(now)} as it is`}.` : ''}</p>`;
    }
    return Object.assign(editPlans, { key, s, html, ok: !plan.err && !same });
  }
  function stopsBox(r) {
    const L = ui.edit.list,
      n = Math.max(1, s.ships.filter(x => x.route === r.id && !x.charter).length),
      res = editResult(r, L, n),
      nameOf = id => esc((Sim.termById(s, id) || { name: '?' }).name);
    return `<div class="edit" id="editbox"><b>Stops, in the order ships call</b><ol>${L.map(
      (e, k) =>
        `<li><div><span>${nameOf(e.id)}${e.was == null ? ' <small>new</small>' : ''}</span><button class="mini" data-up="${k}" ${k ? '' : 'disabled'} aria-label="Move ${nameOf(e.id)} up" title="Earlier">↑</button><button class="mini" data-down="${k}" ${k < L.length - 1 ? '' : 'disabled'} aria-label="Move ${nameOf(e.id)} down" title="Later">↓</button><button class="mini" data-drop="${k}" ${L.length > 2 ? '' : 'disabled'} aria-label="Take ${nameOf(e.id)} off the route" title="Take it off the route">×</button></div></li>`,
    ).join('')}</ol>
      <label class="field">Add a stop <select id="addstop"><option value="">Choose one, or click it on the map</option>${stopChoices(
        r,
      )
        .map(t => `<option value="${esc(t.id)}">${esc(t.name)}</option>`)
        .join('')}</select></label>
      ${res.html}
      <div class="row"><button class="mini primary" id="editok" ${res.ok ? '' : 'disabled'}>Use these stops</button><button class="mini" id="editno">Cancel</button></div>
      <p class="cap">Then ships go back to the first stop. Each stop keeps its orders, and ships already sailing carry on to the stop they were bound for.</p></div>`;
  }
  // the routes a ship of this kind could sail instead
  const otherRoutes = r => s.routes.filter(x => x.id !== r.id && x.shipType === r.shipType);
  const NO_OTHER = r =>
    `No other route is for ${Sim.manyOf(SHIPS[r.shipType]).toLowerCase()}. To start one with a ship you have, choose Routes in the dock, pick this ship and the stops, and under Ship choose this route instead of buying.`;
  function shipsBox(r, ships) {
    const to = otherRoutes(r),
      E = ui.edit;
    if (!to.length) return `<div class="edit" id="editbox"><p class="cap">${esc(NO_OTHER(r))}</p></div>`;
    if (!to.some(x => x.id === E.to)) E.to = to[0].id;
    E.n = clamp(E.n, 1, ships.length);
    const there = Sim.routeById(s, E.to),
      w = worthOf(there);
    return `<div class="edit" id="editbox"><div class="row"><label>Move <input type="number" class="days" id="moven" min="1" max="${ships.length}" value="${E.n}"> of ${ships.length}</label><label>to <select id="moveto">${to.map(x => `<option value="${esc(x.id)}" ${x.id === E.to ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label><button class="mini primary" id="movego">Move</button></div>
      <p class="cap">${w == null ? '' : `One more ship there would ${w >= 1 ? `add about ${money(w)}` : `lose about ${money(Math.abs(w))}`} a month. `}Ships with least to lose go first. To move a particular ship, click it.</p></div>`;
  }
  // 38 passengers, 120 t of ore
  const amount = (c, n) =>
    `${Math.round(n)} ${c === 'pax' ? '' : CARGO[c].unit + ' of '}${CARGO[c].name.toLowerCase()}`;
  const units = n => `${n.toLocaleString('en-US')} unit${n === 1 ? '' : 's'}`;
  // sends ships to another route, asking first when that would throw away cargo the other route cannot sell
  function moveShips(list, toId, asked) {
    const to = Sim.routeById(s, toId),
      lost = list.reduce((a, x) => a + x.lost, 0),
      n = list.length,
      who = n === 1 ? list[0].sh.name : `${n} ships`;
    const go = () => {
      const r = act(`moving ${who}`, () => {
        let last = { ok: false, msg: 'No ship can move there now' };
        for (const { sh } of list) {
          const m = Sim.moveShip(s, sh.id, toId);
          if (m.ok || !last.ok) last = m;
        }
        return last;
      });
      if (r.ok)
        toast(
          'info',
          `${who} moved to ${to.name}.${asked > n ? ` ${asked - n} could not go: held, chartered, aground or with no channel there.` : ''}`,
        );
      endEdit();
      if (ui.panel) renderPanel(true);
    };
    if (!lost) go();
    else
      askFirst(
        `Move ${who}?`,
        `No stop on ${to.name} buys the ${units(lost)} aboard, so ${lost === 1 ? 'it' : 'they'} would be lost. Wait until ${n === 1 ? 'it has' : 'they have'} unloaded to be paid for ${lost === 1 ? 'it' : 'them'}.`,
        'Move and lose the cargo',
        go,
      );
  }
  // orders for one route: per stop, wait for a full load and which cargo to load and unload; for the route, timetable and pilots
  function ordersBox(r) {
    const S = SHIPS[r.shipType],
      opt = (sel, cur) =>
        `<option value="all" ${cur == null ? 'selected' : ''}>Everything</option><option value="none" ${cur && !cur.length ? 'selected' : ''}>Nothing</option>` +
        (S.carries.length > 1
          ? S.carries
              .map(
                c =>
                  `<option value="${c}" ${cur && cur.length === 1 && cur[0] === c ? 'selected' : ''}>Only ${CARGO[c].name.toLowerCase()}</option>`,
              )
              .join('')
          : '');
    const gap = Sim.timetableGap(s, r);
    return `<h3 id="orders">Orders: ${esc(r.name)}</h3>
    <label class="field">Pace <select data-pace>${Sim.PACES.map((p, k) => `<option value="${k}" ${k === (r.pace ?? 1) ? 'selected' : ''}>${p.name}${p.speed === 1 ? '' : `: ${Math.round(Math.abs(p.speed - 1) * 100)}% ${p.speed < 1 ? 'slower' : 'faster'}, ${Math.round(Math.abs(p.burn - 1) * 100)}% ${p.burn < 1 ? 'less' : 'more'} fuel`}, ${money(Math.round(Sim.shipRun(s, S, { pace: k }) * Sim.runMult(s)))}/mo a ship</option>`).join('')}</select></label>
    <p class="cap">Drive ships fast when cargo is left waiting, slow when more ships call than the cargo needs, most of all while fuel is dear: slow ships burn little more than half the fuel for the same distance. ${fuelText()}.</p>
    <label class="chk"><input type="checkbox" data-opt="timetable" ${r.timetable ? 'checked' : ''}><span>Keep to a timetable: space ships evenly from the first stop${gap ? ` (about every ${(gap / Sim.TPD).toFixed(1)} days)` : ''}</span></label>
    <label class="chk"><input type="checkbox" data-opt="pilot" ${r.pilot !== false ? 'checked' : ''}><span>Take on a pilot at each call: ${money(Sim.PILOT_FEE[S.draft])} and a slower approach, instead of a ${Math.round(Sim.GROUND_RISK * 100)}% chance of running aground (${Sim.GROUND_DAYS} days lost, repairs ${Math.round(Sim.GROUND_REPAIR * 100)}% of the ship's price)</span></label>
    ${r.stops
      .map((id, k) => {
        const t = Sim.termById(s, id),
          o = Sim.orderOf(r, k);
        return `<div class="stop"><b>${k + 1}. ${t ? esc(t.name) : '?'}</b>
        <label class="chk"><input type="checkbox" data-full="${esc(k)}" ${o.full ? 'checked' : ''} ${o.load && !o.load.length ? 'disabled title="This stop loads nothing"' : ''}><span>Wait for a full load, up to <input type="number" class="days" data-wait="${esc(k)}" min="1" max="60" value="${esc(o.maxWait)}"> days</span></label>
        <div class="row"><label>Load <select data-load="${esc(k)}">${opt('load', o.load)}</select></label><label>Unload <select data-unload="${esc(k)}">${opt('unload', o.unload)}</select></label></div></div>`;
      })
      .join('')}
    <p class="cap">A full-load wait keeps a berth busy. Timetables need two or more ships and settle after one round trip.</p>`;
  }
  function wireEdit(p) {
    p.querySelectorAll('[data-stops]').forEach(b => (b.onclick = () => startEdit(+b.dataset.stops, 'stops')));
    p.querySelectorAll('[data-ships]').forEach(b => (b.onclick = () => startEdit(+b.dataset.ships, 'ships')));
    const E = ui.edit,
      r = E && Sim.routeById(s, E.id),
      q = id => p.querySelector(id);
    if (!r || !q('#editbox')) return;
    if (E.mode === 'stops') {
      // the focus goes with the stop, so pressing the same button again moves it on
      const shift = (k, by) => {
        const [e] = E.list.splice(k, 1);
        E.list.splice(k + by, 0, e);
        showEdit();
        const same = q(`[data-${by < 0 ? 'up' : 'down'}="${k + by}"]`),
          other = q(`[data-${by < 0 ? 'down' : 'up'}="${k + by}"]`);
        (same && !same.disabled ? same : other).focus({ preventScroll: true });
      };
      p.querySelectorAll('[data-up]').forEach(b => (b.onclick = () => shift(+b.dataset.up, -1)));
      p.querySelectorAll('[data-down]').forEach(b => (b.onclick = () => shift(+b.dataset.down, 1)));
      p.querySelectorAll('[data-drop]').forEach(
        b =>
          (b.onclick = () => {
            E.list.splice(+b.dataset.drop, 1);
            showEdit();
          }),
      );
      q('#addstop').onchange = e => e.target.value && addToEdit(+e.target.value);
      q('#editno').onclick = () => {
        endEdit();
        renderPanel(true);
      };
      q('#editok').onclick = () => {
        const list = E.list,
          plan = Sim.planStops(s, r.id, list),
          go = () => {
            const d = act(`changing the stops of ${r.name}`, () => Sim.setStops(s, r.id, list));
            if (!d.ok) return;
            toast(
              'good',
              `${d.route.name} now calls at ${d.route.stops.map(id => Sim.termById(s, id).name).join(', ')}.`,
            );
            endEdit();
            renderPanel(true);
          };
        if (plan.lost)
          askFirst(
            `Change the stops of ${r.name}?`,
            `Its ships carry ${units(plan.lost)} that only a stop you are taking off buys. ${plan.lost === 1 ? 'It' : 'They'} would be lost.`,
            'Change them and lose the cargo',
            go,
          );
        else go();
      };
    } else if (q('#movego')) {
      q('#moven').oninput = e => (E.n = Math.round(+e.target.value) || 1);
      q('#moveto').onchange = e => {
        E.to = +e.target.value;
        renderPanel(true);
      };
      q('#movego').onclick = () => {
        const n = clamp(Math.round(+q('#moven').value) || 1, 1, 999),
          list = Sim.shipsToMove(s, r.id, E.to, n);
        if (list.length) moveShips(list, E.to, n);
        else
          report({
            ok: false,
            msg: Sim.moveCheck(
              s,
              s.ships.find(x => x.route === r.id),
              Sim.routeById(s, E.to),
            ),
          });
      };
    }
  }
  routesPanel.wire = p => {
    wireEdit(p);
    p.querySelectorAll('[data-ord]').forEach(
      b =>
        (b.onclick = () => {
          ui.orders = ui.orders === +b.dataset.ord ? null : +b.dataset.ord;
          endEdit();
          renderPanel(true);
          const o = p.querySelector('#orders');
          if (o) o.scrollIntoView({ block: 'nearest' });
        }),
    );
    const r = ui.orders && Sim.routeById(s, ui.orders);
    if (r) {
      const val = v => (v === 'all' ? null : v === 'none' ? [] : [v]);
      p.querySelectorAll('[data-opt]').forEach(
        c => (c.onchange = () => report(Sim.setRouteOption(s, r.id, c.dataset.opt, c.checked))),
      );
      p.querySelectorAll('[data-pace]').forEach(
        c => (c.onchange = () => report(Sim.setRouteOption(s, r.id, 'pace', +c.value))),
      );
      p.querySelectorAll('[data-full]').forEach(
        c => (c.onchange = () => report(Sim.setOrder(s, r.id, +c.dataset.full, { full: c.checked }))),
      );
      p.querySelectorAll('[data-wait]').forEach(
        c => (c.onchange = () => report(Sim.setOrder(s, r.id, +c.dataset.wait, { maxWait: +c.value }))),
      );
      p.querySelectorAll('[data-load]').forEach(
        c => (c.onchange = () => report(Sim.setOrder(s, r.id, +c.dataset.load, { load: val(c.value) }))),
      );
      p.querySelectorAll('[data-unload]').forEach(
        c => (c.onchange = () => report(Sim.setOrder(s, r.id, +c.dataset.unload, { unload: val(c.value) }))),
      );
    }
    p.querySelectorAll('[data-add]').forEach(
      b => (b.onclick = () => act('buying a ship', () => Sim.buyShip(s, +b.dataset.add), 'Ship bought')),
    );
    // Sell takes the route's newest ship that is there to sell; if pirates or charterers have every one, say so
    p.querySelectorAll('[data-sell]').forEach(
      b =>
        (b.onclick = () => {
          const on = s.ships.filter(x => x.route === +b.dataset.sell),
            sh = on.filter(x => !x.seized && !x.charter && !x.leaving).pop() || on.pop();
          if (sh) askSell(sh.id);
        }),
    );
    p.querySelectorAll('[data-show]').forEach(
      b =>
        (b.onclick = () => {
          const r = Sim.routeById(s, +b.dataset.show);
          R.selRoute = r.id;
          syncLines();
          const t = Sim.termById(s, r.stops[0]);
          if (t) lookAt(t.x, t.y);
        }),
    );
    p.querySelectorAll('[data-del]').forEach(
      b =>
        (b.onclick = () => {
          const r = Sim.routeById(s, +b.dataset.del),
            on = s.ships.filter(x => x.route === r.id),
            held = on.some(x => x.seized || x.charter);
          const go = () => {
            act(
              'closing ' + r.name,
              () => Sim.deleteRoute(s, r.id),
              'Route closed' + (on.length ? ' and its ships sold' : ''),
            );
            R.lineSig = '';
          };
          if (!on.length || held) {
            go();
            return;
          } // nothing to lose, or refused with the reason
          const back = on.reduce((a, x) => a + Sim.shipValue(s, x), 0),
            n = on.length;
          askFirst(
            `Close ${r.name}?`,
            `Its ${n === 1 ? 'ship is' : n + ' ships are'} sold for ${money(back)}, less than ${n === 1 ? 'it' : 'they'} cost.`,
            n === 1 ? 'Close it and sell the ship' : `Close it and sell ${n} ships`,
            go,
          );
        }),
    );
    p.querySelectorAll('[data-renew]').forEach(
      b =>
        (b.onclick = () => {
          let r;
          act('renewing ships', () => {
            r = Sim.renewShips(s, +b.dataset.renew);
            return r.ok ? { ...r, msg: '' } : r;
          });
          if (r.ok)
            toast(
              'info',
              `${r.renewed} ship${r.renewed === 1 ? '' : 's'} renewed${r.left ? `, ${r.left} left for want of money` : ''}.`,
            );
        }),
    );
  };
  function fleetPanel() {
    const gs = (s.guards || []).filter(g => !g.owner);
    if (!s.ships.length && !gs.length) return '<h2>Fleet</h2><p class="cap">No ships yet.</p>';
    // a large fleet shows its first FLEET_PAGE ships (the list is rebuilt as ships move), and all of them on request
    const many = s.ships.length > FLEET_PAGE,
      shown = many && !ui.fleetAll ? s.ships.slice(0, FLEET_PAGE) : s.ships;
    return (
      `<h2>Fleet <small>${s.ships.length} ships${gs.length ? ` · ${gs.length} coast guard` : ''}</small></h2><table class="ships"><thead><tr><th>Ship</th><th class="num load">Load</th><th class="num">Last month</th><th class="num">Sell</th></tr></thead><tbody>` +
      shown
        .map(sh => {
          const S = SHIPS[sh.type],
            load = Sim.cargoOnBoard(sh) / S.cap,
            lp = sh.lastIncome - sh.lastCost;
          return `<tr><td><a href="#" data-ship="${esc(sh.id)}">${esc(sh.name)}</a><div class="cap">${esc(shipState(sh))}<span class="narrow"> · ${pct(load)} full</span></div></td><td class="num load">${pct(load)}</td><td class="num ${lp >= 0 ? 'up' : 'down'}">${money(lp)}</td>
        <td class="num">${sh.seized ? `<button class="mini primary" data-ransom="${esc(sh.id)}">Pay ${money(sh.seized.price)}</button>` : sh.charter ? `<button class="mini" data-recall="${esc(sh.id)}">Recall ${money(Sim.recallFee(sh))}</button>` : `<button class="mini" data-sellship="${esc(sh.id)}">Sell ${money(Sim.shipValue(s, sh))}</button>`}</td></tr>`;
        })
        .join('') +
      '</tbody></table>' +
      charterNote() +
      (many
        ? `<div class="row"><button class="mini" id="fleetall">${ui.fleetAll ? 'Show the first ' + FLEET_PAGE : 'Show all ' + s.ships.length + ' ships'}</button></div>`
        : '') +
      (gs.length
        ? `<h3>Coast guard</h3><table><tbody>${gs.map(g => `<tr><td><a href="#" data-boat="${esc(g.id)}">${esc(g.name)}</a><div class="cap">${g.mode === 'post' ? 'Posted between ' + g.posts.length + ' port' + (g.posts.length === 1 ? '' : 's') : g.mode === 'escort' ? 'Escorting ' + esc((Sim.routeById(s, g.escort) || { name: 'a route' }).name) : 'On patrol'} · ${Sim.GUARDS[g.type].breaker ? (Sim.iceSeason(s) ? 'breaking ice' : 'waiting for the ice') : (g.sunk || 0) + ' sunk'}</div></td><td class="num down">${money(-(g.lastCost || 0))}</td><td class="num"><button class="mini" data-sellguard="${esc(g.id)}">Sell ${money(Sim.guardValue(s, g))}</button></td></tr>`).join('')}</tbody></table>`
        : '')
    );
  }
  // the market for hiring ships out, in a line under the fleet
  function charterNote() {
    const m = Sim.charterMarket(s),
      out = Sim.hiredOut(s),
      room = Sim.charterRoom(s),
      off = Math.round(Math.abs(m - 1) * 100);
    return `<p class="cap"><b>Charters.</b> Charterers pay ${off < 3 ? 'the usual rate' : `${off}% ${m > 1 ? 'more' : 'less'} than usual`} this month. ${room ? `They would take ${room} of your ships and have ${out || 'none'}: open a ship to hire it out.` : `They deal with companies of ${Sim.CHARTER.share} ships or more.`}</p>`;
  }
  // hiring one ship out: the offers for it today, why there are none, or the charter it is on
  function charterBox(sh) {
    if (sh.seized) return '';
    if (sh.charter)
      return `<h3>Charter</h3><p>Hired out at ${money(sh.charter.hire)} a month until ${Sim.dateStr({ month: sh.charter.until })}. You pay the crew, ${money(Math.round(Sim.crewCost(s, sh)))} a month; the charterer pays for fuel and pilots.</p>
      <div class="row"><button class="mini" id="recall">Call back early for ${money(Sim.recallFee(sh))}</button></div>`;
    if (sh.leaving)
      return `<h3>Charter</h3><p>It leaves for ${sh.leaving.months} months at ${money(sh.leaving.hire)} a month once it is empty.</p><div class="row"><button class="mini" id="stay">Keep it instead</button></div>`;
    const why = Sim.charterCheck(s, sh),
      crew = Math.round(Sim.crewCost(s, sh));
    if (why) return `<h3>Charter</h3><p class="cap">${esc(why)}.</p>`;
    return `<h3>Charter</h3><p class="cap">Hire it out and it leaves the map: you keep paying the crew (${money(crew)} a month) and the charterer pays for the rest. What you would keep each month:</p>
      <div class="row">${Sim.CHARTER_TERMS.map(T => {
        const q = Sim.charterQuote(s, sh, T.months);
        return `<button class="mini" data-hire="${T.months}" title="Hire of ${money(q.hire)} a month, less the crew">${T.months} months: ${money(q.net)}</button>`;
      }).join('')}</div>`;
  }
  fleetPanel.wire = p => {
    const fa = p.querySelector('#fleetall');
    if (fa)
      fa.onclick = () => {
        ui.fleetAll = !ui.fleetAll;
        renderPanel(true);
      };
    p.querySelectorAll('[data-ship]').forEach(
      a =>
        (a.onclick = e => {
          e.preventDefault();
          select({ ship: +a.dataset.ship });
        }),
    );
    p.querySelectorAll('[data-sellship]').forEach(b => (b.onclick = () => askSell(+b.dataset.sellship)));
    p.querySelectorAll('[data-recall]').forEach(b => (b.onclick = () => askRecall(+b.dataset.recall)));
    p.querySelectorAll('[data-ransom]').forEach(
      b => (b.onclick = () => report(Sim.payRansom(s, +b.dataset.ransom), null)),
    );
    p.querySelectorAll('[data-boat]').forEach(
      a =>
        (a.onclick = e => {
          e.preventDefault();
          select({ boat: +a.dataset.boat });
        }),
    );
    p.querySelectorAll('[data-sellguard]').forEach(b => (b.onclick = () => askSellGuard(+b.dataset.sellguard)));
  };
  // how a fare level changes what comes to the quay, for the list of levels
  function drawText(f) {
    const part = (v, what) => `${v > 1 ? '+' : '−'}${Math.round(Math.abs(v - 1) * 100)}% ${what}`;
    return f.pax === 1 && f.cargo === 1 ? 'the usual crowd' : `${part(f.pax, 'passengers')}, ${part(f.cargo, 'cargo')}`;
  }
  const fuelText = () => {
    const p = Math.round(Sim.fuelPrice(s) * 100);
    return p === 100
      ? 'Fuel is at its usual price'
      : `Fuel is ${Math.abs(p - 100)}% ${p > 100 ? 'over' : 'under'} its usual price`;
  };
  // The company's statements: income for a month or a year, then what it owns and owes, where the cash went, and the
  // measures of a full year. Laid out as an accountant would, each line in plain words.
  const line = (name, v, cls = '') =>
    `<tr><td>${name}</td><td class="num ${cls || (v > 0 ? 'up' : v < 0 ? 'down' : '')}">${money(v)}</td></tr>`;
  const some = (name, v, cls) => (v && Math.abs(v) >= 0.5 ? line(name, v, cls) : ''); // left out when there is nothing to say
  const total = (name, v) =>
    `<tr class="sum"><td><b>${name}</b></td><td class="num ${v >= 0 ? 'up' : 'down'}"><b>${money(v)}</b></td></tr>`;
  const head = name => `<tr><th colspan="2" scope="colgroup">${name}</th></tr>`;
  function accounts() {
    const b = s.books,
      year = Sim.START_YEAR + Math.floor(s.month / 12);
    if (!s.last) return '<h3>Income</h3><p class="cap">The first month is still running.</p>';
    const spans = [
      ['month', 'Last month', s.last],
      ['year', `${year} so far`, b.year.total == null ? null : b.year],
      ['before', b.before ? String(Sim.START_YEAR + b.before.y) : '', b.before],
    ].filter(x => x[2]);
    const at = spans.find(x => x[0] === ui.span) || spans[0],
      L = at[2],
      closed = L.net != null; // a month closed by a version before the books has only its cash side
    const sold = (L.disposal || 0) + (L.scrapped || 0); // the rest of it is buildings written off
    const operating = closed ? L.operating : L.total - (L.costs - L.interest);
    const income = `<table class="books"><tbody>${head('Revenue')}${
      Sim.CARGO_KEYS.filter(k => L.income[k])
        .map(k => line(CARGO[k].name, L.income[k]))
        .join('') || '<tr><td colspan="2" class="cap">No deliveries</td></tr>'
    }${some('Spent on board by passengers', L.onboard)}${some('Ships out on charter', L.charter)}${some('Dock fees from rival lines', L.fees)}${some('Coast guard fees from rival lines', L.guardFees)}
      ${head('Costs')}${line('Ship running costs', -L.run)}${line('Terminal upkeep', -L.upkeep)}${some('Pilots', -L.pilots)}${some('Demurrage on cargo left waiting', -L.demurrage)}${some('Repairs after groundings', -L.repairs)}${some('Coast guard running costs', -L.guards)}${some('Coast guard fees to rival lines', -L.guardPaid)}${some('Ransoms paid to pirates', -L.ransoms)}${some('Depreciation', -L.depreciation)}${some(sold > 0 ? 'Gain on ships sold' : 'Loss on ships sold', sold)}${some('Buildings demolished or lost', -L.scrapped)}
      ${total('Income from operations', operating)}${some('Interest', -L.interest)}${some('Grants and rewards', L.grants)}${closed ? some('Income tax', -L.tax) + total('Net income', L.net) : ''}</tbody></table>${
        L.stolen
          ? `<p class="cap">Pirates took cargo worth ${money(L.stolen)}. It was never delivered, so it was never income.</p>`
          : ''
      }`;
    const pick = `<div class="row" role="group" aria-label="Period">${spans
      .map(
        x =>
          `<button class="mini${x === at ? ' on' : ''}" data-span="${x[0]}" aria-pressed="${x === at}">${x[1]}</button>`,
      )
      .join('')}</div>`;
    const ran = L.total - L.costs + (L.grants || 0),
      put = (L.sales || 0) + (L.refunds || 0) - (L.purchases || 0) - (L.building || 0),
      raised = (L.borrowed || 0) - (L.dividend || 0) - (L.buyback || 0),
      paid = L.taxPaid || 0;
    const cash = `<table class="books"><tbody>${head('Running the company')}${line('Received, less costs and interest', ran)}${some('Income tax paid', -paid)}
      ${head('Investing in it')}${some('Ships bought', -L.purchases)}${some('Ships sold', L.sales)}${some('Terminals, channels and defences', -((L.building || 0) - (L.land || 0)))}${some('Land', -L.land)}${some('Refunds for buildings demolished or lost to the sea', L.refunds)}${put || L.purchases || L.building ? '' : '<tr><td colspan="2" class="cap">Nothing bought or sold</td></tr>'}
      ${raised || L.dividend || L.buyback ? head('Financing it') : ''}${some(L.borrowed > 0 ? 'Borrowed from the bank' : 'Repaid to the bank', L.borrowed)}${some('Dividend taken by the shareholders', -L.dividend)}${some('Shares bought back', -L.buyback)}
      ${total('Change in cash', ran - paid + put + raised)}</tbody></table>`;
    const x = b.sheet,
      sheet = `<table class="books"><tbody>${head('What it owns')}${some('Cash', x.cash, 'plain')}${some('Ships, less depreciation', x.ships, 'plain')}${some('Terminals, channels and defences, less depreciation', x.works, 'plain')}${some('Land', x.land, 'plain')}${total('Total assets', x.assets)}
      ${head('What it owes')}${some('Bank loan', x.loan, 'plain') || line('Bank loan', 0, 'plain')}${some('Cash below zero', x.overdraft, 'plain')}${some('Income tax', x.tax, 'plain')}
      ${head('What belongs to the shareholders')}${line('Paid in by them', x.capital, 'plain')}${line(x.retained < 0 ? 'Losses so far' : 'Profits kept in the company', x.retained, 'plain')}${total('Debts and shareholders’ equity', x.owed + x.capital + x.retained)}</tbody></table>
      <p class="cap">Ships stand here at what they cost, less wear: ${Math.round((1 - Sim.BOOKS.residual) * 100)}% of the price over ${Sim.BOOKS.life / 12} years. Company value counts them at what they would sell for today, which is less. Cargo on your quays belongs to its owners.</p>`;
    const q = Sim.ratios(s);
    const share = v => (v == null ? 'none' : `${Math.round(v * 1000) / 10}%`),
      times = v => (v == null ? 'none' : `${v.toFixed(v < 10 ? 2 : 0)} times`),
      row = (name, v, why) => `<tr><td>${name}<div class="cap">${why}</div></td><td class="num">${v}</td></tr>`;
    const measures = q
      ? `<table class="books"><tbody>${row('Profit margin', share(q.margin), 'Net income from each dollar of revenue. Higher is better.')}${row('Asset turnover', times(q.turnover), 'Revenue from each dollar of assets. Idle cash and idle ships lower it.')}${row('Return on assets', share(q.returned), 'The two above multiplied. Borrowing pays only while this is above the 6% the bank charges.')}${row('Debt to total assets', share(q.debt), 'The part of the company that is owed to others. Lower is safer.')}${row('Times interest earned', q.cover == null ? 'no interest' : times(q.cover), 'How many times over last year’s income covered its interest.')}</tbody></table>`
      : '<p class="cap">These are worked out from a full calendar year. The first ends in December.</p>';
    const fold = (id, name, body) =>
      `<details class="fold" data-book="${id}"${ui.bookOpen && ui.bookOpen[id] ? ' open' : ''}><summary>${name}</summary>${body}</details>`;
    return `<h3>Income</h3>${pick}${income}
    ${closed ? fold('cash', `Where the cash went: ${at[1].toLowerCase()}`, cash) : ''}
    ${fold('sheet', `What it owns and owes, end of ${Sim.dateStr({ month: Math.max(0, s.month - 1) })}`, sheet)}
    ${fold('measures', q ? `How ${q.year} measures up` : 'How a year measures up', measures)}`;
  }
  function financePanel() {
    const M = s.month0;
    const hist = s.history.slice(-36);
    let spark = '';
    if (hist.length > 1) {
      const vals = hist.map(h => h.money),
        lo = Math.min(0, ...vals),
        hi = Math.max(...vals, 1);
      const pts = vals
        .map((v, k) => `${((k / (vals.length - 1)) * 300).toFixed(1)},${(58 - ((v - lo) / (hi - lo)) * 54).toFixed(1)}`)
        .join(' ');
      spark = `<svg class="spark" role="img" aria-label="Cash over the last ${hist.length} months, from ${esc(money(vals[0]))} to ${esc(money(vals[vals.length - 1]))}" viewBox="0 0 300 60" preserveAspectRatio="none"><polyline points="${pts}" fill="none" stroke="#1c5d7a" stroke-width="2" vector-effect="non-scaling-stroke"/></svg><p class="cap">Cash over the last ${hist.length} months</p>`;
    }
    const rows = ledger =>
      ledger
        ? Sim.CARGO_KEYS.filter(k => ledger.income[k])
            .map(k => `<tr><td>${CARGO[k].name}</td><td class="num">${money(ledger.income[k])}</td></tr>`)
            .join('')
        : '';
    return `<h2>Finance</h2>
    <p class="big">${money(s.money)} <small>cash · company value ${money(Sim.companyValue(s))}</small></p>
    ${spark}
    <h3>Bank loan</h3>
    <p>${money(s.loan)} of ${money(Sim.creditLimit(s))} borrowed${Sim.creditLimit(s) > Sim.LOAN_MAX ? ', two fifths of what your ships, buildings and land stand at in your books' : ''} · interest ${(6 * Sim.intensity(s)).toFixed(1)}% a year (${money(Sim.interestDue(s))} a month${s.money < 0 ? ', charged on cash below zero too' : ''}). It is a line of credit: borrow up to the limit and pay it back whenever you like.</p>
    ${Sim.taxOwed(s) >= 1 ? `<p>Income tax owed: ${money(Sim.taxOwed(s))}${s.books.taxDue >= 1 ? `, of which ${money(s.books.taxDue)} is due at the end of March` : ', for this year so far'}</p>` : ''}
    ${Sim.intensity(s) < 1 ? `<p class="cap"><b>${Sim.gentle(s) ? 'Gentle start' : 'Gentle start fading'}.</b> ${Sim.gentle(s) ? `Until ${Sim.MONTHS[Sim.GENTLE_MONTHS % 12]} ${Sim.START_YEAR + Math.floor(Sim.GENTLE_MONTHS / 12)}: starter ships cost 40% less, running costs are 30% lower, loans are interest-free and the bank won't foreclose.` : `Discounts are ${Math.round((1 - Sim.intensity(s)) * 100)}% of their start-up size and fade out by ${Sim.MONTHS[(Sim.GENTLE_MONTHS + Sim.RAMP_MONTHS) % 12]} ${Sim.START_YEAR + Math.floor((Sim.GENTLE_MONTHS + Sim.RAMP_MONTHS) / 12)}.`}</p>` : ''}
    <div class="row"><button class="mini primary" id="borrow" ${s.loan >= Sim.creditLimit(s) ? 'disabled' : ''}>Borrow ${money(Sim.loanStep(s))}</button><button class="mini" id="repay" ${s.loan <= 0 ? 'disabled' : ''}>Repay ${money(Sim.loanStep(s))}</button></div>
    ${accounts()}
    <h3>This month so far</h3><table><tbody>${rows(M) || '<tr><td colspan="2" class="cap">No deliveries yet</td></tr>'}</tbody></table>
    <p class="cap">${fuelText()}. It is ${Math.round(Math.min(...Object.values(SHIPS).map(Sim.fuelShare)) * 100)}% to ${Math.round(Math.max(...Object.values(SHIPS).map(Sim.fuelShare)) * 100)}% of what a ship costs to run, most for the fastest. Routes › Orders sets how hard a route's ships are driven.</p>
    <h3>Rival lines</h3>
    ${(() => {
      const P = Sim.pressure(s),
        nx = Sim.PRESSURE[(s.pressure || 0) + 1],
        size = Sim.companySize(s);
      return `<p class="cap">Competition: <b>${esc(P.name)}</b>, level ${(s.pressure || 0) + 1} of ${Sim.PRESSURE.length}. Up to ${P.rivals} rival lines with ${P.services} services each, looking for new ones every ${P.every} months.${nx ? ` The next level, ${esc(nx.name.toLowerCase())}, comes at ${nx.units.toLocaleString('en-US')} units delivered (now ${size.units.toLocaleString('en-US')}), ${nx.pax.toLocaleString('en-US')} passengers carried (now ${Math.round(size.pax).toLocaleString('en-US')}) or ${money(nx.value)} company value (now ${money(size.value)}), whichever is first.` : ' This is the highest level.'}</p>`;
    })()}
    ${
      (s.rivals || []).filter(r => r.routes.length).length
        ? `<table><thead><tr><th>Line</th><th>Services</th><th class="num">Moved last month</th></tr></thead><tbody>${s.rivals
            .filter(r => r.routes.length)
            .map(
              r =>
                `<tr><td><span class="k" style="background:${esc(r.color)}"></span>${esc(r.name)}</td><td>${r.routes.map(x => esc(x.name)).join(', ')}</td><td class="num">${(r.lastDelivered || 0).toLocaleString('en-US')}</td></tr>`,
            )
            .join('')}</tbody></table>
      <p class="cap">Your share of cargo moved last month: <b>${Sim.marketShare(s) == null ? 'none moved yet' : Math.round(Sim.marketShare(s) * 100) + '%'}</b>. Where your ships load a cargo, rivals get up to three tenths of it between them, and up to three fifths on routes you have let go. They take up to half of the passengers waiting at each call, and use your berths.</p>`
        : `<p class="cap">${Sim.gentle(s) ? 'No rivals during the gentle start. After it, other lines may start services between your terminals.' : 'No rival lines call at your terminals right now.'}</p>`
    }
    <label class="field">Your fares <select id="fare">${Sim.FARES.map((f, k) => `<option value="${k}" ${k === (s.fareNext ?? s.fareLevel ?? 1) ? 'selected' : ''}>${f.name}: ${f.pay === 1 ? 'standard pay' : (f.pay > 1 ? '+' : '−') + Math.round(Math.abs(f.pay - 1) * 100) + '% pay'}, ${drawText(f)}</option>`).join('')}</select></label>
    <p class="cap">Where your terminals share a producer with a rival's, the cargo splits by how often each line calls and what it charges: low fares win more of it. Fares also decide how much comes to the quay at all. High fares pay when your ships sail full and leave people behind; low fares pay when they sail half empty.${s.fareNext != null ? ` <b>${Sim.FARES[s.fareNext].name} fares start next month.</b>` : ' A change starts with the next month.'}</p>
    <label class="field">Dock fee for rival ships <select id="fee">${Sim.DOCK_FEES.map((f, k) => `<option value="${k}" ${k === (s.dockFee == null ? 1 : s.dockFee) ? 'selected' : ''}>${f.name}: $${f.call} a call + ${Math.round(f.share * 100)}% of takings</option>`).join('')}</select></label>
    <p class="cap">A high fee earns more per call, but puts most new rivals off and makes existing services lose money sooner. A service pays the fee it started under for as long as it runs, so a change here is for the ones that start after it.</p>
    <p class="cap">Pay depends on distance and speed: cargo earns its rate per tile between terminals, and loses 2% a day once it is slower than that cargo's grace period. Passengers and fish do not wait for ever: each day ${Sim.SPOIL.pax * 100}% of the passengers and ${Sim.SPOIL.fish * 100}% of the fish left on a quay are gone. Other cargo keeps, but once it has waited over ${Sim.FREE_DAYS} days on average its owners charge ${Math.round(Sim.DEMURRAGE * 100)} cents a unit a month${Sim.demurrageEase(s) < 1 ? (Sim.gentle(s) ? ', from the third year on' : `, ${Math.round(Sim.demurrageEase(s) * 100)}% of that for now`) : ''}: this is demurrage. Income tax is ${Math.round(Sim.TAX * 100)}% of a year's income after interest and depreciation, paid the next March; a loss is set against later years. Passengers on cruise ships and night ferries also spend money on board, more the longer the trip.</p>`;
  }
  financePanel.wire = p => {
    p.querySelectorAll('[data-span]').forEach(
      b =>
        (b.onclick = () => {
          ui.span = b.dataset.span;
          renderPanel(true);
        }),
    );
    p.querySelectorAll('[data-book]').forEach(
      d => (d.ontoggle = () => ((ui.bookOpen = ui.bookOpen || {})[d.dataset.book] = d.open)),
    );
    p.querySelector('#fare').onchange = e => report(Sim.setFareLevel(s, +e.target.value), 'Fares set');
    p.querySelector('#fee').onchange = e => report(Sim.setDockFee(s, +e.target.value), 'Dock fee set');
    p.querySelector('#borrow').onclick = () => report(Sim.borrow(s, Sim.loanStep(s)), 'Borrowed');
    p.querySelector('#repay').onclick = () => report(Sim.repay(s, Sim.loanStep(s)), 'Repaid');
  };
  boardPanel.wire = p => {
    const news = p.querySelector('[data-fold=news]');
    if (news) news.ontoggle = () => (ui.newsOpen = news.open);
    p.querySelectorAll('[data-look]').forEach(
      b => (b.onclick = () => lookAt(...b.dataset.look.split(',').map(Number))),
    );
    p.querySelectorAll('[data-goto]').forEach(
      a =>
        (a.onclick = () => {
          const [x, y] = a.dataset.goto.split(',').map(Number);
          lookAt(x + 0.5, y + 0.5);
          setOverlay('coast');
          select({ x, y });
        }),
    );
    p.querySelectorAll('[data-town]').forEach(
      a =>
        (a.onclick = e => {
          e.preventDefault();
          const t = s.towns.find(x => x.id === +a.dataset.town);
          if (t) {
            lookAt(t.x + 0.5, t.y + 0.5);
            select({ x: t.x, y: t.y });
          }
        }),
    );
    const b = p.querySelector('#showguide');
    if (b)
      b.onclick = () => {
        Sim.setGuide(s, true);
        ui.guideKey = null;
        renderPanel(true);
      };
  };
  // what the sea is doing to the company's coast: shore it will take next January, and dredged channels silting up
  function coastBox() {
    if (!Sim.coastalOn(s, 'erosion') && !Sim.coastalOn(s, 'silt')) return '';
    const mine = (s.erode || [])
      .map(e => ({ e, t: s.terms.find(t => !t.builtin && !t.owner && t.x === e.i % N && t.y === ((e.i / N) | 0)) }))
      .filter(q => q.t);
    const owned = (s.erode || []).filter(e => Sim.owns(s, e.i % N, (e.i / N) | 0)).length;
    let silting = 0;
    for (let i = 0; i < N * N; i++) if (s.dredged[i] && s.depth[i] > 0.2) silting++;
    const rows = [];
    if (Sim.coastalOn(s, 'erosion')) {
      if (s.month < Sim.ERODE_FROM)
        rows.push(
          `<p class="cap">From ${Sim.dateStr({ month: Sim.ERODE_FROM })} the sea starts wearing the coast away: each January it marks stretches of exposed shore and takes them a year later, unless a seawall guards them.</p>`,
        );
      else
        rows.push(
          `<p>${owned} stretch${owned === 1 ? '' : 'es'} of your shore will be lost to the sea in ${Sim.dateStr({ month: Math.floor(s.month / 12) * 12 + 12 })}.${owned ? ' See them with the Coastal change overlay.' : ''}</p>`,
        );
      for (const { t } of mine)
        rows.push(
          `<div class="req"><b>${esc(t.name)} stands on that shore</b><small>A seawall on the next tile along the shore saves it · <button class="mini" data-goto="${t.x},${t.y}">Show</button></small></div>`,
        );
    }
    if (Sim.coastalOn(s, 'silt') && silting)
      rows.push(
        `<p class="cap">${silting} tile${silting === 1 ? '' : 's'} of dredged water ${silting === 1 ? 'is' : 'are'} silting back up. Dredging silted water again costs half.</p>`,
      );
    return `<h3>The coast</h3>${rows.join('')}`;
  }
  function boardPanel() {
    return `<h2>Harbour board</h2>
    ${scenarioBox()}${guideBox()}
    <h3>Open requests</h3>
    ${
      s.requests.length
        ? s.requests
            .map(r => {
              const left = r.deadline - s.month;
              const town = Sim.requestTown(s, r),
                tm = town && town.misses ? ` · ${esc(town.name)} has ${esc(town.misses)} to put right` : '';
              return `<div class="req"><b>${esc(r.text)}</b>${r.key === 'deliver' ? `<br>${bar(r.got / r.n, 'good')} ${Math.round(r.got)} / ${esc(r.n)}` : r.key === 'carry' ? carryLine(r) : r.key === 'growTown' ? growLine(r) : ''}<small>${r.reward ? `Reward ${money(r.reward)}` : 'No cash, but the town remembers it'} · ${left} month${left === 1 ? '' : 's'} left${tm}</small></div>`;
            })
            .join('')
        : '<p class="cap">No requests right now. The board posts new ones each month.</p>'
    }
    ${patienceBox()}
    ${coastBox()}
    <p class="cap">Milestones and challenges are under Goals in the top bar.</p>
    ${newsBox()}
    ${s.requestLog.length ? `<h3>Recent decisions</h3><ul class="log">${s.requestLog.map(l => `<li class="${l.ok ? 'ok' : 'bad'}">${l.ok ? 'Met' : 'Missed'}: ${esc(l.text)} <span class="cap">${esc(l.date)}</span></li>`).join('')}</ul>` : ''}`;
  }
  // notifications last seconds, so the board keeps what the last ones said since the company was opened
  function newsBox() {
    if (!ui.news.length) return '';
    return `<details class="fold" data-fold="news"${ui.newsOpen ? ' open' : ''}><summary>News: the last ${ui.news.length === 1 ? 'message' : ui.news.length + ' messages'}</summary><ul class="plain">${ui.news
      .map(
        n =>
          `<li>${esc(n.msg)} <span class="cap">${esc(n.date)}</span>${n.x != null ? ` <button class="mini" data-look="${n.x},${n.y}">Show</button>` : ''}</li>`,
      )
      .join('')}</ul></details>`;
  }
  // a request to grow a town says how many live there now and what makes a town grow
  function growLine(r) {
    const t = s.towns.find(x => x.id === r.target);
    if (!t) return '';
    return `<small>${t.pop.toLocaleString('en-US')} people now. Passengers, goods, food and fuel brought to its terminals all help it grow; so do cement and lumber.</small>`;
  }
  function patienceBox() {
    if (s.scenario) return '';
    const ts = s.towns.filter(t => t.misses).sort((a, b) => b.misses - a.misses);
    if (!ts.length) return '';
    return `<h3>Towns losing patience</h3><p class="cap">Each missed request counts against its town (or the town nearest its industry). From the third year, at ${Sim.PIRATE_AT} a town turns to piracy, its people stay off your ships and it pays half for cargo; meeting one wins its people back, and each brings the count down until, at zero, its pirates give up. Three years without another miss brings it down by one too. A town none of your ships serves can take to piracy by itself; carrying its people ends that.</p>
    <ul class="plain">${ts.map(t => `<li><a href="#" data-town="${esc(t.id)}">${esc(t.name)}</a>: ${esc(t.misses)} to put right ${bar(Math.min(1, t.misses / Sim.PIRATE_AT), t.pirates ? 'bad' : '')}${t.shut ? ' <b class="down">stays off your ships</b>' : ''}${t.pirates ? `${t.shut ? ' ·' : ''} <b class="down">pirates: ${s.pirates.filter(p => p.town === t.id).length} boat${s.pirates.filter(p => p.town === t.id).length === 1 ? '' : 's'}</b>` : ''}</li>`).join('')}</ul>`;
  }
  function scenarioBox() {
    const st = Sim.scenarioStatus(s);
    if (!st) return '';
    return `<div class="req"><b>Scenario: ${esc(st.name)}</b><small>${esc(st.brief)}</small><p>${esc(st.goal)}: ${pct(st.progress)} ${bar(st.progress, 'good')}</p>
    <small>${st.done ? 'Won. Keep sailing if you like.' : st.failed ? 'Lost: the deadline passed.' : `${st.monthsLeft} month${st.monthsLeft === 1 ? '' : 's'} left`}</small></div>`;
  }
  function guideBox() {
    const g = s.guide;
    if (!g || g.off) return '';
    const next = Sim.guideNext(s);
    if (!next) return ''; // every step done: the list moves to Goals, folded away
    return `<h3>First steps ${g.done.length} of ${Sim.GUIDE.length}</h3>${g.hidden && next ? '<div class="row"><button class="mini" id="showguide">Show the First steps card</button></div>' : ''}<ol class="ms2">${Sim.GUIDE.map(st => `<li class="${g.done.includes(st.id) ? 'done' : ''}">${esc(Sim.stepText(s, st))}${next === st ? `<small class="block">${esc(st.hint(s))}</small>` : ''}</li>`).join('')}</ol>`;
  }
  // Goals: what the company has reached and what is left to aim for (milestones, challenges, the pace of play), and the
  // First steps, folded away, once they are all done
  function goalsPanel() {
    const m = Sim.MILESTONES[s.milestone],
      prev = s.milestone ? Sim.MILESTONES[s.milestone - 1].at : 0,
      g = s.guide;
    const pax = (s.cargoTotals && s.cargoTotals.pax) || 0;
    return `<h2>Goals</h2>
    <p>${s.delivered.toLocaleString('en-US')} units delivered: ${pax.toLocaleString('en-US')} passengers and ${(s.delivered - pax).toLocaleString('en-US')} units of cargo.</p>
    ${endingsBox()}
    <h3>Milestones</h3>
    ${m ? `<p>${esc(m.title)}: ${s.delivered.toLocaleString('en-US')} of ${m.at.toLocaleString('en-US')} units delivered ${bar((s.delivered - prev) / (m.at - prev))}</p>` : '<p>Every milestone reached.</p>'}
    <ol class="ms2">${Sim.MILESTONES.map((x, k) => `<li class="${k < s.milestone ? 'done' : ''}">${x.at.toLocaleString('en-US')} delivered · ${esc(x.title)}: ${esc(x.unlocks)} · grant ${money(x.grant)}</li>`).join('')}</ol>
    ${challengesBox()}
    ${s.msLog && s.msLog.length ? `<h3>Your pace</h3><table>${s.msLog.map(x => `<tr><td>${esc(x.title)} (${x.at.toLocaleString('en-US')})</td><td class="num">${x.playSec ? Math.round(x.playSec / 60) + ' min of play' : 'not recorded'}</td></tr>`).join('')}</table><p class="cap">Play time counts only while the game runs unpaused.</p>` : ''}
    ${g && !g.off && !Sim.guideNext(s) ? `<details class="fold"><summary>First steps: all ${Sim.GUIDE.length} done</summary><ol class="ms2">${Sim.GUIDE.map(st => `<li class="done">${esc(Sim.stepText(s, st))}</li>`).join('')}</ol></details>` : ''}`;
  }
  // How the game can end, and how near each ending is: the Shipping empire and retiring (free play), and the three ways to
  // lose the company, each shown only once it has started to build
  function endingsBox() {
    const E = Sim.endingStatus(s),
      rows = [];
    if (E.ending) {
      const what = {
        retired: `You retired in ${esc(Sim.dateStr({ month: E.ending.month }))} with a score of ${(E.ending.score || 0).toLocaleString('en-US')}.`,
        takeover: `${esc(E.ending.name || 'A rival line')} bought the company out in ${esc(Sim.dateStr({ month: E.ending.month }))}.`,
        revolt: `The shareholders voted you out in ${esc(Sim.dateStr({ month: E.ending.month }))}.`,
        bank: `The bank took the fleet in ${esc(Sim.dateStr({ month: E.ending.month }))}.`,
      }[E.ending.kind];
      rows.push(`<p><b>The company has ended.</b> ${what}</p>`);
    } else if (E.freePlay) {
      rows.push(
        E.won
          ? `<p><b>You built a shipping empire</b> in ${esc(Sim.dateStr({ month: E.won.month }))}. Sail on for the later milestones, or retire.</p>`
          : `<p><b>Win:</b> build a shipping empire, ${E.winAt.toLocaleString('en-US')} units delivered with no loan ${bar(s.delivered / E.winAt)}${s.delivered >= E.winAt && s.loan > 0 ? ' Pay off the loan to finish.' : ''}</p>`,
      );
      rows.push(`<p><b>Score now:</b> ${E.score.total.toLocaleString('en-US')} <button class="mini" id="retire"${E.retire ? ' disabled' : ''}>Retire</button></p>
      <p class="cap">${E.retire ? esc(E.retire) + '. Retiring ends the company and keeps its score.' : 'Retiring ends the company and keeps its score.'}</p>`);
    } else if (s.sandbox)
      rows.push('<p class="cap">The sandbox has no endings: the bank, rivals and shareholders leave you alone.</p>');
    if (!s.sandbox && !E.ending) {
      const risk = [];
      if (E.bank.months)
        risk.push(
          `In the red by more than the bank will lend for ${E.bank.months} of 3 months: then the bank takes the fleet.`,
        );
      if (E.takeover.run) {
        const T = E.takeover,
          can = !T.fend,
          show = !T.fended && T.run >= Sim.TAKEOVER.warn[0];
        risk.push(
          `Rival lines have carried 75% or more of the trade for ${T.run} of ${T.months} months running: then ${T.by ? esc(T.by) : 'a rival line worth more than you'} buys the company out. ${bar(T.run / T.months)}` +
            (show
              ? `<br><button class="mini" id="fendoff"${can ? '' : ' disabled'}>Buy back shares for ${money(T.fendCost)}</button> <span class="cap">${can ? 'Once a game: it ends the takeover and starts the count again.' : esc(T.fend) + '.'}</span>`
              : ''),
        );
      }
      if (E.revolt.years)
        risk.push(
          `${E.revolt.years} of ${E.revolt.of} losing years in a row: then the shareholders vote you out. ${bar(E.revolt.years / E.revolt.of)}`,
        );
      if (E.flat.years)
        risk.push(
          `${E.flat.years} of ${E.flat.of} years without growth: ${E.flat.years + 1 >= E.flat.dividend ? 'the shareholders take a fifth of the cash above $100,000 each year, and' : `from the ${E.flat.dividend}th the shareholders take a dividend, and`} at ${E.flat.of} they vote you out. Carry 3% more in a year than in the best of the nine before it, or put 3% of the company's value into ships, ports or land (which does not count while a third of the towns you serve have turned their backs on you). ${bar(E.flat.years / E.flat.of)}`,
        );
      rows.push(
        risk.length
          ? risk.map(r => `<p class="warnline">${r}</p>`).join('')
          : `<p class="cap">You lose the company if the bank forecloses (three months in the red by more than it will still lend you), if rival lines carry three quarters of the trade for two years (from ${Sim.START_YEAR + 4}), or if the shareholders vote you out: after five losing years in a row, or eight without growth (counted from ${Sim.START_YEAR + 3}).</p>`,
      );
    }
    const best = bestScores();
    if (best.length)
      rows.push(`<details class="fold"><summary>Best scores in this browser</summary>${bestTable(best)}</details>`);
    return `<h3>Endings</h3>${rows.join('')}`;
  }
  goalsPanel.wire = p => {
    const r = p.querySelector('#retire');
    if (r) r.onclick = confirmRetire;
    const f = p.querySelector('#fendoff');
    if (f) f.onclick = confirmFend;
  };
  // buying back the shares spends a lot of cash and can be done once, so it asks first
  function confirmFend() {
    const why = Sim.fendCheck(s);
    if (why) {
      toast('bad', why);
      return;
    }
    const cost = Sim.fendCost(s);
    const box = modal(
      `<h1>Buy back your shares?</h1><p class="lede">${esc(s.companyName)} pays ${money(cost)} in cash (a fifth of what it is worth, and never less than $50,000) to stop the takeover. The count of months starts again. You can do this only once.</p>
    <div class="mrow"><button id="fk" class="primary">Not now</button><button id="fy">Buy back for ${money(cost)}</button></div>`,
      'fend',
    );
    box.querySelector('#fk').onclick = () => closeModal();
    box.querySelector('#fy').onclick = () => {
      closeModal();
      report(Sim.fendOff(s));
    };
  }
  // best scores are kept in this browser only, ten at most
  function bestScores() {
    try {
      const v = JSON.parse(localStorage.getItem('wakeline-best') || '[]');
      return Array.isArray(v) ? v.filter(x => x && Number.isFinite(x.score)).slice(0, 10) : [];
    } catch (e) {
      return [];
    }
  }
  function keepScore(entry) {
    const list = bestScores()
      .concat(entry)
      .sort((a, b) => b.score - a.score)
      .slice(0, 10);
    try {
      localStorage.setItem('wakeline-best', JSON.stringify(list));
    } catch (e) {
      /* not kept: storage is off */
    }
    return list;
  }
  const bestTable = list =>
    `<table>${list.map((x, k) => `<tr><td>${k + 1}.</td><td>${esc(String(x.name || ''))}<div class="cap">${esc(String(x.coast || '').replace(/ coast$/i, ''))} coast, retired ${esc(String(x.date || ''))}</div></td><td class="num">${Math.round(x.score).toLocaleString('en-US')}</td></tr>`).join('')}</table>`;
  const scoreTable = sc =>
    `<table>${sc.parts.map(p => `<tr><td>${esc(p.label)}</td><td class="num">${p.pts.toLocaleString('en-US')}</td></tr>`).join('')}<tr><td><b>Score</b></td><td class="num"><b>${sc.total.toLocaleString('en-US')}</b></td></tr></table>`;
  function confirmRetire() {
    const why = Sim.retireCheck(s);
    if (why) {
      toast('bad', why);
      return;
    }
    const sc = Sim.scoreOf(s);
    const box = modal(
      `<h1>Retire?</h1><p class="lede">Retiring ends ${esc(s.companyName)} for good${s.edited ? '. It was opened from a save changed outside the game, so its score is not kept.' : " and keeps its score in this browser's best scores."}</p>${scoreTable(sc)}
    <div class="mrow"><button id="rk" class="primary">Keep sailing</button><button id="ry">Retire</button></div>`,
      'retire',
    );
    box.querySelector('#rk').onclick = () => closeModal();
    box.querySelector('#ry').onclick = () => {
      const r = Sim.retire(s);
      if (!r.ok) {
        toast('bad', r.msg);
        closeModal();
        return;
      }
      ui.retiredScore = r.score;
      s.events.length = 0;
      ui.modal = null;
      showOver();
    };
  }
  // the Shipping empire, once: the game goes on unless the player retires
  function showWon() {
    // dated by the month it was built in, as the news and Goals date it; the table is what retiring now would score,
    // which can differ from the score at the win by a month's change in the company's value
    s.won.seen = true;
    const sc = Sim.scoreOf(s),
      ahead = Sim.MILESTONES.filter(m => m.at > s.delivered).length,
      at = s.won.score;
    const box = modal(
      `<h1>You built a shipping empire</h1><p class="lede">${esc(s.companyName)} carried ${Sim.WIN_AT.toLocaleString('en-US')} units with no debts in ${esc(Sim.dateStr({ month: s.won.month }))}${at != null ? `, for a score of ${at.toLocaleString('en-US')}` : ''}. You can retire now, or sail on: the score keeps growing with the company${ahead ? `, and ${ahead} more milestone${ahead === 1 ? '' : 's'} lie${ahead === 1 ? 's' : ''} ahead` : ''}.</p><p class="cap">Retiring now scores:</p>${scoreTable(sc)}
    <div class="mrow"><button id="wk" class="primary">Sail on</button><button id="wr">Retire now</button></div>`,
      'won',
    );
    box.querySelector('#wk').onclick = () => closeModal();
    box.querySelector('#wr').onclick = () => {
      ui.modal = null;
      confirmRetire();
    };
  }
  function challengesBox() {
    const done = c => s.challenges && s.challenges[c.id];
    const list = cs =>
      `<ul class="log">${cs.map(c => `<li class="${done(c) ? 'ok' : ''}"><b>${esc(c.name)}</b>: ${esc(c.text)}${done(c) ? ` <span class="cap">${esc(s.challenges[c.id])}</span>` : ''}</li>`).join('')}</ul>`;
    const reg = Sim.CHALLENGES.filter(c => !c.hard),
      hard = Sim.CHALLENGES.filter(c => c.hard),
      n = cs => cs.filter(done).length;
    return `<h3>Challenges</h3><p class="cap">Optional goals, checked once a month. ${n(reg)} of ${reg.length} done.</p>${list(reg)}
    <h3>Hard challenges</h3><p class="cap">For a very large company or many years of play. ${n(hard)} of ${hard.length} done.</p>${list(hard)}`;
  }
  // the chain diagram: what each kind of industry made and shipped last month, and where cargo went
  function chainsPanel() {
    const sum = Sim.chainSummary(s),
      I = sum.inds,
      D = sum.delivered;
    const chip = (x, y, title, k, col) => {
      const st =
        k === 'towns'
          ? `${sum.towns.pop.toLocaleString('en-US')} people`
          : I[k]
            ? `×${I[k].n}${IND[k].base ? ` · ${I[k].made ? pct(I[k].moved / I[k].made) : '0%'} out` : ''}`
            : 'none yet';
      return `<g><rect x="${x}" y="${y}" width="68" height="36" rx="6" fill="var(--paper)" stroke="${col}" stroke-width="2"/><text x="${x + 34}" y="${y + 15}" text-anchor="middle" class="t1">${esc(title)}</text><text x="${x + 34}" y="${y + 29}" text-anchor="middle" class="t2">${esc(st)}</text></g>`;
    };
    const arrow = (x, y, c) => {
      const v = Math.round(D[c] || 0);
      return `<line x1="${x}" y1="${y + 18}" x2="${x + 16}" y2="${y + 18}" stroke="${CARGO[c].color}" stroke-width="${2 + Math.min(5, v / 200)}" stroke-opacity="${v ? 1 : 0.35}" marker-end="url(#ah)"/><text x="${x + 8}" y="${y + 8}" text-anchor="middle" class="t3">${v ? v.toLocaleString('en-US') : ''}</text>`;
    };
    const rows = [
      [
        ['Mines', 'mine'],
        'ore',
        ['Steel mills', 'steelmill'],
        'steel',
        ['Factories', 'factory'],
        'goods',
        ['Towns', 'towns'],
      ],
      [['Forests', 'forest'], 'timber', ['Factories', 'factory'], 'goods', ['Towns', 'towns']],
      [['Forests', 'forest'], 'timber', ['Sawmills', 'sawmill'], 'lumber', ['Towns', 'towns']],
      [['Quarries', 'quarry'], 'stone', ['Cement works', 'cementworks'], 'cement', ['Towns', 'towns']],
      [['Fisheries', 'fishery'], 'fish', ['Canneries', 'cannery'], 'food', ['Towns', 'towns']],
      [['Oil rigs', 'oilrig'], 'oil', ['Refineries', 'refinery'], 'fuel', ['Towns', 'towns']],
      [['Farms', 'farm'], 'food', ['Towns', 'towns']],
    ];
    const svg = `<svg class="chain" viewBox="0 0 356 ${rows.length * 50 + 4}" role="img" aria-label="Supply chain diagram"><defs><marker id="ah" viewBox="0 0 6 6" refX="5" refY="3" markerWidth="4" markerHeight="4" orient="auto"><path d="M0 0L6 3L0 6z" fill="#7d8b99"/></marker></defs>
    ${rows
      .map((row, ri) => {
        let x = 2,
          out = '';
        const y = ri * 50 + 2;
        for (const it of row) {
          if (typeof it === 'string') {
            out += arrow(x, y, it);
            x += 16;
          } else {
            out += chip(x, y, it[0], it[1], it[1] === 'towns' ? CARGO.pax.color : CARGO[IND[it[1]].makes].color);
            x += 68;
          }
          x += 4;
        }
        return out;
      })
      .join('')}</svg>`;
    return `<h2>Supply chains</h2><p class="cap">Last month's production and how much of it ships carried. Line thickness shows what you delivered.</p>${svg}
    <table><thead><tr><th>Delivered last month</th><th class="num">Units</th></tr></thead><tbody>${
      Sim.CARGO_KEYS.filter(c => D[c])
        .map(
          c =>
            `<tr><td><span class="k" style="background:${CARGO[c].color}"></span> ${CARGO[c].name}</td><td class="num">${Math.round(D[c]).toLocaleString('en-US')}</td></tr>`,
        )
        .join('') || '<tr><td colspan="2" class="cap">Nothing yet</td></tr>'
    }</tbody></table>
    <p class="cap">Steel mills turn ore into steel, which factories turn into more goods than ore alone. Sawmills make lumber and cement works make cement, which towns build with. Canneries turn fish into food. Towns take goods, food, fuel, cement and lumber. Choose the Supply chains overlay to see the links on the map.</p>`;
  }
  function inspectPanel() {
    const html = inspectBody(),
      sel = ui.sel,
      xy = sel && (sel.ship || sel.boat ? null : sel);
    if (!xy || xy.x == null) return html;
    const note = regionNote(xy.x, xy.y),
      cut = html.indexOf('</h2>');
    return note && cut >= 0 ? html.slice(0, cut + 5) + note + html.slice(cut + 5) : html + note;
  }
  function boatBody(id) {
    const g = (s.guards || []).find(x => x.id === id);
    if (g) {
      const G = Sim.GUARDS[g.type],
        rv = g.owner && s.rivals.find(r => r.id === g.owner);
      const orders =
        g.mode === 'post'
          ? `Posted between ${g.posts
              .map(p => {
                const t = Sim.termById(s, p);
                return t ? esc(t.name) : '?';
              })
              .join(', ')}`
          : g.mode === 'escort'
            ? `Escorting the ships of ${esc((Sim.routeById(s, g.escort) || { name: 'a closed route' }).name)}`
            : 'Patrolling within 10 tiles of a stretch of water';
      const doing =
        g.state === 'chase'
          ? 'Chasing a pirate boat'
          : g.mode === 'escort'
            ? anyShip(g.ward)
              ? `Sailing with ${esc(anyShip(g.ward).name)}`
              : 'Waiting for a ship to escort'
            : g.state === 'wait'
              ? 'Keeping watch'
              : 'On patrol';
      if (rv)
        return `<h2>${esc(g.name)}</h2><p><span class="k" style="background:${esc(rv.color)}"></span> A ${esc(G.name.toLowerCase())} of ${esc(rv.name)}. It fails to stop pirates ${Math.round(G.fail * 100)}% of the time.</p><p>${orders}. ${doing}.</p>
      <p class="cap">It guards any ship within ${Sim.PROTECT_RANGE} tiles, yours included. When it drives pirates off one of your ships you pay ${esc(rv.name)} 5% of the ship's value and its cargo; when it frees one, 5% of the ship's value.</p>
      <div class="row"><button class="mini" id="follow">${ui.follow === g.id ? 'Stop following' : 'Follow with the camera'}</button></div>`;
      if (G.breaker)
        return `<h2>${esc(g.name)}</h2><p>${G.name} ${draftTag(G.draft)} · ${knots(G)} · breaks a lane about ${Math.round(Sim.ICE_LANE.radius * 2)} tiles wide</p><p>${orders}. ${Sim.iceSeason(s) ? 'Breaking ice' : 'Waiting for the winter ice'}.</p>
      <table><tbody><tr><td>Running cost last month</td><td class="num">${money(g.lastCost || 0)}</td></tr><tr><td>Resale value</td><td class="num">${money(Sim.guardValue(s, g))}</td></tr></tbody></table>
      <p class="cap">The lane it breaks freezes again ${Sim.ICE_LANE.days} days after it last passed, so a route it sails at least once a month stays open. It does not fight pirates or guard ships.</p>
      <div class="row"><button class="mini" id="follow">${ui.follow === g.id ? 'Stop following' : 'Follow with the camera'}</button><button class="mini" id="gorders">New orders</button><button class="mini danger" id="gsell">Sell</button></div>`;
      return `<h2>${esc(g.name)}</h2><p>${G.name} ${draftTag(G.draft)} · sees ${G.sight} tiles · ${knots(G)} · ${G.fail ? `fails ${Math.round(G.fail * 100)}% of the time` : 'never fails'}</p><p>${orders}. ${doing}.</p>
      <table><tbody><tr><td>Pirate boats sunk</td><td class="num">${esc(g.sunk || 0)}</td></tr><tr><td>Running cost last month</td><td class="num">${money(g.lastCost || 0)}</td></tr><tr><td>Resale value</td><td class="num">${money(Sim.guardValue(s, g))}</td></tr></tbody></table>
      <p class="cap">Ships within ${Sim.PROTECT_RANGE} tiles of it are guarded. A rival line pays you 5% of the value of a ship and cargo it saves for them.</p>
      <div class="row"><button class="mini" id="follow">${ui.follow === g.id ? 'Stop following' : 'Follow with the camera'}</button><button class="mini" id="gorders">New orders</button><button class="mini danger" id="gsell">Sell</button></div>`;
    }
    const p = (s.pirates || []).find(x => x.id === id);
    if (!p) return '<h2>Gone</h2><p class="cap">This boat is no longer on the water.</p>';
    const t = s.towns.find(x => x.id === p.town),
      prize = p.prize ? anyShip(p.prize) : null,
      target = p.target ? anyShip(p.target) : null;
    const doing = prize
      ? `${p.state === 'anchor' ? 'At anchor off ' + esc(t ? t.name : 'its town') + ', holding' : 'Taking home'} ${esc(prize.owner ? 'a ship of ' + (s.rivals.find(r => r.id === prize.owner) || { name: 'a rival line' }).name : prize.name)}`
      : p.state === 'chase' && target
        ? `Chasing ${esc(target.owner ? 'a ship of ' + (s.rivals.find(r => r.id === target.owner) || { name: 'a rival line' }).name : target.name)}`
        : p.state === 'flee'
          ? 'Fleeing a coast guard ship'
          : 'Looking for a loaded cargo ship';
    return `<h2>Pirate boat</h2><p>From ${esc(t ? t.name : 'the coast')}, which has ${t ? esc(t.misses || 0) : '?'} grievance${t && t.misses === 1 ? '' : 's'} against the harbour board.</p><p>${doing}.</p>
    <p class="cap">Pirates raid loaded cargo ships near their town and hold them until they are bought back. A coast guard ship that reaches this boat sinks it and frees what it holds. Meeting ${esc(t ? t.name : 'the town')}'s requests on the harbour board brings its count down, and so do three years without another miss; at zero its pirates give up. With one left, carrying the town's people is enough.</p>
    <div class="row"><button class="mini" id="follow">${ui.follow === p.id ? 'Stop following' : 'Follow with the camera'}</button></div>`;
  }
  // the route a ship is on, and any other it could be moved to
  function shipRoute(sh, r) {
    const to = r && !sh.seized && !sh.charter && !sh.leaving ? otherRoutes(r) : [];
    if (!to.length) return `<p>Route: ${r ? esc(r.name) : 'none'}</p>`;
    return `<label class="field">Route <select id="reroute"><option value="">${esc(r.name)}</option>${to.map(x => `<option value="${esc(x.id)}">Move to ${esc(x.name)}</option>`).join('')}</select></label>`;
  }
  // last month's output and where it went: what the Harbour board counts is what your own ships took
  function outputHtml(o) {
    if (!o.lastMade) return '<p>Nothing made last month.</p>';
    const f = outputOf(o),
      unit = CARGO[IND[o.type].makes].unit,
      row = (label, v, cls) => `<tr><td>${label}</td><td class="num">${pct(v)}</td><td>${bar(v, cls)}</td></tr>`,
      why = f.served ? carryAdvice(o, f) : '';
    return `<p>Of last month's ${f.made.toLocaleString('en-US')} ${unit}:</p><table class="went"><tbody>${row('Taken by your ships', f.yours, 'good')}${f.rivals >= 0.005 ? row('Taken by rival ships', f.rivals, 'bad') : ''}${row('Reached a quay', (o.lastMoved || 0) / f.made, '')}</tbody></table>${f.quay ? `<p class="cap">${f.quay.toLocaleString('en-US')} ${unit} of it waits on your quays now.</p>` : ''}${why ? `<p class="cap">${why}</p>` : ''}`;
  }
  function inspectBody() {
    const sel = ui.sel;
    if (!sel) return '<h2>Inspect</h2><p class="cap">Click the sea, a ship, a town, an industry or a terminal.</p>';
    if (sel.boat) return boatBody(sel.boat);
    if (sel.ship) {
      const rival = (s.rivalShips || []).find(x => x.id === sel.ship);
      if (rival) {
        const rv = s.rivals.find(r => r.id === rival.owner),
          r = Sim.routeOf(s, rival),
          S = SHIPS[rival.type];
        const t = r ? Sim.termById(s, r.stops[rival.si]) : null;
        return `<h2>${esc(rv ? rv.name : 'A rival line')}</h2><p>${S.name} ${draftTag(S.draft)} · ${holds(S)}</p>
        <p>${r ? 'On its ' + esc(r.name) + ' service' : 'Between services'}${t ? (rival.state === 'dock' ? ', loading at ' + esc(t.name) : ', bound for ' + esc(t.name)) : ''}.</p>
        <p class="cap">A rival line's ship. Rivals pay your dock fee when they call at your terminals; Finance sets it.</p>
        <div class="row"><button class="mini" id="follow">${ui.follow === rival.id ? 'Stop following' : 'Follow with the camera'}</button></div>`;
      }
      const sh = Sim.shipById(s, sel.ship);
      if (!sh) return '<h2>Ship</h2><p class="cap">This ship has been sold.</p>';
      const S = SHIPS[sh.type],
        r = Sim.routeById(s, sh.route),
        load = Sim.cargoOnBoard(sh);
      const byC = {};
      for (const pk of sh.cargo) byC[pk.c] = (byC[pk.c] || 0) + pk.amt;
      return `<h2>${esc(sh.name)}</h2><p>${S.name} ${draftTag(S.draft)} · ${holds(S)} · ${knots(S)}</p>
      <p class="${sh.state === 'lost' || sh.state === 'aground' || sh.seized ? 'warnline' : ''}">${esc(shipState(sh))}${sh.state === 'queue' ? ` (${Math.round(sh.wait / Sim.TPD)} days)` : ''}</p>
      ${sh.seized ? `<p class="cap">They want ${money(sh.seized.price)}${sh.seized.ransom ? ' in ransom for the passengers and ship' : ' to give the ship back'}. A coast guard ship that sinks their boat frees it for nothing. ${sh.seized.day != null ? `They will tire of waiting in about ${Math.max(1, Math.ceil((Sim.HELD_MOST - (s.day - sh.seized.day)) / Sim.DPM))} months and let it go. ` : ''}A ship that has been held is left alone for a year.</p><div class="row"><button class="mini primary" id="ransom" ${sh.seized.price > s.money ? 'disabled' : ''}>Pay ${money(sh.seized.price)}</button></div>` : ''}
      ${
        sh.charter
          ? ''
          : `<p>On board: ${
              load
                ? Object.entries(byC)
                    .map(([c, a]) => amount(c, a))
                    .join(', ')
                : 'empty'
            } ${bar(load / S.cap)}</p>`
      }
      ${shipRoute(sh, r)}<table><tbody><tr><td>Income last month</td><td class="num">${money(sh.lastIncome)}</td></tr><tr><td>Running cost last month</td><td class="num">${money(sh.lastCost)}</td></tr>
      <tr><td>This year's pace</td><td class="num ${sh.yearProfit >= 0 ? 'up' : 'down'}">${money(sh.yearProfit)}</td></tr><tr><td>In service</td><td class="num">${Math.floor(Sim.shipYears(s, sh))} years${Sim.ageMult(s, sh) > 1 ? `, running costs up ${pct(Sim.ageMult(s, sh) - 1)}` : ''}</td></tr><tr><td>Resale value</td><td class="num">${money(Sim.shipValue(s, sh))}</td></tr></tbody></table>
      ${charterBox(sh)}
      ${sh.charter ? '' : `<div class="row"><button class="mini" id="follow">${ui.follow === sh.id ? 'Stop following' : 'Follow with the camera'}</button><button class="mini danger" id="sell">Sell</button></div>`}`;
    }
    const e = Sim.entityAt(s, sel.x, sel.y),
      i = sel.y * N + sel.x;
    if (e && e.kind === 'lock') {
      const lk = e.o;
      return `<h2>${esc(lk.name)}</h2><p>A lock through the rapids for small craft and coastal ships. It takes one ship at a time.</p>
      <table><tbody><tr><td>Ships through, all time</td><td class="num">${lk.passes.toLocaleString('en-US')}</td></tr><tr><td>Last month</td><td class="num">${(lk.lastPasses || 0).toLocaleString('en-US')}</td></tr><tr><td>Waiting now</td><td class="num">${lk.queue.length}</td></tr><tr><td>Upkeep</td><td class="num">${money(Sim.LOCK.upkeep)} a month</td></tr></tbody></table>`;
    }
    if (e && e.kind === 'defence') {
      const D = Sim.DEFENCES[e.o.type];
      return `<h2>${esc(e.o.name)}</h2><p class="cap">${D.name} · ${money(D.upkeep)} a month</p><p>${esc(DEFENCE_USE[e.o.type])}</p>
      ${Sim.coastalOn(s, 'erosion') ? '' : '<p class="cap">The coast does not erode in this company, so it guards nothing yet; a breakwater still shelters ships in storms.</p>'}
      <div class="row"><button class="mini" id="ddemo">Demolish (25% refund)</button></div>`;
    }
    if (e && e.kind === 'stack')
      return `<h2>Sea stack</h2><p>A column of rock standing in the sea, left where the waves cut through a headland.</p><p class="cap">No ship passes it. Stacks stand off rocky headlands; from the eleventh year, when the sea wears a high headland away, it can leave a new one behind.</p>`;
    if (e && e.kind === 'rapids')
      return `<h2>Rapids</h2><p>White water over rock. No ship can pass.</p><p class="cap">Build › Lock, on the middle of the river, opens it to small craft and coastal ships for ${money(Sim.LOCK.cost)}.</p>`;
    if (e && e.kind === 'term' && e.o.owner) {
      const t = e.o,
        rv = s.rivals.find(r => r.id === t.owner),
        c = Sim.catchment(s, t);
      return `<h2>${esc(t.name)}</h2><p><span class="k" style="background:${esc(rv ? rv.color : '#888')}"></span> A cargo terminal of ${esc(rv ? rv.name : 'a rival line')}.</p>
      <p>Reaches: ${c.inds.map(o => esc(o.name)).join(', ') || 'nothing'}</p>
      <p class="cap">Where your terminals reach the same producer, cargo splits by how often each line calls and what it charges (Finance › Your fares). It closes when no service of theirs uses it.</p>`;
    }
    if (e && e.kind === 'term') {
      const t = e.o,
        c = Sim.catchment(s, t),
        cls = Sim.depthClass(t.berthDepth);
      const fits = Object.values(SHIPS)
        .filter(
          S => Sim.berthFits(s, t, S.draft) && (t.type === 'depot' || (S.kind === 'pax') === (t.type === 'paxterm')),
        )
        .map(S => S.name);
      const routes = s.routes.filter(r => r.stops.includes(t.id));
      const acc = Sim.CARGO_KEYS.filter(k => Sim.accepts(s, t, k)).map(k => CARGO[k].name),
        sup = Sim.CARGO_KEYS.filter(k => Sim.supplies(s, t, k)).map(k => CARGO[k].name);
      const wait = Object.entries(t.waiting).filter(([, v]) => v >= 1),
        aged = k => (t.aged && t.aged[k] >= Sim.FREE_DAYS ? ` (${Math.round(t.aged[k])} days)` : ''),
        due = Sim.demurrageAt(s, t);
      return `<h2>${esc(t.name)}</h2><p>${BUILD[t.type].name} · berth ${t.berthDepth.toFixed(1)} deep ${draftTag(Math.max(1, cls))} · ${esc(t.berths)} berth${t.berths > 1 ? 's' : ''}${t.deep ? ' · deep-water' : ''}</p>
      <p class="cap">${t.type === 'depot' ? 'Ships that can set out from here: ' : 'Ships that can call here: '}${fits.length ? fits.join(', ') : 'none'}</p>
      ${
        t.type !== 'depot'
          ? `<h3>Catchment</h3><p>${[...c.towns.map(o => `${esc(o.name)} (${o.pop.toLocaleString('en-US')})`), ...c.inds.map(o => esc(o.name))].join(', ') || 'Nothing in reach'}</p>
      <p>Supplies: ${sup.join(', ') || 'nothing'} · Accepts: ${acc.join(', ') || 'nothing'}</p>
      <h3>Waiting to be carried</h3><p>${wait.length ? wait.map(([k, v]) => amount(k, v) + aged(k)).join(', ') : 'Nothing waiting. Cargo appears once a route with a suitable ship calls here.'}</p>
      ${due >= 1 ? `<p class="warnline">Demurrage: ${money(due)} a month for cargo that has waited over ${Sim.FREE_DAYS} days. Add a ship, tell this stop not to load it (Routes › Orders), or keep less here.</p>` : ''}
      ${t.type === 'cargoterm' && !t.builtin ? `<label class="field">Room for <select id="qlimit">${Sim.QUAY_LIMITS.map(v => `<option value="${v}" ${v === (t.limit || Sim.QUAY_LIMITS[Sim.QUAY_LIMITS.length - 1]) ? 'selected' : ''}>${v.toLocaleString('en-US')} of each cargo</option>`).join('')}</select></label><p class="cap">A full quay turns new cargo away. Leave room for more than one shipload, or ships sail part empty.</p><div class="row"><button class="mini" id="qall">Use this at all my cargo terminals</button></div>` : ''}
      <p>${t.queue.length ? `<span class="warnline">${t.queue.length} ship${t.queue.length > 1 ? 's' : ''} waiting for a berth: add a berth.</span>` : `${t.docked.length} of ${esc(t.berths)} berths in use.`}</p>
      <p class="cap">Routes calling: ${routes.map(r => esc(r.name)).join(', ') || 'none'}</p>
      <div class="row"><button class="mini" id="berth" ${t.berths >= Sim.maxBerths(s) ? 'disabled' : ''}>Add berth ${money(Sim.BERTH_COST)}</button><button class="mini" id="deep" ${t.deep || !Sim.unlockedAt(s, Sim.DEEP_BERTH_UNLOCK) ? 'disabled' : ''}>${t.deep ? 'Deep-water berth built' : Sim.unlockedAt(s, Sim.DEEP_BERTH_UNLOCK) ? 'Deep-water berth ' + money(Sim.DEEP_BERTH_COST) : 'Deep berths unlock at ' + Sim.DEEP_BERTH_UNLOCK.toLocaleString('en-US')}</button></div>`
          : ''
      }
      <div class="row"><button class="mini danger" id="demo">Demolish</button></div>`;
    }
    if (e && e.kind === 'town') {
      const t = e.o,
        ls = t.lastServed || { pax: 0, goods: 0, food: 0 };
      const serving = s.terms.filter(x => !x.builtin && x.type !== 'depot' && Sim.catchment(s, x).towns.includes(t));
      return `<h2>${esc(t.name)}</h2><p class="big">${t.pop.toLocaleString('en-US')} <small>people · growing ${(t.growth * 100).toFixed(1)}% a month</small></p>${t.shut ? `<p class="warnline">Its people will not board your ships and it pays half for cargo: it has missed ${esc(t.misses)} requests. Meet one on the Harbour board to win it back.</p>` : ''}
      <table><tbody><tr><td>Passengers made last month</td><td class="num">${(t.lastMade || 0).toLocaleString('en-US')}</td></tr><tr><td>…of which taken to a pier</td><td class="num">${(t.lastMovedPax || 0).toLocaleString('en-US')}</td></tr>
      <tr><td>Passengers arriving</td><td class="num">${Math.round(ls.pax * 2).toLocaleString('en-US')}</td></tr>${Sim.TOWN_CARGO.map(c => `<tr><td>${CARGO[c].name} delivered</td><td class="num">${Math.round(ls[c] || 0).toLocaleString('en-US')}</td></tr>`).join('')}</tbody></table>
      <p class="cap">Towns grow faster with passenger service, goods, food, fuel (double in winter), and the building materials cement and lumber. They accept passengers at piers, and goods, food, fuel, cement and lumber at docks.</p>
      <p class="cap">Served by: ${serving.map(x => esc(x.name)).join(', ') || 'nobody yet'}</p>`;
    }
    if (e && e.kind === 'ind') {
      const o = e.o,
        D = IND[o.type],
        cname = k => CARGO[k].name.toLowerCase(),
        amt = (v, k) => `${Math.round(v).toLocaleString('en-US')} ${CARGO[k].unit}`;
      const own = s.terms.filter(
        t =>
          (t.builtin && t.ind === o.id) ||
          (!t.builtin && t.type === 'cargoterm' && Sim.catchment(s, t).inds.includes(o)),
      );
      const servedBy = own
        .map(t => {
          const rs = s.routes.filter(r => r.stops.includes(t.id));
          return `<li>${esc(t.name)}${rs.length ? ' · ' + rs.map(r => esc(r.name)).join(', ') : ' · <span class="dim">no route calls here yet</span>'}</li>`;
        })
        .join('');
      const names = list => {
        const n = new Map();
        for (const x of list) n.set(x.name, (n.get(x.name) || 0) + 1);
        return [...n].map(([k, c]) => esc(k) + (c > 1 ? ' ×' + c : '')).join(', ');
      };
      const buyers = k => {
        const parts = [];
        const inds = s.inds.filter(x => (IND[x.type].accepts || []).includes(k));
        if (inds.length) parts.push(names(inds));
        if (Sim.TOWN_CARGO.includes(k)) parts.push('every town with a cargo terminal');
        return parts.join(', ') || 'nobody yet';
      };
      const sm = Sim.seasonMult(s, D.makes);
      const inputs = D.base
        ? ''
        : `<h3>Takes</h3><table><thead><tr><th>Cargo</th><th class="num">Makes per unit</th><th class="num">Received last month</th></tr></thead><tbody>${D.accepts.map(k => `<tr><td><span class="k" style="background:${CARGO[k].color}"></span>${CARGO[k].name}</td><td class="num">${Sim.ratioOf(D, k).toFixed(1)} ${cname(D.makes)}</td><td class="num">${amt((o.lastReceived || {})[k] || 0, k)}</td></tr>`).join('')}</tbody></table>
      <p class="cap">Supplied by: ${D.accepts.map(k => `${cname(k)} from ${names(s.inds.filter(x => IND[x.type].makes === k)) || 'nowhere yet'}`).join('; ')}.</p>`;
      return `<h2>${esc(o.name)}</h2><p class="cap">${D.name}</p>${inputs}
      <h3>Makes</h3>
      ${
        D.base
          ? `<p>About ${amt(o.prod * sm, D.makes)} of ${cname(D.makes)} a month${sm !== 1 ? ` (${sm > 1 ? '+' : '−'}${Math.round(Math.abs(sm - 1) * 100)}% this ${Sim.seasonName(s)})` : ''}.</p>${outputHtml(o)}`
          : `<p>${CARGO[D.makes].name}: ${amt(o.pending, D.makes)} waiting to leave.</p>`
      }
      <p class="cap">Buyers of ${cname(D.makes)}: ${buyers(D.makes)}.</p>
      <h3>Served by</h3>${servedBy ? `<ul class="plain">${servedBy}</ul>` : `<p class="cap">${D.offshore ? 'Rigs have their own berth: send a feeder ship or tanker here.' : 'No cargo terminal within 5 tiles yet.'}</p>`}
      ${D.base ? '<p class="cap">Output grows while more than 60% of it reaches a quay, whoever ships it.</p>' : ''}`;
    }
    const d = s.depth[i];
    const cinfo = Sim.coastInfo(s, sel.x, sel.y),
      amp = cinfo.amp;
    if (d > 0.2)
      return `<h2>${s.reef && s.reef[i] ? 'Reef' : ['Land', 'Open sea', 'River', 'Lake'][s.kind[i]]}</h2><p>Depth ${d.toFixed(1)} · ${DEPTH_CLASS[Sim.depthClass(d)]}${s.dredged[i] ? ' · dredged' : ''}${s.ice && s.ice[i] ? ' · frozen until April' : ''}</p>
    <p>Tide here: up to ${(Sim.TIDE_MAX * amp).toFixed(1)} at spring tides, ${(Sim.TIDE_MAX * Sim.NEAP * amp).toFixed(1)} at neaps${amp > 1.05 ? `: ${amp.toFixed(1)} times the open coast's, as the inlet funnels it` : ''}.</p>
    ${cinfo.silt ? `<p>Dredged from ${cinfo.silt.natural.toFixed(1)}. ${cinfo.silt.rate ? `Silt is filling it back at about ${cinfo.silt.rate.toFixed(2)} a month, faster after storms: ${d >= 2 ? `about ${Math.max(0, Math.ceil((d - 2) / cinfo.silt.rate))} months until coastal ships wait for the tide here` : d >= 0.6 ? `about ${Math.max(0, Math.ceil((d - 0.6) / cinfo.silt.rate))} months until small craft wait for the tide here` : 'nearly back to its natural depth'}. Dredging it again costs half.` : 'Silt does not refill channels in this company.'}</p>` : ''}
    ${s.reef && s.reef[i] ? '<p class="cap">Coral just under the surface: no ship crosses it at any tide. Ships go round through the passes, or you can dredge a new pass through it.</p>' : ''}
    <p>Fits: ${
      [1, 2, 3]
        .filter(k => d >= NEED[k])
        .map(k => draftTag(k))
        .join(' ') || 'nothing at low water'
    }${[1, 2, 3]
      .filter(k => d < NEED[k] && Sim.wetDepth(d, k, amp))
      .map(k => ' · ' + draftTag(k) + ' at high tide')
      .join('')}</p>
    <p class="cap">Small craft need 0.6, coastal ships 2.0 and big ships 5.0. Depths are charted at low water. High water comes every two days; the tide is biggest at spring tides (the 1st and 16th of each month) and smallest at neaps a week later, and ships wait at anchor where they need it. Dredging deepens water to 2.6 or 5.6.</p>`;
    return `<h2>Shore</h2><p>Height ${(-d).toFixed(1)}</p>
    ${cinfo.due != null ? `<p class="bad">The sea will take this shore in ${Sim.dateStr({ month: cinfo.due })}${termAtTile(sel.x, sel.y) ? ', with what stands on it' : ''}. A seawall on this tile or the next one along the shore saves it.</p>` : cinfo.protectedBy ? '<p>A seawall guards this shore from erosion.</p>' : ''}
    <p class="cap">Terminals go on land with water at least 0.6 deep within two tiles of the quay.</p>`;
  }
  inspectPanel.wire = p => {
    const sel = ui.sel;
    p.querySelectorAll('[data-goland]').forEach(
      b =>
        (b.onclick = () => {
          ui.landSel = b.dataset.goland;
          openPanel('land');
        }),
    );
    const q = id => p.querySelector(id);
    if (sel && sel.boat) {
      if (q('#follow'))
        q('#follow').onclick = () => {
          ui.follow = ui.follow === sel.boat ? null : sel.boat;
          renderPanel(true);
        };
      if (q('#gsell')) q('#gsell').onclick = () => askSellGuard(sel.boat);
      if (q('#gorders'))
        q('#gorders').onclick = () => {
          const g = s.guards.find(x => x.id === sel.boat);
          if (!g) return;
          ui.cat = 'guard';
          setTool({ kind: 'guard', arg: g.type });
          ui.guard.reassign = g.id;
          ui.guard.posts = g.mode === 'post' ? g.posts.slice() : [];
          ui.guard.area = g.mode === 'patrol' ? g.area : null;
          ui.guard.escort = g.mode === 'escort' ? g.escort : null;
          renderToolbar();
        };
      return;
    }
    if (sel && sel.ship) {
      if (q('#ransom'))
        q('#ransom').onclick = () => {
          report(Sim.payRansom(s, sel.ship), null);
          renderPanel(true);
        };
      if (q('#sell')) q('#sell').onclick = () => askSell(sel.ship);
      if (q('#reroute'))
        q('#reroute').onchange = e => {
          const sh = Sim.shipById(s, sel.ship),
            to = Sim.routeById(s, +e.target.value),
            why = Sim.moveCheck(s, sh, to);
          renderPanel(true); // it shows the route it is on until it has moved
          if (why) report({ ok: false, msg: why });
          else moveShips([{ sh, lost: Sim.moveLoss(s, sh, to) }], to.id, 1);
        };
      p.querySelectorAll('[data-hire]').forEach(
        b =>
          (b.onclick = () => {
            const sh = Sim.shipById(s, sel.ship);
            if (!sh) return;
            const r = act(`hiring out ${sh.name}`, () => Sim.charterShip(s, sel.ship, +b.dataset.hire));
            if (r && r.ok && !r.now) toast('info', `${sh.name} leaves on charter once it has unloaded.`);
            if (r && r.ok && ui.follow === sel.ship) ui.follow = null;
            renderPanel(true);
          }),
      );
      if (q('#stay'))
        q('#stay').onclick = () => {
          report(Sim.cancelCharter(s, sel.ship), null);
          renderPanel(true);
        };
      if (q('#recall')) q('#recall').onclick = () => askRecall(sel.ship);
      if (q('#follow'))
        q('#follow').onclick = () => {
          ui.follow = ui.follow === sel.ship ? null : sel.ship;
          renderPanel(true);
        };
      return;
    }
    const e = sel && Sim.entityAt(s, sel.x, sel.y);
    if (e && e.kind === 'defence' && q('#ddemo')) {
      q('#ddemo').onclick = () => {
        act('demolishing', () => Sim.demolishDefence(s, e.o.id), 'Demolished');
        renderPanel(true);
      };
      return;
    }
    if (!e || e.kind !== 'term') return;
    if (q('#berth')) q('#berth').onclick = () => act('adding a berth', () => Sim.addBerth(s, e.o.id), 'Berth added');
    if (q('#deep'))
      q('#deep').onclick = () =>
        act('dredging a deep-water berth', () => Sim.deepBerth(s, e.o.id), 'Deep-water berth dredged');
    if (q('#qall'))
      q('#qall').onclick = () => {
        const limit = +q('#qlimit').value,
          mine = s.terms.filter(t => t.type === 'cargoterm' && !t.owner && !t.builtin);
        for (const t of mine) Sim.setQuayLimit(s, t.id, limit);
        report({ ok: true }, `Storage set at ${mine.length} terminal${mine.length === 1 ? '' : 's'}`);
      };
    if (q('#qlimit'))
      q('#qlimit').onchange = ev => report(Sim.setQuayLimit(s, e.o.id, +ev.target.value), 'Storage set');
    if (q('#demo')) q('#demo').onclick = () => act('demolishing', () => Sim.demolish(s, e.o.id), 'Demolished'); // a rival's or an oil rig's terminal has none
  };
  const anyShip = id => Sim.shipById(s, id) || (s.rivalShips || []).find(x => x.id === id) || anyBoat(id); // yours or a rival's, or a coast guard ship or pirate boat
  const anyBoat = id => (s.guards || []).find(x => x.id === id) || (s.pirates || []).find(x => x.id === id) || null;
  function select(t) {
    ui.sel = t;
    if (t.ship || t.boat) {
      const sh = anyShip(t.ship || t.boat);
      R.sel = null;
      if (sh && ui.follow !== sh.id) lookAt(sh.x, sh.y);
    } else R.sel = t;
    openPanel('inspect');
    $('#panel').scrollTop = 0;
  }
  function menuPanel() {
    return `<h2>Company</h2>
    <label class="field">Company name <input id="cname" value="${esc(s.companyName)}" maxlength="28" aria-describedby="cnamehint"></label><p class="cap" id="cnamehint">Any letters, numbers and punctuation except &lt; and &gt;.</p>
    <p class="cap" id="coastnow">This sea: ${esc(Sim.COASTS[Sim.coastOf(s)].name)}, ${s.regions ? 'regions' : 'open sea'}, map seed ${esc(s.seed)}. ${esc(Sim.COASTS[Sim.coastOf(s)].blurb)}</p>
    <h3>Save code</h3><p class="cap">The game saves in this browser every month, soon after each change you make, and when you leave the page. <span id="savedat"></span> A save code moves your company to another computer.</p>
    <div class="row"><button class="mini" id="mk">Make save code</button><button class="mini" id="cp" disabled>Copy</button></div>
    <div class="row"><button class="mini" id="dl">Download save file</button><button class="mini" id="lf">Load save file</button></div>
    <p class="cap">A save file is the safest copy: browser storage can be cleared, and a save code only lives on the clipboard.</p>
    <textarea id="code" rows="4" placeholder="Paste a save code here to load it" spellcheck="false"></textarea>
    <div class="row"><button class="mini" id="ld">Load save code</button></div>
    <h3>Your companies</h3><table><tr><td><b>${esc(s.companyName)}</b><div class="cap">being played, ${esc(Sim.dateStr(s))}</div></td><td></td></tr>${keptCompanies()
      .map(
        (v, k) =>
          `<tr><td>${esc(v.name)}<div class="cap">${esc(v.date)}</div></td><td class="num"><button class="mini" data-play="${k}">Play</button> <button class="mini" data-drop="${k}" aria-label="Delete ${esc(v.name)}">Delete</button></td></tr>`,
      )
      .join('')}</table>
    <p class="cap">This browser keeps up to ${KEPT_MOST} companies besides the one you play. Playing one puts the other away in its place.${s.edited ? ' This company was opened from a save changed outside the game, so its score is not kept.' : ''}</p>
    <h3>New sea</h3><div class="row"><label class="field" style="flex:1;margin:0">Map seed <input id="seed" type="number" value="${(Math.random() * 1e6) | 0}"></label><button class="mini primary" id="nw">Start a new company</button></div>
    <div class="row"><label class="field" style="flex:1;margin:0">Map <select id="msize"><option value="regions" ${mapMode() === 'regions' ? 'selected' : ''}>Regions: a 100 × 100 home coast, buy the land around it</option><option value="open" ${mapMode() === 'open' ? 'selected' : ''}>Open sea: all 220 × 220 from the start</option></select></label></div>
    <div class="row"><label class="field" style="flex:1;margin:0">Coast <select id="mcoast">${Sim.COAST_IDS.map(k => `<option value="${k}" ${coastPick() === k ? 'selected' : ''}>${esc(Sim.COASTS[k].name)}</option>`).join('')}</select></label></div>
    <p class="cap" id="coastblurb">${esc(Sim.COASTS[coastPick()].blurb)}</p>
    <label class="chk"><input type="checkbox" id="msilt" ${coastalPick().silt ? 'checked' : ''}><span>Silt slowly refills dredged channels</span></label>
    <label class="chk"><input type="checkbox" id="meros" ${coastalPick().erosion ? 'checked' : ''}><span>Coastal erosion from the eleventh year, with seawalls, groins and breakwaters to fight it</span></label>
    <div class="row"><label class="field" style="flex:1;margin:0">Mode <select id="mmode"><option value="normal">Normal</option><option value="sandbox">Sandbox: unlimited money, everything unlocked</option>${Object.entries(
      Sim.SCENARIOS,
    )
      .map(([k, v]) => `<option value="sc:${k}">Scenario: ${esc(v.name)}</option>`)
      .join('')}</select></label></div>
    <p class="cap" id="scbrief"></p>
    <p class="cap">Starting over asks first, and keeps the company you are playing under Your companies. Both maps are 220 × 220. With regions you start on the middle 100 × 100 and buy the 24 regions around it, two rings deep, from $${Sim.LAND_PRICE.toLocaleString('en-US')}; the open sea is yours from the first day, with about four times the towns of the home coast. Scenarios always use the mixed coast.</p>
    <h3>Sound</h3><div class="row"><button class="mini" id="soundb">Sound settings</button></div>
    <h3>Controls</h3><label class="chk"><input type="checkbox" id="letters" ${ui.letters ? 'checked' : ''}><span>Single-key shortcuts: letters and numbers (the arrow keys, Space, Enter and Esc always work)</span></label>
    <h3>Help</h3><div class="row"><button class="mini" id="keysb">All controls${TOUCH ? '' : ' (H)'}</button><button class="mini" id="help">Quick start</button><button class="mini" id="perfb">Performance overlay (F3)</button></div>
    <div class="row"><button class="mini" id="report">Report a problem</button><button class="mini" id="copyrep">Copy a report</button></div>
    <p class="cap">Report a problem shows you the report first. GitHub receives it when you open its form, before you post it. Copy a report sends nothing.</p>
    <h3>Your data</h3><p class="cap">Everything the game keeps is in this browser: your companies, best scores and settings, and the last errors, for up to ${LOG_DAYS} days. None of it is sent anywhere.</p>
    ${countBox('count', !!countChoice() && countChoice() !== '0')}
    <div class="row"><button class="mini" id="mydata">Download all my data</button><button class="mini danger" id="wipe">Delete all Coastwise data</button></div>
    <p class="cap">${LINKS.map(([f, label]) => `<a href="${SITE}${f}" target="_blank" rel="noopener">${label}</a>`).join(' · ')}</p>
    <p class="cap">Coastwise ${VERSION} · save format ${Sim.SAVE_VERSION}</p>`;
  }
  menuPanel.wire = p => {
    showSavedAt();
    // the same rule a save applies, so the name that is saved is the name that comes back
    p.querySelector('#cname').oninput = e => {
      const v = e.target.value,
        c = Sim.cleanName(v, 28);
      if (c !== v) e.target.value = c;
    };
    p.querySelector('#cname').onchange = e => {
      s.companyName = Sim.cleanName(e.target.value, 28).trim() || 'Coastwise Shipping';
      e.target.value = s.companyName;
      refreshTop();
    };
    p.querySelector('#mk').onclick = async () => {
      // the code is made in the background: keep the text box and Copy button it was made for, and only fill them if
      // they are still on screen (the player may have opened another panel meanwhile)
      const box = p.querySelector('#code'),
        cp = p.querySelector('#cp'),
        mk = p.querySelector('#mk');
      mk.disabled = true;
      box.value = '';
      box.placeholder = 'Making a save code…';
      let code = null;
      try {
        code = await makeCode();
      } catch (e) {
        if (box.isConnected) box.value = '';
        toast('bad', 'The save code could not be made: ' + ((e && e.message) || e));
      }
      if (mk.isConnected) mk.disabled = false;
      if (box.isConnected) box.placeholder = '';
      if (code && box.isConnected) {
        box.value = code;
        if (cp.isConnected) cp.disabled = false;
      }
    };
    p.querySelector('#cp').onclick = async () => {
      try {
        await navigator.clipboard.writeText(p.querySelector('#code').value);
        toast('info', 'Save code copied.');
      } catch (e) {
        p.querySelector('#code').select();
        toast('warn', 'Copy was blocked: the code is selected, press Ctrl+C.');
      }
    };
    p.querySelector('#ld').onclick = async () => {
      const code = p.querySelector('#code').value.trim();
      let st;
      try {
        st = await readCode(code);
      } catch (e) {
        toast('bad', e && (e.newer || e.damaged) ? e.message : 'That save code could not be read.');
        return;
      } // a damaged save says why
      replaceCompany(() => {
        start(st);
        toast('good', 'Company loaded.');
      }, 'Loading this save code');
    };
    p.querySelector('#mcoast').onchange = e => {
      p.querySelector('#coastblurb').textContent = Sim.COASTS[e.target.value].blurb;
    };
    p.querySelector('#nw').onclick = () => {
      const mapm = p.querySelector('#msize').value,
        mode = p.querySelector('#mmode').value,
        sandbox = mode === 'sandbox',
        scen = mode.startsWith('sc:') ? mode.slice(3) : null;
      const coast = scen ? 'classic' : p.querySelector('#mcoast').value;
      const seed = scen ? Sim.SCENARIOS[scen].seed : +p.querySelector('#seed').value || 1;
      if (scen && mapm === 'open') {
        toast('warn', 'Scenarios start on the home coast: pick Regions.');
        return;
      }
      const silt = p.querySelector('#msilt').checked,
        erosion = p.querySelector('#meros').checked;
      replaceCompany(() => {
        try {
          localStorage.setItem('wakeline-map', mapm);
          if (!scen) localStorage.setItem('wakeline-coast', coast);
          localStorage.setItem('wakeline-coastal', JSON.stringify({ silt, erosion }));
        } catch (e) {
          /* storage blocked: the choice lasts for this company only */
        }
        start(Sim.create(seed, { sandbox, scenario: scen, open: mapm === 'open', coast, silt, erosion }));
        openPanel(null);
        if (scen)
          modal(
            `<h1>${esc(Sim.SCENARIOS[scen].name)}</h1><p class="lede">${esc(Sim.SCENARIOS[scen].brief)}</p><p class="cap">Progress shows on the Harbour board.</p><div class="mrow"><button id="scgo" class="primary">Start</button></div>`,
            'scenario',
          ).querySelector('#scgo').onclick = () => {
            ui.modal = null;
            $('#modal').hidden = true;
          };
        else showWelcome('started');
      }, 'A new company');
    };
    p.querySelector('#mmode').onchange = e => {
      const v = e.target.value;
      p.querySelector('#scbrief').textContent = v.startsWith('sc:') ? Sim.SCENARIOS[v.slice(3)].brief : '';
    };
    p.querySelector('#soundb').onclick = () => openPanel('sound');
    p.querySelector('#keysb').onclick = () => showControls();
    p.querySelector('#dl').onclick = () => downloadSave();
    p.querySelector('#lf').onclick = () => pickSaveFile(() => openPanel(null));
    p.querySelectorAll('[data-play]').forEach(b => (b.onclick = () => playKept(+b.dataset.play)));
    p.querySelectorAll('[data-drop]').forEach(b => (b.onclick = () => dropKept(+b.dataset.drop)));
    p.querySelector('#perfb').onclick = () => perfToggle();
    p.querySelector('#help').onclick = () => showWelcome('help');
    p.querySelector('#letters').onchange = e => {
      ui.letters = e.target.checked;
      ui.keys.clear();
      try {
        localStorage.setItem('wakeline-letters', ui.letters ? '1' : '0');
      } catch (x) {
        /* storage blocked: the choice lasts until the page closes */
      }
    };
    p.querySelector('#report').onclick = () => reportProblem();
    p.querySelector('#copyrep').onclick = () => copyReport();
    p.querySelector('#mydata').onclick = downloadMyData;
    p.querySelector('#wipe').onclick = wipeData;
    const cnt = p.querySelector('#count');
    if (cnt) cnt.onchange = () => setCount(cnt.checked);
  };

  // ---------------------------------------------------------------- saves
  async function gz(data, dir) {
    if (dir)
      return new Uint8Array(
        await new Response(new Blob([data]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer(),
      );
    // unpacking reads in chunks and stops past the largest save the game opens, so a code built to unpack to hundreds of
    // MB is refused after a few MB, not after filling the tab's memory
    const r = new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip')).getReader(),
      parts = [];
    let n = 0;
    for (;;) {
      const { done, value } = await r.read();
      if (done) break;
      n += value.length;
      if (n > Sim.MAX_SAVE_BYTES) {
        r.cancel().catch(() => {});
        throw Sim.saveError('That save code is too large to be a Coastwise save');
      }
      parts.push(value);
    }
    const out = new Uint8Array(n);
    let at = 0;
    for (const p of parts) {
      out.set(p, at);
      at += p.length;
    }
    return out;
  }
  // the longest save code or file read: a code is base64 of gzip (about a tenth of the JSON), or of the JSON itself
  // where a browser cannot compress, so this covers the largest real save several times over
  const MAX_CODE_CHARS = 16 * 1024 * 1024;
  function u8b64(u8) {
    let t = '';
    for (let i = 0; i < u8.length; i += 8192) t += String.fromCharCode.apply(null, u8.subarray(i, i + 8192));
    return btoa(t);
  }
  async function makeCode(json = Sim.serialize(s)) {
    return window.CompressionStream
      ? 'W1:' + u8b64(await gz(json, true))
      : 'W0:' + btoa(unescape(encodeURIComponent(json)));
  }
  // Every way in (a pasted code, a save file, a reload's pending code) comes through here: it is refused if it is too
  // long, too large once unpacked, damaged, or if it stops the game when played for a month on a copy.
  async function readCode(code) {
    if (code.length > MAX_CODE_CHARS) throw Sim.saveError('That save code is too large to be a Coastwise save');
    const bytes = b64 => {
      const bin = atob(b64),
        u8 = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      return u8;
    };
    let json;
    // a browser without DecompressionStream uses the game's own decoder
    try {
      if (code.startsWith('W1:')) {
        const u8 = bytes(code.slice(3));
        json = new TextDecoder().decode(window.DecompressionStream ? await gz(u8, false) : Sim.gunzip(u8));
      } else if (code.startsWith('W0:')) json = new TextDecoder('utf-8', { fatal: true }).decode(bytes(code.slice(3)));
      else json = code;
    } catch (e) {
      // the browser's own errors here ("Failed to fetch", "InvalidCharacterError") say nothing a player can use
      throw e.damaged ? e : Sim.saveError('That save code is damaged, or part of it is missing');
    }
    // measured as it came, not written out again: the crash screen reads its rescue copies here, when writing may be what broke
    if (json.length > KEEP_MOST) throw Sim.saveError('That save is too large to be kept in this browser');
    const s = Sim.deserialize(json);
    Sim.dryRun(json);
    return s;
  }
  // Your companies: anything that takes the place of a company someone has played (a new sea, a loaded code or file) asks
  // first, then keeps a compressed copy of it beside the others, and Company › Your companies swaps any of them back in.
  // A copy counts only once the game's own reader has opened it (the reader a restore uses) and it has been read back
  // from storage; until then the company on screen stays as it is, and the player chooses what happens next.
  // a browser keeps about 5 million characters for a site: a company near that size could never be autosaved here (a large
  // one takes about 0.6 million)
  const KEEP_MOST = 4e6;
  const TAB_ID = Math.random().toString(36).slice(2) + Date.now().toString(36),
    OWNER_KEY = 'wakeline-save-owner';
  const PREV_KEY = 'wakeline-prev',
    KEPT_MOST = 4;
  const worthKeeping = c => !!c && !c.gameOver && !Sim.untouched(c);
  // the companies kept besides the one being played, newest first (before 1.0 the record held one company, not a list)
  function keptIn(raw) {
    let v = null;
    try {
      v = JSON.parse(raw || 'null');
    } catch (e) {
      /* unreadable: nothing kept */
    }
    return (Array.isArray(v) ? v : [v]).filter(x => x && typeof x.code === 'string');
  }
  function keptCompanies() {
    try {
      return keptIn(localStorage.getItem(PREV_KEY));
    } catch (e) {
      return [];
    }
  }
  const keptRecord = list => (list.length ? JSON.stringify(list) : null);
  // a save code for company c that the restore reader has opened, with what to show beside it
  async function verifiedCode(c, json = Sim.serialize(c)) {
    const name = c.companyName,
      date = Sim.dateStr(c); // taken now, before anything can change it
    const code = await makeCode(json);
    await readCode(code); // throws, with the reason, if the game could not open it again
    return { name, date, code };
  }
  // A swap has three records. The journal holds the originals until all three writes
  // have been verified. No normal save may run while recovery is outstanding.
  const JOURNAL_KEY = 'wakeline-restore-journal';
  const SWAP_KEYS = [SAVE_KEY, PREV_KEY, OWNER_KEY];
  function exclusiveSave(fn) {
    const locks = window.navigator && window.navigator.locks;
    return locks ? locks.request('coastwise-companies', fn) : fn();
  }
  function putRecord(key, value) {
    if (value == null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
    if (localStorage.getItem(key) !== value) throw new Error('The browser did not keep the change.');
  }
  function snapshot() {
    if (localStorage.getItem(JOURNAL_KEY) != null) throw new Error('An earlier restore still needs recovery.');
    return SWAP_KEYS.map(k => localStorage.getItem(k));
  }
  function ownsSnapshot(records) {
    return records[2] == null || JSON.parse(records[2]).tab === TAB_ID;
  }
  function unchanged(before) {
    const now = snapshot();
    return before.every((v, i) => v === now[i]);
  }
  // Idempotent even when only some records could be restored on a previous attempt.
  // Only known keys are ever written, and an unreadable journal stays available.
  function recoverSwap() {
    const raw = localStorage.getItem(JOURNAL_KEY);
    if (raw == null) return;
    const old = JSON.parse(raw);
    if (!Array.isArray(old) || old.length !== SWAP_KEYS.length || old.some(v => v !== null && typeof v !== 'string'))
      throw new Error('Cannot read the recovery copy.');
    for (const [i, key] of SWAP_KEYS.entries()) {
      if (localStorage.getItem(key) !== old[i]) putRecord(key, old[i]);
    }
    putRecord(JOURNAL_KEY, null);
  }
  function commitSwap(before, main, backup, name) {
    if (!ownsSnapshot(before) || !unchanged(before)) return false;
    const journal = JSON.stringify(before);
    putRecord(JOURNAL_KEY, journal);
    try {
      if (SWAP_KEYS.some((key, i) => localStorage.getItem(key) !== before[i])) {
        putRecord(JOURNAL_KEY, null);
        return false;
      }
      putRecord(OWNER_KEY, ownerRecord(name));
      putRecord(SAVE_KEY, main);
      putRecord(PREV_KEY, backup);
      putRecord(JOURNAL_KEY, null);
      return true;
    } catch (err) {
      recoverSwap();
      throw err;
    }
  }
  function finishCompanyChange() {
    ui.busy = null;
    // A delayed save may have fired while the dialog was preparing a copy.
    if (ui.deferredSave) {
      ui.deferredSave = false;
      if (ui.dirty && !ui.holdAutosave && !ui.recovery) markDirty();
    }
  }
  function replaceCompany(make, what) {
    if (ui.busy) return;
    if (!worthKeeping(s)) {
      make();
      return;
    }
    const old = s;
    const kept = keptCompanies(),
      out = kept.length >= KEPT_MOST ? kept[kept.length - 1] : null;
    const box = modal(
      `<h1>Put ${esc(old.companyName)} away?</h1><p class="lede">${esc(what)} takes the place of the company you are playing (${esc(Sim.dateStr(old))}). A copy of it is kept in this browser first, and Company › Your companies brings it back.</p>
    <p class="cap" id="rmsg">${out ? `<b>${KEPT_MOST} companies are kept already, so the oldest, ${esc(out.name)} (${esc(out.date)}), is deleted to make room.</b>` : `Up to ${KEPT_MOST} companies are kept besides the one you play.`} A save file is the safest copy.</p>
    <div class="mrow"><button id="rk" class="primary">Keep playing</button><button id="rd">Download save file</button><button id="ry">Put it away</button></div>`,
      'replace',
    );
    const btns = () => [...box.querySelectorAll('.mrow button')];
    box.querySelector('#rk').onclick = () => closeModal();
    box.querySelector('#rd').onclick = () => downloadSave();
    const go = box.querySelector('#ry');
    const active = () => s === old && ui.modal === 'replace' && box.querySelector('#ry') === go;
    go.onclick = async () => {
      if (ui.busy || !active()) return;
      ui.busy = 'replace';
      for (const b of btns()) b.disabled = true;
      const msg = box.querySelector('#rmsg');
      msg.textContent = `Keeping a copy of ${old.companyName}…`;
      let before, json;
      try {
        before = snapshot();
        if (!ownsSnapshot(before)) {
          closeModal();
          slotLost();
          return;
        }
        json = Sim.serialize(old);
        const copy = await verifiedCode(old, json);
        await exclusiveSave(() => {
          // Escape and backdrop clicks can cancel during compression or lock acquisition.
          if (!active()) return;
          if (!unchanged(before) || Sim.serialize(old) !== json) {
            closeModal();
            toast('warn', 'The company or saved copies changed. Please try again.');
            return;
          }
          putRecord(PREV_KEY, keptRecord([copy, ...keptIn(before[1])].slice(0, KEPT_MOST)));
          closeModal();
          ui.busy = null;
          make();
          toast('info', `${old.companyName} is kept. Company › Your companies brings it back.`);
        });
      } catch (err) {
        if (!active()) return;
        if (!before) {
          closeModal();
          warnStorage(err);
          return;
        }
        msg.textContent = `No copy of ${old.companyName} could be kept, so nothing has changed. Download a save file first, or go on without a copy.`;
        go.textContent = 'Go on without a copy';
        go.id = 'rn';
        for (const b of btns()) b.disabled = false;
        go.onclick = () => {
          if (s !== old || ui.modal !== 'replace' || ui.busy) return;
          closeModal();
          try {
            if (!unchanged(before)) {
              toast('warn', 'The saved companies changed. Please try again.');
              return;
            }
          } catch (e) {
            warnStorage(e);
            return;
          }
          make();
          toast('warn', `${old.companyName} was replaced with no copy kept.`);
        };
      } finally {
        finishCompanyChange();
      }
    };
  }
  // swaps a kept company with the one being played, which takes its place among those kept
  async function playKept(at) {
    if (ui.busy || ui.holdAutosave || ui.modal) return;
    const old = s;
    ui.busy = 'restore';
    try {
      const before = snapshot();
      if (!before[1]) return;
      if (!ownsSnapshot(before)) {
        slotLost();
        return;
      }
      const kept = keptIn(before[1]),
        v = kept[at],
        json = Sim.serialize(old);
      if (!v) return;
      const box = modal(
        '<h1>Restoring company</h1><p>Checking both saves…</p><div class="mrow"><button class="primary" id="stoprestore">Cancel</button></div>',
        'restore',
      );
      box.querySelector('#stoprestore').onclick = closeModal;
      let st,
        out = null;
      try {
        st = await readCode(v.code);
        if (ui.modal !== 'restore') return;
        if (worthKeeping(old)) out = await verifiedCode(old, json);
      } catch (err) {
        if (ui.modal === 'restore') loadFailed(err);
        return;
      }
      const main = Sim.serialize(st);
      await exclusiveSave(() => {
        if (ui.modal !== 'restore' || ui.holdAutosave || crash.shown) return;
        if (
          s !== old ||
          Sim.serialize(s) !== json ||
          !commitSwap(before, main, keptRecord([...(out ? [out] : []), ...kept.filter(x => x !== v)]), st.companyName)
        ) {
          toast('warn', 'The company or saved copies changed while checking them. Restore cancelled.');
          return;
        }
        closeModal();
        start(st, main);
        openPanel(null);
        toast(
          'good',
          out ? `${st.companyName} restored. ${out.name} is kept in its place.` : `${st.companyName} restored.`,
        );
      });
    } catch (err) {
      let pending = true;
      try {
        pending = localStorage.getItem(JOURNAL_KEY) != null;
      } catch (e) {
        /* storage inaccessible */
      }
      if (pending) {
        ui.holdAutosave = true;
        warnStorage(err, 'Restore interrupted. Saving is paused. Download your company and reload to retry recovery.');
      } else
        toast('bad', 'Restore could not finish. The company on screen is still open. Check storage and try again.');
    } finally {
      if (ui.modal === 'restore') closeModal();
      finishCompanyChange();
    }
  }
  function dropKept(at) {
    const v = keptCompanies()[at];
    if (!v || ui.busy) return;
    askFirst(
      `Delete ${v.name}?`,
      `The copy of it in this browser (${v.date}) is deleted for good.`,
      'Delete it',
      () => {
        try {
          const now = keptCompanies();
          if (!now[at] || now[at].code !== v.code) {
            toast('warn', 'The saved companies changed. Please try again.');
            return;
          }
          putRecord(PREV_KEY, keptRecord(now.filter((x, k) => k !== at)));
          toast('info', `${v.name} deleted.`);
        } catch (e) {
          warnStorage(e);
        }
        renderPanel(true);
      },
    );
  }
  // Counting visits is off until the player turns it on. The published page names the picture to load (scripts/site.mjs);
  // staging and copies played offline name none, and never ask. GitHub counts the loads: no cookie, and nothing about the
  // player is added to the request. The choice is kept as the day it was made, or '0' for no.
  const COUNT_KEY = 'wakeline-count',
    COUNTER = (document.querySelector('meta[name="visit-counter"]') || { content: '' }).content;
  const COUNT_TEXT =
    'Count my visits. Each time the game opens, your browser loads a one-pixel picture from GitHub, in the United States, and GitHub sees your internet address, as it does whenever it sends you this page. The maker sees only a total. The game plays the same either way, and you can change this at any time under Company. If you are under 16, leave it off or ask a parent.';
  let counted = false;
  function countChoice() {
    try {
      return localStorage.getItem(COUNT_KEY);
    } catch (e) {
      return null;
    }
  }
  function setCount(on) {
    try {
      localStorage.setItem(COUNT_KEY, on ? new Date().toISOString().slice(0, 10) : '0');
    } catch (e) {
      return; // storage blocked: a yes that cannot be kept, and so not taken back, is not acted on
    }
    countVisit();
  }
  function countVisit() {
    const yes = countChoice();
    if (!COUNTER || counted || !yes || yes === '0') return;
    counted = true; // once each time the page opens
    const img = new Image(1, 1);
    img.referrerPolicy = 'no-referrer';
    img.src = COUNTER;
  }
  const countBox = (id, on) =>
    COUNTER
      ? `<label class="chk"><input type="checkbox" id="${id}" ${on ? 'checked' : ''}><span>${COUNT_TEXT} <a href="${SITE}privacy.html" target="_blank" rel="noopener">Privacy</a></span></label>`
      : '';
  // everything the game keeps here, as one file: each entry under its own name, read as data where it is data
  function myData() {
    const out = { what: 'Everything Coastwise keeps in this browser', made: new Date().toISOString(), kept: {} };
    for (const store of [localStorage, sessionStorage])
      for (const k of Object.keys(store).sort()) {
        if (!k.startsWith('wakeline-')) continue;
        const v = store.getItem(k);
        try {
          out.kept[k] = JSON.parse(v);
        } catch (e) {
          out.kept[k] = v;
        }
      }
    return JSON.stringify(out, null, 1);
  }
  function downloadMyData() {
    autosave();
    try {
      downloadText('coastwise-my-data.json', myData());
    } catch (e) {
      warnStorage(e, 'The data could not be read: this browser blocks storage.');
    }
  }
  // Deletes everything the game keeps in this browser, and nothing another page on the same address keeps there. The page
  // then starts again from nothing; until it does, saving is held, or the company on screen would be written back.
  function wipeData() {
    if (ui.busy) return;
    askFirst(
      'Delete all Coastwise data?',
      'Every company in this browser, your best scores and your settings are deleted for good. Save files you downloaded are not touched.',
      'Delete everything',
      () => {
        ui.holdAutosave = true;
        clearTimeout(ui.saveTimer);
        ui.dirty = false;
        try {
          for (const store of [localStorage, sessionStorage])
            for (const k of Object.keys(store)) if (k.startsWith('wakeline-')) store.removeItem(k);
        } catch (e) {
          ui.holdAutosave = false;
          warnStorage(
            e,
            'The data could not be deleted: this browser blocks storage. Clear it in the browser settings.',
          );
          return;
        }
        location.reload();
      },
    );
  }
  // returns whether the company is now saved in this browser
  function autosave() {
    if (ui.busy) {
      ui.deferredSave = true;
      return false;
    }
    if (ui.recovery) return false; // after a crash: the last save from before it is kept until the player chooses (see showCrash)
    if (!Sim.healthy(s)) {
      if (!ui.badState) {
        ui.badState = true;
        toast(
          'bad',
          'Something has gone wrong with this company (its cash or date is not a number), so it was not saved over your last autosave. Download a save file, then load it again or go back to an earlier one.',
        );
      }
      return false;
    }
    let data;
    try {
      data = Sim.serialize(s);
    } catch (e) {
      console.error(e);
      return false;
    }
    // read it back first: a save the game could not open again must never replace the last one that opens
    try {
      Sim.deserialize(data);
    } catch (e) {
      console.error(e);
      if (!ui.unsaveable) {
        ui.unsaveable = true;
        toast(
          'bad',
          'This company could not be saved in a form the game can open again, so your last autosave was kept. Download a save file to keep a copy of it as it is.',
        );
      }
      return false;
    }
    ui.unsaveable = false;
    // this tab's own last good copy of its own company, kept in memory whether or not it may write the shared slot:
    // the crash screen offers it if a fresh save code cannot be made
    ui.lastGood = { json: data, name: s.companyName, date: Sim.dateStr(s) };
    if (ui.holdAutosave) return false; // unreadable save or pending recovery
    try {
      if (localStorage.getItem(JOURNAL_KEY) != null) return false;
      const owner = localStorage.getItem(OWNER_KEY);
      if (owner != null && JSON.parse(owner).tab !== TAB_ID) {
        slotLost();
        return false;
      }
      localStorage.setItem(SAVE_KEY, data);
      const ok = localStorage.getItem(SAVE_KEY) === data;
      if (ok) {
        storageWorks();
        ui.dirty = false;
        ui.savedAt = Date.now();
        showSavedAt();
      }
      return ok;
    } catch (e) {
      warnStorage(e);
      return false;
    }
  }
  // Besides the monthly autosave, a change the player makes (a build, a loan, an order, a sale) is saved a moment later,
  // and anything unsaved is written when the page is hidden or closed, so a paused game or a tab closed mid-month loses
  // nothing. Every write goes through autosave, with its checks: this tab must own the slot, no unreadable save may be
  // waiting, and the company must be whole.
  function markDirty() {
    if (!s || !ui.started) return;
    ui.dirty = true;
    clearTimeout(ui.saveTimer);
    ui.saveTimer = setTimeout(flushSave, 1500);
  }
  function flushSave() {
    clearTimeout(ui.saveTimer);
    if (s && ui.started && ui.dirty && !ui.unreadable) autosave();
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushSave();
  });
  addEventListener('pagehide', flushSave);
  // a player's click, tap or edit anywhere but the bare map may have changed the company; a tool used on the map is
  // counted by report below
  for (const t of ['click', 'change'])
    document.addEventListener(
      t,
      e => {
        if (e.isTrusted && e.target !== cv) markDirty();
      },
      true,
    );
  // the time is written into the Company panel in place: putting it in the panel's HTML would rebuild the panel at every
  // save, and with it a save code half typed into its box
  const showSavedAt = () => {
    const e = document.getElementById('savedat');
    if (e) e.textContent = savedText();
  };
  const savedText = () =>
    ui.savedAt
      ? `Last saved in this browser at ${new Date(ui.savedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}.`
      : 'Not saved in this browser yet.';
  // One save slot per browser, so it belongs to the tab that last started or loaded a company there. A tab that has
  // lost it (another tab started or loaded a company, even the same one) stops autosaving, so it can never write an
  // older company over a newer one, and says so, offering a save file or to take the slot back.
  function slotOwner() {
    try {
      return JSON.parse(localStorage.getItem(OWNER_KEY) || 'null');
    } catch (e) {
      return null;
    }
  }
  function ownSlot() {
    const o = slotOwner();
    return !o || o.tab === TAB_ID;
  }
  function ownerRecord(company) {
    return JSON.stringify({ tab: TAB_ID, company, at: Date.now() });
  }
  function takeSlot() {
    try {
      if (localStorage.getItem(JOURNAL_KEY) != null) return false;
      putRecord(OWNER_KEY, ownerRecord(s ? s.companyName : ''));
    } catch (e) {
      warnStorage(e);
      return false;
    }
    ui.slotLost = false;
    const n = document.getElementById('slotnote');
    if (n) n.remove();
    return true;
  }
  function slotLost() {
    if (ui.slotLost) return;
    ui.slotLost = true;
    const o = slotOwner(),
      n = document.createElement('div');
    n.id = 'slotnote';
    n.className = 'toast warn';
    n.setAttribute('role', 'alert');
    n.innerHTML = `<span>Another tab ${o && o.company ? 'opened ' + esc(o.company) : 'opened a company'} and now saves to this browser, so this tab has stopped autosaving. Keep this company with a save file, or save it here instead (the other tab will stop).</span>
    <span class="row"><button class="mini" id="slotdl">Download save file</button><button class="mini" id="slottake">Save this one here</button></span>`;
    $('#toasts').prepend(n);
    n.querySelector('#slotdl').onclick = () => downloadSave();
    n.querySelector('#slottake').onclick = () => {
      if (takeSlot() && autosave()) toast('good', 'This company is saved in this browser again.');
    };
  }
  window.addEventListener('storage', e => {
    if (!R) return;
    if (e.key === OWNER_KEY && s && !ownSlot()) slotLost();
    // another tab wrote the slot while this tab owns it (it checked ownership just before this tab took over): put this
    // tab's company back at once, so an interleaved write can never leave the older company in the slot
    if (e.key === SAVE_KEY && s && ownSlot() && !ui.holdAutosave && e.newValue != null) autosave();
  });
  // The autosave, if there is one. A save that cannot be opened (made by a newer version, say) is never lost: it stays
  // in the autosave slot, untouched, until the player chooses to start a new company, and it is also copied to a slot
  // of its own when there is room. Closing the page instead leaves it where a newer version will find it.
  const UNREADABLE_KEY = 'wakeline-save-unreadable';
  function loadAutosave() {
    let t = null,
      key = null;
    try {
      for (const k of [
        SAVE_KEY,
        localStorage.getItem('wakeline-size') === '160' ? 'wakeline-save-v1-160' : 'wakeline-save-v1',
        'wakeline-save-v1',
      ]) {
        t = localStorage.getItem(k);
        if (t) {
          key = k;
          break;
        }
      }
    } catch (e) {
      return null;
    }
    if (!t) return null;
    // a save that reads but stops the game in its first month is treated like one that does not read: kept aside, never
    // played over (its company would crash, then the next autosave would replace the last good copy)
    try {
      const s = Sim.deserialize(t);
      Sim.dryRun(t);
      return s;
    } catch (e) {
      ui.unreadable = { text: t, key, msg: e.message, kept: null };
      ui.holdAutosave = true;
      try {
        const slots = [UNREADABLE_KEY, ...[2, 3, 4, 5, 6, 7, 8, 9].map(n => UNREADABLE_KEY + '-' + n)];
        const k = slots.find(k => localStorage.getItem(k) === t) || slots.find(k => localStorage.getItem(k) == null);
        if (k) {
          if (localStorage.getItem(k) !== t) localStorage.setItem(k, t);
          ui.unreadable.kept = k;
        }
      } catch (e2) {
        /* no room for a copy: the dialog offers a download first */
      }
      // with every recovery slot taken by other saves, none is replaced: the dialog offers a download first
      return null;
    }
  }
  function showUnreadable() {
    const u = ui.unreadable;
    const box = modal(
      `<h1>Your saved company could not be opened</h1><p class="lede">${esc(u.msg)}</p>
    <p>Nothing has been overwritten. ${u.kept ? 'A copy is also kept in this browser apart from the autosave, and you can download it as a save file. If you close the page now, the next version of Coastwise will find it where it was.' : 'This browser has no room for a second copy (or its recovery slots already hold other saves), so download it before starting a new company, or close the page and open it with a newer version of Coastwise.'}</p>
    ${u.kept ? '' : '<p class="cap"><label><input type="checkbox" id="uk-ok"> I have the downloaded file, or I don\'t need this company. Starting a new company replaces the only copy in this browser.</label></p>'}
    <div class="mrow"><button id="uk-dl"${u.kept ? '' : ' class="primary"'}>Download the saved company</button><button id="uk-new"${u.kept ? ' class="primary"' : ' disabled'}>${u.kept ? 'Start a new company' : 'Start without it (the autosave will replace it)'}</button></div>
`,
      'unreadable',
    );
    // A browser does not say whether a download finished or was cancelled, so asking for one changes nothing here:
    // without a copy in this browser, replacing the save waits for the player to say they have the file.
    box.querySelector('#uk-dl').onclick = () => {
      downloadText(`coastwise-unopened-${stamp()}.txt`, u.text);
      toast(
        'info',
        u.kept
          ? 'Download requested. A copy is also kept in this browser.'
          : 'Download requested. Check that the file arrived before starting a new company: this browser has no other copy.',
      );
    };
    const ok = box.querySelector('#uk-ok'),
      go = box.querySelector('#uk-new');
    if (ok)
      ok.onchange = () => {
        go.disabled = !ok.checked;
      };
    go.onclick = () => {
      if (!u.kept && !(ok && ok.checked)) return;
      ui.holdAutosave = false;
      ui.unreadable = null;
      if (takeSlot()) autosave();
      showWelcome('first');
    };
  }

  // ---------------------------------------------------------------- modals
  function modal(html, name) {
    ui.modal = name;
    const m = $('#modal');
    m.hidden = false;
    const box = m.querySelector('.box');
    box.innerHTML = html;
    box.setAttribute('aria-label', (box.querySelector('h1') || box).textContent);
    syncInert();
    focusModal();
    return m.querySelector('.box');
  }
  // Something that costs a lot and cannot be taken back asks first. The first button keeps things as they are.
  function askFirst(title, text, yes, fn) {
    const box = modal(
      `<h1>${esc(title)}</h1><p class="lede">${esc(text)}</p><div class="mrow"><button id="ano" class="primary">Go back</button><button id="ayes">${esc(yes)}</button></div>`,
      'ask',
    );
    box.querySelector('#ano').onclick = () => closeModal();
    box.querySelector('#ayes').onclick = () => {
      closeModal();
      fn();
    };
  }
  function focusModal() {
    const m = $('#modal'),
      first =
        m.querySelector('.box .primary:not([disabled])') ||
        m.querySelector('.box button:not([disabled]), .box input, .box select');
    if (first) first.focus({ preventScroll: true });
  }
  // While a dialog is open, the page behind it can be neither clicked nor reached with the keyboard. Dialogs are closed
  // in several places by hiding #modal, so this follows that attribute rather than each caller.
  function syncInert() {
    const cr = document.getElementById('crash'),
      crashed = !!cr && !cr.hidden,
      open = crashed || !$('#modal').hidden;
    for (const el of document.body.children)
      if (el.tagName !== 'SCRIPT' && el.tagName !== 'STYLE') el.inert = crashed ? el !== cr : open && el.id !== 'modal';
  }
  new MutationObserver(syncInert).observe($('#modal'), { attributes: true, attributeFilter: ['hidden'] });
  document.addEventListener('keydown', e => {
    // Tab and Shift+Tab go round the dialog's own controls
    if (e.key !== 'Tab' || $('#modal').hidden) return;
    const f = [...$('#modal').querySelectorAll('button, input, select, textarea, a[href]')].filter(
      x => !x.disabled && x.getClientRects().length,
    );
    if (!f.length) return;
    const i = f.indexOf(document.activeElement);
    if (e.shiftKey && i <= 0) {
      e.preventDefault();
      f[f.length - 1].focus();
    } else if (!e.shiftKey && (i === -1 || i === f.length - 1)) {
      e.preventDefault();
      f[0].focus();
    }
  });
  // the game-over dialog and the unreadable-save dialog only close through their own buttons: behind the second, a
  // company would run with autosave held, and its progress would be lost on reload
  function closeModal() {
    if (ui.modal === 'over' || ui.modal === 'unreadable' || ui.modal === 'glost') return;
    ui.modal = null;
    $('#modal').hidden = true;
  }
  // mode 'first': a fresh company nobody has played yet; 'continue': a saved company is waiting, and other companies
  // start from New sea, which says what happens to the autosave; 'help': opened from the Company menu, only closes
  function showWelcome(mode) {
    const ask = mode !== 'help' && countChoice() == null; // asked once: Company has it from then on
    const box = modal(
      `<h1>Coastwise</h1>
    <p class="lede">You run a shipping line on a coast of islands, rivers and lakes, starting in January 2026 with $250,000. For the first two years starter ships cost 40% less, running costs are 30% lower, loans are interest-free and the bank won't foreclose.</p>
    <ol class="qs">
      <li>The First steps card in the top left marks where to build and names the ships to buy; following it gives you two routes that make money. To plan your own, find two towns on the same water. Hovering over the sea shows its depth: small craft need 0.6, coastal ships 2.0 and big ships 5.0. Depths are given at low tide.</li>
      <li>Build a passenger terminal by each town and a shipyard on the same water. The white tile marks the berth, and its depth decides which ships can call.</li>
      <li>In the dock at the bottom, click Routes and pick a ship. Click the terminals in order on the map, then click "Open route + buy ship".</li>
      <li>Cargo works the same way. Ore and timber go to the factory, stone to the cement works, fish to the cannery and oil to the refinery; towns take what those make. Longer and faster trips pay more. Fish loses value after 6 days on board, 2% a day, but always pays at least a quarter of its price.</li>
      <li>Towns and industries you serve grow. Dredge channels or add berths when ships start queuing, and borrow from the bank if cash runs short.</li>
      <li>After two years rival lines arrive. They pay the dock fee you set in Finance to use your terminals, or build terminals of their own. Bigger lines follow as your company grows.</li>
      <li>Towns keep count of the harbour board requests you miss. From the third year, a town that reaches three turns to piracy: its boats raid loaded cargo ships and hold them for a price, and it sends out more each year. Coast guard ships, in the dock, sink them and guard ships nearby (tenders fail half the time, cutters one time in five, patrol boats never); meeting the town's requests wins it back. Its people also stay off your ships until then.</li>
 <li>From the fourth year shareholders expect growth: more carried than before, or money put into ships, ports and land. A company that stands still pays them dividends, then loses its place.</li>
      <li>The greyed land around your coast is for sale in the Land panel, from $250,000 a region. Your ships can already sail there; buying a region lets you build in it.</li>
    </ol>
    ${mode === 'help' ? `<div class="ctls">${controlsHtml()}</div>` : `<p class="cap">${TOUCH ? 'The Controls button on the First steps card lists every gesture.' : 'Space pauses. H lists every key and mouse button, any time.'}</p>`}
    ${mode === 'first' ? '<p class="cap">Sandbox: unlimited money, every ship unlocked and no foreclosure.</p>' : ''}
    ${ask ? countBox('wcount', false) : ''}
    <div class="mrow">${mode === 'help' ? '<button id="wc" class="primary">Back to company</button>' : mode === 'started' ? '<button id="wc" class="primary">Set sail</button>' : mode === 'continue' ? '<button id="wn">Start a different company…</button><button id="wc" class="primary">Continue your company</button>' : '<button id="ws">Sandbox instead</button><button id="wc" class="primary">Set sail</button>'}</div>
`,
      'welcome',
    );
    const choose = () => {
      const c = box.querySelector('#wcount');
      if (c) setCount(c.checked);
    };
    const ws = box.querySelector('#ws');
    if (ws)
      ws.onclick = () => {
        choose();
        start(Sim.create((Math.random() * 1e6) | 0, newOpts({ sandbox: true })));
        ui.modal = null;
        $('#modal').hidden = true;
        toast('info', 'Sandbox company: unlimited money and every ship unlocked.');
      };
    box.querySelector('#wc').onclick = () => {
      choose();
      ui.modal = null;
      $('#modal').hidden = true;
    };
    const wn = box.querySelector('#wn');
    if (wn)
      wn.onclick = () => {
        choose();
        ui.modal = null;
        $('#modal').hidden = true;
        openPanel('menu');
      }; // New sea explains what happens to the autosave
  }
  function showOver() {
    const E = s.ending || { kind: 'bank' },
      name = esc(s.companyName),
      y = Math.floor(s.month / 12),
      mo = s.month % 12,
      plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
    const carried = `It delivered ${s.delivered.toLocaleString('en-US')} units in ${[y ? plural(y, 'year') : '', mo || !y ? plural(mo, 'month') : ''].filter(Boolean).join(' and ')}.`;
    let body;
    if (E.kind === 'retired') {
      const sc = ui.retiredScore || Sim.scoreOf(s);
      ui.retiredScore = null;
      const list =
        s.scoreKept || s.edited
          ? bestScores()
          : keepScore({
              score: E.score != null ? E.score : sc.total,
              name: s.companyName,
              coast: (Sim.COASTS[s.coast] || {}).name || s.coast || '',
              date: Sim.dateStr(s),
            });
      s.scoreKept = true;
      autosave();
      const note = s.edited
        ? '<p class="cap">This company was opened from a save changed outside the game, so its score is not listed below.</p>'
        : '';
      body = `<h1>You retire</h1><p class="lede">You hand ${name} to new owners in ${esc(Sim.dateStr(s))}. ${carried}</p>${scoreTable(sc)}${note}<h3>Best scores in this browser</h3>${list.length ? bestTable(list) : '<p class="cap">None yet.</p>'}`;
    } else if (E.kind === 'takeover')
      body = `<h1>Bought out</h1><p class="lede">${esc(E.name || 'A rival line')} has bought out the shareholders of ${name}. Rival lines carried three quarters of the trade for two years running. ${carried}</p>`;
    else if (E.kind === 'revolt')
      body = `<h1>Voted out</h1><p class="lede">After ${E.flat ? 'eight years without growth' : 'five losing years in a row'}, the shareholders of ${name} have replaced you. ${carried}</p>`;
    else
      body = `<h1>The bank has the fleet</h1><p class="lede">${name} spent three months in the red by more than the bank would lend. ${carried}</p>`;
    const box = modal(
      `${body}<div class="mrow"><button id="bn" class="primary">Start a new company</button></div>`,
      'over',
    );
    box.querySelector('#bn').onclick = () => {
      ui.modal = null;
      start(Sim.create((Math.random() * 1e6) | 0, newOpts()));
      $('#modal').hidden = true;
    };
  }
  $('#modal').addEventListener('click', e => {
    if (e.target.id === 'modal') {
      closeModal();
      if (ui.modal) focusModal();
    }
  }); // a dialog that stays keeps the focus

  // ---------------------------------------------------------------- overlays
  $('#undo').onclick = undoLast;
  $('#ovl').addEventListener('change', e => setOverlay(e.target.value || null));
  function routeProfitColor(r) {
    const v = r.yearProfit,
      m = Math.min(1, Math.abs(v) / 20000);
    // colour-blind-safe: blue makes money, red loses it, deeper with size
    return v >= 0
      ? [0.45 - 0.18 * m, 0.6 - 0.14 * m, 0.8 - 0.1 * m, 1]
      : [0.85 - 0.01 * m, 0.4 - 0.21 * m, 0.3 - 0.15 * m, 1];
  }
  function setOverlay(o) {
    $('#ovl').value = o || '';
    let paint = null;
    const lg = $('#legend');
    if (o === 'catchment') {
      paint = new Map();
      for (const t of s.terms) {
        if (t.builtin || t.type === 'depot') continue;
        const r = BUILD[t.type].radius,
          col = t.type === 'paxterm' ? 'rgba(0,114,178,0.35)' : 'rgba(230,159,0,0.4)';
        for (let dy = -r; dy <= r; dy++)
          for (let dx = -r; dx <= r; dx++) {
            const x = t.x + dx,
              y = t.y + dy;
            if (Sim.inMap(x, y)) paint.set(y * N + x, col);
          }
      }
      lg.hidden = false;
      lg.innerHTML =
        '<b>Catchment</b><span class="k" style="background:#0072b2"></span>passenger terminals <span class="k" style="background:#e69f00"></span>cargo terminals';
    } else if (o === 'demand') {
      paint = new Map();
      const mark = (o2, ok) => {
        const r = o2.kind === 'town' ? Sim.townRadius(o2) : 1;
        for (let dy = -r; dy <= r; dy++)
          for (let dx = -r; dx <= r; dx++) {
            const x = o2.x + dx,
              y = o2.y + dy;
            if (Sim.inMap(x, y) && s.depth[y * N + x] < 0.2)
              paint.set(y * N + x, ok ? 'rgba(69,117,180,0.5)' : 'rgba(215,48,39,0.45)');
          }
      };
      for (const t of s.towns) mark(t, (t.lastMovedPax || 0) > 0);
      for (const o2 of s.inds)
        mark(o2, IND[o2.type].base ? o2.lastMoved > 0 : Object.keys(o2.lastReceived || {}).length > 0);
      lg.hidden = false;
      lg.innerHTML =
        '<b>Who is served</b><span class="k" style="background:#4575b4"></span>shipping last month <span class="k" style="background:#d73027"></span>not yet';
    } else if (o === 'chains') {
      const links = Sim.chainLinks(s);
      R.extraLines = links.map(l => {
        const pts = [],
          h = Math.min(4, 0.6 + Math.hypot(l.bx - l.ax, l.by - l.ay) * 0.08);
        for (let k = 0; k <= 12; k++) {
          const u = k / 12;
          pts.push(l.ax + (l.bx - l.ax) * u, 0.4 + Math.sin(u * Math.PI) * h, l.ay + (l.by - l.ay) * u);
        }
        return { pts: new Float32Array(pts), col: [...hex(CARGO[l.c].color), l.served ? 1 : 0.55] };
      });
      lg.hidden = false;
      lg.innerHTML =
        '<b>Supply chains</b> producer to buyer, coloured by cargo: bright where one of your routes with ships can carry it (where its stop orders allow), faint where none does yet (the two nearest buyers shown)';
    } else if (o === 'coast') {
      paint = new Map();
      // bigger tides up the inlets, purple; dredged water silting, amber; shore guarded by a seawall, green; shore the
      // sea will take, red
      for (let i = 0; i < N * N; i++) {
        if (s.depth[i] > 0.2) {
          const a = Sim.ampAt(s, i);
          if (a > 1.1) paint.set(i, `rgba(118,42,131,${Math.min(0.55, (a - 1) * 0.45).toFixed(2)})`);
          if (s.dredged[i] && Sim.coastalOn(s, 'silt')) paint.set(i, 'rgba(240,200,60,0.6)');
        } else if (Sim.isProtected(s, i % N, (i / N) | 0)) paint.set(i, 'rgba(26,152,80,0.55)');
      }
      for (const e of s.erode || []) paint.set(e.i, 'rgba(215,48,39,0.75)');
      lg.hidden = false;
      lg.innerHTML = `<b>Coastal change</b><span class="k" style="background:#d73027"></span>shore the sea takes next January <span class="k" style="background:#1a9850"></span>guarded by a seawall <span class="k" style="background:#f0c83c"></span>dredged, silting <span class="k" style="background:#762a83"></span>bigger tides${Sim.coastalOn(s, 'erosion') ? (s.month < Sim.ERODE_FROM ? ` · erosion starts in ${Sim.dateStr({ month: Sim.ERODE_FROM })}` : '') : ' · no erosion in this company'}`;
    } else if (o === 'depth') {
      lg.hidden = false;
      lg.innerHTML =
        '<b>Depth</b><span class="k" style="background:#d98c59"></span>too shallow <span class="k" style="background:#73d9c7"></span>small craft <span class="k" style="background:#338cd9"></span>coastal ships <span class="k" style="background:#14337f"></span>big ships';
    } else if (o === 'profit') {
      lg.hidden = false;
      lg.innerHTML =
        '<b>Route profit</b> this year\'s pace: <span class="k" style="background:#4575b4"></span>making money <span class="k" style="background:#d73027"></span>losing money';
    } else lg.hidden = true;
    if (o !== 'chains') R.extraLines = null;
    R.setOverlay(s, o, paint);
    R.lineSig = '';
    syncLines();
  }

  // ---------------------------------------------------------------- labels over the map
  function updateLabels() {
    if (s.regions && (!ui.regionCache || ui.regionCacheFor !== s)) {
      ui.regionCache = Object.fromEntries(Sim.REGION_GRID.map(id => [id, { name: Sim.regionName(s, id) }]));
      ui.regionCacheFor = s;
    }
    const layer = $('#labels'),
      seen = new Set(),
      far = R.cam.dist > 70;
    const put = (key, x, y, z, html, cls) => {
      const p = R.project(x, y, z);
      seen.add(key);
      let el = ui.labels.get(key);
      if (!el) {
        el = document.createElement(cls === 'region' ? 'button' : 'div');
        if (cls !== 'region') el.setAttribute('aria-hidden', 'true');
        else {
          el.type = 'button';
          el.tabIndex = -1; // the Land panel lists the same regions, without two dozen stops on the way to the menus
        }
        layer.appendChild(el);
        ui.labels.set(key, el);
      }
      const want = 'lbl ' + (cls || '');
      if (el.className !== want) el.className = want; // a region bought: its towns stop looking far away
      if (!p || p.x < -50 || p.y < -50 || p.x > innerWidth + 50 || p.y > innerHeight + 50) {
        el.hidden = true;
        return;
      }
      el.hidden = false;
      if (el.dataset.h !== html) {
        el.innerHTML = html;
        el.dataset.h = html;
      }
      el.style.transform = `translate(${p.x}px,${p.y}px) translate(-50%,-100%)`;
      el.style.opacity = Math.max(0.35, Math.min(1, 90 / p.d));
    };
    // first steps: where to build
    const gn = s.guide && s.guide.hidden ? null : Sim.guideNext(s),
      marks = gn && gn.at ? gn.at(s) : []; // no marks while the card is hidden
    marks.forEach(([x, y], k) => {
      if (!s.terms.some(t => t.x === x && t.y === y))
        put(
          'g' + k,
          x + 0.5,
          Math.max(0, Sim.heightAt(s, x + 0.5, y + 0.5)) + 0.6,
          y + 0.5,
          gn.id === 'yard' ||
            (gn.id === 'cterms' && s.suggest.cargo && x === s.suggest.cargo.yx && y === s.suggest.cargo.yy)
            ? 'Shipyard here'
            : 'Build here',
          'guide',
        );
    });
    for (const t of s.towns)
      put(
        't' + t.id,
        t.x + 0.5,
        Math.max(0, Sim.heightAt(s, t.x + 0.5, t.y + 0.5)) + 1.3,
        t.y + 0.5,
        `${esc(t.name)}<small>${t.pop.toLocaleString('en-US')}</small>`,
        s.regions && !Sim.owns(s, t.x, t.y) ? 'away' : '',
      );
    // regions for sale, clickable, from far enough out to see them
    if (s.regions && R.cam.dist > 45)
      for (const id of Sim.REGION_GRID) {
        if (s.regions.owned.includes(id)) continue;
        const r = Sim.regionRect(id),
          info = ui.regionCache && ui.regionCache[id];
        const nm = info ? info.name : id,
          cx = (r.x0 + r.x1) / 2,
          cy = (r.y0 + r.y1) / 2;
        put('r' + id, cx, 4, cy, `${esc(nm)}<small>${money(Sim.landPrice(s))} · click to see</small>`, 'region');
        const el = ui.labels.get('r' + id),
          say = `${nm}: for sale, ${money(Sim.landPrice(s))}. Open the Land panel`;
        if (el && el.getAttribute('aria-label') !== say) el.setAttribute('aria-label', say);
        if (el && !el.onclick) {
          el.dataset.region = id;
          el.onclick = () => {
            ui.landSel = id;
            openPanel('land');
          };
        }
      }
    if (!far) {
      for (const o of s.inds)
        put(
          'i' + o.id,
          o.x + 0.5,
          Math.max(0.8, Sim.heightAt(s, o.x + 0.5, o.y + 0.5)) + 1.2,
          o.y + 0.5,
          esc(IND[o.type].name),
          'ind',
        );
      if (R.cam.dist < 40)
        for (const t of s.terms)
          if (!t.builtin)
            put(
              'm' + t.id,
              t.x + 0.5,
              Math.max(0, Sim.heightAt(s, t.x + 0.5, t.y + 0.5)) + 0.9,
              t.y + 0.5,
              esc(t.name),
              'term',
            );
      // queues and holds stay visible from further out, because they are problems to fix
      for (const t of s.terms)
        if (t.queue && t.queue.length)
          put(
            'q' + t.id,
            (t.berth % N) + 0.5,
            1.6,
            ((t.berth / N) | 0) + 0.5,
            `${t.queue.length} waiting for a berth`,
            'warn',
          );
      for (const sh of s.ships)
        if (sh.hold === 'tide' || sh.hold === 'ice' || sh.hold === 'lock' || sh.state === 'aground')
          put(
            'h' + sh.id,
            sh.x,
            1.2,
            sh.y,
            sh.state === 'aground'
              ? 'Aground'
              : sh.hold === 'tide'
                ? 'Waiting for the tide'
                : sh.hold === 'ice'
                  ? 'Frozen in'
                  : 'Waiting at the lock',
            'hold',
          );
      for (const lk of s.locks || [])
        if (R.cam.dist < 55)
          put(
            'k' + lk.id,
            lk.x + 0.5,
            1.1,
            lk.y + 0.5,
            esc(lk.name) + (lk.queue.length ? `<small>${lk.queue.length} waiting</small>` : ''),
            'term',
          );
    }
    for (const [k, el] of ui.labels)
      if (!seen.has(k)) {
        el.remove();
        ui.labels.delete(k);
      }
  }

  // ---------------------------------------------------------------- sound: synthesised in the browser, no audio files
  // Interface sounds for builds, errors and good or bad news, plus ambient beds (made from filtered noise) that follow
  // the camera and the weather. Starts on the first click or key press, because browsers block sound until then.
  // Each kind of sound has a level and a switch of its own, under one master volume and one mute.
  const CHANNELS = {
    sea: { name: 'Sea', what: 'waves, louder near the water' },
    weather: { name: 'Wind and rain', what: 'loudest in a storm' },
    birds: { name: 'Birds', what: 'in fair weather, spring to autumn' },
    ui: { name: 'Buttons and news', what: 'clicks, warnings, good and bad news' },
  };
  const BED_CHANNEL = { surf: 'sea', rain: 'weather', wind: 'weather' };
  const audio = { ctx: null, master: null, vol: 0.5, muted: false, amb: {}, ch: {}, bus: {} };
  for (const k in CHANNELS) audio.ch[k] = { vol: 1, on: true };
  try {
    const v = JSON.parse(localStorage.getItem('wakeline-sound') || 'null'),
      level = (x, or) => (typeof x === 'number' && isFinite(x) ? clamp(x, 0, 1) : or);
    if (v) {
      audio.vol = level(v.vol, 0.5);
      audio.muted = !!v.muted;
      for (const k in CHANNELS) {
        const c = (v.ch && v.ch[k]) || {}; // a setting kept by an older version has none: all on
        audio.ch[k] = { vol: level(c.vol, 1), on: c.on !== false };
      }
    }
  } catch (e) {
    /* storage blocked */
  }
  const chGain = k => (audio.ch[k].on ? audio.ch[k].vol : 0);
  function audioInit() {
    if (audio.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      audio.ctx = new AC();
    } catch (e) {
      return;
    }
    const c = audio.ctx;
    audio.master = c.createGain();
    audio.master.gain.value = audio.muted ? 0 : audio.vol;
    audio.master.connect(c.destination);
    for (const k in CHANNELS) {
      const g = (audio.bus[k] = c.createGain());
      g.gain.value = chGain(k);
      g.connect(audio.master);
    }
    const buf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate),
      d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const bed = (to, type, freq, q) => {
      const src = c.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const f = c.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      f.Q.value = q;
      const g = c.createGain();
      g.gain.value = 0;
      src.connect(f);
      f.connect(g);
      g.connect(audio.bus[to]);
      src.start();
      return { g, f };
    };
    for (const [k, type, freq, q] of WAKELINE_BEDS) audio.amb[k] = bed(BED_CHANNEL[k], type, freq, q);
  }
  const AUDIO_EVENTS = ['pointerdown', 'touchend', 'click', 'keydown'];
  function unlockAudio() {
    audioInit();
    if (!audio.ctx) return;
    if (audio.ctx.state === 'suspended')
      audio.ctx.resume().then(
        () => {
          if (audio.ctx.state === 'running')
            for (const n of AUDIO_EVENTS) window.removeEventListener(n, unlockAudio, true);
        },
        () => {},
      );
    else if (audio.ctx.state === 'running')
      for (const n of AUDIO_EVENTS) window.removeEventListener(n, unlockAudio, true);
  }
  for (const n of AUDIO_EVENTS) window.addEventListener(n, unlockAudio, true);
  function blip(freq, dur, type, vol, slide, delay, to = 'ui') {
    const c = audio.ctx;
    if (!c || audio.muted || !chGain(to)) return;
    const t0 = c.currentTime + (delay || 0),
      o = c.createOscillator(),
      g = c.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t0);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol || 0.12, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g);
    g.connect(audio.bus[to]);
    o.start(t0);
    o.stop(t0 + dur + 0.05);
  }
  const SFX = {
    ok: () => {
      blip(660, 0.08, 'triangle', 0.1);
      blip(990, 0.1, 'triangle', 0.08, 0, 0.06);
    },
    err: () => blip(240, 0.16, 'square', 0.05, 170),
    good: () => {
      blip(523, 0.1, 'sine', 0.1);
      blip(659, 0.1, 'sine', 0.1, 0, 0.09);
      blip(784, 0.16, 'sine', 0.1, 0, 0.18);
    },
    bad: () => blip(330, 0.32, 'sawtooth', 0.04, 190),
  };
  function sfx(k) {
    if (audio.ctx && !audio.muted && SFX[k]) SFX[k]();
  }
  function chirp(base) {
    for (let k = 0, n = 2 + ((Math.random() * 3) | 0); k < n; k++)
      blip(base * (1 + Math.random() * 0.25), 0.07, 'sine', 0.025, base * 1.35, k * 0.11, 'birds');
  }
  function setVolume(v, muted) {
    audio.vol = v;
    audio.muted = muted;
    if (audio.master) audio.master.gain.value = muted ? 0 : v;
    keepSound();
  }
  function setChannel(k, vol, on) {
    audio.ch[k] = { vol, on };
    if (audio.bus[k]) audio.bus[k].gain.value = chGain(k);
    keepSound();
  }
  function keepSound() {
    showSound();
    try {
      localStorage.setItem('wakeline-sound', JSON.stringify({ vol: audio.vol, muted: audio.muted, ch: audio.ch }));
    } catch (e) {
      /* storage blocked */
    }
  }
  function muteAll(m) {
    setVolume(audio.vol, m);
    toast('info', m ? 'Sound off. Press M, or the speaker, for sound.' : 'Sound on.');
    if (ui.panel === 'sound') renderPanel(true);
  }
  // the speaker beside the speed buttons is crossed out while there is nothing to hear
  function showSound() {
    const off = audio.muted || !audio.vol,
      b = $('#sound');
    b.classList.toggle('off', off);
    b.setAttribute('aria-label', off ? 'Sound settings (sound is off)' : 'Sound settings');
  }
  showSound();
  function ambience(dt) {
    if (!audio.ctx || audio.muted || audio.ctx.state !== 'running') return;
    const a = wakelineAmbience();
    for (const k in audio.amb) {
      const g = audio.amb[k].g.gain,
        tgt = a[k] || 0;
      g.value += (tgt - g.value) * Math.min(1, dt * 1.5);
    }
    if (a.birds && Math.random() < dt * a.birds) chirp(a.birdPitch || 2600);
  }
  function soundPanel() {
    const slider = (id, v, off, label) =>
      `<input type="range" ${id} min="0" max="100" value="${Math.round(v * 100)}" aria-label="${esc(label)}" ${off ? 'disabled' : ''}>`;
    return `<h2>Sound</h2>
    <div class="row"><label class="field inline" style="flex:1">Volume ${slider('id="vol"', audio.vol, false, 'Volume of everything')}</label>
    <label class="field inline"><input type="checkbox" id="mute" ${audio.muted ? 'checked' : ''}> Mute all</label></div>
    <table class="mixer"><tbody>${Object.entries(CHANNELS)
      .map(([k, C]) => {
        const c = audio.ch[k];
        return `<tr><td><label class="chk"><input type="checkbox" data-chon="${k}" ${c.on ? 'checked' : ''}><span>${C.name}<small class="block">${C.what}</small></span></label></td><td>${slider(`data-chvol="${k}"`, c.vol, !c.on, C.name + ' volume')}</td></tr>`;
      })
      .join('')}</tbody></table>
    <p class="cap">${TOUCH ? '' : 'M turns all sound off and on. '}The game has no music.</p>`;
  }
  soundPanel.wire = p => {
    const v = p.querySelector('#vol'),
      m = p.querySelector('#mute');
    v.oninput = () => setVolume(v.value / 100, m.checked);
    m.onchange = () => {
      setVolume(v.value / 100, m.checked);
      if (!m.checked) sfx('ok');
    };
    for (const k in CHANNELS) {
      const on = p.querySelector(`[data-chon="${k}"]`),
        lv = p.querySelector(`[data-chvol="${k}"]`),
        set = () => {
          setChannel(k, lv.value / 100, on.checked);
          lv.disabled = !on.checked;
        };
      on.onchange = set;
      lv.oninput = set;
      if (k === 'ui') lv.onchange = () => sfx('ok'); // the only one that is not already playing
    }
  };

  const WAKELINE_BEDS = [
    ['surf', 'lowpass', 520, 0.6],
    ['rain', 'bandpass', 4200, 0.4],
    ['wind', 'bandpass', 700, 0.6],
  ];
  function wakelineAmbience() {
    const zf = clamp(1 - (R.cam.dist - 10) / 120, 0.15, 1),
      sea = s.depth[clamp(Math.round(R.cam.z), 0, N - 1) * N + clamp(Math.round(R.cam.x), 0, N - 1)] > 0.2;
    return {
      surf: (sea ? 0.16 : 0.08) * zf + 0.03,
      rain: s.storm > 0 ? 0.2 : 0,
      wind: s.storm > 0 ? 0.14 : 0.03,
      birds: !ui.paused && !s.storm && Sim.season(s) !== 0 ? 0.35 * zf : 0,
      birdPitch: 1500,
    };
  }
  // Every key, mouse button and gesture: the first card of First steps, the Controls list (H) and the help all show
  // these. The first word is what tried() is told when a player uses one, to tick it on the card.
  const CONTROLS = {
    Mouse: [
      ['m-left', 'Left click', 'Use the tool, or open what is there'],
      ['m-drag', 'Left drag', 'Mark an area to dredge or build up'],
      ['m-right', 'Right drag', 'Turn and tilt the view'],
      ['m-middle', 'Middle drag', 'Move the map'],
      ['m-wheel', 'Wheel', 'Zoom in and out'],
    ],
    Keyboard: [
      ['k-space', 'Space', 'Pause, and carry on'],
      ['k-speed', '1 2 3', 'Speed 1×, 2×, 4×'],
      ['k-pan', 'W A S D, arrows', 'Move the map'],
      ['k-turn', 'Q E', 'Turn the view'],
      ['k-tilt', 'R F', 'Tilt the view'],
      ['k-enter', 'Enter', 'Open the route you are drawing'],
      ['k-b', 'B', 'Demolish tool'],
      ['k-esc', 'Esc', 'Tool away, then panel closed'],
      ['k-undo', /Mac|iP(hone|ad)/.test(navigator.platform) ? '⌘ Z' : 'Ctrl+Z', 'Undo, for ten days after'],
      ['k-m', 'M', 'All sound off, and on'],
      ['k-h', 'H or ?', 'This list'],
      ['k-f3', 'F3', 'Performance overlay'],
      ['k-map', 'Tab to the map', 'Then arrows move a cursor and Enter clicks'],
    ],
  };
  const TOUCH_CONTROLS = {
    Touch: [
      ['t-tap', 'Tap', 'Use the tool. Building and demolishing show the cost first; tap again to confirm'],
      ['t-two', 'Two fingers', 'Drag to move the map, pinch to zoom, twist to turn'],
      ['m-drag', 'Drag', 'Mark an area to dredge or build up'],
      ['t-tilt', '▲ ▼', 'Tilt the view, at the right edge'],
    ],
  };
  const TRIED_BY = {
    1: 'k-speed',
    2: 'k-speed',
    3: 'k-speed',
    w: 'k-pan',
    a: 'k-pan',
    s: 'k-pan',
    d: 'k-pan',
    arrowup: 'k-pan',
    arrowdown: 'k-pan',
    arrowleft: 'k-pan',
    arrowright: 'k-pan',
    q: 'k-turn',
    e: 'k-turn',
    r: 'k-tilt',
    f: 'k-tilt',
    enter: 'k-enter',
    b: 'k-b',
    escape: 'k-esc',
    m: 'k-m',
    h: 'k-h',
    '?': 'k-h',
  };
  function controlsHtml(ticks) {
    return Object.entries(TOUCH ? TOUCH_CONTROLS : CONTROLS)
      .map(
        ([title, rows]) =>
          `<h3>${title}</h3><table class="keys"><tbody>${rows
            .map(
              ([id, key, what]) =>
                `<tr data-ctl="${id}"${ticks && ui.tried.has(id) ? ' class="tried"' : ''}><td>${esc(key)}</td><td>${esc(what)}</td></tr>`,
            )
            .join('')}</tbody></table>`,
      )
      .join('');
  }
  function showControls() {
    modal(
      `<h1>Controls</h1><div class="ctls">${controlsHtml()}</div>${TOUCH ? '' : `<p class="cap">${ui.letters ? 'Letter and number keys can be switched off in Company › Controls.' : 'Letter and number keys are off. Company › Controls turns them on.'}</p>`}<div class="mrow"><button id="cok" class="primary">Back to the sea</button></div>`,
      'controls',
    ).querySelector('#cok').onclick = () => closeModal();
  }
  // The card that comes before the first step, once in each browser: the whole list, each line ticked as it is tried.
  let controlsSeen = false;
  try {
    controlsSeen = !!localStorage.getItem('wakeline-controls');
  } catch (e) {
    /* storage blocked: the card shows each time */
  }
  const controlsCard = next => !controlsSeen && !s.guide.hidden && !!(next || s.month === 0);
  function tried(id) {
    if (controlsSeen || ui.tried.has(id)) return;
    ui.tried.add(id);
    const row = ui.guideEl && ui.guideEl.querySelector(`[data-ctl="${id}"]`);
    if (row) row.classList.add('tried');
  }
  function learnt() {
    controlsSeen = true;
    try {
      localStorage.setItem('wakeline-controls', '1');
    } catch (e) {
      /* storage blocked */
    }
    guideCard();
    frameFocus();
  }
  // a small card with the next first step, and a button that opens the right tools
  function guideCard() {
    const next = Sim.guideNext(s),
      el =
        ui.guideEl || (ui.guideEl = Object.assign(document.createElement('div'), { id: 'guide', className: 'card' }));
    if (!el.isConnected) {
      document.body.appendChild(el);
      el.addEventListener('click', e => {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.dataset.cat) {
          ui.cat = b.dataset.cat;
          const nx = Sim.guideNext(s),
            at = nx && nx.at ? nx.at(s) : [];
          renderToolbar();
          if (at.length) showSpot(at[0][0] + 0.5, at[0][1] + 0.5);
        }
        if (b.dataset.board) openPanel('board');
        if (b.dataset.learnt) learnt();
        if (b.dataset.controls) showControls();
        if (b.dataset.hide) {
          Sim.setGuide(s, false);
          el.hidden = true;
          toast(
            'info',
            'First steps hidden. They still count and pay; the Harbour board lists them and can show the card again.',
          );
        }
      });
    }
    if (controlsCard(next)) {
      const key = 'controls' + (ui.modal ? 'm' : '') + (TOUCH ? 't' : '');
      if (key === ui.guideKey) return;
      ui.guideKey = key;
      el.hidden = !!ui.modal;
      el.classList.add('learn');
      el.innerHTML = `<b>First steps: the controls</b><span>Try them: each is ticked as you use it.</span><section class="ctls" tabindex="0" aria-label="Every control">${controlsHtml(true)}</section><div><button class="mini primary" data-learnt="1">${next ? 'Next: start building' : 'Got it'}</button>${TOUCH ? '' : '<small>H shows this list again</small>'}</div>`;
      return;
    }
    el.classList.remove('learn');
    const key = next
      ? next.id + s.guide.done.length + (ui.modal ? 'm' : '') + (s.guide.hidden ? 'h' : '') + Sim.stepText(s, next)
      : ''; // the text too: a step can show progress
    if (key === ui.guideKey) return;
    ui.guideKey = key;
    el.hidden = !next || !!ui.modal || !!s.guide.hidden;
    if (next)
      el.innerHTML = `<b>First steps ${s.guide.done.length + 1} of ${Sim.GUIDE.length}</b><span>${esc(Sim.stepText(s, next))}</span><small>${esc(next.hint(s))}</small><div>${next.cat ? `<button class="mini" data-cat="${esc(next.cat)}">Show me</button>` : `<button class="mini" data-board="1">Harbour board</button>`}<button class="mini" data-controls="1">Controls</button><button class="mini" data-hide="1">Hide</button></div>`;
  }
  function scenarioResult() {
    const sc = s.scenario;
    if (!sc || (!sc.done && !sc.failed) || sc.shown || ui.modal) return;
    sc.shown = true;
    const st = Sim.scenarioStatus(s);
    modal(
      `<h1>${sc.done ? 'Scenario won' : 'Scenario lost'}</h1><p class="lede">${esc(st.name)}: ${esc(st.goal)}, ${pct(st.progress)} reached.</p><p class="cap">You can keep sailing, or start another scenario from Company › New sea.</p><div class="mrow"><button id="scok" class="primary">Keep sailing</button></div>`,
      'scenario',
    ).querySelector('#scok').onclick = () => {
      ui.modal = null;
      $('#modal').hidden = true;
    };
  }

  // ---------------------------------------------------------------- loop
  // puts a company on screen; start, below, also gives it this browser's save slot
  function show(state) {
    s = state;
    ui.undo = [];
    ui.news = [];
    if (ui.edit) {
      ui.edit = null; // a change half made was to the company that has gone
      R.draftLine = null;
    }
    for (const el of ui.labels.values()) el.remove();
    ui.labels.clear();
    clearToasts();
    R.sync(s, true);
    // open on your own first terminal; a new company on the first site First steps suggests; failing those, the biggest
    // town on land you own (the biggest in the whole world may be in a region you cannot build in yet)
    const mine = s.terms.find(t => !t.builtin && !t.owner && t.type !== 'depot'),
      g = s.suggest;
    const town = [...s.towns].filter(t => Sim.owns(s, t.x, t.y)).sort((a, b) => b.pop - a.pop)[0];
    const at = mine ? [mine.x, mine.y] : g && g.ax != null ? [g.ax, g.ay] : town ? [town.x, town.y] : [N / 2, N / 2];
    R.cam.x = at[0];
    R.cam.z = at[1];
    R.cam.dist = 55;
    R.cam.yaw = -0.6;
    R.cam.pitch = 0.9;
    ui.sel = null;
    R.sel = null;
    ui.route = null;
    R.draftLine = null;
    R.lineSig = '';
    R.selRoute = null;
    ui.follow = null;
    ui.lastDay = s.day;
    ui.guard = null;
    ui.drag = null;
    ui.cam = null;
    ui.foldedCat = null;
    ui.cat = null;
    ui.armed = null;
    setOverlay(null);
    setTool({ kind: 'inspect' });
    refreshTop();
    renderSpeed();
    updateStatus();
    ui.guideKey = null;
    ui.orders = null;
    R.extraLines = null;
    if (ui.panel) renderPanel(true);
    showUndo();
    clearTimeout(ui.warm);
    ui.warm = setTimeout(() => {
      if (s === state && !crash.shown) Sim.warmCoast(state);
    }, 1500);
  }
  function start(state, committed = null) {
    show(state);
    // Reset save time and recovery state for the incoming company.
    ui.savedAt = null;
    ui.recovery = false;
    {
      const n = document.getElementById('recnote');
      if (n) n.remove();
    }
    showSavedAt();
    ui.badState = false;
    if (committed !== null) {
      // Restore already wrote and verified both companies and the owner. Never claim or write again here.
      ui.slotLost = false;
      ui.dirty = false;
      ui.savedAt = Date.now();
      ui.lastGood = { json: committed, name: s.companyName, date: Sim.dateStr(s) };
      storageWorks();
      showSavedAt();
    } else if (!ui.holdAutosave && takeSlot()) autosave();
  }
  let uiTimer = 0;

  // ---------------------------------------------------------------- resilience: crash screen, storage, save files, performance overlay
  const VERSION = '1.3.5';
  // the site's own pages; a copy played from a file has none beside it, so there the links go to the site
  const SITE = location.protocol === 'file:' ? 'https://ashutoshagarwal.ca/coastwise/' : '',
    LINKS = [
      ['guide.html', 'Guide'],
      ['guide.html#shipping-terms', 'Shipping terms'],
      ['privacy.html', 'Privacy'],
      ['terms.html', 'Terms'],
    ],
    ISSUES = 'https://github.com/ashutosh-agarwal-swe/coastwise/issues/new';
  // The last errors, kept in this browser for up to a month so a report made after reloading still has them. They leave it
  // only in a report the player has read and chosen to send.
  const LOG_KEY = 'wakeline-log',
    LOG_MOST = 20,
    LOG_DAYS = 30;
  const crash = { count: 0, shown: false, errors: [] };
  try {
    const old = JSON.parse(localStorage.getItem(LOG_KEY) || '[]');
    const since = new Date(Date.now() - LOG_DAYS * 864e5).toISOString().slice(0, 19); // each line starts with its time
    if (Array.isArray(old)) crash.errors = old.filter(x => typeof x === 'string' && x >= since).slice(-LOG_MOST);
    if (Array.isArray(old) && old.length > crash.errors.length)
      if (crash.errors.length) localStorage.setItem(LOG_KEY, JSON.stringify(crash.errors));
      else localStorage.removeItem(LOG_KEY);
  } catch (e) {
    /* storage blocked or unreadable: the log starts empty */
  }
  function logError(what) {
    crash.errors.push(`${new Date().toISOString().slice(0, 19)}Z ${VERSION} ${String(what).slice(0, 400)}`);
    if (crash.errors.length > LOG_MOST) crash.errors.shift();
    if (ui.holdAutosave) return;
    try {
      localStorage.setItem(LOG_KEY, JSON.stringify(crash.errors));
    } catch (e) {
      /* no room: the log lasts until the page closes */
    }
  }
  window.addEventListener('error', e => logError(e.message || e));
  window.addEventListener('unhandledrejection', e =>
    logError('promise: ' + ((e.reason && e.reason.message) || e.reason)),
  );
  const errorReport = err =>
    JSON.stringify(
      { ...perfReport(), ...(err ? { error: String(err.stack || err) } : {}), recent: crash.errors },
      null,
      1,
    );
  async function copyReport(err) {
    const rep = errorReport(err);
    try {
      await navigator.clipboard.writeText(rep);
      toast('info', 'Report copied.');
    } catch (e) {
      downloadText('coastwise-report.json', rep);
    }
  }
  // GitHub's own form, filled in. Opening it sends GitHub what it is filled in with, before anything is posted, so the
  // player reads it here first and can change it or take it out. An address has a length limit, so only the newest errors
  // go in it.
  const reportText = err => {
    const r = perfReport();
    return [
      'What happened, and what did you do just before?',
      '',
      '',
      '---',
      `Coastwise ${r.version}, save format ${r.saveFormat}, ${r.date}`,
      `Browser: ${r.userAgent}`,
      `Graphics: ${r.gpu}, ${r.screen}, ${r.fps} frames a second`,
      ...(err ? ['Error: ' + String(err.stack || err).slice(0, 1500)] : []),
      ...crash.errors.slice(-3).map(x => 'Earlier: ' + x),
    ].join('\n');
  };
  const REPORT_NOTE =
    'GitHub, in the United States, receives the text below as soon as its form opens, before you post anything. Read it, and change or take out what you like. What you post there is public, and needs a GitHub account. Nothing is sent until you press Open the form.';
  function openForm(text, err) {
    const at = new URL(ISSUES);
    at.searchParams.set('title', err ? 'Crash: ' + String(err.message || err).slice(0, 80) : '');
    at.searchParams.set('body', text.slice(0, 6000));
    window.open(at.href, '_blank', 'noopener');
  }
  function reportProblem() {
    const box = modal(
      `<h1>Report a problem</h1><p>${REPORT_NOTE}</p><textarea id="reptext" rows="11" spellcheck="false" aria-label="What GitHub receives">${esc(reportText())}</textarea>
    <div class="mrow"><button id="repno">Go back</button><button id="repgo" class="primary">Open the form</button></div>`,
      'report',
    );
    box.querySelector('#repno').onclick = () => closeModal();
    box.querySelector('#repgo').onclick = () => {
      const text = box.querySelector('#reptext').value;
      closeModal();
      openForm(text);
    };
  }
  const perf = { on: false, frame: [], tick: [], tpf: [], el: null, gpu: 'unknown', next: 0 };
  function perfInit() {
    try {
      perf.on = new URLSearchParams(location.search).has('perf') || localStorage.getItem('wakeline-perf') === '1';
    } catch (e) {
      /* storage blocked */
    }
    try {
      const gl = R.gl,
        ext = gl.getExtension('WEBGL_debug_renderer_info');
      perf.gpu = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    } catch (e) {
      /* not exposed */
    }
    perf.el = document.createElement('div');
    perf.el.id = 'perf';
    perf.el.hidden = !perf.on;
    perf.el.setAttribute('role', 'group');
    perf.el.setAttribute('aria-label', 'Performance');
    perf.el.innerHTML =
      '<div id="perft"></div><button type="button" id="perfc">Copy report</button> <button type="button" id="perfx" aria-label="Close the performance overlay">Close</button>';
    document.body.appendChild(perf.el);
    perf.el.querySelector('#perfc').onclick = async () => {
      const t = JSON.stringify(perfReport(), null, 1);
      try {
        await navigator.clipboard.writeText(t);
        toast('info', 'Performance report copied.');
      } catch (e) {
        downloadText('coastwise-performance.json', t);
      }
    };
    perf.el.querySelector('#perfx').onclick = () => perfToggle(false);
  }
  function perfToggle(on) {
    perf.on = on == null ? !perf.on : on;
    perf.el.hidden = !perf.on;
    try {
      localStorage.setItem('wakeline-perf', perf.on ? '1' : '0');
    } catch (e) {
      /* storage blocked */
    }
  }
  const keep = (a, v, n) => {
    a.push(v);
    if (a.length > n) a.shift();
  };
  const stat = a => {
    if (!a.length) return { avg: 0, p95: 0, max: 0 };
    const b = [...a].sort((x, y) => x - y);
    return {
      avg: a.reduce((x, y) => x + y, 0) / a.length,
      p95: b[Math.floor(b.length * 0.95)] || b[b.length - 1],
      max: b[b.length - 1],
    };
  };
  // perf.ticks counts every tick ever run; the sample list is capped, so its length cannot count ticks per frame
  // an error inside the simulation leaves that tick half done (a month can end without its accounts), so it stops the
  // game at once rather than after three bad frames: one that comes once a month would never be three in a row
  function timedTick() {
    const t0 = performance.now();
    try {
      Sim.tick(s);
    } catch (e) {
      if (e && typeof e === 'object') e.inSim = true;
      throw e;
    }
    keep(perf.tick, performance.now() - t0, 600);
    perf.ticks = (perf.ticks || 0) + 1;
  }
  function perfFrame(ms, n) {
    keep(perf.frame, ms, 240);
    keep(perf.tpf, n, 240);
    if (!perf.on || performance.now() < perf.next) return;
    perf.next = performance.now() + 500;
    const f = stat(perf.frame),
      t = stat(perf.tick),
      gap = stat(perf.gap || []),
      tp = stat(perf.tpf);
    perf.el.querySelector('#perft').textContent =
      `${gap.avg ? Math.round(1000 / gap.avg) : 0} fps · frame work ${f.avg.toFixed(1)} ms (95% under ${f.p95.toFixed(1)}, worst ${f.max.toFixed(1)})\n` +
      `sim tick ${t.avg.toFixed(2)} ms (worst ${t.max.toFixed(1)}) · ${tp.avg.toFixed(1)} ticks a frame at ${ui.speed}×\n` +
      `${s.ships.length} ships · ${(s.rivalShips || []).length} rival ships · ${s.routes.length} routes · map ${Sim.N} × ${Sim.N}\n` +
      `GPU: ${perf.gpu} · ${innerWidth} × ${innerHeight} at ${devicePixelRatio}×`;
  }
  function perfReport() {
    const f = stat(perf.frame),
      t = stat(perf.tick),
      gap = stat(perf.gap || []);
    // a report is wanted most when the company is damaged, so a part of it that cannot be read is left out, not fatal
    const part = fn => {
      try {
        return fn();
      } catch (e) {
        return 'unreadable';
      }
    };
    return {
      game: 'Coastwise',
      version: VERSION,
      saveFormat: Sim.SAVE_VERSION,
      when: new Date().toISOString(),
      userAgent: navigator.userAgent,
      gpu: perf.gpu,
      screen: innerWidth + 'x' + innerHeight + '@' + devicePixelRatio,
      map: Sim.N,
      speed: ui.speed,
      fps: gap.avg ? Math.round(1000 / gap.avg) : 0,
      frameMs: { avg: +f.avg.toFixed(2), p95: +f.p95.toFixed(2), max: +f.max.toFixed(2) },
      tickMs: { avg: +t.avg.toFixed(3), max: +t.max.toFixed(2) },
      world: part(() => ({
        ships: s.ships.length,
        rivalShips: (s.rivalShips || []).length,
        routes: s.routes.length,
      })),
      date: part(() => Sim.dateStr(s)),
    };
  }
  window.addEventListener('keydown', e => {
    if (R && e.key === 'F3' && !crash.shown) {
      e.preventDefault();
      tried('k-f3');
      perfToggle();
    }
  });

  function downloadText(name, text) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(a.href);
      a.remove();
    }, 1000);
  }
  const stamp = () => new Date().toISOString().slice(0, 16).replace(/[T:]/g, '-');
  // a page cannot tell whether the browser saved the file or the player cancelled it, so this says what it knows
  async function downloadSave() {
    downloadText(`coastwise-${stamp()}.txt`, await makeCode());
    toast('info', 'Download requested. If no file arrives, Make save code and Copy keep a copy instead.');
  }
  function pickSaveFile(then) {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = '.txt,.json,text/plain,application/json';
    inp.onchange = async () => {
      const f = inp.files && inp.files[0];
      if (!f) return;
      if (f.size > MAX_CODE_CHARS) {
        toast('bad', 'That file is too large to be a Coastwise save.');
        return;
      }
      let st;
      try {
        st = await readCode((await f.text()).trim());
      } catch (e) {
        loadFailed(e);
        return;
      }
      replaceCompany(() => {
        start(st);
        toast('good', 'Save file loaded.');
        if (then) then();
      }, 'Loading this save file');
    };
    inp.click();
  }
  function loadFailed(e) {
    toast('bad', e && (e.newer || e.damaged) ? e.message : 'That save could not be read.');
  }
  let storageWarned = false;
  // An autosave that cannot be written leaves a notice that stays until one succeeds (a toast lasts seconds and the
  // first failure comes while the welcome dialog is still open), with the save file and a retry to hand.
  function warnStorage(e, message) {
    const full = e && (e.name === 'QuotaExceededError' || e.code === 22 || /quota/i.test(String(e.message)));
    const text =
      (full
        ? 'Autosave failed: the storage in this browser is full.'
        : 'Autosave is off: this browser blocks storage.') +
      ' Nothing is being saved in this browser. Download a save file to keep your progress.';
    let n = document.getElementById('storenote');
    if (!n) {
      n = document.createElement('div');
      n.id = 'storenote';
      n.className = 'toast bad';
      n.setAttribute('role', 'alert');
      n.innerHTML =
        '<span></span><span class="row"><button class="mini" id="storedl">Download save file</button><button class="mini" id="storetry">Try saving again</button></span>';
      $('#toasts').prepend(n);
      n.querySelector('#storedl').onclick = () => downloadSave();
      n.querySelector('#storetry').onclick = () => {
        if (autosave()) toast('good', 'Saved in this browser again.');
      };
    }
    n.firstChild.textContent = message || text;
    if (!storageWarned) {
      storageWarned = true;
      sfx('bad');
    }
  }
  function storageWorks() {
    storageWarned = false;
    const n = document.getElementById('storenote');
    if (n) n.remove();
  }

  function showCrash(err) {
    // nothing is written over the last save from before the error: a pending save is dropped, and routine saves stop
    // (the company may be half way through a tick); the rescue code below is offered instead
    crash.shown = true;
    ui.paused = true;
    ui.recovery = true;
    clearTimeout(ui.saveTimer);
    let box = document.getElementById('crash');
    if (!box) {
      box = document.createElement('div');
      box.id = 'crash';
      document.body.appendChild(box);
    }
    box.hidden = false;
    box.innerHTML = `<div class="cbox" role="alertdialog" aria-modal="true" aria-labelledby="crash-h">
    <h2 id="crash-h">Something went wrong</h2>
    <p>The game has paused so nothing else breaks. Your company is safe: copy the save code or download it as a file, then reload the page and load it from Company › Load save file.</p>
    <textarea id="crash-code" rows="3" readonly spellcheck="false">Making a save code…</textarea><p class="cnote" id="crash-src"></p>
    <div class="crow"><button type="button" id="crash-copy" disabled>Copy save code</button><button type="button" id="crash-dl" disabled>Download save file</button><button type="button" id="crash-rep">Copy error report</button><button type="button" id="crash-post">Report on GitHub</button></div>
    <div class="crow"><button type="button" id="crash-reload" class="primary">Reload the page</button><button type="button" id="crash-go">Try to keep playing</button></div>
    <p class="cnote">Error: ${String((err && err.message) || err).replace(/[<&]/g, c => (c === '<' ? '&lt;' : '&amp;'))}</p></div>`;
    const ta = box.querySelector('#crash-code');
    // the copy and download buttons wait for a real save code (or the last autosave): never a placeholder or a message
    // Only ever this tab's own company: a fresh code, then an uncompressed one, then the copy this tab last saved; the
    // browser's shared autosave only if it is the same company (another tab may have put a different one there), and
    // always saying whose it is and from when.
    const src = box.querySelector('#crash-src');
    const ready = (code, from) => {
      ta.value = code;
      src.textContent = from;
      for (const id of ['#crash-copy', '#crash-dl']) box.querySelector(id).disabled = false;
    };
    const plain = json => 'W0:' + btoa(unescape(encodeURIComponent(json)));
    // Each copy is offered only after the game's own reader has opened it, so the code on offer always loads: the
    // company on screen if its cash and date are sound, then this tab's last good copy, then this company's autosave.
    const tries = [];
    let why = '';
    if (Sim.healthy(s)) {
      try {
        tries.push({ json: Sim.serialize(s), from: `${s.companyName}, ${Sim.dateStr(s)}: the company on screen now.` });
      } catch (e) {
        why = 'it could not be written out';
      }
    } else why = 'its cash or date is not a number';
    if (ui.lastGood)
      tries.push({
        json: ui.lastGood.json,
        from: `${ui.lastGood.name}, ${ui.lastGood.date}: this tab's last good copy of its company (anything since is lost).`,
      });
    let last = null,
      lastText = null;
    try {
      lastText = localStorage.getItem(SAVE_KEY);
      last = JSON.parse(lastText || 'null');
    } catch (e) {
      /* unreadable or blocked */
    }
    const lastOk = last && last.seed === s.seed && last.companyName === s.companyName;
    if (lastOk)
      tries.push({
        json: lastText,
        from: `${last.companyName}, ${Sim.dateStr(last)}: this company's last autosave (anything since is lost).`,
      });
    crash.rescue = (async () => {
      for (const c of tries) {
        let code;
        try {
          code = await makeCode(c.json);
        } catch (e) {
          code = plain(c.json);
        }
        try {
          await readCode(code);
        } catch (e) {
          continue;
        } // the reader refuses it: try the next copy
        ready(
          code,
          (why && !c.from.includes('on screen')
            ? 'The company on screen cannot be saved (' + why + '). Offered instead: '
            : '') + c.from,
        );
        return c.from;
      }
      ta.value =
        'No copy of this company that the game can open again could be made' +
        (why ? ' (the company on screen: ' + why + ')' : '') +
        ". The browser's autosave holds " +
        (last
          ? lastOk
            ? 'this company, but it is damaged too'
            : 'a different company (' + String(last.companyName || '').replace(/[<>&]/g, '') + ')'
          : 'nothing') +
        ', so it is not offered here.';
      return null;
    })();
    box.querySelector('#crash-copy').onclick = async () => {
      try {
        await navigator.clipboard.writeText(ta.value);
        toast('info', 'Save code copied.');
      } catch (e) {
        ta.select();
      }
    };
    box.querySelector('#crash-dl').onclick = () => downloadText(`coastwise-rescue-${stamp()}.txt`, ta.value);
    box.querySelector('#crash-rep').onclick = () => copyReport(err);
    box.querySelector('#crash-post').onclick = e => {
      const btn = e.currentTarget;
      if (box.querySelector('#crash-form')) return;
      const form = document.createElement('div');
      form.id = 'crash-form';
      form.innerHTML = `<p>${REPORT_NOTE}</p><textarea rows="7" spellcheck="false" aria-label="What GitHub receives">${esc(reportText(err))}</textarea><p><button type="button" id="crash-send">Open the form</button></p>`;
      btn.parentElement.after(form);
      form.querySelector('#crash-send').onclick = () => openForm(form.querySelector('textarea').value, err);
      form.querySelector('textarea').focus();
    };
    box.querySelector('#crash-reload').onclick = () => location.reload();
    box.querySelector('#crash-go').onclick = () => {
      box.hidden = true;
      crash.shown = false;
      crash.count = 0;
      ui.paused = false;
      syncInert();
      recoveryNote();
    };
    syncInert();
    const first = box.querySelector('#crash-reload');
    if (first) first.focus({ preventScroll: true });
  }
  // Playing on after a crash: saving stays off, so the last save from before the error is not overwritten by a company
  // that may be damaged, until the player saves on purpose (or starts or loads a company)
  function recoveryNote() {
    if (document.getElementById('recnote')) return;
    const n = document.createElement('div');
    n.id = 'recnote';
    n.className = 'toast warn';
    n.setAttribute('role', 'alert');
    n.innerHTML = `<span>Autosave is off since the error, so your last save from before it is kept. Download a save file to keep this company as it is now, or save it over the last one if it looks right.</span>
    <span class="row"><button class="mini" id="recdl">Download save file</button><button class="mini" id="recsave">Save it here</button></span>`;
    $('#toasts').prepend(n);
    n.querySelector('#recdl').onclick = () => downloadSave();
    n.querySelector('#recsave').onclick = () => {
      ui.recovery = false;
      n.remove();
      if (autosave()) toast('good', 'Saved in this browser.');
    };
  }
  function frame(now) {
    requestAnimationFrame(frame);
    if (R.lost) return; // the graphics context is gone; see R.onRestored
    if (perf.lastNow) keep(perf.gap || (perf.gap = []), now - perf.lastNow, 240);
    perf.lastNow = now;
    if (crash.shown) return; // frozen behind the crash screen
    const t0 = performance.now(),
      n0 = perf.ticks || 0;
    try {
      // only a frame that drew the map clears the count: paused and idle, most frames draw nothing, and would hide a
      // renderer that fails every time
      if (step(now)) crash.count = 0;
    } catch (e) {
      console.error(e);
      if (!crash.count) logError((e && e.stack) || e);
      crash.count++;
      if (crash.count >= 3 || (e && e.inSim))
        showCrash(e); // the simulation failed, or three frames with none drawn between: stop and protect the save
      else if (!ui.errShown) {
        ui.errShown = true;
        toast('bad', 'Something went wrong: ' + e.message);
      }
    }
    perfFrame(performance.now() - t0, (perf.ticks || 0) - n0);
  }
  // one frame: moves the game on and draws it. True when the map was drawn
  function step(now) {
    let drew = false;
    const real = Math.max(0, (now - ui.last) / 1000),
      dt = Math.min(0.1, real);
    ui.last = now;
    keyCamera(dt);
    if (!ui.paused && !ui.modal && ui.busy !== 'restore') {
      // play time is real time, not the capped simulation step (at 5 frames a second that step would count half of
      // every minute); a gap over a second (a hidden tab, a stall) counts as one second, and hidden time not at all
      if (document.visibilityState !== 'hidden') s.playSec = (s.playSec || 0) + Math.min(1, real);
      // the clock keeps time down to four frames a second; slower than that, or after a stall, it falls behind
      ui.acc += Math.min(0.25, real) * 1000 * ui.speed;
      let n = 0;
      while (ui.acc >= 100 && n < 12) {
        timedTick();
        ui.acc -= 100;
        n++;
      }
      if (n === 12) ui.acc = 0;
    }
    if (ui.follow) {
      const sh = anyShip(ui.follow);
      if (sh) {
        R.cam.x += (sh.x - R.cam.x) * Math.min(1, dt * 3);
        R.cam.z += (sh.y - R.cam.z) * Math.min(1, dt * 3);
      } else ui.follow = null;
    }
    if (s.day !== ui.lastDay) {
      ui.lastDay = s.day;
      showUndo();
      if (s.day % 30 === 0 && R.overlay && R.overlay !== 'depth' && R.overlay !== 'profit') setOverlay(R.overlay);
    }
    // the catchment overlay follows terminals as they are built and demolished (yours or a rival's), even while paused
    if (R.overlay === 'catchment') {
      const sig = s.terms.map(t => t.id).join();
      if (sig !== ui.catchSig) {
        ui.catchSig = sig;
        setOverlay('catchment');
      }
    }
    drainEvents();
    R.sync(s, false);
    // paused and left alone, only the water moves: ten pictures a second do, and spare the battery
    const c = R.cam,
      view = [c.x, c.z, c.dist, c.yaw, c.pitch, innerWidth, innerHeight, s.tick].join();
    if (!(ui.paused || ui.modal) || view !== ui.view || now - ui.touched < 1500 || now - ui.drawn > 100) {
      ui.drawn = now;
      R.draw(s, dt, ui.paused ? 1 : Math.min(1, ui.acc / 100), R.overlay === 'profit' ? routeProfitColor : null);
      drew = true;
    }
    ui.view = view;
    updateLabels();
    ambience(dt);
    guideCard();
    scenarioResult();
    uiTimer += dt;
    if (uiTimer > 0.3) {
      uiTimer = 0;
      refreshTop();
      if (ui.panel && ui.panel !== 'menu') renderPanel(false);
      const sig = String(s.milestone);
      if (sig !== ui.lockSig) {
        ui.lockSig = sig;
        renderToolbar();
      }
    }
    return drew;
  }
  $('#panel').addEventListener('pointerdown', () => {
    ui.panelDown = true;
  });
  addEventListener('pointerup', () => {
    setTimeout(() => {
      ui.panelDown = false;
    }, 0);
  });
  addEventListener('pointercancel', () => {
    ui.panelDown = false;
  });
  const hdrObs = new ResizeObserver(() =>
    document.documentElement.style.setProperty('--hdr', $('#top').getBoundingClientRect().bottom + 8 + 'px'),
  );
  hdrObs.observe($('#top'));
  // a row of buttons that scrolls sideways fades out at the end while there is more to scroll to
  for (const b of [$('#top .btns'), $('#tools')]) {
    const more = () =>
      b.classList.toggle('more', b.scrollWidth > b.clientWidth + 2 && b.scrollLeft + b.clientWidth < b.scrollWidth - 2);
    b.addEventListener('scroll', more, { passive: true });
    new ResizeObserver(more).observe(b);
  }
  // the overlay legend's height, so the First steps card sits below it rather than over it
  new ResizeObserver(() => {
    const l = $('#legend');
    document.documentElement.style.setProperty(
      '--legh',
      l.hidden ? '0px' : l.getBoundingClientRect().height + 6 + 'px',
    );
  }).observe($('#legend'));
  try {
    R = new window.WakelineRenderer(cv);
  } catch (e) {
    // Without the renderer nothing else can work: every game control is hidden and taken out of the tab order and the
    // accessibility tree, and only the explanation is left, announced and focused.
    for (const el of document.body.children)
      if (el.id !== 'fatal' && el.tagName !== 'SCRIPT') {
        el.inert = true;
        el.style.display = 'none';
        el.setAttribute('aria-hidden', 'true');
      }
    const f = $('#fatal');
    f.hidden = false;
    f.setAttribute('role', 'alert');
    f.tabIndex = -1;
    f.innerHTML =
      "<h2>Coastwise needs WebGL2</h2><p></p><p>Try an up-to-date Chrome, Edge, Firefox or Safari, and check that hardware acceleration is on in the browser's settings.</p>";
    f.querySelector('p').textContent = 'This browser did not provide it: ' + ((e && e.message) || e);
    f.focus({ preventScroll: true });
    window.wakeline = { fatal: f.querySelector('p').textContent };
    return;
  }
  // An interrupted swap must be recovered before loading or claiming either company.
  function boot() {
    // the page's handle for tests and the console, on a computer's own copy of the game only: the published page keeps
    // nothing to hand. Set before the first company is made, so a failure while making it still leaves something to look at
    if (/^(localhost|127\.0\.0\.1|\[::1\]|)$/.test(location.hostname))
      window.wakeline = {
        get state() {
          return s;
        },
        ui,
        R,
        Sim,
        toast,
        setOverlay,
        setTool,
        renderToolbar,
        openPanel,
        select,
        start,
        makeCode,
        readCode,
        perfReport,
        perf,
        autosave,
        refreshTop,
        renderPanel,
        showWelcome,
        showControls,
        audio,
        updateStatus,
      };
    let resume = false;
    try {
      resume = sessionStorage.getItem('wakeline-resume') === '1';
      sessionStorage.removeItem('wakeline-resume');
    } catch (e) {
      /* storage off */
    }
    const saved = loadAutosave();
    start(saved || Sim.create((Math.random() * 1e6) | 0, newOpts()));
    ui.started = true;
    setTouchMode(TOUCH);
    document.body.classList.toggle('touch', TOUCH);
    $('#camctl').hidden = !TOUCH;
    if (ui.unreadable) showUnreadable();
    else if (resume && saved) toast('info', 'The graphics restarted. Your company carries on where it was saved.');
    else showWelcome(saved ? 'continue' : 'first');
    // when the browser gives the graphics back after taking them away (a phone asleep, another app), the company is saved
    // and the page reloads straight into it
    R.onRestored = () => {
      if (ui.unreadable) {
        location.reload();
        return;
      } // that save is untouched in its slot, and its dialog comes back
      if (autosave()) {
        try {
          sessionStorage.setItem('wakeline-resume', '1');
        } catch (e) {
          /* storage off */
        }
        location.reload();
        return;
      }
      // the company could not be saved here (storage full or off): nothing is lost until the player has a copy
      setPaused(true);
      const box = modal(
        `<h1>The graphics stopped</h1><p class="lede">The browser took the graphics away and has given them back, but the page has to reload to draw again.</p>
      <p>This browser could not save your company, so download it first, then reload and open it with Company › Load save file.</p>
      <div class="mrow"><button id="gl-dl" class="primary">Download save file</button><button id="gl-re">Reload the page</button></div>`,
        'glost',
      );
      box.querySelector('#gl-dl').onclick = () => {
        downloadText(`coastwise-${stamp()}.json`, Sim.serialize(s));
        box.querySelector('#gl-re').classList.add('primary');
      };
      box.querySelector('#gl-re').onclick = () => location.reload();
    };
    perfInit();
    countVisit(); // only for a player who has said yes
    requestAnimationFrame(frame);
    const loading = $('#loading');
    if (loading) loading.remove();
  }
  function recoveryFailed() {
    const loading = $('#loading');
    if (loading) loading.remove();
    const box = modal(
      '<h1>Restore interrupted</h1><p>Recovery could not finish. The original save records are kept separately. Free some browser storage or allow storage, then retry.</p><div class="mrow"><button id="recover" class="primary">Retry</button><button id="rescue">Download recovery records</button></div>',
      'unreadable',
    );
    box.querySelector('#recover').onclick = () => location.reload();
    box.querySelector('#rescue').onclick = () => {
      try {
        downloadText('coastwise-recovery.json', localStorage.getItem(JOURNAL_KEY));
      } catch (e) {
        toast('bad', 'Browser storage is not accessible.');
      }
    };
  }
  let interrupted = false;
  try {
    interrupted = localStorage.getItem(JOURNAL_KEY) != null;
  } catch (e) {
    /* blocked storage is handled at startup */
  }
  if (interrupted)
    Promise.resolve()
      .then(() => exclusiveSave(recoverSwap))
      .then(boot, recoveryFailed);
  else boot();
})();
