# Port Meridien — Next Feature Technical Proposals

> **Status:** Proposal only — awaiting user review and approval before implementation.  
> **Scope:** Grounded in the current `Port-Meridien` codebase (`js/core.js`, `js/world.js`, `js/cars.js`, `js/people.js`, `js/home.js`, `js/homeview.js`, `js/life.js`, `js/play.js`, `js/screens.js`, `js/net.js`).

---

## 1. In-Game Smartphone

### 1.1 Vision & Problem Solved
Port Meridien already implements rich life-sim and open-world systems (`PEOPLE`, `TALK`, `NEEDS`, `WANTS`, `WORK`, `GUEST`, `PARTY`, `RIDE`, Contracts, Explorer Passport, GPS waypoints), but access is currently fragmented across the Pause menu (`#pause`), garage right-side pills (`#gGuest`, `#gParty`, `#gSnack`, `#gPlay`), and physical walk-up proximity prompts. An **in-game smartphone** consolidates social life, jobs, navigation, finances, and notifications into a single diegetic, thumb-friendly interface accessible on foot, parked, or at home.

### 1.2 Existing Codebase Integration Points
| Existing System | File / Symbols | Smartphone Integration |
| --- | --- | --- |
| Residents & Friendships | `js/life.js` (`PEOPLE`, `save.rel`, `relTier`, `birthdays`, `TALK`) | **Contacts** app showing all 16 Old Quay residents, live relationship meter, trait, birthday badge, and quick actions (`Message`, `Invite over`, `Pin on GPS`). |
| Social Invitations | `js/life.js` (`GUEST`, `PARTY`, `guestInvite`, `partyOpen`) | **Invites** & **Messages** apps replace scattered garage pills while keeping existing garage triggers working as shortcuts. |
| Contracts & Market Kitchen | `js/play.js` (`JOBS`, `startJob`, `job`), `js/life.js` (`WORK`) | **Jobs** app lists active delivery contracts, race payouts, and Market Kitchen shift availability with distance and CR reward. |
| Needs, Mood & Wants | `js/life.js` (`NEEDS`, `needsMood`, `WANT_CATALOG`, `save.wants`) | **Today / Activities** app shows the 4 need bars, active mood effect, daily wants progress, and 1-tap reroll. |
| Map & GPS | `js/play.js` (`setGps`, `gpsTarget`, `LANDMARKS`, `QUAY`) | **Maps / Nav** app lets players set GPS routes directly to Market Kitchen, Auto Gallery, Harbour Pier, Home, or a friend's current block. |
| Economy | `js/core.js` (`save.cr`, `save.owned`) | **Wallet** app shows balance, recent earnings/expenses ledger (last 20 transactions), and net worth across cars + home furniture. |
| Notifications | `js/screens.js` (`toast`) | Incoming resident texts, birthday alerts, party RSVPs, and contract timers appear as subtle phone badge counts + optional banner preview. |

### 1.3 UX, Layout & Controls
- **Trigger:** Keyboard `P` (or dedicated compact phone icon chip in `#chips` on touch devices); disabled automatically during active races (`ev`), photo mode (`PHOTO`), or active wanted chases (`WANTED.lvl > 0`, displaying a brief toast `"Too busy to check your phone"`).
- **Presentation:** Bottom-right floating matte-slate handset frame (`310 × 540 px` on desktop; responsive bottom-sheet overlay on narrow portrait phones `<= 420 px` and side-docked compact card on landscape phones `max-height: 440 px`). Does **not** pause ambient world simulation while parked/on-foot (unless player opens settings), preserving GTA/Sims immersion, while automatically blocking walking/steering input behind the phone (`panel` guard in `footUpdate()`, identical to `WORK.panel`).
- **Home Grid (6 core apps + Status Bar):**
  - Status bar: live in-game clock (`save.tod`), zone (`zoneAt()`), mood icon, unread badge.
  - Apps: **Contacts**, **Messages**, **Jobs**, **Nav**, **Wallet**, **Home & Wants**.
- **Accessibility:** Full keyboard navigation (`Arrow` keys, `Enter`, `Escape` to close), `role="dialog"`, `aria-label`, `>= 44 px` touch targets on all app tiles and action rows, respects `prefers-reduced-motion`.

### 1.4 Save Schema & Backwards Compatibility
Add an optional `save.phone` object (defaulted cleanly in `saveTrim()` / `loadSave()` with zero breaking changes to existing local or Firebase cloud saves):
```js
save.phone = {
  unread: 0,
  msgs: [],      // capped at 24 entries: { id, pid, text, tod, read, action? }
  ledger: [],    // capped at 20 entries: { label, delta, tod }
  theme: "slate" // cosmetic wallpaper/accent choice
};
```
Cloud save byte-size impact: `< 2.5 KB` JSON (well within existing `save-limits-logic.spec.js` payload caps).

### 1.5 Architecture, Performance & Testing Plan
- **New classic script:** `js/phone.js` loaded after `js/life.js` and before `js/screens.js` (keeping `index.html` script tags with `?v=dev` and `tests/support/lint.js` load-order verification green).
- **Zero 3D draw-call overhead:** Pure DOM/CSS UI rendered only when `#phone` is open (no WebGL render-to-texture cost on mobile).
- **Testing:** Unit/logic tests (`tests/phone-logic.spec.js`) verifying message caps, ledger integrity, save migration, and race/wanted guards; Playwright layout tests across `320×568`, `390×844`, `844×390`, and `1366×768`.

