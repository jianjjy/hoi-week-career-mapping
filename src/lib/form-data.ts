import "server-only";
import { loadOpenSlots } from "./open-slots";
import { defaultEventDay, type Day } from "./slots";
import { adminDb } from "./supabase/admin";

/** Everything the sign-up form needs; shared by the walk-in page (/) and the booking page (/jadwal). */
export async function loadFormData() {
  const db = adminDb();
  const [settings, topics, open, instructors, slots] = await Promise.all([
    db.from("settings").select("registration_deadline, queue_open").eq("id", 1).single(),
    db.from("topics").select("*").eq("active", true).order("sort").order("name_en"),
    loadOpenSlots(),
    db.from("instructors").select("id, topic_id").eq("active", true),
    db.from("instructor_slots").select("instructor_id, day"),
  ]);
  // Which event days each topic has instructors working (empty until a schedule is set up).
  const topicOf = new Map((instructors.data ?? []).map((i) => [i.id, i.topic_id]));
  const topicDays: Record<string, Day[]> = {};
  for (const x of slots.data ?? []) {
    const t = topicOf.get(x.instructor_id);
    if (!t) continue;
    const list = (topicDays[t] ??= []);
    if (!list.includes(x.day as Day)) list.push(x.day as Day);
  }
  const deadline = settings.data?.registration_deadline ?? null;
  const closed = settings.data?.queue_open === false || (!!deadline && new Date(deadline) <= new Date());
  return {
    // Only what the public form needs ("*" above so it works before choose_mentor exists).
    topics: (topics.data ?? []).map((t) => ({
      id: t.id as string,
      name_en: t.name_en as string,
      name_id: t.name_id as string,
      choose_mentor: t.choose_mentor === true,
    })),
    deadline,
    closed,
    openSlots: open.slots,
    days: open.days,
    topicDays,
    defaultDay: defaultEventDay(open.days),
  };
}
