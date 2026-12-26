// The interface: the inspector and First steps, Goals and the counters, the endings on screen, and the keyboard, pinch, drag and save fixes from the third audit.
// A section that throws is reported as a failure, its browsers are closed, and
// the next one still runs.
import zlib from 'node:zlib';
import { GAME_URL, check, finish, launch, ready, replaceIfAsked, section, shot, watchErrors } from './lib/browser.mjs';

await section(
  'The inspector on terminals that are not yours, clicking a rival\'s ship, the First steps card\'s "1 of 2 built", and the layout on a phone.',
  async () => {
    // Found by playing (2026-12-09): the inspector on terminals that are not yours, clicking a rival's ship, the First
    // steps card's "1 of 2 built", and the layout on a phone.

    const b = await launch();
    const frames = (p, n = 2) =>
      p.evaluate(
        n =>
          new Promise(r => {
            let k = 0;
            const f = () => (++k >= n ? r() : requestAnimationFrame(f));
            requestAnimationFrame(f);
          }),
        n,
      );
    const p = await b.newPage({ viewport: { width: 1366, height: 800 } });
    const errs = watchErrors(p);
    await p.route('**/fonts.googleapis.com/**', r => r.abort());
    await p.goto(GAME_URL);
    await p.waitForTimeout(800);
    await p.evaluate(() => {
      const W = window.wakeline,
        s = W.Sim.create(5);
      W.start(s);
      document.querySelector('#modal').hidden = true;
      W.ui.modal = null;
      document.querySelector('#speed [data-v="p"]').click();
    });
    // an oil rig's own terminal and a rival's terminal open in the inspector without an error, and without Demolish
    const inspected = await p.evaluate(async () => {
      const W = window.wakeline,
        s = W.state,
        S = W.Sim,
        out = {};
      const rig = s.terms.find(t => t.builtin);
      W.select({ x: rig.x, y: rig.y });
      await new Promise(r => requestAnimationFrame(r));
      out.rig = [document.querySelector('#panel h2').textContent, !!document.querySelector('#demo')];
      const g = s.suggest,
        t = S.build(s, 'paxterm', g.ax, g.ay).term;
      s.rivals.push({ id: -1, name: 'Northstar Lines', color: '#1971c2', routes: [], money: 1e6 });
      t.owner = -1;
      W.select({ x: t.x, y: t.y });
      await new Promise(r => requestAnimationFrame(r));
      out.rival = [document.querySelector('#panel h2').textContent, !!document.querySelector('#demo')];
      t.owner = undefined;
      s.rivals.pop();
      return out;
    });
    check(
      inspected.rig[0] && !inspected.rig[1] && inspected.rival[0] && !inspected.rival[1],
      `an oil rig's terminal (${inspected.rig[0]}) and a rival's terminal (${inspected.rival[0]}) open in the inspector, with no Demolish button`,
    );
    check(!errs.length, 'and without an error' + (errs.length ? ': ' + errs[0].slice(0, 200) : ''));
    // a rival's ship, clicked on the map, says whose it is
    const rv = await p.evaluate(() => {
      const W = window.wakeline,
        s = W.state,
        g = s.suggest;
      s.rivals.push({ id: -1, name: 'Northstar Lines', color: '#1971c2', routes: [], money: 1e6 });
      let x = g.ax,
        y = g.ay;
      for (let r = 1; r < 12; r++) {
        const i = W.Sim.idx(g.ax + r, g.ay);
        if (s.depth[i] > 2) {
          x = g.ax + r;
          break;
        }
      }
      s.rivalShips.push({
        id: 7777,
        owner: -1,
        route: 999,
        type: 'coastferry',
        name: 'x',
        x: x + 0.5,
        y: y + 0.5,
        px: x + 0.5,
        py: y + 0.5,
        hd: 0,
        state: 'sail',
        si: 0,
        cargo: [],
        path: null,
        pi: 0,
        t: 0,
        wait: 0,
      });
      const c = W.R.cam;
      c.x = x + 0.5;
      c.z = y + 0.5;
      c.dist = 20;
      W.openPanel(null);
      return [x, y];
    });
    await frames(p, 3);
    const q = await p.evaluate(([x, y]) => {
      const v = window.wakeline.R.project(x + 0.5, window.wakeline.R.wl || 0, y + 0.5);
      return [v.x, v.y];
    }, rv);
    await p.mouse.click(q[0], q[1]);
    await frames(p, 2);
    const shipPanel = await p.evaluate(() => document.querySelector('#panel').innerText);
    check(
      /Northstar Lines/.test(shipPanel) && /A rival line's ship/.test(shipPanel) && !/has been sold/.test(shipPanel),
      'clicking a rival ship on the map shows whose it is',
    );
    await p.evaluate(() => {
      const s = window.wakeline.state;
      s.rivalShips = s.rivalShips.filter(x => x.id !== 7777);
      s.rivals.pop();
      window.wakeline.openPanel(null);
    });
    // the First steps card counts the cargo terminals as they are built
    const card = await p.evaluate(async () => {
      const W = window.wakeline,
        S = W.Sim,
        s = W.state,
        g = s.suggest,
        c = g.cargo;
      S.build(s, 'paxterm', g.bx, g.by);
      S.build(s, 'depot', g.yx, g.yy);
      const r = S.createRoute(
        s,
        [s.terms.find(t => t.x === g.ax && t.y === g.ay).id, s.terms.find(t => t.x === g.bx && t.y === g.by).id],
        g.ship,
      );
      S.buyShip(s, r.route.id);
      for (let k = 0; k < 4000 && !s.guide.done.includes('first'); k++) S.tick(s);
      S.build(s, 'cargoterm', c.ax, c.ay);
      for (let k = 0; k < S.TPD; k++) S.tick(s);
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      return document.querySelector('#guide').innerText;
    });
    check(/\(1 of 2 built\)/.test(card), 'the First steps card shows "1 of 2 built" after the first cargo terminal');
    finish(errs);
    await p.close();

    // a phone: a compact top bar, a First steps strip that leaves the middle of the map clear, panels it does not cover,
    // and touch instructions
    const ctx = await b.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
      deviceScaleFactor: 2,
    });
    const m = await ctx.newPage();
    const errs2 = watchErrors(m);
    await m.route('**/fonts.googleapis.com/**', r => r.abort());
    await m.goto(GAME_URL);
    await m.waitForTimeout(800);
    await m.evaluate(() => {
      const W = window.wakeline;
      W.start(W.Sim.create(5));
      document.querySelector('#modal').hidden = true;
      W.ui.modal = null;
    });
    await frames(m, 3);
    const lay = await m.evaluate(() => {
      const r = sel => document.querySelector(sel).getBoundingClientRect();
      return {
        top: r('#top').bottom,
        guide: [r('#guide').top, r('#guide').bottom],
        status: document.querySelector('#status').textContent,
      };
    });
    check(lay.top < 200, `on a phone the top bar ends at ${Math.round(lay.top)} px (it was 266)`);
    check(
      lay.guide[1] < 844 / 2 - 40,
      `the First steps strip ends at ${Math.round(lay.guide[1])} px, clear of the middle of the map where Show me puts the place to build`,
    );
    check(/^Tap to use the tool/.test(lay.status), 'the status line gives touch instructions');
    await m.evaluate(() => window.wakeline.openPanel('routes'));
    await frames(m, 2);
    check(
      await m.evaluate(() => getComputedStyle(document.querySelector('#guide')).display === 'none'),
      'an open panel is not covered by the First steps card',
    );
    await m.screenshot({ path: shot('phone-panel.png') });
    finish(errs2);
    await b.close();
  },
);

