# Non-Claude check of the rule table (8 Dec 2026, second run)

This replaces the first run of the same day, which used the wrong ChatGPT login by mistake. Everything below comes from the new run. The rule table checked is `app/src/rules/table.ts` as it is at commit `3a750ba`.

## What was checked, and by whom

- Checker: OpenAI Codex CLI 0.167.1, model **gpt-6-luna**. Codex reports `provider: openai`, `approval: never`, `sandbox: read-only`, `reasoning effort: high`.
- Account: the owner's personal ChatGPT account. The email in the saved login was checked before the first run. No log-in, log-out or saved setting was changed.
- That folder has no `config.toml`, so Codex ran on its defaults. The default reasoning effort was `none`. I passed `-c model_reasoning_effort=high` on each command, to match the first run. Nothing was saved.
- No model was refused and no usage limit was hit.
- Codex could not read files. Its read-only sandbox on Windows blocked every shell command ("rejected: blocked by policy"), so the first attempts of passes 1 and 3 returned nothing useful. I then pasted the allowed files into each prompt in full. Codex ran in an empty temporary folder, so it could see nothing else. The files came from a clean copy of the tracked files (`git archive HEAD`), checked to have no `.env` file and no `private` folder.
- A Claude model (Opus 5.5, the orchestrator) wrote the prompts, listed the differences, ran the engine and wrote this file. It did not do the checking.

| Pass | What Codex could see | Web | Raw answer |
|---|---|---|---|
| 1. Blind list | `research/regulations.md` and `research/risk-checks.md` only, pasted in. Not `app/`, `SPEC.md` or `DECISIONS.md`. | Yes (4 searches) | `research/non-claude-check/pass1.md` |
| 2. Rulings on the differences | The 14 differences (`pass2-differences.md`), the two research files, pass 1, `table.ts`, `types.ts`, and every source file in `app/src/engine/` (not the tests). Not SPEC or DECISIONS. | Yes (4 searches) | `research/non-claude-check/pass2.md` |
| 3. Worked example by hand | The two research files, `table.ts`, `types.ts`. Not the engine, not the tests. It ran no code. | No | `research/non-claude-check/pass3.md` |

The prompts are in `research/non-claude-check/prompts.md`.

## Rule by rule

"Ours" is `table.ts` (and the engine where it matters). "Codex" is the pass 1 blind list, with the pass 2 ruling where they differed.

