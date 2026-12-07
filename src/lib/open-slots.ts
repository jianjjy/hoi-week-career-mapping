import "server-only";
import { adminDb } from "./supabase/admin";
import { slotIsOver, type Day, type EventDays } from "./slots";

/** A time that applicants can still book for a topic. The instructor stays hidden; `free` = how many instructors still have it. */
export type OpenSlot = {
  topicId: string;
  day: Day;
  start: string;
  end: string;
  free: number;
  /** Instructors still free at this time. Only filled for topics where applicants choose their mentor. */
  mentors: { id: string; name: string }[];
};

/** Scheduled slots nobody has booked yet, per topic and time, plus the event dates. */
export async function loadOpenSlots(): Promise<{ slots: OpenSlot[]; days: EventDays }> {
  const db = adminDb();
  const [settings, instructors, slots, booked, topics] = await Promise.all([
    db.from("settings").select("day1_date, day2_date").eq("id", 1).single(),
    db.from("instructors").select("id, topic_id, name").eq("active", true),
    db.from("instructor_slots").select("id, instructor_id, day, start_time, end_time").eq("kind", "scheduled"),
    db.from("applicants").select("slot_id").not("slot_id", "is", null),
    // "*" so this still works before topics.choose_mentor exists.
    db.from("topics").select("*"),
  ]);
  const choose = new Set(((topics.data ?? []) as { id: string; choose_mentor?: boolean }[]).filter((t) => t.choose_mentor).map((t) => t.id));
  const nameOf = new Map((instructors.data ?? []).map((i) => [i.id, i.name as string]));
  const days: EventDays = { day1_date: settings.data?.day1_date ?? null, day2_date: settings.data?.day2_date ?? null };
  const topicOf = new Map((instructors.data ?? []).map((i) => [i.id, i.topic_id]));
  const taken = new Set((booked.data ?? []).map((b) => b.slot_id));

  const groups = new Map<string, OpenSlot>();
  for (const s of slots.data ?? []) {
    const topicId = topicOf.get(s.instructor_id);
    if (!topicId || taken.has(s.id)) continue;
    if (slotIsOver({ day: s.day as Day, end_time: s.end_time }, days)) continue;
    const start = s.start_time.slice(0, 5);
    const key = `${topicId}|${s.day}|${start}`;
    const g = groups.get(key);
    const mentor = choose.has(topicId) ? [{ id: s.instructor_id, name: nameOf.get(s.instructor_id) ?? "" }] : [];
    if (g) {
      g.free += 1;
      g.mentors.push(...mentor);
    } else groups.set(key, { topicId, day: s.day as Day, start, end: s.end_time.slice(0, 5), free: 1, mentors: mentor });
  }
  const list = [...groups.values()].sort((a, b) => a.day - b.day || a.start.localeCompare(b.start));
  return { slots: list, days };
}
