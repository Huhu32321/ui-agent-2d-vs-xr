// One line per step is too much to read for many runs: print each failed episode as an action string.
import { readdirSync, readFileSync, existsSync } from "node:fs";
const dir = process.argv[2] + "/episodes";
const only = process.argv[3];
for (const id of readdirSync(dir).sort()) {
  const f = `${dir}/${id}/episode.json`;
  if (!existsSync(f) || (only && !id.includes(only))) continue;
  const e = JSON.parse(readFileSync(f, "utf8"));
  if (e.success) continue;
  const seq = e.steps.map((s) => {
    const a = s.action;
    if (!a) return "ERR";
    if (a.action === "click") return `c:${s.hit ?? "-"}${s.hitEnabled ? "" : "!"}`;
    if (a.action === "rotate_view") return `R${a.direction[0]}`;
    if (a.action === "scroll") return `S${a.direction[0]}`;
    if (a.action === "type") return `t"${a.text}"`;
    return "DONE";
  }).join(" ");
  console.log(`\n${id} wrong=${e.wrongFields.join(",")}\n  ${seq}`);
  const last = e.steps.filter((s) => s.action).slice(-2).map((s) => s.action.reason.slice(0, 170));
  for (const r of last) console.log(`  > ${r}`);
}
