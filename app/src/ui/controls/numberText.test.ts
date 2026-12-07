import { describe, expect, it } from 'vitest';
import { formatFieldValue, parseFieldText, stepValue } from './numberText';

describe('number field text', () => {
  it('shows exactly the value in use', () => {
    expect(formatFieldValue(9.99, 1)).toBe('9.99');
    expect(formatFieldValue(9.95, 1)).toBe('9.95');
    expect(formatFieldValue(17.99, 1)).toBe('17.99');
    expect(formatFieldValue(10, 1)).toBe('10.0');
    expect(formatFieldValue(12.5, 1)).toBe('12.5');
    expect(formatFieldValue(3.25, 1)).toBe('3.25');
    expect(formatFieldValue(75, 0)).toBe('75');
    expect(formatFieldValue(null, 1)).toBe('');
  });

  it('accepts plain decimals with at most two places', () => {
    expect(parseFieldText('9.99')).toEqual({ kind: 'ok', value: 9.99 });
    expect(parseFieldText(' 12 ')).toEqual({ kind: 'ok', value: 12 });
    expect(parseFieldText('12.')).toEqual({ kind: 'ok', value: 12 });
    expect(parseFieldText('.5')).toEqual({ kind: 'ok', value: 0.5 });
    expect(parseFieldText('')).toEqual({ kind: 'empty' });
  });

  it('refuses anything that is not a plain decimal', () => {
    for (const t of ['0x3', '1e2', '3,5', '1,000', '-2', '+2', '.', 'abc', '12..5', 'Infinity', '0b11']) {
      expect(parseFieldText(t).kind, t).toBe('bad');
    }
    expect(parseFieldText('9.999')).toEqual({ kind: 'bad', reason: 'Use at most two decimals.' });
  });

  it('steps within the range without float noise', () => {
    expect(stepValue(3.2, 1, 0.1, 2.8, 4.5)).toBe(3.3);
    expect(stepValue(4.5, 1, 0.1, 2.8, 4.5)).toBe(4.5);
    expect(stepValue(9.99, 1, 0.1, 2, 60)).toBe(10.1);
  });
});
