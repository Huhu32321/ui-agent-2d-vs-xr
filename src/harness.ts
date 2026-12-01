/**
 * One executor for both interfaces (Node + Playwright). The 2D page and the XR scene are both
 * browser pages, so a click is always page.mouse.click(x, y): on the 2D page it lands on a DOM
 * element, in the XR scene the scene turns it into a ray. rotate_view is an arrow key, scroll a
 * mouse wheel. The agent never sees anything but the screenshot (and, in the controls condition,
 * the list); the harness reads window.__ui only to log what each click hit and to score the run.
 */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium, type Browser, type Page } from "playwright-core";
import type { Ask } from "../core/eval/run.ts";
import type { ProviderId } from "../core/llm/types.ts";
import { agentRequest, STEP_LIMIT, VIEW, type Action, type Iface, type Obs, type StepMemo } from "./agent.ts";
import { CONTROL_BY_ID, diff, isDisabled, type Booking, type FormState } from "./form.ts";
import type { VisibleControl } from "./hooks.ts";

export const CHROME = process.env.CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";

let browser: Browser | null = null;
export async function getBrowser() {
  browser ??= await chromium.launch({
    executablePath: CHROME,
    headless: true,
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--disable-features=Translate"],
  });
  return browser;
}
export async function closeBrowser() {
  await browser?.close();
  browser = null;
}

export interface StepLog {
  step: number;
  shot: string; // file name of the screenshot the agent saw
  action: Action | null;
  error?: string;
  /** where the click went on screen (after resolving a target id) */
  click?: [number, number];
  /** what the click landed on (control id or description) */
  hit?: string | null;
  /** the click landed on a control that was enabled at that moment */
  hitEnabled?: boolean;
  note?: string;
  view?: { yaw: number; pitch: number } | { scrollY: number };
  latencyMs: number;
  tokens: [number, number];
}

