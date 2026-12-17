# Milestone 6: Life 2 plan

**Status: proposed, for the owner's approval.** On 17 December 2026 the owner chose Life 2 as Milestone 6, ahead of the second district (roadmap step 2), and approved eight design answers (below). The design draft came from Gemini Web; this plan checks it against the code and turns it into steps. Nothing here is built yet.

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

Ordered so each step is playable on its own and ships behind no switch (they add to the game; none changes a saved look or the cloud protocol).

| Step | What | Who | Notes |
| --- | --- | --- | --- |
| 1 | **Hygiene**, the fifth need | Claude Code | `NEED_ORDER` and its save field; pacing for a 12-minute day (about one shower a day); soft effects only (lower social gains below 25, a "Fresh" mood above 80). Existing saves start at 80 |
| 2 | **Bathroom and fitness pieces**, about 10 | Claude Code (rules), Antigravity (models) | Shower, sink, toilet, bath; treadmill, weight bench, yoga mat; each with an action. Reuse `homeItem` and its effect hook |
| 3 | **Rooms**: interior walls and doors in DESIGN HOME | Claude Code | Tap two grid points for a straight wall along the 0.5 m grid; tap a wall to make it a door or archway; erase and undo. Walls are one shared module, merged by finish (budget: **+2 draw calls** for any layout). Per-room finishes come after the first version works on a phone |
| 4 | **Harbour Iron Gym** in a harbour warehouse | Antigravity (place and look), Claude Code (actions) | Day pass; fitness XP, energy and hygiene cost, a "Pumped" mood (faster sprint) |
| 5 | **Olive Terrace Park** | Antigravity, Claude Code | A jogging loop, benches, picnics, residents passing through. It must not overlap #243's villas and gardens or the country walkers' verges; the clearance test in `tests/old-quay-look.spec.js` covers it |
| 6 | **Boatyard career** | Claude Code, Codex (tests) | Five ranks; the "Dock Check" mini-game; a daily window (07:00–16:00) |
| 7 | **Lifeguard career** | Claude Code, Codex (tests) | Four ranks; "Bay Watch"; 08:00–18:00 |
| 8 | **Quay Loft**, the first home to buy | Claude Code, Antigravity | One storey; trade-in of the mezzanine; furniture kept in storage when it doesn't fit |
| 9 | **Creativity** skill and its first pieces | Claude Code | Easel and guitar |

**Pay:** the new jobs top out at 650–790 CR in Gemini's draft, above the Market Kitchen's 660. Step 6 sets all careers' pay together so no job is simply better; car and home prices are checked at the same time.

## Release 2 and later

Release 2: Courtyard Townhouse and Orchard Villa; the remaining pieces of the draft (about 30); per-room finishes and room labels; Café Soleil; the Gazette career; park events; new aspirations. Later: owning several homes, roommates and sleepovers, an Auto Gallery mechanic job, beach club.

## Save changes (need agreement before code)

Under the owner's rule, save changes need the agents' agreement before implementation. Release 1 adds:

| Field | Shape | For an existing save |
| --- | --- | --- |
| `needs.hygiene` | 0–100 | 80 |
| `home.walls` | list of `{x, z, dir, len, kind}` in cells, `kind` wall, door or arch | empty |
| `home.homeId` | `"mezzanine"` or `"loft"` | `"mezzanine"` |
| `home.stored` | pieces in storage | empty |
| `skills.creativity` | as the other skills | 0 |
| `work` (today the Market Kitchen's record) | a record per job (`rank`, `shifts`, `lastDay`) and the active job | the current record becomes the Market Kitchen's, active |

Each is added with a default when missing and keeps unknown fields, so an older build can still load the save. Codex reviews these before step 1 is merged.

## Budgets

- Any home layout: at most **+2 draw calls** for walls and doors; furniture keeps its merged mesh per piece.
- New places (gym, park): within the existing Old Quay draw-call test (≤ +10% and the Classic ceiling of 381), checked by Antigravity with the 5-round benchmark used for #243.
- New models: within the scenery budget (under 400 KB and 12,000 triangles each).

## Tests

Each step adds tests that fail before it: needs pacing over a simulated day; wall placement on touch at 390 × 844; save round trips with and without the new fields; shift windows and promotions; clearance and draw calls for new places.
