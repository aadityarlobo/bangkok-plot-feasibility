// A plan of the plot drawn from the result: outline, road edges with the road and width used, the setback
// strips, the selected design's ground plate (in the design tint, as on the map), the ground left open
// inside the setbacks, a north arrow and a scale bar. Turned so the main road runs
// along the bottom. Colours come from classes in summary.css, so print can fix them to ink.

import type { Design, EngineResult } from '../engine';
import { planGeometry, planInput } from './view/drawings';

interface Props {
  result: EngineResult;
  design: Design | null;
  width?: number;
  height?: number;
}

export function PlanDrawing({ result, design, width = 332, height = 280 }: Props) {
  const input = planInput(result, design);
  const g = input ? planGeometry(input, width, height) : null;
  if (!g) return null;
  return (
    <svg className="drawing plan-drawing" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Plan of the plot with its road edges, setbacks and the design's ground floor">
      <path className="dw-setback" d={g.setbacks} fillRule="evenodd" />
      <path className="dw-plate" d={g.plate} fillRule="evenodd" />
      <path className="dw-outline" d={g.outline} />
      {g.roadEdges.map((d) => (
        <path key={d} className="dw-road" d={d} />
      ))}
      {g.labels.map((l, i) => (
        <text key={i} className={l.kind === 'road' ? 'dw-label is-road' : 'dw-label'} x={l.x} y={l.y} textAnchor="middle" dominantBaseline="middle" transform={`rotate(${l.angle.toFixed(1)} ${l.x.toFixed(1)} ${l.y.toFixed(1)})`}>
          {l.text}
        </text>
      ))}
      <g transform={`translate(${g.north.x} ${g.north.y}) rotate(${g.north.angle.toFixed(1)})`} className="dw-north">
        <path d="M0 -13 L6 7 L0 3 L-6 7 Z" />
        <text x="0" y="-17" textAnchor="middle" className="dw-label" transform={`rotate(${(-g.north.angle).toFixed(1)} 0 -17)`}>
          N
        </text>
      </g>
      <g className="dw-scale" transform={`translate(${g.scale.x} ${g.scale.y})`}>
        <path d={`M0 0H${g.scale.px.toFixed(1)}M0 -4V4M${g.scale.px.toFixed(1)} -4V4`} />
        <text x={g.scale.px + 6} y="4" className="dw-label">
          {g.scale.metres} m
        </text>
      </g>
      <g className="dw-key" transform="translate(12 18)">
        <rect className="dw-setback" width="12" height="9" y="-8" />
        <text x="16" y="0" className="dw-label is-key">Setbacks</text>
        <rect className="dw-plate" x="84" width="12" height="9" y="-8" />
        <text x="100" y="0" className="dw-label is-key">Ground floor</text>
        {g.plate ? (
          <>
            <rect className="dw-open" x="178" width="12" height="9" y="-8" />
            <text x="194" y="0" className="dw-label is-key">Left open</text>
          </>
        ) : null}
      </g>
    </svg>
  );
}
