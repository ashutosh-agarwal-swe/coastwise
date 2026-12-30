// The website around the game: the head tags that only a published copy needs, and the pages beside it (guide, privacy,
// terms, 404), made from the project's own Markdown so nothing is written twice. Used by package.mjs and serve.mjs.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = f => readFileSync(path.join(root, f), 'utf8');
export const pkg = JSON.parse(read('package.json'));
export const HOME = pkg.homepage; // where the game is published, with its closing slash
const REPO = pkg.repository.url.replace(/^git\+|\.git$/g, '');
const config = JSON.parse(read('site/config.json'));
// The visit counter. For players who say yes, the page loads a one-pixel picture attached to the "visit-counter" release,
// and GitHub counts how many times it is downloaded (scripts/visits.mjs reads the total). "countVisits": false in
// site/config.json takes the question away.
const counting = (process.env.COUNT_VISITS ?? String(config.countVisits)) === 'true';
export const counter = counting && `${REPO}/releases/download/visit-counter/visit.gif`;
// GitHub sends the browser on to this address for the picture itself, so the page's policy has to allow both
export const COUNTER_FILES = 'https://release-assets.githubusercontent.com';
const BLURB =
  'Run a shipping line on a living 3D coast: build ports, buy ships, dredge channels and ride the tides. Free, with nothing to install and no account.';

const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export function stripTags(html) {
  let out = '';
  let inTag = false;
  for (let i = 0; i < html.length; i++) {
    const ch = html[i];
    if (ch === '<') inTag = true;
    else if (ch === '>') inTag = false;
    else if (!inTag) out += ch;
  }
  return out;
}
const slug = s =>
  stripTags(s)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .trim()
    .replace(/\s/g, '-');

// Where people write about their privacy: GitHub's private form. An address in site/config.json ("privacyContact") would
// take its place; there is none, by choice.
const CONTACT = process.env.PRIVACY_CONTACT ?? config.privacyContact ?? '';
if (CONTACT && !/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(CONTACT))
  throw new Error('privacyContact in site/config.json is not an email address: ' + CONTACT);
function privacy() {
  let text = read('docs/PRIVACY.md');
  const swap = (from, to) => {
    if (text.split(from).length !== 2) throw new Error('docs/PRIVACY.md does not have this once: ' + from);
    text = text.replace(from, () => to);
  };
  if (CONTACT) {
    swap(
      `use [the private form on GitHub](${REPO}/security/advisories/new). Only the maker can read what you write there, but it needs a GitHub account.`,
      `write to [${CONTACT}](mailto:${CONTACT}).`,
    );
  }
  if (!counter) {
    swap(' The only thing we count is visits, and only yours if you say yes.', '');
    swap(
      '| Whether we may count your visits, and the day you said so | To do as you chose | Until you delete it |\n',
      '',
    );
    text = text.replace(/## Counting visits\n[\s\S]*?\n(?=## )/, '## Counting visits\n\nWe do not count visits.\n\n');
    swap('- **Take back your consent:** untick Count my visits.\n', '');
    swap(' If you are under 16, leave **Count my visits** off, or ask a parent or guardian to decide.', '');
    swap('the host, counting and reports', 'the host and reports');
  }
  return text;
}
// width and height from a JPEG's own header, so a page keeps its shape while the pictures arrive
function jpegSize(file) {
  const b = readFileSync(path.join(root, file));
  for (let i = 2; i < b.length;) {
    const kind = b[i + 1],
      size = b.readUInt16BE(i + 2);
    if (kind >= 0xc0 && kind <= 0xc3) return { w: b.readUInt16BE(i + 7), h: b.readUInt16BE(i + 5) };
    i += 2 + size;
  }
  throw new Error('Not a JPEG the site builder can read: ' + file);
}

// The Markdown these documents use, and no more: headings, paragraphs, lists, tables, bold, code, links and pictures.
// Anything else stops the build, so a page never goes out half made.
function inline(text) {
  const code = [];
  return esc(text)
    .replace(/`([^`]+)`/g, (_, c) => `\ue000${code.push(c) - 1}\ue000`)
    .replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_, alt, src) => {
      const { w, h } = jpegSize(src);
      return `<img src="images/${path.basename(src)}" alt="${alt}" width="${w}" height="${h}" loading="lazy" decoding="async">`;
    })
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, label, to) => `<a href="${to}">${label}</a>`)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\\\*/g, '*')
    .replace(/\ue000(\d+)\ue000/g, (_, n) => `<code>${code[+n]}</code>`);
}
export function toHtml(markdown) {
  const out = [];
  for (const block of markdown.trim().split(/\n{2,}/)) {
    const lines = block.split('\n');
    const head = /^(#{1,4}) (.+)$/.exec(block);
    if (head) {
      const n = head[1].length,
        html = inline(head[2]);
      out.push(`<h${n} id="${slug(html)}">${html}</h${n}>`);
    } else if (lines.every(l => /^- /.test(l)))
      out.push(`<ul>${lines.map(l => `<li>${inline(l.slice(2))}</li>`).join('')}</ul>`);
    else if (lines.every(l => /^\d+\. /.test(l)))
      out.push(`<ol>${lines.map(l => `<li>${inline(l.replace(/^\d+\. /, ''))}</li>`).join('')}</ol>`);
    else if (lines.every(l => /^\|.*\|$/.test(l))) {
      const cells = l =>
        l
          .slice(1, -1)
          .split('|')
          .map(c => inline(c.trim()));
      const [top, , ...rows] = lines;
      out.push(
        `<div class="wide"><table><thead><tr>${cells(top)
          .map(c => `<th scope="col">${c}</th>`)
          .join('')}</tr></thead><tbody>${rows
          .map(
            r =>
              `<tr>${cells(r)
                .map(c => `<td>${c}</td>`)
                .join('')}</tr>`,
          )
          .join('')}</tbody></table></div>`,
      );
    } else if (lines.length === 1 && !/^[>#|]|^```/.test(block)) out.push(`<p>${inline(block)}</p>`);
    else throw new Error('The site builder cannot read this Markdown:\n' + block.slice(0, 200));
  }
  return out.join('\n');
}

