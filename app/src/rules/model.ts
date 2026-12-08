// Modelling parameters. These are not legal numbers: they come from SPEC.md (the build spec) or are
// geometric tolerances. They live here, next to the rule table, so the engine holds no bare numbers.

export const MODEL = {
  /** SPEC 5: plot area limits, sq m. */
  minPlotArea: 100,
  maxPlotArea: 100000,
  /** SPEC 5 / 15.A.1: corners closer than this are merged (the UI merges on release). */
  mergeDistance: 0.3,
  /** SPEC 15.C.1: a frontage chain turns by at most this many degrees between edges. */
  chainTurnDeg: 30,
  /** SPEC 15.D.1 and 15.E.3: road far boundaries and setback strips are extended this far, m. */
  roadExtension: 100,
  /** SPEC 15.D.3: roads within this many degrees count as parallel. */
  parallelToleranceDeg: 15,
  /** SPEC 15.E.4: every plate is opened by this radius (no part narrower than twice it), m. */
  openingRadius: 4,
  /** Low-rise plates are opened by this radius (no part narrower than 4 m): an assumption, the width of one
   *  Bangkok shophouse bay; no legal minimum was found (DECISIONS 62). The tower keeps 8 m. */
  openingRadiusLowrise: 2,
  /** Mitred growth limit in multiples of the radius; sharper corners are bevelled. */
  miterLimit: 2,
  /** SPEC 15.E.4: pieces smaller than this are dropped, sq m. */
  minPieceArea: 1,
  /** SPEC 15.E.4: minimum plate, sq m. */
  minPlateTower: 300,
  minPlateLowrise: 80,
  /** SPEC 15.E.5: coordinates snapped to this grid before clipping, m. */
  snap: 0.001,
  /** Segments of a full circle; circumscribed, so area error is under 0.1% (see buffer.test.ts). */
  circleSegments: 64,
  /** Plates are simplified by this much before opening or insetting (the result is still cut to the plate), m.
   *  The 8 m minimum width is a clean-up rule, so it is applied to within this tolerance. */
  simplifyTolerance: 0.25,
  /** Facade: an edge faces the road when its outward normal is within this angle of the road, degrees. */
  facadeNormalToleranceDeg: 45,
  /** Sample spacing along road edges for the per-point nearest-road split, m. */
  nearestRoadSampleSpacing: 2,
  /** SPEC 15.G (D, 9 Dec): D keeps at least max(this share of the plot, the required open space + the extra share of the plot) open. */
  openDesignPlotShare: 0.4,
  openDesignExtraShare: 0.1,
  /** SPEC 15.H: parking area per space inside floor area, sq m (rule of thumb, not legal). */
  parkingAreaPerSpace: 30,
  /**
   * Useful floor depth (SPEC 15.H, DECISIONS 53): the farthest a sellable room may be from an outside wall, m.
   * An assumption from design guidance, not law. Condominium: NSW Apartment Design Guide (2015), objective 4D-2,
   * design criterion 2: in open plan layouts "the maximum habitable room depth is 8m from a window". Office:
   * British Council for Offices, Guide to Specification (2014), deep plan offices, window to core 6 to 12 m.
   */
  usefulDepth: { condo: 8, office: 14 },
  usefulDepthMin: 5,
  usefulDepthMax: 20,
  /** SPEC 3 / 15.A.4: input ranges. */
  roadWidthMin: 2,
  roadWidthMax: 60,
  waterWidthMax: 500,
  floorHeightMin: 2.8,
  floorHeightMax: 4.5,
  roofAllowanceMin: 0,
  roofAllowanceMax: 6,
  sellableMin: 0.5,
  sellableMax: 0.9,
  avgUnitMin: 25,
  avgUnitMax: 200,
  /** SPEC 16.1: station distance between these values is marked "close to the limit", m. */
  stationNearBand: 50,
  /** SPEC 6: plate scale range for a pushed design (linear). */
  plateScaleMin: 0.6,
  plateScaleMax: 1.1,
  /** Safety cap on the number of levels computed for the envelope. */
  maxLevels: 300,
  /** Tolerance for small numeric comparisons, m. */
  checkTolerance: 0.001,
  /** Distance checks on finished plates (setbacks, fire lane, slope height): several 1 mm snaps can add up, m. */
  geometryTolerance: 0.005,
  /** A plate counts as above the slope only with at least this much area above it (shown as 0 sq m below it), sq m. */
  slopeAreaTolerance: 0.5,
} as const;
