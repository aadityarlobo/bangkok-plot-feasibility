import { describe, expect, it } from 'vitest';
import { MODEL } from '../rules';
import { readWidth } from './roadWidthEntry';

describe('the width typed into the result card', () => {
  it('reads metres to 0.1 m', () => {
    expect(readWidth('12')).toEqual({ ok: true, width: 12 });
    expect(readWidth(' 6,25 m')).toEqual({ ok: true, width: 6.3 });
  });
  it('refuses blanks, words and widths out of range, saying why', () => {
    expect(readWidth('')).toEqual({ ok: false, reason: 'Type the width in metres.' });
    expect(readWidth('wide')).toMatchObject({ ok: false });
    expect(readWidth(String(MODEL.roadWidthMax + 1))).toEqual({ ok: false, reason: `Between ${MODEL.roadWidthMin} and ${MODEL.roadWidthMax} m.` });
  });
});
