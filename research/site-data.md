# Site data sources for central Bangkok

Research for BRIEF.md section 3 ("Real site": the plot sits in 3D among actual buildings and roads). Tested 7 Dec 2026 from a laptop in India, no accounts, no keys. Every figure below was measured by a request shown here, or is quoted from a page and marked as such; anything else is marked unverified.

Test areas:
- **Sukhumvit (Watthana)**: centre 13.7320 N, 100.5745 E (Phrom Phong, around Soi 33 to 43 and Soi 24 to 30, per the soi names OSM returned for this circle; Soi 39 to 55 lies just east of it), radius 500 m.
- **Ari (Phaya Thai)**: centre 13.7795 N, 100.5445 E (BTS Ari), radius 500 m.

Status: COMPLETE (7 Dec 2026). Recommendation in section 11.

## 1. OpenStreetMap via Overpass API (buildings and roads)

- **What**: crowd-mapped vector data; buildings as closed ways/relations with optional `height` and `building:levels`; roads as `highway=*` ways with `name`, `lanes`, `width`.
- **URL**: https://overpass-api.de/api/interpreter (main), https://overpass.kumi.systems/api/interpreter (mirror).
- **Licence**: ODbL 1.0. Attribution "© OpenStreetMap contributors" visible on the map. A derived database (e.g. a pre-baked GeoJSON) shipped publicly must also be offered under ODbL (share-alike applies to the data file, not to the app code).
- **Request run** (POST, form field `data`), per area, 500 m radius:
  - buildings: `[out:json][timeout:90];(way["building"](around:500,LAT,LON);relation["building"](around:500,LAT,LON););out geom tags;`
  - roads: `[out:json][timeout:90];way["highway"](around:500,LAT,LON);out geom tags;`
  - script: scratchpad `osm.py` (Python urllib, 2 tries per endpoint).

### Measured (7 Dec 2026)

| | Sukhumvit (Watthana) | Ari (Phaya Thai) |
|---|---|---|
| Building footprints in 500 m | **745** | **885** |
| with `height` | 4 (1%) | 2 (0%) |
| with `building:levels` | 27 (4%) | 215 (24%) |
| levels: min / median / max (tagged ones) | 2 / 21 / 52 | 2 / 3 / 42 |
| tagged buildings of 20+ floors | 15 | 11 |
| `building=*` values | yes 706, apartments 22, hospital 7 | yes 408, house 318, apartments 50, commercial 42 |
| Buildings response | 505 KB, 46.9 s | 594 KB, 44.1 s |
| Road ways in 500 m | 176 | 440 |
| with `name` | 36 (20%) | 47 (11%) |
| with `width` | **0** | **0** |
| with `lanes` | 10 (6%) | 19 (4%) |
| highway classes | service 82, residential 75, primary 5, tertiary 4 | service 273, residential 83, footway 37, primary 9, tertiary 8 |
| Roads response | 89 KB, 39.1 s | 252 KB, 45.6 s |

- Soi names come through well where tagged (e.g. "Soi Sukhumvit 39", "Soi Sukhumvit 41", "Soi Ari 1".."Soi Ari 5", in `name:en`; Thai in `name`).
- Of 5 primary ways at Sukhumvit, all 5 carry `lanes`; residential sois: 4 of 75 carry lanes. No `width` anywhere in either sample.
- **CORS**: response header `Access-Control-Allow-Origin: *` (measured). Callable from a browser.
- **Reliability**: the main endpoint returned **HTTP 502 Bad Gateway** on the first try of 2 of the 4 queries (second try succeeded); each query then took 39-47 s. Too slow and flaky for a live "draw and see at once" app. Overpass usage policy asks for modest use; a public demo hitting it on every load is not appropriate.
- **Failure modes**: 502/504 under load, 40 s+ latency, rate limits (HTTP 429). Height coverage: 1-24% of footprints, so most buildings need a fallback height.
- **Verdict**: best free source for **road geometry and soi names**, and good footprint geometry, but heights are mostly missing. Pre-bake, do not call live.

## 2. BMA City Planning and Urban Development Department ArcGIS server (zoning, buildings, road widths)

**The key find.** The BMA's own GIS server is public, needs no key, answers in under a second, and sends CORS headers. It holds the Comprehensive Plan zones **with FAR and OSR as attributes**, a 1:1000 building layer **with a measured height for almost every building**, and a road register **with right-of-way width**.

