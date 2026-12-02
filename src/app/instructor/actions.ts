"use server";

import { revalidatePath } from "next/cache";
import { requireStaff } from "@/lib/auth";
import { notifyApplicant } from "@/lib/push";
import { queueLabel } from "@/lib/queue";
import { adminDb } from "@/lib/supabase/admin";

type Finish = "done" | "no_show";
const asFinish = (v: FormDataEntryValue | null): Finish => (v === "no_show" ? "no_show" : "done");

async function me() {
  const viewer = await requireStaff();
  if (!viewer.instructor) throw new Error("Only instructors can call people from the queue.");
  return viewer.instructor;
}

/** Sends the "it's your turn" notification for whoever this instructor is currently serving. */
async function notifyCalled(applicantId: string) {
  const db = adminDb();
  const { data: a } = await db
    .from("applicants")
    .select("id, ticket_token, queue_number, language, topic_id, instructor_id")
    .eq("id", applicantId)
    .single();
  if (!a) return;
  const [topic, inst] = await Promise.all([
    db.from("topics").select("name_en").eq("id", a.topic_id).single(),
    db.from("instructors").select("name, desk").eq("id", a.instructor_id).single(),
  ]);
  const label = queueLabel(topic.data?.name_en, a.queue_number);
  const place = inst.data?.desk?.trim() || inst.data?.name || "";
  const id = a.language === "id";
  await notifyApplicant(a.id, {
    title: id ? `Giliranmu! ${label}` : `It's your turn! ${label}`,
    body: id
      ? `Silakan menuju ke ${place || "area career mapping"} sekarang.`
      : `Please go to ${place || "the career mapping area"} now.`,
    url: `/ticket/${a.ticket_token}`,
    tag: "called",
    urgent: true,
  });
}

async function notifyAlmost(ids: string[]) {
  if (!ids.length) return;
  const { data } = await adminDb().from("applicants").select("id, ticket_token, language").in("id", ids);
  await Promise.all(
    (data ?? []).map((a) =>
      notifyApplicant(a.id, {
        title: a.language === "id" ? "Sebentar lagi giliranmu" : "Almost your turn",
        body:
          a.language === "id"
            ? "Kamu hampir dipanggil. Mohon tetap di dekat area career mapping."
            : "You're nearly up. Please stay close to the career mapping area.",
        url: `/ticket/${a.ticket_token}`,
        tag: "almost",
      }),
    ),
  );
}

/** Finishes the current person (done or no-show) and calls the next one in this topic. */
export async function callNext(fd: FormData) {
  const instructor = await me();
  const { data, error } = await adminDb().rpc("call_next", {
    p_instructor: instructor.id,
    p_finish: asFinish(fd.get("finish")),
  });
  if (error) throw error;
  const result = data as { called: string | null; almost: string[] };
  await Promise.all([result.called ? notifyCalled(result.called) : null, notifyAlmost(result.almost ?? [])]);
  revalidatePath("/instructor");
}

/** Finishes the current person without calling anyone (e.g. taking a break). */
export async function finishCurrent(fd: FormData) {
  const instructor = await me();
  const { error } = await adminDb().rpc("finish_current", {
    p_instructor: instructor.id,
    p_finish: asFinish(fd.get("finish")),
  });
  if (error) throw error;
  revalidatePath("/instructor");
}

/** Sends the "it's your turn" notification again. */
export async function renotify() {
  const instructor = await me();
  const { data } = await adminDb()
    .from("applicants")
    .select("id")
    .eq("instructor_id", instructor.id)
    .eq("queue_status", "called")
    .maybeSingle();
  if (data) await notifyCalled(data.id);
}
