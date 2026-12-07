# Open building footprints with heights: central Bangkok (Sukhumvit Soi 23 to 53)

Date: 2026-12-07. Test box: lon 100.555 to 100.592, lat 13.722 to 13.748.
Ground truth: BMA 1:1000 basemap 2568 (`data/baked/buildings.json`, 10,694 footprints, `h` in m). Used for measuring only.
Earlier work (`research/site-data.md`) already measured OSM/Overpass, Overture 2026-10-21.0 and OpenFreeMap; not repeated here except where re-checked.

Method (applies to every table below): city footprints are clipped to the test box (a city building counts if its centroid is in the box). A city building is "matched" if some candidate footprint overlaps it by more than 50% of the smaller of the two shapes (areas in local metres, UTM 47N). Height error = |candidate h - city h| over matched pairs where both have a height. When several candidate shapes pass the 50% test for one city building, the one with the largest overlap area is taken (a first run that took the highest overlap share let tiny annex shapes win; all tables below use the corrected rule). Tallest ten = the ten tallest city buildings in the box. All numbers in tables are measured unless labelled "from documentation, not measured".

Status: complete (sections 1 to 9).

## 1. 3D-GloBFP (Che et al. 2024, v4 2025): MEASURED

- **What**: per-footprint building height (year 2020, XGBoost on Earth observation data) on Microsoft/OSM/VIDA footprints; shapefiles per grid cell, single field `Height` (m).
- **Licence**: Zenodo record 15487006 metadata `license: cc-by-4.0` (https://zenodo.org/records/15487006); the data itself is on figshare (links in that record's `data_links.txt`). Attribution: cite Che et al. (2024), Earth Syst. Sci. Data 16, 5357-5374. The footprints underneath come from Microsoft (ODbL) and OSM (ODbL) among others, so treat a redistributed extract as ODbL as well (my reading, not stated by the authors).
- **Access (no login)**: file list via `https://api.figshare.com/v2/articles/28904453/files?page_size=1000`; Bangkok cell `2089_100.0_12.5_101.25_13.75_TH.zip`:
  `curl -L -o g.zip https://ndownloader.figshare.com/files/54098081` -> 200, 142.8 MB, 12.1 s, 1 request (plus 10 small list requests to find the cell). 1,814,359 footprints in the cell. The cell's top edge is 13.75 N, so the test box (to 13.748) is inside it; anything north of 13.75 needs the next cell.
- **Extract**: `pyogrio.read_arrow(shp, bbox=...)`, centroid in box: 28 s.
- **Licence on figshare itself**: the figshare article API returns `license: null` for the Bangkok part (https://api.figshare.com/v2/articles/28904453); only the Zenodo landing record states CC BY 4.0. Worth an email to the authors before shipping, if it were to ship.
- **Measured, test box** (city: 10,357 buildings with centroid in box, 10,327 with a height):

| Measure | 3D-GloBFP |
|---|---|
| Footprints in box | 10,137 |
| With a height | 10,137 (100%) |
| City buildings matched (>50% of smaller shape) | 6,845 (66.1%) |
| Abs. height error, all matched: median / p90 | 21.9 / 63.9 m (median signed error +21.2 m: low-rise is drawn far too tall) |
| City > 23 m (668): matched; median / p90 | 598; 22.7 / 63.1 m |
| City > 60 m (199): matched; median / p90 | 163; 37.0 / 94.8 m (median signed -34.5 m) |
| City > 120 m (53): matched; median / p90 | 42; 83.8 / 125.5 m (median signed -83.8 m) |
| Tallest ten (city h -> 3D-GloBFP h) | 221.1 -> not matched; 217.8 -> 85.1; 191.0 -> 28.3; 187.7 -> 61.6; 178.9 -> 41.5; 170.2 -> 9.5; 164.9 -> 113.8; 163.9 -> 47.0; 161.2 -> 70.3; 158.8 -> 65.9 |
| Extract size (box, minified GeoJSON) | 2,781,081 B raw, 417,341 B gzip -9 |

- **Verdict**: heights are not usable here. Houses are drawn about 20 m too tall and towers 40 to 80 m too short. Footprints are fine (66% match).

## 2. Google Open Buildings 2.5D Temporal v1: MEASURED (public bucket, no Earth Engine)

- **What**: annual rasters (2016 to 2023), 3 bands: `building_fractional_count`, `building_height` (m above ground), `building_presence`; 0.5 m pixels, effective resolution about 4 m (from documentation, not measured).
- **Licence** (https://sites.research.google/gr/open-buildings/temporal): "The data is shared under the Creative Commons Attribution (CC BY-4.0) license" and "the Open Data Commons Open Database License (ODbL) v1.0 license" (the page offers both; the user may pick). Thailand (THA) is in the country list.
- **Height cap** (same page): "Heights for buildings are capped at 100 meters." Measured: the highest value sampled in the box is 99.1 m.
- **Access (no login, no key)**: public bucket `open-buildings-temporal-data`, readable over plain HTTPS.
  1. Manifest for UTM 47N: `curl -O https://storage.googleapis.com/open-buildings-temporal-data/v1/manifests/31_EPSG_32647_2023_06_30.json` (3.0 MB). It lists every GeoTIFF with its affine transform; two cover the box: `30e2c_2023_06_30/tile_wHHmRWWfT5c.tif` and `30e2c_2023_06_30/tile_2PjBfguk1SU.tif` (each 25,000 x 25,000 px, about 760 MB, Cloud-Optimized: deflate, 512 px blocks, 13 overview levels).
  2. Read only the window with GDAL range requests (no full download): `rasterio.open('/vsicurl/https://storage.googleapis.com/open-buildings-temporal-data/v1/geotiffs/30e2c_2023_06_30/tile_wHHmRWWfT5c.tif')`, `rasterio.merge.merge(..., bounds=(668000,1517400,672300,1520550), res=1.0, indexes=[2,3])` (UTM 47N metres). Script: scratch `code/tclip.py`.
  Measured: 73 s for the box at 1 m (bands height + presence, 2 x 3150 x 4300), result 30 MB float32 GeoTIFF locally. The bucket listing API (`https://storage.googleapis.com/storage/v1/b/open-buildings-temporal-data/o?prefix=v1/geotiffs/30e2c_2023_06_30/`) shows 49 tiles, 25.7 GB for that S2 cell and year, so range reads are the only sensible route.
- **Measured as a height source on the city's own footprints** (oracle test: it isolates the raster's height error from footprint error; the city footprints cannot ship). Statistic = value of height pixels inside each footprint (all-touched), year 2023:

| Statistic per footprint | max | p90 | median |
|---|---|---|---|
| City buildings given a height | 10,224 of 10,357 | 10,184 | 9,848 |
| All: median / p90 abs. error | **2.7 / 9.1 m** (signed median +0.5) | 2.6 / 8.1 m | 3.0 / 9.4 m |
| City > 23 m (668): median / p90 | 7.6 / 28.3 m | 8.1 / 26.9 m | 15.2 / 70.0 m |
| City > 60 m (199): median / p90 | 14.9 / 56.1 m (signed -12.7) | 18.7 / 60.9 m | 53.0 / 110.8 m |
| City > 120 m (53): median / p90 | 48.2 / 116.9 m (signed -48.2: the cap) | 51.4 / 122.7 m | 101.1 / 139.6 m |
| Tallest ten (city -> raster max) | 221.1->96.9, 217.8->96.9, 191.0->86.4, 187.7->95.6, 178.9->97.9, 170.2->98.1, 164.9->98.5, 163.9->94.4, 161.2->99.1, 158.8->98.9 | | |

- **Verdict**: the best open height signal found for low- and mid-rise (median error under 3 m with `max`), and it finds every tower, but every tower over 100 m is flattened to 86 to 99 m. Needs open footprints and a tower fix (sections below).

## 3. Overture Maps buildings, release 2026-11-18.0 (latest on https://stac.overturemaps.org/catalog.json today): MEASURED

- **Licence**: ODbL 1.0 for the buildings theme (Overture attribution page https://docs.overturemaps.org/attribution/, from documentation, not re-read today). Required credit: "© OpenStreetMap contributors, Overture Maps Foundation"; the Google Open Buildings part also asks for its CC BY 4.0 credit and Microsoft's part is ODbL.
- **Access (no login)**: DuckDB 1.x (`httpfs`, `spatial`), `SET s3_region='us-west-2'`, `read_parquet('s3://overturemaps-us-west-2/release/2026-11-18.0/theme=buildings/type=building/*')` filtered on `bbox.xmin/xmax/ymin/ymax`. Script: scratch `code/x_overture.py`. Measured: 331 s, 17,614 rows touching the box (request count not logged by DuckDB; it reads parquet footers and row groups by range).
- **Where heights come from in this box**: all 240 features with `height` have only `OpenStreetMap` as source; 872 have `num_floors` (also OSM). Primary sources of the 17,458 features in the box: OpenStreetMap 10,077, Google Open Buildings 6,110, Microsoft ML Buildings 1,271. No ML source contributes a height in Thailand.
- **Measured, test box**:

| Measure | Overture alone | Overture footprints + 2.5D raster (max) | + OSM `height` / `num_floors` x 3.2 m where the raster is at or above 85 m |
|---|---|---|---|
| Footprints in box | 17,458 | 17,458 | 17,458 |
| With a height | 240 (1.4%) | 17,152 (98.2%) | 17,154 (98.3%) |
| City buildings matched | 7,866 (75.9%) | same | same |
| All matched: median / p90 abs. error | 4.8 / 55.1 m (n=256) | 2.7 / 9.0 m (n=7,823) | **2.7 / 8.9 m** |
| City > 23 m (668; 625 matched): median / p90 | 11.7 / 48.4 m (n=77) | 7.7 / 29.0 m (n=625) | **7.2 / 22.8 m** |
| City > 60 m (199; 193 matched): median / p90 | 11.4 / 50.9 m (n=43) | 15.1 / 59.3 m (n=193) | **10.5 / 39.5 m** |
| City > 120 m (53; 50 matched): median / p90 | 29.7 / 126.6 m (n=6) | 46.2 / 116.1 m (n=50) | **29.1 / 113.0 m** |
| Tallest ten (city 221.1, 217.8, 191.0, 187.7, 178.9, 170.2, 164.9, 163.9, 161.2, 158.8) | only 217.8 -> 222.0 and 178.9 -> 42.0 have a height | 97.2, 96.9, 92.5, 95.6, 97.9, 98.1, 98.5, 94.4, 99.1, 98.9 | 97.2, **222.0**, **160.0**, **108.8**, 97.9, 98.1, **102.4**, **147.2**, 99.1, 98.9 |
| Size, box, minified GeoJSON | 5,038,922 B / 954,241 B gz | 4,809,688 / 974,717 B gz | 5,114,890 / 981,830 B gz |

  All ten towers are present as Overture outlines. Seven of the ten stay at the raster's 92 to 99 m because OSM has no height or levels for them.
- 17,458 Overture shapes against 10,357 city buildings: the Google and Microsoft ML footprints split or duplicate some buildings; 24% of city buildings have no match.

## 4. Microsoft Global ML Building Footprints: MEASURED (partial tile; heights)

- **Licence**: ODbL 1.0 (from documentation, https://github.com/microsoft/GlobalMLBuildingFootprints, not re-read today).
- **Access (no login)**: index `curl -O https://minedbuildings.z5.web.core.windows.net/global-buildings/dataset-links.csv` (7.2 MB, 116 s on this connection; 142 Thailand rows). Bangkok is quadkey 132203311 (zoom 9): `.../global-buildings/2026-02-03/global-buildings.geojsonl/RegionName=Thailand/quadkey=132203311/part-00138-4feead82-d499-422b-94cb-c036c212127a.c000.csv.gz`, listed as 103.8 MB (uploaded 2026-02-23). The download ran at about 0.1 to 0.3 MB/s today and had not finished after 20 minutes.
- **Height**: the download stalled at 82.5 MB of 103.8 MB after 24 minutes and was stopped. In the 1,000,496 rows read from that partial file, **every** feature has `"height": -1.0` (no height) and `"confidence": -1.0`. 7,671 of those rows fall in the test box (first vertex in box; the file was incomplete, so this is not the full box count). Microsoft gives no heights for Thailand.
- These footprints already reach the app through Overture (1,271 Microsoft-primary shapes in the box), so a separate pull adds nothing.

## 5. Google Open Buildings v3 polygons: NOT MEASURED SEPARATELY (too large per file; no heights)

- **Licence** (from documentation, https://sites.research.google/gr/open-buildings/, not re-read today): CC BY 4.0 or ODbL 1.0, at the user's choice.
- **Access (no login)**: `https://storage.googleapis.com/open-buildings-data/v3/polygons_s2_level_4_gzip/30f_buildings.csv.gz` (S2 level-4 cell 30f covers the box). HEAD request: 200, **1,016,627,881 bytes** (gzip CSV, not range-readable): over the 500 MB limit, so not downloaded. The points file for the same cell is 273,612,779 bytes and has no outlines.
- **Height**: v3 has no height field (only area and confidence), from documentation, not measured.
- Its footprints are already in Overture (6,110 Google-primary shapes in the box; measured in section 3), so the Overture route covers it.

## 6. GlobalBuildingAtlas (TU Munich, 2025): NOT MEASURED (non-commercial licence; files too big)

- **Licence** (https://github.com/zhu-xlab/GlobalBuildingAtlas and Hugging Face dataset tags, read today): `GBA.LoD1`, `GBA.Polygon`, `GBA.Height`: **CC BY-NC 4.0**; `GBA.ODbLPolygon`: ODbL (polygons only, no heights). Code: "MIT with Commons Clause (no commercial use allowed)". The interactive viewer's WFS forbids bulk extraction.
- **Access (no login, Hugging Face, not gated)**: `https://huggingface.co/datasets/zhu-xlab/GBA.LoD1/resolve/main/LoD1/asiawest/e100_n15_e105_n10.json` = **1,654,352,923 B** plus its polygons `Polygon/asiawest/e100_n15_e105_n10.geojson` = **7,824,297,705 B**; both over the 500 MB limit and plain JSON (not range-readable). Not downloaded.
- Accuracy from the paper (from documentation, not measured): RMSE 1.5 to 8.9 m by continent, height maps at 3 m.
- **Verdict**: the licence rules it out for a public app unless the user accepts non-commercial terms; the ODbL polygons carry no height.

## 7. Gridded height products and surface models: NOT MEASURED

- **Copernicus DEM GLO-30 DSM** (public S3, no key): `https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_N13_00_E100_00_DEM/Copernicus_DSM_COG_10_N13_00_E100_00_DEM.tif` answered HEAD 200. A windowed range read and then a whole-file curl both timed out today (the whole-file attempt got 11.0 MB in 300 s; the connection was slow for every host at that point). Not measured. On paper (from documentation, not measured): 30 m posting from TanDEM-X data acquired 2011 to 2015, so a 40 m-wide tower spans one or two pixels and towers built after 2015 are missing; it could only serve as a coarse "is this tower above 100 m" hint for the 2.5D cap, never as a per-building height. Licence: the Copernicus DEM licence allows free redistribution with the credit "© DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved" (from documentation, not re-read today).
- **ALOS AW3D30**: 30 m, older imagery (2006 to 2011); same limits as GLO-30 and older. Not tested.
- **GHSL GHS-BUILT-H R2023A** (average building height, 100 m cells, epoch 2018; public bucket `jrc-ghsl/ghs-built-h-anbh` per https://registry.opendata.aws/ghs-built-h/) and **DLR WSF 3D** (90 m, https://geoservice.dlr.de/web/datasets/wsf_3d, files under `download.geoservice.dlr.de/WSF3D/files/`): both give one average height per 90 to 100 m cell, which spreads a 200 m tower across its block; useless per building next to the 4 m 2.5D raster, which this test measured at 2.7 m median error. Licence: JRC says reuse is authorised with acknowledgement (CC BY 4.0 per the GHSL data package, from documentation, not verified on the tiles); WSF 3D licence wording not found today. Not downloaded.

## 8. Recommendation

**Primary (shipped to `data/open/buildings.json`): Overture 2026-11-18.0 footprints + Google Open Buildings 2.5D Temporal 2023 heights (highest pixel per footprint) + OpenStreetMap `height` / `building:levels` x 3.2 m where the raster is at or near its 100 m cap.** All three parts are ODbL-compatible (2.5D is dual CC BY 4.0 / ODbL), so the file can sit in a public repo under ODbL 1.0 with attribution. Build: 1 DuckDB query (331 s), 1 manifest + 2 COG windowed reads (73 s), local join (under a minute).

**Fallback: the same 2.5D heights on OpenStreetMap-only outlines** (the 10,077 OSM-primary Overture features, or a fresh Overpass pull), if the mixed ML outlines (split buildings, 17,458 shapes for 10,357 real buildings) look messy in 3D. Measured: 10,077 shapes, 10,033 with a height, 5,792 city buildings matched (55.9%); error all 2.7 / 9.5 m (median / p90), > 23 m 6.9 / 22.6 m, > 60 m 10.2 / 36.6 m, > 120 m 24.2 / 76.2 m (45 of 53 matched); tallest ten identical to the primary; 2,954,033 B raw, 573,831 B gzip. Cleaner shapes and slightly better tower numbers, but 2,074 fewer city buildings get an outline.

Not recommended: 3D-GloBFP (median error 21.9 m, houses about 21 m too tall); GlobalBuildingAtlas (CC BY-NC, and 1.65 GB + 7.8 GB per tile); Microsoft and Google v3 alone (no heights in Thailand; outlines already inside Overture).

**Honest cost against the city data (test box, measured):**

| | City (BMA) | Open primary |
|---|---|---|
| Buildings / shapes | 10,357 | 17,458 shapes; 7,866 city buildings (75.9%) matched |
| With a height | 10,327 (99.7%) | 17,154 (98.3%) |
| Height error, all: median / p90 | (truth) | 2.7 / 8.9 m |
| > 23 m: median / p90 | (truth) | 7.2 / 22.8 m |
| > 60 m: median / p90 | (truth) | 10.5 / 39.5 m |
| > 120 m: median / p90 | (truth) | 29.1 / 113.0 m |
| Tallest ten | 221.1 ... 158.8 m | all present; 3 right-ish from OSM (222.0, 160.0, 147.2), 7 flattened to 92 to 102 m |
| Size, box (same minified format) | 3,376,081 B raw, 515,273 B gzip | 5,115,730 B raw, 982,393 B gzip |

For a FAR envelope shown among neighbours, the open data is good for the low and mid-rise fabric and reliably tells you a tower is there, but it understates most towers over 100 m by 50 to 120 m. The 120 shapes marked `2.5D-capped` could be drawn with a "100 m+" hatch rather than a false flat top.

**Attribution lines required**
- "© OpenStreetMap contributors" (ODbL), "Overture Maps Foundation" (ODbL), "Microsoft Global ML Building Footprints" (ODbL), "Google Open Buildings" for the outlines and "Google Open Buildings 2.5D Temporal" for heights (CC BY 4.0 or ODbL).
- The data file itself must be offered under ODbL 1.0 (share-alike on the database, not on the app code).

## 9. What could not be tested

- GLO-30 / AW3D30 surface models (slow connection, timed out); GHSL and WSF 3D (judged by documentation only).
- Google Open Buildings v3 polygons as a separate file (1.0 GB per S2 cell; measured only via Overture).
- GlobalBuildingAtlas (licence and size).
- Microsoft tile complete count (download at about 0.2 MB/s; partial read only).
- Other 2.5D years (2016 to 2022) were not tried; 2023 only.

Status: done 2026-12-07.
