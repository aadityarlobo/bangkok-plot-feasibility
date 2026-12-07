// DXF R2000 (AC1015) ASCII writer: plain closed LWPOLYLINEs on layers named in words, each floor outline at
// its floor's elevation (group 38), holes as their own closed outlines on the same layer, and the figures as
// TEXT on layer INFO. Units are metres ($INSUNITS 6). Holds the tables, block records and root dictionary an
// R2000 reader expects; no layouts beyond the defaults a reader creates.

import { STATUS_SENTENCE, TOOL_NAME, num, type ExportModel, type Part, type XY } from './model';

/** DXF text: anything outside printable ASCII as \U+XXXX. */
export function dxfText(s: string): string {
  let out = '';
  for (const ch of s) {
    const cp = ch.codePointAt(0) ?? 0;
    out += cp >= 32 && cp <= 126 ? ch : `\\U+${cp.toString(16).toUpperCase().padStart(4, '0')}`;
  }
  return out;
}

interface LayerDef {
  name: string;
  color: number;
}

class Dxf {
  out: string[] = [];
  private h = 0x20;
  handle(): string {
    this.h += 1;
    return this.h.toString(16).toUpperCase();
  }
  get seed(): string {
    return (this.h + 1).toString(16).toUpperCase();
  }
  pair(code: number, value: string | number): void {
    this.out.push(String(code), String(value));
  }
  pairs(...xs: [number, string | number][]): void {
    for (const [c, v] of xs) this.pair(c, v);
  }
}

const f = (x: number): string => {
  const s = num(x);
  return s.includes('.') ? s : `${s}.0`;
};

