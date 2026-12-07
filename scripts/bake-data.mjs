#!/usr/bin/env node
// Bakes static site data for zone ย.10-4 (Sukhumvit Soi 23 to 53, Watthana) from the
// Bangkok Metropolitan Administration GIS server into data/baked/.
// Node 24, standard library only. Re-run: node scripts/bake-data.mjs
//
// Method: every layer is queried by envelope (zone bbox + margin) for OBJECTIDs, then
// features are fetched by OBJECTID chunks (never by offset: offset paging returns
// duplicates past ~1,600 results) and de-duplicated. The 300 m / 1.5 km distance
// filters are applied locally against the zone polygon, in metres, so the result does
// not depend on the server's buffer behaviour.

import { mkdir, writeFile, readdir, stat, readFile, rm } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(HERE, '..', 'data', 'baked');
const BASE = 'https://cpudgiapp.bangkok.go.th/arcgis/rest/services';
const UA = 'Mozilla/5.0 (compatible; static-data-bake/1.0)';
const MAX_INFLIGHT = 2;
const BUFFER_M = 300;
const STATION_M = 1500;
const SIZE_LIMIT = 6 * 1024 * 1024;
const CREDIT = 'Bangkok Metropolitan Administration, Department of City Planning and Urban Development';

const L = {
  zone: 'GI_Platform/BMAGI_Planing/MapServer/1',
  buildings: 'Basemap_Service/CPUD_Basemap_2568/MapServer/5',
  centrelines: 'Basemap_Service/CPUD_Basemap_2568/MapServer/7',
  roadArea: 'Basemap_Service/CPUD_Basemap_2568/MapServer/9',
  roadMain: 'ROAD/ROAD_BMA/MapServer/0',
  roadDistrict: 'ROAD/ROAD_BMA/MapServer/1',
  roadOther: 'ROAD/ROAD_BMA/MapServer/2',
  stations: 'GI_Platform/BMAGI_Thematic/MapServer/36',
};

// ---------- polite HTTP ----------
let inflight = 0;
const waiters = [];
let requestCount = 0;
async function slot() {
  if (inflight < MAX_INFLIGHT) { inflight++; return; }
  await new Promise((r) => waiters.push(r));
  inflight++;
}
function release() { inflight--; const w = waiters.shift(); if (w) w(); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function query(layer, params, tries = 6) {
  const url = `${BASE}/${layer}/query`;
  const body = new URLSearchParams(params).toString();
  let lastErr;
  for (let i = 0; i < tries; i++) {
    await slot();
    try {
      requestCount++;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body,
        signal: AbortSignal.timeout(90_000),
      });
      const text = await res.text();
      if (!res.ok) throw new Error(`HTTP ${res.status} ${text.slice(0, 200)}`);
      const j = JSON.parse(text);
      if (j.error) throw new Error(`server error ${JSON.stringify(j.error).slice(0, 300)}`);
      return j;
    } catch (e) {
      lastErr = e;
      const wait = 1000 * 2 ** i + Math.random() * 500;
      console.warn(`  retry ${i + 1}/${tries} ${layer}: ${e.message} (waiting ${Math.round(wait)} ms)`);
      await sleep(wait);
    } finally {
      release();
    }
  }
  throw new Error(`giving up on ${layer}: ${lastErr?.message}`);
}

// IDs inside an envelope; split the envelope if the server truncates.
async function idsInEnvelope(layer, env, depth = 0) {
  const j = await query(layer, {
    where: '1=1',
    geometry: JSON.stringify({ ...env, spatialReference: { wkid: 4326 } }),
    geometryType: 'esriGeometryEnvelope',
    inSR: '4326',
    spatialRel: 'esriSpatialRelIntersects',
    returnIdsOnly: 'true',
    f: 'json',
  });
  if (j.exceededTransferLimit) {
    if (depth > 5) throw new Error(`${layer}: id query still truncated at depth ${depth}`);
    const mx = (env.xmin + env.xmax) / 2, my = (env.ymin + env.ymax) / 2;
    const parts = [
      { xmin: env.xmin, ymin: env.ymin, xmax: mx, ymax: my },
      { xmin: mx, ymin: env.ymin, xmax: env.xmax, ymax: my },
      { xmin: env.xmin, ymin: my, xmax: mx, ymax: env.ymax },
      { xmin: mx, ymin: my, xmax: env.xmax, ymax: env.ymax },
    ];
    const all = new Set();
    for (const p of await Promise.all(parts.map((p) => idsInEnvelope(layer, p, depth + 1)))) for (const id of p) all.add(id);
    return [...all];
  }
  return [...new Set(j.objectIds || [])];
}

