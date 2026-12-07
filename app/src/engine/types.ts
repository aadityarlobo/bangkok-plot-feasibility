// Engine result types. Plain serialisable data: every number shown on screen is already rounded
// (areas to whole sq m, heights to 0.1 m, lengths and setbacks to 0.01 m, ratios to 2 decimals),
// and every polygon is WGS84 [longitude, latitude] rings: outer ring first, then holes, not closed.

import type { EngineInput, LngLat, StationFeature } from '../types';
import type { RuleFamily, Verification } from '../rules';

export type LngLatRing = LngLat[];
/** Outer ring then holes. */
export type LngLatPolygon = LngLatRing[];
export type LngLatMulti = LngLatPolygon[];

export type TrackId = 'tower' | 'lowrise';
export type DesignId = 'A' | 'B' | 'C' | 'D';

export type ProblemCode =
  | 'too-few-corners'
  | 'bad-corner'
  | 'edges-mismatch'
  | 'corners-too-close'
  | 'self-crossing'
  | 'plot-too-small'
  | 'plot-too-large'
  | 'outside-zone'
  | 'zone-data-mismatch'
  | 'no-road-edge'
  | 'road-width-missing'
  | 'road-width-out-of-range'
  | 'road-width-conflict'
  | 'planned-width-out-of-range'
  | 'waterway-width-missing'
  | 'waterway-width-out-of-range'
  | 'input-out-of-range'
  | 'bonus-route-missing'
  | 'geometry-failed';

/** A reason the plot cannot be evaluated. Any problem makes status 'invalid'. */
export interface Problem {
  code: ProblemCode;
  message: string;
  edgeIndex?: number;
}

/** Something true about a valid result that the user should read. */
export interface Note {
  code: string;
  message: string;
}

export interface Figure {
  text: string;
  number: number | null;
  unit: string | null;
}

export interface RuleRow {
  ruleId: string;
  family: RuleFamily;
  label: string;
  /** Which track the row belongs to, or null for both. */
  track: TrackId | null;
  required: Figure;
  valueUsed: Figure;
  binding: boolean;
  document: string;
  clause: string;
  thai: string | null;
  english: string;
  url: string;
  verification: Verification;
  /** True for rows that inform but do not limit the building. */
  informative: boolean;
}

export interface EdgeFacts {
  /** Index in the input order: edge i runs from plot[i] to plot[i + 1]. */
  index: number;
  length: number;
  kind: 'road' | 'neighbour' | 'waterway';
  roadKey: string | null;
  roadName: string | null;
  width: number | null;
  plannedWidth: number | null;
}

export interface Frontage {
  roadKey: string;
  roadName: string | null;
  width: number;
  edgeIndices: number[];
  length: number;
}

export interface PlotFacts {
  area: number;
  rai: number;
  ngan: number;
  /** Square wah, one decimal. */
  wah: number;
  /** "rai-ngan-wah", e.g. "0-3-99.6". */
  raiNganWah: string;
  perimeter: number;
  edges: EdgeFacts[];
  frontages: Frontage[];
}

export interface EdgeSetback {
  edgeIndex: number;
  distance: number;
  ruleIds: string[];
}

export interface Slice {
  level: number;
  base: number;
  top: number;
  /** Every piece at this level (opened). */
  polygons: LngLatMulti;
  area: number;
}

export type HeightMode = 'single' | 'wider' | 'nearest';

export interface TrackResult {
  id: TrackId;
  allowed: boolean;
  reasons: string[];
  setbacks: EdgeSetback[];
  /** Low-rise setbacks depend on the building's height; these are for this height (null for the tower track). */
  setbacksForHeight: number | null;
  footprint: LngLatMulti;
  footprintArea: number;
  footprintPieces: number;
  slices: Slice[];
  /** The coverage-limited ground plate (after open space and planted share). */
  groundPlate: LngLatPolygon | null;
  groundPlateArea: number | null;
  /** Floor area cap for this track, whole sq m. */
  cap: number;
  /** Where the fill design reaches the cap, or null when the slope or the plate stops it first. */
  capLevel: { level: number; height: number } | null;
  heightMode: HeightMode | null;
  /** Allowed height at the road setback line, per road, before the roof allowance. */
  heightAtSetbackLine: { roadKey: string; roadName: string | null; height: number }[];
  /** Rule ids that limit this track's building. */
  binding: string[];
}

export interface LevelRegion {
  level: number;
  polygons: LngLatMulti;
}

/** What each rule family removed, for drawing. */
export interface Attribution {
  track: TrackId;
  /** Setback strips at ground. */
  setback: LngLatMulti;
  /** Per level, the part of the buildable footprint above the height slope. */
  height: LevelRegion[];
  /** Per level, the floor area the cap leaves unbuilt (inside the coverage-limited plate). */
  area: LevelRegion[];
  /** Ground inside the buildable footprint kept open for open space and planting. */
  open: LngLatMulti;
}

export interface FloorRow {
  level: number;
  base: number;
  top: number;
  polygons: LngLatMulti;
  area: number;
  runningTotal: number;
}

export interface CheckRow {
  ruleId: string;
  label: string;
  required: string;
  provided: string;
  /** null for informative rows. */
  pass: boolean | null;
  note: string;
}

export interface Design {
  id: DesignId;
  name: string;
  track: TrackId;
  /** False when the design could not be built; reasons say why. */
  available: boolean;
  /** True when every pass/fail row passes. Offered designs are available and valid. */
  valid: boolean;
  reasons: string[];
  pushed: { floorsDelta: number; plateScale: number } | null;
  floors: FloorRow[];
  floorsCount: number;
  floorArea: number;
  far: number;
  height: { roofDeck: number; withRoof: number };
  highRise: boolean;
  extraLarge: boolean;
  classLabel: string;
  groundCoverage: number;
  openRequired: number;
  openProvided: number;
  plantedRequired: number;
  plantedProvided: number;
  fireLane: LngLatMulti | null;
  /** Null for building types without dwelling units. */
  units: number | null;
  parkingSpaces: number;
  parkingArea: number;
  /** Sellable (condominium) or lettable (office) floor area. */
  saleableArea: number;
  saleableWord: string;
  podiumFloors: number;
  /** What stopped the design: the floor area cap, or the height (slope, minimum plate, or 23 m for low-rise); null for D and pushes. */
  limit: 'cap' | 'height' | null;
  checklist: CheckRow[];
  notes: string[];
}

export interface EngineResult {
  status: 'ok' | 'invalid';
  problems: Problem[];
  notes: Note[];
  input: EngineInput;
  /** Origin of the local projection, kept so push can rebuild the same frame. */
  origin: LngLat | null;
  /** Stations used for the office station rule, kept so push re-checks with the same data. */
  stations: StationFeature[];
  plot: PlotFacts | null;
  rules: RuleRow[];
  tracks: Record<TrackId, TrackResult> | null;
  attribution: Attribution | null;
  designs: Design[];
}

export interface PushRequest {
  floorsDelta: number;
  /** Linear scale of every plate about the ground plate's centroid, 0.6 to 1.1. */
  plateScale: number;
}