- **Server root**: https://cpudgiapp.bangkok.go.th/arcgis/rest/services?f=json (ArcGIS Server 11.5; 25 folders listed, e.g. GI_Platform, Basemap_Service, ROAD, Plan4BKK, BMA3D, BMA_Parcel, DOL, Taxmap).
- **Owner**: layer `copyrightText` = "สำนักผังเมืองกรุงเทพมหานคร" (BMA City Planning and Urban Development Dept). **Licence: none stated on the service** (see licence note at end of this section).
- **CORS** (measured with `Origin: http://localhost:5173`): `Access-Control-Allow-Origin: http://localhost:5173` + `Access-Control-Allow-Credentials: true`, i.e. the server reflects the caller's origin. Browser `fetch` works from any origin.
- **Coordinates**: native UTM 47N (EPSG:32647); `outSR=4326` and `f=geojson` both work, so the browser can get WGS84 GeoJSON directly.
- Folders `BMA3D`, `BMA_Parcel`, `DOL` list **zero public services** (anything there is secured or absent).

### 2a. Zoning: Comprehensive Plan 2013 (B.E. 2556), land-use layer

- **Layer**: `GI_Platform/BMAGI_Planing/MapServer/1` "แผนผังข้อกำหนดการใช้ประโยชน์ที่ดิน" (land-use regulation map), polygon, maxRecordCount 1000, capabilities Map,Query,Data. **607 polygons** for all Bangkok (`returnCountOnly`).
- **Fields**: `LUP_ZONE` (zone code, Thai digits, e.g. ย.๑๐), `LUP_SUBZON` (sub-area, e.g. ย.๑๐-๔), `LUP_USE` (numeric class), `LUP_FAR`, `LUP_OSR` (open-space ratio, % of total floor area), `LUP_F_SETB` / `LUP_S_SETB` / `LUP_R_SETB` (front/side/rear setbacks), `LUP_MIN_LO` (minimum lot), `LUP_MAX_HE` (max height), `LUP_COLOUR` (Thai colour name), `LUP_DEST` (land-use name), `LAW_URL` and `TABLE_URL` (Google Drive links to the plan text and summary table), `LUP_ID`.
- **Point-in-zone request run** (GET, 0.47-0.54 s each, ~4.2 KB):
  `https://cpudgiapp.bangkok.go.th/arcgis/rest/services/GI_Platform/BMAGI_Planing/MapServer/1/query?geometry=100.5745,13.7320&geometryType=esriGeometryPoint&inSR=4326&spatialRel=esriSpatialRelIntersects&outFields=*&returnGeometry=false&f=json`

| Point | Zone | Sub-zone | FAR | OSR | Colour / use | Setback, height, min-lot fields |
|---|---|---|---|---|---|---|
| Sukhumvit 13.7320, 100.5745 | ย.๑๐ (Yor.10) | ย.๑๐-๔ | 8.0 | 4.0 | brown, very-high-density residential | all 0 |
| Sukhumvit Soi 39-55 side 13.7345, 100.5790 | ย.๙ (Yor.9) | ย.๙-๑๙ | 7.0 | 4.5 | brown, very-high-density residential | all 0 |
| Ari 13.7795, 100.5445 | ย.๑๐ (Yor.10) | ย.๑๐-๒ | 8.0 | 4.0 | brown, very-high-density residential | all 0 |

- **Setback/height/min-lot fields are 0** in every polygon tested: the layer does **not** encode those rules; they come from the plan text and the Building Control Act ministerial regulations (road-width-dependent). FAR and OSR are usable directly.
- Same Yor.9 code appears with FAR 6/OSR 5 and FAR 7/OSR 4.5 in different polygons (distinct-values query below), so **read FAR/OSR from the polygon, not from a zone-code lookup table**.
- **Distinct (zone, FAR, OSR, colour) combos** (`returnDistinctValues=true`): 30. Codes: ก.1-ก.5 (rural/agricultural conservation, FAR 0.5-1), ย.1-ย.10 (residential, FAR 1.0 to 8.0), พ.1-พ.5 (commercial, FAR 5 to 10), อ.1-อ.3 (industrial/warehouse, FAR 1-2), ศ.1-ศ.2 (Thai culture conservation, FAR 3-4), ส. (government), ขาว / ทหาร (white / military, FAR 0).
- **Whole sub-zone polygon as GeoJSON** (`returnGeometry=true&outSR=4326&f=geojson`): ย.๑๐-๔ is 9,957 bytes, 1.44 s. Saved to `samples/bma_zone_yor10-4.geojson`.
- **Layer 2** of the same service, "ข้อบัญญัติควบคุมการก่อสร้างอาคาร และใช้ประโยชน์อาคาร" (building-control ordinance areas), also answers point queries: both test areas fall in BD_CODE 7.1 "บริเวณที่ 3" (2005 retail/wholesale building ban ordinance, with a Royal Gazette PDF link in `BD_URL1`); Ari also in 7.2 (2006 signboard ordinance). Useful as an extra rules overlay.
- **Draft 4th revision**: `GI_Platform/BMAGI_Planing_2024/MapServer` (layer 1, same title) and folder `Plan4BKK/` with services named "ร่างผังเมืองรวมกรุงเทพมหานคร_ปิดประกาศ90วัน_20260818" (draft posted for 90 days from 18 Aug 2026) and "ร่างฉบับความเห็นกรมโยธาฯ" (draft with DPT comments). Fields of the draft not yet inspected (see later section if added). The **2013 plan is the one in force** as far as found; news results say the revision is expected in 2027 (unverified date).
- **Failure modes**: government server, no SLA; may change service names (there are already `_2024`, `_2562`, `_2564`, `_2568` copies); Thai digits in codes need normalising; reflected-origin CORS could be tightened at any time.

