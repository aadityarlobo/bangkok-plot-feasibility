# SPEC.md review (adversarial, 7 Dec)

I read BRIEF.md, research/regulations.md (all 263 lines) and SPEC.md. I did not read site-data.md or risk-checks.md. The findings are ranked, with the most damaging first. Each one gives what is wrong, an input that shows it, and the change to SPEC.md.

## Ranked findings

### 1. Design A fails its own checklist on the spec's own worked example (fire lane against planted share)
- **What is wrong.** On the tower track every edge is set back exactly 6 m (§4). The fire lane (B-FIRE) is a 6 m paved, uncovered road around the building, so it takes up the whole 6 m ring. §4 says planted area must lie outside the fire lane. Design A fills the whole buildable footprint at ground, so no ground is left outside the ring. Planted area is 0, so A fails Z-GREEN.
- **Input.** The worked example: a 1,598.4 sq m trapezoid on a 12 m road. The footprint is 776 sq m and the open ground is 822 sq m, all of it inside the 6 m ring. The planted requirement is 255.7 sq m. A provides 0 and fails. The §11 test "designs that are offered always pass" breaks, and regulations.md §3 step 6 ("the fire lane fits inside the 6 m ring") misses the same thing.
- **Why it matters.** Open space must be uncovered from the sky down. About 256 sq m of planted ground inside the footprint therefore removes that area from every floor. The plate drops to about 520 sq m, and the headline result for the example (A reaching about 12,787 sq m at 18 floors) changes materially.
- **Change.**
  - Add to §4 Open space: "Tower track: planted area = ground inside the plot, outside the building's ground plate and outside the fire-lane band (a 6 m band around the ground plate, clipped to the plot). No floor may sit over planted area."
  - Make every design's plate, at every floor, leave planted area ≥ 0.5 × required open space. Add this as a design constraint in §6, not only as a checklist row.
  - Log the alternative reading (a grass-block lane counts as permeable) as a judgment call. Pick one reading; do not leave it open.

### 2. Design C (low-rise) ignores the coverage limit and fails open space on ordinary plots
- **What is wrong.** C is defined as "fill slices under 23 m". Low-rise setbacks are only 1 to 3 m, so the ground slice is usually more than 70% of the plot. B-OPEN-BKK (30% of A) then fails. Nothing in §5 or §6 clips slices to coverage ≤ A − required.
- **Input.** A 40 × 40 m plot (1,600 sq m) on a 12 m road:
  - setbacks: road 1.2 m, sides and rear 2 m;
  - ground slice: about 36 × 36.8 = 1,325 sq m;
  - coverage limit: 1,120 sq m.
  - C fails.
- **Change.**
  - In §6, every design's ground plate is the slice intersected with a coverage budget, where required = max(0.04 × GFA, 0.30 × A, 0.30 × F_max).
  - Solve it as a monotone fixed point: start from the GFA cap, compute required, trim the ground plate, recompute GFA, and repeat until it settles (two passes suffice, because 0.04 × GFA ≤ 0.384 A).
  - Upper floors must lie inside the ground plate's uncovered complement, so nothing overhangs open space.
  - State that 0.30 × F_max never binds once 0.30 × A applies and F_max is the ground plate. Keep it as a check only.

### 3. Design B ("placed at the rear") breaks the facade rule (B-FACADE); the facade rule itself is undefined
- **What is wrong.** B-FACADE (BKK ข้อ ๕๓) requires the road-facing building line to be within 20 m of the road. A rear-placed tower on any plot deeper than about 20 m plus the plate depth fails it. regulations.md §3 already proposes a "tower behind y ≈ 20 m", which is borderline.
- **A second problem.** ข้อ ๕๓ applies only to buildings "not subject to ๕๒(๓)/(๖)", and ๕๒(๓) was never transcribed. High-rises may be exempt, in which case the rule should not be enforced on the tower track at all.
- **Input.** The worked-example plot (depth 44.4 m) with B's plate at the rear: its front face sits at y > 20 m, so B fails.
- **Change.**
  - Add a research item: read BKK ข้อ ๕๒(๓) before enforcing B-FACADE on HR/XL buildings.
  - Define the "road-facing line" geometrically: plate edges whose outward normal is within 45° of the direction to the nearest road edge, with length summed.
  - Define B's placement as "the plate slid toward the rear until its road face is 20 m from the road, or not at all if B-FACADE applies".
  - Better still, define B as the slice at height h* used unchanged for all floors. That is valid by construction, because slices are nested. Drop "placed at the rear".

