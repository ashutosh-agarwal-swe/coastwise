// Run the actual UI handlers with deterministic storage failures and cancellable waits.
// Select named source sections so browser-only drawing and audio are not needed here.
'use strict';
const fs = require('node:fs'),
  path = require('node:path'),
  vm = require('node:vm');
const assert = require('node:assert/strict'),
  check = require('./lib/check.cjs');
const Sim = require('./lib/sim.cjs').sized(220);
const src = fs.readFileSync(path.join(__dirname, '..', 'ui.js'), 'utf8');
function section(from, to) {
  const a = src.indexOf(from),
    rest = src.slice(a + 1),
    at = typeof to === 'string' ? rest.indexOf(to) : rest.search(to),
    b = at < 0 ? -1 : a + 1 + at;
  assert(a >= 0 && b > a, 'missing handler ' + from);
  return src.slice(a, b);
}
const main = 'wakeline-save-v2',
  prev = 'wakeline-prev',
  owner = 'wakeline-save-owner',
  journal = 'wakeline-restore-journal';
const buttons = {},
  handlers = {},
  db = new Map(),
  noop = () => {};
const q = k => (buttons[k] ||= {});
const storage = {
  getItem: k => db.get(k) ?? null,
  setItem: (k, v) => db.set(k, v),
  removeItem: k => db.delete(k),
};
const ui = { started: true, labels: new Map(), keys: new Set() };
const win = {
  CompressionStream,
  DecompressionStream,
  addEventListener: (k, f) => {
    handlers[k] = f;
  },
};
const ctx = {
  Sim,
  ui,
  s: null,
  window: win,
  crash: { shown: false },
  SAVE_KEY: main,
  cv: {},
  p: { querySelector: q },
  localStorage: { ...storage },
  R: { cam: {}, sync: noop },
  document: {
    querySelector: () => null,
    getElementById: () => null,
  },
  $: q,
  esc: String,
  modal: (html, id) => {
    ui.modal = id;
    buttons['#ry'] = {};
    return { querySelector: q, querySelectorAll: () => [q('#ry'), q('#rd'), q('#rk')] };
  },
  toast: noop,
  slotLost: () => {
    ui.slotLost = true;
  },
  storageWorks: noop,
  warnStorage: noop,
  loadFailed: noop,
  clearToasts: noop,
  showUndo: noop,
  setTimeout: noop,
  setOverlay: noop,
  tried: noop,
  TRIED_BY: {},
  setTool: noop,
  refreshTop: noop,
  renderSpeed: noop,
  updateStatus: noop,
  openPanel: noop,
  showWelcome: noop,
  Blob,
  Response,
  CompressionStream,
  DecompressionStream,
  TextDecoder,
  atob,
  btoa,
  clearTimeout,
  console,
};
vm.runInNewContext(
  [
    section(
      'async function gz(',
      /document\.addEventListener\('visibilitychange', \(\) => \{\s*if \(document\.visibilityState === 'hidden'\) flushSave/,
    ),
    section('const showSavedAt =', 'function slotLost()'),
    section('function show(state', 'let uiTimer'),
    section('function closeModal()', '// mode '),
    section("window.addEventListener('keydown'", "window.addEventListener('keyup'"),
    section("p.querySelector('#nw').onclick", "p.querySelector('#mmode').onchange"),
  ].join('\n'),
  ctx,
);
const snap = () => [main, prev, owner, journal].map(storage.getItem);
const fail = () => {
  throw new Error('quota');
};
const escape = () => handlers.keydown({ target: {}, key: 'Escape', preventDefault: noop });
const original = Sim.create(8);
Sim.borrow(original, 25000);
const bytes = Sim.serialize(original);
async function run() {
  const other = JSON.stringify(await ctx.verifiedCode(Sim.create(27)));
  function reset() {
    Object.assign(ctx.localStorage, storage);
    db.clear();
    Object.assign(ui, { modal: null, holdAutosave: false, busy: null, dirty: false });
    ctx.start(Sim.deserialize(bytes));
    db.set(prev, other);
    return snap();
  }
  const replace = () => ctx.replaceCompany(() => ctx.start(Sim.create(3)), 'New sea');
  let was = reset();
  replace();
  const pending = q('#ry').onclick();
  escape();
  await pending;
  assert.deepEqual(snap(), was);
  check(ctx.s.seed === 8 && !ui.busy, 'Escape while preparing replacement preserves the previous company');
  db.set('wakeline-map', 'regions');
  Object.assign(q('#msize'), { value: 'open' });
  q('#mmode').value = 'free';
  q('#mcoast').value = 'classic';
  q('#seed').value = '3';
  q('#nw').onclick();
  q('#rk').onclick();
  check(
    db.get('wakeline-map') === 'regions' && !db.has('wakeline-coastal'),
    'Keep playing preserves setup preferences',
  );
  q('#nw').onclick();
  await q('#ry').onclick();
  check(
    ctx.s.seed === 3 && db.get('wakeline-map') === 'open' && JSON.parse(db.get(main)).seed === 3,
    'confirmed replacement persists the new setup and company',
  );
  was = reset();
  ctx.localStorage.setItem = (k, v) => (k === prev ? fail() : storage.setItem(k, v));
  replace();
  await q('#ry').onclick();
  assert.deepEqual(snap(), was);
  check(ui.modal === 'replace' && q('#ry').id === 'rn', 'a full backup slot leaves the fallback choice to the player');
  for (const key of [main, prev, owner, journal]) {
    was = reset();
    ctx.localStorage.setItem = (k, v) => (k === key ? fail() : storage.setItem(k, v));
    await ctx.playKept(0);
    assert.deepEqual(snap(), was);
    check(ctx.s.seed === 8 && !ui.busy, 'failed write preserves both companies and ownership for ' + key);
  }
  was = reset();
  ctx.localStorage.getItem = k => (k === main ? fail() : storage.getItem(k));
  await ctx.playKept(0);
  assert.deepEqual(snap(), was);
  check(ctx.s.seed === 8, 'failed initial read prevents all writes');
  was = reset();
  let writes = 0;
  ctx.localStorage.setItem = (k, v) => {
    if (k === prev || (k === main && ++writes > 1)) fail();
    storage.setItem(k, v);
  };
  await ctx.playKept(0);
  check(
    ctx.s.seed === 8 && ui.holdAutosave && db.has(journal) && !ctx.autosave(),
    'failed rollback retains a journal and prevents autosaves',
  );
  Object.assign(ctx.localStorage, storage);
  ctx.recoverSwap();
  ctx.recoverSwap();
  assert.deepEqual(snap(), was);
  check(true, 'retrying interrupted recovery restores all records exactly once');
  reset();
  db.set(owner, JSON.stringify({ tab: 'foreign' }));
  was = snap();
  await ctx.playKept(0);
  assert.deepEqual(snap(), was);
  check(ui.slotLost, 'a non-owner cannot swap the saved records');
  reset();
  const late = ctx.playKept(0);
  db.set(owner, JSON.stringify({ tab: 'foreign' }));
  db.set(main, Sim.serialize(Sim.create(17)));
  db.set(prev, 'newer');
  was = snap();
  await late;
  assert.deepEqual(snap(), was);
  check(ctx.s.seed === 8, 'concurrent changes during decoding cancel the restore');
  was = reset();
  const save = ctx.makeCode;
  ctx.makeCode = json => {
    Sim.borrow(ctx.s, 25000);
    return save(json);
  };
  await ctx.playKept(0);
  ctx.makeCode = save;
  assert.deepEqual(snap(), was);
  check(
    ctx.s.loan === 50000 && ctx.s.seed === 8,
    'late changes to the outgoing company abort the swap without losing the action',
  );
  was = reset();
  const cancel = ctx.playKept(0);
  escape();
  await cancel;
  assert.deepEqual(snap(), was);
  check(!ui.busy && !ui.modal, 'cancelling restore releases the controls without a write');
  for (const compressed of [true, false]) {
    reset();
    win.CompressionStream = compressed ? CompressionStream : null;
    win.navigator = { locks: { request: async (name, f) => f() } };
    await ctx.playKept(0);
    const restored = await ctx.readCode(ctx.keptCompanies()[0].code);
    check(
      ctx.s.seed === 27 &&
        JSON.parse(db.get(main)).seed === 27 &&
        restored.seed === 8 &&
        restored.loan === 25000 &&
        ctx.ownSlot() &&
        !db.has(journal),
      'verified swap, compression ' + compressed,
    );
  }
}
run().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
