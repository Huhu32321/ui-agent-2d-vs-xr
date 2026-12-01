/** The 2D interface: an ordinary web form. */
import {
  CONTROLS, MONTH, TICKETS, TIMES, TOURS, controlState, initialState, isDisabled, press,
} from "./form.ts";
import { SAMPLE_GRID, type UiHook, type VisibleControl } from "./hooks.ts";

export const SECTION_TITLE: Record<string, string> = {
  notice: "Notice", date: "1. Date", time: "2. Time", tickets: "3. Tickets", extras: "4. Extras", submit: "Book",
};

let state = initialState();
const app = document.getElementById("app")!;

function h(tag: string, props: Record<string, string> = {}, ...kids: (Node | string)[]) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k === "class" ? (el.className = v) : el.setAttribute(k, v);
  el.append(...kids);
  return el;
}
const btn = (id: string, text: string, cls = "") => h("button", { "data-id": id, class: cls, type: "button" }, text);

function build() {
  const days = h("div", { class: "cal" }, ...["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => h("div", { class: "wd" }, d)));
  for (let i = 0; i < MONTH.firstWeekday; i++) days.append(h("div"));
  for (let d = 1; d <= MONTH.days; d++) days.append(btn(`day-${d}`, String(d), "day"));

  const tickets = h("div", { class: "tickets" });
  for (const t of TICKETS)
    tickets.append(h("div", { class: "trow" }, h("span", { class: "tl" }, t.label), btn(`${t.id}-minus`, "−", "step"), h("span", { class: "count", "data-count": t.id }, "0"), btn(`${t.id}-plus`, "+", "step")));

  const name = h("input", { "data-id": "name", type: "text", autocomplete: "off", spellcheck: "false", placeholder: "Surname" }) as HTMLInputElement;
  name.addEventListener("input", () => {
    state.name = name.value.slice(0, 30);
    state.message = null;
    update();
  });
  name.addEventListener("focus", () => (state.focused = "name"));

  app.replaceChildren(
    h("header", {}, h("h1", {}, "Harbourside Museum"), h("p", {}, "Book a timed visit. Closed on Mondays.")),
    h("div", { class: "notice", "data-section": "notice" }, h("span", {}, "Notice: the east gallery is closed for maintenance until 20 January."), btn("notice-close", "×", "close")),
    h("section", {}, h("h2", {}, SECTION_TITLE.date), h("div", { class: "month" }, MONTH.name), days),
    h("section", {}, h("h2", {}, SECTION_TITLE.time), h("div", { class: "times" }, ...TIMES.map((t) => btn(`time-${t.replace(":", "")}`, t, "chip")))),
    h("section", {}, h("h2", {}, SECTION_TITLE.tickets), tickets),
    h("section", {},
      h("h2", {}, SECTION_TITLE.extras),
      h("div", { class: "label" }, "Guided tour"),
      h("div", { class: "tours" }, ...TOURS.map((t) => btn(`tour-${t.id}`, t.label, "chip"))),
      h("label", { class: "check" }, h("button", { "data-id": "wheelchair", type: "button", class: "box", "aria-label": "Wheelchair access needed" }), h("span", {}, "Wheelchair access needed")),
      h("div", { class: "label" }, "Name for the booking"),
      name,
    ),
    h("section", { class: "submit" }, btn("submit", "Book visit", "primary"), h("div", { class: "msg" })),
  );
  app.addEventListener("click", (e) => {
    const el = (e.target as HTMLElement).closest("button[data-id]") as HTMLElement | null;
    if (!el) return;
    press(state, el.dataset.id!);
    update();
  });
}

function update() {
  for (const el of app.querySelectorAll<HTMLElement>("button[data-id]")) {
    const id = el.dataset.id!;
    const st = controlState(state, id);
    el.classList.toggle("sel", st === "selected" || st === "checked");
    (el as HTMLButtonElement).disabled = isDisabled(state, id);
    if (id.startsWith("time-")) el.textContent = st === "sold out" ? `${el.textContent!.slice(0, 5)} sold out` : el.textContent!.slice(0, 5);
    if (id === "wheelchair") el.textContent = state.wheelchair ? "✓" : "";
  }
  for (const t of TICKETS) app.querySelector(`[data-count="${t.id}"]`)!.textContent = String(state[t.id]);
  (app.querySelector(".notice") as HTMLElement).hidden = !state.noticeOpen;
  const name = app.querySelector<HTMLInputElement>("input[data-id=name]")!;
  if (name.value !== state.name) name.value = state.name;
  const msg = app.querySelector<HTMLElement>(".msg")!;
  msg.textContent = state.message?.text ?? "";
  msg.className = `msg ${state.message?.kind ?? ""}`;
}

function sectionOf(el: Element): string {
  const s = el.closest("section, .notice");
  return s?.querySelector("h2")?.textContent ?? "Notice";
}

/** The visible-controls list, from the DOM (for the visible-controls condition and the report). */
function controls(): VisibleControl[] {
  const W = innerWidth, H = innerHeight;
  const out: VisibleControl[] = [];
  for (const def of CONTROLS) {
    const el = app.querySelector<HTMLElement>(`[data-id="${def.id}"]`);
    if (!el || el.closest("[hidden]")) continue;
    const r = el.getBoundingClientRect();
    const base = { id: def.id, kind: def.kind, label: def.label, state: controlState(state, def.id), section: sectionOf(el) };
    if (r.bottom <= 0 || r.top >= H || r.right <= 0 || r.left >= W) {
      out.push({ ...base, visibility: "off-screen", where: r.top >= H ? "below" : "above" });
      continue;
    }
    const pts: [number, number][] = SAMPLE_GRID.map(([fx, fy]) => [r.left + fx * r.width, r.top + fy * r.height]);
    const hits = pts.map(([x, y]) => (x >= 0 && y >= 0 && x < W && y < H ? document.elementFromPoint(x, y) : null));
    const ok = pts.filter((_, i) => hits[i] && (hits[i] === el || el.contains(hits[i]!)));
    const visibility = ok.length === pts.length ? "visible" : ok.length ? "partly hidden" : "hidden";
    out.push({ ...base, visibility, point: ok[0] ? [Math.round(ok[0][0]), Math.round(ok[0][1])] : undefined, by: visibility === "visible" ? undefined : "edge of the window" });
  }
  return out;
}

build();
update();
document.addEventListener(
  "pointerdown",
  (e) => {
    const t = e.target as HTMLElement;
    const c = t.closest<HTMLElement>("[data-id]");
    hook.lastHit = c ? c.dataset.id! : t.closest("section, .notice, header") ? "section background" : "empty space";
  },
  true,
);
const hook: UiHook = {
  kind: "2d",
  ready: true,
  lastHit: null,
  get state() {
    return state;
  },
  controls,
  reset() {
    state = initialState();
    hook.lastHit = null;
    scrollTo(0, 0);
    update();
  },
};
window.__ui = hook;
