// The website as it is published: every page, link, picture and stamp in dist/site and dist/staging, how big it is,
// and the check that watches it once it is live.
//   node test/site.mjs
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import path from 'node:path';
import check from './lib/check.cjs';
import { root, HOME, toHtml, stripTags } from '../scripts/site.mjs';
import { checkSite } from '../scripts/check-site.mjs';
import { addDay } from '../scripts/visits.mjs';

const build = env => {
  const r = spawnSync(process.execPath, ['scripts/package.mjs'], {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, ...env },
  });
  if (r.status) throw new Error('packaging failed: ' + r.stderr);
};
const file = (f, site = 'site') => readFileSync(path.join(root, 'dist', site, f), 'utf8');
const files = (site = 'site') =>
  readdirSync(path.join(root, 'dist', site), { recursive: true, withFileTypes: true })
    .filter(d => d.isFile())
    .map(d =>
      path
        .relative(path.join(root, 'dist', site), path.join(d.parentPath, d.name))
        .split(path.sep)
        .join('/'),
    );
const ld = html =>
  [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)].map(m => JSON.parse(m[1]));

build({ COUNT_VISITS: 'true', PRIVACY_CONTACT: '' });
const counted = { page: file('index.html'), privacy: file('privacy.html'), staging: file('index.html', 'staging') };
build({ COUNT_VISITS: 'false', PRIVACY_CONTACT: 'privacy@example.org' });
const contacted = file('privacy.html');
const PAGES = ['index.html', 'guide.html', 'privacy.html', 'terms.html', '404.html'];

await check.section('Links and pictures', () => {
  const all = new Set(files());
  for (const f of PAGES) {
    const html = file(f),
      ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]),
      out = [];
    for (const [, at] of html.matchAll(/\b(?:href|src)="([^"]+)"/g)) {
      if (/^(data|mailto):/.test(at)) continue;
      const u = new URL(at, HOME + f);
      if (!u.href.startsWith(HOME)) {
        if (u.protocol !== 'https:') out.push(at);
        continue;
      }
      const name = decodeURI(u.pathname.slice(new URL(HOME).pathname.length)) || 'index.html';
      if (!all.has(name) || (name === f && u.hash && !ids.includes(u.hash.slice(1)))) out.push(at);
    }
    check(!out.length, `${f}: every link and picture is there${out.length ? ', but not ' + out.join(', ') : ''}`);
    check(new Set(ids).size === ids.length, `${f}: no id is used twice`);
    check(!/<!-- site:/.test(html), `${f}: nothing left to fill in`);
  }
});

await check.section('What search engines and shared links read', () => {
  for (const f of PAGES) {
    const html = file(f),
      title = /<title>([^<]+)<\/title>/.exec(html)?.[1] || '',
      about = /<meta\s+name="description"\s+content="([^"]+)"/.exec(html)?.[1] || '';
    check(title.length > 10 && title.length <= 65, `${f}: a title that fits a result (${title.length}): ${title}`);
    check(about.length >= 40 && about.length <= 170, `${f}: a description that fits (${about.length})`);
    check((html.match(/<h1[ >]/g) || []).length === 1, `${f}: one main heading`);
    check(/<html lang="en">/.test(html), `${f}: says its language`);
    if (f === '404.html') {
      check(/content="noindex"/.test(html), '404.html: kept out of search');
      continue;
    }
    const at = HOME + (f === 'index.html' ? '' : f);
    check(html.includes(`<link rel="canonical" href="${at}">`), `${f}: names its own address`);
    check(
      html.includes(`property="og:url" content="${at}"`) && html.includes(`content="${HOME}social.jpg"`),
      `${f}: has a card for shared links`,
    );
    check(file('sitemap.xml').includes(`<loc>${at}</loc>`), `${f}: is in the sitemap`);
  }
  const [game] = ld(file('index.html')),
    [faq] = ld(file('guide.html'));
  check(
    game['@type'].includes('VideoGame') && game['@type'].length > 1,
    'the game is described as a VideoGame and as an application',
  );
  check(
    game.offers.price === 0 && game.url === HOME && !game.aggregateRating,
    'free, at its own address, with no made-up rating',
  );
  check(
    faq['@type'] === 'FAQPage' && faq.mainEntity.length >= 6,
    `the guide answers ${faq.mainEntity.length} questions in a form machines read`,
  );
  const guide = stripTags(file('guide.html')).replace(/&quot;/g, '"');
  check(
    faq.mainEntity.every(q => guide.includes(q.name) && guide.includes(q.acceptedAnswer.text.slice(0, 40))),
    'and each answer is on the page too',
  );
});

