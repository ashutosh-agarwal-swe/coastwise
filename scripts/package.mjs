// Builds dist/Coastwise-<version>.zip: the four game files, ready to unzip and play offline, with the README and
// every guide and image the documents link to, so no link in it is broken.
// The zip is written here, with Node's own compression, so it works the same on Windows, macOS and Linux.
// Also builds dist/site, the website: the game, its guide, privacy, terms and 404 pages (see site.mjs), and their
// pictures. There each script's address carries a stamp of its contents, so a browser that kept an old script never runs
// it with a new page. dist/staging is the same build for trying out: it says so in its title, asks search engines to
// stay away, and keeps its companies under other names, because it shares an address (and so its storage) with the game.
import { mkdirSync, rmSync, cpSync, readFileSync, writeFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { deflateRawSync } from 'node:zlib';
import { createRequire } from 'node:module';
import path from 'node:path';
import { root, pages, headTags, sitemap, manifest, counter, COUNTER_FILES } from './site.mjs';
const { crc32 } = createRequire(import.meta.url)('../sim.js').forTests; // the game's own, for its save codes
const { version } = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
const name = 'Coastwise',
  stage = path.join(root, 'dist', name);
rmSync(path.join(root, 'dist'), { recursive: true, force: true });
mkdirSync(stage, { recursive: true });
const files = [
  'index.html',
  'sim.js',
  'render.js',
  'ui.js',
  'README.md',
  'CHANGELOG.md',
  'LICENSE',
  'SECURITY.md',
  'docs/DESIGN.md',
  'docs/PLAYTESTING.md',
  'docs/OPERATIONS.md',
  'docs/PRIVACY.md',
  'docs/TERMS.md',
  'docs/images',
];
for (const f of files) {
  mkdirSync(path.dirname(path.join(stage, f)), { recursive: true });
  cpSync(path.join(root, f), path.join(stage, f), { recursive: true });
}
// every relative link in every packaged Markdown file must point at a file in the package
const walk = d =>
  readdirSync(d).flatMap(n => {
    const p = path.join(d, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
const broken = [];
for (const md of walk(stage).filter(f => f.endsWith('.md'))) {
  const text = readFileSync(md, 'utf8')
    .replace(/```[\s\S]*?```/g, '')
    .replace(/`[^`\n]*`/g, ''); // code is not a link
  for (const m of text.matchAll(/\]\(<?([^)\s#>]+)>?(?:#[^)]*)?\)|\bsrc="([^"#]+)"/g)) {
    let l;
    try {
      l = decodeURI(m[1] || m[2]);
    } catch {
      broken.push(path.relative(stage, md) + ' → ' + (m[1] || m[2]) + ' (malformed)');
      continue;
    }
    if (/^[a-z][a-z0-9+.-]*:/i.test(l) || l.startsWith('/')) continue; // web links and site paths
    // a link must land on a file inside the package: one that climbs out of it would be broken once unzipped elsewhere
    const target = path.resolve(path.dirname(md), l),
      inside = !path.relative(stage, target).startsWith('..') && !path.isAbsolute(path.relative(stage, target));
    if (!inside || !existsSync(target))
      broken.push(path.relative(stage, md) + ' → ' + l + (inside ? '' : ' (outside the package)'));
  }
}
if (broken.length) {
  console.error('Packaged documents link to files not in the package:\n  ' + [...new Set(broken)].join('\n  '));
  process.exit(1);
}
// one entry per file: a local header and the compressed bytes, then the directory that lists them all, then its end
function zipOf(files) {
  const parts = [],
    list = [];
  let at = 0;
  const now = new Date(),
    time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1),
    day = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  for (const [title, body] of files) {
    const n = Buffer.from(title, 'utf8'),
      packed = deflateRawSync(body, { level: 9 }),
      stored = packed.length >= body.length,
      data = stored ? body : packed;
    const same = Buffer.alloc(26); // the fields both headers share: version, flags (names are UTF-8), method, time, day, checksum, sizes, name length
    same.writeUInt16LE(20, 0);
    same.writeUInt16LE(0x0800, 2);
    same.writeUInt16LE(stored ? 0 : 8, 4);
    same.writeUInt16LE(time, 6);
    same.writeUInt16LE(day, 8);
    same.writeUInt32LE(crc32(body) >>> 0, 10);
    same.writeUInt32LE(data.length, 14);
    same.writeUInt32LE(body.length, 18);
    same.writeUInt16LE(n.length, 22);
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(at, 10);
    parts.push(Buffer.from('PK\x03\x04', 'latin1'), same, n, data);
    list.push(Buffer.from('PK\x01\x02\x14\x00', 'latin1'), same, tail, n);
    at += 4 + same.length + n.length + data.length;
  }
  const dir = Buffer.concat(list),
    end = Buffer.alloc(22);
  end.write('PK\x05\x06', 0, 'latin1');
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(dir.length, 12);
  end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, dir, end]);
}
const zip = `${name}-${version}.zip`;
writeFileSync(
  path.join(root, 'dist', zip),
  zipOf(
    walk(stage)
      .sort()
      .map(f => [path.relative(path.join(root, 'dist'), f).split(path.sep).join('/'), readFileSync(f)]),
  ),
);
rmSync(stage, { recursive: true });
console.log('dist/' + zip);

function buildSite(name, staging) {
  const site = path.join(root, 'dist', name),
    put = (file, body) => writeFileSync(path.join(site, file), body);
  mkdirSync(path.join(site, 'images'), { recursive: true });
  let page = readFileSync(path.join(root, 'index.html'), 'utf8');
  // every change to the page must find its place, once, or the build stops
  const swap = (from, to) => {
    if (page.split(from).length !== 2) throw new Error(`index.html does not have this once: ${from}`);
    page = page.replace(from, () => to);
  };
  for (const f of ['sim.js', 'render.js', 'ui.js']) {
    let body = readFileSync(path.join(root, f), 'utf8');
    if (staging) body = body.replace(/(['"`])(wakeline-|coastwise-companies)/g, '$1staging-$2');
    swap(
      `<script src="${f}"></script>`,
      `<script src="${f}?v=${createHash('sha256').update(body).digest('hex').slice(0, 12)}"></script>`,
    );
    put(f, body);
  }
  const mark = /<!-- site: [^>]+ -->/.exec(page)?.[0] || '<!-- site: -->';
  if (staging) {
    swap(mark, '<meta name="robots" content="noindex">');
    swap('<title>Coastwise:', '<title>Staging, Coastwise:');
  } else swap(mark, headTags());
  if (counter && !staging) {
    swap("img-src 'self' data: blob:", `img-src 'self' data: blob: ${counter} ${COUNTER_FILES}`);
    // the game loads the picture itself, and only for a player who has said yes
    swap('<meta name="theme-color"', `<meta name="visit-counter" content="${counter}">\n    <meta name="theme-color"`);
  }
  put('index.html', page);
  for (const [f, body] of Object.entries(pages())) put(f, body);
  for (const f of readdirSync(path.join(root, 'docs', 'images')))
    cpSync(path.join(root, 'docs', 'images', f), path.join(site, 'images', f));
  for (const f of ['icon.svg', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png', 'social.jpg'])
    cpSync(path.join(root, 'site', f), path.join(site, f));
  put('manifest.webmanifest', manifest());
  if (!staging) put('sitemap.xml', sitemap());
  // what is live, for the check that watches the site: a stamp of each file
  const files = walk(site).map(f => [
    path.relative(site, f).split(path.sep).join('/'),
    createHash('sha256').update(readFileSync(f)).digest('hex').slice(0, 12),
  ]);
  put('version.json', JSON.stringify({ version, files: Object.fromEntries(files.sort()) }, null, 1) + '\n');
  console.log(`dist/${name}: ${files.length + 1} files`);
}
buildSite('site', false);
buildSite('staging', true);
