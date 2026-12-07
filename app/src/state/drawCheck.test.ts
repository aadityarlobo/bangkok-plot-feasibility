import { describe, expect, it } from 'vitest';
import type { LngLat, ZoneFeature } from '../types';
import { makeProjection } from '../data/geo';
import { drawState, inZone } from './drawCheck';

const origin: LngLat = [100.57, 13.73];
const proj = makeProjection(origin);
const square = (half: number): LngLat[] => [proj.toLngLat([-half, -half]), proj.toLngLat([half, -half]), proj.toLngLat([half, half]), proj.toLngLat([-half, half])];
const zone: ZoneFeature = { code: 'ย.10-4', far: 8, osr: 4, polygons: [[square(500)]] };

describe('drawState', () => {
  it('asks to zoom in at city zoom and places no corners', () => {
    const s = drawState([], 14.6, zone);
    expect(s.canPlace).toBe(false);
    expect(s.text).toMatch(/Zoom in/);
    expect(s.blocked).not.toBeNull();
  });

  it('counts corners and blocks Finish under three', () => {
    expect(drawState(square(20).slice(0, 2), 17.5, zone)).toMatchObject({ text: 'Corner 3: tap the map', canPlace: true });
    expect(drawState(square(20).slice(0, 2), 17.5, zone).blocked).toMatch(/3 corners/);
  });

  it('allows Finish on a valid plot and shows its area to 0.1 sq m', () => {
    const s = drawState(square(20), 17.5, zone);
    expect(s.blocked).toBeNull();
    expect(s.text).toMatch(/^4 corners, 1,600\.0 sq m$/);
  });

  it('blocks a crossing outline, one outside the zone, and plots outside the size limits', () => {
    const [a, b, c, d] = square(20);
    expect(drawState([a, c, b, d], 17.5, zone).blocked).toMatch(/cross/);
    expect(drawState(square(600).map((p, i) => (i === 0 ? p : square(20)[i])), 17.5, zone).blocked).toMatch(/inside zone/);
    expect(drawState(square(4), 17.5, zone).blocked).toMatch(/at least 100 sq m/);
    expect(drawState(square(200), 17.5, zone).blocked).toMatch(/up to 100,000 sq m/);
  });

  it('knows the inside of the zone', () => {
    expect(inZone(origin, zone)).toBe(true);
    expect(inZone(proj.toLngLat([900, 0]), zone)).toBe(false);
  });
});
