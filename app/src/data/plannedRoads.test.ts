import { describe, expect, it } from 'vitest';
import { plannedRoadFor } from './plannedRoads';

describe('planned roads', () => {
  it('matches Soi 39 and Soi 49 by their Thai names, not their side lanes', () => {
    expect(plannedRoadFor('ถนนสุขุมวิท 39 (ซอยพร้อมพงษ์)')?.code).toBe('ข๓๘');
    expect(plannedRoadFor('ถนนสุขุมวิท 49 (ซอยกลาง)')?.code).toBe('ข๔๑');
    expect(plannedRoadFor('สุขุมวิท 49/11')).toBeNull();
    expect(plannedRoadFor('ถนนสุขุมวิท 39/1')).toBeNull();
    expect(plannedRoadFor(null)).toBeNull();
  });
});
