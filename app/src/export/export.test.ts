// The export: every format is parsed back here and checked against the engine. Floor areas from the written
// coordinates match the engine's plate areas, floors and elevations match, rings are closed and oriented,
// OBJ prisms are watertight with the right volume, IFC references all resolve, and output is deterministic.

import { describe, expect, it } from 'vitest';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DEFAULT_INPUTS, type CaseInputs, type LngLat, type SiteData } from '../types';
import { parseNeighbours, parseRoads, parseStations, parseZone } from '../data/parse';
import { resolveCase } from '../data/resolve';
import { evaluate, type Design, type EngineResult } from '../engine';
import { makeProjection } from '../engine/project';
import { EXAMPLE_POINTS } from '../ui/examplePlot';
import { decodeHash, inputsFromLink } from '../state/urlHash';
import { exportDesign, type ExportFormat } from '.';
import { STATUS_SENTENCE, TOOL_NAME } from './model';
import { triangulate } from './triangulate';

const baked = (name: string): unknown => JSON.parse(readFileSync(new URL(`../../../data/baked/${name}.json`, import.meta.url), 'utf8'));
const site: SiteData = {
  zone: parseZone(baked('zone')),
  neighbours: parseNeighbours(baked('neighbours')),
  roads: parseRoads(baked('roads')),
  buildings: [],
  stations: parseStations(baked('stations')),
};

const EXAMPLE_LINK = '#v=1&d=2026-12-07&g=bkk2556&p=1005769560,137364410;-392,3777;-3799,-103;-79,-2825;793,-1375&e=r@main:642=15^16;n;n;n;n&t=c&f=3.2&r=1.2&b=0&br=n&s=75&k=1&fl=0&u=60';

function fromLink(hash: string): EngineResult {
  const d = decodeHash(hash);
  if (!d?.ok) throw new Error('decode failed');
  return evaluate(resolveCase(inputsFromLink(d.link, site), site), site);
}

const centre: LngLat = [EXAMPLE_POINTS.reduce((s, p) => s + p[0], 0) / EXAMPLE_POINTS.length, EXAMPLE_POINTS.reduce((s, p) => s + p[1], 0) / EXAMPLE_POINTS.length];
const near = makeProjection(centre);

/** A plot drawn in metres about the example's centre, the first edge a road of the given width. */
function fromMetres(pts: [number, number][], roadWidth: number, extra: Partial<CaseInputs> = {}): EngineResult {
  const key = 'user:c0';
  const inputs: CaseInputs = {
    ...DEFAULT_INPUTS,
    ...extra,
    plot: pts.map((p, i) => ({ id: `c${i}`, at: near.toLngLat(p) })),
    edges: { c0: { kind: 'road', touched: true, roadKey: key } },
    roadWidths: { [key]: roadWidth },
    plannedWidths: {},
  };
  return evaluate(resolveCase(inputs, site), site);
}

/** The example result with design A's first floors replaced by a plate with two holes and a two-part plate. */
function withHolesAndParts(): EngineResult {
  const r = structuredClone(fromLink(EXAMPLE_LINK));
  const proj = makeProjection(r.origin as LngLat);
  const ll = (ring: [number, number][]): LngLat[] => ring.map((p) => proj.toLngLat(p));
  const sq = (x: number, y: number, w: number, h: number, ccw = true): [number, number][] => {
    const s: [number, number][] = [
      [x, y],
      [x + w, y],
      [x + w, y + h],
      [x, y + h],
    ];
    return ccw ? s : s.reverse();
  };
  const a = r.designs.find((d) => d.id === 'A') as Design;
  // Floor 1: a 24 x 20 plate with two 4 x 4 courtyards. Floor 2: two separate plates. Floor 3: an L with a hole, wound the wrong way.
  a.floors[0].polygons = [[ll(sq(-12, -10, 24, 20)), ll(sq(-8, -4, 4, 4, false)), ll(sq(3, 1, 4, 4, false))]];
  a.floors[0].area = 24 * 20 - 32;
  a.floors[1].polygons = [[ll(sq(-12, -10, 10, 20))], [ll(sq(2, -10, 10, 20))]];
  a.floors[1].area = 400;
  const L: [number, number][] = [
    [-12, -10],
    [-12, 10],
    [0, 10],
    [0, 0],
    [12, 0],
    [12, -10],
  ];
  a.floors[2].polygons = [[ll(L), ll(sq(-9, -7, 3, 3))]];
  a.floors[2].area = 240 + 120 - 9;
  return r;
}