### 4. Low-rise neighbour setbacks are implemented wrongly in three ways
- **(a) MR 55 ข้อ ๕๐ goes by building height, not floor height.** A building over 9 m (and under 23 m) needs 3 m for the whole wall. §4 gives 2 m to floors whose top is ≤ 9 m. regulations.md F17 says to apply the stricter rule.
  - Input: C at 7 floors × 3.2 m = 22.4 m. Floors 1 and 2 sit 2 m from the neighbour, but MR 55 requires 3 m.
- **(b) The Bangkok rule (BKK ข้อ ๕๔) is "3rd storey and up OR above 9 m".**
  - Input: floor height 2.8 m. Floor 3's top is at 8.4 m, so the spec gives 2 m; the law requires 3 m.
- **(c) B-AROUND (BKK ข้อ ๕๕) goes by building height H and applies all around, road edges included.** A building over 15 m needs 2 m on every side from the ground up.
  - Input: W = 12, low-rise H = 19.2 m. The spec's road setback is 1.2 m; the law requires 2 m.
- **Change.** In §4 Low-rise: neighbour edge = 3 m on all floors if H > 9 m, else 2 m. Road edge = max(B-SB-ROAD, 2 m if H > 15 m, 1 m otherwise). Then recompute the slices for each candidate H, because H depends on the stack. Iterate over the number of floors n = 1 to 7.

### 5. The height slope geometry is wrong at road-edge ends, dented frontages and split frontages
- **(a) Contradictory definitions.** §4 says "distance from p to the road edge line" and §5 says "within (top/2 − W) of the road edge line", while setbacks use segment buffers.
  - An infinite line is wrong on a dented frontage: the extension of one road segment cuts through the plot, so interior points get distance 0 and height 2W.
  - A segment buffer is wrong past the ends of the frontage, where the road continues. It gives Euclidean distance to the endpoint (too generous) instead of perpendicular distance to the road's far boundary.
  - Input for the dented case: road edges (0,0)→(10,0)→(15,−5)→(30,−5). The line through the first segment runs inside the plot from x = 15 onward.
- **(b) The legal reference line is the far boundary of the road**, not "road edge distance + W". For a bent road (frontage at a reflex corner) these differ.
- **Change.** In §5:
  - Build each road's far boundary as a polyline. Take the chain of road edges on that road, offset it outward by W, and extend both ends by 100 m along the end segments' directions.
  - Height limit at p = 2 × distance(p, far boundary of the governing road).
  - Slice k = footprint minus {p : 2 × dist(p, far boundary) < top_k}.
  - Implement it as plot ∩ outside-buffer(far boundary, top_k/2), using the same clipping library.

### 6. The two-road height rule (B-HEIGHT-2) is mis-simplified
- **What is wrong.**
  - "The narrower road's limit beyond 60 m" is wrong. Beyond the 60 m zone the law falls back to the nearest road, which may be the wider one.
  - ข้อ ๔๕ needs the roads parallel and ≤ 60 m apart, and a frontage on the wider road ≤ 60 m. The spec checks neither.
  - Two road edges that are neither at a corner nor parallel are undefined.
  - Two edges on the same road are not "two roads" at all.
- **Input.** A deep corner plot: a 30 m road on the front, and a 6 m road along the side for only the first 20 m. A point 70 m back is nearest the 30 m road, but the spec gives it the 6 m limit.
- **Change.**
  - Group edges into roads by road id (from the register), or by a user "same road" flag.
  - Per point, use the nearest road's limit.
  - Override with the wider road's limit only when ข้อ ๔๕ or ๔๖ conditions are tested true: the roads meet within the plot's corner, or are parallel within 15° and ≤ 60 m apart.
  - Also enforce ๔๖'s condition "building length along the narrower road ≤ 60 m" as a checklist row instead of turning it into a 60 m zone.
  - Log as a judgment call that "nearest road to the building" (ข้อ ๔๔) is read per point.

