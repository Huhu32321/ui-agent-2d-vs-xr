/**
 * Eval task (eval/RUBRIC.md). One case = one booking task; one condition = interface (2d | xr) x
 * observation (screenshot | controls). Each evaluate() call runs one full agent episode in a fresh
 * page of the built app (vite preview), and writes the episode (steps + screenshots) to
 * <outDir>/episodes/<case>-<iface>-<obs>-r<run>/ for the replay report.
 *
 *   success    1 if the last submitted booking equals the target in all 8 fields
 *   fields_ok  share of the 8 fields right in the last submitted booking (0 if none)
 *   steps      actions taken
 *   misclicks  share of clicks that landed on no enabled control
 *   turns      rotate_view / scroll actions
 */
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { preview, type PreviewServer } from "vite";
import type { Ask, Case, Condition, EvalOutcome } from "../core/eval/run.ts";
import type { ProviderId } from "../core/llm/types.ts";
import type { Iface, Obs } from "../src/agent.ts";
import type { Booking } from "../src/form.ts";
import { closeBrowser, runEpisode } from "../src/harness.ts";

const PORT = 5178;
let server: PreviewServer | null = null;
let outDir = "";
const runCount = new Map<string, number>();

export async function setup(o: { outDir: string }) {
  outDir = join(o.outDir, "episodes");
  server = await preview({ preview: { port: PORT, strictPort: true }, logLevel: "warn" });
}

export async function teardown() {
  await closeBrowser();
  await new Promise<void>((r) => server?.httpServer.close(() => r()) ?? r());
}

export async function evaluate(raw: Case, cond: Condition, ask: Ask): Promise<EvalOutcome> {
  const c = raw as Case & { task: string; target: Booking };
  const key = `${c.id}|${cond.name}`;
  const run = (runCount.get(key) ?? 0) + 1;
  runCount.set(key, run);

  const ep = await runEpisode({
    baseUrl: `http://localhost:${PORT}/`,
    caseId: c.id,
    task: c.task,
    target: c.target,
    iface: cond.iface as Iface,
    obs: cond.obs as Obs,
    run,
    ask,
    who: { provider: cond.provider as ProviderId, model: cond.model },
    outDir,
  });
  const id = `${c.id}-${ep.iface}-${ep.obs}-r${run}`;
  await writeFile(join(outDir, id, "episode.json"), JSON.stringify(ep, null, 1));

  const fields = Object.keys(c.target).length;
  const clicks = ep.steps.filter((s) => s.action?.action === "click");
  const missed = clicks.filter((s) => !s.hitEnabled).length;
  return {
    scores: {
      success: ep.success ? 1 : 0,
      fields_ok: ep.submitted ? (fields - ep.wrongFields.length) / fields : 0,
      steps: ep.steps.length,
      misclicks: clicks.length ? missed / clicks.length : 0,
      turns: ep.steps.filter((s) => s.action?.action === "rotate_view" || s.action?.action === "scroll").length,
    },
    answer: ep.success ? "success" : `wrong: ${ep.wrongFields.join(" ")}`,
    extra: { episode: id, saidDone: ep.saidDone },
  };
}
