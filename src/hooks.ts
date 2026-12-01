/**
 * What each interface exposes to the agent harness (window.__ui). The harness only uses
 * `state` to score the run and `controls()` for the visible-controls condition; the
 * screenshot-only agent never sees either.
 */
import type { ControlKind, FormState } from "./form.ts";

/** Points tested per control (fractions of its box); the centre first, so a fully visible control is clicked in the middle. */
export const SAMPLE_GRID: [number, number][] = [[0.5, 0.5], ...[0.1, 0.3, 0.7, 0.9].flatMap((fx) => [0.3, 0.5, 0.7].map((fy): [number, number] => [fx, fy])), [0.5, 0.3], [0.5, 0.7]];

export type Visibility = "visible" | "partly hidden" | "hidden" | "off-screen";

export interface VisibleControl {
  id: string;
  kind: ControlKind;
  label: string;
  /** e.g. "selected", "count 2", "sold out" */
  state: string;
  visibility: Visibility;
  /** what covers it, when hidden or partly hidden */
  by?: string;
  /** a screen point where a click reaches this control (only when visible or partly hidden) */
  point?: [number, number];
  /** where it is when off-screen: 2D "above"/"below", XR "left"/"right"/"up"/"down" (the turn that brings it closer) */
  where?: string;
  /** panel / section title */
  section: string;
}

export interface UiHook {
  kind: "2d" | "xr";
  ready: boolean;
  state: FormState;
  controls(): VisibleControl[];
  /** what the last click landed on: a control id, or a short description ("panel background", "empty space") */
  lastHit: string | null;
  reset(): void;
}

declare global {
  interface Window {
    __ui?: UiHook;
  }
}