const STYLE = `
:root{color-scheme:light}
*{box-sizing:border-box}
body{margin:0;background:#f3f6f4;color:#0f2a3d;font:17px/1.6 Barlow,system-ui,-apple-system,'Segoe UI',sans-serif}
a{color:#1c5d7a}
:focus-visible{outline:3px solid #c2410c;outline-offset:2px}
.skip{position:absolute;left:-999px}
.skip:focus{left:12px;top:12px;background:#fff;padding:8px 12px}
header,footer{background:#0f2a3d;color:#f3f6f4}
header nav,footer nav{max-width:820px;margin:auto;padding:14px 20px;display:flex;flex-wrap:wrap;gap:6px 20px;align-items:center}
header a,footer a{color:#f3f6f4;padding:4px 0}
header .name{font-weight:700;font-size:20px;text-decoration:none;margin-right:auto}
main{max-width:820px;margin:auto;padding:28px 20px 56px}
h1{font-size:38px;line-height:1.15;margin:.3em 0}
h2{font-size:27px;line-height:1.2;margin:1.8em 0 .4em}
h3{font-size:20px;margin:1.6em 0 .3em}
img{max-width:100%;height:auto;border-radius:8px}
.wide{overflow-x:auto}
table{border-collapse:collapse;font-size:15px}
th,td{text-align:left;vertical-align:top;padding:7px 14px 7px 0;border-bottom:1px solid #cfd9d6}
code{font-size:.9em}
.play{display:inline-block;background:#c2410c;color:#fff;font-weight:700;text-decoration:none;padding:11px 20px;border-radius:8px}
`;
const jsonLd = data => `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;
const sharing = (title, about, at) => `<link rel="canonical" href="${at}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Coastwise">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(about)}">
<meta property="og:url" content="${at}">
<meta property="og:image" content="${HOME}social.jpg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Ferries and cargo ships crossing a bay between two towns, seen from above">
<meta name="twitter:card" content="summary_large_image">`;
const icons = `<link rel="icon" href="icon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="apple-touch-icon.png">
<link rel="manifest" href="manifest.webmanifest">`;

function page({ file, title, about, body, base = '', extra = '', listed = true }) {
  const link = (to, label) => `<a href="${base}${to}"${to === file ? ' aria-current="page"' : ''}>${label}</a>`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="description" content="${esc(about)}">
<meta name="theme-color" content="#0f2a3d">
${listed ? '' : '<meta name="robots" content="noindex">\n'}<title>${esc(title)}</title>
${listed ? sharing(title, about, HOME + file) + '\n' : ''}${base ? icons.replaceAll('href="', `href="${base}`) : icons}
${extra}<style>${STYLE}</style>
</head>
<body>
<a class="skip" href="#text">Skip to the text</a>
<header><nav aria-label="Site"><a class="name" href="${base || './'}">Coastwise</a>${link('guide.html', 'Guide')}<a href="${base || './'}">Play</a></nav></header>
<main id="text">
${body}
</main>
<footer><nav aria-label="About">${link('privacy.html', 'Privacy')}${link('terms.html', 'Terms')}<a href="${REPO}">Source code</a><a href="${REPO}/issues">Report a problem</a></nav></footer>
</body>
</html>
`;
}

// the part of a document between two of its headings
function between(text, from, to) {
  const a = text.indexOf(from),
    b = text.indexOf(to, a);
  if (a < 0 || b < 0) throw new Error(`The README has no "${from.trim()}" before "${to.trim()}"`);
  return text.slice(a, b);
}

export function pages() {
  const readme = read('README.md');
  const text = between(readme, '## What is in the game\n', '## Development\n')
    .replaceAll('](docs/PRIVACY.md)', '](privacy.html)')
    .replaceAll('](docs/TERMS.md)', '](terms.html)')
    .replaceAll('](docs/DESIGN.md)', `](${REPO}/blob/main/docs/DESIGN.md)`)
    .trim();
  const questions = [...between(readme, '## Questions\n', '## Development\n').matchAll(/### (.+)\n\n(.+)\n/g)];
  if (!questions.length) throw new Error('The README has no questions to put in the guide');
  const plain = s => s.replace(/\*\*|`/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
  const about =
    'How to play Coastwise, the free 3D shipping game: first steps, ships and depths, tides, supply chains, money, rivals, pirates, sea defences and controls.';
  return {
    'guide.html': page({
      file: 'guide.html',
      title: 'How to play Coastwise: the guide',
      about,
      body: `<h1>How to play Coastwise</h1>\n<p>Coastwise is a free 3D shipping-company game that runs in your browser. You build ports, draw routes, buy ships and dredge channels on a coast with working tides, and grow the towns you serve.</p>\n<p><a class="play" href="./">Play now</a></p>\n${toHtml(text)}`,
      extra:
        jsonLd({
          '@context': 'https://schema.org',
          '@type': 'FAQPage',
          mainEntity: questions.map(([, q, a]) => ({
            '@type': 'Question',
            name: q,
            acceptedAnswer: { '@type': 'Answer', text: plain(a) },
          })),
        }) + '\n',
    }),
    'privacy.html': page({
      file: 'privacy.html',
      title: 'Privacy: Coastwise',
      about:
        'Coastwise has no accounts, cookies, advertising or tracking. What stays in your browser, who else sees what, your rights and how to use them.',
      body: toHtml(privacy()),
    }),
    'terms.html': page({
      file: 'terms.html',
      title: 'Terms: Coastwise',
      about: 'The terms for playing Coastwise, a free and open-source game.',
      body: toHtml(read('docs/TERMS.md')),
    }),
    // served for any address below the game's that does not exist, however deep, so its links are full ones
    '404.html': page({
      file: '404.html',
      title: 'Page not found: Coastwise',
      about: 'There is no page at this address. Coastwise is a free 3D shipping game in your browser.',
      base: HOME,
      listed: false,
      body: `<h1>No page here</h1>\n<p>There is nothing at this address. It may have moved, or the link may be mistyped.</p>\n<p><a class="play" href="${HOME}">Play Coastwise</a></p>\n<p>Your companies are safe: they are kept in this browser, under the game's own address.</p>`,
    }),
  };
}

