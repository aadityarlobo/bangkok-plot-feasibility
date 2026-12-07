// The rules list: one row per applicable rule, with the number used and whether it binds.

import { MODEL, RULES } from '../rules';
import type { RuleEntry } from '../rules';
import type { Env } from './env';
import { heightAtSetback } from './height';
import { openBasis, requiredOpen } from './measure';
import type { Road } from './plotctx';
import { cornerSplays } from './setbacks';
import { areaDown, areaUp, fmt1, fmt2, fmtArea, fmtInt, fmtM1, fmtM2, fmtPct, h1 } from './round';
import type { TrackBuild } from './tracks';
import type { Figure, RuleRow, TrackId } from './types';

const capitalise = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

const fig = (text: string, number: number | null = null, unit: string | null = null): Figure => ({ text, number, unit });

function rowOf(rule: RuleEntry, track: TrackId | null, required: Figure, valueUsed: Figure, binding: boolean, informative = false): RuleRow {
  return {
    ruleId: rule.id,
    family: rule.family,
    label: rule.label,
    track,
    required,
    valueUsed,
    binding,
    document: rule.source.document,
    clause: rule.source.clause,
    thai: rule.source.thai,
    english: rule.source.english,
    url: rule.source.url,
    verification: rule.verification,
    informative,
  };
}

/** A road as named on screen: the name passed in, or its edge number (never an internal key). */
export function roadLabel(env: Env, road: Road): string {
  return road.name ?? `the road on edge ${env.ctx.edges[road.edges[0]].orig + 1}`;
}

/**
 * The rules list. A row is binding when its rule limits the building: the rule rows agree with the limit of
 * each track's design (causes), and an open-space row is also binding when it sets the requirement at the cap.
 */
