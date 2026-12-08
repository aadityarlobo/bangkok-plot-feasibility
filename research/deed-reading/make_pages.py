"""Deed-like test pages with exact ground truth.

Each page imitates the front of a Thai title deed: headings, fields, the area in rai-ngan-wah, and a plot
drawing (15 to 25% of the page) with boundary marks, neighbouring plot lines that run on past the corners,
neighbouring plot numbers, a road strip with a Thai label, the printed scale and a north arrow. The page is
then made to look photographed: turned up to 6 degrees, mild perspective, blur, uneven light, JPEG.

Truth per page (truth.json): the plot's corners in metres (east, north), the corners on the final picture
(pixels, through the same warp as the picture), the drawing's box on the final picture, the area, the scale,
the north arrow's turn, the road edge and whether edge lengths are printed.

    python -I make_pages.py OUT_DIR [COUNT] [SEED]
"""
import json
import math
import random
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

FONTS = "C:/Windows/Fonts/"
PAGE_W, PAGE_H = 1600, 2263  # A4 at about 193 dpi
PX_PER_MM = PAGE_W / 210.0
THAI_DIGITS = "๐๑๒๓๔๕๖๗๘๙"


def font(size, bold=False):
    return ImageFont.truetype(FONTS + ("LEELAWDB.TTF" if bold else "LEELAWAD.TTF"), size)


def thai_num(s):
    return "".join(THAI_DIGITS[int(c)] if c.isdigit() else c for c in str(s))


def poly_area(p):
    a = 0.0
    for i in range(len(p)):
        x1, y1 = p[i]
        x2, y2 = p[(i + 1) % len(p)]
        a += x1 * y2 - x2 * y1
    return a / 2