// Fetch features by OBJECTID chunks as GeoJSON (WGS84), de-duplicated; re-asks for missing ids.
async function featuresByIds(layer, ids, outFields, chunk = 400) {
  const byId = new Map();
  let pending = [...new Set(ids)].sort((a, b) => a - b);
  for (let round = 0; round < 4 && pending.length; round++) {
    const chunks = [];
    for (let i = 0; i < pending.length; i += chunk) chunks.push(pending.slice(i, i + chunk));
    await Promise.all(chunks.map(async (c) => {
      const j = await query(layer, {
        objectIds: c.join(','),
        outFields: outFields.join(','),
        returnGeometry: 'true',
        outSR: '4326',
        geometryPrecision: '7',
        f: 'geojson',
      });
      for (const f of j.features || []) {
        const id = f.properties?.OBJECTID ?? f.id;
        if (id == null) throw new Error(`${layer}: feature without OBJECTID`);
        if (!byId.has(id)) byId.set(id, f);
      }
    }));
    pending = pending.filter((id) => !byId.has(id));
    if (pending.length) { console.warn(`  ${layer}: ${pending.length} ids missing after round ${round + 1}, re-asking in smaller chunks`); chunk = Math.max(50, chunk >> 1); }
  }
  return { features: [...byId.values()], missing: pending };
}

// ---------- geometry (local metres) ----------
const THAI_DIGITS = /[๐-๙]/g;
const normDigits = (s) => (s == null ? s : String(s).replace(THAI_DIGITS, (d) => String(d.charCodeAt(0) - 0x0e50)));

let LON0 = 0, LAT0 = 0, MX = 1, MY = 1;
function setOrigin(lon, lat) {
  const p = (lat * Math.PI) / 180;
  LON0 = lon; LAT0 = lat;
  MY = 111132.92 - 559.82 * Math.cos(2 * p) + 1.175 * Math.cos(4 * p);
  MX = 111412.84 * Math.cos(p) - 93.5 * Math.cos(3 * p);
}
const toXY = ([lon, lat]) => [(lon - LON0) * MX, (lat - LAT0) * MY];

function polysOf(geom) {
  if (!geom) return [];
  if (geom.type === 'Polygon') return [geom.coordinates];
  if (geom.type === 'MultiPolygon') return geom.coordinates;
  return [];
}
function linesOf(geom) {
  if (!geom) return [];
  if (geom.type === 'LineString') return [geom.coordinates];
  if (geom.type === 'MultiLineString') return geom.coordinates;
  return [];
}

// Zone in metres: all rings (even-odd), all segments, and a grid index of segments.
function buildZoneIndex(geom) {
  const rings = polysOf(geom).flat().map((r) => r.map(toXY));
  const segs = [];
  for (const r of rings) for (let i = 0; i < r.length - 1; i++) segs.push([r[i], r[i + 1]]);
  const CELL = 100;
  const grid = new Map();
  for (let k = 0; k < segs.length; k++) {
    const [a, b] = segs[k];
    const x0 = Math.floor(Math.min(a[0], b[0]) / CELL), x1 = Math.floor(Math.max(a[0], b[0]) / CELL);
    const y0 = Math.floor(Math.min(a[1], b[1]) / CELL), y1 = Math.floor(Math.max(a[1], b[1]) / CELL);
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
      const key = x + ',' + y; if (!grid.has(key)) grid.set(key, []); grid.get(key).push(k);
    }
  }
  return { rings, segs, grid, CELL };
}
function pointInRings(pt, rings) {
  let inside = false;
  for (const r of rings) {
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [xi, yi] = r[i], [xj, yj] = r[j];
      if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}
function ptSeg(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  let t = l2 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}
function cross(o, a, b) { return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]); }
function segsIntersect(a, b, c, d) {
  const d1 = cross(c, d, a), d2 = cross(c, d, b), d3 = cross(a, b, c), d4 = cross(a, b, d);
  return ((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0));
}
function segSeg(a, b, c, d) {
  if (segsIntersect(a, b, c, d)) return 0;
  return Math.min(ptSeg(a, c, d), ptSeg(b, c, d), ptSeg(c, a, b), ptSeg(d, a, b));
}
// Minimum distance (m) from a set of paths (polygon rings or lines, lon/lat) to the zone; 0 if inside/overlapping.
function distToZone(paths, Z, limit) {
  const P = paths.map((p) => p.map(toXY));
  for (const p of P) for (const v of p) if (pointInRings(v, Z.rings)) return 0;
  // also zone inside the feature (e.g. a huge polygon containing the zone)
  if (Z.rings.length && Z.rings[0].length && P.length && pointInRings(Z.rings[0][0], P)) return 0;
  let best = Infinity;
  const reach = Math.ceil((limit + 1) / Z.CELL);
  for (const p of P) for (let i = 0; i < p.length - 1; i++) {
    const a = p[i], b = p[i + 1];
    const cand = new Set();
    const x0 = Math.floor(Math.min(a[0], b[0]) / Z.CELL) - reach, x1 = Math.floor(Math.max(a[0], b[0]) / Z.CELL) + reach;
    const y0 = Math.floor(Math.min(a[1], b[1]) / Z.CELL) - reach, y1 = Math.floor(Math.max(a[1], b[1]) / Z.CELL) + reach;
    if ((x1 - x0) * (y1 - y0) > 4000) { for (let k = 0; k < Z.segs.length; k++) cand.add(k); }
    else for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (const k of Z.grid.get(x + ',' + y) || []) cand.add(k);
    for (const k of cand) {
      const d = segSeg(a, b, Z.segs[k][0], Z.segs[k][1]);
      if (d < best) { best = d; if (best === 0) return 0; }
    }
  }
  if (P.length === 1 && P[0].length === 1) { // a single point
    for (const [a, b] of Z.segs) best = Math.min(best, ptSeg(P[0][0], a, b));
  }
  return best;
}

