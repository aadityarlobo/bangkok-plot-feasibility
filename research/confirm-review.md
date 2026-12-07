# Confirm review after the fix batch, 7 Dec 2026

Tested HEAD d8f26c3 (clean tree). The :5183 dev server was down, so I built it and served it with `vite preview` on :4397, which is now stopped. The 3D runs used headless Chromium on the real GPU (`--use-angle=d3d11`). The engine ran under vitest on a copy of `src`. No project source was edited.

## Verdict

**No, not yet ready for judges who will try to break it. Two blocking items, both quick to reproduce:**
1. **Copy link and reopen gives different numbers.** On a plot drawn by clicking, the reopened case shows plot 3,444.8 instead of 3,444.9 sq m and floor area 27,558 instead of 27,559. A judge comparing the shared link with their screen sees the answer change.
2. **The floor area cap is not always 8 × the displayed plot area, rounded down.** A 25 × 50 m plot shows 1,250 sq m and a cap of 9,999 sq m, where 8 × 1,250 = 10,000. Random plots are off by 1 sq m in either direction, for example 477 → 3,815 and 3,261 → 26,087.

Everything else that blocked earlier is fixed:
- The 3D visibility, map and panel contradictions, the print summary, the push round-trip and offered designs failing their own checklist.
- In 389 random offered designs, none fails a checklist row, and the displayed ratio is always correct.

One more item is close to blocking. A design card can name a different limit from the headline. C, with 5 floors at 16.0 m, says "Stops at the low-rise height." while the headline says the 9,999 sq m low-rise floor area limit is reached.

## Re-test table

| Item | Status | What I saw |
|---|---|---|
| BT1 width field shows a different value | FIXED | 9.99 shows 9.99 and 9.95 shows 9.95. Towers refused at 9.99 and offered at 10. |
| BT2 limit sentence blames the slope | FIXED | Sentences now name the real limit: road-facing line, planted ground, open space, 23 m ceiling, or minimum plate. Only the governing road is listed on corner plots. |
| BT3 offered design fails its own checklist | FIXED | On the 12-corner plot, C passes (1 floor, 9,999 sq m). In 200 random plots, 0 of 389 offered designs fail. |
| BT4 push with no change fails open space | FIXED | Worked example, rect40 on a 15 m road and rect60 on a 20 m road: push(0, 1) is identical for A to D. C with −6 floors passes. In the UI, +1 then −1 matches the offered design. |
| BT5 speed | PARTLY | Worked example 19–62 ms, 12-corner plot 121–132 ms, 30-corner plot 216–274 ms (was 1,876 ms). Random plots max 122 ms. Still over the 20 ms per frame target on complex plots. |
| BT6 plates exactly 8 m wide dropped | FIXED | 14.00 m plot: C is 7 × 192 sq m. L with 20 m arms: tower footprint 712 sq m. |
| BT7 FAR not from displayed totals | FIXED for FAR, NOT FIXED for the cap | FAR is right in every case (5,648 / 1,253.5 → 4.50). The cap still comes from the unrounded area (see blocking item 2). |
| BT8 tower-track design that is neither high-rise nor extra-large | FIXED (on my approximation of the input) | A is 38.4 m, High-rise. |
| BT9 planned width 70 accepted | FIXED | Inline message "Enter a number from 2 to 60 m." |
| BT10 duplicate React key | FIXED | No console errors with every edge a user road. |
| BT11 near-duplicate corners from a link not merged | FIXED | Merged to 5 corners and a result is shown. |
| BT12 hexadecimal input accepted | FIXED | `0x3` refused with "Enter a plain number, such as 12.5." |
| BT13 mid-drag greyed result | NOT RE-TESTED | Out of time. |
| DR1 designs B, C, D invisible | FIXED | On the GPU, in light and dark, B, C and D are each clearly drawn in "Both". |
| DR2 Draw at city zoom | FIXED | Zoomed out, the bar says "Zoom in to a street to place corners" and Finish is disabled. Draw starts at street zoom. The 50,000 sq m limit was not tried. |
| DR3 light-mode separation | FIXED | Grey neighbours, white design with floor lines, faint envelope. No road label over the result in the shots taken. |
| DR4 right panel 6,440 px and in the wrong order | FIXED (mostly) | Now 2,015 px. Order is designs, map chips, checklist, floor table (own 246 px scroll box), rules (other track collapsed), compare, push, share. The whole panel still scrolls. |
| DR5 print summary | FIXED, with residue | Title, date, figures, plan, section and checklist on page 1, readable size, no URL. Remaining: rule source 6 prints an internal file name "(risk-checks.md check 3)"; the licence process note still prints; "Open space ratio: Limits this plot" is shown for A, which keeps 1,099 sq m against 600 required. |
| DR6 failing pushed floors look normal | FIXED | Red floors and the label "Floors 1, 22 to 25: fails floor area, height slope, planted ground". |
| DR7 map label after typing a width | FIXED | The label reads "Sukhumvit Soi 49, 8.0 m, typed". |
| DR8 rule chips change little | FIXED | Each chip dims the rest and draws a labelled region with numbers. |
| DR9 yellow overused, red non-failure tags | FIXED (by eye) | Ink-filled segments, neutral verification text in Sources, family-hue "Limits this plot". Not measured exhaustively. |
| DR10 error states contradict each other | FIXED | Crossed outline: "No result / The outline crosses itself." Outside the zone: the zone error alone, first. |
| DR11 tower copy doubled | FIXED | One line and "A, B: tower not allowed". "an 8 m road". The line is still about 30 words. |
| DR18 loading and first load | FIXED | No "unknown date", Draw and Load disabled during load, "1.5 MB" progress, right panel hidden before a plot exists. |
| Rule family, then a different design | FIXED | The map switches to C's regions: 3.00 / 2.50 m setbacks, 35.0 m limit, "cap 9,999 not reached", open ground 570. |
| Floor plates drawn = floor rows | FIXED | Equal for every design counted: quad A 19, B 15, C 5, D 4; L C 7, D 7; pushes 24 and 12. |

