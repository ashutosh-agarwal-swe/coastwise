# Coastwise design notes

In Coastwise you run a shipping line on a coast of open sea, rivers, lakes and deep water. Towns and industries are placed by the map and grow on their own; you own the terminals, ships and routes that connect them. Ships move on water by A\* in 8 directions without cutting corners, and each ship's draft limits where it can go. Income is pay per delivery: amount × rate × distance × a lateness factor. Unlocks come from units delivered and from Harbour board requests.

Every number below is the current value in `sim.js`. Time runs at 10 ticks a day and 30 days a month; the game starts in January 2026 with $250,000.

## World

Every game runs on a 220 × 220 world. With regions (the default) its middle 100 × 100 is the home coast, generated exactly as the standard map always was, and two rings 30 tiles wide around it are generated afterwards (see Regions below). The open sea generates all 220 × 220 at once, as the old large map did. On the open sea the first routes are priced only between each town and its five nearest, and each producer and its five nearest buyers, which keeps a new map to about a second; the 100 and 160 maps still price every pair.

On the home coast the lowest 60% of heights become sea, lakes drain through rivers, and channels join every navigable body to the main sea. It starts with 10 to 12 towns; one each of factory, steel mill, refinery, sawmill, cement works and cannery; 2 or 3 each of mines, farms and fisheries, 1 to 3 forests, 1 or 2 quarries and 3 offshore oil rigs. Producers are placed in turns, so a crowded map still gets some of each. The open sea has about 45 towns and 41 industries.

Every map makes four guarantees (`mapGuarantees` in `sim.js`):

These hold for the home coast (and for the open sea, which is generated the same way at its own size).

1. The first passenger route is the pair of towns 8 to 60 tiles apart, with the ferry (river or coastal), that has the highest estimated monthly profit. It must make at least $300 a month at full running costs after a shipyard's upkeep.
2. The first cargo route runs from a mine, forest or farm to a buyer, with a barge or a feeder ship, chosen and checked the same way. Its terminal sites are kept clear of the passenger sites.
3. A town has a cargo-terminal site whose quay touches the main deep-water body.
4. The refinery has a cargo-terminal site in reach whose quay touches it too, so the first tanker has somewhere to go.

When deep water lies out of reach, generation carves one natural deep channel along existing water to the nearest suitable quay site. When a route guarantee fails, the map is regenerated from a seed derived from yours, so a seed always gives the same map. In tests, 40 of 40 seeds meet all four guarantees and 12 needed a regenerated map.

The estimate (`estimateRoute`) takes the supply in reach of each stop, the ship's capacity, the time each leg takes (late cargo pays less), running costs, pilots, terminal upkeep and demurrage. It counts only what your other routes leave behind (`leftFor`): each route remembers what it took from every producer and town last month (`r.lastTook`), and one under two months old is counted for what its ships could take. A route's own estimate, asked for with `own`, does not count its own cargo against it. **Add ship** shows the difference between the estimate for one more ship and for the ships it has (`nextShip`). Maps are still drawn by the sums of the version that first drew them (`MAP`), so a seed gives the same sea in every version. Against full simulation it is usually within 20%. The route editor shows it while you pick stops. For more than one ship it gives each ship's round trip (`roundDays`, the same for one ship or five) and the time between evenly spaced sailings (`intervalDays`, the round trip divided by the fleet).

| Depth class | Minimum depth | Hulls |
| --- | --- | --- |
| Small craft | 0.6 | River ferry, barge, ice-class barge, hovercraft |
| Coastal | 2.0 | Coastal ferry, feeder ship, fast catamaran, coastal tanker, reefer, night ferry |
| Deep | 5.0 | Tanker, cruise ship, container ship, bulk carrier, ultra container ship |

The pusher convoy is a small craft too.

### Coasts

New sea offers seven kinds of coast (`COASTS` in `sim.js`), stored in the save as `coast`. Each changes the raw height field (`coastRaw`), the share of the map under water and how heights become land and sea (`coastShape`), then adds its own feature after the rivers are cut (`applyCoast`). The outer rings use the same three steps, so they match the home coast.

| Coast | Land and sea | Feature |
| --- | --- | --- |
| Mixed (`classic`) | The original map, term for term | None |
| Fjords | A sharper fall to the sea; water 2.6 deep or more right at the shore; land 1.25 times as steep | About 9 inlets per 100 × 100, each walking 18 to 40 tiles uphill from the shore, 6.5 deep at the mouth and 3 at the head |
| Archipelago | Extra fine-grained noise and a weaker slope, so the land breaks into islands; 64% sea; sounds 1.1 to 10 deep | None |
| River delta | Low, flat land (0.6 plus 0.42 times the height); 56% sea on a gentle shelf | On a whole map, a trunk three tiles wide and 2.5 deep from the west edge to a fork 20 tiles from the sea, then four channels 2.3 deep fanning out to it; mud flats 0.55 deep (small craft at high tide only) in patches up to 6 tiles from the shore, never beside a channel |
| Reef coast | As the mixed coast | A reef two tiles wide, 6 and 7 tiles out from the shore, 0.22 deep (under `TIDAL_FLOOR`, so no ship crosses it at any tide) and broken where a noise field is high; behind it a lagoon no deeper than 1.8, except behind each pass, where deep water reaches the shore |
| Atolls | Volcanic islands: cones on a jittered 26-tile grid (radius 7 to 14), over a shore that keeps the home coast's west for towns; 66% sea, falling steeply into deep water | A fringing reef 2 tiles out round every island, with a shallow fringe 1.4 deep inside it, broken at passes; out in deep water (13 or more tiles from land), atolls of radius 6 to 10: a ring of reef 0.22 deep with sandy islets, one pass 5.8 deep and two 2.4 deep, round a lagoon 2.2 to 3.8 deep |
| Northern ice | As the mixed coast | From the first December (the winter a company starts in, January to March, stays open) to the end of March (`iceSeason`), every river and lake tile and every tile under 2.0 deep freezes (`s.ice`, worked out each month and on loading, not saved); `wetNow` is false on ice, so ships wait with `hold = 'ice'` |

Reef tiles are flagged in `s.reef`, saved with the other tile layers; dredging a reef tile clears the flag, and any reef tile that generation later digs through (a channel joining two waters, a deep harbour) is cleared too. In the renderer the depth texture carries ice in its green channel and reef in its blue, and the water shader draws them over the water. In tests 6 of 6 seeds of every coast meet all four map guarantees; the delta needs the most regenerated maps (about one in three).

Sea stacks (`s.stack`, saved) stand off rocky headlands on every coast but the delta and the archipelago: open water 0.6 to 8 deep with water on all eight sides, with land higher than 0.8 (2.2 on the fjords, 1.2 on the atolls) within three tiles but no more than 14 land tiles in that 7 × 7 square. About 4 per 100 × 100 (7 on the fjords), at least 7 tiles apart, none within 5 tiles of a site First steps marks or 3 of a town or industry; they are placed after the map guarantees are settled, and if one still spoils a guarantee that map has none. No ship passes a stack (`wetMax`, `wetNow`), and no berth sits on one. The renderer draws each as a column of rock with grass on top.

### Regions

