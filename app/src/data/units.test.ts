import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { formatRaiNganWah, toRaiNganWah } from './units';

describe('rai, ngan and square wah', () => {
  it('converts round figures', () => {
    expect(toRaiNganWah(1600)).toEqual({ rai: 1, ngan: 0, wah: 0 });
    expect(toRaiNganWah(400)).toEqual({ rai: 0, ngan: 1, wah: 0 });
    expect(toRaiNganWah(4)).toEqual({ rai: 0, ngan: 0, wah: 1 });
  });

  it('converts the worked example plot of 1,598.4 sq m', () => {
    expect(toRaiNganWah(1598.4)).toEqual({ rai: 0, ngan: 3, wah: 99.6 });
    expect(formatRaiNganWah(1598.4)).toBe('0 rai 3 ngan 99.6 sq wah');
  });

  it('never shows 100 wah or 4 ngan, and adds back up', () => {
    fc.assert(
      fc.property(fc.double({ min: 0, max: 200_000, noNaN: true }), (sqm) => {
        const r = toRaiNganWah(sqm);
        expect(r.wah).toBeLessThan(100);
        expect(r.ngan).toBeLessThan(4);
        expect(Math.abs(r.rai * 1600 + r.ngan * 400 + r.wah * 4 - sqm)).toBeLessThanOrEqual(0.2 + 1e-9);
      }),
    );
  });
});