## New defects, ranked

1. **The link does not reproduce the case (blocking).**
   - Steps: Draw plot, click the four corners (525,210), (620,225), (590,420), (478,400) in 2D at 1440 × 900, then Enter. Set edge 4 to Public road at 12 m, select A, Copy link, and open it in a fresh context.
   - Result: plot 3,444.9 → 3,444.8 sq m, floor area 27,559 → 27,558, sellable 15,044 → 15,043.
   - The L plot does it too: 2,075.1 → 2,075.2 sq m.
   - Cause: corner coordinates are quantised too coarsely in the link (`p=` integers). Either store more precision, or snap the drawn corners to the link grid before evaluating, so both paths show the same numbers.
2. **The cap is not 8 × the displayed plot area, rounded down (blocking for an analyst judge).**
   - Engine: `rect(25,50)` on a 14 m road gives `plot.area` 1,250 but `tracks.tower.cap` 9,999. I did not open this plot in the UI.
   - Random plots: 477 → 3,815 (should be 3,816); 3,261 → 26,087 (should be 26,088); 386.4 with a 5% bonus → 3,246 (8 × 386.4 × 1.05 = 3,245.8, so 3,245).
   - In the UI, the example shows 1,897.6 sq m against a cap of 15,181, where 8 × 1,897.6 = 15,180.8.
   - Fix: compute the cap from the displayed (rounded) area, with an epsilon before the floor.
3. **A design card's limit label contradicts the headline.**
   - Drawn quad on a 12 m road, design C: the card says "Stops at the low-rise height." while the headline says "The low-rise limit of 9,999 sq m is reached". C is 5 floors at 16.0 m, far below 23 m.
   - Example at 820 px: card A says "Stops where a floor would be too small", while the headline says "The floor area cap is reached; the last 184 sq m is too small for another floor".
   - The card label maps `lowriseCeiling` (which covers both the 23 m and the 9,999 sq m ceilings) to "height".
4. **Touch targets under 44 px.**
   - At 820 px: the "The map shows" segments (Both / Allowed space / Design / Off) and the compare picks B / C / D are 38 px.
   - At 375 px: Condominium / Office and the bonus segments 0–20% are 38 px, and several controls are 42 px.
   - This breaks the 44 px rule in AGENTS.md.
5. **Print summary residue.** It prints "risk-checks.md check 3" as a source and the licence process note. "Open space ratio: Limits this plot" is shown for A although A is not held by it (A keeps 1,099 sq m against 600 required).
6. **L-shaped plot with 20 m arms on a 12 m road: B "No floor plate of the minimum size fits", while A has 13 floors of 513 sq m.** It is not wrong under the rules, but a judge will ask why the slim tower cannot use the plate the full block uses.
7. **Console warning in dark theme on load:** `Image "wood-pattern" could not be loaded`. It is a warning, not an error.
8. **Sticky headline:** in the 1440 push screenshot, the "Height slope" rule row shows half-cut under the headline's lower edge (DR20 residue).

## What I could not test

- Break-test item 13 (mid-drag frames) and browser frame timing during a drag.
- Whether Draw refuses plots over 50,000 sq m or partly outside the zone while drawing. The outside-zone link case was tested.
- Ctrl+P in desktop Chrome. The PDF came from headless `page.pdf` with print media.
- Keyboard order, skip link and screen reader (DR19), and the phone keyboard over dialogs.
- An exhaustive colour audit for DR9. It was judged by eye on a handful of screenshots.
- Break-test item 8's exact original input, because the edge widths in break-test.md are ambiguous. I used an approximation.
- Deployment: not checked. This is a local build only.