export interface Episode {
  caseId: string;
  iface: Iface;
  obs: Obs;
  run: number;
  task: string;
  target: Booking;
  steps: StepLog[];
  finalShot: string;
  submitted: Booking | null;
  wrongFields: string[];
  success: boolean;
  saidDone: boolean;
  model: string;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function shoot(page: Page, file: string) {
  const buf = await page.screenshot({ type: "jpeg", quality: 80 });
  await writeFile(file, buf);
  return `data:image/jpeg;base64,${buf.toString("base64")}`;
}

async function viewOf(page: Page, iface: Iface) {
  return iface === "xr"
    ? await page.evaluate(() => (window as any).__ui.view as { yaw: number; pitch: number })
    : await page.evaluate(() => ({ scrollY: Math.round(scrollY) }));
}

export async function runEpisode(o: {
  baseUrl: string; // e.g. http://localhost:5178/
  caseId: string;
  task: string;
  target: Booking;
  iface: Iface;
  obs: Obs;
  run: number;
  ask: Ask;
  who: { provider?: ProviderId; model?: string };
  outDir: string; // screenshots go to outDir/<episode id>/
}): Promise<Episode> {
  const b = await getBrowser();
  const page = await b.newPage({ viewport: VIEW, deviceScaleFactor: 1 });
  const id = `${o.caseId}-${o.iface}-${o.obs}-r${o.run}`;
  const dir = join(o.outDir, id);
  await mkdir(dir, { recursive: true });
  const steps: StepLog[] = [];
  const memo: StepMemo[] = [];
  let saidDone = false;
  let model = "";
  try {
    await page.goto(new URL(o.iface === "2d" ? "form2d.html" : "formxr.html?agent=1", o.baseUrl).href);
    await page.waitForFunction(() => window.__ui?.ready === true, null, { timeout: 30000 });
    await sleep(300);

    for (let step = 1; step <= STEP_LIMIT; step++) {
      const shotName = `step${String(step).padStart(2, "0")}.jpg`;
      const img = await shoot(page, join(dir, shotName));
      const controls = o.obs === "controls" ? await page.evaluate(() => window.__ui!.controls()) : undefined;
      const view = await viewOf(page, o.iface);
      const r = await o.ask({ ...agentRequest({ iface: o.iface, obs: o.obs, task: o.task, step, history: memo, screenshot: img, controls }), ...o.who });
      if (r.model) model = r.model;
      const log: StepLog = { step, shot: shotName, action: null, view, latencyMs: r.latencyMs, tokens: [r.usage.inputTokens, r.usage.outputTokens] };
      steps.push(log);
      if (r.error || !r.json) {
        log.error = r.error ? `${r.error.code}: ${r.error.message}` : "no JSON";
        memo.push({ action: { action: "done", reason: "(no valid reply)" }, note: "invalid reply, nothing happened" });
        continue;
      }
      const a = r.json as Action;
      if (o.obs === "screenshot") delete a.target;
      log.action = a;
      const note = await execute(page, o.iface, o.obs, a, controls, log);
      if (note) log.note = note;
      memo.push({ action: a, note });
      if (a.action === "done") {
        saidDone = true;
        break;
      }
      await sleep(250);
    }
    const finalShot = "final.jpg";
    await shoot(page, join(dir, finalShot));
    const st = (await page.evaluate(() => window.__ui!.state)) as FormState;
    const wrong = diff(st.submitted, o.target);
    return { caseId: o.caseId, iface: o.iface, obs: o.obs, run: o.run, task: o.task, target: o.target, steps, finalShot, submitted: st.submitted, wrongFields: wrong, success: wrong.length === 0, saidDone, model };
  } finally {
    await page.close();
  }
}

/** Carry out one action. Returns a note for the agent's history only when the action was malformed. */
async function execute(page: Page, iface: Iface, obs: Obs, a: Action, controls: VisibleControl[] | undefined, log: StepLog): Promise<string | undefined> {
  switch (a.action) {
    case "click": {
      let x: number, y: number;
      if (obs === "controls") {
        const c = controls?.find((k) => k.id === a.target);
        if (!c) return "unknown control id, nothing clicked";
        if (!c.point) return `${c.id} is ${c.visibility}, nothing clicked`;
        [x, y] = c.point;
      } else {
        if (typeof a.x !== "number" || typeof a.y !== "number") return "click without x/y, nothing clicked";
        if (a.x < 0 || a.y < 0 || a.x > 1000 || a.y > 1000) return "coordinates outside 0-1000, nothing clicked";
        x = Math.min(VIEW.width - 1, Math.round((a.x / 1000) * VIEW.width));
        y = Math.min(VIEW.height - 1, Math.round((a.y / 1000) * VIEW.height));
      }
      log.click = [x, y];
      if (x < 0 || y < 0 || x >= VIEW.width || y >= VIEW.height) return "point outside the screenshot, nothing clicked";
      const before = (await page.evaluate(() => {
        window.__ui!.lastHit = null;
        return window.__ui!.state;
      })) as FormState;
      await page.mouse.click(x, y);
      log.hit = await page.evaluate(() => window.__ui!.lastHit);
      log.hitEnabled = !!log.hit && CONTROL_BY_ID.has(log.hit) && !isDisabled(before, log.hit);
      return undefined;
    }
    case "type":
      if (!a.text) return "type without text, nothing typed";
      await page.keyboard.type(a.text, { delay: 10 });
      return undefined;
    case "scroll":
      if (iface !== "2d") return "scroll is not available here, nothing happened";
      await page.mouse.move(VIEW.width / 2, VIEW.height / 2);
      await page.mouse.wheel(0, a.direction === "up" ? -VIEW.height / 2 : VIEW.height / 2);
      return undefined;
    case "rotate_view": {
      if (iface !== "xr") return "rotate_view is not available here, nothing happened";
      const key = { left: "ArrowLeft", right: "ArrowRight", up: "ArrowUp", down: "ArrowDown" }[a.direction ?? "right"];
      await page.keyboard.press(key);
      return undefined;
    }
    default:
      return undefined;
  }
}
