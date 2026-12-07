// IFC4 (ISO 10303-21 STEP text) writer.
//
// Each floor is an IfcSpace, not an IfcSlab: a floor here is a whole storey's volume (its plate extruded from
// base to top, 3 m or so), which is what IfcSpace describes, with its gross floor area in Qto_SpaceBaseQuantities.
// An IfcSlab of storey height would claim a concrete floor several metres thick. Spaces sit in one
// IfcBuildingStorey per floor at the floor's elevation.
// Owner history is optional in IFC4 and is left out ($) on every rooted entity, rather than filled with
// invented people, applications and timestamps.

import { ifcGuid, hash128 } from './guid';
import { STATUS_SENTENCE, TOOL_NAME, num, type ExportMeta, type ExportModel, type Part, type XY } from './model';

/** STEP string literal: quotes doubled, backslashes doubled, anything outside printable ASCII as \X2\ or \X4\. */
export function stepString(s: string): string {
  let out = '';
  for (const ch of s) {
    const cp = ch.codePointAt(0) ?? 0;
    if (ch === "'") out += "''";
    else if (ch === '\\') out += '\\\\';
    else if (cp >= 32 && cp <= 126) out += ch;
    else if (cp <= 0xffff) out += `\\X2\\${cp.toString(16).toUpperCase().padStart(4, '0')}\\X0\\`;
    else out += `\\X4\\${cp.toString(16).toUpperCase().padStart(8, '0')}\\X0\\`;
  }
  return `'${out}'`;
}

/** STEP REAL: always with a decimal point. */
function real(x: number, d = 5): string {
  const s = num(x, d);
  return s.includes('.') || s.includes('E') ? s : `${s}.`;
}

/** Degrees as IfcCompoundPlaneAngleMeasure: degrees, minutes, seconds, millionths of a second, all one sign. */
export function compoundAngle(deg: number): string {
  const sign = deg < 0 ? -1 : 1;
  let micro = Math.round(Math.abs(deg) * 3600 * 1e6);
  const d = Math.floor(micro / 3600e6);
  micro -= d * 3600e6;
  const m = Math.floor(micro / 60e6);
  micro -= m * 60e6;
  const s = Math.floor(micro / 1e6);
  micro -= s * 1e6;
  return `(${[d, m, s, micro].map((v) => String(v === 0 ? 0 : sign * v)).join(',')})`;
}

class Step {
  lines: string[] = [];
  private n = 0;
  private keys = new Set<string>();
  add(entity: string): string {
    this.n += 1;
    this.lines.push(`#${this.n}=${entity};`);
    return `#${this.n}`;
  }
  /** A GlobalId placeholder, filled in from the content hash once the file is complete. */
  guid(key: string): string {
    if (this.keys.has(key)) throw new Error(`duplicate GlobalId key ${key}`);
    this.keys.add(key);
    return `'@@G:${key}@@'`;
  }
}

const list = (xs: string[]): string => `(${xs.join(',')})`;

