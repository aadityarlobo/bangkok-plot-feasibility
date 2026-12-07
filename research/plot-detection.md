# Can a click find the plot? SAM and the survey, tested on 13 Watthana plots

Tested 8 December 2026. This was research and a prototype only. Nothing under `app/` was changed.

## The verdict

**Do not make any of the three methods the default. Improve hand drawing instead: snap the corners the user places to road edges and building edges. The app already loads that survey data.**

- **SAM from one click (method A) was never good.** That holds for 2 models and 2 crop sizes on all 13 plots. SAM outlines what is visible: a roof, a pool, a block of parked cars, a lawn, a tree canopy. A plot is a legal unit: roof, yard and driveway up to a wall. That wall is often hidden by trees or shadow.
- **The survey cell (method B) was good on 1 of 13 plots and partial on 4.** It assumes one building per plot, and that held on only 5 of the 13.
- **Both together (method C) was never good.** At best it was partial on 5 of 13.
- **No method was right on even 4 of 10.** None is fit to be the default.

## The question

A property developer draws a plot in Sukhumvit Soi 23 to 53 (Watthana) by clicking its corners. That is slow, and the corners land metres off. The proposal was:

1. The user clicks once on the plot in a satellite picture.
2. A Segment Anything model (SAM) proposes the outline.
3. The tool cleans it into a polygon with few corners.
4. The user adjusts it.

It must run fully in the browser, with no server, keys or accounts.

## What was tested

**Imagery.** I used Esri World Imagery tiles.
- Zoom 20 does not exist here. Every zoom 20 tile is a grey "Map data not yet available" image. So zoom 19, at about 0.29 m a pixel, is the finest.
- Two crops were cut around each click:
  - wide: 1024 px, about 297 m across.
  - tight: 512 px, about 149 m across. SAM scales it up, so it stands in for zoom 20.
- I fetched 285 tiles in all (5.5 MB), for the overview pictures and both crop sizes. That is more than "a few dozen", but each site needed about 20.

**Method A: SAM from one click.** It ran in Node on the CPU, using transformers.js 4.3.2 (`@huggingface/transformers`). That is the same library a browser page would use.
- **A1: SlimSAM** (`Xenova/slimsam-77-uniform`), the smallest SAM.
- **A2: SAM 2.1 tiny** (`onnx-community/sam2.1-hiera-tiny-ONNX`), a newer, stronger small model. I added it to check whether a weak model was the problem.
- SAM returns 3 masks, each with a score. The pipeline:
  1. Take the mask with the highest score.
  2. Keep the piece under the click and fill its holes.
  3. Trace the outline.
  4. Simplify with Douglas-Peucker at 1.5 m.
  5. Snap near-right angles (within 12°) to the main direction.
- I also checked the best of the 3 masks, picked with hindsight. Even then, at most 2 of 13 would have been good.

**Method B: survey only.** It uses the city survey the app already ships.
- Road surfaces (`road_areas.json`) cut the land into blocks. So do road centrelines (`roads.json`), widened to their surface width.
- Inside the clicked block, every point goes to its nearest building (`buildings.json`).
- The result is the cell of the building under the click, or of the nearest building. It is simplified the same way as in A.

**Method C: both together.** Both variants are clipped to the B block, so they cannot cross a road.
- **Points:** B's cell becomes SAM prompts. The SlimSAM export accepts no box (transformers.js warns that `input_boxes` is ignored). So the prompt was the click, 3 points inside the cell and 6 points just outside it.
- **Box:** B's cell becomes a box prompt, plus the click, with SAM 2.1. That export does accept boxes.
- The table below shows the box variant. The points variants did no better.

**The 13 clicks.** I chose hard cases as well as easy ones:
- a tower with a perimeter wall, and a tower among houses
- a house with a garden, and one shophouse unit
- a corner plot, an empty lot, and a car park beside the example plot
- a plot under trees, and a large campus
- a long narrow plot beside a soi, and a plot on Sukhumvit Road
- the example plot itself (100.5768, 13.7365), and a low hotel around a pool

