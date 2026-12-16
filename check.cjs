// Small helpers shared by every test: an assertion that prints "ok" or "FAIL" and marks the process as failed; a
// section that runs one group of checks and, if it throws, reports that as a failure and goes on to the next group;
// and the saves written by earlier versions of the game, kept together in test/fixtures.json.gz.
//   node test/lib/check.cjs add <save.json>   adds a save (plain JSON, as the game writes it) to that bundle
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib');
let failures = 0;
function check(cond, msg) {
  if (cond) console.log('  ok   ' + msg);
  else { failures++; console.error('  FAIL ' + msg); process.exitCode = 1; }
  return !!cond;
}
check.failures = () => failures;

// One group of checks. Groups that share a file keep their own names, so a throw in one is a failure there and the
// rest still run.
check.section = async (name, fn) => {
  console.log('\n· ' + name);
  try { await fn(); } catch (e) { check(false, name + ' stopped: ' + (e && e.stack || e)); }
};

// The bundle: { "<name>": "<the save's JSON text>" }, gzipped. Names are those of the files the saves came from,
// without .json.gz, so a save is asked for as fixture('wakeline-v7-0.4').
const BUNDLE = path.join(__dirname, '..', 'fixtures.json.gz');
let cache = null;
const all = () => cache || (cache = JSON.parse(zlib.gunzipSync(fs.readFileSync(BUNDLE)).toString()));
check.fixture = name => { const t = all()[name]; if (t == null) throw new Error('No save fixture called ' + name); return t; };
check.fixtureNames = () => Object.keys(all()).sort();
module.exports = check;

if (require.main === module && process.argv[2] === 'add') {
  // a downloaded save file holds a save code (W1: gzip, W0: plain, both in base64); a JSON save is taken as it is
  const file = process.argv[3], raw = fs.readFileSync(file, 'utf8').trim();
  let text;
  try { text = raw.startsWith('W1:') ? zlib.gunzipSync(Buffer.from(raw.slice(3), 'base64')).toString('utf8') : raw.startsWith('W0:') ? Buffer.from(raw.slice(3), 'base64').toString('utf8') : raw; }
  catch (e) { console.error(file + ' holds a save code that could not be unpacked: ' + e.message); process.exit(1); }
  let o; try { o = JSON.parse(text); } catch { o = null; }
  if (!o || o.game !== 'wakeline') { console.error(file + ' is not a Coastwise save'); process.exit(1); }
  const name = path.basename(file).replace(/\.(json|txt)(\.gz)?$/, ''), b = fs.existsSync(BUNDLE) ? all() : {};
  b[name] = text; fs.writeFileSync(BUNDLE, zlib.gzipSync(JSON.stringify(b), { level: 9 }));
  console.log(`added ${name} (format ${o.version || 1}) to test/fixtures.json.gz: ${Object.keys(b).length} saves`);
}
