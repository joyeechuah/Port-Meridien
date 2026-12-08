# Fictional car names — approval proposal

13 November 2026, with eight names replaced on 8 December 2026 (below); all 24 CARS entries on main `20fde21`. These are creative proposals, not trademark-cleared names. No code or save IDs changed. Grouped makes give the garage a consistent fictional catalogue.

| Stable internal ID | Current make/model | Class | Proposed make | Proposed model |
| --- | --- | --- | --- | --- |
| `golf` | Volkswagen Golf GTI | A1 | Veltren | Kest 25 |
| `mini` | Mini Cooper S | A1 | Brindle | Pip S |
| `mx5` | Mazda MX-5 | A1 | Aokira | Yuzora 2 |
| `mustang` | Ford Mustang GT | A2 | Rookwell | Rangeback |
| `challenger` | Dodge Challenger SRT8 | A2 | Darrow | Brawler 8 |
| `tt` | Audi TT RS Roadster | A2 | Veltren | Arc 6 |
| `m3` | BMW M3 Competition | A2 | Veltren | Vektor 4 |
| `rrsport` | Range Rover Sport SVR | A3 | Brindle | Moorland |
| `gtr` | Nissan GT-R | A3 | Aokira | Kazan 6 |
| `amggt` | Mercedes-AMG GT R | A3 | Veltren | Strahl R |
| `cayenne` | Porsche Cayenne Turbo GT | A3 | Kessler Vale | Cairn X |
| `viper` | Dodge Viper SRT10 | A4 | Darrow | Fang 10 |
| `vantage` | Aston Martin Vantage F1 Edition | A4 | Wychford | Linden R |
| `dbs` | Aston Martin DBS | A4 | Wychford | Ardley |
| `r8` | Audi R8 V10 | A4 | Veltren | Arc 10 |
| `urus` | Lamborghini Urus | A5 | Orsini Vale | Torra |
| `gt3` | Porsche 911 GT3 RS | A5 | Kessler Vale | Ridge RS |
| `f488` | Ferrari 488 Spider | A5 | Bellora | Ventra S |
| `huracan` | Lamborghini Huracán Performante | A6 | Orsini Vale | Lucciora |
| `mclaren` | McLaren 765LT | A6 | Wychford | Needle LT |
| `apollo` | Gumpert Apollo S | A6 | Kessler Vale | Erzhorn S |
| `ccx` | Koenigsegg CCX | A7 | Kjolvar | Hvarn |
| `sf90` | Ferrari SF90 Stradale | A7 | Bellora | Fulmine H |
| `chiron` | Bugatti Chiron Super Sport | A7 | Valcresse | Lumenne |

## Renamed on 8 December 2026

A web screen by Gemini (web), not a trademark search, found that these names were already in use. The owner approved the replacements, which were screened the same way. Internal IDs, prices, physics, saves, records and ghost laps are unchanged.

| ID | Was | Now | Why the old name went |
| --- | --- | --- | --- |
| `ccx` | Norrvik Skeld | Kjolvar Hvarn | Norrvik is a Swedish car dealership; The Skeld is a map in *Among Us* |
| `chiron` | Montreval Sovereign | Valcresse Lumenne | Montreval is a Geneva club with a luxury brand; Sovereign was a Daimler and Jaguar car |
| `mx5` | Aokira Sora 2 | Aokira Yuzora 2 | Sora 2 is OpenAI's video app |
| `mustang` | Rookwell Outrider | Rookwell Rangeback | Close to the game *Outriders* |
| `huracan` | Orsini Vale Saetta | Orsini Vale Lucciora | A racing game and a fictional racing team |
| `vantage` | Wychford Vesper R | Wychford Linden R | A car in *Car Dealer Simulator* |
| `dbs` | Wychford Regent | Wychford Ardley | The RCR Regent, a real restomod |
| `apollo` | Kessler Vale Anvil S | Kessler Vale Erzhorn S | Anvil Aerospace, a maker in *Star Citizen* |

The research is in `.claude/briefs/gemini-names-crowds-replay.md` and Gemini's follow-up screens of 8 December 2026. None of the new names has been searched in a trademark register; `CAR_TRADEMARK_SEARCH_WORKSHEET.md` still applies to every name before release.

## Application rules

After approval, change display `mk` and `md` only first. Preserve internal IDs, prices, physics, class, ownership, paint/mod keys, records and ghost references. Update visible descriptions, README and display-text assertions together. Do not globally replace strings such as `mini` or `gtr`: they are also stable identifiers.

Review fictional year labels separately; present specifications as game statistics. Review body silhouettes, grilles, lights, badges, plate text and marketing renders as separate assets. Renaming is not a rights-clearance certificate. Search chosen makes and models in target-market trademark registries before commercial adoption; none was cleared by this naming exercise.
