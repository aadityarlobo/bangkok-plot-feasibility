// The rule table as data. Every legal number the engine uses is read from here.
// Sources: research/regulations.md section 2 (rule ids), research/risk-checks.md checks 1, 3, 5 and 7.
// Verification follows risk-checks.md check 5: numbers matched in ASA's copy and the Krisdika text on
// Longdo Law are 'legal text, two sources'; MR 68 additions carried by ASA alone stay 'secondary copy'.

import type { BuildingType } from '../types';
import type { BuildingTypeEntry, RuleEntry, ZoneParams } from './types';

const URL_PLAN = 'https://download.asa.or.th/03media/04law/cpa/mr56-bma.pdf';
const URL_MR33 = 'https://download.asa.or.th/03media/04law/cba/mr/mr35-33-upd69.pdf';
const URL_MR33_B = 'https://law.longdo.com/law/179/sub14058';
const URL_MR55 = 'http://law.longdo.com/law/179/sub13869';
const URL_BKK = 'https://download.asa.or.th/03media/04law/cba/bb/bb44-03.pdf';
const URL_BMA_GIS = 'https://cpudgiapp.bangkok.go.th/arcgis/rest/services';

const PLAN = 'Bangkok Comprehensive Plan B.E. 2556 (Ministerial Regulation, 2013)';
const MR33 = 'Ministerial Regulation No. 33 (B.E. 2535) as amended by No. 50';
const MR55 = 'Ministerial Regulation No. 55 (B.E. 2543)';
const BKK = 'Bangkok Building Control Ordinance B.E. 2544';