await section(
  'The Goals tab, the passenger and cargo counters, and the longer First steps: milestones, challenges and the pace of play are under Goals and gone from the Harbour board; the top bar counts passengers and cargo at every width; the steps past the cargo route (dredging, a lock, a coast guard ship, a sea defence) each open the right part of the dock; and once every step is done the First steps leave the board and sit folded away under Goals.',
  async () => {
    // The Goals tab, the passenger and cargo counters, and the longer First steps: milestones, challenges and the pace of
    // play are under Goals and gone from the Harbour board; the top bar counts passengers and cargo at every width; the
    // steps past the cargo route (dredging, a lock, a coast guard ship, a sea defence) each open the right part of the dock;
    // and once every step is done the First steps leave the board and sit folded away under Goals.

    const b = await launch(),
      errs = [];
    const frames = (p, n) =>
      p.evaluate(
        n =>
          new Promise(r => {
            let k = 0;
            const f = () => (++k >= n ? r() : requestAnimationFrame(f));
            requestAnimationFrame(f);
          }),
        n,
      );

    async function page(width, height) {
      const ctx = await b.newContext({ viewport: { width, height } });
      await ctx.route('**/fonts.googleapis.com/**', r => r.abort());
      const p = await ctx.newPage();
      watchErrors(p, errs);
      await p.goto(GAME_URL);
      await ready(p, errs);
      await p.evaluate(() => {
        const W = window.wakeline;
        W.start(W.Sim.create(3));
        document.querySelector('#modal').hidden = true;
        W.ui.modal = null;
        W.ui.paused = true;
      });
      await frames(p, 2);
      return { ctx, p };
    }
    const { ctx, p } = await page(1366, 800);

    // ---- the counters: passengers and cargo, from the company's totals, short when large
    const ctr = await p.evaluate(async () => {
      const W = window.wakeline,
        s = W.state;
      s.cargoTotals = { ...(s.cargoTotals || {}), pax: 12345 };
      s.delivered = 12345 + 2345678;
      W.refreshTop();
      const pax = document.querySelector('#paxn'),
        cargo = document.querySelector('#cargon'),
        vis = el => {
          const r = el.getBoundingClientRect();
          return r.width > 0 && r.height > 0 && r.right <= innerWidth;
        };
      return {
        pax: pax.textContent,
        cargo: cargo.textContent,
        shown: vis(pax) && vis(cargo),
        tip: pax.parentNode.title,
      };
    });
    check(
      ctr.pax === '12,345' && ctr.cargo === '2.35M' && ctr.shown && /12,345 passengers/.test(ctr.tip),
      'the top bar counts passengers and cargo, short when large: ' + JSON.stringify(ctr),
    );

    // ---- Goals: milestones, challenges and pace; the board keeps requests and the coast
    const goals = await p.evaluate(() => {
      const W = window.wakeline,
        s = W.state;
      s.msLog = [{ title: 'First voyages', at: 500, playSec: 600 }];
      W.openPanel('goals');
      const t = document.querySelector('#panel').innerText,
        btn = document.querySelector('#top [data-panel="goals"]');
      const out = {
        button: !!btn && btn.getBoundingClientRect().width > 0,
        milestones:
          /Milestones/.test(t) && document.querySelectorAll('#panel ol.ms2 li').length === W.Sim.MILESTONES.length,
        challenges: /Challenges/.test(t) && /Hard challenges/.test(t),
        pace: /Your pace/.test(t) && /10 min of play/.test(t),
      };
      W.openPanel('menu');
      out.menuPace = /Your pace/.test(document.querySelector('#panel').innerText);
      W.openPanel('board');
      const bt = document.querySelector('#panel').innerText;
      const hs = [...document.querySelectorAll('#panel h3')].map(h => h.textContent);
      out.boardMilestones = hs.includes('Milestones');
      out.boardChallenges = /Hard challenges/.test(bt);
      out.boardSteps = /First steps/.test(bt);
      out.pointer = /under Goals/.test(bt);
      return out;
    });
    check(
      goals.button && goals.milestones && goals.challenges && goals.pace,
      'the Goals tab lists the milestones, the challenges and the pace of play: ' + JSON.stringify(goals),
    );
    check(
      !goals.menuPace && !goals.boardMilestones && !goals.boardChallenges && goals.pointer,
      'the Company panel and the Harbour board no longer carry them, and the board says where they went',
    );
    check(goals.boardSteps, 'while there are steps left, the First steps are on the Harbour board');
    const grow = await p.evaluate(() => {
      const W = window.wakeline,
        s = W.state,
        t = s.towns[0],
        was = s.requests;
      s.requests = [
        {
          id: 1,
          key: 'growTown',
          target: t.id,
          goal: 9999,
          reward: 35000,
          months: 18,
          start: s.month,
          deadline: s.month + 18,
          text: `Help ${t.name} grow to 9,999 people`,
        },
      ];
      W.openPanel('board');
      const text = document.querySelector('#panel .req:last-of-type, #panel .req').parentNode.innerText;
      s.requests = was;
      return { text, pop: t.pop.toLocaleString() };
    });
    check(
      grow.text.includes(grow.pop + ' people now') && /Passengers, goods, food and fuel/.test(grow.text),
      'a request to grow a town says how big it is now and what makes it grow',
    );
    // ---- closing a route with ships asks first; old ships can be renewed from Routes; the panel is not read out as it refreshes
    {
      await p.evaluate(() => {
        const W = window.wakeline,
          S = W.Sim,
          s = W.state,
          g = s.suggest;
        s.money = 3e6;
        const a = S.build(s, 'paxterm', g.ax, g.ay).term,
          b = S.build(s, 'paxterm', g.bx, g.by).term;
        S.build(s, 'depot', g.yx, g.yy);
        const r = S.createRoute(s, [a.id, b.id], g.ship).route;
        for (let k = 0; k < 3; k++) S.buyShip(s, r.id);
        s.ships[0].built = s.month - 180;
        W.openPanel('routes');
      });
      await p.click('[data-renew]');
      const renewed = await p.evaluate(() => ({
        old: window.wakeline.Sim.oldShips(window.wakeline.state, window.wakeline.state.routes[0].id).length,
        row: !!document.querySelector('[data-renew]'),
      }));
      check(renewed.old === 0 && !renewed.row, 'Renew in Routes trades in the ship that was fifteen years old');
      await p.click('[data-del]');
      const asked = await p.evaluate(() => ({
        ships: window.wakeline.state.ships.length,
        text: document.querySelector('#modal').innerText,
        focus: document.activeElement.id,
      }));
      await p.click('#ano');
      const stayed = await p.evaluate(() => window.wakeline.state.ships.length);
      await p.click('[data-del]');
      await p.click('#ayes');
      const gone = await p.evaluate(() => window.wakeline.state.ships.length + window.wakeline.state.routes.length);
      check(
        asked.ships === 3 &&
          /3 ships are sold for \$/.test(asked.text) &&
          asked.focus === 'ano' &&
          stayed === 3 &&
          gone === 0,
        'closing a route with three ships says what they sell for and waits for an answer',
      );
      check(
        await p.evaluate(
          () =>
            !document.querySelector('#panel').hasAttribute('aria-live') &&
            document.querySelector('#toasts').getAttribute('aria-live') === 'polite',
        ),
        'a screen reader hears the notifications, not every refresh of the open panel',
      );
      const drawn = await p.evaluate(async () => {
        const W = window.wakeline,
          R = W.R,
          draw = R.draw;
        W.openPanel(null);
        W.ui.paused = true;
        let frames = 0,
          n = 0;
        R.draw = function (...a) {
          n++;
          return draw.apply(this, a);
        };
        W.ui.touched = -1e9;
        const t0 = performance.now();
        await new Promise(done => {
          const f = () => {
            frames++;
            if (performance.now() - t0 > 3000) done();
            else requestAnimationFrame(f);
          };
          requestAnimationFrame(f);
        });
        R.draw = draw;
        return { n, frames };
      });
      check(
        drawn.n <= 32,
        `paused and untouched, the sea is drawn at most ten times a second (${drawn.n} pictures in ${drawn.frames} frames over 3 seconds)`,
      );
    }
    await p.evaluate(() => window.wakeline.openPanel('goals'));
    await frames(p, 2);
    await p.screenshot({ path: shot('16-goals.png') });

    // ---- the new steps: each card's Show me opens the part of the dock it talks about, and the lock step marks the rapids
    const cards = await p.evaluate(async () => {
      const W = window.wakeline,
        s = W.state,
        out = {};
      W.openPanel(null);
      const wait = () =>
        new Promise(r => {
          let k = 0;
          const f = () => (++k >= 3 ? r() : requestAnimationFrame(f));
          requestAnimationFrame(f);
        });
      const ids = W.Sim.GUIDE.map(g => g.id);
      for (const id of ['dredge', 'lock', 'guard', 'defence']) {
        s.guide.done = ids.slice(0, ids.indexOf(id));
        s.guide.paid = s.guide.done.slice();
        W.ui.guideKey = null;
        await wait();
        const card = document.querySelector('#guide'),
          show = card.querySelector('[data-cat]');
        out[id] = {
          title: (card.querySelector('b') || {}).textContent,
          text: card.innerText.length,
          cat: show && show.dataset.cat,
        };
        if (show) {
          show.click();
          await wait();
          out[id].open = W.ui.cat;
        }
      }
      return out;
    });
    check(
      cards.dredge &&
        /of 13/.test(cards.dredge.title) &&
        cards.dredge.cat === 'dredge' &&
        cards.dredge.open === 'dredge',
      'the dredging step opens the Dredge tray: ' + JSON.stringify(cards.dredge),
    );
    check(
      cards.lock &&
        cards.lock.cat === 'build' &&
        cards.guard &&
        cards.guard.cat === 'guard' &&
        cards.defence &&
        cards.defence.cat === 'defence',
      'the lock, coast guard and sea defence steps open their own trays: ' + JSON.stringify(cards),
    );
    check(
      ['dredge', 'lock', 'guard', 'defence'].every(id => cards[id] && cards[id].text > 250),
      'each new step explains itself in more than a line',
    );
    await p.screenshot({ path: shot('16-step-defence.png') });

    // ---- all done: the First steps leave the board and sit folded under Goals
    const done = await p.evaluate(async () => {
      const W = window.wakeline,
        s = W.state;
      s.guide.done = W.Sim.GUIDE.map(g => g.id);
      s.guide.paid = s.guide.done.slice();
      W.ui.guideKey = null;
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      W.openPanel('board');
      const board = /First steps/.test(document.querySelector('#panel').innerText);
      W.openPanel('goals');
      const d = document.querySelector('#panel details.fold');
      return {
        board,
        card: !document.querySelector('#guide').hidden,
        folded: !!d && !d.open && /all 13 done/.test(d.querySelector('summary').textContent),
        items: d ? d.querySelectorAll('li').length : 0,
      };
    });
    check(
      !done.board && !done.card && done.folded && done.items === 13,
      'with every step done, the First steps leave the board and the map, and sit folded under Goals: ' +
        JSON.stringify(done),
    );
    await ctx.close();

    // ---- a phone: the counters stay in view
    const ph = await page(390, 760);
    const phone = await ph.p.evaluate(() => {
      const vis = el => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && r.left >= 0 && r.right <= innerWidth;
      };
      return { pax: vis(document.querySelector('#paxn')), cargo: vis(document.querySelector('#cargon')) };
    });
    await ph.p.screenshot({ path: shot('16-phone-top.png') });
    check(
      phone.pax && phone.cargo,
      'on a phone the passenger and cargo counters are in view: ' + JSON.stringify(phone),
    );
    await ph.ctx.close();

    finish(errs);
    await b.close();
  },
);

