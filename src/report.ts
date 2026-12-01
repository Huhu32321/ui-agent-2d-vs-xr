/** Replay report: results table, failure types, and side-by-side 2D / XR episode players. */
interface Step {
  step: number;
  shot: string;
  action: { action: string; reason: string; x?: number; y?: number; target?: string; text?: string; direction?: string } | null;
  error?: string;
  click?: [number, number];
  hit?: string | null;
  hitEnabled?: boolean;
  note?: string;
}
interface Episode {
  caseId: string; iface: "2d" | "xr"; obs: "screenshot" | "controls"; run: number; task: string;
  steps: Step[]; finalShot: string; success: boolean; wrongFields: string[]; saidDone: boolean; model: string;
}
interface IndexRow { id: string; case: string; iface: string; obs: string; run: number; task: string; success: boolean; steps: number; wrong: string[] }
interface Results {
  summary: { condition: string; metric: string; mean: string; min: string; max: string; runs: string; cases: string }[];
  meta: { modelVersions: string[]; runsPerCondition: number; date: string; cases: { preregistered: { commit: string } | null } };
  labels: Record<string, { code: string; note: string }>;
}

const $ = <T extends HTMLElement>(s: string) => document.querySelector(s) as T;
const params = new URLSearchParams(location.search);
if (params.has("demo")) document.body.classList.add("demo");

const CODE_NAME: Record<string, string> = { LOC: "Localisation", OCC: "Missed occlusion", NAV: "Navigation", DEP: "Depth / perspective", OTH: "Other" };
// categorical slots 1-4 of the dataviz reference palette (validated for CVD); "Other" is neutral grey
const CODE_COLOR: Record<string, string> = { LOC: "#257de0", OCC: "#f47230", NAV: "#00b894", DEP: "#f2a600", OTH: "#9aa0a6" };
const COND_LABEL: Record<string, string> = {
  "2d-screenshot": "2D · screenshot", "xr-screenshot": "XR · screenshot", "2d-controls": "2D · + controls list", "xr-controls": "XR · + controls list",
};
const COND_ORDER = ["2d-screenshot", "xr-screenshot", "2d-controls", "xr-controls"];

let index: IndexRow[] = [];
let results: Results | null = null;

function h(tag: string, props: Record<string, string> = {}, ...kids: (Node | string)[]) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k === "class" ? (el.className = v) : el.setAttribute(k, v);
  el.append(...kids);
  return el;
}

// ---------------- results ----------------

function renderResults() {
  const body = $("#resultsBody");
  if (!results) {
    body.textContent = "No results exported yet.";
    return;
  }
  const get = (c: string, m: string) => results!.summary.find((s) => s.condition === c && s.metric === m);
  const pct = (v?: string) => (v ? `${Math.round(Number(v) * 100)}%` : "–");
  const num = (v?: string) => (v ? Number(v).toFixed(1) : "–");
  const conds = COND_ORDER.filter((c) => results!.summary.some((s) => s.condition === c));
  const table = h("table", { class: "res" },
    h("thead", {}, h("tr", {}, ...["Condition", "Success", "Fields right", "Steps", "Misclicks", "Turns / scrolls"].map((t) => h("th", {}, t)))),
    h("tbody", {}, ...conds.map((c) => {
      const s = get(c, "success");
      return h("tr", {},
        h("td", {}, COND_LABEL[c] ?? c),
        h("td", { class: "big" }, pct(s?.mean), h("span", { class: "range" }, s ? ` ${pct(s.min)}–${pct(s.max)}` : "")),
        h("td", {}, pct(get(c, "fields_ok")?.mean)),
        h("td", {}, num(get(c, "steps")?.mean)),
        h("td", {}, pct(get(c, "misclicks")?.mean)),
        h("td", {}, num(get(c, "turns")?.mean)),
      );
    })),
  );
  const r0 = results.summary[0];
  const note = h("p", { class: "muted small" }, `Mean over ${r0.runs} runs × ${r0.cases} tasks (range = worst and best run). Success = the submitted booking matches the task in all 8 fields. Step limit 25.`);

  // failure types per condition
  const labels = results.labels;
  const fails = h("div", { class: "fails" }, h("h3", {}, "Why the failed runs failed"));
  const anyLabels = Object.keys(labels).length > 0;
  if (!anyLabels) fails.append(h("p", { class: "muted small" }, "Failure labels not assigned yet."));
  else {
    for (const c of conds) {
      const [iface, obs] = c.split("-");
      const failed = index.filter((e) => e.iface === iface && e.obs === obs && !e.success);
      const counts: Record<string, number> = {};
      for (const e of failed) {
        const code = labels[e.id]?.code ?? "?";
        counts[code] = (counts[code] ?? 0) + 1;
      }
      const total = index.filter((e) => e.iface === iface && e.obs === obs).length;
      const bar = h("div", { class: "bar" });
      for (const code of Object.keys(CODE_NAME)) {
        if (!counts[code]) continue;
        const seg = h("span", { style: `width:${(counts[code] / total) * 100}%;background:${CODE_COLOR[code]}`, title: `${CODE_NAME[code]}: ${counts[code]}` }, String(counts[code]));
        bar.append(seg);
      }
      fails.append(h("div", { class: "frow" }, h("span", { class: "fl" }, COND_LABEL[c]), bar, h("span", { class: "fn" }, `${failed.length} / ${total} failed`)));
    }
    fails.append(h("div", { class: "legend" }, ...Object.entries(CODE_NAME).map(([k, v]) => h("span", {}, h("i", { style: `background:${CODE_COLOR[k]}` }), v))));
  }
  body.replaceChildren(h("div", { class: "tablewrap" }, table), note, fails);
  $("#modelName").textContent = results.meta.modelVersions.join(", ");
}

