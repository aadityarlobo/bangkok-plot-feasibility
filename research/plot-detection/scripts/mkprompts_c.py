import json, pickle, numpy as np
from scipy import ndimage as ndi
from sites import SITES
meta = {(c['site'], c['scale']): c for c in json.load(open('crops/meta.json'))}
Bres = pickle.load(open('bres.pkl', 'rb'))
rng = np.random.default_rng(0)
def fps(cands, k, start):
    pts = [np.array(start)]
    for _ in range(k):
        if len(cands) == 0: break
        d = np.min([np.hypot(*(cands - p).T) for p in pts], axis=0)
        i = int(np.argmax(d)); pts.append(cands[i])
    return pts[1:]
P = []
for sid, *_ in SITES:
    w = meta[(sid, 'wide')]; t = meta[(sid, 'tight')]
    r = Bres[sid]
    cell = r['cell']
    minx, miny, maxx, maxy = r['raw'].bounds
    ox, oy = t['x0'] - w['x0'], t['y0'] - w['y0']
    pad = 20
    fits = minx - pad >= ox and miny - pad >= oy and maxx + pad <= ox + 512 and maxy + pad <= oy + 512
    c = t if fits else w
    dx, dy = (ox, oy) if fits else (0, 0)
    inner = ndi.binary_erosion(cell, iterations=8)
    if inner.sum() < 20: inner = ndi.binary_erosion(cell, iterations=3)
    ci = np.argwhere(inner)[:, ::-1].astype(float)
    pos = [w['click']] + [list(p) for p in fps(ci[rng.choice(len(ci), min(3000, len(ci)), replace=False)], 3, w['click'])] if len(ci) else [w['click']]
    ring = ndi.binary_dilation(cell, iterations=14) & ~ndi.binary_dilation(cell, iterations=6)
    co = np.argwhere(ring)[:, ::-1].astype(float)
    neg = [list(p) for p in fps(co[rng.choice(len(co), min(3000, len(co)), replace=False)], 6, w['click'])]
    pts = [[p[0] - dx, p[1] - dy] for p in pos + neg]
    lab = [1] * len(pos) + [0] * len(neg)
    keep = [(p, l) for p, l in zip(pts, lab) if 0 <= p[0] < c['size'] and 0 <= p[1] < c['size']]
    P.append(dict(image=c['path'], id=f'{sid}_{c["scale"]}_c', points=[k[0] for k in keep], labels=[k[1] for k in keep], box=None))
json.dump(P, open('prompts_c.json', 'w'))
print([(p['id'], len(p['points'])) for p in P])