await section(
  "The endings on screen: Goals shows the score, the shipping empire and how near each loss is; Retire is refused before year 25, asks first, then ends the company with its score kept in the browser's best scores; the shipping empire shows once and the game goes on; and a takeover and a revolt each get their own closing screen.",
  async () => {
    // The endings on screen: Goals shows the score, the shipping empire and how near each loss is; Retire is refused before
    // year 25, asks first, then ends the company with its score kept in the browser's best scores; the shipping empire shows
    // once and the game goes on; and a takeover and a revolt each get their own closing screen.

    const b = await launch(),
      errs = [];
    const frames = (p, n) =>
      p.evaluate(
        n =>
          new Promise(r => {
            let k = 0;
            const f = () => (++k >= n ? r() : requestAnimationFrame(f));
            requestAnimationFrame(f);
          }),
        n,
      );
    const ctx = await b.newContext({ viewport: { width: 1366, height: 800 } });
    await ctx.route('**/fonts.googleapis.com/**', r => r.abort());
    const p = await ctx.newPage();
    watchErrors(p, errs);
    await p.goto(GAME_URL);
    await ready(p, errs);
    const fresh = () =>
      p.evaluate(() => {
        const W = window.wakeline;
        try {
          localStorage.removeItem('wakeline-best');
        } catch {
          /* none */
        }
        W.start(W.Sim.create(3));
        document.querySelector('#modal').hidden = true;
        W.ui.modal = null;
        W.ui.paused = true;
      });
    await fresh();
    await frames(p, 2);

    // ---- Goals before year 25: a score, the shipping empire to aim for, Retire refused, the ways to lose listed
    const g1 = await p.evaluate(() => {
      const W = window.wakeline;
      W.openPanel('goals');
      const P = document.querySelector('#panel'),
        r = P.querySelector('#retire');
      return {
        endings: [...P.querySelectorAll('h3')].some(h => h.textContent === 'Endings'),
        score: /Score now:/.test(P.innerText),
        ocean: /600,000 units delivered with no loan/.test(P.innerText),
        retire: !!r && r.disabled,
        why: /January 2050/.test(P.innerText),
        loses: /rival lines carry three quarters/.test(P.innerText) && /five losing years/.test(P.innerText),
      };
    });
    check(
      Object.values(g1).every(Boolean),
      'Goals lists the endings: a score, the shipping empire, Retire refused until 2050, and the ways to lose: ' +
        JSON.stringify(g1),
    );

    // ---- the counts toward a loss show once they start
    const g2 = await p.evaluate(async () => {
      const W = window.wakeline,
        s = W.state;
      s.takeoverRun = 12;
      s.lossYears = 3;
      s.rivals = s.rivals || [];
      W.renderPanel(true);
      const t = document.querySelector('#panel').innerText;
      return { takeover: /12 of 24 months/.test(t), revolt: /3 of 5 losing years/.test(t) };
    });
    check(
      g2.takeover && g2.revolt,
      'a takeover count and a losing-year count show in Goals as they build: ' + JSON.stringify(g2),
    );
    await p.screenshot({ path: shot('17-goals-risk.png') });

    // ---- the shipping empire: shown once, Sail on keeps the game going
    await p.evaluate(() => {
      const W = window.wakeline,
        s = W.state;
      s.takeoverRun = 0;
      s.lossYears = 0;
      s.delivered = 600000;
      s.loan = 0;
      s.month = 150;
      W.Sim.endingsMonthly(s);
    });
    await frames(p, 3);
    const won = await p.evaluate(() => ({
      modal: window.wakeline.ui.modal,
      h: (document.querySelector('#modal h1') || {}).textContent,
      score: /Score/.test(document.querySelector('#modal').innerText),
    }));
    await p.screenshot({ path: shot('17-ocean-line.png') });
    check(
      won.modal === 'won' && /shipping empire/.test(won.h) && won.score,
      'building a shipping empire opens its dialog with the score: ' + JSON.stringify(won),
    );
    await p.click('#wk');
    await frames(p, 3);
    const after = await p.evaluate(() => ({
      modal: window.wakeline.ui.modal,
      over: window.wakeline.state.gameOver,
      seen: window.wakeline.state.won.seen,
    }));
    check(
      !after.modal && !after.over && after.seen,
      'Sail on closes it, the game goes on, and it does not come back: ' + JSON.stringify(after),
    );

    // ---- retiring: asks first; Keep sailing changes nothing; Retire ends it and keeps the score
    await p.evaluate(() => {
      const W = window.wakeline;
      W.openPanel('goals');
    });
    const can = await p.evaluate(() => !document.querySelector('#panel #retire').disabled);
    check(can, 'with the shipping empire won, Retire is open before year 25');
    await p.click('#panel #retire');
    await frames(p, 2);
    const ask = await p.evaluate(() => ({
      modal: window.wakeline.ui.modal,
      text: document.querySelector('#modal').innerText,
    }));
    check(
      ask.modal === 'retire' && /for good/.test(ask.text) && /Score/.test(ask.text),
      'Retire asks first, with the score it would keep',
    );
    await p.click('#rk');
    await frames(p, 2);
    check(
      await p.evaluate(() => !window.wakeline.ui.modal && !window.wakeline.state.gameOver),
      'Keep sailing changes nothing',
    );
    await p.click('#panel #retire');
    await frames(p, 2);
    await p.click('#ry');
    await frames(p, 3);
    const over = await p.evaluate(() => {
      const best = JSON.parse(localStorage.getItem('wakeline-best') || '[]'),
        s = window.wakeline.state;
      return {
        modal: window.wakeline.ui.modal,
        h: document.querySelector('#modal h1').textContent,
        ending: s.ending,
        best: best.length,
        bestScore: best[0] && best[0].score,
        table: /Best scores/.test(document.querySelector('#modal').innerText),
      };
    });
    await p.screenshot({ path: shot('17-retired.png') });
    check(
      over.modal === 'over' &&
        /retire/.test(over.h) &&
        over.ending.kind === 'retired' &&
        over.best === 1 &&
        over.bestScore === over.ending.score &&
        over.table,
      'Retire ends the company, shows the score, and keeps it in the best scores: ' + JSON.stringify(over),
    );
    // the closing screen shown again (a reload of the retired company) does not keep the score twice
    await p.evaluate(() => {
      const W = window.wakeline;
      W.ui.modal = null;
    });
    await frames(p, 3);
    check(
      await p.evaluate(
        () => window.wakeline.ui.modal === 'over' && JSON.parse(localStorage.getItem('wakeline-best')).length === 1,
      ),
      'showing the closing screen again keeps the score only once',
    );

    // ---- the losses: each its own closing screen, and Start a new company starts one
    for (const [kind, title, extra] of [
      ['takeover', /Bought out/, { name: 'Gull Line' }],
      ['revolt', /Voted out/, {}],
      ['bank', /bank has the fleet/, {}],
    ]) {
      await fresh();
      await frames(p, 2);
      await p.evaluate(
        ([k, x]) => {
          const s = window.wakeline.state;
          s.month = 70;
          s.gameOver = true;
          s.ending = { kind: k, month: 70, ...x };
        },
        [kind, extra],
      );
      await frames(p, 3);
      const o = await p.evaluate(() => ({
        modal: window.wakeline.ui.modal,
        h: (document.querySelector('#modal h1') || {}).textContent,
        text: document.querySelector('#modal').innerText,
      }));
      check(
        o.modal === 'over' &&
          title.test(o.h) &&
          /5 years and 10 months/.test(o.text) &&
          (kind !== 'takeover' || /Gull Line/.test(o.text)),
        `a ${kind} gets its own closing screen: ${o.h}`,
      );
      if (kind === 'takeover') await p.screenshot({ path: shot('17-takeover.png') });
    }
    await p.click('#bn');
    await frames(p, 2);
    check(
      await p.evaluate(() => !window.wakeline.state.gameOver && !window.wakeline.ui.modal),
      'Start a new company starts one',
    );

    await ctx.close();
    // money reads the same whatever the browser's language: in German, $250,000 used to show as $250.000
    {
      const c = await b.newContext({ viewport: { width: 1000, height: 700 }, locale: 'de-DE' }),
        g = await c.newPage();
      watchErrors(g, errs);
      await g.goto(GAME_URL);
      await ready(g, errs);
      check((await g.textContent('#cash')) === '$250,000', 'a German browser shows $250,000, not $250.000');
      await c.close();
    }
    finish(errs);
    await b.close();
  },
);