The first ring is cut into eight regions: four sides 100 by 30 tiles and four corners 30 by 30. The second ring adds 16: four far sides 100 by 30 and twelve pieces 30 by 30, making a 5 × 5 grid. A region is bought in the Land panel when it touches one you own; the first costs $250,000 and each one after it 40% more up to the eighth, $8,595,000 for the first ring; past that each costs 10% more than the one before, from $3,690,000 to $15,410,000, $132,630,000 for the second ring. Building terminals, shipyards and locks and dredging need owned land (`placeCheck`, `lockCheck`, `dredgePlan`); ships sail anywhere, and a route may not stop at a terminal on land you do not own (an oil rig's own berth, say). Rivals build only on owned land, Harbour board requests come only from it, and new towns and industries appear only on it, up to 24 of each per 100 × 100 owned. Bought land counts in company value at its price.

Each ring's terrain continues the home coast's own height field past its edges (`expandFrom`, which grows a world one ring at a time: 100 to 160 to 220), blended over 12 tiles. The home coast falls from hills in the west to open sea in the east, so past its edges that slope folds back: the west ring runs down into valleys and lakes, and the east ring rises to a far shore with islands across the sound. Each ring then gets rivers from its high ground (six for the first, more for the wider second), its own channels to the sea (dug with a heap search that never cuts into the home coast), trees, and towns and industries at one and a half times the home coast's counts: 16 to 19 towns and 33 to 35 industries. Water behind the home coast's rapids is fenced off by a strip of shore wherever it reaches the edge, so a lock is still the only way in; ponds of under 16 tiles left cut off are filled in. Building the 220 × 220 world takes 300 to 600 ms.

An older save from a 100 × 100 map opens as the home coast of a new world, with every position moved 60 tiles in; a 160 × 160 save gains the second ring and moves 30 tiles in, keeping the regions it owned (an open sea stays all yours). Past the world's edge the renderer draws 64 tiles of shore that slope from the edge heights into the sea, with some noise for an uneven coast; nothing out there can be reached.

### Tides

Charted depths are at low water. High water comes once every two game days (`tide` in `sim.js`; two seconds at normal speed, so it can be seen). The range follows the moon (`springNeap`): at spring tides, the 1st and 16th of each 30-day month, the open coast's tide adds 0.8; at neap tides, a week later, `NEAP` (0.65) of that, 0.52. Water within 0.8 of a draft is tidal: paths may cross it, but a ship waits at anchor until the water is deep enough. Tidal water starts at 0.25 deep, so land never floods.

A long, narrow inlet funnels the tide and magnifies it, as in the Bay of Fundy. `coastFields` gives each tile of sea and tidal river a factor from 1 to 2.3 (`s.tideAmp`, saved, as hundredths over 1): enclosure is the share of 16 directions with land within 8 tiles, distance is the number of steps along tidal water from the open sea (enclosure under a third), and the factor is 1 + 1.3 × clamp((distance − 3) / 22) × clamp((enclosure − 0.45) / 0.4), smoothed over a 5 × 5 square. Lakes and water behind rapids keep the open coast's tide. `wetMax`, `wetNow`, `tidalTile` and berths (`berthFits`) all use the tile's own tide.

When a ship has no channel, `channelPlan` finds the cheapest one: Dijkstra over the four sides of each tile, where water deep enough costs next to nothing and water that could be dredged costs its price, under the same rules as `dredgePlan`. The route editor draws it and offers to dig it, all or nothing (`digRoute`).

The route finder adds 1.5 to a step through tidal water and 6 to one that only spring tides cover, so ships go round where the detour is short. The route planner counts the expected wait (`tideWait`): each stretch of tidal water costs one wait for a high enough tide (for water only springs cover, the share of the lunar half-cycle it is shut, squared, times half of it), and a stretch too long to cross while the tide stays up costs a further wait for each high water it takes. The First steps routes are chosen on these estimates.

The renderer draws the water as a grid every two tiles, each point raised by the tile's factor (kept in the depth texture's alpha channel), so an inlet floods its shore further than the open coast; the wet shore, houses, trees and plinths follow the local high-water mark. The top bar names spring and neap tides.

### The changing coast

New sea has two switches, both on to start with: silt and erosion (`s.coastal`). A save from before format 9 loads with both off. A ship whose own water has closed, or is cut off, while its route is open is brought by a tug to the nearest water the route uses (`wayOn`); on a closed route it waits.

Silt. `dredge` remembers each corner's height before its first dredge (`s.hc0`, saved). Each month (`siltMonth`) every remembered corner rises back toward that height by 0.035 times the average, over the water tiles beside it, of 0.35 plus 1.3 times its exposure (`s.expo`: how far the water runs toward the prevailing waves, out to 16 tiles, along three rays), times 0.7 in rivers and 0.25 in lakes, and 2.5 times as fast in a month with a storm. A corner with no water left beside it settles straight back. A tile none of whose corners is still dug out is no longer dredged. A typical channel cut from 1.0 to 2.6 in open water is tidal for coastal ships after about a year and a half and shut to them, even at spring tides, after about three and a half. Dredging water that is still marked dredged costs half. A deep-water berth's corners are forgotten: its upkeep keeps it dredged. Each month a route whose way between two stops silt has shut gets a warning, and one whose course now crosses a dredged tile shallower than its draft is told once a year.

Erosion starts in January of the eleventh year (`ERODE_FROM`, month 120); the month before, the player is warned. Each January (`erosionYear`) the stretches marked a year before go, unless a seawall guards them, and new ones are marked: half a percent of the sea shore that can erode, picked by score with some chance and spread at least 3 tiles apart. The score (`erosionScore`) is (0.15 + the greatest exposure of the sea beside it) × (water among its eight neighbours / 8)^1.5 × softness (1.4 below 1 high, 1 up to 2.5, 0.45 above; times 0.45 on the fjords, 1.4 on the delta, 1.2 on the archipelago, 0.8 on the atolls) × the defences nearby × 1.15 within two tiles of one of your buildings (`BUILT_WEAR`: piers and quays stop the sand that would feed the shore beside them). Headlands, with water on most sides, wear fastest, so the coast straightens. Towns, industries, map edges and shore beside rivers and lakes only do not erode. A lost tile (`erodeTile`) drops to 0.8 deep: corners shared with a town, an industry or another building stay, and the others go deeper to make up for them, up to 3 (beyond that the tile stays). A high, rocky headland tip (five or more water neighbours) leaves a stack half the time. The sand goes down-drift (`depositSand`): along the shore in the direction the prevailing waves push it, up to two tiles of shallow sea 2 to 8 tiles away are raised by up to 0.45, never shallower than 0.35, never touching a berth, a lock or a terminal, and undone if they would cut any route (`shoal`). A terminal or shipyard on a lost tile goes with it (`loseTerminal`): its routes skip it (a route left with fewer than two stops closes and its ships are sold; ships bound for it sail on to their next stop), rival services that called there close, and half of what was spent on it (building, extra berths, a deep-water berth) is refunded. While pirates hold a ship on one of its routes it waits a year.

Sea defences (`DEFENCES`, `s.defences`): a seawall ($8,000, $60 a month) on the shore guards its own tile and the eight around it, and doubles the score of shore 2 to 6 tiles down-drift of it (within 2 tiles of the line). A groin ($5,000, $40) on the shore cuts the score of shore up to 4 tiles up-drift to 0.35 times and raises shore down-drift 1.6 times; each January it shoals the sea just up-drift of it by 0.3. A breakwater ($30,000, $150) is built up as land in open sea up to 4.5 deep with water on all eight sides (through `fill`, so it is refused where it would cut a route or touch a berth); ships within 5 tiles of it are not slowed by storms (`sheltered`), shore within 4 tiles of it scores 0.25 times, and each January the sea between it and the nearest shore shoals by 0.3, the last stretch to dry land, until a bar of sand ties it to the shore. Demolishing a defence refunds a quarter; one left standing in the water when the shore behind it goes is lost. The Coastal change overlay shows shore marked for the sea, shore a seawall guards, dredged water that is silting and where the tide is magnified; the Harbour board lists your buildings on marked shore.

### Rapids and locks

