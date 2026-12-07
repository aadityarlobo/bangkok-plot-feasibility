# Risk checks for the ย.10-4 tool (7 Dec 2026)

Status: COMPLETE 7 Dec 2026 (checks appended in the order finished: 6, 3, 1, 2, 7, 4, 3b-3c, 5). Summary at the end.

Labels: **read in the legal text** (Gazette / official copy of the law itself), **read in a secondary source** (ASA compilation, law firm, news, practitioner), **not verified**.

Builds on `regulations.md` (F1-F17, sections 1-6) and `site-data.md` (section 11); does not repeat them.


## Check 6. What already exists (feasibility / envelope tools)

Done by a helper agent in ~2 min of web search; labels per line. "read on page" = product page opened; "snippet" = search-result summary only (not verified). Product pages are marketing, not the tools themselves.


Web only, 7 Dec 2026. "Read on page" = I fetched the URL; "snippet" = from a search-result summary, not opened. Marketing pages describe features, not screens; nothing below was tried hands-on.

## International tools

- **Archistar** (AU). Input: a site search ("Search any site in Australia"), a feasibility calculator, design prompts, and uploaded drawings for AI PreCheck. Output: zoning, setbacks and overlays on the search; "code-aware 3D concept schemes" with "yield, GFA, and site coverage" plus sunlight/overshadowing; PreCheck gives "a clear pass or fail with a visual report". The page does not say how the envelope is drawn. archistar.ai, read on page.
- **TestFit** (Site Solver / Urban Planner). Input: site, typology, massing and parking edits, pro forma; a "zoning profile" (FAR, du/acre, parking ratio). Output: site plan and massing with live tabulations (units, mix %, stalls, FAR, coverage, cost), plus "zoning impact checks". Setbacks and step-backs follow the code "street face by street face and floor by floor". The page does not say how a violation is flagged, so unsure whether there is any colour or pass/fail. testfit.io and testfit.io/product/urban-planner, read on page; the zoning-profile detail is from a snippet (testfit.io/testfit).
- **Deepblocks**. Input: a parcel picked on a map, building use and floor count, adjustable assumptions, and a chat prompt (AIM). Output: zoning overlays, development standards and capacity, "instant 3D massing", financial models, and comparison charts (existing units vs capacity). Envelope not mentioned; zoning reports listed as "coming soon". deepblocks.com, read on page.
- **Giraffe**. Input: parcels plus zoning and other data layers; design rules (setbacks); cash-flow assumptions. Output: massing options drawn on the real site in 3D; live unit count, GFA and parking; a header row of site m², zoned FSR, GFA m² and margin; exports to Excel and CAD. Zoning is an input layer; the page names no envelope view. giraffe.build, read on page.
- **Autodesk Forma + Zoneomics 3D Envelope**. Input: an address or a drawn polygon. Output: a "Building Controls" side panel (height, setbacks, lot coverage, max floor area), then a generated 3D envelope for massing; the restrictions are "editable within limits". Covers the US and Canada only (Oct 2024). Native Forma has height limits in m above ground or above sea level, and live area metrics. Snippet (autodesk.com Forma blog; zoneomics.com blog returned 404).
- **Gridics**. Output: max buildable sq ft, units and footprint, and a 3D envelope as GeoJSON, via an API (ZoneIQ for city staff). Snippet (developer.gridics.com, cherre.com/vendors/gridics).
- **Envelope (NYC)**. Input: a parcel on a map. Output: a 3D zoning envelope, FAR, use mix, and air-rights scenarios. Snippet only; a third-party listing, unconfirmed (ncsmarketing.firstam.com/envelope). RunEnvelope and MeltPlan were also named for NYC; snippet only.
- **ArcGIS Urban**. The envelope is the maximum volume set by height, setbacks and skyplanes; FAR and coverage mean a building cannot fill all of it. doc.esri.com/en/arcgis-urban/12.2/help/help-zoning-envelopes.html, read on page.
- **UrbanSim Rapid Site Feasibility**: 3D envelopes with a pro forma, from a snippet. **UpCodes**: building-code research with an AI copilot, not envelope feasibility (snippet). **Hypar, Spacio, Prophetic**: nothing found in the time I had; not assessed.

## Thai tools