### 7. The spec measures height to the top floor; its own research says to measure the slope to the parapet
- **What is wrong.** regulations.md §5.5 decided: the 2× road plane uses the top of the parapet or roof structures. SPEC clash 3 overrides this silently with "top of the top floor".
- **Input.** The worked example has 11 floors at 35.2 m against a 36 m limit at the front line. A 1.2 m parapet makes it 36.4 m, which fails.
- **Change.** Add an input "roof allowance above top floor" (default 1.2 m, range 0 to 6 m). Use top_k + allowance for B-HEIGHT, and top_k for the high-rise class (B-HR). Record this in DECISIONS.md.

### 8. The 12 m frontage test (B-FRONT) fails on split or curved road edges; the continuity condition is dropped without saying so
- **(a) The test is per edge.** A traced curved soi gives several short edges, and the tower track is refused wrongly.
  - Input: frontage (0,0)→(6.5,0.4)→(13,0). That is 13 m of frontage on one road, but the longest edge is 6.5 m, so the tower is refused.
- **(b) "Road continues at ≥ 10/18 m to another public road" is dropped silently.**
- **(c) "W ≥ 18 if GFA > 30,000" does not say which W** when there are several road edges.
- **Change.**
  - Frontage = summed length of a contiguous chain of road edges on the same road, with consecutive turns ≤ 30°.
  - Tower allowed if some chain is ≥ 12 m on a road with W ≥ 10. GFA above 30,000 is allowed only if a ≥ 12 m chain sits on a road with W ≥ 18.
  - Add a checklist row: "road continues at this width to another public road: assumed, not verified."

### 9. Edge types that exist in ย.10-4 are missing: waterway, planned road line, listed green road, private road
- **Waterway.** Khlong Saen Saep is the north boundary of ย.10-4 (F16). B-WATER and Z-L3 require 6 m from it. Z-L3 makes that strip planted, which clashes with a paved fire lane in the same ring.
  - Input: a plot on the canal bank with the canal edge marked `neighbour`. It gets a 2 or 3 m low-rise setback; the law requires 6 m.
- **Planned road line.** Soi 49 is road ข ๔๑ (F16). Under ข้อ ๓๖ the planned widened line is the setback line. A plot on Soi 49 gets setbacks from the wrong line.
- **Listed green road.** Z-L2 (2 m planted strip on listed roads) binds the low-rise track when 10 ≤ W < 20.
- **Private road.** Every road rule needs a public road. Many Sukhumvit sub-sois are private, and auto-detection will mark them `road`.
- **Change.**
  - Edge types become road (public), road (private: treated as `neighbour` plus B-BACKLOT check), waterway (width), and neighbour.
  - Road edges get "planned width (ก/ข)" and "listed ล.๒" fields. Pre-fill them where the data exists; otherwise show "not checked".
  - Rule rows for B-WATER, Z-L3, Z-L2 and B-BACKLOT.

### 10. Setbacks by subtracting buffered strips: what is right and what breaks
- **What is right.** Subtracting the union of capsule buffers is exact for "distance to the boundary ≥ d". It rounds reflex corners (correct) and gives sharp miters at acute convex corners (correct).
- **Wrong at the ends of a road chain.** The road boundary continues beyond the plot. A capsule's round end under-cuts the corner where a road edge (6 m) meets a neighbour edge (2 m) at an obtuse corner. Extend road-chain end segments as in finding 5 before buffering.
- **Wrong for dented plots.**
  - Slivers and near-degenerate pieces appear.
  - "Designs use the largest piece" is undefined when the largest piece changes from floor to floor.
  - A 2 m-wide strip of 90 sq m counts as a floor.
  - Change: run a morphological opening on each design plate (inset 4 m, then grow 4 m) so plates are at least 8 m wide. Drop pieces under 1 sq m. Choose the piece once, at ground, and follow it upward.
  - Add a minimum tower plate: 300 sq m, or one core plus one flat, with the number stated.
- **Wrong for clipping robustness.** Polygon clipping libraries throw on near-coincident edges. Snap to 1 mm and catch failures: keep the last good result and show a note.