// ---------- rounding / cleaning ----------
const rnd = (v, d) => { const f = 10 ** d; return Math.round(v * f) / f; };
function cleanPath(path, d, closed) {
  const out = [];
  for (const [x, y] of path) {
    const p = [rnd(x, d), rnd(y, d)];
    const last = out[out.length - 1];
    if (!last || last[0] !== p[0] || last[1] !== p[1]) out.push(p);
  }
  if (closed) {
    if (out.length && (out[0][0] !== out[out.length - 1][0] || out[0][1] !== out[out.length - 1][1])) out.push([...out[0]]);
    return out.length >= 4 ? out : null;
  }
  return out.length >= 2 ? out : null;
}
function cleanPolygonGeom(geom, d) {
  const polys = [];
  for (const poly of polysOf(geom)) {
    const outer = cleanPath(poly[0], d, true);
    if (!outer) continue;
    const holes = poly.slice(1).map((r) => cleanPath(r, d, true)).filter(Boolean);
    polys.push([outer, ...holes]);
  }
  if (!polys.length) return null;
  return polys.length === 1 ? { type: 'Polygon', coordinates: polys[0] } : { type: 'MultiPolygon', coordinates: polys };
}
function cleanLineGeom(geom, d) {
  const parts = linesOf(geom).map((l) => cleanPath(l, d, false)).filter(Boolean);
  if (!parts.length) return null;
  return parts.length === 1 ? { type: 'LineString', coordinates: parts[0] } : { type: 'MultiLineString', coordinates: parts };
}
const num = (v) => (v == null || v === '' || !Number.isFinite(Number(v)) || Number(v) <= 0 ? null : rnd(Number(v), 2));

// Clip polygon rings to an envelope (Sutherland-Hodgman). Concave shapes may keep
// zero-width slivers along the box edge, which is harmless for drawing a ground fill.
function clipPolygons(geom, env) {
  const edges = [
    [(p) => p[0] >= env.xmin, (a, b) => { const t = (env.xmin - a[0]) / (b[0] - a[0]); return [env.xmin, a[1] + t * (b[1] - a[1])]; }],
    [(p) => p[0] <= env.xmax, (a, b) => { const t = (env.xmax - a[0]) / (b[0] - a[0]); return [env.xmax, a[1] + t * (b[1] - a[1])]; }],
    [(p) => p[1] >= env.ymin, (a, b) => { const t = (env.ymin - a[1]) / (b[1] - a[1]); return [a[0] + t * (b[0] - a[0]), env.ymin]; }],
    [(p) => p[1] <= env.ymax, (a, b) => { const t = (env.ymax - a[1]) / (b[1] - a[1]); return [a[0] + t * (b[0] - a[0]), env.ymax]; }],
  ];
  const clipRing = (ring) => {
    let pts = ring.slice(0, -1);
    for (const [inside, cut] of edges) {
      const out = [];
      for (let i = 0; i < pts.length; i++) {
        const cur = pts[i], prev = pts[(i + pts.length - 1) % pts.length];
        if (inside(cur)) { if (!inside(prev)) out.push(cut(prev, cur)); out.push(cur); }
        else if (inside(prev)) out.push(cut(prev, cur));
      }
      pts = out;
      if (!pts.length) return null;
    }
    return pts.length >= 3 ? [...pts, pts[0]] : null;
  };
  const polys = [];
  for (const poly of polysOf(geom)) {
    const outer = clipRing(poly[0]);
    if (!outer) continue;
    polys.push([outer, ...poly.slice(1).map(clipRing).filter(Boolean)]);
  }
  if (!polys.length) return null;
  return { type: 'MultiPolygon', coordinates: polys };
}

// Clip a line geometry (lon/lat) to an envelope; returns a list of parts.
function clipLines(geom, env) {
  const parts = [];
  for (const line of linesOf(geom)) {
    let cur = [];
    for (let i = 0; i < line.length - 1; i++) {
      const [x0, y0] = line[i], [x1, y1] = line[i + 1];
      let t0 = 0, t1 = 1; const dx = x1 - x0, dy = y1 - y0; let ok = true;
      for (const [p, q] of [[-dx, x0 - env.xmin], [dx, env.xmax - x0], [-dy, y0 - env.ymin], [dy, env.ymax - y0]]) {
        if (p === 0) { if (q < 0) { ok = false; break; } continue; }
        const r = q / p;
        if (p < 0) { if (r > t1) { ok = false; break; } if (r > t0) t0 = r; }
        else { if (r < t0) { ok = false; break; } if (r < t1) t1 = r; }
      }
      if (!ok) { if (cur.length > 1) parts.push(cur); cur = []; continue; }
      const a = [x0 + t0 * dx, y0 + t0 * dy], b = [x0 + t1 * dx, y0 + t1 * dy];
      if (!cur.length) cur.push(a);
      cur.push(b);
      if (t1 < 1) { if (cur.length > 1) parts.push(cur); cur = []; }
    }
    if (cur.length > 1) parts.push(cur);
  }
  return parts.length ? { type: 'MultiLineString', coordinates: parts } : null;
}
const str = (v) => (v == null || String(v).trim() === '' ? null : String(v).trim());

