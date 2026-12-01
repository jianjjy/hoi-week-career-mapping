"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { adminDb, BUCKET } from "@/lib/supabase/admin";
import { jakartaToISO, localInputToISO } from "@/lib/time";

type Tab = "event" | "topics" | "instructors" | "bookings" | "admins";

const str = (fd: FormData, key: string) => String(fd.get(key) ?? "").trim();

function back(tab: Tab, error?: string, notice?: string): never {
  const params = new URLSearchParams({ tab });
  if (error) params.set("error", error);
  if (notice) params.set("notice", notice);
  revalidatePath("/admin");
  redirect(`/admin?${params}`);
}

function check(tab: Tab, error: { message: string; code?: string } | null, friendly?: Record<string, string>) {
  if (!error) return;
  console.error(error);
  const hit = Object.entries(friendly ?? {}).find(([k]) => error.message.includes(k) || error.code === k);
  back(tab, hit ? hit[1] : "Saving failed. Please try again.");
}

// ---------- Event settings & sessions ----------

export async function updateSettings(fd: FormData) {
  await requireAdmin();
  const deadline = str(fd, "registration_deadline");
  const slotMinutes = Number(str(fd, "slot_minutes"));
  if (!Number.isInteger(slotMinutes) || slotMinutes < 5 || slotMinutes > 120) back("event", "Slot length must be 5 to 120 minutes.");
  const { error } = await adminDb()
    .from("settings")
    .update({
      event_name: str(fd, "event_name") || "HoI Week Career Mapping",
      registration_deadline: deadline ? localInputToISO(deadline) : null,
      slot_minutes: slotMinutes,
      updated_at: new Date().toISOString(),
    })
    .eq("id", 1);
  check("event", error);
  back("event", undefined, "Settings saved.");
}

export async function addSession(fd: FormData) {
  await requireAdmin();
  const date = str(fd, "date");
  const start = str(fd, "start");
  const end = str(fd, "end");
  if (!date || !start || !end) back("event", "Pick a date, start time and end time.");
  const starts_at = jakartaToISO(date, start);
  const ends_at = jakartaToISO(date, end);
  if (ends_at <= starts_at) back("event", "The end time must be after the start time.");
  const { error } = await adminDb().from("event_sessions").insert({ starts_at, ends_at });
  check("event", error);
  back("event", undefined, "Session added.");
}

export async function deleteSession(fd: FormData) {
  await requireAdmin();
  const { error } = await adminDb().from("event_sessions").delete().eq("id", str(fd, "id"));
  check("event", error);
  back("event", undefined, "Session removed. Existing bookings in it were kept.");
}

export async function addBlock(fd: FormData) {
  await requireAdmin();
  const slot = str(fd, "slot");
  if (!slot) back("event", "Pick a time to block.");
  const target = str(fd, "target"); // "", "topic:<id>" or "instructor:<id>"
  const [kind, id] = target.split(":");
  const { error } = await adminDb()
    .from("blocked_slots")
    .insert({
      slot_start: slot,
      topic_id: kind === "topic" ? id : null,
      instructor_id: kind === "instructor" ? id : null,
      note: str(fd, "note") || null,
    });
  check("event", error);
  back("event", undefined, "Time blocked. Existing bookings at that time were kept.");
}

export async function deleteBlock(fd: FormData) {
  await requireAdmin();
  const { error } = await adminDb().from("blocked_slots").delete().eq("id", str(fd, "id"));
  check("event", error);
  back("event", undefined, "Block removed.");
}

// ---------- Topics ----------

export async function saveTopic(fd: FormData) {
  await requireAdmin();
  const id = str(fd, "id");
  const row = {
    name_en: str(fd, "name_en"),
    name_id: str(fd, "name_id") || str(fd, "name_en"),
    sort: Number(str(fd, "sort")) || 0,
    active: fd.get("active") === "on",
  };
  if (!row.name_en) back("topics", "The English name is required.");
  const db = adminDb();
  const { error } = id ? await db.from("topics").update(row).eq("id", id) : await db.from("topics").insert(row);
  check("topics", error);
  back("topics", undefined, id ? "Topic saved." : "Topic added.");
}

export async function deleteTopic(fd: FormData) {
  await requireAdmin();
  const { error } = await adminDb().from("topics").delete().eq("id", str(fd, "id"));
  check("topics", error, {
    "23503": "This topic still has instructors or applicants. Move them first, or untick Active to hide it.",
  });
  back("topics", undefined, "Topic deleted.");
}

// ---------- Instructors ----------