Generation puts two rapids (five on the large sea) across narrow stretches of river, each a band from bank to bank that no ship passes. A lock on the middle tile ($25,000, $200 a month) lets small craft and coastal ships through, one at a time, each passage taking 6 ticks; ships queue in arrival order. Rapids never sit within 5 tiles of a town or industry, so a lock can open up an inland lake, a factory or a forest.

## Cargo and pay

| Cargo | Rate per unit per tile | Days before pay drops |
| --- | --- | --- |
| Passengers | 0.32 | 8 |
| Food | 0.45 | 12 |
| Goods | 0.55 | 15 |
| Fuel | 0.50 | 18 |
| Steel | 0.48 | 25 |
| Timber | 0.36 | 25 |
| Ore | 0.34 | 30 |
| Oil | 0.40 | 30 |
| Fish | 0.58 | 6 |
| Cement | 0.50 | 30 |
| Lumber | 0.46 | 25 |
| Stone | 0.30 | 35 |

Pay = amount × rate × max(4, distance) × time factor. The time factor drops 2% for each day past the grace period, to a floor of 25%. Cargo collects only at terminals that a suitable ship calls at, and a terminal holds at most 3,000 units of each cargo.

## Industries and towns

Before the season is applied, a mine makes 210 ore a month, a forest 180 timber, a farm 195 food, a quarry 240 stone, a fishery 165 fish and an oil rig 450 oil.

| Processor | Takes | Makes | Per unit taken |
| --- | --- | --- | --- |
| Steel mill | Ore | Steel | 0.7 |
| Factory | Ore, timber, steel | Goods | 0.5, 0.6, 1.1 |
| Refinery | Oil | Fuel | 0.6 |
| Sawmill | Timber | Lumber | 0.75 |
| Cement works | Stone | Cement | 0.6 |
| Cannery | Fish | Food | 0.9 |

Towns make pop ÷ 180 passengers a day (`PAX_PER`; 250 until 1.2, when ferries returned 9% to 12% a year on their price against about 40% for cargo), times the season. Monthly growth is 0.1% + 0.8% × passenger service + 0.5% × goods service + 0.5% × food service + 0.3% × fuel service (0.6% in winter) + 0.3% × cement service + 0.3% × lumber service, up to 30,000 people. Towns take goods, food, fuel, cement and lumber at cargo terminals. Fish keeps only 6 days before its pay drops, so a fishery wants a cannery or town close by.

A new town appears every 7 months and a new industry every 10 months, on land you own, up to 24 of each per 100 × 100 owned. When a chain loses its last processor or producer, one is founded the next month.

## Ships

| Ship | Carries | Capacity | Draft | Speed (tiles per tick) | Price | Running cost per month | Unlocks at (delivered) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| River ferry | Passengers | 45 | Small | 0.30 | $14,000 | $250 | 0 |
| River barge | Ore, timber, food, goods, steel, stone, fish, cement, lumber | 90 | Small | 0.24 | $16,000 | $280 | 0 |
| Coastal ferry | Passengers | 140 | Coastal | 0.42 | $48,000 | $1,100 | 0 |
| Feeder ship | Every cargo except passengers | 260 | Coastal | 0.36 | $52,000 | $1,200 | 0 |
| Tanker | Oil, fuel | 900 | Deep | 0.40 | $120,000 | $2,600 | 5,000 |
| Cruise ship | Passengers | 520 | Deep | 0.55 | $180,000 | $4,200 | 25,000 |
| Container ship | Goods, food, timber, steel, lumber, cement, fish | 900 | Deep | 0.48 | $160,000 | $3,600 | 25,000 |
| Fast catamaran | Passengers | 160 | Coastal | 0.80 | $110,000 | $2,900 | 80,000 |
| Coastal tanker | Oil, fuel | 380 | Coastal | 0.36 | $68,000 | $1,500 | 2,500 |
| Pusher convoy | Ore, stone, timber, lumber, cement, steel, food | 230 | Small | 0.22 | $42,000 | $650 | 10,000 |
| Reefer | Fish, food | 240 | Coastal | 0.56 | $82,000 | $1,900 | 10,000 |
| Night ferry | Passengers | 340 | Coastal | 0.46 | $115,000 | $2,500 | 50,000 |
| Bulk carrier | Ore, stone, timber, cement, steel | 1500 | Deep | 0.38 | $200,000 | $4,100 | 120,000 |
| Ultra container ship | Goods, food, lumber, cement, steel, fish | 2600 | Deep | 0.50 | $400,000 | $8,200 | 200,000 |
| Ice-class barge | As the river barge | 70 | Small | 0.22 | $30,000 | $520 | 0 (ice coast only) |
| Hovercraft | Passengers | 70 | Small | 0.62 | $50,000 | $1,200 | 2,500 |

The ice-class barge sails through winter ice (`iceClass`). The hovercraft (`hover`) moves wherever water is navigable at high tide (`wetMax`), so it never waits for the tide or the ice. On the ice coast the Coast guard tray adds the icebreaker ($60,000, $1,400 a month, small craft, speed 0.45), which fights no pirates and guards no ships: tiles within 1.5 of it are cleared of ice as it sails and stay open for 30 days after it last passed (`breakIce`, `ICE_LANE`, saved as `iceOpen`), so a route it sails at least once a month stays open. Rival lines cannot buy one, but their ships use its lanes. Ships and coast guard types with a `coasts` list are sold only on those coasts (`soldHere`), and the trays hide them elsewhere.

## Construction

| Item | Cost | Upkeep per month | Notes |
| --- | --- | --- | --- |
| Passenger terminal | $15,000 | $250 | Catchment radius 4 |
| Cargo terminal | $20,000 | $350 | Catchment radius 5 |
| Shipyard | $10,000 | $100 | Ships are bought here |
| Extra berth | $12,000 | +$150 | Up to 3 berths; 4 from 10,000 delivered, 5 from 120,000 |
| Deep-water berth | $25,000 | +$200 | Unlocks at 5,000 delivered |
| Dredging to 2.6 deep | $2,500 per tile | | |
| Dredging to 5.6 deep | $9,000 per tile | | Unlocks at 25,000 delivered |
| Building up land to 0.6 high | $2,000 per tile + $1,500 per unit of depth | | Refused where it would cut a route or make a berth shallower |
| A region of land | $250,000, then 40% more each up to the eighth and 10% more each after | | Regions map only |

A town adds 1 + ⌊√pop ÷ 14⌋ to a terminal's catchment radius. The simulation clears cached service areas after monthly growth and new settlements and industries, before the next loading decision.

Terrain heights live on tile corners, so deepening one tile also lowers the corners it shares with its neighbours. Dredging therefore skips water that shares a corner with a town or industry tile. Building up land raises corners the same way, and so can make a neighbouring berth shallower or close a channel; `fill` applies the change, checks every berth's depth class and every route's paths, and puts everything back if either got worse.

## Finance, gentle start and progress

You can borrow up to `creditLimit`: $300,000, or two fifths of what your ships, buildings and land stand at in the books once that is more, at 0.5% a month (`interestDue`). Cash below zero is charged the same. It goes by $25,000 at a time, and by $100,000 once the limit reaches a million. A company that shrinks is not asked for its loan back, but can borrow no more. The game ends after 3 months in a row below $0 by more than the credit left (the limit less the loan), whether or not the loan was ever taken: until 2026-12-24 only a company with the whole $300,000 borrowed could be foreclosed, so one that never borrowed could owe without limit.

| Rule | Years 1 and 2 | Year 3 | Year 4 on |
| --- | --- | --- | --- |
| Starter ships | 40% off | Discount fades to 0 | Full price |
| Ship running costs | 30% off | Discount fades to 0 | Full cost |
| Loan interest | None | Rises to 0.5% a month | 0.5% a month |
| Foreclosure when the debt passes the credit left | Never | After 3 months in the red | After 3 months in the red |

