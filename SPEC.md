# Plot feasibility tool, Bangkok zone ย.10-4: build spec

Written before any code. Sources: `BRIEF.md`, `research/regulations.md` (rule ids below refer to its table), `research/site-data.md`, `research/risk-checks.md` (in progress; items marked PENDING wait on it).

## 1. What it is

One screen. A developer or their analyst draws a plot on a map of Sukhumvit Soi 23 to 53, confirms the road it faces and picks a building type. The tool shows, live:

1. the rules that apply, each with its number, the legal source and how we verified it;
2. the space a building may fill, in 3D among the real neighbouring buildings and roads;
3. at least two designs that fit, each with a pass/fail checklist and a floor-by-floor area table.

It is a feasibility study, not a permit check. It never claims certainty the research does not have.

## 2. Scope

- Zone: ย.10-4 only (2013 plan, in force). A plot not wholly inside the zone outline is refused with the name of the zone it falls in.
- Building types: condominium (verified) and one second type, PENDING check 1 (expected: office).
- Out: flat layouts, cost and revenue, structural or fire design, other zones, the 2027 draft plan (shown only as a note).

## 3. Inputs

| Input | How | Default |
|---|---|---|
| Plot | Click corners on the map; drag corners; add or remove a corner; clear | none |
| Edge type | Each plot edge is `road` or `neighbour`. Auto: an edge is `road` if its midpoint lies within 4 m + half the road's legal width of a road centreline and runs within 30 degrees of it. The user can flip any edge. | auto |
| Road width | Per road edge, the legal road-reserve width in metres, pre-filled from the city road register, editable 2 to 60 m. If the register has none: empty, and the tool asks for it. | register |
| Building type | Segmented control | Condominium |
| Floor-to-floor height | 2.8 to 4.5 m | 3.2 m |
| Floor area bonus | 0, 5, 10, 15, 20% with the route named (rule Z-BONUS) | 0% |
| Sellable share | 50 to 90% of floor area | 75% (assumption, labelled) |
| Aim for (added 8 Dec) | Most floor area or most sellable area (15.G) | Most floor area |
| Useful floor depth (added 8 Dec) | 5 to 20 m, the farthest a sellable room may be from an outside wall (15.H) | 8 m condominium, 12 m office (assumption, labelled) |
| Count parking floors in floor area | switch, PENDING check 2 | counted |

All inputs live in the URL, so a link reopens the same case.

## 4. Rules the engine applies

Symbols: A plot area; W road width; GFA total floor area; H height; F_max largest floor.

**Classification**
- HR (high-rise): H ≥ 23.00 m. XL (extra-large): GFA ≥ 10,000 sq m. (B-HR, B-XL)
- Two tracks are evaluated for every plot:
  - **Tower track** (HR or XL allowed): needs one road edge ≥ 12.00 m long on a road with W ≥ 10.00 m; W ≥ 18.00 m if GFA > 30,000 sq m (B-FRONT). If it fails, the tower track is shown as "not allowed" with the reason.
  - **Low-rise track**: H < 23.00 m and GFA < 10,000 sq m. Always evaluated.

**Floor area cap**: GFA ≤ min(8 × (1 + bonus), 10) × A. (Z-FAR, Z-BONUS, B-FAR10). On the tower track with W < 18: also GFA ≤ 30,000. On the low-rise track: GFA < 10,000.

**Setbacks, per edge; the largest applicable wins**
- Tower track: 6.00 m from every edge, road and neighbour (B-HR-SB).
- Low-rise track, road edge: W < 10: 6 − W/2 m from the edge (6 m from the centre line); 10 ≤ W ≤ 20: W/10; W > 20: 2 m (B-SB-ROAD). Never less than 0.
- Low-rise track, neighbour edge: 2 m up to 9 m high, 3 m above 9 m (walls with openings, B-SIDE-BKK), and at least 1 m up to 15 m, 2 m above 15 m (B-AROUND). Implemented as: floors whose top is ≤ 9 m use 2 m; floors above use 3 m.
- The fire lane (B-FIRE) is checked as: the 6 m ring between plot and tower is unbroken and reaches a road edge.

