// The four rule buttons that make one rule family's effect large on the map, and what the map shows.
// With a family on, the panel says in figures what the map draws; for the height slope it adds a section.

import type { MapShow } from '../state/results';
import { shownDesign, useResultsStore } from '../state/results';
import { Segmented } from './controls/Segmented';
import { SectionDrawing } from './SectionDrawing';
import { area, FAMILY_LABEL, FAMILY_MAP_TEXT, MAP_FAMILIES, metres1, type MapFamily } from './view/model';
import { fmtInt } from '../engine/round';
import type { Design, EngineResult } from '../engine';

const SHOW: { value: MapShow; label: string }[] = [
  { value: 'both', label: 'Both' },
  { value: 'space', label: 'Allowed space' },
  { value: 'design', label: 'Design' },
];

/** The four rule buttons; used in the panel, and pinned at the top of the phone sheet. */
export function RuleChips() {
  const family = useResultsStore((s) => s.family);
  const hasResult = useResultsStore((s) => s.result?.tracks != null);
  const toggle = useResultsStore((s) => s.toggleFamily);
  return (
    <div className="legend" role="group" aria-label="Show on the map what a rule removes">
      {MAP_FAMILIES.map((f) => (
        <button key={f} type="button" className="legend-item" data-rule={f} aria-pressed={family === f} disabled={!hasResult} onClick={() => toggle(f)}>
          <span className="legend-swatch" aria-hidden="true" />
          {FAMILY_LABEL[f]}
        </button>
      ))}
    </div>
  );
}

/** Figures behind what the map draws for a family, from the engine result. */
function focusFacts(f: MapFamily, result: EngineResult, design: Design): string[] {
  const track = result.tracks?.[design.track];
  if (!track) return [];
  switch (f) {
    case 'setback':
      return [`The setbacks leave a buildable footprint of ${area(track.footprintArea)}.`];
    case 'height':
      return track.heightAtSetbackLine.map((h) => `Allowed at the setback line${track.heightAtSetbackLine.length > 1 && h.roadName ? ` on ${h.roadName}` : ''}: ${metres1(h.height)}.`);
    case 'area':
      return [
        track.capLevel
          ? `Floor area cap ${area(track.cap)}, reached at floor ${fmtInt(track.capLevel.level)} (${metres1(track.capLevel.height)}).`
          : `Floor area cap ${area(track.cap)}; design ${design.id} stops at ${area(design.floorArea)}.`,
      ];
    case 'open': {
      const o = (design as Partial<Design>).openSpace;
      return o
        ? [`Required ${area(o.required)} (${o.basisLabel}); design ${design.id} keeps ${area(o.provided)}.`]
        : [`Required ${area(design.openRequired)}; design ${design.id} keeps ${area(design.openProvided)}.`];
    }
  }
}

export function RuleFocus({ chips = true }: { chips?: boolean }) {
  const result = useResultsStore((s) => s.result);
  const selected = useResultsStore((s) => s.selected);
  const pushed = useResultsStore((s) => s.pushed);
  const family = useResultsStore((s) => s.family);
  const mapShow = useResultsStore((s) => s.mapShow);
  const setMapShow = useResultsStore((s) => s.setMapShow);
  if (!result?.tracks) return null;
  const design = shownDesign({ result, selected, pushed });
  const f = family && (MAP_FAMILIES as readonly string[]).includes(family) ? (family as MapFamily) : null;
  return (
    <section className="section" aria-labelledby="map-heading">
      <div className="section-head">
        <h2 id="map-heading" className="section-title">On the map</h2>
      </div>
      {chips ? <RuleChips /> : null}
      <p className="field-hint" aria-live="polite">
        {f ? FAMILY_MAP_TEXT[f] : 'Pick a colour to see on the map what that rule removes.'}
      </p>
      {f && design ? (
        <div className="focus-facts num">
          {focusFacts(f, result, design).map((t, i) => (
            <p key={i}>{t}</p>
          ))}
          {f === 'height' ? <SectionDrawing result={result} design={design} compact /> : null}
        </div>
      ) : null}
      <Segmented<MapShow> legend="The map shows" value={mapShow} options={SHOW} onChange={setMapShow} />
    </section>
  );
}