| Units delivered | Milestone | Grant | Unlocks |
| --- | --- | --- | --- |
| 500 | First voyages | $5,000 | A first grant |
| 1,000 | Ferry line | $8,000 | A grant |
| 2,500 | Coastal line | $15,000 | Coastal tanker, hovercraft |
| 5,000 | Harbour line | $40,000 | Tanker, deep-water berths, cutter |
| 10,000 | River company | $25,000 | Pusher convoy, reefer, a fourth berth per terminal |
| 15,000 | Port company | $30,000 | A bigger grant |
| 25,000 | Shipping house | $35,000 | Cruise ship, container ship, deep dredging, patrol boat |
| 35,000 | Coastwise trader | $35,000 | A bigger grant |
| 50,000 | Fleet operator | $35,000 | Night ferry |
| 65,000 | Merchant fleet | $40,000 | A bigger grant |
| 80,000 | Sea lane | $45,000 | Fast catamaran |
| 120,000 | Bulk trader | $50,000 | Bulk carrier, a fifth berth per terminal |
| 160,000 | Trading house | $55,000 | A bigger grant |
| 200,000 | Global carrier | $60,000 | Ultra container ship |
| 275,000 | Line of the tides | $70,000 | A bigger grant |
| 350,000 | Ocean line | $80,000 | A bigger grant |
| 600,000 | Shipping empire | $100,000 | A bigger grant |
| 1,000,000 | Admiral of the coast | $300,000 | A bigger grant |
| 1,500,000 | Legend of the sea | $500,000 | A bigger grant |
| 2,500,000 | Master of the seven seas | $750,000 | The last title |

## Seasons and rivals

| Output | Winter | Spring | Summer | Autumn |
| --- | --- | --- | --- | --- |
| Passengers | ×0.75 | ×1.0 | ×1.45 | ×0.95 |
| Food | ×0.5 | ×0.9 | ×1.0 | ×1.7 |
| Timber | ×1.2 | ×1.0 | ×0.9 | ×1.0 |
| Oil | ×1.15 | ×1.0 | ×0.9 | ×1.0 |
| Ore | ×0.9 | ×1.0 | ×1.05 | ×1.05 |
| Stone | ×0.85 | ×1.0 | ×1.05 | ×1.05 |
| Fish | ×0.7 | ×1.0 | ×1.2 | ×1.0 |

Each winter day has a 3.5% chance of a storm lasting 2 to 4 days, slowing coastal and deep-water ships by a quarter.

After the gentle start, every 4 months a rival line looks for a service. It estimates each candidate's monthly profit from the supply in reach, the distance, its ship's capacity, running costs and your dock fees, and starts only one that should pay: either between two of your terminals that trade with each other, or from a cargo terminal of its own that it builds beside a mine, forest or farm no terminal reaches yet. Up to three rivals run up to three services each, starting with $150,000 each, at first; competition then grows with the company (below). A rival keeps a service for at least two years and closes it if it lost money over the past year (the sum of its last 12 monthly results, as for the All in the black challenge; the Routes panel's yearly pace is a smoothed figure); its own terminal closes when no service uses it. A service closed for losing money is remembered (`s.rivalShun`, by the berths it ran between, or for a rival's own terminal by the producer it served) and no line tries it again for ten years: the estimate that started it would only start it again. Rival ships use your berths, take up to half of the waiting cargo and pay a dock fee per call.

Where several terminals reach the same producer, its output splits between them by service: ships on the route times 30, divided by the route's length, and for your terminals times the pull of your fare level. You cannot route through, extend or demolish a rival's terminal.

| Fare level | Pay | Pull on shared cargo | Passengers who come | Cargo that comes |
| --- | --- | --- | --- | --- |
| Low | ×0.85 | ×1.35 | ×1.25 | ×1.1 |
| Standard | ×1 | ×1 | ×1 | ×1 |
| High | ×1.2 | ×0.7 | ×0.78 | ×0.85 |

High fares pay when ships fill whatever they charge, low ones when ships sail half empty, and standard ones in between (`fareDraw`). A change waits for the month to end (`fareNext`), so fares cannot be low while people gather and high the day they land.

Competition grows with the company. A level is reached when units delivered, passengers carried or company value passes its threshold, whichever comes first, and never drops. The player is told when it happens, and Finance shows the level and what brings the next one. A new line arrives once every line already here runs two services; otherwise the smallest line grows. Rivals' fleets are capped at (2 + your ships ÷ 6 + owned area) × (1 + level ÷ 2) + 3 × level ships, times two.

| Level | Units or passengers | Company value | Rival lines | Services each | Looks every | Ships per service | Pull on shared cargo | Starting capital |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Local lines | 0 | $0 | 3 | 3 | 4 months | 1 (2 on rivers) | ×1.0 | $150,000 |
| Regional competition | 250,000 | $500,000 | 4 | 4 | 3 months | 1 (2 on rivers) | ×1.1 | $300,000 |
| National carriers | 500,000 | $750,000 | 5 | 5 | 3 months | 2 (3 on rivers) | ×1.2 | $450,000 |
| Global giants | 1,000,000 | $1,000,000 | 6 | 6 | 2 months | 2 (3 on rivers) | ×1.35 | $600,000 |

| Dock fee | Per call | Share of the rival's takings | Effect on new rivals |
| --- | --- | --- | --- |
| Low | $100 | 2% | All may enter |
| Standard | $250 | 5% | All may enter |
| High | $600 | 12% | 60% are put off |

## Routes and ports

### Orders

Each stop can wait for a full load, for 1 to 60 days, and can load and unload everything, nothing or one cargo; a ship only loads cargo that a later stop will unload. A timetabled route spaces departures from its first stop at the measured round-trip time divided by the number of ships, holding a ship for at most one gap.

### Changing a route

`setStops` takes the new list of stops, each with its place in the old route (or none, for a new one), so its orders go with it. It must pass the same checks as a new route (`routePlan`), and it can have 12 stops, or as many as it has now. Every ship stays where it is: one bound for a stop that is kept goes on to it, and one bound for or alongside a stop that goes makes for the next one kept. The measured round trip is dropped, so a timetable starts again once a round of the new route has been timed.

`moveShip` sends a ship to another route for the same kind of ship. It joins at the stop that is the shortest sail from where it is. It does not count as a new ship there: otherwise moving ships to and fro would keep a route from ever looking neglected to rivals. Ships that are held, chartered, promised to a charterer or aground stay where they are.

Either change drops cargo that no stop on the new route would unload, since it would fill the hold for good. `moveLoss` and `planStops` say how much beforehand, and the game asks first.

### Pilots

By default a route takes a pilot at every call: $25 for small craft, $60 for coastal ships and $150 for big ships, and ships move at 80% speed for the first three and last four tiles of each leg. Without pilots there is no fee or slowdown, but each call has a 3% chance of running aground: three days lost and repairs of 8% of the ship's price.

### Queues

A terminal with every berth busy queues arriving ships at anchor; the map labels each queue, and the terminal inspector suggests adding a berth.

### Deep-water payback

The economy suite (`test/economy.js`) builds the first deep-water investment on ten maps: a cargo terminal with a deep-water berth by the refinery, a shipyard with a deep-water berth, and a tanker from the nearest oil rig. The ship and the two berths ($170,000) pay back in a median of 23 months, between 17 and 27 on every map. The test fails if the median goes over 24 months.

## First steps, scenarios and challenges

