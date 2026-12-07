// English names for the Thai road and station names in the BMA data, for map labels.
// Only patterns that are certain are translated; anything else keeps its Thai name.

const ROADS: Record<string, string> = {
  'ถนนสุขุมวิท': 'Sukhumvit Road',
  'ถนนอโศก': 'Asok Road',
  'ถนนอโศก-ดินแดง': 'Asok-Din Daeng Road',
  'ถนนเพชรบุรี': 'Phetchaburi Road',
  'ถนนเพชรบุรีตัดใหม่': 'New Phetchaburi Road',
  'ถนนรัชดาภิเษก': 'Ratchadaphisek Road',
};

const SOI_SERIES: [RegExp, string][] = [
  [/^(?:ถนน|ซอย)?\s*สุขุมวิ[ทม]\s*(\d+(?:\/\d+)?)$/, 'Sukhumvit Soi'],
  [/^(?:ซอย)?\s*ทองหล่อ\s*(\d+)$/, 'Thong Lo Soi'],
  [/^(?:ซอย)?\s*เพชรบุรี\s*(\d+(?:\/\d+)?)$/, 'Phetchaburi Soi'],
];

/** English name for a road, or null when the Thai name does not follow a known pattern. */
export function englishRoadName(thai: string | null): string | null {
  if (!thai) return null;
  // The bracket holds a local alias, e.g. "ถนนสุขุมวิท 39 (ซอยพร้อมพงษ์)".
  const base = thai.replace(/\s*\(.*\)\s*$/, '').trim();
  if (ROADS[base]) return ROADS[base];
  for (const [pattern, english] of SOI_SERIES) {
    const m = pattern.exec(base);
    if (m) return `${english} ${m[1]}`;
  }
  return null;
}

/** The road name to show in English sentences: the English name where known, else the Thai name. */
export function shownRoadName(thai: string | null): string | null {
  return englishRoadName(thai) ?? thai;
}

const THAI_DIGITS = '๐๑๒๓๔๕๖๗๘๙';

/** Thai numerals written as Latin digits, e.g. the plan road code ข๔๑ as ข41. */
export function latinDigits(text: string): string {
  return text.replace(/[๐-๙]/g, (d) => String(THAI_DIGITS.indexOf(d)));
}

const STATIONS: Record<string, string> = {
  'ทองหล่อ': 'Thong Lo',
  'พร้อมพงษ์': 'Phrom Phong',
  'สุขุมวิท': 'Sukhumvit',
  'เพชรบุรี': 'Phetchaburi',
  'อโศก': 'Asok',
  'มักกะสัน': 'Makkasan',
  'เอกมัย': 'Ekkamai',
  'นานา': 'Nana',
  'พระราม 9': 'Phra Ram 9',
  'ศูนย์การประชุมแห่งชาติสิริกิติ์': 'Queen Sirikit National Convention Centre',
};

/** English station name, or the Thai name without its "station" prefix. */
export function stationLabel(thai: string): string {
  const base = thai.replace(/^สถานี/, '').trim();
  return STATIONS[base] ?? base;
}