---

## Running log (written during the review)

## Running log (appended as results arrive)

Code under test: HEAD d8f26c3 (clean tree), production build served by `vite preview` on :4397. Headless Chromium on the real GPU (`--use-angle=d3d11`).

### Engine re-tests (vitest on a copy of src, same inputs as break-test.md)
- BT2 limit sentence: FIXED in `Limit.sentence` (facade, planted, open space, low-rise ceiling now named). 16x80 r10: "road-facing line ... trims the ground plate to 300 sq m and the low-rise limit of 23 m stops the building at 7 floors". Triangle r20 C: "Open space (30% of the plot area, 450 sq m) trims ...". Corner 15/6: heightAtSetbackLine now lists only the governing 15 m road. Residual: the B-HEIGHT rule row on rect(30,40) r12 still reads "the slope stops Full block at 5,610 sq m" while the design's limit is planted ground; the slope does trim levels 11-14 there, so not false.
- BT3 12-corner plot: FIXED in the sense that C is now valid (1 floor, 9,999 sq m, passes) and D is offered. No invalid offered design.
- BT4 push with no change: FIXED. Worked example, rect40 r15, rect60 r20: A-D push(0,1) identical GFA/floors/open and valid; C -6 floors valid.
- BT5 speed: PARTLY. Worked example 19-62 ms, 12-corner 121-132 ms, 30-corner circle 216-274 ms (was 1,876). Still 6-14x over the 20 ms per drag frame target on complex plots.
- BT6 8.000 m plates: FIXED. rect(14,80) r10 C = 7 x 192 sq m; 13.99 correctly 2 floors. L with 20 m arms: tower footprint 712 sq m (8 m arms kept). New: design B "No floor plate of the minimum size fits" on that L while A has 13 floors of 513 sq m.
- BT7 FAR from displayed totals: FIXED (5,648 / 1,253.5 -> 4.50). Related cap note NOT FIXED: example plot shows 1,897.6 sq m but cap shows 15,181 (8 x 1,897.6 = 15,180.8 -> 15,180).
- BT8 tower that is neither HR nor XL: FIXED on my approximation of the input (A now 12 floors, 38.4 m, High-rise).

### UI re-tests on the worked example
- BT1 width 9.99 shows 9.99, 9.95 shows 9.95: FIXED.
- BT9 planned 70: field error "Enter a number from 2 to 60 m.": FIXED.
- BT10 all-user-roads link: no console error: FIXED.
- BT11 duplicate corner from link: merged to 5 corners, result shown: FIXED.
- BT12 `0x3`: refused with "Enter a plain number, such as 12.5.": FIXED.
- DR11 narrow soi: one line above the grid, "an 8 m road", cards collapsed to "A, B: tower not allowed": FIXED (sentence still 30 words).
- DR10 crossed outline from link: headline "No result", plot shows "-" and "The outline crosses itself.": FIXED (outside-zone order still to check).

### 3D and print (real GPU, d3d11)
- DR1 designs invisible in "Both": FIXED. B (stacked tower), C and D (7-floor block) are clearly drawn in light and dark on the example.
- DR3 light-mode separation: FIXED. Neighbours flat grey, design near-white with floor edge lines, envelope faint.
- DR6 pushed failing floors: FIXED. +4 floors on A paints floors red with a pinned label "Floors 1, 22 to 25: fails floor area, height slope, planted ground".
- DR8 rule chips: FIXED. Each chip dims the rest and draws a labelled region (setbacks "6.00 m"/"6.50 m", plane "Height limit 43.0 m at the setback line", "Floor area cap 15,181 sq m, reached at floor 21", "Open ground 1,099 sq m, 600 sq m required").
- Rule family then a different design: FIXED. Chip on, then C: map shows C's regions (setbacks 3.00/2.50 m, "Height limit 35.0 m", "Floor area cap 9,999 sq m not reached", "Open ground 570 sq m").
- Floor plates drawn = floor table rows: equal for every design tried (quad A 19/19, B 15/15, C 5/5, D 4/4; L C 7/7, D 7/7; pushed 24/24 and 12/12), counted from the map's design solids.
- DR5 print summary: FIXED in substance. Header, date, six figures, plan with setbacks, section with the 2:1 slope, checklist on page 1 at readable size; no raw URL. Residual: rule source 6 prints an internal file name, "BMA map server and Plan 2556 (risk-checks.md check 3)"; the licence process note still prints in the footer; the rules table marks "Open space ratio: Limits this plot" for design A although A keeps 1,099 sq m against 600 required.

