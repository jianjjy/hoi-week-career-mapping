import Link from "next/link";
import StaffNav from "@/components/StaffNav";
import { requireAdmin } from "@/lib/auth";
import { adminDb } from "@/lib/supabase/admin";
import { fmtTime, isoToLocalInput } from "@/lib/time";
import { queueLabel, STATUS_LABEL, type QueueStatus } from "@/lib/queue";
import {
  addAdmin,
  deleteInstructor,
  deleteTopic,
  removeAdmin,
  removeApplicant,
  requeue,
  saveInstructor,
  saveTopic,
  setPassword,
  setQueueOpen,
  updateSettings,
} from "./actions";

export const dynamic = "force-dynamic";

const TABS = [
  ["queue", "Queue"],
  ["event", "Settings & QR"],
  ["topics", "Topics"],
  ["instructors", "Instructors"],
  ["admins", "Admins"],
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

  const [settings, topics, instructors, applicants, admins] = await Promise.all([
    db.from("settings").select("event_name, registration_deadline, slot_minutes, queue_open").eq("id", 1).single(),
    db.from("topics").select("*").order("sort").order("name_en"),
    db.from("instructors").select("*").order("name"),
    db
      .from("applicants")
      .select("id, full_name, email, topic_id, instructor_id, queue_number, queue_status, joined_at, created_at")
      .order("joined_at", { ascending: false, nullsFirst: false }),
    db.from("admins").select("*").order("email"),
  ]);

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
                  <span className="text-muted"> · print it (A4) and put it at the entrance. Scanning it opens the sign-up page.</span>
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
              password you set below. Send each instructor their password privately. The desk or table name is what
              applicants see when they are called (&quot;Please go to Table 2&quot;); if empty, they see the instructor&apos;s name.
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
                      <td className="font-semibold tabular-nums">{queueLabel(topicName.get(a.topic_id), a.queue_number)}</td>
                      <td>
                        <Link href={`/instructor/applicants/${a.id}`} className="font-medium text-accent hover:underline">
                          {a.full_name}
                        </Link>
                        <div className="text-xs text-muted">{a.email}</div>
                      </td>
                      <td>{topicName.get(a.topic_id)}</td>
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

function TopicFields({ t }: { t?: { name_en: string; name_id: string; sort: number; active: boolean } }) {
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
