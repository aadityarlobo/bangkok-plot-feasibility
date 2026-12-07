import json, math, os
import numpy as np, cv2
from shapely.geometry import Polygon, MultiPolygon, LineString
from shapely.ops import unary_union
from scipy import ndimage as ndi
import tiles

D = r'C:\Users\aadit\Desktop\me\generalmachines-apply\data\baked'
_B = _R = _L = None


def data():
    global _B, _R, _L
    if _B is None:
        _B = json.load(open(os.path.join(D, 'buildings.json'), encoding='utf-8'))['features']
        _R = json.load(open(os.path.join(D, 'road_areas.json'), encoding='utf-8'))['features']
        _L = json.load(open(os.path.join(D, 'roads.json'), encoding='utf-8'))['features']
    return _B, _R, _L


def polys(geom):
    if geom['type'] == 'Polygon':
        return [geom['coordinates']]
    return geom['coordinates']


def to_px(lonlat, x0, y0, z=19):
    x, y = tiles.lonlat_to_px(lonlat[0], lonlat[1], z)
    return x - x0, y - y0


def mask_largest_at(mask, click):
    """Connected component of mask containing click (or nearest to it), holes filled."""
    lab, n = ndi.label(mask)
    if n == 0:
        return mask.astype(bool)
    cx, cy = int(round(click[0])), int(round(click[1]))
    cx = min(max(cx, 0), mask.shape[1] - 1); cy = min(max(cy, 0), mask.shape[0] - 1)
    l = lab[cy, cx]
    if l == 0:
        d, (iy, ix) = ndi.distance_transform_edt(lab == 0, return_indices=True)
        l = lab[iy[cy, cx], ix[cy, cx]]
    return ndi.binary_fill_holes(lab == l)


def mask_to_poly(mask):
    """Largest outer contour as shapely Polygon in pixel coords."""
    m = mask.astype(np.uint8)
    cs, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    if not cs:
        return None
    c = max(cs, key=cv2.contourArea)
    pts = c[:, 0, :].astype(float)
    if len(pts) < 3:
        return None
    p = Polygon(pts + 0.5).buffer(0)
    if isinstance(p, MultiPolygon):
        p = max(p.geoms, key=lambda g: g.area)
    return p


def _line_intersect(p1, a1, p2, a2):
    d1 = np.array([math.cos(a1), math.sin(a1)]); d2 = np.array([math.cos(a2), math.sin(a2)])
    A = np.array([d1, -d2]).T
    if abs(np.linalg.det(A)) < 1e-6:
        return None
    t = np.linalg.solve(A, np.array(p2) - np.array(p1))
    return np.array(p1) + t[0] * d1


def simplify(poly, eps_px, snap_deg=12, min_edge_px=0):
    """Douglas-Peucker, then snap near-right angles to the dominant orientation."""
    if poly is None:
        return None
    s = poly.simplify(eps_px, preserve_topology=True)
    if isinstance(s, MultiPolygon):
        s = max(s.geoms, key=lambda g: g.area)
    pts = np.array(s.exterior.coords)[:-1]
    n = len(pts)
    if n < 4:
        return s
    edges = [(pts[i], pts[(i + 1) % n]) for i in range(n)]
    ang = [math.atan2(b[1] - a[1], b[0] - a[0]) for a, b in edges]
    ln = [np.hypot(*(b - a)) for a, b in edges]
    # dominant orientation mod 90 deg, length weighted
    v = sum(l * np.exp(4j * a) for l, a in zip(ln, ang))
    th0 = np.angle(v) / 4
    newang = []
    for a in ang:
        r = (a - th0) % (math.pi / 2)
        dev = min(r, math.pi / 2 - r)
        if math.degrees(dev) <= snap_deg:
            k = round((a - th0) / (math.pi / 2))
            newang.append(th0 + k * math.pi / 2)
        else:
            newang.append(a)
    mids = [(a + b) / 2 for a, b in edges]
    out = []
    for i in range(n):
        j = (i - 1) % n
        p = _line_intersect(mids[j], newang[j], mids[i], newang[i])
        if p is None or np.hypot(*(p - pts[i])) > 4 * eps_px + 5:
            p = pts[i]
        out.append(p)
    q = Polygon(out).buffer(0)
    if isinstance(q, MultiPolygon):
        q = max(q.geoms, key=lambda g: g.area)
    if q.is_empty or q.area < 0.5 * s.area or q.area > 1.5 * s.area:
        return s
    q = q.simplify(0.5, preserve_topology=True)  # drop collinear points
    return q


def corners(p):
    return 0 if p is None else len(p.exterior.coords) - 1


def metrics(p, ref, mpp):
    if p is None or p.is_empty:
        return dict(area=0, iou=0, hd=None, corners=0)
    inter = p.intersection(ref).area
    uni = p.union(ref).area
    return dict(area=p.area * mpp ** 2, iou=inter / uni if uni else 0,
                hd=p.exterior.hausdorff_distance(ref.exterior) * mpp, corners=corners(p))


def verdict(m, ref_area_m2=None):
    if m['iou'] >= 0.80 and m['hd'] is not None and m['hd'] <= 6:
        return 'good'
    if m['iou'] >= 0.55:
        return 'partial'
    return 'wrong'