---

## 2. Expanded Home Customization

### 2.1 Vision & Existing Foundation
Port Meridien already has a solid mezzanine apartment builder in `js/home.js` and `js/homeview.js` (`HOME_ORIGIN`, `HOME_CELL`, `HOME_ITEMS`, `HOME_WALLS`, `HOME_FLOORS`, `homeRect()`, `hvTurn()`, `homeUse()`, `houseClear()`). Expanding this foundation into a richer Sims-style home customization suite dramatically strengthens the life-simulation pillar without rebuilding the house architecture.

### 2.2 Proposed Capabilities

1. **Free-Snap Furniture Placement & Rotation Preview**
   - Upgrade grid placement from coarse integer cells to **half-cell (`0.5 × HOME_CELL`) snapping** with a translucent green/red ghost mesh preview (`valid` vs `blocked` by wall/rail/item) before committing `BUY` or `MOVE`.
   - Add a **MOVE** action alongside `BUY` / `TURN` / `SELL` so players can rearrange owned furniture for free instead of selling at a loss and rebuying.
   - Support **45° diagonal rotation** (`r` in steps of `0..7` for decor/chairs/plants, keeping 90° for flush wall cabinets/beds) with exact oriented-box collision registration in `houseClear()`.

2. **Coordinated Interior Architectural Themes**
   - Expand `HOME_WALLS` and `HOME_FLOORS` into curated **Interior Themes** (one-click preview or mix-and-match):
     - *Meridien Limestone* (warm travertine floor, limewash plaster walls, brushed brass trim)
     - *Old Quay Loft* (herringbone oak flooring, terracotta accent wall, matte charcoal steel)
     - *Coastal Minimalist* (honed terrazzo, sea-salt white plaster, bleached cedar slats)
     - *Midnight Lounge* (smoked walnut, deep slate acoustic paneling, warm amber cove light)
   - Implemented by swapping shared canvas textures/colors on existing mezzanine wall/floor meshes (zero extra draw calls).

3. **Interactive Household Objects**
   - **Wardrobe Mirror (Furniture item):** Walking up to the upstairs wardrobe mirror opens the modernized 360° `#wardrobe` fitting room directly from home — solving a major life-sim gap where players currently only see the wardrobe on first launch!
   - **Espresso / Kitchen Counter:** Restores `+20 Hunger` & `+15 Energy` with cooldown, complementing `homeUse("snack")`.
   - **Vinyl Turntable / Hi-Fi:** Cycles garage/home music tracks (`showroom.mp3`, `cruise.mp3`, procedural lounge) and grants `+15 Fun`.
   - **Framed Photo Wall:** Displays the player's latest Photo Mode capture (`PH`) as an in-world framed canvas print (using in-memory canvas texture, respecting privacy & cloud save size limits).
   - **Interactive Seating & Bed:** Connects directly to `sitDown()` and `needsSleep()` with smooth camera framing.

4. **Lighting Customization (Mobile-Safe Budget)**
   - Allow players to select an apartment lighting preset (`Daylight`, `Golden Hour`, `Warm Candle`, `Coastal Blue`) and place decorative floor/table lamps.
   - **Performance constraint:** To avoid increasing dynamic `PointLight` shader uniform counts (which recompile Three.js shaders and hurt mobile GPUs!), decorative lamps use **emissive shade materials + baked radial glow planes**, while **one** existing mezzanine `PointLight` dynamically tints its color and intensity to match the chosen room lighting mood! Zero extra dynamic lights, zero shader recompilation.

5. **Expanded Decor Catalog**
   - Add 12–16 low-poly procedural catalog items across categories (`Seating`, `Tables`, `Sleep`, `Kitchen`, `Lighting`, `Plants & Rugs`, `Wardrobe & Media`): woven Mediterranean rugs (`y = 0.015`, non-colliding!), potted olive trees, floor lamps, credenzas, bar stools, bookshelves, and wall art — each capped at `<= 150` triangles and sharing instanced/cached materials.

### 2.3 Save Data, Physics & Verification Plan
- **Backwards Compatibility:** Existing `save.home.items` entries (`{ id, x, z, r }`) remain 100% valid; new optional fields (`save.home.theme`, `save.home.lightMood`, half-cell float coordinates) default safely for legacy saves.
- **Collision Integrity:** Non-blocking floor decor (`rugs`, wall art) tagged `walkable: true` so `houseClear()` skips them; all solid items continue pushing the walker and NPC guests cleanly around furniture.
- **Tests:** Extend `tests/home-design.spec.js` and `tests/home-rules.spec.js` to verify free `MOVE`, half-cell collision bounds, wardrobe-at-home roundtrip, lighting mood persistence, and zero extra `PointLight` shader recompilations.

---

## 3. Recommended Delivery Sequence
1. **Milestone A (Home Customization v2):** Free `MOVE`, Wardrobe Mirror at home, Interior Themes, non-blocking rugs/decor, single-light mood presets (~2–3 PRs, low risk).
2. **Milestone B (In-Game Smartphone v1):** `js/phone.js` shell + Contacts, Jobs, Nav, Wallet, and Today/Wants apps wired to existing `js/life.js` & `js/play.js` state (~2 PRs).
3. **Milestone C (Smartphone Messages & Invites):** Contextual resident texts, birthday notifications, and phone-driven Hang Out / Party invitations (~1–2 PRs).