**The reference outline for each plot is my own judgment.** No legal boundaries exist for these plots.
- I drew each one by eye on the zoom 19 picture, enlarged 2x with a grid. I followed walls, fences, driveways and road edges.
- The survey outlines were drawn on that picture too, so my corners lean towards survey lines. That favours method B and the snapping figures over SAM.
- My reason for each plot is listed below. 5 of the 13 are low confidence: trees, garden, campus, the main-road row and the example plot.

**How each result was scored.**
- **IoU** is overlap divided by union with my reference. 1.0 means a perfect match.
- **Gap** is the largest distance from the method's edge to the reference edge (the Hausdorff distance), in metres.
- **Verdicts follow fixed rules**, applied to the simplified polygon:
  - **good:** IoU 0.80 or more, and gap 6 m or less. An owner would accept it after moving one or two corners.
  - **partial:** IoU 0.55 or more.
  - **wrong:** anything less.

## Score count

| Method | good | partial | wrong |
|---|---|---|---|
| A1: SlimSAM, click, 149 m crop | 0 | 1 | 12 |
| A1: SlimSAM, click, 297 m crop | 0 | 3 | 10 |
| A2: SAM 2.1 tiny, click, 149 m crop | 0 | 2 | 11 |
| A2: SAM 2.1 tiny, click, 297 m crop | 0 | 3 | 10 |
| B: survey cell, no model | 1 | 4 | 8 |
| C: SlimSAM + survey points, clipped | 0 | 4 | 9 |
| C: SAM 2.1 + survey points, clipped | 0 | 2 | 11 |
| C: SAM 2.1 + survey box, clipped | 0 | 5 | 8 |

## Every click

Reference area and my confidence come first. Each method cell gives the verdict, IoU, gap, area and corner count.
- A1 is SlimSAM on the 149 m crop: the smallest download, and the likely browser choice.
- A2 is SAM 2.1 tiny on the 297 m crop: its best setting.

