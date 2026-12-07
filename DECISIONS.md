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

Open, waiting on research/risk-checks.md: second building type; whether parking counts toward floor area; area-specific height limits; data licence; second source for each clause.
