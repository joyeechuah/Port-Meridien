# Careers

The Market Kitchen in Old Quay is a career with five ranks. Your rank follows the shifts you have finished and your Cooking level, so it needs nothing saved of its own and nothing new for the account to compare.

| Rank | Shifts finished | Cooking level | Pay per shift |
|---|---:|---:|---:|
| Dishwasher | 0 | 0 | 300 CR |
| Prep cook | 3 | 0 | 360 CR |
| Line cook | 8 | 2 | 440 CR |
| Sous chef | 15 | 4 | 540 CR |
| Head chef | 25 | 6 | 660 CR |

Pay is the rank's rate times Cooking's bonus (+3% a level), rounded once. A shift is paid at the rank it was worked at. If finishing it, or the Cooking XP it teaches, reaches the next rank, a PROMOTED notice names the new rank and its pay, and a "Get a promotion" want is completed. The kitchen panel shows your rank and what the next one needs.

## The Boatyard (Life 2, not released yet)

Built behind `LIFE2_CAREERS` (`js/careers.js`), which is off in every shipped build; tests turn it on with `window.__life2Careers`. It is at the boatbuilder's in Old Quay, BLUE KEEL, beside the gym. It uses Handiness and is open from 07:00 to 16:00.

| Rank | Shifts finished | Handiness level | Pay per shift | Faults | Seconds each |
|---|---:|---:|---:|---:|---:|
| Dock Hand | 0 | 0 | 270 CR | 4 | 5 |
| Rigger | 3 | 0 | 330 CR | 5 | 4.5 |
| Hull Tech | 8 | 2 | 410 CR | 5 | 4 |
| Slipway Lead | 15 | 4 | 500 CR | 6 | 3.5 |
| Yard Foreman | 25 | 6 | 610 CR | 6 | 3 |

- **A shift, Dock Check:** a fault shows on a drawing of a boat, and you pick the tool that fixes it: Tighten, Patch or Clear. From Hull Tech some faults must be held for 1.2 s; from Slipway Lead some need two taps.
- **Mistakes** (the wrong tool, or running out of time) never end a shift. It pays 10% extra with none and 5% with one.
- **Pay** is the rank's rate, plus 3% for each Handiness level, times that bonus, rounded once. A shift is paid at the rank it was worked at.
- **Each shift** gives 25 Handiness XP and costs 18 Energy, 8 Hunger, 4 Fun, and 14 Hygiene once Hygiene is on.
- **The wait** between shifts is 80 s, or 120 s if you have stopped the clock by day. A shift begun before closing can be finished.
- **Leaving**, the police or getting hurt ends a shift unpaid, at no cost.
- **One career at a time.** Taking a job leaves the other, which keeps its rank for when you go back.

## The Lifeguard (Life 2, not released yet)

Behind the same switch, at a tower on the sand south of the Harbour Pier (`buildTideTower`, `js/people.js`), about 500 m down the harbour lane from Old Quay. With the switch off there is no tower. It uses Fitness and is open from 08:00 to 18:00.

| Rank | Shifts finished | Fitness level | Pay per shift | Swimmers | Seconds each |
|---|---:|---:|---:|---:|---:|
| Beach Spotter | 0 | 0 | 260 CR | 4 | 5 |
| Shore Guard | 3 | 1 | 340 CR | 5 | 4.5 |
| Surf Rescuer | 8 | 3 | 440 CR | 5 | 3.8 |
| Head Lifeguard | 15 | 5 | 540 CR | 6 | 3.2 |

- **A shift, Tide Watch:** a swimmer is marked on a drawing of the bay, with a two- or three-word cue, and you make the call: Whistle for a rule-breaker, Throw Buoy for someone in trouble, All Clear for a safe swimmer.
- **All Clear** starts at Shore Guard. Every call a rank has comes up at least once a shift.
- **Colours** match the mark to its button for the first two ranks. From Surf Rescuer you go by the words.
- **Each shift** gives 25 Fitness XP and 8 Social, and costs 14 Energy, 8 Hunger, and 6 Hygiene once Hygiene is on.
- **Mistakes, pay, the wait, leaving and closing time** work as at the Boatyard. Nobody drowns: after a wrong call the swimmer gets clear.

## Both new jobs

Both are marked on the map once the switch is on. The wait after a shift holds at every job, the kitchen's included, so going from one to the next doesn't skip it.

They are saved in the Life 2 `careers` record: the job you hold, and each new job's shifts and wait. The wait isn't compared between devices, because it runs down by itself. A job is refused before it begins if the save has no room for it.
