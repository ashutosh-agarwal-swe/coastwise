# What changed

Every older save opens in every version below.

## 1.3.5 (2027-01-01)

Save format 14, as before.

- Updated the terms page wording.

## 1.3.4 (2027-01-01)

Found by playing 48 companies for up to thirty years each on all seven coasts. Save format 14, as before.

- **Silt no longer stops the game.** When a dredged channel silted up so far that not even a river boat could pass, working out the warning stopped the game with an error, in every version since 1.0.0. The warning now comes, with what it costs to dredge the channel again.
- **Ships the sea bed cuts off come back.** Silt or drifting sand could rise under a ship, or shut it in a pocket of water, and it stayed there for years although its route was open. A tug now brings it back to open water, and the news says so. On a route that is itself closed a ship still waits.
- **A building that is gone leaves the books.** What a demolished or lost terminal, shipyard or sea defence still stood at stayed among the company's assets, and the bank went on lending against it. It is now written off, on a line of its own in Finance.
- New tests for these, and for the sand groins and breakwaters gather, which nothing had tested.

## 1.3.3 (2026-12-31)

Save format 14, as before.

- **With a screen reader, every step of the map cursor is heard.** About one step in eight went from one tile to another that read the same, and a line that does not change is not read out. With the keyboard cursor the status line now ends with the place, and says when it is the edge of the map.
- **The top bar holds in wider system fonts.** Company value, the fleet and the milestone give way sooner on tablets and small laptops, and at 768 pixels the figures have a line of their own; at 901 a big company's figures used to run off the bar.
- **Showing a save code asks less of the browser.** In some system fonts a very long one, far longer than a real company's, took gigabytes of memory and could close the tab.
- The browser tests play on the same coast every time, so a run on the same code gives the same answer (`MAP_SEED=123` tries another), and the wide-letter checks name their font, so machines that have it agree.

## 1.3.2 (2026-12-31)

Small phones with wide letters. Save format 14, as before.

- **On a 320-pixel phone** the Fleet, Finance, ship and factory tables no longer run off the side of their panel. How full each ship is now stands under its name there.
- **The top bar's figures keep apart.** A seven-figure balance used to print over the month's result on a small phone; where an amount does not fit it is now short, as in $1.23M.
- **Windows 601 to 760 pixels wide,** such as a tablet with two apps side by side, keep every figure in the top bar whole, and a route or coast guard order being drawn no longer covers the ship cards.
- The browser test now goes through every panel with wide letters and a big company's long figures at seven of its twelve sizes.

## 1.3.1 (2026-12-31)

Fixes from player testing. Save format 14, as before.

- **Requests to carry 60% of a producer's output can be met.** Rival ships took half of what waited on your quay at every call, so more ships hardly helped. Where your ships load a cargo, rivals now get about three tenths of it at most. The producer's panel used to count everything that reached a quay as carried; it now shows what your ships took, what rivals took, and what to do about it, and the request shows how this month is going.
- **Pirates are back.** Since 1.2.0 the board asked for less, towns were let down less often, and pirates came years late or never. Now a town none of your ships serve may take to piracy by itself from the third year.
- **The board asks only for what can be done.** About one request in thirty named a place cut off by land or shallow water.
- **A delivery counts for every buyer in reach of the terminal,** not only the first.
- **Phones held sideways** have one line across the top instead of three, and drawing a route or giving coast guard orders leaves the map in view. On a small phone, more than twice as much map shows while building.
- **iPhones no longer zoom in** when a list or a number box is tapped.
- **Upright phones:** the ship cards are no longer covered by the route being drawn, the panel buttons come before the map overlay, and ship names, tick boxes and sliders are big enough for a finger.
- The news says so when the sea takes a groin or seawall with the shore it stood on.

## 1.3.0 (2026-12-30)

From the first round of player testing. Save format 14, as before: companies open in 1.2.0 and 1.3.0 alike.

