import Link from "next/link";
import StaffNav from "@/components/StaffNav";
import { requireAdmin } from "@/lib/auth";
import { adminDb } from "@/lib/supabase/admin";
import { fmtDate, fmtDateTime, fmtTime, isoToLocalInput } from "@/lib/time";
import {
  addAdmin,
  addBlock,
  addSession,
  deleteBlock,
  deleteInstructor,
  deleteSession,
  deleteTopic,
  moveBooking,
  removeAdmin,
  removeApplicant,
  saveInstructor,
  saveTopic,
  setPassword,
  updateSettings,
} from "./actions";

export const dynamic = "force-dynamic";

const TABS = [
  ["event", "Event & schedule"],
  ["topics", "Topics"],
  ["instructors", "Instructors"],
  ["bookings", "Bookings"],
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
  const tab: Tab = (TABS.find(([k]) => k === params.tab)?.[0] ?? "event") as Tab;
  const db = adminDb();

  const [settings, sessions, blocks, topics, instructors, applicants, admins, slots] = await Promise.all([
    db.from("settings").select("*").eq("id", 1).single(),
    db.from("event_sessions").select("*").order("starts_at"),
    db.from("blocked_slots").select("*").order("slot_start"),
    db.from("topics").select("*").order("sort").order("name_en"),
    db.from("instructors").select("*").order("name"),
    db
      .from("applicants")
      .select("id, full_name, email, topic_id, instructor_id, slot_start, created_at")
      .order("slot_start", { nullsFirst: true }),
    db.from("admins").select("*").order("email"),
    db.rpc("all_slots"),
  ]);

  const topicList = topics.data ?? [];
  const instructorList = instructors.data ?? [];
  const applicantList = applicants.data ?? [];
  const slotList = ((slots.data ?? []) as { slot_start: string }[]).map((s) => s.slot_start);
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
              <h2 className="section-title">Event settings</h2>
              <form action={updateSettings} className="mt-4 grid gap-4 sm:grid-cols-3">
                <label className="block">
                  <span className="label">Event name</span>
                  <input name="event_name" defaultValue={s?.event_name} className="input mt-1" />
                </label>
                <label className="block">
                  <span className="label">Registration closes</span>
                  <input
                    name="registration_deadline"
                    type="datetime-local"
                    defaultValue={isoToLocalInput(s?.registration_deadline ?? null)}
                    className="input mt-1"
                  />
                  <span className="mt-1 block text-xs text-muted">Leave empty to keep it open.</span>
                </label>
                <label className="block">
                  <span className="label">Session length (minutes)</span>
                  <input name="slot_minutes" type="number" min={5} max={120} defaultValue={s?.slot_minutes} className="input mt-1" />
                  <span className="mt-1 block text-xs text-muted">Changing this after people book can misalign their times.</span>
                </label>
                <div className="sm:col-span-3">
                  <button className="btn-primary">Save settings</button>
                </div>
              </form>
            </section>

            <section className="card">
              <h2 className="section-title">Event dates and hours</h2>
              <p className="mt-1 text-sm text-muted">
                Each block is split into {s?.slot_minutes}-minute sessions. Add separate blocks around breaks, for example
                09:00–12:00 and 13:00–16:00.
              </p>
              <table className="table mt-4">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Hours</th>
                    <th>Sessions</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {(sessions.data ?? []).map((es) => (
                    <tr key={es.id}>
                      <td>{fmtDate(es.starts_at)}</td>
                      <td className="tabular-nums">
                        {fmtTime(es.starts_at)}–{fmtTime(es.ends_at)}
                      </td>
                      <td>{Math.floor((Date.parse(es.ends_at) - Date.parse(es.starts_at)) / 60000 / (s?.slot_minutes ?? 15))}</td>
                      <td className="text-right">
                        <form action={deleteSession}>
                          <input type="hidden" name="id" value={es.id} />
                          <button className="btn-danger">Remove</button>
                        </form>
                      </td>
                    </tr>
                  ))}
                  {(sessions.data ?? []).length === 0 && (
                    <tr>
                      <td colSpan={4} className="text-muted">
                        No dates yet. Applicants can&apos;t book until you add one.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
              <form action={addSession} className="mt-4 flex flex-wrap items-end gap-3">
                <label className="block">
                  <span className="label">Date</span>
                  <input name="date" type="date" required className="input mt-1" />
                </label>
                <label className="block">
                  <span className="label">From</span>
                  <input name="start" type="time" required step={300} className="input mt-1" />
                </label>
                <label className="block">
                  <span className="label">To</span>
                  <input name="end" type="time" required step={300} className="input mt-1" />
                </label>
                <button className="btn-primary">Add hours</button>
              </form>
            </section>

            <section className="card">
              <h2 className="section-title">Blocked times</h2>
              <p className="mt-1 text-sm text-muted">Stop new bookings at a time, for everyone, one topic or one instructor.</p>
              <table className="table mt-4">
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>Applies to</th>
                    <th>Note</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {(blocks.data ?? []).map((b) => (
                    <tr key={b.id}>
                      <td className="whitespace-nowrap">{fmtDateTime(b.slot_start)}</td>
                      <td>
                        {b.instructor_id
                          ? instructorName.get(b.instructor_id)
                          : b.topic_id
                            ? `All ${topicName.get(b.topic_id)} instructors`
                            : "Everyone"}
                      </td>
                      <td>{b.note}</td>
                      <td className="text-right">
                        <form action={deleteBlock}>
                          <input type="hidden" name="id" value={b.id} />
                          <button className="btn-danger">Unblock</button>
                        </form>
                      </td>
                    </tr>
                  ))}
                  {(blocks.data ?? []).length === 0 && (
                    <tr>
                      <td colSpan={4} className="text-muted">
                        Nothing blocked.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
              <form action={addBlock} className="mt-4 flex flex-wrap items-end gap-3">
                <label className="block">
                  <span className="label">Time</span>
                  <SlotSelect slots={slotList} name="slot" />
                </label>
                <label className="block">
                  <span className="label">Applies to</span>
                  <select name="target" className="input mt-1">
                    <option value="">Everyone</option>
                    {topicList.map((t) => (
                      <option key={t.id} value={`topic:${t.id}`}>
                        All {t.name_en} instructors
                      </option>
                    ))}
                    {instructorList.map((i) => (
                      <option key={i.id} value={`instructor:${i.id}`}>
                        {i.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="label">Note</span>
                  <input name="note" placeholder="e.g. lunch" className="input mt-1" />
                </label>
                <button className="btn-primary">Block</button>
              </form>
            </section>
          </>
        )}

        {tab === "topics" && (
          <section className="card">
            <h2 className="section-title">Topics</h2>
            <p className="mt-1 text-sm text-muted">
              The number of active instructors in a topic is how many people can book the same time. Add or remove instructors
              on the Instructors tab to change it.
            </p>
            <div className="mt-4 space-y-3">
              {topicList.map((t) => {
                const count = instructorList.filter((i) => i.topic_id === t.id && i.active).length;
                const booked = applicantList.filter((a) => a.topic_id === t.id).length;
                return (
                  <div key={t.id} className="rounded-xl border border-line p-4">
                    <form action={saveTopic} className="flex flex-wrap items-end gap-3">
                      <input type="hidden" name="id" value={t.id} />
                      <TopicFields t={t} />
                      <button className="btn-secondary">Save</button>
                    </form>
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm text-muted">
                      <span>
                        {count} active {count === 1 ? "instructor" : "instructors"} = {count} {count === 1 ? "seat" : "seats"} per time ·{" "}
                        {booked} booked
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
              password you set below. Send each instructor their password privately.
            </p>
            <div className="mt-4 space-y-3">
              {instructorList.map((i) => {
                const booked = applicantList.filter((a) => a.instructor_id === i.id).length;
                return (
                  <div key={i.id} className="rounded-xl border border-line p-4">
                    <form action={saveInstructor} className="flex flex-wrap items-end gap-3">
                      <input type="hidden" name="id" value={i.id} />
                      <InstructorFields i={i} topics={topicList} />
                      <button className="btn-secondary">Save</button>
                    </form>
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-sm text-muted">
                      <span>{booked} booked</span>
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

        {tab === "bookings" && (
          <section className="card">
            <h2 className="section-title">Bookings</h2>
            <p className="mt-1 text-sm text-muted">
              {applicantList.length} applicants ·{" "}
              {topicList.map((t) => `${t.name_en}: ${applicantList.filter((a) => a.topic_id === t.id).length}`).join(" · ")}
            </p>
            <div className="mt-4 overflow-x-auto">
              <table className="table">
                <thead>
                  <tr>
                    <th>Applicant</th>
                    <th>Topic</th>
                    <th>Current booking</th>
                    <th>Move to</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {applicantList.map((a) => (
                    <tr key={a.id}>
                      <td>
                        <Link href={`/instructor/applicants/${a.id}`} className="font-medium text-accent hover:underline">
                          {a.full_name}
                        </Link>
                        <div className="text-xs text-muted">{a.email}</div>
                      </td>
                      <td>{topicName.get(a.topic_id)}</td>
                      <td className="whitespace-nowrap">
                        {a.slot_start ? fmtDateTime(a.slot_start) : "—"}
                        <div className={`text-xs ${a.instructor_id ? "text-muted" : "font-medium text-red-700"}`}>
                          {a.instructor_id ? instructorName.get(a.instructor_id) : "Unassigned"}
                        </div>
                      </td>
                      <td>
                        <form action={moveBooking} className="flex flex-wrap items-center gap-2">
                          <input type="hidden" name="applicant_id" value={a.id} />
                          <select name="instructor_id" defaultValue={a.instructor_id ?? ""} className="input w-auto py-1 text-sm" required>
                            <option value="" disabled>
                              Instructor…
                            </option>
                            {topicList.map((t) => (
                              <optgroup key={t.id} label={t.name_en}>
                                {instructorList
                                  .filter((i) => i.topic_id === t.id)
                                  .map((i) => (
                                    <option key={i.id} value={i.id}>
                                      {i.name}
                                    </option>
                                  ))}
                              </optgroup>
                            ))}
                          </select>
                          <SlotSelect slots={slotList} name="slot" defaultValue={a.slot_start ?? undefined} small />
                          <button className="btn-small">Move</button>
                        </form>
                      </td>
                      <td className="text-right">
                        <form action={removeApplicant}>
                          <input type="hidden" name="applicant_id" value={a.id} />
                          <button className="btn-danger">Remove</button>
                        </form>
                      </td>
                    </tr>
                  ))}
                  {applicantList.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-muted">
                        No registrations yet.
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

function SlotSelect({
  slots,
  name,
  defaultValue,
  small,
}: {
  slots: string[];
  name: string;
  defaultValue?: string;
  small?: boolean;
}) {
  // Normalise so a stored value matches the option list.
  const normalized = defaultValue ? new Date(defaultValue).toISOString() : "";
  return (
    <select name={name} defaultValue={normalized} required className={`input w-auto ${small ? "py-1 text-sm" : "mt-1 block"}`}>
      <option value="" disabled>
        {slots.length ? "Time…" : "Add event hours first"}
      </option>
      {slots.map((iso) => {
        const v = new Date(iso).toISOString();
        return (
          <option key={v} value={v}>
            {fmtDateTime(iso)}
          </option>
        );
      })}
    </select>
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
  i?: { name: string; email: string; topic_id: string; active: boolean };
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
      <label className="flex items-center gap-2 pb-2 text-sm">
        <input name="active" type="checkbox" defaultChecked={i?.active ?? true} className="h-4 w-4" /> Active
      </label>
    </>
  );
}