**Height slope** (B-HEIGHT): at any point p, height ≤ 2 × (distance from p to the road edge line + W), for the nearest road. With several road edges, each road gives its own limit and the plot takes the most generous one where MR 55 clauses 45 and 46 apply (corner or parallel roads): we apply the wider road's limit to the part of the plot within 60 m of the wider road, and the narrower road's limit beyond (B-HEIGHT-2, simplified; written up as a judgment call).

**Open space**: required = max(0.04 × GFA, 0.30 × A, 0.30 × F_max) for condominiums (Z-OSR, B-OPEN-HR, B-OPEN-BKK, B-OPEN-55). Ground coverage ≤ A − required. Planted and permeable ≥ 50% of the required open space (Z-GREEN); the paved fire lane does not count, so the check is: open area outside the fire lane ≥ planted requirement.

**Facade** (B-FACADE): the building face toward the road is longer than 1/8 of the building's perimeter and within 20 m of the road.

**Parking** (P-PARK): count only, shown as a number of spaces and the floor area they take at 30 sq m a space. PENDING check 2 on whether it counts toward GFA.

**Clashes, settled**
1. Three open-space rules disagree: take the largest.
2. Road setback versus the 6 m tower setback: the larger at each edge.
3. High-rise is measured to the roof deck; the height slope to the top of the structure. We use the top of the top floor for both and say so.
4. Zone FAR versus the 10:1 cap: the smaller (in this zone the cap never binds).
5. A road edge shorter than 12 m, or a road narrower than 10 m: tower track off, low-rise track on.

## 5. Geometry

- All geometry is done in metres on a local flat projection centred on the plot (equirectangular; error under 1 cm over 500 m). Areas are planar.
- **Plot checks**: at least 3 corners; no self-crossing; area 100 to 100,000 sq m; wholly inside the zone outline; at least one road edge. Each failure gives a plain sentence and no result. Corners closer than 0.3 m are merged. Winding is normalised.
- **Buildable footprint** = plot minus, for each edge, the strip within that edge's setback distance (edge segment buffered, clipped to the plot). Works for dented (concave) plots. May split into several pieces: all are kept and shown; designs use the largest piece.
- **Floor slices**: floor k (1-based) has its top at k × floor height. slice_k = buildable footprint (for that track and that height band) ∩ { points whose height limit ≥ top of floor k }. For one road this is the footprint minus the strip within (top_k / 2 − W) of the road edge line. A slice under 80 sq m ends the stack.
- **Allowed space** = the stack of slices. It is drawn as the slices themselves (so what is drawn is what is counted) with a smooth outer skin.
- **Rule attribution**: for the view "what each rule removed", the engine also returns, per rule, the region it removed: setback strips at ground, the wedge above the height slope, and the floors lost to the floor area cap.
- Performance: one full evaluation under 20 ms for a 30-corner plot; evaluated on every drag frame.

## 6. Designs

Generated from the slices, not hand-drawn. Each returns floors (level, top height, plate area, running total), GFA, FAR used, height, coverage, open space required and provided, planted area, parking spaces, sellable area, and the checklist.

- **A. Full block** (tower track): fill every slice from the ground up until the floor area cap; the last floor is trimmed to land on the cap. Shortest building, largest plates.
- **B. Straight tower** (tower track): the same plate on every floor: the plate the height slope leaves at the top floor (so it sits back from the road where the slope cuts the front), trimmed from the rear for open space and planting. It rises to the cap if a straight tower can reach it (then it is the tallest straight tower that does), otherwise to the number of floors that holds the most. Where the slope binds it is usually shorter than A, with about A's ground plate on every floor (example plot as moved on 8 Dec, DECISIONS 59: A 21 floors, 67.2 m; B 17 floors of 680 sq m, 54.4 m). Renamed from "Slim tower" on 8 Dec; see DECISIONS.md 23.
- **C. Low-rise** (low-rise track): fill slices under 23 m; GFA under 10,000 sq m.
- When the tower track is off, the tool shows C and **D. Courtyard low-rise** (C with a reduced plate that leaves 40% of the plot open), so there are always two. Superseded: C and D are defined in 15.G.
- **Push a design**: plus and minus floors and a plate scale (60 to 110%). The checklist updates live and may fail; a failed row names the rule and by how much.

