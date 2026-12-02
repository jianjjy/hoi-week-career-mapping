import Link from "next/link";
import StaffNav from "@/components/StaffNav";
import { requireStaff } from "@/lib/auth";
import { adminDb } from "@/lib/supabase/admin";
import { educationLabel, lookingForLabel } from "@/lib/options";
import { fmtTime } from "@/lib/time";
import { queueLabel, STATUS_LABEL, type QueueStatus } from "@/lib/queue";
import AutoRefresh from "@/components/AutoRefresh";
import SubmitButton from "@/components/SubmitButton";
import type { Viewer } from "@/lib/auth";
import { callNext, finishCurrent, renotify } from "./actions";

export const dynamic = "force-dynamic";

type Row = {
  id: string;
  full_name: string;
  email: string;
  institution: string;
  major: string;
  study_year: string;
  education: string | null;
  looking_for: string | null;
  topic_id: string;
  instructor_id: string | null;
  queue_number: number | null;
  queue_status: QueueStatus | null;
  joined_at: string | null;
  called_at: string | null;
};

export default async function InstructorPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; topic?: string; q?: string }>;
}) {
  const viewer = await requireStaff();
  const params = await searchParams;
  const view = viewer.instructor && params.view !== "all" ? "schedule" : "all";
  const db = adminDb();

  const [topicsRes, instructorsRes] = await Promise.all([
    db.from("topics").select("id, name_en").order("sort"),
    db.from("instructors").select("id, name"),
  ]);
  const topicName = new Map((topicsRes.data ?? []).map((t) => [t.id, t.name_en]));
  const instructorName = new Map((instructorsRes.data ?? []).map((i) => [i.id, i.name]));

  const columns =
    "id, full_name, email, institution, major, study_year, education, looking_for, topic_id, instructor_id, queue_number, queue_status, joined_at, called_at";

  if (view === "schedule") {
    return <QueueView viewer={viewer} topicName={topicName.get(viewer.instructor!.topic_id) ?? ""} instructorName={instructorName} />;
  }

  let query = db.from("applicants").select(columns).order("joined_at", { ascending: false, nullsFirst: false });
  if (params.topic) query = query.eq("topic_id", params.topic);
  const q = (params.q ?? "").trim();
  if (q) {
    const safe = q.replace(/[%,()]/g, " ");
    query = query.or(`full_name.ilike.%${safe}%,email.ilike.%${safe}%,institution.ilike.%${safe}%,major.ilike.%${safe}%`);
  }
  const { data } = await query;
  const rows = (data ?? []) as Row[];

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8">
      <StaffNav viewer={viewer} active="all" />
      <h1 className="text-2xl font-semibold">All applicants</h1>
      <form className="mt-4 flex flex-wrap gap-2" action="/instructor">
        <input type="hidden" name="view" value="all" />
        <select name="topic" defaultValue={params.topic ?? ""} className="input w-auto">
          <option value="">All topics</option>
          {(topicsRes.data ?? []).map((t) => (
            <option key={t.id} value={t.id}>
              {t.name_en}
            </option>
          ))}
        </select>
        <input name="q" defaultValue={q} placeholder="Search name, email, school…" className="input w-full sm:w-72" />
        <button className="btn-secondary" type="submit">
          Filter
        </button>
      </form>
      <p className="mt-3 text-sm text-muted">{rows.length} applicants · newest first · times in WIB</p>
      <div className="card mt-3 overflow-x-auto p-0 sm:p-0">
        <table className="table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Topic</th>
              <th>Queue</th>
              <th>Instructor</th>
              <th>School / major</th>
              <th>Education · looking for</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="hover:bg-canvas">
                <td>
                  <Link href={`/instructor/applicants/${r.id}`} className="font-medium text-accent hover:underline">
                    {r.full_name}
                  </Link>
                  <div className="text-xs text-muted">{r.email}</div>
                </td>
                <td>{topicName.get(r.topic_id)}</td>
                <td className="whitespace-nowrap">
                  <span className="font-semibold tabular-nums">{queueLabel(topicName.get(r.topic_id), r.queue_number)}</span>
                  <div className="text-xs text-muted">
                    {r.queue_status ? STATUS_LABEL[r.queue_status] : "—"}
                    {r.joined_at && <> · {fmtTime(r.joined_at)}</>}
                  </div>
                </td>
                <td>{r.instructor_id ? instructorName.get(r.instructor_id) : <span className="text-muted">—</span>}</td>
                <td>
                  {r.institution}
                  <div className="text-xs text-muted">
                    {r.major} · {r.study_year}
                  </div>
                </td>
                <td>
                  {educationLabel(r.education)}
                  <div className="text-xs text-muted">{lookingForLabel(r.looking_for)}</div>
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={6} className="py-6 text-center text-muted">
                  No applicants found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </main>
  );
}

const minutesSince = (iso: string | null) => (iso ? Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000)) : 0);

