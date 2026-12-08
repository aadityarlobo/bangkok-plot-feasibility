"""Reads deed pictures with Claude in three ways (A, B, C) and keeps every reply, its tokens and its time.

    python -I read_pages.py PAGES_DIR OUT.json MODEL [WAYS] [FIRST] [LAST]

WAYS is a string of A, B, C (default ABC). C reuses B's first call. Every call's cost goes to costs.jsonl
beside this script; the run stops before a call once the total reaches CAP_USD.

The 5.5 models refuse tool_choice "tool" and "any", so the reply comes through a strict tool with
tool_choice "auto" and a system line asking for it; a reply with no tool call counts as a failure.
"""
import base64
import io
import json
import os
import sys
import threading
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
LEDGER = HERE / "costs.jsonl"
CAP_USD = 8.0
PRICES = {"claude-sonnet-5-5": (2.0, 10.0), "claude-opus-5-5": (4.0, 20.0)}  # USD per million in, out
MAX_SIDE = 1568
lock = threading.Lock()


def spent():
    if not LEDGER.exists():
        return 0.0
    return sum(json.loads(l)["usd"] for l in LEDGER.read_text().splitlines() if l.strip())


NUM_OR_NULL = {"anyOf": [{"type": "number"}, {"type": "null"}]}
INT_OR_NULL = {"anyOf": [{"type": "integer"}, {"type": "null"}]}
POINT = {"type": "object", "properties": {"x": {"type": "number"}, "y": {"type": "number"}}, "required": ["x", "y"], "additionalProperties": False}
BOX = {"type": "object", "properties": {k: {"type": "number"} for k in ("left", "top", "right", "bottom")}, "required": ["left", "top", "right", "bottom"], "additionalProperties": False}

FIELDS = {
    "is_land_document": {"type": "boolean", "description": "True for a Thai title deed, land certificate or survey plan."},
    "area_rai": INT_OR_NULL,
    "area_ngan": INT_OR_NULL,
    "area_wah": NUM_OR_NULL,
    "scale_denominator": INT_OR_NULL,
}
DRAWING = {
    "drawing_found": {"type": "boolean"},
    "corners": {"type": "array", "items": POINT, "description": "The plot's corners in order around the outline."},
    "road_edge_start": INT_OR_NULL,
    "north_turn_deg": NUM_OR_NULL,
    "edge_lengths_m": {"type": "array", "items": NUM_OR_NULL, "description": "Printed length of each edge, edge i from corner i to corner i+1; empty when none are printed."},
}

SYSTEM = (
    "You read Thai land documents (โฉนดที่ดิน, น.ส. 3 ก., survey plans) for a building feasibility tool. "
    "Always answer by calling the tool exactly once. Never copy names or ID numbers of people."
)

GUIDE_DRAWING = (
    "The plot drawing (รูปแผนที่) shows one plot outlined with a thick line, with round boundary marks (หมุดหลักเขต) at its corners. "
    "Thin lines around it are neighbouring plots and carry on past the corners: they are not the plot. A shaded strip with a road name is the road. "
    "List every corner of the thick plot outline where the boundary changes direction, in order around the plot, each once. "
    "Coordinates are fractions of the image as given: x from 0 at the left edge to 1 at the right edge, y from 0 at the top to 1 at the bottom. Give the centre of each boundary mark to three decimals. "
    "road_edge_start: the index of the corner where the plot edge that faces the road begins (that edge runs to the next corner); null if no road is drawn. "
    "north_turn_deg: the angle of the north arrow (น) measured clockwise from straight up on the image, from -180 to 180; null if none. "
    "edge_lengths_m: the lengths printed beside the plot edges, in metres, listed in the same order as the edges; an empty list when none are printed."
)
GUIDE_FIELDS = (
    "area_rai, area_ngan, area_wah: the area written on the document as ไร่, งาน, ตารางวา (Thai digits are ๐๑๒๓๔๕๖๗๘๙; the numbers may be handwritten). "
    "The same area is often also written out in Thai words in brackets under the numbers (for example สิบสองไร่หนึ่งงานหกสิบเอ็ดตารางวา): read both and give the value they agree on; "
    "a fraction of a wah may be written as a small number over ๑๐. Null for any part you cannot read. "
    "scale_denominator: the scale of the plot drawing, from มาตราส่วน 1:N, give N. If two scales are printed, มาตราส่วนในระวาง is the map sheet's scale: give the other one, the drawing's."
)