Thirteen first steps (`GUIDE`) run from a pier by a town to 5,000 units delivered, with rewards of $5,000 to $25,000 (nothing in sandbox). After the cargo route come dredging (any successful `dredge` sets `guide.did.dredge`), a lock on the rapids (marked by `lockSite`: the first rapid on owned land where `lockCheck` passes or fails only for money), a player coast guard ship that is not an icebreaker, and a sea defence; each pays back the cheapest way to do it. A step with `skip(s)` true when it is reached (no lockable rapids on your land; erosion off) is marked done and paid without a grant or a message. A save whose done list already has `k5` gets the four new ids as done and paid when it loads. Once every step is done the board leaves them out and Goals shows them in a closed `details` element. They name the towns, industries and ships of the guaranteed routes and mark each site on the map; the shipyard site is one that both first ships can reach, or a second one is marked for the cargo ship. Played through on ten maps, the guided company makes $1,000 to $4,900 a month on average from month 4, and $1,800 to $8,000 in year 4 at full costs. Scenarios (`SCENARIOS`) are a fixed seed, starting money, a goal and a deadline: Ferry company allows passenger ships only, and Market leader brings rivals in from month 6, counting a month towards its streak only while a rival runs ships. Oil boom gives 24 months and Market leader 48 (48 and 96 until 2026-12-24, when a plain script won them in months 13 and 20); `s.scenario.months` keeps each company's own deadline, so one begun before that keeps the longer time (`was`). Ferrying oil from one rig falls short of 20,000 units in 24 months; two rigs and four feeder ships make it in about 21. The challenges are described below. Sound is synthesised in the browser: surf that grows louder over water and when zoomed in, gulls in fair weather, rain and wind in storms, and short tones for actions and news.

## Modes, inspector and colour

Sandbox mode (`create(seed, { sandbox: true })`) unlocks every ship and upgrade, tops cash up to $1 billion each month and skips foreclosure; it is saved with the company. Clicking an industry shows what it takes and makes, the conversion ratio for each input, who supplies it, who buys its output, and which of your terminals and routes serve it. Overlays use blue for served or profitable and red for not, and blue and orange for passenger and cargo catchments, so they stay readable for the common forms of colour blindness.

Endings (`endingsMonthly`, run at each month end after foreclosure, outside the sandbox) record `s.ending = { kind, month, score?, name? }` and set `gameOver`; `kind` is `bank`, `takeover`, `revolt` or `retired`. The Shipping empire (`WIN_AT`, taken from that milestone in `MILESTONES`: 600,000 units; loan 0; free play only) sets `s.won` and the game goes on. A takeover month counts from month 48 when rival ships run and `marketShare` is 25% or less, resets above 25%, and leaves the count alone in a month with no cargo moved. At 24 the buyer is `takeoverBuyer`: the rival named at the first warning (`s.takeoverBy`) if it is still worth more than the company (`rivalValue` against `companyValue`), else the most valuable rival that is; with none, the count waits at 24 (`s.takeoverWait`). `fendOff` buys back the shares once a game (`s.fended`), from the first warning, for `fendCost` (a fifth of company value, at least $50,000), resetting the count. A revolt counts calendar years that begin at month 36 or later, by the sum of the year's operating profit in `history`, and only when company value is also below its value a year before (`s.yearValue`, stored every December; a save without it counts the loss alone). Five such years in a row end the company. `retire` needs free play and either `s.won` or month `RETIRE_FROM` (288, January 2050). `scoreOf` lists its parts: company value at a point per $1,000 (cash in full, ships at resale value), the fleet at a point per $2,000 of list price for ships at least `SCORE_FLEET_AFTER` (12) months in service, units at a point per 100, challenges, and the shipping empire. The fleet part rewards building as well as saving; the year's wait means a ship bought to lift the score costs more than it adds. Best scores are kept by the interface in `localStorage` (`wakeline-best`, ten at most), and `s.scoreKept` stops a retired company that is reloaded from adding its score twice. Saves from before endings that were foreclosed load with `ending.kind = 'bank'`. Tuning, on the 220 × 220 world players get (`test/bot.js` defaults to 100 × 100; pass 220 as its fifth argument): scripted companies that only add ships to busy routes deliver 194,000 to 437,000 units in 21 years and do not reach the win; the play harness's more expansive autopilot reached it in year 13. With the value rule, four companies that ran far more ships than their trade paid for, voted out in month 95 under a loss-only rule, survived 21 years: grants and rewards kept their value rising. A takeover needs a rival worth more than the company, so a company holding large cash reserves is no longer taken over; one that never delivered anything was, in month 71.

Fifteen optional challenges (`CHALLENGES`) are checked as each month ends, so a test that looks at "the month" sees the one just run. Ten are regular: Fleet of twenty, All in the black, Upriver, Cruise line, Top of the market, Debt free ($100,000 or more owed at twelve month ends in a row that charge interest, counted in `s.debtRun`, then repaid), Millionaire (a company value of $1,000,000), Full manifest (every cargo delivered once), Mixed fleet (eight kinds of ship at once) and Pirate hunter (10 pirate boats sunk by your coast guard; `piratesSunk` keeps the tally when ships are sold). Five are marked `hard` and listed apart, for a very large company or many years of play: Armada (50 ships), Ferry fleet (250,000 passengers), Landowner (every region; regions map only, about $141 million of land), Ten good years (120 months, with a delivery in each year, by `moved` in the cash history, and money in the bank at the end) and Multimillionaire ($10,000,000).

Ships age (`ageMult`): from its tenth year in service a ship's running cost rises 4% a year, to 60% more at most. `renewShips` trades a route's old ships in, oldest first, for the price of a new one less what the old one is worth; each sails on from where it was. Passengers and fish left on a quay go at 1.5% and 2% a day (`SPOIL`), so a rare service finds fewer waiting, and a fish lot is no longer as fresh after a year ashore as after a day.

A rival service pays the dock fee it was started under (`r.fee`) for as long as it runs (`feeLevel`). With the fee set now applying after two years, flipping it still beat the best fixed fee on one map of four; with it fixed, flipping cannot pay.

Fuel is part of a ship's running cost (`fuelShare`: 35% plus half its speed, from 45% to 70%). Its price (`fuelPrice`) holds still in the gentle start, then wanders between about 0.4 and 1.6 of its usual level on two waves, nine and forty months long, worked out from the map's seed, so nothing about it needs saving. Each route has a pace (`PACES`): slow is 0.9 of the speed for half the fuel a day, fast 1.12 of it for 1.6 times. That is steeper than the cube law a hull follows (0.73 and 1.4), on purpose: at the cube law slow lost money on 71 of 72 pairs of runs, because fuel is a small part of what a late ship loses. Now slow wins on 7 of 8 maps with too many ships and dear fuel, fast on all 8 with too few ships at the usual price, and neither is best everywhere. Rival lines pay the same price for fuel.

Passengers spend money aboard ships with an `onboard` rate (`onboardSpend`): the cruise ship 50 cents a passenger a day after the first two days, the night ferry 20 cents after the first, for ten days at most. The days are those the trip should take at the route's pace, so a queue or a wait for the tide never pays, and a slow cruise earns more than a fast one. It adds 13% to 23% to a cruise ship's fare at normal pace on trips of 20 to 60 tiles, and 10% to 14% to a night ferry's.

A ship can be hired out (`charterShip`) for 6, 12 or 24 months. The hire is fixed on signing: the crew's part of its running cost, plus 0.8% of its price a month, times the length (1.1, 1 or 0.9), the market (`charterMarket`, two waves of 14 and 50 months between about 0.3 and 1.7), 3% less for each year of its age and 10% less for each ship already out. While away (`sh.charter`) it is in no queue, berth or route count, is not drawn, and costs its crew (`crewCost`). A loaded ship unloads first (`sh.leaving`). Four rules keep it from being a business of its own: a year in service first, one ship in three at most, the discount for each ship out, and a margin that never earns back a ship's price in ten years, at the usual rate and with its sale counted. The market moves only with the seed and the month, so nothing about it is saved.