| Click | Reference (my judgment) | A1 SlimSAM click | A2 SAM2.1-tiny click | B survey cell | C SAM2.1 + survey box |
|---|---|---|---|---|---|
| 01 Tower plot with perimeter wall | 9450 m², medium confidence | **wrong** IoU 0.51, gap 41.4 m, 18530 m², 122 corners | **wrong** IoU 0.09, gap 56.3 m, 850 m², 15 corners | **wrong** IoU 0.50, gap 103.4 m, 17761 m², 19 corners | **wrong** IoU 0.41, gap 100.7 m, 22043 m², 193 corners |
| 02 Tower among low-rise (helipad) | 3705 m², medium confidence | **wrong** IoU 0.20, gap 63.8 m, 18651 m², 96 corners | **wrong** IoU 0.07, gap 47.6 m, 246 m², 4 corners | **partial** IoU 0.68, gap 15.3 m, 2721 m², 16 corners | **partial** IoU 0.76, gap 12.8 m, 3334 m², 47 corners |
| 03 Low house with garden | 1214 m², low confidence | **wrong** IoU 0.27, gap 32.7 m, 326 m², 4 corners | **wrong** IoU 0.27, gap 32.3 m, 324 m², 4 corners | **wrong** IoU 0.44, gap 23.8 m, 584 m², 8 corners | **wrong** IoU 0.33, gap 31.9 m, 396 m², 6 corners |
| 04 One unit in a shophouse row | 68 m², medium confidence | **wrong** IoU 0.47, gap 3.9 m, 77 m², 4 corners | **wrong** IoU 0.37, gap 4.2 m, 81 m², 4 corners | **good** IoU 0.82, gap 1.5 m, 65 m², 4 corners | **wrong** IoU 0.40, gap 3.6 m, 140 m², 8 corners |
| 05 Corner plot at a junction | 1360 m², high confidence | **wrong** IoU 0.03, gap 24.6 m, 46 m², 4 corners | **wrong** IoU 0.04, gap 24.5 m, 55 m², 5 corners | **partial** IoU 0.66, gap 14.6 m, 1306 m², 13 corners | **partial** IoU 0.58, gap 21.0 m, 1850 m², 36 corners |
| 06 Empty grass plot | 6178 m², high confidence | **partial** IoU 0.88, gap 13.3 m, 5773 m², 51 corners | **partial** IoU 0.78, gap 23.9 m, 4839 m², 20 corners | **wrong** IoU 0.18, gap 52.9 m, 1110 m², 4 corners | **wrong** IoU 0.24, gap 48.1 m, 1511 m², 20 corners |
| 07 Car park beside the example | 3346 m², high confidence | **wrong** IoU 0.00, gap 42.9 m, 7 m², 4 corners | **wrong** IoU 0.27, gap 25.3 m, 900 m², 13 corners | **wrong** IoU 0.41, gap 36.7 m, 1382 m², 9 corners | **partial** IoU 0.59, gap 25.1 m, 2102 m², 19 corners |
| 08 Plot under heavy tree cover | 3213 m², low confidence | **wrong** IoU 0.19, gap 73.8 m, 16353 m², 183 corners | **partial** IoU 0.79, gap 11.5 m, 3824 m², 28 corners | **wrong** IoU 0.20, gap 39.4 m, 1215 m², 7 corners | **wrong** IoU 0.32, gap 30.6 m, 1375 m², 14 corners |
| 09 Large compound, several buildings (school) | 19636 m², low confidence | **wrong** IoU 0.04, gap 127.2 m, 819 m², 7 corners | **wrong** IoU 0.04, gap 127.4 m, 832 m², 7 corners | **wrong** IoU 0.08, gap 125.8 m, 1661 m², 8 corners | **wrong** IoU 0.06, gap 125.4 m, 1162 m², 18 corners |
| 10 Long narrow plot beside a soi | 388 m², medium confidence | **wrong** IoU 0.53, gap 5.7 m, 205 m², 5 corners | **partial** IoU 0.59, gap 4.6 m, 230 m², 5 corners | **partial** IoU 0.69, gap 4.1 m, 269 m², 5 corners | **partial** IoU 0.73, gap 2.7 m, 344 m², 4 corners |
| 11 Plot on Sukhumvit Road | 757 m², low confidence | **wrong** IoU 0.20, gap 20.3 m, 151 m², 4 corners | **wrong** IoU 0.20, gap 20.5 m, 154 m², 4 corners | **wrong** IoU 0.05, gap 32.2 m, 45 m², 4 corners | **wrong** IoU 0.18, gap 21.2 m, 138 m², 4 corners |
| 12 The example plot | 1216 m², low confidence | **wrong** IoU 0.14, gap 21.0 m, 174 m², 7 corners | **wrong** IoU 0.15, gap 20.8 m, 180 m², 6 corners | **wrong** IoU 0.34, gap 17.6 m, 440 m², 7 corners | **wrong** IoU 0.30, gap 19.4 m, 407 m², 16 corners |
| 13 Low-rise hotel around a pool | 3373 m², medium confidence | **wrong** IoU 0.07, gap 40.1 m, 249 m², 7 corners | **wrong** IoU 0.08, gap 39.4 m, 268 m², 8 corners | **partial** IoU 0.76, gap 24.5 m, 4322 m², 13 corners | **partial** IoU 0.65, gap 20.2 m, 4983 m², 52 corners |

## What the pictures show

- **SAM finds things, not plots.** It found the pool when I clicked the hotel's pool (13), and a roof section on the corner plot (05). On the car park it found one row of cars, 7 m² (07). On the campus it found one hall (09).
- **SAM came close only where the plot is one visible surface.** That means the empty grass lot (06), the tree canopy (08, SAM 2.1) and the one-roof building on Sukhumvit (11, SlimSAM wide, IoU 0.79, gap 4.2 m). Even then, the edges follow the grass or the canopy, not the walls. The ragged outlines (06, 08) still have 28 to 51 corners after cleaning.
- **Towers lean.** At zoom 19 a tower's roof is drawn roughly 10 m to 20 m from its base (judged by eye), and its shadow covers the ground around it (01, 02). SAM outlines the roof or the shadow.
- **The survey cell fails when a plot has more or fewer buildings than one.**
  - 6 of the 13 reference plots hold 2 to 22 survey buildings: 02, 05, 06, 09, 11, 12. B keeps only one building's share.
  - 2 plots hold no survey building at all: the car-park sheds and the wooded lot (07, 08). Each got a neighbour's cell instead.
  - So B's one-building rule failed on 8 of 13 plots.
  - Where road polygons and centrelines leave a gap, the block leaks. On the tower plot (01) it ran 100 m past the plot.
