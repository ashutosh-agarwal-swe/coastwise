# Coastwise

A low-poly 3D shipping-company game that runs in your browser. Towns and industries grow along a coast of open sea, rivers, lakes and deep water. You build passenger and cargo terminals, draw routes, buy ships and dredge channels so bigger ships can get through, while the tides rise and fall with the moon, silt fills your channels back in and, as the years go by, the sea wears the coast away. The game is four static files with custom WebGL2: no install, no build step, no libraries, and it plays offline.

![Ferries and feeder ships crossing a bay in autumn, their wakes trailing behind them, between two towns](docs/images/harbour.jpg)

**[Play in your browser](https://ashutoshagarwal.ca/coastwise/)** · [How to play](#how-to-play) · [Design notes](docs/DESIGN.md) · [What changed](CHANGELOG.md)

## Contents

- [Play](#play)
- [What is in the game](#what-is-in-the-game)
- [How to play](#how-to-play)
- [Controls](#controls)
- [Saving](#saving)
- [If something goes wrong](#if-something-goes-wrong)
- [The art](#the-art)
- [Shipping terms](#shipping-terms)
- [Questions](#questions)
- [Development](#development)
- [Status](#status)
- [How this was built](#how-this-was-built)
- [Licence](#licence)

## Play

**[Play Coastwise in your browser](https://ashutoshagarwal.ca/coastwise/)**. To play offline, download the zip from [the latest release](https://github.com/ashutosh-agarwal-swe/coastwise/releases/latest), unzip it and double-click `index.html`. A downloaded copy needs no internet and makes no request beyond its own four files. It uses the Barlow typeface if it is installed on your computer, and your system's own font otherwise.

You need a desktop browser with WebGL2: current Chrome, Edge or Firefox, or Safari 15 or later. Touch screens get basic gestures (one finger uses the tool, two fingers pan, pinch to zoom, twist to rotate). Building and demolishing by touch take two taps on the same spot, or a tap and **Confirm**: the first shows the cost. The interface is designed for a mouse and a screen at least 1,280 pixels wide, and is tested down to 320 × 568 and 568 × 320.

## What is in the game

![The home coast of each of the seven kinds of sea: a mixed coast, fjords, an archipelago, a river delta, a reef coast, atolls and northern ice in winter, and a sea stack off a headland](docs/images/coasts.jpg)

- **Seven kinds of coast.** The mixed coast; fjords, steep land cut by deep, narrow inlets; an archipelago of islands and shallow sounds; a river delta, where a great river splits into channels behind mud flats; a reef coast, with a broken barrier reef offshore that ships cross only at its passes; atolls, high volcanic islands ringed by coral with rings of reef and sandy islets round lagoons out at sea; and northern ice, where rivers, lakes and shallow water freeze from December to March and hold the ships in them until the thaw, unless an icebreaker keeps a lane open. Sea stacks, columns of rock left by the waves, stand off the rocky headlands.
- **Depth decides where each ship can go.** River ferries and barges need 0.6, coastal ships 2.0, and tankers, cruise ships and container ships 5.0, at their berths too. Charted depths are at low water, and high water comes every two game days, so ships wait at anchor to cross a shallow bar. Rapids block each map's rivers until you build a lock. Dredging deepens channels, and building up land turns water back into dry ground.
- **Tides that follow the moon.** At spring tides, around the 1st and 16th of each month, high water adds 0.8; at neap tides a week later only 0.52, so a bar that only spring tides cover can hold a ship for days. Up a long, narrow inlet the tide is magnified, as in the Bay of Fundy, up to 2.3 times the open coast's. The route planner counts the wait.
- **A coast that changes.** Silt slowly fills dredged channels back in, fastest where the water is open to the waves and after storms; dredging them again costs half. From the eleventh year the sea wears the coast away: each January it marks stretches of exposed shore, headlands first, and takes them a year later, with anything built there (half its cost refunded). Seawalls, groins and breakwaters fight it, each with a cost to the shore around it. Both can be switched off for a new company.
- **Sixteen ships**, from a 45-seat river ferry to a 2,600-unit ultra container ship, including a hovercraft that crosses mud flats and ice at any tide and an ice-class barge for the ice coast.
- **Supply chains.** Mines, forests, farms, quarries, fisheries and oil rigs supply a steel mill, a factory, a refinery, a sawmill, a cement works and a cannery, and towns take passengers, goods, food, fuel, cement and lumber. Cargo pays by the tile and loses value when it arrives late.
- **Fuel and pace.** Fuel is 45% to 70% of what a ship costs to run, and its price wanders from month to month after the gentle start. Set each route's ships to a slow pace (10% slower, half the fuel), normal, or fast (12% faster, 60% more fuel). Slow pays when more ships call than the cargo needs, most of all while fuel is dear; fast pays when cargo is left waiting.
- **Charters, onboard spending and demurrage.** Hire a spare ship out for 6, 12 or 24 months at a rate that rises and falls. Passengers on cruise ships and night ferries spend money on board, more the longer the trip. Cargo left on your quay for more than a month costs you, so match your ships to what the quay takes in.
- **Real accounts.** An income statement, a cash flow statement and a balance sheet that always balances, with depreciation, income tax and the ratios a lender would look at.
- **Seasons.** Summer brings more passengers, autumn more food, and winter storms slow ships at sea.
- **Rival lines.** After two years, up to three rival lines look for services that should make money. As your company grows, bigger lines arrive, up to six. They use your terminals for a dock fee you set, or build their own beside producers you have not reached. They go first for routes you have put nothing into for three years.
- **Pirates and the coast guard.** Towns remember the Harbour board requests you miss. From the third year, a town with three misses turns to piracy and sends out boats that raid loaded ships and hold them for ransom. Even with the board happy, a town none of your ships serve may take to it by itself. Coast guard tenders, cutters and patrol boats guard your ports, patrol a stretch of water or escort the ships of a route, and sink the pirates they catch; meeting the town's requests wins it back.
- **Land to buy.** You start on a 100 × 100 home coast in the middle of a 220 × 220 world and buy the 24 regions around it, from $250,000 for the first. Ships sail anywhere; building needs land you own. The open sea map gives you the whole world from the start.
- **Goals.** 20 milestones by units delivered, from 500 to 2,500,000; 15 optional challenges (ten regular, and five hard ones for a very large company or many years of play); Harbour board requests from towns; and three scenarios with deadlines (Ferry company, Oil boom and Market leader). Sandbox mode gives unlimited money with every ship unlocked.

![One stretch of the mixed coast in spring, summer, autumn and winter](docs/images/seasons.jpg)

## How to play

### 1. Start a company

![The start screen, with a short guide to the game and the Set sail and Sandbox instead buttons](docs/images/start.jpg)

The start screen sums up the game. You begin in January 2026 with $250,000, and for the first two years starter ships cost 40% less, running costs are 30% lower, loans are interest-free and the bank won't foreclose. Click **Set sail** to start on the coast behind the dialog (a mixed coast the first time you play), or **Sandbox instead** for unlimited money and every ship unlocked.

To pick the kind of coast, a map seed, the open sea map or a scenario, or to switch off silt or coastal erosion, start a new company from **Company › New sea**. The game remembers your choices for next time.

### 2. Follow First steps

![First steps card in the top left saying to build a passenger terminal in Brindle Point, and an orange Build here marker on the shore](docs/images/first-steps.jpg)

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

![The Routes panel listing each route with its ships, last month's profit, this year's pace, what one more ship would add or lose, and buttons to add a ship, sell one, set orders, change its stops, move its ships, renew old ships or close it](docs/images/routes.jpg)

Click **Routes** in the dock and pick a ship. The list shows the profit to expect on the route you are drawing, counting only what your other routes leave behind. If a ship has no channel to follow, it shows the cheapest one to dredge, marks it on the map and offers to dig it. Click the terminals in order on the map, then click **Open route + buy ship** (or press Enter).

The **Routes** panel at the top lists every route with its ships, last month's result and this year's pace. Under **Add ship** it says what one more ship would earn or lose, so buy one when that is worth its price, and **Sell one** when ships sail empty. **Orders** sets, for each stop, whether to wait for a full load and which cargo to load and unload there. For the whole route, it sets the pace its ships are driven at, whether to keep to an even timetable and whether to pay pilots: without them, each call has a 3% chance of running aground.

![A route's stops being changed in the Routes panel: the stops in order with arrows to move them and a cross to take one off, a list to add one, and the round trip and monthly profit against what they are now](docs/images/change-route.jpg)

**Change a route while it sails.** **Change stops** puts a route's stops in another order, adds one (pick it from the list or click it on the map) or takes one off, and shows the new round trip and profit before you agree. Each stop keeps its orders. **Move ships** sends ships to another route for the same kind of ship, at no cost; to move one in particular, click it and choose its route. A new route can take a ship you already have instead of buying one: choose it under **Ship** before you open the route. Cargo the new route cannot sell is lost, and the game asks first. **Undo** takes any of it back.

### 5. Carry cargo along the supply chains

![The Supply chains panel and overlay: lines from each producer to the industries and towns that buy from it, bright where one of your routes carries the cargo](docs/images/chains.jpg)

Cargo works the same way as passengers. Ore and timber go to the factory, stone to the cement works, fish to the cannery and oil to the refinery, and towns take what those make. Longer and faster trips pay more. Fish loses 2% of its value a day after 6 days on board, but always pays at least a quarter of its price.

The **Chains** panel and the **Supply chains** overlay show every link from producer to buyer. A link is bright where one of your routes carries that cargo and faint where none does yet.

### 6. Watch the money

![The Finance panel, showing the income statement for 2043: revenue by cargo, costs with depreciation, income from operations, income tax and net income](docs/images/finance.jpg)

**Finance** shows cash over time and the company's statements. You can borrow up to $300,000 from the bank, or two fifths of what your ships, buildings and land stand at in the books once that is more. After two years, rival lines arrive, and they pay the dock fee you set here to use your terminals: each service keeps the fee it started under for as long as it runs. **Your fares** set what you earn and how much comes to your quays. High fares (+20% pay, 22% fewer passengers, 15% less cargo) suit ships that sail full, low fares (−15% pay, 25% more passengers, 10% more cargo) ships that sail half empty. A change starts with the next month. Cash below zero is charged the same interest as the loan. If you spend three months in the red by more than the bank would still lend you, it takes the fleet.

**Read the statements.** They are laid out as a real company's are, for last month, this year so far or last year:

- **Income** runs from revenue, less costs and depreciation, to income from operations, then interest, grants and income tax to **net income**, the figure at the top of the screen. A company can have net income and no cash, or the reverse: buying a ship takes cash today, and reaches the income statement a little each month as it wears.
- **Where the cash went** splits the change in cash between running the company, investing in it and financing it.
- **What it owns and owes** lists cash, ships, terminals and land, then the loan and tax owed, then what belongs to the shareholders. The two sides are always equal.
- **How the year measures up** gives the profit margin, asset turnover, return on assets, debt to total assets and times interest earned. If your return on assets is below the 6% the bank charges, borrowing costs you more than it brings.

**Set money aside for income tax.** From the third year, 15% of a year's income after interest and depreciation is owed at the end of December and paid at the end of March. A loss is set against later years.

**Hire out a ship you can spare.** Open a ship that has sailed for you for a year and pick a charter of 6, 12 or 24 months. It leaves the map, you go on paying its crew, and the charterer pays the rest and a fixed monthly hire. A ship on a good route earns more than a charter pays, so this is for the slack months: when a route has more ships than cargo, or when **Fleet** says charterers pay well over the usual rate. They take one ship in three at most, and offer less for each one already out. Calling a ship back early costs two months' hire.

**Clear your quays.** From the third year, cargo that has waited more than 30 days on average costs you demurrage, 40 cents a unit a month. A full quay of one cargo is $400 a month in a new terminal, and $1,200 in one with the most room. Click the terminal to see what it is charged, then add a ship, tell the stop not to load that cargo (**Routes › Orders**), or give it room for less: 250, 500, 1,000 or 3,000 of each cargo. A new terminal starts with room for 1,000. Passengers and fish are never charged for, nor is cargo your ships have nowhere to take.

### How a game ends

The **Endings** section at the top of **Goals** shows your score and how close each ending is.

- **A shipping empire (a win).** Reach the Shipping empire milestone, 600,000 units delivered, with no loan. A closing screen shows your score, and you can sail on for the three later milestones or retire.
- **Retire.** From January 2050 (year 25), or once you have built a shipping empire, you can retire from Goals. That ends the company and keeps its score in the best scores for this browser. The score is a point per $1,000 of company value (cash counts in full), a point per $2,000 of what your ships cost new (each ship once it has sailed a year), a point per 100 units delivered, 250 for each challenge and 1,000 for each hard one, and for the shipping empire 2,000 plus 100 for each year under 25 it took. Holding cash and building a fleet both score. Ships cost more to run from their tenth year; **Renew** in Routes trades a route's old ships in.
- **Foreclosure.** Three months in a row in the red by more than the bank would still lend you (its limit less your loan), after the two-year gentle start.
- **A hostile takeover.** From 2030 (year 5), if rival lines carry 75% or more of the trade for 24 months running, a rival worth more than your company buys you out: the one named in the first warning, if it still can. You are warned at 12 and 18 months, and one month above 25% starts the count again. If no rival is worth more than you, the takeover waits until one is. Once a game, from the first warning, you can buy back your shares from Goals for a fifth of the company's value (at least $50,000) in cash, which ends the takeover and starts the count again.
- **A shareholder revolt.** Five losing years in a row, counted from 2029 (year 4), and the shareholders vote you out. A year counts only if it lost money, after interest, depreciation and tax, and left the company worth less than a year before, so a year of heavy investment that builds value does not. You are warned after the third and fourth, and a year in profit, or one that leaves the company worth more, starts the count again.

- **No growth.** Shareholders also want a company that grows, from 2029 (year 4), until you build a shipping empire. A year is flat when it carries no more than 3% over the best of the nine years before it and puts less than 3% of the company's value into ships, ports and land. Money put in does not count while a third of the towns you serve have turned their backs on you. After two flat years in a row they warn you; from the fourth they take a fifth of your cash above $100,000 each year; after eight they vote you out.

The sandbox has no endings. Scenarios have their own goal and deadline, and can still be lost to the bank, a takeover or a revolt, but have no shipping empire or retiring.

### 7. Keep the towns happy

![The Harbour board: four open requests with rewards and deadlines, and the towns losing patience, some of them with pirate boats out](docs/images/board.jpg)

The **Harbour board** lists your First steps (until they are all done), the last 30 news messages and the towns' requests, such as growing a town to a given size or carrying a cargo for a month, each with a deadline and most with a cash reward. Two stand at a time, three once you have 12 ships and four from 30. Growing a town pays $35,000 when it is asked in the first two years; from year 3 it earns only the town's goodwill. Only your own ships count: a rival's service, or cargo left waiting on your quay, does not earn a reward. Milestones, challenges and the time you took to reach each milestone are under **Goals**, and the top bar always shows passengers carried and cargo delivered. Missed requests count against a town. From the third year, a town with three misses turns to piracy and sends out boats to raid loaded cargo ships. It turns its back on you too: its people stay off your ships and it pays half for what you land there. An open request of its own is another chance, and meeting one wins it back. It also forgets one miss for every three years without another. When no town has been at piracy for a year, one that no ship of yours serves, near your cargo routes, may take to it by itself, with a single boat; carry its people or meet its request and it gives up.

The board only asks for what a ship you can buy could do. For a request to carry a producer's output, the board and the producer's own panel show how much your ships took last month, how much rival ships took, and what to do about it. Where your ships load a cargo, rivals get no more than about three tenths of it between them, or three fifths where a route has had nothing new for years.

A ship they take can be bought back for about a fifth of what it is worth, and is then left alone for a year. One nobody pays for is let go after a year.

Build a coast guard (**Coast guard** in the dock) to protect your ships. Post it between up to three ports, have it patrol a stretch of water, or pick a cargo route for it to escort:

| Ship | Cost | Upkeep | Unlocks at | Stops pirates |
| --- | --- | --- | --- | --- |
| Tender | $15,000 | $350 a month | Start | Half the time |
| Cutter | $40,000 | $900 a month | 5,000 units | Four times in five |
| Patrol boat | $120,000 | $3,200 a month | 25,000 units | Always |

On the ice coast, an icebreaker ($60,000) keeps a lane open through the winter ice. Meeting a town's requests brings its count back down, and at zero its pirates give up.

### 8. Defend the coast

![The Coastal change overlay: red tiles of shore the sea will take next January, around a headland with a town on it](docs/images/erosion.jpg)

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

The first card of **First steps** lists these and ticks each one as you try it. **H** brings the list back at any time.

| Mouse | Action |
| --- | --- |
| Left click | Use the selected tool. With Inspect, open what you click: a ship, a terminal, a town, an industry or the sea |
| Left drag | With Dredge or Build up land in hand, mark the area |
| Right drag | Turn and tilt the view |
| Middle drag | Move the map |
| Mouse wheel | Zoom |

| Key | Action |
| --- | --- |
| Space | Pause or resume, whatever you clicked last |
| 1 / 2 / 3 | Speed 1×, 2×, 4× |
| W A S D, or the arrow keys | Move the map |
| Q / E | Turn the view |
| R / F | Tilt the view |
| Enter | Open the route you are drawing |
| B | Demolish tool |
| Esc | Put the tool away; again to close the open panel |
| Ctrl+Z, or Undo in the top bar | Take back the last building, digging, buying, selling, moving or closing, for ten days after it |
| M | Turn all sound off and on |
| H or ? | List the controls |
| F3 | Performance overlay |
| Tab to the map, then the arrow keys and Enter | A tile cursor in place of the mouse: the arrows move it (the map follows), Enter uses the current tool there; for dredging and building up land, press Enter at each corner of the area |

| Touch | Action |
| --- | --- |
| Tap | Use the selected tool. Building and demolishing show the cost first; tap again to confirm |
| Two fingers | Drag to move the map, pinch to zoom, twist to turn |
| Drag | With Dredge or Build up land in hand, mark the area |
| ▲ ▼ at the right edge | Tilt the view |

If you move round the page with Tab, Space presses the button you have reached, as in any other page. The letter and number keys can be switched off under **Company › Controls**, for anyone whose keyboard or voice software sends them by accident.

### Sound

The speaker beside the speed buttons opens the sound settings: one volume and one mute for everything, and a switch and a level each for the sea, wind and rain, birds, and buttons and news. The game has no music.

## Saving

The game saves in the browser every game month, a moment after each change you make (a build, a loan, an order), and when you switch away from or close the page, so pausing and closing the tab loses nothing. The Company panel shows when it last saved. If the browser's storage is full or blocked, a notice says so and stays on screen until a save works again, with buttons to download a save file or try again. Browser storage can also be cleared, so keep a copy: **Company › Download save file** writes your company to a small text file, and **Company › Load save file** brings it back on any computer. A save code (**Company › Make save code**) does the same through the clipboard.

Saves carry a format version. Every older format loads and is upgraded. A save from a newer version of the game is refused with a message rather than half-loaded. A damaged save is refused with the reason, and the company you have open stays as it was: a save may not hold more towns, ships or anything else than the game could run, fields the game does not know are left out, the values the game works on are checked for their kind and range, and for the agreements listed in [the design notes](docs/DESIGN.md) (ids, things on the map, ships listed at terminals and locks, land owned and bought, cargo kinds, and endings, wins and scenario results against the date and the play behind them), a save is played for a full month (300 ticks, or until it ends) on a copy before it replaces anything, save codes and files over 16 MB (or that would unpack past 32 MB) are refused at once, and an autosave is read back before it replaces the last good one.

**Undo** puts the company back as it was just before your last building, digging, purchase, sale or closed route, so the days since then go too. It reaches back up to ten actions and ten game days.

This browser keeps up to five companies: the one you play and four more, listed under **Company › Your companies**. Starting a new company, or loading a save, asks first, then puts the one you were playing there. **Play** swaps a company back in, and **Delete** removes one. With four already there, the oldest is deleted to make room, and the question says which. If storage cannot keep a checked copy, the game offers a download and a separate choice to go on without one.

The game pauses while it checks both companies in a swap. Only the tab that owns the save slot can swap; if another tab takes over, use the notice to download your company or take the slot back. A swap needs temporary space for the original records. If an interrupted swap cannot finish recovery, keep browser storage intact, download the recovery records and retry after freeing space. After a crash, saving stays off until you choose to save, or start or load another company.

Under **Company › Your data**, **Download all my data** gives you everything the game keeps in one file, and **Delete all Coastwise data** removes it. Whether your visits are counted is your choice there too, and is off to begin with. [Privacy](docs/PRIVACY.md) says what is kept, what is sent and to whom.

A save ends with a seal. One changed by hand still opens, but the company is marked and its score stays out of the best scores. That is a deterrent, not proof: the game runs entirely on the player's computer, so only a server could tell for certain.

## If something goes wrong

If errors repeat, the game pauses behind a crash screen that offers your company as a save code or a file (checked first that the game can open it again; if the company on screen is damaged, it offers your last good copy instead and says so), a **Copy error report** button, and **Report on GitHub**, which shows you a report of the error to read and change. **Company › Report a problem** does the same at any time. GitHub receives the report when you open its form, before you post it, and nothing before that. Press F3 at any time for frame rate, timings, your GPU and a **Copy report** button.

## The art

![Every model in the game: sixteen ships, the coast guard and a pirate boat, twelve industries, terminals and a shipyard, a village, a town and a city, trees through the seasons, a lock and rapids, sea stacks, a seawall, a groin and a breakwater](docs/images/art.jpg)

Everything on the map is built in code from five simple shapes (boxes, pyramids, roof prisms, cylinders and low-poly spheres) and coloured per instance, so the whole game ships with no image or model files. The ground and water are coloured per pixel from the land's height, slope and depth, including tides that stand higher up the inlets, beaches, snow, winter ice and reefs. See `render.js`.

## Shipping terms

The game uses real shipping words where it can. This is what each one means at sea, and what it does here.

| Term | At sea | In the game |
| --- | --- | --- |
| Ballast | Water taken on to steady an empty ship | A cargo ship "in ballast" is sailing empty: look for a load for the way back |
| Berth | A ship's place at the quay | A terminal starts with one. When ships queue, add another |
| Breakbulk | Cargo loaded piece by piece, such as timber and steel | Feeder ships and barges carry it from the first day |
| Bunkers | A ship's fuel | 45% to 70% of what a ship costs to run, at a price that moves each month |
| Charter | Hiring a ship, here with its crew and for a set time | Hire a spare ship out from its panel for 6, 12 or 24 months |
| Chokepoint | A narrow way that ships cannot avoid | Rapids, locks and the passes through a reef. A lock takes one ship at a time |
| Demurrage | A charge for cargo that stays too long | From the third year, 40 cents a unit a month once cargo has waited over 30 days |
| Draft | How deep a ship sits in the water | Small craft need 0.6, coastal ships 2.0 and big ships 5.0 |
| Knot | One nautical mile an hour | A ship's speed: from 9 for an ice-class barge to 32 for a catamaran |
| Laytime | The time allowed for loading | Set it per stop under Orders: wait for a full load, up to so many days |
| Neaps and springs | The month's smallest and biggest tides | Springs come around the 1st and 16th, and can float a ship over a bar that stops it at neaps |
| Onboard spend | What passengers buy during the trip | Extra income from cruise ships and night ferries, after the first day or two |
| Pax | Passengers | Carried between towns, most of all in summer |
| Pilotage | Taking on a local pilot to enter port | A fee at each call. Without it, each call has a 3% chance of running aground |
| Port dues | What a port charges a ship | Your dock fee, which rival lines pay to use your terminals |
| Reefer | A refrigerated ship or container | A fast ship for fish and food, before they lose value |
| TEU | One 20-foot container | How container ships are measured: 900 or 2,600 |
| Tender | A small boat that serves other ships | The first coast guard ship you can buy |

## Questions

### Is Coastwise free?

Yes. There is nothing to buy, no advertising and no account.

### Does Coastwise track me?

No. There are no cookies, and nothing about you is collected. If you say yes to it, your visits are added to a total; it is off until you do.

### Do I need to install anything?

No. It runs in a desktop browser with WebGL2: Chrome, Edge, Firefox or Safari 15 and later. You can also download it and play offline.

### Can I play it on a phone or tablet?

Yes, with touch controls. It is designed for a mouse and a screen at least 1,280 pixels wide, so a computer is better for a big company.

### Where are my companies saved?

In your browser, on your computer, and nowhere else. Browsers can lose their storage, so keep a copy with **Company › Download save file**. That file also moves a company to another computer.

### Is it multiplayer?

No. You play alone, against up to six rival shipping lines run by the game.

### How long is a game?

As long as you like. You can retire with a score from year 25, or sail on. Building a shipping empire (600,000 units delivered with no loan) is the win.

### Which ship should I buy first?

A river ferry or a coastal ferry between two towns on the same water. The First steps card names the towns and the ship.

### What is demurrage, and how do I stop paying it?

A charge for cargo that waits more than 30 days at your terminal. Add a ship to the route, tell the stop not to load that cargo, or click the terminal and give it room for less.

### Why is my net income lower than the cash I made?

Depreciation. A ship loses 85% of its price over 20 years, a little each month, and that is a cost even though no cash leaves. Income tax is counted as it builds up, too, and paid the next March.

### Should I charter a ship out or sell it?

Charter it out if you will need it again within two years. Sell it if you will not: a ship loses value every year, and buying one only to hire it out does not earn back its price.

### Why is my ship waiting at anchor?

The water ahead is too shallow at this state of the tide. Dredge the channel, or use a ship that needs less depth.

## Development

You need a supported Node release, as listed under `engines` in [package.json](package.json). There is no build step: edit the files and reload the page.

```sh
npm install                 # Playwright, ESLint and Prettier, for tests and formatting only
npm run serve               # the game and its pages at http://localhost:8080, this machine only; HOST=0.0.0.0 to reach it from a phone
npm test                    # unit tests, the website, world generation, 10-year balance runs, 220-ship scale test, saves
npx playwright install chromium
npm run test:browser        # drives the real page in headless Chromium: play, saves, touch, devices, access, slow networks
npm run test:smoke          # the built site starts and plays, in under a minute
npm run lint                # must pass with no errors and no warnings (it also catches syntax errors)
npm run format              # lays the code out with Prettier
npm run check               # formatting, lint and the Node tests: run it before every change goes out
npm run package             # dist/site, dist/staging, and dist/Coastwise-<version>.zip for offline play
npm run release             # formatting, lint, every test, then package: nothing is built unless all of it passes
```

The only dependencies are ESLint, Playwright and Prettier, for development; the game ships none. To bring them up to date, run `npm install --save-exact --save-dev eslint@latest playwright@latest prettier@latest`, then `npm audit`, then `npm run check`.

### Making a change

Keep `sim.js` free of the DOM, so it keeps running in Node. Balance numbers live in the constants at its top. Add a test for new behaviour, in the Node suite for its topic, or for input and screens in one of the `test/browser-*.mjs` suites as its own `section`. Style is plain ES2022 in classic scripts with no libraries, laid out by Prettier (`npm run format`). What only tests need from `sim.js` goes in its `forTests` list, not beside what the page uses. Before a release, `node test/play.mjs all` runs eight long play sessions with an audit after every month.

### Publishing

Merging to `main` puts the change on [staging](https://ashutoshagarwal.ca/coastwise/staging/), and tagging a release makes it live, each only after every test has passed. [docs/OPERATIONS.md](docs/OPERATIONS.md) has the whole process: setup, releases, rolling back, uptime alerts, counting visits and backups.

`npm run package` builds the same site by hand, in `dist/site`. It runs on any host that serves files. Each script's address there carries a stamp made from its contents, so a browser never pairs a new page with an old script it kept; upload the scripts first and `index.html` last. If you control the server, also send `Content-Security-Policy: frame-ancestors 'none'`, `X-Content-Type-Options: nosniff` and `Referrer-Policy: no-referrer` (GitHub Pages does not let a site set its own headers).

Saves belong to the address the game is served from. If it moves to another domain, players' companies do not follow: tell them first to use **Company › Download save file**.

Browser tests write screenshots to `test-output/`. Set `BROWSER=firefox` or `BROWSER=webkit` to try other engines, `CHROME_PATH` to use an installed Chrome, and `PLAYWRIGHT_MODULE` to point at a Playwright that is not in `node_modules`. The scripted play sessions in `test/play.mjs` grow companies for years through the real interface and check the state after every month: `node test/play.mjs` lists them, and `node test/play.mjs all` runs each one.

| File | What it holds |
| --- | --- |
| `index.html` | Page layout and styles |
| `sim.js` | The whole simulation, with no DOM: world generation, the water graph, A\* with a path cache, production, ships, rivals, the economy and saves. Runs headless in Node |
| `render.js` | The WebGL2 renderer: rounded terrain coloured per pixel, water that rises and falls with the tide, instanced ships, trees and buildings |
| `ui.js` | Tools, the route editor, panels, camera, input, saving, the crash screen and the performance overlay |
| `test/` | Unit tests (`unit.js`), the website (`site.mjs`), twelve suites and a balance bot for the simulation, seven browser suites, the smoke test and the upgrade drill (`upgrade.mjs`); `fixtures.json.gz`, at least one save from every past save format; `play.mjs`, the scripted play sessions |
| `site/`, `scripts/site.mjs` | Icons, the picture for shared links, and the builder of the guide, privacy, terms and 404 pages |
| `.github/` | The tests, publishing, releases, uptime alerts and security scan that run on GitHub |
| `docs/DESIGN.md` | Systems, numbers, architecture and design decisions |
| `docs/PLAYTESTING.md` | What to look for when playing a new build |
| `docs/OPERATIONS.md` | Publishing, rolling back, alerts and backups |
| `docs/PRIVACY.md`, `docs/TERMS.md` | The site's policies, which become its pages |

### Changing the save format

1. Before changing anything, make a save with the current version (**Company › Download save file**) and add it to the fixtures with `node test/lib/check.cjs add <save file>`. It reads the downloaded save code or a plain JSON save, within the game's size limits, and adds it only if the game can open it.
2. Bump `SAVE_VERSION` in `sim.js` and add the upgrade step to `deserialize`.
3. If the change adds something every save must have, add it to `checkSave` (or `precheckSave`, for the structure), which refuses a damaged save before it replaces anything.
4. Add any new field of the company to `SAVED` in `sim.js` (or `NOT_SAVED`, if it is worked out again on loading): a save is read by that list, and a test fails if a field is on neither.
5. `npm test` must still load every fixture.

### Releasing

1. Update `version` in `package.json` and `VERSION` in `ui.js` (a test checks they match), and add the changes to `CHANGELOG.md`.
2. Merge it, and play it on staging.
3. Tag that commit with the version from step 1, then push the tag. It goes live once its tests pass: see [docs/OPERATIONS.md](docs/OPERATIONS.md).

## Status

Every system has scripted tests in Node and headless Chromium. Known limits: it has been tested in Chromium and at the sizes of real phones and tablets, but not yet proven in Firefox, in Safari or on a real phone, and its pacing is tuned against scripted companies, so it may feel faster or slower in your hands. [docs/PLAYTESTING.md](docs/PLAYTESTING.md) lists the questions a person playing should answer.

## How this was built

I designed, tested and shipped this project. Much of the code was written with AI tools under my direction and review.

## Licence

[MIT](LICENSE).