- **Change a route while it sails.** Routes › Change stops puts its stops in another order, adds one or takes one off, and shows the new round trip and profit first. Stops keep their orders, and ships sail on to where they were bound.
- **Move ships to another route** for the same kind of ship, at no cost: several from the Routes panel, or one from its own panel. A new route can also open with a ship you already have. If the new route cannot sell what is aboard, the game says so before it is lost. Undo takes any of this back.
- **Space always pauses.** A button kept the keyboard after you clicked it, so the next Space pressed that button again.
- **The speed buttons stay put,** at the left end of the top bar. They used to slide by up to 138 pixels as the date and tide changed. The bar also keeps its height.
- **The first card teaches every key and mouse button,** and ticks each one as you try it. H, or Controls on the First steps card, brings the list back.
- **Sound settings,** from the speaker beside the speed buttons: a switch and a level each for the sea, wind and rain, birds, and buttons and news. M turns all sound off and on.
- On tablets the top bar shows the whole date and tide, and leaves company value to the Finance panel.
- A panel opens at its top, not as far down as the last one was scrolled.
- A ship that runs aground at a stop its route has since lost floats off where it is.

## 1.2.0 (2026-12-26)

Save format 14. Companies saved earlier open in it; an earlier version cannot open a company saved by this one.

### The game

- **The route planner tells the truth.** It counts only what your other routes leave behind, and takes off demurrage. A second route from a town you already served used to be promised far more than it earned.
- **Add ship says what the ship would earn**, or lose, before you buy it.
- **Dredging advice.** When a ship has no channel, the planner finds the cheapest one, marks it on the map and digs it for you. Undo puts it back.
- **Ships load what pays best first**, by rate and distance. They used to load in a fixed order.
- **Escorts.** A coast guard ship can sail with the ships of a cargo route, as well as guard ports or patrol.
- **Fairer pirates.** A ransom is about a fifth of the ship's value instead of a third, a ship bought back is left alone for a year, and one nobody pays for is let go after a year. A held ship costs only its crew.
- **Fewer, larger requests.** Two at a time for a small company, up to four for a large one, with half as long again to do them. A town forgets one miss for every three years without another.
- **Slow and fast are both worth choosing.** Slow pays with too many ships or dear fuel, fast with too few. Slow used to lose money nearly everywhere.
- **More passengers.** Towns send 39% more, so ferries keep paying after the first few years. The fast catamaran charges a premium and costs less.
- **New cargo terminals have room for 1,000** of each cargo instead of 3,000, so demurrage no longer starts at its worst. Terminals you already have keep their room.
- **The bank lends a large company more:** two fifths of its ships, buildings and land in the books, once that passes $300,000.
- **Smaller milestone grants** from 25,000 to 600,000 units delivered, so trade earns more of the money.
- **A losing year** is judged on net income, after interest, depreciation and tax.
- **The sea wears faster beside your piers and quays**, so sea defences matter more.
- "A ultra container ship" is now "an ultra container ship".
- **The crash screen always opens** when the graphics fail. In a paused game it did not, so the map froze and no save code was offered.
- **The clock keeps time on slow computers**, down to four frames a second. It used to fall behind below ten.

### Privacy

- **Visits are counted only if you say yes.** It was on for everyone. The start screen asks once, with the box empty, and Company › Your data changes it at any time.
- **You see a problem report before GitHub does,** and can change it. The game used to say nothing was sent until you posted, but GitHub received the text as soon as its form opened.
- **Download all my data**, in Company, gives you everything the game keeps in one file.
- **Errors are kept for 30 days**, not for ever.
- **A new privacy page**: who is responsible, why and on what grounds, what goes to the United States, your rights, and the regulators for Canada, Quebec, Alberta, British Columbia, the EU and the UK.

## 1.1.0 (2026-12-26)

Save format 13. Companies saved earlier open in it; an earlier version cannot open a company saved by this one.