### 11. The projection is not as accurate as claimed
- **What is wrong.** Equirectangular projection on a 6,371 km sphere at 13.75° N is off from WGS84 by +0.50% north–south (meridional radius about 6,339 km) and −0.13% east–west. That is about 2.5 m over 500 m north–south, not "under 1 cm", and about +0.4% in area.
- **Input.** The 1,598.4 sq m plot reads about 6 sq m high, and the floor-area cap about 47 sq m high.
- **Change.** Project to UTM 47N (EPSG:32647) with proj4, or use local ellipsoidal radii M and N at the plot centroid. In the scene, convert back through lon/lat to MapLibre mercator units; never pass engine metres directly.

### 12. The FAR bonus is a free dropdown with no conditions
- **What is wrong.** 20% via affordable housing needs affordable floor area ≥ extra floor area / 4. Water retention needs A/50 m³ per +5%. A green-building bonus needs a certificate level. None appears in the checklist.
- **Input.** Bonus 20% on 1,598.4 sq m: +2,558 sq m with no stated cost.
- **Change.** The bonus row shows its condition with the number filled in, for example "provide ≥ 640 sq m affordable units" or "≥ 128 m³ retention". Water retention scales 5% per A/50 m³, to a 20% cap.

### 13. Edits leave state undefined, and the screen can go stale
- **Add or delete a corner.** Per-edge type, width and overrides are keyed by index. Inserting a corner shifts every index, so the wrong edge becomes the road.
  - Change: give edges stable ids. A split edge gives both halves its own settings. A merged edge is `road` if either half was, with the wider W. Corner merging below 0.3 m happens only on release, not during a drag.
- **Auto-detection against overrides.** Re-running auto-detection while dragging can flip an edge the user set by hand.
  - Change: auto-detection runs only on edges never touched by the user.
- **Invalid during a drag.** Self-crossing gives "no result" each frame, which contradicts §7's "no flicker".
  - Change: keep the last valid result greyed, with the error shown inline.
- **Road width.** Two edges on one road can hold different W.
  - Change: width is stored per road (group), not per edge.
- **Push state.** It is unspecified what happens when the plot, floor height, bonus or type changes after a push.
  - Change: pushes reset on any input change except theme, and the reset is said in a note. Pushes are stored in the URL.
  - After a push, the design's class (HR/XL) is recomputed from the design. A low-rise pushed past 23 m or 10,000 sq m then switches to tower rules and shows why.
- **Plate scale 60–110%.** The anchor point is undefined, and 110% leaves the slice.
  - Change: scale about the plate centroid; setbacks and slope rows then fail.
- **Shared link.** Road widths filled from the register change if the baked data changes.
  - Change: the URL stores every resolved value plus a data and plan version; an old link shows "data changed since this link".
- **Phone.** Tap-to-add a corner conflicts with panning the map, and corner handles need 44 px targets.
  - Change: an explicit "Draw" mode; corner handles at 44 px.
- **Camera.** Not specified. Change: never auto-refit during a drag; refit once when a plot is closed.
- **Existing buildings inside the plot** intersect the envelope. Change: ghost them.

### 14. Floor areas may not add up at the cap
- **What is wrong.** Rows are rounded to 1 sq m, while the cap is 12,787.2.
- **Input.** Rounded rows sum to 12,788 and the FAR row shows "12,788 / 12,787 PASS".
- **Change.**
  - Trim the last floor to floor(cap) whole sq m.
  - Compute every check on the displayed (rounded) values, using the same numbers the user can add up.
  - Ratios are computed from the displayed totals.

### 15. Parking is underspecified
- **What is wrong.**
  - P-PARK's "1 per unit ≥ 60 sq m" needs a unit count, and there is no unit-size input.
  - The "count parking in floor area" switch has no defined effect on the envelope or the designs: where do the parking floors go?
- **Change.** Either add an average unit size input (default 60 sq m) and compute max(units, GFA/120), or show only GFA/120 labelled "minimum, large-building rule". Define the switch: ON means parking floors take part of GFA as the bottom floors of each design; OFF means parking sits in basements outside GFA (B-BASEMENT: no dwelling there), and basements still need the 6 m setback.

