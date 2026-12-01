/**
 * Starting point for failure labelling (eval/failure_codes.md): proposes a code for every failed
 * episode from the logs and prints a compact digest of each failed run to read.
 *
 *   npx tsx tools/suggest-codes.ts eval/out/<stamp> > eval/out/<stamp>/digest.txt
 *
 * Writes eval/labels.suggested.json. The final labels go in eval/labels.json
 * ({ "<episode>": { "code", "note", "suggested" } }), written by a person after reading the runs.
 */
import { readdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import type { Episode } from "../src/harness.ts";
import { describeAction } from "../src/agent.ts";

const dir = join(process.argv[2], "episodes");
const out: Record<string, { code: string; why: string }> = {};
const COVERED = new Set(["wheelchair", "name"]);

for (const id of readdirSync(dir).sort()) {
  const f = join(dir, id, "episode.json");
  if (!existsSync(f)) continue;
  const ep = JSON.parse(readFileSync(f, "utf8")) as Episode;
  if (ep.success) continue;
  const clicks = ep.steps.filter((s) => s.action?.action === "click");
  const notice = clicks.filter((s) => /Notice card/.test(s.hit ?? "")).length;
  const missed = clicks.filter((s) => !s.hitEnabled);
  const turns = ep.steps.filter((s) => s.action?.action === "rotate_view" || s.action?.action === "scroll").length;
  const coveredWrong = ep.wrongFields.some((w) => COVERED.has(w));
  let code = "OTH", why = "";
  if (ep.iface === "xr" && (notice > 0 || (coveredWrong && /notice|covered|hidden|blocked/i.test(ep.steps.map((s) => s.action?.reason ?? "").join(" "))))) {
    code = "OCC";
    why = `${notice} clicks on the notice card; wrong: ${ep.wrongFields.join(",")}`;
  } else if (turns >= 8 && (ep.wrongFields.includes("not submitted") || ep.steps.length >= 25)) {
    code = "NAV";
    why = `${turns} turns/scrolls, ${ep.steps.length} steps`;
  } else if (missed.length >= 2) {
    code = "LOC";
    why = `${missed.length} of ${clicks.length} clicks hit no enabled control`;
  } else why = `wrong: ${ep.wrongFields.join(",")}; said done: ${ep.saidDone}`;
  out[id] = { code, why };

  console.log(`\n=== ${id}  suggested ${code} (${why})`);
  console.log(`task: ${ep.task}`);
  console.log(`submitted: ${JSON.stringify(ep.submitted)}  wrong: ${ep.wrongFields.join(",")}`);
  for (const s of ep.steps) {
    const v = s.view && "yaw" in s.view ? ` [yaw ${s.view.yaw} pitch ${s.view.pitch}]` : s.view && "scrollY" in s.view ? ` [y ${s.view.scrollY}]` : "";
    const hit = s.action?.action === "click" ? ` -> ${s.hit ?? "nothing"}${s.hitEnabled ? "" : " (miss)"}` : "";
    console.log(`  ${s.step}.${v} ${s.action ? describeAction(s.action as any) : "ERR " + s.error}${hit}${s.note ? ` {${s.note}}` : ""} | ${(s.action?.reason ?? "").slice(0, 150)}`);
  }
}
writeFileSync("eval/labels.suggested.json", JSON.stringify(out, null, 1) + "\n");
console.error(`${Object.keys(out).length} failed episodes; suggestions in eval/labels.suggested.json`);
