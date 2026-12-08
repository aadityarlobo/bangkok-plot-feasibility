// What every result must satisfy, checked on the result alone (plus the input). Each failed check is a
// violation with a short code and the numbers; the sweep groups them by code and keeps the smallest case.

import { BUILDING_TYPES, MODEL, RULES, ZONE_Y10_4 } from '../../../rules';
import type { EngineInput } from '../../../types';
import { difference } from '../../clipper';
import { add, dist, mpolyArea, mul, pointSegDist, polyArea, polySegs, segSetDist, sub, unit } from '../../geom';
import type { MPoly, Poly, Pt } from '../../geom';
import { makeProjection } from '../../project';
import type { Design, EngineResult, LngLatMulti, LngLatPolygon } from '../../types';

export interface Violation {
  code: string;
  design: string | null;
  detail: string;
}


const num = (s: string): number => Number(s.replace(/,/g, ''));
/** All numbers in a string, commas removed. */
export const nums = (s: string): number[] => [...s.matchAll(/-?\d[\d,]*(?:\.\d+)?/g)].map((m) => num(m[0]));

export function localOf(r: EngineResult): { poly: (p: LngLatPolygon) => Poly; multi: (m: LngLatMulti) => MPoly } {
  const proj = makeProjection(r.origin!);
  const poly = (p: LngLatPolygon): Poly => p.map((ring) => ring.map((q) => proj.toLocal(q)));
  return { poly, multi: (m) => m.map(poly) };
}

const outside = (a: MPoly, b: MPoly): number => (a.length ? mpolyArea(difference(a, b)) : 0);

function finite(value: unknown, path: string, out: Violation[], design: string | null): void {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) out.push({ code: 'nan', design, detail: `${path} = ${value}` });
  } else if (typeof value === 'string') {
    if (/\bNaN\b|\bundefined\b|\bInfinity\b|\[object/.test(value)) out.push({ code: 'nan-text', design, detail: `${path}: ${value}` });
  } else if (Array.isArray(value)) value.forEach((v, i) => finite(v, `${path}[${i}]`, out, design));
  else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) finite(v, `${path}.${k}`, out, design);
}

const ratioShown = (gfa: number, plot: number): number => Math.floor((gfa / plot) * 100 + 1e-9) / 100;

/** Far boundary of a single road edge: the edge offset outward by the width, extended 100 m at both ends. */
function slopeLimitSingle(input: EngineInput, r: EngineResult): ((p: Pt) => number) | null {
  const roadEdges = input.edges.map((e, i) => (e.kind === 'road' ? i : -1)).filter((i) => i >= 0);
  if (roadEdges.length !== 1) return null;
  const i = roadEdges[0];
  const proj = makeProjection(r.origin!);
  const pts = input.plot.map((q) => proj.toLocal(q));
  const a = pts[i];
  const b = pts[(i + 1) % pts.length];
  const w = input.edges[i].width!;
  const d = unit(sub(b, a));
  // Outward normal from the ring's orientation (a centroid test fails on dented plots).
  let area2 = 0;
  for (let j = 0; j < pts.length; j++) area2 += pts[j][0] * pts[(j + 1) % pts.length][1] - pts[(j + 1) % pts.length][0] * pts[j][1];
  const n: Pt = area2 > 0 ? [d[1], -d[0]] : [-d[1], d[0]];
  const fa = add(add(a, mul(d, -MODEL.roadExtension)), mul(n, w));
  const fb = add(add(b, mul(d, MODEL.roadExtension)), mul(n, w));
  return (p) => RULES['B-HEIGHT'].params.factor * pointSegDist(p, fa, fb);
}