### 16. Zone membership is overstated
- **What is wrong.** regulations.md §5.12 says not to auto-assign a zone from coordinates. The Sukhumvit-frontage strip may be a commercial (พ.) zone. "Names the zone under the first outside corner" needs a full zone map, which the spec does not list.
- **Change.** Plots within about 50 m of Sukhumvit Road show a "zone not verified for Sukhumvit frontage" warning row. If only ย.10-4 is baked, the refusal says "outside ย.10-4" without naming another zone. Straddling plots are refused (a judgment call: logged, see (a)).

### 17. The designs are underdefined, and "always two" is false
- **D is vague.** "C with a reduced plate that leaves 40% open" does not say how the plate is reduced. If C already leaves 40% open (its required open space can be up to 38.4%), D equals C.
  - Change: D = C inset uniformly until open ≥ max(40% of A, C's open + 10% of A), plus a courtyard only if the plate is wider than 30 m.
- **A's trimmed last floor has no shape.**
  - Change: trim it from the road side, inside its own slice.
- **Zero designs is possible.** Thin plots on narrow roads can leave nothing on either track.
  - Change: §7 adds "no design fits: the reason per track". §6 says "up to four; at least two where two fit".
- **The cap of 60 floors and B's minimum plate are unsourced.** Add the minimum plate (finding 10).

### 18. "Each rule visibly changes the space" is not met for open space, the bonus or the class
- **What is wrong.** The slices ignore coverage and FAR, so changing the bonus leaves the drawn envelope unchanged.
- **Change.** Draw the coverage-limited ground plate and the FAR-cap level (a horizontal line at the height where the cap is reached) on the envelope. The attribution view shows open space as a ground hatch.

### 19. The second building type is not "a new row of parameters"
- **What is wrong.** An office in ย.10 brings size and road-width use conditions (Z-ROAD-DEF, Z-STATION) and non-residential open-space rules (10% under MR 33 ข้อ ๖(2) and MR 55 ข้อ ๓๓(2), plus Bangkok's separate %). None of these is in the rule table, so new code is needed.
- **Change.** Name the second type and list exactly which rule rows change for it before building. Otherwise ship condo only, with the type control showing "office: rules not yet verified".

### 20. The tests miss the interesting result
- **What is wrong.** §11 tests only the cap, open space, the 6 m setback and the 36 m front limit.
- **Change.** Add these tests:
  - the worked example's A floor table (11 floors × 776, then stepping; cap reached at floor 18 with the last floor trimmed), once findings 1 and 7 are applied;
  - a dented frontage (finding 5);
  - a split 13 m frontage (finding 8);
  - the 2.8 m floor-height side setback (finding 4b);
  - projection area against a known UTM polygon (finding 11).

### 21. Performance target
- **What is wrong.** 20 ms for 2 tracks, up to 60 slices, 4 designs and round buffers on a 30-corner plot, on the main thread, is optimistic.
- **Change.** Run the engine in a Web Worker, latest result wins, and limit evaluation to one per animation frame.

## Rule-by-rule status

| id | SPEC.md | Formula matches law? | Note |
|---|---|---|---|
| Z-FAR | implemented (8) | yes | |
| Z-OSR | implemented (0.04 × GFA) | yes | |
| Z-GREEN | implemented | yes, but see finding 1 | |
| Z-DEF | implicit | partly | Parking switch undefined (finding 15) |
| Z-USE-Y10 | implemented | yes | |
| Z-USE-Y5, Z-ROAD-DEF, Z-STATION | dropped | — | Needed for an office (finding 19) |
| Z-BONUS | simplified | % right; conditions missing | Finding 12 |
| Z-BONUS-PUBLIC | dropped silently | — | Add an "n/a for condo" row |
| Z-L2 | dropped | — | Changes low-rise on listed 10–20 m roads (finding 9) |
| Z-L3 | dropped | — | Khlong Saen Saep (finding 9) |
| B-HR, B-XL | implemented | yes; height datum see finding 7 | Class must be recomputed after a push |
| B-FRONT | simplified | per-edge length wrong; continuity dropped | Finding 8 |
| B-FIRE | simplified | ring check right; clash with planted share | Finding 1 |
| B-HR-SB | implemented | yes | Basements not modelled |
| B-FAR10 | implemented | yes (never binds) | |
| B-OPEN-HR, B-OPEN-BKK, B-OPEN-55 | implemented | yes | Designs don't enforce them (finding 2) |
| B-OPEN-DEF | implicit | — | State "nothing overhangs open ground" |
| B-SB-ROAD | implemented | yes; continuous at 10 and 20 | B-AROUND must be added on road edges (finding 4c) |
| B-HEIGHT | implemented | formula right; geometry wrong | Findings 5 and 7 |
| B-HEIGHT-2 | simplified | wrong beyond 60 m; conditions untested | Finding 6 |
| B-HEIGHT-80 | dropped silently | — | Add a row: "no road ≥ 80 m within 100 m" |
| B-SIDE-55 | merged into the Bangkok rule | wrong (by H, not per floor) | Finding 4a |
| B-SIDE-BKK | implemented | wrong at 3rd storey | Finding 4b |
| B-AROUND | implemented as neighbour only | wrong (by H, all sides) | Finding 4c |
| B-FACADE | implemented | applicability unverified (๕๒(๓)); breaks B | Finding 3 |
| B-BACKLOT | dropped | — | Private roads (finding 9) |
| B-CORNER | dropped | — | Low-rise on 3–8 m corner roads: 4 m chamfer trims the footprint corner. Add as a low-rise trim |
| B-SAMEPLOT | dropped | — | Fine while designs are one building on one piece; say so |
| B-WATER | dropped | — | Finding 9 |
| B-BASEMENT | dropped | — | Only matters if parking goes below ground (finding 15) |
| P-PARK | informative | needs unit count | Finding 15 |

## Clashes the spec does not settle

1. **Fire lane (paved) against the planted share and the waterside planted strip (Z-L3)**, all in the same 6 m ring. Findings 1 and 9.
2. **Open space depends on GFA, which depends on coverage, which depends on open space.** Settle it with the monotone fixed point in finding 2.
3. **A design pushed across 23 m or 10,000 sq m** changes class and setbacks. Finding 13.
4. **Bonus pushing GFA over 30,000 on a road narrower than 18 m.** Capped (settled), but "which W" is open. Finding 8c.
5. **Low-rise track with GFA ≥ 10,000.** Settled: it is XL and goes to the tower track. Say so in §4 so a reader does not expect low-rise setbacks for a 9-storey slab on a big plot.
6. **Building-height rules (MR 55 ข้อ ๕๐, B-AROUND) against per-floor rules (BKK ข้อ ๕๔).** Finding 4.
7. **Several road edges:** same road against different roads, nearest against wider, non-corner and non-parallel roads. Finding 6.
8. **B-FACADE (within 20 m of the road) against a rear tower and the slope's push to the rear.** Finding 3.
9. **Setback of 6 m from the road boundary against a planned road line (ก/ข).** Finding 9.

## (a) Owner's judgment calls, not errors

- Whether a grass-block fire lane counts as permeable planting. This decides whether A survives finding 1.
- Reading "nearest road" in ข้อ ๔๔ per point or per building.
- Whether ข้อ ๔๖'s 60 m is a building length condition or a zone.
- Whether "50% of open space" means 50% of the required or of the actual open space.
- Applying the Bangkok 30%-of-plot rule (s.10 approval not verified).
- Assuming every side wall has openings (2/3 m) rather than allowing 0.5 m blank walls.
- Refusing plots that straddle zones, rather than splitting the FAR by zone.
- Counting parking in GFA by default.
- Which second building type to offer, if any.
- The roof allowance default (1.2 m).
- The minimum plate size and width.

## (b) Cuts if time runs short, in order

1. The rule-attribution view's per-rule removed regions. Keep only the "what binds" row.
2. Design D (only shown when the tower track is off; replace it with "C at 80% plate").
3. The plate-scale control in "push a design" (keep plus and minus floors).
4. The smooth outer skin (draw the slices only).
5. The second building type.
6. Parking area in sq m (keep the count of spaces).
7. The rai-ngan-wah display.
8. B-CORNER, B-SAMEPLOT notes.

Do not cut findings 1 to 8. They decide whether the numbers are right.
