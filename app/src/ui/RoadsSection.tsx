// The roads the plot faces: one legal width and one planned width per road, shared by all its edges.

import type { EdgeDetail } from '../data/resolve';
import { latinDigits } from '../data/placeNames';
import { formatOneDp } from '../data/units';
import { MODEL } from '../rules';
import { useCaseStore } from '../state/store';
import { NumberField } from './controls/NumberField';
import { ROAD_PROBLEMS } from './problemCodes';
import { ProblemNote } from './ProblemNote';
import { roadTitle } from './roadTitle';
import { useEdgeDetails } from './useEdgeDetails';

function widthHint(d: EdgeDetail): string {
  if (d.widthSource === 'register') return 'From the city road register.';
  if (d.widthSource === 'user') return d.registerWidth !== null ? `Typed. The register says ${formatOneDp(d.registerWidth)} m.` : 'Typed.';
  return 'The register has no width for this road.';
}

function plannedHint(d: EdgeDetail): string {
  if (d.plannedSource === 'plan') return `2013 plan, road ${latinDigits(d.planCode ?? '')}.`;
  if (d.plannedSource === 'user') return d.planWidth !== null ? `Typed. The 2013 plan gives ${formatOneDp(d.planWidth)} m.` : 'Typed.';
  return 'Only where the plan widens this road.';
}

function RoadRow({ d, edges }: { d: EdgeDetail; edges: number[] }) {
  const s = useCaseStore.getState;
  const key = d.roadKey ?? '';
  const thai = d.road?.name;
  const title = roadTitle(d);
  return (
    <li className="road-row">
      <div className="road-head">
        <span className="road-name">{title}</span>
        {thai && thai !== title ? <span className="road-thai" lang="th">{thai}</span> : null}
        <span className="road-edges">{d.edgesOnRoad === 1 ? '1 edge' : `${d.edgesOnRoad} edges`}</span>
      </div>
      <NumberField label="Legal width" value={d.width} min={MODEL.roadWidthMin} max={MODEL.roadWidthMax} step={0.1} decimals={1} unit="m" required onChange={(w) => s().setRoadWidth(key, w)} hint={widthHint(d)} />
      {d.widthSource === 'user' && d.registerWidth !== null ? (
        <button type="button" className="button is-quiet is-small" onClick={() => s().setRoadWidth(key, null)}>
          Use the register width
        </button>
      ) : null}
      <NumberField
        label="Planned width"
        value={d.plannedWidth}
        min={MODEL.roadWidthMin}
        max={MODEL.roadWidthMax}
        step={0.5}
        decimals={1}
        unit="m"
        clearable
        onChange={(w) => s().setPlannedWidth(key, w === null ? (d.planWidth !== null ? 0 : null) : w)}
        hint={plannedHint(d)}
      />
      {d.plannedSource === 'user' && d.planWidth !== null ? (
        <button type="button" className="button is-quiet is-small" onClick={() => s().setPlannedWidth(key, null)}>
          Use the plan width
        </button>
      ) : null}
      <ProblemNote codes={ROAD_PROBLEMS} edges={edges} />
    </li>
  );
}

export function RoadsSection() {
  const details = useEdgeDetails();
  const roads = new Map<string, EdgeDetail>();
  for (const d of details) if (d.kind === 'road' && d.roadKey && !roads.has(d.roadKey)) roads.set(d.roadKey, d);
  if (!roads.size) return null;
  return (
    <section className="section" aria-labelledby="roads-heading">
      <div className="section-head">
        <h2 id="roads-heading" className="section-title">{roads.size === 1 ? 'Road' : 'Roads'}</h2>
      </div>
      <ul className="road-list">
        {[...roads.values()].map((d) => (
          <RoadRow key={d.roadKey} d={d} edges={details.flatMap((e, i) => (e.roadKey === d.roadKey ? [i] : []))} />
        ))}
      </ul>
    </section>
  );
}
