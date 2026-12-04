import { fmtDate, TZ } from "./time";

export type SlotKind = "scheduled" | "walk_in";
export type Day = 1 | 2;

export type Slot = {
  id: string;
  instructor_id: string;
  day: Day;
  /** "HH:MM:SS" as stored by Postgres `time`. */
  start_time: string;
  end_time: string;
  kind: SlotKind;
};

export type EventDays = { day1_date: string | null; day2_date: string | null };

export const KIND_LABEL: Record<SlotKind, string> = { scheduled: "Terjadwal", walk_in: "Walk-in" };

export const hhmm = (t: string) => t.slice(0, 5);
export const timeRange = (s: { start_time: string; end_time: string }) => `${hhmm(s.start_time)}–${hhmm(s.end_time)}`;
const toMinutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

export function isKind(v: unknown): v is SlotKind {
  return v === "scheduled" || v === "walk_in";
}
export const isDay = (v: unknown): v is Day => v === 1 || v === 2;

/** Today's date (YYYY-MM-DD) and minutes since midnight, in Jakarta time. */
export function jakartaNow(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
  return { date: `${get("year")}-${get("month")}-${get("day")}`, minutes: Number(get("hour")) * 60 + Number(get("minute")) };
}

const dateOf = (days: EventDays, day: Day) => (day === 1 ? days.day1_date : days.day2_date);

/** Which event day is today, or null when the dates are not set or today is not an event day. */
export function todayEventDay(days: EventDays, now = new Date()): Day | null {
  const { date } = jakartaNow(now);
  if (days.day1_date === date) return 1;
  if (days.day2_date === date) return 2;
  return null;
}

/** "Hari 1 · Rabu, 9 Desember" (the date part only when the admin has set it). */
export function dayLabel(day: Day, days: EventDays) {
  const date = dateOf(days, day);
  return date ? `Hari ${day} · ${fmtDate(`${date}T12:00:00+07:00`, "id")}` : `Hari ${day}`;
}

export type SlotState = "now" | "past" | "upcoming" | "other";

/** Where a slot is relative to the clock. "other" = not today (or event dates not set). */
export function slotState(slot: Pick<Slot, "day" | "start_time" | "end_time">, days: EventDays, now = new Date()): SlotState {
  const today = todayEventDay(days, now);
  if (today === null || slot.day !== today) return "other";
  const { minutes } = jakartaNow(now);
  if (minutes >= toMinutes(slot.end_time)) return "past";
  if (minutes >= toMinutes(slot.start_time)) return "now";
  return "upcoming";
}

/** True once a slot's day has passed or its end time has passed today. */
export function slotIsOver(slot: Pick<Slot, "day" | "end_time">, days: EventDays, now = new Date()) {
  const date = dateOf(days, slot.day);
  if (!date) return false;
  const t = jakartaNow(now);
  if (date < t.date) return true;
  return date === t.date && t.minutes >= toMinutes(slot.end_time);
}

/** "Hari 1 · 10 Des" for compact switches. */
export function dayShortLabel(day: Day, days: EventDays) {
  const date = dateOf(days, day);
  if (!date) return `Hari ${day}`;
  const short = new Intl.DateTimeFormat("id-ID", { timeZone: TZ, day: "numeric", month: "short" }).format(
    new Date(`${date}T12:00:00+07:00`),
  );
  return `Hari ${day} · ${short}`;
}

/** The day to show first: today if it is an event day, otherwise the next one still to come (day 2 once day 1 is over). */
export function defaultEventDay(days: EventDays, now = new Date()): Day {
  const today = todayEventDay(days, now);
  if (today) return today;
  const { date } = jakartaNow(now);
  return days.day1_date && date > days.day1_date ? 2 : 1;
}