await check.section('Stamps, size and safety', () => {
  const html = file('index.html');
  for (const f of ['sim.js', 'render.js', 'ui.js']) {
    const stamp = createHash('sha256').update(file(f)).digest('hex').slice(0, 12);
    check(html.includes(`<script src="${f}?v=${stamp}"></script>`), `${f} is loaded by the stamp of its contents`);
  }
  const packed = ['index.html', 'sim.js', 'render.js', 'ui.js'].reduce((a, f) => a + gzipSync(file(f)).length, 0);
  check(packed < 260 * 1024, `the game is under 260 KB to download (${Math.round(packed / 1024)} KB)`);
  for (const f of files().filter(f => /\.(jpg|png)$/.test(f))) {
    const n = statSync(path.join(root, 'dist', 'site', f)).size;
    if (n > 320 * 1024) check(false, `${f} is ${Math.round(n / 1024)} KB, over the 320 KB a picture may be`);
  }
  check(true, 'no picture is over 320 KB');
  const stray = files().filter(
    f => !/^(images\/[\w-]+\.jpg|[\w-]+\.(html|js|png|svg|jpg|xml|json|webmanifest))$/.test(f),
  );
  check(
    !stray.length && !files().some(f => /test|fixture|package/.test(f)),
    'only the site is published' + (stray.length ? ', but also ' + stray.join(', ') : ''),
  );
  const csp = /content="(default-src[^"]+)"/.exec(html)[1],
    openTag = '<script>',
    scriptStart = html.indexOf(openTag),
    scriptEnd = scriptStart >= 0 ? html.indexOf('</script>', scriptStart + openTag.length) : -1,
    inline = scriptEnd >= 0 ? html.slice(scriptStart + openTag.length, scriptEnd) : '';
  check(
    csp.includes(`'sha256-${createHash('sha256').update(inline).digest('base64')}'`),
    'the policy allows the one inline script by its hash',
  );
  check(/connect-src 'none'/.test(csp) && !/https?:/.test(csp), 'and no connection to anywhere else');
  for (const f of PAGES.slice(1)) {
    const pageHtml = file(f),
      lower = pageHtml.toLowerCase();
    let hasScript = false;
    for (let i = lower.indexOf('<script'); i !== -1; i = lower.indexOf('<script', i + 7)) {
      if (!lower.startsWith('<script type="application/ld+json">', i)) hasScript = true;
    }
    check(
      /default-src 'none'/.test(pageHtml) && !hasScript && !/\son\w+=/i.test(pageHtml),
      `${f}: a strict policy, and no script`,
    );
  }
});

