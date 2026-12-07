# Judgment calls

A plain log of each call, the reason and the source. Raw material for the write-up, which the owner writes himself.

| # | Call | Reason | Source |
|---|---|---|---|
| 1 | One zone: ย.10-4, Sukhumvit Soi 23 to 53 | Densest residential zone, so every rule limits the building; condos are what is built there; real towers around it | Plan 2556 clause 17; city zone map |
| 2 | The 2013 plan is the law; the fourth revision is shown only as a note | The revision is a draft whose public posting ended 9 Nov 2026 | regulations.md F1, F15 |
| 3 | Site data comes from the city's own map server, saved into the app | 99.5% of buildings have a real height there; OpenStreetMap had 4%; a live call could fail during testing | site-data.md; data/baked/meta.json |
| 4 | Three open-space rules disagree; we enforce the largest | The Bangkok ordinance, the national regulation and the plan each set a different base | regulations.md section 5 item 2 |
| 5 | Road width is pre-filled from the city register and editable | The register covers 91% of registered roads in the area; widths decide tower versus low-rise | data/baked/README.md |
| 6 | Fire lane does not count as planted ground, by default; a switch allows the other reading | The fire lane is a paved 6 m road; whether grass paving counts is unverified. Found by the independent review: without this, the largest design failed its own checklist | spec-review.md finding 1 |
| 7 | Height slope measured to the top floor plus a roof allowance (default 1.2 m); high-rise class measured to the roof deck | The two rules name different datums | regulations.md section 5 item 5 |
| 8 | With two roads, each point follows its nearest road, with the wider-road overrides of MR 55 clauses 45 and 46 | The clauses cover corner plots and parallel roads only | spec-review.md finding 6 |
| 9 | Frontage is the summed length of a chain of edges on one road | A traced curved soi would otherwise fail the 12 m test | spec-review.md finding 8 |
| 10 | "Road continues at this width to another public road" is shown as assumed | We have no data to test it | MR 33 clause 2 |
| 11 | A plot that straddles zones is refused | Splitting floor area by zone is out of scope for one zone done properly | SPEC.md |
| 12 | All side walls assumed to have openings | The safer reading; blank walls may sit closer | MR 55 clause 50 |
| 13 | Look: frosted glass and Thai colours, original to this app | Owner's direction, 7 Dec | chat |
| 14 | Palette: the Thai colours of the days of the week, one hue per rule family | Owner's pick from three drawn options; the four rule hues are the most distinct on light and dark maps | chat; SPEC.md section 10 |

| 15 | Second building type is the office | Its rules are verified in the legal text and differ visibly: 10% open space, 1 parking space per 60 sq m, and a size rule tied to road width or a station | risk-checks.md check 1 |
| 16 | Parking counts toward floor area, labelled as our reading | The plan counts every storey of every building and exempts only bonus public parking; no ruling found either way | risk-checks.md check 2 |
| 17 | On Soi 39 and the Soi 49 link, setbacks and the fire lane are measured from the planned 16 m road line; the frontage tests and the height slope keep today's width | The plan says the planned line is the road line for setbacks; whether it also moves the height reference is unverified, so we keep the cautious reading | risk-checks.md check 3; plan clause 36 |
| 18 | Facade rule enforced on towers; the slim tower gets a podium when it would otherwise stand more than 20 m back | Clause 53 binds every building on a public road; clauses 52(3) and 52(6) cover only buildings off a public road | risk-checks.md check 7a |
| 19 | Surrounding buildings come from the city's survey, with credit, although the city publishes no licence | Owner's call, 7 Dec, made with the measured alternative in hand: an openly licensed combination (Overture outlines, Google open heights) was built and scored against the city data. It is within 2.7 m for ordinary buildings but reads seven of the ten tallest towers as about 100 m. The city data is accurate everywhere. The site and README say plainly that no licence is published and that a real product would ask the department in writing | research/data-rights-audit.md; research/open-building-data.md |
| 20 | "No area-specific height limit found" is shown, never "none exists" | The city map server has no height or aviation layer; airport limits were not checked | risk-checks.md check 3 |
| 21 | A second geometry library (Clipper2) does the heavy cutting; the first (polygon-clipping) keeps the setback footprint and plate clean-up | Speed: a 30-corner plot went from about 1.2 s to about 0.12 s on a quiet machine. The 50 pinned plots are unchanged. On about 650 further plots, six differ: four by 1 sq m, one design by 1 sq m a floor (6 sq m in 29,988), one by 2 sq m. Both libraries approximate round corners with short segments, so neither is the exact answer; the difference is under 0.1% | engine speed pass, 7 Dec |
| 22 | Speed targets are asserted by their own command, `npm run perf`; the main suite asserts a ceiling ten times looser | A wall-clock target is only meaningful alone on a quiet machine; inside a parallel suite it failed for reasons unrelated to the code. Measured: 8 corners about 21 ms, 12 corners about 31 ms, 30 corners about 115 ms when quiet; about double under load | perf.test.ts |

**Corrections to our own research, kept on record**
- The rules research said MR 33 clause 7 bans dwellings below ground. A second-source check then said the clause is only about ventilation and drainage, and the rule was withdrawn. That check was wrong: it read the first paragraph and missed the second, which is the ban. A non-Claude model (OpenAI, through Codex) caught it on 8 Dec while re-deriving the rule list blind; the Thai text was then re-read and the rule restored. No number changed, because the tool never places dwellings below ground.
- The rules research attributed a wrong zone number to the research brief. The brief gave no such number; the line was corrected.
- The first spec let the largest design fail its own checklist (fire lane against planted share). The independent review caught it before any engine code was written.
- The engine said "the height slope" whenever anything other than the floor area cap stopped a building. An independent break test showed the real limit was usually open space, planting or the facade rule. Fixed, with the tester's plots as tests.
- A design could be offered while failing its own facade check, because the check ran before the plate was cleaned up. Found by the break test on a 12-corner plot. Fixed.
- A road width box showed 10.0 while the engine used 9.99. Found by the break test. Fixed.
- Three of four designs were nearly invisible on the map behind the see-through allowed space. Found by an independent design review looking at real screens. Fixed.
- Drawing a plot from the starting zoom made a 78-hectare plot. Found by the design review. Fixed.

Still weak: Royal Gazette originals not opened (the site blocks automated downloads); airport height limits not checked; Bangkok permit practice on parking in floor area and on grass paving in the fire lane not confirmed.
