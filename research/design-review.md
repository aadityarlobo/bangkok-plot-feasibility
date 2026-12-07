# Design and UX review, plot feasibility tool

Independent review, 7 Dec 2026. I looked at the screens before reading any code. Everything below comes from my own headless screenshots of the dev server (localhost:5183) and from measurements taken in the page. Screenshots are in `private/shots/review/`, named `<width>-<theme>-<state>.png`. Four widths (1440, 1100, 820, 375), light and dark. Three people walked the tool: a first-time visitor, an analyst and a hostile judge.

Rendering note: the batch ran on SwiftShader. I re-rendered the 3D findings (items 1 and 3) on this laptop's AMD GPU through D3D11 (`gpu-*.png`), and they reproduce there, so they are not software-renderer artefacts.

---

## Ranked findings (most damaging to a judge's first impression first)

### 1. Three of the four designs are close to invisible in the default view
- **Screen:** every width, both themes. Select design B, C or D while "The map shows: Both" (the default).
- **What is wrong:** the design's floor plates sit inside the translucent allowed-space volume, which hides them.
  - B shows a single stray slab plus a hatched smear.
  - C shows as faint striped noise.
  - D does not show at all, only the envelope glass and the faded existing buildings.
  - D appears only after switching to "Design". With "Both" and "Allowed space" the frame looks the same, so the design is not being drawn visibly.
  - Even design A has z-fighting stripes on its right-hand faces.
  - The brief's core promise is "designs that fit, in 3D", and the judge will click B first.
- **Shots:** `zoom-gpu-1440-light-05-design-B.png`, `board-gpu-designs.png` (C, D, D in "Design" view, "Allowed space" view, D dark), `zoom-1440-light-05-design-D.png`, `375-dark-05-design-D.png`, `zoom-1440-light-03-scene.png` (stripes on A).
- **Change:**
  - Draw the selected design last, opaque, with depth test on and no depth write from the envelope. The envelope becomes a wireframe of edges plus a 10 to 15% fill that writes no depth.
  - Offset the plates by about 5 cm inside the envelope faces so the two never share a plane.
  - Acceptance test: B, C and D are each clearly visible in "Both" on a GPU.

### 2. "Draw plot" at the default zoom produces a 78-hectare plot and lets you finish it
- **Screen:** first load, then Draw plot, at every width.
- **What is wrong:**
  - The camera stays at city scale, so four natural clicks make plots of 781,602 sq m (`1440-light-02b-drawing-4corners.png`), 1,073,850 sq m (`1100-light-02b-drawing-4corners.png`) and 15,642,026 sq m on a phone (`375-light-02b-drawing-4corners.png`).
  - "Finish" stays enabled and yellow throughout.
  - Nothing says "zoom in to your plot".
  - The first-time visitor's first real action produces nonsense.
- **Change:**
  - When Draw starts, fly to a street-level zoom (about 17.5) centred on the zone.
  - Below zoom 16, the draw bar reads "Zoom in to a street" and map clicks do not place corners.
  - Above about 50,000 sq m, or partly outside the zone, the draw bar shows the problem in red and Finish is disabled.

