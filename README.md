# Bangkok plot feasibility

A browser tool for one question: what can be built on this plot?

Draw a plot on a map of Sukhumvit Soi 23 to 53 (Bangkok zone ย.10-4), confirm the road it faces and pick a building type. The tool shows the rules that apply with their legal sources, the space a building may fill in 3D among the real neighbouring buildings, and designs that fit, each with a pass/fail checklist and a floor-by-floor area table.

It is a feasibility study, not a permit check.

## Run it

```
cd app
npm install
npm run data     # copies the site data into the app
npm run dev
```

`npm test` runs the 313 tests. `npm run perf` runs the timing targets on their own; they only mean something on a quiet machine.

## How it was built

1. Research first: the rules, with the Thai wording and clause numbers, and the data sources, each tested.
2. A spec with every rule, clash and edge case, reviewed by an independent reader before any code. It found 21 problems; all were fixed on paper.
3. The engine and the screen, built against the spec. Every legal number lives in one rule table.
4. An independent break test and an independent design review of the real screens, then one batch of fixes and one confirming check.

`DECISIONS.md` lists each judgment call and each mistake that the reviews caught.

## What is here

| Path | What it is |
|---|---|
| `SPEC.md` | The rules, the geometry, the edge cases and the architecture, written and independently reviewed before any code |
| `DECISIONS.md` | Each judgment call, its reason and its source |
| `research/regulations.md` | The Bangkok rules, with the Thai wording, clause numbers and how each was verified |
| `research/site-data.md` | Data sources tested for buildings, roads, zoning and stations |
| `research/spec-review.md` | The independent review of the spec (21 findings, all accepted) |
| `research/risk-checks.md` | Follow-up checks on open legal and data questions |
| `research/break-test.md` | The independent attempt to break the engine and the app |
| `research/design-review.md` | The independent review of the real screens |
| `research/confirm-review.md` | The confirming check after the fixes |
| `app/` | The tool: rule table, engine, map and panels |
| `research/data-rights-audit.md` | What the law and the publishers say about reusing the data |
| `research/open-building-data.md` | Open building datasets, measured against the city survey |
| `data/baked/` | The site data the app ships, with its own README |
| `scripts/bake-data.mjs` | Fetches and checks the site data for the zone |

## Sources and credit

- Law: Bangkok Comprehensive Plan B.E. 2556 (2013); Ministerial Regulations No. 33 and No. 55 under the Building Control Act; Bangkok Building Control Ordinance B.E. 2544. Details and links are in `research/regulations.md`.
- Site data (zone outline, building outlines and heights, road widths, stations): Bangkok Metropolitan Administration, Department of City Planning and Urban Development. The department publishes these layers on its public map server but states no reuse licence. They are used here for a non-commercial demonstration, with credit; a production version would request the data from the department in writing. An openly licensed alternative was built and measured against it: see `research/open-building-data.md`.
- Basemap: OpenFreeMap, OpenStreetMap contributors.
