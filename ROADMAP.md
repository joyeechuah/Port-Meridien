# Roadmap

Each step ships as its own pull requests, with tests. Earlier steps are playable before later ones start. Statuses checked against `main` on 16 Dec 2026.

| Step | What you can play | Status |
| --- | --- | --- |
| 0 | White Isle Drive's game under the new name, with its tests passing | Done |
| 1 | A character who walks and runs in a first waterfront district, gets in and out of cars, takes any parked or traffic car, and sails a boat from the harbour | Done on the island: walking, taking cars, the boat and pier, the harbour lane, and the Old Quay district's six blocks. The first things to do at sea are two timed buoy runs from the pier and a friend who comes aboard, saving nothing (`LIFE2_SEA`, `js/sea.js`); fishing and dolphins are next. The Blender boat's helm seat places the hips on the cushion ([#234](https://github.com/joyeechuah/Port-Meridien/pull/234), `77967d8`). [Harbour Square](docs/HARBOUR_SQUARE.md) is on `main` ([#220](https://github.com/joyeechuah/Port-Meridien/pull/220)): Harbour Hall and the compass fountain as optional Blender landmarks in Enhanced World. Not yet tested on a real phone |
| 2 | The city at full size: more districts, pedestrians on the pavements | Started: people walk Old Quay's pavements and cross on its zebra crossings (first version), and anonymous walkers use the country roads' verges (docs/COUNTRY_WALKERS.md). More districts not started. A design for many more people at once, with instanced crowds alongside the named residents, is proposed in `docs/CROWD_DESIGN.md` |
| 2 · Old Quay | [Street-level look pass](docs/OLD_QUAY_LOOK_1.md) | On `main` ([#229](https://github.com/joyeechuah/Port-Meridien/pull/229), `7f6288e`): orchard walls, gateway signs, street furniture, a tiled Auto Gallery and evening lighting in the square. Street-lamp pools no longer double on pale pavement ([#236](https://github.com/joyeechuah/Port-Meridien/pull/236), `424fbf0`). The roads and walking routes stay in place. |
| 2 · Old Quay | Redesign the architecture of the other buildings, to match the Harbour Iron Gym | In progress. Asked for by the owner on 22 Dec 2026. Done in the first pass (`js/quay.js`): the town houses and shops of four blocks, the three warehouses (Sail Loft, Tide Works, Blue Keel), the clock tower, the market stalls and the market's paving. Still to do: Harbour Hall in Classic mode, the Auto Gallery, and the street trees. Streets, building plots and walking routes stay in place |
| 3 | Police and a wanted level: patrol cars chase you, and losing them clears it | Done on the island: patrols, one to five stars, chases by car and on foot, fines, losing them, and being caught (step 4). No roadblocks yet |
| 4 | Weapons: pick up guns, shoot on foot, health, being arrested or taken out. One setting controls how violence is shown | Both parts done: the pistol on foot, health, knock-out, arrest, VIOLENCE and FLASHES settings; then the police firing back, officers on foot at three stars and patrol cars at four (working decisions in `docs/STEP4_DECISIONS.md` and `docs/STEP4_PART2_QUESTIONS.md`). More weapons and shooting from vehicles not decided |
| 5 | Life: the people of the city have names and personalities; you talk to them, make friends and enemies, and they remember you. Later: needs, moods, a home to run, a job | Done on the island: talking to the people of Old Quay, friendships, gifts and traits; four needs, moods and wants; skills, sleep and aspirations; the Market Kitchen career, five ranks of paid shifts (`docs/CAREERS.md`); a home to design and furnish (DESIGN HOME), friends over and parties (`docs/FRIENDS_OVER.md`, `docs/PARTIES.md`); friends who ride with you and ask for lifts (working decisions in `docs/LIFE_DESIGN.md`, `docs/LIFE_NEEDS_DESIGN.md` and `docs/LIFE_NEXT_DESIGN.md`). Next not decided |
| 6 | Life 2: a deeper home (rooms, doors, more pieces you use, a home to buy), more careers with work hours, hygiene, and a gym, a park and a café in Old Quay. Chosen by the owner on 17 Dec 2026, ahead of the second district | Step 0 preservation is on `main` ([#249](https://github.com/joyeechuah/Port-Meridien/pull/249), `706e7f3`); the Firestore rules it needs were published on 29 December 2026. Step 1, Hygiene (the fifth need: 3 an hour, a rest or a night's sleep at home washes, Grubby when low, company lifts Social half as much below 25, Fresh above 80), is released (`LIFE2_HYGIENE`, `js/life.js`). Step 2, ten bathroom and fitness pieces with washing and workouts, is built behind its own switch, still off (`LIFE2_PIECES`) until the marker that protects new furniture from old versions of the game, live since 2 January 2027, has been out for a few weeks. Step 3, walls, doors and archways in DESIGN HOME, is built behind a third (`LIFE2_ROOMS`), off too. Step 5, Olive Terrace Park east of Old Quay, has a timed jog, picnics (a friend can join), benches to sit on and people of Old Quay out for a walk, released, on the map and saving nothing (`LIFE2_PARK`, `js/park.js`). Step 4's place, the Harbour Iron Gym in DOCK NINE, is built and you can walk in; its day pass, workouts and Pumped mood are released, are on the map, and save nothing new (`LIFE2_GYM`). Steps 6 and 7, the Boatyard career with its Dock Check shifts and the Lifeguard career with Tide Watch at a tower on the beach by the pier, are released (`LIFE2_CAREERS`, `js/careers.js`). [docs/LIFE_2_PLAN.md](docs/LIFE_2_PLAN.md) |

Character & Wardrobe 2.0 Phase 2.5a begins with isolated Character Foundation assets and previews. The isolated shared appearance builder now supports both bodies and a shirt palette, and the modular wardrobe (six hairstyles, four tops, an overshirt and a bomber, shorts, chinos and a skirt, three pairs of shoes) is checked across 281 animated poses per body by an independent validation suite (`docs/character-validation/`). Milestone 3B, the twelve styles after the first slice, is merged. A look pass on the base character (shaped arms and hands, a narrower walk and a shorter run stride, hands that show when seated, and a more realistic face that blinks) is merged. Foundation hair, bottoms and shoes take their slot colours (#191). Milestone 4 merged on 7 Dec 2026 (#192). The first-drive fitting room previews the final catalogue on a detached outfit draft. The builder recovers from model requests that fail or never arrive, and refuses packs whose skin patches or arm masks don't fit the body. Applying outfits, saving and physical-device profiling are later milestones (`docs/CHARACTER_HANDOVER.md`).

Milestone 5A [character persistence](docs/CHARACTER_PERSISTENCE.md) is merged. Milestone 5B follows Milestone 4 and adds live wardrobe saving and cloud reconciliation. Its plan ([docs/CHARACTER_5B_PLAN.md](docs/CHARACTER_5B_PLAN.md)) is approved. Step 1 merged in [#203](https://github.com/joyeechuah/Port-Meridien/pull/203), adding the local appearance mirror and its recovery on load. Step 2 merged in [#226](https://github.com/joyeechuah/Port-Meridien/pull/226) (`7bea9b3`), including #217’s mirror limits, recoverable ownership transfers, independent progress and appearance choices, and a revision and timestamp check for cloud writes. Blocker 2’s automated quota and cleared-storage boundaries merged in [#237](https://github.com/joyeechuah/Port-Meridien/pull/237) (`1926ef2`); a real-device eviction check is still open. The Wardrobe 2.0 Apply and Reset buttons, with the guest note and the failed-save messages, are built behind a switch that is off in every shipped build (`js/wardrobe.js`, `WARD_APPLY`). Protected publishing is disabled in the shipped client. The Firestore rules have only been tested in the emulator. Apply stays off pending in-world verification and the release checks.

Also playable, outside the steps: PLAY TOGETHER rooms for up to four players, the contract career (`docs/CONTRACT_CAREER.md`), postcards (`docs/POSTCARDS.md`) and the class championships. Six Blender vehicle models for Enhanced Vehicles / Enhanced World are on `main` ([#221](https://github.com/joyeechuah/Port-Meridien/pull/221), `71bd9af`): sports coupé, luxury sedan, SUV, supercar, police cruiser and delivery van (`docs/ASSET_INVENTORY.md`, `tools/blender/README.md`). Every car in the garage now has its own Enhanced body: a hatchback, a muscle coupé and an open roadster joined them, and lamps, bumpers and plates follow each body.

## How the new city arrives (decided 13 Nov 2026)

Jo Yee's decision, after Codex's review showed the first district is too small to hold today's races, contracts and landmarks:

1. **First, the city is built on the island.** The Old Quay waterfront district replaces the island's existing town. The rest of the island stays as it is, so every race, contract and landmark keeps working. This is temporary.
2. **Then the new city is built as its own world**, with its own routes and activities designed for it.
3. **The game ends up with two worlds**: the new city, and the island as a second place to drive.

What this means for the work:

- Step 1's district goes where the island's town is now, not on an empty map.
- Nothing is removed from the island to make room for the city beyond that town.
- Records and ghosts belong to the world and route they were set on. That needs a world id in the save before the second world exists.
- Loading and unloading a world, and travelling between the two, is part of building the second world, not of step 1.

## Before selling the game

Not legal advice: a list of things to check and record.

| Item | State | To do |
| --- | --- | --- |
| Music (the five tracks in `audio/`) | Replaced on 7 December 2026 with five new tracks Jo Yee made for Port Meridien with Google's Flow Music under a Google AI Pro plan (`docs/ASSET_INVENTORY.md`) | Save proof of the plan and its commercial-use terms on the day of release |
| Car names | Made-up makes and models for all 24 cars, approved 13 Nov 2026 (`docs/CAR_NAME_PROPOSAL.md`). Not checked against trademark registers | Search each make and model in the trademark registers of the countries you'll sell in; review the body shapes, lights and badges separately |
| Fonts and three.js | Vendored locally (`fonts/`, `vendor/three.min.js`) with licences (`fonts/OFL.txt`, `vendor/three.LICENSE`) | Keep licences bundled with any downloadable edition |
| Age rating and stores | See `docs/DISTRIBUTION_REVIEW.md` | Decide the first sales channel before building weapons |

## Decisions

- **A new city, arriving in two stages.** See "How the new city arrives" above.
- **Original content only.** No names, places, characters or layouts from other games.
- **Mature violence, behind one setting**, so a no-gore version can ship without rework.
- **A mix of GTA 6 and The Sims 4.** You choose what to do: drive, shoot and go places, and also talk to people and build friendships. See `docs/LIFE_DESIGN.md`.
- **Racing features stay for now** (events, championships, contracts). Whether they belong in this game is decided in step 2.
