/**
 * The booking task, shared by both interfaces. The 2D page and the XR scene render the same controls
 * with the same ids, labels and rules from this file, so any difference in agent behaviour comes from
 * how the controls are presented, not from what they do.
 */
export const MONTH = { year: 2027, month: 1, name: "January 2027", firstWeekday: 4 /* Fri, Mon=0 */, days: 31 };
export const CLOSED_WEEKDAY = 0; // Mondays
export const TIMES = ["10:00", "11:30", "13:00", "14:30", "16:00"] as const;
export const SOLD_OUT = new Set(["16:00"]);
export const TICKETS = [
  { id: "adult", label: "Adult" },
  { id: "student", label: "Student" },
  { id: "child", label: "Child (under 12)" },
] as const;
export const TOURS = [
  { id: "none", label: "No tour" },
  { id: "en", label: "English" },
  { id: "es", label: "Spanish" },
  { id: "fr", label: "French" },
] as const;
export const MAX_TICKETS = 6;

export type TicketId = (typeof TICKETS)[number]["id"];
export type TourId = (typeof TOURS)[number]["id"];

export interface Booking {
  date: string | null; // "2027-01-15"
  time: string | null;
  adult: number;
  student: number;
  child: number;
  tour: TourId;
  wheelchair: boolean;
  name: string;
}

export interface FormState extends Booking {
  noticeOpen: boolean;
  focused: "name" | null;
  submitted: Booking | null;
  message: { kind: "ok" | "error"; text: string } | null;
}

export const initialState = (): FormState => ({
  date: null, time: null, adult: 0, student: 0, child: 0, tour: "none", wheelchair: false, name: "",
  noticeOpen: true, focused: null, submitted: null, message: null,
});

export const weekday = (day: number) => (MONTH.firstWeekday + day - 1) % 7; // Mon=0
export const dateId = (day: number) => `${MONTH.year}-01-${String(day).padStart(2, "0")}`;
export const isClosed = (day: number) => weekday(day) === CLOSED_WEEKDAY;
export const prettyDate = (d: string) => {
  const day = Number(d.slice(8));
  return `${["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][weekday(day)]} ${day} January 2027`;
};

/** Every control both interfaces show. `group` decides where it sits (section in 2D, panel in XR). */
export type ControlKind = "day" | "time" | "minus" | "plus" | "tour" | "checkbox" | "text" | "button" | "close";
export interface ControlDef { id: string; kind: ControlKind; label: string; group: "date" | "time" | "tickets" | "extras" | "submit" | "notice" }

export const CONTROLS: ControlDef[] = [
  { id: "notice-close", kind: "close", label: "Close notice", group: "notice" },
  ...Array.from({ length: MONTH.days }, (_, i) => ({ id: `day-${i + 1}`, kind: "day" as const, label: `${i + 1}`, group: "date" as const })),
  ...TIMES.map((t) => ({ id: `time-${t.replace(":", "")}`, kind: "time" as const, label: t, group: "time" as const })),
  ...TICKETS.flatMap((t) => [
    { id: `${t.id}-minus`, kind: "minus" as const, label: `${t.label} −`, group: "tickets" as const },
    { id: `${t.id}-plus`, kind: "plus" as const, label: `${t.label} +`, group: "tickets" as const },
  ]),
  ...TOURS.map((t) => ({ id: `tour-${t.id}`, kind: "tour" as const, label: t.label, group: "extras" as const })),
  { id: "wheelchair", kind: "checkbox", label: "Wheelchair access needed", group: "extras" },
  { id: "name", kind: "text", label: "Name for the booking", group: "extras" },
  { id: "submit", kind: "button", label: "Book visit", group: "submit" },
];
export const CONTROL_BY_ID = new Map(CONTROLS.map((c) => [c.id, c]));

export function isDisabled(s: FormState, id: string): boolean {
  if (id.startsWith("day-")) return isClosed(Number(id.slice(4)));
  if (id.startsWith("time-")) return SOLD_OUT.has(`${id.slice(5, 7)}:${id.slice(7)}`);
  const m = /^(adult|student|child)-(minus|plus)$/.exec(id);
  if (m) return m[2] === "minus" ? s[m[1] as TicketId] === 0 : s[m[1] as TicketId] >= MAX_TICKETS;
  return false;
}

/** Short state text for a control (used by the visible-controls list). */
export function controlState(s: FormState, id: string): string {
  if (id.startsWith("day-")) return isClosed(Number(id.slice(4))) ? "closed" : s.date === dateId(Number(id.slice(4))) ? "selected" : "";
  if (id.startsWith("time-")) {
    const t = `${id.slice(5, 7)}:${id.slice(7)}`;
    return SOLD_OUT.has(t) ? "sold out" : s.time === t ? "selected" : "";
  }
  const m = /^(adult|student|child)-/.exec(id);
  if (m) return `count ${s[m[1] as TicketId]}`;
  if (id.startsWith("tour-")) return s.tour === id.slice(5) ? "selected" : "";
  if (id === "wheelchair") return s.wheelchair ? "checked" : "unchecked";
  if (id === "name") return `value "${s.name}"${s.focused === "name" ? ", focused" : ""}`;
  return "";
}

/** Apply a click on a control. Returns false when nothing changed (disabled, unknown). */
export function press(s: FormState, id: string): boolean {
  if (isDisabled(s, id)) return false;
  s.message = null;
  if (id !== "name") s.focused = null;
  if (id === "notice-close") s.noticeOpen = false;
  else if (id.startsWith("day-")) s.date = dateId(Number(id.slice(4)));
  else if (id.startsWith("time-")) s.time = `${id.slice(5, 7)}:${id.slice(7)}`;
  else if (/-(minus|plus)$/.test(id)) {
    const [t, op] = id.split("-") as [TicketId, string];
    s[t] += op === "plus" ? 1 : -1;
  } else if (id.startsWith("tour-")) s.tour = id.slice(5) as TourId;
  else if (id === "wheelchair") s.wheelchair = !s.wheelchair;
  else if (id === "name") s.focused = "name";
  else if (id === "submit") submit(s);
  else return false;
  return true;
}

export function typeText(s: FormState, key: string) {
  if (s.focused !== "name") return;
  if (key === "Backspace") s.name = s.name.slice(0, -1);
  else if (key.length === 1 && s.name.length < 30) s.name += key;
}

function submit(s: FormState) {
  const missing = !s.date ? "a date" : !s.time ? "a time" : s.adult + s.student + s.child === 0 ? "at least one ticket" : !s.name.trim() ? "a name for the booking" : null;
  if (missing) {
    s.message = { kind: "error", text: `Please choose ${missing}.` };
    return;
  }
  const { date, time, adult, student, child, tour, wheelchair, name } = s;
  s.submitted = { date, time, adult, student, child, tour, wheelchair, name: name.trim() };
  s.message = { kind: "ok", text: `Booked: ${prettyDate(date!)} at ${time}. You can still change it and book again.` };
}

/** Fields of a submitted booking that differ from the target. Empty list = task done. */
export function diff(got: Booking | null, want: Booking): string[] {
  if (!got) return ["not submitted"];
  return (Object.keys(want) as (keyof Booking)[]).filter((k) =>
    k === "name" ? got.name.toLowerCase() !== want.name.toLowerCase() : got[k] !== want[k],
  );
}

