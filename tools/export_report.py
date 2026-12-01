"""Copy one eval run into public/runs/ for the replay report (GitHub Pages).

    python tools/export_report.py eval/out/<stamp>

- every episode's screenshots -> public/runs/<episode>/stepNN.webp (800x450, so the whole set stays small)
- every episode.json -> public/runs/<episode>/episode.json (click points rescaled to 800x450)
- summary.csv + meta.json + eval/labels.json -> public/runs/results.json
- public/runs/index.json lists the episodes with their outcome
"""
import csv
import json
import os
import shutil
import sys

from PIL import Image

src = sys.argv[1]
W, H = 800, 450
SCALE = W / 1280
dst = "public/runs"
if os.path.isdir(dst):
    shutil.rmtree(dst)
os.makedirs(dst)

eps_dir = os.path.join(src, "episodes")
index = []
for name in sorted(os.listdir(eps_dir)):
    d = os.path.join(eps_dir, name)
    f = os.path.join(d, "episode.json")
    if not os.path.exists(f):
        continue
    ep = json.load(open(f, encoding="utf8"))
    out = os.path.join(dst, name)
    os.makedirs(out)
    shots = [s["shot"] for s in ep["steps"]] + [ep["finalShot"]]
    for shot in shots:
        im = Image.open(os.path.join(d, shot)).convert("RGB").resize((W, H), Image.LANCZOS)
        im.save(os.path.join(out, shot.replace(".jpg", ".webp")), "WEBP", quality=62, method=6)
    for s in ep["steps"]:
        s["shot"] = s["shot"].replace(".jpg", ".webp")
        if s.get("click"):
            s["click"] = [round(s["click"][0] * SCALE, 1), round(s["click"][1] * SCALE, 1)]
    ep["finalShot"] = ep["finalShot"].replace(".jpg", ".webp")
    json.dump(ep, open(os.path.join(out, "episode.json"), "w", encoding="utf8"), separators=(",", ":"))
    index.append({
        "id": name, "case": ep["caseId"], "iface": ep["iface"], "obs": ep["obs"], "run": ep["run"],
        "task": ep["task"], "success": ep["success"], "steps": len(ep["steps"]), "wrong": ep["wrongFields"],
    })

json.dump(index, open(os.path.join(dst, "index.json"), "w", encoding="utf8"), indent=0)

summary = list(csv.DictReader(open(os.path.join(src, "summary.csv"), encoding="utf8")))
meta = json.load(open(os.path.join(src, "meta.json"), encoding="utf8"))
labels = json.load(open("eval/labels.json", encoding="utf8")) if os.path.exists("eval/labels.json") else {}
json.dump({"summary": summary, "meta": {k: meta[k] for k in ("date", "runsPerCondition", "modelVersions", "cases")}, "labels": labels},
          open(os.path.join(dst, "results.json"), "w", encoding="utf8"), indent=1)

size = sum(os.path.getsize(os.path.join(r, f)) for r, _, fs in os.walk(dst) for f in fs)
print(f"{len(index)} episodes -> {dst} ({size / 1e6:.1f} MB)")