### 2b. Buildings: BMA 1:1000 basemap 2025 (B.E. 2568), with heights

- **Layer**: `Basemap_Service/CPUD_Basemap_2568/MapServer/5` "อาคาร" (buildings), polygon, maxRecordCount 2000. Same layer in `CPUD_Bsemap1000Use_2568`. Other layers in that service: landmarks, spot heights, rail transit lines (3), road centrelines (7), **road edges (8), road area polygons (9)**, water, admin boundaries.
- **Fields include** `BL_HEIGHT` (metres), `BL_NSTOREY`, `BL_USE`, `BL_AREA`, `BL_NAME_T`, plus address and owner-type fields (`BL_HOUSENUM`, `BL_ROAD`, `BL_OWNER`...). **Only geometry + BL_HEIGHT + BL_NSTOREY should be pulled; do not republish the address fields.**
- **Request run** (paged; script `bmabld.py`):
  `.../CPUD_Basemap_2568/MapServer/5/query?geometry=LON,LAT&geometryType=esriGeometryPoint&inSR=4326&distance=500&units=esriSRUnit_Meter&spatialRel=esriSpatialRelIntersects&outFields=BL_HEIGHT,BL_NSTOREY,BL_USE&returnGeometry=true&outSR=4326&geometryPrecision=7&f=geojson`

| | Sukhumvit | Ari |
|---|---|---|
| Buildings in 500 m (`returnIdsOnly`) | **1,600** | **1,913** |
| OSM count, same circle, for comparison | 745 | 885 |
| with `BL_HEIGHT` > 0 | **1,599 (99.9%)** | **1,885 (98.5%)** |
| with `BL_NSTOREY` | 722 (45%) | 939 (49%) |
| height median / p90 / max (m) | 8.3 / 18.0 / 217.8 | 7.3 / 16.2 / 149.1 |
| buildings 60 m+ / 100 m+ | 28 / 14 | 17 / 5 |
| GeoJSON (3 fields, 7-decimal coords) | 623 KB, 113 KB gzipped | 658 KB, 114 KB gzipped |
| Time to fetch all pages | 9.7 s (8 requests) | 6.3 s (5 requests) |

- **Paging trap (measured)**: the first page stops at ~1,561-1,609 features with `exceededTransferLimit: true` even below maxRecordCount, and `resultOffset` paging then returns **duplicates** (2,062 raw features for 1,600 unique). Page by `returnIdsOnly` then `objectIds=` chunks, or dedupe. A `returnCountOnly` with `distance` returned `{"count":1}`, which is wrong; use `returnIdsOnly` for counts.
- Heights are plausible on sight (houses 6-8 m, towers to 150-218 m), not checked against a known tower; one check worth doing before relying on it: compare 3-4 named towers with published heights (unverified so far).
- Saved sample: `samples/bma_buildings_sukhumvit_300m.geojson` (cut, see samples list).

### 2c. Road right-of-way width: BMA road register

- **Service**: `ROAD/ROAD_BMA/MapServer` (also as FeatureServer). Layer 0 "ถนน สำนักการโยธา" (main roads, Public Works Dept), layer 1 "ถนน สำนักงานเขต" (district roads and sois), layer 2 other agencies. Polylines.
- **Fields**: `ROAD_NAME`, `ROAD_WIDTH` = "ความกว้างเขตถนน (ม.)" (**right-of-way width, m**), `SURFACE_WIDTH` (carriageway), `ROAD_LANE`, `PAVEMENT_LEFT/RIGHT`, `ROAD_START/END`, `DISTRICT_NAME`.
- **Request run**: `fields.py` (point + `distance=500`, `outFields=*`), 0.5-0.7 s per layer.