- **Charters.** Hire a spare ship out for 6, 12 or 24 months at a rate fixed on signing. It leaves the map, you pay its crew and the charterer pays the rest. The market rises and falls; **Fleet** shows where it stands. A ship needs a year in service first, and charterers take one in three of yours at most.
- **Onboard spending.** Passengers on cruise ships and night ferries spend money on board after the first day or two, so long trips earn more.
- **Demurrage.** From the third year, cargo your ships could carry that has waited more than 30 days costs 40 cents a unit a month. Older companies meet it over a year after loading.
- **Room on the quay.** Each cargo terminal can take in up to 250, 500, 1,000 or 3,000 of each cargo, set from its panel, for one terminal or all of them.
- The route planner says how much of a cargo one ship would leave behind.
- **Real accounts in Finance.** An income statement, a cash flow statement, a balance sheet and five ratios, for last month, this year or last year. Ships and terminals depreciate, and a sale books its gain or loss.
- **Income tax.** From the third year, 15% of a year's income after interest and depreciation, paid the next March. Losses are set against later years. Older companies meet it over a year after loading.
- **Last month**, at the top of the screen, shows net income, after depreciation and tax. It used to leave both out.
- **A dividend** the shareholders take is never more than the profits the company has kept.
- Finance shows each of these on its own line, and the guide explains them.

## 1.0.0 (2026-12-25)

Save format 12. Companies saved earlier open in it; an earlier version cannot open a company saved by this one.

### The game

- **A company that stops trying now ends.** A town with three requests missed keeps its people off your ships and pays half for cargo until you meet one of its requests. From year 4, shareholders count years without growth: they take a share of the cash from the fourth in a row and vote you out after the eighth. Rivals go first for routes you have put nothing into for three years, or for one while the shareholders are restless.
- **Fares change how much comes to the quay**, with or without a rival there. No level is best everywhere now; High used to beat Standard on every map tried. A change starts with the next month.
- **A dock fee is for life.** Each rival service pays the fee it started under for as long as it runs.
- **Fuel has a price** that moves from month to month, and each route's ships can be driven slow, normal or fast.
- **The river ferry carries 45**, up from 35, and earns more than it costs to run at every distance.
- **Undo**, in the top bar or with Ctrl+Z, for building, digging, buying, selling and closing routes, for ten game days.
- **Five companies in one browser** instead of two: the one you play and four more under Company › Your companies.
- **Selling a ship asks first**, coast guard ships too.
- **Growing a town** pays its $35,000 only when asked before year 3. After that it earns the town's goodwill and no cash.
- **Debt free** counts only the months in which the bank charges interest.
- **Older companies** meet ship ageing and fuel prices over two years after loading, not on the first day.
- Costs in Finance show their dollar sign.

### The page and its site

- **A loading screen**, and a clear message with a Reload button when part of the game does not arrive.
- **The Harbour board keeps the last 30 news messages**, which used to vanish after six seconds.
- **After a crash, the buttons that save your company again work.** Clicks went through them to the map.
- **Report a problem**, in Company and on the crash screen, opens a filled-in form on GitHub. A report can now be made even of a damaged company.
- **Delete all Coastwise data**, in Company.
- **Easier without a mouse or without sight**: controls say what is on or open, notifications that lead somewhere are buttons, the tile under the keyboard cursor is read out, Esc closes a panel, single-key shortcuts can be switched off, and small or faint text is fixed.
- **A damaged save code says it is damaged**, whichever way it is broken.
- **Real shipping terms**: speeds in knots, container ships in TEU, empty cargo ships "in ballast", and a list of terms in the guide.
- **A visit counter** that runs on GitHub alone (`docs/OPERATIONS.md`).
- **A guide, privacy, terms and "page not found" page**, a picture for shared links, icons and a description for search engines.

### Safety and correctness

- **A save changed by hand is marked** and keeps no best score. It is a deterrent only.
- **Unknown values inside a save are left behind** at every level. Up to 20,000 of them used to be carried along.
- **The published page has no test handle** for the console to reach the company through.
- **Memory on the graphics card.** Each company opened left about 11 MB of ground behind. The buffers are now made once.
- A fare or dock fee level called `length` was accepted.
- The first January after loading a company no longer takes twice as long as the others.

