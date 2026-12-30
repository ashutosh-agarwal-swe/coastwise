// Checks a published copy of the site from outside, the way a visitor's browser reaches it. The deploy runs it once the
// site is up, and the monitor runs it through the day.
//   node scripts/check-site.mjs [address] [--stamp <stamp of the index.html just published>]
// Exits with 1 and says why if anything is wrong. In GitHub Actions the result also goes on the run's page.
import { createHash } from 'node:crypto';
import { appendFileSync } from 'node:fs';
import { HOME } from './site.mjs';

const SLOW = 5000; // ms for a whole file: past this a player would think it broken
export async function checkSite(home, { stamp = null, tries = 3, wait = 5000 } = {}) {
  const problems = [],
    times = [];
  // one dropped connection is not an outage, so each address gets a few tries
  const get = async at => {
    for (let k = 1; ; k++) {
      const t0 = performance.now();
      try {
        const res = await fetch(at, { signal: AbortSignal.timeout(20000), cache: 'no-store' }),
          body = Buffer.from(await res.arrayBuffer());
        if (res.status >= 500 && k < tries) throw new Error('status ' + res.status);
        times.push([at, Math.round(performance.now() - t0), body.length]);
        return { res, body };
      } catch (e) {
        if (k >= tries) {
          problems.push(`${at} did not answer: ${e.cause?.message || e.message}`);
          return null;
        }
        await new Promise(ok => setTimeout(ok, wait));
      }
    }
  };
  const ask = async (file, want) => {
    const got = await get(home + file);
    if (!got) return null;
    if (got.res.status !== 200) {
      problems.push(`${home + file} answered ${got.res.status}`);
      return null;
    }
    if (want && createHash('sha256').update(got.body).digest('hex').slice(0, 12) !== want)
      problems.push(`${file} is not the file that was published`);
    return got.body;
  };
  let live = null;
  const list = await ask('version.json');
  try {
    live = list && JSON.parse(list);
  } catch {
    problems.push('version.json is not readable');
  }
  if (live && stamp && live.files['index.html'] !== stamp)
    problems.push(`the page live now (version ${live.version}) is not the one just published`);
  if (live) {
    await Promise.all(Object.entries(live.files).map(([f, want]) => ask(f === 'index.html' ? '' : f, want)));
    const missing = await get(home + 'no-such-page');
    if (missing && missing.res.status !== 404) problems.push(`a missing page answers ${missing.res.status}, not 404`);
  }
  for (const [at, ms] of times) if (ms > SLOW) problems.push(`${at} took ${(ms / 1000).toFixed(1)} s`);
  return { live, problems, times };
}

if (process.argv[1]?.endsWith('check-site.mjs')) {
  const args = process.argv.slice(2),
    k = args.indexOf('--stamp'),
    stamp = k >= 0 ? args.splice(k, 2)[1] : null,
    home = args[0] || HOME;
  // GitHub Pages lets a file be kept for ten minutes, so a page just published can take that long to show everywhere
  let last;
  for (let k = 0; ; k++) {
    last = await checkSite(home, { stamp });
    if (!stamp || !last.problems.length || k >= 24) break;
    await new Promise(ok => setTimeout(ok, 30000));
  }
  const { live, problems, times } = last;
  const report = [
    `## ${problems.length ? 'Problems' : 'All well'}: ${home}`,
    `Version ${live ? live.version : 'unknown'}.`,
    ...problems.map(p => '- ' + p),
    '',
    '| File | Time | Size |',
    '| --- | --- | --- |',
    ...times
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([at, ms, n]) => `| ${at} | ${ms} ms | ${Math.round(n / 1024)} KB |`),
  ].join('\n');
  console.log(report);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, report + '\n');
  process.exit(problems.length ? 1 : 0);
}