| | Sukhumvit | Ari |
|---|---|---|
| Layer 0 (main roads) in 500 m | 6 features, 5 with ROAD_WIDTH | 4 features, 4 with ROAD_WIDTH |
| Layer 1 (sois) in 500 m | 19 features, **18 with ROAD_WIDTH** | 16 features, **5 with ROAD_WIDTH** |
| Examples | Sukhumvit Rd 31.0 m (6 lanes, segment to Soi 52); Soi Sukhumvit 26 11.4 m; Soi 28 13.0 m; Soi 30 8.0 m; Soi 49/3 4.5 m | Phahon Yothin Rd 24.0 m; Soi Ari 3 5.0 m; Soi Phahon Yothin 4 4.0 m; Soi Ari 4 (south) blank |

- Coverage is good in Watthana/Khlong Toei, patchy in Phaya Thai. The register is per named road segment (one width for a whole soi), so it is the **recorded** width, not a measured width at the plot.
- **Second width source**: the 1:1000 basemap has **road edge lines (layer 8) and road area polygons (layer 9)**; width at the plot frontage could be measured geometrically from these. Not yet tested.
- **Honest position**: width can be pre-filled automatically for most named roads and many sois, but the legal width is the public right-of-way at the plot; the app should show the register value, let the user override it, and say which was used.

### Licence note for the BMA server

No licence or terms are shown on the REST endpoints (`copyrightText` names the department only). Using it for a non-commercial demo with attribution ("Data: Bangkok Metropolitan Administration, City Planning and Urban Development Dept") is the reasonable reading, but **reuse terms are unverified**; checked next on data.bangkok.go.th / data.go.th.

## 3. Mass transit stations (BTS, MRT, Airport Rail Link)

### 3a. BMA thematic layer (primary)

- **Layer**: `GI_Platform/BMAGI_Thematic/MapServer/36` "สถานีรถไฟฟ้า" (rail transit stations), points. Lines in layer 37. Same pair in `GI_Platform/BMAGI_Basemap/MapServer` layers 2 and 10.
- **Request run**: `https://cpudgiapp.bangkok.go.th/arcgis/rest/services/GI_Platform/BMAGI_Thematic/MapServer/36/query?where=1%3D1&outFields=*&returnGeometry=true&outSR=4326&f=geojson` -> **137 stations, 66 KB, ~2.0 s**. Saved whole as `samples/bma_rail_stations.geojson`.
- **Fields**: `MS_NAME` (Thai only, e.g. สถานีอารีย์), `MS_ROUTE`, `MS_COLOUR`, `MS_OWNER`, `UPDATE_YEAR` (all 2564 = 2021).
- **By line**: Green/Sukhumvit 47, Blue 38, Purple 16, Dark-green/Silom 12, Dark-red 10, **Airport Rail Link 8**, Light-red 3, Gold 3.
- **Spot checks**: Ari 13.77971, 100.54461; Phrom Phong 13.73044, 100.56973; Thong Lo 13.72425, 100.57853; Asok 13.73700, 100.56043; MRT Sukhumvit 13.73757, 100.56149. All in the right place against the OSM/known layout.
- **Gap**: 2021 snapshot. **Yellow and Pink monorail lines (opened 2023, per general knowledge, unverified here) are missing**, as are later Green/Blue extensions. For Sukhumvit and Ari this does not matter; all nearby stations are present. No English names: add them by hand for the few stations in the chosen zone.

### 3b. OSM via Overpass (fallback)

- **Request run** (Python, POST): `[out:json][timeout:120];(node["railway"="station"](13.60,100.35,13.95,100.80);node["public_transport"="station"]["railway"](13.60,100.35,13.95,100.80);node["station"="subway"](13.60,100.35,13.95,100.80););out tags;` -> 274 nodes, 179 KB, 37.8 s. (Use `out body;` to get coordinates; `out tags` dropped them.)
- `network`/`operator` values include MRT 47, Metropolitan Rapid Transit 42, SRT 44, BTS 24, Eastern Bangkok Monorail (Yellow) 22, Northern Bangkok Monorail (Pink) 2, ARL 8; English names present (Ari, Phrom Phong, Thong Lo, Asok). Tagging is inconsistent (Thai and English operator names mixed, some without network), so it needs cleaning but is more current.
- **Note**: plain `curl` to overpass-api.de got **HTTP 406 Not Acceptable** (default curl User-Agent refused); a named User-Agent worked. Browsers are fine.

