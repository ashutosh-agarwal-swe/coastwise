> This game was built by AI. Its outputs were reviewed and tested by a human.

# Coastwise

[![CI](https://github.com/ashutosh-agarwal-swe/coastwise/actions/workflows/ci.yml/badge.svg)](https://github.com/ashutosh-agarwal-swe/coastwise/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

A low-poly 3D shipping-company game that runs in your browser. Towns and industries grow along a coast of open sea, rivers, lakes and deep water. You build passenger and cargo terminals, draw routes, buy ships and dredge channels so bigger ships can get through, while the tides rise and fall with the moon, silt fills your channels back in and, as the years go by, the sea wears the coast away. The game is four static files with hand-written WebGL2: no install, no build step, no libraries, and it plays offline.

![Ferries and feeder ships crossing a bay at high water, their wakes trailing behind them, with towns, farms and woods on the shore and an oil rig offshore](docs/images/harbour.jpg)

[Play in the browser](https://ashutosh-agarwal-swe.github.io/coastwise/) · [Download for offline play](https://github.com/ashutosh-agarwal-swe/coastwise/releases/latest) · [How to play](#how-to-play) · [Design notes](docs/DESIGN.md)

## Contents

- [Play](#play)
- [What is in the game](#what-is-in-the-game)
- [How to play](#how-to-play)
- [Controls](#controls)
- [Saving](#saving)
- [If something goes wrong](#if-something-goes-wrong)
- [The art](#the-art)
- [Development](#development)
- [Status](#status)
- [License](#license)

## Play

Open the link above to play online. To play offline, download the zip from the latest release, unzip it and double-click `index.html`. Nothing needs the internet: the game makes no request beyond its own four files. It uses the Barlow typeface if it is installed on your computer, and your system's own font otherwise.

You need a desktop browser with WebGL2: current Chrome, Edge or Firefox, or Safari 15 or later. Touch screens get basic gestures (one finger uses the tool, two fingers pan, pinch to zoom, twist to rotate). Building and demolishing by touch take two taps on the same spot, or a tap and **Confirm**: the first shows the cost. The interface is designed for a mouse and a screen at least 1,280 pixels wide, and is tested down to 320 × 568 and 568 × 320.

## What is in the game

![The home coast of each of the seven kinds of sea: a mixed coast, fjords, an archipelago, a river delta, a reef coast, atolls and northern ice in winter, and a sea stack off a headland](docs/images/coasts.jpg)

- **Seven kinds of coast.** The mixed coast; fjords, steep land cut by deep, narrow inlets; an archipelago of islands and shallow sounds; a river delta, where a great river splits into channels behind mud flats; a reef coast, with a broken barrier reef offshore that ships cross only at its passes; atolls, high volcanic islands ringed by coral with rings of reef and sandy islets round lagoons out at sea; and northern ice, where rivers, lakes and shallow water freeze from December to March and hold the ships in them until the thaw, unless an icebreaker keeps a lane open. Sea stacks, columns of rock left by the waves, stand off the rocky headlands.
- **Depth decides where each ship can go.** River ferries and barges need 0.6, coastal ships 2.0, and tankers, cruise ships and container ships 5.0, at their berths too. Charted depths are at low water, and high water comes every two game days, so ships wait at anchor to cross a shallow bar. Rapids block each map's rivers until you build a lock. Dredging deepens channels, and building up land turns water back into dry ground.
- **Tides that follow the moon.** At spring tides, around the 1st and 16th of each month, high water adds 0.8; at neap tides a week later only 0.52, so a bar that only spring tides cover can hold a ship for days. Up a long, narrow inlet the tide is magnified, as in the Bay of Fundy, up to 2.3 times the open coast's. The route planner counts the wait.
- **A coast that changes.** Silt slowly fills dredged channels back in, fastest where the water is open to the waves and after storms; dredging them again costs half. From the eleventh year the sea wears the coast away: each January it marks stretches of exposed shore, headlands first, and takes them a year later, with anything built there (half its cost refunded). Seawalls, groins and breakwaters fight it, each with a cost to the shore around it. Both can be switched off for a new company.
- **Sixteen ships**, from a 35-seat river ferry to a 2,600-unit ultra container ship, including a hovercraft that crosses mud flats and ice at any tide and an ice-class barge for the ice coast.
- **Supply chains.** Mines, forests, farms, quarries, fisheries and oil rigs supply a steel mill, a factory, a refinery, a sawmill, a cement works and a cannery, and towns take passengers, goods, food, fuel, cement and lumber. Cargo pays by the tile and loses value when it arrives late.
- **Seasons.** Summer brings more passengers, autumn more food, and winter storms slow ships at sea.
- **Rival lines.** After two years, up to three rival lines look for services that should make money. As your company grows, bigger lines arrive, up to six. They use your terminals for a dock fee you set, or build their own beside producers you have not reached.
- **Pirates and the coast guard.** Towns remember the Harbour board requests you miss. From the third year, a town with three misses turns to piracy and sends out boats that raid loaded ships and hold them for ransom. Coast guard tenders, cutters and patrol boats guard your ships and sink the pirates they catch; meeting the town's requests wins it back.
- **Land to buy.** You start on a 100 × 100 home coast in the middle of a 220 × 220 world and buy the 24 regions around it, from $250,000 for the first. Ships sail anywhere; building needs land you own. The open sea map gives you the whole world from the start.
- **Goals.** 20 milestones by units delivered, from 500 to 2,500,000; 15 optional challenges (ten regular, and five hard ones for a very large company or many years of play); Harbour board requests from towns; and three scenarios with deadlines (Ferry company, Oil boom and Market leader). Sandbox mode gives unlimited money with every ship unlocked.

![One stretch of the mixed coast in spring, summer, autumn and winter](docs/images/seasons.jpg)

## How to play

### 1. Start a company

![The start screen, with a short guide to the game and the Set sail and Sandbox instead buttons](docs/images/start.jpg)

The start screen sums up the game. You begin in January 2026 with $250,000, and for the first two years starter ships cost 40% less, running costs are 30% lower, loans are interest-free and the bank won't foreclose. Click **Set sail** to start on the coast behind the dialog (a mixed coast the first time you play), or **Sandbox instead** for unlimited money and every ship unlocked.

To pick the kind of coast, a map seed, the open sea map or a scenario, or to switch off silt or coastal erosion, start a new company from **Company › New sea**. The game remembers your choices for next time.

### 2. Follow First steps

![First steps card in the top left saying to build a passenger terminal in Gullhaven, and an orange Build here marker on the shore](docs/images/first-steps.jpg)

The First steps card in the top left walks you through 13 steps: a passenger route and a cargo route that both make money, then the tools the coast will ask of you later. Each step marks the place on the map with an orange **Build here** where there is one, names the ship to buy, and explains what the step is for. **Show me** opens the right tray in the dock. Each step pays back what the cheapest way to do it costs. The 13 steps are:

1. Build a passenger terminal in the first suggested town.
2. Build one in the second town on the same water.
3. Build a shipyard, where your new ships are launched.
4. Open a ferry route between the two terminals and buy a ship.
5. Deliver your first 200 passengers.
6. Build cargo terminals by a producer and the industry that buys from it.
7. Open a cargo route between them.
8. Dredge a channel: ships need water deep enough for them, and dredged water slowly silts back.
9. Build a lock on the marked rapids, which opens a river to the towns and industries upstream. Passed over when no rapids lie on your land.
10. Buy a coast guard tender and post it at your terminals, before any town turns to piracy.
11. Build a sea defence, before the sea starts wearing the coast away in the eleventh year. Passed over when erosion is off.
12. Reach 1,000 units delivered.
13. Reach 5,000 units, the Harbour line milestone.

When every step is done the card goes, and the list leaves the Harbour board and sits folded under **Goals**. You can hide the card and plan your own network at any time. Hover over the sea to see its depth, and remember that depths are given at low tide.

### 3. Build terminals and a shipyard

![The Build tray open in the dock, with cards for the passenger terminal, cargo terminal, shipyard and lock, each showing its cost and what it does](docs/images/build.jpg)

Click **Build** in the dock at the bottom of the screen and pick a card.

| Building | Cost | Upkeep | What it does |
| --- | --- | --- | --- |
| Passenger terminal | $15,000 | $250 a month | Reaches towns within 4 tiles (more for big towns) |
| Cargo terminal | $20,000 | $350 a month | Reaches industries within 5 tiles |
| Shipyard | $10,000 | $100 a month | New ships set out from here |
| Lock | $25,000 | $200 a month | Opens rapids to small craft and coastal ships |

Build on the shore. The white tile marks the berth, and its depth decides which ships can call there: 0.6 for small craft, 2.0 for coastal ships, 5.0 for big ships. Click a placed terminal to inspect it. When ships start to queue, add berths ($12,000 each). From 5,000 units delivered, a terminal can also be given a deep-water berth ($25,000), which its upkeep keeps dredged. **Dredge** deepens water ($2,500 a tile to 2.6, or $9,000 a tile to 5.6 from 25,000 units delivered), and **Build up land** turns water back into land. Silt fills dredged water back in over a few years; click a dredged tile to see how fast, and dredge it again at half price when your ships start waiting for the tide there.

### 4. Open a route

![The Routes panel listing three routes with their ships, last month's profit, this year's pace and buttons to add a ship, sell one, set orders or close the route](docs/images/routes.jpg)

Click **Routes** in the dock and pick a ship. The list shows the profit to expect on the route you are drawing. Click the terminals in order on the map, then click **Open route + buy ship** (or press Enter).

The **Routes** panel at the top lists every route with its ships, last month's result and this year's pace. Use **Add ship** when passengers or cargo pile up, and **Sell one** when ships sail empty. **Orders** sets, for each stop, whether to wait for a full load and which cargo to load and unload there. For the whole route, it sets whether to keep to an even timetable and whether to pay pilots: without them, each call has a 3% chance of running aground.

### 5. Carry cargo along the supply chains

![The Supply chains panel and overlay: lines from each producer to the industries and towns that buy from it, bright where one of your routes carries the cargo](docs/images/chains.jpg)

Cargo works the same way as passengers. Ore and timber go to the factory, stone to the cement works, fish to the cannery and oil to the refinery, and towns take what those make. Longer and faster trips pay more. Fish loses 2% of its value a day after 6 days on board, but always pays at least a quarter of its price.

The **Chains** panel and the **Supply chains** overlay show every link from producer to buyer. A link is bright where one of your routes carries that cargo and faint where none does yet.

### 6. Watch the money

![The Finance panel: cash over the last 30 months, the bank loan, and last month's income and costs line by line](docs/images/finance.jpg)

**Finance** shows cash over time and last month's income and costs, line by line. You can borrow up to $300,000 from the bank in steps of $25,000. After two years, rival lines arrive, and they pay the dock fee you set here to use your terminals. If you spend three months in the red with the loan maxed out, the bank takes the fleet.

### How a game ends

The **Endings** section at the top of **Goals** shows your score and how close each ending is.

- **A shipping empire (a win).** Reach the Shipping empire milestone, 600,000 units delivered, with no loan. A closing screen shows your score, and you can sail on for the three later milestones or retire.
- **Retire.** From January 2050 (year 25), or once you have built a shipping empire, you can retire from Goals. That ends the company and keeps its score in the best scores for this browser. The score is a point per $1,000 of company value (cash counts in full), a point per $2,000 of what your ships cost new (each ship once it has sailed a year), a point per 100 units delivered, 250 for each challenge and 1,000 for each hard one, and for the shipping empire 2,000 plus 100 for each year under 25 it took. Holding cash and building a fleet both score.
- **Foreclosure.** Three months in a row in the red with the loan maxed out, after the two-year gentle start.
- **A hostile takeover.** From 2030 (year 5), if rival lines carry 75% or more of the trade for 24 months running, a rival worth more than your company buys you out: the one named in the first warning, if it still can. You are warned at 12 and 18 months, and one month above 25% starts the count again. If no rival is worth more than you, the takeover waits until one is. Once a game, from the first warning, you can buy back your shares from Goals for a fifth of the company's value (at least $50,000) in cash, which ends the takeover and starts the count again.
- **A shareholder revolt.** Five losing years in a row, counted from 2029 (year 4), and the shareholders vote you out. A year counts only if it lost money and left the company worth less than a year before, so a year of heavy investment that builds value does not. You are warned after the third and fourth, and a year in profit, or one that leaves the company worth more, starts the count again.

The sandbox has no endings. Scenarios have their own goal and deadline, and can still be lost to the bank, a takeover or a revolt, but have no shipping empire or retiring.

### 7. Keep the towns happy

![The Harbour board: First steps all done, two open town requests with rewards and deadlines, and a town losing patience with two pirate boats out](docs/images/board.jpg)

The **Harbour board** lists your First steps (until they are all done) and the towns' requests, such as growing a town to a given size or carrying a cargo for a month, each with a reward and a deadline. Only your own ships count: a rival's service, or cargo left waiting on your quay, does not earn a reward. Milestones, challenges and the time you took to reach each milestone are under **Goals**, and the top bar always shows passengers carried and cargo delivered. Missed requests count against a town. From the third year, a town with three misses turns to piracy and sends out boats to raid loaded cargo ships.

Build a coast guard (**Coast guard** in the dock) to protect your ships:

| Ship | Cost | Upkeep | Unlocks at | Stops pirates |
| --- | --- | --- | --- | --- |
| Tender | $15,000 | $350 a month | Start | Half the time |
| Cutter | $40,000 | $900 a month | 5,000 units | Four times in five |
| Patrol boat | $120,000 | $3,200 a month | 25,000 units | Always |

On the ice coast, an icebreaker ($60,000) keeps a lane open through the winter ice. Meeting a town's requests brings its count back down, and at zero its pirates give up.

### 8. Defend the coast

![The Coastal change overlay: red tiles of shore the sea will take next January, green shore guarded by a seawall, amber dredged water silting up, purple water with magnified tides](docs/images/erosion.jpg)

From January of the eleventh year the sea wears the coast away. Each January it marks stretches of exposed shore, and a year later they are gone, with any terminal or shipyard on them (half of what you spent on it is refunded, and its routes skip it). Headlands facing the open sea wear fastest; high rock lasts longest. The **Coastal change** overlay shows the marked shore, and the Harbour board lists any of your buildings standing on it.

![A seawall along the water's edge, a timber groin running out across the beach, and a breakwater of piled rock with a small light, off a town](docs/images/defences.jpg)

**Sea defences** in the dock fight it, each with a cost to the shore around it:

| Defence | Cost | Upkeep | What it does |
| --- | --- | --- | --- |
| Seawall | $8,000 | $60 a month | Saves its own tile and the shore on each side of it. The beaches down-drift lose the sand it holds back and wear faster |
| Groin | $5,000 | $40 a month | Traps the sand drifting along the shore: the beach builds up-drift and wears less there, while the shore down-drift wears more |
| Breakwater | $30,000 | $150 a month | Built in the sea off the shore. Ships within five tiles sail through storms at full speed, the shore behind it wears far less, and sand gathers in its shelter until a bar may tie it to the shore |

A seawall built beside a marked stretch saves it at once.

### 9. Grow

![The Land panel: the 25 regions of the world in a grid, the home coast owned and the rest for sale, over a view of the whole world](docs/images/land.jpg)

Towns and industries you serve grow. Bigger ships unlock as your deliveries mount, from the Coastal tanker at 2,500 units to the Ultra container ship at 200,000. When your coast is full, buy the land around it in the **Land** panel: the first region costs $250,000, each of the next eight 40% more than the one before, and each after that 10% more. Your ships can already sail anywhere, but you need to own a region to build in it.

Some tips:

- While you draw a route, the ship list shows the profit to expect from each ship on it. Compare before you buy.
- Ships wait at anchor for the tide to cross shallow water, and water that only spring tides cover can hold them for days. A dredged channel saves that time on a busy route, until it silts up.
- The overlay menu at the top left shows depth classes, terminal catchments, who is served, route profit and the supply chains.
- Passengers peak in summer, at nearly half as many again as in spring, and fall by a quarter in winter, when storms also slow ships at sea. Keep some cash for the winter.

## Controls

| Input | Action |
| --- | --- |
| Left click | Use the selected tool; click a ship or terminal to inspect it |
| Left drag (Dredge tool) | Deepen a rectangle of water |
| Q / E | Rotate the camera |
| R / F | Tilt the camera |
| Middle drag, or W A S D / arrow keys | Pan |
| Mouse wheel | Zoom |
| Right drag | Rotate and tilt with the mouse |
| Space | Pause or resume |
| 1 / 2 / 3 | Speed 1×, 2×, 4× |
| B | Demolish tool |
| Enter | Finish a route |
| Esc | Back to the inspect tool |
| F3 | Performance overlay |
| Tab to the map, then the arrow keys and Enter | A tile cursor in place of the mouse: the arrows move it (the map follows), Enter uses the current tool there; for dredging and building up land, press Enter at each corner of the area |

## Saving

The game saves in the browser every game month, a moment after each change you make (a build, a loan, an order), and when you switch away from or close the page, so pausing and closing the tab loses nothing. The Company panel shows when it last saved. If the browser's storage is full or blocked, a notice says so and stays on screen until a save works again, with buttons to download a save file or try again. Browser storage can also be cleared, so keep a copy: **Company › Download save file** writes your company to a small text file, and **Company › Load save file** brings it back on any computer. A save code (**Company › Make save code**) does the same through the clipboard.

Saves carry a format version. Every older format loads and is upgraded. A save from a newer version of the game is refused with a message rather than half-loaded. A damaged save is refused with the reason, and the company you have open stays as it was: the values the game works on are checked for their kind and range, and for the agreements listed in [the design notes](docs/DESIGN.md) (ids, things on the map, ships listed at terminals and locks, land owned and bought, cargo kinds, and endings, wins and scenario results against the date and the play behind them), a save is played for a full month (300 ticks, or until it ends) on a copy before it replaces anything, save codes and files over 16 MB (or that would unpack past 32 MB) are refused at once, and an autosave is read back before it replaces the last good one.

Starting a new company or loading a save asks for confirmation when the active company has progress, including a repaid loan. Cancelling during backup preparation leaves the previous company and new-sea preferences alone. When storage is available but cannot keep a verified backup, the game offers a download and a separate choice to replace without a copy.

**Company › Restore previous company** swaps back the last company kept. The game pauses while it checks both saves. Only the tab that owns the save slot can restore. If another tab takes over, use the notice to download your company or explicitly reclaim the slot. A swap needs temporary space for the original records. If an interrupted restore cannot finish recovery, keep browser storage intact, download the recovery records and retry after freeing space. After a crash, saving stays off until you choose to save or start or load another company.

## If something goes wrong

If errors repeat, the game pauses behind a crash screen that offers your company as a save code or a file (checked first that the game can open it again; if the company on screen is damaged, it offers your last good copy instead and says so), and a **Copy error report** button. Press F3 at any time for frame rate, timings, your GPU and a **Copy report** button. Please attach either report to a [bug report](https://github.com/ashutosh-agarwal-swe/coastwise/issues/new/choose).

## The art

![Every model in the game: sixteen ships, the coast guard and a pirate boat, twelve industries, terminals and a shipyard, a village, a town and a city, trees through the seasons, a lock and rapids, sea stacks, a seawall, a groin and a breakwater](docs/images/art.jpg)

Everything on the map is built in code from five simple shapes (boxes, pyramids, roof prisms, cylinders and low-poly spheres) and coloured per instance, so the whole game ships with no image or model files. The ground and water are coloured per pixel from the land's height, slope and depth, including tides that stand higher up the inlets, beaches, snow, winter ice and reefs. See `render.js`.

## Development

You need Node 20.19 or later (Node 24 recommended; CI uses 24). There is no build step: edit the files and reload the page.

```sh
npm install                 # Playwright and ESLint, for tests only
npm run serve               # http://localhost:8080, this machine only; HOST=0.0.0.0 to reach it from a phone
npm test                    # world generation, regions, 10-year balance runs, 220-ship scale test, save compatibility
npx playwright install chromium
npm run test:browser        # drives the real page in headless Chromium
npm run lint                # must pass with no errors and no warnings: CI and releases stop on any finding (it also catches syntax errors)
npm run package             # dist/Coastwise-<version>.zip for offline play
```

CI and releases install only the exact versions in `package-lock.json`, which the repository includes; the only dependencies are ESLint and Playwright, for tests. The workflows pin each action to a commit, with its version in a comment, and Dependabot keeps them current. **Actions › Make the lockfile** rebuilds the lockfile from scratch if it is ever needed: a read-only job resolves it with no package scripts run and checks it installs, and a second job, the only one with write access, commits it. A push made by a workflow starts no other workflow, so run CI by hand after it.

Write access is given per job, never to a whole workflow: the Pages deploy job (to publish the site), the release job that publishes (to create the release), and the lockfile workflow's commit job. Every other job reads only.

### Publishing on GitHub for the first time

1. Push the repository to GitHub.
2. In **Settings › Pages**, set **Source** to **GitHub Actions**. Until then the deploy step fails: the workflow's own token cannot turn Pages on.
3. Run **Actions › CI › Run workflow** once (or push again). When it passes, the game is live at the address in `package.json`'s `homepage`.
4. Optional: in **Settings › Code security**, turn on private vulnerability reporting, which [SECURITY.md](SECURITY.md) points to.

Browser tests write screenshots to `test-output/`. Set `BROWSER=firefox` or `BROWSER=webkit` to try other engines, `CHROME_PATH` to use an installed Chrome, and `PLAYWRIGHT_MODULE` to point at a Playwright that is not in `node_modules`. The scripted play sessions in `test/play.mjs` grow companies for years through the real interface and check the state after every month: `node test/play.mjs` lists them, and `node test/play.mjs all` runs each one.

| File | What it holds |
| --- | --- |
| `index.html` | Page layout and styles |
| `sim.js` | The whole simulation, with no DOM: world generation, the water graph, A\* with a path cache, production, ships, rivals, the economy and saves. Runs headless in Node |
| `render.js` | The WebGL2 renderer: rounded terrain coloured per pixel, water that rises and falls with the tide, instanced ships, trees and buildings |
| `ui.js` | Tools, the route editor, panels, camera, input, saving, the crash screen and the performance overlay |
| `test/` | Six Node suites, a balance bot and five browser suites, grouped by topic; `fixtures.json.gz`, one save from every past save format; `play.mjs`, the scripted play sessions |
| `docs/DESIGN.md` | Systems, numbers and architecture |
| `docs/DECISIONS.md` | Design decisions and what is built |

### Changing the save format

1. Before changing anything, make a save with the current version (**Company › Download save file**) and add it to the fixtures with `node test/lib/check.cjs add <save file>`. It reads the downloaded save code or a plain JSON save.
2. Bump `SAVE_VERSION` in `sim.js` and add the upgrade step to `deserialize`.
3. If the change adds something every save must have, add it to `checkSave` (or `precheckSave`, for the structure), which refuses a damaged save before it replaces anything.
4. `npm test` must still load every fixture.

### Releasing

1. Update `version` in `package.json` and `VERSION` in `ui.js` (a test checks they match).
2. Commit, then tag: `git tag v0.3.0 && git push --tags`.
3. The Release workflow runs lint, the Node tests and the browser tests on the tagged commit. Only if all pass does a separate job, the only one allowed to write, check that the tag is a plain version matching `package.json`, build the zip and publish a GitHub release with notes generated from the merged pull requests. Every push to `main` that passes CI also redeploys GitHub Pages.

See [CONTRIBUTING.md](CONTRIBUTING.md) for how to propose changes and [PLAYTESTING.md](PLAYTESTING.md) for what to look for when playing a new build.

## Status

Version 0.3.0. Every system has scripted tests in Node and headless Chromium. Known limits: drag-dredging has no browser test yet, and the pacing of the first years is tuned against scripted companies, so it may feel faster or slower in your hands. Feedback from play is welcome through the [playtest form](https://github.com/ashutosh-agarwal-swe/coastwise/issues/new/choose).

## License

[MIT](LICENSE).
