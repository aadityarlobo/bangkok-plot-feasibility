# Useful floor depth and the sellable figure

Written 8 Dec 2026 with the "Aim for" input (DECISIONS 42 to 47).

## The default depth, and where it comes from

The useful floor depth is the farthest a sellable (or lettable) room may be from an outside wall. It is an assumption from design guidance, not a legal number, and it can be changed in Assumptions from 5 to 20 m.

| Type | Default | Source | Words |
|---|---|---|---|
| Condominium | 8 m | NSW Department of Planning, *Apartment Design Guide* (2015), part 4D, objective 4D-2, design criterion 2. https://www.planning.nsw.gov.au/sites/default/files/2023-03/apartment-design-guide-part-4-designing-the-building.pdf | "In open plan layouts (where the living, dining and kitchen are combined) the maximum habitable room depth is 8m from a window". The Auckland Design Manual gives the same 8 m for a single-aspect apartment. |
| Office | 12 m | British Council for Offices, *Guide to Specification* (2014; the 2019 edition widens it to 13.5 m), deep plan offices, window to core 6 to 12 m. Read in the Gardiner & Theobald summary of the 2019 guide: https://gt-website.files.svdcdn.com/production/publications/1906_BCO-Spec-Concertina.pdf | "Window to Core 6 - 12m" (2014) and "6 - 13.5 m" (2019), deep plan. The guide itself was not opened (paywalled). |

Neither is Thai; no Thai source on room depth was checked. The figures are conservative for flats (8 m covers a living room; a bathroom or store can sit deeper) and the usual upper figure for offices.

## How the figure is worked out

Lit area of a floor = its area minus the area of the floor shrunk inward by the useful depth. Parking takes the lowest floors first (as in the 3D picture) and is exempt. On every other floor (or the rest of a floor parking shares), the sellable part is the net area times the sellable share, but no more than the lit area. So the cap only bites where less than the sellable share of a floor (75% by default) lies within the useful depth. The figure means the same under both aims.

## Pinned cases whose sellable figure changed (most floor area)

Floor area, floors, height and every check are unchanged on all of them; only the sellable figure (and, for condominiums, the unit and parking counts that follow from it) moved. 69 of the 212 offered designs in the pinned cases changed: the worked example, the 50 snapshot plots, the example link and the 30 pinned sweep cases. The example plot's design A (14,997 sq m, 21 floors) is unchanged at 8,187 sq m.