- **B was good only on the shophouse unit (04).** That result is partly circular: I took the unit's width from the survey seams.

## Speed, size and memory (method A, as a browser would load it)

Measured on this laptop: AMD Ryzen 7 5800H (8 cores, 16 threads), 15 GB RAM, Node 24, onnxruntime-node on CPU.

| Model | Download | Model load | Image encoder (once per picture) | Mask decoder (once per click) | Peak Node memory |
|---|---|---|---|---|---|
| SlimSAM fp32 | 39.8 MB | 3 to 9 s | 3.0 to 3.8 s median (5.0 s first) | 60 to 100 ms | 3.9 GB |
| SlimSAM q8 (8-bit) | 13.8 MB | 6 s | 3.4 s median | 74 ms | 3.9 GB |
| SAM 2.1 tiny fp32 | 155.6 MB | 10.7 s | 3.1 s median (4.6 s first) | 95 ms | 2.1 GB |

- **Memory:** peak memory is for the whole Node process. Most of it comes from scaling all 3 masks up to full size; the models are 14 MB to 156 MB. A page that scales up only the chosen mask would need much less. That is an estimate; I did not measure it.
- **WASM in a browser:** expect the encoder to take about 1.5 to 3 times the Node time, so roughly 5 s to 12 s for each new picture. Estimate, not measured.
- **WebGPU:** likely 0.3 s to 1 s for the encoder on this laptop's GPU. Estimate, not measured. WebGPU is not available everywhere, notably on many phones.
- **The decoder is fast** (under 0.1 s), so only the first click on each new view waits for the encoder.
- **Hosting:** the model files can be fetched cross-origin from the Hugging Face hub; nothing needs bundling. I checked both model files: the hub redirects to its CDN, and both steps answer `Access-Control-Allow-Origin`, echoing the Origin on the redirect and `*` on the file. Bundling would still be safer for a demo, so the hub's uptime and rate limits do not matter.

## The imagery terms

**Running a model on World Imagery tiles to trace plots is not clearly allowed for this tool.**

