import type { Day, SlotKind } from "./slots";

// The HoI Week career mapping schedule, one column per instructor.
// S = scheduled slot, W = walk-in slot, x = no slot (break, Stage focus, lunch, not available).
// Letters line up with the start times of that day.
const STARTS: Record<Day, string[]> = {
  1: ["13:00", "13:15", "14:30", "14:45", "15:00", "15:15", "15:30", "15:45"],
  2: ["10:15", "10:30", "13:30", "13:45", "15:00", "15:15", "16:00", "16:15"],
};

export const SCHEDULE_TEMPLATES = [
  { key: "gisella-1", label: "Gisella · Hari 1", day: 1 as Day, pattern: "SSSSxxxx" },
  { key: "ali", label: "Ali · Hari 1", day: 1 as Day, pattern: "xxxxSSSS" },
  { key: "lucky", label: "Lucky · Hari 1", day: 1 as Day, pattern: "SSSSxxxx" },
  { key: "agung", label: "Agung · Hari 1", day: 1 as Day, pattern: "WWWWxxxx" },
  { key: "faisal", label: "Faisal · Hari 1", day: 1 as Day, pattern: "WWxxWWWW" },
  { key: "irvan-1", label: "Irvan · Hari 1", day: 1 as Day, pattern: "xxWWWWWW" },
  { key: "tonny", label: "Tonny · Hari 2", day: 2 as Day, pattern: "SSWWSSWW" },
  { key: "deddy", label: "Deddy · Hari 2", day: 2 as Day, pattern: "SSxxxxxx" },
  { key: "irvan-2", label: "Irvan · Hari 2", day: 2 as Day, pattern: "xxxxWWxx" },
  { key: "gisella-2", label: "Gisella · Hari 2", day: 2 as Day, pattern: "xxxxxxWW" },
  { key: "andang", label: "Andang · Hari 2", day: 2 as Day, pattern: "SSWWSSWW" },
] as const;

const addMinutes = (hhmm: string, add: number) => {
  const total = Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5)) + add;
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
};

export type TemplateSlot = { day: Day; start_time: string; end_time: string; kind: SlotKind };

export function templateSlots(key: string): TemplateSlot[] | null {
  const t = SCHEDULE_TEMPLATES.find((x) => x.key === key);
  if (!t) return null;
  const out: TemplateSlot[] = [];
  STARTS[t.day].forEach((start, i) => {
    const c = t.pattern[i];
    if (c === "S" || c === "W") {
      out.push({ day: t.day, start_time: start, end_time: addMinutes(start, 15), kind: c === "S" ? "scheduled" : "walk_in" });
    }
  });
  return out;
}