def tool(props, desc):
    return {"name": "deed_reading", "description": desc, "strict": True,
            "input_schema": {"type": "object", "properties": props, "required": list(props), "additionalProperties": False}}


def encode(img, quality=88):
    img = img.convert("RGB")
    if max(img.size) > MAX_SIDE:
        k = MAX_SIDE / max(img.size)
        img = img.resize((round(img.width * k), round(img.height * k)), Image.LANCZOS)
    buf = io.BytesIO()
    img.save(buf, "JPEG", quality=quality)
    return img.size, base64.b64encode(buf.getvalue()).decode()


def call(model, img_b64, text, tl, tag):
    in_p, out_p = PRICES[model]
    with lock:
        if spent() >= CAP_USD:
            raise SystemExit("cap reached")
    body = {
        "model": model, "max_tokens": 3000, "system": SYSTEM, "tools": [tl], "tool_choice": {"type": "auto"},
        "messages": [{"role": "user", "content": [
            {"type": "image", "source": {"type": "base64", "media_type": "image/jpeg", "data": img_b64}},
            {"type": "text", "text": text}]}],
    }
    req = urllib.request.Request("https://api.anthropic.com/v1/messages", data=json.dumps(body).encode(), headers={
        "x-api-key": os.environ["ANTHROPIC_API_KEY"], "anthropic-version": "2023-06-01", "content-type": "application/json"})
    t0 = time.time()
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=120) as f:
                out = json.load(f)
            break
        except urllib.error.HTTPError as e:
            msg = e.read().decode()[:300]
            if e.code in (429, 500, 529) and attempt < 2:
                time.sleep(5 * (attempt + 1))
                continue
            return {"error": f"{e.code} {msg}", "seconds": time.time() - t0, "usd": 0}
    secs = time.time() - t0
    u = out["usage"]
    usd = (u["input_tokens"] + u.get("cache_creation_input_tokens", 0)) * in_p / 1e6 + u["output_tokens"] * out_p / 1e6
    with lock:
        with LEDGER.open("a") as f:
            f.write(json.dumps({"tag": tag, "model": model, "in": u["input_tokens"], "out": u["output_tokens"], "usd": usd}) + "\n")
    use = [c for c in out["content"] if c["type"] == "tool_use"]
    return {"input": use[0]["input"] if use else None, "seconds": secs, "usd": usd, "in": u["input_tokens"], "out": u["output_tokens"], "stop": out.get("stop_reason")}