| Rule | Ours | Codex | Agree? |
|---|---|---|---|
| Z-FAR floor area ratio | 8 : 1 of plot | 8 : 1 | Yes |
| Z-OSR open space | 4% of total floor area | 4% | Yes |
| Z-GREEN planted share | 50% of the required open space | 50% of "พื้นที่ว่าง"; required or all open space is unsettled | Number yes; base open (D12) |
| Z-BONUS bonus routes | +20% at most in total; affordable ×4; 1 m³ per 50 sq m per 5%; green 5% a level | Same, plus affordable units priced at least 20% below the project average | Numbers yes; one condition not carried (D9) |
| Z-BONUS-PUBLIC | Public buildings only; not offered | Same (×5 open space; 30 sq m a space) | Yes |
| Z-USE-Y10 condo allowed | Any size | Any size | Yes |
| Z-USE-OFFICE | Over 10,000 sq m operating area: 12 m road and 12 m frontage, road on to another road (12 m / 8 m), within 200 m, or 500 m from a platform; continuity and 200 m assumed | Same conditions. Adds: the test is operating area, not floor area; planned road lines count | Table yes; engine no (D2, D3, D4) |
| Z-STATION | From the platform edge | Same | Table yes; engine measures to a station point (D1) |
| Z-L2 / Z-L3 planted strips | 2 m; 3 m / 6 m at 10 m width | Same | Yes |
| R-PLANNED | Setbacks and fire lane from the planned line; frontage and slope use today's width | For the office road test, planned roads count | Partly (D3) |
| B-HR high-rise | 23.00 m or more, to the roof deck | Same | Yes |
| B-XL extra-large | 10,000 sq m or more, total or one floor | Same | Yes |
| B-FRONT frontage | 12 m on a 10 m road; 18 m road above 30,000 sq m; continuity assumed | Same | Yes |
| B-ACCESS | 12 m wide strip to the building | Same | Yes |
| B-FIRE fire lane | 6.00 m, uncovered, all round | Same; counts as open space, planted is unsettled | Yes |
| B-HR-SB | 6.00 m from neighbours and roads, above and below ground | Same; foundations excluded | Yes |
| B-FAR10 | 10 : 1 | Same | Yes |
| B-BASEMENT | No dwellings below ground (MR 33 clause 7 para 2) | Same, and says the risk-checks text that denied it is wrong | Yes |
| B-OPEN-HR (MR 33 cl. 6) | 30% / 10% of plot | Same | Yes |
| B-OPEN-BKK (cl. 52) | 30% / 10% of plot | Same, plus: an office also used as a dwelling takes 30% | Numbers yes (D5) |
| B-OPEN-55 (cl. 33) | 30% / 10% of the largest floor | Same | Yes |
| (open space definition) | No rule: open space = plot minus ground plate | Includes open-air parking and structures up to 1.20 m | Not carried (D6) |
| B-SB-ROAD | <6 m road: 3 m from centre; <10 m: 6 m from centre; 10–20 m: 1/10 of width; >20 m: 2 m; small-house exemption noted | Same | Yes |
| B-SIDE-55 / B-SIDE-BKK | 2 m; 3 m above 9 m (3rd storey in Bangkok); every wall assumed to have openings | Same, plus blank wall 0.50 m, or on the line with consent up to 15 m | Ours stricter (D10) |
| B-AROUND | 1 m up to 15 m; 2 m above | Same | Yes |
| B-WATER | 3 m / 6 m at 10 m; lake or sea 12 m | Same | Yes |
| B-CORNER | 3–8 m roads, under 135°, 4 m legs | Same | Yes |
| B-HEIGHT | Height ≤ 2 × distance to the far side of the nearest road | Same | Yes |
| B-HEIGHT-2 | 60 m spacing, 60 m building | Same | Yes |
| B-HEIGHT-80 | 80 m road, 100 m reach, 12 m access | Same | Yes |
| B-FACADE | >1/8 of perimeter, ≤20 m from road; binds every building on a public road | Same; no high-rise exception. How to measure it on a set-back tower is unclear | Yes; measurement open (D13) |
| B-BACKLOT | Not covered; "6 or 12 m and a 6 m access road" | Adds 1/6 of perimeter and 5 m clear height | Note short (D11) |
| B-SAMEPLOT | One building only | Not listed | No comparison |
| P-PARK | Condo 1 a unit ≥60 sq m, greater of that and 1 per 120 sq m for a large building; office 1 per 60 sq m from 300 sq m | Same, plus "large building" means over 2,000 sq m; bay 2.40 × 5.00 m, aisle 6.00 m | Numbers yes; engine applies 1 per 120 at any size (D7) |
| B-REAR-WALK | 2 m; office status unchecked | Same; office status unclear | Yes |
| (parking in floor area) | Switch, on by default: parking counted in floor area | Strong reading: count it | Yes (Codex misread the engine, D8) |
| N-AREA-HEIGHT | None found | None established | Yes |
| N-RETAIL-2005, N-NOT-MODELLED | Not modelled | Not listed | No comparison |

Count: the table has 39 entries. 34 carry legal numbers or conditions Codex could compare. Codex agreed on every legal number in them. It found no number that is wrong. It raised 14 differences (D1 to D14), all about conditions, measurement or how the engine applies a rule.

## Worked example: 40 m × 50 m plot, 40 m side on one 12 m road, condominium, no bonus, 3.2 m floors

Codex worked it by hand in pass 3. The engine figures come from `evaluate()` run once through a throwaway vitest file, with the default 1.2 m roof allowance and again with none. The file was deleted after the run; `git status` showed no change in `app/`.

