"""Score every method against the hand-drawn reference and draw the pictures.
All geometry in the site's wide-crop pixel frame (z19, ~0.29 m/px)."""
import json, os, pickle, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from shapely.geometry import Polygon, box as sbox
from shapely.affinity import translate
import common, tiles
from sites import SITES

OUTDIR = sys.argv[1] if len(sys.argv) > 1 else 'pics'
SAMDIRS = sys.argv[2].split(',') if len(sys.argv) > 2 else ['out/slimsam_fp32', 'out/slimsam_fp32_c']
TAG = sys.argv[3] if len(sys.argv) > 3 else 'slimsam'
os.makedirs(OUTDIR, exist_ok=True)
meta = {(c['site'], c['scale']): c for c in json.load(open('crops/meta.json'))}
refs = json.load(open('refs.json'))
Bres = pickle.load(open('bres.pkl', 'rb'))
sam = {}
for d in SAMDIRS:
    for r in json.load(open(os.path.join(d, 'results.json')))['results']:
        sam[r['id']] = r
EPS_M = 1.5


def load_masks(r):
    a = np.fromfile(r['file'], np.uint8).reshape(r['n'], r['H'], r['W'])
    return a.astype(bool)


def sam_poly(rid, w, clip=None):
    r = sam.get(rid)
    if r is None:
        return None
    sc = rid.split('_')[-2]
    c = meta[(rid.rsplit('_', 2)[0], sc)]
    ox, oy = c['x0'] - w['x0'], c['y0'] - w['y0']
    masks = load_masks(r)
    out = []
    for k in range(masks.shape[0]):
        m = masks[k]
        full = np.zeros((1024, 1024), bool)
        full[oy:oy + m.shape[0], ox:ox + m.shape[1]] = m
        if clip is not None:
            full &= clip
        full = common.mask_largest_at(full, w['click'])
        p = common.mask_to_poly(full) if full.any() else None
        out.append((r['scores'][k], p))
    return out


FONT = None
try:
    FONT = ImageFont.truetype('arial.ttf', 22)
    FONT_S = ImageFont.truetype('arial.ttf', 17)
except Exception:
    FONT = FONT_S = ImageFont.load_default()


def draw(site, desc, w, ref, raw, simp, label, m, view, fn, extra=None):
    img = Image.open(w['path']).convert('RGB')
    x0, y0, x1, y1 = view
    im = img.crop((x0, y0, x1, y1))
    s = 900 / (x1 - x0)
    im = im.resize((900, 900), Image.LANCZOS)
    d = ImageDraw.Draw(im, 'RGBA')
    T = lambda pts: [((x - x0) * s, (y - y0) * s) for x, y in pts]
    if extra is not None:
        d.line(T(extra.exterior.coords), fill=(80, 160, 255, 200), width=2)
    d.line(T(ref.exterior.coords), fill=(255, 255, 255, 255), width=5)
    if raw is not None:
        d.line(T(raw.exterior.coords), fill=(255, 230, 0, 230), width=2)
    if simp is not None:
        d.line(T(simp.exterior.coords), fill=(255, 40, 40, 255), width=3)
        for p in T(list(simp.exterior.coords)[:-1]):
            d.ellipse((p[0] - 5, p[1] - 5, p[0] + 5, p[1] + 5), fill=(255, 40, 40, 255))
    cx, cy = w['click']
    cx, cy = (cx - x0) * s, (cy - y0) * s
    d.ellipse((cx - 9, cy - 9, cx + 9, cy + 9), outline=(0, 255, 255, 255), width=4)
    d.rectangle((0, 0, 900, 62), fill=(0, 0, 0, 170))
    d.text((10, 6), f'{site}  {desc}  |  {label}', fill=(255, 255, 255), font=FONT)
    hd = '-' if m['hd'] is None else f"{m['hd']:.1f} m"
    d.text((10, 36), f"IoU {m['iou']:.2f}   max edge gap {hd}   area {m['area']:.0f} m2 (ref {ref.area * MPP ** 2:.0f})   corners {m['corners']}   -> {m['verdict']}", fill=(255, 255, 255), font=FONT_S)
    # scale bar 20 m
    L = 20 / MPP * s
    d.rectangle((14, 870, 14 + L, 878), fill=(255, 255, 255, 230)); d.text((20 + L, 860), '20 m', fill=(255, 255, 255), font=FONT_S)
    d.text((600, 875), 'white ref   yellow raw   red simplified', fill=(255, 255, 255), font=FONT_S)
    im.save(fn, quality=80, optimize=True)


