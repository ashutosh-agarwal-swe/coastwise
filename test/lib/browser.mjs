// Shared setup for the browser tests: finds Playwright, launches a headless browser with software WebGL,
// and gives paths for the game page and for screenshots (test-output/, ignored by git).
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import check from './check.cjs';

const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(here, '..', '..');
export const GAME_URL = pathToFileURL(path.join(ROOT, 'index.html')).href;
export const OUT = path.join(ROOT, 'test-output');
mkdirSync(OUT, { recursive: true });
export const shot = name => path.join(OUT, name);
export { check };

// PLAYWRIGHT_MODULE lets a machine without the npm package point at another copy.
const pw = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
export const BROWSER = process.env.BROWSER || 'chromium';

// Browsers launched and not yet closed, so a section that stops halfway leaves none running.
const live = new Set();
export async function launch() {
  const type = pw[BROWSER] || (pw.default && pw.default[BROWSER]);
  if (!type) throw new Error('Unknown browser ' + BROWSER);
  const opts = { headless: true };
  if (BROWSER === 'chromium') {
    // software WebGL2, so the tests run on machines with no GPU (a build server, say)
    opts.args = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
    if (process.env.CHROME_PATH) opts.executablePath = process.env.CHROME_PATH;
  }
  // Firefox keeps WebGL off for software graphics unless told otherwise
  if (BROWSER === 'firefox') opts.firefoxUserPrefs = { 'webgl.force-enabled': true, 'webgl.disabled': false };
  // With software graphics a frame can take a second on a slow machine (some builds draw through llvmpipe rather
  // than SwiftShader), so pages get longer to load and actions longer to wait than Playwright's defaults
  const browser = await type.launch(opts),
    newContext = browser.newContext.bind(browser);
  browser.newContext = async o => {
    const c = await newContext(o);
    c.setDefaultNavigationTimeout(120000);
    c.setDefaultTimeout(60000);
    // the visit counter gets its picture from here, so no test is ever counted as a visit
    await c.route('**/releases/download/visit-counter/*', r =>
      r.fulfill({
        contentType: 'image/gif',
        body: Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64'),
      }),
    );
    // drawn at half size and without smoothed edges: with no graphics card that is three times as many frames a second,
    // and nothing here looks at single pixels
    await c.addInitScript(() => {
      Object.defineProperty(window, 'devicePixelRatio', { get: () => 0.5 });
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (kind, o) {
        return get.call(this, kind, kind === 'webgl2' ? { ...o, antialias: false } : o);
      };
    });
    // SLOW_FRAME=1000 makes every frame take that many milliseconds longer: what passes so passes on a slow test machine
    const slow = +process.env.SLOW_FRAME || 0;
    if (slow)
      await c.addInitScript(ms => {
        const real = window.requestAnimationFrame.bind(window);
        window.requestAnimationFrame = f =>
          real(now => {
            f(now);
            for (const end = performance.now() + ms; performance.now() < end;);
          });
      }, slow);
    // the inner parts of the simulation that tests reach for, put beside what the page uses
    await c.addInitScript(() =>
      addEventListener('DOMContentLoaded', () => {
        if (window.Sim) Object.assign(window.Sim, window.Sim.forTests);
      }),
    );
    return c;
  };
  browser.newPage = async o => (await browser.newContext(o)).newPage();
  live.add(browser);
  browser.on('disconnected', () => live.delete(browser));
  return browser;
}

// One group of browser checks in a file of several: if it throws (a timeout, a page that never starts), that is a
// failure of this group, its browsers are closed, and the next group runs.
export async function section(name, fn) {
  console.log('\n· ' + name);
  const before = new Set(live);
  try {
    await fn();
  } catch (e) {
    check(false, name + ' stopped: ' + ((e && e.stack) || e));
  }
  for (const b of [...live]) if (!before.has(b)) await b.close().catch(() => {});
}