export function writeDxf(model: ExportModel): string {
  const pad = Math.max(2, String(model.floors.length).length);
  const floorLayer = (level: number): string => `FLOOR-${String(level).padStart(pad, '0')}`;
  const layers: LayerDef[] = [
    { name: '0', color: 7 },
    { name: 'PLOT', color: 7 },
    { name: 'SETBACK-LINE', color: 1 },
    ...model.floors.map((fl) => ({ name: floorLayer(fl.level), color: 5 })),
    { name: 'PLANTED', color: 3 },
    { name: 'FIRE-LANE', color: 30 },
    { name: 'ALLOWED-SPACE', color: 8 },
    { name: 'INFO', color: 7 },
  ];

  // Extents, for the header and the text block's place.
  const all: XY[] = [...model.plot[0], ...model.setback.flatMap((p) => p[0]), ...model.floors.flatMap((fl) => fl.parts.flatMap((p) => p[0]))];
  const minX = Math.min(...all.map((p) => p[0]));
  const minY = Math.min(...all.map((p) => p[1]));
  const maxX = Math.max(...all.map((p) => p[0]));
  const maxY = Math.max(...all.map((p) => p[1]));
  const maxZ = Math.max(0, ...model.floors.map((fl) => fl.base));

  // Entities first (their handles are needed nowhere else), written into their own buffer.
  const d = new Dxf();
  const tableHandles = {
    vport: d.handle(),
    ltype: d.handle(),
    layer: d.handle(),
    style: d.handle(),
    view: d.handle(),
    ucs: d.handle(),
    appid: d.handle(),
    dimstyle: d.handle(),
    blockRecord: d.handle(),
  };
  const modelRecord = d.handle();
  const paperRecord = d.handle();
  const rootDict = d.handle();
  const groupDict = d.handle();

  const ents = new Dxf();
  // Share the handle counter: entities continue after the table handles.
  const nextHandle = (): string => d.handle();
  const lw = (layer: string, ring: XY[], z: number): void => {
    ents.pairs([0, 'LWPOLYLINE'], [5, nextHandle()], [330, modelRecord], [100, 'AcDbEntity'], [8, layer], [100, 'AcDbPolyline'], [90, ring.length], [70, 1], [38, f(z)]);
    for (const p of ring) ents.pairs([10, f(p[0])], [20, f(p[1])]);
  };
  const outline = (layer: string, parts: Part[], z: number): void => {
    for (const part of parts) for (const ring of part) lw(layer, ring, z);
  };
  outline('PLOT', [model.plot], 0);
  outline('SETBACK-LINE', model.setback, 0);
  for (const fl of model.floors) outline(floorLayer(fl.level), fl.parts, fl.base);
  outline('PLANTED', model.planted, 0);
  outline('FIRE-LANE', model.fireLane, 0);
  for (const l of model.allowed) outline('ALLOWED-SPACE', l.parts, l.base);

  // Figures: one TEXT per line, right of the drawing. Long values wrap at 200 characters.
  const textH = 1;
  const lines: string[] = [];
  for (const fact of model.facts) {
    const s = `${fact.label}: ${fact.value}`;
    for (let i = 0; i < s.length; i += 200) lines.push(s.slice(i, i + 200));
  }
  const tx = maxX + 5;
  lines.forEach((line, i) => {
    const ty = maxY - i * textH * 1.6;
    ents.pairs([0, 'TEXT'], [5, nextHandle()], [330, modelRecord], [100, 'AcDbEntity'], [8, 'INFO'], [100, 'AcDbText'], [10, f(tx)], [20, f(ty)], [30, '0.0'], [40, f(textH)], [1, dxfText(line)], [7, 'Standard'], [100, 'AcDbText']);
  });

  // Now the file, in order.
  const o = new Dxf();
  o.pairs([999, dxfText(`${TOOL_NAME}. ${STATUS_SENTENCE}`)]);
  o.pairs([0, 'SECTION'], [2, 'HEADER']);
  o.pairs([9, '$ACADVER'], [1, 'AC1015']);
  o.pairs([9, '$DWGCODEPAGE'], [3, 'ANSI_1252']);
  o.pairs([9, '$INSBASE'], [10, '0.0'], [20, '0.0'], [30, '0.0']);
  o.pairs([9, '$EXTMIN'], [10, f(minX)], [20, f(minY)], [30, '0.0']);
  o.pairs([9, '$EXTMAX'], [10, f(maxX)], [20, f(maxY)], [30, f(maxZ)]);
  o.pairs([9, '$INSUNITS'], [70, 6]);
  o.pairs([9, '$MEASUREMENT'], [70, 1]);
  o.pairs([9, '$LUNITS'], [70, 2]);
  o.pairs([9, '$HANDSEED'], [5, d.seed]);
  o.pairs([0, 'ENDSEC']);
  o.pairs([0, 'SECTION'], [2, 'CLASSES'], [0, 'ENDSEC']);

  o.pairs([0, 'SECTION'], [2, 'TABLES']);
  const table = (name: string, handle: string, count: number, body: () => void, extra?: () => void): void => {
    o.pairs([0, 'TABLE'], [2, name], [5, handle], [330, '0'], [100, 'AcDbSymbolTable'], [70, count]);
    if (extra) extra();
    body();
    o.pairs([0, 'ENDTAB']);
  };
  const record = (type: string, owner: string, subclass: string, handleCode = 5): void => {
    o.pairs([0, type], [handleCode, d.handle()], [330, owner], [100, 'AcDbSymbolTableRecord'], [100, subclass]);
  };
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const viewH = Math.max(10, (maxY - minY) * 1.3);
  table('VPORT', tableHandles.vport, 1, () => {
    record('VPORT', tableHandles.vport, 'AcDbViewportTableRecord');
    o.pairs([2, '*Active'], [70, 0], [10, '0.0'], [20, '0.0'], [11, '1.0'], [21, '1.0'], [12, f(cx)], [22, f(cy)], [13, '0.0'], [23, '0.0'], [14, '1.0'], [24, '1.0'], [15, '1.0'], [25, '1.0']);
    o.pairs([16, '0.0'], [26, '0.0'], [36, '1.0'], [17, '0.0'], [27, '0.0'], [37, '0.0'], [40, f(viewH)], [41, '1.6'], [42, '50.0'], [43, '0.0'], [44, '0.0'], [50, '0.0'], [51, '0.0']);
    o.pairs([71, 0], [72, 100], [73, 1], [74, 3], [75, 0], [76, 0], [77, 0], [78, 0]);
  });
  table('LTYPE', tableHandles.ltype, 3, () => {
    for (const name of ['ByBlock', 'ByLayer', 'Continuous']) {
      record('LTYPE', tableHandles.ltype, 'AcDbLinetypeTableRecord');
      o.pairs([2, name], [70, 0], [3, name === 'Continuous' ? 'Solid line' : ''], [72, 65], [73, 0], [40, '0.0']);
    }
  });
  table('LAYER', tableHandles.layer, layers.length, () => {
    for (const l of layers) {
      record('LAYER', tableHandles.layer, 'AcDbLayerTableRecord');
      o.pairs([2, l.name], [70, 0], [62, l.color], [6, 'Continuous'], [370, -3]);
    }
  });
  table('STYLE', tableHandles.style, 1, () => {
    record('STYLE', tableHandles.style, 'AcDbTextStyleTableRecord');
    o.pairs([2, 'Standard'], [70, 0], [40, '0.0'], [41, '1.0'], [50, '0.0'], [71, 0], [42, '2.5'], [3, 'txt'], [4, '']);
  });
  table('VIEW', tableHandles.view, 0, () => undefined);
  table('UCS', tableHandles.ucs, 0, () => undefined);
  table('APPID', tableHandles.appid, 1, () => {
    record('APPID', tableHandles.appid, 'AcDbRegAppTableRecord');
    o.pairs([2, 'ACAD'], [70, 0]);
  });
  table(
    'DIMSTYLE',
    tableHandles.dimstyle,
    1,
    () => {
      record('DIMSTYLE', tableHandles.dimstyle, 'AcDbDimStyleTableRecord', 105);
      o.pairs([2, 'Standard'], [70, 0]);
    },
    () => o.pairs([100, 'AcDbDimStyleTable']),
  );
  table('BLOCK_RECORD', tableHandles.blockRecord, 2, () => {
    for (const [handle, name] of [
      [modelRecord, '*Model_Space'],
      [paperRecord, '*Paper_Space'],
    ]) {
      o.pairs([0, 'BLOCK_RECORD'], [5, handle], [330, tableHandles.blockRecord], [100, 'AcDbSymbolTableRecord'], [100, 'AcDbBlockTableRecord'], [2, name]);
    }
  });
  o.pairs([0, 'ENDSEC']);

  o.pairs([0, 'SECTION'], [2, 'BLOCKS']);
  for (const [owner, name, paper] of [
    [modelRecord, '*Model_Space', false],
    [paperRecord, '*Paper_Space', true],
  ] as const) {
    o.pairs([0, 'BLOCK'], [5, d.handle()], [330, owner], [100, 'AcDbEntity']);
    if (paper) o.pairs([67, 1]);
    o.pairs([8, '0'], [100, 'AcDbBlockBegin'], [2, name], [70, 0], [10, '0.0'], [20, '0.0'], [30, '0.0'], [3, name], [1, '']);
    o.pairs([0, 'ENDBLK'], [5, d.handle()], [330, owner], [100, 'AcDbEntity']);
    if (paper) o.pairs([67, 1]);
    o.pairs([8, '0'], [100, 'AcDbBlockEnd']);
  }
  o.pairs([0, 'ENDSEC']);

  o.pairs([0, 'SECTION'], [2, 'ENTITIES']);
  o.out.push(...ents.out);
  o.pairs([0, 'ENDSEC']);

  o.pairs([0, 'SECTION'], [2, 'OBJECTS']);
  o.pairs([0, 'DICTIONARY'], [5, rootDict], [330, '0'], [100, 'AcDbDictionary'], [281, 1], [3, 'ACAD_GROUP'], [350, groupDict]);
  o.pairs([0, 'DICTIONARY'], [5, groupDict], [330, rootDict], [100, 'AcDbDictionary'], [281, 1]);
  o.pairs([0, 'ENDSEC']);
  o.pairs([0, 'EOF']);

  // $HANDSEED must be above every handle used; d.seed was read before the late handles were drawn, so fix it.
  const seedAt = o.out.indexOf('$HANDSEED') + 2;
  o.out[seedAt] = d.seed;
  return `${o.out.join('\n')}\n`;
}
