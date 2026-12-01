# Failure codes

Written before the first evaluation run. Every failed run (`success = 0`) gets exactly one **primary** code: the first problem in the run without which the run would plausibly have succeeded. A short free-text note says what happened. Labels are assigned by reading the run's steps (screenshot, action, reason, what the click hit) in the replay report. `tools/suggest-codes.ts` proposes a code from the logs as a starting point; the final label is a human decision, and disagreements with the suggestion are kept in `eval/labels.json`.

| Code | Name | Use when |
|---|---|---|
| `LOC` | Localisation error | The agent names the right control and it is visible and uncovered, but the click lands on something else (another control, the panel background, empty space), and the run never recovers. |
| `OCC` | Missed occlusion | The control the agent needs is covered (partly or fully) by a nearer object, and the agent keeps acting as if it were reachable (clicks the covered part, or says it cannot find it) instead of uncovering it. |
| `NAV` | Navigation (forgot to turn / scroll) | A control the agent needs is outside the current view and the agent does not turn or scroll to it, turns the wrong way, or loses track of where it is (oscillating turns), until the step limit. |
| `DEP` | Depth / perspective misread | The agent misreads something because of how it is drawn in 3D: an oblique or distant panel's label or state, which of two overlapping objects is in front, or which panel a control belongs to. |
| `OTH` | Other | Anything else, e.g. misreading the task (books 16:00 although it is sold out), believing a value is set when it is not on a plain 2D view, declaring `done` before submitting, invalid replies. The note says which. |

Codes are about the agent's behaviour, so the same codes apply to both interfaces. On the 2D page `OCC` and `DEP` are possible but not expected (nothing overlaps; the page is flat).

Rules
- A run that submits a booking with a wrong field but would have been right if one click had landed correctly is `LOC`.
- When two problems occur, the earlier one that the agent never recovered from is primary.
- A run that hits the step limit while making progress (no single dominant problem) is `OTH` with the note "ran out of steps".
