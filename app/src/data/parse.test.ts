import { describe, expect, it } from 'vitest';
import { DataError, parseBuildings, parseMeta, parseRoads, parseStations, parseZone } from './parse';

const square = [[[100.5, 13.7], [100.501, 13.7], [100.501, 13.701], [100.5, 13.701], [100.5, 13.7]]];

describe('parsers', () => {
  it('reads the zone as a single Feature', () => {
    const z = parseZone({ type: 'Feature', geometry: { type: 'Polygon', coordinates: square }, properties: { code: 'ย.10-4', far: 8, osr: 4 } });
    expect(z).toMatchObject({ code: 'ย.10-4', far: 8, osr: 4 });
    expect(z.polygons).toHaveLength(1);
  });

  it('refuses a file that is not GeoJSON', () => {
    expect(() => parseZone({ hello: 1 })).toThrow(DataError);
  });

  it('keys roads by layer, and keeps widths only for register roads', () => {
    const roads = parseRoads({
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', geometry: { type: 'LineString', coordinates: [[100.5, 13.7], [100.6, 13.7]] }, properties: { id: 7, name: 'ซอย', width: 12, surface: 8, layer: 'district', register: true } },
        { type: 'Feature', geometry: { type: 'LineString', coordinates: [[100.5, 13.7], [100.6, 13.7]] }, properties: { id: 7, name: null, width: 9, surface: null, layer: 'other', register: false } },
        { type: 'Feature', geometry: { type: 'Point', coordinates: [100.5, 13.7] }, properties: { id: 8 } },
      ],
    });
    expect(roads.map((r) => r.id)).toEqual(['district:7', 'basemap:7']);
    expect(roads[0].width).toBe(12);
    expect(roads[1].width).toBeNull();
  });

  it('splits multipolygon buildings and treats 0 height as unknown', () => {
    const b = parseBuildings({
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', geometry: { type: 'MultiPolygon', coordinates: [square, square] }, properties: { id: 1, h: 0 } },
        { type: 'Feature', geometry: { type: 'Polygon', coordinates: [[[1, 2]]] }, properties: { id: 2, h: 5 } },
      ],
    });
    expect(b).toHaveLength(2);
    expect(b[0].h).toBeNull();
  });

  it('reads stations and meta', () => {
    const s = parseStations({ type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [100.5, 13.7] }, properties: { name: 'สถานีอโศก', line: null } }] });
    expect(s[0].at).toEqual([100.5, 13.7]);
    const m = parseMeta({ fetched_at: '2026-12-07T11:38:48Z', counts: { buildings: { total: 3 }, roads: { total: 2 }, stations: 1 } });
    expect(m).toMatchObject({ fetchedAt: '2026-12-07T11:38:48Z', buildings: 3, roads: 2, stations: 1, sources: [], buildingsWithoutHeight: null });
  });
});
