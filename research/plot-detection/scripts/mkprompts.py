import json, pickle, method_b
from sites import SITES
meta = {(c['site'], c['scale']): c for c in json.load(open('crops/meta.json'))}
P = []
Bres = {}
for sid, *_ in SITES:
    w = meta[(sid, 'wide')]; t = meta[(sid, 'tight')]
    for sc in ('wide', 'tight'):
        c = meta[(sid, sc)]
        P.append(dict(image=c['path'], id=f'{sid}_{sc}_pt', points=[c['click']], labels=[1], box=None))
    r = method_b.run(sid, w)
    Bres[sid] = r
    minx, miny, maxx, maxy = r['raw'].bounds
    pad = 0.08 * max(maxx - minx, maxy - miny) + 6
    box = [minx - pad, miny - pad, maxx + pad, maxy + pad]
    ox, oy = t['x0'] - w['x0'], t['y0'] - w['y0']
    if box[0] - ox >= 0 and box[1] - oy >= 0 and box[2] - ox <= 512 and box[3] - oy <= 512:
        c, b = t, [box[0] - ox, box[1] - oy, box[2] - ox, box[3] - oy]
    else:
        c, b = w, [max(0, box[0]), max(0, box[1]), min(1023, box[2]), min(1023, box[3])]
    P.append(dict(image=c['path'], id=f'{sid}_{c["scale"]}_box', points=[c['click']], labels=[1], box=b))
json.dump(P, open('prompts_all.json', 'w'))
pickle.dump(Bres, open('bres.pkl', 'wb'))
print(len(P))
