// Takes the pictures of the game's screens that the README shows, from the game as it is now: node scripts/pictures.mjs
// Run it after a change to a panel or the top bar, look at the pictures, and check that the words under them in the
// README still say what is in them. (art, coasts, seasons and defences show only the models and the land, so they
// change only when render.js does.) A picture is written over the old one in docs/images.
import path from 'node:path';
import { ROOT, GAME_URL, launch, ready, check } from '../test/lib/browser.mjs';

const browser = await launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
await page.goto(GAME_URL);
await ready(page);

const take = async name => {
  await page.mouse.move(720, 500);
  await page.evaluate(() => document.querySelectorAll('.toast').forEach(e => e.remove()));
  await page.waitForTimeout(1200);
  await page.screenshot({ path: path.join(ROOT, 'docs/images', name + '.jpg'), type: 'jpeg', quality: 84 });
  console.log(name);
};
// puts a company on screen, paused, with the camera where it is told
const show = (json, seed, cam) =>
  page.evaluate(
    ([json, seed, cam]) => {
      const W = window.wakeline;
      W.start(json ? W.Sim.deserialize(json) : W.Sim.create(seed, { coast: 'classic' }));
      W.ui.modal = null;
      document.querySelector('#modal').hidden = true;
      W.ui.paused = true;
      if (json) W.Sim.setGuide(W.state, false); // its First steps card would cover the map
      if (cam) Object.assign(W.R.cam, cam);
    },
    [json, seed, cam],
  );
const run = ticks =>
  page.evaluate(n => {
    const W = window.wakeline;
    for (let k = 0; k < n; k++) W.Sim.tick(W.state);
    W.state.events.length = 0;
    W.ui.modal = null;
    document.querySelector('#modal').hidden = true;
  }, ticks);
const panel = name => page.evaluate(n => window.wakeline.openPanel(n), name);
const camera = c => page.evaluate(c => Object.assign(window.wakeline.R.cam, c), c);

// a company nobody has played yet
await show(null, 8);
await page.evaluate(() => window.wakeline.showWelcome('first'));
await take('start');
await show(null, 8);
await page.click('#guide [data-cat]');
await page.evaluate(() => {
  const W = window.wakeline;
  W.ui.cat = null;
  W.renderToolbar();
});
await take('first-steps');
await page.click('#tools [data-cat="build"]');
await take('build');

// a company fifteen years old
const old = check.fixture('seed7-186');
await show(old, 0);
await run(300 * 2 + 40);
await page.evaluate(() => {
  const W = window.wakeline,
    ships = W.state.ships.filter(x => x.state === 'sail'),
    near = a => ships.filter(b => Math.hypot(a.x - b.x, a.y - b.y) < 14).length,
    best = ships.sort((a, b) => near(b) - near(a))[0];
  Object.assign(W.R.cam, { x: best.x, z: best.y, dist: 24, yaw: -0.5, pitch: 0.62 });
  W.ui.paused = false;
});
await page.waitForTimeout(6000);
await page.evaluate(() => {
  window.wakeline.ui.paused = true;
});
await take('harbour');
await camera({ dist: 60, pitch: 0.9 });
for (const name of ['routes', 'finance', 'board']) {
  await panel(name);
  if (name === 'board')
    await page.evaluate(() => {
      const p = document.querySelector('#panel'),
        h = [...p.querySelectorAll('h3')].find(e => /Open requests/.test(e.textContent));
      p.scrollTop = h.offsetTop - 12;
    });
  await take(name);
}
// a route's stops being changed: one more stop on the first route that another of its kind has a pier or dock for
await panel('routes');
await page.evaluate(() => {
  const s = window.wakeline.state,
    r = s.routes.find(a =>
      s.routes.some(b => b !== a && b.shipType === a.shipType && b.stops.some(x => !a.stops.includes(x))),
    ),
    add = s.routes
      .filter(b => b.shipType === r.shipType)
      .flatMap(b => b.stops)
      .find(x => !r.stops.includes(x));
  document.querySelector(`[data-stops="${r.id}"]`).click();
  const list = document.querySelector('#addstop');
  list.value = add;
  list.dispatchEvent(new Event('change'));
  document.querySelector('#editbox').scrollIntoView({ block: 'center' });
});
await take('change-route');
await panel('chains');
await page.selectOption('#ovl', 'chains');
await take('chains');
await page.selectOption('#ovl', '');
await panel('land');
await camera({ x: 110, z: 110, dist: 150, pitch: 1.2 });
await take('land');
await panel(null);

// the shore the sea has marked, in the fourteenth year
await show(old, 0);
await run(1);
await page.evaluate(() => {
  const W = window.wakeline,
    s = W.state,
    N = W.Sim.N;
  const near = a =>
    s.erode.filter(b => Math.hypot((a.i % N) - (b.i % N), ((a.i / N) | 0) - ((b.i / N) | 0)) < 16).length;
  const best = [...s.erode].sort((a, b) => near(b) - near(a))[0];
  Object.assign(W.R.cam, { x: best.i % N, z: (best.i / N) | 0, dist: 34, yaw: -0.6, pitch: 0.9 });
});
await page.selectOption('#ovl', 'coast');
await take('erosion');
await browser.close();