export function ruleRows(env: Env, tower: TrackBuild, low: TrackBuild, causes: Record<TrackId, string[]>, mainId: TrackId): RuleRow[] {
  const R = RULES;
  const rows: RuleRow[] = [];
  const A = env.plotArea;
  const main = mainId === 'tower' ? tower : low;
  const mainCap = mainId === 'tower' ? env.towerCap : env.lowCap;
  const mainCauses = causes[main.id];
  const capReached = mainCauses.includes('Z-FAR');

  // Use.
  const use = env.officeUse;
  if (use.applies) {
    const office = R['Z-USE-OFFICE'].params;
    const met = !use.ok ? `Not met: floor area capped at ${fmtArea(use.threshold)}` : use.stationOk ? 'Met by the station' : `Met by the road, assuming it stays ${office.joinRoadWidth} m wide until it joins another public road within ${office.joinReach} m of the plot (not verified)`;
    rows.push(rowOf(R['Z-USE-OFFICE'], null, fig(`Above ${fmtArea(use.threshold)}: frontage ${office.minFrontage} m on a road ≥ ${office.minRoadWidth} m, or a station within ${office.stationRadius} m`, use.threshold, 'sq m'), fig(`${met} (${use.text})`, use.stationDistance, 'm'), !use.ok));
    rows.push(rowOf(R['Z-STATION'], null, fig('Distance from the station platform edge'), fig('Measured to the station point: platform edges are not in the data', use.stationDistance, 'm'), false, true));
  } else {
    rows.push(rowOf(R['Z-USE-Y10'], null, fig('Allowed at any size'), fig(env.type.label), false));
  }
  // Floor area.
  const farCapPlain = areaDown(env.zone.far * A);
  const shownArea = `${fmt1(env.plotAreaDisp)} sq m`;
  rows.push(
    rowOf(
      R['Z-FAR'],
      null,
      fig(`≤ ${env.zone.far} × plot area ${shownArea} = ${fmtArea(farCapPlain)} (rounded down)`, env.zone.far, 'ratio'),
      fig(`Cap used: ${fmtArea(mainCap.disp)}${env.input.bonusPct > 0 && mainCap.kind === 'cap' ? `, ${fmt2(env.farRatio)} × ${shownArea} with the bonus, rounded down` : ''}${mainCap.reasons.length ? ` (${mainCap.reasons.join(' ')})` : ''}`, mainCap.disp, 'sq m'),
      capReached,
    ),
  );
  rows.push(
    rowOf(
      R['Z-BONUS'],
      null,
      fig(`Up to ${fmtPct(env.zone.bonusCeiling)} more floor area ratio, with conditions`, env.zone.bonusCeiling * 100, '%'),
      fig(env.input.bonusPct > 0 ? `${env.input.bonusPct}% by ${env.input.bonusRoute}: ratio ${fmt2(env.farRatio)}` : 'No bonus', env.input.bonusPct, '%'),
      false,
      env.input.bonusPct === 0,
    ),
  );
  rows.push(rowOf(R['Z-BONUS-PUBLIC'], null, fig('Public buildings only'), fig('Not offered'), false, true));
  rows.push(rowOf(R['B-FAR10'], 'tower', fig(`≤ ${R['B-FAR10'].params.maxFar} × plot area ${shownArea} = ${fmtArea(areaDown(R['B-FAR10'].params.maxFar * A))} (rounded down)`, R['B-FAR10'].params.maxFar, 'ratio'), fig(`Zone ratio ${fmt2(env.farRatio)} is lower`), env.farRatio > R['B-FAR10'].params.maxFar));
  rows.push(rowOf(R['B-BASEMENT'], 'tower', fig('No dwellings on floors below ground'), fig('No dwellings placed below ground'), false, true));
  // Class and frontage. On the low-rise track the class thresholds are the ceiling a design can stop at.
  const hrBinds = mainCauses.includes('B-HR');
  const xlBinds = mainCauses.includes('B-XL');
  rows.push(rowOf(R['B-HR'], null, fig(`Height ≥ ${fmt2(R['B-HR'].params.heightThreshold)} m to the roof deck`, R['B-HR'].params.heightThreshold, 'm'), fig(hrBinds ? 'Decides the track; the low-rise design stops below it' : 'Decides the track'), hrBinds, !hrBinds));
  rows.push(rowOf(R['B-XL'], null, fig(`Floor area ≥ ${fmtArea(R['B-XL'].params.areaThreshold)}`, R['B-XL'].params.areaThreshold, 'sq m'), fig(xlBinds ? 'Decides the track; the low-rise design stops below it' : 'Decides the track'), xlBinds, !xlBinds));
  const f10 = env.frontage10;
  rows.push(
    rowOf(
      R['B-FRONT'],
      'tower',
      fig(`${fmtM2(R['B-FRONT'].params.minFrontage)} on a road ≥ ${fmtM2(R['B-FRONT'].params.minRoadWidth)}; ≥ ${fmtM2(R['B-FRONT'].params.largeRoadWidth)} above ${fmtArea(R['B-FRONT'].params.largeAreaThreshold)}`, R['B-FRONT'].params.minFrontage, 'm'),
      fig(f10 ? `${fmtM2(f10.chain.length)} on ${roadLabel(env, f10.road)} (${f10.road.width} m)` : 'No qualifying frontage', f10 ? Math.round(f10.chain.length * 100) / 100 : null, 'm'),
      !f10 || env.towerCap.reasons.length > 0,
    ),
  );
  rows.push(rowOf(R['B-ACCESS'], 'tower', fig(`${fmtM2(R['B-ACCESS'].params.minWidth)} wide from the road to the building`, R['B-ACCESS'].params.minWidth, 'm'), fig('Not checked: check the plot is this wide behind the frontage'), false, true));
  // Setbacks.
  const towerSb = tower.setbacks;
  const widened = env.ctx.roads.filter((r) => r.widen > 0);
  rows.push(rowOf(R['B-HR-SB'], 'tower', fig(`${fmtM2(R['B-HR-SB'].params.distance)} from every edge`, R['B-HR-SB'].params.distance, 'm'), fig(`Edges: ${[...new Set(towerSb.map((s) => fmtM2(s.distance)))].join(', ')}`), true));
  if (widened.length) {
    rows.push(
      rowOf(
        R['R-PLANNED'],
        null,
        fig(widened.map((r) => `${roadLabel(env, r)}: planned ${r.plannedWidth} m, existing ${r.width} m`).join('; ')),
        fig(widened.map((r) => `setback line moved ${fmtM2(r.widen)}`).join('; '), widened[0].widen, 'm'),
        true,
      ),
    );
  }
  const sf = low.solvedFor;
  const lowText = sf ? ` at ${sf.floors} storeys, ${fmtM1(sf.height)}` : '';
  for (const road of env.ctx.roads) {
    const d = low.setbacks[road.edges[0]];
    rows.push(rowOf(R['B-SB-ROAD'], 'lowrise', fig(`Road ${road.width} m wide`, road.width, 'm'), fig(`${roadLabel(env, road)}: ${fmtM2(d.distance)}${lowText}`, Math.round(d.distance * 100) / 100, 'm'), d.ruleIds.includes('B-SB-ROAD')));
  }
  const nb = low.setbacks.find((_, i) => env.ctx.edges[i].kind === 'neighbour');
  if (nb) {
    rows.push(rowOf(R['B-SIDE-BKK'], 'lowrise', fig(`${R['B-SIDE-BKK'].params.lowDistance} m; ${R['B-SIDE-BKK'].params.highDistance} m from the ${R['B-SIDE-BKK'].params.storeyThreshold}rd storey or above ${R['B-SIDE-BKK'].params.heightThreshold} m`), fig(`${fmtM2(nb.distance)}${lowText}`, nb.distance, 'm'), true));
    rows.push(rowOf(R['B-SIDE-55'], 'lowrise', fig(`${R['B-SIDE-55'].params.lowDistance} m up to ${R['B-SIDE-55'].params.heightThreshold} m high; ${R['B-SIDE-55'].params.highDistance} m above`), fig(`${fmtM2(nb.distance)}${lowText}`, nb.distance, 'm'), false));
  }
  if (env.type.id === 'office') rows.push(rowOf(R['B-REAR-WALK'], null, fig(`${R['B-REAR-WALK'].params.width} m uncovered walkway behind a commercial building`, R['B-REAR-WALK'].params.width, 'm'), fig('Not checked: unclear whether an office counts; every design keeps at least this much clear from neighbour edges'), false, true));
  rows.push(rowOf(R['B-AROUND'], 'lowrise', fig(`${R['B-AROUND'].params.lowDistance} m up to ${R['B-AROUND'].params.heightThreshold} m high; ${R['B-AROUND'].params.highDistance} m above`), fig('Applied on every edge'), false));
  if (env.ctx.edges.some((e) => e.kind === 'waterway')) {
    rows.push(rowOf(R['B-WATER'], null, fig(`${R['B-WATER'].params.narrowDistance} m (under ${R['B-WATER'].params.narrowWidth} m wide) or ${R['B-WATER'].params.wideDistance} m`), fig('On waterway edges'), true));
    rows.push(rowOf(R['Z-L3'], null, fig(`Planted strip ${R['Z-L3'].params.narrowStrip} or ${R['Z-L3'].params.wideStrip} m`), fig(env.input.fireLanePlanted ? 'Fire lane may share the strip (switch on)' : 'Tower keeps the strip clear of the fire lane'), true));
  }
  if (cornerSplays(env.ctx).length) rows.push(rowOf(R['B-CORNER'], 'lowrise', fig(`${R['B-CORNER'].params.leg} m chamfer`, R['B-CORNER'].params.leg, 'm'), fig('Cut from the low-rise footprint'), true));
  rows.push(rowOf(R['Z-L2'], null, fig(`${R['Z-L2'].params.strip} m planted strip on listed roads`), fig('No listed road in ย.10-4'), false, true));
  // Height.
  for (const t of [tower, low]) {
    if (!t.hm || !t.setbacks.length) continue;
    // On a corner or parallel pair where the wider road governs the whole plot, only that road's limit applies.
    const governing = t.hm.mode === 'wider' ? t.hm.parts[0].road : null;
    const roads = governing ? [governing] : env.ctx.roads;
    const parts = roads.map((road) => {
      const d = t.setbacks[road.edges[0]].distance;
      return `${roadLabel(env, road)} (${road.width} m)${governing ? ' governs the whole plot' : ''}: ${fmtM1(heightAtSetback(road, d))} at the setback line`;
    });
    const first = roads[0];
    const capT = t.id === 'tower' ? env.towerCap.disp : env.lowCap.disp;
    const fillT = t.designs.find((d) => d.available && d.valid) ?? t.designs[0];
    const stopped = t.allowed && causes[t.id].includes('B-HEIGHT');
    const unused = stopped ? `; the slope stops ${fillT.name} at ${fmtArea(fillT.floorArea)}, leaving ${fmtArea(Math.max(0, capT - fillT.floorArea))} of the cap unused` : '';
    rows.push(rowOf(R['B-HEIGHT'], t.id, fig(`Height ≤ ${R['B-HEIGHT'].params.factor} × distance to the far side of the road`, R['B-HEIGHT'].params.factor, 'ratio'), fig(parts.join('; ') + unused, h1(heightAtSetback(first, t.setbacks[first.edges[0]].distance)), 'm'), stopped));
  }
  if (env.ctx.roads.length > 1 && main.hm) rows.push(rowOf(R['B-HEIGHT-2'], null, fig(`Wider road if building ≤ ${R['B-HEIGHT-2'].params.maxBuildingLength} m along it`), fig(main.hm.detail), main.hm.mode === 'wider'));
  rows.push(rowOf(R['B-HEIGHT-80'], null, fig(`Road ≥ ${R['B-HEIGHT-80'].params.wideRoadWidth} m within ${R['B-HEIGHT-80'].params.reach} m`), fig('Not checked'), false, true));
  rows.push(rowOf(R['N-AREA-HEIGHT'], null, fig('None found'), fig('Searched: plan text, BMA map server layers, airport layer'), false, true));
  // Open space at the floor area cap (each design's own figure is on its checklist, with the same labels).
  const capForOpen = mainCap.disp;
  const req = requiredOpen(env, capForOpen, 0, mainId === 'tower');
  const bindingOpen = req.parts.reduce((p, q) => (q.value > p.value ? q : p));
  for (const part of req.parts) {
    const rule = R[part.ruleId as 'Z-OSR' | 'B-OPEN-BKK' | 'B-OPEN-HR' | 'B-OPEN-55'];
    const share = openBasis(env, part.ruleId).label;
    const value =
      part.ruleId === 'B-OPEN-55'
        ? fig('Depends on the design; never binds once the plot share applies', null, 'sq m')
        : fig(`${capitalise(share)} at the floor area cap of ${fmtArea(capForOpen)}: ${fmt1(part.value)} sq m, shown rounded up: ${fmtArea(areaUp(part.value))}`, areaUp(part.value), 'sq m');
    rows.push(rowOf(rule, part.ruleId === 'B-OPEN-HR' ? 'tower' : null, fig(capitalise(share)), value, part.ruleId === bindingOpen.ruleId || mainCauses.includes(part.ruleId)));
  }
  const plantedReq = env.zone.plantedShare * req.value;
  rows.push(
    rowOf(
      R['Z-GREEN'],
      null,
      fig(`${fmtPct(env.zone.plantedShare)} of the required open space`),
      fig(`${fmt1(plantedReq)} sq m at the floor area cap; fire lane ${env.input.fireLanePlanted ? 'counted' : 'not counted'} as planted`, areaUp(plantedReq), 'sq m'),
      mainCauses.includes('Z-GREEN'),
    ),
  );
  rows.push(rowOf(R['B-FIRE'], 'tower', fig(`${fmtM2(R['B-FIRE'].params.width)} uncovered lane all round`, R['B-FIRE'].params.width, 'm'), fig('Inside the setback ring, measured from any planned road line'), tower.allowed));
  rows.push(rowOf(R['B-FACADE'], null, fig(`Road-facing line > 1/${R['B-FACADE'].params.perimeterDivisor} of perimeter and ≤ ${R['B-FACADE'].params.maxDistance} m from the road`), fig('Checked on every design'), mainCauses.includes('B-FACADE')));
  rows.push(rowOf(R['B-BACKLOT'], null, fig('Plots not on a public road'), fig('Not covered; private roads count as neighbours'), false, true));
  rows.push(rowOf(R['B-SAMEPLOT'], null, fig('Several buildings on one plot'), fig('One building per design'), false, true));
  // Parking.
  const p = env.type.params;
  const parkText = env.type.hasUnits ? `Greater of 1 per unit ≥ ${p.parkingUnitMinSize} sq m and 1 per ${p.parkingAreaPerSpace} sq m` : `1 per ${p.parkingAreaPerSpace} sq m`;
  rows.push(rowOf(R['P-PARK'], null, fig(parkText, p.parkingAreaPerSpace, 'sq m'), fig(`${fmtInt(Math.ceil(capForOpen / p.parkingAreaPerSpace))} spaces at least at the cap; ${env.input.countParking ? 'counted in floor area (our reading, no ruling found)' : 'in basements outside floor area'}; ${MODEL.parkingAreaPerSpace} sq m a space`), false, true));
  rows.push(rowOf(R['N-RETAIL-2005'], null, fig('Covers this zone'), fig('Not modelled'), false, true));
  rows.push(rowOf(R['N-NOT-MODELLED'], null, fig('Own conditions'), fig('Not modelled'), false, true));
  return rows;
}
