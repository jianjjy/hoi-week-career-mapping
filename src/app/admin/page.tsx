import Link from "next/link";
import StaffNav from "@/components/StaffNav";
import { requireAdmin } from "@/lib/auth";
import { adminDb } from "@/lib/supabase/admin";
import { fmtTime, isoToLocalInput } from "@/lib/time";
import { queueLabel, STATUS_LABEL, type QueueStatus } from "@/lib/queue";
import { lookingForLabel, studySummary } from "@/lib/options";
import { SCHEDULE_TEMPLATES } from "@/lib/schedule-template";
import { dayLabel, KIND_LABEL, timeRange, type Slot } from "@/lib/slots";
import { TABLE_NUMBERS, tableName, type TableRow } from "@/lib/tables";
import {
  addAdmin,
  addSlot,
  applyTemplate,
  deleteSlot,
  saveEventDays,
  saveSlot,
  deleteInstructor,
  deleteTopic,
  removeAdmin,
  removeApplicant,
  requeue,
  saveInstructor,
  saveTables,
  saveTopic,
  setPassword,
  setQueueOpen,
  updateSettings,
} from "./actions";

export const dynamic = "force-dynamic";

const TABS = [
  ["queue", "Antrean"],
  ["event", "Pengaturan & QR"],
  ["topics", "Topik"],
  ["instructors", "Instruktur"],
  ["tables", "Meja"],
  ["schedule", "Jadwal"],
  ["admins", "Admin"],
] as const;
type Tab = (typeof TABS)[number][0];

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; error?: string; notice?: string }>;
}) {
  const viewer = await requireAdmin();
  const params = await searchParams;
  const tab: Tab = (TABS.find(([k]) => k === params.tab)?.[0] ?? "queue") as Tab;
  const db = adminDb();

  const [settings, topics, instructors, applicants, admins, slotsRes, tablesRes] = await Promise.all([
    db.from("settings").select("event_name, registration_deadline, slot_minutes, queue_open, day1_date, day2_date").eq("id", 1).single(),
    db.from("topics").select("*").order("sort").order("name_en"),
    db.from("instructors").select("*").order("name"),
    db
      .from("applicants")
      .select("id, full_name, email, topic_id, instructor_id, queue_number, queue_status, visit_kind, joined_at, created_at, education, institution, major, study_year, looking_for")
      .order("joined_at", { ascending: false, nullsFirst: false }),
    db.from("admins").select("*").order("email"),
    db.from("instructor_slots").select("id, instructor_id, day, start_time, end_time, kind").order("day").order("start_time"),
    db.from("event_tables").select("day, table_no, instructor_id"),
  ]);
  const tableRows = (tablesRes.data ?? []) as TableRow[];
  const slotList = (slotsRes.data ?? []) as Slot[];
  const bookedSlotIds = new Set(
    ((await db.from("applicants").select("slot_id").not("slot_id", "is", null)).data ?? []).map((b) => b.slot_id as string),
  );

  const topicList = topics.data ?? [];
  const instructorList = instructors.data ?? [];
  const applicantList = applicants.data ?? [];
  const topicName = new Map(topicList.map((t) => [t.id, t.name_en]));
  const instructorName = new Map(instructorList.map((i) => [i.id, i.name]));
  const s = settings.data;

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8">
      <StaffNav viewer={viewer} active="admin" />
      <h1 className="text-2xl font-semibold">Admin</h1>
      <p className="mt-1 text-sm text-muted">All times are Jakarta time (WIB).</p>

      <nav className="mt-4 flex flex-wrap gap-1 border-b border-line">
        {TABS.map(([key, label]) => (
          <Link
            key={key}
            href={`/admin?tab=${key}`}
            className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${
              tab === key ? "border-accent text-ink" : "border-transparent text-muted hover:text-ink"
            }`}
          >
            {label}
          </Link>
        ))}
      </nav>

      {params.error && (
        <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {params.error}
        </p>
      )}
      {params.notice && !params.error && (
        <p className="mt-4 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800">{params.notice}</p>
      )}

      <div className="mt-6 space-y-6">
        {tab === "event" && (
          <>
            <section className="card">
              <h2 className="section-title">Settings</h2>
              <form action={updateSettings} className="mt-4 grid gap-4 sm:grid-cols-3">
                <label className="block">
                  <span className="label">Event name</span>
                  <input name="event_name" defaultValue={s?.event_name} className="input mt-1" />
                </label>
                <label className="block">
                  <span className="label">Close the queue automatically at</span>
                  <input
                    name="registration_deadline"
                    type="datetime-local"
                    defaultValue={isoToLocalInput(s?.registration_deadline ?? null)}
                    className="input mt-1"
                  />
                  <span className="mt-1 block text-xs text-muted">Optional. Leave empty to close it by hand.</span>
                </label>
                <label className="block">
                  <span className="label">Average session (minutes)</span>
                  <input name="slot_minutes" type="number" min={5} max={120} defaultValue={s?.slot_minutes} className="input mt-1" />
                  <span className="mt-1 block text-xs text-muted">Used to show people their estimated wait.</span>
                </label>
                <label className="flex items-center gap-2 text-sm sm:col-span-3">
                  <input name="queue_open" type="checkbox" defaultChecked={s?.queue_open ?? true} className="h-4 w-4" />
                  Queue open (people can take a number)
                </label>
                <div className="sm:col-span-3">
                  <button className="btn-primary">Save settings</button>
                </div>
              </form>
            </section>

            <section className="card">
              <h2 className="section-title">QR code and screens</h2>
              <ul className="mt-3 space-y-3 text-sm">
                <li>
                  <Link href="/admin/poster" target="_blank" className="font-medium text-accent hover:underline">
                    Printable QR poster ↗
                  </Link>
                  <span className="text-muted"> · print it (A4) and put it at the entrance. Scanning it opens the walk-in sign-up page.</span>
                </li>
                <li>
                  <Link href="/jadwal" target="_blank" className="font-medium text-accent hover:underline">
                    Halaman pesan jam (/jadwal) ↗
                  </Link>
                  <span className="text-muted"> · share this link before the event so people can book a scheduled time.</span>
                </li>
                <li>
                  <Link href="/board" target="_blank" className="font-medium text-accent hover:underline">
                    &quot;Now serving&quot; screen ↗
                  </Link>
                  <span className="text-muted">
                    {" "}
                    · open on a TV or laptop near the waiting area. It shows the numbers being called, so people without
                    notifications can still follow along.
                  </span>
                </li>
              </ul>
            </section>
          </>
        )}

        {tab === "topics" && (
          <section className="card">
            <h2 className="section-title">Topics</h2>
            <p className="mt-1 text-sm text-muted">
              Each topic has its own queue. Any active instructor of that topic can call the next person.
              Tick &quot;Applicants pick their mentor&quot; to let people choose a mentor when booking a time on /jadwal;
              untick it and the site assigns whoever is free. The walk-in queue always goes to the next free mentor.
            </p>
            <div className="mt-4 space-y-3">
              {topicList.map((t) => {
                const count = instructorList.filter((i) => i.topic_id === t.id && i.active).length;
                const joined = applicantList.filter((a) => a.topic_id === t.id).length;
                return (
                  <div key={t.id} className="rounded-xl border border-line p-4">
                    <form action={saveTopic} className="flex flex-wrap items-end gap-3">
                      <input type="hidden" name="id" value={t.id} />
                      <TopicFields t={t} />
                      <button className="btn-secondary">Save</button>
                    </form>
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm text-muted">
                      <span>
                        {count} active {count === 1 ? "instructor" : "instructors"} · {joined} joined the queue
                      </span>
                      <form action={deleteTopic}>
                        <input type="hidden" name="id" value={t.id} />
                        <button className="btn-danger">Delete topic</button>
                      </form>
                    </div>
                  </div>
                );
              })}
            </div>
            <h3 className="mt-6 font-semibold">Add a topic</h3>
            <form action={saveTopic} className="mt-2 flex flex-wrap items-end gap-3">
              <TopicFields />
              <button className="btn-primary">Add topic</button>
            </form>
          </section>
        )}

        {tab === "instructors" && (
          <section className="card">
            <h2 className="section-title">Instructors</h2>
            <p className="mt-1 text-sm text-muted">
              Instructors sign in at <span className="font-medium text-ink">/login</span> with the email listed here and a
              password you set below. Send each instructor their password privately. Pick each instructor&apos;s table in the{" "}
              <Link href="/admin?tab=tables" className="underline">Meja</Link> tab; applicants are told &quot;Meja 2&quot; when called. The desk
              field below is only used when no table is picked.
            </p>
            <div className="mt-4 space-y-3">
              {instructorList.map((i) => {
                const seen = applicantList.filter(
                  (a) => a.instructor_id === i.id && (a.queue_status === "done" || a.queue_status === "no_show"),
                ).length;
                return (
                  <div key={i.id} className="rounded-xl border border-line p-4">
                    <form action={saveInstructor} className="flex flex-wrap items-end gap-3">
                      <input type="hidden" name="id" value={i.id} />
                      <InstructorFields i={i} topics={topicList} />
                      <button className="btn-secondary">Save</button>
                    </form>
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-sm text-muted">
                      <span>{seen} seen</span>
                      <div className="flex flex-wrap items-center gap-2">
                        <PasswordForm email={i.email} tab="instructors" />
                        <form action={deleteInstructor}>
                          <input type="hidden" name="id" value={i.id} />
                          <button className="btn-danger">Remove</button>
                        </form>
                      </div>
                    </div>
                  </div>
                );
              })}
              {instructorList.length === 0 && <p className="text-sm text-muted">No instructors yet.</p>}
            </div>
            <h3 className="mt-6 font-semibold">Add an instructor</h3>
            <form action={saveInstructor} className="mt-2 flex flex-wrap items-end gap-3">
              <InstructorFields topics={topicList} />
              <button className="btn-primary">Add instructor</button>
            </form>
          </section>
        )}

        {tab === "tables" && (
          <section className="card">
            <h2 className="section-title">Meja (tables)</h2>
            <p className="mt-1 text-sm text-muted">
              Pick who sits at each of the {TABLE_NUMBERS.length} tables, per day. The board shows one card per table, and applicants
              are told &quot;{tableName(2)}&quot; when they are called. Instructors with slots that day are listed first.
            </p>
            {tableRows.length === 0 && (
              <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                The tables are not set up in the database yet. Run the tables SQL (migration 0011) in the Supabase SQL Editor first.
              </p>
            )}
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              {([1, 2] as const).map((day) => {
                const working = new Set(slotList.filter((x) => x.day === day).map((x) => x.instructor_id));
                const options = [...instructorList]
                  .filter((i) => i.active)
                  .sort((a, b) => Number(working.has(b.id)) - Number(working.has(a.id)) || a.name.localeCompare(b.name));
                return (
                  <form key={day} action={saveTables} className="rounded-xl border border-line p-4">
                    <input type="hidden" name="day" value={day} />
                    <h3 className="font-semibold">{dayLabel(day, { day1_date: s?.day1_date ?? null, day2_date: s?.day2_date ?? null })}</h3>
                    <div className="mt-3 space-y-2">
                      {TABLE_NUMBERS.map((n) => {
                        const current = tableRows.find((r) => r.day === day && r.table_no === n)?.instructor_id ?? "";
                        return (
                          <label key={n} className="flex items-center gap-3">
                            <span className="w-16 text-sm font-medium">{tableName(n)}</span>
                            <select name={`table_${n}`} defaultValue={current} className="input flex-1">
                              <option value="">(kosong)</option>
                              {options.map((i) => (
                                <option key={i.id} value={i.id}>
                                  {i.name} · {topicName.get(i.topic_id) ?? ""}
                                  {working.has(i.id) ? "" : " (no slots this day)"}
                                </option>
                              ))}
                            </select>
                          </label>
                        );
                      })}
                    </div>
                    <button className="btn-primary mt-4">Save Hari {day}</button>
                  </form>
                );
              })}
            </div>
            <p className="mt-4 text-sm text-muted">
              Board for the TV: <Link href="/board?day=1" className="underline">/board?day=1</Link> ·{" "}
              <Link href="/board?day=2" className="underline">/board?day=2</Link>
            </p>
          </section>
        )}

        {tab === "schedule" && (
          <>
            <section className="card">
              <h2 className="section-title">Tanggal acara</h2>
              <form action={saveEventDays} className="mt-4 flex flex-wrap items-end gap-3">
                <label className="block">
                  <span className="label block">Hari 1</span>
                  <input name="day1_date" type="date" defaultValue={s?.day1_date ?? ""} className="input mt-1" />
                </label>
                <label className="block">
                  <span className="label block">Hari 2</span>
                  <input name="day2_date" type="date" defaultValue={s?.day2_date ?? ""} className="input mt-1" />
                </label>
                <button className="btn-primary">Simpan tanggal</button>
              </form>
              <p className="mt-2 text-xs text-muted">
                Dipakai untuk menandai slot &quot;Sekarang&quot;, menampilkan tanggal di halaman pesan jam, dan menyembunyikan jam yang sudah lewat.
              </p>
            </section>

            <section className="card">
              <h2 className="section-title">Jadwal instruktur</h2>
              <p className="mt-1 text-sm text-muted">
                Tiap slot 15 menit adalah <strong>Terjadwal</strong> (pelamar memesan jam itu lewat{" "}
                <span className="font-medium text-ink">/jadwal</span>) atau <strong>Walk-in</strong> (instruktur memanggil
                antrean walk-in). Waktu tanpa slot = istirahat, Stage focus, atau makan siang. Pilih &quot;jadwal contoh&quot;
                dari tabel HoI Week untuk mengisi satu instruktur sekaligus; slot yang sudah dipesan tidak ikut terhapus.
              </p>
              <div className="mt-4 space-y-3">
                {instructorList.map((i) => {
                  const mine = slotList.filter((x) => x.instructor_id === i.id);
                  return (
                    <details key={i.id} className="rounded-xl border border-line p-4" open={mine.length === 0}>
                      <summary className="cursor-pointer text-sm font-medium">
                        {i.name} · {topicName.get(i.topic_id)}
                        {i.desk ? ` · ${i.desk}` : ""}
                        <span className="font-normal text-muted">
                          {" "}
                          · {mine.filter((x) => x.kind === "scheduled").length} terjadwal ·{" "}
                          {mine.filter((x) => x.kind === "walk_in").length} walk-in
                        </span>
                      </summary>
                      <form action={applyTemplate} className="mt-3 flex flex-wrap items-end gap-3">
                        <input type="hidden" name="instructor_id" value={i.id} />
                        <label className="block">
                          <span className="label block">Jadwal contoh</span>
                          <select name="template" required defaultValue="" className="input mt-1">
                            <option value="" disabled>
                              Pilih…
                            </option>
                            {SCHEDULE_TEMPLATES.map((t) => (
                              <option key={t.key} value={t.key}>
                                {t.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <button className="btn-secondary">Pasang jadwal ini</button>
                      </form>
                      <ul className="mt-4 divide-y divide-line text-sm">
                        {mine.map((x) => (
                          <li key={x.id} className="flex flex-wrap items-center gap-3 py-2">
                            <span className="w-44 shrink-0 text-muted">
                              {dayLabel(x.day, { day1_date: s?.day1_date ?? null, day2_date: s?.day2_date ?? null })}
                            </span>
                            <span className="w-24 shrink-0 font-semibold tabular-nums">{timeRange(x)}</span>
                            <form action={saveSlot} className="flex items-center gap-2">
                              <input type="hidden" name="id" value={x.id} />
                              <select name="kind" defaultValue={x.kind} className="input w-auto py-1 text-sm">
                                <option value="scheduled">{KIND_LABEL.scheduled}</option>
                                <option value="walk_in">{KIND_LABEL.walk_in}</option>
                              </select>
                              <button className="btn-small">Simpan</button>
                            </form>
                            {bookedSlotIds.has(x.id) ? (
                              <span className="text-xs font-medium text-accent">Sudah dipesan</span>
                            ) : (
                              <form action={deleteSlot}>
                                <input type="hidden" name="id" value={x.id} />
                                <button className="btn-danger">Hapus</button>
                              </form>
                            )}
                          </li>
                        ))}
                        {mine.length === 0 && <li className="py-2 text-muted">Belum ada slot.</li>}
                      </ul>
                      <form action={addSlot} className="mt-3 flex flex-wrap items-end gap-3">
                        <input type="hidden" name="instructor_id" value={i.id} />
                        <label className="block">
                          <span className="label block">Hari</span>
                          <select name="day" defaultValue="1" className="input mt-1 w-auto">
                            <option value="1">Hari 1</option>
                            <option value="2">Hari 2</option>
                          </select>
                        </label>
                        <label className="block">
                          <span className="label block">Mulai</span>
                          <input name="start_time" type="time" required className="input mt-1 w-auto" />
                        </label>
                        <label className="block">
                          <span className="label block">Selesai</span>
                          <input name="end_time" type="time" required className="input mt-1 w-auto" />
                        </label>
                        <label className="block">
                          <span className="label block">Jenis</span>
                          <select name="kind" defaultValue="walk_in" className="input mt-1 w-auto">
                            <option value="scheduled">{KIND_LABEL.scheduled}</option>
                            <option value="walk_in">{KIND_LABEL.walk_in}</option>
                          </select>
                        </label>
                        <button className="btn-secondary">Tambah slot</button>
                      </form>
                    </details>
                  );
                })}
                {instructorList.length === 0 && <p className="text-sm text-muted">Tambahkan instruktur dulu di tab Instruktur.</p>}
              </div>
            </section>
          </>
        )}

        {tab === "queue" && (
          <section className="card">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="section-title">Queue</h2>
              <form action={setQueueOpen} className="flex items-center gap-3 text-sm">
                <span className={s?.queue_open ? "font-medium text-green-700" : "font-medium text-red-700"}>
                  {s?.queue_open ? "● Open" : "● Closed"}
                </span>
                <input type="hidden" name="open" value={s?.queue_open ? "0" : "1"} />
                <button className="btn-small">{s?.queue_open ? "Close the queue" : "Open the queue"}</button>
              </form>
            </div>
            <p className="mt-1 text-sm text-muted">
              {topicList
                .map((t) => {
                  const rows = applicantList.filter((a) => a.topic_id === t.id);
                  const waiting = rows.filter((a) => a.queue_status === "waiting").length;
                  const called = rows.filter((a) => a.queue_status === "called").length;
                  return `${t.name_en}: ${waiting} waiting, ${called} with an instructor`;
                })
                .join(" · ")}
            </p>
            <div className="mt-4 overflow-x-auto">
              <table className="table">
                <thead>
                  <tr>
                    <th>Number</th>
                    <th>Applicant</th>
                    <th>Topic</th>
                    <th>Status</th>
                    <th>Joined</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {applicantList.map((a) => (
                    <tr key={a.id}>
                      <td className="font-semibold tabular-nums">{queueLabel(topicName.get(a.topic_id), a.queue_number, a.visit_kind)}</td>
                      <td>
                        <Link href={`/instructor/applicants/${a.id}`} className="font-medium text-accent hover:underline">
                          {a.full_name}
                        </Link>
                        <div className="text-xs text-muted">{a.email}</div>
                        <div className="text-xs text-muted">{studySummary(a)}</div>
                      </td>
                      <td>
                        {topicName.get(a.topic_id)}
                        <div className="text-xs text-muted">{lookingForLabel(a.looking_for)}</div>
                      </td>
                      <td>
                        {a.queue_status ? STATUS_LABEL[a.queue_status as QueueStatus] : "—"}
                        {a.instructor_id && <div className="text-xs text-muted">{instructorName.get(a.instructor_id)}</div>}
                      </td>
                      <td className="whitespace-nowrap">{fmtTime(a.joined_at ?? a.created_at)}</td>
                      <td>
                        <div className="flex justify-end gap-2">
                          {a.queue_status && a.queue_status !== "waiting" && (
                            <form action={requeue}>
                              <input type="hidden" name="applicant_id" value={a.id} />
                              <button className="btn-small">Back in line</button>
                            </form>
                          )}
                          <form action={removeApplicant}>
                            <input type="hidden" name="applicant_id" value={a.id} />
                            <button className="btn-danger">Remove</button>
                          </form>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {applicantList.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-muted">
                        No one has joined yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {tab === "admins" && (
          <section className="card">
            <h2 className="section-title">Admins</h2>
            <p className="mt-1 text-sm text-muted">
              Admins can change everything on this page. Emails set in the ADMIN_EMAILS setting on Vercel are always admins.
            </p>
            <div className="mt-4 rounded-xl border border-line p-4">
              <p className="text-sm font-medium">Your password ({viewer.email})</p>
              <div className="mt-2">
                <PasswordForm email={viewer.email} tab="admins" />
              </div>
            </div>
            <ul className="mt-4 divide-y divide-line">
              {(admins.data ?? []).map((a) => (
                <li key={a.email} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                  {a.email}
                  <div className="flex flex-wrap items-center gap-2">
                    <PasswordForm email={a.email} tab="admins" />
                    <form action={removeAdmin}>
                      <input type="hidden" name="email" value={a.email} />
                      <button className="btn-danger">Remove</button>
                    </form>
                  </div>
                </li>
              ))}
            </ul>
            <form action={addAdmin} className="mt-4 flex flex-wrap items-end gap-3">
              <label className="block">
                <span className="label">Email</span>
                <input name="email" type="email" required className="input mt-1" />
              </label>
              <button className="btn-primary">Add admin</button>
            </form>
          </section>
        )}
      </div>
    </main>
  );
}

function PasswordForm({ email, tab }: { email: string; tab: "instructors" | "admins" }) {
  return (
    <form action={setPassword} className="flex items-center gap-2">
      <input type="hidden" name="email" value={email} />
      <input type="hidden" name="tab" value={tab} />
      <input
        name="password"
        type="text"
        minLength={8}
        required
        placeholder="New password (8+ characters)"
        autoComplete="off"
        className="input w-56 py-1 text-sm"
      />
      <button className="btn-small">Set password</button>
    </form>
  );
}

function TopicFields({
  t,
}: {
  t?: { name_en: string; name_id: string; sort: number; active: boolean; choose_mentor?: boolean };
}) {
  return (
    <>
      <label className="block">
        <span className="label">Name (English)</span>
        <input name="name_en" defaultValue={t?.name_en} required className="input mt-1" />
      </label>
      <label className="block">
        <span className="label">Name (Indonesian)</span>
        <input name="name_id" defaultValue={t?.name_id} className="input mt-1" />
      </label>
      <label className="block w-20">
        <span className="label">Order</span>
        <input name="sort" type="number" defaultValue={t?.sort ?? 0} className="input mt-1" />
      </label>
      <label className="flex items-center gap-2 pb-2 text-sm">
        <input name="active" type="checkbox" defaultChecked={t?.active ?? true} className="h-4 w-4" /> Active
      </label>
      <label className="flex items-center gap-2 pb-2 text-sm" title="On /jadwal, applicants pick the mentor they want, then a time of that mentor. Off: the site assigns whoever is free.">
        <input name="choose_mentor" type="checkbox" defaultChecked={t?.choose_mentor ?? false} className="h-4 w-4" /> Applicants pick their mentor
      </label>
    </>
  );
}

function InstructorFields({
  i,
  topics,
}: {
  i?: { name: string; email: string; topic_id: string; desk: string | null; active: boolean };
  topics: { id: string; name_en: string }[];
}) {
  return (
    <>
      <label className="block">
        <span className="label">Name</span>
        <input name="name" defaultValue={i?.name} required className="input mt-1" />
      </label>
      <label className="block">
        <span className="label">Email</span>
        <input name="email" type="email" defaultValue={i?.email} required className="input mt-1" />
      </label>
      <label className="block">
        <span className="label">Topic</span>
        <select name="topic_id" defaultValue={i?.topic_id ?? ""} required className="input mt-1">
          <option value="" disabled>
            Pick…
          </option>
          {topics.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name_en}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className="label">Desk / table</span>
        <input name="desk" defaultValue={i?.desk ?? ""} placeholder="e.g. Table 2" className="input mt-1 w-32" />
      </label>
      <label className="flex items-center gap-2 pb-2 text-sm">
        <input name="active" type="checkbox" defaultChecked={i?.active ?? true} className="h-4 w-4" /> Active
      </label>
    </>
  );
}