await check.section('Staging', () => {
  const page = file('index.html', 'staging'),
    keys = [...file('ui.js', 'staging').matchAll(/['"`]((?:staging-)?wakeline-[a-z0-9-]*)/g)].map(m => m[1]);
  check(/noindex/.test(page) && /<title>Staging/.test(page), 'says what it is and stays out of search');
  check(
    keys.length > 20 && keys.every(k => k.startsWith('staging-')),
    `keeps its companies under other names than the game's (${keys.length} of them)`,
  );
  check(!existsSync(path.join(root, 'dist', 'staging', 'sitemap.xml')), 'has no sitemap');
});

await check.section('Counting visits', () => {
  const at = 'https://github.com/ashutosh-agarwal-swe/coastwise/releases/download/visit-counter/visit.gif';
  check(
    !file('index.html').includes('visit-counter') && /We do not count visits/.test(file('privacy.html')),
    'off, nothing is counted and the privacy page says so',
  );
  check(
    counted.page.includes(`img-src 'self' data: blob: ${at} https://release-assets.githubusercontent.com;`) &&
      counted.page.split(`<meta name="visit-counter" content="${at}">`).length === 2 &&
      counted.page.split(at).length === 3,
    'on, the page names the picture for the game to load after a yes, loads nothing by itself, and allows no more',
  );
  check(
    /off unless you turn it on/.test(counted.privacy) &&
      /Take back your consent/.test(counted.privacy) &&
      !/We do not count visits/.test(counted.privacy),
    'and the privacy page says that instead',
  );
  check(!counted.staging.includes('visit-counter'), 'staging is never counted');
  // the record kept in the release's notes: a line a day, newest first
  let notes = addDay('', '2026-12-26', 12);
  check(/\| 2026-12-26 \| 12 \| 12 \|/.test(notes), 'the first day counts from nothing');
  notes = addDay(notes, '2026-12-27', 40);
  check(
    /\| 2026-12-27 \| 28 \| 40 \|\n\| 2026-12-26 \| 12 \| 12 \|/.test(notes),
    'the next counts what is new, above it',
  );
  check(
    addDay(notes, '2026-12-27', 45) === addDay(addDay('', '2026-12-26', 12), '2026-12-27', 45),
    'a second look the same day replaces the first',
  );
  check(
    /\| 2026-12-28 \| 0 \| 3 \|/.test(addDay(notes, '2026-12-28', 3)),
    'a total that starts again is not a negative day',
  );
  let long = '';
  for (let k = 0; k < 900; k++)
    long = addDay(long, new Date(Date.UTC(2027, 0, 1 + k)).toISOString().slice(0, 10), k * 1000);
  check(
    long.length < 60000 && long.split('\n| 20').length === 731,
    'two years of days are kept, well inside what a release can hold',
  );
});

await check.section('The privacy page says what the laws ask of it', () => {
  const text = stripTags(counted.privacy);
  // GDPR article 13, Quebec's P-39.1 (3.1, 8, 8.2), PIPEDA principles 1, 2, 4.8 and 10, and both PIPAs
  for (const [what, re] of [
    ['who is responsible, and where they are', /the maker of Coastwise: Ashutosh Agarwal, in New Brunswick, Canada/],
    ['the person in charge of protecting information', /person in charge of protecting it/],
    ['how to reach them, and how soon they answer', /use the private form on GitHub[\s\S]*within 30 days, free/],
    ['what is kept, why and for how long', /WhatWhyHow long[\s\S]*30 days/],
    ['the reasons in law', /legitimate interest[\s\S]*rely on your consent/],
    ['who receives it, and that it leaves Canada', /GitHub, Inc\.[\s\S]*outside Canada, Quebec and the European Union/],
    ['what protects it there', /Data Privacy Framework[\s\S]*standard contractual clauses/],
    ['no automatic decisions', /no automatic decisions/],
    ['access, a copy, correction, deletion and objection', /tell you what we hold[\s\S]*correct or delete it, to stop/],
    ['withdrawing consent', /untick Count my visits/],
    ['children', /under 16/],
  ])
    check(re.test(text), `it gives ${what}`);
  for (const where of ['priv.gc.ca', 'cai.gouv.qc.ca', 'oipc.ab.ca', 'oipc.bc.ca', 'edpb.europa.eu', 'ico.org.uk'])
    check(counted.privacy.includes(where), `and a regulator to complain to: ${where}`);
  check(
    contacted.includes('mailto:privacy@example.org'),
    'an address in the settings takes the place of the GitHub form',
  );
  check(!/private form on GitHub/.test(contacted), 'and the form is no longer named');
});

await check.section('Markdown the site cannot show stops the build', () => {
  for (const bad of ['> a quote', '```\ncode\n```', 'two lines\nin one paragraph']) {
    let e = null;
    try {
      toHtml(bad);
    } catch (x) {
      e = x;
    }
    check(e, JSON.stringify(bad));
  }
  check(
    toHtml('A <script>alert(1)</script> & "b"') ===
      '<p>A &lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;b&quot;</p>',
    'and markup in the text is shown, not run',
  );
});

await check.section('The check that watches the live site', async () => {
  const dir = path.join(root, 'dist', 'site');
  let broken = () => null;
  const server = createServer((req, res) => {
    const name = new URL(req.url, 'http://x').pathname.slice(1) || 'index.html',
      b = broken(name),
      at = path.join(dir, name);
    if (b) return void res.writeHead(b.status || 200).end(b.body || '');
    if (!existsSync(at)) return void res.writeHead(404).end();
    res.writeHead(200).end(readFileSync(at));
  });
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  const home = `http://127.0.0.1:${server.address().port}/`,
    ask = o => checkSite(home, { tries: 2, wait: 10, ...o });
  check(!(await ask()).problems.length, 'finds nothing wrong with a good site');
  const says = async (what, fn, o) => {
    broken = fn;
    const { problems } = await ask(o);
    check(problems.length === 1, `${what}: ${problems.join('; ') || 'nothing said'}`);
    broken = () => null;
  };
  await says('a missing script', n => n === 'sim.js' && { status: 404 });
  await says('a script that was changed', n => n === 'ui.js' && { body: 'alert(1)' });
  await says('a server error', n => n === 'guide.html' && { status: 503 });
  await says('a missing page answered with a page', n => n === 'no-such-page' && { body: 'hello' });
  await says('the wrong version', () => null, { stamp: 'x' });
  let once = true;
  broken = n => n === 'sim.js' && once && ((once = false), { status: 502 });
  check(!(await ask()).problems.length, 'one bad answer that comes right on the next try is not an outage');
  server.close();
  const gone = await ask();
  check(
    gone.problems.some(p => /did not answer/.test(p)),
    'a site that is down: ' + gone.problems[0],
  );
});
build({}); // leave behind the site as it is really published
