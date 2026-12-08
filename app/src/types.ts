// Shared input types. The engine, the store, the scene and the panels all import from here.
// See SPEC.md sections 3, 9 and 15. Engine result types live in src/engine/types.ts.

/** [longitude, latitude] in WGS84. */
export type LngLat = [number, number];

export type BuildingType = 'condo' | 'office';

/** 'auto' lets the tool decide from the road data until the user touches the edge. */
export type EdgeKind = 'auto' | 'road' | 'neighbour' | 'waterway';

export type BonusPct = 0 | 5 | 10 | 15 | 20;
export type BonusRoute = 'none' | 'affordable' | 'water' | 'green';

/** What each design aims for: the most floor area the rules allow (the default), or the most sellable area. */
export type Aim = 'floorArea' | 'sellable';

/** A plot corner with a stable id, so edge settings survive inserting and deleting corners. */
export interface Corner {
  id: string;
  at: LngLat;
}

/** Settings for the edge that starts at a corner and runs to the next corner. Keyed by the start corner's id. */
export interface EdgeInput {
  kind: EdgeKind;
  /** True once the user has set this edge by hand; auto-detection never changes a touched edge. */
  touched: boolean;
  /** Key of the road this edge faces (register road id, or 'user:<corner id>' when unmatched). */
  roadKey?: string | null;
  /** Waterway width in metres, for waterway edges. */
  waterWidth?: number;
}

/** What the user has set. Stored in the URL. */
export interface CaseInputs {
  /** Plot corners in order, not closed (the first corner is not repeated). */
  plot: Corner[];
  /** Edge settings keyed by start corner id. */
  edges: Record<string, EdgeInput>;
  /** Legal road-reserve width in metres typed by the user, per road key. Overrides the register. One width per road. */
  roadWidths: Record<string, number>;
  /** Planned road-reserve width in metres per road key, where the plan widens the road. Overrides the built-in list. */
  plannedWidths: Record<string, number>;
  buildingType: BuildingType;
  /** Floor-to-floor height in metres, 2.8 to 4.5. */
  floorHeight: number;
  /** Height of parapet and roof structures above the top floor, 0 to 6 m. Counts for the height slope only. */
  roofAllowance: number;
  bonusPct: BonusPct;
  bonusRoute: BonusRoute;
  /** Share of floor area that is sellable, 0.5 to 0.9. */
  sellableShare: number;
  /** Whether parking counts toward floor area. */
  countParking: boolean;
  /** Judgment-call switch: whether the paved fire lane may count toward the planted share. */
  fireLanePlanted: boolean;
  /** Average unit size in sq m, 25 to 200. Used for the unit and parking counts only. */
  avgUnit: number;
  /** What each design aims for. */
  aim: Aim;
  /** Farthest a sellable room may be from an outside wall, m; null for the building type's default. */
  usefulDepth: number | null;
}

export const DEFAULT_INPUTS: CaseInputs = {
  plot: [],
  edges: {},
  roadWidths: {},
  plannedWidths: {},
  buildingType: 'condo',
  floorHeight: 3.2,
  roofAllowance: 1.2,
  bonusPct: 0,
  bonusRoute: 'none',
  sellableShare: 0.75,
  countParking: true,
  fireLanePlanted: false,
  avgUnit: 60,
  aim: 'floorArea',
  usefulDepth: null,
};

/** An edge after auto-detection and register lookup. This is what the engine receives. */
export interface ResolvedEdge {
  kind: 'road' | 'neighbour' | 'waterway';
  /** Edges with the same roadKey face the same road. Null for neighbour and waterway edges. */
  roadKey: string | null;
  roadName: string | null;
  /** Road-reserve width (road edges) or waterway width (waterway edges) in metres. Null when unknown. */
  width: number | null;
  widthSource: 'register' | 'user' | null;
  /** Planned road-reserve width in metres where the plan widens this road (for example 16), else null. */
  plannedWidth: number | null;
}

/** Fully resolved input for one evaluation. Plain data; safe to post to a worker. */
export interface EngineInput {
  /** Plot corners in order, not closed. */
  plot: LngLat[];
  /** edges[i] runs from plot[i] to plot[(i + 1) % n]. */
  edges: ResolvedEdge[];
  buildingType: BuildingType;
  floorHeight: number;
  roofAllowance: number;
  bonusPct: BonusPct;
  bonusRoute: BonusRoute;
  sellableShare: number;
  countParking: boolean;
  fireLanePlanted: boolean;
  avgUnit: number;
  /** Absent means 'floorArea' (inputs made before the aim existed). */
  aim?: Aim;
  /** Absent or null means the building type's default (MODEL.usefulDepth). */
  usefulDepth?: number | null;
}

/** The part of the site data the engine needs. */
export interface EngineSite {
  zone: ZoneFeature;
  neighbours: ZoneFeature[];
  /** Rail stations, for the 500 m rule on large offices. Points, not platform edges. */
  stations: StationFeature[];
}

/** Baked site data, loaded once from public/data. See data/baked/README.md. */
export interface RoadFeature {
  id: string;
  name: string | null;
  /** Legal road-reserve width in metres, or null when the register has none. */
  width: number | null;
  surface: number | null;
  layer: 'main' | 'district' | 'other';
  /** False for base-map centrelines the road register does not cover. */
  register: boolean;
  /** Centreline, one or more line strings. */
  lines: LngLat[][];
}

export interface BuildingFeature {
  id: number;
  /** Height in metres, or null when unknown. */
  h: number | null;
  /** Outer ring then holes. */
  rings: LngLat[][];
}

export interface ZoneFeature {
  code: string;
  far: number;
  osr: number;
  /** Polygons: each is an outer ring then holes. */
  polygons: LngLat[][][];
}

export interface StationFeature {
  name: string;
  line: string | null;
  at: LngLat;
}

export interface SiteData {
  zone: ZoneFeature;
  neighbours: ZoneFeature[];
  roads: RoadFeature[];
  buildings: BuildingFeature[];
  stations: StationFeature[];
}
