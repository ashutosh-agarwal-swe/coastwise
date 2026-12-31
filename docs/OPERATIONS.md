# Running the site

How Coastwise is tested, published, watched, rolled back and restored. The game is a set of files on GitHub Pages: there is no server, database, account system or paid service behind it.

## One-time setup on GitHub

1. **Settings › Pages › Source:** choose **GitHub Actions** (it was "Deploy from a branch"). Until then the publishing step fails and the old site stays up.
2. **Settings › Rules › Rulesets:** protect `main`. Require a pull request, and require the check "Format, lint, unit and simulation tests" and the seven that start with "Browser,".
3. **Settings › Environments › github-pages:** let only `main` deploy.
4. **Settings › Advanced Security:** turn on private vulnerability reporting, Dependabot alerts, secret scanning and push protection.
5. **Watch › Custom › Issues** on the project's page, so an outage reaches your inbox.

## How a change goes out

| Step | What you do | What happens |
| --- | --- | --- |
| 1 | Open a pull request | Every test runs, with a security scan |
| 2 | Merge it | The tests run again, and `main` goes to [staging](https://ashutoshagarwal.ca/coastwise/staging/). The live game does not change |
| 3 | Play staging | It keeps its companies apart from the live game's, so nothing you do there touches yours |
| 4 | Tag the commit with the version in `package.json` (`git tag v1.0.1 && git push origin v1.0.1`) | The tests run, a release is made with the offline zip, and that release goes live |

Before anything is published, a company saved on the live version is opened in the new one, restored from a file, and taken back to the live version (`test/upgrade.mjs`). Afterwards every live file is compared with what was built, and the smoke test plays the live game.

The first merge has no release to publish, so `main` itself goes live. Tag it at once.

Keep the repository public and its name in small letters, `coastwise`. On a free account a private one cannot publish a site and gets test machines half the size, and the name is part of the game's address, where capitals count.

## Rolling back

1. On **Releases**, open the last good release, choose **Edit**, tick **Set as the latest release** and save.
2. On **Actions › Site**, choose **Run workflow**. That release is live again once its tests pass, and stays live until a newer release is made or marked.

Companies survive this. If the save format changed in between, the older game says it cannot open a newer save, leaves it where it is, and the next fixed version opens it. So when a release changes the save format, prefer fixing forward: players cannot reach a newer company until then.

## Uptime and alerts

The **Uptime** workflow checks the live site twice an hour: every file answers, is the one that was published, and arrives within five seconds, and a missing page answers 404. When something is wrong it opens an issue called "The live site has a problem", which GitHub emails to you, and closes it when the site recovers.

Two limits: GitHub can start a scheduled check late, sometimes by hours, and switches scheduled checks off after 60 days without a commit. The Actions page then has a button to turn them on again.

`node scripts/check-site.mjs` runs the same check from your computer.

## Errors and speed

There is no error-collecting service: the game reports nothing by itself. Instead:

- the last 20 errors are kept in the player's own browser for 30 days. **Company › Report a problem**, or the crash screen, shows the player a report with the newest of them, and GitHub receives it when the player opens its form;
- F3 shows frame rate and timings, and **Copy a report** includes them;
- each run of the Site and Uptime workflows lists how long the live files took;
- `test/site.mjs` fails if the game grows past 260 KB to download, or any picture past 320 KB.

## Counting visits

GitHub shows nobody the visits to a Pages site, so the game counts them with what GitHub does count: downloads. For a player who has ticked **Count my visits**, on the start screen or under Company, the page loads a one-pixel picture attached to a release called "Visits", and each load adds one to its download count. Nobody is counted without that yes: loading it sends an internet address to a server, which the GDPR, the ePrivacy rules and Quebec's law want asked about first.

- **Where to look:** Releases › Visits. The **Visits** workflow adds a line there each day: the date, times opened that day, and the total. Anyone can see it.
- **Setting up:** nothing. The workflow makes the release when it first reaches `main`.
- **What it means:** times the page was opened by players who said yes, not people. Most will not say yes, so read it as a trend and never as an audience. A reload counts again. Staging, the tests, the guide and offline copies do not count.
- **Do not delete** that release or its file, or the count starts again.
- **Turning it off:** set `"countVisits": false` in `site/config.json` and release. The question goes, and the privacy page changes by itself.

If the daily lines stop after 60 days without a commit, GitHub still keeps the total, and the next line catches up.

## Privacy

- **How people reach the maker.** The privacy page names the maker and gives GitHub's private form, not an address. The form opens only while **Settings › Advanced Security › Private vulnerability reporting** is on, so keep it on. To give an address instead one day, put it in `"privacyContact"` in `site/config.json`.
- **Requests and incidents:** answer a request within 30 days. The steps, and the register of incidents, are in the owner's private privacy record, kept outside this repository.
- **Before a change that stores or sends something new:** it needs a reason, a line on the [privacy page](PRIVACY.md) with a new date, and, unless the player asked for it, a yes first.

## Backups

| What | Where it lives | How to get it back |
| --- | --- | --- |
| The code and its history | GitHub, and every clone | `git clone`; keep one clone off GitHub |
| Each release | GitHub Releases, as a zip | Unzip it: `index.html` plays offline |
| Players' companies | Only in their own browsers | Their downloaded save files. Nobody else has a copy |

`node test/upgrade.mjs <old build> <new build>` is the restore drill: it clears the browser's storage and brings a company back from its save file.

## Domain, certificate and email

- `ashutoshagarwal.ca` points at GitHub Pages, which renews the certificate itself. The domain is set on the repository that holds the main site, not on this one.
- The domain sends no email, and its records say so: SPF `v=spf1 -all` and DMARC `p=reject`. Change them before ever sending mail from it.
- **robots.txt** only counts at the top of a domain, so it belongs to the main site's repository. It should hold `User-agent: *`, `Allow: /`, `Disallow: /coastwise/staging/` and `Sitemap: https://ashutoshagarwal.ca/coastwise/sitemap.xml`, a line each.

## Costs

Nothing. GitHub Pages, and Actions on its standard machines, are free for a public repository. Set **Settings › Billing › Budgets** on the account to $0 with alerts, so a paid product switched on by mistake is refused.
