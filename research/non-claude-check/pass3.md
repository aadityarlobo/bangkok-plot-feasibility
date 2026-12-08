## 1. Plot area and floor area cap

The plot is a rectangle, so its area is:

**40 m × 50 m = 2,000 sq m.**

Under **Z-FAR**, Plan 2556, clause 17(1), zone ย.10 allows a floor area ratio of 8:1:

**2,000 × 8 = 16,000 sq m** maximum floor area.

There is no bonus in this example. The separate **B-FAR10** limit under MR 33, clause 5, would be 20,000 sq m, so the zone cap is lower and governs.

## 2. Open space and planted area

At the 16,000 sq m cap:

| Rule | Calculation | Required open space |
|---|---:|---:|
| **Z-OSR**, Plan clause 17(2): 4% of total floor area | 16,000 × 4% | **640 sq m** |
| **B-OPEN-BKK**, Bangkok Ordinance clause 52(1): 30% of plot | 2,000 × 30% | **600 sq m** |
| **B-OPEN-HR**, MR 33 clause 6(1): 30% of site for residential high-rise or extra-large building | 2,000 × 30% | **600 sq m** |
| **B-OPEN-55**, MR 55 clause 33(1): 30% of largest floor | Depends on largest floor | At most **319.2 sq m** for the 1,064 sq m high-rise setback footprint |

For the last figure, I used the maximum high-rise footprint calculated below: 30% × 1,064 = 319.2 sq m. The requirement is the **largest** applicable amount, so **640 sq m governs**.

Under **Z-GREEN**, Plan clause 17(2), at least half of the required open space must be permeable and planted: **640 × 50% = 320 sq m**. This uses the research files’ assumption that the 50% share applies to the required open space. If it instead applies to all open space actually provided, the planted requirement could be higher. The fire lane counts as open space if uncovered, but the files say not to count a paved fire lane as planted area.

## 3. High-rise and extra-large classification

**High-rise: possible.** Under **B-HR**, MR 33 clause 1, a building is high-rise at 23 m or more, measured from ground to the roof-deck floor. At 3.2 m floor-to-floor, 8 floor-to-floor levels reach 25.6 m, so the threshold can be met. The road-height slope still limits the design, as calculated below.

**Extra-large: possible at the floor-area cap.** Under **B-XL**, MR 33 clause 1, a building is extra-large at 10,000 sq m or more of total floor area, or if a single floor reaches 10,000 sq m. The 16,000 sq m cap is above that threshold.

For either classification, **B-FRONT**, MR 33 clause 2, requires at least 12 m of plot frontage on a public road at least 10 m wide for buildings up to 30,000 sq m, with the road continuing at the required width to another public road. This plot has 40 m of frontage and a 12 m road, so the stated frontage and width pass. The provided facts do not establish the road-continuity condition, so eligibility is conditional on it. The 12 m frontage strip must also remain clear for fire-engine access. **B-FIRE**, MR 33 clause 3, requires an uncovered 6 m fire road around the building.

## 4. Setbacks and footprints

For a high-rise or extra-large building, **B-HR-SB**, MR 33 clause 4, requires 6 m from the road and each neighbour’s land. That gives a maximum rectangular footprint of:

**(40 − 6 − 6) × (50 − 6 − 6) = 28 × 38 = 1,064 sq m.**

For a low-rise building **below 23 m and below 10,000 sq m**, assuming walls with openings:

- **Front/road:** 1.2 m from the road boundary under **B-SB-ROAD**, MR 55 clause 41: 10% of the 12 m road width.
- **Both sides:** 3 m under **B-SIDE-BKK**, Bangkok Ordinance clause 54, for a building above 9 m; this also exceeds the 2 m all-around clearance under **B-AROUND**, clause 55, for buildings above 15 m.
- **Rear:** 3 m on the same assumption.

That hypothetical low-rise footprint is:

**(40 − 3 − 3) × (50 − 1.2 − 3) = 34 × 45.8 = 1,557.2 sq m.**

These are the low-rise setbacks only if it is not extra-large. A building under 23 m that nevertheless reaches 10,000 sq m is extra-large and gets the 6 m setbacks under B-HR-SB.

The road-facing façade also needs to meet **B-FACADE**, Bangkok Ordinance clause 53: its length must be greater than one-eighth of the building perimeter and within 20 m of the road. A rectangular footprint at either setback above can meet that test, but the design must check its actual façade dimensions.

## 5. Road height slope

Under **B-HEIGHT**, MR 55 clause 44 and Bangkok Ordinance clause 49, height at each point may not exceed twice the horizontal distance from that point, perpendicular to the road, to the far boundary of the road.

