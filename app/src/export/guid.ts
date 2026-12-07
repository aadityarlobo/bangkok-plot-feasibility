// Deterministic IFC GlobalIds: a 128-bit hash of the file's content and a per-object key, written in the
// 22-character IFC base-64 form. The same content always gives the same ids, so exports are byte-identical.

const CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$';

/** cyrb128: four 32-bit lanes. Not cryptographic; only needs to spread well. */
export function hash128(text: string): [number, number, number, number] {
  let h1 = 1779033703;
  let h2 = 3144134277;
  let h3 = 1013904242;
  let h4 = 2773480762;
  for (let i = 0; i < text.length; i++) {
    const k = text.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  h1 ^= h2 ^ h3 ^ h4;
  h2 ^= h1;
  h3 ^= h1;
  h4 ^= h1;
  return [h1 >>> 0, h2 >>> 0, h3 >>> 0, h4 >>> 0];
}

/** The 128 bits as an IFC GlobalId: 2 bits in the first character, then 21 characters of 6 bits. */
export function ifcGuid(text: string): string {
  const [a, b, c, d] = hash128(text);
  let n = (BigInt(a) << 96n) | (BigInt(b) << 64n) | (BigInt(c) << 32n) | BigInt(d);
  const out: string[] = [];
  for (let i = 0; i < 22; i++) {
    out.push(CHARS[Number(n & 63n)]);
    n >>= 6n;
  }
  return out.reverse().join('');
}