// ---------- parsers ----------

type XY = [number, number];
const signed = (r: XY[]): number => r.reduce((s, a, i) => s + a[0] * r[(i + 1) % r.length][1] - r[(i + 1) % r.length][0] * a[1], 0) / 2;

interface Plate {
  level: number;
  base: number;
  top: number;
  area: number;
}

type Arg = string | number | null | Arg[] | { type: string; value: Arg[] };

function parseArgs(s: string): Arg[] {
  let i = 0;
  const value = (): Arg => {
    const c = s[i];
    if (c === '(') {
      i++;
      const out: Arg[] = [];
      while (s[i] !== ')') {
        out.push(value());
        if (s[i] === ',') i++;
      }
      i++;
      return out;
    }
    if (c === "'") {
      let str = '';
      i++;
      for (;;) {
        if (s[i] === "'" && s[i + 1] === "'") {
          str += "'";
          i += 2;
        } else if (s[i] === "'") {
          i++;
          break;
        } else str += s[i++];
      }
      return `'${str}`;
    }
    if (c === '$' || c === '*') {
      i++;
      return null;
    }
    const m = /^(#\d+|\.[A-Z_]+\.|[A-Z][A-Z0-9_]*|[-+0-9.Ee]+)/.exec(s.slice(i));
    if (!m) throw new Error(`bad STEP at ${s.slice(i, i + 20)}`);
    i += m[0].length;
    const tok = m[0];
    if (/^[A-Z]/.test(tok)) {
      const inner = value() as Arg[];
      return { type: tok, value: inner };
    }
    if (tok.startsWith('#') || tok.startsWith('.')) return tok;
    return Number(tok);
  };
  return value() as Arg[];
}

interface Entity {
  type: string;
  args: Arg[];
  raw: string;
}

function parseIfc(text: string): Map<string, Entity> {
  const map = new Map<string, Entity>();
  const data = text.slice(text.indexOf('DATA;') + 5, text.lastIndexOf('ENDSEC;'));
  for (const m of data.matchAll(/^(#\d+)=([A-Z0-9]+)(\(.*\));$/gm)) map.set(m[1], { type: m[2], args: parseArgs(m[3]), raw: m[3] });
  return map;
}

function ifcPlates(text: string): { plates: Plate[]; ents: Map<string, Entity> } {
  const ents = parseIfc(text);
  const get = (ref: Arg): Entity => {
    const e = ents.get(ref as string);
    if (!e) throw new Error(`dangling ${String(ref)}`);
    return e;
  };
  const zOf = (placementRef: Arg): number => {
    let z = 0;
    let ref: Arg = placementRef;
    while (ref) {
      const lp = get(ref);
      const ax = get(lp.args[1]);
      z += (get(ax.args[0]).args[0] as number[])[2] ?? 0;
      ref = lp.args[0];
    }
    return z;
  };
  const ringOf = (polyRef: Arg): XY[] => {
    const refs = get(polyRef).args[0] as string[];
    expect(refs[0]).toBe(refs[refs.length - 1]); // closed
    return refs.slice(0, -1).map((r) => get(r).args[0] as XY);
  };
  const storeyOfSpace = new Map<string, string>();
  for (const [, e] of ents) {
    if (e.type !== 'IFCRELAGGREGATES') continue;
    if (get(e.args[4]).type !== 'IFCBUILDINGSTOREY') continue;
    for (const s of e.args[5] as string[]) storeyOfSpace.set(s, e.args[4] as string);
  }
  const plates: Plate[] = [];
  for (const [id, e] of ents) {
    if (e.type !== 'IFCSPACE') continue;
    const storey = get(storeyOfSpace.get(id) as string);
    const level = Number(/Floor (\d+)/.exec(e.args[2] as string)?.[1]);
    const elevation = storey.args[9] as number;
    const base = zOf(e.args[5]);
    expect(base).toBeCloseTo(elevation, 6);
    const shape = get(e.args[6]);
    let area = 0;
    let depth = NaN;
    for (const repRef of shape.args[2] as string[]) {
      const rep = get(repRef);
      for (const item of rep.args[3] as string[]) {
        const solid = get(item);
        expect(solid.type).toBe('IFCEXTRUDEDAREASOLID');
        depth = solid.args[3] as number;
        const prof = get(solid.args[0]);
        const outer = ringOf(prof.args[2]);
        expect(signed(outer)).toBeGreaterThan(0);
        area += signed(outer);
        if (prof.type === 'IFCARBITRARYPROFILEDEFWITHVOIDS') {
          for (const h of prof.args[3] as string[]) {
            const hole = ringOf(h);
            expect(signed(hole)).toBeLessThan(0);
            area += signed(hole);
          }
        } else expect(prof.type).toBe('IFCARBITRARYCLOSEDPROFILEDEF');
      }
    }
    plates.push({ level, base, top: base + depth, area });
  }
  return { plates: plates.sort((a, b) => a.level - b.level), ents };
}

function dxfPairs(text: string): [number, string][] {
  const ls = text.split('\n');
  const out: [number, string][] = [];
  for (let i = 0; i + 1 < ls.length; i += 2) out.push([Number(ls[i].trim()), ls[i + 1]]);
  return out;
}

interface Lw {
  layer: string;
  elevation: number;
  closed: boolean;
  ring: XY[];
}

function dxfPolylines(text: string): { lws: Lw[]; layers: string[]; texts: string[]; insunits: number } {
  const pairs = dxfPairs(text);
  const lws: Lw[] = [];
  const layers: string[] = [];
  const texts: string[] = [];
  let insunits = -1;
  for (let i = 0; i < pairs.length; i++) {
    const [c, v] = pairs[i];
    if (c === 9 && v === '$INSUNITS') insunits = Number(pairs[i + 1][1]);
    if (c !== 0) continue;
    let j = i + 1;
    const body: [number, string][] = [];
    while (j < pairs.length && pairs[j][0] !== 0) body.push(pairs[j++]);
    if (v === 'LAYER') layers.push(body.find((p) => p[0] === 2)?.[1] ?? '');
    if (v === 'TEXT') texts.push(body.find((p) => p[0] === 1)?.[1] ?? '');
    if (v === 'LWPOLYLINE') {
      const ring: XY[] = [];
      const xs = body.filter((p) => p[0] === 10).map((p) => Number(p[1]));
      const ys = body.filter((p) => p[0] === 20).map((p) => Number(p[1]));
      xs.forEach((x, k) => ring.push([x, ys[k]]));
      const n = Number(body.find((p) => p[0] === 90)?.[1]);
      expect(ring.length).toBe(n);
      lws.push({ layer: body.find((p) => p[0] === 8)?.[1] ?? '', elevation: Number(body.find((p) => p[0] === 38)?.[1] ?? 0), closed: (Number(body.find((p) => p[0] === 70)?.[1]) & 1) === 1, ring });
    }
  }
  return { lws, layers, texts, insunits };
}

interface ObjMesh {
  name: string;
  faces: number[][];
}

function parseObj(text: string): { verts: [number, number, number][]; objects: ObjMesh[]; lines: Map<string, number[][]> } {
  const verts: [number, number, number][] = [];
  const objects: ObjMesh[] = [];
  const lines = new Map<string, number[][]>();
  let cur: ObjMesh | null = null;
  for (const line of text.split('\n')) {
    const t = line.split(' ');
    if (t[0] === 'v') verts.push([Number(t[1]), Number(t[2]), Number(t[3])]);
    else if (t[0] === 'o') {
      cur = { name: t[1], faces: [] };
      objects.push(cur);
    } else if (t[0] === 'f' && cur) cur.faces.push(t.slice(1).map((x) => Number(x) - 1));
    else if (t[0] === 'l' && cur) lines.set(cur.name, [...(lines.get(cur.name) ?? []), t.slice(1).map((x) => Number(x) - 1)]);
  }
  return { verts, objects, lines };
}

// ---------- checks ----------

function enginePlates(d: Design): Plate[] {
  return d.floors.map((f) => ({ level: f.level, base: f.base, top: f.top, area: f.area }));
}

function samePlates(got: Plate[], d: Design): void {
  const want = enginePlates(d);
  expect(got.length).toBe(d.floorsCount);
  expect(got.length).toBe(want.length);
  got.forEach((g, k) => {
    expect(g.level).toBe(want[k].level);
    expect(g.base).toBeCloseTo(want[k].base, 6);
    expect(g.top).toBeCloseTo(want[k].top, 6);
    expect(Math.abs(g.area - want[k].area), `floor ${g.level}: ${g.area} vs ${want[k].area}`).toBeLessThanOrEqual(0.5);
  });
}

/** Printable 7-bit ASCII plus newlines, as a STEP file must be. */
const isAscii = (s: string): boolean => [...s].every((ch) => ch === '\n' || (ch >= ' ' && ch <= '~'));

function checkIfc(r: EngineResult, d: Design): void {
  const f = exportDesign(r, d.id, 'ifc', { preparedOn: '2026-12-08', link: 'https://example.test/#v=1' });
  expect(f.filename).toBe(`plot-feasibility-design-${d.id}.ifc`);
  expect(f.text.startsWith('ISO-10303-21;')).toBe(true);
  expect(f.text).toContain("FILE_SCHEMA(('IFC4'));");
  expect(isAscii(f.text)).toBe(true);
  const { plates, ents } = ifcPlates(f.text);
  samePlates(plates, d);
  // Every reference resolves; GlobalIds are well formed and unique.
  for (const [, e] of ents) for (const m of e.raw.matchAll(/#\d+/g)) expect(ents.has(m[0]), `${m[0]} dangles`).toBe(true);
  const guids = [...ents.values()].filter((e) => typeof e.args[0] === 'string' && /^'[0-3][0-9A-Za-z_$]{21}$/.test(e.args[0] as string)).map((e) => e.args[0]);
  const rooted = [...ents.values()].filter((e) => /^(IFCPROJECT|IFCSITE|IFCBUILDING|IFCBUILDINGSTOREY|IFCSPACE|IFCANNOTATION|IFCVIRTUALELEMENT|IFCREL|IFCPROPERTYSET|IFCELEMENTQUANTITY)/.test(e.type));
  expect(guids.length).toBe(rooted.length);
  expect(new Set(guids).size).toBe(guids.length);
  const storeys = [...ents.values()].filter((e) => e.type === 'IFCBUILDINGSTOREY');
  expect(storeys.length).toBe(d.floorsCount);
  const siteE = [...ents.values()].find((e) => e.type === 'IFCSITE') as Entity;
  expect((siteE.args[9] as number[]).length).toBe(4);
  for (const s of [TOOL_NAME, STATUS_SENTENCE, 'https://example.test/#v=1', '2026-12-08']) expect(f.text).toContain(s);
}

function checkDxf(r: EngineResult, d: Design): void {
  const f = exportDesign(r, d.id, 'dxf', { preparedOn: '2026-12-08' });
  expect(f.filename).toBe(`plot-feasibility-design-${d.id}.dxf`);
  const { lws, layers, texts, insunits } = dxfPolylines(f.text);
  expect(insunits).toBe(6);
  expect(f.text).toContain('AC1015');
  const pad = Math.max(2, String(d.floorsCount).length);
  const floorLayers = d.floors.map((fl) => `FLOOR-${String(fl.level).padStart(pad, '0')}`);
  for (const l of ['PLOT', 'SETBACK-LINE', 'INFO', ...floorLayers]) expect(layers).toContain(l);
  for (const lw of lws) {
    expect(lw.closed).toBe(true);
    expect(layers).toContain(lw.layer);
  }
  const plates: Plate[] = d.floors.map((fl, k) => {
    const mine = lws.filter((lw) => lw.layer === floorLayers[k]);
    expect(mine.length).toBeGreaterThan(0);
    for (const lw of mine) expect(lw.elevation).toBeCloseTo(fl.base, 6);
    return { level: fl.level, base: mine[0].elevation, top: fl.top, area: mine.reduce((s, lw) => s + signed(lw.ring), 0) };
  });
  samePlates(plates, d);
  const plot = lws.filter((lw) => lw.layer === 'PLOT');
  expect(plot.length).toBe(1);
  expect(Math.abs(signed(plot[0].ring) - (r.plot?.area ?? 0))).toBeLessThan(0.06);
  expect(plot[0].ring[0]).toEqual([0, 0]);
  const all = texts.join(' ');
  for (const s of [TOOL_NAME, STATUS_SENTENCE, 'Floor area ratio', 'Plot area']) expect(all).toContain(s);
}

function checkObj(r: EngineResult, d: Design): void {
  const f = exportDesign(r, d.id, 'obj');
  const { verts, objects, lines } = parseObj(f.text);
  const floors = objects.filter((o) => o.name.startsWith('floor_'));
  expect(floors.length).toBe(d.floorsCount);
  const plates: Plate[] = floors.map((o, k) => {
    const fl = d.floors[k];
    expect(o.name).toBe(`floor_${String(fl.level).padStart(Math.max(2, String(d.floorsCount).length), '0')}`);
    // Watertight and consistently wound: every directed edge once, and its reverse once.
    const directed = new Map<string, number>();
    let volume = 0;
    let capArea = 0;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const face of o.faces) {
      expect(face.length).toBe(3);
      for (let i = 0; i < 3; i++) {
        const key = `${face[i]}>${face[(i + 1) % 3]}`;
        directed.set(key, (directed.get(key) ?? 0) + 1);
      }
      const [a, b, c] = face.map((i) => verts[i]);
      volume += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
      for (const v of [a, b, c]) {
        minZ = Math.min(minZ, v[2]);
        maxZ = Math.max(maxZ, v[2]);
      }
      if (a[2] === b[2] && b[2] === c[2] && a[2] === fl.top) {
        const t = ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2;
        expect(t).toBeGreaterThanOrEqual(-1e-9); // top caps face up
        capArea += t;
      }
    }
    for (const [key, n] of directed) {
      expect(n, `edge ${key} used ${n} times`).toBe(1);
      const [x, y] = key.split('>');
      expect(directed.get(`${y}>${x}`), `edge ${key} has no partner`).toBe(1);
    }
    const expected = fl.area * (fl.top - fl.base);
    expect(volume).toBeGreaterThan(0); // outward normals
    expect(Math.abs(volume - expected) / expected).toBeLessThan(0.005);
    return { level: fl.level, base: minZ, top: maxZ, area: capArea };
  });
  samePlates(plates, d);
  expect(lines.get('plot')?.length).toBe(1);
  const plotLine = lines.get('plot')?.[0] ?? [];
  expect(plotLine[0]).toBe(plotLine[plotLine.length - 1]);
  expect(f.text).toContain(STATUS_SENTENCE);
}

const offered = (r: EngineResult): Design[] => r.designs.filter((d) => d.available && d.floors.length > 0);

function checkAll(r: EngineResult): Design[] {
  expect(r.status).toBe('ok');
  const ds = offered(r);
  expect(ds.length).toBeGreaterThan(0);
  for (const d of ds) {
    checkIfc(r, d);
    checkDxf(r, d);
    checkObj(r, d);
  }
  return ds;
}

// ---------- tests ----------

describe('exportDesign', () => {
  const example = fromLink(EXAMPLE_LINK);

  it('the example case: design A is 14,997 sq m over 21 floors, 67.2 m, and every design parses back to the engine', () => {
    const a = example.designs.find((d) => d.id === 'A') as Design;
    expect(a.floorArea).toBe(14997);
    expect(a.floorsCount).toBe(21);
    expect(a.height.roofDeck).toBe(67.2);
    const ds = checkAll(example);
    expect(ds.some((d) => d.track === 'lowrise')).toBe(true);
    const ifc = exportDesign(example, 'A', 'ifc', { preparedOn: '2026-12-08', link: `https://plot.example${EXAMPLE_LINK}` }).text;
    for (const s of ['14,997 sq m', 'Floors: 21', '67.2 m', a.name, 'IFCAREAMEASURE(14997.)', 'IFCINTEGER(21)']) expect(ifc).toContain(s);
  });

  it('an L-shaped plot', () => {
    const r = fromMetres(
      [
        [-30, -25],
        [25, -25],
        [25, 0],
        [0, 0],
        [0, 30],
        [-30, 30],
      ],
      16,
    );
    checkAll(r);
  });

  it('a small plot on a narrow road: low-rise designs only', () => {
    const r = fromMetres(
      [
        [-12, -15],
        [12, -15],
        [12, 18],
        [-12, 18],
      ],
      8,
      { floorHeight: 3.5 },
    );
    const ds = checkAll(r);
    expect(ds.length).toBeGreaterThan(0);
    expect(ds.every((d) => d.track === 'lowrise')).toBe(true);
  });

  it('floors with holes and several parts come through in every format', () => {
    const r = withHolesAndParts();
    const a = r.designs.find((d) => d.id === 'A') as Design;
    checkIfc(r, a);
    checkDxf(r, a);
    checkObj(r, a);
    const ifc = exportDesign(r, 'A', 'ifc').text;
    expect(ifc).toContain('IFCARBITRARYPROFILEDEFWITHVOIDS');
    const dxf = dxfPolylines(exportDesign(r, 'A', 'dxf').text);
    expect(dxf.lws.filter((l) => l.layer === 'FLOOR-01').length).toBe(3);
    expect(dxf.lws.filter((l) => l.layer === 'FLOOR-02').length).toBe(2);
  });

  it('is deterministic: the same result and meta give byte-identical files', () => {
    const meta = { preparedOn: '2026-12-08', link: 'https://plot.example/#x' };
    for (const fmt of ['ifc', 'dxf', 'obj'] as ExportFormat[]) {
      const a = exportDesign(example, 'A', fmt, meta);
      const b = exportDesign(fromLink(EXAMPLE_LINK), 'A', fmt, { ...meta });
      expect(b.text).toBe(a.text);
    }
    // A different design gives different GlobalIds.
    const ga = /IFCPROJECT\('([^']+)'/.exec(exportDesign(example, 'A', 'ifc', meta).text)?.[1];
    const gb = /IFCPROJECT\('([^']+)'/.exec(exportDesign(example, 'B', 'ifc', meta).text)?.[1];
    expect(ga).not.toBe(gb);
  });

  it('takes the design name from the result and escapes it', () => {
    const r = structuredClone(example);
    const b = r.designs.find((d) => d.id === 'B') as Design;
    b.name = "Côté's slim tower";
    const ifc = exportDesign(r, 'B', 'ifc');
    expect(ifc.filename).toBe('plot-feasibility-design-B.ifc');
    expect(ifc.text).toContain("C\\X2\\00F4\\X0\\t\\X2\\00E9\\X0\\''s slim tower");
    expect(isAscii(ifc.text)).toBe(true);
    expect(exportDesign(r, 'B', 'dxf').text).toContain('C\\U+00F4t\\U+00E9');
    expect(exportDesign(r, 'B', 'obj').text).toContain("Côté's slim tower");
  });

  it('refuses an invalid result or a design that was not built', () => {
    const r = structuredClone(example);
    expect(() => exportDesign(r, 'Z', 'ifc')).toThrow(/no design Z/);
    (r.designs.find((d) => d.id === 'D') as Design).available = false;
    expect(() => exportDesign(r, 'D', 'obj')).toThrow(/could not be built/);
    expect(() => exportDesign({ ...r, status: 'invalid' }, 'A', 'dxf')).toThrow();
  });

  it('triangulates a polygon with holes without overlap', () => {
    const part: XY[][] = [
      [
        [0, 0],
        [10, 0],
        [10, 10],
        [5, 6],
        [0, 10],
      ],
      [
        [2, 2],
        [2, 4],
        [4, 4],
        [4, 2],
      ],
      [
        [6, 1],
        [6, 3],
        [8, 3],
        [8, 1],
      ],
    ];
    const pts = part.flat();
    const tris = triangulate(part);
    const area = part.reduce((s, r) => s + signed(r), 0);
    const sumAbs = tris.reduce((s, [a, b, c]) => s + Math.abs(signed([pts[a], pts[b], pts[c]])), 0);
    expect(sumAbs).toBeCloseTo(area, 9);
    expect(tris.length).toBe(pts.length + 2 * (part.length - 1) - 2);
  });

  // Writes the example's files for the outside readers (ifcopenshell, ezdxf) when asked.
  it.runIf(Boolean(process.env.EXPORT_SAMPLE_DIR))('writes sample files', () => {
    const dir = process.env.EXPORT_SAMPLE_DIR as string;
    mkdirSync(dir, { recursive: true });
    const meta = { preparedOn: '2026-12-08', link: `https://plot.example/${EXAMPLE_LINK}` };
    for (const fmt of ['ifc', 'dxf', 'obj'] as ExportFormat[]) {
      const f = exportDesign(example, 'A', fmt, meta);
      writeFileSync(join(dir, f.filename), f.text);
    }
    const h = exportDesign(withHolesAndParts(), 'A', 'ifc', meta);
    writeFileSync(join(dir, 'holes-' + h.filename), h.text);
    writeFileSync(join(dir, 'holes-plot-feasibility-design-A.dxf'), exportDesign(withHolesAndParts(), 'A', 'dxf', meta).text);
    writeFileSync(join(dir, 'engine-areas.json'), JSON.stringify(example.designs.find((d) => d.id === 'A')?.floors.map((fl) => fl.area)));
  });
});