// Collects page errors and console errors. Pass a shared
// list to collect several pages' errors in one place: the list itself fills as errors arrive, so keep it (copying
// it with ...watchErrors(p) would copy an empty list and miss every later error).
// The page loads nothing from outside; the font requests below are only ignored for older copies of the page that still
// asked for a web font. A failed request for anything else, the game's own files above all, is an error.
const OPTIONAL = /^https?:\/\/fonts\.(googleapis|gstatic)\.com\//;
export function watchErrors(page, errs = []) {
  page.on('console', m => {
    if (m.type() !== 'error') return;
    const url = (m.location() && m.location().url) || '';
    if (OPTIONAL.test(url) && /Failed to load resource/.test(m.text())) return;
    errs.push(m.text() + (url ? ' [' + url + ']' : ''));
  });
  page.on('requestfailed', r => {
    if (!OPTIONAL.test(r.url()))
      errs.push('request failed: ' + r.url() + ' (' + ((r.failure() && r.failure().errorText) || 'unknown') + ')');
  });
  page.on('pageerror', e => errs.push('pageerror: ' + e.message + '\n' + e.stack));
  return errs;
}

export function finish(errs) {
  check(errs.length === 0, 'no page errors' + (errs.length ? ':\n' + errs.join('\n') : ''));
}

// Waits for the game to have a company. If it never does, the error says what the page showed instead: the WebGL2
// message, a page error, or nothing at all, so a failure on another machine can be read from the log alone.
export async function ready(p, errs = [], timeout = 120000) {
  try {
    await p.waitForFunction(() => window.wakeline && window.wakeline.state, null, { timeout });
  } catch (e) {
    const seen = await p
      .evaluate(() => ({
        handle: typeof window.wakeline,
        fatal: (window.wakeline && window.wakeline.fatal) || null,
        ready: document.readyState,
        scripts: ['Sim', 'WakelineRenderer'].map(k => k + ':' + typeof window[k]).join(' '),
        webgl2: (() => {
          try {
            return !!document.createElement('canvas').getContext('webgl2');
          } catch (x) {
            return 'threw ' + x.message;
          }
        })(),
        text: document.body ? document.body.innerText.slice(0, 300) : '',
      }))
      .catch(x => ({ unreadable: x.message }));
    throw new Error(
      `The game did not start in ${BROWSER} within ${timeout / 1000} s.\nPage: ${JSON.stringify(seen)}\nErrors so far:\n${errs.join('\n') || '(none)'}`,
      { cause: e },
    );
  }
}

// Starting a company or loading a save over one still in play asks first: answer Replace when the question comes
// (it comes after a save is read, however long a busy machine takes over that), and carry on when it does not. The
// wait ends early once the game has settled without asking: a company nobody has played is replaced at once.
export async function replaceIfAsked(p, wait = 15000) {
  const seen = await p
    .waitForFunction(
      () => {
        const W = window.wakeline,
          m = W && W.ui.modal;
        return m === 'replace'
          ? 'asked'
          : m === 'welcome' ||
              m === 'scenario' ||
              /Company loaded|Save file loaded/.test(document.querySelector('#toasts').textContent)
            ? 'settled'
            : false;
      },
      null,
      { timeout: wait },
    )
    .then(
      h => h.jsonValue(),
      () => 'nothing',
    );
  if (seen !== 'asked') return false;
  // the copy is made and checked before anything is replaced, which can take a while: wait for that to finish and the
  // new company to be on screen (or for the dialog to say no copy could be kept), not a fixed time
  await p.evaluate(() => document.querySelector('#modal #ry').click());
  await p.waitForFunction(
    () =>
      !window.wakeline.ui.busy && (window.wakeline.ui.modal !== 'replace' || !!document.querySelector('#modal #rn')),
    null,
    { timeout: 30000 },
  );
  return await p.evaluate(() => window.wakeline.ui.modal !== 'replace');
}