// ---------------- players ----------------

interface Player { el: HTMLElement; ep: Episode | null; id: string; i: number; set(i: number): void; load(id: string): Promise<void>; clear(): void }

function describe(s: Step): string {
  const a = s.action;
  if (!a) return `invalid reply (${s.error ?? "no JSON"})`;
  switch (a.action) {
    case "click":
      return a.target ? `click ${a.target}` : `click (${Math.round(a.x ?? 0)}, ${Math.round(a.y ?? 0)}) /1000`;
    case "type":
      return `type "${a.text ?? ""}"`;
    case "done":
      return "done";
    default:
      return `${a.action} ${a.direction ?? ""}`;
  }
}

function makePlayer(el: HTMLElement, iface: "2d" | "xr"): Player {
  const title = h("div", { class: "ptitle" });
  const stage = h("div", { class: "stage" });
  const img = h("img", { alt: `${iface} screenshot` }) as HTMLImageElement;
  const dot = h("div", { class: "dot" });
  stage.append(img, dot);
  const slider = h("input", { type: "range", min: "0", max: "0", value: "0" }) as HTMLInputElement;
  const prev = h("button", { class: "nav" }, "‹");
  const next = h("button", { class: "nav" }, "›");
  const stepLabel = h("span", { class: "slabel" });
  const act = h("div", { class: "act" });
  const reason = h("div", { class: "reason" });
  const code = h("div", { class: "code" });
  el.append(title, stage, h("div", { class: "ctrl" }, prev, slider, next, stepLabel), act, reason, code);

  const empty = h("div", { class: "empty muted" }, "No run for this combination.");
  stage.append(empty);
  const p: Player = {
    el, ep: null, id: "", i: 0,
    clear() {
      p.ep = null;
      title.replaceChildren(h("strong", {}, iface === "2d" ? "2D page" : "XR panels"));
      img.hidden = dot.hidden = true;
      empty.hidden = false;
      act.textContent = reason.textContent = stepLabel.textContent = "";
      code.replaceChildren();
    },
    set(i) {
      if (!p.ep) return;
      const n = p.ep.steps.length;
      p.i = Math.max(0, Math.min(n, i));
      slider.value = String(p.i);
      const base = `runs/${p.id}/`;
      if (p.i === n) {
        img.src = base + p.ep.finalShot;
        dot.hidden = true;
        stepLabel.textContent = "end";
        act.textContent = p.ep.success ? "Booking matches the task" : p.ep.wrongFields.includes("not submitted") ? "Nothing submitted" : `Submitted with wrong: ${p.ep.wrongFields.join(", ")}`;
        act.className = `act ${p.ep.success ? "ok" : "bad"}`;
        reason.textContent = "";
        return;
      }
      const s = p.ep.steps[p.i];
      img.src = base + s.shot;
      dot.hidden = !s.click;
      if (s.click) {
        dot.style.left = `${(s.click[0] / 800) * 100}%`;
        dot.style.top = `${(s.click[1] / 450) * 100}%`;
        dot.className = `dot ${s.hitEnabled ? "hit" : "miss"}`;
      }
      stepLabel.textContent = `step ${s.step} / ${n}`;
      const hit = s.action?.action === "click" ? (s.hit ? ` → ${s.hit}` : " → nothing") : "";
      act.textContent = `${describe(s)}${hit}${s.note ? ` (${s.note})` : ""}`;
      act.className = `act ${s.action?.action === "click" ? (s.hitEnabled ? "ok" : "bad") : ""}`;
      reason.textContent = s.action?.reason ?? "";
    },
    async load(id) {
      p.id = id;
      const ep = (await (await fetch(`runs/${id}/episode.json`)).json()) as Episode;
      p.ep = ep;
      img.hidden = false;
      empty.hidden = true;
      slider.max = String(ep.steps.length);
      const badge = h("span", { class: `badge ${ep.success ? "ok" : "bad"}` }, ep.success ? "success" : "failed");
      title.replaceChildren(h("strong", {}, iface === "2d" ? "2D page" : "XR panels"), " ", badge, h("span", { class: "muted" }, ` ${ep.steps.length} steps`));
      const lab = results?.labels[id];
      code.replaceChildren();
      if (!ep.success && lab) code.append(h("span", { class: "chip", style: `background:${CODE_COLOR[lab.code] ?? "#888"}` }, CODE_NAME[lab.code] ?? lab.code), " ", lab.note);
      p.set(0);
    },
  };
  slider.addEventListener("input", () => p.set(Number(slider.value)));
  prev.addEventListener("click", () => p.set(p.i - 1));
  next.addEventListener("click", () => p.set(p.i + 1));
  return p;
}

