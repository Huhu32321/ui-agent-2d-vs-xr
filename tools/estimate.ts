/**
 * Cost and time estimate for `npm run eval`, printed before running it.
 * Uses the per-call token counts measured in the pilot runs (eval/pilot/*), so run tools/pilot.ts first.
 *
 *   npx tsx tools/estimate.ts [--runs 3] [--in-usd 0.4] [--out-usd 1.6]
 * Prices are USD per 1M tokens; the defaults are a deliberately high guess for qwen3.7-plus.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { parseArgs } from "node:util";

const { values: a } = parseArgs({ options: { runs: { type: "string", default: "3" }, "in-usd": { type: "string", default: "0.4" }, "out-usd": { type: "string", default: "1.6" } } });
const cases = readFileSync("eval/cases.jsonl", "utf8").trim().split("\n").length;
const conds = JSON.parse(readFileSync("eval/conditions.json", "utf8")) as { name: string; obs: string }[];
const runs = Number(a.runs);

const per: Record<string, { calls: number; inTok: number; outTok: number; ms: number; episodes: number }> = {};
for (const d of existsSync("eval/pilot") ? readdirSync("eval/pilot") : []) {
  const f = `eval/pilot/${d}/summary.json`;
  if (!existsSync(f)) continue;
  const obs = d.split("-")[1];
  const p = (per[obs] ??= { calls: 0, inTok: 0, outTok: 0, ms: 0, episodes: 0 });
  for (const e of JSON.parse(readFileSync(f, "utf8"))) {
    p.episodes++;
    for (const s of e.steps) {
      p.calls++;
      p.inTok += s.tokens[0];
      p.outTok += s.tokens[1];
      p.ms += s.latencyMs;
    }
  }
}
if (!Object.keys(per).length) throw new Error("no pilot summaries in eval/pilot; run tools/pilot.ts first");

let calls = 0, inTok = 0, outTok = 0, sec = 0;
const STEPS_ASSUMED = 18; // pilot episodes average 13-15 steps; XR failures run to the 25-step limit
for (const c of conds) {
  const p = per[c.obs] ?? Object.values(per)[0];
  const n = cases * runs * STEPS_ASSUMED;
  calls += n;
  inTok += n * (p.inTok / p.calls);
  outTok += n * (p.outTok / p.calls);
  sec += n * (p.ms / p.calls / 1000 + 0.8); // + browser time per step
}
const usd = (inTok / 1e6) * Number(a["in-usd"]) + (outTok / 1e6) * Number(a["out-usd"]);
console.log(`${conds.length} conditions x ${cases} cases x ${runs} runs = ${conds.length * cases * runs} episodes, assuming ${STEPS_ASSUMED} steps each`);
for (const [k, p] of Object.entries(per)) console.log(`  pilot ${k}: ${p.calls} calls, ${Math.round(p.inTok / p.calls)} in / ${Math.round(p.outTok / p.calls)} out tokens per call, ${(p.ms / p.calls / 1000).toFixed(1)} s per call`);
console.log(`~${calls} calls, ~${(inTok / 1e6).toFixed(1)}M input + ${(outTok / 1e6).toFixed(2)}M output tokens`);
console.log(`~$${usd.toFixed(2)} at $${a["in-usd"]} / $${a["out-usd"]} per 1M tokens; ~${(sec / 3600).toFixed(1)} h`);