## 4. Google Photorealistic 3D Tiles (Map Tiles API)

- **What**: photogrammetry mesh (OGC 3D Tiles / glTF) of buildings, trees and terrain. Renders in CesiumJS, deck.gl (`Tile3DLayer`) and three.js (via `3d-tiles-renderer`).
- **URL**: `https://tile.googleapis.com/v1/3dtiles/root.json?key=...`
- **Request run without a key**: `curl https://tile.googleapis.com/v1/3dtiles/root.json` -> **HTTP 403 PERMISSION_DENIED**. A key is required; this brief forbids using one, so **Bangkok coverage was not tested and is unverified**. Google's coverage page has a search box for this (developers.google.com/maps/documentation/javascript/3d/coverage); not checked.
- **Cost and quota** (read on developers.google.com/maps/documentation/tile/usage-and-billing, 7 Dec 2026): SKU "Map Tiles API: Photorealistic 3D Tiles", **Enterprise** category; max **10,000 root tileset requests per day** per project; tile requests from a session do not count against the daily quota; a session lasts up to 3 hours. Price per 1,000 and free cap are on the separate pricing list, not read (a search result says Enterprise SKUs get 1,000 free requests per month; unverified).
- **Key exposure**: the key ships to every visitor's browser. It can be restricted by HTTP referrer, but it is tied to a billing account; on a public repo + public site, anyone can burn the quota. Requires creating a Google Cloud account and billing, which is out of scope here.
- **Terms**: Google logo and data attributions must be shown (Google Maps Platform terms, not re-read here); caching/offline storage of tiles is restricted, so pre-baking is not allowed.
- **Fit for this tool**: looks best, but it is a mesh: the plot's existing buildings cannot be removed to show the proposed design without clipping tricks, and it cannot be styled to match the app. **Not recommended** for a public, key-free build.

## 5. Google Open Buildings 2.5D Temporal

- **What**: per-pixel building presence and height raster, annual 2016-2023, from Sentinel-2, effective resolution 4 m; heights relative to terrain, range **0-100 m** (read on the Earth Engine catalogue page via search result).
- **URL**: Earth Engine `GOOGLE/Research/open-buildings-temporal/v1`; https://sites.research.google/gr/open-buildings/temporal (lists Thailand as covered).
- **Licence**: CC BY 4.0 and ODbL 1.0 (catalogue page, as quoted by search).
- **Fetch**: only through Google Earth Engine (needs a Google account + Earth Engine project) or bulk GeoTIFF downloads. **Not tested**: both need sign-in, which this research does not do.
- **Fit**: a 4 m raster with a 100 m cap cannot draw Sukhumvit's 150-218 m towers (BMA data shows 14 buildings over 100 m in one 500 m circle) and has no clean footprints. **Not recommended**; BMA heights are better in every respect for Bangkok.

## 6. Vector tiles with building extrusion (OpenFreeMap tested; MapTiler, Mapbox not tested)