| Case | Design | Floor area, sq m | Sellable before | Sellable now | Change |
|---|---|---|---|---|---|
| worked | C | 7,833 | 4,277 | 4,218 | -59 |
| snapshot plot 0 | A | 30,000 | 16,380 | 12,830 | -3,550 |
| snapshot plot 0 | C | 9,999 | 5,474 | 5,149 | -325 |
| snapshot plot 1 | C | 9,999 | 5,474 | 5,401 | -73 |
| snapshot plot 2 | A | 41,328 | 22,558 | 14,772 | -7,786 |
| snapshot plot 2 | C | 9,999 | 5,474 | 5,345 | -129 |
| snapshot plot 4 | A | 23,739 | 12,966 | 12,501 | -465 |
| snapshot plot 5 | A | 32,183 | 17,567 | 12,808 | -4,759 |
| snapshot plot 5 | C | 9,999 | 5,474 | 4,952 | -522 |
| snapshot plot 7 | A | 29,997 | 11,247 | 8,599 | -2,648 |
| snapshot plot 10 | A | 20,277 | 11,067 | 10,683 | -384 |
| snapshot plot 10 | C | 9,999 | 5,474 | 5,039 | -435 |
| snapshot plot 11 | C | 9,999 | 5,474 | 4,566 | -908 |
| snapshot plot 12 | C | 7,466 | 4,092 | 3,984 | -108 |
| snapshot plot 13 | A | 34,954 | 19,083 | 14,759 | -4,324 |
| snapshot plot 14 | A | 29,998 | 16,378 | 8,572 | -7,806 |
| snapshot plot 15 | C | 7,735 | 4,226 | 4,146 | -80 |
| snapshot plot 16 | A | 117,089 | 43,896 | 26,555 | -17,341 |
| snapshot plot 17 | C | 5,154 | 2,830 | 2,828 | -2 |
| snapshot plot 20 | C | 9,999 | 5,474 | 5,104 | -370 |
| snapshot plot 20 | D | 9,205 | 5,036 | 4,861 | -175 |
| snapshot plot 21 | A | 47,955 | 26,178 | 15,058 | -11,120 |
| snapshot plot 22 | A | 45,566 | 24,859 | 16,223 | -8,636 |
| snapshot plot 23 | A | 44,768 | 16,768 | 16,264 | -504 |
| snapshot plot 25 | C | 7,434 | 4,068 | 4,024 | -44 |
| snapshot plot 26 | A | 41,925 | 15,716 | 14,178 | -1,538 |
| snapshot plot 27 | A | 42,722 | 23,311 | 16,378 | -6,933 |
| snapshot plot 27 | B | 42,724 | 23,313 | 22,996 | -317 |
| snapshot plot 27 | C | 9,999 | 5,474 | 5,117 | -357 |
| snapshot plot 30 | C | 8,400 | 4,590 | 4,316 | -274 |
| snapshot plot 30 | D | 7,200 | 3,937 | 3,907 | -30 |
| snapshot plot 32 | A | 37,898 | 14,203 | 13,386 | -817 |
| snapshot plot 34 | A | 29,999 | 16,379 | 7,277 | -9,102 |
| snapshot plot 38 | B | 16,711 | 9,135 | 8,947 | -188 |
| snapshot plot 38 | C | 7,650 | 4,185 | 3,554 | -631 |
| snapshot plot 38 | D | 6,555 | 3,588 | 3,351 | -237 |
| snapshot plot 39 | A | 21,259 | 11,601 | 11,124 | -477 |
| snapshot plot 39 | C | 9,999 | 5,474 | 5,109 | -365 |
| snapshot plot 40 | A | 19,432 | 10,614 | 10,329 | -285 |
| snapshot plot 40 | C | 9,999 | 5,474 | 4,912 | -562 |
| snapshot plot 40 | D | 8,790 | 4,815 | 4,593 | -222 |
| snapshot plot 41 | A | 42,863 | 23,394 | 15,379 | -8,015 |
| snapshot plot 41 | C | 9,999 | 5,474 | 5,170 | -304 |
| snapshot plot 43 | A | 70,804 | 38,635 | 19,960 | -18,675 |
| snapshot plot 46 | A | 53,419 | 29,151 | 17,188 | -11,963 |
| snapshot plot 48 | A | 29,804 | 11,170 | 10,687 | -483 |
| snapshot plot 49 | A | 29,998 | 16,378 | 9,130 | -7,248 |
| example | C | 9,296 | 5,082 | 4,755 | -327 |
| example | D | 7,966 | 4,354 | 4,267 | -87 |
| sweep pinned case 7002 | C | 9,999 | 6,731 | 4,893 | -1,838 |
| sweep pinned case 7003 | C | 9,999 | 5,684 | 5,288 | -396 |
| sweep pinned case 7005 | A | 94,931 | 46,261 | 24,048 | -22,213 |
| sweep pinned case 7007 | A | 30,000 | 10,200 | 8,179 | -2,021 |
| sweep pinned case 7010 | C | 6,965 | 3,697 | 3,514 | -183 |
| sweep pinned case 7013 | A | 69,552 | 40,821 | 20,452 | -20,369 |
| sweep pinned case 7013 | B | 69,536 | 40,807 | 37,827 | -2,980 |
| sweep pinned case 7013 | C | 9,999 | 5,883 | 5,438 | -445 |
| sweep pinned case 7016 | A | 155,648 | 73,526 | 33,434 | -40,092 |
| sweep pinned case 7016 | B | 155,648 | 73,526 | 55,578 | -17,948 |
| sweep pinned case 7018 | A | 27,447 | 11,513 | 11,390 | -123 |
| sweep pinned case 7018 | B | 21,758 | 9,129 | 8,596 | -533 |
| sweep pinned case 7020 | A | 127,866 | 79,276 | 48,435 | -30,841 |
| sweep pinned case 7020 | B | 127,866 | 79,276 | 78,690 | -586 |
| sweep pinned case 7021 | C | 4,500 | 4,005 | 3,750 | -255 |
| sweep pinned case 7021 | D | 3,858 | 3,433 | 3,400 | -33 |
| sweep pinned case 7023 | A | 75,753 | 56,057 | 28,719 | -27,338 |
| sweep pinned case 7023 | B | 75,753 | 56,057 | 55,444 | -613 |
| sweep pinned case 7028 | C | 9,355 | 7,109 | 5,817 | -1,292 |
| sweep pinned case 7028 | D | 8,020 | 6,095 | 5,327 | -768 |
