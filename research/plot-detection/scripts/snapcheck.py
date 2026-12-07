import json, numpy as np
from shapely.geometry import Point, Polygon, MultiLineString, MultiPoint
from shapely.ops import unary_union
import common, tiles
from sites import SITES
meta = {(c['site'], c['scale']): c for c in json.load(open('crops/meta.json'))}
refs = json.load(open('refs.json'))
B, R, L = common.data()
MPP = tiles.m_per_px(13.737, 19)
allv = []
rows = []
for sid, *_ in SITES:
    w = meta[(sid, 'wide')]
    P = lambda c: common.to_px(c, w['x0'], w['y0'])
    near = lambda pts: any(-100 < x < 1124 and -100 < y < 1124 for x, y in pts)
    redges, bedges, bverts = [], [], []
    for f in R:
        for p in common.polys(f['geometry']):
            for r in p:
                pts = [P(c) for c in r]
                if near(pts): redges.append(pts)
    for f in B:
        for p in common.polys(f['geometry']):
            pts = [P(c) for c in p[0]]
            if near(pts): bedges.append(pts); bverts += pts
    RE = MultiLineString(redges); BE = MultiLineString(bedges); BV = MultiPoint(bverts)
    ds = []
    for c in refs[sid]['lonlat']:
        q = Point(P(c))
        d = dict(road=q.distance(RE) * MPP, bedge=q.distance(BE) * MPP, bvert=q.distance(BV) * MPP)
        d['any'] = min(d.values()); ds.append(d); allv.append(d)
    rows.append((sid, len(ds), np.median([d['any'] for d in ds]), sum(d['any'] <= 1.5 for d in ds)))
for r in rows: print('%-18s n=%d median %.1f m  within1.5m %d' % r)
a = np.array([d['any'] for d in allv])
print('ALL', len(a), 'median %.1f' % np.median(a), '<=1.0m', (a <= 1).sum(), '<=1.5m', (a <= 1.5).sum(), '<=3m', (a <= 3).sum())
for k in ('road', 'bedge', 'bvert'):
    b = np.array([d[k] for d in allv]); print(k, 'median %.1f' % np.median(b), '<=1.5', (b <= 1.5).sum())
json.dump(dict(rows=rows, all=allv), open('snapcheck.json', 'w'), default=float)
