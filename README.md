# Same Task, Two Interfaces: a GUI agent on a 2D page and on XR panels

The same vision-language agent books the same museum visit through two interfaces with identical controls and rules: an ordinary web page, and floating panels placed around the viewer in a 3D scene. On the web page it completes every task. On the panels it completes about a quarter of them, mostly because it never finds a panel that starts outside its view. Giving it a list of controls exported from the scene graph brings it back to 100%.

**[Replay every run online](https://huhu32321.github.io/ui-agent-2d-vs-xr/)**: both interfaces side by side, step by step, with the screenshot the agent saw, where it clicked, what the click hit and the agent's stated reason. The [2D page](https://huhu32321.github.io/ui-agent-2d-vs-xr/form2d.html) and the [XR scene](https://huhu32321.github.io/ui-agent-2d-vs-xr/formxr.html) can also be tried directly (drag or arrow keys to look around).

![Replay of task e04: the 2D page succeeds, the XR agent never finds the Extras panel](docs/demo.gif)

## Why

GUI agents are trained and tested almost entirely on 2D screens, where every control lives in a DOM or accessibility tree and the whole page is one scroll away. In XR the interface has depth, panels can sit behind you or cover each other, what is visible depends on where you look, and there is no DOM. This project asks a narrow version of the question: **when one agent does one task on both kinds of interface, how do its failures differ, and does a structured representation of the 3D interface (a scene-graph equivalent of an accessibility tree) close the gap?** It follows the screenshot-plus-structure line of work on web agents (Set-of-Mark prompting, Yang et al., 2023; SeeAct, Zheng et al., 2024) and asks how it carries over to spatial interfaces.

## The two interfaces

| | 2D page | XR panels |
|---|---|---|
| Controls | 31 days, 5 times (16:00 sold out), 3 ticket counters, 4 tour options, wheelchair checkbox, name field, notice with ×, Book visit | the same 50 controls, same ids, labels and rules ([`src/form.ts`](src/form.ts)) |
| Layout | one column, taller than the window | Date panel in front; Time + Tickets 60° to the right; Extras (tour, wheelchair, name) 60° to the left; Book visit low in front |
| Getting to things | `scroll` (half a window) | `rotate_view` (30° left/right, 20° up/down) |
| Occlusion | the notice is a banner in the page flow | the notice is a card floating 0.75 m in front of the Extras panel, covering the wheelchair checkbox and most of the name field |
| Representation | DOM | none: panels are textures on planes in a three.js scene |

Both are web pages driven by one Playwright executor: a click is always `page.mouse.click(x, y)`; on the 2D page it reaches a DOM element, in the scene it becomes a ray that hits the nearest panel. The XR scene is rendered on a desktop browser at 1280×720 (not in a headset), which keeps the comparison to the interface itself.

## Result

![Tasks completed by interface and observation](docs/success.png)

10 booking tasks × 3 runs per condition, `qwen3.7-plus-2026-05-26` (DashScope, thinking off), temperature 0, at most 25 actions per run. Success means the submitted booking matches the task in all 8 fields.

| Condition | Success | Fields right | Actions | Clicks that hit nothing | Turns / scrolls |
|---|---|---|---|---|---|
| 2D page, screenshot only | **100%** (30 / 30) | 100% | 11.1 | 1% | 2.0 |
| XR panels, screenshot only | **27%** (8 / 30; runs 20–30%) | 35% | 22.8 | 9% | 12.9 |
| 2D page, + controls list | 100% (30 / 30) | 100% | 11.1 | 0% | 2.0 |
| XR panels, + controls list | **100%** (30 / 30) | 100% | 14.2 | 0% | 3.0 |

**Why the XR runs failed** (one primary code per failed run, assigned by reading each run, definitions in [`eval/failure_codes.md`](eval/failure_codes.md), labels in [`eval/labels.json`](eval/labels.json)):

| Failure type | XR, screenshot only (22 failed runs) |
|---|---|
| Navigation: never turned to the panel it needed, or turned back and forth | **19** |
| Localisation: clicked beside a visible control | 2 |
| Missed occlusion | 0 |
| Depth / perspective misread | 0 |
| Other (said the tour was set without selecting it) | 1 |

What the runs show:

- **The agent does not search space systematically.** In every XR run (30 / 30) it pressed *Book visit* before touching anything on the Extras panel and used the error message ("Please choose a name for the booking") to learn what was missing. It then assumed the name field must be next to that message and turned up and down around the Book panel, or alternated left and right around the front, often repeating the same four-turn cycle until the limit ("I have been rotating in all directions but haven't found the name field yet"). Only 12 of 30 runs ever turned 30° or more to the left; 8 of those succeeded, and no run that stayed on the right half succeeded.
- **Occlusion was not the problem.** When the agent reached the Extras panel it recognised that the notice card covered the name field and closed it first (11 runs without the list, 22 with it). No run failed because of the covered controls.
- **The two localisation failures are a view-edge effect.** Both happened in the same view, where the wheelchair checkbox was cut off at the left edge of the screen; the click landed a few pixels beside it, and the agent booked without noticing. On the 2D page 1% of clicks missed and none mattered.
- **The controls list fixes navigation, not just clicking.** The list says which controls are off-screen and which way to turn (`name | text | … | off-screen (left)`). With it the agent turned about 3 times per run instead of 13 and never got lost. It still saw the notice in the list as covering the name field and closed it in 22 of 30 runs.
- **The 2D task is easy for this model** (100% in both 2D conditions), so the 2D column is a ceiling, not a measured difficulty.

Not interpretable from this data: whether the list helps because it names the controls or because it tells the agent where off-screen controls are (both are in it). That needs a list without the off-screen entries.

**How the run went.** The rubric, 10 tasks, 4 conditions and failure codes were committed before the first evaluation run ([`eval/RUBRIC.md`](eval/RUBRIC.md)). Deviations from the original plan, all decided on five pilot tasks that are not evaluation cases ([`tools/pilot.ts`](tools/pilot.ts)):
- The step limit is 25, not 15: the shortest XR paths need up to 14 actions because of turns.
- Clicks use 0–1000 relative coordinates: asked for pixels, the model mostly answered in 0–1000 anyway (the Qwen-VL convention), and 2D success went from 0 / 5 to 4 / 5 once the prompt asked for it.
- One checkbox style was fixed after the pilot (its checked state was white on white).

The evaluation itself ran in three parts: it was stopped after 49 runs when the machine went offline, resumed from the finished runs, and 21 runs of the XR + controls condition were run again because the provider refused every request during them (account briefly in arrears: `HTTP 400 Arrearage`). Finished runs are reused as they are, never re-sampled ([`eval/task.ts`](eval/task.ts)).

Limits: one model; ten tasks on one form written by the author; one XR layout; desktop rendering, not a headset; the agent remembers only its previous actions and reasons as text; failure types were labelled by the author (with log-based suggestions from [`tools/suggest-codes.ts`](tools/suggest-codes.ts)); no human participants. The visual saliency comparison in the original plan was not done.

## Run it

```bash
npm install
cp .env.example .env              # DASHSCOPE_API_KEY (or any provider in core/llm with a vision model)
npm run dev                       # http://localhost:5177: report, form2d.html, formxr.html
npx tsx tools/pilot.ts --iface xr --obs screenshot   # 5 pilot tasks, prints every step
npx tsx tools/estimate.ts         # tokens, cost and time for the full evaluation, from the pilot
npm run eval                      # 120 runs (≈ 2 h), builds the app and serves it on :5178
python tools/export_report.py eval/out/<stamp>        # copy runs into public/runs for the replay page
```

Playwright uses the installed Chrome (`CHROME=` in `.env` to change the path); WebGL runs in software in headless mode.

## How it works

```
task text ─┐
           ├─► agent prompt (src/agent.ts) ─► qwen3.7-plus ─► one action as JSON
screenshot ┤        {click x,y | click target | type | scroll | rotate_view | done, reason}
(controls) ┘                                                        │
     ▲                                                              ▼
     │                      Playwright executor (src/harness.ts): mouse click, keyboard, wheel
     │                                                              │
     └── 2D page (src/ui2d.ts, DOM)  or  XR scene (src/uixr.ts, three.js ray picking) ◄┘
         both render src/form.ts; window.__ui exposes state (for scoring) and controls() (for the list)
```

| Path | What |
|---|---|
| `src/form.ts` | the booking task: controls, rules, validation, scoring diff |
| `src/ui2d.ts`, `src/uixr.ts` | the two interfaces; each exports its controls list (DOM hit-testing / scene-graph projection and ray tests) |
| `src/agent.ts` | prompt, action schema, controls-list text |
| `src/harness.ts` | Playwright executor and episode log |
| `src/report.ts` | the replay page |
| `eval/` | rubric, cases, conditions, failure codes, labels, task, plot |
| `tools/` | pilot, cost estimate, failure-code suggestions, report export, screenshots |

## Limits and next questions

- **Which part of the representation matters?** Remove the off-screen entries from the list, or give only a coarse map of where panels are, and see how much of the gain remains. If a one-line "panels: Extras to your left" is enough, an agent needs spatial memory more than a full tree.
- **Spatial memory for agents.** The agent forgets where it has looked. Would a running map of seen panels (written by the agent or by the system) fix navigation without exporting the scene graph, which real XR apps rarely expose?
- **Where should XR interfaces put things for agents and people?** The same layout that confuses the agent (a needed panel behind the user's starting view) would also be a usability problem for people. Do agent failures predict human ones, and could an agent be a cheap first test of a spatial layout?
- **Real XR.** Head-tracked views, depth from stereo, hands, and panels that follow the user change both what the agent sees and what it can do.

## Credits

- Yang, J., Zhang, H., Li, F., Zou, X., Li, C., & Gao, J. (2023). *Set-of-Mark Prompting Unleashes Extraordinary Visual Grounding in GPT-4V.* arXiv:2310.11441.
- Zheng, B., Gou, B., Kil, J., Sun, H., & Su, Y. (2024). *GPT-4V(ision) is a Generalist Web Agent, if Grounded.* ICML 2024.
- [three.js](https://threejs.org) (MIT), [Playwright](https://playwright.dev) (Apache-2.0).
