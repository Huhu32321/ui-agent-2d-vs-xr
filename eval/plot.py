"""Success rate by interface and observation (grouped bars, min-max over runs as whiskers).
Run automatically by core/eval/run.ts as: python eval/plot.py OUT_DIR
"""
import csv
import os
import sys

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
from matplotlib.ticker import PercentFormatter  # noqa: E402

out_dir = sys.argv[1]
rows = list(csv.DictReader(open(os.path.join(out_dir, "summary.csv"), newline="", encoding="utf8")))
by = {(r["condition"], r["metric"]): r for r in rows if r["mean"]}
IFACES = [("2d", "2D web page"), ("xr", "XR panels")]
OBS = [("screenshot", "Screenshot only (clicks by coordinates)", "#257de0"), ("controls", "Screenshot + controls list (clicks by id)", "#f47230")]

fig, ax = plt.subplots(figsize=(6.4, 3.6), dpi=150)
bw = 0.36
for j, (obs, label, color) in enumerate(OBS):
    xs, ys, lo, hi = [], [], [], []
    for i, (iface, _) in enumerate(IFACES):
        r = by.get((f"{iface}-{obs}", "success"))
        if not r:
            continue
        y = float(r["mean"])
        xs.append(i + (j - 0.5) * bw)
        ys.append(y)
        lo.append(y - float(r["min"]))
        hi.append(float(r["max"]) - y)
    ax.bar(xs, ys, bw * 0.94, color=color, label=label)
    ax.errorbar(xs, ys, yerr=[lo, hi], fmt="none", ecolor="#333", elinewidth=0.8, capsize=2)
    for x, y, h in zip(xs, ys, hi):
        ax.text(x, y + h + 0.02, f"{y:.0%}", ha="center", va="bottom", fontsize=8)
ax.set_xticks(range(len(IFACES)), [n for _, n in IFACES], fontsize=9)
ax.set_ylim(0, 1.12)
ax.yaxis.set_major_formatter(PercentFormatter(1.0))
ax.set_ylabel("Tasks completed", fontsize=9)
r0 = next(iter(by.values()))
ax.set_title(f"Same agent, same task, two interfaces ({r0['runs']} runs × {r0['cases']} tasks)", loc="left", fontsize=9.5)
ax.grid(axis="y", color="#e6e8eb")
ax.set_axisbelow(True)
ax.spines[["top", "right"]].set_visible(False)
ax.legend(fontsize=7.5, frameon=False, loc="upper left", bbox_to_anchor=(0, -0.12))
fig.tight_layout()
fig.savefig(os.path.join(out_dir, "success.png"))
print("wrote", os.path.join(out_dir, "success.png"))
