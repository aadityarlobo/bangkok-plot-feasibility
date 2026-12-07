// Which engine problems belong next to which input control.

import type { ProblemCode } from '../engine';

/** Problems about the outline itself, shown in the Plot section. */
export const PLOT_PROBLEMS: readonly ProblemCode[] = ['too-few-corners', 'bad-corner', 'edges-mismatch', 'corners-too-close', 'self-crossing', 'plot-too-small', 'plot-too-large', 'outside-zone', 'zone-data-mismatch', 'geometry-failed'];
export const EDGE_PROBLEMS: readonly ProblemCode[] = ['no-road-edge'];
export const ROAD_PROBLEMS: readonly ProblemCode[] = ['road-width-missing', 'road-width-out-of-range', 'road-width-conflict', 'planned-width-out-of-range'];
export const WATER_PROBLEMS: readonly ProblemCode[] = ['waterway-width-missing', 'waterway-width-out-of-range'];