Demurrage (`ageQuays`) charges 40 cents a unit a month for cargo at your terminals that has waited over 30 days (`FREE_DAYS`) on average. The average (`t.aged`) goes up a day each day and is brought down by what arrives. Only cargo a route of yours both loads and has a buyer for is counted (`wantedCargo`): a first version charged for everything on the quay and ended two of eight scripted companies in year 8 for stone and lumber no stop of theirs would take. Telling a stop not to load a cargo stops its clock without winding it back, so switching the order on and off gains nothing. A terminal's room (`t.limit`: 250, 500, 1,000 or 3,000 of each cargo; 1,000 for a new one since 1.2, `QUAY_START`) turns new cargo away and never throws out what is there.

Measured in 1.1 over 25 years with demurrage and income tax: a scripted player who adds a ship or a route a year lasts on all 8 of the usual maps, with full quays or with room for 500, and on 15 of 16 maps; the one it loses (seed 11) it lost in 1.0 as well. On one of the maps where two ships were left alone, a feeder ship's route with full quays paid about $65,000 of demurrage in five years, and $2,500 with room for 500.

The books (`s.books`) follow ordinary accrual accounting, so a month's net income is not its change in cash. Each month end `closeBooks` takes the month's ledger and works out:

| Part | Rule |
| --- | --- |
| Revenue | Earned when cargo or passengers are delivered, a charter's hire day by day. Cargo pirates take was never delivered, so it is never revenue |
| Ships | At cost, less straight-line depreciation to 15% of cost over 20 years (`bookValue`). A sale books the gain or loss against that |
| Terminals, berths, channels, defences | One pool at cost, less 8% a year of what is left (`WORKS_RATE`), which needs no life kept for each piece. When one is demolished or lost, what it still stood at (its cost, worn from the month it was built) leaves the pool: the refund, and the rest as a loss (`writeOff`, `scrapped`) |
| Land | At cost. It does not wear out |
| Cargo on the quay | Not in the books: it belongs to its owners |
| Interest | 6% a year on what is owed, a twelfth each month |
| Income tax | 15% (`TAX`) of income before tax, built up month by month, owed in December, paid in March, with losses carried forward |
| Shareholders' equity | What was paid in, plus net income kept, less dividends. A dividend is never more than the profits kept. The buy-back takes a fifth of the paid-in capital off the books and the rest of its price off retained earnings |

`takeSheet` gives the statement of financial position, and assets equal debts plus equity to the cent every month (`test/trade.js` checks it through every kind of transaction, and on every old save). Company value is another number on purpose: it counts ships at what they would sell for and drives rivals, buy-outs and the score. It now takes off the tax owed.

The tax rate was chosen by trial on 16 maps. The scripted player lasted 25 years on 15 with no tax, 15 at 15% and 13 at 20%. Fifteen percent is also Canada's federal rate for most companies; the provincial tax that real companies pay on top is left out. Also left out, because they would add work and no decision: receivables and bad debts (cargo pays on delivery), sales tax, payroll deductions and separate share classes.

A company that stops trying meets three things, each leaning on the one before:

1. **Towns** (`townMoods`, `shutOut`). A town with three requests missed has given up on you: its people stay off your ships and it pays half for cargo, unless a request of its own is open. Meeting one wins it back.
2. **Shareholders** (`FLAT`, `flatYear`). A year from year 4 is flat when it carries no more than 3% over the best of the nine before it and puts less than 3% of the company's value into it, less what it sold. Money does not count while a third of the towns served are shut. From the fourth flat year in a row they take a fifth of the cash above $100,000; at eight they vote you out. A shipping empire is left alone.
3. **Rivals** (`neglected`, `neglectAfter`). A route with no new ship, renewal or berth for three years, or for one once two years running have been flat, is worth double to a rival choosing a service, and rivals there take three quarters of what waits at each call instead of half, and twice their usual part of the cargo your ships load (`RIVAL_PART`).

None of it applies in the gentle start, the sandbox or scenarios. Two routes and two ships left alone used to last 25 years on 7 maps of 8; now all 8 are gone in their eleventh year. A scripted player who adds a ship or a route a year and renews old ships lasts 25 years on 15 maps of 16.

The board asks a small company for two things at a time, three from 12 ships and four from 30 (`requestsOpen`), with half as long again to do them as before 1.2. A town forgets one miss for every three years without another (`FORGIVE`, `t.missAt`). Pirates ask a fifth of a ship's value (at least $4,000), leave a ship they let go alone for a year (`sh.safe`), and let one go that nobody has paid for in a year (`HELD_MOST`). In 1.1 the ransom was 35%, so paying it lost 8 companies in 16 within 25 years. Now paying keeps 15 of 16.

Before 1.3.1 each call by a rival ship took half of what waited at your terminal, with no limit, so where rivals called often they carried most of a producer's output however many ships you added, and a request to carry 60% of it could not be met. Now rivals build up a claim to 30% of the cargo that arrives (`t.rivalDue`, `RIVAL_PART`; 60% where every route there is neglected), and load no more than that. Passengers, and cargo none of your ships load, are not limited. `o.carried` and `o.taken` record what your ships and rival ships loaded; `o.moved`, which decides whether output grows, is what reached a quay.

Halving the number of requests in 1.2 also halved the misses that make pirates, so they came years late, or never to a company that met its requests. `lawlessTown` is the other way to piracy: once no town has been at it for a year (`s.pirateCalm`), each month brings a one in four chance that a town none of your ships serve, on the water your cargo routes use, turns to it with one boat. `test/board.js` plays whole companies to see that pirates come by the middle of year 4 to those that meet every request as well as to those that ignore them all.

Requests are made only when `canShip`, `canSupply`, `canSell` or `canVisit` finds a berth at both ends on one stretch of water for a ship on sale.

A coast guard ship can be posted, patrol, or escort a cargo route (`mode: 'escort'`, `escortWard`): it sails with the loaded ship of that route nearest to a pirate boat, and leaves it only for a boat within five tiles or one holding a prize.

A company saved before format 12 (`rulesFrom`) meets ship ageing and fuel prices over 24 months from the day it is loaded (`settled`), not at once. One saved before format 13 (`quayFrom`) meets demurrage and income tax over 12, and opens its books (`openBooks`) with what it owns and owes that day.

## Architecture

`sim.js` is a deterministic simulation with no DOM. It is built once per map size (`Sim.sized(100)`, `Sim.sized(160)`, `Sim.sized(220)`), because each world asks the next smaller copy for what it surrounds. It holds world generation, the water graph, A\* with a path cache, production, ships, rivals, the economy and saves. The route finder's step costs (`costClass`: impassable, a lock, water only spring tides cover, tidal water, water just deep enough, open water) are kept per draft class in `s.stepCost` beside the connected waters and updated with them. The path cache holds only what a fresh search would find: when any tile's step cost changes for a draft class, every cached path for that class is dropped. So a game that runs on and the same game saved and loaded, which starts with an empty cache, choose the same courses tick for tick. Silt rarely moves a tile across a cost threshold, so most months drop nothing. The tide factors and wave exposure (`coastFields`) are worked out again each January only near tiles that turned from land to water or back, from what the last pass found (`coastMemo`, kept beside the company and never saved), and match a full pass exactly. The connected waters (`s.comp`, one labelling per draft class) are kept up to date piece by piece (`updateComps`): a class whose passable water did not change is left alone, water added joins (and merges) the waters beside it, and only water taken away makes that class be worked out again. A winter's erosion, and a month's silt (taken a 16 × 16 block of dredged corners at a time), change many tiles: they measure the routes once, at the end, and the sand it moves checks that each route stays open by the components alone, without a search. A coast guard ship posted between ports takes its legs from the path cache, and a chasing boat keeps its course while it still ends within a tile of its quarry. Terminal catchments are cached for a day. 220 ships on the large sea simulate at about 0.04 ms a tick in Node.

