"""Esri World Imagery tile fetch + crop, Web Mercator helpers."""
import math, os, io, time, urllib.request
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(HERE, 'tiles')
os.makedirs(CACHE, exist_ok=True)
URL = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
UA = 'Mozilla/5.0 (feasibility-test)'
FETCHED = [0]


def lonlat_to_px(lon, lat, z):
    n = 256 * 2 ** z
    x = (lon + 180) / 360 * n
    s = math.sin(math.radians(lat))
    y = (0.5 - math.log((1 + s) / (1 - s)) / (4 * math.pi)) * n
    return x, y


def px_to_lonlat(x, y, z):
    n = 256 * 2 ** z
    lon = x / n * 360 - 180
    lat = math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * y / n))))
    return lon, lat


def m_per_px(lat, z):
    return 156543.03392 * math.cos(math.radians(lat)) / 2 ** z


def tile(z, x, y):
    p = os.path.join(CACHE, f'{z}_{x}_{y}.jpg')
    if not os.path.exists(p):
        req = urllib.request.Request(URL.format(z=z, x=x, y=y), headers={'User-Agent': UA})
        for i in range(3):
            try:
                data = urllib.request.urlopen(req, timeout=30).read()
                break
            except Exception:
                time.sleep(1)
        else:
            raise
        open(p, 'wb').write(data)
        FETCHED[0] += 1
    return Image.open(p).convert('RGB')


def crop(lon, lat, z, size=1024):
    """Return (PIL image, x0, y0) where x0,y0 are global pixel coords of the crop's top-left."""
    cx, cy = lonlat_to_px(lon, lat, z)
    x0, y0 = int(round(cx - size / 2)), int(round(cy - size / 2))
    tx0, ty0 = x0 // 256, y0 // 256
    tx1, ty1 = (x0 + size - 1) // 256, (y0 + size - 1) // 256
    big = Image.new('RGB', ((tx1 - tx0 + 1) * 256, (ty1 - ty0 + 1) * 256))
    for tx in range(tx0, tx1 + 1):
        for ty in range(ty0, ty1 + 1):
            big.paste(tile(z, tx, ty), ((tx - tx0) * 256, (ty - ty0) * 256))
    ox, oy = x0 - tx0 * 256, y0 - ty0 * 256
    return big.crop((ox, oy, ox + size, oy + size)), x0, y0
