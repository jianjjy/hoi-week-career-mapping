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
import { callBooked, callNext, finishCurrent, renotify } from "./actions";
import { KIND_LABEL, dayLabel, slotState, timeRange, type Slot } from "@/lib/slots";

export const dynamic = "force-dynamic";

const COLUMNS =
  "id, full_name, email, institution, major, study_year, education, looking_for, topic_id, instructor_id, queue_number, queue_status, joined_at, called_at, visit_kind, slot_id";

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
  visit_kind: "walk_in" | "scheduled";
  slot_id: string | null;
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

  if (view === "schedule") {
    return <QueueView viewer={viewer} topicName={topicName.get(viewer.instructor!.topic_id) ?? ""} instructorName={instructorName} />;
  }

  let query = db.from("applicants").select(COLUMNS).order("joined_at", { ascending: false, nullsFirst: false });
  if (params.topic) query = query.eq("topic_id", params.topic);
  const q = (params.q ?? "").trim();
  if (q) {
    const safe = q.replace(/[%,()]/g, " ");
    query = query.or(`full_name.ilike.%${safe}%,email.ilike.%${safe}%,institution.ilike.%${safe}%,major.ilike.%${safe}%`);
  }
  const [{ data }, allSlots] = await Promise.all([
    query,
    db.from("instructor_slots").select("id, day, start_time, end_time"),
  ]);
  const rows = (data ?? []) as Row[];
  const slotText = new Map((allSlots.data ?? []).map((x) => [x.id, `Hari ${x.day} ${timeRange(x)}`]));

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8">
      <StaffNav viewer={viewer} active="all" />
      <h1 className="text-2xl font-semibold">Semua pelamar</h1>
      <form className="mt-4 flex flex-wrap gap-2" action="/instructor">
        <input type="hidden" name="view" value="all" />
        <select name="topic" defaultValue={params.topic ?? ""} className="input w-auto">
          <option value="">Semua topik</option>
          {(topicsRes.data ?? []).map((t) => (
            <option key={t.id} value={t.id}>
              {t.name_en}
            </option>
          ))}
        </select>
        <input name="q" defaultValue={q} placeholder="Cari nama, email, sekolah…" className="input w-full sm:w-72" />
        <button className="btn-secondary" type="submit">
          Cari
        </button>
      </form>
      <p className="mt-3 text-sm text-muted">{rows.length} pelamar · terbaru di atas · waktu WIB</p>
      <div className="card mt-3 overflow-x-auto p-0 sm:p-0">
        <table className="table">
          <thead>
            <tr>
              <th>Nama</th>
              <th>Topik</th>
              <th>Antrean</th>
              <th>Instruktur</th>
              <th>Sekolah / jurusan</th>
              <th>Pendidikan · mencari</th>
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
                  <span className="font-semibold tabular-nums">{queueLabel(topicName.get(r.topic_id), r.queue_number, r.visit_kind)}</span>
                  <div className="text-xs text-muted">
                    {r.queue_status ? STATUS_LABEL[r.queue_status] : "—"}
                    {r.joined_at && <> · {fmtTime(r.joined_at)}</>}
                    {r.visit_kind === "scheduled" && (
                      <> · {slotText.get(r.slot_id ?? "") ?? KIND_LABEL.scheduled}</>
                    )}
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
                  Tidak ada pelamar.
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
  const now = new Date();
  const [waitingRes, calledRes, doneRes, slotsRes, settingsRes] = await Promise.all([
    db
      .from("applicants")
      .select(COLUMNS)
      .eq("topic_id", me.topic_id)
      .eq("queue_status", "waiting")
      .eq("visit_kind", "walk_in")
      .order("queue_number"),
    db.from("applicants").select(COLUMNS).eq("topic_id", me.topic_id).eq("queue_status", "called"),
    db
      .from("applicants")
      .select("id", { count: "exact", head: true })
      .eq("instructor_id", me.id)
      .in("queue_status", ["done", "no_show"]),
    db
      .from("instructor_slots")
      .select("id, instructor_id, day, start_time, end_time, kind")
      .eq("instructor_id", me.id)
      .order("day")
      .order("start_time"),
    db.from("settings").select("day1_date, day2_date").eq("id", 1).single(),
  ]);
  const days = { day1_date: settingsRes.data?.day1_date ?? null, day2_date: settingsRes.data?.day2_date ?? null };
  const allSlots = (slotsRes.data ?? []) as Slot[];
  const bookedRes = allSlots.length
    ? await db
        .from("applicants")
        .select(COLUMNS)
        .in(
          "slot_id",
          allSlots.map((x) => x.id),
        )
    : { data: [] };
  const bookings = new Map(((bookedRes.data ?? []) as Row[]).map((r) => [r.slot_id as string, r]));

  // On an event day show only today's slots; otherwise show everything.
  const todayDay = allSlots.find((x) => slotState(x, days, now) !== "other")?.day ?? null;
  const slots = todayDay ? allSlots.filter((x) => x.day === todayDay) : allSlots;
  const currentSlot = slots.find((x) => slotState(x, days, now) === "now") ?? null;

  const waiting = (waitingRes.data ?? []) as Row[];
  const called = (calledRes.data ?? []) as Row[];
  const current = called.find((r) => r.instructor_id === me.id) ?? null;
  const others = called.filter((r) => r.instructor_id !== me.id);
  const label = (r: Row) => queueLabel(topicName, r.queue_number, r.visit_kind);

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8">
      <AutoRefresh seconds={5} />
      <StaffNav viewer={viewer} active="schedule" />
      <h1 className="text-2xl font-semibold">Antreanku · {topicName}</h1>
      <p className="mt-1 text-sm text-muted">
        {waiting.length} walk-in menunggu · kamu sudah melayani {doneRes.count ?? 0} orang · diperbarui otomatis
      </p>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <section className="card">
          {currentSlot && (
            <p className="mb-4 rounded-[10px] bg-accent-soft px-3 py-2 text-sm">
              Sekarang slot <strong>{KIND_LABEL[currentSlot.kind]}</strong> ({timeRange(currentSlot)}):{" "}
              {currentSlot.kind === "scheduled"
                ? "panggil orang yang memesan jam ini (lihat Jadwalku)."
                : "panggil orang dari antrean walk-in."}
            </p>
          )}
          <h2 className="section-title">Sedang bersamamu</h2>
          {current ? (
            <div className="mt-4">
              <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                <span className="text-5xl font-bold tabular-nums text-accent">{label(current)}</span>
                <span className="text-xl font-semibold">{current.full_name}</span>
              </div>
              <p className="mt-2 text-sm text-muted">
                {current.visit_kind === "scheduled" ? "Terjadwal" : "Walk-in"} · {current.major} · {current.institution} ·{" "}
                {current.study_year}
                <br />
                {educationLabel(current.education)} · {lookingForLabel(current.looking_for)}
                <br />
                Dipanggil {minutesSince(current.called_at)} menit lalu
              </p>
              <Link href={`/instructor/applicants/${current.id}`} target="_blank" className="btn-secondary mt-4">
                Buka profil dan CV ↗
              </Link>
              <form action={callNext} className="mt-6 grid gap-2 sm:grid-cols-2">
                <SubmitButton name="finish" value="done" className="btn-primary" pendingText="Memanggil…">
                  Selesai · panggil walk-in berikutnya
                </SubmitButton>
                <SubmitButton name="finish" value="no_show" className="btn-secondary" pendingText="Memanggil…">
                  Tidak datang · panggil walk-in berikutnya
                </SubmitButton>
              </form>
              <div className="mt-3 flex flex-wrap gap-2">
                <form action={renotify}>
                  <SubmitButton className="btn-small" pendingText="Membunyikan…">
                    🔔 Bunyikan HP-nya lagi
                  </SubmitButton>
                </form>
                <form action={finishCurrent}>
                  <SubmitButton name="finish" value="done" className="btn-small" pendingText="Menyimpan…">
                    Selesai · istirahat
                  </SubmitButton>
                </form>
                <form action={finishCurrent}>
                  <SubmitButton name="finish" value="no_show" className="btn-small" pendingText="Menyimpan…">
                    Tidak datang · istirahat
                  </SubmitButton>
                </form>
              </div>
            </div>
          ) : (
            <div className="mt-4">
              <p className="text-muted">
                {waiting.length
                  ? "Kamu sedang kosong. Panggil orang berikutnya kalau sudah siap."
                  : "Tidak ada walk-in yang menunggu sekarang."}
              </p>
              <form action={callNext} className="mt-4">
                <SubmitButton
                  name="finish"
                  value="done"
                  className="btn-primary w-full py-4 text-lg sm:w-auto sm:px-10"
                  pendingText="Memanggil…"
                >
                  {waiting.length ? `Panggil walk-in berikutnya (${label(waiting[0])})` : "Panggil walk-in berikutnya"}
                </SubmitButton>
              </form>
            </div>
          )}
          {others.length > 0 && (
            <div className="mt-6 border-t border-line pt-4 text-sm text-muted">
              Bersama instruktur lain:{" "}
              {others.map((r) => `${label(r)} (${instructorName.get(r.instructor_id ?? "") ?? "?"})`).join(" · ")}
            </div>
          )}
        </section>

        <div className="space-y-6">
          {slots.length > 0 && (
            <section className="card p-0 sm:p-0">
              <h2 className="section-title border-b border-line px-5 py-3">Jadwalku</h2>
              {([1, 2] as const).map((day) => {
                const list = slots.filter((x) => x.day === day);
                if (!list.length) return null;
                return (
                  <div key={day}>
                    <p className="bg-canvas px-5 py-2 text-xs font-bold uppercase tracking-widest text-muted">
                      {dayLabel(day, days)}
                    </p>
                    <ul className="divide-y divide-line">
                      {list.map((x) => {
                        const state = slotState(x, days, now);
                        const b = bookings.get(x.id);
                        return (
                          <li
                            key={x.id}
                            className={`flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3 ${
                              state === "now" ? "bg-accent-soft" : state === "past" ? "opacity-60" : ""
                            }`}
                          >
                            <span className="w-24 shrink-0 font-semibold tabular-nums">{timeRange(x)}</span>
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                                x.kind === "scheduled" ? "bg-accent text-white" : "border border-accent text-accent"
                              }`}
                            >
                              {KIND_LABEL[x.kind]}
                            </span>
                            {state === "now" && <span className="text-xs font-bold text-accent">SEKARANG</span>}
                            {x.kind === "scheduled" && (
                              <span className="min-w-0 flex-1 text-sm">
                                {b ? (
                                  <span className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
                                    <Link
                                      href={`/instructor/applicants/${b.id}`}
                                      className="min-w-0 flex-1 truncate font-medium text-accent hover:underline"
                                    >
                                      {label(b)} · {b.full_name}
                                    </Link>
                                    {b.queue_status === "waiting" ? (
                                      <form action={callBooked}>
                                        <input type="hidden" name="applicant_id" value={b.id} />
                                        <SubmitButton className="btn-small" pendingText="Memanggil…">
                                          Panggil
                                        </SubmitButton>
                                      </form>
                                    ) : (
                                      <span className="text-xs text-muted">{b.queue_status ? STATUS_LABEL[b.queue_status] : ""}</span>
                                    )}
                                  </span>
                                ) : (
                                  <span className="block text-right text-muted">Belum ada yang memesan</span>
                                )}
                              </span>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                );
              })}
            </section>
          )}

          <section className="card p-0 sm:p-0">
            <h2 className="section-title border-b border-line px-5 py-3">Antrean walk-in ({waiting.length})</h2>
            {waiting.length === 0 && <p className="px-5 py-4 text-sm text-muted">Antrean walk-in kosong.</p>}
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
                    <span className="shrink-0 text-xs text-muted">{minutesSince(r.joined_at)} mnt</span>
                  </Link>
                </li>
              ))}
            </ol>
          </section>
        </div>
      </div>
    </main>
  );
}
