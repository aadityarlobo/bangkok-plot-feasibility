# Break test, 7 Dec 2026

Independent adversarial test of the engine (`app/src/engine`) and the running app (http://localhost:5183, dev server, working tree as of 19:18). Nothing in the project was edited. Scratch scripts are in `C:\Users\aadit\AppData\Local\Temp\claude\s\053593609052\scratchpad\` (`gm/app/src/zz/*.test.ts` run with vitest against a copy of `src`, and `ui/s*.py` drive headless Chromium through Playwright).

Plot coordinates below are local metres (x east, y north), placed with `kit.ts` `makeInput` at the kit centre. `road(w)` and `neighbour()` are the kit helpers. Edge i runs from corner i to corner i+1.

## Confirmed and suspected defects, most damaging first

### 1. A road width field shows a different number from the one the engine uses. CONFIRMED (UI)
- **Steps:** load the example and type `9.99` into "Legal width". Press Tab.
- **What happened:** the field shows `10.0`. The tower track is refused with "… longest frontage 42.00 m on a 9.99 m road", and the panel shows 2 designs. Typing `17.99` shows `18.0`, which is the threshold for 30,000 sq m. Typing `9.95` shows `9.9` but uses 9.95. The link stores 9.99.
- **What should happen:** the field shows the value in use, or the input is rounded to the shown precision before it is used. A judge testing the 10 m threshold sees "10.0 m" next to "not allowed".
- **Probable cause:** `ui/controls/NumberField.tsx`. `show()` uses `toFixed(decimals)` with decimals = 1 for the width field, while `apply()` passes the unrounded number.

### 2. "What limits this plot" names the height slope when something else stops the building. CONFIRMED (engine, and on screen in the rules list)
This is wider than the 23 m case already recorded in `binding.test.ts`. `trackResult` (`engine/evaluate.ts`) pushes `reached ? 'Z-FAR' : 'B-HEIGHT'`, and the rule row text says "the slope stops X at N sq m". Any stop that is not the cap is therefore reported as the slope:
- **Facade rule (BKK 53):** a 16 × 80 plot on a 10 m road (`rect(16,80)`, `[road(10), neighbour()×3]`). Design C has 7 floors of 300 sq m, 2,100 sq m in total. The plate is trimmed to 10 × 30 because the road face must exceed 1/8 of the perimeter. The slope allows 24.0 m at the setback line and the building reaches 23.6 m with roof. The row reads "the slope stops Low-rise at 2,100 sq m, leaving 7,899 sq m of the cap unused". It is the same with a 14 × 80 plot: 600 sq m, and "slope stops".
- **Open space (30% of plot):** a triangle `[[0,0],[60,0],[30,50]]` on a 20 m road. C is 7 × 1,050 = 7,350 sq m. Coverage is held to 1,500 − 450. The slope is not reached at all: everything is allowed above y = −8.2 m. The row reads "the slope stops Low-rise at 7,350 sq m". This also happens on the worked example and on most plots tested.
- **Fire lane and planted share (tower):** on `rect(30,40)` on a 12 m road, A reaches only 5,610 of 9,600 sq m because the ground plate is trimmed to 414 sq m for planted ground. The row says only "the slope stops Full block". `Z-GREEN` is in `binding`, but the sentence blames the slope.
- **Corner plot, wider-road mode:** `rect(40,40)` with `road(15,'a')` on edge 0 and `road(6,'b')` on edge 3. The slope row prints "Test road (6 m): 24.0 m at the setback line" next to a 64 m design that passes, because clause 46 applies the 15 m road to the whole plot. On screen this looks like a broken limit. The `heightAtSetbackLine` entry for a road that does not govern should be dropped or labelled. SUSPECTED (misleading, not a wrong limit).
- **Fix area:** `engine/evaluate.ts` `trackResult` (binding), `engine/rows.ts` (sentence), `engine/design.ts` (the drafts know whether the trim, the plate minimum, the facade or the 23 m ceiling stopped them, but they only return `limit: 'cap' | 'height'`).

### 3. A design that fails its own checklist is counted as offered, and D is reported as "C is not available". CONFIRMED (engine; UI count read from code)
- **Input:** a 12-corner plot.
  - Corners: `[[114.602,0],[118.903,107.061],[28,48.497],[0,100.658],[-54.862,95.024],[-65.215,37.652],[-56,0],[-65.219,-37.654],[-55.476,-96.087],[0,-56],[32.931,-57.039],[72.681,-23.616]]`.
  - Edge kinds: `[n, road, n, n, water(5), n, road, n, n, water(5), water(5), n]`.
  - Both road edges use `road(9.99,'r0','R0',16)`.
- **What happened:**
  - A and B are refused (9.99 m road).
  - C is `available: true, valid: false` ("Fails its own checklist: Road-facing line: 44.09 m at up to 18.38 m", needs > 65.46 m).
  - D's reason is "Design C is not available".
  - `tracks.lowrise.allowed = false` with C's failure as the reason.
  - The UI counts `available` designs ("1 offered" under "Designs that fit", `ui/DesignsSection.tsx:257`), and `defaultDesign` falls back to an invalid design.
- **What should happen:** "No design fits", with reasons, as SPEC 15.G says. Alternatively, C should be built to pass, for example with a podium as B does.
- **Probable cause:**
  - `engine/tracks.ts` `buildDesign` returns the failed design after the retries.
  - `lowriseTrack` sets D's reason text regardless of whether C is available.
  - The facade trim in `design.ts` `candidateOk`/`searchTrim` does not find a passing cut on this shape.

### 4. Re-checking an unchanged design fails its own open-space row ("Provided 480, Required ≥ 480, Fail"). CONFIRMED (engine API), SUSPECTED in the UI
- **Input:** `pushDesign(evaluate(workedExample()), 'C', {floorsDelta: 0, plateScale: 1})`.
  - Result: `valid: false`, and the failing row is B-OPEN-BKK with open 480/480.
  - The same happens for `rect(40,40)` on a 15 m road (C) and `rect(60,60)` on a 20 m road (C 9,999 sq m, open 1,080/1,080).
  - `pushDesign(..., 'C', {floorsDelta: -6, plateScale: 1})` gives a 1-floor building that fails open space with 480 provided against 480 required. The real figure is unchanged from the offered design.
- **What should happen:** a push that changes nothing returns the offered design's checklist. A row should never show provided ≥ required and Fail.
- **Probable cause:**
  - `engine/push.ts` `pushChecked` rebuilds the plates from the rounded `[lng, lat]` floor polygons. C is trimmed until open space equals the requirement exactly, so the round trip loses a hair of area.
  - `checks.ts` `finishDesign` `openOk` then requires `openExact >= req.value - 1e-9`.
- **In the app**, floors +1/−1 and plate 99→100% on the example's C still showed 7 of 7. The example's C does not sit exactly on the limit, so the UI path was not reproduced. Any plot whose C lands exactly on 30% open space should show it.

### 5. Evaluation is 10 to 100 times slower than the spec's 20 ms per drag frame. CONFIRMED (node, engine only)
- Measured with `evaluate` called directly:

  | Plot | Time |
  |---|---|
  | Worked example | 13 ms |
  | `rect(30,40)` | 8 ms |
  | The 12-corner plot in item 3 | 127 ms |
  | A 30-corner near-circular plot of r ≈ 40 m (3 road edges, 15 m) | 1,876 ms |
  | 667 random plots | mean 205 ms, 26 over 1 s (worst 3.8 s) |

- In the app the worker drops frames ("latest request wins"), so a drag on such a plot shows greyed results that update about once a second. The fine-grained timing was not measured in the browser.
- **Probable cause:** `lowriseTrack` rebuilds the stack for each storey count. Also `heightModel` voronoi sampling, and `polygon-clipping` calls per level.

### 6. Plates exactly 8 m wide are dropped, so a 14.00 m plot loses five storeys. CONFIRMED (engine)
- **Input:** `rect(w, 80)` on a 10 m road, `[road(10), neighbour()×3]`.

  | w | C floors | C plates | GFA |
  |---|---|---|---|
  | 13.99 to 14.001 | 2 | 300 sq m each | 600 sq m |
  | 14.01 | 7 | 192 sq m each | 1,344 sq m |

- From 3 storeys up the 3 m side setbacks leave an 8.000 m plate. The opening removes it, although SPEC 15.E.4 only forbids parts narrower than 8 m.
- **Probable cause:** `engine/morph.ts` `openPiece` and `erodeConvex` with r = 4 return an empty or degenerate ring at exactly 2r, and there is no tolerance. The same edge removes most of an L-shaped plot with 20 m arms: the tower footprint is 163 sq m instead of 8 m arms.

### 7. The displayed floor area ratio is not displayed floor area over displayed plot area. CONFIRMED (engine)
- SPEC 15.H says ratios come from displayed totals. `checks.ts` `finishDesign` uses `r2(gfaDisp / env.plotArea)` with the unrounded area.
- **Case** (random run #0):
  - Corners: `[[16.875,4.333],[12.511,9.09],[6.067,18.673],[-4.779,14.707],[-14.378,5.693],[-41.851,0],[-12.661,-9.199],[-13.654,-42.021],[5.547,-17.073],[12.511,-9.09]]`.
  - Edge kinds: `[road, road, n, n, water, water, road, road, n, n]`.
  - Widths: 17.99, 12, 12 (separate keys), planned 4, water 5, floor height 2.8, bonus 10 green, lane counts as planted.
  - Design C shows FAR 4.51, but 5,648 / 1,254 = 4.504 → 4.50.
- **Related, low:** the cap is computed from the unrounded area. The example shows plot 1,898 sq m and cap 15,181, while 8 × 1,898 = 15,184.

### 8. A tower-track design that is neither high-rise nor extra-large. CONFIRMED (engine)
- **Input** (random run #648):
  - Corners: `[[34.206,0],[13.287,23.015],[-15.683,27.165],[-17.101,0],[-14.71,-25.479],[7,-12.124]]`.
  - Edge kinds: `[road(2), water(9.9), road(2), road(12), road, road]`.
  - Floor height 3.2, roof 6, bonus 20.
- Design A ("Full block", tower track, drawn and labelled "Tower") has 3,446 sq m at 19.2 m. It is checked under the low-rise rules, but it is presented as the tower answer.
- **Cause:** `tracks.ts` `towerTrack` does not require the fill to reach the HR or XL class.

### 9. The planned-width field accepts 2 to 80 m but the engine refuses anything above 60 m. CONFIRMED (UI)
- **Steps:** example, then type `70` into "Planned width".
- **What happened:** the field shows no error, but the panel says "The planned road width on edge 1 must be between 2 and 60 m", and the results grey.
- **Cause:** the range passed to the field in `ui/RoadsSection.tsx`, against `MODEL.roadWidthMax`.

### 10. React duplicate-key error when several roads are not in the city data. CONFIRMED (console)
- **Steps:** open a link with every edge set to a user road: `e=r!@u0=12;r!@u1=12;r!@u2=12;r!@u3=12;r!@u4=12` on the example corners.
- **What happened:** the console shows "Encountered two children with the same key … Height allowed at the setback line", four times. The page still renders.
- **Cause:** that list is keyed by road name, which is null for every road here (`ui/EnvelopeSection.tsx`).

### 11. Corners closer than 0.3 m that arrive by a link are never merged. CONFIRMED (UI, low)
- **Steps:** open a link with a duplicate corner (`p=…;0,0;…`).
- **What happened:** the message "Corners 1 and 2 are closer than 0.3 m; they will be merged" stays, with no result. Edge 1 is listed as "0.0 m". Nothing merges unless the user drags a corner.
- **Cause:** merging happens only on drag release (`state/plotEdits.ts`). The engine `validate` reports it but never merges.

### 12. Hexadecimal input is accepted in number fields. CONFIRMED (UI, low)
`0x3` is accepted as 3 for road width, planned width and floor height. `Number()` is used in `NumberField.apply`. Commas, letters, negatives, empty input, `1e9` and `.` are all refused correctly.

### 13. Mid-drag result comes from a frame the user never released. Low; works as specified but worth knowing
- **Steps:** drag the example's corner 1 across the outline and release.
- **What happened:** the greyed headline shows 13,125 sq m at FAR 7.60, from an intermediate valid frame, not the pre-drag 14,997. The plot figure shows 224 sq m for the crossed outline, which is a meaningless signed area. Undo returns to 14,997, so the greyed numbers match no state in history.

## What held up

### Engine numbers checked independently
Each of these matched my own arithmetic to the displayed precision:
- **`rect(30,40)` on a 12 m road:**
  - Area 1,200 sq m, 0-3-0.0 rai-ngan-wah, cap 9,600.
  - Tower footprint 18 × 28 = 504.
  - 36.0 m allowed at the setback line.
  - Slices 504 ×10, then 500.4, 471.6, … 327.6, with level 18 at 298.8 < 300 ending the stack.
  - Low-rise setbacks: road 2 m (around rule beats 1.2), neighbours 3 m. Footprint 24 × 35 = 840, 28 m at the setback line.
- **Triangle (base 60 on a 20 m road, apex 50):**
  - Tower footprint 627.4.
  - Slices follow `(y_top − y_c)²` scaling: level 16 is 619.7 and level 22 is 304.7.
  - Low-rise footprint 1,066.9.
- **Corner plot (15 m and 6 m roads):**
  - Setbacks 2 / 3 / 3 / 3 m, low-rise footprint 34 × 35 = 1,190.
  - Tower 784, level 13 at 772.8.
  - Wider-road mode used.
- **6 m soi:** tower refused for the right reason. Low-rise 24 × 24 = 576, level 6 at 547.2, level 7 at 508.8.
- **Canal side:** the waterway setback is 6 m on the low-rise track (water ≥ 10 m) and 12 m on the tower track (lane plus 6 m strip, a logged judgment call).
- **Planned 16 m on an existing 8 m road:** low-rise road setback 2 + 4 = 6 m, tower setback 10 m.
- **Planned 16 m on an existing 12 m road:** low-rise 2 + 2 = 4 m, tower 8 m, 40 m allowed at the setback line.
- **L-shape with 24 m arms:** footprint 1,016 = 1,008 + 7.7 (the round reflex corner), which is correct.
- **Example in the browser:** headline equals the floor-table total, the row sum, the card and the checklist. FAR 14,997/1,898 = 7.90. Height allowed at the setback line 2 × (6.5 + 15) = 43.0 m with the 0.5 m planned-line shift.

### Random and hostile engine cases
About 670 evaluations from a fast-check generator: star polygons with 3 to 14 corners, 8 to 160 m, mixed road, neighbour and waterway edges, threshold widths, planned widths, office and condo, floor height 2.8 to 4.5, roof 0 to 6, bonus. Apart from items 3, 7 and 8 above, the following held:
- No throws, and no NaN, Infinity, `undefined` or negative values anywhere in the result.
- Floors sum to the total and running totals end on the total.
- Plate polygons match their shown areas within 0.5 sq m.
- No plate vertex lies outside the plot.
- Plates never grow with height and never overhang the floor below (podium excepted).
- Tower-class plates keep 6 m from every edge.
- Low-rise plates keep my own per-edge setback.
- No vertex lies above the slope on single-road plots.
- Open space provided equals plot minus ground plate. Required open space and planted area equal my max(4% × GFA, 30% or 10% × A, 30% or 10% × Fmax).
- Floor area never exceeds the class cap.
- Low-rise designs stay under 23 m and 10,000 sq m.
- Class flags match height and floor area.

Output is deterministic: the same input gives the same JSON. Two planted-area mismatches flagged by the generator came from my own buffer code and did not reproduce in a direct re-check, so they are not reported.

### pushDesign
Pushes to −100, +200 and ±NaN floors and to 0.5, 0.59, 2 and 1.1 plate scale were clamped correctly. Pushes across 23 m and 10,000 sq m re-class the design with a note. The failing rows were the real ones:
- Floor area over cap by the right amount (for example 13,793 − 12,800 = 993).
- The slope.
- Planted share as 4% × GFA grows.
- Tower setbacks and fire lane when a low-rise plate goes high.
- Frontage above 30,000 sq m on a road under 18 m.

Rows that should pass did pass.

### UI
- Number fields reject empty input, letters, negatives, `1e9`, `3,5`, huge numbers and `.`, with an inline error, and the last valid value stays in use.
- Self-crossing release, far drag out of the zone ("a corner lies in ย.9-19"), deleting corners (stops at 3) and 15 rapid undos and redos never crashed, never froze, never logged errors and never showed NaN, undefined or Infinity.
- Stale results are greyed.
- Links that worked as expected:
  - Truncated, wrong version, garbage, floor height 99, bonus 7, latitude over 90 and swapped coordinates all fall back to an empty map with a note.
  - An old data date shows a note and keeps the case.
  - Absurd or zero widths, a zero waterway, a user road without width, bonus without a route and longitude 179° give the right message.
- No sideways overflow at 1440, 768, 390 or 375 px with a result on screen.
- Theme toggling four times gives no errors.
- The keyboard Tab order reaches every control with 44 px targets.

## Not tested
- **Map against numbers.** I did not count the drawn floor plates or the envelope steps on the map (WebGL ran under SwiftShader; only screenshots were looked at). The example and corner screenshots show stepped massing, but no count was made.
- **Drawing a new plot by clicking on the map** (only dragging and deleting existing corners). Three collinear clicks, a plot drawn over a road, and a plot touching or straddling the zone edge by drawing.
- **Changing inputs during a drag.** Changing building type, bonus or floor height mid-drag; flipping edge kinds while a result is pending; switching theme mid-drag.
- **Some panels and navigation.** Opening and closing Sources and the summary repeatedly, the phone Draw mode and bottom sheet with a keyboard open, and browser back and forward.
- **Engine inputs not covered.** Explicit unit cases for 99 / 101 / 99,999 / 100,001 sq m, a 0.2 m sliver, frontage 11.99 / 12.00, two edges of one road separated by a neighbour edge, and coordinates far outside Bangkok were not run through the engine. The validation code for them was read, not executed.
- **Office against condo** differences beyond the open-space and parking numbers seen in the random run.
- **Performance in the browser** (frames dropped during a drag).