| Item | Codex by hand | Engine | Same? |
|---|---|---|---|
| Plot area | 2,000 sq m | 2,000 sq m | Yes |
| Floor area cap | 8 × 2,000 = 16,000 sq m | 16,000 sq m | Yes |
| MR 33 10 : 1 cap | 20,000 sq m; zone cap lower | 20,000 sq m; "zone ratio 8.00 is lower" | Yes |
| Open space, 4% of floor area at the cap | 640 sq m | Design A, 15,940 sq m, needs 638 (4% of 15,940) | Yes |
| Open space, Bangkok and MR 33, 30% of plot | 600 sq m each | 600 sq m | Yes |
| Open space, MR 55, 30% of largest floor | 319.2 sq m on a 1,064 sq m plate | Never binds (plate is 862) | Yes |
| Which governs | 4% of floor area | 4% of floor area (tower); 30% of plot (low-rise) | Yes |
| Planted ground | 50% of 640 = 320 sq m | 319 sq m (design A); 300 (low-rise) | Yes |
| High-rise and extra-large allowed? | Yes, if the road runs on to another road (not given) | Yes; continuity assumed | Yes |
| High-rise setbacks | 6 m on all four edges | 6 m on all four edges | Yes |
| High-rise footprint inside setbacks | 28 × 38 = 1,064 sq m | 1,064 sq m | Yes |
| Low-rise front setback | 1.2 m (1/10 of the 12 m road) | **2 m** (B-AROUND, above 15 m) | **No. Engine right** (see below) |
| Low-rise side and rear setbacks | 3 m | 3 m | Yes |
| Low-rise footprint | 34 × 45.8 = 1,557.2 sq m | 34 × 45 = 1,530 sq m | Follows from the front setback |
| Low-rise above 10,000 sq m becomes extra-large | Yes, then 6 m setbacks | Low-rise stops at 9,999 sq m | Yes |
| Height slope | H = 2 × (12 + y), y = metres behind the road line | Same | Yes |
| Height at the front setback line (y = 6) | 36 m | 36 m | Yes |
| At y = 10 / 20 / 30 / 44 (rear setback line) | 44 / 64 / 84 / 112 m | Same slope; slice areas match | Yes |
| Full 1,064 sq m floors before the slope cuts in | 11 (35.2 m), no roof thickness | 11 with no roof allowance; 10 with the default 1.2 m (floor 11 is 1,058 sq m) | **Explained:** the 1.2 m roof allowance |
| Ground plate after fire lane and planting | 28 × 30 = 840 sq m | 862 sq m (864 with no roof allowance) | **Explained:** Codex drew the 6 m lane with square corners (40 × 42 m). The engine rounds the lane's corners (π × 6²), which frees about 31 sq m, so the plate is about 1.1 m deeper. Check: 2,000 − (28 × 30.8 + 6 × 117.6 + 113.1) ≈ 319 sq m planted, the 319 design A needs. |
| A simple tower | Plate kept at the front line: 11 floors × 840 = 9,240 sq m, slope binds, not extra-large | Design B moves the plate back to let the slope allow more: 17 floors × 790 = 13,430 sq m (18 × 762 with no roof allowance) | **Not compared:** different designs. Both use the same slope and cap. |
| Most floor area | Not given | Design A, stepped: 22 floors, 15,940 sq m, cap binds; low-rise C: 7 floors, 9,800 sq m | Codex gave no figure |

The one real difference is the low-rise front setback. Bangkok clause 55 asks for 2 m clear "all around" a building above 15 m. Codex's own pass 1 states that rule, but in pass 3 it applied it only to the sides. The engine takes the larger of 1.2 m and 2 m at the road edge, which is right.

## Plain lists

### Every disagreement, who I think is right, and whether it changes a result