1. **Tracing is allowed only inside Esri's own apps.** The World Imagery licence (item `10df2279f9684e4a9f6a7f08febac2a9`) says the layer "may be used in various ArcGIS apps to support data collection and editing". Its permitted-uses document (https://www.arcgis.com/home/item.html?id=8e90a00a0a6845a49262e0b756f57a10) grants Users "the non-exclusive right to use the World Imagery map to trace features". It lists the apps as ArcGIS Field Maps, ArcGIS Pro, ArcMap, Map Viewer and Community Maps Editor. A keyless web page running its own model is none of these.
2. **Use without an Esri account is not licensed.** The terms summary (https://goto.arcgis.com/termsofuse/viewsummary, which resolves to https://www.esri.com/content/dam/arcgisonline/docs/tou_summary.pdf, updated 21 April 2025) says: "If you do not have Esri software, you must purchase an ArcGIS Online subscription." It also says you may not "Systematically harvest basemap tiles". This is the root problem: even showing these tiles keyless in a public tool is outside the summary's terms, before any model is run on them.
3. **Required attribution.** The service's own credit line is "Source: Esri, Vantor, Earthstar Geographics, and the GIS User Community" (`copyrightText`, https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer?f=pjson). The summary also requires "attribution to Esri and its data providers".

**I found no other source that is keyless, sharp enough and clearly licensed for this.**
- Bing allows tracing for OpenStreetMap edits. Esri's tracing grant is tied to its own ArcGIS apps.
- Mapbox and Esri's licensed route (ArcGIS Location Platform) need an account and a key.
- Open satellite imagery such as Sentinel-2 is 10 m a pixel, too coarse to see a plot.
- The city's map server publishes no orthophoto service that I could see.

I did not test another source's resolution. The current app shows no satellite imagery at all, so method A would also mean adding an imagery layer, with its own licence.

## Why snapping is the better bet

I measured how far each of my 62 reference corners lies from the nearest survey line: a road-surface edge, a building edge or a building corner.

- **0.9 m** is the median distance.
- **32** corners (52%) lie within 1.0 m.
- **41** (66%) lie within 1.5 m.
- **53** (85%) lie within 3 m.

These figures are optimistic, because I drew with the survey lines visible. Still, they mean most corners a user places near a wall or road edge would land on the right line if the tool pulled them there. A user would keep full control, and every plot shape would remain possible.

## What building it would take

**Recommended: snap-assisted hand drawing.** About 6 to 8 hours including tests.

- **New module, `app/src/scene/snap.ts`.** It indexes the segments of the road surfaces and building outlines near the view. The app already loads both, in `app/src/data/load.ts` and `parse.ts`. It also indexes building corners.
- **Snapping a corner:** when a corner is placed or dragged, pull it to the nearest building corner within about 12 screen pixels. Otherwise pull it to the nearest edge within about 12 screen pixels. Otherwise leave it.
- **Square corners:** offer a right-angle hint, like the 12° snap used here.
- **Override:** a modifier key (Alt) turns snapping off.
- **Wiring:** in `app/src/scene/PlotHandles.ts`, plus the place-corner path in `app/src/state/plotEdits.ts`. Show a small marker when a corner snaps.
- **Risks:**
  - The survey is the city's 2025 base map. Plot walls that are not on it get no help, for example garden walls and back fences.
  - Snapping can pull a corner onto the wrong line in dense shophouse rows. The pull radius must shrink as the user zooms out.
  - It needs a phone check: drag handles under a finger.

**Optional extra, low risk:** a "start from this building" button. It drops the survey footprint of the clicked building as a first plot shape for the user to stretch. This is about 2 hours. It is honest about being a building, not a plot.

**Not recommended: method A in the app.** About 12 to 16 hours:
- add an imagery layer, with the licence problem above
- a Web Worker for the model, a loading state, cleaning and snapping of the mask
- a fallback where WebGPU is missing

Expect 5 s to 12 s per new view on WASM. On this test it would hand the user a wrong outline on almost every plot.

## The reference outlines, with my reasons

- **01_tower_wall** (medium confidence). Road edge on the west; rear walls of the northern neighbours; the pool deck to the east is the tower's own; south edge at the backs of the shophouse row. The tower leans hard, so the roof is not the footprint.
- **02_tower_lowrise** (medium confidence). Road edges on the north and west; the red-roof hotel wall on the east; the south edge under the tower's own pool, where the houses start.
- **03_house_garden** (low confidence). White pyramid-roof house plus the garden east of it to the soi; north and south edges at the neighbouring building rows; west edge at the wall against the dark-roof house. No wall is clearly visible in the garden.
- **04_shophouse** (medium confidence). One unit: road edge in front, back wall of the row behind; unit width from the roof seams (about 4.4 m).
- **05_corner** (high confidence). Road edges on the east and south; west wall against the trees; north wall against the dark-roof building, including the yard.
- **06_empty** (high confidence). Lane and wall on the north; road on the east; wall line on the south; house rows on the west, with a notch for the house in the north-west corner.
- **07_carpark** (high confidence). Road edges on the north and west; the long shed is inside the lot; east wall at the tree line; south edge where the buildings with the pool begin.
- **08_trees** (low confidence). Road edges east and west; buildings on the north and south. Walls are hidden by trees, so both cross edges are guesses.
- **09_compound** (low confidence). Whole campus block: road on the north, east and west; the southern limit is a guess at the long dark building; the row houses on the west are left out. The plot is far larger than any one building.
- **10_narrow** (medium confidence). One long building beside the soi, about 13 m by 28 m; road edge on the east, the row houses on the west, neighbours north and south.
- **11_mainroad** (low confidence). The east part of the commercial row on Sukhumvit with one roof treatment, road edge in front, back wall behind. The row is many units; where one owner's land ends is a guess.
- **12_example** (low confidence). House and its tree garden between the big hall and the soi: road edges east and south; the gap beside the hall on the west; the domed-roof house plot on the north.
- **13_hotel** (medium confidence). The low-rise hotel block around its pool, wall to wall; the lawn to the north is left out because a path seems to divide it.

## Files

The pictures are JPEG, 900 px, each under 230 KB, four per click. **They are not in this repository.** They are crops of the satellite imagery, and its terms (see the terms finding above) do not allow republishing them, so they stay on the machine that ran the test. The scores, the reference outlines and the scripts that remake the pictures are in `research/plot-detection/`. File names, for anyone who reruns it:

- 01_tower_wall: `01_tower_wall_A-slimsam.jpg`, `01_tower_wall_A-sam21.jpg`, `01_tower_wall_B-survey.jpg`, `01_tower_wall_C-sam21-box.jpg`
- 02_tower_lowrise: `02_tower_lowrise_A-slimsam.jpg`, `02_tower_lowrise_A-sam21.jpg`, `02_tower_lowrise_B-survey.jpg`, `02_tower_lowrise_C-sam21-box.jpg`
- 03_house_garden: `03_house_garden_A-slimsam.jpg`, `03_house_garden_A-sam21.jpg`, `03_house_garden_B-survey.jpg`, `03_house_garden_C-sam21-box.jpg`
- 04_shophouse: `04_shophouse_A-slimsam.jpg`, `04_shophouse_A-sam21.jpg`, `04_shophouse_B-survey.jpg`, `04_shophouse_C-sam21-box.jpg`
- 05_corner: `05_corner_A-slimsam.jpg`, `05_corner_A-sam21.jpg`, `05_corner_B-survey.jpg`, `05_corner_C-sam21-box.jpg`
- 06_empty: `06_empty_A-slimsam.jpg`, `06_empty_A-sam21.jpg`, `06_empty_B-survey.jpg`, `06_empty_C-sam21-box.jpg`
- 07_carpark: `07_carpark_A-slimsam.jpg`, `07_carpark_A-sam21.jpg`, `07_carpark_B-survey.jpg`, `07_carpark_C-sam21-box.jpg`
- 08_trees: `08_trees_A-slimsam.jpg`, `08_trees_A-sam21.jpg`, `08_trees_B-survey.jpg`, `08_trees_C-sam21-box.jpg`
- 09_compound: `09_compound_A-slimsam.jpg`, `09_compound_A-sam21.jpg`, `09_compound_B-survey.jpg`, `09_compound_C-sam21-box.jpg`
- 10_narrow: `10_narrow_A-slimsam.jpg`, `10_narrow_A-sam21.jpg`, `10_narrow_B-survey.jpg`, `10_narrow_C-sam21-box.jpg`
- 11_mainroad: `11_mainroad_A-slimsam.jpg`, `11_mainroad_A-sam21.jpg`, `11_mainroad_B-survey.jpg`, `11_mainroad_C-sam21-box.jpg`
- 12_example: `12_example_A-slimsam.jpg`, `12_example_A-sam21.jpg`, `12_example_B-survey.jpg`, `12_example_C-sam21-box.jpg`
- 13_hotel: `13_hotel_A-slimsam.jpg`, `13_hotel_A-sam21.jpg`, `13_hotel_B-survey.jpg`, `13_hotel_C-sam21-box.jpg`

Colour key: white is my reference, yellow is the method's raw outline, red is the simplified polygon with its corners as dots. The cyan ring is the click. In the B pictures, the thin blue line is the survey block. The bar at the bottom is 20 m.

Also in `research/plot-detection/`:
- `references.json`: my outlines in longitude and latitude, with reasons.
- `scores-slimsam.json` and `scores-sam21.json`: every measure, including SAM's three scores.
- `scripts/`: the code that made all of this.

To rerun, the scripts need `npm install @huggingface/transformers` and Python with numpy, scipy, shapely, opencv and Pillow.

## What I could not test

- **True plot boundaries.** Every score is against my eye.
- **A real browser.** WASM and WebGPU timings are estimates.
- **Phones.** Not tried.
- **Other imagery sources and dates.** Esri's mosaic date for this area is not shown.
- **Larger SAM models.** SAM ViT-B is 106 MB quantised. I skipped it because a stronger small model (SAM 2.1 tiny) did no better than SlimSAM.
- **SAM with many user clicks.** Positive and negative points could make SAM follow a wall. By then the user has clicked about as often as drawing the corners.
