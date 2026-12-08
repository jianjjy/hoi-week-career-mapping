"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { adminDb, BUCKET } from "@/lib/supabase/admin";
import { localInputToISO } from "@/lib/time";
import { templateSlots } from "@/lib/schedule-template";
import { isDay, isKind } from "@/lib/slots";
import { TABLE_NUMBERS } from "@/lib/tables";

type Tab = "event" | "topics" | "instructors" | "tables" | "schedule" | "queue" | "admins";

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

// ---------- Event settings ----------

export async function updateSettings(fd: FormData) {
  await requireAdmin();
  const deadline = str(fd, "registration_deadline");
  const slotMinutes = Number(str(fd, "slot_minutes"));
  if (!Number.isInteger(slotMinutes) || slotMinutes < 5 || slotMinutes > 120) back("event", "Session length must be 5 to 120 minutes.");
  const { error } = await adminDb()
    .from("settings")
    .update({
      event_name: str(fd, "event_name") || "HoI Week Career Mapping",
      registration_deadline: deadline ? localInputToISO(deadline) : null,
      slot_minutes: slotMinutes,
      queue_open: fd.get("queue_open") === "on",
      updated_at: new Date().toISOString(),
    })
    .eq("id", 1);
  check("event", error);
  back("event", undefined, "Settings saved.");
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
    choose_mentor: fd.get("choose_mentor") === "on",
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

// ---------- Tables (which instructor sits at Meja 1-4, per day) ----------

export async function saveTables(fd: FormData) {
  await requireAdmin();
  const day = Number(str(fd, "day"));
  if (!isDay(day)) back("tables", "Unknown day.");
  const rows = TABLE_NUMBERS.map((n) => ({ day, table_no: n, instructor_id: str(fd, `table_${n}`) || null }));
  const picked = rows.map((r) => r.instructor_id).filter(Boolean);
  if (new Set(picked).size !== picked.length) back("tables", `Hari ${day}: an instructor can sit at only one table.`);
  const db = adminDb();
  // Clear first so swapping two instructors does not hit the one-table-per-instructor rule.
  const cleared = await db.from("event_tables").update({ instructor_id: null }).eq("day", day);
  check("tables", cleared.error);
  const { error } = await db.from("event_tables").upsert(rows, { onConflict: "day,table_no" });
  check("tables", error, { event_tables: "The tables are not set up yet. Run the SQL for tables (0011) in Supabase first." });
  revalidatePath("/board");
  back("tables", undefined, `Hari ${day} tables saved.`);
}

// ---------- Instructors ----------

export async function saveInstructor(fd: FormData) {
  await requireAdmin();
  const id = str(fd, "id");
  const row = {
    name: str(fd, "name"),
    email: str(fd, "email").toLowerCase(),
    topic_id: str(fd, "topic_id"),
    desk: str(fd, "desk") || null,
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
  back("instructors", undefined, "Instructor removed.");
}

// ---------- Schedule (scheduled / walk-in slots per instructor) ----------

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

async function isBooked(slotId: string) {
  const { count } = await adminDb().from("applicants").select("id", { count: "exact", head: true }).eq("slot_id", slotId);
  return (count ?? 0) > 0;
}

export async function saveEventDays(fd: FormData) {
  await requireAdmin();
  const d1 = str(fd, "day1_date");
  const d2 = str(fd, "day2_date");
  if ((d1 && !DATE_RE.test(d1)) || (d2 && !DATE_RE.test(d2))) back("schedule", "Tanggal tidak valid.");
  const { error } = await adminDb()
    .from("settings")
    .update({ day1_date: d1 || null, day2_date: d2 || null })
    .eq("id", 1);
  check("schedule", error);
  back("schedule", undefined, "Tanggal acara disimpan.");
}

/** Replaces an instructor's slots on the template's day with one column of the HoI Week schedule. Slots someone already booked are kept. */
export async function applyTemplate(fd: FormData) {
  await requireAdmin();
  const instructorId = str(fd, "instructor_id");
  const tpl = templateSlots(str(fd, "template"));
  if (!instructorId || !tpl) back("schedule", "Pilih instruktur dan jadwal.");
  const db = adminDb();
  const [{ data: existing }, { data: booked }] = await Promise.all([
    db.from("instructor_slots").select("id, day, start_time, kind").eq("instructor_id", instructorId),
    db.from("applicants").select("slot_id").not("slot_id", "is", null),
  ]);
  const bookedIds = new Set((booked ?? []).map((b) => b.slot_id));
  const key = (day: number, start: string) => `${day}|${start.slice(0, 5)}`;
  const have = new Map((existing ?? []).map((e) => [key(e.day, e.start_time), e]));
  const want = new Set(tpl.map((t) => key(t.day, t.start_time)));

  for (const t of tpl) {
    const cur = have.get(key(t.day, t.start_time));
    if (cur) {
      // A booked scheduled slot must stay scheduled.
      if (bookedIds.has(cur.id) && t.kind !== "scheduled") continue;
      const { error } = await db.from("instructor_slots").update({ kind: t.kind, end_time: t.end_time }).eq("id", cur.id);
      check("schedule", error);
    } else {
      const { error } = await db.from("instructor_slots").insert({ instructor_id: instructorId, ...t });
      check("schedule", error);
    }
  }
  // Only that template's day is replaced, so an instructor working both days keeps the other day.
  const day = tpl[0]?.day;
  const drop = (existing ?? [])
    .filter((e) => e.day === day && !want.has(key(e.day, e.start_time)) && !bookedIds.has(e.id))
    .map((e) => e.id);
  if (drop.length) {
    const { error } = await db.from("instructor_slots").delete().in("id", drop);
    check("schedule", error);
  }
  back("schedule", undefined, "Jadwal dipasang.");
}

export async function saveSlot(fd: FormData) {
  await requireAdmin();
  const id = str(fd, "id");
  const kind = str(fd, "kind");
  if (!isKind(kind)) back("schedule", "Jenis slot tidak valid.");
  if (kind === "walk_in" && (await isBooked(id))) back("schedule", "Slot ini sudah dipesan seseorang, jadi tidak bisa diubah ke walk-in.");
  const { error } = await adminDb().from("instructor_slots").update({ kind }).eq("id", id);
  check("schedule", error);
  back("schedule", undefined, "Slot disimpan.");
}

export async function deleteSlot(fd: FormData) {
  await requireAdmin();
  const id = str(fd, "id");
  if (await isBooked(id)) back("schedule", "Slot ini sudah dipesan seseorang. Pindahkan atau hapus pemesannya dulu.");
  const { error } = await adminDb().from("instructor_slots").delete().eq("id", id);
  check("schedule", error);
  back("schedule", undefined, "Slot dihapus.");
}

export async function addSlot(fd: FormData) {
  await requireAdmin();
  const day = Number(str(fd, "day"));
  const start = str(fd, "start_time");
  const end = str(fd, "end_time");
  const kind = str(fd, "kind");
  if (!isDay(day) || !isKind(kind) || !TIME_RE.test(start) || !TIME_RE.test(end) || end <= start) {
    back("schedule", "Isi hari, jam mulai, jam selesai (setelah jam mulai), dan jenis slot.");
  }
  const { error } = await adminDb()
    .from("instructor_slots")
    .insert({ instructor_id: str(fd, "instructor_id"), day, start_time: start, end_time: end, kind });
  check("schedule", error, { "23505": "Instruktur ini sudah punya slot pada jam itu." });
  back("schedule", undefined, "Slot ditambahkan.");
}

// ---------- Queue ----------

/** Puts someone back in line at their original number (e.g. a no-show who came back). */
export async function requeue(fd: FormData) {
  await requireAdmin();
  const { error } = await adminDb()
    .from("applicants")
    .update({ queue_status: "waiting", instructor_id: null, called_at: null, finished_at: null })
    .eq("id", str(fd, "applicant_id"));
  check("queue", error);
  back("queue", undefined, "Back in the queue.");
}

export async function setQueueOpen(fd: FormData) {
  await requireAdmin();
  const { error } = await adminDb().from("settings").update({ queue_open: str(fd, "open") === "1" }).eq("id", 1);
  check("queue", error);
  back("queue", undefined, str(fd, "open") === "1" ? "The queue is open." : "The queue is closed. People already waiting stay in line.");
}


export async function removeApplicant(fd: FormData) {
  await requireAdmin();
  const db = adminDb();
  const id = str(fd, "applicant_id");
  const { data } = await db.from("applicants").select("cv_path, portfolio_path").eq("id", id).maybeSingle();
  const { error } = await db.from("applicants").delete().eq("id", id);
  check("queue", error);
  const files = [data?.cv_path, data?.portfolio_path].filter((p): p is string => !!p);
  if (files.length) await db.storage.from(BUCKET).remove(files);
  back("queue", undefined, "Applicant and their files removed.");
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
