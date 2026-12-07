// Types for the rule table. The engine reads every legal number from data typed here.

export type RuleFamily = 'setback' | 'height' | 'area' | 'open' | 'use' | 'frontage' | 'parking';

/**
 * How the rule's text was checked. 'legal text' = read in the Gazette or official copy;
 * 'legal text, two sources' = numbers matched in two independent copies (risk-checks.md check 5);
 * 'secondary copy' = one compilation only; 'not verified' = no text read.
 */
export type Verification = 'legal text' | 'legal text, two sources' | 'secondary copy' | 'not verified';

export interface RuleSource {
  /** Document name in English. */
  document: string;
  clause: string;
  /** A short quote of the Thai text, or null when the research did not transcribe one. */
  thai: string | null;
  /** English translation of the Thai quote, or a plain paraphrase when there is no quote. */
  english: string;
  url: string;
}

export interface RuleEntry<P extends Record<string, number> = Record<string, number>> {
  id: string;
  family: RuleFamily;
  /** Short label for lists. */
  label: string;
  /** Plain statement of the rule. */
  statement: string;
  source: RuleSource;
  verification: Verification;
  /** The rule's own numbers. Zone and building-type numbers live in ZONES and BUILDING_TYPES. */
  params: P;
}

/** Numbers that come from the zone (Plan 2556, clause 17 for ย.10). */
export interface ZoneParams {
  code: string;
  planVersion: string;
  /** Floor area ratio cap (Z-FAR). */
  far: number;
  /** Open space as a share of floor area (Z-OSR). */
  osr: number;
  /** Planted, permeable share of the open space (Z-GREEN). */
  plantedShare: number;
  /** Largest total floor area bonus as a share of FAR (Z-BONUS, clause 57). */
  bonusCeiling: number;
  /** Bonus step in percent offered by the input (5, 10, 15, 20). */
  bonusStepPct: number;
}

/** Use condition on size: above areaThreshold the building needs the road or the station. */
export interface SizeUseCondition {
  ruleId: string;
  areaThreshold: number;
  minRoadWidth: number;
  minFrontage: number;
  stationRadius: number;
}

/** Numbers that depend on the building type. A second type is a second object of this shape. */
export interface BuildingTypeParams {
  /** B-OPEN-HR: open space share of the plot for high-rise or extra-large buildings. */
  openPlotShareHighRise: number;
  /** B-OPEN-BKK: open space share of the plot for any building of this type in Bangkok. */
  openPlotShareBangkok: number;
  /** B-OPEN-55: open space share of the largest floor. */
  openLargestFloorShare: number;
  /** P-PARK: one space per this much floor area (the larger count of the per-use and large-building rules). */
  parkingAreaPerSpace: number;
  /** P-PARK: dwelling units at least this size need parkingPerUnit spaces each; null when the type has no units. */
  parkingUnitMinSize: number | null;
  parkingPerUnit: number | null;
}

export interface BuildingTypeEntry {
  id: 'condo' | 'office';
  label: string;
  /** Whether the type has dwelling units (unit count, average unit size). */
  hasUnits: boolean;
  /** Word for the saleable part of the floor area: 'sellable' or 'lettable'. */
  saleableWord: string;
  /** Rule id of the zone use rule for this type. */
  useRuleId: string;
  /** Size-dependent use condition in this zone, or null when the type is allowed at any size. */
  sizeCondition: SizeUseCondition | null;
  /** Rule ids whose shares change with the type (for the rules list). */
  params: BuildingTypeParams;
}