### 3. In light mode you cannot tell the design, the neighbours and the existing buildings apart
- **Screen:** `1440-light-03-example-A.png`, `zoom-1440-light-03-scene.png`.
- **What is wrong (measured from the tokens):**
  - Design floor `--floor-a` #fffdf7 against a neighbour `--context-building` #dcdbd7 is 1.36:1.
  - The faded existing buildings (#e7dfcf cream) against the design's alternate floor `--floor-b` #d8d2c4 are 1.14:1. The cream ghosts read as part of the design, and also as the Monday-yellow accent.
  - The allowed space reads as purple. Purple is the height-slope hue, so the envelope looks like "the slope" rather than "the space you may fill".
  - The two map-key swatches "Allowed space, floor by floor" (#6f7f95) and "Ground plate after open space" (#4d5868) are 1.77:1 apart. Neither can be found on the map at the default camera.
  - Road-name labels are painted across the tower ("Sukhumvit Soi 49/11, 6.0 m" runs over floors 6 to 8).
- **Change:**
  - Neighbours: one flat mid-grey with no outline, dimmed further within 100 m of the plot.
  - Design: near-white plates with a dark 1 px edge line per floor.
  - Allowed space: neutral edges-only (see item 1). Purple appears only on the cut floors.
  - Existing buildings in the plot: dashed outline footprints only, no cream volume.
  - Map labels: set `symbol-z-order` so labels never draw over the 3D result layers, or hide labels inside the plot's bounding box.

### 4. The right panel is 6,440 px long, about seven screens at 1440×900, and in the wrong order
- **Screen:** `strip-a.png`, `strip-b.png` (the right panel stitched across nine scroll positions).
- **Current order:**
  1. Two info notes.
  2. Four design cards.
  3. Compare, then Push (collapsed).
  4. A 15-row checklist, six rows of which are "Note".
  5. A 21-row floor table.
  6. Allowed space: a Track control, five facts, a "The map shows" control and a 6-row map key.
  7. The four rule chips that drive the map.
  8. 31 rule rows, 12 of them for the track not selected.
  9. Share.
- **What is wrong:**
  - The rule chips that make each rule visible on the map are 5,000 px down.
  - The whole panel scrolls, which breaks the owner's rule that only tables scroll.
  - The four informative checklist rows (wide-road rule, area-specific height limit, 2005 retail ordinance, hotels and retail) repeat the "For information" rows in the rules list word for word.
- **Change (new order):**
  1. Headline. Keep it as it is.
  2. Design cards.
  3. Rule chips plus "The map shows".
  4. Checklist (pass/fail rows only).
  5. Floor table in its own scroll box with a sticky header, at most 280 px.
  6. Rules, collapsed by family, showing only the selected track; the other track sits under "Rules for low-rise (12)".
  7. Compare and Push.
  8. Share.
- **Also:**
  - Move the notes into one line under the headline.
  - Delete the map key; label the map instead.
  - Target total height: under 2,000 px.

### 5. The print summary is not a client document
- **Screen:** `1440-light-10f-summary-clean.pdf` and `-p1.png`, `-p2.png`. Made by opening "Summary to print" and printing straight away; reproduced twice.
- **What is wrong:**
  - Headless Chrome's print output loses the first block. Page 1 starts mid-sentence at "0% / 75% (assumption)". The title, date, plot area, edge table, building type and floor height are missing. Please confirm with Ctrl+P in desktop Chrome. The builder's earlier `private/shots/summary.pdf` starts correctly, so this looks like a regression.
  - Body text is 5.4 pt. The print CSS sets 7.2 px for tables and 7 px for labels. A client cannot read this.
  - There is no picture of the plot or the building on either page.
  - The checklist splits across the two columns, leaving an orphan fragment ("limit / zone / airport layer").
  - The "Reopen this case" line prints a 230-character localhost URL.
  - On a phone the on-screen summary breaks words: "Edg e", "neighb our" (`375-light-10-summary.png`).
- **Change:**
  - Page 1, single column at 10 to 11 pt:
    - title, address and date;
    - a 2D plan of the plot showing setbacks, edges and the selected design footprint;
    - a 3D snapshot of the selected design from the current camera;
    - the six headline figures and the checklist.
  - Page 2: floor table and rules with sources at 8 to 9 pt.
  - Replace the URL with a short "Open this case online" link, or drop it.

### 6. A pushed design that fails shows nothing wrong on the map
- **Screen:** `1440-light-07b-push-fail-checklist.png`, `1440-dark-07b-push-fail-checklist.png`, `375-light-07d-push-fail-map.png`.
- **What is wrong:** Push gives +4 floors, and the panel correctly shows Fail on floor area, height slope and planted ground. On the map, floors 22 to 25 are the same white plates as everything else. The only clue is a faint purple box behind them. The judge looks at the map, not the 16th row.
- **Change:**
  - Tint floors over the cap or over the slope in Sunday red (#D64545), with a red top edge.
  - Add one pinned map label: "Floors 22 to 25: over the floor area cap and the slope".

### 7. The map contradicts the panel after a road width is typed in
- **Screen:** `1440-light-08b-narrow-soi-results.png`, `1100-light-08b-narrow-soi-results.png`.
- **What is wrong:** the legal width is set to 8.0 m, and the panel and headline use 8 m, but the map's road label still reads "Sukhumvit Soi 49, 15.0 m". An analyst reading the map will be misled.
- **Change:** label the plot's road edges from the resolved width ("8.0 m, typed"), or drop the width from basemap road labels near the plot.

### 8. "Each rule visibly changes it" fails for two of four families
- **Screen:** `1440-light-04-rule-0-setbacks.png` to `-3-open-space.png`, compared against `1440-light-03-example-A.png`.
- **Measured:** pixels that change in the 660×900 map area when each chip is selected.

  | Rule family | Pixels changed | Share of map area |
  |---|---|---|
  | Open space | 1,135 | 0.19% |
  | Setbacks | 2,820 | 0.47% |
  | Floor area | 5,874 | 1.0% |
  | Height slope | 21,280 | 3.6% |

- **What is wrong:**
  - Open space: the blue fire lane is already on by default, so selecting the chip changes nothing visible.
  - Setbacks: orange shows only along the road edge. The other strips sit under the cream ghosts and the tower. Orange on the light ground is also only 2.24:1.
  - Height slope: drawn as a stack of purple stepped boxes, never as a slope. From the default camera the stepping runs away from the viewer, so nobody sees "2 × distance to the far side of the road".
- **Change:**
  - When a chip is on, dim everything else to 25% and switch off the faded existing buildings.
  - Setbacks: draw the strips raised 0.5 m on all edges, with a dimension label ("6.00 m").
  - Open space: hide the design and fill the required open area solid blue, labelled "600 sq m required, 1,099 kept".
  - Height slope: animate the camera to a side view square to the road. Draw the 2:1 line from the far side of the road as a translucent plane with "limit 43.0 m at the setback line".

### 9. Monday yellow has at least eight jobs, and red is used for something that is not a failure
- **Screen:** `1440-light-03-example-A.png`, `strip-b.png`, `1440-light-09-sources.png`.
- **Where yellow is used:**
  1. The primary button.
  2. Every selected segment, including the five "Auto" pills in the edge list (the left panel is a column of yellow).
  3. The selected design card.
  4. The "Limits this plot" pill on 10 rule rows.
  5. The first corner handle while drawing.
  6. The plot fill while drawing.
  7. The licence callout in Sources.
  8. The cream ghost buildings, which read as yellow.
- **Where red is used wrongly:** the "Secondary copy" and "Not verified" tags use Sunday red with a warning triangle. On a screen where red means "fails", a judge reads them as failures.
- **Change:**
  - Yellow only for the one primary action and the selected design card.
  - Segments use an ink-filled selected state.
  - "Limits this plot" becomes bold text with the family hue as a left bar.
  - Verification tags become neutral grey with an icon ("One secondary copy", "Not verified").
  - Red stays for fails only.

### 10. Error states contradict themselves
- **Screen:** `1440-light-12d-invalid-link-results.png`, `1440-light-12b-invalid-crossing-after-finish.png`, `1440-light-12f-outside-zone-results.png`, `375-light-12b-invalid-crossing-after-finish.png`.
- **What is wrong:**
  - A crossed outline loaded from a link shows the heading "Place 3 corners" and "5 placed", greyed.
  - It says "the figures above are from the last valid outline", but the figures are all dashes and there was no valid outline.
  - The headline says "Working out the rules" when nothing is being worked out.
  - The right panel repeats "Fix the input marked in red to see the results."
  - Outside the zone, the first sentence is "Pick the edge that faces the road", and "The plot is not wholly inside ย.10-4" comes fourth. All the errors run together in one red paragraph.
- **Change:**
  - One error at a time, in priority order: outside zone, outline crosses itself, no road edge, missing width.
  - Headline title: "No result: <that error>".
  - Say "last valid outline" only when one exists.
  - Keep the plot-area heading as the area, never "Place 3 corners", once the outline is closed.

### 11. Tower-not-allowed copy is long, doubled and ungrammatical
- **Screen:** `1440-light-08b-narrow-soi-results.png`.
- **What is wrong:**
  - Cards A and B each carry the same 42-word paragraph: "Does not fit: Not allowed: a high-rise or extra-large building needs 12.00 m of frontage on a road at least 10.00 m wide (longest frontage 42.00 m on a 8 m road)."
  - It has a doubled prefix, it is repeated, and "a 8 m" should be "an 8 m".
- **Change:**
  - One line above the grid: "No tower: the road is 8.0 m; a tower needs a road of at least 10.00 m."
  - Cards A and B collapse to a single greyed row, "A, B: tower not allowed".

### 12. The left panel is mostly five identical edge cards
- **Screen:** `1440-light-03-example-A.png`, `1440-light-08a-narrow-soi-input.png`.
- **What is wrong:**
  - Each edge card is about 130 px tall: title, length, a 4-way segmented control with yellow "Auto", and a hint.
  - Four of the five hints say "Auto: neighbour, no road runs along this edge".
  - With "Remove selected corner" (permanently disabled until a corner is picked; 2.88:1 at 45% opacity) and a three-sentence how-to, the Building inputs start 1,000 px down.
- **Change:**
  - Edges become a compact list, one 44 px row per edge: swatch, "Edge 1", "42.0 m", and a right-aligned kind menu no wider than its trigger. Only road edges expand to show width fields.
  - "Auto" becomes a small "auto" suffix, not a selected state.
  - Delete the disabled button and show a corner action only when a corner is selected.

### 13. Phone: the main loop needs two hands and loses state
- **Screen:** `board-375-light-a.png`, `board-375-light-b.png`, `board-375-light-c.png`, `board-375-light-d.png`.
- **What is wrong:**
  - The peek sheet (y 447 to 804) spends 70 px on "Plot feasibility / Zone ย.10-4, Sukhumvit, Bangkok" before any result.
  - After choosing a rule chip and lowering the sheet, the chip is off-screen. You cannot see which rule is on or turn it off without expanding the sheet again.
  - The draw bar (Finish, Cancel) and the five map tools sit at the top of the screen, out of thumb reach.
  - The Inputs / Rules tabs are 38 px tall, and so are the compare segments. The rule chips are 36 px.
  - Units wrap in the compare table ("14,997 sq / m") at both 375 and 1440 widths, and the draw bar wraps ("15,642,026 sq / m").
  - Scrolled sheet content shows half-cut lines under the handle.
- **Change:**
  - In peek, show the headline only, with the app title dropped on phones.
  - Pin the rule chips as a row at the top of the peek sheet.
  - Move the draw bar to just above the sheet.
  - Use 44 px minimum on all segments and chips.
  - Keep a number and its unit together with `white-space: nowrap`.

### 14. Hierarchy: the input is louder than the answer, and there are too many type steps
- **Measured:**
  - 24 size/weight combinations between 11.5 and 26 px, with steps of 0.5 px (12, 12.5, 13, 13.5, 14).
  - Weights 400, 500, 600, 650 and 700.
  - The largest text on screen is the plot area "1,898 sq m" at 26 px, an input. The answer ("14,997 sq m", "21", "67.2 m") is 18 px.
  - "Place 3 corners" is set at the same 26 px while drawing.
- **Change:**
  - Four sizes: 12, 14, 16 and 20 px. Weights 400 and 650 only.
  - Headline figures at 20/650; the plot area at 16/650.
  - Labels at 12/400 muted, body at 14/400.

### 15. Compare is a table only, and its columns are too narrow
- **Screen:** `1440-light-06-compare-A-B.png`, `375-light-06-compare-A-B.png`.
- **What is wrong:**
  - "B. Slim / tower" wraps, "14,997 sq / m" wraps, and "9 of 9 / checks / pass" takes three lines.
  - The map still shows only A, so comparing two designs in 3D is impossible.
- **Change:**
  - Use short figures in cells ("14,997", with the unit in the row label) and "9/9" for checks.
  - Draw design B as an outline ghost (edges only) beside A while compare is on.

### 16. Definitions hidden in hover tooltips
- **What is wrong:**
  - "Total floor area divided by the plot area (FAR)", "To the roof deck; 68.4 m with the roof allowance", "The plot minus the setbacks" and the other fact hints are `title` attributes.
  - They never show on touch and are not read on keyboard focus.
  - The headline's "Height 67.2 m" against the checklist's "Top 68.4 m with roof" looks like an inconsistency unless you hover.
- **Change:** show "67.2 m, 68.4 m with roof" in the headline cell, and drop the tooltips.

### 17. Analyst trust details
- **Internal codes on screen:** the open-space row reads "Largest of: Z-OSR 600 sq m, B-OPEN-BKK 570 sq m, B-OPEN-HR 570 sq m, B-OPEN-55 240 sq m". Use rule names ("4% of floor area 600; 30% of plot 570; 30% of largest floor 240").
- **Same rule, two numbers:** open space required is 600 sq m in the checklist (design A) but "607.2 sq m at the cap, shown rounded up: 608 sq m" in the summary's rules table, with no label saying which design or state each refers to.
- **Office "Lettable 3,747 sq m":** this is half the condo figure with the same floor area, and nothing on screen says it is parking at 1 per 60 sq m coming out of floor area (`1440-light-11b-office-results.png`). Add "after 4,500 sq m of parking" under the figure.
- **Thai and English names for the same road:** "Sukhumvit Soi 49" in the edge card, but "ถนนสุขุมวิท 49 (ซอยกลาง)" in the notes, the checklist, the rules and the summary. The checklist wraps it mid-word ("(ซอย / กลาง)"). The planned-road code prints Thai numerals: "(ข๔๑)". Use the English name everywhere, with Thai once in the road card. Write the code as "road ข41".

### 18. Loading and first load
- **Screen:** `1440-light-00-loading.png`, `1440-light-01-empty.png`.
- **What is wrong:**
  - During load the footer says "Site data: BMA City Planning, an unknown date."
  - The loading card says "0.0 MB" while its bar is a quarter full.
  - "Draw plot" and "Load example" are enabled while loading, and the loading card sits exactly where you draw. Clicks under it are lost; in my first run, 2 of 4 corners were swallowed.
  - The empty right panel is a 91 px glass card holding one sentence.
  - The empty-state camera ignores the left panel, so "Queen Sirikit National Convention Centre" is cut to "kit National / on Centre" at the panel edge.
- **Change:**
  - Hide the date until it is known.
  - Disable Draw until the data is ready.
  - Hide the right panel until a plot exists.
  - Pad the camera for the panels.

### 19. Keyboard and screen reader
- **Measured over 140 Tab presses (`kb.json`).**
- **Good:**
  - Every icon button has a name ("Zoom in", "Use the dark theme", "Corner 1 of 5", "Add a corner on edge 1").
  - Focus is visible (2 px solid ink, 2 px offset).
  - Escape closes Sources and returns focus to the Sources button.
  - Escape cancels drawing.
- **Wrong:**
  - Tab goes first to the map canvas, then through 10 map handles, and only then reaches the panel. There is no skip link.
  - The number inputs inside steppers report `outline: none`. Focus shows only on the wrapper, which is fine visually but worth checking with Windows high contrast.
- **Change:** put the panels first in DOM order, or add a "Skip to inputs" link. Move the handles after the panel in tab order.

### 20. Smaller visual inconsistencies
- **Glass radii:** panels 22 px, map tools 16 px, footer bar 14 px, phone credit 999 px. Use 22 for panels, 16 for every floating bar.
- **Width 820:** the footer truncates the credit to "Map: ©..." (`820-light-03b-example-A-results.png`).
- **Dark mode is near-black, not pure black:**
  - Roads (#1b1b1d) against ground (#000) are 1.22:1 and buildings (#2b2b2e) 1.49:1, so the street grid all but disappears.
  - Several greys lean blue (#3b3b40, #b4b4b9, glass rgb 18,18,20).
  - Fix: roads #2a2a2a, buildings #333333, and neutral greys only.
- **Light mode graphic contrast:** the road-edge pink is 2.69:1 against the ground and the setback orange is 2.24:1. Graphics need 3:1; add a 1 px dark casing.
- **Sticky headline:** content scrolls under it with half-cut lines visible at its lower edge (`1440-light-04-rule-*`, y≈226). Add a hairline and a 12 px fade.

---

## Each of the three people

1. **First-time visitor, 60 seconds.**
   - Reads the left panel, clicks Draw plot, and draws a 78 ha plot at city zoom (item 2). Or clicks Load example, sees a tower and four cards, clicks B, and B vanishes (item 1).
   - Never finds the rule chips, which are 5,000 px down the right panel (item 4).
   - Leaves knowing "this makes a tower" but not "each rule visibly changes it".
2. **Analyst.**
   - Can trace a number to its clause: rule rows open to source and clause, and the summary lists the documents.
   - Stalls on:
     - the map's 15.0 m label against the typed 8.0 m (item 7);
     - open space 600 against 608 (item 17);
     - internal rule codes (item 17);
     - an unexplained lettable area for offices (item 17);
     - a print summary that drops its first section and prints at 5.4 pt (item 5).
   - Compare works only as a cramped table (item 15).
3. **Hostile judge.**
   - Will screenshot design D's empty envelope (item 1), and the labels over the tower and the stripes (item 3).
   - Will spot the "Not allowed" paragraph printed twice with "a 8 m road" (item 11), and "Place 3 corners, 5 placed" (item 10).
   - Will notice the red "Secondary copy" tags (item 9) and the Thai road name inside English sentences (item 17).

---

## Copy: line by line

| On screen now | Problem | Replace with |
|---|---|---|
| "Draw the plot on the map, corner by corner, or start from an example on Sukhumvit Soi 49." | long | "Draw a plot, or load an example." |
| "Place 3 corners" (26 px) + "2 placed" + draw bar "Tap the map to place corner 3" + "Click or tap the map to place corners. Close on the first corner, press Enter or use Finish." | said three times | Draw bar only: "Corner 3: tap the map". Panel hint: "Close on the first corner or press Enter." |
| "Finish outline" (panel) / "Finish" (bar) | two labels for one action | "Finish" in both |
| "Drag a corner to move it. Use the small handle on an edge to add a corner. Select a corner and press Delete to remove it." | tutorial text | delete; show it once as the draw bar's text after Finish, for 4 s |
| "Remove selected corner" | dead button | delete |
| "A private road counts as a neighbour: set its edge to Neighbour." | explainer | delete; the Road option's menu text says "Public road" |
| "Auto: neighbour, no road runs along this edge" (×4) | repeats | "auto" suffix on the kind |
| "Planned road in the 2013 plan (ข๔๑)." | Thai numerals | "2013 plan, road ข41" |
| "Up to 20% more floor area, earned through one of three routes." | says nothing the control does not | delete |
| "Of the floor area. An assumption, not a rule." | section is already "Assumptions" | "Share of floor area" |
| "A judgment call: a paved fire lane is usually not planted area." | process | "Usually paved, so not planted." |
| "Draw a plot to see the rules that apply, the space a building may fill and the designs that fit." (right panel) | filler card | delete the card |
| "The plot covers 6 existing buildings, shown faded on the map. The designs assume the plot is cleared." | long | "Assumes the 6 existing buildings are cleared." |
| "ถนนสุขุมวิท 49 (ซอยกลาง) is planned at 16 m: setbacks and the fire lane are measured from the planned line; frontage tests and the height slope use today's 15 m." | Thai name, long | "Soi 49 is planned at 16 m: setbacks use 16 m, frontage and slope use 15 m." |
| "Limited by height: a low-rise building stays under 23 m and under the height slope, so 815 sq m of its floor area cap cannot be used." | long | "Limited by the 23 m low-rise height: 815 sq m of the cap unused." |
| "Ground plate trimmed 7.6 m from the rear for open space, planting or the road-facing line." | "or" is the engine shrugging | name the binding one: "Rear trimmed 7.6 m for planted area." |
| "The last 2 sq m are below the minimum plate of 80 sq m and are left unbuilt." | noise | delete |
| "Does not fit: Not allowed: a high-rise ... (longest frontage 42.00 m on a 8 m road)." ×2 | doubled, grammar | see item 11 |
| "Change the offered design and see which rules it breaks. This does not change the inputs." | explainer | delete |
| "Every plate scaled about its centre, 60 to 110% of its width." | the slider shows this | delete |
| "Reset to the offered design" | long | "Reset" |
| "Top 68.4 m with roof; limit at the top floor's nearest point 68.4 m" | hard to parse | "68.4 m with roof; limit 68.4 m" |
| "Largest of: Z-OSR 600 sq m, B-OPEN-BKK 570 sq m, ..." | internal codes | rule names, as in item 17 |
| "Required / Provided" vs "Required / Here" | two label sets | "Required / Design" everywhere |
| "Tower: 23 m or taller, or 10,000 sq m or more. Low-rise: under both. Each has its own setbacks." | fine but long | "Tower: 23 m+ or 10,000 sq m+." |
| "Orange strips on the ground: the setbacks taken off the plot. Select it again to clear." (and the other three) | the second sentence is an instruction the pressed state already gives | drop "Select it again to clear." |
| "Pick a colour or open a rule to see on the map what it removed." | fine | keep, at the top of the chips |
| "The link carries every input, so it reopens this case." | explainer | delete; button toast "Link copied" |
| "This is a feasibility study, not a permit check." (panel footer) | repeated in the summary | keep in the summary only |
| "Site data: BMA City Planning, an unknown date." | loading artefact | hide until known |
| Sources callout "The city publishes no licence for its map data ... A real product would ask the department for permission in writing." | process note in a client screen | move to README |
| Summary "The rules, sources and assumptions are listed below." | filler | delete |
| Summary "Reopen this case: http://localhost:5183/#v=1&d=..." | raw URL | "Open online" link |

---

## Answers to a to i in short

- **a. 3D scene.**
  - Which volume is which: no in light mode (item 3), and the selected design is invisible for B, C and D (item 1).
  - Countable storeys: A's floors do read as countable plates. Keep that.
  - Height slope: not legible as a slope (item 8).
  - Map colours against the rules list: they match the tokens (orange, purple, green, blue), but on the map only purple and the blue fire lane are visible by default.
  - Hidden at the default camera: the large neighbour on the west side covers the low floors of C and D, and the tower hides the rear setback and planting.
  - Camera on load: sensible framing, but road labels draw over the result.
- **b. Each rule visibly changes it:** height slope and floor area yes; setbacks barely; open space no (item 8).
- **c. Right panel:** see item 4 for the order, and the cut list below.
- **d. Copy:** see the table above.
- **e. Glass.**
  - Legibility holds. Every text pair sampled over real map pixels was at least 4.5:1, apart from disabled controls. Muted ink over the darkest building is 7.56:1 in light and 8.39:1 in dark.
  - The glass is 84% (light) and 80% (dark) opaque, so it reads as frosted but is close to solid.
  - Shadows match across panels. Radii do not (item 20).
  - Edge alignment is good: 16 px outer margin everywhere; the footer and the map tools share a right edge at 1036.
- **f. Colour:** see item 9 for jobs, items 3 and 20 for graphic contrast.
  - No text pair in the UI falls below 4.5:1 apart from the disabled "Remove selected corner" at 2.88:1.
  - Pass and fail always carry icon plus word. Good.
- **g. Phone:** see item 13. The map stays useful with the sheet at peek (upper 447 px). The design is drawn at about 140 px tall, which is readable.
- **h. Keyboard:** see item 19.
- **i. Print:** no, see item 5.

---

## Cut entirely

1. The "Remove selected corner" button.
2. The 6-row map key. Label the map directly.
3. The "Track" segmented control under Allowed space. It should follow the selected design.
4. The four informative checklist rows that duplicate the rules list.
5. The other track's rules while a design is selected. Collapse them under one line.
6. The right-panel placeholder card on first load.
7. The app title block in the phone peek sheet.
8. The how-to hints: drag corners, private road, bonus routes, push explainer, plate-scale range, link explainer.
9. The licence callout in Sources.
10. The raw URL in the summary.

## Genuinely good, keep through the fixes

1. The headline strip: six figures plus one sentence on what limits the plot. "Limited by the floor area cap: 14,997 sq m of the 15,181 sq m allowed" is the best line in the tool. It did not shift by a pixel across three pushes (measured), and the design cards keep an equal height of 185 px.
2. Failure rows: red tint, cross icon, the word "Fail", and the exact overage ("Over by 1,408 sq m", "Floor 25 is 12.8 m over the slope (210 sq m above it)").
3. Design A's stacked plates with gaps, which read as countable storeys.
4. The floor-by-floor table: running totals that add to the headline, tabular figures, precision kept (3.2, 799, 14,997).
5. Rule rows: a family-colour bar, a binding marker and a verification label on every rule, opening to source and clause. The idea is right; only the colours need fixing.
6. The road edge in pink on the map, matching the pink swatch on its edge card.
7. Plot area also given in rai, ngan and square wah.
8. Native dialogs with Escape and focus return; every icon button named; visible focus rings.
9. Text contrast on the glass over the real map, in both themes.
10. The light theme's calm, paper-like basemap, and the one-zone island of buildings on first load. It reads instantly as "this zone".
11. The whole case lives in the URL.
