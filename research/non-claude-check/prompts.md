# Prompts used (8 Dec 2026, second run)

Each prompt was followed by the full text of the files named in it, pasted in. Codex ran in an empty temporary folder.

## Pass 1

```
You are checking a Bangkok building rule table, independently. The only project files you may use are the two below, pasted in full: research/regulations.md and research/risk-checks.md. You have not been given app/ code, SPEC.md or DECISIONS.md and must not ask for them. Do not try to open any local file. You may search the web to confirm or correct the law.

Task: for (a) a condominium and (b) an office building on a plot in Bangkok land use zone ย.10-4 (high-density residential, Bangkok Comprehensive Plan B.E. 2556), derive EVERY rule that limits what can be built: floor area ratio, open space, planted area, bonuses, use permissions and their road/frontage/station conditions, high-rise and extra-large building thresholds, frontage and access road conditions, setbacks (road, side, rear, high-rise, waterways), fire lanes, height limits (road slope and others), facade/opening rules, basement rules, parking, and anything else.

For each rule give, in a table: a short name; the number(s); what it is measured from (plot area, total floor area, road centre line, road edge, platform edge, roof deck, etc.); the legal source with clause number (Plan clause, Ministerial Regulation number and clause, Bangkok Building Control Ordinance B.E. 2544 clause); when it applies (condo, office, high-rise, extra-large, road width bands, etc.). Quote the Thai text where it settles a reading. Mark anything you think the files get wrong or leave unclear, and say what your web checks confirmed or contradicted, with URLs. Be complete and precise. Plain English. Do not modify any file.


```

## Pass 3

```
You are checking a Bangkok building rule table by working one example by hand. The only files you may use are the four below, pasted in full: research/regulations.md, research/risk-checks.md, app/src/rules/table.ts, app/src/rules/types.ts. You have not been given the engine (app/src/engine/), any tests, SPEC.md or DECISIONS.md and must not ask for them. Do not try to open any local file, and run no code; work by hand.

The plot: a 40 m by 50 m rectangle in Bangkok zone ย.10-4. Its 40 m side lies on a 12 m wide public road (right-of-way 12 m, no planned widening). The other three sides adjoin neighbouring private land. No waterway, no corner, no station nearby. Building: a condominium, floor-to-floor height 3.2 m, no floor area bonus.

Work out by hand, showing each step and naming the rule id and legal clause used:
1. Plot area and the floor area cap (sq m).
2. The open space needed under every open-space rule (plan 4% of floor area at the cap; Bangkok ordinance and MR 33 shares of the plot; MR 55 share of the largest floor), which one governs, and the planted (permeable) area needed.
3. Whether the building can be high-rise (23 m or more) and/or extra-large (10,000 sq m or more), and what conditions that rests on.
4. The setbacks from each edge (front/road, both sides, rear) for a high-rise, and for a low-rise under 23 m, and the buildable footprint inside the setbacks.
5. The height limit set by the road (the slope rule): the formula, and the height allowed at the front setback line, at 10, 20 and 30 m behind the road line, and at the rear setback line.
6. How many full floors of the footprint fit under the slope at the front setback line, and whether floor area cap, slope or open space binds for a simple tower. Say what you assume about roof thickness.
7. Anything in the table you think is wrong or ambiguous for this case.
Give a final summary table of every number. Plain English.


```

## Pass 2

```
You are ruling on differences between an independent list of Bangkok building rules (pass 1, written by you in an earlier session without seeing the code) and a project's rule table and engine. Everything you may use is pasted below in full: the list of differences, research/regulations.md, research/risk-checks.md, the pass 1 list, app/src/rules/table.ts, app/src/rules/types.ts, and the source files of app/src/engine/ (tests not included), to judge effects. You have not been given SPEC.md or DECISIONS.md and must not ask for them. Do not try to open any local file and run no code. You may search the web to check the law.

For each difference D1 to D14 give: a one-line verdict (table right / pass 1 right / both partly / cannot tell), the reasoning with the Thai text or clause where it settles it, and the effect on a design (which engine number changes, and whether the tool is too permissive or too strict). End with a short table: id, verdict, effect, severity (changes a result the tool shows / informative only). Plain English. Do not modify any file.


```

The differences given to pass 2 are in pass2-differences.md.