export async function saveInstructor(fd: FormData) {
  await requireAdmin();
  const id = str(fd, "id");
  const row = {
    name: str(fd, "name"),
    email: str(fd, "email").toLowerCase(),
    topic_id: str(fd, "topic_id"),
    active: fd.get("active") === "on",
  };
  if (!row.name || !row.email || !row.topic_id) back("instructors", "Name, email and topic are required.");
  const db = adminDb();
  const { error } = id ? await db.from("instructors").update(row).eq("id", id) : await db.from("instructors").insert(row);
  check("instructors", error, { "23505": "An instructor with this email already exists." });
  back("instructors", undefined, id ? "Instructor saved." : "Instructor added.");
}

export async function deleteInstructor(fd: FormData) {
  await requireAdmin();
  const { error } = await adminDb().from("instructors").delete().eq("id", str(fd, "id"));
  check("instructors", error);
  back("instructors", undefined, "Instructor removed. Their bookings are now unassigned; move them on the Bookings tab.");
}

// ---------- Bookings ----------

export async function moveBooking(fd: FormData) {
  await requireAdmin();
  const { error } = await adminDb().rpc("admin_move_booking", {
    p_applicant: str(fd, "applicant_id"),
    p_instructor: str(fd, "instructor_id"),
    p_slot_start: str(fd, "slot"),
  });
  check("bookings", error, {
    SLOT_TAKEN: "That instructor already has someone at that time.",
    INVALID_SLOT: "That time is not part of the event schedule.",
    INVALID_INSTRUCTOR: "Pick an instructor.",
    "23505": "That instructor already has someone at that time.",
  });
  back("bookings", undefined, "Booking moved.");
}

export async function removeApplicant(fd: FormData) {
  await requireAdmin();
  const db = adminDb();
  const id = str(fd, "applicant_id");
  const { data } = await db.from("applicants").select("cv_path, portfolio_path").eq("id", id).maybeSingle();
  const { error } = await db.from("applicants").delete().eq("id", id);
  check("bookings", error);
  const files = [data?.cv_path, data?.portfolio_path].filter((p): p is string => !!p);
  if (files.length) await db.storage.from(BUCKET).remove(files);
  back("bookings", undefined, "Applicant and their files removed.");
}

// ---------- Admins ----------

export async function addAdmin(fd: FormData) {
  await requireAdmin();
  const email = str(fd, "email").toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) back("admins", "Enter a valid email.");
  const { error } = await adminDb().from("admins").upsert({ email });
  check("admins", error);
  back("admins", undefined, "Admin added.");
}

export async function removeAdmin(fd: FormData) {
  const viewer = await requireAdmin();
  const email = str(fd, "email");
  if (email === viewer.email) back("admins", "You can't remove yourself.");
  const { error } = await adminDb().from("admins").delete().eq("email", email);
  check("admins", error);
  back("admins", undefined, "Admin removed.");
}

// ---------- Passwords ----------

async function findAuthUserId(email: string) {
  const db = adminDb();
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    const hit = data.users.find((u) => u.email?.toLowerCase() === email);
    if (hit) return hit.id;
    if (data.users.length < 200) return null;
  }
  return null;
}

/** Sets (or creates) the sign-in password for an instructor or admin email. */
export async function setPassword(fd: FormData) {
  await requireAdmin();
  const tab = (str(fd, "tab") === "admins" ? "admins" : "instructors") as Tab;
  const email = str(fd, "email").toLowerCase();
  const password = String(fd.get("password") ?? "");
  if (password.length < 8) back(tab, "Passwords need at least 8 characters.");

  const db = adminDb();
  const [instr, adm] = await Promise.all([
    db.from("instructors").select("email").eq("email", email).maybeSingle(),
    db.from("admins").select("email").eq("email", email).maybeSingle(),
  ]);
  const envAdmin = (process.env.ADMIN_EMAILS ?? "").toLowerCase().split(",").map((e) => e.trim()).includes(email);
  if (!instr.data && !adm.data && !envAdmin) back(tab, "That email is not an instructor or admin.");

  let error: { message: string } | null = null;
  try {
    const id = await findAuthUserId(email);
    const res = id
      ? await db.auth.admin.updateUserById(id, { password, email_confirm: true })
      : await db.auth.admin.createUser({ email, password, email_confirm: true });
    error = res.error;
  } catch (e) {
    error = e as { message: string };
  }
  if (error) {
    console.error("setPassword", error);
    back(tab, error.message.includes("weak") ? "That password is too weak. Try a longer one." : "Could not set the password.");
  }
  back(tab, undefined, `Password set for ${email}. Send it to them privately.`);
}