await section(
  "The input and save fixes from the third audit: Enter on a focused control does only that control's job; a pinch carries on smoothly when one of three fingers lifts; a drag that is cancelled leaves no preview or price behind; looking somewhere on purpose forgets the spot Show me framed; buying back shares works once; save codes too large or built to unpack to hundreds of MB are refused quickly; an autosave that would stop the game is held aside at start; and the page's content security policy blocks nothing the game uses.",
  async () => {
    // The input and save fixes from the third audit: Enter on a focused control does only that control's job; a pinch
    // carries on smoothly when one of three fingers lifts; a drag that is cancelled leaves no preview or price behind;
    // looking somewhere on purpose forgets the spot Show me framed; buying back shares works once; save codes too large
    // or built to unpack to hundreds of MB are refused quickly; an autosave that would stop the game is held aside at
    // start; and the page's content security policy blocks nothing the game uses.

    const b = await launch(),
      errs = [];
    const frames = (p, n) =>
      p.evaluate(
        n =>
          new Promise(r => {
            let k = 0;
            const f = () => (++k >= n ? r() : requestAnimationFrame(f));
            requestAnimationFrame(f);
          }),
        n,
      );
    async function page(opts = {}) {
      const ctx = await b.newContext({
        viewport: opts.vp || { width: 1366, height: 800 },
        hasTouch: !!opts.touch,
        isMobile: !!opts.touch,
      });
      if (opts.init) await ctx.addInitScript(opts.init.fn, opts.init.arg);
      const p = await ctx.newPage(),
        csp = [];
      watchErrors(p, errs);
      p.on('console', m => {
        if (/Content Security Policy|Refused to/.test(m.text())) csp.push(m.text().slice(0, 160));
      });
      await p.goto(GAME_URL);
      await ready(p, errs);
      if (!opts.keep)
        await p.evaluate(() => {
          const W = window.wakeline;
          W.start(W.Sim.create(3));
          document.querySelector('#modal').hidden = true;
          W.ui.modal = null;
          W.ui.paused = true;
        });
      return { ctx, p, csp };
    }
    const twoTerminals = p =>
      p.evaluate(() => {
        const W = window.wakeline,
          S = W.Sim,
          s = W.state,
          g = s.suggest;
        const A = S.build(s, 'paxterm', g.ax, g.ay).term,
          B = S.build(s, 'paxterm', g.bx, g.by).term;
        S.build(s, 'depot', g.yx, g.yy);
        return { a: A.id, b: B.id, ship: g.ship };
      });

    // ---- Enter on a focused button; Enter with the map focused
    {
      const { ctx, p, csp } = await page();
      const t = await twoTerminals(p);
      await p.evaluate(t => {
        const W = window.wakeline;
        W.setTool({ kind: 'route', arg: t.ship });
        W.ui.route.stops = [t.a, t.b];
        W.renderToolbar();
      }, t);
      const before = await p.evaluate(() => ({
        money: window.wakeline.state.money,
        routes: window.wakeline.state.routes.length,
        ships: window.wakeline.state.ships.length,
        paused: window.wakeline.ui.paused,
      }));
      await p.focus('#speed [data-v="p"]');
      await p.keyboard.press('Enter');
      await frames(p, 2);
      const after = await p.evaluate(() => ({
        money: window.wakeline.state.money,
        routes: window.wakeline.state.routes.length,
        ships: window.wakeline.state.ships.length,
        paused: window.wakeline.ui.paused,
        draft: window.wakeline.ui.route && window.wakeline.ui.route.stops.length,
      }));
      check(
        after.money === before.money &&
          after.routes === before.routes &&
          after.ships === before.ships &&
          after.paused !== before.paused &&
          after.draft === 2,
        `Enter on the focused Pause button only pauses or resumes: cash ${before.money} → ${after.money}, routes ${before.routes} → ${after.routes}, ships ${before.ships} → ${after.ships}, paused ${before.paused} → ${after.paused}, draft kept ${after.draft}`,
      );
      await p.click('#gl', { position: { x: 20, y: 400 } }).catch(() => {});
      await p.evaluate(t => {
        const W = window.wakeline;
        if (!W.ui.route) W.setTool({ kind: 'route', arg: t.ship });
        W.ui.route.stops = [t.a, t.b];
      }, t);
      await p.focus('#gl');
      await p.keyboard.press('Enter');
      await frames(p, 2);
      check(
        (await p.evaluate(() => window.wakeline.state.routes.length)) === 1,
        'with the map focused, Enter still opens the drafted route',
      );
      check(!csp.length, 'the content security policy blocked nothing: ' + (csp.join(' | ') || 'none'));
      await ctx.close();
    }

    // ---- a pinch of three fingers, one lifting; a drag cancelled
    {
      const { ctx, p } = await page({ vp: { width: 844, height: 600 }, touch: true });
      const jump = await p.evaluate(async () => {
        const W = window.wakeline,
          cv = document.querySelector('#gl'),
          y = 300,
          wait = () => new Promise(r => requestAnimationFrame(r));
        const ev = (type, id, x) =>
          cv.dispatchEvent(
            new PointerEvent(type, {
              pointerId: id,
              pointerType: 'touch',
              isPrimary: id === 1,
              clientX: x,
              clientY: y,
              bubbles: true,
              cancelable: true,
            }),
          );
        ev('pointerdown', 1, 40);
        ev('pointerdown', 2, 140);
        ev('pointermove', 2, 160);
        ev('pointerdown', 3, 280);
        ev('pointerup', 1, 40);
        await wait();
        const c = W.R.cam,
          x0 = c.x,
          z0 = c.z;
        ev('pointermove', 2, 161);
        await wait();
        const moved = Math.hypot(c.x - x0, c.z - z0);
        ev('pointerup', 2, 161);
        ev('pointerup', 3, 280);
        return moved;
      });
      check(
        jump < 0.5,
        `after one of three fingers lifts, a 1-pixel move turns the camera by ${jump.toFixed(2)} tiles (it jumped by over 12)`,
      );
      const cancelled = await p.evaluate(async () => {
        const W = window.wakeline,
          cv = document.querySelector('#gl'),
          wait = () => new Promise(r => requestAnimationFrame(r));
        W.setTool({ kind: 'dredge', arg: 2 });
        await wait();
        const s = W.state,
          at = s.suggest;
        const q = W.R.project(at.ax + 2.5, 0, at.ay + 2.5),
          q2 = W.R.project(at.ax + 5.5, 0, at.ay + 4.5);
        cv.dispatchEvent(
          new PointerEvent('pointerdown', {
            pointerId: 9,
            pointerType: 'mouse',
            button: 0,
            buttons: 1,
            isPrimary: true,
            clientX: q.x,
            clientY: q.y,
            bubbles: true,
          }),
        );
        cv.dispatchEvent(
          new PointerEvent('pointermove', {
            pointerId: 9,
            pointerType: 'mouse',
            buttons: 1,
            isPrimary: true,
            clientX: q2.x,
            clientY: q2.y,
            bubbles: true,
          }),
        );
        await wait();
        const during = { preview: W.R.preview.length, info: W.ui.dragInfo };
        const m0 = s.money;
        window.dispatchEvent(new Event('blur'));
        await wait();
        return {
          during,
          after: {
            preview: W.R.preview.length,
            info: W.ui.dragInfo,
            drag: !!W.ui.drag,
            status: document.querySelector('#status').textContent,
          },
          spent: m0 - s.money,
        };
      });
      check(
        cancelled.during.preview > 0 &&
          !cancelled.after.preview &&
          !cancelled.after.info &&
          !cancelled.after.drag &&
          !/\$/.test(cancelled.after.status) &&
          cancelled.spent === 0,
        'a dredging drag cut off by the window losing focus leaves no preview, no price and no charge: ' +
          JSON.stringify(cancelled),
      );
      await ctx.close();
    }

    // ---- looking elsewhere forgets the Show me spot; buying back shares
    {
      const { ctx, p } = await page();
      await frames(p, 2);
      await p.click('#guide [data-cat]');
      await frames(p, 4);
      await p.evaluate(() => {
        window.wakeline.toast('info', 'Something far away', 20, 20);
      });
      await p.click('#toasts .toast.go');
      await frames(p, 3);
      const looked = await p.evaluate(() => ({ x: window.wakeline.R.cam.x, z: window.wakeline.R.cam.z }));
      await p.locator('#tray .tc').nth(1).click();
      await frames(p, 5);
      const after = await p.evaluate(() => ({ x: window.wakeline.R.cam.x, z: window.wakeline.R.cam.z }));
      const moved = Math.hypot(after.x - looked.x, after.z - looked.z);
      check(
        moved < 1,
        `after a notification takes the camera elsewhere, choosing a tool card leaves it there (moved ${moved.toFixed(1)} tiles; it used to snap back 124)`,
      );
      await p.evaluate(() => {
        const W = window.wakeline,
          s = W.state;
        s.month = 70;
        s.day = 2100;
        s.tick = 21000;
        s.takeoverRun = 14;
        s.money = 2e6;
        W.openPanel('goals');
      });
      await frames(p, 2);
      const cost = await p.evaluate(() => window.wakeline.Sim.fendCost(window.wakeline.state));
      check(
        await p.locator('#panel #fendoff').isEnabled(),
        'after the first takeover warning, Goals offers to buy back the shares',
      );
      await p.click('#panel #fendoff');
      await frames(p, 2);
      check(await p.evaluate(() => window.wakeline.ui.modal === 'fend'), 'it asks first');
      await p.click('#modal #fy');
      await frames(p, 3);
      const r = await p.evaluate(() => {
        const s = window.wakeline.state;
        window.wakeline.renderPanel(true);
        return {
          run: s.takeoverRun,
          money: s.money,
          fended: s.fended,
          again: !!document.querySelector('#panel #fendoff'),
        };
      });
      check(
        r.run === 0 && r.money === 2e6 - cost && r.fended === 70,
        `buying back for $${cost.toLocaleString()} ends the takeover count and charges once: ${JSON.stringify(r)}`,
      );
      await p.evaluate(() => {
        const s = window.wakeline.state;
        s.takeoverRun = 14;
        window.wakeline.renderPanel(true);
      });
      check(!(await p.locator('#panel #fendoff').count()), 'and the offer does not come back');
      await ctx.close();
    }

    // ---- save codes: too long, or built to unpack to hundreds of MB
    {
      const { ctx, p } = await page();
      const name0 = await p.evaluate(() => window.wakeline.state.companyName);
      const tryCode = async code => {
        await p.evaluate(() => window.wakeline.openPanel('menu'));
        await p.evaluate(c => {
          document.querySelector('#code').value = c;
        }, code);
        const t0 = Date.now();
        await p.click('#ld');
        const msg = await p.evaluate(async () => {
          const t0 = Date.now();
          for (;;) {
            const t = [...document.querySelectorAll('#toasts .toast.bad')].map(e => e.innerText).join(' | ');
            if (t || Date.now() - t0 > 60000) return t;
            await new Promise(r => setTimeout(r, 100));
          }
        });
        await p.evaluate(() => {
          const m = window.wakeline.ui.toastMap;
          for (const v of m.values()) {
            clearTimeout(v.tm);
            v.el.remove();
          }
          m.clear();
        });
        return { ms: Date.now() - t0, msg };
      };
      // the game's own reading, timed apart from the text box (laying out megabytes of text is the browser's cost)
      const own = code =>
        p.evaluate(async c => {
          const t0 = performance.now();
          let m = '';
          try {
            await window.wakeline.readCode(c);
          } catch (e) {
            m = e.message;
          }
          return { ms: Math.round(performance.now() - t0), m };
        }, code);
      const longCode = 'W0:' + 'A'.repeat(17 * 1024 * 1024),
        bombCode = 'W1:' + zlib.gzipSync(Buffer.alloc(400 * 1024 * 1024, 32), { level: 9 }).toString('base64');
      const a = await own(longCode),
        c = await own(bombCode);
      check(/too large/.test(a.m) && a.ms < 500, `the game refuses a 17 MB code in ${a.ms} ms: ${a.m}`);
      check(
        /too large/.test(c.m) && c.ms < 3000,
        `and a ${Math.round(bombCode.length / 1024)} KB code that would unpack to 400 MB in ${c.ms} ms (it froze the page for 15 s): ${c.m}`,
      );
      const big = await tryCode(longCode),
        bomb = await tryCode(bombCode);
      check(
        /too large/.test(big.msg) && /too large/.test(bomb.msg),
        `through Load save code, both say why: "${big.msg}" / "${bomb.msg}"`,
      );
      check((await p.evaluate(() => window.wakeline.state.companyName)) === name0, 'and the company on screen stays');
      await ctx.close();
    }

    // ---- an autosave that reads (nothing checks for a missing ledger) but would stop the game: held aside at start, not played
    {
      const bad = await (async () => {
        const { ctx, p } = await page();
        const j = await p.evaluate(() => {
          const S = window.wakeline.Sim,
            o = JSON.parse(S.serialize(window.wakeline.state));
          o.month0 = null;
          return JSON.stringify(o);
        });
        await ctx.close();
        return j;
      })();
      const { ctx, p } = await page({
        keep: true,
        init: {
          fn: j => {
            if (!sessionStorage.getItem('planted')) {
              localStorage.setItem('wakeline-save-v2', j);
              sessionStorage.setItem('planted', '1');
            }
          },
          arg: bad,
        },
      });
      const r = await p.evaluate(() => ({
        unreadable: !!window.wakeline.ui.unreadable,
        modal: window.wakeline.ui.modal,
        msg: window.wakeline.ui.unreadable && window.wakeline.ui.unreadable.msg,
      }));
      check(
        r.unreadable && r.modal === 'unreadable' && /stops the game/.test(r.msg || ''),
        'an autosave that would stop the game is not played: the game holds it aside and asks what to do: ' +
          JSON.stringify(r).slice(0, 200),
      );
      await ctx.close();
    }

    finish(errs);
    await b.close();
  },
);

