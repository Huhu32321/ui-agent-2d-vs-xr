# Evaluation rubric

Fixed before the first run of `npm run eval` (this file, `cases.jsonl`, `conditions.json` and `failure_codes.md` are committed first).

## Question

The same vision-language agent books the same museum visit through two interfaces that have identical controls and rules: an ordinary 2D web page and an XR-style scene where the controls sit on floating panels around the viewer. Where does the agent fail in each, and does a list of the interface's controls (exported from the DOM for 2D, from the scene graph for XR) change that?

## Setup

- Model: `qwen3.7-plus-2026-05-26` (DashScope, thinking off), temperature 0, fixed for every condition.
- 10 booking tasks (`cases.jsonl`), 4 conditions (`conditions.json`), 3 runs each: 120 runs.
  - `2d-screenshot`, `xr-screenshot`: the agent gets the screenshot (1280×720) and clicks with 0–1000 relative coordinates.
  - `2d-controls`, `xr-controls`: the agent also gets the controls list (id, kind, label, section, state, visible / partly hidden by X / off-screen and which way) and clicks by id; the harness clicks the control's visible point.
- Both interfaces are driven by the same Playwright executor: a click is `page.mouse.click(x, y)` (on the 2D page it reaches a DOM element; in the XR scene the scene casts a ray), `scroll` (2D only) is a mouse wheel of half a window, `rotate_view` (XR only) is an arrow key (30° left/right, 20° up/down).
- Step limit 25 per run (the plan said 15; the shortest XR paths need up to 14 steps because of turns, measured on pilot tasks that are not in `cases.jsonl`). A run ends at `done` or at the limit.
- The prompt, coordinate convention (0–1000) and step limit were settled on five pilot tasks (`tools/pilot.ts`), which are not evaluation cases.

## Metrics (per run)

| Metric | Definition |
|---|---|
| `success` | 1 if the last submitted booking equals the task's target in all 8 fields (name case-insensitive), else 0. Saying `done` is not required. |
| `fields_ok` | share of the 8 fields that are right in the last submitted booking; 0 if nothing was submitted. |
| `steps` | actions taken (including invalid replies). |
| `misclicks` | share of clicks that landed on no enabled control (background, empty space, disabled control). Controls condition: clicks on an id that is off-screen or fully hidden count as misclicks. |
| `turns` | number of `rotate_view` / `scroll` actions. |

Reported per condition: mean over runs (each run = mean over the 10 tasks) with the min–max over the 3 runs.

## Failure types

Every failed run gets one primary code from `failure_codes.md`, assigned after the runs by reading the replay. Reported as counts per condition.

## What would change the conclusion

- If `2d-screenshot` success is below 40 %, the comparison is not informative (agent cannot ground clicks at all); report it as such.
- Differences of one or two tasks (≤ 0.2) between conditions are within what three runs of ten tasks can show; they are reported but not interpreted as effects.