- **OpenFreeMap** (https://openfreemap.org): free, **no key, no account**, OpenMapTiles schema, planet build `20261122_124456_pt`, max zoom 14. TileJSON `https://tiles.openfreemap.org/planet` sends `access-control-allow-origin: *`. Attribution required: "OpenFreeMap © OpenMapTiles Data from OpenStreetMap". Data licence ODbL (OSM).
- **Request run**: one z14 tile per area (`.../planet/20261122_124456_pt/14/{x}/{y}.pbf`), decoded with `mapbox-vector-tile` (script `mvt.py`). A z14 tile is about 2.4 km wide here, so counts are not comparable with the 500 m circles.

| | Sukhumvit z14/12769/7560 | Ari z14/12767/7558 |
|---|---|---|
| Tile size / time | 244 KB, 0.26-0.44 s | 299 KB, 0.17-0.22 s |
| Building polygons | 4,918 | 6,026 |
| at the **default 5 m** `render_height` (no OSM height) | **4,852 (98.7%)** | **5,295 (87.9%)** |
| 20 m or taller | 53 | 86 |
| max `render_height` | 183 m | 191 m |

- Buildings with the same height are merged into one multipolygon feature (34 features per tile), so per-building styling or picking needs care.
- **Verdict**: an excellent keyless **2D basemap** (roads, water, landuse, labels) for MapLibre. Its 3D buildings are flat 5 m boxes for 88-99% of the area, so extruding them would look wrong next to an accurate proposed tower. Use for the basemap; do not use for 3D context.
- **MapTiler** and **Mapbox**: both need an account and a key (Mapbox public `pk.` tokens are designed to be exposed with URL restrictions; MapTiler keys likewise). Not tested (no accounts). Their building heights in Thailand are also OSM-derived as far as their docs say (unverified), so they would share the same gap.

## 7. Overture Maps buildings (release 2026-10-21.0)

- **What**: conflated global buildings (OSM + Google Open Buildings + Microsoft ML Buildings + others) as GeoParquet on S3/Azure, with `height`, `num_floors`, `class`, per-feature `sources`.
- **URL**: `s3://overturemaps-us-west-2/release/2026-10-21.0/theme=buildings/type=building/*` (release found via https://stac.overturemaps.org/catalog.json). Public bucket, no key.
- **Licence**: ODbL 1.0 for the buildings theme (Overture docs, not re-read here; mixed CDLA/ODbL sources); attribution "© OpenStreetMap contributors, Overture Maps Foundation".
- **Request run**: DuckDB 1.x `httpfs` + `spatial` in a scratch venv (script `overture.py`), bbox filter on `bbox.xmin/ymin` over a **1 km x 1 km square** around each centre (not the 500 m circle; the square is ~27% larger in area).

| | Sukhumvit | Ari |
|---|---|---|
| Buildings in 1 km square | 1,516 | 1,433 |
| from OSM / Google Open Buildings / Microsoft ML | 952 / 474 / 90 | 1,047 / 324 / 62 |
| with `height` | **3 (0.2%)** | **2 (0.1%)** |
| with `num_floors` | 31 (2%) | 257 (18%) |
| Query time from laptop | 131 s | 124 s |

- Overture adds ML footprints that OSM lacks but **adds no heights for Bangkok**; it carries the same OSM `building:levels` as `num_floors`. Even its footprint count in a larger square is below BMA's count in the smaller circle (1,600 / 1,913).
- **Browser use**: querying GeoParquet from a browser is possible with DuckDB-WASM but takes minutes per area (above); Overture also publishes PMTiles builds (not tested, unverified URL scheme). Only sensible as a pre-baked file.
- **Verdict**: no advantage over BMA for Bangkok; useful only if the BMA server disappears and OSM footprints are thin.

## 8. Basemap imagery and terrain (all fetched keyless; CORS measured)

| Source | Request run | Result | CORS | Licence / terms |
|---|---|---|---|---|
| **OpenFreeMap** vector style "liberty" | `https://tiles.openfreemap.org/styles/liberty` | 200, 43 KB, 0.25 s | `*` | Free, no key; attribution OpenFreeMap / OpenMapTiles / OSM (ODbL). |
| **Esri World Imagery** (satellite, ~0.3-0.6 m in cities, unverified resolution) | `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/17/58015/102158` | 200, 15 KB JPEG, 0.33 s | `*` | Attribution "Source: Esri, Vantor, Earthstar Geographics, and the GIS User Community" (from service `copyrightText`). Esri's terms for keyless use outside Esri SDKs are restrictive (production use expects an ArcGIS account; unverified for this case). Acceptable for a demo with attribution; risk noted. |
| **EOX Sentinel-2 cloudless 2024** | `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2024_3857/default/g/14/7560/12769.jpg` | 200, 25 KB, 1.26 s | reflects origin | 10 m imagery: too coarse at plot scale. 2016 layer is CC BY 4.0; later years CC BY-NC-SA 4.0 (EOX site, unverified here). Non-commercial only. |
| **AWS Terrain Tiles** (Terrarium PNG DEM) | `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/12/3192/1890.png` | 200, 38 KB, 1.07 s | `*` | Open (Mapzen/AWS, various public DEMs, attribution list on the registry). Bangkok is flat (~0-5 m, unverified); terrain adds little; a flat ground plane is honest. |
| **BMA 1:1000 / 1:4000 basemaps** | `Basemap_Service/Basemap1000_TILE` etc. | cached PNG tiles, **UTM 47N (EPSG:32647) only**, line drawings, not imagery | reflects origin | Same unclear terms as section 2. Not useful as a web-mercator basemap. |
| **Google satellite / Mapbox satellite** | not tested | need keys and accounts | | out of scope. |

## 9. More from the BMA server: draft plan, field caveats

- **Draft 4th-revision zones, same point queries** (0.67-0.73 s):
  - `GI_Platform/BMAGI_Planing_2024/MapServer/1` returns the **same values as the 2013 layer** (Sukhumvit ย.๑๐-๔ FAR 8 OSR 4; Ari ย.๑๐-๒ FAR 8 OSR 4), so despite the name it is a copy of the plan in force.
  - `Plan4BKK/Comprehensiveplan4_15day/MapServer/1` (the new draft, fields `DES_NEW`, `LUP_CODE`, `FAR`, `OSR`, `LINK`): Sukhumvit point -> **ย.๑๕-๓, FAR 8.0, OSR 5.0** (draft renumbers zones; OSR rises from 4 to 5). Ari point falls on a polygon coded "ถนน" (road, FAR null): the draft cuts road reserves out as their own polygons, so a point on Phahon Yothin returns no zone. The draft also carries 10/25/100-year flood-risk layers (42-44) and open-space lines along roads (ล.๒).
  - Use the 2013 plan for the rules (it is the law in force as found) and optionally show the draft value as a note.
- **`BL_NSTOREY` is not reliable for towers**: the 150.4 m building at 13.73326, 100.57047 has `BL_NSTOREY = 1`; a 103.3 m one has 2. Use `BL_HEIGHT` only. One named check: "ดิ แอดเดรส สุขุมวิท 28" (The Address Sukhumvit 28) is 114.8 m in BMA data; its published height was not looked up (unverified).

## 10. Land parcels (plot boundaries)

- **Department of Lands LandsMaps** (https://landsmaps.dol.go.th): `curl https://landsmaps.dol.go.th/` -> **no response, timed out after 21 s** (HTTP 000) from this laptop in India, twice (site and an API-style path). Its public map shows one parcel at a time looked up by deed/parcel number; there is no published bulk or open API and no stated reuse licence (search found none). Bulk-harvesting parcels from it would breach its intent and possibly privacy rules. **Not usable.**
- **BMA server**: folders `BMA_Parcel`, `DOL`, `Taxmap` list **zero public services**. `BMA_Property/BMA_Property2566` is public but holds only **BMA-owned and public land** (layer 0 "แปลงที่ดินของกรุงเทพมหานคร", public-benefit land, Treasury land, and layer 7 "public right-of-way boundaries shown on DOL map sheets"). Not private plots. Layer 7 may help find the right-of-way edge for road width (not tested).
- data.go.th lists a DOL WMS of public-benefit land (น.ส.ล.) under CC BY (search result; not tested), again not private parcels.
- **Conclusion**: there is no public source of private plot boundaries. **The user draws the plot** (as the brief already requires); the app can snap to building footprints and road edges to help.

## 11. Recommendation

| Need | Primary | Fallback | Why (measured) |
|---|---|---|---|
| **Surrounding buildings, 3D** | **BMA 1:1000 basemap 2568, layer 5** (`BL_HEIGHT`) | OSM footprints (Overpass extract) with `building:levels` x 3.2 m, else 3 floors | BMA: 1,600 / 1,913 buildings in 500 m, 99.9% / 98.5% with height, towers to 218 m. OSM: 745 / 885 footprints, 4% / 24% with any height. Overture: 0.1-0.2% with height. OpenFreeMap tiles: 88-99% at a default 5 m. |
| **Roads, geometry and names** | **OSM** (pre-baked from Overpass) for drawing; English soi names | BMA 1:1000 road centrelines / road-area polygons (layers 7 and 9) | OSM 176 / 440 ways in 500 m with `name:en` on sois; BMA road layers are UTM-native and Thai-only. |
| **Road width (right-of-way)** | **BMA road register `ROAD/ROAD_BMA` `ROAD_WIDTH`**, matched to the soi the plot faces, shown as a pre-filled, editable value | **User enters it** (with OSM `lanes` hint where present); later, measure between BMA road-edge lines (layer 8) | Register: 18 of 19 sois with width at Sukhumvit, 5 of 16 at Ari; main roads all filled (Sukhumvit 31 m, Phahon Yothin 24 m). OSM: **0** ways with `width` in either area. |
| **Zoning (FAR, OSR)** | **BMA `GI_Platform/BMAGI_Planing/MapServer/1`** (2013 plan in force) | Same polygons pre-baked into the app (one zone ~10 KB); draft `Plan4BKK/Comprehensiveplan4_15day/1` as a side note | Point lookup 0.5 s, CORS open, returns zone, sub-zone, FAR and OSR. Setback, height and min-lot fields are empty (0) everywhere, so those rules must be coded from the plan text and building regulations. |
| **Transit stations** | **BMA `BMAGI_Thematic/MapServer/36`** (137 stations, 66 KB, saved) | OSM stations (274 nodes, English names, includes 2023 Yellow/Pink lines) | BMA is clean and complete for the Green/Blue/ARL lines around Sukhumvit and Ari; 2021 vintage. |
| **Basemap** | **OpenFreeMap** vector style (no key) under MapLibre/deck.gl | Esri World Imagery tiles with attribution for a satellite toggle | Both returned 200 with CORS `*` and no key. |
| Parcels | none exists publicly | user draws the plot | LandsMaps unreachable and not an open API; BMA parcel folders empty. |

### Live or pre-baked?

**Pre-bake a static dataset for one zone, and do not call any of these servers from the browser at run time.**

- The BMA server works from a browser today (origin-reflecting CORS, 0.5 s per query), but it is a government server with no SLA, its paging returns duplicates past ~1,600 features, it caps pages below `maxRecordCount`, and the brief says reviewers "will try to break it". A demo that depends on it fails the day it is slow or the origin rule changes. Overpass took 39-47 s per query and threw 502s; that is unusable live.
- Recommended bake: pick one sub-zone, e.g. **ย.๑๐-๔ (Yor.10, FAR 8, OSR 4) around Phrom Phong / Sukhumvit 26-43**; its polygon is 2.86 km² (`SHAPE.AREA` 2,856,194 m²). Pull, with a ~300 m buffer: BMA buildings (geometry + `BL_HEIGHT` only, objectId paging), BMA road register lines with widths, OSM roads (names), zone polygons touching the area, stations. At the measured ~2,000-2,400 buildings per km² and ~400 bytes per building, that is roughly 8-10k buildings, ~3-4 MB GeoJSON, ~0.6-0.8 MB gzipped (estimate scaled from the measured 623 KB / 113 KB gz for 1,600 buildings, not measured for the full zone). Converting to a compact binary or PMTiles would cut it further.
- Keep a small "refresh" script in the repo that rebuilds the files from the BMA server, so the data source is reproducible and attributable.
- In the UI, label the road width "From BMA road register: 11.4 m (edit)" and the zone "Yor.10-4, FAR 8, OSR 4 (BMA Comprehensive Plan 2013)".

### Attribution block the app should carry

"Buildings, zoning, road widths, stations: Bangkok Metropolitan Administration, Dept of City Planning and Urban Development (cpudgiapp.bangkok.go.th). Roads and basemap: © OpenStreetMap contributors, OpenMapTiles, OpenFreeMap." Plus Esri credits if the satellite toggle is used.

### Open risks

1. **BMA data reuse licence is unverified.** The services state an owner but no licence; data.go.th's portal-level licence is the DGA Open Government Licence, and a BMA dataset there (BDCTL_POLYGON) shows "License not specified" (search result; that page failed to load with a certificate error). For a public repo, ship only derived geometry + height, credit the BMA, and note the assumption in the one-pager.
2. BMA heights were not checked against published tower heights (one check suggested above).
3. Setbacks, height limits and road-width rules are not in any GIS layer; they need the regulations research (`research/regulations.md`).
4. Google 3D Tiles coverage of Bangkok, MapTiler/Mapbox building heights, Overture PMTiles and Google Open Buildings were **not tested** (need keys or accounts).

## Samples saved (research/samples, 456 KB total)

| File | What | Size |
|---|---|---|
| `bma_zone_yor10-4.geojson` | Zone polygon ย.๑๐-๔ with all LUP_ fields, WGS84 | 10 KB |
| `bma_buildings_sukhumvit_300m.geojson` | 585 BMA buildings within 300 m of 13.7320, 100.5745; properties `h` (m) and `floors` only | 228 KB |
| `bma_road_widths_sukhumvit_500m.geojson` | 25 BMA register roads within 500 m, `ROAD_NAME`, `ROAD_WIDTH`, `SURFACE_WIDTH`, `ROAD_LANE` | 58 KB |
| `bma_rail_stations.geojson` | All 137 BMA rail transit stations | 66 KB |
| `osm_roads_sukhumvit_500m.json` | Raw Overpass response, 176 highway ways | 89 KB |

Scripts used are in the session scratchpad (`osm.py`, `arc.py`, `fields.py`, `bmabld.py`, `overture.py`, `mvt.py`), not in the project.
