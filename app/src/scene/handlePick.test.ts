import { describe, expect, it } from 'vitest';
import { makeProjection } from '../data/geo';
import { cornerTakesPress, nearestHandle, placeAction } from './handlePick';

describe('placeAction', () => {
  const proj = makeProjection([100.57, 13.73]);
  const placed = [proj.toLngLat([0, 0]), proj.toLngLat([30, 0]), proj.toLngLat([30, 25])];

  it('ignores a press on the previous corner, rather than closing or adding', () => {
    expect(placeAction(proj.toLngLat([30.1, 25]), placed, 0.3)).toBe('ignore');
    expect(placeAction(proj.toLngLat([30, 0.2]), placed, 0.3)).toBe('ignore');
  });

  it('closes on the first corner from three corners on, and ignores it before', () => {
    expect(placeAction(proj.toLngLat([0.1, 0]), placed, 0.3)).toBe('close');
    expect(placeAction(proj.toLngLat([0.1, 0]), placed.slice(0, 2), 0.3)).toBe('ignore');
  });

  it('adds anywhere else', () => {
    expect(placeAction(proj.toLngLat([0, 25]), placed, 0.3)).toBe('add');
    expect(placeAction(proj.toLngLat([5, 5]), [], 0.3)).toBe('add');
  });
});

describe('cornerTakesPress', () => {
  it('while placing corners, only the first corner takes a press, and only from three corners on', () => {
    expect(cornerTakesPress(0, true, 2)).toBe(false);
    expect(cornerTakesPress(0, true, 3)).toBe(true);
    for (let i = 1; i < 7; i++) expect(cornerTakesPress(i, true, 7)).toBe(false);
  });

  it('on a finished plot every corner takes presses', () => {
    for (let i = 0; i < 5; i++) expect(cornerTakesPress(i, false, 5)).toBe(true);
  });
});

describe('nearestHandle', () => {
  it('gives an overlapping press to the nearer handle centre', () => {
    // Two corners 20 px apart: their 44 px areas overlap between x = 98 and x = 122.
    const spots = [
      { key: 'a', x: 100, y: 100 },
      { key: 'b', x: 120, y: 100 },
    ];
    expect(nearestHandle(108, 100, spots)).toBe('a');
    expect(nearestHandle(112, 100, spots)).toBe('b');
    // The later handle in the list (drawn on top) no longer wins by order alone.
    expect(nearestHandle(101, 95, [...spots].reverse())).toBe('a');
  });

  it('gives nothing outside every handle', () => {
    expect(nearestHandle(200, 200, [{ key: 'a', x: 100, y: 100 }])).toBeNull();
  });
});
