// A section square to the main road, drawn from the result: the road and its far side, the 2 to 1 height
// slope rising from the far side, the setback line, the design floor by floor, and the heights. Used in the
// right panel when the height slope is selected (compact) and in the printed summary.

import type { Design, EngineResult } from '../engine';
import { sectionGeometry, sectionInput } from './view/drawings';

interface Props {
  result: EngineResult;
  design: Design;
  compact?: boolean;
}

export function SectionDrawing({ result, design, compact = false }: Props) {
  const src = sectionInput(result, design);
  if (!src) return null;
  const g = sectionGeometry(src.input, 332, compact ? 240 : 290, src.roadLabel);
  return (
    <svg
      className={`drawing section-drawing${compact ? ' is-compact' : ''}`}
      viewBox={`0 0 ${g.width} ${g.height}`}
      role="img"
      aria-label={`Section across the road: ${g.labels.slice(0, 3).map((l) => l.text).join('; ')}`}
    >
      <rect className="dw-road-band" x={g.road.x0} y={g.groundY} width={g.road.x1 - g.road.x0} height={6} />
      <path className="dw-ground" d={`M0 ${g.groundY}H${g.width}`} />
      {g.floors.map((f, i) => (
        <rect key={i} className="dw-floor" x={f.x} y={f.y} width={f.w} height={f.h} />
      ))}
      <path className="dw-setline" d={`M${g.setbackX} ${g.groundY}V${g.limitMark.y - 6}`} />
      <path className="dw-slope" d={`M${g.slope.x1} ${g.slope.y1}L${g.slope.x2} ${g.slope.y2}`} />
      {g.leaders.map((l, i) => (
        <path key={i} className="dw-leader" d={`M${l.x1.toFixed(1)} ${l.y1.toFixed(1)}L${l.x2.toFixed(1)} ${l.y2.toFixed(1)}`} />
      ))}
      <circle className="dw-limit" cx={g.limitMark.x} cy={g.limitMark.y} r="3.5" />
      <path className="dw-tick" d={`M${g.slope.x1} ${g.groundY - 5}V${g.groundY + 22}`} />
      <g className="dw-scale" transform={`translate(${g.scale.x} ${g.scale.y})`}>
        <path d={`M0 0H${g.scale.px.toFixed(1)}M0 -4V4M${g.scale.px.toFixed(1)} -4V4`} />
        <text x={g.scale.px} y="-7" textAnchor="end" className="dw-label is-muted">
          {g.scale.metres} m
        </text>
      </g>
      {g.labels.map((l, i) => (
        <text key={i} className={`dw-label is-${l.tone}`} x={l.x} y={l.y} textAnchor={l.anchor}>
          {l.text}
        </text>
      ))}
    </svg>
  );
}
