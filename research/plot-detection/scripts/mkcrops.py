import json, os, tiles
from sites import SITES, SCALES, Z
os.makedirs('crops', exist_ok=True)
meta = []
for sid, desc, lon, lat in SITES:
    for sc, size in SCALES.items():
        im, x0, y0 = tiles.crop(lon, lat, Z, size)
        p = f'crops/{sid}_{sc}.png'; im.save(p)
        cx, cy = tiles.lonlat_to_px(lon, lat, Z)
        meta.append(dict(site=sid, scale=sc, path=p, x0=x0, y0=y0, z=Z, size=size, click=[cx - x0, cy - y0]))
json.dump(meta, open('crops/meta.json', 'w'), indent=1)
print('fetched', tiles.FETCHED[0])