export const RULES = {
  'Z-USE-Y10': {
    id: 'Z-USE-Y10',
    family: 'use',
    label: 'Condominium allowed in ย.10',
    statement: 'A condominium of any size is allowed in zone ย.10: no road-width or station condition applies to it.',
    source: { document: PLAN, clause: 'clause 17 (prohibited-use list, items 1 to 29)', thai: null, english: 'No item of the ย.10 prohibited list covers a condominium (read item by item).', url: URL_PLAN },
    verification: 'legal text',
    params: {},
  },
  'Z-USE-OFFICE': {
    id: 'Z-USE-OFFICE',
    family: 'use',
    label: 'Office over 10,000 sq m: road or station',
    statement:
      'An office with more than 10,000 sq m of operating area is allowed only within 500 m of a rail station platform, or on a public road at least 12 m wide with at least 12 m of frontage. ' +
      'On the road route two more conditions apply. The road must stay at least 12 m wide all the way to where it joins another public road, and that road must be at least 12 m wide on one side and 8 m on the other. ' +
      'The plot must also be within 200 m of that road. We have no data to test these two, so they are assumed, not verified.',
    source: {
      document: PLAN,
      clause: 'clause 17(10), with clauses 36(2) and 37',
      thai: 'สำนักงานที่มีพื้นที่ประกอบการเกิน ๑๐,๐๐๐ ตารางเมตร เว้นแต่ที่ตั้งอยู่ริมถนนสาธารณะที่มีขนาดเขตทางไม่น้อยกว่า ๑๒ เมตร',
      english: 'Offices with more than 10,000 sq m of operating area, except on a public road with a right-of-way of at least 12 m (or within 500 m of a station).',
      url: URL_PLAN,
    },
    verification: 'legal text',
    params: { areaThreshold: 10000, minRoadWidth: 12, minFrontage: 12, stationRadius: 500, joinRoadWidth: 12, joinRoadOtherSide: 8, joinReach: 200 },
  },
  'Z-STATION': {
    id: 'Z-STATION',
    family: 'use',
    label: 'Station distance measured from the platform',
    statement: 'The 500 m station distance is measured from the edge of the station platform.',
    source: { document: PLAN, clause: 'clause 37', thai: 'ให้วัดระยะจากแนวเขตชานชาลาสถานีรถไฟฟ้าขนส่งมวลชน', english: 'Measure the distance from the edge of the mass-transit station platform.', url: URL_PLAN },
    verification: 'legal text',
    params: {},
  },
  'Z-FAR': {
    id: 'Z-FAR',
    family: 'area',
    label: 'Floor area ratio',
    statement: 'Total floor area of all storeys may not exceed the zone floor area ratio times the plot area.',
    source: { document: PLAN, clause: 'clause 17(1)', thai: 'มีอัตราส่วนพื้นที่อาคารรวมต่อพื้นที่ดินไม่เกิน ๘ : ๑', english: 'Floor area ratio not more than 8:1.', url: URL_PLAN },
    verification: 'legal text',
    params: {},
  },
  'Z-BONUS': {
    id: 'Z-BONUS',
    family: 'area',
    label: 'Floor area bonus',
    statement: 'The floor area ratio may rise by up to 20% in total: affordable housing (extra floor area at most 4 times the affordable area), water retention (1 cubic metre per 50 sq m of land for each 5%), or a certified green building (5% per level, levels 1 to 4).',
    source: {
      document: PLAN,
      clause: 'clauses 51, 52, 55, 56, 57',
      thai: 'ให้มีอัตราส่วนพื้นที่อาคารรวมต่อพื้นที่ดินรวมกันเพิ่มได้ไม่เกินร้อยละยี่สิบ',
      english: 'All bonuses together may raise the floor area ratio by no more than 20%.',
      url: URL_PLAN,
    },
    verification: 'legal text',
    params: { affordableMultiple: 4, waterVolumePerStep: 1, waterPlotAreaPerVolume: 50, greenPctPerLevel: 5 },
  },
  'Z-BONUS-PUBLIC': {
    id: 'Z-BONUS-PUBLIC',
    family: 'area',
    label: 'Public space and park-and-ride bonuses',
    statement: 'The public open space and public parking bonuses are for public buildings only, so they are not offered here.',
    source: { document: PLAN, clause: 'clauses 53, 54; MR 55 clause 1 (definition of public building)', thai: null, english: 'Only buildings defined as public buildings may use these routes.', url: URL_PLAN },
    verification: 'legal text',
    params: {},
  },
  'Z-OSR': {
    id: 'Z-OSR',
    family: 'open',
    label: 'Open space ratio',
    statement: 'Uncovered open space must be at least the zone share of the total floor area.',
    source: { document: PLAN, clause: 'clause 17(2)', thai: 'มีอัตราส่วนของที่ว่างต่อพื้นที่อาคารรวมไม่น้อยกว่าร้อยละสี่', english: 'Open space at least 4% of the total floor area.', url: URL_PLAN },
    verification: 'legal text',
    params: {},
  },
  'Z-GREEN': {
    id: 'Z-GREEN',
    family: 'open',
    label: 'Planted share of open space',
    statement: 'At least half of the open space must be permeable ground for planting. We read this as half of the required open space; the paved fire lane does not count unless the switch says so.',
    source: { document: PLAN, clause: 'clause 17(2)', thai: 'ให้มีพื้นที่น้ำซึมผ่านได้เพื่อปลูกต้นไม้ไม่น้อยกว่าร้อยละห้าสิบของพื้นที่ว่าง', english: 'Permeable planting area at least 50% of the open space.', url: URL_PLAN },
    verification: 'legal text',
    params: {},
  },
  'Z-L2': {
    id: 'Z-L2',
    family: 'setback',
    label: 'Listed roadside planted strip',
    statement: 'Listed roads need a 2 m planted strip; no listed road touches ย.10-4 in the plan in force, so it is not applied.',
    source: { document: PLAN, clause: 'clause 40(1); city plan map, open-space line layer', thai: 'ให้มีที่ว่างห่างจากแนวเขตทางไม่น้อยกว่า ๒ เมตร เพื่อปลูกต้นไม้', english: 'Keep open space at least 2 m from the road line, for planting.', url: URL_BMA_GIS },
    verification: 'legal text',
    params: { strip: 2 },
  },
  'Z-L3': {
    id: 'Z-L3',
    family: 'setback',
    label: 'Waterside planted strip',
    statement: 'Along a public waterway keep a planted strip: 3 m if the waterway is under 10 m wide, 6 m if wider.',
    source: { document: PLAN, clause: 'clause 40(2)', thai: null, english: 'Waterway under 10 m wide: at least 3 m planted strip; 10 m or wider: at least 6 m.', url: URL_PLAN },
    verification: 'legal text',
    params: { narrowWidth: 10, narrowStrip: 3, wideStrip: 6 },
  },
  'R-PLANNED': {
    id: 'R-PLANNED',
    family: 'setback',
    label: 'Planned road line',
    statement: 'Where the plan widens a road, setbacks and the fire lane are measured from the planned road line. The frontage width tests and the height slope keep the existing width (our cautious reading).',
    source: { document: `${PLAN}; ${MR33}`, clause: 'Plan clause 36; MR 33 clause 3 paragraph 3; plan roads ข38 and ข41 (16 m)', thai: null, english: 'The planned line of a plan road counts as the road line for building-control setbacks.', url: URL_PLAN },
    verification: 'legal text',
    params: {},
  },
  'B-HR': {
    id: 'B-HR',
    family: 'use',
    label: 'High-rise building',
    statement: 'A building 23.00 m or taller, measured from the ground to the roof deck, is a high-rise building.',
    source: { document: MR33, clause: 'clause 1', thai: 'มีความสูงตั้งแต่ 23.00 เมตรขึ้นไป', english: 'With a height of 23.00 m or more.', url: URL_MR33 },
    verification: 'legal text, two sources',
    params: { heightThreshold: 23 },
  },
  'B-XL': {
    id: 'B-XL',
    family: 'use',
    label: 'Extra-large building',
    statement: 'A building with 10,000 sq m or more of floor area in total, or on any one floor, is an extra-large building.',
    source: { document: MR33, clause: 'clause 1', thai: 'พื้นที่รวมกันทุกชั้นหรือชั้นหนึ่งชั้นใด ... ตั้งแต่ 10,000 ตารางเมตรขึ้นไป', english: 'Floor area of all storeys together, or of any one storey, of 10,000 sq m or more.', url: URL_MR33 },
    verification: 'legal text, two sources',
    params: { areaThreshold: 10000 },
  },
  'B-FRONT': {
    id: 'B-FRONT',
    family: 'frontage',
    label: 'Frontage for a high-rise or extra-large building',
    statement: 'A high-rise or extra-large building needs a plot side at least 12.00 m long on a public road at least 10.00 m wide; above 30,000 sq m the road must be at least 18.00 m wide. The road must continue at that width to another public road (assumed, not verified).',
    source: { document: MR33, clause: 'clause 2', thai: 'ยาวไม่น้อยกว่า 12.00 เมตร ติดถนนสาธารณะที่มีเขตทางกว้างไม่น้อยกว่า 10.00 เมตร', english: 'At least 12.00 m long, on a public road with a right-of-way at least 10.00 m wide.', url: URL_MR33_B },
    verification: 'legal text, two sources',
    params: { minFrontage: 12, minRoadWidth: 10, largeAreaThreshold: 30000, largeRoadWidth: 18 },
  },
  'B-FIRE': {
    id: 'B-FIRE',
    family: 'open',
    label: 'Fire lane',
    statement: 'A high-rise or extra-large building needs an uncovered road at least 6.00 m wide all around it for fire engines.',
    source: { document: MR33, clause: 'clause 3', thai: 'ถนนที่มีผิวการจราจรกว้างไม่น้อยกว่า 6.00 เมตร ที่ปราศจากสิ่งปกคลุมโดยรอบอาคาร', english: 'A road with a surface at least 6.00 m wide, uncovered, all around the building.', url: URL_MR33 },
    verification: 'legal text, two sources',
    params: { width: 6 },
  },
  'B-HR-SB': {
    id: 'B-HR-SB',
    family: 'setback',
    label: 'High-rise setback',
    statement: 'Every part of a high-rise or extra-large building, above or below ground, must be at least 6.00 m from neighbouring land and from public roads.',
    source: { document: MR33, clause: 'clause 4', thai: 'ต้องห่างจากเขตที่ดินของผู้อื่นหรือถนนสาธารณะไม่น้อยกว่า 6.00 เมตร', english: 'Must be at least 6.00 m from other people\'s land or a public road.', url: URL_MR33 },
    verification: 'legal text, two sources',
    params: { distance: 6 },
  },
  'B-FAR10': {
    id: 'B-FAR10',
    family: 'area',
    label: 'Absolute floor area cap',
    statement: 'A high-rise or extra-large building may not exceed a floor area ratio of 10:1.',
    source: { document: MR33, clause: 'clause 5', thai: 'ไม่เกิน 10 ต่อ 1', english: 'Not more than 10 to 1.', url: URL_MR33 },
    verification: 'legal text, two sources',
    params: { maxFar: 10 },
  },
  'B-BASEMENT': {
    id: 'B-BASEMENT',
    family: 'use',
    label: 'No dwellings below ground',
    statement:
      'In a high-rise or extra-large building, floors below ground need their own ventilation and waste-water systems, separate from the floors above. ' +
      'Those floors may not be used as dwellings. The tool places no dwellings below ground, so no number changes.',
    source: {
      document: MR33,
      clause: 'clause 7, paragraphs 1 and 2',
      thai: 'พื้นของอาคารที่ต่ำกว่าระดับพื้นดินตามวรรคหนึ่ง ห้ามใช้เป็นที่อยู่อาศัย',
      english: 'The floors below ground level under paragraph one may not be used as dwellings.',
      url: URL_MR33,
    },
    verification: 'legal text',
    params: {},
  },
  'B-ACCESS': {
    id: 'B-ACCESS',
    family: 'frontage',
    label: 'Fire access strip to the building',
    statement:
      'The 12.00 m frontage of a high-rise or extra-large building must stay at least 12.00 m wide all the way from the road to the building, kept clear for fire engines. ' +
      'This matters for a plot that reaches the road through a narrow neck. The tool tests the frontage length, not the width behind it, so check this on the drawing.',
    source: {
      document: MR33,
      clause: 'clause 2 paragraph 3',
      thai: 'ต้องมีความกว้างไม่น้อยกว่า 12.00 เมตร ยาวต่อเนื่องกันโดยตลอดจนถึงบริเวณที่ตั้งของอาคาร',
      english: 'Must be at least 12.00 m wide, continuous all the way to where the building stands, and kept clear for fire engines.',
      url: URL_MR33,
    },
    verification: 'legal text, two sources',
    params: { minWidth: 12 },
  },
  'B-OPEN-HR': {
    id: 'B-OPEN-HR',
    family: 'open',
    label: 'Open space, high-rise',
    statement: 'A high-rise or extra-large building needs open space of a share of the plot: 30% for dwellings, 10% for other uses.',
    source: { document: MR33, clause: 'clause 6', thai: 'ต้องมีที่ว่างไม่น้อยกว่าร้อยละ 30 ของพื้นที่ดินที่ใช้เป็นที่ตั้งอาคาร', english: 'Must have open space of at least 30% of the site (dwellings).', url: URL_MR33 },
    verification: 'legal text, two sources',
    params: {},
  },
  'B-OPEN-BKK': {
    id: 'B-OPEN-BKK',
    family: 'open',
    label: 'Open space, Bangkok',
    statement: 'Any building in Bangkok needs open space of a share of the plot: 30% for dwellings, 10% for other uses.',
    source: { document: BKK, clause: 'clause 52(1) and (2)', thai: 'ต้องมีที่ว่างไม่น้อยกว่า 30 ใน 100 ส่วนของพื้นที่ที่ดิน', english: 'Must have open space of at least 30 in 100 parts of the land (dwellings).', url: URL_BKK },
    verification: 'legal text, two sources',
    params: {},
  },
  'B-OPEN-55': {
    id: 'B-OPEN-55',
    family: 'open',
    label: 'Open space, largest floor',
    statement: 'Open space must be at least a share of the largest floor: 30% for dwellings, 10% for other uses.',
    source: { document: MR55, clause: 'clause 33', thai: 'ไม่น้อยกว่า ๓๐ ใน ๑๐๐ ส่วนของพื้นที่ชั้นใดชั้นหนึ่งที่มากที่สุดของอาคาร', english: 'At least 30 in 100 parts of the largest single floor of the building (dwellings).', url: URL_MR55 },
    verification: 'legal text, two sources',
    params: {},
  },
  'B-SB-ROAD': {
    id: 'B-SB-ROAD',
    family: 'setback',
    label: 'Road setback by road width',
    statement:
      'A building over 2 storeys or 8 m: road under 10 m wide, 6 m from the centre line; 10 to 20 m, a tenth of the width from the road line; over 20 m, 2 m. Any building on a road under 6 m: 3 m from the centre line. ' +
      'The Bangkok ordinance exempts a dwelling of up to 3 storeys or 10 m with up to 1,000 sq m of floor area, but the national rule still applies above 2 storeys or 8 m, so the tool applies it.',
    source: { document: `${MR55}; ${BKK}`, clause: 'MR 55 clause 41; BKK clause 50', thai: 'ให้ร่นแนวอาคารห่างจากเขตถนนสาธารณะอย่างน้อย ๑ ใน ๑๐ ของความกว้างของถนนสาธารณะ', english: 'Set the building line back from the public road line by at least one tenth of the road width.', url: URL_MR55 },
    verification: 'legal text, two sources',
    params: {
      appliesAboveStoreys: 2,
      appliesAboveHeight: 8,
      narrowRoadWidth: 10,
      narrowCentreDistance: 6,
      wideRoadWidth: 20,
      midShare: 0.1,
      wideDistance: 2,
      veryNarrowRoadWidth: 6,
      veryNarrowCentreDistance: 3,
    },
  },
  'B-SIDE-55': {
    id: 'B-SIDE-55',
    family: 'setback',
    label: 'Side walls with openings (national)',
    statement: 'Walls with windows or balconies: building up to 9 m high, 2 m from the boundary; over 9 m and under 23 m, 3 m. We assume every side wall has openings.',
    source: { document: MR55, clause: 'clause 50', thai: null, english: 'Openings within 2 m (up to 9 m high) or 3 m (9 to 23 m high) of the boundary are not allowed.', url: URL_MR55 },
    verification: 'legal text, two sources',
    params: { lowDistance: 2, highDistance: 3, heightThreshold: 9 },
  },
  'B-SIDE-BKK': {
    id: 'B-SIDE-BKK',
    family: 'setback',
    label: 'Side walls with openings (Bangkok)',
    statement: 'Walls with openings: up to the 2nd storey and 9 m, 2 m from the boundary; from the 3rd storey or above 9 m, 3 m.',
    source: { document: BKK, clause: 'clause 54', thai: null, english: 'Up to the 2nd storey or 9 m: 2 m; 3rd storey and up or above 9 m: 3 m.', url: URL_BKK },
    verification: 'legal text, two sources',
    params: { lowDistance: 2, highDistance: 3, storeyThreshold: 3, heightThreshold: 9 },
  },
  'B-AROUND': {
    id: 'B-AROUND',
    family: 'setback',
    label: 'Clear space all around',
    statement: 'A building up to 15 m high keeps 1 m clear all around; above 15 m, 2 m.',
    source: { document: BKK, clause: 'clause 55', thai: null, english: 'Up to 15 m high: at least 1 m all around; above 15 m: at least 2 m.', url: URL_BKK },
    verification: 'legal text, two sources',
    params: { lowDistance: 1, highDistance: 2, heightThreshold: 15 },
  },
  'B-WATER': {
    id: 'B-WATER',
    family: 'setback',
    label: 'Waterway setback',
    statement: 'A building is set back from a public waterway: 3 m if it is under 10 m wide, 6 m if wider. From a lake or the sea it is 12 m. The tool treats every waterway edge as a canal or river and does not model a lake or the sea.',
    source: { document: MR55, clause: 'clause 42', thai: null, english: 'Waterway under 10 m wide: at least 3 m; 10 m or wider: at least 6 m; lake or sea: at least 12 m.', url: URL_MR55 },
    verification: 'legal text',
    params: { narrowWidth: 10, narrowDistance: 3, wideDistance: 6, lakeOrSeaDistance: 12 },
  },
  'B-CORNER': {
    id: 'B-CORNER',
    family: 'setback',
    label: 'Corner splay',
    statement: 'Where two roads 3 to 8 m wide meet at under 135 degrees, keep a chamfer with 4 m legs clear at the corner.',
    source: { document: BKK, clause: 'clause 51', thai: null, english: 'Corner of roads 3 to 8 m wide at under 135 degrees: chamfer with legs of at least 4 m.', url: URL_BKK },
    verification: 'secondary copy',
    params: { minRoadWidth: 3, maxRoadWidth: 8, maxAngleDeg: 135, leg: 4 },
  },
  'B-HEIGHT': {
    id: 'B-HEIGHT',
    family: 'height',
    label: 'Height slope from the road',
    statement: 'The height at any point may not exceed twice the horizontal distance from that point to the far side of the nearest public road.',
    source: { document: `${MR55}; ${BKK}`, clause: 'MR 55 clause 44; BKK clause 49', thai: 'ความสูงของอาคารไม่ว่าจากจุดหนึ่งจุดใด ต้องไม่เกินสองเท่าของระยะราบ', english: 'The height of the building at any point may not exceed twice the horizontal distance.', url: URL_MR55 },
    verification: 'legal text, two sources',
    params: { factor: 2 },
  },
  'B-HEIGHT-2': {
    id: 'B-HEIGHT-2',
    family: 'height',
    label: 'Two roads',
    statement: 'Corner of two unequal roads: measure to the wider road if the building is no longer than 60 m along the narrower one. Two parallel unequal roads no more than 60 m apart: measure to the wider road if the building is no wider than 60 m along it.',
    source: { document: MR55, clause: 'clauses 45 and 46', thai: 'ไม่เกิน ๖๐ เมตร และส่วนกว้างของอาคารตามแนวถนนสาธารณะที่กว้างกว่าไม่เกิน ๖๐ เมตร', english: 'Not more than 60 m apart, and the building no wider than 60 m along the wider road.', url: URL_MR55 },
    verification: 'legal text, two sources',
    params: { maxRoadSpacing: 60, maxBuildingLength: 60 },
  },
  'B-HEIGHT-80': {
    id: 'B-HEIGHT-80',
    family: 'height',
    label: 'Wide-road height rule',
    statement: 'Within 100 m of a road at least 80 m wide, with an access at least 12 m wide to it, height is measured from the widest road. Not checked: the tool has no road of that width in this zone.',
    source: { document: BKK, clause: 'clause 49 paragraph 2', thai: null, english: 'On or within 100 m of a public road at least 80 m wide: measure from the widest road.', url: URL_BKK },
    verification: 'legal text, two sources',
    params: { wideRoadWidth: 80, reach: 100 },
  },
  'B-FACADE': {
    id: 'B-FACADE',
    family: 'frontage',
    label: 'Road-facing building line',
    statement: 'A building on a public road must have its road-facing line longer than 1/8 of its outer perimeter and no more than 20 m from the road. This binds every building on a public road, towers included.',
    source: {
      document: BKK,
      clause: 'clauses 52(3), 52(6) and 53',
      thai: 'แนวอาคารด้านที่ประชิดติดริมทางสาธารณะ ต้องมีความยาวมากกว่า 1 ใน 8 ส่วนของความยาวเส้นรอบรูปภายนอกของอาคาร',
      english: 'The building line on the public road must be longer than 1 in 8 parts of the outer perimeter of the building.',
      url: URL_BKK,
    },
    verification: 'legal text, two sources',
    params: { perimeterDivisor: 8, maxDistance: 20 },
  },
  'B-BACKLOT': {
    id: 'B-BACKLOT',
    family: 'frontage',
    label: 'Plot not on a public road',
    statement: 'A plot not on a public road follows a different rule (front open space 6 or 12 m and a 6 m access road). This tool does not cover it; a private road edge is treated as a neighbour edge.',
    source: { document: BKK, clause: 'clause 52(6)', thai: 'ที่ไม่อยู่ริมทางสาธารณะ ให้มีที่ว่างด้านหน้ากว้างไม่น้อยกว่า 6 เมตร', english: 'Not on a public road: front open space at least 6 m wide.', url: URL_BKK },
    verification: 'legal text, two sources',
    params: {},
  },
  'B-SAMEPLOT': {
    id: 'B-SAMEPLOT',
    family: 'setback',
    label: 'Two buildings on one plot',
    statement: 'Spacing between buildings on one plot applies only to several buildings; every design here is one building on one piece.',
    source: { document: MR55, clause: 'clause 48 (as replaced by MR 61)', thai: null, english: 'Window walls 4 to 6 m apart by height.', url: 'https://download.asa.or.th/03media/04law/cba/mr/mr43-55-upd68.pdf' },
    verification: 'secondary copy',
    params: {},
  },
  'P-PARK': {
    id: 'P-PARK',
    family: 'parking',
    label: 'Parking',
    statement:
      'Condominium: one space per unit of 60 sq m or more; a large building takes the greater of that and one space per 120 sq m. Office: one space per 60 sq m. Shown as a minimum. ' +
      'The office count applies once office rooms reach 300 sq m in total, and the ordinance leaves out toilets, lifts, vaults and unused archive rooms; the tool counts all floor area, which errs on the side of more parking.',
    source: { document: BKK, clause: 'clauses 83(3), 83(6), 84(3), 84(6), 84(16), 85', thai: 'อาคารอยู่อาศัยรวมหรืออาคารชุด ให้มีที่จอดรถ 1 คันต่อ 1 ห้องชุด', english: 'A condominium shall have 1 parking space per unit.', url: URL_BKK },
    verification: 'secondary copy',
    params: { officeRoomsThreshold: 300 },
  },
  'B-REAR-WALK': {
    id: 'B-REAR-WALK',
    family: 'setback',
    label: 'Rear walkway, commercial buildings',
    statement:
      'A commercial building needs an uncovered walkway at least 2 m wide behind it, kept free of anything that blocks it. ' +
      'Whether an office counts as a commercial building under this ordinance was not checked. Every design here keeps at least 2 m clear from each neighbour edge, so it would be met.',
    source: { document: BKK, clause: 'clause 52(7)', thai: 'จะต้องมีที่ว่างโดยปราศจากสิ่งปกคลุมเป็นทางเดินหลังอาคารได้ถึงกัน กว้างไม่น้อยกว่า 2 เมตร', english: 'Must have uncovered open space as a walkway behind the building, linking through, at least 2 m wide.', url: URL_BKK },
    verification: 'secondary copy',
    params: { width: 2 },
  },
  'N-AREA-HEIGHT': {
    id: 'N-AREA-HEIGHT',
    family: 'height',
    label: 'No area-specific height limit found',
    statement: 'No area-specific height limit was found for this zone. Searched: the plan text for ย.10; every layer of the BMA map server (no height, aviation or conservation layer; ordinance areas BD 7.1 and 7.2 only); airport layer (none here). "None found", not "none exist".',
    source: { document: 'Bangkok city plan map server and the Comprehensive Plan B.E. 2556 text', clause: 'every map layer and the ย.10 plan text searched', thai: null, english: 'Search result, not a rule.', url: URL_BMA_GIS },
    verification: 'not verified',
    params: {},
  },
  'N-RETAIL-2005': {
    id: 'N-RETAIL-2005',
    family: 'use',
    label: '2005 retail ordinance covers this zone',
    statement: 'The 2005 Bangkok ordinance on retail and wholesale buildings (area 3) covers the whole zone. It is not modelled: it bears on shops of 300 sq m or more, not on the building types here.',
    source: { document: 'Bangkok ordinance B.E. 2548 on retail and wholesale buildings', clause: 'area 3 (BD 7.1)', thai: null, english: 'Ordinance area recorded on the BMA map server.', url: 'http://www.ratchakitcha.soc.go.th/DATA/PDF/2548/00156929.PDF' },
    verification: 'secondary copy',
    params: {},
  },
  'N-NOT-MODELLED': {
    id: 'N-NOT-MODELLED',
    family: 'use',
    label: 'Hotels and retail are not modelled',
    statement: 'Hotels (over 80 rooms) and retail (over 5,000 sq m) have their own road and station conditions in this zone. The tool does not model them.',
    source: { document: PLAN, clause: 'clause 17(8), 17(9)', thai: null, english: 'Hotel and commerce items of the ย.10 list.', url: URL_PLAN },
    verification: 'legal text',
    params: {},
  },
} satisfies Record<string, RuleEntry>;