The Harbour board pays only for what your own ships do. Each terminal remembers where its waiting cargo came from (`t.src`), and when one of your ships loads, the industry or town it came from is credited (`carried`, `lastCarried`); a rival loading at the same quay reduces the stock without crediting you. A carry request is met when your ships loaded 60% of last month's output, and a passenger-service request when your ships carried passengers from the town; a delivery request counts only your deliveries. The cash history records each month's closing balance, after its grants, refunds and interest.

Loading a save checks it in two passes before it replaces anything (`precheckSave`, then `checkSave` after the upgrade steps): required lists and map layers of the right size; finite cash, date, seed and counters; known kinds of ship, building and industry, whole-number ids and positions on the map; routes that stop at terminals that exist and ships on routes that exist. A save that fails is refused with the reason (`e.damaged`), and the open company and its autosave are untouched. Before any of that, `checkShape` walks the whole file: text is allowed only under keys that hold text (names, request text, dates, milestone titles, challenge dates) or a plain word (a kind, a state, a cargo), and anything else that is text where a number, flag or list belongs refuses the save, as does a field called `__proto__`. It also refuses a list longer than `LIST_MAX` allows for its name (500 towns, 2,000 ships and so on, each far above what play reaches), because a small file can still list more than the game could draw or run. Only the fields in `SAVED` are read, and inside them only the names in `KNOWN`, so anything else in a save is dropped rather than written back for ever. Kinds are looked up with `hasOwn`, so `constructor` is not a kind of industry. `nextId` and `reqSeq` must be whole numbers up to 1e12, because adding one to a number past 2^53 changes nothing. Each route's stop orders are checked (`checkOrders`): a full-load flag, a whole-number wait from 1 to 60 days and cargo filters of known cargo. Board requests, the milestone log, the cash history and the numbers the town and terminal panels show must be numbers (`checkNumbers`). Names keep ordinary punctuation, so a company called Harbour & Sound comes back as typed; only angle brackets and control characters are dropped, by the same rule (`cleanName`) the Company name field applies as you type. Any colour that is not plain hex is replaced. The interface escapes every value it puts in the page. Before each autosave, `healthy` checks cash and the date are still numbers, and the crash screen offers a copy only after the game's own reader has opened it: the company on screen if it is sound, then the tab's last good copy, then the company's autosave.

Saving happens at each month end, 1.5 s after the last player change (`markDirty`, set by `report` on a successful action, by finishing a route or coast guard orders from the map or with Enter, and by any trusted click or change outside the bare map), and on `visibilitychange` to hidden and `pagehide` (`flushSave`). Replacing a company someone has played (`!Sim.untouched`: including peak borrowing, even after full repayment) asks first (`replaceCompany`). It keeps the company as a packed save code at the head of the list in `wakeline-prev` (four at most, `KEPT_MOST`) only after `readCode`, the reader a restore uses, has opened that code and storage has kept it; failing that, nothing changes and the dialog offers to replace it without a copy. Playing one of Your companies (`playKept`) pauses play and verifies both companies. Before committing, it compares the active company, main save, backup and owner to the snapshots taken before verification. Web Locks serialize commits and recovery where available. The synchronous fallback uses the same record checks. The original main, backup and owner strings stay in `wakeline-restore-journal` until the new values pass read-back. Failure rolls back from that journal. A remaining journal blocks saving and is recovered before startup. This requires temporary storage space. A browser that blocks access to storage cannot persist a company. An error thrown inside `Sim.tick` shows the crash screen at once, since a tick that stops half way can leave a month without its accounts; other errors still need three failed frames in a row. The crash screen drops any pending save and turns saving off (`ui.recovery`) until the player saves on purpose or starts or loads a company. The time shown in the Company panel is reset when the company changes. Routine saves go through `autosave`, which checks health, recovery state and slot ownership. Restore verifies its own writes and activates the company without a second write. The time of the last good write is shown in the Company panel, written into its own element so the panel is not rebuilt at each save. Every way in (a save code, a file, the autosave at start) goes through the same gate. Text longer than `MAX_SAVE_BYTES` (32 MB) is refused before parsing; codes and files over 16 MB before decoding; native decompression is read in chunks and stopped past 32 MB, and the fallback `gunzip` takes the same cap and checks the gzip trailer (CRC-32 and length). `checkTypes` then checks the kind and range of everything the game works on: a whole, consistent calendar (`tick / TPD = day`, `day / DPM = month`), counters not below zero, a loan within the bank's limit, a known scenario started no later than today and not both won and lost, lists and number tables where the code walks and adds. `checkLinks` checks what the values say about each other: ids unique across everything numbered from the one counter and `nextId` past all of them, towns, industries and terminals on a tile of the map (not in the margin moving vessels may cross) and berths on the map, every ship a terminal lists still afloat and every boat a lock lists too (pirate boats included: they pass through locks), land that is one connected piece holding the home coast with its purchase count matching, cargo totals only for cargoes the game has, rival ships owned by the line whose route they sail, coast guard orders and posts the game knows, land in regions this map has, challenges as a table of dates, no cargo total below zero, an ending recorded exactly when `gameOver` is set and dated within the company's life, a retirement the rules allowed, a shipping empire dated within the company's life with 600,000 units carried in free play, and a scenario won only with its goal met (what counts toward each goal never falls once it is decided: totals only grow and the market streak stops counting), lost only once its time was up, and never both. `dryRun` then plays a full month, 300 ticks or until the game ends, from wherever the save stands. Validation checks lock coordinates, tile indices and terrain markers, unique vessel occupancy, retirement eligibility on its recorded date and scenario deadlines against completed months. A map size the game has never made (anything but 100, 160 or 220) is refused as damaged; smaller ones are enlarged as before. Anything unexpected while reading becomes a damaged-save refusal, never a bare script error. The trial reads back its final checkpoint, and a failure there refuses it too, and an autosave that fails it at start is held aside like an unreadable one. `autosave` reads each new save back before it replaces the last good one. The browser has one autosave slot. `wakeline-save-owner` records which tab last started or loaded a company; any other tab stops autosaving and offers a save file or to take the slot back, and tabs hear of each other through the storage event.

