import "server-only";
import { loadOpenSlots } from "./open-slots";
import { adminDb } from "./supabase/admin";

/** Everything the sign-up form needs; shared by the walk-in page (/) and the booking page (/jadwal). */
export async function loadFormData() {
  const db = adminDb();
  const [settings, topics, open] = await Promise.all([
    db.from("settings").select("registration_deadline, queue_open").eq("id", 1).single(),
    db.from("topics").select("id, name_en, name_id").eq("active", true).order("sort").order("name_en"),
    loadOpenSlots(),
  ]);
  const deadline = settings.data?.registration_deadline ?? null;
  const closed = settings.data?.queue_open === false || (!!deadline && new Date(deadline) <= new Date());
  return { topics: topics.data ?? [], deadline, closed, openSlots: open.slots, days: open.days };
}
