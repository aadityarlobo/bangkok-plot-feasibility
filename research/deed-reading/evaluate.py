"""Scores the readings against the truth, adds way D (a local step that moves each read corner to the nearest
boundary mark or line corner found by plain image analysis) and prints the table for deed-reading.md.

    python -I evaluate.py PAGES_DIR RUN.json [RUN.json ...] [--overlays OUT_DIR]

Corner error: the read outline (picture pixels) is scaled so its area equals the deed's true area, then fitted
to the true outline in metres by the best turn and shift (corner order matched, both directions); each corner's
distance after the fit, in metres and as a share of the true outline's bounding diagonal. Pages whose corner
count is wrong are counted as count failures and left out of the error figures.
"""
import json
import math
import statistics
import sys
import time
from pathlib import Path

import cv2
import numpy as np


def area(p):
    return 0.5 * sum(p[i][0] * p[(i + 1) % len(p)][1] - p[(i + 1) % len(p)][0] * p[i][1] for i in range(len(p)))


def fit(read_px, truth_m, true_area):
    """Best match of a read outline to the truth: (errors in m per truth corner, mapping read index -> truth index)."""
    n = len(truth_m)
    R = np.array([[x, -y] for x, y in read_px], float)
    a = abs(area(R.tolist()))
    if a <= 0:
        return None
    R *= math.sqrt(true_area / a)
    T = np.array(truth_m, float)
    best = None
    for rev in (False, True):
        for s in range(n):
            idx = [((s - j) if rev else (j + s)) % n for j in range(n)]
            Tm = T[idx]
            # Rotation and shift only (Kabsch in 2D, no reflection).
            rc, tc = R.mean(0), Tm.mean(0)
            A, B = R - rc, Tm - tc
            ang = math.atan2((A[:, 0] * B[:, 1] - A[:, 1] * B[:, 0]).sum(), (A * B).sum())
            c, s_ = math.cos(ang), math.sin(ang)
            Rr = A @ np.array([[c, s_], [-s_, c]]) + tc
            err = np.linalg.norm(Rr - Tm, axis=1)
            if best is None or err.sum() < best[0].sum():
                best = (err, idx)
    return best


def refine(gray, corners, box):
    """Way D: each corner moves to the centre of a round boundary mark nearby, else to the nearest line corner."""
    bw, bh = box[2] - box[0], box[3] - box[1]
    diag = math.hypot(bw, bh)
    reach = 0.025 * diag
    rmin, rmax = max(3, int(0.004 * diag)), max(6, int(0.016 * diag))
    out = []
    for x, y in corners:
        x0, y0 = int(max(0, x - reach - rmax)), int(max(0, y - reach - rmax))
        x1, y1 = int(min(gray.shape[1], x + reach + rmax)), int(min(gray.shape[0], y + reach + rmax))
        win = gray[y0:y1, x0:x1]
        if win.size == 0:
            out.append([x, y]); continue
        cand = []
        circles = cv2.HoughCircles(cv2.GaussianBlur(win, (3, 3), 0), cv2.HOUGH_GRADIENT, dp=1, minDist=rmin * 2, param1=120, param2=14, minRadius=rmin, maxRadius=rmax)
        if circles is not None:
            for cx, cy, r in circles[0]:
                d = math.hypot(cx + x0 - x, cy + y0 - y)
                if d <= reach:
                    cand.append((d, cx + x0, cy + y0))
        if not cand:
            pts = cv2.goodFeaturesToTrack(win, 12, 0.05, 4, blockSize=5)
            if pts is not None:
                for px, py in pts.reshape(-1, 2):
                    d = math.hypot(px + x0 - x, py + y0 - y)
                    if d <= reach:
                        cand.append((d, px + x0, py + y0))
        if cand:
            _, nx, ny = min(cand)
            out.append([float(nx), float(ny)])
        else:
            out.append([x, y])
    return out


def ang_diff(a, b):
    return abs((a - b + 180) % 360 - 180)


def score_page(t, corners_px, fields, drawing, secs, usd):
    n_t = len(t["corners_m"])
    tm = np.array(t["corners_m"])
    diag = math.hypot(*(tm.max(0) - tm.min(0)))
    rec = {"file": t["file"], "n_true": n_t, "n_read": len(corners_px) if corners_px else 0, "secs": secs, "usd": usd}
    rec["count_ok"] = rec["n_read"] == n_t
    rai, ngan, wah = t["rnw"]
    rec["area_ok"] = bool(fields) and fields.get("area_rai") == rai and fields.get("area_ngan") == ngan and fields.get("area_wah") is not None and abs(fields["area_wah"] - wah) < 0.05
    sc = (drawing or {}).get("scale_denominator") or (fields or {}).get("scale_denominator")
    rec["scale_ok"] = sc == t["scale"]
    nt = (drawing or {}).get("north_turn_deg")
    rec["north_err"] = None if nt is None else ang_diff(nt, t["north_turn_deg"])
    if rec["count_ok"]:
        err, idx = fit(corners_px, t["corners_m"], t["area_sqm"])
        rec["err_m"] = err.tolist()
        rec["err_pct"] = (err / diag * 100).tolist()
        tp = [[x, -y] for x, y in t["corners_px"]]
        tpa = np.array(tp)
        perr, _ = fit(corners_px, tp, abs(area(tp)))
        rec["px_err_pct"] = (perr / math.hypot(*(tpa.max(0) - tpa.min(0))) * 100).tolist()
        re = (drawing or {}).get("road_edge_start")
        if re is not None and 0 <= re < n_t:
            rec["road_ok"] = {idx[re], idx[(re + 1) % n_t]} == {0, 1}
        else:
            rec["road_ok"] = False
    return rec