await section(
  'Dredging by dragging on the map, undo, selling with a question, pace, companies kept side by side, and a save changed by hand',
  async () => {
    const b = await launch(),
      ctx = await b.newContext({ viewport: { width: 1366, height: 800 } }),
      p = await ctx.newPage(),
      errs = watchErrors(p);
    await p.goto(GAME_URL);
    await ready(p, errs);
    const close = () =>
      p.evaluate(() => {
        const W = window.wakeline;
        W.ui.modal = null;
        document.querySelector('#modal').hidden = true;
        W.ui.paused = true;
      });
    const now = () =>
      p.evaluate(() => {
        const s = window.wakeline.state;
        return {
          money: Math.round(s.money),
          terms: s.terms.filter(t => !t.builtin && !t.owner).length,
          ships: s.ships.length,
          routes: s.routes.length,
          dug: s.dredged.reduce((a, v) => a + (v > 0 ? 1 : 0), 0),
          undo: !document.querySelector('#undo').disabled,
          title: document.querySelector('#undo').title,
        };
      });
    await close();
    // always the same sea, so a failure can be repeated
    await p.evaluate(
      seed => window.wakeline.start(window.wakeline.Sim.create(seed, { coast: 'classic' })),
      +process.env.SEED || 5,
    );
    await close();
    // four sea tiles in a row that can be dredged deep, with the camera over them
    const at = await p.evaluate(() => {
      const W = window.wakeline,
        S = W.Sim,
        s = W.state;
      s.money = 5e6;
      for (let y = 62; y < 158; y++)
        for (let x = 62; x < 154; x++) {
          const plan = S.dredgePlan(s, S.rectTiles(x, y, x + 3, y + 1), 2);
          if (
            plan.ok.every(Boolean) &&
            plan.cost > 0 &&
            s.depth[S.idx(x, y)] > 0.3 &&
            s.depth[S.idx(x + 3, y + 1)] > 0.3 &&
            !S.entityAt(s, x, y)
          ) {
            Object.assign(W.R.cam, { x: x + 2, z: y + 1, dist: 22, yaw: 0, pitch: 1.35 });
            return [x, y];
          }
        }
      return null;
    });
    check(!!at, 'there is shallow water to dredge on the home coast');
    // the camera's height eases to the ground under it: wait until it has stopped, however slow the machine draws
    await p.waitForFunction(
      () => {
        const W = window.wakeline,
          y = W.R.cam.ty,
          still = Math.abs(y - W.__ty) < 1e-4;
        W.__ty = y;
        return still;
      },
      null,
      { polling: 400, timeout: 60000 },
    );
    await p.click('#tools [data-cat="dredge"]');
    await p.waitForTimeout(200);
    await p.evaluate(() => window.wakeline.setTool({ kind: 'dredge', arg: 2 }));
    await p.waitForTimeout(100);
    const spot = (x, y) =>
      p.evaluate(
        ([x, y]) => {
          const R = window.wakeline.R,
            v = R.project(x + 0.5, R.wl || 0, y + 0.5);
          return [v.x, v.y];
        },
        [x, y],
      );
    const from = await spot(...at),
      to = await spot(at[0] + 3, at[1] + 1),
      before = await now();
    await p.mouse.move(...from);
    await p.mouse.down();
    await p.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, { steps: 4 });
    await p.mouse.move(...to, { steps: 4 });
    await p.waitForTimeout(150);
    const quoted = await p.textContent('#status');
    await p.mouse.up();
    await p.waitForTimeout(400);
    const dug = await now();
    check(
      before.dug === 0 && dug.dug >= 8 && before.money - dug.money === 8 * 2500 && dug.money < before.money,
      `dragging over the sea dredges it (${dug.dug} tiles for $${before.money - dug.money}); while dragging it said "${quoted.trim().slice(0, 90)}"`,
    );
    check(!before.undo && dug.undo && /dredging/.test(dug.title), `and Undo lights up: "${dug.title}"`);
    await p.keyboard.press('Control+z');
    await p.waitForTimeout(500);
    const undone = await now();
    check(
      undone.dug === 0 && undone.money === before.money && !undone.undo,
      'Ctrl+Z puts the sea bed and the money back',
    );
    // a route with two ships; selling one asks first
    await p.evaluate(() => {
      const W = window.wakeline,
        S = W.Sim,
        s = W.state,
        g = s.suggest,
        a = S.build(s, 'paxterm', g.ax, g.ay).term,
        b = S.build(s, 'paxterm', g.bx, g.by).term;
      S.build(s, 'depot', g.yx, g.yy);
      S.createRoute(s, [a.id, b.id], g.ship);
      W.setTool({ kind: 'inspect' });
      W.openPanel('routes');
    });
    await p.click('#panel [data-add]');
    await p.click('#panel [data-add]');
    await p.waitForTimeout(100);
    const two = await now();
    await p.click('#panel [data-sell]');
    const q = await p.textContent('#modal');
    check(
      two.ships === 2 && /^Sell /.test(q.trim()) && (await now()).ships === 2,
      `selling a ship asks first: "${q.trim().slice(0, 100)}"`,
    );
    await p.click('#ano');
    check((await now()).ships === 2, 'Go back keeps it');
    await p.click('#panel [data-sell]');
    await p.click('#ayes');
    await p.waitForTimeout(100);
    const one = await now();
    check(one.ships === 1 && /selling/.test(one.title), 'Sell it sells it');
    await p.click('#undo');
    await p.waitForTimeout(500);
    const again = await now();
    check(again.ships === 2 && again.money === two.money, 'and the Undo button brings it back');
    // every company put on screen reuses the ground's buffers on the graphics card
    const made = await p.evaluate(() => {
      const W = window.wakeline,
        gl = W.R.gl,
        real = gl.createBuffer.bind(gl);
      let n = 0;
      gl.createBuffer = () => {
        n++;
        return real();
      };
      for (let k = 0; k < 3; k++) W.R.sync(W.state, true);
      delete gl.createBuffer;
      return n;
    });
    check(made === 0, `drawing another company from scratch makes no new buffers on the graphics card (${made})`);
    // an undo is good for ten days
    await p.evaluate(() => {
      const W = window.wakeline;
      for (let k = 0; k <= W.Sim.TPD * 11; k++) W.Sim.tick(W.state);
      W.ui.paused = false;
    });
    await p.waitForFunction(() => document.querySelector('#undo').disabled, null, { timeout: 60000 }).catch(() => {});
    check(!(await now()).undo, 'after eleven days there is nothing left to undo');
    await p.evaluate(() => {
      window.wakeline.ui.paused = true;
    });
    // pace, in the orders of a route
    await p.evaluate(() => {
      const W = window.wakeline;
      W.ui.orders = W.state.routes[0].id;
      W.openPanel('routes');
      W.renderPanel(true);
    });
    await p.selectOption('#panel [data-pace]', '0');
    check(
      (await p.evaluate(() => window.wakeline.state.routes[0].pace === 0)) &&
        /50% less fuel/.test(await p.textContent('#panel [data-pace]')),
      'Orders sets how hard the ships are driven, with the fuel it saves',
    );
    // three companies side by side
    for (const [k, name] of ['First Line', 'Second Line', 'Third Line'].entries()) {
      await p.evaluate(
        ([name, k]) => {
          const W = window.wakeline,
            s = W.state;
          if (k) W.Sim.borrow(s, 25000);
          s.companyName = name;
          W.openPanel('menu');
        },
        [name, k],
      );
      if (k < 2) {
        await p.fill('#seed', String(50 + k));
        await p.click('#nw');
        await replaceIfAsked(p);
        await close();
      }
    }
    await p.evaluate(() => {
      window.wakeline.openPanel('menu');
      window.wakeline.renderPanel(true);
    });
    const listed = await p.$$eval('#panel [data-play]', els => els.map(e => e.closest('tr').innerText.split('\n')[0]));
    check(
      listed.length === 2 && /Second/.test(listed[0]) && /First/.test(listed[1]),
      'the companies put away are listed, newest first: ' + listed.join(', '),
    );
    await p.screenshot({ path: shot('companies.png') });
    await p.click('#panel [data-play="1"]');
    await p
      .waitForFunction(() => !window.wakeline.ui.busy && window.wakeline.state.companyName === 'First Line', null, {
        timeout: 60000,
      })
      .catch(() => {});
    await close();
    await p.evaluate(() => {
      window.wakeline.openPanel('menu');
      window.wakeline.renderPanel(true);
    });
    const swapped = await p.$$eval('#panel [data-play]', els => els.map(e => e.closest('tr').innerText.split('\n')[0]));
    check(
      (await now()).routes === 1 && swapped.length === 2 && /Third/.test(swapped[0]) && /Second/.test(swapped[1]),
      'playing the first puts the third away in its place: ' + swapped.join(', '),
    );
    await p.click('#panel [data-drop="1"]');
    await p.click('#ayes');
    await p.waitForTimeout(100);
    check((await p.locator('#panel [data-play]').count()) === 1, 'Delete asks, then deletes one');
    await p.reload();
    await ready(p, errs);
    await close();
    await p.evaluate(() => window.wakeline.openPanel('menu'));
    check(
      (await p.locator('#panel [data-play]').count()) === 1 &&
        (await p.evaluate(() => window.wakeline.state.companyName === 'First Line')),
      'all of it still so after a reload',
    );
    // a list kept by an earlier version was a single company
    await p.evaluate(() => {
      const v = JSON.parse(localStorage.getItem('wakeline-prev'))[0];
      localStorage.setItem('wakeline-prev', JSON.stringify(v));
      window.wakeline.openPanel('finance');
      window.wakeline.openPanel('menu');
    });
    check(
      (await p.locator('#panel [data-play]').count()) === 1,
      'the one company an earlier version kept is still there',
    );
    // a save with its cash changed by hand opens, is marked, and keeps no score
    const cheat = await p.evaluate(async () => {
      const W = window.wakeline,
        s = W.state;
      const st = await W.readCode(W.Sim.serialize(s).replace(/"money":-?[\d.]+/, '"money":9000000'));
      W.start(st);
      W.openPanel('menu');
      W.renderPanel(true);
      const text = document.querySelector('#panel').innerText;
      W.state.month = 400;
      W.state.day = 400 * 30;
      W.state.tick = W.state.day * 10;
      const r = W.Sim.retire(W.state);
      return {
        edited: st.edited,
        text: /changed outside the game/.test(text),
        r: r.ok,
        best: JSON.parse(localStorage.getItem('wakeline-best') || '[]').length,
      };
    });
    await p.evaluate(() => {
      window.wakeline.ui.paused = false;
    });
    await p.waitForFunction(() => window.wakeline.ui.modal === 'over', null, { timeout: 60000 }).catch(() => {});
    const over = await p.evaluate(() => ({
      text: document.querySelector('#modal').innerText,
      best: JSON.parse(localStorage.getItem('wakeline-best') || '[]').length,
    }));
    check(
      cheat.edited && cheat.text && cheat.r && over.best === cheat.best && /not listed/.test(over.text),
      `a save changed by hand plays, says so, and keeps no score (${JSON.stringify(cheat)})`,
    );
    await ctx.close();
    finish(errs);
    await b.close();
  },
);