def grid_overlay(img):
    """A ruled grid every tenth with its numbers along the edges, for way C."""
    img = img.convert("RGBA")
    lay = Image.new("RGBA", img.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(lay)
    f = ImageFont.truetype("C:/Windows/Fonts/arial.ttf", max(14, img.width // 60))
    for k in range(11):
        x = round(k / 10 * (img.width - 1))
        y = round(k / 10 * (img.height - 1))
        d.line([(x, 0), (x, img.height)], fill=(0, 120, 255, 110), width=2)
        d.line([(0, y), (img.width, y)], fill=(0, 120, 255, 110), width=2)
        for kk in range(1, 10, 2):
            pass
        if 0 < k < 10:
            d.text((x + 3, 2), str(k), font=f, fill=(0, 90, 220, 255))
            d.text((x + 3, img.height - f.size - 6), str(k), font=f, fill=(0, 90, 220, 255))
            d.text((3, y + 2), str(k), font=f, fill=(0, 90, 220, 255))
            d.text((img.width - f.size, y + 2), str(k), font=f, fill=(0, 90, 220, 255))
    return Image.alpha_composite(img, lay).convert("RGB")


def crop_box(page, box_frac, margin=0.1):
    l, t, r, b = box_frac["left"], box_frac["top"], box_frac["right"], box_frac["bottom"]
    W, H = page.size
    w, h = (r - l) * W, (b - t) * H
    x0 = max(0, int(l * W - margin * w)); y0 = max(0, int(t * H - margin * h))
    x1 = min(W, int(r * W + margin * w)); y1 = min(H, int(b * H + margin * h))
    return (x0, y0, x1, y1)


def read_page(model, ways, path):
    page = Image.open(path)
    W, H = page.size
    res = {"file": path.name}
    if "A" in ways:
        _, b64 = encode(page)
        props = {**FIELDS, **DRAWING}
        r = call(model, b64, "Read this land document. " + GUIDE_FIELDS + " " + GUIDE_DRAWING, tool(props, "What the document shows."), f"A:{path.name}")
        if r.get("input"):
            r["corners_px"] = [[p["x"] * W, p["y"] * H] for p in r["input"].get("corners", [])]
        res["A"] = r
    if "B" in ways or "C" in ways:
        _, b64 = encode(page)
        props = {**FIELDS, "drawing_found": {"type": "boolean"}, "drawing_box": BOX}
        r1 = call(model, b64, "Read this land document. " + GUIDE_FIELDS + " drawing_box: the box around the plot drawing (รูปแผนที่) including its scale line and north arrow, as fractions of the image (0 to 1, from the left and from the top).", tool(props, "The document's written fields and where its drawing is."), f"B1:{path.name}")
        res["B1"] = r1
        if r1.get("input") and r1["input"].get("drawing_found") and r1["input"].get("drawing_box"):
            box = crop_box(page, r1["input"]["drawing_box"])
            crop = page.crop(box)
            res["crop_box"] = box
            for way in [w for w in "BC" if w in ways]:
                im = crop if way == "B" else grid_overlay(crop)
                _, b64 = encode(im, 92)
                text = "This is the plot drawing cut from a Thai land document. " + GUIDE_DRAWING + " Also read scale_denominator, the drawing's scale from มาตราส่วน 1:N, if it is in the picture; if two are printed, มาตราส่วนในระวาง is the map sheet's scale: give the other one."
                if way == "C":
                    text += " Blue ruled lines are drawn every tenth of the image and numbered: line k is at fraction k/10. Use them to measure each corner's position."
                props = {**DRAWING, "scale_denominator": INT_OR_NULL}
                r2 = call(model, b64, text, tool(props, "The plot drawing as read."), f"{way}2:{path.name}")
                if r2.get("input"):
                    cw, ch = box[2] - box[0], box[3] - box[1]
                    r2["corners_px"] = [[box[0] + p["x"] * cw, box[1] + p["y"] * ch] for p in r2["input"].get("corners", [])]
                res[way + "2"] = r2
    return res


def main():
    pages_dir, out_path, model = Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3]
    ways = sys.argv[4] if len(sys.argv) > 4 else "ABC"
    files = sorted(pages_dir.glob("*.jpg")) + sorted(pages_dir.glob("*.png"))
    first = int(sys.argv[5]) if len(sys.argv) > 5 else 1
    last = int(sys.argv[6]) if len(sys.argv) > 6 else len(files)
    files = files[first - 1:last]
    done = json.loads(out_path.read_text(encoding="utf-8")) if out_path.exists() else {}
    todo = [f for f in files if f.name not in done]
    with ThreadPoolExecutor(4) as ex:
        for res in ex.map(lambda f: read_page(model, ways, f), todo):
            done[res["file"]] = res
            out_path.write_text(json.dumps(done, ensure_ascii=False, indent=1), encoding="utf-8")
            print(res["file"], "spent so far", round(spent(), 3), flush=True)


if __name__ == "__main__":
    main()