### Whole-task runs (drawn by clicking on the map; quad on a 12 m road, L on a 6 m soi)
- NEW: copy link and reopen changes the answer. Quad: plot 3,444.9 -> 3,444.8 sq m, floor area 27,559 -> 27,558, sellable 15,044 -> 15,043. L: plot 2,075.1 -> 2,075.2 sq m. The link's coordinate quantisation is too coarse to reproduce displayed figures.
- NEW: card label contradicts the headline. Quad C (5 floors, 16.0 m) card says "Stops at the low-rise height." while the headline says "The low-rise limit of 9,999 sq m is reached". Same card text whenever the limit is the 9,999 sq m low-rise ceiling.
- Headline = card = floor-table total = rows, in every other state (widths 9.99/10/17.99/18/12/6, office/condo, floor height 2.8/4.2/3.2, bonus 0/20 by each route, each design, push +1-1, reset). No NaN/undefined, no console errors in either run.
- Bonus 20% with no route: headline "No result" with a clear prompt, figures greyed: correct.

### Engine spot checks, my own plots, recomputed from regulations.md (condo, 3.2 m floors, 1.2 m roof)
- P1 rect 25 x 50, 14 m road on the short side. Area 1,250 sq m, 0-3-12.5 (correct). Tower setbacks 6 m -> 13 x 38 = 494 (correct). Height at setback line 2 x (14 + 6) = 40.0 (correct). First slope cuts, with the roof allowance applied at each level: L13 476, L14 455, L15 434 (my 475.8, 455.0, 434.2: correct). Open space 30% of plot 375 (basis correct: 4% x 6,706 = 268 and 30% x 412 = 124 are lower). Planted 188 (correct). Low-rise: road setback 2 m (W/10 = 1.4, B-AROUND 2 m wins), sides 3 m, footprint 19 x 45 = 855, C = 7 x 855 = 5,985, 22.4 m, limited by the 23 m ceiling (true). **DEFECT: tower cap shows 9,999 sq m; 8 x 1,250 = 10,000.** The cap is floored from a float area of about 1,249.9999.
- P2 rect 40 x 30, 8 m road. Tower refused for frontage on an 8 m road (correct). Low-rise road setback 6 - 8/2 = 2 m, footprint 34 x 25 = 850, height at setback line 2 x (8 + 2) = 20.0 (correct). Slope cuts L6 843 (34 x 24.8 = 843.2), L7 789 (34 x 23.2 = 788.8): correct. Open space max(4% x 5,812 = 233, 30% x 1,200 = 360, 30% x 840 = 252) = 360, basis 30% of plot (correct); plate trimmed 850 -> 840 (correct). C floors 840 x 5, 833, 779 = 5,812, FAR 4.84 (correct). Sentence "Open space ... trims the ground plate to 840 sq m and the low-rise limit of 23 m stops the building at 7 floors" is true but omits that the slope also cuts floors 6 and 7.
- P3 corner 50 x 36, 20 m road on the long side, 9 m road on the short side. Wider-road mode (narrow-side length 24 m <= 60 m). Tower 38 x 24 = 912, height at setback line 2 x (20 + 6) = 52.0, slope cuts L16 904 / L17 844 / L18 783 (my 904.4 / 843.6 / 782.8): correct. A 14,161 sq m, open 4% x 14,161 = 567 (basis "4% of the floor area", correct), planted 284 (correct), "cap reached; last 239 sq m too small" (14,400 - 14,161 = 239, correct). Low-rise setbacks 2 m (20 m road, W/10), 2 m (9 m road: 1.5 m from boundary, around-rule 2 m), 3 m sides: footprint 45 x 31 = 1,395 (correct); open 540 trims plate to 1,260; C = 7 x 1,260 = 8,820 (correct); "1,179 sq m of 9,999 cannot be used" (correct).

### 200 random plots through `evaluate` (3-10 corners, 15-65 m, mixed roads 4-30 m incl. thresholds, planned 16 m, waterways, office/condo, floor 2.8-4.2, roof 0-3, bonuses)
- 131 valid, 69 refused by validation; no throws; no NaN/undefined/Infinity.
- 389 offered designs: 0 fail any checklist row (offered designs never fail: CONFIRMED).
- Displayed FAR = floor(floor area / displayed plot area, 2 dp): 0 mismatches.
- Push with no change: 0 differences in floor area, floors, validity or open space.
- Floor sums = total in every design.
- Cap vs displayed plot: off by 1 sq m in several plots (e.g. plot 477 sq m -> cap 3,815, expected 3,816; plot 3,261 -> 26,087, expected 26,088; plot 386.4 with 5% bonus -> 3,246, expected 3,245). Other mismatches are the correct 30,000 sq m frontage cap.
- Speed: max 122 ms, 1 of 200 over 100 ms.
