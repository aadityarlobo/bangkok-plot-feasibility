// Live figures for the outline on screen: area, corner count, and whether it crosses itself.
// While the outline is invalid mid-edit, the last valid area stays available to show greyed.

import { useMemo, useState } from 'react';
import type { LngLat } from '../types';
import { bboxCentre, lngLatArea, makeProjection, ringSelfCrosses } from '../data/geo';
import { useCaseStore } from '../state/store';

export interface PlotFigures {
  corners: number;
  /** Area of the outline in sq m, or null with fewer than three corners. */
  area: number | null;
  crosses: boolean;
  lastValidArea: number | null;
}

function crossesItself(ring: readonly LngLat[]): boolean {
  if (ring.length < 4) return false;
  const proj = makeProjection(bboxCentre(ring));
  return ringSelfCrosses(ring.map(proj.toXY));
}

export function usePlotFigures(): PlotFigures {
  const drawing = useCaseStore((s) => s.drawing);
  const draft = useCaseStore((s) => s.draft);
  const plot = useCaseStore((s) => s.inputs.plot);
  const [lastValid, setLastValid] = useState<number | null>(null);
  const corners = drawing ? draft : plot;
  const figures = useMemo(() => {
    const ring = corners.map((c) => c.at);
    return { area: ring.length >= 3 ? lngLatArea(ring) : null, crosses: crossesItself(ring) };
  }, [corners]);
  // Remembered across renders by the "adjust state while rendering" pattern.
  const nextValid = figures.area === null ? null : figures.crosses ? lastValid : figures.area;
  if (nextValid !== lastValid) setLastValid(nextValid);
  return { corners: corners.length, ...figures, lastValidArea: nextValid };
}