export type RuleId = keyof typeof RULES;

/** Zone ย.10-4 (Plan 2556 clause 17). The bake checks the city's FAR and OSR equal these. */
export const ZONE_Y10_4: ZoneParams = {
  code: 'ย.10-4',
  planVersion: 'Plan 2556 (2013) with the 2026 BMA amendment',
  far: 8,
  osr: 0.04,
  plantedShare: 0.5,
  bonusCeiling: 0.2,
  bonusStepPct: 5,
};

export const ZONES: Record<string, ZoneParams> = { [ZONE_Y10_4.code]: ZONE_Y10_4 };

/** Building types. Each is one parameter set; the engine has no type-specific branches beyond these numbers. */
export const BUILDING_TYPES: Record<BuildingType, BuildingTypeEntry> = {
  condo: {
    id: 'condo',
    label: 'Condominium',
    hasUnits: true,
    saleableWord: 'sellable',
    useRuleId: 'Z-USE-Y10',
    sizeCondition: null,
    params: {
      openPlotShareHighRise: 0.3,
      openPlotShareBangkok: 0.3,
      openLargestFloorShare: 0.3,
      parkingAreaPerSpace: 120,
      parkingUnitMinSize: 60,
      parkingPerUnit: 1,
    },
  },
  office: {
    id: 'office',
    label: 'Office',
    hasUnits: false,
    saleableWord: 'lettable',
    useRuleId: 'Z-USE-OFFICE',
    sizeCondition: {
      ruleId: 'Z-USE-OFFICE',
      areaThreshold: RULES['Z-USE-OFFICE'].params.areaThreshold,
      minRoadWidth: RULES['Z-USE-OFFICE'].params.minRoadWidth,
      minFrontage: RULES['Z-USE-OFFICE'].params.minFrontage,
      stationRadius: RULES['Z-USE-OFFICE'].params.stationRadius,
    },
    params: {
      // MR 33 clause 6(2), BKK clause 52(2), MR 55 clause 33(2): 10% for non-residential buildings.
      openPlotShareHighRise: 0.1,
      openPlotShareBangkok: 0.1,
      openLargestFloorShare: 0.1,
      // BKK clause 84(6): 1 space per 60 sq m; the large-building 1 per 120 sq m is smaller, so 60 governs.
      parkingAreaPerSpace: 60,
      parkingUnitMinSize: null,
      parkingPerUnit: null,
    },
  },
};

/** Thai land units (1 rai = 4 ngan = 400 square wah = 1,600 sq m). */
export const THAI_UNITS = { sqmPerRai: 1600, sqmPerNgan: 400, sqmPerWah: 4 } as const;
