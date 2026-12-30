// Writes down how many times the game page has been opened. The page loads a picture attached to the "visit-counter"
// release (see site.mjs), GitHub counts its downloads, and this keeps a line a day in that release's notes. Run once a
// day by .github/workflows/visits.yml; the first run makes the release.
//   GH_REPO=owner/name node scripts/visits.mjs       needs GitHub's gh command, signed in
import { execFileSync } from 'node:child_process';

const TAG = 'visit-counter',
  DAYS = 730;
const INTRO = `How many times the game page has been opened by players who chose to be counted. This is not a version of the game.

It counts page loads, not people, and nobody who did not say yes. A reload counts again. GitHub's total runs about ten minutes behind. The dates are in UTC. Do not delete this release or its file, or the count starts again.`;

// the notes with one more day in them, newest first; the same day again replaces its line
export function addDay(notes, date, total) {
  const days = [...notes.matchAll(/^\| (\d{4}-\d\d-\d\d) \| \d+ \| (\d+) \|$/gm)]
    .map(m => ({ date: m[1], total: +m[2] }))
    .filter(d => d.date !== date);
  days.unshift({ date, total });
  const lines = days
    .slice(0, DAYS + 1)
    .map((d, k) => `| ${d.date} | ${Math.max(0, d.total - (days[k + 1]?.total ?? 0))} | ${d.total} |`)
    .slice(0, DAYS);
  return `${INTRO}\n\n| Day | Opened | Total |\n| --- | --- | --- |\n${lines.join('\n')}\n`;
}

if (process.argv[1]?.endsWith('visits.mjs')) {
  const gh = (args, input) => execFileSync('gh', args, { encoding: 'utf8', input, stdio: ['pipe', 'pipe', 'inherit'] });
  const releases = JSON.parse(gh(['release', 'list', '--limit', '100', '--json', 'tagName']));
  if (!releases.some(r => r.tagName === TAG))
    gh([
      'release',
      'create',
      TAG,
      'site/visit.gif',
      '--title',
      'Visits',
      '--notes',
      '',
      '--prerelease',
      '--latest=false',
    ]);
  const { body, assets } = JSON.parse(gh(['release', 'view', TAG, '--json', 'body,assets']));
  const picture = assets.find(a => a.name === 'visit.gif');
  if (!picture) throw new Error('The visit-counter release has lost its visit.gif: upload site/visit.gif to it again');
  const notes = addDay(body || '', new Date().toISOString().slice(0, 10), picture.downloadCount);
  gh(['release', 'edit', TAG, '--notes-file', '-'], notes);
  console.log(notes.split('\n').slice(4, 14).join('\n'));
}