**Checklist rows**, each with required, provided, pass or fail, source: zone and use; frontage and road width; floor area ratio; height slope; setbacks; fire lane (tower); open space; planted share; facade; class (high-rise or not). Informative rows without pass or fail: parking spaces; no area-specific height limit found (PENDING check 3).

## 7. Edge cases and expected results

| Case | Result |
|---|---|
| Fewer than 3 corners | Prompt to keep clicking; no result |
| Self-crossing outline | "The outline crosses itself"; no result |
| Plot partly or wholly outside ย.10-4 | Refused; names the zone under the first outside corner |
| Plot over a road or over existing buildings | Allowed, with a note listing what it overlaps |
| No edge near a road | "Pick the edge that faces the road"; edges are clickable |
| Road width missing in the register | Field empty and required |
| Road under 10 m | Tower off with reason; low-rise designs shown |
| Road edge under 12 m long | Tower off with reason |
| Corner plot, two roads | Both road edges set back; height uses the wider road within 60 m of it |
| Thin plot where 6 m setbacks leave nothing | Tower off: "setbacks leave no room"; low-rise evaluated |
| Dented plot whose footprint splits | All pieces shown; designs on the largest; note |
| Tiny plot (under 100 sq m) or huge (over 100,000 sq m) | Refused with the limit |
| GFA cap reached below the slope | Floor area row shows the cap as the binding rule |
| Slope reached below the cap | Height slope row shows as binding; unused floor area stated |
| GFA over 30,000 on a road under 18 m | Capped at 30,000 with the reason |
| Corner dragged every frame | No flicker, no stale numbers, no reload |
| Bad or old link | Falls back to an empty map with a note |

## 8. Numbers shown

- Plot area in sq m and in rai-ngan-square wah (1 rai = 1,600 sq m, 1 ngan = 400, 1 sq wah = 4).
- Areas to the nearest sq m, heights to 0.1 m, ratios to 2 decimals. Totals are sums of the shown rows, so they add up on screen.
- Every rule row: required, provided, source document and clause, verification label (legal text, secondary copy, not verified).

## 9. Architecture

```
app/
  src/rules/      rule table as data: id, text, source, clause, verification, parameters per zone and building type
  src/engine/     pure TypeScript, no DOM: geometry, tracks, slices, designs, checklist. Unit tested.
  src/data/       loaders for the baked files (zone, buildings, roads, stations)
  src/scene/      MapLibre map + three.js layer: surroundings, plot, allowed space, designs
  src/ui/         panels: inputs, rules, designs, floor table, summary
  src/state/      one store; URL sync
```

- Vite, React, TypeScript, MapLibre GL, three.js, a polygon clipping library, Vitest. No server, no keys, no database. Hosted on Vercel.
- The engine takes plain inputs and returns one result object; the scene and the panels only draw it. A new zone or building type is a new row of parameters, not new code.
- Site data is baked into `public/data/` (see `data/baked/README.md`); nothing is fetched from the city server at run time.

## 10. Look

Owner's direction, 7 Dec: original to this app, nothing copied or imitated from any other project. Frosted glass and Thai colours.

- The 3D map is full-bleed. Every panel is a frosted-glass card floating over it: translucent surface, backdrop blur, a light inner border, large rounded corners, one soft shadow. A solid fallback where blur is unsupported. Text holds 4.5:1 contrast over any part of the map.
- Glass is for surfaces only. No decorative gradients, glow or neon.
- Light by default; dark theme is a true black map with dark glass.
- Colours: the Thai colours of the days of the week, chosen by the owner from a drawn board on 7 Dec. One hue per rule family, used identically in the 3D view and the rules list: setbacks Thursday orange #F08A24, height slope Saturday purple #7A4FBF, floor area Wednesday green #2E9E6B, open space Friday blue #2F7FD1. Accent Monday yellow #E9B824 (fill behind dark text only). Road edges Tuesday pink #E86A9A. Failures Sunday red #D64545, always with an icon and words. Pass and fail never rely on colour alone. All colours are variables in one tokens file, read by the map layers at run time; the dark theme uses lighter shades of the same hues.
- Figtree, hierarchy by weight, 44 px targets, visible focus, reduced motion respected, no monospace labels, no oversized headings, numbers never rounded beyond section 8.
- Inputs on the left, rules and designs on the right. On a phone: map on top, panels in a glass bottom sheet.

