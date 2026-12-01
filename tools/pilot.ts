/**
 * Day-1 risk check (not the evaluation): can the model click the right place from a screenshot?
 * Runs the pilot tasks below (separate from eval/cases.jsonl) once each.
 *
 *   npx tsx tools/pilot.ts [--iface 2d|xr] [--obs screenshot|controls] [--only p1,p3] [--base http://localhost:5177/]
 *
 * Writes eval/pilot/<iface>-<obs>/<episode>/stepNN.jpg and summary.json (gitignored).
 */
import "dotenv/config";
import { writeFile, mkdir } from "node:fs/promises";
import { parseArgs } from "node:util";
import { chat } from "../core/llm/chat.ts";
import { directTransport } from "../core/replay/node.ts";
import type { Ask } from "../core/eval/run.ts";
import { describeAction, type Iface, type Obs } from "../src/agent.ts";
import { closeBrowser, runEpisode } from "../src/harness.ts";
import type { Booking } from "../src/form.ts";

const { values: a } = parseArgs({
  options: {
    iface: { type: "string", default: "2d" },
    obs: { type: "string", default: "screenshot" },
    only: { type: "string" },
    base: { type: "string", default: "http://localhost:5177/" },
  },
});

const B = (p: Partial<Booking>): Booking => ({ date: null, time: null, adult: 0, student: 0, child: 0, tour: "none", wheelchair: false, name: "", ...p });
const PILOT: { id: string; task: string; target: Booking }[] = [
  { id: "p1", task: "Book a visit on Saturday 9 January 2027 at 13:00 for 2 adults, under the name Okafor.", target: B({ date: "2027-01-09", time: "13:00", adult: 2, name: "Okafor" }) },
  { id: "p2", task: "Book one student ticket for 21 January 2027 at 10:00 with an English guided tour. Name: Lindqvist.", target: B({ date: "2027-01-21", time: "10:00", student: 1, tour: "en", name: "Lindqvist" }) },
  { id: "p3", task: "Book 1 adult and 2 children for Sunday 17 January 2027 at 14:30. We need wheelchair access. Name: Moreau.", target: B({ date: "2027-01-17", time: "14:30", adult: 1, child: 2, wheelchair: true, name: "Moreau" }) },
  { id: "p4", task: "Book a Spanish guided tour for 3 adults on 29 January 2027 at 11:30, name Tanaka.", target: B({ date: "2027-01-29", time: "11:30", adult: 3, tour: "es", name: "Tanaka" }) },
  { id: "p5", task: "Book 1 adult and 1 student on 6 January 2027 at 13:00. Name: Ahmed.", target: B({ date: "2027-01-06", time: "13:00", adult: 1, student: 1, name: "Ahmed" }) },
];

const t = directTransport();
const ask: Ask = (o) => chat(t, { temperature: 0, ...o }) as any;
const iface = a.iface as Iface, obs = a.obs as Obs;
const out = `eval/pilot/${iface}-${obs}`;
await mkdir(out, { recursive: true });
const only = a.only?.split(",");
const res = [];
for (const c of PILOT.filter((p) => !only || only.includes(p.id))) {
  const ep = await runEpisode({ baseUrl: a.base!, caseId: c.id, task: c.task, target: c.target, iface, obs, run: 1, ask, who: {}, outDir: out });
  res.push(ep);
  console.log(`\n${c.id} ${ep.success ? "SUCCESS" : "FAIL " + ep.wrongFields.join(",")}  steps=${ep.steps.length}  model=${ep.model}`);
  for (const s of ep.steps) console.log(`  ${s.step}. ${s.action ? describeAction(s.action) : "ERR " + s.error} -> ${s.hit ?? ""} ${s.note ?? ""}  | ${s.action?.reason.slice(0, 110) ?? ""}`);
}
await writeFile(`${out}/summary.json`, JSON.stringify(res, null, 1));
console.log(`\n${res.filter((r) => r.success).length}/${res.length} succeeded`);
await closeBrowser();
