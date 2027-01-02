# Milestone 6: Life 2 plan

**Status: approved by the owner, and being built. Save changes agreed with Codex (with changes, below).** Step 4, the gym's workouts, step 5, the park, and steps 6 and 7, the Boatyard and Lifeguard careers, are released. Steps 1 to 3 are built and switched off; what each switch waits for is in [RULES_RELEASE.md](RULES_RELEASE.md#what-this-release-allows); the [roadmap](../ROADMAP.md) has the current state of each step. On 17 December 2026 the owner chose Life 2 as Milestone 6, ahead of the second district (roadmap step 2), and approved eight design answers (below). The design draft came from Gemini Web; this plan checks it against the code and turns it into steps.

## Decisions already made (owner, 17 Dec 2026)

| Question | Decision |
| --- | --- |
| Storeys | One-storey homes only; no stairs |
| Homes | One home at a time; buying another trades the old one in |
| Gym "body" effect | Gameplay only (stamina, sprinting); no change to the character's shape |
| Third place to go | Café Soleil, after the gym and the park |
| Jobs | Boatyard and Lifeguard first; the Gazette in release 2 |
| Work hours | A daily window; no shift outside it; never fired |
| Aspirations | Unchanged until release 2 adds new ones |
| Day length | About 12 real minutes (an in-game hour is 30 s, `NEED_HOUR` in `js/life.js`) |

## What exists now (checked in the code, `main` at 1721b9a)