await section(
  'Help with planning: what a ship would add, a channel to dredge, an escort, and what the bank lends',
  async () => {
    const b = await launch(),
      p = await (await b.newContext({ viewport: { width: 1366, height: 800 } })).newPage(),
      errs = watchErrors(p);
    await p.goto(GAME_URL);
    await ready(p, errs);
    check((await p.$('#wcount')) === null, 'a copy played from a file does not ask about counting visits');
    await p.evaluate(() => {
      const W = window.wakeline,
        S = W.Sim,
        s = S.create(1),
        g = s.suggest,
        q = g.cargo;
      s.money = 3e6;
      s.books.capital = 3e6;
      s.delivered = 3e5;
      const at = (kind, x, y) => S.build(s, kind, x, y).term;
      const A = at('paxterm', g.ax, g.ay),
        B = at('paxterm', g.bx, g.by),
        C = at('cargoterm', q.ax, q.ay),
        D = at('cargoterm', q.bx, q.by);
      at('depot', g.yx, g.yy);
      if (q.yx != null) at('depot', q.yx, q.yy);
      for (const [stops, ship] of [
        [[A.id, B.id], g.ship],
        [[C.id, D.id], q.ship],
      ])
        S.buyShip(s, S.createRoute(s, stops, ship).route.id);
      S.deepBerth(s, C.id);
      S.deepBerth(s, D.id);
      for (let k = 0; k < S.TPD * S.DPM * 2; k++) S.tick(s);
      W.start(s);
      W.ui.modal = null;
      document.querySelector('#modal').hidden = true;
      W.ui.paused = true;
      window.docks = [C.id, D.id];
    });
    await p.click('[data-panel=routes]');
    const said = await p.textContent('#panel');
    check(
      (said.match(/One more ship would (add|lose) about \$[\d,]+ a month/g) || []).length === 2,
      'each route says what one more ship would add or lose',
    );
    const pick = ship =>
      p.evaluate(k => {
        const W = window.wakeline;
        W.openPanel(null);
        W.ui.cat = 'route';
        W.ui.route = { ship: k, stops: window.docks.slice() };
        W.setTool({ kind: 'route', arg: k });
      }, ship);
    await pick('ultra');
    const tray = await p.textContent('.trayside');
    check(
      /No channel from .* for an ultra container ship/.test(tray) && /Dredge \d+ tiles for \$[\d,]+/.test(tray),
      `without a channel the planner offers one (${(/Dredge [^T]+/.exec(tray) || [''])[0].trim()})`,
    );
    check(await p.evaluate(() => (window.wakeline.R.draftLine || []).length > 6), 'and draws it on the map');
    await p.screenshot({ path: shot('t-channel.png') });
    const cash = () => p.evaluate(() => window.wakeline.state.money);
    const before = await cash(),
      price = +/for \$([\d,]+)/.exec(tray)[1].replace(/,/g, '');
    await p.click('#rdig');
    check(before - (await cash()) === price, 'the button digs it for the price it gave');
    check(
      /About [+−-]?\+?\$?[\d,−-]+/.test(await p.textContent('.trayside')),
      'and the profit to expect takes its place',
    );
    await p.click('#undo');
    check((await cash()) === before, 'undo puts it back');
    await p.click('[data-cat=guard]');
    await p.evaluate(() => window.wakeline.setTool({ kind: 'guard', arg: 'tender' }));
    check((await p.$$eval('#gescort option', o => o.length)) === 2, 'only the cargo route can be escorted');
    await p.selectOption('#gescort', { index: 1 });
    await p.click('#gfin');
    await p.waitForSelector('#gorders');
    check(/Escorting the ships of/.test(await p.textContent('#panel')), 'a tender is bought to escort it, and says so');
    await p.click('#gorders');
    check((await p.inputValue('#gescort')) !== '', 'its orders open with that route picked');
    await p.click('[data-panel=finance]');
    check(/of \$300,000 borrowed/.test(await p.textContent('#panel')), 'Finance says what the bank lends');
    finish(errs);
    await b.close();
  },
);

