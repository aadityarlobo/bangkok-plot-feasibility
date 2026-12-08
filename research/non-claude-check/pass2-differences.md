# Differences between the blind list (pass 1) and app/src/rules/table.ts plus the engine

Rule on each: who is right (the table/engine, the pass 1 list, or neither), quoting the law where you can, and what the effect on a design would be (does any number the engine shows change, and in which direction: more permissive or stricter than the law).

D1. Station distance (Z-STATION, Z-USE-OFFICE). The plan (clause 37) and the table say the 500 m is measured from the edge of the station platform. The engine (app/src/engine/env.ts, officeUse) measures from the plot edge to a station POINT ("measured to the station point"), not the platform edge.

D2. Office use threshold (Z-USE-OFFICE). Pass 1: the 10,000 sq m threshold is "พื้นที่ประกอบการ" (operating area, plan clause 4 definition), and the word is "เกิน" (more than). The engine, when neither road nor station qualifies, caps the office's TOTAL floor area at exactly 10,000 sq m (env.ts buildEnv, plainKind 'officeUse').

D3. Planned road lines for the office road test. Pass 1 says plan clause 36 lets planned road lines count. The table (R-PLANNED) keeps the existing width for "the frontage width tests", i.e. it does not let a planned widening help the office road test or the MR 33 frontage test.

D4. Office plan clause 36(2) conditions. Both now name: 12 m frontage, 12 m road continuing to another public road (12 m one side, 8 m the other), plot within 200 m. The engine tests only the 12 m road and 12 m frontage (env.ts qualifying), and the table states the other two are assumed, not verified. Is "assumed" acceptable, and is the 200 m measured correctly in the table text ("within 200 m of that road")?

D5. Office open space with a dwelling part. Pass 1: BKK clause 52(2) says an office building also used as a dwelling takes the 30% rule. The table's office type always uses 10%. (The tool has no mixed-use input.)

D6. What counts as open space. Pass 1: open space by definition (MR 55 clause 1, MR 33 clause 1) includes some open-air parking and structures no higher than 1.20 m. The table has no rule for this; check how the engine counts open space.

D7. Parking. Pass 1: the 1 per 120 sq m rule applies to a "large building" (more than 2,000 sq m total or on one floor). The table says "a large building" without the number; the engine (sellable.ts usableOf) always applies the per-area count. Pass 1 also lists bay 2.40 x 5.00 m, 6.00 m aisle and off-site parking within 200 m; the engine uses a fixed allowance per space (MODEL.parkingAreaPerSpace).

D8. Parking in floor area. Pass 1: the strong reading is that enclosed parking and basements count in total floor area; no express exclusion. The engine has a switch countParking (default true, "our reading, no ruling found").

D9. Affordable housing bonus. Pass 1 adds the condition that below-market units be priced at least 20% below the project's average price per sq m. The table's Z-BONUS gives only the x4 multiple.

D10. Blank walls. Pass 1: MR 55 allows a blank wall 0.50 m from the boundary, or on it with consent up to 15 m high, and mentions a 1.80 m solid wall at the roof deck. The table assumes every wall has openings (2 m / 3 m).

D11. Back lot (B-BACKLOT). Pass 1 adds: the front open space must run along at least 1/6 of the outer perimeter, and a road passing under a building needs 5 m clear height. The table note gives only "6 or 12 m and a 6 m access road". The tool does not cover back lots.

D12. Planted share base (Z-GREEN). Both call open whether 50% applies to the required open space (the table's reading) or to all open space provided. Which reading is better supported?

D13. Road-facing building line (B-FACADE). Pass 1 agrees it binds buildings on public roads with no high-rise exception, but calls unclear how the "building line" is measured for a set-back tower and whether a podium face counts. Check how the engine applies it.

D14. Anything else you see in table.ts or the engine that contradicts the law in the research files or pass 1.