function bboxOf(features) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const walk = (c) => { if (typeof c[0] === 'number') { x0 = Math.min(x0, c[0]); x1 = Math.max(x1, c[0]); y0 = Math.min(y0, c[1]); y1 = Math.max(y1, c[1]); } else c.forEach(walk); };
  for (const f of features) if (f.geometry) walk(f.geometry.coordinates);
  return [rnd(x0, 6), rnd(y0, 6), rnd(x1, 6), rnd(y1, 6)];
}
const fc = (features) => ({ type: 'FeatureCollection', features });

// ---------- main ----------
async function main() {
  const t0 = Date.now();
  await mkdir(OUT, { recursive: true });
  const sources = [];
  const warnings = [];

  // 1. zone
  console.log('zone: fetching ย.๑๐-๔ from', L.zone);
  const zj = await query(L.zone, { where: "LUP_SUBZON='ย.๑๐-๔'", outFields: '*', returnGeometry: 'true', outSR: '4326', geometryPrecision: '7', f: 'geojson' });
  const zf = zj.features || [];
  if (zf.length === 0) throw new Error('zone ย.๑๐-๔ not found');
  const zp = zf[0].properties;
  for (const f of zf) {
    if (f.properties.LUP_FAR !== 8 || f.properties.LUP_OSR !== 4) throw new Error(`zone ย.๑๐-๔ FAR/OSR are ${f.properties.LUP_FAR}/${f.properties.LUP_OSR}, expected 8/4`);
  }
  const zonePolys = zf.flatMap((f) => polysOf(f.geometry));
  const zoneGeomRaw = zonePolys.length === 1 ? { type: 'Polygon', coordinates: zonePolys[0] } : { type: 'MultiPolygon', coordinates: zonePolys };
  const zoneGeom = cleanPolygonGeom(zoneGeomRaw, 6);
  const zoneFeature = {
    type: 'Feature',
    geometry: zoneGeom,
    properties: {
      code: normDigits(zp.LUP_SUBZON), zone: normDigits(zp.LUP_ZONE), far: zp.LUP_FAR, osr: zp.LUP_OSR,
      name_th: str(zp.LUP_DEST), colour_th: str(zp.LUP_COLOUR), area_m2: zp['SHAPE.AREA'] != null ? Math.round(zp['SHAPE.AREA']) : null,
      plan: 'Bangkok Comprehensive Plan 2013 (B.E. 2556), land-use regulation map',
      source: `${BASE}/${L.zone}`,
    },
  };
  if (zoneFeature.properties.code !== 'ย.10-4') throw new Error(`unexpected zone code ${zoneFeature.properties.code}`);
  sources.push({ file: 'zone.json', service: `${BASE}/${L.zone.replace(/\/\d+$/, '')}`, layer: Number(L.zone.split('/').pop()), count: zf.length });

  const zb = bboxOf([zoneFeature]);
  setOrigin((zb[0] + zb[2]) / 2, (zb[1] + zb[3]) / 2);
  const Z = buildZoneIndex(zoneGeomRaw);
  const envFor = (m) => ({ xmin: zb[0] - m / MX, ymin: zb[1] - m / MY, xmax: zb[2] + m / MX, ymax: zb[3] + m / MY });
  const ENV = envFor(BUFFER_M + 30);
  const CLIP = envFor(BUFFER_M); // road lines are clipped to the zone bbox + 300 m
  console.log(`zone: ${zf.length} feature(s), ${Z.segs.length} edges, bbox ${zb.join(',')}`);

  // neighbours
  {
    const ids = await idsInEnvelope(L.zone, ENV);
    const { features } = await featuresByIds(L.zone, ids, ['OBJECTID', 'LUP_ZONE', 'LUP_SUBZON', 'LUP_FAR', 'LUP_OSR', 'LUP_DEST', 'LUP_COLOUR']);
    const zoneIds = new Set(zf.map((f) => f.properties.OBJECTID ?? f.id));
    const out = [];
    for (const f of features) {
      const id = f.properties.OBJECTID;
      if (zoneIds.has(id)) continue;
      const d = distToZone(polysOf(f.geometry).flat(), Z, BUFFER_M);
      if (d > BUFFER_M) continue;
      const g = cleanPolygonGeom(f.geometry, 6);
      if (!g) continue;
      const p = f.properties;
      out.push({ type: 'Feature', geometry: g, properties: { id, code: normDigits(p.LUP_SUBZON) || normDigits(p.LUP_ZONE), zone: normDigits(p.LUP_ZONE), far: p.LUP_FAR ?? null, osr: p.LUP_OSR ?? null, name_th: str(p.LUP_DEST), distance_m: Math.round(d) } });
    }
    out.sort((a, b) => a.properties.distance_m - b.properties.distance_m);
    await writeJSON('neighbours.json', fc(out));
    sources.push({ file: 'neighbours.json', service: `${BASE}/${L.zone.replace(/\/\d+$/, '')}`, layer: 1, count: out.length });
    console.log(`neighbours: ${out.length} zone polygons within ${BUFFER_M} m (of ${features.length} in envelope)`);
    globalThis.__neighbours = out;
  }

  // 2. buildings
  console.log('buildings: listing ids by envelope');
  const bIds = await idsInEnvelope(L.buildings, ENV);
  console.log(`buildings: ${bIds.length} ids in envelope, fetching`);
  const bRes = await featuresByIds(L.buildings, bIds, ['OBJECTID', 'BL_HEIGHT']);
  if (bRes.missing.length) warnings.push(`${bRes.missing.length} building ids could not be fetched`);
  const bStats = { envelope: bIds.length, noGeometry: 0, outside: 0, kept: 0, noHeight: 0, droppedDegenerate: 0 };
  const bKeep = [];
  for (const f of bRes.features) {
    if (!f.geometry || !polysOf(f.geometry).length) { bStats.noGeometry++; continue; }
    const d = distToZone(polysOf(f.geometry).flat(), Z, BUFFER_M);
    if (d > BUFFER_M) { bStats.outside++; continue; }
    bKeep.push({ f, d });
  }
  function buildingsAt(prec) {
    const feats = []; let degenerate = 0, noH = 0;
    for (const { f } of bKeep) {
      const g = cleanPolygonGeom(f.geometry, prec);
      if (!g) { degenerate++; continue; }
      const h = num(f.properties.BL_HEIGHT);
      if (h == null) noH++;
      feats.push({ type: 'Feature', geometry: g, properties: { h: h == null ? null : rnd(h, 1), id: f.properties.OBJECTID } });
    }
    feats.sort((a, b) => a.properties.id - b.properties.id);
    return { feats, degenerate, noH };
  }
  let bPrec = 6;
  let B = buildingsAt(bPrec);

  // 3. roads (register)
  const roadLayers = [['main', L.roadMain], ['district', L.roadDistrict], ['other', L.roadOther]];
  const roads = [];
  const roadStats = {};
  for (const [kind, layer] of roadLayers) {
    const ids = await idsInEnvelope(layer, ENV);
    const { features, missing } = await featuresByIds(layer, ids, ['OBJECTID', 'ROAD_NAME', 'ROAD_WIDTH', 'SURFACE_WIDTH', 'ROAD_LANE']);
    if (missing.length) warnings.push(`${missing.length} ${kind} road ids could not be fetched`);
    let kept = 0, noGeom = 0;
    for (const f of features) {
      const parts = linesOf(f.geometry);
      if (!parts.length) { noGeom++; continue; }
      if (distToZone(parts, Z, BUFFER_M) > BUFFER_M) continue;
      const g = cleanLineGeom(clipLines(f.geometry, CLIP), 6);
      if (!g) { noGeom++; continue; }
      const p = f.properties;
      roads.push({ type: 'Feature', geometry: g, properties: { id: p.OBJECTID, name: str(p.ROAD_NAME), width: num(p.ROAD_WIDTH), surface: num(p.SURFACE_WIDTH), lanes: num(p.ROAD_LANE), layer: kind, register: true } });
      kept++;
    }
    roadStats[kind] = { envelope: ids.length, kept, noGeometry: noGeom };
    sources.push({ file: 'roads.json', service: `${BASE}/${layer.replace(/\/\d+$/, '')}`, layer: Number(layer.split('/').pop()), count: kept });
    console.log(`roads ${kind}: ${kept} kept of ${ids.length} in envelope`);
  }

  // base-map centrelines (layer 7): add those the register lacks
  {
    const ids = await idsInEnvelope(L.centrelines, ENV);
    const { features } = await featuresByIds(L.centrelines, ids, ['OBJECTID', 'ROAD_NAME_T', 'RC_LANE']);
    // index register segments (metres)
    const CELL = 50, TOL = 15;
    const grid = new Map(); const segs = [];
    for (const r of roads) for (const l of linesOf(r.geometry)) {
      const m = l.map(toXY);
      for (let i = 0; i < m.length - 1; i++) {
        const k = segs.push([m[i], m[i + 1]]) - 1;
        const [a, b] = segs[k];
        for (let x = Math.floor((Math.min(a[0], b[0]) - TOL) / CELL); x <= Math.floor((Math.max(a[0], b[0]) + TOL) / CELL); x++)
          for (let y = Math.floor((Math.min(a[1], b[1]) - TOL) / CELL); y <= Math.floor((Math.max(a[1], b[1]) + TOL) / CELL); y++) {
            const key = x + ',' + y; if (!grid.has(key)) grid.set(key, []); grid.get(key).push(k);
          }
      }
    }
    const covered = (p) => { for (const k of grid.get(Math.floor(p[0] / CELL) + ',' + Math.floor(p[1] / CELL)) || []) if (ptSeg(p, segs[k][0], segs[k][1]) <= TOL) return true; return false; };
    let inArea = 0, added = 0;
    for (const f of features) {
      const parts = linesOf(f.geometry);
      if (!parts.length) continue;
      if (distToZone(parts, Z, BUFFER_M) > BUFFER_M) continue;
      const g = cleanLineGeom(clipLines(f.geometry, CLIP), 6);
      if (!g) continue;
      inArea++;
      let n = 0, c = 0;
      for (const l of linesOf(g)) {
        const m = l.map(toXY);
        for (let i = 0; i < m.length - 1; i++) {
          const [a, b] = [m[i], m[i + 1]];
          const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
          const steps = Math.max(1, Math.ceil(len / 5));
          for (let s = 0; s < steps; s++) { const t = (s + 0.5) / steps; n++; if (covered([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])])) c++; }
        }
      }
      if (n && c / n >= 0.5) continue;
      const lanes = num(parseFloat(f.properties.RC_LANE));
      roads.push({ type: 'Feature', geometry: g, properties: { id: f.properties.OBJECTID, name: str(f.properties.ROAD_NAME_T), width: null, surface: null, lanes, layer: 'other', register: false } });
      added++;
    }
    roadStats.basemapCentrelines = { envelope: ids.length, inArea, addedNotInRegister: added };
    sources.push({ file: 'roads.json', service: `${BASE}/${L.centrelines.replace(/\/\d+$/, '')}`, layer: 7, count: added });
    console.log(`roads basemap layer 7: ${inArea} in area, ${added} not covered by the register (added with register:false)`);
  }
  await writeJSON('roads.json', fc(roads));

  // road areas (layer 9)
  let roadAreaCount = 0, roadAreaNote = null;
  {
    const ids = await idsInEnvelope(L.roadArea, ENV);
    const { features } = await featuresByIds(L.roadArea, ids, ['OBJECTID', 'RDE_USE'], 100);
    const out = [];
    for (const f of features) {
      const rings = polysOf(f.geometry).flat();
      if (!rings.length) continue;
      if (distToZone(rings, Z, BUFFER_M) > BUFFER_M) continue;
      const g = cleanPolygonGeom(clipPolygons(f.geometry, CLIP), 6);
      if (!g) continue;
      out.push({ type: 'Feature', geometry: g, properties: { id: f.properties.OBJECTID, use: f.properties.RDE_USE ?? null } });
    }
    if (out.length) {
      await writeJSON('road_areas.json', fc(out));
      sources.push({ file: 'road_areas.json', service: `${BASE}/${L.roadArea.replace(/\/\d+$/, '')}`, layer: 9, count: out.length });
      roadAreaCount = out.length;
    } else {
      roadAreaNote = `layer 9 returned no polygons in the area (${ids.length} ids in envelope); road_areas.json skipped`;
      await rm(path.join(OUT, 'road_areas.json'), { force: true });
      warnings.push(roadAreaNote);
    }
    console.log(`road areas: ${out.length} polygons of ${ids.length} in envelope`);
  }

  // 4. stations
  let stations;
  {
    const ids = await idsInEnvelope(L.stations, envFor(STATION_M + 100));
    const { features } = await featuresByIds(L.stations, ids, ['OBJECTID', 'MS_NAME', 'MS_ROUTE', 'MS_COLOUR', 'UPDATE_YEAR']);
    stations = [];
    for (const f of features) {
      if (f.geometry?.type !== 'Point') continue;
      const c = f.geometry.coordinates;
      const d = distToZone([[c]], Z, STATION_M);
      if (d > STATION_M) continue;
      const p = f.properties;
      stations.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [rnd(c[0], 6), rnd(c[1], 6)] }, properties: { id: p.OBJECTID, name: str(p.MS_NAME), line: str(p.MS_ROUTE), colour: str(p.MS_COLOUR), survey_year_be: p.UPDATE_YEAR ?? null, distance_m: Math.round(d) } });
    }
    stations.sort((a, b) => a.properties.distance_m - b.properties.distance_m);
    await writeJSON('stations.json', fc(stations));
    sources.push({ file: 'stations.json', service: `${BASE}/${L.stations.replace(/\/\d+$/, '')}`, layer: 36, count: stations.length });
    console.log(`stations: ${stations.length} within ${STATION_M} m`);
  }

  await writeJSON('zone.json', zoneFeature);

  // buildings last so the size rule can see the other files
  await writeJSON('buildings.json', fc(B.feats));
  let total = await totalJsonSize();
  if (total > SIZE_LIMIT) {
    bPrec = 5;
    B = buildingsAt(bPrec);
    await writeJSON('buildings.json', fc(B.feats));
    total = await totalJsonSize();
    warnings.push(`total exceeded ${SIZE_LIMIT} bytes, buildings.json coordinates reduced to 5 decimals (~1.1 m)`);
  }
  bStats.kept = B.feats.length; bStats.noHeight = B.noH; bStats.droppedDegenerate = B.degenerate;
  sources.splice(2, 0, { file: 'buildings.json', service: `${BASE}/${L.buildings.replace(/\/\d+$/, '')}`, layer: 5, count: B.feats.length });
  console.log(`buildings: kept ${B.feats.length}, outside buffer ${bStats.outside}, no geometry ${bStats.noGeometry}, degenerate ${B.degenerate}, no height ${B.noH}`);

  // ---------- verification ----------
  const problems = [];
  const dupCheck = (name, feats, keyFn) => { const s = new Set(); let d = 0; for (const f of feats) { const k = keyFn(f); if (s.has(k)) d++; s.add(k); } if (d) problems.push(`${name}: ${d} duplicate ids`); return d; };
  dupCheck('buildings', B.feats, (f) => f.properties.id);
  dupCheck('roads', roads, (f) => `${f.properties.register ? f.properties.layer : 'basemap'}:${f.properties.id}`);
  let badRings = 0;
  for (const f of B.feats) for (const poly of polysOf(f.geometry)) for (const r of poly) {
    const a = r[0], b = r[r.length - 1];
    if (r.length < 4 || a[0] !== b[0] || a[1] !== b[1]) badRings++;
  }
  if (badRings) problems.push(`buildings: ${badRings} rings not closed or under 4 points`);
  let outside = 0;
  for (const f of B.feats) if (distToZone(polysOf(f.geometry).flat(), Z, BUFFER_M) > BUFFER_M + 2) outside++;
  if (outside) problems.push(`buildings: ${outside} beyond ${BUFFER_M} m after rounding`);
  const withH = B.feats.filter((f) => f.properties.h != null);
  const heights = withH.map((f) => f.properties.h).sort((a, b) => a - b);
  const q = (p) => heights[Math.min(heights.length - 1, Math.floor(p * heights.length))];
  const shareH = withH.length / B.feats.length;
  if (B.feats.length < 3000) problems.push(`buildings: only ${B.feats.length}, expected several thousand`);
  if (shareH < 0.95) problems.push(`buildings: only ${(shareH * 100).toFixed(1)}% with a height`);
  const tallest = [...withH].sort((a, b) => b.properties.h - a.properties.h).slice(0, 12);
  // names of the tallest, for the eye check only (not written to the data files)
  const tj = await query(L.buildings, { objectIds: tallest.map((f) => f.properties.id).join(','), outFields: 'OBJECTID,BL_NAME_T,BL_NAME_E,BL_HEIGHT', returnGeometry: 'false', f: 'json' });
  const names = new Map((tj.features || []).map((f) => [f.attributes.OBJECTID, f.attributes]));
  console.log('\ntallest buildings (centroid lon,lat; name from the BMA layer, not stored):');
  for (const f of tallest) {
    const ring = polysOf(f.geometry)[0][0];
    const cx = ring.reduce((s, p) => s + p[0], 0) / ring.length, cy = ring.reduce((s, p) => s + p[1], 0) / ring.length;
    const n = names.get(f.properties.id) || {};
    console.log(`  ${String(f.properties.h).padStart(6)} m  ${cx.toFixed(5)},${cy.toFixed(5)}  id ${f.properties.id}  ${str(n.BL_NAME_T) || ''} ${str(n.BL_NAME_E) || ''}`);
  }
  const roadsReg = roads.filter((r) => r.properties.register);
  const roadsW = roadsReg.filter((r) => r.properties.width != null);
  const roadsAllW = roads.filter((r) => r.properties.width != null);

  // ---------- meta ----------
  const meta = {
    fetched_at: new Date().toISOString(),
    zone: { code: 'ย.10-4', far: zoneFeature.properties.far, osr: zoneFeature.properties.osr, buffer_m: BUFFER_M, station_radius_m: STATION_M },
    sources,
    credit: CREDIT,
    counts: {
      buildings: { total: B.feats.length, with_height: withH.length, without_height: B.noH, tallest_m: heights[heights.length - 1] ?? null, median_m: q(0.5) ?? null, p90_m: q(0.9) ?? null, coordinate_decimals: bPrec },
      roads: { total: roads.length, register: roadsReg.length, register_with_legal_width: roadsW.length, basemap_only: roads.length - roadsReg.length, with_legal_width: roadsAllW.length, by_layer: roadStats },
      road_areas: roadAreaCount,
      neighbours: globalThis.__neighbours.length,
      stations: stations.length,
    },
    bbox: { zone: zb, buildings: bboxOf(B.feats), all: bboxOf([...B.feats, ...roads, zoneFeature]) },
    warnings,
  };
  await writeJSON('meta.json', meta);
  await writeReadme(meta, roadAreaNote);

  // ---------- sizes ----------
  console.log('\nfiles:');
  let raw = 0, gz = 0;
  for (const name of (await readdir(OUT)).sort()) {
    const buf = await readFile(path.join(OUT, name));
    const g = gzipSync(buf, { level: 9 }).length;
    raw += buf.length; gz += g;
    console.log(`  ${name.padEnd(18)} ${fmt(buf.length).padStart(10)} raw  ${fmt(g).padStart(10)} gzip`);
  }
  console.log(`  ${'TOTAL'.padEnd(18)} ${fmt(raw).padStart(10)} raw  ${fmt(gz).padStart(10)} gzip`);
  console.log(`\nbuildings ${B.feats.length} (${(shareH * 100).toFixed(1)}% with height, tallest ${heights[heights.length - 1]} m, median ${q(0.5)} m)`);
  console.log(`roads ${roads.length}: register ${roadsReg.length}, of which ${roadsW.length} with legal width (${((roadsW.length / roadsReg.length) * 100).toFixed(1)}%); all roads with legal width ${((roadsAllW.length / roads.length) * 100).toFixed(1)}%`);
  console.log(`requests ${requestCount}, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  for (const w of warnings) console.log('WARNING:', w);
  if (problems.length) { for (const p of problems) console.error('PROBLEM:', p); process.exitCode = 1; }
  else console.log('verification passed');
}

const fmt = (n) => (n >= 1048576 ? (n / 1048576).toFixed(2) + ' MB' : (n / 1024).toFixed(1) + ' KB');
async function writeJSON(name, obj) { await writeFile(path.join(OUT, name), JSON.stringify(obj), 'utf8'); }
async function totalJsonSize() { let t = 0; for (const n of await readdir(OUT)) if (n.endsWith('.json')) t += (await stat(path.join(OUT, n))).size; return t; }

async function writeReadme(meta, roadAreaNote) {
  const c = meta.counts;
  const date = meta.fetched_at.slice(0, 10);
  const pct = (a, b) => (b ? ((a / b) * 100).toFixed(1) + '%' : 'n/a');
  const md = `# Baked site data: zone ย.10-4 (Sukhumvit Soi 23 to 53, Watthana)

Fetched ${date} from the Bangkok Metropolitan Administration GIS server (${BASE}) by \`scripts/bake-data.mjs\`. Re-run with \`node scripts/bake-data.mjs\` from the project folder.

Credit: ${CREDIT}. No licence is stated on the service; only geometry, heights, zone rules, road names and widths, and station names are kept.

All files: WGS84 lon/lat, minified UTF-8 JSON. Coordinates rounded to 6 decimals${meta.counts.buildings.coordinate_decimals === 5 ? ' (buildings: 5 decimals, to keep the total under 6 MB)' : ''}. "The area" means the ย.10-4 polygon plus a ${BUFFER_M} m buffer, measured locally in metres against the zone polygon.

| File | What | Source layer | Count |
|---|---|---|---|
| zone.json | GeoJSON Feature, the ย.10-4 polygon. Properties: \`code\` "ย.10-4", \`zone\` "ย.10", \`far\` 8, \`osr\` 4 (read from LUP_FAR / LUP_OSR; the bake fails if they differ), \`name_th\` (LUP_DEST), \`colour_th\`, \`area_m2\`, \`plan\`, \`source\` | GI_Platform/BMAGI_Planing/MapServer/1 (Comprehensive Plan 2013) | 1 |
| neighbours.json | Other plan polygons touching or within ${BUFFER_M} m of the zone (the zone itself excluded). Properties: \`id\`, \`code\` (sub-zone, Arabic digits), \`zone\`, \`far\`, \`osr\`, \`name_th\`, \`distance_m\` | same layer | ${c.neighbours} |
| buildings.json | Building footprints intersecting the area. Properties: \`h\` height in m from BL_HEIGHT, rounded to 0.1, null if missing or 0; \`id\` OBJECTID | Basemap_Service/CPUD_Basemap_2568/MapServer/5 (1:1000 basemap 2025) | ${c.buildings.total} |
| roads.json | Road centrelines intersecting the area, clipped to the rectangle zone bbox + ${BUFFER_M} m (MultiLineString). One register feature is one named segment (often a whole soi), so the same road can appear in several features. Properties: \`id\` OBJECTID in its layer, \`name\` (Thai), \`width\` legal road-reserve width m (ROAD_WIDTH) or null, \`surface\` carriageway width m (SURFACE_WIDTH) or null, \`lanes\` or null, \`layer\` "main" / "district" / "other", \`register\` true for register roads, false for base-map centrelines the register lacks | ROAD/ROAD_BMA/MapServer/0, 1, 2; Basemap_Service/CPUD_Basemap_2568/MapServer/7 for register:false | ${c.roads.total} |
${roadAreaNote ? `| road_areas.json | skipped: ${roadAreaNote} | Basemap_Service/CPUD_Basemap_2568/MapServer/9 | 0 |` : `| road_areas.json | Road surface polygons intersecting the area, clipped to the rectangle zone bbox + ${BUFFER_M} m. Properties: \`id\` OBJECTID, \`use\` (RDE_USE code, undocumented) | Basemap_Service/CPUD_Basemap_2568/MapServer/9 | ${c.road_areas} |`}
| stations.json | Rail station points within ${STATION_M} m of the zone. Properties: \`id\`, \`name\` (Thai, MS_NAME), \`line\` (MS_ROUTE), \`colour\` (MS_COLOUR, Thai), \`survey_year_be\`, \`distance_m\` (0 = inside the zone) | GI_Platform/BMAGI_Thematic/MapServer/36 | ${c.stations} |
| meta.json | Fetch time, sources with counts, credit, coverage counts, bounding boxes, warnings | | |

## Known gaps

- Buildings without a height: ${c.buildings.without_height} of ${c.buildings.total} (${pct(c.buildings.without_height, c.buildings.total)}); \`h\` is null for them and the app must choose a fallback. The storey field (BL_NSTOREY) is not used: it is wrong for towers.
- Heights are the BMA survey values; they were not checked against published tower heights.
- Roads without a legal width: ${c.roads.register - c.roads.register_with_legal_width} of ${c.roads.register} register roads (${pct(c.roads.register_with_legal_width, c.roads.register)} have one). The register gives one width per named segment, not a measured width at a plot. The ${c.roads.basemap_only} base-map-only centrelines (\`register: false\`) have no width at all; "covered by the register" was decided geometrically (at least half of the line within 15 m of a register line).
- Station data is a 2021 (B.E. 2564) survey: lines opened later (Yellow, Pink, extensions) are missing. Names are Thai only.
- Zone rules are from the 2013 plan in force; the draft 4th revision (Plan4BKK) is not included. Setbacks, height limits and minimum lots are 0 in the layer and are not in these files.
`;
  await writeFile(path.join(OUT, 'README.md'), md, 'utf8');
}

main().catch((e) => { console.error('FAILED:', e.stack || e.message); process.exit(1); });