- **Home** (`js/home.js`, `js/homeview.js`): one mezzanine above the garage, a grid of 42 × 21 cells of 0.5 m (`HOME_COLS`, `HOME_ROWS`, `HOME_CELL`), up to 60 pieces (`HOME_CAP`), one wall finish and one floor for the whole flat (`HOME_WALLS`, `HOME_FLOORS`), 24 pieces (`HOME_ITEMS`) of which only beds (`rest`), fridges (`snack`) and TV/computer (`play`) do something; the rest add comfort. DESIGN HOME is an overhead editor.
- **Needs** (`js/life.js`): energy, hunger, fun, social (`NEED_ORDER`).
- **Skills** (`SKILL_RATE`, `js/core.js`): driving, cooking, charisma, fitness (walking and running), photography, handiness (car repairs). Gemini's draft treated fitness and handiness as new; only **creativity** is new.
- **Careers** (`js/work.js`, `docs/CAREERS.md`): the Market Kitchen, five ranks, 300–660 CR a shift, plus driving contracts (`js/progress.js`).
- **Town:** Old Quay (look passes 1 and 2), with villas and garden plots now outside the walls (#243). No gym, park or usable café.

## Release 1

Ordered so each step is playable on its own. Step 0 (save preservation, above) comes first; nothing writes Life 2 data until it is live.

| Step | What | Who | Notes |
| --- | --- | --- | --- |
| 0 | **Save preservation** | Codex | Carry existing extensions through local and cloud saves. Require the independent cloud writer guard before enabling any Life 2 writer. |
| 1 | **Hygiene**, the fifth need | Claude Code | `NEED_ORDER` and its save field; pacing for a 12-minute day (about one shower a day); soft effects only (lower social gains below 25, a "Fresh" mood above 80). Existing saves start at 80. **Released** on 2 Jan 2027: a rest or a night's sleep at home washes, and REST names whichever of energy and hygiene is lower |
| 2 | **Bathroom and fitness pieces**, about 10 | Claude Code (rules), Antigravity (models) | Shower, sink, toilet, bath; treadmill, weight bench, yoga mat; each with an action. Reuse `homeItem` and its effect hook. **Built, switched off:** see "Step 2 as built" |
| 3 | **Rooms**: interior walls and doors in DESIGN HOME | Claude Code | Tap two grid points for a straight wall along the 0.5 m grid; tap a wall to make it a door or archway; erase and undo. Walls are one shared module, merged by finish (budget: **+2 draw calls** for any layout). Per-room finishes come after the first version works on a phone. **Built, switched off:** see "Step 3 as built" |
| 4 | **Harbour Iron Gym** in a harbour warehouse | Antigravity (place and look), Claude Code (actions) | Day pass; fitness XP, energy and hygiene cost, a "Pumped" mood (faster sprint). The owner chose Concept A (boxing ring in the middle) in DOCK NINE on 22 Dec 2026. **The place is built**, outside and in, by Claude Code (`buildIronGym` and `gymInside`, `js/world.js`; tests in `tests/iron-gym.spec.js`). **The day pass, workouts and mood are released** ([as built](#step-4-as-built)) |
| 5 | **Olive Terrace Park** | Antigravity, Claude Code | A jogging loop, benches, picnics, residents passing through. It must not overlap #243's villas and gardens or the country walkers' verges; the clearance test in `tests/old-quay-look.spec.js` covers it. **The place is built** (look and layout, `buildOliveTerracePark`, `js/world.js`; pictures in `docs/images/olive-terrace-park/`): `QUAY.park` holds the loop, benches and picnic tables. **The jog, picnics, benches and residents out for a walk are released** ([as built](#step-5-as-built)) |
| 6 | **Boatyard career** | Claude Code, Codex (tests) | Five ranks; the "Dock Check" mini-game; a daily window (07:00–16:00). **Released** on 29 Dec 2026 ([docs/CAREERS.md](CAREERS.md#the-boatyard)) |
| 7 | **Lifeguard career** | Claude Code, Codex (tests) | Four ranks; "Tide Watch" (renamed by the owner, 28 Dec 2026, from "Bay Watch"); 08:00–18:00. **Released** on 29 Dec 2026 ([docs/CAREERS.md](CAREERS.md#the-lifeguard)) |
| 8 | **Quay Loft**, the first home to buy | Claude Code, Antigravity | One storey; trade-in of the mezzanine; furniture kept in storage when it doesn't fit |
| 9 | **Creativity** skill and its first pieces | Claude Code | Easel and guitar |

**Pay:** the new jobs top out at 650–790 CR in Gemini's draft, above the Market Kitchen's 660. Step 6 sets all careers' pay together so no job is simply better; car and home prices are checked at the same time.

## Release 2 and later

Release 2: Courtyard Townhouse and Orchard Villa; the remaining pieces of the draft (about 30); per-room finishes and room labels; Café Soleil; the Gazette career; park events; new aspirations. Later: owning several homes, roommates and sleepovers, an Auto Gallery mechanic job, beach club.

## Save changes (agreed with Codex, 17 Dec 2026)

Codex reviewed these on #248 ([comment](https://github.com/joyeechuah/Port-Meridien/pull/248#issuecomment-7805053573)) and agreed with changes. The changes are below.

**Older builds drop unknown data.** The loader keeps only the keys it knows, and the cleaners (`needsClean`, `skillsClean`, `workClean` in `js/core.js`, `homeClean` in `js/home.js`) rebuild each record from the fields they know, before every full or lite write. A build without Life 2 that opens a Life 2 save loads it but loses the new data the next time it saves. So:

- **Step 0 (before step 1).** Preserve bounded JSON from the root, needs, skills, work and home in full, lite and cloud saves. Allow eight levels and 32 KiB of UTF-8 extension data, 128 wall segments, 512 cells and 60 placed plus stored pieces combined. Keep extended homes intact and read-only. Normalize defaults and ordering only for comparisons.
- Each guest or account has a separate local copy with pending and committed records. Match the main receipt and dependent progress before recovery. Inconsistent records block saving, unless Hygiene is all the Life 2 data there is: a tab older than this step drops it and plays on, and that progress is kept (`lifeRecover`, `js/core.js`). Clearing site storage removes these copies too.
- **Release gate.** Deploy the reviewed Firestore rules only after separate owner approval. A protected document requires life2Guard equal to 1 and life2WriterRev equal to each new revision, independently of the appearance proof. Rules cannot validate the opaque save string. Old unguarded documents remain vulnerable until upgraded. Verify rollout before enabling any feature writer. This step creates no Life 2 gameplay data.
- **Defaults stay off disk.** A missing field means its default; the save doesn't gain the field until it changes. That keeps the golden save-bytes tests (`tests/save-char2-logic.spec.js`: fresh, legacy and v3 ghost hashes) unchanged. Any rebaseline needs the owner's and both agents' approval.

| Field | Decision |
| --- | --- |
| `needs.hygiene` | 0–100, default 80. Update `needsClean`, `needsCommit`, `NEED_ORDER`, and migrate the old `needsKey` used by cloud sync |
| `home.walls` | A bounded list (a limit on segments and on total cells). Integer cell coordinates, direction, length and kind (wall, door, arch) validated, and every segment inside the home's footprint |
| `home.homeId` | `"mezzanine"` (default) or `"loft"`. The home's floor plan is chosen **before** pieces are validated or refunded |
| `home.stored` | Pieces in storage share the 60-piece cap with placed pieces. A trade-in can't refund the same piece twice |
| `skills.creativity` | Default 0; registered in `SKILL_RATE` and `skillsClean` |
| `work` | **Unchanged** (the Market Kitchen's v1 record: `completed`, `cool`; its rank still comes from shifts and cooking) |
| `careers` (new) | A separate versioned record: the active job, and per new job its shifts, cooldown and last day worked |

**Cloud.** `clPayload` already carries whole records. Before step 1: check the worst case (a full home, all walls, every career) stays under the 900,000-byte limit; make absent defaults and unordered lists compare equal under `clCanon`; update `homeProgress`, `clProg`, `clFresh` and per-job cooldown and day reconciliation.

## Budgets

- Any home layout: at most **+2 draw calls** for walls and doors; furniture keeps its merged mesh per piece.
- New places (gym, park): within the existing Old Quay draw-call test (≤ +10% and the Classic ceiling of 381), checked by Antigravity with the 5-round benchmark used for #243.
- New models: within the scenery budget (under 400 KB and 12,000 triangles each).

## Tests

Each step adds tests that fail before it: needs pacing over a simulated day; wall placement on touch at 390 × 844; save round trips with and without the new fields; shift windows and promotions; clearance and draw calls for new places.

## Step 2 as built

Behind `LIFE2_PIECES` (`window.__life2Pieces`, `js/life.js`), off in every shipped build. The five bathroom pieces need `LIFE2_HYGIENE` as well, since Hygiene is what they're for.

| Piece (saved ID) | Price | What it does |
|---|---|---|
| Walk-in shower (`shower`) | 1,800 | Hygiene to 100 |
| Soaking tub (`tub`) | 2,600 | Hygiene to 100; the most comfort of the ten |
| Washbasin and mirror (`washbasin`) | 900 | Hygiene to 75 at most |
| Toilet (`toilet`), towel ladder (`towels`) | 480, 240 | Comfort only |
| Treadmill (`treadmill`) | 2,200 | Fitness +10 for 15 energy |
| Exercise bike (`bike`) | 1,500 | Fitness +9 for 13 energy |
| Weight bench (`weights`) | 1,800 | Fitness +12 for 18 energy |
| Dumbbell rack (`dumbbells`) | 720 | Fitness +8 for 12 energy |
| Yoga mat (`yoga-mat`) | 200 | Fitness +5 and fun +5 for 6 energy |

- A workout also costs 6 hunger and 12 hygiene. There's a minute between workouts, kept for the visit and not saved.
- With both switches on, a rest at home washes you to 50 rather than 100, so a shower is worth buying.
- **Saves:** the ten IDs are always in the catalogue, because `homeClean` drops a piece it doesn't know. A build from before step 2 drops them too, and its next backup wiped them from the account without a refund, even with the Life 2 guard on ([Codex's test on #267](https://github.com/joyeechuah/Port-Meridien/pull/267#issuecomment-7987885819)). The first of these pieces now puts a **marker** in the home, `home.kit: 1`, and the whole home into the Life 2 record, as walls do. Builds since 18 December 2026 keep such a home and lock it (checked on `706e7f3` and `6d771cf`). The marker stays when the last piece is sold, and isn't progress to choose between. A new kind of piece joins `HOME_KIT_GROUPS` (`js/home.js`). The "which save?" screen shows how much furniture each home has.
- **When they go on sale:** the owner chose this on 2 January 2027 over a second guard in the Firestore rules. It leaves two cases, both needing a tab that hasn't been reloaded for weeks: one from before 18 December, and one from before the marker where the player also picks KEEP THIS DEVICE'S. So **the switches stay off for a few weeks after the marker goes live**, until the owner says otherwise.

## Step 3 as built

Behind `LIFE2_ROOMS` (`window.__life2Rooms`, `js/life.js`), off in every shipped build. On, DESIGN HOME has a WALLS & DOORS tab with four tools: Wall, Door, Archway and Remove.

- **Building:** two taps make a wall along the half-metre grid, or one drag. The next wall starts where the last one ended, until STOP or a tap on the same point. A finger is drawn to the lines of nearby walls, corners and the sides of the room, since it covers about two squares on a phone. A mouse, the arrow keys with the gold button, or a controller's left stick work too.
- **Doors and archways** (1 m and 1.5 m) go into the wall tapped, at the nearest place that works, and keep a metre clear on both sides. Remove turns one back into wall; on a wall it takes out the stretch as far as the next corners. A door stands open flat against the wall beside it, on the side with room for it (`homeDoorLeaves`); with no room, it slides into the wall.
- **Walls are free**, like the finishes, and take the room's wall colour. UNDO goes back ten changes.
- **Kept clear:** the railing and three rows behind it, so there is always a way along the front, and the top of the stairs. A wall can't cut through furniture, and furniture can't stand across a wall or in a doorway.
- **A closed-off part is allowed**, with a message that it has no way in. You can't be shut in one: the garage screen never needs a door.
- **On foot** walls stop you and the camera, and furniture or a friend on the other side of one can't be used through it.
- **Drawing:** one mesh for any layout, so one draw and its shadow. In the design view it is cut off at knee height. Every side of a wall takes the back wall's light, so the paint matches, and walls and the floor run on to the back wall.
- **On a phone held sideways** the panel stands at the left of the room; a grid square is about 10 pixels at 844x390. The panel's message always keeps two lines, so the room doesn't move as you build.

**Saves** use the agreed `home.walls`, inside the Life 2 record from step 0. A home that has never had a wall doesn't gain the field. Once it has had one the field stays, even empty, because an account under the Life 2 guard only takes a save with the same fields. The whole home (furniture too) is then in the record, so a build that has step 0 but not this one keeps it as it is, locked, instead of dropping the walls. This build locks a home the same way if it holds anything these rules couldn't have made: a loft, pieces in storage, another kind of wall, or a detail it doesn't know.

**Not in this version:** a finish for each room, room labels, windows, and guests walking from room to room. Guests appear at a seat or by the railing, whichever room that is in.

## Step 4 as built

Released on 29 December 2026, with a mark on the map. `LIFE2_GYM` (`js/life.js`) can still turn it off, and tests do so with `window.__life2Gym = false`. Off, the gym is a place to look round.

- **Day pass:** 60 CR at the desk, for 720 s of the needs' clock (one day of play). Without one, the desk's prompt shows from the door and the machines send you there.
- **Workouts:** five seconds at a machine, posed on it, with a barbell, dumbbells or the rower's handle in hand. Walking, turning, the police or getting hurt ends one early, free. A minute's wait between them, shared with the pieces at home.

| Machine | Fitness XP | Energy | Fun |
|---|---:|---:|---:|
| Squat rack | 14 | -20 | |
| Bench press | 13 | -18 | |
| Rower | 12 | -16 | |
| Boxing ring | 12 | -18 | +8 |
| Heavy bag | 11 | -15 | +5 |
| Dumbbells | 10 | -14 | |

  Each also costs 6 Hunger and 12 Hygiene.
- **Pumped:** for five minutes you run 20% faster, unless a low need or the police come first. Skills grow at their usual rate. At Fitness level 10 a workout still gives the mood.
- **Saves:** nothing new. The pass, the wait and the mood last for the visit; only credits and Fitness change, in fields every build already has. So this step doesn't wait for the Firestore rules.
- **Poses:** `GYM_POSE` places the hips and feet, and the knees follow. The Classic figure and the skinned characters share it; the skinned ones have their limb bones turned after the Idle clip and put back before its next step.

Tests: `tests/life2-gym.spec.js`.

## Step 5 as built

From the design the owner approved on 28 December 2026, with its corrections. `LIFE2_PARK` (`js/park.js`) can turn it off, and tests do so with `window.__life2Park = false`. Off, the park is a place to walk round. Nothing is saved: lap times and what has paid out today last for the visit, on the needs' clock (a day is 720 s).

| | How it works | Gives | Costs |
|---|---|---|---|
| Jog | Between the two posts by the way in. Three seconds to get set, then once round the loop (283 m) past nine points in order, either way | Fitness +6, or +10 in 65 s or less, twice a day; fun +10 | 8 energy, 10 hygiene |
| Picnic | At any of the six tables, 15 s; from 5 s you can pack up and keep all of it | Hunger +45, energy +20, fun +15 | 45 CR |
| Picnic with a friend | The friend walking with you sits opposite | The same with fun +20 and Social +35; Charisma +15 once a day | 80 CR |
| Benches | As the fountain's; ten seconds from 18:30 to 19:30 is "golden hour", once a day | Energy +3 every 5 s, up to +15; golden hour energy +15 and fun +15 | |
| Painted pebble | On one bench, from 14:00 to 17:00, once a day | Fun +8 and a line from someone in town | |

- **Ending early:** leaving the park, a car, a seat, the police or getting hurt ends a jog, and so do three minutes. The police or getting hurt end a picnic. Neither costs anything.
- **Meals:** a picnic and the Market Kitchen's meal share one 30 s wait.
- **Residents:** while you're there, three of Old Quay's walkers (two on a phone) stroll the loop, and go back to town once you've left. They're the town's own, so there are no extra models, and they come and go only out of your sight.
- **Friends:** ask one you meet there to "Walk with me", wherever your car is, or ask for a ride elsewhere: if you get out beside the park they come along. There they have no 90 s limit, a lift they wanted waits for you both, and when you part they stroll on from where they stand. Getting out anywhere else, they still go their own way.
- **Changes from the draft:** the start is by the way in, not by the olive court, so you meet it first. Nine points replace four, which let you cut the corners. Golden hour uses the park's own lanterns, with no extra lights or chimes.
