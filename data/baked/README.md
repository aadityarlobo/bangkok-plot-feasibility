# Baked site data: zone ย.10-4 (Sukhumvit Soi 23 to 53, Watthana)

Fetched 2026-12-07 from the Bangkok Metropolitan Administration GIS server (https://cpudgiapp.bangkok.go.th/arcgis/rest/services) by `scripts/bake-data.mjs`. Re-run with `node scripts/bake-data.mjs` from the project folder.

Credit: Bangkok Metropolitan Administration, Department of City Planning and Urban Development. No licence is stated on the service; only geometry, heights, zone rules, road names and widths, and station names are kept.

All files: WGS84 lon/lat, minified UTF-8 JSON. Coordinates rounded to 6 decimals. "The area" means the ย.10-4 polygon plus a 300 m buffer, measured locally in metres against the zone polygon.

| File | What | Source layer | Count |
|---|---|---|---|
| zone.json | GeoJSON Feature, the ย.10-4 polygon. Properties: `code` "ย.10-4", `zone` "ย.10", `far` 8, `osr` 4 (read from LUP_FAR / LUP_OSR; the bake fails if they differ), `name_th` (LUP_DEST), `colour_th`, `area_m2`, `plan`, `source` | GI_Platform/BMAGI_Planing/MapServer/1 (Comprehensive Plan 2013) | 1 |
| neighbours.json | Other plan polygons touching or within 300 m of the zone (the zone itself excluded). Properties: `id`, `code` (sub-zone, Arabic digits), `zone`, `far`, `osr`, `name_th`, `distance_m` | same layer | 13 |
| buildings.json | Building footprints intersecting the area. Properties: `h` height in m from BL_HEIGHT, rounded to 0.1, null if missing or 0; `id` OBJECTID | Basemap_Service/CPUD_Basemap_2568/MapServer/5 (1:1000 basemap 2025) | 10694 |
| roads.json | Road centrelines intersecting the area, clipped to the rectangle zone bbox + 300 m (MultiLineString). One register feature is one named segment (often a whole soi), so the same road can appear in several features. Properties: `id` OBJECTID in its layer, `name` (Thai), `width` legal road-reserve width m (ROAD_WIDTH) or null, `surface` carriageway width m (SURFACE_WIDTH) or null, `lanes` or null, `layer` "main" / "district" / "other", `register` true for register roads, false for base-map centrelines the register lacks | ROAD/ROAD_BMA/MapServer/0, 1, 2; Basemap_Service/CPUD_Basemap_2568/MapServer/7 for register:false | 604 |
| road_areas.json | Road surface polygons intersecting the area, clipped to the rectangle zone bbox + 300 m. Properties: `id` OBJECTID, `use` (RDE_USE code, undocumented) | Basemap_Service/CPUD_Basemap_2568/MapServer/9 | 686 |
| stations.json | Rail station points within 1500 m of the zone. Properties: `id`, `name` (Thai, MS_NAME), `line` (MS_ROUTE), `colour` (MS_COLOUR, Thai), `survey_year_be`, `distance_m` (0 = inside the zone) | GI_Platform/BMAGI_Thematic/MapServer/36 | 10 |
| meta.json | Fetch time, sources with counts, credit, coverage counts, bounding boxes, warnings | | |

## Known gaps

- Buildings without a height: 54 of 10694 (0.5%); `h` is null for them and the app must choose a fallback. The storey field (BL_NSTOREY) is not used: it is wrong for towers.
- Heights are the BMA survey values; they were not checked against published tower heights.
- Roads without a legal width: 9 of 103 register roads (91.3% have one). The register gives one width per named segment, not a measured width at a plot. The 501 base-map-only centrelines (`register: false`) have no width at all; "covered by the register" was decided geometrically (at least half of the line within 15 m of a register line).
- Station data is a 2021 (B.E. 2564) survey: lines opened later (Yellow, Pink, extensions) are missing. Names are Thai only.
- Zone rules are from the 2013 plan in force; the draft 4th revision (Plan4BKK) is not included. Setbacks, height limits and minimum lots are 0 in the layer and are not in these files.
