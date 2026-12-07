"""Method B: plot from survey data only. Grid = the site's wide crop (z19 pixels, ~0.29 m)."""
import json, numpy as np, cv2
from scipy import ndimage as ndi
import common, tiles
from sites import SITES

def raster(polys_px, shape):
    m = np.zeros(shape, np.uint8)
    for rings in polys_px:
        cv2.fillPoly(m, [np.round(np.array(rings[0]) * 4).astype(np.int32)], 1, shift=2)
        for h in rings[1:]:
            cv2.fillPoly(m, [np.round(np.array(h) * 4).astype(np.int32)], 0, shift=2)
    return m.astype(bool)


def run(site, meta):
    B, R, L = common.data()
    x0, y0, S = meta['x0'], meta['y0'], meta['size']
    z = meta['z']
    mpp = tiles.m_per_px(13.737, z)
    shape = (S, S)
    def inwin(pts):
        a = np.array(pts)
        return (a[:, 0].max() > -50 and a[:, 0].min() < S + 50 and a[:, 1].max() > -50 and a[:, 1].min() < S + 50)
    # roads: surface polygons + buffered centrelines (for sois with no surface polygon)
    road = np.zeros(shape, bool)
    rp = []
    for f in R:
        for p in common.polys(f['geometry']):
            rings = [[common.to_px(c, x0, y0, z) for c in r] for r in p]
            if inwin(rings[0]):
                rp.append(rings)
    road |= raster(rp, shape)
    cl = np.zeros(shape, np.uint8)
    for f in L:
        g = f['geometry']
        lines = g['coordinates'] if g['type'] == 'MultiLineString' else [g['coordinates']]
        pr = f['properties']
        half = (pr.get('surface') or pr.get('width') or 5.0) / 2
        half = max(2.0, min(half, 10))
        for ln in lines:
            pts = np.array([common.to_px(c, x0, y0, z) for c in ln])
            if not inwin(pts):
                continue
            cv2.polylines(cl, [np.round(pts * 4).astype(np.int32)], False, 1, thickness=max(1, int(round(2 * half / mpp))), shift=2)
    road |= cl.astype(bool)
    # buildings, labelled
    lab = np.zeros(shape, np.int32)
    bl = []
    for f in B:
        for p in common.polys(f['geometry']):
            rings = [[common.to_px(c, x0, y0, z) for c in r] for r in p]
            if inwin(rings[0]):
                bl.append(rings)
    for i, rings in enumerate(bl, 1):
        m = raster([rings], shape)
        lab[m] = i
    blds = lab > 0
    free = ~road | blds  # a building on a road polygon still counts as land
    cx, cy = meta['click']
    block = common.mask_largest_at(free, (cx, cy))
    # target building: under click, else nearest within block
    ci, cj = int(round(cy)), int(round(cx))
    if lab[ci, cj] > 0:
        tgt = lab[ci, cj]
    else:
        d, (iy, ix) = ndi.distance_transform_edt(~(blds & block), return_indices=True)
        tgt = lab[iy[ci, cj], ix[ci, cj]]
    # nearest-building assignment inside block
    inb = blds & block
    d, (iy, ix) = ndi.distance_transform_edt(~inb, return_indices=True)
    owner = lab[iy, ix]
    cell = block & (owner == tgt)
    cell = common.mask_largest_at(cell, (cx, cy) if cell[ci, cj] else np.argwhere(cell)[0][::-1])
    raw = common.mask_to_poly(cell)
    nb = len(np.unique(lab[block])) - 1
    return dict(raw=raw, block=block, road=road, cell=cell, n_buildings_in_block=int(nb), mpp=mpp,
                block_poly=common.mask_to_poly(block))


if __name__ == '__main__':
    meta = {(c['site'], c['scale']): c for c in json.load(open('crops/meta.json'))}
    for sid, *_ in SITES:
        r = run(sid, meta[(sid, 'wide')])
        print(sid, r['n_buildings_in_block'], round(r['raw'].area * r['mpp'] ** 2))
