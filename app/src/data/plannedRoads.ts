// Roads the 2013 Bangkok Comprehensive Plan widens inside zone ย.10-4 (plan road projects, BMA layer
// GI_Platform/BMAGI_Planing/MapServer/4). Source: research/risk-checks.md, check 3, row "Road projects, line":
// ข๓๘ runs along Sukhumvit Soi 39 and ข๔๑ along Sukhumvit Soi 49, both with a planned 16 m right-of-way.
// Matched by the Thai road name in roads.json; the alias in brackets is ignored.

export interface PlannedRoad {
  /** Plan project code. */
  code: string;
  /** Matches the road's Thai name in roads.json. */
  name: RegExp;
  /** Planned right-of-way, metres. */
  width: number;
}

export const PLANNED_ROADS: readonly PlannedRoad[] = [
  { code: 'ข๓๘', name: /^(?:ถนน|ซอย)?\s*สุขุมวิท\s*39(?:\s*\(.*\))?$/, width: 16 },
  { code: 'ข๔๑', name: /^(?:ถนน|ซอย)?\s*สุขุมวิท\s*49(?:\s*\(.*\))?$/, width: 16 },
];

/** The plan's widening for a road, by its Thai name, if any. */
export function plannedRoadFor(name: string | null): PlannedRoad | null {
  if (!name) return null;
  return PLANNED_ROADS.find((p) => p.name.test(name.trim())) ?? null;
}