await section('The clock keeps time on a slow computer', async () => {
  const b = await launch(),
    c = await b.newContext({ viewport: { width: 1000, height: 700 } }),
    errs = [];
  // the page is told that a fifth of a second passes between frames, however long this machine takes over them
  await c.addInitScript(() => {
    const real = window.requestAnimationFrame.bind(window);
    let at = 0;
    window.__frames = 0;
    window.requestAnimationFrame = f =>
      real(() => {
        window.__frames++;
        f((at += 200));
      });
  });
  const p = await c.newPage();
  watchErrors(p, errs);
  await p.goto(GAME_URL);
  await ready(p, errs);
  const ran = await p.evaluate(async () => {
    const W = window.wakeline;
    W.ui.modal = null;
    document.querySelector('#modal').hidden = true;
    W.ui.speed = 4;
    W.ui.paused = false;
    const n = window.__frames,
      t = W.state.tick;
    while (window.__frames < n + 20) await new Promise(r => setTimeout(r, 50));
    W.ui.paused = true;
    return (W.state.tick - t) / (window.__frames - n);
  });
  // 0.2 s at 4 times speed is 8 ticks of a tenth of a second
  check(
    ran > 7 && ran < 9,
    `at five frames a second a game second lasts a second (${ran.toFixed(1)} ticks a frame of 8)`,
  );
  finish(errs);
  await b.close();
});