## 11. Tests

- The worked example in `research/regulations.md` section 3 (1,598.4 sq m trapezoid, 12 m road) as a fixed test: cap 12,787; required open space 511.5; front setback 6 m; 36 m allowed at the front line.
- One fixed test per rule and per row of section 7.
- Random plots (convex, dented, thin, tiny): slices never leave the plot; slice areas never grow with height; GFA never exceeds the cap; designs that are offered always pass their own checklist; totals equal the sum of floors.
- An independent attempt to break the running app before any "done".

## 12. Build order

1. Scaffold, baked data on the map, real buildings in 3D, plot drawing. Deployed.
2. Engine with tests; rules list and allowed space drawn.
3. Designs, checklists, floor table, push-a-design.
4. Rule attribution view, summary page, link sharing, phone layout, dark mode.
5. Break test, fixes in one batch, design check, final deploy.

## 13. Data in, data out, and keeping it clean

**In**
1. The user's inputs (section 3). Checked on every change (section 5); bad input gives a plain sentence, never a wrong number.
2. City files, fetched once by `scripts/bake-data.mjs` and shipped with the app: zone outline, buildings with heights, roads with legal widths, stations. Used in calculations: the zone outline and road widths only. Buildings and stations are context.
3. The rules table, typed by us from the legal texts. Every number in the engine comes from this table; no rule number is written anywhere else in the code.
4. Basemap tiles. A background picture only; never used in a calculation.

**Out**
1. The screen: rules list, allowed space, designs, checklists, floor tables.
2. A link that carries the inputs and reopens the same case.
3. A one-page printable summary with the assumptions and sources listed.
4. Nothing else. No server, no account, no tracking; the plot never leaves the browser except inside a link the user copies.

**Checks at bake time (the script fails loudly on any of these)**
- The zone's floor area ratio and open space ratio from the city server must equal the numbers read in the legal text (8 and 4). Two independent sources must agree.
- No duplicate building ids; every outline closed and valid; heights between 0 and 400 m; counts within the expected range.
- Road widths between 2 and 60 m; roads with no legal width kept as "unknown", never guessed.
- `meta.json` records, per file: source layer, fetch time, counts, share with a height or width, known gaps.
- A hand check, recorded in `DECISIONS.md`: the five tallest buildings compared with their published heights.

**Checks on the rules table**
- Each row: document, clause, Thai quote, link, and a verification label (legal text, secondary copy, not verified).
- A second independent source for each number (risk check 5).
- A non-Claude model derives the rule table from the sources without seeing ours; differences are resolved against the text.
- The worked example and one test per rule pin the numbers.

**On screen**
- A pre-filled road width says it came from the city register and stays editable.
- A building with no known height is drawn differently.
- An unverified rule is shown as unverified, not hidden.
- A Sources panel lists every file and legal document with its date, counts and gaps.
- Assumptions (floor height, sellable share, parking) are labelled as assumptions.

## 15. Amendments after the independent review (these override anything above)

The review is `research/spec-review.md` (21 findings). All are accepted. Where this section and an earlier section disagree, this section wins. Shared types are in `app/src/types.ts`.

**A. Inputs and state**
1. Corners have stable ids; edge settings are keyed by the start corner's id. Splitting an edge gives both halves its settings; merging keeps road over neighbour and the wider width. Auto-detection only ever changes edges the user has not touched. Corners under 0.3 m apart merge on release, never mid-drag.
2. Edge kinds: road, neighbour, waterway (with its width). A private road is set as neighbour, and the screen says so.
3. Road width is stored per road, not per edge. Edges on the same road share one width.
4. New inputs: roof allowance (default 1.2 m, 0 to 6), bonus route (affordable, water, green), fire lane counts as planted (default no), average unit size (default 60 sq m).
5. While the outline is invalid mid-drag, the last valid result stays on screen, greyed, with the error beside it. The camera never refits during a drag; it refits once when a plot is closed.
6. The link stores every resolved value (including widths taken from the register) and a data version and plan version. The aim (`a=s`) and a useful depth set by hand (`ud=`) are written only when they differ from the defaults, so every older link opens as before (8 Dec).
7. On a phone there is an explicit Draw mode, so tapping to add a corner never fights with panning.
8. Pushed designs reset on any input change except theme, with a note. A design pushed across 23 m or 10,000 sq m is re-classed and re-checked under the other track's rules, and says why.