const p2d = makePlayer($("#p2d"), "2d");
const pxr = makePlayer($("#pxr"), "xr");
let obs = params.get("obs") === "controls" ? "controls" : "screenshot";
let timer: number | undefined;

async function loadPair() {
  stop();
  const c = ($("#pickCase") as HTMLSelectElement).value;
  const run = Number(($("#pickRun") as HTMLSelectElement).value);
  const find = (iface: string) => index.find((e) => e.case === c && e.iface === iface && e.obs === obs && e.run === run);
  const a = find("2d"), b = find("xr");
  $("#taskText").textContent = a?.task ?? b?.task ?? "";
  await Promise.all([a ? p2d.load(a.id) : p2d.clear(), b ? pxr.load(b.id) : pxr.clear()]);
  const u = new URL(location.href);
  u.searchParams.set("case", c);
  u.searchParams.set("run", String(run));
  u.searchParams.set("obs", obs);
  history.replaceState(null, "", u);
}

function stop() {
  clearInterval(timer);
  timer = undefined;
  $("#playBoth").textContent = "▶ Play both";
}
function play() {
  if (timer) return stop();
  p2d.set(0);
  pxr.set(0);
  $("#playBoth").textContent = "■ Stop";
  timer = window.setInterval(() => {
    const n2 = p2d.ep?.steps.length ?? 0, nx = pxr.ep?.steps.length ?? 0;
    if (p2d.i >= n2 && pxr.i >= nx) return stop();
    if (p2d.i < n2) p2d.set(p2d.i + 1);
    if (pxr.i < nx) pxr.set(pxr.i + 1);
  }, Number(params.get("ms") ?? 1400));
}

async function main() {
  try {
    index = await (await fetch("runs/index.json")).json();
  } catch {
    $("#resultsBody").textContent = "No runs exported yet (python tools/export_report.py eval/out/<stamp>).";
    return;
  }
  try {
    results = await (await fetch("runs/results.json")).json();
  } catch {
    results = null;
  }
  renderResults();

  const cases = [...new Map(index.map((e) => [e.case, e.task])).entries()].sort();
  const pickCase = $("#pickCase") as HTMLSelectElement;
  for (const [id, task] of cases) pickCase.append(h("option", { value: id }, `${id}: ${task.length > 60 ? task.slice(0, 58) + "…" : task}`));
  const pickRun = $("#pickRun") as HTMLSelectElement;
  for (const r of [...new Set(index.map((e) => e.run))].sort()) pickRun.append(h("option", { value: String(r) }, String(r)));
  if (params.get("case")) pickCase.value = params.get("case")!;
  if (params.get("run")) pickRun.value = params.get("run")!;
  for (const b of document.querySelectorAll<HTMLButtonElement>("#pickObs button")) {
    b.classList.toggle("on", b.dataset.obs === obs);
    b.addEventListener("click", () => {
      obs = b.dataset.obs!;
      document.querySelectorAll("#pickObs button").forEach((x) => x.classList.toggle("on", x === b));
      void loadPair();
    });
  }
  pickCase.addEventListener("change", () => void loadPair());
  pickRun.addEventListener("change", () => void loadPair());
  $("#playBoth").addEventListener("click", play);
  await loadPair();
  if (params.has("autoplay")) play();
}
void main();