export function checkResult(input: EngineInput, r: EngineResult): Violation[] {
  const out: Violation[] = [];
  if (r.status !== 'ok' || !r.tracks || !r.plot) return out;
  finite(r, 'result', out, null);
  const L = localOf(r);
  const plotA = r.plot.area;
  const plotPoly: MPoly = [[input.plot.map((q) => makeProjection(r.origin!).toLocal(q))]];
  const type = BUILDING_TYPES[input.buildingType];
  const slope = slopeLimitSingle(input, r);
  const fh = input.floorHeight;

  for (const d of r.designs) {
    const id = d.id;
    const v = (code: string, detail: string): void => {
      out.push({ code, design: id, detail });
    };
    if (!d.available) {
      if (!d.reasons.length || d.reasons.some((x) => !x.trim())) v('unavailable-no-reason', JSON.stringify(d.reasons));
      continue;
    }
    if (!d.valid) {
      v('available-not-valid', d.checklist.filter((c) => c.pass === false).map((c) => c.label).join('; '));
    }
    const track = r.tracks[d.track];
    // Floors, sums, ratio.
    if (!d.floors.length) v('empty-design', 'no floors');
    let run = 0;
    d.floors.forEach((f, k) => {
      run += f.area;
      if (f.runningTotal !== run) v('running-total', `floor ${k + 1}: ${f.runningTotal} vs ${run}`);
      if (f.area <= 0) v('nonpositive-floor', `floor ${k + 1}: ${f.area}`);
      if (!f.polygons.length || f.polygons.some((p) => !p.length || p[0].length < 3)) v('empty-polygon', `floor ${k + 1}`);
    });
    if (run !== d.floorArea) v('floor-sum', `sum ${run} vs headline ${d.floorArea}`);
    if (d.floorsCount !== d.floors.length) v('floor-count', `${d.floorsCount} vs ${d.floors.length}`);
    if (d.far !== ratioShown(d.floorArea, plotA)) v('ratio', `${d.far} vs ${d.floorArea} / ${plotA}`);
    if (Math.abs(d.height.roofDeck - Math.round(d.floorsCount * fh * 10) / 10) > 1e-9) v('height', `${d.height.roofDeck} vs ${d.floorsCount} x ${fh}`);
    if (d.groundCoverage !== d.floors[0]?.area) v('coverage', `${d.groundCoverage} vs floor 1 ${d.floors[0]?.area}`);
    if (Math.abs(d.openProvided - Math.round(plotA - d.groundCoverage)) > 1) v('open-provided', `${d.openProvided} vs plot ${plotA} - ground ${d.groundCoverage}`);
    // Cap.
    const capRow = d.checklist.find((c) => c.label === 'Floor area');
    const capShown = capRow ? nums(capRow.required)[0] : NaN;
    if (d.floorArea > capShown) v('over-cap', `${d.floorArea} > ${capShown}`);
    if (d.track === 'lowrise' && d.floorArea >= RULES['B-XL'].params.areaThreshold) v('lowrise-xl', `${d.floorArea}`);
    if (d.track === 'lowrise' && d.height.roofDeck >= RULES['B-HR'].params.heightThreshold) v('lowrise-hr', `${d.height.roofDeck}`);
    if (d.track === 'lowrise' && (d.highRise || d.extraLarge)) v('lowrise-class', d.classLabel);
    // Class.
    const hr = d.height.roofDeck >= RULES['B-HR'].params.heightThreshold;
    const xl = d.floorArea >= RULES['B-XL'].params.areaThreshold;
    if (hr !== d.highRise || xl !== d.extraLarge) v('class', `${d.classLabel} at ${d.height.roofDeck} m, ${d.floorArea} sq m`);
    // Geometry: plates inside the slices at their level, inside the setback footprint and the plot; never growing.
    const plates = d.floors.map((f) => L.multi(f.polygons));
    const foot = L.multi(track.footprint);
    plates.forEach((p, k) => {
      // Corners sit on a 1 mm grid: allow a 2 mm band along the plate's outline.
      const AREA_TOL = Math.max(0.1, 0.002 * p.reduce((s, poly) => s + poly.reduce((a, ring) => a + ring.reduce((b, q, i) => b + dist(q, ring[(i + 1) % ring.length]), 0), 0), 0));
      const outPlot = outside(p, plotPoly);
      if (outPlot > AREA_TOL) v('plate-outside-plot', `floor ${k + 1}: ${outPlot.toFixed(2)} sq m`);
      const outFoot = outside(p, foot);
      if (outFoot > AREA_TOL) v('plate-outside-setbacks', `floor ${k + 1}: ${outFoot.toFixed(2)} sq m`);
      const slice = track.slices[k];
      if (!slice) v('plate-no-slice', `floor ${k + 1} has no allowed slice (${track.slices.length} slices)`);
      else {
        const outSlice = outside(p, L.multi(slice.polygons));
        if (outSlice > AREA_TOL) v('plate-outside-slice', `floor ${k + 1}: ${outSlice.toFixed(2)} sq m outside the allowed space`);
      }
      if (k > 0) {
        if (d.floors[k].area > d.floors[k - 1].area) v('plate-grows', `floor ${k + 1} ${d.floors[k].area} > floor ${k} ${d.floors[k - 1].area}`);
        const over = outside(p, plates[k - 1]);
        if (over > AREA_TOL) v('plate-overhangs', `floor ${k + 1}: ${over.toFixed(2)} sq m beyond floor ${k}`);
      }
      // Independent height slope, one road edge only.
      if (slope) {
        const top = (k + 1) * fh + input.roofAllowance;
        let worst = Infinity;
        for (const poly of p) for (const ring of poly) for (const q of ring) worst = Math.min(worst, slope(q));
        if (top > worst + 0.02) v('slope-independent', `floor ${k + 1} top ${top.toFixed(2)} m over the limit ${worst.toFixed(2)} m`);
      }
    });
    // Independent setbacks: every plate keeps the shown setback from every plot edge.
    const pts = plotPoly[0][0];
    const sb = track.setbacks;
    for (const s of sb) {
      const a = pts[s.edgeIndex];
      const b = pts[(s.edgeIndex + 1) % pts.length];
      let near = Infinity;
      for (const p of plates) for (const poly of p) near = Math.min(near, segSetDist(polySegs(poly), [{ a, b }]));
      if (near < s.distance - 0.02) v('setback-independent', `edge ${s.edgeIndex + 1}: ${near.toFixed(2)} m < ${s.distance} m`);
    }
    // Open space and planted rows.
    const req = Math.max(ZONE_Y10_4.osr * d.floorArea, (d.highRise || d.extraLarge ? Math.max(type.params.openPlotShareHighRise, type.params.openPlotShareBangkok) : type.params.openPlotShareBangkok) * plotA, type.params.openLargestFloorShare * Math.max(...d.floors.map((f) => f.area)));
    if (Math.abs(d.openRequired - Math.ceil(req - 1e-9)) > 1) v('open-required', `${d.openRequired} vs ${req.toFixed(1)}`);
    if (Math.abs(d.plantedRequired - Math.ceil(ZONE_Y10_4.plantedShare * req - 1e-9)) > 1) v('planted-required', `${d.plantedRequired} vs ${(ZONE_Y10_4.plantedShare * req).toFixed(1)}`);
    // Checklist rows against the figures.
    const judged = d.checklist.filter((c) => c.pass !== null);
    if (d.valid !== judged.every((c) => c.pass === true)) v('valid-flag', 'valid does not match the rows');
    for (const c of d.checklist) {
      const rq = nums(c.required);
      const pv = nums(c.provided);
      if (c.label === 'Floor area') {
        if (pv[0] !== d.floorArea) v('row-floor-area', `${c.provided} vs ${d.floorArea}`);
        if (c.pass !== pv[0] <= rq[0]) v('row-floor-area-pass', `${c.provided} vs ${c.required}: ${c.pass}`);
      }
      if (c.label === 'Open space') {
        if (rq[0] !== d.openRequired) v('row-open', `${c.required} vs ${d.openRequired}`);
        if (c.pass && pv[0] < rq[0]) v('row-open-pass', `${c.provided} vs ${c.required}: pass`);
        if (c.pass === false && pv[0] >= rq[0] && !c.provided.includes('.')) v('row-open-fail', `${c.provided} vs ${c.required}: fail`);
      }
      if (c.label === 'Planted ground') {
        if (rq[0] !== d.plantedRequired) v('row-planted', `${c.required} vs ${d.plantedRequired}`);
        if (c.pass && pv[0] < rq[0]) v('row-planted-pass', `${c.provided} vs ${c.required}: pass`);
      }
      if (c.label === 'Road-facing line' && c.pass && pv.length >= 2) {
        if (!(pv[0] > rq[0]) || pv[1] > RULES['B-FACADE'].params.maxDistance) v('row-facade', `${c.provided} vs ${c.required}: pass`);
      }
      if (c.label === 'Frontage' && c.pass) {
        if (pv[0] < rq[0] || (pv.length > 1 && pv[pv.length - 1] < rq[1])) v('row-frontage', `${c.provided} vs ${c.required}: pass`);
      }
      if (c.label.startsWith('Length along the narrower road') && c.pass !== (pv[0] <= rq[0])) v('row-corner', `${c.provided} vs ${c.required}: ${c.pass}`);
      if (c.label === 'Height slope' && c.pass && pv.length >= 2 && pv[0] > pv[1] + 0.05) v('row-slope-text', `${c.provided}: pass`);
      if (c.label === 'Parking (minimum)' && pv[0] !== d.parkingSpaces) v('row-parking', `${c.provided} vs ${d.parkingSpaces}`);
      if (c.label === 'Use: office size' && pv[0] !== d.floorArea) v('row-office', `${c.provided} vs ${d.floorArea}`);
    }
    // Sellable, units, parking against the sentence.
    const u = d.usable;
    const counted = input.countParking;
    if (u.parkingArea !== (counted ? d.parkingSpaces * MODEL.parkingAreaPerSpace : 0)) v('parking-area', `${u.parkingArea} vs ${d.parkingSpaces} spaces`);
    if (d.parkingArea !== d.parkingSpaces * MODEL.parkingAreaPerSpace) v('parking-area-total', `${d.parkingArea}`);
    if (u.netArea !== Math.max(0, d.floorArea - u.parkingArea)) v('net-area', `${u.netArea} vs ${d.floorArea} - ${u.parkingArea}`);
    // The plain share, less what the lit cap takes (SPEC 15.H): never negative, never more than the floor area.
    const plain = Math.floor(u.netArea * input.sellableShare + 1e-9);
    if (u.capCut < 0 || u.sellable !== plain - u.capCut) v('sellable', `${u.sellable} vs ${u.netArea} x ${input.sellableShare} less ${u.capCut}`);
    if (u.sellable > d.floorArea) v('sellable-over-floor-area', `${u.sellable} > ${d.floorArea}`);
    if (d.saleableArea !== u.sellable) v('sellable-headline', `${d.saleableArea} vs ${u.sellable}`);
    const sn = nums(u.sentence);
    // With the lit cap: "...; PCT% of that is PLAIN, less CUT more than DEPTH from an outside wall: S word."
    const tail = (k: number): boolean => (u.capCut > 0 ? sn[k] === plain && sn[k + 1] === u.capCut && sn[k + 3] === u.sellable : sn[k] === u.sellable);
    if (counted) {
      // "GFA of floor area minus P of parking (N spaces at 30 sq m) leaves NET; PCT% of that is S word."
      if (sn[0] !== d.floorArea || sn[1] !== u.parkingArea || sn[2] !== d.parkingSpaces || sn[4] !== u.netArea || !tail(6)) v('sentence', u.sentence);
    } else if (sn[0] !== d.floorArea || !tail(2)) v('sentence', u.sentence);
    const byArea = Math.ceil(d.floorArea / type.params.parkingAreaPerSpace - 1e-9);
    if (d.parkingSpaces < byArea) v('parking-min', `${d.parkingSpaces} < ${byArea}`);
    if (type.hasUnits) {
      if (d.units === null) v('units-null', '');
      else {
        if (d.units * input.avgUnit > u.sellable + 1e-6) v('units-over', `${d.units} x ${input.avgUnit} > ${u.sellable}`);
        if (input.avgUnit >= (type.params.parkingUnitMinSize ?? Infinity) && d.parkingSpaces < d.units) v('parking-units', `${d.parkingSpaces} < ${d.units} units`);
        if (d.parkingSpaces !== Math.max(byArea, input.avgUnit >= (type.params.parkingUnitMinSize ?? Infinity) ? d.units : 0)) v('parking-count', `${d.parkingSpaces} vs max(${byArea}, ${d.units})`);
      }
    } else if (d.parkingSpaces !== byArea) v('parking-office', `${d.parkingSpaces} vs ${byArea}`);
    // Limit sentence.
    const lim = d.limit;
    if (!lim) v('no-limit', '');
    else {
      const cap = track.cap;
      if (lim.unusedArea !== Math.max(0, cap - d.floorArea)) v('limit-unused', `${lim.unusedArea} vs ${cap} - ${d.floorArea}`);
      const ln = nums(lim.sentence);
      const m = /stops (?:the building|it) at (\d+) floors?/.exec(lim.sentence);
      if (m && Number(m[1]) !== d.floorsCount) v('limit-floors', `${lim.sentence} / ${d.floorsCount} floors`);
      const g = /ground plate to ([\d,]+) sq m/.exec(lim.sentence);
      if (g && num(g[1]) !== d.groundCoverage) v('limit-ground', `${lim.sentence} / ground ${d.groundCoverage}`);
      const cu = /([\d,]+) sq m of the allowed ([\d,]+) sq m (?:cannot be used|is left unbuilt)/.exec(lim.sentence);
      if (cu && (num(cu[1]) !== lim.unusedArea || num(cu[2]) - d.floorArea !== lim.unusedArea)) v('limit-unused-text', `${lim.sentence} / floor area ${d.floorArea}`);
      const addsUp = /add up to ([\d,]+) sq m/.exec(lim.sentence);
      if (lim.kind === 'cap' && /is reached at/.test(lim.sentence) && ln[0] !== d.floorArea && (!addsUp || num(addsUp[1]) !== d.floorArea)) v('limit-cap-not-reached', `${lim.sentence} / floor area ${d.floorArea}`);
      const sh = /the last ([\d,]+) sq m is too small/.exec(lim.sentence);
      if (sh) {
        const minPlate = d.track === 'tower' ? MODEL.minPlateTower : MODEL.minPlateLowrise;
        if (num(sh[1]) >= minPlate || num(sh[1]) !== lim.unusedArea) v('limit-short', `${lim.sentence} / unused ${lim.unusedArea}`);
      }
      const ch = /keeps ([\d,]+) sq m open by choice, more than the ([\d,]+) sq m required/.exec(lim.sentence);
      if (ch && (num(ch[1]) !== d.openProvided || num(ch[2]) !== d.openRequired || num(ch[1]) <= num(ch[2]))) v('limit-choice', `${lim.sentence} / open ${d.openProvided} of ${d.openRequired}`);
    }
  }
  // D never exceeds C.
  const c = r.designs.find((x) => x.id === 'C');
  const dd = r.designs.find((x) => x.id === 'D');
  if (c?.available && dd?.available && dd.floorArea > c.floorArea) out.push({ code: 'd-over-c', design: 'D', detail: `${dd.floorArea} > ${c.floorArea}` });
  // D as "Low and wide" (DECISIONS 61) stands lower on a larger plate: fewer floors than C, and either C's floor area or two floors fewer.
  if (c?.available && dd?.available && dd.name === 'Low and wide') {
    if (dd.floorsCount >= c.floorsCount || (dd.floorArea < c.floorArea - dd.floorsCount && dd.floorsCount !== c.floorsCount - 2)) out.push({ code: 'wide-not-lower', design: 'D', detail: `${dd.floorsCount} floors ${dd.floorArea} sq m against C ${c.floorsCount} floors ${c.floorArea} sq m` });
  } else if (c?.available && dd?.available && dd.openProvided < c.openProvided) out.push({ code: 'd-less-open', design: 'D', detail: `${dd.openProvided} < ${c.openProvided}` });
  // Rule rows: the slope row names the right figure.
  for (const row of r.rules) {
    const m = /the slope stops (.+?) at ([\d,]+) sq m, leaving ([\d,]+) sq m of the cap unused/.exec(row.valueUsed.text);
    if (m) {
      const d = r.designs.find((x) => x.name === m[1]);
      const capT = row.track === 'tower' ? r.tracks.tower.cap : r.tracks.lowrise.cap;
      if (!d || d.floorArea !== num(m[2]) || capT - d.floorArea !== num(m[3])) out.push({ code: 'rule-slope-row', design: d?.id ?? null, detail: row.valueUsed.text });
    }
  }
  // Bonus raises the cap by exactly its percentage.
  if (r.bonus) {
    const plain = Math.floor(ZONE_Y10_4.far * plotA + 1e-9);
    const withBonus = Math.floor(ZONE_Y10_4.far * (1 + input.bonusPct / 100) * plotA + 1e-9);
    if (r.bonus.extraArea !== withBonus - plain) out.push({ code: 'bonus-extra', design: null, detail: `${r.bonus.extraArea} vs ${withBonus} - ${plain}` });
  }
  return out;
}

/** Plate polygons in local metres, kept for tests that compare designs. */
export const designArea = (d: Design | undefined): number => (d?.available ? d.floorArea : NaN);
export { dist, polyArea };
