// The strict check on every action the assistant sends: shapes, enums and the panels' own bounds.
import { describe, expect, it } from 'vitest';
import { checkAction, readReply } from './validate';

const ok = (raw: unknown) => {
  const c = checkAction(raw);
  if (!c.ok) throw new Error(`refused: ${c.why}`);
  return c.action;
};
const refused = (raw: unknown) => checkAction(raw).ok === false;

describe('checkAction', () => {
  it('accepts each action in its exact shape', () => {
    expect(ok({ type: 'building_type', value: 'office' })).toEqual({ type: 'building_type', value: 'office' });
    expect(ok({ type: 'floor_height', metres: 3.5 })).toEqual({ type: 'floor_height', metres: 3.5 });
    expect(ok({ type: 'bonus', percent: 10, route: 'water' })).toEqual({ type: 'bonus', percent: 10, route: 'water' });
    expect(ok({ type: 'road_sides', frontage: 20, depth: null })).toEqual({ type: 'road_sides', frontage: 20, depth: null });
    expect(ok({ type: 'road_width', road: 'R1', metres: 12 })).toEqual({ type: 'road_width', road: 'R1', metres: 12 });
    expect(ok({ type: 'edge_type', edge: 2, kind: 'neighbour' })).toEqual({ type: 'edge_type', edge: 2, kind: 'neighbour' });
    expect(ok({ type: 'choose_design', design: 'B' })).toEqual({ type: 'choose_design', design: 'B' });
    expect(ok({ type: 'compare', design: 'off' })).toEqual({ type: 'compare', design: 'off' });
    expect(ok({ type: 'view', value: '2d' })).toEqual({ type: 'view', value: '2d' });
    expect(ok({ type: 'theme', value: 'dark' })).toEqual({ type: 'theme', value: 'dark' });
    expect(ok({ type: 'load_example' })).toEqual({ type: 'load_example' });
    expect(ok({ type: 'clear_plot' })).toEqual({ type: 'clear_plot' });
  });

  it('turns rai, ngan and square wah into square metres', () => {
    expect(ok({ type: 'deed_area_thai', rai: 1, ngan: 2, wah: 30 })).toMatchObject({ type: 'deed_area', sqm: 2520 });
    expect(ok({ type: 'deed_area_thai', rai: 0, ngan: 0, wah: 74.4 })).toMatchObject({ sqm: 297.6 });
    expect(ok({ type: 'deed_area_sqm', sqm: 1897.64 })).toMatchObject({ type: 'deed_area', sqm: 1897.6 });
  });

  it('keeps to the bounds of the fields on screen', () => {
    expect(refused({ type: 'floor_height', metres: 2.7 })).toBe(true);
    expect(refused({ type: 'floor_height', metres: 4.6 })).toBe(true);
    expect(ok({ type: 'floor_height', metres: 4.5 })).toMatchObject({ metres: 4.5 });
    expect(ok({ type: 'floor_height', metres: 3.14 })).toMatchObject({ metres: 3.1 });
    expect(refused({ type: 'road_sides', frontage: 3, depth: null })).toBe(true);
    expect(refused({ type: 'road_sides', frontage: 1001, depth: null })).toBe(true);
    expect(refused({ type: 'road_sides', frontage: null, depth: null })).toBe(true);
    expect(refused({ type: 'road_width', road: 'R1', metres: 1 })).toBe(true);
    expect(refused({ type: 'road_width', road: 'R1', metres: 61 })).toBe(true);
    expect(refused({ type: 'deed_area_sqm', sqm: 0 })).toBe(true);
    expect(refused({ type: 'deed_area_sqm', sqm: 100001 })).toBe(true);
    expect(refused({ type: 'deed_area_thai', rai: 1, ngan: 4, wah: 0 })).toBe(true);
    expect(refused({ type: 'deed_area_thai', rai: 1.5, ngan: 0, wah: 0 })).toBe(true);
    expect(refused({ type: 'deed_area_thai', rai: 0, ngan: 0, wah: 100 })).toBe(true);
    expect(refused({ type: 'deed_area_thai', rai: 0, ngan: 0, wah: 0 })).toBe(true);
    expect(refused({ type: 'bonus', percent: 25, route: 'water' })).toBe(true);
    expect(refused({ type: 'edge_type', edge: 0, kind: 'road' })).toBe(true);
    expect(refused({ type: 'edge_type', edge: 1.5, kind: 'road' })).toBe(true);
  });

  it('refuses unknown types, extra or missing fields and wrong types', () => {
    expect(refused(null)).toBe(true);
    expect(refused('office')).toBe(true);
    expect(refused({ type: 'go_to_road', name: 'Soi 39' })).toBe(true);
    expect(refused({ type: 'building_type', value: 'hotel' })).toBe(true);
    expect(refused({ type: 'building_type', value: 'office', extra: 1 })).toBe(true);
    expect(refused({ type: 'floor_height' })).toBe(true);
    expect(refused({ type: 'floor_height', metres: '3.5' })).toBe(true);
    expect(refused({ type: 'floor_height', metres: Number.NaN })).toBe(true);
    expect(refused({ type: 'road_width', road: 'Sukhumvit', metres: 12 })).toBe(true);
    expect(refused({ type: 'choose_design', design: 'E' })).toBe(true);
    expect(refused({ type: 'theme', value: 'system' })).toBe(true);
    expect(refused({ type: 'load_example', plot: [] })).toBe(true);
    expect(refused({ type: '__proto__' })).toBe(true);
  });

  it('says what was not understood in plain words', () => {
    const c = checkAction({ type: 'floor_height', metres: 9 });
    expect(c).toEqual({ ok: false, why: 'a floor height of 9 m (2.8 to 4.5 m)' });
  });
});

describe('readReply', () => {
  it('reads the shape and keeps the reply as plain text', () => {
    expect(readReply({ actions: [], reply: '  Hello  ' })).toEqual({ actions: [], reply: 'Hello' });
    expect(readReply({ actions: [], reply: '""' })).toEqual({ actions: [], reply: '' });
    expect(readReply({ actions: 'x', reply: '' })).toBeNull();
    expect(readReply({ reply: '' })).toBeNull();
    expect(readReply(null)).toBeNull();
    expect(readReply({ actions: new Array(20).fill({}), reply: 'x'.repeat(900) })).toMatchObject({ reply: 'x'.repeat(600) });
    expect(readReply({ actions: new Array(20).fill({}), reply: '' })?.actions).toHaveLength(12);
  });
});