1. **D1. Station distance.** Codex is right. The plan (clause 37) measures from the platform edge. The table says so too, but the engine (`app/src/engine/env.ts`, `officeUse`) measures from the plot to a station point and says so in its text. Changes a result: yes, the office test near 500 m. Direction depends on where the point lies; a point mid-platform makes the engine stricter. Fix: measure to platform outlines, or flag results within a platform's half-length of 500 m.
2. **D2. Office threshold is operating area, not floor area.** Codex is right on the law. The engine caps total floor area at 10,000 sq m when no road or station qualifies. Operating area is usually smaller than total floor area, so the engine is usually stricter. Changes a result: yes, the office cap on plots that fail the road and station tests. Fix: say "floor area used as a stand-in for operating area" in the rule text, or let the user give the operating share.
3. **D3. Planned roads for the office road test.** Codex is probably right. Plan clause 36 covers widened plan roads and says to use the planned line. R-PLANNED keeps today's width for the office test, by choice ("our cautious reading"). Changes a result: only on a road the plan widens to 12 m or more that is narrower today. The tool is stricter. Owner's call; at least note it in R-PLANNED.
4. **D4. Clause 36(2) continuity and 200 m.** Both partly right. The table names both conditions and marks them assumed. The engine still passes an office on frontage and width alone. Codex also notes the Thai says "จากริมเขตทางนั้น" (from that road's boundary), so the table should name which road edge is meant. Changes a result: an office over 10,000 sq m can show as allowed when it is not. Already flagged; no new error.
5. **D5. Office with dwellings takes 30%.** Codex is right on the text (BKK 52(2)). The tool has no mixed use. No change today; note it in B-OPEN-BKK.
6. **D6. What counts as open space.** Codex is right that open-air parking and low structures can count. The engine counts open space as plot minus ground plate, which is the same idea. Codex's worry (canopies over "open" ground) is about a real drawing, not the table. No change.
7. **D7. 1 per 120 sq m only above 2,000 sq m.** Codex is right. `sellable.ts` (`usableOf`) applies it at any size. Every condo the tool shows on a real plot is far above 2,000 sq m. No change in practice; add the number to P-PARK.
8. **D8. Parking in floor area.** Codex is wrong about the engine. With `countParking` on (the default), parking is part of the floor area within the cap. Design A's 15,940 sq m includes 4,320 sq m of parking, and sellable = (15,940 − 4,320) × 0.75 = 8,715. Codex and our reading agree on the law. No change.
9. **D9. Affordable bonus price condition.** Codex is right that the plan sets a price at least 20% below the average. The table omits it. The bonus row already says conditions are not checked. Changes a result only if a user picks the route without meeting it. Add the condition to Z-BONUS's text.
10. **D10. Blank walls.** Codex is right; the table is stricter by choice. It only matters for low-rise designs. No fix needed.
11. **D11. Back-lot note.** Codex is right that the note is short (1/6 of the perimeter, 5 m clear height). The tool does not cover back lots. Add both to the B-BACKLOT note.
12. **D12. Planted share base.** Unsettled, as before. If the base is all open space provided, the tool needs more planted ground than it shows. Not new; the owner should seek a ruling.
13. **D13. How to measure the road-facing line on a tower.** Unsettled. The engine tests it on the ground plate. Not new.
14. **D14. Bonus conditions not checked.** Codex is right that the engine trusts the bonus the user picks. This is how the input is meant to work, and the row says "not checked". No change; the wording is already there.
15. **Worked example, low-rise front setback.** Codex (pass 3) is wrong; the engine is right (see above). No change.

### What should change (left to the owner; nothing was changed)

- `app/src/engine/env.ts` `officeUse`: measure the 500 m to the platform edge, not a station point (D1).
- `table.ts` `Z-USE-OFFICE`: say the engine uses total floor area in place of operating area (D2), and name the road edge the 200 m is measured from (D4).
- `table.ts` `R-PLANNED`: note that plan clause 36 lets a planned width count for the office road test, and that the tool does not use it (D3).
- `table.ts` `P-PARK`: give "large building" as over 2,000 sq m; `sellable.ts` could apply 1 per 120 sq m only above it (D7).
- `table.ts` `Z-BONUS`: add the 20%-below-average price condition (D9).
- `table.ts` `B-OPEN-BKK`: note that an office with any dwelling takes 30% (D5).
- `table.ts` `B-BACKLOT`: add 1/6 of the perimeter and 5 m clear height (D11).

### Where Codex was wrong or weak

- D8: it said parking never enters the modelled floor area. It does, with the switch on.
- Pass 3: it left out the 2 m all-round rule at the road edge of the low-rise, though its own pass 1 lists it.
- Several pass 2 links to bsa.or.th have broken percent-encoding (Thai letters mixed into the codes) and will not open. The clause numbers and Thai quotes match the research files. The ASA and lawplayer links are well formed.
- Pass 1 did 4 web searches and pass 2 did 4. Pass 1 says it confirmed the clause readings online but gives no second source for FAR 8 / OSR 4% beyond the plan PDF.

### Changes since the first run, now confirmed

- The basement dwelling ban (B-BASEMENT) is back. Codex independently quotes clause 7's second paragraph and agrees.
- The office rule now carries clause 36(2). Codex agrees on the conditions.
- The lake or sea 12 m, the rear walkway, the 300 sq m office parking start and the small-house exemption are now in the table. Codex agrees with each.
- B-FACADE: the first run's Codex argued towers were exempt. This run's Codex finds no exemption, which matches the table.

## What this check does not cover

- The engine's geometry beyond one rectangle: corner plots, two roads, splayed or flag-shaped plots, waterways, planned road lines, offices. Only a condo on a rectangle was computed both ways.
- The design search (designs A to D, push). Codex gave no floor count for a stepped design to compare with.
- Units, sellable area and the UI.
- The zone boundary, station data, road widths and other baked site data.
- Laws the research files do not list: EIA thresholds, fire code, energy code, the Condominium Act, airport height surfaces.
- Codex saw the files pasted in, not as a folder. It could not search inside them or open anything else.
- Codex is one model from one other family, run once per pass. It is a second opinion, not a legal review.
