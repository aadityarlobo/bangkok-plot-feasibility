# Reading the plot from a title deed: measured on 24 generated pages and 2 real deeds

Tested 8 December 2026, before any screen work. Scripts: `research/deed-reading/`.

## The verdict

**Read in two calls (way B) on `claude-opus-5-5`: first the whole page, for the written area, the scale and the box around the drawing; then the drawing cut out at full sharpness, for the corners.** On 24 generated deed pages it got the corner count right on 24 of 24, with a median corner error of 0.49% of the plot's diagonal and 90% of corners under 1.07%. Area, scale and road edge were right on all 24. It costs about 4.5 US cents and 13 seconds a deed.

Two warnings:
- **The generated pages are easier than real deeds.** Their outline is thick and the numbers are printed. Real deeds have thin hand-inked lines and handwritten numbers.
- **On the 2 real deeds the outlines were right by eye, but the area was misread more than once.** Before the prompt fix, every model misread the temple deed's handwritten area. After the fix, Opus misread the school deed's (64.5 for 69.5 wah). The developer must see and confirm the area on screen, and the review step asks for it every time.

The ruled grid (C) and the local corner step (D) did not measurably help, so neither ships.

## The target and the result

| Target | Way B, Opus | Met? |
|---|---|---|
| Corner count right on at least 90% of pages | 24/24 (100%) | yes |
| Median corner error at most 1.5% of the diagonal | 0.49% | yes |
| Nine in ten corners under 4% | 100% of corners under 4%; 90% under 1.07% | yes |

All four ways met the target on both models, except one-call Opus (A), where 91.6% of corners were under 4%.

## Method

**Pages.** `make_pages.py` draws 24 deed-like pages with exact truth.
- Thai headings and fields (ระวาง, เลขที่ดิน, หน้าสำรวจ, เล่ม, หน้า, ตำบล, อำเภอ, จังหวัด), a made-up owner's name, and the area in ไร่-งาน-ตารางวา (Thai digits on about 60% of pages).
- A plot drawing filling 16 to 25% of the page:
  - plots of 4 to 8 corners: quadrilaterals, cut corners, L shapes, steps and notches, 11 of 24 not convex;
  - round boundary marks with numbers at the corners;
  - neighbouring plot lines carried on past the corners, and neighbouring plot numbers;
  - a road strip with a Thai label;
  - มาตราส่วน 1:500 or 1:1000, and a north arrow turned by up to 60 degrees on a third of the pages;
  - printed edge lengths on a third of the pages.
- Then made to look photographed: turned up to 6 degrees, a perspective of up to 2.5% at each page corner, uneven light, noise, blur and JPEG quality 55 to 80. The result is about 1,300 × 1,900 pixels.
- The truth corners go through the same warp.

Corner counts: 4 corners on 4 pages, 5 on 5, 6 on 11, 7 on 2 and 8 on 2.

**Ways of reading** (`read_pages.py`):
- **A:** one call. The whole page (long side 1,568 px) returns every field and the corners as fractions of the page.
- **B:** two calls. Call 1 sends the whole page and returns the written fields and the box around the drawing. The drawing is then cut from the full picture with a margin and sent at full sharpness. Call 2 returns the corners, road edge, north arrow, scale and printed lengths.
- **C:** as B, with a ruled grid every tenth drawn over the cut-out, numbered on all four sides.
- **D:** C's corners, each moved to the centre of a round boundary mark found within 2.5% of the drawing's diagonal (Hough circles), or else to the nearest line corner (Shi-Tomasi). Plain OpenCV, no model.

**Replies.** The 5.5 models refuse `tool_choice` of `tool` or `any` ("not supported for this model"). Every reply therefore comes through one strict tool with `tool_choice: auto` and a system line that asks for it; it called the tool in 231 of 233 calls. The two that failed are counted as failures:
- one Opus reply listed no corners;
- one ran into the token limit.

The schema has no field for names or ID numbers.

**Scoring** (`evaluate.py`).
- The read outline is scaled so its area equals the deed's true area. It is then fitted to the true outline in metres by the best turn and shift, with corners matched in order in either direction.
- The corner error is each corner's distance after the fit, in metres and as a share of the true outline's bounding diagonal. It includes the page's perspective, which nothing here removes.
- "Reading error" is the same fit made in picture pixels against the warped truth: the reading alone.
- Pages with the wrong corner count are left out of the error figures and counted as count failures.

## Numbers per way and model (24 generated pages)

Corner error is a share of the diagonal; metres are at the plot's true size (plots 16 to 96 m across).

| Model | Way | Count right | Median | 90% | Under 4% | Reading only, median | Median m | 90% m | Worst m | Area right | Scale right | Road edge right | North arrow error, median / worst (°) | US$ per deed | Seconds per deed (median) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Sonnet 5.5 | A | 23/24 | 0.53% | 1.04% | 100% | 0.17% | 0.25 | 0.78 | 1.53 | 24/24 | 24/24 | 22/24 | 3.5 / 7.7 | 0.016 | 7.3 |
| Sonnet 5.5 | B | 23/24 | 0.54% | 1.10% | 100% | 0.16% | 0.27 | 0.73 | 1.29 | 24/24 | 23/24 | 23/24 | 3.0 / 7.0 | 0.022 | 11.0 |
| Sonnet 5.5 | C | 22/24 | 0.55% | 1.05% | 100% | 0.14% | 0.26 | 0.75 | 1.53 | 24/24 | 23/24 | 22/24 | 4.5 / 9.0 | 0.023 | 11.0 |
| Sonnet 5.5 | D | 22/24 | 0.54% | 1.02% | 100% | 0.19% | 0.25 | 0.74 | 1.24 | 24/24 | 23/24 | 22/24 | 4.5 / 9.0 | 0.023 | 11.0 |
| Opus 5.5 | A | 23/24 | 0.58% | 3.57% | 91.6% | 0.19% | 0.29 | 1.98 | 7.48 | 23/24 | 23/24 | 23/24 | 0.0 / 9.2 | 0.035 | 9.1 |
| **Opus 5.5** | **B** | **24/24** | **0.49%** | **1.07%** | **100%** | 0.17% | 0.23 | 0.73 | 1.34 | 24/24 | 24/24 | 24/24 | 0.0 / 15.7 | 0.045 | 12.7 |
| Opus 5.5 | C | 24/24 | 0.47% | 1.08% | 100% | 0.14% | 0.23 | 0.74 | 1.70 | 24/24 | 24/24 | 24/24 | 1.7 / 13.5 | 0.047 | 13.6 |
| Opus 5.5 | D | 24/24 | 0.52% | 0.98% | 100% | 0.18% | 0.25 | 0.68 | 1.24 | 24/24 | 24/24 | 24/24 | 1.7 / 13.5 | 0.047 | 13.7 |

