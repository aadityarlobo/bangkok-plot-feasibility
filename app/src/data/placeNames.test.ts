import { describe, expect, it } from 'vitest';
import { englishRoadName, latinDigits, shownRoadName, stationLabel } from './placeNames';

describe('road names', () => {
  it('translates the Sukhumvit soi series and named roads', () => {
    expect(englishRoadName('ถนนสุขุมวิท 39 (ซอยพร้อมพงษ์)')).toBe('Sukhumvit Soi 39');
    expect(englishRoadName('ซอยสุขุมวิท49/9 (อมร3)')).toBe('Sukhumvit Soi 49/9');
    expect(englishRoadName('ถนนสุขุมวิท')).toBe('Sukhumvit Road');
    expect(englishRoadName('ซอยทองหล่อ 11')).toBe('Thong Lo Soi 11');
  });

  it('leaves unknown names alone', () => {
    expect(englishRoadName('ซอยแยกซอยสุขุมวิท 33')).toBeNull();
    expect(englishRoadName('ซอยสุขุมวิท 21 เชื่อมสุขุมวิท 23')).toBeNull();
    expect(englishRoadName(null)).toBeNull();
  });
});

describe('station names', () => {
  it('translates known stations and strips the prefix otherwise', () => {
    expect(stationLabel('สถานีพร้อมพงษ์')).toBe('Phrom Phong');
    expect(stationLabel('สถานีใหม่')).toBe('ใหม่');
  });
});

describe('shown names and codes', () => {
  it('falls back to the Thai name and writes plan codes with Latin digits', () => {
    expect(shownRoadName('ถนนสุขุมวิท 49 (ซอยกลาง)')).toBe('Sukhumvit Soi 49');
    expect(shownRoadName('ซอยแยกซอยสุขุมวิท 33')).toBe('ซอยแยกซอยสุขุมวิท 33');
    expect(shownRoadName(null)).toBeNull();
    expect(latinDigits('ข๔๑')).toBe('ข41');
    expect(latinDigits('ข๓๘ and 12')).toBe('ข38 and 12');
  });
});