`render.js` is hand-written WebGL2. The terrain mesh has two points per tile edge; between the simulation's corner heights it follows a Catmull-Rom curve, clamped to each tile's own range, so hills are rounded and shores curve. The ground is coloured per pixel from its height, slope, a tree-cover texture and the season, with variation from a tiling noise texture made once at start; a ground texture carries only what belongs to tiles (fields, overlays, region shading and borders) and is blended over it. The water plane rises with the tide, from 0 at low water to a drawn high-water mark of 0.3 (the simulation's tide is 0.8; the drawing is smaller so low shores and towns are not flooded), and its colour, transparency and shore foam come from the water's depth over the drawn ground. Ships, wakes, rapids foam, previews, route markers and the picking ray use `levelAt`, the drawn tide times the local factor sampled between tile centres as the water shader samples it, so they sit on the water that is drawn in amplified inlets too; houses and trees stand above the drawn high-water mark, and industries and town centres on low ground get a stone plinth. Ships, trees (conifers on high ground and in about half the lowland woods, broadleaf trees elsewhere, bare in winter and coloured in autumn) and buildings are instanced.

`ui.js` handles input, the route editor, panels, saves, the crash screen and the performance overlay. Every action that builds, digs, buys or sells goes through `act`, which first writes the company down as a save would be (about 20 ms); `undoLast` reads that copy back. It lasts ten game days, so it cannot be used to take back a storm or a pirate. `show` puts a company on screen and `start` also gives it the save slot. A second and a half after that, `warmCoast` does the whole-map coast pass, which otherwise made the first January after loading the slowest tick. The frame loop runs up to 12 simulation ticks a frame.

## Save format

A growth request pays $35,000 (`GROW_REWARD`) if it is posted before year 3 and nothing after, because a served town grows by itself; it still counts toward the town's patience, and one already promised cash keeps it. The Harbour board asks a town to grow by a tenth (`growGoal`), and only when that stays within the 30,000 a town can reach. Full passenger service alone adds about 0.9% a month, so passenger ships can meet it within the 24 months given at every size of town; it asked for a quarter until 2026-12-24, which no town reached on passengers alone. It asks for a producer's output only when `canSell` finds a buyer on your land that a ship you can buy today could reach from it. A stop that loads nothing cannot also wait for a full load (`setOrder` clears the wait and says why).

A save ends with a seal, `sealOf` everything before it. One that does not match, or has none from format 12 on, sets `s.edited`, which stays with the company and keeps it out of the best scores. A save relabelled as an older format escapes this: nothing kept on the player's own computer can stop someone who reads the code.

A save is the simulation state as JSON with typed arrays base64-encoded, less what can be worked out again: depth follows from the corner heights and occupancy from where the towns and industries stand, so neither is written out, and a byte layer with few marked tiles is written as just those tiles (a 10-year company on the large map saves in about 540 KB instead of 1.35 MB); save codes gzip it where the browser supports CompressionStream (`W1:`) and fall back to plain base64 (`W0:`). The format version is `SAVE_VERSION` in `sim.js`:

| Version | Introduced by | Upgrade on load |
| --- | --- | --- |
| 1 | Phase 1 and the gentle start | Adds rivals, dock fees, storms, fuel service and the map size |
| 2 | Phases 3 and 4 | Adds an empty rapids layer and no locks, pilots on every route, default orders, standard fares and rival capital; first steps start off |
| 3 | Version 0.2 | Adds the new cargos to ledgers and town tallies, recounts milestones on the longer list without paying them, and sets the competition level |
| 4 | Version 0.3, before regions | A 100 × 100 save opens as the home coast of a new world; a 160 × 160 save stays an open sea |
| 5 | Regions | Adds empty pirate and coast guard lists |
| 6 | Pirates and the coast guard | Opens as the mixed coast with no reefs; a 160 × 160 save gains the second ring |
| 7 | Coasts and the 220 × 220 world | Milestones re-counted on the 20 (new ones already passed pay no grant); pirate tally from its coast guard ships |
| 8 | 20 milestones and 15 challenges | Silt and erosion off; no defences or stacks; the tide factors and exposure worked out from the coast |
| 9 | The changing coast: spring and neap tides, tide factors, exposure, stacks, silt, erosion and sea defences | Nothing: the depth and occupancy layers it carries are used as they are |
| 10 | Depth and occupancy no longer written out (worked out on loading, with `depthFix` and `occFix` for the tiles that differ) | Nothing |
| 11 | Mostly empty byte layers (dredged, rapids, reef, stacks, trees, tide factors) written as their marked tiles | Ship ageing and fuel prices phase in over two years from loading |
| 12 | Version 1.0: fares from next month, pace, shut towns, flat years, what each month spent, and the seal | Demurrage and income tax phase in over a year from loading; the books open with what the company has |
| 13 | Version 1.1: charters, onboard spending, demurrage, room on the quay and the books | Towns start forgetting missed requests from the day it is loaded; its terminals keep the room they had |
| 14 | Version 1.2: what each route took, escorts, ships left alone, forgotten requests and net income by month | Current |

`test/fixtures.json.gz` holds a save from each version, and `npm test` loads every one.

## Design decisions

Made on 2026-12-06 with dated rows added since; the notes in brackets say how each stands now.

| Area | Decision |
| --- | --- |
| Pacing | A skilled player reaches 25,000 units delivered (Shipping house) in about 2 to 3 hours. At 1× a game year is 6 real minutes and the scripted company gets there around year 5, so the early game needs slowing once a human run is timed. Tides in 0.2 widened where ships can go and sped the scripted company up further; Company › Your pace now records play time at each milestone |
| Endgame | Scenarios with goals and deadlines, optional challenges, and open sandbox play after the last unlock (built: 3 scenarios, 15 challenges: ten regular, five hard) |
| Difficulty | Sandbox mode (built) alongside the normal rules; no Hard mode or sliders for now |
| First hour | Guided first goals that tick themselves off, taught through the Harbour board (built: 13 first steps) |
| Sound | Interface sounds plus ambient sound that follows the camera, with a switch and level each for the sea, wind and rain, birds and interface; no music (built, synthesised in the browser) |
| Devices | Desktop first, tablets and phones by touch (built: phones too, upright or on their side, which the first plan left out) |
| Colour | Colour-blind-safe palettes by default for everyone (built) |
| Rivals | Real pressure: rivals pick profitable routes, stay, build their own terminals and compete on price (built) |
| Route orders | Wait for a full load, timetables, and per-stop cargo filters (built); stops and ships can be changed while a route sails (built in 1.3.0, asked for by players) |
| Phase 2 | Two tides a game day (±0.4 depth); ships wait at anchor for high tide with a visible label; locks, pilots, and berth queues shown on the map and in route panels (built) |
| Map fairness | Every map guarantees a good first route near the start (built). Since 2026-12-08: a passenger route and a cargo route that make money, which the first steps lead to |
| Supply chains | An industry inspector, a supply-chain overlay and a chain diagram panel (all built) |
| Deep water | Every map has a deep-water site near a town and one by the refinery (built), and a first deep-water route should pay back its ship and berth within about 2 game years (built and tested: a median of 23 months over ten maps) |
| Long game (2026-12-08) | Twelve milestones up to 1,500,000 units, six more ships, five more industries and four more cargos, and more towns and producers per map, so there is always a next goal (built in 0.3.0) |
| Competition (2026-12-08) | Rivals grow with the company: more lines, services, ships and pull as units, passengers or value pass 250,000, 500,000 and 1,000,000 (built in 0.3.0) |
| Expansion (2026-12-08) | Buy land around the home coast a region at a time, from $250,000, as in a city builder; ships sail anywhere and building needs owned land (built in 0.3.0: eight regions around a 100 × 100 home coast in a 160 × 160 world) |
| Coasts (2026-12-10) | Six kinds of coast to choose for a new sea (mixed, fjords, archipelago, river delta, reef, northern ice) and a 220 × 220 world with a second ring of 16 regions; land past the first ring rises 10% a region; an icebreaker, an ice-class barge and a hovercraft for the new coasts (built) |
| Changing coasts (2026-12-10) | From a coasts-and-waves lecture: spring and neap tides, magnified up long inlets; silt that refills dredged channels; erosion from the eleventh year that straightens the coast and can take buildings after a year's warning (half refunded), answered by seawalls, groins and breakwaters; sea stacks; a seventh coast of atolls. Silt and erosion are on for new companies, with a switch each, and off for saves made before them. Left out: tsunamis (destruction no one can prepare for), rip currents (they matter to swimmers, not ships), global sea-level change and ocean circulation (too slow or too large for this map) (built) |

## Roadmap

Phases 1 to 4, the design decisions of 2026-12-06 and version 0.3 (regions, new chains and ships, twelve milestones, rising competition) are built. Next: a timed human run to set the pacing, and a check of land prices against how fast a human company earns. Ideas after that: port upgrades, contracts and spot prices, and canals the player can dig.