### The code

- Laid out with Prettier, which `npm run check` and `npm run release` now enforce.
- What only tests use from `sim.js` is kept apart in `forTests`; dead code, unused styles and unused fields are gone.
- `npm run package` writes the zip itself, so it works on Windows.
- New tests for dragging to dredge, undo, companies side by side, and every rule above. The test that waited a fixed second and a half for a dialog now waits for the dialog.
- Contact details and requests to send reports are removed.

## 0.5.0 (2026-12-24)

### The game

- **Ships age.** From its tenth year in service a ship's running cost rises 4% a year, to 60% more at most. **Renew** in Routes trades a route's old ships in for new ones. News each January says how many are old.
- **Passengers and fish do not wait for ever.** 1.5% of the passengers and 2% of the fish left on a quay go each day. Three thousand people used to wait at a pier for years.
- **Cash below zero is charged interest**, at the loan's rate. An overdraft used to be free, and so cheaper than a loan.
- **The bank counts the whole debt.** It forecloses after three months owing more than it would still lend, whether or not the loan was taken. A company that never borrowed used to be safe from it.
- **Rival services keep the dock fee they started under** for their first two years. A low fee on the day rivals chose and a high one after used to take up to two and a half times the best fixed fee.
- **Milestone grants are halved from 10,000 units on.** Over 25 years, a company of two ships left alone could earn more from them than from its trade.
- **The hovercraft is worth buying:** 70 seats, $50,000 and $1,200 a month (50, $60,000 and $1,500 before, which took over six years to pay back even when full).
- Board requests: a town is asked to grow by a tenth, not a quarter, and a carry request goes only to a producer whose cargo a ship could take to a buyer on your land.
- Scenarios: Oil boom gives 24 months and Market leader 48. A company begun with more keeps it.
- Challenges: Debt free needs twelve month ends in debt; Ten good years needs a delivery in each year.

### The interface

- Closing a route that has ships, and buying land, ask first.
- Orange buttons, brown headings and grey region names are darker, so they can be read by more people.
- A screen reader no longer hears the whole open panel at each refresh.
- Money is written $250,000 whatever the browser's language.
- On a phone held sideways the tools stay on one row that scrolls, and the tilt buttons no longer cover the header while the tool tray is open.
- Paused and left alone, the sea is drawn ten times a second instead of at full speed.
- The page has an icon and a description, and says so when JavaScript is off.

### Saves and safety

- A save may not list more of anything than the game could run, be padded with values it does not use, or be too large for a browser to keep.
- Built-in names such as `constructor` are not kinds of ship, cargo or industry, and the counters that number new things must be within range.
- Nothing left in the browser's session storage can start a different company in place of the saved one. A map seed there used to replace it with no copy kept.
- Adding a save to the test bundle applies the same limits.

### The project

- `npm run package` builds `dist/site`, the four files to upload, with a stamp on each script so a browser never mixes versions. `npm run release` runs every test first.
- **Tests, releases, staging, publishing, uptime alerts and a security scan run on GitHub** (`docs/OPERATIONS.md`). Notes for contributors, design decisions and repairs are folded into the README, `docs/DESIGN.md` and this file.
- ESLint 10.16.0. A January's coast is worked out only near the tiles that changed.

## 0.3.0 repairs (2026-12)

- A backup is stored only if the company and dialog are still the ones it was made for, and a restore writes both saves or neither, with a recovery journal.
- Terminal service areas are refreshed after monthly growth and new settlements.
- A borrowed and repaid loan, or hidden First steps, counts as having played when a new sea asks to replace a company.
- Locks, berths and queues in a save are checked against the map, and scenario results against completed months.
- Map choices for a new sea are kept only once the new company is confirmed.

## Earlier

0.3.0 added regions, new supply chains and ships, twelve more milestones and rising competition; 0.2.0 rapids and locks, route orders, pilots, rival terminals, First steps and scenarios. `docs/DESIGN.md` lists what each save format added.