MPP = tiles.m_per_px(13.737, 19)
rows = []
for sid, desc, lon, lat in SITES:
    w = meta[(sid, 'wide')]
    ref = Polygon([common.to_px(c, w['x0'], w['y0']) for c in refs[sid]['lonlat']])
    b = Bres[sid]
    block = b['block']
    eps = EPS_M / MPP
    res = {}
    # A: point prompt, highest SAM score
    for sc in ('tight', 'wide'):
        cand = sam_poly(f'{sid}_{sc}_pt', w)
        best = max(cand, key=lambda t: t[0])
        raw = best[1]
        oracle = max((common.metrics(p, ref, MPP)['iou'] for _, p in cand if p is not None), default=0)
        res[f'A_{sc}'] = (raw, common.simplify(raw, eps), dict(scores=[round(c[0], 3) for c in cand], oracle_iou=oracle))
    raw = b['raw']
    res['B'] = (raw, common.simplify(raw, eps), {})
    cid = [k for k in sam if k.startswith(sid) and k.endswith('_c')]
    if cid:
        cand = sam_poly(cid[0], w, clip=block)
        best = max(cand, key=lambda t: t[0])
        res['C'] = (best[1], common.simplify(best[1], eps), dict(scores=[round(c[0], 3) for c in cand]))
    bid = [k for k in sam if k.startswith(sid) and k.endswith('_box')]
    if bid and 'sam2' in TAG:
        cand = sam_poly(bid[0], w, clip=block)
        best = max(cand, key=lambda t: t[0])
        res['Cbox'] = (best[1], common.simplify(best[1], eps), dict(scores=[round(c[0], 3) for c in cand]))
    allg = [ref] + [g for v in res.values() for g in v[:2] if g is not None]
    minx = min(g.bounds[0] for g in [ref] + [v[1] for v in res.values() if v[1] is not None and v[1].area < 9 * ref.area])
    xs = [g.bounds for g in [ref] + [v[1] for v in res.values() if v[1] is not None and v[1].area < 9 * ref.area]]
    bx0, by0 = min(t[0] for t in xs), min(t[1] for t in xs)
    bx1, by1 = max(t[2] for t in xs), max(t[3] for t in xs)
    side = max(bx1 - bx0, by1 - by0, 140) * 1.15
    cx, cy = (bx0 + bx1) / 2, (by0 + by1) / 2
    side = min(side, 1024)
    vx0 = min(max(cx - side / 2, 0), 1024 - side); vy0 = min(max(cy - side / 2, 0), 1024 - side)
    view = (vx0, vy0, vx0 + side, vy0 + side)
    row = dict(site=sid, desc=desc, ref_area=ref.area * MPP ** 2, conf=refs[sid]['conf'], n_blds_block=b['n_buildings_in_block'])
    for k, (raw, simp, info) in res.items():
        mr = common.metrics(raw, ref, MPP)
        ms = common.metrics(simp, ref, MPP)
        ms['verdict'] = common.verdict(ms)
        row[k] = dict(raw=mr, simp=ms, **info)
        label = {'A_tight': f'A: {TAG}, click, 149 m crop', 'A_wide': f'A: {TAG}, click, 297 m crop', 'B': 'B: survey cell (no model)', 'C': f'C: {TAG} + survey points, clipped', 'Cbox': f'C: {TAG} + survey box, clipped'}[k]
        draw(sid, desc, w, ref, raw, simp, label, ms, view, os.path.join(OUTDIR, f'{sid}_{k}.jpg'),
             extra=b['block_poly'] if k in ('B',) and b['block_poly'] is not None and b['block_poly'].area < 40 * ref.area else None)
    rows.append(row)
    print(sid, {k: (round(row[k]['simp']['iou'], 2), row[k]['simp']['verdict']) for k in res})
json.dump(rows, open(os.path.join(OUTDIR, 'scores.json'), 'w'), indent=1, default=float)