export function writeIfc(model: ExportModel, meta: ExportMeta, filename: string): string {
  const w = new Step();
  const pt2 = (p: XY): string => w.add(`IFCCARTESIANPOINT((${real(p[0])},${real(p[1])}))`);
  const pt3 = (x: number, y: number, z: number): string => w.add(`IFCCARTESIANPOINT((${real(x)},${real(y)},${real(z)}))`);

  // Units, contexts, shared placements.
  const units = [
    w.add('IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)'),
    w.add('IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.)'),
    w.add('IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.)'),
    w.add('IFCSIUNIT(*,.PLANEANGLEUNIT.,$,.RADIAN.)'),
  ];
  const unitAssignment = w.add(`IFCUNITASSIGNMENT(${list(units)})`);
  const origin = pt3(0, 0, 0);
  const zDir = w.add('IFCDIRECTION((0.,0.,1.))');
  const xDir = w.add('IFCDIRECTION((1.,0.,0.))');
  const world = w.add(`IFCAXIS2PLACEMENT3D(${origin},${zDir},${xDir})`);
  const north = w.add('IFCDIRECTION((0.,1.))');
  const context = w.add(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,${world},${north})`);
  const body = w.add(`IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*,${context},$,.MODEL_VIEW.,$)`);
  const footprint = w.add(`IFCGEOMETRICREPRESENTATIONSUBCONTEXT('FootPrint','Model',*,*,*,*,${context},$,.MODEL_VIEW.,$)`);
  const annotation = w.add(`IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Annotation','Model',*,*,*,*,${context},$,.MODEL_VIEW.,$)`);

  const placement = (relTo: string | null, z: number): string => {
    const at = z === 0 ? origin : pt3(0, 0, z);
    const ax = w.add(`IFCAXIS2PLACEMENT3D(${at},$,$)`);
    return w.add(`IFCLOCALPLACEMENT(${relTo ?? '$'},${ax})`);
  };

  // Geometry helpers.
  const polyline2 = (ring: XY[]): string => {
    const ps = ring.map(pt2);
    return w.add(`IFCPOLYLINE(${list([...ps, ps[0]])})`);
  };
  const polyline3 = (ring: XY[], z: number): string => {
    const ps = ring.map((p) => pt3(p[0], p[1], z));
    return w.add(`IFCPOLYLINE(${list([...ps, ps[0]])})`);
  };
  const profile = (part: Part, name: string): string => {
    const outer = polyline2(part[0]);
    if (part.length === 1) return w.add(`IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,${stepString(name)},${outer})`);
    const holes = part.slice(1).map(polyline2);
    return w.add(`IFCARBITRARYPROFILEDEFWITHVOIDS(.AREA.,${stepString(name)},${outer},${list(holes)})`);
  };
  const extrusion = (part: Part, name: string, z: number, depth: number): string => {
    const prof = profile(part, name);
    const at = z === 0 ? origin : pt3(0, 0, z);
    const pos = w.add(`IFCAXIS2PLACEMENT3D(${at},$,$)`);
    return w.add(`IFCEXTRUDEDAREASOLID(${prof},${pos},${zDir},${real(depth)})`);
  };
  const curveShape = (ctx: string, id: string, parts: Part[]): string => {
    const curves = parts.flatMap((p) => p.map((r) => polyline3(r, 0)));
    const set = w.add(`IFCGEOMETRICCURVESET(${list(curves)})`);
    const rep = w.add(`IFCSHAPEREPRESENTATION(${ctx},'${id}','GeometricCurveSet',(${set}))`);
    return w.add(`IFCPRODUCTDEFINITIONSHAPE($,$,(${rep}))`);
  };
  const solidShape = (items: string[]): string => {
    const rep = w.add(`IFCSHAPEREPRESENTATION(${body},'Body','SweptSolid',${list(items)})`);
    return w.add(`IFCPRODUCTDEFINITIONSHAPE($,$,(${rep}))`);
  };
  const label = (s: string): string => `IFCLABEL(${stepString(s.slice(0, 255))})`;
  const text = (s: string): string => `IFCTEXT(${stepString(s)})`;
  const prop = (name: string, value: string): string => w.add(`IFCPROPERTYSINGLEVALUE(${stepString(name)},$,${value},$)`);

  // Spatial structure.
  const designTitle = `Design ${model.designId}, ${model.designName}`;
  const project = w.add(
    `IFCPROJECT(${w.guid('project')},$,${stepString(TOOL_NAME)},${stepString(STATUS_SENTENCE)},$,${stepString(designTitle)},$,(${context}),${unitAssignment})`,
  );
  const sitePlacement = placement(null, 0);
  const siteShape = curveShape(footprint, 'FootPrint', [model.plot]);
  const [lon, lat] = model.origin;
  const site = w.add(
    `IFCSITE(${w.guid('site')},$,'Plot',${stepString(`Plot outline; the origin is plot corner 1. ${STATUS_SENTENCE}`)},$,${sitePlacement},${siteShape},$,.ELEMENT.,${compoundAngle(lat)},${compoundAngle(lon)},0.,$,$)`,
  );
  const buildingPlacement = placement(sitePlacement, 0);
  const building = w.add(
    `IFCBUILDING(${w.guid('building')},$,${stepString(designTitle)},${stepString(STATUS_SENTENCE)},$,${buildingPlacement},$,$,.ELEMENT.,$,$,$)`,
  );
  w.add(`IFCRELAGGREGATES(${w.guid('rel-project-site')},$,$,$,${project},(${site}))`);
  w.add(`IFCRELAGGREGATES(${w.guid('rel-site-building')},$,$,$,${site},(${building}))`);

  const pad = Math.max(2, String(model.floors.length).length);
  const storeys: string[] = [];
  model.floors.forEach((f) => {
    const tag = String(f.level).padStart(pad, '0');
    const sp = placement(buildingPlacement, f.base);
    const storey = w.add(`IFCBUILDINGSTOREY(${w.guid(`storey-${f.level}`)},$,${stepString(`Floor ${tag}`)},$,$,${sp},$,$,.ELEMENT.,${real(f.base)})`);
    storeys.push(storey);
    const height = f.top - f.base;
    const items = f.parts.map((p, i) => extrusion(p, `Floor ${tag} plate${f.parts.length > 1 ? ` part ${i + 1}` : ''}`, 0, height));
    const spacePlacement = placement(sp, 0);
    const space = w.add(
      `IFCSPACE(${w.guid(`space-${f.level}`)},$,${stepString(`Floor ${tag}`)},${stepString(`Floor plate ${f.level}, ${f.area} sq m`)},'Floor plate',${spacePlacement},${items.length ? solidShape(items) : '$'},${stepString(`${designTitle}, floor ${f.level}`)},.ELEMENT.,.INTERNAL.,$)`,
    );
    w.add(`IFCRELAGGREGATES(${w.guid(`rel-storey-${f.level}`)},$,$,$,${storey},(${space}))`);
    const qa = w.add(`IFCQUANTITYAREA('GrossFloorArea',$,$,${real(f.area)},$)`);
    const qh = w.add(`IFCQUANTITYLENGTH('Height',$,$,${real(height)},$)`);
    const qv = w.add(`IFCQUANTITYVOLUME('GrossVolume',$,$,${real(f.area * height, 3)},$)`);
    const qto = w.add(`IFCELEMENTQUANTITY(${w.guid(`qto-${f.level}`)},$,'Qto_SpaceBaseQuantities',$,$,(${qa},${qh},${qv}))`);
    w.add(`IFCRELDEFINESBYPROPERTIES(${w.guid(`rel-qto-${f.level}`)},$,$,$,(${space}),${qto})`);
  });
  w.add(`IFCRELAGGREGATES(${w.guid('rel-building-storeys')},$,$,$,${building},${list(storeys)})`);

  // Ground annotations and the allowed space, contained in the site.
  const contained: string[] = [];
  const annotate = (key: string, name: string, kind: string, parts: Part[]): void => {
    if (!parts.length) return;
    const pl = placement(sitePlacement, 0);
    contained.push(w.add(`IFCANNOTATION(${w.guid(key)},$,${stepString(name)},$,${stepString(kind)},${pl},${curveShape(annotation, 'Annotation', parts)})`));
  };
  annotate('setback-line', 'Setback line', 'The line the building must stay behind', model.setback);
  annotate('planted', 'Planted ground', 'Ground kept planted', model.planted);
  annotate('fire-lane', 'Fire lane', 'Fire lane ground', model.fireLane);
  if (model.allowed.length) {
    const items = model.allowed.flatMap((l) => l.parts.map((p, i) => extrusion(p, `Allowed space level ${l.level}${l.parts.length > 1 ? ` part ${i + 1}` : ''}`, l.base, l.top - l.base)));
    if (items.length) {
      const pl = placement(sitePlacement, 0);
      contained.push(
        w.add(`IFCVIRTUALELEMENT(${w.guid('allowed-space')},$,'Allowed space',${stepString('Envelope the rules allow, by level; not a design. Hide it to see the design alone.')},'Allowed space',${pl},${solidShape(items)},$)`),
      );
    }
  }
  if (contained.length) w.add(`IFCRELCONTAINEDINSPATIALSTRUCTURE(${w.guid('rel-site-contents')},$,$,$,${list(contained)},${site})`);

  // The figures, as a property set on the project and the building.
  const fact = (l: string): string => model.facts.find((f) => f.label === l)?.value ?? '';
  const props = [
    prop('Tool', label(TOOL_NAME)),
    prop('Design', label(`${model.designId}, ${model.designName}`)),
    prop('FloorArea', `IFCAREAMEASURE(${real(model.floorArea)})`),
    prop('FloorCount', `IFCINTEGER(${model.floorCount})`),
    prop('HeightToRoofDeck', `IFCLENGTHMEASURE(${real(model.heightRoofDeck, 1)})`),
    prop('HeightWithRoof', `IFCLENGTHMEASURE(${real(model.heightWithRoof, 1)})`),
    prop('FloorAreaRatio', `IFCRATIOMEASURE(${real(model.far, 2)})`),
    prop('PlotArea', `IFCAREAMEASURE(${real(model.plotArea, 1)})`),
    prop('Date', label(meta.preparedOn ?? 'not given')),
    ...(meta.link ? [prop('Link', text(meta.link))] : []),
    prop('OriginLongitude', `IFCREAL(${real(lon, 9)})`),
    prop('OriginLatitude', `IFCREAL(${real(lat, 9)})`),
    prop('Origin', text(fact('Origin'))),
    prop('Status', text(STATUS_SENTENCE)),
  ];
  const pset = w.add(`IFCPROPERTYSET(${w.guid('pset')},$,'BangkokPlotFeasibility',${stepString(STATUS_SENTENCE)},${list(props)})`);
  w.add(`IFCRELDEFINESBYPROPERTIES(${w.guid('rel-pset')},$,$,$,(${project},${building}),${pset})`);

  // A STEP file is 7-bit: the comment carries any other character in its \X2\ escape, as strings do.
  const comment = ['/*', ...model.facts.map((f) => ` * ${f.label}: ${stepString(f.value).slice(1, -1)}`.replace(/\*\//g, '* /')), ' */'];
  const header = [
    'ISO-10303-21;',
    'HEADER;',
    "FILE_DESCRIPTION(('ViewDefinition [DesignTransferView]'),'2;1');",
    `FILE_NAME(${stepString(filename)},${stepString(meta.preparedOn ? `${meta.preparedOn}T00:00:00` : '')},(''),(''),${stepString(TOOL_NAME)},${stepString(TOOL_NAME)},'');`,
    "FILE_SCHEMA(('IFC4'));",
    'ENDSEC;',
  ];
  const draft = [...header, ...comment, 'DATA;', ...w.lines, 'ENDSEC;', 'END-ISO-10303-21;', ''].join('\n');
  const seed = hash128(draft).join('-');
  return draft.replace(/@@G:([^@]+)@@/g, (_, key: string) => ifcGuid(`${seed}:${key}`));
}