def summary(name, recs):
    n = len(recs)
    ok = [r for r in recs if r["count_ok"]]
    pct = [e for r in ok for e in r["err_pct"]]
    m = [e for r in ok for e in r["err_m"]]
    north = [r["north_err"] for r in recs if r["north_err"] is not None]
    pages_all4 = sum(1 for r in ok if max(r["err_pct"]) < 4)
    q = lambda xs, k: float(np.percentile(xs, k)) if xs else float("nan")
    return {
        "way": name, "pages": n, "count_ok": f"{len(ok)}/{n}",
        "median_pct": round(q(pct, 50), 2), "p90_pct": round(q(pct, 90), 2), "under4_share": round(sum(e < 4 for e in pct) / len(pct) * 100, 1) if pct else 0,
        "median_m": round(q(m, 50), 2), "p90_m": round(q(m, 90), 2), "max_m": round(max(m), 2) if m else None,
        "read_median_pct": round(q([e for r in ok for e in r["px_err_pct"]], 50), 2), "read_p90_pct": round(q([e for r in ok for e in r["px_err_pct"]], 90), 2),
        "pages_all_under4": f"{pages_all4}/{n}",
        "area_ok": f"{sum(r['area_ok'] for r in recs)}/{n}", "scale_ok": f"{sum(r['scale_ok'] for r in recs)}/{n}",
        "road_ok": f"{sum(r.get('road_ok', False) for r in recs)}/{n}",
        "north_med_err": round(statistics.median(north), 1) if north else None, "north_max_err": round(max(north), 1) if north else None,
        "usd_per_deed": round(statistics.mean(r["usd"] for r in recs), 4), "secs_per_deed": round(statistics.median(r["secs"] for r in recs), 1),
    }


def main():
    args = sys.argv[1:]
    overlays = None
    if "--overlays" in args:
        i = args.index("--overlays")
        overlays = Path(args[i + 1])
        args = args[:i] + args[i + 2:]
    pages = Path(args[0])
    truth = {t["file"]: t for t in json.loads((pages / "truth.json").read_text(encoding="utf-8"))}
    table = []
    for run_path in args[1:]:
        run = json.loads(Path(run_path).read_text(encoding="utf-8"))
        model = Path(run_path).stem
        per = {w: [] for w in "ABCD"}
        for f, r in sorted(run.items()):
            t = truth[f]
            A = r.get("A") or {}
            if A:
                per["A"].append(score_page(t, A.get("corners_px"), (A.get("input") or {}), A.get("input"), A.get("seconds", 0), A.get("usd", 0)))
            B1 = r.get("B1") or {}
            for w in "BC":
                x = r.get(w + "2") or {}
                if B1:
                    per[w].append(score_page(t, x.get("corners_px"), B1.get("input") or {}, x.get("input"), B1.get("seconds", 0) + x.get("seconds", 0), B1.get("usd", 0) + x.get("usd", 0)))
            # D: the local step on C's corners (the grid way), timed.
            x = r.get("C2") or {}
            if x.get("corners_px"):
                t0 = time.time()
                gray = cv2.cvtColor(cv2.imread(str(pages / f)), cv2.COLOR_BGR2GRAY)
                d = refine(gray, x["corners_px"], r["crop_box"])
                secs = B1.get("seconds", 0) + x.get("seconds", 0) + time.time() - t0
                r["D_corners_px"] = d
                per["D"].append(score_page(t, d, B1.get("input") or {}, x.get("input"), secs, B1.get("usd", 0) + x.get("usd", 0)))
            elif B1:
                per["D"].append(score_page(t, None, B1.get("input") or {}, x.get("input"), 0, B1.get("usd", 0)))
            if overlays is not None:
                overlays.mkdir(parents=True, exist_ok=True)
                img = cv2.imread(str(pages / f))
                cv2.polylines(img, [np.int32(t["corners_px"])], True, (0, 170, 0), 3)
                for key, col in (("A", (0, 0, 255)), ("C2", (255, 0, 0))):
                    cp = (r.get(key) or {}).get("corners_px")
                    if cp:
                        cv2.polylines(img, [np.int32(cp)], True, col, 2)
                if r.get("D_corners_px"):
                    for x_, y_ in r["D_corners_px"]:
                        cv2.circle(img, (int(x_), int(y_)), 6, (0, 200, 255), 2)
                cv2.imwrite(str(overlays / f"{model}_{f}"), img)
        for w, recs in per.items():
            if recs:
                s = summary(w, recs)
                s["model"] = model
                table.append(s)
                fails = [f"{r['file']}:{r['n_read']}/{r['n_true']}" for r in recs if not r["count_ok"]]
                s["count_failures"] = fails
    for s in table:
        print(json.dumps(s, ensure_ascii=False))


if __name__ == "__main__":
    main()