def segs_cross(a, b, c, d):
    def o(p, q, r):
        return (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
    return (o(a, b, c) * o(a, b, d) < 0) and (o(c, d, a) * o(c, d, b) < 0)


def simple(p):
    n = len(p)
    for i in range(n):
        for j in range(i + 1, n):
            if abs(i - j) <= 1 or (i == 0 and j == n - 1):
                continue
            if segs_cross(p[i], p[(i + 1) % n], p[j], p[(j + 1) % n]):
                return False
    return True


def min_angle_ok(p, lo=25):
    n = len(p)
    for i in range(n):
        a, b, c = p[i - 1], p[i], p[(i + 1) % n]
        v1 = (a[0] - b[0], a[1] - b[1])
        v2 = (c[0] - b[0], c[1] - b[1])
        l1, l2 = math.hypot(*v1), math.hypot(*v2)
        if l1 < 4 or l2 < 4:
            return False
        ang = math.degrees(math.acos(max(-1, min(1, (v1[0] * v2[0] + v1[1] * v2[1]) / (l1 * l2)))))
        if ang < lo or ang > 180 - 8:
            return False
    return True


def plot_shape(rng, scale):
    """A plot in metres, frontage (edge 0) along the x axis at y = 0, growing to +y. Counter-clockwise."""
    s = 1.0 if scale == 500 else 2.0
    while True:
        W = rng.uniform(16, 42) * s
        D = rng.uniform(20, 48) * s
        kind = rng.choice(["quad", "quad", "cut", "L", "step", "notch", "irregular"])
        j = lambda: rng.uniform(-0.08, 0.08)
        if kind == "quad":
            p = [(0, 0), (W, 0), (W * (1 + j()), D * (1 + j())), (W * j(), D * (1 + j()))]
        elif kind == "cut":
            c = rng.uniform(0.2, 0.4)
            p = [(0, 0), (W, 0), (W * (1 + j()), D * (1 - c)), (W * (1 - c), D * (1 + j())), (W * j(), D)]
        elif kind == "L":
            a, b = rng.uniform(0.35, 0.65), rng.uniform(0.35, 0.65)
            p = [(0, 0), (W, 0), (W * (1 + j()), D * a), (W * b, D * a), (W * b + W * j(), D), (W * j(), D * (1 + j()))]
        elif kind == "step":
            a, b, c = rng.uniform(0.3, 0.5), rng.uniform(0.4, 0.6), rng.uniform(0.15, 0.3)
            p = [(0, 0), (W, 0), (W, D * a), (W * (1 + c), D * a), (W * (1 + c), D), (W * b, D), (W * b, D * (1 + c)), (0, D * (1 + c))]
            p = [(x + W * j() * 0.3, y + D * j() * 0.3) if i > 1 else (x, y) for i, (x, y) in enumerate(p)]
        elif kind == "notch":
            a, b, c = rng.uniform(0.3, 0.45), rng.uniform(0.55, 0.7), rng.uniform(0.2, 0.35)
            p = [(0, 0), (W, 0), (W, D), (W * b, D), (W * b, D * (1 - c)), (W * a, D * (1 - c)), (W * a, D), (0, D * (1 + j()))]
            p = [(x + W * j() * 0.3, y) if i > 1 else (x, y) for i, (x, y) in enumerate(p)]
        else:
            n = rng.randint(5, 7)
            cx, cy = W / 2, D / 2
            angs = sorted(rng.uniform(0, 2 * math.pi) for _ in range(n))
            p = [(cx + math.cos(a) * W * rng.uniform(0.45, 0.65), cy + math.sin(a) * D * rng.uniform(0.45, 0.65)) for a in angs]
            # Put the longest edge on the x axis as the frontage.
            k = max(range(n), key=lambda i: math.dist(p[i], p[(i + 1) % n]))
            p = p[k:] + p[:k]
            x0, y0 = p[0]
            ang = math.atan2(p[1][1] - y0, p[1][0] - x0)
            p = [((x - x0) * math.cos(-ang) - (y - y0) * math.sin(-ang), (x - x0) * math.sin(-ang) + (y - y0) * math.cos(-ang)) for x, y in p]
        if poly_area(p) < 0:
            continue
        if not simple(p) or not min_angle_ok(p):
            continue
        if any(y < -0.01 for _, y in p):
            continue
        return kind, p


def to_rnw(sqm):
    wah = sqm / 4
    rai = int(wah // 400)
    ngan = int((wah - rai * 400) // 100)
    w = wah - rai * 400 - ngan * 100
    return rai, ngan, round(w, 1)


SURNAMES = ["ใจดี", "ศรีสุข", "วงศ์ใหญ่", "รักษาทรัพย์", "มั่นคง", "ทองดี"]
NAMES = ["นายสมชาย", "นางสาวมาลี", "นายประเสริฐ", "นางวันเพ็ญ", "นายวิชัย"]
ROADS = ["ถนนสุขุมวิท", "ซอยสุขุมวิท ๓๙", "ซอยพร้อมพงษ์", "ทางสาธารณประโยชน์", "ซอยทองหล่อ ๑๐", "ถนนเพชรบุรีตัดใหม่"]


def draw_page(rng, idx):
    scale = rng.choice([500, 1000])
    kind, plot = plot_shape(rng, scale)
    n = len(plot)
    area = poly_area(plot)
    # World: frontage on the road; turn the whole site by a random bearing (east, north metres).
    bearing = rng.uniform(0, 2 * math.pi)
    cb, sb = math.cos(bearing), math.sin(bearing)
    rot = lambda q: (q[0] * cb - q[1] * sb, q[0] * sb + q[1] * cb)
    world = [rot(q) for q in plot]
    # North arrow: up on most pages, turned on some (the drawing is then turned the same way).
    north_turn = 0.0 if rng.random() < 0.65 else rng.uniform(-60, 60)

    img = Image.new("RGB", (PAGE_W, PAGE_H), (247, 244, 233))
    d = ImageDraw.Draw(img)
    ink = (35, 40, 70)
    red = (150, 40, 40)
    # Border and headings.
    d.rectangle([40, 40, PAGE_W - 40, PAGE_H - 40], outline=ink, width=4)
    d.rectangle([52, 52, PAGE_W - 52, PAGE_H - 52], outline=ink, width=1)
    d.ellipse([PAGE_W / 2 - 70, 80, PAGE_W / 2 + 70, 220], outline=red, width=5)
    deed_kind = rng.choice(["โฉนดที่ดิน", "โฉนดที่ดิน", "หนังสือรับรองการทำประโยชน์ (น.ส. ๓ ก.)", "โฉนดที่ดิน"])
    title = font(64, True)
    tw = d.textlength(deed_kind, font=title)
    d.text(((PAGE_W - tw) / 2, 240), deed_kind, font=title, fill=ink)
    f = font(30)
    fb = font(30, True)
    num = lambda: thai_num(rng.randint(1000, 99999)) if rng.random() < 0.7 else str(rng.randint(1000, 99999))
    y = 350
    row = [("ระวาง", f"{thai_num(5136)} IV {thai_num(rng.randint(1000, 9999))}-{thai_num(rng.randint(10, 99))}"), ("เลขที่ดิน", num()), ("หน้าสำรวจ", num())]
    x = 110
    for k, v in row:
        d.text((x, y), k, font=f, fill=ink)
        d.text((x + d.textlength(k, font=f) + 16, y), v, font=fb, fill=ink)
        x += 470
    y += 60
    row = [("โฉนดที่ดิน เลขที่", num()), ("เล่ม", thai_num(rng.randint(10, 999))), ("หน้า", thai_num(rng.randint(1, 99)))]
    x = 110
    for k, v in row:
        d.text((x, y), k, font=f, fill=ink)
        d.text((x + d.textlength(k, font=f) + 16, y), v, font=fb, fill=ink)
        x += 470
    y += 60
    d.text((110, y), "ตำบล คลองตันเหนือ    อำเภอ วัฒนา    จังหวัด กรุงเทพมหานคร", font=f, fill=ink)
    y += 80

    # Drawing box: 15 to 25% of the page.
    share = rng.uniform(0.15, 0.25)
    bw = int(PAGE_W * rng.uniform(0.62, 0.8))
    bh = int(min(PAGE_H * 0.42, share * PAGE_W * PAGE_H / bw))
    bx = int((PAGE_W - bw) / 2 + rng.uniform(-60, 60))
    by = y
    d.rectangle([bx, by, bx + bw, by + bh], outline=ink, width=3)
    d.text((bx + 16, by + 10), "รูปแผนที่", font=fb, fill=ink)
    px_per_m = PX_PER_MM * 1000 / scale
    # Page coordinates of a world point: turn by the north arrow, scale, flip y, centre in the box.
    nt = math.radians(north_turn)
    cn, sn = math.cos(nt), math.sin(nt)

    def page_rel(q):
        e, nn = q
        # A north arrow turned clockwise by nt on the page: world north points along (sin nt, -cos nt) in page px.
        xr = e * cn + nn * sn
        yr = -(-e * sn + nn * cn)
        return xr * px_per_m, yr * px_per_m

    rel = [page_rel(q) for q in world]
    minx, maxx = min(p[0] for p in rel), max(p[0] for p in rel)
    miny, maxy = min(p[1] for p in rel), max(p[1] for p in rel)
    span = max(maxx - minx, (maxy - miny))
    # Fit check: the plot must fill 35 to 70% of the box's shorter side; otherwise redraw with a new plot.
    if (maxx - minx) > bw * 0.72 or (maxy - miny) > bh * 0.7 or span < min(bw, bh) * 0.3:
        return None
    ox = bx + bw / 2 - (minx + maxx) / 2 + rng.uniform(-0.05, 0.05) * bw
    oy = by + bh / 2 - (miny + maxy) / 2 + rng.uniform(-0.04, 0.04) * bh

    def P(q):
        x_, y_ = page_rel(q)
        return (ox + x_, oy + y_)

    pts = [P(q) for q in world]
    clip = Image.new("L", img.size, 0)
    ImageDraw.Draw(clip).rectangle([bx + 3, by + 3, bx + bw - 3, by + bh - 3], fill=255)
    layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
    L = ImageDraw.Draw(layer)
    thin = (60, 60, 90, 255)
    # Road strip along edge 0, on the outside, 6 to 12 m wide.
    road_w = rng.uniform(6, 12)
    a, b = plot[0], plot[1]
    ext = 60 * (1 if scale == 500 else 2)
    r0 = rot((a[0] - ext, a[1])); r1 = rot((b[0] + ext, b[1]))
    r2 = rot((b[0] + ext, -road_w)); r3 = rot((a[0] - ext, -road_w))
    L.polygon([P(r0), P(r1), P(r2), P(r3)], fill=(220, 214, 196, 255))
    L.line([P(r0), P(r1)], fill=thin, width=2)
    L.line([P(r3), P(r2)], fill=thin, width=2)
    # Neighbouring plot lines: each plot edge carried on past both corners, and side lines away from corners.
    for i in range(n):
        p, q = plot[i], plot[(i + 1) % n]
        dx, dy = q[0] - p[0], q[1] - p[1]
        ln = math.hypot(dx, dy)
        ux, uy = dx / ln, dy / ln
        e1, e2 = rng.uniform(4, 15), rng.uniform(4, 15)
        if i == 0:
            continue  # the road side has the road strip instead
        L.line([P(rot((p[0] - ux * e1, p[1] - uy * e1))), P(rot((q[0] + ux * e2, q[1] + uy * e2)))], fill=thin, width=2)
    for i in range(n):
        c = plot[i]
        if rng.random() < 0.6:
            # A neighbour boundary leaving the corner outwards.
            prev, nxt = plot[i - 1], plot[(i + 1) % n]
            vx = (c[0] - prev[0]) / math.dist(c, prev) - (nxt[0] - c[0]) / math.dist(c, nxt)
            vy = (c[1] - prev[1]) / math.dist(c, prev) - (nxt[1] - c[1]) / math.dist(c, nxt)
            vl = math.hypot(vx, vy) or 1
            if poly_area(plot) > 0:
                vx, vy = vy / vl, -vx / vl
            far = rng.uniform(10, 25)
            end = (c[0] + vx * far, c[1] + vy * far)
            if end[1] > 0:
                L.line([P(rot(c)), P(rot(end))], fill=thin, width=2)
    # Neighbour numbers outside the plot.
    cxm = sum(q[0] for q in plot) / n
    cym = sum(q[1] for q in plot) / n
    fsmall = font(24)
    for i in range(1, n):
        p, q = plot[i], plot[(i + 1) % n]
        mx, my = (p[0] + q[0]) / 2, (p[1] + q[1]) / 2
        vx, vy = mx - cxm, my - cym
        vl = math.hypot(vx, vy) or 1
        off = rng.uniform(6, 10) * (1 if scale == 500 else 2)
        lx, ly = P(rot((mx + vx / vl * off, my + vy / vl * off)))
        L.text((lx - 30, ly - 14), thai_num(rng.randint(100, 9999)), font=fsmall, fill=thin)
    # The plot outline, thick.
    L.line(pts + [pts[0]], fill=(25, 25, 60, 255), width=5, joint="curve")
    # Plot number inside.
    cpx, cpy = P(rot((cxm, cym)))
    L.text((cpx - 40, cpy - 18), thai_num(rng.randint(100, 9999)), font=font(34, True), fill=(25, 25, 60, 255))
    # Boundary marks with numbers.
    for i, (x_, y_) in enumerate(pts):
        r = 11
        L.ellipse([x_ - r, y_ - r, x_ + r, y_ + r], outline=(25, 25, 60, 255), width=3, fill=(247, 244, 233, 255))
        L.ellipse([x_ - 3, y_ - 3, x_ + 3, y_ + 3], fill=(25, 25, 60, 255))
        lab = rng.choice(["ข", "ส", "ป"]) + thai_num(rng.randint(1000, 9999))
        vx, vy = x_ - cpx, y_ - cpy
        vl = math.hypot(vx, vy) or 1
        L.text((x_ + vx / vl * 26 - 30, y_ + vy / vl * 26 - 12), lab, font=fsmall, fill=(25, 25, 60, 255))
    # Printed edge lengths on some pages (survey plans), metres to two decimals.
    lengths = None
    if rng.random() < 0.35:
        lengths = []
        for i in range(n):
            p, q = plot[i], plot[(i + 1) % n]
            ln = math.dist(p, q)
            lengths.append(round(ln, 2))
            mx, my = (p[0] + q[0]) / 2, (p[1] + q[1]) / 2
            vx, vy = mx - cxm, my - cym
            vl = math.hypot(vx, vy) or 1
            lx, ly = P(rot((mx - vx / vl * 3.5, my - vy / vl * 3.5)))
            L.text((lx - 40, ly - 12), f"{ln:.2f}", font=font(22), fill=red + (255,))
    # Road label along the strip.
    road_name = rng.choice(ROADS)
    mid = rot(((a[0] + b[0]) / 2, -road_w / 2))
    rx, ry = P(mid)
    tl = Image.new("RGBA", (700, 60), (0, 0, 0, 0))
    ImageDraw.Draw(tl).text((10, 6), road_name, font=font(30), fill=(40, 40, 80, 255))
    tl = tl.crop(tl.getbbox())
    e_ang = math.degrees(math.atan2(-(P(rot(b))[1] - P(rot(a))[1]), P(rot(b))[0] - P(rot(a))[0]))
    if e_ang > 90 or e_ang < -90:
        e_ang += 180
    tl = tl.rotate(e_ang, expand=True, resample=Image.BICUBIC)
    layer.alpha_composite(tl, (int(rx - tl.width / 2), int(ry - tl.height / 2)))
    img.paste(layer, (0, 0), Image.composite(layer.split()[3], Image.new("L", img.size, 0), clip))
    d = ImageDraw.Draw(img)
    # North arrow, top right of the box.
    ax_, ay_ = bx + bw - 95, by + 95
    tip = (ax_ + math.sin(nt) * 50, ay_ - math.cos(nt) * 50)
    tail = (ax_ - math.sin(nt) * 40, ay_ + math.cos(nt) * 40)
    left = (ax_ - math.cos(nt) * 16, ay_ - math.sin(nt) * 16)
    right = (ax_ + math.cos(nt) * 16, ay_ + math.sin(nt) * 16)
    d.line([tail, tip], fill=ink, width=3)
    d.polygon([tip, left, (ax_, ay_), ], fill=ink)
    d.polygon([tip, right, (ax_, ay_)], outline=ink)
    d.text((tip[0] - 8 + math.sin(nt) * 22, tip[1] - 18 - math.cos(nt) * 22), "น", font=fb, fill=ink)
    # Scale under the box.
    scale_text = f"มาตราส่วน ๑ : {thai_num(scale)}" if rng.random() < 0.6 else f"มาตราส่วน 1 : {scale}"
    d.text((bx + 16, by + bh - 50), scale_text, font=f, fill=ink)

    # Text fields under the drawing.
    rai, ngan, wah = to_rnw(area)
    y = by + bh + 50
    owner = rng.choice(NAMES) + " " + rng.choice(SURNAMES)
    d.text((110, y), "ผู้ถือกรรมสิทธิ์", font=f, fill=ink)
    d.text((340, y), owner, font=fb, fill=ink)
    y += 70
    digits = thai_num if rng.random() < 0.6 else str
    wah_s = digits(f"{wah:.1f}" if wah % 1 else f"{int(wah)}")
    d.text((110, y), "ที่ดินแปลงนี้มีเนื้อที่ประมาณ", font=f, fill=ink)
    x = 110 + d.textlength("ที่ดินแปลงนี้มีเนื้อที่ประมาณ", font=f) + 20
    for v, unit in ((digits(rai), "ไร่"), (digits(ngan), "งาน"), (wah_s, "ตารางวา")):
        d.text((x, y), v, font=fb, fill=ink)
        x += d.textlength(v, font=fb) + 12
        d.text((x, y), unit, font=f, fill=ink)
        x += d.textlength(unit, font=f) + 26
    y += 70
    filler = [
        "ให้ไว้ ณ วันที่ " + thai_num(rng.randint(1, 28)) + " เดือน มีนาคม พ.ศ. " + thai_num(rng.randint(2500, 2565)),
        "เจ้าพนักงานที่ดิน ลงนาม ............................................",
        "สำนักงานที่ดินกรุงเทพมหานคร สาขาพระโขนง",
    ]
    for line in filler:
        if y > PAGE_H - 120:
            break
        d.text((110, y), line, font=f, fill=ink)
        y += 60
    d.text((PAGE_W - 360, PAGE_H - 110), "ท.ด. ๗๑", font=f, fill=ink)

    truth = {
        "kind": kind,
        "deed_kind": deed_kind,
        "corners_m": [list(map(float, q)) for q in world],
        "corners_page": [list(map(float, q)) for q in pts],
        "box_page": [bx, by, bx + bw, by + bh],
        "area_sqm": area,
        "rnw": [rai, ngan, wah],
        "scale": scale,
        "north_turn_deg": north_turn,
        "road_edge": 0,
        "edge_lengths": lengths,
        "drawing_share": bw * bh / (PAGE_W * PAGE_H),
    }
    return img, truth


def photograph(rng, img, pts_list):
    """Turn, mild perspective, uneven light, blur, noise; returns the picture and the warped point lists."""
    W, H = img.size
    out_w, out_h = int(W * 1.12), int(H * 1.08)
    src = np.float32([[0, 0], [W, 0], [W, H], [0, H]])
    ang = math.radians(rng.uniform(-6, 6))
    cx, cy = out_w / 2, out_h / 2
    dst = []
    for (x, y) in src:
        x0, y0 = x - W / 2, y - H / 2
        xr = x0 * math.cos(ang) - y0 * math.sin(ang)
        yr = x0 * math.sin(ang) + y0 * math.cos(ang)
        j = 0.025
        dst.append([cx + xr * 0.95 + rng.uniform(-j, j) * W, cy + yr * 0.95 + rng.uniform(-j, j) * H])
    Hm = cv2.getPerspectiveTransform(src, np.float32(dst))
    bg = np.array([rng.randint(70, 120), rng.randint(60, 100), rng.randint(40, 80)], dtype=np.uint8)
    arr = cv2.warpPerspective(np.asarray(img), Hm, (out_w, out_h), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=bg.tolist())
    # Uneven light: a broad gradient and a soft spot.
    yy, xx = np.mgrid[0:out_h, 0:out_w].astype(np.float32)
    gx, gy = rng.uniform(-1, 1), rng.uniform(-1, 1)
    light = 1 + 0.18 * ((xx / out_w - 0.5) * gx + (yy / out_h - 0.5) * gy)
    sx, sy = rng.uniform(0.2, 0.8) * out_w, rng.uniform(0.2, 0.8) * out_h
    light *= 1 - 0.15 * np.exp(-(((xx - sx) ** 2 + (yy - sy) ** 2) / (2 * (0.25 * out_w) ** 2)))
    arr = np.clip(arr.astype(np.float32) * light[..., None], 0, 255)
    arr += np.random.default_rng(rng.randint(0, 1 << 30)).normal(0, 4, arr.shape)
    pic = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))
    pic = pic.filter(ImageFilter.GaussianBlur(rng.uniform(0.6, 1.6)))
    # Smaller, as a phone picture sent through a chat app would be.
    k = rng.uniform(0.7, 0.85)
    pic = pic.resize((int(out_w * k), int(out_h * k)), Image.LANCZOS)
    S = np.diag([k, k, 1.0]) @ Hm

    def warp(pts):
        a = np.float32(pts).reshape(-1, 1, 2)
        return cv2.perspectiveTransform(a, S).reshape(-1, 2).tolist()

    return pic, [warp(p) for p in pts_list]


def main():
    out = Path(sys.argv[1])
    count = int(sys.argv[2]) if len(sys.argv) > 2 else 24
    seed = int(sys.argv[3]) if len(sys.argv) > 3 else 7
    out.mkdir(parents=True, exist_ok=True)
    rng = random.Random(seed)
    truths = []
    i = 0
    while len(truths) < count:
        made = draw_page(rng, i)
        if made is None:
            continue
        img, t = made
        bx0, by0, bx1, by1 = t["box_page"]
        pic, (corners, box) = photograph(rng, img, [t["corners_page"], [[bx0, by0], [bx1, by0], [bx1, by1], [bx0, by1]]])
        name = f"page_{len(truths) + 1:02d}.jpg"
        pic.save(out / name, quality=rng.randint(55, 80))
        t.update({"file": name, "size": list(pic.size), "corners_px": corners, "box_px": box})
        truths.append(t)
        i += 1
    (out / "truth.json").write_text(json.dumps(truths, ensure_ascii=False, indent=1), encoding="utf-8")
    kinds = {}
    for t in truths:
        kinds[len(t["corners_m"])] = kinds.get(len(t["corners_m"]), 0) + 1
    print(len(truths), "pages; corners:", dict(sorted(kinds.items())), "shares:", [round(t["drawing_share"], 2) for t in truths])


if __name__ == "__main__":
    main()