async function QueueView({
  viewer,
  topicName,
  instructorName,
}: {
  viewer: Viewer;
  topicName: string;
  instructorName: Map<string, string>;
}) {
  const me = viewer.instructor!;
  const db = adminDb();
  const columns =
    "id, full_name, email, institution, major, study_year, education, looking_for, topic_id, instructor_id, queue_number, queue_status, joined_at, called_at";
  const [waitingRes, calledRes, doneRes] = await Promise.all([
    db.from("applicants").select(columns).eq("topic_id", me.topic_id).eq("queue_status", "waiting").order("queue_number"),
    db.from("applicants").select(columns).eq("topic_id", me.topic_id).eq("queue_status", "called"),
    db
      .from("applicants")
      .select("id", { count: "exact", head: true })
      .eq("instructor_id", me.id)
      .in("queue_status", ["done", "no_show"]),
  ]);
  const waiting = (waitingRes.data ?? []) as Row[];
  const called = (calledRes.data ?? []) as Row[];
  const current = called.find((r) => r.instructor_id === me.id) ?? null;
  const others = called.filter((r) => r.instructor_id !== me.id);
  const label = (r: Row) => queueLabel(topicName, r.queue_number);

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8">
      <AutoRefresh seconds={5} />
      <StaffNav viewer={viewer} active="schedule" />
      <h1 className="text-2xl font-semibold">My queue · {topicName}</h1>
      <p className="mt-1 text-sm text-muted">
        {waiting.length} waiting · you have seen {doneRes.count ?? 0} · updates every few seconds
      </p>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <section className="card">
          <h2 className="section-title">Now with you</h2>
          {current ? (
            <div className="mt-4">
              <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                <span className="text-5xl font-bold tabular-nums text-accent">{label(current)}</span>
                <span className="text-xl font-semibold">{current.full_name}</span>
              </div>
              <p className="mt-2 text-sm text-muted">
                {current.major} · {current.institution} · {current.study_year}
                <br />
                {educationLabel(current.education)} · {lookingForLabel(current.looking_for)}
                <br />
                Called {minutesSince(current.called_at)} min ago
              </p>
              <Link
                href={`/instructor/applicants/${current.id}`}
                target="_blank"
                className="btn-secondary mt-4"
              >
                Open profile and CV ↗
              </Link>
              <form action={callNext} className="mt-6 grid gap-2 sm:grid-cols-2">
                <SubmitButton name="finish" value="done" className="btn-primary" pendingText="Calling…">
                  Done · call next
                </SubmitButton>
                <SubmitButton name="finish" value="no_show" className="btn-secondary" pendingText="Calling…">
                  Didn&apos;t show up · call next
                </SubmitButton>
              </form>
              <div className="mt-3 flex flex-wrap gap-2">
                <form action={renotify}>
                  <SubmitButton className="btn-small" pendingText="Ringing…">
                    🔔 Ring their phone again
                  </SubmitButton>
                </form>
                <form action={finishCurrent}>
                  <SubmitButton name="finish" value="done" className="btn-small" pendingText="Saving…">
                    Done · take a break
                  </SubmitButton>
                </form>
              </div>
            </div>
          ) : (
            <div className="mt-4">
              <p className="text-muted">
                {waiting.length ? "You're free. Call the next person when you're ready." : "No one is waiting right now."}
              </p>
              <form action={callNext} className="mt-4">
                <SubmitButton
                  name="finish"
                  value="done"
                  className="btn-primary w-full py-4 text-lg sm:w-auto sm:px-10"
                  pendingText="Calling…"
                >
                  {waiting.length ? `Call next (${label(waiting[0])})` : "Call next"}
                </SubmitButton>
              </form>
            </div>
          )}
          {others.length > 0 && (
            <div className="mt-6 border-t border-line pt-4 text-sm text-muted">
              With other instructors:{" "}
              {others.map((r) => `${label(r)} (${instructorName.get(r.instructor_id ?? "") ?? "?"})`).join(" · ")}
            </div>
          )}
        </section>

        <section className="card p-0 sm:p-0">
          <h2 className="section-title border-b border-line px-5 py-3">Waiting ({waiting.length})</h2>
          {waiting.length === 0 && <p className="px-5 py-4 text-sm text-muted">The queue is empty.</p>}
          <ol className="divide-y divide-line">
            {waiting.map((r, i) => (
              <li key={r.id}>
                <Link href={`/instructor/applicants/${r.id}`} className="flex items-center gap-4 px-5 py-3 hover:bg-canvas">
                  <span className={`w-16 shrink-0 font-semibold tabular-nums ${i === 0 ? "text-accent" : ""}`}>{label(r)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{r.full_name}</span>
                    <span className="block truncate text-xs text-muted">
                      {r.major} · {r.institution}
                    </span>
                  </span>
                  <span className="shrink-0 text-xs text-muted">{minutesSince(r.joined_at)} min</span>
                </Link>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </main>
  );
}
