"use server";

import { revalidatePath } from "next/cache";
import { requireStaff } from "@/lib/auth";
import { notifyApplicant } from "@/lib/push";
import { queueLabel } from "@/lib/queue";
import { adminDb } from "@/lib/supabase/admin";
import { defaultEventDay, type Day } from "@/lib/slots";
import { placeOf } from "@/lib/tables";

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
    .select("id, ticket_token, queue_number, visit_kind, language, topic_id, instructor_id, slot_id")
    .eq("id", applicantId)
    .single();
  if (!a) return;
  const [topic, settings, slot] = await Promise.all([
    db.from("topics").select("name_en").eq("id", a.topic_id).single(),
    db.from("settings").select("day1_date, day2_date").eq("id", 1).single(),
    a.slot_id ? db.from("instructor_slots").select("day").eq("id", a.slot_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const label = queueLabel(topic.data?.name_en, a.queue_number, a.visit_kind);
  const day = ((slot.data as { day: Day } | null)?.day ??
    defaultEventDay({ day1_date: settings.data?.day1_date ?? null, day2_date: settings.data?.day2_date ?? null })) as Day;
  const place = a.instructor_id ? await placeOf(db, a.instructor_id, day) : "";
  await notifyApplicant(a.id, {
    title: `Giliranmu! ${label}`,
    body: `Silakan menuju ke ${place || "area career mapping"} sekarang.`,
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
        title: "Sebentar lagi giliranmu",
        body: "Kamu hampir dipanggil. Mohon tetap di dekat area career mapping.",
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

/** Finishes the current person and calls someone who booked one of this instructor's scheduled slots. */
export async function callBooked(fd: FormData) {
  const instructor = await me();
  const applicantId = String(fd.get("applicant_id") ?? "");
  const { data, error } = await adminDb().rpc("call_booked", {
    p_instructor: instructor.id,
    p_applicant: applicantId,
    p_finish: "done",
  });
  if (error) {
    // Someone else already called them, or they were removed: just show the fresh state.
    if (!error.message.includes("NOT_YOUR_BOOKING")) throw error;
  } else {
    const result = data as { called: string | null };
    if (result.called) await notifyCalled(result.called);
  }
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
