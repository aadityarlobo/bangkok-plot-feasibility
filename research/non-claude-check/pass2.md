## D1. Station distance

**Verdict: Pass 1 right.** Plan ข้อ ๓๗ says **“ให้วัดระยะจากแนวเขตชานชาลา”**: measure from the station platform boundary. The table states that correctly, but `env.ts` measures from the plot boundary to a station point. That is a proxy, not the legal measurement. The error’s direction depends on where the supplied point sits relative to the platform; it can change the office-use pass/fail and cap, in either direction. [Plan clauses 36–37](https://www.bsa.or.th/%E0%B8%81%E0%B8%8E%E0%B8%AB%E0%B8%A1%E0%B8%B2%E0%B8%A2/%E0%B8%81%E0%B8%8E%E0%B8%81%E0%B8%A3%E0%B8%B0%E0%B8%97%E0%B8%A3%E0%B8%A7%E0%B8%87-%E0%B9%83%E0%B8%AB%E0%B9%89%E0%B9%83%E0%B8%8A%E0%B9%89%E0%B8%9A%E0%B8%B1%E0%B8%87%E0%B8%84%E0%B8%B1%E0%B8%9A%E0%B8%9C%E0%B8%B1%E0%B8%87%E0%B9%80%E0%B8%A1%E0%B8%B7%E0%B8%AD%E0%B8%87%E0%B8%A3%E0%B8%A7%E0%B8%A1%E0%B8%81%E0%B8%A3%E0%B8%B8%E0%B8%87%E0%B9%80%E0%B8%97%E0%B8%9E%E0%B8%A1%E0%B8%AB%E0%B8%B2%E0%B8%99%E0%B8%84%E0%B8%A3-%E0%B8%9E%E0%B8%A8-%E0%B9%92%E0%B9%95%E0%B9%95%E0%B9%96.html)

## D2. Office use threshold

**Verdict: Pass 1 right.** The plan defines **“พื้นที่ประกอบการ”** as the operating area, including areas used for the business inside or outside a building, and clause 17(10) applies only when that area **“เกิน ๑๐,๐๐๐ ตารางเมตร”**—exceeds 10,000 m². The engine instead compares total GFA with 10,000 and turns a failed exception into a 10,000 m² GFA cap. That can be too strict when GFA exceeds 10,000 but operating area does not, or too permissive when operating area exceeds 10,000 but GFA does not. It can change the office-use result and the displayed floor-area cap. [Plan clause 17 and definitions](https://www.bsa.or.th/%E0%B8%81%E0%B8%8E%E0%B8%AB%E0%B8%A1%E0%B8%B2%E0%B8%A2/%E0%B8%81%E0%B8%8E%E0%B8%81%E0%B8%A3%E0%B8%B0%E0%B8%97%E0%B8%A3%E0%B8%A7%E0%B8%87-%E0%B9%83%E0%B8%AB%E0%B9%89%E0%B9%83%E0%B8%8A%E0%B9%89%E0%B8%9A%E0%B8%B1%E0%B8%87%E0%B8%84%E0%B8%B1%E0%B8%9A%E0%B8%9C%E0%B8%B1%E0%B8%87%E0%B9%80%E0%B8%A1%E0%B8%B7%E0%B8%AD%E0%B8%87%E0%B8%A3%E0%B8%A7%E0%B8%A1%E0%B8%81%E0%B8%A3%E0%B8%B8%E0%B8%87%E0%B9%80%E0%B8%97%E0%B8%9E%E0%B8%A1%E0%B8%AB%E0%B8%B2%E0%B8%99%E0%B8%84%E0%B8%A3-%E0%B8%9E%E0%B8%A8-%E0%B9%92%E0%B9%95%E0%B9%95%E0%B9%96.html)

## D3. Planned road lines for the office road test

**Verdict: Both partly.** Plan ข้อ ๓๖ expressly includes widened ถนนสาย ก/ข and says to use the planned right-of-way line for building-control lines and distances; its road-width exception also uses those planned roads. So for the **office plan exception**, pass 1 is right and `R-PLANNED`/`env.ts` are too strict when a planned width would qualify a road that the current width does not. That can change the office-use result and cap. But ข้อ ๓๖ is a plan-use exception; it does not, by itself, establish that planned widths replace the separate MR 33 frontage test. [Plan clause 36](https://www.bsa.or.th/%E0%B8%81%E0%B8%8E%E0%B8%AB%E0%B8%A1%E0%B8%B2%E0%B8%A2/%E0%B8%81%E0%B8%8E%E0%B8%81%E0%B8%A3%E0%B8%B0%E0%B8%97%E0%B8%A3%E0%B8%A7%E0%B8%87-%E0%B9%83%E0%B8%AB%E0%B9%89%E0%B9%83%E0%B8%8A%E0%B9%89%E0%B8%9A%E0%B8%B1%E0%B8%87%E0%B8%84%E0%B8%B1%E0%B8%9A%E0%B8%9ผ%E0%B8%B1%E0%B8%ง%E0%B9%80%E0%B8%A1%E0%B8%B7%E0%B8%AD%E0%B8%87%E0%B8%A3%E0%B8%A7%E0%B8%A1%E0%B8%81%E0%B8%A3%E0%B8%B8%E0%B8%87%E0%B9%80%E0%B8%97%E0%B8%9E%E0%B8%A1%E0%B8%AB%E0%B8%B2%E0%B8%99%E0%B8%84%E0%B8%A3-%E0%B8%9E%E0%B8%A8-%E0%B9%92%E0%B9%95%E0%B9%95%E0%B9%96.html)

## D4. Office clause 36(2) conditions

**Verdict: Both partly.** ข้อ ๓๖(๒) requires 12 m frontage, a 12 m access road continuing to another public road with widths of 12 m and 8 m on its sides, and the plot within 200 m **“จากริมเขตทางนั้น”**. The table correctly lists these conditions, but “that road” is unclear in English: the Thai refers to the road boundary, so it should identify exactly which road edge is measured. Marking continuity and reach **assumed, not verified** is acceptable as an explicit unknown; the engine does so in a non-failing checklist row. But `officeUse()` still treats frontage and width alone as sufficient when the station route fails. That can incorrectly pass the use gate and raise the cap—too permissive—if the unverified conditions are not met. [Plan clause 36(2)](https://www.bsa.or.th/%E0%B8%81%E0%B8%8D%E0%B8%AB%E0%B8%A1%E0%B8%B2%E0%B8%A2/%E0%B8%81%E0%B8%8E%E0%B8%81%E0%B8%A3%E0%B8%B0%E0%B8%97%E0%B8%A3%E0%B8%A7%E0%B8%87-%E0%B9%83%E0%B8%AB%E0%B9%89%E0%B9%83%E0%B8%8A%E0%B9%89%E0%B8%9A%E0%B8%B1%E0%B8%87%E0%B8%84%E0%B8%B1%E0%B8%9A%E0%B8%9ผ%E0%B8%B1%E0%B8%ง%E0%B9%80%E0%B8%A1%E0%B8%B7%E0%B8%AD%E0%B8%87%E0%B8%A3%E0%B8%A7%E0%B8%A1%E0%B8%81%E0%B8%A3%E0%B8%B8%E0%B8%87%E0%B9%80%E0%B8%97%E0%B8%9พ%E0%B8%A1%E0%B8%AB%E0%B8%B2%E0%B8%99%E0%B8%84%E0%B8%A3-%E0%B8%9e%E0%B8%A8-%E0%B9%92%E0%B9%95%E0%B9%95%E0%B9%96.html)

## D5. Office with a dwelling part

**Verdict: Pass 1 right.** BKK ข้อ ๕๒(๒) says a non-residential building has a 10% site open-space minimum, **“แต่ถ้าอาคารนั้นใช้เป็นที่อยู่อาศัยด้วยต้องมีที่ว่างตาม (1)”**—if it is also used as a dwelling, use the residential rule in (1), 30%. The pasted research also says MR 33 ข้อ ๖(๒) has the same mixed-use switch. The engine assigns offices 10% and has no mixed-use input, so a mixed office-and-dwelling design can be too permissive: the open-space requirement may rise, trimming the ground plate and potentially the shown floor area. [BKK Ordinance clause 52](https://lawplayer.com/th/act/pythainlp_913eb25903dfb0d1)

## D6. What counts as open space

**Verdict: Pass 1 right.** MR 55 ข้อ ๑ defines **“ที่ว่าง”** as space with no roof or structure covering it; it may include outdoor parking and structures no higher than 1.20 m. The engine calculates open space as plot area minus the ground plate, and can subtract the fire lane for planting, but it has no inputs for canopies, outdoor parking layouts, or qualifying small structures. If those cover or occupy areas the engine counts as open, it can understate required open space or overstate qualifying open space—too permissive. It can change the open-space check and ground plate; its planting check is a separate issue in D12.

## D7. Parking

**Verdict: Pass 1 right.** BKK ข้อ ๘๔(๑๖) sets the large-building rule at one space per 120 m² or the applicable use count, **“ให้ถือที่จอดรถจำนวนที่มากกว่าเป็นเกณฑ์บังคับ”**—whichever count is greater. The supplied definition says “large building” means over 2,000 m² total or on any one floor. `usableOf()` applies the area count at every size, so below that threshold it can demand too many spaces and reduce the displayed sellable/lettable area: too strict. The fixed area per space is a model assumption, not the legal bay-and-aisle dimensions. The quoted 2.40 × 5.00 m bay, 6 m aisle and off-site option are not represented as actual parking geometry, so the engine cannot show their site-layout effects. [BKK Ordinance parking clauses](https://lawplayer.com/th/act/pythainlp_913eb25903dfb0d1)

## D8. Parking in floor area

**Verdict: Both partly.** The supplied research supports counting enclosed parking and basement floors as a strong reading: the plan counts **“พื้นที่อาคารรวมทุกชั้น”** and expressly exempts only bonus public parking. It also says no explicit general ruling was found. The engine’s `countParking` switch does **not** add parking floors to GFA or the FAR/classification checks; it only subtracts a fixed parking allowance from the sellable/lettable calculation. With the switch off, that figure is higher (more permissive under the pass 1 reading); with it on, the saleable/lettable figure is lower, but parking still is not a modeled floor plate counted toward the cap. This can affect the displayed saleable/lettable number, and may miss a FAR or extra-large classification effect.

## D9. Affordable-housing bonus

**Verdict: Pass 1 right.** Plan ข้อ ๕๒ includes the condition that below-market units be priced at least 20% below the project’s average price per square metre; the supplied source says the table’s bonus text gives the x4 multiple but omits this price condition. `bonusCondition()` likewise asks only for enough affordable floor area and does not check price or eligibility. If the user selects that route without meeting the price condition, the engine still applies the requested bonus to the cap: too permissive, potentially increasing displayed allowable GFA.

## D10. Blank walls

**Verdict: Pass 1 right.** MR 55 ข้อ ๕๐ distinguishes walls with openings from blank walls: a blank wall may be 0.50 m from the boundary, or on it with written consent if no more than 15 m high; it also requires a 1.80 m solid wall on the relevant roof deck. The table assumes all walls have openings, and the low-rise setback engine applies the 2/3 m opening-wall distances without a blank-wall option. That is too strict for qualifying blank walls and can shrink the low-rise footprint and GFA. For high-rise/extra-large designs, the separate 6 m setback governs, so this difference ordinarily does not change those results.

## D11. Back lots

**Verdict: Pass 1 right.** BKK ข้อ ๕๒(๖) requires front open space of 6 m, or 12 m above three storeys, continuous for at least **“๑ ใน ๖”** of the external perimeter and connected to a 6 m internal road; if the road passes under a building, the clear height must be at least **5 m**. The table note omits the perimeter and under-building-height conditions, while the engine rejects plots without a public-road edge and does not model back-lot access. It therefore cannot show a compliant back-lot design and is effectively too strict for that case. [BKK Ordinance clause 52(6)](https://lawplayer.com/th/act/pythainlp_913eb25903dfb0d1)

## D12. Planted-share base

**Verdict: Cannot tell.** Plan ข้อ ๑๗(๒) says **“ไม่น้อยกว่าร้อยละห้าสิบของพื้นที่ว่าง”**—at least 50% of the open space—but the supplied research says it does not settle whether that means required open space or all open space provided. The table and engine use half of the required amount (`plantedShare * req`). If the legal base is all open space provided, the tool understates the planted requirement and is too permissive; that can change the planted-ground check and ground plate. If the base is the required amount, it matches.

## D13. Road-facing building line

**Verdict: Both partly.** BKK ข้อ ๕๓ requires a building on a public road, where ข้อ ๕๒(๓)/(๖) does not apply, to have a road-facing building line **“มากกว่า ๑ ใน ๘”** of the external perimeter and no more than 20 m from the road; the text states no high-rise exception. The table/pass 1 are right that the rule applies, and the engine checks a road-facing line on the ground plate. But the supplied law and research do not settle whether a set-back tower’s face or only a podium face satisfies the statutory “building line.” The engine’s ground-plate test could be permissive if a podium passes but the legally relevant building line does not; it could also be strict if the tower face should count. The test can trim the ground plate and change GFA. [BKK Ordinance clause 53](https://lawplayer.com/th/act/pythainlp_913eb25903dfb0d1)

## D14. Other discrepancy: bonus conditions are not enforced

**Verdict: Pass 1 right.** Beyond the price condition in D9, the table and engine present bonus routes and apply the selected percentage, but the checklist says the route is **“Not checked: depends on the scheme.”** The engine does not verify whether the project actually satisfies the route’s detailed conditions; it treats the input percentage as available for the GFA cap. That can make the displayed cap too permissive. The bonus-condition row is informative rather than a failing check, so a design can remain valid while eligibility is unresolved.

| ID | Verdict | Effect | Severity |
|---|---|---|---|
| D1 | Pass 1 right | Platform-edge distance can change office gate; direction depends on station-point placement | Changes a result the tool shows |
| D2 | Pass 1 right | Wrong area basis and hard cap can change office gate/GFA in either direction | Changes a result the tool shows |
| D3 | Both partly | Office road test can wrongly fail planned-width road; strict | Changes a result the tool shows |
| D4 | Both partly | Assumed conditions can let an office pass without qualifying route; permissive | Changes a result the tool shows |
| D5 | Pass 1 right | Mixed-use open-space minimum can rise from 10% to 30%; permissive | Changes a result the tool shows |
| D6 | Pass 1 right | Unmodeled coverings/structures can overstate open space; permissive | Changes a result the tool shows |
| D7 | Pass 1 right | Area parking count below large-building threshold can require excess stalls; strict | Changes a result the tool shows |
| D8 | Both partly | Parking switch affects saleable area; parking floors do not enter modeled GFA | Changes a result the tool shows |
| D9 | Pass 1 right | Unchecked price condition can grant an ineligible bonus; permissive | Changes a result the tool shows |
| D10 | Pass 1 right | Blank-wall allowance missing; low-rise design can be too restricted | Changes a result the tool shows |
| D11 | Pass 1 right | Back-lot cases are rejected or unmodeled | Changes a result the tool shows |
| D12 | Cannot tell | Planted minimum may be understated if all provided open space is the base | Changes a result the tool shows |
| D13 | Both partly | Ground-plate proxy may misstate the qualifying facade line | Changes a result the tool shows |
| D14 | Pass 1 right | Bonus may be applied without proving route eligibility; permissive | Changes a result the tool shows |