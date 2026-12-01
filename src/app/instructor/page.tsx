import Link from "next/link";
import StaffNav from "@/components/StaffNav";
import { requireStaff } from "@/lib/auth";
import { adminDb } from "@/lib/supabase/admin";
import { educationLabel, lookingForLabel } from "@/lib/options";
import { fmtDate, fmtDateTime, fmtTime, groupByDate } from "@/lib/time";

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
  slot_start: string | null;
  topic_id: string;
  instructor_id: string | null;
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
    "id, full_name, email, institution, major, study_year, education, looking_for, slot_start, topic_id, instructor_id";

  if (view === "schedule") {
    const { data } = await db
      .from("applicants")
      .select(columns)
      .eq("instructor_id", viewer.instructor!.id)
      .order("slot_start");
    const rows = (data ?? []) as Row[];
    const groups = groupByDate(
      rows.filter((r) => r.slot_start),
      (r) => r.slot_start!,
    );
    return (
      <main className="mx-auto w-full max-w-6xl px-4 py-8">
        <StaffNav viewer={viewer} active="schedule" />
        <h1 className="text-2xl font-semibold">My schedule</h1>
        <p className="mt-1 text-sm text-muted">
          {rows.length} {rows.length === 1 ? "session" : "sessions"} · {topicName.get(viewer.instructor!.topic_id)} · times in WIB
        </p>
        {rows.length === 0 && <p className="card mt-6 text-muted">No one has booked a session with you yet.</p>}
        <div className="mt-6 space-y-6">
          {groups.map(([day, dayRows]) => (
            <section key={day}>
              <h2 className="mb-2 font-semibold">{fmtDate(dayRows[0].slot_start!)}</h2>
              <ul className="card divide-y divide-line p-0 sm:p-0">
                {dayRows.map((r) => (
                  <li key={r.id}>
                    <Link href={`/instructor/applicants/${r.id}`} className="flex items-center gap-4 px-5 py-3 hover:bg-canvas">
                      <span className="w-14 shrink-0 font-semibold tabular-nums">{fmtTime(r.slot_start!)}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{r.full_name}</span>
                        <span className="block truncate text-sm text-muted">
                          {r.major} · {r.institution} · {r.study_year}
                        </span>
                        <span className="block truncate text-sm text-muted">
                          {educationLabel(r.education)} · {lookingForLabel(r.looking_for)}
                        </span>
                      </span>
                      <span className="text-sm text-accent">View CV →</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </main>
    );
  }

  let query = db.from("applicants").select(columns).order("slot_start", { nullsFirst: false });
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
      <p className="mt-3 text-sm text-muted">{rows.length} applicants · times in WIB</p>
      <div className="card mt-3 overflow-x-auto p-0 sm:p-0">
        <table className="table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Topic</th>
              <th>Time</th>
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
                <td className="whitespace-nowrap">{r.slot_start ? fmtDateTime(r.slot_start) : "—"}</td>
                <td>{r.instructor_id ? instructorName.get(r.instructor_id) : <span className="text-red-700">Unassigned</span>}</td>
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
