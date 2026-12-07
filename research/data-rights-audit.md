# Data rights audit: 3D building data for central Bangkok

Started 7 Dec 2026. Web research and keyless HTTP requests only; no accounts, keys or sign-ins. Builds on `site-data.md` and `risk-checks.md` Check 4 (not repeated here).

Labels: **[page]** = read on the page; **[secondary]** = read in a secondary source (search snippet, mirror, third-party article); **[not verified]**.

**This is not a legal opinion.** It records what sources say.

## A. City data legal status

### A1. Terms on the server and portals (requests run 7 Dec 2026, from India)

| Where | Result | Label |
|---|---|---|
| `https://cpudgiapp.bangkok.go.th/arcgis/rest/services/GI_Platform/BMAGI_Planing/MapServer?f=json` | `copyrightText: ""`, `description: ""`, `serviceDescription: ""`; no `license`/`licenseInfo` key | [page] |
| `.../GI_Platform/BMAGI_Thematic/MapServer?f=json` | same: all empty | [page] |
| `.../ROAD/ROAD_BMA/MapServer?f=json` | `copyrightText: ""`, `serviceDescription: "road"` | [page] |
| `.../GI_Platform/CPUD_Basemap_2568/MapServer?f=json` | no such service in folder GI_Platform (folder lists BMAGI_Basemap_2562/2564, BMAGI_Basemap, BMAGI_Planing_2024, BMAGI_Planing, BMAGI_Thematic, ExportWebMap*). The service used in site-data.md sits in another folder; its layer `copyrightText` "สำนักผังเมืองกรุงเทพมหานคร" was recorded earlier. No licence. | [page] |
| Server root `.../rest/services?f=json` | ArcGIS 11.5, 25 folders, no terms | [page] |
| data.bangkok.go.th (old CKAN portal) and `/api/3/action/package_search`, `/status_show` | no response (curl: HTTP 000 after 10-45 s; WebFetch: ECONNRESET) | two tries each, failed |
| **opendata.bangkok.go.th** | **HTTP 200**, new SPA titled "BKK Data Platform". Its JS bundle calls `J5e="https://data.bangkok.go.th/api/3/action"` and displays `license_title` as "สัญญาอนุญาต" per dataset. So the new portal is a front end on the same CKAN, which is unreachable from here; no dataset licences could be read. | [page] (bundle read) |
| bmagi.bangkok.go.th, cpd.bangkok.go.th | no response (HTTP 000) | failed |
| cpudapp.bangkok.go.th, webportal.bangkok.go.th | HTTP 403 | failed |
| Search snippets for data.bangkok.go.th | Building-group listings filtered on `license_id=License not specified` exist (e.g. https://data.bangkok.go.th/group/building?license_id=License+not+specified ...); a CPUD dataset "ผังการใช้ประโยชน์ที่ดิน" exists at https://data.bangkok.go.th/dataset/http-3d-cpd-bangkok-go-th (slug suggests it points at a 3D viewer, 3d.cpd.bangkok.go.th); licence of that dataset not visible in the snippet | [secondary] |
| data.go.th licence pages (`/en/pages/dga-open-government-license`, Conditions for Use PDF) | HTTP 403 (curl and WebFetch) | failed |

Conclusion A1: still **no licence or terms found** for the CPUD building, road or zoning services. Snippets suggest the BMA portal's building/planning datasets are commonly tagged "License not specified" [secondary].

### A2. Thai law defaults (not a legal opinion)

**Copyright Act B.E. 2537** (English translation, Wikisource, https://en.wikisource.org/wiki/Translation:Copyright_Act,_2537_BE) [secondary: unofficial translation; the Thai Gazette text is authoritative]:
- s.4 "artistic work" includes "(6) work of illustration, map, structure, sketch, or work of creating a three-dimensional figure ... in relation to geography, topography, or science" -> **maps are protected works**.
- s.7 "The following things are not deemed copyrighted works": "(1) news of the day and facts characteristic of mere information ..."; "(2) constitutions and laws"; "(3) regulations, rules, announcements, orders, explanations, and correspondences of ministries ... or any other state or local agencies"; "(4) judgments, orders, rulings, and official reports"; "(5) translations and compilations of the things under (1) to (4)" made by state or local agencies.
- s.12: a compilation "of data or any other things which can be read or transmitted using a machine" is protected where the compiler made it "by means of selection or arrangement" -> **databases can be protected as compilations** (selection/arrangement; no separate database right is mentioned).
- s.14: "Ministries, subministries, departments, or any other state or local agencies shall enjoy copyright over the works created ... on account of having been hired or ordered by them or under their control, save where otherwise agreed upon in writing." -> **government works are copyrighted by default** unless s.7 applies.
- s.32 para 1 (fair use): not infringement "if it is not contrary to the copyright owner's ordinary exploitation" and "does not immoderately affect the lawful rights of the copyright owner" (purposes listed in para 2, including research/study; not read in full).

**Digital Government Administration and Services Act B.E. 2562** (Thai text, PDF hosted at https://www.dsi.go.th/Files/Laws/พระราชบัญญัติ ๒.๑.pdf) [page]:
- s.3: "“หน่วยงานของรัฐ” หมายความว่า ราชการส่วนกลาง ราชการส่วนภูมิภาค ราชการส่วนท้องถิ่น ..." -> local government (which includes the BMA) is covered.
- s.17: "ให้หน่วยงานของรัฐจัดทำข้อมูลที่ต้องเปิดเผยตามกฎหมายว่าด้วยข้อมูลข่าวสารของราชการในรูปแบบข้อมูลดิจิทัลต่อสาธารณะ โดยต้องให้ประชาชนทั่วไปสามารถเข้าถึงได้อย่างเสรีโดยไม่เสียค่าใช้จ่าย และสามารถนำไปเผยแพร่ ใช้ประโยชน์ หรือพัฒนาบริการและนวัตกรรมในรูปแบบต่าง ๆ ได้" (agencies must publish information that the Official Information Act requires to be disclosed, digitally, freely accessible at no cost, and usable to republish or build services and innovations).
- Limit: s.17 covers information that **must be disclosed under the Official Information Act**; whether the CPUD 1:1000 building layer falls in that class is **not verified**. The land-use plan itself is a ministerial regulation published in the Gazette.

**DG Board announcement on open government data standards** (Gazette vol. 137, special part 148 ง, 24 June 2563; copy at https://stang.sc.mahidol.ac.th/pdf/itlaw/ratchakitcha_25630624.pdf) [page]:
- "“ข้อมูลเปิดภาครัฐ” หมายความว่า ข้อมูลที่หน่วยงานของรัฐต้องเปิดเผยต่อสาธารณะตามกฎหมายว่าด้วยข้อมูลข่าวสารของราชการในรูปแบบข้อมูลดิจิทัลที่สามารถเข้าถึงและใช้ได้อย่างเสรี ไม่จำกัดแพลตฟอร์ม ไม่เสียค่าใช้จ่าย เผยแพร่ ทำซ้ำ หรือใช้ประโยชน์ได้โดยไม่จำกัดวัตถุประสงค์" (open government data = data agencies must disclose, freely usable, reproducible, for any purpose).
- The attached guideline says the open data centre (Data.go.th) "กำหนดสัญญาอนุญาต (License) ที่เหมาะสมสำหรับข้อมูลเปิดภาครัฐ" -> licences are set per dataset/portal, not one automatic default for everything an agency serves.

**DGA Open Government License** (Thai text as republished at https://lawinsider.com/th/contracts/ccmuKrr5SWz) [secondary; the data.go.th original returned 403]:
- permits "ทำซ้ำ เผยแพร่ แจกจ่าย หรือใช้ประโยชน์ในรูปแบบอื่นใด"; attribution required: "การใช้ข้อมูลต้องมีการอ้างอิงถึงแหล่งข้อมูลที่เข้าถึงและหน่วยงานหรือบุคคลผู้เป็นเจ้าของ ข้อมูลด้วยทุกครั้ง"; no warranty.
- Scope: government open data published on the Open Government Data Center (data.go.th). An earlier search snippet (risk-checks.md) said it applies to data under the Data.go.th domain only [secondary].

**Is there a default licence for Thai government data?** Not found. Default under s.14 is government copyright; the DGA licence applies to data published through data.go.th; the DGA Act s.17 duty is to *publish* OIA-disclosable data in reusable form, which is a duty on the agency, not a licence text that attaches to the BMA ArcGIS server. [interpretation of the above; not verified by any source that addresses this exact case]

### A3. Asking permission, and what other public projects do

- **Contact route.** No CPUD data-request form or contact page could be read: www.bangkok.go.th/cpud, webportal.bangkok.go.th/cpud and www.bangkok.go.th returned HTTP 403 from here; cpud.bangkok.go.th, cpd.bangkok.go.th and bmagi.bangkok.go.th did not answer [page: status codes only]. A search snippet says the BMA portal's land-use dataset lists the department's email as contact [secondary; email not seen]. The general legal route is a written request under the Official Information Act [not verified for this data]. Practical: within 48 hours there is no realistic way to obtain written permission.
- **OSM community on Thai government data** (https://community.openstreetmap.org/t/documentation-of-gistda-import/90597, July-Aug 2020) [page]: "no specific terms of use" usually means "Then full copyright applies" (stephankn); the Open Government licence "is applied only to the data provided at data.go.th" (Nithinat_S); "I wouldn't assume that the data is free with absolutely no restrictions" (Paul_012); officials sometimes say "why don't you just go ahead and use it, it's already available" (Mishari). No permission was reported obtained.
- **Other public projects that reuse this city data** [page]: the search turned up public repositories by other candidates on this same assignment. Their names and details are left out of this file on purpose; none of their code or approach was used. The one relevant pattern: every project that uses the city's data credits it and says no licence is published, and none claims permission. An unrelated project's issue tracker (Oct 2026) reports that no Thai government dataset with heights was found under a stated licence.
  - Pattern: everyone who uses BMA data credits it and says no licence is published; nobody claims permission. Academic papers and news graphics were not searched to completion [not verified].

### A4. Zoning numbers and road-reserve widths as facts from a legal instrument (not a legal opinion)

- What the Act says [secondary, Wikisource translation]: s.7(1) facts "characteristic of mere information" and s.7(2) "constitutions and laws" and s.7(3) "regulations, rules, announcements, orders ... of ... state or local agencies" are not copyrighted works.
- The Bangkok Comprehensive Plan 2556 is a ministerial regulation (กฎกระทรวงให้ใช้บังคับผังเมืองรวมกรุงเทพมหานคร พ.ศ. ๒๕๕๖) with zone maps and a FAR/OSR table annexed [read in earlier research, regulations.md]. On the Act's words, the regulation text, its table of FAR/OSR per zone, and the annexed plan maps as published in the Gazette fall within s.7(2)/(3). The BMA's **digitised GIS polygons** are a separate rendering made by CPUD, which s.14 would give copyright to unless s.7(5) ("compilations of the things under (1) to (4)" made by agencies) covers them. **No source was found that addresses whether a GIS digitisation of a plan annex is covered by s.7(5).**
- The same reasoning would cover planned road-reserve widths that appear in the plan annex (planned roads, ถนนโครงการ), but **not** the road register (`ROAD_BMA` `ROAD_WIDTH`), which is an administrative register, not a law [interpretation; not verified].
- Defensible minimum on the sources found: FAR, OSR and zone codes typed from the regulation's table are law text (s.7(2)); reproducing them carries no copyright question. Building footprints and heights (survey data, s.4 map / s.12 compilation) get no help from s.7.

## B. Commercial and platform routes (documentation only; no sign-ups, no keys)

### B1. Google Photorealistic 3D Tiles (Map Tiles API)

- **Bangkok coverage: not verified.** Google's coverage page (https://developers.google.com/maps/documentation/javascript/3d/coverage) shows only an embedded map: "Use the search box to check for coverage in a specific location"; no list [page]. Cesium: "available for over 2,500 cities across the globe" [page, https://cesium.com/learn/photorealistic-3d-tiles-learn/]. No source naming Bangkok found. Keyless root request returns 403 (site-data.md).
- **Price** (https://developers.google.com/maps/billing-and-pricing/pricing) [page]: "Map Tiles API: Photorealistic 3D Tiles", category **Enterprise**, free cap **1,000** billable events/month, then **$6.00 per 1,000** (to 100,000). Billable event = root tileset request; one root request allows "at least three hours of tile requests" [page, /tile/3d-tiles]. Requires a Google Cloud project "with a billing account".
- **Policies** (https://developers.google.com/maps/documentation/tile/policies) [page]: "You may overlay your own 3D objects on Photorealistic 3D Tiles" (must say in the attribution which parts are Google's); "as long as the 3D objects aren't extracted, traced, or otherwise derived by hand or machine from Photorealistic 3D Tiles"; "you must not pre-fetch, index, store, or cache any Content except under the limited conditions stated in the terms"; attributions from each tile must be aggregated and shown and the Google logo not obscured. -> Drawing a proposed massing on top is allowed; using the mesh to compute neighbour heights, setbacks or shadows (extraction) is not; no pre-baking.
- **Key in a public web app** (https://developers.google.com/maps/api-security-best-practices) [page]: Map Tiles API is listed under "Apps and servers using web services" with the "IP addresses" restriction, and "Web service API keys are *not* expected to be publicly exposed to unauthorized users or untrusted applications"; suggests a proxy server. Whether a referrer restriction is accepted for Map Tiles was **not verified**. Google's own CesiumJS samples put the key in browser code [not verified today]. Judges could open the site without their own key only if the app ships the developer's key (or proxies it); every visit costs a root request against 1,000 free/month.
- **Renderers**: Google names "CesiumJS version 1.91 and later, or Cesium for Unreal" and requires a renderer "that supports the display of copyright attribution" [page]. deck.gl has an official example draping layers over Google 3D tiles (https://deck.gl/examples/google-3d-tiles) [page]. three.js 3DTilesRenderer has a Google auth plugin [not verified; GitHub page 404 today]. MapLibre GL has no native 3D Tiles layer; via deck.gl overlay [not verified].
- **Cesium ion as a second door to the same tiles**: "Photorealistic 3D Tiles are included with your Cesium ion account" [page]; Community plan: "Personal and non-commercial use", 15 GB streaming/month, "Google Photorealistic 3D Tiles: 1,000 root tiles per month" [page, https://cesium.com/platform/cesium-ion/pricing/]. Needs an ion account and token (Aadi would create it; not done). Same Google content terms apply [not verified in ion terms].

### B2. Other platforms: building heights in Bangkok

| Provider | Height source (from docs) | Label | Free tier / key in browser |
|---|---|---|---|
| Mapbox Streets v8 `building` | "Often this value is derived from the `building:levels` tag on OpenStreetMap"; "We estimate 3 meters per level if no exact height is specified"; vendors named only "Zenrin (in Japan) and others" | [page] https://docs.mapbox.com/data/tilesets/reference/mapbox-streets-v8/ | public `pk.` tokens with URL restriction are meant for browsers [not verified today]; account needed |
| MapTiler planet schema | `render_height`: "An approximated height from levels and height of the building"; source named: OSM only | [page] https://docs.maptiler.com/schema/planet/ | key + account [not verified] |
| Esri OSM 3D Buildings (Living Atlas) | built from OSM Daylight; "Only a small percentage of all the OSM building footprints include 3D attributes" | [secondary] Esri blog snippets | ArcGIS account/key [not verified] |
| Esri 3D Buildings (3D basemaps) | "3D buildings data acquired from Maxar and TomTom, as well as Esri Community Maps Contributors"; moving to Overture | [secondary]; blog 403 | Bangkok coverage **not verified** |
| Cesium OSM Buildings | OSM; missing heights "computed from the number of levels ... assuming a height of 3 meters per level and that all buildings have at least 1 level" | [page] cesium.com OSM Buildings page | ion account; Community plan non-commercial |
| HERE, TomTom | proprietary building footprints exist; Bangkok height coverage and free-tier terms | **not verified** (not reached in time) | |

Net: none of these documents claims surveyed heights for Bangkok; the OSM-based ones inherit OSM's 1-4% height coverage (site-data.md).

**Keyless, licensed height source missed by site-data.md:** **Google Open Buildings 2.5D Temporal** is downloadable without sign-in. site-data.md said "only through Google Earth Engine ... or bulk GeoTIFF downloads ... both need sign-in"; that is wrong.
- Verified today: `GET https://storage.googleapis.com/storage/v1/b/open-buildings-temporal-data/o?prefix=v1/manifests/` returns a public listing; `HEAD .../v1/geotiffs/30e2c_2023_06_30/tile_2PjBfguk1SU.tif` -> **200, 759,556,024 bytes, Accept-Ranges: bytes** (range reads work; nothing downloaded) [page].
- Licence (https://sites.research.google/gr/open-buildings/temporal/) [page]: "The data is shared under the Creative Commons Attribution (CC BY-4.0) license" and ODbL v1.0, user's choice; Thailand listed ("THA Thailand"); "Heights for buildings are capped at 100 meters"; "The effective spatial resolution is around 4 meters"; "We have leveraged Copernicus Sentinel data (2016-2023) processed by the European Space Agency."
- Quality limit: towers above 100 m are capped (Sukhumvit has towers to ~218 m per BMA); our own measurement of this is in open-building-data.md.

### B3. Thai national sources

- **GISTDA Open Data**, dataset "[GISTDA 3D] รายการข้อมูล features" (CKAN API `https://opendata.gistda.or.th/api/3/action/package_show?id=gistda-3d-features`) [page]: from "GISTDA GeoTwin" 3D map service; resource "รายการข้อมูลแบบจำลองอาคาร ในประเทศไทย (Building footprint)" via `api-gateway.gistda.or.th` **with an API key** ("สามารถสมัครเพื่อใช้งาน API key ได้ที่ https://api-gateway.gistda.or.th"); `license_title`: **"License not specified"**; category "ข้อมูลสาธารณะ"; geo coverage national. Whether it carries heights for Bangkok: **not verified** (the key embedded in the catalogue URL was not used). 3d.gistda.or.th is a JS app; no terms readable.
- **Department of Public Works and Town & Country Planning, Department of Lands, Royal Thai Survey Department, NSO**: no building footprint or height dataset for Bangkok with a stated licence found (searches only; data.go.th 403; NSO publishes construction-permit statistics, not footprints) [secondary / not verified]. LandsMaps was unreachable earlier (site-data.md).

## C. Verdict

| Route | Licence clarity | Data quality for the brief | Effort (h) | Risk |
|---|---|---|---|---|
| BMA CPUD buildings + heights (baked) | **Unclear** (no terms; s.14 default is government copyright; DGA licence does not reach it) | Best: ~1,600-1,900 footprints per 500 m, 98-100% surveyed heights, towers to 218 m | 0 (done) | Medium: public repo redistributes an unlicensed government survey; mitigable by credit + no bulk copy |
| BMA zoning FAR/OSR from the plan's table | **Clear enough**: law text, s.7(2) | Exact | 0 | Low |
| BMA zone polygons / ROAD_BMA widths (baked) | Unclear (polygons maybe s.7(5); register not) | Best available | 0 | Low-medium; every peer project does it with credit only |
| OSM / Overture footprints | **Clear** (ODbL; share-alike on the shipped data file) | Footprints good; heights 0.1-4% | 2-3 | Low |
| + Google Open Buildings 2.5D heights on those footprints | **Clear** (CC BY 4.0, keyless) | ~96% coverage, median error ~3.5 m (peer), capped at 100 m, 2023 | 4-6 (raster window read + zonal stats) | Low; tall towers understated |
| + manual tall-tower heights (Wikidata CC0 / published figures) | Clear (CC0) | Fixes the 100 m cap for the dozen towers that matter | 1-2 | Low |
| Google Photorealistic 3D Tiles (Google key) | **Clear but restrictive**: overlay allowed; no extraction, no caching | Visually best if Bangkok is covered (not verified); cannot feed calculations | 3-5 + billing account | Medium: key must ship in browser against Google's web-service guidance; 1,000 free root requests/month then $6/1,000; needs his Google Cloud billing |
| Same tiles via Cesium ion Community | Clear, but "personal and non-commercial" plan | Same | 3-4 + ion account | Low-medium: job application is arguably not "personal"; quota 1,000 roots/month |
| Mapbox / MapTiler / Esri OSM / Cesium OSM Buildings | Clear | OSM heights only (3 m/level estimates) | 2-3 + account | Low; no quality gain |
| GISTDA GeoTwin footprints | **Unclear** ("License not specified", key-gated) | Unknown heights | unknown | Medium |

**Recommendations (not a legal opinion):**
1. **Safest route**: Overture/OSM footprints (ODbL) + Google Open Buildings 2.5D heights (CC BY 4.0) + a handful of tower heights from Wikidata (CC0); zone FAR/OSR typed from the regulation; road width from the user, pre-filled from OSM where tagged. Every element has a stated licence and no key.
2. **Best-quality legitimate route**: BMA CPUD surveyed heights for the context buildings, with the licence gap stated openly, plus the safe route kept as a switch or fallback. Optional visual layer: Google Photorealistic 3D Tiles for looks only (overlay allowed, no extraction), and only if Aadi accepts a billing account and a browser-exposed key; Bangkok coverage must be checked first by him with a key. Do not pre-bake or measure from Google tiles.
3. **Honest wording** (site footer and write-up):
   - Credit: "Surrounding buildings and heights: Bangkok Metropolitan Administration, City Planning and Urban Development Department (cpudgiapp.bangkok.go.th). Zoning: Bangkok Comprehensive Plan B.E. 2556 (ministerial regulation). Roads and basemap: © OpenStreetMap contributors, OpenMapTiles, OpenFreeMap." If the safe route is used: "Building heights: Google Open Buildings 2.5D Temporal (Google Research, CC BY 4.0), using Copernicus Sentinel data; footprints © OpenStreetMap contributors, Overture Maps Foundation (ODbL)."
   - Limitation: "The BMA publishes these layers on its public map server but states no reuse licence. They are used here for a non-commercial demonstration with credit; a production version would request the data from the department in writing. Heights are survey values as published and have not been checked on site." (For Google Open Buildings: "Satellite-derived heights, capped at 100 m; tall towers are shown at their published heights where known.")

**Still unknown**: dataset licences on data.bangkok.go.th (unreachable from India; opendata.bangkok.go.th is a front end on the same CKAN); data.go.th licence page (403); whether Google 3D Tiles cover Bangkok; whether Map Tiles accepts referrer-restricted keys; HERE/TomTom Bangkok heights; whether GISTDA's footprints carry heights; whether s.7(5) covers BMA's digitised plan polygons; CPUD's contact for a written request.