- **DPT land-use map** (plld.dpt.go.th/landuse). A checkraka article says anyone can check the colour of the zone they live in. It does not mention FAR or OSR. The host did not resolve when I fetched it, so it may have moved. Read on page (checkraka.com/house/article/141798).
- **DPT Town Square** (townsquare.dpt.go.th). DPT's hub of 16 digital services, including planning and building, launched Dec 2025 (2568). Snippet, Thansettakij; I did not open it.
- **LandsMaps** (Department of Lands). Zoning use type shown over land parcels (residential, commercial, industrial and so on). The article does not mention FAR or OSR. thansettakij.com/real-estate/432120, read on page.
- **Landuse Plan app** (private developer). Input: deed number, plan name or place. Output: land use, regulations and prohibitions on a map. No calculator is mentioned. Rated 2.3/5: hard to find plots, entering lat/long fails on the numeric keypad, and no updates in years. apps.apple.com/th/app/landuse-plan/id1573524031, read on page.
- **BMA cpudgiapp.bangkok.go.th**: the fetch returned an empty page (probably a JS map app). Not assessed. A Chula thesis used "the city's zoning map website" as a data source (snippet).
- **Thai FAR/OSR calculator for Bangkok**: none found in two Thai and one English search. The only calculators that turned up are generic (Omni Calculator, TestFit's free FAR calculator), and they do not use Thai rules. The Cushman & Wakefield note gives only indicative FAR ranges (snippet). Bangkok Post: FAR bonus of up to 20% (snippet). Draft 4th revision approved by the provincial committee 9 Apr 2026 (2569); effective date slipped to 2027 (2570) (snippet; dates unverified).

## Five things worth borrowing

1. **A "Building Controls" panel next to the 3D view** (Forma + Zoneomics). Each rule is a row with its value, and the envelope is generated from those rows. For us that means FAR, OSR, setbacks and the road plane, each with its clause number.
2. **A header strip of key numbers that updates on every edit** (Giraffe: site m², zoned FSR, GFA, margin; TestFit: "the numbers behind it never drift apart"). Ours: plot m², max GFA, used GFA, open space and height.
3. **A clear pass or fail per check** (Archistar PreCheck). We should put a reason on each line, for example "OSR 10% needed, 8.2% provided".
4. **Envelope and limits as separate layers.** ArcGIS shows that FAR and coverage stop a building filling the envelope. Show the envelope as a ghost volume, and show the massing's leftover GFA on its own.
5. **Rules editable "within limits"** (Zoneomics). Allow overrides such as road width or a FAR bonus, but mark each overridden value as user-entered.

## Three mistakes to avoid

1. **Showing only the zone colour.** The Thai tools I saw (DPT map, LandsMaps, Landuse Plan) stop at land use. None turns it into FAR, OSR or an envelope, and that gap is ours to fill.
2. **Hard plot search.** Landuse Plan's reviews complain that plots are hard to find and lat/long entry breaks on the keypad. Drawing the plot on a map should work on a phone first time.
3. **Numbers you cannot trace.** Gridics returns max buildable area without showing the method, and the market notes give only "indicative" FAR. Every figure we show should name its source: the 2013 Ministerial Regulation clause, or the Building Control Act clause for the road plane. Show the plan version too, since the 4th revision is pending.

## Check 3. Area-specific limits over ย.10-4

### 3a. BMA map server (queried 7 Dec 2026, keyless)

Server: https://cpudgiapp.bangkok.go.th/arcgis/rest/services?f=json . 25 folders: APEC2022, Basemap_Service, BMA3D, BMA_DATA_CONNECT, BMA_MSD, BMA_Parcel, BMA_Property, BMACPUDCDC, Community, DOL, EXTERNAL, FDBMA, GI_Platform, HID, KPI2567, Plan4BKK, PM25, PWD, RISK, ROAD, Taxmap, TEST, test_mike, Thematic, Utilities. 63 public Map/Feature services; every layer name was listed (crawl script in the session scratchpad).

Layers that matter for area limits (layer names as published):
- `GI_Platform/BMAGI_Planing/MapServer/2` "ข้อบัญญัติควบคุมการก่อสร้างอาคาร และใช้ประโยชน์อาคาร" (building-control ordinance areas; same data as `BMAGI_Thematic/21`).
- `BMAGI_Planing/4` and `/5` "แผนผังแสดงโครงการคมนาคมและขนส่ง" (plan's road projects, line and area = ถนนสาย ก/ข/ค/ง widenings).
- `BMAGI_Planing/7` and `/8` "แผนผังแสดงที่โล่ง" (open-space overlay, area and line = ล.๑, ล.๒, ล.๓).
- `BMAGI_Thematic/43` "ท่าอากาศยาน" (airport sites only, points/areas; not a safety surface).
- Draft 4th revision: `Plan4BKK/Comprehensiveplan4_15day/25` (ล.๒ roadside strips) and `/5` (road projects).
- **No layer anywhere on the server** named for height control, aviation safety zones (เขตปลอดภัยในการเดินอากาศ), conservation areas, or ministerial-regulation building-ban areas (กฎกระทรวง ... ห้ามก่อสร้าง). Layers 3 and 6 of BMAGI_Planing are group layers (query returns 400). Folders BMA3D, BMA_Parcel, DOL list zero public services.

Spatial queries (`spatialRel=esriSpatialRelIntersects`, `inSR=4326`) against: P = point 100.5745, 13.7320; BOX = 100.562-100.586 E, 13.722-13.750 N (covers Soi 23 to Soi 55 and some south-side sois); ZONE = the ย.๑๐-๔ polygon itself (`samples/bma_zone_yor10-4.geojson`).

| Layer | P | ZONE (ย.๑๐-๔) | BOX only | What it means |
|---|---|---|---|---|
| Ordinance areas (Planing/2) | 1: **BD 7.1 บริเวณที่ 3** | 2: BD 7.1 บริเวณที่ 3; **BD 7.2 บริเวณที่ 3** | + BD 7.2 บริเวณที่ 2 | 7.1 = "ข้อบัญญัติกรุงเทพมหานคร เรื่อง กำหนดบริเวณห้ามก่อสร้าง ดัดแปลง หรือเปลี่ยนการใช้อาคารบางชนิดหรือบางประเภท ในพื้นที่บางส่วนในท้องที่กรุงเทพมหานคร พ.ศ. ๒๕๔๘" (short name: retail/wholesale commercial buildings), Gazette เล่ม ๑๒๒ ตอนพิเศษ ๓๑ ง หน้า ๕, 30 Apr 2005, http://www.ratchakitcha.soc.go.th/DATA/PDF/2548/00156929.PDF . 7.2 = the 2006 ordinance banning signboard structures in parts of Bangkok, เล่ม ๑๒๓ ตอนที่ ๓๑ ง หน้า ๑๒๗, 23 Mar 2006, .../2549/00185224.PDF |
| Road projects, line (Planing/4) | 0 | 2: **ข๓๘** (16 m), **ข๔๑** (16 m) | + ข๕๔, ข๖๐ (16 m) | Planned 16 m right-of-way. By overlaying the BMA road register: ข๓๘ runs along **Sukhumvit Soi 39 (Phrom Phong)** (register ROW 18.4 m); ข๔๑ runs from **Soi 49/11 to Soi 55 (Thong Lo)** via Soi 49 (register 15.0 m) and 49/x lanes (4.5-6 m). |
| Road projects, area (Planing/5) | 0 | 2: ข๓๘, ข๔๑ | + ข๕๔, ข๖๐ | same as above, as polygons (usable to clip a plot) |
| Open space, area (Planing/7) | 0 | 0 | ล.๑-๗๒ Benchasiri Park (south of Sukhumvit, outside ย.10-4) | none on ย.10-4 |
| Open space, line (Planing/8) | 0 | 1: **ล.๓-๕ Khlong Saen Saep** (north edge) | + ล.๒-๑๑ Ratchadaphisek Rd | **No ล.๒ roadside strip touches ย.10-4 in the in-force layer**; Sukhumvit Road and Soi 39 are not ล.๒ in it. Plots on the Saen Saep bank get the ล.๓ waterside strip (Plan ข้อ ๔๐, see regulations F9) |
| Airport (Thematic/43) | 0 | 0 | 0 | — |
| DRAFT ล.๒ (Plan4BKK/25) | 0 | 1: ล.๒-๖๒ Soi 55 (Thong Lo) | + Sukhumvit Rd (ล.๒-๖๕), Asok Montri, Phetchaburi, Ekkamai, Ratchada | The draft adds roadside strips on Sukhumvit Rd and Thong Lo. Not law. |
| DRAFT road projects (Plan4BKK/5) | 0 | 3: ก๒๒ (12 m, new road + widening), ข๒๕ "Soi 49/11 - Soi 55" (16 m) | + ก๓๑, ข๒๓, ง๑๔, ง๑๖ (Soi 21, 30 m) | Draft renumbers projects. Not law. |

Labels: layer contents **read on the BMA server** (official data, but a map service is not the legal text). Which sois ข๓๘ / ข๔๑ follow is my overlay with the road register (inference). F16 in regulations.md already read "road ข ๔๑" in the plan annex as part of the ย.10-4 east boundary, which agrees.

What this means for the tool:
1. **Planned widening (ข๓๘ Soi 39, ข๔๑ Soi 49-55)**: plan ข้อ ๓๖ (regulations F8) says the planned line counts as the road line for building-control setbacks. A plot on Soi 39 or the Soi 49 link must measure setbacks (and, to be safe, the height plane) from the planned 16 m line, not the current edge. Where the register already shows ≥ 16 m (Soi 39: 18.4 m) the widening may already be met (not verified on the ground). Tool: if the fronting road is ข๓๘/ข๔๑, show "planned 16 m right-of-way (Plan 2556 road ข..)" and use max(current, 16 m) for width tests, and shift the road line inward by (16 − current)/2 when current < 16 (assumes symmetric widening; **not verified**).
2. **BD 7.1 บริเวณที่ 3 (2005 retail/wholesale ordinance)** covers the whole of ย.10-4. Its content could not be read (Gazette 403); see 3b. It matters for a retail building type, not for a condo or office (by its short name).
3. **BD 7.2 (2006 signboard ordinance)**: signboards only; ignore for massing.
4. **No height-control, aviation or conservation layer exists on the server** and nothing of that kind intersects. This is "none found on this server", not "none exist".

## Check 1. Second building type

Source for the plan: กฎกระทรวงให้ใช้บังคับผังเมืองรวมกรุงเทพมหานคร พ.ศ. ๒๕๕๖, Gazette เล่ม ๑๓๐ ตอนที่ ๔๑ ก, pages ๓๕-๓๗ (ข้อ ๑๗), text layer of the Gazette pages in ASA's copy https://download.asa.or.th/03media/04law/cpa/mr56-bma.pdf (re-read today, all 29 items of the ย.10 list). **Read in the legal text.** The 2026 BMA amending ordinance (regulations F15) touches only factories and state health uses, so these items stand.

Key definitions (ข้อ ๔, page ๑):
- "“พื้นที่ประกอบการ” หมายความว่า พื้นที่ที่ใช้ประกอบกิจการบนพื้นดิน เหนือพื้นดิน หรือใต้พื้นดิน และให้หมายความรวมถึงพื้นที่ที่มีการใช้ประโยชน์ต่อเนื่องของกิจการ..." = "operating area": area used for the business on, above or below ground, including areas in continuing use for it, inside or outside a building. **The office and commerce thresholds are in operating area, not GFA.** (Whether that includes the office's car park is not stated; see Check 2.)
- "“การประกอบพาณิชยกรรม” ... แต่ไม่หมายความรวมถึงโรงแรม สถานบริการ สำนักงาน ตลาด ..." = "commerce" excludes hotels, entertainment venues, offices, markets, fuel stations. So office, hotel and retail are three separate tests.

### What ข้อ ๑๗ says for each type (zone ย.10)

| Type | Plan item | Thai (short) | Rule |
|---|---|---|---|
| (a) Office | ข้อ ๑๗ (๑๐) | "สำนักงานที่มีพื้นที่ประกอบการเกิน ๑๐,๐๐๐ ตารางเมตร เว้นแต่ที่ตั้งอยู่ริมถนนสาธารณะที่มีขนาดเขตทางไม่น้อยกว่า ๑๒ เมตร หรือตั้งอยู่ภายในระยะ ๕๐๐ เมตร จากบริเวณโดยรอบสถานีรถไฟฟ้าขนส่งมวลชน" | Office ≤ 10,000 sq m operating area: allowed anywhere. > 10,000 sq m: prohibited unless on a public road with right-of-way ≥ 12 m (as defined in ข้อ ๓๖(๒): frontage ≥ 12 m, road ≥ 12 m continuing to another road, within 200 m) **or** within 500 m of a mass-transit station (measured from the platform edge, ข้อ ๓๗). No upper size cap. |
| (b) Hotel | ข้อ ๑๗ (๘) | "โรงแรมตามกฎหมายว่าด้วยโรงแรมที่มีจำนวนห้องพักเกิน ๘๐ ห้อง เว้นแต่ที่ตั้งอยู่ริมถนนสาธารณะที่มีขนาดเขตทางไม่น้อยกว่า ๑๒ เมตร หรือตั้งอยู่ภายในระยะ ๕๐๐ เมตร ..." | ≤ 80 rooms: allowed. > 80 rooms: road ≥ 12 m or ≤ 500 m from a station. |
| (c) Detached house | — | (absent from the list) | Not restricted. |
| (d) Commerce / retail | ข้อ ๑๗ (๙) | "การประกอบพาณิชยกรรมที่มีพื้นที่ประกอบการเกิน ๕,๐๐๐ ตารางเมตร เว้นแต่ (ก) ... เกิน ๕,๐๐๐ ... แต่ไม่เกิน ๑๐,๐๐๐ ตารางเมตร ... ไม่น้อยกว่า ๑๒ เมตร หรือ ... ๕๐๐ เมตร (ข) ... เกิน ๑๐,๐๐๐ ตารางเมตร ... ไม่น้อยกว่า ๑๖ เมตร หรือ ... ๕๐๐ เมตร" | ≤ 5,000 sq m: allowed by the plan. 5,000-10,000: road ≥ 12 m or ≤ 500 m. > 10,000: road ≥ 16 m or ≤ 500 m. Related items: markets > 1,000 sq m prohibited unless 1,000-2,500 sq m on ≥ 12 m / 500 m (๑๕); exhibition/convention halls need ≥ 16 m / 500 m (๑๓). **Plus** the 2005 BMA retail/wholesale ordinance area (BD 7.1 บริเวณที่ 3, Check 3) covers all of ย.10-4; its content was not read. |

**FAR and OSR do not differ by use in ย.10.** The closing paragraph of ข้อ ๑๗ applies to every use: "(๑) มีอัตราส่วนพื้นที่อาคารรวมต่อพื้นที่ดินไม่เกิน ๘ : ๑ ... (๒) มีอัตราส่วนของที่ว่างต่อพื้นที่อาคารรวมไม่น้อยกว่าร้อยละสี่" (FAR ≤ 8:1, OSR ≥ 4%). Unlike some พ. zones, there is no separate detached-house FAR in ย.10. **Read in the legal text.**

FAR bonus difference: a hotel is an "อาคารสาธารณะ" (public building) under MR 55 ข้อ ๑ (regulations F11), so it can use the public-open-space bonus (plan ข้อ ๕๓, ย.8-ย.10). An office or condo cannot. (Inference from two read definitions.)

### Building regulations: office vs condominium

| Rule | Condominium | Office | Source | Label |
|---|---|---|---|---|
| Open space, national | 30% of largest floor | **10% of largest floor** | MR 55 ข้อ ๓๓ (๒): "ห้องแถว ตึกแถว อาคารพาณิชย์ โรงงาน อาคารสาธารณะ และอาคารอื่นซึ่งไม่ได้ใช้เป็นที่อยู่อาศัย ต้องมีที่ว่างไม่น้อยกว่า 10 ใน 100 ส่วน ของพื้นที่ชั้นใดชั้นหนึ่งที่มากที่สุดของอาคาร" | read in a secondary source (ASA consolidated mr43-55-upd68.pdf); Check 5 has the independent copy |
| Open space, Bangkok | 30% of plot | **10% of plot** | BKK Ordinance 2544 ข้อ ๕๒ (๒): "...และอาคารอื่น ซึ่งไม่ได้ใช้เป็นที่อยู่อาศัย ต้องมีที่ว่างไม่น้อยกว่า 10 ใน 100 ส่วนของพื้นที่ที่ดิน แต่ถ้าอาคารนั้นใช้เป็นที่อยู่อาศัยด้วยต้องมีที่ว่างตาม (1)" | read in a secondary source (ASA bb44-03.pdf) |
| Open space, high-rise / extra-large | 30% of site | **10% of site** | MR 33 ข้อ ๖ (2): "...ไม่น้อยกว่าร้อยละ 10 ของพื้นที่ดินที่ใช้เป็นที่ตั้งอาคาร แต่ถ้าอาคารนั้นใช้เป็นที่อยู่อาศัยรวมอยู่ด้วยต้องมีที่ว่างตาม (1)" | read in a secondary source (ASA mr35-33-upd69.pdf) |
| Plan OSR | 4% of GFA | 4% of GFA | Plan ข้อ ๑๗ (๒) | read in the legal text |
| Parking | 1 per unit (units ≥ 60 sq m); large building: greater of that and 1 per 120 sq m | **1 per 60 sq m** of building area ("สำนักงาน ให้มีที่จอดรถ 1 คันต่อพื้นที่อาคาร 60 ตารางเมตร"); applies when office rooms total ≥ 300 sq m (ข้อ ๘๓ (๖)), area counted excluding toilets, lifts, vaults, unoccupied archive rooms. Large building: greater of that and 1/120 | BKK Ordinance ข้อ ๘๓ (๖), ๘๔ (๖), ๘๔ (๑๖), ๘๕ | read in a secondary source |
| Hotel parking (for reference) | — | ≤ 100 rooms: 10 spaces for the first 30 rooms + 1 per 5 rooms; above 100: + 1 per 10 rooms | BKK Ordinance ข้อ ๘๔ (๒) | read in a secondary source |
| Road setback, height plane, side openings, 6 m HR setback, fire lane, frontage, FAR 10 | same | same (rules are by height/size, not use) | MR 55 ข้อ ๔๑, ๔๔, ๕๐; BKK ข้อ ๔๙, ๕๐, ๕๔, ๕๕; MR 33 ข้อ ๒-๕ | as in regulations.md |
| Basement use | (corrected in Check 5: MR 33 ข้อ ๗ is about separate ventilation and waste-water systems for below-ground floors, not a dwelling ban; regulations.md F13 was wrong) **[WRONG, found 8 Dec: clause 7 has a second paragraph that does ban dwellings below ground, "พื้นของอาคารที่ต่ำกว่าระดับพื้นดินตามวรรคหนึ่ง ห้ามใช้เป็นที่อยู่อาศัย". This check read only the first paragraph. See research/non-claude-check.md.]** | same | MR 33 ข้อ ๗ | read in two sources |
| National parking MR 7 (2517) / MR 41 (2537) | — | may set other numbers | — | **not verified** |

**What changes on screen when switching condo → office (worked on the regulations.md trapezoid, A = 1,598.4 sq m, FAR 8):**
- Open space at full FAR: condo max(4% × 12,787, 30% × A) = 511.5 sq m; office max(511.5, 10% × A = 159.8) = **511.5 sq m. No change**, because OSR 4% already binds above FAR 7.5. The difference shows only when the realised FAR is below 7.5 (e.g. a height-plane-limited scheme at FAR 6: condo 479.5 vs office 383.6 sq m, so the office can cover ~96 sq m more ground). Arithmetic, not verified against a real permit.
- Parking: condo with 160 units ≥ 60 sq m → 160 spaces; office 12,787 / 60 = **214 spaces** (if all GFA counted; the ordinance counts office floor area net of toilets/lifts, so fewer). About 33% more parking, i.e. 1-2 more basement levels at roughly 30-35 sq m per space including aisles (rule of thumb, not verified).
- Use gate: office GFA > 10,000 sq m needs road ≥ 12 m **or** station ≤ 500 m. At the test point 100.5745, 13.7320, BTS Phrom Phong (BMA station point 13.73044, 100.56973) is ~545 m away (computed from the station point; the legal distance is from the platform edge, so the true figure is somewhat less and must be measured). **This is a live pass/fail that flips with road width and plot position**, which the condo never shows in ย.10.

### Recommendation

**Office (สำนักงาน).** Its rules are read in the plan text and the Bangkok ordinance, they are numeric and few, and they change visibly: a size/road/station gate that flips with the road-width input and the 500 m ring (data already baked), a 10% vs 30% open-space floor (visible on lower-FAR schemes), and roughly a third more parking. Hotel is second choice: the 80-room gate is clean, but room count needs a unit-mix assumption, hotels are "public buildings" (opens the ข้อ ๕๓ bonus and other public-building rules), and the Hotel Act's MR 2551 was not read. Retail is the worst choice: the 2005 retail ordinance covering ย.10-4 is unread. Detached house shows almost nothing new (no use gate, no MR 33).

## Check 2. Does parking count toward floor area for FAR?

**Answer: no source read today says parking (or basements) is excluded; the only text that excludes parking from FAR excludes the bonus public parking alone, which implies ordinary parking counts. Not settled by any explicit rule.**

What was read:
1. **Plan's own definition** (ข้อ ๔, Gazette page ๒, read in the legal text, https://download.asa.or.th/03media/04law/cpa/mr56-bma.pdf): "“อัตราส่วนพื้นที่อาคารรวมต่อพื้นที่ดิน” หมายความว่า อัตราส่วนพื้นที่อาคารรวมทุกชั้นของอาคารทุกหลังต่อพื้นที่ดินที่ใช้เป็นที่ตั้งอาคาร" = ratio of the total floor area of **every storey of every building** to the site area. The plan does **not** define "พื้นที่อาคาร" or list any exclusion (checked all 12 definitions in ข้อ ๔).
2. **The plan's one parking exclusion** (ข้อ ๕๔ ¶2, read in the legal text): "พื้นที่จอดรถยนต์ที่เพิ่มขึ้นให้ได้รับการยกเว้นไม่ต้องนำมาพิจารณาอัตราส่วนพื้นที่อาคารรวมต่อพื้นที่ดินและอัตราส่วนของที่ว่างต่อพื้นที่อาคารรวม" = "the additional (public) parking area is exempted from FAR and OSR". An express exemption for bonus parking only implies that ordinary parking is counted (inference; a reading, not a stated rule).
3. **Building Control Act floor-area definition**, MR 33 ข้อ ๑ as amended by MR 50 (read in a secondary source, ASA consolidated https://download.asa.or.th/03media/04law/cba/mr/mr35-33-upd69.pdf): "“พื้นที่อาคาร” หมายความว่า พื้นที่ของพื้นของอาคารแต่ละชั้นที่บุคคลเข้าอยู่หรือเข้าใช้สอยได้ภายในขอบเขตด้านนอกของคาน ... หรือภายในขอบเขตด้านนอกของผนังของอาคาร และหมายความรวมถึงเฉลียงหรือระเบียงด้วย แต่ไม่รวมพื้นดาดฟ้าและบันไดนอกหลังคา" = floor area of each storey that people can enter or use, to the outer edge of beams or walls, **including verandas and balconies, excluding the roof deck and stairs above the roof**. MR 33's FAR-10 cap (ข้อ ๕) uses "พื้นที่อาคารรวมกันทุกชั้นของอาคารทุกหลัง". A parking floor is a floor people enter, so on this definition it counts; basements are floors (the 6 m setback of ข้อ ๔ even names below-ground parts). "ดาดฟ้า" is defined as "พื้นส่วนบนสุดของอาคารที่ไม่มีหลังคาปกคลุมและบุคคลสามารถขึ้นไปใช้สอยได้" (topmost floor with no roof that people can use).
4. **Searches for BMA City Planning (สำนักการวางผังและพัฒนาเมือง) guidance/FAQ and practitioner sources**: three Thai and one English search (terms: FAR พื้นที่อาคารรวม ที่จอดรถ ชั้นใต้ดิน นับ/ไม่นับ; Bangkok FAR car parking basement). Found only FAR-bonus research (Chula theses, Thammasat PMR journal), RESAM/JLL parking-reform news (JLL: "reallocate gross floor area from parking infrastructure to revenue-generating spaces", which treats parking as GFA, read on page https://www.jll.com/en-au/insights/bangkoks-parking-reform-faces-market-reality ). **No BMA FAQ, ASA note, or law-firm page stating the counting rule was found.** asa.or.th law catalogue (https://asa.or.th/laws-and-regulations/cpa/) lists no interpretive notice on FAR.

| Element | Status | Basis |
|---|---|---|
| Enclosed parking floors above ground | **Counted** (strong reading, not an explicit rule) | Plan "every storey"; MR 33 "พื้นที่อาคาร" = usable floors; ข้อ ๕๔ exempts only bonus parking |
| Basement floors (parking, plant) | **Counted** (same reading) | same; nothing in the plan exempts below-ground storeys. Not verified in practice |
| Mechanical / plant floors | **Counted** (same reading); not verified | same |
| Balconies / verandas | **Counted** | MR 33 definition expressly includes "เฉลียงหรือระเบียง" (secondary source) |
| Roof deck (open, usable) | **Not counted** | MR 33 definition expressly excludes "พื้นดาดฟ้าและบันไดนอกหลังคา" (secondary source) |
| Open-air surface parking at grade | Not floor area; can count as open space | MR 33/MR 55 "ที่ว่าง" includes "ที่จอดรถ ที่อยู่ภายนอกอาคาร" |
| Bonus public parking (ข้อ ๕๔, public buildings near 8 named stations) | **Not counted** | Plan ข้อ ๕๔ ¶2 (legal text) |
| Whether the plan's undefined "พื้นที่อาคาร" must follow the MR 33 definition | **Not settled** | No cross-reference in the plan; BMA permit practice not found |

Tool: count every enclosed storey including parking, basements and balconies toward FAR; exclude the open roof deck; show a one-line note "parking floors counted in FAR (plan ข้อ ๔; no exemption except ข้อ ๕๔ bonus parking)". Because parking counts, the parking ratio from Check 1 directly eats FAR: in the condo example ~160 spaces × ~30 sq m ≈ 4,800 sq m of the 12,787 sq m if parking is above ground (rule-of-thumb area per space, not verified), so the tool should report sellable vs parking floor area, or default parking to basements and still count them.

## Check 7 (added at the coordinator's request)

### 7a. Bangkok Building Control Ordinance 2544, ข้อ ๕๒ and ๕๓ in full

Source: ASA typeset copy https://download.asa.or.th/03media/04law/cba/bb/bb44-03.pdf , pages 15-16, text layer extracted today (the extraction drops some Thai vowel marks; restored below without changing words). **Read in a secondary source** (ASA compilation; Gazette original not fetched, see Check 5).

ข้อ 52 อาคารแต่ละหลังหรือหน่วยต้องมีที่ว่างตามที่กำหนด ดังต่อไปนี้
(1) อาคารอยู่อาศัย ต้องมีที่ว่างไม่น้อยกว่า 30 ใน 100 ส่วนของพื้นที่ที่ดิน
(2) ห้องแถว ตึกแถว อาคารพาณิชย์ โรงงาน อาคารสาธารณะและอาคารอื่น ซึ่งไม่ได้ใช้เป็นที่อยู่อาศัย ต้องมีที่ว่างไม่น้อยกว่า 10 ใน 100 ส่วนของพื้นที่ที่ดิน แต่ถ้าอาคารนั้นใช้เป็นที่อยู่อาศัยด้วยต้องมีที่ว่างตาม (1)
(3) ห้องแถวหรือตึกแถว สูงไม่เกิน 3 ชั้นและไม่อยู่ริมทางสาธารณะ ต้องมีที่ว่างด้านหน้าอาคารกว้างไม่น้อยกว่า 6 เมตร ถ้าสูงเกิน 3 ชั้น ต้องมีที่ว่างกว้างไม่น้อยกว่า 12 เมตร / ที่ว่างนี้อาจใช้ร่วมกับที่ว่างของห้องแถวหรือตึกแถวอื่นได้
(4) ห้องแถวหรือตึกแถว ต้องมีที่ว่างด้านหลังอาคารกว้างไม่น้อยกว่า 3 เมตร เพื่อใช้ติดต่อถึงกันโดยไม่ให้มีส่วนใดของอาคารยื่นล้ำเข้าไปในพื้นที่ดังกล่าว ในกรณีที่อาคารหันหลังเข้าหากัน จะต้องมีที่ว่างด้านหลังอาคารกว้างไม่น้อยกว่า 6 เมตร
(5) ห้องแถวหรือตึกแถวที่มีด้านข้างใกล้เขตที่ดินของผู้อื่น ต้องมีที่ว่างระหว่างด้านข้างของห้องแถวหรือตึกแถวกับเขตที่ดินของผู้อื่น กว้างไม่น้อยกว่า 2 เมตร เว้นแต่ห้องแถวหรือตึกแถวที่ก่อสร้างขึ้นทดแทนอาคารเดิม โดยมีพื้นที่ไม่มากกว่าพื้นที่ของอาคารเดิมและมีความสูงไม่เกิน 15 เมตร
(6) อาคารพาณิชย์ โรงงานอุตสาหกรรม คลังสินค้า อาคารสาธารณะ อาคารสูงเกิน 2 ชั้นหรือสูงเกิน 8 เมตร ยกเว้นอาคารอยู่อาศัยสูงไม่เกิน 3 ชั้น ที่ไม่อยู่ริมทางสาธารณะ ให้มีที่ว่างด้านหน้ากว้างไม่น้อยกว่า 6 เมตร / อาคารตามวรรคหนึ่งถ้าสูงเกิน 3 ชั้น ให้มีที่ว่างกว้างไม่น้อยกว่า 12 เมตร / ที่ว่างตามวรรคหนึ่งและวรรคสอง ต้องมีพื้นที่ต่อเนื่องกันยาวไม่น้อยกว่า 1 ใน 6 ของความยาวเส้นรอบรูปภายนอกอาคารโดยอาจรวมที่ว่างด้านข้างที่ต่อเชื่อมกับที่ว่างด้านหน้าอาคารด้วยก็ได้ และที่ว่างนี้ต้องต่อเชื่อมกับถนนภายในกว้างไม่น้อยกว่า 6 เมตรออกสู่ทางสาธารณะได้ ถ้าหากเป็นถนนลอดใต้อาคาร ความสูงสุทธิของช่องลอดต้องไม่น้อยกว่า 5 เมตร / ที่ว่างนี้อาจใช้ร่วมกับที่ว่างของอาคารอื่นได้
(7) อาคารพาณิชย์ โรงงานอุตสาหกรรม และอาคารสาธารณะ จะต้องมีที่ว่างโดยปราศจากสิ่งปกคลุมเป็นทางเดินหลังอาคารได้ถึงกัน กว้างไม่น้อยกว่า 2 เมตร โดยให้แสดงเขตดังกล่าวให้ปรากฏด้วย / ที่ว่างตามวรรคหนึ่ง จะก่อสร้างอาคาร รั้ว กำแพง หรือสิ่งก่อสร้างอื่นใดหรือจัดให้เป็นบ่อน้ำ สระว่ายน้ำ ที่พักมูลฝอยหรือที่พักรวมมูลฝอยหรือสิ่งของอื่นใดที่จะขัดขวางทางเดินร่วมไม่ได้

ข้อ 53 อาคารอยู่ริมทางสาธารณะที่ไม่ต้องมีที่ว่างตามข้อ 52(3) และ 52(6) ต้องมีลักษณะ ดังนี้
แนวอาคารด้านที่ประชิดติดริมทางสาธารณะ ต้องมีความยาวมากกว่า 1 ใน 8 ส่วนของความยาวเส้นรอบรูปภายนอกของอาคาร ทั้งนี้ แนวอาคารด้านที่ประชิดติดทางสาธารณะต้องห่างทางสาธารณะไม่เกิน 20 เมตร
กรณี ห้องแถว ตึกแถว ด้านหน้าอาคารทุกคูหาต้องประชิดติดริมทางสาธารณะ และมีแนวอาคารห่างจากทางสาธารณะไม่เกิน 20 เมตร

English (mine):
- 52(3): row/shophouses ≤ 3 storeys **not on a public way**: front open space ≥ 6 m (≥ 12 m if > 3 storeys).
- 52(6): commercial buildings, factories, warehouses, public buildings, and any building > 2 storeys or > 8 m (except residential ≤ 3 storeys) **that is not on a public way**: front open space ≥ 6 m, ≥ 12 m if > 3 storeys, continuous for ≥ 1/6 of the building's outer perimeter (side space joined to the front may count), connected by an internal road ≥ 6 m wide to the public way (≥ 5 m clear height if it passes under the building); may be shared with other buildings.
- 52(7): commercial, industrial and public buildings: an uncovered rear walkway ≥ 2 m linking through; nothing may obstruct it. (Applies to an office: "อาคารพาณิชย์" is a commercial building; whether an office building is "อาคารพาณิชย์" under this ordinance's definitions was not checked → **not verified**.)
- 53: "A building on a public way that is not required to have open space under 52(3) and 52(6)" must have its road-facing building line longer than 1/8 of the outer perimeter, ≤ 20 m from the public way; row/shophouses: every unit fronts the way, ≤ 20 m back.

**Which buildings ข้อ ๕๓ binds.** 52(3) and 52(6) apply only to buildings "ไม่อยู่ริมทางสาธารณะ" (not on a public way). A building that is on a public way is therefore never required to have 52(3)/(6) space, so ข้อ ๕๓ binds **every building on a public way**, of any type. The text contains no exception for high-rise (อาคารสูง) or extra-large (อาคารขนาดใหญ่พิเศษ) buildings, and none of MR 33 ข้อ ๒-๖ (read for Check 5) mentions the facade line. So **a high-rise or extra-large condominium on a public road is bound by ข้อ ๕๓**: road-facing line > 1/8 of perimeter, ≤ 20 m from the road. (My reading of the text; I found no ruling or commentary on it. Ambiguities not settled: (i) "แนวอาคารด้านที่ประชิดติดริมทางสาธารณะ" for a tower set back 6 m is read as "the face toward the road"; (ii) whether a podium face satisfies it for the tower above; (iii) for a back-lot plot reached by a private access road, 52(6) applies instead.) A plot on a public road also escapes 52(6)'s 12 m front space, which is why the frontage test matters.
Tool: for any plot on a public road, check (road-facing building length) > perimeter / 8 and (distance from road line to that face) ≤ 20 m, for every design; for a plot not on a public road, apply 52(6) instead (12 m front space, ≥ 1/6 perimeter, 6 m access road).

### 7b. Fire lane vs open space, planted share and the 6 m setback

MR 33 ข้อ ๓ in full, as amended (ASA consolidated copy https://download.asa.or.th/03media/04law/cba/mr/mr35-33-upd69.pdf page 3; footnote 6 marks it as amended text; **read in a secondary source**):
"อาคารสูงหรืออาคารขนาดใหญ่พิเศษต้องจัดให้มีถนนที่มีผิวการจราจรกว้างไม่น้อยกว่า 6.00 เมตร ที่ปราศจากสิ่งปกคลุมโดยรอบอาคาร เพื่อให้รถดับเพลิงสามารถเข้าออกได้โดยสะดวก / ถนนตามวรรคหนึ่งจะอยู่ในระยะห้ามก่อสร้างอาคารบางชนิดหรือบางประเภทริมถนนหรือทางหลวงตามข้อบัญญัติท้องถิ่นหรือตามกฎหมายที่เกี่ยวข้องก็ได้ / ในกรณีที่มีข้อบัญญัติท้องถิ่นหรือกฎหมายที่เกี่ยวข้องกำหนดแนวสร้างหรือขยายถนนใช้บังคับ ให้เริ่มนับความกว้างของถนนตามวรรคหนึ่งตั้งแต่แนวนั้น"
= a ≥ 6.00 m wide, uncovered traffic surface around the building for fire trucks; ¶2 it **may lie within a no-build strip along a road or highway** set by local ordinance or other law; ¶3 where a building line or road-widening line applies, its width is measured **from that line** (so on ข๓๘ / ข๔๑ plots the fire lane starts at the planned 16 m line, Check 3).
MR 33 ข้อ ๒ ¶3 (same source): the ≥ 12 m frontage strip "ต้องมีความกว้างไม่น้อยกว่า 12.00 เมตร ยาวต่อเนื่องกันโดยตลอดจนถึงบริเวณที่ตั้งของอาคาร และที่ดินนั้นต้องว่างเพื่อสามารถใช้เป็นทางเข้าออกของรถดับเพลิงได้โดยสะดวกด้วย" = must be ≥ 12 m wide all the way to the building and kept clear for fire-truck access.

| Question | Answer | Basis | Status |
|---|---|---|---|
| Does the fire lane count as open space (ที่ว่าง)? | **Yes**, if nothing covers it | MR 33 ข้อ ๑ "ที่ว่าง" = "พื้นที่อันปราศจากหลังคาหรือสิ่งก่อสร้างปกคลุม ซึ่งพื้นที่ดังกล่าวอาจจะจัดให้เป็น ... หรือที่จอดรถ ที่อยู่ภายนอกอาคารก็ได้" (uncovered area; may even be outdoor parking); ข้อ ๓ itself requires the lane to be "ปราศจากสิ่งปกคลุม". Same wording in MR 55 ข้อ ๑. | Settled by the definitions' text (secondary-source copy). Any canopy, drop-off roof or podium overhang over the lane removes it from open space and breaks ข้อ ๓. |
| Does it count toward the plan's 50% permeable planted share? | **Not settled; assume no.** The plan requires "พื้นที่น้ำซึมผ่านได้เพื่อปลูกต้นไม้" (permeable area **for planting trees**). Asphalt/concrete clearly fails. Grass-block (บล็อกหญ้า) is permeable but whether it is "for planting trees" was not found in any BMA guidance, ruling, or EIA guideline. | Plan ข้อ ๑๗ (๒) (legal text). Searches: two Thai searches on ถนนดับเพลิง/บล็อกหญ้า/พื้นที่น้ำซึมผ่านได้ and ONEP EIA green-area criteria; found only news and theses, no rule. | **Not verified.** |
| May the fire lane lie inside the 6 m setback of ข้อ ๔? | **Yes on the plain text**: ข้อ ๔ only keeps the building's outermost edge ≥ 6 m from boundaries/roads; ข้อ ๓ requires the lane "around the building" and ¶2 expressly lets it sit in a roadside no-build strip. Nothing in ข้อ ๒-๖ forbids overlap. | MR 33 ข้อ ๓, ๔ text | Plain reading; no ruling found. The 6 m ring exactly fits a 6 m lane only if nothing (columns, planters, ramps, basement vents, the ข้อ ๔ 6 m below-ground rule aside) intrudes. |
| Practice | BMA's 2026 inspection of high-rise/extra-large buildings for the 6 m fire road reported projects having to remove green areas or common features to fix it | Search snippet only (bangkokbiznews.com 1246218 returned 403; thairath 2855321 page held only a headline) | **Not verified** |
| EIA green area for condos | Condos ≥ 80 units or ≥ 4,000 sq m need an EIA, which has its own green-area criterion | search snippet (Thai journal, Sarasatr) | **Not verified**; criterion and grass-block treatment not read |

Tool: draw the 6 m fire lane inside the 6 m setback ring on all sides (and from the planned road line where ข๓๘/ข๔๑ applies); count it as open space; **do not** count it toward the 50% permeable planted share (show "fire lane counted as open space, not as planted area; grass-block treatment unconfirmed"). Consequence: in the regulations.md example the 6 m ring is ~822 sq m of open ground, but most of it is fire lane, so the ≥ 255.7 sq m planted share must come from the corners and any ground beyond the ring; the checklist should test it explicitly.

## Check 4. Licence of the city data

| Where | What is stated | How checked |
|---|---|---|
| cpudgiapp.bangkok.go.th REST services (BMAGI_Planing, CPUD_Basemap_2568, ROAD_BMA, EXTERNAL/Basemap_2564_Public), `?f=json` and `/info/iteminfo?f=json` | **No licence, terms or use constraint in any field** (`licenseInfo`, `accessInformation` absent). Only: `copyrightText` "สำนักการวางผังและพัฒนาเมือง" (EXTERNAL/Basemap_2564_Public; earlier the planning layer gave "สำนักผังเมืองกรุงเทพมหานคร"), and a description: "ชุดข้อมูลสำหรับบูรณาการภารกิจของสำนักการวางผังและพัฒนาเมือง ตามแนวทางธรรมาภิบาลข้อมูลภาครัฐของกรุงเทพมหานคร ..." = "dataset for integrating the City Planning and Urban Development Department's work, under the BMA's government data governance guideline (KPI 5.2, One Platform)". ROAD_BMA description is just "road". | read on the server today |
| https://cpudgiapp.bangkok.go.th/ (portal root) | 213-byte page, no terms | read |
| data.bangkok.go.th | **Did not respond** (HTTPS and HTTP, timeout, two tries). Nothing read. | — |
| data.go.th (national portal) | **HTTP 403** to dataset pages, the CKAN API and the "Conditions for Use" PDF (two tries each, browser UA). Search snippets only: road dataset "9.2.1 ข้อมูลถนน" exists at https://data.go.th/en/dataset/9-2-1 (publisher and licence not seen); "BDCTL_POLYGON" (the building-control ordinance areas, same as the BMA layer 2 in Check 3) at dev.data.go.th shows "License not specified"; other BMA datasets there carry "Open Data Common" or "Creative Commons Attributions"; the portal's Conditions for Use refer to a "DGA Open Government License". | search snippet, **not verified** |
| gdcatalog.go.th (DGA catalogue, CKAN API works) | Licence vocabulary offered: notspecified, ODC-PDDL, ODbL, ODC-By, CC0, CC-BY, CC-BY-SA, GFDL, other-open, other-pd, other-at, UK-OGL, CC-NC, other-nc, other-closed. Searches "อาคาร กรุงเทพมหานคร", "ถนน กรุงเทพมหานคร", "ผังเมืองรวมกรุงเทพมหานคร", "BDCTL", "สำนักการวางผังและพัฒนาเมือง": **no BMA building footprint, road register or zoning dataset** (results are NHA, NSO, OTP national statistics). | read via API today |

**Answer:** no licence is stated anywhere I could read for the BMA 1:1000 buildings, road register or plan zones. No copy of the building footprints or road register with a stated licence was found on data.go.th or gdcatalog (data.bangkok.go.th and data.go.th could not be read from here, so "not found" is weak for those two). The planning-department layer on data.go.th that is visible in snippets says "License not specified".
Tool: treat the BMA data as **unlicensed public government data**: ship only derived geometry + height + road width needed for the demo (no address/owner fields), keep a rebuild script instead of committing a bulk copy where possible, credit "Bangkok Metropolitan Administration, City Planning and Urban Development Department (cpudgiapp.bangkok.go.th)", and state in the one-pager that no reuse licence was published. OSM remains the licensed fallback (ODbL).

### 3b. Ministerial regulations / BMA ordinances restricting height or type in Watthana, Khlong Toei Nuea, Khlong Tan Nuea

**None found** that restricts height or building type specifically in these three sub-districts, other than the two BMA area ordinances the map server returns (BD 7.1 retail/wholesale 2005, BD 7.2 signboards 2006). This is "none found", not "none exist".

Places looked:
1. BMA map server layer "ข้อบัญญัติควบคุมการก่อสร้างอาคาร และใช้ประโยชน์อาคาร" (Planing/2, Thematic/21): only BD 7.1 and 7.2 intersect ย.10-4 (3a).
2. BMA repeal ordinance 2566, Gazette เล่ม ๑๔๐ ตอนพิเศษ ๖๘ ง, 22 Mar 2023, text read via ASA https://download.asa.or.th/03media/04law/cba/bb/bb66.pdf (**read in the legal text**, Gazette page images): repeals 11 old area ordinances (Taling Chan, Phasi Charoen, Min Buri/Nong Chok/Lat Krabang, Thailand Cultural Centre in Huai Khwang, Bang Khun Thian/Thung Khru, and 2502/2505/2525 city-wide ones). **None is in Watthana or Khlong Toei, and the 2005 retail ordinance (BD 7.1) is not repealed by it**, so BD 7.1 is presumably still in force (the GIS layer also still shows it; UPDATE_YEAR 2564).
3. ASA's catalogue of Bangkok ordinances (https://asa.or.th/laws-and-regulations/cba/ , /cpa/): lists BMA ordinances 2544 (building control), 2566 (repeal), 2569 (sign lighting) and the plan 2556/2569; no area height ordinance for Sukhumvit.
4. Web searches (Thai): "กฎกระทรวง กำหนดบริเวณห้ามก่อสร้าง ดัดแปลง อาคาร ความสูง กรุงเทพมหานคร เขตวัฒนา คลองเตยเหนือ คลองตันเหนือ" → only regulations for other areas: the new Parliament area, Bang Sue/Dusit (MR 2560, Gazette เล่ม ๑๓๔ ตอนที่ ๒๕ ก, read via https://reic.or.th/Upload/25_353_1540363439_85809.PDF), Narathiwat Ratchanakharin Rd, inner Rattanakosin, Wat Arun view (OCS comment documents, snippets).
5. Aviation: "เขตปลอดภัยในการเดินอากาศ" are declared under Air Navigation Act s.58 (CAAT lists at caat.or.th, snippet); the one Bangkok navaid zone seen in snippets is a 0.5 km circle at Thung Maha Mek, Yan Nawa (not near ย.10-4). Suvarnabhumi / Don Mueang obstacle-surface regulations and their reach were **not found / not verified**; no aviation layer exists on the BMA server.
6. Gazette search (ratchakitcha.soc.go.th): HTTP 403 to automated fetches (twice), so the BD 7.1 and 7.2 texts and any Gazette-only regulation could not be read.

**BD 7.1 content (2005 retail/wholesale ordinance, บริเวณที่ 3):** not read. A search snippet from an Office of the Council of State document describes a BMA rule banning retail/wholesale commercial buildings with ≥ 200 sq m (one or several buildings on one site) (comment.ocs.go.th, snippet, **not verified**, and not confirmed to be this ordinance or this area). Tool: if the user picks retail/commerce, show "subject to BMA ordinance 2548 on retail/wholesale buildings, area 3 (not modelled)"; do not offer retail as a modelled type.

### 3c. Addendum: BD 7.1 (2005 retail/wholesale ordinance) read on a second source

Longdo Law (mirror of the Council of State / Krisdika text): https://law.longdo.com/law/179/sub14231 — "ข้อบัญญัติกรุงเทพมหานคร เรื่อง กำหนดบริเวณห้ามก่อสร้าง ดัดแปลง หรือเปลี่ยนการใช้อาคารบางชนิดหรือบางประเภท ในพื้นที่บางส่วนในท้องที่กรุงเทพมหานคร พ.ศ. ๒๕๔๘". **Read in a secondary source** (consolidated web text; the area maps are not on the page, so which area each sub-district falls in comes only from the BMA GIS layer).
- ข้อ ๓: "“อาคารพาณิชยกรรมประเภทค้าปลีกค้าส่ง” หมายความว่า อาคารที่ใช้ประโยชน์เพื่อการพาณิชยกรรม ... ที่มีพื้นที่ใช้สอยอาคารรวมกันเพื่อประกอบกิจการขายปลีกขายส่งสินค้าอุปโภคและบริโภคหลากหลายประเภทที่ใช้ในชีวิตประจำวัน ตั้งแต่ ๓๐๐ ตารางเมตรขึ้นไป แต่ไม่หมายความรวมถึงตลาด..." = a retail/wholesale building selling a wide range of everyday consumer goods with ≥ 300 sq m usable area (i.e. supermarkets/hypermarkets/convenience-type chains), not markets.
- ข้อ ๔ (ค), **บริเวณที่ ๓** (covers ย.10-4 per the GIS): "ห้ามบุคคลใดก่อสร้างอาคารพาณิชยกรรมประเภทค้าปลีกค้าส่ง เว้นแต่ ... ตั้งแต่ ๓๐๐ ตารางเมตร แต่ไม่เกิน ๑,๐๐๐ ตารางเมตร" and then only if: plot on a public road ≥ **30 m** wide joining an equal or wider road; vehicle entrance ≥ 200 m from any junction of roads ≥ 12 m; front open space ≥ **50 m**; side and rear ≥ 6 m; open space ≥ 30% of the plot with ≥ 50% of it garden/planting; ≥ 500 m from religious sites, ancient monuments, schools or hospitals; EIA if required; traffic plan if ≥ 100 parking spaces.
- Effect: a everyday-goods store of 300 sq m or more is in practice impossible on a Sukhumvit soi plot (no 30 m road, no 50 m front space). Shops below 300 sq m and non-everyday retail (fashion, restaurants, services) fall outside the definition. Repeal: the 2566 repeal ordinance (3b) does not list it.
- Tool: for a condo or office podium, cap any supermarket-type tenancy below 300 sq m or flag it; do not model retail as a building type.

## Check 5. Second, independent source for the building-law numbers

Second source: **Longdo Law** (law.longdo.com), which republishes the Office of the Council of State (Krisdika) consolidated texts. Pages read today:
- MR 33 "(ฉบับ Update ล่าสุด)": https://law.longdo.com/law/179/sub14058 ; MR 50 as enacted: https://law.longdo.com/law/179/sub13863
- MR 55 "(ฉบับ Update ล่าสุด)": https://law.longdo.com/law/179/sub14056
- BKK Building Control Ordinance 2544: https://law.longdo.com/law/179/sub14224
Label: **read in a secondary source** (an independent republisher of the official text, in Thai numerals, independent of ASA's typesetting). Not tried: dpt.go.th and krisdika.go.th directly (time); ratchakitcha.soc.go.th returns 403 (four tries across this and the earlier session).

| Clause | ASA (first source) | Longdo / Krisdika (second source) | Match |
|---|---|---|---|
| MR 33 ข้อ ๑ high-rise | ≥ 23.00 m, ground to roof-deck floor | "ความสูงตั้งแต่ ๒๓.๐๐ เมตรขึ้นไป การวัดความสูงของอาคารให้วัดจากระดับพื้นดินที่ก่อสร้างถึงพื้นดาดฟ้า" | yes |
| MR 33 ข้อ ๑ extra-large | ≥ 10,000 sq m total or any one floor | "...พื้นที่รวมกันทุกชั้นหรือชั้นหนึ่งชั้นใด ... ตั้งแต่ ๑๐,๐๐๐ ตารางเมตรขึ้นไป" | yes |
| MR 33 ข้อ ๒ | 12.00 m frontage; road ≥ 10.00 m (GFA ≤ 30,000) / ≥ 18.00 m (> 30,000), continuing to another such road; 12 m strip clear to the building | "...ไม่เกิน ๓๐,๐๐๐ ตารางเมตร ต้องมีด้านหนึ่งด้านใดของที่ดินนั้นยาวไม่น้อยกว่า ๑๒.๐๐ เมตร ติดถนนสาธารณะที่มีเขตทางกว้างไม่น้อยกว่า ๑๐.๐๐ เมตร" ... "๑๘.๐๐ เมตร"; "ต้องมีความกว้างไม่น้อยกว่า ๑๒.๐๐ เมตร ยาวต่อเนื่องกันโดยตลอดจนถึงบริเวณที่ตั้งของอาคาร" | yes |
| MR 33 ข้อ ๓ | 6.00 m uncovered road around building; may sit in a roadside no-build strip; measured from a planned road line | "ผิวถนนที่มีผิวการจราจรกว้างไม่น้อยกว่า ๖.๐๐ เมตร ที่ปราศจากสิ่งปกคลุมโดยรอบอาคาร" + same two paragraphs | yes |
| MR 33 ข้อ ๔ | 6.00 m from neighbours' land and public roads, above or below ground, not foundations | "...ไม่ว่าจะอยู่ในระดับเหนือพื้นดินหรือต่ำกว่าร... ๖.๐๐ เมตร ทั้งนี้ ไม่รวมถึงส่วนที่เป็นรากฐานของอาคาร" | yes |
| MR 33 ข้อ ๕ | FAR ≤ 10:1 (all buildings on the site) | "๑๐ ต่อ ๑" (both paragraphs) | yes |
| MR 33 ข้อ ๖ | residential 30% of site; non-residential 10%; mixed with dwelling → 30% | "(๑) อาคารที่อยู่อาศัยต้องมีที่ว่างไม่น้อยกว่าร้อยละ ๓๐ ของพื้นที่ดินที่ใช้เป็นที่ตั้งอาคาร (๒) ... ร้อยละ ๑๐" | yes |
| **MR 33 ข้อ ๗** | regulations.md F13 said "floors below ground may not be used for dwelling" | Both sources: "อาคารสูงหรืออาคารขนาดใหญ่พิเศษที่มีพื้นของอาคารที่ต่ำกว่าระดับพื้นดินต้องมีระบบระบายอากาศ กับระบบบำบัดน้ำเสีย และการระบายน้ำทิ้ง..." = below-ground floors need their own ventilation and waste-water systems | **F13's ข้อ ๗ statement is wrong**; it is not in either text. **[WRONG, found 8 Dec: clause 7 has a second paragraph that does ban dwellings below ground, "พื้นของอาคารที่ต่ำกว่าระดับพื้นดินตามวรรคหนึ่ง ห้ามใช้เป็นที่อยู่อาศัย". This check read only the first paragraph. See research/non-claude-check.md.]** Remove "no dwelling below ground" from the tool (or source it elsewhere). |
| MR 55 ข้อ ๓๓ | (1) residential 30% of largest floor; (2) non-residential 10% | "(๑) ... ๓๐ ใน ๑๐๐ ส่วนของพื้นที่ชั้นใดชั้นหนึ่งที่มากที่สุดของอาคาร (๒) ... ๑๐ ใน ๑๐๐ ส่วน..." | yes |
| MR 55 ข้อ ๔๑ | < 6 m road: 3 m from centre; > 2 storeys/8 m: < 10 m road 6 m from centre; 10-20 m road W/10 from boundary; > 20 m road 2 m | same numbers; list of covered buildings reads "อาคารที่สูงเกินสองชั้นหรือเกิน ๘ เมตร ห้องแถว ตึกแถว บ้านแถว อาคารพาณิชย์ โรงงาน อาคารสาธารณะ ป้าย ... หรือคลังสินค้า" | yes (Longdo also lists บ้านแถว; no number differs) |
| MR 55 ข้อ ๔๔ | ≤ 2 × horizontal distance to the far side of the nearest road; height to highest part (gable: top of top-floor wall); MR 68 ¶3 on rooftop structures | first two paragraphs identical; **no ¶3** | numbers match; Longdo's "latest update" predates MR 68 (2563), so ¶3 and new ข้อ ๕๑ rest on ASA only |
| MR 55 ข้อ ๔๕ | two parallel unequal roads ≤ 60 m apart, frontage on wider ≤ 60 m → measure to wider road | "ไม่เกิน ๖๐ เมตร และส่วนกว้างของอาคารตามแนวถนนสาธารณะที่กว้างกว่าไม่เกิน ๖๐ เมตร" | yes |
| MR 55 ข้อ ๔๖ | corner: wider road; length on narrower ≤ 60 m | "...ความยาวของอาคารตามแนวถนนสาธารณะที่แคบกว่าต้องไม่เกิน ๖๐ เมตร สำหรับอาคารซึ่งเป็นห้องแถวหรือตึกแถว ... ไม่เกิน ๑๕ เมตร" | yes (+ 15 m for row/shophouses, not in regulations.md) |
| MR 55 ข้อ ๕๐ | openings: ≤ 9 m → 2 m; 9-23 m → 3 m; blank wall ≥ 0.5 m or on boundary ≤ 15 m with consent | same, plus "ดาดฟ้าของอาคารด้านนั้นให้ทำผนังทึบสูงจากดาดฟ้าไม่น้อยกว่า ๑.๘๐ เมตร" | yes (+1.80 m parapet detail) |
| BKK ข้อ ๔๙ | 2× rule; ≥ 80 m road within 100 m with ≥ 12 m access → widest road | "...ห่างไม่เกิน ๑๐๐ เมตร จากถนนสาธารณะที่กว้างไม่น้อยกว่า ๘๐ เมตร และมีทางเข้าออก ... กว้างไม่น้อยกว่า ๑๒ เมตร" | yes |
| BKK ข้อ ๕๐ | < 6 m road 3 m from centre; same 6 m / W/10 / 2 m bands; exemption residential ≤ 3 storeys or ≤ 10 m and ≤ 1,000 sq m | identical | yes |
| BKK ข้อ ๕๒ | (1) 30% of plot; (2) 10%; (3) 6/12 m; (6) 6/12 m, 1/6 perimeter, 6 m road, 5 m clear | identical (full text in 7a) | yes |
| BKK ข้อ ๕๓ | > 1/8 perimeter, ≤ 20 m | "มากกว่า ๑ ใน ๘ ... ไม่เกิน ๒๐ เมตร" | yes |
| BKK ข้อ ๕๔ | ≤ 2nd storey or ≤ 9 m: 2 m; 3rd+ or > 9 m: 3 m | identical | yes |
| BKK ข้อ ๕๕ | ≤ 15 m: 1 m (houses ≤ 300 sq m exempt); > 15 m: 2 m; not shared except with HR/XL | identical | yes |

**No number differs between the two sources.** Differences found: (1) MR 33 ข้อ ๗ was misreported in regulations.md; (2) Longdo's MR 55 lacks the MR 68 (2563) additions, so ข้อ ๔๔ ¶3 and ข้อ ๕๑ are single-sourced (ASA); (3) MR 69 (2564), per ASA's footnotes, amends MR 33's chapter 2 title and ข้อ ๒๘, ๒๙/๑-๒๙/๒, ๔๓, ๔๔, ๔๔/๑ (building systems), not ข้อ ๑-๖.

**Amendments to the Bangkok ordinance 2544:** none found. Longdo shows no amendment of it in its list of 15 BMA ordinances; ASA's catalogue lists none; the BMA repeal ordinance 2566 (read in the legal text, 3b) does not touch it; one Thai search for "(ฉบับที่ ๒)" found nothing. "None found", not "none exist".

---

# Summary (one page)

**1. Second building type.** In ย.10 an office's FAR (8) and OSR (4%) match a condo's. The plan bans offices over 10,000 sq m of operating area unless the road is ≥ 12 m or a station platform is ≤ 500 m away (ข้อ ๑๗ (๑๐), legal text). Building law gives an office 10% open space instead of 30% (MR 33 ข้อ ๖, MR 55 ข้อ ๓๓, BKK ข้อ ๕๒) and 1 parking space per 60 sq m.
*Tool:* add **Office** as the second type. Show the size/road/station gate as a pass/fail line (the test point is about 545 m from Phrom Phong's station point, so the result flips there). Switch the open-space floor to 10%; it only binds below FAR 7.5. Switch parking to 1 per 60 sq m. Hotels (> 80 rooms) and retail (> 5,000 sq m) are not modelled.

**2. Parking in FAR.** The plan counts the floor area of "every storey of every building". Its only parking exemption is for bonus public parking (ข้อ ๕๔). MR 33 counts usable floors and balconies and excludes the open roof deck. No BMA or practitioner source states the rule outright.
*Tool:* count parking, basement, plant floors and balconies in FAR, and leave out the open roof deck. Report sellable area and parking area separately. Mark the rule as "reading, not ruling".

**3. Area limits.** On the BMA server, ย.10-4 meets planned road widenings **ข๓๘ (Soi 39) and ข๔๑ (Soi 49 to Thong Lo), both 16 m**, the ล.๓ Saen Saep bank strip, and two BMA ordinance areas. No ล.๒ roadside strip applies in the plan in force. The server has no height, aviation or conservation layer. The retail ordinance's area 3 (2005, read on Longdo) blocks everyday-goods stores of 300 sq m or more unless they sit on a 30 m road with a 50 m front space. No height rule was found for Watthana or Khlong Toei.
*Tool:* on ข๓๘/ข๔๑ plots, measure setbacks and the fire lane from the planned 16 m line (MR 33 ข้อ ๓ ¶3; plan ข้อ ๓๖). Apply the ล.๓ strip on canal plots. Show "no area-specific height limit found" and list where we looked. Flag supermarket-type tenancies of 300 sq m or more.

**4. Licence.** None of the BMA services carries a licence or terms field; they name only the department. data.bangkok.go.th did not respond and data.go.th returned 403, both twice. gdcatalog holds no BMA buildings, roads or zoning. A data.go.th snippet shows the planning layer as "License not specified".
*Tool:* ship only geometry, height and road width. Credit the BMA City Planning and Urban Development Department, keep the rebuild script, and say in the one-pager that no licence is published. OSM (ODbL) is the fallback.

**5. Second source.** Longdo Law's republication of the Krisdika text matches ASA on every number in MR 33 ข้อ ๑-๖, MR 55 ข้อ ๓๓, ๔๑, ๔๔-๔๖, ๕๐ and BKK ข้อ ๔๙-๕๕. **One error in regulations.md:** MR 33 ข้อ ๗ is about basement ventilation and waste water, not a ban on dwellings. **[WRONG, found 8 Dec: clause 7 has a second paragraph that does ban dwellings below ground, "พื้นของอาคารที่ต่ำกว่าระดับพื้นดินตามวรรคหนึ่ง ห้ามใช้เป็นที่อยู่อาศัย". This check read only the first paragraph. See research/non-claude-check.md.]** The MR 68 extras (ข้อ ๔๔ ¶3, ข้อ ๕๑) appear in ASA only. No amendment to the BKK ordinance 2544 was found.
*Tool:* drop the "no dwelling below ground" check. Keep every number as it is. Cite the clauses. **[8 Dec: the check is restored, as a rule shown for information; the tool places no dwellings below ground.]**

**6. Existing tools.** Archistar, TestFit, Giraffe, Forma+Zoneomics and Deepblocks pair a rules panel, a live metrics strip and a 3D massing. The Thai tools found (DPT map, LandsMaps, Landuse Plan app) stop at the zone colour. No Bangkok FAR/OSR envelope tool was found.
*Tool:* borrow five things: the rules panel with clause numbers, a live number strip, a pass/fail line with its reason, the envelope shown apart from the remaining GFA, and overrides marked "user-entered". Avoid three things: stopping at the zone colour, fiddly plot entry, and numbers without a source.

**7a. BKK ข้อ ๕๒/๕๓.** 52(3)/(6) cover only buildings **not** on a public way, so ข้อ ๕๓ binds **every building on a public way**, including high-rise and extra-large condos; the text makes no exception. Two sources agree on the text.
*Tool:* for road plots, check road-facing length > perimeter/8 and that face ≤ 20 m from the road. For back plots, apply 52(6): 12 m front space, ≥ 1/6 of the perimeter, a 6 m access road.

**7b. Fire lane.** An uncovered fire lane is open space by definition. MR 33 ข้อ ๓ lets it sit in a roadside no-build strip, and nothing bars it from the 6 m setback of ข้อ ๔. No ruling was found on whether grass-block counts toward the 50% permeable planted share.
*Tool:* draw the lane in the 6 m ring and count it as open space but **not** as planted area. Consequence: on the worked plot the 6 m ring is nearly all fire lane. The ≥ 256 sq m planted share then needs ground beyond the ring, so the footprint shrinks by about that much, or the design needs grass-block, which is unconfirmed. Make this a checklist line.

**Not done or weak:** the Royal Gazette (403), data.bangkok.go.th and data.go.th (no response or 403); airport obstacle surfaces; BMA permit practice on parking-in-FAR and grass-block; national parking MR 7/41; the Hotel Act regulation. Findings taken only from search snippets are labelled "snippet" or "not verified".