**B. Projection**
Local flat projection using the WGS84 ellipsoid's two radii of curvature at the plot's centre (not a sphere). Engine metres never go to the map directly; convert back through longitude and latitude.

**C. Roads and frontage**
1. Road edges are grouped into roads by road key. A frontage is a contiguous chain of edges on one road with turns of 30 degrees or less; its length is the sum of the chain.
2. Tower track is allowed if some chain is at least 12.00 m on a road at least 10.00 m wide. Above 30,000 sq m it needs a chain of at least 12.00 m on a road at least 18.00 m wide; otherwise floor area is capped at 30,000.
3. The condition that the road continues at that width to another public road is a checklist row marked "assumed, not verified".
4. A road edge with unknown width blocks the result and asks for the width.

**D. Height slope**
1. For each road, build its far boundary: the chain of road edges on that road, offset outward by the road width, with both ends extended 100 m along the end segments. The height limit at a point is 2 x the distance to that far boundary.
2. Floor k is allowed where the limit is at least (k x floor height + roof allowance). So slice_k = footprint minus the buffer of the far boundary by (k x floor height + roof allowance) / 2.
3. Several roads: each point takes the limit of its nearest road. Overrides: on a corner plot (two roads meeting at a plot corner) the wider road's limit applies to the whole plot, and a checklist row tests that the building is no longer than 60 m along the narrower road (MR 55 clause 46). For two roughly parallel roads no more than 60 m apart, where the building's face on the wider road is no longer than 60 m, the wider road's limit applies (clause 45). Otherwise nearest road. This reading is logged as a judgment call.
4. The high-rise class is measured to the top of the top floor (roof deck). The slope is measured to the top floor plus the roof allowance.

**E. Setbacks**
1. Tower track: 6.00 m from every edge, including waterways.
2. Low-rise track depends on the building's own height H, so the stack is solved for each candidate number of floors:
   - Neighbour edge: 3 m on all floors if H > 9 m or the building has 3 or more storeys; else 2 m.
   - Road edge: the larger of the road-width rule (section 4) and the all-around rule (1 m up to 15 m, 2 m above 15 m).
   - Waterway edge: 3 m if the waterway is under 10 m wide, 6 m if 10 m or more.
   - Corner splay: where two roads 3 to 8 m wide meet at under 135 degrees, cut a 4 m by 4 m chamfer.
3. Setback strips are edge buffers with the chain's end segments extended, so a round buffer end never leaves extra room where a wide setback meets a narrow one.
4. Every plate is opened (inset 4 m, then grown 4 m) so no part is narrower than 8 m. On the low-rise track the radius is 2 m, so no part is narrower than 4 m (amended 8 Dec, DECISIONS 62: an assumption, not law). Pieces under 1 sq m are dropped. The piece used is chosen at ground and followed upward. Minimum plate: 300 sq m on the tower track, 80 sq m on the low-rise track.
5. Coordinates are snapped to 1 mm before clipping. If the clipping library throws, the last good result stays with a note.

**F. Open space, planting and the fire lane**
1. Required open space = max(4% of floor area, 30% of plot, 30% of the largest floor). Nothing may overhang open ground: the ground plate limits every floor above it.
2. Coverage is solved as a fixed point: start from the floor area cap, compute required open space, trim the plate, recompute floor area, repeat until stable (two passes are enough).
3. Tower track: the fire lane is a 6 m band around the ground plate, clipped to the plot. Planted area = plot minus ground plate minus fire lane band (or plot minus ground plate when "fire lane counts as planted" is on). Required planted area = 50% of required open space.
4. Every offered design satisfies open space and planted share by construction: the plate is trimmed from the side farthest from the road, by search, until both pass. This is a design constraint as well as a checklist row.