What the numbers say:
- **The reading itself is very close: 0.14 to 0.19% of the diagonal.** Most of the remaining error is the page's perspective, which a photo always carries.
- **D's local step moved corners, but not closer.** The models already land within a boundary mark's width, so snapping to the mark gives nothing.
- **C's grid made no measurable difference.**
- **B gains over A on reliability, not on precision.** Opus A once returned no corners at all, and once put a corner on a neighbour's line (the 7.48 m worst case).
- **The north arrow was read to within a few degrees on most pages.** The worst was 15.7°: a steeply turned arrow. Placing the plot on the map fits its road edge to the road anyway, by up to 25°.

The 10 Opus pages read after the prompt change below used the changed prompt. It touched only the area and scale wording.

## Failures on the generated pages

- `page_15` (8 corners: a stepped outline with two short edges about 11 m long) was read with 6 corners by Sonnet A and C and 4 by Sonnet B. Opus got all 8 in B, C and D.
- `page_24` (8 corners, a notch) was read with 4 corners by Sonnet C and D.
- `page_11`: Opus A returned the fields but no corners.
- Sonnet once took the scale from the cut-out wrongly.

## The real deeds

Wikimedia Commons has two pictures of real Thai title deeds; the Department of Lands site has manuals and forms, not deed pictures:
- `File:TMS-LandTitleDeed.jpg`: a school's โฉนด, 5 rai 1 ngan 69.5 wah, drawing at 1:2000;
- `File:ภาพ โฉนดที่ดิน.jpg`: a temple's โฉนด, 12 rai 1 ngan 61 wah, drawing at 1:4000.

Both are CC BY-SA 4.0. They are kept in `research/samples/`, which is git-ignored, and are not reproduced here. I drew each reading over the picture and looked at every one. There is no surveyed truth, so these are judged by eye.

- **Outlines:** all two-call readings (B and C, both models) followed the plot line. They skipped marks that sit on a nearly straight edge, so the count varied from run to run: 5 to 7 corners on the school deed, 6 to 11 on the temple deed. Each of those outlines is the same shape. Opus A drifted one corner onto a label on the school deed. On the temple deed it ran out of tokens and returned nothing.
- **Road edge:** right on both, in every two-call reading.
- **Scale:** the school deed prints two scales: มาตราส่วนในระวาง 1:500 (the map sheet's) and มาตราส่วน 1:2000 (the drawing's). Sonnet's cut-out reading took 1:500 until the prompt named the difference. After that both models read 1:2000.
- **Area, the weak point.** The temple deed's handwritten area was read three different ways in the first run: 12-0-60, 42-1-61 and 4-0-21. The right value is 12-1-61. After the prompt was told to check the numbers against the area written in words in brackets, both models read 12-1-61. But in the same run Opus read the school deed's 69.5 wah as 64.5. **So the area read from a real deed is not reliable enough to use unseen.** The screen shows it beside the paper and asks the developer to confirm or correct it.
- **Cut-out:** Opus's drawing box on the temple deed was a little tight, and one corner fell at the edge of the cut-out. The margin is now 10% instead of 6%.

## The choice and why

- **Way B on Opus 5.5** is the only reading that got every corner count right on the generated pages. It read the real drawing scale right, and it costs about 4.5 US cents a deed. Sonnet B is half the price but was weaker on the 8-corner pages and on the real scale. The model can be changed with `PLOT_DEED_MODEL`.
- **Two calls mean two requests from the browser.** The server has no way to cut a picture without a new dependency, so the browser cuts the drawing out of its own full-size copy, using the box from the first call, and sends it.
- **A PDF goes as a document in one call (way A).** The server cannot cut a PDF. Way A on Opus was 23/24, with 90% of corners under 3.57%.
- **No local corner step and no grid.** Neither helped.
- **The review screen matters more than the numbers above suggest.** Real deeds are harder than the generated pages, and the area was misread on real deeds. The developer sees the read outline on the paper, can drag, add and remove corners, and confirms the area.

## Cost

233 test calls: 4.77 US dollars of the 8-dollar cap, counted from each reply's `usage` at 2 and 10 dollars per million tokens (Sonnet 5.5) and 4 and 20 (Opus 5.5). The ledger is `research/deed-reading/costs.jsonl`.

## Not done

- **Only 2 real deeds,** both without surveyed truth. No น.ส. 3 ก. or survey plan was found that may be reused.
- **No real phone photos of a deed:** both real pictures are flat scans or near-flat photos.
- **The size from the printed scale cannot be checked from a photo,** because a photo does not say how big the paper is. The check runs only for PDFs, whose page size is known.