Let **y** be distance behind the plot’s road boundary. With a 12 m road:

**Maximum height = 2 × (y + 12).**

| Location | Distance behind road boundary, y | Height limit |
|---|---:|---:|
| High-rise front setback line | 6 m | **36 m** |
| 10 m behind road boundary | 10 m | **44 m** |
| 20 m behind road boundary | 20 m | **64 m** |
| 30 m behind road boundary | 30 m | **84 m** |
| High-rise rear setback line | 44 m | **112 m** |

The rear line is 44 m behind the road because the plot depth is 50 m and the rear setback is 6 m. The height is measured from the road or ground level as specified in the research, to the highest part for this slope rule.

## 6. Floors at the front line and a simple tower

At the high-rise front setback line, the slope allows **36 m**. At 3.2 m per floor-to-floor level, **11 full floors reach 35.2 m**; a 12th reaches 38.4 m and would exceed the front-line height limit if it stayed at that line. This assumes the roof-deck floor is at the top of the 11th level and excludes added roof thickness or parapet height. If roof thickness or other counted height pushes the measured top above 36 m, the floor count or front edge must be adjusted.

For a simple rectangular tower, I assumed the footprint must leave room for both a 6 m uncovered fire lane around it and at least 320 sq m of separate planted area. One way to fit those areas is a **28 m × 30 m tower**: its 6 m fire-lane surround occupies a 40 m × 42 m rectangle, leaving an 8 m × 40 m strip behind it for planting. This uses the minimum planted-area interpretation above and assumes no other obstructions.

At 840 sq m per floor, 11 full floors provide **9,240 sq m**. So in this simple, unstepped arrangement:

- The **16,000 sq m floor-area cap does not bind**.
- The **slope limits the tower to 11 full floors at the front line**.
- The **planted-area requirement limits the footprint** in this layout.
- This simple tower is high-rise but falls short of the 10,000 sq m extra-large threshold. A stepped design could change the result; it would need to be checked floor by floor against the slope and open-space rules.

## 7. Issues in the supplied table relevant to this example

- **B-FACADE** needs to be checked for the actual road-facing building line and perimeter. It is not automatic from the plot’s road frontage.
- **B-FRONT** has a road-continuity condition. The example gives the road width and plot frontage, but not whether the road continues at the required width to another public road.
- The **Z-GREEN** planted share is ambiguous as to whether it applies to required open space or all open space provided. The calculations above use the required amount.
- The example specifies a 12 m road with no planned widening, so **R-PLANNED** does not change the road line or width here.
- The files’ caveats about legal interpretation still apply, particularly whether Bangkok’s 30%-of-plot open-space rule can be applied on top of the national rules; the worked calculation follows the files’ stated approach of applying the strictest amount.

## Summary of calculated numbers

| Item | Result |
|---|---:|
| Plot dimensions | **40 m × 50 m** |
| Plot area | **2,000 sq m** |
| Zone FAR | **8:1** |
| Floor-area cap, no bonus | **16,000 sq m** |
| MR 33 FAR 10:1 comparison cap | **20,000 sq m** |
| Plan open space at cap, 4% of floor area | **640 sq m** |
| Bangkok Ordinance open space, 30% of plot | **600 sq m** |
| MR 33 high-rise/extra-large open space, 30% of site | **600 sq m** |
| MR 55 open space, 30% of 1,064 sq m high-rise footprint | **319.2 sq m** |
| Governing open-space requirement | **640 sq m** |
| Minimum planted/permeable area, assumed share basis | **320 sq m** |
| High-rise threshold | **23 m** |
| Extra-large threshold | **10,000 sq m** |
| High-rise frontage and road-width checks | **40 m frontage and 12 m road pass stated sizes; continuity must be confirmed** |
| High-rise setbacks: front, sides, rear | **6 m each** |
| Maximum high-rise setback footprint | **1,064 sq m** |
| Low-rise setbacks, assuming below 10,000 sq m | **Front 1.2 m; sides 3 m each; rear 3 m** |
| Low-rise footprint under those setbacks | **1,557.2 sq m** |
| Road-slope formula | **Height ≤ 2 × (distance behind road boundary + 12 m)** |
| Height at y = 6 m | **36 m** |
| Height at y = 10 m | **44 m** |
| Height at y = 20 m | **64 m** |
| Height at y = 30 m | **84 m** |
| Height at rear setback, y = 44 m | **112 m** |
| Full floors at front line, 3.2 m per floor | **11 floors (35.2 m), assuming no extra roof thickness** |
| Example simple tower footprint after planting allowance | **840 sq m** |
| Example simple tower at 11 full floors | **9,240 sq m** |