**G. Designs**
- A. Full block: every slice from the ground up, after F, until the floor area cap. The last floor is trimmed from the road side so the total lands on the cap rounded down to a whole sq m.
- B. Straight tower (named Slim tower until 8 Dec): the slice at the height needed to reach the cap, used unchanged on every floor (valid by construction, because slices nest). No "placed at the rear". Stops at the cap or the slope. Where it needs a base for the road-facing line rule (16.3), the base is a tower on a small base (amended 9 Dec): one storey, the tower plate joined to the front setback line by a block centred on the tower, no wider than the tower along the road, and only as wide as the 1/8 rule needs (at least 8 m, the narrowest part the clean-up keeps). The search for the tower level and plate measures each candidate on such a base (its width estimated from the tower's perimeter, with half a metre in hand; the built base is never wider). Where the slices allow, the floor area the smaller base gives up goes on top as more floors, so B usually still reaches the cap. If the smaller base fails any row of the checklist, B falls back to the base as wide as the tower and says so in a note.
- C. Low-rise: the low-rise stack with the most floor area, under 23 m and under 10,000 sq m. When the floor area limit is reached (the low-rise limit or the zone cap), several floor counts reach it. C then takes the most floors under 23 m that reach the same shown total, each plate the smallest that still reaches it: equal plates cut from the rear, the last floor trimmed from the road side, every plate at least 80 sq m, every row of the checklist passing (amended 9 Dec). Where no floor count ties (C stopped by open space, planting, the road-facing line, the slope or the 23 m limit), C is the usual fill. Example: a 100 x 120 m plot on a 20 m road gives 7 floors of 1,429 sq m, not 2 floors on 8,400 sq m.
- D. Open low-rise (redefined 9 Dec): the low-rise design with the most floor area among those that keep at least max(40% of the plot, the required open space + 10% of the plot) open. It is found by C's own search with that extra condition, choosing its own floor count and plate (the same tie rule as C), never deeper than C's plate on the same floors, and only with setbacks at least C's (so it stays inside the allowed space drawn). So D never has more floor area than C and never less open ground. D is not offered when it would be C itself: when C already keeps that much open, or the search returns C's floor area on C's ground plate; the screen says so.
- Where fewer than two designs fit, the screen says which track failed and why. "No design fits" is a valid result with reasons. A track that is allowed but offers no design (every design dropped as too small to be a tower, or no plate passes) gives the reason in plain words. A design refused because no plate passes names only the rule or rules that leave no plate: each rule is tested alone, then in pairs (9 Dec).
- The floor area row of a design that is neither high-rise nor extra-large names both limits, the zone cap and the low-rise limit (9,999 sq m), and which one applies.
- The height slope row of a passing design shows the limit measured the way the check measures it when the nearest-point measure reads lower than the top: the height at which the top floor would first have a measurable area above the slope (9 Dec).
- Aim (added 8 Dec). Under "Most floor area" (the default) every design is as above. Under "Most sellable area" each design searches the same free choices (A, C and D: how far the plate is cut back from the rear; C and D also the number of floors; B: the plate level and its cut) for the highest sellable figure (15.H), under the same rules and checks; equal figures go to fewer floors. The design with the most floor area stays unless one strictly beats it, so where both aims give the same design nothing on screen changes. A design chosen this way says in its limit sentence what it sells against the design with the most floor area. Choices are scored on areas (each distinct slice shrunk once) and the best are built and checked exactly; see DECISIONS 55 and 56.
- Push controls: plus and minus floors, and plate scale about the plate's centroid. Pushing can fail any row.
- Facade rule (Bangkok clause 53): computed, but shown as "scope not verified for towers" until clause 52(3) is read.

**H. Numbers**
- Checks run on the displayed (rounded) values. Ratios are computed from displayed totals.
- The floor area bonus row shows its condition with the number filled in: affordable area at least extra floor area / 4; water retention at least plot area / 50 cubic metres per 5%; green rating level 1 to 4.
- Parking: spaces = max(floor area / 120, units when the average unit is 60 sq m or more), labelled "minimum". With "count parking" on, parking area (30 sq m a space) sits inside floor area and comes off sellable area; off, it is assumed in basements, outside floor area. It changes the arithmetic, not the geometry.
- Lit cap (added 8 Dec). Lit area of a floor = its area minus the area of the floor shrunk inward by the useful floor depth. Parking takes the lowest floors first and is exempt; on every other floor the sellable part is the net area times the share, but no more than the lit area. The cap applies under both aims. When it bites, a note gives the floor area more than the useful depth from an outside wall and how much the figure drops, and the sellable sentence shows the deduction. Sources and the pinned cases it moved: `research/sellable-depth.md`.

**I. What is drawn**
- The slices, the coverage-limited ground plate, and a level line where the floor area cap is reached, so changing the bonus or the open space visibly changes the picture.
- Existing buildings inside the plot are ghosted.

**J. Zone**
- The refusal names the zone from the baked neighbouring zones when it can, else says "outside ย.10-4".
- A plot within 50 m of Sukhumvit Road shows: "check the official map for the Sukhumvit frontage".

**K. Engine runs in a Web Worker**, latest request wins, at most one evaluation per frame. The engine itself stays a pure function, callable directly in tests.

**L. Second building type**: ships only if risk check 1 verifies its rules; otherwise the control shows "Office: rules not yet verified" and stays disabled.

**M. Extra fixed tests**: design A's floor table on the worked example after F and D; a dented frontage; a split 13 m frontage; the 2.8 m floor-height side setback; projected area against a known polygon; a corner plot; a canal-side plot.

## 16. Amendments after the risk checks (these override anything above, including section 15)

Source: `research/risk-checks.md`, seven checks.

1. **Office is the second building type** (verified in the legal text). Same floor area ratio (8) and open space ratio (4%) as a condominium. Differences:
   - Use condition: an office over 10,000 sq m is allowed only on a road at least 12 m wide (frontage chain at least 12 m on it) or within 500 m of a rail station platform (plan clause 17(10), 36, 37). We hold station points, not platform edges, so the row shows the measured distance and says "measured to the station point"; between 450 and 550 m it is marked "close to the limit, check on site". On the road route plan clause 36(2) adds two conditions we cannot test (the road stays at least 12 m wide until it joins another public road at least 12 m wide on one side and 8 m on the other, and the plot is within 200 m of that road): they are in the rule statement and on the office checklist as "assumed, not verified" whenever the road, not the station, is what allows the office (added 8 Dec).
   - Open space: 10% of the plot and 10% of the largest floor, in place of 30%.
   - Parking: 1 space per 60 sq m.
   - Units and average unit size do not apply; sellable becomes lettable.
2. **Planned road widenings.** Two cross the zone, both to 16 m: ข๓๘ along Sukhumvit Soi 39 and ข๔๑ from Soi 49 toward Thong Lo. A road edge carries an optional planned width, pre-filled for those two roads by name and editable. Where the planned width exceeds the existing width W, the road setback line and the fire lane are measured from the planned line: every road-edge setback grows by (planned − W) / 2. The 10 m and 18 m frontage tests and the height slope keep the existing width (the cautious reading; logged as a judgment call). The rules list shows the planned line as its own row.
3. **Facade rule applies to every building on a public road, towers included** (Bangkok ordinance clauses 52 and 53, read in full). It is a pass/fail row: the road-facing line is longer than 1/8 of the ground plate's perimeter and no more than 20 m from the road. Designs satisfy it by construction: design B becomes a tower on a base whenever its constant plate would start more than 20 m from the road (one storey, reaching forward to the setback line; since 9 Dec no wider than the rule needs, see 15.G).
4. **A plot with no road edge** stays refused; the message says back plots follow a different rule (clause 52(6)) that this tool does not cover.
5. **Fire lane**: counts as open space, does not count as planted by default; the switch stays. Confirmed that the lane may sit inside the 6 m setback ring.
6. **Parking counts toward floor area by default**, labelled "our reading, no ruling found". Basements, plant floors and balconies count; the open roof deck does not.
7. **The "no dwelling below ground" rule stands** (MR 33 clause 7, second paragraph). It was withdrawn here on 7 Dec after a check that read only the clause's first paragraph, and restored on 8 Dec after a non-Claude check found the second paragraph. The tool never places dwellings below ground, so no number changes; the rule is listed for information.
8. **Informative rows, no pass or fail**: no area-specific height limit found for this zone, with the list of places searched; the 2005 retail ordinance covers the zone (not modelled); hotels and retail are not modelled.
9. **Data licence**: none is published for the city data. The app ships building outlines, heights and road widths only, credits the department, keeps the fetch script, and says so in the Sources panel.

## 14. Judgment calls log

Kept in `DECISIONS.md` as they are made: the call, the reason, the source.
