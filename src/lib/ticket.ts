import "server-only";
import { adminDb } from "./supabase/admin";
import { queueLabel, type QueueStatus } from "./queue";

export type TicketInfo = {
  label: string;
  firstName: string;
  topicEn: string;
  topicId: string;
  topicIdName: string;
  status: QueueStatus;
  ahead: number;
  waitMinutes: number;
  /** Where to go once called: the instructor's desk, or their name. */
  goTo: string | null;
  calledAt: string | null;
};

export const TOKEN_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Public view of a ticket. Only what the applicant needs; looked up by the secret ticket token. */
export async function getTicket(token: string): Promise<TicketInfo | null> {
  if (!TOKEN_RE.test(token)) return null;
  const db = adminDb();
  const { data: a } = await db
    .from("applicants")
    .select("id, full_name, topic_id, queue_number, queue_status, instructor_id, called_at")
    .eq("ticket_token", token)
    .maybeSingle();
  if (!a || !a.queue_status) return null;

  const [topic, settings, aheadRes, instructorCount, instructor] = await Promise.all([
    db.from("topics").select("name_en, name_id").eq("id", a.topic_id).single(),
    db.from("settings").select("slot_minutes").eq("id", 1).single(),
    a.queue_status === "waiting"
      ? db
          .from("applicants")
          .select("id", { count: "exact", head: true })
          .eq("topic_id", a.topic_id)
          .eq("queue_status", "waiting")
          .lt("queue_number", a.queue_number)
      : Promise.resolve({ count: 0 }),
    db.from("instructors").select("id", { count: "exact", head: true }).eq("topic_id", a.topic_id).eq("active", true),
    a.instructor_id && a.queue_status === "called"
      ? db.from("instructors").select("name, desk").eq("id", a.instructor_id).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const ahead = aheadRes.count ?? 0;
  const minutes = settings.data?.slot_minutes ?? 15;
  const seats = Math.max(1, instructorCount.count ?? 1);
  const inst = instructor.data as { name: string; desk: string | null } | null;

  return {
    label: queueLabel(topic.data?.name_en, a.queue_number),
    firstName: String(a.full_name).split(/\s+/)[0] ?? "",
    topicEn: topic.data?.name_en ?? "",
    topicIdName: topic.data?.name_id ?? topic.data?.name_en ?? "",
    topicId: a.topic_id,
    status: a.queue_status as QueueStatus,
    ahead,
    waitMinutes: Math.ceil(((ahead + 1) * minutes) / seats),
    goTo: inst ? inst.desk?.trim() || inst.name : null,
    calledAt: a.called_at,
  };
}
