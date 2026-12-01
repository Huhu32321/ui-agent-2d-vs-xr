/**
 * The agent's prompt and action format. The same prompt is used for both interfaces; only the
 * description of the screen and the navigation action differ (2D: scroll, XR: rotate_view).
 *
 * Two observation conditions:
 *   screenshot   the screenshot only; clicks are screen coordinates
 *   +controls    the screenshot plus a visible-controls list exported from the DOM (2D) or the
 *                scene graph (XR); clicks name a control id, the harness clicks its visible point
 */
import { z } from "zod";
import type { ChatOptions } from "../core/llm/chat.ts";
import type { VisibleControl } from "./hooks.ts";

export const VIEW = { width: 1280, height: 720 };
export const STEP_LIMIT = 25; // the plan said 15; the shortest XR paths need up to 14 steps (turns), see README

export type Iface = "2d" | "xr";
export type Obs = "screenshot" | "controls";

const common = {
  reason: z.string().describe("one or two sentences: what you see and why this action"),
  text: z.string().optional().describe("type: the text to type"),
  direction: z.enum(["up", "down", "left", "right"]).optional().describe("scroll / rotate_view direction"),
};
const ACTIONS = z.enum(["click", "type", "scroll", "rotate_view", "done"]);
/** Screenshot condition: clicks are 0-1000 relative coordinates (the convention Qwen-VL models are trained on). */
export const PointAction = z.object({
  reason: common.reason,
  action: ACTIONS,
  x: z.number().optional().describe("click: 0-1000 from the left edge"),
  y: z.number().optional().describe("click: 0-1000 from the top edge"),
  text: common.text,
  direction: common.direction,
});
/** Controls condition: clicks name a control id. */
export const TargetAction = z.object({
  reason: common.reason,
  action: ACTIONS,
  target: z.string().optional().describe("click: control id from the list"),
  text: common.text,
  direction: common.direction,
});
export const Action = PointAction.extend({ target: z.string().optional() });
export type Action = z.infer<typeof Action>;

export interface StepMemo {
  action: Action;
  /** short outcome the harness can see without inspecting the app, e.g. "typed 6 characters" */
  note?: string;
}

const SCREEN: Record<Iface, string> = {
  "2d": "a booking web page shown in a browser window. The page is taller than the window; parts of it may be below or above what you can see.",
  xr: "a virtual-reality booking interface rendered in 3D: several floating panels placed around you at different distances. You see one view at a time; panels can be to your left, right, above or below, and a nearer object can cover part of a panel behind it.",
};

const NAV: Record<Iface, string> = {
  "2d": `- scroll: {"action":"scroll","direction":"down"|"up"} scrolls the page by about half a window.`,
  xr: `- rotate_view: {"action":"rotate_view","direction":"left"|"right"|"up"|"down"} turns your head by 30 degrees (left/right) or 20 degrees (up/down).`,
};

export function systemPrompt(iface: Iface, obs: Obs): string {
  const click =
    obs === "screenshot"
      ? `- click: {"action":"click","x":<0-1000>,"y":<0-1000>} clicks that point of the screenshot, in relative coordinates: (0,0) is the top-left corner and (1000,1000) the bottom-right corner.`
      : `- click: {"action":"click","target":"<control id>"} clicks a control from the controls list. Only controls marked visible or partly hidden can be clicked.`;
  return [
    `You operate ${SCREEN[iface]}`,
    "Complete the user's booking task. Each turn you get the current screenshot" + (obs === "controls" ? " and a list of the interface's controls" : "") + ", the task, and your previous actions. Reply with exactly one action as JSON.",
    "",
    "Actions:",
    click,
    `- type: {"action":"type","text":"..."} types into the text field that has focus (click the field first).`,
    NAV[iface],
    `- done: {"action":"done"} when the booking has been submitted with every detail the task asks for.`,
    "",
    "Always include a short \"reason\". Fields the task does not mention keep their default values. After pressing \"Book visit\", check the message next to it: if it reports a problem, fix it and book again.",
  ].join("\n");
}

export function controlsText(list: VisibleControl[]): string {
  const lines = list.map((c) => {
    const vis = c.visibility === "off-screen" ? `off-screen (${c.where})` : c.visibility === "visible" ? "visible" : `${c.visibility}${c.by ? ` by ${c.by}` : ""}`;
    return `${c.id} | ${c.kind} | ${c.label} | ${c.section}${c.state ? ` | ${c.state}` : ""} | ${vis}`;
  });
  return "Controls (id | kind | label | section | state | visibility):\n" + lines.join("\n");
}

export function describeAction(a: Action): string {
  switch (a.action) {
    case "click":
      return a.target ? `click ${a.target}` : `click (${Math.round(a.x ?? -1)}, ${Math.round(a.y ?? -1)}) of 1000`;
    case "type":
      return `type "${a.text ?? ""}"`;
    case "scroll":
    case "rotate_view":
      return `${a.action} ${a.direction ?? "?"}`;
    default:
      return "done";
  }
}

export function agentRequest(o: {
  iface: Iface;
  obs: Obs;
  task: string;
  step: number;
  history: StepMemo[];
  screenshot: string; // data URL
  controls?: VisibleControl[];
}): ChatOptions<typeof PointAction | typeof TargetAction> {
  const hist = o.history.length
    ? o.history.map((h, i) => `${i + 1}. ${describeAction(h.action)}${h.note ? ` (${h.note})` : ""} — ${h.action.reason}`).join("\n")
    : "(none yet)";
  const parts = [
    `Task: ${o.task}`,
    "",
    `Step ${o.step} of at most ${STEP_LIMIT}. Your previous actions:`,
    hist,
  ];
  if (o.obs === "controls" && o.controls) parts.push("", controlsText(o.controls));
  parts.push("", "The current screenshot is attached. Reply with the next action as JSON.");
  return {
    system: systemPrompt(o.iface, o.obs),
    messages: [{ role: "user", content: parts.join("\n") }],
    images: [o.screenshot],
    jsonSchema: o.obs === "controls" ? TargetAction : PointAction,
    maxTokens: 400,
  };
}