// what the published game page has that a copy on disk does not: its address, sharing picture, icons, structured data
export const headTags = () => `${sharing('Coastwise: a free 3D shipping game in your browser', BLURB, HOME)}
${icons.split('\n').slice(1).join('\n')}
${jsonLd({
  '@context': 'https://schema.org',
  '@type': ['VideoGame', 'WebApplication'],
  name: 'Coastwise',
  url: HOME,
  description: BLURB,
  image: HOME + 'social.jpg',
  screenshot: HOME + 'images/harbour.jpg',
  applicationCategory: 'GameApplication',
  genre: ['Business simulation', 'Strategy'],
  gamePlatform: 'Web browser',
  operatingSystem: 'Any',
  browserRequirements: 'Requires JavaScript and WebGL2',
  playMode: 'https://schema.org/SinglePlayer',
  softwareVersion: pkg.version,
  inLanguage: 'en',
  isAccessibleForFree: true,
  license: REPO + '/blob/main/LICENSE',
  offers: { '@type': 'Offer', price: 0, priceCurrency: 'USD' },
  author: { '@type': 'Organization', name: pkg.author, url: REPO },
})}`;

export const sitemap = () => `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${['', 'guide.html', 'privacy.html', 'terms.html'].map(f => `  <url><loc>${HOME}${f}</loc></url>`).join('\n')}
</urlset>
`;
export const manifest = () =>
  JSON.stringify(
    {
      name: 'Coastwise',
      description: BLURB,
      start_url: './',
      scope: './',
      display: 'standalone',
      background_color: '#e6ecea',
      theme_color: '#1c5d7a',
      icons: [192, 512].map(n => ({ src: `icon-${n}.png`, sizes: `${n}x${n}`, type: 'image/png' })),
    },
    null,
    2,
  ) + '\n';
